# `terraform test` (in deploy/terraform, Terraform >= 1.11 for override_during): checks the configuration against a mocked AWS. Nothing is created and no
# AWS credentials are needed. The runs with a backup are plans only, so the restore (a local command) never runs.

mock_provider "aws" {
  mock_data "aws_availability_zones" {
    defaults = { names = ["ap-south-1a", "ap-south-1b", "ap-south-1c"] }
  }
  mock_data "aws_ami" {
    defaults = { id = "ami-0123456789abcdef0" }
  }
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\",\"Statement\":[]}" }
  }
  override_resource {
    target = aws_eip.studio
    values = { public_ip = "203.0.113.10", id = "eipalloc-0123456789abcdef0" }
  }
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/studio-snapshots" }
  }
}

variables {
  ssh_public_key = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExampleExampleExampleExample test@example"
}

run "defaults_make_one_server_on_sslip" {
  command = apply

  assert {
    condition     = output.studio_url == "https://studio.203.0.113.10.sslip.io" && output.api_url == "https://api.203.0.113.10.sslip.io"
    error_message = "without a domain Studio must be at studio.<elastic-ip>.sslip.io"
  }
  assert {
    condition     = aws_instance.studio.instance_type == "t3.large" && aws_instance.studio.ami == "ami-0123456789abcdef0"
    error_message = "the server must be a t3.large from the official Ubuntu image"
  }
  assert {
    condition     = aws_instance.studio.root_block_device[0].volume_size == 60 && aws_instance.studio.root_block_device[0].encrypted && aws_instance.studio.root_block_device[0].volume_type == "gp3"
    error_message = "the disk must be 60 GB, gp3 and encrypted"
  }
  assert {
    condition     = aws_instance.studio.metadata_options[0].http_tokens == "required"
    error_message = "instance metadata must be IMDSv2 only"
  }
  assert {
    condition     = aws_eip_association.studio.instance_id == aws_instance.studio.id
    error_message = "the fixed address must be on the server"
  }
  assert {
    condition     = length(aws_vpc_security_group_ingress_rule.web) == 2 && aws_vpc_security_group_ingress_rule.web["443"].from_port == 443 && aws_vpc_security_group_ingress_rule.web["80"].cidr_ipv4 == "0.0.0.0/0"
    error_message = "80 and 443 must be open to everyone"
  }
  assert {
    condition     = length(aws_vpc_security_group_ingress_rule.ssh) == 1 && aws_vpc_security_group_ingress_rule.ssh["0.0.0.0/0"].from_port == 22
    error_message = "SSH must follow ssh_cidrs"
  }
  assert {
    condition     = length(aws_dlm_lifecycle_policy.daily) == 1 && aws_dlm_lifecycle_policy.daily[0].policy_details[0].schedule[0].retain_rule[0].count == 7
    error_message = "daily snapshots (7 kept) are on by default"
  }
  assert {
    condition     = aws_instance.studio.root_block_device[0].tags["snapshot"] == "studio" && aws_dlm_lifecycle_policy.daily[0].policy_details[0].target_tags["snapshot"] == "studio"
    error_message = "the snapshot policy must target the server's disk"
  }
  assert {
    condition     = length(terraform_data.restore) == 0
    error_message = "without backup_dir nothing is restored"
  }
  assert {
    condition     = output.google_oauth.authorised_redirect_uri == "https://api.203.0.113.10.sslip.io/apis/v1/auth/google/callback"
    error_message = "the Google redirect URI must be the API's callback"
  }
  assert {
    condition     = length(output.dns_records) == 0
    error_message = "no DNS records without a domain"
  }
}

run "own_domain" {
  command = apply
  variables {
    domain          = "studio-example.com"
    daily_snapshots = false
    ssh_cidrs       = ["198.51.100.7/32", "198.51.100.8/32"]
  }
  assert {
    condition     = output.studio_url == "https://studio.studio-example.com" && length(output.dns_records) == 3
    error_message = "a domain must give studio.<domain> and three DNS records"
  }
  assert {
    condition     = length(aws_dlm_lifecycle_policy.daily) == 0 && length(aws_iam_role.dlm) == 0
    error_message = "daily_snapshots = false must make no snapshot policy"
  }
  assert {
    condition     = length(aws_vpc_security_group_ingress_rule.ssh) == 2
    error_message = "one SSH rule per ssh_cidrs entry"
  }
}

run "backup_runs_the_restore" {
  command = plan
  # (a plan leaves computed values unknown unless told: the address is needed in the command)
  override_resource {
    target          = aws_eip.studio
    override_during = plan
    values          = { public_ip = "203.0.113.10", id = "eipalloc-0123456789abcdef0" }
  }
  variables {
    backup_dir           = "~/studio-server-backup-20261210"
    ssh_private_key_path = "~/.ssh/studio.pem"
    restore_test         = true
  }
  assert {
    condition     = length(terraform_data.restore) == 1
    error_message = "backup_dir must make the restore step"
  }
  assert {
    condition     = output.restore_command == "bash deploy/restore-server.sh ubuntu@203.0.113.10 <your-key> <backup-folder> --test"
    error_message = "the restore command must carry --test"
  }
}

run "backup_needs_a_key" {
  command = plan
  variables {
    backup_dir = "~/studio-server-backup-20261210"
  }
  expect_failures = [terraform_data.restore]
}

run "refuses_graviton" {
  command = plan
  variables {
    instance_type = "t4g.large"
  }
  expect_failures = [var.instance_type]
}

run "refuses_a_small_disk" {
  command = plan
  variables {
    disk_gb = 20
  }
  expect_failures = [var.disk_gb]
}

run "refuses_a_bad_key" {
  command = plan
  variables {
    ssh_public_key = "not a key"
  }
  expect_failures = [var.ssh_public_key]
}

run "explicit_image" {
  command = apply
  variables {
    ami_id         = "ami-0fedcba9876543210"
    ubuntu_version = "24.04"
  }
  assert {
    condition     = aws_instance.studio.ami == "ami-0fedcba9876543210" && length(data.aws_ami.ubuntu) == 0
    error_message = "ami_id must be used as given, with no image lookup"
  }
}
