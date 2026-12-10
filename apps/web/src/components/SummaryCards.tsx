import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import PieChartOutlineIcon from "@mui/icons-material/PieChartOutline";
import ReceiptOutlinedIcon from "@mui/icons-material/ReceiptOutlined";
import {
  Box,
  Card,
  CardContent,
  Grid2 as Grid,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import type { ExpenseSummary } from "../types.ts";

interface SummaryCardsProps {
  summary: ExpenseSummary;
  month: string;
}

function formatMonthLabel(month: string): string {
  if (!month) return "Tüm dönemler";
  const [year, m] = month.split("-");
  const date = new Date(Number(year), Number(m) - 1, 1);
  if (Number.isNaN(date.getTime())) return month;
  return date.toLocaleDateString("tr-TR", { month: "long", year: "numeric" });
}

export function SummaryCards({ summary, month }: SummaryCardsProps) {
  const categoryEntries = Object.entries(summary.byCategory).sort((a, b) => b[1] - a[1]);

  return (
    <Grid container spacing={2.5}>
      <Grid size={{ xs: 12, md: 4 }}>
        <Card sx={{ height: "100%" }}>
          <CardContent sx={{ p: 2.5 }}>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              mb={1.5}
            >
              <Typography variant="body2" color="text.secondary" fontWeight={500}>
                Aylık Toplam Harcama
              </Typography>
              <AccountBalanceWalletOutlinedIcon fontSize="small" color="primary" />
            </Stack>
            <Typography
              variant="h5"
              color="text.primary"
              sx={{ fontVariantNumeric: "tabular-nums" }}
            >
              {summary.totalAmount.toLocaleString("tr-TR", {
                style: "currency",
                currency: "TRY",
              })}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ mt: 0.75, display: "block" }}>
              {formatMonthLabel(month)}
            </Typography>
          </CardContent>
        </Card>
      </Grid>

      <Grid size={{ xs: 12, md: 4 }}>
        <Card sx={{ height: "100%" }}>
          <CardContent sx={{ p: 2.5 }}>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              mb={1.5}
            >
              <Typography variant="body2" color="text.secondary" fontWeight={500}>
                Kayıtlı Harcama
              </Typography>
              <ReceiptOutlinedIcon fontSize="small" color="primary" />
            </Stack>
            <Typography variant="h5" color="text.primary">
              {summary.count}
            </Typography>
            <Typography variant="caption" color="success.main" sx={{ mt: 0.75, display: "block", fontWeight: 500 }}>
              {summary.verifiedCount} onaylı fiş
              {summary.processingCount > 0 ? ` • ${summary.processingCount} işleniyor` : ""}
            </Typography>
          </CardContent>
        </Card>
      </Grid>

      <Grid size={{ xs: 12, md: 4 }}>
        <Card sx={{ height: "100%" }}>
          <CardContent sx={{ p: 2.5 }}>
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              mb={1.5}
            >
              <Typography variant="body2" color="text.secondary" fontWeight={500}>
                Kategori Dağılımı
              </Typography>
              <PieChartOutlineIcon fontSize="small" color="primary" />
            </Stack>

            {categoryEntries.length === 0 ? (
              <Typography variant="body2" color="text.secondary" sx={{ pt: 1 }}>
                Henüz harcama kaydı yok.
              </Typography>
            ) : (
              <Stack spacing={1.25}>
                {categoryEntries.slice(0, 3).map(([cat, total]) => {
                  const pct =
                    summary.totalAmount > 0
                      ? Math.round((total / summary.totalAmount) * 100)
                      : 0;
                  return (
                    <Box key={cat}>
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        mb={0.5}
                      >
                        <Typography variant="caption" fontWeight={500} color="text.primary">
                          {cat}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          %{pct}
                        </Typography>
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={pct}
                        sx={{
                          height: 6,
                          borderRadius: 99,
                          bgcolor: "grey.200",
                        }}
                      />
                    </Box>
                  );
                })}
              </Stack>
            )}
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}
