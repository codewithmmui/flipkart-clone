#!/usr/bin/env bash
# Runs the one-off migration task, then forces new deployments of the API and web services.
# Expects: CLUSTER, REGION, and task definitions/services named as in infrastructure/terraform.
set -euo pipefail
TAG="${1:?image tag}"
: "${CLUSTER:?}" "${REGION:?}"
NET=$(aws ecs describe-services --region "$REGION" --cluster "$CLUSTER" --services kartzy-api \
  --query 'services[0].networkConfiguration' --output json)
TASK=$(aws ecs run-task --region "$REGION" --cluster "$CLUSTER" --launch-type FARGATE \
  --task-definition kartzy-migrate --network-configuration "$NET" \
  --overrides "{\"containerOverrides\":[{\"name\":\"migrate\",\"image\":\"$(aws ecr describe-repositories --region "$REGION" --repository-names kartzy-migrate --query 'repositories[0].repositoryUri' --output text):$TAG\"}]}" \
  --query 'tasks[0].taskArn' --output text)
aws ecs wait tasks-stopped --region "$REGION" --cluster "$CLUSTER" --tasks "$TASK"
CODE=$(aws ecs describe-tasks --region "$REGION" --cluster "$CLUSTER" --tasks "$TASK" --query 'tasks[0].containers[0].exitCode' --output text)
[ "$CODE" = "0" ] || { echo "migration task failed ($CODE)"; exit 1; }
for svc in kartzy-api kartzy-web; do
  aws ecs update-service --region "$REGION" --cluster "$CLUSTER" --service "$svc" --force-new-deployment >/dev/null
done
aws ecs wait services-stable --region "$REGION" --cluster "$CLUSTER" --services kartzy-api kartzy-web
echo "Deployed $TAG"
