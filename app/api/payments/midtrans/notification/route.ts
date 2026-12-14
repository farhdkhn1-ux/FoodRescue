import { NextResponse } from "next/server";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import { verifyMidtransSignature } from "@/lib/payment/midtrans";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { PaymentStatus } from "@/lib/types/food";

interface MidtransNotificationBody {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
  payment_type?: string;
}

function mapMidtransStatus(
  transactionStatus?: string,
  fraudStatus?: string
): PaymentStatus {
  switch (transactionStatus) {
    case "capture":
      return fraudStatus === "challenge" ? "pending" : "paid";
    case "settlement":
      return "paid";
    case "pending":
      return "pending";
    case "deny":
    case "cancel":
      return "failed";
    case "expire":
      return "expired";
    default:
      return "pending";
  }
}

/**
 * Webhook Resmi Midtrans Notification: POST /api/payments/midtrans/notification
 * Memverifikasi signature SHA-512 lalu memperbarui status pembayaran pada public.orders.
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as MidtransNotificationBody;

    const orderRef = String(body.order_id || "");
    const statusCode = String(body.status_code || "");
    const grossAmount = String(body.gross_amount || "");
    const signatureKey = String(body.signature_key || "");

    if (!orderRef || !statusCode || !grossAmount || !signatureKey) {
      return NextResponse.json(
        { ok: false, error: "Payload notifikasi Midtrans tidak lengkap." },
        { status: 400 }
      );
    }

    const isValid = verifyMidtransSignature({
      orderId: orderRef,
      statusCode,
      grossAmount,
      signatureKey,
    });

    if (!isValid) {
      return NextResponse.json(
        { ok: false, error: "Signature SHA-512 Midtrans tidak valid." },
        { status: 403 }
      );
    }

    const mappedStatus = mapMidtransStatus(body.transaction_status, body.fraud_status);

    // Ekstrak numeric order_id dari pola referensi FR-ORD-<id>-<suffix>
    const match = orderRef.match(/^FR-ORD-(\d+)-/);
    const numericOrderId = match ? Number(match[1]) : null;

    if (!numericOrderId) {
      return NextResponse.json(
        { ok: false, error: "Format order_id Midtrans tidak dikenali." },
        { status: 400 }
      );
    }

    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    if (!serviceRoleKey) {
      return NextResponse.json(
        { ok: false, error: "Konfigurasi server persistence (SUPABASE_SERVICE_ROLE_KEY) belum tersedia." },
        { status: 503 }
      );
    }

    const { supabaseUrl } = getSupabaseEnv();
    const adminClient = createSupabaseAdminClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: existingOrder, error: fetchErr } = await adminClient
      .from("orders")
      .select("id, total_amount, status, payment_status, payment_reference")
      .eq("id", numericOrderId)
      .maybeSingle();

    if (fetchErr || !existingOrder) {
      return NextResponse.json(
        { ok: false, error: "Pesanan tidak ditemukan di database." },
        { status: 404 }
      );
    }

    const expectedAmount = Number(existingOrder.total_amount || 0);
    const incomingAmount = Number(grossAmount);
    if (!Number.isFinite(incomingAmount) || Math.abs(incomingAmount - expectedAmount) > 1) {
      return NextResponse.json(
        { ok: false, error: "Nominal pembayaran Midtrans tidak cocok dengan total pesanan." },
        { status: 422 }
      );
    }

    // Cegah downgrade pesanan yang sudah final (lunas/dibatalkan) atau sesi lama yang sudah kedaluwarsa
    if (
      existingOrder.status === "cancelled" ||
      existingOrder.payment_status === "paid" ||
      existingOrder.payment_status === "not_required"
    ) {
      return NextResponse.json({
        ok: true,
        ignored: true,
        reason: "order_already_final",
        orderId: numericOrderId,
        paymentStatus: existingOrder.payment_status,
      });
    }

    if (
      existingOrder.payment_reference &&
      existingOrder.payment_reference !== orderRef &&
      (mappedStatus === "expired" || mappedStatus === "failed")
    ) {
      return NextResponse.json({
        ok: true,
        ignored: true,
        reason: "stale_payment_reference",
        orderId: numericOrderId,
        paymentReference: orderRef,
      });
    }

    const updatePayload: Record<string, string | null> = {
      payment_status: mappedStatus,
      payment_method: body.payment_type || "midtrans_snap",
      payment_reference: orderRef,
      updated_at: new Date().toISOString(),
    };
    if (mappedStatus === "paid") {
      updatePayload.paid_at = new Date().toISOString();
    }

    const { error: dbErr } = await adminClient
      .from("orders")
      .update(updatePayload)
      .eq("id", numericOrderId);

    if (dbErr) {
      return NextResponse.json(
        { ok: false, error: "Gagal menyimpan status pembayaran ke database." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      orderId: numericOrderId,
      paymentReference: orderRef,
      paymentStatus: mappedStatus,
      paymentType: body.payment_type || "midtrans_snap",
      persistedToDb: true,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Gagal memproses webhook notifikasi Midtrans." },
      { status: 400 }
    );
  }
}
