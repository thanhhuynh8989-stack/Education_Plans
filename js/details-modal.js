// ============================================================================
// js/details-modal.js - MODAL CHI TIẾT BẢNG KÊ (CHIA MODULES RÕ RÀNG)
// ============================================================================

window.DetailsModule = {
  // --------------------------------------------------------------------------
  // [NHÓM 1] STATE QUẢN LÝ TRẠNG THÁI MODAL
  // --------------------------------------------------------------------------
  currentMaGV: null,
  currentHoTen: "",
  isLocked: false,
  classes: [],
  zonesData: {
    v1: [],
    v2: [],
    v3: [],
    v4: [],
    v5: [],
    v6: []
  },
  currentZone: "v1",
  sourceType: "",
  sourceFileName: "",
  fileUrl: "",
  catalogList: [],
  isLoadingCatalog: false,

  init() {
    this.ensureZoneTabsStructure();
  },

  ensureZoneTabsStructure() {
    const v58Btn = document.querySelector('.zone-tab[data-zone="v58"]');
    if (v58Btn) {
      v58Btn.setAttribute("data-zone", "v5");
      v58Btn.setAttribute("onclick", "window.DetailsModule.switchZone('v5')");
      v58Btn.textContent = "Vùng 5: Coi thi, SH & CVHT";

      if (!document.querySelector('.zone-tab[data-zone="v6"]')) {
        const v6Btn = v58Btn.cloneNode(true);
        v6Btn.classList.remove("active");
        v6Btn.setAttribute("data-zone", "v6");
        v6Btn.setAttribute("onclick", "window.DetailsModule.switchZone('v6')");
        v6Btn.textContent = "Vùng 6: Hoạt động khoa học";
        v58Btn.insertAdjacentElement("afterend", v6Btn);
      }
    }
  },

  // --------------------------------------------------------------------------
  // [NHÓM 2] NẠP & CHUẨN HÓA DANH MỤC TKB CHO DROPDOWN FORM THÊM MỚI
  // --------------------------------------------------------------------------
  normalizeCatalogRow(r) {
    if (!r || typeof r !== "object") return null;
    if (Array.isArray(r)) {
      return {
        hocKy: String(r[1] ?? "").trim(),
        maChu: String(r[2] ?? "").trim().toUpperCase(),
        maSo: String(r[3] ?? "").trim(),
        tenMon: String(r[4] ?? "").trim(),
        soTC: parseFloat(r[5]) || 0,
        khoiLop: String(r[8] ?? r[6] ?? "").trim(),
        loaiLop: String(r[10] ?? "").trim(),
        soSV: parseFloat(r[18]) || 0,
        soGio: parseFloat(r[19]) || 0,
        heSoLop: 1,
        heSoMon: 1
      };
    }

    const maChu = String(r.maChu ?? r.MaChu ?? r.maNganh ?? r.MaNganh ?? r.C ?? "").trim().toUpperCase();
    const maSo = String(r.maSo ?? r.MaSo ?? r.soHieu ?? r.SoHieu ?? r.D ?? "").trim();
    const tenMon = String(r.tenMon ?? r.TenMon ?? r.tenMonHoc ?? r.TenMonHoc ?? r.tenHocPhan ?? r.E ?? "").trim();
    const khoiLop = String(r.khoiLop ?? r.KhoiLop ?? r.maHieu ?? r.MaHieu ?? r.lop ?? r.I ?? "").trim();
    const loaiLop = String(r.loaiLop ?? r.LoaiLop ?? r.loaiHinh ?? r.K ?? "").trim();
    const hocKy = String(r.hocKy ?? r.HocKy ?? r.hk ?? r.B ?? "").trim();

    if (!maChu && !maSo && !tenMon) return null;
    return {
      maChu,
      maSo,
      tenMon,
      soTC: parseFloat(r.soTC ?? r.SoTC ?? r.soTinChi ?? r.F) || 0,
      khoiLop,
      loaiLop,
      hocKy,
      soSV: parseFloat(r.soSV ?? r.soSinhVien) || 0,
      soGio: parseFloat(r.soGio ?? r.soGioYeuCau ?? r.T) || 0,
      heSoLop: parseFloat(r.heSoLop) || 1,
      heSoMon: parseFloat(r.heSoMon ?? r.heSo) || 1
    };
  },

  async ensureCatalogLoaded(force = false) {
    if (this.catalogList.length > 0 && !force) return this.catalogList;
    if (this.isLoadingCatalog) return this.catalogList;

    this.isLoadingCatalog = true;
    try {
      const res = await window.GasApi.call("getAllTkbClasses", {});
      let rawArr = [];
      if (Array.isArray(res)) rawArr = res;
      else if (res && typeof res === "object") {
        rawArr = res.classes || res.data?.classes || res.data?.rows || res.data || res.rows || res.list || [];
      }
      this.catalogList = Array.isArray(rawArr) ? rawArr.map(r => this.normalizeCatalogRow(r)).filter(Boolean) : [];
      console.log(`📚 [TKB CATALOG] Đã nạp ${this.catalogList.length} dòng TKB.`);
    } catch (e) {
      console.error("❌ [TKB CATALOG] Lỗi tải TKB:", e);
      this.catalogList = [];
    } finally {
      this.isLoadingCatalog = false;
    }
    return this.catalogList;
  },

  // --------------------------------------------------------------------------
  // [NHÓM 3] CHUẨN HÓA DỮ LIỆU TỪNG VÙNG (V1 -> V6)
  // --------------------------------------------------------------------------
  buildDefaultV5Items(rawList = []) {
    const findMatch = (keywords) => (rawList || []).find(item => {
      const name = String(item?.tenMon || item?.tenHocPhan || item?.noiDung || "").toLowerCase();
      return keywords.some(k => name.includes(k));
    }) || {};

    const parseV5Row = (raw, fixedTitle, hasSummer, rowNum) => {
      const hk1 = parseFloat(raw.hocKy1 ?? raw.hk1 ?? raw.M) || 0;
      const hk2 = parseFloat(raw.hocKy2 ?? raw.hk2 ?? raw.N) || 0;
      const hkHe = hasSummer ? (parseFloat(raw.hocKyHe ?? raw.hkHe ?? raw.O) || 0) : 0;
      const fallbackQc = parseFloat(raw.quyChuan) || 0;
      const finalHk1 = (hk1 === 0 && hk2 === 0 && hkHe === 0 && fallbackQc > 0) ? fallbackQc : hk1;
      const quyChuan = Number((finalHk1 + hk2 + hkHe).toFixed(2));

      return {
        ...raw,
        rowNum,
        tenMon: fixedTitle,
        hasSummer,
        hocKy1: finalHk1,
        hocKy2: hk2,
        hocKyHe: hkHe,
        soGio: quyChuan,
        heSoLop: 1,
        heSoMon: 1,
        heSo: 1,
        quyChuan
      };
    };

    return [
      parseV5Row(findMatch(["coi thi"]), "5. Coi thi", true, 252),
      parseV5Row(findMatch(["sinh hoạt", "sinh hoat", "tổ bộ môn", "chuyên môn"]), "6. Sinh hoạt chuyên môn", false, 255),
      parseV5Row(findMatch(["cố vấn", "co van", "cvht"]), "7. Cố vấn học tập", false, 258)
    ];
  },

  buildDefaultV6Items(rawList = []) {
    const cleanList = (rawList || []).filter(item => {
      const name = String(item?.tenMon || item?.tenHocPhan || item?.noiDung || "").toLowerCase();
      return !name.includes("coi thi") && !name.includes("sinh hoạt") && !name.includes("cố vấn");
    });

    const defaults = [
      { stt: 1, defaultTitle: "Đề tài NCKH", editableTitle: false, rowNum: 262, cellN: "N262" },
      { stt: 2, defaultTitle: "Hướng dẫn sinh viên NCKH", editableTitle: false, rowNum: 263, cellN: "N263" },
      { stt: 3, defaultTitle: "Hoạt động khác 1", editableTitle: true, rowNum: 264, cellN: "N264" },
      { stt: 4, defaultTitle: "Hoạt động khác 2", editableTitle: true, rowNum: 265, cellN: "N265" }
    ];

    return defaults.map((def, index) => {
      const matched = cleanList[index] || {};
      const rawTitle = String(matched.tenMon || matched.tenHocPhan || matched.noiDung || "").trim();
      const title = def.editableTitle ? (rawTitle || def.defaultTitle) : def.defaultTitle;
      const valN = parseFloat(matched.quyChuan ?? matched.cotN ?? matched.N ?? matched.soGio) || 0;

      return {
        ...matched,
        stt: def.stt,
        rowNum: def.rowNum,
        cellN: def.cellN,
        editableTitle: def.editableTitle,
        tenMon: title,
        noiDung: title,
        cotN: Number(valN.toFixed(2)),
        soGio: Number(valN.toFixed(2)),
        heSoLop: 1,
        heSoMon: 1,
        heSo: 1,
        quyChuan: Number(valN.toFixed(2))
      };
    });
  },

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
      const rawDvt = String(raw.donViTinh ?? raw.donViTinhGioHD ?? raw.dvt ?? "Giờ").trim();
      const donViTinh = /bài|bai/i.test(rawDvt) ? "Bài" : "Giờ";
      const soLuong = parseFloat(raw.soLuong ?? raw.soLuongHD ?? raw.soSV ?? raw.soGio) || 0;
      let heSo = parseFloat(raw.heSo ?? raw.heSoLop ?? raw.heSoTrungBinh);
      if (isNaN(heSo) || heSo <= 0) heSo = 1;

      const quyChuan = parseFloat(raw.quyChuan) || Number((soLuong * heSo).toFixed(2));
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        donViTinh, soLuong, soLuongHD: soLuong, soSV: soLuong, soGio: soLuong,
        heSo, heSoLop: heSo, heSoMon: 1, quyChuan
      };
    }

    if (zoneKey === "v3") {
      const soLuong = parseFloat(raw.soLuong ?? raw.soBaiCham ?? raw.soSV) || 0;
      let heSo = parseFloat(raw.heSo ?? raw.heSoMon ?? raw.heSoLop);
      if (isNaN(heSo) || heSo <= 0) heSo = 0.04;
      const quyChuan = parseFloat(raw.quyChuan) || Number((soLuong * heSo).toFixed(2));

      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        lanThi: String(raw.lanThi ?? "1").trim(),
        donViTinh: "Bài",
        soLuong, soBaiCham: soLuong, soSV: soLuong, soGio: soLuong,
        heSo, heSoLop: heSo, heSoMon: 1, quyChuan
      };
    }

    if (zoneKey === "v4") {
      let soDe = 0;
      if (raw.soDe !== undefined && raw.soDe !== null && raw.soDe !== "") soDe = parseFloat(raw.soDe) || 0;
      else if (raw.soLuong !== undefined && raw.soLuong !== null && raw.soLuong !== "") soDe = parseFloat(raw.soLuong) || 0;
      else soDe = parseFloat(raw.soSV) || 0;

      let heSo = parseFloat(raw.heSo ?? raw.heSoMon ?? raw.heSoLop);
      if (isNaN(heSo) || heSo <= 0) heSo = 0.8;

      if (raw.soDe === undefined && raw.soLuong === undefined && soDe === 1 && heSo === 1) {
        soDe = 0;
        heSo = 0.8;
      }

      const quyChuan = Number((soDe * heSo).toFixed(2));
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        lanThi: String(raw.lanThi ?? "1").trim(),
        donViTinh: "Đề",
        soDe, soLuong: soDe, soSV: soDe, soGio: soDe,
        heSo, heSoLop: heSo, heSoMon: 1, quyChuan
      };
    }

    return raw;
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
                   (parseFloat(item.soLuong) || 0) > 0 ||
                   (parseFloat(item.soDe) || 0) > 0 ||
                   (parseFloat(item.soGio || item.gioGiang) || 0) > 0 ||
                   (parseFloat(item.quyChuan) || 0) > 0;
    return hasText || hasNum;
  },

  // --------------------------------------------------------------------------
  // [NHÓM 4] MỞ MODAL & TẢI DỮ LIỆU TỪ BACKEND
  // --------------------------------------------------------------------------
  async openDetailsModal(maGV, hoTen) {
    this.ensureZoneTabsStructure();
    this.currentMaGV = maGV;
    this.currentHoTen = hoTen || maGV;
    this.currentZone = "v1";

    // Nạp trước TKB song song để dropdown Mã số sẵn sàng ngay
    this.ensureCatalogLoaded();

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
    if (subEl) subEl.textContent = "⏳ Đang tải dữ liệu bảng kê...";
    if (bodyEl) bodyEl.innerHTML = `<div style="padding:30px; text-align:center; color:#64748b;">⏳ Đang tải dữ liệu bảng kê...</div>`;

    try {
      const rawRes = await window.GasApi.call("getTeacherDetails", { maGV });
      const res = (rawRes && rawRes.data && typeof rawRes.data === "object" && !Array.isArray(rawRes.data))
        ? { ...rawRes, ...rawRes.data }
        : (rawRes || {});

      this.isLocked = Boolean(res.isLocked);
      const zones = res.zones || {};

      this.zonesData = {
        v1: (zones.v1 || res.classes || []).map(x => this.normalizeIncomingItem(x, "v1")).filter(x => this.isMeaningfulRow(x)),
        v2: (zones.v2 || []).map(x => this.normalizeIncomingItem(x, "v2")).filter(x => this.isMeaningfulRow(x)),
        v3: (zones.v3 || []).map(x => this.normalizeIncomingItem(x, "v3")).filter(x => this.isMeaningfulRow(x)),
        v4: (zones.v4 || []).map(x => this.normalizeIncomingItem(x, "v4")).filter(x => this.isMeaningfulRow(x)),
        v5: this.buildDefaultV5Items(zones.v5 || zones.v58 || []),
        v6: this.buildDefaultV6Items(zones.v6 || zones.v8 || [])
      };
      this.classes = this.zonesData.v1;

      const teacherInGrid = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
        ? window.TeachersModule.allTeachers.find(t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase())
        : null;

      this.fileUrl = res.fileUrl || (teacherInGrid && teacherInGrid.fileUrl) || "";
      this.sourceType = res.sourceType || (this.fileUrl ? "FILE_THONG_KE_COT_T" : "TKB_MASTER");
      this.sourceFileName = res.sourceFileName || (this.fileUrl ? "File thống kê cá nhân (Cột T)" : "TKB Master");

      console.group(`📊 [DEBUG BẢNG KÊ] GV: ${maGV} (${this.currentHoTen})`);
      const sheetNameUsed = res.sheetUsedName || res.sheetName || res.activeSheet || "(Tự động nhận diện)";
      console.log("File URL:", this.fileUrl, "| Sheet:", sheetNameUsed);
      if (Array.isArray(res.debugLogs)) res.debugLogs.forEach(l => console.log("  →", l));
      console.groupEnd();

      // Nếu có lớp mới tự động nối từ TKB, mở sẵn nút CẬP NHẬT để GV lưu chốt
      const hasNewFromTkb = [...this.zonesData.v1, ...this.zonesData.v2].some(x => x.syncStatus === "NEW_FROM_TKB");
      if (hasNewFromTkb) this.enableSaveBtn();

      this.updateZoneTabBadges();
      this.updateHeaderSummary();
      this.renderCurrentZone();
    } catch (err) {
      console.error("❌ [LỖI TẢI BẢNG KÊ]:", err);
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
      v5: "Vùng 5: Coi thi, SH & CVHT",
      v6: "Vùng 6: Hoạt động khoa học"
    };
    document.querySelectorAll(".zone-tab").forEach(btn => {
      const z = btn.getAttribute("data-zone");
      if (!labels[z]) return;
      if (z === "v5" || z === "v6") btn.textContent = labels[z];
      else {
        const count = (this.zonesData[z] || []).length;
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

  // --------------------------------------------------------------------------
  // [NHÓM 5] TÍNH TOÁN QUY CHUẨN TẠM TÍNH (PREVIEW TRÊN GIAO DIỆN)
  // --------------------------------------------------------------------------
  calcRowQuyChuan(c, zoneKey = this.currentZone) {
    if (!c) return 0;
    if (zoneKey === "v1") {
      const calc = (parseFloat(c.soGio ?? c.gioGiang) || 0) * (parseFloat(c.heSoLop) || 1) * (parseFloat(c.heSoMon) || 1);
      if (calc === 0 && parseFloat(c.quyChuan) > 0) return Number(parseFloat(c.quyChuan).toFixed(2));
      return Number(calc.toFixed(2));
    }
    if (zoneKey === "v2") return Number(((parseFloat(c.soLuong ?? c.soSV) || 0) * (parseFloat(c.heSo) || 1)).toFixed(2));
    if (zoneKey === "v3") return Number(((parseFloat(c.soLuong ?? c.soSV) || 0) * (parseFloat(c.heSo) || 0.04)).toFixed(2));
    if (zoneKey === "v4") return Number(((parseFloat(c.soDe ?? c.soLuong) || 0) * (parseFloat(c.heSo) || 0.8)).toFixed(2));
    if (zoneKey === "v5") {
      return Number(((parseFloat(c.hocKy1) || 0) + (parseFloat(c.hocKy2) || 0) + (c.hasSummer ? (parseFloat(c.hocKyHe) || 0) : 0)).toFixed(2));
    }
    if (zoneKey === "v6") return Number((parseFloat(c.cotN ?? c.quyChuan) || 0).toFixed(2));
    return 0;
  },

  calcAllZonesTotal() {
    return ["v1", "v2", "v3", "v4", "v5", "v6"].reduce((sum, z) => {
      return sum + (this.zonesData[z] || []).reduce((s, item) => s + this.calcRowQuyChuan(item, z), 0);
    }, 0);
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

  // --------------------------------------------------------------------------
  // [NHÓM 6] FORM THÊM MỚI ĐỒNG BỘ CHO VÙNG 1, 2, 3, 4 (TỪ SHEET TKB)
  // --------------------------------------------------------------------------
  renderInlineAddFormHtml(zoneKey) {
    if (!["v1", "v2", "v3", "v4"].includes(zoneKey)) return "";

    let zoneSpecificInputs = "";
    if (zoneKey === "v1") {
      zoneSpecificInputs = `
        <input type="hidden" id="newZ_heSoLop" value="1" />
        <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; grid-column: 1 / -1;">
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Số sinh viên</label>
            <input type="number" step="1" id="newZ_soSV" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Hệ số môn</label>
            <input type="number" step="0.05" id="newZ_heSoMon" value="1" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Số giờ giảng dạy</label>
            <input type="number" step="0.5" id="newZ_soGio" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
        </div>
      `;
    } else if (zoneKey === "v2") {
      zoneSpecificInputs = `
        <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px; grid-column: 1 / -1;">
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Đơn vị tính</label>
            <select id="newZ_donViTinh" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;">
              <option value="Giờ">Giờ</option>
              <option value="Bài">Bài</option>
            </select>
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Hệ số</label>
            <input type="number" step="0.05" id="newZ_heSo" value="1" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Số lượng</label>
            <input type="number" step="0.5" id="newZ_soLuong" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
        </div>
      `;
    } else if (zoneKey === "v3") {
      zoneSpecificInputs = `
        <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:8px; grid-column: 1 / -1;">
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Số lượng</label>
            <input type="number" step="1" id="newZ_soLuong" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Hệ số</label>
            <input type="number" step="0.01" id="newZ_heSo" value="0.04" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
        </div>
      `;
    } else {
      zoneSpecificInputs = `
        <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:8px; grid-column: 1 / -1;">
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Số đề</label>
            <input type="number" step="1" id="newZ_soLuong" value="1" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Hệ số</label>
            <input type="number" step="0.05" id="newZ_heSo" value="0.8" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
        </div>
      `;
    }

    const formHeading = zoneKey === "v1" ? "➕ Thêm lớp mới (Vùng 1)" : "➕ Nhập thông tin dòng mới";
    return `
      <div id="inlineZoneAddBox" style="display:none; border:1.5px solid #3b82f6; background:#eff6ff; border-radius:10px; padding:12px 14px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span style="font-weight:700; color:#1d4ed8; font-size:13.5px;">${formHeading}</span>
          <span id="newZ_tkbStatus" style="font-size:11px; color:#475569;"></span>
        </div>

        <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:8px;">
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Mã chữ</label>
            <input type="text" id="newZ_maChu" placeholder="VD: BIO" oninput="window.DetailsModule.onNewZoneMaChuInput()" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff; text-transform:uppercase;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Mã số</label>
            <select id="newZ_maSo" onchange="window.DetailsModule.onNewZoneMaSoChange()" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;">
              <option value="">-- Nhập Mã chữ trước --</option>
            </select>
          </div>

          <div style="grid-column: 1 / -1;">
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Tên học phần</label>
            <input type="text" id="newZ_tenMon" placeholder="Tự động điền khi chọn Mã chữ & Mã số..." style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>

          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Loại lớp</label>
            <select id="newZ_loaiLop" onchange="window.DetailsModule.onNewZoneLoaiLopChange()" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;">
              <option value="">-- Chọn Loại lớp --</option>
            </select>
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Khối lớp (Mã hiệu)</label>
            <select id="newZ_khoiLop" onchange="window.DetailsModule.onNewZoneKhoiLopChange()" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;">
              <option value="">-- Chọn Khối lớp --</option>
            </select>
          </div>

          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Học kỳ</label>
            <input type="text" id="newZ_hocKy" value="1" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>
          <div>
            <label style="font-size:11px; color:#475569; display:block; margin-bottom:2px;">Số tín chỉ</label>
            <input type="number" id="newZ_soTinChi" value="0" style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;" />
          </div>

          ${zoneSpecificInputs}
        </div>

        <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:10px;">
          <button type="button" onclick="window.DetailsModule.toggleInlineAddForm(false)" style="padding:6px 12px; border:1px solid #cbd5e1; background:#fff; border-radius:6px; cursor:pointer;">Hủy</button>
          <button type="button" class="btn-primary" onclick="window.DetailsModule.confirmInlineAddItem()" style="padding:6px 14px;">✅ Thêm vào danh sách</button>
        </div>
      </div>
    `;
  },

  async toggleInlineAddForm(show) {
    const box = document.getElementById("inlineZoneAddBox");
    if (!box) return;
    box.style.display = show ? "block" : "none";

    if (show) {
      const statusEl = document.getElementById("newZ_tkbStatus");
      if (this.catalogList.length === 0) {
        if (statusEl) statusEl.textContent = "⏳ Đang tải dữ liệu TKB...";
        await this.ensureCatalogLoaded(true);
      }
      if (statusEl) {
        statusEl.textContent = this.catalogList.length > 0
          ? `✅ TKB: ${this.catalogList.length} dòng`
          : "⚠️ Không có dữ liệu TKB";
      }
      const maChuEl = document.getElementById("newZ_maChu");
      if (maChuEl && maChuEl.value.trim()) this.onNewZoneMaChuInput();
    }
  },

  async onNewZoneMaChuInput() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoSel = document.getElementById("newZ_maSo");
    const loaiLopSel = document.getElementById("newZ_loaiLop");
    const khoiLopSel = document.getElementById("newZ_khoiLop");
    const tenMonEl = document.getElementById("newZ_tenMon");
    const statusEl = document.getElementById("newZ_tkbStatus");
    if (!maSoSel) return;

    if (!maChuVal) {
      maSoSel.innerHTML = `<option value="">-- Nhập Mã chữ trước --</option>`;
      if (loaiLopSel) loaiLopSel.innerHTML = `<option value="">-- Chọn Loại lớp --</option>`;
      if (khoiLopSel) khoiLopSel.innerHTML = `<option value="">-- Chọn Khối lớp --</option>`;
      if (tenMonEl) tenMonEl.value = "";
      return;
    }

    if (this.catalogList.length === 0) {
      maSoSel.innerHTML = `<option value="">⏳ Đang tải TKB...</option>`;
      await this.ensureCatalogLoaded(true);
      if (statusEl) {
        statusEl.textContent = this.catalogList.length > 0 ? `✅ TKB: ${this.catalogList.length} dòng` : "⚠️ Không tải được TKB";
      }
    }

    const matchedRows = this.catalogList.filter(r => r.maChu === maChuVal);
    const uniqueMaSo = [...new Set(matchedRows.map(r => r.maSo).filter(Boolean))].sort();

    if (uniqueMaSo.length === 0) {
      maSoSel.innerHTML = `<option value="">-- Không có Mã số cho "${this.escapeHtml(maChuVal)}" --</option>`;
      if (loaiLopSel) loaiLopSel.innerHTML = `<option value="">-- Chọn Loại lớp --</option>`;
      if (khoiLopSel) khoiLopSel.innerHTML = `<option value="">-- Chọn Khối lớp --</option>`;
      return;
    }

    maSoSel.innerHTML = `<option value="">-- Chọn Mã số (${uniqueMaSo.length}) --</option>` +
      uniqueMaSo.map(ms => `<option value="${this.escapeHtml(ms)}">${this.escapeHtml(ms)}</option>`).join("");

    if (uniqueMaSo.length === 1) {
      maSoSel.value = uniqueMaSo[0];
      this.onNewZoneMaSoChange();
    }
  },

  onNewZoneMaSoChange() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim().toUpperCase();
    const tenMonEl = document.getElementById("newZ_tenMon");
    const soTcEl = document.getElementById("newZ_soTinChi");
    const loaiLopSel = document.getElementById("newZ_loaiLop");
    const khoiLopSel = document.getElementById("newZ_khoiLop");
    if (!maChuVal || !maSoVal) return;

    const matchedRows = this.catalogList.filter(r => r.maChu === maChuVal && r.maSo.toUpperCase() === maSoVal);
    if (matchedRows.length > 0) {
      if (tenMonEl) tenMonEl.value = matchedRows[0].tenMon || "";
      if (soTcEl) soTcEl.value = Number(matchedRows[0].soTC || 0);
    }

    const uniqueLoaiLop = [...new Set(matchedRows.map(r => r.loaiLop).filter(Boolean))];
    if (loaiLopSel) {
      loaiLopSel.innerHTML = `<option value="">-- Chọn Loại lớp (${uniqueLoaiLop.length}) --</option>` +
        uniqueLoaiLop.map(ll => `<option value="${this.escapeHtml(ll)}">${this.escapeHtml(ll)}</option>`).join("");
      if (uniqueLoaiLop.length === 1) loaiLopSel.value = uniqueLoaiLop[0];
    }

    if (khoiLopSel) khoiLopSel.innerHTML = `<option value="">-- Chọn Khối lớp --</option>`;
    this.onNewZoneLoaiLopChange();
  },

  onNewZoneLoaiLopChange() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim().toUpperCase();
    const loaiLopVal = (document.getElementById("newZ_loaiLop")?.value || "").trim().toUpperCase();
    const khoiLopSel = document.getElementById("newZ_khoiLop");
    if (!khoiLopSel || !maChuVal || !maSoVal) return;

    const matchedRows = this.catalogList.filter(r =>
      r.maChu === maChuVal && r.maSo.toUpperCase() === maSoVal &&
      (!loaiLopVal || r.loaiLop.toUpperCase() === loaiLopVal)
    );

    const uniqueKhoi = [...new Set(matchedRows.map(r => r.khoiLop).filter(Boolean))];
    khoiLopSel.innerHTML = `<option value="">-- Chọn Khối lớp (${uniqueKhoi.length}) --</option>` +
      uniqueKhoi.map(kl => `<option value="${this.escapeHtml(kl)}">${this.escapeHtml(kl)}</option>`).join("");

    if (uniqueKhoi.length === 1) {
      khoiLopSel.value = uniqueKhoi[0];
      this.onNewZoneKhoiLopChange();
    }
  },

  onNewZoneKhoiLopChange() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim().toUpperCase();
    const loaiLopVal = (document.getElementById("newZ_loaiLop")?.value || "").trim().toUpperCase();
    const khoiLopVal = (document.getElementById("newZ_khoiLop")?.value || "").trim().toUpperCase();
    const hocKyEl = document.getElementById("newZ_hocKy");
    if (!khoiLopVal) return;

    const hit = this.catalogList.find(r =>
      r.maChu === maChuVal && r.maSo.toUpperCase() === maSoVal &&
      (!loaiLopVal || r.loaiLop.toUpperCase() === loaiLopVal) &&
      r.khoiLop.toUpperCase() === khoiLopVal
    );
    if (!hit) return;

    if (hocKyEl && hit.hocKy) hocKyEl.value = hit.hocKy;

    if (this.currentZone === "v1") {
      const soSvEl = document.getElementById("newZ_soSV");
      const hsMonEl = document.getElementById("newZ_heSoMon");
      const hsLopEl = document.getElementById("newZ_heSoLop");
      const soGioEl = document.getElementById("newZ_soGio");
      if (soSvEl) soSvEl.value = Number(hit.soSV || 0);
      if (hsMonEl) hsMonEl.value = Number(hit.heSoMon || 1);
      if (hsLopEl) hsLopEl.value = Number(hit.heSoLop || 1);
      if (soGioEl) soGioEl.value = Number(hit.soGio || 0);
    }
  },

  // --------------------------------------------------------------------------
  // [NHÓM 7] RENDER GIAO DIỆN TỪNG VÙNG & BADGE ĐỐI SOÁT TKB
  // --------------------------------------------------------------------------
  renderSyncBadgeHtml(c) {
    if (!["v1", "v2"].includes(this.currentZone) || !c.syncStatus) return "";
    if (c.syncStatus === "NEW_FROM_TKB") {
      return `<span style="display:inline-block; margin-top:4px; font-size:11px; font-weight:600; color:#1d4ed8; background:#dbeafe; border:1px solid #93c5fd; padding:1px 7px; border-radius:4px;">🆕 Lớp mới từ TKB (Bấm CẬP NHẬT để lưu)</span>`;
    }
    if (c.syncStatus === "NOT_IN_TKB") {
      return `<span style="display:inline-block; margin-top:4px; font-size:11px; font-weight:600; color:#b45309; background:#fef3c7; border:1px solid #fcd34d; padding:1px 7px; border-radius:4px;">⚠️ Ngoài danh mục TKB hiện tại (Tự nhập / Kỳ khác)</span>`;
    }
    return "";
  },

  renderCurrentZone() {
    const bodyEl = document.getElementById("modalZonesBody");
    if (!bodyEl) return;

    const zoneTitles = {
      v1: "Danh sách lớp học phần (Vùng 1: Giảng dạy chính)",
      v2: "Danh sách Vùng 2: Hướng dẫn / Đồ án",
      v3: "Danh sách Vùng 3: Chấm bài",
      v4: "Danh sách Vùng 4: Đề thi",
      v5: "Vùng 5: Coi thi, Sinh hoạt chuyên môn & Cố vấn học tập",
      v6: "Vùng 6: Hoạt động khoa học (Mục 8 - Cột N)"
    };

    const items = this.zonesData[this.currentZone] || [];
    const zoneTotal = items.reduce((s, c) => s + this.calcRowQuyChuan(c, this.currentZone), 0);

    this.updateZoneTabBadges();
    this.updateHeaderSummary();

    let actionBtnHtml = "";
    if (!this.isLocked && ["v1", "v2", "v3", "v4"].includes(this.currentZone)) {
      const btnLabel = this.currentZone === "v1" ? "➕ Thêm lớp mới" : "➕ Thêm dòng mới";
      actionBtnHtml = `<button type="button" class="btn-primary" style="padding:7px 14px; font-size:13px;" onclick="window.DetailsModule.toggleInlineAddForm(true)">${btnLabel}</button>`;
    }

    const countSuffix = ["v5", "v6"].includes(this.currentZone) ? "" : ` (${items.length} dòng)`;
    const headerBar = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #e2e8f0;">
        <div>
          <div style="font-weight:700; font-size:15px; color:#1e293b;">
            ${zoneTitles[this.currentZone] || "Danh sách mục"}${countSuffix}
          </div>
          <div id="currentZoneTotalDisplay" style="font-size:12.5px; color:#0f766e; font-weight:600; margin-top:2px;">
            Tổng quy chuẩn vùng này: ${zoneTotal.toFixed(2)} giờ
          </div>
        </div>
        ${actionBtnHtml}
      </div>
      ${this.renderInlineAddFormHtml(this.currentZone)}
    `;

    if (this.currentZone === "v5") {
      bodyEl.innerHTML = headerBar + this.renderZone5Cards(items);
      this.bindCardInputEvents(bodyEl);
      return;
    }

    if (this.currentZone === "v6") {
      bodyEl.innerHTML = headerBar + this.renderZone6Cards(items);
      this.bindCardInputEvents(bodyEl);
      return;
    }

    if (items.length === 0) {
      bodyEl.innerHTML = headerBar + `
        <div style="padding:28px; text-align:center; color:#64748b; background:#f8fafc; border-radius:10px; border:1px dashed #cbd5e1;">
          Chưa có dữ liệu trong mục này.
          ${this.isLocked ? "" : `<br/>Bấm nút <b>➕ Thêm</b> ở góc phải để bổ sung.`}
        </div>`;
      return;
    }

    const disabledAttr = this.isLocked ? "disabled" : "";

    const cardsHtml = items.map((c, idx) => {
      const quyChuan = this.calcRowQuyChuan(c, this.currentZone);
      const titleCode = `${this.escapeHtml(c.maChu || "")}${this.escapeHtml(c.maSo || "")}`;
      const titleName = this.escapeHtml(c.tenMon || c.tenHocPhan || "(Chưa có tên học phần)");

      const metaSubHtml = `
        <div style="font-size:12px; color:#475569; margin-top:3px;">
          Khối lớp: <b>${this.escapeHtml(c.khoiLop || "—")}</b> &nbsp;|&nbsp;
          Loại lớp: <b>${this.escapeHtml(c.loaiLop || "—")}</b> &nbsp;|&nbsp;
          Học kỳ: <b>${this.escapeHtml(c.hocKy || "—")}</b>
        </div>
        ${this.renderSyncBadgeHtml(c)}
      `;

      let rowInputsHtml = "";
      if (this.currentZone === "v1") {
        rowInputsHtml = `
          <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px;">
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Số sinh viên</label>
              <input type="number" class="cls-field" data-field="soSV" data-type="number" value="${Number(c.soSV || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Hệ số môn</label>
              <input type="number" step="0.05" class="cls-field" data-field="heSoMon" data-type="number" value="${Number(c.heSoMon || 1)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Số giờ giảng dạy</label>
              <input type="number" step="0.5" class="cls-field" data-field="soGio" data-type="number" value="${Number(c.soGio || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
          </div>
        `;
      } else if (this.currentZone === "v2") {
        const dvtVal = /bài|bai/i.test(String(c.donViTinh || "")) ? "Bài" : "Giờ";
        rowInputsHtml = `
          <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:8px;">
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Đơn vị tính</label>
              <select class="cls-field" data-field="donViTinh" data-type="text" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px; background:#fff;">
                <option value="Giờ" ${dvtVal === "Giờ" ? "selected" : ""}>Giờ</option>
                <option value="Bài" ${dvtVal === "Bài" ? "selected" : ""}>Bài</option>
              </select>
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Hệ số</label>
              <input type="number" step="0.05" class="cls-field" data-field="heSo" data-type="number" value="${Number(c.heSo || 1)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Số lượng</label>
              <input type="number" step="0.5" class="cls-field" data-field="soLuong" data-type="number" value="${Number(c.soLuong || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
          </div>
        `;
      } else if (this.currentZone === "v3") {
        rowInputsHtml = `
          <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:8px;">
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Số lượng</label>
              <input type="number" step="1" class="cls-field" data-field="soLuong" data-type="number" value="${Number(c.soLuong || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Hệ số</label>
              <input type="number" step="0.01" class="cls-field" data-field="heSo" data-type="number" value="${Number(c.heSo || 0.04)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
          </div>
        `;
      } else if (this.currentZone === "v4") {
        rowInputsHtml = `
          <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:8px;">
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Số đề</label>
              <input type="number" step="1" class="cls-field" data-field="soDe" data-type="number" value="${Number(c.soDe || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Hệ số</label>
              <input type="number" step="0.05" class="cls-field" data-field="heSo" data-type="number" value="${Number(c.heSo || 0.8)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
          </div>
        `;
      }

      const deleteBtnHtml = this.isLocked ? "" : `
        <div style="margin-top:8px;">
          <button type="button" onclick="window.DetailsModule.removeItem(${idx})" style="width:100%; padding:6px 10px; background:#fee2e2; color:#dc2626; border:1px solid #fecaca; border-radius:6px; cursor:pointer; font-weight:600;">
            🗑️ Xóa
          </button>
        </div>
      `;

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
          ${rowInputsHtml}
          ${deleteBtnHtml}
        </div>
      `;
    }).join("");

    bodyEl.innerHTML = headerBar + cardsHtml;
    this.bindCardInputEvents(bodyEl);
  },

  renderZone5Cards(items) {
    const disabledAttr = this.isLocked ? "disabled" : "";
    return items.map((c, idx) => {
      const quyChuan = this.calcRowQuyChuan(c, "v5");
      const cols = c.hasSummer ? 3 : 2;
      const summerInput = c.hasSummer ? `
        <div>
          <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Học kỳ Hè (Cột O)</label>
          <input type="number" step="0.5" class="cls-field" data-field="hocKyHe" data-type="number" value="${Number(c.hocKyHe || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
        </div>
      ` : "";

      return `
        <div class="class-item-card" data-idx="${idx}" style="border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; margin-bottom:10px; background:#ffffff; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; border-bottom:1px dashed #e2e8f0; padding-bottom:8px;">
            <div style="font-weight:700; color:#1a73e8; font-size:14px;">${this.escapeHtml(c.tenMon)}</div>
            <span style="font-weight:700; color:#0f766e; background:#f0fdfa; border:1px solid #99f6e4; padding:3px 10px; border-radius:6px; font-size:12.5px; white-space:nowrap;">
              Quy chuẩn: <span class="row-qc-val">${quyChuan.toFixed(2)}</span> giờ
            </span>
          </div>
          <div style="display:grid; grid-template-columns: repeat(${cols}, 1fr); gap:8px;">
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Học kỳ 1 (Cột M)</label>
              <input type="number" step="0.5" class="cls-field" data-field="hocKy1" data-type="number" value="${Number(c.hocKy1 || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            <div>
              <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Học kỳ 2 (Cột N)</label>
              <input type="number" step="0.5" class="cls-field" data-field="hocKy2" data-type="number" value="${Number(c.hocKy2 || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
            </div>
            ${summerInput}
          </div>
        </div>
      `;
    }).join("");
  },

  renderZone6Cards(items) {
    const disabledAttr = this.isLocked ? "disabled" : "";
    return items.map((c, idx) => {
      const quyChuan = this.calcRowQuyChuan(c, "v6");
      const titleEditorHtml = c.editableTitle ? `
        <div style="margin-bottom:8px;">
          <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Tên hoạt động (Dòng ${c.rowNum})</label>
          <input type="text" class="cls-field" data-field="tenMon" data-type="text" value="${this.escapeHtml(c.tenMon || "")}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
        </div>
      ` : "";

      return `
        <div class="class-item-card" data-idx="${idx}" style="border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; margin-bottom:10px; background:#ffffff; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; border-bottom:1px dashed #e2e8f0; padding-bottom:8px;">
            <div style="font-weight:700; color:#1a73e8; font-size:13.5px;">${c.stt}. ${this.escapeHtml(c.tenMon)}</div>
            <span style="font-weight:700; color:#0f766e; background:#f0fdfa; border:1px solid #99f6e4; padding:3px 10px; border-radius:6px; font-size:12.5px; white-space:nowrap;">
              Quy chuẩn: <span class="row-qc-val">${quyChuan.toFixed(2)}</span> giờ
            </span>
          </div>
          ${titleEditorHtml}
          <div>
            <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Giờ quy chuẩn (Cột N - Ô ${c.cellN})</label>
            <input type="number" step="0.5" class="cls-field" data-field="cotN" data-type="number" value="${Number(c.cotN || 0)}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
          </div>
        </div>
      `;
    }).join("");
  },

  bindCardInputEvents(containerEl) {
    containerEl.querySelectorAll(".cls-field").forEach(input => {
      const eventName = input.tagName === "SELECT" ? "change" : "input";
      input.addEventListener(eventName, (e) => {
        const card = e.target.closest(".class-item-card");
        const idx = Number(card.dataset.idx);
        const field = e.target.dataset.field;
        const fType = e.target.dataset.type;
        const val = fType === "number" ? (parseFloat(e.target.value) || 0) : e.target.value;

        const targetList = this.zonesData[this.currentZone];
        const row = targetList[idx];
        if (!row) return;

        row[field] = val;

        if (this.currentZone === "v2" && field === "soLuong") {
          row.soLuongHD = val; row.soSV = val; row.soGio = val;
        } else if (this.currentZone === "v3" && field === "soLuong") {
          row.soBaiCham = val; row.soSV = val; row.soGio = val;
        } else if (this.currentZone === "v4" && field === "soDe") {
          row.soLuong = val; row.soSV = val; row.soGio = val;
        } else if (["v2", "v3", "v4"].includes(this.currentZone) && field === "heSo") {
          row.heSoLop = val;
        } else if (this.currentZone === "v6") {
          if (field === "cotN") row.soGio = val;
          if (field === "tenMon") row.noiDung = val;
        }

        const qc = this.calcRowQuyChuan(row, this.currentZone);
        row.quyChuan = qc;

        if (this.currentZone === "v1") {
          row.heSo = Number(((parseFloat(row.heSoLop) || 1) * (parseFloat(row.heSoMon) || 1)).toFixed(4));
        } else if (this.currentZone === "v5") {
          row.soGio = qc;
        }

        const qcSpan = card.querySelector(".row-qc-val");
        if (qcSpan) qcSpan.textContent = qc.toFixed(2);

        const zoneTotal = targetList.reduce((s, item) => s + this.calcRowQuyChuan(item, this.currentZone), 0);
        const zoneTotalEl = document.getElementById("currentZoneTotalDisplay");
        if (zoneTotalEl) zoneTotalEl.textContent = `Tổng quy chuẩn vùng này: ${zoneTotal.toFixed(2)} giờ`;

        this.updateHeaderSummary();
        this.enableSaveBtn();
      });
    });
  },

  // --------------------------------------------------------------------------
  // [NHÓM 8] THÊM / XÓA DÒNG & LƯU VỀ BACKEND (saveAllChanges)
  // --------------------------------------------------------------------------
  confirmInlineAddItem() {
    if (this.isLocked || !["v1", "v2", "v3", "v4"].includes(this.currentZone)) return;

    const maChu = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSo = (document.getElementById("newZ_maSo")?.value || "").trim();
    const tenMon = (document.getElementById("newZ_tenMon")?.value || "").trim();
    const khoiLop = (document.getElementById("newZ_khoiLop")?.value || "").trim();
    const loaiLop = (document.getElementById("newZ_loaiLop")?.value || "").trim();
    const hocKy = (document.getElementById("newZ_hocKy")?.value || "1").trim();
    const soTinChi = parseFloat(document.getElementById("newZ_soTinChi")?.value || 0);

    if (this.currentZone === "v1") {
      const soSV = parseFloat(document.getElementById("newZ_soSV")?.value || 0);
      const heSoLop = parseFloat(document.getElementById("newZ_heSoLop")?.value || 1);
      const heSoMon = parseFloat(document.getElementById("newZ_heSoMon")?.value || 1);
      const soGio = parseFloat(document.getElementById("newZ_soGio")?.value || 0);

      const newItem = this.normalizeIncomingItem({
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy, soTinChi,
        soSV, heSoLop, heSoMon, soGio, syncStatus: "MATCHED_TKB"
      }, "v1");

      if (!this.isMeaningfulRow(newItem)) {
        alert("Vui lòng chọn học phần hoặc nhập số giờ giảng dạy!");
        return;
      }
      this.zonesData.v1.push(newItem);
      this.classes = this.zonesData.v1;
      this.renderCurrentZone();
      this.enableSaveBtn();
      return;
    }

    const soLuong = parseFloat(document.getElementById("newZ_soLuong")?.value || 0);
    const heSo = parseFloat(document.getElementById("newZ_heSo")?.value || (this.currentZone === "v3" ? 0.04 : (this.currentZone === "v4" ? 0.8 : 1)));
    const donViTinh = (document.getElementById("newZ_donViTinh")?.value || (this.currentZone === "v3" ? "Bài" : (this.currentZone === "v4" ? "Đề" : "Giờ"))).trim();

    const newItem = this.normalizeIncomingItem({
      maChu, maSo, tenMon, khoiLop, loaiLop, hocKy, soTinChi,
      donViTinh, soLuong, soLuongHD: soLuong, soBaiCham: soLuong, soDe: soLuong,
      heSo, quyChuan: Number((soLuong * heSo).toFixed(2)),
      syncStatus: this.currentZone === "v2" ? "MATCHED_TKB" : undefined
    }, this.currentZone);

    if (!this.isMeaningfulRow(newItem)) {
      alert("Vui lòng chọn học phần hoặc nhập số lượng!");
      return;
    }

    this.zonesData[this.currentZone].push(newItem);
    this.renderCurrentZone();
    this.enableSaveBtn();
  },

  removeItem(idx) {
    if (this.isLocked || ["v5", "v6"].includes(this.currentZone)) return;
    this.zonesData[this.currentZone].splice(idx, 1);
    if (this.currentZone === "v1") this.classes = this.zonesData.v1;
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
        return { ...item, quyChuan: this.calcRowQuyChuan(item, zKey) };
      });

      const normV5 = (this.zonesData.v5 || []).map(c => {
        const qc = this.calcRowQuyChuan(c, "v5");
        return { ...c, soGio: qc, quyChuan: qc };
      });

      const normV6 = (this.zonesData.v6 || []).map(c => {
        const qc = this.calcRowQuyChuan(c, "v6");
        return { ...c, cotN: qc, soGio: qc, quyChuan: qc };
      });

      const normalizedZones = {
        v1: normalizeList(this.zonesData.v1, "v1"),
        v2: normalizeList(this.zonesData.v2, "v2"),
        v3: normalizeList(this.zonesData.v3, "v3"),
        v4: normalizeList(this.zonesData.v4, "v4"),
        v5: normV5,
        v6: normV6
      };

      const res = await window.GasApi.call("saveTeacherDetails", {
        maGV: this.currentMaGV,
        fileUrl: this.fileUrl,
        classes: normalizedZones.v1,
        zones: normalizedZones
      });

      // Xóa nhãn "Mới từ TKB" sau khi đã lưu chốt vào file cá nhân
      ["v1", "v2"].forEach(z => {
        (this.zonesData[z] || []).forEach(item => {
          if (item.syncStatus === "NEW_FROM_TKB") item.syncStatus = "MATCHED_TKB";
        });
      });

      alert("✅ " + (res.message || "Đã lưu bảng kê thành công!"));

      if (btnSave) {
        btnSave.disabled = true;
        btnSave.className = "btn-save-disabled";
      }

      this.renderCurrentZone();

      if (window.TeachersModule && typeof window.TeachersModule.reloadTeachersList === "function") {
        window.TeachersModule.reloadTeachersList();
      }
    } catch (err) {
      console.error("❌ [LỖI LƯU BẢNG KÊ]:", err);
      alert("❌ Lỗi khi lưu: " + err.message);
      if (btnSave) {
        btnSave.disabled = false;
        btnSave.className = "btn-primary";
      }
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
