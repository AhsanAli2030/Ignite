#!/usr/bin/env bash
# Build the Studio image for ARM64 (Graviton Fargate) and push it to the ECR repository Terraform made.
#
#   bash deploy/aws/push-image.sh            # tag = the current git commit
#
# Needs: docker (with buildx), the AWS CLI signed in (aws configure), and `terraform apply` done once in deploy/aws.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

REPO_URL="$(cd deploy/aws && terraform output -raw ecr_repository_url)"
REGION="$(echo "$REPO_URL" | cut -d. -f4)"
TAG="${1:-$(git rev-parse --short HEAD)$(git diff --quiet || echo -dirty)}"

aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "${REPO_URL%%/*}"
docker buildx build --platform linux/arm64 -f deploy/aws/Dockerfile -t "$REPO_URL:$TAG" -t "$REPO_URL:latest" --push .

echo
echo "Pushed $REPO_URL:$TAG"
echo "Roll the workers onto it:  cd deploy/aws && terraform apply -var image_tag=$TAG -var-file=studio.tfvars"
