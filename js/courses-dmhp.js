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
  }
};
