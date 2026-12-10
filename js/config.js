// ============================================================================
// CẤU HÌNH KẾT NỐI API BACKEND GAS & MÔI TRƯỜNG TÍCH HỢP SET@DTU
// ============================================================================
window.APP_CONFIG = {
  // Thay thế URL này bằng URL Web App sau khi bạn Deploy project GAS Backend mới
  GAS_API_URL: "https://script.google.com/macros/s/AKfycbz0_wG6J_R3FZk_rv75251mgV_lsaErVWhnSFd-tIghVETqM1d-LogzItMan5iKriaQ/exec",

  SET_DTU_URL: "https://thanhhuynh8989-stack.github.io/Education_Statistics/", // <-- Thay bằng đúng link GitHub Pages của SET@DTU

  // Khóa lưu trữ trong sessionStorage
  STORAGE_TOKEN_KEY: "KLGD_DTU_SESSION_TOKEN",
  STORAGE_USER_KEY: "KLGD_DTU_CURRENT_USER",

  // Danh sách origin được phép gửi tin nhắn SSO qua postMessage (SET@DTU)
  ALLOWED_PARENT_ORIGINS: [
    "https://set.duytan.edu.vn",
    "https://script.google.com",
    "http://localhost:3000"
  ]
};
