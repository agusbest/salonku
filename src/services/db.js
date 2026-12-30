/*
|--------------------------------------------------------------------------
| Database lokal Salonku (localStorage)
|--------------------------------------------------------------------------
| Semua data (salon, user, terapis, layanan, stok, transaksi, biaya)
| disimpan di browser. Tidak butuh server, jadi bisa langsung di-deploy
| ke Vercel sebagai demo. Data contoh dibuat otomatis saat pertama dibuka
| dan bisa di-reset dari menu Pengaturan > Toko.
*/

import { todayJakarta } from '../utils';

const DB_KEY = 'salonku_db_v1';

let cache = null;

/* ----------------------------- Helper ----------------------------- */

export const nowIso = () => new Date().toISOString();

export const addDays = (ymd, n) => {
    const d = new Date(`${ymd}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
};

// Angka acak yang selalu sama setiap reset (data demo konsisten)
function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

/* --------------------------- Data contoh --------------------------- */

const TOKOS = [
    { id: 2, nama: 'Salonku Pusat', kode: 'SL1', jenis: 'toko', alamat: 'Jl. Kenanga No. 12, Bekasi', telepon: '081234567891', catatan_nota: 'Terima kasih sudah mempercayakan perawatan Anda pada kami. Sampai jumpa lagi!', is_active: true },
    { id: 3, nama: 'Salonku Cikarang', kode: 'SL2', jenis: 'toko', alamat: 'Ruko Mega Mall Blok B-7, Cikarang', telepon: '081234567892', catatan_nota: 'Booking via WhatsApp agar tidak menunggu.', is_active: true },
];

const USERS = [
    { id: 1, name: 'Admin Salonku', email: 'admin@salonku.id', password: 'admin123', role: 'admin', toko_id: 2, is_active: true },
    { id: 2, name: 'Nadia Kasir', email: 'kasir@salonku.id', password: 'kasir123', role: 'karyawan', toko_id: 2, is_active: true },
    { id: 3, name: 'Wulan Kasir', email: 'cabang@salonku.id', password: 'kasir123', role: 'karyawan', toko_id: 3, is_active: true },
];

// [nama, keahlian, toko, komisi layanan %, komisi produk %, telepon]
const TERAPIS = [
    ['Rina', 'Hair stylist senior', 2, 40, 10, '081311110001'],
    ['Maya', 'Hair stylist & coloring', 2, 35, 10, '081311110002'],
    ['Dewi', 'Facial & spa', 2, 35, 10, '081311110003'],
    ['Putri', 'Nail art & refleksi', 2, 30, 10, '081311110004'],
    ['Sinta', 'Hair stylist', 3, 35, 10, '081311110005'],
    ['Lia', 'Facial, spa & refleksi', 3, 30, 10, '081311110006'],
    ['Ayu', 'Junior stylist', 3, 25, 10, '081311110007'],
];

// [nama, kategori, satuan, modal/bahan, harga, stok minimum, gambar, bobot laku, durasi (menit), ingatkan kembali (hari)]
const BARANGS = [
    ['Potong Rambut Wanita', 'Potong & Styling', 'Kali', 3000, 55000, 0, 'potong', 6, 45, 42],
    ['Potong Rambut Pria', 'Potong & Styling', 'Kali', 2000, 35000, 0, 'potong-pria', 4, 30, 28],
    ['Blow Dry / Catok', 'Potong & Styling', 'Kali', 5000, 45000, 0, 'blow', 3, 30, 0],
    ['Creambath', 'Perawatan Rambut', 'Kali', 15000, 75000, 0, 'creambath', 5, 60, 30],
    ['Hair Mask Keratin', 'Perawatan Rambut', 'Kali', 25000, 110000, 0, 'hairmask', 2, 60, 30],
    ['Smoothing', 'Perawatan Rambut', 'Kali', 110000, 350000, 0, 'smoothing', 1, 180, 120],
    ['Hair Coloring', 'Warna Rambut', 'Kali', 70000, 250000, 0, 'coloring', 1, 120, 60],
    ['Facial Basic', 'Wajah', 'Kali', 20000, 85000, 0, 'facial', 3, 60, 28],
    ['Totok Wajah', 'Wajah', 'Kali', 4000, 50000, 0, 'totok', 2, 30, 21],
    ['Manicure', 'Tangan & Kaki', 'Kali', 8000, 50000, 0, 'manicure', 2, 45, 21],
    ['Pedicure', 'Tangan & Kaki', 'Kali', 10000, 60000, 0, 'pedicure', 2, 45, 21],
    ['Refleksi 60 Menit', 'Spa & Pijat', 'Kali', 5000, 90000, 0, 'refleksi', 2, 60, 14],
    ['Body Spa & Lulur', 'Spa & Pijat', 'Kali', 25000, 150000, 0, 'spa', 1, 90, 30],
    ['Shampoo Keratin 250 ml', 'Produk', 'Botol', 38000, 55000, 5, 'shampoo', 1, 0, 0],
    ['Hair Vitamin isi 6', 'Produk', 'Pack', 9000, 15000, 10, 'vitamin', 2, 0, 0],
    ['Serum Rambut 100 ml', 'Produk', 'Botol', 42000, 65000, 4, 'serum', 1, 0, 0],
    ['Masker Wajah Sheet', 'Produk', 'Pcs', 6000, 12000, 12, 'masker', 1, 0, 0],
];

// Siapa saja yang biasa mengerjakan tiap kategori (nama terapis)
const AHLI = {
    'Potong & Styling': ['Rina', 'Maya', 'Sinta', 'Ayu'],
    'Perawatan Rambut': ['Rina', 'Maya', 'Dewi', 'Sinta', 'Ayu', 'Lia'],
    'Warna Rambut': ['Maya', 'Rina', 'Sinta'],
    Wajah: ['Dewi', 'Lia'],
    'Tangan & Kaki': ['Putri', 'Lia', 'Ayu'],
    'Spa & Pijat': ['Dewi', 'Putri', 'Lia'],
};

// [nama, WA, salon langganan, catatan, seberapa sering datang (bobot)]
const PELANGGAN = [
    ['Bu Ratna Sari', '081290001001', 2, 'Suka creambath ginseng, kulit kepala sensitif', 5],
    ['Mbak Dewi Anggraini', '081290001002', 2, '', 4],
    ['Kak Nisa Putri', '081290001003', 2, 'Alergi cat rambut merek tertentu, tanya dulu', 3],
    ['Bu Siti Aminah', '081290001004', 2, 'Hijab, minta ruang tertutup', 4],
    ['Mbak Tari Wulandari', '081290001005', 2, '', 3],
    ['Bu Lestari', '081290001006', 2, 'Langganan refleksi tiap 2 minggu', 4],
    ['Kak Amelia', '081290001007', 2, '', 2],
    ['Pak Joko Santoso', '081290001008', 2, 'Potong pendek, tipis samping', 3],
    ['Mas Bayu Pratama', '081290001009', 2, '', 2],
    ['Bu Yanti Kusuma', '081290001010', 2, 'Smoothing tiap 4 bulan', 2],
    ['Mbak Ika Rahayu', '081290001011', 2, '', 2],
    ['Kak Sasa Aulia', '081290001012', 2, 'Nail art warna nude', 3],
    ['Bu Herlina', '081290001013', 2, '', 1],
    ['Mbak Fitri Handayani', '081290001014', 2, '', 2],
    ['Kak Vina Oktaviani', '081290001015', 2, '', 1],
    ['Bu Rosa Damayanti', '081290001016', 2, 'Facial kulit berminyak', 2],
    ['Pak Hendra Wijaya', '081290001017', 2, '', 1],
    ['Mbak Laras Ayu', '081290001018', 2, '', 1],
    ['Bu Wati Suryani', '081290002001', 3, 'Suka refleksi + lulur', 4],
    ['Mbak Indah Permata', '081290002002', 3, '', 3],
    ['Kak Rara Salsabila', '081290002003', 3, 'Manicure-pedicure bareng', 3],
    ['Bu Endang Lestari', '081290002004', 3, '', 2],
    ['Mbak Novi Andriani', '081290002005', 3, 'Kulit sensitif, facial tanpa scrub', 3],
    ['Kak Tiara Maharani', '081290002006', 3, '', 2],
    ['Pak Agus Setiawan', '081290002007', 3, '', 2],
    ['Bu Sri Mulyani', '081290002008', 3, '', 2],
    ['Mbak Desi Ratnasari', '081290002009', 3, '', 1],
    ['Kak Mega Puspita', '081290002010', 3, '', 1],
    ['Bu Yuli Astuti', '081290002011', 3, '', 1],
    ['Mbak Putri Rahmawati', '081290002012', 3, '', 1],
];
const PEMASOK = ['CV Beauty Supply', 'Toko Kosmetik Makmur', 'PT Salon Pro Distribusi'];
const METODE = ['Tunai', 'Tunai', 'QRIS', 'QRIS', 'Transfer', 'E-Wallet'];

const pad = (n, w = 3) => String(n).padStart(w, '0');

function seedDb() {
    const rand = rng(20261230);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    const randInt = (a, b) => a + Math.floor(rand() * (b - a + 1));

    const today = todayJakarta();
    const HARI = 60;
    const start = addDays(today, -HARI);
    const created = `${start}T01:00:00.000Z`;

    const db = {
        version: 1,
        seq: { toko: 3, user: 3, barang: 0, transaksi: 0, kirim: 0, biaya: 0, terapis: 0, pelanggan: 0, booking: 0, pengingat: 0 },
        tokos: TOKOS.map((t) => ({ ...t, created_at: created })),
        users: USERS.map((u) => ({ ...u, created_at: created })),
        terapis: [],
        pelanggans: [],
        bookings: [],
        pengingats: [],
        pengaturan: {},
        barangs: [],
        stok: {},
        transaksis: [],
        kirims: [],
        biayas: [],
    };

    TERAPIS.forEach(([nama, keahlian, toko_id, komisi_layanan, komisi_produk, telepon]) => {
        db.terapis.push({ id: ++db.seq.terapis, nama, keahlian, toko_id, komisi_layanan, komisi_produk, telepon, is_active: true, created_at: created });
    });

    // Ulang tahun: dua pelanggan sengaja berulang tahun minggu ini supaya pengingat ulang tahun terlihat
    const [ty, tm, td] = today.split('-').map(Number);
    PELANGGAN.forEach(([nama, telepon, toko_id, catatan], idx) => {
        let lahir = '';
        if (idx === 0 || idx === 19) {
            const d = new Date(Date.UTC(ty, tm - 1, td + (idx === 0 ? 2 : 5)));
            lahir = `${1985 + idx}-${pad(d.getUTCMonth() + 1, 2)}-${pad(d.getUTCDate(), 2)}`;
        } else if (idx % 3 === 0) {
            lahir = `${1980 + (idx % 20)}-${pad(((idx * 5) % 12) + 1, 2)}-${pad(((idx * 7) % 27) + 1, 2)}`;
        }
        db.pelanggans.push({ id: ++db.seq.pelanggan, nama, telepon, toko_id, tanggal_lahir: lahir, catatan, created_at: created });
    });

    BARANGS.forEach(([nama, kategori, satuan, beli, jual, min, img, , durasi, ingat]) => {
        const id = ++db.seq.barang;
        db.barangs.push({
            id,
            nama,
            kategori,
            kondisi: satuan,
            durasi_menit: durasi,
            ingat_hari: ingat,
            harga_beli_terakhir: beli,
            harga_jual_terakhir: jual,
            stok_minimum: min,
            is_active: true,
            gambar: `/images/produk/${img}.svg`,
            created_at: created,
        });
        db.stok[id] = { 2: 0, 3: 0 };
    });

    const produk = db.barangs.filter((b) => b.kategori === 'Produk');
    const kodeCount = {};
    const nextKode = (prefix, tanggal) => {
        const key = `${prefix}${tanggal}`;
        kodeCount[key] = (kodeCount[key] || 0) + 1;
        return `${prefix}-${tanggal.replace(/-/g, '').slice(2)}-${pad(kodeCount[key])}`;
    };
    const jam = (tanggal, h, m) => new Date(`${tanggal}T${pad(h, 2)}:${pad(m, 2)}:00+07:00`).toISOString();

    const addTrx = (trx) => {
        const subtotal = trx.items.reduce((s, i) => s + i.qty * i.harga, 0);
        const diskon = Math.min(trx.diskon || 0, subtotal);
        const faktor = subtotal ? (subtotal - diskon) / subtotal : 1;
        trx.items.forEach((i) => {
            const t = db.terapis.find((x) => x.id === i.terapis_id);
            if (!t) return;
            i.komisi_persen = i.kategori === 'Produk' ? t.komisi_produk : t.komisi_layanan;
            i.komisi = Math.round((i.qty * i.harga * faktor * i.komisi_persen) / 100);
        });
        db.transaksis.push({
            id: ++db.seq.transaksi,
            kode: nextKode(trx.jenis === 'penjualan' ? 'JL' : 'BL', trx.tanggal),
            pihak_kontak: '',
            catatan: '',
            ...trx,
            subtotal,
            diskon,
            total: subtotal - diskon,
        });
    };

    // Stok awal produk di tiap salon
    produk.forEach((b) => {
        db.stok[b.id][2] = randInt(18, 30);
        db.stok[b.id][3] = randInt(12, 22);
    });

    const weighted = db.barangs.flatMap((b, idx) => Array(BARANGS[idx][7]).fill(b));

    // Jadwal kunjungan pelanggan langganan: makin sering (bobot) makin pendek jaraknya.
    // Sebagian pelanggan berhenti datang supaya status "jarang datang" & pengingat terlihat.
    const layananW = weighted.filter((b) => b.kategori !== 'Produk');
    const fav = {};
    const rencana = {};
    const lama = [];
    db.pelanggans.forEach((p, idx) => {
        const tim = db.terapis.filter((t) => t.toko_id === p.toko_id);
        const pria = /^(Pak|Mas)\b/.test(p.nama);
        const cocok = pria ? layananW.filter((b) => ['Potong Rambut Pria', 'Creambath', 'Refleksi 60 Menit', 'Totok Wajah'].includes(b.nama)) : layananW.filter((b) => b.nama !== 'Potong Rambut Pria');
        fav[p.id] = { layanan: [pick(cocok), pick(cocok)], terapis: pick(tim) };
        const interval = { 5: 14, 4: 21, 3: 28, 2: 38, 1: 50 }[PELANGGAN[idx][4]];
        // idx % 10 === 9: sudah lama tidak datang (kunjungan terakhir > 3 bulan lalu)
        const berhenti = idx % 10 === 9 ? -1 : idx % 5 === 4 ? randInt(4, 18) : HARI;
        if (berhenti < 0) lama.push(p);
        for (let d = randInt(0, interval - 1); d <= berhenti; d += interval + randInt(-3, 3)) {
            (rencana[d] = rencana[d] || []).push(p);
        }
    });

    for (let d = 0; d <= HARI; d += 1) {
        const tanggal = addDays(start, d);
        const isToday = d === HARI;
        const nowHour = isToday ? Math.max(10, new Date(Date.now() + 7 * 3600e3).getUTCHours()) : 21;
        const weekend = [0, 6].includes(new Date(`${tanggal}T00:00:00Z`).getUTCDay());

        // Belanja produk ke pemasok seminggu sekali bila menipis
        if (d % 7 === 2) {
            [2, 3].forEach((tokoId) => {
                const items = produk.filter((b) => db.stok[b.id][tokoId] < 15).map((b) => ({ b, qty: randInt(12, 20) }));
                if (!items.length) return;
                addTrx({
                    jenis: 'pembelian',
                    toko_id: tokoId,
                    user_id: 1,
                    tanggal,
                    pihak_nama: pick(PEMASOK),
                    metode_bayar: 'Transfer',
                    items: items.map(({ b, qty }) => {
                        db.stok[b.id][tokoId] += qty;
                        return { barang_id: b.id, nama: b.nama, kategori: b.kategori, kondisi: b.kondisi, qty, harga: b.harga_beli_terakhir, modal: b.harga_beli_terakhir };
                    }),
                    created_at: jam(tanggal, 9, randInt(0, 30)),
                });
            });
        }

        // Pelanggan harian: pelanggan langganan sesuai jadwal kunjungannya + pelanggan umum (walk-in)
        [2, 3].forEach((tokoId) => {
            const tim = db.terapis.filter((t) => t.toko_id === tokoId);
            const walkIn = (tokoId === 2 ? randInt(5, 8) : randInt(3, 6)) + (weekend ? 2 : 0);
            const tamu = [...(rencana[d] || []).filter((p) => p.toko_id === tokoId), ...Array(walkIn).fill(null)].sort(() => rand() - 0.5);
            tamu.forEach((p, n) => {
                const h = 9 + Math.floor((n / tamu.length) * 11);
                if (isToday && h > nowHour) return;
                const pilihan = p ? [pick(fav[p.id].layanan), ...(rand() < 0.3 ? [pick(produk)] : [])] : Array.from({ length: rand() < 0.65 ? 1 : randInt(2, 3) }, () => pick(weighted));
                const chosen = new Set();
                const items = [];
                pilihan.forEach((b) => {
                    if (chosen.has(b.id)) return;
                    chosen.add(b.id);
                    const isProduk = b.kategori === 'Produk';
                    if (isProduk && db.stok[b.id][tokoId] <= 0) return;
                    const ahli = tim.filter((t) => (AHLI[b.kategori] || []).includes(t.nama));
                    let terapis = isProduk ? (rand() < 0.6 ? pick(tim) : null) : pick(ahli.length ? ahli : tim);
                    // Pelanggan langganan biasanya minta terapis yang sama
                    if (p && !isProduk && ahli.some((t) => t.id === fav[p.id].terapis?.id) && rand() < 0.8) terapis = fav[p.id].terapis;
                    if (isProduk) db.stok[b.id][tokoId] -= 1;
                    items.push({
                        barang_id: b.id,
                        nama: b.nama,
                        kategori: b.kategori,
                        kondisi: b.kondisi,
                        qty: 1,
                        harga: b.harga_jual_terakhir,
                        modal: b.harga_beli_terakhir,
                        terapis_id: terapis?.id || null,
                        terapis_nama: terapis?.nama || '',
                    });
                });
                if (!items.length) return;
                addTrx({
                    jenis: 'penjualan',
                    toko_id: tokoId,
                    user_id: tokoId === 2 ? 2 : 3,
                    tanggal,
                    ...(p ? { pelanggan_id: p.id, pihak_nama: p.nama, pihak_kontak: p.telepon } : { pelanggan_id: null, pihak_nama: 'Pelanggan Umum' }),
                    metode_bayar: pick(METODE),
                    diskon: rand() < 0.07 ? 5000 * randInt(1, 3) : 0,
                    items,
                    created_at: jam(tanggal, h, randInt(0, 59)),
                });
            });
        });

        // Biaya operasional
        const [, , dd] = tanggal.split('-').map(Number);
        const biaya = (toko_id, kategori, keterangan, jumlah, metode = 'Transfer') => {
            const id = ++db.seq.biaya;
            db.biayas.push({
                id,
                kode: `BY-${tanggal.replace(/-/g, '').slice(2)}-${pad(id)}`,
                tanggal,
                toko_id,
                kategori,
                keterangan,
                jumlah,
                metode_bayar: metode,
                bukti: '',
                user_id: 1,
                created_at: jam(tanggal, 10, randInt(0, 59)),
            });
        };
        if (dd === 1) {
            biaya(2, 'Sewa Tempat', 'Sewa ruko salon bulanan', 3000000);
            biaya(3, 'Sewa Tempat', 'Sewa kios mall bulanan', 2000000);
        }
        if (dd === 5) {
            biaya(2, 'Listrik & Air', 'Token listrik, AC & PDAM', randInt(65, 80) * 10000);
            biaya(3, 'Listrik & Air', 'Listrik & air (service charge mall)', randInt(40, 50) * 10000);
            biaya(null, 'Internet & Pulsa', 'Wifi salon & pulsa admin', 300000);
        }
        if (dd === 25) {
            biaya(2, 'Gaji Karyawan', 'Gaji pokok kasir (Nadia)', 2200000);
            biaya(3, 'Gaji Karyawan', 'Gaji pokok kasir (Wulan)', 2000000);
        }
        if (d % 7 === 3) {
            biaya(pick([2, 3]), 'Laundry & Kebersihan', 'Laundry handuk & kain', randInt(15, 25) * 10000, 'Tunai');
        }
        if (d % 10 === 6) {
            biaya(pick([2, 3]), 'Bahan Habis Pakai', 'Kapas, masker kertas, sarung tangan', randInt(10, 18) * 10000, 'Tunai');
        }
        if (d % 30 === 12) {
            biaya(null, 'Promosi & Iklan', 'Iklan Instagram & brosur promo', 350000);
        }
    }

    // Pelanggan lama yang sudah > 3 bulan tidak datang
    lama.forEach((p) => {
        const b = pick(fav[p.id].layanan);
        const t = fav[p.id].terapis;
        const tanggal = addDays(start, -randInt(35, 70));
        addTrx({
            jenis: 'penjualan',
            toko_id: p.toko_id,
            user_id: p.toko_id === 2 ? 2 : 3,
            tanggal,
            pelanggan_id: p.id,
            pihak_nama: p.nama,
            pihak_kontak: p.telepon,
            metode_bayar: 'Tunai',
            items: [{ barang_id: b.id, nama: b.nama, kategori: b.kategori, kondisi: b.kondisi, qty: 1, harga: b.harga_jual_terakhir, modal: b.harga_beli_terakhir, terapis_id: t.id, terapis_nama: t.nama }],
            created_at: jam(tanggal, 14, randInt(0, 59)),
        });
    });

    // Booking: 7 hari terakhir (selesai / batal / tidak datang) dan 7 hari ke depan (dijadwalkan)
    const layanan = db.barangs.filter((b) => b.kategori !== 'Produk');
    const nowJam = Math.max(9, new Date(Date.now() + 7 * 3600e3).getUTCHours());
    for (let d = -7; d <= 7; d += 1) {
        const tanggal = addDays(today, d);
        [2, 3].forEach((tokoId) => {
            const tim = db.terapis.filter((t) => t.toko_id === tokoId);
            const sibuk = {};
            const jumlah = d < 0 ? randInt(2, 3) : tokoId === 2 ? randInt(2, 4) : randInt(1, 3);
            // Booking ke depan hanya dari sebagian pelanggan, sisanya masuk daftar pengingat
            const pool = db.pelanggans.filter((x, idx) => x.toko_id === tokoId && (d < 0 || (idx % 2 === 0 && idx % 5 !== 4)));
            for (let n = 0; n < jumlah; n += 1) {
                const b = pick(layanan);
                const ahli = tim.filter((t) => (AHLI[b.kategori] || []).includes(t.nama));
                const t = pick(ahli.length ? ahli : tim);
                const durasi = b.durasi_menit || 60;
                const mulaiMin = d === 0 ? Math.max(10, nowJam + 1) : 10;
                const jamMulai = randInt(mulaiMin, 19);
                const menit = jamMulai * 60 + (rand() < 0.5 ? 0 : 30);
                if (menit + durasi > 21 * 60) continue;
                const slot = sibuk[t.id] || (sibuk[t.id] = []);
                if (slot.some(([a, z]) => menit < z && a < menit + durasi)) continue;
                slot.push([menit, menit + durasi]);
                const p = pick(pool);
                const status = d < 0 ? pick(['selesai', 'selesai', 'selesai', 'batal', 'tidak_datang']) : 'dijadwalkan';
                const id = ++db.seq.booking;
                db.bookings.push({
                    id,
                    kode: `BK-${tanggal.replace(/-/g, '').slice(2)}-${pad(id)}`,
                    toko_id: tokoId,
                    pelanggan_id: p.id,
                    pelanggan_nama: p.nama,
                    telepon: p.telepon,
                    tanggal,
                    jam: `${pad(Math.floor(menit / 60), 2)}:${pad(menit % 60, 2)}`,
                    durasi,
                    items: [{ barang_id: b.id, nama: b.nama, kategori: b.kategori, kondisi: b.kondisi, harga: b.harga_jual_terakhir, durasi, terapis_id: t.id, terapis_nama: t.nama }],
                    catatan: rand() < 0.2 ? 'Minta terapis yang sama seperti kemarin' : '',
                    status,
                    sumber: pick(['WhatsApp', 'WhatsApp', 'Telepon', 'Datang langsung', 'Instagram']),
                    user_id: tokoId === 2 ? 2 : 3,
                    created_at: jam(addDays(tanggal, -randInt(1, 4)), 11, randInt(0, 59)),
                });
            }
        });
    }

    // Beberapa produk sengaja menipis supaya fitur "hampir habis" terlihat
    const tipis = [[15, 3, 3], [17, 2, 4], [14, 3, 0]];
    tipis.forEach(([barangId, tokoId, qty]) => {
        if (db.stok[barangId]) db.stok[barangId][tokoId] = qty;
    });

    tandaiAwalDemo(db);
    return db;
}

/* ----------------------------- Akses DB ----------------------------- */

// Nomor terakhir saat demo dimulai; data dengan nomor di atasnya dihitung sebagai data baru.
// Data lama / backup tanpa tabel terapis
function lengkapiData(data) {
    let ubah = false;
    ['terapis', 'pelanggans', 'bookings', 'pengingats'].forEach((k) => {
        if (!Array.isArray(data[k])) {
            data[k] = [];
            ubah = true;
        }
    });
    if (!data.pengaturan) {
        data.pengaturan = {};
        ubah = true;
    }
    ['terapis', 'pelanggan', 'booking', 'pengingat'].forEach((k) => {
        if (data.seq?.[k] === undefined) {
            data.seq = { ...data.seq, [k]: 0 };
            ubah = true;
        }
    });
    return ubah;
}

function tandaiAwalDemo(data) {
    if (data.demoBase) return false;
    data.demoBase = { ...data.seq };
    return true;
}

// Data lama masih punya lokasi "gudang": stok & catatannya dipindah ke toko pertama,
// lalu lokasi gudangnya dihapus. Mengembalikan true kalau ada yang diubah.
function hapusGudang(data) {
    const gudang = (data.tokos || []).filter((t) => t.jenis === 'gudang').map((t) => t.id);
    const tujuan = (data.tokos || []).find((t) => t.jenis !== 'gudang');
    if (!gudang.length || !tujuan) return false;

    Object.values(data.stok || {}).forEach((s) => {
        gudang.forEach((id) => {
            s[tujuan.id] = (s[tujuan.id] || 0) + (s[id] || 0);
            delete s[id];
        });
    });
    [data.transaksis, data.biayas, data.users].forEach((list) =>
        (list || []).forEach((x) => {
            if (gudang.includes(x.toko_id)) x.toko_id = tujuan.id;
        }),
    );
    data.tokos = data.tokos.filter((t) => !gudang.includes(t.id));
    data.kirims = [];
    return true;
}

export function getDb() {
    if (cache) return cache;

    try {
        const raw = localStorage.getItem(DB_KEY);
        if (raw) {
            cache = JSON.parse(raw);
            const diubah = hapusGudang(cache) || lengkapiData(cache);
            if (tandaiAwalDemo(cache) || diubah) saveDb();
            return cache;
        }
    } catch {
        // data rusak: buat ulang
    }

    cache = seedDb();
    saveDb();
    return cache;
}

export function saveDb() {
    if (!cache) return;
    try {
        localStorage.setItem(DB_KEY, JSON.stringify(cache));
    } catch {
        throw new Error('Penyimpanan browser penuh. Hapus beberapa gambar atau ekspor & reset data.');
    }
}

/** Jalankan perubahan; kalau gagal, data dikembalikan seperti semula. */
export function tx(fn) {
    const db = getDb();
    const backup = JSON.stringify(db);
    try {
        const result = fn(db);
        saveDb();
        return result;
    } catch (err) {
        cache = JSON.parse(backup);
        throw err;
    }
}

export function nextId(db, name) {
    db.seq[name] = (db.seq[name] || 0) + 1;
    return db.seq[name];
}

export function resetDb({ kosong = false } = {}) {
    if (kosong) {
        const fresh = seedDb();
        cache = {
            ...fresh,
            seq: { toko: 2, user: 1, barang: 0, transaksi: 0, kirim: 0, biaya: 0, terapis: 0, pelanggan: 0, booking: 0, pengingat: 0 },
            tokos: fresh.tokos.slice(0, 1).map((t) => ({ ...t, nama: 'Salon Saya', kode: 'SL1' })),
            users: fresh.users.slice(0, 1),
            terapis: [],
            pelanggans: [],
            bookings: [],
            pengingats: [],
            pengaturan: {},
            barangs: [],
            stok: {},
            transaksis: [],
            kirims: [],
            biayas: [],
        };
        cache.demoBase = { ...cache.seq };
    } else {
        cache = seedDb();
    }
    saveDb();
}

export function exportDbJson() {
    return JSON.stringify(getDb(), null, 2);
}

export function importDbJson(text) {
    const data = JSON.parse(text);
    if (!data || !Array.isArray(data.tokos) || !Array.isArray(data.barangs) || !Array.isArray(data.transaksis)) {
        throw new Error('File backup tidak dikenali.');
    }
    data.kirims = data.kirims || [];
    data.biayas = data.biayas || [];
    data.stok = data.stok || {};
    hapusGudang(data);
    lengkapiData(data);
    tandaiAwalDemo(data);
    cache = data;
    saveDb();
}
