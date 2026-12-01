// tests/integration_e2e.mjs
import test from "node:test";
import assert from "node:assert/strict";

const BASE_URL = "http://localhost:3000";

test("E2E Integration: 1. Katalog publik memuat bahan pakan aktual dari Supabase", async () => {
  const res = await fetch(`${BASE_URL}/`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes("Food Rescue"), "Halaman memuat branding Food Rescue");
  assert.ok(html.includes("Katalog Bahan Pakan") || html.includes("Pakan"), "Katalog pakan ditampilkan");
});

test("E2E Integration: 2. Detail bahan pakan (/food/[id]) mengembalikan data valid", async () => {
  const res = await fetch(`${BASE_URL}/food/9`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes("farhad store"), "Profil penjual farhad store tampil");
  assert.ok(html.includes("testingggg"), "Alamat penjemputan tampil");
  assert.ok(html.includes("google.com/maps"), "Tautan Google Maps tersedia");
});

test("E2E Integration: 3. Halaman rute privat melindungi akses anonim dengan 307 Redirect", async () => {
  const routes = ["/admin", "/seller", "/buyer", "/courier"];
  for (const r of routes) {
    const res = await fetch(`${BASE_URL}${r}`, { redirect: "manual" });
    assert.ok(
      [302, 303, 307, 308].includes(res.status),
      `Rute ${r} harus mengalihkan pengguna anonim, status: ${res.status}`
    );
    const loc = res.headers.get("location");
    assert.ok(loc && loc.includes("/login"), `Rute ${r} harus mengarah ke /login`);
  }
});

test("E2E Integration: 4. Autentikasi dan form otorisasi login & register siap melayani seluruh role", async () => {
  const loginRes = await fetch(`${BASE_URL}/login`);
  assert.equal(loginRes.status, 200);
  const loginHtml = await loginRes.text();
  assert.ok(loginHtml.includes("Email"), "Form login memiliki field email");
  assert.ok(loginHtml.includes("Password"), "Form login memiliki field password");

  const regRes = await fetch(`${BASE_URL}/register?role=seller`);
  assert.equal(regRes.status, 200);
  const regHtml = await regRes.text();
  assert.ok(regHtml.includes("Daftar Akun Baru"), "Form registrasi aktif");
  assert.ok(regHtml.includes("seller") || regHtml.includes("buyer"), "Opsi peran tersedia");
});

test("E2E Integration: 5. Matriks Halaman Unauthorized (/unauthorized) menangani pelanggaran role", async () => {
  const res = await fetch(`${BASE_URL}/unauthorized?required=admin&current=buyer`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes("Akses Ditolak") || html.includes("Otorisasi"), "Pemberitahuan akses ditolak muncul");
});
