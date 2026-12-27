// ============================================================================
// CẤU HÌNH KẾT NỐI API BACKEND GAS & MÔI TRƯỜNG TÍCH HỢP SET@DTU
// ============================================================================
window.APP_CONFIG = {
  GAS_API_URL: "https://script.google.com/macros/s/AKfycbz0_wG6J_R3FZk_rv75251mgV_lsaErVWhnSFd-tIghVETqM1d-LogzItMan5iKriaQ/exec",
  SET_DTU_URL: "https://thanhhuynh8989-stack.github.io/Education_Statistics/",

  STORAGE_TOKEN_KEY: "KLGD_DTU_SESSION_TOKEN",
  STORAGE_USER_KEY: "KLGD_DTU_CURRENT_USER",

  API_TIMEOUT_MS: 45000,
  API_BATCH_TIMEOUT_MS: 180000,

  ALLOWED_PARENT_ORIGINS: [
    "https://thanhhuynh8989-stack.github.io",
    "https://set.duytan.edu.vn",
    "https://script.google.com",
    "https://script.googleusercontent.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000"
  ],

  // Google Apps Script HtmlService chạy trong sandbox https://n-<id>-0lu-script.googleusercontent.com
  ALLOWED_PARENT_ORIGIN_PATTERNS: [
    /^https:\/\/([a-z0-9-]+\.)+googleusercontent\.com$/i,
    /^https:\/\/([a-z0-9-]+\.)*duytan\.edu\.vn$/i
  ]
};
