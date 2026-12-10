resource "random_uuid" "api_scope" {}

resource "azuread_application" "receiptbox" {
  count            = var.manage_entra_app ? 1 : 0
  display_name     = "${var.project_name}-${var.environment}"
  sign_in_audience = "AzureADMyOrg"

  api {
    requested_access_token_version = 2

    oauth2_permission_scope {
      admin_consent_description  = "Allow the user to access ReceiptBox API on their behalf."
      admin_consent_display_name = "Access ReceiptBox API"
      enabled                    = true
      id                         = random_uuid.api_scope.result
      type                       = "User"
      user_consent_description   = "Allow ReceiptBox to manage your expenses and receipts."
      user_consent_display_name  = "Access ReceiptBox API"
      value                      = "access_as_user"
    }
  }

  single_page_application {
    redirect_uris = [
      "https://${azurerm_static_web_app.web.default_host_name}/",
      "http://localhost:5173/",
    ]
  }
}

resource "azuread_application_identifier_uri" "api" {
  count          = var.manage_entra_app ? 1 : 0
  application_id = azuread_application.receiptbox[0].id
  identifier_uri = "api://${azuread_application.receiptbox[0].client_id}"
}

resource "azuread_service_principal" "receiptbox" {
  count     = var.manage_entra_app ? 1 : 0
  client_id = azuread_application.receiptbox[0].client_id
}

locals {
  entra_client_id = var.manage_entra_app ? azuread_application.receiptbox[0].client_id : var.existing_entra_client_id
  entra_tenant_id = data.azurerm_client_config.current.tenant_id
}
