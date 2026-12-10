// ============================================================================
// MODULE QUẢN LÝ PHÂN CÔNG LỚP HỌC PHẦN & DANH MỤC HỌC PHẦN (DMHP)
// ============================================================================
window.CoursesModule = {
  allClasses: [],
  dmhpMasterData: [],
  dmhpAvailableClassTypes: ["LEC", "LAB", "DIS", "WOR", "PRJ", "INT", "STD"],
  expandedCards: new Set(),

  async loadClasses() {
    const tbody = document.getElementById("classesTableBody");
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">⏳ Đang tải danh sách lớp học phần...</td></tr>';

    const res = await window.GasApi.call("getAccessibleClasses", {});
    // Backend trả về res.classes với các trường tkbRowIndex, tenMon
    this.allClasses = (res && res.success) ? (res.classes || res.data || []) : [];
    this.filterClasses();
  },

  filterClasses() {
    const q = (document.getElementById("classSearchInput").value || "").toLowerCase().trim();
    const list = this.allClasses.filter(c =>
      `${c.maChu} ${c.maSo} ${c.khoiLop} ${c.tenMon || ""} ${c.maGV} ${c.tenGV}`.toLowerCase().includes(q)
    );

    const tbody = document.getElementById("classesTableBody");
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:#888;">Không có lớp học phần nào.</td></tr>';
      return;
    }

    tbody.innerHTML = list.slice(0, 250).map(c => {
      const rIdx = c.tkbRowIndex || c.rowIndex;
      return `
        <tr>
          <td>${c.hocKy}</td>
          <td><strong>${c.maChu} ${c.maSo}</strong></td>
          <td>${c.khoiLop}</td>
          <td>${c.loaiLop}</td>
          <td>${c.tenMon || c.tenHp || ""}</td>
          <td><input type="text" id="cls_gv_${rIdx}" value="${c.maGV}" style="width:95px; padding:4px 6px; border:1px solid #ccc; border-radius:4px;"></td>
          <td>${c.tenGV}</td>
          <td>
            <button type="button" class="btn-info" style="padding:4px 10px; font-size:12px;"
                    onclick="window.CoursesModule.saveClassAssignment(${rIdx})">💾 Lưu</button>
          </td>
        </tr>
      `;
    }).join("");
  },

  async saveClassAssignment(tkbRowIndex) {
    const newMaGV = document.getElementById(`cls_gv_${tkbRowIndex}`).value.trim();
    const teacherObj = (window.TeachersModule && window.TeachersModule.allTeachers || [])
      .find(t => t.maGV.toUpperCase() === newMaGV.toUpperCase());
    const newTenGV = teacherObj ? teacherObj.hoTen : "";

    // Khớp chính xác payload Backend: { tkbRowIndex, newMaGV, newTenGV }
    const res = await window.GasApi.call("updateClassAssignment", {
      tkbRowIndex: tkbRowIndex,
      newMaGV: newMaGV,
      newTenGV: newTenGV
    });

    if (res && res.success) {
      alert("✅ " + (res.message || "Đã cập nhật phân công giảng viên!"));
      this.loadClasses();
    } else {
      alert("❌ " + (res ? res.message : "Cập nhật thất bại!"));
    }
  },

  async loadDmhp() {
    const container = document.getElementById("dmhpContainer");
    const badge = document.getElementById("dmhpCountBadge");
    if (badge) badge.innerText = "Đang tải...";
    if (container) container.innerHTML = '<div style="text-align:center; padding:30px;">⏳ Đang nạp Danh mục Học phần...</div>';

    // Khớp action getDmHocPhan của Backend
    const res = await window.GasApi.call("getDmHocPhan", {});
    if (!res || !res.success) {
      if (badge) badge.innerText = "⚠️ Lỗi tải";
      if (container) container.innerHTML = `<div style="color:#d93025; padding:20px;">❌ ${res ? res.message : "Lỗi kết nối!"}</div>`;
      return;
    }

    // Chuyển đổi cấu trúc ma trận ngang (coefficients: {LEC, LAB...}) của Backend sang pairs UI
    this.dmhpMasterData = (res.courses || []).map((c, idx) => {
      const pairs = [];
      const coefObj = c.coefficients || {};
      this.dmhpAvailableClassTypes.forEach(ct => {
        if (coefObj[ct] !== undefined && coefObj[ct] !== "" && Number(coefObj[ct]) > 0) {
          pairs.push({ classType: ct, coefficient: Number(coefObj[ct]) });
        }
      });

      return {
        ...c,
        _uid: idx,
        _dirty: false,
        maHP: c.maGhep || `${c.maChu}${c.maSo}`,
        pairs: pairs
      };
    });

    this.expandedCards.clear();
    this.renderDmhpList(this.dmhpMasterData);
  },

  filterDmhp() {
    const q = (document.getElementById("dmhpSearchInput").value || "").toLowerCase().trim();
    const filtered = this.dmhpMasterData.filter(c =>
      c.maHP.toLowerCase().includes(q) || (c.tenHP || "").toLowerCase().includes(q)
    );
    this.renderDmhpList(filtered);
  },

  toggleDmhpCard(uid) {
    const cardEl = document.getElementById(`dmhp-card-${uid}`);
    if (!cardEl) return;
    if (this.expandedCards.has(uid)) {
      this.expandedCards.delete(uid);
      cardEl.classList.remove("active");
    } else {
      this.expandedCards.add(uid);
      cardEl.classList.add("active");
    }
  },

  renderDmhpList(courses) {
    const container = document.getElementById("dmhpContainer");
    const badge = document.getElementById("dmhpCountBadge");
    if (badge) badge.innerText = `Tổng số: ${courses.length} học phần`;

    if (courses.length === 0) {
      container.innerHTML = '<div style="text-align:center; padding:30px; color:#888;">Không tìm thấy học phần nào!</div>';
      return;
    }

    container.innerHTML = courses.map(item => {
      const uid = item._uid;
      const isExpanded = this.expandedCards.has(uid);
      const summary = item.pairs.length > 0
        ? item.pairs.map(p => `${p.classType}: ${p.coefficient}`).join(" | ")
        : "Chưa có hệ số";

      const bmLabel = `<span style="font-size:12px; color:#5f6368;">🏫 ${item.boMonQL || item.boMon || "—"}</span>`;

      return `
        <div class="dmhp-card ${isExpanded ? 'active' : ''}" id="dmhp-card-${uid}">
          <div class="dmhp-card-header" onclick="window.CoursesModule.toggleDmhpCard(${uid})">
            <div class="dmhp-card-title">
              <span>[${item.maHP}] ${item.tenHP || ""}</span>
              <span class="dmhp-badge-summary" id="dmhp-summary-${uid}">${summary}</span>
            </div>
            <div style="display:flex; align-items:center; gap:10px;">
              ${bmLabel}
              <span>▼</span>
            </div>
          </div>
          <div class="dmhp-card-body">
            <div id="dmhp-pairs-${uid}">${this.renderPairsHtml(uid, item.pairs)}</div>
            <button type="button" id="dmhp-addbtn-${uid}" class="btn-info" style="margin-top:8px; font-size:12px;"
                    ${item.pairs.length >= 7 ? "disabled" : ""}
                    onclick="window.CoursesModule.addPair(${uid})">➕ Thêm Loại lớp / Hệ số</button>
          </div>
        </div>
      `;
    }).join("");
  },

  renderPairsHtml(uid, pairs) {
    if (!pairs || pairs.length === 0) return '<div style="color:#888; font-style:italic;">Chưa thiết lập hệ số.</div>';

    return pairs.map((p, idx) => {
      const opts = this.dmhpAvailableClassTypes.map(ct =>
        `<option value="${ct}" ${ct.toUpperCase() === (p.classType || "").toUpperCase() ? "selected" : ""}>${ct}</option>`
      ).join("");

      return `
        <div class="dmhp-pair-row">
          <div class="dmhp-pair-header">
            <span>Loại lớp ${idx + 1}:</span>
            <button type="button" class="btn-logout" style="padding:3px 8px; font-size:12px;" onclick="window.CoursesModule.deletePair(${uid}, ${idx})">🗑️ Xóa</button>
          </div>
          <div class="dmhp-pair-body">
            <select onchange="window.CoursesModule.updatePair(${uid}, ${idx}, 'classType', this.value)" style="padding:6px; border-radius:6px; border:1px solid #ccc;">
              ${opts}
            </select>
            <label>Hệ số:</label>
            <input type="text" inputmode="decimal" value="${p.coefficient ?? ''}" oninput="window.CoursesModule.updatePair(${uid}, ${idx}, 'coefficient', this.value)" style="width:90px; padding:6px; border-radius:6px; border:1px solid #ccc;">
          </div>
        </div>
      `;
    }).join("");
  },

  refreshSingleCard(uid) {
    const item = this.dmhpMasterData[uid];
    if (!item) return;
    item._dirty = true;

    const pairsBox = document.getElementById(`dmhp-pairs-${uid}`);
    if (pairsBox) pairsBox.innerHTML = this.renderPairsHtml(uid, item.pairs);

    const addBtn = document.getElementById(`dmhp-addbtn-${uid}`);
    if (addBtn) addBtn.disabled = (item.pairs.length >= 7);

    const badge = document.getElementById(`dmhp-summary-${uid}`);
    if (badge) {
      badge.innerText = item.pairs.length > 0
        ? item.pairs.map(p => `${p.classType}: ${p.coefficient}`).join(" | ")
        : "Chưa có hệ số";
    }
  },

  addPair(uid) {
    const item = this.dmhpMasterData[uid];
    if (!item || item.pairs.length >= 7) return;
    const used = item.pairs.map(p => p.classType.toUpperCase());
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
      if (item.pairs.some((p, i) => i !== idx && p.classType.toUpperCase() === val.toUpperCase())) {
        alert(`⚠️ Loại lớp "${val}" bị trùng trong cùng 1 học phần!`);
        this.refreshSingleCard(uid);
        return;
      }
      item.pairs[idx].classType = val;
    } else {
      const cleanVal = String(val).replace(",", ".");
      item.pairs[idx].coefficient = cleanVal !== "" && !isNaN(cleanVal) ? parseFloat(cleanVal) : "";
    }

    const badge = document.getElementById(`dmhp-summary-${uid}`);
    if (badge) {
      badge.innerText = item.pairs.length > 0
        ? item.pairs.map(p => `${p.classType}: ${p.coefficient}`).join(" | ")
        : "Chưa có hệ số";
    }
  },

  async saveDmhp() {
    const modifiedItems = this.dmhpMasterData.filter(c => c._dirty);
    if (modifiedItems.length === 0) {
      return alert("Chưa có học phần nào được thay đổi.");
    }
    if (!confirm(`Xác nhận lưu thay đổi hệ số cho ${modifiedItems.length} học phần?`)) return;

    let successCount = 0;
    for (const item of modifiedItems) {
      const coefficients = {};
      item.pairs.forEach(p => {
        if (p.classType && p.coefficient !== "") {
          coefficients[p.classType.toUpperCase()] = Number(p.coefficient);
        }
      });

      // Khớp action updateDmHocPhan của Backend
      const res = await window.GasApi.call("updateDmHocPhan", {
        rowIndex: item.rowIndex,
        maChu: item.maChu,
        maSo: item.maSo,
        tenHP: item.tenHP,
        boMonQL: item.boMonQL,
        khoaQL: item.khoaQL,
        boMon: item.boMon,
        coefficients: coefficients,
        gioDayMax: item.gioDayMax,
        gioThMax: item.gioThMax,
        soTC: item.soTC
      });

      if (res && res.success) {
        successCount++;
      } else {
        alert(`❌ Lỗi khi lưu ${item.maHP}: ${res ? res.message : "Thất bại"}`);
        break;
      }
    }

    if (successCount > 0) {
      alert(`✅ Đã lưu thành công ${successCount}/${modifiedItems.length} học phần!`);
      this.loadDmhp();
    }
  }
};