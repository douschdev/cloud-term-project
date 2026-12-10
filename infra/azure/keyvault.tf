resource "azurerm_key_vault" "main" {
  name                       = "kv-${var.project_name}-${random_string.suffix.result}"
  location                   = azurerm_resource_group.main.location
  resource_group_name        = azurerm_resource_group.main.name
  tenant_id                  = data.azurerm_client_config.current.tenant_id
  sku_name                   = "standard"
  rbac_authorization_enabled = true
  soft_delete_retention_days = 7
  purge_protection_enabled   = false

  tags = {
    project     = var.project_name
    environment = var.environment
    managed_by  = "terraform"
  }
}

resource "azurerm_user_assigned_identity" "api" {
  name                = "id-${var.project_name}-api-${var.environment}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
}

# Allow Terraform / GitHub Actions OIDC deployer to manage Key Vault secrets
resource "azurerm_role_assignment" "deployer_kv_officer" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets Officer"
  principal_id         = data.azurerm_client_config.current.object_id
}

# Allow Azure Container Apps Managed Identity to read Key Vault secrets only
resource "azurerm_role_assignment" "api_kv_user" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.api.principal_id
}

# Wait briefly for Azure RBAC propagation on initial deployment
resource "time_sleep" "wait_for_kv_rbac" {
  depends_on = [
    azurerm_role_assignment.deployer_kv_officer,
    azurerm_role_assignment.api_kv_user,
  ]
  create_duration = "25s"
}

resource "azurerm_key_vault_secret" "cosmos_primary_key" {
  name         = "cosmos-primary-key"
  value        = azurerm_cosmosdb_account.main.primary_key
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.wait_for_kv_rbac]
}

# Cross-cloud secrets synchronized from AWS by the OIDC CD workflow
resource "azurerm_key_vault_secret" "aws_s3_bucket" {
  name         = "aws-s3-bucket"
  value        = "pending-aws-sync"
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.wait_for_kv_rbac]

  lifecycle {
    ignore_changes = [value]
  }
}

resource "azurerm_key_vault_secret" "aws_access_key_id" {
  name         = "aws-access-key-id"
  value        = "pending-aws-sync"
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.wait_for_kv_rbac]

  lifecycle {
    ignore_changes = [value]
  }
}

resource "azurerm_key_vault_secret" "aws_secret_access_key" {
  name         = "aws-secret-access-key"
  value        = "pending-aws-sync"
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.wait_for_kv_rbac]

  lifecycle {
    ignore_changes = [value]
  }
}

resource "azurerm_key_vault_secret" "webhook_hmac_secret" {
  name         = "webhook-hmac-secret"
  value        = "pending-aws-sync"
  key_vault_id = azurerm_key_vault.main.id
  depends_on   = [time_sleep.wait_for_kv_rbac]

  lifecycle {
    ignore_changes = [value]
  }
}
