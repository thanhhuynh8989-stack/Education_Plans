// ============================================================================
// 01_Auth_RBAC.gs - XÁC THỰC TỪ SHEET DS_GV (SET@DTU), SSO HMAC & PHÂN QUYỀN
// ============================================================================

function sha256Hex(str) {
  const rawHash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8);
  return rawHash.map(b => ("0" + ((b + 256) % 256).toString(16)).slice(-2)).join("");
}

function hmacSha256Hex(message, secret) {
  const rawSig = Utilities.computeHmacSha256Signature(String(message), String(secret), Utilities.Charset.UTF_8);
  return rawSig.map(b => ("0" + ((b + 256) % 256).toString(16)).slice(-2)).join("");
}

/**
 * Đọc danh sách tài khoản & thông tin bảng kê từ sheet DS_GV của DATA_UPDATE.
 * Lấy link/ID File thống kê từ Cột T ("File thống kê", index 19).
 */
function loadAccountsFromSetDtu() {
  const ss = getSetDtuSpreadsheet();
  const sheet = ss.getSheetByName(APP_CFG.SHEET_DS_GV);
  if (!sheet) {
    throw new Error("Không tìm thấy sheet '" + APP_CFG.SHEET_DS_GV + "' trong file DATA_UPDATE!");
  }

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 2) return [];

  const rawValues = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = rawValues[0].map(h => String(h || "").trim().toLowerCase());

  const findExactCol = (names, fallbackIdx) => {
    const idx = headers.findIndex(h => names.includes(h));
    return idx !== -1 ? idx : fallbackIdx;
  };

  const colMaGV        = findExactCol(["ma_gv", "magv", "mã gv"], 0);
  const colHoTen       = findExactCol(["họ và tên", "họ tên", "hoten"], 1);
  const colKhoa        = findExactCol(["khoa quản lý học phần", "đơn vị công tác", "khoa"], 3);
  const colDonVi       = findExactCol(["đơn vị công tác"], 5);
  const colChucVu      = findExactCol(["chức vụ"], 7);
  const colBoMon       = findExactCol(["bộ môn", "bo_mon"], 10);
  const colPass        = findExactCol(["pass", "mật khẩu", "password"], 12);
  const colKyHieuCV    = findExactCol(["ký hiệu chức vụ", "quyền", "role"], 15);
  const colTongGio     = findExactCol(["tổng giờ quy chuẩn"], 16);
  const colXepLoai     = findExactCol(["xếp hạng thi đua", "xếp loại thi đua", "xếp loại", "xep loai"], 17); // Cột R (index 17)
  const colNamBatDau   = findExactCol(["năm bắt đầu giảng dạy", "năm công tác", "thâm niên"], 18); // Cột S (index 18)
  const colFileThongKe = findExactCol(["file thống kê", "file_thong_ke"], 19); // Cột T (index 19)
  const colTrangThai   = findExactCol(["trạng thái", "trang_thai", "trang thai"], 23); // Cột X (index 23)
  const colKhoaCaNhan  = findExactCol(["khóa", "khoa", "lock", "trạng thái khóa"], 25); // Cột Z (index 25)

  const users = [];
  for (let i = 1; i < rawValues.length; i++) {
    const r = rawValues[i];
    const maGV = String(r[colMaGV] === undefined || r[colMaGV] === null ? "" : r[colMaGV]).trim();
    if (!maGV) continue;

    const khoaVal = String(r[colKhoa] || "").trim() || (colDonVi !== -1 ? String(r[colDonVi] || "").trim() : "");
    const kyHieuCV = colKyHieuCV !== -1 ? String(r[colKyHieuCV] || "").trim() : "";
    const chucVu = colChucVu !== -1 ? String(r[colChucVu] || "").trim() : "";
    const rawStatUrl = colFileThongKe !== -1 ? String(r[colFileThongKe] || "").trim() : "";
    const idMatch = rawStatUrl.match(/[-\w]{25,}/);
    const trangThai = (colTrangThai !== -1 && colTrangThai < r.length) ? String(r[colTrangThai] || "").trim() : "";
    const rawLockDs = (colKhoaCaNhan !== -1 && colKhoaCaNhan < r.length) ? r[colKhoaCaNhan] : "";
    const isLockedDsGv = rawLockDs === true || ["TRUE", "LOCK", "LOCKED", "KHÓA", "KHOA", "ĐÃ KHÓA", "1"].includes(String(rawLockDs || "").trim().toUpperCase());
    const rawHours = colTongGio !== -1 ? r[colTongGio] : 0;
    const gioQuyChuan = (typeof parseSheetTotalNumber_ === "function")
      ? parseSheetTotalNumber_(rawHours, 0)
      : (Number(rawHours || 0) || 0);
    const xepLoai = (colXepLoai !== -1 && colXepLoai < r.length) ? String(r[colXepLoai] || "").trim() : "";
    const namBatDau = (colNamBatDau !== -1 && colNamBatDau < r.length) ? String(r[colNamBatDau] === undefined || r[colNamBatDau] === null ? "" : r[colNamBatDau]).trim() : "";

    users.push({
      rowIndex: i + 1,
      maGV: maGV,
      hoTen: colHoTen !== -1 ? String(r[colHoTen] || maGV).trim() : maGV,
      passwordRaw: colPass !== -1 ? String(r[colPass] === undefined || r[colPass] === null ? "" : r[colPass]).trim() : "",
      role: kyHieuCV || chucVu || "GV",
      chucVu: chucVu,
      kyHieuCV: kyHieuCV,
      khoa: khoaVal,
      boMon: colBoMon !== -1 ? String(r[colBoMon] || "").trim() : "",
      fileUrl: rawStatUrl,
      fileId: idMatch ? idMatch[0] : "",
      gioQuyChuan: gioQuyChuan,
      xepLoai: xepLoai,
      namBatDau: namBatDau,
      trangThai: trangThai,
      isLockedDsGv: isLockedDsGv
    });
  }
  return users;
}

/**
 * Lọc danh sách tài khoản giảng viên theo đúng phạm vi phân quyền của user:
 * - ADMIN / SCHOOL (HT, PHT, BGH): toàn trường
 * - FACULTY (TK, PK): cùng Khoa (+ bản thân)
 * - DEPT (TBM, PBM): cùng Bộ môn (+ bản thân)
 * - LECTURER: chỉ bản thân
 */
function filterAccountsByUserScope_(user, accounts) {
  const list = Array.isArray(accounts) ? accounts : [];
  if (!user) return [];
  const scope = user.roleScope || resolveRoleScope_(user.kyHieuCV, user.chucVu, user.role);
  const userMaUpper = String(user.maGV || "").trim().toUpperCase();
  const userKhoa = String(user.khoa || "").trim();
  const userBoMon = String(user.boMon || "").trim();

  if (scope === "ADMIN" || scope === "SCHOOL" || user.isAdmin) {
    return list.slice();
  }
  if (scope === "FACULTY") {
    return list.filter(a =>
      (userKhoa && String(a.khoa || "").trim() === userKhoa) ||
      String(a.maGV || "").trim().toUpperCase() === userMaUpper
    );
  }
  if (scope === "DEPT") {
    return list.filter(a =>
      (userBoMon && String(a.boMon || "").trim() === userBoMon) ||
      (!userBoMon && userKhoa && String(a.khoa || "").trim() === userKhoa) ||
      String(a.maGV || "").trim().toUpperCase() === userMaUpper
    );
  }
  return list.filter(a => String(a.maGV || "").trim().toUpperCase() === userMaUpper);
}

/**
 * Phân cấp phạm vi quản lý chuẩn theo ký hiệu chức vụ / chức vụ:
 * - ADMIN   : Quản trị viên / Phòng Đào tạo (toàn trường + cấu hình hệ thống)
 * - SCHOOL  : Hiệu trưởng (HT), Phó Hiệu trưởng (PHT), Ban Giám hiệu (BGH), Giám đốc (toàn trường)
 * - FACULTY : Trưởng khoa (TK), Phó khoa (PK / PTK), Chủ nhiệm khoa (CNK / PCNK) (trong Khoa)
 * - DEPT    : Trưởng bộ môn (TBM), Phó bộ môn (PBM) (trong Bộ môn)
 * - LECTURER: Giảng viên / Chuyên viên thường (chỉ cá nhân)
 */
function resolveRoleScope_(kyHieuCV, chucVu, role) {
  const combined = (String(kyHieuCV || "") + " " + String(chucVu || "") + " " + String(role || "")).trim().toUpperCase();
  const tokens = combined.split(/[^A-ZÀ-Ỹ0-9]+/).filter(Boolean);
  const hasToken = (arr) => arr.some(t => tokens.indexOf(t) !== -1);
  const hasPhrase = (arr) => arr.some(p => combined.indexOf(p) !== -1);

  if (hasToken(["ADMIN", "SUPERADMIN", "PDT"]) || hasPhrase(["PHÒNG ĐÀO TẠO", "PHONG DAO TAO"])) {
    return "ADMIN";
  }
  if (hasToken(["HT", "PHT", "BGH", "GD", "PGD"]) || hasPhrase(["HIỆU TRƯỞNG", "HIEU TRUONG", "PHÓ HIỆU TRƯỞNG", "BAN GIÁM HIỆU", "GIÁM ĐỐC", "PHÓ GIÁM ĐỐC"])) {
    return "SCHOOL";
  }
  if (hasToken(["TK", "PK", "PTK", "CNK", "PCNK", "QTK"]) || hasPhrase(["TRƯỞNG KHOA", "TRUONG KHOA", "PHÓ KHOA", "PHO KHOA", "PHÓ TRƯỞNG KHOA", "CHỦ NHIỆM KHOA", "QUYỀN TRƯỞNG KHOA"])) {
    return "FACULTY";
  }
  if (hasToken(["TBM", "PBM", "PTBM", "MANAGER"]) || hasPhrase(["TRƯỞNG BỘ MÔN", "TRUONG BO MON", "PHÓ BỘ MÔN", "PHO BO MON", "QUẢN LÝ", "QUAN LY"])) {
    return "DEPT";
  }
  return "LECTURER";
}

function buildUserSessionPayload(acc) {
  const roleScope = resolveRoleScope_(acc.kyHieuCV, acc.chucVu, acc.role);
  const isAdmin = roleScope === "ADMIN";
  const isManager = roleScope !== "LECTURER";

  return {
    maGV: acc.maGV,
    hoTen: acc.hoTen,
    role: acc.kyHieuCV || acc.chucVu || (isAdmin ? "ADMIN" : "GV"),
    chucVu: acc.chucVu || "",
    kyHieuCV: acc.kyHieuCV || "",
    roleScope: roleScope,
    khoa: acc.khoa,
    boMon: acc.boMon,
    isAdmin: isAdmin,
    isManager: isManager
  };
}

function issueSessionToken(userPayload) {
  const token = Utilities.getUuid() + "-" + sha256Hex(userPayload.maGV + ":" + Date.now()).slice(0, 16);
  const cache = CacheService.getScriptCache();
  cache.put("SESSION_" + token, JSON.stringify(userPayload), APP_CFG.SESSION_TTL_SECONDS);
  return token;
}

function verifySessionToken(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  const raw = cache.get("SESSION_" + token);
  if (!raw) return null;
  try {
    // Gia hạn sliding session
    cache.put("SESSION_" + token, raw, APP_CFG.SESSION_TTL_SECONDS);
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function handleLoginManual(payload) {
  const maGV = String(payload.maGV || "").trim();
  const password = String(payload.password || "").trim();
  if (!maGV || !password) {
    return { success: false, message: "Vui lòng nhập đầy đủ Mã Giảng Viên và Mật khẩu!" };
  }

  const cache = CacheService.getScriptCache();
  const lockKey = "LOGIN_FAIL_" + maGV.toUpperCase();
  const fails = Number(cache.get(lockKey) || 0);
  if (fails >= APP_CFG.MAX_LOGIN_ATTEMPTS) {
    return { success: false, message: "Tài khoản tạm khóa 15 phút do nhập sai mật khẩu quá 5 lần." };
  }

  const accounts = loadAccountsFromSetDtu();
  const found = accounts.find(a => a.maGV.toUpperCase() === maGV.toUpperCase());

  if (!found) {
    cache.put(lockKey, String(fails + 1), APP_CFG.LOCKOUT_SECONDS);
    return { success: false, message: "Không tìm thấy tài khoản '" + maGV + "' trong DS_GV của SET@DTU!" };
  }

  const inputHash = sha256Hex(password).toLowerCase();
  const stored = found.passwordRaw.trim();
  const storedLower = stored.toLowerCase();
  const isMatch = stored !== "" && (
    stored === password ||
    storedLower === inputHash ||
    (storedLower.length >= 6 && inputHash.startsWith(storedLower))
  );

  if (!isMatch) {
    cache.put(lockKey, String(fails + 1), APP_CFG.LOCKOUT_SECONDS);
    return { success: false, message: "Mật khẩu không chính xác!" };
  }

  cache.remove(lockKey);
  const userObj = buildUserSessionPayload(found);
  const token = issueSessionToken(userObj);
  return { success: true, token: token, user: userObj };
}

function handleLoginSSO(payload) {
  const maGV = String(payload.maGV || "").trim();
  const ts = Number(payload.timestamp || 0);
  const sig = String(payload.signature || "").trim();

  if (!maGV || !ts || !sig) {
    return { success: false, message: "Thiếu tham số xác thực SSO từ SET@DTU." };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const tsSec = ts > 1e12 ? Math.floor(ts / 1000) : ts;
  if (Math.abs(nowSec - tsSec) > APP_CFG.SSO_TOLERANCE_SECONDS) {
    return { success: false, message: "Phiên chuyển tiếp SSO đã hết hạn, vui lòng thử lại." };
  }

  const expectedSig1 = hmacSha256Hex(maGV + "|" + ts, APP_CFG.SSO_SHARED_SECRET);
  const expectedSig2 = hmacSha256Hex(maGV + ":" + ts, APP_CFG.SSO_SHARED_SECRET);
  if (sig.toLowerCase() !== expectedSig1.toLowerCase() && sig.toLowerCase() !== expectedSig2.toLowerCase()) {
    return { success: false, message: "Chữ ký bảo mật SSO không hợp lệ." };
  }

  const accounts = loadAccountsFromSetDtu();
  const found = accounts.find(a => a.maGV.toUpperCase() === maGV.toUpperCase());
  if (!found) {
    return { success: false, message: "Mã giảng viên '" + maGV + "' không tồn tại trong DS_GV!" };
  }

  const userObj = buildUserSessionPayload(found);
  const token = issueSessionToken(userObj);
  return { success: true, token: token, user: userObj };
}

// RBAC Guards
function assertCanAccessTeacher(user, targetMaGV) {
  if (!user) throw new Error("Chưa đăng nhập.");
  if (user.isAdmin || user.isManager) return true;
  if (String(user.maGV).toUpperCase() === String(targetMaGV).toUpperCase()) return true;
  throw new Error("Bạn không có quyền truy cập bảng kê của giảng viên " + targetMaGV);
}

function assertCanManageCourse(user) {
  if (!user || (!user.isAdmin && !user.isManager)) {
    throw new Error("Chức năng này chỉ dành cho Quản lý Khoa/Bộ môn hoặc Admin.");
  }
}

function assertAdmin(user) {
  if (!user || !user.isAdmin) {
    throw new Error("Chức năng này chỉ dành cho Quản trị viên (Admin).");
  }
}

/**
 * Kiểm tra quyền xem/chỉnh sửa bảng kê của giảng viên targetMaGV:
 * - Admin: xem/sửa tất cả.
 * - Quản lý (TBM / PTK / TK): xem/sửa giảng viên cùng Khoa hoặc cùng Bộ môn, hoặc chính mình.
 * - Giảng viên thường: chỉ xem/sửa bảng kê của chính mình.
 */
function assertCanViewTeacher(user, targetMaGV) {
  if (!user || !user.maGV) {
    throw new Error("Phiên đăng nhập không hợp lệ!");
  }
  const target = String(targetMaGV || "").trim().toUpperCase();
  const current = String(user.maGV || "").trim().toUpperCase();
  if (!target || target === current || user.isAdmin) return true;

  if (user.isManager) {
    const accounts = loadAccountsFromSetDtu();
    const targetAcc = accounts.find(a => String(a.maGV).toUpperCase() === target);
    if (!targetAcc) {
      throw new Error("Không tìm thấy giảng viên mã " + target);
    }
    const sameKhoa = user.khoa && targetAcc.khoa && user.khoa === targetAcc.khoa;
    const sameBoMon = user.boMon && targetAcc.boMon && user.boMon === targetAcc.boMon;
    if (sameKhoa || sameBoMon) return true;
  }

  throw new Error("Bạn không có quyền truy cập bảng kê của giảng viên " + target);
}