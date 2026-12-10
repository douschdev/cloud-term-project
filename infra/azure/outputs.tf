output "resource_group_name" {
  value = azurerm_resource_group.main.name
}

output "swa_name" {
  value = azurerm_static_web_app.web.name
}

output "swa_url" {
  value = "https://${azurerm_static_web_app.web.default_host_name}"
}

output "api_fqdn" {
  value = azurerm_container_app.api.ingress[0].fqdn
}

output "api_url" {
  value = "https://${azurerm_container_app.api.ingress[0].fqdn}"
}

output "webhook_url" {
  value = "https://${azurerm_container_app.api.ingress[0].fqdn}/api/webhooks/receipt-processed"
}

output "container_app_name" {
  value = azurerm_container_app.api.name
}

output "key_vault_name" {
  value = azurerm_key_vault.main.name
}

output "entra_tenant_id" {
  value = local.entra_tenant_id
}

output "entra_client_id" {
  value = local.entra_client_id
}

output "entra_api_scope" {
  value = "api://${local.entra_client_id}/access_as_user"
}
