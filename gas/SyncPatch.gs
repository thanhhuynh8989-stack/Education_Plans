// ============================================================================
// SyncPatch.gs — BẢN VÁ BACKEND GOOGLE APPS SCRIPT TOÀN DIỆN (Education Plan)
// ============================================================================
// Bao gồm:
//  1. Phân quyền RBAC (Phương án B khóa Hệ số môn GV thường, chỉ TBM/TK/PK/ADMIN
//     được duyệt lớp ngoài TKB, sửa hệ số môn & cấu hình DM_HE_SO_DAC_BIET)
//  2. Quy tắc hệ số động theo ngưỡng sĩ số (DM_HE_SO_DAC_BIET, ranh giới SV >= Ngưỡng)
//  3. Ghi dấu vết người chỉnh sửa vào cột AK (Log_Update) & tag [FACTOR_APPROVED]
//  4. Chuẩn hóa số thập phân dấu '.' / ',' (< 1000) và tổng giờ cột Q (DS_GV)
//  5. Upload TKB theo lô nguyên tử (_TKB_STAGING) & Đồng bộ gộp thông minh từng dòng
//
// Đấu nối 6 action vào doPost(e):
//  - saveTeacherDetails      -> handleSaveTeacherDetails_(payload, sessionUser)
//  - updateClassAssignment   -> handleUpdateClassAssignment_(payload, sessionUser)
//  - importTkbData           -> handleImportTkbData_(payload, sessionUser)
//  - startBatchSync          -> handleBatchSyncSmartMerge_(payload, sessionUser)
//  - getSpecialCourseRules   -> handleGetSpecialCourseRules_(payload, sessionUser)
//  - saveSpecialCourseRules  -> handleSaveSpecialCourseRules_(payload, sessionUser)
// ============================================================================

const TKB_COLS_ = {
  NAM_HOC: 1,     // A
  HK: 2,          // B
  MA_CHU: 3,      // C
  MA_SO: 4,       // D
  TEN_MON: 5,     // E
  SO_TC: 6,       // F
  KHOA: 7,        // G
  TEN_LOP: 8,     // H
  KHOI: 9,        // I
  LOAI: 11,       // K
  MA_GV: 15,      // O
  TEN_GV: 16,     // P
  SO_GIO: 20,     // T
  SO_SV: 26,      // Z
  HE_SO: 28,      // AB (Hệ số áp dụng thực tế)
  HE_SO_GOC: 30,  // AD (Hệ số gốc theo SV / DMHP)
  THEO_GIO: 32,   // AF (Quy chuẩn tính theo giờ)
  THEO_SV: 33,    // AG (Quy chuẩn tính theo SV)
  HS_THEO_GIO: 35,// AI (Hệ số theo giờ mặc định)
  GIO_HD: 36,     // AJ (Số giờ HD định mức)
  LOG_AK: 37      // AK (Log_Update)
};

const SPECIAL_RULES_SHEET_NAME_ = "DM_HE_SO_DAC_BIET";
const SPECIAL_RULES_HEADERS_ = [
  "Khoa", "Mã chữ", "Mã số", "Mã ghép", "Tên học phần", "Loại lớp",
  "Ngưỡng SV", "Điều kiện vượt", "ĐVT đạt ngưỡng", "Số giờ mặc định",
  "Hệ số mặc định", "ĐVT thấp hơn", "Hệ số theo SV", "Hiệu lực",
  "Ghi chú", "Cập nhật cuối"
];

function normalizeMaGV_(val) {
  if (val === undefined || val === null) return "";
  return String(val).trim().replace(/^0+(?=\d)/, "").toLowerCase();
}

function isTruthyLock_(val) {
  if (val === true) return true;
  const s = String(val === undefined || val === null ? "" : val).trim().toUpperCase();
  return s === "LOCK" || s === "TRUE" || s === "1" || s === "KHÓA" || s === "KHOA" || s === "YES";
}

function letterToColumn_(letter) {
  const s = String(letter || "").trim().toUpperCase();
  if (!s || !/^[A-Z]+$/.test(s)) return 1;
  let col = 0;
  for (let i = 0; i < s.length; i++) {
    col = col * 26 + (s.charCodeAt(i) - 64);
  }
  return col;
}

function extractSpreadsheetId_(val) {
  const s = String(val === undefined || val === null ? "" : val).trim();
  if (!s) return "";
  const urlMatch = s.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  if (urlMatch) return urlMatch[1];
  const rawMatch = s.match(/^[a-zA-Z0-9_-]{25,}$/);
  if (rawMatch) return rawMatch[0];
  return "";
}

function getMasterConfigTeacherMap_(wsConfig) {
  const map = {};
  if (!wsConfig || wsConfig.getLastRow() < 2) return map;
  const rows = wsConfig.getRange(2, 13, wsConfig.getLastRow() - 1, 4).getValues();
  for (let i = 0; i < rows.length; i++) {
    const norm = normalizeMaGV_(rows[i][0]);
    if (!norm) continue;
    const rawLink = String(rows[i][1] || "").trim();
    map[norm] = {
      rowIndex: i + 2,
      fileUrl: rawLink,
      fileId: extractSpreadsheetId_(rawLink),
      isLocked: isTruthyLock_(rows[i][2]),
      gioQuyChuan: parseSheetTotalNumber_(rows[i][3], 0)
    };
  }
  return map;
}

function resolvePersonalFileId_(dsRow, cfgEntry, fallbackUrl) {
  // Ưu tiên 1: Cột T (index 19 - File thống kê trên DS_GV)
  if (dsRow && dsRow.length > 19) {
    const idT = extractSpreadsheetId_(dsRow[19]);
    if (idT) return idT;
  }
  // Ưu tiên 2: Cột I (index 8 - ID file trên DS_GV)
  if (dsRow && dsRow.length > 8) {
    const idI = extractSpreadsheetId_(dsRow[8]);
    if (idI) return idI;
  }
  // Ưu tiên 3: MASTER!CONFIG (M2:P...)
  if (cfgEntry && (cfgEntry.fileId || cfgEntry.fileUrl)) {
    const idCfg = cfgEntry.fileId || extractSpreadsheetId_(cfgEntry.fileUrl);
    if (idCfg) return idCfg;
  }
  // Ưu tiên 4: fallbackUrl từ payload
  if (fallbackUrl) {
    const idFb = extractSpreadsheetId_(fallbackUrl);
    if (idFb) return idFb;
  }
  // Dự phòng cuối: quét mọi cột trong dòng DS_GV tìm link Google Sheets
  if (dsRow) {
    for (let c = 0; c < dsRow.length; c++) {
      const s = String(dsRow[c] || "").trim();
      if (s.indexOf("docs.google.com/spreadsheets") !== -1) {
        const idAny = extractSpreadsheetId_(s);
        if (idAny) return idAny;
      }
    }
  }
  return "";
}

/**
 * Xác định quyền Quản lý (TBM, TK, PK, ADMIN) trực tiếp từ DS_GV hoặc sessionUser (không tin hoàn toàn client!)
 */
function resolveRequesterInfo_(wsDsGv, payload, sessionUser) {
  const maGV = String((sessionUser && sessionUser.maGV) || payload.requesterMaGV || payload.maGV || "").trim();
  const maNorm = normalizeMaGV_(maGV);
  let role = String((sessionUser && sessionUser.role) || payload.requesterRole || "").trim();
  let hoTen = String((sessionUser && sessionUser.hoTen) || payload.requesterName || "").trim();
  let isAdmin = Boolean((sessionUser && sessionUser.isAdmin) || payload.isAdmin);
  let isManager = Boolean((sessionUser && sessionUser.isManager) || payload.isManager || isAdmin);

  // Xác minh lại trực tiếp từ DS_GV (Cột H: CHỨC VỤ, Cột P: Ký hiệu chức vụ)
  if (wsDsGv && maNorm) {
    const dsVals = wsDsGv.getDataRange().getValues();
    for (let r = 1; r < dsVals.length; r++) {
      if (dsVals[r][0] && normalizeMaGV_(dsVals[r][0]) === maNorm) {
        if (!hoTen && dsVals[r][1]) hoTen = String(dsVals[r][1]).trim();
        const chucVu = String(dsVals[r][7] || "").trim().toUpperCase();   // Cột H
        const kyHieu = String(dsVals[r][15] || "").trim().toUpperCase();  // Cột P
        const combined = (chucVu + " " + kyHieu).trim();
        if (!role) role = kyHieu || chucVu || "GV";

        if (["ADMIN", "PDT", "PHÒNG ĐÀO TẠO", "SUPERADMIN"].some(k => combined.indexOf(k) !== -1)) {
          isAdmin = true;
          isManager = true;
        } else if (["TBM", "TK", "PK", "PTK", "CNK", "PCNK", "TRƯỞNG BỘ MÔN", "TRƯỞNG KHOA", "PHÓ KHOA", "QUẢN LÝ"].some(k => combined.indexOf(k) !== -1)) {
          isManager = true;
        }
        break;
      }
    }
  }

  return {
    maGV: maGV || "SYSTEM",
    hoTen: hoTen,
    role: isAdmin ? "ADMIN" : (role || (isManager ? "QL" : "GV")),
    isAdmin: isAdmin,
    isManager: isManager,
    canApproveNonTkb: Boolean(isAdmin || isManager),      // Chỉ TBM, TK, PK, ADMIN mới được duyệt lớp ngoài TKB
    canEditCourseFactor: Boolean(isAdmin || isManager),   // Phương án B: Chỉ TBM, TK, PK, ADMIN được sửa hệ số môn
    canManageSpecialRules: Boolean(isAdmin || isManager)  // Quản trị / Lãnh đạo Khoa cấu hình DM_HE_SO_DAC_BIET
  };
}

/**
 * Định dạng chuỗi ghi vết chuẩn vào cột AK (Log_Update) của MASTER!TKB
 * Ví dụ: "141141004 (TBM) [APPROVED] (27/12/2026 17:45:10)"
 */
function formatTkbAuditLog_(reqInfo, actionTag) {
  const nowStr = Utilities.formatDate(new Date(), "GMT+7", "dd/MM/yyyy HH:mm:ss");
  const actor = reqInfo.hoTen
    ? `${reqInfo.maGV} - ${reqInfo.hoTen} (${reqInfo.role})`
    : `${reqInfo.maGV} (${reqInfo.role})`;
  return `${actor} [${actionTag}] (${nowStr})`;
}

/**
 * Chuẩn hóa số thập phân cho dữ liệu NHẬP LIỆU (< 1000) trước khi ghi lên File cá nhân / TKB.
 * Mọi dấu "," hoặc "." đều được quy về dấu thập phân chuẩn JS Number (vd "0,6" -> 0.6, "1,250" -> 1.25).
 */
function parseInputDecimal_(val, fallback) {
  if (typeof val === "number" && !isNaN(val) && isFinite(val)) return val;
  if (val === undefined || val === null || val === "") return fallback !== undefined ? fallback : 0;
  let s = String(val).replace(/\s+/g, "").replace(/[^\d.,-]/g, "");
  if (!s || s === "-" || s === "." || s === ",") return fallback !== undefined ? fallback : 0;
  s = s.replace(/,/g, ".");
  const parts = s.split(".");
  if (parts.length > 2) {
    const dec = parts.pop();
    s = parts.join("") + "." + dec;
  }
  const n = Number(s);
  return isNaN(n) || !isFinite(n) ? (fallback !== undefined ? fallback : 0) : n;
}

/**
 * Chuẩn hóa số TỔNG đọc từ Google Sheets (F273 / cột Q DS_GV — có thể >= 1000 như "1.027,80" hoặc "1,114.16").
 */
function parseSheetTotalNumber_(val, fallback) {
  if (typeof val === "number" && !isNaN(val) && isFinite(val)) return val;
  if (val === undefined || val === null || val === "") return fallback !== undefined ? fallback : 0;
  let s = String(val).replace(/\s+/g, "").replace(/[^\d.,-]/g, "");
  if (!s || s === "-" || s === "." || s === ",") return fallback !== undefined ? fallback : 0;
  if (s.indexOf(",") !== -1 && s.indexOf(".") !== -1) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (s.indexOf(",") !== -1) {
    s = s.replace(",", ".");
  }
  const n = Number(s);
  return isNaN(n) || !isFinite(n) ? (fallback !== undefined ? fallback : 0) : n;
}

function normalizeSemesterValue_(rawHk) {
  const s = String(rawHk === undefined || rawHk === null ? "" : rawHk).trim().toUpperCase();
  if (!s) return "";
  if (s === "1" || s === "HK1" || s === "HKI" || s === "HK 1" || s === "HK I") return 1;
  if (s === "2" || s === "HK2" || s === "HKII" || s === "HK 2" || s === "HK II") return 2;
  if (s.indexOf("HÈ") !== -1 || s === "HE" || s === "HK HE" || s === "3") return "HÈ";
  const n = Number(s);
  return isNaN(n) ? s : n;
}

function normalizeSemesterKey_(rawHk) {
  return String(normalizeSemesterValue_(rawHk)).trim().toUpperCase();
}

function makeTkbClassKey_(hk, maChu, maSo, khoi, loai) {
  return [
    normalizeSemesterKey_(hk),
    String(maChu || "").trim().toUpperCase(),
    String(maSo || "").trim().toUpperCase(),
    String(khoi || "").trim().toUpperCase(),
    String(loai || "").trim().toUpperCase()
  ].join("|");
}

function findPersonalReportSheet_(ss, teacherName, maGV) {
  const skipNames = { HE_THONG_MA_MON: true, HS: true, DM_HOC_PHAN: true, CONFIG: true };
  const last4 = String(maGV || "").trim().slice(-4);
  const sheets = ss.getSheets();

  if (last4) {
    for (let i = 0; i < sheets.length; i++) {
      const name = sheets[i].getName();
      if (!skipNames[name.toUpperCase()] && name.indexOf(last4) !== -1) return sheets[i];
    }
  }
  for (let i = 0; i < sheets.length; i++) {
    const name = sheets[i].getName();
    if (!sheets[i].isSheetHidden() && !skipNames[name.toUpperCase()]) return sheets[i];
  }
  return sheets[0] || null;
}

function parseZoneBounds_(sheet, wsConfig, zoneIndex0) {
  const allVals = sheet.getDataRange().getValues();
  const zoneConfigs = wsConfig.getRange("E2:K5").getValues();
  const defaultLimits = [80, 80, 40, 20];
  const cfg = zoneConfigs[zoneIndex0];
  const keyStart = String(cfg[1] || "").trim().toLowerCase();
  const offsetStart = parseInt(cfg[2], 10) || 3;
  const scanColIdx = letterToColumn_(String(cfg[5] || "A").trim()) - 1;

  let headerRow = -1;
  for (let i = 0; i < allVals.length; i++) {
    const cell = allVals[i][scanColIdx];
    if (cell && String(cell).trim().toLowerCase().indexOf(keyStart) !== -1) {
      headerRow = i + 1;
      break;
    }
  }
  if (headerRow === -1) return null;

  const startRow = headerRow + offsetStart;
  let endRow = startRow + defaultLimits[zoneIndex0] - 1;
  for (let i = startRow; i < allVals.length; i++) {
    const aVal = String(allVals[i][0] || "").trim().toUpperCase();
    if (aVal.indexOf("TỔNG CỘNG") !== -1) {
      endRow = i;
      break;
    }
  }
  const maxRows = Math.max(0, endRow - startRow + 1);
  return { startRow, maxRows, allVals };
}

function normalizeCourseCode_(maChu, maSo) {
  return `${String(maChu || "").trim()}${String(maSo || "").trim()}`.replace(/\s+/g, "").toUpperCase();
}

function makeSpecialRuleKey_(maGhepOrChu, loaiOrMaSo, loaiMaybe) {
  const hasThree = loaiMaybe !== undefined;
  const maGhep = hasThree ? normalizeCourseCode_(maGhepOrChu, loaiOrMaSo) : normalizeCourseCode_(maGhepOrChu, "");
  const loai = String(hasThree ? loaiMaybe : (loaiOrMaSo || "")).trim().toUpperCase();
  return (maGhep && loai) ? `${maGhep}|${loai}` : "";
}

/**
 * Trích xuất hệ số đã được Quản lý duyệt từ chuỗi log cột AK: "[FACTOR_APPROVED:0.8]" -> 0.8 (hoặc null).
 */
function extractApprovedFactorFromLog_(logStr) {
  const m = String(logStr || "").match(/\[FACTOR_APPROVED:([0-9.,]+)\]/i);
  if (!m) return null;
  const n = parseInputDecimal_(m[1], NaN);
  return (isFinite(n) && n > 0) ? n : null;
}

/**
 * Đảm bảo sheet DM_HE_SO_DAC_BIET tồn tại trong MASTER.
 * Nếu chưa có -> tự tạo và khởi tạo sẵn từ Sheet9 (danh sách học phần đặc biệt Khoa Xây dựng) nếu tồn tại!
 */
function ensureSpecialRulesSheet_(ssMaster) {
  let ws = ssMaster.getSheetByName(SPECIAL_RULES_SHEET_NAME_);
  if (ws) return ws;

  ws = ssMaster.insertSheet(SPECIAL_RULES_SHEET_NAME_);
  ws.getRange(1, 1, 1, SPECIAL_RULES_HEADERS_.length).setValues([SPECIAL_RULES_HEADERS_]).setFontWeight("bold");
  ws.setFrozenRows(1);

  const wsSeed = ssMaster.getSheetByName("Sheet9");
  if (wsSeed && wsSeed.getLastRow() > 1) {
    const seedVals = wsSeed.getDataRange().getValues();
    const nowStr = Utilities.formatDate(new Date(), "GMT+7", "dd/MM/yyyy HH:mm:ss");
    const initRows = [];
    for (let r = 1; r < seedVals.length; r++) {
      const maChu = String(seedVals[r][0] || "").trim().toUpperCase();
      const maSo = String(seedVals[r][1] || "").trim();
      const tenHP = String(seedVals[r][3] || "").trim();
      const loai = String(seedVals[r][4] || "PRJ").trim().toUpperCase();
      if (!maChu || !maSo) continue;
      const maGhep = normalizeCourseCode_(maChu, maSo);
      const soGio = parseInputDecimal_(seedVals[r][6], 0);
      const hsGio = parseInputDecimal_(seedVals[r][7], 0.8) || 0.8;
      const hsSv = parseInputDecimal_(seedVals[r][10], 1) || 1;
      // Tự tính ngưỡng SV mặc định từ điểm hòa vốn (VD 30*0.8/1.28 = 19 SV); nếu không có giờ HD -> 0 (luôn tính theo SV)
      const nguongSV = (soGio > 0 && hsSv > 0) ? Math.ceil((soGio * hsGio) / hsSv) : 0;
      initRows.push([
        "KHOA XÂY DỰNG", maChu, /^\d+$/.test(maSo) ? Number(maSo) : maSo, maGhep, tenHP, loai,
        nguongSV, ">=", "Giờ", soGio > 0 ? soGio : "", hsGio, "SV", hsSv, true,
        "Khởi tạo tự động từ Sheet9 — Quản trị/Khoa có thể điều chỉnh giới hạn SV trên Web", nowStr
      ]);
    }
    if (initRows.length > 0) {
      ws.getRange(2, 1, initRows.length, SPECIAL_RULES_HEADERS_.length).setValues(initRows);
    }
  }
  return ws;
}

function readSpecialRulesList_(ssMaster) {
  const ws = ensureSpecialRulesSheet_(ssMaster);
  const vals = ws.getDataRange().getValues();
  const out = [];
  for (let r = 1; r < vals.length; r++) {
    const row = vals[r];
    const maChu = String(row[1] || "").trim().toUpperCase();
    const maSo = String(row[2] || "").trim();
    const maGhep = String(row[3] || "").trim().toUpperCase() || normalizeCourseCode_(maChu, maSo);
    const loaiLop = String(row[5] || "PRJ").trim().toUpperCase();
    if (!maGhep || !loaiLop) continue;
    const hieuLuc = !(row[13] === false || String(row[13] === undefined ? "TRUE" : row[13]).trim().toUpperCase() === "FALSE" || String(row[13]).trim() === "0");
    out.push({
      rowIndex: r + 1,
      khoa: String(row[0] || "").trim(),
      maChu,
      maSo,
      maGhep,
      tenHP: String(row[4] || "").trim(),
      loaiLop,
      nguongSV: Math.max(0, Math.round(parseInputDecimal_(row[6], 0))),
      dieuKienVuot: String(row[7] || ">=").trim() === ">" ? ">" : ">=",
      vuotDVT: String(row[8] || "Giờ").trim() || "Giờ",
      vuotSoGio: Math.max(0, parseInputDecimal_(row[9], 0)),
      vuotHeSo: parseInputDecimal_(row[10], 0.8) || 0.8,
      thapDVT: String(row[11] || "SV").trim() || "SV",
      thapHeSoSV: parseInputDecimal_(row[12], 1) || 1,
      hieuLuc,
      ghiChu: String(row[14] || "").trim(),
      updatedAt: String(row[15] || "").trim()
    });
  }
  return out;
}

function buildSpecialRulesMap_(ssMaster) {
  const list = readSpecialRulesList_(ssMaster);
  const map = {};
  list.forEach(rule => {
    if (!rule.hieuLuc) return;
    const key = makeSpecialRuleKey_(rule.maGhep, rule.loaiLop);
    if (key) map[key] = rule;
  });
  return map;
}

/**
 * Đánh giá quy tắc hệ số đặc biệt theo sĩ số (đồng bộ 1:1 với AppUtils.evaluateSpecialCourseRule trên Frontend):
 * - Nếu soSV == nguongSV (hoặc lớn hơn, theo toán tử mặc định ">=") -> tính theo mặc định (ĐVT Giờ × Hệ số mặc định).
 * - Nếu soSV < nguongSV -> tính theo Số lượng SV × Hệ số SV đặc biệt.
 * - Lớp vẫn giữ nguyên ở Vùng 2 đúng Loại lớp.
 */
function evaluateSpecialCourseRule_(rule, soSV, fallbackSoGio) {
  if (!rule || !rule.hieuLuc) return null;
  const sv = Math.max(0, Math.round(parseInputDecimal_(soSV, 0)));
  const thr = Math.max(0, Math.round(parseInputDecimal_(rule.nguongSV, 0)));
  const op = rule.dieuKienVuot === ">" ? ">" : ">=";
  const isAtOrAbove = thr > 0 ? (op === ">" ? (sv > thr) : (sv >= thr)) : false;

  if (isAtOrAbove) {
    const fbGio = Math.max(0, parseInputDecimal_(fallbackSoGio, 0));
    const soLuong = rule.vuotSoGio > 0 ? rule.vuotSoGio : (fbGio > 0 ? fbGio : 30);
    const heSo = rule.vuotHeSo > 0 ? rule.vuotHeSo : 0.8;
    return {
      isAtOrAbove: true,
      donViTinh: rule.vuotDVT || "Giờ",
      soLuong: soLuong,
      heSo: heSo,
      soGioRef: soLuong,
      heSoGioRef: heSo,
      heSoSvRef: rule.thapHeSoSV > 0 ? rule.thapHeSoSV : 1
    };
  }
  const heSoSv = rule.thapHeSoSV > 0 ? rule.thapHeSoSV : 1;
  const fbGio = Math.max(0, parseInputDecimal_(fallbackSoGio, 0));
  return {
    isAtOrAbove: false,
    donViTinh: rule.thapDVT || "SV",
    soLuong: sv,
    heSo: heSoSv,
    soGioRef: rule.vuotSoGio > 0 ? rule.vuotSoGio : fbGio,
    heSoGioRef: rule.vuotHeSo > 0 ? rule.vuotHeSo : 0.8,
    heSoSvRef: heSoSv
  };
}

function handleGetSpecialCourseRules_(payload, sessionUser) {
  try {
    const ssMaster = SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
    const rules = readSpecialRulesList_(ssMaster);
    return { success: true, rules: rules, count: rules.length };
  } catch (e) {
    return { success: false, message: "Lỗi tải DM_HE_SO_DAC_BIET: " + e.toString() };
  }
}

function handleSaveSpecialCourseRules_(payload, sessionUser) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const ssMaster = SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
    const ssDsGv = SpreadsheetApp.openById(APP_CFG.SET_DTU_SPREADSHEET_ID);
    const wsDsGv = ssDsGv.getSheetByName("DS_GV") || ssDsGv.getSheets()[0];
    const reqInfo = resolveRequesterInfo_(wsDsGv, payload, sessionUser);
    if (!reqInfo.canManageSpecialRules) {
      return { success: false, message: "Chỉ Quản trị / Lãnh đạo Khoa (ADMIN, TK, PK, TBM) mới được cập nhật DM_HE_SO_DAC_BIET!" };
    }

    const incoming = Array.isArray(payload.rules) ? payload.rules : [];
    const ws = ensureSpecialRulesSheet_(ssMaster);
    const stamp = formatTkbAuditLog_(reqInfo, "SAVE_RULE");
    const seenKeys = {};
    const rowsToWrite = [];

    incoming.forEach(r => {
      const maChu = String(r.maChu || "").trim().toUpperCase();
      const maSoStr = String(r.maSo || "").trim();
      const maGhep = normalizeCourseCode_(r.maGhep || maChu, r.maGhep ? "" : maSoStr);
      const loai = String(r.loaiLop || "PRJ").trim().toUpperCase();
      const key = makeSpecialRuleKey_(maGhep, loai);
      if (!key || seenKeys[key]) return;
      seenKeys[key] = true;

      const nguongSV = Math.max(0, Math.round(parseInputDecimal_(r.nguongSV, 0)));
      const op = String(r.dieuKienVuot || ">=").trim() === ">" ? ">" : ">=";
      const vuotDVT = String(r.vuotDVT || "Giờ").trim() || "Giờ";
      const vuotSoGio = Math.max(0, parseInputDecimal_(r.vuotSoGio, 0));
      const vuotHeSo = parseInputDecimal_(r.vuotHeSo, 0.8) || 0.8;
      const thapDVT = String(r.thapDVT || "SV").trim() || "SV";
      const thapHeSoSV = parseInputDecimal_(r.thapHeSoSV, 1) || 1;
      const hieuLuc = r.hieuLuc !== false && String(r.hieuLuc === undefined ? "TRUE" : r.hieuLuc).trim().toUpperCase() !== "FALSE";

      rowsToWrite.push([
        String(r.khoa || "").trim(),
        maChu,
        /^\d+$/.test(maSoStr) ? Number(maSoStr) : maSoStr,
        maGhep,
        String(r.tenHP || "").trim(),
        loai,
        nguongSV,
        op,
        vuotDVT,
        vuotSoGio > 0 ? vuotSoGio : "",
        vuotHeSo,
        thapDVT,
        thapHeSoSV,
        hieuLuc,
        String(r.ghiChu || "").trim(),
        stamp
      ]);
    });

    const oldLast = ws.getLastRow();
    ws.getRange(1, 1, 1, SPECIAL_RULES_HEADERS_.length).setValues([SPECIAL_RULES_HEADERS_]);
    if (rowsToWrite.length > 0) {
      ws.getRange(2, 1, rowsToWrite.length, SPECIAL_RULES_HEADERS_.length).setValues(rowsToWrite);
    }
    if (oldLast > rowsToWrite.length + 1) {
      ws.getRange(rowsToWrite.length + 2, 1, oldLast - (rowsToWrite.length + 1), SPECIAL_RULES_HEADERS_.length).clearContent();
    }
    SpreadsheetApp.flush();

    return {
      success: true,
      count: rowsToWrite.length,
      rules: readSpecialRulesList_(ssMaster),
      message: `Đã lưu thành công ${rowsToWrite.length} quy tắc hệ số đặc biệt vào MASTER!${SPECIAL_RULES_SHEET_NAME_}!`
    };
  } catch (e) {
    return { success: false, message: "Lỗi lưu DM_HE_SO_DAC_BIET: " + e.toString() };
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------

function handleSaveTeacherDetails_(payload, sessionUser) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);

  try {
    const maGV_Raw = String(payload.maGV || "").trim();
    const maGV_Norm = normalizeMaGV_(maGV_Raw);
    if (!maGV_Norm) return { success: false, message: "Thiếu mã Giảng viên (maGV)." };

    const ssMaster = SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
    const wsConfig = ssMaster.getSheetByName("CONFIG");
    const ssDsGv = SpreadsheetApp.openById(APP_CFG.SET_DTU_SPREADSHEET_ID);
    const wsDsGv = ssDsGv.getSheetByName("DS_GV") || ssDsGv.getSheets()[0];

    const reqInfo = resolveRequesterInfo_(wsDsGv, payload, sessionUser);

    // 1. KIỂM TRA MASTER LOCK (CONFIG!B24) & KHÓA CÁ NHÂN (MASTER!CONFIG cột O + DS_GV cột Z)
    const isMasterLocked = isTruthyLock_(wsConfig ? wsConfig.getRange("B24").getValue() : "");
    const cfgTeacherMap = getMasterConfigTeacherMap_(wsConfig);
    const cfgEntry = cfgTeacherMap[maGV_Norm] || null;
    const dsData = wsDsGv.getDataRange().getValues();
    let teacherRowIdx = -1;
    let teacherName = String(payload.hoTen || "").trim();
    let personalFileId = "";
    let isIndividualLocked = Boolean(cfgEntry && cfgEntry.isLocked);

    for (let r = 1; r < dsData.length; r++) {
      if (dsData[r][0] && normalizeMaGV_(dsData[r][0]) === maGV_Norm) {
        teacherRowIdx = r + 1;
        if (!teacherName && dsData[r][1]) teacherName = String(dsData[r][1]).trim();
        personalFileId = resolvePersonalFileId_(dsData[r], cfgEntry, payload.fileUrl);
        isIndividualLocked = Boolean(isIndividualLocked || isTruthyLock_(dsData[r][25]));   // Cột Z + CONFIG!O
        break;
      }
    }
    if (teacherRowIdx === -1) return { success: false, message: "Không tìm thấy GV " + maGV_Raw + " trong DS_GV." };

    if (!reqInfo.isManager && isMasterLocked) {
      return { success: false, isLocked: true, isMasterLocked: true, message: "Hệ thống đang bật MASTER LOCK. Không thể lưu!" };
    }
    if (!reqInfo.isManager && isIndividualLocked) {
      return { success: false, isLocked: true, message: "Bảng kê đang ở trạng thái KHÓA CÁ NHÂN. Không thể lưu!" };
    }

    if (!personalFileId) return { success: false, message: "GV chưa có link/ID file cá nhân (Cột T / Cột I trên DS_GV)." };

    // 2. KIỂM SOÁT HỆ SỐ MÔN PHÍA SERVER (PHƯƠNG ÁN B) & QUY TẮC ĐẶC BIỆT THEO SĨ SỐ
    const zones = payload.zones || { v1: payload.classes || [] };
    const personalSs = SpreadsheetApp.openById(personalFileId);
    const personalSheet = findPersonalReportSheet_(personalSs, teacherName, maGV_Raw);
    if (!personalSheet) return { success: false, message: "Không tìm thấy sheet bảng kê hiển thị trong file cá nhân!" };

    const specialRulesMap = buildSpecialRulesMap_(ssMaster);
    const dmhpFactorMap = buildDmhpFactorMap_(ssMaster);
    const existingZonesBeforeSave = readExistingV1ToV4_(personalSheet, wsConfig);
    sanitizeZonesCourseFactors_(zones, existingZonesBeforeSave, specialRulesMap, dmhpFactorMap, reqInfo);

    // 2B. GHI DỮ LIỆU VÙNG 1–6 VÀO FILE CÁ NHÂN (BẢO TOÀN 100% CÔNG THỨC, GHI KIỂU NUMBER)
    writeZonesToPersonalSheet_(personalSheet, wsConfig, zones);

    // 3. BẮT BUỘC FLUSH TRƯỚC KHI ĐỌC F273 -> GHI CỘT Q (DS_GV) & CỘT P (MASTER!CONFIG)
    SpreadsheetApp.flush();
    const liveTotalHours = syncTotalHoursToDsGv_(personalSheet, wsConfig, wsDsGv, teacherRowIdx, payload.totalQuyChuan, maGV_Raw);

    // 4. ĐỒNG BỘ V1 & V2 LÊN MASTER!TKB (CÓ RBAC DUYỆT LỚP NGOÀI TKB + BẢO VỆ HỆ SỐ + GHI LOG USER CỘT AK)
    let tkbResult = { added: 0, updated: 0, claimed: 0, unassigned: 0, pendingApprovalClasses: [] };
    if (payload.syncToTkb !== false) {
      const approvedKeys = reqInfo.canApproveNonTkb && Array.isArray(payload.approvedNonTkbKeys)
        ? payload.approvedNonTkbKeys
        : [];
      const factorOverrideKeys = reqInfo.canEditCourseFactor && Array.isArray(payload.factorOverrideKeys)
        ? payload.factorOverrideKeys
        : [];
      tkbResult = syncV1V2ToMasterTkb_(
        ssMaster,
        maGV_Raw,
        teacherName,
        reqInfo,
        zones.v1 || [],
        zones.v2 || [],
        approvedKeys,
        factorOverrideKeys,
        specialRulesMap
      );
    }

    const pendingCount = tkbResult.pendingApprovalClasses.length;
    const tkbSummary =
      `TKB: +${tkbResult.added} duyệt mới, ${tkbResult.claimed} nhận lại, ${tkbResult.updated} cập nhật, ${tkbResult.unassigned} gỡ phân công` +
      (pendingCount > 0 ? `, ${pendingCount} lớp ngoài TKB chờ QL duyệt` : "");

    return {
      success: true,
      message: `Đã lưu bảng kê (${personalSheet.getName()}) — Tổng quy chuẩn: ${liveTotalHours.toFixed(2)} giờ!`,
      gioQuyChuan: liveTotalHours,
      totalQuyChuan: liveTotalHours,
      dsGvSynced: true,
      pendingApprovalCount: pendingCount,
      pendingApprovalClasses: tkbResult.pendingApprovalClasses,
      tkbSyncResult: tkbResult,
      tkbSyncSummary: tkbSummary
    };
  } catch (err) {
    return { success: false, message: "Lỗi khi lưu bảng kê: " + err.toString() };
  } finally {
    lock.releaseLock();
  }
}

function writeZonesToPersonalSheet_(sheet, wsConfig, zones) {
  const zoneDefs = [
    { key: "v1", editableCols: [2, 3, 6, 7, 8, 9, 11, 12] },        // Bỏ qua D, E, J (HLOOKUP), M, N, O
    { key: "v2", editableCols: [2, 3, 6, 7, 8, 9, 10, 11, 12] },
    { key: "v3", editableCols: [2, 3, 6, 7, 8, 11] },               // Giữ công thức I, J, L, M, N, O
    { key: "v4", editableCols: [2, 3, 6, 7, 8, 11] }                // Giữ công thức I, J, L, M, N, O
  ];

  const START_COL = 2; // Cột B
  const NUM_COLS = 14; // Cột B -> O

  for (let z = 0; z < 4; z++) {
    const def = zoneDefs[z];
    if (zones[def.key] === undefined) continue; // Không đụng vào vùng không được truyền
    const items = Array.isArray(zones[def.key]) ? zones[def.key] : [];
    const bounds = parseZoneBounds_(sheet, wsConfig, z);
    if (!bounds || bounds.maxRows <= 0) continue;

    const range = sheet.getRange(bounds.startRow, START_COL, bounds.maxRows, NUM_COLS);
    const values = range.getValues();
    const formulas = range.getFormulas();

    for (let r = 0; r < bounds.maxRows; r++) {
      for (let c = 0; c < NUM_COLS; c++) {
        if (formulas[r][c]) values[r][c] = formulas[r][c];
      }
      def.editableCols.forEach(col1 => {
        const c = col1 - START_COL;
        if (!formulas[r][c]) values[r][c] = "";
      });
    }

    const count = Math.min(items.length, bounds.maxRows);
    for (let r = 0; r < count; r++) {
      const it = items[r] || {};
      const setIfNoFormula = (col1, val) => {
        const c = col1 - START_COL;
        if (c >= 0 && c < NUM_COLS && !formulas[r][c]) values[r][c] = val;
      };
      const maSoRaw = String(it.maSo || "").trim();
      const maSoVal = /^\d+$/.test(maSoRaw) ? Number(maSoRaw) : maSoRaw;

      setIfNoFormula(2, String(it.maChu || "").trim().toUpperCase());
      setIfNoFormula(3, maSoVal);
      setIfNoFormula(6, String(it.khoiLop || "").trim());
      setIfNoFormula(7, String(it.loaiLop || "").trim().toUpperCase());
      setIfNoFormula(8, normalizeSemesterValue_(it.hocKy));

      if (def.key === "v1") {
        setIfNoFormula(9, Math.round(parseInputDecimal_(it.soSV, 0)));
        setIfNoFormula(11, parseInputDecimal_(it.heSoMon, 1));
        setIfNoFormula(12, parseInputDecimal_(it.soGio, 0));
      } else if (def.key === "v2") {
        setIfNoFormula(9, Math.round(parseInputDecimal_(it.soTinChi ?? it.soTC, 0)));
        setIfNoFormula(10, String(it.donViTinh || "SV").trim());
        setIfNoFormula(11, parseInputDecimal_(it.soLuong ?? it.soSV, 0));
        setIfNoFormula(12, parseInputDecimal_(it.heSo, 1));
      } else if (def.key === "v3") {
        setIfNoFormula(11, Math.round(parseInputDecimal_(it.soLuong ?? it.soBaiCham, 0)));
      } else if (def.key === "v4") {
        setIfNoFormula(11, Math.round(parseInputDecimal_(it.soDe ?? it.soLuong, 0)));
      }
    }
    range.setValues(values);
  }

  // Vùng 5 (Coi thi - 252, Sinh hoạt - 255, CVHT - 258)
  if (Array.isArray(zones.v5)) {
    const allVals = sheet.getDataRange().getValues();
    const findRow = (kw) => {
      for (let i = 0; i < allVals.length; i++) {
        if (allVals[i][0] && String(allVals[i][0]).toLowerCase().indexOf(kw) !== -1) return i + 1;
      }
      return -1;
    };
    [
      { kw: "coi thi", fallback: 252, summer: true },
      { kw: "sinh hoạt", fallback: 255, summer: false },
      { kw: "cố vấn", fallback: 258, summer: false }
    ].forEach((m, idx) => {
      const it = zones.v5[idx];
      if (!it) return;
      const hRow = findRow(m.kw);
      const tRow = hRow !== -1 ? hRow + 1 : m.fallback;
      const writeNum = (col1, v) => {
        const cell = sheet.getRange(tRow, col1);
        if (!cell.getFormula()) cell.setValue(parseInputDecimal_(v, 0));
      };
      writeNum(13, it.hocKy1);
      writeNum(14, it.hocKy2);
      if (m.summer) writeNum(15, it.hocKyHe);
    });
  }

  // Vùng 6 / NCKH (Cột N các dòng 262..265)
  if (Array.isArray(zones.v6)) {
    const fallbackRows = [262, 263, 264, 265];
    zones.v6.forEach((it, idx) => {
      if (!it || idx >= fallbackRows.length) return;
      const tRow = Number(it.rowNum) || fallbackRows[idx];
      const cellN = sheet.getRange(tRow, 14);
      if (!cellN.getFormula()) cellN.setValue(parseInputDecimal_(it.cotN ?? it.quyChuan, 0));
      if (idx >= 2 && it.tenMon) {
        const cellB = sheet.getRange(tRow, 2);
        if (!cellB.getFormula()) cellB.setValue(String(it.tenMon).trim());
      }
    });
  }
}

function syncTotalHoursToDsGv_(personalSheet, wsConfig, wsDsGv, teacherRowIdx, clientFallbackTotal, maGVOpt) {
  const targetCellAddr = String((wsConfig && wsConfig.getRange("AK2").getValue()) || "F273").trim();
  const colLetter = String((wsConfig && wsConfig.getRange("AK4").getValue()) || "Q").trim().toUpperCase();
  const colIdx = letterToColumn_(colLetter);

  let rawVal = personalSheet.getRange(targetCellAddr).getValue();
  if (rawVal === "" || rawVal === null || isNaN(parseSheetTotalNumber_(rawVal, NaN))) {
    const scan = personalSheet.getRange("A250:F290").getValues();
    for (let i = 0; i < scan.length; i++) {
      if (String(scan[i][0] || "").toUpperCase().indexOf("TỔNG QUI CHUẨN") !== -1) {
        rawVal = scan[i][5];
        break;
      }
    }
  }

  let totalHours = parseSheetTotalNumber_(rawVal, NaN);
  if (isNaN(totalHours)) totalHours = parseSheetTotalNumber_(clientFallbackTotal, 0);
  totalHours = Math.round(totalHours * 100) / 100;

  if (wsDsGv && teacherRowIdx && teacherRowIdx >= 2) {
    wsDsGv.getRange(teacherRowIdx, colIdx).setValue(totalHours);
  }

  // Đồng bộ kèm cột P (cột 16) trên MASTER!CONFIG nếu có dòng tương ứng của GV
  if (wsConfig && wsConfig.getLastRow() >= 2) {
    const maTarget = normalizeMaGV_(maGVOpt || (wsDsGv && teacherRowIdx >= 2 ? wsDsGv.getRange(teacherRowIdx, 1).getValue() : ""));
    if (maTarget) {
      const mVals = wsConfig.getRange(2, 13, wsConfig.getLastRow() - 1, 1).getValues();
      for (let r = 0; r < mVals.length; r++) {
        if (normalizeMaGV_(mVals[r][0]) === maTarget) {
          wsConfig.getRange(r + 2, 16).setValue(totalHours);
          break;
        }
      }
    }
  }

  return totalHours;
}

/**
 * Thực thi Phương án B phía Server:
 * - Nếu người lưu KHÔNG phải TBM/TK/PK/ADMIN (reqInfo.canEditCourseFactor === false):
 *   + V1: Giữ nguyên Hệ số môn gốc từ file cá nhân hiện có (hoặc tra DM_HOC_PHAN nếu là dòng thêm mới).
 *   + V2: Nếu khớp quy tắc DM_HE_SO_DAC_BIET -> tự tính chắc chắn (SV >= Ngưỡng -> ĐVT Giờ + Hệ số mặc định; SV < Ngưỡng -> ĐVT SV + Hệ số SV),
 *         nếu không -> giữ nguyên Hệ số gốc từ file cá nhân / DM_HOC_PHAN.
 * - Nếu là TBM/TK/PK/ADMIN: Cho phép điều chỉnh hệ số và ghi nhận factorOverrideApproved.
 */
function sanitizeZonesCourseFactors_(zones, existingZones, specialRulesMap, dmhpFactorMap, reqInfo) {
  if (!zones || reqInfo.canEditCourseFactor) return;

  const mapExisting = (list) => {
    const m = {};
    (list || []).forEach(r => {
      const k = makeTkbClassKey_(r.hocKy, r.maChu, r.maSo, r.khoiLop, r.loaiLop);
      if (!m[k]) m[k] = [];
      m[k].push(r);
    });
    return m;
  };

  const exV1 = mapExisting(existingZones && existingZones.v1);
  const exV2 = mapExisting(existingZones && existingZones.v2);

  (zones.v1 || []).forEach(it => {
    const key = makeTkbClassKey_(it.hocKy, it.maChu, it.maSo, it.khoiLop, it.loaiLop);
    const dmhpKey = makeSpecialRuleKey_(it.maChu, it.maSo, it.loaiLop);
    if (exV1[key] && exV1[key].length > 0) {
      const prev = exV1[key].shift();
      it.heSoMon = parseInputDecimal_(prev.heSoMon, 1);
    } else if (dmhpFactorMap && dmhpFactorMap[dmhpKey]) {
      it.heSoMon = dmhpFactorMap[dmhpKey];
    }
  });

  (zones.v2 || []).forEach(it => {
    const key = makeTkbClassKey_(it.hocKy, it.maChu, it.maSo, it.khoiLop, it.loaiLop);
    const ruleKey = makeSpecialRuleKey_(it.maChu, it.maSo, it.loaiLop);
    const rule = specialRulesMap ? specialRulesMap[ruleKey] : null;
    if (rule) {
      const svVal = Math.max(0, Math.round(parseInputDecimal_(it.soSVThucTe !== undefined && it.soSVThucTe !== "" ? it.soSVThucTe : (String(it.donViTinh || "").trim() === "SV" ? it.soLuong : it.soSV), 0)));
      const evalRes = evaluateSpecialCourseRule_(rule, svVal, it.soGioDinhMuc || rule.vuotSoGio);
      if (evalRes) {
        it.soSVThucTe = svVal;
        it.donViTinh = evalRes.donViTinh;
        it.soLuong = evalRes.soLuong;
        it.heSo = evalRes.heSo;
        return;
      }
    }
    if (exV2[key] && exV2[key].length > 0) {
      const prev = exV2[key].shift();
      it.heSo = parseInputDecimal_(prev.heSo, 1);
    } else if (dmhpFactorMap && dmhpFactorMap[ruleKey]) {
      it.heSo = dmhpFactorMap[ruleKey];
    }
  });
}

/**
 * Đồng bộ V1 & V2 lên MASTER!TKB:
 * - Sửa lớp hiện có: cập nhật tại chỗ + ghi log cột AK
 * - Nếu TBM/TK/PK/ADMIN thay đổi hệ số -> ghi tag [FACTOR_APPROVED:<heSo>] để bảo vệ khi Upload TKB / Smart Sync
 * - Xóa lớp ở V1/V2: xóa trắng cột O & P + ghi log [UNASSIGNED] vào cột AK
 * - Thêm lớp CÓ sẵn trong TKB: V1 nhận lại dòng trống (O=="") + log [CLAIM]; V2 chia nhóm clone siêu dữ liệu
 * - Thêm lớp KHÔNG CÓ trong TKB (ngoài danh mục TKB):
 *   + CHỈ TBM / TK / PK / ADMIN (reqInfo.canApproveNonTkb) mới được phép duyệt chèn vào MASTER!TKB + log [APPROVED]!
 *   + Giảng viên thường: KHÔNG chèn vào MASTER!TKB, trả về pendingApprovalClasses để chờ Quản lý duyệt!
 */
function syncV1V2ToMasterTkb_(ssMaster, maGV_Raw, teacherName, reqInfo, v1List, v2List, approvedNonTkbKeys, factorOverrideKeys, specialRulesMap) {
  const wsTkb = ssMaster.getSheetByName("TKB");
  if (!wsTkb) return { added: 0, updated: 0, claimed: 0, unassigned: 0, pendingApprovalClasses: [] };

  const C = TKB_COLS_;
  const maGV_Norm = normalizeMaGV_(maGV_Raw);
  const approvedSet = {};
  (approvedNonTkbKeys || []).forEach(k => { approvedSet[String(k).toUpperCase()] = true; });
  const factorOverrideSet = {};
  (factorOverrideKeys || []).forEach(k => { factorOverrideSet[String(k).toUpperCase()] = true; });
  const rulesMap = specialRulesMap || buildSpecialRulesMap_(ssMaster);

  const tkbValues = wsTkb.getDataRange().getValues();
  const defaultNamHoc = (tkbValues.length > 1 && tkbValues[1][C.NAM_HOC - 1])
    ? String(tkbValues[1][C.NAM_HOC - 1]).trim()
    : "";

  const ownRowsByKey = {};
  const unassignedByKey = {};
  const templateRowByKey = {};
  const templateRowByCourse = {};
  const allOwnRows = [];

  for (let r = 1; r < tkbValues.length; r++) {
    const row = tkbValues[r];
    const rowNum = r + 1;
    const key = makeTkbClassKey_(row[C.HK - 1], row[C.MA_CHU - 1], row[C.MA_SO - 1], row[C.KHOI - 1], row[C.LOAI - 1]);
    const courseKey = `${String(row[C.MA_CHU - 1] || "").trim().toUpperCase()}|${String(row[C.MA_SO - 1] || "").trim().toUpperCase()}`;
    const rowMaGvNorm = normalizeMaGV_(row[C.MA_GV - 1]);

    if (!templateRowByKey[key] && row[C.MA_CHU - 1]) templateRowByKey[key] = row;
    if (!templateRowByCourse[courseKey] && row[C.TEN_MON - 1]) templateRowByCourse[courseKey] = row;

    if (rowMaGvNorm === maGV_Norm) {
      allOwnRows.push(rowNum);
      if (!ownRowsByKey[key]) ownRowsByKey[key] = [];
      ownRowsByKey[key].push(rowNum);
    } else if (!rowMaGvNorm && row[C.MA_CHU - 1]) {
      if (!unassignedByKey[key]) unassignedByKey[key] = [];
      unassignedByKey[key].push(rowNum);
    }
  }

  const incoming = [];
  (v1List || []).forEach(it => incoming.push({ zone: "v1", item: it }));
  (v2List || []).forEach(it => incoming.push({ zone: "v2", item: it }));

  const matchedOwnRows = {};
  const pendingApprovalClasses = [];
  let added = 0, updated = 0, claimed = 0, unassigned = 0;

  incoming.forEach(({ zone, item }) => {
    if (!item || (!item.maChu && !item.maSo)) return;
    const hkVal = normalizeSemesterValue_(item.hocKy);
    const maChu = String(item.maChu || "").trim().toUpperCase();
    const maSoStr = String(item.maSo || "").trim();
    const maSoVal = /^\d+$/.test(maSoStr) ? Number(maSoStr) : maSoStr;
    const khoi = String(item.khoiLop || "").trim();
    const loai = String(item.loaiLop || "").trim().toUpperCase();
    const soSV = zone === "v1"
      ? Math.round(parseInputDecimal_(item.soSV, 0))
      : Math.round(parseInputDecimal_(item.soSVThucTe !== undefined && item.soSVThucTe !== "" ? item.soSVThucTe : (item.soLuong ?? item.soSV), 0));
    const soGio = zone === "v1" ? parseInputDecimal_(item.soGio, 0) : "";
    const heSo = zone === "v1" ? parseInputDecimal_(item.heSoMon, 1) : parseInputDecimal_(item.heSo, 1);
    const soTC = zone === "v2" ? Math.round(parseInputDecimal_(item.soTinChi ?? item.soTC, 0)) : "";

    const key = makeTkbClassKey_(hkVal, maChu, maSoStr, khoi, loai);
    const courseKey = `${maChu}|${maSoStr.toUpperCase()}`;
    const ruleKey = makeSpecialRuleKey_(maChu, maSoStr, loai);
    const specialRule = rulesMap[ruleKey] || null;
    const isFactorOverride = Boolean(reqInfo.canEditCourseFactor && (factorOverrideSet[key] || item.factorOverrideApproved));

    // CASE 1: Đã có dòng của chính GV này -> Cập nhật TẠI CHỖ (chỉ ghi log nếu có thay đổi số liệu)
    if (ownRowsByKey[key] && ownRowsByKey[key].length > 0) {
      const targetRow = ownRowsByKey[key].shift();
      matchedOwnRows[targetRow] = true;
      const oldRow = tkbValues[targetRow - 1];
      const oldSv = parseInputDecimal_(oldRow[C.SO_SV - 1], 0);
      const oldGio = parseInputDecimal_(oldRow[C.SO_GIO - 1], 0);
      const oldHs = parseInputDecimal_(oldRow[C.HE_SO - 1], 1);

      const factorChanged = Math.abs(oldHs - heSo) > 0.0001;
      const effectiveHs = (factorChanged && !reqInfo.canEditCourseFactor && !specialRule) ? oldHs : heSo;
      const changed = (oldSv !== soSV) || (zone === "v1" && oldGio !== soGio) || (Math.abs(oldHs - effectiveHs) > 0.0001);
      if (changed) {
        if (zone === "v1") wsTkb.getRange(targetRow, C.SO_GIO).setValue(soGio);
        if (zone === "v2" && soTC > 0) wsTkb.getRange(targetRow, C.SO_TC).setValue(soTC);
        wsTkb.getRange(targetRow, C.SO_SV).setValue(soSV);
        wsTkb.getRange(targetRow, C.HE_SO).setValue(effectiveHs);
        if (teacherName) wsTkb.getRange(targetRow, C.TEN_GV).setValue(teacherName);
        const actionTag = (reqInfo.canEditCourseFactor && (isFactorOverride || factorChanged))
          ? `FACTOR_APPROVED:${effectiveHs}`
          : "EDIT";
        wsTkb.getRange(targetRow, C.LOG_AK).setValue(formatTkbAuditLog_(reqInfo, actionTag));
        updated++;
      }
      return;
    }

    // CASE 2: Vùng 1 trùng dòng chưa phân công (O == "") trên TKB -> Nhận lại chính dòng đó
    if (zone === "v1" && unassignedByKey[key] && unassignedByKey[key].length > 0) {
      const claimRow = unassignedByKey[key].shift();
      const oldRow = tkbValues[claimRow - 1];
      const oldHs = parseInputDecimal_(oldRow[C.HE_SO - 1], 1);
      const effectiveHs = reqInfo.canEditCourseFactor ? heSo : oldHs;
      wsTkb.getRange(claimRow, C.MA_GV).setNumberFormat("@").setValue(maGV_Raw);
      if (teacherName) wsTkb.getRange(claimRow, C.TEN_GV).setValue(teacherName);
      wsTkb.getRange(claimRow, C.SO_GIO).setValue(soGio);
      wsTkb.getRange(claimRow, C.SO_SV).setValue(soSV);
      wsTkb.getRange(claimRow, C.HE_SO).setValue(effectiveHs);
      const actionTag = (reqInfo.canEditCourseFactor && Math.abs(oldHs - effectiveHs) > 0.0001)
        ? `FACTOR_APPROVED:${effectiveHs}`
        : "CLAIM";
      wsTkb.getRange(claimRow, C.LOG_AK).setValue(formatTkbAuditLog_(reqInfo, actionTag));
      claimed++;
      return;
    }

    // CASE 3: Lớp chưa có dòng cho GV này -> Kiểm tra lớp có tồn tại trong danh mục TKB không
    const existsInMasterTkb = Boolean(templateRowByKey[key]);
    const isNonTkbClass = !existsInMasterTkb;

    // 🔒 RBAC CHẶT: Lớp NGOÀI TKB chỉ TBM / TK / PK / ADMIN mới được duyệt ghi lên MASTER!TKB
    if (isNonTkbClass) {
      const managerApproved = reqInfo.canApproveNonTkb && (approvedSet[key] || item.approvedForTkb === true || item.syncStatus !== "NOT_IN_TKB");
      if (!managerApproved) {
        pendingApprovalClasses.push({ key, zone, hocKy: hkVal, maChu, maSo: maSoStr, khoiLop: khoi, loaiLop: loai });
        return; // Chỉ lưu trên file cá nhân của GV, KHÔNG chèn vào MASTER!TKB!
      }
    }

    const tpl = templateRowByKey[key] || templateRowByCourse[courseKey] || null;
    const newRowArr = new Array(C.LOG_AK).fill("");
    newRowArr[C.NAM_HOC - 1] = (tpl && tpl[C.NAM_HOC - 1]) || defaultNamHoc;
    newRowArr[C.HK - 1] = hkVal;
    newRowArr[C.MA_CHU - 1] = maChu;
    newRowArr[C.MA_SO - 1] = maSoVal;
    newRowArr[C.TEN_MON - 1] = String(item.tenMon || (tpl && tpl[C.TEN_MON - 1]) || "").trim();
    newRowArr[C.SO_TC - 1] = soTC || (tpl && tpl[C.SO_TC - 1]) || "";
    newRowArr[C.KHOA - 1] = (tpl && tpl[C.KHOA - 1]) || "";
    newRowArr[C.TEN_LOP - 1] = (tpl && tpl[C.TEN_LOP - 1]) || "";
    newRowArr[C.KHOI - 1] = khoi;
    newRowArr[C.LOAI - 1] = loai;
    newRowArr[C.MA_GV - 1] = maGV_Raw;
    newRowArr[C.TEN_GV - 1] = teacherName;
    if (zone === "v1") newRowArr[C.SO_GIO - 1] = soGio;
    newRowArr[C.SO_SV - 1] = soSV;
    newRowArr[C.HE_SO - 1] = heSo;
    newRowArr[C.LOG_AK - 1] = formatTkbAuditLog_(reqInfo, isNonTkbClass ? "APPROVED" : "SPLIT_ADD");

    const appendRowIdx = wsTkb.getLastRow() + 1;
    wsTkb.getRange(appendRowIdx, 1, 1, C.LOG_AK).setValues([newRowArr]);
    wsTkb.getRange(appendRowIdx, C.MA_GV).setNumberFormat("@").setValue(maGV_Raw);
    added++;
  });

  // CASE 4: Xóa lớp ở V1/V2 -> Gỡ mã GV & tên GV + ghi log [UNASSIGNED] vào cột AK (không xóa dòng gốc)
  allOwnRows.forEach(rowNum => {
    if (!matchedOwnRows[rowNum]) {
      wsTkb.getRange(rowNum, C.MA_GV).setValue("");
      wsTkb.getRange(rowNum, C.TEN_GV).setValue("");
      wsTkb.getRange(rowNum, C.LOG_AK).setValue(formatTkbAuditLog_(reqInfo, "UNASSIGNED"));
      unassigned++;
    }
  });

  return { added, updated, claimed, unassigned, pendingApprovalClasses };
}

// ----------------------------------------------------------------------------

function handleUpdateClassAssignment_(payload, sessionUser) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  try {
    const ssMaster = SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
    const wsTkb = ssMaster.getSheetByName("TKB");
    const ssDsGv = SpreadsheetApp.openById(APP_CFG.SET_DTU_SPREADSHEET_ID);
    const wsDsGv = ssDsGv.getSheetByName("DS_GV") || ssDsGv.getSheets()[0];

    const reqInfo = resolveRequesterInfo_(wsDsGv, payload, sessionUser);
    if (!reqInfo.canApproveNonTkb) {
      return { success: false, message: "Chỉ cấp quản lý (TBM, TK, PK, ADMIN) mới được điều chỉnh phân công lớp HP!" };
    }

    const rowIdx = Number(payload.tkbRowIndex);
    if (!rowIdx || rowIdx < 2) return { success: false, message: "Chỉ số dòng TKB không hợp lệ." };

    const C = TKB_COLS_;
    const oldMaGV = String(wsTkb.getRange(rowIdx, C.MA_GV).getValue() || "").trim();
    const newMaGV = String(payload.newMaGV || "").trim();
    const newTenGV = String(payload.newTenGV || "").trim();

    wsTkb.getRange(rowIdx, C.MA_GV).setNumberFormat("@").setValue(newMaGV);
    wsTkb.getRange(rowIdx, C.TEN_GV).setValue(newTenGV);
    wsTkb.getRange(rowIdx, C.LOG_AK).setValue(
      formatTkbAuditLog_(reqInfo, `ASSIGN ${oldMaGV || "EMPTY"}->${newMaGV || "EMPTY"}`)
    );

    // Đánh dấu CHỜ_ĐỒNG_BỘ cho cả GV cũ lẫn GV mới trên DS_GV (Cột X = 24)
    markTeachersPendingSync_(wsDsGv, [oldMaGV, newMaGV]);

    return {
      success: true,
      message: `Đã chuyển phân công dòng ${rowIdx} (${oldMaGV || "Trống"} → ${newMaGV || "Trống"}) và ghi log người sửa!`
    };
  } catch (e) {
    return { success: false, message: "Lỗi cập nhật phân công: " + e.toString() };
  } finally {
    lock.releaseLock();
  }
}

function markTeachersPendingSync_(wsDsGv, maGvList) {
  const targetSet = {};
  (maGvList || []).forEach(m => {
    const n = normalizeMaGV_(m);
    if (n) targetSet[n] = true;
  });
  if (Object.keys(targetSet).length === 0) return 0;

  const COL_TRANG_THAI = 24; // Cột X trên DS_GV
  const dsVals = wsDsGv.getDataRange().getValues();
  let marked = 0;
  for (let r = 1; r < dsVals.length; r++) {
    const norm = normalizeMaGV_(dsVals[r][0]);
    if (norm && targetSet[norm]) {
      wsDsGv.getRange(r + 1, COL_TRANG_THAI).setValue("CHỜ_ĐỒNG_BỘ");
      marked++;
    }
  }
  return marked;
}

// ----------------------------------------------------------------------------

/**
 * Đọc sheet DM_HOC_PHAN 1 lần vào RAM để tra nhanh Hệ số theo (Mã ghép | Loại lớp)
 * Cấu trúc DM_HOC_PHAN: F = Mã ghép (index 5), H..N = LEC, LAB, DIS, WOR, PRJ, INT, STD (index 7..13)
 */
function buildDmhpFactorMap_(ssMaster) {
  const wsDmhp = ssMaster.getSheetByName("DM_HOC_PHAN");
  const map = {};
  if (!wsDmhp) return map;

  const vals = wsDmhp.getDataRange().getValues();
  if (vals.length < 2) return map;

  const headers = vals[0].map(h => String(h || "").trim().toUpperCase());
  const typeCols = {};
  ["LEC", "LAB", "DIS", "WOR", "PRJ", "INT", "STD", "CLC", "CON", "DEM", "FLD"].forEach(t => {
    const idx = headers.indexOf(t);
    if (idx !== -1) typeCols[t] = idx;
  });

  for (let r = 1; r < vals.length; r++) {
    const row = vals[r];
    const maChu = String(row[0] || "").trim().toUpperCase();
    const maSo = String(row[1] || "").trim().toUpperCase();
    const maGhep = String(row[5] || (maChu + maSo)).trim().toUpperCase();
    if (!maGhep) continue;

    Object.keys(typeCols).forEach(loai => {
      const raw = row[typeCols[loai]];
      if (raw !== "" && raw !== null && raw !== undefined) {
        const num = parseInputDecimal_(raw, 0);
        if (num > 0) map[`${maGhep}|${loai}`] = num;
      }
    });
  }
  return map;
}

function handleImportTkbData_(payload, sessionUser) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ssMaster = SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
    const wsTkb = ssMaster.getSheetByName("TKB");
    const ssDsGv = SpreadsheetApp.openById(APP_CFG.SET_DTU_SPREADSHEET_ID);
    const wsDsGv = ssDsGv.getSheetByName("DS_GV") || ssDsGv.getSheets()[0];

    const reqInfo = resolveRequesterInfo_(wsDsGv, payload, sessionUser);
    if (!reqInfo.isAdmin) {
      return { success: false, message: "Chỉ ADMIN mới được tải lên TKB Tổng!" };
    }

    const rawRows = Array.isArray(payload.rows) ? payload.rows : [];
    const totalChunks = Math.max(1, Number(payload.totalChunks) || 1);
    const chunkIndex = Math.max(0, Number(payload.chunkIndex) || 0);
    const isFirstChunk = payload.isFirstChunk !== undefined ? Boolean(payload.isFirstChunk) : (chunkIndex === 0);
    const isFinalChunk = payload.isFinalChunk !== undefined ? Boolean(payload.isFinalChunk) : (chunkIndex === totalChunks - 1);
    const stagingName = "_TKB_STAGING";
    const C = TKB_COLS_;

    // 1. NẾU UPLOAD NHIỀU LÔ (> 1 CHUNK): GOM AN TOÀN VÀO SHEET ẨN _TKB_STAGING TRƯỚC KHI COMMIT!
    let allIncomingRows = rawRows;
    if (totalChunks > 1) {
      let wsStage = ssMaster.getSheetByName(stagingName);
      if (isFirstChunk) {
        if (!wsStage) {
          wsStage = ssMaster.insertSheet(stagingName);
          wsStage.hideSheet();
        } else {
          wsStage.clearContents();
        }
      }
      if (!wsStage) {
        return { success: false, message: "Phiên upload theo lô không hợp lệ (thiếu sheet tạm). Vui lòng tải lại từ đầu!" };
      }

      if (rawRows.length > 0) {
        const width = Math.max(28, rawRows[0].length);
        const padded = rawRows.map(r => {
          const arr = new Array(width).fill("");
          for (let c = 0; c < Math.min(r.length, width); c++) arr[c] = r[c];
          return arr;
        });
        const startRow = wsStage.getLastRow() + 1;
        wsStage.getRange(startRow, 1, padded.length, width).setValues(padded);
      }

      // Chưa phải lô cuối -> trả OK ngay để Client gửi tiếp lô kế tiếp (tránh timeout 6 phút!)
      if (!isFinalChunk) {
        return {
          success: true,
          chunkIndex,
          totalChunks,
          message: `Đã nhận lô ${chunkIndex + 1}/${totalChunks} (${rawRows.length} dòng).`
        };
      }

      // Lô cuối -> đọc toàn bộ dữ liệu từ _TKB_STAGING để commit nguyên tử 1 lần vào MASTER!TKB
      allIncomingRows = wsStage.getDataRange().getValues();
    }

    if (allIncomingRows.length < 2) {
      return { success: false, message: "File TKB tải lên không có dữ liệu hợp lệ!" };
    }

    const targetSemesters = Array.isArray(payload.targetSemesters) && payload.targetSemesters.length > 0
      ? payload.targetSemesters.map(normalizeSemesterKey_)
      : ["1", "2", "HÈ"];
    const targetSemSet = {};
    targetSemesters.forEach(s => { targetSemSet[s] = true; });

    const preserveSplitV2 = payload.preserveSplitV2 !== false;
    const preserveApprovedFactors = payload.preserveApprovedFactors !== false;
    const markAffected = payload.markAffectedTeachers !== false;
    const v2Types = { CLC: true, INT: true, PRJ: true };
    const importLog = formatTkbAuditLog_(reqInfo, "IMPORT_TKB");
    const dmhpFactorMap = buildDmhpFactorMap_(ssMaster);
    const specialRulesMap = buildSpecialRulesMap_(ssMaster);

    // 2. Chụp snapshot TKB cũ để giữ các kỳ ngoài phạm vi, bảo toàn V2 chia nhóm có log AK, bảo toàn hệ số [FACTOR_APPROVED], và đối chiếu GV biến động
    const oldData = wsTkb.getDataRange().getValues();
    const oldLastRow = oldData.length;
    const headerRow = (oldData[0] && oldData[0].length >= C.LOG_AK)
      ? oldData[0].slice(0, C.LOG_AK)
      : (() => {
          const h = new Array(C.LOG_AK).fill("");
          const srcH = oldData[0] || allIncomingRows[0] || [];
          for (let c = 0; c < Math.min(srcH.length, C.LOG_AK); c++) h[c] = srcH[c];
          h[C.LOG_AK - 1] = "Log_Update";
          return h;
        })();

    const oldSignatureByKey = {};
    const keptOutOfScopeRows = [];
    const preservedV2ByKey = {};
    const approvedFactorByKey = {};

    for (let r = 1; r < oldData.length; r++) {
      const row = oldData[r];
      if (!row[C.MA_CHU - 1] && !row[C.MA_SO - 1]) continue;
      const semKey = normalizeSemesterKey_(row[C.HK - 1]);
      const loai = String(row[C.LOAI - 1] || "").trim().toUpperCase();
      const key = makeTkbClassKey_(row[C.HK - 1], row[C.MA_CHU - 1], row[C.MA_SO - 1], row[C.KHOI - 1], loai);
      const maGvNorm = normalizeMaGV_(row[C.MA_GV - 1]);
      const sig = `${maGvNorm}|${parseInputDecimal_(row[C.SO_SV - 1], 0)}|${parseInputDecimal_(row[C.SO_GIO - 1], 0)}|${parseInputDecimal_(row[C.HE_SO - 1], 1)}`;

      if (targetSemSet[semKey]) {
        if (!oldSignatureByKey[key]) oldSignatureByKey[key] = [];
        oldSignatureByKey[key].push({ maGvNorm, sig });

        const rawLog = String(row[C.LOG_AK - 1] || "").trim();
        const hasLog = rawLog !== "";
        const approvedFactor = extractApprovedFactorFromLog_(rawLog);
        if (preserveApprovedFactors && approvedFactor !== null) {
          approvedFactorByKey[key] = { factor: approvedFactor, log: rawLog };
        }

        if (preserveSplitV2 && v2Types[loai] && hasLog && maGvNorm) {
          if (!preservedV2ByKey[key]) preservedV2ByKey[key] = [];
          const paddedOld = new Array(C.LOG_AK).fill("");
          for (let c = 0; c < Math.min(row.length, C.LOG_AK); c++) paddedOld[c] = row[c];
          preservedV2ByKey[key].push(paddedOld);
        }
      } else {
        const paddedKeep = new Array(C.LOG_AK).fill("");
        for (let c = 0; c < Math.min(row.length, C.LOG_AK); c++) paddedKeep[c] = row[c];
        keptOutOfScopeRows.push(paddedKeep);
      }
    }

    // 3. Chuẩn hóa dòng mới + áp thứ tự ưu tiên 3 tầng:
    //    (1) [FACTOR_APPROVED] -> (2) Quy tắc đặc biệt DM_HE_SO_DAC_BIET (SV >= Ngưỡng) -> (3) DM_HOC_PHAN
    const importedRows = [];
    const newSignatureByKey = {};
    const usedPreservedV2 = {};
    let dmhpFilledCount = 0;
    let specialRuleAppliedCount = 0;
    let preservedApprovedFactorCount = 0;

    for (let i = 1; i < allIncomingRows.length; i++) {
      const src = allIncomingRows[i];
      if (!Array.isArray(src) || (!src[C.MA_CHU - 1] && !src[C.MA_SO - 1])) continue;
      const semKey = normalizeSemesterKey_(src[C.HK - 1]);
      if (!targetSemSet[semKey]) continue;

      const maChu = String(src[C.MA_CHU - 1] || "").trim().toUpperCase();
      const maSoStr = String(src[C.MA_SO - 1] || "").trim();
      const loai = String(src[C.LOAI - 1] || "").trim().toUpperCase();
      const key = makeTkbClassKey_(src[C.HK - 1], maChu, maSoStr, src[C.KHOI - 1], loai);

      if (preserveSplitV2 && preservedV2ByKey[key] && !usedPreservedV2[key]) {
        usedPreservedV2[key] = true;
        preservedV2ByKey[key].forEach(pRow => {
          importedRows.push(pRow);
          const normGv = normalizeMaGV_(pRow[C.MA_GV - 1]);
          const sig = `${normGv}|${parseInputDecimal_(pRow[C.SO_SV - 1], 0)}|${parseInputDecimal_(pRow[C.SO_GIO - 1], 0)}|${parseInputDecimal_(pRow[C.HE_SO - 1], 1)}`;
          if (!newSignatureByKey[key]) newSignatureByKey[key] = [];
          newSignatureByKey[key].push({ maGvNorm: normGv, sig });
        });
        continue;
      }

      const cleanRow = new Array(C.LOG_AK).fill("");
      for (let c = 0; c < Math.min(src.length, C.LOG_AK); c++) cleanRow[c] = src[c];
      cleanRow[C.HK - 1] = normalizeSemesterValue_(cleanRow[C.HK - 1]);
      cleanRow[C.MA_CHU - 1] = maChu;
      cleanRow[C.MA_SO - 1] = /^\d+$/.test(maSoStr) ? Number(maSoStr) : maSoStr;
      cleanRow[C.LOAI - 1] = loai;
      cleanRow[C.MA_GV - 1] = String(cleanRow[C.MA_GV - 1] || "").trim();
      cleanRow[C.SO_TC - 1] = cleanRow[C.SO_TC - 1] !== "" ? parseInputDecimal_(cleanRow[C.SO_TC - 1], "") : "";
      cleanRow[C.SO_GIO - 1] = cleanRow[C.SO_GIO - 1] !== "" ? parseInputDecimal_(cleanRow[C.SO_GIO - 1], "") : "";
      cleanRow[C.SO_SV - 1] = cleanRow[C.SO_SV - 1] !== "" ? parseInputDecimal_(cleanRow[C.SO_SV - 1], "") : "";

      const ruleKey = makeSpecialRuleKey_(maChu, maSoStr, loai);
      const specialRule = specialRulesMap[ruleKey] || null;
      const dmhpFactor = dmhpFactorMap[ruleKey];
      const soSvNum = parseInputDecimal_(cleanRow[C.SO_SV - 1], 0);
      const soGioNum = parseInputDecimal_(cleanRow[C.SO_GIO - 1], 0);

      if (preserveApprovedFactors && approvedFactorByKey[key]) {
        // Ưu tiên 1: Giữ hệ số đã được TBM/TK/PK/ADMIN duyệt
        cleanRow[C.HE_SO - 1] = approvedFactorByKey[key].factor;
        cleanRow[C.LOG_AK - 1] = approvedFactorByKey[key].log;
        preservedApprovedFactorCount++;
      } else if (specialRule) {
        // Ưu tiên 2: Quy tắc đặc biệt theo ngưỡng SV (DM_HE_SO_DAC_BIET)
        const evalRes = evaluateSpecialCourseRule_(specialRule, soSvNum, soGioNum);
        cleanRow[C.HE_SO - 1] = evalRes.heSo;
        cleanRow[C.HE_SO_GOC - 1] = evalRes.heSoSvRef;
        if (evalRes.soGioRef > 0) {
          cleanRow[C.THEO_GIO - 1] = Math.round(evalRes.soGioRef * evalRes.heSoGioRef * 100) / 100;
          cleanRow[C.HS_THEO_GIO - 1] = evalRes.heSoGioRef;
          cleanRow[C.GIO_HD - 1] = evalRes.soGioRef;
        }
        cleanRow[C.THEO_SV - 1] = Math.round(soSvNum * evalRes.heSoSvRef * 100) / 100;
        cleanRow[C.LOG_AK - 1] = importLog;
        specialRuleAppliedCount++;
      } else if (dmhpFactor && dmhpFactor > 0) {
        // Ưu tiên 3: Mặc định từ DM_HOC_PHAN
        cleanRow[C.HE_SO - 1] = dmhpFactor;
        cleanRow[C.HE_SO_GOC - 1] = dmhpFactor;
        cleanRow[C.LOG_AK - 1] = importLog;
        dmhpFilledCount++;
      } else {
        cleanRow[C.HE_SO - 1] = parseInputDecimal_(cleanRow[C.HE_SO - 1], 1);
        cleanRow[C.LOG_AK - 1] = importLog;
      }

      importedRows.push(cleanRow);

      const normGv = normalizeMaGV_(cleanRow[C.MA_GV - 1]);
      const sig = `${normGv}|${parseInputDecimal_(cleanRow[C.SO_SV - 1], 0)}|${parseInputDecimal_(cleanRow[C.SO_GIO - 1], 0)}|${parseInputDecimal_(cleanRow[C.HE_SO - 1], 1)}`;
      if (!newSignatureByKey[key]) newSignatureByKey[key] = [];
      newSignatureByKey[key].push({ maGvNorm: normGv, sig });
    }

    // 4. Đối chiếu phát hiện GV biến động (mất lớp, thêm lớp, đổi SV/giờ/hệ số)
    const affectedSet = {};
    const allKeys = {};
    Object.keys(oldSignatureByKey).forEach(k => { allKeys[k] = true; });
    Object.keys(newSignatureByKey).forEach(k => { allKeys[k] = true; });
    Object.keys(allKeys).forEach(k => {
      const oldArr = (oldSignatureByKey[k] || []).map(x => x.sig).sort().join(";");
      const newArr = (newSignatureByKey[k] || []).map(x => x.sig).sort().join(";");
      if (oldArr !== newArr) {
        (oldSignatureByKey[k] || []).forEach(x => { if (x.maGvNorm) affectedSet[x.maGvNorm] = true; });
        (newSignatureByKey[k] || []).forEach(x => { if (x.maGvNorm) affectedSet[x.maGvNorm] = true; });
      }
    });

    // 5. Commit an toàn lên MASTER!TKB (KHÔNG dùng clearContents toàn sheet -> tránh mất dữ liệu nếu lỗi giữa chừng)
    const finalRows = [headerRow, ...keptOutOfScopeRows, ...importedRows];
    // Đảm bảo đủ số dòng vật lý trước khi setValues
    if (wsTkb.getMaxRows() < finalRows.length) {
      wsTkb.insertRowsAfter(wsTkb.getMaxRows(), finalRows.length - wsTkb.getMaxRows());
    }
    wsTkb.getRange(2, C.MA_GV, Math.max(1, finalRows.length - 1), 1).setNumberFormat("@");
    wsTkb.getRange(1, 1, finalRows.length, C.LOG_AK).setValues(finalRows);

    // Chỉ xóa phần đuôi thừa nếu bảng mới ít dòng hơn bảng cũ
    if (oldLastRow > finalRows.length) {
      wsTkb.getRange(finalRows.length + 1, 1, oldLastRow - finalRows.length, C.LOG_AK).clearContent();
    }

    // Xóa sheet tạm _TKB_STAGING sau khi commit thành công
    const wsStageDone = ssMaster.getSheetByName(stagingName);
    if (wsStageDone) ssMaster.deleteSheet(wsStageDone);
    SpreadsheetApp.flush();

    const affectedMaGv = Object.keys(affectedSet);
    if (markAffected && affectedMaGv.length > 0) {
      markTeachersPendingSync_(wsDsGv, affectedMaGv);
    }

    return {
      success: true,
      importedCount: importedRows.length,
      keptCount: keptOutOfScopeRows.length,
      dmhpFilledCount: dmhpFilledCount,
      specialRuleAppliedCount: specialRuleAppliedCount,
      preservedApprovedFactorCount: preservedApprovedFactorCount,
      affectedCount: affectedMaGv.length,
      affectedMaGv: affectedMaGv,
      message: `Đã đồng bộ ${importedRows.length} dòng TKB (giữ ${keptOutOfScopeRows.length} dòng kỳ khác, áp quy tắc đặc biệt ${specialRuleAppliedCount} dòng, giữ ${preservedApprovedFactorCount} hệ số QL duyệt, tra DMHP ${dmhpFilledCount} dòng). Phát hiện ${affectedMaGv.length} GV có thay đổi!`
    };
  } catch (e) {
    return { success: false, message: "Lỗi import TKB: " + e.toString() };
  } finally {
    lock.releaseLock();
  }
}

// ----------------------------------------------------------------------------

function handleBatchSyncSmartMerge_(payload, sessionUser) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);

  try {
    const ssMaster = SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
    const wsTkb = ssMaster.getSheetByName("TKB");
    const wsConfig = ssMaster.getSheetByName("CONFIG");
    const ssDsGv = SpreadsheetApp.openById(APP_CFG.SET_DTU_SPREADSHEET_ID);
    const wsDsGv = ssDsGv.getSheetByName("DS_GV") || ssDsGv.getSheets()[0];

    const reqInfo = resolveRequesterInfo_(wsDsGv, payload, sessionUser);
    if (!reqInfo.canApproveNonTkb) {
      return { success: false, message: "Chỉ cấp quản lý (TBM, TK, PK, ADMIN) mới được chạy đồng bộ TKB!" };
    }

    const targetSemesters = Array.isArray(payload.targetSemesters) && payload.targetSemesters.length > 0
      ? payload.targetSemesters.map(normalizeSemesterKey_)
      : ["1", "2", "HÈ"];
    const targetSemSet = {};
    targetSemesters.forEach(s => { targetSemSet[s] = true; });

    const mergeMode = String(payload.mergeMode || "smart_sync");           // "smart_sync" | "append_only"
    const lockedPolicy = String(payload.lockedPolicy || "update_and_unlock"); // "update_and_unlock" | "skip_locked" | "force_keep_lock"
    const requestedMaSet = {};
    (payload.maGvList || []).forEach(m => { requestedMaSet[normalizeMaGV_(m)] = true; });

    const C = TKB_COLS_;
    const v1Types = String(wsConfig.getRange("B6").getValue() || "LEC,DIS,WOR,DEM,LAB,STD,CON,FLD")
      .split(",").map(s => s.trim().toUpperCase()).filter(Boolean);
    const v2Types = String(wsConfig.getRange("B7").getValue() || "CLC,INT,PRJ")
      .split(",").map(s => s.trim().toUpperCase()).filter(Boolean);
    const specialRulesMap = buildSpecialRulesMap_(ssMaster);

    // 1. Đọc toàn bộ MASTER!TKB 1 lần vào RAM: lập bản đồ lớp theo GV và chủ sở hữu hiện tại của từng khóa lớp
    const tkbVals = wsTkb.getDataRange().getValues();
    const tkbByTeacher = {};     // maGvNorm -> { v1: [...], v2: [...] }
    const v1OwnersByKey = {};    // key -> Set(maGvNorm) (để biết chắc lớp đã chuyển sang GV khác chưa!)

    for (let r = 1; r < tkbVals.length; r++) {
      const row = tkbVals[r];
      const maGvNorm = normalizeMaGV_(row[C.MA_GV - 1]);
      if (!maGvNorm || !row[C.MA_CHU - 1]) continue;

      const hkVal = normalizeSemesterValue_(row[C.HK - 1]);
      const semKey = normalizeSemesterKey_(hkVal);
      if (!targetSemSet[semKey]) continue;

      const maChu = String(row[C.MA_CHU - 1] || "").trim().toUpperCase();
      const maSo = String(row[C.MA_SO - 1] || "").trim();
      const khoi = String(row[C.KHOI - 1] || "").trim();
      const loai = String(row[C.LOAI - 1] || "").trim().toUpperCase();
      const key = makeTkbClassKey_(hkVal, maChu, maSo, khoi, loai);

      const soSvNum = Math.round(parseInputDecimal_(row[C.SO_SV - 1], loai === "LEC" ? 60 : 25));
      const soGioNum = parseInputDecimal_(row[C.SO_GIO - 1], 0);
      const rawHeSo = parseInputDecimal_(row[C.HE_SO - 1], 1);
      const approvedFactor = extractApprovedFactorFromLog_(row[C.LOG_AK - 1]);
      const ruleKey = makeSpecialRuleKey_(maChu, maSo, loai);
      const specialRule = specialRulesMap[ruleKey] || null;

      let v2DonViTinh = "SV";
      let v2SoLuong = soSvNum;
      let v2HeSo = rawHeSo;

      // Vùng 2 giữ nguyên đúng Loại lớp; nếu khớp DM_HE_SO_DAC_BIET và chưa có override QL -> áp quy tắc ngưỡng SV
      if (v2Types.indexOf(loai) !== -1 && specialRule && approvedFactor === null) {
        const evalRes = evaluateSpecialCourseRule_(specialRule, soSvNum, soGioNum);
        if (evalRes) {
          v2DonViTinh = evalRes.donViTinh;
          v2SoLuong = evalRes.soLuong;
          v2HeSo = evalRes.heSo;
        }
      }

      const rec = {
        key,
        hocKy: hkVal,
        maChu,
        maSo,
        khoiLop: khoi,
        loaiLop: loai,
        soSV: soSvNum,
        soSVThucTe: soSvNum,
        soGio: soGioNum,
        soTinChi: parseInputDecimal_(row[C.SO_TC - 1], 0),
        heSoMon: rawHeSo,
        donViTinh: v2DonViTinh,
        soLuong: v2SoLuong,
        heSo: v2HeSo
      };

      if (!tkbByTeacher[maGvNorm]) tkbByTeacher[maGvNorm] = { v1: [], v2: [] };
      if (v1Types.indexOf(loai) !== -1) {
        tkbByTeacher[maGvNorm].v1.push(rec);
        if (!v1OwnersByKey[key]) v1OwnersByKey[key] = {};
        v1OwnersByKey[key][maGvNorm] = true;
      } else if (v2Types.indexOf(loai) !== -1) {
        tkbByTeacher[maGvNorm].v2.push(rec);
      }
    }

    // 2. Duyệt từng GV trong DS_GV
    const dsVals = wsDsGv.getDataRange().getValues();
    const cfgTeacherMap = getMasterConfigTeacherMap_(wsConfig);
    const COL_TRANG_THAI = 24; // Cột X
    const COL_KHOA = 26;       // Cột Z
    let syncedCount = 0, skippedLocked = 0, unlockedCount = 0, errorsCount = 0;

    for (let r = 1; r < dsVals.length; r++) {
      const maGV_Raw = String(dsVals[r][0] || "").trim();
      const maNorm = normalizeMaGV_(maGV_Raw);
      if (!maNorm || (Object.keys(requestedMaSet).length > 0 && !requestedMaSet[maNorm])) continue;

      const teacherRowIdx = r + 1;
      const teacherName = String(dsVals[r][1] || "").trim();
      const cfgEntry = cfgTeacherMap[maNorm] || null;
      const fileId = resolvePersonalFileId_(dsVals[r], cfgEntry, "");
      const isLocked = Boolean(isTruthyLock_(dsVals[r][25]) || (cfgEntry && cfgEntry.isLocked));
      if (!fileId) continue;

      if (isLocked && lockedPolicy === "skip_locked") {
        skippedLocked++;
        continue;
      }

      try {
        const personalSs = SpreadsheetApp.openById(fileId);
        const sheet = findPersonalReportSheet_(personalSs, teacherName, maGV_Raw);
        if (!sheet) continue;

        const existingZones = readExistingV1ToV4_(sheet, wsConfig);
        const tkbOwn = tkbByTeacher[maNorm] || { v1: [], v2: [] };

        // Gộp thông minh V1 & V2 theo từng dòng (giữ nguyên 100% kỳ ngoài targetSemSet!)
        const mergedV1 = mergeZoneRows_(existingZones.v1, tkbOwn.v1, targetSemSet, mergeMode, v1OwnersByKey, maNorm, "v1");
        const mergedV2 = mergeZoneRows_(existingZones.v2, tkbOwn.v2, targetSemSet, mergeMode, {}, maNorm, "v2");

        // Gộp thông minh V3 (Chỉ cập nhật lại các môn có biến động ở V1 thuộc targetSemSet!)
        const mergedV3 = mergeV3Smart_(existingZones.v3, mergedV1.rows, mergedV1.changedCourseKeys, targetSemSet);

        // Gộp thông minh V4 (TUYỆT ĐỐI giữ nguyên cột Số đề của GV đã kê!)
        const mergedV4 = mergeV4Smart_(existingZones.v4, mergedV1.rows, targetSemSet, mergeMode);

        // Chỉ ghi lại V1–V4 (TUYỆT ĐỐI không đụng V5–V8!)
        writeZonesToPersonalSheet_(sheet, wsConfig, {
          v1: mergedV1.rows,
          v2: mergedV2.rows,
          v3: mergedV3,
          v4: mergedV4
        });

        SpreadsheetApp.flush();
        syncTotalHoursToDsGv_(sheet, wsConfig, wsDsGv, teacherRowIdx, 0, maGV_Raw);
        wsDsGv.getRange(teacherRowIdx, COL_TRANG_THAI).setValue(""); // Xóa CHỜ_ĐỒNG_BỘ

        const hasChanges = mergedV1.changed || mergedV2.changed;
        if (isLocked && lockedPolicy === "update_and_unlock" && hasChanges) {
          wsDsGv.getRange(teacherRowIdx, COL_KHOA).setValue(""); // Mở khóa cột Z DS_GV
          if (wsConfig && cfgEntry && cfgEntry.rowIndex) {
            wsConfig.getRange(cfgEntry.rowIndex, 15).setValue(false); // Mở khóa cột O MASTER!CONFIG
          }
          unlockedCount++;
        }
        syncedCount++;
      } catch (errTeacher) {
        Logger.log(`⚠️ Lỗi Smart Merge GV ${maGV_Raw}: ${errTeacher.message}`);
        errorsCount++;
      }
    }

    return {
      success: true,
      status: "COMPLETED",
      syncedCount,
      skippedLocked,
      unlockedCount,
      errorsCount,
      message: `Đã Smart Merge ${syncedCount} GV (phạm vi: ${targetSemesters.join(", ")})` +
        (unlockedCount > 0 ? ` • Tự mở khóa ${unlockedCount} GV có đổi lớp` : "") +
        (skippedLocked > 0 ? ` • Bỏ qua ${skippedLocked} GV đang khóa` : "") +
        (errorsCount > 0 ? ` • ${errorsCount} lỗi` : "")
    };
  } catch (e) {
    return { success: false, message: "Lỗi Smart Merge: " + e.toString() };
  } finally {
    lock.releaseLock();
  }
}

function readExistingV1ToV4_(sheet, wsConfig) {
  const out = { v1: [], v2: [], v3: [], v4: [] };
  const keys = ["v1", "v2", "v3", "v4"];
  for (let z = 0; z < 4; z++) {
    const bounds = parseZoneBounds_(sheet, wsConfig, z);
    if (!bounds || bounds.maxRows <= 0) continue;
    const vals = sheet.getRange(bounds.startRow, 2, bounds.maxRows, 11).getValues(); // B..L
    vals.forEach(r => {
      const maChu = String(r[0] || "").trim().toUpperCase();
      const maSo = String(r[1] || "").trim();
      if (!maChu && !maSo) return;
      const base = {
        maChu,
        maSo,
        khoiLop: String(r[4] || "").trim(),      // F
        loaiLop: String(r[5] || "").trim().toUpperCase(), // G
        hocKy: normalizeSemesterValue_(r[6])     // H
      };
      if (z === 0) {
        out.v1.push({ ...base, soSV: parseInputDecimal_(r[7], 0), heSoMon: parseInputDecimal_(r[9], 1), soGio: parseInputDecimal_(r[10], 0) });
      } else if (z === 1) {
        out.v2.push({ ...base, soTinChi: parseInputDecimal_(r[7], 0), donViTinh: String(r[8] || "SV").trim(), soLuong: parseInputDecimal_(r[9], 0), heSo: parseInputDecimal_(r[10], 1) });
      } else if (z === 2) {
        out.v3.push({ ...base, soLuong: parseInputDecimal_(r[9], 0) });
      } else if (z === 3) {
        out.v4.push({ ...base, soDe: parseInputDecimal_(r[9], 0) });
      }
    });
  }
  return out;
}

function mergeZoneRows_(existingRows, tkbRows, targetSemSet, mergeMode, v1OwnersByKey, maNorm, zoneKey) {
  const tkbMap = {};
  (tkbRows || []).forEach(r => {
    if (!tkbMap[r.key]) tkbMap[r.key] = [];
    tkbMap[r.key].push(r);
  });

  const nextRows = [];
  const changedCourseKeys = {};
  let changed = false;

  (existingRows || []).forEach(ex => {
    const semKey = normalizeSemesterKey_(ex.hocKy);
    const courseKey = `${ex.maChu}|${ex.maSo}|${ex.loaiLop}|${semKey}`;

    // Ngoài phạm vi học kỳ cập nhật -> GIỮ NGUYÊN 100%
    if (!targetSemSet[semKey]) {
      nextRows.push(ex);
      return;
    }

    const key = makeTkbClassKey_(ex.hocKy, ex.maChu, ex.maSo, ex.khoiLop, ex.loaiLop);
    if (tkbMap[key] && tkbMap[key].length > 0) {
      const fresh = tkbMap[key].shift();
      if (mergeMode === "smart_sync") {
        const diff = (zoneKey === "v1")
          ? (ex.soSV !== fresh.soSV || ex.soGio !== fresh.soGio || Math.abs(ex.heSoMon - fresh.heSoMon) > 0.0001)
          : (String(ex.donViTinh || "").trim() !== String(fresh.donViTinh || "").trim() || ex.soLuong !== fresh.soLuong || Math.abs(ex.heSo - fresh.heSo) > 0.0001);
        if (diff) {
          changed = true;
          changedCourseKeys[courseKey] = true;
        }
        nextRows.push({ ...ex, ...fresh });
      } else {
        nextRows.push(ex); // append_only: giữ nguyên số liệu GV đã sửa
      }
    } else {
      // Không còn trong danh sách TKB của GV này
      const assignedToSomeoneElse = zoneKey === "v1" && v1OwnersByKey[key] && !v1OwnersByKey[key][maNorm];
      if (assignedToSomeoneElse || mergeMode === "smart_sync") {
        // Chắc chắn đã chuyển sang GV khác (hoặc smart_sync gỡ lớp bị hủy) -> Gỡ bỏ để chống trùng giờ!
        changed = true;
        changedCourseKeys[courseKey] = true;
      } else {
        nextRows.push(ex); // append_only + không thuộc GV khác -> giữ lại chờ GV/QL xử lý
      }
    }
  });

  // Chèn thêm các lớp mới từ TKB chưa có trong file cá nhân
  Object.keys(tkbMap).forEach(k => {
    tkbMap[k].forEach(fresh => {
      const semKey = normalizeSemesterKey_(fresh.hocKy);
      const courseKey = `${fresh.maChu}|${fresh.maSo}|${fresh.loaiLop}|${semKey}`;
      nextRows.push(fresh);
      changed = true;
      changedCourseKeys[courseKey] = true;
    });
  });

  return { rows: nextRows, changed, changedCourseKeys };
}

function mergeV3Smart_(existingV3, mergedV1Rows, changedCourseKeys, targetSemSet) {
  // Nhóm V1 hiện tại theo (maChu | maSo | loaiLop | semKey)
  const v1Groups = {};
  (mergedV1Rows || []).forEach(r => {
    const semKey = normalizeSemesterKey_(r.hocKy);
    if (!targetSemSet[semKey]) return;
    const gKey = `${r.maChu}|${r.maSo}|${r.loaiLop}|${semKey}`;
    if (!v1Groups[gKey]) {
      v1Groups[gKey] = { maChu: r.maChu, maSo: r.maSo, loaiLop: r.loaiLop, hocKy: r.hocKy, khoiSet: {}, totalSv: 0 };
    }
    if (r.khoiLop) v1Groups[gKey].khoiSet[r.khoiLop] = true;
    v1Groups[gKey].totalSv += Math.round(parseInputDecimal_(r.soSV, 0));
  });

  const nextV3 = [];
  const handled = {};

  (existingV3 || []).forEach(ex => {
    const semKey = normalizeSemesterKey_(ex.hocKy);
    const gKey = `${ex.maChu}|${ex.maSo}|${ex.loaiLop}|${semKey}`;
    if (!targetSemSet[semKey] || !changedCourseKeys[gKey]) {
      // Môn không biến động hoặc ngoài phạm vi kỳ -> GIỮ NGUYÊN 100% số bài chấm GV đã kê!
      nextV3.push(ex);
      handled[gKey] = true;
      return;
    }
    if (v1Groups[gKey]) {
      const g = v1Groups[gKey];
      nextV3.push({ ...ex, khoiLop: Object.keys(g.khoiSet).join(", "), soLuong: g.totalSv });
      handled[gKey] = true;
    }
    // Nếu không còn lớp nào ở V1 của nhóm biến động này -> gỡ dòng V3 tương ứng
  });

  Object.keys(v1Groups).forEach(gKey => {
    if (!handled[gKey]) {
      const g = v1Groups[gKey];
      nextV3.push({ maChu: g.maChu, maSo: g.maSo, loaiLop: g.loaiLop, hocKy: g.hocKy, khoiLop: Object.keys(g.khoiSet).join(", "), soLuong: g.totalSv });
    }
  });
  return nextV3;
}

function mergeV4Smart_(existingV4, mergedV1Rows, targetSemSet, mergeMode) {
  const lecGroups = {};
  (mergedV1Rows || []).forEach(r => {
    const semKey = normalizeSemesterKey_(r.hocKy);
    if (!targetSemSet[semKey] || r.loaiLop !== "LEC") return;
    const gKey = `${r.maChu}|${r.maSo}|${semKey}`;
    if (!lecGroups[gKey]) lecGroups[gKey] = { maChu: r.maChu, maSo: r.maSo, loaiLop: "LEC", hocKy: r.hocKy, khoiSet: {} };
    if (r.khoiLop) lecGroups[gKey].khoiSet[r.khoiLop] = true;
  });

  const nextV4 = [];
  const handled = {};

  (existingV4 || []).forEach(ex => {
    const semKey = normalizeSemesterKey_(ex.hocKy);
    const gKey = `${ex.maChu}|${ex.maSo}|${semKey}`;
    if (!targetSemSet[semKey]) {
      nextV4.push(ex);
      handled[gKey] = true;
      return;
    }
    if (lecGroups[gKey]) {
      // Cập nhật Khối lớp nhưng TUYỆT ĐỐI GIỮ NGUYÊN Số đề (ex.soDe) GV đã kê!
      nextV4.push({ ...ex, khoiLop: Object.keys(lecGroups[gKey].khoiSet).join(", ") });
      handled[gKey] = true;
    } else if (mergeMode === "append_only") {
      nextV4.push(ex);
      handled[gKey] = true;
    }
  });

  Object.keys(lecGroups).forEach(gKey => {
    if (!handled[gKey]) {
      const g = lecGroups[gKey];
      nextV4.push({ maChu: g.maChu, maSo: g.maSo, loaiLop: "LEC", hocKy: g.hocKy, khoiLop: Object.keys(g.khoiSet).join(", "), soDe: 1 });
    }
  });
  return nextV4;
}

// ----------------------------------------------------------------------------

function repairAllDsGvColQ() {
  const ssMaster = SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
  const wsConfig = ssMaster.getSheetByName("CONFIG");
  const ssDsGv = SpreadsheetApp.openById(APP_CFG.SET_DTU_SPREADSHEET_ID);
  const wsDsGv = ssDsGv.getSheetByName("DS_GV") || ssDsGv.getSheets()[0];

  const targetCellAddr = String((wsConfig && wsConfig.getRange("AK2").getValue()) || "F273").trim();
  const colLetter = String((wsConfig && wsConfig.getRange("AK4").getValue()) || "Q").trim().toUpperCase();
  const colQ = letterToColumn_(colLetter);
  const cfgTeacherMap = getMasterConfigTeacherMap_(wsConfig);

  const data = wsDsGv.getDataRange().getValues();
  let fixed = 0;

  for (let r = 1; r < data.length; r++) {
    const maGV = String(data[r][0] || "").trim();
    const hoTen = String(data[r][1] || "").trim();
    const cfgEntry = cfgTeacherMap[normalizeMaGV_(maGV)] || null;
    const fileId = resolvePersonalFileId_(data[r], cfgEntry, "");
    const currentQ = parseSheetTotalNumber_(data[r][colQ - 1], 0);
    if (!maGV || !fileId) continue;

    try {
      const personalSs = SpreadsheetApp.openById(fileId);
      const sheet = findPersonalReportSheet_(personalSs, hoTen, maGV);
      if (!sheet) continue;

      const f273 = Math.round(parseSheetTotalNumber_(sheet.getRange(targetCellAddr).getValue(), 0) * 100) / 100;
      if (Math.abs(f273 - currentQ) >= 0.01) {
        wsDsGv.getRange(r + 1, colQ).setValue(f273);
        if (wsConfig && cfgEntry && cfgEntry.rowIndex) {
          wsConfig.getRange(cfgEntry.rowIndex, 16).setValue(f273);
        }
        Logger.log(`✅ [${maGV}] ${hoTen}: ${currentQ} -> ${f273}`);
        fixed++;
      }
    } catch (e) {
      Logger.log(`⚠️ [${maGV}] Lỗi đọc file ${fileId}: ${e.message}`);
    }
  }
  Logger.log(`Hoàn tất đồng bộ cột ${colLetter}: đã cập nhật ${fixed} giảng viên.`);
}
