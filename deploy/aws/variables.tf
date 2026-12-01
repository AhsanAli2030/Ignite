variable "region" {
  description = "AWS region (Mumbai is closest to Pakistan)"
  type        = string
  default     = "ap-south-1"
}

variable "domain" {
  description = "Studio's domain (studio.<domain>, api.<domain>); a sslip.io name works for testing"
  type        = string
}

variable "ssh_public_key" {
  description = "The public key allowed to SSH into the core server"
  type        = string
}

variable "ssh_cidr" {
  description = "Your address for SSH, e.g. 203.0.113.7/32"
  type        = string
}

variable "core_instance_type" {
  description = "The always-on core: web, API, MySQL, Caddy (no builds run here)"
  type        = string
  default     = "t4g.medium"
}

variable "worker_cpu" {
  description = "vCPU units per worker task (4096 = 4 vCPU)"
  type        = number
  default     = 4096
}

variable "worker_memory" {
  description = "Memory per worker task, MiB"
  type        = number
  default     = 8192
}

variable "use_spot" {
  description = "Run workers on Fargate Spot (up to ~70% cheaper; an interrupted build is queued again)"
  type        = bool
  default     = true
}

variable "image_tag" {
  description = "The Studio image tag in ECR (deploy/aws/push-image.sh prints it)"
  type        = string
  default     = "latest"
}

variable "worker_secrets" {
  description = "Worker environment held as SSM SecureStrings: ANTHROPIC_API_KEY, DATABASE_URL (mysql://… at the core's private address), JWT_ACCESS_SECRET, JWT_REFRESH_SECRET"
  type        = map(string)
  sensitive   = true
}

variable "monthly_budget_usd" {
  description = "Monthly AWS spend that triggers emails at 50/80/100%"
  type        = string
  default     = "60"
}

variable "alert_email" {
  description = "Where budget alerts go"
  type        = string
}
