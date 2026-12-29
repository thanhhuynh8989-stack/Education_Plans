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

function handlePreviewPersonalReport(user, payload) {
  const maGV = String(payload.maGV || user.maGV).trim().toUpperCase();
  assertCanAccessTeacher(user, maGV);
  const cfgMap = getTeacherConfigMap();
  const entry = cfgMap[maGV];
  if (!entry || !entry.fileId) {
    return { success: false, message: "Chưa tìm thấy file bảng kê cá nhân của " + maGV };
  }

  return {
    success: true,
    fileId: entry.fileId,
    sheetUrl: "https://docs.google.com/spreadsheets/d/" + entry.fileId + "/edit",
    xlsxExportUrl: "https://docs.google.com/spreadsheets/d/" + entry.fileId + "/export?format=xlsx",
    pdfExportUrl: "https://docs.google.com/spreadsheets/d/" + entry.fileId + "/export?format=pdf"
  };
}