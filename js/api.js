// ============================================================================
// LỚP GIAO TIẾP REST API VỚI GOOGLE APPS SCRIPT
// ============================================================================
window.GasApi = {
  /**
   * Gửi yêu cầu POST chuẩn tới GAS Backend
   * Dùng text/plain để tránh lỗi CORS OPTIONS Preflight trên Google Apps Script
   */
  async call(action, payload = {}) {
    const token = sessionStorage.getItem(window.APP_CONFIG.STORAGE_TOKEN_KEY) || "";

    try {
      const response = await fetch(window.APP_CONFIG.GAS_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain;charset=utf-8"
        },
        body: JSON.stringify({
          action: action,
          token: token,
          payload: payload
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}`);
      }

      const result = await response.json();

      // Nếu Token hết hạn trên Server -> Tự động đẩy về màn hình đăng nhập
      if (result && result.authError) {
        alert("⚠️ " + result.message);
        window.AuthModule.logout(true);
        return result;
      }

      return result;
    } catch (error) {
      console.error(`❌ [GasApi.${action}] Lỗi kết nối:`, error);
      return {
        success: false,
        message: "Lỗi kết nối máy chủ Google Apps Script: " + error.message
      };
    }
  }
};