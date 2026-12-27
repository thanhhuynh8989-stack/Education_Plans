// ============================================================================
// MODULE GIAO TIẾP API VỚI GOOGLE APPS SCRIPT BACKEND
// ============================================================================
window.GasApi = {
  _handlingUnauthorized: false,
  _longRunningActions: new Set([
    "startBatchSync",
    "startBatchStatistics",
    "importTkbData",
    "saveTeacherDetails",
    "previewPersonalReport"
  ]),

  async call(action, payload = {}, options = {}) {
    const cfg = window.APP_CONFIG || {};
    const tokenKey = cfg.STORAGE_TOKEN_KEY || "KLGD_DTU_SESSION_TOKEN";
    const safeGet = (type, key) => {
      if (window.AppUtils && typeof window.AppUtils.safeStorageGet === "function") {
        return window.AppUtils.safeStorageGet(type, key);
      }
      try {
        const s = type === "local" ? window.localStorage : window.sessionStorage;
        return s ? (s.getItem(key) || "") : "";
      } catch (_) {
        return "";
      }
    };
    const token =
      window.CURRENT_SESSION_TOKEN ||
      safeGet("session", tokenKey) ||
      safeGet("local", tokenKey) ||
      "";

    const defaultTimeout = this._longRunningActions.has(action)
      ? (cfg.API_BATCH_TIMEOUT_MS || 180000)
      : (cfg.API_TIMEOUT_MS || 45000);
    const timeoutMs = Number(options.timeoutMs || defaultTimeout);

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

    try {
      const response = await fetch(cfg.GAS_API_URL, {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          action: action,
          token: token,
          payload: payload
        })
      });

      if (!response.ok) {
        return {
          success: false,
          status: response.status,
          message: `Lỗi kết nối máy chủ HTTP ${response.status}`
        };
      }

      const rawText = await response.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch (parseErr) {
        console.error(`GasApi JSON Parse Error [${action}]:`, rawText.slice(0, 300));
        return {
          success: false,
          message: "Máy chủ trả về định dạng không hợp lệ (có thể GAS đang bảo trì hoặc quá tải)."
        };
      }

      const isUnauthorized = data && (data.code === "UNAUTHORIZED" || data.expired === true);
      if (isUnauthorized && action !== "loginSSO" && action !== "loginManual") {
        if (!this._handlingUnauthorized) {
          this._handlingUnauthorized = true;
          if (window.AppUtils) {
            window.AppUtils.toast("Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại!", "warning", 5000);
          } else {
            alert("⚠️ Phiên làm việc đã hết hạn. Vui lòng đăng nhập lại!");
          }
          if (window.AuthModule) {
            window.AuthModule.logout(true);
          }
          setTimeout(() => {
            this._handlingUnauthorized = false;
          }, 1500);
        }
        return data;
      }

      return data;
    } catch (err) {
      if (err && err.name === "AbortError") {
        console.error(`GasApi Timeout [${action}] after ${timeoutMs}ms`);
        return {
          success: false,
          timeout: true,
          message: "Hết thời gian chờ phản hồi từ máy chủ. Vui lòng thử lại sau giây lát!"
        };
      }
      console.error("GasApi Error [" + action + "]:", err);
      return { success: false, message: "Lỗi mạng hoặc CORS: " + (err ? err.message : "Không xác định") };
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }
};
