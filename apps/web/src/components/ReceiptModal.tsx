import { CheckCircle2, ExternalLink, ShieldCheck, X } from "lucide-react";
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h3 className="text-lg font-semibold text-white">{expense.title}</h3>
            <p className="text-xs text-slate-400">
              {expense.date} • {expense.category} •{" "}
              {expense.amount.toLocaleString("tr-TR", {
                style: "currency",
                currency: expense.currency,
              })}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Kapat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-6 p-6 md:grid-cols-2">
          <div className="flex items-center justify-center overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-3">
            <img
              src={thumbUrl ?? originalUrl}
              alt={`${expense.title} fiş görseli`}
              className="max-h-80 w-auto rounded-lg object-contain"
            />
          </div>

          <div className="flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-medium text-emerald-400">
                {expense.status === "verified" ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    AWS Lambda ile Doğrulandı
                  </>
                ) : (
                  <span className="text-amber-400">Doğrulama bekleniyor...</span>
                )}
              </div>

              {expense.receiptMeta && (
                <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Çözünürlük</span>
                    <span className="font-mono text-slate-200">
                      {expense.receiptMeta.width} × {expense.receiptMeta.height} px
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Dosya Boyutu</span>
                    <span className="font-mono text-slate-200">
                      {(expense.receiptMeta.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                  </div>
                  <div className="pt-1">
                    <span className="block text-slate-400">SHA-256 Bütünlük Özeti</span>
                    <code className="mt-1 block break-all rounded bg-slate-900 p-2 font-mono text-[11px] text-indigo-300">
                      {expense.receiptMeta.sha256 || "—"}
                    </code>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2 rounded-xl border border-indigo-500/20 bg-indigo-500/10 p-3 text-xs text-indigo-200">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <span>
                  Bu görsel özel (private) AWS S3 bucket&apos;ından kısa ömürlü imzalı
                  URL ile sunulur.
                </span>
              </div>
            </div>

            <a
              href={originalUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-500"
            >
              Orijinal Fişi Yeni Sekmede Aç
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
