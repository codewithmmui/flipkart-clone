terraform {
  required_version = ">= 1.6"
  required_providers {
    aws    = { source = "hashicorp/aws", version = "~> 5.70" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  # Configure a remote backend before real use, e.g.:
  # backend "s3" { bucket = "<state-bucket>" key = "kartzy/terraform.tfstate" region = "ap-south-1" dynamodb_table = "<lock-table>" }
}

provider "aws" {
  region = var.region
  default_tags { tags = { Project = "kartzy-demo", ManagedBy = "terraform" } }
}
