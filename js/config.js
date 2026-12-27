// ============================================================================
// CẤU HÌNH KẾT NỐI API BACKEND GAS & MÔI TRƯỜNG TÍCH HỢP SET@DTU
// ============================================================================
window.APP_CONFIG = {
  GAS_API_URL: "https://script.google.com/macros/s/AKfycbz0_wG6J_R3FZk_rv75251mgV_lsaErVWhnSFd-tIghVETqM1d-LogzItMan5iKriaQ/exec",
  SET_DTU_URL: "https://edu-set.vercel.app/",

  STORAGE_TOKEN_KEY: "KLGD_DTU_SESSION_TOKEN",
  STORAGE_USER_KEY: "KLGD_DTU_CURRENT_USER",

  API_TIMEOUT_MS: 45000,
  API_BATCH_TIMEOUT_MS: 180000,

  ALLOWED_PARENT_ORIGINS: [
    "https://edu-set.vercel.app",
    "https://thanhhuynh8989-stack.github.io",
    "https://set.duytan.edu.vn",
    "https://script.google.com",
    "https://script.googleusercontent.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000"
  ],

  // Hỗ trợ đồng bộ cả GAS HtmlService (*.googleusercontent.com), Vercel (*.vercel.app), GitHub Pages (*.github.io), DTU và localhost
  ALLOWED_PARENT_ORIGIN_PATTERNS: [
    /^https:\/\/([a-z0-9-]+\.)+googleusercontent\.com$/i,
    /^https:\/\/([a-z0-9-]+\.)*edu-set\.vercel\.app$/i,
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i,
    /^https:\/\/[a-z0-9-]+\.github\.io$/i,
    /^https:\/\/([a-z0-9-]+\.)*duytan\.edu\.vn$/i,
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i
  ]
};
