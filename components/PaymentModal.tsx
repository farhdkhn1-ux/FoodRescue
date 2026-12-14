"use client";

import { useState, useTransition } from "react";
import type { PaymentMethod, PaymentStatus } from "@/lib/types/food";
import {
  initiateOrderPaymentAction,
  confirmSimulatedPaymentAction,
} from "@/app/actions/payment";
import type { PaymentSessionResult } from "@/lib/payment/midtrans";

interface PaymentModalProps {
  orderId: number;
  totalAmount: number;
  itemName: string;
  onClose: () => void;
  onPaymentSuccess?: (result: {
    orderId: number;
    paymentStatus: PaymentStatus;
    paymentMethod: PaymentMethod;
    paymentReference: string;
  }) => void;
}

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethod;
  label: string;
  sublabel: string;
  badge: string;
}> = [
  {
    id: "qris",
    label: "QRIS Instan",
    sublabel: "Scan pakai GoPay, OVO, DANA, ShopeePay, BCA/BRI/Mandiri Mobile",
    badge: "Tercepat",
  },
  {
    id: "va_bca",
    label: "BCA Virtual Account",
    sublabel: "Transfer otomatis via m-BCA / myBCA / ATM BCA",
    badge: "VA",
  },
  {
    id: "va_bni",
    label: "BNI Virtual Account",
    sublabel: "Transfer otomatis via BNI Mobile Banking / ATM BNI",
    badge: "VA",
  },
  {
    id: "va_bri",
    label: "BRI Virtual Account (BRIVA)",
    sublabel: "Transfer otomatis via BRImo / ATM BRI",
    badge: "VA",
  },
  {
    id: "gopay",
    label: "GoPay / E-Wallet",
    sublabel: "Pembayaran dompet digital instan",
    badge: "E-Wallet",
  },
  {
    id: "cod",
    label: "Bayar di Tempat (COD / Pickup)",
    sublabel: "Bayar tunai langsung ke sumber bahan saat pengambilan pakan",
    badge: "Tunai",
  },
];

export default function PaymentModal({
  orderId,
  totalAmount,
  itemName,
  onClose,
  onPaymentSuccess,
}: PaymentModalProps) {
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>("qris");
  const [session, setSession] = useState<
    (PaymentSessionResult & { persistedToDb: boolean; dbNotice?: string }) | null
  >(null);
  const [paidResult, setPaidResult] = useState<{
    status: PaymentStatus;
    reference: string;
    message: string;
    dbNotice?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleInitiatePayment() {
    setError(null);
    startTransition(async () => {
      const res = await initiateOrderPaymentAction({
        orderId,
        method: selectedMethod,
      });

      if (!res.success || !res.data) {
        setError(res.error || "Gagal membuat sesi pembayaran.");
        return;
      }

      setSession(res.data);
    });
  }

  function handleConfirmSimulation() {
    if (!session) return;
    setError(null);
    startTransition(async () => {
      const res = await confirmSimulatedPaymentAction({
        orderId: session.orderId,
        paymentMethod: session.paymentMethod,
        paymentReference: session.paymentReference,
      });

      if (!res.success || !res.data) {
        setError(res.error || "Gagal memverifikasi pembayaran.");
        return;
      }

      setPaidResult({
        status: res.data.paymentStatus,
        reference: session.paymentReference,
        message: res.message || "Pembayaran berhasil dikonfirmasi!",
        dbNotice: res.data.dbNotice,
      });

      if (onPaymentSuccess) {
        onPaymentSuccess({
          orderId: session.orderId,
          paymentStatus: res.data.paymentStatus,
          paymentMethod: session.paymentMethod,
          paymentReference: session.paymentReference,
        });
      }
    });
  }

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Abaikan jika clipboard diblokir browser
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Pembayaran Pesanan #${orderId}`}
    >
      <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300">
              Payment Gateway Food Rescue
            </span>
            <h3 className="mt-1.5 text-base font-extrabold text-slate-900 dark:text-white">
              Pembayaran Pesanan #{orderId}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-sm">
              {itemName}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            aria-label="Tutup modal pembayaran"
          >
            ✕
          </button>
        </div>

        {/* Ringkasan Nominal */}
        <div className="mt-4 flex items-center justify-between rounded-2xl bg-emerald-50/70 border border-emerald-200/80 px-4 py-3 dark:bg-emerald-950/30 dark:border-emerald-900">
          <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-300">
            Total Tagihan
          </span>
          <span className="text-lg font-black text-emerald-700 dark:text-emerald-400">
            Rp {totalAmount.toLocaleString("id-ID")}
          </span>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        {/* STATE 3: PEMBAYARAN BERHASIL */}
        {paidResult ? (
          <div className="mt-5 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white shadow-md">
              <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.8">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div>
              <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                {paidResult.status === "paid"
                  ? "Pembayaran Berhasil Diverifikasi!"
                  : "Metode COD Dikonfirmasi"}
              </h4>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {paidResult.message}
              </p>
              <p className="mt-2 inline-block rounded-lg bg-slate-100 px-3 py-1 font-mono text-[11px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                Ref: {paidResult.reference}
              </p>
            </div>

            {paidResult.dbNotice && (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800 text-left">
                ℹ️ {paidResult.dbNotice}
              </p>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-2xl bg-emerald-600 py-3 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition-colors"
            >
              Selesai &amp; Kembali
            </button>
          </div>
        ) : !session ? (
          /* STATE 1: PILIH METODE PEMBAYARAN */
          <div className="mt-4 space-y-3">
            <p className="text-xs font-bold text-slate-700 dark:text-slate-300">
              Pilih Metode Pembayaran:
            </p>
            <div className="space-y-2">
              {PAYMENT_OPTIONS.map((opt) => (
                <label
                  key={opt.id}
                  className={`flex items-start justify-between gap-3 rounded-2xl border p-3 cursor-pointer transition-all ${
                    selectedMethod === opt.id
                      ? "border-emerald-600 bg-emerald-50/50 ring-1 ring-emerald-600 dark:bg-emerald-950/30"
                      : "border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <input
                      type="radio"
                      name="payment_method"
                      checked={selectedMethod === opt.id}
                      onChange={() => setSelectedMethod(opt.id)}
                      className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-900 dark:text-white block">
                        {opt.label}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {opt.sublabel}
                      </span>
                    </div>
                  </div>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300 shrink-0">
                    {opt.badge}
                  </span>
                </label>
              ))}
            </div>

            <div className="pt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Nanti Saja
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleInitiatePayment}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
              >
                {isPending ? "Membuat Kode Bayar..." : "Lanjut ke Pembayaran"}
              </button>
            </div>
          </div>
        ) : (
          /* STATE 2: INSTRUKSI PEMBAYARAN (MIDTRANS SNAP / SIMULASI QRIS & VA) */
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">Metode</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {session.bankLabel}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">Kode Referensi</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  {session.paymentReference}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">Mode Gateway</span>
                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                  {session.mode === "midtrans_snap" ? "Midtrans Snap Live/Sandbox" : "Simulasi Sandbox Terintegrasi"}
                </span>
              </div>
            </div>

            {/* Mode Midtrans Snap Redirect */}
            {session.mode === "midtrans_snap" && session.redirectUrl && (
              <div className="space-y-3 text-center">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Sesi Midtrans Snap siap! Klik tombol di bawah untuk menyelesaikan pembayaran melalui halaman aman Midtrans, lalu klik tombol segarkan status setelah selesai.
                </p>
                <a
                  href={session.redirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-3 text-xs font-bold text-white shadow-sm hover:bg-emerald-700"
                >
                  <span>Buka Halaman Pembayaran Midtrans Snap ↗</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    if (onPaymentSuccess) {
                      onPaymentSuccess({
                        orderId: session.orderId,
                        paymentStatus: "pending",
                        paymentMethod: session.paymentMethod,
                        paymentReference: session.paymentReference,
                      });
                    }
                    onClose();
                  }}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  <span>Saya Sudah Membayar — Segarkan Status</span>
                </button>
              </div>
            )}

            {/* Mode Simulasi: QRIS Visual */}
            {session.mode === "simulation" && session.qrisPayload && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center space-y-3 dark:border-slate-800 dark:bg-slate-950">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Scan QRIS Food Rescue
                </span>
                {/* Visual QR Code SVG deterministik */}
                <div className="mx-auto flex h-44 w-44 items-center justify-center rounded-2xl border-2 border-emerald-600 bg-white p-3 shadow-xs">
                  <svg viewBox="0 0 29 29" className="h-full w-full" aria-label="QRIS Code">
                    <rect width="29" height="29" fill="#ffffff" />
                    {/* Finder patterns (3 sudut QR standar) */}
                    <path d="M1,1 h7 v7 h-7 z M2,2 v5 h5 v-5 z M3,3 h3 v3 h-3 z" fill="#0f172a" />
                    <path d="M21,1 h7 v7 h-7 z M22,2 v5 h5 v-5 z M23,3 h3 v3 h-3 z" fill="#0f172a" />
                    <path d="M1,21 h7 v7 h-7 z M2,22 v5 h5 v-5 z M3,23 h3 v3 h-3 z" fill="#0f172a" />
                    {/* Data modules */}
                    <path
                      d="M10,2 h2 v2 h-2 z M14,2 h3 v1 h-3 z M18,3 h1 v3 h-1 z M10,6 h4 v2 h-4 z M16,6 h2 v2 h-2 z M2,10 h3 v2 h-3 z M7,10 h2 v4 h-2 z M11,10 h3 v3 h-3 z M16,10 h4 v2 h-4 z M22,10 h5 v2 h-5 z M1,14 h4 v2 h-4 z M10,15 h2 v3 h-2 z M14,14 h5 v3 h-5 z M21,14 h3 v2 h-3 z M26,14 h2 v4 h-2 z M3,18 h4 v1 h-4 z M11,19 h3 v2 h-3 z M16,19 h4 v2 h-4 z M22,18 h3 v3 h-3 z M10,23 h2 v4 h-2 z M14,22 h3 v2 h-3 z M19,23 h3 v4 h-3 z M24,23 h4 v3 h-4 z M14,26 h3 v2 h-3 z"
                      fill="#059669"
                    />
                  </svg>
                </div>
                <p className="text-[11px] text-slate-500">
                  Berlaku 15 menit • Nominal otomatis Rp {session.amount.toLocaleString("id-ID")}
                </p>
              </div>
            )}

            {/* Mode Simulasi: Virtual Account */}
            {session.mode === "simulation" && session.virtualAccountNumber && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2 dark:border-slate-800 dark:bg-slate-950">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Nomor Virtual Account
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-lg font-black tracking-wider text-slate-900 dark:text-white">
                    {session.virtualAccountNumber}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(session.virtualAccountNumber!)}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                  >
                    {copied ? "Tersalin ✓" : "Salin VA"}
                  </button>
                </div>
              </div>
            )}

            {/* Mode Simulasi: COD */}
            {session.mode === "simulation" && session.paymentMethod === "cod" && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <p className="font-bold">Pembayaran Tunai di Lokasi Penjemputan</p>
                <p className="mt-1 leading-relaxed">
                  Siapkan uang pas sebesar <strong>Rp {session.amount.toLocaleString("id-ID")}</strong> saat mengambil bahan pakan dari toko mitra sumber bahan.
                </p>
              </div>
            )}

            {/* Tombol Aksi */}
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSession(null)}
                disabled={isPending}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Ganti Metode
              </button>
              {session.mode === "simulation" && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleConfirmSimulation}
                  className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isPending
                    ? "Memverifikasi..."
                    : session.paymentMethod === "cod"
                    ? "Konfirmasi Metode COD"
                    : "Simulasikan Pembayaran Berhasil (LUNAS)"}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
