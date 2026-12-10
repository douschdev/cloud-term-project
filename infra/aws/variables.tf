variable "project_name" {
  description = "Short project identifier used in AWS resource naming"
  type        = string
  default     = "receiptbox"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "prod"
}

variable "aws_region" {
  description = "AWS region for S3, Lambda, and Secrets Manager"
  type        = string
  default     = "eu-central-1"
}

variable "azure_webhook_url" {
  description = "Azure Container Apps webhook endpoint called by AWS Lambda after processing a receipt"
  type        = string
  default     = "https://placeholder.invalid/api/webhooks/receipt-processed"
}

variable "allowed_origins" {
  description = "Browser origins allowed to upload receipts via S3 presigned URLs"
  type        = list(string)
  default     = ["http://localhost:5173"]
}

variable "lambda_bundle_path" {
  description = "Path to the compiled AWS Lambda single-file CJS bundle"
  type        = string
  default     = "../../apps/receipt-processor/dist/index.js"
}
