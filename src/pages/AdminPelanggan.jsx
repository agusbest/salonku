import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminNavbar from '../components/AdminNavbar';
import IconButton from '../components/IconButton';
import Loader from '../components/Loader';
import Pagination from '../components/Pagination';
import KuotaDemo from '../components/KuotaDemo';
import usePagination from '../hooks/usePagination';
import useCurrentUser from '../hooks/useCurrentUser';
import { getKuota } from '../services/demo';
import { STATUS_BOOKING, createPelanggan, deletePelanggan, getPelanggan, getPelanggans, getTokos, logout, updatePelanggan } from '../services/api';
import { exportExcel, formatAngka, formatRupiah, formatTanggalPendek, waLink } from '../utils';

/*
 * Data pelanggan salon.
 * Pelanggan tercatat otomatis dari Kasir (nama + nomor WA), atau ditambah manual.
 * Riwayat kunjungan, terapis favorit & booking berikutnya diambil dari transaksi.
 */

const STATUS = {
    aktif: ['Rutin', 'lunas'],
    jarang: ['Jarang datang', 'dp'],
    hilang: ['Lama tidak datang', 'belum'],
    baru: ['Belum ada kunjungan', 'netral'],
};

const FILTER = [
    ['', 'Semua'],
    ['aktif', 'Rutin (≤ 45 hari)'],
    ['jarang', 'Jarang (46–90 hari)'],
    ['hilang', 'Lama (> 90 hari)'],
    ['ultah', 'Ulang tahun minggu ini'],
];

const emptyForm = { nama: '', telepon: '', tanggal_lahir: '', catatan: '', toko_id: '' };

const hariLalu = (n) => (n === null ? '-' : n === 0 ? 'Hari ini' : n === 1 ? 'Kemarin' : `${n} hari lalu`);

export default function AdminPelanggan() {
    const user = useCurrentUser();
    const admin = user?.role === 'admin';

    const [rows, setRows] = useState([]);
    const [meta, setMeta] = useState(null);
    const [tokos, setTokos] = useState([]);
    const [search, setSearch] = useState('');
    const [status, setStatus] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [form, setForm] = useState(null);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [detail, setDetail] = useState(null);
    const [exporting, setExporting] = useState(false);

    const load = useCallback(async () => {
        try {
            setError('');
            const res = await getPelanggans({ search, status });
            setRows(res.data || []);
            setMeta(res.meta || null);
        } catch (err) {
            setError(err.message || 'Gagal memuat pelanggan.');
        } finally {
            setLoading(false);
        }
    }, [search, status]);

    useEffect(() => {
        const t = setTimeout(load, 250);
        return () => clearTimeout(t);
    }, [load]);

    useEffect(() => {
        getTokos()
            .then((res) => setTokos((res.data || []).filter((t) => t.is_active)))
            .catch(() => setTokos([]));
    }, []);

    const flash = (msg) => {
        setSuccess(msg);
        setTimeout(() => setSuccess(''), 4000);
    };

    const paging = usePagination(rows, { perPage: 10, resetKey: `${search}|${status}` });

    const openCreate = () => {
        setEditing(null);
        setForm({ ...emptyForm, toko_id: String(user?.toko_id || tokos[0]?.id || '') });
        setFormError('');
    };

    const openEdit = (p) => {
        setEditing(p);
        setForm({ nama: p.nama || '', telepon: p.telepon || '', tanggal_lahir: p.tanggal_lahir || '', catatan: p.catatan || '', toko_id: String(p.toko_id || '') });
        setFormError('');
    };

    const openDetail = async (p) => {
        try {
            const res = await getPelanggan(p.id);
            setDetail(res.data);
        } catch (err) {
            setError(err.message);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            setSaving(true);
            setFormError('');
            const res = editing ? await updatePelanggan(editing.id, form) : await createPelanggan(form);
            setForm(null);
            flash(res.message);
            await load();
            if (detail && editing && detail.id === editing.id) openDetail(editing);
        } catch (err) {
            setFormError(err.message || 'Gagal menyimpan pelanggan.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (p) => {
        if (!window.confirm(`Hapus pelanggan "${p.nama}"? Riwayat transaksinya tetap ada.`)) return;
        try {
            const res = await deletePelanggan(p.id);
            setDetail(null);
            flash(res.message);
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    const exportXlsx = async () => {
        try {
            setExporting(true);
            await exportExcel('pelanggan-salon', [
                {
                    name: 'Pelanggan',
                    columns: [
                        { header: 'Nama', key: 'nama', width: 24 },
                        { header: 'No. WA', key: 'telepon', width: 16 },
                        { header: 'Tanggal Lahir', key: 'tanggal_lahir', width: 13 },
                        { header: 'Kunjungan', key: 'kunjungan', width: 11, type: 'number' },
                        { header: 'Total Belanja', key: 'total', width: 16, type: 'rupiah' },
                        { header: 'Terakhir Datang', key: 'terakhir', width: 14 },
                        { header: 'Layanan Terakhir', key: 'layanan_terakhir', width: 30 },
                        { header: 'Terapis Favorit', key: 'terapis_favorit', width: 15 },
                        { header: 'Status', key: 'status_label', width: 18 },
                        { header: 'Catatan', key: 'catatan', width: 34 },
                    ],
                    rows: rows.map((r) => ({ ...r, status_label: STATUS[r.status]?.[0] || r.status })),
                    totals: { nama: 'TOTAL', kunjungan: rows.reduce((s, r) => s + r.kunjungan, 0), total: rows.reduce((s, r) => s + r.total, 0) },
                },
            ]);
        } catch {
            setError('Gagal membuat file Excel.');
        } finally {
            setExporting(false);
        }
    };

    const handleLogout = async () => {
        try {
            await logout();
        } finally {
            window.location.href = '/login';
        }
    };

    const kuota = getKuota('pelanggan');

    return (
        <main className="admin-page trx-page plg-page">
            <AdminNavbar onLogout={handleLogout} />

            <section className="admin-container">
                <div className="admin-heading">
                    <div>
                        <span>// PELANGGAN</span>
                        <h2>DATA PELANGGAN</h2>
                        <p>
                            Pelanggan tercatat otomatis saat kasir mengisi nama & nomor WA. Lihat kapan terakhir datang,
                            layanan favorit, terapis langganan, dan catatan khusus (alergi, preferensi).
                        </p>
                    </div>
                    <button type="button" className="btn-primary" onClick={openCreate} disabled={kuota.penuh}>
                        + TAMBAH PELANGGAN
                    </button>
                </div>

                <KuotaDemo nama="pelanggan" kuota={kuota} />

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

                <div className="dash-stats plg-stats">
                    {[
                        ['', 'Total pelanggan', meta?.total, 'tercatat', 'jual'],
                        ['aktif', 'Rutin', meta?.aktif, 'datang ≤ 45 hari terakhir', ''],
                        ['jarang', 'Jarang datang', meta?.jarang, '46–90 hari belum kembali', 'biaya'],
                        ['hilang', 'Lama tidak datang', meta?.hilang, 'lebih dari 90 hari', ''],
                        ['ultah', 'Ulang tahun', meta?.ultah, '7 hari ke depan', 'laba'],
                    ].map(([key, label, val, sub, cls]) => (
                        <button
                            type="button"
                            key={label}
                            className={`dash-stat stk-filter-card ${cls} ${status === key && key ? 'active' : ''}`}
                            onClick={() => setStatus(status === key ? '' : key)}
                        >
                            <span>{label}</span>
                            <strong>{formatAngka(val)}</strong>
                            <small>{sub}</small>
                        </button>
                    ))}
                </div>

                <div className="trx-toolbar">
                    <div className="admin-search">
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                            <path d="M16 16l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                        </svg>
                        <input type="search" placeholder="CARI NAMA ATAU NO. WA..." value={search} onChange={(e) => setSearch(e.target.value)} />
                    </div>
                    <div className="admin-filter">
                        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter status">
                            {FILTER.map(([v, l]) => (
                                <option key={v} value={v}>{l.toUpperCase()}</option>
                            ))}
                        </select>
                    </div>
                    <button type="button" className="trx-export" onClick={exportXlsx} disabled={!rows.length || exporting}>
                        {exporting ? 'MENYIAPKAN...' : 'EKSPOR EXCEL'}
                    </button>
                </div>

                {loading ? (
                    <Loader text="Memuat pelanggan..." variant="dual" />
                ) : rows.length === 0 ? (
                    <div className="admin-state admin-empty">
                        <strong>BELUM ADA PELANGGAN</strong>
                        <span>Pelanggan akan tercatat otomatis dari Kasir, atau klik + TAMBAH PELANGGAN.</span>
                    </div>
                ) : (
                    <>
                        <div className="trx-table-wrap">
                            <table className="trx-table plg-table">
                                <thead>
                                    <tr>
                                        <th>PELANGGAN</th>
                                        <th className="num">KUNJUNGAN</th>
                                        <th className="num">TOTAL BELANJA</th>
                                        <th>TERAKHIR DATANG</th>
                                        <th>TERAPIS FAVORIT</th>
                                        <th>STATUS</th>
                                        <th className="act">AKSI</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paging.rows.map((p) => (
                                        <tr key={p.id}>
                                            <td data-label="Pelanggan">
                                                <button type="button" className="trp-who plg-name" onClick={() => openDetail(p)}>
                                                    <span className="trp-avatar plg-avatar" aria-hidden="true">{p.nama.replace(/^(Bu|Pak|Mbak|Mas|Kak)\s+/i, '').slice(0, 1).toUpperCase()}</span>
                                                    <span>
                                                        <strong>{p.nama}</strong>
                                                        <small>
                                                            {p.telepon || 'Belum ada no. WA'}
                                                            {p.ultah_dalam !== null && p.ultah_dalam <= 7 && <em className="plg-ultah">🎂 {p.ultah_dalam === 0 ? 'hari ini' : `${p.ultah_dalam} hari lagi`}</em>}
                                                        </small>
                                                    </span>
                                                </button>
                                            </td>
                                            <td className="num" data-label="Kunjungan">{formatAngka(p.kunjungan)}×</td>
                                            <td className="num" data-label="Total belanja">{formatRupiah(p.total)}</td>
                                            <td data-label="Terakhir datang">
                                                <b>{hariLalu(p.hari_sejak)}</b>
                                                <small className="plg-sub">{p.layanan_terakhir || '-'}</small>
                                            </td>
                                            <td data-label="Terapis favorit">{p.terapis_favorit || '-'}</td>
                                            <td data-label="Status">
                                                <span className={`trx-status ${STATUS[p.status]?.[1]}`}>{STATUS[p.status]?.[0]}</span>
                                                {p.booking_berikut && (
                                                    <small className="plg-sub plg-booking">📅 {formatTanggalPendek(p.booking_berikut.tanggal)} {p.booking_berikut.jam}</small>
                                                )}
                                            </td>
                                            <td className="act">
                                                <div className="trx-actions">
                                                    <IconButton icon="nota" label="Riwayat" onClick={() => openDetail(p)} />
                                                    {p.telepon && (
                                                        <a className="icon-btn plg-wa" href={waLink(p.telepon)} target="_blank" rel="noreferrer" title="Chat WhatsApp" aria-label="Chat WhatsApp">
                                                            WA
                                                        </a>
                                                    )}
                                                    <IconButton icon="edit" label="Edit" onClick={() => openEdit(p)} />
                                                    {admin && <IconButton icon="hapus" label="Hapus" variant="danger" onClick={() => handleDelete(p)} />}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <Pagination {...paging.props} label="pelanggan" />
                    </>
                )}
            </section>

            {/* DETAIL PELANGGAN */}
            {detail && (
                <div className="admin-modal-overlay" onClick={(e) => e.target === e.currentTarget && setDetail(null)}>
                    <div className="admin-modal pnl-modal plg-detail">
                        <button type="button" className="modal-close" onClick={() => setDetail(null)} aria-label="Tutup">×</button>
                        <div className="plg-detail-head">
                            <span className="trp-avatar plg-avatar lg">{detail.nama.replace(/^(Bu|Pak|Mbak|Mas|Kak)\s+/i, '').slice(0, 1).toUpperCase()}</span>
                            <div>
                                <h2>{detail.nama}</h2>
                                <p>
                                    {detail.telepon || 'Belum ada no. WA'}
                                    {detail.tanggal_lahir && ` · Lahir ${formatTanggalPendek(detail.tanggal_lahir)}`}
                                    {detail.toko && ` · ${detail.toko.nama}`}
                                </p>
                            </div>
                        </div>

                        {detail.catatan && <p className="plg-catatan">📝 {detail.catatan}</p>}

                        <div className="plg-mini">
                            <div><span>Kunjungan</span><b>{detail.kunjungan}×</b></div>
                            <div><span>Total belanja</span><b>{formatRupiah(detail.total)}</b></div>
                            <div><span>Terakhir datang</span><b>{hariLalu(detail.hari_sejak)}</b></div>
                            <div><span>Terapis favorit</span><b>{detail.terapis_favorit || '-'}</b></div>
                        </div>

                        <div className="plg-actions">
                            <Link className="btn-primary" to={`/admin/booking?pelanggan=${detail.id}`}>+ BUAT BOOKING</Link>
                            {detail.telepon && (
                                <a className="dash-btn ghost" href={waLink(detail.telepon)} target="_blank" rel="noreferrer">💬 Chat WhatsApp</a>
                            )}
                            <button type="button" className="dash-btn ghost" onClick={() => openEdit(detail)}>✏️ Edit</button>
                        </div>

                        {detail.bookings.some((b) => b.status === 'dijadwalkan') && (
                            <>
                                <h4 className="lp-sub">Booking mendatang</h4>
                                <ul className="plg-riwayat">
                                    {detail.bookings
                                        .filter((b) => b.status === 'dijadwalkan')
                                        .map((b) => (
                                            <li key={b.id}>
                                                <span><b>{formatTanggalPendek(b.tanggal)} · {b.jam}</b><small>{b.toko?.nama}</small></span>
                                                <span>{b.items.map((i) => `${i.nama}${i.terapis_nama ? ` (${i.terapis_nama})` : ''}`).join(', ')}</span>
                                                <em>{STATUS_BOOKING[b.status]}</em>
                                            </li>
                                        ))}
                                </ul>
                            </>
                        )}

                        <h4 className="lp-sub">Riwayat kunjungan</h4>
                        {detail.riwayat.length === 0 ? (
                            <p className="dash-empty">Belum ada transaksi.</p>
                        ) : (
                            <ul className="plg-riwayat">
                                {detail.riwayat.slice(0, 20).map((t) => (
                                    <li key={t.id}>
                                        <span><b>{formatTanggalPendek(t.tanggal)}</b><small>{t.toko?.kode} · {t.kode}</small></span>
                                        <span>{t.items.map((i) => `${i.nama}${i.terapis_nama ? ` (${i.terapis_nama})` : ''}`).join(', ')}</span>
                                        <em>{formatRupiah(t.total)}</em>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </div>
            )}

            {/* FORM */}
            {form && (
                <div className="admin-modal-overlay" onClick={(e) => e.target === e.currentTarget && !saving && setForm(null)}>
                    <div className="admin-modal pnl-modal">
                        <button type="button" className="modal-close" onClick={() => setForm(null)} aria-label="Tutup">×</button>
                        <h2>{editing ? 'EDIT PELANGGAN' : 'TAMBAH PELANGGAN'}</h2>

                        {formError && (
                            <div className="admin-error">
                                <span>!</span>
                                {formError}
                            </div>
                        )}

                        <form onSubmit={handleSubmit}>
                            <div className="pnl-grid-2">
                                <div className="form-group">
                                    <label htmlFor="pl-nama">NAMA</label>
                                    <input id="pl-nama" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} placeholder="Contoh: Bu Rina" required />
                                </div>
                                <div className="form-group">
                                    <label htmlFor="pl-wa">NO. WHATSAPP</label>
                                    <input id="pl-wa" type="tel" value={form.telepon} onChange={(e) => setForm({ ...form, telepon: e.target.value })} placeholder="08xxxxxxxxxx" />
                                </div>
                            </div>
                            <div className="pnl-grid-2">
                                <div className="form-group">
                                    <label htmlFor="pl-lahir">TANGGAL LAHIR (UNTUK UCAPAN)</label>
                                    <input id="pl-lahir" type="date" value={form.tanggal_lahir} onChange={(e) => setForm({ ...form, tanggal_lahir: e.target.value })} />
                                </div>
                                {admin && tokos.length > 1 ? (
                                    <div className="form-group">
                                        <label htmlFor="pl-salon">SALON LANGGANAN</label>
                                        <select id="pl-salon" value={form.toko_id} onChange={(e) => setForm({ ...form, toko_id: e.target.value })}>
                                            {tokos.map((t) => (
                                                <option key={t.id} value={t.id}>{t.nama}</option>
                                            ))}
                                        </select>
                                    </div>
                                ) : (
                                    <div />
                                )}
                            </div>
                            <div className="form-group">
                                <label htmlFor="pl-cat">CATATAN (ALERGI, PREFERENSI)</label>
                                <textarea id="pl-cat" rows="2" value={form.catatan} onChange={(e) => setForm({ ...form, catatan: e.target.value })} placeholder="Contoh: kulit kepala sensitif, suka terapis Rina" />
                            </div>
                            <button type="submit" className="btn-primary modal-submit" disabled={saving}>
                                {saving ? 'MENYIMPAN...' : 'SIMPAN PELANGGAN'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </main>
    );
}
