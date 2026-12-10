export interface AppConfig {
  port: number;
  corsOrigins: string[];
  authMode: "entra" | "dev";
  entraTenantId: string;
  entraClientId: string;
  cosmosEndpoint: string;
  cosmosKey: string;
  cosmosDatabase: string;
  cosmosContainer: string;
  awsRegion: string;
  awsS3Bucket: string;
  awsAccessKeyId: string;
  awsSecretAccessKey: string;
  webhookHmacSecret: string;
}

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const corsRaw = env.CORS_ORIGINS ?? "http://localhost:5173";
  return {
    port: Number(env.PORT ?? "8080"),
    corsOrigins: corsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    authMode: env.AUTH_MODE === "dev" ? "dev" : "entra",
    entraTenantId: env.ENTRA_TENANT_ID ?? "",
    entraClientId: env.ENTRA_CLIENT_ID ?? "",
    cosmosEndpoint: env.COSMOS_ENDPOINT ?? "",
    cosmosKey: env.COSMOS_KEY ?? "",
    cosmosDatabase: env.COSMOS_DATABASE ?? "receiptbox",
    cosmosContainer: env.COSMOS_CONTAINER ?? "expenses",
    awsRegion: env.AWS_REGION ?? "eu-central-1",
    awsS3Bucket: env.AWS_S3_BUCKET ?? "",
    awsAccessKeyId: env.AWS_ACCESS_KEY_ID ?? "",
    awsSecretAccessKey: env.AWS_SECRET_ACCESS_KEY ?? "",
    webhookHmacSecret: env.WEBHOOK_HMAC_SECRET ?? "",
  };
}
