// ============================================================================
// MODULE QUẢN LÝ PHÂN CÔNG LỚP HỌC PHẦN & DANH MỤC HỌC PHẦN (DMHP)
// ============================================================================
window.CoursesModule = {
  allClasses: [],
  filteredClasses: [],
  classesPage: 1,
  classesPageSize: 100,

  dmhpMasterData: [],
  dmhpAvailableClassTypes: ["LEC", "LAB", "DIS", "WOR", "PRJ", "INT", "STD"],
  expandedCards: new Set(),
  activeDmhpSubtab: "dmhp-catalog",
  specialRules: [],
  specialRulesLoaded: false,
  specialRulesDirty: false,
  _isSavingSpecialRules: false,
  _eventsBound: false,
  _isSavingDmhp: false,

  init() {
    if (this._eventsBound) return;
    this._eventsBound = true;

    const debouncedFilterClasses = window.AppUtils.debounce(() => {
      this.classesPage = 1;
      this.filterClasses();
    }, 160);

    const debouncedFilterDmhp = window.AppUtils.debounce(() => this.filterDmhp(), 160);
    const debouncedFilterSpecial = window.AppUtils.debounce(() => this.filterSpecialRules(), 160);

    document.getElementById("classSearchInput")?.addEventListener("input", debouncedFilterClasses);
    document.getElementById("classHocKyFilter")?.addEventListener("change", () => {
      this.classesPage = 1;
      this.filterClasses();
    });
    document.getElementById("classAssignFilter")?.addEventListener("change", () => {
      this.classesPage = 1;
      this.filterClasses();
    });

    document.getElementById("dmhpSearchInput")?.addEventListener("input", debouncedFilterDmhp);
    document.getElementById("dmhpBoMonFilter")?.addEventListener("change", () => this.filterDmhp());
    document.getElementById("dmhpDirtyOnly")?.addEventListener("change", () => this.filterDmhp());

    document.getElementById("specialRuleSearchInput")?.addEventListener("input", debouncedFilterSpecial);
    document.getElementById("specialRuleKhoaFilter")?.addEventListener("change", () => this.filterSpecialRules());
    document.getElementById("specialRuleStatusFilter")?.addEventListener("change", () => this.filterSpecialRules());

    // Event delegation cho bảng phân công lớp HP
    const tbody = document.getElementById("classesTableBody");
    if (tbody) {
      tbody.addEventListener("input", (e) => {
        const input = e.target.closest(".inline-gv-input");
        if (!input) return;
        const orig = input.dataset.orig || "";
        const val = input.value.trim();
        input.classList.toggle("is-dirty", val.toUpperCase() !== orig.toUpperCase());

        const row = input.closest("tr");
        const nameCell = row?.querySelector(".cls-teacher-name");
        if (nameCell) {
          const teacher = this._findTeacherByCode(val);
          nameCell.textContent = teacher ? teacher.hoTen : (val ? "(Mã GV chưa có trong DS)" : "—");
        }
      });

      tbody.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.target.classList.contains("inline-gv-input")) {
          e.preventDefault();
          const rIdx = Number(e.target.dataset.ridx);
          if (rIdx) this.saveClassAssignment(rIdx);
        }
      });

      tbody.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-action='save-class']");
        if (!btn) return;
        const rIdx = Number(btn.dataset.ridx);
        if (rIdx) this.saveClassAssignment(rIdx, btn);
      });
    }
  },

  _findTeacherByCode(code) {
    const clean = String(code || "").trim().toUpperCase();
    if (!clean) return null;
    const list = (window.TeachersModule && window.TeachersModule.allTeachers) || [];
    return list.find(t => String(t.maGV || "").trim().toUpperCase() === clean) || null;
  },

  async loadClasses() {
    this.init();
    const tbody = document.getElementById("classesTableBody");
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="table-empty-cell">⏳ Đang tải danh sách lớp học phần...</td></tr>';
    }

    const res = await window.GasApi.call("getAccessibleClasses", {});
    if (!res || !res.success) {
      const msg = window.AppUtils.escapeHtml(res ? res.message : "Không tải được danh sách lớp!");
      if (tbody) tbody.innerHTML = `<tr><td colspan="8" class="table-empty-cell" style="color:var(--danger);">❌ ${msg}</td></tr>`;
      return;
    }

    this.allClasses = res.classes || res.data || [];
    this.classesPage = 1;
    this.filterClasses();
  },

  filterClasses() {
    const norm = window.AppUtils.normalizeVietnamese;
    const semFn = window.AppUtils.normalizeSemesterKey.bind(window.AppUtils);

    const q = norm(document.getElementById("classSearchInput")?.value || "");
    const hkFilter = document.getElementById("classHocKyFilter")?.value || "";
    const assignFilter = document.getElementById("classAssignFilter")?.value || "";

    this.filteredClasses = this.allClasses.filter(c => {
      if (hkFilter && semFn(c.hocKy) !== hkFilter) return false;
      const hasTeacher = Boolean(String(c.maGV || "").trim());
      if (assignFilter === "unassigned" && hasTeacher) return false;
      if (assignFilter === "assigned" && !hasTeacher) return false;
      if (!q) return true;
      const hay = norm(`${c.maChu} ${c.maSo} ${c.maChu}${c.maSo} ${c.khoiLop} ${c.loaiLop} ${c.tenMon || c.tenHp || ""} ${c.maGV} ${c.tenGV}`);
      return hay.includes(q);
    });

    this.renderClassesPage();
  },

  renderClassesPage() {
    const tbody = document.getElementById("classesTableBody");
    const countBadge = document.getElementById("classesCountBadge");
    const pagBar = document.getElementById("classesPaginationBar");
    if (!tbody) return;

    const total = this.filteredClasses.length;
    if (countBadge) {
      countBadge.textContent = `Hiển thị: ${total} / ${this.allClasses.length} lớp`;
    }

    if (total === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="table-empty-cell">Không có lớp học phần nào phù hợp.</td></tr>';
      if (pagBar) pagBar.hidden = true;
      return;
    }

    const totalPages = Math.max(1, Math.ceil(total / this.classesPageSize));
    if (this.classesPage > totalPages) this.classesPage = totalPages;
    const start = (this.classesPage - 1) * this.classesPageSize;
    const end = Math.min(start + this.classesPageSize, total);
    const pageRows = this.filteredClasses.slice(start, end);

    const esc = window.AppUtils.escapeHtml;
    const semFn = window.AppUtils.normalizeSemesterKey.bind(window.AppUtils);

    tbody.innerHTML = pageRows.map(c => {
      const rIdx = c.tkbRowIndex || c.rowIndex;
      const maGV = String(c.maGV || "").trim();
      const semKey = semFn(c.hocKy);
      const semLabel = window.AppUtils.formatSemesterLabel(c.hocKy);

      return `
        <tr class="${maGV ? "" : "row-unassigned"}">
          <td data-label="Học kỳ"><span class="sem-badge sem-${semKey}">${esc(semLabel)}</span></td>
          <td data-label="Mã học phần"><strong>${esc(c.maChu)} ${esc(c.maSo)}</strong></td>
          <td data-label="Khối lớp">${esc(c.khoiLop || "—")}</td>
          <td data-label="Loại">${esc(c.loaiLop || "—")}</td>
          <td data-label="Tên học phần">${esc(c.tenMon || c.tenHp || "")}</td>
          <td data-label="Mã GV">
            <input type="text" id="cls_gv_${esc(rIdx)}" class="inline-gv-input" list="teachersDatalist"
                   data-ridx="${esc(rIdx)}" data-orig="${esc(maGV)}" value="${esc(maGV)}"
                   placeholder="Nhập mã GV..." aria-label="Mã giảng viên dòng ${esc(rIdx)}">
          </td>
          <td data-label="Tên Giảng viên" class="cls-teacher-name">${esc(c.tenGV || "—")}</td>
          <td data-label="Thao tác">
            <button type="button" class="btn-info btn-sm" data-action="save-class" data-ridx="${esc(rIdx)}">💾 Lưu</button>
          </td>
        </tr>
      `;
    }).join("");

    if (pagBar) {
      if (totalPages > 1) {
        pagBar.hidden = false;
        pagBar.innerHTML = `
          <span>Đang xem dòng <strong>${start + 1}–${end}</strong> trong tổng số <strong>${total}</strong> lớp</span>
          <div style="display:flex; gap:6px; align-items:center;">
            <button type="button" class="btn-secondary btn-sm" ${this.classesPage <= 1 ? "disabled" : ""} onclick="window.CoursesModule.goToClassesPage(${this.classesPage - 1})">◀ Trước</button>
            <span>Trang <strong>${this.classesPage}</strong> / ${totalPages}</span>
            <button type="button" class="btn-secondary btn-sm" ${this.classesPage >= totalPages ? "disabled" : ""} onclick="window.CoursesModule.goToClassesPage(${this.classesPage + 1})">Sau ▶</button>
          </div>
        `;
      } else {
        pagBar.hidden = true;
      }
    }
  },

  goToClassesPage(page) {
    this.classesPage = Math.max(1, page);
    this.renderClassesPage();
  },

  async saveClassAssignment(tkbRowIndex, btnEl = null) {
    const input = document.getElementById(`cls_gv_${tkbRowIndex}`);
    if (!input) return;

    const newMaGV = input.value.trim();
    const teacherObj = this._findTeacherByCode(newMaGV);
    const newTenGV = teacherObj ? teacherObj.hoTen : "";

    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = "⏳";
    }

    const auditMeta = (window.AuthModule && typeof window.AuthModule.getAuditUserMeta === "function")
      ? window.AuthModule.getAuditUserMeta()
      : {};

    const res = await window.GasApi.call("updateClassAssignment", {
      tkbRowIndex: tkbRowIndex,
      newMaGV: newMaGV,
      newTenGV: newTenGV,
      ...auditMeta
    });

    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = "💾 Lưu";
    }

    if (res && res.success) {
      window.AppUtils.toast(res.message || "Đã cập nhật phân công giảng viên!", "success");
      const target = this.allClasses.find(c => (c.tkbRowIndex || c.rowIndex) === tkbRowIndex);
      if (target) {
        target.maGV = newMaGV;
        target.tenGV = newTenGV;
      }
      input.dataset.orig = newMaGV;
      input.classList.remove("is-dirty");
      const tr = input.closest("tr");
      if (tr) tr.classList.toggle("row-unassigned", !newMaGV);
    } else {
      window.AppUtils.toast(res ? res.message : "Cập nhật phân công thất bại!", "error");
    }
  },

  // --------------------------------------------------------------------------
  // TAB 3: DANH MỤC HỌC PHẦN & HỆ SỐ (DMHP)
  // --------------------------------------------------------------------------
  async loadDmhp() {
    this.init();
    const container = document.getElementById("dmhpContainer");
    const badge = document.getElementById("dmhpCountBadge");
    if (badge) badge.textContent = "Đang tải...";
    if (container) container.innerHTML = '<div class="loading-placeholder">⏳ Đang nạp Danh mục Học phần...</div>';

    const res = await window.GasApi.call("getDmHocPhan", {});
    if (!res || !res.success) {
      const msg = window.AppUtils.escapeHtml(res ? res.message : "Lỗi kết nối!");
      if (badge) badge.textContent = "⚠️ Lỗi tải";
      if (container) container.innerHTML = `<div class="error-state-box">❌ ${msg}</div>`;
      return;
    }

    this.dmhpMasterData = (res.courses || []).map((c, idx) => {
      const pairs = [];
      const coefObj = c.coefficients || {};
      this.dmhpAvailableClassTypes.forEach(ct => {
        const val = window.AppUtils.parseNumber(coefObj[ct], 0);
        if (coefObj[ct] !== undefined && coefObj[ct] !== "" && val > 0) {
          pairs.push({ classType: ct, coefficient: val });
        }
      });

      return {
        ...c,
        _uid: idx,
        _dirty: false,
        maHP: c.maGhep || `${c.maChu || ""}${c.maSo || ""}`,
        pairs: pairs
      };
    });

    this.expandedCards.clear();
    this.populateDmhpBoMonFilter();
    this.updateDmhpSaveButton();
    this.filterDmhp();
  },

  populateDmhpBoMonFilter() {
    const sel = document.getElementById("dmhpBoMonFilter");
    if (!sel) return;
    const prev = sel.value;
    const bmSet = new Set();
    this.dmhpMasterData.forEach(c => {
      const bm = String(c.boMonQL || c.boMon || "").trim();
      if (bm) bmSet.add(bm);
    });
    const esc = window.AppUtils.escapeHtml;
    const sorted = Array.from(bmSet).sort((a, b) => a.localeCompare(b, "vi"));
    sel.innerHTML = '<option value="">-- Tất cả Bộ môn QL --</option>' +
      sorted.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join("");
    if (prev && bmSet.has(prev)) sel.value = prev;
  },

  filterDmhp() {
    const norm = window.AppUtils.normalizeVietnamese;
    const q = norm(document.getElementById("dmhpSearchInput")?.value || "");
    const bm = document.getElementById("dmhpBoMonFilter")?.value || "";
    const dirtyOnly = Boolean(document.getElementById("dmhpDirtyOnly")?.checked);

    const filtered = this.dmhpMasterData.filter(c => {
      if (dirtyOnly && !c._dirty) return false;
      if (bm && String(c.boMonQL || c.boMon || "").trim() !== bm) return false;
      if (!q) return true;
      return norm(c.maHP).includes(q) || norm(c.tenHP || "").includes(q);
    });
    this.renderDmhpList(filtered);
  },

  updateDmhpSaveButton() {
    const btn = document.getElementById("btnSaveDmhp");
    if (!btn || this._isSavingDmhp) return;
    const dirtyCount = this.dmhpMasterData.filter(c => c._dirty).length;
    btn.textContent = dirtyCount > 0 ? `💾 Lưu thay đổi Hệ số (${dirtyCount})` : "💾 Lưu thay đổi Hệ số";
  },

  toggleDmhpCard(uid) {
    const cardEl = document.getElementById(`dmhp-card-${uid}`);
    if (!cardEl) return;
    const headerBtn = cardEl.querySelector(".dmhp-card-header");
    if (this.expandedCards.has(uid)) {
      this.expandedCards.delete(uid);
      cardEl.classList.remove("active");
      if (headerBtn) headerBtn.setAttribute("aria-expanded", "false");
    } else {
      this.expandedCards.add(uid);
      cardEl.classList.add("active");
      if (headerBtn) headerBtn.setAttribute("aria-expanded", "true");
    }
  },

  renderDmhpList(courses) {
    const container = document.getElementById("dmhpContainer");
    const badge = document.getElementById("dmhpCountBadge");
    if (badge) badge.textContent = `Tổng số: ${courses.length} / ${this.dmhpMasterData.length} học phần`;
    if (!container) return;

    if (courses.length === 0) {
      container.innerHTML = '<div class="empty-state-box">Không tìm thấy học phần nào khớp bộ lọc!</div>';
      return;
    }

    const esc = window.AppUtils.escapeHtml;

    container.innerHTML = courses.map(item => {
      const uid = item._uid;
      const isExpanded = this.expandedCards.has(uid);
      const summary = item.pairs.length > 0
        ? item.pairs.map(p => `${p.classType}: ${p.coefficient}`).join(" | ")
        : "Chưa có hệ số";

      const dirtyPill = item._dirty
        ? '<span class="dmhp-dirty-pill">● Chưa lưu</span>'
        : "";

      return `
        <div class="dmhp-card ${isExpanded ? "active" : ""} ${item._dirty ? "is-dirty" : ""}" id="dmhp-card-${uid}">
          <button type="button" class="dmhp-card-header" aria-expanded="${isExpanded ? "true" : "false"}" onclick="window.CoursesModule.toggleDmhpCard(${uid})">
            <div class="dmhp-card-title">
              <span>[${esc(item.maHP)}] ${esc(item.tenHP || "")}</span>
              <span class="dmhp-badge-summary" id="dmhp-summary-${uid}">${esc(summary)}</span>
              <span id="dmhp-dirty-${uid}">${dirtyPill}</span>
            </div>
            <div class="dmhp-card-meta">
              <span>🏫 ${esc(item.boMonQL || item.boMon || "—")}</span>
              <span class="dmhp-chevron" aria-hidden="true">▼</span>
            </div>
          </button>
          <div class="dmhp-card-body">
            <div id="dmhp-pairs-${uid}">${this.renderPairsHtml(uid, item.pairs)}</div>
            <button type="button" id="dmhp-addbtn-${uid}" class="btn-info btn-sm" style="margin-top:8px;"
                    ${item.pairs.length >= 7 ? "disabled" : ""}
                    onclick="window.CoursesModule.addPair(${uid})">➕ Thêm Loại lớp / Hệ số</button>
          </div>
        </div>
      `;
    }).join("");
  },

  renderPairsHtml(uid, pairs) {
    if (!pairs || pairs.length === 0) {
      return '<div style="color:var(--text-muted); font-style:italic; font-size:13px;">Chưa thiết lập hệ số.</div>';
    }
    const esc = window.AppUtils.escapeHtml;

    return pairs.map((p, idx) => {
      const opts = this.dmhpAvailableClassTypes.map(ct =>
        `<option value="${ct}" ${ct.toUpperCase() === String(p.classType || "").toUpperCase() ? "selected" : ""}>${ct}</option>`
      ).join("");

      return `
        <div class="dmhp-pair-row">
          <div class="dmhp-pair-header">
            <span>Loại lớp ${idx + 1}:</span>
            <button type="button" class="btn-danger-soft btn-sm" onclick="window.CoursesModule.deletePair(${uid}, ${idx})">🗑️ Xóa</button>
          </div>
          <div class="dmhp-pair-body">
            <select onchange="window.CoursesModule.updatePair(${uid}, ${idx}, 'classType', this.value)" aria-label="Loại lớp">
              ${opts}
            </select>
            <label>Hệ số:</label>
            <input type="text" inputmode="decimal" autocomplete="off" value="${esc(p.coefficient ?? "")}"
                   placeholder="VD: 0.6 hoặc 0,6"
                   oninput="window.CoursesModule.updatePair(${uid}, ${idx}, 'coefficient', this.value)"
                   onblur="if(window.AppUtils && this.value.trim()!==''){ this.value = window.AppUtils.formatDecimalInput(this.value, '', 4); window.CoursesModule.updatePair(${uid}, ${idx}, 'coefficient', this.value); }"
                   style="width:100px;" aria-label="Hệ số học phần">
          </div>
        </div>
      `;
    }).join("");
  },

  refreshSingleCard(uid) {
    const item = this.dmhpMasterData[uid];
    if (!item) return;
    item._dirty = true;

    const card = document.getElementById(`dmhp-card-${uid}`);
    if (card) card.classList.add("is-dirty");

    const dirtySpan = document.getElementById(`dmhp-dirty-${uid}`);
    if (dirtySpan) dirtySpan.innerHTML = '<span class="dmhp-dirty-pill">● Chưa lưu</span>';

    const pairsBox = document.getElementById(`dmhp-pairs-${uid}`);
    if (pairsBox) pairsBox.innerHTML = this.renderPairsHtml(uid, item.pairs);

    const addBtn = document.getElementById(`dmhp-addbtn-${uid}`);
    if (addBtn) addBtn.disabled = (item.pairs.length >= 7);

    const badge = document.getElementById(`dmhp-summary-${uid}`);
    if (badge) {
      badge.textContent = item.pairs.length > 0
        ? item.pairs.map(p => `${p.classType}: ${p.coefficient}`).join(" | ")
        : "Chưa có hệ số";
    }
    this.updateDmhpSaveButton();
  },

  addPair(uid) {
    const item = this.dmhpMasterData[uid];
    if (!item || item.pairs.length >= 7) return;
    const used = item.pairs.map(p => String(p.classType || "").toUpperCase());
    const nextType = this.dmhpAvailableClassTypes.find(ct => !used.includes(ct.toUpperCase())) || "LEC";
    item.pairs.push({ classType: nextType, coefficient: 1.0 });
    this.refreshSingleCard(uid);
  },

  deletePair(uid, idx) {
    const item = this.dmhpMasterData[uid];
    if (!item) return;
    item.pairs.splice(idx, 1);
    this.refreshSingleCard(uid);
  },

  updatePair(uid, idx, field, val) {
    const item = this.dmhpMasterData[uid];
    if (!item || !item.pairs[idx]) return;
    item._dirty = true;

    if (field === "classType") {
      if (item.pairs.some((p, i) => i !== idx && String(p.classType || "").toUpperCase() === val.toUpperCase())) {
        window.AppUtils.toast(`Loại lớp "${val}" bị trùng trong cùng 1 học phần!`, "warning");
        this.refreshSingleCard(uid);
        return;
      }
      item.pairs[idx].classType = val;
    } else {
      const trimmed = String(val ?? "").trim();
      const parsed = window.AppUtils && typeof window.AppUtils.parseDecimalInput === "function"
        ? window.AppUtils.parseDecimalInput(trimmed, NaN)
        : Number(trimmed.replace(/,/g, "."));
      item.pairs[idx].coefficient = trimmed !== "" && Number.isFinite(parsed) && parsed >= 0 ? parsed : "";
    }

    const card = document.getElementById(`dmhp-card-${uid}`);
    if (card) card.classList.add("is-dirty");

    const dirtySpan = document.getElementById(`dmhp-dirty-${uid}`);
    if (dirtySpan) dirtySpan.innerHTML = '<span class="dmhp-dirty-pill">● Chưa lưu</span>';

    const badge = document.getElementById(`dmhp-summary-${uid}`);
    if (badge) {
      badge.textContent = item.pairs.length > 0
        ? item.pairs.map(p => `${p.classType}: ${p.coefficient}`).join(" | ")
        : "Chưa có hệ số";
    }
    this.updateDmhpSaveButton();
  },

  async saveDmhp() {
    if (this._isSavingDmhp) return;
    const modifiedItems = this.dmhpMasterData.filter(c => c._dirty);
    if (modifiedItems.length === 0) {
      window.AppUtils.toast("Chưa có học phần nào được thay đổi.", "info");
      return;
    }
    if (!confirm(`Xác nhận lưu thay đổi hệ số cho ${modifiedItems.length} học phần?`)) return;

    const btn = document.getElementById("btnSaveDmhp");
    this._isSavingDmhp = true;
    if (btn) btn.disabled = true;

    let successCount = 0;
    try {
      for (let i = 0; i < modifiedItems.length; i++) {
        const item = modifiedItems[i];
        if (btn) btn.textContent = `⏳ Đang lưu ${i + 1}/${modifiedItems.length}...`;

        const coefficients = {};
        item.pairs.forEach(p => {
          if (p.classType && p.coefficient !== "" && Number(p.coefficient) > 0) {
            coefficients[p.classType.toUpperCase()] = Number(p.coefficient);
          }
        });

        const res = await window.GasApi.call("updateDmHocPhan", {
          rowIndex: item.rowIndex,
          maChu: item.maChu,
          maSo: item.maSo,
          tenHP: item.tenHP,
          coefficients: coefficients
        });

        if (res && res.success) {
          item._dirty = false;
          successCount++;
        } else {
          window.AppUtils.toast(`Lỗi khi lưu ${item.maHP}: ${res ? res.message : "Thất bại"}`, "error", 5500);
          break;
        }
      }

      if (successCount > 0) {
        window.AppUtils.toast(`Đã lưu thành công ${successCount}/${modifiedItems.length} học phần!`, "success");
        await this.loadDmhp();
      }
    } finally {
      this._isSavingDmhp = false;
      if (btn) btn.disabled = false;
      this.updateDmhpSaveButton();
    }
  },

  // --------------------------------------------------------------------------
  // TAB 3B: QUY TẮC HỆ SỐ ĐẶC BIỆT THEO SĨ SỐ SV (DM_HE_SO_DAC_BIET)
  // --------------------------------------------------------------------------
  switchDmhpSubtab(subtabId) {
    this.activeDmhpSubtab = subtabId === "dmhp-special" ? "dmhp-special" : "dmhp-catalog";
    document.querySelectorAll("#tab-dmhp .subtab-btn").forEach(btn => {
      const active = btn.dataset.subtab === this.activeDmhpSubtab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    const catPanel = document.getElementById("subpanel-dmhp-catalog");
    const specPanel = document.getElementById("subpanel-dmhp-special");
    if (catPanel) catPanel.hidden = this.activeDmhpSubtab !== "dmhp-catalog";
    if (specPanel) specPanel.hidden = this.activeDmhpSubtab !== "dmhp-special";

    if (this.activeDmhpSubtab === "dmhp-special" && !this.specialRulesLoaded) {
      this.loadSpecialRules();
    }
  },

  syncSpecialRulesToApp(rulesList) {
    if (window.DetailsModule && typeof window.DetailsModule.setSpecialRules === "function") {
      window.DetailsModule.setSpecialRules(rulesList);
    }
  },

  async loadSpecialRules(force = false) {
    this.init();
    if (this.specialRulesLoaded && !force) {
      this.filterSpecialRules();
      return;
    }

    const tbody = document.getElementById("specialRulesTableBody");
    const badge = document.getElementById("specialRulesCountBadge");
    if (badge) badge.textContent = "Đang tải...";
    if (tbody) {
      tbody.innerHTML = '<tr><td colspan="8" class="table-empty-cell">⏳ Đang tải danh sách quy tắc hệ số đặc biệt (DM_HE_SO_DAC_BIET)...</td></tr>';
    }

    const res = await window.GasApi.call("getSpecialCourseRules", {});
    if (!res || !res.success) {
      const msg = window.AppUtils.escapeHtml(res ? res.message : "Chưa kết nối được API getSpecialCourseRules!");
      if (badge) badge.textContent = "⚠️ Chưa nạp";
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="8" class="table-empty-cell" style="color:var(--warn);">⚠️ ${msg}</td></tr>`;
      }
      return;
    }

    const rawList = Array.isArray(res.rules) ? res.rules : (Array.isArray(res.data) ? res.data : []);
    this.specialRules = rawList.map(r => ({
      ...window.AppUtils.normalizeSpecialRule(r),
      _dirty: false
    }));
    this.specialRulesLoaded = true;
    this.specialRulesDirty = false;
    this.syncSpecialRulesToApp(this.specialRules);
    this.populateSpecialRuleKhoaFilter();
    this.updateSpecialRulesSaveButton();
    this.filterSpecialRules();
  },

  populateSpecialRuleKhoaFilter() {
    const sel = document.getElementById("specialRuleKhoaFilter");
    const dl = document.getElementById("sr_khoaDatalist");
    const khoaSet = new Set(["KHOA XÂY DỰNG"]);
    this.specialRules.forEach(r => {
      if (r.khoa) khoaSet.add(r.khoa);
    });
    const userKhoa = String((window.AuthModule && window.AuthModule.currentUser && (window.AuthModule.currentUser.khoa || window.AuthModule.currentUser.donVi)) || "").trim();
    if (userKhoa) khoaSet.add(userKhoa);

    const sorted = Array.from(khoaSet).sort((a, b) => a.localeCompare(b, "vi"));
    const esc = window.AppUtils.escapeHtml;

    if (sel) {
      const prev = sel.value;
      sel.innerHTML = '<option value="">-- Tất cả Khoa --</option>' +
        sorted.map(k => `<option value="${esc(k)}">${esc(k)}</option>`).join("");
      if (prev && khoaSet.has(prev)) sel.value = prev;
    }
    if (dl) {
      dl.innerHTML = sorted.map(k => `<option value="${esc(k)}"></option>`).join("");
    }
  },

  updateSpecialRulesSaveButton() {
    const btn = document.getElementById("btnSaveSpecialRules");
    if (!btn || this._isSavingSpecialRules) return;
    btn.textContent = this.specialRulesDirty
      ? `💾 Lưu Quy tắc Đặc biệt (Có thay đổi)`
      : "💾 Lưu Quy tắc Đặc biệt";
    btn.classList.toggle("btn-success", this.specialRulesDirty);
    btn.classList.toggle("btn-primary", !this.specialRulesDirty);
  },

  filterSpecialRules() {
    const norm = window.AppUtils.normalizeVietnamese;
    const q = norm(document.getElementById("specialRuleSearchInput")?.value || "");
    const khoa = document.getElementById("specialRuleKhoaFilter")?.value || "";
    const status = document.getElementById("specialRuleStatusFilter")?.value || "";

    const indexed = this.specialRules
      .map((rule, idx) => ({ rule, idx }))
      .filter(({ rule }) => {
        if (khoa && rule.khoa !== khoa) return false;
        if (status === "active" && !rule.hieuLuc) return false;
        if (status === "inactive" && rule.hieuLuc) return false;
        if (!q) return true;
        const hay = norm(`${rule.khoa} ${rule.maGhep} ${rule.maChu} ${rule.maSo} ${rule.tenHP} ${rule.loaiLop} ${rule.ghiChu}`);
        return hay.includes(q);
      });

    this.renderSpecialRulesTable(indexed);
  },

  renderSpecialRulesTable(indexedList) {
    const tbody = document.getElementById("specialRulesTableBody");
    const badge = document.getElementById("specialRulesCountBadge");
    if (badge) {
      const activeCount = this.specialRules.filter(r => r.hieuLuc).length;
      badge.textContent = `${indexedList.length} / ${this.specialRules.length} quy tắc (${activeCount} đang bật)`;
    }
    if (!tbody) return;

    if (indexedList.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" class="table-empty-cell">Chưa có quy tắc học phần đặc biệt nào khớp bộ lọc. Bấm <strong>➕ Thêm quy tắc HP</strong> để cấu hình.</td></tr>';
      return;
    }

    const esc = window.AppUtils.escapeHtml;
    const canManage = window.AuthModule && typeof window.AuthModule.canManageSpecialRules === "function"
      ? window.AuthModule.canManageSpecialRules()
      : true;

    tbody.innerHTML = indexedList.map(({ rule, idx }) => {
      const opSymbol = rule.dieuKienVuot === ">" ? "&gt;" : "≥";
      const thresholdText = rule.nguongSV > 0 ? `${opSymbol} ${rule.nguongSV} SV` : "Luôn theo SV";
      const defaultQc = window.AppUtils.roundNumber((rule.vuotSoGio || 30) * (rule.vuotHeSo || 0.8), 2);
      const defaultDesc = rule.nguongSV > 0
        ? `${esc(rule.vuotDVT)} • ${rule.vuotSoGio > 0 ? rule.vuotSoGio : "Cột T"} × <strong>${rule.vuotHeSo}</strong>${rule.vuotSoGio > 0 ? ` (= ${defaultQc.toFixed(2)} QC)` : ""}`
        : '<span style="color:var(--text-muted);">Không áp dụng</span>';
      const belowDesc = `${esc(rule.thapDVT)} • Số SV × <strong>${rule.thapHeSoSV}</strong>`;

      return `
        <tr class="${rule.hieuLuc ? "" : "row-rule-inactive"} ${rule._dirty ? "row-rule-dirty" : ""}">
          <td data-label="Khoa"><span class="rule-khoa-pill">${esc(rule.khoa || "Chung")}</span></td>
          <td data-label="Học phần">
            <strong>${esc(rule.maGhep)}</strong>
            ${rule._dirty ? '<span class="dmhp-dirty-pill" style="margin-left:4px;">●</span>' : ""}
            <div class="rule-course-name">${esc(rule.tenHP || "—")}</div>
            ${rule.ghiChu ? `<div class="rule-note-sub">📝 ${esc(rule.ghiChu)}</div>` : ""}
          </td>
          <td data-label="Loại"><span class="sem-badge sem-hk2">${esc(rule.loaiLop)}</span></td>
          <td data-label="Giới hạn SV"><strong class="rule-threshold-chip">${thresholdText}</strong></td>
          <td data-label="Khi đạt ngưỡng">${defaultDesc}</td>
          <td data-label="Khi thấp hơn">${belowDesc}</td>
          <td data-label="Trạng thái">
            <button type="button" class="btn-sm ${rule.hieuLuc ? "btn-success" : "btn-secondary"}"
                    ${canManage ? "" : "disabled"}
                    onclick="window.CoursesModule.toggleSpecialRuleActive(${idx})">
              ${rule.hieuLuc ? "✅ Đang bật" : "⏸️ Tạm tắt"}
            </button>
          </td>
          <td data-label="Thao tác">
            <div class="rule-row-actions">
              <button type="button" class="btn-info btn-sm" ${canManage ? "" : "disabled"} onclick="window.CoursesModule.openSpecialRuleForm(${idx})">✏️ Sửa</button>
              <button type="button" class="btn-danger-soft btn-sm" ${canManage ? "" : "disabled"} onclick="window.CoursesModule.deleteSpecialRule(${idx})">🗑️</button>
            </div>
          </td>
        </tr>
      `;
    }).join("");
  },

  normalizeRuleInputEl(el, isInt = false) {
    if (!el || !window.AppUtils) return;
    const raw = String(el.value || "").trim();
    if (raw === "") return;
    const num = window.AppUtils.parseDecimalInput(raw, NaN);
    if (!Number.isFinite(num) || num < 0) return;
    el.value = isInt ? String(Math.round(num)) : window.AppUtils.formatDecimalInput(num, raw, 4);
    this.onSpecialRuleFormChange();
  },

  openSpecialRuleForm(editIndex = -1) {
    const box = document.getElementById("specialRuleEditorBox");
    const titleEl = document.getElementById("specialRuleEditorTitle");
    if (!box) return;

    const isEdit = editIndex >= 0 && this.specialRules[editIndex];
    const rule = isEdit
      ? this.specialRules[editIndex]
      : window.AppUtils.normalizeSpecialRule({
          khoa: document.getElementById("specialRuleKhoaFilter")?.value || "KHOA XÂY DỰNG",
          loaiLop: "PRJ",
          nguongSV: 19,
          dieuKienVuot: ">=",
          vuotDVT: "Giờ",
          vuotSoGio: 30,
          vuotHeSo: 0.8,
          thapDVT: "SV",
          thapHeSoSV: 1.28,
          hieuLuc: true
        });

    document.getElementById("sr_editIndex").value = String(isEdit ? editIndex : -1);
    document.getElementById("sr_khoa").value = rule.khoa || "";
    document.getElementById("sr_maChu").value = rule.maChu || "";
    document.getElementById("sr_maSo").value = rule.maSo || "";
    document.getElementById("sr_loaiLop").value = rule.loaiLop || "PRJ";
    document.getElementById("sr_tenHP").value = rule.tenHP || "";
    document.getElementById("sr_nguongSV").value = String(rule.nguongSV ?? 19);
    document.getElementById("sr_dieuKienVuot").value = rule.dieuKienVuot === ">" ? ">" : ">=";
    document.getElementById("sr_vuotSoGio").value = rule.vuotSoGio > 0 ? String(rule.vuotSoGio) : "";
    document.getElementById("sr_vuotHeSo").value = String(rule.vuotHeSo ?? 0.8);
    document.getElementById("sr_vuotDVT").value = rule.vuotDVT || "Giờ";
    document.getElementById("sr_thapDVT").value = rule.thapDVT || "SV";
    document.getElementById("sr_thapHeSoSV").value = String(rule.thapHeSoSV ?? 1.28);
    document.getElementById("sr_hieuLuc").value = rule.hieuLuc ? "true" : "false";
    document.getElementById("sr_ghiChu").value = rule.ghiChu || "";

    if (titleEl) {
      titleEl.textContent = isEdit
        ? `✏️ Chỉnh sửa quy tắc đặc biệt: ${rule.maGhep} (${rule.loaiLop})`
        : "➕ Thêm học phần vào danh sách quy tắc đặc biệt";
    }

    box.hidden = false;
    this.onSpecialRuleFormChange();
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  },

  closeSpecialRuleForm() {
    const box = document.getElementById("specialRuleEditorBox");
    if (box) box.hidden = true;
  },

  _readSpecialRuleFormCandidate() {
    return window.AppUtils.normalizeSpecialRule({
      khoa: document.getElementById("sr_khoa")?.value || "",
      maChu: document.getElementById("sr_maChu")?.value || "",
      maSo: document.getElementById("sr_maSo")?.value || "",
      loaiLop: document.getElementById("sr_loaiLop")?.value || "PRJ",
      tenHP: document.getElementById("sr_tenHP")?.value || "",
      nguongSV: document.getElementById("sr_nguongSV")?.value ?? 0,
      dieuKienVuot: document.getElementById("sr_dieuKienVuot")?.value || ">=",
      vuotSoGio: document.getElementById("sr_vuotSoGio")?.value ?? 0,
      vuotHeSo: document.getElementById("sr_vuotHeSo")?.value ?? 0.8,
      vuotDVT: document.getElementById("sr_vuotDVT")?.value || "Giờ",
      thapDVT: document.getElementById("sr_thapDVT")?.value || "SV",
      thapHeSoSV: document.getElementById("sr_thapHeSoSV")?.value ?? 1,
      hieuLuc: document.getElementById("sr_hieuLuc")?.value !== "false",
      ghiChu: document.getElementById("sr_ghiChu")?.value || ""
    });
  },

  onSpecialRuleFormChange() {
    // Gợi ý tự động Tên học phần từ DM_HOC_PHAN nếu người dùng đang để trống
    const tenEl = document.getElementById("sr_tenHP");
    const candidate = this._readSpecialRuleFormCandidate();
    if (tenEl && !tenEl.value.trim() && candidate.maGhep && this.dmhpMasterData.length > 0) {
      const hit = this.dmhpMasterData.find(c => window.AppUtils.normalizeCourseCode(c.maHP) === candidate.maGhep);
      if (hit && hit.tenHP) tenEl.value = hit.tenHP;
    }

    const simBox = document.getElementById("specialRuleSimPreview");
    if (!simBox) return;
    const esc = window.AppUtils.escapeHtml;
    const thr = candidate.nguongSV;
    if (thr <= 0) {
      const res10 = window.AppUtils.evaluateSpecialCourseRule({ ...candidate, hieuLuc: true }, 10, candidate.vuotSoGio || 30);
      simBox.innerHTML = `<strong>🧪 Mô phỏng kiểm thử:</strong> Ngưỡng SV = 0 (luôn tính theo SV) → VD 10 SV: <strong>${res10.soLuong} × ${res10.heSo} = ${res10.quyChuan.toFixed(2)} giờ QC</strong> (${esc(res10.donViTinh)}).`;
      return;
    }

    const belowSv = Math.max(1, thr - 1);
    const exactSv = thr;
    const aboveSv = thr + 10;
    const rBelow = window.AppUtils.evaluateSpecialCourseRule({ ...candidate, hieuLuc: true }, belowSv, candidate.vuotSoGio || 30);
    const rExact = window.AppUtils.evaluateSpecialCourseRule({ ...candidate, hieuLuc: true }, exactSv, candidate.vuotSoGio || 30);
    const rAbove = window.AppUtils.evaluateSpecialCourseRule({ ...candidate, hieuLuc: true }, aboveSv, candidate.vuotSoGio || 30);

    simBox.innerHTML = `
      <div><strong>🧪 Mô phỏng ranh giới cho ${esc(candidate.maGhep || "HP")} (${esc(candidate.loaiLop)}) — Vùng 2:</strong></div>
      <div class="sim-cases-row">
        <span class="sim-pill is-sv"><strong>${belowSv} SV</strong> (&lt; ${thr}): ${esc(rBelow.donViTinh)} • ${rBelow.soLuong} × ${rBelow.heSo} = <strong>${rBelow.quyChuan.toFixed(2)} QC</strong></span>
        <span class="sim-pill ${rExact.isAtOrAbove ? "is-default" : "is-sv"}"><strong>${exactSv} SV</strong> (= ${thr}): ${esc(rExact.donViTinh)} • ${rExact.soLuong} × ${rExact.heSo} = <strong>${rExact.quyChuan.toFixed(2)} QC</strong></span>
        <span class="sim-pill is-default"><strong>${aboveSv} SV</strong> (&gt; ${thr}): ${esc(rAbove.donViTinh)} • ${rAbove.soLuong} × ${rAbove.heSo} = <strong>${rAbove.quyChuan.toFixed(2)} QC</strong></span>
      </div>
    `;
  },

  applySpecialRuleForm() {
    const editIdx = Number(document.getElementById("sr_editIndex")?.value ?? -1);
    const candidate = this._readSpecialRuleFormCandidate();

    if (!candidate.khoa) {
      window.AppUtils.toast("Vui lòng nhập tên Khoa quản lý (VD: KHOA XÂY DỰNG)!", "warning");
      return;
    }
    if (!candidate.maChu || !candidate.maSo) {
      window.AppUtils.toast("Vui lòng nhập đầy đủ Mã chữ và Mã số học phần!", "warning");
      return;
    }
    if (!candidate.thapHeSoSV || candidate.thapHeSoSV <= 0) {
      window.AppUtils.toast("Hệ số theo SV phải lớn hơn 0!", "warning");
      return;
    }
    if (candidate.nguongSV > 0 && (!candidate.vuotHeSo || candidate.vuotHeSo <= 0)) {
      window.AppUtils.toast("Hệ số mặc định khi đạt ngưỡng phải lớn hơn 0!", "warning");
      return;
    }

    const newKey = window.AppUtils.makeSpecialRuleKey(candidate.maGhep, candidate.loaiLop);
    const dupIdx = this.specialRules.findIndex((r, i) =>
      i !== editIdx && window.AppUtils.makeSpecialRuleKey(r.maGhep, r.loaiLop) === newKey
    );
    if (dupIdx !== -1) {
      window.AppUtils.toast(`Học phần ${candidate.maGhep} (${candidate.loaiLop}) đã có trong danh sách quy tắc đặc biệt!`, "warning", 4500);
      return;
    }

    if (editIdx >= 0 && this.specialRules[editIdx]) {
      this.specialRules[editIdx] = { ...candidate, _dirty: true };
    } else {
      this.specialRules.unshift({ ...candidate, _dirty: true });
    }

    this.specialRulesDirty = true;
    this.syncSpecialRulesToApp(this.specialRules);
    this.populateSpecialRuleKhoaFilter();
    this.updateSpecialRulesSaveButton();
    this.filterSpecialRules();
    this.closeSpecialRuleForm();
    window.AppUtils.toast(`Đã cập nhật ${candidate.maGhep} (${candidate.loaiLop}) vào danh sách tạm — bấm "Lưu Quy tắc Đặc biệt" để ghi xuống MASTER!`, "success", 4500);
  },

  toggleSpecialRuleActive(idx) {
    const rule = this.specialRules[idx];
    if (!rule) return;
    rule.hieuLuc = !rule.hieuLuc;
    rule._dirty = true;
    this.specialRulesDirty = true;
    this.syncSpecialRulesToApp(this.specialRules);
    this.updateSpecialRulesSaveButton();
    this.filterSpecialRules();
  },

  deleteSpecialRule(idx) {
    const rule = this.specialRules[idx];
    if (!rule) return;
    if (!confirm(`Xác nhận xóa quy tắc đặc biệt cho ${rule.maGhep} (${rule.loaiLop})?`)) return;
    this.specialRules.splice(idx, 1);
    this.specialRulesDirty = true;
    this.syncSpecialRulesToApp(this.specialRules);
    this.updateSpecialRulesSaveButton();
    this.filterSpecialRules();
    window.AppUtils.toast(`Đã xóa ${rule.maGhep} (${rule.loaiLop}) khỏi danh sách tạm — bấm "Lưu Quy tắc Đặc biệt" để lưu.`, "info");
  },

  async saveSpecialRules() {
    if (this._isSavingSpecialRules) return;
    if (window.AuthModule && typeof window.AuthModule.canManageSpecialRules === "function" && !window.AuthModule.canManageSpecialRules()) {
      window.AppUtils.toast("Chỉ Quản trị / Lãnh đạo Khoa (ADMIN, TK, PK, TBM) mới được lưu quy tắc đặc biệt!", "error", 5000);
      return;
    }
    if (!confirm(`Xác nhận lưu toàn bộ ${this.specialRules.length} quy tắc hệ số đặc biệt xuống sheet MASTER!DM_HE_SO_DAC_BIET?`)) return;

    const btn = document.getElementById("btnSaveSpecialRules");
    this._isSavingSpecialRules = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "⏳ Đang lưu quy tắc...";
    }

    try {
      const auditMeta = (window.AuthModule && typeof window.AuthModule.getAuditUserMeta === "function")
        ? window.AuthModule.getAuditUserMeta()
        : {};
      const cleanRules = this.specialRules.map(r => {
        const norm = window.AppUtils.normalizeSpecialRule(r);
        return norm;
      });

      const res = await window.GasApi.call("saveSpecialCourseRules", {
        rules: cleanRules,
        ...auditMeta
      });

      if (!res || !res.success) {
        window.AppUtils.toast((res && res.message) || "Lưu quy tắc đặc biệt thất bại!", "error", 6000);
        return;
      }

      this.specialRules = (Array.isArray(res.rules) ? res.rules : cleanRules).map(r => ({
        ...window.AppUtils.normalizeSpecialRule(r),
        _dirty: false
      }));
      this.specialRulesDirty = false;
      this.syncSpecialRulesToApp(this.specialRules);
      this.populateSpecialRuleKhoaFilter();
      this.filterSpecialRules();
      window.AppUtils.toast(res.message || `Đã lưu thành công ${this.specialRules.length} quy tắc đặc biệt!`, "success", 5000);
    } finally {
      this._isSavingSpecialRules = false;
      if (btn) btn.disabled = false;
      this.updateSpecialRulesSaveButton();
    }
  }
};
