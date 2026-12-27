// ============================================================================
// MODULE UPLOAD EXCEL TKB, XEM TRƯỚC BẢNG KÊ, XUẤT EXCEL (KL 01a / KL 04)
// ============================================================================
window.ReportsModule = {
  currentDownloadUrl: "",
  _cachedWorkbook: null,
  _cachedFileName: "",
  _isRunningBatchStats: false,
  _uploadBound: false,

  init() {
    if (this._uploadBound) return;
    this._uploadBound = true;

    const dropzone = document.getElementById("uploadDropzone");
    const fileInput = document.getElementById("tkbExcelFileInput");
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
  },

  _inspectSelectedFile(file) {
    const metaBox = document.getElementById("uploadFileMeta");
    const sheetRow = document.getElementById("uploadSheetSelectRow");
    const sheetSel = document.getElementById("tkbSheetSelect");
    const logBox = document.getElementById("uploadResultLog");

    this._cachedWorkbook = null;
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

        const firstRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheets[0]], { header: 1, defval: "" });
        if (metaBox) {
          metaBox.innerHTML = `✅ Đã chọn: <strong>${esc(file.name)}</strong> (${sizeKb} KB) • ${sheets.length} sheet • Sheet đầu: <strong>${firstRows.length}</strong> dòng`;
        }

        if (sheetRow && sheetSel) {
          if (sheets.length > 1) {
            sheetRow.hidden = false;
            sheetSel.innerHTML = sheets.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join("");
          } else {
            sheetRow.hidden = true;
            sheetSel.innerHTML = `<option value="${esc(sheets[0])}">${esc(sheets[0])}</option>`;
          }
        }
      } catch (err) {
        this._cachedWorkbook = null;
        if (metaBox) {
          metaBox.innerHTML = `<span style="color:var(--danger); font-weight:600;">❌ Không đọc được file: ${esc(err.message)}</span>`;
        }
      }
    };
    reader.onerror = () => {
      this._cachedWorkbook = null;
      if (metaBox) {
        metaBox.innerHTML = `<span style="color:var(--danger); font-weight:600;">❌ Lỗi đọc file từ thiết bị. Vui lòng thử lại!</span>`;
      }
    };
    reader.readAsArrayBuffer(file);
  },

  async uploadTkbExcel() {
    const fileInput = document.getElementById("tkbExcelFileInput");
    const logBox = document.getElementById("uploadResultLog");
    const btn = document.getElementById("btnUploadTkb");
    const sheetSel = document.getElementById("tkbSheetSelect");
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

    const sheetName = (sheetSel && sheetSel.value) || this._cachedWorkbook.SheetNames[0];
    const targetSheet = this._cachedWorkbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(targetSheet, { header: 1, defval: "" });

    if (!rows || rows.length === 0) {
      window.AppUtils.toast("Sheet đã chọn không có dữ liệu!", "warning");
      return;
    }

    const scopeVal = document.getElementById("uploadSemesterScope")?.value || "ALL";
    const scopeMap = {
      ALL: ["1", "2", "HÈ"],
      HK2_HE: ["2", "HÈ"],
      HK2: ["2"],
      HE: ["HÈ"],
      HK1: ["1"]
    };
    const targetSemesters = scopeMap[scopeVal] || ["1", "2", "HÈ"];
    const preserveSplitV2 = document.getElementById("uploadPreserveSplitV2Chk")?.checked !== false;
    const markAffectedTeachers = document.getElementById("uploadMarkAffectedChk")?.checked !== false;
    const auditMeta = (window.AuthModule && typeof window.AuthModule.getAuditUserMeta === "function")
      ? window.AuthModule.getAuditUserMeta()
      : {};

    btn.disabled = true;
    btn.textContent = "⏳ Đang đồng bộ lên Google Sheets...";
    if (logBox) {
      logBox.innerHTML = `⏳ Đang gửi <strong>${rows.length}</strong> dòng từ sheet <strong>${esc(sheetName)}</strong> (${esc(this._cachedFileName)}) — Phạm vi: <strong>${esc(targetSemesters.join(", "))}</strong>...`;
    }

    try {
      const res = await window.GasApi.call("importTkbData", {
        rows: rows,
        targetSemesters: targetSemesters,
        semesterScope: scopeVal,
        preserveSplitV2: preserveSplitV2,
        markAffectedTeachers: markAffectedTeachers,
        ...auditMeta
      });
      if (res && res.success) {
        const affectedCount = Number(res.affectedCount || (Array.isArray(res.affectedMaGv) ? res.affectedMaGv.length : 0));
        const affectedHint = affectedCount > 0
          ? `<br/><span style="color:#1d4ed8;">🔄 Phát hiện <strong>${affectedCount}</strong> giảng viên có biến động lớp (đã đánh dấu CHỜ_ĐỒNG_BỘ). Chuyển sang Tab 1 để chạy Đồng bộ thông minh.</span>`
          : "";
        const msg = esc(res.message || "Đồng bộ TKB thành công!");
        if (logBox) logBox.innerHTML = `<span style="color:var(--success); font-weight:700;">✅ ${msg}</span>${affectedHint}`;
        window.AppUtils.toast(res.message || "Đồng bộ TKB thành công!", "success", 5500);
        if (window.TeachersModule && typeof window.TeachersModule.reloadTeachersList === "function") {
          window.TeachersModule.reloadTeachersList();
        }
      } else {
        const msg = esc((res && res.message) || "Import thất bại!");
        if (logBox) logBox.innerHTML = `<span style="color:var(--danger); font-weight:700;">❌ ${msg}</span>`;
        window.AppUtils.toast(res ? res.message : "Import thất bại!", "error", 5500);
      }
    } catch (err) {
      if (logBox) logBox.innerHTML = `<span style="color:var(--danger);">❌ Lỗi tải lên: ${esc(err.message)}</span>`;
      window.AppUtils.toast("Lỗi tải lên: " + err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "🚀 Tải lên & Đồng bộ TKB";
    }
  },

  async openPersonalPreview() {
    const maGV = window.DetailsModule && window.DetailsModule.currentMaGV;
    if (!maGV) return;

    const modal = document.getElementById("previewModal");
    const iframe = document.getElementById("previewIframe");
    const loadingEl = document.getElementById("previewLoadingState");
    const directLink = document.getElementById("previewOpenDirectLink");

    if (modal && !modal.open) modal.showModal();
    if (iframe) {
      iframe.hidden = true;
      iframe.src = "about:blank";
    }
    if (loadingEl) loadingEl.hidden = false;
    if (directLink) directLink.hidden = true;

    const res = await window.GasApi.call("previewPersonalReport", { maGV });
    if (loadingEl) loadingEl.hidden = true;

    if (!res || !res.success) {
      if (modal && modal.open) modal.close();
      window.AppUtils.toast(res ? res.message : "Không thể tạo bản xem trước!", "error", 5000);
      return;
    }

    this.currentDownloadUrl = res.xlsxExportUrl || res.pdfExportUrl || res.sheetUrl || "";
    const previewUrl = res.fileId
      ? `https://docs.google.com/spreadsheets/d/${res.fileId}/preview`
      : res.sheetUrl;

    if (directLink && (res.sheetUrl || previewUrl)) {
      directLink.href = res.sheetUrl || previewUrl;
      directLink.hidden = false;
    }
    if (iframe) {
      iframe.hidden = false;
      iframe.src = previewUrl;
    }
  },

  closePersonalPreview() {
    const modal = document.getElementById("previewModal");
    const iframe = document.getElementById("previewIframe");
    if (iframe) iframe.src = "about:blank";
    if (modal && modal.open) modal.close();
  },

  downloadPersonalExcel() {
    if (this.currentDownloadUrl) {
      window.open(this.currentDownloadUrl, "_blank", "noopener,noreferrer");
    } else {
      window.AppUtils.toast("Chưa có đường dẫn tải file Excel từ Google Sheets.", "warning");
    }
  },

  /**
   * Xuất nhanh file Excel Mẫu KL 01a trực tiếp trên trình duyệt (SheetJS) từ dữ liệu bảng kê đang mở.
   */
  exportPersonalExcelLocal() {
    if (typeof XLSX === "undefined") {
      window.AppUtils.toast("Thư viện xuất Excel chưa sẵn sàng!", "error");
      return;
    }
    const dm = window.DetailsModule;
    if (!dm || !dm.currentMaGV) return;

    const bd = dm.calcKl01Breakdown();
    const semFn = window.AppUtils.normalizeSemesterKey.bind(window.AppUtils);
    const info = dm.currentTeacherInfo || {};

    const splitSemCols = (qc, hocKy) => {
      const k = semFn(hocKy);
      return [k === "hk1" ? qc : "", k === "hk2" ? qc : "", k === "hkHe" ? qc : ""];
    };

    const aoa = [
      [info.khoa || "ĐƠN VỊ", "", "", "", "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM"],
      [`BỘ MÔN: ${info.boMon || ""}`, "", "", "", "Độc lập - Tự do - Hạnh phúc"],
      [],
      ["KẾ HOẠCH KHỐI LƯỢNG ĐÀO TẠO (Mẫu KL 01a - Xuất nhanh từ Web)"],
      [`HỌ TÊN GV: ${dm.currentHoTen}`, "", "", `MÃ GV MYDTU: ${dm.currentMaGV}`],
      [],
      ["1. Khối lượng giảng dạy lý thuyết, thực hành…"],
      ["STT", "Mã", "Số hiệu", "Mã ghép", "Tên học phần giảng dạy", "Khối lớp", "Loại hình", "Học kỳ", "SL SV", "Hệ số lớp", "Hệ số môn", "Giờ giảng dạy", "QC HK I", "QC HK II", "QC HK Hè"]
    ];

    let totalGioV1 = 0;
    (dm.zonesData.v1 || []).forEach((r, i) => {
      const qc = dm.calcRowQuyChuan(r, "v1");
      totalGioV1 += dm.parseNum(r.soGio, 0);
      aoa.push([
        i + 1, r.maChu, r.maSo, `${r.maChu}${r.maSo}`, r.tenMon, r.khoiLop, r.loaiLop, r.hocKy,
        r.soSV, r.heSoLop, r.heSoMon, r.soGio, ...splitSemCols(qc, r.hocKy)
      ]);
    });
    aoa.push(["TỔNG CỘNG VÙNG 1", "", "", "", "", "", "", "", "", "", "", totalGioV1, bd.byZone.v1.hk1, bd.byZone.v1.hk2, bd.byZone.v1.hkHe]);
    aoa.push([]);

    aoa.push(["2. Khối lượng hướng dẫn đồ án; thực tập; đi thực tế…"]);
    aoa.push(["STT", "Mã", "Số hiệu", "Mã ghép", "Tên học phần hướng dẫn", "Khối lớp", "Loại hình", "Học kỳ", "Số TC", "ĐVT", "Số lượng", "Hệ số TB", "QC HK I", "QC HK II", "QC HK Hè"]);
    (dm.zonesData.v2 || []).forEach((r, i) => {
      const qc = dm.calcRowQuyChuan(r, "v2");
      aoa.push([
        i + 1, r.maChu, r.maSo, `${r.maChu}${r.maSo}`, r.tenMon, r.khoiLop, r.loaiLop, r.hocKy,
        r.soTinChi || 0, r.donViTinh || "SV", r.soLuong, r.heSo, ...splitSemCols(qc, r.hocKy)
      ]);
    });
    aoa.push(["TỔNG CỘNG VÙNG 2", "", "", "", "", "", "", "", "", "", "", "", bd.byZone.v2.hk1, bd.byZone.v2.hk2, bd.byZone.v2.hkHe]);
    aoa.push([]);

    aoa.push(["3. Khối lượng chấm bài"]);
    aoa.push(["STT", "Mã", "Số hiệu", "Mã ghép", "Tên học phần chấm bài cuối kỳ", "Khối lớp", "Loại hình", "Học kỳ", "Lần thi", "ĐVT", "Số lượng", "Hệ số", "QC HK I", "QC HK II", "QC HK Hè"]);
    (dm.zonesData.v3 || []).forEach((r, i) => {
      const qc = dm.calcRowQuyChuan(r, "v3");
      aoa.push([
        i + 1, r.maChu, r.maSo, `${r.maChu}${r.maSo}`, r.tenMon, r.khoiLop, r.loaiLop, r.hocKy,
        r.lanThi || "1", "Bài", r.soLuong, r.heSo, ...splitSemCols(qc, r.hocKy)
      ]);
    });
    aoa.push(["TỔNG CỘNG VÙNG 3", "", "", "", "", "", "", "", "", "", "", "", bd.byZone.v3.hk1, bd.byZone.v3.hk2, bd.byZone.v3.hkHe]);
    aoa.push([]);

    aoa.push(["4. Khối lượng đề thi"]);
    aoa.push(["STT", "Mã", "Số hiệu", "Mã ghép", "Đề thi", "Khối lớp", "Loại hình", "Học kỳ", "Lần thi", "ĐVT", "Số lượng", "Hệ số", "QC HK I", "QC HK II", "QC HK Hè"]);
    (dm.zonesData.v4 || []).forEach((r, i) => {
      const qc = dm.calcRowQuyChuan(r, "v4");
      aoa.push([
        i + 1, r.maChu, r.maSo, `${r.maChu}${r.maSo}`, r.tenMon, r.khoiLop, r.loaiLop, r.hocKy,
        r.lanThi || "1", "Đề", r.soDe, r.heSo, ...splitSemCols(qc, r.hocKy)
      ]);
    });
    aoa.push(["TỔNG CỘNG VÙNG 4", "", "", "", "", "", "", "", "", "", "", "", bd.byZone.v4.hk1, bd.byZone.v4.hk2, bd.byZone.v4.hkHe]);
    aoa.push([]);

    aoa.push(["5–7. Coi thi, Sinh hoạt khoa/BM & Cố vấn học tập", "", "", "", "", "", "", "", "", "", "", "", "HK I", "HK II", "HK Hè"]);
    (dm.zonesData.v5 || []).forEach(r => {
      aoa.push([r.tenMon, "", "", "", "", "", "", "", "", "", "", "", r.hocKy1 || 0, r.hocKy2 || 0, r.hasSummer ? (r.hocKyHe || 0) : ""]);
    });
    aoa.push([]);

    aoa.push(["8. Hoạt động khoa học", "", "", "", "", "", "", "", "", "", "", "", "", "QUI CHUẨN"]);
    (dm.zonesData.v6 || []).forEach(r => {
      aoa.push([r.stt, r.tenMon, "", "", "", "", "", "", "", "", "", "", "", dm.calcRowQuyChuan(r, "v6")]);
    });
    aoa.push(["TỔNG CỘNG NCKH", "", "", "", "", "", "", "", "", "", "", "", "", bd.nckhTotal]);
    aoa.push([]);

    aoa.push(["I. KHỐI LƯỢNG GIẢNG DẠY ĐẠI HỌC, CAO ĐẲNG:", "", "", "", bd.teachingTotal]);
    aoa.push(["   1. KHỐI LƯỢNG HKI:", "", "", "", bd.hk1]);
    aoa.push(["   2. KHỐI LƯỢNG HKII:", "", "", "", bd.hk2]);
    aoa.push(["   3. KHỐI LƯỢNG HK HÈ:", "", "", "", bd.hkHe]);
    aoa.push(["II. NGHIÊN CỨU KHOA HỌC:", "", "", "", bd.nckhTotal]);
    aoa.push(["TỔNG QUI CHUẨN:", "", "", "", bd.grandTotal]);

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [
      { wch: 6 }, { wch: 10 }, { wch: 8 }, { wch: 12 }, { wch: 36 },
      { wch: 12 }, { wch: 8 }, { wch: 8 }, { wch: 8 }, { wch: 9 },
      { wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Mau_KL01a");
    const safeName = String(dm.currentHoTen || dm.currentMaGV).replace(/[\\/:*?"<>|]/g, "_");
    XLSX.writeFile(wb, `KL01a_${safeName}_${dm.currentMaGV}.xlsx`);
    window.AppUtils.toast("Đã xuất file Excel Mẫu KL 01a thành công!", "success");
  },

  /**
   * Xuất danh sách giảng viên đang lọc ra file Excel tổng hợp nhanh (Mẫu KL 04 tóm tắt).
   */
  exportFilteredTeachersExcel() {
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
    const user = window.AuthModule.currentUser || {};
    const res = await window.GasApi.call("getPersonalReportLink", { maGV: user.maGV });
    const targetUrl = res && (res.sheetUrl || res.pdfExportUrl);
    if (res && res.success && targetUrl) {
      window.open(targetUrl, "_blank", "noopener,noreferrer");
    } else {
      window.AppUtils.toast(res ? res.message : "Không tìm thấy link bảng kê cá nhân!", "warning");
    }
  }
};
