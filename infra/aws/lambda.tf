data "archive_file" "receipt_processor" {
  type        = "zip"
  source_file = var.lambda_bundle_path
  output_path = "${path.module}/build/receipt-processor.zip"
}

resource "aws_cloudwatch_log_group" "receipt_processor" {
  name              = "/aws/lambda/${var.project_name}-processor-${var.environment}"
  retention_in_days = 7
}

resource "aws_lambda_function" "receipt_processor" {
  function_name    = "${var.project_name}-processor-${var.environment}"
  role             = aws_iam_role.lambda_exec.arn
  runtime          = "nodejs22.x"
  handler          = "index.handler"
  filename         = data.archive_file.receipt_processor.output_path
  source_code_hash = data.archive_file.receipt_processor.output_base64sha256
  memory_size      = 512
  timeout          = 30

  # Only the secret ARN is passed; the actual secret value is fetched at runtime from AWS Secrets Manager
  environment {
    variables = {
      WEBHOOK_SECRET_ARN = aws_secretsmanager_secret.webhook.arn
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.receipt_processor,
    aws_iam_role_policy_attachment.lambda_basic_logs,
    aws_iam_role_policy.lambda_access,
  ]
}

resource "aws_lambda_permission" "allow_s3" {
  statement_id  = "AllowExecutionFromS3ReceiptsBucket"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.receipt_processor.function_name
  principal     = "s3.amazonaws.com"
  source_arn    = aws_s3_bucket.receipts.arn
}

resource "aws_s3_bucket_notification" "receipt_uploaded" {
  bucket = aws_s3_bucket.receipts.id

  lambda_function {
    lambda_function_arn = aws_lambda_function.receipt_processor.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "uploads/"
  }

  depends_on = [aws_lambda_permission.allow_s3]
}
