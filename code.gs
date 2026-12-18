/**
 * ============================================================================
 * TIM KHIDMAT LATIFA - BACKEND CONTROLLER & API (code.gs)
 * ============================================================================
 * Standar Arsitektur:
 * - Index-Based Column Mapping (COL_*) kebal terhadap perubahan nama header.
 * - Salted SHA-256 Password Hashing + Server-Side Session Token (CacheService).
 * - Penomoran ID sekuensial PREFIX-YYYYMM-XXX berbasis MAX+1 dengan LockService.
 * - Anti-Fraud: Normalisasi WA (62...), Cek Duplikasi 30 Hari, Rate Locking,
 *   Komisi 1x Pencairan per Prospek, dan Kedaluwarsa Otomatis > 30 Hari.
 * - Multi-Pax Identitas Jamaah + Upload Dokumen Susulan (4 Slot Terpisah).
 * - Setting Admin Lengkap + Jadwal Keberangkatan Terpisah + Resume Kuota & Top 10.
 * ============================================================================
 */

var COL_USER = {
  ID: 0,
  NAMA: 1,
  NO_WA: 2,
  EMAIL: 3,
  PASSWORD: 4,
  ROLE: 5,
  ALAMAT: 6,
  NAMA_BANK: 7,
  NO_REK: 8,
  ATAS_NAMA: 9,
  STATUS_AKUN: 10,
  STATUS_PERSETUJUAN: 11,
  WAKTU_PERSETUJUAN: 12,
  CREATED_AT: 13
};

var COL_PAKET = {
  ID: 0,
  KATEGORI: 1,
  NAMA: 2,
  HARGA: 3,
  TIPE_KOMISI: 4,
  NILAI_KOMISI: 5,
  DESKRIPSI: 6,
  LINK_BROSUR: 7,
  TEKS_PROMOSI: 8,
  STATUS: 9
};

var COL_PROSPEK = {
  ID: 0,
  ID_AFF: 1,
  NAMA_AFF: 2,
  ID_PAKET: 3,
  NAMA_PAKET: 4,
  NAMA_JAMAAH: 5,
  NO_WA: 6,
  PAX: 7,
  BERANGKAT: 8,
  HARGA_LOCK: 9,
  KOMISI_LOCK: 10,
  STATUS_PROSPEK: 11,
  STATUS_KOMISI: 12,
  CATATAN_AFF: 13,
  CATATAN_ADMIN: 14,
  CREATED_AT: 15,
  UPDATED_AT: 16,
  NIK: 17,
  ID_JADWAL: 18,
  JADWAL_LABEL: 19
};

var COL_PAYOUT = {
  ID: 0,
  ID_PROSPEK: 1,
  ID_AFF: 2,
  NAMA_AFF: 3,
  NOMINAL: 4,
  BANK: 5,
  NO_REK: 6,
  TGL_TRANSFER: 7,
  URL_BUKTI: 8,
  CATATAN: 9
};

var COL_SETTINGS = {
  KEY: 0,
  VALUE: 1,
  KETERANGAN: 2
};

var COL_JADWAL = {
  ID: 0,
  ID_PAKET: 1,
  NAMA_PAKET: 2,
  TGL_BERANGKAT: 3,
  KUOTA_SEAT: 4,
  KETERANGAN: 5,
  STATUS: 6,
  CREATED_AT: 7
};

var COL_JAMAAH = {
  ID: 0,
  ID_PROSPEK: 1,
  URUTAN_PAX: 2,
  NAMA_LENGKAP: 3,
  NIK: 4,
  NO_WA: 5,
  JENIS_KELAMIN: 6,
  URL_KTP: 7,
  URL_KK: 8,
  URL_PASPOR: 9,
  URL_LAIN: 10,
  STATUS_DOKUMEN: 11,
  UPDATED_AT: 12
};

var SESSION_TTL_SECONDS = 21600; // 6 jam

/**
 * Entry point Web App Google Apps Script.
 */
function doGet(e) {
  return HtmlService.createTemplateFromFile('index')
    .evaluate()
    .setTitle('Tim Khidmat Latifa - Sistem Affiliator Umrah, Tour & Travel')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
}

/* ============================================================================
 * HELPER UMUM, KEAMANAN & DATABASE
 * ============================================================================ */

function resp_(success, message, data) {
  return {
    success: Boolean(success),
    message: String(message || ''),
    data: data === undefined ? null : data
  };
}

function getSs_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Spreadsheet database tidak ditemukan.');
  }
  return ss;
}

function getSheetRows_(ss, sheetName) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error('Sheet "' + sheetName + '" belum dibuat. Jalankan setupDatabase() di setup.gs terlebih dahulu.');
  }
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) {
    return { sheet: sheet, rows: [] };
  }
  var rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  return { sheet: sheet, rows: rows };
}

function nowStr_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

function ymStr_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMM');
}

function formatDateVal_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  }
  return String(val);
}

function formatYmdVal_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return String(val);
}

function parseDateSafe_(val) {
  if (!val) return null;
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return val;
  }
  var str = String(val).trim();
  if (!str) return null;
  var isoLike = str.replace(' ', 'T');
  if (isoLike.indexOf('T') !== -1 && isoLike.indexOf('+') === -1 && isoLike.indexOf('Z') === -1) {
    isoLike += '+07:00';
  }
  var parsed = new Date(isoLike);
  if (!isNaN(parsed.getTime())) {
    return parsed;
  }
  var fallback = new Date(str);
  return isNaN(fallback.getTime()) ? null : fallback;
}

function sanitizeText_(val) {
  var s = String(val === null || val === undefined ? '' : val).trim();
  if (!s) return '';
  var firstChar = s.charAt(0);
  if (firstChar === '=' || firstChar === '+' || firstChar === '-' || firstChar === '@') {
    s = "'" + s;
  }
  return s;
}

function normalizePhone_(raw) {
  var digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.indexOf('0062') === 0) {
    digits = '62' + digits.substring(4);
  } else if (digits.indexOf('0') === 0) {
    digits = '62' + digits.substring(1);
  } else if (digits.indexOf('8') === 0) {
    digits = '62' + digits;
  }
  return digits;
}

function isValidEmail_(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function hashPassword_(plainText) {
  var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  var hex = sha256Hex_(salt + ':' + String(plainText));
  return salt + ':' + hex;
}

function verifyPassword_(plainText, storedValue) {
  var stored = String(storedValue || '').trim();
  if (!stored) return false;
  var parts = stored.split(':');
  if (parts.length !== 2) {
    return stored === String(plainText);
  }
  var salt = parts[0];
  var expectedHex = parts[1];
  var actualHex = sha256Hex_(salt + ':' + String(plainText));
  return actualHex === expectedHex;
}

function sha256Hex_(input) {
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    input,
    Utilities.Charset.UTF_8
  );
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var b = (digest[i] + 256) % 256;
    var h = b.toString(16);
    if (h.length === 1) h = '0' + h;
    hex += h;
  }
  return hex;
}

function extractDriveFileId_(urlOrId) {
  var s = String(urlOrId || '').trim();
  if (!s) return '';
  var matchD = s.match(/\/d\/([a-zA-Z0-9_-]{15,})/);
  if (matchD && matchD[1]) return matchD[1];
  var matchId = s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
  if (matchId && matchId[1]) return matchId[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(s)) return s;
  return '';
}

function resolveLogoImageUrl_(urlOrId) {
  var s = String(urlOrId || '').trim();
  if (!s) {
    return 'https://drive.google.com/thumbnail?id=1r4g0UZ4AhZx52QXRER4dfvn-VZ3h_9Yg&sz=w500';
  }
  var driveId = extractDriveFileId_(s);
  if (driveId) {
    return 'https://drive.google.com/thumbnail?id=' + driveId + '&sz=w500';
  }
  return s;
}

function getDefaultTermsObj_() {
  return {
    judul: 'Kesepakatan Anggota Tim Khidmat Latifa',
    pembuka: 'Sebelum akun Anda dibuat, harap baca dan pahami seluruh ketentuan kemitraan Tim Khidmat Latifa berikut ini:',
    poin: [
      {
        judul: '1. Kode Etik Promosi & Larangan Overclaim',
        isi: 'Anggota wajib menyampaikan informasi harga, jadwal, maskapai, jarak hotel, dan fasilitas paket sesuai katalog resmi Tim Khidmat Latifa. Dilarang keras memberikan janji palsu, diskon fiktif, atau melakukan overclaim di luar materi resmi.'
      },
      {
        judul: '2. Mekanisme Klaim Jamaah & Aturan Anti-Duplikasi (30 Hari)',
        isi: 'Klaim calon jamaah berlaku berdasarkan nomor WhatsApp yang pertama kali tercatat di sistem. Nomor WhatsApp yang sama tidak dapat didaftarkan ulang oleh affiliator lain selama 30 hari kalender selama statusnya masih aktif. Jika dalam 30 hari tidak ada pembayaran DP, prospek otomatis kedaluwarsa.'
      },
      {
        judul: '3. Ketentuan Pencairan Komisi (Payout)',
        isi: 'Nilai komisi terkunci otomatis sesuai tarif paket saat prospek diinput. Komisi hanya berhak dicairkan 1 kali per prospek setelah Admin memverifikasi jamaah telah membayar DP atau Lunas ke rekening resmi perusahaan, dan ditransfer ke rekening terdaftar.'
      },
      {
        judul: '4. Menjaga Nama Baik Merek Tim Khidmat Latifa',
        isi: 'Anggota wajib menjaga adab bermuamalah, kerahasiaan data jamaah, serta nama baik merek Tim Khidmat Latifa. Pelanggaran berat dapat mengakibatkan penonaktifan akun oleh Admin.'
      }
    ]
  };
}

function getSettingsMap_(ss) {
  var res = getSheetRows_(ss, 'SETTINGS');
  var map = {};
  for (var i = 0; i < res.rows.length; i++) {
    var k = String(res.rows[i][COL_SETTINGS.KEY] || '').trim();
    if (k) {
      map[k] = String(res.rows[i][COL_SETTINGS.VALUE] || '').trim();
    }
  }
  return map;
}

function buildPublicSettingsObj_(settingsMap) {
  var logoRaw = settingsMap['LOGO_ID'] || '1r4g0UZ4AhZx52QXRER4dfvn-VZ3h_9Yg';
  var termsObj = getDefaultTermsObj_();
  if (settingsMap['TERMS_JSON']) {
    try {
      var parsed = JSON.parse(settingsMap['TERMS_JSON']);
      if (parsed && parsed.judul && parsed.poin && parsed.poin.length > 0) {
        termsObj = parsed;
      }
    } catch (e) {
      // Gunakan default jika JSON korup
    }
  }
  return {
    nama_travel: settingsMap['NAMA_TRAVEL'] || 'Tim Khidmat Latifa',
    deskripsi_perusahaan: settingsMap['DESKRIPSI_PERUSAHAAN'] || 'Portal Resmi Affiliator Umrah, Haji Khusus, Tour & Travel',
    alamat_perusahaan: settingsMap['ALAMAT_PERUSAHAAN'] || '',
    wa_admin: settingsMap['WA_ADMIN'] || '628111000222',
    wa_cs: settingsMap['WA_CS'] || '628111000333',
    duplicate_window_days: Number(settingsMap['DUPLICATE_WINDOW_DAYS'] || 30),
    logo_id: logoRaw,
    logo_url: resolveLogoImageUrl_(logoRaw),
    terms: termsObj
  };
}

function generateNextId_(rows, prefix, idColIndex) {
  var ym = ymStr_();
  var fullPrefix = prefix + '-' + ym + '-';
  var maxSeq = 0;

  for (var i = 0; i < rows.length; i++) {
    var idVal = String(rows[i][idColIndex] || '').trim();
    if (idVal.indexOf(fullPrefix) === 0) {
      var suffixStr = idVal.substring(fullPrefix.length);
      var num = parseInt(suffixStr, 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  var nextNum = maxSeq + 1;
  var padded = String(nextNum);
  while (padded.length < 3) {
    padded = '0' + padded;
  }
  return fullPrefix + padded;
}

function getOrCreateDriveFolder_(ss, settingKey, fallbackFolderName) {
  var settings = getSettingsMap_(ss);
  var folderId = settings[settingKey] || '';
  if (folderId) {
    try {
      var f = DriveApp.getFolderById(folderId);
      if (f && !f.isTrashed()) return f;
    } catch (e) {
      // Abaikan dan cari berdasarkan nama
    }
  }
  var folders = DriveApp.getFoldersByName(fallbackFolderName);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(fallbackFolderName);
  upsertSettingRow_(ss, settingKey, folder.getId(), 'ID Folder Google Drive ' + fallbackFolderName);
  return folder;
}

function upsertSettingRow_(ss, key, value, keterangan) {
  var res = getSheetRows_(ss, 'SETTINGS');
  for (var i = 0; i < res.rows.length; i++) {
    if (String(res.rows[i][COL_SETTINGS.KEY] || '').trim() === key) {
      res.sheet.getRange(i + 2, COL_SETTINGS.VALUE + 1).setValue(value);
      return;
    }
  }
  res.sheet.appendRow([key, value, keterangan || 'Pengaturan sistem']);
}

function createSession_(userRow) {
  var token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  var sessionObj = {
    id_user: String(userRow[COL_USER.ID]),
    role: String(userRow[COL_USER.ROLE])
  };
  CacheService.getScriptCache().put('SESS_' + token, JSON.stringify(sessionObj), SESSION_TTL_SECONDS);
  return token;
}

function requireSession_(token, requiredRole) {
  var cleanToken = String(token || '').trim();
  if (!cleanToken) {
    throw new Error('SESSION_EXPIRED: Sesi login tidak ditemukan. Silakan masuk kembali.');
  }
  var raw = CacheService.getScriptCache().get('SESS_' + cleanToken);
  if (!raw) {
    throw new Error('SESSION_EXPIRED: Sesi login Anda telah berakhir. Silakan masuk kembali.');
  }

  var sessionData = JSON.parse(raw);
  CacheService.getScriptCache().put('SESS_' + cleanToken, raw, SESSION_TTL_SECONDS);

  var ss = getSs_();
  var userRes = getSheetRows_(ss, 'USERS');
  var userRow = null;
  for (var i = 0; i < userRes.rows.length; i++) {
    if (String(userRes.rows[i][COL_USER.ID]) === sessionData.id_user) {
      userRow = userRes.rows[i];
      break;
    }
  }

  if (!userRow) {
    throw new Error('SESSION_EXPIRED: Akun pengguna tidak ditemukan.');
  }
  if (String(userRow[COL_USER.STATUS_AKUN]) !== 'AKTIF') {
    throw new Error('Akun Anda sedang dinonaktifkan oleh Admin. Hubungi pengelola.');
  }
  if (requiredRole && String(userRow[COL_USER.ROLE]) !== requiredRole) {
    throw new Error('Akses ditolak: fitur ini khusus untuk ' + requiredRole + '.');
  }

  return {
    ss: ss,
    user: mapUserPublic_(userRow)
  };
}

function mapUserPublic_(row) {
  return {
    id_user: String(row[COL_USER.ID] || ''),
    nama: String(row[COL_USER.NAMA] || ''),
    no_wa: String(row[COL_USER.NO_WA] || ''),
    email: String(row[COL_USER.EMAIL] || ''),
    role: String(row[COL_USER.ROLE] || ''),
    alamat: String(row[COL_USER.ALAMAT] || ''),
    nama_bank: String(row[COL_USER.NAMA_BANK] || ''),
    no_rekening: String(row[COL_USER.NO_REK] || ''),
    atas_nama_rek: String(row[COL_USER.ATAS_NAMA] || ''),
    status_akun: String(row[COL_USER.STATUS_AKUN] || ''),
    status_persetujuan: String(row[COL_USER.STATUS_PERSETUJUAN] || ''),
    waktu_persetujuan: formatDateVal_(row[COL_USER.WAKTU_PERSETUJUAN]),
    created_at: formatDateVal_(row[COL_USER.CREATED_AT])
  };
}

function mapPaket_(row) {
  return {
    id_paket: String(row[COL_PAKET.ID] || ''),
    kategori: String(row[COL_PAKET.KATEGORI] || ''),
    nama_paket: String(row[COL_PAKET.NAMA] || ''),
    harga_paket: Number(row[COL_PAKET.HARGA] || 0),
    tipe_komisi: String(row[COL_PAKET.TIPE_KOMISI] || 'FLAT'),
    nilai_komisi: Number(row[COL_PAKET.NILAI_KOMISI] || 0),
    deskripsi_fasilitas: String(row[COL_PAKET.DESKRIPSI] || ''),
    link_brosur: String(row[COL_PAKET.LINK_BROSUR] || ''),
    teks_promosi: String(row[COL_PAKET.TEKS_PROMOSI] || ''),
    status_paket: String(row[COL_PAKET.STATUS] || 'AKTIF')
  };
}

function mapJadwal_(row) {
  return {
    id_jadwal: String(row[COL_JADWAL.ID] || ''),
    id_paket: String(row[COL_JADWAL.ID_PAKET] || ''),
    nama_paket: String(row[COL_JADWAL.NAMA_PAKET] || ''),
    tanggal_berangkat: formatYmdVal_(row[COL_JADWAL.TGL_BERANGKAT]),
    kuota_seat: Number(row[COL_JADWAL.KUOTA_SEAT] || 0),
    keterangan: String(row[COL_JADWAL.KETERANGAN] || ''),
    status_jadwal: String(row[COL_JADWAL.STATUS] || 'AKTIF'),
    created_at: formatDateVal_(row[COL_JADWAL.CREATED_AT])
  };
}

function mapProspek_(row) {
  return {
    id_prospek: String(row[COL_PROSPEK.ID] || ''),
    id_affiliator: String(row[COL_PROSPEK.ID_AFF] || ''),
    nama_affiliator: String(row[COL_PROSPEK.NAMA_AFF] || ''),
    id_paket: String(row[COL_PROSPEK.ID_PAKET] || ''),
    nama_paket: String(row[COL_PROSPEK.NAMA_PAKET] || ''),
    nama_jamaah: String(row[COL_PROSPEK.NAMA_JAMAAH] || ''),
    no_wa_jamaah: String(row[COL_PROSPEK.NO_WA] || ''),
    jumlah_pax: Number(row[COL_PROSPEK.PAX] || 1),
    rencana_berangkat: formatYmdVal_(row[COL_PROSPEK.BERANGKAT]),
    harga_satuan_lock: Number(row[COL_PROSPEK.HARGA_LOCK] || 0),
    total_komisi_lock: Number(row[COL_PROSPEK.KOMISI_LOCK] || 0),
    status_prospek: String(row[COL_PROSPEK.STATUS_PROSPEK] || ''),
    status_komisi: String(row[COL_PROSPEK.STATUS_KOMISI] || ''),
    catatan_affiliator: String(row[COL_PROSPEK.CATATAN_AFF] || ''),
    catatan_admin: String(row[COL_PROSPEK.CATATAN_ADMIN] || ''),
    created_at: formatDateVal_(row[COL_PROSPEK.CREATED_AT]),
    updated_at: formatDateVal_(row[COL_PROSPEK.UPDATED_AT]),
    nik: String(row[COL_PROSPEK.NIK] || ''),
    id_jadwal: String(row[COL_PROSPEK.ID_JADWAL] || ''),
    jadwal_label: String(row[COL_PROSPEK.JADWAL_LABEL] || '')
  };
}

function mapJamaahDetail_(row) {
  return {
    id_jamaah: String(row[COL_JAMAAH.ID] || ''),
    id_prospek: String(row[COL_JAMAAH.ID_PROSPEK] || ''),
    urutan_pax: Number(row[COL_JAMAAH.URUTAN_PAX] || 1),
    nama_lengkap: String(row[COL_JAMAAH.NAMA_LENGKAP] || ''),
    nik: String(row[COL_JAMAAH.NIK] || ''),
    no_wa: String(row[COL_JAMAAH.NO_WA] || ''),
    jenis_kelamin: String(row[COL_JAMAAH.JENIS_KELAMIN] || 'Laki-laki'),
    url_ktp: String(row[COL_JAMAAH.URL_KTP] || ''),
    url_kk: String(row[COL_JAMAAH.URL_KK] || ''),
    url_paspor: String(row[COL_JAMAAH.URL_PASPOR] || ''),
    url_lain: String(row[COL_JAMAAH.URL_LAIN] || ''),
    status_dokumen: String(row[COL_JAMAAH.STATUS_DOKUMEN] || 'BELUM_LENGKAP'),
    updated_at: formatDateVal_(row[COL_JAMAAH.UPDATED_AT])
  };
}

function computeDokumenStatus_(urlKtp, urlKk, urlPaspor, urlLain) {
  var coreCount = (urlKtp ? 1 : 0) + (urlKk ? 1 : 0) + (urlPaspor ? 1 : 0);
  var anyCount = coreCount + (urlLain ? 1 : 0);
  if (coreCount === 3) return 'LENGKAP';
  if (anyCount > 0) return 'SEBAGIAN';
  return 'BELUM_LENGKAP';
}

function mapPayout_(row) {
  return {
    id_payout: String(row[COL_PAYOUT.ID] || ''),
    id_prospek: String(row[COL_PAYOUT.ID_PROSPEK] || ''),
    id_affiliator: String(row[COL_PAYOUT.ID_AFF] || ''),
    nama_affiliator: String(row[COL_PAYOUT.NAMA_AFF] || ''),
    nominal_dibayar: Number(row[COL_PAYOUT.NOMINAL] || 0),
    bank_tujuan: String(row[COL_PAYOUT.BANK] || ''),
    no_rekening: String(row[COL_PAYOUT.NO_REK] || ''),
    tanggal_transfer: formatDateVal_(row[COL_PAYOUT.TGL_TRANSFER]),
    url_bukti_transfer: String(row[COL_PAYOUT.URL_BUKTI] || ''),
    catatan: String(row[COL_PAYOUT.CATATAN] || '')
  };
}

function calculateCommission_(paketObj, pax) {
  var harga = Number(paketObj.harga_paket || 0);
  var nilai = Number(paketObj.nilai_komisi || 0);
  var qty = Number(pax || 1);
  if (paketObj.tipe_komisi === 'PERSEN') {
    return Math.round((harga * qty) * (nilai / 100));
  }
  return Math.round(nilai * qty);
}

function paginateArray_(items, page, pageSize) {
  var p = Math.max(1, parseInt(page || 1, 10));
  var ps = Math.min(100, Math.max(1, parseInt(pageSize || 10, 10)));
  var total = items.length;
  var totalPages = Math.max(1, Math.ceil(total / ps));
  if (p > totalPages) p = totalPages;
  var start = (p - 1) * ps;
  var sliced = items.slice(start, start + ps);
  return {
    items: sliced,
    pagination: {
      page: p,
      pageSize: ps,
      total: total,
      totalPages: totalPages
    }
  };
}

function saveBase64FileToFolder_(folder, base64Data, mimeType, cleanPrefix) {
  var raw = String(base64Data || '').trim();
  if (raw.indexOf('base64,') !== -1) {
    raw = raw.split('base64,')[1];
  }
  var allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];
  var lowerMime = String(mimeType || 'image/jpeg').toLowerCase();
  if (allowedMimes.indexOf(lowerMime) === -1) {
    throw new Error('Format file harus berupa gambar (JPG/PNG/WEBP) atau PDF.');
  }
  var ext = lowerMime === 'application/pdf' ? '.pdf' : (lowerMime === 'image/png' ? '.png' : '.jpg');
  var decodedBytes = Utilities.base64Decode(raw);
  var stamp = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMMdd_HHmmss');
  var fileName = cleanPrefix.replace(/[^a-zA-Z0-9_-]/g, '') + '_' + stamp + ext;
  var blob = Utilities.newBlob(decodedBytes, lowerMime, fileName);
  var driveFile = folder.createFile(blob);
  driveFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return driveFile.getUrl();
}

/* ============================================================================
 * 1. KONFIGURASI PUBLIK & AUTENTIKASI
 * ============================================================================ */

function getPublicConfig() {
  try {
    var ss = getSs_();
    var settings = getSettingsMap_(ss);
    return resp_(true, 'Konfigurasi publik berhasil dimuat.', buildPublicSettingsObj_(settings));
  } catch (err) {
    return resp_(false, 'Gagal memuat konfigurasi publik: ' + err.message);
  }
}

function loginUser(payload) {
  try {
    var p = payload || {};
    var identifier = String(p.identifier || '').trim();
    var password = String(p.password || '');

    if (!identifier || !password) {
      return resp_(false, 'Email / Nomor WhatsApp dan Password wajib diisi.');
    }

    var ss = getSs_();
    var userRes = getSheetRows_(ss, 'USERS');
    var identLower = identifier.toLowerCase();
    var identPhone = normalizePhone_(identifier);

    var foundRow = null;
    for (var i = 0; i < userRes.rows.length; i++) {
      var row = userRes.rows[i];
      var rowEmail = String(row[COL_USER.EMAIL] || '').trim().toLowerCase();
      var rowPhone = normalizePhone_(row[COL_USER.NO_WA]);
      if ((rowEmail && rowEmail === identLower) || (identPhone && rowPhone && rowPhone === identPhone)) {
        foundRow = row;
        break;
      }
    }

    if (!foundRow || !verifyPassword_(password, foundRow[COL_USER.PASSWORD])) {
      return resp_(false, 'Email/No. WA atau Password tidak sesuai.');
    }

    if (String(foundRow[COL_USER.STATUS_AKUN]) !== 'AKTIF') {
      return resp_(false, 'Akun Anda sedang nonaktif. Silakan hubungi Admin.');
    }

    var token = createSession_(foundRow);
    var settings = getSettingsMap_(ss);

    return resp_(true, 'Login berhasil. Selamat datang!', {
      token: token,
      user: mapUserPublic_(foundRow),
      settings: buildPublicSettingsObj_(settings)
    });
  } catch (err) {
    return resp_(false, 'Gagal memproses login: ' + err.message);
  }
}

function validateSession(payload) {
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);
    var settings = getSettingsMap_(ctx.ss);
    return resp_(true, 'Sesi aktif.', {
      user: ctx.user,
      settings: buildPublicSettingsObj_(settings)
    });
  } catch (err) {
    return resp_(false, err.message);
  }
}

function logoutUser(payload) {
  try {
    var cleanToken = String((payload && payload.token) || '').trim();
    if (cleanToken) {
      CacheService.getScriptCache().remove('SESS_' + cleanToken);
    }
    return resp_(true, 'Anda telah keluar dari sistem.');
  } catch (err) {
    return resp_(false, err.message);
  }
}

function registerAffiliator(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var nama = sanitizeText_(p.nama);
    var noWa = normalizePhone_(p.no_wa);
    var email = String(p.email || '').trim().toLowerCase();
    var alamat = sanitizeText_(p.alamat);
    var namaBank = sanitizeText_(p.nama_bank);
    var noRek = String(p.no_rekening || '').replace(/\s+/g, '').trim();
    var atasNama = sanitizeText_(p.atas_nama_rek);
    var password = String(p.password || '');

    if (!p.agreed) {
      return resp_(false, 'Anda wajib mencentang persetujuan Syarat & Ketentuan anggota.');
    }
    if (!nama || !noWa || !email || !alamat || !namaBank || !noRek || !atasNama || !password) {
      return resp_(false, 'Seluruh data pendaftaran wajib diisi dengan lengkap.');
    }
    if (noWa.length < 10 || noWa.length > 15) {
      return resp_(false, 'Format Nomor WhatsApp tidak valid (contoh: 081234567890).');
    }
    if (!isValidEmail_(email)) {
      return resp_(false, 'Format alamat email tidak valid.');
    }
    if (password.length < 6) {
      return resp_(false, 'Password minimal 6 karakter.');
    }

    lock.waitLock(20000);
    var ss = getSs_();
    var userRes = getSheetRows_(ss, 'USERS');

    for (var i = 0; i < userRes.rows.length; i++) {
      var r = userRes.rows[i];
      if (String(r[COL_USER.EMAIL] || '').trim().toLowerCase() === email) {
        return resp_(false, 'Email sudah terdaftar. Silakan masuk atau gunakan email lain.');
      }
      if (normalizePhone_(r[COL_USER.NO_WA]) === noWa) {
        return resp_(false, 'Nomor WhatsApp sudah terdaftar sebagai anggota.');
      }
    }

    var newId = generateNextId_(userRes.rows, 'USR', COL_USER.ID);
    var now = nowStr_();
    var hashedPass = hashPassword_(password);

    var newRow = [
      newId,
      nama,
      noWa,
      email,
      hashedPass,
      'AFFILIATOR',
      alamat,
      namaBank,
      noRek,
      atasNama,
      'AKTIF',
      'SETUJU',
      now,
      now
    ];

    userRes.sheet.appendRow(newRow);

    return resp_(true, 'Pendaftaran berhasil! Persetujuan kode etik telah tercatat. Silakan login.', {
      id_user: newId,
      waktu_persetujuan: now
    });
  } catch (err) {
    return resp_(false, 'Gagal mendaftar: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 2. KATALOG PAKET & JADWAL KEBERANGKATAN
 * ============================================================================ */

function getDaftarPaket(payload) {
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);
    var isAdmin = ctx.user.role === 'ADMIN';
    var includeInactive = Boolean(p.includeInactive) && isAdmin;
    var search = String(p.search || '').trim().toLowerCase();
    var kategori = String(p.kategori || 'ALL').trim().toUpperCase();

    var paketRes = getSheetRows_(ctx.ss, 'PAKET');
    var list = [];

    for (var i = 0; i < paketRes.rows.length; i++) {
      var item = mapPaket_(paketRes.rows[i]);
      if (!includeInactive && item.status_paket !== 'AKTIF') continue;
      if (kategori !== 'ALL' && item.kategori !== kategori) continue;
      if (search) {
        var hay = (item.id_paket + ' ' + item.nama_paket + ' ' + item.kategori + ' ' + item.deskripsi_fasilitas).toLowerCase();
        if (hay.indexOf(search) === -1) continue;
      }
      list.push(item);
    }

    var paged = paginateArray_(list, p.page || 1, p.pageSize || 12);
    return resp_(true, 'Data paket berhasil dimuat.', {
      packages: paged.items,
      pagination: paged.pagination,
      nextPaketId: isAdmin ? generateNextId_(paketRes.rows, 'PKT', COL_PAKET.ID) : ''
    });
  } catch (err) {
    return resp_(false, err.message);
  }
}

function simpanPaket(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');

    var idPaket = String(p.id_paket || '').trim();
    var kategori = String(p.kategori || '').trim().toUpperCase();
    var namaPaket = sanitizeText_(p.nama_paket);
    var hargaPaket = Number(p.harga_paket || 0);
    var tipeKomisi = String(p.tipe_komisi || 'FLAT').trim().toUpperCase();
    var nilaiKomisi = Number(p.nilai_komisi || 0);
    var deskripsi = sanitizeText_(p.deskripsi_fasilitas);
    var linkBrosur = String(p.link_brosur || '').trim();
    var teksPromosi = sanitizeText_(p.teks_promosi);
    var statusPaket = String(p.status_paket || 'AKTIF').trim().toUpperCase();

    var allowedKat = ['UMRAH', 'HAJI', 'TOUR_HALAL', 'TOUR_DOMESTIK'];
    if (allowedKat.indexOf(kategori) === -1) {
      return resp_(false, 'Kategori paket tidak valid.');
    }
    if (!namaPaket || hargaPaket <= 0) {
      return resp_(false, 'Nama paket wajib diisi dan harga paket harus lebih dari 0.');
    }
    if (tipeKomisi !== 'FLAT' && tipeKomisi !== 'PERSEN') {
      return resp_(false, 'Tipe komisi harus FLAT atau PERSEN.');
    }
    if (nilaiKomisi < 0 || (tipeKomisi === 'PERSEN' && nilaiKomisi > 100)) {
      return resp_(false, 'Nilai komisi tidak valid.');
    }
    if (statusPaket !== 'AKTIF' && statusPaket !== 'NONAKTIF') {
      statusPaket = 'AKTIF';
    }

    lock.waitLock(20000);
    var paketRes = getSheetRows_(ctx.ss, 'PAKET');

    if (idPaket && idPaket !== '__NEW__') {
      var targetRowIndex = -1;
      for (var i = 0; i < paketRes.rows.length; i++) {
        if (String(paketRes.rows[i][COL_PAKET.ID]) === idPaket) {
          targetRowIndex = i + 2;
          break;
        }
      }
      if (targetRowIndex === -1) {
        return resp_(false, 'Paket dengan ID ' + idPaket + ' tidak ditemukan.');
      }

      var updatedRow = [
        idPaket, kategori, namaPaket, hargaPaket, tipeKomisi,
        nilaiKomisi, deskripsi, linkBrosur, teksPromosi, statusPaket
      ];
      paketRes.sheet.getRange(targetRowIndex, 1, 1, updatedRow.length).setValues([updatedRow]);
      return resp_(true, 'Paket "' + namaPaket + '" berhasil diperbarui.', mapPaket_(updatedRow));
    } else {
      var newId = generateNextId_(paketRes.rows, 'PKT', COL_PAKET.ID);
      var newRow = [
        newId, kategori, namaPaket, hargaPaket, tipeKomisi,
        nilaiKomisi, deskripsi, linkBrosur, teksPromosi, statusPaket
      ];
      paketRes.sheet.appendRow(newRow);
      return resp_(true, 'Paket baru "' + namaPaket + '" berhasil ditambahkan.', mapPaket_(newRow));
    }
  } catch (err) {
    return resp_(false, 'Gagal menyimpan paket: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function hapusPaket(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');
    var idPaket = String(p.id_paket || '').trim();
    if (!idPaket) {
      return resp_(false, 'ID Paket tidak boleh kosong.');
    }

    lock.waitLock(20000);
    var paketRes = getSheetRows_(ctx.ss, 'PAKET');
    for (var i = 0; i < paketRes.rows.length; i++) {
      if (String(paketRes.rows[i][COL_PAKET.ID]) === idPaket) {
        var currentStatus = String(paketRes.rows[i][COL_PAKET.STATUS] || 'AKTIF');
        var nextStatus = p.forceStatus ? String(p.forceStatus) : (currentStatus === 'AKTIF' ? 'NONAKTIF' : 'AKTIF');
        paketRes.sheet.getRange(i + 2, COL_PAKET.STATUS + 1).setValue(nextStatus);
        return resp_(true, 'Status paket ' + idPaket + ' diubah menjadi ' + nextStatus + '.', {
          id_paket: idPaket,
          status_paket: nextStatus
        });
      }
    }
    return resp_(false, 'Paket tidak ditemukan.');
  } catch (err) {
    return resp_(false, 'Gagal mengubah status paket: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function getJadwalList(payload) {
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);
    var isAdmin = ctx.user.role === 'ADMIN';
    var includeInactive = Boolean(p.includeInactive) && isAdmin;

    var jadwalRes = getSheetRows_(ctx.ss, 'JADWAL');
    var list = [];
    for (var i = 0; i < jadwalRes.rows.length; i++) {
      var jdw = mapJadwal_(jadwalRes.rows[i]);
      if (!includeInactive && jdw.status_jadwal !== 'AKTIF') continue;
      list.push(jdw);
    }
    list.sort(function(a, b) {
      return String(a.tanggal_berangkat).localeCompare(String(b.tanggal_berangkat));
    });

    return resp_(true, 'Daftar jadwal keberangkatan dimuat.', {
      schedules: list,
      nextJadwalId: isAdmin ? generateNextId_(jadwalRes.rows, 'JDW', COL_JADWAL.ID) : ''
    });
  } catch (err) {
    return resp_(false, err.message);
  }
}

function simpanJadwal(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');

    var idJadwal = String(p.id_jadwal || '').trim();
    var idPaket = String(p.id_paket || '').trim();
    var tglBerangkat = String(p.tanggal_berangkat || '').trim();
    var kuotaSeat = parseInt(p.kuota_seat || 0, 10);
    var keterangan = sanitizeText_(p.keterangan);
    var statusJadwal = String(p.status_jadwal || 'AKTIF').trim().toUpperCase();

    if (!idPaket || !tglBerangkat || isNaN(kuotaSeat) || kuotaSeat <= 0) {
      return resp_(false, 'Paket, Tanggal Keberangkatan, dan Kuota Seat (> 0) wajib diisi.');
    }
    if (statusJadwal !== 'AKTIF' && statusJadwal !== 'NONAKTIF') {
      statusJadwal = 'AKTIF';
    }

    lock.waitLock(20000);
    var paketRes = getSheetRows_(ctx.ss, 'PAKET');
    var paketName = '';
    for (var k = 0; k < paketRes.rows.length; k++) {
      if (String(paketRes.rows[k][COL_PAKET.ID]) === idPaket) {
        paketName = String(paketRes.rows[k][COL_PAKET.NAMA] || '');
        break;
      }
    }
    if (!paketName) {
      return resp_(false, 'Paket yang dipilih tidak ditemukan.');
    }

    var jadwalRes = getSheetRows_(ctx.ss, 'JADWAL');
    var now = nowStr_();

    if (idJadwal && idJadwal !== '__NEW__') {
      var targetIdx = -1;
      var oldCreated = now;
      for (var i = 0; i < jadwalRes.rows.length; i++) {
        if (String(jadwalRes.rows[i][COL_JADWAL.ID]) === idJadwal) {
          targetIdx = i + 2;
          oldCreated = formatDateVal_(jadwalRes.rows[i][COL_JADWAL.CREATED_AT]) || now;
          break;
        }
      }
      if (targetIdx === -1) {
        return resp_(false, 'Jadwal ' + idJadwal + ' tidak ditemukan.');
      }
      var updRow = [
        idJadwal, idPaket, paketName, tglBerangkat, kuotaSeat, keterangan, statusJadwal, oldCreated
      ];
      jadwalRes.sheet.getRange(targetIdx, 1, 1, updRow.length).setValues([updRow]);
      return resp_(true, 'Jadwal keberangkatan berhasil diperbarui.', mapJadwal_(updRow));
    } else {
      var newId = generateNextId_(jadwalRes.rows, 'JDW', COL_JADWAL.ID);
      var newRow = [
        newId, idPaket, paketName, tglBerangkat, kuotaSeat, keterangan, statusJadwal, now
      ];
      jadwalRes.sheet.appendRow(newRow);
      return resp_(true, 'Jadwal keberangkatan baru berhasil ditambahkan.', mapJadwal_(newRow));
    }
  } catch (err) {
    return resp_(false, 'Gagal menyimpan jadwal: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function toggleStatusJadwal(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');
    var idJadwal = String(p.id_jadwal || '').trim();
    if (!idJadwal) return resp_(false, 'ID Jadwal wajib diisi.');

    lock.waitLock(20000);
    var jadwalRes = getSheetRows_(ctx.ss, 'JADWAL');
    for (var i = 0; i < jadwalRes.rows.length; i++) {
      if (String(jadwalRes.rows[i][COL_JADWAL.ID]) === idJadwal) {
        var cur = String(jadwalRes.rows[i][COL_JADWAL.STATUS] || 'AKTIF');
        var next = cur === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
        jadwalRes.sheet.getRange(i + 2, COL_JADWAL.STATUS + 1).setValue(next);
        return resp_(true, 'Status jadwal ' + idJadwal + ' diubah menjadi ' + next + '.', {
          id_jadwal: idJadwal,
          status_jadwal: next
        });
      }
    }
    return resp_(false, 'Jadwal tidak ditemukan.');
  } catch (err) {
    return resp_(false, 'Gagal mengubah status jadwal: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 3. DASHBOARD AFFILIATOR, MULTI-PAX JAMAAH & DOKUMEN SUSULAN
 * ============================================================================ */

function getDashboardAffiliator(payload) {
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);
    var affId = ctx.user.id_user;

    var prospekRes = getSheetRows_(ctx.ss, 'PROSPEK');
    var paketRes = getSheetRows_(ctx.ss, 'PAKET');
    var jadwalRes = getSheetRows_(ctx.ss, 'JADWAL');
    var payoutRes = getSheetRows_(ctx.ss, 'PAYOUT');
    var jamaahRes = getSheetRows_(ctx.ss, 'JAMAAHDETAIL');

    // Ringkasan kelengkapan dokumen per id_prospek
    var docSummaryMap = {};
    for (var d = 0; d < jamaahRes.rows.length; d++) {
      var jm = mapJamaahDetail_(jamaahRes.rows[d]);
      if (!docSummaryMap[jm.id_prospek]) {
        docSummaryMap[jm.id_prospek] = { total: 0, lengkap: 0 };
      }
      docSummaryMap[jm.id_prospek].total += 1;
      if (jm.status_dokumen === 'LENGKAP') {
        docSummaryMap[jm.id_prospek].lengkap += 1;
      }
    }

    var totalProspek = 0;
    var totalClosing = 0;
    var komisiPending = 0;
    var komisiSiapCair = 0;
    var komisiCair = 0;

    var search = String(p.search || '').trim().toLowerCase();
    var statusFilter = String(p.status || 'ALL').trim();

    var myProspects = [];
    for (var i = prospekRes.rows.length - 1; i >= 0; i--) {
      var item = mapProspek_(prospekRes.rows[i]);
      if (item.id_affiliator !== affId) continue;

      totalProspek++;
      var isClosing = (item.status_prospek === 'Sudah DP' || item.status_prospek === 'Lunas');
      if (isClosing) {
        totalClosing++;
      }

      if (item.status_komisi === 'SUDAH_CAIR') {
        komisiCair += item.total_komisi_lock;
      } else if (item.status_prospek !== 'Dibatalkan' && item.status_prospek !== 'Ditolak') {
        if (item.status_komisi === 'SIAP_CAIR') {
          komisiSiapCair += item.total_komisi_lock;
        }
        komisiPending += item.total_komisi_lock;
      }

      if (statusFilter !== 'ALL' && item.status_prospek !== statusFilter) continue;
      if (search) {
        var hay = (
          item.id_prospek + ' ' +
          item.nama_jamaah + ' ' +
          item.no_wa_jamaah + ' ' +
          item.nama_paket + ' ' +
          item.jadwal_label + ' ' +
          item.nik
        ).toLowerCase();
        if (hay.indexOf(search) === -1) continue;
      }
      item.doc_summary = docSummaryMap[item.id_prospek] || { total: item.jumlah_pax, lengkap: 0 };
      myProspects.push(item);
    }

    var pagedProspects = paginateArray_(myProspects, p.page || 1, p.pageSize || 10);

    var myPayouts = [];
    for (var j = payoutRes.rows.length - 1; j >= 0; j--) {
      var pay = mapPayout_(payoutRes.rows[j]);
      if (pay.id_affiliator === affId) {
        myPayouts.push(pay);
      }
    }

    var activePackages = [];
    for (var k = 0; k < paketRes.rows.length; k++) {
      var pkt = mapPaket_(paketRes.rows[k]);
      if (pkt.status_paket === 'AKTIF') {
        activePackages.push(pkt);
      }
    }

    var activeSchedules = [];
    for (var s = 0; s < jadwalRes.rows.length; s++) {
      var jdw = mapJadwal_(jadwalRes.rows[s]);
      if (jdw.status_jadwal === 'AKTIF') {
        activeSchedules.push(jdw);
      }
    }
    activeSchedules.sort(function(a, b) {
      return String(a.tanggal_berangkat).localeCompare(String(b.tanggal_berangkat));
    });

    return resp_(true, 'Data dashboard affiliator berhasil dimuat.', {
      user: ctx.user,
      kpi: {
        total_prospek: totalProspek,
        total_closing: totalClosing,
        komisi_pending: komisiPending,
        komisi_siap_cair: komisiSiapCair,
        komisi_cair: komisiCair
      },
      prospects: pagedProspects.items,
      pagination: pagedProspects.pagination,
      payouts: myPayouts,
      activePackages: activePackages,
      activeSchedules: activeSchedules,
      nextProspekId: generateNextId_(prospekRes.rows, 'PRS', COL_PROSPEK.ID)
    });
  } catch (err) {
    return resp_(false, err.message);
  }
}

function submitProspek(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);

    var idPaket = String(p.id_paket || '').trim();
    var idJadwal = String(p.id_jadwal || '').trim();
    var jumlahPax = parseInt(p.jumlah_pax || 1, 10);
    var rencanaBerangkat = sanitizeText_(p.rencana_berangkat);
    var catatanAff = sanitizeText_(p.catatan_affiliator);
    var jamaahList = Array.isArray(p.jamaahList) ? p.jamaahList : [];

    var primaryItem = jamaahList.length > 0 ? jamaahList[0] : {};
    var namaJamaah = sanitizeText_(p.nama_jamaah || primaryItem.nama_lengkap);
    var noWaJamaah = normalizePhone_(p.no_wa_jamaah || primaryItem.no_wa);
    var nikPrimary = String(p.nik || primaryItem.nik || '').replace(/\D/g, '').trim();

    if (!idPaket || !namaJamaah || !noWaJamaah) {
      return resp_(false, 'Paket, Nama Calon Jamaah (Pax 1), dan No. WhatsApp wajib diisi.');
    }
    if (noWaJamaah.length < 10 || noWaJamaah.length > 15) {
      return resp_(false, 'Format Nomor WhatsApp calon jamaah tidak valid.');
    }
    if (nikPrimary && nikPrimary.length !== 16) {
      return resp_(false, 'Jika diisi, NIK wajib terdiri dari tepat 16 digit angka.');
    }
    if (isNaN(jumlahPax) || jumlahPax < 1 || jumlahPax > 100) {
      return resp_(false, 'Jumlah Pax harus antara 1 sampai 100.');
    }

    // Validasi seluruh item identitas jamaah
    for (var x = 0; x < jamaahList.length; x++) {
      var jmInput = jamaahList[x] || {};
      var jmNama = sanitizeText_(jmInput.nama_lengkap);
      var jmNik = String(jmInput.nik || '').replace(/\D/g, '').trim();
      if (!jmNama) {
        return resp_(false, 'Nama Lengkap untuk Jamaah ke-' + (x + 1) + ' wajib diisi.');
      }
      if (jmNik && jmNik.length !== 16) {
        return resp_(false, 'NIK Jamaah ke-' + (x + 1) + ' harus 16 digit angka jika diisi.');
      }
    }

    lock.waitLock(30000);
    var ss = ctx.ss;
    var settings = getSettingsMap_(ss);
    var windowDays = Number(settings['DUPLICATE_WINDOW_DAYS'] || 30);
    if (isNaN(windowDays) || windowDays <= 0) windowDays = 30;

    // 1. Validasi Paket Aktif
    var paketRes = getSheetRows_(ss, 'PAKET');
    var selectedPaket = null;
    for (var i = 0; i < paketRes.rows.length; i++) {
      var pkt = mapPaket_(paketRes.rows[i]);
      if (pkt.id_paket === idPaket) {
        selectedPaket = pkt;
        break;
      }
    }
    if (!selectedPaket || selectedPaket.status_paket !== 'AKTIF') {
      return resp_(false, 'Paket yang dipilih tidak ditemukan atau sudah tidak aktif.');
    }

    // 2. Validasi Jadwal Keberangkatan (jika dipilih)
    var jadwalLabel = '';
    if (idJadwal) {
      var jadwalRes = getSheetRows_(ss, 'JADWAL');
      var selectedJadwal = null;
      for (var s = 0; s < jadwalRes.rows.length; s++) {
        var jdw = mapJadwal_(jadwalRes.rows[s]);
        if (jdw.id_jadwal === idJadwal) {
          selectedJadwal = jdw;
          break;
        }
      }
      if (!selectedJadwal || selectedJadwal.status_jadwal !== 'AKTIF') {
        return resp_(false, 'Jadwal keberangkatan yang dipilih tidak aktif.');
      }
      if (selectedJadwal.id_paket !== selectedPaket.id_paket) {
        return resp_(false, 'Jadwal keberangkatan tidak sesuai dengan paket yang dipilih.');
      }
      jadwalLabel = selectedJadwal.tanggal_berangkat + ' — ' + selectedJadwal.nama_paket;
      if (!rencanaBerangkat) {
        rencanaBerangkat = selectedJadwal.tanggal_berangkat;
      }
    }
    if (!rencanaBerangkat) {
      return resp_(false, 'Jadwal / Rencana Keberangkatan wajib dipilih atau diisi.');
    }

    // 3. Cek Duplikasi Otomatis dalam jendela 30 hari
    var prospekRes = getSheetRows_(ss, 'PROSPEK');
    var nowDate = new Date();
    var windowMs = windowDays * 24 * 60 * 60 * 1000;

    for (var j = 0; j < prospekRes.rows.length; j++) {
      var existingRow = prospekRes.rows[j];
      var existingWa = normalizePhone_(existingRow[COL_PROSPEK.NO_WA]);
      var existingStatus = String(existingRow[COL_PROSPEK.STATUS_PROSPEK] || '');

      if (existingWa === noWaJamaah && existingStatus !== 'Dibatalkan' && existingStatus !== 'Ditolak') {
        var createdDate = parseDateSafe_(existingRow[COL_PROSPEK.CREATED_AT]);
        if (!createdDate || (nowDate.getTime() - createdDate.getTime()) <= windowMs) {
          return resp_(
            false,
            'Nomor WhatsApp jamaah ini (' + noWaJamaah + ') sudah terdaftar dalam ' + windowDays +
            ' hari terakhir dengan status "' + existingStatus + '". Sesuai aturan anti-duplikasi, input ditolak.'
          );
        }
      }
    }

    // 4. Rate Locking & Simpan PROSPEK
    var hargaSatuanLock = selectedPaket.harga_paket;
    var totalKomisiLock = calculateCommission_(selectedPaket, jumlahPax);
    var newProspekId = generateNextId_(prospekRes.rows, 'PRS', COL_PROSPEK.ID);
    var now = nowStr_();

    var newProspekRow = [
      newProspekId,
      ctx.user.id_user,
      ctx.user.nama,
      selectedPaket.id_paket,
      selectedPaket.nama_paket,
      namaJamaah,
      noWaJamaah,
      jumlahPax,
      rencanaBerangkat,
      hargaSatuanLock,
      totalKomisiLock,
      'Menunggu Follow-up',
      'PENDING',
      catatanAff,
      '',
      now,
      now,
      nikPrimary,
      idJadwal,
      jadwalLabel
    ];
    prospekRes.sheet.appendRow(newProspekRow);

    // 5. Simpan Detail Identitas Jamaah sesuai Jumlah Pax ke JAMAAHDETAIL
    var jamaahRes = getSheetRows_(ss, 'JAMAAHDETAIL');
    var hasAnyInitialDoc = false;
    for (var dCheck = 0; dCheck < jamaahList.length; dCheck++) {
      var docsObj = jamaahList[dCheck] && jamaahList[dCheck].docs ? jamaahList[dCheck].docs : null;
      if (docsObj && (docsObj.ktp || docsObj.kk || docsObj.paspor || docsObj.lain)) {
        hasAnyInitialDoc = true;
        break;
      }
    }
    var docFolder = hasAnyInitialDoc ? getOrCreateDriveFolder_(ss, 'FOLDER_DOKUMEN_ID', 'Tim Khidmat Latifa - Dokumen Jamaah') : null;

    var currentJamaahRows = jamaahRes.rows.slice();
    var newJamaahRows = [];

    for (var idx = 0; idx < jumlahPax; idx++) {
      var itemJm = jamaahList[idx] || {};
      var newJmId = generateNextId_(currentJamaahRows, 'JMH', COL_JAMAAH.ID);
      var jmFullName = sanitizeText_(itemJm.nama_lengkap || (idx === 0 ? namaJamaah : (namaJamaah + ' (Pax ' + (idx + 1) + ')')));
      var jmNikClean = String(itemJm.nik || (idx === 0 ? nikPrimary : '')).replace(/\D/g, '').trim();
      var jmWaClean = normalizePhone_(itemJm.no_wa || (idx === 0 ? noWaJamaah : ''));
      var jmGender = sanitizeText_(itemJm.jenis_kelamin || 'Laki-laki');

      var urlKtp = '';
      var urlKk = '';
      var urlPaspor = '';
      var urlLain = '';

      if (docFolder && itemJm.docs) {
        if (itemJm.docs.ktp && itemJm.docs.ktp.base64Data) {
          urlKtp = saveBase64FileToFolder_(docFolder, itemJm.docs.ktp.base64Data, itemJm.docs.ktp.mimeType, newJmId + '_KTP');
        }
        if (itemJm.docs.kk && itemJm.docs.kk.base64Data) {
          urlKk = saveBase64FileToFolder_(docFolder, itemJm.docs.kk.base64Data, itemJm.docs.kk.mimeType, newJmId + '_KK');
        }
        if (itemJm.docs.paspor && itemJm.docs.paspor.base64Data) {
          urlPaspor = saveBase64FileToFolder_(docFolder, itemJm.docs.paspor.base64Data, itemJm.docs.paspor.mimeType, newJmId + '_PASPOR');
        }
        if (itemJm.docs.lain && itemJm.docs.lain.base64Data) {
          urlLain = saveBase64FileToFolder_(docFolder, itemJm.docs.lain.base64Data, itemJm.docs.lain.mimeType, newJmId + '_LAIN');
        }
      }

      var statusDok = computeDokumenStatus_(urlKtp, urlKk, urlPaspor, urlLain);
      var rowJm = [
        newJmId,
        newProspekId,
        idx + 1,
        jmFullName,
        jmNikClean,
        jmWaClean,
        jmGender,
        urlKtp,
        urlKk,
        urlPaspor,
        urlLain,
        statusDok,
        now
      ];
      newJamaahRows.push(rowJm);
      currentJamaahRows.push(rowJm);
    }

    if (newJamaahRows.length > 0) {
      var startRow = jamaahRes.sheet.getLastRow() + 1;
      jamaahRes.sheet.getRange(startRow, 1, newJamaahRows.length, newJamaahRows[0].length).setValues(newJamaahRows);
    }

    return resp_(
      true,
      'Calon jamaah (' + jumlahPax + ' pax) berhasil didaftarkan! Komisi terkunci: Rp ' + totalKomisiLock.toLocaleString('id-ID') + '.',
      mapProspek_(newProspekRow)
    );
  } catch (err) {
    return resp_(false, 'Gagal mendaftarkan calon jamaah: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function getProspekJamaahDetail(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);
    var idProspek = String(p.id_prospek || '').trim();
    if (!idProspek) return resp_(false, 'ID Prospek wajib diisi.');

    lock.waitLock(20000);
    var prospekRes = getSheetRows_(ctx.ss, 'PROSPEK');
    var targetProspek = null;
    for (var i = 0; i < prospekRes.rows.length; i++) {
      var pr = mapProspek_(prospekRes.rows[i]);
      if (pr.id_prospek === idProspek) {
        targetProspek = pr;
        break;
      }
    }
    if (!targetProspek) return resp_(false, 'Prospek tidak ditemukan.');
    if (ctx.user.role !== 'ADMIN' && targetProspek.id_affiliator !== ctx.user.id_user) {
      return resp_(false, 'Anda tidak memiliki izin mengakses detail prospek ini.');
    }

    var jamaahRes = getSheetRows_(ctx.ss, 'JAMAAHDETAIL');
    var list = [];
    for (var j = 0; j < jamaahRes.rows.length; j++) {
      var jm = mapJamaahDetail_(jamaahRes.rows[j]);
      if (jm.id_prospek === idProspek) {
        list.push(jm);
      }
    }

    // Jika prospek lama belum punya baris di JAMAAHDETAIL, buatkan otomatis sesuai jumlah_pax
    if (list.length === 0) {
      var now = nowStr_();
      var currentRows = jamaahRes.rows.slice();
      var createdRows = [];
      for (var px = 0; px < targetProspek.jumlah_pax; px++) {
        var newJmId = generateNextId_(currentRows, 'JMH', COL_JAMAAH.ID);
        var r = [
          newJmId,
          targetProspek.id_prospek,
          px + 1,
          px === 0 ? targetProspek.nama_jamaah : (targetProspek.nama_jamaah + ' (Pax ' + (px + 1) + ')'),
          px === 0 ? targetProspek.nik : '',
          px === 0 ? targetProspek.no_wa_jamaah : '',
          'Laki-laki',
          '', '', '', '',
          'BELUM_LENGKAP',
          now
        ];
        createdRows.push(r);
        currentRows.push(r);
        list.push(mapJamaahDetail_(r));
      }
      if (createdRows.length > 0) {
        jamaahRes.sheet.getRange(jamaahRes.sheet.getLastRow() + 1, 1, createdRows.length, createdRows[0].length).setValues(createdRows);
      }
    }

    list.sort(function(a, b) { return a.urutan_pax - b.urutan_pax; });

    return resp_(true, 'Detail jamaah berhasil dimuat.', {
      prospek: targetProspek,
      jamaahList: list
    });
  } catch (err) {
    return resp_(false, err.message);
  } finally {
    lock.releaseLock();
  }
}

function saveJamaahDetail(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);
    var idJamaah = String(p.id_jamaah || '').trim();
    var nama = sanitizeText_(p.nama_lengkap);
    var nik = String(p.nik || '').replace(/\D/g, '').trim();
    var noWa = normalizePhone_(p.no_wa);
    var gender = sanitizeText_(p.jenis_kelamin || 'Laki-laki');

    if (!idJamaah || !nama) {
      return resp_(false, 'ID Jamaah dan Nama Lengkap wajib diisi.');
    }
    if (nik && nik.length !== 16) {
      return resp_(false, 'NIK harus terdiri dari 16 digit angka jika diisi.');
    }

    lock.waitLock(20000);
    var jamaahRes = getSheetRows_(ctx.ss, 'JAMAAHDETAIL');
    var targetIdx = -1;
    var jmObj = null;
    for (var i = 0; i < jamaahRes.rows.length; i++) {
      if (String(jamaahRes.rows[i][COL_JAMAAH.ID]) === idJamaah) {
        targetIdx = i + 2;
        jmObj = mapJamaahDetail_(jamaahRes.rows[i]);
        break;
      }
    }
    if (!jmObj) return resp_(false, 'Data jamaah tidak ditemukan.');

    // Cek kepemilikan prospek
    if (ctx.user.role !== 'ADMIN') {
      var prospekRes = getSheetRows_(ctx.ss, 'PROSPEK');
      var ownerOk = false;
      for (var k = 0; k < prospekRes.rows.length; k++) {
        if (String(prospekRes.rows[k][COL_PROSPEK.ID]) === jmObj.id_prospek) {
          ownerOk = (String(prospekRes.rows[k][COL_PROSPEK.ID_AFF]) === ctx.user.id_user);
          break;
        }
      }
      if (!ownerOk) return resp_(false, 'Akses ditolak.');
    }

    var now = nowStr_();
    jamaahRes.sheet.getRange(targetIdx, COL_JAMAAH.NAMA_LENGKAP + 1).setValue(nama);
    jamaahRes.sheet.getRange(targetIdx, COL_JAMAAH.NIK + 1).setValue(nik);
    jamaahRes.sheet.getRange(targetIdx, COL_JAMAAH.NO_WA + 1).setValue(noWa);
    jamaahRes.sheet.getRange(targetIdx, COL_JAMAAH.JENIS_KELAMIN + 1).setValue(gender);
    jamaahRes.sheet.getRange(targetIdx, COL_JAMAAH.UPDATED_AT + 1).setValue(now);

    return resp_(true, 'Identitas ' + nama + ' berhasil diperbarui.');
  } catch (err) {
    return resp_(false, 'Gagal menyimpan identitas jamaah: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function uploadDokumenJamaah(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);
    var idJamaah = String(p.id_jamaah || '').trim();
    var slot = String(p.slot || '').trim().toUpperCase();
    var base64Data = String(p.base64Data || '').trim();
    var mimeType = String(p.mimeType || 'image/jpeg').trim();

    var slotColMap = {
      'KTP': COL_JAMAAH.URL_KTP,
      'KK': COL_JAMAAH.URL_KK,
      'PASPOR': COL_JAMAAH.URL_PASPOR,
      'LAIN': COL_JAMAAH.URL_LAIN
    };
    if (!idJamaah || !slotColMap.hasOwnProperty(slot) || !base64Data) {
      return resp_(false, 'ID Jamaah, slot dokumen (KTP/KK/PASPOR/LAIN), dan file wajib diisi.');
    }

    lock.waitLock(30000);
    var jamaahRes = getSheetRows_(ctx.ss, 'JAMAAHDETAIL');
    var targetIdx = -1;
    var jmObj = null;
    for (var i = 0; i < jamaahRes.rows.length; i++) {
      if (String(jamaahRes.rows[i][COL_JAMAAH.ID]) === idJamaah) {
        targetIdx = i + 2;
        jmObj = mapJamaahDetail_(jamaahRes.rows[i]);
        break;
      }
    }
    if (!jmObj) return resp_(false, 'Data jamaah tidak ditemukan.');

    if (ctx.user.role !== 'ADMIN') {
      var prospekRes = getSheetRows_(ctx.ss, 'PROSPEK');
      var ownerOk = false;
      for (var k = 0; k < prospekRes.rows.length; k++) {
        if (String(prospekRes.rows[k][COL_PROSPEK.ID]) === jmObj.id_prospek) {
          ownerOk = (String(prospekRes.rows[k][COL_PROSPEK.ID_AFF]) === ctx.user.id_user);
          break;
        }
      }
      if (!ownerOk) return resp_(false, 'Akses ditolak.');
    }

    var docFolder = getOrCreateDriveFolder_(ctx.ss, 'FOLDER_DOKUMEN_ID', 'Tim Khidmat Latifa - Dokumen Jamaah');
    var fileUrl = saveBase64FileToFolder_(docFolder, base64Data, mimeType, idJamaah + '_' + slot);

    if (slot === 'KTP') jmObj.url_ktp = fileUrl;
    if (slot === 'KK') jmObj.url_kk = fileUrl;
    if (slot === 'PASPOR') jmObj.url_paspor = fileUrl;
    if (slot === 'LAIN') jmObj.url_lain = fileUrl;

    var nextDocStatus = computeDokumenStatus_(jmObj.url_ktp, jmObj.url_kk, jmObj.url_paspor, jmObj.url_lain);
    var now = nowStr_();

    jamaahRes.sheet.getRange(targetIdx, slotColMap[slot] + 1).setValue(fileUrl);
    jamaahRes.sheet.getRange(targetIdx, COL_JAMAAH.STATUS_DOKUMEN + 1).setValue(nextDocStatus);
    jamaahRes.sheet.getRange(targetIdx, COL_JAMAAH.UPDATED_AT + 1).setValue(now);

    return resp_(true, 'Dokumen ' + slot + ' untuk ' + jmObj.nama_lengkap + ' berhasil diunggah.', {
      id_jamaah: idJamaah,
      slot: slot,
      url: fileUrl,
      status_dokumen: nextDocStatus
    });
  } catch (err) {
    return resp_(false, 'Gagal mengunggah dokumen: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 4. RESUME JADWAL KEBERANGKATAN, KUOTA & TOP 10 ANGGOTA (ADMIN & AFFILIATOR)
 * ============================================================================ */

function getResumeKuotaAndTop10(payload) {
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token);
    var ss = ctx.ss;

    var jadwalRes = getSheetRows_(ss, 'JADWAL');
    var prospekRes = getSheetRows_(ss, 'PROSPEK');

    // Agregasi pax per jadwal & leaderboard pendaftaran per affiliator
    var jadwalAgg = {};
    var affAgg = {};

    for (var i = 0; i < prospekRes.rows.length; i++) {
      var pr = mapProspek_(prospekRes.rows[i]);
      var isDpOrLunas = (pr.status_prospek === 'Sudah DP' || pr.status_prospek === 'Lunas');
      var isFollowup = (pr.status_prospek === 'Menunggu Follow-up' || pr.status_prospek === 'Prospek Aktif');

      if (pr.id_jadwal) {
        if (!jadwalAgg[pr.id_jadwal]) {
          jadwalAgg[pr.id_jadwal] = { dp: 0, lunas: 0, terisi: 0, followup: 0 };
        }
        if (pr.status_prospek === 'Sudah DP') jadwalAgg[pr.id_jadwal].dp += pr.jumlah_pax;
        if (pr.status_prospek === 'Lunas') jadwalAgg[pr.id_jadwal].lunas += pr.jumlah_pax;
        if (isDpOrLunas) jadwalAgg[pr.id_jadwal].terisi += pr.jumlah_pax;
        if (isFollowup) jadwalAgg[pr.id_jadwal].followup += pr.jumlah_pax;
      }

      // Top 10 Anggota dengan pendaftaran jamaah terbanyak (kecuali yang ditolak/dibatalkan)
      if (pr.status_prospek !== 'Dibatalkan' && pr.status_prospek !== 'Ditolak') {
        if (!affAgg[pr.id_affiliator]) {
          affAgg[pr.id_affiliator] = {
            id_affiliator: pr.id_affiliator,
            nama_affiliator: pr.nama_affiliator,
            total_prospek: 0,
            total_pax: 0,
            closing_prospek: 0,
            closing_pax: 0
          };
        }
        affAgg[pr.id_affiliator].total_prospek += 1;
        affAgg[pr.id_affiliator].total_pax += pr.jumlah_pax;
        if (isDpOrLunas) {
          affAgg[pr.id_affiliator].closing_prospek += 1;
          affAgg[pr.id_affiliator].closing_pax += pr.jumlah_pax;
        }
      }
    }

    var resumeJadwal = [];
    for (var j = 0; j < jadwalRes.rows.length; j++) {
      var jdw = mapJadwal_(jadwalRes.rows[j]);
      if (ctx.user.role !== 'ADMIN' && jdw.status_jadwal !== 'AKTIF') continue;
      var agg = jadwalAgg[jdw.id_jadwal] || { dp: 0, lunas: 0, terisi: 0, followup: 0 };
      var sisa = Math.max(0, jdw.kuota_seat - agg.terisi);
      var persen = jdw.kuota_seat > 0 ? Math.min(100, Math.round((agg.terisi / jdw.kuota_seat) * 100)) : 0;

      resumeJadwal.push({
        id_jadwal: jdw.id_jadwal,
        id_paket: jdw.id_paket,
        nama_paket: jdw.nama_paket,
        tanggal_berangkat: jdw.tanggal_berangkat,
        kuota_seat: jdw.kuota_seat,
        keterangan: jdw.keterangan,
        status_jadwal: jdw.status_jadwal,
        pax_dp: agg.dp,
        pax_lunas: agg.lunas,
        pax_terisi: agg.terisi,
        pax_followup: agg.followup,
        sisa_kuota: sisa,
        persen_terisi: persen
      });
    }
    resumeJadwal.sort(function(a, b) {
      return String(a.tanggal_berangkat).localeCompare(String(b.tanggal_berangkat));
    });

    var top10 = [];
    for (var key in affAgg) {
      if (Object.prototype.hasOwnProperty.call(affAgg, key)) {
        top10.push(affAgg[key]);
      }
    }
    top10.sort(function(a, b) {
      if (b.total_pax !== a.total_pax) return b.total_pax - a.total_pax;
      if (b.total_prospek !== a.total_prospek) return b.total_prospek - a.total_prospek;
      return b.closing_pax - a.closing_pax;
    });
    top10 = top10.slice(0, 10);

    return resp_(true, 'Resume kuota keberangkatan & Top 10 anggota dimuat.', {
      resumeJadwal: resumeJadwal,
      top10Anggota: top10
    });
  } catch (err) {
    return resp_(false, err.message);
  }
}

/* ============================================================================
 * 5. DASHBOARD, SETTING & MANAJEMEN ADMIN
 * ============================================================================ */

function getDashboardAdmin(payload) {
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');
    var ss = ctx.ss;

    var userRes = getSheetRows_(ss, 'USERS');
    var prospekRes = getSheetRows_(ss, 'PROSPEK');
    var payoutRes = getSheetRows_(ss, 'PAYOUT');
    var paketRes = getSheetRows_(ss, 'PAKET');
    var jadwalRes = getSheetRows_(ss, 'JADWAL');
    var jamaahRes = getSheetRows_(ss, 'JAMAAHDETAIL');
    var settings = getSettingsMap_(ss);

    var docSummaryMap = {};
    for (var d = 0; d < jamaahRes.rows.length; d++) {
      var jm = mapJamaahDetail_(jamaahRes.rows[d]);
      if (!docSummaryMap[jm.id_prospek]) {
        docSummaryMap[jm.id_prospek] = { total: 0, lengkap: 0 };
      }
      docSummaryMap[jm.id_prospek].total += 1;
      if (jm.status_dokumen === 'LENGKAP') {
        docSummaryMap[jm.id_prospek].lengkap += 1;
      }
    }

    var userMap = {};
    var userList = [];
    var totalAffiliatorAktif = 0;
    var userSearch = String(p.userSearch || '').trim().toLowerCase();

    for (var u = 0; u < userRes.rows.length; u++) {
      var uObj = mapUserPublic_(userRes.rows[u]);
      userMap[uObj.id_user] = uObj;
      if (uObj.role === 'AFFILIATOR' && uObj.status_akun === 'AKTIF') {
        totalAffiliatorAktif++;
      }
      if (userSearch) {
        var uHay = (uObj.id_user + ' ' + uObj.nama + ' ' + uObj.email + ' ' + uObj.no_wa + ' ' + uObj.alamat + ' ' + uObj.role).toLowerCase();
        if (uHay.indexOf(userSearch) === -1) continue;
      }
      userList.push(uObj);
    }

    var totalProspek = 0;
    var totalClosing = 0;
    var kewajibanSiapCair = 0;
    var estimasiPending = 0;
    var totalSudahCair = 0;

    var leaderboardMap = {};
    var payoutQueue = [];
    var filteredProspects = [];

    var search = String(p.search || '').trim().toLowerCase();
    var statusFilter = String(p.status || 'ALL').trim();
    var affFilter = String(p.affiliatorId || 'ALL').trim();

    for (var i = prospekRes.rows.length - 1; i >= 0; i--) {
      var item = mapProspek_(prospekRes.rows[i]);
      totalProspek++;

      var isClosing = (item.status_prospek === 'Sudah DP' || item.status_prospek === 'Lunas');
      if (isClosing) {
        totalClosing++;
        if (!leaderboardMap[item.id_affiliator]) {
          leaderboardMap[item.id_affiliator] = {
            id_affiliator: item.id_affiliator,
            nama_affiliator: item.nama_affiliator,
            closing_count: 0,
            total_pax: 0,
            total_komisi: 0
          };
        }
        leaderboardMap[item.id_affiliator].closing_count += 1;
        leaderboardMap[item.id_affiliator].total_pax += item.jumlah_pax;
        leaderboardMap[item.id_affiliator].total_komisi += item.total_komisi_lock;
      }

      if (item.status_komisi === 'SUDAH_CAIR') {
        totalSudahCair += item.total_komisi_lock;
      } else if (item.status_komisi === 'SIAP_CAIR' && isClosing) {
        kewajibanSiapCair += item.total_komisi_lock;
        var affInfo = userMap[item.id_affiliator] || {};
        payoutQueue.push({
          id_prospek: item.id_prospek,
          id_affiliator: item.id_affiliator,
          nama_affiliator: item.nama_affiliator,
          no_wa_affiliator: affInfo.no_wa || '',
          nama_bank: affInfo.nama_bank || '-',
          no_rekening: affInfo.no_rekening || '-',
          atas_nama_rek: affInfo.atas_nama_rek || item.nama_affiliator,
          nama_jamaah: item.nama_jamaah,
          nama_paket: item.nama_paket,
          status_prospek: item.status_prospek,
          total_komisi_lock: item.total_komisi_lock,
          updated_at: item.updated_at
        });
      } else if (item.status_prospek !== 'Dibatalkan' && item.status_prospek !== 'Ditolak') {
        estimasiPending += item.total_komisi_lock;
      }

      if (statusFilter !== 'ALL' && item.status_prospek !== statusFilter) continue;
      if (affFilter !== 'ALL' && item.id_affiliator !== affFilter) continue;
      if (search) {
        var hay = (
          item.id_prospek + ' ' +
          item.nama_jamaah + ' ' +
          item.no_wa_jamaah + ' ' +
          item.nama_affiliator + ' ' +
          item.nama_paket + ' ' +
          item.jadwal_label + ' ' +
          item.nik
        ).toLowerCase();
        if (hay.indexOf(search) === -1) continue;
      }
      item.doc_summary = docSummaryMap[item.id_prospek] || { total: item.jumlah_pax, lengkap: 0 };
      filteredProspects.push(item);
    }

    var leaderboard = [];
    for (var key in leaderboardMap) {
      if (Object.prototype.hasOwnProperty.call(leaderboardMap, key)) {
        leaderboard.push(leaderboardMap[key]);
      }
    }
    leaderboard.sort(function(a, b) {
      if (b.closing_count !== a.closing_count) return b.closing_count - a.closing_count;
      return b.total_komisi - a.total_komisi;
    });
    leaderboard = leaderboard.slice(0, 5);

    var pagedProspects = paginateArray_(filteredProspects, p.page || 1, p.pageSize || 10);

    var payoutHistory = [];
    for (var j = payoutRes.rows.length - 1; j >= 0; j--) {
      payoutHistory.push(mapPayout_(payoutRes.rows[j]));
    }

    var allPackages = [];
    for (var k = 0; k < paketRes.rows.length; k++) {
      allPackages.push(mapPaket_(paketRes.rows[k]));
    }

    var allSchedules = [];
    for (var s = 0; s < jadwalRes.rows.length; s++) {
      allSchedules.push(mapJadwal_(jadwalRes.rows[s]));
    }
    allSchedules.sort(function(a, b) {
      return String(a.tanggal_berangkat).localeCompare(String(b.tanggal_berangkat));
    });

    var affiliatorOptions = [];
    for (var uKey in userMap) {
      if (Object.prototype.hasOwnProperty.call(userMap, uKey)) {
        if (userMap[uKey].role === 'AFFILIATOR') {
          affiliatorOptions.push({ id_user: userMap[uKey].id_user, nama: userMap[uKey].nama });
        }
      }
    }

    return resp_(true, 'Data dashboard admin berhasil dimuat.', {
      kpi: {
        total_prospek: totalProspek,
        total_closing: totalClosing,
        kewajiban_siap_cair: kewajibanSiapCair,
        estimasi_pending: estimasiPending,
        total_sudah_cair: totalSudahCair,
        total_affiliator_aktif: totalAffiliatorAktif
      },
      leaderboard: leaderboard,
      prospects: pagedProspects.items,
      pagination: pagedProspects.pagination,
      payoutQueue: payoutQueue,
      payoutHistory: payoutHistory,
      users: userList,
      affiliatorOptions: affiliatorOptions,
      packages: allPackages,
      schedules: allSchedules,
      nextPaketId: generateNextId_(paketRes.rows, 'PKT', COL_PAKET.ID),
      nextJadwalId: generateNextId_(jadwalRes.rows, 'JDW', COL_JADWAL.ID),
      settings: buildPublicSettingsObj_(settings)
    });
  } catch (err) {
    return resp_(false, err.message);
  }
}

function saveCompanySettings(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');

    lock.waitLock(20000);
    var ss = ctx.ss;

    if (p.nama_travel !== undefined) {
      upsertSettingRow_(ss, 'NAMA_TRAVEL', sanitizeText_(p.nama_travel) || 'Tim Khidmat Latifa', 'Nama resmi aplikasi/biro perjalanan');
    }
    if (p.deskripsi_perusahaan !== undefined) {
      upsertSettingRow_(ss, 'DESKRIPSI_PERUSAHAAN', sanitizeText_(p.deskripsi_perusahaan), 'Tagline atau deskripsi singkat identitas perusahaan');
    }
    if (p.alamat_perusahaan !== undefined) {
      upsertSettingRow_(ss, 'ALAMAT_PERUSAHAAN', sanitizeText_(p.alamat_perusahaan), 'Alamat kantor resmi perusahaan');
    }
    if (p.wa_admin !== undefined) {
      var waAdm = normalizePhone_(p.wa_admin);
      if (waAdm) upsertSettingRow_(ss, 'WA_ADMIN', waAdm, 'Nomor WhatsApp resmi Perusahaan / Admin (format 62...)');
    }
    if (p.wa_cs !== undefined) {
      var waCs = normalizePhone_(p.wa_cs);
      if (waCs) upsertSettingRow_(ss, 'WA_CS', waCs, 'Nomor WhatsApp Customer Service resmi (format 62...)');
    }
    if (p.logo_id !== undefined) {
      var cleanLogo = String(p.logo_id || '').trim();
      if (cleanLogo) upsertSettingRow_(ss, 'LOGO_ID', cleanLogo, 'ID file atau URL Google Drive logo resmi perusahaan');
    }
    if (p.duplicate_window_days !== undefined) {
      var winDays = parseInt(p.duplicate_window_days, 10);
      if (!isNaN(winDays) && winDays >= 1 && winDays <= 365) {
        upsertSettingRow_(ss, 'DUPLICATE_WINDOW_DAYS', String(winDays), 'Jendela hari anti-duplikasi nomor WA jamaah & masa kedaluwarsa prospek');
      }
    }
    if (p.terms && typeof p.terms === 'object') {
      var termsClean = {
        judul: sanitizeText_(p.terms.judul) || 'Kesepakatan Anggota',
        pembuka: sanitizeText_(p.terms.pembuka) || '',
        poin: []
      };
      var rawPoin = Array.isArray(p.terms.poin) ? p.terms.poin : [];
      for (var i = 0; i < rawPoin.length; i++) {
        var pj = sanitizeText_(rawPoin[i].judul);
        var pi = sanitizeText_(rawPoin[i].isi);
        if (pj || pi) {
          termsClean.poin.push({ judul: pj, isi: pi });
        }
      }
      if (termsClean.poin.length === 0) {
        return resp_(false, 'Minimal harus ada 1 poin syarat & ketentuan anggota.');
      }
      upsertSettingRow_(ss, 'TERMS_JSON', JSON.stringify(termsClean), 'Konten JSON judul, pembuka, dan poin Syarat & Ketentuan pendaftaran anggota');
    }

    var latestSettings = getSettingsMap_(ss);
    return resp_(true, 'Pengaturan sistem berhasil disimpan.', buildPublicSettingsObj_(latestSettings));
  } catch (err) {
    return resp_(false, 'Gagal menyimpan pengaturan: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function adminUpdateUserRole(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');
    var targetId = String(p.id_user || '').trim();
    var newRole = String(p.role || '').trim().toUpperCase();

    if (!targetId || (newRole !== 'ADMIN' && newRole !== 'AFFILIATOR')) {
      return resp_(false, 'ID User dan Role (ADMIN / AFFILIATOR) wajib valid.');
    }
    if (targetId === ctx.user.id_user && newRole !== 'ADMIN') {
      return resp_(false, 'Anda tidak dapat menurunkan role akun Anda sendiri yang sedang login.');
    }

    lock.waitLock(20000);
    var userRes = getSheetRows_(ctx.ss, 'USERS');
    for (var i = 0; i < userRes.rows.length; i++) {
      if (String(userRes.rows[i][COL_USER.ID]) === targetId) {
        userRes.sheet.getRange(i + 2, COL_USER.ROLE + 1).setValue(newRole);
        return resp_(true, 'Role akun ' + userRes.rows[i][COL_USER.NAMA] + ' berhasil diubah menjadi ' + newRole + '.', {
          id_user: targetId,
          role: newRole
        });
      }
    }
    return resp_(false, 'Akun pengguna tidak ditemukan.');
  } catch (err) {
    return resp_(false, 'Gagal mengubah role akun: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function adminResetUserPassword(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');
    var targetId = String(p.id_user || '').trim();
    var newPass = String(p.new_password || '').trim();

    if (!targetId) return resp_(false, 'ID User wajib dipilih.');
    if (!newPass) {
      newPass = 'Latifa' + Math.floor(1000 + Math.random() * 9000);
    }
    if (newPass.length < 6) {
      return resp_(false, 'Password baru minimal 6 karakter.');
    }

    lock.waitLock(20000);
    var userRes = getSheetRows_(ctx.ss, 'USERS');
    for (var i = 0; i < userRes.rows.length; i++) {
      if (String(userRes.rows[i][COL_USER.ID]) === targetId) {
        var hashed = hashPassword_(newPass);
        userRes.sheet.getRange(i + 2, COL_USER.PASSWORD + 1).setValue(hashed);
        return resp_(true, 'Password untuk ' + userRes.rows[i][COL_USER.NAMA] + ' berhasil direset.', {
          id_user: targetId,
          nama: String(userRes.rows[i][COL_USER.NAMA]),
          no_wa: String(userRes.rows[i][COL_USER.NO_WA]),
          temp_password: newPass
        });
      }
    }
    return resp_(false, 'Akun pengguna tidak ditemukan.');
  } catch (err) {
    return resp_(false, 'Gagal mereset password: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function updateStatusProspek(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');

    var idProspek = String(p.id_prospek || '').trim();
    var newStatus = String(p.status_prospek || '').trim();
    var catatanAdmin = sanitizeText_(p.catatan_admin);

    var allowedStatuses = [
      'Menunggu Follow-up',
      'Prospek Aktif',
      'Sudah DP',
      'Lunas',
      'Dibatalkan',
      'Ditolak'
    ];
    if (!idProspek || allowedStatuses.indexOf(newStatus) === -1) {
      return resp_(false, 'ID Prospek atau status baru tidak valid.');
    }

    lock.waitLock(20000);
    var prospekRes = getSheetRows_(ctx.ss, 'PROSPEK');
    for (var i = 0; i < prospekRes.rows.length; i++) {
      var row = prospekRes.rows[i];
      if (String(row[COL_PROSPEK.ID]) === idProspek) {
        var currentKomisiStatus = String(row[COL_PROSPEK.STATUS_KOMISI] || 'PENDING');
        var nextKomisiStatus = currentKomisiStatus;

        if (currentKomisiStatus === 'SUDAH_CAIR') {
          if (newStatus === 'Dibatalkan' || newStatus === 'Ditolak') {
            return resp_(false, 'Komisi prospek ini sudah dicairkan (SUDAH_CAIR) dan tidak dapat dibatalkan.');
          }
          nextKomisiStatus = 'SUDAH_CAIR';
        } else if (newStatus === 'Sudah DP' || newStatus === 'Lunas') {
          nextKomisiStatus = 'SIAP_CAIR';
        } else {
          nextKomisiStatus = 'PENDING';
        }

        var now = nowStr_();
        var rowNum = i + 2;
        prospekRes.sheet.getRange(rowNum, COL_PROSPEK.STATUS_PROSPEK + 1).setValue(newStatus);
        prospekRes.sheet.getRange(rowNum, COL_PROSPEK.STATUS_KOMISI + 1).setValue(nextKomisiStatus);
        prospekRes.sheet.getRange(rowNum, COL_PROSPEK.CATATAN_ADMIN + 1).setValue(catatanAdmin);
        prospekRes.sheet.getRange(rowNum, COL_PROSPEK.UPDATED_AT + 1).setValue(now);

        return resp_(true, 'Status prospek ' + idProspek + ' diperbarui ke "' + newStatus + '".', {
          id_prospek: idProspek,
          status_prospek: newStatus,
          status_komisi: nextKomisiStatus,
          updated_at: now
        });
      }
    }

    return resp_(false, 'Prospek ' + idProspek + ' tidak ditemukan.');
  } catch (err) {
    return resp_(false, 'Gagal memperbarui status prospek: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function prosesPayout(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');

    var idProspek = String(p.id_prospek || '').trim();
    var base64Data = String(p.base64Data || '').trim();
    var mimeType = String(p.mimeType || 'image/jpeg').trim();
    var catatan = sanitizeText_(p.catatan);

    if (!idProspek || !base64Data) {
      return resp_(false, 'ID Prospek dan file gambar bukti transfer wajib disertakan.');
    }

    var allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (allowedMimes.indexOf(mimeType.toLowerCase()) === -1) {
      return resp_(false, 'Format bukti transfer harus berupa gambar (JPG, PNG, atau WEBP).');
    }

    lock.waitLock(30000);
    var ss = ctx.ss;
    var prospekRes = getSheetRows_(ss, 'PROSPEK');
    var targetRowIdx = -1;
    var prospekObj = null;

    for (var i = 0; i < prospekRes.rows.length; i++) {
      if (String(prospekRes.rows[i][COL_PROSPEK.ID]) === idProspek) {
        targetRowIdx = i + 2;
        prospekObj = mapProspek_(prospekRes.rows[i]);
        break;
      }
    }

    if (!prospekObj) return resp_(false, 'Data prospek tidak ditemukan.');
    if (prospekObj.status_komisi === 'SUDAH_CAIR') {
      return resp_(false, 'Komisi untuk prospek ' + idProspek + ' sudah pernah dibayarkan sebelumnya.');
    }
    if (prospekObj.status_prospek !== 'Sudah DP' && prospekObj.status_prospek !== 'Lunas') {
      return resp_(false, 'Payout hanya dapat diproses untuk jamaah berstatus Sudah DP atau Lunas.');
    }

    var userRes = getSheetRows_(ss, 'USERS');
    var affUser = null;
    for (var u = 0; u < userRes.rows.length; u++) {
      if (String(userRes.rows[u][COL_USER.ID]) === prospekObj.id_affiliator) {
        affUser = mapUserPublic_(userRes.rows[u]);
        break;
      }
    }

    var folder = getOrCreateDriveFolder_(ss, 'FOLDER_BUKTI_ID', 'Tim Khidmat Latifa - Bukti Transfer');
    var fileUrl = saveBase64FileToFolder_(folder, base64Data, mimeType, 'PAYOUT_' + idProspek);

    var payoutRes = getSheetRows_(ss, 'PAYOUT');
    var newPayoutId = generateNextId_(payoutRes.rows, 'PAY', COL_PAYOUT.ID);
    var now = nowStr_();
    var bankTujuan = affUser ? affUser.nama_bank : '-';
    var noRek = affUser ? affUser.no_rekening : '-';

    var payoutRow = [
      newPayoutId,
      prospekObj.id_prospek,
      prospekObj.id_affiliator,
      prospekObj.nama_affiliator,
      prospekObj.total_komisi_lock,
      bankTujuan,
      noRek,
      now,
      fileUrl,
      catatan || ('Pencairan komisi jamaah ' + prospekObj.nama_jamaah)
    ];

    payoutRes.sheet.appendRow(payoutRow);
    prospekRes.sheet.getRange(targetRowIdx, COL_PROSPEK.STATUS_KOMISI + 1).setValue('SUDAH_CAIR');
    prospekRes.sheet.getRange(targetRowIdx, COL_PROSPEK.UPDATED_AT + 1).setValue(now);

    return resp_(true, 'Payout ' + newPayoutId + ' berhasil dicatat & bukti transfer tersimpan di Google Drive.', {
      payout: mapPayout_(payoutRow),
      no_wa_affiliator: affUser ? affUser.no_wa : ''
    });
  } catch (err) {
    return resp_(false, 'Gagal memproses payout: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

function toggleStatusUser(payload) {
  var lock = LockService.getScriptLock();
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');
    var targetUserId = String(p.id_user || '').trim();

    if (!targetUserId) return resp_(false, 'ID User wajib diisi.');
    if (targetUserId === ctx.user.id_user) {
      return resp_(false, 'Anda tidak dapat menonaktifkan akun Anda sendiri yang sedang login.');
    }

    lock.waitLock(20000);
    var userRes = getSheetRows_(ctx.ss, 'USERS');
    for (var i = 0; i < userRes.rows.length; i++) {
      if (String(userRes.rows[i][COL_USER.ID]) === targetUserId) {
        var current = String(userRes.rows[i][COL_USER.STATUS_AKUN] || 'AKTIF');
        var nextStatus = current === 'AKTIF' ? 'NONAKTIF' : 'AKTIF';
        userRes.sheet.getRange(i + 2, COL_USER.STATUS_AKUN + 1).setValue(nextStatus);
        return resp_(true, 'Status akun ' + userRes.rows[i][COL_USER.NAMA] + ' diubah menjadi ' + nextStatus + '.', {
          id_user: targetUserId,
          status_akun: nextStatus
        });
      }
    }

    return resp_(false, 'Akun pengguna tidak ditemukan.');
  } catch (err) {
    return resp_(false, 'Gagal mengubah status akun: ' + err.message);
  } finally {
    lock.releaseLock();
  }
}

/* ============================================================================
 * 6. KEDALUWARSA PROSPEK 30 HARI & EKSPOR CSV
 * ============================================================================ */

function expireOldProspects() {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    var ss = getSs_();
    var settings = getSettingsMap_(ss);
    var windowDays = Number(settings['DUPLICATE_WINDOW_DAYS'] || 30);
    if (isNaN(windowDays) || windowDays <= 0) windowDays = 30;

    var prospekRes = getSheetRows_(ss, 'PROSPEK');
    var nowDate = new Date();
    var nowFormatted = nowStr_();
    var maxAgeMs = windowDays * 24 * 60 * 60 * 1000;
    var expiredCount = 0;

    for (var i = 0; i < prospekRes.rows.length; i++) {
      var row = prospekRes.rows[i];
      var statusProspek = String(row[COL_PROSPEK.STATUS_PROSPEK] || '');
      if (statusProspek !== 'Menunggu Follow-up' && statusProspek !== 'Prospek Aktif') {
        continue;
      }

      var createdDate = parseDateSafe_(row[COL_PROSPEK.CREATED_AT]);
      if (!createdDate) continue;

      if ((nowDate.getTime() - createdDate.getTime()) > maxAgeMs) {
        var rowNum = i + 2;
        var existingNote = String(row[COL_PROSPEK.CATATAN_ADMIN] || '').trim();
        var autoNote = '[Sistem] Kedaluwarsa otomatis (>' + windowDays + ' hari belum DP).';
        var mergedNote = existingNote ? (existingNote + ' | ' + autoNote) : autoNote;

        prospekRes.sheet.getRange(rowNum, COL_PROSPEK.STATUS_PROSPEK + 1).setValue('Dibatalkan');
        prospekRes.sheet.getRange(rowNum, COL_PROSPEK.STATUS_KOMISI + 1).setValue('PENDING');
        prospekRes.sheet.getRange(rowNum, COL_PROSPEK.CATATAN_ADMIN + 1).setValue(mergedNote);
        prospekRes.sheet.getRange(rowNum, COL_PROSPEK.UPDATED_AT + 1).setValue(nowFormatted);
        expiredCount++;
      }
    }

    return expiredCount;
  } finally {
    lock.releaseLock();
  }
}

function runExpireCheck(payload) {
  try {
    var p = payload || {};
    requireSession_(p.token, 'ADMIN');
    var count = expireOldProspects();
    return resp_(
      true,
      count > 0
        ? (count + ' prospek melewati batas 30 hari otomatis ditandai Dibatalkan.')
        : 'Tidak ada prospek yang melewati batas kedaluwarsa 30 hari.',
      { expiredCount: count }
    );
  } catch (err) {
    return resp_(false, 'Gagal memeriksa kedaluwarsa: ' + err.message);
  }
}

function csvEscape_(val) {
  var str = String(val === null || val === undefined ? '' : val);
  if (str.indexOf('"') !== -1 || str.indexOf(',') !== -1 || str.indexOf('\n') !== -1 || str.indexOf('\r') !== -1) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

function exportAdminCsv(payload) {
  try {
    var p = payload || {};
    var ctx = requireSession_(p.token, 'ADMIN');
    var type = String(p.type || 'PROSPEK').toUpperCase();
    var lines = [];
    var filename = '';

    if (type === 'PAYOUT') {
      var payoutRes = getSheetRows_(ctx.ss, 'PAYOUT');
      lines.push(['ID Payout', 'ID Prospek', 'ID Affiliator', 'Nama Affiliator', 'Nominal Dibayar', 'Bank Tujuan', 'No Rekening', 'Tanggal Transfer', 'URL Bukti Transfer', 'Catatan'].map(csvEscape_).join(','));
      for (var i = 0; i < payoutRes.rows.length; i++) {
        var pay = mapPayout_(payoutRes.rows[i]);
        lines.push([
          pay.id_payout, pay.id_prospek, pay.id_affiliator, pay.nama_affiliator,
          pay.nominal_dibayar, pay.bank_tujuan, "'" + pay.no_rekening, pay.tanggal_transfer,
          pay.url_bukti_transfer, pay.catatan
        ].map(csvEscape_).join(','));
      }
      filename = 'Laporan_Payout_Latifa_' + ymStr_() + '.csv';
    } else {
      var prospekRes = getSheetRows_(ctx.ss, 'PROSPEK');
      lines.push(['ID Prospek', 'Tanggal Input', 'ID Affiliator', 'Nama Affiliator', 'Paket', 'Jadwal Keberangkatan', 'Nama Jamaah', 'No WA Jamaah', 'NIK', 'Pax', 'Rencana Berangkat', 'Harga Lock', 'Komisi Lock', 'Status Prospek', 'Status Komisi', 'Catatan Affiliator', 'Catatan Admin'].map(csvEscape_).join(','));
      for (var j = 0; j < prospekRes.rows.length; j++) {
        var prs = mapProspek_(prospekRes.rows[j]);
        lines.push([
          prs.id_prospek, prs.created_at, prs.id_affiliator, prs.nama_affiliator,
          prs.nama_paket, prs.jadwal_label, prs.nama_jamaah, "'" + prs.no_wa_jamaah, prs.nik ? ("'" + prs.nik) : '',
          prs.jumlah_pax, prs.rencana_berangkat, prs.harga_satuan_lock, prs.total_komisi_lock,
          prs.status_prospek, prs.status_komisi, prs.catatan_affiliator, prs.catatan_admin
        ].map(csvEscape_).join(','));
      }
      filename = 'Laporan_Prospek_Latifa_' + ymStr_() + '.csv';
    }

    return resp_(true, 'File CSV siap diunduh.', {
      filename: filename,
      csvContent: '\uFEFF' + lines.join('\r\n')
    });
  } catch (err) {
    return resp_(false, 'Gagal mengekspor CSV: ' + err.message);
  }
}
