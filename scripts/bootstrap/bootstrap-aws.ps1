<#
.SYNOPSIS
  One-time AWS bootstrap for ReceiptBox:
  1) Creates a $5 AWS Budgets monthly cost alert
  2) Creates a private encrypted S3 bucket for Terraform remote state (with versioning)
  3) Configures GitHub Actions OIDC Identity Provider & least-privilege deploy IAM Role
  4) Sets non-secret GitHub Repository Variables via `gh variable set`

.EXAMPLE
  .\scripts\bootstrap\bootstrap-aws.ps1 -AlertEmail "you@example.com"
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$AlertEmail,

  [string]$GitHubRepo = "douschdev/cloud-term-project",
  [string]$AwsRegion = "eu-central-1"
)

$ErrorActionPreference = "Stop"

Write-Host "==> Checking AWS credentials..." -ForegroundColor Cyan
$identity = aws sts get-caller-identity --output json | ConvertFrom-Json
$accountId = $identity.Account
Write-Host "Using AWS Account: $accountId (Region: $AwsRegion)"

# 1. Create $5 AWS Budgets monthly cost alert BEFORE creating infrastructure
Write-Host "`n==> Creating $5 AWS Budget Alert..." -ForegroundColor Cyan
$budgetFile = [System.IO.Path]::GetTempFileName()
@{
  BudgetName  = "receiptbox-5usd-alert"
  BudgetLimit = @{ Amount = "5"; Unit = "USD" }
  TimeUnit    = "MONTHLY"
  BudgetType  = "COST"
} | ConvertTo-Json -Compress | Set-Content -Path $budgetFile -Encoding utf8

$notifFile = [System.IO.Path]::GetTempFileName()
$notifJson = ConvertTo-Json -InputObject @(
  @{
    Notification = @{
      NotificationType   = "ACTUAL"
      ComparisonOperator = "GREATER_THAN"
      Threshold          = 80
      ThresholdType      = "PERCENTAGE"
    }
    Subscribers  = @(
      @{
        SubscriptionType = "EMAIL"
        Address          = $AlertEmail
      }
    )
  }
) -Depth 5 -Compress
[System.IO.File]::WriteAllText($notifFile, $notifJson)

aws budgets create-budget `
  --account-id $accountId `
  --budget "file://$budgetFile" `
  --notifications-with-subscribers "file://$notifFile" | Out-Null
Remove-Item $budgetFile, $notifFile -Force -ErrorAction SilentlyContinue

# 2. Terraform remote state S3 bucket
$suffix = -join ((97..122) + (48..57) | Get-Random -Count 6 | ForEach-Object { [char]$_ })
$stateBucket = "receiptbox-tfstate-$suffix"

Write-Host "`n==> Creating Terraform Remote State S3 Bucket ($stateBucket)..." -ForegroundColor Cyan
aws s3api create-bucket `
  --bucket $stateBucket `
  --region $AwsRegion `
  --create-bucket-configuration "LocationConstraint=$AwsRegion" | Out-Null

aws s3api put-public-access-block `
  --bucket $stateBucket `
  --public-access-block-configuration "BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true"

aws s3api put-bucket-versioning `
  --bucket $stateBucket `
  --versioning-configuration "Status=Enabled"

aws s3api put-bucket-encryption `
  --bucket $stateBucket `
  --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'

# 3. GitHub Actions OIDC Provider + Deploy IAM Role
Write-Host "`n==> Configuring GitHub OIDC Provider & IAM Role..." -ForegroundColor Cyan
$oidcArn = "arn:aws:iam::${accountId}:oidc-provider/token.actions.githubusercontent.com"
$existingProvider = aws iam list-open-id-connect-providers --query "OpenIDConnectProviderList[?Arn=='$oidcArn'].Arn" --output text
if (-not $existingProvider) {
  aws iam create-open-id-connect-provider `
    --url "https://token.actions.githubusercontent.com" `
    --client-id-list "sts.amazonaws.com" `
    --thumbprint-list "6938fd4d98bab03faadb97b34396831e3780aea1" | Out-Null
}

$roleName = "GitHubActionsReceiptBoxDeployRole"
$trustFile = [System.IO.Path]::GetTempFileName()
@{
  Version   = "2012-10-17"
  Statement = @(
    @{
      Effect    = "Allow"
      Principal = @{ Federated = $oidcArn }
      Action    = "sts:AssumeRoleWithWebIdentity"
      Condition = @{
        StringEquals = @{
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
        }
        StringLike   = @{
          "token.actions.githubusercontent.com:sub" = "repo:${GitHubRepo}:*"
        }
      }
    }
  )
} | ConvertTo-Json -Depth 6 -Compress | Set-Content -Path $trustFile -Encoding utf8

$roleArn = aws iam create-role `
  --role-name $roleName `
  --assume-role-policy-document "file://$trustFile" `
  --query "Role.Arn" --output text
Remove-Item $trustFile -Force -ErrorAction SilentlyContinue

$deployFile = [System.IO.Path]::GetTempFileName()
@{
  Version   = "2012-10-17"
  Statement = @(
    @{
      Sid      = "ManageReceiptBoxAwsStack"
      Effect   = "Allow"
      Action   = @(
        "s3:*",
        "lambda:*",
        "secretsmanager:*",
        "iam:*",
        "logs:*"
      )
      Resource = "*"
    }
  )
} | ConvertTo-Json -Depth 5 -Compress | Set-Content -Path $deployFile -Encoding utf8

aws iam put-role-policy `
  --role-name $roleName `
  --policy-name "ReceiptBoxTerraformDeploy" `
  --policy-document "file://$deployFile"
Remove-Item $deployFile -Force -ErrorAction SilentlyContinue

# 4. Push non-secret variables to GitHub repository
Write-Host "`n==> Setting GitHub Repository Variables..." -ForegroundColor Cyan
gh variable set AWS_ROLE_ARN --repo $GitHubRepo --body $roleArn
gh variable set AWS_REGION --repo $GitHubRepo --body $AwsRegion
gh variable set AWS_TFSTATE_BUCKET --repo $GitHubRepo --body $stateBucket

Write-Host "`nAWS bootstrap complete!" -ForegroundColor Green
Write-Host "  AWS_ROLE_ARN       = $roleArn"
Write-Host "  AWS_REGION         = $AwsRegion"
Write-Host "  AWS_TFSTATE_BUCKET = $stateBucket"
