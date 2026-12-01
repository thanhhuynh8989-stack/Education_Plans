// ============================================================================
// MODULE QUẢN LÝ DANH SÁCH GIẢNG VIÊN, KHÓA HỆ THỐNG & ĐỒNG BỘ NỀN
// ============================================================================
window.TeachersModule = {
  allTeachers: [],
  filteredTeachers: [],
  globalIsMasterLocked: false,
  syncPollingTimer: null,

  async reloadTeachersList() {
    const container = document.getElementById("teachersListContainer");
    container.innerHTML = '<div class="loading-placeholder">⏳ Đang tải danh sách giảng viên...</div>';

    const res = await window.GasApi.call("getAccessibleTeachers", {});
    if (!res || !res.success) {
      container.innerHTML = `<div style="color:#d93025; padding:20px;">❌ ${res ? res.message : "Lỗi tải danh sách!"}</div>`;
      return;
    }

    this.allTeachers = res.data || [];
    this.populateFilterDropdowns();
    this.filterTeachers();
  },

  populateFilterDropdowns() {
    const khoaSet = new Set();
    const bmSet = new Set();

    this.allTeachers.forEach(t => {
      if (t.khoa) khoaSet.add(t.khoa);
      if (t.boMon) bmSet.add(t.boMon);
    });

    const selKhoa = document.getElementById("filterKhoaSelect");
    const selBm = document.getElementById("filterBoMonSelect");

    selKhoa.innerHTML = '<option value="">-- Tất cả Khoa --</option>' +
      Array.from(khoaSet).sort().map(k => `<option value="${k}">${k}</option>`).join("");

    selBm.innerHTML = '<option value="">-- Tất cả Bộ môn --</option>' +
      Array.from(bmSet).sort().map(b => `<option value="${b}">${b}</option>`).join("");
  },

  filterTeachers() {
    const q = (document.getElementById("teacherSearchInput").value || "").toLowerCase().trim();
    const khoa = document.getElementById("filterKhoaSelect").value;
    const bm = document.getElementById("filterBoMonSelect").value;

    this.filteredTeachers = this.allTeachers.filter(t => {
      const matchText = !q || t.maGV.toLowerCase().includes(q) || t.hoTen.toLowerCase().includes(q);
      const matchKhoa = !khoa || t.khoa === khoa;
      const matchBm = !bm || t.boMon === bm;
      return matchText && matchKhoa && matchBm;
    });

    this.renderTeachersGrid(this.filteredTeachers);
  },

  renderTeachersGrid(list) {
    const container = document.getElementById("teachersListContainer");
    if (!list || list.length === 0) {
      container.innerHTML = '<div style="padding:20px; color:#666;">Không tìm thấy giảng viên phù hợp.</div>';
      return;
    }

    const user = window.AuthModule.currentUser || {};
    const canManage = !!(user.isAdmin || user.isManager);

    container.innerHTML = list.map(t => {
      const lockBadge = t.isLocked ? '<span class="lock-tag" style="color:#d93025; font-size:12px;">(🔒 Khóa)</span>' : '';
      const lockBtnStyle = t.isLocked
        ? 'background:#d93025; color:#fff; border:none; padding:6px 10px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600;'
        : 'background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; padding:6px 10px; border-radius:6px; cursor:pointer; font-size:12px; font-weight:600;';

      const lockBtnHtml = canManage
        ? `<button type="button" data-magv="${t.maGV}" data-locked="${t.isLocked ? 'true' : 'false'}" style="${lockBtnStyle}" onclick="window.TeachersModule.handleToggleLockClick(this)">
             ${t.isLocked ? '🔒 Đã khóa' : '🔓 Mở'}
           </button>`
        : '';

      return `
        <div class="teacher-card">
          <div>
            <div class="teacher-title-line">[${t.maGV}] ${t.hoTen} ${lockBadge}</div>
            <div class="teacher-meta">
              <div>🏫 Khoa: <strong>${t.khoa || "—"}</strong></div>
              <div>📂 Bộ môn: <strong>${t.boMon || "—"}</strong></div>
            </div>
            <div class="teacher-hours">⏱️ Tổng giờ quy chuẩn: ${Number(t.gioQuyChuan || 0).toFixed(2)}</div>
          </div>
          <div class="teacher-card-footer">
            <button type="button" class="btn-primary" style="padding:7px 12px; font-size:13px;"
                    onclick="window.DetailsModule.openDetailsModal('${t.maGV}', '${t.hoTen.replace(/'/g, "\\'")}')">
              📋 Chi tiết bảng kê
            </button>
            ${lockBtnHtml}
          </div>
        </div>
      `;
    }).join("");
  },

  async checkMasterLockOnStartup() {
    const res = await window.GasApi.call("getMasterLockStatus", {});
    if (res && res.success) {
      this.updateMasterLockUI(res.isLocked);
    }
  },

  updateMasterLockUI(isLocked) {
    this.globalIsMasterLocked = isLocked;
    const masterBtn = document.getElementById("btnMasterLock");
    const user = window.AuthModule.currentUser || {};

    if (masterBtn) {
      if (user.isAdmin) {
        masterBtn.style.display = "inline-block";
        masterBtn.innerHTML = isLocked ? "🔒 HỆ THỐNG ĐANG KHÓA (Master)" : "🔓 HỆ THỐNG MỞ (Master)";
        masterBtn.style.backgroundColor = isLocked ? "#d93025" : "#1e8e3e";
        masterBtn.style.color = "#ffffff";
      } else {
        masterBtn.style.display = "none";
      }
    }
  },

  async handleMasterLockToggle() {
    const user = window.AuthModule.currentUser || {};
    if (!user.isAdmin) return alert("⚠️ Chỉ Admin mới có quyền Khóa toàn hệ thống!");

    const nextState = !this.globalIsMasterLocked;
    const msg = nextState
      ? "KHÓA toàn bộ hệ thống (Đặt B24 = TRUE và LOCK toàn bộ Cột Z)?"
      : "MỞ KHÓA toàn bộ hệ thống (Đặt B24 = FALSE và MỞ toàn bộ Cột Z)?";

    if (!confirm(`XÁC NHẬN ADMIN:\n\nBạn có chắc chắn muốn ${msg}`)) return;

    const btn = document.getElementById("btnMasterLock");
    btn.disabled = true;
    btn.innerText = "⏳ Đang xử lý...";

    const res = await window.GasApi.call("toggleMasterLock", { lockState: nextState });
    btn.disabled = false;

    if (res && res.success) {
      alert(res.message);
      this.updateMasterLockUI(res.isLocked);
      this.reloadTeachersList();
    } else {
      alert("❌ Lỗi: " + (res ? res.message : "Thao tác thất bại!"));
    }
  },

  async handleToggleLockClick(btnEl) {
    const maGV = btnEl.getAttribute("data-magv");
    const isCurrentlyLocked = btnEl.getAttribute("data-locked") === "true";
    const newLockStatus = !isCurrentlyLocked;
    const user = window.AuthModule.currentUser || {};

    if (this.globalIsMasterLocked && isCurrentlyLocked && !user.isAdmin) {
      alert("⚠️ Admin đã khóa toàn bộ hệ thống! Bạn không thể mở khóa cá nhân.");
      return;
    }

    // Cập nhật giao diện tức thì (Optimistic UI)
    this.setLockBtnState(btnEl, newLockStatus);

    const res = await window.GasApi.call("updateTeacherLockStatus", {
      maGV: maGV,
      isLocked: newLockStatus
    });

    if (!res || !res.success) {
      alert("⚠️ " + (res ? res.message : "Cập nhật khóa thất bại!"));
      this.setLockBtnState(btnEl, isCurrentlyLocked);
    } else {
      const target = this.allTeachers.find(t => t.maGV === maGV);
      if (target) target.isLocked = newLockStatus;
    }
  },

  setLockBtnState(btnEl, isLocked) {
    btnEl.setAttribute("data-locked", isLocked ? "true" : "false");
    btnEl.innerHTML = isLocked ? "🔒 Đã khóa" : "🔓 Mở";
    btnEl.style.background = isLocked ? "#d93025" : "#f1f5f9";
    btnEl.style.color = isLocked ? "#fff" : "#475569";
    btnEl.style.border = isLocked ? "none" : "1px solid #cbd5e1";
  },

  /**
   * Kích hoạt đồng bộ nền từ TKB Tổng -> File riêng cho danh sách đang lọc
   */
  async startSyncSelectedTeachers() {
    if (!this.filteredTeachers || this.filteredTeachers.length === 0) {
      return alert("Không có giảng viên nào trong danh sách hiện tại để đồng bộ!");
    }

    if (!confirm(`Bạn muốn đồng bộ lịch từ TKB Tổng vào File cá nhân cho ${this.filteredTeachers.length} giảng viên đang hiển thị?`)) {
      return;
    }

    const progBox = document.getElementById("syncProgressContainer");
    const progBar = document.getElementById("syncProgressBar");
    const progPct = document.getElementById("syncProgressPercent");
    const progLbl = document.getElementById("syncProgressLabel");

    progBox.style.display = "block";
    progBar.style.width = "0%";
    progPct.innerText = "0%";
    progLbl.innerText = "⏳ Đang khởi tạo hàng chờ đồng bộ...";

    const res = await window.GasApi.call("startBackgroundSync", {
      teachers: this.filteredTeachers
    });

    if (!res || !res.success) {
      progBox.style.display = "none";
      return alert("❌ " + (res ? res.message : "Không thể chạy tiến trình đồng bộ!"));
    }

    // Bắt đầu Polling tiến độ mỗi 2.5 giây
    if (this.syncPollingTimer) clearInterval(this.syncPollingTimer);
    this.syncPollingTimer = setInterval(async () => {
      const pRes = await window.GasApi.call("getSyncProgress", {});
      if (pRes) {
        progBar.style.width = `${pRes.percent || 0}%`;
        progPct.innerText = `${pRes.percent || 0}%`;
        progLbl.innerText = `⏳ Đang xử lý: ${pRes.processed}/${pRes.total} giảng viên...`;

        if (pRes.done) {
          clearInterval(this.syncPollingTimer);
          progLbl.innerText = "✅ Hoàn thành đồng bộ dữ liệu toàn bộ giảng viên!";
          setTimeout(() => {
            progBox.style.display = "none";
            this.reloadTeachersList();
          }, 1500);
        }
      }
    }, 2500);
  }
};