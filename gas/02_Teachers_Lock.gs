// ============================================================================
// 02_Teachers_Lock.gs - DANH SÁCH GIẢNG VIÊN, KHÓA MASTER & KHÓA CÁ NHÂN
// ============================================================================

function getTeacherConfigMap() {
  const accounts = loadAccountsFromSetDtu();
  const map = {};

  // 1. Nạp trước từ DS_GV (Cột I: ID file, Cột Q: Tổng giờ quy chuẩn)
  accounts.forEach(acc => {
    const key = acc.maGV.toUpperCase();
    map[key] = {
      dsGvRowIndex: acc.rowIndex,
      configRowIndex: null,
      fileUrl: acc.fileId ? ("https://docs.google.com/spreadsheets/d/" + acc.fileId + "/edit") : "",
      fileId: acc.fileId || "",
      isLocked: false,
      gioQuyChuan: Number(acc.gioQuyChuan || 0)
    };
  });

  // 2. Bổ sung trạng thái khóa (và link dự phòng nếu có) từ sheet CONFIG (M2:P...)
  const ss = getMasterSpreadsheet();
  const cfgSheet = ss.getSheetByName(APP_CFG.SHEET_CONFIG);
  if (cfgSheet && cfgSheet.getLastRow() >= 2) {
    const range = cfgSheet.getRange(2, 13, cfgSheet.getLastRow() - 1, 4).getValues();
    for (let i = 0; i < range.length; i++) {
      const maGV = String(range[i][0] || "").trim().toUpperCase();
      if (!maGV) continue;
      const rawLink = String(range[i][1] || "").trim();
      const idMatch = rawLink.match(/[-\w]{25,}/);
      const isLocked = range[i][2] === true || String(range[i][2]).toUpperCase() === "TRUE" || String(range[i][2]).toUpperCase() === "LOCK";

      if (!map[maGV]) {
        map[maGV] = {
          dsGvRowIndex: null,
          configRowIndex: i + 2,
          fileUrl: rawLink,
          fileId: idMatch ? idMatch[0] : "",
          isLocked: isLocked,
          gioQuyChuan: Number(range[i][3] || 0)
        };
      } else {
        map[maGV].configRowIndex = i + 2;
        map[maGV].isLocked = isLocked;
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
  const setDtuAccounts = loadAccountsFromSetDtu();
  const cfgMap = getTeacherConfigMap();

  let filtered = setDtuAccounts;
  if (!user.isAdmin) {
    if (user.isManager) {
      filtered = setDtuAccounts.filter(a =>
        (user.boMon && a.boMon === user.boMon) ||
        (user.khoa && a.khoa === user.khoa) ||
        a.maGV.toUpperCase() === user.maGV.toUpperCase()
      );
    } else {
      filtered = setDtuAccounts.filter(a => a.maGV.toUpperCase() === user.maGV.toUpperCase());
    }
  }

  const teachers = filtered.map(a => {
    const extra = cfgMap[a.maGV.toUpperCase()] || {};
    return {
      maGV: a.maGV,
      hoTen: a.hoTen,
      khoa: a.khoa,
      boMon: a.boMon,
      role: a.role,
      isLocked: Boolean(extra.isLocked),
      gioQuyChuan: Number(extra.gioQuyChuan || a.gioQuyChuan || 0),
      fileUrl: extra.fileUrl || ""
    };
  });

  return { success: true, teachers: teachers };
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
    return { success: true, isLocked: isLocked, message: "Đã cập nhật trạng thái khóa cho " + maGV };
  } finally {
    lock.releaseLock();
  }
}