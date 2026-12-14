/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { FoodItem, SellerPublicProfile } from "@/lib/types/food";
import { formatShortDateWIB } from "@/lib/utils/format";
import type { Metadata } from "next";

interface StorePageProps {
  params: Promise<{ id: string }>;
}

async function fetchSellerProfile(sellerId: string): Promise<SellerPublicProfile | null> {
  const supabase = await createClient();

  const { data: viewData, error: viewError } = await supabase
    .from("seller_public_profiles")
    .select("id, store_name, address, latitude, longitude, phone, is_phone_public, is_location_complete")
    .eq("id", sellerId)
    .maybeSingle();

  if (!viewError && viewData) {
    return {
      id: viewData.id,
      store_name: viewData.store_name || `Sumber Bahan #${viewData.id.slice(0, 8)}`,
      address: viewData.address || null,
      latitude:
        viewData.latitude !== null && viewData.latitude !== undefined
          ? Number(viewData.latitude)
          : null,
      longitude:
        viewData.longitude !== null && viewData.longitude !== undefined
          ? Number(viewData.longitude)
          : null,
      phone: viewData.phone || null,
      is_phone_public: Boolean(viewData.is_phone_public),
      is_location_complete: Boolean(viewData.is_location_complete),
    };
  }

  const { data: rpcData } = await supabase.rpc("get_seller_public_profile", {
    p_seller_id: sellerId,
  });

  if (rpcData && typeof rpcData === "object" && "id" in rpcData) {
    const raw = rpcData as unknown as SellerPublicProfile;
    return {
      id: raw.id,
      store_name: raw.store_name || `Sumber Bahan #${raw.id.slice(0, 8)}`,
      address: raw.address || null,
      latitude:
        raw.latitude !== null && raw.latitude !== undefined ? Number(raw.latitude) : null,
      longitude:
        raw.longitude !== null && raw.longitude !== undefined ? Number(raw.longitude) : null,
      phone: raw.phone || null,
      is_phone_public: Boolean(raw.is_phone_public),
      is_location_complete: Boolean(raw.is_location_complete),
    };
  }

  return null;
}

export async function generateMetadata({ params }: StorePageProps): Promise<Metadata> {
  const { id } = await params;
  const profile = await fetchSellerProfile(id);

  if (!profile) {
    return {
      title: "Toko Sumber Bahan Tidak Ditemukan — Food Rescue",
    };
  }

  return {
    title: `${profile.store_name} — Profil Toko Sumber Bahan | Food Rescue`,
    description: `Daftar bahan pakan ternak berlebih dari ${profile.store_name}${
      profile.address ? ` berlokasi di ${profile.address}` : ""
    }. Food Waste to Animal Feed.`,
  };
}

function summarizeActiveStoreFoods(foods: FoodItem[]) {
  const nowMs = Date.now();
  const activeFoods = foods.filter((f) => {
    if (f.status !== "available" || f.quantity <= 0) return false;
    if (f.available_until && new Date(f.available_until).getTime() < nowMs) return false;
    if (f.available_from && new Date(f.available_from).getTime() > nowMs) return false;
    return true;
  });
  return {
    availableCount: activeFoods.length,
    totalStock: activeFoods.reduce((sum, f) => sum + Number(f.quantity || 0), 0),
  };
}

export default async function StoreProfilePage({ params }: StorePageProps) {
  const { id } = await params;
  if (!id || id.length < 8) {
    notFound();
  }

  const supabase = await createClient();
  const [sellerProfile, foodsRes] = await Promise.all([
    fetchSellerProfile(id),
    supabase
      .from("foods")
      .select("*, categories(name)")
      .eq("seller_id", id)
      .order("created_at", { ascending: false }),
  ]);

  if (!sellerProfile) {
    notFound();
  }

  const foods: FoodItem[] = (foodsRes.data as unknown as FoodItem[]) || [];
  const { availableCount, totalStock } = summarizeActiveStoreFoods(foods);

  const hasCoords =
    sellerProfile.latitude !== null &&
    sellerProfile.longitude !== null &&
    !isNaN(sellerProfile.latitude) &&
    !isNaN(sellerProfile.longitude);

  const googleMapsUrl = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${sellerProfile.latitude},${sellerProfile.longitude}`
    : null;

  return (
    <div className="flex-1 bg-slate-50 py-8 md:py-10 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Link href="/" className="hover:text-emerald-600 transition-colors">
            Beranda
          </Link>
          <span>/</span>
          <Link href="/#katalog" className="hover:text-emerald-600 transition-colors">
            Katalog Bahan Pakan
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
            {sellerProfile.store_name}
          </span>
        </nav>

        {/* Header Banner Toko ala Shopee */}
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="bg-gradient-to-r from-emerald-700 via-emerald-600 to-teal-600 px-6 py-7 text-white sm:px-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
              <div className="flex items-start gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 border border-white/25 text-2xl font-black shadow-sm backdrop-blur-xs">
                  {sellerProfile.store_name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/25 px-2.5 py-0.5 text-[11px] font-bold">
                    <span className="h-2 w-2 rounded-full bg-emerald-300" />
                    Mitra Sumber Bahan Terdaftar
                  </div>
                  <h1 className="mt-1.5 text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {sellerProfile.store_name}
                  </h1>
                  <p className="mt-1 flex items-center gap-1.5 text-xs sm:text-sm text-emerald-50">
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span>
                      {sellerProfile.address || "Alamat penjemputan belum dilengkapi"}
                    </span>
                  </p>
                </div>
              </div>

              {/* Ringkasan Statistik Toko */}
              <div className="grid grid-cols-3 gap-3 sm:gap-4 rounded-2xl bg-white/10 border border-white/20 p-3.5 backdrop-blur-xs">
                <div className="text-center px-2">
                  <p className="text-xl font-black">{foods.length}</p>
                  <p className="text-[10px] uppercase tracking-wider text-emerald-100 font-semibold">
                    Total Listing
                  </p>
                </div>
                <div className="text-center px-2 border-x border-white/20">
                  <p className="text-xl font-black">{availableCount}</p>
                  <p className="text-[10px] uppercase tracking-wider text-emerald-100 font-semibold">
                    Aktif
                  </p>
                </div>
                <div className="text-center px-2">
                  <p className="text-xl font-black">{totalStock}</p>
                  <p className="text-[10px] uppercase tracking-wider text-emerald-100 font-semibold">
                    Total Stok
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Info Lokasi, Peta & Kontak Toko */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 p-6 sm:p-8">
            <div className="space-y-3 lg:col-span-1">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Informasi Titik Penjemputan
              </h2>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs dark:border-slate-800 dark:bg-slate-800/40">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Alamat Penjemputan
                  </span>
                  <p className="mt-0.5 text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
                    {sellerProfile.address || "Belum dicantumkan oleh mitra penjual."}
                  </p>
                </div>

                {hasCoords && (
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Koordinat GPS
                    </span>
                    <p className="mt-0.5 font-mono text-slate-700 dark:text-slate-300">
                      {sellerProfile.latitude!.toFixed(5)}, {sellerProfile.longitude!.toFixed(5)}
                    </p>
                  </div>
                )}

                {sellerProfile.phone && (
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Kontak Toko
                    </span>
                    <p className="mt-0.5 font-bold text-emerald-700 dark:text-emerald-400">
                      {sellerProfile.phone}
                    </p>
                  </div>
                )}

                {googleMapsUrl && (
                  <a
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition-colors"
                  >
                    <span>Buka Lokasi Toko di Google Maps</span>
                    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                      <polyline points="15 3 21 3 21 9" />
                      <line x1="10" y1="14" x2="21" y2="3" />
                    </svg>
                  </a>
                )}
              </div>
            </div>

            {/* Peta Embed Lokasi Toko */}
            <div className="lg:col-span-2">
              {hasCoords ? (
                <div className="h-60 sm:h-64 w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100">
                  <iframe
                    title={`Peta Lokasi ${sellerProfile.store_name}`}
                    width="100%"
                    height="100%"
                    loading="lazy"
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                      sellerProfile.longitude! - 0.008
                    }%2C${sellerProfile.latitude! - 0.006}%2C${
                      sellerProfile.longitude! + 0.008
                    }%2C${sellerProfile.latitude! + 0.006}&layer=mapnik&marker=${
                      sellerProfile.latitude
                    }%2C${sellerProfile.longitude}`}
                    className="border-0"
                  />
                </div>
              ) : (
                <div className="flex h-60 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/40">
                  Koordinat peta toko belum disetel oleh penjual.
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Daftar Bahan Pakan dari Toko Ini */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
                Bahan Pakan dari {sellerProfile.store_name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Menampilkan {foods.length} komoditas pakan ternak terdaftar dari sumber ini.
              </p>
            </div>
            <Link
              href="/#katalog"
              className="text-xs font-bold text-emerald-600 hover:text-emerald-700 hover:underline"
            >
              &larr; Kembali ke Katalog
            </Link>
          </div>

          {foods.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Toko ini belum menerbitkan listing bahan pakan ternak.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {foods.map((food) => {
                const isDonation = food.type === "donation";
                return (
                  <Link
                    key={food.id}
                    href={`/food/${food.id}`}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition-all hover:border-emerald-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="relative h-44 w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      {food.image_url ? (
                        <img
                          src={food.image_url}
                          alt={food.name}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">
                          Foto belum tersedia
                        </div>
                      )}
                      <span className="absolute top-3 left-3 rounded-lg bg-white/90 px-2.5 py-1 text-[11px] font-bold text-slate-800 shadow-2xs">
                        {food.categories?.name || "Bahan Pakan"}
                      </span>
                      <span
                        className={`absolute top-3 right-3 rounded-lg px-2.5 py-1 text-[11px] font-bold text-white shadow-2xs ${
                          isDonation ? "bg-amber-500/90" : "bg-emerald-600/90"
                        }`}
                      >
                        {isDonation ? "Donasi" : "Komersial"}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 group-hover:text-emerald-700 dark:text-white line-clamp-1">
                          {food.name}
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                          {food.description || "Bahan pakan organik berlebih siap disalurkan."}
                        </p>
                        <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            Stok: <strong className="text-slate-800 dark:text-slate-200">{food.quantity} {food.unit || "kg"}</strong>
                          </span>
                          <span>Batas: {formatShortDateWIB(food.available_until)}</span>
                        </div>
                      </div>

                      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                        <span className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                          {isDonation
                            ? "GRATIS"
                            : `Rp ${Number(food.price).toLocaleString("id-ID")}/${food.unit || "kg"}`}
                        </span>
                        <span className="text-xs font-bold text-emerald-700 group-hover:underline dark:text-emerald-400">
                          Lihat Detail &rarr;
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
