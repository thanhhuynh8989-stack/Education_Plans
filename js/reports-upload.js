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

  _pdfNum(val, fallback = 0) {
    if (window.AppUtils && typeof window.AppUtils.parseDecimalInput === "function") {
      return window.AppUtils.parseDecimalInput(val, fallback);
    }
    const n = parseFloat(String(val ?? "").replace(/,/g, "."));
    return Number.isFinite(n) ? n : fallback;
  },

  _pdfRound(val, decimals = 2) {
    if (window.AppUtils && typeof window.AppUtils.roundNumber === "function") {
      return window.AppUtils.roundNumber(val, decimals);
    }
    const f = Math.pow(10, decimals);
    return Math.round((this._pdfNum(val, 0) + Number.EPSILON) * f) / f;
  },

  _pdfFmt(val, decimals = 2) {
    return this._pdfRound(val, decimals).toFixed(decimals);
  },

  _pdfFmtCompact(val) {
    const n = this._pdfNum(val, 0);
    if (Math.abs(n - Math.round(n)) < 0.0001) return String(Math.round(n));
    return String(this._pdfRound(n, 2));
  },

  _pdfSemKey(rawHk) {
    if (window.AppUtils && typeof window.AppUtils.normalizeSemesterKey === "function") {
      return window.AppUtils.normalizeSemesterKey(rawHk);
    }
    const s = String(rawHk ?? "").trim().toUpperCase();
    if (s.includes("HÈ") || s === "HE" || s === "3") return "hkHe";
    if (s === "2" || s.includes("II")) return "hk2";
    return "hk1";
  },

  _pdfCalcRowQc(row, zoneKey) {
    if (!row || typeof row !== "object") return 0;
    if (zoneKey === "v1") {
      const gio = this._pdfNum(row.soGio, 0);
      const hsl = this._pdfNum(row.heSoLop, 1) || 1;
      const hsm = this._pdfNum(row.heSoMon, 1) || 1;
      const calc = this._pdfRound(gio * hsl * hsm, 2);
      return calc > 0 ? calc : this._pdfRound(this._pdfNum(row.quyChuan, 0), 2);
    }
    if (zoneKey === "v2") {
      const sl = this._pdfNum(row.soLuong ?? row.soSV, 0);
      const hs = this._pdfNum(row.heSo ?? row.heSoLop, 0);
      const calc = this._pdfRound(sl * hs, 2);
      return calc > 0 ? calc : this._pdfRound(this._pdfNum(row.quyChuan, 0), 2);
    }
    if (zoneKey === "v3") {
      const sl = this._pdfNum(row.soLuong, 0);
      const hs = this._pdfNum(row.heSo ?? row.heSoLop, 0);
      const calc = this._pdfRound(sl * hs, 2);
      return calc > 0 ? calc : this._pdfRound(this._pdfNum(row.quyChuan, 0), 2);
    }
    if (zoneKey === "v4") {
      const sl = this._pdfNum(row.soDe ?? row.soLuong, 0);
      const hs = this._pdfNum(row.heSo ?? row.heSoLop, 0);
      const calc = this._pdfRound(sl * hs, 2);
      return calc > 0 ? calc : this._pdfRound(this._pdfNum(row.quyChuan, 0), 2);
    }
    if (zoneKey === "v5") {
      const h1 = this._pdfNum(row.hocKy1, 0);
      const h2 = this._pdfNum(row.hocKy2, 0);
      const h3 = row.hasSummer ? this._pdfNum(row.hocKyHe, 0) : 0;
      return this._pdfRound(h1 + h2 + h3, 2);
    }
    if (zoneKey === "v6") {
      return this._pdfRound(this._pdfNum(row.quyChuan ?? row.cotN ?? row.soGio, 0), 2);
    }
    return 0;
  },

  _pdfFilterNonEmptyRows(arr, zoneKey) {
    return (Array.isArray(arr) ? arr : []).filter(r => {
      if (!r || typeof r !== "object") return false;
      const maChu = String(r.maChu || "").trim();
      const maSo = String(r.maSo || "").trim();
      const tenMon = String(r.tenMon || r.noiDung || "").trim();
      const qc = this._pdfCalcRowQc(r, zoneKey);
      return Boolean(maChu || maSo || tenMon || qc > 0);
    });
  },

  /**
   * Tạo tài liệu HTML chuẩn Mẫu KL 01b tối ưu cho A4 Dọc (Portrait), lề hẹp, tự ẩn dòng trống,
   * tự động lặp lại thông tin Giảng viên trên MỌI trang in (thead vỏ ngoài)
   * và lặp lại tiêu đề Vùng 1–4 khi vùng đó tràn sang trang mới (thead từng bảng vùng).
   */
  buildSmartPdfPreviewHtml(reportData) {
    const esc = (v) => window.AppUtils
      ? window.AppUtils.escapeHtml(v)
      : String(v ?? "").replace(/[&<>"']/g, m => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

    const info = reportData.teacherInfo || {};
    const maGV = String(reportData.maGV || info.maGV || "").trim();
    const hoTen = String(reportData.hoTen || info.hoTen || maGV).trim();
    const khoa = String(info.khoa || "TRƯỜNG ĐẠI HỌC DUY TÂN").trim();
    const boMon = String(info.boMon || "").trim();
    const chucVu = String(info.chucVu || info.role || "Giảng viên").trim();
    const now = new Date();
    const defaultNamHoc = now.getMonth() >= 6
      ? `${now.getFullYear()} - ${now.getFullYear() + 1}`
      : `${now.getFullYear() - 1} - ${now.getFullYear()}`;
    const namHoc = String(reportData.namHoc || info.namHoc || defaultNamHoc).trim();

    const zones = reportData.zones || {};
    const v1 = this._pdfFilterNonEmptyRows(zones.v1, "v1");
    const v2 = this._pdfFilterNonEmptyRows(zones.v2, "v2");
    const v3 = this._pdfFilterNonEmptyRows(zones.v3, "v3");
    const v4 = this._pdfFilterNonEmptyRows(zones.v4, "v4");
    const v5Raw = Array.isArray(zones.v5) ? zones.v5 : [];
    const v6Raw = Array.isArray(zones.v6) ? zones.v6 : [];

    const totals = {
      v1: { gio: 0, hk1: 0, hk2: 0, hkHe: 0 },
      v2: { hk1: 0, hk2: 0, hkHe: 0 },
      v3: { hk1: 0, hk2: 0, hkHe: 0 },
      v4: { hk1: 0, hk2: 0, hkHe: 0 },
      v5: { hk1: 0, hk2: 0, hkHe: 0 },
      v6: 0
    };

    const semCells = (qc, hocKy, bucket) => {
      const k = this._pdfSemKey(hocKy);
      bucket[k] = this._pdfRound(bucket[k] + qc, 2);
      return `<td class="num">${k === "hk1" ? this._pdfFmt(qc) : ""}</td>` +
             `<td class="num">${k === "hk2" ? this._pdfFmt(qc) : ""}</td>` +
             `<td class="num">${k === "hkHe" ? this._pdfFmt(qc) : ""}</td>`;
    };

    const colgroup15 = `
      <colgroup>
        <col style="width:3.2%" /><col style="width:5.2%" /><col style="width:4.8%" /><col style="width:6.8%" />
        <col style="width:22.6%" /><col style="width:7.8%" /><col style="width:4.4%" /><col style="width:4.0%" />
        <col style="width:4.6%" /><col style="width:4.8%" /><col style="width:5.0%" /><col style="width:5.8%" />
        <col style="width:7.0%" /><col style="width:7.0%" /><col style="width:7.0%" />
      </colgroup>
    `;

    const v1Rows = v1.map((r, i) => {
      const qc = this._pdfCalcRowQc(r, "v1");
      const gio = this._pdfNum(r.soGio, 0);
      totals.v1.gio = this._pdfRound(totals.v1.gio + gio, 2);
      const maGhep = String(r.maGhep || `${r.maChu || ""}${r.maSo || ""}`).trim();
      return `<tr>
        <td class="ctr">${i + 1}</td>
        <td class="ctr">${esc(r.maChu || "")}</td>
        <td class="ctr">${esc(r.maSo || "")}</td>
        <td class="ctr">${esc(maGhep)}</td>
        <td class="txt">${esc(r.tenMon || "")}</td>
        <td class="ctr">${esc(r.khoiLop || "")}</td>
        <td class="ctr">${esc(r.loaiLop || "")}</td>
        <td class="ctr">${esc(r.hocKy || "")}</td>
        <td class="num">${this._pdfFmtCompact(r.soSV || 0)}</td>
        <td class="num">${this._pdfFmtCompact(r.heSoLop || 1)}</td>
        <td class="num">${this._pdfFmtCompact(r.heSoMon || 1)}</td>
        <td class="num">${this._pdfFmtCompact(gio)}</td>
        ${semCells(qc, r.hocKy, totals.v1)}
      </tr>`;
    }).join("");

    const v2Rows = v2.map((r, i) => {
      const qc = this._pdfCalcRowQc(r, "v2");
      const maGhep = String(r.maGhep || `${r.maChu || ""}${r.maSo || ""}`).trim();
      const sl = this._pdfNum(r.soLuong ?? r.soSV, 0);
      const hs = this._pdfNum(r.heSo ?? r.heSoLop, 0);
      return `<tr>
        <td class="ctr">${i + 1}</td>
        <td class="ctr">${esc(r.maChu || "")}</td>
        <td class="ctr">${esc(r.maSo || "")}</td>
        <td class="ctr">${esc(maGhep)}</td>
        <td class="txt">${esc(r.tenMon || "")}</td>
        <td class="ctr">${esc(r.khoiLop || "")}</td>
        <td class="ctr">${esc(r.loaiLop || "")}</td>
        <td class="ctr">${esc(r.hocKy || "")}</td>
        <td class="num">${this._pdfFmtCompact(r.soTinChi || r.soTC || 0)}</td>
        <td class="ctr">${esc(r.donViTinh || "SV")}</td>
        <td class="num">${this._pdfFmtCompact(sl)}</td>
        <td class="num">${this._pdfFmtCompact(hs)}</td>
        ${semCells(qc, r.hocKy, totals.v2)}
      </tr>`;
    }).join("");

    const v3Rows = v3.map((r, i) => {
      const qc = this._pdfCalcRowQc(r, "v3");
      const maGhep = String(r.maGhep || `${r.maChu || ""}${r.maSo || ""}`).trim();
      return `<tr>
        <td class="ctr">${i + 1}</td>
        <td class="ctr">${esc(r.maChu || "")}</td>
        <td class="ctr">${esc(r.maSo || "")}</td>
        <td class="ctr">${esc(maGhep)}</td>
        <td class="txt">${esc(r.tenMon || "")}</td>
        <td class="ctr">${esc(r.khoiLop || "")}</td>
        <td class="ctr">${esc(r.loaiLop || "")}</td>
        <td class="ctr">${esc(r.hocKy || "")}</td>
        <td class="ctr">${esc(r.lanThi || "1")}</td>
        <td class="ctr">${esc(r.donViTinh || "Bài")}</td>
        <td class="num">${this._pdfFmtCompact(r.soLuong || 0)}</td>
        <td class="num">${this._pdfFmtCompact(r.heSo ?? r.heSoLop ?? 0)}</td>
        ${semCells(qc, r.hocKy, totals.v3)}
      </tr>`;
    }).join("");

    const v4Rows = v4.map((r, i) => {
      const qc = this._pdfCalcRowQc(r, "v4");
      const maGhep = String(r.maGhep || `${r.maChu || ""}${r.maSo || ""}`).trim();
      const soDe = this._pdfNum(r.soDe ?? r.soLuong, 0);
      return `<tr>
        <td class="ctr">${i + 1}</td>
        <td class="ctr">${esc(r.maChu || "")}</td>
        <td class="ctr">${esc(r.maSo || "")}</td>
        <td class="ctr">${esc(maGhep)}</td>
        <td class="txt">${esc(r.tenMon || "")}</td>
        <td class="ctr">${esc(r.khoiLop || "")}</td>
        <td class="ctr">${esc(r.loaiLop || "")}</td>
        <td class="ctr">${esc(r.hocKy || "")}</td>
        <td class="ctr">${esc(r.lanThi || "1")}</td>
        <td class="ctr">${esc(r.donViTinh || "Đề")}</td>
        <td class="num">${this._pdfFmtCompact(soDe)}</td>
        <td class="num">${this._pdfFmtCompact(r.heSo ?? r.heSoLop ?? 0.8)}</td>
        ${semCells(qc, r.hocKy, totals.v4)}
      </tr>`;
    }).join("");

    const v5Rows = v5Raw.map(r => {
      const h1 = this._pdfRound(this._pdfNum(r.hocKy1, 0), 2);
      const h2 = this._pdfRound(this._pdfNum(r.hocKy2, 0), 2);
      const h3 = r.hasSummer ? this._pdfRound(this._pdfNum(r.hocKyHe, 0), 2) : 0;
      totals.v5.hk1 = this._pdfRound(totals.v5.hk1 + h1, 2);
      totals.v5.hk2 = this._pdfRound(totals.v5.hk2 + h2, 2);
      totals.v5.hkHe = this._pdfRound(totals.v5.hkHe + h3, 2);
      return `<tr>
        <td class="txt" style="font-weight:700;">${esc(r.tenMon || "")}</td>
        <td class="num">${this._pdfFmt(h1)}</td>
        <td class="num">${this._pdfFmt(h2)}</td>
        <td class="num">${r.hasSummer ? this._pdfFmt(h3) : "—"}</td>
      </tr>`;
    }).join("");

    const v6Filtered = v6Raw.filter((r, idx) => {
      const qc = this._pdfCalcRowQc(r, "v6");
      const title = String(r.tenMon || r.noiDung || "").trim();
      if (idx < 2) return true;
      return qc > 0 || (title && title !== "Hoạt động khác 2");
    });
    const v6Rows = v6Filtered.map((r, idx) => {
      const qc = this._pdfCalcRowQc(r, "v6");
      totals.v6 = this._pdfRound(totals.v6 + qc, 2);
      return `<tr>
        <td class="ctr">${r.stt || (idx + 1)}</td>
        <td class="txt">${esc(r.tenMon || r.noiDung || "")}</td>
        <td class="num">${this._pdfFmt(qc)}</td>
      </tr>`;
    }).join("");

    const totalHk1 = this._pdfRound(totals.v1.hk1 + totals.v2.hk1 + totals.v3.hk1 + totals.v4.hk1 + totals.v5.hk1, 2);
    const totalHk2 = this._pdfRound(totals.v1.hk2 + totals.v2.hk2 + totals.v3.hk2 + totals.v4.hk2 + totals.v5.hk2, 2);
    const totalHkHe = this._pdfRound(totals.v1.hkHe + totals.v2.hkHe + totals.v3.hkHe + totals.v4.hkHe + totals.v5.hkHe, 2);
    const teachingTotal = this._pdfRound(totalHk1 + totalHk2 + totalHkHe, 2);
    const nckhTotal = this._pdfRound(totals.v6, 2);
    const grandTotal = this._pdfRound(teachingTotal + nckhTotal, 2);

    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yyyy = String(now.getFullYear());
    const hh = String(now.getHours()).padStart(2, "0");
    const mi = String(now.getMinutes()).padStart(2, "0");
    const exportTimestamp = `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
    const emptyRow15 = `<tr><td colspan="15" class="empty-row">Không có dữ liệu trong mục này.</td></tr>`;

    return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <title>Bảng kê KL 01b - ${esc(hoTen)} (${esc(maGV)})</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 7mm 5mm 10mm 5mm;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 14px 10px 24px;
      background: #e2e8f0;
      font-family: "Segoe UI", Arial, Helvetica, sans-serif;
      font-size: 9.5px;
      line-height: 1.3;
      color: #0f172a;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .a4-sheet {
      width: 100%;
      max-width: 210mm;
      margin: 0 auto;
      background: #ffffff;
      padding: 7mm 5.5mm 9mm;
      box-shadow: 0 6px 24px rgba(15, 23, 42, 0.16);
      border-radius: 4px;
    }
    .print-shell {
      width: 100%;
      border-collapse: collapse;
    }
    .print-shell > thead { display: table-header-group; }
    .print-shell > tfoot { display: table-footer-group; }
    .shell-cell { padding: 0; border: none; }
    .repeat-lecturer-bar {
      width: 100%;
      border-collapse: collapse;
      border-bottom: 1.5px solid #1e3a8a;
      margin-bottom: 6px;
      background: #f8fafc;
    }
    .repeat-lecturer-bar td {
      border: none;
      padding: 3px 5px;
      font-size: 8.8px;
      color: #1e293b;
    }
    .repeat-lecturer-bar .rl-left { font-weight: 700; color: #1e3a8a; }
    .repeat-lecturer-bar .rl-right { text-align: right; color: #475569; }
    .repeat-footer-bar {
      border-top: 0.75px solid #cbd5e1;
      padding-top: 4px;
      margin-top: 6px;
      font-size: 8.2px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
    .doc-banner { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
    .doc-banner td { border: none; vertical-align: top; padding: 0; text-align: center; font-size: 9.8px; }
    .org-main { font-weight: 700; font-size: 10.2px; text-transform: uppercase; }
    .org-sub { font-weight: 700; font-size: 9.5px; text-transform: uppercase; }
    .motto { font-weight: 700; }
    .form-code { font-style: italic; font-size: 8.8px; color: #475569; margin-top: 2px; }
    .doc-title-box { text-align: center; margin: 6px 0 8px; }
    .doc-title { font-size: 13.5px; font-weight: 800; color: #0f172a; }
    .doc-subtitle { font-size: 10px; font-style: italic; color: #334155; margin-top: 2px; }
    .info-box {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
    }
    .info-box td { border: none; padding: 4px 8px; font-size: 9.6px; }
    .kl-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin-bottom: 9px;
    }
    .kl-table thead { display: table-header-group; }
    .kl-table tr { break-inside: avoid; page-break-inside: avoid; }
    .kl-table th, .kl-table td {
      border: 0.75px solid #64748b;
      padding: 2.5px 2.5px;
      font-size: 8.4px;
      word-wrap: break-word;
      overflow-wrap: break-word;
      vertical-align: middle;
    }
    .kl-table tr.zone-title-row th {
      background: #1e3a8a;
      color: #ffffff;
      text-align: left;
      font-size: 9.4px;
      font-weight: 700;
      padding: 4px 6px;
    }
    .kl-table tr.col-header-row th {
      background: #e2e8f0;
      color: #0f172a;
      text-align: center;
      font-weight: 700;
      font-size: 8px;
    }
    .kl-table tr.subtotal-row td {
      background: #f1f5f9;
      font-weight: 700;
      color: #0f172a;
    }
    .ctr { text-align: center; }
    .txt { text-align: left; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .empty-row { text-align: center; font-style: italic; color: #64748b; padding: 5px !important; }
    .summary-sign-block { break-inside: avoid; page-break-inside: avoid; margin-top: 6px; }
    .summary-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
    .summary-table th, .summary-table td {
      border: 0.85px solid #475569;
      padding: 4px 8px;
      font-size: 9.6px;
    }
    .summary-table th { background: #1e3a8a; color: #ffffff; text-align: left; }
    .sum-sub td:first-child { padding-left: 20px; color: #334155; }
    .sum-grand td { background: #fef9c3; font-weight: 800; font-size: 10.6px; color: #713f12; }
    .date-line { text-align: right; font-style: italic; font-size: 9.8px; margin: 4px 10px 8px 0; }
    .sign-table { width: 100%; border-collapse: collapse; }
    .sign-table td { border: none; width: 33.33%; text-align: center; vertical-align: top; padding: 2px 6px; }
    .sign-role { font-weight: 700; font-size: 9.8px; text-transform: uppercase; }
    .sign-note { font-style: italic; font-size: 8.8px; color: #475569; margin-top: 2px; }
    .sign-space { height: 52px; }
    .sign-name { font-weight: 700; font-size: 10px; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .a4-sheet {
        max-width: none;
        padding: 0;
        box-shadow: none;
        border-radius: 0;
      }
    }
  </style>
</head>
<body>
  <div class="a4-sheet">
    <table class="print-shell">
      <thead class="repeat-lecturer-head">
        <tr>
          <th class="shell-cell">
            <table class="repeat-lecturer-bar">
              <tr>
                <td class="rl-left">ĐẠI HỌC DUY TÂN — ${esc(khoa)}${boMon ? ` • BM: ${esc(boMon)}` : ""}</td>
                <td class="rl-right">Mẫu KL 01b • Năm học: ${esc(namHoc)}</td>
              </tr>
              <tr>
                <td>Giảng viên: <strong>${esc(hoTen)}</strong> (${esc(maGV)})</td>
                <td class="rl-right">Tổng giờ qui chuẩn: <strong>${this._pdfFmt(grandTotal)} giờ</strong></td>
              </tr>
            </table>
          </th>
        </tr>
      </thead>
      <tfoot>
        <tr>
          <td class="shell-cell">
            <div class="repeat-footer-bar">
              <span>Hệ thống Quản lý Kế hoạch Khối lượng DTU • Ngày xuất: ${esc(exportTimestamp)}</span>
              <span>Mẫu KL 01b (A4 Dọc — Tự co gọn 1 trang)</span>
            </div>
          </td>
        </tr>
      </tfoot>
      <tbody>
        <tr>
          <td class="shell-cell">
            <table class="doc-banner">
              <tr>
                <td style="width:48%;">
                  <div class="org-main">TRƯỜNG ĐẠI HỌC DUY TÂN</div>
                  <div class="org-sub">${esc(khoa)}</div>
                  ${boMon ? `<div>Bộ môn: ${esc(boMon)}</div>` : ""}
                </td>
                <td style="width:52%;">
                  <div class="org-main">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
                  <div class="motto">Độc lập - Tự do - Hạnh phúc</div>
                  <div class="form-code">Mẫu KL 01b (Tối ưu A4 Dọc)</div>
                </td>
              </tr>
            </table>

            <div class="doc-title-box">
              <div class="doc-title">BẢNG KÊ KẾ HOẠCH KHỐI LƯỢNG GIẢNG DẠY VÀ NCKH</div>
              <div class="doc-subtitle">Năm học: ${esc(namHoc)}</div>
            </div>

            <table class="info-box">
              <tr>
                <td style="width:55%;">Họ và tên Giảng viên: <strong>${esc(hoTen)}</strong></td>
                <td style="width:45%;">Mã GV (MYDTU): <strong>${esc(maGV)}</strong></td>
              </tr>
              <tr>
                <td>Khoa / Đơn vị: <strong>${esc(khoa)}</strong></td>
                <td>Bộ môn: <strong>${esc(boMon || "—")}</strong> • Chức vụ: <strong>${esc(chucVu)}</strong></td>
              </tr>
            </table>

            <table class="kl-table" data-zone="v1">
              ${colgroup15}
              <thead>
                <tr class="zone-title-row"><th colspan="15">1. Khối lượng giảng dạy lý thuyết, thực hành…</th></tr>
                <tr class="col-header-row">
                  <th>STT</th><th>Mã</th><th>Số hiệu</th><th>Mã ghép</th><th>Tên học phần giảng dạy</th>
                  <th>Khối lớp</th><th>Loại</th><th>HK</th><th>SL SV</th><th>HS lớp</th>
                  <th>HS môn</th><th>Giờ GD</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th>
                </tr>
              </thead>
              <tbody>
                ${v1Rows || emptyRow15}
                <tr class="subtotal-row">
                  <td colspan="11" class="txt">TỔNG CỘNG MỤC 1 (${v1.length} lớp)</td>
                  <td class="num">${this._pdfFmtCompact(totals.v1.gio)}</td>
                  <td class="num">${this._pdfFmt(totals.v1.hk1)}</td>
                  <td class="num">${this._pdfFmt(totals.v1.hk2)}</td>
                  <td class="num">${this._pdfFmt(totals.v1.hkHe)}</td>
                </tr>
              </tbody>
            </table>

            <table class="kl-table" data-zone="v2">
              ${colgroup15}
              <thead>
                <tr class="zone-title-row"><th colspan="15">2. Khối lượng hướng dẫn đồ án; thực tập; đi thực tế…</th></tr>
                <tr class="col-header-row">
                  <th>STT</th><th>Mã</th><th>Số hiệu</th><th>Mã ghép</th><th>Tên học phần hướng dẫn</th>
                  <th>Khối lớp</th><th>Loại</th><th>HK</th><th>Số TC</th><th>ĐVT</th>
                  <th>Số lượng</th><th>Hệ số</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th>
                </tr>
              </thead>
              <tbody>
                ${v2Rows || emptyRow15}
                <tr class="subtotal-row">
                  <td colspan="12" class="txt">TỔNG CỘNG MỤC 2 (${v2.length} lớp)</td>
                  <td class="num">${this._pdfFmt(totals.v2.hk1)}</td>
                  <td class="num">${this._pdfFmt(totals.v2.hk2)}</td>
                  <td class="num">${this._pdfFmt(totals.v2.hkHe)}</td>
                </tr>
              </tbody>
            </table>

            <table class="kl-table" data-zone="v3">
              ${colgroup15}
              <thead>
                <tr class="zone-title-row"><th colspan="15">3. Khối lượng chấm bài cuối kỳ</th></tr>
                <tr class="col-header-row">
                  <th>STT</th><th>Mã</th><th>Số hiệu</th><th>Mã ghép</th><th>Tên học phần chấm bài</th>
                  <th>Khối lớp</th><th>Loại</th><th>HK</th><th>Lần thi</th><th>ĐVT</th>
                  <th>Số lượng</th><th>Hệ số</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th>
                </tr>
              </thead>
              <tbody>
                ${v3Rows || emptyRow15}
                <tr class="subtotal-row">
                  <td colspan="12" class="txt">TỔNG CỘNG MỤC 3 (${v3.length} mục)</td>
                  <td class="num">${this._pdfFmt(totals.v3.hk1)}</td>
                  <td class="num">${this._pdfFmt(totals.v3.hk2)}</td>
                  <td class="num">${this._pdfFmt(totals.v3.hkHe)}</td>
                </tr>
              </tbody>
            </table>

            <table class="kl-table" data-zone="v4">
              ${colgroup15}
              <thead>
                <tr class="zone-title-row"><th colspan="15">4. Khối lượng ra đề thi</th></tr>
                <tr class="col-header-row">
                  <th>STT</th><th>Mã</th><th>Số hiệu</th><th>Mã ghép</th><th>Tên học phần đề thi</th>
                  <th>Khối lớp</th><th>Loại</th><th>HK</th><th>Lần thi</th><th>ĐVT</th>
                  <th>Số đề</th><th>Hệ số</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th>
                </tr>
              </thead>
              <tbody>
                ${v4Rows || emptyRow15}
                <tr class="subtotal-row">
                  <td colspan="12" class="txt">TỔNG CỘNG MỤC 4 (${v4.length} mục)</td>
                  <td class="num">${this._pdfFmt(totals.v4.hk1)}</td>
                  <td class="num">${this._pdfFmt(totals.v4.hk2)}</td>
                  <td class="num">${this._pdfFmt(totals.v4.hkHe)}</td>
                </tr>
              </tbody>
            </table>

            <table class="kl-table" data-zone="v5">
              <colgroup><col style="width:70%" /><col style="width:10%" /><col style="width:10%" /><col style="width:10%" /></colgroup>
              <thead>
                <tr class="zone-title-row"><th colspan="4">5–7. Coi thi, Sinh hoạt khoa/tổ bộ môn &amp; Cố vấn học tập</th></tr>
                <tr class="col-header-row"><th>Nội dung công tác</th><th>QC HK I</th><th>QC HK II</th><th>QC HK Hè</th></tr>
              </thead>
              <tbody>
                ${v5Rows || '<tr><td colspan="4" class="empty-row">Không có dữ liệu.</td></tr>'}
                <tr class="subtotal-row">
                  <td class="txt">TỔNG CỘNG MỤC 5–7</td>
                  <td class="num">${this._pdfFmt(totals.v5.hk1)}</td>
                  <td class="num">${this._pdfFmt(totals.v5.hk2)}</td>
                  <td class="num">${this._pdfFmt(totals.v5.hkHe)}</td>
                </tr>
              </tbody>
            </table>

            <table class="kl-table" data-zone="v6">
              <colgroup><col style="width:6%" /><col style="width:79%" /><col style="width:15%" /></colgroup>
              <thead>
                <tr class="zone-title-row"><th colspan="3">8. Hoạt động khoa học (NCKH)</th></tr>
                <tr class="col-header-row"><th>STT</th><th>Nội dung hoạt động khoa học</th><th>Giờ qui chuẩn</th></tr>
              </thead>
              <tbody>
                ${v6Rows || '<tr><td colspan="3" class="empty-row">Không có dữ liệu.</td></tr>'}
                <tr class="subtotal-row">
                  <td colspan="2" class="txt">TỔNG CỘNG MỤC 8 (NCKH)</td>
                  <td class="num">${this._pdfFmt(nckhTotal)}</td>
                </tr>
              </tbody>
            </table>

            <div class="summary-sign-block">
              <table class="summary-table">
                <tr><th colspan="2">TỔNG HỢP KHỐI LƯỢNG QUI CHUẨN</th></tr>
                <tr><td style="font-weight:700;">I. KHỐI LƯỢNG GIẢNG DẠY ĐẠI HỌC, CAO ĐẲNG</td><td class="num" style="width:22%; font-weight:700;">${this._pdfFmt(teachingTotal)} giờ</td></tr>
                <tr class="sum-sub"><td>1. Khối lượng Học kỳ I</td><td class="num">${this._pdfFmt(totalHk1)} giờ</td></tr>
                <tr class="sum-sub"><td>2. Khối lượng Học kỳ II</td><td class="num">${this._pdfFmt(totalHk2)} giờ</td></tr>
                <tr class="sum-sub"><td>3. Khối lượng Học kỳ Hè</td><td class="num">${this._pdfFmt(totalHkHe)} giờ</td></tr>
                <tr><td style="font-weight:700;">II. NGHIÊN CỨU KHOA HỌC (NCKH)</td><td class="num" style="font-weight:700;">${this._pdfFmt(nckhTotal)} giờ</td></tr>
                <tr class="sum-grand"><td>TỔNG GIỜ QUI CHUẨN (I + II)</td><td class="num">${this._pdfFmt(grandTotal)} giờ</td></tr>
              </table>

              <div class="date-line">Đà Nẵng, ngày ${dd} tháng ${mm} năm ${yyyy}</div>
              <table class="sign-table">
                <tr>
                  <td>
                    <div class="sign-role">Người lập biểu</div>
                    <div class="sign-note">(Ký và ghi rõ họ tên)</div>
                    <div class="sign-space"></div>
                    <div class="sign-name">${esc(hoTen)}</div>
                  </td>
                  <td>
                    <div class="sign-role">Trưởng Bộ môn</div>
                    <div class="sign-note">(Ký và ghi rõ họ tên)</div>
                    <div class="sign-space"></div>
                    <div class="sign-name"></div>
                  </td>
                  <td>
                    <div class="sign-role">Trưởng Khoa</div>
                    <div class="sign-note">(Ký và ghi rõ họ tên)</div>
                    <div class="sign-space"></div>
                    <div class="sign-name"></div>
                  </td>
                </tr>
              </table>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</body>
</html>`;
  },

  async openSmartPdfPreview(maGVOpt = "") {
    const dm = window.DetailsModule;
    const detailsModal = document.getElementById("detailsModal");
    const isDetailsOpen = Boolean(detailsModal && detailsModal.open && dm && dm.currentMaGV);
    const user = (window.AuthModule && window.AuthModule.currentUser) || {};

    const targetMaGV = String(maGVOpt || (isDetailsOpen ? dm.currentMaGV : user.maGV) || "").trim();
    if (!targetMaGV) {
      window.AppUtils.toast("Không xác định được mã giảng viên để xem bảng kê PDF.", "warning");
      return;
    }

    const mySeq = (this._pdfPreviewSeq || 0) + 1;
    this._pdfPreviewSeq = mySeq;

    const modal = document.getElementById("previewModal");
    const titleEl = document.getElementById("previewModalTitle");
    const iframe = document.getElementById("previewIframe");
    const loadingEl = document.getElementById("previewLoadingState");
    const directLink = document.getElementById("previewOpenDirectLink");
    const dlBtn = document.getElementById("btnDownloadSmartPdf");

    if (modal && !modal.open) modal.showModal();
    if (titleEl) titleEl.textContent = `📄 Xem trước & Xuất PDF Bảng kê (${targetMaGV})`;
    if (directLink) {
      directLink.hidden = true;
      directLink.href = "#";
    }
    if (dlBtn) {
      dlBtn.disabled = false;
      dlBtn.textContent = "📥 Tải file PDF (.pdf)";
    }

    this._pdfPreviewData = {
      maGV: targetMaGV,
      hoTen: "",
      teacherInfo: null,
      zones: null,
      html: "",
      googleSheetPdfUrl: "",
      sheetUrl: "",
      pdfBase64: "",
      filename: ""
    };
    this.currentDownloadUrl = "";

    let hoTen = "";
    let teacherInfo = null;
    let zones = null;

    const findTeacherMeta = (code) => {
      const upper = String(code || "").trim().toUpperCase();
      const all = (window.TeachersModule && Array.isArray(window.TeachersModule.allTeachers))
        ? window.TeachersModule.allTeachers
        : [];
      const found = all.find(t => String(t.maGV || "").trim().toUpperCase() === upper);
      if (found) return found;
      if (String(user.maGV || "").trim().toUpperCase() === upper) return user;
      return { maGV: code, hoTen: code };
    };

    if (isDetailsOpen && String(dm.currentMaGV).toUpperCase() === targetMaGV.toUpperCase() && dm.zonesData) {
      hoTen = dm.currentHoTen || targetMaGV;
      teacherInfo = { ...findTeacherMeta(targetMaGV), ...(dm.currentTeacherInfo || {}) };
      zones = dm.zonesData;
    } else {
      if (iframe) {
        iframe.hidden = true;
        iframe.removeAttribute("srcdoc");
        iframe.src = "about:blank";
      }
      if (loadingEl) {
        loadingEl.textContent = `⏳ Đang tải dữ liệu bảng kê [${targetMaGV}] để tối ưu PDF A4 Dọc...`;
        loadingEl.hidden = false;
      }

      const detailsRes = await window.GasApi.call("getTeacherDetails", { maGV: targetMaGV });
      if (mySeq !== this._pdfPreviewSeq) return;

      if (!detailsRes || !detailsRes.success) {
        if (loadingEl) loadingEl.hidden = true;
        window.AppUtils.toast(detailsRes ? detailsRes.message : "Không tải được chi tiết bảng kê!", "error", 5000);
        // Nếu không tải được chi tiết để dựng Smart HTML, thử mở fallback PDF từ Google Sheet
        await this._fetchGoogleSheetPdfMeta(targetMaGV, mySeq);
        if (this._pdfPreviewData && this._pdfPreviewData.googleSheetPdfUrl) {
          window.AppUtils.toast("Đang chuyển sang xuất PDF trực tiếp từ Google Sheet...", "info", 4000);
          window.open(this._pdfPreviewData.googleSheetPdfUrl, "_blank", "noopener,noreferrer");
        }
        return;
      }

      const meta = findTeacherMeta(targetMaGV);
      hoTen = detailsRes.hoTen || meta.hoTen || targetMaGV;
      teacherInfo = { ...meta, hoTen };
      const rawZones = detailsRes.zones || {};
      zones = {
        v1: Array.isArray(rawZones.v1) ? rawZones.v1 : [],
        v2: Array.isArray(rawZones.v2) ? rawZones.v2 : [],
        v3: Array.isArray(rawZones.v3) ? rawZones.v3 : [],
        v4: Array.isArray(rawZones.v4) ? rawZones.v4 : [],
        v5: dm && typeof dm.buildDefaultV5Items === "function" ? dm.buildDefaultV5Items(rawZones.v5 || []) : (rawZones.v5 || []),
        v6: dm && typeof dm.buildDefaultV6Items === "function" ? dm.buildDefaultV6Items(rawZones.v6 || []) : (rawZones.v6 || [])
      };
    }

    const html = this.buildSmartPdfPreviewHtml({
      maGV: targetMaGV,
      hoTen,
      teacherInfo,
      zones
    });

    this._pdfPreviewData.hoTen = hoTen;
    this._pdfPreviewData.teacherInfo = teacherInfo;
    this._pdfPreviewData.zones = zones;
    this._pdfPreviewData.html = html;

    if (titleEl) titleEl.textContent = `📄 Bảng kê PDF (A4 Dọc): ${hoTen} (${targetMaGV})`;
    if (loadingEl) loadingEl.hidden = true;
    if (iframe) {
      iframe.hidden = false;
      iframe.removeAttribute("src");
      iframe.srcdoc = html;
    }

    // Nạp nền link fallback Google Sheet PDF (và link mở Sheet chỉ dành cho Quản lý)
    this._fetchGoogleSheetPdfMeta(targetMaGV, mySeq);
  },

  async _fetchGoogleSheetPdfMeta(maGV, seq) {
    try {
      const res = await window.GasApi.call("previewPersonalReport", { maGV });
      if (seq && seq !== this._pdfPreviewSeq) return null;
      if (!res || !res.success || !this._pdfPreviewData) return null;

      this._pdfPreviewData.googleSheetPdfUrl = res.pdfExportUrl || "";
      this.currentDownloadUrl = res.pdfExportUrl || "";

      const canOpenSheet = this.isCurrentUserManager() && Boolean(res.sheetUrl);
      this._pdfPreviewData.sheetUrl = canOpenSheet ? res.sheetUrl : "";

      const directLink = document.getElementById("previewOpenDirectLink");
      if (directLink) {
        if (canOpenSheet) {
          directLink.href = res.sheetUrl;
          directLink.hidden = false;
        } else {
          directLink.href = "#";
          directLink.hidden = true;
        }
      }
      return res;
    } catch (_) {
      return null;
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
    if (modal && modal.open) modal.close();
  },

  _triggerBase64PdfDownload(base64Str, filename) {
    const byteChars = atob(base64Str);
    const byteNumbers = new Array(byteChars.length);
    for (let i = 0; i < byteChars.length; i++) {
      byteNumbers[i] = byteChars.charCodeAt(i);
    }
    const blob = new Blob([new Uint8Array(byteNumbers)], { type: "application/pdf" });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename || "BangKe_KL01b.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
  },

  async downloadSmartPdf() {
    if (this._isExportingPdf) return;
    const data = this._pdfPreviewData;
    if (!data || !data.maGV) {
      window.AppUtils.toast("Chưa có dữ liệu bảng kê để xuất PDF.", "warning");
      return;
    }

    // Tái sử dụng file PDF đã xuất nếu dữ liệu không đổi trong phiên preview này
    if (data.pdfBase64 && data.filename) {
      this._triggerBase64PdfDownload(data.pdfBase64, data.filename);
      window.AppUtils.toast(`✅ Đã tải file ${data.filename}`, "success");
      return;
    }

    const btn = document.getElementById("btnDownloadSmartPdf");
    this._isExportingPdf = true;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "⏳ Đang tạo PDF A4...";
    }

    try {
      const res = await window.GasApi.call("exportPersonalPdf", {
        maGV: data.maGV,
        hoTen: data.hoTen,
        teacherInfo: data.teacherInfo,
        zones: data.zones
      });

      if (res && res.googleSheetPdfUrl) {
        data.googleSheetPdfUrl = res.googleSheetPdfUrl;
        this.currentDownloadUrl = res.googleSheetPdfUrl;
      }

      if (res && res.success && res.pdfBase64 && !res.fallbackOnly) {
        data.pdfBase64 = res.pdfBase64;
        data.filename = res.filename || `BangKe_KL01b_${data.maGV}.pdf`;
        this._triggerBase64PdfDownload(data.pdfBase64, data.filename);
        window.AppUtils.toast(`✅ Đã tải file PDF tối ưu A4 Dọc: ${data.filename}`, "success", 4500);
        return;
      }

      // Fallback thông minh sang xuất PDF trực tiếp từ Google Sheet (đã cấu hình A4 dọc, lề hẹp, fitw=true, fzr=true)
      const fallbackUrl = (res && res.googleSheetPdfUrl) || data.googleSheetPdfUrl;
      if (fallbackUrl) {
        window.AppUtils.toast("⚠️ Chuyển sang tải PDF trực tiếp từ Google Sheet (A4 Dọc, lề hẹp, co gọn 1 trang).", "info", 5000);
        window.open(fallbackUrl, "_blank", "noopener,noreferrer");
      } else {
        window.AppUtils.toast("⚠️ Không thể tạo PDF trên máy chủ — đang mở hộp thoại In/Lưu PDF của trình duyệt.", "warning", 5000);
        this.printSmartPdf();
      }
    } catch (err) {
      const fallbackUrl = data.googleSheetPdfUrl;
      if (fallbackUrl) {
        window.AppUtils.toast("⚠️ Lỗi tạo PDF — chuyển sang xuất PDF từ Google Sheet.", "warning", 4500);
        window.open(fallbackUrl, "_blank", "noopener,noreferrer");
      } else {
        this.printSmartPdf();
      }
    } finally {
      this._isExportingPdf = false;
      if (btn) {
        btn.disabled = false;
        btn.textContent = "📥 Tải file PDF (.pdf)";
      }
    }
  },

  printSmartPdf() {
    const iframe = document.getElementById("previewIframe");
    try {
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        return;
      }
    } catch (_) {}

    if (this._pdfPreviewData && this._pdfPreviewData.html) {
      const win = window.open("", "_blank");
      if (win) {
        win.document.open();
        win.document.write(this._pdfPreviewData.html);
        win.document.close();
        setTimeout(() => {
          try { win.focus(); win.print(); } catch (_) {}
        }, 300);
        return;
      }
    }

    this.openGoogleSheetPdfFallback();
  },

  async openGoogleSheetPdfFallback() {
    const data = this._pdfPreviewData;
    const maGV = (data && data.maGV) || (window.DetailsModule && window.DetailsModule.currentMaGV) || (window.AuthModule && window.AuthModule.currentUser && window.AuthModule.currentUser.maGV);
    if (!maGV) return;

    let pdfUrl = (data && data.googleSheetPdfUrl) || this.currentDownloadUrl || "";
    if (!pdfUrl) {
      const res = await this._fetchGoogleSheetPdfMeta(maGV, this._pdfPreviewSeq);
      pdfUrl = (res && res.pdfExportUrl) || "";
    }

    if (pdfUrl) {
      window.open(pdfUrl, "_blank", "noopener,noreferrer");
      window.AppUtils.toast("📑 Đang mở lệnh xuất PDF từ Google Sheet (A4 Dọc, lề hẹp, co gọn 1 trang).", "info", 4000);
    } else {
      window.AppUtils.toast("Không tìm thấy file Google Sheet cá nhân để xuất PDF dự phòng.", "warning", 4500);
    }
  },

  async openCurrentTeacherSheet() {
    if (!this.isCurrentUserManager()) {
      window.AppUtils.toast("Chức năng mở Google Sheet gốc chỉ dành cho cấp Quản lý. Giảng viên vui lòng dùng Xem/Tải PDF.", "info", 4500);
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
