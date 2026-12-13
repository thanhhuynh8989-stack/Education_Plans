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
      if (btnBack) btnBack.style.display = "inline-block";
      window.parent.postMessage({ type: "KLGD_IFRAME_READY" }, "*");
    } else {
      const ssoBox = document.getElementById("ssoLoadingBox");
      const loginForm = document.getElementById("loginForm");
      if (ssoBox) ssoBox.style.display = "none";
      if (loginForm) loginForm.style.display = "block";
    }
  },

  async processSsoLogin(maGV, ts, sig) {
    if (this._ssoInProgress) return;
    this._ssoInProgress = true;
    this.prefillMaGV(maGV);

    const ssoBox = document.getElementById("ssoLoadingBox");
    const loginForm = document.getElementById("loginForm");
    const errBox = document.getElementById("loginErrorMsg");

    if (ssoBox) ssoBox.style.display = "block";
    if (loginForm) loginForm.style.display = "none";
    if (errBox) errBox.innerText = "";

    try {
      const res = await window.GasApi.call("loginSSO", {
        maGV: String(maGV).trim(),
        timestamp: Number(ts),
        signature: String(sig).trim()
      });

      if (res && res.success && res.token && res.user) {
        this.onLoginSuccess(res.user, res.token);
      } else {
        if (ssoBox) ssoBox.style.display = "none";
        if (loginForm) loginForm.style.display = "block";
        if (errBox) {
          errBox.innerText = "❌ " + (res ? res.message : "Xác thực SSO thất bại. Vui lòng đăng nhập thủ công.");
        }
      }
    } catch (e) {
      if (ssoBox) ssoBox.style.display = "none";
      if (loginForm) loginForm.style.display = "block";
      if (errBox) {
        errBox.innerText = "❌ Lỗi kết nối SSO: " + e.message;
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
      if (errBox) errBox.innerText = "⚠️ Vui lòng nhập đầy đủ Mã Giảng Viên và Mật khẩu!";
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.innerText = "⏳ Đang xác thực...";
    }
    if (errBox) errBox.innerText = "";

    try {
      const res = await window.GasApi.call("loginManual", { maGV: u, password: p });

      if (btn) {
        btn.disabled = false;
        btn.innerText = "🔐 ĐĂNG NHẬP";
      }

      if (res && res.success && res.token && res.user) {
        this.onLoginSuccess(res.user, res.token);
      } else {
        if (errBox) errBox.innerText = "❌ " + (res ? res.message : "Đăng nhập thất bại!");
      }
    } catch (e) {
      if (btn) {
        btn.disabled = false;
        btn.innerText = "🔐 ĐĂNG NHẬP";
      }
      if (errBox) errBox.innerText = "❌ Lỗi kết nối máy chủ: " + e.message;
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
    if (overlay) overlay.style.display = "none";
    if (main) main.style.display = "block";

    const roleLabel = userObj.isAdmin ? "ADMIN" : (userObj.role || "Giảng viên");
    const badge = document.getElementById("userInfoBadge");
    if (badge) {
      badge.innerText = `👤 ${userObj.hoTen} (${userObj.maGV}) — Vai trò: ${roleLabel}`;
    }

    document.querySelectorAll(".manager-only").forEach(el => {
      el.style.display = (userObj.isAdmin || userObj.isManager) ? "" : "none";
    });
    document.querySelectorAll(".admin-only").forEach(el => {
      el.style.display = userObj.isAdmin ? "" : "none";
    });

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
      window.parent.postMessage({ type: "KLGD_CLOSE_IFRAME" }, "*");
    } else if (window.APP_CONFIG && window.APP_CONFIG.SET_DTU_URL) {
      window.location.href = window.APP_CONFIG.SET_DTU_URL;
    }
  },

  logout() {
    sessionStorage.removeItem(window.APP_CONFIG.STORAGE_TOKEN_KEY);
    sessionStorage.removeItem(window.APP_CONFIG.STORAGE_USER_KEY);
    window.CURRENT_SESSION_TOKEN = "";
    this.currentUser = null;
    window.currentUser = null;

    const main = document.getElementById("mainContainer");
    const overlay = document.getElementById("loginOverlay");
    const loginForm = document.getElementById("loginForm");
    const ssoBox = document.getElementById("ssoLoadingBox");

    if (main) main.style.display = "none";
    if (overlay) overlay.style.display = "flex";
    if (loginForm) loginForm.style.display = "block";
    if (ssoBox) ssoBox.style.display = "none";
  }
};

window.AuthSso = window.AuthModule;
window.AuthSSO = window.AuthModule;
