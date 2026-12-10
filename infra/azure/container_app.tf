resource "azurerm_log_analytics_workspace" "main" {
  name                = "log-${var.project_name}-${var.environment}-${random_string.suffix.result}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
}

resource "azurerm_container_app_environment" "main" {
  name                       = "cae-${var.project_name}-${var.environment}"
  location                   = azurerm_resource_group.main.location
  resource_group_name        = azurerm_resource_group.main.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.main.id
}

resource "azurerm_container_app" "api" {
  name                         = "ca-${var.project_name}-api-${var.environment}"
  container_app_environment_id = azurerm_container_app_environment.main.id
  resource_group_name          = azurerm_resource_group.main.name
  revision_mode                = "Single"

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.api.id]
  }

  # All sensitive values referenced securely from Azure Key Vault via Managed Identity
  secret {
    name                = "cosmos-primary-key"
    key_vault_secret_id = azurerm_key_vault_secret.cosmos_primary_key.versionless_id
    identity            = azurerm_user_assigned_identity.api.id
  }

  secret {
    name                = "aws-s3-bucket"
    key_vault_secret_id = azurerm_key_vault_secret.aws_s3_bucket.versionless_id
    identity            = azurerm_user_assigned_identity.api.id
  }

  secret {
    name                = "aws-access-key-id"
    key_vault_secret_id = azurerm_key_vault_secret.aws_access_key_id.versionless_id
    identity            = azurerm_user_assigned_identity.api.id
  }

  secret {
    name                = "aws-secret-access-key"
    key_vault_secret_id = azurerm_key_vault_secret.aws_secret_access_key.versionless_id
    identity            = azurerm_user_assigned_identity.api.id
  }

  secret {
    name                = "webhook-hmac-secret"
    key_vault_secret_id = azurerm_key_vault_secret.webhook_hmac_secret.versionless_id
    identity            = azurerm_user_assigned_identity.api.id
  }

  template {
    min_replicas = 0
    max_replicas = 2

    container {
      name   = "receiptbox-api"
      image  = var.api_image
      cpu    = 0.25
      memory = "0.5Gi"

      env {
        name  = "PORT"
        value = "8080"
      }
      env {
        name  = "AUTH_MODE"
        value = "entra"
      }
      env {
        name  = "ENTRA_TENANT_ID"
        value = local.entra_tenant_id
      }
      env {
        name  = "ENTRA_CLIENT_ID"
        value = local.entra_client_id
      }
      env {
        name  = "CORS_ORIGINS"
        value = "https://${azurerm_static_web_app.web.default_host_name},http://localhost:5173"
      }
      env {
        name  = "COSMOS_ENDPOINT"
        value = azurerm_cosmosdb_account.main.endpoint
      }
      env {
        name        = "COSMOS_KEY"
        secret_name = "cosmos-primary-key"
      }
      env {
        name  = "COSMOS_DATABASE"
        value = azurerm_cosmosdb_sql_database.main.name
      }
      env {
        name  = "COSMOS_CONTAINER"
        value = azurerm_cosmosdb_sql_container.expenses.name
      }
      env {
        name  = "AWS_REGION"
        value = var.aws_region
      }
      env {
        name        = "AWS_S3_BUCKET"
        secret_name = "aws-s3-bucket"
      }
      env {
        name        = "AWS_ACCESS_KEY_ID"
        secret_name = "aws-access-key-id"
      }
      env {
        name        = "AWS_SECRET_ACCESS_KEY"
        secret_name = "aws-secret-access-key"
      }
      env {
        name        = "WEBHOOK_HMAC_SECRET"
        secret_name = "webhook-hmac-secret"
      }

      liveness_probe {
        transport = "HTTP"
        port      = 8080
        path      = "/health"
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = 8080
    transport        = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  depends_on = [
    time_sleep.wait_for_kv_rbac,
    azurerm_key_vault_secret.cosmos_primary_key,
    azurerm_key_vault_secret.aws_s3_bucket,
    azurerm_key_vault_secret.aws_access_key_id,
    azurerm_key_vault_secret.aws_secret_access_key,
    azurerm_key_vault_secret.webhook_hmac_secret,
  ]

  tags = {
    project     = var.project_name
    environment = var.environment
    managed_by  = "terraform"
  }
}
