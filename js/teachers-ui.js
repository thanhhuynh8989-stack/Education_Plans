// ============================================================================
// MODULE QUẢN LÝ DANH SÁCH GIẢNG VIÊN, KPI TỔNG QUAN, KHÓA & ĐỒNG BỘ NỀN
// ============================================================================
window.TeachersModule = {
  allTeachers: [],
  filteredTeachers: [],
  selectedMaGvs: new Set(),
  globalIsMasterLocked: false,
  _isSyncing: false,
  _eventsBound: false,
  _loadSeq: 0,
  _activeLoadController: null,

  init() {
    if (this._eventsBound) return;
    this._eventsBound = true;

    const searchInput = document.getElementById("teacherSearchInput");
    const selKhoa = document.getElementById("filterKhoaSelect");
    const selBm = document.getElementById("filterBoMonSelect");
    const selStatus = document.getElementById("filterStatusSelect");
    const selSort = document.getElementById("sortTeachersSelect");
    const chkSelectAll = document.getElementById("chkSelectAllTeachers");

    const debouncedFilter = window.AppUtils
      ? window.AppUtils.debounce(() => this.filterTeachers(), 160)
      : () => this.filterTeachers();

    if (searchInput) searchInput.addEventListener("input", debouncedFilter);
    if (selKhoa) {
      selKhoa.addEventListener("change", () => {
        this.populateBoMonDropdown(selKhoa.value, true);
        this.filterTeachers();
      });
    }
    if (selBm) selBm.addEventListener("change", () => this.filterTeachers());
    if (selStatus) selStatus.addEventListener("change", () => this.filterTeachers());
    if (selSort) selSort.addEventListener("change", () => this.filterTeachers());
    if (chkSelectAll) {
      chkSelectAll.addEventListener("change", () => {
        this.toggleSelectAllVisible(chkSelectAll.checked);
      });
    }

    // Event delegation cho toàn bộ nút & checkbox trên thẻ giảng viên (chống XSS inline onclick)
    const container = document.getElementById("teachersListContainer");
    if (container) {
      container.addEventListener("change", (e) => {
        const selChk = e.target.closest("input[data-action='toggle-select']");
        if (selChk) {
          const code = String(selChk.dataset.magv || "").trim().toUpperCase();
          if (code) {
            if (selChk.checked) this.selectedMaGvs.add(code);
            else this.selectedMaGvs.delete(code);
            const card = selChk.closest(".teacher-card");
            if (card) card.classList.toggle("is-selected", selChk.checked);
            this.updateSelectionBarUI();
          }
        }
      });

      container.addEventListener("click", (e) => {
        const retryBtn = e.target.closest("[data-action='retry-load-teachers']");
        if (retryBtn) {
          this.reloadTeachersList({ force: true });
          return;
        }

        const detailBtn = e.target.closest("[data-action='open-details']");
        if (detailBtn) {
          const maGV = detailBtn.dataset.magv || "";
          const hoTen = detailBtn.dataset.hoten || maGV;
          if (window.DetailsModule) {
            window.DetailsModule.openDetailsModal(maGV, hoTen);
          }
          return;
        }

        const lockBtn = e.target.closest("[data-action='toggle-lock']");
        if (lockBtn) {
          this.handleToggleLockClick(lockBtn);
        }
      });
    }
  },

  /**
   * Ẩn/hiện bộ lọc Tab 1 theo đúng phân cấp chức vụ:
   * - LECTURER (GV thường): Ẩn toàn bộ khối bộ lọc (chỉ giữ nút Làm mới & Mở File Bảng kê cá nhân)
   * - DEPT (TBM / PBM)    : Chỉ hiện Tìm GV + Bộ lọc trạng thái (ẩn Khoa, Bộ môn, Sắp xếp)
   * - FACULTY (TK / PK)   : Hiện Tìm GV + Bộ lọc Bộ môn + Trạng thái + Sắp xếp (ẩn Khoa)
   * - SCHOOL (HT / PHT) & ADMIN: Hiện đầy đủ Tìm GV + Khoa + Bộ môn + Trạng thái + Sắp xếp
   */
  applyRoleFilterVisibility() {
    const scope = (window.AuthModule && typeof window.AuthModule.getRoleScope === "function")
      ? window.AuthModule.getRoleScope()
      : "LECTURER";

    const filtersWrap = document.getElementById("teachersSearchFilters");
    const searchInput = document.getElementById("teacherSearchInput");
    const selKhoa = document.getElementById("filterKhoaSelect");
    const selBm = document.getElementById("filterBoMonSelect");
    const selStatus = document.getElementById("filterStatusSelect");
    const selSort = document.getElementById("sortTeachersSelect");

    const showAnyFilter = scope !== "LECTURER";
    const showKhoa = scope === "ADMIN" || scope === "SCHOOL";
    const showBoMon = showKhoa || scope === "FACULTY";
    const showStatus = scope !== "LECTURER";
    const showSort = showBoMon;

    if (filtersWrap) filtersWrap.hidden = !showAnyFilter;
    if (searchInput) {
      searchInput.hidden = !showAnyFilter;
      if (!showAnyFilter) searchInput.value = "";
    }
    if (selKhoa) {
      selKhoa.hidden = !showKhoa;
      if (!showKhoa) selKhoa.value = "";
    }
    if (selBm) {
      selBm.hidden = !showBoMon;
      if (!showBoMon) selBm.value = "";
    }
    if (selStatus) {
      selStatus.hidden = !showStatus;
      if (!showStatus) selStatus.value = "";
    }
    if (selSort) {
      selSort.hidden = !showSort;
      if (!showSort) selSort.value = "default";
    }
  },

  parseBool(val) {
    if (window.AppUtils && typeof window.AppUtils.parseBoolean === "function") {
      return window.AppUtils.parseBoolean(val);
    }
    return val === true || String(val).trim().toUpperCase() === "TRUE" || String(val).trim().toUpperCase() === "LOCK";
  },

  isTeacherEffectivelyLocked(teacher) {
    if (this.globalIsMasterLocked) return true;
    if (!teacher) return false;
    return this.parseBool(teacher.isLocked ?? teacher.locked ?? teacher.isTeacherLocked);
  },

  isTeacherPendingSync(teacher) {
    if (!teacher) return false;
    if (teacher.syncPending === true || teacher.choDongBo === true) return true;
    const raw = String(teacher.trangThai || teacher.status || teacher.syncStatus || "").trim().toUpperCase();
    return raw.includes("CHỜ_ĐỒNG_BỘ") || raw.includes("CHO_DONG_BO") || raw.includes("PENDING");
  },

  toggleSmartSyncPanel(forceState = null) {
    const panel = document.getElementById("smartSyncOptionsPanel");
    if (!panel) return;
    panel.hidden = forceState !== null ? !forceState : !panel.hidden;
  },

  async initStartupData() {
    this.init();
    this.applyRoleFilterVisibility();
    // Chỉ gọi 1 request getAccessibleTeachers (backend trả kèm isMasterLocked + roleScope),
    // tránh bắn 2 request song song lúc mở app gây nghẽn/timeout trên mạng di động!
    await this.reloadTeachersList({ force: true });
  },

  async reloadTeachersList(options = {}) {
    this.init();
    this.applyRoleFilterVisibility();

    // Hủy ngay lượt tải cũ đang bị treo nếu người dùng chủ động bấm Làm mới / Thử lại
    if (this._activeLoadController) {
      try { this._activeLoadController.abort(); } catch (_) {}
      this._activeLoadController = null;
    }

    const mySeq = ++this._loadSeq;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    this._activeLoadController = controller;

    const container = document.getElementById("teachersListContainer");
    const reloadBtn = document.getElementById("btnReloadTeachers");
    if (reloadBtn) {
      reloadBtn.disabled = true;
      reloadBtn.textContent = "⏳ Đang tải...";
    }
    if (container && (this.allTeachers.length === 0 || options.force)) {
      if (this.allTeachers.length === 0) {
        container.innerHTML = '<div class="loading-placeholder">⏳ Đang tải danh sách giảng viên...</div>';
      }
    }

    try {
      const res = await window.GasApi.call("getAccessibleTeachers", {}, {
        signal: controller ? controller.signal : undefined
      });

      // Bỏ qua kết quả trễ của lượt tải cũ (chống race condition ghi đè lỗi lên dữ liệu mới!)
      if (mySeq !== this._loadSeq || (res && res.aborted)) {
        return this.allTeachers;
      }

      if (!res || !res.success) {
        const msg = window.AppUtils.escapeHtml(res ? res.message : "Lỗi tải danh sách!");
        if (this.allTeachers.length > 0) {
          // Đã có dữ liệu trước đó -> giữ nguyên giao diện đang xem và chỉ hiện toast báo lỗi
          window.AppUtils.toast("❌ " + (res ? res.message : "Không thể làm mới danh sách!"), "error", 5000);
        } else if (container) {
          container.innerHTML = `
            <div class="error-state-box">
              <div style="margin-bottom:10px;">❌ ${msg}</div>
              <button type="button" class="btn-primary btn-sm" data-action="retry-load-teachers">
                🔄 Thử lại ngay
              </button>
            </div>
          `;
        }
        return [];
      }

      if (res.roleScope && window.AuthModule && window.AuthModule.currentUser) {
        window.AuthModule.currentUser.roleScope = res.roleScope;
        this.applyRoleFilterVisibility();
      }
      if (res.isMasterLocked !== undefined) {
        this.updateMasterLockUI(res.isMasterLocked);
      }

      const rawList = res.teachers || res.data || [];
      this.allTeachers = rawList.map(t => ({
        ...t,
        isLocked: this.parseBool(t.isLocked ?? t.locked ?? t.isTeacherLocked)
      }));
      this.populateFilterDropdowns();
      this.updateTeachersDatalist();
      this.filterTeachers();
      return this.allTeachers;
    } finally {
      if (mySeq === this._loadSeq) {
        this._activeLoadController = null;
        if (reloadBtn) {
          reloadBtn.disabled = false;
          reloadBtn.textContent = "🔄 Làm mới";
        }
      }
    }
  },

  populateFilterDropdowns() {
    const selKhoa = document.getElementById("filterKhoaSelect");
    if (!selKhoa) return;

    const prevKhoa = selKhoa.value;
    const khoaSet = new Set();
    this.allTeachers.forEach(t => {
      if (t.khoa) khoaSet.add(String(t.khoa).trim());
    });

    const esc = window.AppUtils.escapeHtml;
    const sortedKhoa = Array.from(khoaSet).sort((a, b) => a.localeCompare(b, "vi"));
    selKhoa.innerHTML = '<option value="">-- Tất cả Khoa --</option>' +
      sortedKhoa.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join("");

    if (prevKhoa && khoaSet.has(prevKhoa)) {
      selKhoa.value = prevKhoa;
    }

    this.populateBoMonDropdown(selKhoa.value, false);
  },

  populateBoMonDropdown(selectedKhoa, resetIfInvalid = false) {
    const selBm = document.getElementById("filterBoMonSelect");
    if (!selBm) return;

    const prevBm = selBm.value;
    const bmSet = new Set();
    this.allTeachers.forEach(t => {
      if (selectedKhoa && String(t.khoa || "").trim() !== selectedKhoa) return;
      if (t.boMon) bmSet.add(String(t.boMon).trim());
    });

    const esc = window.AppUtils.escapeHtml;
    const sortedBm = Array.from(bmSet).sort((a, b) => a.localeCompare(b, "vi"));
    selBm.innerHTML = '<option value="">-- Tất cả Bộ môn --</option>' +
      sortedBm.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join("");

    if (prevBm && bmSet.has(prevBm)) {
      selBm.value = prevBm;
    } else if (resetIfInvalid) {
      selBm.value = "";
    }
  },

  updateTeachersDatalist() {
    const dl = document.getElementById("teachersDatalist");
    if (!dl) return;
    const esc = window.AppUtils.escapeHtml;
    dl.innerHTML = this.allTeachers.map(t =>
      `<option value="${esc(t.maGV)}">${esc(t.hoTen || "")} (${esc(t.boMon || t.khoa || "")})</option>`
    ).join("");
  },

  filterTeachers() {
    const norm = window.AppUtils.normalizeVietnamese;
    const q = norm(document.getElementById("teacherSearchInput")?.value || "");
    const khoa = document.getElementById("filterKhoaSelect")?.value || "";
    const bm = document.getElementById("filterBoMonSelect")?.value || "";
    const status = document.getElementById("filterStatusSelect")?.value || "";
    const sortBy = document.getElementById("sortTeachersSelect")?.value || "default";

    let list = this.allTeachers.filter(t => {
      const ma = String(t.maGV || "");
      const ten = String(t.hoTen || "");
      const matchText = !q || norm(ma).includes(q) || norm(ten).includes(q);
      const matchKhoa = !khoa || String(t.khoa || "").trim() === khoa;
      const matchBm = !bm || String(t.boMon || "").trim() === bm;

      const hours = window.AppUtils.parseNumber(t.gioQuyChuan, 0);
      const effectiveLocked = this.isTeacherEffectivelyLocked(t);
      const pendingSync = this.isTeacherPendingSync(t);
      let matchStatus = true;
      if (status === "pending-sync") matchStatus = pendingSync;
      else if (status === "locked") matchStatus = effectiveLocked;
      else if (status === "unlocked") matchStatus = !effectiveLocked;
      else if (status === "zero") matchStatus = hours <= 0;
      else if (status === "has-hours") matchStatus = hours > 0;

      return matchText && matchKhoa && matchBm && matchStatus;
    });

    if (sortBy === "hours-desc") {
      list = [...list].sort((a, b) => window.AppUtils.parseNumber(b.gioQuyChuan, 0) - window.AppUtils.parseNumber(a.gioQuyChuan, 0));
    } else if (sortBy === "hours-asc") {
      list = [...list].sort((a, b) => window.AppUtils.parseNumber(a.gioQuyChuan, 0) - window.AppUtils.parseNumber(b.gioQuyChuan, 0));
    } else if (sortBy === "name-asc") {
      list = [...list].sort((a, b) => String(a.hoTen || "").localeCompare(String(b.hoTen || ""), "vi"));
    } else if (sortBy === "code-asc") {
      list = [...list].sort((a, b) => String(a.maGV || "").localeCompare(String(b.maGV || ""), "vi"));
    }

    this.filteredTeachers = list;
    this.updateKpiStrip(list);
    this.renderTeachersGrid(list);
    this.updateSelectionBarUI();
  },

  getSelectedFilteredTeachers() {
    const list = Array.isArray(this.filteredTeachers) ? this.filteredTeachers : [];
    return list.filter(t => this.selectedMaGvs.has(String(t.maGV || "").trim().toUpperCase()));
  },

  toggleSelectAllVisible(checked) {
    const list = Array.isArray(this.filteredTeachers) ? this.filteredTeachers : [];
    list.forEach(t => {
      const code = String(t.maGV || "").trim().toUpperCase();
      if (!code) return;
      if (checked) this.selectedMaGvs.add(code);
      else this.selectedMaGvs.delete(code);
    });
    this.renderTeachersGrid(list);
    this.updateSelectionBarUI();
  },

  selectOnlyLockedVisible() {
    const list = Array.isArray(this.filteredTeachers) ? this.filteredTeachers : [];
    let lockedFound = 0;
    list.forEach(t => {
      const code = String(t.maGV || "").trim().toUpperCase();
      if (!code) return;
      if (this.isTeacherEffectivelyLocked(t)) {
        this.selectedMaGvs.add(code);
        lockedFound++;
      } else {
        this.selectedMaGvs.delete(code);
      }
    });
    this.renderTeachersGrid(list);
    this.updateSelectionBarUI();
    if (window.AppUtils) {
      if (lockedFound > 0) {
        window.AppUtils.toast(`🔒 Đã chọn nhanh ${lockedFound} giảng viên đã khóa trong danh sách đang lọc.`, "info", 2800);
      } else {
        window.AppUtils.toast("Chưa có giảng viên nào ở trạng thái ĐÃ KHÓA trong danh sách hiện tại.", "warning", 3200);
      }
    }
  },

  clearSelection() {
    const list = Array.isArray(this.filteredTeachers) ? this.filteredTeachers : [];
    list.forEach(t => {
      const code = String(t.maGV || "").trim().toUpperCase();
      if (code) this.selectedMaGvs.delete(code);
    });
    this.renderTeachersGrid(list);
    this.updateSelectionBarUI();
  },

  updateSelectionBarUI() {
    const user = (window.AuthModule && window.AuthModule.currentUser) || {};
    const canManage = !!(user.isAdmin || user.isManager);
    const bar = document.getElementById("teachersSelectionBar");
    if (bar) {
      bar.hidden = !canManage || !this.filteredTeachers || this.filteredTeachers.length === 0;
    }

    const list = Array.isArray(this.filteredTeachers) ? this.filteredTeachers : [];
    const selected = this.getSelectedFilteredTeachers();
    const visibleCount = list.length;
    const selectedCount = selected.length;
    const unlockedSelected = selected.filter(t => !this.isTeacherEffectivelyLocked(t)).length;

    const visEl = document.getElementById("selVisibleCount");
    if (visEl) visEl.textContent = String(visibleCount);

    const chkAll = document.getElementById("chkSelectAllTeachers");
    if (chkAll) {
      chkAll.checked = visibleCount > 0 && selectedCount === visibleCount;
      chkAll.indeterminate = selectedCount > 0 && selectedCount < visibleCount;
    }

    const clearBtn = document.getElementById("btnClearSelection");
    if (clearBtn) clearBtn.hidden = selectedCount === 0;

    const badge = document.getElementById("selectionStatusBadge");
    if (badge) {
      badge.classList.remove("is-ready", "is-warn");
      if (selectedCount === 0) {
        badge.textContent = "Đã chọn: 0 GV (Tick chọn hoặc Chọn toàn bộ để thống kê)";
      } else if (unlockedSelected === 0) {
        badge.classList.add("is-ready");
        badge.textContent = `✅ Đã chọn ${selectedCount}/${visibleCount} GV • 100% đã khóa — Sẵn sàng thống kê`;
      } else {
        badge.classList.add("is-warn");
        badge.textContent = `⚠️ Đã chọn ${selectedCount}/${visibleCount} GV • Còn ${unlockedSelected} GV chưa khóa`;
      }
    }

    const statsBtn = document.getElementById("btnBatchStats");
    if (statsBtn && !statsBtn.disabled) {
      statsBtn.textContent = selectedCount > 0
        ? `📊 Thống kê Mẫu tổng hợp (${selectedCount})`
        : "📊 Thống kê Mẫu tổng hợp";
    }
  },

  updateKpiStrip(list) {
    const totalAll = this.allTeachers.length;
    const shownCount = list.length;
    let totalHours = 0;
    let lockedCount = 0;
    let zeroCount = 0;

    list.forEach(t => {
      const h = window.AppUtils.parseNumber(t.gioQuyChuan, 0);
      totalHours += h;
      if (this.isTeacherEffectivelyLocked(t)) lockedCount++;
      if (h <= 0) zeroCount++;
    });

    const avgHours = shownCount > 0 ? totalHours / shownCount : 0;
    const unlockedCount = shownCount - lockedCount;

    const setTxt = (id, txt) => {
      const el = document.getElementById(id);
      if (el) el.textContent = txt;
    };

    setTxt("kpiTeacherCount", String(shownCount));
    setTxt("kpiTeacherTotalSub", `Tổng phạm vi quản lý: ${totalAll} GV`);
    setTxt("kpiTotalHours", window.AppUtils.formatNumber(totalHours, 2));
    setTxt("kpiAvgHoursSub", `TB: ${window.AppUtils.formatNumber(avgHours, 2)} giờ/GV`);
    setTxt("kpiLockRatio", `${lockedCount} / ${unlockedCount}`);
    setTxt("kpiZeroHourCount", String(zeroCount));
  },

  renderTeachersGrid(list) {
    const container = document.getElementById("teachersListContainer");
    if (!container) return;

    if (!list || list.length === 0) {
      container.innerHTML = '<div class="empty-state-box">Không tìm thấy giảng viên phù hợp với bộ lọc hiện tại.</div>';
      return;
    }

    const esc = window.AppUtils.escapeHtml;
    const user = window.AuthModule.currentUser || {};
    const canManage = !!(user.isAdmin || user.isManager);
    const masterLocked = Boolean(this.globalIsMasterLocked);

    container.innerHTML = list.map(t => {
      const maGV = String(t.maGV || "");
      const maKey = maGV.trim().toUpperCase();
      const hoTen = String(t.hoTen || "");
      const hours = window.AppUtils.parseNumber(t.gioQuyChuan, 0);
      const individualLocked = this.parseBool(t.isLocked);
      const isLocked = masterLocked || individualLocked;
      const isSelected = canManage && this.selectedMaGvs.has(maKey);
      const pendingSync = this.isTeacherPendingSync(t);

      const lockPill = masterLocked
        ? '<span class="lock-pill locked">🔒 Khóa toàn hệ thống</span>'
        : (individualLocked
          ? '<span class="lock-pill locked">🔒 Đã khóa cá nhân</span>'
          : '<span class="lock-pill unlocked">🔓 Đang mở</span>');

      const pendingPill = pendingSync
        ? '<span class="pending-sync-pill" title="Có biến động lớp trên TKB mới">🔄 Chờ đồng bộ</span>'
        : "";

      const selectChkHtml = canManage
        ? `<label class="teacher-select-wrap" title="Tick chọn GV ${esc(hoTen)} vào danh sách thống kê">
             <input type="checkbox" class="teacher-select-chk" data-action="toggle-select" data-magv="${esc(maGV)}" ${isSelected ? "checked" : ""} aria-label="Chọn giảng viên ${esc(hoTen)}">
           </label>`
        : "";

      const disableUnlockForManager = masterLocked && !user.isAdmin;
      const lockBtnHtml = canManage
        ? `<button type="button" class="btn-sm ${isLocked ? "btn-danger" : "btn-secondary"}"
                   data-action="toggle-lock" data-magv="${esc(maGV)}" data-locked="${individualLocked ? "true" : "false"}"
                   ${disableUnlockForManager ? 'disabled title="Hệ thống đang bật Master Lock — chỉ Admin mới có thể mở khóa"' : ""}>
             ${isLocked ? "🔒 Mở khóa" : "🔓 Khóa lại"}
           </button>`
        : "";

      return `
        <article class="teacher-card ${isLocked ? "is-locked" : ""} ${isSelected ? "is-selected" : ""}">
          <div>
            <div class="teacher-card-top">
              <div class="teacher-card-head-left">
                ${selectChkHtml}
                <div>
                  <span class="teacher-code">${esc(maGV)}</span> ${pendingPill}
                  <div class="teacher-title-line">${esc(hoTen)}</div>
                </div>
              </div>
              ${lockPill}
            </div>
            <div class="teacher-meta">
              <div>🏫 Khoa: <strong>${esc(t.khoa || "—")}</strong></div>
              <div>📂 Bộ môn: <strong>${esc(t.boMon || "—")}</strong></div>
            </div>
            <div class="teacher-hours ${hours <= 0 ? "is-zero" : ""}">
              <span>⏱️ Tổng giờ quy chuẩn</span>
              <span>${hours.toFixed(2)} giờ</span>
            </div>
          </div>
          <div class="teacher-card-footer">
            <button type="button" class="btn-primary btn-sm"
                    data-action="open-details" data-magv="${esc(maGV)}" data-hoten="${esc(hoTen)}">
              📋 Chi tiết bảng kê
            </button>
            ${lockBtnHtml}
          </div>
        </article>
      `;
    }).join("");
  },

  async checkMasterLockOnStartup() {
    const res = await window.GasApi.call("getMasterLockStatus", {});
    if (res && res.success) {
      this.updateMasterLockUI(res.isLocked);
      return this.globalIsMasterLocked;
    }
    return this.globalIsMasterLocked;
  },

  updateMasterLockUI(rawIsLocked) {
    const isLocked = this.parseBool(rawIsLocked);
    const changed = this.globalIsMasterLocked !== isLocked;
    this.globalIsMasterLocked = isLocked;

    const masterBtn = document.getElementById("btnMasterLock");
    const masterBanner = document.getElementById("masterLockBanner");
    const user = window.AuthModule.currentUser || {};

    if (masterBanner) {
      masterBanner.hidden = !isLocked;
    }

    if (masterBtn) {
      if (user.isAdmin) {
        masterBtn.hidden = false;
        masterBtn.textContent = isLocked ? "🔒 HỆ THỐNG ĐANG KHÓA (Master)" : "🔓 HỆ THỐNG MỞ (Master)";
        masterBtn.classList.toggle("is-locked", isLocked);
        masterBtn.classList.toggle("is-unlocked", !isLocked);
      } else {
        masterBtn.hidden = true;
      }
    }

    if (changed && this.allTeachers.length > 0) {
      this.filterTeachers();
    }

    if (window.DetailsModule && typeof window.DetailsModule.syncLockStateFromGlobal === "function") {
      window.DetailsModule.syncLockStateFromGlobal();
    }
  },

  async handleMasterLockToggle() {
    const user = window.AuthModule.currentUser || {};
    if (!user.isAdmin) {
      window.AppUtils.toast("Chỉ Admin mới có quyền Khóa toàn hệ thống!", "warning");
      return;
    }

    const nextState = !this.globalIsMasterLocked;
    const msg = nextState
      ? "KHÓA toàn bộ hệ thống (Đặt CONFIG!B24 = TRUE)?"
      : "MỞ KHÓA toàn bộ hệ thống (Đặt CONFIG!B24 = FALSE)?";

    if (!confirm(`XÁC NHẬN ADMIN:\n\nBạn có chắc chắn muốn ${msg}`)) return;

    const btn = document.getElementById("btnMasterLock");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "⏳ Đang xử lý...";
    }

    const res = await window.GasApi.call("toggleMasterLock", { isLocked: nextState });
    if (btn) btn.disabled = false;

    if (res && res.success) {
      window.AppUtils.toast(res.message || "Đã cập nhật trạng thái khóa hệ thống!", "success");
      const effectiveNext = res.isLocked !== undefined ? this.parseBool(res.isLocked) : nextState;
      this.updateMasterLockUI(effectiveNext);
      await this.reloadTeachersList();
    } else {
      window.AppUtils.toast("Lỗi: " + (res ? res.message : "Thao tác thất bại!"), "error");
      this.updateMasterLockUI(this.globalIsMasterLocked);
    }
  },

  async handleToggleLockClick(btnEl) {
    const maGV = btnEl.dataset.magv;
    const isCurrentlyLocked = btnEl.dataset.locked === "true";
    const newLockStatus = !isCurrentlyLocked;
    const user = window.AuthModule.currentUser || {};

    if (this.globalIsMasterLocked && !user.isAdmin) {
      window.AppUtils.toast("Admin đã khóa toàn bộ hệ thống (Master Lock)! Bạn không thể thay đổi khóa cá nhân.", "warning");
      return;
    }

    if (this.globalIsMasterLocked && isCurrentlyLocked && !user.isAdmin) {
      window.AppUtils.toast("Admin đã khóa toàn bộ hệ thống! Bạn không thể mở khóa cá nhân.", "warning");
      return;
    }

    btnEl.disabled = true;
    this.setLockBtnState(btnEl, newLockStatus);

    const res = await window.GasApi.call("toggleTeacherLock", {
      maGV: maGV,
      isLocked: newLockStatus
    });

    btnEl.disabled = false;

    if (!res || !res.success) {
      window.AppUtils.toast(res ? res.message : "Cập nhật khóa thất bại!", "error");
      this.setLockBtnState(btnEl, isCurrentlyLocked);
    } else {
      const confirmedLock = res.isLocked !== undefined ? this.parseBool(res.isLocked) : newLockStatus;
      const target = this.allTeachers.find(t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase());
      if (target) target.isLocked = confirmedLock;
      this.updateKpiStrip(this.filteredTeachers);
      this.renderTeachersGrid(this.filteredTeachers);
      this.updateSelectionBarUI();
      if (window.DetailsModule && typeof window.DetailsModule.syncLockStateFromGlobal === "function") {
        window.DetailsModule.syncLockStateFromGlobal();
      }
      window.AppUtils.toast(
        confirmedLock ? `Đã khóa bảng kê GV ${maGV}.` : `Đã mở khóa bảng kê GV ${maGV}.`,
        "success",
        2400
      );
    }
  },

  setLockBtnState(btnEl, isLocked) {
    btnEl.dataset.locked = isLocked ? "true" : "false";
    btnEl.textContent = isLocked ? "🔒 Mở khóa" : "🔓 Khóa lại";
    btnEl.classList.toggle("btn-danger", isLocked);
    btnEl.classList.toggle("btn-secondary", !isLocked);
  },

  async startSyncSelectedTeachers() {
    if (this._isSyncing) return;
    if (!this.filteredTeachers || this.filteredTeachers.length === 0) {
      window.AppUtils.toast("Không có giảng viên nào trong danh sách hiện tại để đồng bộ!", "warning");
      return;
    }

    const scopeVal = document.getElementById("syncSemesterScope")?.value || "ALL";
    const scopeMap = {
      ALL: ["1", "2", "HÈ"],
      HK2_HE: ["2", "HÈ"],
      HK2: ["2"],
      HE: ["HÈ"],
      HK1: ["1"]
    };
    const scopeLabelMap = {
      ALL: "Tất cả (HK I + HK II + HK Hè — Smart Merge từng dòng)",
      HK2_HE: "Chỉ HK II & HK Hè (Giữ nguyên HK I)",
      HK2: "Chỉ Học kỳ II",
      HE: "Chỉ Học kỳ Hè",
      HK1: "Chỉ Học kỳ I"
    };
    const targetSemesters = scopeMap[scopeVal] || ["1", "2", "HÈ"];
    const mergeMode = document.getElementById("syncMergeMode")?.value || "smart_sync";
    const lockedPolicy = document.getElementById("syncLockedPolicy")?.value || "update_and_unlock";
    const onlyPending = Boolean(document.getElementById("syncOnlyPendingChk")?.checked);
    const preserveSplitV2 = document.getElementById("syncPreserveSplitV2Chk")?.checked !== false;

    const targetList = onlyPending
      ? this.filteredTeachers.filter(t => this.isTeacherPendingSync(t))
      : this.filteredTeachers;

    if (targetList.length === 0) {
      window.AppUtils.toast("Không có giảng viên nào đang ở trạng thái CHỜ_ĐỒNG_BỘ trong danh sách hiện tại!", "info");
      return;
    }

    const lockedCount = targetList.filter(t => this.parseBool(t.isLocked)).length;
    const modeLabel = mergeMode === "append_only"
      ? "Chỉ bổ sung lớp mới (không tự xóa lớp ngoài TKB)"
      : "Đồng bộ chuẩn theo TKB (gỡ lớp chuyển GV, bảo toàn V4 Số đề & V5–V8)";
    const lockLabelMap = {
      update_and_unlock: "Cập nhật & tự mở khóa riêng GV có đổi lớp",
      skip_locked: "Bỏ qua GV đang bị khóa",
      force_keep_lock: "Cập nhật file & cột Q, giữ nguyên khóa"
    };
    const lockNote = lockedCount > 0
      ? `\n• Có ${lockedCount} GV đang KHÓA → ${lockLabelMap[lockedPolicy] || lockedPolicy}`
      : "";

    const confirmText =
      `Chạy Đồng bộ thông minh (Smart Merge) cho ${targetList.length} giảng viên?\n\n` +
      `• Phạm vi học kỳ: ${scopeLabelMap[scopeVal] || scopeVal}\n` +
      `• Chế độ gộp: ${modeLabel}${lockNote}\n` +
      `• Luôn bảo toàn 100% Số đề (V4), Vùng 5–8 và tự cập nhật cột Q (DS_GV).`;

    if (!confirm(confirmText)) {
      return;
    }

    const progBox = document.getElementById("syncProgressContainer");
    const progBar = document.getElementById("syncProgressBar");
    const progPct = document.getElementById("syncProgressPercent");
    const progLbl = document.getElementById("syncProgressLabel");
    const progTrack = document.getElementById("syncProgressTrack");
    const syncBtn = document.getElementById("btnBatchSync");

    this._isSyncing = true;
    if (syncBtn) syncBtn.disabled = true;
    if (progBox) progBox.hidden = false;
    if (progBar) {
      progBar.style.width = "40%";
      progBar.classList.add("is-indeterminate");
    }
    if (progPct) progPct.textContent = "Đang chạy...";
    if (progLbl) progLbl.textContent = `⏳ Đang Smart Merge TKB (${targetSemesters.join(", ")}) cho ${targetList.length} giảng viên...`;

    try {
      const maGvList = targetList.map(t => t.maGV);
      const auditMeta = (window.AuthModule && typeof window.AuthModule.getAuditUserMeta === "function")
        ? window.AuthModule.getAuditUserMeta()
        : {};

      const res = await window.GasApi.call("startBatchSync", {
        maGvList,
        targetSemesters,
        semesterScope: scopeVal,
        mergeMode,
        lockedPolicy,
        preserveSplitV2,
        onlyPending,
        ...auditMeta
      });

      if (progBar) progBar.classList.remove("is-indeterminate");

      if (!res || !res.success) {
        if (progBox) progBox.hidden = true;
        window.AppUtils.toast(res ? res.message : "Không thể chạy tiến trình đồng bộ!", "error", 5000);
        return;
      }

      if (progBar) progBar.style.width = "100%";
      if (progPct) progPct.textContent = "100%";
      if (progTrack) progTrack.setAttribute("aria-valuenow", "100");
      if (progLbl) progLbl.textContent = "✅ " + (res.message || "Hoàn thành đồng bộ dữ liệu!");
      window.AppUtils.toast(res.message || "Đã hoàn thành đồng bộ TKB!", "success", 6000);

      setTimeout(() => {
        if (progBox) progBox.hidden = true;
        this.reloadTeachersList();
      }, 1400);
    } finally {
      this._isSyncing = false;
      if (syncBtn) syncBtn.disabled = false;
    }
  }
};
