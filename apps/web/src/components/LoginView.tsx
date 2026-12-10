import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import LoginIcon from "@mui/icons-material/Login";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import {
  Alert,
  Box,
  Button,
  Container,
  Divider,
  Paper,
  Stack,
  Typography,
} from "@mui/material";

interface LoginViewProps {
  authError: string | null;
  configured: boolean;
  onLogin: () => void;
}

const FEATURES = [
  "Günlük harcamalarınızı kategori ve tarih bazında düzenleyin",
  "Fiş görsellerini güvenle saklayın ve istediğiniz zaman görüntüleyin",
  "Aylık toplam gider ve kategori dağılımınızı tek ekranda izleyin",
];

export function LoginView({ authError, configured, onLogin }: LoginViewProps) {
  return (
    <Box
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        bgcolor: "background.default",
        py: 4,
      }}
    >
      <Container maxWidth="xs">
        <Paper variant="outlined" sx={{ p: 4, borderRadius: 3 }}>
          <Stack spacing={3}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                sx={{
                  width: 44,
                  height: 44,
                  borderRadius: 2,
                  bgcolor: "primary.main",
                  color: "common.white",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <ReceiptLongIcon />
              </Box>
              <Box>
                <Typography variant="h5" color="text.primary">
                  ReceiptBox
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Fiş &amp; Harcama Takibi
                </Typography>
              </Box>
            </Stack>

            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.65 }}>
              Kişisel ve iş harcamalarınızı kaydedin, fişlerinizi düzenli biçimde
              arşivleyin ve aylık bütçenizi kolayca takip edin.
            </Typography>

            <Divider />

            <Stack spacing={1.25}>
              {FEATURES.map((text) => (
                <Stack key={text} direction="row" spacing={1.25} alignItems="flex-start">
                  <CheckCircleOutlineIcon
                    fontSize="small"
                    color="primary"
                    sx={{ mt: "2px" }}
                  />
                  <Typography variant="body2" color="text.primary">
                    {text}
                  </Typography>
                </Stack>
              ))}
            </Stack>

            {authError && <Alert severity="error">{authError}</Alert>}

            {!configured && (
              <Alert severity="warning">
                Giriş ayarları henüz tamamlanmamış. Lütfen daha sonra tekrar deneyin.
              </Alert>
            )}

            <Button
              variant="contained"
              size="large"
              fullWidth
              startIcon={<LoginIcon />}
              onClick={onLogin}
              disabled={!configured}
              sx={{ py: 1.25 }}
            >
              Microsoft Hesabı ile Giriş Yap
            </Button>
          </Stack>
        </Paper>
      </Container>
    </Box>
  );
}
