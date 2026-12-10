// ============================================================================
// CẤU HÌNH KẾT NỐI API BACKEND GAS & MÔI TRƯỜNG TÍCH HỢP SET@DTU
// ============================================================================
window.APP_CONFIG = {
  // 1. Giữ nguyên nếu Deploy "New version" trên project GAS cũ; thay mới nếu tạo project GAS khác
  GAS_API_URL: "https://script.google.com/macros/s/AKfycbz0_wG6J_R3FZk_rv75251mgV_lsaErVWhnSFd-tIghVETqM1d-LogzItMan5iKriaQ/exec",

  // 2. Link trang chủ cổng SET@DTU trên GitHub Pages
  SET_DTU_URL: "https://thanhhuynh8989-stack.github.io/Education_Statistics/",

  // 3. Khóa lưu trữ trong sessionStorage
  STORAGE_TOKEN_KEY: "KLGD_DTU_SESSION_TOKEN",
  STORAGE_USER_KEY: "KLGD_DTU_CURRENT_USER",

  // 4. Danh sách origin được phép gửi tin nhắn SSO qua postMessage (đã bổ sung GitHub Pages)
  ALLOWED_PARENT_ORIGINS: [
    "https://thanhhuynh8989-stack.github.io",
    "https://set.duytan.edu.vn",
    "https://script.google.com",
    "http://localhost:3000"
  ]
};