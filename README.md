# Salonku — Kasir Salon & Komisi Terapis

Aplikasi kasir salon yang simpel untuk usaha kecil. Setiap layanan dicatat bersama **nama terapis** yang mengerjakannya, lalu komisinya dihitung otomatis dan langsung ikut mengurangi laba di laporan.

Dibuat dari project Tokoku (React + Vite). Tidak butuh server: semua data tersimpan di browser (localStorage), jadi bisa langsung dipakai sebagai demo di Vercel.

## Fitur

| Menu | Isi |
| --- | --- |
| **Dashboard** | Penjualan, biaya, laba bersih hari ini / bulan ini, per salon, transaksi terbaru (dengan nama terapis), produk hampir habis |
| **Layanan & Produk** | Daftar layanan (potong, creambath, facial, nail, spa, dll.) dan produk jual. Layanan tidak dihitung stoknya |
| **Stok Produk** | Stok produk per salon, tanda "perlu restok", stok awal / koreksi, ekspor Excel |
| **Pembelian Produk** | Belanja produk dari pemasok; stok bertambah & harga modal tersimpan otomatis |
| **Kasir Salon** | Transaksi per pelanggan: pilih layanan/produk + **terapis per item**, diskon, metode bayar (Tunai/QRIS/Transfer/E-Wallet), nota struk, faktur A4, kirim nota ke WhatsApp, ekspor Excel |
| **Biaya Operasional** | Sewa, listrik, gaji kasir, laundry handuk, bahan habis pakai, promosi, dll. |
| **Terapis & Komisi** | Data terapis (nama, keahlian, WA, salon), persen komisi layanan & produk, rekap komisi per periode: jumlah layanan, pelanggan, omzet, komisi. Ekspor Excel |
| **Laporan Keuangan** | Laba rugi: penjualan − komisi terapis − modal produk & bahan − biaya. Grafik harian, komisi per terapis, layanan terlaris & paling untung, per kategori, per metode bayar, per salon. Cetak/PDF & ekspor Excel |
| **Salon & Data** | Kelola cabang salon, backup & pulihkan data (JSON), isi ulang data contoh, mulai dari nol |
| **Kelola User** | Admin/pemilik dan kasir per salon |

### Cara hitung komisi

- Terapis punya dua persen komisi: **layanan** (mis. 35%) dan **jual produk** (mis. 10%).
- Komisi = harga item setelah diskon × persen komisi terapis saat transaksi dicatat.
- Layanan **wajib** dipilih terapisnya; produk boleh tanpa terapis (tanpa komisi).
- Mengubah persen komisi hanya berlaku untuk transaksi berikutnya.
- Komisi tidak perlu dicatat lagi di menu Biaya karena sudah dihitung dari transaksi kasir.

### Batas demo

Setiap menu bisa menambah maksimal 50 data baru (data contoh tidak dihitung). Ubah `DEMO_LIMIT` di `src/services/demo.js`.

## Akun demo

| Peran | Email | Kata sandi |
| --- | --- | --- |
| Admin / pemilik | admin@salonku.id | admin123 |
| Kasir Salonku Pusat | kasir@salonku.id | kasir123 |
| Kasir Salonku Cikarang | cabang@salonku.id | kasir123 |

Kasir hanya melihat salonnya sendiri (hari ini) dan memilih terapis dari salonnya.

## Menjalankan

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # hasil di folder dist
```

Saat `npm run dev`, gambar yang diupload disimpan ke `public/uploads/`. Saat online di Vercel, gambar dikecilkan lalu disimpan di data browser.

## Deploy ke Vercel

1. Push folder ini ke repository GitHub baru (mis. `salonku`).
2. Di Vercel: **Add New → Project → Import** repository tersebut.
3. Framework: Vite (otomatis). Build command `npm run build`, output `dist`.
4. `vercel.json` sudah berisi rewrite supaya halaman seperti `/admin/terapis` bisa dibuka langsung.

## Mengubah isi

- Nama aplikasi, kategori layanan, satuan, metode bayar, kategori biaya: `src/constants.js`
- Data contoh (salon, terapis, layanan, harga): `src/services/db.js`
- Warna tema: `src/tokoku.css` (variabel `--tk-*`)
- Logo & ikon: `public/logo-salonku.png`, `public/favicon.*`, `public/icons/`
