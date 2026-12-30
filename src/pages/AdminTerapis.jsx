import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminNavbar from '../components/AdminNavbar';
import IconButton from '../components/IconButton';
import Loader from '../components/Loader';
import KuotaDemo from '../components/KuotaDemo';
import { getKuota } from '../services/demo';
import { createTerapis, deleteTerapis, getKomisiTerapis, getTerapis, getTokos, logout, updateTerapis } from '../services/api';
import { exportExcel, formatAngka, formatRupiah, todayJakarta } from '../utils';

/*
 * Terapis & komisi (khusus admin)
 * - Daftar terapis per salon dengan persen komisi layanan & produk.
 * - Rekap komisi per periode: jumlah layanan, pelanggan, omzet dan komisi.
 *   Komisi dihitung otomatis dari transaksi kasir (tidak perlu dicatat lagi di Biaya).
 */

const emptyForm = (tokoId = '') => ({
    nama: '',
    keahlian: '',
    telepon: '',
    toko_id: tokoId,
    komisi_layanan: 35,
    komisi_produk: 10,
    is_active: true,
});

function rentang(key) {
    const today = todayJakarta();
    const [y, m] = today.split('-').map(Number);
    if (key === 'bulanlalu') {
        return [
            new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 10),
            new Date(Date.UTC(y, m - 1, 0)).toISOString().slice(0, 10),
        ];
    }
    if (key === 'hari') return [today, today];
    return [`${today.slice(0, 8)}01`, today];
}

const PERIODE = [
    ['hari', 'HARI INI'],
    ['bulan', 'BULAN INI'],
    ['bulanlalu', 'BULAN LALU'],
];

export default function AdminTerapis() {
    const [list, setList] = useState([]);
    const [rekap, setRekap] = useState([]);
    const [tokos, setTokos] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');

    const [periode, setPeriode] = useState('bulan');
    const [[dari, sampai], setRange] = useState(() => rentang('bulan'));
    const [tokoId, setTokoId] = useState('');

    const [form, setForm] = useState(null);
    const [editing, setEditing] = useState(null);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const [exporting, setExporting] = useState(false);

    const load = useCallback(async () => {
        try {
            setError('');
            const [t, k] = await Promise.all([getTerapis({ toko_id: tokoId }), getKomisiTerapis(dari, sampai, tokoId)]);
            setList(t.data || []);
            setRekap(k.data || []);
        } catch (err) {
            setError(err.message || 'Gagal memuat terapis.');
        } finally {
            setLoading(false);
        }
    }, [dari, sampai, tokoId]);

    useEffect(() => {
        load();
    }, [load]);

    useEffect(() => {
        getTokos()
            .then((res) => setTokos((res.data || []).filter((t) => t.is_active)))
            .catch(() => setTokos([]));
    }, []);

    const flash = (msg) => {
        setSuccess(msg);
        setTimeout(() => setSuccess(''), 4500);
    };

    // Gabungkan data terapis dengan rekap komisi periode ini
    const rows = useMemo(() => {
        const byId = Object.fromEntries(rekap.map((r) => [r.terapis_id, r]));
        return list
            .map((t) => ({ ...t, ...(byId[t.id] || { layanan: 0, produk: 0, pelanggan: 0, omzet: 0, komisi: 0 }), id: t.id, nama: t.nama, is_active: t.is_active }))
            .sort((a, b) => Number(b.is_active) - Number(a.is_active) || b.omzet - a.omzet);
    }, [list, rekap]);

    const total = useMemo(
        () => ({
            komisi: rows.reduce((s, r) => s + r.komisi, 0),
            omzet: rows.reduce((s, r) => s + r.omzet, 0),
            layanan: rows.reduce((s, r) => s + r.layanan, 0),
            aktif: rows.filter((r) => r.is_active).length,
        }),
        [rows],
    );
    const maxOmzet = Math.max(1, ...rows.map((r) => r.omzet));
    const terbaik = rows.find((r) => r.omzet > 0);

    const pilihPeriode = (key) => {
        setPeriode(key);
        setRange(rentang(key));
    };

    const openCreate = () => {
        setEditing(null);
        setForm(emptyForm(tokoId || String(tokos[0]?.id || '')));
        setFormError('');
    };

    const openEdit = (t) => {
        setEditing(t);
        setForm({
            nama: t.nama || '',
            keahlian: t.keahlian || '',
            telepon: t.telepon || '',
            toko_id: String(t.toko_id || ''),
            komisi_layanan: t.komisi_layanan ?? 0,
            komisi_produk: t.komisi_produk ?? 0,
            is_active: t.is_active,
        });
        setFormError('');
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            setSaving(true);
            setFormError('');
            const payload = { ...form, komisi_layanan: Number(form.komisi_layanan || 0), komisi_produk: Number(form.komisi_produk || 0) };
            const res = editing ? await updateTerapis(editing.id, payload) : await createTerapis(payload);
            setForm(null);
            flash(res.message);
            await load();
        } catch (err) {
            setFormError(err.message || 'Gagal menyimpan terapis.');
        } finally {
            setSaving(false);
        }
    };

    const handleDelete = async (t) => {
        if (!window.confirm(`Hapus terapis "${t.nama}"? Kalau sudah punya riwayat layanan, terapis hanya dinonaktifkan.`)) return;
        try {
            const res = await deleteTerapis(t.id);
            flash(res.message);
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    const exportXlsx = async () => {
        const data = rows.map((r) => ({
            nama: r.nama,
            keahlian: r.keahlian || '',
            salon: r.toko?.nama || '-',
            persen_layanan: `${r.komisi_layanan ?? 0}%`,
            persen_produk: `${r.komisi_produk ?? 0}%`,
            layanan: r.layanan,
            produk: r.produk,
            pelanggan: r.pelanggan,
            omzet: r.omzet,
            komisi: r.komisi,
            telepon: r.telepon || '',
        }));
        try {
            setExporting(true);
            await exportExcel(`komisi-terapis-${dari}-sd-${sampai}`, [
                {
                    name: 'Komisi Terapis',
                    title: `Komisi terapis ${dari} s/d ${sampai}`,
                    columns: [
                        { header: 'Terapis', key: 'nama', width: 16 },
                        { header: 'Keahlian', key: 'keahlian', width: 24 },
                        { header: 'Salon', key: 'salon', width: 22 },
                        { header: '% Layanan', key: 'persen_layanan', width: 10 },
                        { header: '% Produk', key: 'persen_produk', width: 10 },
                        { header: 'Layanan', key: 'layanan', width: 9, type: 'number' },
                        { header: 'Produk', key: 'produk', width: 9, type: 'number' },
                        { header: 'Pelanggan', key: 'pelanggan', width: 10, type: 'number' },
                        { header: 'Omzet', key: 'omzet', width: 15, type: 'rupiah' },
                        { header: 'Komisi', key: 'komisi', width: 15, type: 'rupiah' },
                        { header: 'No. WA', key: 'telepon', width: 15 },
                    ],
                    rows: data,
                    totals: {
                        nama: 'TOTAL',
                        layanan: total.layanan,
                        produk: data.reduce((s, r) => s + r.produk, 0),
                        pelanggan: data.reduce((s, r) => s + r.pelanggan, 0),
                        omzet: total.omzet,
                        komisi: total.komisi,
                    },
                },
            ]);
        } catch (err) {
            console.error(err);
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

    const kuota = getKuota('terapis');

    return (
        <main className="admin-page trx-page trp-page">
            <AdminNavbar onLogout={handleLogout} />

            <section className="admin-container">
                <div className="admin-heading">
                    <div>
                        <span>// TIM SALON</span>
                        <h2>TERAPIS & KOMISI</h2>
                        <p>
                            Daftar terapis dan persen komisinya. Kasir tinggal memilih nama terapis di setiap layanan,
                            komisinya dihitung otomatis dan sudah ikut mengurangi laba di Laporan Keuangan.
                        </p>
                    </div>

                    <button type="button" className="btn-primary" onClick={openCreate} disabled={kuota.penuh}>
                        + TAMBAH TERAPIS
                    </button>
                </div>

                <KuotaDemo nama="terapis" kuota={kuota} />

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

                <div className="trx-toolbar">
                    <div className="trx-periode">
                        {PERIODE.map(([key, label]) => (
                            <button key={key} type="button" className={periode === key ? 'active' : ''} onClick={() => pilihPeriode(key)}>
                                {label}
                            </button>
                        ))}
                    </div>
                    <label className="trx-date">
                        <span>DARI</span>
                        <input
                            type="date"
                            value={dari}
                            max={sampai}
                            onChange={(e) => {
                                setPeriode('');
                                setRange([e.target.value, sampai]);
                            }}
                        />
                    </label>
                    <label className="trx-date">
                        <span>SAMPAI</span>
                        <input
                            type="date"
                            value={sampai}
                            min={dari}
                            onChange={(e) => {
                                setPeriode('');
                                setRange([dari, e.target.value]);
                            }}
                        />
                    </label>
                    {tokos.length > 1 && (
                        <div className="admin-filter trx-toko-filter">
                            <select value={tokoId} onChange={(e) => setTokoId(e.target.value)} aria-label="Pilih salon">
                                <option value="">SEMUA SALON</option>
                                {tokos.map((t) => (
                                    <option key={t.id} value={t.id}>{t.nama.toUpperCase()}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    <button type="button" className="trx-export" onClick={exportXlsx} disabled={!rows.length || exporting}>
                        {exporting ? 'MENYIAPKAN...' : 'EKSPOR EXCEL'}
                    </button>
                </div>

                <div className="dash-stats">
                    <div className="dash-stat jual">
                        <span>Total komisi periode ini</span>
                        <strong>{formatRupiah(total.komisi)}</strong>
                        <small>Dari omzet {formatRupiah(total.omzet)}</small>
                    </div>
                    <div className="dash-stat">
                        <span>Layanan dikerjakan</span>
                        <strong>{formatAngka(total.layanan)}</strong>
                        <small>{total.aktif} terapis aktif</small>
                    </div>
                    <div className="dash-stat laba">
                        <span>Terapis terlaris</span>
                        <strong>{terbaik ? terbaik.nama : '-'}</strong>
                        <small>{terbaik ? `${formatRupiah(terbaik.omzet)} · ${terbaik.pelanggan} pelanggan` : 'Belum ada layanan'}</small>
                    </div>
                </div>

                {loading ? (
                    <Loader text="Memuat terapis..." variant="dual" />
                ) : rows.length === 0 ? (
                    <div className="admin-state admin-empty">
                        <strong>BELUM ADA TERAPIS</strong>
                        <span>Klik + TAMBAH TERAPIS, lalu pilih namanya di setiap layanan saat transaksi kasir.</span>
                    </div>
                ) : (
                    <div className="trx-table-wrap">
                        <table className="trx-table trp-table">
                            <thead>
                                <tr>
                                    <th>TERAPIS</th>
                                    <th>SALON</th>
                                    <th className="num">KOMISI</th>
                                    <th className="num">LAYANAN</th>
                                    <th className="num">PELANGGAN</th>
                                    <th>OMZET</th>
                                    <th className="num">KOMISI DIDAPAT</th>
                                    <th className="act">AKSI</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((r) => (
                                    <tr key={r.id} className={r.is_active ? '' : 'trp-off'}>
                                        <td data-label="Terapis">
                                            <div className="trp-who">
                                                <span className="trp-avatar" aria-hidden="true">{r.nama.slice(0, 1).toUpperCase()}</span>
                                                <span>
                                                    <strong>{r.nama}</strong>
                                                    <small>
                                                        {[r.keahlian, r.telepon].filter(Boolean).join(' · ') || '-'}
                                                        {!r.is_active && ' · nonaktif'}
                                                    </small>
                                                </span>
                                            </div>
                                        </td>
                                        <td data-label="Salon">
                                            <span className="trx-toko-tag">{r.toko?.kode || '-'}</span>
                                        </td>
                                        <td data-label="Komisi" className="num trp-persen">
                                            <span>{r.komisi_layanan ?? 0}% <small>layanan</small></span>
                                            <span>{r.komisi_produk ?? 0}% <small>produk</small></span>
                                        </td>
                                        <td data-label="Layanan" className="num">
                                            {formatAngka(r.layanan)}
                                            {r.produk > 0 && <small className="trp-sub">+{r.produk} produk</small>}
                                        </td>
                                        <td data-label="Pelanggan" className="num">{formatAngka(r.pelanggan)}</td>
                                        <td data-label="Omzet" className="trp-omzet">
                                            <span className="lp-bars-track">
                                                <i style={{ width: `${(r.omzet / maxOmzet) * 100}%` }} />
                                            </span>
                                            <b>{formatRupiah(r.omzet)}</b>
                                        </td>
                                        <td data-label="Komisi didapat" className="num">
                                            <strong className="trp-komisi">{formatRupiah(r.komisi)}</strong>
                                        </td>
                                        <td className="act">
                                            <div className="trx-actions">
                                                <IconButton icon="edit" label="Edit" onClick={() => openEdit(r)} />
                                                <IconButton icon="hapus" label="Hapus" variant="danger" onClick={() => handleDelete(r)} />
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr>
                                    <td colSpan={3}>{rows.length} terapis</td>
                                    <td className="num">{formatAngka(total.layanan)}</td>
                                    <td />
                                    <td><b>{formatRupiah(total.omzet)}</b></td>
                                    <td className="num"><strong>{formatRupiah(total.komisi)}</strong></td>
                                    <td />
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}

                <p className="trp-note">
                    Komisi = harga layanan/produk (setelah diskon) × persen komisi terapis saat transaksi dicatat.
                    Mengubah persen komisi hanya berlaku untuk transaksi berikutnya.
                </p>
            </section>

            {form && (
                <div className="admin-modal-overlay" onClick={(e) => e.target === e.currentTarget && !saving && setForm(null)}>
                    <div className="admin-modal pnl-modal">
                        <button type="button" className="modal-close" onClick={() => setForm(null)} aria-label="Tutup">×</button>
                        <h2>{editing ? 'EDIT TERAPIS' : 'TAMBAH TERAPIS'}</h2>

                        {formError && (
                            <div className="admin-error">
                                <span>!</span>
                                {formError}
                            </div>
                        )}

                        <form onSubmit={handleSubmit}>
                            <div className="pnl-grid-2">
                                <div className="form-group">
                                    <label htmlFor="tp-nama">NAMA TERAPIS</label>
                                    <input id="tp-nama" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} placeholder="Contoh: Rina" required />
                                </div>
                                <div className="form-group">
                                    <label htmlFor="tp-salon">SALON</label>
                                    <select id="tp-salon" value={form.toko_id} onChange={(e) => setForm({ ...form, toko_id: e.target.value })} required>
                                        <option value="">Pilih salon</option>
                                        {tokos.map((t) => (
                                            <option key={t.id} value={t.id}>{t.nama}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="pnl-grid-2">
                                <div className="form-group">
                                    <label htmlFor="tp-ahli">KEAHLIAN</label>
                                    <input id="tp-ahli" value={form.keahlian} onChange={(e) => setForm({ ...form, keahlian: e.target.value })} placeholder="Hair stylist, facial, nail art" />
                                </div>
                                <div className="form-group">
                                    <label htmlFor="tp-telp">NO. WA</label>
                                    <input id="tp-telp" type="tel" value={form.telepon} onChange={(e) => setForm({ ...form, telepon: e.target.value })} placeholder="08xxxxxxxxxx" />
                                </div>
                            </div>

                            <div className="pnl-grid-2">
                                <div className="form-group">
                                    <label htmlFor="tp-kl">KOMISI LAYANAN (%)</label>
                                    <input id="tp-kl" type="number" min="0" max="100" step="0.5" value={form.komisi_layanan} onChange={(e) => setForm({ ...form, komisi_layanan: e.target.value })} required />
                                </div>
                                <div className="form-group">
                                    <label htmlFor="tp-kp">KOMISI JUAL PRODUK (%)</label>
                                    <input id="tp-kp" type="number" min="0" max="100" step="0.5" value={form.komisi_produk} onChange={(e) => setForm({ ...form, komisi_produk: e.target.value })} required />
                                </div>
                            </div>

                            <label className="trx-check">
                                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
                                <span>Terapis aktif (muncul di pilihan kasir)</span>
                            </label>

                            <small className="modal-note">
                                Contoh: komisi layanan 35% → creambath Rp 75.000 memberi komisi Rp 26.250 untuk terapis ini.
                            </small>

                            <button type="submit" className="btn-primary modal-submit" disabled={saving}>
                                {saving ? 'MENYIMPAN...' : 'SIMPAN TERAPIS'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </main>
    );
}
