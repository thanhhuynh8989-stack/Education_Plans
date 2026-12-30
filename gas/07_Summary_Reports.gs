// ============================================================================
// 07_Summary_Reports.gs - THỐNG KÊ TỔNG HỢP THEO MẪU CHUẨN (KL 04, KL 02, KL 03)
// Gộp đầy đủ 3 sheet tổng hợp + bảng kê cá nhân (KL 01a/01b) vào 1 file Google Sheet
// Lưu trên Google Drive (thư mục KLĐT_THONG_KE), hỗ trợ tải Excel (.xlsx) & PDF
// ============================================================================

function summaryQuoteSheetName_(name) {
  const safe = String(name || "").replace(/'/g, "''");
  return "'" + safe + "'";
}

function summaryStripDiacriticsTag_(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toUpperCase();
}

function summaryFormatTimestamp_() {
  try {
    return Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyyMMdd_HHmm");
  } catch (e) {
    const d = new Date();
    const pad = n => String(n).padStart(2, "0");
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "_" + pad(d.getHours()) + pad(d.getMinutes());
  }
}

function summaryColIndexToLetter_(colNum) {
  let n = Number(colNum) || 1;
  let s = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function summaryParseNum_(val) {
  if (typeof parseSheetTotalNumber_ === "function") {
    return parseSheetTotalNumber_(val, 0);
  }
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  const s = String(val === undefined || val === null ? "" : val).trim();
  if (!s) return 0;
  const n = parseFloat(s.replace(/,/g, "."));
  return isNaN(n) ? 0 : n;
}

function summaryCalcSeniority_(rawNamBatDau) {
  const s = String(rawNamBatDau === undefined || rawNamBatDau === null ? "" : rawNamBatDau).trim();
  if (!s) return "";
  const num = Number(s.replace(/[^\d.]/g, ""));
  if (!isFinite(num) || num <= 0) return "";
  const curYear = new Date().getFullYear();
  if (num >= 1950 && num <= curYear) {
    return Math.max(0, curYear - Math.floor(num));
  }
  if (num > 0 && num < 80) {
    return Math.floor(num);
  }
  return "";
}

function summaryCompareTeachersVi_(a, b) {
  const kA = String(a.khoa || "").trim();
  const kB = String(b.khoa || "").trim();
  const cKhoa = kA.localeCompare(kB, "vi");
  if (cKhoa !== 0) return cKhoa;

  const bmA = String(a.boMon || "").trim();
  const bmB = String(b.boMon || "").trim();
  const cBm = bmA.localeCompare(bmB, "vi");
  if (cBm !== 0) return cBm;

  const nA = String(a.hoTen || "").trim();
  const nB = String(b.hoTen || "").trim();
  const cName = nA.localeCompare(nB, "vi");
  if (cName !== 0) return cName;

  return String(a.maGV || "").localeCompare(String(b.maGV || ""), "vi");
}

/**
 * Xác thực quyền quản lý, phạm vi RBAC và điều kiện KHÓA HẾT cho danh sách GV được chọn.
 */
function resolveSummarySelection_(user, requestedMaGvList) {
  assertCanManageCourse(user);

  const reqList = Array.isArray(requestedMaGvList)
    ? requestedMaGvList.map(m => String(m || "").trim().toUpperCase()).filter(Boolean)
    : [];
  if (reqList.length === 0) {
    return { ok: false, message: "Vui lòng tick chọn ít nhất 1 giảng viên trong danh sách để chạy thống kê." };
  }

  const allAccounts = loadAccountsFromSetDtu();
  const masterSs = getMasterSpreadsheet();
  const cfgSheet = masterSs.getSheetByName(APP_CFG.SHEET_CONFIG);
  const cfgSnap = readMasterConfigSnapshot_(cfgSheet);
  const cfgMap = getTeacherConfigMap(allAccounts, cfgSnap);

  const allowedAccounts = filterAccountsByUserScope_(user, allAccounts);
  const allowedByMa = {};
  allowedAccounts.forEach(a => {
    allowedByMa[String(a.maGV || "").trim().toUpperCase()] = a;
  });

  const seen = {};
  const selected = [];
  const outOfScope = [];
  for (let i = 0; i < reqList.length; i++) {
    const code = reqList[i];
    if (seen[code]) continue;
    seen[code] = true;
    const acc = allowedByMa[code];
    if (!acc) {
      outOfScope.push(code);
      continue;
    }
    const extra = cfgMap[code] || {};
    const isEffectivelyLocked = Boolean(cfgSnap.isMasterLocked || extra.isLocked || acc.isLockedDsGv);
    selected.push({
      maGV: acc.maGV,
      maGVUpper: code,
      hoTen: acc.hoTen,
      khoa: acc.khoa,
      boMon: acc.boMon,
      xepLoai: acc.xepLoai || "",
      namBatDau: acc.namBatDau || "",
      fileId: extra.fileId || acc.fileId || "",
      fileUrl: extra.fileUrl || acc.fileUrl || "",
      dsGvRowIndex: extra.dsGvRowIndex || acc.rowIndex || null,
      configRowIndex: extra.configRowIndex || null,
      isLocked: isEffectivelyLocked
    });
  }

  if (outOfScope.length > 0) {
    return {
      ok: false,
      code: "OUT_OF_SCOPE",
      message: "Bạn không có quyền thống kê các mã GV ngoài phạm vi quản lý: " + outOfScope.slice(0, 8).join(", ")
    };
  }

  if (selected.length === 0) {
    return { ok: false, message: "Không có giảng viên hợp lệ nào trong danh sách đã chọn." };
  }

  // BẮT BUỘC KHÓA HẾT MỚI CHO CHẠY THỐNG KÊ TỔNG HỢP
  const unlockedTeachers = selected
    .filter(t => !t.isLocked)
    .map(t => ({ maGV: t.maGV, hoTen: t.hoTen, khoa: t.khoa, boMon: t.boMon }));

  if (unlockedTeachers.length > 0) {
    const previewNames = unlockedTeachers.slice(0, 5).map(t => t.hoTen + " (" + t.maGV + ")").join(", ");
    const moreText = unlockedTeachers.length > 5 ? (" và " + (unlockedTeachers.length - 5) + " GV khác") : "";
    return {
      ok: false,
      code: "UNLOCKED_TEACHERS",
      unlockedCount: unlockedTeachers.length,
      unlockedTeachers: unlockedTeachers,
      message: "Còn " + unlockedTeachers.length + " giảng viên được chọn CHƯA KHÓA (" + previewNames + moreText + "). Vui lòng khóa toàn bộ danh sách đã chọn trước khi xuất thống kê tổng hợp!"
    };
  }

  selected.sort(summaryCompareTeachersVi_);
  return {
    ok: true,
    masterSs: masterSs,
    cfgSheet: cfgSheet,
    isMasterLocked: Boolean(cfgSnap.isMasterLocked),
    selected: selected
  };
}

/**
 * Xác định nhãn phạm vi hiển thị (Bộ môn / Khoa / Toàn trường) và hậu tố tên file.
 */
function buildSummaryScopeMeta_(user, selectedTeachers, scopeHint) {
  const khoaSet = {};
  const bmSet = {};
  selectedTeachers.forEach(t => {
    const k = String(t.khoa || "").trim();
    const b = String(t.boMon || "").trim();
    if (k) khoaSet[k] = true;
    if (b) bmSet[b] = true;
  });
  const khoas = Object.keys(khoaSet);
  const bms = Object.keys(bmSet);

  let scopeDisplay = "TOÀN TRƯỜNG";
  let fileTag = "TOAN_TRUONG";
  let isScopedSubUnit = false;

  if (bms.length === 1 && khoas.length === 1) {
    scopeDisplay = khoas[0] + " — Bộ môn: " + bms[0];
    fileTag = "BM_" + summaryStripDiacriticsTag_(bms[0]).slice(0, 28);
    isScopedSubUnit = true;
  } else if (bms.length === 1) {
    scopeDisplay = "Bộ môn: " + bms[0];
    fileTag = "BM_" + summaryStripDiacriticsTag_(bms[0]).slice(0, 28);
    isScopedSubUnit = true;
  } else if (khoas.length === 1) {
    scopeDisplay = khoas[0];
    fileTag = summaryStripDiacriticsTag_(khoas[0]).slice(0, 32);
    isScopedSubUnit = true;
  } else if (scopeHint && String(scopeHint).trim()) {
    scopeDisplay = String(scopeHint).trim();
    fileTag = summaryStripDiacriticsTag_(scopeDisplay).slice(0, 32) || "TONG_HOP";
    isScopedSubUnit = scopeDisplay.toUpperCase() !== "TOÀN TRƯỜNG";
  }

  return {
    scopeDisplay: scopeDisplay,
    fileTag: fileTag || "TONG_HOP",
    isScopedSubUnit: isScopedSubUnit
  };
}

/**
 * Cố gắng chuyển file Google Sheet tổng hợp mới vào thư mục KLĐT_THONG_KE trên Drive.
 * Nếu chưa cấp quyền DriveApp, giữ nguyên file ở Drive của chủ sở hữu và báo trạng thái không chặn luồng.
 */
function tryMoveSummaryFileToFolder_(fileId) {
  const result = { moved: false, folderName: "KLĐT_THONG_KE", needsDriveAuth: false, warning: "" };
  try {
    if (typeof DriveApp === "undefined") return result;
    const file = DriveApp.getFileById(fileId);
    let targetFolder = null;
    if (APP_CFG.SUMMARY_OUTPUT_FOLDER_ID) {
      try {
        targetFolder = DriveApp.getFolderById(APP_CFG.SUMMARY_OUTPUT_FOLDER_ID);
      } catch (e1) {
        Logger.log("⚠️ Không truy cập được SUMMARY_OUTPUT_FOLDER_ID: " + e1.message);
      }
    }
    if (!targetFolder && APP_CFG.MASTER_SPREADSHEET_ID) {
      try {
        const masterFile = DriveApp.getFileById(APP_CFG.MASTER_SPREADSHEET_ID);
        const parents = masterFile.getParents();
        if (parents.hasNext()) {
          const parentDir = parents.next();
          const subIter = parentDir.getFoldersByName("KLĐT_THONG_KE");
          targetFolder = subIter.hasNext() ? subIter.next() : parentDir.createFolder("KLĐT_THONG_KE");
        }
      } catch (e2) {
        Logger.log("⚠️ Không tìm thấy thư mục cha của MASTER: " + e2.message);
      }
    }
    if (targetFolder) {
      file.moveTo(targetFolder);
      result.moved = true;
      result.folderName = targetFolder.getName();
    }
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (shareErr) {
      Logger.log("ℹ️ Bỏ qua chia sẻ link tự động: " + shareErr.message);
    }
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    result.needsDriveAuth = /DriveApp|drive|permission|quyền/i.test(msg);
    result.warning = msg;
    Logger.log("⚠️ Không chuyển được file tổng hợp vào thư mục Drive: " + msg);
  }
  return result;
}

/**
 * Cập nhật dòng đơn vị/phạm vi trên tiêu đề 3 mẫu KL 04 / KL 02 / KL 03
 * (giữ nguyên toàn bộ 4 khung chữ ký mẫu gốc của trường trong MASTER).
 */
function applySummaryScopeHeader_(kldtSheet, klgdSheet, klhdSheet, scopeMeta) {
  if (!scopeMeta || !scopeMeta.isScopedSubUnit) return;
  try {
    if (kldtSheet) {
      kldtSheet.getRange("C3").setValue("ĐƠN VỊ:");
      kldtSheet.getRange("D3").setValue(scopeMeta.scopeDisplay);
      kldtSheet.getRange("C3:D3").setFontWeight("bold");
    }
  } catch (e1) {
    Logger.log("⚠️ Không ghi được tiêu đề phạm vi trên KLĐT: " + e1.message);
  }
  try {
    if (klgdSheet) {
      klgdSheet.getRange("B3").setValue("ĐƠN VỊ: " + scopeMeta.scopeDisplay);
      klgdSheet.getRange("B3").setFontWeight("bold");
    }
  } catch (e2) {
    Logger.log("⚠️ Không ghi được tiêu đề phạm vi trên KLGD: " + e2.message);
  }
  try {
    if (klhdSheet) {
      klhdSheet.getRange("B3").setValue("ĐƠN VỊ:");
      klhdSheet.getRange("C3").setValue(scopeMeta.scopeDisplay);
      klhdSheet.getRange("B3:C3").setFontWeight("bold");
    }
  } catch (e3) {
    Logger.log("⚠️ Không ghi được tiêu đề phạm vi trên KLHD: " + e3.message);
  }
}

function makeUniqueSummarySheetName_(ss, desiredName) {
  let base = String(desiredName || "GV").replace(/[\[\]\*\?\/\\:]/g, "_").trim();
  if (!base) base = "GV";
  if (base.length > 90) base = base.slice(0, 90);
  if (!ss.getSheetByName(base)) return base;
  for (let n = 2; n < 500; n++) {
    const candidate = base.slice(0, 85) + "_" + n;
    if (!ss.getSheetByName(candidate)) return candidate;
  }
  return base.slice(0, 80) + "_" + String(Date.now()).slice(-6);
}

/**
 * Tìm dòng chứa từ khóa bắt đầu/tổng trên bảng kê cá nhân (KL 01a / KL 01b).
 */
function findPersonalZoneTotalRows_(disp, bounds) {
  const normText = function (s) {
    const raw = String(s || "").trim();
    return (typeof toAsciiUpper_ === "function") ? toAsciiUpper_(raw) : raw.toUpperCase();
  };

  const findTotalAfter = function (startRow, maxEndRow, fallbackRow) {
    const fromR = Math.max(1, startRow);
    const toR = Math.min(disp.length, maxEndRow);
    for (let r = fromR; r <= toR; r++) {
      const a = normText(disp[r - 1] && disp[r - 1][0]);
      if (a.indexOf("TONG CONG") !== -1 || a === "TONG:" || a.indexOf("TONG:") === 0) {
        return r;
      }
    }
    return fallbackRow;
  };

  const findKeywordRow = function (keyword, fallbackRow) {
    const kw = normText(keyword);
    for (let r = 1; r <= disp.length; r++) {
      const a = normText(disp[r - 1] && disp[r - 1][0]);
      if (a.indexOf(kw) !== -1) return r;
    }
    return fallbackRow;
  };

  const b1 = (bounds && bounds.VUNG_1 && bounds.VUNG_1.start > 0) ? bounds.VUNG_1 : { start: 14, end: 93 };
  const b2 = (bounds && bounds.VUNG_2 && bounds.VUNG_2.start > 0) ? bounds.VUNG_2 : { start: 99, end: 178 };
  const b3 = (bounds && bounds.VUNG_3 && bounds.VUNG_3.start > 0) ? bounds.VUNG_3 : { start: 184, end: 223 };
  const b4 = (bounds && bounds.VUNG_4 && bounds.VUNG_4.start > 0) ? bounds.VUNG_4 : { start: 229, end: 248 };
  const b8 = (bounds && bounds.VUNG_8 && bounds.VUNG_8.start > 0) ? bounds.VUNG_8 : { start: 262, end: 265 };

  const rV1 = findTotalAfter(b1.start, b1.end + 6, 94);
  const rV2 = findTotalAfter(b2.start, b2.end + 6, 179);
  const rV3 = findTotalAfter(b3.start, b3.end + 6, 224);
  const rV4 = findTotalAfter(b4.start, b4.end + 6, 249);
  const rV5 = findKeywordRow("QUI CHUAN KHOI LUONG COI THI", (bounds && bounds.VUNG_5 && bounds.VUNG_5.start) ? bounds.VUNG_5.start : 252);
  const rV6 = findKeywordRow("QUI CHUAN KHOI LUONG SINH HOAT", (bounds && bounds.VUNG_6 && bounds.VUNG_6.start) ? bounds.VUNG_6.start : 255);
  const rV7 = findKeywordRow("QUI CHUAN KHOI LUONG CO VAN", (bounds && bounds.VUNG_7 && bounds.VUNG_7.start) ? bounds.VUNG_7.start : 258);
  const rV8 = findTotalAfter(b8.start, b8.end + 6, 266);

  return {
    v1Start: b1.start, v1End: Math.max(b1.start - 1, rV1 - 1), rV1: rV1,
    v2Start: b2.start, v2End: Math.max(b2.start - 1, rV2 - 1), rV2: rV2,
    rV3: rV3, rV4: rV4, rV5: rV5, rV6: rV6, rV7: rV7, rV8: rV8
  };
}

/**
 * Trích xuất chi tiết Vùng 1 (KLGD), Vùng 2 (KLHD), số lớp, số môn từ dữ liệu bảng kê cá nhân.
 */
function extractPersonalZoneDataForSummary_(vals, disp, rowInfo, acc) {
  const hoPart = String((disp[6] && disp[6][4]) || "").trim();  // E7
  const tenPart = String((disp[6] && disp[6][5]) || "").trim(); // F7
  const hoTenFull = ((hoPart + " " + tenPart).trim() || String(acc.hoTen || "").trim());
  const khoaSheet = String((disp[0] && disp[0][1]) || "").trim() || String(acc.khoa || "").trim();  // B1
  const boMonSheet = String((disp[1] && disp[1][2]) || "").trim() || String(acc.boMon || "").trim(); // C2
  const maGvSheet = String((disp[8] && disp[8][7]) || "").trim() || String(acc.maGV || "").trim();  // H9

  const klgdRows = [];
  const klhdRows = [];
  const distinctCourses = {};

  // Quét Vùng 1 -> Tổng hợp KLGD (Mẫu KL 02: 19 cột A..S)
  for (let r = rowInfo.v1Start; r <= rowInfo.v1End; r++) {
    const rv = vals[r - 1] || [];
    const rd = disp[r - 1] || [];
    if (isZoneDataRowEmptyForPdf_(rv, rd)) continue;

    const maChu = String(rd[1] || "").trim();
    const maSoVal = rv[2] !== "" && rv[2] !== null && rv[2] !== undefined ? rv[2] : String(rd[2] || "").trim();
    const maGhep = (String(rd[3] || "").trim() || (maChu + String(maSoVal || "").trim())).toUpperCase();
    if (maGhep) distinctCourses[maGhep] = true;

    const tenMon = String(rd[4] || "").trim();
    const khoiLop = String(rd[5] || "").trim();
    const loaiLop = String(rd[6] || "").trim();
    const hocKy = rv[7] !== "" && rv[7] !== null && rv[7] !== undefined ? rv[7] : String(rd[7] || "").trim();
    const soSv = rv[8] !== "" && rv[8] !== null && rv[8] !== undefined ? summaryParseNum_(rv[8]) : "";
    const hsLop = rv[9] !== "" && rv[9] !== null && rv[9] !== undefined ? summaryParseNum_(rv[9]) : "";
    const hsMon = rv[10] !== "" && rv[10] !== null && rv[10] !== undefined ? summaryParseNum_(rv[10]) : "";
    const gioGd = rv[11] !== "" && rv[11] !== null && rv[11] !== undefined ? summaryParseNum_(rv[11]) : "";
    const q1 = summaryParseNum_(rv[12]);
    const q2 = summaryParseNum_(rv[13]);
    const q3 = summaryParseNum_(rv[14]);

    klgdRows.push([
      0, // STT sẽ đánh lại tuần tự
      maGvSheet,
      hoTenFull,
      khoaSheet,
      boMonSheet,
      maChu,
      maSoVal,
      maGhep,
      tenMon,
      khoiLop,
      loaiLop,
      hocKy,
      soSv,
      hsLop,
      hsMon,
      gioGd,
      q1 > 0.0001 ? q1 : "",
      q2 > 0.0001 ? q2 : "",
      q3 > 0.0001 ? q3 : ""
    ]);
  }

  // Quét Vùng 2 -> Tổng hợp KLHD (Mẫu KL 03: 19 cột A..S)
  for (let r = rowInfo.v2Start; r <= rowInfo.v2End; r++) {
    const rv = vals[r - 1] || [];
    const rd = disp[r - 1] || [];
    if (isZoneDataRowEmptyForPdf_(rv, rd)) continue;

    const maChu = String(rd[1] || "").trim();
    const maSoVal = rv[2] !== "" && rv[2] !== null && rv[2] !== undefined ? rv[2] : String(rd[2] || "").trim();
    const maGhep = (String(rd[3] || "").trim() || (maChu + String(maSoVal || "").trim())).toUpperCase();
    if (maGhep) distinctCourses[maGhep] = true;

    const tenMon = String(rd[4] || "").trim();
    const khoiLop = String(rd[5] || "").trim();
    const loaiLop = String(rd[6] || "").trim();
    const hocKy = rv[7] !== "" && rv[7] !== null && rv[7] !== undefined ? rv[7] : String(rd[7] || "").trim();
    const soTc = rv[8] !== "" && rv[8] !== null && rv[8] !== undefined ? summaryParseNum_(rv[8]) : "";
    const dvt = String(rd[9] || "").trim();
    const soLuong = rv[10] !== "" && rv[10] !== null && rv[10] !== undefined ? summaryParseNum_(rv[10]) : "";
    const heSo = rv[11] !== "" && rv[11] !== null && rv[11] !== undefined ? summaryParseNum_(rv[11]) : "";
    const q1 = summaryParseNum_(rv[12]);
    const q2 = summaryParseNum_(rv[13]);
    const q3 = summaryParseNum_(rv[14]);

    klhdRows.push([
      0, // STT sẽ đánh lại tuần tự
      maGvSheet,
      hoTenFull,
      khoaSheet,
      boMonSheet,
      maChu,
      maSoVal,
      maGhep,
      tenMon,
      khoiLop,
      loaiLop,
      hocKy,
      soTc,
      dvt,
      soLuong,
      heSo,
      q1 > 0.0001 ? q1 : "",
      q2 > 0.0001 ? q2 : "",
      q3 > 0.0001 ? q3 : ""
    ]);
  }

  return {
    hoTenFull: hoTenFull,
    khoaSheet: khoaSheet,
    boMonSheet: boMonSheet,
    maGvSheet: maGvSheet,
    soLop: klgdRows.length + klhdRows.length,
    soMon: Object.keys(distinctCourses).length,
    klgdRows: klgdRows,
    klhdRows: klhdRows
  };
}

/**
 * Xây dựng 1 dòng 42 cột (A..AP) trên sheet Tổng hợp KLĐT (Mẫu KL 04)
 * có công thức liên kết trực tiếp tới sheet bảng kê cá nhân đính kèm trong cùng workbook.
 */
function buildKldtSummaryRow_(targetRow, stt, copiedSheetName, rowInfo, teacherInfo, metrics) {
  const ref = summaryQuoteSheetName_(copiedSheetName);
  const r = targetRow;
  const thamNien = summaryCalcSeniority_(teacherInfo.namBatDau);
  const xepLoai = teacherInfo.xepLoai || "";

  if (!copiedSheetName) {
    // Trường hợp GV chưa có file cá nhân: ghi thông tin định danh và giá trị 0
    const nameParts = String(teacherInfo.hoTen || "").trim().split(/\s+/);
    const ten = nameParts.length > 1 ? nameParts.pop() : (nameParts[0] || "");
    const ho = nameParts.join(" ");
    return [
      stt,
      teacherInfo.maGV,
      ho,
      ten,
      xepLoai,
      thamNien,
      teacherInfo.khoa || "",
      teacherInfo.boMon || "",
      0,
      0,
      0, 0, 0, 0, 0, 0, 0,
      '=IF(ISBLANK(A' + r + '), "", SUM(K' + r + ':Q' + r + '))',
      0, 0, 0, 0, 0, 0, 0,
      '=IF(ISBLANK(A' + r + '), "", SUM(S' + r + ':Y' + r + '))',
      0, 0, 0, 0, 0,
      '=IF(ISBLANK(A' + r + '), "", SUM(AA' + r + ':AE' + r + '))',
      '=IF(ISBLANK(A' + r + '), "", AH' + r + ')',
      '=IF(ISBLANK($A' + r + '), "", SUM(K' + r + ',S' + r + ',AA' + r + '))',
      '=IF(ISBLANK($A' + r + '), "", SUM(L' + r + ',T' + r + ',AB' + r + '))',
      '=IF(ISBLANK($A' + r + '), "", SUM(M' + r + ',U' + r + ',AC' + r + '))',
      '=IF(ISBLANK($A' + r + '), "", SUM(N' + r + ',V' + r + ',AD' + r + '))',
      '=IF(ISBLANK($A' + r + '), "", SUM(O' + r + ',W' + r + ',AE' + r + '))',
      '=IF(ISBLANK($A' + r + '), "", SUM(P' + r + ',X' + r + '))',
      '=IF(ISBLANK($A' + r + '), "", SUM(Q' + r + ',Y' + r + '))',
      0,
      '=IF(ISBLANK($A' + r + '), "", SUM(AH' + r + ':AO' + r + '))'
    ];
  }

  return [
    stt,
    "=" + ref + "!H9",
    "=" + ref + "!E7",
    "=" + ref + "!F7",
    xepLoai,
    thamNien,
    "=" + ref + "!B1",
    "=" + ref + "!C2",
    metrics.soLop,
    metrics.soMon,
    // HỌC KỲ I (K..R)
    "=" + ref + "!M" + rowInfo.rV1,
    "=" + ref + "!M" + rowInfo.rV2,
    "=" + ref + "!M" + rowInfo.rV3,
    "=" + ref + "!M" + rowInfo.rV4,
    "=" + ref + "!M" + rowInfo.rV5,
    "=" + ref + "!M" + rowInfo.rV6,
    "=" + ref + "!M" + rowInfo.rV7,
    '=IF(ISBLANK(A' + r + '), "", SUM(K' + r + ':Q' + r + '))',
    // HỌC KỲ II (S..Z)
    "=" + ref + "!N" + rowInfo.rV1,
    "=" + ref + "!N" + rowInfo.rV2,
    "=" + ref + "!N" + rowInfo.rV3,
    "=" + ref + "!N" + rowInfo.rV4,
    "=" + ref + "!N" + rowInfo.rV5,
    "=" + ref + "!N" + rowInfo.rV6,
    "=" + ref + "!N" + rowInfo.rV7,
    '=IF(ISBLANK(A' + r + '), "", SUM(S' + r + ':Y' + r + '))',
    // HỌC KỲ HÈ (AA..AF)
    "=" + ref + "!O" + rowInfo.rV1,
    "=" + ref + "!O" + rowInfo.rV2,
    "=" + ref + "!O" + rowInfo.rV3,
    "=" + ref + "!O" + rowInfo.rV4,
    "=" + ref + "!O" + rowInfo.rV5,
    '=IF(ISBLANK(A' + r + '), "", SUM(AA' + r + ':AE' + r + '))',
    // NĂM HỌC (AG..AP)
    '=IF(ISBLANK(A' + r + '), "", AH' + r + ')',
    '=IF(ISBLANK($A' + r + '), "", SUM(K' + r + ',S' + r + ',AA' + r + '))',
    '=IF(ISBLANK($A' + r + '), "", SUM(L' + r + ',T' + r + ',AB' + r + '))',
    '=IF(ISBLANK($A' + r + '), "", SUM(M' + r + ',U' + r + ',AC' + r + '))',
    '=IF(ISBLANK($A' + r + '), "", SUM(N' + r + ',V' + r + ',AD' + r + '))',
    '=IF(ISBLANK($A' + r + '), "", SUM(O' + r + ',W' + r + ',AE' + r + '))',
    '=IF(ISBLANK($A' + r + '), "", SUM(P' + r + ',X' + r + '))',
    '=IF(ISBLANK($A' + r + '), "", SUM(Q' + r + ',Y' + r + '))',
    "=" + ref + "!N" + rowInfo.rV8,
    '=IF(ISBLANK($A' + r + '), "", SUM(AH' + r + ':AO' + r + '))'
  ];
}

/**
 * Chuẩn hóa sheet cá nhân đã copy vào workbook tổng hợp (mở header 1..9, ẩn dòng trống & cột thừa).
 */
function formatCopiedPersonalSheetInSummary_(copiedSheet, vals, disp, bounds) {
  try {
    const maxRows = copiedSheet.getMaxRows ? copiedSheet.getMaxRows() : 285;
    const maxCols = copiedSheet.getMaxColumns ? copiedSheet.getMaxColumns() : 15;
    const headerFreezeRow = detectHeaderFreezeRowForPdf_(disp, bounds);
    const lastPrintRow = detectLastPrintRowForPdf_(disp);
    const emptyInfo = detectEmptyRowRunsForPdf_(vals, disp, bounds);

    if (typeof copiedSheet.showSheet === "function") copiedSheet.showSheet();
    if (typeof copiedSheet.showRows === "function") copiedSheet.showRows(1, Math.min(lastPrintRow, maxRows));
    if (typeof copiedSheet.showColumns === "function") copiedSheet.showColumns(1, Math.min(15, maxCols));
    if (typeof copiedSheet.setFrozenColumns === "function") copiedSheet.setFrozenColumns(0);
    if (typeof copiedSheet.setFrozenRows === "function") copiedSheet.setFrozenRows(headerFreezeRow);

    for (let i = 0; i < emptyInfo.runs.length; i++) {
      const run = emptyInfo.runs[i];
      if (run.count > 0) {
        copiedSheet.hideRows(run.startRow, run.count);
      }
    }
    if (maxRows > lastPrintRow) {
      copiedSheet.hideRows(lastPrintRow + 1, maxRows - lastPrintRow);
    }
    if (maxCols > 15) {
      copiedSheet.hideColumns(16, maxCols - 15);
    }
  } catch (e) {
    Logger.log("⚠️ Không tối ưu định dạng in sheet cá nhân: " + e.message);
  }
}

/**
 * Tìm dòng chứa "TỔNG:" / "TỔNG CỘNG:" trên các sheet tổng hợp KLĐT / KLGD / KLHD.
 */
function findSummaryTotalRow_(sheet, minRow) {
  const lastR = Math.max(sheet.getLastRow(), minRow + 5);
  const colA = sheet.getRange(minRow, 1, Math.min(lastR - minRow + 1, 2500), 1).getDisplayValues();
  for (let i = 0; i < colA.length; i++) {
    const txt = String(colA[i][0] || "").trim().toUpperCase();
    if (txt.indexOf("TỔNG") === 0 || txt.indexOf("TONG") === 0) {
      return minRow + i;
    }
  }
  return -1;
}

/**
 * Chèn mảng dòng dữ liệu (19 cột) vào sheet Tổng hợp KLGD hoặc Tổng hợp KLHD ngay phía trên dòng đệm trước TỔNG CỘNG.
 */
function appendRowsToDetailSummarySheet_(sheet, rowsMatrix) {
  if (!sheet || !rowsMatrix || rowsMatrix.length === 0) return 0;
  const totalRow = findSummaryTotalRow_(sheet, 12);
  if (totalRow < 14) {
    throw new Error("Không tìm thấy dòng TỔNG CỘNG trên sheet " + sheet.getName());
  }
  // Dòng đệm cuối nằm ở (totalRow - 1); chèn ngay phía trước dòng đệm cuối để =SUM(Q12:Q{totalRow-1}) tự mở rộng!
  const insertBeforeRow = totalRow - 1;
  sheet.insertRowsBefore(insertBeforeRow, rowsMatrix.length);

  // Sao chép định dạng (viền, font, căn lề) từ dòng mẫu 12
  try {
    const templateRange = sheet.getRange(12, 1, 1, 19);
    const targetRange = sheet.getRange(insertBeforeRow, 1, rowsMatrix.length, 19);
    templateRange.copyTo(targetRange, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  } catch (fmtErr) {
    Logger.log("⚠️ Bỏ qua copy format " + sheet.getName() + ": " + fmtErr.message);
  }

  sheet.getRange(insertBeforeRow, 1, rowsMatrix.length, 19).setValues(rowsMatrix);
  return rowsMatrix.length;
}

function buildSummaryPdfUrl_(fileId, sheetGid, landscape) {
  if (!fileId) return "";
  const params = [
    "format=pdf",
    "size=A4",
    "portrait=" + (landscape ? "false" : "true"),
    "scale=2",
    "fitw=true",
    "fzr=true",
    "fzc=false",
    "gridlines=false",
    "sheetnames=false",
    "printtitle=false",
    "pagenum=RIGHT",
    "top_margin=0.30",
    "bottom_margin=0.30",
    "left_margin=0.20",
    "right_margin=0.20",
    "horizontal_alignment=CENTER",
    "vertical_alignment=TOP"
  ];
  if (sheetGid !== undefined && sheetGid !== null && String(sheetGid) !== "") {
    params.push("gid=" + encodeURIComponent(String(sheetGid)));
  }
  return "https://docs.google.com/spreadsheets/d/" + fileId + "/export?" + params.join("&");
}

// ============================================================================
// ENDPOINT 1: KHỞI TẠO WORKBOOK TỔNG HỢP (KL 04 + KL 02 + KL 03)
// ============================================================================
function handleInitSummaryReport(user, payload) {
  const sel = resolveSummarySelection_(user, payload && payload.maGvList);
  if (!sel.ok) {
    return {
      success: false,
      code: sel.code || "VALIDATION_ERROR",
      unlockedCount: sel.unlockedCount || 0,
      unlockedTeachers: sel.unlockedTeachers || [],
      message: sel.message
    };
  }

  const masterSs = sel.masterSs;
  const selected = sel.selected;
  const scopeMeta = buildSummaryScopeMeta_(user, selected, payload && payload.scopeLabel);
  const reportName = "THONG_KE_CHUNG_" + scopeMeta.fileTag + "_" + summaryFormatTimestamp_();

  const outSs = SpreadsheetApp.create(reportName);
  const reportFileId = outSs.getId();

  // Đồng bộ Locale & TimeZone theo MASTER
  try {
    if (masterSs.getSpreadsheetLocale) outSs.setSpreadsheetLocale(masterSs.getSpreadsheetLocale());
    if (masterSs.getSpreadsheetTimeZone) outSs.setSpreadsheetTimeZone(masterSs.getSpreadsheetTimeZone());
  } catch (locErr) {
    Logger.log("⚠️ Bỏ qua setLocale: " + locErr.message);
  }

  const defaultSheet = outSs.getSheets()[0];

  // 1. Copy 2 sheet tra cứu (HE_THONG_MA_MON, hs) từ MASTER và ẨN đi để các công thức VLOOKUP/HLOOKUP của bảng kê cá nhân không bị #REF!
  const lookupNames = [APP_CFG.SHEET_HE_THONG_MA_MON, APP_CFG.SHEET_HS];
  lookupNames.forEach(function (name) {
    const src = masterSs.getSheetByName(name);
    if (src) {
      const copied = src.copyTo(outSs);
      copied.setName(name);
      copied.hideSheet();
    }
  });

  // 2. Copy 3 sheet mẫu tổng hợp từ MASTER (giữ nguyên 100% thiết kế, công thức đối soát và 4 chữ ký gốc)
  const copyTemplateSheet = function (name) {
    const src = masterSs.getSheetByName(name);
    if (!src) throw new Error("Không tìm thấy sheet mẫu '" + name + "' trong file MASTER!");
    const copied = src.copyTo(outSs);
    copied.setName(name);
    if (typeof copied.showSheet === "function") copied.showSheet();
    return copied;
  };

  const kldtSheet = copyTemplateSheet(APP_CFG.SHEET_TONG_HOP_KLDT);
  const klgdSheet = copyTemplateSheet(APP_CFG.SHEET_TONG_HOP_KLGD);
  const klhdSheet = copyTemplateSheet(APP_CFG.SHEET_TONG_HOP_KLHD);

  // Xóa sheet trống mặc định (Sheet1)
  if (defaultSheet && outSs.getSheets().length > 1) {
    outSs.deleteSheet(defaultSheet);
  }

  // Làm sạch các công thức thừa/lệch cột tồn đọng trên sheet mẫu Tổng hợp KLHD trong MASTER
  try {
    klhdSheet.getRange("D7:D8").clearContent();
    klhdSheet.getRange("Q7:R8").clearContent();
    klhdSheet.getRange("R12").clearContent();
  } catch (cleanErr) {
    Logger.log("⚠️ Bỏ qua dọn công thức thừa KLHD: " + cleanErr.message);
  }

  // Điền tên đơn vị / phạm vi trên tiêu đề (giữ nguyên 4 khung chữ ký gốc)
  applySummaryScopeHeader_(kldtSheet, klgdSheet, klhdSheet, scopeMeta);

  // Chèn sẵn đúng N dòng cho Tổng hợp KLĐT (giữa dòng đệm 9 và dòng đệm 10 -> =SUM(K9:K10) tự mở rộng!)
  if (selected.length > 0) {
    kldtSheet.insertRowsAfter(9, selected.length);
    try {
      const tplRow = kldtSheet.getRange(9, 1, 1, 42);
      const dstRange = kldtSheet.getRange(10, 1, selected.length, 42);
      tplRow.copyTo(dstRange, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    } catch (fmtErr) {
      Logger.log("⚠️ Bỏ qua copy format KLĐT: " + fmtErr.message);
    }
  }

  SpreadsheetApp.flush();

  // Di chuyển file vào thư mục KLĐT_THONG_KE trên Drive (không chặn luồng nếu DriveApp chưa cấp quyền)
  const driveStatus = tryMoveSummaryFileToFolder_(reportFileId);

  // Nạp 1 lần cấu hình ranh giới vùng từ MASTER!CONFIG để tái dùng cho các lô sau (không đọc lại mỗi lô!)
  let cachedFormRules = null;
  try {
    if (typeof loadFormRulesFromMasterConfig_ === "function") {
      cachedFormRules = loadFormRulesFromMasterConfig_();
    }
  } catch (_) {}

  // Lưu metadata gọn + bảng ánh xạ GV vào CacheService (TTL 2 giờ) giúp mỗi lô chạy nhanh gấp 3-4 lần
  const teachersByCode = {};
  selected.forEach(function (t) {
    teachersByCode[t.maGVUpper] = {
      maGV: t.maGV,
      maGVUpper: t.maGVUpper,
      hoTen: t.hoTen,
      khoa: t.khoa,
      boMon: t.boMon,
      xepLoai: t.xepLoai || "",
      namBatDau: t.namBatDau || "",
      fileId: t.fileId || ""
    };
  });

  const jobMeta = {
    reportFileId: reportFileId,
    reportName: reportName,
    createdBy: String(user.maGV || "").trim().toUpperCase(),
    scopeDisplay: scopeMeta.scopeDisplay,
    totalTeachers: selected.length,
    orderedMaGvList: selected.map(t => t.maGV),
    formRulesCfg: cachedFormRules,
    teachersByCode: teachersByCode
  };
  try {
    const serialized = JSON.stringify(jobMeta);
    if (serialized.length < 95000) {
      CacheService.getScriptCache().put("SUMMARY_JOB_" + reportFileId, serialized, 7200);
    }
  } catch (cacheErr) {
    Logger.log("⚠️ Bỏ qua lưu cache SUMMARY_JOB: " + cacheErr.message);
  }

  const missingFiles = selected.filter(t => !t.fileId).map(t => ({ maGV: t.maGV, hoTen: t.hoTen }));

  return {
    success: true,
    reportFileId: reportFileId,
    reportName: reportName,
    sheetUrl: "https://docs.google.com/spreadsheets/d/" + reportFileId + "/edit",
    previewUrl: "https://docs.google.com/spreadsheets/d/" + reportFileId + "/preview",
    scopeLabel: scopeMeta.scopeDisplay,
    totalTeachers: selected.length,
    orderedMaGvList: selected.map(t => t.maGV),
    missingFileCount: missingFiles.length,
    missingFiles: missingFiles,
    driveFolderMoved: driveStatus.moved,
    driveFolderName: driveStatus.folderName,
    needsDriveAuth: driveStatus.needsDriveAuth
  };
}

// ============================================================================
// ENDPOINT 2: XỬ LÝ TỪNG LÔ GIẢNG VIÊN (TỐI ƯU TỐC ĐỘ, CHỐNG TRÙNG & CHỐNG TIMEOUT)
// ============================================================================
function handleAppendSummaryBatch(user, payload) {
  assertCanManageCourse(user);
  const reportFileId = String((payload && payload.reportFileId) || "").trim();
  const batchMaGvList = Array.isArray(payload && payload.maGvBatch) ? payload.maGvBatch : [];
  const startOrderIndex = Math.max(0, Number((payload && payload.startOrderIndex) || 0));

  if (!reportFileId || batchMaGvList.length === 0) {
    return { success: false, message: "Thiếu reportFileId hoặc danh sách lô giảng viên." };
  }

  // Ưu tiên đọc metadata đã kiểm duyệt RBAC & khóa từ CacheService (tránh đọc lại toàn bộ DS_GV + MASTER mỗi lô!)
  let byCode = null;
  let formRulesCfg = null;
  try {
    const rawJob = CacheService.getScriptCache().get("SUMMARY_JOB_" + reportFileId);
    if (rawJob) {
      const parsedJob = JSON.parse(rawJob);
      const userCode = String(user.maGV || "").trim().toUpperCase();
      if (parsedJob && parsedJob.createdBy === userCode && parsedJob.teachersByCode) {
        const allPresent = batchMaGvList.every(m => Boolean(parsedJob.teachersByCode[String(m || "").trim().toUpperCase()]));
        if (allPresent) {
          byCode = parsedJob.teachersByCode;
          formRulesCfg = parsedJob.formRulesCfg || null;
        }
      }
    }
  } catch (cacheReadErr) {
    Logger.log("⚠️ Đọc cache SUMMARY_JOB thất bại, chuyển sang đọc trực tiếp: " + cacheReadErr.message);
  }

  if (!byCode) {
    const sel = resolveSummarySelection_(user, batchMaGvList);
    if (!sel.ok) {
      return { success: false, code: sel.code || "VALIDATION_ERROR", message: sel.message };
    }
    byCode = {};
    sel.selected.forEach(t => { byCode[t.maGVUpper] = t; });
    try {
      if (typeof loadFormRulesFromMasterConfig_ === "function") {
        formRulesCfg = loadFormRulesFromMasterConfig_();
      }
    } catch (cfgErr) {
      Logger.log("⚠️ Dùng ranh giới vùng mặc định khi thống kê: " + cfgErr.message);
    }
  }

  // Giữ nguyên đúng thứ tự mà initSummaryReport đã sắp xếp (Khoa -> Bộ môn -> Họ tên)
  const orderedBatch = batchMaGvList
    .map(m => byCode[String(m || "").trim().toUpperCase()])
    .filter(Boolean);

  if (orderedBatch.length === 0) {
    return { success: false, message: "Không có giảng viên hợp lệ trong lô này." };
  }

  const outSs = SpreadsheetApp.openById(reportFileId);
  const kldtSheet = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLDT);
  const klgdSheet = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLGD);
  const klhdSheet = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLHD);
  if (!kldtSheet || !klgdSheet || !klhdSheet) {
    return { success: false, message: "File tổng hợp thiếu 1 trong 3 sheet mẫu (KLĐT / KLGD / KLHD)." };
  }

  // Kiểm tra chống trùng (idempotent) nếu frontend tự retry sau sự cố mạng/timeout
  const existingSttVals = kldtSheet.getRange(10 + startOrderIndex, 1, orderedBatch.length, 1).getValues();

  const kldtUpdates = [];
  const klgdBatchRows = [];
  const klhdBatchRows = [];
  const warnings = [];
  const processedNames = [];
  let processedCount = 0;
  let skippedAlreadyDone = 0;

  for (let i = 0; i < orderedBatch.length; i++) {
    const t = orderedBatch[i];
    const globalIdx = startOrderIndex + i;
    const targetKldtRow = 10 + globalIdx;
    const stt = globalIdx + 1;

    // Nếu dòng STT này đã được ghi thành công ở lượt chạy trước -> bỏ qua an toàn (tránh nhân đôi sheet/dòng!)
    const existingStt = Number(existingSttVals[i][0] || 0);
    if (existingStt === stt) {
      skippedAlreadyDone++;
      processedCount++;
      processedNames.push(t.hoTen + " (đã gộp)");
      continue;
    }

    if (!t.fileId) {
      warnings.push(t.hoTen + " (" + t.maGV + "): Chưa có link file cá nhân trên DS_GV (ghi nhận 0 giờ).");
      kldtUpdates.push({ row: targetKldtRow, values: buildKldtSummaryRow_(targetKldtRow, stt, "", null, t, { soLop: 0, soMon: 0 }) });
      processedCount++;
      processedNames.push(t.hoTen);
      continue;
    }

    try {
      const pSs = SpreadsheetApp.openById(t.fileId);
      const pSheet = (typeof findPersonalReportSheet_ === "function")
        ? findPersonalReportSheet_(pSs, "", t.maGV)
        : pSs.getSheets()[0];

      if (!pSheet) {
        warnings.push(t.hoTen + " (" + t.maGV + "): Không tìm thấy sheet bảng kê cá nhân.");
        kldtUpdates.push({ row: targetKldtRow, values: buildKldtSummaryRow_(targetKldtRow, stt, "", null, t, { soLop: 0, soMon: 0 }) });
        processedCount++;
        processedNames.push(t.hoTen);
        continue;
      }

      const maxRowsSheet = pSheet.getMaxRows ? pSheet.getMaxRows() : 285;
      const maxColsSheet = pSheet.getMaxColumns ? pSheet.getMaxColumns() : 15;
      const scanRows = Math.min(maxRowsSheet, Math.max(pSheet.getLastRow(), 285), 350);
      const scanCols = Math.min(maxColsSheet, 15);
      const rng = pSheet.getRange(1, 1, scanRows, scanCols);
      const vals = rng.getValues();
      const disp = rng.getDisplayValues();

      let bounds = {};
      if (formRulesCfg && typeof resolveZoneBoundsByConfig_ === "function") {
        try {
          bounds = resolveZoneBoundsByConfig_(disp, formRulesCfg) || {};
        } catch (_) {}
      }

      const rowInfo = findPersonalZoneTotalRows_(disp, bounds);
      const metrics = extractPersonalZoneDataForSummary_(vals, disp, rowInfo, t);

      // Copy nguyên bản sheet cá nhân vào file tổng hợp và dọn dòng trống để in đẹp như mẫu
      const copiedSheet = pSheet.copyTo(outSs);
      const uniqueName = makeUniqueSummarySheetName_(outSs, pSheet.getName() || t.maGV);
      copiedSheet.setName(uniqueName);
      formatCopiedPersonalSheetInSummary_(copiedSheet, vals, disp, bounds);

      // Ghi dòng liên kết công thức vào Tổng hợp KLĐT
      kldtUpdates.push({ row: targetKldtRow, values: buildKldtSummaryRow_(targetKldtRow, stt, uniqueName, rowInfo, t, metrics) });

      // Gom dòng Vùng 1 -> Tổng hợp KLGD & Vùng 2 -> Tổng hợp KLHD
      for (let g = 0; g < metrics.klgdRows.length; g++) klgdBatchRows.push(metrics.klgdRows[g]);
      for (let h = 0; h < metrics.klhdRows.length; h++) klhdBatchRows.push(metrics.klhdRows[h]);

      processedCount++;
      processedNames.push(t.hoTen);
    } catch (err) {
      const msg = err && err.message ? err.message : String(err);
      Logger.log("⚠️ Lỗi tổng hợp GV " + t.maGV + ": " + msg);
      warnings.push(t.hoTen + " (" + t.maGV + "): " + msg);
      kldtUpdates.push({ row: targetKldtRow, values: buildKldtSummaryRow_(targetKldtRow, stt, "", null, t, { soLop: 0, soMon: 0 }) });
      processedCount++;
      processedNames.push(t.hoTen + " (lỗi)");
    }
  }

  // Ghi toàn bộ các dòng mới vào Tổng hợp KLĐT (gộp thành 1 lần gọi nếu liên tiếp)
  if (kldtUpdates.length > 0) {
    const isContiguous = kldtUpdates.every((u, idx) => idx === 0 || u.row === kldtUpdates[idx - 1].row + 1);
    if (isContiguous) {
      kldtSheet.getRange(kldtUpdates[0].row, 1, kldtUpdates.length, 42).setValues(kldtUpdates.map(u => u.values));
    } else {
      kldtUpdates.forEach(u => kldtSheet.getRange(u.row, 1, 1, 42).setValues([u.values]));
    }
  }

  // Chèn toàn bộ lô Vùng 1 vào Tổng hợp KLGD và Vùng 2 vào Tổng hợp KLHD
  const klgdAdded = appendRowsToDetailSummarySheet_(klgdSheet, klgdBatchRows);
  const klhdAdded = appendRowsToDetailSummarySheet_(klhdSheet, klhdBatchRows);

  return {
    success: true,
    processedCount: processedCount,
    skippedAlreadyDone: skippedAlreadyDone,
    processedNames: processedNames,
    klgdAdded: klgdAdded,
    klhdAdded: klhdAdded,
    warnings: warnings
  };
}

// ============================================================================
// ENDPOINT 3: HOÀN THIỆN ĐỊNH DẠNG, ĐỐI SOÁT 3 CHIỀU & TRẢ LINK TẢI
// ============================================================================
function handleFinalizeSummaryReport(user, payload) {
  assertCanManageCourse(user);
  const reportFileId = String((payload && payload.reportFileId) || "").trim();
  if (!reportFileId) {
    return { success: false, message: "Thiếu reportFileId để hoàn thiện báo cáo." };
  }

  const outSs = SpreadsheetApp.openById(reportFileId);
  const kldtSheet = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLDT);
  const klgdSheet = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLGD);
  const klhdSheet = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLHD);
  if (!kldtSheet || !klgdSheet || !klhdSheet) {
    return { success: false, message: "File tổng hợp không hợp lệ (thiếu sheet mẫu)." };
  }

  // --- 1. Hoàn thiện sheet Tổng hợp KLĐT (Mẫu KL 04) ---
  const kldtTotalRow = findSummaryTotalRow_(kldtSheet, 9);
  const kldtLastDataRow = kldtTotalRow > 10 ? (kldtTotalRow - 2) : 9;
  const teacherCount = Math.max(0, kldtLastDataRow - 9);

  if (kldtTotalRow >= 11) {
    // Khẳng định lại toàn bộ công thức hàng TỔNG và 3 ô đối soát khớp tổng
    kldtSheet.getRange(kldtTotalRow, 9).setFormula("=SUM(I9:I" + (kldtTotalRow - 1) + ")");
    const totalFormulas = [];
    for (let col = 11; col <= 42; col++) {
      const colL = summaryColIndexToLetter_(col);
      totalFormulas.push("=SUM(" + colL + "9:" + colL + (kldtTotalRow - 1) + ")");
    }
    kldtSheet.getRange(kldtTotalRow, 11, 1, 32).setFormulas([totalFormulas]);
    kldtSheet.getRange(kldtTotalRow + 1, 18).setFormula("=SUM(K" + kldtTotalRow + ":Q" + kldtTotalRow + ")");
    kldtSheet.getRange(kldtTotalRow + 1, 42).setFormula("=SUM(AH" + kldtTotalRow + ":AO" + kldtTotalRow + ")");
    kldtSheet.getRange(kldtTotalRow + 2, 42).setFormula("=R" + kldtTotalRow + "+Z" + kldtTotalRow + "+AF" + kldtTotalRow + "+AO" + kldtTotalRow);

    // Định dạng số nguyên ("0") cho các cột STT (A), Thâm niên (F), Số lớp (I), Số môn (J)
    if (teacherCount > 0) {
      try {
        kldtSheet.getRange(10, 1, teacherCount, 1).setNumberFormat("0");
        kldtSheet.getRange(10, 6, teacherCount, 1).setNumberFormat("0");
        kldtSheet.getRange(10, 9, teacherCount, 2).setNumberFormat("0");
        kldtSheet.getRange(kldtTotalRow, 9).setNumberFormat("0");
      } catch (_) {}
    }

    // Ẩn 2 dòng đệm trống (dòng 9 và dòng ngay trên TỔNG:)
    try { kldtSheet.hideRows(9, 1); } catch (_) {}
    if (kldtTotalRow - 1 > 9) {
      const bufVal = String(kldtSheet.getRange(kldtTotalRow - 1, 1).getValue() || "").trim();
      if (!bufVal) {
        try { kldtSheet.hideRows(kldtTotalRow - 1, 1); } catch (_) {}
      }
    }

    // Ẩn các dòng trống dư dưới khung chữ ký
    const kldtPrintEnd = kldtTotalRow + 9;
    const kldtMaxR = kldtSheet.getMaxRows();
    if (kldtMaxR > kldtPrintEnd) {
      try { kldtSheet.hideRows(kldtPrintEnd + 1, kldtMaxR - kldtPrintEnd); } catch (_) {}
    }
  }
  try {
    kldtSheet.setFrozenColumns(0);
    kldtSheet.setFrozenRows(8);
  } catch (_) {}

  // --- 2. Hoàn thiện sheet Tổng hợp KLGD (Mẫu KL 02) & KLHD (Mẫu KL 03) ---
  const finalizeDetailSheet = function (sh, keepCols) {
    const totalR = findSummaryTotalRow_(sh, 12);
    const dataCount = Math.max(0, totalR - 14);
    if (dataCount > 0) {
      const sttCol = [];
      for (let i = 1; i <= dataCount; i++) sttCol.push([i]);
      const sttRng = sh.getRange(13, 1, dataCount, 1);
      sttRng.setValues(sttCol);
      try { sttRng.setNumberFormat("0"); } catch (_) {}
    }
    if (totalR >= 14) {
      sh.getRange(totalR, 17, 1, 3).setFormulas([[
        "=SUM(Q12:Q" + (totalR - 1) + ")",
        "=SUM(R12:R" + (totalR - 1) + ")",
        "=SUM(S12:S" + (totalR - 1) + ")"
      ]]);
      try { sh.hideRows(12, 1); } catch (_) {}
      if (totalR - 1 > 12) {
        const bufA = String(sh.getRange(totalR - 1, 1).getValue() || "").trim();
        if (!bufA) {
          try { sh.hideRows(totalR - 1, 1); } catch (_) {}
        }
      }
      const printEnd = totalR + 8;
      const maxR = sh.getMaxRows();
      if (maxR > printEnd) {
        try { sh.hideRows(printEnd + 1, maxR - printEnd); } catch (_) {}
      }
    }
    const maxC = sh.getMaxColumns();
    if (maxC > keepCols) {
      try { sh.hideColumns(keepCols + 1, maxC - keepCols); } catch (_) {}
    }
    try {
      sh.setFrozenColumns(0);
      sh.setFrozenRows(11);
    } catch (_) {}
    return { totalRow: totalR, rowCount: dataCount };
  };

  const klgdInfo = finalizeDetailSheet(klgdSheet, 19);
  const klhdInfo = finalizeDetailSheet(klhdSheet, 20);

  // Kích hoạt lại sheet Tổng hợp KLĐT làm sheet mặc định khi mở file
  try { outSs.setActiveSheet(kldtSheet); } catch (_) {}

  SpreadsheetApp.flush();

  // --- 3. Đọc lại kết quả đã tính toán để đối soát 3 chiều ---
  const round2 = v => Math.round((Number(v) || 0) * 100) / 100;
  let hk1Total = 0, hk2Total = 0, hkHeTotal = 0, nckhTotal = 0;
  let kldtGdTotal = 0, kldtHdTotal = 0, totalHours = 0, check2 = 0, check3 = 0;

  if (kldtTotalRow >= 11) {
    const totVals = kldtSheet.getRange(kldtTotalRow, 1, 3, 42).getValues();
    hk1Total = round2(summaryParseNum_(totVals[0][17]));    // R
    hk2Total = round2(summaryParseNum_(totVals[0][25]));    // Z
    hkHeTotal = round2(summaryParseNum_(totVals[0][31]));   // AF
    kldtGdTotal = round2(summaryParseNum_(totVals[0][33])); // AH
    kldtHdTotal = round2(summaryParseNum_(totVals[0][34])); // AI
    nckhTotal = round2(summaryParseNum_(totVals[0][40]));   // AO
    totalHours = round2(summaryParseNum_(totVals[0][41]));  // AP
    check2 = round2(summaryParseNum_(totVals[1][41]));      // AP+1 = SUM(AH..AO)
    check3 = round2(summaryParseNum_(totVals[2][41]));      // AP+2 = R+Z+AF+AO
  }

  let kl02Total = 0;
  if (klgdInfo.totalRow >= 14) {
    const gdVals = klgdSheet.getRange(klgdInfo.totalRow, 17, 1, 3).getValues()[0];
    kl02Total = round2(summaryParseNum_(gdVals[0]) + summaryParseNum_(gdVals[1]) + summaryParseNum_(gdVals[2]));
  }

  let kl03Total = 0;
  if (klhdInfo.totalRow >= 14) {
    const hdVals = klhdSheet.getRange(klhdInfo.totalRow, 17, 1, 3).getValues()[0];
    kl03Total = round2(summaryParseNum_(hdVals[0]) + summaryParseNum_(hdVals[1]) + summaryParseNum_(hdVals[2]));
  }

  const isTotalMatched = Math.abs(totalHours - check2) < 0.05 && Math.abs(totalHours - check3) < 0.05;
  const isGdMatched = Math.abs(kldtGdTotal - kl02Total) < 0.05;
  const isHdMatched = Math.abs(kldtHdTotal - kl03Total) < 0.05;

  const kldtGid = String(kldtSheet.getSheetId());
  const klgdGid = String(klgdSheet.getSheetId());
  const klhdGid = String(klhdSheet.getSheetId());
  const reportName = outSs.getName();

  return {
    success: true,
    reportFileId: reportFileId,
    reportName: reportName,
    sheetUrl: "https://docs.google.com/spreadsheets/d/" + reportFileId + "/edit#gid=" + kldtGid,
    embedPreviewUrl: "https://docs.google.com/spreadsheets/d/" + reportFileId + "/preview",
    embedKldtUrl: "https://docs.google.com/spreadsheets/d/" + reportFileId + "/preview?gid=" + kldtGid,
    embedKlgdUrl: "https://docs.google.com/spreadsheets/d/" + reportFileId + "/preview?gid=" + klgdGid,
    embedKlhdUrl: "https://docs.google.com/spreadsheets/d/" + reportFileId + "/preview?gid=" + klhdGid,
    xlsxExportUrl: "https://docs.google.com/spreadsheets/d/" + reportFileId + "/export?format=xlsx",
    pdfAllUrl: buildSummaryPdfUrl_(reportFileId, "", true),
    pdfKldtUrl: buildSummaryPdfUrl_(reportFileId, kldtGid, true),
    pdfKlgdUrl: buildSummaryPdfUrl_(reportFileId, klgdGid, true),
    pdfKlhdUrl: buildSummaryPdfUrl_(reportFileId, klhdGid, true),
    reconciliation: {
      teacherCount: teacherCount,
      klgdRowCount: klgdInfo.rowCount,
      klhdRowCount: klhdInfo.rowCount,
      totalSheetsCount: outSs.getSheets().length - 2, // không tính 2 sheet ẩn HE_THONG_MA_MON, hs
      hk1Total: hk1Total,
      hk2Total: hk2Total,
      hkHeTotal: hkHeTotal,
      nckhTotal: nckhTotal,
      totalHours: totalHours,
      check2: check2,
      check3: check3,
      kldtGdTotal: kldtGdTotal,
      kl02Total: kl02Total,
      kldtHdTotal: kldtHdTotal,
      kl03Total: kl03Total,
      isTotalMatched: isTotalMatched,
      isGdMatched: isGdMatched,
      isHdMatched: isHdMatched,
      isAllMatched: isTotalMatched && isGdMatched && isHdMatched
    }
  };
}

// ============================================================================
// ENDPOINT 4: TẢI FILE EXCEL (.xlsx) HOẶC PDF TỪ FILE TỔNG HỢP (CÓ XÁC THỰC OAUTH)
// ============================================================================
function handleDownloadSummaryFile(user, payload) {
  assertCanManageCourse(user);
  const reportFileId = String((payload && payload.reportFileId) || "").trim();
  const format = String((payload && payload.format) || "xlsx").trim().toLowerCase();
  const sheetTarget = String((payload && payload.sheetTarget) || "all").trim().toLowerCase();

  if (!reportFileId) {
    return { success: false, message: "Thiếu reportFileId để tải file." };
  }

  const outSs = SpreadsheetApp.openById(reportFileId);
  const baseName = outSs.getName() || "THONG_KE_CHUNG";

  let exportUrl = "";
  let filename = "";
  let mimeType = "";

  if (format === "xlsx") {
    exportUrl = "https://docs.google.com/spreadsheets/d/" + reportFileId + "/export?format=xlsx";
    filename = baseName + ".xlsx";
    mimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  } else {
    let targetGid = "";
    let suffix = "_TOAN_BO";
    let landscape = true;
    if (sheetTarget === "kldt") {
      const sh = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLDT);
      targetGid = sh ? String(sh.getSheetId()) : "";
      suffix = "_KL04_TongHopKLDT";
      landscape = true;
    } else if (sheetTarget === "klgd") {
      const sh = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLGD);
      targetGid = sh ? String(sh.getSheetId()) : "";
      suffix = "_KL02_TongHopKLGD";
      landscape = true;
    } else if (sheetTarget === "klhd") {
      const sh = outSs.getSheetByName(APP_CFG.SHEET_TONG_HOP_KLHD);
      targetGid = sh ? String(sh.getSheetId()) : "";
      suffix = "_KL03_TongHopKLHD";
      landscape = true;
    }
    exportUrl = buildSummaryPdfUrl_(reportFileId, targetGid, landscape);
    filename = baseName + suffix + ".pdf";
    mimeType = "application/pdf";
  }

  try {
    const resp = UrlFetchApp.fetch(exportUrl, {
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    if (code !== 200) {
      return {
        success: true,
        useDirectUrl: true,
        fallbackUrl: exportUrl,
        filename: filename,
        message: "Google Sheets trả HTTP " + code + ", chuyển sang tải trực tiếp từ trình duyệt."
      };
    }
    const bytes = resp.getBlob ? resp.getBlob().getBytes() : resp.getContent();
    // Giới hạn JSON response an toàn (~18MB file gốc -> ~24MB base64)
    if (!bytes || bytes.length > 18 * 1024 * 1024) {
      return {
        success: true,
        useDirectUrl: true,
        fallbackUrl: exportUrl,
        filename: filename,
        message: "File dung lượng lớn, mở liên kết tải trực tiếp từ Google Sheets."
      };
    }
    return {
      success: true,
      useDirectUrl: false,
      base64: Utilities.base64Encode(bytes),
      mimeType: mimeType,
      filename: filename,
      fallbackUrl: exportUrl
    };
  } catch (err) {
    return {
      success: true,
      useDirectUrl: true,
      fallbackUrl: exportUrl,
      filename: filename,
      message: "Mở liên kết tải trực tiếp từ Google Sheets (" + (err && err.message ? err.message : String(err)) + ")."
    };
  }
}

/**
 * Chạy 1 lần trong Apps Script Editor để cấp quyền DriveApp (di chuyển file tổng hợp vào thư mục KLĐT_THONG_KE).
 */
function authorizeSummaryReportPermissions() {
  const folder = DriveApp.getFolderById(APP_CFG.SUMMARY_OUTPUT_FOLDER_ID);
  Logger.log("Summary output folder OK: " + folder.getName());
  return { ok: true, folderName: folder.getName() };
}
