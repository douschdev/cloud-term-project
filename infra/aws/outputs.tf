output "receipts_bucket_name" {
  value = aws_s3_bucket.receipts.bucket
}

output "lambda_function_name" {
  value = aws_lambda_function.receipt_processor.function_name
}

output "webhook_secret_arn" {
  value = aws_secretsmanager_secret.webhook.arn
}

output "s3_signer_access_key_id" {
  value     = aws_iam_access_key.s3_signer.id
  sensitive = true
}

output "s3_signer_secret_access_key" {
  value     = aws_iam_access_key.s3_signer.secret
  sensitive = true
}

output "webhook_hmac_secret" {
  value     = random_password.webhook_hmac.result
  sensitive = true
}
