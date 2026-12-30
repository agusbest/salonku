import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AdminNavbar from '../components/AdminNavbar';
import Loader from '../components/Loader';
import KuotaDemo from '../components/KuotaDemo';
import useCurrentUser from '../hooks/useCurrentUser';
import { getKuota } from '../services/demo';
import {
    STATUS_BOOKING,
    createBooking,
    deleteBooking,
    getBookings,
    getPelanggans,
    getStok,
    getTemplateWa,
    getTerapis,
    getTokos,
    logout,
    setStatusBooking,
    updateBooking,
} from '../services/api';
import { addDays } from '../services/db';
import { JAM_BUKA, JAM_TUTUP } from '../constants';
import { formatRupiah, isiTemplate, todayJakarta, waLink } from '../utils';

/*
 * Booking & jadwal terapis
 * - Jadwal harian: satu kolom per terapis, blok booking sesuai jam & durasi layanan.
 * - Klik slot kosong untuk booking baru di jam & terapis itu.
 * - Terapis yang sama tidak bisa dibooking di jam yang bertabrakan.
 * - Saat pelanggan datang: "Buka di Kasir" → form kasir terisi otomatis.
 */

const SLOT = 30; // menit per baris
const TINGGI = 34; // px per baris
const SUMBER = ['WhatsApp', 'Telepon', 'Instagram', 'Datang langsung'];

const keMenit = (jam) => {
    const [h, m] = String(jam || '0:0').split(':').map(Number);
    return h * 60 + (m || 0);
};
const keJam = (menit) => `${String(Math.floor(menit / 60)).padStart(2, '0')}:${String(menit % 60).padStart(2, '0')}`;
const SLOTS = Array.from({ length: ((JAM_TUTUP - JAM_BUKA) * 60) / SLOT }, (_, i) => keJam(JAM_BUKA * 60 + i * SLOT));

const tglPanjang = (ymd) =>
    new Date(`${ymd}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const namaPanggil = (nama) => String(nama || '').replace(/^(Bu|Pak|Mbak|Mas|Kak)\s+/i, '').split(' ')[0];

const emptyForm = (o = {}) => ({
    toko_id: '',
    tanggal: todayJakarta(),
    jam: '10:00',
    pelanggan_id: '',
    pelanggan_nama: '',
    telepon: '',
    sumber: 'WhatsApp',
    catatan: '',
    durasi: '',
    items: [{ barang_id: '', terapis_id: '' }],
    ...o,
});

export default function AdminBooking() {
    const user = useCurrentUser();
    const admin = user?.role === 'admin';
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const [tanggal, setTanggal] = useState(todayJakarta());
    const [tokoId, setTokoId] = useState('');
    const [tokos, setTokos] = useState([]);
    const [terapis, setTerapis] = useState([]);
    const [layanan, setLayanan] = useState([]);
    const [pelanggans, setPelanggans] = useState([]);
    const [rows, setRows] = useState([]);
    const [template, setTemplate] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [form, setForm] = useState(null);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [suggest, setSuggest] = useState(false);
    const [detail, setDetail] = useState(null);

    const salonId = admin ? tokoId : String(user?.toko_id || '');
    const gridRef = useRef(null);

    // Data pendukung: salon, terapis, layanan, pelanggan, template WA
    useEffect(() => {
        getTokos()
            .then((res) => {
                const list = (res.data || []).filter((t) => t.is_active);
                setTokos(list);
                setTokoId((v) => v || String(user?.toko_id && list.some((t) => t.id === user.toko_id) ? user.toko_id : list[0]?.id || ''));
            })
            .catch(() => setTokos([]));
        getTerapis({ aktif: true })
            .then((res) => setTerapis(res.data || []))
            .catch(() => setTerapis([]));
        getStok()
            .then((res) => setLayanan((res.data || []).filter((b) => b.tanpa_stok && b.is_active)))
            .catch(() => setLayanan([]));
        getTemplateWa()
            .then((res) => setTemplate(res.data))
            .catch(() => {});
    }, [user?.toko_id]);

    const loadPelanggan = useCallback(() => {
        getPelanggans()
            .then((res) => setPelanggans(res.data || []))
            .catch(() => setPelanggans([]));
    }, []);

    useEffect(() => {
        loadPelanggan();
    }, [loadPelanggan]);

    const load = useCallback(async () => {
        if (!salonId) return;
        try {
            setError('');
            const res = await getBookings({ tanggal, toko_id: salonId });
            setRows(res.data || []);
        } catch (err) {
            setError(err.message || 'Gagal memuat booking.');
        } finally {
            setLoading(false);
        }
    }, [tanggal, salonId]);

    useEffect(() => {
        load();
    }, [load]);

    // Gulung jadwal ke sekitar jam sekarang (hari ini) atau ke booking pertama
    useEffect(() => {
        const el = gridRef.current;
        if (!el || loading) return;
        const d = new Date(Date.now() + 7 * 3600e3);
        const now = d.getUTCHours() * 60 + d.getUTCMinutes();
        const pertama = rows.length ? Math.min(...rows.map((b) => keMenit(b.jam))) : JAM_BUKA * 60;
        const target = tanggal === todayJakarta() ? Math.min(now - 60, pertama) : pertama - 30;
        el.scrollTop = Math.max(0, ((target - JAM_BUKA * 60) / SLOT) * TINGGI);
    }, [rows, tanggal, loading]);

    const flash = (msg) => {
        setSuccess(msg);
        setTimeout(() => setSuccess(''), 4500);
    };

    const tim = useMemo(() => terapis.filter((t) => String(t.toko_id) === String(salonId)), [terapis, salonId]);
    const aktif = rows.filter((b) => b.status !== 'batal' && b.status !== 'tidak_datang');
    const tanpaTerapis = aktif.some((b) => b.items.every((i) => !i.terapis_id));
    const kolom = [...tim.map((t) => ({ id: t.id, nama: t.nama, keahlian: t.keahlian })), ...(tanpaTerapis ? [{ id: 0, nama: 'Bebas', keahlian: 'Terapis siapa saja' }] : [])];

    const today = todayJakarta();
    const nowMenit = (() => {
        const d = new Date(Date.now() + 7 * 3600e3);
        return d.getUTCHours() * 60 + d.getUTCMinutes();
    })();

    /* ---------------------------- Form ---------------------------- */

    const openCreate = useCallback(
        (o = {}) => {
            if (getKuota('booking').penuh) return;
            setEditing(null);
            setForm(emptyForm({ toko_id: salonId, tanggal, ...o }));
            setFormError('');
        },
        [salonId, tanggal],
    );

    // Dari halaman pelanggan / pengingat: /admin/booking?pelanggan=ID
    useEffect(() => {
        const pid = searchParams.get('pelanggan');
        if (!pid || !pelanggans.length || !salonId) return;
        const p = pelanggans.find((x) => String(x.id) === pid);
        if (p) {
            const fav = tim.find((t) => t.nama === p.terapis_favorit);
            openCreate({ pelanggan_id: String(p.id), pelanggan_nama: p.nama, telepon: p.telepon || '', items: [{ barang_id: '', terapis_id: fav ? String(fav.id) : '' }] });
        }
        setSearchParams({}, { replace: true });
    }, [searchParams, pelanggans, salonId, tim, openCreate, setSearchParams]);

    const openEdit = (b) => {
        setDetail(null);
        setEditing(b);
        setForm(
            emptyForm({
                toko_id: String(b.toko_id),
                tanggal: b.tanggal,
                jam: b.jam,
                pelanggan_id: b.pelanggan_id ? String(b.pelanggan_id) : '',
                pelanggan_nama: b.pelanggan_nama,
                telepon: b.telepon || '',
                sumber: b.sumber || 'WhatsApp',
                catatan: b.catatan || '',
                durasi: String(b.durasi || ''),
                items: b.items.map((i) => ({ barang_id: String(i.barang_id), terapis_id: i.terapis_id ? String(i.terapis_id) : '' })),
            }),
        );
        setFormError('');
    };

    const setItem = (idx, key, val) => setForm((f) => ({ ...f, items: f.items.map((it, i) => (i === idx ? { ...it, [key]: val } : it)) }));

    const durasiOtomatis = form
        ? form.items.reduce((s, it) => {
              const b = layanan.find((x) => String(x.id) === String(it.barang_id));
              return s + (b ? Number(b.durasi_menit || 60) : 0);
          }, 0)
        : 0;
    const durasiForm = Number(form?.durasi) || durasiOtomatis || 0;
    const hargaForm = form ? form.items.reduce((s, it) => s + Number(layanan.find((b) => String(b.id) === String(it.barang_id))?.harga_jual_terakhir || 0), 0) : 0;

    // Booking lain di tanggal form (untuk menandai terapis yang sibuk)
    const [bookingTanggalForm, setBookingTanggalForm] = useState([]);
    useEffect(() => {
        if (!form?.tanggal || !form?.toko_id) return;
        getBookings({ tanggal: form.tanggal, toko_id: form.toko_id })
            .then((res) => setBookingTanggalForm(res.data || []))
            .catch(() => setBookingTanggalForm([]));
    }, [form?.tanggal, form?.toko_id]);

    const sibuk = (terapisId) => {
        if (!form || !terapisId) return null;
        const mulai = keMenit(form.jam);
        const akhir = mulai + (durasiForm || 30);
        return bookingTanggalForm.find(
            (b) =>
                b.id !== editing?.id &&
                ['dijadwalkan', 'datang'].includes(b.status) &&
                b.items.some((i) => String(i.terapis_id) === String(terapisId)) &&
                mulai < keMenit(b.jam) + Number(b.durasi) &&
                keMenit(b.jam) < akhir,
        );
    };

    const pelangganCocok = useMemo(() => {
        const q = String(form?.pelanggan_nama || '').trim().toLowerCase();
        if (!q || form?.pelanggan_id) return [];
        const d = q.replace(/\D/g, '');
        return pelanggans
            .filter((p) => p.nama.toLowerCase().includes(q) || (d.length >= 4 && String(p.telepon || '').replace(/\D/g, '').includes(d)))
            .slice(0, 6);
    }, [form?.pelanggan_nama, form?.pelanggan_id, pelanggans]);

    const pilihPelanggan = (p) => {
        const fav = terapis.find((t) => t.nama === p.terapis_favorit && String(t.toko_id) === String(form.toko_id));
        setForm((f) => ({
            ...f,
            pelanggan_id: String(p.id),
            pelanggan_nama: p.nama,
            telepon: p.telepon || f.telepon,
            items: f.items.map((it, i) => (i === 0 && !it.terapis_id && fav ? { ...it, terapis_id: String(fav.id) } : it)),
        }));
        setSuggest(false);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            setSaving(true);
            setFormError('');
            const payload = { ...form, durasi: Number(form.durasi) || 0, pelanggan_id: form.pelanggan_id ? Number(form.pelanggan_id) : null };
            const res = editing ? await updateBooking(editing.id, payload) : await createBooking(payload);
            setForm(null);
            flash(res.message);
            if (res.data.tanggal !== tanggal) setTanggal(res.data.tanggal);
            else await load();
            loadPelanggan();
            setDetail({ ...res.data, baru: !editing });
        } catch (err) {
            setFormError(err.message || 'Gagal menyimpan booking.');
        } finally {
            setSaving(false);
        }
    };

    /* --------------------------- Aksi --------------------------- */

    const ubahStatus = async (b, status) => {
        try {
            const res = await setStatusBooking(b.id, status);
            flash(res.message);
            setDetail(res.data);
            await load();
        } catch (err) {
            setError(err.message);
            setDetail(null);
        }
    };

    const bukaKasir = async (b) => {
        try {
            if (b.status === 'dijadwalkan') await setStatusBooking(b.id, 'datang');
            navigate(`/admin/penjualan?booking=${b.id}`);
        } catch (err) {
            setError(err.message);
        }
    };

    const hapus = async (b) => {
        if (!window.confirm(`Hapus booking ${b.kode}?`)) return;
        try {
            const res = await deleteBooking(b.id);
            setDetail(null);
            flash(res.message);
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    const pesanKonfirmasi = (b) =>
        isiTemplate(template?.booking || '', {
            nama: namaPanggil(b.pelanggan_nama),
            salon: b.toko?.nama || 'salon kami',
            tanggal: tglPanjang(b.tanggal),
            jam: `${b.jam} – ${b.selesai_jam}`,
            layanan: b.items.map((i) => i.nama).join(', '),
            terapis: [...new Set(b.items.map((i) => i.terapis_nama).filter(Boolean))].join(', ') || 'akan kami siapkan',
        });

    const handleLogout = async () => {
        try {
            await logout();
        } finally {
            window.location.href = '/login';
        }
    };

    const kuota = getKuota('booking');
    const ringkas = {
        total: rows.length,
        dijadwalkan: rows.filter((b) => b.status === 'dijadwalkan').length,
        datang: rows.filter((b) => b.status === 'datang').length,
        selesai: rows.filter((b) => b.status === 'selesai').length,
        batal: rows.filter((b) => b.status === 'batal' || b.status === 'tidak_datang').length,
    };

    return (
        <main className="admin-page trx-page bk-page">
            <AdminNavbar onLogout={handleLogout} />

            <section className="admin-container">
                <div className="admin-heading">
                    <div>
                        <span>// PELANGGAN</span>
                        <h2>BOOKING & JADWAL</h2>
                        <p>
                            Jadwal pelanggan per terapis. Klik kotak kosong di jadwal untuk booking di jam itu. Saat pelanggan datang,
                            buka bookingnya di Kasir: layanan & terapis sudah terisi otomatis.
                        </p>
                    </div>
                    <button type="button" className="btn-primary" onClick={() => openCreate()} disabled={kuota.penuh}>
                        + BOOKING BARU
                    </button>
                </div>

                <KuotaDemo nama="booking" kuota={kuota} />

                {success && (
                    <div className="admin-success">
                        <span className="admin-success-icon">✓</span>
                        <span>{success}</span>
                    </div>
                )}
                {error && (
                    <div className="admin-error">
                        <span>!</span>
                        {error}
                    </div>
                )}

                <div className="trx-toolbar bk-toolbar">
                    <div className="trx-periode">
                        <button type="button" onClick={() => setTanggal(addDays(tanggal, -1))} aria-label="Hari sebelumnya">‹</button>
                        <button type="button" className={tanggal === today ? 'active' : ''} onClick={() => setTanggal(today)}>HARI INI</button>
                        <button type="button" className={tanggal === addDays(today, 1) ? 'active' : ''} onClick={() => setTanggal(addDays(today, 1))}>BESOK</button>
                        <button type="button" onClick={() => setTanggal(addDays(tanggal, 1))} aria-label="Hari berikutnya">›</button>
                    </div>
                    <label className="trx-date">
                        <span>TANGGAL</span>
                        <input type="date" value={tanggal} onChange={(e) => e.target.value && setTanggal(e.target.value)} />
                    </label>
                    {admin && tokos.length > 1 && (
                        <div className="admin-filter trx-toko-filter">
                            <select value={tokoId} onChange={(e) => setTokoId(e.target.value)} aria-label="Pilih salon">
                                {tokos.map((t) => (
                                    <option key={t.id} value={t.id}>{t.nama.toUpperCase()}</option>
                                ))}
                            </select>
                        </div>
                    )}
                </div>

                <div className="bk-summary">
                    <h3>{tglPanjang(tanggal)}</h3>
                    <span><b>{ringkas.total}</b> booking</span>
                    <span className="st-dijadwalkan"><b>{ringkas.dijadwalkan}</b> dijadwalkan</span>
                    <span className="st-datang"><b>{ringkas.datang}</b> sedang dilayani</span>
                    <span className="st-selesai"><b>{ringkas.selesai}</b> selesai</span>
                    {ringkas.batal > 0 && <span className="st-batal"><b>{ringkas.batal}</b> batal / tidak datang</span>}
                </div>

                {loading ? (
                    <Loader text="Memuat jadwal..." variant="dual" />
                ) : kolom.length === 0 ? (
                    <div className="admin-state admin-empty">
                        <strong>BELUM ADA TERAPIS DI SALON INI</strong>
                        <span>Tambahkan terapis dulu di menu Terapis & Komisi.</span>
                    </div>
                ) : (
                    <div className="bk-grid-wrap" ref={gridRef}>
                        <div className="bk-grid" style={{ '--bk-kolom': kolom.length, '--bk-tinggi': `${TINGGI}px` }}>
                            <div className="bk-head bk-time-head" />
                            {kolom.map((k) => (
                                <div className="bk-head" key={k.id}>
                                    <strong>{k.nama}</strong>
                                    <small>{k.keahlian}</small>
                                </div>
                            ))}

                            <div className="bk-times">
                                {SLOTS.map((s) => (
                                    <span key={s} style={{ height: TINGGI }}>{s.endsWith(':00') ? s : ''}</span>
                                ))}
                            </div>

                            {kolom.map((k, kIdx) => (
                                <div className="bk-col" key={k.id} style={{ height: SLOTS.length * TINGGI }}>
                                    {tanggal === today && nowMenit >= JAM_BUKA * 60 && nowMenit < JAM_TUTUP * 60 && (
                                        <div className="bk-now" style={{ top: ((nowMenit - JAM_BUKA * 60) / SLOT) * TINGGI }} aria-hidden="true">
                                            {kIdx === 0 && <span>{keJam(nowMenit)}</span>}
                                        </div>
                                    )}
                                    {SLOTS.map((s) => {
                                        const lewat = tanggal < today || (tanggal === today && keMenit(s) + SLOT <= nowMenit);
                                        return (
                                            <button
                                                type="button"
                                                key={s}
                                                className={`bk-slot ${s.endsWith(':00') ? 'jam' : ''} ${lewat ? 'lewat' : ''}`}
                                                style={{ height: TINGGI }}
                                                disabled={lewat || kuota.penuh}
                                                onClick={() => openCreate({ jam: s, items: [{ barang_id: '', terapis_id: k.id ? String(k.id) : '' }] })}
                                                aria-label={`Booking ${k.nama} jam ${s}`}
                                            />
                                        );
                                    })}
                                    {rows
                                        .filter((b) => (k.id ? b.items.some((i) => i.terapis_id === k.id) : b.items.every((i) => !i.terapis_id)))
                                        .map((b) => {
                                            const top = ((keMenit(b.jam) - JAM_BUKA * 60) / SLOT) * TINGGI;
                                            const h = Math.max(TINGGI - 4, (Number(b.durasi) / SLOT) * TINGGI - 4);
                                            return (
                                                <button
                                                    type="button"
                                                    key={b.id}
                                                    className={`bk-block st-${b.status}`}
                                                    style={{ top: top + 2, height: h }}
                                                    onClick={() => setDetail(b)}
                                                    title={`${b.jam}–${b.selesai_jam} ${b.pelanggan_nama}`}
                                                >
                                                    <strong>{b.pelanggan_nama}</strong>
                                                    <small>{b.jam}–{b.selesai_jam}</small>
                                                    {h > 50 && <small>{b.items.map((i) => i.nama).join(', ')}</small>}
                                                </button>
                                            );
                                        })}
                                </div>
                            ))}

                        </div>
                    </div>
                )}

                {/* Daftar booking hari itu (ringkas, nyaman di HP) */}
                {!loading && rows.length > 0 && (
                    <div className="dash-panel bk-list-panel">
                        <div className="dash-panel-head">
                            <h3>Daftar booking</h3>
                        </div>
                        <ul className="bk-list">
                            {rows.map((b) => (
                                <li key={b.id}>
                                    <button type="button" onClick={() => setDetail(b)}>
                                        <span className="bk-list-jam">{b.jam}<small>{b.selesai_jam}</small></span>
                                        <span className="bk-list-info">
                                            <strong>{b.pelanggan_nama}</strong>
                                            <small>{b.items.map((i) => `${i.nama}${i.terapis_nama ? ` · ${i.terapis_nama}` : ''}`).join(', ')}</small>
                                        </span>
                                        <span className={`bk-badge st-${b.status}`}>{STATUS_BOOKING[b.status]}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </section>

            {/* DETAIL BOOKING */}
            {detail && (
                <div className="admin-modal-overlay" onClick={(e) => e.target === e.currentTarget && setDetail(null)}>
                    <div className="admin-modal pnl-modal bk-detail">
                        <button type="button" className="modal-close" onClick={() => setDetail(null)} aria-label="Tutup">×</button>
                        <span className={`bk-badge st-${detail.status}`}>{STATUS_BOOKING[detail.status]}</span>
                        <h2>{detail.pelanggan_nama}</h2>
                        <p className="bk-detail-sub">
                            {detail.kode} · {tglPanjang(detail.tanggal)} · <b>{detail.jam}–{detail.selesai_jam}</b> ({detail.durasi} menit)
                        </p>
                        {detail.baru && <p className="bk-baru">✅ Booking tersimpan. Kirim konfirmasi ke pelanggan lewat WhatsApp?</p>}

                        <ul className="bk-items">
                            {detail.items.map((i, idx) => (
                                <li key={idx}>
                                    <span>{i.nama}</span>
                                    <span>{i.terapis_nama ? `👩‍🎨 ${i.terapis_nama}` : 'Terapis bebas'}</span>
                                    <b>{formatRupiah(i.harga)}</b>
                                </li>
                            ))}
                        </ul>
                        <p className="bk-detail-sub">
                            📱 {detail.telepon || 'Tanpa no. WA'} · via {detail.sumber || '-'}
                            {detail.toko && ` · ${detail.toko.nama}`}
                        </p>
                        {detail.pelanggan?.catatan && <p className="plg-catatan">📝 {detail.pelanggan.catatan}</p>}
                        {detail.catatan && <p className="plg-catatan">💬 {detail.catatan}</p>}

                        <div className="bk-actions">
                            {['dijadwalkan', 'datang'].includes(detail.status) && (
                                <button type="button" className="btn-primary" onClick={() => bukaKasir(detail)}>
                                    💳 PELANGGAN DATANG · BUKA KASIR
                                </button>
                            )}
                            {detail.status === 'dijadwalkan' && detail.telepon && (
                                <a className="pgw-wa" href={waLink(detail.telepon, pesanKonfirmasi(detail))} target="_blank" rel="noreferrer">
                                    💬 Kirim konfirmasi WA
                                </a>
                            )}
                            {detail.status !== 'selesai' && (
                                <div className="bk-actions-row">
                                    {['dijadwalkan', 'datang'].includes(detail.status) && (
                                        <button type="button" className="dash-btn ghost" onClick={() => openEdit(detail)}>✏️ Ubah jadwal</button>
                                    )}
                                    {detail.status === 'dijadwalkan' && (
                                        <>
                                            <button type="button" className="dash-btn ghost" onClick={() => ubahStatus(detail, 'batal')}>Batal</button>
                                            <button type="button" className="dash-btn ghost" onClick={() => ubahStatus(detail, 'tidak_datang')}>Tidak datang</button>
                                        </>
                                    )}
                                    {detail.status === 'datang' && (
                                        <button type="button" className="dash-btn ghost" onClick={() => ubahStatus(detail, 'dijadwalkan')}>Kembalikan ke dijadwalkan</button>
                                    )}
                                    {['batal', 'tidak_datang'].includes(detail.status) && (
                                        <button type="button" className="dash-btn ghost" onClick={() => ubahStatus(detail, 'dijadwalkan')}>Aktifkan lagi</button>
                                    )}
                                    {admin && (
                                        <button type="button" className="dash-btn ghost bk-danger" onClick={() => hapus(detail)}>Hapus</button>
                                    )}
                                </div>
                            )}
                            {detail.status === 'selesai' && <p className="bk-detail-sub">Sudah dibayar di Kasir. Lihat transaksinya di menu Kasir Salon.</p>}
                        </div>
                    </div>
                </div>
            )}

            {/* FORM BOOKING */}
            {form && (
                <div className="admin-modal-overlay" onClick={(e) => e.target === e.currentTarget && !saving && setForm(null)}>
                    <div className="admin-modal pnl-modal bk-form">
                        <button type="button" className="modal-close" onClick={() => setForm(null)} aria-label="Tutup">×</button>
                        <h2>{editing ? 'UBAH BOOKING' : 'BOOKING BARU'}</h2>

                        {formError && (
                            <div className="admin-error">
                                <span>!</span>
                                {formError}
                            </div>
                        )}

                        <form onSubmit={handleSubmit}>
                            <div className="pnl-grid-2">
                                <div className="form-group bk-pelanggan">
                                    <label htmlFor="bk-nama">NAMA PELANGGAN</label>
                                    <input
                                        id="bk-nama"
                                        value={form.pelanggan_nama}
                                        onChange={(e) => {
                                            setForm({ ...form, pelanggan_nama: e.target.value, pelanggan_id: '' });
                                            setSuggest(true);
                                        }}
                                        onFocus={() => setSuggest(true)}
                                        onBlur={() => setTimeout(() => setSuggest(false), 150)}
                                        placeholder="Ketik nama / no. WA"
                                        autoComplete="off"
                                        required
                                    />
                                    {form.pelanggan_id ? (
                                        <small className="trx-stok-hint">✓ Pelanggan terdaftar</small>
                                    ) : form.pelanggan_nama ? (
                                        <small className="trx-stok-hint">Pelanggan baru, otomatis tersimpan</small>
                                    ) : null}
                                    {suggest && pelangganCocok.length > 0 && (
                                        <ul className="trx-suggest">
                                            {pelangganCocok.map((p) => (
                                                <li key={p.id}>
                                                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pilihPelanggan(p)}>
                                                        <i className="trx-suggest-img plg-avatar-mini">{p.nama.replace(/^(Bu|Pak|Mbak|Mas|Kak)\s+/i, '').slice(0, 1)}</i>
                                                        <span>
                                                            <strong>{p.nama}</strong>
                                                            <small>{[p.telepon, p.terapis_favorit && `favorit ${p.terapis_favorit}`].filter(Boolean).join(' · ')}</small>
                                                        </span>
                                                        <em className="ada">{p.kunjungan}×</em>
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                                <div className="form-group">
                                    <label htmlFor="bk-wa">NO. WHATSAPP</label>
                                    <input id="bk-wa" type="tel" value={form.telepon} onChange={(e) => setForm({ ...form, telepon: e.target.value })} placeholder="08xxxxxxxxxx" />
                                </div>
                            </div>

                            <div className="pnl-grid-3">
                                {admin && tokos.length > 1 && (
                                    <div className="form-group">
                                        <label htmlFor="bk-salon">SALON</label>
                                        <select
                                            id="bk-salon"
                                            value={form.toko_id}
                                            onChange={(e) => setForm({ ...form, toko_id: e.target.value, items: form.items.map((i) => ({ ...i, terapis_id: '' })) })}
                                            disabled={Boolean(editing)}
                                        >
                                            {tokos.map((t) => (
                                                <option key={t.id} value={t.id}>{t.nama}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                <div className="form-group">
                                    <label htmlFor="bk-tgl">TANGGAL</label>
                                    <input id="bk-tgl" type="date" value={form.tanggal} min={editing ? undefined : today} onChange={(e) => setForm({ ...form, tanggal: e.target.value })} required />
                                </div>
                                <div className="form-group">
                                    <label htmlFor="bk-jam">JAM MULAI</label>
                                    <select id="bk-jam" value={form.jam} onChange={(e) => setForm({ ...form, jam: e.target.value })}>
                                        {SLOTS.map((s) => (
                                            <option key={s} value={s}>{s}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="trx-items-editor bk-items-editor">
                                <div className="trx-items-head">
                                    <span>LAYANAN</span>
                                    <span>TERAPIS</span>
                                    <span />
                                </div>
                                {form.items.map((it, idx) => {
                                    const b = layanan.find((x) => String(x.id) === String(it.barang_id));
                                    return (
                                        <div className="trx-item-row" key={idx}>
                                            <select value={it.barang_id} onChange={(e) => setItem(idx, 'barang_id', e.target.value)} required aria-label="Layanan">
                                                <option value="">Pilih layanan</option>
                                                {[...new Set(layanan.map((x) => x.kategori))].map((kat) => (
                                                    <optgroup key={kat} label={kat}>
                                                        {layanan
                                                            .filter((x) => x.kategori === kat)
                                                            .map((x) => (
                                                                <option key={x.id} value={x.id}>
                                                                    {x.nama} · {x.durasi_menit || 60} mnt · {formatRupiah(x.harga_jual_terakhir)}
                                                                </option>
                                                            ))}
                                                    </optgroup>
                                                ))}
                                            </select>
                                            <select value={it.terapis_id} onChange={(e) => setItem(idx, 'terapis_id', e.target.value)} aria-label="Terapis">
                                                <option value="">Terapis bebas</option>
                                                {terapis
                                                    .filter((t) => String(t.toko_id) === String(form.toko_id))
                                                    .map((t) => {
                                                        const s = sibuk(t.id);
                                                        return (
                                                            <option key={t.id} value={t.id}>
                                                                {t.nama}
                                                                {s ? ` — sibuk ${s.jam}–${s.selesai_jam}` : ''}
                                                            </option>
                                                        );
                                                    })}
                                            </select>
                                            <button
                                                type="button"
                                                className="trx-item-remove"
                                                onClick={() => setForm({ ...form, items: form.items.filter((_, i) => i !== idx) })}
                                                disabled={form.items.length === 1}
                                                aria-label="Hapus layanan"
                                            >
                                                ×
                                            </button>
                                            {b && sibuk(it.terapis_id) && (
                                                <small className="trx-stok-hint kurang bk-warn">
                                                    Jam ini bentrok dengan booking {sibuk(it.terapis_id).pelanggan_nama}. Pilih jam atau terapis lain.
                                                </small>
                                            )}
                                        </div>
                                    );
                                })}
                                <button type="button" className="trx-add-item" onClick={() => setForm({ ...form, items: [...form.items, { barang_id: '', terapis_id: '' }] })}>
                                    + TAMBAH LAYANAN
                                </button>
                            </div>

                            <div className="pnl-grid-3">
                                <div className="form-group">
                                    <label htmlFor="bk-durasi">DURASI (MENIT)</label>
                                    <input
                                        id="bk-durasi"
                                        type="number"
                                        min="15"
                                        step="15"
                                        value={form.durasi}
                                        onChange={(e) => setForm({ ...form, durasi: e.target.value })}
                                        placeholder={durasiOtomatis ? `${durasiOtomatis} (otomatis)` : 'otomatis'}
                                    />
                                </div>
                                <div className="form-group">
                                    <label htmlFor="bk-sumber">BOOKING LEWAT</label>
                                    <select id="bk-sumber" value={form.sumber} onChange={(e) => setForm({ ...form, sumber: e.target.value })}>
                                        {SUMBER.map((s) => (
                                            <option key={s} value={s}>{s}</option>
                                        ))}
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>PERKIRAAN</label>
                                    <div className="bk-estimasi">
                                        {form.jam}–{keJam(keMenit(form.jam) + (durasiForm || 0))} · {formatRupiah(hargaForm)}
                                    </div>
                                </div>
                            </div>

                            <div className="form-group">
                                <label htmlFor="bk-cat">CATATAN</label>
                                <input id="bk-cat" value={form.catatan} onChange={(e) => setForm({ ...form, catatan: e.target.value })} placeholder="Contoh: minta warna ash brown, datang berdua" />
                            </div>

                            <button type="submit" className="btn-primary modal-submit" disabled={saving}>
                                {saving ? 'MENYIMPAN...' : 'SIMPAN BOOKING'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </main>
    );
}
