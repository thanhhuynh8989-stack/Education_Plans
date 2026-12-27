// ============================================================================
// ĐIỀU PHỐI KHỞI CHẠY ỨNG DỤNG SPA, CHUYỂN ĐỔI TAB & ĐIỀU HƯỚNG BÀN PHÍM
// ============================================================================
window.AppMain = {
  switchTab(tabId) {
    const user = (window.AuthModule && window.AuthModule.currentUser) || {};
    if (tabId === "tab-upload" && !user.isAdmin) {
      tabId = "tab-teachers";
    } else if ((tabId === "tab-classes" || tabId === "tab-dmhp") && !(user.isAdmin || user.isManager)) {
      tabId = "tab-teachers";
    }

    document.querySelectorAll(".tab-btn").forEach(btn => {
      const isActive = btn.getAttribute("data-tab") === tabId;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });

    document.querySelectorAll(".tab-panel").forEach(panel => {
      const isActive = panel.id === tabId;
      panel.classList.toggle("active", isActive);
      panel.hidden = !isActive;
    });

    if (tabId === "tab-classes" && window.CoursesModule && window.CoursesModule.allClasses.length === 0) {
      window.CoursesModule.loadClasses();
    }
    if (tabId === "tab-dmhp" && window.CoursesModule && window.CoursesModule.dmhpMasterData.length === 0) {
      window.CoursesModule.loadDmhp();
    }
  },

  bindKeyboardTabs(containerSelector, tabSelector, onActivate) {
    const container = document.querySelector(containerSelector);
    if (!container) return;

    container.addEventListener("keydown", (e) => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      const visibleTabs = Array.from(container.querySelectorAll(tabSelector)).filter(t => !t.hidden);
      if (visibleTabs.length === 0) return;

      const idx = visibleTabs.indexOf(document.activeElement);
      if (idx === -1) return;

      e.preventDefault();
      let nextIdx = idx;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % visibleTabs.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + visibleTabs.length) % visibleTabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = visibleTabs.length - 1;

      const target = visibleTabs[nextIdx];
      target.focus();
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
      if (typeof onActivate === "function") onActivate(target);
    });
  }
};

document.addEventListener("DOMContentLoaded", () => {
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", (e) => window.AuthModule.handleManualLogin(e));
  }

  if (window.AppUtils) {
    window.AppUtils.installDialogLightDismissFallback();
  }

  if (window.TeachersModule && typeof window.TeachersModule.init === "function") {
    window.TeachersModule.init();
  }
  if (window.CoursesModule && typeof window.CoursesModule.init === "function") {
    window.CoursesModule.init();
  }
  if (window.DetailsModule && typeof window.DetailsModule.init === "function") {
    window.DetailsModule.init();
  }
  if (window.ReportsModule && typeof window.ReportsModule.init === "function") {
    window.ReportsModule.init();
  }

  // Hỗ trợ điều hướng phím mũi tên chuẩn WAI-ARIA cho cả tab chính và tab vùng trong modal
  window.AppMain.bindKeyboardTabs(".tab-bar", ".tab-btn", (btn) => {
    const tabId = btn.getAttribute("data-tab");
    if (tabId) window.AppMain.switchTab(tabId);
  });

  window.AppMain.bindKeyboardTabs(".modal-zone-tabs", ".zone-tab", (btn) => {
    const zone = btn.getAttribute("data-zone");
    if (zone && window.DetailsModule) window.DetailsModule.switchZone(zone);
  });

  if (window.AuthModule && typeof window.AuthModule.init === "function") {
    window.AuthModule.init();
  } else {
    console.error("Không tìm thấy module AuthModule!");
  }
});
