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
  const list = payload.maGvList || [];
  const ss = getMasterSpreadsheet();
  const cfgSheet = ss.getSheetByName(APP_CFG.SHEET_CONFIG);
  const dsSs = getSetDtuSpreadsheet();
  const wsDsGv = dsSs.getSheetByName(APP_CFG.SHEET_DS_GV) || dsSs.getSheets()[0];
  const cfgMap = getTeacherConfigMap();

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

function buildGoogleSheetPdfExportUrl_(fileId, sheetGid) {
  if (!fileId) return "";
  const params = [
    "format=pdf",
    "size=A4",
    "portrait=true",
    "fitw=true",
    "fzr=true",
    "fzc=false",
    "gridlines=true",
    "sheetnames=false",
    "printtitle=false",
    "pagenum=RIGHT",
    "top_margin=0.35",
    "bottom_margin=0.35",
    "left_margin=0.25",
    "right_margin=0.25"
  ];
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
  const maGV = String(payload.maGV || user.maGV || "").trim().toUpperCase();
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
    pdfExportUrl: buildGoogleSheetPdfExportUrl_(entry.fileId, sheetGid)
  };
}

function pdfEscHtml_(val) {
  return String(val === undefined || val === null ? "" : val)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function pdfNum_(val, fallback) {
  if (typeof parseSmartNumber_ === "function") {
    return parseSmartNumber_(val, fallback === undefined ? 0 : fallback);
  }
  const n = parseFloat(String(val === undefined || val === null ? "" : val).replace(/,/g, "."));
  return isNaN(n) ? (fallback === undefined ? 0 : fallback) : n;
}

function pdfRound_(val, decimals) {
  const d = decimals === undefined ? 2 : decimals;
  const f = Math.pow(10, d);
  return Math.round((pdfNum_(val, 0) + Number.EPSILON) * f) / f;
}

function pdfFmt_(val, decimals) {
  const n = pdfRound_(val, decimals === undefined ? 2 : decimals);
  return n.toFixed(decimals === undefined ? 2 : decimals);
}

function pdfFmtCompact_(val) {
  const n = pdfNum_(val, 0);
  if (Math.abs(n - Math.round(n)) < 0.0001) return String(Math.round(n));
  return String(pdfRound_(n, 2));
}

function pdfSemKey_(rawHk) {
  const s = String(rawHk === undefined || rawHk === null ? "" : rawHk).trim().toUpperCase();
  if (!s) return "hk1";
  if (s.indexOf("HÈ") !== -1 || s === "HE" || s === "HK3" || s === "3" || s.indexOf("SUMMER") !== -1) return "hkHe";
  if (s === "2" || s === "HK2" || s === "HK 2" || s === "HKII" || s === "HK II" || s.indexOf("II") !== -1) return "hk2";
  return "hk1";
}

function pdfCalcRowQc_(row, zoneKey) {
  if (!row || typeof row !== "object") return 0;
  if (zoneKey === "v1") {
    const gio = pdfNum_(row.soGio, 0);
    const hsl = pdfNum_(row.heSoLop, 1) || 1;
    const hsm = pdfNum_(row.heSoMon, 1) || 1;
    const calc = pdfRound_(gio * hsl * hsm, 2);
    return calc > 0 ? calc : pdfRound_(pdfNum_(row.quyChuan, 0), 2);
  }
  if (zoneKey === "v2") {
    const sl = pdfNum_(row.soLuong !== undefined ? row.soLuong : row.soSV, 0);
    const hs = pdfNum_(row.heSo !== undefined ? row.heSo : row.heSoLop, 0);
    const calc = pdfRound_(sl * hs, 2);
    return calc > 0 ? calc : pdfRound_(pdfNum_(row.quyChuan, 0), 2);
  }
  if (zoneKey === "v3") {
    const sl = pdfNum_(row.soLuong, 0);
    const hs = pdfNum_(row.heSo !== undefined ? row.heSo : row.heSoLop, 0);
    const calc = pdfRound_(sl * hs, 2);
    return calc > 0 ? calc : pdfRound_(pdfNum_(row.quyChuan, 0), 2);
  }
  if (zoneKey === "v4") {
    const sl = pdfNum_(row.soDe !== undefined ? row.soDe : row.soLuong, 0);
    const hs = pdfNum_(row.heSo !== undefined ? row.heSo : row.heSoLop, 0);
    const calc = pdfRound_(sl * hs, 2);
    return calc > 0 ? calc : pdfRound_(pdfNum_(row.quyChuan, 0), 2);
  }
  if (zoneKey === "v5") {
    const h1 = pdfNum_(row.hocKy1, 0);
    const h2 = pdfNum_(row.hocKy2, 0);
    const h3 = row.hasSummer ? pdfNum_(row.hocKyHe, 0) : 0;
    return pdfRound_(h1 + h2 + h3, 2);
  }
  if (zoneKey === "v6") {
    return pdfRound_(pdfNum_(row.quyChuan !== undefined ? row.quyChuan : (row.cotN !== undefined ? row.cotN : row.soGio), 0), 2);
  }
  return 0;
}

function pdfFilterNonEmptyRows_(arr, zoneKey) {
  return (Array.isArray(arr) ? arr : []).filter(function (r) {
    if (!r || typeof r !== "object") return false;
    const maChu = String(r.maChu || "").trim();
    const maSo = String(r.maSo || "").trim();
    const tenMon = String(r.tenMon || r.noiDung || "").trim();
    const qc = pdfCalcRowQc_(r, zoneKey);
    return Boolean(maChu || maSo || tenMon || qc > 0);
  });
}

function buildSmartPersonalPdfHtml_(reportData) {
  const info = reportData.teacherInfo || {};
  const maGV = String(reportData.maGV || info.maGV || "").trim();
  const hoTen = String(reportData.hoTen || info.hoTen || maGV).trim();
  const khoa = String(info.khoa || "TRƯỜNG ĐẠI HỌC DUY TÂN").trim();
  const boMon = String(info.boMon || "").trim();
  const chucVu = String(info.chucVu || info.role || "Giảng viên").trim();
  const _nowYr = new Date();
  const _defaultNamHoc = (_nowYr.getMonth() >= 6)
    ? (_nowYr.getFullYear() + " - " + (_nowYr.getFullYear() + 1))
    : ((_nowYr.getFullYear() - 1) + " - " + _nowYr.getFullYear());
  const namHoc = String(reportData.namHoc || info.namHoc || _defaultNamHoc).trim();

  const zones = reportData.zones || {};
  const v1 = pdfFilterNonEmptyRows_(zones.v1, "v1");
  const v2 = pdfFilterNonEmptyRows_(zones.v2, "v2");
  const v3 = pdfFilterNonEmptyRows_(zones.v3, "v3");
  const v4 = pdfFilterNonEmptyRows_(zones.v4, "v4");
  const v5Raw = Array.isArray(zones.v5) ? zones.v5 : [];
  const v6Raw = Array.isArray(zones.v6) ? zones.v6 : [];

  const totals = {
    v1: { gio: 0, hk1: 0, hk2: 0, hkHe: 0 },
    v2: { hk1: 0, hk2: 0, hkHe: 0 },
    v3: { hk1: 0, hk2: 0, hkHe: 0 },
    v4: { hk1: 0, hk2: 0, hkHe: 0 },
    v5: { hk1: 0, hk2: 0, hkHe: 0 },
    v6: 0
  };

  function semCellsHtml_(qc, hocKy, bucket) {
    const key = pdfSemKey_(hocKy);
    bucket[key] = pdfRound_(bucket[key] + qc, 2);
    return (
      '<td class="num">' + (key === "hk1" ? pdfFmt_(qc) : "") + '</td>' +
      '<td class="num">' + (key === "hk2" ? pdfFmt_(qc) : "") + '</td>' +
      '<td class="num">' + (key === "hkHe" ? pdfFmt_(qc) : "") + '</td>'
    );
  }

  const colgroup15 =
    '<colgroup>' +
    '<col style="width:3.2%;" />' +
    '<col style="width:5.2%;" />' +
    '<col style="width:4.8%;" />' +
    '<col style="width:6.8%;" />' +
    '<col style="width:22.6%;" />' +
    '<col style="width:7.8%;" />' +
    '<col style="width:4.4%;" />' +
    '<col style="width:4.0%;" />' +
    '<col style="width:4.6%;" />' +
    '<col style="width:4.8%;" />' +
    '<col style="width:5.0%;" />' +
    '<col style="width:5.8%;" />' +
    '<col style="width:7.0%;" />' +
    '<col style="width:7.0%;" />' +
    '<col style="width:7.0%;" />' +
    '</colgroup>';

  // VÙNG 1
  const v1Rows = v1.map(function (r, idx) {
    const qc = pdfCalcRowQc_(r, "v1");
    const gio = pdfNum_(r.soGio, 0);
    totals.v1.gio = pdfRound_(totals.v1.gio + gio, 2);
    const maGhep = String(r.maGhep || (String(r.maChu || "") + String(r.maSo || ""))).trim();
    return (
      '<tr>' +
      '<td class="ctr">' + (idx + 1) + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.maChu || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.maSo || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(maGhep) + '</td>' +
      '<td class="txt">' + pdfEscHtml_(r.tenMon || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.khoiLop || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.loaiLop || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.hocKy || "") + '</td>' +
      '<td class="num">' + pdfFmtCompact_(r.soSV || 0) + '</td>' +
      '<td class="num">' + pdfFmtCompact_(r.heSoLop || 1) + '</td>' +
      '<td class="num">' + pdfFmtCompact_(r.heSoMon || 1) + '</td>' +
      '<td class="num">' + pdfFmtCompact_(gio) + '</td>' +
      semCellsHtml_(qc, r.hocKy, totals.v1) +
      '</tr>'
    );
  }).join("");

  // VÙNG 2
  const v2Rows = v2.map(function (r, idx) {
    const qc = pdfCalcRowQc_(r, "v2");
    const maGhep = String(r.maGhep || (String(r.maChu || "") + String(r.maSo || ""))).trim();
    const sl = pdfNum_(r.soLuong !== undefined ? r.soLuong : r.soSV, 0);
    const hs = pdfNum_(r.heSo !== undefined ? r.heSo : r.heSoLop, 0);
    return (
      '<tr>' +
      '<td class="ctr">' + (idx + 1) + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.maChu || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.maSo || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(maGhep) + '</td>' +
      '<td class="txt">' + pdfEscHtml_(r.tenMon || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.khoiLop || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.loaiLop || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.hocKy || "") + '</td>' +
      '<td class="num">' + pdfFmtCompact_(r.soTinChi || r.soTC || 0) + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.donViTinh || "SV") + '</td>' +
      '<td class="num">' + pdfFmtCompact_(sl) + '</td>' +
      '<td class="num">' + pdfFmtCompact_(hs) + '</td>' +
      semCellsHtml_(qc, r.hocKy, totals.v2) +
      '</tr>'
    );
  }).join("");

  // VÙNG 3
  const v3Rows = v3.map(function (r, idx) {
    const qc = pdfCalcRowQc_(r, "v3");
    const maGhep = String(r.maGhep || (String(r.maChu || "") + String(r.maSo || ""))).trim();
    return (
      '<tr>' +
      '<td class="ctr">' + (idx + 1) + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.maChu || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.maSo || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(maGhep) + '</td>' +
      '<td class="txt">' + pdfEscHtml_(r.tenMon || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.khoiLop || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.loaiLop || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.hocKy || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.lanThi || "1") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.donViTinh || "Bài") + '</td>' +
      '<td class="num">' + pdfFmtCompact_(r.soLuong || 0) + '</td>' +
      '<td class="num">' + pdfFmtCompact_(r.heSo !== undefined ? r.heSo : (r.heSoLop || 0)) + '</td>' +
      semCellsHtml_(qc, r.hocKy, totals.v3) +
      '</tr>'
    );
  }).join("");

  // VÙNG 4
  const v4Rows = v4.map(function (r, idx) {
    const qc = pdfCalcRowQc_(r, "v4");
    const maGhep = String(r.maGhep || (String(r.maChu || "") + String(r.maSo || ""))).trim();
    const soDe = pdfNum_(r.soDe !== undefined ? r.soDe : r.soLuong, 0);
    return (
      '<tr>' +
      '<td class="ctr">' + (idx + 1) + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.maChu || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.maSo || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(maGhep) + '</td>' +
      '<td class="txt">' + pdfEscHtml_(r.tenMon || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.khoiLop || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.loaiLop || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.hocKy || "") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.lanThi || "1") + '</td>' +
      '<td class="ctr">' + pdfEscHtml_(r.donViTinh || "Đề") + '</td>' +
      '<td class="num">' + pdfFmtCompact_(soDe) + '</td>' +
      '<td class="num">' + pdfFmtCompact_(r.heSo !== undefined ? r.heSo : (r.heSoLop || 0.8)) + '</td>' +
      semCellsHtml_(qc, r.hocKy, totals.v4) +
      '</tr>'
    );
  }).join("");

  // VÙNG 5-7
  const v5Rows = v5Raw.map(function (r) {
    const h1 = pdfRound_(pdfNum_(r.hocKy1, 0), 2);
    const h2 = pdfRound_(pdfNum_(r.hocKy2, 0), 2);
    const h3 = r.hasSummer ? pdfRound_(pdfNum_(r.hocKyHe, 0), 2) : 0;
    totals.v5.hk1 = pdfRound_(totals.v5.hk1 + h1, 2);
    totals.v5.hk2 = pdfRound_(totals.v5.hk2 + h2, 2);
    totals.v5.hkHe = pdfRound_(totals.v5.hkHe + h3, 2);
    return (
      '<tr>' +
      '<td class="txt" style="font-weight:bold;">' + pdfEscHtml_(r.tenMon || "") + '</td>' +
      '<td class="num">' + (h1 > 0 ? pdfFmt_(h1) : "0.00") + '</td>' +
      '<td class="num">' + (h2 > 0 ? pdfFmt_(h2) : "0.00") + '</td>' +
      '<td class="num">' + (r.hasSummer ? (h3 > 0 ? pdfFmt_(h3) : "0.00") : "—") + '</td>' +
      '</tr>'
    );
  }).join("");

  // VÙNG 8 (NCKH) - lọc bỏ dòng hoạt động khác trống không có giờ
  const v6Filtered = v6Raw.filter(function (r, idx) {
    const qc = pdfCalcRowQc_(r, "v6");
    const title = String(r.tenMon || r.noiDung || "").trim();
    if (idx < 2) return true;
    return qc > 0 || (title && title !== "Hoạt động khác 2");
  });
  const v6Rows = v6Filtered.map(function (r, idx) {
    const qc = pdfCalcRowQc_(r, "v6");
    totals.v6 = pdfRound_(totals.v6 + qc, 2);
    return (
      '<tr>' +
      '<td class="ctr">' + (r.stt || (idx + 1)) + '</td>' +
      '<td class="txt">' + pdfEscHtml_(r.tenMon || r.noiDung || "") + '</td>' +
      '<td class="num">' + pdfFmt_(qc) + '</td>' +
      '</tr>'
    );
  }).join("");

  const totalHk1 = pdfRound_(totals.v1.hk1 + totals.v2.hk1 + totals.v3.hk1 + totals.v4.hk1 + totals.v5.hk1, 2);
  const totalHk2 = pdfRound_(totals.v1.hk2 + totals.v2.hk2 + totals.v3.hk2 + totals.v4.hk2 + totals.v5.hk2, 2);
  const totalHkHe = pdfRound_(totals.v1.hkHe + totals.v2.hkHe + totals.v3.hkHe + totals.v4.hkHe + totals.v5.hkHe, 2);
  const teachingTotal = pdfRound_(totalHk1 + totalHk2 + totalHkHe, 2);
  const nckhTotal = pdfRound_(totals.v6, 2);
  const grandTotal = pdfRound_(teachingTotal + nckhTotal, 2);

  const now = new Date();
  const tz = (typeof Session !== "undefined" && Session.getScriptTimeZone) ? Session.getScriptTimeZone() : "Asia/Ho_Chi_Minh";
  const exportTimestamp = (typeof Utilities !== "undefined" && Utilities.formatDate)
    ? Utilities.formatDate(now, tz, "dd/MM/yyyy HH:mm")
    : now.toISOString().slice(0, 16).replace("T", " ");
  const dd = (typeof Utilities !== "undefined" && Utilities.formatDate) ? Utilities.formatDate(now, tz, "dd") : String(now.getDate());
  const mm = (typeof Utilities !== "undefined" && Utilities.formatDate) ? Utilities.formatDate(now, tz, "MM") : String(now.getMonth() + 1);
  const yyyy = (typeof Utilities !== "undefined" && Utilities.formatDate) ? Utilities.formatDate(now, tz, "yyyy") : String(now.getFullYear());

  const emptyRow15 = '<tr><td colspan="15" class="empty-row">Không có dữ liệu trong mục này.</td></tr>';

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">\n' +
    '<html xmlns="http://www.w3.org/1999/xhtml" lang="vi">\n' +
    '<head>\n' +
    '  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />\n' +
    '  <title>Bảng kê Khối lượng Giảng dạy - ' + pdfEscHtml_(hoTen) + '</title>\n' +
    '  <style type="text/css">\n' +
    '    @page {\n' +
    '      size: A4 portrait;\n' +
    '      margin: 22mm 6mm 13mm 6mm;\n' +
    '      @top-center { content: element(running-header); width: 100%; }\n' +
    '      @bottom-left { content: element(running-footer); }\n' +
    '      @bottom-right {\n' +
    '        content: "Trang " counter(page) " / " counter(pages);\n' +
    '        font-family: "DejaVu Sans", Arial, sans-serif;\n' +
    '        font-size: 7.5pt;\n' +
    '        color: #475569;\n' +
    '      }\n' +
    '    }\n' +
    '    body {\n' +
    '      font-family: "DejaVu Sans", Arial, sans-serif;\n' +
    '      font-size: 7.2pt;\n' +
    '      line-height: 1.28;\n' +
    '      color: #0f172a;\n' +
    '      margin: 0;\n' +
    '      padding: 0;\n' +
    '    }\n' +
    '    .running-header {\n' +
    '      position: running(running-header);\n' +
    '      width: 100%;\n' +
    '      border-bottom: 1.2pt solid #1e3a8a;\n' +
    '      padding-bottom: 3pt;\n' +
    '      margin-bottom: 2pt;\n' +
    '    }\n' +
    '    .rh-table { width: 100%; border-collapse: collapse; }\n' +
    '    .rh-table td { border: none; padding: 1pt 0; font-size: 7pt; color: #1e293b; }\n' +
    '    .rh-title { font-weight: bold; color: #1e3a8a; font-size: 7.4pt; }\n' +
    '    .rh-right { text-align: right; color: #475569; }\n' +
    '    .running-footer {\n' +
    '      position: running(running-footer);\n' +
    '      font-size: 7pt;\n' +
    '      color: #64748b;\n' +
    '    }\n' +
    '    .doc-banner { width: 100%; border-collapse: collapse; margin-bottom: 6pt; }\n' +
    '    .doc-banner td { border: none; vertical-align: top; padding: 0; }\n' +
    '    .banner-left { width: 48%; text-align: center; font-size: 7.6pt; }\n' +
    '    .banner-right { width: 52%; text-align: center; font-size: 7.6pt; }\n' +
    '    .org-main { font-weight: bold; font-size: 8pt; text-transform: uppercase; }\n' +
    '    .org-sub { font-weight: bold; font-size: 7.4pt; text-transform: uppercase; }\n' +
    '    .motto { font-weight: bold; font-size: 7.6pt; }\n' +
    '    .form-code { font-style: italic; font-size: 7pt; color: #475569; margin-top: 2pt; }\n' +
    '    .doc-title-box { text-align: center; margin: 5pt 0 6pt 0; }\n' +
    '    .doc-title { font-size: 11pt; font-weight: bold; color: #0f172a; letter-spacing: 0.2pt; }\n' +
    '    .doc-subtitle { font-size: 8pt; font-style: italic; color: #334155; margin-top: 2pt; }\n' +
    '    .info-box {\n' +
    '      width: 100%; border-collapse: collapse; margin-bottom: 7pt;\n' +
    '      background-color: #f8fafc; border: 0.7pt solid #cbd5e1;\n' +
    '    }\n' +
    '    .info-box td { border: none; padding: 3pt 6pt; font-size: 7.6pt; }\n' +
    '    .kl-table {\n' +
    '      width: 100%;\n' +
    '      border-collapse: collapse;\n' +
    '      table-layout: fixed;\n' +
    '      -fs-table-paginate: paginate;\n' +
    '      border-spacing: 0;\n' +
    '      margin-bottom: 7pt;\n' +
    '    }\n' +
    '    .kl-table thead { display: table-header-group; }\n' +
    '    .kl-table tr { page-break-inside: avoid; }\n' +
    '    .kl-table th, .kl-table td {\n' +
    '      border: 0.5pt solid #64748b;\n' +
    '      padding: 2.2pt 2pt;\n' +
    '      font-size: 6.5pt;\n' +
    '      word-wrap: break-word;\n' +
    '      overflow-wrap: break-word;\n' +
    '      vertical-align: middle;\n' +
    '    }\n' +
    '    .kl-table tr.zone-title-row th {\n' +
    '      background-color: #1e3a8a;\n' +
    '      color: #ffffff;\n' +
    '      text-align: left;\n' +
    '      font-size: 7.4pt;\n' +
    '      font-weight: bold;\n' +
    '      padding: 3.5pt 5pt;\n' +
    '    }\n' +
    '    .kl-table tr.col-header-row th {\n' +
    '      background-color: #e2e8f0;\n' +
    '      color: #0f172a;\n' +
    '      text-align: center;\n' +
    '      font-weight: bold;\n' +
    '      font-size: 6.3pt;\n' +
    '    }\n' +
    '    .kl-table tr.subtotal-row td {\n' +
    '      background-color: #f1f5f9;\n' +
    '      font-weight: bold;\n' +
    '      color: #0f172a;\n' +
    '    }\n' +
    '    .ctr { text-align: center; }\n' +
    '    .txt { text-align: left; }\n' +
    '    .num { text-align: right; }\n' +
    '    .empty-row { text-align: center; font-style: italic; color: #64748b; padding: 4pt !important; }\n' +
    '    .summary-sign-block { page-break-inside: avoid; margin-top: 4pt; }\n' +
    '    .summary-table { width: 100%; border-collapse: collapse; margin-bottom: 8pt; }\n' +
    '    .summary-table th, .summary-table td {\n' +
    '      border: 0.6pt solid #475569; padding: 3.2pt 6pt; font-size: 7.6pt;\n' +
    '    }\n' +
    '    .summary-table th { background-color: #1e3a8a; color: #ffffff; text-align: left; }\n' +
    '    .sum-sub td { padding-left: 16pt; color: #334155; }\n' +
    '    .sum-grand td {\n' +
    '      background-color: #fef9c3; font-weight: bold; font-size: 8.4pt; color: #713f12;\n' +
    '    }\n' +
    '    .date-line { text-align: right; font-style: italic; font-size: 7.8pt; margin: 4pt 8pt 6pt 0; }\n' +
    '    .sign-table { width: 100%; border-collapse: collapse; }\n' +
    '    .sign-table td { border: none; width: 33.33%; text-align: center; vertical-align: top; padding: 2pt 4pt; }\n' +
    '    .sign-role { font-weight: bold; font-size: 7.8pt; text-transform: uppercase; }\n' +
    '    .sign-note { font-style: italic; font-size: 7pt; color: #475569; margin-top: 2pt; }\n' +
    '    .sign-space { height: 42pt; }\n' +
    '    .sign-name { font-weight: bold; font-size: 8pt; }\n' +
    '  </style>\n' +
    '</head>\n' +
    '<body>\n' +
    '  <div class="running-header">\n' +
    '    <table class="rh-table">\n' +
    '      <tr>\n' +
    '        <td class="rh-title">ĐẠI HỌC DUY TÂN — ' + pdfEscHtml_(khoa) + (boMon ? (' • BM: ' + pdfEscHtml_(boMon)) : '') + '</td>\n' +
    '        <td class="rh-right">Mẫu KL 01b • Năm học: ' + pdfEscHtml_(namHoc) + '</td>\n' +
    '      </tr>\n' +
    '      <tr>\n' +
    '        <td>Giảng viên: <strong>' + pdfEscHtml_(hoTen) + '</strong> (' + pdfEscHtml_(maGV) + ')</td>\n' +
    '        <td class="rh-right">Tổng giờ qui chuẩn: <strong>' + pdfFmt_(grandTotal) + ' giờ</strong></td>\n' +
    '      </tr>\n' +
    '    </table>\n' +
    '  </div>\n' +
    '  <div class="running-footer">Xuất từ Hệ thống Quản lý Kế hoạch Khối lượng DTU • Ngày xuất: ' + pdfEscHtml_(exportTimestamp) + '</div>\n' +
    '\n' +
    '  <table class="doc-banner">\n' +
    '    <tr>\n' +
    '      <td class="banner-left">\n' +
    '        <div class="org-main">TRƯỜNG ĐẠI HỌC DUY TÂN</div>\n' +
    '        <div class="org-sub">' + pdfEscHtml_(khoa) + '</div>\n' +
    (boMon ? ('        <div>Bộ môn: ' + pdfEscHtml_(boMon) + '</div>\n') : '') +
    '      </td>\n' +
    '      <td class="banner-right">\n' +
    '        <div class="org-main">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>\n' +
    '        <div class="motto">Độc lập - Tự do - Hạnh phúc</div>\n' +
    '        <div class="form-code">Mẫu KL 01b (Tối ưu A4 Dọc)</div>\n' +
    '      </td>\n' +
    '    </tr>\n' +
    '  </table>\n' +
    '\n' +
    '  <div class="doc-title-box">\n' +
    '    <div class="doc-title">BẢNG KÊ KẾ HOẠCH KHỐI LƯỢNG GIẢNG DẠY VÀ NCKH</div>\n' +
    '    <div class="doc-subtitle">Năm học: ' + pdfEscHtml_(namHoc) + '</div>\n' +
    '  </div>\n' +
    '\n' +
    '  <table class="info-box">\n' +
    '    <tr>\n' +
    '      <td style="width:55%;">Họ và tên Giảng viên: <strong>' + pdfEscHtml_(hoTen) + '</strong></td>\n' +
    '      <td style="width:45%;">Mã GV (MYDTU): <strong>' + pdfEscHtml_(maGV) + '</strong></td>\n' +
    '    </tr>\n' +
    '    <tr>\n' +
    '      <td>Khoa / Đơn vị: <strong>' + pdfEscHtml_(khoa) + '</strong></td>\n' +
    '      <td>Bộ môn: <strong>' + pdfEscHtml_(boMon || "—") + '</strong> • Chức vụ: <strong>' + pdfEscHtml_(chucVu) + '</strong></td>\n' +
    '    </tr>\n' +
    '  </table>\n' +
    '\n' +
    '  <table class="kl-table">\n' +
    colgroup15 +
    '    <thead>\n' +
    '      <tr class="zone-title-row"><th colspan="15">1. Khối lượng giảng dạy lý thuyết, thực hành…</th></tr>\n' +
    '      <tr class="col-header-row">\n' +
    '        <th>STT</th><th>Mã</th><th>Số hiệu</th><th>Mã ghép</th><th>Tên học phần giảng dạy</th>\n' +
    '        <th>Khối lớp</th><th>Loại</th><th>HK</th><th>SL SV</th><th>HS lớp</th>\n' +
    '        <th>HS môn</th><th>Giờ GD</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th>\n' +
    '      </tr>\n' +
    '    </thead>\n' +
    '    <tbody>\n' +
    (v1Rows || emptyRow15) +
    '      <tr class="subtotal-row">\n' +
    '        <td colspan="11" class="txt">TỔNG CỘNG MỤC 1 (' + v1.length + ' lớp)</td>\n' +
    '        <td class="num">' + pdfFmtCompact_(totals.v1.gio) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v1.hk1) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v1.hk2) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v1.hkHe) + '</td>\n' +
    '      </tr>\n' +
    '    </tbody>\n' +
    '  </table>\n' +
    '\n' +
    '  <table class="kl-table">\n' +
    colgroup15 +
    '    <thead>\n' +
    '      <tr class="zone-title-row"><th colspan="15">2. Khối lượng hướng dẫn đồ án; thực tập; đi thực tế…</th></tr>\n' +
    '      <tr class="col-header-row">\n' +
    '        <th>STT</th><th>Mã</th><th>Số hiệu</th><th>Mã ghép</th><th>Tên học phần hướng dẫn</th>\n' +
    '        <th>Khối lớp</th><th>Loại</th><th>HK</th><th>Số TC</th><th>ĐVT</th>\n' +
    '        <th>Số lượng</th><th>Hệ số</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th>\n' +
    '      </tr>\n' +
    '    </thead>\n' +
    '    <tbody>\n' +
    (v2Rows || emptyRow15) +
    '      <tr class="subtotal-row">\n' +
    '        <td colspan="12" class="txt">TỔNG CỘNG MỤC 2 (' + v2.length + ' lớp)</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v2.hk1) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v2.hk2) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v2.hkHe) + '</td>\n' +
    '      </tr>\n' +
    '    </tbody>\n' +
    '  </table>\n' +
    '\n' +
    '  <table class="kl-table">\n' +
    colgroup15 +
    '    <thead>\n' +
    '      <tr class="zone-title-row"><th colspan="15">3. Khối lượng chấm bài cuối kỳ</th></tr>\n' +
    '      <tr class="col-header-row">\n' +
    '        <th>STT</th><th>Mã</th><th>Số hiệu</th><th>Mã ghép</th><th>Tên học phần chấm bài</th>\n' +
    '        <th>Khối lớp</th><th>Loại</th><th>HK</th><th>Lần thi</th><th>ĐVT</th>\n' +
    '        <th>Số lượng</th><th>Hệ số</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th>\n' +
    '      </tr>\n' +
    '    </thead>\n' +
    '    <tbody>\n' +
    (v3Rows || emptyRow15) +
    '      <tr class="subtotal-row">\n' +
    '        <td colspan="12" class="txt">TỔNG CỘNG MỤC 3 (' + v3.length + ' mục)</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v3.hk1) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v3.hk2) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v3.hkHe) + '</td>\n' +
    '      </tr>\n' +
    '    </tbody>\n' +
    '  </table>\n' +
    '\n' +
    '  <table class="kl-table">\n' +
    colgroup15 +
    '    <thead>\n' +
    '      <tr class="zone-title-row"><th colspan="15">4. Khối lượng ra đề thi</th></tr>\n' +
    '      <tr class="col-header-row">\n' +
    '        <th>STT</th><th>Mã</th><th>Số hiệu</th><th>Mã ghép</th><th>Tên học phần đề thi</th>\n' +
    '        <th>Khối lớp</th><th>Loại</th><th>HK</th><th>Lần thi</th><th>ĐVT</th>\n' +
    '        <th>Số đề</th><th>Hệ số</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th>\n' +
    '      </tr>\n' +
    '    </thead>\n' +
    '    <tbody>\n' +
    (v4Rows || emptyRow15) +
    '      <tr class="subtotal-row">\n' +
    '        <td colspan="12" class="txt">TỔNG CỘNG MỤC 4 (' + v4.length + ' mục)</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v4.hk1) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v4.hk2) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v4.hkHe) + '</td>\n' +
    '      </tr>\n' +
    '    </tbody>\n' +
    '  </table>\n' +
    '\n' +
    '  <table class="kl-table">\n' +
    '    <colgroup><col style="width:70%;" /><col style="width:10%;" /><col style="width:10%;" /><col style="width:10%;" /></colgroup>\n' +
    '    <thead>\n' +
    '      <tr class="zone-title-row"><th colspan="4">5–7. Coi thi, Sinh hoạt khoa/tổ bộ môn &amp; Cố vấn học tập</th></tr>\n' +
    '      <tr class="col-header-row"><th>Nội dung công tác</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th></tr>\n' +
    '    </thead>\n' +
    '    <tbody>\n' +
    (v5Rows || '<tr><td colspan="4" class="empty-row">Không có dữ liệu.</td></tr>') +
    '      <tr class="subtotal-row">\n' +
    '        <td class="txt">TỔNG CỘNG MỤC 5–7</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v5.hk1) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v5.hk2) + '</td>\n' +
    '        <td class="num">' + pdfFmt_(totals.v5.hkHe) + '</td>\n' +
    '      </tr>\n' +
    '    </tbody>\n' +
    '  </table>\n' +
    '\n' +
    '  <table class="kl-table">\n' +
    '    <colgroup><col style="width:6%;" /><col style="width:79%;" /><col style="width:15%;" /></colgroup>\n' +
    '    <thead>\n' +
    '      <tr class="zone-title-row"><th colspan="3">8. Hoạt động khoa học (NCKH)</th></tr>\n' +
    '      <tr class="col-header-row"><th>STT</th><th>Nội dung hoạt động khoa học</th><th>Giờ qui chuẩn</th></tr>\n' +
    '    </thead>\n' +
    '    <tbody>\n' +
    (v6Rows || '<tr><td colspan="3" class="empty-row">Không có dữ liệu.</td></tr>') +
    '      <tr class="subtotal-row">\n' +
    '        <td colspan="2" class="txt">TỔNG CỘNG MỤC 8 (NCKH)</td>\n' +
    '        <td class="num">' + pdfFmt_(nckhTotal) + '</td>\n' +
    '      </tr>\n' +
    '    </tbody>\n' +
    '  </table>\n' +
    '\n' +
    '  <div class="summary-sign-block">\n' +
    '    <table class="summary-table">\n' +
    '      <tr><th colspan="2">TỔNG HỢP KHỐI LƯỢNG QUI CHUẨN</th></tr>\n' +
    '      <tr><td style="font-weight:bold;">I. KHỐI LƯỢNG GIẢNG DẠY ĐẠI HỌC, CAO ĐẲNG</td><td class="num" style="width:22%; font-weight:bold;">' + pdfFmt_(teachingTotal) + ' giờ</td></tr>\n' +
    '      <tr class="sum-sub"><td>1. Khối lượng Học kỳ I</td><td class="num">' + pdfFmt_(totalHk1) + ' giờ</td></tr>\n' +
    '      <tr class="sum-sub"><td>2. Khối lượng Học kỳ II</td><td class="num">' + pdfFmt_(totalHk2) + ' giờ</td></tr>\n' +
    '      <tr class="sum-sub"><td>3. Khối lượng Học kỳ Hè</td><td class="num">' + pdfFmt_(totalHkHe) + ' giờ</td></tr>\n' +
    '      <tr><td style="font-weight:bold;">II. NGHIÊN CỨU KHOA HỌC (NCKH)</td><td class="num" style="font-weight:bold;">' + pdfFmt_(nckhTotal) + ' giờ</td></tr>\n' +
    '      <tr class="sum-grand"><td>TỔNG GIỜ QUI CHUẨN (I + II)</td><td class="num">' + pdfFmt_(grandTotal) + ' giờ</td></tr>\n' +
    '    </table>\n' +
    '\n' +
    '    <div class="date-line">Đà Nẵng, ngày ' + pdfEscHtml_(dd) + ' tháng ' + pdfEscHtml_(mm) + ' năm ' + pdfEscHtml_(yyyy) + '</div>\n' +
    '    <table class="sign-table">\n' +
    '      <tr>\n' +
    '        <td>\n' +
    '          <div class="sign-role">Người lập biểu</div>\n' +
    '          <div class="sign-note">(Ký và ghi rõ họ tên)</div>\n' +
    '          <div class="sign-space">&#160;</div>\n' +
    '          <div class="sign-name">' + pdfEscHtml_(hoTen) + '</div>\n' +
    '        </td>\n' +
    '        <td>\n' +
    '          <div class="sign-role">Trưởng Bộ môn</div>\n' +
    '          <div class="sign-note">(Ký và ghi rõ họ tên)</div>\n' +
    '          <div class="sign-space">&#160;</div>\n' +
    '          <div class="sign-name">&#160;</div>\n' +
    '        </td>\n' +
    '        <td>\n' +
    '          <div class="sign-role">Trưởng Khoa</div>\n' +
    '          <div class="sign-note">(Ký và ghi rõ họ tên)</div>\n' +
    '          <div class="sign-space">&#160;</div>\n' +
    '          <div class="sign-name">&#160;</div>\n' +
    '        </td>\n' +
    '      </tr>\n' +
    '    </table>\n' +
    '  </div>\n' +
    '</body>\n' +
    '</html>'
  );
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
  const sheetGid = fileId ? resolvePersonalSheetGid_(fileId, maGV) : "";
  const googleSheetPdfUrl = buildGoogleSheetPdfExportUrl_(fileId, sheetGid);
  const sheetUrl = (canOpenSheet && fileId)
    ? ("https://docs.google.com/spreadsheets/d/" + fileId + "/edit" + (sheetGid ? ("#gid=" + sheetGid) : ""))
    : "";

  let zones = (payload && payload.zones && typeof payload.zones === "object") ? payload.zones : null;
  let hoTen = String((payload && payload.hoTen) || acc.hoTen || maGV).trim();

  if (!zones) {
    const detailsRes = handleGetTeacherDetails(user, { maGV: maGV });
    if (!detailsRes || !detailsRes.success) {
      return {
        success: Boolean(googleSheetPdfUrl),
        fallbackOnly: true,
        googleSheetPdfUrl: googleSheetPdfUrl,
        sheetUrl: sheetUrl,
        canOpenSheet: canOpenSheet,
        message: (detailsRes && detailsRes.message) || "Không tải được chi tiết bảng kê, vui lòng dùng PDF từ Google Sheet."
      };
    }
    zones = detailsRes.zones || {};
    if (detailsRes.hoTen) hoTen = detailsRes.hoTen;
  }

  const incomingInfo = (payload && payload.teacherInfo) || {};
  const teacherInfo = {
    maGV: maGV,
    hoTen: hoTen,
    khoa: incomingInfo.khoa || acc.khoa || "",
    boMon: incomingInfo.boMon || acc.boMon || "",
    chucVu: incomingInfo.chucVu || acc.chucVu || acc.role || "Giảng viên",
    namHoc: incomingInfo.namHoc || (payload && payload.namHoc) || ""
  };

  const safeName = hoTen
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "") || maGV;
  const filename = "BangKe_KL01b_" + safeName + "_" + maGV + ".pdf";

  const html = buildSmartPersonalPdfHtml_({
    maGV: maGV,
    hoTen: hoTen,
    teacherInfo: teacherInfo,
    namHoc: teacherInfo.namHoc,
    zones: zones
  });

  try {
    const htmlBlob = Utilities.newBlob(html, MimeType.HTML, "report.html");
    const pdfBlob = htmlBlob.getAs(MimeType.PDF).setName(filename);
    const pdfBase64 = Utilities.base64Encode(pdfBlob.getBytes());
    return {
      success: true,
      fallbackOnly: false,
      filename: filename,
      pdfBase64: pdfBase64,
      googleSheetPdfUrl: googleSheetPdfUrl,
      sheetUrl: sheetUrl,
      canOpenSheet: canOpenSheet
    };
  } catch (err) {
    Logger.log("⚠️ Lỗi kết xuất PDF Smart HTML cho " + maGV + ": " + err.message);
    return {
      success: Boolean(googleSheetPdfUrl),
      fallbackOnly: true,
      filename: filename,
      pdfBase64: "",
      googleSheetPdfUrl: googleSheetPdfUrl,
      sheetUrl: sheetUrl,
      canOpenSheet: canOpenSheet,
      message: "Chuyển sang xuất PDF từ Google Sheet: " + (err && err.message ? err.message : String(err))
    };
  }
}