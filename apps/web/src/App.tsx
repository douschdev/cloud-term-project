import LogoutIcon from "@mui/icons-material/Logout";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Container,
  Grid2 as Grid,
  Stack,
  Toolbar,
  Typography,
} from "@mui/material";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  initializeAuth,
  isEntraConfigured,
  signInWithEntra,
  signOutFromEntra,
  type AuthSessionUser,
} from "./auth/msal.ts";
import { ExpenseForm } from "./components/ExpenseForm.tsx";
import { ExpenseTable } from "./components/ExpenseTable.tsx";
import { LoginView } from "./components/LoginView.tsx";
import { ReceiptModal } from "./components/ReceiptModal.tsx";
import { SummaryCards } from "./components/SummaryCards.tsx";
import { trackEvent } from "./lib/analytics.ts";
import {
  createExpense,
  deleteExpense,
  getReceiptUrls,
  listExpenses,
  markReceiptUploaded,
  uploadReceiptToS3,
} from "./lib/api.ts";
import type { Expense, ExpenseCategory, ExpenseSummary } from "./types.ts";

const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function currentMonthString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function todayString(): string {
  return new Date().toISOString().slice(0, 10);
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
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
  const [submitStep, setSubmitStep] = useState("");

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
      setErrorMsg(err instanceof Error ? err.message : "Harcamalar yüklenemedi.");
    } finally {
      setLoadingList(false);
    }
  }, [user, month, categoryFilter]);

  useEffect(() => {
    void fetchExpenses();
  }, [fetchExpenses]);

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
      setAuthError(err instanceof Error ? err.message : "Giriş yapılamadı.");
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
      setErrorMsg("Lütfen geçerli bir başlık ve tutar girin.");
      return;
    }

    let receiptContentType: (typeof ALLOWED_TYPES)[number] | undefined;
    if (file) {
      if (!ALLOWED_TYPES.includes(file.type as (typeof ALLOWED_TYPES)[number])) {
        setErrorMsg("Sadece JPG, PNG veya WebP formatında fiş yükleyebilirsiniz.");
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
      setSubmitStep("Harcama kaydediliyor...");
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
        setSubmitStep("Fiş yükleniyor...");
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
      setErrorMsg(err instanceof Error ? err.message : "Harcama eklenemedi.");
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
      setErrorMsg(err instanceof Error ? err.message : "Fiş görseli açılamadı.");
    }
  }

  async function handleDelete(expenseId: string) {
    try {
      await deleteExpense(expenseId);
      trackEvent("delete_expense");
      await fetchExpenses();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Harcama silinemedi.");
    }
  }

  if (authLoading) {
    return (
      <Box
        sx={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
          bgcolor: "background.default",
        }}
      >
        <CircularProgress size={28} />
        <Typography variant="body2" color="text.secondary">
          Oturum kontrol ediliyor...
        </Typography>
      </Box>
    );
  }

  if (!user) {
    return (
      <LoginView
        authError={authError}
        configured={isEntraConfigured()}
        onLogin={() => void handleLogin()}
      />
    );
  }

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <AppBar
        position="sticky"
        color="inherit"
        elevation={0}
        sx={{
          bgcolor: "background.paper",
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Container maxWidth="lg">
          <Toolbar disableGutters sx={{ justifyContent: "space-between", minHeight: 64 }}>
            <Stack direction="row" spacing={1.25} alignItems="center">
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: 1.75,
                  bgcolor: "primary.main",
                  color: "common.white",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ReceiptLongIcon fontSize="small" />
              </Box>
              <Box>
                <Typography variant="subtitle1" color="text.primary" lineHeight={1.2}>
                  ReceiptBox
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Fiş &amp; Harcama Takibi
                </Typography>
              </Box>
            </Stack>

            <Stack direction="row" spacing={1.5} alignItems="center">
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                sx={{ display: { xs: "none", sm: "flex" } }}
              >
                <Avatar
                  sx={{
                    width: 32,
                    height: 32,
                    fontSize: "0.8rem",
                    bgcolor: "primary.light",
                    color: "primary.dark",
                    fontWeight: 600,
                  }}
                >
                  {initials(user.name)}
                </Avatar>
                <Box>
                  <Typography variant="body2" fontWeight={600} lineHeight={1.2}>
                    {user.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {user.email}
                  </Typography>
                </Box>
              </Stack>

              <Button
                variant="outlined"
                color="secondary"
                size="small"
                startIcon={<LogoutIcon fontSize="small" />}
                onClick={() => void handleLogout()}
              >
                Çıkış
              </Button>
            </Stack>
          </Toolbar>
        </Container>
      </AppBar>

      <Container maxWidth="lg" sx={{ py: 3.5 }}>
        <Stack spacing={3}>
          {errorMsg && (
            <Alert severity="error" onClose={() => setErrorMsg(null)}>
              {errorMsg}
            </Alert>
          )}

          <SummaryCards summary={summary} month={month} />

          <Grid container spacing={3} alignItems="flex-start">
            <Grid size={{ xs: 12, lg: 4 }}>
              <ExpenseForm
                title={title}
                amount={amount}
                category={category}
                date={date}
                file={file}
                submitting={submitting}
                submitStep={submitStep}
                onTitleChange={setTitle}
                onAmountChange={setAmount}
                onCategoryChange={setCategory}
                onDateChange={setDate}
                onFileChange={setFile}
                onSubmit={handleCreateExpense}
              />
            </Grid>

            <Grid size={{ xs: 12, lg: 8 }}>
              <ExpenseTable
                expenses={expenses}
                month={month}
                categoryFilter={categoryFilter}
                loading={loadingList}
                onMonthChange={setMonth}
                onCategoryFilterChange={setCategoryFilter}
                onRefresh={() => void fetchExpenses()}
                onOpenReceipt={(exp) => void handleOpenReceipt(exp)}
                onDelete={(id) => void handleDelete(id)}
              />
            </Grid>
          </Grid>
        </Stack>
      </Container>

      {viewing && (
        <ReceiptModal
          expense={viewing.expense}
          originalUrl={viewing.originalUrl}
          thumbUrl={viewing.thumbUrl}
          onClose={() => setViewing(null)}
        />
      )}
    </Box>
  );
}

export default App;
