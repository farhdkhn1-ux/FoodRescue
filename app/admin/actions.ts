"use server";

import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserAndRole } from "@/lib/auth/guard";
import { isValidRole, type UserRole } from "@/lib/auth/roles";
import { revalidatePath } from "next/cache";

export interface AdminActionResponse<T = unknown> {
  success: boolean;
  message?: string;
  error?: string;
  data?: T;
}

async function verifyAdminAccess(): Promise<
  { ok: true; userId: string } | { ok: false; error: string }
> {
  const auth = await getAuthenticatedUserAndRole();
  if (auth.status !== "authenticated" || !auth.user) {
    return { ok: false, error: "Sesi tidak valid atau telah berakhir. Silakan login kembali." };
  }
  if (auth.role !== "admin") {
    return { ok: false, error: "Akses ditolak: Hanya administrator yang berwenang melakukan tindakan ini." };
  }
  return { ok: true, userId: auth.user.id };
}

/**
 * Server Action: Mengubah role pengguna oleh Administrator.
 * Terproteksi ketat sisi server hanya untuk role 'admin'.
 * Mencegah admin mendegradasi akunnya sendiri secara tidak sengaja.
 */
export async function updateUserRoleAction(params: {
  userId: string;
  newRole: UserRole;
}): Promise<AdminActionResponse> {
  try {
    const adminCheck = await verifyAdminAccess();
    if (!adminCheck.ok) {
      return { success: false, error: adminCheck.error };
    }

    const { userId, newRole } = params;

    if (!userId || !userId.trim()) {
      return { success: false, error: "ID pengguna tidak valid." };
    }

    if (!isValidRole(newRole)) {
      return { success: false, error: `Role '${newRole}' tidak sah.` };
    }

    // Safeguard: Cegah admin mencabut hak admin miliknya sendiri
    if (userId === adminCheck.userId && newRole !== "admin") {
      return {
        success: false,
        error: "Anda tidak dapat mengubah atau mencabut role akun administrator Anda sendiri.",
      };
    }

    const supabase = await createClient();

    // Prioritas 1: Gunakan RPC SECURITY DEFINER `admin_update_user_role` (migrasi W7)
    const { error: rpcError } = await supabase.rpc("admin_update_user_role", {
      p_target_user_id: userId,
      p_new_role: newRole,
    });

    if (rpcError) {
      // Fallback jika RPC W7 belum diterapkan di Supabase Production
      const isMissingRpc =
        rpcError.code === "PGRST202" ||
        rpcError.message.includes("Could not find the function");

      if (!isMissingRpc) {
        return {
          success: false,
          error: `Gagal memperbarui role pengguna: ${rpcError.message}`,
        };
      }

      const { error } = await supabase
        .from("users")
        .update({ role: newRole, updated_at: new Date().toISOString() })
        .eq("id", userId);

      if (error) {
        if (error.code === "42501") {
          return {
            success: false,
            error:
              "Perubahan role memerlukan fungsi RPC 'admin_update_user_role'. Jalankan migrasi '20261207_w7_payment_gateway.sql' di Supabase SQL Editor.",
          };
        }
        return {
          success: false,
          error: `Gagal memperbarui role pengguna: ${error.message}`,
        };
      }
    }

    revalidatePath("/admin");
    revalidatePath("/seller");
    revalidatePath("/buyer");
    revalidatePath("/courier");

    return {
      success: true,
      message: `Role pengguna berhasil diubah menjadi '${newRole}'.`,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Terjadi kesalahan sistem saat memperbarui role.",
    };
  }
}

/**
 * Server Action: Mengubah status ketersediaan bahan pakan oleh Administrator.
 */
export async function updateFoodStatusAdminAction(params: {
  foodId: number;
  newStatus: "available" | "sold_out";
}): Promise<AdminActionResponse> {
  try {
    const adminCheck = await verifyAdminAccess();
    if (!adminCheck.ok) {
      return { success: false, error: adminCheck.error };
    }

    const { foodId, newStatus } = params;

    if (!foodId || isNaN(foodId)) {
      return { success: false, error: "ID bahan pakan tidak valid." };
    }

    if (newStatus !== "available" && newStatus !== "sold_out") {
      return { success: false, error: "Status bahan pakan tidak sah." };
    }

    const supabase = await createClient();

    const { error } = await supabase
      .from("foods")
      .update({ status: newStatus })
      .eq("id", foodId);

    if (error) {
      return {
        success: false,
        error: `Gagal memperbarui status pakan: ${error.message}`,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/");
    revalidatePath(`/food/${foodId}`);

    return {
      success: true,
      message: `Status bahan pakan berhasil diubah menjadi '${newStatus === "available" ? "Tersedia" : "Habis"}'.`,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Terjadi kesalahan sistem saat memperbarui status pakan.",
    };
  }
}

/**
 * Server Action: Menghapus listing bahan pakan oleh Administrator.
 * (Misalnya listing terindikasi melanggar ketentuan atau kedaluwarsa busuk).
 */
export async function deleteFoodListingAdminAction(params: {
  foodId: number;
}): Promise<AdminActionResponse> {
  try {
    const adminCheck = await verifyAdminAccess();
    if (!adminCheck.ok) {
      return { success: false, error: adminCheck.error };
    }

    const { foodId } = params;

    if (!foodId || isNaN(foodId)) {
      return { success: false, error: "ID bahan pakan tidak valid." };
    }

    const supabase = await createClient();

    const { error } = await supabase
      .from("foods")
      .delete()
      .eq("id", foodId);

    if (error) {
      return {
        success: false,
        error: `Gagal menghapus listing bahan pakan: ${error.message}`,
      };
    }

    revalidatePath("/admin");
    revalidatePath("/");

    return {
      success: true,
      message: "Listing bahan pakan berhasil dihapus oleh administrator.",
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Terjadi kesalahan sistem saat menghapus listing.",
    };
  }
}

/**
 * Server Action: Mengubah status pesanan atau membatalkan pesanan secara atomik oleh Administrator.
 */
export async function updateOrderStatusAdminAction(params: {
  orderId: number;
  newStatus: "confirmed" | "completed" | "cancelled";
  cancellationReason?: string;
}): Promise<AdminActionResponse> {
  try {
    const adminCheck = await verifyAdminAccess();
    if (!adminCheck.ok) {
      return { success: false, error: adminCheck.error };
    }

    const { orderId, newStatus, cancellationReason } = params;

    if (!orderId || isNaN(orderId)) {
      return { success: false, error: "ID pesanan tidak valid." };
    }

    const supabase = await createClient();

    if (newStatus === "cancelled") {
      const reason = (cancellationReason || "Dibatalkan oleh Administrator").trim();
      const { data: cancelResult, error: cancelError } = await supabase.rpc(
        "cancel_order_atomic",
        {
          p_order_id: orderId,
          p_reason: reason,
          p_restock: true,
        }
      );

      if (cancelError) {
        return { success: false, error: `Gagal membatalkan pesanan: ${cancelError.message}` };
      }

      if (cancelResult && cancelResult.success === false) {
        return { success: false, error: cancelResult.error || "Gagal membatalkan pesanan." };
      }

      revalidatePath("/admin");
      revalidatePath("/buyer");
      revalidatePath("/seller");
      revalidatePath("/courier");
      return { success: true, message: "Pesanan berhasil dibatalkan dan stok telah dipulihkan." };
    }

    // Transisi confirmed / completed via RPC update_order_status
    const { data: updateResult, error: updateError } = await supabase.rpc(
      "update_order_status",
      {
        p_order_id: orderId,
        p_target_status: newStatus,
      }
    );

    if (updateError) {
      return { success: false, error: `Gagal memperbarui status: ${updateError.message}` };
    }

    if (updateResult && updateResult.success === false) {
      return { success: false, error: updateResult.error || "Gagal mengubah status pesanan." };
    }

    revalidatePath("/admin");
    revalidatePath("/buyer");
    revalidatePath("/seller");
    revalidatePath("/courier");
    return {
      success: true,
      message: `Status pesanan #${orderId} berhasil diubah menjadi '${newStatus}'.`,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Terjadi kesalahan sistem saat memperbarui pesanan.",
    };
  }
}

