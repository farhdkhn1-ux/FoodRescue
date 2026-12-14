"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { FoodItem, Category, SellerPublicProfile } from "@/lib/types/food";
import { formatShortDateWIB } from "@/lib/utils/format";
import { calculateDistance, formatDistance } from "@/lib/utils/distance";

type SortOption = "newest" | "nearest" | "expiring_soon" | "price_asc" | "price_desc";

export default function Home() {
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<number>(0);

  // Filter & Search states
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedMethod, setSelectedMethod] = useState<string>("all");
  const [selectedCondition, setSelectedCondition] = useState<string>("all");
  const [selectedLivestock, setSelectedLivestock] = useState<string>("all");
  const [onlyAvailable, setOnlyAvailable] = useState<boolean>(true);
  const [sortBy, setSortBy] = useState<SortOption>("newest");
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingUser, setLocatingUser] = useState(false);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const attachSellerProfiles = (
    rawFoods: FoodItem[],
    profiles: SellerPublicProfile[] | null
  ): FoodItem[] => {
    const profileMap = new Map<string, SellerPublicProfile>();
    (profiles || []).forEach((p) => {
      profileMap.set(p.id, {
        id: p.id,
        store_name: p.store_name || `Sumber Bahan #${p.id.slice(0, 8)}`,
        address: p.address || null,
        latitude: p.latitude !== null && p.latitude !== undefined ? Number(p.latitude) : null,
        longitude: p.longitude !== null && p.longitude !== undefined ? Number(p.longitude) : null,
        phone: p.phone || null,
        is_phone_public: Boolean(p.is_phone_public),
        is_location_complete: Boolean(p.is_location_complete),
      });
    });

    return rawFoods.map((f) => ({
      ...f,
      seller_profile: profileMap.get(f.seller_id) || null,
    }));
  };

  function handleDetectUserLocation() {
    setLocationNotice(null);
    if (!navigator.geolocation) {
      setLocationNotice("Browser Anda tidak mendukung deteksi lokasi GPS.");
      return;
    }
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setUserCoords(coords);
        setSortBy("nearest");
        setLocatingUser(false);
        setLocationNotice("Lokasi Anda aktif — katalog menampilkan jarak ke tiap toko.");
      },
      () => {
        setLocatingUser(false);
        setLocationNotice("Izin lokasi ditolak. Aktifkan izin lokasi browser untuk mengurutkan toko terdekat.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const now = Date.now();

      const [foodsRes, categoriesRes, sellersRes] = await Promise.all([
        supabase
          .from("foods")
          .select("*, categories(name)")
          .order("created_at", { ascending: false }),
        supabase.from("categories").select("id, name").order("id"),
        supabase
          .from("seller_public_profiles")
          .select("id, store_name, address, latitude, longitude, phone, is_phone_public, is_location_complete"),
      ]);

      if (foodsRes.error) {
        setError(foodsRes.error.message);
        return;
      }

      setCurrentTime(now);
      setFoods(
        attachSellerProfiles(
          (foodsRes.data as unknown as FoodItem[]) || [],
          (sellersRes.data as unknown as SellerPublicProfile[]) || []
        )
      );
      setCategories((categoriesRes.data as unknown as Category[]) || []);
    } catch {
      setError("Gagal memuat data katalog bahan pakan. Silakan coba beberapa saat lagi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function initialFetch() {
      const now = Date.now();
      try {
        const supabase = createClient();
        const [foodsRes, categoriesRes, sellersRes] = await Promise.all([
          supabase
            .from("foods")
            .select("*, categories(name)")
            .order("created_at", { ascending: false }),
          supabase.from("categories").select("id, name").order("id"),
          supabase
            .from("seller_public_profiles")
            .select("id, store_name, address, latitude, longitude, phone, is_phone_public, is_location_complete"),
        ]);

        if (!isMounted) return;

        if (foodsRes.error) {
          setError(foodsRes.error.message);
          return;
        }

        setCurrentTime(now);
        setFoods(
          attachSellerProfiles(
            (foodsRes.data as unknown as FoodItem[]) || [],
            (sellersRes.data as unknown as SellerPublicProfile[]) || []
          )
        );
        setCategories((categoriesRes.data as unknown as Category[]) || []);
      } catch {
        if (isMounted) {
          setError("Gagal memuat data katalog bahan pakan. Silakan coba beberapa saat lagi.");
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    initialFetch();

    return () => {
      isMounted = false;
    };
  }, []);

  // Helper pemeriksa kedaluwarsa waktu pengambilan
  function isFoodExpired(availableUntil?: string | null): boolean {
    if (!availableUntil || currentTime === 0) return false;
    const expiry = new Date(availableUntil).getTime();
    return !isNaN(expiry) && expiry < currentTime;
  }

  // Helper pemeriksa apakah sisa waktu kurang dari 3 jam (Segera Berakhir)
  function isExpiringSoon(availableUntil?: string | null): boolean {
    if (!availableUntil || currentTime === 0) return false;
    const expiry = new Date(availableUntil).getTime();
    if (isNaN(expiry)) return false;
    const diffHours = (expiry - currentTime) / (1000 * 60 * 60);
    return diffHours > 0 && diffHours <= 3;
  }

  // Format tanggal & jam ramah Indonesia (WIB)
  function formatDateTime(dateStr?: string | null): string {
    return formatShortDateWIB(dateStr);
  }

  // Filter & Urutkan Makanan
  const filteredFoods = useMemo(() => {
    return foods
      .filter((food) => {
        // 1. Pencarian teks (Nama makanan, deskripsi, nama toko, atau alamat/lokasi toko)
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchesName = food.name.toLowerCase().includes(q);
          const matchesDesc = (food.description || "").toLowerCase().includes(q);
          const matchesStore = (food.seller_profile?.store_name || "").toLowerCase().includes(q);
          const matchesLocation = (food.seller_profile?.address || "").toLowerCase().includes(q);
          if (!matchesName && !matchesDesc && !matchesStore && !matchesLocation) return false;
        }

        // 2. Filter Kategori
        if (selectedCategory !== "all") {
          if (String(food.category_id) !== selectedCategory) return false;
        }

        // 3. Filter Jenis Penawaran (Beli vs Donasi)
        if (selectedType !== "all") {
          if (food.type !== selectedType) return false;
        }

        // 4. Filter Metode Pengambilan
        if (selectedMethod !== "all") {
          if (food.pickup_method !== "both" && food.pickup_method !== selectedMethod) {
            return false;
          }
        }

        // 5. Filter Kondisi Bahan Pakan
        if (selectedCondition !== "all") {
          if (food.condition !== selectedCondition) return false;
        }

        // 6. Filter Target Ternak (sertakan bahan universal "Semua Ternak")
        if (selectedLivestock !== "all") {
          const livestockText = (food.target_livestock || "").toLowerCase();
          if (
            !livestockText.includes("semua") &&
            !livestockText.includes(selectedLivestock.toLowerCase())
          ) {
            return false;
          }
        }

        // 7. Filter Hanya Tersedia, Sudah Buka & Belum Kedaluwarsa
        if (onlyAvailable) {
          const expired = isFoodExpired(food.available_until);
          const notYetOpen =
            currentTime > 0 && food.available_from
              ? new Date(food.available_from).getTime() > currentTime
              : false;
          const hasStock = food.quantity > 0;
          const isAvailStatus = food.status === "available";
          if (expired || notYetOpen || !hasStock || !isAvailStatus) return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "nearest" && userCoords) {
          const distA =
            a.seller_profile?.latitude != null && a.seller_profile?.longitude != null
              ? calculateDistance(
                  userCoords.lat,
                  userCoords.lng,
                  a.seller_profile.latitude,
                  a.seller_profile.longitude
                ) ?? Infinity
              : Infinity;
          const distB =
            b.seller_profile?.latitude != null && b.seller_profile?.longitude != null
              ? calculateDistance(
                  userCoords.lat,
                  userCoords.lng,
                  b.seller_profile.latitude,
                  b.seller_profile.longitude
                ) ?? Infinity
              : Infinity;
          return distA - distB;
        }
        if (sortBy === "price_asc") {
          return Number(a.price) - Number(b.price);
        }
        if (sortBy === "price_desc") {
          return Number(b.price) - Number(a.price);
        }
        if (sortBy === "expiring_soon") {
          const timeA = a.available_until ? new Date(a.available_until).getTime() : Infinity;
          const timeB = b.available_until ? new Date(b.available_until).getTime() : Infinity;
          return timeA - timeB;
        }
        // Default: newest
        const dateA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const dateB = b.created_at ? new Date(b.created_at).getTime() : 0;
        return dateB - dateA;
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foods, searchQuery, selectedCategory, selectedType, selectedMethod, selectedCondition, selectedLivestock, onlyAvailable, sortBy, currentTime, userCoords]);

  // Reset semua filter
  function handleResetFilters() {
    setSearchQuery("");
    setSelectedCategory("all");
    setSelectedType("all");
    setSelectedMethod("all");
    setSelectedCondition("all");
    setSelectedLivestock("all");
    setOnlyAvailable(false);
    setSortBy("newest");
  }

  const isFiltering =
    searchQuery !== "" ||
    selectedCategory !== "all" ||
    selectedType !== "all" ||
    selectedMethod !== "all" ||
    selectedCondition !== "all" ||
    selectedLivestock !== "all" ||
    onlyAvailable ||
    sortBy !== "newest";

  const activeCatalogStats = useMemo(() => {
    const activeItems = foods.filter((f) => {
      const expired = isFoodExpired(f.available_until);
      const notYetOpen =
        currentTime > 0 && f.available_from
          ? new Date(f.available_from).getTime() > currentTime
          : false;
      return !expired && !notYetOpen && f.quantity > 0 && f.status === "available";
    });
    const uniqueSellers = new Set(foods.map((f) => f.seller_id).filter(Boolean)).size;
    return {
      totalFoods: foods.length,
      activeFoods: activeItems.length,
      activeSellers: uniqueSellers,
      activeItems,
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foods, currentTime]);

  const advancedFilterCount =
    (selectedType !== "all" ? 1 : 0) +
    (selectedCondition !== "all" ? 1 : 0) +
    (selectedLivestock !== "all" ? 1 : 0) +
    (selectedMethod !== "all" ? 1 : 0) +
    (onlyAvailable ? 1 : 0);

  return (
    <div className="flex-1 flex flex-col bg-slate-50 text-slate-900">
      {/* Hero Section — Ringkas, Asimetris, Langsung ke Pencarian & Data Nyata */}
      <section className="relative bg-white border-b border-slate-200/90 py-8 md:py-11">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-8">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Food Waste to Animal Feed
              </p>

              <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-4xl leading-tight">
                Salurkan Bahan Pangan Berlebih Menjadi{" "}
                <span className="text-emerald-700">Pakan Ternak Berkualitas</span>
              </h1>

              <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-600 max-w-2xl">
                Temukan sisa produksi roti, sayuran pasar, ampas tahu, dan bahan organik dari mitra terdekat untuk efisiensi pakan ternak Anda.
              </p>

              {/* Search Box Terintegrasi di Hero */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  document.getElementById("katalog")?.scrollIntoView({ behavior: "smooth" });
                }}
                className="mt-5 max-w-2xl"
              >
                <div className="flex items-center gap-2 rounded-2xl border border-slate-300 bg-white p-1.5 shadow-xs focus-within:border-emerald-600 focus-within:ring-2 focus-within:ring-emerald-600/20">
                  <div className="pl-2.5 text-slate-500" aria-hidden="true">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z"
                      />
                    </svg>
                  </div>
                  <label htmlFor="hero-search-input" className="sr-only">
                    Cari bahan pakan, toko, atau lokasi
                  </label>
                  <input
                    id="hero-search-input"
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari ampas tahu, sisa roti, sayuran, atau nama toko..."
                    className="w-full min-h-[40px] bg-transparent text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Hapus kata kunci pencarian"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                        <path
                          fillRule="evenodd"
                          d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z"
                          clipRule="evenodd"
                        />
                      </svg>
                    </button>
                  )}
                  <button
                    type="submit"
                    className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700 transition-colors"
                  >
                    Cari Pakan
                  </button>
                </div>
              </form>

              {/* Quick Actions */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs font-semibold">
                <Link
                  href="/register?role=buyer"
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-emerald-800 hover:bg-emerald-100 transition-colors"
                >
                  Daftar Peternak (Buyer)
                </Link>
                <Link
                  href="/register?role=seller"
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-slate-700 hover:border-emerald-400 hover:text-emerald-700 transition-colors"
                >
                  Daftar Sumber Bahan (Seller)
                </Link>
              </div>
            </div>

            {/* Ringkasan Real-Time Katalog (Data Aktual Supabase) */}
            <div className="lg:col-span-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Status Katalog Saat Ini
                  </span>
                  <a
                    href="#katalog"
                    className="text-xs font-bold text-emerald-700 hover:underline"
                  >
                    Lihat Katalog
                  </a>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-xl font-extrabold text-emerald-700">
                      {loading ? "–" : activeCatalogStats.activeFoods}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                      Siap Diambil
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-xl font-extrabold text-slate-900">
                      {loading ? "–" : activeCatalogStats.totalFoods}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                      Total Listing
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-xl font-extrabold text-slate-900">
                      {loading ? "–" : activeCatalogStats.activeSellers}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-slate-600">
                      Mitra Sumber
                    </p>
                  </div>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  Titik penjemputan terverifikasi peta GPS, pembayaran QRIS/VA/COD, serta dukungan pengantaran kurir lokal.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Katalog & Filter Section */}
      <main id="katalog" className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-8 md:py-10">
        {/* Header Bagian */}
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              Katalog Bahan Pakan Ternak
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Menampilkan <strong className="text-slate-900">{filteredFoods.length}</strong> dari{" "}
              <strong className="text-slate-900">{foods.length}</strong> komoditas terdaftar.
            </p>
          </div>

          <button
            type="button"
            onClick={() => loadData()}
            disabled={loading}
            aria-label="Muat ulang data bahan pakan"
            className="inline-flex min-h-[40px] self-start sm:self-auto items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
          >
            <svg
              className={`h-3.5 w-3.5 ${loading ? "animate-spin text-emerald-600" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
              />
            </svg>
            <span>Segarkan</span>
          </button>
        </div>

        {/* Panel Kontrol Filter Ringkas + Laci Filter Lanjutan */}
        <div className="mb-7 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3">
          {(() => {
            const countableFoods = onlyAvailable ? activeCatalogStats.activeItems : foods;

            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
                {/* Kategori */}
                <div className="lg:col-span-4">
                  <label htmlFor="filter-category" className="block text-xs font-bold text-slate-700 mb-1">
                    Kategori Bahan Pakan
                  </label>
                  <select
                    id="filter-category"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  >
                    <option value="all">Semua Kategori ({countableFoods.length})</option>
                    {categories.map((cat) => {
                      const count = countableFoods.filter((f) => f.category_id === cat.id).length;
                      return (
                        <option key={cat.id} value={String(cat.id)}>
                          {cat.name} ({count})
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* Urutkan */}
                <div className="lg:col-span-3">
                  <label htmlFor="sort-by" className="block text-xs font-bold text-slate-700 mb-1">
                    Urutkan
                  </label>
                  <select
                    id="sort-by"
                    value={sortBy}
                    onChange={(e) => {
                      const nextSort = e.target.value as SortOption;
                      setSortBy(nextSort);
                      if (nextSort === "nearest" && !userCoords && !locatingUser) {
                        handleDetectUserLocation();
                      }
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                  >
                    <option value="newest">Terbaru Ditambahkan</option>
                    <option value="nearest">Lokasi Terdekat dari Saya</option>
                    <option value="expiring_soon">Batas Waktu Terdekat</option>
                    <option value="price_asc">Harga Terendah</option>
                    <option value="price_desc">Harga Tertinggi</option>
                  </select>
                </div>

                {/* Tombol Deteksi Lokasi Terdekat */}
                <div className="lg:col-span-3">
                  <button
                    type="button"
                    onClick={handleDetectUserLocation}
                    disabled={locatingUser}
                    className={`w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                      userCoords
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-slate-300 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700"
                    }`}
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span>
                      {locatingUser
                        ? "Mendeteksi GPS..."
                        : userCoords
                        ? "Lokasi Aktif (Terdekat)"
                        : "Cari Toko Terdekat"}
                    </span>
                  </button>
                </div>

                {/* Tombol Toggle Filter Lanjutan */}
                <div className="lg:col-span-2">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedFilters((prev) => !prev)}
                    aria-expanded={showAdvancedFilters}
                    aria-controls="advanced-filter-drawer"
                    className={`w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                      showAdvancedFilters
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-slate-300 bg-slate-50 text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/60"
                    }`}
                  >
                    <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth="2" stroke="currentColor" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75" />
                    </svg>
                    <span>Filter</span>
                    {advancedFilterCount > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                          showAdvancedFilters
                            ? "bg-white text-emerald-700"
                            : "bg-emerald-600 text-white"
                        }`}
                      >
                        {advancedFilterCount}
                      </span>
                    )}
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Laci Filter Lanjutan (Dibuka Sesuai Kebutuhan) */}
          {showAdvancedFilters && (
            <div
              id="advanced-filter-drawer"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-3 border-t border-slate-100"
            >
              <div>
                <label htmlFor="filter-type" className="block text-xs font-bold text-slate-700 mb-1">
                  Jenis Penawaran
                </label>
                <select
                  id="filter-type"
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                >
                  <option value="all">Semua Jenis (Beli & Donasi)</option>
                  <option value="sale">Bahan Komersial (Beli)</option>
                  <option value="donation">Donasi Gratis Peternak</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-condition" className="block text-xs font-bold text-slate-700 mb-1">
                  Kondisi Bahan
                </label>
                <select
                  id="filter-condition"
                  value={selectedCondition}
                  onChange={(e) => setSelectedCondition(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                >
                  <option value="all">Semua Kondisi</option>
                  <option value="layak">Layak Pakan</option>
                  <option value="segar">Segar (Baru Panen / Produksi)</option>
                  <option value="fermentasi">Bahan Fermentasi</option>
                  <option value="kering">Bahan Kering</option>
                  <option value="basah">Bahan Basah / Bubur</option>
                  <option value="afkir">Afkir / Olahan</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-livestock" className="block text-xs font-bold text-slate-700 mb-1">
                  Target Ternak
                </label>
                <select
                  id="filter-livestock"
                  value={selectedLivestock}
                  onChange={(e) => setSelectedLivestock(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                >
                  <option value="all">Semua Jenis Ternak</option>
                  <option value="sapi">Sapi / Ruminansia</option>
                  <option value="kambing">Kambing / Domba</option>
                  <option value="unggas">Unggas (Ayam / Bebek)</option>
                  <option value="ikan">Ikan / Akuakultur</option>
                  <option value="babi">Ternak Babi</option>
                  <option value="maggot">Larva Maggot (BSF)</option>
                </select>
              </div>

              <div>
                <label htmlFor="filter-method" className="block text-xs font-bold text-slate-700 mb-1">
                  Metode Pengambilan
                </label>
                <select
                  id="filter-method"
                  value={selectedMethod}
                  onChange={(e) => setSelectedMethod(e.target.value)}
                  className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                >
                  <option value="all">Semua Metode</option>
                  <option value="pickup">Ambil Sendiri (Pickup)</option>
                  <option value="delivery">Pengantaran Kurir (Delivery)</option>
                </select>
              </div>

              <div className="flex items-end">
                <label className="flex w-full min-h-[40px] items-center gap-2 cursor-pointer rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100 transition-colors">
                  <input
                    type="checkbox"
                    checked={onlyAvailable}
                    onChange={(e) => setOnlyAvailable(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                  />
                  <span>Hanya Siap Diambil</span>
                </label>
              </div>
            </div>
          )}

          {locationNotice && (
            <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-1.5">
              {locationNotice}
            </p>
          )}

          {/* Active Filter Badges & Reset Button */}
          {isFiltering && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-500">
                <span className="font-semibold text-slate-700">Filter Aktif:</span>
                {searchQuery && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                    Kata kunci: &ldquo;{searchQuery}&rdquo;
                  </span>
                )}
                {selectedCategory !== "all" && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                    Kategori: {categories.find((c) => String(c.id) === selectedCategory)?.name}
                  </span>
                )}
                {selectedCondition !== "all" && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 capitalize">
                    Kondisi: {selectedCondition}
                  </span>
                )}
                {selectedLivestock !== "all" && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700 capitalize">
                    Ternak: {selectedLivestock}
                  </span>
                )}
                {selectedType !== "all" && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                    Jenis: {selectedType === "donation" ? "Donasi" : "Beli"}
                  </span>
                )}
                {selectedMethod !== "all" && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-slate-700">
                    Metode: {selectedMethod === "pickup" ? "Pickup" : "Delivery"}
                  </span>
                )}
                {onlyAvailable && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5">
                    Hanya Tersedia
                  </span>
                )}
              </div>

              <button
                onClick={handleResetFilters}
                className="font-bold text-red-600 hover:text-red-700 hover:underline"
              >
                Reset Semua Filter
              </button>
            </div>
          )}
        </div>

        {/* State: Error */}
        {error && (
          <div
            role="alert"
            className="mb-8 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            <div className="flex items-start gap-3">
              <svg
                className="h-5 w-5 text-red-600 shrink-0 mt-0.5"
                viewBox="0 0 20 20"
                fill="currentColor"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z"
                  clipRule="evenodd"
                />
              </svg>
              <div>
                <p className="font-semibold">Gagal memuat katalog bahan pakan</p>
                <p className="mt-0.5 text-xs text-red-700">{error}</p>
                <button
                  onClick={() => loadData()}
                  className="mt-2 text-xs font-semibold underline hover:text-red-900"
                >
                  Coba lagi
                </button>
              </div>
            </div>
          </div>
        )}

        {/* State: Loading Skeleton */}
        {loading && (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((index) => (
              <div
                key={index}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs animate-pulse"
                aria-hidden="true"
              >
                <div className="h-44 w-full rounded-xl bg-slate-200" />
                <div className="mt-4 flex items-center justify-between">
                  <div className="h-4 w-16 rounded bg-slate-200" />
                  <div className="h-4 w-20 rounded bg-slate-200" />
                </div>
                <div className="mt-2 h-6 w-3/4 rounded bg-slate-200" />
                <div className="mt-2 h-4 w-full rounded bg-slate-200" />
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <div className="h-6 w-24 rounded bg-slate-200" />
                  <div className="h-8 w-24 rounded-lg bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* State: Kosong / Tidak Ditemukan Hasil */}
        {!loading && !error && filteredFoods.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <svg
                className="h-7 w-7"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="1.5"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="m20.25 7.5-.625 10.632a2.25 2.25 0 0 1-2.247 2.118H6.622a2.25 2.25 0 0 1-2.247-2.118L3.75 7.5m8.25 3v6.75m0 0-3-3m3 3 3-3M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125Z"
                />
              </svg>
            </div>
            <h3 className="mt-4 text-base font-bold text-slate-900">
              {onlyAvailable && foods.length > 0 && activeCatalogStats.activeFoods === 0
                ? "Belum Ada Bahan Pakan Aktif Saat Ini"
                : "Tidak Ada Bahan Pakan yang Cocok"}
            </h3>
            <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
              {onlyAvailable && foods.length > 0 && activeCatalogStats.activeFoods === 0
                ? `Seluruh ${foods.length} komoditas terdaftar saat ini sudah melewati batas waktu pengambilan. Anda tetap dapat melihat arsip listing atau memeriksa kembali nanti.`
                : isFiltering
                ? "Tidak ada bahan pakan yang memenuhi kriteria pencarian atau filter yang dipilih. Silakan sesuaikan filter atau reset."
                : "Belum ada bahan pangan berlebih untuk pakan ternak hari ini. Silakan kunjungi kembali nanti."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {onlyAvailable && foods.length > 0 && (
                <button
                  type="button"
                  onClick={() => setOnlyAvailable(false)}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-2xs hover:bg-emerald-700 transition-colors"
                >
                  Tampilkan Semua ({foods.length} Komoditas)
                </button>
              )}
              {isFiltering && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  Reset Semua Filter
                </button>
              )}
            </div>
          </div>
        )}

        {/* State: Grid Daftar Bahan Pakan */}
        {!loading && !error && filteredFoods.length > 0 && (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredFoods.map((food) => {
              const expired = isFoodExpired(food.available_until);
              const soldOut = food.status === "sold_out" || food.quantity <= 0;
              const urgent = isExpiringSoon(food.available_until);
              const isAvailable = !expired && !soldOut;

              const isDonation = food.type === "donation";

              return (
                <div
                  key={food.id}
                  className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-all hover:border-emerald-300 hover:shadow-md"
                >
                  {/* Foto Bahan Pakan */}
                  <div className="relative h-48 w-full overflow-hidden bg-slate-100">
                    {food.image_url ? (
                      <img
                        src={food.image_url}
                        alt={food.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = "none";
                        }}
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center text-slate-400">
                        <svg
                          className="h-10 w-10 text-slate-300"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="1.5"
                            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                          />
                        </svg>
                        <span className="mt-1 text-xs">Foto belum tersedia</span>
                      </div>
                    )}

                    {/* Top Overlay Badges */}
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                      {/* Badge Kategori */}
                      <span className="inline-flex items-center rounded-lg bg-white/90 backdrop-blur-xs px-2.5 py-1 text-[11px] font-bold text-slate-800 shadow-2xs">
                        {food.categories?.name || "Bahan Pakan"}
                      </span>

                      {/* Badge Tipe: Donasi / Komersial */}
                      {isDonation ? (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/90 text-white backdrop-blur-xs px-2.5 py-1 text-[11px] font-extrabold shadow-2xs">
                          <svg className="h-3 w-3" fill="currentColor" viewBox="0 0 20 20">
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                          Donasi Peternak
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-lg bg-emerald-600/90 text-white backdrop-blur-xs px-2.5 py-1 text-[11px] font-bold shadow-2xs">
                          Bahan Komersial
                        </span>
                      )}
                    </div>

                    {/* Bottom Alert: Segera Berakhir */}
                    {urgent && isAvailable && (
                      <div className="absolute bottom-2 left-2 right-2 rounded-md bg-amber-500/95 px-2 py-0.5 text-center text-[10px] font-bold text-white shadow-2xs">
                        Perlu Diselamatkan Segera (&lt; 3 Jam)
                      </div>
                    )}
                  </div>

                  {/* Konten Card */}
                  <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                    <div>
                      {/* Status Ketersediaan & Stok */}
                      <div className="flex items-center justify-between text-xs">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            !isAvailable
                              ? "bg-slate-100 text-slate-500"
                              : urgent
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              !isAvailable
                                ? "bg-slate-400"
                                : urgent
                                ? "bg-amber-600"
                                : "bg-emerald-600"
                            }`}
                          />
                          {expired
                            ? "Kedaluwarsa"
                            : soldOut
                            ? "Stok Habis"
                            : "Tersedia"}
                        </span>

                        <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
                          <svg
                            className="h-3.5 w-3.5 text-slate-400"
                            fill="none"
                            viewBox="0 0 24 24"
                            strokeWidth="2"
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z"
                            />
                          </svg>
                          Stok: <strong className="text-slate-900">{food.quantity}</strong> {food.unit || "kg"}
                        </span>
                      </div>

                      {/* Judul & Deskripsi */}
                      <Link href={`/food/${food.id}`} className="group/title block mt-3">
                        <h3 className="text-base font-bold text-slate-900 group-hover/title:text-emerald-700 transition-colors line-clamp-1">
                          {food.name}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 line-clamp-2 leading-relaxed">
                          {food.description || "Bahan pakan organik berlebih siap disalurkan ke peternak."}
                        </p>
                      </Link>

                      {/* Badges Kondisi & Target Ternak */}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {food.condition && (
                          <span className="inline-flex items-center rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                            Kondisi:{" "}
                            {food.condition === "layak" || food.condition === "segar"
                              ? "Segar / Layak"
                              : food.condition === "fermentasi"
                              ? "Fermentasi"
                              : food.condition === "kering"
                              ? "Kering"
                              : food.condition === "basah"
                              ? "Basah / Bubur"
                              : food.condition === "afkir"
                              ? "Afkir / Olahan"
                              : food.condition}
                          </span>
                        )}
                        {food.target_livestock && (
                          <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            Ternak: {food.target_livestock}
                          </span>
                        )}
                      </div>

                      {/* Info Toko & Lokasi ala Shopee */}
                      {food.seller_profile && (
                        <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50/40 px-2.5 py-2 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <Link
                              href={`/store/${food.seller_profile.id}`}
                              className="inline-flex items-center gap-1.5 font-bold text-slate-800 hover:text-emerald-700 transition-colors min-w-0"
                            >
                              <svg className="h-3.5 w-3.5 text-emerald-600 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                                <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                                <polyline points="9 22 9 12 15 12 15 22" />
                              </svg>
                              <span className="truncate">{food.seller_profile.store_name}</span>
                            </Link>
                            {userCoords &&
                              food.seller_profile.latitude !== null &&
                              food.seller_profile.longitude !== null && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white shrink-0">
                                  <svg className="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                    <circle cx="12" cy="10" r="3" />
                                  </svg>
                                  {formatDistance(
                                    calculateDistance(
                                      userCoords.lat,
                                      userCoords.lng,
                                      food.seller_profile.latitude,
                                      food.seller_profile.longitude
                                    )
                                  )}
                                </span>
                              )}
                          </div>
                          <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500 truncate">
                            <svg className="h-3 w-3 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                              <circle cx="12" cy="10" r="3" />
                            </svg>
                            <span className="truncate">
                              {food.seller_profile.address || "Lokasi penjemputan terdaftar"}
                            </span>
                          </p>
                        </div>
                      )}

                      {/* Info Metode & Waktu Ketersediaan */}
                      <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-2.5 text-[11px] text-slate-600 border border-slate-100">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Pengambilan:</span>
                          <span className="font-semibold text-slate-800">
                            {food.pickup_method === "pickup"
                              ? "Peternak Ambil Sendiri"
                              : food.pickup_method === "delivery"
                              ? "Pengantaran Kurir"
                              : "Pickup & Delivery"}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Batas Pengambilan:</span>
                          <span
                            className={`font-semibold ${
                              expired
                                ? "text-red-700 line-through"
                                : urgent
                                ? "text-amber-700 font-bold"
                                : "text-slate-800"
                            }`}
                          >
                            {formatDateTime(food.available_until)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Footer: Harga & Tombol Detail */}
                    <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3.5">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                          {isDonation ? "Nilai Pakan" : "Harga Satuan"}
                        </span>
                        <div className="flex items-baseline gap-1">
                          <span
                            className={`text-lg font-extrabold ${
                              isDonation ? "text-amber-700" : "text-emerald-700"
                            }`}
                          >
                            {isDonation
                              ? "GRATIS"
                              : `Rp ${Number(food.price).toLocaleString("id-ID")}`}
                          </span>
                          {!isDonation && (
                            <span className="text-xs text-slate-600 font-medium">
                              /{food.unit || "kg"}
                            </span>
                          )}
                        </div>
                      </div>

                      <Link
                        id={`btn-detail-food-${food.id}`}
                        href={`/food/${food.id}`}
                        className={`inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                          isAvailable
                            ? isDonation
                              ? "bg-emerald-700 text-white hover:bg-emerald-800"
                              : "bg-emerald-600 text-white hover:bg-emerald-700"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-800"
                        }`}
                      >
                        {isAvailable
                          ? isDonation
                            ? "Ajukan Donasi"
                            : "Ajukan Pakan"
                          : "Lihat Detail"}
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Footer Berkelanjutan */}
      <footer className="border-t border-slate-200/80 bg-white py-8 dark:border-slate-800 dark:bg-slate-900 mt-auto">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-800 dark:text-white">Food Rescue</span>
            <span>•</span>
            <span className="text-emerald-600 font-medium">Food Waste to Animal Feed</span>
          </div>
          <p>© 2026 Food Rescue. Solusi Sirkular Penyelamatan Limbah Pangan untuk Pakan Ternak Berkelanjutan.</p>
        </div>
      </footer>
    </div>
  );
}