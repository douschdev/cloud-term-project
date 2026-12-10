import { describe, expect, it } from "bun:test";
import { createApp } from "../src/app.ts";
import { signPayload } from "../src/services/hmac.ts";
import { InMemoryExpenseRepository } from "../src/services/repository.ts";
import { MockReceiptStorage } from "../src/services/storage.ts";
import type { AuthUser } from "../src/types.ts";

const WEBHOOK_SECRET = "test-super-secret-hmac-key-123456";

function buildTestApp(user: AuthUser = { id: "user-1", name: "Test User" }) {
  const repository = new InMemoryExpenseRepository();
  const storage = new MockReceiptStorage();
  const app = createApp({
    repository,
    storage,
    webhookHmacSecret: WEBHOOK_SECRET,
    corsOrigins: ["http://localhost:5173"],
    verifyToken: async (token) => {
      if (token === "valid-token") return user;
      if (token === "other-user-token") return { id: "user-2", name: "Other User" };
      throw new Error("Invalid token");
    },
  });
  return { app, repository, storage };
}

describe("ReceiptBox API", () => {
  it("responds to /health without authentication", async () => {
    const { app } = buildTestApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string };
    expect(body.status).toBe("ok");
  });

  it("rejects unauthenticated requests to /api/expenses", async () => {
    const { app } = buildTestApp();
    const res = await app.request("/api/expenses");
    expect(res.status).toBe(401);
  });

  it("creates an expense with presigned S3 upload URL, marks uploaded, and handles signed AWS Lambda webhook", async () => {
    const { app, storage } = buildTestApp();

    // 1. Create expense with receipt
    const createRes = await app.request("/api/expenses", {
      method: "POST",
      headers: {
        Authorization: "Bearer valid-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: "Ofis Kahve",
        amount: 245.5,
        category: "Yemek",
        date: "2026-12-10",
        receiptContentType: "image/jpeg",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      expense: { id: string; status: string; originalKey: string };
      uploadUrl: string;
    };
    expect(created.expense.status).toBe("awaiting_upload");
    expect(created.expense.originalKey).toBe(`uploads/user-1/${created.expense.id}.jpg`);
    expect(created.uploadUrl).toContain("mock-s3.local/upload");

    // 2. Mark uploaded -> processing
    const markRes = await app.request(`/api/expenses/${created.expense.id}/mark-uploaded`, {
      method: "POST",
      headers: { Authorization: "Bearer valid-token" },
    });
    expect(markRes.status).toBe(200);
    const marked = (await markRes.json()) as { expense: { status: string } };
    expect(marked.expense.status).toBe("processing");

    // 3. Reject unsigned webhook
    const webhookBody = JSON.stringify({
      userId: "user-1",
      expenseId: created.expense.id,
      status: "verified",
      originalKey: created.expense.originalKey,
      thumbKey: `thumbs/user-1/${created.expense.id}.jpg`,
      width: 1200,
      height: 1600,
      sizeBytes: 98304,
      sha256: "abcdef1234567890",
      processedAt: "2026-12-10T18:00:00.000Z",
    });

    const badWebhookRes = await app.request("/api/webhooks/receipt-processed", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-ReceiptBox-Signature": "sha256=deadbeef",
      },
      body: webhookBody,
    });
    expect(badWebhookRes.status).toBe(401);

    // 4. Accept valid HMAC-signed webhook from AWS Lambda
    const validSig = signPayload(webhookBody, WEBHOOK_SECRET);
    const goodWebhookRes = await app.request("/api/webhooks/receipt-processed", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-ReceiptBox-Signature": validSig,
      },
      body: webhookBody,
    });
    expect(goodWebhookRes.status).toBe(200);

    // 5. Verify expense list & summary reflect verified status
    const listRes = await app.request("/api/expenses?month=2026-12", {
      headers: { Authorization: "Bearer valid-token" },
    });
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as {
      expenses: Array<{ status: string; thumbKey: string }>;
      summary: { totalAmount: number; verifiedCount: number; byCategory: Record<string, number> };
    };
    expect(listed.expenses).toHaveLength(1);
    expect(listed.expenses[0].status).toBe("verified");
    expect(listed.summary.totalAmount).toBe(245.5);
    expect(listed.summary.verifiedCount).toBe(1);
    expect(listed.summary.byCategory["Yemek"]).toBe(245.5);

    // 6. Isolate users: user-2 cannot fetch user-1's receipt
    const otherUserRes = await app.request(
      `/api/expenses/${created.expense.id}/receipt-url`,
      { headers: { Authorization: "Bearer other-user-token" } }
    );
    expect(otherUserRes.status).toBe(404);

    // 7. Delete cleans up Cosmos record and both S3 objects
    const delRes = await app.request(`/api/expenses/${created.expense.id}`, {
      method: "DELETE",
      headers: { Authorization: "Bearer valid-token" },
    });
    expect(delRes.status).toBe(200);
    expect(storage.deletedKeys).toContain(created.expense.originalKey);
    expect(storage.deletedKeys).toContain(`thumbs/user-1/${created.expense.id}.jpg`);
  });
});
