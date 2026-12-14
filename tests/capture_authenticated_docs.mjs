// tests/capture_authenticated_docs.mjs
// Skrip bantu untuk mengambil screenshot otomatis halaman terotentikasi (/admin 4 tab, /seller, /buyer, /courier, /food/9)
// Cara pakai: node tests/capture_authenticated_docs.mjs
// Login 1x pada jendela browser yang muncul, lalu biarkan skrip memotret semua halaman secara otomatis.

import pkg from "../.agents/skills/video-demo/node_modules/playwright/index.js";
const { chromium } = pkg;
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";

const BASE_URL = "http://localhost:3000";
const OUT_DIR = resolve("docs/screenshots");
mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  console.log("==================================================================");
  console.log("  FOOD RESCUE W6: AUTO-CAPTURE SCREENSHOT DASHBOARD TEROTENTIKASI ");
  console.log("==================================================================");
  console.log("1. Browser akan terbuka ke halaman Login.");
  console.log("2. Silakan login menggunakan akun ADMIN Anda.");
  console.log("3. Setelah masuk ke /admin, skrip akan otomatis memotret semua halaman!\n");

  const browser = await chromium.launch({
    headless: false,
    args: ["--start-maximized"],
  });

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();

  await page.goto(`${BASE_URL}/login?redirect=%2Fadmin`, { waitUntil: "networkidle" });

  console.log("Menunggu Anda menyelesaikan login ke /admin (maksimal 3 menit)...");
  await page.waitForURL((url) => url.pathname.startsWith("/admin"), { timeout: 180_000 });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);

  // 1. Admin - Ringkasan (Overview)
  console.log("▶ Memotret /admin (Tab Ringkasan)...");
  await page.screenshot({ path: resolve(OUT_DIR, "w6_09_admin_overview.png"), fullPage: false });

  // 2. Admin - Pengguna
  console.log("▶ Memotret /admin (Tab Pengguna)...");
  await page.getByRole("button", { name: /Pengguna/i }).first().click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: resolve(OUT_DIR, "w6_10_admin_users.png"), fullPage: false });

  // 3. Admin - Bahan Pakan
  console.log("▶ Memotret /admin (Tab Bahan Pakan)...");
  await page.getByRole("button", { name: /Bahan Pakan/i }).first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: resolve(OUT_DIR, "w6_11_admin_foods.png"), fullPage: false });

  // 4. Admin - Pesanan
  console.log("▶ Memotret /admin (Tab Pesanan)...");
  await page.getByRole("button", { name: /Pesanan/i }).first().click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: resolve(OUT_DIR, "w6_12_admin_orders.png"), fullPage: false });

  // 5. Seller Dashboard
  console.log("▶ Memotret /seller (Dashboard Sumber Bahan)...");
  await page.goto(`${BASE_URL}/seller`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: resolve(OUT_DIR, "w6_13_seller_dashboard.png"), fullPage: false });

  // 6. Buyer Dashboard
  console.log("▶ Memotret /buyer (Dashboard Peternak)...");
  await page.goto(`${BASE_URL}/buyer`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: resolve(OUT_DIR, "w6_14_buyer_dashboard.png"), fullPage: false });

  // 7. Courier Dashboard
  console.log("▶ Memotret /courier (Dashboard Kurir)...");
  await page.goto(`${BASE_URL}/courier`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: resolve(OUT_DIR, "w6_15_courier_dashboard.png"), fullPage: false });

  // 8. Authenticated Food Detail
  console.log("▶ Memotret /food/9 (Detail Pakan Terotentikasi)...");
  await page.goto(`${BASE_URL}/food/9`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: resolve(OUT_DIR, "w6_16_food_detail_authenticated.png"), fullPage: true });

  await browser.close();

  console.log("\n✅ SELESAI! 8 screenshot dashboard terotentikasi berhasil disimpan ke docs/screenshots/:");
  console.log("   - w6_09_admin_overview.png");
  console.log("   - w6_10_admin_users.png");
  console.log("   - w6_11_admin_foods.png");
  console.log("   - w6_12_admin_orders.png");
  console.log("   - w6_13_seller_dashboard.png");
  console.log("   - w6_14_buyer_dashboard.png");
  console.log("   - w6_15_courier_dashboard.png");
  console.log("   - w6_16_food_detail_authenticated.png");
}

run().catch((err) => {
  console.error("Gagal menangkap screenshot terotentikasi:", err);
  process.exit(1);
});
