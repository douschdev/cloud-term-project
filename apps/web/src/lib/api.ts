import { getAccessToken } from "../auth/msal.ts";
import type { Expense, ExpenseCategory, ExpenseSummary } from "../types.ts";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080").replace(
  /\/+$/,
  ""
);

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    const msg =
      typeof errBody === "object" && errBody !== null && "error" in errBody
        ? String(errBody.error)
        : `HTTP ${response.status}`;
    throw new Error(msg);
  }

  return (await response.json()) as T;
}

export async function listExpenses(params: {
  month?: string;
  category?: string;
}): Promise<{ expenses: Expense[]; summary: ExpenseSummary }> {
  const qs = new URLSearchParams();
  if (params.month) qs.set("month", params.month);
  if (params.category) qs.set("category", params.category);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch(`/api/expenses${suffix}`);
}

export async function createExpense(payload: {
  title: string;
  amount: number;
  category: ExpenseCategory;
  date: string;
  receiptContentType?: "image/jpeg" | "image/png" | "image/webp";
}): Promise<{ expense: Expense; uploadUrl?: string }> {
  return apiFetch("/api/expenses", {
    method: "POST",
    body: JSON.stringify({ ...payload, currency: "TRY" }),
  });
}

export async function uploadReceiptToS3(uploadUrl: string, file: File): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": file.type,
    },
    body: file,
  });
  if (!res.ok) {
    throw new Error(`S3 fiş yükleme başarısız (HTTP ${res.status})`);
  }
}

export async function markReceiptUploaded(
  expenseId: string
): Promise<{ expense: Expense }> {
  return apiFetch(`/api/expenses/${encodeURIComponent(expenseId)}/mark-uploaded`, {
    method: "POST",
  });
}

export async function getReceiptUrls(
  expenseId: string
): Promise<{ originalUrl: string; thumbUrl?: string }> {
  return apiFetch(`/api/expenses/${encodeURIComponent(expenseId)}/receipt-url`);
}

export async function deleteExpense(expenseId: string): Promise<void> {
  await apiFetch(`/api/expenses/${encodeURIComponent(expenseId)}`, {
    method: "DELETE",
  });
}
