variable "project_name" {
  description = "Short project identifier used in Azure resource naming"
  type        = string
  default     = "receiptbox"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "prod"
}

variable "location" {
  description = "Primary Azure region for Container Apps, Cosmos DB, and Key Vault"
  type        = string
  default     = "swedencentral"
}

variable "swa_location" {
  description = "Azure Static Web Apps supported region (Free tier)"
  type        = string
  default     = "westeurope"
}

variable "api_image" {
  description = "Container image URI for the ReceiptBox API on GitHub Container Registry"
  type        = string
  default     = "ghcr.io/douschdev/cloud-term-project-api:latest"
}

variable "aws_region" {
  description = "AWS region hosting the private S3 receipts bucket"
  type        = string
  default     = "eu-central-1"
}

variable "manage_entra_app" {
  description = "Create Microsoft Entra ID App Registration via Terraform (set false if using an existing app)"
  type        = bool
  default     = true
}

variable "existing_entra_client_id" {
  description = "Existing Entra ID Application (client) ID when manage_entra_app is false"
  type        = string
  default     = ""
}
