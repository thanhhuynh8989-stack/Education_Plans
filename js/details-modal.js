// ============================================================================
// js/details-modal.js - MODAL CHI TIẾT BẢNG KÊ (FIX CỘT ĐỀ THI & DROPDOWN TKB)
// ============================================================================

window.DetailsModule = {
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

  // Chuẩn hóa 1 dòng dữ liệu từ sheet TKB (bắt mọi biến thể tên cột từ backend)
  normalizeCatalogRow(r) {
    if (!r || typeof r !== "object") return null;
    if (Array.isArray(r)) {
      // Nếu backend trả mảng cột thô [A:Năm học, B:Học kỳ, C:Mã ngành, D:Mã số, E:Tên Môn học, F:Số TC, G:Khóa, H:Tên lớp, I:Mã hiệu, J:Ghi chú, K:Loại lớp...]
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

    const maChu = String(
      r.maChu ?? r.MaChu ?? r.maNganh ?? r.MaNganh ?? r.ma_chu ?? r.ma_nganh ?? r.C ?? ""
    ).trim().toUpperCase();

    const maSo = String(
      r.maSo ?? r.MaSo ?? r.soHieu ?? r.SoHieu ?? r.ma_so ?? r.D ?? ""
    ).trim();

    const tenMon = String(
      r.tenMon ?? r.TenMon ?? r.tenMonHoc ?? r.TenMonHoc ?? r.tenHocPhan ?? r.E ?? ""
    ).trim();

    const khoiLop = String(
      r.khoiLop ?? r.KhoiLop ?? r.maHieu ?? r.MaHieu ?? r.lop ?? r.I ?? ""
    ).trim();

    const loaiLop = String(
      r.loaiLop ?? r.LoaiLop ?? r.loaiHinh ?? r.K ?? ""
    ).trim();

    const hocKy = String(
      r.hocKy ?? r.HocKy ?? r.hk ?? r.B ?? ""
    ).trim();

    const soTC = parseFloat(r.soTC ?? r.SoTC ?? r.soTinChi ?? r.F) || 0;
    const soSV = parseFloat(r.soSV ?? r.soSinhVien) || 0;
    const soGio = parseFloat(r.soGio ?? r.soGioYeuCau ?? r.T) || 0;
    const heSoLop = parseFloat(r.heSoLop) || 1;
    const heSoMon = parseFloat(r.heSoMon ?? r.heSo) || 1;

    if (!maChu && !maSo && !tenMon) return null;
    return { maChu, maSo, tenMon, soTC, khoiLop, loaiLop, hocKy, soSV, soGio, heSoLop, heSoMon };
  },

  async ensureCatalogLoaded(force = false) {
    if (this.catalogList.length > 0 && !force) return this.catalogList;
    if (this.isLoadingCatalog) return this.catalogList;

    this.isLoadingCatalog = true;
    try {
      const res = await window.GasApi.call("getAllTkbClasses", {});
      let rawArr = [];
      if (Array.isArray(res)) {
        rawArr = res;
      } else if (res && typeof res === "object") {
        if (Array.isArray(res.classes)) rawArr = res.classes;
        else if (Array.isArray(res.data)) rawArr = res.data;
        else if (res.data && Array.isArray(res.data.classes)) rawArr = res.data.classes;
        else if (res.data && Array.isArray(res.data.rows)) rawArr = res.data.rows;
        else if (Array.isArray(res.rows)) rawArr = res.rows;
        else if (Array.isArray(res.list)) rawArr = res.list;
        else if (Array.isArray(res.items)) rawArr = res.items;
      }

      this.catalogList = rawArr
        .map(r => this.normalizeCatalogRow(r))
        .filter(Boolean);

      console.log(`📚 [TKB CATALOG] Đã nạp ${this.catalogList.length} dòng từ TKB.`);
    } catch (e) {
      console.error("❌ [TKB CATALOG] Lỗi tải danh mục TKB:", e);
      this.catalogList = [];
    } finally {
      this.isLoadingCatalog = false;
    }
    return this.catalogList;
  },

  // Tạo bộ 3 mục cố định cho Vùng 5
  buildDefaultV5Items(rawList = []) {
    const findMatch = (keywords) => {
      return (rawList || []).find(item => {
        const name = String(item?.tenMon || item?.tenHocPhan || item?.noiDung || "").toLowerCase();
        return keywords.some(k => name.includes(k));
      }) || {};
    };

    const coiThiRaw = findMatch(["coi thi"]);
    const sinhHoatRaw = findMatch(["sinh hoạt", "sinh hoat", "tổ bộ môn", "chuyên môn"]);
    const cvhtRaw = findMatch(["cố vấn", "co van", "cvht"]);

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
      parseV5Row(coiThiRaw, "5. Coi thi", true, 252),
      parseV5Row(sinhHoatRaw, "6. Sinh hoạt chuyên môn", false, 255),
      parseV5Row(cvhtRaw, "7. Cố vấn học tập", false, 258)
    ];
  },

  // Tạo bộ 4 mục nhỏ cố định cho Vùng 6 (Mục 8: Hoạt động khoa học - ghi vào cột N, dòng 262..265)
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
      let matched = cleanList[index] || {};
      if (index === 0) {
        matched = cleanList.find(x => /đề tài|de tai/i.test(String(x?.tenMon || x?.noiDung || ""))) || cleanList[0] || {};
      } else if (index === 1) {
        matched = cleanList.find(x => /hướng dẫn|huong dan/i.test(String(x?.tenMon || x?.noiDung || ""))) || cleanList[1] || {};
      }

      const rawTitle = String(matched.tenMon || matched.tenHocPhan || matched.noiDung || "").trim();
      const title = def.editableTitle
        ? (rawTitle || def.defaultTitle)
        : def.defaultTitle;

      const valN = parseFloat(matched.quyChuan ?? matched.cotN ?? matched.N ?? matched.soGio ?? matched.gioGiang) || 0;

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

  // Chuẩn hóa dữ liệu từng dòng từ backend theo đúng quy tắc từng vùng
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
        donViTinh,
        soLuong,
        soLuongHD: soLuong,
        soSV: soLuong,
        soGio: soLuong,
        heSo,
        heSoLop: heSo,
        heSoMon: 1,
        quyChuan
      };
    }

    if (zoneKey === "v3") {
      const candSV = parseFloat(raw.soSV) || 0;
      const candLuong = parseFloat(raw.soLuong ?? raw.soBaiCham) || 0;
      const candHsLop = parseFloat(raw.heSoLop) || 0;
      const candHsMon = parseFloat(raw.heSoMon) || 0;
      const candHs = parseFloat(raw.heSo) || 0;
      const candQc = parseFloat(raw.quyChuan) || 0;

      let soLuong = candLuong || candSV;
      let heSo = candHsMon > 0 && candHsMon < 1 ? candHsMon : (candHs > 0 && candHs < 5 ? candHs : (candHsLop > 0 && candHsLop < 5 ? candHsLop : 0.04));

      if (soLuong <= 1 && candHs >= 5) {
        soLuong = candHs;
        heSo = (candQc > 0 && soLuong > 0) ? Number((candQc / soLuong).toFixed(4)) : 0.04;
      } else if (soLuong <= 1 && candHsLop >= 5) {
        soLuong = candHsLop;
        heSo = (candQc > 0 && soLuong > 0) ? Number((candQc / soLuong).toFixed(4)) : 0.04;
      }

      const quyChuan = candQc > 0 ? Number(candQc.toFixed(2)) : Number((soLuong * heSo).toFixed(2));
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        lanThi: String(raw.lanThi ?? "1").trim(),
        donViTinh: "Bài",
        soLuong,
        soBaiCham: soLuong,
        soSV: soLuong,
        soGio: soLuong,
        heSo,
        heSoLop: heSo,
        heSoMon: 1,
        quyChuan
      };
    }

    if (zoneKey === "v4") {
      // Trên Phiếu Mẫu KL 01b (dòng 227-229):
      // Cột I = Lần (1), Cột J = Đvt (Đề), Cột K = Số lượng (trống = 0), Cột L = Hệ số (0.8), Cột M = QUI CHUẨN (0.00)
      let soDe = 0;
      if (raw.soDe !== undefined && raw.soDe !== null && raw.soDe !== "") {
        soDe = parseFloat(raw.soDe) || 0;
      } else if (raw.soLuong !== undefined && raw.soLuong !== null && raw.soLuong !== "") {
        soDe = parseFloat(raw.soLuong) || 0;
      } else if (raw.K !== undefined && raw.K !== null && raw.K !== "") {
        soDe = parseFloat(raw.K) || 0;
      } else {
        soDe = parseFloat(raw.soSV) || 0;
      }

      let heSo = parseFloat(raw.L ?? raw.heSoMon ?? raw.heSo ?? raw.heSoLop);
      if (isNaN(heSo) || heSo <= 0) heSo = 0.8;

      // Bắt đúng trường hợp backend đọc nhầm Cột I (Lần = 1) thành soSV = 1 và gán heSo = 1, quyChuan = 1
      // trong khi thực tế trên Phiếu cột K trống (Số đề = 0) và cột L = 0.8
      const isMisreadFromSheet =
        raw.soDe === undefined &&
        raw.soLuong === undefined &&
        raw.K === undefined &&
        soDe === 1 &&
        heSo === 1 &&
        (String(raw.lanThi ?? "1") === "1");

      if (isMisreadFromSheet) {
        soDe = 0;
        heSo = 0.8;
      }

      const quyChuan = Number((soDe * heSo).toFixed(2));
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        lanThi: String(raw.lanThi ?? "1").trim(),
        donViTinh: "Đề",
        soDe,
        soLuong: soDe,
        soSV: soDe,
        soGio: soDe,
        heSo,
        heSoLop: heSo,
        heSoMon: 1,
        quyChuan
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

  async openDetailsModal(maGV, hoTen) {
    this.ensureZoneTabsStructure();

    this.currentMaGV = maGV;
    this.currentHoTen = hoTen || maGV;
    this.currentZone = "v1";

    // Tải ngầm danh mục TKB song song ngay khi mở modal để dropdown Mã số sẵn sàng tức thì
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
      const rawV5 = Array.isArray(zones.v5) ? zones.v5 : (Array.isArray(zones.v58) ? zones.v58 : []);
      const rawV6 = Array.isArray(zones.v6) ? zones.v6 : (Array.isArray(zones.v8) ? zones.v8 : (Array.isArray(zones.v58) ? zones.v58 : []));

      this.zonesData = {
        v1: rawV1.map(x => this.normalizeIncomingItem(x, "v1")).filter(x => this.isMeaningfulRow(x)),
        v2: rawV2.map(x => this.normalizeIncomingItem(x, "v2")).filter(x => this.isMeaningfulRow(x)),
        v3: rawV3.map(x => this.normalizeIncomingItem(x, "v3")).filter(x => this.isMeaningfulRow(x)),
        v4: rawV4.map(x => this.normalizeIncomingItem(x, "v4")).filter(x => this.isMeaningfulRow(x)),
        v5: this.buildDefaultV5Items(rawV5),
        v6: this.buildDefaultV6Items(rawV6)
      };
      this.classes = this.zonesData.v1;

      const teacherInGrid = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
        ? window.TeachersModule.allTeachers.find(t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase())
        : null;

      this.fileUrl = res.fileUrl || (teacherInGrid && teacherInGrid.fileUrl) || "";
      this.sourceType = res.sourceType || (this.fileUrl ? "FILE_THONG_KE_COT_T" : "TKB_MASTER");
      this.sourceFileName = res.sourceFileName || (this.fileUrl ? "File thống kê cá nhân (Cột T)" : "TKB Master");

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
      v5: "Vùng 5: Coi thi, SH & CVHT",
      v6: "Vùng 6: Hoạt động khoa học"
    };
    document.querySelectorAll(".zone-tab").forEach(btn => {
      const z = btn.getAttribute("data-zone");
      if (!labels[z]) return;
      if (z === "v5" || z === "v6") {
        btn.textContent = labels[z];
      } else {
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
      const sl = parseFloat(c.soLuong ?? c.soLuongHD ?? c.soSV) || 0;
      const hs = parseFloat(c.heSo) || 1;
      return Number((sl * hs).toFixed(2));
    }

    if (zoneKey === "v3") {
      const sl = parseFloat(c.soLuong ?? c.soBaiCham ?? c.soSV) || 0;
      const hs = parseFloat(c.heSo) || 0.04;
      return Number((sl * hs).toFixed(2));
    }

    if (zoneKey === "v4") {
      const soDe = parseFloat(c.soDe ?? c.soLuong ?? c.soSV) || 0;
      const hs = parseFloat(c.heSo) || 0.8;
      return Number((soDe * hs).toFixed(2));
    }

    if (zoneKey === "v5") {
      const hk1 = parseFloat(c.hocKy1) || 0;
      const hk2 = parseFloat(c.hocKy2) || 0;
      const hkHe = c.hasSummer ? (parseFloat(c.hocKyHe) || 0) : 0;
      return Number((hk1 + hk2 + hkHe).toFixed(2));
    }

    if (zoneKey === "v6") {
      return Number((parseFloat(c.cotN ?? c.quyChuan) || 0).toFixed(2));
    }

    return 0;
  },

  calcAllZonesTotal() {
    const sumZone = (zKey) => (this.zonesData[zKey] || []).reduce((s, item) => s + this.calcRowQuyChuan(item, zKey), 0);
    return sumZone("v1") + sumZone("v2") + sumZone("v3") + sumZone("v4") + sumZone("v5") + sumZone("v6");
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

  // ==========================================================================
  // FORM THÊM DÒNG MỚI ĐỒNG BỘ CHO VÙNG 1, 2, 3, 4 (TỪ SHEET TKB)
  // ==========================================================================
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
          : "⚠️ Chưa có dữ liệu TKB";
      }
      const maChuEl = document.getElementById("newZ_maChu");
      if (maChuEl && maChuEl.value.trim()) {
        this.onNewZoneMaChuInput();
      }
    }
  },

  // Bước 1: Nhập Mã chữ -> Tự nạp TKB nếu chưa có & cập nhật dropdown Mã số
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
        statusEl.textContent = this.catalogList.length > 0
          ? `✅ TKB: ${this.catalogList.length} dòng`
          : "⚠️ Không tải được TKB";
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

  // Bước 2: Chọn Mã số -> Tự điền Tên học phần, Số TC & cập nhật dropdown Loại lớp
  onNewZoneMaSoChange() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim().toUpperCase();
    const tenMonEl = document.getElementById("newZ_tenMon");
    const soTcEl = document.getElementById("newZ_soTinChi");
    const loaiLopSel = document.getElementById("newZ_loaiLop");
    const khoiLopSel = document.getElementById("newZ_khoiLop");

    if (!maChuVal || !maSoVal) return;

    const matchedRows = this.catalogList.filter(r =>
      r.maChu === maChuVal && r.maSo.toUpperCase() === maSoVal
    );

    if (matchedRows.length > 0) {
      const first = matchedRows[0];
      if (tenMonEl) tenMonEl.value = first.tenMon || "";
      if (soTcEl) soTcEl.value = Number(first.soTC || 0);
    }

    const uniqueLoaiLop = [...new Set(matchedRows.map(r => r.loaiLop).filter(Boolean))];
    if (loaiLopSel) {
      loaiLopSel.innerHTML = `<option value="">-- Chọn Loại lớp (${uniqueLoaiLop.length}) --</option>` +
        uniqueLoaiLop.map(ll => `<option value="${this.escapeHtml(ll)}">${this.escapeHtml(ll)}</option>`).join("");
      if (uniqueLoaiLop.length === 1) {
        loaiLopSel.value = uniqueLoaiLop[0];
      }
    }

    if (khoiLopSel) khoiLopSel.innerHTML = `<option value="">-- Chọn Khối lớp --</option>`;
    this.onNewZoneLoaiLopChange();
  },

  // Bước 3: Chọn Loại lớp -> Cập nhật dropdown Khối lớp (Mã hiệu)
  onNewZoneLoaiLopChange() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim().toUpperCase();
    const loaiLopVal = (document.getElementById("newZ_loaiLop")?.value || "").trim().toUpperCase();
    const khoiLopSel = document.getElementById("newZ_khoiLop");

    if (!khoiLopSel || !maChuVal || !maSoVal) return;

    const matchedRows = this.catalogList.filter(r => {
      const okMon = r.maChu === maChuVal && r.maSo.toUpperCase() === maSoVal;
      const okLoai = !loaiLopVal || r.loaiLop.toUpperCase() === loaiLopVal;
      return okMon && okLoai;
    });

    const uniqueKhoi = [...new Set(matchedRows.map(r => r.khoiLop).filter(Boolean))];
    khoiLopSel.innerHTML = `<option value="">-- Chọn Khối lớp (${uniqueKhoi.length}) --</option>` +
      uniqueKhoi.map(kl => `<option value="${this.escapeHtml(kl)}">${this.escapeHtml(kl)}</option>`).join("");

    if (uniqueKhoi.length === 1) {
      khoiLopSel.value = uniqueKhoi[0];
      this.onNewZoneKhoiLopChange();
    }
  },

  // Bước 4: Chọn Khối lớp -> Tự cập nhật Học kỳ & gợi ý thông số Vùng 1
  onNewZoneKhoiLopChange() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim().toUpperCase();
    const loaiLopVal = (document.getElementById("newZ_loaiLop")?.value || "").trim().toUpperCase();
    const khoiLopVal = (document.getElementById("newZ_khoiLop")?.value || "").trim().toUpperCase();
    const hocKyEl = document.getElementById("newZ_hocKy");

    if (!khoiLopVal) return;

    const hit = this.catalogList.find(r =>
      r.maChu === maChuVal &&
      r.maSo.toUpperCase() === maSoVal &&
      (!loaiLopVal || r.loaiLop.toUpperCase() === loaiLopVal) &&
      r.khoiLop.toUpperCase() === khoiLopVal
    );

    if (!hit) return;

    if (hocKyEl && hit.hocKy) {
      hocKyEl.value = hit.hocKy;
    }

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

  // ==========================================================================
  // RENDER NỘI DUNG TỪNG VÙNG
  // ==========================================================================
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
      actionBtnHtml = `<button type="button" class="btn-primary" style="padding:7px 14px; font-size:13px;" onclick="window.DetailsModule.toggleInlineAddForm(true)">
        ${btnLabel}
      </button>`;
    }

    const countSuffix = ["v5", "v6"].includes(this.currentZone) ? "" : ` (${items.length} dòng)`;
    const headerBar = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:14px; padding-bottom:10px; border-bottom:1px solid #e2e8f0;">
        <div>
          <div style="font-weight:700; font-size:15px; color:#1e293b;">
            ${zoneTitles[this.currentZone] || "Danh sách mục"}${countSuffix}
          </div>
          <div style="font-size:12.5px; color:#0f766e; font-weight:600; margin-top:2px;">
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
            <div style="font-weight:700; color:#1a73e8; font-size:14px;">
              ${this.escapeHtml(c.tenMon)}
            </div>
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
      const titleEditorHtml = c.editableTitle
        ? `
          <div style="margin-bottom:8px;">
            <label style="font-size:11px; color:#64748b; display:block; margin-bottom:2px;">Tên hoạt động (Dòng ${c.rowNum})</label>
            <input type="text" class="cls-field" data-field="tenMon" data-type="text" value="${this.escapeHtml(c.tenMon || "")}" ${disabledAttr} style="width:100%; padding:6px 8px; border:1px solid #cbd5e1; border-radius:6px;" />
          </div>
        `
        : "";

      return `
        <div class="class-item-card" data-idx="${idx}" style="border:1px solid #cbd5e1; border-radius:10px; padding:12px 14px; margin-bottom:10px; background:#ffffff; box-shadow:0 1px 2px rgba(0,0,0,0.04);">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px; border-bottom:1px dashed #e2e8f0; padding-bottom:8px;">
            <div style="font-weight:700; color:#1a73e8; font-size:13.5px;">
              ${c.stt}. ${this.escapeHtml(c.tenMon)}
            </div>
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
          row.soLuongHD = val;
          row.soSV = val;
          row.soGio = val;
        } else if (this.currentZone === "v3" && field === "soLuong") {
          row.soBaiCham = val;
          row.soSV = val;
          row.soGio = val;
        } else if (this.currentZone === "v4" && field === "soDe") {
          row.soLuong = val;
          row.soSV = val;
          row.soGio = val;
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
        this.updateHeaderSummary();
        this.enableSaveBtn();
      });
    });
  },

  confirmInlineAddItem() {
    if (this.isLocked) return;
    if (!["v1", "v2", "v3", "v4"].includes(this.currentZone)) return;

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
        soSV, heSoLop, heSoMon, soGio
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

    const rawObj = {
      maChu, maSo, tenMon, khoiLop, loaiLop, hocKy, soTinChi,
      donViTinh,
      soLuong,
      soLuongHD: soLuong,
      soBaiCham: soLuong,
      soDe: soLuong,
      heSo,
      quyChuan: Number((soLuong * heSo).toFixed(2))
    };

    const newItem = this.normalizeIncomingItem(rawObj, this.currentZone);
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
    if (this.currentZone === "v1") {
      this.classes = this.zonesData.v1;
    }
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
        v6: normV6,
        v8: normV6,
        v58: [...normV5, ...normV6]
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