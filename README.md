# ReceiptBox — Multi-Cloud Expense & Receipt Tracker (Azure + AWS)

**ReceiptBox** is a small, complete multi-cloud web application where users sign in with **Microsoft Entra ID**, record expenses in **Azure Cosmos DB**, upload receipt images directly into a **private Amazon S3 bucket**, and watch an **event-driven AWS Lambda** automatically generate thumbnails, compute SHA-256 integrity hashes, and call back into the **Azure Container Apps** API to mark each receipt as verified.

> **Demo Video (<= 10 min):** _[Add YouTube Unlisted / OneDrive / Google Drive link here before submission]_

---

## 1. Architecture Diagram

```mermaid
flowchart LR
    User["User Browser"]
    GA4["Google Analytics 4"]
    Entra["Microsoft Entra ID"]

    subgraph Azure["Microsoft Azure"]
        SWA["Azure Static Web Apps (React + Vite + Material UI)"]
        ACA["Azure Container Apps (Bun + Hono API, scale-to-zero)"]
        Cosmos["Azure Cosmos DB NoSQL (Free Tier)"]
        AKV["Azure Key Vault"]
    end

    subgraph AWS["Amazon Web Services"]
        S3["Private S3 Bucket (uploads/ & thumbs/)"]
        Lambda["AWS Lambda (Node.js 22 / TS)"]
        ASM["AWS Secrets Manager"]
    end

    User -->|"1. Sign in & JWT"| Entra
    User -->|"2. Web App"| SWA
    User -.->|"Custom Events: upload_receipt, create_expense"| GA4
    SWA -->|"3. REST API + Bearer JWT"| ACA
    ACA -->|"JWKS Token Validation"| Entra
    ACA -->|"Expense CRUD"| Cosmos
    ACA -->|"Managed Identity Secret Read"| AKV
    ACA -->|"4. Presigned PUT/GET URLs & Delete"| S3
    SWA -->|"5. Direct Receipt Upload (Presigned PUT)"| S3
    S3 -->|"6. ObjectCreated Event"| Lambda
    Lambda -->|"Write Thumbnail"| S3
    Lambda -->|"IAM Role Secret Read"| ASM
    Lambda -->|"7. HMAC-Signed Webhook Callback"| ACA
```

---

## 2. Cloud Placement & Rationale

| Component | Cloud / Service | Why This Provider & Service |
|---|---|---|
| **Web Interface** | **Azure Static Web Apps (Free)** | Free global static hosting with HTTPS and SPA fallback, colocated with Entra ID and the backend API. |
| **Backend API** | **Azure Container Apps (Consumption, `min_replicas = 0`)** | True scale-to-zero serverless containers (180k free vCPU-sec/mo), native User-Assigned Managed Identity for Key Vault secret references, image hosted free on `ghcr.io`. |
| **Database** | **Azure Cosmos DB for NoSQL (Free Tier)** | Always-free 1000 RU/s and 25 GB storage, zero SQL migration overhead, natural JSON document model partitioned by `/userId`. |
| **Authentication** | **Microsoft Entra ID App Registration** | Mandatory provider; single-tenant v2.0 JWTs validated by the API against Microsoft JWKS (`jose`). |
| **Object Storage** | **AWS S3 (Private Bucket)** | Industry-standard private object storage with Block Public Access, SSE-S3 encryption, presigned PUT/GET URLs, and native event notifications. |
| **Serverless Function** | **AWS Lambda (Node.js 22)** | Triggered directly by `s3:ObjectCreated:*` events on `uploads/` (non-HTTP event trigger); generates JPEG thumbnails (`jimp`) + SHA-256 hash and sends an HMAC-SHA256 signed callback to Azure API. |
| **Secrets Management** | **Azure Key Vault + AWS Secrets Manager** | Zero plain secrets in code, repo, or app settings. Azure Container Apps reads Cosmos key, S3 signer keys, and webhook HMAC key from Key Vault via Managed Identity; AWS Lambda reads callback URL & HMAC key from Secrets Manager via IAM Role. |
| **Analytics** | **Google Analytics 4 (`gtag.js`)** | Tracks page views plus custom events (`create_expense`, `upload_receipt`, `view_receipt`, `delete_expense`). |
| **IaC & Remote State** | **Terraform (`infra/azure`, `infra/aws`)** | Separate stack per cloud; Azure Blob remote state for `infra/azure`, S3 native lockfile (`use_lockfile = true`) remote state for `infra/aws`. |
| **CI/CD** | **GitHub Actions (OIDC)** | Passwordless OIDC federation to both Azure and AWS. PRs run checks + `terraform plan`; merges to `main` build, apply Terraform, sync vault secrets, and deploy the SPA. |

---

## 3. Cross-Cloud Communication Flow

1. **Azure → AWS:** Authenticated user submits a new expense with a receipt image. Azure Container Apps validates the Entra ID JWT, stores the expense in Cosmos DB, reads least-privilege AWS S3 credentials from **Azure Key Vault**, and returns a 5-minute S3 Presigned PUT URL.
2. **Browser → AWS S3:** Browser uploads the receipt image directly to `uploads/<userId>/<expenseId>.<ext>` in the private S3 bucket and fires the GA4 `upload_receipt` custom event.
3. **AWS S3 → AWS Lambda → Azure API:** S3 fires an `ObjectCreated` event to AWS Lambda. Lambda downloads the receipt, creates a 480px JPEG thumbnail (`thumbs/<userId>/<expenseId>.jpg`), computes the SHA-256 checksum, fetches the Azure webhook URL & HMAC secret from **AWS Secrets Manager**, and posts an HMAC-SHA256 signed callback to `POST /api/webhooks/receipt-processed` on Azure Container Apps.
4. **Azure API → Cosmos DB:** Azure API verifies the HMAC signature using the shared secret from **Azure Key Vault** and updates the expense status from `processing` to `verified`.

---

## 4. Resources Created Manually (Bootstrap) & Justification

All application cloud resources are managed by Terraform (`infra/azure` and `infra/aws`). Only the minimum bootstrap prerequisites that cannot be created by Terraform itself are created once manually via the scripts in `scripts/bootstrap/`:

| Manual / Bootstrap Item | Cloud | Justification |
|---|---|---|
| **\$5 Monthly Budget Alerts** | Azure Cost Management & AWS Budgets | Must exist **before** provisioning any cloud resources to guarantee cost protection. |
| **Terraform Remote State Backends** | Azure Storage Account (`tfstate` blob) & AWS S3 bucket | Classic chicken-and-egg requirement: Terraform needs remote state storage to exist prior to `terraform init`. |
| **GitHub Actions OIDC Identity & Roles** | Entra ID Federated App + AWS OIDC Provider/IAM Role | Required before GitHub Actions can authenticate to Azure and AWS to run Terraform without long-lived secrets. |
| **Google Analytics 4 Property** | Google Analytics | GA4 Measurement IDs (`G-XXXXXXXXXX`) are created in the Google Analytics console (no official Terraform provider for GA4 properties). |

---

## 5. How to Deploy

### Prerequisites
Install the required CLIs (if not already installed):
```powershell
winget install Hashicorp.Terraform Microsoft.AzureCLI Amazon.AWSCLI
```
Authenticate locally:
```powershell
az login
aws configure
gh auth status
```

### Step 1 — Run One-Time Bootstrap Scripts (Creates \$5 Budgets, Remote State & OIDC)
```powershell
.\scripts\bootstrap\bootstrap-azure.ps1 -AlertEmail "your-email@example.com"
.\scripts\bootstrap\bootstrap-aws.ps1 -AlertEmail "your-email@example.com"
```

### Step 2 — Configure Google Analytics 4 Measurement ID
Create a GA4 web data stream in Google Analytics, then store the public Measurement ID as a GitHub Repository Variable:
```powershell
gh variable set GA_MEASUREMENT_ID --repo douschdev/cloud-term-project --body "G-XXXXXXXXXX"
```

### Step 3 — Verify CI on a Pull Request, Then Deploy on Merge to `main`
1. Push a feature branch and open a Pull Request to `main` → triggers `.github/workflows/pr-check.yml` (typecheck, unit tests, builds, and `terraform plan` on both Azure and AWS via OIDC).
2. Merge the Pull Request into `main` → triggers `.github/workflows/deploy.yml`:
   - Builds and pushes the API image to `ghcr.io/douschdev/cloud-term-project-api` _(ensure the GHCR package visibility is set to Public once in GitHub Packages settings so Azure Container Apps can pull it at \$0 cost)_.
   - Applies `infra/azure` and `infra/aws` via Terraform + OIDC.
   - Syncs cross-cloud credentials directly into Azure Key Vault via OIDC.
   - Builds and deploys `apps/web` to Azure Static Web Apps.

### Step 4 — Tear Down After Demo Recording
Trigger the manual workflow **Actions → Destroy Multi-Cloud Environment** (`.github/workflows/destroy.yml`) and type `DESTROY` to cleanly run `terraform destroy` on both AWS and Azure.

---

## 6. Local Development

```powershell
bun install
bun run typecheck
bun run test
bun run build
```

Copy `.env.example` to `.env` in `apps/api` and `apps/web` to run locally (`bun run dev:api` and `bun run dev:web`).

---

## 7. Cost Estimate & Actual Cost

| Service | Tier / Configuration | Estimated Cost (1–2 Weeks) |
|---|---|---|
| Azure Static Web Apps | Free tier | \$0.00 |
| Azure Container Apps | Consumption (`min_replicas = 0`, 180k free vCPU-sec) | \$0.00 |
| Azure Cosmos DB NoSQL | Free tier (1000 RU/s, 25 GB) | \$0.00 |
| Azure Key Vault | Standard (\$0.03 / 10k operations) | < \$0.05 |
| Azure Blob (TF State) | Standard LRS (< 1 MB) | < \$0.02 |
| GitHub Container Registry (`ghcr.io`) | Public image | \$0.00 |
| Amazon S3 (Receipts + TF State) | Free tier (< 5 GB) | \$0.00 |
| AWS Lambda | Free tier (1M requests/mo) | \$0.00 |
| AWS Secrets Manager | 1 secret (30-day free trial or \$0.40/mo pro-rated) | \$0.00 – \$0.15 |
| **Total Estimated Cost** | | **< \$0.50** (Budget cap: \$30) |

### Actual Cost Screenshots
_(Capture screenshots from Azure Cost Management and AWS Billing before running `terraform destroy` and save them under `docs/`):_
- Azure Cost Management: `docs/cost-azure.png`
- AWS Billing & Cost Explorer: `docs/cost-aws.png`

---

## 8. Team Contribution

This is a **solo project** completed individually by **douschdev**:
- Application architecture & implementation (`apps/web`, `apps/api`, `apps/receipt-processor`)
- Multi-cloud Infrastructure as Code (`infra/azure`, `infra/aws`)
- GitHub Actions OIDC CI/CD pipelines & bootstrap automation
- Testing, cost monitoring, documentation, and demo video

---

## 9. Demo Video Script Outline (Max 10 Minutes)

1. **0:00–1:00 — Idea & Architecture:** Introduce ReceiptBox and walk through the Azure + AWS Mermaid architecture diagram.
2. **1:00–5:00 — Live Application Demo:** Sign in with Microsoft Entra ID, add an expense (stored in Azure Cosmos DB), upload a receipt image (stored in private AWS S3 → triggers AWS Lambda → badge transitions from `AWS Lambda İşliyor` to `Doğrulandı` with thumbnail & SHA-256), and show the `upload_receipt` event live in Google Analytics 4 Real-Time view.
3. **5:00–9:00 — IaC, CI/CD & Secrets:** Walk through `infra/azure` and `infra/aws`, show a Pull Request `terraform plan` run and `main` merge `deploy` run in GitHub Actions (highlighting OIDC login), and inspect secrets stored in Azure Key Vault and AWS Secrets Manager (confirming zero plain secrets in app settings or repo).
4. **9:00–10:00 — Costs & Improvements:** Show Azure Cost Management & AWS Billing dashboards + \$5 budget alerts, and discuss future improvements (e.g., Azure Managed Identity direct OIDC federation to AWS STS to eliminate even the least-privilege IAM user key, OCR text extraction on receipts, and custom domain with TLS).
