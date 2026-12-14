"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface LocationMapPickerProps {
  latitude: number | null;
  longitude: number | null;
  onSelectLocation: (coords: {
    latitude: number;
    longitude: number;
    suggestedAddress?: string;
  }) => void;
  heightClass?: string;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

// Default center: Indonesia (Jakarta / Pekanbaru fallback)
const DEFAULT_LAT = 0.5071;
const DEFAULT_LNG = 101.4478;

function createEmeraldPinIcon() {
  return L.divIcon({
    className: "foodrescue-map-pin",
    html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;transform:translate(-50%,-100%);">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="#059669" stroke="#ffffff" stroke-width="2" style="filter:drop-shadow(0 3px 5px rgba(0,0,0,0.35));">
        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path>
        <circle cx="12" cy="10" r="3.2" fill="#ffffff" stroke="none"></circle>
      </svg>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

export default function LocationMapPickerInner({
  latitude,
  longitude,
  onSelectLocation,
  heightClass = "h-64",
}: LocationMapPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onSelectRef = useRef(onSelectLocation);
  useEffect(() => {
    onSelectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<NominatimResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [pinAddressPreview, setPinAddressPreview] = useState<string | null>(null);
  const [isReversing, setIsReversing] = useState(false);

  const reverseGeocode = async (lat: number, lng: number, autoFill: boolean) => {
    setIsReversing(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=id`,
        {
          headers: { Accept: "application/json" },
        }
      );
      if (res.ok) {
        const data = (await res.json()) as { display_name?: string };
        if (data?.display_name) {
          setPinAddressPreview(data.display_name);
          if (autoFill) {
            onSelectRef.current({
              latitude: Number(lat.toFixed(6)),
              longitude: Number(lng.toFixed(6)),
              suggestedAddress: data.display_name,
            });
          }
        }
      }
    } catch {
      // Abaikan kegagalan jaringan reverse geocode; koordinat tetap valid
    } finally {
      setIsReversing(false);
    }
  };

  // Inisialisasi Leaflet map sekali
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const initialLat =
      latitude !== null && !isNaN(latitude) ? latitude : DEFAULT_LAT;
    const initialLng =
      longitude !== null && !isNaN(longitude) ? longitude : DEFAULT_LNG;
    const initialZoom = latitude !== null && longitude !== null ? 15 : 12;

    const map = L.map(container, {
      center: [initialLat, initialLng],
      zoom: initialZoom,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([initialLat, initialLng], {
      draggable: true,
      icon: createEmeraldPinIcon(),
    }).addTo(map);

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      const roundedLat = Number(pos.lat.toFixed(6));
      const roundedLng = Number(pos.lng.toFixed(6));
      onSelectRef.current({ latitude: roundedLat, longitude: roundedLng });
      void reverseGeocode(roundedLat, roundedLng, false);
    });

    map.on("click", (e: L.LeafletMouseEvent) => {
      const roundedLat = Number(e.latlng.lat.toFixed(6));
      const roundedLng = Number(e.latlng.lng.toFixed(6));
      marker.setLatLng([roundedLat, roundedLng]);
      onSelectRef.current({ latitude: roundedLat, longitude: roundedLng });
      void reverseGeocode(roundedLat, roundedLng, false);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sinkronisasi posisi marker ketika prop latitude/longitude berubah dari luar (mis. GPS / input manual)
  useEffect(() => {
    if (
      mapRef.current &&
      markerRef.current &&
      latitude !== null &&
      longitude !== null &&
      !isNaN(latitude) &&
      !isNaN(longitude)
    ) {
      const current = markerRef.current.getLatLng();
      const diff =
        Math.abs(current.lat - latitude) + Math.abs(current.lng - longitude);
      if (diff > 0.00001) {
        markerRef.current.setLatLng([latitude, longitude]);
        mapRef.current.flyTo([latitude, longitude], Math.max(mapRef.current.getZoom(), 15), {
          duration: 0.6,
        });
      }
    }
  }, [latitude, longitude]);

  async function handleSearchAddress() {
    const q = searchQuery.trim();
    if (q.length < 3) {
      setSearchError("Ketik minimal 3 karakter nama jalan, pasar, kecamatan, atau kota.");
      return;
    }

    setIsSearching(true);
    setSearchError(null);
    setSearchResults([]);

    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&countrycodes=id&limit=5&accept-language=id&q=${encodeURIComponent(q)}`,
        { headers: { Accept: "application/json" } }
      );
      if (!res.ok) {
        throw new Error("Layanan pencarian peta sedang sibuk.");
      }
      const data = (await res.json()) as NominatimResult[];
      if (!data || data.length === 0) {
        setSearchError("Lokasi tidak ditemukan. Coba ketik nama kota atau kecamatan lebih umum, lalu geser pin di peta.");
      } else {
        setSearchResults(data);
      }
    } catch {
      setSearchError("Gagal mencari alamat di peta. Anda tetap bisa klik/geser pin langsung pada peta.");
    } finally {
      setIsSearching(false);
    }
  }

  function handlePickSearchResult(item: NominatimResult) {
    const lat = Number(parseFloat(item.lat).toFixed(6));
    const lng = Number(parseFloat(item.lon).toFixed(6));
    setSearchResults([]);
    setSearchQuery(item.display_name);
    setPinAddressPreview(item.display_name);

    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.flyTo([lat, lng], 16, { duration: 0.7 });
    }

    onSelectLocation({
      latitude: lat,
      longitude: lng,
      suggestedAddress: item.display_name,
    });
  }

  return (
    <div className="space-y-2.5">
      {/* Bar Pencarian Alamat ala Shopee */}
      <div className="relative">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <svg
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2.2"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" strokeLinecap="round" />
            </svg>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSearchAddress();
                }
              }}
              placeholder="Cari nama jalan, pasar, kelurahan, atau kota di peta..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleSearchAddress()}
            disabled={isSearching}
            className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-700 shrink-0"
          >
            {isSearching ? "Mencari..." : "Cari Peta"}
          </button>
        </div>

        {/* Dropdown Hasil Pencarian */}
        {searchResults.length > 0 && (
          <div className="absolute left-0 right-0 top-full z-[1000] mt-1 max-h-52 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {searchResults.map((item) => (
              <button
                key={item.place_id}
                type="button"
                onClick={() => handlePickSearchResult(item)}
                className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors"
              >
                <span className="mt-0.5 text-emerald-600 shrink-0">📍</span>
                <span className="text-slate-700 dark:text-slate-200 leading-snug">
                  {item.display_name}
                </span>
              </button>
            ))}
          </div>
        )}

        {searchError && (
          <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-400">
            {searchError}
          </p>
        )}
      </div>

      {/* Kontainer Peta Interaktif Leaflet */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xs">
        <div
          ref={mapContainerRef}
          className={`w-full ${heightClass} z-0 bg-slate-100 dark:bg-slate-800`}
        />
        <div className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded-lg bg-white/92 px-2.5 py-1 text-[10px] font-semibold text-slate-700 shadow-sm backdrop-blur-xs border border-slate-200/80">
          Klik pada peta atau geser pin hijau untuk mengatur titik lokasi akurat
        </div>
      </div>

      {/* Saran Alamat dari Titik Pin */}
      {(pinAddressPreview || isReversing) && (
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[11px] dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="min-w-0">
            <span className="font-bold text-emerald-800 dark:text-emerald-300 block">
              {isReversing ? "Membaca alamat dari titik pin..." : "Alamat Terdeteksi di Pin:"}
            </span>
            {pinAddressPreview && (
              <p className="text-slate-700 dark:text-slate-300 line-clamp-2">
                {pinAddressPreview}
              </p>
            )}
          </div>
          {pinAddressPreview && latitude !== null && longitude !== null && (
            <button
              type="button"
              onClick={() =>
                onSelectLocation({
                  latitude,
                  longitude,
                  suggestedAddress: pinAddressPreview,
                })
              }
              className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 shrink-0"
            >
              Pakai Alamat Ini
            </button>
          )}
        </div>
      )}
    </div>
  );
}
