import {
  CheckCircle2,
  Cloud,
  Eye,
  FileImage,
  Loader2,
  LogIn,
  LogOut,
  PlusCircle,
  Receipt,
  RefreshCw,
  Shield,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  initializeAuth,
  isEntraConfigured,
  signInWithEntra,
  signOutFromEntra,
  type AuthSessionUser,
} from "./auth/msal.ts";
import { ReceiptModal } from "./components/ReceiptModal.tsx";
import { trackEvent } from "./lib/analytics.ts";
import {
  createExpense,
  deleteExpense,
  getReceiptUrls,
  listExpenses,
  markReceiptUploaded,
  uploadReceiptToS3,
} from "./lib/api.ts";
import {
  EXPENSE_CATEGORIES,
  type Expense,
  type ExpenseCategory,
  type ExpenseSummary,
} from "./types.ts";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function currentMonthString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

export function App() {
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [month, setMonth] = useState(currentMonthString());
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [summary, setSummary] = useState<ExpenseSummary>({
    totalAmount: 0,
    count: 0,
    verifiedCount: 0,
    processingCount: 0,
    byCategory: {},
  });
  const [loadingList, setLoadingList] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New expense form state
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("Yemek");
  const [date, setDate] = useState(todayString());
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitStep, setSubmitStep] = useState<string>("");

  // Receipt modal state
  const [viewing, setViewing] = useState<{
    expense: Expense;
    originalUrl: string;
    thumbUrl?: string;
  } | null>(null);

  useEffect(() => {
    initializeAuth()
      .then((u) => setUser(u))
      .catch((err) => setAuthError(err instanceof Error ? err.message : String(err)))
      .finally(() => setAuthLoading(false));
  }, []);

  const fetchExpenses = useCallback(async () => {
    if (!user) return;
    setLoadingList(true);
    try {
      const data = await listExpenses({
        month: month || undefined,
        category: categoryFilter || undefined,
      });
      setExpenses(data.expenses);
      setSummary(data.summary);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Harcamalar yüklenemedi");
    } finally {
      setLoadingList(false);
    }
  }, [user, month, categoryFilter]);

  useEffect(() => {
    void fetchExpenses();
  }, [fetchExpenses]);

  // Auto-poll every 3s while any receipt is being processed by AWS Lambda
  const hasProcessing = useMemo(
    () => expenses.some((e) => e.status === "processing" || e.status === "awaiting_upload"),
    [expenses]
  );

  useEffect(() => {
    if (!user || !hasProcessing) return;
    const timer = window.setInterval(() => {
      void fetchExpenses();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [user, hasProcessing, fetchExpenses]);

  async function handleLogin() {
    setAuthError(null);
    try {
      const signedIn = await signInWithEntra();
      setUser(signedIn);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Giriş yapılamadı");
    }
  }

  async function handleLogout() {
    await signOutFromEntra();
    setUser(null);
    setExpenses([]);
  }

  async function handleCreateExpense(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const parsedAmount = Number(amount.replace(",", "."));
    if (!title.trim() || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg("Geçerli bir başlık ve tutar girin.");
      return;
    }

    let receiptContentType: (typeof ALLOWED_TYPES)[number] | undefined;
    if (file) {
      if (!ALLOWED_TYPES.includes(file.type as (typeof ALLOWED_TYPES)[number])) {
        setErrorMsg("Sadece JPG, PNG veya WebP fiş görselleri desteklenir.");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setErrorMsg("Fiş görseli en fazla 5 MB olabilir.");
        return;
      }
      receiptContentType = file.type as (typeof ALLOWED_TYPES)[number];
    }

    setSubmitting(true);
    try {
      setSubmitStep("Azure Cosmos DB'ye kaydediliyor...");
      const { expense, uploadUrl } = await createExpense({
        title: title.trim(),
        amount: parsedAmount,
        category,
        date,
        receiptContentType,
      });

      trackEvent("create_expense", {
        category,
        has_receipt: Boolean(file),
      });

      if (file && uploadUrl) {
        setSubmitStep("Fiş özel AWS S3 bucket'ına yükleniyor...");
        await uploadReceiptToS3(uploadUrl, file);
        await markReceiptUploaded(expense.id);

        trackEvent("upload_receipt", {
          category,
          file_type: file.type,
          size_kb: Math.max(1, Math.round(file.size / 1024)),
        });
      }

      setTitle("");
      setAmount("");
      setFile(null);
      await fetchExpenses();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Harcama eklenemedi");
    } finally {
      setSubmitting(false);
      setSubmitStep("");
    }
  }

  async function handleOpenReceipt(expense: Expense) {
    try {
      const urls = await getReceiptUrls(expense.id);
      trackEvent("view_receipt", { status: expense.status });
      setViewing({ expense, ...urls });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Fiş URL'si alınamadı");
    }
  }

  async function handleDelete(expenseId: string) {
    try {
      await deleteExpense(expenseId);
      trackEvent("delete_expense");
      await fetchExpenses();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Silme işlemi başarısız");
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-400" />
        Microsoft Entra ID oturumu kontrol ediliyor...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-linear-to-br from-slate-950 via-slate-900 to-indigo-950 p-6">
        <div className="w-full max-w-lg rounded-3xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl backdrop-blur">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-linear-to-br from-indigo-500 to-cyan-500 text-white shadow-lg">
              <Receipt className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">ReceiptBox</h1>
              <p className="text-xs text-slate-400">
                Multi-Cloud Fiş &amp; Harcama Takipçisi (Azure + AWS)
              </p>
            </div>
          </div>

          <p className="mb-6 text-sm leading-relaxed text-slate-300">
            Harcamalarınızı Azure Cosmos DB üzerinde güvenle saklayın, fiş görsellerini
            özel AWS S3 bucket&apos;ına yükleyin ve AWS Lambda&apos;nın otomatik thumbnail
            + SHA-256 doğrulamasını canlı olarak izleyin.
          </p>

          <div className="mb-6 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <span className="font-semibold text-sky-400">Microsoft Azure</span>
              <p className="mt-1 text-slate-400">
                Static Web Apps • Container Apps • Cosmos DB • Key Vault • Entra ID
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <span className="font-semibold text-amber-400">Amazon Web Services</span>
              <p className="mt-1 text-slate-400">
                Private S3 Bucket • S3-Triggered Lambda • Secrets Manager
              </p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
              {authError}
            </div>
          )}

          {!isEntraConfigured() && (
            <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              Entra ID ortam değişkenleri (`VITE_ENTRA_CLIENT_ID`) henüz tanımlanmamış.
            </div>
          )}

          <button
            type="button"
            onClick={handleLogin}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-linear-to-br from-indigo-600 to-sky-600 px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:brightness-110"
          >
            <LogIn className="h-4 w-4" />
            Microsoft Entra ID ile Giriş Yap
          </button>
        </div>
      </div>
    );
  }

  const categoryEntries = Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1]);

  return (
    <div className="min-h-screen bg-linear-to-br from-slate-950 via-slate-900 to-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-950/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-linear-to-br from-indigo-500 to-cyan-500 text-white">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">ReceiptBox</h1>
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1 text-sky-400">
                  <Cloud className="h-3 w-3" /> Azure API &amp; Cosmos DB
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1 text-amber-400">
                  <Shield className="h-3 w-3" /> AWS S3 &amp; Lambda
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-white">{user.name}</p>
              <p className="text-xs text-slate-400">{user.email}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              Çıkış
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {/* Monthly summary cards */}
        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <p className="text-xs font-medium text-slate-400">Aylık Toplam Harcama</p>
            <p className="mt-2 text-2xl font-bold text-white">
              {summary.totalAmount.toLocaleString("tr-TR", {
                style: "currency",
                currency: "TRY",
              })}
            </p>
            <p className="mt-1 text-xs text-slate-500">Dönem: {month || "Tümü"}</p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <p className="text-xs font-medium text-slate-400">Kayıtlı Harcama / Fiş</p>
            <p className="mt-2 text-2xl font-bold text-white">{summary.count}</p>
            <p className="mt-1 text-xs text-emerald-400">
              {summary.verifiedCount} fiş AWS Lambda ile doğrulandı
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <p className="text-xs font-medium text-slate-400">Kategori Dağılımı</p>
            {categoryEntries.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">Henüz kayıt yok</p>
            ) : (
              <div className="mt-2 space-y-1.5">
                {categoryEntries.slice(0, 3).map(([cat, total]) => {
                  const pct =
                    summary.totalAmount > 0
                      ? Math.round((total / summary.totalAmount) * 100)
                      : 0;
                  return (
                    <div key={cat} className="text-xs">
                      <div className="flex justify-between text-slate-300">
                        <span>{cat}</span>
                        <span>%{pct}</span>
                      </div>
                      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-linear-to-br from-indigo-500 to-cyan-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Expense form */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-4">
            <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-white">
              <PlusCircle className="h-4 w-4 text-indigo-400" />
              Yeni Harcama &amp; Fiş Ekle
            </h2>

            <form onSubmit={handleCreateExpense} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Harcama Başlığı
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Örn: Ofis Kahve & Kırtasiye"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Tutar (TRY)
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="250.00"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Tarih
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Kategori
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-indigo-500 focus:outline-none"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Fiş Görseli (JPG, PNG, WebP — maks 5 MB)
                </label>
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-center transition hover:border-indigo-500">
                  <Upload className="mb-1.5 h-5 w-5 text-indigo-400" />
                  <span className="text-xs font-medium text-slate-300">
                    {file ? file.name : "Fiş görseli seçin (AWS S3'e yüklenir)"}
                  </span>
                  {file && (
                    <span className="mt-0.5 text-[11px] text-slate-500">
                      {(file.size / 1024).toFixed(1)} KB
                    </span>
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-linear-to-br from-indigo-600 to-cyan-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {submitStep || "Kaydediliyor..."}
                  </>
                ) : (
                  <>
                    <PlusCircle className="h-4 w-4" />
                    Harcamayı Kaydet
                  </>
                )}
              </button>
            </form>
          </section>

          {/* Expense list */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-white">Harcama &amp; Fiş Listesi</h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                />
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                >
                  <option value="">Tüm Kategoriler</option>
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void fetchExpenses()}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`} />
                  Yenile
                </button>
              </div>
            </div>

            {expenses.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-slate-800/80 bg-slate-950/40 py-14 text-center">
                <FileImage className="mb-2 h-8 w-8 text-slate-600" />
                <p className="text-sm font-medium text-slate-400">
                  Bu dönem için kayıtlı harcama bulunamadı.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Soldaki formdan yeni bir harcama ve fiş görseli ekleyin.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {expenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-white">
                          {exp.title}
                        </p>
                        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                          {exp.category}
                        </span>
                        <StatusBadge status={exp.status} />
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {exp.date}
                        {exp.receiptMeta && exp.status === "verified" && (
                          <span className="ml-2 text-slate-500">
                            • {exp.receiptMeta.width}×{exp.receiptMeta.height}px •{" "}
                            {(exp.receiptMeta.sizeBytes / 1024).toFixed(0)} KB
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm font-semibold text-white">
                        {exp.amount.toLocaleString("tr-TR", {
                          style: "currency",
                          currency: exp.currency,
                        })}
                      </span>

                      {exp.originalKey && (
                        <button
                          type="button"
                          onClick={() => void handleOpenReceipt(exp)}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/20"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Fiş
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleDelete(exp.id)}
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-400"
                        aria-label="Harcamayı sil"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {viewing && (
        <ReceiptModal
          expense={viewing.expense}
          originalUrl={viewing.originalUrl}
          thumbUrl={viewing.thumbUrl}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

function StatusBadge({ status }: { status: Expense["status"] }) {
  switch (status) {
    case "verified":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
          <CheckCircle2 className="h-3 w-3" />
          Doğrulandı
        </span>
      );
    case "processing":
    case "awaiting_upload":
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
          <Loader2 className="h-3 w-3 animate-spin" />
          AWS Lambda İşliyor
        </span>
      );
    case "failed":
      return (
        <span className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-rose-300">
          Doğrulama Hatası
        </span>
      );
    default:
      return (
        <span className="rounded-full bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-400">
          Fiş Yok
        </span>
      );
  }
}

export default App;
