// ============================================================================
// MODULE XÁC THỰC & ĐỒNG BỘ SSO VỚI ỨNG DỤNG SET@DTU (URL + POSTMESSAGE)
// ============================================================================
window.AuthModule = {
  currentUser: null,
  _ssoInProgress: false,
  _initialized: false,
  _messageListenerBound: false,
  _pendingSsoPayload: null,
  _ssoFallbackTimer: null,

  // Chỉ nhận chuỗi định dạng Mã tài khoản hợp lệ (viết liền, không dấu, không khoảng trắng)
  isValidMaGvFormat(val) {
    if (!val) return false;
    const str = String(val).trim();
    return /^[a-zA-Z0-9._-]{2,30}$/.test(str);
  },

  extractMaGvFromPayload(obj) {
    if (!obj || typeof obj !== "object") return "";
    // Ưu tiên các trường chứa Mã tài khoản, tuyệt đối không lấy trường name/hoTen/user nếu là Họ tên có dấu cách
    const candidates = [
      obj.maGV,
      obj.ma_gv,
      obj.userCode,
      obj.username,
      obj.account,
      obj.user,
      obj.id
    ];
    for (const c of candidates) {
      if (this.isValidMaGvFormat(c)) {
        return String(c).trim();
      }
    }
    return "";
  },

  _safeGet(type, key) {
    if (window.AppUtils && typeof window.AppUtils.safeStorageGet === "function") {
      return window.AppUtils.safeStorageGet(type, key);
    }
    try {
      const store = type === "local" ? window.localStorage : window.sessionStorage;
      return store ? (store.getItem(key) || "") : "";
    } catch (_) {
      return "";
    }
  },

  _safeSet(type, key, value) {
    if (window.AppUtils && typeof window.AppUtils.safeStorageSet === "function") {
      return window.AppUtils.safeStorageSet(type, key, value);
    }
    try {
      const store = type === "local" ? window.localStorage : window.sessionStorage;
      if (!store) return false;
      store.setItem(key, String(value));
      return true;
    } catch (_) {
      return false;
    }
  },

  _safeRemove(type, key) {
    if (window.AppUtils && typeof window.AppUtils.safeStorageRemove === "function") {
      return window.AppUtils.safeStorageRemove(type, key);
    }
    try {
      const store = type === "local" ? window.localStorage : window.sessionStorage;
      if (!store) return false;
      store.removeItem(key);
      return true;
    } catch (_) {
      return false;
    }
  },

  _isInIframe() {
    if (window.AppUtils && typeof window.AppUtils.isInIframe === "function") {
      return window.AppUtils.isInIframe();
    }
    try {
      return window.self !== window.top;
    } catch (_) {
      return true;
    }
  },

  isAllowedParentOrigin(origin, source = null) {
    // Hỗ trợ mở trực tiếp file index.html trên máy (file:// -> origin === "null") nếu đúng là trang cha trực tiếp
    if (origin === "null") {
      try {
        return Boolean(source && source === window.parent && this._isInIframe());
      } catch (_) {
        return false;
      }
    }
    if (!origin) return false;

    const cfg = window.APP_CONFIG || {};
    const exactList = Array.isArray(cfg.ALLOWED_PARENT_ORIGINS) ? cfg.ALLOWED_PARENT_ORIGINS : [];
    if (exactList.includes(origin)) return true;

    const patterns = Array.isArray(cfg.ALLOWED_PARENT_ORIGIN_PATTERNS)
      ? cfg.ALLOWED_PARENT_ORIGIN_PATTERNS
      : [
          /^https:\/\/([a-z0-9-]+\.)+googleusercontent\.com$/i,
          /^https:\/\/[a-z0-9-]+\.vercel\.app$/i,
          /^https:\/\/[a-z0-9-]+\.github\.io$/i,
          /^https:\/\/([a-z0-9-]+\.)*duytan\.edu\.vn$/i,
          /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i
        ];
    return patterns.some((rx) => rx instanceof RegExp && rx.test(origin));
  },

  prefillMaGV(maGV) {
    if (!this.isValidMaGvFormat(maGV)) return;
    const cleanMa = String(maGV).trim();
    const inputMa = document.getElementById("loginMaGV");
    if (inputMa && !inputMa.value) {
      inputMa.value = cleanMa;
    }
  },

  togglePasswordVisibility() {
    const passInput = document.getElementById("loginPass");
    const toggleBtn = document.getElementById("btnTogglePass");
    if (!passInput || !toggleBtn) return;
    const isPassword = passInput.type === "password";
    passInput.type = isPassword ? "text" : "password";
    toggleBtn.textContent = isPassword ? "🙈" : "👁️";
    toggleBtn.setAttribute("aria-label", isPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu");
  },

  _postToParent(message) {
    if (!this._isInIframe()) return;
    try {
      // KLGD_IFRAME_READY và KLGD_CLOSE_IFRAME không mang thông tin nhạy cảm; dùng "*"
      // để tương thích tuyệt đối với GAS (*.googleusercontent.com), Vercel (edu-set.vercel.app), GitHub Pages và file://
      window.parent.postMessage(message, "*");
    } catch (_) {
      // Bỏ qua nếu môi trường chặn postMessage
    }
  },

  updateBackButtonVisibility() {
    const btnBack = document.getElementById("btnBackToSetDtu");
    if (!btnBack) return;
    const inIframe = this._isInIframe();
    const fromSetDtu = this._safeGet("session", "KLGD_FROM_SET_DTU") === "1";
    let hasOpener = false;
    try {
      hasOpener = Boolean(window.opener && !window.opener.closed);
    } catch (_) {
      hasOpener = false;
    }
    btnBack.hidden = !(inIframe || fromSetDtu || hasOpener);
  },

  _extractUrlSsoParams() {
    const readFrom = (raw) => {
      if (!raw) return null;
      const cleaned = raw.startsWith("#") ? raw.slice(1) : raw;
      const queryPart = cleaned.includes("?") ? cleaned.slice(cleaned.indexOf("?")) : cleaned;
      const params = new URLSearchParams(queryPart);
      const urlObj = {
        maGV: params.get("maGV"),
        ma_gv: params.get("ma_gv"),
        username: params.get("username"),
        userCode: params.get("userCode"),
        user: params.get("user")
      };
      const maGV = this.extractMaGvFromPayload(urlObj);
      const ts = params.get("timestamp") || params.get("ts") || "";
      const sig = params.get("signature") || params.get("sig") || "";
      return { maGV, ts, sig };
    };

    const fromSearch = readFrom(window.location.search);
    if (fromSearch && (fromSearch.maGV || (fromSearch.ts && fromSearch.sig))) {
      return fromSearch;
    }
    const fromHash = readFrom(window.location.hash);
    if (fromHash && (fromHash.maGV || (fromHash.ts && fromHash.sig))) {
      return fromHash;
    }
    return { maGV: "", ts: "", sig: "" };
  },

  _handleParentMessage(event) {
    if (!this.isAllowedParentOrigin(event.origin, event.source)) {
      return;
    }
    const data = event.data;
    if (!data || typeof data !== "object") return;

    const resolvedMaGV = this.extractMaGvFromPayload(data);
    if (resolvedMaGV && this._initialized) {
      this.prefillMaGV(resolvedMaGV);
    }

    if (data.type === "SET_DTU_SSO") {
      const ts = data.timestamp || data.ts;
      const sig = data.signature || data.sig;
      if (!resolvedMaGV || !ts || !sig) return;

      this._safeSet("session", "KLGD_FROM_SET_DTU", "1");

      // Nếu nhận được gói tin trước khi DOMContentLoaded/init() chạy xong -> lưu đệm để xử lý ngay khi init
      if (!this._initialized) {
        this._pendingSsoPayload = { maGV: resolvedMaGV, ts, sig };
        return;
      }

      const isDifferentUser =
        !this.currentUser ||
        String(this.currentUser.maGV || "").trim().toUpperCase() !== resolvedMaGV.toUpperCase();

      if (!this._ssoInProgress && isDifferentUser) {
        this.processSsoLogin(resolvedMaGV, ts, sig);
      }
    }
  },

  bindMessageListenerEarly() {
    if (this._messageListenerBound) return;
    this._messageListenerBound = true;
    window.addEventListener("message", (event) => this._handleParentMessage(event));
  },

  async init() {
    if (this._initialized) return;
    this._initialized = true;
    this.bindMessageListenerEarly();

    const inIframe = this._isInIframe();
    if (inIframe) {
      this._safeSet("session", "KLGD_FROM_SET_DTU", "1");
    }
    this.updateBackButtonVisibility();

    // 1. Ưu tiên xử lý gói tin SET_DTU_SSO đã đến sớm trước DOMContentLoaded
    if (this._pendingSsoPayload) {
      const pending = this._pendingSsoPayload;
      this._pendingSsoPayload = null;
      await this.processSsoLogin(pending.maGV, pending.ts, pending.sig);
      return;
    }

    // 2. Kiểm tra tham số SSO trên URL (?maGV=...&ts=...&sig=... hoặc #...)
    const { maGV: ssoMaGV, ts: ssoTs, sig: ssoSig } = this._extractUrlSsoParams();

    if (ssoMaGV) {
      this.prefillMaGV(ssoMaGV);
    }

    if (ssoMaGV && ssoTs && ssoSig) {
      this._safeSet("session", "KLGD_FROM_SET_DTU", "1");
      this.updateBackButtonVisibility();
      try {
        const cleanUrl = window.location.origin + window.location.pathname;
        window.history.replaceState({}, document.title, cleanUrl);
      } catch (_) {
        // Một số WebView/iframe hạn chế history.replaceState -> bỏ qua an toàn
      }
      await this.processSsoLogin(ssoMaGV, ssoTs, ssoSig);
      return;
    }

    // 3. Kiểm tra phiên làm việc còn hạn trong sessionStorage (an toàn khi storage bị chặn)
    const cfg = window.APP_CONFIG || {};
    const savedToken = this._safeGet("session", cfg.STORAGE_TOKEN_KEY);
    const savedUserRaw = this._safeGet("session", cfg.STORAGE_USER_KEY);
    if (savedToken && savedUserRaw) {
      try {
        const userObj = JSON.parse(savedUserRaw);
        if (userObj && userObj.maGV) {
          this.onLoginSuccess(userObj, savedToken);
          // Nếu đang trong iframe, vẫn báo sẵn sàng để SET@DTU đồng bộ nếu vừa đổi tài khoản
          if (inIframe) {
            this._postToParent({ type: "KLGD_IFRAME_READY" });
          }
          return;
        }
      } catch (_) {
        this.logout(true);
      }
    }

    // 4. Nếu nằm trong iframe của SET@DTU, hiện trạng thái chờ ngắn và phát tín hiệu xin SSO
    if (inIframe) {
      const ssoBox = document.getElementById("ssoLoadingBox");
      const loginForm = document.getElementById("loginForm");
      if (ssoBox) ssoBox.hidden = false;
      if (loginForm) loginForm.hidden = true;

      this._postToParent({ type: "KLGD_IFRAME_READY" });
      setTimeout(() => {
        if (!this.currentUser && !this._ssoInProgress) {
          this._postToParent({ type: "KLGD_IFRAME_READY" });
        }
      }, 600);

      // Nếu sau 2.5s không nhận được gói tin SSO từ trang cha -> mở form đăng nhập thủ công để không bị treo
      clearTimeout(this._ssoFallbackTimer);
      this._ssoFallbackTimer = setTimeout(() => {
        if (!this.currentUser && !this._ssoInProgress) {
          if (ssoBox) ssoBox.hidden = true;
          if (loginForm) loginForm.hidden = false;
        }
      }, 2500);
    } else {
      const ssoBox = document.getElementById("ssoLoadingBox");
      const loginForm = document.getElementById("loginForm");
      if (ssoBox) ssoBox.hidden = true;
      if (loginForm) loginForm.hidden = false;
    }
  },

  async processSsoLogin(maGV, ts, sig) {
    if (this._ssoInProgress) return;
    this._ssoInProgress = true;
    clearTimeout(this._ssoFallbackTimer);
    this.prefillMaGV(maGV);

    const ssoBox = document.getElementById("ssoLoadingBox");
    const loginForm = document.getElementById("loginForm");
    const errBox = document.getElementById("loginErrorMsg");

    if (ssoBox) ssoBox.hidden = false;
    if (loginForm) loginForm.hidden = true;
    if (errBox) errBox.textContent = "";

    try {
      const res = await window.GasApi.call("loginSSO", {
        maGV: String(maGV).trim(),
        timestamp: Number(ts),
        signature: String(sig).trim()
      });

      if (res && res.success && res.token && res.user) {
        this.onLoginSuccess(res.user, res.token);
      } else {
        if (ssoBox) ssoBox.hidden = true;
        if (loginForm) loginForm.hidden = false;
        if (errBox) {
          errBox.textContent = "❌ " + (res ? res.message : "Xác thực SSO thất bại. Vui lòng đăng nhập thủ công.");
        }
      }
    } catch (e) {
      if (ssoBox) ssoBox.hidden = true;
      if (loginForm) loginForm.hidden = false;
      if (errBox) {
        errBox.textContent = "❌ Lỗi kết nối SSO: " + e.message;
      }
    } finally {
      this._ssoInProgress = false;
    }
  },

  async handleManualLogin(event) {
    if (event && typeof event.preventDefault === "function") {
      event.preventDefault();
    }

    const uEl = document.getElementById("loginMaGV");
    const pEl = document.getElementById("loginPass");
    const btn = document.getElementById("btnLoginSubmit");
    const errBox = document.getElementById("loginErrorMsg");

    const u = uEl ? uEl.value.trim() : "";
    const p = pEl ? pEl.value.trim() : "";

    if (!u || !p) {
      if (errBox) errBox.textContent = "⚠️ Vui lòng nhập đầy đủ Mã Giảng Viên và Mật khẩu!";
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.textContent = "⏳ Đang xác thực...";
    }
    if (errBox) errBox.textContent = "";

    try {
      const res = await window.GasApi.call("loginManual", { maGV: u, password: p });

      if (btn) {
        btn.disabled = false;
        btn.textContent = "🔐 ĐĂNG NHẬP";
      }

      if (res && res.success && res.token && res.user) {
        this.onLoginSuccess(res.user, res.token);
      } else {
        if (errBox) errBox.textContent = "❌ " + (res ? res.message : "Đăng nhập thất bại!");
      }
    } catch (e) {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "🔐 ĐĂNG NHẬP";
      }
      if (errBox) errBox.textContent = "❌ Lỗi kết nối máy chủ: " + e.message;
    }
  },

  getRoleScope(userObj = this.currentUser) {
    const safeObj = userObj || {};
    if (safeObj.isAdmin === true) return "ADMIN";
    const explicit = String(safeObj.roleScope || "").trim().toUpperCase();
    if (["ADMIN", "SCHOOL", "FACULTY", "DEPT", "LECTURER"].includes(explicit)) {
      return explicit;
    }

    const combined = [safeObj.kyHieuCV, safeObj.kyHieuChucVu, safeObj.chucVu, safeObj.role]
      .filter(Boolean)
      .join(" ")
      .trim()
      .toUpperCase();
    const tokens = combined.split(/[^A-ZÀ-Ỹ0-9]+/).filter(Boolean);
    const hasToken = (arr) => arr.some(t => tokens.includes(t));
    const hasPhrase = (arr) => arr.some(p => combined.includes(p));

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
    if (safeObj.isManager === true) {
      return "DEPT";
    }
    return "LECTURER";
  },

  normalizeUserRoles(userObj) {
    const safeObj = userObj || {};
    const roleScope = this.getRoleScope(safeObj);
    const isAdmin = roleScope === "ADMIN";
    const isManager = roleScope !== "LECTURER";

    return {
      ...safeObj,
      role: safeObj.role || safeObj.chucVu || (isAdmin ? "ADMIN" : "GV"),
      roleScope: roleScope,
      isAdmin: isAdmin,
      isManager: isManager
    };
  },

  /**
   * Chỉ cấp quản lý (TBM, TK, PK, HT, PHT, ADMIN) mới được duyệt lớp ngoài danh mục TKB lên TKB nguồn.
   */
  canApproveNonTkbClasses(userObj = this.currentUser) {
    const u = this.normalizeUserRoles(userObj || {});
    return Boolean(u.isAdmin || u.isManager);
  },

  /**
   * Phương án B: Khóa hẳn ô Hệ số môn/Hệ số đối với GV thường; chỉ cấp quản lý mới được chỉnh sửa.
   */
  canEditCourseFactor(userObj = this.currentUser) {
    const u = this.normalizeUserRoles(userObj || {});
    return Boolean(u.isAdmin || u.isManager);
  },

  /**
   * Quyền cấu hình bảng Quy tắc hệ số đặc biệt theo sĩ số (DM_HE_SO_DAC_BIET) trên Web: Quản trị / Lãnh đạo Khoa.
   */
  canManageSpecialRules(userObj = this.currentUser) {
    const u = this.normalizeUserRoles(userObj || {});
    return Boolean(u.isAdmin || u.isManager);
  },

  /**
   * Trả về thông tin định danh người thao tác để ghi lịch sử chỉnh sửa vào cột AK (Log_Update) trên TKB.
   */
  getAuditUserMeta(fallbackMaGV = "") {
    const u = this.normalizeUserRoles(this.currentUser || {});
    const roleCode = u.isAdmin ? "ADMIN" : String(u.role || u.chucVu || (u.isManager ? "QL" : "GV")).trim();
    return {
      requesterMaGV: String(u.maGV || fallbackMaGV || "").trim(),
      requesterName: String(u.hoTen || "").trim(),
      requesterRole: roleCode,
      isAdmin: Boolean(u.isAdmin),
      isManager: Boolean(u.isManager)
    };
  },

  onLoginSuccess(rawUserObj, token) {
    clearTimeout(this._ssoFallbackTimer);
    const userObj = this.normalizeUserRoles(rawUserObj);
    this.currentUser = userObj;
    window.currentUser = userObj;
    window.CURRENT_SESSION_TOKEN = token;

    const cfg = window.APP_CONFIG || {};
    this._safeSet("session", cfg.STORAGE_TOKEN_KEY, token);
    this._safeSet("session", cfg.STORAGE_USER_KEY, JSON.stringify(userObj));

    const overlay = document.getElementById("loginOverlay");
    const main = document.getElementById("mainContainer");
    if (overlay) overlay.hidden = true;
    if (main) main.hidden = false;

    this.updateBackButtonVisibility();

    const roleLabel = userObj.isAdmin ? "ADMIN" : (userObj.role || "Giảng viên");
    const badge = document.getElementById("userInfoBadge");
    if (badge) {
      badge.textContent = `👤 ${userObj.hoTen} (${userObj.maGV}) — ${roleLabel}`;
    }

    document.querySelectorAll(".manager-only").forEach(el => {
      el.hidden = !(userObj.isAdmin || userObj.isManager);
    });
    document.querySelectorAll(".admin-only").forEach(el => {
      el.hidden = !userObj.isAdmin;
    });

    if (window.TeachersModule && typeof window.TeachersModule.applyRoleFilterVisibility === "function") {
      window.TeachersModule.applyRoleFilterVisibility();
    }

    if (window.AppMain && typeof window.AppMain.switchTab === "function") {
      window.AppMain.switchTab("tab-teachers");
    }

    if (window.TeachersModule) {
      if (typeof window.TeachersModule.initStartupData === "function") {
        window.TeachersModule.initStartupData();
      } else {
        window.TeachersModule.checkMasterLockOnStartup();
        window.TeachersModule.reloadTeachersList();
      }
    }

    if ((userObj.isAdmin || userObj.isManager) && window.CoursesModule) {
      window.CoursesModule.loadDmhp();
    }
  },

  backToSetDtu() {
    if (this._isInIframe()) {
      this._postToParent({ type: "KLGD_CLOSE_IFRAME" });
      return;
    }
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.focus();
        window.close();
        return;
      }
    } catch (_) {}
    if (window.APP_CONFIG && window.APP_CONFIG.SET_DTU_URL) {
      window.location.href = window.APP_CONFIG.SET_DTU_URL;
    }
  },

  logout(silent = false) {
    clearTimeout(this._ssoFallbackTimer);
    const cfg = window.APP_CONFIG || {};
    this._safeRemove("session", cfg.STORAGE_TOKEN_KEY);
    this._safeRemove("session", cfg.STORAGE_USER_KEY);
    this._safeRemove("local", cfg.STORAGE_TOKEN_KEY);
    this._safeRemove("local", cfg.STORAGE_USER_KEY);

    window.CURRENT_SESSION_TOKEN = "";
    this.currentUser = null;
    window.currentUser = null;

    // Đóng mọi modal đang mở
    document.querySelectorAll("dialog[open]").forEach((dlg) => {
      try { dlg.close(); } catch (_) {}
    });

    // Dọn cache dữ liệu của phiên trước để tránh rò rỉ giữa các tài khoản
    if (window.TeachersModule) {
      window.TeachersModule.allTeachers = [];
      window.TeachersModule.filteredTeachers = [];
      if (window.TeachersModule.selectedMaGvs && typeof window.TeachersModule.selectedMaGvs.clear === "function") {
        window.TeachersModule.selectedMaGvs.clear();
      }
      window.TeachersModule.globalIsMasterLocked = false;
      const masterBanner = document.getElementById("masterLockBanner");
      if (masterBanner) masterBanner.hidden = true;
      const selBar = document.getElementById("teachersSelectionBar");
      if (selBar) selBar.hidden = true;
    }
    if (window.CoursesModule) {
      window.CoursesModule.allClasses = [];
      window.CoursesModule.filteredClasses = [];
      window.CoursesModule.dmhpMasterData = [];
      window.CoursesModule.specialRules = [];
      window.CoursesModule.specialRulesLoaded = false;
      window.CoursesModule.expandedCards.clear();
    }
    if (window.DetailsModule) {
      window.DetailsModule.currentMaGV = null;
      window.DetailsModule.hasUnsavedChanges = false;
      window.DetailsModule.isLocked = false;
      window.DetailsModule.isMasterLocked = false;
      window.DetailsModule.isIndividualLocked = false;
      window.DetailsModule.catalogList = [];
      window.DetailsModule.specialRules = [];
      window.DetailsModule.specialRulesMap = {};
      window.DetailsModule.specialRulesLoaded = false;
    }
    if (window.ReportsModule) {
      if (typeof window.ReportsModule._revokePdfBlobUrl === "function") {
        window.ReportsModule._revokePdfBlobUrl();
      }
      window.ReportsModule._pdfPreviewData = null;
      window.ReportsModule._lastSummaryResult = null;
      window.ReportsModule.currentDownloadUrl = "";
      window.ReportsModule._isExportingPdf = false;
      const lastSummaryBtn = document.getElementById("btnOpenLastSummary");
      if (lastSummaryBtn) lastSummaryBtn.hidden = true;
    }

    const pEl = document.getElementById("loginPass");
    const errBox = document.getElementById("loginErrorMsg");
    if (pEl) pEl.value = "";
    if (errBox && !silent) errBox.textContent = "";

    const main = document.getElementById("mainContainer");
    const overlay = document.getElementById("loginOverlay");
    const loginForm = document.getElementById("loginForm");
    const ssoBox = document.getElementById("ssoLoadingBox");

    if (main) main.hidden = true;
    if (overlay) overlay.hidden = false;
    if (loginForm) loginForm.hidden = false;
    if (ssoBox) ssoBox.hidden = true;

    // Nếu phiên cũ tự hết hạn khi đang nhúng trong iframe SET@DTU, tự động xin lại SSO (chống lặp vô hạn)
    if (silent && this._isInIframe() && !this._sessionRefreshRequested) {
      this._sessionRefreshRequested = true;
      this._postToParent({ type: "KLGD_IFRAME_READY", reason: "SESSION_EXPIRED" });
      setTimeout(() => {
        this._sessionRefreshRequested = false;
      }, 15000);
    }
  }
};

// Lắng nghe gói tin SET_DTU_SSO ngay khi file JS nạp xong (không chờ DOMContentLoaded)
window.AuthModule.bindMessageListenerEarly();

window.AuthSso = window.AuthModule;
window.AuthSSO = window.AuthModule;
