// ============================================================================
// MODULE XÁC THỰC ĐĂNG NHẬP & ĐỒNG BỘ SSO TỪ SET@DTU (js/auth-sso.js)
// ============================================================================
window.AuthSso = {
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
      // Xóa tham số khỏi thanh địa chỉ cho sạch sau khi đã đọc
      window.history.replaceState({}, document.title, window.location.pathname);
      this.verifySsoPayload(maGV, ts, sig);
      return;
    }

    // 3. Nếu đã có phiên đăng nhập lưu sẵn trong sessionStorage
    const savedToken = sessionStorage.getItem(window.APP_CONFIG.STORAGE_TOKEN_KEY);
    const savedUser = sessionStorage.getItem(window.APP_CONFIG.STORAGE_USER_KEY);
    if (savedToken && savedUser) {
      try {
        const userObj = JSON.parse(savedUser);
        window.MainApp.onAuthenticated(userObj);
        return;
      } catch (e) {
        sessionStorage.clear();
      }
    }

    // 4. Thông báo sẵn sàng nhận SSO nếu đang nằm trong iframe SET@DTU
    if (window.self !== window.top) {
      window.parent.postMessage({ type: "KLGD_IFRAME_READY" }, "*");
    }

    // 5. Hiển thị màn hình đăng nhập thủ công nếu chưa có phiên
    this.showLoginScreen();
  },

  async verifySsoPayload(maGV, ts, sig) {
    const errBox = document.getElementById("loginErrorBox");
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
      sessionStorage.setItem(window.APP_CONFIG.STORAGE_TOKEN_KEY, res.token);
      sessionStorage.setItem(window.APP_CONFIG.STORAGE_USER_KEY, JSON.stringify(res.user));
      if (errBox) errBox.style.display = "none";
      window.MainApp.onAuthenticated(res.user);
    } else {
      this.showLoginScreen();
      if (errBox) {
        errBox.style.display = "block";
        errBox.style.color = "#d93025";
        errBox.innerText = "❌ Đồng bộ SSO thất bại: " + (res ? res.message : "Lỗi kết nối máy chủ!");
      }
    }
  },

  async handleManualLogin(event) {
    if (event) event.preventDefault();
    const maGV = document.getElementById("loginMaGV").value.trim();
    const password = document.getElementById("loginPassword").value.trim();
    const btn = document.getElementById("btnLoginSubmit");
    const errBox = document.getElementById("loginErrorBox");

    if (!maGV || !password) return;

    btn.disabled = true;
    btn.innerText = "⏳ Đang xác thực...";
    if (errBox) errBox.style.display = "none";

    const res = await window.GasApi.call("loginManual", {
      maGV: maGV,
      password: password
    });

    btn.disabled = false;
    btn.innerText = "🔐 ĐĂNG NHẬP";

    if (res && res.success && res.token && res.user) {
      sessionStorage.setItem(window.APP_CONFIG.STORAGE_TOKEN_KEY, res.token);
      sessionStorage.setItem(window.APP_CONFIG.STORAGE_USER_KEY, JSON.stringify(res.user));
      window.MainApp.onAuthenticated(res.user);
    } else {
      if (errBox) {
        errBox.style.display = "block";
        errBox.style.color = "#d93025";
        errBox.innerText = "❌ " + (res ? res.message : "Đăng nhập thất bại!");
      }
    }
  },

  showLoginScreen() {
    const loginView = document.getElementById("loginView");
    const appView = document.getElementById("appView");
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
    sessionStorage.removeItem(window.APP_CONFIG.STORAGE_TOKEN_KEY);
    sessionStorage.removeItem(window.APP_CONFIG.STORAGE_USER_KEY);
    sessionStorage.removeItem("KLGD_FROM_SET_DTU");
    this.showLoginScreen();
  }
};

window.AuthSSO = window.AuthSso;
window.AuthModule = window.AuthSso;
