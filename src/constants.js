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

// Bawaan per kategori layanan: lama pengerjaan (menit) & kapan pelanggan diingatkan kembali (hari)
export const LAYANAN_BAWAAN = {
    'Potong & Styling': { durasi: 45, ingat: 35 },
    'Perawatan Rambut': { durasi: 60, ingat: 30 },
    'Warna Rambut': { durasi: 120, ingat: 60 },
    Wajah: { durasi: 60, ingat: 28 },
    'Tangan & Kaki': { durasi: 45, ingat: 21 },
    'Spa & Pijat': { durasi: 60, ingat: 21 },
};

// Jam operasional salon (dipakai di jadwal booking)
export const JAM_BUKA = 9;
export const JAM_TUTUP = 21;

// Template pesan WhatsApp. Kata dalam {kurung} diganti otomatis.
export const TEMPLATE_WA = {
    pengingat:
        'Halo Kak {nama} 👋\nSudah {hari} hari sejak {layanan} terakhir di {salon}. Yuk jadwalkan perawatan berikutnya supaya tetap fresh ✨\n\nBalas pesan ini untuk booking, nanti kami siapkan {terapis} untuk Kakak. Terima kasih 🙏',
    ultah:
        'Selamat ulang tahun Kak {nama} 🎉🎂\nSemoga sehat & bahagia selalu. Ada hadiah diskon 20% untuk perawatan apa saja di {salon} selama 7 hari ke depan.\n\nBalas pesan ini untuk booking ya 💐',
    booking:
        'Halo Kak {nama}, booking Kakak di {salon} sudah kami catat ✅\n\n📅 {tanggal}\n⏰ Jam {jam}\n💇 {layanan}\n👩‍🎨 Terapis: {terapis}\n\nMohon datang 10 menit lebih awal ya. Sampai jumpa! 🙏',
};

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
