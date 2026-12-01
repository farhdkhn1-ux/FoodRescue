import { requireRole } from "@/lib/auth/guard";
import { createClient } from "@/lib/supabase/server";
import AdminDashboardClient from "./AdminDashboardClient";
import type { AdminUser, AdminFood, AdminOrder, AdminOrderItem, AdminStats } from "./types";
import { isValidRole, type UserRole } from "@/lib/auth/roles";
import type { FoodCondition, FoodStatus, FoodType, FoodUnit } from "@/lib/types/food";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Dashboard Administrator — Food Rescue",
  description:
    "Pusat kendali, moderasi pengguna, monitoring bahan pakan, dan transaksi platform Food Rescue (Food Waste to Animal Feed).",
};

/**
 * Halaman Dashboard Administrator Food Rescue (Server Component)
 *
 * Proteksi Ketat Sisi Server:
 * - Memanggil `requireRole(["admin"], "/admin")`.
 * - Pengguna belum login -> diarahkan ke `/login?redirect=/admin`.
 * - Pengguna non-admin (seller, buyer, courier) -> diarahkan ke `/unauthorized`.
 *
 * Data diambil langsung dan otoritatif dari database Supabase:
 * - `foods` (daftar seluruh listing bahan pakan)
 * - `seller_public_profiles` (profil toko sumber bahan pakan)
 * - `orders` & `order_items` (seluruh transaksi permintaan peternak)
 * - `users` (manajemen profil dan otorisasi peran)
 */
export default async function AdminPage() {
  // 1. Otorisasi ketat sisi server
  const auth = await requireRole(["admin"], "/admin");

  // 2. Inisialisasi Supabase Server Client
  const supabase = await createClient();

  // 3. Ambil seluruh data esensial platform secara paralel dari database Supabase
  const [
    foodsRes,
    sellerProfilesRes,
    ordersRes,
    usersRes,
  ] = await Promise.all([
    supabase
      .from("foods")
      .select("*, categories(name)")
      .order("created_at", { ascending: false }),
    supabase
      .from("seller_public_profiles")
      .select("id, store_name, address, latitude, longitude, phone, is_phone_public, is_location_complete"),
    supabase
      .from("orders")
      .select("*, order_items(*)")
      .order("created_at", { ascending: false }),
    supabase
      .from("users")
      .select("id, name, email, role, phone, store_name, address, latitude, longitude, created_at")
      .order("created_at", { ascending: false }),
  ]);

  if (foodsRes.error) {
    console.error("Gagal memuat foods admin:", foodsRes.error);
  }
  if (ordersRes.error) {
    console.error("Gagal memuat orders admin:", ordersRes.error);
  }
  if (usersRes.error) {
    console.error("Catatan query users admin:", usersRes.error);
  }

  // 4. Olah data Pengguna (Users) dengan strategi fail-safe zero-trust
  const userMap = new Map<string, AdminUser>();

  // A. Tambahkan akun admin yang sedang login
  userMap.set(auth.user.id, {
    id: auth.user.id,
    name:
      auth.user.user_metadata?.name ||
      (auth.user.email ? auth.user.email.split("@")[0] : "Administrator Utama"),
    email: auth.user.email || null,
    role: "admin",
    phone: (auth.user.user_metadata?.phone as string | undefined) || null,
    store_name: null,
    address: null,
    latitude: null,
    longitude: null,
    created_at: auth.user.created_at || null,
  });

  // B. Tambahkan baris pengguna dari tabel public.users jika dikembalikan query
  if (usersRes.data) {
    for (const u of usersRes.data) {
      userMap.set(u.id, {
        id: u.id,
        name: u.name || (u.email ? u.email.split("@")[0] : `User #${u.id.slice(0, 8)}`),
        email: u.email || null,
        role: isValidRole(u.role) ? (u.role as UserRole) : "buyer",
        phone: u.phone || null,
        store_name: u.store_name || null,
        address: u.address || null,
        latitude: u.latitude !== null && u.latitude !== undefined ? Number(u.latitude) : null,
        longitude: u.longitude !== null && u.longitude !== undefined ? Number(u.longitude) : null,
        created_at: u.created_at || null,
      });
    }
  }

  // C. Gabungkan penjual dari seller_public_profiles View untuk memastikan profil toko lengkap
  const sellerMap = new Map<string, { store_name: string | null; address: string | null; phone: string | null; latitude: number | null; longitude: number | null }>();
  if (sellerProfilesRes.data) {
    for (const sp of sellerProfilesRes.data) {
      sellerMap.set(sp.id, {
        store_name: sp.store_name || null,
        address: sp.address || null,
        phone: sp.phone || null,
        latitude: sp.latitude !== null && sp.latitude !== undefined ? Number(sp.latitude) : null,
        longitude: sp.longitude !== null && sp.longitude !== undefined ? Number(sp.longitude) : null,
      });

      const existing = userMap.get(sp.id);
      if (existing) {
        if (!existing.store_name && sp.store_name) existing.store_name = sp.store_name;
        if (!existing.address && sp.address) existing.address = sp.address;
        if (!existing.phone && sp.phone) existing.phone = sp.phone;
        if (existing.latitude === null && sp.latitude !== null) existing.latitude = Number(sp.latitude);
        if (existing.longitude === null && sp.longitude !== null) existing.longitude = Number(sp.longitude);
      } else {
        userMap.set(sp.id, {
          id: sp.id,
          name: sp.store_name || `Sumber Bahan #${sp.id.slice(0, 8)}`,
          email: null,
          role: "seller",
          phone: sp.phone || null,
          store_name: sp.store_name || null,
          address: sp.address || null,
          latitude: sp.latitude !== null && sp.latitude !== undefined ? Number(sp.latitude) : null,
          longitude: sp.longitude !== null && sp.longitude !== undefined ? Number(sp.longitude) : null,
          created_at: null,
        });
      }
    }
  }

  // D. Pastikan buyer dari orders terdaftar di userMap
  if (ordersRes.data) {
    for (const ord of ordersRes.data) {
      if (ord.buyer_id && !userMap.has(ord.buyer_id)) {
        userMap.set(ord.buyer_id, {
          id: ord.buyer_id,
          name: `Peternak #${ord.buyer_id.slice(0, 8)}`,
          email: null,
          role: "buyer",
          phone: null,
          store_name: null,
          address: ord.shipping_address || null,
          latitude: null,
          longitude: null,
          created_at: ord.created_at || null,
        });
      }
    }
  }

  const finalUsers: AdminUser[] = Array.from(userMap.values());

  // 5. Olah data Bahan Pakan (Foods)
  const foodMap = new Map<number, { name: string }>();
  const rawFoods = foodsRes.data || [];
  const finalFoods: AdminFood[] = rawFoods.map((f) => {
    foodMap.set(f.id, { name: f.name || "Bahan Pakan" });

    const sellerSp = sellerMap.get(f.seller_id);
    const sellerUser = userMap.get(f.seller_id);
    const storeName =
      sellerSp?.store_name ||
      sellerUser?.store_name ||
      (f.seller_id ? `Sumber Bahan #${f.seller_id.slice(0, 8)}` : "Sumber Bahan");
    const sellerName = sellerUser?.name || storeName;

    // Normalisasi join categories (bisa object atau array tergantung PostgREST metadata)
    let categoryName = "Bahan Pakan";
    if (f.categories) {
      if (Array.isArray(f.categories) && f.categories.length > 0) {
        categoryName = f.categories[0]?.name || categoryName;
      } else if (typeof f.categories === "object" && "name" in f.categories) {
        categoryName = (f.categories as { name: string }).name || categoryName;
      }
    }

    return {
      id: f.id,
      seller_id: f.seller_id || "",
      category_id: f.category_id,
      name: f.name || "Bahan Pakan",
      description: f.description || "",
      image_url: f.image_url || null,
      quantity: Number(f.quantity || 0),
      unit: (f.unit as FoodUnit) || "kg",
      price: Number(f.price || 0),
      type: (f.type as FoodType) || "sale",
      condition: (f.condition as FoodCondition) || "layak",
      target_livestock: f.target_livestock || null,
      storage_instructions: f.storage_instructions || null,
      collected_at: f.collected_at || null,
      available_from: f.available_from || null,
      available_until: f.available_until || null,
      pickup_method: (f.pickup_method as "pickup" | "delivery" | "both") || "pickup",
      status: (f.status as FoodStatus) || "available",
      created_at: f.created_at || new Date().toISOString(),
      category_name: categoryName,
      seller_name: sellerName,
      seller_store: storeName,
    };
  });

  // 6. Olah data Pesanan & Distribusi (Orders)
  const rawOrders = ordersRes.data || [];
  const finalOrders: AdminOrder[] = rawOrders.map((ord) => {
    const buyer = userMap.get(ord.buyer_id);
    const items: AdminOrderItem[] = (ord.order_items || []).map((it: {
      id: number;
      order_id: number;
      food_id: number;
      seller_id: string;
      quantity: number;
      price: number;
      subtotal: number;
    }) => ({
      id: it.id,
      order_id: it.order_id,
      food_id: it.food_id,
      seller_id: it.seller_id || "",
      quantity: Number(it.quantity || 0),
      price: Number(it.price || 0),
      subtotal: Number(it.subtotal || 0),
      food_name: foodMap.get(it.food_id)?.name || undefined,
    }));

    return {
      id: ord.id,
      buyer_id: ord.buyer_id,
      buyer_name: buyer?.name || `Peternak #${ord.buyer_id?.slice(0, 8)}`,
      buyer_email: buyer?.email || undefined,
      total_amount: Number(ord.total_amount || 0),
      shipping_address: ord.shipping_address || null,
      status: ord.status || "pending",
      created_at: ord.created_at || new Date().toISOString(),
      updated_at: ord.updated_at || undefined,
      order_items: items,
    };
  });

  // 7. Hitung Agregasi Statistik Dashboard (AdminStats)
  const totalRescuedFromOrders = finalOrders
    .filter((o) => o.status === "completed" || o.status === "confirmed")
    .reduce((acc, o) => acc + o.order_items.reduce((sum, item) => sum + item.quantity, 0), 0);
  const totalListingKg = finalFoods.reduce((acc, f) => acc + f.quantity, 0);

  const stats: AdminStats = {
    totalUsers: finalUsers.length,
    sellersCount: finalUsers.filter((u) => u.role === "seller").length,
    buyersCount: finalUsers.filter((u) => u.role === "buyer").length,
    couriersCount: finalUsers.filter((u) => u.role === "courier").length,
    adminsCount: finalUsers.filter((u) => u.role === "admin").length,
    totalFoods: finalFoods.length,
    availableFoods: finalFoods.filter((f) => f.status === "available").length,
    soldOutFoods: finalFoods.filter((f) => f.status === "sold_out").length,
    donationFoods: finalFoods.filter((f) => f.type === "donation").length,
    saleFoods: finalFoods.filter((f) => f.type === "sale").length,
    totalOrders: finalOrders.length,
    pendingOrders: finalOrders.filter((o) => o.status === "pending").length,
    confirmedOrders: finalOrders.filter((o) => o.status === "confirmed").length,
    completedOrders: finalOrders.filter((o) => o.status === "completed").length,
    cancelledOrders: finalOrders.filter((o) => o.status === "cancelled").length,
    totalTransactionsAmount: finalOrders
      .filter((o) => o.status !== "cancelled")
      .reduce((acc, o) => acc + o.total_amount, 0),
    totalRescuedKg: totalRescuedFromOrders > 0 ? totalRescuedFromOrders : totalListingKg,
  };

  return (
    <AdminDashboardClient
      currentAdminEmail={auth.user.email || "admin@foodrescue.id"}
      currentAdminId={auth.user.id}
      initialUsers={finalUsers}
      initialFoods={finalFoods}
      initialOrders={finalOrders}
      stats={stats}
    />
  );
}
