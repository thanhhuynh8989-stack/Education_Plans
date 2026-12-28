// ============================================================================
// js/utils.js - TIỆN ÍCH DÙNG CHUNG: ESCAPE XSS, TIẾNG VIỆT, SỐ, HỌC KỲ, TOAST
// ============================================================================
window.AppUtils = {
  /**
   * Escape chuỗi trước khi chèn vào HTML / attribute để chống XSS.
   */
  escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  },

  /**
   * Chuẩn hóa tiếng Việt không dấu (bao gồm đ/Đ -> d) phục vụ tìm kiếm nhanh.
   */
  normalizeVietnamese(str) {
    if (!str) return "";
    return String(str)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .trim();
  },

  /**
   * Chuẩn hóa số thập phân cho các ô nhập liệu (< 1000: Hệ số, Giờ giảng, Số SV, Số lượng, NCKH...).
   * Vì dữ liệu nhập chắc chắn < 1000, mọi dấu phẩy (",") hoặc dấu chấm (".") đều được quy chuẩn
   * là dấu thập phân chuẩn JS Number (tránh hiểu nhầm dấu phẩy/chấm thành phân cách hàng nghìn
   * như "1,250" -> 1.25, "0,6" -> 0.6, "0.6" -> 0.6).
   */
  parseDecimalInput(val, fallback = 0) {
    if (typeof val === "number") return Number.isFinite(val) ? val : fallback;
    if (val === null || val === undefined || val === "") return fallback;
    let s = String(val).replace(/\s+/g, "").replace(/[^\d.,-]/g, "");
    if (!s || s === "-" || s === "." || s === ",") return fallback;

    // Quy toàn bộ dấu phẩy (",") về dấu chấm (".")
    s = s.replace(/,/g, ".");
    // Nếu người dùng lỡ gõ nhiều hơn 1 dấu chấm (vd "1.2.5"), giữ dấu chấm cuối làm phần thập phân
    const dotParts = s.split(".");
    if (dotParts.length > 2) {
      const dec = dotParts.pop();
      s = dotParts.join("") + "." + dec;
    }
    const num = Number(s);
    return Number.isFinite(num) ? num : fallback;
  },

  /**
   * Định dạng giá trị nhập số về chuỗi dấu chấm chuẩn khi blur (vd "0,6" -> "0.6", "1,250" -> "1.25").
   */
  formatDecimalInput(val, fallback = "", maxDecimals = 4) {
    if (val === null || val === undefined || String(val).trim() === "") return fallback;
    const parsed = this.parseDecimalInput(val, NaN);
    if (!Number.isFinite(parsed)) return fallback;
    const factor = Math.pow(10, maxDecimals);
    const cleaned = Math.round((parsed + Number.EPSILON) * factor) / factor;
    return String(cleaned);
  },

  /**
   * Chuyển chuỗi số (hỗ trợ cả dấu phẩy "," kiểu Việt Nam và dấu chấm ".", kể cả tổng >= 1000 như "1.027,80")
   * thành số thực JS Number chuẩn.
   */
  parseNumber(val, fallback = 0) {
    if (typeof val === "number") return Number.isFinite(val) ? val : fallback;
    if (val === null || val === undefined || val === "") return fallback;
    let s = String(val).replace(/\s+/g, "").replace(/[^\d.,-]/g, "");
    if (!s || s === "-" || s === "." || s === ",") return fallback;
    // Nếu có cả dấu chấm và dấu phẩy: xác định dấu thập phân theo ký tự cuối cùng
    if (s.includes(",") && s.includes(".")) {
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
        s = s.replace(/\./g, "").replace(",", ".");
      } else {
        s = s.replace(/,/g, "");
      }
    } else if (s.includes(",")) {
      const commaParts = s.split(",");
      if (commaParts.length > 2) {
        const dec = commaParts.pop();
        s = commaParts.join("") + "." + dec;
      } else {
        s = s.replace(",", ".");
      }
    } else if (s.includes(".")) {
      const dotParts = s.split(".");
      if (dotParts.length > 2) {
        const dec = dotParts.pop();
        s = dotParts.join("") + "." + dec;
      }
    }
    const num = Number(s);
    return Number.isFinite(num) ? num : fallback;
  },

  /**
   * Làm tròn số thực tránh sai số dấu phẩy động (vd: 0.04 * 33 = 1.32).
   */
  roundNumber(val, decimals = 2) {
    const n = this.parseNumber(val, 0);
    const factor = Math.pow(10, decimals);
    return Math.round((n + Number.EPSILON) * factor) / factor;
  },

  /**
   * Định dạng hiển thị giờ quy chuẩn.
   */
  formatNumber(val, decimals = 2) {
    return this.roundNumber(val, decimals).toFixed(decimals);
  },

  /**
   * Chuẩn hóa tên học kỳ theo Mẫu KL 01a / KL 04 về 3 khóa: 'hk1' | 'hk2' | 'hkHe'.
   */
  normalizeSemesterKey(hocKy) {
    const raw = this.normalizeVietnamese(hocKy).replace(/\s+/g, "");
    if (!raw) return "hk1";
    if (
      raw.includes("he") ||
      raw === "3" ||
      raw === "hk3" ||
      raw === "hkiii" ||
      raw === "summer" ||
      raw.startsWith("sa")
    ) {
      return "hkHe";
    }
    if (raw === "2" || raw === "hk2" || raw === "hkii" || raw.endsWith("2")) {
      return "hk2";
    }
    return "hk1";
  },

  /**
   * Nhãn hiển thị học kỳ thân thiện.
   */
  formatSemesterLabel(hocKy) {
    const key = this.normalizeSemesterKey(hocKy);
    if (key === "hk1") return "HK I";
    if (key === "hk2") return "HK II";
    return "HK Hè";
  },

  /**
   * Bảng tra Hệ số lớp chính thức theo sheet hs!$A$1:$I$2 trong file MASTER:
   * =IF(ISBLANK($I), "", HLOOKUP($I, hs!$A$1:$I$2, 2, 1))
   */
  CLASS_SIZE_TABLE: [
    [1, 1.0],
    [61, 1.05],
    [76, 1.1],
    [91, 1.15],
    [106, 1.2],
    [121, 1.25],
    [141, 1.3],
    [161, 1.35],
    [181, 1.4]
  ],

  /**
   * Tính Hệ số lớp tự động từ Số sinh viên theo đúng công thức HLOOKUP(soSV, hs!$A$1:$I$2, 2, 1).
   */
  calcClassSizeFactor(soSV) {
    const n = this.parseNumber(soSV, 0);
    if (n <= 0) return 1.0;
    let factor = 1.0;
    for (let i = 0; i < this.CLASS_SIZE_TABLE.length; i++) {
      if (n >= this.CLASS_SIZE_TABLE[i][0]) {
        factor = this.CLASS_SIZE_TABLE[i][1];
      } else {
        break;
      }
    }
    return factor;
  },

  suggestClassSizeFactor(soSV) {
    return this.calcClassSizeFactor(soSV);
  },

  /**
   * Chuẩn hóa mã ghép học phần (vd: "CIE", "377" -> "CIE377"; "CSU-CIE 324" -> "CSU-CIE324").
   */
  normalizeCourseCode(maChu, maSo = "") {
    return `${String(maChu || "").trim()}${String(maSo || "").trim()}`
      .replace(/\s+/g, "")
      .toUpperCase();
  },

  /**
   * Tạo khóa tra cứu quy tắc hệ số đặc biệt theo sĩ số: "<MAGHEP>|<LOAILOP>" (vd: "CIE377|PRJ").
   */
  makeSpecialRuleKey(maChuOrGhep, maSoOrLoai, loaiLopMaybe) {
    const hasThree = loaiLopMaybe !== undefined;
    const maGhep = hasThree
      ? this.normalizeCourseCode(maChuOrGhep, maSoOrLoai)
      : this.normalizeCourseCode(maChuOrGhep, "");
    const loai = String(hasThree ? loaiLopMaybe : (maSoOrLoai || "")).trim().toUpperCase();
    if (!maGhep || !loai) return "";
    return `${maGhep}|${loai}`;
  },

  /**
   * Chuẩn hóa 1 bản ghi quy tắc hệ số đặc biệt từ sheet DM_HE_SO_DAC_BIET.
   * Quy ước ranh giới mặc định: Số SV >= Ngưỡng SV -> tính theo mặc định (Giờ × Hệ số mặc định);
   * Số SV < Ngưỡng SV -> tính theo Số lượng SV × Hệ số SV trong danh sách (giữ nguyên Vùng 2).
   */
  normalizeSpecialRule(raw = {}) {
    const maChuRaw = String(raw.maChu || raw.maNganh || "").trim().toUpperCase();
    const maSoRaw = String(raw.maSo || raw.soHieu || "").trim();
    const maGhepRaw = String(raw.maGhep || raw.maHP || "").trim();
    const maGhep = maGhepRaw
      ? this.normalizeCourseCode(maGhepRaw, "")
      : this.normalizeCourseCode(maChuRaw, maSoRaw);

    let maChu = maChuRaw;
    let maSo = maSoRaw;
    if ((!maChu || !maSo) && maGhep) {
      const m = maGhep.match(/^([A-Z0-9-]+?)(\d+[A-Z]*)$/);
      if (m) {
        if (!maChu) maChu = m[1];
        if (!maSo) maSo = m[2];
      }
    }

    const loaiLop = String(raw.loaiLop || raw.loaiHinh || "PRJ").trim().toUpperCase() || "PRJ";
    const nguongSV = Math.max(0, Math.round(this.parseDecimalInput(raw.nguongSV ?? raw.gioiHanSV, 0)));
    const rawOp = String(raw.dieuKienVuot || ">=").trim();
    const dieuKienVuot = rawOp === ">" ? ">" : ">=";
    const vuotDVT = String(raw.vuotDVT || raw.donViTinhMacDinh || "Giờ").trim() || "Giờ";
    const vuotSoGio = Math.max(0, this.parseDecimalInput(raw.vuotSoGio ?? raw.soGioMacDinh ?? raw.gioDayHD, 0));
    const vuotHeSo = this.parseDecimalInput(raw.vuotHeSo ?? raw.heSoMacDinh ?? raw.heSoGioDay, 0.8);
    const thapDVT = String(raw.thapDVT || raw.donViTinhSV || "SV").trim() || "SV";
    const thapHeSoSV = this.parseDecimalInput(raw.thapHeSoSV ?? raw.heSoSV ?? raw.heSoSinhVien, 1);

    const hieuLucRaw = raw.hieuLuc;
    const hieuLuc = !(
      hieuLucRaw === false ||
      String(hieuLucRaw ?? "TRUE").trim().toUpperCase() === "FALSE" ||
      String(hieuLucRaw ?? "1").trim() === "0" ||
      String(hieuLucRaw ?? "").trim().toUpperCase() === "OFF"
    );

    return {
      rowIndex: Number(raw.rowIndex || 0) || 0,
      khoa: String(raw.khoa || raw.khoaQL || "").trim(),
      maChu,
      maSo,
      maGhep,
      tenHP: String(raw.tenHP || raw.tenMon || raw.monHuongDan || "").trim(),
      loaiLop,
      nguongSV,
      dieuKienVuot,
      vuotDVT,
      vuotSoGio,
      vuotHeSo: vuotHeSo > 0 ? vuotHeSo : 0.8,
      thapDVT,
      thapHeSoSV: thapHeSoSV > 0 ? thapHeSoSV : 1,
      hieuLuc,
      ghiChu: String(raw.ghiChu || "").trim(),
      updatedAt: String(raw.updatedAt || raw.capNhatCuoi || "").trim()
    };
  },

  /**
   * Dựng Map tra cứu nhanh quy tắc đang bật theo key "<MAGHEP>|<LOAILOP>".
   */
  buildSpecialRulesMap(rulesList = []) {
    const map = {};
    (Array.isArray(rulesList) ? rulesList : []).forEach(r => {
      const norm = this.normalizeSpecialRule(r);
      if (!norm.hieuLuc) return;
      const key = this.makeSpecialRuleKey(norm.maGhep, norm.loaiLop);
      if (key) map[key] = norm;
    });
    return map;
  },

  /**
   * Đánh giá quy tắc hệ số đặc biệt cho 1 lớp dựa trên Sĩ số thực tế (soSV).
   * - Nếu soSV == nguongSV (mặc định toán tử ">=") hoặc vượt ngưỡng: tính theo mặc định (ĐVT Giờ × Hệ số mặc định).
   * - Nếu soSV < nguongSV: tính theo Số lượng SV × Hệ số SV đặc biệt trong danh sách.
   * - Lớp vẫn nằm ở Vùng 2 đúng Loại lớp.
   */
  evaluateSpecialCourseRule(rule, soSV, fallbackSoGio = 0) {
    if (!rule) return null;
    const norm = rule.maGhep ? rule : this.normalizeSpecialRule(rule);
    if (!norm.hieuLuc) return null;

    const sv = Math.max(0, Math.round(this.parseDecimalInput(soSV, 0)));
    const threshold = Math.max(0, Math.round(this.parseDecimalInput(norm.nguongSV, 0)));
    const hasThreshold = threshold > 0;
    const op = norm.dieuKienVuot === ">" ? ">" : ">=";
    const isAtOrAbove = hasThreshold
      ? (op === ">" ? (sv > threshold) : (sv >= threshold))
      : false;

    const khoaLabel = norm.khoa || "Khoa";
    if (isAtOrAbove) {
      const fbGio = Math.max(0, this.parseDecimalInput(fallbackSoGio, 0));
      const soLuong = norm.vuotSoGio > 0 ? norm.vuotSoGio : (fbGio > 0 ? fbGio : 30);
      const heSo = norm.vuotHeSo > 0 ? norm.vuotHeSo : 0.8;
      const donViTinh = norm.vuotDVT || "Giờ";
      const quyChuan = this.roundNumber(soLuong * heSo, 2);
      return {
        matched: true,
        mode: "DEFAULT_HOURS",
        isAtOrAbove: true,
        soSV: sv,
        threshold,
        operator: op,
        donViTinh,
        soLuong,
        heSo,
        quyChuan,
        summaryLabel: `Quy tắc ${khoaLabel} (${sv} SV ${op} ${threshold}): tính mặc định theo ${donViTinh} (${soLuong} × ${heSo} = ${quyChuan.toFixed(2)} giờ)`,
        rule: norm
      };
    }

    const heSo = norm.thapHeSoSV > 0 ? norm.thapHeSoSV : 1;
    const donViTinh = norm.thapDVT || "SV";
    const soLuong = sv;
    const quyChuan = this.roundNumber(soLuong * heSo, 2);
    const condText = hasThreshold ? `${sv} SV < ${threshold}` : `${sv} SV (chỉ tính theo SV)`;
    return {
      matched: true,
      mode: "BY_STUDENT",
      isAtOrAbove: false,
      soSV: sv,
      threshold,
      operator: op,
      donViTinh,
      soLuong,
      heSo,
      quyChuan,
      summaryLabel: `Quy tắc ${khoaLabel} (${condText}): tính theo ${donViTinh} (${sv} × ${heSo} = ${quyChuan.toFixed(2)} giờ)`,
      rule: norm
    };
  },

  /**
   * Debounce hàm tìm kiếm/lọc để giảm re-render DOM khi gõ nhanh.
   */
  debounce(fn, delayMs = 180) {
    let timer = null;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delayMs);
    };
  },

  /**
   * Hiển thị thông báo Toast không chặn thao tác (thay thế alert cho thông báo thường).
   * @param {string} message
   * @param {'info'|'success'|'warning'|'error'} type
   * @param {number} durationMs
   */
  toast(message, type = "info", durationMs = 3800) {
    let container = document.getElementById("toastContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "toastContainer";
      container.className = "toast-container";
      container.setAttribute("aria-live", "polite");
      container.setAttribute("aria-atomic", "false");
      document.body.appendChild(container);
    }

    const icons = {
      success: "✅",
      error: "❌",
      warning: "⚠️",
      info: "ℹ️"
    };

    const toastEl = document.createElement("div");
    toastEl.className = `toast-item toast-${type}`;
    toastEl.setAttribute("role", type === "error" ? "alert" : "status");

    const iconSpan = document.createElement("span");
    iconSpan.className = "toast-icon";
    iconSpan.setAttribute("aria-hidden", "true");
    iconSpan.textContent = icons[type] || icons.info;

    const msgSpan = document.createElement("span");
    msgSpan.className = "toast-message";
    msgSpan.textContent = String(message || "");

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "toast-close";
    closeBtn.setAttribute("aria-label", "Đóng thông báo");
    closeBtn.textContent = "×";

    const dismiss = () => {
      if (toastEl.dataset.dismissed) return;
      toastEl.dataset.dismissed = "1";
      toastEl.classList.add("toast-exit");
      setTimeout(() => toastEl.remove(), 220);
    };

    closeBtn.addEventListener("click", dismiss);
    toastEl.append(iconSpan, msgSpan, closeBtn);
    container.appendChild(toastEl);

    if (durationMs > 0) {
      setTimeout(dismiss, durationMs);
    }
    return dismiss;
  },

  /**
   * Chuẩn hóa giá trị boolean/trạng thái khóa từ backend (tránh lỗi Boolean("FALSE") === true).
   */
  parseBoolean(val) {
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return Number.isFinite(val) && val !== 0;
    if (val === null || val === undefined) return false;
    const norm = this.normalizeVietnamese(val).replace(/\s+/g, " ");
    if (!norm) return false;
    if (["false", "0", "no", "off", "unlock", "unlocked", "open", "mo", "dang mo"].includes(norm)) {
      return false;
    }
    if (["true", "1", "yes", "on", "lock", "locked", "khoa", "da khoa"].includes(norm)) {
      return true;
    }
    return false;
  },

  /**
   * Đọc/ghi/xóa Web Storage an toàn trong iframe khác miền (SET@DTU / Safari ITP / WebView chặn third-party storage).
   */
  safeStorageGet(type, key) {
    if (!key) return "";
    try {
      const store = type === "local" ? window.localStorage : window.sessionStorage;
      return store ? (store.getItem(key) || "") : "";
    } catch (_) {
      return "";
    }
  },

  safeStorageSet(type, key, value) {
    if (!key) return false;
    try {
      const store = type === "local" ? window.localStorage : window.sessionStorage;
      if (!store) return false;
      store.setItem(key, String(value));
      return true;
    } catch (_) {
      return false;
    }
  },

  safeStorageRemove(type, key) {
    if (!key) return false;
    try {
      const store = type === "local" ? window.localStorage : window.sessionStorage;
      if (!store) return false;
      store.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  },

  /**
   * Kiểm tra an toàn xem ứng dụng có đang chạy trong iframe hay không.
   */
  isInIframe() {
    try {
      return window.self !== window.top;
    } catch (_) {
      return true;
    }
  },

  /**
   * Hỗ trợ đóng <dialog closedby="any"> khi click ra ngoài backdrop trên trình duyệt chưa hỗ trợ closedBy.
   */
  installDialogLightDismissFallback() {
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    document.querySelectorAll('dialog[closedby="any"]').forEach((dialog) => {
      let pressedOutside = false;
      dialog.addEventListener("pointerdown", (e) => {
        pressedOutside = isOutside(e, dialog);
      });
      dialog.addEventListener("pointerup", (e) => {
        if (pressedOutside && isOutside(e, dialog) && dialog.open) {
          dialog.close();
        }
        pressedOutside = false;
      });
    });
  }
};
