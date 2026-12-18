/**
 * ============================================================================
 * TIM KHIDMAT LATIFA - SETUP DATABASE & STORAGE (setup.gs)
 * ============================================================================
 * Fungsi utama: setupDatabase()
 * - Idempoten & Non-Destruktif (Safe Migration): aman dijalankan berulang kali.
 * - Tidak menghapus/mengosongkan tab yang sudah ada.
 * - Menambahkan kolom baru di posisi paling kanan jika belum ada.
 * - Mengisi data awal (dummy) HANYA jika sheet masih kosong.
 * - Membuat folder Google Drive Bukti Transfer & Dokumen Jamaah.
 * - Memasang Time-Driven Trigger harian untuk kedaluwarsa prospek > 30 hari.
 * ============================================================================
 */

var SETUP_CONFIG = {
  FOLDER_NAME: 'Tim Khidmat Latifa - Bukti Transfer',
  FOLDER_DOKUMEN_NAME: 'Tim Khidmat Latifa - Dokumen Jamaah',
  DUPLICATE_WINDOW_DAYS: '30',
  NAMA_TRAVEL: 'Tim Khidmat Latifa',
  DESKRIPSI_PERUSAHAAN: 'Portal Resmi Affiliator Umrah, Haji Khusus, Tour & Travel',
  ALAMAT_PERUSAHAAN: 'Jl. KH. Ahmad Dahlan No. 18, Jakarta Selatan',
  WA_ADMIN: '628111000222',
  WA_CS: '628111000333',
  LOGO_ID: '1r4g0UZ4AhZx52QXRER4dfvn-VZ3h_9Yg'
};

var DEFAULT_TERMS_CONFIG = {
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

var SHEET_SCHEMAS = [
  {
    name: 'USERS',
    headerColor: '#146FB8',
    headers: [
      'id_user',
      'nama',
      'no_wa',
      'email',
      'password',
      'role',
      'alamat',
      'nama_bank',
      'no_rekening',
      'atas_nama_rek',
      'status_akun',
      'status_persetujuan',
      'waktu_persetujuan',
      'created_at'
    ]
  },
  {
    name: 'PAKET',
    headerColor: '#059669',
    headers: [
      'id_paket',
      'kategori',
      'nama_paket',
      'harga_paket',
      'tipe_komisi',
      'nilai_komisi',
      'deskripsi_fasilitas',
      'link_brosur',
      'teks_promosi',
      'status_paket'
    ]
  },
  {
    name: 'PROSPEK',
    headerColor: '#146FB8',
    headers: [
      'id_prospek',
      'id_affiliator',
      'nama_affiliator',
      'id_paket',
      'nama_paket',
      'nama_jamaah',
      'no_wa_jamaah',
      'jumlah_pax',
      'rencana_berangkat',
      'harga_satuan_lock',
      'total_komisi_lock',
      'status_prospek',
      'status_komisi',
      'catatan_affiliator',
      'catatan_admin',
      'created_at',
      'updated_at',
      'nik',
      'id_jadwal',
      'jadwal_label'
    ]
  },
  {
    name: 'PAYOUT',
    headerColor: '#0891B2',
    headers: [
      'id_payout',
      'id_prospek',
      'id_affiliator',
      'nama_affiliator',
      'nominal_dibayar',
      'bank_tujuan',
      'no_rekening',
      'tanggal_transfer',
      'url_bukti_transfer',
      'catatan'
    ]
  },
  {
    name: 'SETTINGS',
    headerColor: '#0F172A',
    headers: [
      'key',
      'value',
      'keterangan'
    ]
  },
  {
    name: 'JADWAL',
    headerColor: '#146FB8',
    headers: [
      'id_jadwal',
      'id_paket',
      'nama_paket',
      'tanggal_berangkat',
      'kuota_seat',
      'keterangan',
      'status_jadwal',
      'created_at'
    ]
  },
  {
    name: 'JAMAAHDETAIL',
    headerColor: '#0891B2',
    headers: [
      'id_jamaah',
      'id_prospek',
      'urutan_pax',
      'nama_lengkap',
      'nik',
      'no_wa',
      'jenis_kelamin',
      'url_ktp',
      'url_kk',
      'url_paspor',
      'url_lain',
      'status_dokumen',
      'updated_at'
    ]
  }
];

/**
 * Jalankan fungsi ini satu kali (atau ulangi saat update skema) dari editor Apps Script.
 */
function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('Spreadsheet aktif tidak ditemukan. Pastikan script terikat pada Google Sheets.');
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    var createdFlags = {};

    // 1. Buat / Migrasi aman seluruh Sheet & Header
    for (var i = 0; i < SHEET_SCHEMAS.length; i++) {
      var schema = SHEET_SCHEMAS[i];
      var result = ensureSheetWithSafeMigration_(ss, schema.name, schema.headers, schema.headerColor);
      createdFlags[schema.name] = result.isEmptyData;
    }

    // 2. Pastikan Folder Google Drive tersedia & tercatat di SETTINGS
    var folderBuktiId = ensureDriveFolderByKey_(ss, 'FOLDER_BUKTI_ID', SETUP_CONFIG.FOLDER_NAME);
    var folderDokumenId = ensureDriveFolderByKey_(ss, 'FOLDER_DOKUMEN_ID', SETUP_CONFIG.FOLDER_DOKUMEN_NAME);
    ensureDefaultSettings_(ss, folderBuktiId, folderDokumenId);

    // 3. Isi data awal HANYA jika sheet terkait masih kosong
    if (createdFlags['USERS']) {
      seedUsers_(ss);
    }
    if (createdFlags['PAKET']) {
      seedPaket_(ss);
    }
    if (createdFlags['JADWAL']) {
      seedJadwal_(ss);
    }
    if (createdFlags['PROSPEK']) {
      seedProspek_(ss);
    }
    if (createdFlags['JAMAAHDETAIL']) {
      seedJamaahDetail_(ss);
    }

    // 4. Hapus sheet bawaan "Sheet1" hanya jika kosong dan sudah ada sheet utama
    cleanupEmptyDefaultSheet_(ss);

    // 5. Pasang trigger harian kedaluwarsa prospek (idempoten, tidak duplikat)
    ensureDailyExpirationTrigger_();

    Logger.log('Setup database Tim Khidmat Latifa selesai dengan sukses.');
    try {
      SpreadsheetApp.getUi().alert(
        'Setup / Migrasi Berhasil',
        'Seluruh sheet (USERS, PAKET, PROSPEK, PAYOUT, SETTINGS, JADWAL, JAMAAHDETAIL), folder Google Drive, dan trigger harian telah siap digunakan.',
        SpreadsheetApp.getUi().ButtonSet.OK
      );
    } catch (uiErr) {
      // Diabaikan jika dijalankan dari Apps Script editor tanpa UI spreadsheet
    }

    return {
      success: true,
      message: 'Setup & migrasi database selesai.',
      folderBuktiId: folderBuktiId,
      folderDokumenId: folderDokumenId
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Memastikan sheet ada, header terpasang rapi, dan kolom baru ditambahkan di kanan tanpa menghapus data.
 */
function ensureSheetWithSafeMigration_(ss, sheetName, headers, headerColor) {
  var sheet = ss.getSheetByName(sheetName);
  var isNew = false;

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    isNew = true;
  }

  var lastCol = sheet.getLastColumn();
  var lastRow = sheet.getLastRow();

  if (lastRow === 0 || lastCol === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    styleHeaderRow_(sheet, 1, headers.length, headerColor);
    sheet.setFrozenRows(1);
    return { sheet: sheet, isEmptyData: true };
  }

  var existingHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var existingMap = {};
  for (var i = 0; i < existingHeaders.length; i++) {
    var key = String(existingHeaders[i] || '').trim().toLowerCase();
    if (key) {
      existingMap[key] = true;
    }
  }

  var missingHeaders = [];
  for (var j = 0; j < headers.length; j++) {
    var targetKey = String(headers[j]).trim().toLowerCase();
    if (!existingMap[targetKey]) {
      missingHeaders.push(headers[j]);
    }
  }

  if (missingHeaders.length > 0) {
    var startCol = lastCol + 1;
    sheet.getRange(1, startCol, 1, missingHeaders.length).setValues([missingHeaders]);
    styleHeaderRow_(sheet, startCol, missingHeaders.length, headerColor);
  }

  sheet.setFrozenRows(1);
  var isEmptyData = (sheet.getLastRow() <= 1);
  return { sheet: sheet, isEmptyData: isEmptyData || isNew };
}

function styleHeaderRow_(sheet, startCol, numCols, bgColor) {
  var range = sheet.getRange(1, startCol, 1, numCols);
  range
    .setBackground(bgColor || '#146FB8')
    .setFontColor('#FFFFFF')
    .setFontWeight('bold')
    .setFontFamily('Plus Jakarta Sans')
    .setFontSize(10)
    .setVerticalAlignment('middle')
    .setHorizontalAlignment('left');
  sheet.setRowHeight(1, 34);
}

/**
 * Membuat atau mengambil ulang folder Google Drive berdasarkan key di SETTINGS dan nama folder.
 */
function ensureDriveFolderByKey_(ss, settingKey, folderName) {
  var settingsSheet = ss.getSheetByName('SETTINGS');
  var existingId = '';

  if (settingsSheet && settingsSheet.getLastRow() > 1) {
    var rows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 3).getValues();
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][0]).trim() === settingKey) {
        existingId = String(rows[i][1] || '').trim();
        break;
      }
    }
  }

  if (existingId) {
    try {
      var existingFolder = DriveApp.getFolderById(existingId);
      if (existingFolder && !existingFolder.isTrashed()) {
        return existingId;
      }
    } catch (e) {
      // Lanjut cari/buat folder baru
    }
  }

  var folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) {
    var found = folders.next();
    if (!found.isTrashed()) {
      return found.getId();
    }
  }

  var newFolder = DriveApp.createFolder(folderName);
  return newFolder.getId();
}

/**
 * Menjamin seluruh key SETTINGS wajib tersedia tanpa menimpa pengaturan yang sudah diubah Admin.
 */
function ensureDefaultSettings_(ss, folderBuktiId, folderDokumenId) {
  var sheet = ss.getSheetByName('SETTINGS');
  var existingKeys = {};

  if (sheet.getLastRow() > 1) {
    var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
    for (var i = 0; i < data.length; i++) {
      var k = String(data[i][0] || '').trim();
      if (k) {
        existingKeys[k] = i + 2;
      }
    }
  }

  var defaults = [
    ['FOLDER_BUKTI_ID', folderBuktiId, 'ID Folder Google Drive untuk penyimpanan bukti transfer komisi'],
    ['FOLDER_DOKUMEN_ID', folderDokumenId, 'ID Folder Google Drive untuk penyimpanan dokumen identitas jamaah'],
    ['DUPLICATE_WINDOW_DAYS', SETUP_CONFIG.DUPLICATE_WINDOW_DAYS, 'Jendela hari anti-duplikasi nomor WA jamaah & masa kedaluwarsa prospek'],
    ['NAMA_TRAVEL', SETUP_CONFIG.NAMA_TRAVEL, 'Nama resmi perusahaan/biro perjalanan'],
    ['DESKRIPSI_PERUSAHAAN', SETUP_CONFIG.DESKRIPSI_PERUSAHAAN, 'Tagline atau deskripsi singkat identitas perusahaan'],
    ['ALAMAT_PERUSAHAAN', SETUP_CONFIG.ALAMAT_PERUSAHAAN, 'Alamat kantor resmi perusahaan'],
    ['WA_ADMIN', SETUP_CONFIG.WA_ADMIN, 'Nomor WhatsApp resmi Perusahaan / Admin (format 62...)'],
    ['WA_CS', SETUP_CONFIG.WA_CS, 'Nomor WhatsApp Customer Service resmi (format 62...)'],
    ['LOGO_ID', SETUP_CONFIG.LOGO_ID, 'ID file atau URL Google Drive logo resmi perusahaan'],
    ['TERMS_JSON', JSON.stringify(DEFAULT_TERMS_CONFIG), 'Konten JSON judul, pembuka, dan poin Syarat & Ketentuan pendaftaran anggota']
  ];

  for (var j = 0; j < defaults.length; j++) {
    var keyName = defaults[j][0];
    if (!existingKeys[keyName]) {
      sheet.appendRow(defaults[j]);
    } else if (keyName === 'FOLDER_BUKTI_ID' || keyName === 'FOLDER_DOKUMEN_ID') {
      var currentVal = String(sheet.getRange(existingKeys[keyName], 2).getValue() || '').trim();
      if (!currentVal) {
        sheet.getRange(existingKeys[keyName], 2).setValue(defaults[j][1]);
      }
    } else if (keyName === 'LOGO_ID') {
      var currentLogo = String(sheet.getRange(existingKeys[keyName], 2).getValue() || '').trim();
      if (!currentLogo || currentLogo === '1R8IYyxduHzysfnhA0QoZOb4i9AaeWSWr') {
        sheet.getRange(existingKeys[keyName], 2).setValue(defaults[j][1]);
      }
    } else if (keyName === 'NAMA_TRAVEL') {
      var currentNama = String(sheet.getRange(existingKeys[keyName], 2).getValue() || '').trim();
      if (!currentNama || currentNama === 'Latifa Travel') {
        sheet.getRange(existingKeys[keyName], 2).setValue(defaults[j][1]);
      }
    }
  }
}

function setupHashPassword_(plainText) {
  if (typeof hashPassword_ === 'function') {
    return hashPassword_(plainText);
  }
  var salt = Utilities.getUuid().replace(/-/g, '').substring(0, 16);
  var digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + String(plainText),
    Utilities.Charset.UTF_8
  );
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    var byteVal = (digest[i] + 256) % 256;
    var h = byteVal.toString(16);
    if (h.length === 1) h = '0' + h;
    hex += h;
  }
  return salt + ':' + hex;
}

function setupNowStr_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

function setupYmStr_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyyMM');
}

function seedUsers_(ss) {
  var sheet = ss.getSheetByName('USERS');
  var ym = setupYmStr_();
  var now = setupNowStr_();

  var users = [
    [
      'USR-' + ym + '-001',
      'Admin Tim Khidmat Latifa',
      '628111000222',
      'admin@latifa.id',
      setupHashPassword_('AdminLatifa123!'),
      'ADMIN',
      'Jl. KH. Ahmad Dahlan No. 18, Jakarta Selatan',
      'BSI',
      '7001234567',
      'PT Latifa Khidmat Travel',
      'AKTIF',
      'SETUJU',
      now,
      now
    ],
    [
      'USR-' + ym + '-002',
      'Ustadz Ridwan Hakim',
      '6281299988877',
      'ridwan@latifa.id',
      setupHashPassword_('Affiliator123!'),
      'AFFILIATOR',
      'Bandung, Jawa Barat',
      'BSI',
      '7123456789',
      'Ridwan Hakim',
      'AKTIF',
      'SETUJU',
      now,
      now
    ]
  ];

  sheet.getRange(2, 1, users.length, users[0].length).setValues(users);
}

function seedPaket_(ss) {
  var sheet = ss.getSheetByName('PAKET');
  var ym = setupYmStr_();

  var packages = [
    [
      'PKT-' + ym + '-001',
      'UMRAH',
      'Umrah Syawal Barokah 9 Hari (Quad)',
      28900000,
      'FLAT',
      1250000,
      'Pesawat Saudia Airlines Direct, Hotel Makkah *4 (250m), Hotel Madinah *4 (150m), Makan 3x sehari menu Nusantara, Muthawif berpengalaman, Visa & Asuransi.',
      'https://drive.google.com/drive/my-drive',
      'Assalamu\'alaikum Wr. Wb. Rindu Baitullah? Yuk berangkat bersama Tim Khidmat Latifa di Paket Umrah Syawal Barokah 9 Hari! Harga Rp 28,9 Juta All-in, pesawat direct Saudia Airlines & hotel dekat pelataran Masjidil Haram/Nabawi. Seat terbatas! Hubungi kami segera.',
      'AKTIF'
    ],
    [
      'PKT-' + ym + '-002',
      'UMRAH',
      'Umrah Plus Turki Eksekutif 12 Hari',
      37500000,
      'PERSEN',
      5,
      'Turkish Airlines, Hotel *5 Makkah & Madinah, City Tour Istanbul & Cappadocia, Bosphorus Cruise, Handling VIP & Perlengkapan lengkap.',
      'https://drive.google.com/drive/my-drive',
      'Ibadah tenang sekaligus tadabbur sejarah Islam di Turki! Paket Umrah Plus Turki 12 Hari bersama Tim Khidmat Latifa hanya Rp 37,5 Juta. Hotel bintang 5 + Bosphorus Cruise. Daftar sekarang sebelum kuota penuh!',
      'AKTIF'
    ],
    [
      'PKT-' + ym + '-003',
      'HAJI',
      'Haji Khusus Furoda Resmi (Tanpa Antre)',
      245000000,
      'FLAT',
      5000000,
      'Visa Mujamalah Resmi, Maktab VIP Arafah & Mina, Hotel *5 pelataran Masjidil Haram, Pembimbing Hujjaj senior, Manasik intensif.',
      'https://drive.google.com/drive/my-drive',
      'Wujudkan niat suci berhaji tahun ini tanpa antre puluhan tahun melalui Program Haji Khusus Furoda Resmi Tim Khidmat Latifa. Fasilitas Maktab VIP & hotel pelataran. Konsultasi gratis sekarang!',
      'AKTIF'
    ],
    [
      'PKT-' + ym + '-004',
      'TOUR_HALAL',
      'Halal Tour 3 Negara (Singapura - Malaysia - Thailand) 6 Hari',
      9850000,
      'PERSEN',
      6,
      'Tiket PP Bagasi 20kg, Hotel *3/4 nyaman, 100% makanan Halal terjamin, waktu shalat terjaga, Tour Leader ramah keluarga.',
      'https://drive.google.com/drive/my-drive',
      'Liburan keluarga penuh berkah ke 3 Negara Asia Tenggara hanya Rp 9,85 Juta! Dijamin 100% kuliner halal & jadwal shalat terjaga bersama Tim Khidmat Latifa. Yuk amankan seat keluarga Anda!',
      'AKTIF'
    ]
  ];

  sheet.getRange(2, 1, packages.length, packages[0].length).setValues(packages);
}

function seedJadwal_(ss) {
  var sheet = ss.getSheetByName('JADWAL');
  var ym = setupYmStr_();
  var now = setupNowStr_();

  var schedules = [
    [
      'JDW-' + ym + '-001',
      'PKT-' + ym + '-001',
      'Umrah Syawal Barokah 9 Hari (Quad)',
      '2027-03-15',
      45,
      'Keberangkatan CGK Direct Saudia Airlines — Gelombang 1',
      'AKTIF',
      now
    ],
    [
      'JDW-' + ym + '-002',
      'PKT-' + ym + '-002',
      'Umrah Plus Turki Eksekutif 12 Hari',
      '2027-04-10',
      35,
      'Keberangkatan CGK via Istanbul — Musim Semi Turki',
      'AKTIF',
      now
    ],
    [
      'JDW-' + ym + '-003',
      'PKT-' + ym + '-004',
      'Halal Tour 3 Negara (Singapura - Malaysia - Thailand) 6 Hari',
      '2027-02-20',
      30,
      'Grup Libur Sekolah & Keluarga',
      'AKTIF',
      now
    ]
  ];

  sheet.getRange(2, 1, schedules.length, schedules[0].length).setValues(schedules);
}

function seedProspek_(ss) {
  var sheet = ss.getSheetByName('PROSPEK');
  var ym = setupYmStr_();
  var now = setupNowStr_();

  var prospects = [
    [
      'PRS-' + ym + '-001',
      'USR-' + ym + '-002',
      'Ustadz Ridwan Hakim',
      'PKT-' + ym + '-001',
      'Umrah Syawal Barokah 9 Hari (Quad)',
      'Hj. Siti Aminah',
      '6281344556677',
      2,
      '2027-03-15',
      28900000,
      2500000,
      'Sudah DP',
      'SIAP_CAIR',
      'Sudah transfer DP Rp 10 juta untuk 2 pax bersama suami.',
      'DP terverifikasi bagian keuangan. Komisi siap diproses.',
      now,
      now,
      '3273014505750002',
      'JDW-' + ym + '-001',
      '2027-03-15 — Umrah Syawal Barokah 9 Hari (Quad)'
    ],
    [
      'PRS-' + ym + '-002',
      'USR-' + ym + '-002',
      'Ustadz Ridwan Hakim',
      'PKT-' + ym + '-002',
      'Umrah Plus Turki Eksekutif 12 Hari',
      'Bpk. Hendra Kusuma',
      '6285211223344',
      1,
      '2027-04-10',
      37500000,
      1875000,
      'Prospek Aktif',
      'PENDING',
      'Masih diskusi jadwal cuti kantor dengan keluarga.',
      'Tim CS sudah mengirimkan itinerary detail via WhatsApp.',
      now,
      now,
      '',
      'JDW-' + ym + '-002',
      '2027-04-10 — Umrah Plus Turki Eksekutif 12 Hari'
    ]
  ];

  sheet.getRange(2, 1, prospects.length, prospects[0].length).setValues(prospects);
}

function seedJamaahDetail_(ss) {
  var sheet = ss.getSheetByName('JAMAAHDETAIL');
  var ym = setupYmStr_();
  var now = setupNowStr_();

  var details = [
    [
      'JMH-' + ym + '-001',
      'PRS-' + ym + '-001',
      1,
      'Hj. Siti Aminah',
      '3273014505750002',
      '6281344556677',
      'Perempuan',
      '',
      '',
      '',
      '',
      'BELUM_LENGKAP',
      now
    ],
    [
      'JMH-' + ym + '-002',
      'PRS-' + ym + '-001',
      2,
      'H. Abdul Karim',
      '3273011203700001',
      '6281344556678',
      'Laki-laki',
      '',
      '',
      '',
      '',
      'BELUM_LENGKAP',
      now
    ],
    [
      'JMH-' + ym + '-003',
      'PRS-' + ym + '-002',
      1,
      'Bpk. Hendra Kusuma',
      '',
      '6285211223344',
      'Laki-laki',
      '',
      '',
      '',
      '',
      'BELUM_LENGKAP',
      now
    ]
  ];

  sheet.getRange(2, 1, details.length, details[0].length).setValues(details);
}

function cleanupEmptyDefaultSheet_(ss) {
  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) {
    if (defaultSheet.getLastRow() === 0 && defaultSheet.getLastColumn() === 0) {
      ss.deleteSheet(defaultSheet);
    }
  }
}

function ensureDailyExpirationTrigger_() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'expireOldProspects') {
      return;
    }
  }
  ScriptApp.newTrigger('expireOldProspects')
    .timeBased()
    .everyDays(1)
    .atHour(1)
    .create();
}
