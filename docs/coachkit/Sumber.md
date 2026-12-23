# Sumber cara mengukur (Fase AD, T-2400)

Every step in the measuring guide (`parts/app/21-cara-ukur.part`, `UKUR_STEPS` / `UKUR_UMUM`) follows one of these protocols. Change a step only together with this table.

| ID | Ukuran | Langkah di aplikasi (ringkas) | Protokol | Sumber |
| --- | --- | --- | --- | --- |
| U01 | Pinggang | tengah antara tulang rusuk terbawah dan puncak tulang pinggul, akhir napas keluar biasa, lengan rileks | WHO STEPS, Step 2 (waist circumference) | WHO, *Waist circumference and waist–hip ratio: report of a WHO expert consultation* (2008/2011), https://www.who.int/publications/i/item/9789241501491; summarised in the UK MRC measurement toolkit, https://measurement-toolkit.org/anthropometry/objective-methods/simple-measures-circumference |
| U02 | Pinggul | bagian bokong paling lebar, kaki rapat, lengan rileks | WHO STEPS, Step 2 (hip circumference) | same as U01 |
| U03 | Perut | setinggi pusar, akhir napas keluar biasa | common practice (umbilical girth); **not** a WHO/ISAK site — the app keeps it because clients already log it | — |
| U04 | Lengan | lengan tergantung rileks, titik tengah ujung bahu (acromiale) – siku (radiale), pita mendatar | ISAK, arm girth relaxed at mid-acromiale-radiale | ISAK, *International Standards for Anthropometric Assessment* (manual); checked against secondary copies, wording to confirm against the official manual |
| U05 | Dada | tengah dada (mesosternale) lewat bawah ketiak, akhir napas keluar biasa | ISAK, chest girth at mesosternale | ISAK manual (as U04) |
| U06 | Paha | ±1 cm di bawah lipatan bokong, berat di kedua kaki | ISAK, thigh girth 1 cm below the gluteal fold | ISAK manual (as U04) |
| U07 | Berat | pagi, setelah ke kamar kecil, sebelum makan, baju tipis, timbangan sama | common practice for repeat weighing (same conditions each time) | — |
| U08 | Umum | waktu sama, pita menempel tanpa menekan, ukur dua kali dan rata-rata, sisi dan pengukur sama | WHO / ISAK general measuring rules (tape on skin, read at the end of a normal breath out, repeat measures) | as U01 and U04 |

"Setinggi puting" in U05 is a plain-language pointer to mesosternale level for most adults; the app says "tengah dada" first.

Check before changing the text: the steps are short on purpose (three lines, Indonesian, neutral, no "kamu").

## Grafik jaring "Bentuk tubuh" (halaman klien, 2026-12-23)

`CP_RADAR` / `cpRadarCalc` in `parts/app/20-halaman-klien-fase-ac.part`. Change the numbers there and here together.

- **Standard:** ANSUR II, the 2012 Anthropometric Survey of U.S. Army Personnel (Gordon et al., NATICK/TR-15/007, https://tools.openlab.psu.edu/publicData/ANSURII-TR15-007.pdf). The reference is the mean of circumference ÷ stature per person, which we computed from the public raw data (4,082 men, 1,986 women; https://www.openlab.psu.edu/ansur2/), multiplied by the client's height.
- **Meaning:** a scale that makes sites of different size comparable. It is a military sample, not Indonesian and not a health norm, so the app never calls it ideal, normal or a target.

| Sumbu | ANSUR II | Pria | Wanita |
| --- | --- | --- | --- |
| Dada | Chest circumference | 0.603 | 0.582 |
| Perut, Pinggang | Waist circumference (omphalion) | 0.536 | 0.529 |
| Pinggul | Buttock circumference | 0.581 | 0.627 |
| Paha | Thigh circumference | 0.356 | 0.379 |
| Lengan | Biceps circumference, flexed × 0.92 | 0.188 | 0.173 |

- **Pinggang** is measured at the WHO midpoint (U01), but ANSUR II only has navel level. The "?" says so.
- **Lengan** is measured relaxed (U04), ANSUR II measures it flexed. 0.92 = relaxed ÷ flexed in Int. J. Morphol. 40(2):320-326, 2022 (30.4 / 32.9 cm and 31.4 / 34.4 cm; trained and untrained men only, https://www.intjmorphol.com/wp-content/uploads/2022/04/art_06_402.pdf).
- **Estimates:** a site without a measurement takes the ratio of its pair (left ↔ right, perut ↔ pinggang), else the mean ratio of the measured sites. It is drawn as a hollow dot with "perkiraan" and is never saved. Fewer than three measured sites = no chart.
- **Missing height or sex:** the ANSUR II mean height (175.6 / 162.8 cm) and the male reference, stated behind the "?".
