/* Pengaturan umum Salonku. Ubah di sini supaya semua halaman ikut berubah. */

export const APP_NAME = 'Salonku';
export const APP_TAGLINE = 'Kasir salon, komisi terapis & laporan jadi gampang';

// Kategori layanan & produk (bebas diubah sesuai salon Anda)
export const KATEGORI = [
    'Potong & Styling',
    'Perawatan Rambut',
    'Warna Rambut',
    'Wajah',
    'Tangan & Kaki',
    'Spa & Pijat',
    'Produk',
    'Lainnya',
];

// Kategori layanan: tidak dihitung stoknya dan wajib dipilih terapisnya saat kasir
export const KATEGORI_TANPA_STOK = ['Potong & Styling', 'Perawatan Rambut', 'Warna Rambut', 'Wajah', 'Tangan & Kaki', 'Spa & Pijat'];

// Satuan (disimpan di kolom "kondisi" pada data lama)
export const SATUAN = ['Kali', 'Pcs', 'Botol', 'Tube', 'Pack', 'Set'];

export const METODE_BAYAR = ['Tunai', 'Transfer', 'QRIS', 'E-Wallet', 'Hutang/Tempo'];

// Kategori biaya operasional
export const KATEGORI_BIAYA = [
    'Gaji Karyawan',
    'Sewa Tempat',
    'Listrik & Air',
    'Internet & Pulsa',
    'Bahan Habis Pakai',
    'Laundry & Kebersihan',
    'Transportasi & Ongkir',
    'Promosi & Iklan',
    'Perawatan & Perbaikan',
    'Pajak & Retribusi',
    'Lain-lain',
];

export const WHATSAPP_NUMBER = '6281234567890';

export const buildWaLink = (message) =>
    `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
