// ============================================================================
// MODULE XÁC THỰC & ĐỒNG BỘ SSO VỚI ỨNG DỤNG SET@DTU (URL + POSTMESSAGE)
// ============================================================================
window.AuthModule = {
  currentUser: null,
  _ssoInProgress: false,
  _initialized: false,

  /**
   * Tự động điền Mã GV vào ô input trên màn hình đăng nhập
   */
  prefillMaGV(maGV) {
    if (!maGV) return;
    const cleanMa = String(maGV).trim().toUpperCase();
    const inputMa = document.getElementById("loginMaGV");
    if (inputMa && !inputMa.value) {
      inputMa.value = cleanMa;
    }
  },

  /**
   * Khởi tạo kiểm tra SSO hoặc phiên đăng nhập hiện có
   */
  async init() {
    if (this._initialized) return;
    this._initialized = true;

    // 1. Lắng nghe gói tin postMessage từ SET@DTU (khi nhúng trong iframe)
    window.addEventListener("message", async (event) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;

      // Tự động điền sẵn user nếu gói tin có kèm maGV
      if (data.maGV) {
        this.prefillMaGV(data.maGV);
      }

      if (data.type === "SET_DTU_SSO") {
        const { maGV, ts, sig } = data;
        if (maGV && ts && sig && !this._ssoInProgress && !this.currentUser) {
          await this.processSsoLogin(maGV, ts, sig);
        }
      }
    });

    // 2. Kiểm tra tham số SSO trên URL (?maGV=...&ts=...&sig=...)
    const urlParams = new URLSearchParams(window.location.search);
    const ssoMaGV = urlParams.get("maGV");
    const ssoTs = urlParams.get("ts");
    const ssoSig = urlParams.get("sig");

    if (ssoMaGV) {
      this.prefillMaGV(ssoMaGV);
    }

    if (ssoMaGV && ssoTs && ssoSig) {
      // Xóa tham số nhạy cảm khỏi thanh địa chỉ ngay lập tức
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

    // 4. Nếu nằm trong iframe của SET@DTU, chủ động phát tín hiệu xin thông tin SSO
    if (window.self !== window.top) {
      window.parent.postMessage({ type: "KLGD_IFRAME_READY" }, "*");
    }

    if (window.self === window.top) {
      const ssoBox = document.getElementById("ssoLoadingBox");
      const loginForm = document.getElementById("loginForm");
      if (ssoBox) ssoBox.style.display = "none";
      if (loginForm) loginForm.style.display = "block";
    }
  },

  /**
   * Xử lý đăng nhập tự động qua chữ ký SSO từ SET@DTU
   */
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
      const res = await window.GasApi.call("ssoLogin", {
        maGV: String(maGV).trim(),
        ts: Number(ts),
        sig: String(sig).trim()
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

  /**
   * Xử lý đăng nhập thủ công trên Form (Chặn reload trang mặc định)
   */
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
      const res = await window.GasApi.call("login", { username: u, password: p });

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

  /**
   * Hàm điều phối duy nhất sau khi đăng nhập thành công
   */
  onLoginSuccess(userObj, token) {
    this.currentUser = userObj;
    window.currentUser = userObj;

    sessionStorage.setItem(window.APP_CONFIG.STORAGE_TOKEN_KEY, token);
    sessionStorage.setItem(window.APP_CONFIG.STORAGE_USER_KEY, JSON.stringify(userObj));

    // Ẩn Login, hiện giao diện chính
    const overlay = document.getElementById("loginOverlay");
    const main = document.getElementById("mainContainer");
    if (overlay) overlay.style.display = "none";
    if (main) main.style.display = "block";

    // Hiển thị thông tin người dùng
    const roleLabel = userObj.isAdmin ? "ADMIN" : (userObj.chucVuCode || "Giảng viên");
    const badge = document.getElementById("userInfoBadge");
    if (badge) {
      badge.innerText = `👤 ${userObj.hoTen} (${userObj.maGV}) — Vai trò: ${roleLabel}`;
    }

    // Phân quyền hiển thị các nút/tab trên UI
    document.querySelectorAll(".manager-only").forEach(el => {
      el.style.display = (userObj.isAdmin || userObj.isManager) ? "" : "none";
    });
    document.querySelectorAll(".admin-only").forEach(el => {
      el.style.display = userObj.isAdmin ? "" : "none";
    });

    // Nạp dữ liệu khởi tạo ban đầu
    if (window.TeachersModule) {
      window.TeachersModule.checkMasterLockOnStartup();
      window.TeachersModule.reloadTeachersList();
    }

    if ((userObj.isAdmin || userObj.isManager) && window.CoursesModule) {
      window.CoursesModule.loadDmhp();
    }
  },

  /**
   * Đăng xuất & dọn dẹp phiên
   */
  async logout(silent = false) {
    if (!silent) {
      await window.GasApi.call("logout", {});
    }
    sessionStorage.removeItem(window.APP_CONFIG.STORAGE_TOKEN_KEY);
    sessionStorage.removeItem(window.APP_CONFIG.STORAGE_USER_KEY);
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

// ============================================================================
// TỰ ĐỘNG KHỞI CHẠY & GẮN SỰ KIỆN FORM KHI TRANG TẢI XONG
// ============================================================================
(function bootstrapAuthModule() {
  const start = () => {
    const loginForm = document.getElementById("loginForm");
    if (loginForm) {
      loginForm.addEventListener("submit", (e) => window.AuthModule.handleManualLogin(e));
    }
    const btnSubmit = document.getElementById("btnLoginSubmit");
    if (btnSubmit) {
      btnSubmit.addEventListener("click", (e) => window.AuthModule.handleManualLogin(e));
    }
    window.AuthModule.init();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();

window.AuthSso = window.AuthModule;
window.AuthSSO = window.AuthModule;
