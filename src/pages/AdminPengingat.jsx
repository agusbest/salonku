import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminNavbar from '../components/AdminNavbar';
import Loader from '../components/Loader';
import Pagination from '../components/Pagination';
import usePagination from '../hooks/usePagination';
import useCurrentUser from '../hooks/useCurrentUser';
import { batalTandaiPengingat, getPengingat, getTemplateWa, getTokos, logout, saveTemplateWa, tandaiPengingat } from '../services/api';
import { formatTanggalPendek, isiTemplate, waLink } from '../utils';

/*
 * Pengingat WhatsApp
 * - Jatuh tempo: pelanggan yang sudah waktunya kembali (dari "ingatkan setelah X hari" tiap layanan).
 * - Ulang tahun: ucapan + promo.
 * Tombol "Kirim WA" membuka WhatsApp dengan pesan siap kirim; kasir tinggal menekan kirim.
 * Pelanggan yang sudah punya booking tidak muncul di daftar jatuh tempo.
 */

const TABS = [
    ['jatuh_tempo', 'Waktunya kembali'],
    ['ulang_tahun', 'Ulang tahun'],
    ['riwayat', 'Sudah dikirim'],
];

const RENTANG = [
    [0, 'Hari ini'],
    [7, '7 hari ke depan'],
    [14, '14 hari ke depan'],
];

const VARIABEL = '{nama} {layanan} {hari} {salon} {terapis} {usia}';

const namaPanggil = (nama) => String(nama || '').replace(/^(Bu|Pak|Mbak|Mas|Kak)\s+/i, '').split(' ')[0];

export default function AdminPengingat() {
    const user = useCurrentUser();
    const admin = user?.role === 'admin';

    const [tab, setTab] = useState('jatuh_tempo');
    const [ahead, setAhead] = useState(7);
    const [tokoId, setTokoId] = useState('');
    const [tokos, setTokos] = useState([]);
    const [data, setData] = useState({ jatuh_tempo: [], ulang_tahun: [], riwayat: [] });
    const [template, setTemplate] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [tampilSudah, setTampilSudah] = useState(false);

    const [edit, setEdit] = useState(null);
    const [bawaan, setBawaan] = useState(null);
    const [saving, setSaving] = useState(false);

    const load = useCallback(async () => {
        try {
            setError('');
            const res = await getPengingat({ ahead, toko_id: tokoId });
            setData(res.data);
            setTemplate(res.template);
        } catch (err) {
            setError(err.message || 'Gagal memuat pengingat.');
        } finally {
            setLoading(false);
        }
    }, [ahead, tokoId]);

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
        setTimeout(() => setSuccess(''), 4000);
    };

    const pesan = useCallback(
        (item) => {
            if (!template) return '';
            const isi = {
                nama: namaPanggil(item.nama),
                layanan: (item.layanan || '').toLowerCase(),
                hari: item.hari_sejak ?? '',
                salon: item.toko?.nama || 'salon kami',
                terapis: item.terapis_nama ? `Kak ${item.terapis_nama}` : 'terapis favorit',
                usia: item.usia ?? '',
            };
            return isiTemplate(item.jenis === 'ultah' ? template.ultah : template.pengingat, isi);
        },
        [template],
    );

    const list = useMemo(() => {
        const all = data[tab] || [];
        if (tab === 'riwayat') return all;
        return tampilSudah ? all : all.filter((x) => !x.terkirim_at);
    }, [data, tab, tampilSudah]);

    const paging = usePagination(list, { perPage: 10, resetKey: `${tab}|${ahead}|${tokoId}|${tampilSudah}` });

    const kirim = async (item) => {
        // Buka WhatsApp dulu (harus langsung dari klik supaya tidak diblokir browser)
        window.open(waLink(item.telepon, pesan(item)), '_blank', 'noopener');
        try {
            const res = await tandaiPengingat(item);
            flash(`${res.message} Pastikan pesan di WhatsApp sudah Anda kirim.`);
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    const tandai = async (item) => {
        try {
            const res = await tandaiPengingat(item);
            flash(res.message);
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    const batal = async (kunci) => {
        try {
            const res = await batalTandaiPengingat(kunci);
            flash(res.message);
            await load();
        } catch (err) {
            setError(err.message);
        }
    };

    const bukaTemplate = async () => {
        const res = await getTemplateWa();
        setEdit({ ...res.data });
        setBawaan(res.bawaan);
    };

    const simpanTemplate = async (e) => {
        e.preventDefault();
        try {
            setSaving(true);
            const res = await saveTemplateWa(edit);
            setTemplate(res.data);
            setEdit(null);
            flash(res.message);
        } catch (err) {
            setError(err.message);
        } finally {
            setSaving(false);
        }
    };

    const handleLogout = async () => {
        try {
            await logout();
        } finally {
            window.location.href = '/login';
        }
    };

    const belum = (key) => (data[key] || []).filter((x) => !x.terkirim_at).length;

    return (
        <main className="admin-page trx-page pgw-page">
            <AdminNavbar onLogout={handleLogout} />

            <section className="admin-container">
                <div className="admin-heading">
                    <div>
                        <span>// PELANGGAN</span>
                        <h2>PENGINGAT WHATSAPP</h2>
                        <p>
                            Daftar pelanggan yang sudah waktunya perawatan lagi dan yang berulang tahun. Klik <b>Kirim WA</b>:
                            WhatsApp terbuka dengan pesan siap kirim, Anda tinggal tekan kirim. Pelanggan yang sudah booking tidak muncul di sini.
                        </p>
                    </div>
                    {admin && (
                        <button type="button" className="btn-primary" onClick={bukaTemplate}>
                            ✏️ ATUR PESAN
                        </button>
                    )}
                </div>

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
                    <div className="trx-periode pgw-tabs">
                        {TABS.map(([key, label]) => (
                            <button key={key} type="button" className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
                                {label.toUpperCase()}
                                {key !== 'riwayat' && belum(key) > 0 && <i className="pgw-badge">{belum(key)}</i>}
                            </button>
                        ))}
                    </div>
                    {tab !== 'riwayat' && (
                        <div className="admin-filter">
                            <select value={ahead} onChange={(e) => setAhead(Number(e.target.value))} aria-label="Rentang">
                                {RENTANG.map(([v, l]) => (
                                    <option key={v} value={v}>{`JATUH TEMPO S/D ${l.toUpperCase()}`}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {admin && tokos.length > 1 && (
                        <div className="admin-filter trx-toko-filter">
                            <select value={tokoId} onChange={(e) => setTokoId(e.target.value)} aria-label="Pilih salon">
                                <option value="">SEMUA SALON</option>
                                {tokos.map((t) => (
                                    <option key={t.id} value={t.id}>{t.nama.toUpperCase()}</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {tab !== 'riwayat' && (
                        <label className="trx-check pgw-check">
                            <input type="checkbox" checked={tampilSudah} onChange={(e) => setTampilSudah(e.target.checked)} />
                            <span>Tampilkan yang sudah dikirim</span>
                        </label>
                    )}
                </div>

                {loading ? (
                    <Loader text="Memuat pengingat..." variant="dual" />
                ) : list.length === 0 ? (
                    <div className="admin-state admin-empty">
                        <strong>{tab === 'riwayat' ? 'BELUM ADA PESAN TERKIRIM' : 'SEMUA SUDAH DIINGATKAN 🎉'}</strong>
                        <span>
                            {tab === 'riwayat'
                                ? 'Pengingat yang Anda kirim 30 hari terakhir akan muncul di sini.'
                                : 'Tidak ada pelanggan yang perlu diingatkan di rentang ini. Coba pilih rentang yang lebih panjang.'}
                        </span>
                    </div>
                ) : tab === 'riwayat' ? (
                    <>
                        <div className="trx-table-wrap">
                            <table className="trx-table">
                                <thead>
                                    <tr>
                                        <th>DIKIRIM</th>
                                        <th>PELANGGAN</th>
                                        <th>JENIS</th>
                                        <th>OLEH</th>
                                        <th className="act">AKSI</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {paging.rows.map((r) => (
                                        <tr key={r.id}>
                                            <td data-label="Dikirim">{new Date(r.dikirim_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}</td>
                                            <td data-label="Pelanggan"><b>{r.nama}</b></td>
                                            <td data-label="Jenis">{r.jenis === 'ultah' ? '🎂 Ucapan ulang tahun' : `🔔 Pengingat ${r.layanan}`}</td>
                                            <td data-label="Oleh">{r.user?.name || '-'}</td>
                                            <td className="act">
                                                <button type="button" className="pgw-link" onClick={() => batal(r.kunci)}>Batalkan tanda</button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <Pagination {...paging.props} label="pesan" />
                    </>
                ) : (
                    <>
                        <div className="pgw-list">
                            {paging.rows.map((item) => (
                                <article className={`pgw-card ${item.terkirim_at ? 'sent' : ''}`} key={item.kunci}>
                                    <div className="pgw-info">
                                        <div className="pgw-top">
                                            <strong>{item.nama}</strong>
                                            {item.jenis === 'ultah' ? (
                                                <span className="trx-status dp">
                                                    🎂 {item.dalam_hari === 0 ? 'Hari ini' : `${item.dalam_hari} hari lagi`} · {formatTanggalPendek(item.tanggal_ultah)}
                                                </span>
                                            ) : (
                                                <span className={`trx-status ${item.telat > 0 ? 'belum' : 'dp'}`}>
                                                    {item.telat > 0 ? `Lewat ${item.telat} hari` : item.telat === 0 ? 'Jatuh tempo hari ini' : `${-item.telat} hari lagi`}
                                                </span>
                                            )}
                                            {item.toko && <span className="trx-toko-tag">{item.toko.kode}</span>}
                                        </div>
                                        <p className="pgw-meta">
                                            {item.jenis === 'ultah'
                                                ? `Ulang tahun ke-${item.usia}${item.terapis_nama ? ` · Terapis favorit: ${item.terapis_nama}` : ''}`
                                                : `${item.layanan} terakhir ${formatTanggalPendek(item.terakhir)} (${item.hari_sejak} hari lalu) · ingatkan tiap ${item.ingat} hari${item.terapis_nama ? ` · oleh ${item.terapis_nama}` : ''}`}
                                        </p>
                                        {item.catatan && <p className="pgw-meta">📝 {item.catatan}</p>}
                                        <pre className="pgw-msg">{pesan(item)}</pre>
                                    </div>
                                    <div className="pgw-actions">
                                        {item.terkirim_at ? (
                                            <>
                                                <span className="pgw-sent">✓ Terkirim {new Date(item.terkirim_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</span>
                                                <button type="button" className="pgw-link" onClick={() => batal(item.kunci)}>Batalkan tanda</button>
                                            </>
                                        ) : item.telepon ? (
                                            <>
                                                <button type="button" className="pgw-wa" onClick={() => kirim(item)}>
                                                    💬 Kirim WA
                                                </button>
                                                <button type="button" className="pgw-link" onClick={() => tandai(item)}>Tandai sudah dikirim</button>
                                            </>
                                        ) : (
                                            <span className="pgw-meta">Belum ada no. WA</span>
                                        )}
                                        <Link className="pgw-link" to={`/admin/booking?pelanggan=${item.pelanggan_id}`}>+ Buat booking</Link>
                                    </div>
                                </article>
                            ))}
                        </div>
                        <Pagination {...paging.props} label="pelanggan" />
                    </>
                )}
            </section>

            {edit && (
                <div className="admin-modal-overlay" onClick={(e) => e.target === e.currentTarget && !saving && setEdit(null)}>
                    <div className="admin-modal pnl-modal">
                        <button type="button" className="modal-close" onClick={() => setEdit(null)} aria-label="Tutup">×</button>
                        <h2>ATUR PESAN WHATSAPP</h2>
                        <p className="modal-note">
                            Kata dalam kurung kurawal diganti otomatis: <code>{VARIABEL}</code>. Untuk konfirmasi booking juga ada{' '}
                            <code>{'{tanggal} {jam}'}</code>.
                        </p>
                        <form onSubmit={simpanTemplate}>
                            {[
                                ['pengingat', 'PENGINGAT KEMBALI PERAWATAN'],
                                ['ultah', 'UCAPAN ULANG TAHUN'],
                                ['booking', 'KONFIRMASI BOOKING'],
                            ].map(([key, label]) => (
                                <div className="form-group" key={key}>
                                    <label htmlFor={`tpl-${key}`}>
                                        {label}
                                        <button type="button" className="pgw-link pgw-reset" onClick={() => setEdit({ ...edit, [key]: bawaan[key] })}>
                                            pakai bawaan
                                        </button>
                                    </label>
                                    <textarea id={`tpl-${key}`} rows="5" value={edit[key]} onChange={(e) => setEdit({ ...edit, [key]: e.target.value })} />
                                </div>
                            ))}
                            <button type="submit" className="btn-primary modal-submit" disabled={saving}>
                                {saving ? 'MENYIMPAN...' : 'SIMPAN PESAN'}
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </main>
    );
}
