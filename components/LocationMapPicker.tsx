"use client";

import dynamic from "next/dynamic";
import type { LocationMapPickerProps } from "./LocationMapPickerInner";

const LocationMapPickerInner = dynamic(
  () => import("./LocationMapPickerInner"),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 w-full animate-pulse rounded-2xl border border-slate-200 bg-slate-100 flex items-center justify-center text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
        Memuat peta interaktif OpenStreetMap...
      </div>
    ),
  }
);

export default function LocationMapPicker(props: LocationMapPickerProps) {
  return <LocationMapPickerInner {...props} />;
}
