<#
.SYNOPSIS
  One-time Azure bootstrap for ReceiptBox:
  1) Creates a $5 Azure Consumption Budget Alert
  2) Creates Azure Storage Account & container for Terraform remote state
  3) Creates Microsoft Entra ID App Registration + GitHub Actions OIDC Federated Credentials
  4) Sets non-secret GitHub Repository Variables via `gh variable set`

.EXAMPLE
  .\scripts\bootstrap\bootstrap-azure.ps1 -AlertEmail "you@example.com"
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$AlertEmail,

  [string]$GitHubRepo = "douschdev/cloud-term-project",
  [string]$Location = "swedencentral",
  [string]$StateRg = "rg-receiptbox-tfstate",
  [string]$StateContainer = "tfstate"
)

$ErrorActionPreference = "Stop"

Write-Host "==> Checking Azure login..." -ForegroundColor Cyan
$account = az account show --output json | ConvertFrom-Json
$subId = $account.id
$tenantId = $account.tenantId
Write-Host "Using Subscription: $subId (Tenant: $tenantId)"

# 1. Create $5 monthly budget alert BEFORE creating infrastructure (via Azure Consumption REST API)
Write-Host "`n==> Creating $5 Azure Budget Alert..." -ForegroundColor Cyan
$startDate = (Get-Date -Day 1).ToString("yyyy-MM-ddT00:00:00Z")
$endDate = (Get-Date -Day 1).AddYears(1).ToString("yyyy-MM-ddT00:00:00Z")
$budgetBodyFile = [System.IO.Path]::GetTempFileName()
@{
  properties = @{
    category   = "Cost"
    amount     = 5
    timeGrain  = "Monthly"
    timePeriod = @{
      startDate = $startDate
      endDate   = $endDate
    }
    notifications = @{
      Actual_80_Percent = @{
        enabled       = $true
        operator      = "GreaterThan"
        threshold     = 80
        contactEmails = @($AlertEmail)
        thresholdType = "Actual"
      }
    }
  }
} | ConvertTo-Json -Depth 6 | Set-Content -Path $budgetBodyFile -Encoding utf8

az rest --method PUT `
  --url "https://management.azure.com/subscriptions/$subId/providers/Microsoft.Consumption/budgets/receiptbox-5usd-alert?api-version=2023-11-01" `
  --body "@$budgetBodyFile" `
  --headers "Content-Type=application/json" `
  --output none
Remove-Item $budgetBodyFile -Force -ErrorAction SilentlyContinue

# 2. Terraform remote state storage account
$suffix = -join ((97..122) + (48..57) | Get-Random -Count 6 | ForEach-Object { [char]$_ })
$storageName = "streceiptboxtf$suffix"

Write-Host "`n==> Creating Terraform Remote State Storage ($storageName)..." -ForegroundColor Cyan
az group create --name $StateRg --location $Location --output none
az storage account create `
  --name $storageName `
  --resource-group $StateRg `
  --location $Location `
  --sku Standard_LRS `
  --kind StorageV2 `
  --allow-blob-public-access false `
  --min-tls-version TLS1_2 `
  --output none

az storage container create `
  --name $StateContainer `
  --account-name $storageName `
  --auth-mode login `
  --output none

# 3. GitHub Actions OIDC App Registration + Service Principal
Write-Host "`n==> Creating GitHub Actions OIDC Identity..." -ForegroundColor Cyan
$appName = "github-oidc-receiptbox"
$appId = az ad app create --display-name $appName --query appId -o tsv
$spObjectId = az ad sp create --id $appId --query id -o tsv

# Grant Contributor + User Access Administrator on subscription (for Key Vault RBAC assignments)
az role assignment create --assignee-object-id $spObjectId --assignee-principal-type ServicePrincipal --role "Contributor" --scope "/subscriptions/$subId" --output none
az role assignment create --assignee-object-id $spObjectId --assignee-principal-type ServicePrincipal --role "User Access Administrator" --scope "/subscriptions/$subId" --output none

# Grant Storage Blob Data Contributor on tfstate storage account
$storageId = az storage account show --name $storageName --resource-group $StateRg --query id -o tsv
az role assignment create --assignee-object-id $spObjectId --assignee-principal-type ServicePrincipal --role "Storage Blob Data Contributor" --scope $storageId --output none

# Grant Microsoft Graph Application.ReadWrite.All so Terraform can manage the Entra ID App Registration
# Graph Resource App ID: 00000003-0000-0000-c000-000000000000
# Application.ReadWrite.All Role ID: 1bfefb4e-e0b5-418b-a88f-73c46d2cc8e9
az ad app permission add `
  --id $appId `
  --api 00000003-0000-0000-c000-000000000000 `
  --api-permissions 1bfefb4e-e0b5-418b-a88f-73c46d2cc8e9=Role | Out-Null
az ad app permission admin-consent --id $appId | Out-Null

# Add OIDC federated credentials for main branch and pull requests (via temp JSON files to avoid PowerShell quoting issues)
$mainCredFile = [System.IO.Path]::GetTempFileName()
@{
  name        = "github-main"
  issuer      = "https://token.actions.githubusercontent.com"
  subject     = "repo:${GitHubRepo}:ref:refs/heads/main"
  description = "GitHub Actions deploy on main"
  audiences   = @("api://AzureADTokenExchange")
} | ConvertTo-Json -Compress | Set-Content -Path $mainCredFile -Encoding utf8

$prCredFile = [System.IO.Path]::GetTempFileName()
@{
  name        = "github-pr"
  issuer      = "https://token.actions.githubusercontent.com"
  subject     = "repo:${GitHubRepo}:pull_request"
  description = "GitHub Actions plan on pull requests"
  audiences   = @("api://AzureADTokenExchange")
} | ConvertTo-Json -Compress | Set-Content -Path $prCredFile -Encoding utf8

az ad app federated-credential create --id $appId --parameters "@$mainCredFile" --output none
az ad app federated-credential create --id $appId --parameters "@$prCredFile" --output none
Remove-Item $mainCredFile, $prCredFile -Force -ErrorAction SilentlyContinue

# 4. Push non-secret variables to GitHub repository
Write-Host "`n==> Setting GitHub Repository Variables..." -ForegroundColor Cyan
gh variable set AZURE_CLIENT_ID --repo $GitHubRepo --body $appId
gh variable set AZURE_TENANT_ID --repo $GitHubRepo --body $tenantId
gh variable set AZURE_SUBSCRIPTION_ID --repo $GitHubRepo --body $subId
gh variable set AZURE_TFSTATE_RG --repo $GitHubRepo --body $StateRg
gh variable set AZURE_TFSTATE_STORAGE --repo $GitHubRepo --body $storageName
gh variable set AZURE_TFSTATE_CONTAINER --repo $GitHubRepo --body $StateContainer
gh variable set AZURE_MANAGE_ENTRA_APP --repo $GitHubRepo --body "true"

Write-Host "`nAzure bootstrap complete!" -ForegroundColor Green
Write-Host "  AZURE_CLIENT_ID         = $appId"
Write-Host "  AZURE_TENANT_ID         = $tenantId"
Write-Host "  AZURE_SUBSCRIPTION_ID   = $subId"
Write-Host "  AZURE_TFSTATE_STORAGE   = $storageName"
