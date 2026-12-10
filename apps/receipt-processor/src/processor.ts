import { createHash, createHmac } from "node:crypto";
import { Jimp } from "jimp";

export interface ParsedReceiptKey {
  userId: string;
  expenseId: string;
  extension: string;
  originalKey: string;
  thumbKey: string;
}

export interface ProcessedReceipt {
  thumbBuffer: Buffer;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
}

export function parseReceiptKey(rawKey: string): ParsedReceiptKey | null {
  const decoded = decodeURIComponent(rawKey.replace(/\+/g, " "));
  const match = /^uploads\/([^/]+)\/([^/]+)\.([a-zA-Z0-9]+)$/.exec(decoded);
  if (!match) return null;

  const [, userId, expenseId, extension] = match;
  return {
    userId,
    expenseId,
    extension: extension.toLowerCase(),
    originalKey: decoded,
    thumbKey: `thumbs/${userId}/${expenseId}.jpg`,
  };
}

export function signWebhookBody(rawBody: string, secret: string): string {
  const digest = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  return `sha256=${digest}`;
}

export async function processReceiptImage(
  imageBuffer: Buffer,
  maxThumbWidth = 480
): Promise<ProcessedReceipt> {
  const sha256 = createHash("sha256").update(imageBuffer).digest("hex");
  const image = await Jimp.read(imageBuffer);
  const width = image.width;
  const height = image.height;

  if (width > maxThumbWidth) {
    image.resize({ w: maxThumbWidth });
  }

  const thumbBuffer = await image.getBuffer("image/jpeg", { quality: 78 });
  return {
    thumbBuffer,
    width,
    height,
    sizeBytes: imageBuffer.byteLength,
    sha256,
  };
}
