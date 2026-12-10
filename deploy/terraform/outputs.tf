output "public_ip" {
  description = "The server's fixed address (Elastic IP)."
  value       = local.public_ip
}

output "ssh" {
  description = "Log in to the server."
  value       = "ssh -i ${var.ssh_private_key_path != "" ? var.ssh_private_key_path : "<your-key>"} ubuntu@${local.public_ip}"
}

output "studio_url" {
  value = local.studio_url
}

output "api_url" {
  value = local.api_url
}

output "google_oauth" {
  description = "Add these to the Google OAuth client Studio uses (Google Cloud Console > APIs & Services > Credentials)."
  value = {
    authorised_javascript_origin = local.studio_url
    authorised_redirect_uri      = "${local.api_url}/apis/v1/auth/google/callback"
  }
}

output "dns_records" {
  description = "With your own domain: the A records to make on Cloudflare (proxied)."
  value       = { for name in ["studio", "api", "*"] : "${name}.${var.domain}" => local.public_ip if var.domain != "" }
}

output "restore_command" {
  description = "Restores Studio from a backup by hand (what backup_dir does by itself)."
  value       = "bash deploy/restore-server.sh ubuntu@${local.public_ip} <your-key> <backup-folder>${local.restore_args != "" ? " ${local.restore_args}" : ""}"
}
