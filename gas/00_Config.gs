// ============================================================================
// 00_Config.gs - CẤU HÌNH HỆ THỐNG, SCHEMA CỘT MASTER & KẾT NỐI SET@DTU
// ============================================================================
const APP_CFG = {
  // ⚠️ ĐIỀN ID FILE GOOGLE SHEET MASTER KHỐI LƯỢNG (CHỨA TKB, DM_HOC_PHAN, CONFIG) VÀO ĐÂY:
  MASTER_SPREADSHEET_ID: "1zOfTaYIQQnPDcacVAl9mHOJQuU2kacqtKhIN4eMrUHs",

  // ⚠️ ĐIỀN ID FILE GOOGLE SHEET CHÍNH CỦA APP SET@DTU (CHỨA SHEET DS_GV) VÀO ĐÂY:
  SET_DTU_SPREADSHEET_ID: "1aOZ1wg6s1COtCTZAMEag_DWb_r7c63sZ8zMiekx_Bg8",
  SHEET_DS_GV: "DS_GV",

  // Tên các sheet trong Master Khối lượng
  SHEET_TKB: "TKB",
  SHEET_DMHP: "DM_HOC_PHAN",
  SHEET_CONFIG: "CONFIG",

  // Cấu hình bảo mật & SSO
  SSO_SHARED_SECRET: PropertiesService.getScriptProperties().getProperty("SSO_SHARED_SECRET") || "TKB_AppA_AppB_SecretKey_2026@Secure!",
  SSO_TOLERANCE_SECONDS: 300, // 5 phút
  SESSION_TTL_SECONDS: 28800, // 8 tiếng
  MAX_LOGIN_ATTEMPTS: 5,
  LOCKOUT_SECONDS: 900,       // 15 phút

  // Cấu trúc cột chuẩn trên TKB Tổng (1-based index: A=1 .. AJ=36)
  TKB_COLS: {
    HOC_KY: 1,        // A
    MA_CHU: 2,        // B
    MA_SO: 3,         // C
    TEN_MON: 4,       // D
    SO_TC: 5,         // E
    KHOI_LOP: 6,      // F
    LOAI_LOP: 7,      // G
    MA_GV: 8,         // H
    TEN_GV: 9,        // I
    SO_GIO: 10,       // J
    SO_SV: 11,        // K
    HE_SO: 29,        // AC (Cột 29)
    LOG_UPDATE: 36    // AJ (Cột 36)
  },

  // Cấu trúc cột trên DM_HOC_PHAN (A=1 .. Q=17)
  DMHP_COLS: {
    MA_CHU: 1,        // A
    MA_SO: 2,         // B
    TEN_HP: 3,        // C
    BO_MON_QL: 4,     // D
    KHOA_QL: 5,       // E
    MA_GHEP: 6,       // F
    SO_TC: 7,         // G
    COEF_START: 8,    // H (LEC) -> N (STD)
    GIO_DAY_MAX: 15,  // O
    GIO_TH_MAX: 16,   // P
    BO_MON: 17        // Q
  },
  DMHP_TYPES: ["LEC", "LAB", "DIS", "WOR", "PRJ", "INT", "STD"],

  // Các ô cố định trên sheet CONFIG
  CONFIG_CELLS: {
    MASTER_LOCK: "B24",
    HE_SO_COL_REF: "T9",
    TONG_GIO_REF: "AK4",
    TEACHER_TABLE_RANGE: "M2:P500"
  }
};

function getMasterSpreadsheet() {
  if (!APP_CFG.MASTER_SPREADSHEET_ID || APP_CFG.MASTER_SPREADSHEET_ID.indexOf("THAY_ID") === 0) {
    throw new Error("Chưa cấu hình MASTER_SPREADSHEET_ID trong 00_Config.gs!");
  }
  return SpreadsheetApp.openById(APP_CFG.MASTER_SPREADSHEET_ID);
}

function getSetDtuSpreadsheet() {
  if (!APP_CFG.SET_DTU_SPREADSHEET_ID || APP_CFG.SET_DTU_SPREADSHEET_ID.indexOf("THAY_ID") === 0) {
    throw new Error("Chưa cấu hình SET_DTU_SPREADSHEET_ID trong 00_Config.gs!");
  }
  return SpreadsheetApp.openById(APP_CFG.SET_DTU_SPREADSHEET_ID);
}

function setupSystemCheck() {
  const mSs = getMasterSpreadsheet();
  const sSs = getSetDtuSpreadsheet();
  Logger.log("Master OK: " + mSs.getName());
  Logger.log("SET@DTU OK: " + sSs.getName() + " | DS_GV exists: " + Boolean(sSs.getSheetByName(APP_CFG.SHEET_DS_GV)));
}