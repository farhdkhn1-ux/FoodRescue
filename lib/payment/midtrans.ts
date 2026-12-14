import crypto from "node:crypto";
import type { PaymentMethod } from "@/lib/types/food";

export interface MidtransEnvConfig {
  serverKey: string;
  clientKey: string;
  isProduction: boolean;
  isConfigured: boolean;
  snapApiUrl: string;
}

export function getMidtransConfig(): MidtransEnvConfig {
  const serverKey = (process.env.MIDTRANS_SERVER_KEY || "").trim();
  const clientKey = (process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || "").trim();
  const isProduction = (process.env.MIDTRANS_IS_PRODUCTION || "").trim().toLowerCase() === "true";

  const isConfigured = Boolean(serverKey && clientKey);
  const snapApiUrl = isProduction
    ? "https://app.midtrans.com/snap/v1/transactions"
    : "https://app.sandbox.midtrans.com/snap/v1/transactions";

  return {
    serverKey,
    clientKey,
    isProduction,
    isConfigured,
    snapApiUrl,
  };
}

export interface PaymentSessionResult {
  mode: "midtrans_snap" | "simulation";
  orderId: number;
  paymentReference: string;
  paymentMethod: PaymentMethod;
  amount: number;
  expiresAt: string;
  snapToken?: string;
  redirectUrl?: string;
  virtualAccountNumber?: string;
  qrisPayload?: string;
  bankLabel?: string;
}

function generateVirtualAccountNumber(method: PaymentMethod, orderId: number): string {
  const prefixMap: Record<string, string> = {
    va_bca: "70001",
    va_bni: "8808",
    va_bri: "26215",
    gopay: "70008",
  };
  const prefix = prefixMap[method] || "88001";
  const paddedOrder = String(orderId).padStart(6, "0");
  return `${prefix}0812${paddedOrder}`;
}

function getBankLabel(method: PaymentMethod): string {
  switch (method) {
    case "qris":
      return "QRIS Nasional (Semua E-Wallet & Mobile Banking)";
    case "va_bca":
      return "BCA Virtual Account";
    case "va_bni":
      return "BNI Virtual Account";
    case "va_bri":
      return "BRI Virtual Account";
    case "gopay":
      return "GoPay / QRIS Instan";
    case "midtrans_snap":
      return "Midtrans Snap (QRIS / VA / E-Wallet)";
    case "cod":
      return "Bayar di Tempat saat Penjemputan (COD)";
    default:
      return "Pembayaran Digital";
  }
}

/**
 * Membuat sesi pembayaran:
 * - Jika MIDTRANS_SERVER_KEY & NEXT_PUBLIC_MIDTRANS_CLIENT_KEY terpasang -> panggil Midtrans Snap API asli.
 * - Jika belum terpasang -> gunakan Mode Simulasi Sandbox terstruktur (QRIS/VA) agar demo tetap 100% berfungsi.
 */
export async function createPaymentSession(params: {
  orderId: number;
  amount: number;
  method: PaymentMethod;
  buyerEmail: string;
  buyerName: string;
  itemName: string;
}): Promise<PaymentSessionResult> {
  const config = getMidtransConfig();
  const safeAmount = Math.max(0, Math.round(params.amount));
  const reference = `FR-ORD-${params.orderId}-${Date.now().toString().slice(-6)}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  // Mode 1: Midtrans Snap Sandbox / Production Asli
  if (config.isConfigured && params.method !== "cod") {
    const authHeader = Buffer.from(`${config.serverKey}:`).toString("base64");

    const response = await fetch(config.snapApiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Basic ${authHeader}`,
      },
      body: JSON.stringify({
        transaction_details: {
          order_id: reference,
          gross_amount: safeAmount,
        },
        item_details: [
          {
            id: `FOOD-ORD-${params.orderId}`,
            price: safeAmount,
            quantity: 1,
            name: params.itemName.slice(0, 50),
          },
        ],
        customer_details: {
          first_name: params.buyerName.slice(0, 40) || "Peternak FoodRescue",
          email: params.buyerEmail || "peternak@foodrescue.id",
        },
      }),
    });

    if (response.ok) {
      const snapData = (await response.json()) as {
        token?: string;
        redirect_url?: string;
      };

      if (snapData.token && snapData.redirect_url) {
        return {
          mode: "midtrans_snap",
          orderId: params.orderId,
          paymentReference: reference,
          paymentMethod: "midtrans_snap",
          amount: safeAmount,
          expiresAt,
          snapToken: snapData.token,
          redirectUrl: snapData.redirect_url,
          bankLabel: getBankLabel("midtrans_snap"),
        };
      }
    }
  }

  // Mode 2: Built-in Sandbox Simulation (QRIS / Virtual Account / GoPay / COD)
  const vaNumber =
    params.method === "va_bca" ||
    params.method === "va_bni" ||
    params.method === "va_bri" ||
    params.method === "gopay"
      ? generateVirtualAccountNumber(params.method, params.orderId)
      : undefined;

  const qrisPayload =
    params.method === "qris" || params.method === "gopay"
      ? `00020101021226580014ID.FOODRESCUE.WWW0215${reference}5406${safeAmount}5802ID5911FOOD RESCUE6009INDONESIA6304`
      : undefined;

  return {
    mode: "simulation",
    orderId: params.orderId,
    paymentReference: reference,
    paymentMethod: params.method,
    amount: safeAmount,
    expiresAt,
    virtualAccountNumber: vaNumber,
    qrisPayload,
    bankLabel: getBankLabel(params.method),
  };
}

/**
 * Verifikasi tanda tangan SHA-512 resmi Midtrans Webhook Notification:
 * SHA512(order_id + status_code + gross_amount + ServerKey)
 */
export function verifyMidtransSignature(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
}): boolean {
  const { serverKey } = getMidtransConfig();
  if (!serverKey || !params.signatureKey) return false;

  const expectedHash = crypto
    .createHash("sha512")
    .update(`${params.orderId}${params.statusCode}${params.grossAmount}${serverKey}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHash, "utf8");
  const receivedBuf = Buffer.from(params.signatureKey, "utf8");

  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}
