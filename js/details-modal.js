// ============================================================================
// js/details-modal.js - MODAL CHI TIẾT BẢNG KÊ GIẢNG VIÊN (MẪU KL 01a - DTU)
// ============================================================================

window.DetailsModule = {
  // --------------------------------------------------------------------------
  // [NHÓM 1] STATE QUẢN LÝ TRẠNG THÁI MODAL
  // --------------------------------------------------------------------------
  currentMaGV: null,
  currentHoTen: "",
  currentTeacherInfo: null,
  isLocked: false,
  isMasterLocked: false,
  isIndividualLocked: false,
  hasUnsavedChanges: false,
  classes: [],
  zonesData: {
    v1: [],
    v2: [],
    v3: [],
    v4: [],
    v5: [],
    v6: []
  },
  initialTkbSnapshot: {
    v1: [],
    v2: []
  },
  currentZone: "v1",
  zoneSemesterFilter: "all",
  zoneSearchQuery: "",
  sourceType: "",
  sourceFileName: "",
  fileUrl: "",
  catalogList: [],
  isLoadingCatalog: false,
  specialRules: [],
  specialRulesMap: {},
  specialRulesLoaded: false,
  isLoadingSpecialRules: false,
  _modalBound: false,

  V2_UNITS: ["SV", "Giờ", "Ngày", "Buổi", "Bài"],

  init() {
    if (this._modalBound) return;
    this._modalBound = true;

    const modal = document.getElementById("detailsModal");
    if (modal) {
      // Bảo vệ thay đổi chưa lưu khi người dùng nhấn Esc
      modal.addEventListener("cancel", (e) => {
        if (this.hasUnsavedChanges && !this.isLocked) {
          if (!confirm("Bạn có thay đổi chưa lưu trong bảng kê. Bạn vẫn muốn đóng?")) {
            e.preventDefault();
            return;
          }
          this.hasUnsavedChanges = false;
        }
      });
    }
  },

  escapeHtml(str) {
    return window.AppUtils ? window.AppUtils.escapeHtml(str) : String(str || "");
  },

  parseNum(val, fallback = 0) {
    if (window.AppUtils && typeof window.AppUtils.parseDecimalInput === "function") {
      return window.AppUtils.parseDecimalInput(val, fallback);
    }
    if (window.AppUtils && typeof window.AppUtils.parseNumber === "function") {
      return window.AppUtils.parseNumber(val, fallback);
    }
    const n = parseFloat(String(val ?? "").replace(/,/g, "."));
    return Number.isFinite(n) ? n : fallback;
  },

  parseTotalNum(val, fallback = 0) {
    return window.AppUtils && typeof window.AppUtils.parseNumber === "function"
      ? window.AppUtils.parseNumber(val, fallback)
      : this.parseNum(val, fallback);
  },

  normalizeDecimalFieldEl(el, minVal = 0, fallbackVal = 0, isInt = false) {
    if (!el) return;
    let num = this.parseNum(el.value, fallbackVal);
    if (!Number.isFinite(num) || num < minVal) num = Math.max(minVal, fallbackVal);
    if (isInt) num = Math.round(num);
    el.value = window.AppUtils && typeof window.AppUtils.formatDecimalInput === "function"
      ? window.AppUtils.formatDecimalInput(num, String(fallbackVal), isInt ? 0 : 4)
      : String(num);
  },

  roundNum(val, decimals = 2) {
    return window.AppUtils ? window.AppUtils.roundNumber(val, decimals) : Number((parseFloat(val) || 0).toFixed(decimals));
  },

  // --------------------------------------------------------------------------
  // [NHÓM 2] NẠP & CHUẨN HÓA DANH MỤC TKB CHO FORM THÊM MỚI
  // --------------------------------------------------------------------------
  normalizeCatalogRow(r) {
    if (!r || typeof r !== "object") return null;
    if (Array.isArray(r)) {
      return {
        hocKy: String(r[1] ?? "").trim(),
        maChu: String(r[2] ?? "").trim().toUpperCase(),
        maSo: String(r[3] ?? "").trim(),
        tenMon: String(r[4] ?? "").trim(),
        soTC: this.parseNum(r[5], 0),
        khoiLop: String(r[8] ?? r[6] ?? "").trim(),
        loaiLop: String(r[10] ?? "").trim(),
        soSV: this.parseNum(r[18], 0),
        soGio: this.parseNum(r[19], 0),
        heSoLop: window.AppUtils ? window.AppUtils.calcClassSizeFactor(r[18]) : 1,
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
    const soSV = this.parseNum(r.soSV ?? r.soSinhVien ?? r.Z, 0);
    const heSoLop = window.AppUtils ? window.AppUtils.calcClassSizeFactor(soSV) : 1;

    return {
      maChu,
      maSo,
      tenMon,
      soTC: this.parseNum(r.soTC ?? r.SoTC ?? r.soTinChi ?? r.F, 0),
      khoiLop,
      loaiLop,
      hocKy,
      soSV,
      soGio: this.parseNum(r.soGio ?? r.soGioYeuCau ?? r.T, 0),
      heSoLop,
      heSoMon: this.parseNum(r.heSoMon ?? r.heSo, 1) || 1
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
    } catch (e) {
      console.error("❌ [TKB CATALOG] Lỗi tải TKB:", e);
      this.catalogList = [];
    } finally {
      this.isLoadingCatalog = false;
    }
    return this.catalogList;
  },

  setSpecialRules(rulesList = []) {
    if (!window.AppUtils) return;
    const normList = (Array.isArray(rulesList) ? rulesList : []).map(r => window.AppUtils.normalizeSpecialRule(r));
    this.specialRules = normList;
    this.specialRulesMap = window.AppUtils.buildSpecialRulesMap(normList);
    this.specialRulesLoaded = true;
  },

  async ensureSpecialRulesLoaded(force = false) {
    if (this.specialRulesLoaded && !force) return this.specialRules;
    if (this.isLoadingSpecialRules) return this.specialRules;
    if (!force && window.CoursesModule && window.CoursesModule.specialRulesLoaded && Array.isArray(window.CoursesModule.specialRules)) {
      this.setSpecialRules(window.CoursesModule.specialRules);
      return this.specialRules;
    }

    this.isLoadingSpecialRules = true;
    try {
      const res = await window.GasApi.call("getSpecialCourseRules", {});
      if (res && res.success) {
        const rawList = Array.isArray(res.rules) ? res.rules : (Array.isArray(res.data) ? res.data : []);
        this.setSpecialRules(rawList);
      }
    } catch (e) {
      console.warn("⚠️ Chưa nạp được quy tắc hệ số đặc biệt:", e);
    } finally {
      this.isLoadingSpecialRules = false;
    }
    return this.specialRules;
  },

  findSpecialRule(item) {
    if (!item || !window.AppUtils) return null;
    const key = window.AppUtils.makeSpecialRuleKey(item.maChu, item.maSo, item.loaiLop);
    return key ? (this.specialRulesMap[key] || null) : null;
  },

  canEditCourseFactor() {
    if (window.AuthModule && typeof window.AuthModule.canEditCourseFactor === "function") {
      return window.AuthModule.canEditCourseFactor();
    }
    const u = (window.AuthModule && window.AuthModule.currentUser) || {};
    return Boolean(u.isAdmin || u.isManager);
  },

  reapplySpecialRuleToV2(origIdx) {
    if (this.isLocked || this.currentZone !== "v2") return;
    const row = (this.zonesData.v2 || [])[origIdx];
    if (!row) return;
    const rule = this.findSpecialRule(row);
    if (!rule) return;

    const svVal = Math.max(0, Math.round(this.parseNum(row.soSVThucTe ?? (row.donViTinh === "SV" ? row.soLuong : row.soSV), 0)));
    const evalRes = window.AppUtils.evaluateSpecialCourseRule(rule, svVal, row.soGioDinhMuc || rule.vuotSoGio);
    if (!evalRes) return;

    row.factorOverrideApproved = false;
    row.soSVThucTe = svVal;
    row.donViTinh = evalRes.donViTinh;
    row.soLuong = evalRes.soLuong;
    row.soLuongHD = evalRes.soLuong;
    row.soSV = evalRes.donViTinh === "SV" ? evalRes.soLuong : svVal;
    row.soGio = evalRes.donViTinh === "Giờ" ? evalRes.soLuong : 0;
    row.heSo = evalRes.heSo;
    row.heSoLop = evalRes.heSo;
    row.quyChuan = evalRes.quyChuan;
    row._edited = true;

    this.enableSaveBtn();
    this.renderCurrentZone();
    window.AppUtils.toast(`📐 Đã áp lại quy tắc ${rule.khoa || "Khoa"} cho ${rule.maGhep}: ${evalRes.donViTinh} (${evalRes.soLuong} × ${evalRes.heSo} = ${evalRes.quyChuan.toFixed(2)} giờ).`, "info", 4200);
  },

  // --------------------------------------------------------------------------
  // [NHÓM 3] CHUẨN HÓA DỮ LIỆU TỪNG VÙNG (V1 -> V6) THEO MẪU KL 01a
  // --------------------------------------------------------------------------
  buildDefaultV5Items(rawList = []) {
    const findMatch = (keywords) => (rawList || []).find(item => {
      const name = String(item?.tenMon || item?.tenHocPhan || item?.noiDung || "").toLowerCase();
      return keywords.some(k => name.includes(k));
    }) || {};

    const parseV5Row = (raw, fixedTitle, hasSummer, rowNum) => {
      const hk1 = this.parseNum(raw.hocKy1 ?? raw.hk1 ?? raw.M, 0);
      const hk2 = this.parseNum(raw.hocKy2 ?? raw.hk2 ?? raw.N, 0);
      const hkHe = hasSummer ? this.parseNum(raw.hocKyHe ?? raw.hkHe ?? raw.O, 0) : 0;
      const fallbackQc = this.parseNum(raw.quyChuan, 0);
      const finalHk1 = (hk1 === 0 && hk2 === 0 && hkHe === 0 && fallbackQc > 0) ? fallbackQc : hk1;
      const quyChuan = this.roundNum(finalHk1 + hk2 + hkHe, 2);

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
      parseV5Row(findMatch(["sinh hoạt", "sinh hoat", "tổ bộ môn", "chuyên môn"]), "6. Sinh hoạt khoa, tổ bộ môn", false, 255),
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
      { stt: 3, defaultTitle: "Hoạt động khác (ghi rõ nếu được qui chuẩn theo qui định)", editableTitle: true, rowNum: 264, cellN: "N264" },
      { stt: 4, defaultTitle: "Hoạt động khác 2", editableTitle: true, rowNum: 265, cellN: "N265" }
    ];

    return defaults.map((def, index) => {
      const matched = cleanList[index] || {};
      const rawTitle = String(matched.tenMon || matched.tenHocPhan || matched.noiDung || "").trim();
      const title = def.editableTitle ? (rawTitle || def.defaultTitle) : def.defaultTitle;
      const valN = this.roundNum(this.parseNum(matched.quyChuan ?? matched.cotN ?? matched.N ?? matched.soGio, 0), 2);

      return {
        ...matched,
        stt: def.stt,
        rowNum: def.rowNum,
        cellN: def.cellN,
        editableTitle: def.editableTitle,
        tenMon: title,
        noiDung: title,
        cotN: valN,
        soGio: valN,
        heSoLop: 1,
        heSoMon: 1,
        heSo: 1,
        quyChuan: valN
      };
    });
  },

  normalizeV2Unit(rawDvt) {
    const clean = String(rawDvt ?? "").trim();
    if (!clean) return "SV";
    const norm = window.AppUtils ? window.AppUtils.normalizeVietnamese(clean) : clean.toLowerCase();
    if (norm === "sv" || norm.includes("sinh vien")) return "SV";
    if (norm === "gio" || norm.includes("hour")) return "Giờ";
    if (norm === "ngay") return "Ngày";
    if (norm === "buoi") return "Buổi";
    if (norm === "bai") return "Bài";
    return clean;
  },

  normalizeSemesterForSheet(rawHk) {
    const raw = String(rawHk ?? "").trim();
    if (!raw) return "";
    const semKey = window.AppUtils && typeof window.AppUtils.normalizeSemesterKey === "function"
      ? window.AppUtils.normalizeSemesterKey(raw)
      : "";
    if (semKey === "hkHe") return "HÈ";
    if (semKey === "hk2") return "2";
    if (semKey === "hk1") return "1";
    const upper = raw.toUpperCase();
    if (upper.includes("HÈ") || upper === "HE" || upper === "3") return "HÈ";
    if (upper === "2" || upper.includes("II")) return "2";
    return "1";
  },

  getTkbClassKey(item) {
    if (!item || typeof item !== "object") return "";
    const hk = this.normalizeSemesterForSheet(item.hocKy).toUpperCase();
    const maChu = String(item.maChu ?? item.maMon ?? "").trim().toUpperCase();
    const maSo = String(item.maSo ?? item.soHieu ?? "").trim().toUpperCase();
    const khoiLop = String(item.khoiLop ?? "").trim().toUpperCase();
    const loaiLop = String(item.loaiLop ?? item.loaiHinh ?? "").trim().toUpperCase();
    if (!maChu && !maSo) return "";
    return `${hk}|${maChu}|${maSo}|${khoiLop}|${loaiLop}`;
  },

  isInTkbCatalog(item) {
    if (!item || !Array.isArray(this.catalogList) || this.catalogList.length === 0) return false;
    const targetKey = this.getTkbClassKey(item);
    if (!targetKey) return false;
    const maChu = String(item.maChu || "").trim().toUpperCase();
    const maSo = String(item.maSo || "").trim().toUpperCase();
    const khoiLop = String(item.khoiLop || "").trim().toUpperCase();
    return this.catalogList.some(cat => {
      if (this.getTkbClassKey(cat) === targetKey) return true;
      return Boolean(
        maChu && maSo && khoiLop &&
        String(cat.maChu || "").trim().toUpperCase() === maChu &&
        String(cat.maSo || "").trim().toUpperCase() === maSo &&
        String(cat.khoiLop || "").trim().toUpperCase() === khoiLop
      );
    });
  },

  serializeTkbItemSummary(item, zoneKey) {
    return {
      key: this.getTkbClassKey(item),
      hocKy: this.normalizeSemesterForSheet(item.hocKy),
      maChu: String(item.maChu || "").trim().toUpperCase(),
      maSo: String(item.maSo || "").trim(),
      tenMon: String(item.tenMon || "").trim(),
      khoiLop: String(item.khoiLop || "").trim(),
      loaiLop: String(item.loaiLop || "").trim().toUpperCase(),
      soSV: zoneKey === "v1" ? this.parseNum(item.soSV, 0) : this.parseNum(item.soLuong ?? item.soSV, 0),
      soGio: zoneKey === "v1" ? this.parseNum(item.soGio, 0) : 0,
      soTinChi: zoneKey === "v2" ? this.parseNum(item.soTinChi ?? item.soTC, 0) : 0,
      heSoMon: zoneKey === "v1" ? (this.parseNum(item.heSoMon, 1) || 1) : (this.parseNum(item.heSo, 1) || 1)
    };
  },

  captureTkbSnapshot() {
    this.initialTkbSnapshot = {
      v1: (this.zonesData.v1 || []).map(item => this.serializeTkbItemSummary(item, "v1")),
      v2: (this.zonesData.v2 || []).map(item => this.serializeTkbItemSummary(item, "v2"))
    };
  },

  computeTkbSyncDiff(nextV1 = this.zonesData.v1, nextV2 = this.zonesData.v2) {
    const diffZone = (origList, currList, zoneKey) => {
      const origBuckets = new Map();
      (origList || []).forEach(orig => {
        if (!orig || !orig.key) return;
        if (!origBuckets.has(orig.key)) origBuckets.set(orig.key, []);
        origBuckets.get(orig.key).push(orig);
      });

      const added = [];
      const updated = [];
      const deleted = [];

      (currList || []).forEach(rawItem => {
        const curr = this.serializeTkbItemSummary(rawItem, zoneKey);
        if (!curr.key) return;
        const bucket = origBuckets.get(curr.key);
        if (bucket && bucket.length > 0) {
          const prev = bucket.shift();
          const changed =
            prev.soSV !== curr.soSV ||
            prev.soGio !== curr.soGio ||
            prev.soTinChi !== curr.soTinChi ||
            Math.abs(prev.heSoMon - curr.heSoMon) > 0.0001;
          if (changed) {
            updated.push({ ...curr, previous: prev });
          }
        } else {
          added.push(curr);
        }
      });

      origBuckets.forEach(remaining => {
        remaining.forEach(prev => deleted.push(prev));
      });

      return { added, updated, deleted };
    };

    const v1 = diffZone(this.initialTkbSnapshot.v1, nextV1, "v1");
    const v2 = diffZone(this.initialTkbSnapshot.v2, nextV2, "v2");
    return {
      v1,
      v2,
      totalAdded: v1.added.length + v2.added.length,
      totalUpdated: v1.updated.length + v2.updated.length,
      totalDeleted: v1.deleted.length + v2.deleted.length
    };
  },

  normalizeIncomingItem(raw, zoneKey) {
    if (!raw || typeof raw !== "object") return null;

    const maChu = String(raw.maChu ?? raw.maMon ?? "").trim();
    const maSo = String(raw.maSo ?? raw.soHieu ?? "").trim();
    const tenMon = String(raw.tenMon ?? raw.tenHocPhan ?? raw.noiDung ?? "").trim();
    const khoiLop = String(raw.khoiLop ?? "").trim();
    const loaiLop = String(raw.loaiLop ?? raw.loaiHinh ?? "").trim();
    const hocKy = this.normalizeSemesterForSheet(raw.hocKy);

    if (zoneKey === "v1") {
      const soSV = this.parseNum(raw.soSV ?? raw.soSinhVien, 0);
      const formulaHsl = window.AppUtils ? window.AppUtils.calcClassSizeFactor(soSV) : 1;
      const heSoLop = soSV > 0 ? formulaHsl : (this.parseNum(raw.heSoLop, 1) || 1);
      const heSoMon = this.parseNum(raw.heSoMon, 1) || 1;
      const soGio = this.parseNum(raw.soGio ?? raw.soGioGiangDay ?? raw.gioGiang, 0);
      const calcQc = this.roundNum(soGio * heSoLop * heSoMon, 2);
      const rawQc = this.parseNum(raw.quyChuan, 0);
      const useFallbackQc = !raw._edited && soGio === 0 && rawQc > 0;
      const quyChuan = useFallbackQc ? this.roundNum(rawQc, 2) : calcQc;

      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        soSV, heSoLop, heSoMon, soGio,
        heSo: this.roundNum(heSoLop * heSoMon, 4),
        quyChuan,
        factorOverrideApproved: Boolean(raw.factorOverrideApproved),
        _fallbackQc: useFallbackQc ? quyChuan : 0
      };
    }

    if (zoneKey === "v2") {
      const donViTinh = this.normalizeV2Unit(raw.donViTinh ?? raw.donViTinhGioHD ?? raw.dvt);
      const soTinChi = this.parseNum(raw.soTinChi ?? raw.soTC ?? raw.SoTC, 0);
      const soLuong = this.parseNum(raw.soLuong ?? raw.soLuongHD ?? raw.soSV ?? raw.soGio, 0);
      let heSo = this.parseNum(raw.heSo ?? raw.heSoTrungBinh ?? raw.heSoLop, 1);
      if (heSo <= 0) heSo = 1;

      const rawSvThucTe = raw.soSVThucTe !== undefined && raw.soSVThucTe !== null && raw.soSVThucTe !== ""
        ? Math.round(this.parseNum(raw.soSVThucTe, 0))
        : (donViTinh === "SV"
            ? Math.round(soLuong)
            : (raw.soSV !== undefined && raw.soSV !== null && raw.soSV !== "" ? Math.round(this.parseNum(raw.soSV, 0)) : 0));
      const soGioDinhMuc = this.parseNum(
        raw.soGioDinhMuc ?? raw.soGioYeuCau ?? (donViTinh === "Giờ" ? soLuong : 0),
        0
      );

      const calcQc = this.roundNum(soLuong * heSo, 2);
      const rawQc = this.parseNum(raw.quyChuan, 0);
      const useFallbackQc = !raw._edited && soLuong === 0 && rawQc > 0;
      const quyChuan = useFallbackQc ? this.roundNum(rawQc, 2) : calcQc;

      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        soTinChi, soTC: soTinChi,
        donViTinh, soLuong, soLuongHD: soLuong,
        soSV: rawSvThucTe > 0 ? rawSvThucTe : soLuong,
        soSVThucTe: rawSvThucTe,
        soGioDinhMuc,
        soGio: donViTinh === "Giờ" ? soLuong : soGioDinhMuc,
        heSo, heSoLop: heSo, heSoMon: 1, quyChuan,
        factorOverrideApproved: Boolean(raw.factorOverrideApproved),
        _fallbackQc: useFallbackQc ? quyChuan : 0
      };
    }

    if (zoneKey === "v3") {
      const soLuong = this.parseNum(raw.soLuong ?? raw.soBaiCham ?? raw.soSV, 0);
      let heSo = this.parseNum(raw.heSo ?? raw.heSoMon ?? raw.heSoLop, 0.04);
      if (heSo <= 0) heSo = 0.04;
      const quyChuan = this.roundNum(soLuong * heSo, 2);

      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        lanThi: String(raw.lanThi ?? "1").trim() || "1",
        donViTinh: "Bài",
        soLuong, soBaiCham: soLuong, soSV: soLuong, soGio: soLuong,
        heSo, heSoLop: heSo, heSoMon: 1, quyChuan
      };
    }

    if (zoneKey === "v4") {
      let soDe = 0;
      if (raw.soDe !== undefined && raw.soDe !== null && raw.soDe !== "") soDe = this.parseNum(raw.soDe, 0);
      else if (raw.soLuong !== undefined && raw.soLuong !== null && raw.soLuong !== "") soDe = this.parseNum(raw.soLuong, 0);
      else soDe = this.parseNum(raw.soSV, 0);

      let heSo = this.parseNum(raw.heSo ?? raw.heSoMon ?? raw.heSoLop, 0.8);
      if (heSo <= 0) heSo = 0.8;

      if (raw.soDe === undefined && raw.soLuong === undefined && soDe === 1 && heSo === 1) {
        soDe = 0;
        heSo = 0.8;
      }

      const quyChuan = this.roundNum(soDe * heSo, 2);
      return {
        ...raw,
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy,
        lanThi: String(raw.lanThi ?? "1").trim() || "1",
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
    const hasNum = this.parseNum(item.soSV, 0) > 0 ||
                   this.parseNum(item.soLuong, 0) > 0 ||
                   this.parseNum(item.soDe, 0) > 0 ||
                   this.parseNum(item.soGio ?? item.gioGiang, 0) > 0 ||
                   this.parseNum(item.quyChuan, 0) > 0;
    return hasText || hasNum;
  },

  parseBool(val) {
    if (window.AppUtils && typeof window.AppUtils.parseBoolean === "function") {
      return window.AppUtils.parseBoolean(val);
    }
    return val === true || String(val).trim().toUpperCase() === "TRUE" || String(val).trim().toUpperCase() === "LOCK";
  },

  applyLockState({ detailsRes = null, teacherInfo = null, masterLocked = false } = {}) {
    const isMaster =
      this.parseBool(masterLocked) ||
      this.parseBool(detailsRes && (detailsRes.isMasterLocked ?? detailsRes.masterLocked));

    const isIndiv =
      this.parseBool(detailsRes && (detailsRes.isLocked ?? detailsRes.locked ?? detailsRes.isTeacherLocked)) ||
      this.parseBool(teacherInfo && (teacherInfo.isLocked ?? teacherInfo.locked ?? teacherInfo.isTeacherLocked));

    this.isMasterLocked = isMaster;
    this.isIndividualLocked = isIndiv;
    this.isLocked = isMaster || isIndiv;

    if (this.isLocked) {
      this.hasUnsavedChanges = false;
      this.setSaveButtonState(false);
    } else {
      this.setSaveButtonState(this.hasUnsavedChanges);
    }
    return this.isLocked;
  },

  syncLockStateFromGlobal() {
    const modal = document.getElementById("detailsModal");
    if (!modal || !modal.open || !this.currentMaGV) return;

    const teacherInfo = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
      ? window.TeachersModule.allTeachers.find(t => String(t.maGV).toUpperCase() === String(this.currentMaGV).toUpperCase())
      : this.currentTeacherInfo;

    if (teacherInfo) this.currentTeacherInfo = teacherInfo;
    const masterLocked = Boolean(window.TeachersModule && window.TeachersModule.globalIsMasterLocked);

    const prevLocked = this.isLocked;
    const prevMaster = this.isMasterLocked;
    const prevIndiv = this.isIndividualLocked;

    this.applyLockState({ teacherInfo, masterLocked });

    if (prevLocked !== this.isLocked || prevMaster !== this.isMasterLocked || prevIndiv !== this.isIndividualLocked) {
      this.renderCurrentZone();
    }
  },

  async fetchLiveLockStatus(maGV) {
    const fallbackMaster = Boolean(window.TeachersModule && window.TeachersModule.globalIsMasterLocked);
    const cachedTeacher = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
      ? window.TeachersModule.allTeachers.find(t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase())
      : this.currentTeacherInfo;
    const fallbackIndiv = this.parseBool(cachedTeacher && (cachedTeacher.isLocked ?? cachedTeacher.locked));

    const [masterRes, teachersRes] = await Promise.all([
      window.GasApi.call("getMasterLockStatus", {}).catch(() => null),
      window.GasApi.call("getAccessibleTeachers", {}).catch(() => null)
    ]);

    let masterLocked = fallbackMaster;
    let masterOk = false;
    if (masterRes && masterRes.success) {
      masterOk = true;
      masterLocked = this.parseBool(masterRes.isLocked);
      if (window.TeachersModule && typeof window.TeachersModule.updateMasterLockUI === "function") {
        // Cập nhật trạng thái toàn cục (tránh re-render vòng lặp trước khi modal tự render)
        window.TeachersModule.globalIsMasterLocked = masterLocked;
        const banner = document.getElementById("masterLockBanner");
        if (banner) banner.hidden = !masterLocked;
      }
    }

    let freshTeacher = cachedTeacher || null;
    let individualLocked = fallbackIndiv;
    let teacherOk = false;
    if (teachersRes && teachersRes.success) {
      const list = teachersRes.teachers || teachersRes.data || [];
      const found = list.find(t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase());
      if (found) {
        teacherOk = true;
        individualLocked = this.parseBool(found.isLocked ?? found.locked ?? found.isTeacherLocked);
        freshTeacher = { ...found, isLocked: individualLocked };
        if (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers)) {
          const idx = window.TeachersModule.allTeachers.findIndex(
            t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase()
          );
          if (idx !== -1) {
            window.TeachersModule.allTeachers[idx] = {
              ...window.TeachersModule.allTeachers[idx],
              isLocked: individualLocked
            };
          }
        }
      }
    }

    return {
      masterLocked,
      individualLocked,
      teacherInfo: freshTeacher,
      masterOk,
      teacherOk
    };
  },

  // --------------------------------------------------------------------------
  // [NHÓM 4] MỞ / ĐÓNG MODAL & TẢI DỮ LIỆU TỪ BACKEND
  // --------------------------------------------------------------------------
  async openDetailsModal(maGV, hoTen) {
    this.init();
    this.currentMaGV = maGV;
    this.currentHoTen = hoTen || maGV;
    this.currentZone = "v1";
    this.zoneSemesterFilter = "all";
    this.zoneSearchQuery = "";
    this.hasUnsavedChanges = false;
    this._isSaving = false;
    this.isLocked = false;
    this.isMasterLocked = false;
    this.isIndividualLocked = false;

    this.currentTeacherInfo = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
      ? window.TeachersModule.allTeachers.find(t => String(t.maGV).toUpperCase() === String(maGV).toUpperCase())
      : null;

    // Nạp trước TKB song song để gợi ý Mã chữ / Mã số sẵn sàng ngay
    this.ensureCatalogLoaded();

    const modal = document.getElementById("detailsModal");
    const titleEl = document.getElementById("modalTeacherTitle");
    const subEl = document.getElementById("modalTeacherSub");
    const bodyEl = document.getElementById("modalZonesBody");
    if (!modal) return;

    this.syncZoneTabsUI("v1");
    this.setSaveButtonState(false);

    if (!modal.open) {
      modal.showModal();
    }
    if (titleEl) titleEl.textContent = `Chi tiết Bảng kê: [${maGV}] ${this.currentHoTen}`;
    if (subEl) subEl.textContent = "⏳ Đang tải dữ liệu bảng kê...";
    if (bodyEl) bodyEl.innerHTML = `<div class="loading-placeholder">⏳ Đang tải dữ liệu bảng kê...</div>`;

    try {
      // getTeacherDetails từ backend đã trả kèm trạng thái isLocked, isIndividualLocked, isMasterLocked mới nhất
      // -> chỉ gọi 1 request chính + nạp cache quy tắc đặc biệt (nếu chưa nạp), tránh bắn thừa 2 request đọc DS_GV!
      const [rawRes] = await Promise.all([
        window.GasApi.call("getTeacherDetails", { maGV }),
        this.ensureSpecialRulesLoaded()
      ]);

      const globalMasterLocked = Boolean(window.TeachersModule && window.TeachersModule.globalIsMasterLocked);

      if (rawRes && rawRes.success === false) {
        if (this.parseBool(rawRes.isLocked) || this.parseBool(rawRes.isMasterLocked)) {
          this.applyLockState({
            detailsRes: rawRes,
            teacherInfo: this.currentTeacherInfo,
            masterLocked: this.parseBool(rawRes.isMasterLocked) || globalMasterLocked
          });
          if (subEl) subEl.textContent = "🔒 Bảng kê hiện đang bị KHÓA";
          if (bodyEl) {
            bodyEl.innerHTML = `<div class="modal-lock-banner" role="alert">🔒 ${this.escapeHtml(rawRes.message || "Bảng kê hiện đang ở trạng thái KHÓA.")}</div>`;
          }
          return;
        }
        throw new Error(rawRes.message || "Không thể tải bảng kê từ máy chủ");
      }

      const res = (rawRes && rawRes.data && typeof rawRes.data === "object" && !Array.isArray(rawRes.data))
        ? { ...rawRes, ...rawRes.data }
        : (rawRes || {});

      if (res.isMasterLocked !== undefined && window.TeachersModule && typeof window.TeachersModule.updateMasterLockUI === "function") {
        window.TeachersModule.updateMasterLockUI(res.isMasterLocked);
      }

      // Gộp toàn bộ nguồn khóa: getTeacherDetails (CONFIG!B24 + CONFIG!O + DS_GV!Z) + cache toàn cục
      this.applyLockState({
        detailsRes: res,
        teacherInfo: this.currentTeacherInfo,
        masterLocked: this.parseBool(res.isMasterLocked) || globalMasterLocked
      });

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
      this.captureTkbSnapshot();

      this.fileUrl = res.fileUrl || (this.currentTeacherInfo && this.currentTeacherInfo.fileUrl) || "";
      this.sourceType = res.sourceType || (this.fileUrl ? "FILE_THONG_KE_COT_T" : "TKB_MASTER");
      this.sourceFileName = res.sourceFileName || (this.fileUrl ? "File thống kê cá nhân" : "TKB Master");

      const hasNewFromTkb = [...this.zonesData.v1, ...this.zonesData.v2].some(x => x.syncStatus === "NEW_FROM_TKB");
      if (hasNewFromTkb && !this.isLocked) {
        this.enableSaveBtn();
      }

      this.updateZoneTabBadges();
      this.updateHeaderSummary();
      this.renderCurrentZone();
    } catch (err) {
      console.error("❌ [LỖI TẢI BẢNG KÊ]:", err);
      if (subEl) subEl.textContent = "❌ Không thể tải dữ liệu bảng kê";
      if (bodyEl) {
        const safeMa = this.escapeHtml(maGV).replace(/'/g, "\\'");
        const safeName = this.escapeHtml(this.currentHoTen).replace(/'/g, "\\'");
        bodyEl.innerHTML = `
          <div class="error-state-box">
            <div style="margin-bottom:10px;">❌ Lỗi tải bảng kê: ${this.escapeHtml(err.message)}</div>
            <button type="button" class="btn-primary btn-sm" onclick="window.DetailsModule.openDetailsModal('${safeMa}', '${safeName}')">
              🔄 Thử lại ngay
            </button>
          </div>
        `;
      }
    }
  },

  requestCloseModal() {
    const modal = document.getElementById("detailsModal");
    if (!modal || !modal.open) return;
    if (this.hasUnsavedChanges && !this.isLocked) {
      if (!confirm("Bạn có thay đổi chưa lưu trong bảng kê. Bạn vẫn muốn đóng?")) return;
    }
    this.hasUnsavedChanges = false;
    modal.close();
  },

  closeModal() {
    this.requestCloseModal();
  },

  syncZoneTabsUI(zoneKey) {
    document.querySelectorAll(".zone-tab").forEach(btn => {
      const isActive = btn.getAttribute("data-zone") === zoneKey;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });
  },

  switchZone(zoneKey) {
    this.currentZone = zoneKey;
    this.zoneSemesterFilter = "all";
    this.zoneSearchQuery = "";
    this.syncZoneTabsUI(zoneKey);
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

  setSaveButtonState(enabled) {
    const btnSave = document.getElementById("btnSaveDetails");
    if (!btnSave) return;
    if (this._isSaving) {
      btnSave.disabled = true;
      btnSave.className = "btn-save-disabled";
      btnSave.textContent = "⏳ Đang lưu...";
      return;
    }
    const effectiveEnabled = Boolean(enabled) && !this.isLocked;
    btnSave.disabled = !effectiveEnabled;
    btnSave.className = effectiveEnabled ? "btn-save-active" : "btn-save-disabled";
    if (this.isLocked) {
      btnSave.textContent = this.isMasterLocked ? "🔒 KHÓA HỆ THỐNG" : "🔒 ĐÃ KHÓA";
    } else {
      btnSave.textContent = "💾 CẬP NHẬT";
    }
  },

  enableSaveBtn() {
    if (this.isLocked) return;
    this.hasUnsavedChanges = true;
    this.setSaveButtonState(true);
  },

  // --------------------------------------------------------------------------
  // [NHÓM 5] TÍNH TOÁN QUY CHUẨN CHUẨN MẪU KL 01a (HK I / HK II / HK HÈ / NCKH)
  // --------------------------------------------------------------------------
  calcRowQuyChuan(c, zoneKey = this.currentZone) {
    if (!c) return 0;
    if (zoneKey === "v1") {
      const soGio = this.parseNum(c.soGio ?? c.gioGiang, 0);
      const heSoLop = this.parseNum(c.heSoLop, 1) || 1;
      const heSoMon = this.parseNum(c.heSoMon, 1) || 1;
      const calc = this.roundNum(soGio * heSoLop * heSoMon, 2);
      if (!c._edited && calc === 0 && this.parseNum(c._fallbackQc, 0) > 0) {
        return this.roundNum(c._fallbackQc, 2);
      }
      return calc;
    }
    if (zoneKey === "v2") {
      const soLuong = this.parseNum(c.soLuong ?? c.soSV, 0);
      const heSo = this.parseNum(c.heSo, 1) || 1;
      const calc = this.roundNum(soLuong * heSo, 2);
      if (!c._edited && calc === 0 && this.parseNum(c._fallbackQc, 0) > 0) {
        return this.roundNum(c._fallbackQc, 2);
      }
      return calc;
    }
    if (zoneKey === "v3") {
      return this.roundNum(this.parseNum(c.soLuong ?? c.soSV, 0) * (this.parseNum(c.heSo, 0.04) || 0.04), 2);
    }
    if (zoneKey === "v4") {
      return this.roundNum(this.parseNum(c.soDe ?? c.soLuong, 0) * (this.parseNum(c.heSo, 0.8) || 0.8), 2);
    }
    if (zoneKey === "v5") {
      return this.roundNum(
        this.parseNum(c.hocKy1, 0) +
        this.parseNum(c.hocKy2, 0) +
        (c.hasSummer ? this.parseNum(c.hocKyHe, 0) : 0),
        2
      );
    }
    if (zoneKey === "v6") {
      return this.roundNum(this.parseNum(c.cotN ?? c.quyChuan, 0), 2);
    }
    return 0;
  },

  calcZoneSemesterTotals(zoneKey) {
    const totals = { hk1: 0, hk2: 0, hkHe: 0, total: 0 };
    const items = this.zonesData[zoneKey] || [];
    const semFn = window.AppUtils ? window.AppUtils.normalizeSemesterKey.bind(window.AppUtils) : () => "hk1";

    if (zoneKey === "v5") {
      items.forEach(c => {
        totals.hk1 += this.parseNum(c.hocKy1, 0);
        totals.hk2 += this.parseNum(c.hocKy2, 0);
        if (c.hasSummer) totals.hkHe += this.parseNum(c.hocKyHe, 0);
      });
    } else if (zoneKey === "v6") {
      items.forEach(c => {
        totals.total += this.calcRowQuyChuan(c, "v6");
      });
      totals.total = this.roundNum(totals.total, 2);
      return totals;
    } else {
      items.forEach(c => {
        const qc = this.calcRowQuyChuan(c, zoneKey);
        const semKey = semFn(c.hocKy);
        totals[semKey] += qc;
      });
    }

    totals.hk1 = this.roundNum(totals.hk1, 2);
    totals.hk2 = this.roundNum(totals.hk2, 2);
    totals.hkHe = this.roundNum(totals.hkHe, 2);
    totals.total = this.roundNum(totals.hk1 + totals.hk2 + totals.hkHe, 2);
    return totals;
  },

  calcKl01Breakdown() {
    const byZone = {
      v1: this.calcZoneSemesterTotals("v1"),
      v2: this.calcZoneSemesterTotals("v2"),
      v3: this.calcZoneSemesterTotals("v3"),
      v4: this.calcZoneSemesterTotals("v4"),
      v5: this.calcZoneSemesterTotals("v5"),
      v6: this.calcZoneSemesterTotals("v6")
    };

    const hk1 = this.roundNum(byZone.v1.hk1 + byZone.v2.hk1 + byZone.v3.hk1 + byZone.v4.hk1 + byZone.v5.hk1, 2);
    const hk2 = this.roundNum(byZone.v1.hk2 + byZone.v2.hk2 + byZone.v3.hk2 + byZone.v4.hk2 + byZone.v5.hk2, 2);
    const hkHe = this.roundNum(byZone.v1.hkHe + byZone.v2.hkHe + byZone.v3.hkHe + byZone.v4.hkHe + byZone.v5.hkHe, 2);
    const teachingTotal = this.roundNum(hk1 + hk2 + hkHe, 2);
    const nckhTotal = this.roundNum(byZone.v6.total, 2);
    const grandTotal = this.roundNum(teachingTotal + nckhTotal, 2);

    return { byZone, hk1, hk2, hkHe, teachingTotal, nckhTotal, grandTotal };
  },

  calcAllZonesTotal() {
    return this.calcKl01Breakdown().grandTotal;
  },

  updateHeaderSummary() {
    const bd = this.calcKl01Breakdown();
    const setTxt = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = this.roundNum(val, 2).toFixed(2);
    };

    setTxt("sumHk1", bd.hk1);
    setTxt("sumHk2", bd.hk2);
    setTxt("sumHkHe", bd.hkHe);
    setTxt("sumTeaching", bd.teachingTotal);
    setTxt("sumNckh", bd.nckhTotal);
    setTxt("sumGrandTotal", bd.grandTotal);

    const subEl = document.getElementById("modalTeacherSub");
    if (!subEl) return;

    const sourceBadge = this.sourceType === "FILE_THONG_KE_COT_T"
      ? `Nguồn: ${this.sourceFileName}`
      : `Nguồn: TKB Master`;

    const diff = this.hasUnsavedChanges ? this.computeTkbSyncDiff() : null;
    const diffParts = [];
    if (diff) {
      if (diff.totalAdded > 0) diffParts.push(`+${diff.totalAdded} thêm TKB`);
      if (diff.totalUpdated > 0) diffParts.push(`~${diff.totalUpdated} sửa TKB`);
      if (diff.totalDeleted > 0) diffParts.push(`-${diff.totalDeleted} gỡ TKB`);
    }
    const diffBadge = diffParts.length > 0 ? ` • Đồng bộ V1/V2: ${diffParts.join(", ")}` : "";

    const lockNotice = this.isLocked
      ? (this.isMasterLocked
        ? "🔒 HỆ THỐNG ĐANG KHÓA TOÀN BỘ (MASTER LOCK — Chỉ xem)"
        : "🔒 BẢNG KÊ ĐANG BỊ KHÓA CÁ NHÂN (Chỉ xem)")
      : (this.hasUnsavedChanges ? "● Có thay đổi chưa lưu — bấm CẬP NHẬT để lưu" : "Chỉnh sửa trực tiếp và bấm CẬP NHẬT để lưu");

    subEl.textContent = `${lockNotice}${diffBadge} • ${sourceBadge}`;
  },

  // --------------------------------------------------------------------------
  // [NHÓM 6] FORM THÊM MỚI THÔNG MINH CHO VÙNG 1–4 (GỢI Ý TKB + NHẬP TỰ DO)
  // --------------------------------------------------------------------------
  renderInlineAddFormHtml(zoneKey) {
    if (!["v1", "v2", "v3", "v4"].includes(zoneKey)) return "";

    const uniqueMaChu = [...new Set(this.catalogList.map(r => r.maChu).filter(Boolean))].sort();
    const maChuDatalist = `<datalist id="newZ_maChuList">${uniqueMaChu.map(m => `<option value="${this.escapeHtml(m)}"></option>`).join("")}</datalist>`;
    const canEditFactor = this.canEditCourseFactor();
    const factorLockAttrs = canEditFactor
      ? ""
      : 'readonly disabled tabindex="-1" title="Chỉ TBM/TK/PK/ADMIN được điều chỉnh hệ số môn"';
    const factorInputClass = canEditFactor ? "field-input" : "field-input field-formula";

    let zoneSpecificInputs = "";
    if (zoneKey === "v1") {
      zoneSpecificInputs = `
        <div class="${canEditFactor ? "field-grid-4" : "field-grid-2"} col-span-full">
          <div>
            <label class="field-label" for="newZ_soSV">Số sinh viên</label>
            <input type="text" inputmode="numeric" autocomplete="off" id="newZ_soSV" value="0" class="field-input" oninput="window.DetailsModule.onNewZoneSoSvInput()" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0, 0, true)" />
          </div>
          <div ${canEditFactor ? "" : "hidden"}>
            <label class="field-label" for="newZ_heSoLop">Hệ số lớp (công thức)</label>
            <input type="text" id="newZ_heSoLop" value="1.00" readonly disabled tabindex="-1" class="field-input field-formula" title="Tự động tính theo công thức HLOOKUP(Số SV, hs!$A$1:$I$2, 2, 1)" />
          </div>
          <div ${canEditFactor ? "" : "hidden"}>
            <label class="field-label" for="newZ_heSoMon">${canEditFactor ? "Hệ số môn" : "Hệ số môn (chỉ QL sửa)"}</label>
            <input type="text" inputmode="decimal" autocomplete="off" id="newZ_heSoMon" value="1" placeholder="VD: 0.6 hoặc 0,6" class="${factorInputClass}" ${factorLockAttrs} onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0.1, 1, false)" />
          </div>
          <div>
            <label class="field-label" for="newZ_soGio">Giờ giảng dạy</label>
            <input type="text" inputmode="decimal" autocomplete="off" id="newZ_soGio" value="30" placeholder="VD: 30 hoặc 22.5" class="field-input" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0, 0, false)" />
          </div>
        </div>
      `;
    } else if (zoneKey === "v2") {
      const unitOptions = this.V2_UNITS.map(u => `<option value="${u}">${u}</option>`).join("");
      zoneSpecificInputs = `
        <div id="newZ_v2Grid" class="${canEditFactor ? "field-grid-4" : "field-grid-3"} col-span-full">
          <div>
            <label class="field-label" for="newZ_soSVThucTe">Sĩ số lớp (SV)</label>
            <input type="text" inputmode="numeric" autocomplete="off" id="newZ_soSVThucTe" value="0" class="field-input" oninput="window.DetailsModule.onNewZoneV2Input()" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0, 0, true)" />
          </div>
          <div id="newZ_dvtWrap">
            <label class="field-label" for="newZ_donViTinh">Đơn vị tính</label>
            <select id="newZ_donViTinh" class="field-input">${unitOptions}</select>
          </div>
          <div id="newZ_soLuongWrap">
            <label class="field-label" for="newZ_soLuong">Số lượng (SV/Giờ)</label>
            <input type="text" inputmode="decimal" autocomplete="off" id="newZ_soLuong" value="0" class="field-input" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0, 0, false)" />
          </div>
          <div ${canEditFactor ? "" : "hidden"}>
            <label class="field-label" for="newZ_heSo">${canEditFactor ? "Hệ số trung bình" : "Hệ số (chỉ QL sửa)"}</label>
            <input type="text" inputmode="decimal" autocomplete="off" id="newZ_heSo" value="1" placeholder="VD: 0.8 hoặc 0,8" class="${factorInputClass}" ${factorLockAttrs} onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0.01, 1, false)" />
          </div>
        </div>
        <div id="newZ_specialRuleHint" class="col-span-full" hidden></div>
      `;
    } else if (zoneKey === "v3") {
      zoneSpecificInputs = `
        <div class="${canEditFactor ? "field-grid-3" : "field-grid-2"} col-span-full">
          <div>
            <label class="field-label" for="newZ_lanThi">Lần thi</label>
            <input type="text" id="newZ_lanThi" value="1" class="field-input" />
          </div>
          <div>
            <label class="field-label" for="newZ_soLuong">Số bài chấm</label>
            <input type="text" inputmode="numeric" autocomplete="off" id="newZ_soLuong" value="0" class="field-input" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0, 0, true)" />
          </div>
          <div ${canEditFactor ? "" : "hidden"}>
            <label class="field-label" for="newZ_heSo">Hệ số</label>
            <input type="text" inputmode="decimal" autocomplete="off" id="newZ_heSo" value="0.04" placeholder="VD: 0.04 hoặc 0,04" class="field-input" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0.01, 0.04, false)" />
          </div>
        </div>
      `;
    } else {
      zoneSpecificInputs = `
        <div class="${canEditFactor ? "field-grid-3" : "field-grid-2"} col-span-full">
          <div>
            <label class="field-label" for="newZ_lanThi">Lần thi</label>
            <input type="text" id="newZ_lanThi" value="1" class="field-input" />
          </div>
          <div>
            <label class="field-label" for="newZ_soLuong">Số đề</label>
            <input type="text" inputmode="numeric" autocomplete="off" id="newZ_soLuong" value="2" class="field-input" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0, 0, true)" />
          </div>
          <div ${canEditFactor ? "" : "hidden"}>
            <label class="field-label" for="newZ_heSo">Hệ số</label>
            <input type="text" inputmode="decimal" autocomplete="off" id="newZ_heSo" value="0.8" placeholder="VD: 0.8 hoặc 0,8" class="field-input" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0.05, 0.8, false)" />
          </div>
        </div>
      `;
    }

    const formHeading = zoneKey === "v1" ? "➕ Thêm lớp giảng dạy mới (Vùng 1)" : "➕ Thêm dòng khối lượng mới";
    return `
      <div id="inlineZoneAddBox" class="inline-add-box" hidden>
        <div class="inline-add-header">
          <span class="inline-add-title">${formHeading}</span>
          <span id="newZ_tkbStatus" class="inline-add-status"></span>
        </div>

        ${maChuDatalist}
        <datalist id="newZ_maSoList"></datalist>
        <datalist id="newZ_loaiLopList"></datalist>
        <datalist id="newZ_khoiLopList"></datalist>

        <div class="inline-form-grid">
          <div>
            <label class="field-label" for="newZ_maChu">Mã chữ (gõ hoặc chọn từ TKB)</label>
            <input type="text" id="newZ_maChu" list="newZ_maChuList" placeholder="VD: AET, ARC, DTE-ARC..." oninput="window.DetailsModule.onNewZoneMaChuInput()" class="field-input" style="text-transform:uppercase;" />
          </div>
          <div>
            <label class="field-label" for="newZ_maSo">Mã số</label>
            <input type="text" id="newZ_maSo" list="newZ_maSoList" placeholder="VD: 301, 441..." oninput="window.DetailsModule.onNewZoneMaSoChange()" class="field-input" />
          </div>

          <div class="col-span-full">
            <label class="field-label" for="newZ_tenMon">Tên học phần</label>
            <input type="text" id="newZ_tenMon" placeholder="Tự động điền khi chọn Mã chữ & Mã số, hoặc nhập tay..." class="field-input" />
          </div>

          <div>
            <label class="field-label" for="newZ_loaiLop">Loại lớp</label>
            <input type="text" id="newZ_loaiLop" list="newZ_loaiLopList" placeholder="LEC, LAB, STD, PRJ, INT..." oninput="window.DetailsModule.onNewZoneLoaiLopChange()" class="field-input" />
          </div>
          <div>
            <label class="field-label" for="newZ_khoiLop">Khối lớp (Mã hiệu)</label>
            <input type="text" id="newZ_khoiLop" list="newZ_khoiLopList" placeholder="VD: A, C, SA hoặc A, C, E..." oninput="window.DetailsModule.onNewZoneKhoiLopChange()" class="field-input" />
          </div>

          <div>
            <label class="field-label" for="newZ_hocKy">Học kỳ</label>
            <select id="newZ_hocKy" class="field-input">
              <option value="1">1 (Học kỳ I)</option>
              <option value="2">2 (Học kỳ II)</option>
              <option value="Hè">Hè (Học kỳ Hè)</option>
            </select>
          </div>
          <div>
            <label class="field-label" for="newZ_soTinChi">Số tín chỉ</label>
            <input type="text" inputmode="numeric" autocomplete="off" id="newZ_soTinChi" value="2" class="field-input" onblur="window.DetailsModule.normalizeDecimalFieldEl(this, 0, 0, true)" />
          </div>

          ${zoneSpecificInputs}
        </div>

        <div class="inline-add-footer">
          <button type="button" class="btn-secondary btn-sm" onclick="window.DetailsModule.toggleInlineAddForm(false)">Hủy</button>
          <button type="button" class="btn-primary btn-sm" onclick="window.DetailsModule.confirmInlineAddItem()">✅ Thêm vào danh sách</button>
        </div>
      </div>
    `;
  },

  async toggleInlineAddForm(show) {
    if (show && this.isLocked) {
      window.AppUtils.toast("Bảng kê đang bị KHÓA, không thể thêm dòng mới!", "warning");
      return;
    }
    const box = document.getElementById("inlineZoneAddBox");
    if (!box) return;
    box.hidden = !show;

    if (show) {
      const statusEl = document.getElementById("newZ_tkbStatus");
      if (this.catalogList.length === 0) {
        if (statusEl) statusEl.textContent = "⏳ Đang tải dữ liệu TKB...";
        await this.ensureCatalogLoaded(true);
        const dl = document.getElementById("newZ_maChuList");
        if (dl) {
          const uniqueMaChu = [...new Set(this.catalogList.map(r => r.maChu).filter(Boolean))].sort();
          dl.innerHTML = uniqueMaChu.map(m => `<option value="${this.escapeHtml(m)}"></option>`).join("");
        }
      }
      if (statusEl) {
        statusEl.textContent = this.catalogList.length > 0
          ? `✅ TKB: ${this.catalogList.length} lớp sẵn sàng gợi ý`
          : "ℹ️ Bạn có thể nhập thủ công thông tin học phần";
      }
      const maChuEl = document.getElementById("newZ_maChu");
      if (maChuEl) {
        maChuEl.focus();
        if (maChuEl.value.trim()) this.onNewZoneMaChuInput();
      }
    }
  },

  onNewZoneSoSvInput() {
    const sv = this.parseNum(document.getElementById("newZ_soSV")?.value, 0);
    const hslEl = document.getElementById("newZ_heSoLop");
    if (hslEl && window.AppUtils) {
      hslEl.value = window.AppUtils.calcClassSizeFactor(sv).toFixed(2);
    }
  },

  async onNewZoneMaChuInput() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoList = document.getElementById("newZ_maSoList");
    const maSoEl = document.getElementById("newZ_maSo");
    if (!maSoList) return;

    if (!maChuVal) {
      maSoList.innerHTML = "";
      return;
    }

    if (this.catalogList.length === 0) {
      await this.ensureCatalogLoaded(true);
    }

    const matchedRows = this.catalogList.filter(r => r.maChu === maChuVal);
    const uniqueMaSo = [...new Set(matchedRows.map(r => r.maSo).filter(Boolean))].sort();

    maSoList.innerHTML = uniqueMaSo.map(ms => `<option value="${this.escapeHtml(ms)}"></option>`).join("");

    if (uniqueMaSo.length === 1 && maSoEl && !maSoEl.value) {
      maSoEl.value = uniqueMaSo[0];
      this.onNewZoneMaSoChange();
    }
  },

  onNewZoneMaSoChange() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim().toUpperCase();
    const tenMonEl = document.getElementById("newZ_tenMon");
    const soTcEl = document.getElementById("newZ_soTinChi");
    const loaiLopList = document.getElementById("newZ_loaiLopList");
    const loaiLopEl = document.getElementById("newZ_loaiLop");
    if (!maChuVal || !maSoVal) return;

    const matchedRows = this.catalogList.filter(r => r.maChu === maChuVal && r.maSo.toUpperCase() === maSoVal);
    if (matchedRows.length > 0) {
      if (tenMonEl) tenMonEl.value = matchedRows[0].tenMon || "";
      if (soTcEl && matchedRows[0].soTC > 0) soTcEl.value = Number(matchedRows[0].soTC);
    }

    const uniqueLoaiLop = [...new Set(matchedRows.map(r => r.loaiLop).filter(Boolean))];
    if (loaiLopList) {
      loaiLopList.innerHTML = uniqueLoaiLop.map(ll => `<option value="${this.escapeHtml(ll)}"></option>`).join("");
    }
    if (uniqueLoaiLop.length === 1 && loaiLopEl) {
      loaiLopEl.value = uniqueLoaiLop[0];
    }
    this.onNewZoneLoaiLopChange();
  },

  onNewZoneLoaiLopChange() {
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim().toUpperCase();
    const loaiLopVal = (document.getElementById("newZ_loaiLop")?.value || "").trim().toUpperCase();
    const khoiLopList = document.getElementById("newZ_khoiLopList");
    const khoiLopEl = document.getElementById("newZ_khoiLop");
    if (!khoiLopList || !maChuVal || !maSoVal) return;

    const matchedRows = this.catalogList.filter(r =>
      r.maChu === maChuVal && r.maSo.toUpperCase() === maSoVal &&
      (!loaiLopVal || r.loaiLop.toUpperCase() === loaiLopVal)
    );

    const uniqueKhoi = [...new Set(matchedRows.map(r => r.khoiLop).filter(Boolean))];
    khoiLopList.innerHTML = uniqueKhoi.map(kl => `<option value="${this.escapeHtml(kl)}"></option>`).join("");

    if (uniqueKhoi.length === 1 && khoiLopEl) {
      khoiLopEl.value = uniqueKhoi[0];
      this.onNewZoneKhoiLopChange();
    } else if (this.currentZone === "v2") {
      this.onNewZoneV2Input();
    }
  },

  onNewZoneV2Input(fallbackSoGio = 0) {
    if (this.currentZone !== "v2") return;
    const maChuVal = (document.getElementById("newZ_maChu")?.value || "").trim().toUpperCase();
    const maSoVal = (document.getElementById("newZ_maSo")?.value || "").trim();
    const loaiLopVal = (document.getElementById("newZ_loaiLop")?.value || "").trim().toUpperCase();
    const svEl = document.getElementById("newZ_soSVThucTe");
    const dvtEl = document.getElementById("newZ_donViTinh");
    const slEl = document.getElementById("newZ_soLuong");
    const hsEl = document.getElementById("newZ_heSo");
    const dvtWrap = document.getElementById("newZ_dvtWrap");
    const slWrap = document.getElementById("newZ_soLuongWrap");
    const v2Grid = document.getElementById("newZ_v2Grid");
    const hintEl = document.getElementById("newZ_specialRuleHint");
    const svVal = Math.max(0, Math.round(this.parseNum(svEl?.value, 0)));
    const canEditFactor = this.canEditCourseFactor();

    const rule = this.findSpecialRule({ maChu: maChuVal, maSo: maSoVal, loaiLop: loaiLopVal });
    if (rule && window.AppUtils) {
      const evalRes = window.AppUtils.evaluateSpecialCourseRule(rule, svVal, fallbackSoGio || rule.vuotSoGio);
      if (evalRes) {
        if (dvtEl) dvtEl.value = evalRes.donViTinh;
        if (slEl) slEl.value = evalRes.soLuong;
        if (hsEl) hsEl.value = evalRes.heSo;
        if (!canEditFactor) {
          if (dvtWrap) dvtWrap.hidden = true;
          if (slWrap) slWrap.hidden = true;
          if (v2Grid) v2Grid.className = "col-span-full";
        }
        if (hintEl) {
          hintEl.hidden = false;
          hintEl.innerHTML = `<span class="special-rule-badge ${evalRes.isAtOrAbove ? "mode-default" : "mode-student"}">📐 ${this.escapeHtml(evalRes.summaryLabel)}</span>`;
        }
        return;
      }
    }

    if (!canEditFactor) {
      if (dvtWrap) dvtWrap.hidden = false;
      if (slWrap) slWrap.hidden = false;
      if (v2Grid) v2Grid.className = "field-grid-3 col-span-full";
    }
    if (hintEl) {
      hintEl.hidden = true;
      hintEl.innerHTML = "";
    }
    if (slEl && (!dvtEl || dvtEl.value === "SV")) {
      slEl.value = svVal;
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

    if (hocKyEl && hit.hocKy) {
      const semKey = window.AppUtils ? window.AppUtils.normalizeSemesterKey(hit.hocKy) : "hk1";
      hocKyEl.value = semKey === "hk2" ? "2" : (semKey === "hkHe" ? "Hè" : "1");
    }

    if (this.currentZone === "v1") {
      const soSvEl = document.getElementById("newZ_soSV");
      const hsMonEl = document.getElementById("newZ_heSoMon");
      const hsLopEl = document.getElementById("newZ_heSoLop");
      const soGioEl = document.getElementById("newZ_soGio");
      if (soSvEl) soSvEl.value = Number(hit.soSV || 0);
      if (hsMonEl) hsMonEl.value = Number(hit.heSoMon || 1);
      if (hsLopEl) hsLopEl.value = (window.AppUtils ? window.AppUtils.calcClassSizeFactor(hit.soSV) : 1).toFixed(2);
      if (soGioEl) soGioEl.value = Number(hit.soGio || 0);
    } else if (this.currentZone === "v2" || this.currentZone === "v3") {
      const soLuongEl = document.getElementById("newZ_soLuong");
      if (soLuongEl && hit.soSV > 0) soLuongEl.value = Number(hit.soSV);
      if (this.currentZone === "v2") {
        const svThucTeEl = document.getElementById("newZ_soSVThucTe");
        const hsEl = document.getElementById("newZ_heSo");
        if (svThucTeEl && hit.soSV > 0) svThucTeEl.value = Number(hit.soSV);
        if (hsEl && hit.heSoMon > 0) hsEl.value = Number(hit.heSoMon);
        this.onNewZoneV2Input(hit.soGio || 0);
      }
    }
  },

  // --------------------------------------------------------------------------
  // [NHÓM 7] RENDER GIAO DIỆN TỪNG VÙNG, LỌC HỌC KỲ & BADGE ĐỐI SOÁT TKB
  // --------------------------------------------------------------------------
  setZoneSemesterFilter(semKey) {
    this.zoneSemesterFilter = semKey;
    this.renderCurrentZone();
  },

  onZoneSearchInput(val) {
    this.zoneSearchQuery = String(val || "");
    this.renderCurrentZone(true);
  },

  canApproveNonTkb() {
    if (window.AuthModule && typeof window.AuthModule.canApproveNonTkbClasses === "function") {
      return window.AuthModule.canApproveNonTkbClasses();
    }
    const u = (window.AuthModule && window.AuthModule.currentUser) || {};
    return Boolean(u.isAdmin || u.isManager);
  },

  toggleApproveNonTkbItem(origIdx) {
    if (this.isLocked || !["v1", "v2"].includes(this.currentZone)) return;
    if (!this.canApproveNonTkb()) {
      window.AppUtils.toast("Chỉ cấp quản lý (TBM, TK, PK, ADMIN) mới có quyền duyệt lớp ngoài TKB!", "error", 5000);
      return;
    }
    const item = (this.zonesData[this.currentZone] || [])[origIdx];
    if (!item || item.syncStatus !== "NOT_IN_TKB") return;

    const auditMeta = (window.AuthModule && typeof window.AuthModule.getAuditUserMeta === "function")
      ? window.AuthModule.getAuditUserMeta(this.currentMaGV)
      : { requesterMaGV: "" };

    item.approvedForTkb = !item.approvedForTkb;
    item.approvedBy = item.approvedForTkb ? auditMeta.requesterMaGV : "";
    item._edited = true;
    this.enableSaveBtn();
    this.renderCurrentZone();

    const label = `${item.maChu || ""}${item.maSo || ""} (${item.khoiLop || ""})`.trim();
    window.AppUtils.toast(
      item.approvedForTkb
        ? `✅ Đã duyệt lớp ${label} — bấm CẬP NHẬT để ghi vào TKB nguồn kèm thông tin người duyệt.`
        : `↩️ Đã hủy trạng thái duyệt cho lớp ${label}.`,
      item.approvedForTkb ? "success" : "info"
    );
  },

  renderSyncBadgeHtml(c) {
    if (!["v1", "v2"].includes(this.currentZone) || !c.syncStatus) return "";
    if (c.syncStatus === "NEW_FROM_TKB") {
      return `<span class="sync-badge new">🆕 Lớp mới từ TKB (Bấm CẬP NHẬT để lưu)</span>`;
    }
    if (c.syncStatus === "NOT_IN_TKB") {
      if (c.approvedForTkb) {
        return `<span class="sync-badge approved">✅ Quản lý đã duyệt — sẽ ghi lên TKB nguồn khi bấm CẬP NHẬT</span>`;
      }
      if (this.canApproveNonTkb()) {
        return `<span class="sync-badge warn">⚠️ Lớp ngoài TKB — Cần TBM/TK/PK/ADMIN bấm Duyệt lên TKB hoặc Xóa</span>`;
      }
      return `<span class="sync-badge warn">⏳ Lớp ngoài TKB — Chờ TBM/TK/PK/ADMIN phê duyệt (chưa ghi vào TKB nguồn)</span>`;
    }
    return "";
  },

  renderCurrentZone(preserveSearchFocus = false) {
    const bodyEl = document.getElementById("modalZonesBody");
    if (!bodyEl) return;

    const zoneTitles = {
      v1: "1. Khối lượng giảng dạy lý thuyết, thực hành…",
      v2: "2. Khối lượng hướng dẫn đồ án, thực tập, đi thực tế…",
      v3: "3. Khối lượng chấm bài cuối kỳ",
      v4: "4. Khối lượng ra đề thi",
      v5: "5–7. Coi thi, Sinh hoạt khoa/BM & Cố vấn học tập",
      v6: "8. Hoạt động nghiên cứu khoa học (Cột N)"
    };

    const items = this.zonesData[this.currentZone] || [];
    const zoneTotals = this.calcZoneSemesterTotals(this.currentZone);

    this.updateZoneTabBadges();
    this.updateHeaderSummary();

    let actionBtnHtml = "";
    if (!this.isLocked && ["v1", "v2", "v3", "v4"].includes(this.currentZone)) {
      const btnLabel = this.currentZone === "v1" ? "➕ Thêm lớp mới" : "➕ Thêm dòng mới";
      actionBtnHtml = `<button type="button" class="btn-primary btn-sm" onclick="window.DetailsModule.toggleInlineAddForm(true)">${btnLabel}</button>`;
    }

    const isListZone = ["v1", "v2", "v3", "v4"].includes(this.currentZone);
    const countSuffix = isListZone ? ` (${items.length} dòng)` : "";
    const subtotalText = this.currentZone === "v6"
      ? `Tổng quy chuẩn NCKH: ${zoneTotals.total.toFixed(2)} giờ`
      : `Tổng vùng: ${zoneTotals.total.toFixed(2)} giờ (HK I: ${zoneTotals.hk1.toFixed(2)} • HK II: ${zoneTotals.hk2.toFixed(2)} • HK Hè: ${zoneTotals.hkHe.toFixed(2)})`;

    let filterBarHtml = "";
    if (isListZone && items.length > 0) {
      const semFn = window.AppUtils ? window.AppUtils.normalizeSemesterKey.bind(window.AppUtils) : () => "hk1";
      const counts = { all: items.length, hk1: 0, hk2: 0, hkHe: 0 };
      items.forEach(it => { counts[semFn(it.hocKy)]++; });

      const pills = [
        { key: "all", label: `Tất cả (${counts.all})` },
        { key: "hk1", label: `HK I (${counts.hk1})` },
        { key: "hk2", label: `HK II (${counts.hk2})` },
        { key: "hkHe", label: `HK Hè (${counts.hkHe})` }
      ].map(p => `
        <button type="button" class="sem-pill ${this.zoneSemesterFilter === p.key ? "active" : ""}"
                onclick="window.DetailsModule.setZoneSemesterFilter('${p.key}')">${p.label}</button>
      `).join("");

      filterBarHtml = `
        <div class="zone-filter-bar">
          <div class="sem-filter-pills">${pills}</div>
          <input type="search" id="zoneLocalSearchInput" class="zone-search-input"
                 placeholder="🔍 Lọc nhanh mã/tên học phần..."
                 value="${this.escapeHtml(this.zoneSearchQuery)}"
                 oninput="window.DetailsModule.onZoneSearchInput(this.value)" />
        </div>
      `;
    }

    const lockBannerHtml = this.isLocked
      ? `<div class="modal-lock-banner" role="alert">${
          this.isMasterLocked
            ? "🔒 <strong>HỆ THỐNG ĐANG KHÓA TOÀN BỘ (MASTER LOCK):</strong> Bảng kê chỉ được xem và xuất báo cáo, không thể chỉnh sửa hay cập nhật."
            : "🔒 <strong>BẢNG KÊ ĐANG BỊ KHÓA CÁ NHÂN:</strong> Bạn chỉ có thể xem và xuất báo cáo, không thể chỉnh sửa hay cập nhật cho đến khi Quản lý/Admin mở khóa."
        }</div>`
      : "";

    const headerBar = `
      ${lockBannerHtml}
      <div class="zone-header-bar">
        <div>
          <div class="zone-title">${zoneTitles[this.currentZone] || "Danh sách mục"}${countSuffix}</div>
          <div id="currentZoneTotalDisplay" class="zone-subtotal-line">${subtotalText}</div>
        </div>
        ${actionBtnHtml}
      </div>
      ${this.isLocked ? "" : this.renderInlineAddFormHtml(this.currentZone)}
      ${filterBarHtml}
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
        <div class="empty-state-box">
          Chưa có dữ liệu trong mục này.
          ${this.isLocked ? "" : `<br/>Bấm nút <b>➕ Thêm</b> ở góc phải để bổ sung.`}
        </div>`;
      return;
    }

    const semFn = window.AppUtils ? window.AppUtils.normalizeSemesterKey.bind(window.AppUtils) : () => "hk1";
    const normFn = window.AppUtils ? window.AppUtils.normalizeVietnamese.bind(window.AppUtils) : (s) => String(s || "").toLowerCase();
    const normQ = normFn(this.zoneSearchQuery);

    const indexedItems = items
      .map((c, origIdx) => ({ c, origIdx }))
      .filter(({ c }) => {
        if (this.zoneSemesterFilter !== "all" && semFn(c.hocKy) !== this.zoneSemesterFilter) return false;
        if (!normQ) return true;
        const hay = normFn(`${c.maChu} ${c.maSo} ${c.maChu}${c.maSo} ${c.tenMon} ${c.khoiLop} ${c.loaiLop}`);
        return hay.includes(normQ);
      });

    if (indexedItems.length === 0) {
      bodyEl.innerHTML = headerBar + `<div class="empty-state-box">Không có dòng nào khớp bộ lọc hiện tại.</div>`;
      if (preserveSearchFocus) this._refocusZoneSearch();
      return;
    }

    const disabledAttr = this.isLocked ? "disabled" : "";

    const cardsHtml = indexedItems.map(({ c, origIdx }, viewIdx) => {
      const quyChuan = this.calcRowQuyChuan(c, this.currentZone);
      const titleCode = `${this.escapeHtml(c.maChu || "")}${this.escapeHtml(c.maSo || "")}`;
      const titleName = this.escapeHtml(c.tenMon || c.tenHocPhan || "(Chưa có tên học phần)");
      const semKey = semFn(c.hocKy);
      const semLabel = window.AppUtils ? window.AppUtils.formatSemesterLabel(c.hocKy) : (c.hocKy || "—");

      const syncCardClass = c.syncStatus === "NEW_FROM_TKB"
        ? "sync-new"
        : (c.syncStatus === "NOT_IN_TKB" ? "sync-missing" : "");

      const metaSubHtml = `
        <div class="card-meta-line">
          <span>Khối lớp: <strong>${this.escapeHtml(c.khoiLop || "—")}</strong></span>
          <span>• Loại: <strong>${this.escapeHtml(c.loaiLop || "—")}</strong></span>
          <span class="sem-badge sem-${semKey}">${this.escapeHtml(semLabel)}</span>
        </div>
        ${this.renderSyncBadgeHtml(c)}
      `;

      let rowInputsHtml = "";

      const canEditFactor = this.canEditCourseFactor();

      if (this.currentZone === "v1") {
        const svNum = this.parseNum(c.soSV, 0);
        const hslNum = svNum > 0 && window.AppUtils
          ? window.AppUtils.calcClassSizeFactor(svNum)
          : (this.parseNum(c.heSoLop, 1) || 1);
        const hsMonVal = this.parseNum(c.heSoMon, 1);

        if (canEditFactor) {
          rowInputsHtml = `
            <div class="field-grid-4">
              <div>
                <label class="field-label">Số sinh viên</label>
                <input type="text" inputmode="numeric" autocomplete="off" class="cls-field field-input" data-field="soSV" data-type="number" data-int="1" data-min="0" value="${svNum}" ${disabledAttr} />
              </div>
              <div>
                <label class="field-label">Hệ số lớp (công thức)</label>
                <input type="text" class="field-input field-formula v1-heso-lop-display" value="${hslNum.toFixed(2)}" readonly disabled tabindex="-1" title="Tự động tính theo công thức HLOOKUP(Số SV, hs!$A$1:$I$2, 2, 1) — không chỉnh sửa thủ công" />
              </div>
              <div>
                <label class="field-label">Hệ số môn${c.factorOverrideApproved ? " 🔐" : ""}</label>
                <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="heSoMon" data-type="number" data-min="0.1" data-fallback="1" value="${hsMonVal}" ${disabledAttr} />
              </div>
              <div>
                <label class="field-label">Giờ giảng dạy</label>
                <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="soGio" data-type="number" data-min="0" value="${this.parseNum(c.soGio, 0)}" ${disabledAttr} />
              </div>
            </div>
          `;
        } else {
          // GV thường: Ẩn toàn bộ các trường không thể sửa (Hệ số lớp công thức & Hệ số môn)
          rowInputsHtml = `
            <div class="field-grid-2">
              <div>
                <label class="field-label">Số sinh viên</label>
                <input type="text" inputmode="numeric" autocomplete="off" class="cls-field field-input" data-field="soSV" data-type="number" data-int="1" data-min="0" value="${svNum}" ${disabledAttr} />
              </div>
              <div>
                <label class="field-label">Giờ giảng dạy</label>
                <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="soGio" data-type="number" data-min="0" value="${this.parseNum(c.soGio, 0)}" ${disabledAttr} />
              </div>
            </div>
          `;
        }
      } else if (this.currentZone === "v2") {
        const dvtVal = this.normalizeV2Unit(c.donViTinh);
        const units = this.V2_UNITS.includes(dvtVal) ? this.V2_UNITS : [dvtVal, ...this.V2_UNITS];
        const unitOpts = units.map(u => `<option value="${this.escapeHtml(u)}" ${u === dvtVal ? "selected" : ""}>${this.escapeHtml(u)}</option>`).join("");
        const specialRule = this.findSpecialRule(c);
        const svThucTe = Math.max(0, Math.round(this.parseNum(c.soSVThucTe ?? (dvtVal === "SV" ? c.soLuong : c.soSV), 0)));
        const evalRule = specialRule && window.AppUtils
          ? window.AppUtils.evaluateSpecialCourseRule(specialRule, svThucTe, c.soGioDinhMuc || specialRule.vuotSoGio)
          : null;

        let specialBarHtml = "";
        if (specialRule && evalRule) {
          const badgeCls = c.factorOverrideApproved
            ? "mode-override"
            : (evalRule.isAtOrAbove ? "mode-default" : "mode-student");
          const badgeText = c.factorOverrideApproved
            ? `🔐 Quản lý đã chỉnh hệ số riêng (${this.parseNum(c.heSo, 1)}) — ưu tiên trên quy tắc ${specialRule.khoa || "Khoa"}`
            : `📐 ${evalRule.summaryLabel}`;
          const reapplyBtnHtml = (canEditFactor && c.factorOverrideApproved && !this.isLocked)
            ? `<button type="button" class="btn-link-apply" onclick="window.DetailsModule.reapplySpecialRuleToV2(${origIdx})">↩️ Áp lại quy tắc Khoa</button>`
            : "";

          specialBarHtml = `
            <div class="v2-special-sv-bar">
              <label>Sĩ số thực tế (SV):</label>
              <input type="text" inputmode="numeric" autocomplete="off" class="cls-field field-input v2-special-sv-input" data-field="soSVThucTe" data-type="number" data-int="1" data-min="0" value="${svThucTe}" ${disabledAttr} aria-label="Sĩ số sinh viên thực tế lớp đặc biệt" />
              <span class="special-rule-badge v2-special-rule-badge ${badgeCls}">${this.escapeHtml(badgeText)}</span>
              ${reapplyBtnHtml}
            </div>
          `;
        }

        if (canEditFactor) {
          rowInputsHtml = `
            <div class="field-grid-4">
              <div>
                <label class="field-label">Số tín chỉ</label>
                <input type="text" inputmode="numeric" autocomplete="off" class="cls-field field-input" data-field="soTinChi" data-type="number" data-int="1" data-min="0" value="${this.parseNum(c.soTinChi ?? c.soTC, 0)}" ${disabledAttr} />
              </div>
              <div>
                <label class="field-label">Đơn vị tính</label>
                <select class="cls-field field-input v2-dvt-select" data-field="donViTinh" data-type="text" ${disabledAttr}>${unitOpts}</select>
              </div>
              <div>
                <label class="field-label">Số lượng (${this.escapeHtml(dvtVal)})</label>
                <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input v2-soluong-input" data-field="soLuong" data-type="number" data-min="0" value="${this.parseNum(c.soLuong, 0)}" ${disabledAttr} />
              </div>
              <div>
                <label class="field-label">Hệ số trung bình${c.factorOverrideApproved ? " 🔐" : ""}</label>
                <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input v2-heso-input" data-field="heSo" data-type="number" data-min="0.01" data-fallback="1" value="${this.parseNum(c.heSo, 1)}" ${disabledAttr} />
              </div>
            </div>
            ${specialBarHtml}
          `;
        } else if (specialRule && evalRule) {
          // GV thường + học phần đặc biệt theo ngưỡng SV: chỉ hiện Số tín chỉ & thanh Sĩ số thực tế (ẩn ĐVT, Số lượng bị khóa & Hệ số)
          rowInputsHtml = `
            <div class="field-grid-2">
              <div>
                <label class="field-label">Số tín chỉ</label>
                <input type="text" inputmode="numeric" autocomplete="off" class="cls-field field-input" data-field="soTinChi" data-type="number" data-int="1" data-min="0" value="${this.parseNum(c.soTinChi ?? c.soTC, 0)}" ${disabledAttr} />
              </div>
            </div>
            ${specialBarHtml}
          `;
        } else {
          // GV thường + Vùng 2 thường: chỉ hiện 3 trường sửa được (ẩn Hệ số chỉ QL sửa)
          rowInputsHtml = `
            <div class="field-grid-3">
              <div>
                <label class="field-label">Số tín chỉ</label>
                <input type="text" inputmode="numeric" autocomplete="off" class="cls-field field-input" data-field="soTinChi" data-type="number" data-int="1" data-min="0" value="${this.parseNum(c.soTinChi ?? c.soTC, 0)}" ${disabledAttr} />
              </div>
              <div>
                <label class="field-label">Đơn vị tính</label>
                <select class="cls-field field-input v2-dvt-select" data-field="donViTinh" data-type="text" ${disabledAttr}>${unitOpts}</select>
              </div>
              <div>
                <label class="field-label">Số lượng (${this.escapeHtml(dvtVal)})</label>
                <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input v2-soluong-input" data-field="soLuong" data-type="number" data-min="0" value="${this.parseNum(c.soLuong, 0)}" ${disabledAttr} />
              </div>
            </div>
          `;
        }
      } else if (this.currentZone === "v3") {
        rowInputsHtml = `
          <div class="${canEditFactor ? "field-grid-4" : "field-grid-3"}">
            <div>
              <label class="field-label">Khối lớp</label>
              <input type="text" class="cls-field field-input" data-field="khoiLop" data-type="text" value="${this.escapeHtml(c.khoiLop || "")}" ${disabledAttr} />
            </div>
            <div>
              <label class="field-label">Lần thi</label>
              <input type="text" class="cls-field field-input" data-field="lanThi" data-type="text" value="${this.escapeHtml(c.lanThi || "1")}" ${disabledAttr} />
            </div>
            <div>
              <label class="field-label">Số lượng (Bài)</label>
              <input type="text" inputmode="numeric" autocomplete="off" class="cls-field field-input" data-field="soLuong" data-type="number" data-int="1" data-min="0" value="${this.parseNum(c.soLuong, 0)}" ${disabledAttr} />
            </div>
            ${canEditFactor ? `
              <div>
                <label class="field-label">Hệ số</label>
                <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="heSo" data-type="number" data-min="0.01" data-fallback="0.04" value="${this.parseNum(c.heSo, 0.04)}" ${disabledAttr} />
              </div>
            ` : ""}
          </div>
        `;
      } else if (this.currentZone === "v4") {
        rowInputsHtml = `
          <div class="${canEditFactor ? "field-grid-4" : "field-grid-3"}">
            <div>
              <label class="field-label">Khối lớp</label>
              <input type="text" class="cls-field field-input" data-field="khoiLop" data-type="text" value="${this.escapeHtml(c.khoiLop || "")}" ${disabledAttr} />
            </div>
            <div>
              <label class="field-label">Lần thi</label>
              <input type="text" class="cls-field field-input" data-field="lanThi" data-type="text" value="${this.escapeHtml(c.lanThi || "1")}" ${disabledAttr} />
            </div>
            <div>
              <label class="field-label">Số lượng (Đề)</label>
              <input type="text" inputmode="numeric" autocomplete="off" class="cls-field field-input" data-field="soDe" data-type="number" data-int="1" data-min="0" value="${this.parseNum(c.soDe, 0)}" ${disabledAttr} />
            </div>
            ${canEditFactor ? `
              <div>
                <label class="field-label">Hệ số</label>
                <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="heSo" data-type="number" data-min="0.05" data-fallback="0.8" value="${this.parseNum(c.heSo, 0.8)}" ${disabledAttr} />
              </div>
            ` : ""}
          </div>
        `;
      }

      const showApproveBtn = !this.isLocked &&
        ["v1", "v2"].includes(this.currentZone) &&
        c.syncStatus === "NOT_IN_TKB" &&
        this.canApproveNonTkb();

      const approveBtnHtml = showApproveBtn ? `
        <button type="button" class="${c.approvedForTkb ? "btn-secondary" : "btn-success"} btn-sm"
                data-action="approve-non-tkb"
                onclick="window.DetailsModule.toggleApproveNonTkbItem(${origIdx})">
          ${c.approvedForTkb ? "↩️ Bỏ duyệt TKB" : "✅ Duyệt lớp lên TKB"}
        </button>
      ` : "";

      const deleteBtnHtml = this.isLocked ? "" : `
        <div class="card-actions-row">
          ${approveBtnHtml}
          <button type="button" class="btn-danger-soft btn-sm" onclick="window.DetailsModule.removeItem(${origIdx})">
            🗑️ ${c.syncStatus === "NOT_IN_TKB" && this.canApproveNonTkb() ? "Từ chối / Xóa" : "Xóa dòng"}
          </button>
        </div>
      `;

      return `
        <div class="class-item-card ${syncCardClass}" data-idx="${origIdx}">
          <div class="card-top-row">
            <div>
              <div class="card-heading">#${viewIdx + 1} ${titleCode ? `• ${titleCode}` : ""} — ${titleName}</div>
              ${metaSubHtml}
            </div>
            <span class="qc-badge">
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
    if (preserveSearchFocus) this._refocusZoneSearch();
  },

  _refocusZoneSearch() {
    const inp = document.getElementById("zoneLocalSearchInput");
    if (inp) {
      inp.focus();
      const len = inp.value.length;
      inp.setSelectionRange(len, len);
    }
  },

  renderZone5Cards(items) {
    const disabledAttr = this.isLocked ? "disabled" : "";
    return items.map((c, idx) => {
      const quyChuan = this.calcRowQuyChuan(c, "v5");
      const gridClass = c.hasSummer ? "field-grid-3" : "field-grid-2";
      const summerInput = c.hasSummer ? `
        <div>
          <label class="field-label">Học kỳ Hè (Cột O)</label>
          <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="hocKyHe" data-type="number" data-min="0" value="${this.parseNum(c.hocKyHe, 0)}" ${disabledAttr} />
        </div>
      ` : "";

      return `
        <div class="class-item-card" data-idx="${idx}">
          <div class="card-top-row">
            <div class="card-heading">${this.escapeHtml(c.tenMon)}</div>
            <span class="qc-badge">Quy chuẩn: <span class="row-qc-val">${quyChuan.toFixed(2)}</span> giờ</span>
          </div>
          <div class="${gridClass}">
            <div>
              <label class="field-label">Học kỳ I (Cột M)</label>
              <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="hocKy1" data-type="number" data-min="0" value="${this.parseNum(c.hocKy1, 0)}" ${disabledAttr} />
            </div>
            <div>
              <label class="field-label">Học kỳ II (Cột N)</label>
              <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="hocKy2" data-type="number" data-min="0" value="${this.parseNum(c.hocKy2, 0)}" ${disabledAttr} />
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
          <label class="field-label">Nội dung hoạt động (Dòng ${c.rowNum})</label>
          <input type="text" class="cls-field field-input" data-field="tenMon" data-type="text" value="${this.escapeHtml(c.tenMon || "")}" ${disabledAttr} />
        </div>
      ` : "";

      return `
        <div class="class-item-card" data-idx="${idx}">
          <div class="card-top-row">
            <div class="card-heading">${c.stt}. ${this.escapeHtml(c.tenMon)}</div>
            <span class="qc-badge">Quy chuẩn: <span class="row-qc-val">${quyChuan.toFixed(2)}</span> giờ</span>
          </div>
          ${titleEditorHtml}
          <div>
            <label class="field-label">Giờ quy chuẩn (Cột N — Ô ${this.escapeHtml(c.cellN)})</label>
            <input type="text" inputmode="decimal" autocomplete="off" class="cls-field field-input" data-field="cotN" data-type="number" data-min="0" value="${this.parseNum(c.cotN, 0)}" ${disabledAttr} />
          </div>
        </div>
      `;
    }).join("");
  },

  bindCardInputEvents(containerEl) {
    containerEl.querySelectorAll(".cls-field").forEach(input => {
      const eventName = input.tagName === "SELECT" ? "change" : "input";

      const applyFieldUpdate = (targetEl, isBlur = false) => {
        if (this.isLocked) return;
        const card = targetEl.closest(".class-item-card");
        if (!card) return;
        const idx = Number(card.dataset.idx);
        const field = targetEl.dataset.field;
        const fType = targetEl.dataset.type;

        let val;
        if (fType === "number") {
          const minVal = targetEl.dataset.min !== undefined ? Number(targetEl.dataset.min) : 0;
          const fallbackVal = targetEl.dataset.fallback !== undefined ? Number(targetEl.dataset.fallback) : 0;
          const isInt = targetEl.dataset.int === "1";
          if (isBlur) {
            this.normalizeDecimalFieldEl(targetEl, minVal, fallbackVal, isInt);
          }
          val = this.parseNum(targetEl.value, fallbackVal);
          if (!Number.isFinite(val) || val < 0) val = Math.max(0, fallbackVal);
          if (isInt) val = Math.round(val);
        } else {
          val = targetEl.value;
        }

        const targetList = this.zonesData[this.currentZone];
        const row = targetList[idx];
        if (!row) return;

        const canEditFactor = this.canEditCourseFactor();
        // Phương án B: Khóa tuyệt đối việc chỉnh sửa hệ số môn / hệ số V2 đối với GV thường
        if (!canEditFactor && ((this.currentZone === "v1" && field === "heSoMon") || (this.currentZone === "v2" && field === "heSo"))) {
          return;
        }

        row._edited = true;
        row[field] = val;

        if (this.currentZone === "v1") {
          if (field === "soSV") {
            const newHsl = window.AppUtils ? window.AppUtils.calcClassSizeFactor(val) : 1;
            row.heSoLop = newHsl;
            const hslDisplay = card.querySelector(".v1-heso-lop-display");
            if (hslDisplay) hslDisplay.value = newHsl.toFixed(2);
          } else if (field === "heSoMon" && canEditFactor) {
            row.factorOverrideApproved = true;
          }
        } else if (this.currentZone === "v2") {
          const specialRule = this.findSpecialRule(row);
          const syncSpecialRuleOnCard = (svCount) => {
            const svClean = Math.max(0, Math.round(this.parseNum(svCount, 0)));
            row.soSVThucTe = svClean;
            row.soSV = svClean;
            if (!specialRule || !window.AppUtils || row.factorOverrideApproved) return;

            const evalRes = window.AppUtils.evaluateSpecialCourseRule(specialRule, svClean, row.soGioDinhMuc || specialRule.vuotSoGio);
            if (!evalRes) return;
            row.donViTinh = evalRes.donViTinh;
            row.soLuong = evalRes.soLuong;
            row.soLuongHD = evalRes.soLuong;
            row.soGio = evalRes.donViTinh === "Giờ" ? evalRes.soLuong : (row.soGioDinhMuc || specialRule.vuotSoGio);
            row.heSo = evalRes.heSo;
            row.heSoLop = evalRes.heSo;

            const dvtSel = card.querySelector(".v2-dvt-select");
            if (dvtSel) dvtSel.value = evalRes.donViTinh;
            const slInput = card.querySelector(".v2-soluong-input");
            if (slInput) {
              if (slInput !== targetEl) slInput.value = evalRes.soLuong;
              const shouldLockSl = !canEditFactor && evalRes.isAtOrAbove;
              slInput.disabled = this.isLocked || shouldLockSl;
              slInput.classList.toggle("field-formula", shouldLockSl);
              const slLabel = slInput.closest("div")?.querySelector(".field-label");
              if (slLabel) slLabel.textContent = `Số lượng (${evalRes.donViTinh})`;
            }
            const hsInput = card.querySelector(".v2-heso-input");
            if (hsInput) hsInput.value = evalRes.heSo;
            const svBarInput = card.querySelector(".v2-special-sv-input");
            if (svBarInput && svBarInput !== targetEl) svBarInput.value = svClean;

            const badgeEl = card.querySelector(".v2-special-rule-badge");
            if (badgeEl) {
              badgeEl.classList.remove("mode-default", "mode-student", "mode-override");
              badgeEl.classList.add(evalRes.isAtOrAbove ? "mode-default" : "mode-student");
              badgeEl.textContent = `📐 ${evalRes.summaryLabel}`;
            }
          };

          if (field === "soSVThucTe") {
            syncSpecialRuleOnCard(val);
          } else if (field === "soLuong") {
            row.soLuongHD = val;
            if (row.donViTinh === "SV") {
              row.soSV = val;
              row.soSVThucTe = Math.round(val);
              if (specialRule) syncSpecialRuleOnCard(val);
            } else {
              row.soGio = val;
              if (row.donViTinh === "Giờ") row.soGioDinhMuc = val;
            }
          } else if (field === "soTinChi") {
            row.soTC = val;
          } else if (field === "heSo" && canEditFactor) {
            row.heSoLop = val;
            row.factorOverrideApproved = true;
            const badgeEl = card.querySelector(".v2-special-rule-badge");
            if (badgeEl && specialRule) {
              badgeEl.classList.remove("mode-default", "mode-student");
              badgeEl.classList.add("mode-override");
              badgeEl.textContent = `🔐 Quản lý đã chỉnh hệ số riêng (${val}) — ưu tiên trên quy tắc ${specialRule.khoa || "Khoa"}`;
            }
          }
        } else if (this.currentZone === "v3") {
          if (field === "soLuong") {
            row.soBaiCham = val; row.soSV = val; row.soGio = val;
          } else if (field === "heSo") {
            row.heSoLop = val;
          }
        } else if (this.currentZone === "v4") {
          if (field === "soDe") {
            row.soLuong = val; row.soSV = val; row.soGio = val;
          } else if (field === "heSo") {
            row.heSoLop = val;
          }
        } else if (this.currentZone === "v6") {
          if (field === "cotN") row.soGio = val;
          if (field === "tenMon") row.noiDung = val;
        }

        const qc = this.calcRowQuyChuan(row, this.currentZone);
        row.quyChuan = qc;

        if (this.currentZone === "v1") {
          row.heSo = this.roundNum((this.parseNum(row.heSoLop, 1) || 1) * (this.parseNum(row.heSoMon, 1) || 1), 4);
        } else if (this.currentZone === "v5") {
          row.soGio = qc;
        }

        const qcSpan = card.querySelector(".row-qc-val");
        if (qcSpan) qcSpan.textContent = qc.toFixed(2);

        const zoneTotals = this.calcZoneSemesterTotals(this.currentZone);
        const zoneTotalEl = document.getElementById("currentZoneTotalDisplay");
        if (zoneTotalEl) {
          zoneTotalEl.textContent = this.currentZone === "v6"
            ? `Tổng quy chuẩn NCKH: ${zoneTotals.total.toFixed(2)} giờ`
            : `Tổng vùng: ${zoneTotals.total.toFixed(2)} giờ (HK I: ${zoneTotals.hk1.toFixed(2)} • HK II: ${zoneTotals.hk2.toFixed(2)} • HK Hè: ${zoneTotals.hkHe.toFixed(2)})`;
        }

        if (!isBlur) {
          this.enableSaveBtn();
        }
        this.updateHeaderSummary();
      };

      input.addEventListener(eventName, (e) => applyFieldUpdate(e.target, false));
      if (input.dataset.type === "number") {
        input.addEventListener("blur", (e) => applyFieldUpdate(e.target, true));
      }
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
    const loaiLop = (document.getElementById("newZ_loaiLop")?.value || "").trim().toUpperCase();
    const hocKy = this.normalizeSemesterForSheet(document.getElementById("newZ_hocKy")?.value || "1") || "1";
    const soTinChi = this.parseNum(document.getElementById("newZ_soTinChi")?.value, 0);

    if (this.currentZone === "v1") {
      const soSV = this.parseNum(document.getElementById("newZ_soSV")?.value, 0);
      const heSoLop = window.AppUtils ? window.AppUtils.calcClassSizeFactor(soSV) : 1;
      const heSoMon = this.parseNum(document.getElementById("newZ_heSoMon")?.value, 1) || 1;
      const soGio = this.parseNum(document.getElementById("newZ_soGio")?.value, 0);

      const candidate = { maChu, maSo, tenMon, khoiLop, loaiLop, hocKy };
      const inCatalog = this.isInTkbCatalog(candidate);
      const newItem = this.normalizeIncomingItem({
        maChu, maSo, tenMon, khoiLop, loaiLop, hocKy, soTinChi,
        soSV, heSoLop, heSoMon, soGio,
        syncStatus: inCatalog ? "MATCHED_TKB" : "NOT_IN_TKB",
        _edited: true
      }, "v1");

      if (!this.isMeaningfulRow(newItem)) {
        window.AppUtils.toast("Vui lòng chọn học phần hoặc nhập số giờ giảng dạy!", "warning");
        return;
      }
      this.zonesData.v1.push(newItem);
      this.classes = this.zonesData.v1;
      this.zoneSemesterFilter = "all";
      this.enableSaveBtn();
      this.renderCurrentZone();
      window.AppUtils.toast(
        inCatalog
          ? `Đã thêm ${maChu}${maSo || ""} vào Vùng 1 (khớp TKB — bấm CẬP NHẬT để lưu & đồng bộ TKB).`
          : `Đã thêm ${maChu}${maSo || ""} vào Vùng 1 (lớp ngoài danh mục TKB hiện tại — bấm CẬP NHẬT để lưu).`,
        "success"
      );
      return;
    }

    let soLuong = this.parseNum(document.getElementById("newZ_soLuong")?.value, 0);
    const soSVThucTe = this.currentZone === "v2"
      ? Math.max(0, Math.round(this.parseNum(document.getElementById("newZ_soSVThucTe")?.value, soLuong)))
      : 0;
    const defaultFactor = this.currentZone === "v3" ? 0.04 : (this.currentZone === "v4" ? 0.8 : 1);
    let heSo = this.parseNum(document.getElementById("newZ_heSo")?.value, defaultFactor) || defaultFactor;
    const defaultUnit = this.currentZone === "v3" ? "Bài" : (this.currentZone === "v4" ? "Đề" : "SV");
    let donViTinh = (document.getElementById("newZ_donViTinh")?.value || defaultUnit).trim();
    const lanThi = (document.getElementById("newZ_lanThi")?.value || "1").trim() || "1";

    if (this.currentZone === "v2") {
      const rule = this.findSpecialRule({ maChu, maSo, loaiLop });
      if (rule && window.AppUtils && !this.canEditCourseFactor()) {
        const evalRes = window.AppUtils.evaluateSpecialCourseRule(rule, soSVThucTe, rule.vuotSoGio);
        if (evalRes) {
          donViTinh = evalRes.donViTinh;
          soLuong = evalRes.soLuong;
          heSo = evalRes.heSo;
        }
      }
    }

    const v2SyncStatus = this.currentZone === "v2"
      ? (this.isInTkbCatalog({ maChu, maSo, tenMon, khoiLop, loaiLop, hocKy }) ? "MATCHED_TKB" : "NOT_IN_TKB")
      : undefined;

    const newItem = this.normalizeIncomingItem({
      maChu, maSo, tenMon, khoiLop, loaiLop, hocKy, soTinChi, lanThi,
      donViTinh, soLuong, soLuongHD: soLuong, soSVThucTe, soBaiCham: soLuong, soDe: soLuong,
      heSo, quyChuan: this.roundNum(soLuong * heSo, 2),
      syncStatus: v2SyncStatus,
      _edited: true
    }, this.currentZone);

    if (!this.isMeaningfulRow(newItem)) {
      window.AppUtils.toast("Vui lòng chọn học phần hoặc nhập số lượng!", "warning");
      return;
    }

    this.zonesData[this.currentZone].push(newItem);
    this.zoneSemesterFilter = "all";
    this.enableSaveBtn();
    this.renderCurrentZone();
    window.AppUtils.toast("Đã thêm dòng mới (nhớ bấm CẬP NHẬT để lưu).", "success");
  },

  removeItem(origIdx) {
    if (this.isLocked || ["v5", "v6"].includes(this.currentZone)) return;
    const item = this.zonesData[this.currentZone][origIdx];
    const label = item ? `${item.maChu || ""}${item.maSo || ""} ${item.tenMon || ""}`.trim() : `#${origIdx + 1}`;
    const isTkbZone = this.currentZone === "v1" || this.currentZone === "v2";
    const zoneLabel = this.currentZone === "v1" ? "Vùng 1" : (this.currentZone === "v2" ? "Vùng 2" : "bảng kê");
    const confirmMsg = isTkbZone
      ? `Xóa lớp "${label}" khỏi ${zoneLabel}?\n\nLưu ý: Sau khi bấm CẬP NHẬT, lớp này sẽ bị xóa khỏi bảng kê cá nhân và gỡ mã Giảng viên khỏi sheet TKB nguồn (không xóa dòng gốc trên TKB).`
      : `Xóa dòng "${label}" khỏi bảng kê?`;
    if (!confirm(confirmMsg)) return;

    this.zonesData[this.currentZone].splice(origIdx, 1);
    if (this.currentZone === "v1") this.classes = this.zonesData.v1;
    this.enableSaveBtn();
    this.renderCurrentZone();
  },

  async saveAllChanges() {
    if (this._isSaving) return;

    if (this.isLocked || this.isMasterLocked || (window.TeachersModule && window.TeachersModule.globalIsMasterLocked)) {
      this.applyLockState({
        teacherInfo: this.currentTeacherInfo,
        masterLocked: Boolean(this.isMasterLocked || (window.TeachersModule && window.TeachersModule.globalIsMasterLocked))
      });
      this.renderCurrentZone();
      window.AppUtils.toast(
        this.isMasterLocked
          ? "Hệ thống đang KHÓA TOÀN BỘ (Master Lock), không thể lưu!"
          : "Bảng kê đang bị KHÓA CÁ NHÂN, không thể lưu!",
        "warning"
      );
      return;
    }

    this._isSaving = true;
    this.setSaveButtonState(false);

    try {
      const stripInternal = (obj) => {
        const clean = { ...obj };
        delete clean._edited;
        delete clean._fallbackQc;
        return clean;
      };

      const normalizeList = (list, zKey) => (list || []).map(c => {
        const item = this.normalizeIncomingItem(c, zKey);
        return stripInternal({ ...item, quyChuan: this.calcRowQuyChuan(item, zKey) });
      });

      const normV5 = (this.zonesData.v5 || []).map(c => {
        const qc = this.calcRowQuyChuan(c, "v5");
        return stripInternal({ ...c, soGio: qc, quyChuan: qc });
      });

      const normV6 = (this.zonesData.v6 || []).map(c => {
        const qc = this.calcRowQuyChuan(c, "v6");
        return stripInternal({ ...c, cotN: qc, soGio: qc, quyChuan: qc });
      });

      const normalizedZones = {
        v1: normalizeList(this.zonesData.v1, "v1"),
        v2: normalizeList(this.zonesData.v2, "v2"),
        v3: normalizeList(this.zonesData.v3, "v3"),
        v4: normalizeList(this.zonesData.v4, "v4"),
        v5: normV5,
        v6: normV6
      };

      const breakdown = this.calcKl01Breakdown();
      const tkbSyncChanges = this.computeTkbSyncDiff(normalizedZones.v1, normalizedZones.v2);
      const auditMeta = (window.AuthModule && typeof window.AuthModule.getAuditUserMeta === "function")
        ? window.AuthModule.getAuditUserMeta(this.currentMaGV)
        : {
            requesterMaGV: this.currentMaGV,
            requesterName: this.currentHoTen,
            requesterRole: "GV",
            isAdmin: false,
            isManager: false
          };

      const canApprove = this.canApproveNonTkb();
      const canEditFactor = this.canEditCourseFactor();
      const approvedNonTkbKeys = canApprove
        ? [...(this.zonesData.v1 || []), ...(this.zonesData.v2 || [])]
            .filter(it => it && it.syncStatus === "NOT_IN_TKB" && it.approvedForTkb)
            .map(it => this.getTkbClassKey(it))
            .filter(Boolean)
        : [];
      const factorOverrideKeys = canEditFactor
        ? [...(this.zonesData.v1 || []), ...(this.zonesData.v2 || [])]
            .filter(it => it && it.factorOverrideApproved)
            .map(it => this.getTkbClassKey(it))
            .filter(Boolean)
        : [];

      // Kiểm tra Khóa cá nhân & Master Lock được thực thi nguyên tử trực tiếp trên máy chủ (handleSaveTeacherDetails_)
      // nên chỉ cần 1 lượt gọi HTTP duy nhất, giảm ~50-70% độ trễ lưu!
      const res = await window.GasApi.call("saveTeacherDetails", {
        maGV: this.currentMaGV,
        hoTen: this.currentHoTen,
        fileUrl: this.fileUrl,
        ...auditMeta,
        approvedNonTkbKeys,
        factorOverrideKeys,
        totalQuyChuan: breakdown.grandTotal,
        kl01Breakdown: {
          hk1: breakdown.hk1,
          hk2: breakdown.hk2,
          hkHe: breakdown.hkHe,
          teachingTotal: breakdown.teachingTotal,
          nckhTotal: breakdown.nckhTotal,
          grandTotal: breakdown.grandTotal
        },
        syncToTkb: true,
        tkbSyncChanges,
        classes: normalizedZones.v1,
        zones: normalizedZones
      });

      if (!res || !res.success) {
        if (res && (this.parseBool(res.isLocked) || this.parseBool(res.isMasterLocked))) {
          const isMaster = this.parseBool(res.isMasterLocked);
          if (isMaster && window.TeachersModule && typeof window.TeachersModule.updateMasterLockUI === "function") {
            window.TeachersModule.updateMasterLockUI(true);
          }
          if (this.currentTeacherInfo && !isMaster) {
            this.currentTeacherInfo.isLocked = true;
          }
          this._isSaving = false;
          this.applyLockState({ detailsRes: res, teacherInfo: this.currentTeacherInfo, masterLocked: isMaster || this.isMasterLocked });
          this.hasUnsavedChanges = false;
          this.renderCurrentZone();
          if (window.TeachersModule && typeof window.TeachersModule.filterTeachers === "function") {
            window.TeachersModule.filterTeachers();
          }
        }
        throw new Error((res && res.message) || "Máy chủ từ chối lưu bảng kê!");
      }

      // Chỉ xóa nhãn "Mới từ TKB" và chuyển lớp đã được TBM/TK/PK/ADMIN duyệt thành MATCHED_TKB khi backend xác nhận thành công
      const approvedSet = new Set(approvedNonTkbKeys);
      ["v1", "v2"].forEach(z => {
        (this.zonesData[z] || []).forEach(item => {
          if (item.syncStatus === "NEW_FROM_TKB") item.syncStatus = "MATCHED_TKB";
          if (item.syncStatus === "NOT_IN_TKB" && approvedSet.has(this.getTkbClassKey(item))) {
            item.syncStatus = "MATCHED_TKB";
            item.approvedForTkb = false;
          }
        });
      });

      this.hasUnsavedChanges = false;
      this.captureTkbSnapshot();
      this._isSaving = false;
      this.setSaveButtonState(false);

      // Cập nhật ngay Tổng giờ quy chuẩn (cột Q DS_GV) trên giao diện từ giá trị thực tế backend trả về
      const returnedHours = res.gioQuyChuan ?? res.totalQuyChuan ?? res.data?.gioQuyChuan;
      const effectiveHours = (returnedHours !== undefined && returnedHours !== null && returnedHours !== "")
        ? this.roundNum(this.parseTotalNum(returnedHours, breakdown.grandTotal), 2)
        : breakdown.grandTotal;

      if (this.currentTeacherInfo) {
        this.currentTeacherInfo.gioQuyChuan = effectiveHours;
      }
      if (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers)) {
        const idx = window.TeachersModule.allTeachers.findIndex(
          t => String(t.maGV).toUpperCase() === String(this.currentMaGV).toUpperCase()
        );
        if (idx !== -1) {
          window.TeachersModule.allTeachers[idx] = {
            ...window.TeachersModule.allTeachers[idx],
            gioQuyChuan: effectiveHours
          };
          window.TeachersModule.filterTeachers();
        }
      }

      const pendingCount = Number(res.pendingApprovalCount || (Array.isArray(res.pendingApprovalClasses) ? res.pendingApprovalClasses.length : 0));
      const pendingNote = pendingCount > 0
        ? ` • ⏳ ${pendingCount} lớp ngoài TKB đang chờ TBM/TK/PK/ADMIN duyệt`
        : "";
      const tkbNote = res.tkbSyncSummary ? ` • ${res.tkbSyncSummary}` : "";
      const perfNote = res.perfMs ? ` (${(Number(res.perfMs) / 1000).toFixed(1)}s)` : "";
      const baseMsg = res.message || `Đã lưu bảng kê thành công (Tổng: ${effectiveHours.toFixed(2)} giờ QC)!`;
      window.AppUtils.toast(`${baseMsg}${tkbNote}${pendingNote}${perfNote}`, pendingCount > 0 ? "warning" : "success", 6000);

      this.renderCurrentZone();

      // Làm mới danh sách nền (không chặn nút lưu hoặc giao diện modal)
      if (window.TeachersModule && typeof window.TeachersModule.reloadTeachersList === "function") {
        window.TeachersModule.reloadTeachersList().catch(e => {
          console.warn("⚠️ Làm mới danh sách GV nền sau khi lưu gặp lỗi:", e);
        });
      }
    } catch (err) {
      console.error("❌ [LỖI LƯU BẢNG KÊ]:", err);
      window.AppUtils.toast("Lỗi khi lưu: " + err.message, "error", 5500);
    } finally {
      this._isSaving = false;
      this.setSaveButtonState(this.hasUnsavedChanges);
    }
  }
};
