import CloseIcon from "@mui/icons-material/Close";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid2 as Grid,
  IconButton,
  Stack,
  Typography,
} from "@mui/material";
import type { Expense } from "../types.ts";

interface ReceiptModalProps {
  expense: Expense;
  originalUrl: string;
  thumbUrl?: string;
  onClose: () => void;
}

export function ReceiptModal({
  expense,
  originalUrl,
  thumbUrl,
  onClose,
}: ReceiptModalProps) {
  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pr: 6 }}>
        <Typography variant="h6" component="div">
          {expense.title}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {expense.date} • {expense.category} •{" "}
          {expense.amount.toLocaleString("tr-TR", {
            style: "currency",
            currency: expense.currency,
          })}
        </Typography>
        <IconButton
          aria-label="Kapat"
          onClick={onClose}
          sx={{ position: "absolute", right: 12, top: 12 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Box
              sx={{
                bgcolor: "#F8FAFC",
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 2,
                p: 2,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 280,
              }}
            >
              <Box
                component="img"
                src={thumbUrl ?? originalUrl}
                alt={`${expense.title} fiş görseli`}
                sx={{
                  maxHeight: 360,
                  maxWidth: "100%",
                  objectFit: "contain",
                  borderRadius: 1,
                }}
              />
            </Box>
          </Grid>

          <Grid size={{ xs: 12, md: 6 }}>
            <Stack spacing={2}>
              {expense.status === "verified" ? (
                <Alert severity="success" variant="outlined">
                  Fiş görseli başarıyla işlendi ve doğrulandı.
                </Alert>
              ) : (
                <Alert severity="info" variant="outlined">
                  Fiş görseli işleniyor, kısa süre içinde güncellenecektir.
                </Alert>
              )}

              <Stack
                spacing={1.25}
                divider={<Divider flexItem />}
                sx={{
                  p: 2,
                  border: "1px solid",
                  borderColor: "divider",
                  borderRadius: 2,
                  bgcolor: "#FAFBFC",
                }}
              >
                <DetailRow label="Kategori" value={expense.category} />
                <DetailRow label="Tarih" value={expense.date} />
                <DetailRow
                  label="Tutar"
                  value={expense.amount.toLocaleString("tr-TR", {
                    style: "currency",
                    currency: expense.currency,
                  })}
                />
                {expense.receiptMeta && (
                  <>
                    <DetailRow
                      label="Görsel Boyutu"
                      value={`${expense.receiptMeta.width} × ${expense.receiptMeta.height} px`}
                    />
                    <DetailRow
                      label="Dosya Boyutu"
                      value={`${(expense.receiptMeta.sizeBytes / 1024).toFixed(1)} KB`}
                    />
                    {expense.receiptMeta.sha256 && (
                      <DetailRow
                        label="Doğrulama Kodu"
                        value={expense.receiptMeta.sha256.slice(0, 16).toUpperCase()}
                        mono
                      />
                    )}
                  </>
                )}
              </Stack>

              <Typography variant="caption" color="text.secondary">
                Fiş görselleriniz yalnızca hesabınıza özel olarak güvenli bağlantılarla
                görüntülenir.
              </Typography>
            </Stack>
          </Grid>
        </Grid>
      </DialogContent>

      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button onClick={onClose} color="secondary">
          Kapat
        </Button>
        <Button
          component="a"
          href={originalUrl}
          target="_blank"
          rel="noreferrer"
          variant="contained"
          endIcon={<OpenInNewIcon />}
        >
          Orijinal Fişi Aç
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2}>
      <Typography variant="caption" color="text.secondary">
        {label}
      </Typography>
      <Typography
        variant="body2"
        fontWeight={500}
        color="text.primary"
        sx={mono ? { fontFamily: "monospace", fontSize: "0.75rem" } : undefined}
      >
        {value}
      </Typography>
    </Stack>
  );
}
