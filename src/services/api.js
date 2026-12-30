/*
|--------------------------------------------------------------------------
| API Salonku (versi lokal)
|--------------------------------------------------------------------------
| Nama & bentuk fungsi sama seperti versi yang dulu memanggil server Laravel,
| tetapi sekarang semua dihitung langsung dari database lokal (db.js).
| Jadi halaman admin tidak perlu tahu datanya dari mana.
*/

import { addDays, getDb, nextId, nowIso, saveDb, tx } from './db';
import { cekKuota } from './demo';
import { kategoriTanpaStok, noWa, selisihHari, todayJakarta } from '../utils';
import { JAM_BUKA, JAM_TUTUP, LAYANAN_BAWAAN, TEMPLATE_WA } from '../constants';

const wait = (ms = 80) => new Promise((r) => setTimeout(r, ms));

const run = async (fn) => {
    await wait();
    return fn();
};

const fail = (message) => {
    throw new Error(message);
};

const num = (v) => Number(v || 0);
const sameId = (a, b) => String(a) === String(b);
const lower = (v) => String(v || '').trim().toLowerCase();

export const getToken = () => localStorage.getItem('token');
export const clearApiCache = () => {};

/*
|--------------------------------------------------------------------------
| Login & user yang sedang login
|--------------------------------------------------------------------------
*/

const publicUser = (db, u) => {
    if (!u) return null;
    const { password: _password, ...rest } = u;
    return { ...rest, toko: db.tokos.find((t) => t.id === u.toko_id) || null };
};

const meFromToken = (db) => {
    const token = getToken();
    const id = Number(String(token || '').split('.')[1]);
    const u = db.users.find((x) => x.id === id && x.is_active);
    if (!u) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        if (window.location.pathname !== '/login') window.location.href = '/login';
        fail('Sesi login berakhir. Silakan login ulang.');
    }
    return u;
};

const requireAdmin = (me) => {
    if (me.role !== 'admin') fail('Menu ini khusus admin.');
};

export const getCurrentUser = () => {
    try {
        return JSON.parse(localStorage.getItem('user') || 'null');
    } catch {
        return null;
    }
};

export const saveCurrentUser = (user) => {
    if (user) {
        localStorage.setItem('user', JSON.stringify(user));
    } else {
        localStorage.removeItem('user');
    }
    window.dispatchEvent(new Event('user-changed'));
};

export const isAdmin = (user = getCurrentUser()) => user?.role === 'admin';

export const login = (email, password) =>
    run(() => {
        const db = getDb();
        const u = db.users.find((x) => lower(x.email) === lower(email));
        if (!u || u.password !== password) fail('Email atau kata sandi salah.');
        if (!u.is_active) fail('Akun ini sedang dinonaktifkan. Hubungi admin.');

        const token = `tk.${u.id}.${Math.random().toString(36).slice(2)}`;
        localStorage.setItem('token', token);
        const user = publicUser(db, u);
        saveCurrentUser(user);
        return { token, user };
    });

export const fetchMe = () =>
    run(() => {
        const db = getDb();
        const user = publicUser(db, meFromToken(db));
        saveCurrentUser(user);
        return user;
    });

export const logout = async () => {
    localStorage.removeItem('token');
    saveCurrentUser(null);
};

/*
|--------------------------------------------------------------------------
| Upload gambar
|--------------------------------------------------------------------------
| - Saat `npm run dev`: file disimpan ke folder public/uploads (lewat plugin
|   kecil di vite.config.js) dan yang disimpan di database hanya path-nya.
| - Saat online di Vercel (tanpa server): gambar dikecilkan lalu disimpan
|   langsung di database browser (data URL), supaya demo tetap jalan.
*/

const compressImage = (file, max = 640, quality = 0.8) =>
    new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca gambar.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
            img.onload = () => {
                const scale = Math.min(1, max / Math.max(img.width, img.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#fff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });

export const uploadImage = async (file, folder = 'produk') => {
    if (!file) fail('Pilih gambar dulu.');
    if (!file.type.startsWith('image/')) fail('File harus berupa gambar (JPG, PNG, WEBP).');
    if (file.size > 8 * 1024 * 1024) fail('Ukuran gambar maksimal 8 MB.');

    const dataUrl = await compressImage(file);

    if (import.meta.env.DEV) {
        try {
            const res = await fetch('/__upload', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ folder, name: file.name, dataUrl }),
            });
            if (res.ok) {
                const data = await res.json();
                if (data.path) return { path: data.path };
            }
        } catch {
            // lanjut ke cadangan
        }
    }

    return { path: dataUrl };
};

/*
|--------------------------------------------------------------------------
| Toko / lokasi
|--------------------------------------------------------------------------
*/

const tokoInfo = (db, id) => {
    const t = db.tokos.find((x) => x.id === Number(id));
    return t ? { id: t.id, nama: t.nama, kode: t.kode, jenis: t.jenis, alamat: t.alamat, telepon: t.telepon, catatan_nota: t.catatan_nota } : null;
};

export const getTokos = () =>
    run(() => {
        const db = getDb();
        const me = meFromToken(db);
        const list = me.role === 'admin' ? db.tokos : db.tokos.filter((t) => t.id === me.toko_id);
        return {
            data: list.map((t) => ({
                ...t,
                users_count: db.users.filter((u) => u.toko_id === t.id).length,
                transaksis_count: db.transaksis.filter((x) => x.toko_id === t.id).length,
            })),
        };
    });

const validToko = (db, payload, ignoreId) => {
    if (!String(payload.nama || '').trim()) fail('Nama toko wajib diisi.');
    const kode = String(payload.kode || '').trim().toUpperCase();
    if (!kode) fail('Kode toko wajib diisi.');
    if (db.tokos.some((t) => t.kode === kode && t.id !== ignoreId)) fail(`Kode ${kode} sudah dipakai toko lain.`);
    return {
        nama: String(payload.nama).trim(),
        kode,
        jenis: 'toko',
        alamat: payload.alamat || '',
        telepon: payload.telepon || '',
        catatan_nota: payload.catatan_nota || '',
        is_active: payload.is_active !== false,
    };
};

export const createToko = (payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            cekKuota(db, 'toko');
            const toko = { id: nextId(db, 'toko'), ...validToko(db, payload), created_at: nowIso() };
            db.tokos.push(toko);
            Object.values(db.stok).forEach((s) => {
                s[toko.id] = 0;
            });
            return { message: `Toko ${toko.nama} ditambahkan.`, data: toko };
        }),
    );

export const updateToko = (id, payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const t = db.tokos.find((x) => x.id === Number(id)) || fail('Toko tidak ditemukan.');
            Object.assign(t, validToko(db, payload, t.id));
            return { message: 'Data toko diperbarui.', data: t };
        }),
    );

export const deleteToko = (id) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const tid = Number(id);
            if (db.users.some((u) => u.toko_id === tid) || db.transaksis.some((t) => t.toko_id === tid)) {
                fail('Toko masih punya user atau transaksi. Nonaktifkan saja.');
            }
            db.tokos = db.tokos.filter((t) => t.id !== tid);
            Object.values(db.stok).forEach((s) => delete s[tid]);
            return { message: 'Toko dihapus.' };
        }),
    );

/*
|--------------------------------------------------------------------------
| User
|--------------------------------------------------------------------------
*/

export const getUsers = () =>
    run(() => {
        const db = getDb();
        requireAdmin(meFromToken(db));
        return { data: db.users.map((u) => publicUser(db, u)) };
    });

const validUser = (db, payload, editing) => {
    const name = String(payload.name || '').trim();
    const email = lower(payload.email);
    if (!name) fail('Nama wajib diisi.');
    if (!/^\S+@\S+\.\S+$/.test(email)) fail('Format email tidak valid.');
    if (db.users.some((u) => lower(u.email) === email && u.id !== editing?.id)) fail('Email sudah dipakai user lain.');
    const role = payload.role === 'admin' ? 'admin' : 'karyawan';
    const toko_id = payload.toko_id ? Number(payload.toko_id) : null;
    if (role === 'karyawan' && !toko_id) fail('Karyawan wajib punya toko.');
    if (!editing && String(payload.password || '').length < 6) fail('Kata sandi minimal 6 karakter.');
    if (payload.password && String(payload.password).length < 6) fail('Kata sandi minimal 6 karakter.');
    return { name, email, role, toko_id, is_active: payload.is_active !== false };
};

export const createUser = (payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            cekKuota(db, 'user');
            const u = { id: nextId(db, 'user'), ...validUser(db, payload), password: payload.password, created_at: nowIso() };
            db.users.push(u);
            return { message: `User ${u.name} ditambahkan.`, data: publicUser(db, u) };
        }),
    );

export const updateUser = (id, payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            requireAdmin(me);
            const u = db.users.find((x) => x.id === Number(id)) || fail('User tidak ditemukan.');
            const data = validUser(db, payload, u);
            if (u.id === me.id) {
                data.role = 'admin';
                data.is_active = true;
            }
            Object.assign(u, data);
            if (payload.password) u.password = payload.password;
            if (u.id === me.id) saveCurrentUser(publicUser(db, u));
            return { message: 'Data user diperbarui.', data: publicUser(db, u) };
        }),
    );

export const deleteUser = (id) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            requireAdmin(me);
            if (me.id === Number(id)) fail('Tidak bisa menghapus akun sendiri.');
            db.users = db.users.filter((u) => u.id !== Number(id));
            return { message: 'User dihapus.' };
        }),
    );

/*
|--------------------------------------------------------------------------
| Terapis & komisi
|--------------------------------------------------------------------------
| Terapis tidak perlu akun login. Kasir cukup memilih nama terapis di setiap
| layanan, lalu komisinya dihitung otomatis dari persen komisi terapis.
*/

const terapisList = (db) => db.terapis || (db.terapis = []);

export const getTerapis = (filters = {}) =>
    run(() => {
        const db = getDb();
        const me = meFromToken(db);
        let list = terapisList(db);
        if (me.role !== 'admin') list = list.filter((t) => t.toko_id === me.toko_id && t.is_active);
        if (filters.toko_id) list = list.filter((t) => sameId(t.toko_id, filters.toko_id));
        if (filters.aktif) list = list.filter((t) => t.is_active);
        return {
            data: [...list]
                .sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.nama.localeCompare(b.nama))
                .map((t) => ({ ...t, toko: tokoInfo(db, t.toko_id) })),
        };
    });

const persenValid = (v, label) => {
    const n = Number(v);
    if (Number.isNaN(n) || n < 0 || n > 100) fail(`${label} harus 0 sampai 100%.`);
    return n;
};

const validTerapis = (db, payload, ignoreId) => {
    const nama = String(payload.nama || '').trim();
    if (!nama) fail('Nama terapis wajib diisi.');
    const toko_id = Number(payload.toko_id);
    if (!db.tokos.some((t) => t.id === toko_id)) fail('Pilih salon tempat terapis bekerja.');
    if (terapisList(db).some((t) => lower(t.nama) === lower(nama) && t.toko_id === toko_id && t.id !== ignoreId)) {
        fail(`Terapis bernama ${nama} sudah ada di salon ini.`);
    }
    return {
        nama,
        keahlian: String(payload.keahlian || '').trim(),
        telepon: String(payload.telepon || '').trim(),
        toko_id,
        komisi_layanan: persenValid(payload.komisi_layanan ?? 0, 'Komisi layanan'),
        komisi_produk: persenValid(payload.komisi_produk ?? 0, 'Komisi produk'),
        is_active: payload.is_active !== false,
    };
};

export const createTerapis = (payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            cekKuota(db, 'terapis');
            const t = { id: nextId(db, 'terapis'), ...validTerapis(db, payload), created_at: nowIso() };
            terapisList(db).push(t);
            return { message: `Terapis ${t.nama} ditambahkan.`, data: t };
        }),
    );

export const updateTerapis = (id, payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const t = terapisList(db).find((x) => x.id === Number(id)) || fail('Terapis tidak ditemukan.');
            Object.assign(t, validTerapis(db, payload, t.id), { updated_at: nowIso() });
            return { message: `Data ${t.nama} diperbarui. Komisi baru berlaku untuk transaksi berikutnya.`, data: t };
        }),
    );

export const deleteTerapis = (id) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const tid = Number(id);
            const t = terapisList(db).find((x) => x.id === tid) || fail('Terapis tidak ditemukan.');
            if (db.transaksis.some((x) => x.items.some((i) => i.terapis_id === tid))) {
                t.is_active = false;
                return { message: `${t.nama} sudah punya riwayat layanan, jadi dinonaktifkan (riwayat komisinya tetap tersimpan).` };
            }
            db.terapis = terapisList(db).filter((x) => x.id !== tid);
            return { message: `Terapis ${t.nama} dihapus.` };
        }),
    );

// Rekap komisi per terapis untuk periode & salon tertentu
const rekapKomisi = (db, jual) => {
    const map = {};
    terapisList(db).forEach((t) => {
        map[t.id] = { terapis_id: t.id, nama: t.nama, keahlian: t.keahlian, toko_id: t.toko_id, is_active: t.is_active, komisi_layanan: t.komisi_layanan, komisi_produk: t.komisi_produk, layanan: 0, produk: 0, pelanggan: 0, omzet: 0, komisi: 0 };
    });
    jual.forEach((trx) => {
        const faktor = trx.subtotal ? (trx.subtotal - trx.diskon) / trx.subtotal : 1;
        const dilayani = new Set();
        trx.items.forEach((i) => {
            if (!i.terapis_id) return;
            const r = (map[i.terapis_id] = map[i.terapis_id] || { terapis_id: i.terapis_id, nama: i.terapis_nama || '-', keahlian: '', toko_id: trx.toko_id, is_active: false, layanan: 0, produk: 0, pelanggan: 0, omzet: 0, komisi: 0 });
            if (kategoriTanpaStok(i.kategori)) r.layanan += num(i.qty);
            else r.produk += num(i.qty);
            r.omzet += num(i.qty) * num(i.harga) * faktor;
            r.komisi += num(i.komisi);
            dilayani.add(i.terapis_id);
        });
        dilayani.forEach((id) => {
            map[id].pelanggan += 1;
        });
    });
    return Object.values(map)
        .map((r) => ({ ...r, omzet: Math.round(r.omzet), toko: tokoInfo(db, r.toko_id) }))
        .sort((a, b) => b.omzet - a.omzet);
};

export const getKomisiTerapis = (dari = '', sampai = '', tokoId = '') =>
    run(() => {
        const db = getDb();
        requireAdmin(meFromToken(db));
        const jual = filterTransaksi(db, { dari, sampai, toko_id: tokoId }).filter((t) => t.jenis === 'penjualan');
        let data = rekapKomisi(db, jual);
        if (tokoId) data = data.filter((r) => sameId(r.toko_id, tokoId) || r.omzet > 0);
        return { data, total_komisi: data.reduce((s, r) => s + r.komisi, 0) };
    });

/*
|--------------------------------------------------------------------------
| Pelanggan
|--------------------------------------------------------------------------
| Pelanggan otomatis tercatat saat kasir mengisi nama/nomor WA, atau bisa
| ditambah manual. Riwayat kunjungan diambil dari transaksi kasir.
*/

const isUmum = (nama) => !String(nama || '').trim() || /umum|walk.?in/i.test(String(nama));
const durasiLayanan = (b) => num(b?.durasi_menit) || LAYANAN_BAWAAN[b?.kategori]?.durasi || 60;
const ingatLayanan = (b) => (b?.ingat_hari !== undefined && b?.ingat_hari !== null && b?.ingat_hari !== '' ? num(b.ingat_hari) : LAYANAN_BAWAAN[b?.kategori]?.ingat || 0);
const pelangganList = (db) => db.pelanggans || (db.pelanggans = []);

const resolvePelanggan = (db, { pelanggan_id, nama, telepon, toko_id }) => {
    const list = pelangganList(db);
    if (pelanggan_id) {
        const p = list.find((x) => x.id === Number(pelanggan_id));
        if (p) {
            if (!p.telepon && telepon) p.telepon = String(telepon).trim();
            return p;
        }
    }
    if (isUmum(nama)) return null;
    const tel = noWa(telepon);
    let p = tel ? list.find((x) => noWa(x.telepon) === tel) : null;
    if (!p) p = list.find((x) => lower(x.nama) === lower(nama) && (!tel || !x.telepon));
    if (p) {
        if (!p.telepon && telepon) p.telepon = String(telepon).trim();
        return p;
    }
    cekKuota(db, 'pelanggan');
    p = { id: nextId(db, 'pelanggan'), nama: String(nama).trim(), telepon: String(telepon || '').trim(), toko_id: Number(toko_id) || null, tanggal_lahir: '', catatan: '', created_at: nowIso() };
    list.push(p);
    return p;
};

// Ringkasan kunjungan semua pelanggan dari transaksi kasir
const statsPelanggan = (db) => {
    const map = {};
    db.transaksis
        .filter((t) => t.jenis === 'penjualan' && t.pelanggan_id)
        .sort((a, b) => (a.tanggal + a.created_at).localeCompare(b.tanggal + b.created_at))
        .forEach((t) => {
            const s = (map[t.pelanggan_id] = map[t.pelanggan_id] || { kunjungan: 0, total: 0, terakhir: '', layanan_terakhir: '', terapis: {}, per_layanan: {} });
            s.kunjungan += 1;
            s.total += num(t.total);
            s.terakhir = t.tanggal;
            s.toko_terakhir = t.toko_id;
            s.layanan_terakhir = t.items.map((i) => i.nama).join(', ');
            t.items.forEach((i) => {
                if (i.terapis_nama) s.terapis[i.terapis_nama] = (s.terapis[i.terapis_nama] || 0) + 1;
                if (kategoriTanpaStok(i.kategori)) s.per_layanan[i.barang_id] = { tanggal: t.tanggal, terapis_nama: i.terapis_nama || '', toko_id: t.toko_id, nama: i.nama };
            });
        });
    Object.values(map).forEach((s) => {
        s.terapis_favorit = Object.entries(s.terapis).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
    });
    return map;
};

const statusPelanggan = (hari) => {
    if (hari === null) return 'baru';
    if (hari <= 45) return 'aktif';
    if (hari <= 90) return 'jarang';
    return 'hilang';
};

// Ulang tahun berikutnya (YYYY-MM-DD) dari tanggal lahir
const ultahBerikut = (lahir, today) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lahir || '')) return '';
    const y = Number(today.slice(0, 4));
    let d = `${y}-${lahir.slice(5)}`;
    if (d < today) d = `${y + 1}-${lahir.slice(5)}`;
    return d;
};

const bookingBerikut = (db, pid, today) =>
    (db.bookings || [])
        .filter((b) => b.pelanggan_id === pid && b.tanggal >= today && b.status === 'dijadwalkan')
        .sort((a, b) => (a.tanggal + a.jam).localeCompare(b.tanggal + b.jam))[0] || null;

const barisPelanggan = (db, p, stats, today) => {
    const s = stats[p.id];
    const hari = s?.terakhir ? selisihHari(s.terakhir, today) : null;
    const ultah = ultahBerikut(p.tanggal_lahir, today);
    const bk = bookingBerikut(db, p.id, today);
    return {
        ...p,
        kunjungan: s?.kunjungan || 0,
        total: s?.total || 0,
        terakhir: s?.terakhir || '',
        hari_sejak: hari,
        layanan_terakhir: s?.layanan_terakhir || '',
        terapis_favorit: s?.terapis_favorit || '',
        status: statusPelanggan(hari),
        ultah_berikut: ultah,
        ultah_dalam: ultah ? selisihHari(today, ultah) : null,
        booking_berikut: bk ? { id: bk.id, tanggal: bk.tanggal, jam: bk.jam } : null,
        toko: tokoInfo(db, p.toko_id),
    };
};

export const getPelanggans = (filters = {}) =>
    run(() => {
        const db = getDb();
        meFromToken(db);
        const today = todayJakarta();
        const stats = statsPelanggan(db);
        const q = lower(filters.search);
        const qWa = noWa(filters.search);
        const all = pelangganList(db).map((p) => barisPelanggan(db, p, stats, today));
        const data = all
            .filter((p) => !q || lower(p.nama).includes(q) || (qWa.length >= 4 && noWa(p.telepon).includes(qWa)))
            .filter((p) => !filters.status || p.status === filters.status || (filters.status === 'ultah' && p.ultah_dalam !== null && p.ultah_dalam <= 7))
            .filter((p) => !filters.toko_id || sameId(p.toko_id, filters.toko_id))
            .sort((a, b) => (b.terakhir || b.created_at || '').localeCompare(a.terakhir || a.created_at || ''));
        return {
            data,
            meta: {
                total: all.length,
                aktif: all.filter((p) => p.status === 'aktif').length,
                jarang: all.filter((p) => p.status === 'jarang').length,
                hilang: all.filter((p) => p.status === 'hilang').length,
                ultah: all.filter((p) => p.ultah_dalam !== null && p.ultah_dalam <= 7).length,
            },
        };
    });

export const getPelanggan = (id) =>
    run(() => {
        const db = getDb();
        meFromToken(db);
        const today = todayJakarta();
        const p = pelangganList(db).find((x) => x.id === Number(id)) || fail('Pelanggan tidak ditemukan.');
        const riwayat = db.transaksis
            .filter((t) => t.jenis === 'penjualan' && t.pelanggan_id === p.id)
            .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at))
            .map((t) => withRelasi(db, t));
        const bookings = (db.bookings || [])
            .filter((b) => b.pelanggan_id === p.id)
            .sort((a, b) => (b.tanggal + b.jam).localeCompare(a.tanggal + a.jam))
            .map((b) => bookingRelasi(db, b));
        return { data: { ...barisPelanggan(db, p, statsPelanggan(db), today), riwayat, bookings } };
    });

const validPelanggan = (db, payload, ignoreId) => {
    const nama = String(payload.nama || '').trim();
    if (!nama || isUmum(nama)) fail('Nama pelanggan wajib diisi.');
    const telepon = String(payload.telepon || '').trim();
    if (telepon && noWa(telepon).length < 10) fail('Nomor WhatsApp terlalu pendek.');
    if (telepon && pelangganList(db).some((p) => p.id !== ignoreId && noWa(p.telepon) === noWa(telepon))) {
        fail('Nomor WhatsApp ini sudah dipakai pelanggan lain.');
    }
    const lahir = String(payload.tanggal_lahir || '');
    if (lahir && !/^\d{4}-\d{2}-\d{2}$/.test(lahir)) fail('Tanggal lahir tidak valid.');
    return { nama, telepon, tanggal_lahir: lahir, catatan: String(payload.catatan || '').trim(), toko_id: Number(payload.toko_id) || null };
};

export const createPelanggan = (payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            cekKuota(db, 'pelanggan');
            const data = validPelanggan(db, payload);
            if (me.role !== 'admin' || !data.toko_id) data.toko_id = me.role === 'admin' ? data.toko_id : me.toko_id;
            const p = { id: nextId(db, 'pelanggan'), ...data, created_at: nowIso() };
            pelangganList(db).push(p);
            return { message: `Pelanggan ${p.nama} ditambahkan.`, data: p };
        }),
    );

export const updatePelanggan = (id, payload) =>
    run(() =>
        tx((db) => {
            meFromToken(db);
            const p = pelangganList(db).find((x) => x.id === Number(id)) || fail('Pelanggan tidak ditemukan.');
            Object.assign(p, validPelanggan(db, { ...payload, toko_id: payload.toko_id || p.toko_id }, p.id), { updated_at: nowIso() });
            return { message: `Data ${p.nama} diperbarui.`, data: p };
        }),
    );

export const deletePelanggan = (id) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const pid = Number(id);
            const p = pelangganList(db).find((x) => x.id === pid) || fail('Pelanggan tidak ditemukan.');
            db.transaksis.forEach((t) => {
                if (t.pelanggan_id === pid) t.pelanggan_id = null;
            });
            (db.bookings || []).forEach((b) => {
                if (b.pelanggan_id === pid) b.pelanggan_id = null;
            });
            db.pelanggans = pelangganList(db).filter((x) => x.id !== pid);
            return { message: `${p.nama} dihapus. Riwayat transaksinya tetap tersimpan atas nama tersebut.` };
        }),
    );

/*
|--------------------------------------------------------------------------
| Pengingat WhatsApp
|--------------------------------------------------------------------------
| Daftar pelanggan yang sudah waktunya datang lagi (berdasarkan "ingatkan
| kembali setelah X hari" di tiap layanan) dan yang berulang tahun.
| Pesan dikirim lewat link wa.me: WhatsApp terbuka dengan pesan siap kirim.
*/

const templateWa = (db) => ({
    pengingat: db.pengaturan?.template_pengingat || TEMPLATE_WA.pengingat,
    ultah: db.pengaturan?.template_ultah || TEMPLATE_WA.ultah,
    booking: db.pengaturan?.template_booking || TEMPLATE_WA.booking,
});

export const getPengingat = (filters = {}) =>
    run(() => {
        const db = getDb();
        const me = meFromToken(db);
        const tokoId = me.role === 'admin' ? filters.toko_id : me.toko_id;
        const ahead = Number(filters.ahead ?? 7);
        const today = todayJakarta();
        const batas = addDays(today, ahead);
        const stats = statsPelanggan(db);
        const terkirim = Object.fromEntries((db.pengingats || []).map((x) => [x.kunci, x]));
        const punyaBooking = new Set((db.bookings || []).filter((b) => b.tanggal >= today && b.status === 'dijadwalkan').map((b) => b.pelanggan_id));

        const jatuh_tempo = [];
        const ulang_tahun = [];
        pelangganList(db).forEach((p) => {
            const s = stats[p.id];
            const tokoP = s?.toko_terakhir || p.toko_id;
            if (tokoId && !sameId(tokoP, tokoId)) return;
            const toko = tokoInfo(db, tokoP);

            // Kembali perawatan: ambil layanan yang paling dulu jatuh tempo
            if (s && !punyaBooking.has(p.id)) {
                let best = null;
                Object.entries(s.per_layanan).forEach(([bid, v]) => {
                    const b = db.barangs.find((x) => x.id === Number(bid));
                    const ingat = ingatLayanan(b);
                    if (!b || !ingat) return;
                    const due = addDays(v.tanggal, ingat);
                    if (due > batas) return;
                    if (!best || due < best.jatuh_tempo) best = { barang_id: b.id, layanan: b.nama, terakhir: v.tanggal, jatuh_tempo: due, terapis_nama: v.terapis_nama, ingat };
                });
                if (best) {
                    const kunci = `pengingat:${p.id}:${best.barang_id}:${best.terakhir}`;
                    jatuh_tempo.push({
                        jenis: 'pengingat',
                        kunci,
                        pelanggan_id: p.id,
                        nama: p.nama,
                        telepon: p.telepon,
                        catatan: p.catatan,
                        toko,
                        ...best,
                        hari_sejak: selisihHari(best.terakhir, today),
                        telat: selisihHari(best.jatuh_tempo, today),
                        terkirim_at: terkirim[kunci]?.dikirim_at || '',
                    });
                }
            }

            // Ulang tahun dalam rentang ini
            const ultah = ultahBerikut(p.tanggal_lahir, today);
            if (ultah && ultah <= batas) {
                const kunci = `ultah:${p.id}:${ultah.slice(0, 4)}`;
                ulang_tahun.push({
                    jenis: 'ultah',
                    kunci,
                    pelanggan_id: p.id,
                    nama: p.nama,
                    telepon: p.telepon,
                    toko,
                    tanggal_ultah: ultah,
                    dalam_hari: selisihHari(today, ultah),
                    usia: Number(ultah.slice(0, 4)) - Number(p.tanggal_lahir.slice(0, 4)),
                    terapis_nama: s?.terapis_favorit || '',
                    terkirim_at: terkirim[kunci]?.dikirim_at || '',
                });
            }
        });

        jatuh_tempo.sort((a, b) => b.telat - a.telat);
        ulang_tahun.sort((a, b) => a.dalam_hari - b.dalam_hari);
        const riwayat = (db.pengingats || [])
            .filter((x) => x.dikirim_at >= addDays(today, -30))
            .filter((x) => !tokoId || sameId(x.toko_id, tokoId))
            .sort((a, b) => b.dikirim_at.localeCompare(a.dikirim_at))
            .map((x) => ({ ...x, user: userInfo(db, x.user_id) }));

        return { data: { jatuh_tempo, ulang_tahun, riwayat }, template: templateWa(db) };
    });

export const tandaiPengingat = (item) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            db.pengingats = db.pengingats || [];
            if (!item?.kunci) fail('Pengingat tidak valid.');
            if (db.pengingats.some((x) => x.kunci === item.kunci)) return { message: 'Sudah ditandai terkirim.' };
            db.pengingats.push({
                id: nextId(db, 'pengingat'),
                kunci: item.kunci,
                jenis: item.jenis,
                pelanggan_id: item.pelanggan_id,
                nama: item.nama,
                layanan: item.layanan || '',
                toko_id: item.toko?.id || null,
                dikirim_at: nowIso(),
                user_id: me.id,
            });
            return { message: `Pengingat untuk ${item.nama} ditandai terkirim.` };
        }),
    );

export const batalTandaiPengingat = (kunci) =>
    run(() =>
        tx((db) => {
            meFromToken(db);
            db.pengingats = (db.pengingats || []).filter((x) => x.kunci !== kunci);
            return { message: 'Tanda terkirim dibatalkan.' };
        }),
    );

export const getTemplateWa = () =>
    run(() => {
        const db = getDb();
        meFromToken(db);
        return { data: templateWa(db), bawaan: TEMPLATE_WA };
    });

export const saveTemplateWa = (payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            db.pengaturan = {
                ...(db.pengaturan || {}),
                template_pengingat: String(payload.pengingat || '').trim(),
                template_ultah: String(payload.ultah || '').trim(),
                template_booking: String(payload.booking || '').trim(),
            };
            return { message: 'Template pesan WhatsApp disimpan.', data: templateWa(db) };
        }),
    );

/*
|--------------------------------------------------------------------------
| Booking
|--------------------------------------------------------------------------
| Jadwal pelanggan per terapis. Terapis yang sama tidak bisa dibooking di jam
| yang bertabrakan. Saat pelanggan datang, booking dibuka di Kasir dan
| otomatis berstatus "selesai" setelah transaksinya disimpan.
*/

export const STATUS_BOOKING = {
    dijadwalkan: 'Dijadwalkan',
    datang: 'Sedang dilayani',
    selesai: 'Selesai',
    batal: 'Batal',
    tidak_datang: 'Tidak datang',
};
const STATUS_AKTIF = ['dijadwalkan', 'datang'];
const keMenit = (jam) => {
    const [h, m] = String(jam || '').split(':').map(Number);
    return h * 60 + (m || 0);
};
const keJam = (menit) => `${String(Math.floor(menit / 60)).padStart(2, '0')}:${String(menit % 60).padStart(2, '0')}`;

const bookingRelasi = (db, b) => ({
    ...b,
    selesai_jam: keJam(keMenit(b.jam) + num(b.durasi)),
    toko: tokoInfo(db, b.toko_id),
    pelanggan: pelangganList(db).find((p) => p.id === b.pelanggan_id) || null,
    user: userInfo(db, b.user_id),
});

export const getBookings = (filters = {}) =>
    run(() => {
        const db = getDb();
        const me = meFromToken(db);
        const tokoId = me.role === 'admin' ? filters.toko_id : me.toko_id;
        const data = (db.bookings || [])
            .filter(
                (b) =>
                    (!tokoId || sameId(b.toko_id, tokoId)) &&
                    (!filters.tanggal || b.tanggal === filters.tanggal) &&
                    inRange(b.tanggal, filters.dari, filters.sampai) &&
                    (!filters.status || b.status === filters.status) &&
                    (!filters.pelanggan_id || sameId(b.pelanggan_id, filters.pelanggan_id)),
            )
            .sort((a, b) => (a.tanggal + a.jam).localeCompare(b.tanggal + b.jam))
            .map((b) => bookingRelasi(db, b));
        return { data };
    });

const validBooking = (db, me, payload, existing) => {
    const toko_id = me.role === 'admin' ? Number(payload.toko_id || existing?.toko_id) : me.toko_id;
    const toko = db.tokos.find((t) => t.id === toko_id) || fail('Pilih salon dulu.');
    const tanggal = String(payload.tanggal || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) fail('Tanggal booking tidak valid.');
    const jam = String(payload.jam || '');
    if (!/^\d{2}:\d{2}$/.test(jam)) fail('Jam booking tidak valid.');
    const mulai = keMenit(jam);
    if (mulai < JAM_BUKA * 60 || mulai >= JAM_TUTUP * 60) fail(`Salon buka jam ${JAM_BUKA}.00–${JAM_TUTUP}.00.`);

    const rawItems = (payload.items || []).filter((i) => i.barang_id);
    if (!rawItems.length) fail('Pilih minimal 1 layanan.');
    const items = rawItems.map((i) => {
        const b = db.barangs.find((x) => x.id === Number(i.barang_id)) || fail('Layanan tidak ditemukan.');
        const tid = Number(i.terapis_id) || null;
        const t = tid ? terapisList(db).find((x) => x.id === tid) : null;
        if (tid && !t) fail(`Terapis untuk ${b.nama} tidak ditemukan.`);
        if (t && t.toko_id !== toko_id) fail(`${t.nama} bukan terapis di ${toko.nama}.`);
        return { barang_id: b.id, nama: b.nama, kategori: b.kategori, kondisi: b.kondisi, harga: num(b.harga_jual_terakhir), durasi: durasiLayanan(b), terapis_id: t?.id || null, terapis_nama: t?.nama || '' };
    });
    const durasi = num(payload.durasi) > 0 ? num(payload.durasi) : items.reduce((s, i) => s + i.durasi, 0);
    if (mulai + durasi > JAM_TUTUP * 60) fail(`Booking ini selesai jam ${keJam(mulai + durasi)}, melewati jam tutup ${JAM_TUTUP}.00. Majukan jamnya.`);

    // Cek bentrok jadwal terapis
    const terapisIds = [...new Set(items.map((i) => i.terapis_id).filter(Boolean))];
    (db.bookings || []).forEach((b) => {
        if (b.id === existing?.id || b.tanggal !== tanggal || !STATUS_AKTIF.includes(b.status)) return;
        const a = keMenit(b.jam);
        const z = a + num(b.durasi);
        if (!(mulai < z && a < mulai + durasi)) return;
        const sama = b.items.find((i) => terapisIds.includes(i.terapis_id));
        if (sama) fail(`${sama.terapis_nama} sudah ada booking ${b.jam}–${keJam(z)} (${b.pelanggan_nama}). Pilih jam atau terapis lain.`);
    });

    if (isUmum(payload.pelanggan_nama) && !payload.pelanggan_id) fail('Isi nama pelanggan yang booking.');
    const p = resolvePelanggan(db, { pelanggan_id: payload.pelanggan_id, nama: payload.pelanggan_nama, telepon: payload.telepon, toko_id });

    return {
        toko_id,
        pelanggan_id: p?.id || null,
        pelanggan_nama: p?.nama || String(payload.pelanggan_nama).trim(),
        telepon: String(payload.telepon || p?.telepon || '').trim(),
        tanggal,
        jam,
        durasi,
        items,
        catatan: String(payload.catatan || '').trim(),
        sumber: payload.sumber || 'WhatsApp',
    };
};

export const createBooking = (payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            db.bookings = db.bookings || [];
            cekKuota(db, 'booking');
            const data = validBooking(db, me, payload);
            const id = nextId(db, 'booking');
            const b = { id, kode: `BK-${data.tanggal.replace(/-/g, '').slice(2)}-${String(id).padStart(3, '0')}`, ...data, status: 'dijadwalkan', user_id: me.id, created_at: nowIso() };
            db.bookings.push(b);
            return { message: `Booking ${b.pelanggan_nama} jam ${b.jam} tersimpan.`, data: bookingRelasi(db, b) };
        }),
    );

const cariBookingMilik = (db, me, id) => {
    const b = (db.bookings || []).find((x) => x.id === Number(id)) || fail('Booking tidak ditemukan.');
    if (me.role !== 'admin' && b.toko_id !== me.toko_id) fail('Booking ini milik salon lain.');
    return b;
};

export const updateBooking = (id, payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            const b = cariBookingMilik(db, me, id);
            if (b.status === 'selesai') fail('Booking yang sudah selesai tidak bisa diubah.');
            Object.assign(b, validBooking(db, me, payload, b), { updated_at: nowIso() });
            return { message: 'Booking diperbarui.', data: bookingRelasi(db, b) };
        }),
    );

export const setStatusBooking = (id, status) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            const b = cariBookingMilik(db, me, id);
            if (!STATUS_BOOKING[status] || status === 'selesai') fail('Status tidak valid.');
            if (b.status === 'selesai') fail('Booking sudah selesai dibayar.');
            if (STATUS_AKTIF.includes(status) && !STATUS_AKTIF.includes(b.status)) {
                // Diaktifkan lagi: pastikan jadwal terapis tidak bentrok
                validBooking(db, { role: 'admin' }, { ...b, items: b.items }, b);
            }
            b.status = status;
            b.updated_at = nowIso();
            return { message: `Booking ${b.pelanggan_nama}: ${STATUS_BOOKING[status].toLowerCase()}.`, data: bookingRelasi(db, b) };
        }),
    );

export const deleteBooking = (id) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            db.bookings = (db.bookings || []).filter((b) => b.id !== Number(id));
            return { message: 'Booking dihapus.' };
        }),
    );

export const getBooking = (id) =>
    run(() => {
        const db = getDb();
        const me = meFromToken(db);
        return { data: bookingRelasi(db, cariBookingMilik(db, me, id)) };
    });

/*
|--------------------------------------------------------------------------
| Barang & stok
|--------------------------------------------------------------------------
*/

const stokOf = (db, barangId) => {
    if (!db.stok[barangId]) db.stok[barangId] = {};
    return db.stok[barangId];
};

const totalStok = (db, barangId, tokoIds) =>
    tokoIds.reduce((s, id) => s + num(db.stok[barangId]?.[id]), 0);

const matchSearch = (b, search, kategori) =>
    (!search || lower(b.nama).includes(lower(search)) || lower(b.kategori).includes(lower(search))) &&
    (!kategori || b.kategori === kategori);

export const getBarangs = (filters = {}) =>
    run(() => {
        const db = getDb();
        requireAdmin(meFromToken(db));
        const ids = db.tokos.map((t) => t.id);
        const data = db.barangs
            .filter((b) => matchSearch(b, filters.search, filters.kategori))
            .map((b) => ({ ...b, tanpa_stok: kategoriTanpaStok(b.kategori), total_stok: totalStok(db, b.id, ids) }))
            .sort((a, b) => a.nama.localeCompare(b.nama));
        return { data };
    });

const validBarang = (db, payload, ignoreId) => {
    const nama = String(payload.nama || '').trim();
    if (!nama) fail('Nama barang wajib diisi.');
    const kategori = payload.kategori || 'Lainnya';
    const kondisi = payload.kondisi || 'Pcs';
    if (db.barangs.some((b) => b.id !== ignoreId && lower(b.nama) === lower(nama) && b.kategori === kategori && b.kondisi === kondisi)) {
        fail('Barang dengan nama, kategori & satuan yang sama sudah ada.');
    }
    return {
        nama,
        kategori,
        kondisi,
        sku: String(payload.sku || '').trim(),
        harga_beli_terakhir: num(payload.harga_beli_terakhir),
        harga_jual_terakhir: num(payload.harga_jual_terakhir),
        stok_minimum: num(payload.stok_minimum),
        durasi_menit: kategoriTanpaStok(kategori) ? num(payload.durasi_menit) || LAYANAN_BAWAAN[kategori]?.durasi || 60 : 0,
        ingat_hari: kategoriTanpaStok(kategori) ? num(payload.ingat_hari) : 0,
        is_active: payload.is_active !== false,
        gambar: payload.gambar || '',
    };
};

export const createBarang = (payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            cekKuota(db, 'barang');
            const b = { id: nextId(db, 'barang'), ...validBarang(db, payload), created_at: nowIso() };
            db.barangs.push(b);
            const s = stokOf(db, b.id);
            db.tokos.forEach((t) => {
                s[t.id] = 0;
            });
            return { message: `Barang ${b.nama} ditambahkan.`, data: b };
        }),
    );

export const updateBarang = (id, payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const b = db.barangs.find((x) => x.id === Number(id)) || fail('Barang tidak ditemukan.');
            Object.assign(b, validBarang(db, payload, b.id));
            return { message: 'Barang diperbarui.', data: b };
        }),
    );

export const deleteBarang = (id) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const bid = Number(id);
            const dipakai =
                db.transaksis.some((t) => t.items.some((i) => i.barang_id === bid)) ||
                db.kirims.some((k) => k.items.some((i) => i.barang_id === bid));
            if (dipakai) fail('Barang sudah punya riwayat transaksi. Nonaktifkan saja supaya riwayat tetap rapi.');
            db.barangs = db.barangs.filter((b) => b.id !== bid);
            delete db.stok[bid];
            return { message: 'Barang dihapus.' };
        }),
    );

export const getStok = (filters = {}) =>
    run(() => {
        const db = getDb();
        const me = meFromToken(db);
        const admin = me.role === 'admin';
        const tokos = db.tokos.filter((t) => t.is_active && (admin || t.id === me.toko_id));
        const ids = tokos.map((t) => t.id);
        const gudangIds = tokos.filter((t) => t.jenis === 'gudang').map((t) => t.id);
        const tokoIds = tokos.filter((t) => t.jenis !== 'gudang').map((t) => t.id);

        const data = db.barangs
            .filter((b) => matchSearch(b, filters.search, filters.kategori))
            .map((b) => {
                const tanpa = kategoriTanpaStok(b.kategori);
                const stok = Object.fromEntries(ids.map((id) => [id, num(db.stok[b.id]?.[id])]));
                const min = Math.max(1, num(b.stok_minimum));
                return {
                    ...b,
                    tanpa_stok: tanpa,
                    stok,
                    total: totalStok(db, b.id, ids),
                    stok_gudang: totalStok(db, b.id, gudangIds),
                    perlu_kirim: tanpa || !b.is_active ? [] : tokoIds.filter((id) => stok[id] < min),
                };
            })
            .sort((a, b) => a.nama.localeCompare(b.nama));

        const stokRows = data.filter((b) => !b.tanpa_stok);
        return {
            data,
            tokos,
            meta: {
                total_unit: stokRows.reduce((s, b) => s + Math.max(0, b.total), 0),
                jenis_barang: stokRows.length,
                perlu_kirim: stokRows.filter((b) => b.perlu_kirim.length > 0).length,
                habis: stokRows.filter((b) => b.total <= 0).length,
                nilai_stok: stokRows.reduce((s, b) => s + Math.max(0, b.total) * num(b.harga_beli_terakhir), 0),
            },
        };
    });

export const updateStok = (id, payload) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const b = db.barangs.find((x) => x.id === Number(id)) || fail('Barang tidak ditemukan.');
            const s = stokOf(db, b.id);
            Object.entries(payload.stok || {}).forEach(([tokoId, qty]) => {
                if (qty === null || qty === '' || Number.isNaN(Number(qty))) return;
                if (Number(qty) < 0) fail('Stok tidak boleh minus.');
                s[tokoId] = Number(qty);
            });
            return { message: `Stok ${b.nama} disimpan.` };
        }),
    );

/*
|--------------------------------------------------------------------------
| Transaksi: penjualan & pembelian
|--------------------------------------------------------------------------
*/

const userInfo = (db, id) => {
    const u = db.users.find((x) => x.id === id);
    return u ? { id: u.id, name: u.name } : null;
};

const withRelasi = (db, t) => ({ ...t, toko: tokoInfo(db, t.toko_id), user: userInfo(db, t.user_id) });

const inRange = (tanggal, dari, sampai) => (!dari || tanggal >= dari) && (!sampai || tanggal <= sampai);

// Karyawan hanya melihat tokonya sendiri & transaksi hari ini
const scopeFilter = (me, filters) => {
    if (me.role === 'admin') return filters;
    const today = todayJakarta();
    return { ...filters, toko_id: me.toko_id, dari: today, sampai: today };
};

const filterTransaksi = (db, filters) =>
    db.transaksis.filter(
        (t) =>
            (!filters.jenis || t.jenis === filters.jenis) &&
            (!filters.toko_id || sameId(t.toko_id, filters.toko_id)) &&
            inRange(t.tanggal, filters.dari, filters.sampai),
    );

export const getTransaksis = (filters = {}) =>
    run(() => {
        const db = getDb();
        const f = scopeFilter(meFromToken(db), filters);
        const q = lower(f.search);
        let rows = filterTransaksi(db, f)
            .filter(
                (t) =>
                    !q ||
                    lower(t.kode).includes(q) ||
                    lower(t.pihak_nama).includes(q) ||
                    lower(t.pihak_kontak).includes(q) ||
                    t.items.some((i) => lower(i.nama).includes(q)),
            )
            .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at));

        const meta = {
            jumlah: rows.length,
            qty: rows.reduce((s, t) => s + t.items.reduce((a, i) => a + num(i.qty), 0), 0),
            total: rows.reduce((s, t) => s + num(t.total), 0),
        };
        if (f.limit) rows = rows.slice(0, Number(f.limit));

        return { data: rows.map((t) => withRelasi(db, t)), meta };
    });

const filterBiaya = (db, f) =>
    db.biayas.filter(
        (b) => inRange(b.tanggal, f.dari, f.sampai) && (!f.toko_id || sameId(b.toko_id, f.toko_id)),
    );

// Biaya pokok penjualan = modal produk/bahan + komisi terapis
const modalTrx = (t) => t.items.reduce((s, i) => s + num(i.qty) * num(i.modal), 0);
const komisiTrx = (t) => t.items.reduce((s, i) => s + num(i.komisi), 0);
const hppTrx = (t) => modalTrx(t) + komisiTrx(t);

export const getRingkasanTransaksi = (dari = '', sampai = '', tokoId = '') =>
    run(() => {
        const db = getDb();
        const f = scopeFilter(meFromToken(db), { dari, sampai, toko_id: tokoId });
        const rows = filterTransaksi(db, f);
        const sum = (jenis) => {
            const list = rows.filter((t) => t.jenis === jenis);
            return {
                total: list.reduce((s, t) => s + num(t.total), 0),
                jumlah: list.length,
                qty: list.reduce((s, t) => s + t.items.reduce((a, i) => a + num(i.qty), 0), 0),
            };
        };
        const penjualan = sum('penjualan');
        const pembelian = sum('pembelian');
        const hpp = rows.filter((t) => t.jenis === 'penjualan').reduce((s, t) => s + hppTrx(t), 0);
        const biayaList = filterBiaya(db, f);
        const biaya = { total: biayaList.reduce((s, b) => s + num(b.jumlah), 0), jumlah: biayaList.length };

        // Grafik harian (maks. 31 hari terakhir dari periode)
        const harianMap = {};
        rows.forEach((t) => {
            harianMap[t.tanggal] = harianMap[t.tanggal] || { tanggal: t.tanggal, penjualan: 0, pembelian: 0 };
            harianMap[t.tanggal][t.jenis] += num(t.total);
        });
        const harian = Object.values(harianMap)
            .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
            .slice(-31);

        const per_toko = db.tokos
            .filter((t) => t.is_active && t.jenis !== 'gudang')
            .map((t) => {
                const list = rows.filter((r) => r.toko_id === t.id);
                return {
                    toko_id: t.id,
                    kode: t.kode,
                    nama: t.nama,
                    penjualan: list.filter((r) => r.jenis === 'penjualan').reduce((s, r) => s + num(r.total), 0),
                    pembelian: list.filter((r) => r.jenis === 'pembelian').reduce((s, r) => s + num(r.total), 0),
                    jumlah: list.length,
                };
            });

        return {
            data: {
                penjualan,
                pembelian,
                selisih: penjualan.total - pembelian.total,
                hpp,
                laba_kotor: penjualan.total - hpp,
                biaya,
                laba_bersih: penjualan.total - hpp - biaya.total,
                harian,
                per_toko,
            },
        };
    });

const nextKode = (list, prefix, tanggal) => {
    const tgl = tanggal.replace(/-/g, '').slice(2);
    const head = `${prefix}-${tgl}-`;
    const max = list
        .filter((x) => String(x.kode).startsWith(head))
        .reduce((m, x) => Math.max(m, Number(String(x.kode).slice(head.length)) || 0), 0);
    return `${head}${String(max + 1).padStart(3, '0')}`;
};

// Terapkan (arah = 1) atau batalkan (arah = -1) efek transaksi ke stok
const applyStok = (db, trx, arah) => {
    trx.items.forEach((i) => {
        if (!i.barang_id || kategoriTanpaStok(i.kategori)) return;
        const s = stokOf(db, i.barang_id);
        const delta = (trx.jenis === 'pembelian' ? 1 : -1) * num(i.qty) * arah;
        s[trx.toko_id] = num(s[trx.toko_id]) + delta;
    });
};

const cekStokCukup = (db, trx) => {
    if (trx.jenis !== 'penjualan') return;
    const butuh = {};
    trx.items.forEach((i) => {
        if (kategoriTanpaStok(i.kategori)) return;
        butuh[i.barang_id] = (butuh[i.barang_id] || 0) + num(i.qty);
    });
    Object.entries(butuh).forEach(([barangId, qty]) => {
        const ada = num(db.stok[barangId]?.[trx.toko_id]);
        if (ada < qty) {
            const b = db.barangs.find((x) => x.id === Number(barangId));
            fail(`Stok "${b?.nama}" di toko ini tinggal ${ada}, tidak cukup untuk ${qty}.`);
        }
    });
};

const buildTrx = (db, me, payload, existing) => {
    const jenis = existing?.jenis || (payload.jenis === 'pembelian' ? 'pembelian' : 'penjualan');
    const today = todayJakarta();
    const toko_id = me.role === 'admin' ? Number(payload.toko_id || existing?.toko_id) : me.toko_id;
    const toko = db.tokos.find((t) => t.id === toko_id) || fail('Pilih salon dulu.');
    if (jenis === 'penjualan' && toko.jenis === 'gudang') fail('Penjualan dicatat di toko, bukan di gudang.');

    const tanggal = me.role === 'admin' ? payload.tanggal || today : existing?.tanggal || today;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) fail('Tanggal tidak valid.');
    if (!String(payload.pihak_nama || '').trim()) fail(jenis === 'penjualan' ? 'Nama pelanggan wajib diisi.' : 'Nama pemasok wajib diisi.');

    const rawItems = (payload.items || []).filter((i) => String(i.nama || '').trim());
    if (!rawItems.length) fail('Isi minimal 1 layanan atau produk.');

    const items = rawItems.map((i) => {
        const qty = num(i.qty);
        const harga = num(i.harga);
        if (qty <= 0) fail(`Jumlah "${i.nama}" harus lebih dari 0.`);
        if (harga < 0) fail(`Harga "${i.nama}" tidak boleh minus.`);

        const nama = String(i.nama).trim();
        const kategori = i.kategori || 'Lainnya';
        const kondisi = i.kondisi || 'Pcs';
        let b = db.barangs.find((x) => lower(x.nama) === lower(nama) && x.kategori === kategori && x.kondisi === kondisi);

        if (!b) {
            // Barang baru otomatis masuk daftar barang
            cekKuota(db, 'barang');
            b = {
                id: nextId(db, 'barang'),
                nama,
                kategori,
                kondisi,
                sku: '',
                harga_beli_terakhir: jenis === 'pembelian' ? harga : 0,
                harga_jual_terakhir: jenis === 'penjualan' ? harga : 0,
                stok_minimum: 2,
                is_active: true,
                gambar: '',
                created_at: nowIso(),
            };
            db.barangs.push(b);
            const s = stokOf(db, b.id);
            db.tokos.forEach((t) => {
                s[t.id] = 0;
            });
        }

        // Modal (HPP) dipakai untuk menghitung laba di laporan
        const lama = existing?.items.find((x) => x.barang_id === b.id);
        const modal = jenis === 'pembelian' ? harga : lama ? num(lama.modal) : num(b.harga_beli_terakhir);

        // Terapis yang mengerjakan (wajib untuk layanan, opsional untuk produk)
        const item = { barang_id: b.id, nama: b.nama, kategori: b.kategori, kondisi: b.kondisi, qty, harga, modal };
        if (jenis === 'penjualan') {
            const tid = Number(i.terapis_id) || null;
            const t = tid ? terapisList(db).find((x) => x.id === tid) : null;
            if (tid && !t) fail(`Terapis untuk "${b.nama}" tidak ditemukan.`);
            if (!t && kategoriTanpaStok(b.kategori)) fail(`Pilih terapis yang mengerjakan "${b.nama}".`);
            if (t) {
                const sama = existing?.items.find((x) => x.barang_id === b.id && x.terapis_id === t.id);
                item.terapis_id = t.id;
                item.terapis_nama = t.nama;
                item.komisi_persen = sama ? num(sama.komisi_persen) : kategoriTanpaStok(b.kategori) ? num(t.komisi_layanan) : num(t.komisi_produk);
            }
        }
        return item;
    });

    const subtotal = items.reduce((s, i) => s + i.qty * i.harga, 0);
    const diskon = Math.min(Math.max(0, num(payload.diskon)), subtotal);

    // Komisi dihitung dari harga setelah diskon (dibagi rata sesuai porsi item)
    const faktor = subtotal ? (subtotal - diskon) / subtotal : 1;
    items.forEach((i) => {
        if (i.terapis_id) i.komisi = Math.round((i.qty * i.harga * faktor * num(i.komisi_persen)) / 100);
    });

    // Penjualan: hubungkan ke data pelanggan (dibuat otomatis kalau belum ada)
    const pelanggan = jenis === 'penjualan' ? resolvePelanggan(db, { pelanggan_id: payload.pelanggan_id, nama: payload.pihak_nama, telepon: payload.pihak_kontak, toko_id }) : null;

    return {
        jenis,
        toko_id,
        tanggal,
        pelanggan_id: pelanggan?.id || null,
        pihak_nama: pelanggan?.nama || String(payload.pihak_nama).trim(),
        pihak_kontak: payload.pihak_kontak || '',
        items,
        subtotal,
        diskon,
        total: subtotal - diskon,
        metode_bayar: payload.metode_bayar || 'Tunai',
        catatan: payload.catatan || '',
    };
};

const updateHargaTerakhir = (db, trx) => {
    trx.items.forEach((i) => {
        const b = db.barangs.find((x) => x.id === i.barang_id);
        if (!b || !i.harga) return;
        if (trx.jenis === 'pembelian') b.harga_beli_terakhir = i.harga;
        else b.harga_jual_terakhir = i.harga;
    });
};

export const createTransaksi = (payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            const data = buildTrx(db, me, payload);
            cekKuota(db, data.jenis);
            cekStokCukup(db, data);
            const trx = {
                id: nextId(db, 'transaksi'),
                kode: nextKode(db.transaksis, data.jenis === 'penjualan' ? 'JL' : 'BL', data.tanggal),
                ...data,
                user_id: me.id,
                created_at: nowIso(),
            };
            db.transaksis.push(trx);
            applyStok(db, trx, 1);
            updateHargaTerakhir(db, trx);
            // Dari booking: tandai booking selesai
            const bk = payload.booking_id ? (db.bookings || []).find((b) => b.id === Number(payload.booking_id)) : null;
            if (bk) {
                bk.status = 'selesai';
                bk.transaksi_id = trx.id;
                if (!bk.pelanggan_id) bk.pelanggan_id = trx.pelanggan_id;
            }
            return {
                message: trx.jenis === 'penjualan' ? `Penjualan ${trx.kode} tersimpan. Stok berkurang otomatis.` : `Pembelian ${trx.kode} tersimpan. Stok bertambah otomatis.`,
                data: withRelasi(db, trx),
            };
        }),
    );

export const updateTransaksi = (id, payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            const trx = db.transaksis.find((t) => t.id === Number(id)) || fail('Transaksi tidak ditemukan.');
            if (me.role !== 'admin' && (trx.toko_id !== me.toko_id || trx.tanggal !== todayJakarta())) {
                fail('Karyawan hanya bisa mengubah transaksi hari ini di tokonya.');
            }
            applyStok(db, trx, -1);
            const data = buildTrx(db, me, payload, trx);
            cekStokCukup(db, data);
            Object.assign(trx, data, { updated_at: nowIso() });
            applyStok(db, trx, 1);
            updateHargaTerakhir(db, trx);
            return { message: `Transaksi ${trx.kode} diperbarui. Stok sudah disesuaikan.`, data: withRelasi(db, trx) };
        }),
    );

export const deleteTransaksi = (id) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const trx = db.transaksis.find((t) => t.id === Number(id)) || fail('Transaksi tidak ditemukan.');
            applyStok(db, trx, -1);
            if (trx.jenis === 'pembelian') {
                trx.items.forEach((i) => {
                    if (num(db.stok[i.barang_id]?.[trx.toko_id]) < 0) {
                        fail(`Tidak bisa dihapus: "${i.nama}" sudah terjual/terkirim sehingga stok jadi minus.`);
                    }
                });
            }
            db.transaksis = db.transaksis.filter((t) => t.id !== trx.id);
            (db.bookings || []).forEach((b) => {
                if (b.transaksi_id === trx.id) {
                    b.status = 'datang';
                    b.transaksi_id = null;
                }
            });
            return { message: 'Transaksi dihapus.' };
        }),
    );

/*
|--------------------------------------------------------------------------
| Kirim stok antar lokasi (gudang -> toko)
|--------------------------------------------------------------------------
*/

const kirimRelasi = (db, k) => ({ ...k, dari: tokoInfo(db, k.dari_toko_id), ke: tokoInfo(db, k.ke_toko_id), user: userInfo(db, k.user_id) });

export const getKirimStok = (filters = {}) =>
    run(() => {
        const db = getDb();
        const me = meFromToken(db);
        const rows = db.kirims
            .filter(
                (k) =>
                    inRange(k.tanggal, filters.dari, filters.sampai) &&
                    (me.role === 'admin' || k.ke_toko_id === me.toko_id || k.dari_toko_id === me.toko_id),
            )
            .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at));
        return {
            data: rows.map((k) => kirimRelasi(db, k)),
            meta: { jumlah: rows.length, qty: rows.reduce((s, k) => s + k.items.reduce((a, i) => a + num(i.qty), 0), 0) },
        };
    });

export const createKirimStok = (payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            requireAdmin(me);
            const dari = Number(payload.dari_toko_id);
            const ke = Number(payload.ke_toko_id);
            if (!dari || !ke) fail('Pilih lokasi asal dan tujuan.');
            if (dari === ke) fail('Lokasi asal dan tujuan tidak boleh sama.');
            const items = (payload.items || []).filter((i) => i.barang_id && num(i.qty) > 0);
            if (!items.length) fail('Isi minimal 1 barang yang dikirim.');

            const id = nextId(db, 'kirim');
            const tanggal = payload.tanggal || todayJakarta();
            const k = {
                id,
                kode: nextKode(db.kirims, 'KS', tanggal),
                tanggal,
                dari_toko_id: dari,
                ke_toko_id: ke,
                catatan: payload.catatan || '',
                user_id: me.id,
                created_at: nowIso(),
                items: items.map((i) => {
                    const b = db.barangs.find((x) => x.id === Number(i.barang_id)) || fail('Barang tidak ditemukan.');
                    const s = stokOf(db, b.id);
                    if (num(s[dari]) < num(i.qty)) fail(`Stok "${b.nama}" di lokasi asal tinggal ${num(s[dari])}.`);
                    s[dari] = num(s[dari]) - num(i.qty);
                    s[ke] = num(s[ke]) + num(i.qty);
                    return { barang_id: b.id, nama: b.nama, kondisi: b.kondisi, qty: num(i.qty) };
                }),
            };
            db.kirims.push(k);
            return { message: `Kiriman ${k.kode} tercatat. Stok sudah dipindahkan.`, data: kirimRelasi(db, k) };
        }),
    );

export const deleteKirimStok = (id) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            const k = db.kirims.find((x) => x.id === Number(id)) || fail('Kiriman tidak ditemukan.');
            k.items.forEach((i) => {
                const s = stokOf(db, i.barang_id);
                if (num(s[k.ke_toko_id]) < num(i.qty)) fail(`Tidak bisa dibatalkan: "${i.nama}" di lokasi tujuan sudah terjual.`);
                s[k.ke_toko_id] = num(s[k.ke_toko_id]) - num(i.qty);
                s[k.dari_toko_id] = num(s[k.dari_toko_id]) + num(i.qty);
            });
            db.kirims = db.kirims.filter((x) => x.id !== k.id);
            return { message: `Kiriman ${k.kode} dibatalkan. Stok dikembalikan.` };
        }),
    );

/*
|--------------------------------------------------------------------------
| Biaya operasional
|--------------------------------------------------------------------------
*/

const biayaRelasi = (db, b) => ({ ...b, toko: tokoInfo(db, b.toko_id), user: userInfo(db, b.user_id) });

export const getBiayas = (filters = {}) =>
    run(() => {
        const db = getDb();
        const me = meFromToken(db);
        const f = me.role === 'admin' ? filters : { ...filters, toko_id: me.toko_id };
        const q = lower(f.search);
        const rows = filterBiaya(db, f)
            .filter((b) => !f.kategori || b.kategori === f.kategori)
            .filter((b) => !q || lower(b.keterangan).includes(q) || lower(b.kategori).includes(q) || lower(b.kode).includes(q))
            .sort((a, b) => (b.tanggal + b.created_at).localeCompare(a.tanggal + a.created_at));

        const perKategori = {};
        rows.forEach((b) => {
            perKategori[b.kategori] = (perKategori[b.kategori] || 0) + num(b.jumlah);
        });

        return {
            data: rows.map((b) => biayaRelasi(db, b)),
            meta: {
                jumlah: rows.length,
                total: rows.reduce((s, b) => s + num(b.jumlah), 0),
                per_kategori: Object.entries(perKategori)
                    .map(([kategori, total]) => ({ kategori, total }))
                    .sort((a, b) => b.total - a.total),
            },
        };
    });

const validBiaya = (db, me, payload) => {
    const jumlah = num(payload.jumlah);
    if (jumlah <= 0) fail('Jumlah biaya harus lebih dari 0.');
    if (!payload.kategori) fail('Pilih kategori biaya.');
    const toko_id = me.role === 'admin' ? (payload.toko_id ? Number(payload.toko_id) : null) : me.toko_id;
    return {
        tanggal: me.role === 'admin' ? payload.tanggal || todayJakarta() : todayJakarta(),
        toko_id,
        kategori: payload.kategori,
        keterangan: String(payload.keterangan || '').trim(),
        jumlah,
        metode_bayar: payload.metode_bayar || 'Tunai',
        bukti: payload.bukti || '',
    };
};

export const createBiaya = (payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            const data = validBiaya(db, me, payload);
            cekKuota(db, 'biaya');
            const b = { id: nextId(db, 'biaya'), kode: nextKode(db.biayas, 'BY', data.tanggal), ...data, user_id: me.id, created_at: nowIso() };
            db.biayas.push(b);
            return { message: `Biaya ${b.kode} tersimpan.`, data: biayaRelasi(db, b) };
        }),
    );

export const updateBiaya = (id, payload) =>
    run(() =>
        tx((db) => {
            const me = meFromToken(db);
            const b = db.biayas.find((x) => x.id === Number(id)) || fail('Biaya tidak ditemukan.');
            if (me.role !== 'admin' && (b.toko_id !== me.toko_id || b.tanggal !== todayJakarta())) {
                fail('Karyawan hanya bisa mengubah biaya hari ini di tokonya.');
            }
            Object.assign(b, validBiaya(db, me, payload), { updated_at: nowIso() });
            return { message: 'Biaya diperbarui.', data: biayaRelasi(db, b) };
        }),
    );

export const deleteBiaya = (id) =>
    run(() =>
        tx((db) => {
            requireAdmin(meFromToken(db));
            db.biayas = db.biayas.filter((b) => b.id !== Number(id));
            return { message: 'Biaya dihapus.' };
        }),
    );

/*
|--------------------------------------------------------------------------
| Laporan laba rugi & analisa penjualan
|--------------------------------------------------------------------------
*/

export const getLaporan = (dari = '', sampai = '', tokoId = '') =>
    run(() => {
        const db = getDb();
        requireAdmin(meFromToken(db));
        const f = { dari, sampai, toko_id: tokoId };
        const rows = filterTransaksi(db, f);
        const jual = rows.filter((t) => t.jenis === 'penjualan');
        const beli = rows.filter((t) => t.jenis === 'pembelian');
        const biayaList = filterBiaya(db, f);

        const penjualan_kotor = jual.reduce((s, t) => s + num(t.subtotal), 0);
        const diskon = jual.reduce((s, t) => s + num(t.diskon), 0);
        const penjualan_bersih = penjualan_kotor - diskon;
        const total_komisi = jual.reduce((s, t) => s + komisiTrx(t), 0);
        const modal_produk = jual.reduce((s, t) => s + modalTrx(t), 0);
        const hpp = modal_produk + total_komisi;
        const laba_kotor = penjualan_bersih - hpp;
        const total_biaya = biayaList.reduce((s, b) => s + num(b.jumlah), 0);
        const laba_bersih = laba_kotor - total_biaya;
        const total_pembelian = beli.reduce((s, t) => s + num(t.total), 0);

        const groupBy = (list, keyFn, valFn) => {
            const map = {};
            list.forEach((x) => {
                const k = keyFn(x);
                map[k] = (map[k] || 0) + valFn(x);
            });
            return map;
        };

        const biaya_per_kategori = Object.entries(groupBy(biayaList, (b) => b.kategori, (b) => num(b.jumlah)))
            .map(([kategori, total]) => ({ kategori, total }))
            .sort((a, b) => b.total - a.total);

        // Produk: qty, omzet, laba per barang
        const produk = {};
        jual.forEach((t) => {
            const faktor = t.subtotal ? (t.subtotal - t.diskon) / t.subtotal : 1;
            t.items.forEach((i) => {
                const key = i.barang_id || i.nama;
                const p = (produk[key] = produk[key] || { barang_id: i.barang_id, nama: i.nama, kategori: i.kategori, satuan: i.kondisi, qty: 0, omzet: 0, modal: 0 });
                p.qty += num(i.qty);
                p.omzet += num(i.qty) * num(i.harga) * faktor;
                p.modal += num(i.qty) * num(i.modal) + num(i.komisi);
            });
        });
        const produkList = Object.values(produk).map((p) => {
            const b = db.barangs.find((x) => x.id === p.barang_id);
            return { ...p, omzet: Math.round(p.omzet), laba: Math.round(p.omzet - p.modal), gambar: b?.gambar || '' };
        });

        const per_kategori = Object.values(
            produkList.reduce((acc, p) => {
                const k = p.kategori || 'Lainnya';
                acc[k] = acc[k] || { kategori: k, qty: 0, omzet: 0, laba: 0 };
                acc[k].qty += p.qty;
                acc[k].omzet += p.omzet;
                acc[k].laba += p.laba;
                return acc;
            }, {}),
        ).sort((a, b) => b.omzet - a.omzet);

        const per_metode = Object.entries(groupBy(jual, (t) => t.metode_bayar || 'Tunai', (t) => num(t.total)))
            .map(([metode, total]) => ({ metode, total, jumlah: jual.filter((t) => (t.metode_bayar || 'Tunai') === metode).length }))
            .sort((a, b) => b.total - a.total);

        // Harian: lengkapi setiap tanggal dalam periode (maks 92 hari terakhir)
        const tanggalList = [...rows.map((t) => t.tanggal), ...biayaList.map((b) => b.tanggal)].sort();
        const awal = dari || tanggalList[0] || todayJakarta();
        const akhir = sampai || todayJakarta();
        const harian = [];
        for (let d = awal, n = 0; d <= akhir && n < 400; d = addDays(d, 1), n += 1) {
            const j = jual.filter((t) => t.tanggal === d);
            const pj = j.reduce((s, t) => s + num(t.total), 0);
            const hp = j.reduce((s, t) => s + hppTrx(t), 0);
            const by = biayaList.filter((b) => b.tanggal === d).reduce((s, b) => s + num(b.jumlah), 0);
            harian.push({ tanggal: d, penjualan: pj, hpp: hp, biaya: by, laba: pj - hp - by, transaksi: j.length });
        }

        const per_toko = db.tokos.map((t) => {
            const tj = jual.filter((x) => x.toko_id === t.id);
            const pj = tj.reduce((s, x) => s + num(x.total), 0);
            const hp = tj.reduce((s, x) => s + hppTrx(x), 0);
            const by = biayaList.filter((b) => b.toko_id === t.id).reduce((s, b) => s + num(b.jumlah), 0);
            return { toko_id: t.id, kode: t.kode, nama: t.nama, jenis: t.jenis, penjualan: pj, hpp: hp, biaya: by, laba: pj - hp - by, transaksi: tj.length };
        });
        const biaya_umum = biayaList.filter((b) => !b.toko_id).reduce((s, b) => s + num(b.jumlah), 0);

        return {
            data: {
                periode: { dari: awal, sampai: akhir },
                penjualan_kotor,
                diskon,
                penjualan_bersih,
                hpp,
                modal_produk,
                total_komisi,
                per_terapis: rekapKomisi(db, jual).filter((r) => r.omzet > 0 || (r.is_active && (!tokoId || sameId(r.toko_id, tokoId)))),
                laba_kotor,
                total_biaya,
                laba_bersih,
                margin: penjualan_bersih ? laba_bersih / penjualan_bersih : 0,
                total_pembelian,
                jumlah_transaksi: jual.length,
                rata_transaksi: jual.length ? penjualan_bersih / jual.length : 0,
                qty_terjual: jual.reduce((s, t) => s + t.items.reduce((a, i) => a + num(i.qty), 0), 0),
                kas_masuk: penjualan_bersih,
                kas_keluar: total_pembelian + total_biaya + total_komisi,
                biaya_per_kategori,
                produk_terlaris: [...produkList].sort((a, b) => b.qty - a.qty),
                produk_terlaba: [...produkList].sort((a, b) => b.laba - a.laba),
                per_kategori,
                per_metode,
                per_toko,
                biaya_umum,
                harian,
                transaksi: jual.map((t) => withRelasi(db, t)),
                biaya: biayaList.map((b) => biayaRelasi(db, b)),
            },
        };
    });

/*
|--------------------------------------------------------------------------
| Data demo: backup, restore & reset
|--------------------------------------------------------------------------
*/

export { exportDbJson, importDbJson, resetDb } from './db';

export const getDbInfo = () => {
    const db = getDb();
    let bytes = 0;
    try {
        bytes = (localStorage.getItem('salonku_db_v1') || '').length * 2;
    } catch {
        bytes = 0;
    }
    return {
        barang: db.barangs.length,
        transaksi: db.transaksis.length,
        biaya: db.biayas.length,
        terapis: (db.terapis || []).length,
        pelanggan: (db.pelanggans || []).length,
        booking: (db.bookings || []).length,
        bytes,
    };
};

// Simpan ulang (dipakai setelah import)
export const persist = () => saveDb();
