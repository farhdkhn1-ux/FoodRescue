/* eslint-disable @next/next/no-img-element */
"use client";

import { useState, useTransition, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { UserRole } from "@/lib/auth/roles";
import type { AdminUser, AdminFood, AdminOrder, AdminStats } from "./types";
import {
  updateUserRoleAction,
  updateFoodStatusAdminAction,
  deleteFoodListingAdminAction,
  updateOrderStatusAdminAction,
} from "./actions";
import { formatShortDateWIB } from "@/lib/utils/format";

interface AdminDashboardClientProps {
  currentAdminEmail: string;
  currentAdminId: string;
  initialUsers: AdminUser[];
  initialFoods: AdminFood[];
  initialOrders: AdminOrder[];
  stats: AdminStats;
}

type TabType = "overview" | "users" | "foods" | "orders";

export default function AdminDashboardClient({
  currentAdminEmail,
  currentAdminId,
  initialUsers,
  initialFoods,
  initialOrders,
  stats: initialStats,
}: AdminDashboardClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [isPending, startTransition] = useTransition();

  // State data lokal
  const [users, setUsers] = useState<AdminUser[]>(initialUsers);
  const [foods, setFoods] = useState<AdminFood[]>(initialFoods);
  const [orders, setOrders] = useState<AdminOrder[]>(initialOrders);
  const [stats, setStats] = useState<AdminStats>(initialStats);

  // Feedback Alert
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // --- FILTERS UNTUK USERS ---
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<string>("all");

  // --- FILTERS UNTUK FOODS ---
  const [foodSearch, setFoodSearch] = useState("");
  const [foodCategoryFilter, setFoodCategoryFilter] = useState<string>("all");
  const [foodConditionFilter, setFoodConditionFilter] = useState<string>("all");
  const [foodStatusFilter, setFoodStatusFilter] = useState<string>("all");
  const [foodTypeFilter, setFoodTypeFilter] = useState<string>("all");

  // --- FILTERS UNTUK ORDERS ---
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("all");

  // --- MODAL STATES ---
  const [selectedUserDetail, setSelectedUserDetail] = useState<AdminUser | null>(null);
  const [userToEditRole, setUserToEditRole] = useState<AdminUser | null>(null);
  const [newSelectedRole, setNewSelectedRole] = useState<UserRole>("buyer");

  const [selectedFoodDetail, setSelectedFoodDetail] = useState<AdminFood | null>(null);
  const [foodToDelete, setFoodToDelete] = useState<AdminFood | null>(null);

  const [selectedOrderDetail, setSelectedOrderDetail] = useState<AdminOrder | null>(null);
  const [orderToUpdateStatus, setOrderToUpdateStatus] = useState<AdminOrder | null>(null);
  const [newOrderStatus, setNewOrderStatus] = useState<"confirmed" | "completed" | "cancelled">("confirmed");
  const [cancellationReason, setCancellationReason] = useState("");

  // ============================================================================
  // FILTERING LOGIC
  // ============================================================================

  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const matchRole = userRoleFilter === "all" || u.role === userRoleFilter;
      const q = userSearch.toLowerCase().trim();
      const matchSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (u.store_name && u.store_name.toLowerCase().includes(q)) ||
        (u.address && u.address.toLowerCase().includes(q));
      return matchRole && matchSearch;
    });
  }, [users, userSearch, userRoleFilter]);

  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    foods.forEach((f) => {
      if (f.category_name) set.add(f.category_name);
    });
    return Array.from(set);
  }, [foods]);

  const filteredFoods = useMemo(() => {
    return foods.filter((f) => {
      const matchCat = foodCategoryFilter === "all" || f.category_name === foodCategoryFilter;
      const matchCond = foodConditionFilter === "all" || f.condition === foodConditionFilter;
      const matchStatus = foodStatusFilter === "all" || f.status === foodStatusFilter;
      const matchType = foodTypeFilter === "all" || f.type === foodTypeFilter;
      const q = foodSearch.toLowerCase().trim();
      const matchSearch =
        !q ||
        f.name.toLowerCase().includes(q) ||
        f.seller_store.toLowerCase().includes(q) ||
        f.seller_name.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q);
      return matchCat && matchCond && matchStatus && matchType && matchSearch;
    });
  }, [foods, foodSearch, foodCategoryFilter, foodConditionFilter, foodStatusFilter, foodTypeFilter]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchStatus = orderStatusFilter === "all" || o.status === orderStatusFilter;
      const q = orderSearch.toLowerCase().trim();
      const matchSearch =
        !q ||
        String(o.id).includes(q) ||
        (o.buyer_name && o.buyer_name.toLowerCase().includes(q)) ||
        (o.buyer_email && o.buyer_email.toLowerCase().includes(q)) ||
        (o.shipping_address && o.shipping_address.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });
  }, [orders, orderSearch, orderStatusFilter]);

  // ============================================================================
  // AKTIVITAS SISTEM REAL DARI DATABASE
  // ============================================================================

  const recentActivities = useMemo(() => {
    type ActivityItem = {
      id: string;
      title: string;
      desc: string;
      timestamp: string;
      badge: string;
      color: "emerald" | "sky" | "purple" | "amber";
    };

    const list: ActivityItem[] = [];

    // Aktivitas dari pesanan aktual
    orders.forEach((o) => {
      let badgeLabel = "Pesanan";
      let colorType: "emerald" | "sky" | "purple" | "amber" = "sky";
      if (o.status === "completed") {
        badgeLabel = "Pesanan Selesai";
        colorType = "emerald";
      } else if (o.status === "cancelled") {
        badgeLabel = "Pesanan Dibatalkan";
        colorType = "amber";
      } else if (o.status === "confirmed") {
        badgeLabel = "Dikonfirmasi";
        colorType = "sky";
      }

      list.push({
        id: `ord-${o.id}`,
        title: `Pesanan #${o.id} • ${badgeLabel}`,
        desc: `${o.buyer_name || "Peternak"} mengajukan pakan ${
          o.total_amount === 0 ? "Donasi (Gratis)" : `Rp ${o.total_amount.toLocaleString("id-ID")}`
        } (${o.order_items.length} jenis pakan)`,
        timestamp: o.created_at,
        badge: badgeLabel,
        color: colorType,
      });
    });

    // Aktivitas dari listing bahan pakan aktual
    foods.forEach((f) => {
      list.push({
        id: `food-${f.id}`,
        title: `Listing Pakan: ${f.name}`,
        desc: `Dipublikasikan oleh ${f.seller_store} • Stok: ${f.quantity} ${f.unit} • Kondisi: ${f.condition}`,
        timestamp: f.created_at,
        badge: "Bahan Pakan",
        color: "emerald",
      });
    });

    // Aktivitas dari registrasi pengguna
    users.forEach((u) => {
      if (u.created_at) {
        list.push({
          id: `usr-${u.id}`,
          title: `Pengguna Terdaftar: ${u.name}`,
          desc: `Peran: ${
            u.role === "seller"
              ? "Sumber Bahan (Seller)"
              : u.role === "buyer"
              ? "Peternak (Buyer)"
              : u.role === "courier"
              ? "Kurir"
              : "Administrator"
          } • ${u.email || "-"}`,
          timestamp: u.created_at,
          badge: "Pengguna Baru",
          color: "purple",
        });
      }
    });

    // Urutkan kronologis terbaru (descending)
    return list
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 10);
  }, [orders, foods, users]);

  // ============================================================================
  // HANDLERS
  // ============================================================================

  function handleSaveUserRole() {
    if (!userToEditRole) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await updateUserRoleAction({
        userId: userToEditRole.id,
        newRole: newSelectedRole,
      });

      if (res.success) {
        setUsers((prev) =>
          prev.map((u) => (u.id === userToEditRole.id ? { ...u, role: newSelectedRole } : u))
        );
        // Refresh breakdown stats
        setStats((prev) => {
          const oldRole = userToEditRole.role;
          const next = { ...prev };
          if (oldRole === "seller") next.sellersCount = Math.max(0, next.sellersCount - 1);
          if (oldRole === "buyer") next.buyersCount = Math.max(0, next.buyersCount - 1);
          if (oldRole === "courier") next.couriersCount = Math.max(0, next.couriersCount - 1);
          if (oldRole === "admin") next.adminsCount = Math.max(0, next.adminsCount - 1);

          if (newSelectedRole === "seller") next.sellersCount++;
          if (newSelectedRole === "buyer") next.buyersCount++;
          if (newSelectedRole === "courier") next.couriersCount++;
          if (newSelectedRole === "admin") next.adminsCount++;
          return next;
        });

        setFeedback({
          type: "success",
          message: `Role pengguna '${userToEditRole.name}' berhasil diperbarui menjadi '${newSelectedRole}'.`,
        });
        setUserToEditRole(null);
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Gagal memperbarui role pengguna.",
        });
      }
    });
  }

  function handleToggleFoodStatus(food: AdminFood) {
    const nextStatus = food.status === "available" ? "sold_out" : "available";
    setFeedback(null);

    startTransition(async () => {
      const res = await updateFoodStatusAdminAction({
        foodId: food.id,
        newStatus: nextStatus,
      });

      if (res.success) {
        setFoods((prev) =>
          prev.map((f) => (f.id === food.id ? { ...f, status: nextStatus } : f))
        );
        setStats((prev) => ({
          ...prev,
          availableFoods:
            nextStatus === "available"
              ? prev.availableFoods + 1
              : Math.max(0, prev.availableFoods - 1),
          soldOutFoods:
            nextStatus === "sold_out"
              ? prev.soldOutFoods + 1
              : Math.max(0, prev.soldOutFoods - 1),
        }));
        setFeedback({
          type: "success",
          message: `Status bahan pakan '${food.name}' diubah menjadi '${
            nextStatus === "available" ? "Tersedia" : "Habis"
          }'.`,
        });
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Gagal mengubah status pakan.",
        });
      }
    });
  }

  function handleConfirmDeleteFood() {
    if (!foodToDelete) return;
    setFeedback(null);

    startTransition(async () => {
      const res = await deleteFoodListingAdminAction({
        foodId: foodToDelete.id,
      });

      if (res.success) {
        setFoods((prev) => prev.filter((f) => f.id !== foodToDelete.id));
        setStats((prev) => ({
          ...prev,
          totalFoods: Math.max(0, prev.totalFoods - 1),
          availableFoods:
            foodToDelete.status === "available"
              ? Math.max(0, prev.availableFoods - 1)
              : prev.availableFoods,
          soldOutFoods:
            foodToDelete.status === "sold_out"
              ? Math.max(0, prev.soldOutFoods - 1)
              : prev.soldOutFoods,
          donationFoods:
            foodToDelete.type === "donation"
              ? Math.max(0, prev.donationFoods - 1)
              : prev.donationFoods,
          saleFoods:
            foodToDelete.type === "sale"
              ? Math.max(0, prev.saleFoods - 1)
              : prev.saleFoods,
        }));
        setFeedback({
          type: "success",
          message: `Listing bahan pakan '${foodToDelete.name}' berhasil dihapus.`,
        });
        setFoodToDelete(null);
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Gagal menghapus listing pakan.",
        });
      }
    });
  }

  function handleSaveOrderStatus() {
    if (!orderToUpdateStatus) return;
    setFeedback(null);

    startTransition(async () => {
      const oldStatus = orderToUpdateStatus.status;
      const res = await updateOrderStatusAdminAction({
        orderId: orderToUpdateStatus.id,
        newStatus: newOrderStatus,
        cancellationReason: newOrderStatus === "cancelled" ? cancellationReason : undefined,
      });

      if (res.success) {
        setOrders((prev) =>
          prev.map((o) => (o.id === orderToUpdateStatus.id ? { ...o, status: newOrderStatus } : o))
        );
        setStats((prev) => ({
          ...prev,
          pendingOrders:
            prev.pendingOrders -
            (oldStatus === "pending" ? 1 : 0),
          confirmedOrders:
            prev.confirmedOrders -
            (oldStatus === "confirmed" ? 1 : 0) +
            (newOrderStatus === "confirmed" ? 1 : 0),
          completedOrders:
            prev.completedOrders +
            (newOrderStatus === "completed" ? 1 : 0),
          cancelledOrders:
            prev.cancelledOrders +
            (newOrderStatus === "cancelled" ? 1 : 0),
          totalTransactionsAmount:
            newOrderStatus === "cancelled" && oldStatus !== "cancelled"
              ? Math.max(0, prev.totalTransactionsAmount - orderToUpdateStatus.total_amount)
              : prev.totalTransactionsAmount,
        }));
        setFeedback({
          type: "success",
          message: res.message || `Status pesanan #${orderToUpdateStatus.id} berhasil diperbarui.`,
        });
        setOrderToUpdateStatus(null);
        setCancellationReason("");
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          message: res.error || "Gagal mengubah status pesanan.",
        });
      }
    });
  }

  // ============================================================================
  // BADGE HELPERS
  // ============================================================================

  function getRoleBadge(role: UserRole) {
    switch (role) {
      case "admin":
        return (
          <span className="inline-flex items-center rounded-md border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
            Administrator
          </span>
        );
      case "seller":
        return (
          <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            Sumber Bahan (Seller)
          </span>
        );
      case "buyer":
        return (
          <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
            Peternak (Buyer)
          </span>
        );
      case "courier":
        return (
          <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            Kurir Pakan
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-700">
            {role}
          </span>
        );
    }
  }

  function getConditionBadge(condition: string) {
    switch (condition) {
      case "layak":
      case "segar":
        return (
          <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300">
            Segar / Layak Pakan
          </span>
        );
      case "fermentasi":
        return (
          <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300">
            Bahan Fermentasi
          </span>
        );
      case "kering":
        return (
          <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/60 dark:text-sky-300">
            Bahan Kering
          </span>
        );
      case "basah":
        return (
          <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/60 dark:text-blue-300">
            Bahan Basah / Bubur
          </span>
        );
      case "afkir":
        return (
          <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
            Afkir / Olahan
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
            {condition}
          </span>
        );
    }
  }

  function getOrderStatusBadge(status: string) {
    switch (status) {
      case "pending":
        return (
          <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/60 dark:text-amber-300">
            Menunggu Konfirmasi
          </span>
        );
      case "confirmed":
        return (
          <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:border-sky-900/60 dark:bg-sky-950/60 dark:text-sky-300">
            Dikonfirmasi / Diproses
          </span>
        );
      case "completed":
        return (
          <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300">
            Selesai Diambil
          </span>
        );
      case "cancelled":
        return (
          <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
            Dibatalkan
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700">
            {status}
          </span>
        );
    }
  }

  // ============================================================================
  // RENDER: SIDEBAR DASHBOARD ADMIN & MAIN CONTENT
  // ============================================================================

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* ===================================================================== */}
      {/* SIDEBAR ADMIN (DESKTOP & TABLET LANDSCAPE) */}
      {/* ===================================================================== */}
      <aside className="w-full lg:w-64 bg-white dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 shrink-0 flex flex-col justify-between">
        <div>
          {/* Brand Header */}
          <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white font-extrabold text-sm shadow-xs">
                FR
              </div>
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Food Rescue
                </h2>
                <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                  Food Waste to Animal Feed
                </p>
              </div>
            </div>
            <div className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Admin</span>
            </div>
          </div>

          {/* Navigation Items */}
          <nav className="p-3 grid grid-cols-2 lg:grid-cols-1 gap-1">
            <button
              onClick={() => setActiveTab("overview")}
              className={`flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all ${
                activeTab === "overview"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span>📊</span>
                <span>Ringkasan</span>
              </div>
            </button>

            <button
              onClick={() => setActiveTab("users")}
              className={`flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all ${
                activeTab === "users"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span>👥</span>
                <span>Pengguna</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  activeTab === "users"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                {users.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("foods")}
              className={`flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all ${
                activeTab === "foods"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span>🌾</span>
                <span>Bahan Pakan</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  activeTab === "foods"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                {foods.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab("orders")}
              className={`flex items-center justify-between px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all ${
                activeTab === "orders"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span>📦</span>
                <span>Pesanan</span>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] ${
                  activeTab === "orders"
                    ? "bg-white/20 text-white"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400"
                }`}
              >
                {orders.length}
              </span>
            </button>
          </nav>
        </div>

        {/* Sidebar Footer with Link Shortcuts & Admin Identity */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
          <div className="flex lg:flex-col gap-1">
            <Link
              href="/"
              className="flex-1 flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors"
            >
              <span>🌐</span>
              <span>Katalog Publik</span>
            </Link>
            <Link
              href="/seller"
              className="flex-1 flex items-center gap-2 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-xl transition-colors"
            >
              <span>🏪</span>
              <span>Mode Penjual</span>
            </Link>
          </div>

          <div className="hidden lg:block pt-3 mt-2 border-t border-slate-100 dark:border-slate-800 px-3 py-1.5">
            <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
              {currentAdminEmail}
            </p>
            <p className="text-[10px] text-purple-600 dark:text-purple-400 font-semibold flex items-center gap-1 mt-0.5">
              <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />
              Role: Administrator
            </p>
          </div>
        </div>
      </aside>

      {/* ===================================================================== */}
      {/* MAIN CONTENT AREA */}
      {/* ===================================================================== */}
      <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
        {/* TOP HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-0.5 text-xs font-bold text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/60 dark:text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                Console Administrator
              </span>
              <span className="text-xs text-slate-400">•</span>
              <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                {currentAdminEmail}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {activeTab === "overview" && "Ringkasan Platform Food Rescue"}
              {activeTab === "users" && "Manajemen Pengguna & Otorisasi"}
              {activeTab === "foods" && "Manajemen Listing Bahan Pakan"}
              {activeTab === "orders" && "Manajemen Pesanan & Distribusi"}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Pusat kendali, moderasi peran pengguna, verifikasi bahan pakan ternak, dan pelacakan transaksi.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Lihat Katalog
            </Link>
            <Link
              href="/seller"
              className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700"
            >
              Area Seller
            </Link>
          </div>
        </div>

        {/* FEEDBACK NOTIFICATION */}
        {feedback && (
          <div
            className={`mt-4 rounded-xl p-4 text-xs font-medium border flex items-center justify-between gap-3 ${
              feedback.type === "success"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900"
                : "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900"
            }`}
          >
            <span>{feedback.message}</span>
            <button
              onClick={() => setFeedback(null)}
              className="font-bold underline hover:opacity-80"
            >
              Tutup
            </button>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 1: OVERVIEW & STATISTIK REAL */}
        {/* ==================================================================== */}
        {activeTab === "overview" && (
          <div className="mt-6 space-y-6">
            {/* 4 Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Card 1: Pengguna */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Total Pengguna
                  </span>
                  <div className="h-8 w-8 rounded-xl bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 flex items-center justify-center font-bold text-sm">
                    👥
                  </div>
                </div>
                <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white">
                  {stats.totalUsers}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span className="text-emerald-600 font-semibold">{stats.sellersCount} Seller</span>
                  <span>•</span>
                  <span className="text-sky-600 font-semibold">{stats.buyersCount} Peternak</span>
                  <span>•</span>
                  <span>{stats.adminsCount} Admin</span>
                </div>
              </div>

              {/* Card 2: Bahan Pakan */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Listing Bahan Pakan
                  </span>
                  <div className="h-8 w-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-sm">
                    🌾
                  </div>
                </div>
                <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white">
                  {stats.totalFoods}
                </p>
                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="text-emerald-600 font-semibold">
                    {stats.availableFoods} Tersedia
                  </span>
                  <span>•</span>
                  <span className="text-slate-400">{stats.soldOutFoods} Habis</span>
                </div>
              </div>

              {/* Card 3: Pesanan */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Total Pesanan
                  </span>
                  <div className="h-8 w-8 rounded-xl bg-sky-100 dark:bg-sky-950/80 text-sky-700 dark:text-sky-300 flex items-center justify-center font-bold text-sm">
                    📦
                  </div>
                </div>
                <p className="mt-2 text-3xl font-extrabold text-slate-900 dark:text-white">
                  {stats.totalOrders}
                </p>
                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
                  <span className="text-emerald-600 font-semibold">
                    {stats.completedOrders} Selesai
                  </span>
                  <span>•</span>
                  <span className="text-amber-600 font-semibold">
                    {stats.pendingOrders} Pending
                  </span>
                </div>
              </div>

              {/* Card 4: Volume Pakan Diselamatkan */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Pakan Diselamatkan
                  </span>
                  <div className="h-8 w-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 flex items-center justify-center font-bold text-sm">
                    ♻️
                  </div>
                </div>
                <p className="mt-2 text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
                  {stats.totalRescuedKg.toLocaleString("id-ID")}{" "}
                  <span className="text-base font-bold">kg</span>
                </p>
                <p className="mt-2 text-[11px] text-slate-500">
                  Bahan organik teralihkan menjadi pakan ternak
                </p>
              </div>
            </div>

            {/* Quick Metrics Bar: Transaksi & Komposisi */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Distribusi Peran Pengguna */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Distribusi Peran Pengguna
                </h2>
                <div className="mt-4 space-y-3">
                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span className="text-slate-600 dark:text-slate-400">Peternak (Buyer)</span>
                      <span className="font-bold text-sky-600">{stats.buyersCount}</span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2">
                      <div
                        className="bg-sky-500 h-2 rounded-full transition-all"
                        style={{
                          width: `${stats.totalUsers ? (stats.buyersCount / stats.totalUsers) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span className="text-slate-600 dark:text-slate-400">Sumber Bahan (Seller)</span>
                      <span className="font-bold text-emerald-600">{stats.sellersCount}</span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2">
                      <div
                        className="bg-emerald-500 h-2 rounded-full transition-all"
                        style={{
                          width: `${stats.totalUsers ? (stats.sellersCount / stats.totalUsers) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span className="text-slate-600 dark:text-slate-400">Kurir Pengantaran</span>
                      <span className="font-bold text-amber-600">{stats.couriersCount}</span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2">
                      <div
                        className="bg-amber-500 h-2 rounded-full transition-all"
                        style={{
                          width: `${stats.totalUsers ? (stats.couriersCount / stats.totalUsers) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs font-medium mb-1">
                      <span className="text-slate-600 dark:text-slate-400">Administrator</span>
                      <span className="font-bold text-purple-600">{stats.adminsCount}</span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2">
                      <div
                        className="bg-purple-500 h-2 rounded-full transition-all"
                        style={{
                          width: `${stats.totalUsers ? (stats.adminsCount / stats.totalUsers) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => setActiveTab("users")}
                    className="w-full text-center text-xs font-bold text-emerald-600 hover:text-emerald-700 py-1"
                  >
                    Kelola Pengguna &rarr;
                  </button>
                </div>
              </div>

              {/* Riwayat Aktivitas Sistem Terkini (Real Time Events) */}
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-2">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                      Riwayat Aktivitas Sistem Terkini
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      Kronologi transaksi, publikasi bahan pakan, dan pengguna dari database
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-slate-400">
                    {recentActivities.length} Terakhir
                  </span>
                </div>

                {recentActivities.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    Belum ada riwayat aktivitas yang tercatat.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {recentActivities.map((act) => (
                      <div key={act.id} className="py-2.5 flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-0.5 inline-block h-2 w-2 rounded-full shrink-0 ${
                              act.color === "emerald"
                                ? "bg-emerald-500"
                                : act.color === "sky"
                                ? "bg-sky-500"
                                : act.color === "purple"
                                ? "bg-purple-500"
                                : "bg-amber-500"
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {act.title}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {act.desc}
                            </p>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className="text-[10px] text-slate-400 block whitespace-nowrap">
                            {formatShortDateWIB(act.timestamp)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 2: MANAJEMEN PENGGUNA */}
        {/* ==================================================================== */}
        {activeTab === "users" && (
          <div className="mt-6 space-y-4">
            {/* Filter & Search Bar */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Cari nama, email, toko, atau alamat pengguna..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="all">Semua Peran ({users.length})</option>
                  <option value="seller">Seller / Sumber Bahan</option>
                  <option value="buyer">Peternak (Buyer)</option>
                  <option value="courier">Kurir</option>
                  <option value="admin">Administrator</option>
                </select>
              </div>
            </div>

            {/* Tabel Pengguna */}
            <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider dark:border-slate-800 dark:bg-slate-950/60">
                      <th className="py-3.5 px-4">Pengguna</th>
                      <th className="py-3.5 px-4">Peran (Role)</th>
                      <th className="py-3.5 px-4">Toko / Usaha</th>
                      <th className="py-3.5 px-4">Alamat & Kontak</th>
                      <th className="py-3.5 px-4">Terdaftar</th>
                      <th className="py-3.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Tidak ditemukan pengguna yang sesuai dengan kriteria filter.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr
                          key={u.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {u.name}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-xs">
                              {u.email || "-"}
                            </div>
                            <div className="text-[10px] text-emerald-600 font-mono">
                              ID: {u.id.slice(0, 8)}...
                            </div>
                          </td>
                          <td className="py-3.5 px-4">{getRoleBadge(u.role)}</td>
                          <td className="py-3.5 px-4">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {u.store_name || "-"}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 max-w-xs">
                            <p className="truncate text-slate-600 dark:text-slate-300">
                              {u.address || "-"}
                            </p>
                            {u.phone && (
                              <p className="text-[10px] text-slate-400">Telp: {u.phone}</p>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-slate-500 whitespace-nowrap">
                            {formatShortDateWIB(u.created_at)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button
                              onClick={() => setSelectedUserDetail(u)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                            >
                              Detail
                            </button>
                            <button
                              onClick={() => {
                                setUserToEditRole(u);
                                setNewSelectedRole(u.role);
                              }}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Ubah Role
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 3: MANAJEMEN BAHAN PAKAN */}
        {/* ==================================================================== */}
        {activeTab === "foods" && (
          <div className="mt-6 space-y-4">
            {/* Filter Bar */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={foodSearch}
                  onChange={(e) => setFoodSearch(e.target.value)}
                  placeholder="Cari nama bahan pakan, nama penjual, atau toko..."
                  className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <select
                  value={foodCategoryFilter}
                  onChange={(e) => setFoodCategoryFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none"
                >
                  <option value="all">Semua Kategori</option>
                  {categoriesList.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>

                <select
                  value={foodConditionFilter}
                  onChange={(e) => setFoodConditionFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none"
                >
                  <option value="all">Semua Kondisi Fisik</option>
                  <option value="layak">Layak Pakan</option>
                  <option value="segar">Segar (Baru Panen / Produksi)</option>
                  <option value="fermentasi">Bahan Fermentasi</option>
                  <option value="kering">Bahan Kering</option>
                  <option value="basah">Bahan Basah / Bubur</option>
                  <option value="afkir">Afkir / Olahan</option>
                </select>

                <select
                  value={foodStatusFilter}
                  onChange={(e) => setFoodStatusFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none"
                >
                  <option value="all">Semua Status</option>
                  <option value="available">Tersedia</option>
                  <option value="sold_out">Habis</option>
                </select>

                <select
                  value={foodTypeFilter}
                  onChange={(e) => setFoodTypeFilter(e.target.value)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none"
                >
                  <option value="all">Semua Tipe</option>
                  <option value="sale">Dijual</option>
                  <option value="donation">Donasi Gratis</option>
                </select>
              </div>
            </div>

            {/* Tabel Bahan Pakan */}
            <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider dark:border-slate-800 dark:bg-slate-950/60">
                      <th className="py-3.5 px-4">Bahan Pakan</th>
                      <th className="py-3.5 px-4">Kategori</th>
                      <th className="py-3.5 px-4">Penjual / Toko</th>
                      <th className="py-3.5 px-4">Harga & Stok</th>
                      <th className="py-3.5 px-4">Kondisi</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4 text-right">Aksi Admin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredFoods.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          Tidak ditemukan bahan pakan yang sesuai filter.
                        </td>
                      </tr>
                    ) : (
                      filteredFoods.map((f) => (
                        <tr
                          key={f.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-3">
                              <div className="h-10 w-10 relative rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 shrink-0">
                                {f.image_url ? (
                                  <img
                                    src={f.image_url}
                                    alt={f.name}
                                    className="h-full w-full object-cover rounded-xl"
                                    onError={(e) => {
                                      (e.target as HTMLElement).style.display = "none";
                                    }}
                                  />
                                ) : (
                                  <div className="h-full w-full flex items-center justify-center text-sm font-bold text-slate-400">
                                    🌾
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 dark:text-white truncate max-w-xs">
                                  {f.name}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  ID: #{f.id} • {f.pickup_method.toUpperCase()}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-slate-700 dark:text-slate-300 font-medium">
                            {f.category_name}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900 dark:text-white truncate max-w-xs">
                              {f.seller_store}
                            </div>
                            <div className="text-[10px] text-slate-400">{f.seller_name}</div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {f.type === "donation"
                                ? "GRATIS"
                                : `Rp ${f.price.toLocaleString("id-ID")}`}
                            </div>
                            <div className="text-[10px] text-slate-400">
                              Stok: {f.quantity} {f.unit}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {getConditionBadge(f.condition)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <button
                              onClick={() => handleToggleFoodStatus(f)}
                              disabled={isPending}
                              title="Klik untuk mengubah status ketersediaan"
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-all ${
                                f.status === "available"
                                  ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300"
                                  : "bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  f.status === "available" ? "bg-emerald-600" : "bg-slate-400"
                                }`}
                              />
                              {f.status === "available" ? "Tersedia" : "Habis"}
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button
                              onClick={() => setSelectedFoodDetail(f)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                            >
                              Detail
                            </button>
                            <button
                              onClick={() => setFoodToDelete(f)}
                              className="rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 px-2.5 py-1 text-[11px] font-semibold transition-colors"
                            >
                              Hapus
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* TAB 4: MANAJEMEN PESANAN & DISTRIBUSI */}
        {/* ==================================================================== */}
        {activeTab === "orders" && (
          <div className="mt-6 space-y-4">
            {/* Filter Bar */}
            <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Cari ID pesanan, nama pembeli, atau alamat..."
                className="flex-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-emerald-500"
              />

              <select
                value={orderStatusFilter}
                onChange={(e) => setOrderStatusFilter(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 outline-none"
              >
                <option value="all">Semua Status Pesanan</option>
                <option value="pending">Menunggu Konfirmasi</option>
                <option value="confirmed">Dikonfirmasi / Diproses</option>
                <option value="completed">Selesai</option>
                <option value="cancelled">Dibatalkan</option>
              </select>
            </div>

            {/* Tabel Pesanan */}
            <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-slate-500 uppercase tracking-wider dark:border-slate-800 dark:bg-slate-950/60">
                      <th className="py-3.5 px-4">Pesanan</th>
                      <th className="py-3.5 px-4">Peternak (Buyer)</th>
                      <th className="py-3.5 px-4">Total Biaya</th>
                      <th className="py-3.5 px-4">Alamat Distribusi</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Waktu</th>
                      <th className="py-3.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          Belum ada transaksi / pesanan yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((o) => (
                        <tr
                          key={o.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3.5 px-4 font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            #{o.id}
                            <div className="text-[10px] font-normal text-slate-400">
                              {o.order_items.length} item pakan
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900 dark:text-white">
                              {o.buyer_name || `Buyer #${o.buyer_id.slice(0, 8)}`}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate max-w-xs">
                              {o.buyer_email || o.buyer_id}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                            {o.total_amount === 0
                              ? "GRATIS"
                              : `Rp ${o.total_amount.toLocaleString("id-ID")}`}
                          </td>
                          <td className="py-3.5 px-4 max-w-xs">
                            <p className="truncate text-slate-700 dark:text-slate-300">
                              {o.shipping_address || "Ambil di lokasi seller (Pickup)"}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            {getOrderStatusBadge(o.status)}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap text-slate-500">
                            {formatShortDateWIB(o.created_at)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button
                              onClick={() => setSelectedOrderDetail(o)}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                            >
                              Rincian
                            </button>
                            {o.status !== "completed" && o.status !== "cancelled" && (
                              <button
                                onClick={() => {
                                  setOrderToUpdateStatus(o);
                                  setNewOrderStatus(
                                    o.status === "pending" ? "confirmed" : "completed"
                                  );
                                }}
                                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                Ubah Status
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* MODAL: DETAIL PENGGUNA */}
        {/* ==================================================================== */}
        {selectedUserDetail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Rincian Profil Pengguna
                </h3>
                <button
                  onClick={() => setSelectedUserDetail(null)}
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <span className="text-slate-400 block font-semibold">User ID</span>
                  <p className="font-mono text-slate-800 dark:text-slate-200">
                    {selectedUserDetail.id}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-400 block font-semibold">Nama Lengkap</span>
                    <p className="font-bold text-slate-900 dark:text-white">
                      {selectedUserDetail.name}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-semibold">Peran Sistem</span>
                    <div className="mt-1">{getRoleBadge(selectedUserDetail.role)}</div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-400 block font-semibold">Email</span>
                    <p className="text-slate-800 dark:text-slate-200">
                      {selectedUserDetail.email || "-"}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-semibold">Nomor Telepon</span>
                    <p className="text-slate-800 dark:text-slate-200">
                      {selectedUserDetail.phone || "-"}
                    </p>
                  </div>
                </div>

                {selectedUserDetail.role === "seller" && (
                  <div>
                    <span className="text-slate-400 block font-semibold">Nama Toko / Unit Usaha</span>
                    <p className="font-bold text-emerald-700 dark:text-emerald-400">
                      {selectedUserDetail.store_name || "Belum diatur"}
                    </p>
                  </div>
                )}

                <div>
                  <span className="text-slate-400 block font-semibold">Alamat Lengkap</span>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed">
                    {selectedUserDetail.address || "Belum melengkapi alamat"}
                  </p>
                </div>

                {selectedUserDetail.latitude != null && selectedUserDetail.longitude != null && (
                  <div>
                    <span className="text-slate-400 block font-semibold">Titik Koordinat GPS</span>
                    <p className="font-mono text-slate-700 dark:text-slate-300">
                      Lat: {selectedUserDetail.latitude}, Lng: {selectedUserDetail.longitude}
                    </p>
                  </div>
                )}

                <div>
                  <span className="text-slate-400 block font-semibold">Waktu Pendaftaran Akun</span>
                  <p className="text-slate-700 dark:text-slate-300">
                    {formatShortDateWIB(selectedUserDetail.created_at)}
                  </p>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  onClick={() => setSelectedUserDetail(null)}
                  className="rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* MODAL: UBAH ROLE PENGGUNA */}
        {/* ==================================================================== */}
        {userToEditRole && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Ubah Role Pengguna
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Pembaruan peran untuk pengguna: <strong>{userToEditRole.name}</strong> (
                {userToEditRole.email || userToEditRole.id})
              </p>

              {userToEditRole.id === currentAdminId && (
                <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 border border-amber-200">
                  ⚠️ Perhatian: Anda sedang mengelola akun Anda sendiri. Role tidak boleh diubah dari Administrator untuk mencegah kehilangan akses.
                </div>
              )}

              <div className="mt-4 space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  Pilih Peran Baru:
                </label>
                <div className="space-y-2">
                  {(["buyer", "seller", "courier", "admin"] as UserRole[]).map((r) => (
                    <label
                      key={r}
                      className={`flex items-center justify-between p-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                        newSelectedRole === r
                          ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 font-bold"
                          : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="role_radio"
                          checked={newSelectedRole === r}
                          onChange={() => setNewSelectedRole(r)}
                          className="text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="capitalize">
                          {r === "buyer"
                            ? "Peternak (Buyer)"
                            : r === "seller"
                            ? "Sumber Bahan (Seller)"
                            : r === "courier"
                            ? "Kurir"
                            : "Administrator"}
                        </span>
                      </div>
                      {getRoleBadge(r)}
                    </label>
                  ))}
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setUserToEditRole(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={
                    isPending || (userToEditRole.id === currentAdminId && newSelectedRole !== "admin")
                  }
                  onClick={handleSaveUserRole}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isPending ? "Menyimpan..." : "Simpan Peran"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* MODAL: DETAIL BAHAN PAKAN */}
        {/* ==================================================================== */}
        {selectedFoodDetail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Rincian Listing Bahan Pakan #{selectedFoodDetail.id}
                </h3>
                <button
                  onClick={() => setSelectedFoodDetail(null)}
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 space-y-4 text-xs">
                {selectedFoodDetail.image_url && (
                  <div className="h-44 w-full relative rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                    <img
                      src={selectedFoodDetail.image_url}
                      alt={selectedFoodDetail.name}
                      className="h-full w-full object-cover rounded-2xl"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = "none";
                      }}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-400 block font-semibold">Nama Bahan Pakan</span>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                      {selectedFoodDetail.name}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-semibold">Kategori</span>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      {selectedFoodDetail.category_name}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-400 block font-semibold">Sumber Bahan / Seller</span>
                    <p className="font-bold text-emerald-700 dark:text-emerald-400">
                      {selectedFoodDetail.seller_store}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-semibold">Harga & Tipe</span>
                    <p className="font-extrabold text-slate-900 dark:text-white">
                      {selectedFoodDetail.type === "donation"
                        ? "GRATIS (Donasi)"
                        : `Rp ${selectedFoodDetail.price.toLocaleString("id-ID")} / ${
                            selectedFoodDetail.unit
                          }`}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-slate-400 block font-semibold">Stok Tersedia</span>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      {selectedFoodDetail.quantity} {selectedFoodDetail.unit}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-semibold">Kondisi Fisik</span>
                    <div className="mt-1">{getConditionBadge(selectedFoodDetail.condition)}</div>
                  </div>
                </div>

                <div>
                  <span className="text-slate-400 block font-semibold">Rekomendasi Hewan Ternak</span>
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {selectedFoodDetail.target_livestock || "Semua Ternak"}
                  </p>
                </div>

                <div>
                  <span className="text-slate-400 block font-semibold">Petunjuk Penyimpanan</span>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                    {selectedFoodDetail.storage_instructions || "Tidak ada instruksi khusus."}
                  </p>
                </div>

                <div>
                  <span className="text-slate-400 block font-semibold">Deskripsi Bahan</span>
                  <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {selectedFoodDetail.description || "Tidak ada deskripsi."}
                  </p>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2">
                <Link
                  href={`/food/${selectedFoodDetail.id}`}
                  target="_blank"
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50"
                >
                  Buka Halaman Detail ↗
                </Link>
                <button
                  onClick={() => setSelectedFoodDetail(null)}
                  className="rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* MODAL: KONFIRMASI HAPUS BAHAN PAKAN */}
        {/* ==================================================================== */}
        {foodToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-rose-600 dark:text-rose-400">
                Konfirmasi Hapus Bahan Pakan
              </h3>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Apakah Anda yakin ingin menghapus listing bahan pakan{" "}
                <strong>&quot;{foodToDelete.name}&quot;</strong> dari sumber{" "}
                <strong>{foodToDelete.seller_store}</strong>? Tindakan ini tidak dapat dibatalkan.
              </p>

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFoodToDelete(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleConfirmDeleteFood}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {isPending ? "Menghapus..." : "Ya, Hapus Listing"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* MODAL: DETAIL PESANAN & DISTRIBUSI */}
        {/* ==================================================================== */}
        {selectedOrderDetail && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Rincian Transaksi Pesanan #{selectedOrderDetail.id}
                </h3>
                <button
                  onClick={() => setSelectedOrderDetail(null)}
                  className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 space-y-4 text-xs">
                <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-950 p-3 rounded-2xl border border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">
                      Status Pesanan
                    </span>
                    <div className="mt-1">{getOrderStatusBadge(selectedOrderDetail.status)}</div>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block uppercase font-bold">
                      Total Pembayaran
                    </span>
                    <p className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                      {selectedOrderDetail.total_amount === 0
                        ? "GRATIS"
                        : `Rp ${selectedOrderDetail.total_amount.toLocaleString("id-ID")}`}
                    </p>
                  </div>
                </div>

                <div>
                  <span className="text-slate-400 block font-semibold">Peternak (Buyer)</span>
                  <p className="font-bold text-slate-900 dark:text-white">
                    {selectedOrderDetail.buyer_name ||
                      `Buyer #${selectedOrderDetail.buyer_id.slice(0, 8)}`}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {selectedOrderDetail.buyer_email || selectedOrderDetail.buyer_id}
                  </p>
                </div>

                <div>
                  <span className="text-slate-400 block font-semibold">
                    Alamat Pengiriman / Catatan Penjemputan
                  </span>
                  <p className="text-slate-800 dark:text-slate-200 leading-relaxed bg-slate-50 dark:bg-slate-950 p-2.5 rounded-xl border border-slate-200 dark:border-slate-800">
                    {selectedOrderDetail.shipping_address || "Penjemputan langsung di lokasi seller."}
                  </p>
                </div>

                <div>
                  <span className="text-slate-400 block font-semibold mb-2">Item Bahan Pakan:</span>
                  <div className="space-y-2">
                    {selectedOrderDetail.order_items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900"
                      >
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            {item.food_name || `Bahan Pakan #${item.food_id}`}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            Jumlah: {item.quantity} • Rp {item.price.toLocaleString("id-ID")}
                          </p>
                        </div>
                        <p className="font-bold text-slate-800 dark:text-slate-200">
                          {item.subtotal === 0
                            ? "GRATIS"
                            : `Rp ${item.subtotal.toLocaleString("id-ID")}`}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                <button
                  onClick={() => setSelectedOrderDetail(null)}
                  className="rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================================================================== */}
        {/* MODAL: UBAH STATUS PESANAN */}
        {/* ==================================================================== */}
        {orderToUpdateStatus && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
            <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Kelola Status Pesanan #{orderToUpdateStatus.id}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Ubah status pesanan peternak untuk kelancaran alur distribusi bahan pakan.
              </p>

              <div className="mt-4 space-y-3">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  Status Baru:
                </label>
                <div className="space-y-2">
                  {[
                    ...(orderToUpdateStatus.status === "pending"
                      ? [{ val: "confirmed", label: "Dikonfirmasi (Diproses Sumber Bahan)" }]
                      : []),
                    ...(orderToUpdateStatus.status === "confirmed"
                      ? [{ val: "completed", label: "Selesai (Bahan Telah Diterima Peternak)" }]
                      : []),
                    { val: "cancelled", label: "Dibatalkan (Pulihkan Stok Pakan)" },
                  ].map((s) => (
                    <label
                      key={s.val}
                      className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                        newOrderStatus === s.val
                          ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 font-bold"
                          : "border-slate-200 dark:border-slate-800"
                      }`}
                    >
                      <input
                        type="radio"
                        name="order_status_radio"
                        checked={newOrderStatus === s.val}
                        onChange={() =>
                          setNewOrderStatus(s.val as "confirmed" | "completed" | "cancelled")
                        }
                        className="text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>{s.label}</span>
                    </label>
                  ))}
                </div>

                {newOrderStatus === "cancelled" && (
                  <div className="mt-3">
                    <label className="text-xs font-bold text-rose-700 block mb-1">
                      Alasan Pembatalan:
                    </label>
                    <textarea
                      rows={2}
                      value={cancellationReason}
                      onChange={(e) => setCancellationReason(e.target.value)}
                      placeholder="Contoh: Bahan pakan rusak atau tidak dapat diambil..."
                      className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs text-slate-900 dark:text-white outline-none resize-none"
                    />
                  </div>
                )}
              </div>

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOrderToUpdateStatus(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSaveOrderStatus}
                  className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isPending ? "Memproses..." : "Perbarui Status"}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
