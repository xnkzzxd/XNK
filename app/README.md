# XNK Catat (app klien mandiri)

**Pensiun sejak 2026-12-24.** xnk.my.id/app/ sekarang mengirim catatan yang masih tertinggal di perangkat ke mesin baru, lalu membuka portal klien (`apps-script/pt-scheduler/tools/build-site.js`). Kode di folder ini masih memanggil sistem lama yang hanya bisa dibaca. Catatan di bawah adalah arsip.

PWA statis, jalan tanpa sinyal. Dilayani GitHub Pages di `xnk.my.id/app/`.

- Data lokal di `localStorage`: token, salinan `getPortalMore`, antrian, draf latihan.
- Setiap simpan masuk antrian (`x_queue`) dengan `cid`; dikirim berurutan saat online lewat `doPost` (Kode.gs, daftar putih `_appApi_`). Server idempoten lewat `cid`.
- Pustaka gerakan dan makanan diambil dari `../exercises` dan `../foods` (di-cache `sw.js`).
- Kartu bagikan lengkap: `share.html` (dibuat oleh `apps-script/pt-scheduler/tools/build-app-share.js` dari Theme.html + Bagikan.html; jangan diedit; tes `app-share.test.js` menjaganya tetap baru) berjalan di iframe, dengan `share-shim.js` sebagai jembatan. Setelah mengubah Bagikan.html atau Theme.html, jalankan tool itu.
- Layar: Latihan (program coach, cari gerakan, set, kartu bagikan PNG), Makan (target, menu, cari TKPI, hapus), Ukuran, Foto (foto progres privat, item ditolak, keluar). Data di IndexedDB. Foto hanya online (lewat `uploadMyProgressPhoto`, diperkecil 1280 px).
- `doPost` melayani semua fungsi publik, admin dan member (tabel `src/Api.gs`, dibuat dari `tests/api-lists.js` oleh `tools/build-api.js`; Phase AAA). Fungsi baru cukup masuk `api-lists.js` lalu jalankan `build-api.js`; tiap fungsi tetap menjaga dirinya lewat token.

## APK (Capacitor)

`capacitor/` wraps this folder; workflow `capacitor-apk.yml` builds a debug APK (artifact `xnk-catat-apk`) on every change to `app/` or `capacitor/`. `tools/build-www.js` copies `app/`, `foods/` and `exercises/` into `www/`, so the APK works without signal. Install the APK directly; a Play Store upload needs a signed release build (keystore as a GitHub secret), not set up yet.
