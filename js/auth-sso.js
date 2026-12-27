// ============================================================================
// MODULE XÁC THỰC & ĐỒNG BỘ SSO VỚI ỨNG DỤNG SET@DTU (URL + POSTMESSAGE)
// ============================================================================
window.AuthModule = {
  currentUser: null,
  _ssoInProgress: false,
  _initialized: false,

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

  _resolveParentTargetOrigin() {
    const allowed = (window.APP_CONFIG && window.APP_CONFIG.ALLOWED_PARENT_ORIGINS) || [];
    if (document.referrer) {
      try {
        const refOrigin = new URL(document.referrer).origin;
        if (allowed.includes(refOrigin)) return refOrigin;
      } catch (_) {
        // Bỏ qua referrer không hợp lệ
      }
    }
    return "*";
  },

  async init() {
    if (this._initialized) return;
    this._initialized = true;

    const allowedOrigins = (window.APP_CONFIG && window.APP_CONFIG.ALLOWED_PARENT_ORIGINS) || [];

    // 1. Lắng nghe gói tin postMessage từ SET@DTU
    window.addEventListener("message", async (event) => {
      if (allowedOrigins.length > 0 && !allowedOrigins.includes(event.origin)) {
        return;
      }
      const data = event.data;
      if (!data || typeof data !== "object") return;

      const resolvedMaGV = this.extractMaGvFromPayload(data);
      if (resolvedMaGV) {
        this.prefillMaGV(resolvedMaGV);
      }

      if (data.type === "SET_DTU_SSO") {
        const ts = data.timestamp || data.ts;
        const sig = data.signature || data.sig;
        if (resolvedMaGV && ts && sig && !this._ssoInProgress && !this.currentUser) {
          await this.processSsoLogin(resolvedMaGV, ts, sig);
        }
      }
    });

    // 2. Kiểm tra tham số SSO trên URL
    const urlParams = new URLSearchParams(window.location.search);
    const urlObj = {
      maGV: urlParams.get("maGV"),
      ma_gv: urlParams.get("ma_gv"),
      username: urlParams.get("username"),
      userCode: urlParams.get("userCode"),
      user: urlParams.get("user")
    };
    const ssoMaGV = this.extractMaGvFromPayload(urlObj);
    const ssoTs = urlParams.get("timestamp") || urlParams.get("ts");
    const ssoSig = urlParams.get("signature") || urlParams.get("sig");

    if (ssoMaGV) {
      this.prefillMaGV(ssoMaGV);
    }

    if (ssoMaGV && ssoTs && ssoSig) {
      const cleanUrl = window.location.origin + window.location.pathname;
      window.history.replaceState({}, document.title, cleanUrl);
      await this.processSsoLogin(ssoMaGV, ssoTs, ssoSig);
      return;
    }

    // 3. Kiểm tra phiên làm việc còn hạn trong sessionStorage
    const savedToken = sessionStorage.getItem(window.APP_CONFIG.STORAGE_TOKEN_KEY);
    const savedUserRaw = sessionStorage.getItem(window.APP_CONFIG.STORAGE_USER_KEY);
    if (savedToken && savedUserRaw) {
      try {
        const userObj = JSON.parse(savedUserRaw);
        if (userObj && userObj.maGV) {
          this.onLoginSuccess(userObj, savedToken);
          return;
        }
      } catch (e) {
        this.logout(true);
      }
    }

    // 4. Nếu nằm trong iframe của SET@DTU, phát tín hiệu xin thông tin SSO
    if (window.self !== window.top) {
      const btnBack = document.getElementById("btnBackToSetDtu");
      if (btnBack) btnBack.hidden = false;
      window.parent.postMessage({ type: "KLGD_IFRAME_READY" }, this._resolveParentTargetOrigin());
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

  normalizeUserRoles(userObj) {
    const roleUpper = String(userObj.role || "").trim().toUpperCase();
    const isAdmin = ["ADMIN", "PDT", "PHÒNG ĐÀO TẠO", "SUPERADMIN"].some(r => roleUpper.includes(r));
    return {
      ...userObj,
      isAdmin: isAdmin,
      isManager: Boolean(userObj.isManager || isAdmin)
    };
  },

  onLoginSuccess(rawUserObj, token) {
    const userObj = this.normalizeUserRoles(rawUserObj);
    this.currentUser = userObj;
    window.currentUser = userObj;
    window.CURRENT_SESSION_TOKEN = token;

    sessionStorage.setItem(window.APP_CONFIG.STORAGE_TOKEN_KEY, token);
    sessionStorage.setItem(window.APP_CONFIG.STORAGE_USER_KEY, JSON.stringify(userObj));

    const overlay = document.getElementById("loginOverlay");
    const main = document.getElementById("mainContainer");
    if (overlay) overlay.hidden = true;
    if (main) main.hidden = false;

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

    if (window.AppMain && typeof window.AppMain.switchTab === "function") {
      window.AppMain.switchTab("tab-teachers");
    }

    if (window.TeachersModule) {
      window.TeachersModule.checkMasterLockOnStartup();
      window.TeachersModule.reloadTeachersList();
    }

    if ((userObj.isAdmin || userObj.isManager) && window.CoursesModule) {
      window.CoursesModule.loadDmhp();
    }
  },

  backToSetDtu() {
    if (window.self !== window.top) {
      window.parent.postMessage({ type: "KLGD_CLOSE_IFRAME" }, this._resolveParentTargetOrigin());
    } else if (window.APP_CONFIG && window.APP_CONFIG.SET_DTU_URL) {
      window.location.href = window.APP_CONFIG.SET_DTU_URL;
    }
  },

  logout(silent = false) {
    const cfg = window.APP_CONFIG || {};
    sessionStorage.removeItem(cfg.STORAGE_TOKEN_KEY);
    sessionStorage.removeItem(cfg.STORAGE_USER_KEY);
    localStorage.removeItem(cfg.STORAGE_TOKEN_KEY);
    localStorage.removeItem(cfg.STORAGE_USER_KEY);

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
    }
    if (window.CoursesModule) {
      window.CoursesModule.allClasses = [];
      window.CoursesModule.filteredClasses = [];
      window.CoursesModule.dmhpMasterData = [];
      window.CoursesModule.expandedCards.clear();
    }
    if (window.DetailsModule) {
      window.DetailsModule.currentMaGV = null;
      window.DetailsModule.hasUnsavedChanges = false;
      window.DetailsModule.catalogList = [];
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
  }
};

window.AuthSso = window.AuthModule;
window.AuthSSO = window.AuthModule;
