// ============================================================================
// MODULE GIAO TIẾP API VỚI GOOGLE APPS SCRIPT BACKEND (js/api.js)
// ============================================================================
window.GasApi = {
  async call(action, payload = {}) {
    const cfg = window.APP_CONFIG || {};
    const tokenKey = cfg.STORAGE_TOKEN_KEY || "KLGD_DTU_SESSION_TOKEN";
    const token =
      window.CURRENT_SESSION_TOKEN ||
      sessionStorage.getItem(tokenKey) ||
      localStorage.getItem(tokenKey) ||
      "";

    try {
      const response = await fetch(cfg.GAS_API_URL, {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: action,
          token: token,
          payload: payload
        })
      });

      if (!response.ok) {
        return { success: false, message: "Lỗi kết nối máy chủ HTTP " + response.status };
      }

      const data = await response.json();

      // Chỉ đá ra màn hình đăng nhập khi phiên thực sự hết hạn (không phải lúc đang gọi login)
      if (data && data.expired && action !== "loginWithSSO" && action !== "loginManual") {
        alert("⚠️ Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại!");
        if (window.AuthSso) {
          window.AuthSso.clearSession();
          window.AuthSso.showLoginScreen();
        }
        return data;
      }

      return data;
    } catch (err) {
      console.error("GasApi Error [" + action + "]:", err);
      return { success: false, message: "Lỗi mạng hoặc CORS: " + err.message };
    }
  }
};
