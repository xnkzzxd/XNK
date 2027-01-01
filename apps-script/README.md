# Apps Script (kode aplikasi di balik xnk.my.id)

Kode sumber aplikasi Google Apps Script milik XNK, disimpan di GitHub supaya
setiap perubahan tercatat dan **otomatis di-deploy**.

| Folder | Aplikasi |
| --- | --- |
| `apps-script/pt-scheduler/` | XNK Personal Trainer Scheduler (panel PT, landing, portal klien) |

Ketiga situs ini membungkus **deployment yang sama** (`AKfycbyVOm1…BgJ`), jadi satu kali
deploy memperbarui semuanya:

| Situs | Repo | Halaman Apps Script |
| --- | --- | --- |
| https://xnk.my.id | xnkzzxd/XNK | `/exec` → Index (panel PT, login PIN) |
| https://xnkbooking.my.id | xnkzzxd/BookingPT | `/exec?view=Landing` (marketing + daftar) |
| https://book.xnkbooking.my.id | xnkzzxd/BookingPT-Client | `/exec?view=public` (portal klien, login nomor WA) |

## Cara kerja

```
PR di GitHub ──► cek otomatis (sintaks + tes) ──► merge ke main
                                                     │
                                                     ▼
                         GitHub Actions: clasp push ──► clasp deploy
                                                     │
                                                     ▼
                  Apps Script: versi baru di deployment yang SAMA (link /exec tidak berubah)
```

- `apps-script/pt-scheduler/src/` = isi proyek Apps Script, 1:1 dengan file di editor:
  - `Kode.gs` — server (data, login, keamanan, PR klien).
  - `Reminder.gs` — pengingat Telegram terjadwal (`runReminderTick`).
  - `Push.gs` — notifikasi Web Push (Fase Z): merencanakan pesan; GitHub Actions yang mengirim.
  - `Pindah.gs` — pindah ke mesin baru (Fase V): `moveExport` (mesin baru menyalin spreadsheet ini, dijaga
    `MOVE_SECRET` dari `setupMoveSecret`), `setMovePause` (pemberitahuan malam pindah di panel dan portal sejak 2 hari sebelumnya, dan `freeze` = baca saja selama salinan terakhir; diatur skrip malam pindah), `moveFiles` (foto progres, bukti bayar, foto coach dan klien yang dirujuk data ikut disalin ke Supabase Storage dengan ID yang sama; Drive tidak diubah) dan salinan balik tiap malam `runPushBack` (mati sampai pemilik
    menjalankan `setupPushBack(url)` di malam pindah; hanya menarik coach yang sudah pindah). Setelah salinan balik
    lengkap, spreadsheet disalin ke Drive `XNK Backup/<coach>/Malam` (8 terakhir disimpan); gagal atau belum lengkap
    sampai 06:00 WIB = email ke pemilik. Memulihkan: `setupMoveSource(id salinan)` (lihat docs/platform/Restore.md).
  - `ReminderVariasi.gs`, `ReminderTeks.gs` — variasi pesan harian ke klien (sheet `PesanVariasi`).
  - `Index.html` + `Theme.html` + `App.html` — panel PT & portal klien (desain hitam-putih,
    terang/gelap otomatis, tata letak HP & desktop berbeda).
  - `Landing.html` + `LandingStyle.html` + `LandingScript.html` — halaman xnkbooking.my.id
    (terang galeri, hero foto coach dengan cahaya WebGL, animasi GSAP; HP & desktop berbeda).
    Foto hero ada di repo BookingPT (`img/`), dibuat dengan `tools/make-landing-images.py`.
  - `Scripts.html` — helper kecil yang dipakai bersama Index & Landing.
- `apps-script/pt-scheduler/.clasp.json` = ID proyek Apps Script (bukan rahasia).
- `apps-script/pt-scheduler/tests/` = tes otomatis (tidak ikut di-push ke Apps Script).
- `.github/workflows/pt-scheduler.yml` = alur cek + deploy.

## ⚠️ Aturan penting

**Setelah deploy otomatis aktif, ubah kode HANYA lewat repo ini.**
Setiap deploy menimpa seluruh kode di editor Apps Script dengan isi `apps-script/pt-scheduler/src/`.
Perubahan yang diketik langsung di editor online akan hilang pada deploy berikutnya.

Setiap deploy selalu mengirim isi **`main` terbaru**, bukan commit yang memicu run itu.
Jadi kalau beberapa PR di-merge berdekatan, run yang lebih lambat tidak bisa lagi
mengembalikan kode lama; versi terakhir di Apps Script selalu berisi semua PR yang
sudah masuk `main`. Tutup atau muat ulang tab editor Apps Script yang lama sebelum
menyimpan apa pun di sana, karena tab lama masih memegang kode versi lama.

Rahasia (token bot, PIN, password) **tidak boleh** ditulis di kode. Simpan di
Apps Script → ⚙️ Project Settings → **Script Properties**.

**Repo ini publik.** Siapa pun bisa membaca kodenya, dan itu aman selama tidak ada
rahasia di kode: semua akses data dicek di server (login PIN admin / nomor WA klien).
Secret GitHub (`CLASPRC_JSON`) tidak terlihat publik dan tidak dipakai untuk PR dari fork;
deploy hanya jalan saat ada push ke `main`, yang hanya bisa dilakukan pemilik repo.

## Setup sekali (dilakukan pemilik akun Google)

### 1. Script Properties (di editor Apps Script, sebelum deploy pertama)

Buka proyek *XNK Personal Trainer Scheduler* → ⚙️ **Project Settings** →
**Script Properties** → *Add script property*:

| Property | Isi |
| --- | --- |
| `ADMIN_PIN` | **Wajib.** PIN login panel PT, minimal 6 karakter. Tanpa ini tidak ada yang bisa masuk panel. Mengganti PIN = semua perangkat PT otomatis logout. |
| `TELEGRAM_BOT_TOKEN` | Token bot Telegram (salin dari `kirimNotifTelegram` versi lama di editor, sebelum ditimpa) |
| `TELEGRAM_CHAT_IDS` | Chat ID admin, dipisah koma, mis. `12345678,87654321` |

Pengaturan lain **tidak perlu** diisi manual: panel PT → **Pengaturan** (halaman sendiri, dibagi
per bagian, tiap bagian punya tombol Simpan sendiri) bisa mengubah:

- **Pengingat Klien**: saklar utama, tiap jenis (Booking Minggu, PR, Makan pagi/sore) dengan jam
  dan tombol tes, kalimat tidur, dan riwayat
  pengingat (nama klien, bukan nomor).
- **Variasi pesan harian**: Hidup sehat, Makan pagi/sore, Sesi besok, PR dan Booking Minggu
  memakai banyak teks berbeda yang berganti tiap hari, dan tiap klien dapat teks yang berbeda.
  Teksnya ada di sheet **PesanVariasi** (dibuat otomatis saat pengingat pertama jalan): kolom
  `Jenis`, `Hari`, `Teks`, `Aktif` (`tidak` = tidak dipakai), `Tag`, `Sumber`. Boleh diubah atau
  ditambah; baris yang salah dilewati. Kalau coach menyimpan pesan sendiri di Pengaturan, pesan itu
  yang dikirim setiap hari (juga ke klien berbahasa Inggris); hanya ajakan paket habis yang tetap
  bawaan. **Kembalikan pesan bawaan** menyalakan variasi lagi.
  - **Hari**: `senin`, `jumat`, `sabtu`, `minggu` (teks khusus hari itu), `weekday` (Selasa–Kamis,
    dan Senin/Jumat bila tidak ada teks khususnya), `weekend` (tanggal merah / cuti bersama, dan
    Sabtu/Minggu bila tidak ada teks khususnya), `semua`, atau nama hari libur.
  - **Kunci khusus**: `sesi-besok-banyak` / `pr-banyak` (2+ sesi atau PR), `booking-habis` (paket
    habis → ajakan perpanjang), `ramadan-…`, `libur`, `personal-kangen` / `personal-sisa` /
    `personal-streak` (satu baris tambahan bila klien lama tidak latihan, sisa sesi ≤ 2, atau
    streak ≥ 3 minggu).
  - **Makan mengikuti klien** (2026-11): `makan-pagi-latihan` / `makan-sore-latihan` (ada sesi hari
    itu; `{jam}` = jam sesi), `makan-pagi-pulih` (sesi selesai kemarin), `makan-pagi-baru` /
    `makan-sore-baru` (14 hari pertama klien, baris ke-1 = hari ke-1 dan seterusnya), `makan-cek`
    (Rabu sore: hanya menanyakan kabar, tanpa saran), `personal-catat` (terima kasih bila kemarin
    mencatat makan) dan `personal-catat-yuk` (ajakan halus, hanya Senin dan Kamis).
  - **Tag** (dipisah koma) menyaring teks per klien dari data Gizi: `turun` / `naik` / `jaga` /
    `recomp` = hanya untuk klien dengan tujuan itu; `telur`, `seafood`, `kacang`, `susu` = tidak
    dikirim ke klien yang berpantang; `mahal` = tidak untuk anggaran hemat; `porsi` = tidak untuk
    klien bertanda hamil / gangguan-makan. Kosong = untuk semua. Data gizinya hanya dipakai untuk
    memilih teks; tujuan, angka dan nama makanan klien tidak pernah ikut terkirim.
  - **Sumber**: nomor di `docs/reminder/Sumber.md` untuk tips yang berdasar pedoman atau jurnal.
  - **Irama makan**: klien baru (14 hari sejak tanggal gabung) dapat makan pagi **dan** sore; klien
    lama **satu** pesan makan sehari (pagi dan sore bergantian), dan tiap Rabu sapaan sore.
  - **Nada**: coach menyebut diri "saya", bahasa Indonesia, mengajak (bukan menyuruh), 3–4 baris
    pendek, paling banyak satu emoji. Saat versi ini pertama jalan, baris bawaan lama di sheet
    diganti otomatis **sekali**; baris yang pernah Anda ubah atau tambah tidak disentuh.
- Semua pesan menyapa klien **"Kak <nama depan>"**.
- Hidup sehat, makan dan Booking Minggu dikirim ke **semua klien** bernomor, termasuk yang paketnya
  habis. Makan pagi/sore **aktif bawaan** dan tetap jalan walau MealTips kosong (tip ditambahkan
  bila ada). Selama Ramadan (tabel 2026–2030, bisa beda sehari dari sidang isbat) makan pagi jadi
  pengingat sahur jam 03:00 dan makan sore jadi berbuka jam 17:00, kecuali jamnya sudah diatur.
  Saklar utama pengingat tetap harus menyala.
- **Pesan ke klien**: tiap jenis pengingat punya isi pesan yang bisa diubah (placeholder seperti
  `{nama}`, `{jam}`, `{coach}`, `{slot}`, `{pr}`, `{tip}`, `{tidur}`) dengan pratinjau. **Cara pakai**: bot
  Telegram mengirim satu pesan per jenis dengan satu tombol per klien; tekan nama klien → WhatsApp
  terbuka ke klien itu dengan pesan siap kirim → tekan Kirim. Klien tanpa nomor WA yang valid
  tercantum di baris "📵 Tanpa nomor". Jenis yang ada: **Sesi besok** (19:00), **Booking Minggu**,
  **PR**, **Makan pagi/sore**. Di halaman klien, tiap jenis bisa dimatikan per klien (kolom P
  "Pengingat Nonaktif" di MemberData). Selama **Sesi besok** aktif, tombol WA dan kalimat tidur
  pindah dari email harian ke pesan ini; kalau dimatikan, email harian seperti biasa.
- **Progres klien** (di portal klien dan halaman klien di panel): klien mencatat berat dan lingkar pinggang
  (satu catatan per hari; catatan di hari yang sama diperbarui) dan melihat grafik perubahannya. Klien juga
  bisa mengunggah foto progres (depan/samping); foto disimpan di folder Drive **privat** "XNK Progress"
  (tidak pernah dibagikan lewat link) dan hanya bisa dilihat klien itu dan Anda. Coach bisa menambah atau
  menghapus catatan dari halaman klien. Data ada di sheet `Progress` dan `ProgressPhotos`.
- **Coach tetap (25 Des 2026)**: bila ada dua coach aktif atau lebih, klien hanya bisa booking dan membuat jadwal mingguan dengan coachnya sendiri. Jam kosong coach lain tetap bisa dilihat di Jadwal (**Jam coach**), dan perpanjang paket boleh dengan coach lain: coach baru berlaku setelah perpanjangannya disetujui pemilik. Klien tanpa coach memilih sekali; booking pertamanya menentukan coachnya. Ganti coach = klien menekan **Minta ganti**, lalu pemilik menjawab di Dashboard: **Setujui** (membuka Pindah coach) atau **Tolak**.
- **Ukuran badan (Fase I1)**: selain berat dan pinggang, klien dan coach bisa mencatat lingkar **lengan kanan, lengan kiri, perut, paha kanan, paha kiri, dan dada** (terlipat di bawah "Lingkar badan lainnya"). Kolom baru ditambahkan otomatis di sheet `Progress` (H–M); catatan lama tetap aman. Pinggul dan lemak tubuh tetap bisa diisi di asesmen.
- **Pinggul + cara mengukur (Fase AD, 2026-11)**: **pinggul** sekarang ukuran biasa (kolom N di `Progress`): klien dan coach bisa mencatatnya, ada grafiknya, dan ikut di wawasan, kartu bagikan dan laporan. Pinggul dari asesmen juga masuk ke Progres; pinggul lama dari asesmen disalin sekali otomatis (saat panel dibuka; tanda `HIP_COPY_V1`). Tiap ukuran punya tombol **?** yang membuka **Cara mengukur**: figur tubuh dengan garis pita di tempat yang benar, tiga langkah singkat, dan aturan umum (waktu sama, pita tidak menekan, ukur dua kali). Langkahnya mengikuti panduan WHO (pinggang, pinggul) dan ISAK (lengan, dada, paha), lihat `docs/coachkit/Sumber.md`. Lemak tubuh tetap di asesmen.
- **Timer tes kebugaran**: di sheet **Tes kebugaran** (dan otomatis setelah asesmen pertama disimpan) push-up dan squat punya tombol **1:00** (hitung mundur, jeda, ulang, bunyi dan getar saat habis); plank punya **Stopwatch** yang mengisi detiknya ke kolom.
- **Hasil dan tren tes**: portal menampilkan kartu **Hasil tes** (awal → terbaru, selisih, grafik tren). Di halaman klien ada tombol **Kirim hasil via WA** yang membuka WhatsApp dengan ringkasan hasil; kalimatnya bisa diganti lewat Script Property `RMD_TPL_HASIL_TES`.
- **Catatan sesi & pesan pasca-sesi (Fase I2)**: setelah Anda menekan **Selesai** (di Beranda Coach atau detail sesi), muncul lembar **Catatan sesi**: *Yang dilatih*, *Fokus berikutnya*, *RPE* (1–10) dan *Catatan pribadi*. **Simpan & kirim WA** membuka WhatsApp dengan pesan terima kasih yang memuat apa yang dilatih, fokus berikutnya, dan sisa sesi klien; Anda yang menekan kirim, tidak ada pengiriman otomatis. Catatan juga bisa dibuka lagi dari detail sesi yang sudah selesai. Klien hanya melihat *Yang dilatih* dan *Fokus berikutnya* di jadwalnya; RPE dan catatan pribadi hanya Anda. *Fokus berikutnya* tampil di briefing sesi klien berikutnya dan di baris "Hari ini". Data ada di sheet `SessionNotes`. Kalimat pesan bisa diganti lewat Script Property `RMD_TPL_PASCA_SESI` (placeholder `{nama}`, `{dilatih}`, `{fokus}`, `{sisa}`).
- **Atur dashboard**: **Pengaturan → Tampilan → Dashboard → Atur** untuk mematikan, menambah, dan mengurutkan kartu Dashboard (coach dengan PIN sendiri: di profil coach-nya). Tersimpan per login, sama di semua perangkat. **Tombol mata** di kotak uang menyembunyikan semua nominal di Dashboard, Keuangan, dan target Beranda Coach; berlaku per perangkat.
- **Penilaian cepat & evaluasi paket (Fase I3)**: setelah sesi selesai, beranda portal klien menanyakan **"Bagaimana sesi tadi?"** (1–5 bintang, satu ketukan, lalu satu kalimat opsional) selama 7 hari. Saat **sisa sesi paket 0**, klien melihat kartu **Evaluasi paket**: ringkasan kemajuannya (sesi selesai, ukuran badan dan tes awal vs terbaru), lima bintang (motivasi, keselamatan, kepuasan, komunikasi, profesionalisme), cerita singkat, izin testimoni, dan tombol **Perpanjang paket**. Saat Anda menekan **Selesai** pada sesi terakhir, lembar catatan sesi menawarkan tombol WhatsApp untuk mengajak klien mengisi evaluasi. Komentar hanya terlihat oleh Anda di halaman klien (kartu **Penilaian klien**) dan ringkasan 30 hari ada di Beranda Coach; Telegram hanya memberi tahu nama depan dan angka (penilaian 3 bintang ke bawah, evaluasi masuk, paket selesai). Data di sheet `SessionRatings` dan `PackageEvaluations`. Bisa dimatikan di **Pengaturan → Tampilan → Penilaian sesi & evaluasi paket** (bawaan menyala). Sejak Fase AK, komentar yang diizinkan klien tampil di profil coach (lihat **Rating di profil coach** di bawah).
- **Pesan dari coach ke klien (Fase AS)**: klien mendapat notifikasi atas nama coach (foto, gambar jam sesi, tombol **Saya datang** dan **Ubah jadwal**) saat sesi dibuat, dipindah, dibatalkan, atau selesai, saat paket aktif, dan saat ada program atau PR baru. Di Jadwal, tanda centang = klien datang; **Belum jawab** muncul mulai 2 jam sebelum sesi. Menyala untuk semua coach sejak 26 Des 2026 (`KABAR_KLIEN=true`). Rincian: docs/kabar/README.md.
- **Rating di profil coach (Fase AK)**: profil coach di portal, pratinjau **Lihat seperti klien**, halaman info coach di xnk.web.id, pilihan coach saat booking, dan landing menampilkan **★ rata-rata · jumlah ulasan**, batang bintang 5→1, lima aspek evaluasi, dan komentar yang diizinkan klien (nama disamarkan, terbaru dulu). Rata-rata baru tampil sesudah **3 ulasan**. Klien bisa membuka **Lihat semua ulasan**. Komentar bisa Anda sembunyikan di pratinjau atau tab Ulasan (bintangnya tetap dihitung). Beranda Coach punya tab **Ulasan**: grafik per bulan, aspek terendah dengan tip, peringatan bila rata-rata turun, semua ulasan (termasuk yang tidak diizinkan, hanya untuk Anda), dan perbandingan antar coach. Ulasan baru = notifikasi push (grup Ulasan) dan titik merah. Rating ★ 3 ke bawah menjadi tugas "Tanyakan pengalaman sesi terakhir" di halaman klien. Bawaan **menyala**; matikan di **Pengaturan → Tampilan → Rating di profil coach**.
- **Tambah ke kalender (Fase I4)**: di portal klien, sesi mendatang punya tombol **kalender** (ikon di baris Jadwalku dan tombol *Kalender* di kartu Sesi berikutnya). Setelah booking, pindah jadwal, atau booking berulang berhasil, muncul lembar *Tambah ke kalender*: **Google Kalender** (satu sesi) atau file **.ics** untuk Apple/Outlook (semua sesi berulang dalam satu file, dengan pengingat 1 jam sebelumnya). Semuanya dibuat di browser klien; tidak ada panggilan server dan tidak ada data baru di sheet.
- **Portal klien di tablet, laptop, PC (Fase Y)**: mulai lebar 768 px portal tampil seperti aplikasi Mac — sidebar terang di kiri (rel ikon di tablet tegak), bilah judul tipis dengan tombol per halaman, ＋ berupa menu, lonceng berupa popover, klik kanan pada rutinitas/sesi/makanan/tugas membuka menu, detail (rutinitas, sesi, makanan, momen) terbuka di panel kanan, booking dalam satu jendela (kalender | jam). Kalender berkontras tinggi dan halaman tidak menyisakan ruang kosong besar. Tampilan HP tidak berubah.
- **Portal klien baru untuk HP (Fase X)**: bar bawah sekarang **Hari ini · Latihan · ＋ · Makan · Saya** (menggantikan susunan Fase J1 di bawah). *Hari ini* menampilkan sesi berikutnya, daftar **Tugas hari ini**, dan sisa paket; **＋** berisi Booking sesi, Mulai latihan, Catat makan, Catat ukuran; booking berjalan tiga langkah (hari → jam → periksa); lonceng di kanan atas mengumpulkan info coach, pengingat isi data, status paket, dan pencapaian. Tab **Saya** berisi **kartu atlet** yang bisa diubah klien sendiri (nama panggilan, motto, warna aksen untuk seluruh aplikasi, gaya kartu, statistik, badge unggulan), level dari poin aktivitas, lalu Progres, Paket saya, Jadwal, Coach, Rencana makan, Kartu saya, Info & Tips, Tampilan. Nomor WhatsApp yang belum terdaftar bisa langsung mendaftar lima langkah dari layar masuk. Tidak ada sakelar: portal lama langsung diganti.
- **Tab baru di portal klien (Fase J1)**: bar bawah HP sekarang **Beranda · Jadwal · + · Progres · Lainnya**; di desktop sidebar menampilkan semuanya (Beranda, Jadwal, Progres, Program, Info & Tips, Paket, Coach). **Lainnya** membuka daftar Program, Info & Tips, Paket, Coach, Tampilan, dan Keluar. Tab **Progres** memuat pencapaian dan badge, **Tantangan bulan ini** (selesaikan 8 sesi per bulan; ubah angkanya lewat Script Property `MONTHLY_CHALLENGE_SESSIONS`), ukuran badan, foto, hasil dan tren tes, grafik konsistensi, dan riwayat latihan. Tab **Program** memuat PR dan makan hari ini. Beranda jadi lebih ringkas dan punya tombol ke tab-tab itu.
- **Program latihan (Fase J2, form sejak Fase M)**: di halaman klien (panel) ada tab **Program**. Program disusun di **satu layar penuh** (sejak Fase AN): di laptop satu kolom per hari, di HP hari bertumpuk dengan bilah lompat hari di atas. Program kosong: pilih jumlah hari, atau mulai dari **klien lain** / **template**. **+ Gerakan** membuka lembar cari: pilih beberapa sekaligus dan pilih masuk ke hari mana saja. Set, rep, dan istirahat terisi dari yang terakhir dipakai klien itu, atau 3 × 8–12 dan 90 detik. Ketuk satu baris untuk mengubah set, rep, kg, istirahat, urutan (↑/↓, **Pindah ke…**), atau **Terapkan ke semua gerakan**; jenis (**Beban**, **Badan**, **Waktu**, **Jarak**), nama, catatan, link video, **Atur tiap set**, dan **Superset dengan gerakan di atas** ada di **Lainnya**. Pegangan di kiri untuk menyeret, juga ke hari lain. Menu ⋯ di tiap hari: samakan set/rep/istirahat, salin ke hari lain, duplikat, geser, hapus. Menu ⋯ di atas: salin dari klien lain atau template, salin ke klien lain (bertanya dulu sebelum mengganti; beban tidak ikut), **Simpan sebagai template**, hapus program. **Urungkan** mengembalikan sampai 10 langkah. Perubahan yang belum disimpan tinggal sebagai draf di perangkat itu sampai **Simpan** ditekan atau Anda keluar. Klien melihatnya di tab **Latihan** portal (dulu *Program*) sebagai kartu rutinitas. Centang **Tampilkan di Jelajahi klien** saat menyimpan template supaya klien bisa menyalinnya jadi rutinitas sendiri (mati bawaan). Rutinitas buatan klien terlihat (baca saja) di bagian *Rutinitas buatan klien* pada tab Program halaman klien. Data di sheet `ProgramItems` (kolom baru *Pemilik* dan *Jelajahi*) dan `ProgramLog`.
- **Tab Latihan klien (Fase O, ala Hevy)**: **Mulai latihan kosong**, lalu *Rutinitas* dengan **Rutinitas baru** dan **Jelajahi**. *Dari coach* berisi satu kartu per hari program (nama gerakan dan **Mulai rutinitas**; hari berikutnya bertanda *Berikutnya*), *Rutinitas saya* berisi rutinitas buatan klien (maks. 10, bisa diubah, diduplikat, dihapus). Ketuk kartu untuk detail: grafik **Volume / Rep / Durasi** tiap kali rutinitas dicatat dan daftar gerakan dengan istirahat dan tabel set. Hari program coach bisa **disalin ke rutinitas saya** tanpa mengubah program Anda. Di bawahnya ada *Riwayat latihan*. Ikon gerigi membuka **Pengaturan latihan** (disimpan di HP itu): suara, getar, istirahat bawaan, nilai sebelumnya (terakhir / rutinitas yang sama), kalkulator pemanasan (40·60·80 % atau 50·75 %), layar tetap menyala, kalkulator piringan (bar 20/15/10 kg), dan catat RPE.
- **Mode latihan (Fase M)**: klien menekan **Mulai latihan** (kartu *Latihan hari ini* di Beranda, kartu hari di tab Program, atau tombol **+**), Anda menekan **Mulai latihan** di tab Program halaman klien atau **Catat latihan** di detail sesi. Layar penuh menampilkan semua gerakan hari itu (hari berikutnya dalam rotasi dipilih otomatis, bisa diganti). Tiap set sudah terisi dari latihan terakhir; bila semua set terakhir mencapai rep teratas, beban otomatis naik (+2,5 kg tubuh atas, +5 kg kaki) dengan tulisan *Naik beban*. Sejak Fase O layarnya ala Hevy: di bawah bar atas ada **Durasi**, **Volume**, **Set**, dan **peta otot** (otot yang sudah dilatih jadi gelap). Tiap gerakan punya gambar, catatan coach, **Istirahat: 1m 30d** (ketuk untuk mengubah), lalu **tabel** `SET | SEBELUMNYA | KG | REP | ✓`: angka abu-abu adalah isian bawaan, ketik untuk mengubah (angka baru ikut ke set berikutnya), ketuk ✓ untuk mencentang dan ketuk lagi untuk membatalkan. Ketuk angka *Sebelumnya* untuk memakainya lagi. Ketuk **nomor set** untuk menandai **W** (pemanasan, tidak dihitung volume dan rekor), **D** (drop set), **F** (sampai gagal), atau menghapus set. Gerakan berjenis waktu punya tombol stopwatch di kolomnya. **Tambah set** di bawah tabel. Setelah ✓, **timer istirahat** berjalan (sesuai program atau istirahat bawaan, ±15 detik, Lewati) dengan getar dan bunyi; ikon ⏱ di bar atas memulai timer manual. Superset bergantian otomatis. Gerakan barbell menampilkan piringan per sisi. Menu ⋯ tiap gerakan: target dan catatan coach, video, catatan gerakan, RPE per set, lama istirahat, pindah urutan, lewati, riwayat. Menu ⋯ di bar atas: ganti rutinitas, ganti tanggal, tambah gerakan, pengaturan, buang latihan. **Tambah gerakan** membuka lembar cari dengan **Batal · Buat**: saring **Semua alat** / **Semua otot**, *Gerakan terakhir* di atas, pilih beberapa sekaligus lalu **Tambah N gerakan**, ikon grafik membuka riwayat gerakan itu, dan **Buat** untuk gerakan sendiri (nama, jenis, otot). Gambar gerakan kini tampil juga untuk klien (diambil langsung dari pustaka, tidak disimpan). Klien boleh menambah gerakan sendiri. Semua ketukan tersimpan di HP; kalau aplikasi ditutup, bar **Lanjut** muncul di atas menu bawah. **Selesai** menampilkan ringkasan dibanding latihan sebelumnya, rekor baru, pilihan rasa (5 wajah), dan catatan; latihan dikirim sekali ke server. Kalau sinyal hilang, bar **belum terkirim** muncul dan latihan dikirim ulang otomatis (atau tekan **Kirim ulang**). Klien bisa **Kirim ke coach** lewat WhatsApp; Anda bisa **Kirim ringkasan WA**. Latihan yang lewat dicatat lewat **Catat yang lewat** atau tombol **Ubah** di *Riwayat latihan* (klien 7 hari, Anda 90 hari). Beranda Coach menampilkan *Latihan klien (7 hari)* dengan rasa dan durasi. Data: sheet `WorkoutLog` (kolom baru *Jenis Set*) dan `WorkoutSessions`; tidak ada yang dikirim ke Telegram.
- **Konten & Info untuk klien (Fase J3)**: menu **Konten** di panel (sidebar desktop, atau tombol **+** lalu *Konten* di HP). Tambahkan **Pengumuman** (mis. libur), **Tips**, atau **Video** (tempel link YouTube/Instagram, harus https). Bisa diberi kategori, **disematkan** di atas, dan dijadwalkan (tampil mulai/sampai tanggal) atau dimatikan. Klien melihatnya di tab **Info & Tips** (lewat *Lainnya* di HP); titik kecil menandai konten baru. Data di sheet `Content`.
- **Portal lebih cepat (Fase K1)**: portal klien kini terbuka dari salinan terakhir di HP (data diri sendiri saja; dihapus saat keluar) dengan kerangka abu bila belum ada, lalu diperbarui diam-diam. Server hanya dipanggil 2 kali saat dibuka (sebelumnya ±9) dan pindah tab tidak memanggil server sama sekali, jadi jatah Apps Script lebih hemat. Data boleh datang sedikit belakangan.
- **Sinkron latihan coach ↔ klien (Fase AJ, 2026-12-05)**: sesi yang sudah selesai dan sudah dicatat tidak lagi menawarkan *Catat latihan*: detail sesi menampilkan ringkasan latihannya (gerakan, jumlah set, set terbaik) dengan **Detail latihan**, dan catatan sesi itu di bawahnya. Sesi selesai yang belum dicatat menampilkan *Latihan belum dicatat* + **Catat latihan**. Ketuk hari di *Riwayat latihan* = lembar **detail** (set sebagai ubin berjajar, semua set, durasi, rasa, catatan; tanda *Dicatat klien* bila klien yang mencatat), **Edit** ada di dalamnya. **Mulai latihan** saat hari ini sudah dicatat menampilkan latihan hari ini dulu (**Lanjutkan latihan**). **Simpan terakhir menang**: siapa pun yang menyimpan terakhir (coach atau klien) menggantikan set gerakan itu pada hari itu, jadi 4 set yang diubah jadi 2 tetap 2 (dulu bisa jadi 6). Layar yang terbuka (portal, halaman klien, detail sesi, aplikasi `/app/`) mengecek versi data tiap 60 detik dan saat kembali ke aplikasi, lalu memuat data baru hanya bila ada perubahan — latihan yang disimpan coach muncul di HP klien dalam ±1 menit tanpa buka ulang. Kartu bagikan, riwayat, statistik, dan salinan offline ikut angka terbaru setiap kali latihan disimpan, diubah, atau dihapus. Tidak ada sakelar (perbaikan).
- **Halaman Klien (Fase AC, 2026-11)**: daftar klien tanpa kartu hitam ringkasan (jumlahnya ada di band atas); cari dan urutkan satu baris, **Perlu perhatian** chip kedua. Tiap baris: nama, jadwal berikutnya (tidak pernah terpotong) · paket, sisa sesi dengan meter (berisi = sisa), dan tulisan *Hampir habis* / *Habis* bila perlu. Di PC daftar jadi kartu (3 per baris); klik kartu → profil terbuka lebar di kanan dan daftar jadi baris ringkas dengan kotak cari penuh dan pilihan **Filter** + **Urutkan**. Profil klien: judul = nama klien; satu kartu hitam berisi status, paket, tujuan, sisa sesi, dan **empat tombol** yang selalu di tempat yang sama: **Chat WA**, **Booking**, **Mulai latihan**, **Catat ukuran**. Di kepala ada ikon **Bagikan** (membuka kartu yang cocok dengan tab yang sedang dibuka: Ringkasan → rekap, Progres → progres/ukuran, Latihan → latihan, Gizi → gizi) dan tombol **⋯** untuk semua aksi lain (Tambah PR/tes/latihan yang lewat/catatan privat, kirim WA, ubah data, hapus klien). Lima tab terang yang menempel saat menggulir: **Ringkasan** (sesi berikutnya dengan rencana latihan dan *fokus terakhir* dari catatan sesi, **Tugas coach** yang dihitung server — perpanjangan, form kesehatan, PR telat, saran gizi, klien lama tidak latihan, belum ada jadwal/program/assessment — masing-masing satu tombol, **Minggu ini**, PR, Sesi mendatang/riwayat), **Progres** (sub-tab Ringkasan · Ukuran · Tes · Foto: rapor tubuh, indikator, momen klien; satu grafik dengan pilihan ukuran; riwayat catatan ukur — ketuk baris untuk melihat semua angka dan Hapus; tes kebugaran; foto progres — ketuk untuk melihat, coach tidak bisa menghapus; badge), **Latihan** (program per hari dengan hari **Berikutnya** terbuka — itu yang dimulai tombol *Mulai latihan*; tautan **Atur program** membuka satu lembar berisi Ubah program, sakelar Program otomatis, Buat ulang otomatis, dan sakelar pantangan; Minggu ini, peta aktivitas 12 minggu, Kekuatan — ketuk gerakan untuk PR dan grafiknya; Volume & keseimbangan; Riwayat latihan — ketuk baris untuk mengubah hari itu), **Gizi** (saran penyesuaian dulu bila ada, Hari ini dengan cincin kalori dan protein/karbo/lemak, 7 hari, Buku harian per waktu makan — hanya baca, dan Data & dasar dengan satu tautan **Ubah data gizi**), dan **Data** (ubin: Profil, Kesehatan, Assessment, Catatan privat, Masukan klien, Pengingat WhatsApp). Profil yang dibuka dari Dashboard, Jadwal, atau Coach tetap panel kecil.
- **Unduh data saya (T-2255)**: **Pengaturan → Akun → Unduh data saya** mengunduh semua sheet sebagai satu berkas Excel (`data-saya-<tanggal>.xlsx`, satu tab per sheet, baris judul tebal dan dibekukan), dengan bilah progres. Hanya membaca; berkasnya dirakit di HP/PC. Foto progres (`ProgressPhotos`), kunci perangkat push (`PushSubs`, `PushOutbox`) dan Script Properties (PIN, token) tidak ikut. Berlaku juga untuk coach di xnk.web.id.
- **Panel lebih cepat (Fase K2)**: panel kini membuka dengan 2 panggilan server (sebelumnya ±7), halaman klien hanya 1 panggilan (sebelumnya 4), dan Pengaturan baru dimuat saat dibuka. Ini juga menghemat jatah Apps Script.
- **Lebih sedikit panggilan (Fase AC)**: Pengaturan dimuat dengan 1 panggilan (dulu 3), jadi panel membuka dengan 3 panggilan. Menyimpan PR, catatan klien, assessment, tinjauan form kesehatan, data gizi, keputusan saran gizi, dan program otomatis kini langsung mengembalikan data barunya, jadi tidak ada panggilan muat ulang setelahnya. Briefing sesi dan isi awal catatan sesi diambil dari data klien yang sudah ada di perangkat (bila masih sama dengan versi di server). Menolak permintaan perpanjang tidak memuat ulang apa pun.
- **Cache bersama (Fase K3)**: testimoni, daftar paket, daftar coach, dan konten untuk klien disimpan beberapa menit di server (otomatis dibuang saat Anda menyimpan perubahan), jadi landing dan portal tidak membuka sheet berulang kali. Lama simpan bisa diatur lewat Script Property `SHARED_CACHE_SECONDS` (bawaan 180 detik).
- **Salinan di perangkat & versi data (2026-10)**: portal klien dan halaman klien di panel menyimpan data terakhir di HP/PC, jadi log latihan, log makan, dan progres langsung tampil tanpa memuat. Server memberi setiap klien "versi data"; data berat hanya diambil ulang kalau versinya berubah (ada yang menyimpan), hari berganti, atau salinan sudah lama. Di perangkat coach disimpan maksimal 15 klien terakhir dan dihapus saat keluar. Tarik layar ke bawah selalu mengambil data terbaru.
- **Catat tanpa sinyal (2026-10)**: catatan latihan dan makan tetap bisa dibuat walau sinyal hilang. Catatan langsung tampil dengan tanda "belum terkirim / menunggu sinyal" dan dikirim otomatis saat sinyal kembali, tanpa dobel. Catatan dari antrean diterima sampai 30 hari ke belakang.
- **Simpan beruntun tanpa gagal (2026-11-20)**: aksi cepat berturut-turut (booking lalu langsung **Selesai**, catatan sesi, geser atau ubah jadwal) sekarang antre di HP dan dikirim ke server satu per satu sesuai urutan ketukan. Sesi baru langsung bisa diproses walau server belum selesai menyimpan booking-nya; HP otomatis memakai nomor jadwal asli begitu server menjawab. Kalau server sedang sibuk, HP mencoba lagi sendiri (dua kali). Kalau booking-nya ternyata ditolak (jam sudah terisi), aksi berikutnya pada sesi itu ikut dibatalkan dengan pesan yang jelas. Data yang dimuat ulang di tengah penyimpanan tidak lagi menimpa perubahan yang baru diketuk.
- **Buku catatan simpan (2026-11-20)**: setiap perubahan (booking, Selesai, catatan sesi, PR, ukuran tubuh, ubah jadwal) dicatat di HP/laptop dulu, layar langsung berubah, lalu dikirim ke server sendiri. Kalau sinyal putus, Google sedang ramai ("Service invoked too many times", "server error occurred"), atau jawaban server hilang di jalan, perubahan **tidak dibatalkan** dan tidak ada pop-up: HP mencoba lagi diam-diam. Tiap perubahan punya nomor pesanan, jadi kiriman ulang tidak pernah menyimpan dua kali (sheet baru `Idem` menyimpan nomor itu 14 hari; jangan dihapus atau diubah). Tab ditutup di tengah simpan? Perubahannya dikirim saat aplikasi dibuka lagi. Di bilah atas muncul tanda kecil: **Menyimpan…** (bila lebih dari 3 detik), ikon awan bila tanpa sinyal, **Belum tersimpan (N)** bila server benar-benar menolak (ketuk untuk melihat alasannya: *Coba lagi*, *Ubah*, *Buang*), dan **Data 10:42** bila data terbaru belum bisa dimuat (yang tampil salinan terakhir di perangkat; ketuk untuk memuat ulang). Portal klien tidak lagi mengosongkan jadwal saat gagal memuat. **Gelombang 2 (panel coach):** hapus sesi, centang/hapus PR, saklar pengingat, catatan klien, gizi, assessment, keputusan perpanjangan, arsip/pulihkan keuangan, pembayaran & pengeluaran tanpa foto bukti, saklar paket dan Pengaturan, status coach, hapus konten, hapus klien kini langsung berubah di layar tanpa menunggu. Yang masih menunggu (karena layar butuh hasil dari server, mis. tambah klien, simpan program, unggah foto, tes kebugaran) kini menampilkan "Belum tersambung. Coba lagi sebentar." untuk gangguan sementara, bukan teks galat Google. **Gelombang 3 (portal klien):** minta perpanjang, centang PR, bintang & komentar sesi, evaluasi paket, hapus foto progres, hapus/gandakan rutinitas sendiri, keluar grup kelas, dan mematikan program otomatis kini langsung berubah di HP klien. Catatan latihan atau makan yang ditolak server ikut muncul di tanda **Belum tersimpan** di bilah atas, lengkap dengan alasannya (latihan bisa *Ubah* lalu dikirim lagi).
- **Dibuka tanpa sinyal (2026-10)**: xnk.my.id (coach) dan book.xnkbooking.my.id (klien) sekarang bisa dibuka walau tidak ada sinyal sama sekali. Yang tampil layar "Catat offline" dari salinan terakhir: klien bisa catat latihan dan makan serta melihat jadwal, sisa sesi, dan progres; coach bisa melihat jadwal hari ini lalu mencatat latihan, ukuran tubuh, dan catatan sesi klien. Catatan itu dikirim otomatis begitu aplikasi dibuka lagi dengan sinyal. Kalau sinyal lemah, tombol "Catat offline" muncul setelah 10 detik. Berkas layar offline ada di repo XNK (`offline.js`, `offline-host.js`, `offline.css`, `sw.js`); salinan di BookingPT-Client dibuat dengan `node apps-script/pt-scheduler/tools/sync-offline.js ../BookingPT-Client`.
- **Panduan klien baru (Fase J4)**: klien yang baru daftar sekarang dipandu juga di tab **Progres**, **Program**, dan **Info & Tips** (sekali per tab; klien yang sudah menyelesaikan atau mematikan panduan tidak melihatnya). Langkah "Menu" di Beranda menyebut Progres dan Lainnya.
- **Streak & badge** (portal klien, kartu "Pencapaian"): streak = minggu berturut-turut (Senin–Minggu) dengan
  minimal satu sesi selesai; minggu yang sedang berjalan tidak memutus streak sebelum berakhir. Badge:
  10/25/50/100 sesi selesai dan streak 4/8/12 minggu (dihitung otomatis, tidak pernah hilang). Saat klien
  pertama kali membuka beranda setelah meraih badge baru, muncul perayaan sekali saja dengan tombol
  Bagikan (WhatsApp). Halaman klien di panel menampilkan streak dan badge klien itu.
- **Perpanjang paket** (portal klien): saat sisa sesi ≤ 2 muncul tombol **Perpanjang** (juga ada di halaman Paket).
  Klien memilih paket → permintaan tercatat (sheet `RenewalRequests`), Telegram Anda menerima notif, dan
  WhatsApp ke coach terbuka dengan pesan siap kirim. Di panel, kartu **Minta perpanjang** di Dashboard
  menampilkan permintaan; setelah pembayaran diterima tekan **Setujui**: sesi klien direset sesuai paket dan
  transaksi dicatat dengan harga saat itu (sama seperti Perpanjang di form Tambah Klien). **Tolak** tidak
  mengubah data klien. Satu permintaan hanya bisa diputuskan sekali.
- **Perpanjang dari panel** (halaman klien): baris **Paket** di kaki kartu hitam atas menampilkan paket klien
  dengan tombol **Perpanjang** (putih saat kuota habis). Tombol itu membuka lembar yang sudah terisi: nama, nomor (terkunci), tujuan,
  paket sekarang, coach, dan sesi terpakai 0. Ganti paket atau jumlah sesi bila perlu, lalu **Perpanjang**: sesi
  direset, transaksi "Perpanjang" dicatat, dan tombol WhatsApp untuk mengabari klien muncul.
- **Pesan baru ke klien** (Pengaturan → Pengingat Klien, semuanya **mati** sampai Anda menyalakannya): **Rekap bulanan**
  (tanggal 1, 09:00: sesi bulan lalu, perubahan berat/pinggang, streak), **Selamat milestone** (tiap hari 18:00:
  klien yang baru meraih badge; tiap badge hanya diselamati sekali) dan **Waktunya ukur** (tiap dua minggu,
  Senin 08:00: klien yang belum mencatat berat/pinggang 14 hari). Cara kerjanya sama: satu pesan Telegram dengan
  satu tombol per klien; tekan nama → WhatsApp terbuka dengan pesan siap kirim. Isi pesan bisa diubah dan tiap
  jenis bisa dimatikan per klien di halaman klien.
- **Notifikasi Admin**: Telegram (saklar, token, chat ID, tombol tes) dan email notifikasi
  (`NOTIF_EMAIL`, kosong = email pemilik akun). Token yang tersimpan hanya tampil sebagai
  `••••1234`; dikosongkan berarti token lama tetap dipakai.
  **Kirim notifikasi ke email** (`NOTIF_EMAIL_REMINDERS`, T-2254): *Mati* (bawaan xnk.my.id), *Otomatis* (email
  hanya bila Telegram belum diatur; dipasang wizard untuk coach hub) atau *Selalu*. Isinya sama dengan Telegram:
  ringkasan pengingat (sesi besok, PR, makan, …) satu email per jenis dengan satu tombol WhatsApp per klien, **dan**
  semua pemberitahuan lain (booking, perpanjang, cuti, rekor, penilaian rendah, login terkunci, …) satu email per
  kejadian (subjek `XNK: …`, nomor telepon di teks disamarkan, tautan wa.me jadi tombol). Email Notifikasi boleh
  berisi sampai 5 alamat, dipisah koma. Booking baru, pendaftaran dan laporan mingguan sudah punya email sendiri,
  jadi tidak dikirim dua kali.
  **Email per coach**: pemilik mengisi *Email per coach* di Pengaturan → Notifikasi Admin (satu baris per coach,
  tersimpan langsung). Alamat itu disimpan privat (`COACH_EMAIL_<id>` di Script Properties) dan coach menerima email hanya untuk
  kliennya sendiri (booking diubah, reschedule, sesi selesai, dihapus, perpanjang, cuti, rekor, penilaian rendah,
  program selesai, form kesehatan). Pemilik tetap menerima semuanya. Mengisi alamat coach sudah berarti ya: tidak
  ikut saklar *Kirim notifikasi ke email*. Kejadian baru yang ingin sampai ke coach: panggil
  `kirimNotifTelegram_(teks, { memberId })`. Tiap saluran dicatat sendiri di ReminderLog (`jenis|slot|telegram`, `jenis|slot|email`),
  jadi pengulangan tick tidak pernah mengirim dua kali.
- **Kuota Google** (T-2253): pemakaian harian (email, UrlFetch, menit trigger) dicatat per hari WIB di Script
  Property `QUOTA_<yyyymmdd>` (7 hari). Sebelum mengirim email dicek sisa kuota Google; bila di bawah
  `MAIL_RESERVE` (bawaan 10) email dilewati (ringkasan tetap lewat Telegram bila ada). Angkanya tampil di
  XNK HQ (`/adminxnk`); di produksi hanya tercatat.
- **Paket & Harga**: tambah, ubah, gandakan, urutkan, tampil/sembunyikan, dan hapus paket tanpa membuka
  spreadsheet. Paket hanya bisa dihapus kalau tidak ada klien atau transaksi yang memakainya;
  kalau tidak, **nonaktifkan** saja (klien lama tidak terpengaruh). Kategori tetap: student, college,
  regular, premium, core. Harga tiap transaksi disimpan di sheet `Members` kolom K ("Harga"), jadi
  mengubah harga paket **tidak** mengubah laporan pendapatan bulan-bulan lalu. Saat pertama kali
  dipakai, sheet `PriceList` dilengkapi kolom "Jumlah Sesi" (kalau belum ada) dan "Urutan".
  **Salin spreadsheet dulu** (File → Buat salinan) sebelum menyimpan perubahan pertama.
- **Kelas** (di Paket & Harga): nyalakan **Ini kelas** pada sebuah paket, isi **Kapasitas** (jumlah kursi),
  **Jadwal kelas** (teks, mis. "Sen & Rab 18:00") dan, kalau mau, **Boleh buat grup privat**. Kelas punya
  jumlah sesi sendiri (kolom "Jumlah Sesi"). Klien ikut kelas lewat alur paket biasa; kelas yang penuh
  tidak bisa dipilih lagi. Di portal, klien kelas privat bisa **Buat grup** (dapat kode 6 karakter) dan
  membagikannya; teman yang sudah mengambil paket kelas yang sama memasukkan kode itu. Sesi kelas yang sama
  pada jam yang sama memakai satu kursi coach (sheet `Schedules` kolom M "Kelas ID"; sheet `ClassGroups`
  baru). Booking untuk klien kelas dilakukan satu per satu (tidak berulang, tidak bisa dipindah sendiri).
  Kolom baru PriceList: "Tipe", "Kapasitas", "Jadwal Kelas", "Kelas Privat" (ditambah otomatis).
- **Jam Operasional** per hari (`BUSINESS_HOURS_JSON`): jam buka dan tutup, istirahat (maksimal 2 per hari), atau tutup seharian.
- **Keamanan**: ganti PIN, `LOGIN_MAX_FAILS`, `LOGIN_LOCK_SECONDS`, `MEMBER_LOGIN_MAX_FAILS`,
  `ADMIN_SESSION_DAYS` (login panel bertahan sekian hari sejak kunjungan terakhir, bawaan 90; klien juga 90 hari). Kolom angka yang dikosongkan kembali ke nilai bawaan ("Bawaan …").
  Saat login panel terkunci karena PIN salah berkali-kali, coach menerima satu email (ke `NOTIF_EMAIL` atau
  email akun) berisi jam kunci berakhir; PIN yang dicoba tidak pernah ikut.

Semuanya disimpan sebagai Script Properties; kosong = nilai bawaan di `Kode.gs`. Di HP, bagian
dibuka satu per satu dan gerakan kembali di HP menutup bagian itu.

**Batas yang hanya diatur di server** (tidak ada kolomnya di Pengaturan; isi lewat Script Properties
kalau perlu diubah, kosong = bawaan):

- `BOOKING_MAX_DAYS_AHEAD` (bawaan 60): klien hanya bisa booking/pindah jadwal sampai sekian hari ke depan.
  Portal menampilkan jam kosong sampai batas ini.
- `SLOTS_CACHE_SECONDS` (bawaan 120, boleh 10–300): berapa detik server menyimpan daftar jam kosong
  bersama untuk semua pengunjung. Setiap booking, pindah jadwal, hapus jadwal, atau perubahan jam kerja
  langsung membuang simpanan itu, jadi angka ini hanya berpengaruh kalau sheet diubah langsung.
- `REGISTER_MAX_PER_10MIN` (bawaan 5): pendaftaran mandiri maksimal sekian per 10 menit (dari semua
  pengunjung); satu nomor WA hanya bisa mendaftar sekali per menit. Mencegah spam akun & email.

Klien tidak bisa booking kalau sisa sesinya habis (Total Sesi − Sesi Terpakai − sesi mendatang yang
sudah dibooking). Paket tanpa jumlah sesi tidak dibatasi. Admin tetap bisa membuat jadwal, dengan
peringatan. "Selesai" yang ditekan dua kali tidak memotong sesi dua kali, dan sesi selalu dipotong dari
klien pemilik jadwal itu.

`SESSION_SECRET` dibuat otomatis oleh aplikasi. Menghapusnya = semua PT & klien logout.

**Tanpa membuka editor:** buat file bernama `xnk-pt-config.json` di Google Drive akun
pemilik (jangan dibagikan), isinya JSON, mis.
`{"ADMIN_PIN":"135790","TELEGRAM_CHAT_IDS":"12345678,87654321"}`. Paling lambat 5 menit
setelah halaman aplikasi dibuka, isinya dipindah ke Script Properties, file dibuang ke
Sampah, dan Telegram menerima notif "Pengaturan aplikasi diperbarui". Hanya tiga
property di tabel atas yang diterima; `null` menghapus property. File milik akun lain
(yang dibagikan ke Anda) diabaikan.

### 2. Izinkan Apps Script API

Buka https://script.google.com/home/usersettings → **Google Apps Script API** → **On**.

### 3. Login clasp di komputer

Butuh [Node.js](https://nodejs.org). Pakai versi clasp yang sama dengan robot deploy:

```sh
npm install -g @google/clasp@2.4.2
clasp login
```

Browser terbuka, login dengan akun Google pemilik proyek. Setelah selesai, ada file
`~/.clasprc.json` (Windows: `C:\Users\<nama>\.clasprc.json`).

### 4. Simpan kunci di GitHub

Repo ini → **Settings** → **Secrets and variables** → **Actions**:

- Tab **Secrets** → *New repository secret*
  - Name: `CLASPRC_JSON`
  - Secret: **seluruh isi** file `.clasprc.json`
- Opsional, tab **Variables**: `PT_DEPLOYMENT_ID` hanya perlu diisi kalau web app
  pindah ke deployment lain. Tanpa variable ini, robot deploy memakai deployment
  xnk.my.id saat ini (`AKfycbyVOm1…BgJ`).

Selesai. Merge berikutnya ke `main` akan otomatis ter-deploy. Untuk deploy ulang
manual: tab **Actions** → *PT Scheduler* → **Run workflow**.

> `CLASPRC_JSON` memberi akses ke proyek Apps Script & Drive akun Google Anda.
> Jangan dibagikan. Bisa dicabut kapan saja di https://myaccount.google.com/permissions
> (cari "clasp"), lalu ulangi langkah 3–4.

## Tab Coach (Beranda Coach)

Tab **Coach** di panel adalah berandamu sebagai coach.

- **Hari ini**: sesi hari ini berurutan. Ketuk ✓ untuk menandai selesai (sama seperti di detail sesi).
- **Perlu perhatian**: klien yang perlu disapa (form kesehatan belum ditinjau, tes ulang, belum ada assessment, 14 hari tanpa sesi, dll). Ketuk **Nanti** untuk menyembunyikannya 7 hari.
- **Target bulan ini**: sesi, klien aktif, pendapatan (estimasi), klien baru. Semua opsional; target yang kosong tidak tampil.
- **Jam kerja & cuti**: atur jam kerjamu per hari (boleh beberapa rentang) dan tanggal cuti. Tanpa jam kerja tersimpan, jam yang tampil mengikuti **Pengaturan → Jam Operasional**. Landing, portal, pengingat Booking Minggu, dan booking klien semua memakai satu perhitungan yang sama. Jam kosong di Landing dan portal dimuat saat halaman dibuka lalu dipakai ulang 2 menit (tanpa cek berkala, supaya kuota Apps Script hemat), dan memakai jam WIB, jadi tidak tergantung jam di HP pengunjung. Setiap booking klien tetap diperiksa server saat disimpan. Kalau jamnya baru saja terisi, klien tidak melihat pesan gagal: sheet booking tetap terbuka dengan maksimal 3 jam kosong terdekat (durasi sama) yang bisa langsung dipilih. Jam seperti 07.15 dicatat dari 07.00 selama durasi yang dipilih. Paket di Landing diambil dari Pengaturan → Paket & Harga (kategori yang bertanda tampil di Landing, urutan sesuai pengaturan), lengkap dengan perkiraan harga per sesi. Klien tidak bisa booking di luar jam operasional, di jam yang sudah terisi, di jam yang sudah lewat, atau di jam cuti (booking berulang: semua tanggal harus lolos, kalau tidak, tidak ada yang dibuat; ganti jadwal juga dicek). Kamu tetap bisa booking apa pun sebagai pemilik, dengan peringatan. Di jam kerja kamu juga bisa memilih **Lama sesi** (30–120 menit) dan **Jeda antar sesi**; baris di bawahnya langsung menunjukkan jam mulai yang akan dilihat klien (mis. 45 menit: 08.00, 08.45, 09.30). Bawaannya 60 menit tanpa jeda, sama seperti sebelumnya. Sesi yang sudah dibooking tetap di jam lamanya.
- **Mode solo**: kalau hanya ada satu coach aktif, pilihan coach, filter coach, dan peringkat coach disembunyikan, dan semua sesi otomatis atas namamu. Coach lama: buka kartunya → **Nonaktifkan** (riwayat tetap aman). Coach yang masih dipakai jadwal atau klien tidak bisa dihapus.
- **Tetapkan ke saya**: memberi coach "Ini saya" ke semua jadwal yang belum punya coach.
- **Lihat seperti klien**: pratinjau halaman coach yang dilihat klien di portal. Halaman itu tampil premium: kartu hero gelap dengan status hari ini, angka klien/sesi/rating, slot kosong terdekat, sertifikasi, prestasi, dan testimoni.

**Halaman klien** sekarang punya kartu hero gelap (sisa sesi, Chat WA, Booking) dan lima tab: Ringkasan, Progres, Program, Perawatan, Riwayat. Tab **Klien** punya empat kotak ringkas (Aktif, Hampir habis, Habis, PR telat) yang juga menjadi filter. Di portal, klien melihat Beranda bergaya dashboard dan tombol **Profil saya** (foto, angka ringkas, kontak, tema, keluar).

**Perawatan klien** (tab Perawatan di halaman klien): catatan privat (tanda perhatian, catatan, tanggal lahir), form kesehatan (diisi klien di portal, kamu tandai **Sudah ditinjau**), assessment, dan tes kebugaran. Semua ini hanya kamu yang bisa baca; Telegram hanya memberi tahu bahwa form diisi, tanpa jawabannya. Di **Pengaturan → Pengingat Klien** ada jenis baru (semua mati bawaan): **Tes ulang** (tiap Senin, 28 hari sejak tes terakhir), **Ulang tahun**, dan **Ringkasan bulanan** untukmu. **Keamanan** punya batas "ganti jadwal klien" (jam sebelum sesi, bawaan 2).

Sebelum deploy pertama fase ini, salin spreadsheet (File → Buat salinan). Sheet baru dibuat otomatis: `CoachTimeOff`, `Assessments`, `FitnessTests`, `HealthScreening`; sheet `Coaches` dan `MemberData` hanya ditambah kolom di kanan.

## Login per coach (Fase AE)

- Buka **Coach** → pilih coach → **Buat PIN login coach** (6 angka). Coach masuk lewat halaman login panel yang sama dengan PIN-nya sendiri.
- Coach hanya melihat klien yang coach-nya dia, jadwalnya sendiri, dan tagihan serta pengeluarannya sendiri di Keuangan.
- Pengaturan, paket, konten, data coach lain, menambah atau menghapus klien, dan omzet gabungan tetap hanya untuk Anda.
- **Hapus PIN** mengeluarkan coach itu seketika.
- Coach bisa mengerjakan kliennya sendiri sepenuhnya: tambah dan perpanjang klien, PR, program, gizi, perawatan, cuti, booking berulang, foto, hapus ukuran, Beranda Coach, menyetujui perpanjangan kliennya, dan pembayaran tanpa tagihan.
- Tetap hanya untuk Anda: Pengaturan, paket, konten, data dan PIN coach, bagi hasil, kategori keuangan, templat program dan PR, hapus klien, Unduh data.
- **Pilih / pindah coach:** buka klien → baris **Coach … · Pindah** di kartu hitam. Sakelar **Pindahkan juga sesi mendatang** memindah sesi yang belum lewat; sesi yang bentrok tetap di coach lama. Tagihan lama tetap tercatat di coach lama.
- Klien → filter **Tanpa coach** → **Tetapkan coach** memberi coach ke semua klien yang belum punya sekaligus. Klien tanpa coach hanya terlihat oleh Anda.
- Di portal, klien selalu memilih coach dulu. Kartu tiap coach menampilkan jumlah jam kosong 7 hari ke depan, lalu klien memilih hari dan jam coach itu.

## Panduan langkah pertama (coach baru)

Coach yang baru daftar dipandu tiga langkah di panel: **Tambah klien pertama**, **Atur jam kerja**, **Bagikan halaman**. Layar digelapkan dan hanya tombol aslinya yang terang. **Lewati** = langkah berikutnya, **×** = selesai; bisa dibuka lagi dari **Pengaturan → Akun**. Akun lama tidak melihatnya. Mati sampai pemilik menyalakannya (Vault `xnk_tour_on` = `on`), dan hanya berlaku untuk pendaftaran sesudahnya. Coba di `xnk.my.id/demo/?mulai`.

## Panduan klien baru (portal)

Klien yang **mendaftar sendiri** (dari landing atau katalog portal) mendapat panduan langkah demi langkah di portal: layar digelapkan dan hanya tombol yang perlu diklik yang terang, dengan teks singkat dan tombol **Lanjut** / **Lewati**. Panduan muncul sekali per halaman (Beranda, form Booking, Jadwal, Paket, Coach). Klien lama yang masuk dengan nomor WA, klien yang perpanjang, dan klien yang kamu tambahkan sendiri **tidak** melihat panduan.

- Di HP kartu panduan menempel di bawah (atau atas) layar dan halaman digulir supaya tombol yang disorot tidak tertutup; di desktop kartu muncul di samping tombol dengan panah. Ada titik progres, **Kembali**, **Lanjut**, dan **×** untuk menutup (di desktop juga tombol panah ← → dan Esc).
- Klien bisa menekan **Jangan tampilkan lagi** (di langkah pertama), dan memutar ulang kapan saja dari **Profil saya → Lihat panduan halaman ini**.
- Tercatat di kolom W `Panduan` sheet `MemberData` (`baru|beranda|…`, lalu `selesai`), jadi tetap jalan kalau klien ganti HP. Kolom dibuat otomatis saat pendaftaran pertama.
- Nyala sejak awal. Matikan di **Pengaturan → Tampilan → Panduan klien baru** (langsung tersimpan; Script Property `CLIENT_GUIDE_ENABLED` = `false`).

## Kartu bagikan (Fase T)

Klien (dan kamu, lewat halaman klien) bisa membuat gambar PNG untuk Story Instagram atau Status WhatsApp, seperti kartu Strava dan Hevy.

- **Kartu:** Latihan (satu hari), Daftar gerakan, Rekor, Progres, Gizi hari ini, Rekap bulan ini, Badge baru. Gaya: Transparan, Transparan + grafik, Kartu gelap, Foto (angka ditempel di foto dari HP). Ukuran Story 9:16 atau Kotak 1:1.
- **Tombol:** di kartu hitam Progres, Latihan, dan Makan, dan otomatis terbuka setelah klien menekan **Selesai** latihan (tombol "Ringkasan" membuka ringkasan lama). Perubahan berat/pinggang baru tampil kalau klien menyalakannya.
- **Bagikan / Salin / Simpan:** memakai menu bagikan bawaan HP lewat halaman pembungkus (`index.html`). Gambar dibuat di HP dan tidak diunggah.
- **Nyala sejak awal.** Matikan di **Pengaturan → Tampilan → Kartu bagikan** (Script Property `SHARE_ENABLED` = `false`). Minta izin klien sebelum memposting kartu klien di akun XNK.

**Versi lengkap (Fase T2):**
- **Kartu baru:** Ukuran tubuh (9 lingkar + berat, grafik per ukuran atau sebelum–sesudah), Koleksi badge (semua badge dengan ikon dan nama), Konsistensi (kalender + batang per minggu), Foto progres (sebelum–sesudah dari foto progres; hanya klien sendiri). Gaya baru **Kartu terang**, ukuran baru **Portrait 4:5**.
- **Editor:** di HP layar penuh gelap: pratinjau memenuhi layar, di bawahnya bilah alat ringkas (Kartu, Template, Gaya, Ukuran, Tata letak, Isi, Teks, Ekspor) yang panelnya baru muncul saat diketuk. Geser pratinjau untuk ganti kartu, ketuk untuk layar penuh. Di laptop: pratinjau besar di kiri, kolom alat ramping di kanan, panah ←/→ ganti kartu.
- **Atur sendiri:** template (Minimal, Bold, Strava, Hevy, Polos), angka mana yang tampil dan urutannya, jenis grafik, judul, rata kiri/tengah, posisi, ukuran teks, sudut, bingkai, bahasa kartu English/Indonesia, periode (latihan ini, minggu, bulan, 3 bulan, tanggal), perbandingan (bawaan: vs periode lalu), nama, foto profil, "Coached by" + foto coach, kode QR.
- **Privasi:** angka tubuh mati bawaan (bisa perubahan atau nilai), "Sembunyikan beban", mozaik/potong wajah di kartu foto. Foto tidak pernah diunggah.
- **Ekspor:** Gambar, Gambar HQ, **Video 6 detik** (angka naik, grafik tergambar), dan sampai 5 kartu sekaligus (tombol **+ Set**).
- **Kartu saya:** menu di Lainnya berisi semua kartu siap bagi. Sesudah rekor baru, ukur badan, atau target kalori tercapai muncul ajakan kecil "Bagikan?" (maks sekali sehari; bisa dimatikan di Pengaturan latihan klien).
- **Premium (Fase T3):** angka besar dan judul memakai huruf Anton, label huruf kapital berjarak. Video punya dua gaya animasi: **Minimal** (angka naik, grafik tergambar) dan **Kinetic** (judul dan angka raksasa masuk satu per satu, medali "New record" emas, lalu kartu lengkap), panjang **6 / 10 / 15 detik**, dan tombol **Putar pratinjau** di Ekspor (di HP: Lainnya → Ekspor). Warna kartu tetap seperti dulu; efek butir film + cahaya lembut ada di Gaya → Efek (mati bawaan).
- **Kode QR:** mati bawaan di tiap kartu. Alamatnya di **Pengaturan → Tampilan → Kartu bagikan** (kosong = `https://xnkbooking.my.id`).

## Gizi & catat makan (Fase P)

Tab **Latihan** klien punya dua bagian: **Latihan** dan **Makan**. Di Makan klien mengisi tinggi, jenis kelamin, tujuan, dan pantangan sekali (berat dan lingkar pinggang diambil dari tab Progres), lalu melihat BMI, WHtR, BMR, TDEE, target kalori dan makro, menu satu hari (bisa ditukar), daftar belanja 7 hari, dan catatan makan harian. Datanya dari **Tabel Komposisi Pangan Indonesia 2020** (Kemenkes) dan panganku.org (TKPI daring Kemenkes); ±48 menu jadi (nasi padang, gorengan, dll.) adalah **perkiraan** dan diberi tanda "perkiraan".

- **Kamu (coach):** tab **Gizi** di halaman klien menampilkan angkanya, input (tinggi, goal, pantangan, kondisi khusus seperti hamil), dan catatan makan 7 hari. Target selalu dihitung otomatis; kamu mengubah inputnya saja. Kalau berat tidak bergerak sesuai tujuan, dashboard menampilkan kartu **Saran target gizi** (±125 kkal) yang kamu setujui atau tolak.
- **Menu = paket masakan rumahan** (sejak November 2026): 47 paket Jawa–Sunda dan menu sehat sehari-hari (ayam goreng bawang putih, ayam rebus bumbu kuning, ayam panggang sambal hijau, soto ayam bening, bakso kuah, sop ayam, pepes, pindang, ikan bakar, opor, lodeh, dll.). 20 resep dihitung gizinya dari bahan (TKPI 2020 + panganku.org) dan diberi label **resep**. Aturannya: santan maks 1× sehari dan 3× seminggu (2× bila turun lemak atau ada penyakit kronis), gorengan maks 1× sehari, lauk yang sama tidak dua kali sehari, paket makan utama yang sama tidak dua kali seminggu. Klien bisa menekan **Ganti menu** untuk paket lain dengan kalori dan protein yang sama. Daftar lengkap, bahan, dan angkanya: `docs/nutrition/Menu.md`. Batas santan/gorengan adalah aturan XNK (Kemenkes tidak memberi angka frekuensi); batas resmi gula 50 g, garam 5 g, lemak 67 g dari Pedoman Gizi Seimbang (PMK 41/2014).
- **Pengingat makan pagi/sore** ditambah satu baris "Target hari ini N kkal." untuk klien yang datanya lengkap. Hanya kalori; tidak ada berat, BMI, atau kondisi di pesan.
- **Nyala sejak awal.** Matikan untuk semua klien di **Pengaturan → Tampilan → Gizi & catat makan** (Script Property `NUTRITION_ENABLED` = `false`; data tetap tersimpan). Per klien: matikan "Gizi aktif" di tab Gizi.
- **Perlu kamu cek sebelum diumumkan:** angka 50 menu perkiraan di `docs/nutrition/Estimasi.md`, dan aturan di `docs/nutrition/Rules.md` (baris bertanda ⚠ belum diverifikasi ke sumbernya: serat AKG 2019, persentase defisit, waktu makan sekitar latihan). Semua angka adalah estimasi, bukan pengganti ahli gizi atau dokter.
- Sheet baru dibuat otomatis: `FoodLog`, `NutritionAdvice`; `MemberData` bertambah kolom X–AF (termasuk Umur). Data gizi bersifat privat (tidak ke Telegram, kecuali baris kalori di teks pengingat).
- Mengubah daftar makanan: edit `apps-script/pt-scheduler/tools/foods-curated.json`, lalu jalankan `node tools/build-foods.js <teks-TKPI.txt>` (menulis `foods/foods.min.json` dan `src/NutrisiData.gs`; jangan diedit tangan).

## Program latihan otomatis (Fase U)

- **Nyala bawaan untuk semua klien.** Matikan untuk semua lewat Script Property `PROGRAM_AUTO_ENABLED` = `false`; per klien lewat tombol di tab Latihan klien (panel) atau tombol "Matikan" milik klien.
- **Alat gym**: Pengaturan → **Latihan & Alat**. Sudah dinyalakan sesuai alat gym (2026-11-06): dumbbell + bangku (Bench Press, Bent Over Row, Romanian Deadlift, Goblet Squat, Lateral Raise, Seated Shoulder Press), kabel (Bicep Curl, Triceps Pushdown), mesin abduktor, Seated Row, Seated Leg Curl, Standing Calf Raise, Push Up, Dead Bug. Chest Press dan Shoulder Press mesin tetap mati. Yang dimatikan lagi di sini tidak akan dinyalakan ulang otomatis. Nyalakan gerakan yang alatnya ada di gym. Bawaan: 8 gerakan pemula banget + Treadmill + Stationary Bike aktif, usulan level pemula/menengah mati. Bisa tambah gerakan sendiri (nama Inggris, otot utama/pendukung).
- **Klien** mengisi 3 langkah di tab Latihan (level, tujuan + otot fokus, hari + durasi). Program langsung dibuat. Klien yang sudah punya program dari coach hanya **ditawari**; kalau setuju, program coach disimpan di Rutinitas saya.
- **Program buatan coach tidak pernah ditimpa**, kecuali coach menekan **Buat ulang**.
- **Form OK**: di layar latihan klien, coach menekan "Tandai form OK" per gerakan. Beban otomatis baru naik setelah itu dan bila klien tidak menjawab "Ragu".
- **Mode ringan** otomatis bila form kesehatan belum diisi / ada jawaban "ya" / cedera / obat / hamil / usia < 18 atau > 65. Klien hanya melihat "Program ringan"; alasannya hanya di panel.
- **Hub coach** menampilkan kartu "Program otomatis": klien yang sedang mode ringan (cek form kesehatannya) dan program baru / blok baru / naik level 14 hari terakhir.
- Tinjauan blok tiap hari mulai 04:00 (ikut pemicu pengingat; Pengingat Klien harus aktif). Tidak mengirim pesan apa pun.
- Aturan dan sumbernya: `docs/program/Rules.md`; otot per gerakan: `docs/program/Otot.md`.
- **Animasi gerakan sendiri**: 8 gerakan pemula banget (Leg Press, Squat Machine, Hip Thrust Machine, Leg Extension, Lat Pulldown, Seated Cable Row, Chest Fly, Incline Push Up) tampil dengan figur kita sendiri, bukan GIF. Juga semua gerakan lain yang menyala di katalog (Push Up, Seated Leg Curl, Bicep Curl, Triceps Pushdown, Calf Raise, Goblet Squat, Seated Row, Bench Press / Shoulder Press / Bent Over Row / Romanian Deadlift dumbbell, Dead Bug); Lateral Raise dan Hip Abduction tampak depan. Gerakan pustaka lain tetap GIF. Ketuk nama gerakan di layar latihan untuk melihat figur bergerak. Sudut gerak dan sumbernya: `docs/program/Gerak.md`.
- **Contoh gerakan = GIF (2026-11-16)**: semua gerakan yang punya GIF pustaka kini menampilkan GIF; figur buatan sendiri hanya muncul bila GIF tidak ada atau gagal dimuat. Ketuk gambar kecil di detail rutinitas atau kartu program untuk membuka GIF besar dengan otot utama, otot pendukung dan alat. GIF tersimpan di perangkat setelah pertama dilihat (maks 150), jadi tetap tampil tanpa sinyal. Nama gerakan pustaka dirapikan (215 nama: salah ketik, "With/On", Skullcrusher, Triceps Kickback, …). Nama bernomor ("Lat Pulldown 2") sudah tidak ada: GIF kedua untuk gerakan yang sama disembunyikan dari pencarian, varian yang berbeda diberi nama sendiri. Riwayat, rekor dan grafik gerakan duplikat ikut menyatu dengan gerakan utamanya.

## Pustaka gerakan bersumber (Fase AI)

- **Otot untuk semua gerakan pustaka** (1.344 gerakan): otot utama dan pendukung diambil dari 47 pola gerakan yang bersumber studi EMG / MRI (`docs/gerakan/Otot.md`). Peta otot, volume per otot, dan lembar contoh gerakan memakai angka ini.
- **20 gerakan XNK baru** (Bodyweight Squat, Hip Thrust Barbell/Dumbbell, Glute Bridge, Plank, Pallof Press, Face Pull, Bulgarian Split Squat, Rowing Machine, dll.): tanpa GIF, dengan peta otot dan tiga petunjuk gerakan (`tools/exercise-extra.json`).
- **Cari pakai bahasa Indonesia**: "jongkok", "angkat panggul", "tarik ke bawah" menemukan gerakannya (kata cari tampil kecil di lembar gerakan).
- **Nama gerakan sendiri dapat otot**: nama yang diketik coach atau klien dicocokkan dengan pustaka (salah ketik, kata Indonesia, urutan kata, alat). Yang **yakin** langsung digabung dengan riwayat gerakan pustaka; yang **mirip** langsung dapat ototnya tanpa digabung. Pengaturan → Latihan & Alat → **Perlu dipastikan**: tombol **Terima** per nama, atau **Terima semua yang yakin**.
- **Gerakan baru** (Buat di pencarian gerakan): otot utama terisi dari gerakan yang paling mirip, bisa diubah.
- **Katalog alat**: otot pendukung beberapa gerakan disamakan dengan sumbernya (Bent Over Row, Lateral Raise, Pull Up), Seated Leg Curl pindah ke level pemula banget, dan usulan baru (Face Pull, Rear Delt Fly, Reverse Lunge, Bulgarian Split Squat, Pallof Press, Plank, Rowing Machine, Elliptical) ditambahkan **dalam keadaan mati**. Isian yang sudah Anda ubah tidak ditimpa.
- **Level Lanjutan** (lebih dari 3 tahun rutin): 14–20 set per otot per minggu, 4–6 hari. **5–6 hari latihan hanya untuk Menengah ke atas**.
- **Saran level**: tiap pagi (bersama tinjauan program otomatis) aplikasi bisa menyarankan naik level (set di batas atas selama satu blok, beban naik dengan form rapi, latihan 6 dari 8 minggu) atau turun (26 minggu tanpa latihan, atau form sering "ragu"). Level **tidak pernah berubah sendiri**: klien atau coach menekan **Terima** atau **Nanti** di kartu program. Coach melihatnya juga di Beranda Coach.
- **Tes level**: push-up maksimal, duduk-berdiri 30 detik, plank, dan cek angkat beban (tidak di mode ringan). Isi minimal dua tes; hasilnya langsung menentukan level. Klien membukanya dari kartu Program otomatis, coach dari **Atur program → Tes level**. Hasil tes coach dalam 30 hari terakhir tidak ditimpa hasil tes klien.
- **Template XNK** (30 program siap pakai: Starter, Beginner, Intermediate, Advanced, dan kelompok khusus lansia, remaja, hamil, di rumah). Halaman klien → **Atur program → Pakai Template XNK**: pilih level dan alat (gym lengkap, alat gym Anda, dumbbell di rumah, badan & band), lihat pratinjau (hari, set per otot per minggu, sumber), lalu **Pakai untuk klien** atau **Salin ke template saya**. Program dari template tidak ditimpa program otomatis.
- **Program otomatis kini mulai dari template** yang paling cocok dengan level, tujuan, jumlah hari, otot fokus, dan kelompok khusus klien; aturan volume dan kenaikan beban tetap berjalan. Program otomatis lama diganti saat tinjauan blok berikutnya. `PROGRAM_TPL_ENABLED=false` kembali ke susunan lama.
- **Pengaturan → Latihan & Alat → Template XNK**: alat bawaan dan **Tampilkan di Jelajahi klien** (mati bawaan). Bila dinyalakan, klien melihat template untuk levelnya di Galeri dan bisa menyalinnya ke Rutinitas saya.
- **Kelompok khusus** di Atur program: *Latihan di rumah* (template badan & band) dan *Lansia* (umur 60–65; di atas 65 otomatis). Klien juga bisa memilih "Latihan di rumah" di langkah 3 program otomatis.
- **Tukar gerakan** (seperti tukar menu di Gizi): klien menekan ⇄ di detail rutinitas sendiri atau program otomatis, atau **⋯ → Ganti gerakan** di kartu latihan (Hari ini saja / Seterusnya). Ada alasan pilihan (tidak suka, sakit / nyeri, alat dipakai, terlalu sulit) dan 5 pengganti yang melatih otot yang sama, alat gym Anda lebih dulu. Program coach berubah langsung dan coach melihatnya di halaman klien → Latihan → **Tukar dari klien** (Kembalikan, Kunci gerakan ini) dan di Beranda Coach. "Sakit / nyeri" memasukkan sendinya ke Pantangan gerakan sampai coach melepasnya. Data di kolom MemberData 52 "Tukar Klien".
- **Pustaka gerakan baru (Rilis 2a, dengan izin Hevy)**: ±450 gerakan umum memakai nama Hevy (mis. *Face Pull*, *Overhead Press (Barbell)*, *Leg Press (Machine)*), ±217 gerakan baru, dan **video contoh milik kita sendiri** (`exercises/media/`, kecil, tanpa suara). Daftar gerakan menampilkan gambar diam; video hanya berputar di lembar gerakan selama terlihat, lengkap dengan langkah cara melakukan (bahasa Inggris). Semua ID lama tetap berlaku: riwayat, PR, program, dan katalog tidak berubah, nama lama tetap bisa dicari. Gerakan lain tetap memakai GIF lama.
- Memperbarui daftar Hevy: simpan bundle web Hevy terbaru, jalankan `node apps-script/pt-scheduler/tools/hevy-extract.js <berkas>`, lalu `exercise-names.js` dan `hevy-media.js` (butuh ffmpeg).
- Mengubah template: edit `tools/program-templates.json`, lalu jalankan `node apps-script/pt-scheduler/tools/build-templates.js`.
- Mengubah gerakan XNK atau kata cari: edit `tools/exercise-extra.json` / `tools/exercise-alias-id.json`, lalu jalankan `node apps-script/pt-scheduler/tools/exercise-names.js`.

## Notifikasi di HP dan komputer (Web Push, Fase Z)

Coach dan klien bisa menerima notifikasi native lewat Chrome (Android dan komputer; iPhone dari Layar Utama). Tidak memakai WhatsApp maupun Telegram, dan **mati sampai Anda memasangnya** ([docs/push/Setup.md](../docs/push/Setup.md)): buat kunci dengan `node apps-script/pt-scheduler/tools/push-keys.js`, simpan hasilnya sebagai file `xnk-pt-config.json` di Google Drive (kunci masuk ke Script Properties otomatis), dan tambahkan satu secret `PUSH_RELAY_SECRET` di GitHub.

- **Klien** menerima: sesi besok (H-1 jam 19.00), sesi hari ini (pagi hari H jam 06.00, hanya bila sesi belum mulai), PR, dan waktu makan pagi dan sore. Sesi **hanya diingatkan dua kali**: H-1 dan pagi hari H.
- **Coach** menerima: ringkasan sesi besok dan hari ini, dan klien yang minta perpanjang paket (seketika bila `PUSH_GH_TOKEN` dipasang). **Pasang `PUSH_GH_TOKEN`**: jadwal GitHub sering telat berjam-jam, jadi dengan token Apps Script sendiri membangunkan pengirim tiap 10 menit (05:00–23:00 WIB) bila ada notifikasi yang menunggu (`runPushTick`, terpasang sendiri).
- Isi pendek dan hanya nama depan. Pengingat WhatsApp yang Anda matikan untuk seorang klien (halaman klien → pengingat) juga mematikan notifikasi jenis itu.
- Menyalakan: coach di Pengaturan → Notifikasi Admin, klien di tab Lainnya. Ketuk saklar **Notifikasi di perangkat ini** lalu **Izinkan**. "Atur jenis notifikasi" memilih jenisnya per perangkat. Keluar dari akun melepas perangkat itu.
- Pengirimnya GitHub Actions (workflow *Push*, tiap 5 menit), bukan Apps Script, karena Apps Script tidak bisa menandatangani dan mengenkripsi push. Jam sesi bisa diubah dengan Script Properties `PUSH_HOUR_SESI_BESOK` dan `PUSH_HOUR_SESI_HARI_INI`; `PUSH_ENABLED=false` mematikan semuanya.

## Di HP: pasang dari Chrome, tarik untuk muat ulang, tombol back

- **Pasang dari Chrome** (lebih baik daripada bungkus Kodular): buka xnk.my.id di Chrome → menu ⋮ → *Instal aplikasi* / *Tambahkan ke layar utama*. Ikonnya sama, selalu versi terbaru, dan tombol back bekerja normal.
- **Tarik ke bawah** dari paling atas halaman untuk memuat ulang data (tanpa memuat ulang seluruh halaman).
- **Tombol back Android** menutup lapisan paling atas dulu (sheet, panel detail), lalu kembali ke Beranda. Di Beranda, back keluar dari aplikasi.
- Panel menyimpan salinan data terakhir di perangkat admin supaya langsung terisi saat dibuka; data baru menyusul di belakang layar. Salinan dihapus saat keluar atau sesi habis.

## Di iPhone (Safari)

- **Pasang ke Layar Utama** supaya bar Safari hilang: buka xnk.my.id (atau book.xnkbooking.my.id untuk klien) di Safari → ketuk **Bagikan** → **Tambahkan ke Layar Utama**. Di iPhone, aplikasi menampilkan ajakan ini sekali saja; "Nanti" menanyakan lagi 7 hari kemudian.
- Bar menu bawah menempel di tepi bawah layar (di atas garis home), tidak melayang. Bagian atas memberi ruang untuk poni/Dynamic Island.
- Saat keyboard terbuka, lembar isian naik di atas keyboard dan menu bawah disembunyikan sementara.
- Dari Layar Utama tidak ada tombol back Safari: **geser dari tepi kiri** untuk kembali satu langkah (menutup sheet, panel, atau halaman).
- Warna bar status mengikuti tema terang/gelap aplikasi.

## Tampilan statis di GitHub Pages (Fase AAA)

Panel (xnk.my.id), landing (xnkbooking.my.id) dan portal klien (book.xnkbooking.my.id) sekarang berjalan sebagai **file statis** di GitHub Pages. Isinya tetap `src/Index.html`, `App.html`, `Landing.html` dan kawan-kawannya; yang berubah hanya cara memanggil server: browser memanggil `doPost` (alamat `/exec`) lewat `fetch`, bukan `google.script.run` di dalam iframe. Backend, Sheets, trigger dan deploy `clasp` tidak berubah.

- Halaman Apps Script lama (`/exec`, `/exec?view=Landing`, `/exec?view=public`) tetap hidup dan ikut ter-deploy. Itu jalan kembali dan dipakai tes mode `gas` di CI.
- Fungsi server baru harus masuk `tests/api-lists.js`, lalu jalankan `node apps-script/pt-scheduler/tools/build-api.js` (menghasilkan `src/Api.gs`, pintu `doPost`). Tes gagal bila lupa.
- Landing dan portal menarik build-nya dari xnk.my.id tiap jam (workflow `pull-xnk.yml` di repo BookingPT dan BookingPT-Client; tanpa token atau secret). Perubahan tampilan sampai ke dua situs itu paling lama satu jam; percepat dengan menjalankan workflow itu secara manual (Actions → Run workflow).
- Cara kembali ke versi lama, per situs: [docs/aaa/Rollback.md](../docs/aaa/Rollback.md).
- Pindah ke versi statis membuat klien login ulang sekali (token tersimpan per alamat situs); antrean offline yang belum terkirim di versi lama tidak ikut.
- **xnkcoach.id/xnk** (2026-12-06): panel yang sama di domain baru, server dan data sama dengan xnk.my.id. Workflow `xnkcoach.yml` membangunnya (`tools/build-xnkcoach.js`) setelah deploy backend dan menaruh hasilnya di branch `site-xnkcoach`; Cloudflare Pages menerbitkan branch itu apa adanya. Login di alamat baru sekali saja (penyimpanan browser per alamat). `xnkcoach.id/` sementara membuka `/xnk/`.

## Spreadsheet berat: rapikan sheet

Kalau Chrome tersendat saat membuka spreadsheet, penyebabnya biasanya grid kosong yang sangat besar (ribuan baris/kolom kosong, format sisa, validasi dan format bersyarat yang menyebar ke area kosong).

1. Editor Apps Script → pilih fungsi **`rapikanSheet`** → Jalankan. Hasilnya di **Log eksekusi**: jumlah sel sekarang → sesudah (dan persen dari batas Google 10 juta sel), lalu per sheet apa yang akan dibuang. Belum ada yang diubah.
2. Bila laporannya masuk akal, jalankan **`rapikanSheetSekarang`**.
3. Tutup spreadsheet lalu buka lagi.

Yang dihapus hanya baris/kolom kosong **di luar** data terakhir, dengan cadangan 50 baris dan 2 kolom (kolom tidak kurang dari 26; MemberData tidak kurang dari 60). Sel berisi, baris judul, dan sheet tidak pernah dihapus; sheet kosong yang tidak dipakai aplikasi hanya disebut di laporan. Dijalankan lagi = tidak ada yang dikerjakan. Spreadsheet coach (XNK Template) memakai menu **XNK → Rapikan sheet** dengan laporan dan tombol **Rapikan sekarang** ([docs/library/Panduan.md](../docs/library/Panduan.md)).

## Rollback (kalau versi baru bermasalah)

- **Cepat (tanpa kode):** Apps Script → **Deploy → Manage deployments** → ✏️ Edit →
  *Version*: pilih versi sebelumnya → **Deploy**. Link tetap sama.
- **Lewat repo:** revert PR-nya di GitHub → merge → robot men-deploy versi lama lagi.

## Keamanan (wajib dibaca sebelum menambah fungsi server)

Web app ini terbuka untuk siapa saja dan berjalan sebagai akun pemilik, jadi **setiap
fungsi di `.gs` yang namanya tidak berakhiran `_` bisa dipanggil siapa saja dari browser**.

- Fungsi admin (panel PT): parameter pertama `token`, baris pertama `requireAdmin_(token);`.
- Fungsi portal klien: parameter pertama token member, baris pertama `requireMember_(token)`.
- Fungsi pembantu: beri akhiran `_` (private).
- Fungsi perawatan yang dijalankan manual dari editor: `requireOwner_();`.

Tes `security.test.js` gagal kalau ada fungsi baru yang belum masuk salah satu daftar di atas.

Klien masuk portal dengan **nomor WhatsApp** yang terdaftar (di book.xnkbooking.my.id atau
tombol *Member Lama* di xnkbooking.my.id). Nomor dicek di server; daftar klien tidak pernah
dikirim ke browser. HP klien mengingat login 90 hari. Siapa pun yang tahu nomor WA seorang
klien bisa masuk sebagai klien itu — risiko ini disengaja supaya tanpa link/PIN klien.
Untuk mencegah pemindaian massal: 30 nomor tak dikenal dalam 10 menit = login nomor WA
dikunci 10 menit + notif Telegram. Mengosongkan kolom N ("Kunci Link") seorang klien di
sheet MemberData mengeluarkan klien itu dari semua HP.

## Cek lokal

```sh
node apps-script/pt-scheduler/tools/check-syntax.js
node --test apps-script/pt-scheduler/tests/*.test.js

# Opsional: uji halaman asli di Chromium (butuh Playwright terpasang global)
NODE_PATH=$(npm root -g) node apps-script/pt-scheduler/tools/browser-check.js
```

### Keuangan (tagihan, pembayaran, pengeluaran)

Pengaturan → **Keuangan** (mati sampai Anda menyalakannya):

- Saat pertama dinyalakan, semua transaksi lama dicatat **Lunas**. Sesudahnya tiap paket baru atau perpanjangan
  otomatis jadi tagihan (status **Belum bayar → DP → Lunas** dihitung dari pembayaran yang dicatat).
- Menu **Keuangan** (sidebar di laptop; kartu pendapatan di Dashboard dan tombol **+** di HP): catat pembayaran
  (bisa dicicil) dan pengeluaran, lihat Masuk, Keluar, Laba, Tunggakan, grafik 6 bulan, daftar tunggakan, ekspor CSV.
- Yang dihapus hanya **diarsipkan** dan bisa dipulihkan (filter **Arsip**).
- Foto bukti transfer/nota disimpan di folder Drive privat **XNK Keuangan**.
- Bagi hasil coach diatur per coach (persen atau rupiah per sesi); kosong = 65%.
- **Klien bisa lihat tagihan** (mati): kartu Tagihan read-only di portal klien.
- **Tampilan ringkas (2026-12-26)**, menggantikan bar dan tab lama di bawah:
  - Layar pertama muat satu layar HP: kartu gelap (Masuk, Laba, Belum dibayar, target bulanan), lalu baris pekerjaan (Cek bukti bayar, Telat, Jatuh tempo minggu ini, Perpanjangan). Ketuk baris untuk melihat namanya. Ikon mata menyembunyikan semua angka di perangkat itu.
  - **Uang masuk**: pilih klien yang belum lunas, jumlah terisi, pilih metode. **Uang keluar**: jumlah dan kategori; sisanya di Lainnya.
  - Tiga halaman: **Tagihan** (Telat / Belum bayar / Lunas), **Transaksi** (uang masuk dan keluar jadi satu daftar), **Laporan** (satu baris per laporan, ketuk untuk membuka).
  - Setelah tombol WA dibuka, baris menulis kapan klien terakhir ditagih (kolom baru `Ditagih Pada` di sheet Tagihan).
- Pengingat **Tagihan** (Pengingat Klien, mati): tombol WA ke klien yang belum lunas lebih dari 3 hari.
- Sheet baru: `Tagihan`, `Pembayaran`, `Pengeluaran`, `KategoriKeuangan`; `Coaches` mendapat 2 kolom bagi hasil.
- **Lebih cepat (2026-11)**:
  - **Satu panggilan.** Halaman Keuangan kini memuat semuanya dengan satu panggilan, lalu menyimpan salinannya di HP/laptop coach (keputusan Anda, 2026-11-25). Salinan dihapus saat keluar akun.
  - **Langsung tampil.** Dibuka lagi, halaman langsung tampil dari salinan dan diperbarui diam-diam di belakang. Layar tidak lagi dikosongkan setiap kali data lain berubah.
  - **Detail tagihan dan lembar pembayaran** terbuka seketika, tanpa menunggu server.
  - **Lunasi / Bayar / pengeluaran** tanpa foto langsung mengubah status, sisa dan angka ringkasan di layar. Kalau server menolak, perubahan dikembalikan dan muncul tanda **Belum tersimpan**.
  - **Tarik ke bawah** di halaman Keuangan hanya memuat ulang Keuangan, bukan seluruh panel.
  - **Tampilan baru (2026-11)**: bar Tagihan / Pengeluaran / Laporan, filter dengan jumlah, kolom cari nama, tagihan dikelompokkan (Telat lebih dari 3 hari dulu), tombol **Lunasi** di setiap baris (pilih metode lalu "Ya, lunasi"), geser baris ke kiri di HP untuk WA tagih / Lunasi, riwayat klien di detail tagihan, laporan dengan perbandingan bulan lalu, metode bayar dan rata-rata hari sampai lunas. Di laptop tagihan teratas langsung terbuka di kanan dan ↑/↓ pindah tagihan.
  - **Disiapkan di latar**: data Keuangan dimuat diam-diam setelah panel terbuka, jadi ketukan pertama pun langsung berisi.
  - **Foto bukti tidak membuat menunggu**: pembayaran/pengeluaran langsung tampil, foto diunggah di belakang (jangan tutup aplikasi sampai muncul "Foto bukti terunggah").
- **Gelombang 2 (2026-12-14)**:
  - **Tagihan manual**: Tagihan → **+ Tagihan** untuk sesi satuan, tambahan, kaos, dan lainnya (pilih klien, isi untuk apa, jumlah, jatuh tempo). Bisa diubah lewat ⋯ dan dihapus selama belum ada pembayarannya.
  - **Pilih banyak**: Tagihan → **Pilih**, centang beberapa tagihan, lalu **Lunasi** (satu metode untuk semua), **Tagih** (satu tombol WA per klien) atau **Arsip**.
  - **Pengeluaran rutin** (Pro 30 ke atas): di lembar Pengeluaran nyalakan **Ulangi tiap bulan**. Sewa, internet, iklan tercatat sendiri tiap bulan pada tanggalnya (1–28). Daftarnya ada di bawah Pengeluaran (**Rutin tiap bulan**); ketuk untuk ubah, hentikan, atau hapus. Sheet baru `PengeluaranRutin`.
  - Metode dan kategori kini menu pilih, bukan tombol kecil.
- **Gelombang 3 (2026-12-14), klien bayar**:
  - Begitu **Info bayar** (bank / rekening / QRIS) di Pengaturan → Keuangan terisi, klien melihat tagihannya di portal: baris **Tagihan** + tombol **Bayar** di kartu paket Hari ini dan di Paket saya.
  - **Bayar** membuka lembar: jumlah, rekening (tombol salin), QRIS, lalu klien mengunggah foto bukti. Status klien jadi "menunggu cek".
  - Coach mendapat pemberitahuan **Bukti bayar masuk**. Di Keuangan muncul **Perlu dicek** di bawah kartu gelap: lihat foto, pilih metode, **Terima** (pembayaran tercatat dengan foto bukti) atau **Tolak** (tulis alasan singkat, klien mendapat notifikasi). Bukti saja tidak pernah melunasi tagihan.
  - Sheet baru `BuktiBayar`. Tanpa payment gateway, uang langsung ke rekening coach.
- **Gelombang 4 (2026-12-15), invoice dan kuitansi** (Pro 30 ke atas):
  - Setiap tagihan punya nomor **INV-2026-0001** (urut per akun, mulai lagi tiap tahun). Kuitansi memakai nomor yang sama: **KW-2026-0001**. Tagihan lama otomatis diberi nomor sekali (kolom baru `No Invoice` di sheet Tagihan; jangan diubah).
  - Panel tagihan → baris **Invoice** / **Kuitansi** → **Kirim WA** (di HP: gambar lewat menu bagikan; di laptop: gambar diunduh lalu WhatsApp terbuka) atau **PDF**. Tagihan DP bisa dibuat invoice (sisa) atau kuitansi (yang sudah dibayar).
  - Klien: ikon dokumen di setiap baris tagihan di **Paket saya** → **Unduh PDF**.
  - Notifikasi ke HP klien: **Tagihan baru** (30 menit setelah tagihan dibuat, bila belum dibayar), lalu pada hari jatuh tempo dan tiap 3 hari sesudahnya (paling banyak 3 kali). Tidak dikirim bila bukti sudah dikirim, klien sedang cuti, atau pengingat tagihannya dimatikan.
- **Gelombang 5 (2026-12-15), Analisis dan uang perpanjangan** (Pro 30 ke atas):
  - **Uang perpanjangan**: klien aktif yang sisa sesinya 2 atau kurang (tidak sedang cuti), nilainya = harga paketnya. Totalnya di kartu gelap (**Perpanjangan**) dan tiga teratas di Ringkasan. Ketuk baris = **Perpanjang**; ikon WA = pesan sopan "sisa sesi tinggal …".
  - Tab **Analisis** di atas laporan lama: **Laba 12 bulan** (grafik + satu kalimat dibanding bulan lalu dan tahun lalu; di bulan berjalan dibandingkan dua bulan penuh terakhir), **Kas 30 hari** (tagihan yang jatuh tempo + uang perpanjangan − biaya biasa; biaya biasa = rata-rata pengeluaran 3 bulan terakhir atau jumlah pengeluaran rutin, mana yang lebih besar), **Nilai klien** (5 klien teratas, paket terlaris, klien yang sering telat).
  - Semua dihitung di server dan ikut satu panggilan halaman Keuangan; tidak ada sheet baru. Angka sesi klien bisa basi paling lama satu jam.

## Tampilan Klien baru (Fase Q)

- **Portal klien:** tiap tab dibuka dengan **kartu hitam** ringkasan. Beranda menampilkan sesi berikutnya paling atas, lalu kartu **Minggu ini** (sesi, latihan mandiri, catat makan, streak, tantangan). Tab **Progres** punya rapor tubuh (4 mgg · 3 bln · Semua) dengan kalimat kesimpulan, BMI/rasio pinggang dengan bahasa lembut, lingkar badan dan simetri, kemajuan tes, serta hubungan konsistensi dengan hasil. Tab **Latihan** punya perbandingan minggu ini vs biasanya, kalender aktivitas 12 minggu, kekuatan per gerakan (termasuk tanda mandek), dan keseimbangan otot.
- **Panel Klien:** kartu hitam ringkasan, filter **Perlu perhatian** (tidak latihan ≥ 14 hari, kuota habis/hampir tanpa jadwal, PR telat, minta perpanjang, rating ≤ 3), urutkan, dan sakelar Kartu/Daftar di laptop. Halaman klien kini 4 tab: **Ringkasan** (Sorotan, data, PR, jadwal, Riwayat, pengingat WA yang dilipat), **Progres**, **Latihan**, **Gizi**.
- Satu-satunya warna adalah merah kecil untuk tanda bahaya. Batas "tidak latihan" bisa diubah lewat Script Property `CLIENT_INACTIVE_DAYS` (bawaan 14, 3–90). Tidak ada sheet atau kolom baru.

## Klien ditahan: cuti, sakit, berhenti (Fase AD, 2026-11)

- Di halaman klien ada tombol **Tahan klien**. Pilih **Cuti**, **Sakit**, atau **Berhenti**, tanggal mulai dan (boleh kosong) tanggal selesai, plus catatan yang hanya terlihat coach. Sesi yang sudah terjadwal di masa itu muncul dengan centang; yang dicentang dibatalkan (kuota sesi tidak terpakai).
- Selama ditahan: klien tidak menerima pengingat WhatsApp maupun push (kecuali ucapan ulang tahun dan pengingat sesi yang tetap dibiarkan), tidak bisa booking di tanggal itu (coach tetap bisa, dengan peringatan), streak tidak putus, tantangan bulanan mengecil, dan klien tidak muncul di "Perlu perhatian". Tanggal selesai lewat = klien aktif lagi otomatis.
- **Berhenti** = nonaktif: keluar dari daftar aktif, tidak bisa booking, semua data tetap ada; **Aktifkan lagi** kapan saja dari halaman klien.
- Daftar Klien punya filter **Ditahan**; hub coach menampilkan siapa yang sedang ditahan dan yang segera kembali.
- Klien bisa **Ajukan cuti** dari Saya (paling lama 60 hari, `HOLD_REQUEST_MAX_DAYS`); coach menyetujui atau menolak di Dashboard → **Minta cuti** (Telegram + push "Cuti", nama depan dan tanggal saja). Klien bisa menekan **Saya sudah kembali** untuk mengakhiri cutinya lebih awal.
- Pengingat baru **Kembali latihan** (Pengaturan → Pengingat Klien, bawaan mati): tombol WhatsApp ucapan selamat datang kembali untuk klien yang cutinya selesai kemarin.

## Alat catat coach (Fase AD, 2026-11)

- **Logger latihan (coach):** di lembar Selesai ada **Selesaikan sesi juga** (bawaan tercentang bila logger dibuka dari sesi hari ini): latihan disimpan, sesi ditandai selesai, lalu catatan sesi terbuka. Menu ⋯ tiap gerakan: **Isi seperti terakhir** dan **Setelan alat & cue** (mis. "Kursi 4, sandaran 2 · Lutut ke luar"; muncul di logger coach dan klien setiap kali gerakan itu dibuka). Saran "Naik ke … kg" punya tombol **Pakai**. Menu atas: **Ulangi latihan terakhir** dan **Ganti klien** (sesi berdua / kelas; tiap klien punya drafnya sendiri).
- **Riwayat latihan di halaman klien:** tombol hapus untuk satu hari latihan, dan **Riwayat lengkap gerakan ini** (setahun, semua set dan estimasi 1RM).
- **Tab Gizi klien:** **Catat** untuk mencatatkan makanan klien (mis. dari foto di WhatsApp; ditandai "coach"), hapus catatan, **tanggapan harian** (Pas / Kurang / Lebih + catatan singkat yang terlihat klien di Makan), dan pilihan **7 hari / 31 hari** dengan kalender, rata-rata per minggu, dan makanan yang paling sering.

## Poster coach (Fase AG, 2026-11)

- **Coach → Profil → Buat poster**, atau tombol **+** → **Poster**. Ukuran **Story 9:16** atau **Feed 4:5**; gambar dibuat di HP/laptop dan tidak diunggah.
- Jenis: **Promo paket** (1–3 paket dari daftar harga), **Slot minggu ini** (jam kosong 7 hari), **Profil coach**, **Testimoni** (hanya komentar yang diizinkan klien), **Hasil coaching** (jumlah sesi, klien, rating, rekor, kg/cm turun; tanpa nama klien), **Kisah klien** (hanya klien yang menyalakan izin di portal → Saya; nama depan dan angka, foto boleh dipilih dari HP), dan khusus xnk.my.id **XNK Coach** (harga paket XNK untuk coach lain).
- Judul, teks kecil, ajakan, nomor WA, Instagram, dan QR bisa diubah; pilihan tersimpan di perangkat. Di situs coach (hub) ada tanda kecil "Didukung XNK" di pojok; di xnk.my.id tidak.
- Matikan untuk semua: Pengaturan → Tampilan → **Poster coach**.

## Kunci fitur klien (Fase AH, 2026-12)

- Coach bisa mengunci **Makan, Latihan, Progres, Booking, Info & Tips** per klien. Klien melihat fitur yang terkunci abu-abu dengan gembok; ketuk membuka lembar dengan tombol **Hubungi coach** (WhatsApp). Server juga menolak panggilannya, jadi tidak bisa dilewati.
- **Saklar utama**: Pengaturan → Tampilan → **Kunci fitur klien**. Di xnk.my.id bawaannya **mati** (tidak ada yang berubah); di coach xnk.web.id bawaannya nyala. Mati = semua klien membuka semua fitur, tanpa tampilan baru.
- **Per klien**: halaman klien → tab **Data** → kartu **Fitur klien** (hidup = klien memakai fitur itu), atau menu ⋯ → Fitur klien.
- **Per paket**: Pengaturan → Paket & Harga → ubah paket → **Fitur untuk klien baru**. Kunci paket disalin ke klien **baru** saja; klien lama dan perpanjangan tidak berubah. Untuk klien lama: tombol **Terapkan ke klien lama…** (pemilik; konfirmasi menyebut jumlah dan nama, tidak pernah otomatis).
- **Paket habis** (klien baru saja): saat sesi habis, tidak ada booking mendatang dan tidak cuti, Makan, Latihan, Progres dan Info terkunci sampai diperpanjang. Jadwal, catat ukuran, Paket saya dan kontak coach tetap bisa dipakai. Perpanjang membuka lagi kunci klien itu sendiri.
- Katalog paket menampilkan **Tidak termasuk: …** bila paket mengunci sesuatu. Pengingat Makan dan PR tidak dikirim untuk fitur yang terkunci. Coach tetap melihat dan mengisi semua data klien.
- Demo: kunci fitur klien menyala secara bawaan di `xnk.my.id/demo/` (panel: kartu "Fitur klien", Dewi tanpa Makan, Raka paket habis; portal Sari tetap lengkap). `?kunci` / `?habis` (portal: `?klien&kunci`, `?klien&habis`) menampilkan Sari terkunci / paket habis; `?semua` = demo tanpa kunci.

## Dietisien (Fase AT, 2026-12)

Hanya untuk akun pemilik, dan mati sampai Script Property `DIETISIEN_ENABLED` diisi `true`.

- **Tambah**: Coach → Profil → **Dietisien → Tambah dietisien**, lalu buat PIN 6 angka. Dietisien masuk lewat halaman login panel yang sama.
- **Tetapkan klien**: halaman klien → **Pilih dietisien** di kartu hitam. Coach klien tidak berubah.
- **Asesmen gizi**: halaman klien → Data → **Asesmen gizi**. Minta klien mengisi dulu (muncul di Tugas hari ini miliknya), atau isi semuanya sendiri. Anda bisa melakukannya untuk semua klien, juga yang tidak punya dietisien.
- Dietisien hanya melihat klien yang ditetapkan. Latihan hanya dibaca. Jadwal, paket, keuangan dan pengaturan tidak terbuka.
- Klien harus setuju dulu. Setiap simpan ditambahkan sebagai baris baru di sheet `AsesmenGizi`, jadi data awal tidak hilang.

## Laporan awal dan angka timbangan (Fase AU, 2026-12)

- **Laporan awal**: halaman klien → **⋯ → Laporan awal**. Isinya data pertama klien, artinya, target, dan langkah pertama. **Kirim WA** mengirim PDF (di laptop: file diunduh, lampirkan sendiri). **Tampilkan di aplikasi klien** membuatnya muncul di menu Saya milik klien.
- **Mulai dari**: ubah tanggalnya bila klien kembali setelah lama berhenti. **Pesan untuk klien** tampil di halaman pertama. Foto pertama hanya ikut bila dinyalakan.
- Data kesehatan yang diisi klien ikut di PDF. Nomor HP dan catatan privat tidak pernah ikut.
- **Angka timbangan**: **Catat ukuran → Angka dari timbangan** (lemak, otot, air, lemak visceral). Klien juga bisa mengisi sendiri. Tanpa timbangan, aplikasi menampilkan perkiraan bertanda ±.
- Hanya lemak yang diketik coach atau ahli gizi yang bisa mengubah target kalori.
- Paket Free dan Starter: laporan berisi tujuan, berat, lingkar badan, dan program. Sisanya mulai Pro 30.
- Sheet: `LaporanAwal` (pilihan coach), `KomposisiTubuh` (angka timbangan).

## Kirim program ke klien (Fase AP, 2026-12)

- Panel: halaman klien → **Latihan → Atur program → Kirim program**. Pilih semua hari atau satu hari, PDF atau gambar, lalu **Kirim WhatsApp**. Di HP file terkirim lewat menu bagikan; di laptop file diunduh dan WhatsApp terbuka, lampirkan filenya sendiri.
- Klien: ikon unduh di samping **Dari coach** pada halaman Latihan.
- Isi: gambar gerakan, set, rep, beban, istirahat, catatan coach, dan 3 langkah singkat. Tidak memuat nomor HP, data kesehatan, atau catatan pribadi. Dibuat di HP/laptop, tidak diunggah.
- Mulai paket Pro 30. Rutinitas buatan klien sendiri tidak ikut.
- Langkah gerakan: `pt-scheduler/tools/langkah/*.txt`, lalu `node pt-scheduler/tools/build-langkah.js`.

## Laporan PDF (Fase AD, 2026-11)

- Tombol **Laporan PDF** ada di portal klien (halaman Progres dan Saya) dan di halaman klien panel (Ringkasan). Laporan **hanya dibuat saat tombol ditekan**, langsung di HP/laptop; tidak ada yang disimpan di server atau diunggah.
- Pilih periode (4 minggu, bulan ini, bulan lalu, sejak mulai, atau tanggal sendiri) dan bagian (Kehadiran, Latihan, Tubuh, Makan, Catatan sesi). Coach bisa menulis **pesan untuk klien** yang tampil paling depan.
- Isi: ringkasan angka dibanding periode sebelumnya, kalimat tafsir yang mudah dibaca, rencana ke depan, kehadiran per minggu (masa cuti ditandai), kekuatan gerakan utama, rekor, ukuran tubuh (termasuk pinggul), tes kebugaran, makan, dan catatan sesi yang memang dibagikan ke klien. Tidak memuat nomor HP, RPE, catatan pribadi coach, catatan cuti, atau foto.
- Hasilnya PDF A4 (biasanya 3–6 halaman, ±0,5 MB) yang bisa **Bagikan** (mis. ke WhatsApp) atau **Unduh**.

