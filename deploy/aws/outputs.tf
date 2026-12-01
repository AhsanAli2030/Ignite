output "core_public_ip" {
  description = "Point studio.<domain> and *.<domain> here (or use <ip>.sslip.io)"
  value       = aws_eip.core.public_ip
}

output "core_private_ip" {
  description = "The workers reach MySQL here (DATABASE_URL in worker_secrets)"
  value       = aws_instance.core.private_ip
}

output "ecr_repository_url" {
  description = "Where deploy/aws/push-image.sh pushes the Studio image"
  value       = aws_ecr_repository.studio.repository_url
}

output "efs_id" {
  value = aws_efs_file_system.projects.id
}

output "worker_scaling_env" {
  description = "Put these in the core's studio/api/.env so it scales the workers"
  value = {
    STUDIO_SCALER      = "ecs"
    STUDIO_ECS_REGION  = var.region
    STUDIO_ECS_CLUSTER = aws_ecs_cluster.main.name
    STUDIO_ECS_SERVICE = aws_ecs_service.worker.name
  }
}
