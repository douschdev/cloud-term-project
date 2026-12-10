import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import type { S3Event, S3Handler } from "aws-lambda";
import {
  parseReceiptKey,
  processReceiptImage,
  signWebhookBody,
} from "./processor.ts";

interface WebhookConfig {
  webhookUrl: string;
  webhookHmacSecret: string;
}

const s3 = new S3Client({});
const secretsManager = new SecretsManagerClient({});

let cachedWebhookConfig: WebhookConfig | null = null;
let cachedAtMs = 0;
const SECRET_CACHE_TTL_MS = 60_000;

async function getWebhookConfig(): Promise<WebhookConfig> {
  const now = Date.now();
  if (cachedWebhookConfig && now - cachedAtMs < SECRET_CACHE_TTL_MS) {
    return cachedWebhookConfig;
  }

  const secretArn = process.env.WEBHOOK_SECRET_ARN;
  if (!secretArn) {
    throw new Error("WEBHOOK_SECRET_ARN environment variable is not set");
  }

  const response = await secretsManager.send(
    new GetSecretValueCommand({ SecretId: secretArn })
  );
  if (!response.SecretString) {
    throw new Error("AWS Secrets Manager returned an empty SecretString");
  }

  const parsed = JSON.parse(response.SecretString) as Partial<WebhookConfig>;
  if (!parsed.webhookUrl || !parsed.webhookHmacSecret) {
    throw new Error("Webhook secret JSON must contain webhookUrl and webhookHmacSecret");
  }

  cachedWebhookConfig = {
    webhookUrl: parsed.webhookUrl,
    webhookHmacSecret: parsed.webhookHmacSecret,
  };
  cachedAtMs = now;
  return cachedWebhookConfig;
}

async function notifyAzureApi(
  config: WebhookConfig,
  payload: Record<string, unknown>
): Promise<void> {
  const rawBody = JSON.stringify(payload);
  const signature = signWebhookBody(rawBody, config.webhookHmacSecret);

  const response = await fetch(config.webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-ReceiptBox-Signature": signature,
    },
    body: rawBody,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Azure API webhook returned ${response.status}: ${errText}`
    );
  }
}

export const handler: S3Handler = async (event: S3Event) => {
  const webhookConfig = await getWebhookConfig();

  for (const record of event.Records) {
    const bucket = record.s3.bucket.name;
    const rawKey = record.s3.object.key;
    const parsed = parseReceiptKey(rawKey);

    if (!parsed) {
      console.log(`Skipping non-receipt S3 key: ${rawKey}`);
      continue;
    }

    console.log(
      `Processing receipt upload: bucket=${bucket}, key=${parsed.originalKey}, expenseId=${parsed.expenseId}`
    );

    try {
      const obj = await s3.send(
        new GetObjectCommand({
          Bucket: bucket,
          Key: parsed.originalKey,
        })
      );

      if (!obj.Body) {
        throw new Error("Empty S3 object body");
      }

      const bytes = await obj.Body.transformToByteArray();
      const imageBuffer = Buffer.from(bytes);
      const processed = await processReceiptImage(imageBuffer);

      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: parsed.thumbKey,
          Body: processed.thumbBuffer,
          ContentType: "image/jpeg",
        })
      );

      await notifyAzureApi(webhookConfig, {
        userId: parsed.userId,
        expenseId: parsed.expenseId,
        status: "verified",
        originalKey: parsed.originalKey,
        thumbKey: parsed.thumbKey,
        width: processed.width,
        height: processed.height,
        sizeBytes: processed.sizeBytes,
        sha256: processed.sha256,
        processedAt: new Date().toISOString(),
      });

      console.log(
        `Verified receipt ${parsed.expenseId} (${processed.width}x${processed.height}, ${processed.sizeBytes} bytes)`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Failed processing receipt ${parsed.expenseId}:`, err);

      await notifyAzureApi(webhookConfig, {
        userId: parsed.userId,
        expenseId: parsed.expenseId,
        status: "failed",
        originalKey: parsed.originalKey,
        width: 0,
        height: 0,
        sizeBytes: 0,
        sha256: "",
        processedAt: new Date().toISOString(),
        errorMessage: message.slice(0, 240),
      }).catch((notifyErr) => {
        console.error("Failed to notify Azure API about processing failure:", notifyErr);
      });
    }
  }
};
