terraform {
  # Configured dynamically via -backend-config flags in GitHub Actions or local backend.hcl
  backend "azurerm" {}
}
