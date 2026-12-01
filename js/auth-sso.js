// ============================================================================
// MODULE XÁC THỰC & ĐỒNG BỘ SSO VỚI ỨNG DỤNG SET@DTU (URL + POSTMESSAGE)
// ============================================================================
window.AuthModule = {
  currentUser: null,

  /**
   * Khởi tạo kiểm tra SSO hoặc phiên đăng nhập hiện có
   */
  async init() {
    // 1. Lắng nghe gói tin postMessage nếu ứng dụng được nhúng trong iframe của SET@DTU
    window.addEventListener("message", async (event) => {
      if (event.data && event.data.type === "SET_DTU_SSO") {
        const { maGV, ts, sig } = event.data;
        if (maGV && ts && sig) {
          await this.processSsoLogin(maGV, ts, sig);
        }
      }
    });

    // Báo cho trang cha (SET@DTU) biết iframe đã sẵn sàng nhận tín hiệu SSO
    if (window.self !== window.top) {
      window.parent.postMessage({ type: "KLGD_IFRAME_READY" }, "*");
    }

    // 2. Kiểm tra tham số SSO trên URL (?maGV=...&ts=...&sig=...)
    const urlParams = new URLSearchParams(window.location.search);
    const ssoMaGV = urlParams.get("maGV");
    const ssoTs = urlParams.get("ts");
    const ssoSig = urlParams.get("sig");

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
  },

  /**
   * Xử lý đăng nhập tự động qua chữ ký SSO từ SET@DTU
   */
  async processSsoLogin(maGV, ts, sig) {
    const ssoBox = document.getElementById("ssoLoadingBox");
    const loginForm = document.getElementById("loginForm");
    const errBox = document.getElementById("loginErrorMsg");

    if (ssoBox) ssoBox.style.display = "block";
    if (loginForm) loginForm.style.display = "none";
    if (errBox) errBox.innerText = "";

    const res = await window.GasApi.call("ssoLogin", { maGV, ts, sig });

    if (res && res.success && res.token && res.user) {
      this.onLoginSuccess(res.user, res.token);
    } else {
      if (ssoBox) ssoBox.style.display = "none";
      if (loginForm) loginForm.style.display = "block";
      if (errBox) {
        errBox.innerText = "❌ " + (res ? res.message : "Xác thực SSO thất bại. Vui lòng đăng nhập thủ công.");
      }
    }
  },

  /**
   * Xử lý đăng nhập thủ công trên Form
   */
  async handleManualLogin() {
    const u = document.getElementById("loginMaGV").value.trim();
    const p = document.getElementById("loginPass").value.trim();
    const btn = document.getElementById("btnLoginSubmit");
    const errBox = document.getElementById("loginErrorMsg");

    if (!u || !p) return;
    btn.disabled = true;
    btn.innerText = "⏳ Đang xác thực...";
    errBox.innerText = "";

    const res = await window.GasApi.call("login", { username: u, password: p });

    btn.disabled = false;
    btn.innerText = "🔐 ĐĂNG NHẬP";

    if (res && res.success && res.token && res.user) {
      this.onLoginSuccess(res.user, res.token);
    } else {
      errBox.innerText = "❌ " + (res ? res.message : "Đăng nhập thất bại!");
    }
  },

  /**
   * Hàm điều phối duy nhất sau khi đăng nhập thành công (Gộp sạch xung đột cũ)
   */
  onLoginSuccess(userObj, token) {
    this.currentUser = userObj;
    window.currentUser = userObj;

    sessionStorage.setItem(window.APP_CONFIG.STORAGE_TOKEN_KEY, token);
    sessionStorage.setItem(window.APP_CONFIG.STORAGE_USER_KEY, JSON.stringify(userObj));

    // Ẩn Login, hiện giao diện chính
    document.getElementById("loginOverlay").style.display = "none";
    document.getElementById("mainContainer").style.display = "block";

    // Hiển thị thông tin người dùng
    const roleLabel = userObj.isAdmin ? "ADMIN" : (userObj.chucVuCode || "Giảng viên");
    document.getElementById("userInfoBadge").innerText =
      `👤 ${userObj.hoTen} (${userObj.maGV}) — Vai trò: ${roleLabel}`;

    // Phân quyền hiển thị các nút/tab trên UI
    document.querySelectorAll(".manager-only").forEach(el => {
      el.style.display = (userObj.isAdmin || userObj.isManager) ? "" : "none";
    });
    document.querySelectorAll(".admin-only").forEach(el => {
      el.style.display = userObj.isAdmin ? "" : "none";
    });

    // Nạp dữ liệu khởi tạo ban đầu
    window.TeachersModule.checkMasterLockOnStartup();
    window.TeachersModule.reloadTeachersList();

    if (userObj.isAdmin || userObj.isManager) {
      window.CoursesModule.loadDmhp();
    }
  },

  // Trong hàm kiểm tra URL SSO khi tải trang:
// Nếu có tham số ?maGV=...&ts=...&sig=... thì lưu dấu hiệu:
sessionStorage.setItem("KLGD_FROM_SET_DTU", "1");

// Hàm kiểm tra hiển thị nút Quay lại SET@DTU (gọi khi vào màn hình chính):
updateBackButtonVisibility() {
  const btnBack = document.getElementById("btnBackToSetDtu");
  if (!btnBack) return;

  const isInIframe = (window.self !== window.top);
  const isFromSetDtu = sessionStorage.getItem("KLGD_FROM_SET_DTU") === "1" || !!window.opener;

  // Chỉ hiện nút khi mở tab mới (không nằm trong iframe) và có liên kết với SET@DTU
  btnBack.style.display = (!isInIframe && isFromSetDtu) ? "inline-flex" : "none";
},

// Hàm xử lý khi bấm nút "Quay lại SET@DTU":
backToSetDtu() {
  const targetUrl = (window.APP_CONFIG && window.APP_CONFIG.SET_DTU_URL) || "https://thanhhuynh8989-stack.github.io/";
  if (window.opener && !window.opener.closed) {
    window.opener.focus();
    window.close();
  } else {
    window.location.href = targetUrl;
  }
}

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

    document.getElementById("mainContainer").style.display = "none";
    document.getElementById("loginOverlay").style.display = "flex";
    document.getElementById("loginForm").style.display = "block";
    document.getElementById("ssoLoadingBox").style.display = "none";
  }
};
