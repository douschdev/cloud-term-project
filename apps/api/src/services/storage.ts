import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface ReceiptStorage {
  createUploadUrl(key: string, contentType: string, expiresInSeconds?: number): Promise<string>;
  createDownloadUrl(key: string, expiresInSeconds?: number): Promise<string>;
  deleteObject(key: string): Promise<void>;
}

export class S3ReceiptStorage implements ReceiptStorage {
  private client: S3Client;
  private bucket: string;

  constructor(region: string, bucket: string, accessKeyId: string, secretAccessKey: string) {
    this.bucket = bucket;
    this.client = new S3Client({
      region,
      credentials:
        accessKeyId && secretAccessKey
          ? { accessKeyId, secretAccessKey }
          : undefined,
    });
  }

  async createUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds = 300
  ): Promise<string> {
    if (!this.bucket) {
      throw new Error("AWS_S3_BUCKET is not configured");
    }
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async createDownloadUrl(key: string, expiresInSeconds = 300): Promise<string> {
    if (!this.bucket) {
      throw new Error("AWS_S3_BUCKET is not configured");
    }
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });
    return getSignedUrl(this.client, command, { expiresIn: expiresInSeconds });
  }

  async deleteObject(key: string): Promise<void> {
    if (!this.bucket) return;
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
  }
}

export class MockReceiptStorage implements ReceiptStorage {
  public deletedKeys: string[] = [];

  async createUploadUrl(key: string): Promise<string> {
    return `https://mock-s3.local/upload/${encodeURIComponent(key)}?sig=mock`;
  }

  async createDownloadUrl(key: string): Promise<string> {
    return `https://mock-s3.local/download/${encodeURIComponent(key)}?sig=mock`;
  }

  async deleteObject(key: string): Promise<void> {
    this.deletedKeys.push(key);
  }
}
