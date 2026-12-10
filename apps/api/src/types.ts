export const EXPENSE_CATEGORIES = [
  "Yemek",
  "Ulaşım",
  "Ofis",
  "Yazılım",
  "Konaklama",
  "Diğer",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type ExpenseStatus =
  | "no_receipt"
  | "awaiting_upload"
  | "processing"
  | "verified"
  | "failed";

export interface ReceiptMeta {
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
  processedAt: string;
  errorMessage?: string;
}

export interface Expense {
  id: string;
  userId: string;
  userName?: string;
  title: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  date: string; // YYYY-MM-DD
  status: ExpenseStatus;
  originalKey?: string;
  thumbKey?: string;
  contentType?: string;
  receiptMeta?: ReceiptMeta;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email?: string;
}

export interface ExpenseSummary {
  totalAmount: number;
  count: number;
  verifiedCount: number;
  processingCount: number;
  byCategory: Record<string, number>;
}
