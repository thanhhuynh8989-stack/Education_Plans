// ============================================================================
// 05_Import_Batch_Reports.gs - IMPORT TKB, ĐỒNG BỘ HÀNG LOẠT & XUẤT BÁO CÁO
// ============================================================================

function buildDmhpLookupMap() {
  const ss = getMasterSpreadsheet();
  const sheet = ss.getSheetByName(APP_CFG.SHEET_DMHP);
  const map = {};
  if (!sheet || sheet.getLastRow() < 2) return map;

  const vals = sheet.getRange(2, 1, sheet.getLastRow() - 1, 14).getValues();
  const types = APP_CFG.DMHP_TYPES;
  for (let i = 0; i < vals.length; i++) {
    const r = vals[i];
    const maGhep = String(r[5] || (String(r[0] || "") + String(r[1] || ""))).trim().toUpperCase();
    if (!maGhep) continue;
    map[maGhep] = {};
    types.forEach((t, idx) => {
      const v = r[7 + idx];
      if (v !== "" && v !== null && !isNaN(v)) {
        map[maGhep][t] = Number(v);
      }
    });
  }
  return map;
}

function handleImportTkbData(user, payload) {
  assertAdmin(user);
  const rows = payload.rows || [];
  if (!Array.isArray(rows) || rows.length < 2) {
    return { success: false, message: "File Excel không có dữ liệu hợp lệ." };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const ss = getMasterSpreadsheet();
    const tkb = ss.getSheetByName(APP_CFG.SHEET_TKB);
    const dmhpMap = buildDmhpLookupMap();
    const c = APP_CFG.TKB_COLS;

    const outRows = [];
    for (let i = 1; i < rows.length; i++) {
      const src = rows[i];
      const maChu = String(src[1] || "").trim();
      const maSo = String(src[2] || "").trim();
      if (!maChu && !maSo) continue;

      const row36 = new Array(36).fill("");
      for (let col = 0; col < Math.min(src.length, 36); col++) {
        row36[col] = src[col];
      }

      const loaiLop = String(row36[c.LOAI_LOP - 1] || "LEC").trim().toUpperCase();
      const maGhep = (maChu + maSo).toUpperCase();
      const coef = (dmhpMap[maGhep] && dmhpMap[maGhep][loaiLop] !== undefined)
        ? dmhpMap[maGhep][loaiLop]
        : (Number(row36[c.HE_SO - 1]) || 1.0);

      row36[c.HE_SO - 1] = coef; // Cột AC (29)
      row36[c.LOG_UPDATE - 1] = "Import " + new Date().toLocaleDateString("vi-VN");
      outRows.push(row36);
    }

    if (tkb.getLastRow() >= 2) {
      tkb.getRange(2, 1, tkb.getLastRow() - 1, 36).clearContent();
    }
    if (outRows.length > 0) {
      tkb.getRange(2, 1, outRows.length, 36).setValues(outRows);
    }

    return {
      success: true,
      message: "Đã import thành công " + outRows.length + " dòng TKB và đối soát hệ số từ DM_HOC_PHAN!"
    };
  } finally {
    lock.releaseLock();
  }
}

function syncSingleTeacherFromTkb(maGV, tkbRows, cfgEntry) {
  if (!cfgEntry || !cfgEntry.fileId) return 0;
  const pSs = SpreadsheetApp.openById(cfgEntry.fileId);
  const sheet = pSs.getSheets()[0];
  const c = APP_CFG.TKB_COLS;

  const myRows = tkbRows.filter(r => String(r[c.MA_GV - 1] || "").trim().toUpperCase() === maGV.toUpperCase());
  const maxRows = ZONE_RANGES.zone_1.endRow - ZONE_RANGES.zone_1.startRow + 1;
  const outMatrix = [];

  for (let i = 0; i < maxRows; i++) {
    const r = myRows[i];
    if (r) {
      outMatrix.push([
        r[c.MA_CHU - 1] || "",
        r[c.MA_SO - 1] || "",
        "",
        "",
        r[c.KHOI_LOP - 1] || "",
        r[c.LOAI_LOP - 1] || "",
        r[c.HOC_KY - 1] || "",
        r[c.SO_SV - 1] || "",
        "",
        r[c.SO_GIO - 1] || "",
        r[c.HE_SO - 1] || 1.0
      ]);
    } else {
      outMatrix.push(new Array(11).fill(""));
    }
  }

  sheet.getRange(ZONE_RANGES.zone_1.startRow, 2, maxRows, 11).setValues(outMatrix);
  SpreadsheetApp.flush();
  return Number(sheet.getRange(APP_CFG.CONFIG_CELLS.TONG_GIO_REF).getValue() || 0);
}

function handleStartBatchSync(user, payload) {
  assertCanManageCourse(user);
  const list = payload.maGvList || [];
  if (!list.length) return { success: false, message: "Danh sách giảng viên trống." };

  const ss = getMasterSpreadsheet();
  const tkb = ss.getSheetByName(APP_CFG.SHEET_TKB);
  const tkbRows = tkb.getLastRow() >= 2 ? tkb.getRange(2, 1, tkb.getLastRow() - 1, 36).getValues() : [];
  const cfgSheet = ss.getSheetByName(APP_CFG.SHEET_CONFIG);
  const cfgMap = getTeacherConfigMap();

  let count = 0;
  list.forEach(maGV => {
    const key = String(maGV).trim().toUpperCase();
    const entry = cfgMap[key];
    if (entry && entry.fileId) {
      const total = syncSingleTeacherFromTkb(key, tkbRows, entry);
      cfgSheet.getRange(entry.rowIndex, 16).setValue(total);
      count++;
    }
  });

  return {
    success: true,
    status: "COMPLETED",
    message: "Đã đồng bộ TKB sang file cá nhân cho " + count + "/" + list.length + " giảng viên!"
  };
}

function handleStartBatchStatistics(user, payload) {
  assertCanManageCourse(user);
  const requestedList = Array.isArray(payload.maGvList) ? payload.maGvList : [];
  const allAccounts = loadAccountsFromSetDtu();
  const allowedAccounts = filterAccountsByUserScope_(user, allAccounts);
  const allowedSet = {};
  allowedAccounts.forEach(a => { allowedSet[String(a.maGV || "").trim().toUpperCase()] = true; });
  const list = requestedList.filter(m => allowedSet[String(m || "").trim().toUpperCase()]);
  if (!list.length) {
    return { success: false, message: "Không có giảng viên hợp lệ trong phạm vi quản lý của bạn." };
  }

  const ss = getMasterSpreadsheet();
  const cfgSheet = ss.getSheetByName(APP_CFG.SHEET_CONFIG);
  const dsSs = getSetDtuSpreadsheet();
  const wsDsGv = dsSs.getSheetByName(APP_CFG.SHEET_DS_GV) || dsSs.getSheets()[0];
  const cfgMap = getTeacherConfigMap(allAccounts);

  let count = 0;
  let errCount = 0;
  list.forEach(maGV => {
    const key = String(maGV || "").trim().toUpperCase();
    const entry = cfgMap[key];
    if (entry && entry.fileId) {
      try {
        const pSs = SpreadsheetApp.openById(entry.fileId);
        const pSheet = findPersonalReportSheet_(pSs, "", key);
        if (!pSheet) return;
        const total = entry.dsGvRowIndex
          ? syncTotalHoursToDsGv_(pSheet, cfgSheet, wsDsGv, entry.dsGvRowIndex, 0, key)
          : Math.round(parseSheetTotalNumber_(pSheet.getRange(APP_CFG.CONFIG_CELLS.TONG_GIO_REF).getValue(), 0) * 100) / 100;
        if (entry.configRowIndex && !entry.dsGvRowIndex) {
          cfgSheet.getRange(entry.configRowIndex, 16).setValue(total);
        }
        count++;
      } catch (e) {
        Logger.log("⚠️ Lỗi thống kê GV " + key + ": " + e.message);
        errCount++;
      }
    }
  });

  return {
    success: true,
    status: "COMPLETED",
    message: "Đã thống kê & cập nhật Tổng giờ quy chuẩn cho " + count + " giảng viên" + (errCount > 0 ? (" (" + errCount + " lỗi)") : "") + "!"
  };
}

function handleGetQueueStatus(payload) {
  const cache = CacheService.getScriptCache();
  const raw = payload.queueKey ? cache.get(payload.queueKey) : null;
  if (!raw) {
    return { success: true, data: { status: "COMPLETED", processed: 1, total: 1 } };
  }
  return { success: true, data: JSON.parse(raw) };
}

function buildGoogleSheetPdfExportUrl_(fileId, sheetGid, lastPrintRow, includeRange) {
  if (!fileId) return "";
  const r2 = Math.max(20, Math.min(400, Number(lastPrintRow) || 282));
  const params = [
    "format=pdf",
    "size=A4",
    "portrait=true",
    "scale=2",
    "fitw=true",
    "fzr=true",
    "fzc=false",
    "gridlines=false",
    "sheetnames=false",
    "printtitle=false",
    "pagenum=RIGHT",
    "top_margin=0.35",
    "bottom_margin=0.35",
    "left_margin=0.20",
    "right_margin=0.20",
    "horizontal_alignment=CENTER",
    "vertical_alignment=TOP"
  ];
  // Lưu ý: Google Sheets chỉ lặp frozen rows (fzr=true) khi KHÔNG truyền r1/r2/c1/c2 (chế độ Current Sheet).
  // Trên sheet tạm (__PDF_TMP_), ta đã ẩn sẵn cột P..Z và các dòng thừa dưới lastPrintRow nên KHÔNG truyền r1/r2/c1/c2.
  if (includeRange) {
    params.push("r1=0", "r2=" + r2, "c1=0", "c2=15");
  }
  if (sheetGid !== undefined && sheetGid !== null && String(sheetGid) !== "") {
    params.push("gid=" + encodeURIComponent(String(sheetGid)));
  }
  return "https://docs.google.com/spreadsheets/d/" + fileId + "/export?" + params.join("&");
}

function resolvePersonalSheetGid_(fileId, maGV) {
  if (!fileId) return "";
  try {
    const pSs = SpreadsheetApp.openById(fileId);
    const pSheet = (typeof findPersonalReportSheet_ === "function")
      ? findPersonalReportSheet_(pSs, "", maGV)
      : pSs.getSheets()[0];
    return pSheet ? String(pSheet.getSheetId()) : "";
  } catch (e) {
    Logger.log("⚠️ Không lấy được gid sheet cá nhân cho " + maGV + ": " + e.message);
    return "";
  }
}

function handlePreviewPersonalReport(user, payload) {
  const maGV = String((payload && payload.maGV) || (user && user.maGV) || "").trim().toUpperCase();
  assertCanAccessTeacher(user, maGV);
  const cfgMap = getTeacherConfigMap();
  const entry = cfgMap[maGV];
  if (!entry || !entry.fileId) {
    return { success: false, message: "Chưa tìm thấy file bảng kê cá nhân của " + maGV };
  }

  const canOpenSheet = Boolean(user && (user.isAdmin || user.isManager));
  const sheetGid = resolvePersonalSheetGid_(entry.fileId, maGV);
  const sheetUrl = canOpenSheet
    ? ("https://docs.google.com/spreadsheets/d/" + entry.fileId + "/edit" + (sheetGid ? ("#gid=" + sheetGid) : ""))
    : "";

  return {
    success: true,
    fileId: entry.fileId,
    sheetGid: sheetGid,
    canOpenSheet: canOpenSheet,
    sheetUrl: sheetUrl,
    pdfExportUrl: buildGoogleSheetPdfExportUrl_(entry.fileId, sheetGid, 282, true)
  };
}

function pdfParseSheetNum_(v) {
  if (typeof parseSheetTotalNumber_ === "function") {
    return parseSheetTotalNumber_(v, 0);
  }
  if (typeof v === "number") return isNaN(v) ? 0 : v;
  const n = parseFloat(String(v === undefined || v === null ? "" : v).replace(/,/g, "."));
  return isNaN(n) ? 0 : n;
}

function isZoneDataRowEmptyForPdf_(rv, rd) {
  const maChu = String(rd[1] || "").trim();
  const maSo = String(rd[2] || "").trim();
  const khoiLop = String(rd[5] || "").trim();
  const loaiLop = String(rd[6] || "").trim();
  let tenMon = String(rd[4] || "").trim();
  if (tenMon === "0" || tenMon === "-" || tenMon.indexOf("#") === 0) tenMon = "";

  const q1 = Math.abs(pdfParseSheetNum_(rv[12]));
  const q2 = Math.abs(pdfParseSheetNum_(rv[13]));
  const q3 = Math.abs(pdfParseSheetNum_(rv[14]));
  const hasQc = (q1 > 0.0001) || (q2 > 0.0001) || (q3 > 0.0001);

  return !maChu && !maSo && !tenMon && !khoiLop && !loaiLop && !hasQc;
}

function groupContiguousRows_(rowIndices) {
  if (!rowIndices || rowIndices.length === 0) return [];
  const sorted = rowIndices.slice().sort(function (a, b) { return a - b; });
  const runs = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev) continue;
    if (cur === prev + 1) {
      prev = cur;
    } else {
      runs.push({ startRow: start, count: prev - start + 1 });
      start = cur;
      prev = cur;
    }
  }
  runs.push({ startRow: start, count: prev - start + 1 });
  return runs;
}

function detectHeaderFreezeRowForPdf_(disp, bounds) {
  // Tìm dòng chứa tiêu đề Mục 1 ("1. Khối lượng giảng dạy..."), đóng băng toàn bộ phần Header + Thông tin GV phía trên nó (thường dòng 1..9)
  let v1TitleRow = -1;
  const maxScan = Math.min(disp.length, 20);
  for (let r = 0; r < maxScan; r++) {
    const line = String(disp[r][0] || "") + " " + String(disp[r][1] || "");
    const norm = (typeof toAsciiUpper_ === "function") ? toAsciiUpper_(line) : line.toUpperCase();
    if (norm.indexOf("1. KHOI LUONG GIANG DAY") !== -1 || norm.indexOf("KHOI LUONG GIANG DAY LY THUYET") !== -1) {
      v1TitleRow = r + 1; // 1-based
      break;
    }
  }
  if (v1TitleRow === -1 && bounds && bounds.VUNG_1 && bounds.VUNG_1.start > 4) {
    v1TitleRow = bounds.VUNG_1.start - 3;
  }
  if (v1TitleRow <= 2) return 9;

  // Lùi qua dòng trống ngăn cách ngay trên tiêu đề Vùng 1 (VD dòng 10 trống -> đóng băng dòng 1..9)
  let freezeEnd = v1TitleRow - 1;
  while (freezeEnd > 1) {
    const rowDisp = disp[freezeEnd - 1] || [];
    const hasAnyText = rowDisp.some(function (c) { return String(c || "").trim() !== ""; });
    if (hasAnyText) break;
    freezeEnd--;
  }
  return Math.max(1, Math.min(freezeEnd, 11));
}

function detectLastPrintRowForPdf_(disp) {
  const limit = Math.min(disp.length, 320);
  for (let r = limit - 1; r >= 0; r--) {
    const row = disp[r] || [];
    for (let c = 0; c < Math.min(row.length, 15); c++) {
      if (String(row[c] || "").trim() !== "") {
        return Math.min(limit, r + 2); // +1 vì 1-based, +1 dòng đệm đáy chữ ký
      }
    }
  }
  return Math.min(Math.max(disp.length, 282), 300);
}

function detectEmptyRowRunsForPdf_(vals, disp, bounds) {
  const emptyRows = [];
  const tableZones = [
    { key: "VUNG_1", fallbackStart: 14, fallbackEnd: 93 },
    { key: "VUNG_2", fallbackStart: 99, fallbackEnd: 178 },
    { key: "VUNG_3", fallbackStart: 184, fallbackEnd: 223 },
    { key: "VUNG_4", fallbackStart: 229, fallbackEnd: 248 }
  ];

  for (let z = 0; z < tableZones.length; z++) {
    const spec = tableZones[z];
    const b = (bounds && bounds[spec.key] && bounds[spec.key].start > 0)
      ? bounds[spec.key]
      : { start: spec.fallbackStart, end: spec.fallbackEnd };
    const startR = Math.max(1, b.start);
    let endR = Math.min(disp.length, b.end);

    // Mở rộng sát lên ngay trước dòng "TỔNG CỘNG:" thực tế (tránh sót dòng cuối như dòng 80 của Vùng 2 khi CONFIG lệch 1 dòng)
    const maxProbe = Math.min(disp.length, endR + 5);
    for (let probe = endR + 1; probe <= maxProbe; probe++) {
      const pText = String((disp[probe - 1] && disp[probe - 1][0]) || "").trim().toUpperCase();
      if (pText.indexOf("TỔNG") !== -1 || pText.indexOf("TONG") !== -1) {
        endR = probe - 1;
        break;
      }
    }

    for (let rowNum = startR; rowNum <= endR; rowNum++) {
      const rv = vals[rowNum - 1] || [];
      const rd = disp[rowNum - 1] || [];
      // Bảo vệ tuyệt đối không bao giờ ẩn dòng TỔNG CỘNG hoặc tiêu đề vùng
      const colAText = String(rd[0] || "").trim().toUpperCase();
      if (colAText.indexOf("TỔNG") !== -1 || colAText.indexOf("TONG") !== -1) continue;
      if (isZoneDataRowEmptyForPdf_(rv, rd)) {
        emptyRows.push(rowNum);
      }
    }
  }

  // Vùng 8 (Hoạt động khoa học - NCKH): ẩn các dòng trống (hoặc nhãn mặc định "Hoạt động khác 2") không có giờ quy chuẩn
  const b8 = (bounds && bounds.VUNG_8 && bounds.VUNG_8.start > 0)
    ? bounds.VUNG_8
    : { start: 262, end: 265 };
  const start8 = Math.max(1, b8.start);
  const end8 = Math.min(disp.length, b8.end);
  for (let rowNum8 = start8; rowNum8 <= end8; rowNum8++) {
    const rv8 = vals[rowNum8 - 1] || [];
    const rd8 = disp[rowNum8 - 1] || [];
    const colAText8 = String(rd8[0] || "").trim().toUpperCase();
    if (colAText8.indexOf("TỔNG") !== -1 || colAText8.indexOf("TONG") !== -1) continue;
    const content8 = String(rd8[1] || "").trim();
    const isEmptyPlaceholder8 = !content8 || content8.toLowerCase() === "hoạt động khác 2";
    const qc8 = Math.abs(pdfParseSheetNum_(rv8[13])); // Cột N (index 13)
    if (isEmptyPlaceholder8 && qc8 <= 0.0001) {
      emptyRows.push(rowNum8);
    }
  }

  return {
    emptyRowsCount: emptyRows.length,
    runs: groupContiguousRows_(emptyRows)
  };
}

function cleanupStalePdfTempSheets_(pSs) {
  if (!pSs) return;
  try {
    const sheets = pSs.getSheets();
    for (let i = 0; i < sheets.length; i++) {
      const sh = sheets[i];
      if (String(sh.getName() || "").indexOf("__PDF_TMP_") === 0) {
        if (sheets.length > 1) {
          pSs.deleteSheet(sh);
        }
      }
    }
  } catch (e) {
    Logger.log("⚠️ Dọn sheet tạm PDF cũ: " + e.message);
  }
}

/**
 * Chạy 1 lần trong Apps Script Editor (nếu cần) để cấp quyền UrlFetchApp cho lệnh xuất PDF nguyên mẫu Google Sheet.
 */
function authorizePdfExportPermissions() {
  const token = ScriptApp.getOAuthToken();
  const resp = UrlFetchApp.fetch("https://www.googleapis.com/oauth2/v3/tokeninfo?access_token=" + encodeURIComponent(token), {
    muteHttpExceptions: true
  });
  Logger.log("PDF Export OAuth check HTTP " + resp.getResponseCode());
  return { ok: resp.getResponseCode() === 200 };
}

function handleExportPersonalPdf(user, payload) {
  const maGV = String((payload && payload.maGV) || (user && user.maGV) || "").trim().toUpperCase();
  if (!maGV) {
    return { success: false, message: "Thiếu mã giảng viên để xuất PDF." };
  }
  assertCanAccessTeacher(user, maGV);

  const canOpenSheet = Boolean(user && (user.isAdmin || user.isManager));
  const accounts = loadAccountsFromSetDtu();
  const acc = accounts.find(function (a) {
    return String(a.maGV || "").trim().toUpperCase() === maGV;
  }) || {};

  const cfgMap = getTeacherConfigMap(accounts);
  const entry = cfgMap[maGV] || {};
  const fileId = entry.fileId || acc.fileId || "";
  if (!fileId) {
    return { success: false, message: "Chưa tìm thấy file Google Sheet bảng kê cá nhân của " + maGV };
  }

  const hoTen = String((payload && payload.hoTen) || acc.hoTen || maGV).trim();
  const safeName = hoTen
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || maGV;
  const filename = "BangKe_KL01a_" + safeName + "_" + maGV + ".pdf";

  const lock = (typeof LockService !== "undefined" && LockService.getScriptLock) ? LockService.getScriptLock() : null;
  let lockAcquired = false;
  let pSs = null;
  let tmpSheet = null;
  let origSheetGid = "";
  let lastPrintRow = 282;
  let headerFreezeRow = 9;
  let hiddenRowsCount = 0;

  try {
    if (lock) {
      lockAcquired = lock.tryLock(15000);
    }

    pSs = SpreadsheetApp.openById(fileId);
    const pSheet = (typeof findPersonalReportSheet_ === "function")
      ? findPersonalReportSheet_(pSs, "", maGV)
      : pSs.getSheets()[0];
    if (!pSheet) {
      return { success: false, message: "Không tìm thấy sheet bảng kê trong file cá nhân của " + maGV };
    }

    origSheetGid = String(pSheet.getSheetId());
    const maxRowsSheet = pSheet.getMaxRows ? pSheet.getMaxRows() : Math.max(pSheet.getLastRow(), 285);
    const maxColsSheet = pSheet.getMaxColumns ? pSheet.getMaxColumns() : 15;
    const scanRows = Math.min(maxRowsSheet, Math.max(pSheet.getLastRow(), 285), 350);
    const scanCols = Math.min(maxColsSheet, 15);
    const rng = pSheet.getRange(1, 1, scanRows, scanCols);
    const vals = rng.getValues();
    const disp = rng.getDisplayValues();

    let bounds = {};
    try {
      if (typeof loadFormRulesFromMasterConfig_ === "function" && typeof resolveZoneBoundsByConfig_ === "function") {
        const cfgObj = loadFormRulesFromMasterConfig_();
        bounds = resolveZoneBoundsByConfig_(disp, cfgObj) || {};
      }
    } catch (cfgErr) {
      Logger.log("⚠️ Dùng ranh giới vùng mặc định KL 01a: " + cfgErr.message);
    }

    headerFreezeRow = detectHeaderFreezeRowForPdf_(disp, bounds);
    lastPrintRow = detectLastPrintRowForPdf_(disp);
    const emptyInfo = detectEmptyRowRunsForPdf_(vals, disp, bounds);
    hiddenRowsCount = emptyInfo.emptyRowsCount;

    const fallbackSheetUrl = canOpenSheet
      ? ("https://docs.google.com/spreadsheets/d/" + fileId + "/edit#gid=" + origSheetGid)
      : "";
    const fallbackPdfUrl = buildGoogleSheetPdfExportUrl_(fileId, origSheetGid, lastPrintRow, true);

    // Dọn sheet tạm còn sót (nếu có) trước khi tạo sheet tạm mới
    cleanupStalePdfTempSheets_(pSs);

    // Tạo bản sao tạm ngay trong cùng file Google Sheet (bảo toàn 100% định dạng, công thức, mẫu gốc & không đụng file gốc)
    tmpSheet = pSheet.copyTo(pSs);
    tmpSheet.setName("__PDF_TMP_" + String(Date.now()).slice(-6));
    if (typeof tmpSheet.showSheet === "function") {
      tmpSheet.showSheet();
    }

    // 0. Mở hiện toàn bộ dòng 1..lastPrintRow và cột A..O trước khi lọc ẩn dòng trống
    // (tránh trường hợp file gốc của GV đang bị ẩn nhầm dòng header 1..13 hoặc dòng dữ liệu!)
    try {
      if (typeof tmpSheet.showRows === "function") {
        tmpSheet.showRows(1, lastPrintRow);
      }
      if (typeof tmpSheet.showColumns === "function") {
        tmpSheet.showColumns(1, 15);
      }
    } catch (showErr) {
      Logger.log("⚠️ Bỏ qua showRows/showColumns khởi tạo: " + showErr.message);
    }

    // 1. Gỡ đóng băng cột (nếu sheet gốc đang freeze 12 cột) và đóng băng dòng 1..9 (thông tin GV) để lặp lại trên mọi trang
    try {
      if (typeof tmpSheet.setFrozenColumns === "function") {
        tmpSheet.setFrozenColumns(0);
      }
      tmpSheet.setFrozenRows(headerFreezeRow);
    } catch (frzErr) {
      Logger.log("⚠️ Không đặt được frozenRows=" + headerFreezeRow + ": " + frzErr.message);
    }

    // 2. Ẩn toàn bộ các dòng trống của từng vùng theo từng cụm liên tiếp (tối ưu số lần gọi API)
    for (let i = 0; i < emptyInfo.runs.length; i++) {
      const run = emptyInfo.runs[i];
      if (run.count > 0) {
        tmpSheet.hideRows(run.startRow, run.count);
      }
    }

    // 3. Ẩn các dòng trống dư phía dưới phần chữ ký (từ lastPrintRow + 1 đến cuối sheet) để không sinh trang trắng
    const maxRowsTmp = tmpSheet.getMaxRows ? tmpSheet.getMaxRows() : maxRowsSheet;
    if (maxRowsTmp > lastPrintRow && typeof tmpSheet.hideRows === "function") {
      try {
        tmpSheet.hideRows(lastPrintRow + 1, maxRowsTmp - lastPrintRow);
      } catch (trailErr) {
        Logger.log("⚠️ Bỏ qua ẩn dòng thừa cuối sheet: " + trailErr.message);
      }
    }

    // 4. Ẩn các cột phụ trợ bên phải cột O (P..Z) để vừa trang ngang A4 Dọc mà KHÔNG cần truyền r1/r2/c1/c2 (giữ fzr=true hoạt động!)
    const maxCols = tmpSheet.getMaxColumns ? tmpSheet.getMaxColumns() : 15;
    if (maxCols > 15 && typeof tmpSheet.hideColumns === "function") {
      try {
        tmpSheet.hideColumns(16, maxCols - 15);
      } catch (colErr) {
        Logger.log("⚠️ Bỏ qua ẩn cột phụ trợ: " + colErr.message);
      }
    }

    SpreadsheetApp.flush();

    const tmpGid = String(tmpSheet.getSheetId());
    // includeRange = false -> Google Sheets xuất chế độ Current Sheet nên fzr=true lặp dòng 1..9 trên MỌI trang!
    const nativeExportUrl = buildGoogleSheetPdfExportUrl_(fileId, tmpGid, lastPrintRow, false);

    // 5. Xuất PDF trực tiếp từ Google Sheets Export Engine bằng OAuth token của Apps Script
    const response = UrlFetchApp.fetch(nativeExportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });

    const httpCode = response.getResponseCode();
    const headers = response.getHeaders ? response.getHeaders() : {};
    const contentType = String(headers["Content-Type"] || headers["content-type"] || "").toLowerCase();
    const pdfBytes = response.getBlob ? response.getBlob().getBytes() : response.getContent();
    const isPdfMagic = pdfBytes && pdfBytes.length > 4 &&
      pdfBytes[0] === 0x25 && pdfBytes[1] === 0x50 && pdfBytes[2] === 0x44 && pdfBytes[3] === 0x46; // "%PDF"

    if (httpCode === 200 && (isPdfMagic || contentType.indexOf("application/pdf") !== -1)) {
      const pdfBase64 = Utilities.base64Encode(pdfBytes);
      return {
        success: true,
        fallbackOnly: false,
        mode: "GOOGLE_SHEET_NATIVE_PDF",
        filename: filename,
        pdfBase64: pdfBase64,
        googleSheetPdfUrl: fallbackPdfUrl,
        sheetUrl: fallbackSheetUrl,
        canOpenSheet: canOpenSheet,
        stats: {
          hiddenRowsCount: hiddenRowsCount,
          frozenRows: headerFreezeRow,
          lastPrintRow: lastPrintRow
        }
      };
    }

    Logger.log("⚠️ Google Sheets export PDF trả HTTP " + httpCode + " (Content-Type: " + contentType + ")");
    return {
      success: true,
      fallbackOnly: true,
      mode: "GOOGLE_SHEET_URL_FALLBACK",
      filename: filename,
      pdfBase64: "",
      googleSheetPdfUrl: fallbackPdfUrl,
      sheetUrl: fallbackSheetUrl,
      canOpenSheet: canOpenSheet,
      stats: {
        hiddenRowsCount: hiddenRowsCount,
        frozenRows: headerFreezeRow,
        lastPrintRow: lastPrintRow
      },
      message: "Máy chủ Google Sheets phản hồi HTTP " + httpCode + ". Chuyển sang lệnh xuất PDF trực tiếp từ Google Sheet."
    };
  } catch (err) {
    const errMsg = err && err.message ? err.message : String(err);
    const needsScopeAuth = /UrlFetchApp|external_request|permission|quyền/i.test(errMsg);
    Logger.log("⚠️ Lỗi xuất PDF nguyên mẫu Google Sheet cho " + maGV + ": " + errMsg);
    const fallbackSheetUrl = canOpenSheet
      ? ("https://docs.google.com/spreadsheets/d/" + fileId + "/edit" + (origSheetGid ? ("#gid=" + origSheetGid) : ""))
      : "";
    const fallbackPdfUrl = buildGoogleSheetPdfExportUrl_(fileId, origSheetGid, lastPrintRow, true);
    return {
      success: Boolean(fallbackPdfUrl),
      fallbackOnly: true,
      needsScopeAuth: needsScopeAuth,
      mode: "GOOGLE_SHEET_URL_FALLBACK",
      filename: filename,
      pdfBase64: "",
      googleSheetPdfUrl: fallbackPdfUrl,
      sheetUrl: fallbackSheetUrl,
      canOpenSheet: canOpenSheet,
      stats: {
        hiddenRowsCount: hiddenRowsCount,
        frozenRows: headerFreezeRow,
        lastPrintRow: lastPrintRow
      },
      message: needsScopeAuth
        ? "Cần cấp quyền UrlFetchApp 1 lần trên GAS Editor (chạy hàm authorizePdfExportPermissions). Đang dùng lệnh in PDF trực tiếp từ Google Sheet."
        : ("Chuyển sang lệnh xuất PDF từ Google Sheet: " + errMsg)
    };
  } finally {
    // Luôn xóa sheet tạm để giữ nguyên vẹn 100% file Google Sheet gốc của Giảng viên
    if (pSs && tmpSheet) {
      try {
        pSs.deleteSheet(tmpSheet);
        SpreadsheetApp.flush();
      } catch (delErr) {
        Logger.log("⚠️ Lỗi xóa sheet tạm PDF: " + delErr.message);
      }
    }
    if (lock && lockAcquired) {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}