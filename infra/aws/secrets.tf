resource "random_password" "webhook_hmac" {
  length  = 48
  special = false
}

resource "aws_secretsmanager_secret" "webhook" {
  name                    = "${var.project_name}/${var.environment}/webhook-config-${random_string.suffix.result}"
  description             = "Azure API callback URL and HMAC-SHA256 signing key for ReceiptBox Lambda"
  recovery_window_in_days = 0
}

resource "aws_secretsmanager_secret_version" "webhook" {
  secret_id = aws_secretsmanager_secret.webhook.id
  secret_string = jsonencode({
    webhookUrl        = var.azure_webhook_url
    webhookHmacSecret = random_password.webhook_hmac.result
  })
}
