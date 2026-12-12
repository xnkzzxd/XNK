# Kebocoran data: langkah bila data klien bocor (runbook, D118)

UU PDP 27/2022 Pasal 46: bila terjadi kegagalan pelindungan data pribadi, **pengendali data (coach) memberi tahu klien yang terdampak dan lembaga PDP paling lambat 3×24 jam** sejak diketahui. XNK adalah pemroses: XNK memberi tahu coach secepatnya agar coach bisa memenuhi batas itu. Dokumen ini untuk pemilik (Zan).

## Contoh kejadian

- Token admin, PIN coach, atau kunci Supabase / Cloudflare / GitHub terlihat orang lain.
- Berkas cadangan (Drive `XNK Backup`, .xlsx Unduh data) terkirim ke orang yang salah.
- Bug membuat klien melihat data klien lain.
- Laptop atau ponsel pemilik / coach hilang dalam keadaan masuk.

## Jam 0–4: hentikan

1. Catat waktu diketahui (WIB) dan siapa yang melapor. Batas 3×24 jam dihitung dari sini.
2. Tutup jalannya: ganti rahasia yang bocor (Script Properties / Supabase / Cloudflare secrets / GitHub secrets), reset PIN coach (XNK HQ → Reset PIN), cabut sesi (ganti `ADMIN_SECRET` mengeluarkan semua admin), matikan fitur yang bermasalah lewat saklar, atau nyalakan baca saja (XNK HQ) untuk coach yang terdampak.
3. Jangan hapus log atau baris yang menjadi bukti.

## Jam 4–24: pahami

4. Data apa, milik klien siapa, sejak kapan, siapa yang bisa melihat. Lihat log Worker / Supabase, `Logs`, riwayat GitHub.
5. Tulis ringkasan satu halaman: apa yang terjadi, data apa (nama, nomor WA, data kesehatan = data spesifik), berapa klien per coach, apa yang sudah ditutup.

## Jam 24–48: beri tahu coach

6. Email ke setiap coach yang terdampak: ringkasan, daftar klien (nama depan), langkah yang sudah diambil, dan teks pemberitahuan siap kirim untuk klien.
7. Bantu coach menghubungi klien (WhatsApp dari panel, satu per satu, tanpa gateway).

## Sebelum jam 72: lapor

8. Coach (dibantu XNK) mengirim pemberitahuan tertulis ke klien dan ke lembaga PDP: data apa yang bocor, kapan dan bagaimana, upaya penanganan dan pemulihan. Bila lembaga PDP belum menyediakan kanal, laporkan ke Kementerian Komunikasi dan Digital (Komdigi) dan simpan bukti kirimnya.
9. Bila menyangkut publik luas, umumkan juga di xnkcoach.id.

## Sesudahnya

10. Perbaiki penyebabnya (PR + tes), tulis catatan kejadian di `docs/platform/STATUS.md`, dan periksa apakah kejadian serupa bisa terjadi di tempat lain.
