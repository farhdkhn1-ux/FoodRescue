# DOKUMENTASI PENGUJIAN SISTEM (INTEGRASI & TESTING W6)
## Food Rescue — *Food Waste to Animal Feed*

| Informasi Dokumen | Detail |
|---|---|
| **Nama Proyek** | Food Rescue (*Food Waste to Animal Feed*) |
| **Tahap Pengembangan** | Week 6 (W6) — Integrasi, Dashboard Admin & Testing End-to-End |
| **Stack Teknologi** | Next.js 16 (App Router + Turbopack), TypeScript, Tailwind CSS v4, Supabase (PostgreSQL, Auth, Storage, Realtime) |
| **Tanggal Pengujian** | 1 Desember 2026 |
| **Lingkungan Uji** | Localhost (`http://localhost:3000`) terhubung ke Supabase Database Aktual |
| **Metode Pengujian** | Static Analysis (`tsc`, `eslint`, `next build`), Unit Testing (`node:test`), Route & E2E Integration Testing, Browser Visual Testing (Playwright 2x Retina), Security & RBAC Audit |

---

## 1. Ringkasan Hasil Pengujian

| Kategori Pengujian | Total Uji | Lulus (PASS) | Gagal (FAIL) | Catatan |
|---|---:|---:|---:|---|
| **TypeScript Type Check (`npx tsc --noEmit`)** | 1 | 1 | 0 | 0 error tipe di seluruh codebase |
| **ESLint Code Quality (`npm run lint`)** | 1 | 1 | 0 | 0 error, 0 warning |
| **Production Build (`npm run build`)** | 1 | 1 | 0 | 11 rute statis & dinamis terkompilasi optimal |
| **Unit Test Utilitas Jarak (`tests/distance.test.mjs`)** | 3 | 3 | 0 | Validasi koordinat, Haversine, format jarak |
| **Route & Guard Test (`tests/routes.test.mjs`)** | 5 | 5 | 0 | Publik 200 OK & privat 307 redirect `/login` |
| **Integrasi E2E (`tests/integration_e2e.mjs`)** | 5 | 5 | 0 | Katalog, detail `/food/9`, RBAC, login, 403 |
| **Browser Visual & Security E2E (Playwright)** | 8 | 8 | 0 | Screenshot 2x Retina, 0 hydration error #418 |
| **TOTAL PENGUJIAN OTOMATIS & VISUAL** | **24** | **24** | **0** | **100% PASS** |

---

## 2. Pengujian Kualitas Kode & Build Produksi

### 2.1 TypeScript & ESLint
```bash
npx tsc --noEmit
# Exit code: 0 (0 error)

npm run lint
# > project_foodrescue@0.1.0 lint
# > eslint .
# Exit code: 0 (0 error, 0 warning)
```

### 2.2 Production Build Next.js 16
```bash
npm run build
# ▲ Next.js 16.3.8 (Turbopack)
# ✓ Compiled successfully in 1063ms
# ✓ Generating static pages using 13 workers (11/11) in 999ms
#
# Route (app)
# ┌ ○ /
# ├ ○ /_not-found
# ├ ƒ /admin
# ├ ƒ /buyer
# ├ ƒ /courier
# ├ ƒ /food/[id]
# ├ ○ /login
# ├ ○ /register
# ├ ƒ /seller
# └ ○ /unauthorized
```

### 2.3 Unit Test, Route Guard & Integrasi E2E (`node:test`)
```bash
node --test tests/distance.test.mjs tests/routes.test.mjs tests/integration_e2e.mjs
# ✔ isValidCoordinate validates latitudes and longitudes
# ✔ calculateDistance computes accurate Haversine distance
# ✔ formatDistance formats meters and kilometers cleanly
# ✔ E2E Integration: 1. Katalog publik memuat bahan pakan aktual dari Supabase
# ✔ E2E Integration: 2. Detail bahan pakan (/food/[id]) mengembalikan data valid
# ✔ E2E Integration: 3. Halaman rute privat melindungi akses anonim dengan 307 Redirect
# ✔ E2E Integration: 4. Autentikasi dan form otorisasi login & register siap melayani seluruh role
# ✔ E2E Integration: 5. Matriks Halaman Unauthorized (/unauthorized) menangani pelanggaran role
# ✔ GET / responds with 200 and renders HTML
# ✔ GET /login responds with 200 and renders login form
# ✔ GET /register responds with 200 and renders registration form with role options
# ✔ GET /unauthorized responds with 200 and renders access denied notice
# ✔ Protected routes redirect unauthenticated users to login
# ℹ tests 13 | pass 13 | fail 0
```

---

## 3. Matriks Skenario & Dokumentasi Visual Pengujian (End-to-End)

### TC-01 — Halaman Beranda, Katalog Bahan Pakan & Filter (Desktop 1440×900)
- **Tujuan:** Memverifikasi identitas produk *Food Waste to Animal Feed*, pemuatan data katalog aktual dari Supabase (7 komoditas terdaftar), serta fungsionalitas filter kategori, jenis penawaran, kondisi bahan (6 opsi), target ternak, dan metode pengambilan.
- **Hasil Aktual:** Semua elemen hero, pencarian, kategori, filter kondisi (`Segar / Layak Pakan`, `Bahan Fermentasi`, `Bahan Kering`, `Bahan Basah / Bubur`, `Afkir / Olahan`), dan 7 komoditas pakan aktual tampil tanpa error.
- **Status:** **PASS**

![Beranda Hero Desktop](./screenshots/w6_01_homepage_hero_desktop.png)

![Katalog dan Filter Bahan Pakan](./screenshots/w6_02_catalog_filters_desktop.png)

---

### TC-02 — Responsivitas Tampilan Mobile (390×844)
- **Tujuan:** Memastikan tata letak halaman utama beradaptasi rapi di layar ponsel tanpa *horizontal overflow* dan navigasi hamburger tampil bersih.
- **Hasil Aktual:** `horizontalOverflow = false`, seluruh teks, kolom pencarian, dan tombol CTA tertata rapi secara vertikal.
- **Status:** **PASS**

![Tampilan Mobile Beranda](./screenshots/w6_03_homepage_mobile.png)

---

### TC-03 — Detail Bahan Pakan, Titik Penjemputan Seller & Privasi Nomor Telepon (`/food/9`)
- **Tujuan:** Memverifikasi integrasi data detail bahan pakan, pengambilan profil toko penjual melalui View `seller_public_profiles` / RPC `get_seller_public_profile`, koordinat GPS, tombol navigasi Google Maps, serta proteksi Zero-Trust agar nomor telepon pribadi tidak bocor ke publik.
- **Hasil Aktual:**
  - HTTP `200 OK`
  - Nama toko: `farhad store` (tampil akurat, bukan fallback generik)
  - Alamat penjemputan: `testingggg`
  - Koordinat GPS: `0.53350, 101.43530` + tautan `https://www.google.com/maps/search/?api=1&query=0.5335,101.4353`
  - Privasi nomor telepon (`is_phone_public = false`): **Terlindungi** (`hasUnmaskedPhone = false`)
  - Status batas waktu pengambilan otomatis terdeteksi dengan banner peringatan yang jelas.
- **Status:** **PASS**

![Detail Bahan Pakan dan Lokasi Seller](./screenshots/w6_04_food_detail_location.png)

---

### TC-04 — Halaman Registrasi & Pemilihan Role (`/register`)
- **Tujuan:** Memverifikasi form pendaftaran pengguna baru menyediakan pilihan peran yang sesuai dengan bisnis Food Rescue (`Peternak (Buyer)` dan `Sumber Bahan (Seller)`), tanpa mengekspos pilihan peran sensitif (`admin` / `courier`) di formulir publik.
- **Hasil Aktual:** Opsi `Peternak (Buyer)` dan `Sumber Bahan (Seller)` tersedia jelas dengan validasi input nama, email, password, dan konfirmasi password.
- **Status:** **PASS**

![Halaman Registrasi Role](./screenshots/w6_05_register_page.png)

---

### TC-05 — Halaman Login & Validasi Keamanan Input (`/login`)
- **Tujuan:** Memverifikasi validasi format email HTML5/client-side serta penanganan error autentikasi menggunakan pesan berbahasa Indonesia yang aman (tanpa membocorkan detail sensitif internal sistem).
- **Hasil Aktual:** Input email berformat tidak valid ditolak (`checkValidity() = false`), dan percobaan masuk dengan kredensial tidak terdaftar menampilkan pesan aman: *"Email atau password salah. Silakan periksa kembali."*
- **Status:** **PASS**

![Validasi Login Aman](./screenshots/w6_06_login_validation.png)

---

### TC-06 — Proteksi Rute Privat / RBAC Server-Side Redirect
- **Tujuan:** Memastikan seluruh area privat tidak dapat dibuka oleh pengunjung anonim dan dialihkan secara server-side (`proxy.ts` + `requireRole`) ke halaman `/login` dengan parameter `redirect` yang aman.
- **Hasil Aktual:**
  - `/admin` &rarr; `307 Redirect` ke `/login?redirect=%2Fadmin`
  - `/seller` &rarr; `307 Redirect` ke `/login?redirect=%2Fseller`
  - `/buyer` &rarr; `307 Redirect` ke `/login?redirect=%2Fbuyer`
  - `/courier` &rarr; `307 Redirect` ke `/login?redirect=%2Fcourier`
- **Status:** **PASS**

![Proteksi Rute Privat Redirect Login](./screenshots/w6_07_rbac_redirect_login.png)

---

### TC-07 — Penolakan Akses Role Tidak Sah (`/unauthorized`)
- **Tujuan:** Memastikan pengguna yang sudah login namun mencoba membuka area milik role lain (misalnya `buyer` mencoba mengakses `/admin`) ditolak dengan halaman **Status 403 • Akses Tidak Diizinkan** yang informatif.
- **Hasil Aktual:** Halaman menampilkan rincian verifikasi otorisasi sisi server (`Role Akun Anda Saat Ini: BUYER`, `Role yang Dibutuhkan: ADMIN`, metode `Server-Side Guard & Supabase SSR (Fail-Closed)`).
- **Status:** **PASS**

![Halaman Unauthorized 403](./screenshots/w6_08_unauthorized_403.png)

---

### TC-08 — Audit Stabilitas Runtime & Keamanan Integrasi
- **Hasil Verifikasi:**
  - React Hydration Mismatch (`#418`): **Tidak ditemukan (`false`)**
  - Supabase Realtime Error (`cannot add postgres_changes` / `%0A` key leak): **Tidak ditemukan (`false`)**
  - Konfigurasi `next/image` untuk Supabase Storage (`*.supabase.co`): **Aktif di `next.config.ts`**
  - Parameter RPC Admin (`cancel_order_atomic` & `update_order_status`): **Terverifikasi sesuai skema migrasi PostgreSQL** (`p_reason`, `p_target_status`)
  - Perlindungan eskalasi role: `REVOKE UPDATE (role) ON public.users` aktif + pencegahan *self-demotion* admin di `app/admin/actions.ts`.
- **Status:** **PASS**

---

## 4. Matriks Verifikasi Alur Terotentikasi (Role Admin, Seller, Buyer, Courier)

> **Catatan Pengambilan Screenshot Terotentikasi:** Karena kredensial akun tidak disimpan di dalam kode sumber (prinsip keamanan), pengambilan bukti screenshot langsung dari halaman terotentikasi (`/admin`, `/seller`, `/buyer`, `/courier`) dapat dijalankan otomatis menggunakan skrip bantu `tests/capture_authenticated_docs.mjs` setelah pengguna login di browser lokal.

| ID | Modul / Rute | Skenario Pengujian | Mekanisme Terverifikasi di Kode & Database |
|---|---|---|---|
| **TC-09** | `/admin` (Tab Ringkasan) | Statistik total pengguna, seller, peternak, listing pakan, pesanan, volume pakan diselamatkan (kg), & kronologi aktivitas sistem real-time | `app/admin/page.tsx` + `AdminDashboardClient.tsx` |
| **TC-10** | `/admin` (Tab Pengguna) | Pencarian, filter role, modal detail akun, proteksi self-demotion admin | `app/admin/actions.ts` (`updateUserRoleAction`) |
| **TC-11** | `/admin` (Tab Bahan Pakan) | Tabel seluruh listing + gambar Supabase Storage, toggle status (`Tersedia` ↔ `Habis`), hapus listing dengan dialog konfirmasi | `updateFoodStatusAdminAction`, `deleteFoodListingAdminAction`, `next.config.ts` |
| **TC-12** | `/admin` (Tab Pesanan) | Daftar seluruh pesanan, rincian item, ubah status (`confirmed` / `completed` / `cancelled` + restock otomatis) | `updateOrderStatusAdminAction` &rarr; RPC `update_order_status` & `cancel_order_atomic` |
| **TC-13** | `/seller` | Profil toko & validasi GPS wajib sebelum publikasi pakan, CRUD bahan pakan, manajemen pesanan masuk | `app/seller/page.tsx`, `app/seller/actions.ts`, `SellerOrdersManager.tsx` |
| **TC-14** | `/buyer` | Riwayat permohonan bahan pakan, tampilan titik jemput toko seller + Google Maps, pembatalan pesanan `pending` | `app/buyer/page.tsx`, `BuyerOrdersClient.tsx`, `getBuyerOrdersAction` |
| **TC-15** | `/courier` | Pengaturan GPS kurir, daftar tugas delivery aktif (`confirmed`) & selesai (`completed`), navigasi 2 titik (sumber bahan &rarr; kandang) | `app/courier/page.tsx`, `CourierDashboardClient.tsx` |

---

## 5. Cara Mengambil Screenshot Dashboard Terotentikasi Secara Otomatis (Opsional)

Untuk melengkapi lampiran gambar bagian `/admin` (4 tab), `/seller`, `/buyer`, dan `/courier` tanpa perlu mengambil screenshot manual satu per satu:

1. Pastikan server lokal berjalan (`npm run dev`).
2. Jalankan perintah berikut:
   ```bash
   node tests/capture_authenticated_docs.mjs
   ```
3. Login 1 kali menggunakan akun **Admin** di jendela browser yang terbuka otomatis.
4. Skrip akan otomatis mengunjungi dan memotret seluruh tab `/admin`, `/seller`, `/buyer`, `/courier`, dan `/food/9` lalu menyimpannya ke folder `docs/screenshots/`.
