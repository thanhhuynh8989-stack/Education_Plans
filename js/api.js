// ============================================================================
// MODULE GIAO TIẾP API VỚI GOOGLE APPS SCRIPT BACKEND
// ============================================================================
window.GasApi = {
  _handlingUnauthorized: false,
  _longRunningActions: new Set([
    "startBatchSync",
    "startBatchStatistics",
    "initSummaryReport",
    "appendSummaryBatch",
    "finalizeSummaryReport",
    "downloadSummaryFile",
    "importTkbData",
    "saveTeacherDetails",
    "previewPersonalReport",
    "exportPersonalPdf"
  ]),
  _safeRetryActions: new Set([
    "getAccessibleTeachers",
    "getMasterLockStatus",
    "getTeacherDetails",
    "getAllTkbClasses",
    "getSpecialCourseRules",
    "getDmHocPhan",
    "getAccessibleClasses"
  ]),

  async call(action, payload = {}, options = {}) {
    const maxRetries = options.retries !== undefined
      ? Number(options.retries)
      : (this._safeRetryActions.has(action) ? 1 : 0);

    let lastRes = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (options.signal && options.signal.aborted) {
        return { success: false, aborted: true, message: "Yêu cầu đã được thay thế bởi lượt tải mới." };
      }

      const res = await this._callOnce(action, payload, options, attempt);
      if (res && (res.success || res.aborted || res.code === "UNAUTHORIZED" || res.expired)) {
        return res;
      }

      lastRes = res;
      const isRetryable = Boolean(res && (res.timeout || res.networkError));
      if (!isRetryable || attempt >= maxRetries) {
        return res;
      }

      console.warn(`⚠️ GasApi [${action}] thử lại lần ${attempt + 1}/${maxRetries} sau lỗi tạm thời:`, res.message);
      await new Promise(r => setTimeout(r, 800));
    }
    return lastRes || { success: false, message: "Không nhận được phản hồi từ máy chủ." };
  },

  async _callOnce(action, payload = {}, options = {}, attempt = 0) {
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
    // Ở lần thử đầu tiên của lệnh đọc có retry, dùng timeout 25s để phát hiện nhanh kết nối bị treo trên mobile/iframe thay vì bắt chờ đơ 45s!
    const baseTimeout = Number(options.timeoutMs || defaultTimeout);
    const timeoutMs = (!options.timeoutMs && this._safeRetryActions.has(action) && attempt === 0)
      ? Math.min(baseTimeout, 25000)
      : baseTimeout;

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    let timedOut = false;
    const onExternalAbort = () => {
      if (controller && !controller.signal.aborted) controller.abort();
    };
    if (options.signal) {
      if (options.signal.aborted) {
        return { success: false, aborted: true, message: "Yêu cầu đã được hủy." };
      }
      options.signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    const timeoutId = controller
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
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
          networkError: response.status >= 500,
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
          networkError: true,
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
        if (!timedOut && options.signal && options.signal.aborted) {
          return { success: false, aborted: true, message: "Đã hủy lượt tải cũ để làm mới." };
        }
        console.error(`GasApi Timeout [${action}] after ${timeoutMs}ms (attempt ${attempt + 1})`);
        return {
          success: false,
          timeout: true,
          message: "Hết thời gian chờ phản hồi từ máy chủ. Vui lòng thử lại sau giây lát!"
        };
      }
      console.error("GasApi Error [" + action + "]:", err);
      return {
        success: false,
        networkError: true,
        message: "Lỗi mạng hoặc CORS: " + (err ? err.message : "Không xác định")
      };
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (options.signal) {
        options.signal.removeEventListener("abort", onExternalAbort);
      }
    }
  }
};
