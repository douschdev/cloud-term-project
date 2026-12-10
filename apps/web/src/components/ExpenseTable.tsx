import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import RefreshIcon from "@mui/icons-material/Refresh";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import {
  Box,
  Card,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { EXPENSE_CATEGORIES, type Expense } from "../types.ts";

interface ExpenseTableProps {
  expenses: Expense[];
  month: string;
  categoryFilter: string;
  loading: boolean;
  onMonthChange: (value: string) => void;
  onCategoryFilterChange: (value: string) => void;
  onRefresh: () => void;
  onOpenReceipt: (expense: Expense) => void;
  onDelete: (expenseId: string) => void;
}

function StatusChip({ status }: { status: Expense["status"] }) {
  switch (status) {
    case "verified":
      return (
        <Chip
          icon={<CheckCircleOutlineIcon />}
          label="Doğrulandı"
          size="small"
          color="success"
          variant="outlined"
        />
      );
    case "processing":
    case "awaiting_upload":
      return (
        <Chip
          icon={<CircularProgress size={12} color="inherit" sx={{ ml: 0.75 }} />}
          label="İşleniyor"
          size="small"
          color="warning"
          variant="outlined"
        />
      );
    case "failed":
      return (
        <Chip
          icon={<ErrorOutlineIcon />}
          label="Hata"
          size="small"
          color="error"
          variant="outlined"
        />
      );
    default:
      return <Chip label="Fiş Yok" size="small" variant="outlined" />;
  }
}

export function ExpenseTable({
  expenses,
  month,
  categoryFilter,
  loading,
  onMonthChange,
  onCategoryFilterChange,
  onRefresh,
  onOpenReceipt,
  onDelete,
}: ExpenseTableProps) {
  return (
    <Card>
      <Box sx={{ p: 2.5 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          justifyContent="space-between"
          alignItems={{ xs: "stretch", sm: "center" }}
        >
          <Box>
            <Typography variant="subtitle1" color="text.primary">
              Harcama Listesi
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Seçili dönemdeki kayıtlarınız ve fiş durumları
            </Typography>
          </Box>

          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <TextField
              type="month"
              size="small"
              value={month}
              onChange={(e) => onMonthChange(e.target.value)}
              sx={{ minWidth: 150 }}
            />
            <TextField
              select
              size="small"
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value)}
              sx={{ minWidth: 145 }}
              slotProps={{ select: { displayEmpty: true } }}
            >
              <MenuItem value="">Tüm Kategoriler</MenuItem>
              {EXPENSE_CATEGORIES.map((cat) => (
                <MenuItem key={cat} value={cat}>
                  {cat}
                </MenuItem>
              ))}
            </TextField>
            <Tooltip title="Yenile">
              <span>
                <IconButton onClick={onRefresh} disabled={loading} size="small">
                  {loading ? <CircularProgress size={18} /> : <RefreshIcon fontSize="small" />}
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        </Stack>
      </Box>

      <Divider />

      {expenses.length === 0 ? (
        <Stack alignItems="center" justifyContent="center" spacing={1} sx={{ py: 8, px: 3 }}>
          <ReceiptLongOutlinedIcon sx={{ fontSize: 40, color: "text.disabled" }} />
          <Typography variant="body2" fontWeight={500} color="text.secondary">
            Bu dönem için kayıtlı harcama bulunamadı.
          </Typography>
          <Typography variant="caption" color="text.disabled">
            Soldaki formdan yeni bir harcama ve fiş ekleyebilirsiniz.
          </Typography>
        </Stack>
      ) : (
        <TableContainer>
          <Table size="medium">
            <TableHead>
              <TableRow>
                <TableCell>Tarih</TableCell>
                <TableCell>Harcama</TableCell>
                <TableCell>Kategori</TableCell>
                <TableCell>Fiş Durumu</TableCell>
                <TableCell align="right">Tutar</TableCell>
                <TableCell align="right">İşlemler</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {expenses.map((exp) => (
                <TableRow key={exp.id} hover>
                  <TableCell sx={{ whiteSpace: "nowrap", color: "text.secondary" }}>
                    {exp.date}
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600} color="text.primary">
                      {exp.title}
                    </Typography>
                    {exp.receiptMeta && exp.status === "verified" && (
                      <Typography variant="caption" color="text.secondary">
                        {exp.receiptMeta.width}×{exp.receiptMeta.height} px •{" "}
                        {Math.max(1, Math.round(exp.receiptMeta.sizeBytes / 1024))} KB
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <Chip label={exp.category} size="small" sx={{ bgcolor: "#F1F5F9" }} />
                  </TableCell>
                  <TableCell>
                    <StatusChip status={exp.status} />
                  </TableCell>
                  <TableCell
                    align="right"
                    sx={{
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {exp.amount.toLocaleString("tr-TR", {
                      style: "currency",
                      currency: exp.currency,
                    })}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                    {exp.originalKey && (
                      <Tooltip title="Fişi Görüntüle">
                        <IconButton
                          size="small"
                          color="primary"
                          onClick={() => onOpenReceipt(exp)}
                        >
                          <VisibilityOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    )}
                    <Tooltip title="Harcamayı Sil">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => onDelete(exp.id)}
                      >
                        <DeleteOutlineIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
}
