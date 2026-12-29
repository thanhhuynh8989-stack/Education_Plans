// ============================================================================
// 02_Teachers_Lock.gs - DANH SÁCH GIẢNG VIÊN, KHÓA MASTER & KHÓA CÁ NHÂN
// ============================================================================

function getTeacherConfigMap(preloadedAccounts, preloadedCfgSnap) {
  const accounts = preloadedAccounts || loadAccountsFromSetDtu();
  const map = {};

  // 1. Nạp trước từ DS_GV (Cột T: File thống kê, Cột Q: Tổng giờ quy chuẩn, Cột X: Trạng thái, Cột Z: Khóa)
  accounts.forEach(acc => {
    const key = acc.maGV.toUpperCase();
    map[key] = {
      dsGvRowIndex: acc.rowIndex,
      configRowIndex: null,
      fileUrl: acc.fileUrl || (acc.fileId ? ("https://docs.google.com/spreadsheets/d/" + acc.fileId + "/edit") : ""),
      fileId: acc.fileId || "",
      isLocked: Boolean(acc.isLockedDsGv),
      trangThai: acc.trangThai || "",
      gioQuyChuan: Number(acc.gioQuyChuan || 0)
    };
  });

  // 2. Bổ sung trạng thái khóa (và link dự phòng nếu có) từ sheet CONFIG (M2:P...)
  if (preloadedCfgSnap && preloadedCfgSnap.teacherMap) {
    Object.keys(preloadedCfgSnap.teacherMap).forEach(normKey => {
      const cfg = preloadedCfgSnap.teacherMap[normKey];
      // Tìm key tương ứng trong map (so khớp theo normalizeMaGV_)
      const matchedKey = Object.keys(map).find(k => normalizeMaGV_(k) === normKey) || normKey.toUpperCase();
      if (!map[matchedKey]) {
        map[matchedKey] = {
          dsGvRowIndex: null,
          configRowIndex: cfg.rowIndex,
          fileUrl: cfg.fileUrl || "",
          fileId: cfg.fileId || "",
          isLocked: Boolean(cfg.isLocked),
          trangThai: "",
          gioQuyChuan: Number(cfg.gioQuyChuan || 0)
        };
      } else {
        map[matchedKey].configRowIndex = cfg.rowIndex;
        map[matchedKey].isLocked = Boolean(map[matchedKey].isLocked || cfg.isLocked);
        if (!map[matchedKey].fileId && cfg.fileId) {
          map[matchedKey].fileId = cfg.fileId;
          map[matchedKey].fileUrl = cfg.fileUrl;
        }
      }
    });
    return map;
  }

  const ss = getMasterSpreadsheet();
  const cfgSheet = ss.getSheetByName(APP_CFG.SHEET_CONFIG);
  if (cfgSheet && cfgSheet.getLastRow() >= 2) {
    const range = cfgSheet.getRange(2, 13, cfgSheet.getLastRow() - 1, 4).getValues();
    for (let i = 0; i < range.length; i++) {
      const maGV = String(range[i][0] || "").trim().toUpperCase();
      if (!maGV) continue;
      const rawLink = String(range[i][1] || "").trim();
      const idMatch = rawLink.match(/[-\w]{25,}/);
      const isLockedCfg = range[i][2] === true || String(range[i][2]).toUpperCase() === "TRUE" || String(range[i][2]).toUpperCase() === "LOCK";

      if (!map[maGV]) {
        map[maGV] = {
          dsGvRowIndex: null,
          configRowIndex: i + 2,
          fileUrl: rawLink,
          fileId: idMatch ? idMatch[0] : "",
          isLocked: isLockedCfg,
          trangThai: "",
          gioQuyChuan: Number(range[i][3] || 0)
        };
      } else {
        map[maGV].configRowIndex = i + 2;
        map[maGV].isLocked = Boolean(map[maGV].isLocked || isLockedCfg);
        if (!map[maGV].fileId && idMatch) {
          map[maGV].fileId = idMatch[0];
          map[maGV].fileUrl = rawLink;
        }
      }
    }
  }
  return map;
}

function handleGetAccessibleTeachers(user) {
  // Đọc DS_GV đúng 1 lần và MASTER!CONFIG đúng 1 lần (trước đây đọc 6 lần gây chậm/timeout trên mạng di động!)
  const setDtuAccounts = loadAccountsFromSetDtu();
  const ssMaster = getMasterSpreadsheet();
  const cfgSheet = ssMaster.getSheetByName(APP_CFG.SHEET_CONFIG);
  const cfgSnap = readMasterConfigSnapshot_(cfgSheet);
  const cfgMap = getTeacherConfigMap(setDtuAccounts, cfgSnap);

  const scope = user.roleScope || resolveRoleScope_(user.kyHieuCV, user.chucVu, user.role);
  const userMaUpper = String(user.maGV || "").trim().toUpperCase();
  const userKhoa = String(user.khoa || "").trim();
  const userBoMon = String(user.boMon || "").trim();

  let filtered = setDtuAccounts;
  if (scope === "ADMIN" || scope === "SCHOOL" || user.isAdmin) {
    filtered = setDtuAccounts;
  } else if (scope === "FACULTY") {
    filtered = setDtuAccounts.filter(a =>
      (userKhoa && String(a.khoa || "").trim() === userKhoa) ||
      a.maGV.toUpperCase() === userMaUpper
    );
  } else if (scope === "DEPT") {
    filtered = setDtuAccounts.filter(a =>
      (userBoMon && String(a.boMon || "").trim() === userBoMon) ||
      (!userBoMon && userKhoa && String(a.khoa || "").trim() === userKhoa) ||
      a.maGV.toUpperCase() === userMaUpper
    );
  } else {
    filtered = setDtuAccounts.filter(a => a.maGV.toUpperCase() === userMaUpper);
  }

  const canViewSheetLink = Boolean(user && (user.isAdmin || user.isManager));
  const teachers = filtered.map(a => {
    const extra = cfgMap[a.maGV.toUpperCase()] || {};
    return {
      maGV: a.maGV,
      hoTen: a.hoTen,
      khoa: a.khoa,
      boMon: a.boMon,
      role: a.role,
      isLocked: Boolean(extra.isLocked),
      trangThai: extra.trangThai || a.trangThai || "",
      gioQuyChuan: Number(extra.gioQuyChuan || a.gioQuyChuan || 0),
      fileUrl: canViewSheetLink ? (extra.fileUrl || "") : ""
    };
  });

  return {
    success: true,
    isMasterLocked: Boolean(cfgSnap.isMasterLocked),
    roleScope: scope,
    teachers: teachers
  };
}

function handleGetMasterLockStatus() {
  const ss = getMasterSpreadsheet();
  const cfgSheet = ss.getSheetByName(APP_CFG.SHEET_CONFIG);
  if (!cfgSheet) return { success: true, isLocked: false };
  const val = cfgSheet.getRange(APP_CFG.CONFIG_CELLS.MASTER_LOCK).getValue();
  const isLocked = val === true || String(val).toUpperCase() === "TRUE";
  return { success: true, isLocked: isLocked };
}

function handleToggleMasterLock(user, payload) {
  assertAdmin(user);
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getMasterSpreadsheet();
    const cfgSheet = ss.getSheetByName(APP_CFG.SHEET_CONFIG);
    const nextState = Boolean(payload.isLocked);
    cfgSheet.getRange(APP_CFG.CONFIG_CELLS.MASTER_LOCK).setValue(nextState);

    const lastRow = cfgSheet.getLastRow();
    if (lastRow >= 2) {
      const mVals = cfgSheet.getRange(2, 13, lastRow - 1, 1).getValues();
      const oRange = cfgSheet.getRange(2, 15, lastRow - 1, 1);
      const oVals = oRange.getValues();
      for (let i = 0; i < mVals.length; i++) {
        if (String(mVals[i][0] || "").trim() !== "") {
          oVals[i][0] = nextState;
        }
      }
      oRange.setValues(oVals);
    }

    // Đồng bộ luôn cột Z (Khóa cá nhân) trên DS_GV khi mở/khóa toàn hệ thống
    try {
      const dsSs = getSetDtuSpreadsheet();
      const dsSheet = dsSs.getSheetByName(APP_CFG.SHEET_DS_GV) || dsSs.getSheets()[0];
      if (dsSheet && dsSheet.getLastRow() >= 2) {
        const dsCount = dsSheet.getLastRow() - 1;
        const dsMa = dsSheet.getRange(2, 1, dsCount, 1).getValues();
        const dsLockRange = dsSheet.getRange(2, 26, dsCount, 1);
        const dsLockVals = dsLockRange.getValues();
        for (let j = 0; j < dsMa.length; j++) {
          if (String(dsMa[j][0] || "").trim() !== "") {
            dsLockVals[j][0] = nextState ? "LOCK" : "";
          }
        }
        dsLockRange.setValues(dsLockVals);
      }
    } catch (syncErr) {
      Logger.log("⚠️ Không đồng bộ được cột Z DS_GV khi toggleMasterLock: " + syncErr.message);
    }

    return {
      success: true,
      isLocked: nextState,
      message: nextState ? "Đã KHÓA toàn bộ hệ thống!" : "Đã MỞ KHÓA toàn bộ hệ thống!"
    };
  } finally {
    lock.releaseLock();
  }
}

function handleToggleTeacherLock(user, payload) {
  assertCanManageCourse(user);
  const maGV = String(payload.maGV || "").trim().toUpperCase();
  const isLocked = Boolean(payload.isLocked);

  const masterStatus = handleGetMasterLockStatus();
  if (masterStatus.isLocked && !isLocked && !user.isAdmin) {
    return { success: false, message: "Admin đang khóa toàn hệ thống (B24=TRUE). Không thể mở khóa cá nhân!" };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getMasterSpreadsheet();
    const cfgSheet = ss.getSheetByName(APP_CFG.SHEET_CONFIG);
    const cfgMap = getTeacherConfigMap();
    const entry = cfgMap[maGV];
    if (!entry) {
      return { success: false, message: "Không tìm thấy giảng viên " + maGV };
    }

    if (entry.configRowIndex) {
      cfgSheet.getRange(entry.configRowIndex, 15).setValue(isLocked);
    } else {
      // Tự động thêm dòng vào CONFIG (M:P) nếu giảng viên mới có trên DS_GV nhưng chưa có trên CONFIG
      const nextRow = Math.max(2, cfgSheet.getLastRow() + 1);
      cfgSheet.getRange(nextRow, 13, 1, 4).setValues([[maGV, entry.fileUrl, isLocked, entry.gioQuyChuan]]);
    }

    // Đồng bộ luôn cột Z (Khóa cá nhân) trên DS_GV
    if (entry.dsGvRowIndex) {
      try {
        const dsSs = getSetDtuSpreadsheet();
        const dsSheet = dsSs.getSheetByName(APP_CFG.SHEET_DS_GV) || dsSs.getSheets()[0];
        if (dsSheet) {
          dsSheet.getRange(entry.dsGvRowIndex, 26).setValue(isLocked ? "LOCK" : "");
        }
      } catch (dsErr) {
        Logger.log("⚠️ Không cập nhật được cột Z DS_GV cho " + maGV + ": " + dsErr.message);
      }
    }

    return { success: true, isLocked: isLocked, message: "Đã cập nhật trạng thái khóa cho " + maGV };
  } finally {
    lock.releaseLock();
  }
}