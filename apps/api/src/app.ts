import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { createAuthMiddleware, type TokenVerifier } from "./middleware/auth.ts";
import { verifySignature } from "./services/hmac.ts";
import type { ExpenseRepository } from "./services/repository.ts";
import type { ReceiptStorage } from "./services/storage.ts";
import {
  EXPENSE_CATEGORIES,
  type AuthUser,
  type Expense,
  type ExpenseSummary,
} from "./types.ts";

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const createExpenseSchema = z.object({
  title: z.string().trim().min(1, "Başlık gerekli").max(120),
  amount: z.number().positive("Tutar sıfırdan büyük olmalı").max(1_000_000),
  currency: z.string().trim().min(3).max(3).default("TRY"),
  category: z.enum(EXPENSE_CATEGORIES),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tarih YYYY-AA-GG formatında olmalı"),
  receiptContentType: z
    .enum(["image/jpeg", "image/png", "image/webp"])
    .optional(),
});

const uploadUrlSchema = z.object({
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});

const webhookPayloadSchema = z.object({
  userId: z.string().min(1),
  expenseId: z.string().min(1),
  status: z.enum(["verified", "failed"]),
  originalKey: z.string().min(1),
  thumbKey: z.string().optional(),
  width: z.number().int().nonnegative().default(0),
  height: z.number().int().nonnegative().default(0),
  sizeBytes: z.number().int().nonnegative().default(0),
  sha256: z.string().default(""),
  processedAt: z.string().min(1),
  errorMessage: z.string().optional(),
});

export interface AppDependencies {
  repository: ExpenseRepository;
  storage: ReceiptStorage;
  verifyToken: TokenVerifier;
  webhookHmacSecret: string;
  corsOrigins: string[];
}

function summarizeExpenses(expenses: Expense[]): ExpenseSummary {
  const byCategory: Record<string, number> = {};
  let totalAmount = 0;
  let verifiedCount = 0;
  let processingCount = 0;

  for (const exp of expenses) {
    totalAmount += exp.amount;
    byCategory[exp.category] = Number(
      ((byCategory[exp.category] ?? 0) + exp.amount).toFixed(2)
    );
    if (exp.status === "verified") verifiedCount++;
    if (exp.status === "processing" || exp.status === "awaiting_upload") {
      processingCount++;
    }
  }

  return {
    totalAmount: Number(totalAmount.toFixed(2)),
    count: expenses.length,
    verifiedCount,
    processingCount,
    byCategory,
  };
}

export function createApp(deps: AppDependencies) {
  const app = new Hono<{ Variables: { user: AuthUser } }>();

  app.use(
    "*",
    cors({
      origin: (origin) => {
        if (!origin) return "";
        if (deps.corsOrigins.includes("*") || deps.corsOrigins.includes(origin)) {
          return origin;
        }
        return "";
      },
      allowHeaders: ["Authorization", "Content-Type", "X-ReceiptBox-Signature"],
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      maxAge: 600,
    })
  );

  // Public health check for Azure Container Apps probes
  app.get("/health", (c) =>
    c.json({
      status: "ok",
      service: "receiptbox-api",
      timestamp: new Date().toISOString(),
    })
  );

  // Cross-cloud webhook from AWS Lambda (authenticated with HMAC-SHA256 from Azure Key Vault)
  app.post("/api/webhooks/receipt-processed", async (c) => {
    const rawBody = await c.req.text();
    const signature = c.req.header("X-ReceiptBox-Signature");

    if (!verifySignature(rawBody, signature, deps.webhookHmacSecret)) {
      return c.json({ error: "Invalid webhook signature" }, 401);
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      return c.json({ error: "Invalid JSON payload" }, 400);
    }

    const parsed = webhookPayloadSchema.safeParse(parsedJson);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid webhook body", details: parsed.error.flatten() },
        400
      );
    }

    const data = parsed.data;
    const existing = await deps.repository.getById(data.userId, data.expenseId);
    if (!existing) {
      return c.json({ error: "Expense not found" }, 404);
    }

    const updated: Expense = {
      ...existing,
      status: data.status,
      originalKey: data.originalKey,
      thumbKey: data.thumbKey ?? existing.thumbKey,
      receiptMeta: {
        width: data.width,
        height: data.height,
        sizeBytes: data.sizeBytes,
        sha256: data.sha256,
        processedAt: data.processedAt,
        errorMessage: data.errorMessage,
      },
      updatedAt: new Date().toISOString(),
    };

    await deps.repository.update(updated);
    return c.json({ ok: true, id: updated.id, status: updated.status });
  });

  // Protected API routes (Microsoft Entra ID Bearer JWT required)
  const authMiddleware = createAuthMiddleware(deps.verifyToken);
  app.use("/api/expenses", authMiddleware);
  app.use("/api/expenses/*", authMiddleware);
  app.use("/api/me", authMiddleware);

  app.get("/api/me", (c) => {
    const user = c.get("user");
    return c.json({ user });
  });

  app.get("/api/expenses", async (c) => {
    const user = c.get("user");
    const month = c.req.query("month") || undefined;
    const category = c.req.query("category") || undefined;

    if (month && !/^\d{4}-\d{2}$/.test(month)) {
      return c.json({ error: "month query must be YYYY-MM" }, 400);
    }

    const expenses = await deps.repository.listByUser(user.id, { month, category });
    const summary = summarizeExpenses(expenses);
    return c.json({ expenses, summary });
  });

  app.post("/api/expenses", async (c) => {
    const user = c.get("user");
    const body = await c.req.json().catch(() => null);
    const parsed = createExpenseSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "Geçersiz harcama verisi", details: parsed.error.flatten() },
        400
      );
    }

    const now = new Date().toISOString();
    const id = randomUUID();
    const input = parsed.data;
    let originalKey: string | undefined;
    let uploadUrl: string | undefined;

    if (input.receiptContentType) {
      const ext = ALLOWED_IMAGE_TYPES[input.receiptContentType];
      originalKey = `uploads/${user.id}/${id}.${ext}`;
      uploadUrl = await deps.storage.createUploadUrl(
        originalKey,
        input.receiptContentType
      );
    }

    const expense: Expense = {
      id,
      userId: user.id,
      userName: user.name,
      title: input.title,
      amount: Number(input.amount.toFixed(2)),
      currency: input.currency.toUpperCase(),
      category: input.category,
      date: input.date,
      status: input.receiptContentType ? "awaiting_upload" : "no_receipt",
      originalKey,
      contentType: input.receiptContentType,
      createdAt: now,
      updatedAt: now,
    };

    const created = await deps.repository.create(expense);
    return c.json({ expense: created, uploadUrl }, 201);
  });

  app.post("/api/expenses/:id/upload-url", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    const existing = await deps.repository.getById(user.id, id);
    if (!existing) {
      return c.json({ error: "Harcama bulunamadı" }, 404);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = uploadUrlSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Desteklenmeyen dosya tipi (JPG/PNG/WebP)" }, 400);
    }

    const ext = ALLOWED_IMAGE_TYPES[parsed.data.contentType];
    const originalKey = `uploads/${user.id}/${id}.${ext}`;
    const uploadUrl = await deps.storage.createUploadUrl(
      originalKey,
      parsed.data.contentType
    );

    const updated: Expense = {
      ...existing,
      status: "awaiting_upload",
      originalKey,
      contentType: parsed.data.contentType,
      updatedAt: new Date().toISOString(),
    };
    await deps.repository.update(updated);

    return c.json({ uploadUrl, originalKey });
  });

  app.post("/api/expenses/:id/mark-uploaded", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    const existing = await deps.repository.getById(user.id, id);
    if (!existing) {
      return c.json({ error: "Harcama bulunamadı" }, 404);
    }

    // Do not overwrite if AWS Lambda already processed and verified the receipt
    if (existing.status === "verified") {
      return c.json({ expense: existing });
    }

    const updated: Expense = {
      ...existing,
      status: "processing",
      updatedAt: new Date().toISOString(),
    };
    await deps.repository.update(updated);
    return c.json({ expense: updated });
  });

  app.get("/api/expenses/:id/receipt-url", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    const existing = await deps.repository.getById(user.id, id);
    if (!existing) {
      return c.json({ error: "Harcama bulunamadı" }, 404);
    }
    if (!existing.originalKey) {
      return c.json({ error: "Bu harcamaya ait fiş görseli yok" }, 404);
    }

    const originalUrl = await deps.storage.createDownloadUrl(existing.originalKey);
    const thumbUrl = existing.thumbKey
      ? await deps.storage.createDownloadUrl(existing.thumbKey)
      : undefined;

    return c.json({ originalUrl, thumbUrl });
  });

  app.delete("/api/expenses/:id", async (c) => {
    const user = c.get("user");
    const id = c.req.param("id");
    const existing = await deps.repository.getById(user.id, id);
    if (!existing) {
      return c.json({ error: "Harcama bulunamadı" }, 404);
    }

    await deps.repository.delete(user.id, id);

    // Best-effort cleanup of private S3 objects on AWS
    const keysToDelete = [existing.originalKey, existing.thumbKey].filter(
      (k): k is string => Boolean(k)
    );
    await Promise.allSettled(
      keysToDelete.map((key) => deps.storage.deleteObject(key))
    );

    return c.json({ ok: true, id });
  });

  return app;
}
