# Data & privasi: hapus akun, perbaikan data, salinan data (T-3187)

Keputusan pemilik: D107 (2026-12-07) dan kartu 2026-12-11. Dasar: UU PDP Pasal 30/32 (akses dan perbaikan, 3×24 jam),
Pasal 43 (penghapusan), Pasal 46 (pemberitahuan kebocoran, 3×24 jam), dan Ketentuan + Kebijakan Privasi yang sudah
disetujui pemilik.

## Untuk klien (portal → Saya → Data & privasi)

| Pilihan | Yang terjadi |
| --- | --- |
| Unduh salinan data | Langsung: satu berkas .xlsx berisi profil dan semua baris miliknya (`getMyDataCopy`). Tanpa kunci sesi dan ID berkas. |
| Minta perbaikan data | Klien menulis apa yang salah. Coach melihatnya di Dashboard dengan sisa jam (batas 72 jam) dan menandai Selesai. |
| Hapus akun | Klien mengetik HAPUS. Coach mengonfirmasi dalam 30 hari; klien bisa membatalkan selama belum dihapus. |

## Untuk coach (Dashboard → Permintaan data)

Kartu hanya muncul bila ada permintaan. **Hapus sekarang** menampilkan jumlah baris yang dihapus dan yang disimpan tanpa
nama, lalu meminta konfirmasi. Coach tidak bisa menolak permintaan hapus.

Pengingat otomatis (dari `runReminderTick`, 04:00 WIB): coach hari ke-7 dan ke-25, email ke pemilik sistem hari ke-28,
dan **hari ke-30 data dihapus otomatis** bila coach belum mengonfirmasi (pilihan pemilik 2026-12-11).

## Apa yang dihapus, apa yang disimpan (`HAPUS_PLAN` di `src/HapusAkun.gs`)

- **Dihapus:** baris MemberData, progres + foto progres, latihan, sesi latihan, makan, catatan coach, asesmen, tes,
  form kesehatan, program, PR, cuti, perpanjangan, catatan sesi, penilaian sesi dan paket (pemilik: hapus semuanya),
  perangkat push, jadwal yang akan datang, foto profil, bukti bayar.
- **Disimpan tanpa nama:** tagihan dan pembayaran (angka), log transaksi, sesi yang sudah lewat. Nama diganti
  "Klien dihapus", nomor dan catatan dikosongkan, ID klien diganti satu ID `HAPUS-…` yang tidak bisa ditelusuri.
- Baris permintaan di `DataRequests` hanya menyimpan ID hapus, jumlah baris dan ID berkas yang dibuang.

## Saklar

| Script Property | Bawaan | Arti |
| --- | --- | --- |
| `DATA_REQUESTS_ENABLED` | mati | Ubin Data & privasi dan semua fungsi di atas. Nyalakan saat Ketentuan + Privasi terbit. |
| `HAPUS_AKUN_LIVE` | mati | Penghapusan sungguhan. Sebelum menyala, konfirmasi coach (dan hari ke-30) hanya menandai `siap` dan pemilik diberi email. Pemilik menyetujui penghapusan pertama (D107), lalu saklar dinyalakan. |

## Cadangan hilang dalam 30 hari

| Tempat | Cara |
| --- | --- |
| Berkas di Supabase Storage | Dipindah ke sampah coach, sampah dihapus permanen setelah 30 hari (`purgeTrash`, tiap hari 03:00 WIB). |
| Backup mingguan XNK HQ | 4 salinan (± 28 hari); yang lebih tua dihapus permanen, tidak lewat sampah. |
| Salinan balik ke Apps Script lama (xnk) | Sheet ditulis ulang tiap malam; berkas yang dihapus ikut dibuang dari Drive lama. **Celah:** salinan malam (8 hari) masuk sampah Drive 30 hari, dan riwayat versi Google Sheets menyimpan isi lama. Hilang sepenuhnya setelah salinan balik dimatikan. |
| Backup harian Supabase | Diatur Supabase (paket Pro: 7 hari). |
| Uji pemulihan xnk-test (D108) | Ditimpa tiap bulan. |

## Kebocoran data (Pasal 46): langkah pemilik

1. Hentikan sumbernya (cabut kunci, matikan fungsi, ganti rahasia di Vault) dan catat waktu tahu.
2. Dalam **3×24 jam**: beri tahu klien yang terdampak (wa.me dari coach atau email) dan lembaga PDP: data apa, kapan,
   bagaimana, dan apa yang sudah dilakukan.
3. Simpan catatan kejadian (tanggal, data, jumlah klien, langkah) di folder pemilik.
