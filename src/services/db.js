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

// [nama, kategori, satuan, modal/bahan, harga, stok minimum, gambar, bobot laku, keahlian (indeks terapis cocok)]
const BARANGS = [
    ['Potong Rambut Wanita', 'Potong & Styling', 'Kali', 3000, 55000, 0, 'potong', 6],
    ['Potong Rambut Pria', 'Potong & Styling', 'Kali', 2000, 35000, 0, 'potong-pria', 4],
    ['Blow Dry / Catok', 'Potong & Styling', 'Kali', 5000, 45000, 0, 'blow', 3],
    ['Creambath', 'Perawatan Rambut', 'Kali', 15000, 75000, 0, 'creambath', 5],
    ['Hair Mask Keratin', 'Perawatan Rambut', 'Kali', 25000, 110000, 0, 'hairmask', 2],
    ['Smoothing', 'Perawatan Rambut', 'Kali', 110000, 350000, 0, 'smoothing', 1],
    ['Hair Coloring', 'Warna Rambut', 'Kali', 70000, 250000, 0, 'coloring', 1],
    ['Facial Basic', 'Wajah', 'Kali', 20000, 85000, 0, 'facial', 3],
    ['Totok Wajah', 'Wajah', 'Kali', 4000, 50000, 0, 'totok', 2],
    ['Manicure', 'Tangan & Kaki', 'Kali', 8000, 50000, 0, 'manicure', 2],
    ['Pedicure', 'Tangan & Kaki', 'Kali', 10000, 60000, 0, 'pedicure', 2],
    ['Refleksi 60 Menit', 'Spa & Pijat', 'Kali', 5000, 90000, 0, 'refleksi', 2],
    ['Body Spa & Lulur', 'Spa & Pijat', 'Kali', 25000, 150000, 0, 'spa', 1],
    ['Shampoo Keratin 250 ml', 'Produk', 'Botol', 38000, 55000, 5, 'shampoo', 1],
    ['Hair Vitamin isi 6', 'Produk', 'Pack', 9000, 15000, 10, 'vitamin', 2],
    ['Serum Rambut 100 ml', 'Produk', 'Botol', 42000, 65000, 4, 'serum', 1],
    ['Masker Wajah Sheet', 'Produk', 'Pcs', 6000, 12000, 12, 'masker', 1],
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

const PELANGGAN = ['Bu Rina', 'Mbak Dewi', 'Kak Nisa', 'Bu Siti', 'Mbak Tari', 'Bu Lestari', 'Kak Amel', 'Pak Joko', 'Mas Bayu', 'Pelanggan Umum', 'Pelanggan Umum', 'Bu Yanti', 'Mbak Ika', 'Kak Sasa'];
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
        seq: { toko: 3, user: 3, barang: 0, transaksi: 0, kirim: 0, biaya: 0, terapis: 0 },
        tokos: TOKOS.map((t) => ({ ...t, created_at: created })),
        users: USERS.map((u) => ({ ...u, created_at: created })),
        terapis: [],
        barangs: [],
        stok: {},
        transaksis: [],
        kirims: [],
        biayas: [],
    };

    TERAPIS.forEach(([nama, keahlian, toko_id, komisi_layanan, komisi_produk, telepon]) => {
        db.terapis.push({ id: ++db.seq.terapis, nama, keahlian, toko_id, komisi_layanan, komisi_produk, telepon, is_active: true, created_at: created });
    });

    BARANGS.forEach(([nama, kategori, satuan, beli, jual, min, img]) => {
        const id = ++db.seq.barang;
        db.barangs.push({
            id,
            nama,
            kategori,
            kondisi: satuan,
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

        // Pelanggan harian
        [2, 3].forEach((tokoId) => {
            const tim = db.terapis.filter((t) => t.toko_id === tokoId);
            const jumlah = (tokoId === 2 ? randInt(7, 11) : randInt(5, 8)) + (weekend ? 3 : 0);
            for (let n = 0; n < jumlah; n += 1) {
                const h = 9 + Math.floor((n / jumlah) * 11);
                if (isToday && h > nowHour) break;
                const nItem = rand() < 0.65 ? 1 : randInt(2, 3);
                const chosen = new Set();
                const items = [];
                for (let k = 0; k < nItem; k += 1) {
                    const b = pick(weighted);
                    if (chosen.has(b.id)) continue;
                    chosen.add(b.id);
                    const isProduk = b.kategori === 'Produk';
                    if (isProduk && db.stok[b.id][tokoId] <= 0) continue;
                    const ahli = tim.filter((t) => (AHLI[b.kategori] || []).includes(t.nama));
                    const terapis = isProduk ? (rand() < 0.6 ? pick(tim) : null) : pick(ahli.length ? ahli : tim);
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
                }
                if (!items.length) continue;
                addTrx({
                    jenis: 'penjualan',
                    toko_id: tokoId,
                    user_id: tokoId === 2 ? 2 : 3,
                    tanggal,
                    pihak_nama: pick(PELANGGAN),
                    metode_bayar: pick(METODE),
                    diskon: rand() < 0.07 ? 5000 * randInt(1, 3) : 0,
                    items,
                    created_at: jam(tanggal, h, randInt(0, 59)),
                });
            }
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
    if (Array.isArray(data.terapis)) return false;
    data.terapis = [];
    data.seq = { ...data.seq, terapis: data.seq?.terapis || 0 };
    return true;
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
            seq: { toko: 2, user: 1, barang: 0, transaksi: 0, kirim: 0, biaya: 0, terapis: 0 },
            tokos: fresh.tokos.slice(0, 1).map((t) => ({ ...t, nama: 'Salon Saya', kode: 'SL1' })),
            users: fresh.users.slice(0, 1),
            terapis: [],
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
