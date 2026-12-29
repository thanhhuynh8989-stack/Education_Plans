// ============================================================================
// 03_Teacher_Details_Sync.gs
// ĐỒNG BỘ CHÍNH XÁC 100% GIỮA MẪU KL 01b (THANH1041), SHEET CONFIG VÀ FRONTEND JS
// ============================================================================

function toAsciiUpper_(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/\s+/g, " ")
    .toUpperCase()
    .trim();
}

function colLetterTo1Based_(letter) {
  var s = String(letter || "").trim().toUpperCase();
  if (!s || !/^[A-Z]+$/.test(s)) return -1;
  var n = 0;
  for (var i = 0; i < s.length; i++) {
    n = n * 26 + (s.charCodeAt(i) - 64);
  }
  return n;
}

function getMasterSpreadsheet_() {
  return SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
}

function getSetDtuSpreadsheet_() {
  return SpreadsheetApp.openById(APP_CFG.SET_DTU_SPREADSHEET_ID);
}

/**
 * Đọc tham số giới hạn vùng (E2:K11 & AH2:AI10) từ sheet CONFIG của Master
 */
function loadFormRulesFromMasterConfig_() {
  var ssMaster = getMasterSpreadsheet_();
  var cfgSheet = ssMaster.getSheetByName(APP_CFG.SHEET_CONFIG || "CONFIG");
  if (!cfgSheet) throw new Error("Không tìm thấy sheet CONFIG trên file MASTER.");

  var zoneRows = cfgSheet.getRange("E2:K11").getDisplayValues();
  var rules = {};

  for (var i = 0; i < zoneRows.length; i++) {
    var zCode = toAsciiUpper_(zoneRows[i][0]).replace(/\s+/g, "_"); // VUNG_1 .. VUNG_10
    if (!zCode) continue;
    rules[zCode] = {
      code: zCode,
      startKey: toAsciiUpper_(zoneRows[i][1]),
      startOffset: Number(zoneRows[i][2] || 0),
      endKey: toAsciiUpper_(zoneRows[i][3]),
      endOffset: Number(zoneRows[i][4] || 0),
      scanCol1: colLetterTo1Based_(zoneRows[i][5] || "A"),
      fallbackStartRow: -1
    };
  }

  var startHints = cfgSheet.getRange("AH2:AI10").getDisplayValues();
  for (var h = 0; h < startHints.length; h++) {
    var normKey = toAsciiUpper_(startHints[h][0]).replace(/\s+/g, "_");
    var rowNum = Number(startHints[h][1] || 0);
    if (rules[normKey] && rowNum > 0) {
      rules[normKey].fallbackStartRow = rowNum;
    }
  }

  var totalCellRef = String(cfgSheet.getRange("AK2").getDisplayValue() || "F273").trim();
  return { rules: rules, totalCellRef: totalCellRef };
}

/**
 * Tìm giảng viên & link File cá nhân (Cột T) từ sheet DS_GV (SET@DTU)
 */
function findTeacherInfo_(maGV) {
  var targetMa = String(maGV || "").trim().toUpperCase();
  var ssSetDtu = getSetDtuSpreadsheet_();
  var dsSheet = ssSetDtu.getSheetByName(APP_CFG.SHEET_DS_GV || "DS_GV");
  if (!dsSheet) throw new Error("Không tìm thấy sheet DS_GV trong file SET@DTU.");

  var values = dsSheet.getDataRange().getValues();
  var headers = values[0] || [];

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var cA = String(row[0] || "").trim().toUpperCase();
    var cB = String(row[1] || "").trim().toUpperCase();
    if (cA === targetMa || cB === targetMa) {
      var hoTen = (cB === targetMa) ? String(row[2] || "").trim() : String(row[1] || row[2] || "").trim();

      var fileUrl = String(row[19] || "").trim(); // Cột T (index 19)
      if (fileUrl.indexOf("docs.google.com/spreadsheets") === -1) {
        for (var c = 0; c < row.length; c++) {
          var vStr = String(row[c] || "").trim();
          if (vStr.indexOf("docs.google.com/spreadsheets") !== -1) {
            fileUrl = vStr;
            break;
          }
        }
      }

      var isLocked = false;
      for (var h = 0; h < headers.length; h++) {
        if (/KHOA|TRANG THAI|LOCK/i.test(toAsciiUpper_(headers[h]))) {
          var st = toAsciiUpper_(row[h]);
          if (st === "LOCKED" || st === "KHOA" || st === "DA KHOA") isLocked = true;
        }
      }

      return {
        maGV: targetMa,
        hoTen: hoTen,
        fileUrl: fileUrl,
        isLocked: isLocked
      };
    }
  }

  throw new Error("Không tìm thấy giảng viên [" + targetMa + "] trong sheet DS_GV.");
}

/**
 * Mở đúng sheet Phiếu khối lượng trong File cá nhân (VD: THANH1041)
 */
function openTeacherPersonalSheet_(fileUrl, maGV, hoTen) {
  var match = String(fileUrl || "").match(/[-\w]{25,}/);
  if (!match) throw new Error("Link File thống kê cá nhân không hợp lệ: " + fileUrl);

  var ss = SpreadsheetApp.openById(match[0]);
  var allSheets = ss.getSheets();
  var visibleSheets = allSheets.filter(function(sh) { return !sh.isSheetHidden(); });

  var last4 = String(maGV || "").trim().slice(-4).toUpperCase();
  var parts = toAsciiUpper_(hoTen).split(/\s+/).filter(Boolean);
  var firstName = parts.length > 0 ? parts[parts.length - 1] : "";
  var expected = (firstName && last4) ? (firstName + last4) : "";

  if (expected) {
    for (var i = 0; i < allSheets.length; i++) {
      var sUp = toAsciiUpper_(allSheets[i].getName()).replace(/\s+/g, "");
      if (sUp === expected || sUp.indexOf(expected) !== -1) {
        return { ss: ss, sheet: allSheets[i], fileName: ss.getName() };
      }
    }
  }

  return { ss: ss, sheet: visibleSheets[0] || allSheets[0], fileName: ss.getName() };
}

/**
 * Xác định ranh giới dòng (startRow, endRow) của từng VUNG_1..VUNG_10 dựa trên CONFIG
 */
function resolveZoneBoundsByConfig_(disp, cfgObj) {
  var resolved = {};
  var keys = Object.keys(cfgObj.rules);

  for (var i = 0; i < keys.length; i++) {
    var zKey = keys[i];
    var rule = cfgObj.rules[zKey];
    var scanIdx = Math.max(0, rule.scanCol1 - 1);
    var startRow = -1;
    var endRow = -1;

    for (var r = 0; r < disp.length; r++) {
      var cellTxt = toAsciiUpper_(disp[r][scanIdx]);
      if (!cellTxt) cellTxt = toAsciiUpper_(disp[r].slice(0, 4).join(" "));
      if (rule.startKey && cellTxt.indexOf(rule.startKey) !== -1) {
        startRow = (r + 1) + rule.startOffset;
        break;
      }
    }

    if (startRow === -1 && rule.fallbackStartRow > 0) {
      startRow = rule.fallbackStartRow;
    }

    if (startRow > 0) {
      for (var rr = startRow - 1; rr < disp.length; rr++) {
        var eTxt = toAsciiUpper_(disp[rr][scanIdx]);
        if (!eTxt) eTxt = toAsciiUpper_(disp[rr].slice(0, 5).join(" "));
        if (rule.endKey && eTxt.indexOf(rule.endKey) !== -1) {
          endRow = (rr + 1) + rule.endOffset;
          break;
        }
      }
      if (endRow === -1) endRow = startRow;
    }

    resolved[zKey] = {
      start: startRow,
      end: endRow,
      capacity: (startRow > 0 && endRow >= startRow) ? (endRow - startRow + 1) : 0
    };
  }

  return resolved;
}

/**
 * Sơ đồ cột 1-based CHÍNH XÁC 100% theo 4 ảnh sheet THANH1041:
 * Chung V1..V4: A(1)=Stt | B(2)=Mã | C(3)=Số hiệu | D(4)=Mã ghép (CT) | E(5)=Tên HP (CT) | F(6)=Khối lớp | G(7)=Loại hình | H(8)=Học kỳ
 * - VUNG_1 (dòng 14..93):  I(9)=Số lượng SV | J(10)=Hệ số lớp | K(11)=Hệ số môn học | L(12)=Giờ giảng dạy | M..O=QUI CHUẨN
 * - VUNG_2 (dòng 99..177): I(9)=Số tín chỉ  | J(10)=Đơn vị tính | K(11)=Số lượng | L(12)=Hệ số trung bình | M..O=QUI CHUẨN
 * - VUNG_3 (dòng 184..223):I(9)=Lần thi     | J(10)=Đơn vị tính | K(11)=Số lượng | L(12)=Hệ số | M..O=QUI CHUẨN
 * - VUNG_4 (dòng 229..248):I(9)=Lần thi     | J(10)=Đvt ("Đề") | K(11)=Số lượng (Số đề) | L(12)=Hệ số | M..O=QUI CHUẨN
 */
function getZoneColumnSpec_(zKey) {
  if (zKey === "VUNG_1") {
    return {
      stt: 1, maChu: 2, maSo: 3, maGhep: 4, tenMon: 5,
      khoiLop: 6, loaiLop: 7, hocKy: 8,
      soSV: 9,       // I
      heSoLop: 10,   // J
      heSoMon: 11,   // K
      soGio: 12      // L
    };
  }
  if (zKey === "VUNG_2") {
    return {
      stt: 1, maChu: 2, maSo: 3, maGhep: 4, tenMon: 5,
      khoiLop: 6, loaiLop: 7, hocKy: 8,
      soTC: 9,       // I (Số tín chỉ)
      donViTinh: 10, // J (Đơn vị tính)
      soLuong: 11,   // K (Số lượng)
      heSo: 12       // L (Hệ số trung bình)
    };
  }
  if (zKey === "VUNG_3") {
    return {
      stt: 1, maChu: 2, maSo: 3, maGhep: 4, tenMon: 5,
      khoiLop: 6, loaiLop: 7, hocKy: 8,
      lanThi: 9,     // I (Lần thi)
      donViTinh: 10, // J (Đơn vị tính: "Bài")
      soLuong: 11,   // K (Số lượng bài chấm)
      heSo: 12       // L (Hệ số)
    };
  }
  // VUNG_4
  return {
    stt: 1, maChu: 2, maSo: 3, maGhep: 4, tenMon: 5,
    khoiLop: 6, loaiLop: 7, hocKy: 8,
    lanThi: 9,     // I (Lần thi)
    donViTinh: 10, // J (Đvt: "Đề")
    soDe: 11,      // K (Số lượng đề)
    heSo: 12       // L (Hệ số)
  };
}

function safeNum_(v) {
  return parseSheetTotalNumber_(v, 0);
}

/**
 * Xây dựng bảng tra cứu nhanh thông tin thực tế từ MASTER!TKB (Số SV thực tế cột Z,
 * Số giờ định mức cột T/AJ, và cờ [FACTOR_APPROVED] từ cột AK) để làm giàu dữ liệu modal V2.
 */
function buildTkbEnrichmentMapForTeacher_(maGV) {
  var mapOwn = {};
  var mapAny = {};
  try {
    var ssMaster = getMasterSpreadsheet_();
    var wsTkb = ssMaster.getSheetByName(APP_CFG.SHEET_TKB || "TKB");
    if (!wsTkb || wsTkb.getLastRow() < 2) return { own: mapOwn, any: mapAny };
    var vals = wsTkb.getDataRange().getValues();
    var c = TKB_COLS_;
    var targetNorm = normalizeMaGV_(maGV);

    for (var r = 1; r < vals.length; r++) {
      var row = vals[r];
      var maChu = String(row[c.MA_CHU - 1] || "").trim().toUpperCase();
      var maSo = String(row[c.MA_SO - 1] || "").trim();
      if (!maChu && !maSo) continue;
      var hkVal = normalizeSemesterValue_(row[c.HK - 1]);
      var khoi = String(row[c.KHOI - 1] || "").trim();
      var loai = String(row[c.LOAI - 1] || "").trim().toUpperCase();
      var key = makeTkbClassKey_(hkVal, maChu, maSo, khoi, loai);

      var info = {
        soSVThucTe: Math.round(parseInputDecimal_(row[c.SO_SV - 1], 0)),
        soGioDinhMuc: parseInputDecimal_(row[c.GIO_HD - 1], 0) || parseInputDecimal_(row[c.SO_GIO - 1], 0),
        factorOverrideApproved: extractApprovedFactorFromLog_(row[c.LOG_AK - 1]) !== null
      };
      var rowMaNorm = normalizeMaGV_(row[c.MA_GV - 1]);
      if (rowMaNorm && rowMaNorm === targetNorm) {
        mapOwn[key] = info;
      }
      if (!mapAny[key]) {
        mapAny[key] = info;
      }
    }
  } catch (e) {
    Logger.log("⚠️ Không nạp được map bổ sung từ MASTER!TKB: " + e.message);
  }
  return { own: mapOwn, any: mapAny };
}

// ============================================================================
// [ENDPOINT 1] handleGetTeacherDetails(user, payload)
// ============================================================================
function handleGetTeacherDetails(user, payload) {
  var params = payload || {};
  var maGV = String(params.maGV || (user && user.maGV) || "").trim().toUpperCase();
  if (!maGV) throw new Error("Thiếu mã giảng viên (maGV).");

  var debugLogs = [];
  var cfgObj = loadFormRulesFromMasterConfig_();
  var teacherInfo = findTeacherInfo_(maGV);
  var masterStatus = handleGetMasterLockStatus();
  var cfgMap = getTeacherConfigMap();
  var cfgEntry = cfgMap[maGV] || {};
  var effectiveFileUrl = teacherInfo.fileUrl || cfgEntry.fileUrl || "";
  var isMasterLocked = Boolean(masterStatus && masterStatus.isLocked);
  var isIndividualLocked = Boolean(teacherInfo.isLocked || cfgEntry.isLocked);
  var effectiveLocked = Boolean(isMasterLocked || isIndividualLocked);

  if (!effectiveFileUrl) {
    return {
      success: true,
      maGV: maGV,
      hoTen: teacherInfo.hoTen,
      isLocked: effectiveLocked,
      isIndividualLocked: isIndividualLocked,
      isMasterLocked: isMasterLocked,
      fileUrl: "",
      sourceType: "FILE_THONG_KE_COT_T",
      sourceFileName: "Chưa có file cá nhân (Cột T)",
      sheetUsedName: "",
      zones: { v1: [], v2: [], v3: [], v4: [], v5: [], v6: [] },
      debugLogs: ["GV chưa có link file cá nhân ở Cột T."]
    };
  }

  var opened = openTeacherPersonalSheet_(effectiveFileUrl, maGV, teacherInfo.hoTen);
  var sheet = opened.sheet;
  var lastRow = Math.max(sheet.getLastRow(), 280);
  var lastCol = Math.max(sheet.getLastColumn(), 18);
  var fullRange = sheet.getRange(1, 1, lastRow, lastCol);
  var disp = fullRange.getDisplayValues();
  var vals = fullRange.getValues();

  var bounds = resolveZoneBoundsByConfig_(disp, cfgObj);
  var tkbEnrich = buildTkbEnrichmentMapForTeacher_(maGV);

  debugLogs.push("File: " + opened.fileName + " | Sheet: " + sheet.getName());
  debugLogs.push("Bounds: V1=" + bounds.VUNG_1.start + ".." + bounds.VUNG_1.end +
    ", V2=" + bounds.VUNG_2.start + ".." + bounds.VUNG_2.end +
    ", V3=" + bounds.VUNG_3.start + ".." + bounds.VUNG_3.end +
    ", V4=" + bounds.VUNG_4.start + ".." + bounds.VUNG_4.end);

  function parseTableZone(zKey) {
    var b = bounds[zKey];
    var out = [];
    if (!b || b.start <= 0 || b.end < b.start) return out;

    var cols = getZoneColumnSpec_(zKey);

    for (var r = b.start; r <= b.end; r++) {
      var rd = disp[r - 1];
      var rv = vals[r - 1];

      var maChu = String(rd[cols.maChu - 1] || "").trim().toUpperCase();
      var maSo = String(rd[cols.maSo - 1] || "").trim();
      var tenMon = String(rd[cols.tenMon - 1] || "").trim();
      var khoiLop = String(rd[cols.khoiLop - 1] || "").trim();
      var loaiLop = String(rd[cols.loaiLop - 1] || "").trim();
      var hocKy = String(rd[cols.hocKy - 1] || "").trim();

      if (!maChu && !maSo && !khoiLop) continue;
      if (tenMon === "#N/A") tenMon = "";

      // Quy chuẩn nằm ở 1 trong 3 cột M(12), N(13), O(14) tùy HK I, HK II, HK Hè
      var qcCellVal = safeNum_(rv[12]) + safeNum_(rv[13]) + safeNum_(rv[14]);

      var item = {
        maChu: maChu,
        maSo: maSo,
        tenMon: tenMon,
        tenHocPhan: tenMon,
        khoiLop: khoiLop,
        loaiLop: loaiLop,
        hocKy: hocKy
      };

      var tkbKey = makeTkbClassKey_(hocKy, maChu, maSo, khoiLop, loaiLop);
      var tkbMeta = tkbEnrich.own[tkbKey] || tkbEnrich.any[tkbKey] || null;

      if (zKey === "VUNG_1") {
        item.soSV = safeNum_(rv[cols.soSV - 1]);
        item.heSoLop = safeNum_(rv[cols.heSoLop - 1]) || 1;
        item.heSoMon = safeNum_(rv[cols.heSoMon - 1]) || 1;
        item.heSo = Number((item.heSoLop * item.heSoMon).toFixed(4));
        item.soGio = safeNum_(rv[cols.soGio - 1]);
        item.quyChuan = qcCellVal || Number((item.soGio * item.heSoLop * item.heSoMon).toFixed(2));
        if (tkbMeta && tkbMeta.factorOverrideApproved) {
          item.factorOverrideApproved = true;
        }
      } else if (zKey === "VUNG_2") {
        item.soTC = safeNum_(rv[cols.soTC - 1]);
        item.donViTinh = String(rd[cols.donViTinh - 1] || "Giờ").trim();
        item.soLuong = safeNum_(rv[cols.soLuong - 1]);
        item.soLuongHD = item.soLuong;
        item.heSo = safeNum_(rv[cols.heSo - 1]) || 1;
        item.heSoLop = item.heSo;
        item.quyChuan = qcCellVal || Number((item.soLuong * item.heSo).toFixed(2));
        if (tkbMeta) {
          if (tkbMeta.soSVThucTe > 0) item.soSVThucTe = tkbMeta.soSVThucTe;
          if (tkbMeta.soGioDinhMuc > 0) item.soGioDinhMuc = tkbMeta.soGioDinhMuc;
          if (tkbMeta.factorOverrideApproved) item.factorOverrideApproved = true;
        } else if (String(item.donViTinh).toUpperCase() === "SV" && item.soLuong > 0) {
          item.soSVThucTe = Math.round(item.soLuong);
        }
      } else if (zKey === "VUNG_3") {
        item.lanThi = String(rd[cols.lanThi - 1] || "1").trim();
        item.donViTinh = String(rd[cols.donViTinh - 1] || "Bài").trim();
        item.soLuong = safeNum_(rv[cols.soLuong - 1]);
        item.soBaiCham = item.soLuong;
        item.heSo = safeNum_(rv[cols.heSo - 1]) || 0.04;
        item.heSoLop = item.heSo;
        item.quyChuan = qcCellVal || Number((item.soLuong * item.heSo).toFixed(2));
      } else if (zKey === "VUNG_4") {
        item.lanThi = String(rd[cols.lanThi - 1] || "1").trim();
        item.donViTinh = String(rd[cols.donViTinh - 1] || "Đề").trim();
        item.soDe = safeNum_(rv[cols.soDe - 1]);
        item.soLuong = item.soDe;
        item.heSo = safeNum_(rv[cols.heSo - 1]) || 0.8;
        item.heSoLop = item.heSo;
        item.quyChuan = qcCellVal || Number((item.soDe * item.heSo).toFixed(2));
      }

      out.push(item);
    }
    return out;
  }

  var v1 = parseTableZone("VUNG_1");
  var v2 = parseTableZone("VUNG_2");
  var v3 = parseTableZone("VUNG_3");
  var v4 = parseTableZone("VUNG_4");

  // Vùng 5 (Dòng 252, 255, 258 - Ảnh 3): Khớp 100% với renderZone5Cards(items)
  var r5Row = (bounds.VUNG_5 && bounds.VUNG_5.start > 0) ? bounds.VUNG_5.start : 252;
  var r6Row = (bounds.VUNG_6 && bounds.VUNG_6.start > 0) ? bounds.VUNG_6.start : 255;
  var r7Row = (bounds.VUNG_7 && bounds.VUNG_7.start > 0) ? bounds.VUNG_7.start : 258;

  var r5 = vals[r5Row - 1] || [];
  var r6 = vals[r6Row - 1] || [];
  var r7 = vals[r7Row - 1] || [];

  var v5 = [
    {
      tenMon: "5. Coi thi",
      rowNum: r5Row,
      hasSummer: true,
      hocKy1: safeNum_(r5[12]),
      hocKy2: safeNum_(r5[13]),
      hocKyHe: safeNum_(r5[14]),
      quyChuan: Number((safeNum_(r5[12]) + safeNum_(r5[13]) + safeNum_(r5[14])).toFixed(2))
    },
    {
      tenMon: "6. Sinh hoạt khoa, tổ bộ môn",
      rowNum: r6Row,
      hasSummer: false,
      hocKy1: safeNum_(r6[12]),
      hocKy2: safeNum_(r6[13]),
      hocKyHe: 0,
      quyChuan: Number((safeNum_(r6[12]) + safeNum_(r6[13])).toFixed(2))
    },
    {
      tenMon: "7. Cố vấn học tập",
      rowNum: r7Row,
      hasSummer: false,
      hocKy1: safeNum_(r7[12]),
      hocKy2: safeNum_(r7[13]),
      hocKyHe: 0,
      quyChuan: Number((safeNum_(r7[12]) + safeNum_(r7[13])).toFixed(2))
    }
  ];

  // Vùng 6: Mục 8 Hoạt động khoa học (Dòng 262..265, Cột N - Ảnh 4) -> Khớp 100% với renderZone6Cards(items)
  var sciStartRow = (bounds.VUNG_8 && bounds.VUNG_8.start > 0) ? bounds.VUNG_8.start : 262;
  var defaultSciLabels = [
    "Đề tài NCKH",
    "Hướng dẫn sinh viên NCKH",
    "Hoạt động khác (ghi rõ nếu được qui chuẩn theo qui định):",
    ""
  ];
  var v6 = [];
  for (var sciIdx = 0; sciIdx < 4; sciIdx++) {
    var curRow = sciStartRow + sciIdx;
    var rowDisp = disp[curRow - 1] || [];
    var rowVal = vals[curRow - 1] || [];
    var titleText = String(rowDisp[1] || defaultSciLabels[sciIdx] || "").trim();
    var cotNVal = safeNum_(rowVal[13]); // Cột N (index 13)
    v6.push({
      stt: sciIdx + 1,
      rowNum: curRow,
      cellN: "N" + curRow,
      editableTitle: (sciIdx >= 2),
      tenMon: titleText,
      noiDung: titleText,
      cotN: cotNVal,
      soGio: cotNVal,
      quyChuan: cotNVal
    });
  }

  var canViewSheetLink = Boolean(user && (user.isAdmin || user.isManager));
  return {
    success: true,
    maGV: maGV,
    hoTen: teacherInfo.hoTen,
    isLocked: effectiveLocked,
    isIndividualLocked: isIndividualLocked,
    isMasterLocked: isMasterLocked,
    fileUrl: canViewSheetLink ? effectiveFileUrl : "",
    sourceType: "FILE_THONG_KE_COT_T",
    sourceFileName: opened.fileName,
    sheetUsedName: sheet.getName(),
    zones: { v1: v1, v2: v2, v3: v3, v4: v4, v5: v5, v6: v6 },
    debugLogs: debugLogs
  };
}

// ============================================================================
// [ENDPOINT 2] handleSaveTeacherDetails(user, payload)
// ============================================================================
function handleSaveTeacherDetails(user, payload) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    throw new Error("Hệ thống đang bận lưu dữ liệu khác, vui lòng thử lại sau vài giây.");
  }

  try {
    var params = payload || {};
    var maGV = String(params.maGV || (user && user.maGV) || "").trim().toUpperCase();
    if (!maGV) throw new Error("Thiếu mã giảng viên (maGV).");

    var cfgObj = loadFormRulesFromMasterConfig_();
    var teacherInfo = findTeacherInfo_(maGV);
    var fileUrl = String(params.fileUrl || teacherInfo.fileUrl || "").trim();
    if (!fileUrl) throw new Error("Giảng viên [" + maGV + "] chưa có link File thống kê cá nhân.");

    var opened = openTeacherPersonalSheet_(fileUrl, maGV, teacherInfo.hoTen);
    var sheet = opened.sheet;

    var lastRow = Math.max(sheet.getLastRow(), 280);
    var lastCol = Math.max(sheet.getLastColumn(), 18);
    var fullRange = sheet.getRange(1, 1, lastRow, lastCol);
    var disp = fullRange.getDisplayValues();
    var forms = fullRange.getFormulas();
    var bounds = resolveZoneBoundsByConfig_(disp, cfgObj);

    var zones = params.zones || {};
    var v1 = Array.isArray(zones.v1) ? zones.v1 : [];
    var v2 = Array.isArray(zones.v2) ? zones.v2 : [];
    var v3 = Array.isArray(zones.v3) ? zones.v3 : [];
    var v4 = Array.isArray(zones.v4) ? zones.v4 : [];
    var v5 = Array.isArray(zones.v5) ? zones.v5 : [];
    var v6 = Array.isArray(zones.v6) ? zones.v6 : [];

    function writeZoneSafely(zKey, items, mapBuilderFn) {
      var b = bounds[zKey];
      if (!b || b.start <= 0 || b.capacity <= 0) return;

      var cols = getZoneColumnSpec_(zKey);
      var cap = b.capacity;
      var sampleFormulas = forms[b.start - 1] || [];

      // Chỉ ghi các cột nhập liệu từ B(2) đến L(12);
      // TUYỆT ĐỐI KHÓA cột D(4 - Mã ghép) và mọi cột có công thức "=" (cột E VLOOKUP, cột M..O QUI CHUẨN)
      var colMatrices = {};
      for (var c1 = 2; c1 <= 12; c1++) {
        if (c1 === 4) continue; // Khóa cột D (BIO101)
        if (String(sampleFormulas[c1 - 1] || "").trim().indexOf("=") === 0) continue;
        colMatrices[c1] = [];
      }

      for (var i = 0; i < cap; i++) {
        var rowObj = (i < items.length) ? mapBuilderFn(items[i], i + 1, cols) : {};
        for (var k in colMatrices) {
          var colNum = Number(k);
          colMatrices[k].push([rowObj[colNum] !== undefined ? rowObj[colNum] : ""]);
        }
      }

      for (var writeCol in colMatrices) {
        sheet.getRange(b.start, Number(writeCol), cap, 1).setValues(colMatrices[writeCol]);
      }
    }

    // Vùng 1: B=Mã, C=Số hiệu, F=Khối lớp, G=Loại hình, H=Học kỳ, I=Số SV, J=Hệ số lớp, K=Hệ số môn, L=Giờ giảng
    writeZoneSafely("VUNG_1", v1, function(it, stt, cols) {
      var m = {};
      m[cols.maChu] = String(it.maChu || "").trim().toUpperCase();
      m[cols.maSo] = String(it.maSo || "").trim();
      m[cols.tenMon] = it.tenMon || it.tenHocPhan || "";
      m[cols.khoiLop] = it.khoiLop || "";
      m[cols.loaiLop] = it.loaiLop || "";
      m[cols.hocKy] = it.hocKy || "";
      m[cols.soSV] = Number(it.soSV || 0);
      m[cols.heSoLop] = Number(it.heSoLop || 1);
      m[cols.heSoMon] = Number(it.heSoMon || 1);
      m[cols.soGio] = Number(it.soGio || 0);
      return m;
    });

    // Vùng 2: B=Mã, C=Số hiệu, F=Khối lớp, G=Loại hình, H=Học kỳ, I=Số TC, J=Đơn vị tính, K=Số lượng, L=Hệ số trung bình
    writeZoneSafely("VUNG_2", v2, function(it, stt, cols) {
      var m = {};
      m[cols.maChu] = String(it.maChu || "").trim().toUpperCase();
      m[cols.maSo] = String(it.maSo || "").trim();
      m[cols.tenMon] = it.tenMon || it.tenHocPhan || "";
      m[cols.khoiLop] = it.khoiLop || "";
      m[cols.loaiLop] = it.loaiLop || "";
      m[cols.hocKy] = it.hocKy || "";
      if (it.soTC !== undefined) m[cols.soTC] = Number(it.soTC || 0);
      m[cols.donViTinh] = it.donViTinh || "Giờ";
      m[cols.soLuong] = Number(it.soLuong !== undefined ? it.soLuong : (it.soLuongHD || 0));
      m[cols.heSo] = Number(it.heSo || 1);
      return m;
    });

    // Vùng 3: B=Mã, C=Số hiệu, F=Khối lớp, G=Loại hình, H=Học kỳ, I=Lần thi, J=Đơn vị tính ("Bài"), K=Số lượng, L=Hệ số
    writeZoneSafely("VUNG_3", v3, function(it, stt, cols) {
      var m = {};
      m[cols.maChu] = String(it.maChu || "").trim().toUpperCase();
      m[cols.maSo] = String(it.maSo || "").trim();
      m[cols.tenMon] = it.tenMon || it.tenHocPhan || "";
      m[cols.khoiLop] = it.khoiLop || "";
      m[cols.loaiLop] = it.loaiLop || "";
      m[cols.hocKy] = it.hocKy || "";
      m[cols.lanThi] = it.lanThi || "1";
      m[cols.donViTinh] = it.donViTinh || "Bài";
      m[cols.soLuong] = Number(it.soLuong !== undefined ? it.soLuong : (it.soBaiCham || 0));
      m[cols.heSo] = Number(it.heSo || 0.04);
      return m;
    });

    // Vùng 4: B=Mã, C=Số hiệu, F=Khối lớp, G=Loại hình, H=Học kỳ, I=Lần thi, J=Đvt ("Đề"), K=Số lượng (Số đề), L=Hệ số
    writeZoneSafely("VUNG_4", v4, function(it, stt, cols) {
      var m = {};
      m[cols.maChu] = String(it.maChu || "").trim().toUpperCase();
      m[cols.maSo] = String(it.maSo || "").trim();
      m[cols.tenMon] = it.tenMon || it.tenHocPhan || "";
      m[cols.khoiLop] = it.khoiLop || "";
      m[cols.loaiLop] = it.loaiLop || "";
      m[cols.hocKy] = it.hocKy || "";
      m[cols.lanThi] = it.lanThi || "1";
      m[cols.donViTinh] = it.donViTinh || "Đề";
      m[cols.soDe] = Number(it.soDe !== undefined ? it.soDe : (it.soLuong || 0));
      m[cols.heSo] = Number(it.heSo || 0.8);
      return m;
    });

    // Ghi Vùng 5 (Dòng 252, 255, 258 -> Cột M, N, O)
    var r5Row = (bounds.VUNG_5 && bounds.VUNG_5.start > 0) ? bounds.VUNG_5.start : 252;
    var r6Row = (bounds.VUNG_6 && bounds.VUNG_6.start > 0) ? bounds.VUNG_6.start : 255;
    var r7Row = (bounds.VUNG_7 && bounds.VUNG_7.start > 0) ? bounds.VUNG_7.start : 258;

    if (v5.length >= 1) {
      sheet.getRange(r5Row, 13, 1, 3).setValues([[
        Number(v5[0].hocKy1 || 0), Number(v5[0].hocKy2 || 0), Number(v5[0].hocKyHe || 0)
      ]]);
    }
    if (v5.length >= 2) {
      sheet.getRange(r6Row, 13, 1, 2).setValues([[
        Number(v5[1].hocKy1 || 0), Number(v5[1].hocKy2 || 0)
      ]]);
    }
    if (v5.length >= 3) {
      sheet.getRange(r7Row, 13, 1, 2).setValues([[
        Number(v5[2].hocKy1 || 0), Number(v5[2].hocKy2 || 0)
      ]]);
    }

    // Ghi Vùng 6 (Mục 8 Hoạt động khoa học -> Dòng 262..265, Cột N=14, và tên hoạt động dòng 264..265 ở Cột B=2)
    var sciStartRow = (bounds.VUNG_8 && bounds.VUNG_8.start > 0) ? bounds.VUNG_8.start : 262;
    if (v6.length > 0) {
      var colNValues = [];
      for (var j = 0; j < 4; j++) {
        var rowObj = v6[j] || {};
        colNValues.push([Number(rowObj.cotN !== undefined ? rowObj.cotN : (rowObj.quyChuan || 0))]);
        if (j >= 2 && rowObj.tenMon !== undefined) {
          sheet.getRange(sciStartRow + j, 2).setValue(String(rowObj.tenMon || "").trim());
        }
      }
      sheet.getRange(sciStartRow, 14, 4, 1).setValues(colNValues);
    }

    SpreadsheetApp.flush();

    var grandTotal = 0;
    if (cfgObj.totalCellRef) {
      grandTotal = safeNum_(sheet.getRange(cfgObj.totalCellRef).getValue());
    }
    if (!grandTotal) {
      var sumFn = function(arr) { return arr.reduce(function(acc, x) { return acc + Number(x.quyChuan || 0); }, 0); };
      grandTotal = sumFn(v1) + sumFn(v2) + sumFn(v3) + sumFn(v4) + sumFn(v5) + sumFn(v6);
    }
    grandTotal = Number(grandTotal.toFixed(2));

    return {
      success: true,
      message: "Đã cập nhật chính xác sheet [" + sheet.getName() + "] (" + grandTotal.toFixed(2) + " giờ).",
      totalQuyChuan: grandTotal
    };
  } finally {
    lock.releaseLock();
  }
}

// ============================================================================
// [ENDPOINT 3] getAllTkbClasses(payload) - NẠP DANH MỤC TKB TỪ MASTER
// ============================================================================
function getAllTkbClasses(payload) {
  var ssMaster = getMasterSpreadsheet_();
  var tkbSheet = ssMaster.getSheetByName(APP_CFG.SHEET_TKB || "TKB");
  if (!tkbSheet) return { success: true, classes: [] };

  var lastRow = tkbSheet.getLastRow();
  if (lastRow < 2) return { success: true, classes: [] };

  var c = APP_CFG.TKB_COLS;
  var values = tkbSheet.getRange(2, 1, lastRow - 1, Math.min(tkbSheet.getLastColumn(), 30)).getValues();
  var classes = [];

  for (var r = 0; r < values.length; r++) {
    var row = values[r];
    var maChu = String(row[c.MA_CHU - 1] || "").trim().toUpperCase();
    var maSo = String(row[c.MA_SO - 1] || "").trim();
    if (!maChu && !maSo) continue;

    classes.push({
      hocKy: String(row[c.HOC_KY - 1] || "1").trim(),
      maChu: maChu,
      maSo: maSo,
      tenMon: String(row[c.TEN_MON - 1] || "").trim(),
      soTC: Number(row[c.SO_TC - 1] || 0),
      khoiLop: String(row[c.KHOI_LOP - 1] || "").trim(),
      loaiLop: String(row[c.LOAI_LOP - 1] || "").trim(),
      soSV: Number(row[c.SO_SV - 1] || 0),
      soGio: Number(row[c.SO_GIO - 1] || 0),
      heSoLop: 1,
      heSoMon: Number(row[c.HE_SO - 1] || 1) || 1
    });
  }

  return { success: true, classes: classes, total: classes.length };
}

function handleGetCompressedTkbCatalog() {
  return getAllTkbClasses({});
}