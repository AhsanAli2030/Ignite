# Studio on one EC2 server, as it ran on 13.203.231.195 until 2026-12-10 (docs/studio-move-server.md):
#
#   the server   Caddy (HTTPS), Studio web :3200 + API :3201 (systemd), MySQL 8.4 in Docker (studio_db), Chrome
#   E2B          every build runs in an E2B sandbox (STUDIO_RUNNER=e2b); nothing here changes them
#   browsers     finished apps and websites run in people's browsers (WebContainer on PGlite)
#
# This makes the network, firewall, key, server, fixed address and daily disk snapshots. With backup_dir set it then
# runs deploy/restore-server.sh, which installs everything and brings back the database, files and settings.
#
#   cd deploy/terraform && cp terraform.tfvars.example terraform.tfvars && nano terraform.tfvars
#   terraform init && terraform apply

locals {
  # images are found by name, Canonical's account only; Ubuntu's release names are matched by a wildcard
  ami_name   = "ubuntu/images/hvm-ssd*/ubuntu-*-${var.ubuntu_version}-amd64-server-*"
  ami_id     = var.ami_id != "" ? var.ami_id : data.aws_ami.ubuntu[0].id
  public_ip  = aws_eip.studio.public_ip
  host       = var.domain != "" ? var.domain : "${local.public_ip}.sslip.io"
  studio_url = "https://studio.${local.host}"
  api_url    = "https://api.${local.host}"
  restore_args = join(" ", compact([
    var.domain != "" ? "--domain ${var.domain}" : "",
    var.restore_latest ? "--latest" : "",
    var.restore_test ? "--test" : "",
  ]))
}

data "aws_availability_zones" "here" {
  state = "available"
}

data "aws_ami" "ubuntu" {
  count       = var.ami_id == "" ? 1 : 0
  most_recent = true
  owners      = ["099720109477"] # Canonical
  filter {
    name   = "name"
    values = [local.ami_name]
  }
  filter {
    name   = "architecture"
    values = ["x86_64"]
  }
  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# ---------------------------------------------------------------- network

resource "aws_vpc" "studio" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true
  tags                 = { Name = var.name }
}

resource "aws_internet_gateway" "studio" {
  vpc_id = aws_vpc.studio.id
  tags   = { Name = var.name }
}

resource "aws_subnet" "public" {
  vpc_id                  = aws_vpc.studio.id
  cidr_block              = cidrsubnet(var.vpc_cidr, 8, 1)
  availability_zone       = data.aws_availability_zones.here.names[0]
  map_public_ip_on_launch = true
  tags                    = { Name = "${var.name}-public" }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.studio.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.studio.id
  }
  tags = { Name = "${var.name}-public" }
}

resource "aws_route_table_association" "public" {
  subnet_id      = aws_subnet.public.id
  route_table_id = aws_route_table.public.id
}

# ---------------------------------------------------------------- firewall

resource "aws_security_group" "studio" {
  name        = var.name
  description = "Studio: HTTPS for everyone, SSH for the admins"
  vpc_id      = aws_vpc.studio.id
  tags        = { Name = var.name }
}

resource "aws_vpc_security_group_ingress_rule" "ssh" {
  for_each          = toset(var.ssh_cidrs)
  security_group_id = aws_security_group.studio.id
  description       = "SSH"
  ip_protocol       = "tcp"
  from_port         = 22
  to_port           = 22
  cidr_ipv4         = each.value
}

# 80: Let's Encrypt's checks and the redirect to HTTPS; 443: Studio, its API and every preview (Caddy)
resource "aws_vpc_security_group_ingress_rule" "web" {
  for_each          = toset(["80", "443"])
  security_group_id = aws_security_group.studio.id
  description       = each.value == "80" ? "HTTP (certificates, redirect)" : "HTTPS"
  ip_protocol       = "tcp"
  from_port         = tonumber(each.value)
  to_port           = tonumber(each.value)
  cidr_ipv4         = "0.0.0.0/0"
}

resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.studio.id
  description       = "Out: Claude, E2B, GitHub, npm, apt, Docker Hub"
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

# ---------------------------------------------------------------- server

resource "aws_key_pair" "studio" {
  key_name   = var.name
  public_key = trimspace(var.ssh_public_key)
}

resource "aws_instance" "studio" {
  ami                     = local.ami_id
  instance_type           = var.instance_type
  subnet_id               = aws_subnet.public.id
  vpc_security_group_ids  = [aws_security_group.studio.id]
  key_name                = aws_key_pair.studio.key_name
  disable_api_termination = var.termination_protection

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.disk_gb
    encrypted             = true
    delete_on_termination = true
    tags                  = { Name = var.name, snapshot = var.daily_snapshots ? var.name : "no" }
  }

  metadata_options {
    http_tokens   = "required" # IMDSv2 only
    http_endpoint = "enabled"
  }

  # everything else is installed by deploy/setup-server.sh (through restore-server.sh), not at boot
  user_data = <<-EOT
    #cloud-config
    hostname: ${var.name}
    timezone: UTC
  EOT

  tags = { Name = var.name }

  lifecycle {
    # a newer Ubuntu image must not replace a running server (and its data) on the next apply
    ignore_changes = [ami, user_data]
  }
}

# a fixed address: the sslip.io names, Google sign-in and every preview link depend on it
resource "aws_eip" "studio" {
  domain = "vpc"
  tags   = { Name = var.name }
}

resource "aws_eip_association" "studio" {
  instance_id   = aws_instance.studio.id
  allocation_id = aws_eip.studio.id
}

# ---------------------------------------------------------------- daily disk snapshots

data "aws_iam_policy_document" "dlm_assume" {
  count = var.daily_snapshots ? 1 : 0
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["dlm.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "dlm" {
  count              = var.daily_snapshots ? 1 : 0
  name               = "${var.name}-snapshots"
  assume_role_policy = data.aws_iam_policy_document.dlm_assume[0].json
}

resource "aws_iam_role_policy_attachment" "dlm" {
  count      = var.daily_snapshots ? 1 : 0
  role       = aws_iam_role.dlm[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSDataLifecycleManagerServiceRole"
}

resource "aws_dlm_lifecycle_policy" "daily" {
  count              = var.daily_snapshots ? 1 : 0
  description        = "${var.name}: daily snapshot of the server's disk"
  execution_role_arn = aws_iam_role.dlm[0].arn
  state              = "ENABLED"

  policy_details {
    resource_types = ["VOLUME"]
    target_tags    = { snapshot = var.name }
    schedule {
      name      = "daily"
      copy_tags = true
      create_rule {
        interval      = 24
        interval_unit = "HOURS"
        times         = ["21:30"] # UTC: 02:30 in Pakistan
      }
      retain_rule {
        count = var.snapshot_days
      }
    }
  }
}

# ---------------------------------------------------------------- restore

# With backup_dir set: install Studio on the new server and bring back the database, files and settings. It runs
# again only if the server is replaced. A failure leaves the server standing: fix the cause and run
# `terraform apply -replace=terraform_data.restore[0]`, or run the printed restore command by hand.
resource "terraform_data" "restore" {
  count            = var.backup_dir != "" ? 1 : 0
  triggers_replace = [aws_instance.studio.id]
  depends_on       = [aws_eip_association.studio, aws_route_table_association.public, aws_vpc_security_group_ingress_rule.ssh]

  lifecycle {
    precondition {
      condition     = var.ssh_private_key_path != ""
      error_message = "backup_dir is set, so ssh_private_key_path must be too (the restore logs in with it)."
    }
  }

  provisioner "local-exec" {
    interpreter = ["bash", "-c"]
    command     = "bash '${abspath("${path.module}/../restore-server.sh")}' 'ubuntu@${local.public_ip}' '${pathexpand(var.ssh_private_key_path)}' '${pathexpand(var.backup_dir)}' ${local.restore_args}"
  }
}
