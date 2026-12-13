// ============================================================================
// js/details-modal.js - MODAL CHI TIẾT BẢNG KÊ (KHỚP CẤU HÌNH SHEET CONFIG)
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

  // Chuẩn hóa dữ liệu từng dòng từ backend (hỗ trợ cả khóa cũ lẫn khóa theo tên trường CONFIG)
  normalizeIncomingItem(raw, zoneKey) {
    if (!raw || typeof raw !== "object") return null;

    const maChu = String(raw.maChu ?? raw.maMon ?? "").trim();
    const maSo = String(raw.maSo ?? raw.soHieu ?? "").trim();
    const tenMon = String(raw.tenMon ?? raw.tenHocPhan ?? raw.noiDung ?? "").trim();
    const khoiLop = String(raw.khoiLop ?? "").trim();
    const loaiLop = String(raw.loaiLop ?? raw.loaiHinh ?? "").trim();
    const hocKy = String(raw.hocKy ?? "").trim();

    if (zoneKey === "v1") {
      const soSV = parseFloat(raw.soSV ?? raw.soSinhVien) || 0;
      const heSoLop = parseFloat(raw.heSoLop) || 1;
      const heSoMon = parseFloat(raw.heSoMon) || 1;
      const soGio = parseFloat(raw.soGio ?? raw.soGioGiangDay ?? raw.gioGiang) || 0;
      const quyChuan = parseFloat(raw.quyChuan) || Number((soGio * heSoLop * heSoMon).toFixed(2));
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        soSV, heSoLop, heSoMon, soGio,
        heSo: Number((heSoLop * heSoMon).toFixed(4)),
        quyChuan
      };
    }

    if (zoneKey === "v2") {
      const soTinChi = parseFloat(raw.soTinChi ?? raw.soTC) || 0;
      const donViTinh = String(raw.donViTinh ?? raw.donViTinhGioHD ?? raw.dvt ?? "SV").trim();
      const soLuongHD = parseFloat(raw.soLuongHD ?? raw.soLuong ?? raw.soSV) || 0;
      const heSo = parseFloat(raw.heSo ?? raw.heSoLop ?? raw.heSoTrungBinh) || 1;
      const soGio = parseFloat(raw.soGio ?? raw.soGioGiangDay) || 0;
      const calcBase = soLuongHD > 0 ? soLuongHD : soGio;
      const quyChuan = parseFloat(raw.quyChuan) || Number((calcBase * heSo).toFixed(2));
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        soTinChi, donViTinh, soLuongHD,
        soSV: soLuongHD,
        heSo, heSoLop: heSo, heSoMon: 1,
        soGio: soLuongHD,
        quyChuan
      };
    }

    if (zoneKey === "v3") {
      const lanThi = String(raw.lanThi ?? "1").trim();
      const donViTinh = String(raw.donViTinh ?? raw.dvt ?? "Bài").trim();
      const soBaiCham = parseFloat(raw.soBaiCham ?? raw.soLuong ?? raw.soSV) || 0;
      const heSo = parseFloat(raw.heSo ?? raw.heSoLop ?? raw.heSoMon) || 0.04;
      const quyChuan = parseFloat(raw.quyChuan) || Number((soBaiCham * heSo).toFixed(2));
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        lanThi, donViTinh, soBaiCham,
        soSV: soBaiCham,
        heSo, heSoLop: heSo, heSoMon: 1,
        soGio: soBaiCham,
        quyChuan
      };
    }

    if (zoneKey === "v4") {
      const lanThi = String(raw.lanThi ?? "1").trim();
      const donViTinh = String(raw.donViTinh ?? raw.dvt ?? "Đề").trim();
      const soDe = parseFloat(raw.soDe ?? raw.soLuong ?? raw.soSV) || 0;
      const heSo = parseFloat(raw.heSo ?? raw.heSoLop ?? raw.heSoMon) || 0.8;
      const quyChuan = parseFloat(raw.quyChuan) || Number((soDe * heSo).toFixed(2));
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        lanThi, donViTinh, soDe,
        soSV: soDe,
        heSo, heSoLop: heSo, heSoMon: 1,
        soGio: soDe,
        quyChuan
      };
    }

    // Vùng 5, 6, 7 & Vùng 8 (NCKH / Hoạt động khác)
    const hk1 = parseFloat(raw.hocKy1 ?? raw.hk1) || 0;
    const hk2 = parseFloat(raw.hocKy2 ?? raw.hk2) || 0;
    const hkHe = parseFloat(raw.hocKyHe ?? raw.hkHe) || 0;
    const isHoatDongKhac = Boolean(
      raw.isVung567 ||
      hk1 > 0 || hk2 > 0 || hkHe > 0 ||
      /coi thi|sinh hoạt|cố vấn/i.test(tenMon)
    );
    const qcDirect = parseFloat(raw.quyChuan ?? raw.soGio ?? raw.gioGiang) || 0;
    const quyChuan = isHoatDongKhac
      ? Number(((hk1 + hk2 + hkHe) || qcDirect).toFixed(2))
      : Number(qcDirect.toFixed(2));

    return {
      ...raw,
      maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
      isVung567: isHoatDongKhac,
      hocKy1: hk1,
      hocKy2: hk2,
      hocKyHe: hkHe,
      soGio: quyChuan,
      heSoLop: 1,
      heSoMon: 1,
      heSo: 1,
      quyChuan
    };
  },

  isMeaningfulRow(item) {
    if (!item || typeof item !== "object") return false;
    const hasText = Boolean(
      String(item.maChu || "").trim() ||
      String(item.maSo || "").trim() ||
      String(item.tenMon || item.tenHocPhan || item.noiDung || "").trim() ||
      String(item.khoiLop || "").trim()
    );
    const hasNum = (parseFloat(item.soSV) || 0) > 0 ||
                   (parseFloat(item.soLuongHD) || 0) > 0 ||
                   (parseFloat(item.soBaiCham) || 0) > 0 ||
                   (parseFloat(item.soDe) || 0) > 0 ||
                   (parseFloat(item.soGio || item.gioGiang) || 0) > 0 ||
                   (parseFloat(item.hocKy1) || 0) > 0 ||
                   (parseFloat(item.hocKy2) || 0) > 0 ||
                   (parseFloat(item.hocKyHe) || 0) > 0 ||
                   (parseFloat(item.quyChuan) || 0) > 0;
    return hasText || hasNum;
  },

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

      this.isLocked = Boolean(res.isLocked);

      const zones = res.zones || {};
      const rawV1 = Array.isArray(zones.v1) ? zones.v1 : (Array.isArray(res.classes) ? res.classes : []);
      const rawV2 = Array.isArray(zones.v2) ? zones.v2 : [];
      const rawV3 = Array.isArray(zones.v3) ? zones.v3 : [];
      const rawV4 = Array.isArray(zones.v4) ? zones.v4 : [];
      // Gộp cả v5, v6, v7, v8 nếu backend trả tách vùng
      const rawV58 = [
        ...(Array.isArray(zones.v5) ? zones.v5 : []),
        ...(Array.isArray(zones.v6) ? zones.v6 : []),
        ...(Array.isArray(zones.v7) ? zones.v7 : []),
        ...(Array.isArray(zones.v8) ? zones.v8 : []),
        ...(Array.isArray(zones.v58) ? zones.v58 : [])
      ];

      this.zonesData = {
        v1: rawV1.map(x => this.normalizeIncomingItem(x, "v1")).filter(x => this.isMeaningfulRow(x)),
        v2: rawV2.map(x => this.normalizeIncomingItem(x, "v2")).filter(x => this.isMeaningfulRow(x)),
        v3: rawV3.map(x => this.normalizeIncomingItem(x, "v3")).filter(x => this.isMeaningfulRow(x)),
        v4: rawV4.map(x => this.normalizeIncomingItem(x, "v4")).filter(x => this.isMeaningfulRow(x)),
        v58: rawV58.map(x => this.normalizeIncomingItem(x, "v58")).filter(x => this.isMeaningfulRow(x))
      };
      this.classes = this.zonesData.v1;

      const teacherInGrid = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
        ? window.TeachersModule.allTeachers.find(t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase())
        : null;

      this.fileUrl = res.fileUrl || (teacherInGrid && teacherInGrid.fileUrl) || "";
      this.sourceType = res.sourceType || (this.fileUrl ? "FILE_THONG_KE_COT_T" : "TKB_MASTER");
      this.sourceFileName = res.sourceFileName || (this.fileUrl ? "File thống kê cá nhân (Cột T)" : "TKB Master");

      console.group(`📊 [RENDER BẢNG KÊ] GV: ${maGV} (${this.currentHoTen})`);
      console.log("Nguồn:", this.sourceType, "| File:", this.sourceFileName, "| Sheet:", res.sheetUsedName);
      console.log("Zones:", this.zonesData);
      if (Array.isArray(res.debugLogs)) res.debugLogs.forEach(l => console.log("  →", l));
      console.groupEnd();

      this.updateZoneTabBadges();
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

  updateZoneTabBadges() {
    const labels = {
      v1: "Vùng 1: Giảng dạy chính",
      v2: "Vùng 2: Hướng dẫn / Đồ án",
      v3: "Vùng 3: Chấm bài",
      v4: "Vùng 4: Đề thi",
      v58: "Vùng 5–8: Coi thi, SH, CVHT & NCKH"
    };
    document.querySelectorAll(".zone-tab").forEach(btn => {
      const z = btn.getAttribute("data-zone");
      const count = (this.zonesData[z] || []).length;
      if (labels[z]) {
        btn.textContent = count > 0 ? `${labels[z]} (${count})` : labels[z];
      }
    });
  },

  enableSaveBtn() {
    if (this.isLocked) return;
    const btnSave = document.getElementById("btnSaveDetails");
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.className = "btn-primary";
    }
  },

  calcRowQuyChuan(c, zoneKey = this.currentZone) {
    if (!c) return 0;

    if (zoneKey === "v1") {
      const soGio = parseFloat(c.soGio ?? c.gioGiang) || 0;
      const hsLop = parseFloat(c.heSoLop) || 1;
      const hsMon = parseFloat(c.heSoMon) || 1;
      const calc = soGio * hsLop * hsMon;
      if (calc === 0 && parseFloat(c.quyChuan) > 0) return Number(parseFloat(c.quyChuan).toFixed(2));
      return Number(calc.toFixed(2));
    }

    if (zoneKey === "v2") {
      const sl = parseFloat(c.soLuongHD ?? c.soSV ?? c.soGio) || 0;
      const hs = parseFloat(c.heSo ?? c.heSoLop) || 1;
      const calc = sl * hs;
      if (calc === 0 && parseFloat(c.quyChuan) > 0) return Number(parseFloat(c.quyChuan).toFixed(2));
      return Number(calc.toFixed(2));
    }

    if (zoneKey === "v3") {
      const soBai = parseFloat(c.soBaiCham ?? c.soSV ?? c.soGio) || 0;
      const hs = parseFloat(c.heSo ?? c.heSoLop) || 0.04;
      const calc = soBai * hs;
      if (calc === 0 && parseFloat(c.quyChuan) > 0) return Number(parseFloat(c.quyChuan).toFixed(2));
      return Number(calc.toFixed(2));
    }

    if (zoneKey === "v4") {
      const soDe = parseFloat(c.soDe ?? c.soSV ?? c.soGio) || 0;
      const hs = parseFloat(c.heSo ?? c.heSoLop) || 0.8;
      const calc = soDe * hs;
      if (calc === 0 && parseFloat(c.quyChuan) > 0) return Number(parseFloat(c.quyChuan).toFixed(2));
      return Number(calc.toFixed(2));
    }

    // Vùng 5..8
    if (c.isVung567) {
      const sumHK = (parseFloat(c.hocKy1) || 0) + (parseFloat(c.hocKy2) || 0) + (parseFloat(c.hocKyHe) || 0);
      return Number((sumHK || parseFloat(c.quyChuan) || 0).toFixed(2));
    }
    return Number((parseFloat(c.quyChuan ?? c.soGio) || 0).toFixed(2));
  },

  calcAllZonesTotal() {
    const sumZone = (zKey) => (this.zonesData[zKey] || []).reduce((s, item) => s + this.calcRowQuyChuan(item, zKey), 0);
    return sumZone("v1") + sumZone("v2") + sumZone("v3") + sumZone("v4") + sumZone("v58");
  },

  updateHeaderSummary() {
    const totalAll = this.calcAllZonesTotal();
    const subEl = document.getElementById("modalTeacherSub");
    if (!subEl) return;

    const sourceBadge = this.sourceType === "FILE_THONG_KE_COT_T"
      ? `Nguồn: File thống kê (${this.sourceFileName})`
      : `Nguồn: TKB Master`;

    const lockNotice = this.isLocked
      ? "🔒 BẢNG KÊ ĐANG KHÓA (Chỉ xem)"
      : "Chỉnh sửa trực tiếp và bấm CẬP NHẬT để lưu.";

    subEl.textContent = `${lockNotice} • ${sourceBadge} • Tổng quy chuẩn: ${totalAll.toFixed(2)} giờ`;
  },

  // Trả về danh sách các trường số liệu/thuộc tính hiển thị trong thân thẻ theo đúng cột CONFIG
  getZoneEditableFields(zoneKey, item) {
    if (zoneKey === "v1") {
      return [
        { key: "soSV", label: "Số sinh viên", type: "number", step: "1", val: Number(item.soSV || 0) },
        { key: "heSoLop", label: "Hệ số lớp", type: "number", step: "0.05", val: Number(item.heSoLop || 1) },
        { key: "heSoMon", label: "Hệ số môn", type: "number", step: "0.05", val: Number(item.heSoMon || 1) },
        { key: "soGio", label: "Số giờ giảng dạy", type: "number", step: "0.5", val: Number(item.soGio || 0) }
      ];
    }
    if (zoneKey === "v2") {
      return [
        { key: "soTinChi", label: "Số tín chỉ", type: "number", step: "1", val: Number(item.soTinChi || 0) },
        { key: "donViTinh", label: "Đơn vị tính giờ HD", type: "text", val: item.donViTinh || "SV" },
        { key: "soLuongHD", label: "Số lượng HD", type: "number", step: "1", val: Number(item.soLuongHD || 0) },
        { key: "heSo", label: "Hệ số", type: "number", step: "0.05", val: Number(item.heSo || 1) }
      ];
    }
    if (zoneKey === "v3") {
      return [
        { key: "lanThi", label: "Lần thi", type: "text", val: item.lanThi || "1" },
        { key: "donViTinh", label: "Đơn vị tính", type: "text", val: item.donViTinh || "Bài" },
        { key: "soBaiCham", label: "Số bài chấm", type: "number", step: "1", val: Number(item.soBaiCham || 0) },
        { key: "heSo", label: "Hệ số", type: "number", step: "0.01", val: Number(item.heSo || 0.04) }
      ];
    }
    if (zoneKey === "v4") {
      return [
        { key: "lanThi", label: "Lần thi", type: "text", val: item.lanThi || "1" },
        { key: "donViTinh", label: "Đơn vị tính", type: "text", val: item.donViTinh || "Đề" },
        { key: "soDe", label: "Số đề", type: "number", step: "1", val: Number(item.soDe || 0) },
        { key: "heSo", label: "Hệ số", type: "number", step: "0.05", val: Number(item.heSo || 0.8) }
      ];
    }
    // Vùng 5, 6, 7 (Coi thi, Sinh hoạt khoa, CVHT)
    if (item && item.isVung567) {
      return [
        { key: "hocKy1", label: "Học kỳ 1 (Cột M)", type: "number", step: "0.5", val: Number(item.hocKy1 || 0) },
        { key: "hocKy2", label: "Học kỳ 2 (Cột N)", type: "number", step: "0.5", val: Number(item.hocKy2 || 0) },
        { key: "hocKyHe", label: "Học kỳ Hè (Cột O)", type: "number", step: "0.5", val: Number(item.hocKyHe || 0) }
      ];
    }
    // Vùng 8 (Đề tài NCKH, Hướng dẫn SV NCKH, Hoạt động khác)
    return [
      { key: "quyChuan", label: "Giờ quy chuẩn (Cột N)", type: "number", step: "0.5", val: Number(item.quyChuan || 0) }
    ];
  },

  renderInlineAddFormHtml(zoneKey) {
    if (zoneKey === "v1") return "";

    if (zoneKey === "v58") {
      return `
        <div id="inlineZoneAddBox" style="display:none; border:1.5px solid #3b82f6; background:#eff6ff; border-radius:10px; padding:12px 14px; margin-bottom:14px;">
          <div style="font-weight:700; color:#1d4ed8; font-size:13.5px; margin-bottom:8px;">➕ Thêm hoạt động Vùng 5–8</div>
          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap:8px;">
            <div>
              <label style="font-size:11px; color:#475569; display:block;">Loại mục</label>
              <select id="newZ_loaiV58" onchange="window.DetailsModule.onChangeAddV58Type()" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;">
                <option value="v8">Vùng 8: NCKH / Hoạt động khác</option>
                <option value="v567">Vùng 5–7: Coi thi / SH Khoa / CVHT</option>
              </select>
            </div>
            <div style="grid-column: span 2;">
              <label style="font-size:11px; color:#475569; display:block;">Nội dung hoạt động</label>
              <input type="text" id="newZ_tenMon" placeholder="VD: Đề tài NCKH cấp trường / Coi thi..." style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
            </div>
            <div id="newZ_v8QcWrap">
              <label style="font-size:11px; color:#475569; display:block;">Giờ quy chuẩn (Cột N)</label>
              <input type="number" step="0.5" id="newZ_quyChuan" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
            </div>
            <div id="newZ_v567HkWrap" style="display:none; grid-column: span 3; grid-template-columns: repeat(3, 1fr); gap:8px;">
              <div>
                <label style="font-size:11px; color:#475569; display:block;">Học kỳ 1 (Cột M)</label>
                <input type="number" step="0.5" id="newZ_hocKy1" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
              </div>
              <div>
                <label style="font-size:11px; color:#475569; display:block;">Học kỳ 2 (Cột N)</label>
                <input type="number" step="0.5" id="newZ_hocKy2" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
              </div>
              <div>
                <label style="font-size:11px; color:#475569; display:block;">Học kỳ Hè (Cột O)</label>
                <input type="number" step="0.5" id="newZ_hocKyHe" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
              </div>
            </div>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:10px;">
            <button type="button" onclick="window.DetailsModule.toggleInlineAddForm(false)" style="padding:6px 12px; border:1px solid #cbd5e1; background:#fff; border-radius:6px; cursor:pointer;">Hủy</button>
            <button type="button" class="btn-primary" onclick="window.DetailsModule.confirmInlineAddItem()" style="padding:6px 14px;">✅ Thêm vào danh sách</button>
          </div>
        </div>
      `;
    }

    // Form thêm dòng mới cho Vùng 2, 3, 4 đúng theo tên trường của từng vùng
    const extraFieldsHtml = zoneKey === "v2"
      ? `
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Số tín chỉ</label>
          <input type="number" id="newZ_soTinChi" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Đơn vị tính giờ HD</label>
          <input type="text" id="newZ_donViTinh" value="SV" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Số lượng HD</label>
          <input type="number" id="newZ_soLuong" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Hệ số</label>
          <input type="number" step="0.05" id="newZ_heSo" value="1" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>`
      : zoneKey === "v3"
      ? `
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Lần thi</label>
          <input type="text" id="newZ_lanThi" value="1" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Đơn vị tính</label>
          <input type="text" id="newZ_donViTinh" value="Bài" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Số bài chấm</label>
          <input type="number" id="newZ_soLuong" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Hệ số</label>
          <input type="number" step="0.01" id="newZ_heSo" value="0.04" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>`
      : `
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Lần thi</label>
          <input type="text" id="newZ_lanThi" value="1" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Đơn vị tính</label>
          <input type="text" id="newZ_donViTinh" value="Đề" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Số đề</label>
          <input type="number" id="newZ_soLuong" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>
        <div>
          <label style="font-size:11px; color:#475569; display:block;">Hệ số</label>
          <input type="number" step="0.05" id="newZ_heSo" value="0.8" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
        </div>`;

    return `
      <div id="inlineZoneAddBox" style="display:none; border:1.5px solid #3b82f6; background:#eff6ff; border-radius:10px; padding:12px 14px; margin-bottom:14px;">
        <div style="font-weight:700; color:#1d4ed8; font-size:13.5px; margin-bottom:8px;">➕ Nhập thông tin dòng mới</div>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap:8px;">
          <div>
            <label style="font-size:11px; color:#475569; display:block;">Mã chữ</label>
            <input type="text" id="newZ_maChu" placeholder="VD: BIO" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block;">Mã số</label>
            <input type="text" id="newZ_maSo" placeholder="VD: 101" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div style="grid-column: span 2;">
            <label style="font-size:11px; color:#475569; display:block;">Tên học phần</label>
            <input type="text" id="newZ_tenMon" placeholder="Tên học phần..." style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block;">Khối lớp</label>
            <input type="text" id="newZ_khoiLop" placeholder="VD: A, O" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block;">Loại lớp</label>
            <input type="text" id="newZ_loaiLop" placeholder="VD: LEC, LAB" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block;">Học kỳ</label>
            <input type="text" id="newZ_hocKy" value="1" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          ${extraFieldsHtml}
        </div>
        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:10px;">
          <button type="button" onclick="window.DetailsModule.toggleInlineAddForm(false)" style="padding:6px 12px; border:1px solid #cbd5e1; background:#fff; border-radius:6px; cursor:pointer;">Hủy</button>
          <button type="button" class="btn-primary" onclick="window.DetailsModule.confirmInlineAddItem()" style="padding:6px 14px;">✅ Thêm vào danh sách</button>
        </div>
      </div>
    `;
  },

  onChangeAddV58Type() {
    const type = document.getElementById("newZ_loaiV58")?.value || "v8";
    const v8Wrap = document.getElementById("newZ_v8QcWrap");
    const v567Wrap = document.getElementById("newZ_v567HkWrap");
    if (v8Wrap) v8Wrap.style.display = type === "v8" ? "block" : "none";
    if (v567Wrap) v567Wrap.style.display = type === "v567" ? "grid" : "none";
  },

  renderCurrentZone() {
    const bodyEl = document.getElementById("modalZonesBody");
    if (!bodyEl) return;

    const zoneTitles = {
      v1: "Danh sách lớp học phần (Vùng 1: Giảng dạy chính)",
      v2: "Danh sách Vùng 2: Hướng dẫn / Đồ án",
      v3: "Danh sách Vùng 3: Chấm bài",
      v4: "Danh sách Vùng 4: Đề thi",
      v58: "Danh sách Vùng 5–8: Coi thi, Sinh hoạt, CVHT & NCKH"
    };

    const items = this.zonesData[this.currentZone] || [];
    const zoneTotal = items.reduce((s, c) => s + this.calcRowQuyChuan(c, this.currentZone), 0);

    this.updateZoneTabBadges();
    this.updateHeaderSummary();

    let actionBtnHtml = "";
    if (!this.isLocked) {
      if (this.currentZone === "v1") {
        actionBtnHtml = `<button type="button" class="btn-primary" style="padding:7px 14px; font-size:13px;" onclick="window.DetailsModule.openAddPopup()">
          ➕ Thêm lớp từ TKB
        </button>`;
      } else {
        actionBtnHtml = `<button type="button" class="btn-primary" style="padding:7px 14px; font-size:13px;" onclick="window.DetailsModule.toggleInlineAddForm(true)">
          ➕ Thêm dòng mới
        </button>`;
      }
    }

    const headerBar = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #e2e8f0;">
        <div>
          <div style="font-weight:700; font-size:15px; color:#1e293b;">
            ${zoneTitles[this.currentZone] || "Danh sách mục"} (${items.length} dòng)
          </div>
          <div style="font-size:12.5px; color:#0f766e; font-weight:600; margin-top:2px;">
            Tổng quy chuẩn vùng này: ${zoneTotal.toFixed(2)} giờ
          </div>
        </div>
        ${actionBtnHtml}
      </div>
      ${this.renderInlineAddFormHtml(this.currentZone)}
    `;

    if (items.length === 0) {
      bodyEl.innerHTML = headerBar + `
        <div style="padding:28px; text-align:center; color:#64748b; background:#f8fafc; border-radius:10px; border:1px dashed #cbd5e1;">
          Chưa có dữ liệu trong mục này.
          ${this.isLocked ? "" : `<br/>Bấm nút <b>➕ Thêm</b> ở góc phải để bổ sung.`}
        </div>`;
      return;
    }

    const disabledAttr = this.isLocked ? "disabled" : "";
    const showClassMetaSubline = ["v1", "v2", "v3", "v4"].includes(this.currentZone);

    const cardsHtml = items.map((c, idx) => {
      const quyChuan = this.calcRowQuyChuan(c, this.currentZone);
      const titleCode = `${this.escapeHtml(c.maChu || "")}${this.escapeHtml(c.maSo || "")}`;
      const titleName = this.escapeHtml(c.tenMon || c.tenHocPhan || c.noiDung || "(Chưa có tên nội dung/học phần)");

      const metaSubHtml = showClassMetaSubline
        ? `<div style="font-size:12px; color:#475569; margin-top:3px;">
             Khối lớp: <b>${this.escapeHtml(c.khoiLop || "—")}</b> &nbsp;|&nbsp;
             Loại lớp: <b>${this.escapeHtml(c.loaiLop || "—")}</b> &nbsp;|&nbsp;
             Học kỳ: <b>${this.escapeHtml(c.hocKy || "—")}</b>
           </div>`
        : "";

      const fields = this.getZoneEditableFields(this.currentZone, c);
      const fieldsHtml = fields.map(f => {
        const stepAttr = f.type === "number" ? `step="${f.step || "1"}"` : "";
        const valAttr = f.type === "number" ? Number(f.val || 0) : this.escapeHtml(f.val || "");
        return `
          <div>
            <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">${f.label}</label>
            <input type="${f.type}" ${stepAttr} class="cls-field" data-field="${f.key}" data-type="${f.type}" value="${valAttr}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
          </div>
        `;
      }).join("");

      return `
        <div class="class-item-card" data-idx="${idx}" style="border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; margin-bottom:10px; background:#ffffff; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:10px; border-bottom:1px dashed #e2e8f0; padding-bottom:8px;">
            <div>
              <div style="font-weight:700; color:#1a73e8; font-size:13.5px;">
                #${idx + 1} ${titleCode ? `• ${titleCode}` : ""} — ${titleName}
              </div>
              ${metaSubHtml}
            </div>
            <span style="font-weight:700; color:#0f766e; background:#f0fdfa; border:1px solid #99f6e4; padding:3px 10px; border-radius:6px; font-size:12.5px; white-space:nowrap;">
              Quy chuẩn: <span class="row-qc-val">${quyChuan.toFixed(2)}</span> giờ
            </span>
          </div>

          <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap:8px; align-items:end;">
            ${fieldsHtml}
            <div>
              ${this.isLocked ? "" : `
                <button type="button" onclick="window.DetailsModule.removeItem(${idx})" style="width:100%; padding:6px 10px; background:#fee2e2; color:#dc2626; border:1px solid #fecaca; border-radius:6px; cursor:pointer; font-weight:600;">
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
        const fType = e.target.dataset.type;
        const val = fType === "number" ? (parseFloat(e.target.value) || 0) : e.target.value;

        const targetList = this.zonesData[this.currentZone];
        const row = targetList[idx];
        row[field] = val;

        // Đồng bộ khóa tương đương để tính toán & lưu không bị lệch
        if (this.currentZone === "v2" && field === "soLuongHD") {
          row.soSV = val;
          row.soGio = val;
        } else if (this.currentZone === "v3" && field === "soBaiCham") {
          row.soSV = val;
          row.soGio = val;
        } else if (this.currentZone === "v4" && field === "soDe") {
          row.soSV = val;
          row.soGio = val;
        } else if (["v2", "v3", "v4"].includes(this.currentZone) && field === "heSo") {
          row.heSoLop = val;
        }

        const qc = this.calcRowQuyChuan(row, this.currentZone);
        row.quyChuan = qc;
        if (this.currentZone === "v1") {
          row.heSo = Number(((parseFloat(row.heSoLop) || 1) * (parseFloat(row.heSoMon) || 1)).toFixed(4));
        }

        const qcSpan = card.querySelector(".row-qc-val");
        if (qcSpan) qcSpan.textContent = qc.toFixed(2);
        this.updateHeaderSummary();
        this.enableSaveBtn();
      });
    });
  },

  toggleInlineAddForm(show) {
    const box = document.getElementById("inlineZoneAddBox");
    if (box) box.style.display = show ? "block" : "none";
  },

  confirmInlineAddItem() {
    if (this.isLocked) return;
    if (!Array.isArray(this.zonesData[this.currentZone])) {
      this.zonesData[this.currentZone] = [];
    }

    if (this.currentZone === "v58") {
      const loai = document.getElementById("newZ_loaiV58")?.value || "v8";
      const tenMon = (document.getElementById("newZ_tenMon")?.value || "").trim();
      const hk1 = parseFloat(document.getElementById("newZ_hocKy1")?.value || 0);
      const hk2 = parseFloat(document.getElementById("newZ_hocKy2")?.value || 0);
      const hkHe = parseFloat(document.getElementById("newZ_hocKyHe")?.value || 0);
      const qcV8 = parseFloat(document.getElementById("newZ_quyChuan")?.value || 0);

      const isVung567 = loai === "v567";
      const quyChuan = isVung567 ? Number((hk1 + hk2 + hkHe).toFixed(2)) : Number(qcV8.toFixed(2));
      const newItem = this.normalizeIncomingItem({
        tenMon,
        isVung567,
        hocKy1: hk1,
        hocKy2: hk2,
        hocKyHe: hkHe,
        quyChuan
      }, "v58");

      if (!this.isMeaningfulRow(newItem)) {
        alert("Vui lòng nhập nội dung hoạt động hoặc số giờ quy chuẩn!");
        return;
      }
      this.zonesData.v58.push(newItem);
      this.renderCurrentZone();
      this.enableSaveBtn();
      return;
    }

    const maChu = (document.getElementById("newZ_maChu")?.value || "").trim();
    const maSo = (document.getElementById("newZ_maSo")?.value || "").trim();
    const tenMon = (document.getElementById("newZ_tenMon")?.value || "").trim();
    const khoiLop = (document.getElementById("newZ_khoiLop")?.value || "").trim();
    const loaiLop = (document.getElementById("newZ_loaiLop")?.value || "").trim();
    const hocKy = (document.getElementById("newZ_hocKy")?.value || "1").trim();
    const soLuong = parseFloat(document.getElementById("newZ_soLuong")?.value || 0);
    const heSo = parseFloat(document.getElementById("newZ_heSo")?.value || 1);
    const donViTinh = (document.getElementById("newZ_donViTinh")?.value || "").trim();
    const lanThi = (document.getElementById("newZ_lanThi")?.value || "1").trim();
    const soTinChi = parseFloat(document.getElementById("newZ_soTinChi")?.value || 0);

    const rawObj = {
      maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
      soTinChi, donViTinh, lanThi,
      soLuongHD: soLuong,
      soBaiCham: soLuong,
      soDe: soLuong,
      heSo,
      quyChuan: Number((soLuong * heSo).toFixed(2))
    };

    const newItem = this.normalizeIncomingItem(rawObj, this.currentZone);
    if (!this.isMeaningfulRow(newItem)) {
      alert("Vui lòng nhập ít nhất tên học phần hoặc số lượng!");
      return;
    }

    this.zonesData[this.currentZone].push(newItem);
    this.renderCurrentZone();
    this.enableSaveBtn();
  },

  removeItem(idx) {
    if (this.isLocked) return;
    this.zonesData[this.currentZone].splice(idx, 1);
    if (this.currentZone === "v1") {
      this.classes = this.zonesData.v1;
    }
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
    document.getElementById("addHeSo").value = Number(item.heSoMon || item.heSo || 1);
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
    const heSoInput = parseFloat(document.getElementById("addHeSo")?.value || 1);

    const hsLop = picked && picked.heSoLop ? parseFloat(picked.heSoLop) : 1;
    const hsMon = picked && picked.heSoMon ? parseFloat(picked.heSoMon) : heSoInput;

    const newItem = this.normalizeIncomingItem({
      maChu, maSo,
      tenMon: picked ? (picked.tenMon || `${maChu}${maSo}`) : `${maChu}${maSo}`,
      khoiLop, loaiLop, hocKy, soSV,
      heSoLop: hsLop,
      heSoMon: hsMon,
      soGio
    }, "v1");

    this.zonesData.v1.push(newItem);
    this.classes = this.zonesData.v1;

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
      const normalizeList = (list, zKey) => (list || []).map(c => {
        const item = this.normalizeIncomingItem(c, zKey);
        const qc = this.calcRowQuyChuan(item, zKey);
        return {
          ...item,
          quyChuan: qc
        };
      });

      const normalizedZones = {
        v1: normalizeList(this.zonesData.v1, "v1"),
        v2: normalizeList(this.zonesData.v2, "v2"),
        v3: normalizeList(this.zonesData.v3, "v3"),
        v4: normalizeList(this.zonesData.v4, "v4"),
        v58: normalizeList(this.zonesData.v58, "v58")
      };

      const res = await window.GasApi.call("saveTeacherDetails", {
        maGV: this.currentMaGV,
        classes: normalizedZones.v1,
        zones: normalizedZones
      });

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