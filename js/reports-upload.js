// ============================================================================
// MODULE UPLOAD EXCEL TKB, XEM TRƯỚC & XUẤT PDF THÔNG MINH (KL 01b A4 DỌC)
// ============================================================================
window.ReportsModule = {
  currentDownloadUrl: "",
  _pdfPreviewData: null,
  _isExportingPdf: false,
  _pdfPreviewSeq: 0,
  _cachedWorkbook: null,
  _cachedFileName: "",
  _parsedUploadCache: null,
  _isRunningBatchStats: false,
  _isUploadingTkb: false,
  _uploadBound: false,
  UPLOAD_CHUNK_SIZE: 2000,

  init() {
    if (this._uploadBound) return;
    this._uploadBound = true;

    const dropzone = document.getElementById("uploadDropzone");
    const fileInput = document.getElementById("tkbExcelFileInput");
    const sheetSel = document.getElementById("tkbSheetSelect");
    const scopeSel = document.getElementById("uploadSemesterScope");
    if (!dropzone || !fileInput) return;

    dropzone.addEventListener("click", () => fileInput.click());
    dropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fileInput.click();
      }
    });

    ["dragenter", "dragover"].forEach(evt => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add("is-dragover");
      });
    });

    ["dragleave", "drop"].forEach(evt => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove("is-dragover");
      });
    });

    dropzone.addEventListener("drop", (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        this._inspectSelectedFile(files[0]);
      }
    });

    fileInput.addEventListener("change", () => {
      if (fileInput.files && fileInput.files.length > 0) {
        this._inspectSelectedFile(fileInput.files[0]);
      }
    });

    if (sheetSel) {
      sheetSel.addEventListener("change", () => this._analyzeSelectedSheet(true));
    }
    if (scopeSel) {
      scopeSel.addEventListener("change", () => this._renderUploadPreview());
    }
  },

  _normalizeHeaderText(val) {
    const base = window.AppUtils && typeof window.AppUtils.normalizeVietnamese === "function"
      ? window.AppUtils.normalizeVietnamese(val)
      : String(val || "").toLowerCase().trim();
    return base.replace(/[^a-z0-9]+/g, " ").trim();
  },

  _normalizeSemesterVal(rawHk) {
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

  /**
   * Quét dòng Header động (dựa theo từ khóa "Loại lớp" / "Mã ngành" / "Mã số"),
   * chuẩn hóa cột về đúng thứ tự MASTER!TKB (A..AB = 28 cột, bỏ cột thừa AC..AK để giảm ~55% payload).
   */
  parseTkbSheetForUpload(rawRows) {
    const rows = Array.isArray(rawRows) ? rawRows : [];
    const scanLimit = Math.min(rows.length, 30);
    let headerRowIdx = -1;

    for (let r = 0; r < scanLimit; r++) {
      const row = rows[r];
      if (!Array.isArray(row)) continue;
      const norms = row.map(c => this._normalizeHeaderText(c));
      const hasLoaiLop = norms.some(t => t === "loai lop" || t === "loai hinh");
      const hasMaSo = norms.some(t => t === "ma so" || t === "so hieu");
      const hasMaChu = norms.some(t => t === "ma nganh" || t === "ma chu" || t === "ma mon");
      if (hasLoaiLop && (hasMaSo || hasMaChu)) {
        headerRowIdx = r;
        break;
      }
    }

    const usedHeaderFallback = headerRowIdx === -1;
    if (headerRowIdx === -1) headerRowIdx = 0;

    const headerRow = Array.isArray(rows[headerRowIdx]) ? rows[headerRowIdx] : [];
    const normHeaders = headerRow.map(c => this._normalizeHeaderText(c));

    // Map tên cột linh hoạt -> vị trí chuẩn trên MASTER!TKB (0-based A=0..AB=27)
    const findCol = (aliases, fallbackIdx) => {
      for (const alias of aliases) {
        const idx = normHeaders.findIndex(h => h === alias);
        if (idx !== -1) return idx;
      }
      for (const alias of aliases) {
        const idx = normHeaders.findIndex(h => h.includes(alias));
        if (idx !== -1) return idx;
      }
      return fallbackIdx;
    };

    const colMap = {
      namHoc: findCol(["nam hoc"], 0),
      hocKy: findCol(["hoc ky", "hk"], 1),
      maChu: findCol(["ma nganh", "ma chu", "ma mon"], 2),
      maSo: findCol(["ma so", "so hieu"], 3),
      tenMon: findCol(["ten mon hoc", "ten hoc phan", "ten mon"], 4),
      soTC: findCol(["so tc", "so tin chi"], 5),
      khoa: findCol(["khoa"], 6),
      tenLop: findCol(["ten lop"], 7),
      khoiLop: findCol(["ma hieu", "khoi lop"], 8),
      ghiChu: findCol(["ghi chu"], 9),
      loaiLop: findCol(["loai lop", "loai hinh"], 10),
      trangThai: findCol(["trang thai"], 11),
      tuNgay: findCol(["tu ngay"], 12),
      denNgay: findCol(["den ngay"], 13),
      maGV: findCol(["ma giang vien", "ma gv"], 14),
      tenGV: findCol(["ten giang vien", "ten gv", "ho va ten"], 15),
      hinhThuc: findCol(["hinh thuc"], 16),
      hocHam: findCol(["hoc ham hoc vi", "hoc ham"], 17),
      ttGiangDay: findCol(["trang thai giang day"], 18),
      soGio: findCol(["so gio yeu cau", "so gio toi da", "so gio"], 19),
      soSV: findCol(["dang hoc thuc te", "so sinh vien", "so sv", "da dang ky"], 25),
      heSo: findCol(["he so"], 27)
    };

    const parseDec = (val, fallback = "") => {
      if (val === "" || val === null || val === undefined) return fallback;
      const n = window.AppUtils && typeof window.AppUtils.parseDecimalInput === "function"
        ? window.AppUtils.parseDecimalInput(val, NaN)
        : Number(String(val).replace(/,/g, "."));
      return Number.isFinite(n) ? n : fallback;
    };

    const canonicalHeader = [
      "Năm học", "Học kỳ", "Mã ngành", "Mã số", "Tên Môn học", "Số TC", "Khóa", "Tên lớp",
      "Mã hiệu", "Ghi chú", "Loại lớp", "Trạng thái", "Từ ngày", "Đến ngày", "Mã Giảng viên",
      "Tên Giảng viên", "Hình Thức", "Học hàm, Học vị", "Trạng thái Giảng dạy", "Số giờ Yêu cầu",
      "", "", "", "", "", "Đang học Thực tế", "", "Hệ số"
    ];

    const normalizedRows = [];
    const semCounts = { "1": 0, "2": 0, "HÈ": 0 };
    let skippedEmpty = 0;
    let unassignedCount = 0;
    let missingHeSoCount = 0;

    for (let i = headerRowIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      if (!Array.isArray(r)) { skippedEmpty++; continue; }

      const getVal = (idx) => (idx >= 0 && idx < r.length && r[idx] !== undefined && r[idx] !== null) ? r[idx] : "";
      const maChu = String(getVal(colMap.maChu)).trim().toUpperCase();
      const maSoRaw = String(getVal(colMap.maSo)).trim();
      const loaiLop = String(getVal(colMap.loaiLop)).trim().toUpperCase();

      if (!maChu && !maSoRaw) {
        skippedEmpty++;
        continue;
      }

      const hocKyStr = this._normalizeSemesterVal(getVal(colMap.hocKy)) || "1";
      const hocKyCell = hocKyStr === "HÈ" ? "HÈ" : Number(hocKyStr);
      const maSoCell = /^\d+$/.test(maSoRaw) ? Number(maSoRaw) : maSoRaw;
      const maGvStr = String(getVal(colMap.maGV)).trim();
      const tenGvStr = String(getVal(colMap.tenGV)).trim();
      const soTcVal = parseDec(getVal(colMap.soTC), "");
      const soGioVal = parseDec(getVal(colMap.soGio), "");
      const soSvVal = parseDec(getVal(colMap.soSV), "");
      const heSoVal = parseDec(getVal(colMap.heSo), "");

      if (!maGvStr) unassignedCount++;
      if (heSoVal === "") missingHeSoCount++;
      if (semCounts[hocKyStr] !== undefined) semCounts[hocKyStr]++;

      const out = new Array(28).fill("");
      out[0] = String(getVal(colMap.namHoc)).trim();
      out[1] = hocKyCell;
      out[2] = maChu;
      out[3] = maSoCell;
      out[4] = String(getVal(colMap.tenMon)).trim();
      out[5] = soTcVal;
      out[6] = String(getVal(colMap.khoa)).trim();
      out[7] = String(getVal(colMap.tenLop)).trim();
      out[8] = String(getVal(colMap.khoiLop)).trim();
      out[9] = String(getVal(colMap.ghiChu)).trim();
      out[10] = loaiLop;
      out[11] = String(getVal(colMap.trangThai)).trim();
      out[12] = getVal(colMap.tuNgay);
      out[13] = getVal(colMap.denNgay);
      out[14] = maGvStr;
      out[15] = tenGvStr;
      out[16] = String(getVal(colMap.hinhThuc)).trim();
      out[17] = String(getVal(colMap.hocHam)).trim();
      out[18] = String(getVal(colMap.ttGiangDay)).trim();
      out[19] = soGioVal;
      out[25] = soSvVal;
      out[27] = heSoVal;

      normalizedRows.push({ semKey: hocKyStr, row: out });
    }

    return {
      headerRowIdx,
      usedHeaderFallback,
      canonicalHeader,
      normalizedRows,
      semCounts,
      skippedEmpty,
      unassignedCount,
      missingHeSoCount,
      rawTotalRows: rows.length
    };
  },

  _getSelectedTargetSemesters() {
    const scopeVal = document.getElementById("uploadSemesterScope")?.value || "ALL";
    const scopeMap = {
      ALL: ["1", "2", "HÈ"],
      HK2_HE: ["2", "HÈ"],
      HK2: ["2"],
      HE: ["HÈ"],
      HK1: ["1"]
    };
    return { scopeVal, targetSemesters: scopeMap[scopeVal] || ["1", "2", "HÈ"] };
  },

  _analyzeSelectedSheet(autoAdjustScope = true) {
    if (!this._cachedWorkbook) return;
    const sheetSel = document.getElementById("tkbSheetSelect");
    const sheetName = (sheetSel && sheetSel.value) || this._cachedWorkbook.SheetNames[0];
    const targetSheet = this._cachedWorkbook.Sheets[sheetName];
    if (!targetSheet) return;

    const rawRows = XLSX.utils.sheet_to_json(targetSheet, { header: 1, defval: "" });
    const parsed = this.parseTkbSheetForUpload(rawRows);
    parsed.sheetName = sheetName;
    this._parsedUploadCache = parsed;

    // Bảo vệ thông minh: Nếu file chỉ có HK II (hoặc HK II + Hè, không có HK I), tự gợi ý chọn phạm vi tương ứng để tránh xóa nhầm HK I!
    const scopeSel = document.getElementById("uploadSemesterScope");
    if (autoAdjustScope && scopeSel && parsed.normalizedRows.length > 0) {
      const c1 = parsed.semCounts["1"];
      const c2 = parsed.semCounts["2"];
      const cHe = parsed.semCounts["HÈ"];
      if (c1 === 0 && c2 > 0 && cHe > 0) scopeSel.value = "HK2_HE";
      else if (c1 === 0 && c2 > 0 && cHe === 0) scopeSel.value = "HK2";
      else if (c1 === 0 && c2 === 0 && cHe > 0) scopeSel.value = "HE";
      else if (c1 > 0 && c2 === 0 && cHe === 0) scopeSel.value = "HK1";
      else scopeSel.value = "ALL";
    }

    this._renderUploadPreview();
  },

  _renderUploadPreview() {
    const box = document.getElementById("uploadPreviewBox");
    const parsed = this._parsedUploadCache;
    if (!box || !parsed) return;

    const esc = window.AppUtils.escapeHtml;
    const { scopeVal, targetSemesters } = this._getSelectedTargetSemesters();
    const semSet = new Set(targetSemesters);
    const filtered = parsed.normalizedRows.filter(x => semSet.has(x.semKey));
    const totalChunks = Math.max(1, Math.ceil(filtered.length / this.UPLOAD_CHUNK_SIZE));

    const warnings = [];
    if (parsed.usedHeaderFallback) {
      warnings.push("Không tìm thấy dòng tiêu đề chuẩn có chữ 'Loại lớp' — đang ánh xạ theo thứ tự cột mặc định của MASTER!TKB (A..AB). Vui lòng kiểm tra kỹ 5 dòng xem trước bên dưới!");
    }
    if (scopeVal === "ALL" && parsed.semCounts["1"] === 0 && (parsed.semCounts["2"] > 0 || parsed.semCounts["HÈ"] > 0)) {
      warnings.push("⚠️ Cảnh báo: File Excel này KHÔNG có dữ liệu HK I (0 dòng), nhưng bạn đang chọn phạm vi 'Tất cả học kỳ'. Nên đổi sang 'Chỉ HK II & HK Hè' để giữ nguyên HK I trên MASTER!TKB!");
    }
    if (parsed.missingHeSoCount > 0) {
      warnings.push(`ℹ️ Có ${parsed.missingHeSoCount} dòng chưa có Hệ số trong file Excel — máy chủ sẽ tự động tra cứu bù từ sheet DM_HOC_PHAN.`);
    }

    const warnHtml = warnings.length > 0
      ? warnings.map(w => `<div class="upload-warn-callout">${esc(w)}</div>`).join("")
      : "";

    const sampleRows = filtered.slice(0, 5).map(({ row }) => `
      <tr>
        <td>${esc(row[1])}</td>
        <td><strong>${esc(row[2])}${esc(row[3])}</strong></td>
        <td>${esc(row[8])}</td>
        <td>${esc(row[10])}</td>
        <td>${esc(row[14] || "—")}</td>
        <td>${esc(row[19] === "" ? "—" : row[19])}</td>
        <td>${esc(row[25] === "" ? "—" : row[25])}</td>
        <td>${esc(row[27] === "" ? "(Tra DMHP)" : row[27])}</td>
      </tr>
    `).join("");

    const previewTable = filtered.length > 0 ? `
      <div class="upload-preview-table-wrap">
        <table class="upload-preview-table">
          <thead>
            <tr>
              <th>HK</th><th>Mã HP</th><th>Khối</th><th>Loại</th><th>Mã GV</th><th>Số giờ</th><th>Số SV</th><th>Hệ số</th>
            </tr>
          </thead>
          <tbody>${sampleRows}</tbody>
        </table>
      </div>
    ` : `<div class="upload-warn-callout">⚠️ Không có dòng nào khớp với phạm vi học kỳ đang chọn (${esc(targetSemesters.join(", "))}).</div>`;

    const rulesMap = (window.DetailsModule && window.DetailsModule.specialRulesMap)
      ? window.DetailsModule.specialRulesMap
      : (window.CoursesModule && Array.isArray(window.CoursesModule.specialRules) && window.AppUtils
          ? window.AppUtils.buildSpecialRulesMap(window.CoursesModule.specialRules)
          : {});
    let specialRuleHits = 0;
    if (window.AppUtils && Object.keys(rulesMap).length > 0) {
      filtered.forEach(r => {
        const key = window.AppUtils.makeSpecialRuleKey(r[2], r[3], r[10]);
        if (key && rulesMap[key]) specialRuleHits++;
      });
    }
    const specialRulePill = specialRuleHits > 0
      ? `<span class="upload-stat-pill info">📐 Quy tắc SV đặc biệt: ${specialRuleHits} dòng</span>`
      : "";

    box.hidden = false;
    box.innerHTML = `
      <div><strong>🔎 Kiểm tra trước khi tải lên — Sheet <code>${esc(parsed.sheetName)}</code></strong> (Header dòng ${parsed.headerRowIdx + 1})</div>
      <div class="upload-stat-pills">
        <span class="upload-stat-pill ok">✅ Sẽ gửi: ${filtered.length} / ${parsed.normalizedRows.length} dòng</span>
        <span class="upload-stat-pill info">HK I: ${parsed.semCounts["1"]}</span>
        <span class="upload-stat-pill info">HK II: ${parsed.semCounts["2"]}</span>
        <span class="upload-stat-pill info">HK Hè: ${parsed.semCounts["HÈ"]}</span>
        ${specialRulePill}
        <span class="upload-stat-pill ${parsed.unassignedCount > 0 ? "warn" : "ok"}">Chưa gán GV: ${parsed.unassignedCount}</span>
        <span class="upload-stat-pill">📦 Chia ${totalChunks} lô (${this.UPLOAD_CHUNK_SIZE} dòng/lô)</span>
      </div>
      ${warnHtml}
      ${previewTable}
    `;
  },

  _inspectSelectedFile(file) {
    const metaBox = document.getElementById("uploadFileMeta");
    const sheetRow = document.getElementById("uploadSheetSelectRow");
    const sheetSel = document.getElementById("tkbSheetSelect");
    const logBox = document.getElementById("uploadResultLog");
    const postBox = document.getElementById("uploadPostActionBox");
    const previewBox = document.getElementById("uploadPreviewBox");

    this._cachedWorkbook = null;
    this._parsedUploadCache = null;
    this._cachedFileName = file.name;

    if (typeof XLSX === "undefined") {
      window.AppUtils.toast("Chưa tải được thư viện SheetJS. Vui lòng kiểm tra kết nối mạng!", "error");
      return;
    }

    const esc = window.AppUtils.escapeHtml;
    const sizeKb = (file.size / 1024).toFixed(1);
    if (metaBox) {
      metaBox.hidden = false;
      metaBox.innerHTML = `⏳ Đang phân tích file <strong>${esc(file.name)}</strong> (${sizeKb} KB)...`;
    }
    if (logBox) logBox.innerHTML = "";
    if (postBox) { postBox.hidden = true; postBox.innerHTML = ""; }
    if (previewBox) previewBox.hidden = true;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: "array" });
        this._cachedWorkbook = workbook;

        const sheets = workbook.SheetNames || [];
        if (sheets.length === 0) {
          throw new Error("File Excel không có sheet dữ liệu nào.");
        }

        if (sheetRow && sheetSel) {
          sheetRow.hidden = sheets.length <= 1;
          sheetSel.innerHTML = sheets.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join("");
        }

        this._analyzeSelectedSheet(true);
        const totalParsed = this._parsedUploadCache ? this._parsedUploadCache.normalizedRows.length : 0;
        if (metaBox) {
          metaBox.innerHTML = `✅ Đã chọn: <strong>${esc(file.name)}</strong> (${sizeKb} KB) • ${sheets.length} sheet • Nhận diện: <strong>${totalParsed}</strong> dòng dữ liệu hợp lệ`;
        }
      } catch (err) {
        this._cachedWorkbook = null;
        this._parsedUploadCache = null;
        if (metaBox) {
          metaBox.innerHTML = `<span style="color:var(--danger); font-weight:600;">❌ Không đọc được file: ${esc(err.message)}</span>`;
        }
      }
    };
    reader.onerror = () => {
      this._cachedWorkbook = null;
      this._parsedUploadCache = null;
      if (metaBox) {
        metaBox.innerHTML = `<span style="color:var(--danger); font-weight:600;">❌ Lỗi đọc file từ thiết bị. Vui lòng thử lại!</span>`;
      }
    };
    reader.readAsArrayBuffer(file);
  },

  goToPendingSyncTeachers() {
    if (window.AppMain && typeof window.AppMain.switchTab === "function") {
      window.AppMain.switchTab("tab-teachers");
    }
    const statusSel = document.getElementById("filterStatusSelect");
    if (statusSel) statusSel.value = "pending-sync";
    const onlyPendingChk = document.getElementById("syncOnlyPendingChk");
    if (onlyPendingChk) onlyPendingChk.checked = true;
    if (window.TeachersModule) {
      if (typeof window.TeachersModule.toggleSmartSyncPanel === "function") {
        window.TeachersModule.toggleSmartSyncPanel(true);
      }
      if (typeof window.TeachersModule.filterTeachers === "function") {
        window.TeachersModule.filterTeachers();
      }
    }
  },

  async uploadTkbExcel() {
    if (this._isUploadingTkb) return;
    const fileInput = document.getElementById("tkbExcelFileInput");
    const logBox = document.getElementById("uploadResultLog");
    const postBox = document.getElementById("uploadPostActionBox");
    const btn = document.getElementById("btnUploadTkb");
    const progBox = document.getElementById("uploadProgressContainer");
    const progBar = document.getElementById("uploadProgressBar");
    const progPct = document.getElementById("uploadProgressPercent");
    const progLbl = document.getElementById("uploadProgressLabel");
    const progTrack = document.getElementById("uploadProgressTrack");
    const esc = window.AppUtils.escapeHtml;

    if (!this._cachedWorkbook) {
      if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        window.AppUtils.toast("Vui lòng chọn file Excel (.xlsx, .xls, .csv) trước khi tải lên!", "warning");
        return;
      }
      this._inspectSelectedFile(fileInput.files[0]);
      window.AppUtils.toast("Đang đọc file Excel, vui lòng bấm lại sau 1 giây.", "info");
      return;
    }

    if (!this._parsedUploadCache) {
      this._analyzeSelectedSheet(false);
    }

    const parsed = this._parsedUploadCache;
    const { scopeVal, targetSemesters } = this._getSelectedTargetSemesters();
    const semSet = new Set(targetSemesters);
    const filteredRows = (parsed ? parsed.normalizedRows : [])
      .filter(x => semSet.has(x.semKey))
      .map(x => x.row);

    if (filteredRows.length === 0) {
      window.AppUtils.toast(`Không có dòng nào thuộc phạm vi học kỳ (${targetSemesters.join(", ")}) để tải lên!`, "warning");
      return;
    }

    // Bảo vệ chống ghi đè mất HK I nếu file thiếu HK I nhưng Admin cố tình để ALL
    if (scopeVal === "ALL" && parsed.semCounts["1"] === 0) {
      const proceed = confirm(
        "⚠️ CẢNH BÁO QUAN TRỌNG:\n\n" +
        "File Excel này KHÔNG CÓ DỮ LIỆU HK I (0 dòng), nhưng bạn đang chọn phạm vi 'Tất cả học kỳ'.\n" +
        "Nếu tiếp tục, dữ liệu HK I trên MASTER!TKB có thể bị xóa!\n\n" +
        "Bấm Cancel để đổi phạm vi sang 'Chỉ HK II & HK Hè', hoặc OK nếu bạn thực sự muốn tiếp tục."
      );
      if (!proceed) return;
    }

    const preserveSplitV2 = document.getElementById("uploadPreserveSplitV2Chk")?.checked !== false;
    const preserveApprovedFactors = document.getElementById("uploadPreserveApprovedFactorsChk")?.checked !== false;
    const markAffectedTeachers = document.getElementById("uploadMarkAffectedChk")?.checked !== false;
    const auditMeta = (window.AuthModule && typeof window.AuthModule.getAuditUserMeta === "function")
      ? window.AuthModule.getAuditUserMeta()
      : {};

    const chunkSize = this.UPLOAD_CHUNK_SIZE;
    const totalChunks = Math.max(1, Math.ceil(filteredRows.length / chunkSize));
    const uploadId = `UPL_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const setProgress = (pct, label) => {
      if (progBox) progBox.hidden = false;
      if (progBar) progBar.style.width = `${pct}%`;
      if (progPct) progPct.textContent = `${pct}%`;
      if (progTrack) progTrack.setAttribute("aria-valuenow", String(pct));
      if (progLbl) progLbl.textContent = label;
    };

    this._isUploadingTkb = true;
    btn.disabled = true;
    btn.textContent = "⏳ Đang tải lên theo lô...";
    if (postBox) { postBox.hidden = true; postBox.innerHTML = ""; }
    if (logBox) {
      logBox.innerHTML = `⏳ Bắt đầu gửi <strong>${filteredRows.length}</strong> dòng đã chuẩn hóa (${totalChunks} lô) — Phạm vi: <strong>${esc(targetSemesters.join(", "))}</strong>...`;
    }

    try {
      let finalRes = null;
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const slice = filteredRows.slice(start, start + chunkSize);
        const isFirstChunk = chunkIndex === 0;
        const isFinalChunk = chunkIndex === totalChunks - 1;

        // Kèm dòng tiêu đề chuẩn ở lô đầu tiên để tương thích tuyệt đối với GAS backend
        const chunkPayloadRows = isFirstChunk ? [parsed.canonicalHeader, ...slice] : slice;
        const pct = Math.min(95, Math.round(((chunkIndex + 0.5) / totalChunks) * 100));
        setProgress(pct, `⏳ Đang gửi lô ${chunkIndex + 1}/${totalChunks} (${start + 1}–${start + slice.length}/${filteredRows.length} dòng)...`);

        const res = await window.GasApi.call("importTkbData", {
          schemaVersion: "tkb_normalized_v2",
          uploadId: uploadId,
          chunkIndex: chunkIndex,
          totalChunks: totalChunks,
          isFirstChunk: isFirstChunk,
          isFinalChunk: isFinalChunk,
          rows: chunkPayloadRows,
          targetSemesters: targetSemesters,
          semesterScope: scopeVal,
          preserveSplitV2: preserveSplitV2,
          preserveApprovedFactors: preserveApprovedFactors,
          markAffectedTeachers: markAffectedTeachers,
          ...auditMeta
        });

        if (!res || !res.success) {
          throw new Error((res && res.message) || `Lô ${chunkIndex + 1}/${totalChunks} thất bại!`);
        }
        finalRes = res;
      }

      setProgress(100, `✅ Hoàn tất đồng bộ ${filteredRows.length} dòng lên MASTER!TKB!`);
      const affectedCount = Number(finalRes?.affectedCount || (Array.isArray(finalRes?.affectedMaGv) ? finalRes.affectedMaGv.length : 0));
      const affectedHint = affectedCount > 0
        ? `<br/><span style="color:#1d4ed8;">🔄 Phát hiện <strong>${affectedCount}</strong> giảng viên có biến động lớp (đã đánh dấu CHỜ_ĐỒNG_BỘ).</span>`
        : "";
      const msg = esc((finalRes && finalRes.message) || `Đã đồng bộ thành công ${filteredRows.length} dòng TKB!`);
      if (logBox) logBox.innerHTML = `<span style="color:var(--success); font-weight:700;">✅ ${msg}</span>${affectedHint}`;

      if (postBox && affectedCount > 0) {
        postBox.hidden = false;
        postBox.innerHTML = `
          <button type="button" class="btn-info btn-sm" onclick="window.ReportsModule.goToPendingSyncTeachers()">
            ⚡ Chuyển sang Tab 1 &amp; Lọc ${affectedCount} GV chờ đồng bộ
          </button>
        `;
      }

      window.AppUtils.toast((finalRes && finalRes.message) || "Đồng bộ TKB thành công!", "success", 5500);
      if (window.TeachersModule && typeof window.TeachersModule.reloadTeachersList === "function") {
        window.TeachersModule.reloadTeachersList();
      }
    } catch (err) {
      if (progBox) progBox.hidden = true;
      if (logBox) logBox.innerHTML = `<span style="color:var(--danger); font-weight:700;">❌ Lỗi tải lên: ${esc(err.message)}</span>`;
      window.AppUtils.toast("Lỗi tải lên: " + err.message, "error", 6000);
    } finally {
      this._isUploadingTkb = false;
      btn.disabled = false;
      btn.textContent = "🚀 Tải lên & Đồng bộ TKB";
    }
  },

  isCurrentUserManager() {
    const user = (window.AuthModule && window.AuthModule.currentUser) || {};
    return Boolean(user.isAdmin || user.isManager);
  },

  _revokePdfBlobUrl() {
    if (this._pdfPreviewData && this._pdfPreviewData.blobUrl) {
      try { URL.revokeObjectURL(this._pdfPreviewData.blobUrl); } catch (_) {}
      this._pdfPreviewData.blobUrl = "";
    }
  },

  _base64ToPdfBlob(base64Str) {
    const byteChars = atob(base64Str);
    const byteNumbers = new Uint8Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    return new Blob([byteNumbers], { type: "application/pdf" });
  },

  _triggerPdfBlobDownload(blob, filename) {
    const dlUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = dlUrl;
    a.download = filename || "BangKe_KL01a.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 15000);
  },

  _renderFallbackPanel(message, googleSheetPdfUrl, needsScopeAuth) {
    const fallbackEl = document.getElementById("previewFallbackState");
    const iframe = document.getElementById("previewIframe");
    if (iframe) {
      iframe.hidden = true;
      iframe.src = "about:blank";
    }
    if (!fallbackEl) return;

    const esc = window.AppUtils ? window.AppUtils.escapeHtml : (s => String(s || ""));
    const user = (window.AuthModule && window.AuthModule.currentUser) || {};
    const adminHint = (needsScopeAuth && user.isAdmin)
      ? `<p style="font-size:12px; color:#b45309; background:#fef3c7; padding:8px 10px; border-radius:6px; border:1px solid #fcd34d;">
           🔐 <strong>Lưu ý Quản trị viên:</strong> Hãy mở trình soạn thảo Google Apps Script, chọn hàm <code>authorizePdfExportPermissions</code> và nhấn <strong>Chạy (Run)</strong> 1 lần duy nhất để cấp quyền <code>UrlFetchApp</code> xuất PDF tự động ẩn dòng trống.
         </p>`
      : "";

    fallbackEl.innerHTML = `
      <div class="pdf-fallback-card">
        <h3>📑 Xuất / In PDF trực tiếp từ Google Sheet</h3>
        <p>${esc(message || "Không thể kết xuất PDF tự động trên máy chủ lúc này. Bạn có thể bấm nút bên dưới để ra lệnh xuất PDF trực tiếp từ Google Sheet (A4 Dọc, lề hẹp, vừa trang ngang).")}</p>
        ${adminHint}
        <div class="pdf-fallback-actions">
          ${googleSheetPdfUrl
            ? `<button type="button" class="btn-success" onclick="window.ReportsModule.openGoogleSheetPdfFallback()">📑 Tải / In PDF từ Google Sheet</button>`
            : ""}
          <button type="button" class="btn-outline" onclick="window.ReportsModule.openSmartPdfPreview(window.ReportsModule._pdfPreviewData && window.ReportsModule._pdfPreviewData.maGV)">🔄 Thử xuất lại</button>
        </div>
      </div>
    `;
    fallbackEl.hidden = false;
  },

  async openSmartPdfPreview(maGVOpt = "") {
    const dm = window.DetailsModule;
    const detailsModal = document.getElementById("detailsModal");
    const isDetailsOpen = Boolean(detailsModal && detailsModal.open && dm && dm.currentMaGV);
    const user = (window.AuthModule && window.AuthModule.currentUser) || {};

    const targetMaGV = String(maGVOpt || (isDetailsOpen ? dm.currentMaGV : user.maGV) || "").trim();
    if (!targetMaGV) {
      window.AppUtils.toast("Không xác định được mã giảng viên để xuất bảng kê PDF.", "warning");
      return;
    }

    if (isDetailsOpen && dm.hasUnsavedChanges && !dm.isLocked) {
      window.AppUtils.toast("Lưu ý: Bạn có thay đổi chưa lưu — hãy bấm CẬP NHẬT trước nếu muốn PDF phản ánh dữ liệu mới nhất trên Google Sheet.", "warning", 5000);
    }

    const mySeq = (this._pdfPreviewSeq || 0) + 1;
    this._pdfPreviewSeq = mySeq;

    this._revokePdfBlobUrl();

    const modal = document.getElementById("previewModal");
    const titleEl = document.getElementById("previewModalTitle");
    const summaryEl = document.getElementById("pdfPreviewSummaryText");
    const badgesEl = document.getElementById("pdfPreviewBadges");
    const iframe = document.getElementById("previewIframe");
    const loadingEl = document.getElementById("previewLoadingState");
    const fallbackEl = document.getElementById("previewFallbackState");
    const directLink = document.getElementById("previewOpenDirectLink");
    const dlBtn = document.getElementById("btnDownloadSmartPdf");
    const printBtn = document.getElementById("btnPrintSmartPdf");

    const allTeachers = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
      ? window.TeachersModule.allTeachers
      : [];
    const foundMeta = allTeachers.find(t => String(t.maGV || "").trim().toUpperCase() === targetMaGV.toUpperCase());
    const hoTen = (isDetailsOpen && String(dm.currentMaGV).toUpperCase() === targetMaGV.toUpperCase() && dm.currentHoTen)
      || (foundMeta && foundMeta.hoTen)
      || (String(user.maGV || "").trim().toUpperCase() === targetMaGV.toUpperCase() ? user.hoTen : "")
      || targetMaGV;

    if (modal && !modal.open) modal.showModal();
    if (titleEl) titleEl.textContent = `📄 Xuất PDF Nguyên mẫu Google Sheet: ${hoTen} (${targetMaGV})`;
    if (summaryEl) summaryEl.textContent = "✨ Xuất nguyên mẫu Google Sheet (KL 01a)";
    if (badgesEl) {
      badgesEl.innerHTML = `
        <span class="pdf-opt-badge">A4 Dọc • Scale vừa trang</span>
        <span class="pdf-opt-badge">Lề hẹp • Ẩn dòng trống</span>
        <span class="pdf-opt-badge">Lặp thông tin GV (dòng 1–9)</span>
      `;
    }
    if (directLink) {
      directLink.hidden = true;
      directLink.href = "#";
    }
    if (fallbackEl) {
      fallbackEl.hidden = true;
      fallbackEl.innerHTML = "";
    }
    if (iframe) {
      iframe.hidden = true;
      iframe.removeAttribute("srcdoc");
      iframe.src = "about:blank";
    }
    if (loadingEl) {
      loadingEl.textContent = `⏳ Đang xử lý mẫu Google Sheet [${targetMaGV}] (ẩn dòng trống các vùng, căn lề A4 Dọc, lặp tiêu đề GV) và tạo PDF...`;
      loadingEl.hidden = false;
    }
    if (dlBtn) {
      dlBtn.disabled = true;
      dlBtn.textContent = "⏳ Đang tạo PDF...";
    }
    if (printBtn) printBtn.disabled = true;

    this._pdfPreviewData = {
      maGV: targetMaGV,
      hoTen,
      pdfBlob: null,
      blobUrl: "",
      filename: `BangKe_KL01a_${targetMaGV}.pdf`,
      googleSheetPdfUrl: "",
      sheetUrl: "",
      stats: null,
      fallbackOnly: false
    };
    this.currentDownloadUrl = "";
    this._isExportingPdf = true;

    try {
      const res = await window.GasApi.call("exportPersonalPdf", {
        maGV: targetMaGV,
        hoTen: hoTen
      });
      if (mySeq !== this._pdfPreviewSeq) return;

      if (loadingEl) loadingEl.hidden = true;

      if (!res || !res.success) {
        this._renderFallbackPanel(
          (res && res.message) || "Không thể xuất PDF bảng kê từ Google Sheet.",
          (res && res.googleSheetPdfUrl) || "",
          Boolean(res && res.needsScopeAuth)
        );
        window.AppUtils.toast((res && res.message) || "Không thể xuất PDF bảng kê!", "error", 5000);
        return;
      }

      this._pdfPreviewData.filename = res.filename || this._pdfPreviewData.filename;
      this._pdfPreviewData.googleSheetPdfUrl = res.googleSheetPdfUrl || "";
      this._pdfPreviewData.stats = res.stats || null;
      this._pdfPreviewData.fallbackOnly = Boolean(res.fallbackOnly);
      this.currentDownloadUrl = res.googleSheetPdfUrl || "";

      const canOpenSheet = this.isCurrentUserManager() && Boolean(res.sheetUrl);
      this._pdfPreviewData.sheetUrl = canOpenSheet ? res.sheetUrl : "";
      if (directLink) {
        if (canOpenSheet) {
          directLink.href = res.sheetUrl;
          directLink.hidden = false;
        } else {
          directLink.href = "#";
          directLink.hidden = true;
        }
      }

      if (res.stats && badgesEl) {
        const hiddenCnt = Number(res.stats.hiddenRowsCount || 0);
        const frozenCnt = Number(res.stats.frozenRows || 9);
        badgesEl.innerHTML = `
          <span class="pdf-opt-badge">A4 Dọc • Scale vừa trang</span>
          <span class="pdf-opt-badge">Đã ẩn ${hiddenCnt} dòng trống</span>
          <span class="pdf-opt-badge">Lặp tiêu đề GV (dòng 1–${frozenCnt})</span>
          <span class="pdf-opt-badge">Không thay đổi file gốc</span>
        `;
      }

      if (res.pdfBase64 && !res.fallbackOnly) {
        const pdfBlob = this._base64ToPdfBlob(res.pdfBase64);
        const blobUrl = URL.createObjectURL(pdfBlob);
        this._pdfPreviewData.pdfBlob = pdfBlob;
        this._pdfPreviewData.blobUrl = blobUrl;

        if (iframe) {
          iframe.hidden = false;
          iframe.src = `${blobUrl}#view=FitH`;
        }
        window.AppUtils.toast("✅ Đã tạo PDF nguyên mẫu Google Sheet (ẩn dòng trống, A4 Dọc)!", "success", 3500);
      } else {
        this._renderFallbackPanel(
          res.message || "Chuyển sang lệnh xuất PDF trực tiếp từ Google Sheet (A4 Dọc, lề hẹp, co gọn 1 trang).",
          res.googleSheetPdfUrl || "",
          Boolean(res.needsScopeAuth)
        );
      }
    } catch (err) {
      if (mySeq !== this._pdfPreviewSeq) return;
      if (loadingEl) loadingEl.hidden = true;
      this._renderFallbackPanel(
        "Lỗi kết nối khi xuất PDF: " + (err && err.message ? err.message : String(err)),
        this._pdfPreviewData.googleSheetPdfUrl || "",
        false
      );
    } finally {
      if (mySeq === this._pdfPreviewSeq) {
        this._isExportingPdf = false;
        if (dlBtn) {
          dlBtn.disabled = false;
          dlBtn.textContent = "📥 Tải file PDF (.pdf)";
        }
        if (printBtn) printBtn.disabled = false;
      }
    }
  },

  openPersonalPreview() {
    return this.openSmartPdfPreview();
  },

  closePersonalPreview() {
    const modal = document.getElementById("previewModal");
    const iframe = document.getElementById("previewIframe");
    if (iframe) {
      iframe.removeAttribute("srcdoc");
      iframe.src = "about:blank";
    }
    this._revokePdfBlobUrl();
    if (modal && modal.open) modal.close();
  },

  async downloadSmartPdf() {
    if (this._isExportingPdf) return;
    const data = this._pdfPreviewData;
    if (!data || !data.maGV) {
      window.AppUtils.toast("Chưa có dữ liệu bảng kê để tải PDF.", "warning");
      return;
    }

    if (data.pdfBlob) {
      this._triggerPdfBlobDownload(data.pdfBlob, data.filename);
      window.AppUtils.toast(`✅ Đã tải file PDF nguyên mẫu: ${data.filename}`, "success", 4000);
      return;
    }

    // Nếu chưa có PDF blob (chế độ fallback), chuyển sang tải PDF trực tiếp từ Google Sheet
    if (data.googleSheetPdfUrl) {
      window.AppUtils.toast("📑 Đang mở lệnh tải PDF từ Google Sheet (A4 Dọc, lề hẹp, co gọn 1 trang).", "info", 4500);
      window.open(data.googleSheetPdfUrl, "_blank", "noopener,noreferrer");
      return;
    }

    await this.openGoogleSheetPdfFallback();
  },

  printSmartPdf() {
    const data = this._pdfPreviewData;
    const iframe = document.getElementById("previewIframe");

    if (data && data.blobUrl) {
      const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
      if (isMobile) {
        window.open(data.blobUrl, "_blank", "noopener,noreferrer");
        return;
      }
      try {
        if (iframe && iframe.contentWindow) {
          iframe.contentWindow.focus();
          iframe.contentWindow.print();
          return;
        }
      } catch (_) {}
      window.open(data.blobUrl, "_blank", "noopener,noreferrer");
      return;
    }

    this.openGoogleSheetPdfFallback();
  },

  async openGoogleSheetPdfFallback() {
    const data = this._pdfPreviewData;
    const maGV = (data && data.maGV)
      || (window.DetailsModule && window.DetailsModule.currentMaGV)
      || (window.AuthModule && window.AuthModule.currentUser && window.AuthModule.currentUser.maGV);
    if (!maGV) return;

    let pdfUrl = (data && data.googleSheetPdfUrl) || this.currentDownloadUrl || "";
    if (!pdfUrl) {
      const res = await window.GasApi.call("previewPersonalReport", { maGV });
      if (res && res.success && res.pdfExportUrl) {
        pdfUrl = res.pdfExportUrl;
        this.currentDownloadUrl = pdfUrl;
        if (data) data.googleSheetPdfUrl = pdfUrl;
      }
    }

    if (pdfUrl) {
      window.open(pdfUrl, "_blank", "noopener,noreferrer");
      window.AppUtils.toast("📑 Đang mở lệnh in / xuất PDF trực tiếp từ Google Sheet (A4 Dọc, lề hẹp, vừa trang ngang).", "info", 4500);
    } else {
      window.AppUtils.toast("Không tìm thấy file Google Sheet cá nhân để xuất PDF dự phòng.", "warning", 4500);
    }
  },

  async openCurrentTeacherSheet() {
    if (!this.isCurrentUserManager()) {
      window.AppUtils.toast("Chức năng mở Google Sheet gốc chỉ dành cho cấp Quản lý. Giảng viên vui lòng dùng Xem & Tải PDF.", "info", 4500);
      return;
    }
    const maGV = (window.DetailsModule && window.DetailsModule.currentMaGV) || "";
    if (!maGV) return;
    const res = await window.GasApi.call("previewPersonalReport", { maGV });
    if (res && res.success && res.sheetUrl) {
      window.open(res.sheetUrl, "_blank", "noopener,noreferrer");
    } else {
      window.AppUtils.toast(res ? res.message : "Không tìm thấy link Google Sheet của giảng viên này!", "warning");
    }
  },

  /**
   * Xuất danh sách giảng viên đang lọc ra file Excel tổng hợp nhanh (Mẫu KL 04 tóm tắt - chỉ Quản lý).
   */
  exportFilteredTeachersExcel() {
    if (!this.isCurrentUserManager()) {
      window.AppUtils.toast("Chức năng xuất Excel danh sách tổng hợp chỉ dành cho cấp Quản lý.", "warning");
      return;
    }
    if (typeof XLSX === "undefined") {
      window.AppUtils.toast("Thư viện xuất Excel chưa sẵn sàng!", "error");
      return;
    }
    const list = (window.TeachersModule && window.TeachersModule.filteredTeachers) || [];
    if (list.length === 0) {
      window.AppUtils.toast("Danh sách giảng viên đang trống!", "warning");
      return;
    }

    let totalHours = 0;
    const aoa = [
      ["ĐẠI HỌC DUY TÂN — BẢNG TỔNG HỢP NHANH KHỐI LƯỢNG GIẢNG DẠY"],
      [`Ngày xuất: ${new Date().toLocaleString("vi-VN")} • Số lượng: ${list.length} giảng viên`],
      [],
      ["STT", "Mã GV (MYDTU)", "Họ và tên", "Khoa", "Bộ môn", "Tổng giờ quy chuẩn", "Trạng thái khóa"]
    ];

    list.forEach((t, idx) => {
      const h = window.AppUtils.roundNumber(t.gioQuyChuan, 2);
      totalHours += h;
      aoa.push([
        idx + 1,
        String(t.maGV || ""),
        String(t.hoTen || ""),
        String(t.khoa || ""),
        String(t.boMon || ""),
        h,
        t.isLocked ? "Đã khóa" : "Đang mở"
      ]);
    });

    aoa.push(["", "", "TỔNG CỘNG", "", "", window.AppUtils.roundNumber(totalHours, 2), ""]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 6 }, { wch: 16 }, { wch: 28 }, { wch: 24 }, { wch: 22 }, { wch: 20 }, { wch: 15 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "TongHop_KL04");
    XLSX.writeFile(wb, `ThongKe_KhoiLuong_DTU_${new Date().toISOString().slice(0, 10)}.xlsx`);
    window.AppUtils.toast(`Đã xuất Excel danh sách ${list.length} giảng viên!`, "success");
  },

  async exportBatchReport() {
    if (this._isRunningBatchStats) return;
    const list = window.TeachersModule.filteredTeachers;
    if (!list || list.length === 0) {
      window.AppUtils.toast("Danh sách giảng viên đang trống!", "warning");
      return;
    }

    if (!confirm(`Chạy thống kê và cập nhật Tổng giờ quy chuẩn cho ${list.length} giảng viên đang lọc?`)) return;

    const progBox = document.getElementById("syncProgressContainer");
    const progBar = document.getElementById("syncProgressBar");
    const progPct = document.getElementById("syncProgressPercent");
    const progLbl = document.getElementById("syncProgressLabel");
    const progTrack = document.getElementById("syncProgressTrack");
    const btn = document.getElementById("btnBatchStats");

    this._isRunningBatchStats = true;
    if (btn) btn.disabled = true;
    if (progBox) progBox.hidden = false;
    if (progBar) {
      progBar.style.width = "40%";
      progBar.classList.add("is-indeterminate");
    }
    if (progPct) progPct.textContent = "Đang chạy...";
    if (progLbl) progLbl.textContent = `📊 Đang chạy thống kê cho ${list.length} giảng viên...`;

    try {
      const maGvList = list.map(t => t.maGV);
      const res = await window.GasApi.call("startBatchStatistics", { maGvList });

      if (progBar) progBar.classList.remove("is-indeterminate");

      if (!res || !res.success) {
        if (progBox) progBox.hidden = true;
        window.AppUtils.toast("Lỗi thống kê: " + (res ? res.message : "Thất bại!"), "error", 5500);
        return;
      }

      if (progBar) progBar.style.width = "100%";
      if (progPct) progPct.textContent = "100%";
      if (progTrack) progTrack.setAttribute("aria-valuenow", "100");
      if (progLbl) progLbl.textContent = "✅ " + (res.message || "Hoàn thành thống kê!");
      window.AppUtils.toast(res.message || "Hoàn thành thống kê giờ quy chuẩn!", "success");

      setTimeout(() => {
        if (progBox) progBox.hidden = true;
        window.TeachersModule.reloadTeachersList();
      }, 1400);
    } finally {
      this._isRunningBatchStats = false;
      if (btn) btn.disabled = false;
    }
  },

  async openLatestReportLink() {
    if (!this.isCurrentUserManager()) {
      return this.openSmartPdfPreview();
    }
    const user = window.AuthModule.currentUser || {};
    const res = await window.GasApi.call("getPersonalReportLink", { maGV: user.maGV });
    const targetUrl = res && res.sheetUrl;
    if (res && res.success && targetUrl) {
      window.open(targetUrl, "_blank", "noopener,noreferrer");
    } else {
      window.AppUtils.toast(res ? res.message : "Không tìm thấy link Google Sheet cá nhân!", "warning");
    }
  }
};
