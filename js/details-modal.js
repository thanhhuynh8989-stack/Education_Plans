// ============================================================================
// js/details-modal.js - MODAL CHI TIẾT BẢNG KÊ GIẢNG VIÊN (Tương thích đa cấu trúc GAS)
// ============================================================================

window.DetailsModule = {
  currentMaGV: null,
  currentHoTen: "",
  isLocked: false,
  classes: [],
  zonesData: { v1: [], v2: [], v3: [], v4: [], v58: [] },
  currentZone: "v1",
  sourceType: "",
  sourceFileName: "",
  fileUrl: "",
  catalogList: [],

  init() {},

  async openDetailsModal(maGV, hoTen) {
    this.currentMaGV = maGV;
    this.currentHoTen = hoTen || maGV;
    this.currentZone = "v1";

    const modal = document.getElementById("detailsModal");
    const titleEl = document.getElementById("modalTeacherTitle");
    const subEl = document.getElementById("modalTeacherSub");
    const bodyEl = document.getElementById("modalZonesBody");

    if (!modal) return;

    document.querySelectorAll(".zone-tab").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-zone") === "v1");
    });

    const btnSave = document.getElementById("btnSaveDetails");
    if (btnSave) {
      btnSave.disabled = true;
      btnSave.className = "btn-save-disabled";
      btnSave.innerHTML = "💾 CẬP NHẬT";
    }

    modal.style.display = "flex";
    if (titleEl) titleEl.textContent = `Chi tiết Bảng kê: [${maGV}] ${this.currentHoTen}`;
    if (subEl) subEl.textContent = "⏳ Đang tải dữ liệu từ File thống kê (Cột T) / TKB Master...";
    if (bodyEl) bodyEl.innerHTML = `<div style="padding:30px; text-align:center; color:#64748b;">⏳ Đang tải dữ liệu bảng kê...</div>`;

    try {
      const rawRes = await window.GasApi.call("getTeacherDetails", { maGV });
      const res = (rawRes && rawRes.data && typeof rawRes.data === "object" && !Array.isArray(rawRes.data))
        ? { ...rawRes, ...rawRes.data }
        : (rawRes || {});

      // In nguyên gói JSON thực tế từ GAS để kiểm tra tận gốc
      console.group(`📊 [RENDER BẢNG KÊ] GV: ${maGV} (${this.currentHoTen})`);
      console.log("Raw JSON từ GAS:", rawRes);

      this.isLocked = Boolean(res.isLocked);

      // Hỗ trợ bóc tách danh sách lớp từ mọi cấu trúc (res.classes hoặc res.zones.v1)
      const zones = res.zones || {};
      this.zonesData = {
        v1: Array.isArray(res.classes) ? res.classes : (Array.isArray(zones.v1) ? zones.v1 : []),
        v2: Array.isArray(zones.v2) ? zones.v2 : [],
        v3: Array.isArray(zones.v3) ? zones.v3 : [],
        v4: Array.isArray(zones.v4) ? zones.v4 : [],
        v58: Array.isArray(zones.v58) ? zones.v58 : []
      };
      this.classes = this.zonesData.v1;

      // Lấy fileUrl từ response hoặc đối chiếu từ TeachersModule.allTeachers (Cột T)
      const teacherInGrid = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
        ? window.TeachersModule.allTeachers.find(t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase())
        : null;

      this.fileUrl = res.fileUrl || (teacherInGrid && teacherInGrid.fileUrl) || "";
      this.sourceType = res.sourceType || (this.fileUrl ? "FILE_THONG_KE_COT_T" : "TKB_MASTER");
      this.sourceFileName = res.sourceFileName || (this.fileUrl ? "File thống kê cá nhân (Cột T)" : "TKB Master");

      console.log("Nguồn dữ liệu:", this.sourceType, "| File:", this.sourceFileName, "| Sheet:", res.sheetUsedName || "(Mặc định)");
      console.log("Link File thống kê (Cột T):", this.fileUrl || "(Trống)");
      console.log("Tổng lớp Vùng 1:", this.classes.length, "| Tổng quy chuẩn:", res.totalQuyChuan);
      if (Array.isArray(res.debugLogs)) {
        res.debugLogs.forEach(line => console.log("  →", line));
      }
      if (this.classes.length > 0) {
        console.table(this.classes.slice(0, 20));
      }
      console.groupEnd();

      this.updateHeaderSummary();
      this.renderCurrentZone();
    } catch (err) {
      console.error("❌ [LỖI RENDER BẢNG KÊ]:", err);
      if (bodyEl) {
        bodyEl.innerHTML = `<div style="color:#d93025; padding:24px; text-align:center;">❌ Lỗi tải bảng kê: ${this.escapeHtml(err.message)}</div>`;
      }
    }
  },

  closeModal() {
    const modal = document.getElementById("detailsModal");
    if (modal) modal.style.display = "none";
  },

  switchZone(zoneKey) {
    this.currentZone = zoneKey;
    document.querySelectorAll(".zone-tab").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-zone") === zoneKey);
    });
    this.renderCurrentZone();
  },

  enableSaveBtn() {
    if (this.isLocked) return;
    const btnSave = document.getElementById("btnSaveDetails");
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.className = "btn-primary";
    }
  },

  calcRowQuyChuan(c) {
    const soGio = parseFloat(c.soGio || c.gioGiang) || 0;
    const hsLop = parseFloat(c.heSoLop || c.heSo) || 1;
    const hsMon = parseFloat(c.heSoMon) || 1;
    return Number((soGio * hsLop * hsMon).toFixed(2));
  },

  updateHeaderSummary() {
    const total = this.classes.reduce((sum, c) => sum + this.calcRowQuyChuan(c), 0);
    const subEl = document.getElementById("modalTeacherSub");
    if (!subEl) return;

    const sourceBadge = this.sourceType === "FILE_THONG_KE_COT_T"
      ? `Nguồn: File thống kê (${this.sourceFileName})`
      : `Nguồn: TKB Master (Chưa có file ở Cột T)`;

    const lockNotice = this.isLocked
      ? "🔒 BẢNG KÊ ĐANG KHÓA (Chỉ xem)"
      : "Chỉnh sửa trực tiếp và bấm CẬP NHẬT để lưu.";

    subEl.textContent = `${lockNotice} • ${sourceBadge} • Tổng quy chuẩn: ${total.toFixed(2)} giờ`;
  },

  renderCurrentZone() {
    const bodyEl = document.getElementById("modalZonesBody");
    if (!bodyEl) return;

    if (this.currentZone !== "v1") {
      const zoneNames = {
        v2: "Vùng 2: Hướng dẫn / Đồ án",
        v3: "Vùng 3: Chấm bài",
        v4: "Vùng 4: Đề thi",
        v58: "Vùng 8: NCKH & Hoạt động khác"
      };
      const extraItems = this.zonesData[this.currentZone] || [];
      bodyEl.innerHTML = `
        <div style="padding:24px; text-align:center; color:#64748b; background:#f8fafc; border-radius:10px; border:1px dashed #cbd5e1;">
          <b>${zoneNames[this.currentZone] || "Vùng dữ liệu"}</b> (${extraItems.length} mục)<br/>
          <span style="font-size:13px;">Dữ liệu khối lượng giảng dạy chính (Mẫu KL 01b) hiển thị tại <b>Vùng 1: Giảng dạy chính</b>.</span>
        </div>`;
      return;
    }

    this.updateHeaderSummary();

    const addBtnHtml = this.isLocked
      ? ""
      : `<button type="button" class="btn-primary" style="padding:7px 14px; font-size:13px;" onclick="window.DetailsModule.openAddPopup()">
           ➕ Thêm lớp từ TKB
         </button>`;

    const headerBar = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #e2e8f0;">
        <div style="font-weight:700; font-size:15px; color:#1e293b;">
          Danh sách lớp học phần (${this.classes.length} dòng)
        </div>
        ${addBtnHtml}
      </div>
    `;

    if (!this.classes || this.classes.length === 0) {
      bodyEl.innerHTML = headerBar + `
        <div style="padding:30px; text-align:center; color:#64748b; background:#f8fafc; border-radius:10px;">
          Chưa có lớp học phần nào trong bảng kê của giảng viên này.
          ${this.isLocked ? "" : "<br/>Bấm <b>➕ Thêm lớp từ TKB</b> ở góc phải để nạp lớp giảng dạy."}
        </div>`;
      return;
    }

    const disabledAttr = this.isLocked ? "disabled" : "";

    const cardsHtml = this.classes.map((c, idx) => {
      const hsLop = c.heSoLop !== undefined ? c.heSoLop : (c.heSo || 1);
      const hsMon = c.heSoMon !== undefined ? c.heSoMon : 1;
      const soGio = c.soGio !== undefined ? c.soGio : (c.gioGiang || 0);
      const quyChuan = this.calcRowQuyChuan({ ...c, soGio, heSoLop: hsLop, heSoMon: hsMon });

      return `
        <div class="class-item-card" data-idx="${idx}" style="border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; margin-bottom:12px; background:#ffffff; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:1px dashed #e2e8f0; padding-bottom:6px;">
            <span style="font-weight:700; color:#1a73e8; font-size:13.5px;">
              #${idx + 1} • ${this.escapeHtml(c.maChu || "")}${this.escapeHtml(c.maSo || "")} — ${this.escapeHtml(c.tenMon || c.tenHocPhan || "(Chưa có tên môn)")}
            </span>
            <span style="font-weight:700; color:#0f766e; background:#f0fdfa; border:1px solid #99f6e4; padding:3px 10px; border-radius:6px; font-size:12.5px;">
              Quy chuẩn: <span class="row-qc-val">${quyChuan.toFixed(2)}</span> giờ
            </span>
          </div>

          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap:8px; align-items:end;">
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Mã chữ</label>
              <input type="text" class="cls-field" data-field="maChu" value="${this.escapeHtml(c.maChu || "")}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Mã số</label>
              <input type="text" class="cls-field" data-field="maSo" value="${this.escapeHtml(c.maSo || "")}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div style="grid-column: span 2;">
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Tên học phần</label>
              <input type="text" class="cls-field" data-field="tenMon" value="${this.escapeHtml(c.tenMon || c.tenHocPhan || "")}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Khối lớp</label>
              <input type="text" class="cls-field" data-field="khoiLop" value="${this.escapeHtml(c.khoiLop || "")}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Loại hình</label>
              <input type="text" class="cls-field" data-field="loaiLop" value="${this.escapeHtml(c.loaiLop || "")}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Học kỳ</label>
              <input type="text" class="cls-field" data-field="hocKy" value="${this.escapeHtml(c.hocKy || "")}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Số SV</label>
              <input type="number" class="cls-field" data-field="soSV" value="${Number(c.soSV || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">HS Lớp</label>
              <input type="number" step="0.05" class="cls-field" data-field="heSoLop" value="${Number(hsLop)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">HS Môn</label>
              <input type="number" step="0.05" class="cls-field" data-field="heSoMon" value="${Number(hsMon)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Giờ giảng</label>
              <input type="number" step="0.5" class="cls-field" data-field="soGio" value="${Number(soGio)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              ${this.isLocked ? "" : `
                <button type="button" onclick="window.DetailsModule.removeClass(${idx})" style="width:100%; padding:6px 10px; background:#fee2e2; color:#dc2626; border:1px solid #fecaca; border-radius:6px; cursor:pointer; font-weight:600;">
                  🗑️ Xóa
                </button>
              `}
            </div>
          </div>
        </div>
      `;
    }).join("");

    bodyEl.innerHTML = headerBar + cardsHtml;

    bodyEl.querySelectorAll(".cls-field").forEach(input => {
      input.addEventListener("input", (e) => {
        const card = e.target.closest(".class-item-card");
        const idx = Number(card.dataset.idx);
        const field = e.target.dataset.field;
        const val = e.target.type === "number" ? (parseFloat(e.target.value) || 0) : e.target.value;

        this.classes[idx][field] = val;
        const qc = this.calcRowQuyChuan(this.classes[idx]);
        this.classes[idx].quyChuan = qc;
        this.classes[idx].heSo = Number(((parseFloat(this.classes[idx].heSoLop) || 1) * (parseFloat(this.classes[idx].heSoMon) || 1)).toFixed(4));

        const qcSpan = card.querySelector(".row-qc-val");
        if (qcSpan) qcSpan.textContent = qc.toFixed(2);
        this.updateHeaderSummary();
        this.enableSaveBtn();
      });
    });
  },

  removeClass(idx) {
    if (this.isLocked) return;
    this.classes.splice(idx, 1);
    this.renderCurrentZone();
    this.enableSaveBtn();
  },

  async openAddPopup() {
    if (this.isLocked) return;
    const popup = document.getElementById("addCoursePopup");
    if (!popup) return;
    popup.style.display = "flex";

    if (this.catalogList.length === 0) {
      const sel = document.getElementById("catalogSelect");
      if (sel) sel.innerHTML = `<option>⏳ Đang tải danh mục TKB...</option>`;
      try {
        const res = await window.GasApi.call("getAllTkbClasses", {});
        this.catalogList = (res && (res.classes || res.data)) ? (res.classes || res.data) : [];
      } catch (e) {
        this.catalogList = [];
      }
    }
    this.filterCatalog();
  },

  closeAddPopup() {
    const popup = document.getElementById("addCoursePopup");
    if (popup) popup.style.display = "none";
  },

  filterCatalog() {
    const q = (document.getElementById("catalogSearchInput")?.value || "").toLowerCase().trim();
    const sel = document.getElementById("catalogSelect");
    if (!sel) return;

    const matched = this.catalogList.filter(item => {
      const code = `${item.maChu || ""}${item.maSo || ""} ${item.tenMon || ""} ${item.khoiLop || ""}`.toLowerCase();
      return !q || code.includes(q);
    }).slice(0, 100);

    sel.innerHTML = matched.map(item => {
      const realIdx = this.catalogList.indexOf(item);
      return `<option value="${realIdx}">[${item.hocKy || ""}] ${item.maChu || ""}${item.maSo || ""} - ${item.tenMon || ""} (Lớp: ${item.khoiLop || ""} | ${item.loaiLop || ""} | ${item.soGio || 0}h)</option>`;
    }).join("");
  },

  onSelectCatalogItem() {
    const sel = document.getElementById("catalogSelect");
    if (!sel || sel.value === "") return;
    const item = this.catalogList[Number(sel.value)];
    if (!item) return;

    document.getElementById("addHocKy").value = item.hocKy || "";
    document.getElementById("addLoaiLop").value = item.loaiLop || "";
    document.getElementById("addMaChu").value = item.maChu || "";
    document.getElementById("addMaSo").value = item.maSo || "";
    document.getElementById("addKhoiLop").value = item.khoiLop || "";
    document.getElementById("addSoSv").value = Number(item.soSV || 0);
    document.getElementById("addSoGio").value = Number(item.soGio || 0);
    document.getElementById("addHeSo").value = Number(item.heSo || 1);
  },

  confirmAndAppendNewCard() {
    const sel = document.getElementById("catalogSelect");
    const picked = (sel && sel.value !== "") ? this.catalogList[Number(sel.value)] : null;

    const maChu = (document.getElementById("addMaChu")?.value || "").trim();
    const maSo = (document.getElementById("addMaSo")?.value || "").trim();
    const khoiLop = (document.getElementById("addKhoiLop")?.value || "").trim();
    const loaiLop = (document.getElementById("addLoaiLop")?.value || "LEC").trim();
    const hocKy = (document.getElementById("addHocKy")?.value || "1").trim();
    const soSV = Number(document.getElementById("addSoSv")?.value || 0);
    const soGio = parseFloat(document.getElementById("addSoGio")?.value || 0);
    const heSo = parseFloat(document.getElementById("addHeSo")?.value || 1);

    this.classes.push({
      maChu, maSo,
      tenMon: picked ? (picked.tenMon || `${maChu}${maSo}`) : `${maChu}${maSo}`,
      khoiLop, loaiLop, hocKy, soSV,
      heSoLop: heSo, heSoMon: 1, heSo, soGio,
      quyChuan: Number((soGio * heSo).toFixed(2))
    });

    this.closeAddPopup();
    this.renderCurrentZone();
    this.enableSaveBtn();
  },

  async saveAllChanges() {
    if (this.isLocked) {
      alert("Bảng kê đang bị KHÓA, không thể lưu!");
      return;
    }

    const btnSave = document.getElementById("btnSaveDetails");
    if (btnSave) {
      btnSave.disabled = true;
      btnSave.innerHTML = "⏳ Đang lưu...";
    }

    try {
      const payloadClasses = this.classes.map(c => {
        const hsLop = parseFloat(c.heSoLop) || 1;
        const hsMon = parseFloat(c.heSoMon) || 1;
        const soGio = parseFloat(c.soGio || c.gioGiang) || 0;
        return {
          ...c,
          heSoLop: hsLop,
          heSoMon: hsMon,
          heSo: Number((hsLop * hsMon).toFixed(4)),
          soGio: soGio,
          quyChuan: Number((soGio * hsLop * hsMon).toFixed(2))
        };
      });

      const res = await window.GasApi.call("saveTeacherDetails", {
        maGV: this.currentMaGV,
        classes: payloadClasses,
        zones: { ...this.zonesData, v1: payloadClasses }
      });

      console.group(`💾 [LƯU BẢNG KÊ] GV: ${this.currentMaGV}`);
      console.log("Raw JSON lưu:", res);
      if (Array.isArray(res.debugLogs)) {
        res.debugLogs.forEach(line => console.log("  →", line));
      }
      console.groupEnd();

      alert("✅ " + (res.message || "Đã lưu bảng kê thành công!"));

      if (btnSave) {
        btnSave.disabled = true;
        btnSave.className = "btn-save-disabled";
      }

      if (window.TeachersModule && typeof window.TeachersModule.reloadTeachersList === "function") {
        window.TeachersModule.reloadTeachersList();
      }
    } catch (err) {
      console.error("❌ [LỖI LƯU BẢNG KÊ]:", err);
      alert("❌ Lỗi khi lưu: " + err.message);
      if (btnSave) btnSave.disabled = false;
    } finally {
      if (btnSave) btnSave.innerHTML = "💾 CẬP NHẬT";
    }
  },

  escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }
};
