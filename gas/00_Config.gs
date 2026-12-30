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
  SHEET_CONFIG_THONGKE: "CONFIG_THONGKE",
  SHEET_TONG_HOP_KLDT: "Tổng hợp KLĐT",
  SHEET_TONG_HOP_KLGD: "Tổng hợp KLGD",
  SHEET_TONG_HOP_KLHD: "Tổng hợp KLHD",
  SHEET_HE_THONG_MA_MON: "HE_THONG_MA_MON",
  SHEET_HS: "hs",

  // Thư mục Google Drive lưu file thống kê tổng hợp (KLĐT_THONG_KE)
  SUMMARY_OUTPUT_FOLDER_ID: "1L4X1QUIhXh_5pKhShaZMO0bADAVido74",

  // Cấu hình bảo mật & SSO
  SSO_SHARED_SECRET: PropertiesService.getScriptProperties().getProperty("SSO_SHARED_SECRET") || "TKB_AppA_AppB_SecretKey_2026@Secure!",
  SSO_TOLERANCE_SECONDS: 300, // 5 phút
  SESSION_TTL_SECONDS: 28800, // 8 tiếng
  MAX_LOGIN_ATTEMPTS: 5,
  LOCKOUT_SECONDS: 900,       // 15 phút

  // Cấu trúc cột chuẩn trên TKB Tổng (1-based index: A=1 .. AK=37)
  TKB_COLS: {
    NAM_HOC: 1,       // A
    HOC_KY: 2,        // B
    MA_CHU: 3,        // C (Mã ngành)
    MA_SO: 4,         // D (Mã số)
    TEN_MON: 5,       // E (Tên Môn học)
    SO_TC: 6,         // F (Số TC)
    KHOA: 7,          // G (Khóa)
    TEN_LOP: 8,       // H (Tên lớp)
    KHOI_LOP: 9,      // I (Mã hiệu)
    LOAI_LOP: 11,     // K (Loại lớp)
    MA_GV: 15,        // O (Mã Giảng viên)
    TEN_GV: 16,       // P (Tên Giảng viên)
    SO_GIO: 20,       // T (Số giờ Yêu cầu)
    SO_SV: 26,        // Z (Đang học Thực tế)
    HE_SO: 28,        // AB (Hệ số áp dụng)
    LOG_UPDATE: 37    // AK (Log_Update)
  },

  // Cấu trúc cột trên DM_HOC_PHAN (A=1 .. R=18)
  DMHP_COLS: {
    MA_CHU: 1,        // A
    MA_SO: 2,         // B
    TEN_HP: 3,        // C
    BO_MON_QL: 4,     // D
    KHOA_QL: 5,       // E
    MA_GHEP: 6,       // F
    BO_MON: 7,        // G
    COEF_START: 8,    // H (LEC) -> N (STD)
    GIO_DAY_MAX: 15,  // O
    GIO_TH_MAX: 16,   // P
    SO_TC: 18         // R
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