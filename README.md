# CMY Print Studio (Epson L3250)

Aplikasi web statis (100% client-side) untuk mengonversi warna hitam dan abu-abu netral pada PDF, gambar, atau teks menjadi warna gelap campuran tinta **Cyan, Magenta, dan Yellow (CMY)** agar tetap bisa dicetak pada printer dengan tinta Hitam (K) rusak seperti Epson L3250.

## Fitur Utama
- Upload **PDF multi-halaman** dan gambar (**PNG, JPG, WebP, BMP**) langsung di browser tanpa unggah ke server.
- Mode **Ketik / Tempel Teks** untuk cetak cepat dokumen teks.
- 6 preset warna gelap CMY (Navy Gelap, Cokelat Espresso, Ungu Gelap, Hijau Botol, Hitam Komposit, Biru Tinta Anti-GCR) + racikan slider CMY manual dengan indikator Total Area Coverage (TAC).
- **Lembar Uji Warna** 1 halaman untuk menguji preset terpekat di printer Anda.
- Pratinjau mode **Hasil CMY**, **Bandingkan (Split)**, **Asli**, dan **Simulasi K Rusak**.
- Ekspor ke **PNG**, **PDF multi-halaman**, dan **Cetak Langsung**.

## Struktur Berkas
- `public/index.html` - Halaman utama dan antarmuka cetak
- `public/styles.css` - Tampilan responsif dan aturan `@media print`
- `public/cmy-engine.js` - Mesin pemrosesan piksel CMY dan generator lembar uji
- `public/app.js` - Pengelola UI, PDF.js, jsPDF, dan kontrol cetak
- `wrangler.jsonc` - Konfigurasi Cloudflare Workers Static Assets

## Deploy ke Cloudflare Workers
```bash
npx wrangler deploy
```
Atau hubungkan repositori ini ke **Cloudflare Workers Builds** dan arahkan custom domain ke `print.venuz.my.id`.
