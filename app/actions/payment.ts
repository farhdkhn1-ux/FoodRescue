"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserAndRole } from "@/lib/auth/guard";
import type { ActionResponse, PaymentMethod, PaymentStatus } from "@/lib/types/food";
import {
  createPaymentSession,
  getMidtransConfig,
  type PaymentSessionResult,
} from "@/lib/payment/midtrans";

const ALLOWED_METHODS: PaymentMethod[] = [
  "qris",
  "va_bca",
  "va_bni",
  "va_bri",
  "gopay",
  "midtrans_snap",
  "cod",
];

/**
 * Helper aman: menyimpan metadata pembayaran ke tabel orders.
 * Jika migrasi W7 belum diterapkan di database production, tidak membuat crash
 * melainkan mengembalikan `persistedToDb: false` agar UI tetap memberi tahu secara transparan.
 */
async function tryPersistOrderPayment(params: {
  orderId: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  paymentReference: string;
  paidAt?: string | null;
}): Promise<{ persistedToDb: boolean; warning?: string; fatalError?: string }> {
  const supabase = await createClient();

  // Prioritas 1: panggil RPC SECURITY DEFINER jika migrasi W7 sudah diterapkan
  const { error: rpcError } = await supabase.rpc("update_order_payment_status", {
    p_order_id: params.orderId,
    p_payment_status: params.paymentStatus,
    p_payment_method: params.paymentMethod,
    p_payment_reference: params.paymentReference,
  });

  if (!rpcError) {
    return { persistedToDb: true };
  }

  const isMissingW7Schema =
    rpcError.code === "42883" ||
    rpcError.code === "PGRST202" ||
    rpcError.code === "42703" ||
    rpcError.code === "PGRST204" ||
    (rpcError.message || "").includes("update_order_payment_status");

  if (!isMissingW7Schema) {
    return {
      persistedToDb: false,
      fatalError: rpcError.message || "Gagal memperbarui status pembayaran di database.",
    };
  }

  // Prioritas 2: fallback direct update hanya bila RPC belum ada
  const updatePayload: Record<string, string | null> = {
    payment_status: params.paymentStatus,
    payment_method: params.paymentMethod,
    payment_reference: params.paymentReference,
  };
  if (params.paidAt) {
    updatePayload.paid_at = params.paidAt;
  }

  const { error: updateError } = await supabase
    .from("orders")
    .update(updatePayload)
    .eq("id", params.orderId);

  if (!updateError) {
    return { persistedToDb: true };
  }

  return {
    persistedToDb: false,
    warning:
      "Status pembayaran tercatat di sesi aktif. Jalankan migrasi '20261207_w7_payment_gateway.sql' di Supabase untuk menyimpan kolom payment_status permanen.",
  };
}

/**
 * Server Action: Memulai sesi pembayaran untuk pesanan berbayar (Midtrans Snap / Simulasi QRIS & VA).
 */
export async function initiateOrderPaymentAction(input: {
  orderId: number;
  method: PaymentMethod;
}): Promise<ActionResponse<PaymentSessionResult & { persistedToDb: boolean; dbNotice?: string }>> {
  try {
    const auth = await getAuthenticatedUserAndRole();
    if (auth.status !== "authenticated" || !auth.user) {
      return { success: false, error: "Sesi login telah berakhir. Silakan masuk kembali." };
    }

    const orderId = Number(input.orderId);
    if (!orderId || isNaN(orderId) || orderId <= 0) {
      return { success: false, error: "ID pesanan tidak valid." };
    }

    const method: PaymentMethod = ALLOWED_METHODS.includes(input.method)
      ? input.method
      : "qris";

    const supabase = await createClient();
    let order:
      | {
          id: number;
          buyer_id: string;
          total_amount: number;
          status: string;
          payment_status?: string | null;
          order_items?: unknown;
        }
      | null = null;
    let orderError: unknown = null;

    const w7Res = await supabase
      .from("orders")
      .select("id, buyer_id, total_amount, status, payment_status, order_items(foods(name))")
      .eq("id", orderId)
      .maybeSingle();

    if (w7Res.error && (w7Res.error.code === "42703" || w7Res.error.code === "PGRST204" || (w7Res.error.message || "").includes("payment_status"))) {
      const legacyRes = await supabase
        .from("orders")
        .select("id, buyer_id, total_amount, status, order_items(foods(name))")
        .eq("id", orderId)
        .maybeSingle();
      order = legacyRes.data;
      orderError = legacyRes.error;
    } else {
      order = w7Res.data;
      orderError = w7Res.error;
    }

    if (orderError || !order) {
      return { success: false, error: "Pesanan tidak ditemukan atau tidak memiliki akses." };
    }

    if (order.buyer_id !== auth.user.id && auth.role !== "admin") {
      return {
        success: false,
        error: "Akses ditolak: Anda hanya dapat membayar pesanan milik Anda sendiri.",
      };
    }

    if (order.status === "cancelled") {
      return { success: false, error: "Pesanan yang sudah dibatalkan tidak dapat dibayar." };
    }

    if (order.payment_status === "paid" || order.payment_status === "not_required") {
      return {
        success: false,
        error: "Pesanan ini sudah lunas atau tidak memerlukan pembayaran lagi.",
      };
    }

    const amount = Number(order.total_amount || 0);
    if (amount <= 0) {
      return {
        success: false,
        error: "Pesanan ini adalah Donasi Gratis (Rp 0) dan tidak memerlukan pembayaran.",
      };
    }

    const firstItem = Array.isArray(order.order_items) ? order.order_items[0] : null;
    const rawFood = firstItem && typeof firstItem === "object" && "foods" in firstItem
      ? (firstItem.foods as { name?: string } | { name?: string }[] | null)
      : null;
    const itemName = Array.isArray(rawFood)
      ? rawFood[0]?.name || `Bahan Pakan #${orderId}`
      : rawFood?.name || `Bahan Pakan #${orderId}`;

    const buyerName =
      (auth.user.user_metadata?.name as string | undefined) ||
      auth.user.email?.split("@")[0] ||
      "Peternak FoodRescue";

    const session = await createPaymentSession({
      orderId,
      amount,
      method,
      buyerEmail: auth.user.email || "peternak@foodrescue.id",
      buyerName,
      itemName,
    });

    const persistResult = await tryPersistOrderPayment({
      orderId,
      paymentStatus: "pending",
      paymentMethod: session.paymentMethod,
      paymentReference: session.paymentReference,
    });

    if (persistResult.fatalError) {
      return { success: false, error: persistResult.fatalError };
    }

    revalidatePath("/buyer");
    revalidatePath("/seller");
    revalidatePath("/admin");

    return {
      success: true,
      message:
        session.mode === "midtrans_snap"
          ? "Sesi Midtrans Snap berhasil dibuat."
          : "Kode pembayaran berhasil dibuat.",
      data: {
        ...session,
        persistedToDb: persistResult.persistedToDb,
        dbNotice: persistResult.warning,
      },
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat memulai proses pembayaran.",
    };
  }
}

/**
 * Server Action: Menyelesaikan pembayaran pada mode Simulasi Sandbox (non-production Midtrans).
 */
export async function confirmSimulatedPaymentAction(input: {
  orderId: number;
  paymentMethod: PaymentMethod;
  paymentReference: string;
}): Promise<
  ActionResponse<{
    orderId: number;
    paymentStatus: PaymentStatus;
    paidAt: string;
    persistedToDb: boolean;
    dbNotice?: string;
  }>
> {
  try {
    const config = getMidtransConfig();
    if (config.isProduction && config.isConfigured && input.paymentMethod !== "cod") {
      return {
        success: false,
        error: "Konfirmasi simulasi dinonaktifkan pada mode Midtrans Production.",
      };
    }

    const auth = await getAuthenticatedUserAndRole();
    if (auth.status !== "authenticated" || !auth.user) {
      return { success: false, error: "Sesi login telah berakhir. Silakan masuk kembali." };
    }

    const orderId = Number(input.orderId);
    if (!orderId || isNaN(orderId)) {
      return { success: false, error: "ID pesanan tidak valid." };
    }

    const supabase = await createClient();
    let order:
      | { id: number; buyer_id: string; total_amount: number; status: string; payment_status?: string | null }
      | null = null;
    let orderError: unknown = null;

    const w7Order = await supabase
      .from("orders")
      .select("id, buyer_id, total_amount, status, payment_status")
      .eq("id", orderId)
      .maybeSingle();

    if (w7Order.error && (w7Order.error.code === "42703" || w7Order.error.code === "PGRST204" || (w7Order.error.message || "").includes("payment_status"))) {
      const legacyOrder = await supabase
        .from("orders")
        .select("id, buyer_id, total_amount, status")
        .eq("id", orderId)
        .maybeSingle();
      order = legacyOrder.data;
      orderError = legacyOrder.error;
    } else {
      order = w7Order.data;
      orderError = w7Order.error;
    }

    if (orderError || !order) {
      return { success: false, error: "Pesanan tidak ditemukan." };
    }

    if (order.buyer_id !== auth.user.id && auth.role !== "admin") {
      return { success: false, error: "Akses ditolak untuk mengonfirmasi pesanan ini." };
    }

    if (order.status === "cancelled") {
      return { success: false, error: "Pesanan sudah dibatalkan." };
    }

    if (order.payment_status === "paid" || order.payment_status === "not_required") {
      return { success: false, error: "Pesanan ini sudah lunas atau tidak memerlukan pembayaran." };
    }

    const paidAt = new Date().toISOString();
    const persistResult = await tryPersistOrderPayment({
      orderId,
      paymentStatus: input.paymentMethod === "cod" ? "pending" : "paid",
      paymentMethod: input.paymentMethod,
      paymentReference: input.paymentReference || `SIM-${orderId}`,
      paidAt: input.paymentMethod === "cod" ? null : paidAt,
    });

    if (persistResult.fatalError) {
      return { success: false, error: persistResult.fatalError };
    }

    revalidatePath("/buyer");
    revalidatePath("/seller");
    revalidatePath("/admin");

    return {
      success: true,
      message:
        input.paymentMethod === "cod"
          ? `Metode Bayar di Tempat (COD) dipilih untuk Pesanan #${orderId}.`
          : `Pembayaran Pesanan #${orderId} berhasil diverifikasi (LUNAS)!`,
      data: {
        orderId,
        paymentStatus: input.paymentMethod === "cod" ? "pending" : "paid",
        paidAt,
        persistedToDb: persistResult.persistedToDb,
        dbNotice: persistResult.warning,
      },
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Gagal memverifikasi pembayaran simulasi.",
    };
  }
}
