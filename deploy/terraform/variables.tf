variable "region" {
  description = "AWS region for the server (the old one ran in ap-south-1, Mumbai)."
  type        = string
  default     = "ap-south-1"
}

variable "name" {
  description = "Name given to every resource (instance, network, security group, key)."
  type        = string
  default     = "studio"
  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{1,30}$", var.name))
    error_message = "name: lower-case letters, digits and dashes, 2 to 31 characters, starting with a letter."
  }
}

variable "instance_type" {
  description = "EC2 type. Builds run in E2B, so the server only serves Studio: t3.large (2 vCPU, 8 GB) is what the old server ran on."
  type        = string
  default     = "t3.large"
  validation {
    # the setup installs Chrome for x86 Ubuntu 26.04, and arm64 Chromium has no build for it: stay on x86
    condition     = !can(regex("^[a-z]+[0-9]+g[a-z]*\\.", var.instance_type))
    error_message = "instance_type: use an x86 type (t3, m6i, m7i …), not a Graviton one (t4g, m7g …)."
  }
}

variable "ubuntu_version" {
  description = "Ubuntu release of the server's image (26.04 is what the old server ran; 24.04 works too)."
  type        = string
  default     = "26.04"
  validation {
    condition     = contains(["22.04", "24.04", "26.04"], var.ubuntu_version)
    error_message = "ubuntu_version: 22.04, 24.04 or 26.04 (what deploy/setup-server.sh supports)."
  }
}

variable "ami_id" {
  description = "A specific image instead of the newest official Ubuntu one (leave empty)."
  type        = string
  default     = ""
}

variable "disk_gb" {
  description = "Size of the server's disk. The old one had 28 GB and was always short: generated apps, website caches and browser kits grow."
  type        = number
  default     = 60
  validation {
    condition     = var.disk_gb >= 30
    error_message = "disk_gb: at least 30 (the setup alone needs 12 GB free)."
  }
}

variable "ssh_public_key" {
  description = "Public half of the SSH key you log in with (the one line of its .pub file, pasted as text)."
  type        = string
  validation {
    condition     = can(regex("^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp[0-9]+) ", var.ssh_public_key))
    error_message = "ssh_public_key: the text of an OpenSSH public key (ssh-ed25519 …, ssh-rsa … or ecdsa-sha2-…)."
  }
}

variable "ssh_private_key_path" {
  description = "Path, on this computer, of the private key that matches ssh_public_key. Only used to run the restore after the server is made."
  type        = string
  default     = ""
}

variable "ssh_cidrs" {
  description = "Who may open SSH (port 22). Narrow it to your own address, e.g. [\"203.0.113.7/32\"]."
  type        = list(string)
  default     = ["0.0.0.0/0"]
  validation {
    condition     = alltrue([for c in var.ssh_cidrs : can(cidrnetmask(c))])
    error_message = "ssh_cidrs: IPv4 ranges such as 203.0.113.7/32."
  }
}

variable "vpc_cidr" {
  description = "Address range of the server's own network."
  type        = string
  default     = "10.60.0.0/16"
}

variable "domain" {
  description = "Your own domain on Cloudflare, or empty: Studio is then at studio.<elastic-ip>.sslip.io with Let's Encrypt certificates."
  type        = string
  default     = ""
}

variable "backup_dir" {
  description = "A folder made by deploy/backup-server.sh. Set, the new server is restored from it as soon as it exists (deploy/restore-server.sh); empty, only the server is made."
  type        = string
  default     = ""
}

variable "restore_latest" {
  description = "Restore with the branch's newest commit instead of the commit the old server ran."
  type        = bool
  default     = false
}

variable "restore_test" {
  description = "Restore a test copy: no E2B key, so it never touches the real build sandboxes (builds run on the server itself)."
  type        = bool
  default     = false
}

variable "daily_snapshots" {
  description = "Keep a snapshot of the server's disk every day (the last snapshot_days of them)."
  type        = bool
  default     = true
}

variable "snapshot_days" {
  description = "How many daily disk snapshots to keep."
  type        = number
  default     = 7
}

variable "termination_protection" {
  description = "Refuse to terminate the instance (terraform destroy too) until this is set to false again."
  type        = bool
  default     = false
}
