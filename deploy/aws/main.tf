# Studio on AWS (docs/superpowers/specs/2026-11-30-studio-browser-runtime-architecture-design.md, Phase 3).
#
#   core      one small EC2 (always on): Caddy, Studio web + API (STUDIO_ROLE=web), MySQL for studio_db
#   workers   ECS Fargate (Spot) tasks of the same Studio image with STUDIO_ROLE=worker: they take jobs from the
#             database queue and run the AI builders. The core sets how many run (0 when nothing is queued).
#   files     EFS, mounted by the core and every worker at the project folders (specs, gen-projects, gen-sites,
#             site-specs, studio-data), so a build's output is where the API and the browser runtime read it
#
# No NAT gateway (≈$32/month): workers run in public subnets with a public IP for outbound (Claude, npm), and accept no
# inbound traffic at all. Apply with:  cd deploy/aws && terraform init && terraform apply -var-file=studio.tfvars

terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.80" }
  }
}

provider "aws" {
  region = var.region
  default_tags { tags = { app = "studio" } }
}

data "aws_availability_zones" "here" { state = "available" }

# ---------------------------------------------------------------- network

resource "aws_vpc" "main" {
  cidr_block           = "10.40.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags                 = { Name = "studio" }
}

resource "aws_internet_gateway" "main" { vpc_id = aws_vpc.main.id }

resource "aws_subnet" "public" {
  count                   = 2
  vpc_id                  = aws_vpc.main.id
  cidr_block              = cidrsubnet(aws_vpc.main.cidr_block, 8, count.index)
  availability_zone       = data.aws_availability_zones.here.names[count.index]
  map_public_ip_on_launch = true
  tags                    = { Name = "studio-public-${count.index}" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }
}

resource "aws_route_table_association" "public" {
  count          = 2
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

# core: the web from anywhere, SSH from your address only
resource "aws_security_group" "core" {
  name   = "studio-core"
  vpc_id = aws_vpc.main.id
  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.ssh_cidr]
  }
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# workers: nothing comes in; out to the internet (Claude, packages) and to the core's MySQL
resource "aws_security_group" "worker" {
  name   = "studio-worker"
  vpc_id = aws_vpc.main.id
  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# the core's MySQL (studio_db and MySQL apps' databases), reachable from the workers only
resource "aws_security_group_rule" "mysql_from_workers" {
  type                     = "ingress"
  security_group_id        = aws_security_group.core.id
  from_port                = 3306
  to_port                  = 3306
  protocol                 = "tcp"
  source_security_group_id = aws_security_group.worker.id
}

resource "aws_security_group" "efs" {
  name   = "studio-efs"
  vpc_id = aws_vpc.main.id
  ingress {
    from_port       = 2049
    to_port         = 2049
    protocol        = "tcp"
    security_groups = [aws_security_group.core.id, aws_security_group.worker.id]
  }
}

# ---------------------------------------------------------------- shared project files

resource "aws_efs_file_system" "projects" {
  encrypted        = true
  performance_mode = "generalPurpose"
  throughput_mode  = "elastic"
  lifecycle_policy { transition_to_ia = "AFTER_30_DAYS" }
  tags = { Name = "studio-projects" }
}

resource "aws_efs_mount_target" "projects" {
  count           = 2
  file_system_id  = aws_efs_file_system.projects.id
  subnet_id       = aws_subnet.public[count.index].id
  security_groups = [aws_security_group.efs.id]
}

# every file written as the same user, whether by the core or a worker
resource "aws_efs_access_point" "projects" {
  file_system_id = aws_efs_file_system.projects.id
  posix_user {
    uid = 1000
    gid = 1000
  }
  root_directory {
    path = "/studio"
    creation_info {
      owner_uid   = 1000
      owner_gid   = 1000
      permissions = "0755"
    }
  }
}

# ---------------------------------------------------------------- core server

data "aws_ami" "ubuntu_arm" {
  most_recent = true
  owners      = ["099720109477"] # Canonical
  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-arm64-server-*"]
  }
}

resource "aws_key_pair" "core" {
  key_name   = "studio-core"
  public_key = var.ssh_public_key
}

resource "aws_iam_role" "core" {
  name               = "studio-core"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" }, Action = "sts:AssumeRole" }] })
}

# the core sets how many workers run, and reads their state
resource "aws_iam_role_policy" "core_scale_workers" {
  name = "scale-workers"
  role = aws_iam_role.core.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ecs:UpdateService", "ecs:DescribeServices"], Resource = aws_ecs_service.worker.id },
      { Effect = "Allow", Action = ["ecs:ListTasks", "ecs:DescribeTasks"], Resource = "*" },
    ]
  })
}

resource "aws_iam_instance_profile" "core" {
  name = "studio-core"
  role = aws_iam_role.core.name
}

resource "aws_instance" "core" {
  ami                    = data.aws_ami.ubuntu_arm.id
  instance_type          = var.core_instance_type
  subnet_id              = aws_subnet.public[0].id
  vpc_security_group_ids = [aws_security_group.core.id]
  key_name               = aws_key_pair.core.key_name
  iam_instance_profile   = aws_iam_instance_profile.core.name
  root_block_device {
    volume_size = 40
    volume_type = "gp3"
  }
  # the project files on EFS, mounted where Studio reads them (deploy/setup-server.sh does the rest)
  user_data  = <<-EOT
    #!/bin/bash
    apt-get update -y && apt-get install -y nfs-common
    mkdir -p /mnt/studio
    echo "${aws_efs_file_system.projects.dns_name}:/ /mnt/studio nfs4 nfsvers=4.1,rsize=1048576,wsize=1048576,hard,timeo=600,retrans=2,noresvport,_netdev 0 0" >> /etc/fstab
    mount -a
  EOT
  tags       = { Name = "studio-core" }
  depends_on = [aws_efs_mount_target.projects]
}

resource "aws_eip" "core" {
  instance = aws_instance.core.id
  domain   = "vpc"
}

# ---------------------------------------------------------------- workers

resource "aws_ecr_repository" "studio" {
  name                 = "studio"
  image_tag_mutability = "MUTABLE"
  image_scanning_configuration { scan_on_push = true }
}

resource "aws_ecr_lifecycle_policy" "studio" {
  repository = aws_ecr_repository.studio.name
  policy     = jsonencode({ rules = [{ rulePriority = 1, description = "keep the last 5 images", selection = { tagStatus = "any", countType = "imageCountMoreThan", countNumber = 5 }, action = { type = "expire" } }] })
}

resource "aws_cloudwatch_log_group" "worker" {
  name              = "/studio/worker"
  retention_in_days = 14
}

resource "aws_ecs_cluster" "main" { name = "studio" }

resource "aws_ecs_cluster_capacity_providers" "main" {
  cluster_name       = aws_ecs_cluster.main.name
  capacity_providers = ["FARGATE", "FARGATE_SPOT"]
}

resource "aws_iam_role" "task_execution" {
  name               = "studio-task-execution"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { Service = "ecs-tasks.amazonaws.com" }, Action = "sts:AssumeRole" }] })
}

resource "aws_iam_role_policy_attachment" "task_execution" {
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# the worker's own secrets, read at start (never baked into the image)
resource "aws_ssm_parameter" "worker_env" {
  # keyed by the names (not secret); the values stay sensitive
  for_each = toset(nonsensitive(keys(var.worker_secrets)))
  name     = "/studio/worker/${each.key}"
  type     = "SecureString"
  value    = var.worker_secrets[each.key]
}

resource "aws_iam_role_policy" "task_execution_secrets" {
  name = "read-worker-secrets"
  role = aws_iam_role.task_execution.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = ["ssm:GetParameters"], Resource = [for p in aws_ssm_parameter.worker_env : p.arn] }]
  })
}

# what a running worker may do on AWS: nothing beyond the files (mounted through the access point)
resource "aws_iam_role" "task" {
  name               = "studio-worker-task"
  assume_role_policy = jsonencode({ Version = "2012-10-17", Statement = [{ Effect = "Allow", Principal = { Service = "ecs-tasks.amazonaws.com" }, Action = "sts:AssumeRole" }] })
}

resource "aws_ecs_task_definition" "worker" {
  family                   = "studio-worker"
  requires_compatibilities = ["FARGATE"]
  network_mode             = "awsvpc"
  cpu                      = var.worker_cpu
  memory                   = var.worker_memory
  execution_role_arn       = aws_iam_role.task_execution.arn
  task_role_arn            = aws_iam_role.task.arn
  runtime_platform {
    cpu_architecture        = "ARM64"
    operating_system_family = "LINUX"
  }
  ephemeral_storage { size_in_gib = 50 }
  volume {
    name = "projects"
    efs_volume_configuration {
      file_system_id     = aws_efs_file_system.projects.id
      transit_encryption = "ENABLED"
      authorization_config {
        access_point_id = aws_efs_access_point.projects.id
        iam             = "DISABLED"
      }
    }
  }
  container_definitions = jsonencode([{
    name      = "worker"
    image     = "${aws_ecr_repository.studio.repository_url}:${var.image_tag}"
    essential = true
    environment = [
      { name = "STUDIO_ROLE", value = "worker" },
      { name = "STUDIO_WEB_URL", value = "https://studio.${var.domain}" },
      { name = "STUDIO_CLAUDE_AUTH", value = "api-key" },
    ]
    secrets     = [for k, p in aws_ssm_parameter.worker_env : { name = k, valueFrom = p.arn }]
    mountPoints = [{ sourceVolume = "projects", containerPath = "/mnt/studio" }]
    # a stop (scale-in, Spot) gives the worker two minutes to save what it has and hand the job back
    stopTimeout = 120
    logConfiguration = {
      logDriver = "awslogs"
      options   = { "awslogs-group" = aws_cloudwatch_log_group.worker.name, "awslogs-region" = var.region, "awslogs-stream-prefix" = "worker" }
    }
  }])
}

resource "aws_ecs_service" "worker" {
  name            = "studio-worker"
  cluster         = aws_ecs_cluster.main.id
  task_definition = aws_ecs_task_definition.worker.arn
  desired_count   = 0
  capacity_provider_strategy {
    capacity_provider = var.use_spot ? "FARGATE_SPOT" : "FARGATE"
    weight            = 1
  }
  network_configuration {
    subnets          = aws_subnet.public[*].id
    security_groups  = [aws_security_group.worker.id]
    assign_public_ip = true
  }
  # the core decides the count (studio/api/src/studio/cloud/worker-scaler.ts): Terraform must not reset it
  lifecycle { ignore_changes = [desired_count] }
}

# ---------------------------------------------------------------- spend alarm

resource "aws_budgets_budget" "monthly" {
  name         = "studio-monthly"
  budget_type  = "COST"
  limit_amount = var.monthly_budget_usd
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
  dynamic "notification" {
    for_each = [50, 80, 100]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.alert_email]
    }
  }
}
