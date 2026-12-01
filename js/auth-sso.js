// ============================================================================
// MODULE XÁC THỰC ĐĂNG NHẬP, TỰ ĐIỀN & ĐỒNG BỘ SSO TỪ SET@DTU (js/auth-sso.js)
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

  // Tự động điền Mã GV vào ô input trên màn hình đăng nhập
  prefillMaGV(maGV) {
    if (!maGV) return;
    const clean = String(maGV).trim().toUpperCase();
    const maInput =
      document.getElementById("loginMaGV") ||
      document.getElementById("manualMaGV") ||
      document.getElementById("maGV") ||
      document.querySelector('#loginView input[type="text"], #loginScreen input[type="text"], form input[type="text"]');
    if (maInput && !maInput.value) {
      maInput.value = clean;
    }
  },

  init() {
    let ssoHandled = false;

    // 1. Lắng nghe postMessage từ SET@DTU (khi chạy trong iframe)
    window.addEventListener("message", async (event) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;

      if (data.maGV) this.prefillMaGV(data.maGV);

      if (data.type === "SET_DTU_SSO" && data.maGV && data.ts && data.sig && !ssoHandled) {
        ssoHandled = true;
        sessionStorage.setItem("KLGD_FROM_SET_DTU", "1");
        await this.verifySsoPayload(data.maGV, data.ts, data.sig);
      }
    });

    // 2. Đọc tham số trên URL (?maGV=...&ts=...&sig=...)
    const params = new URLSearchParams(window.location.search);
    const maGV = params.get("maGV");
    const ts = params.get("ts");
    const sig = params.get("sig");

    if (maGV) {
      this.prefillMaGV(maGV);
    }

    if (maGV && ts && sig) {
      ssoHandled = true;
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

    // 4. Nếu nằm trong iframe của SET@DTU, phát tín hiệu yêu cầu SSO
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
      } else if (typeof window.MainApp.init === "function") {
        window.MainApp.init(userObj);
      } else if (typeof window.MainApp.loadInitialData === "function") {
        window.MainApp.loadInitialData(userObj);
      }
    }
  },

  async verifySsoPayload(maGV, ts, sig) {
    this.prefillMaGV(maGV);
    const errBox = document.getElementById("loginErrorBox") || document.getElementById("loginError");
    if (errBox) {
      errBox.style.display = "block";
      errBox.style.color = "#1a73e8";
      errBox.innerText = "⏳ Đang đồng bộ tài khoản từ SET@DTU...";
    }

    try {
      const res = await window.GasApi.call("ssoLogin", {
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
        const errMsg = "❌ Đồng bộ SSO thất bại: " + (res ? (res.message || res.msg || JSON.stringify(res)) : "Lỗi kết nối máy chủ!");
        if (errBox) {
          errBox.style.display = "block";
          errBox.style.color = "#d93025";
          errBox.innerText = errMsg;
        } else {
          alert(errMsg);
        }
      }
    } catch (e) {
      this.showLoginScreen();
      alert("❌ Lỗi kết nối SSO: " + e.message);
    }
  },

  async handleManualLogin(event) {
    if (event) event.preventDefault();
    const form = event && event.target ? event.target : document;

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

    try {
      const res = await window.GasApi.call("login", {
        username: maGV,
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
        const errMsg = "❌ " + (res ? (res.message || res.msg || JSON.stringify(res)) : "Không nhận được phản hồi từ Server!");
        if (errBox) {
          errBox.style.display = "block";
          errBox.style.color = "#d93025";
          errBox.innerText = errMsg;
        }
        alert(errMsg);
      }
    } catch (e) {
      if (btn) {
        btn.disabled = false;
        btn.innerText = oldBtnText || "🔐 ĐĂNG NHẬP";
      }
      alert("❌ Lỗi xác thực: " + e.message);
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

// Tự động gắn sự kiện đăng nhập & khởi chạy AuthSso khi DOM tải xong
document.addEventListener("DOMContentLoaded", function () {
  // 1. Gắn sự kiện cho mọi form trên màn hình đăng nhập
  const loginForm = document.querySelector("#loginView form, #loginScreen form, form");
  if (loginForm) {
    loginForm.addEventListener("submit", function (e) {
      window.AuthSso.handleManualLogin(e);
    });
  }

  // 2. Gắn trực tiếp sự kiện click vào nút Đăng nhập (phòng trường hợp nút không nằm trong <form>)
  const loginBtn =
    document.getElementById("btnLoginSubmit") ||
    document.querySelector("#loginView button, #loginScreen button, form button, button");
  if (loginBtn) {
    loginBtn.addEventListener("click", function (e) {
      window.AuthSso.handleManualLogin(e);
    });
  }

  // 3. Tự động chạy AuthSso.init() nếu index.html chưa gọi
  if (!window.__AUTH_SSO_INITIALIZED__) {
    window.__AUTH_SSO_INITIALIZED__ = true;
    window.AuthSso.init();
  }
});
