import AddIcon from "@mui/icons-material/Add";
import CloudUploadOutlinedIcon from "@mui/icons-material/CloudUploadOutlined";
import InsertDriveFileOutlinedIcon from "@mui/icons-material/InsertDriveFileOutlined";
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useRef, type FormEvent } from "react";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "../types.ts";

interface ExpenseFormProps {
  title: string;
  amount: string;
  category: ExpenseCategory;
  date: string;
  file: File | null;
  submitting: boolean;
  submitStep: string;
  onTitleChange: (value: string) => void;
  onAmountChange: (value: string) => void;
  onCategoryChange: (value: ExpenseCategory) => void;
  onDateChange: (value: string) => void;
  onFileChange: (file: File | null) => void;
  onSubmit: (e: FormEvent) => void;
}

export function ExpenseForm({
  title,
  amount,
  category,
  date,
  file,
  submitting,
  submitStep,
  onTitleChange,
  onAmountChange,
  onCategoryChange,
  onDateChange,
  onFileChange,
  onSubmit,
}: ExpenseFormProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <Card>
      <CardContent sx={{ p: 3 }}>
        <Typography variant="subtitle1" color="text.primary" mb={0.5}>
          Yeni Harcama Ekle
        </Typography>
        <Typography variant="body2" color="text.secondary" mb={2.5}>
          Harcama bilgilerini girin ve isterseniz fiş fotoğrafı ekleyin.
        </Typography>

        <Box component="form" onSubmit={onSubmit} noValidate>
          <Stack spacing={2}>
            <TextField
              label="Harcama Başlığı"
              placeholder="Örn: Öğle yemeği, kırtasiye..."
              size="small"
              fullWidth
              required
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              slotProps={{ htmlInput: { maxLength: 120 } }}
            />

            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <TextField
                label="Tutar (₺)"
                placeholder="250,00"
                type="number"
                size="small"
                fullWidth
                required
                value={amount}
                onChange={(e) => onAmountChange(e.target.value)}
                slotProps={{ htmlInput: { min: 0.01, step: 0.01 } }}
              />
              <TextField
                label="Tarih"
                type="date"
                size="small"
                fullWidth
                required
                value={date}
                onChange={(e) => onDateChange(e.target.value)}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Stack>

            <TextField
              select
              label="Kategori"
              size="small"
              fullWidth
              value={category}
              onChange={(e) => onCategoryChange(e.target.value as ExpenseCategory)}
            >
              {EXPENSE_CATEGORIES.map((cat) => (
                <MenuItem key={cat} value={cat}>
                  {cat}
                </MenuItem>
              ))}
            </TextField>

            <Box>
              <Typography
                variant="caption"
                color="text.secondary"
                fontWeight={500}
                sx={{ display: "block", mb: 0.75 }}
              >
                Fiş Görseli (JPG, PNG, WebP — maks. 5 MB)
              </Typography>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
              />

              {file ? (
                <Box
                  sx={{
                    p: 1.5,
                    border: "1px solid",
                    borderColor: "divider",
                    borderRadius: 2,
                    bgcolor: "#F8FAFC",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 1,
                  }}
                >
                  <Chip
                    icon={<InsertDriveFileOutlinedIcon />}
                    label={`${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`}
                    onDelete={() => {
                      onFileChange(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    variant="outlined"
                    size="small"
                    sx={{ maxWidth: "100%" }}
                  />
                </Box>
              ) : (
                <Button
                  variant="outlined"
                  color="secondary"
                  fullWidth
                  startIcon={<CloudUploadOutlinedIcon />}
                  onClick={() => fileInputRef.current?.click()}
                  sx={{
                    py: 1.75,
                    borderStyle: "dashed",
                    borderColor: "divider",
                    color: "text.secondary",
                    bgcolor: "#FAFBFC",
                    "&:hover": {
                      borderStyle: "dashed",
                      borderColor: "primary.main",
                      bgcolor: "primary.light",
                      color: "primary.dark",
                    },
                  }}
                >
                  Fiş Görseli Seç
                </Button>
              )}
            </Box>

            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={submitting}
              startIcon={
                submitting ? <CircularProgress size={18} color="inherit" /> : <AddIcon />
              }
            >
              {submitting ? submitStep || "Kaydediliyor..." : "Harcamayı Kaydet"}
            </Button>
          </Stack>
        </Box>
      </CardContent>
    </Card>
  );
}
