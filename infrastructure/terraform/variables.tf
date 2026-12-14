variable "region" {
  type    = string
  default = "ap-south-1"
}
variable "name" {
  type    = string
  default = "kartzy"
}
variable "image_tag" {
  type        = string
  description = "Image tag pushed by CI (git SHA)."
  default     = "latest"
}
variable "certificate_arn" {
  type        = string
  description = "ACM certificate for HTTPS on the load balancer. Leave empty for HTTP only (testing)."
  default     = ""
}
variable "site_url" {
  type    = string
  default = "http://localhost"
}
variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}
variable "redis_node_type" {
  type    = string
  default = "cache.t4g.micro"
}
variable "api_count" {
  type    = number
  default = 2
}
variable "web_count" {
  type    = number
  default = 2
}
