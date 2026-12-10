import { describe, expect, it } from "bun:test";
import { Jimp } from "jimp";
import {
  parseReceiptKey,
  processReceiptImage,
  signWebhookBody,
} from "../src/processor.ts";

describe("ReceiptBox AWS Lambda Processor", () => {
  it("parses valid S3 upload keys and skips thumbnails", () => {
    const parsed = parseReceiptKey("uploads/user-123/exp-456.jpg");
    expect(parsed).toEqual({
      userId: "user-123",
      expenseId: "exp-456",
      extension: "jpg",
      originalKey: "uploads/user-123/exp-456.jpg",
      thumbKey: "thumbs/user-123/exp-456.jpg",
    });

    expect(parseReceiptKey("thumbs/user-123/exp-456.jpg")).toBeNull();
    expect(parseReceiptKey("other/file.txt")).toBeNull();
  });

  it("resizes a receipt image into a JPEG thumbnail and computes SHA-256", async () => {
    const img = new Jimp({ width: 960, height: 640, color: 0x3b82f6ff });
    const pngBuffer = await img.getBuffer("image/png");

    const result = await processReceiptImage(pngBuffer, 480);
    expect(result.width).toBe(960);
    expect(result.height).toBe(640);
    expect(result.sizeBytes).toBe(pngBuffer.byteLength);
    expect(result.sha256).toHaveLength(64);
    expect(result.thumbBuffer.byteLength).toBeGreaterThan(0);

    const thumb = await Jimp.read(result.thumbBuffer);
    expect(thumb.width).toBe(480);
    expect(thumb.height).toBe(320);
  });

  it("produces deterministic sha256= HMAC signatures", () => {
    const sig1 = signWebhookBody('{"ok":true}', "secret-key");
    const sig2 = signWebhookBody('{"ok":true}', "secret-key");
    expect(sig1).toBe(sig2);
    expect(sig1.startsWith("sha256=")).toBe(true);
    expect(sig1.length).toBe("sha256=".length + 64);
  });
});
