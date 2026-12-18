# Tim Khidmat Latifa — Sistem Affiliator Umrah, Tour & Travel

Aplikasi web serverless manajemen affiliator biro perjalanan Umrah, Haji Khusus, Tour Halal, dan Tour Domestik menggunakan **Google Apps Script**, **Google Sheets**, dan **Google Drive**, dilengkapi pembungkus **GitHub + Vercel** agar dapat diakses melalui domain `.vercel.app` atau domain kustom.

---

## Struktur Repository

```text
.
├── setup.gs             # Inisialisasi & Safe Migration Google Sheets + Drive + Trigger
├── code.gs              # Backend Controller & API Google Apps Script
├── index.html           # Antarmuka SPA Google Apps Script (google.script.run)
├── public/
│   ├── config.js        # Konfigurasi URL /exec Web App GAS untuk Vercel
│   └── index.html       # Pembungkus Full-Screen Iframe untuk Vercel
├── vercel.json          # Pengaturan outputDirectory "public" & routing Vercel
├── package.json         # Metadata proyek statis Vercel
├── .gitignore           # Filter file untuk GitHub
├── prd.md               # Blueprint & Master Context sistem
└── ZettBOT.md           # Gateway dokumentasi arsitektur
```

> **Catatan Keamanan:** Berkat pengaturan `"outputDirectory": "public"` pada `vercel.json`, Vercel **hanya menyajikan isi folder `public/`** ke publik sehingga file `setup.gs` dan `code.gs` di root repository tidak ikut terbuka sebagai file statis.

---

## Langkah 1: Deploy Backend & UI di Google Apps Script
1. Buat Google Sheets baru, lalu buka **Extensions > Apps Script**.
2. Salin isi `code.gs`, `setup.gs`, dan `index.html` (dari folder root) ke editor Apps Script.
3. Jalankan fungsi **`setupDatabase`** di `setup.gs` satu kali untuk membentuk seluruh tab (`USERS`, `PAKET`, `PROSPEK`, `PAYOUT`, `SETTINGS`, `JADWAL`, `JAMAAHDETAIL`), folder Drive, dan trigger harian.
4. Pastikan file logo Google Drive (`1r4g0UZ4AhZx52QXRER4dfvn-VZ3h_9Yg`) disetel aksesnya **Anyone with the link — Viewer**.
5. Klik **Deploy > New deployment > Web app** (**Execute as: Me**, **Who has access: Anyone**), lalu salin **Web App URL** (`/exec`).

---

## Langkah 2: Pasang URL ke Pembungkus Vercel
Buka file `public/config.js` lalu ganti nilai `gasWebAppUrl` dengan URL `/exec` dari langkah di atas:

```javascript
gasWebAppUrl: 'https://script.google.com/macros/s/AKfycb.../exec'
```

---

## Langkah 3: Upload ke GitHub
Jalankan perintah berikut di terminal folder proyek ini:

```bash
git init
git add .
git commit -m "Initial commit Tim Khidmat Latifa + Pembungkus Vercel"
git branch -M main
git remote add origin https://github.com/USERNAME_ANDA/tim-khidmat-latifa.git
git push -u origin main
```

---

## Langkah 4: Hubungkan & Deploy di Vercel
1. Masuk ke [vercel.com](https://vercel.com) menggunakan akun GitHub Anda.
2. Klik **Add New... > Project**, lalu pilih repository `tim-khidmat-latifa`.
3. Biarkan pengaturan build default (Vercel otomatis membaca `vercel.json` dan menyajikan folder `public/`).
4. Klik **Deploy**. Setelah selesai, aplikasi dapat langsung dibuka melalui domain `.vercel.app` Anda!
