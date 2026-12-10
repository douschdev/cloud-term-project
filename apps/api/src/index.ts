import { createApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createEntraTokenVerifier, type TokenVerifier } from "./middleware/auth.ts";
import {
  CosmosExpenseRepository,
  InMemoryExpenseRepository,
} from "./services/repository.ts";
import { MockReceiptStorage, S3ReceiptStorage } from "./services/storage.ts";

const config = loadConfig();

const repository =
  config.cosmosEndpoint && config.cosmosKey
    ? new CosmosExpenseRepository(
        config.cosmosEndpoint,
        config.cosmosKey,
        config.cosmosDatabase,
        config.cosmosContainer
      )
    : (() => {
        console.warn(
          "[receiptbox-api] COSMOS_ENDPOINT/COSMOS_KEY not set — falling back to InMemoryExpenseRepository (local dev only)"
        );
        return new InMemoryExpenseRepository();
      })();

const storage = config.awsS3Bucket
  ? new S3ReceiptStorage(
      config.awsRegion,
      config.awsS3Bucket,
      config.awsAccessKeyId,
      config.awsSecretAccessKey
    )
  : (() => {
      console.warn(
        "[receiptbox-api] AWS_S3_BUCKET not set — falling back to MockReceiptStorage (local dev only)"
      );
      return new MockReceiptStorage();
    })();

const verifyToken: TokenVerifier =
  config.authMode === "dev"
    ? async () => ({
        id: "dev-user-001",
        name: "Local Dev User",
        email: "dev@receiptbox.local",
      })
    : createEntraTokenVerifier(config.entraTenantId, config.entraClientId);

const app = createApp({
  repository,
  storage,
  verifyToken,
  webhookHmacSecret: config.webhookHmacSecret,
  corsOrigins: config.corsOrigins,
});

console.log(
  `[receiptbox-api] Starting on port ${config.port} (auth=${config.authMode}, bucket=${config.awsS3Bucket || "mock"})`
);

Bun.serve({
  port: config.port,
  fetch: app.fetch,
});
