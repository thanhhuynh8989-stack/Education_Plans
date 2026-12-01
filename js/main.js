// ============================================================================
// ĐIỀU PHỐI KHỞI CHẠY ỨNG DỤNG SPA & CHUYỂN ĐỔI TAB
// ============================================================================
window.AppMain = {
  switchTab(tabId) {
    document.querySelectorAll(".tab-btn").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-tab") === tabId);
    });
    document.querySelectorAll(".tab-panel").forEach(panel => {
      panel.style.display = (panel.id === tabId) ? "block" : "none";
    });

    // Tự động tải dữ liệu khi mở sang Tab Lớp học phần
    if (tabId === "tab-classes" && window.CoursesModule.allClasses.length === 0) {
      window.CoursesModule.loadClasses();
    }
  }
};

document.addEventListener("DOMContentLoaded", () => {
  if (window.AuthSso && typeof window.AuthSso.init === "function") {
    window.AuthSso.init();
  } else {
    console.error("Không tìm thấy module AuthSso!");
  }
});
