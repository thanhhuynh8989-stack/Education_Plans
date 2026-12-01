// ============================================================================
// MODULE XÁC THỰC ĐĂNG NHẬP & ĐỒNG BỘ SSO TỪ SET@DTU (js/auth-sso.js)
// ============================================================================
window.AuthSso = {
  getStorageKeys() {
    const cfg = window.APP_CONFIG || {};
    return {
      tokenKey: cfg.STORAGE_TOKEN_KEY || "KLGD_DTU_SESSION_TOKEN",
      userKey: cfg.STORAGE_USER_KEY || "KLGD_DTU_CURRENT_USER"
    };
  },

  saveSession(token, user) {
    const { tokenKey, userKey } = this.getStorageKeys();
    const userStr = JSON.stringify(user);
    // Lưu đồng thời vào cả sessionStorage và localStorage để api.js & main.js luôn đọc được
    sessionStorage.setItem(tokenKey, token);
    sessionStorage.setItem(userKey, userStr);
    localStorage.setItem(tokenKey, token);
    localStorage.setItem(userKey, userStr);
    window.CURRENT_SESSION_TOKEN = token;
    window.CURRENT_USER = user;
  },

  clearSession() {
    const { tokenKey, userKey } = this.getStorageKeys();
    sessionStorage.removeItem(tokenKey);
    sessionStorage.removeItem(userKey);
    sessionStorage.removeItem("KLGD_FROM_SET_DTU");
    localStorage.removeItem(tokenKey);
    localStorage.removeItem(userKey);
    window.CURRENT_SESSION_TOKEN = null;
    window.CURRENT_USER = null;
  },

  init() {
    // 1. Lắng nghe postMessage nếu chạy trong iframe của SET@DTU
    window.addEventListener("message", async (event) => {
      const allowed = (window.APP_CONFIG && window.APP_CONFIG.ALLOWED_PARENT_ORIGINS) || [];
      if (allowed.length > 0 && !allowed.includes(event.origin)) return;

      const data = event.data;
      if (data && data.type === "SET_DTU_SSO" && data.maGV && data.ts && data.sig) {
        sessionStorage.setItem("KLGD_FROM_SET_DTU", "1");
        await this.verifySsoPayload(data.maGV, data.ts, data.sig);
      }
    });

    // 2. Kiểm tra tham số SSO trên URL (?maGV=...&ts=...&sig=...)
    const params = new URLSearchParams(window.location.search);
    const maGV = params.get("maGV");
    const ts = params.get("ts");
    const sig = params.get("sig");

    if (maGV && ts && sig) {
      sessionStorage.setItem("KLGD_FROM_SET_DTU", "1");
      window.history.replaceState({}, document.title, window.location.pathname);
      this.verifySsoPayload(maGV, ts, sig);
      return;
    }

    // 3. Khôi phục phiên nếu đã lưu sẵn
    const { tokenKey, userKey } = this.getStorageKeys();
    const savedToken = sessionStorage.getItem(tokenKey) || localStorage.getItem(tokenKey);
    const savedUser = sessionStorage.getItem(userKey) || localStorage.getItem(userKey);

    if (savedToken && savedUser) {
      try {
        const userObj = JSON.parse(savedUser);
        this.saveSession(savedToken, userObj);
        this.enterApp(userObj);
        return;
      } catch (e) {
        this.clearSession();
      }
    }

    // 4. Báo sẵn sàng nhận SSO nếu nằm trong iframe
    if (window.self !== window.top) {
      window.parent.postMessage({ type: "KLGD_IFRAME_READY" }, "*");
    }

    this.showLoginScreen();
  },

  enterApp(userObj) {
    const loginView = document.getElementById("loginView") || document.getElementById("loginScreen");
    const appView = document.getElementById("appView") || document.getElementById("mainApp");
    if (loginView) loginView.style.display = "none";
    if (appView) appView.style.display = "block";

    this.updateBackButtonVisibility();

    if (window.MainApp) {
      if (typeof window.MainApp.onAuthenticated === "function") {
        window.MainApp.onAuthenticated(userObj);
      } else if (typeof window.MainApp.initApp === "function") {
        window.MainApp.initApp(userObj);
      }
    }
  },

  async verifySsoPayload(maGV, ts, sig) {
    const errBox = document.getElementById("loginErrorBox") || document.getElementById("loginError");
    if (errBox) {
      errBox.style.display = "block";
      errBox.style.color = "#1a73e8";
      errBox.innerText = "⏳ Đang đồng bộ tài khoản từ SET@DTU...";
    }

    const res = await window.GasApi.call("loginWithSSO", {
      maGV: maGV,
      ts: Number(ts),
      sig: sig
    });

    if (res && res.success && res.token && res.user) {
      this.saveSession(res.token, res.user);
      if (errBox) errBox.style.display = "none";
      this.enterApp(res.user);
    } else {
      this.showLoginScreen();
      if (errBox) {
        errBox.style.display = "block";
        errBox.style.color = "#d93025";
        errBox.innerText = "❌ Đồng bộ SSO thất bại: " + (res ? (res.message || res.msg) : "Lỗi kết nối máy chủ!");
      }
    }
  },

  async handleManualLogin(event) {
    if (event) event.preventDefault();
    const form = event && event.target ? event.target : document;

    // Tự động tìm đúng ô nhập Mã GV và Mật khẩu dù ID đặt tên gì
    const maInput =
      document.getElementById("loginMaGV") ||
      document.getElementById("manualMaGV") ||
      document.getElementById("maGV") ||
      form.querySelector('input[type="text"]');

    const passInput =
      document.getElementById("loginPassword") ||
      document.getElementById("manualPassword") ||
      document.getElementById("password") ||
      form.querySelector('input[type="password"]');

    const btn =
      document.getElementById("btnLoginSubmit") ||
      form.querySelector('button[type="submit"]') ||
      form.querySelector("button");

    const errBox = document.getElementById("loginErrorBox") || document.getElementById("loginError");

    const maGV = maInput ? maInput.value.trim() : "";
    const password = passInput ? passInput.value.trim() : "";

    if (!maGV || !password) {
      alert("Vui lòng nhập đầy đủ Mã Giảng Viên và Mật khẩu!");
      return;
    }

    const oldBtnText = btn ? btn.innerText : "";
    if (btn) {
      btn.disabled = true;
      btn.innerText = "⏳ Đang xác thực...";
    }
    if (errBox) errBox.style.display = "none";

    const res = await window.GasApi.call("loginManual", {
      maGV: maGV,
      password: password
    });

    if (btn) {
      btn.disabled = false;
      btn.innerText = oldBtnText || "🔐 ĐĂNG NHẬP";
    }

    if (res && res.success && res.token && res.user) {
      this.saveSession(res.token, res.user);
      this.enterApp(res.user);
    } else {
      if (errBox) {
        errBox.style.display = "block";
        errBox.style.color = "#d93025";
        errBox.innerText = "❌ " + (res ? (res.message || res.msg) : "Đăng nhập thất bại!");
      } else {
        alert("❌ " + (res ? (res.message || res.msg) : "Đăng nhập thất bại!"));
      }
    }
  },

  showLoginScreen() {
    const loginView = document.getElementById("loginView") || document.getElementById("loginScreen");
    const appView = document.getElementById("appView") || document.getElementById("mainApp");
    if (loginView) loginView.style.display = "flex";
    if (appView) appView.style.display = "none";
  },

  updateBackButtonVisibility() {
    const btnBack = document.getElementById("btnBackToSetDtu");
    if (!btnBack) return;

    const isInIframe = (window.self !== window.top);
    const isFromSetDtu = sessionStorage.getItem("KLGD_FROM_SET_DTU") === "1" || !!window.opener;
    btnBack.style.display = (!isInIframe && isFromSetDtu) ? "inline-flex" : "none";
  },

  backToSetDtu() {
    const targetUrl = (window.APP_CONFIG && window.APP_CONFIG.SET_DTU_URL) || "https://thanhhuynh8989-stack.github.io/";
    if (window.opener && !window.opener.closed) {
      window.opener.focus();
      window.close();
    } else {
      window.location.href = targetUrl;
    }
  },

  logout() {
    if (!confirm("Bạn có chắc muốn đăng xuất khỏi Hệ thống Khối lượng?")) return;
    this.clearSession();
    this.showLoginScreen();
  }
};

window.AuthSSO = window.AuthSso;
window.AuthModule = window.AuthSso;
