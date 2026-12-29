// ============================================================================
// 04_Courses_DMHP.gs - PHÂN CÔNG LỚP HỌC PHẦN & DANH MỤC HỌC PHẦN (DM_HOC_PHAN)
// ============================================================================

function handleGetAccessibleClasses(user) {
  assertCanManageCourse(user);
  const ss = getMasterSpreadsheet();
  const tkb = ss.getSheetByName(APP_CFG.SHEET_TKB);
  if (!tkb) return { success: false, message: "Không tìm thấy sheet TKB!" };

  const lastRow = tkb.getLastRow();
  if (lastRow < 2) return { success: true, classes: [] };

  const vals = tkb.getRange(2, 1, lastRow - 1, APP_CFG.TKB_COLS.HE_SO).getValues();
  const c = APP_CFG.TKB_COLS;
  const classes = [];

  for (let i = 0; i < vals.length; i++) {
    const r = vals[i];
    if (!r[c.MA_CHU - 1] && !r[c.MA_SO - 1]) continue;
    classes.push({
      tkbRowIndex: i + 2,
      hocKy: String(r[c.HOC_KY - 1] || ""),
      maChu: String(r[c.MA_CHU - 1] || ""),
      maSo: String(r[c.MA_SO - 1] || ""),
      tenMon: String(r[c.TEN_MON - 1] || ""),
      khoiLop: String(r[c.KHOI_LOP - 1] || ""),
      loaiLop: String(r[c.LOAI_LOP - 1] || ""),
      maGV: String(r[c.MA_GV - 1] || ""),
      tenGV: String(r[c.TEN_GV - 1] || "")
    });
  }
  return { success: true, classes: classes };
}

function handleUpdateClassAssignment(user, payload) {
  assertCanManageCourse(user);
  const rowIndex = Number(payload.tkbRowIndex);
  const newMaGV = String(payload.newMaGV || "").trim();
  const newTenGV = String(payload.newTenGV || "").trim();
  if (!rowIndex || rowIndex < 2) {
    return { success: false, message: "Dòng lớp học phần không hợp lệ." };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getMasterSpreadsheet();
    const tkb = ss.getSheetByName(APP_CFG.SHEET_TKB);
    const c = APP_CFG.TKB_COLS;

    tkb.getRange(rowIndex, c.MA_GV).setValue(newMaGV);
    if (newTenGV) {
      tkb.getRange(rowIndex, c.TEN_GV).setValue(newTenGV);
    }
    tkb.getRange(rowIndex, c.LOG_UPDATE).setValue("Phân công bởi " + user.maGV + " lúc " + new Date().toLocaleString("vi-VN"));

    return { success: true, message: "Đã cập nhật giảng viên cho lớp học phần!" };
  } finally {
    lock.releaseLock();
  }
}

function handleGetDmHocPhan(user) {
  assertCanManageCourse(user);
  const ss = getMasterSpreadsheet();
  const sheet = ss.getSheetByName(APP_CFG.SHEET_DMHP);
  if (!sheet) return { success: false, message: "Không tìm thấy sheet DM_HOC_PHAN!" };

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return { success: true, courses: [] };

  const vals = sheet.getRange(2, 1, lastRow - 1, 18).getValues();
  const c = APP_CFG.DMHP_COLS;
  const types = APP_CFG.DMHP_TYPES;
  const courses = [];

  for (let i = 0; i < vals.length; i++) {
    const r = vals[i];
    const maChu = String(r[c.MA_CHU - 1] || "").trim();
    const maSo = String(r[c.MA_SO - 1] || "").trim();
    if (!maChu && !maSo) continue;

    const coefficients = {};
    types.forEach((t, idx) => {
      const val = r[c.COEF_START - 1 + idx];
      if (val !== "" && val !== null && !isNaN(val)) {
        coefficients[t] = Number(val);
      }
    });

    courses.push({
      rowIndex: i + 2,
      maChu: maChu,
      maSo: maSo,
      tenHP: String(r[c.TEN_HP - 1] || "").trim(),
      boMonQL: String(r[c.BO_MON_QL - 1] || "").trim(),
      khoaQL: String(r[c.KHOA_QL - 1] || "").trim(),
      maGhep: String(r[c.MA_GHEP - 1] || (maChu + maSo)).trim(),
      soTC: Number(r[c.SO_TC - 1] || 0),
      coefficients: coefficients,
      gioDayMax: r[c.GIO_DAY_MAX - 1] || "",
      gioThMax: r[c.GIO_TH_MAX - 1] || "",
      boMon: String(r[c.BO_MON - 1] || "").trim()
    });
  }

  return { success: true, courses: courses };
}

function handleUpdateDmHocPhan(user, payload) {
  assertCanManageCourse(user);
  const rowIndex = Number(payload.rowIndex);
  if (!rowIndex || rowIndex < 2) {
    return { success: false, message: "Vị trí dòng học phần không hợp lệ." };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = getMasterSpreadsheet();
    const sheet = ss.getSheetByName(APP_CFG.SHEET_DMHP);
    const c = APP_CFG.DMHP_COLS;
    const types = APP_CFG.DMHP_TYPES;
    const coefs = payload.coefficients || {};

    const coefRow = types.map(t => (coefs[t] !== undefined && coefs[t] !== "") ? Number(coefs[t]) : "");
    sheet.getRange(rowIndex, c.COEF_START, 1, types.length).setValues([coefRow]);

    return { success: true, message: "Đã lưu hệ số học phần!" };
  } finally {
    lock.releaseLock();
  }
}