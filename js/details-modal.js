// ============================================================================
// js/details-modal.js - MODAL CHI TIẾT BẢNG KÊ GIẢNG VIÊN & ĐỒNG BỘ (DetailsModule)
// ============================================================================

window.DetailsModule = {
  currentMaGV: null,
  currentHoTen: "",
  isLocked: false,
  classes: [],
  sourceType: "",
  sourceFileName: "",
  fileUrl: "",

  init() {
    const btnClose = document.getElementById("btnCloseTeacherModal");
    if (btnClose) {
      btnClose.addEventListener("click", () => this.closeModal());
    }

    const btnSave = document.getElementById("btnSaveTeacherDetails");
    if (btnSave) {
      btnSave.addEventListener("click", () => this.save());
    }

    const btnAddTkb = document.getElementById("btnAddFromTkb");
    if (btnAddTkb) {
      btnAddTkb.addEventListener("click", () => this.openTkbPicker());
    }

    const btnExport = document.getElementById("btnExportTeacherExcel");
    if (btnExport) {
      btnExport.addEventListener("click", () => {
        const exporter = window.ExportModule || window.ExportExcel;
        if (exporter && typeof exporter.openPreview === "function") {
          exporter.openPreview(this.currentMaGV, this.currentHoTen, this.classes);
        } else {
          alert("Chưa nạp module xuất Excel!");
        }
      });
    }

    const modal = document.getElementById("teacherModal");
    if (modal) {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) this.closeModal();
      });
    }
  },

  // Hàm chính được gọi từ TeachersModule: window.DetailsModule.openDetailsModal(maGV, hoTen)
  async openDetailsModal(maGV, hoTen) {
    this.currentMaGV = maGV;
    this.currentHoTen = hoTen || maGV;

    const modal = document.getElementById("teacherModal");
    const titleEl = document.getElementById("modalTeacherTitle");
    const subEl = document.getElementById("modalTeacherSub");
    const bodyEl = document.getElementById("modalClassesBody");

    if (!modal) {
      console.error("❌ Không tìm thấy phần tử #teacherModal trong DOM!");
      return;
    }

    modal.classList.remove("hidden");
    modal.style.display = "flex";
    if (titleEl) titleEl.textContent = `Bảng kê: [${maGV}] ${this.currentHoTen}`;
    if (subEl) subEl.textContent = "Đang tải dữ liệu từ File thống kê (Cột T) / TKB Master...";
    if (bodyEl) bodyEl.innerHTML = `<div class="empty-state" style="padding:20px; text-align:center;">⏳ Đang tải dữ liệu bảng kê...</div>`;

    try {
      const res = await window.GasApi.call("getTeacherDetails", { maGV });
      this.isLocked = Boolean(res.isLocked);
      this.classes = Array.isArray(res.classes) ? res.classes : [];
      this.sourceType = res.sourceType || "UNKNOWN";
      this.sourceFileName = res.sourceFileName || "";
      this.fileUrl = res.fileUrl || "";

      // === LOG CHI TIẾT RA CONSOLE (F12) ĐỂ THEO DÕI LUỒNG DỮ LIỆU ===
      console.group(`📊 [RENDER BẢNG KÊ] GV: ${maGV} (${this.currentHoTen})`);
      console.log("Nguồn dữ liệu:", this.sourceType, "| File:", this.sourceFileName, "| Sheet:", res.sheetUsedName || "");
      console.log("Link File thống kê (Cột T):", this.fileUrl || "(Trống - dùng TKB Master)");
      console.log("Trạng thái khóa:", this.isLocked ? "ĐANG KHÓA" : "MỞ", "| Tổng lớp:", this.classes.length, "| Tổng quy chuẩn:", res.totalQuyChuan);
      if (Array.isArray(res.debugLogs)) {
        res.debugLogs.forEach(line => console.log("  →", line));
      }
      if (this.classes.length > 0) {
        console.table(this.classes.slice(0, 20));
      }
      console.groupEnd();

      const sourceBadge = this.sourceType === "FILE_THONG_KE_COT_T"
        ? `Nguồn: File thống kê (${this.sourceFileName})`
        : `Nguồn: TKB Master (Chưa có file ở Cột T)`;

      const lockNotice = this.isLocked
        ? "🔒 BẢNG KÊ ĐANG KHÓA (Chỉ xem)"
        : "Chỉnh sửa trực tiếp và bấm CẬP NHẬT để lưu.";

      if (subEl) {
        subEl.textContent = `${lockNotice} • ${sourceBadge} • Tổng quy chuẩn: ${Number(res.totalQuyChuan || 0).toFixed(2)}`;
      }

      const btnSave = document.getElementById("btnSaveTeacherDetails");
      const btnAdd  = document.getElementById("btnAddFromTkb");
      if (btnSave) {
        btnSave.disabled = this.isLocked;
        btnSave.style.opacity = this.isLocked ? "0.5" : "1";
      }
      if (btnAdd) {
        btnAdd.disabled = this.isLocked;
        btnAdd.style.opacity = this.isLocked ? "0.5" : "1";
      }

      this.renderClasses();
    } catch (err) {
      console.error("❌ [LỖI RENDER BẢNG KÊ]:", err);
      if (bodyEl) {
        bodyEl.innerHTML = `<div class="empty-state" style="color:#d93025; padding:20px;">❌ Lỗi tải bảng kê: ${this.escapeHtml(err.message)}</div>`;
      }
    }
  },

  open(maGV, hoTen) {
    return this.openDetailsModal(maGV, hoTen);
  },

  closeModal() {
    const modal = document.getElementById("teacherModal");
    if (modal) {
      modal.classList.add("hidden");
      modal.style.display = "none";
    }
  },

  close() {
    return this.closeModal();
  },

  calcRowQuyChuan(c) {
    const soGio = parseFloat(c.soGio) || 0;
    const hsLop = parseFloat(c.heSoLop) || 1;
    const hsMon = parseFloat(c.heSoMon) || 1;
    return Number((soGio * hsLop * hsMon).toFixed(2));
  },

  updateHeaderSummary() {
    const total = this.classes.reduce((sum, c) => sum + this.calcRowQuyChuan(c), 0);
    const countLabel = document.getElementById("modalClassCountLabel");
    if (countLabel) {
      countLabel.textContent = `Danh sách lớp (${this.classes.length} dòng) — Tổng quy chuẩn: ${total.toFixed(2)} giờ`;
    }

    const subEl = document.getElementById("modalTeacherSub");
    if (subEl) {
      const sourceBadge = this.sourceType === "FILE_THONG_KE_COT_T"
        ? `Nguồn: File thống kê (${this.sourceFileName})`
        : `Nguồn: TKB Master`;
      const lockNotice = this.isLocked
        ? "🔒 BẢNG KÊ ĐANG KHÓA (Chỉ xem)"
        : "Chỉnh sửa trực tiếp và bấm CẬP NHẬT để lưu.";
      subEl.textContent = `${lockNotice} • ${sourceBadge} • Tổng quy chuẩn: ${total.toFixed(2)}`;
    }
  },

  renderClasses() {
    const bodyEl = document.getElementById("modalClassesBody");
    if (!bodyEl) return;
    this.updateHeaderSummary();

    if (!this.classes || this.classes.length === 0) {
      bodyEl.innerHTML = `
        <div class="empty-state" style="padding:20px; text-align:center; color:#64748b;">
          Chưa có lớp học phần nào trong bảng kê của giảng viên này.
          ${this.isLocked ? "" : "<br/>Bấm <b>+ Thêm lớp từ TKB</b> để nạp lớp giảng dạy."}
        </div>`;
      return;
    }

    const disabledAttr = this.isLocked ? "disabled" : "";

    bodyEl.innerHTML = this.classes.map((c, idx) => {
      const hsLop = c.heSoLop !== undefined ? c.heSoLop : (c.heSo || 1);
      const hsMon = c.heSoMon !== undefined ? c.heSoMon : 1;
      const quyChuan = this.calcRowQuyChuan({ ...c, heSoLop: hsLop, heSoMon: hsMon });

      return `
        <div class="class-item-card" data-idx="${idx}" style="border:1px solid #e2e8f0; border-radius:10px; padding:12px; margin-bottom:10px; background:#fff;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; border-bottom:1px dashed #e2e8f0; padding-bottom:6px;">
            <span style="font-weight:700; color:#1d4ed8; font-size:13px;">
              #${idx + 1} • ${this.escapeHtml(c.maChu || "")}${this.escapeHtml(c.maSo || "")} — ${this.escapeHtml(c.tenMon || "(Chưa có tên môn)")}
            </span>
            <span style="font-weight:700; color:#0f766e; background:#f0fdfa; padding:2px 8px; border-radius:6px; font-size:12px;">
              Quy chuẩn: <span class="row-qc-val">${quyChuan.toFixed(2)}</span> giờ
            </span>
          </div>

          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(115px, 1fr)); gap:8px; align-items:end;">
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">Mã chữ</label>
              <input type="text" class="form-input cls-field" data-field="maChu" value="${this.escapeHtml(c.maChu || "")}" ${disabledAttr} />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">Mã số</label>
              <input type="text" class="form-input cls-field" data-field="maSo" value="${this.escapeHtml(c.maSo || "")}" ${disabledAttr} />
            </div>
            <div style="grid-column: span 2;">
              <label style="font-size:11px; color:#64748b; display:block;">Tên học phần</label>
              <input type="text" class="form-input cls-field" data-field="tenMon" value="${this.escapeHtml(c.tenMon || "")}" ${disabledAttr} />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">Khối lớp</label>
              <input type="text" class="form-input cls-field" data-field="khoiLop" value="${this.escapeHtml(c.khoiLop || "")}" ${disabledAttr} />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">Loại hình</label>
              <input type="text" class="form-input cls-field" data-field="loaiLop" value="${this.escapeHtml(c.loaiLop || "")}" ${disabledAttr} />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">Học kỳ</label>
              <input type="text" class="form-input cls-field" data-field="hocKy" value="${this.escapeHtml(c.hocKy || "")}" ${disabledAttr} />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">Số SV</label>
              <input type="number" class="form-input cls-field" data-field="soSV" value="${Number(c.soSV || 0)}" ${disabledAttr} />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">HS Lớp</label>
              <input type="number" step="0.05" class="form-input cls-field" data-field="heSoLop" value="${Number(hsLop)}" ${disabledAttr} />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">HS Môn</label>
              <input type="number" step="0.05" class="form-input cls-field" data-field="heSoMon" value="${Number(hsMon)}" ${disabledAttr} />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block;">Giờ giảng</label>
              <input type="number" step="0.5" class="form-input cls-field" data-field="soGio" value="${Number(c.soGio || 0)}" ${disabledAttr} />
            </div>
            <div>
              ${this.isLocked ? "" : `
                <button type="button" class="btn btn-danger btn-remove-cls" data-idx="${idx}" style="width:100%; padding:7px 10px; background:#fee2e2; color:#dc2626; border:1px solid #fecaca; border-radius:6px; cursor:pointer; font-weight:600;">
                  🗑️ Xóa
                </button>
              `}
            </div>
          </div>
        </div>
      `;
    }).join("");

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
      });
    });

    bodyEl.querySelectorAll(".btn-remove-cls").forEach(btn => {
      btn.addEventListener("click", (e) => {
        const idx = Number(e.currentTarget.dataset.idx);
        this.classes.splice(idx, 1);
        this.renderClasses();
      });
    });
  },

  async openTkbPicker() {
    if (this.isLocked) return;
    const picker = window.TkbPickerModule || window.TkbPicker;
    if (picker && typeof picker.open === "function") {
      picker.open((selectedClasses) => {
        if (Array.isArray(selectedClasses) && selectedClasses.length > 0) {
          selectedClasses.forEach(item => {
            const hs = parseFloat(item.heSo) || 1;
            this.classes.push({
              maChu: item.maChu || "",
              maSo: item.maSo || "",
              tenMon: item.tenMon || "",
              khoiLop: item.khoiLop || "",
              loaiLop: item.loaiLop || "",
              hocKy: item.hocKy || "",
              soSV: Number(item.soSV || 0),
              heSoLop: hs,
              heSoMon: 1,
              heSo: hs,
              soGio: Number(item.soGio || 0),
              quyChuan: Number(((Number(item.soGio || 0)) * hs).toFixed(2))
            });
          });
          console.log(`➕ [THÊM LỚP TỪ TKB] Đã thêm ${selectedClasses.length} lớp vào bảng kê của ${this.currentMaGV}`);
          this.renderClasses();
        }
      });
    } else {
      this.classes.push({
        maChu: "", maSo: "", tenMon: "", khoiLop: "", loaiLop: "LEC",
        hocKy: "1", soSV: 0, heSoLop: 1, heSoMon: 1, heSo: 1, soGio: 0, quyChuan: 0
      });
      this.renderClasses();
    }
  },

  async save() {
    if (this.isLocked) {
      alert("Bảng kê đang bị KHÓA, không thể lưu!");
      return;
    }

    const btnSave = document.getElementById("btnSaveTeacherDetails");
    const oldText = btnSave ? btnSave.innerHTML : "💾 CẬP NHẬT";
    if (btnSave) {
      btnSave.disabled = true;
      btnSave.innerHTML = "⏳ Đang lưu...";
    }

    try {
      const payloadClasses = this.classes.map(c => {
        const hsLop = parseFloat(c.heSoLop) || 1;
        const hsMon = parseFloat(c.heSoMon) || 1;
        const soGio = parseFloat(c.soGio) || 0;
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
        classes: payloadClasses
      });

      console.group(`💾 [LƯU BẢNG KÊ] GV: ${this.currentMaGV}`);
      console.log("Kết quả:", res.message, "| Tổng quy chuẩn mới:", res.totalQuyChuan);
      if (Array.isArray(res.debugLogs)) {
        res.debugLogs.forEach(line => console.log("  →", line));
      }
      console.groupEnd();

      alert("✅ " + (res.message || "Đã lưu bảng kê thành công!"));

      if (window.TeachersModule && typeof window.TeachersModule.reloadTeachersList === "function") {
        window.TeachersModule.reloadTeachersList();
      }
    } catch (err) {
      console.error("❌ [LỖI LƯU BẢNG KÊ]:", err);
      alert("❌ Lỗi khi lưu: " + err.message);
    } finally {
      if (btnSave) {
        btnSave.disabled = false;
        btnSave.innerHTML = oldText;
      }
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

// Alias dự phòng
window.DetailsModal = window.DetailsModule;
