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

    if (tabId === "tab-classes" && window.CoursesModule && window.CoursesModule.allClasses.length === 0) {
      window.CoursesModule.loadClasses();
    }
    if (tabId === "tab-dmhp" && window.CoursesModule && window.CoursesModule.dmhpMasterData.length === 0) {
      window.CoursesModule.loadDmhp();
    }
  }
};

document.addEventListener("DOMContentLoaded", () => {
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", (e) => window.AuthModule.handleManualLogin(e));
  }

  if (window.AuthModule && typeof window.AuthModule.init === "function") {
    window.AuthModule.init();
  } else {
    console.error("Không tìm thấy module AuthModule!");
  }
});
