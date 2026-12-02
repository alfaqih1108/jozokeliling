# Panduan Deploy ke Vercel — JOZO COFFEE ROASTER (SISTEM JOLING)

Aplikasi ini sudah siap dijalankan secara lokal menggunakan SQLite (`dev.db`). Untuk men-deploy ke **Vercel Serverless** agar data transaksi, akun, stok harian gerobak, dan foto produk/QRIS tersimpan permanen:

## 1. Siapkan Database PostgreSQL (Wajib untuk Vercel)
Vercel menggunakan sistem file *ephemeral* sehingga SQLite (`file:./dev.db`) akan ter-reset tiap kali deploy atau *cold start*. Gunakan layanan PostgreSQL gratis/terkelola seperti **Neon**, **Supabase**, atau **Vercel Postgres**.

Pada `prisma/schema.prisma`, ubah bagian `datasource db`:
```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```
> **Catatan Upload Foto:** Foto menu dan foto QRIS statis sudah dikompres otomatis menjadi Data URL di database, sehingga **tidak membutuhkan storage disk lokal** dan langsung aman di Vercel.

## 2. Set Environment Variables di Project Vercel
Tambahkan variabel berikut di **Vercel Project Settings -> Environment Variables**:
- `DATABASE_URL`: Connection string PostgreSQL Anda (cth: `postgresql://user:pass@host/db?sslmode=require`)
- `AUTH_SECRET`: String acak minimal 32 karakter
- `TRACKING_INGEST_KEY`: Key rahasia untuk endpoint GPS perangkat fisik (`/api/tracking/ingest`)

## 3. Push Schema & Seed Awal
Jalankan sekali dari terminal lokal dengan `DATABASE_URL` mengarah ke PostgreSQL produksi:
```bash
npx prisma db push
npx prisma db seed
```

## 4. Deploy ke Vercel
- Hubungkan repositori GitHub proyek ini melalui dashboard [Vercel](https://vercel.com/new), atau
- Pasang Vercel CLI (`npm i -g vercel`) lalu jalankan `vercel --prod`.
