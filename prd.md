# Product Requirements Document (PRD): Tim Khidmat Latifa

> **Status Dokumen:** Disetujui & Diimplementasikan (`ACTIVE`)  
> **Arsitek Sistem:** ZettBOT by Zettbos  
> **Target Implementasi:** Google Apps Script (Web App Monolith 3 Berkas: `setup.gs`, `code.gs`, `index.html`), Google Sheets, Google Drive

---

# ZONA ATAS: SPESIFIKASI KEBUTUHAN PRODUK (BLUEPRINT AWAL)

## 1. Nama Projek & Problem Statement
- **Nama Aplikasi:** **Tim Khidmat Latifa**
- **Latar Belakang & Masalah yang Diselesaikan:**
  Biro perjalanan Umrah, Haji Khusus, Tour Halal, dan Tour Domestik (**Latifa Travel**) membutuhkan sistem manajemen *affiliator* / agen rujukan yang terpusat, transparan, dan anti-kecurangan. Sebelumnya, pencatatan prospek jamaah rawan duplikasi klaim antar-agen, perhitungan komisi bisa berubah ketika harga paket berubah, serta bukti persetujuan kode etik dan bukti transfer pencairan komisi belum terdokumentasi rapi.
- **Solusi:**
  Aplikasi web SPA serverless berbasis **Google Apps Script** dengan database **Google Sheets** dan penyimpanan dokumen/bukti transfer di **Google Drive**, dilengkapi sistem penguncian tarif komisi historis (*rate locking*), pengecekan duplikasi 30 hari berbasis nomor WhatsApp ternormalisasi, pencatatan persetujuan S&K bertimestamp, serta manajemen *payout* dengan unggah bukti transfer otomatis.

---

## 2. Peran Pengguna (User Roles)
1. **Affiliator (Anggota Tim Khidmat):**
   - Mendaftar akun baru dan wajib menyetujui pop-up Syarat & Ketentuan (S&K).
   - Login ke Dashboard Affiliator.
   - Menginput data calon jamaah/peserta beserta paket yang diminati.
   - Memantau status prospek (*Menunggu Follow-up*, *Prospek Aktif*, *Sudah DP*, *Lunas*, *Dibatalkan*, *Ditolak*, *Kedaluwarsa*).
   - Melihat katalog paket aktif, menyalin teks promosi ke clipboard, membuka/mengunduh brosur, serta membuka chat WhatsApp cepat (*Follow-up* jamaah).
   - Memantau ringkasan komisi dan riwayat pencairan komisi beserta link bukti transfer.
2. **Admin (Pengelola Travel Latifa):**
   - Login ke Dashboard Admin.
   - Memantau statistik keseluruhan, *Top 5 Affiliator*, dan melakukan ekspor laporan prospek & payout ke file CSV/Excel.
   - Memverifikasi dan memperbarui status prospek jamaah serta mencatat alasan/catatan admin.
   - Menjalankan pengecekan masa kedaluwarsa prospek (> 30 hari belum DP) secara manual (selain trigger otomatis harian).
   - Memproses pencairan komisi (*Payout*) untuk prospek yang memenuhi syarat (*Sudah DP* / *Lunas* dan belum pernah cair) disertai unggah gambar bukti transfer ke Google Drive.
   - Mengelola katalog paket & skema komisi (`FLAT` atau `PERSEN`) serta mengelola status aktif/nonaktif akun Affiliator.

---

## 3. Arsitektur & Lingkungan Kerja
- **Pola Arsitektur:** **Monolith 3 Berkas Utama** sesuai kebutuhan deployment cepat di Google Apps Script:
  1. `setup.gs`: Inisialisasi database Google Sheets secara idempoten (*Safe Migration*), pembentukan folder Google Drive `"Tim Khidmat Latifa - Bukti Transfer"`, pengisian data awal bersyarat, serta instalasi *Time-Driven Trigger* harian untuk kedaluwarsa prospek.
  2. `code.gs`: Backend controller (`doGet`), manajemen autentikasi & sesi token (`CacheService` + SHA-256 salted hash), API CRUD, validasi anti-fraud, pencarian/filter/paginasi sisi server, generator ID sekuensial (`LockService`), dan upload gambar Base64 ke Google Drive.
  3. `index.html`: Antarmuka SPA responsif (HTML5 + Tailwind CSS CDN + Google Fonts Plus Jakarta Sans + Vanilla JS + ikon SVG tajam), dilengkapi *in-memory caching* antar-tab, kompresi gambar klien (< 1 MB), loading overlay, dan toast notification.
- **Target Perangkat (Viewport):** Responsif penuh untuk **Mobile (HP) & Desktop (PC/Laptop)**.
  - Desktop: Sidebar kiri + area konten lebar dengan Grid KPI 2–3 kolom.
  - Mobile: Navigasi bawah ringkas untuk menu utama + tombol **"Lainnya"** di sisi kanan untuk menampilkan menu tambahan secara rapi.

---

## 4. Alur Kerja Aplikasi (User Flow)
1. **Pendaftaran & Persetujuan S&K (Affiliator Baru):**
   - Pengguna mengisi form registrasi (Nama Lengkap, No. WA, Email, Alamat, Nama Bank, No. Rekening, Atas Nama Rekening, Password).
   - Klik **"Daftar Sekarang"** → Muncul **Modal Syarat & Ketentuan Tim Khidmat Latifa**.
   - Checkbox persetujuan wajib dicentang agar tombol **"Setuju & Buat Akun"** aktif.
   - Backend memvalidasi duplikasi email/WA, melakukan normalisasi nomor WA (`62...`), membuat hash password SHA-256 dengan salt, membuat ID berurutan (`USR-YYYYMM-XXX`), lalu menyimpan user beserta `status_persetujuan = "SETUJU"` dan `waktu_persetujuan`.
2. **Login & Manajemen Sesi:**
   - Pengguna masuk memakai **Email atau No. WA** + **Password**.
   - Backend memverifikasi hash password & status akun `AKTIF`, menerbitkan `sessionToken` acak (disimpan di `CacheService` dengan TTL 6 jam), dan mengembalikan profil pengguna + token ke frontend untuk setiap panggilan API berikutnya.
3. **Input Calon Jamaah (Affiliator):**
   - Memilih paket aktif (sistem menampilkan preview harga & estimasi komisi), mengisi Nama Jamaah, No. WA, NIK (opsional), Jumlah Pax, Rencana Keberangkatan, dan Catatan.
   - Backend mengunci `LockService`, menormalisasi `no_wa_jamaah`, mengecek duplikasi 30 hari terakhir pada prospek yang masih aktif (`Menunggu Follow-up`, `Prospek Aktif`, `Sudah DP`, `Lunas`), menghitung & mengunci `harga_satuan_lock` dan `total_komisi_lock`, lalu menyimpan dengan ID `PRS-YYYYMM-XXX`.
4. **Verifikasi Prospek & Trigger Kedaluwarsa (Admin & Sistem):**
   - Admin memperbarui status prospek (*Menunggu Follow-up* → *Prospek Aktif* → *Sudah DP* → *Lunas*, atau *Dibatalkan* / *Ditolak*).
   - Jika status diubah ke *Sudah DP* atau *Lunas* dan `status_komisi` masih `PENDING`, sistem otomatis mengubah `status_komisi` menjadi `SIAP_CAIR`. Jika sudah `SUDAH_CAIR`, status komisi tetap `SUDAH_CAIR` (komisi hanya cair 1x per prospek).
   - Setiap hari pukul 01.00 (via trigger `expireOldProspects`) atau saat Admin menekan tombol **"Cek Prospek Kedaluwarsa"**, prospek berstatus *Menunggu Follow-up* / *Prospek Aktif* yang berumur > 30 hari otomatis ditandai *Dibatalkan* dengan catatan sistem kedaluwarsa.
5. **Pencairan Komisi / Payout (Admin):**
   - Admin membuka daftar komisi berstatus `SIAP_CAIR`.
   - Admin memilih prospek, mengunggah foto bukti transfer (otomatis dikompres di browser menjadi JPEG < 1 MB sebelum dikirim sebagai Base64), dan mengisi catatan transfer.
   - Backend menyimpan file gambar ke folder Drive `"Tim Khidmat Latifa - Bukti Transfer"`, mengatur izin file `ANYONE_WITH_LINK` (`VIEW`), mencatat transaksi ke Sheet `PAYOUT` (`PAY-YYYYMM-XXX`), dan mengubah `status_komisi` di `PROSPEK` menjadi `SUDAH_CAIR`.
   - Affiliator dan Admin dapat langsung klik **Chat WA** dengan template pesan notifikasi pencairan komisi.

---

## 5. Desain Basis Data (Google Sheets)

> **Catatan Standar Penamaan:** Seluruh nama Sheet/Tab bebas karakter underscore (`_`) dan menggunakan huruf kapital satu kata (`USERS`, `PAKET`, `PROSPEK`, `PAYOUT`, `SETTINGS`). Pembacaan data di backend wajib berbasis indeks kolom konstan (`COL_*`).

### 1) Sheet `USERS`
| Indeks | Nama Kolom | Tipe Data | Keterangan & Contoh Isi |
| :--- | :--- | :--- | :--- |
| 0 (A) | `id_user` | String | ID sekuensial unik (`USR-202612-001`) |
| 1 (B) | `nama` | String | Nama lengkap (`H. Ahmad Fauzi`) |
| 2 (C) | `no_wa` | String | Nomor WA ternormalisasi (`6281234567890`) |
| 3 (D) | `email` | String | Email huruf kecil (`admin@latifa.id`) |
| 4 (E) | `password` | String | Format `salt:sha256_hash` |
| 5 (F) | `role` | String | `ADMIN` atau `AFFILIATOR` |
| 6 (G) | `alamat` | String | Kota/domisili (`Bandung, Jawa Barat`) |
| 7 (H) | `nama_bank` | String | Nama bank rekening (`BSI`, `BCA`, `Mandiri`) |
| 8 (I) | `no_rekening` | String | Nomor rekening (`7123456789`) |
| 9 (J) | `atas_nama_rek` | String | Nama pemilik rekening |
| 10 (K) | `status_akun` | String | `AKTIF` atau `NONAKTIF` |
| 11 (L) | `status_persetujuan` | String | `SETUJU` |
| 12 (M) | `waktu_persetujuan` | String | Timestamp ISO/WIB (`2026-12-17 12:00:00`) |
| 13 (N) | `created_at` | String | Timestamp pembuatan akun |

### 2) Sheet `PAKET`
| Indeks | Nama Kolom | Tipe Data | Keterangan & Contoh Isi |
| :--- | :--- | :--- | :--- |
| 0 (A) | `id_paket` | String | ID sekuensial unik (`PKT-202612-001`) |
| 1 (B) | `kategori` | String | `UMRAH`, `HAJI`, `TOUR_HALAL`, `TOUR_DOMESTIK` |
| 2 (C) | `nama_paket` | String | Nama paket (`Umrah Awal Tahun 9 Hari`) |
| 3 (D) | `harga_paket` | Number | Harga per pax (`28500000`) |
| 4 (E) | `tipe_komisi` | String | `FLAT` atau `PERSEN` |
| 5 (F) | `nilai_komisi` | Number | Nominal per pax jika FLAT (`1000000`) atau persen (`5`) |
| 6 (G) | `deskripsi_fasilitas` | String | Ringkasan hotel, maskapai, muthawif |
| 7 (H) | `link_brosur` | String | URL Google Drive / brosur paket |
| 8 (I) | `teks_promosi` | String | Copywriting siap salin untuk WA/IG |
| 9 (J) | `status_paket` | String | `AKTIF` atau `NONAKTIF` |

### 3) Sheet `PROSPEK`
| Indeks | Nama Kolom | Tipe Data | Keterangan & Contoh Isi |
| :--- | :--- | :--- | :--- |
| 0 (A) | `id_prospek` | String | ID sekuensial unik (`PRS-202612-001`) |
| 1 (B) | `id_affiliator` | String | Relasi ke `USERS.id_user` |
| 2 (C) | `nama_affiliator` | String | Snapshot nama affiliator |
| 3 (D) | `id_paket` | String | Relasi ke `PAKET.id_paket` |
| 4 (E) | `nama_paket` | String | Snapshot nama paket |
| 5 (F) | `nama_jamaah` | String | Nama calon jamaah/peserta |
| 6 (G) | `no_wa_jamaah` | String | Nomor WA ternormalisasi (`628...`) |
| 7 (H) | `jumlah_pax` | Number | Jumlah peserta (`2`) |
| 8 (I) | `rencana_berangkat` | String | Bulan/tahun keberangkatan (`2027-02`) |
| 9 (J) | `harga_satuan_lock` | Number | Harga paket terkunci saat submit |
| 10 (K) | `total_komisi_lock` | Number | Total komisi terkunci saat submit |
| 11 (L) | `status_prospek` | String | `Menunggu Follow-up`, `Prospek Aktif`, `Sudah DP`, `Lunas`, `Dibatalkan`, `Ditolak` |
| 12 (M) | `status_komisi` | String | `PENDING`, `SIAP_CAIR`, `SUDAH_CAIR` |
| 13 (N) | `catatan_affiliator` | String | Catatan tambahan dari affiliator |
| 14 (O) | `catatan_admin` | String | Catatan/alasan penolakan/info kedaluwarsa |
| 15 (P) | `created_at` | String | Timestamp input prospek |
| 16 (Q) | `updated_at` | String | Timestamp update terakhir |
| 17 (R) | `nik` | String | NIK calon jamaah (opsional, 16 digit atau kosong) |

### 4) Sheet `PAYOUT`
| Indeks | Nama Kolom | Tipe Data | Keterangan & Contoh Isi |
| :--- | :--- | :--- | :--- |
| 0 (A) | `id_payout` | String | ID sekuensial unik (`PAY-202612-001`) |
| 1 (B) | `id_prospek` | String | Relasi ke `PROSPEK.id_prospek` |
| 2 (C) | `id_affiliator` | String | Relasi ke `USERS.id_user` |
| 3 (D) | `nama_affiliator` | String | Nama penerima transfer |
| 4 (E) | `nominal_dibayar` | Number | Nominal komisi yang dicairkan |
| 5 (F) | `bank_tujuan` | String | Nama bank tujuan |
| 6 (G) | `no_rekening` | String | Nomor rekening tujuan |
| 7 (H) | `tanggal_transfer` | String | Tanggal/waktu pencairan |
| 8 (I) | `url_bukti_transfer` | String | URL file bukti di Google Drive |
| 9 (J) | `catatan` | String | Catatan admin saat transfer |

### 5) Sheet `SETTINGS`
| Indeks | Nama Kolom | Tipe Data | Keterangan & Contoh Isi |
| :--- | :--- | :--- | :--- |
| 0 (A) | `key` | String | `FOLDER_BUKTI_ID`, `DUPLICATE_WINDOW_DAYS`, `NAMA_TRAVEL`, `WA_ADMIN` |
| 1 (B) | `value` | String | Nilai konfigurasi (contoh: `30`, `Tim Khidmat Latifa`) |
| 2 (C) | `keterangan` | String | Penjelasan setting |

---

## 6. Aturan Validasi & Logika Khusus
1. **Normalisasi Nomor WhatsApp:** Input nomor diawali `08...`, `+628...`, `628...`, atau mengandung spasi/tanda hubung otomatis dibersihkan dan dinormalisasi menjadi format `62...` sebelum disimpan dan sebelum pengecekan duplikasi.
2. **Cek Duplikasi Otomatis (30 Hari):**
   - Sebelum menyimpan prospek baru, backend memeriksa Sheet `PROSPEK`. Jika `no_wa_jamaah` ternormalisasi sudah terdaftar dalam `DUPLICATE_WINDOW_DAYS` (30 hari) terakhir dengan status selain `Dibatalkan` dan `Ditolak`, input ditolak dengan pesan informatif.
3. **Rate Locking (Penguncian Komisi Historis):**
   - `harga_satuan_lock = paket.harga_paket`
   - Jika `tipe_komisi === 'FLAT'`: `total_komisi_lock = nilai_komisi * jumlah_pax`
   - Jika `tipe_komisi === 'PERSEN'`: `total_komisi_lock = Math.round((harga_paket * jumlah_pax) * (nilai_komisi / 100))`
   - Nilai ini disimpan permanen di baris `PROSPEK` sehingga perubahan tarif paket di masa depan tidak memengaruhi prospek lama.
4. **Komisi Cair 1x Per Prospek:**
   - Status komisi berubah dari `PENDING` → `SIAP_CAIR` saat `status_prospek` menjadi `Sudah DP` atau `Lunas`.
   - Setelah *payout* diproses, `status_komisi` menjadi `SUDAH_CAIR`. Jika Admin kelak mengubah status prospek dari `Sudah DP` menjadi `Lunas`, `status_komisi` tetap `SUDAH_CAIR` (tidak masuk antrean pencairan lagi).
   - Jika prospek berstatus `Dibatalkan` atau `Ditolak` sebelum cair, `status_komisi` dikembalikan menjadi `PENDING` (atau tidak dapat dicairkan).
5. **Kedaluwarsa Prospek 30 Hari (Otomatis + Manual):**
   - Prospek dengan status `Menunggu Follow-up` atau `Prospek Aktif` yang `created_at`-nya sudah melewati 30 hari otomatis diubah ke `Dibatalkan` dengan catatan `[Sistem] Kedaluwarsa otomatis (>30 hari belum DP)`.
   - Dijalankan otomatis melalui trigger harian `expireOldProspects()` dan dapat dipicu manual dari Dashboard Admin.
6. **Keamanan & Autentikasi:**
   - Password di-hash menggunakan `SHA-256` dengan random salt per user.
   - Setiap login menghasilkan `sessionToken` 32-byte yang disimpan di `CacheService` (dan divalidasi di setiap request API mutasi/pembacaan data sensitif untuk mencegah manipulasi role/ID dari browser).
7. **Pencarian, Filter & Paginasi Backend + In-Memory Cache Frontend:**
   - Daftar Prospek, Katalog Paket, Payout, dan Anggota mendukung parameter `search`, `status`, `page`, dan `pageSize` di `code.gs`.
   - Di frontend, hasil tiap menu disimpan dalam cache memori agar perpindahan tab terasa instan tanpa loading ulang berulang, dilengkapi tombol **Refresh Data**.
8. **Upload Bukti Transfer Aman Payload:**
   - File gambar yang dipilih Admin otomatis diubah ukurannya di browser via HTML5 `<canvas>` menjadi JPEG maksimal lebar 1280px & kualitas 0.75 (< 1 MB) agar stabil dikirim via `google.script.run`.
   - Backend menyimpan file ke folder Drive `"Tim Khidmat Latifa - Bukti Transfer"` dan menyetel akses `ANYONE_WITH_LINK` (`VIEW`) agar Affiliator dapat langsung melihat bukti transfer.

---

## 7. Rencana Antarmuka (UI/UX Plan)
- **Tema & Estetika (Clean & Modern Anti-AI):**
  - Mode terang (*Light Mode*), latar `#F8FAFC`, kartu putih `#FFFFFF` dengan border halus `#E2E8F0` dan *soft shadow*.
  - Warna utama: Emerald `#059669` (aksi utama/badge positif), Deep Slate `#0F172A` (sidebar/tipografi tegas), Amber `#D97706` (badge komisi/VIP).
  - Font: `Plus Jakarta Sans` (Google Fonts). Seluruh ikon memakai **SVG inline minimalis** yang seragam.
- **Halaman Autentikasi (`Auth View`):**
  - Tab **Masuk** (Email / No. WA + Password + info demo akun awal) dan Tab **Daftar Affiliator** (Form lengkap + Pop-Up Modal Syarat & Ketentuan dengan checkbox wajib).
- **Dashboard Affiliator:**
  - **Ringkasan & Prospek:** Grid KPI 2x2 / 4 kolom kompak, Form Input Calon Jamaah (preview komisi real-time), Tabel Riwayat Prospek (pencarian, filter status, paginasi, tombol Chat WA jamaah, fluid typography anti-ellipsis).
  - **Katalog & Promosi:** Kartu paket dengan badge kategori, nilai komisi, tombol **Salin Teks Promosi**, dan **Lihat Brosur**.
  - **Riwayat Komisi:** Daftar komisi yang sudah cair lengkap dengan tombol **Lihat Bukti Transfer**.
- **Dashboard Admin:**
  - **Ringkasan & Leaderboard:** Grid KPI 4 kolom, daftar **Top 5 Affiliator**, tombol **Cek Kedaluwarsa 30 Hari**, dan tombol **Export CSV** (Prospek & Payout).
  - **Verifikasi Prospek:** Tabel paginasi dengan filter status/affiliator/pencarian, modal edit status & catatan admin, tombol Chat WA.
  - **Pencairan Komisi (Payout):** Antrean komisi `SIAP_CAIR` + riwayat `SUDAH_CAIR`, modal upload bukti transfer (dengan kompresi otomatis & preview gambar), tombol kirim notifikasi WA ke Affiliator.
  - **Kelola Paket:** Daftar paket + modal Tambah/Edit paket (`FLAT` / `PERSEN`) + toggle aktif/nonaktif.
  - **Anggota Tim:** Daftar affiliator, status S&K + timestamp persetujuan, data bank, dan tombol Aktifkan/Nonaktifkan akun.

---

## 8. Kriteria Pengujian
- [ ] `setupDatabase()` dijalankan berulang kali tidak menghapus data yang sudah ada (*Safe Migration*).
- [ ] Registrasi tidak bisa diselesaikan sebelum checkbox S&K dicentang; `SETUJU` dan timestamp tersimpan di `USERS`.
- [ ] Input jamaah dengan nomor WA sama (`0812...` vs `+62812...`) dalam 30 hari ditolak oleh backend.
- [ ] Perubahan tarif komisi pada `PAKET` tidak mengubah `total_komisi_lock` pada transaksi `PROSPEK` lama.
- [ ] Prospek yang sudah dibayar saat status `Sudah DP` tetap berstatus `SUDAH_CAIR` saat diubah menjadi `Lunas` (tidak cair dua kali).
- [ ] Upload bukti transfer di Payout tersimpan di folder Google Drive dan link-nya bisa dibuka oleh Affiliator.
- [ ] Export CSV mengunduh laporan rapi dan tombol Chat WA membuka `https://wa.me/...` dengan pesan terisi otomatis.

---

# ZONA BAWAH: MASTER CONTEXT & LOGIKA SISTEM TERKINI (LIVING CONTEXT)

## A. Status Arsitektur & Lingkungan Aktif
- **Mode:** Google Apps Script Web App Monolith (`setup.gs`, `code.gs`, `index.html`) + Pembungkus GitHub & Vercel (`public/index.html`, `public/config.js`, `vercel.json`, `package.json`, `.gitignore`, `README.md`) — **Sudah dibuat & siap deploy**.
- **Database:** Google Sheets (7 tab tanpa underscore: `USERS`, `PAKET`, `PROSPEK`, `PAYOUT`, `SETTINGS`, `JADWAL`, `JAMAAHDETAIL`).
- **Storage:** Google Drive folder `"Tim Khidmat Latifa - Bukti Transfer"` (`FOLDER_BUKTI_ID`) dan `"Tim Khidmat Latifa - Dokumen Jamaah"` (`FOLDER_DOKUMEN_ID`).
- **Tema & Logo:** Palet utama `#146FB8` + Emerald `#059669` + Cyan `#0891B2`; Logo resmi Google Drive (`1r4g0UZ4AhZx52QXRER4dfvn-VZ3h_9Yg`) dinamis via `SETTINGS`.

## B. Pemetaan Indeks Kolom Aktif (0-Based Column Mapping)
- **`USERS`:** `ID:0, NAMA:1, NO_WA:2, EMAIL:3, PASSWORD:4, ROLE:5, ALAMAT:6, NAMA_BANK:7, NO_REK:8, ATAS_NAMA:9, STATUS_AKUN:10, STATUS_PERSETUJUAN:11, WAKTU_PERSETUJUAN:12, CREATED_AT:13`
- **`PAKET`:** `ID:0, KATEGORI:1, NAMA:2, HARGA:3, TIPE_KOMISI:4, NILAI_KOMISI:5, DESKRIPSI:6, LINK_BROSUR:7, TEKS_PROMOSI:8, STATUS:9`
- **`PROSPEK`:** `ID:0, ID_AFF:1, NAMA_AFF:2, ID_PAKET:3, NAMA_PAKET:4, NAMA_JAMAAH:5, NO_WA:6, PAX:7, BERANGKAT:8, HARGA_LOCK:9, KOMISI_LOCK:10, STATUS_PROSPEK:11, STATUS_KOMISI:12, CATATAN_AFF:13, CATATAN_ADMIN:14, CREATED_AT:15, UPDATED_AT:16, NIK:17, ID_JADWAL:18, JADWAL_LABEL:19`
- **`PAYOUT`:** `ID:0, ID_PROSPEK:1, ID_AFF:2, NAMA_AFF:3, NOMINAL:4, BANK:5, NO_REK:6, TGL_TRANSFER:7, URL_BUKTI:8, CATATAN:9`
- **`SETTINGS`:** `KEY:0, VALUE:1, KETERANGAN:2`
- **`JADWAL`:** `ID:0, ID_PAKET:1, NAMA_PAKET:2, TGL_BERANGKAT:3, KUOTA_SEAT:4, KETERANGAN:5, STATUS:6, CREATED_AT:7`
- **`JAMAAHDETAIL`:** `ID:0, ID_PROSPEK:1, URUTAN_PAX:2, NAMA_LENGKAP:3, NIK:4, NO_WA:5, JENIS_KELAMIN:6, URL_KTP:7, URL_KK:8, URL_PASPOR:9, URL_LAIN:10, STATUS_DOKUMEN:11, UPDATED_AT:12`

## C. Logika Bisnis & Formula Hitung Berlaku
- **ID Generator:** `PREFIX-YYYYMM-XXX` (`USR`, `PKT`, `PRS`, `PAY`, `JDW`, `JMH`) berbasis `MAX + 1` per periode bulan di bawah `LockService`.
- **Komisi Terkunci:** `FLAT` = `nilai_komisi * jumlah_pax`; `PERSEN` = `Math.round(harga_paket * jumlah_pax * nilai_komisi / 100)`.
- **Anti-Duplikasi WA:** Normalisasi ke awalan `62` + cek rentang `DUPLICATE_WINDOW_DAYS` (30 hari) untuk status prospek aktif.
- **Payout:** Maksimal 1x pencairan per prospek (`PENDING` → `SIAP_CAIR` → `SUDAH_CAIR`).
- **Detail Jamaah & Dokumen Susulan:** Tiap pax memiliki 4 slot dokumen terpisah (`KTP`, `KK`, `PASPOR`, `LAIN`) yang dapat diunggah belakangan; status dokumen `BELUM_LENGKAP`, `SEBAGIAN`, atau `LENGKAP` (ketika KTP, KK, dan Paspor terisi).
- **Resume Kuota & Top 10:** Kuota terisi pada jadwal `JADWAL` dihitung dari total `jumlah_pax` prospek berstatus `Sudah DP` dan `Lunas`; menu dapat diakses Admin & Affiliator bersama peringkat 10 besar anggota dengan pendaftaran jamaah terbanyak.
- **Setting Admin:** Pengaturan identitas perusahaan, logo, WA admin & CS, teks S&K pendaftaran (`TERMS_JSON`), role user, reset password, dan jadwal keberangkatan terkelola dari UI.

## D. Log Pembaruan Resmi
- `v1.0.0` (Active): Implementasi lengkap `setup.gs`, `code.gs`, dan `index.html` beserta Safe Migration, SHA-256 + Session Token, Rate Locking, Anti-Duplikasi WA 30 Hari, Payout 1x + Kompresi Gambar Drive, Export CSV, dan Chat WA Instan.
- `v1.1.0` (Active): Logo Google Drive resmi, perubahan tema warna `#146FB8` + Emerald + Cyan, Menu Setting Admin (Identitas/WA, Teks Pendaftaran, Role/Reset Password, Jadwal Keberangkatan), Form Identitas Per-Pax + 4 Slot Dokumen Susulan (`JAMAAHDETAIL`), serta Menu Resume Kuota Keberangkatan & Top 10 Anggota untuk Admin dan Affiliator.
- `v1.2.0` (Active): Pembungkus GitHub & Vercel (`public/index.html`, `public/config.js`, `vercel.json`, `package.json`, `.gitignore`, `README.md`) menggunakan full-screen iframe wrapper dengan `outputDirectory: "public"` agar file GAS root tetap aman.
- `v1.2.1` (Active): Pembaruan ID logo resmi Google Drive ke `1r4g0UZ4AhZx52QXRER4dfvn-VZ3h_9Yg` di seluruh file GAS dan pembungkus Vercel.
- `v1.2.2` (Active): Mengubah nama aplikasi resmi menjadi **"Tim Khidmat Latifa"** di seluruh file GAS/UI/Settings dan memasang URL `/exec` GAS aktif di `public/config.js`.
