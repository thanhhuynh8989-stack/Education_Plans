// ============================================================================
// MODULE UPLOAD EXCEL TKB, XEM TRƯỚC BẢNG KÊ CÁ NHÂN & THỐNG KÊ HÀNG LOẠT
// ============================================================================
window.ReportsModule = {
  currentDownloadUrl: "",
  statsPollingTimer: null,

  async uploadTkbExcel() {
    const fileInput = document.getElementById("tkbExcelFileInput");
    const logBox = document.getElementById("uploadResultLog");
    const btn = document.getElementById("btnUploadTkb");

    if (!fileInput.files || fileInput.files.length === 0) {
      return alert("Vui lòng chọn file Excel (.xlsx, .xls, .csv) trước khi tải lên!");
    }
    if (typeof XLSX === "undefined") {
      return alert("❌ Không tải được thư viện đọc Excel (SheetJS). Vui lòng kiểm tra kết nối mạng!");
    }

    const file = fileInput.files[0];
    btn.disabled = true;
    btn.innerText = "⏳ Đang đọc file Excel...";
    logBox.innerHTML = "⏳ Hệ thống đang phân tích cấu trúc file trên trình duyệt...";

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: "array" });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: "" });

        btn.innerText = "⏳ Đang đồng bộ lên Google Sheets...";
        logBox.innerHTML = `⏳ Đã đọc ${rows.length} dòng từ file <strong>${file.name}</strong>. Đang gửi lên máy chủ...`;

        // Khớp chính xác action importTkbData với payload { rows } của Backend
        const res = await window.GasApi.call("importTkbData", { rows: rows });

        btn.disabled = false;
        btn.innerText = "🚀 Tải lên & Đồng bộ TKB";

        if (res && res.success) {
          logBox.innerHTML = `<span style="color:#1e8e3e; font-weight:700;">✅ ${res.message}</span>`;
        } else {
          logBox.innerHTML = `<span style="color:#d93025; font-weight:700;">❌ ${res ? res.message : "Import thất bại!"}</span>`;
        }
      } catch (err) {
        btn.disabled = false;
        btn.innerText = "🚀 Tải lên & Đồng bộ TKB";
        logBox.innerHTML = `<span style="color:#d93025;">❌ Lỗi đọc file Excel: ${err.message}</span>`;
      }
    };
    reader.readAsArrayBuffer(file);
  },

  async openPersonalPreview() {
    const maGV = window.DetailsModule.currentMaGV;
    if (!maGV) return;

    // Khớp action previewPersonalReport của Backend
    const res = await window.GasApi.call("previewPersonalReport", { maGV });
    if (!res || !res.success) {
      return alert("❌ " + (res ? res.message : "Không thể tạo bản xem trước!"));
    }

    this.currentDownloadUrl = res.xlsxExportUrl || res.pdfExportUrl || res.sheetUrl;
    const previewUrl = res.fileId
      ? `https://docs.google.com/spreadsheets/d/${res.fileId}/preview`
      : res.sheetUrl;

    document.getElementById("previewIframe").src = previewUrl;
    document.getElementById("previewModal").style.display = "flex";
  },

  downloadPersonalExcel() {
    if (this.currentDownloadUrl) {
      window.open(this.currentDownloadUrl, "_blank");
    }
  },

  async exportBatchReport() {
    const list = window.TeachersModule.filteredTeachers;
    if (!list || list.length === 0) {
      return alert("Danh sách giảng viên đang trống!");
    }

    if (!confirm(`Chạy thống kê và cập nhật Tổng giờ quy chuẩn cho ${list.length} giảng viên đang lọc?`)) return;

    const progBox = document.getElementById("syncProgressContainer");
    const progBar = document.getElementById("syncProgressBar");
    const progPct = document.getElementById("syncProgressPercent");
    const progLbl = document.getElementById("syncProgressLabel");

    progBox.style.display = "block";
    progBar.style.width = "0%";
    progPct.innerText = "0%";
    progLbl.innerText = "📊 Đang khởi tạo hàng chờ thống kê...";

    const maGvList = list.map(t => t.maGV);
    // Khớp action startBatchStatistics của Backend
    const res = await window.GasApi.call("startBatchStatistics", { maGvList });

    if (!res || !res.success) {
      progBox.style.display = "none";
      return alert("❌ Lỗi thống kê: " + (res ? res.message : ""));
    }

    if (res.status === "COMPLETED") {
      progBar.style.width = "100%";
      progPct.innerText = "100%";
      progLbl.innerText = "✅ " + (res.message || "Hoàn thành thống kê!");
      setTimeout(() => {
        progBox.style.display = "none";
        window.TeachersModule.reloadTeachersList();
      }, 1500);
      return;
    }

    const queueKey = res.queueKey;
    if (this.statsPollingTimer) clearInterval(this.statsPollingTimer);
    this.statsPollingTimer = setInterval(async () => {
      const pRes = await window.GasApi.call("getQueueStatus", { queueKey });
      if (pRes && pRes.success && pRes.data) {
        const st = pRes.data;
        const pct = st.total > 0 ? Math.round((st.processed / st.total) * 100) : 0;
        progBar.style.width = `${pct}%`;
        progPct.innerText = `${pct}%`;
        progLbl.innerText = `📊 Đang thống kê: ${st.processed}/${st.total} giảng viên...`;

        if (st.status === "COMPLETED") {
          clearInterval(this.statsPollingTimer);
          progLbl.innerText = "✅ Hoàn thành cập nhật Tổng giờ quy chuẩn!";
          setTimeout(() => {
            progBox.style.display = "none";
            window.TeachersModule.reloadTeachersList();
          }, 1500);
        }
      }
    }, 2500);
  },

  async openLatestReportLink() {
    const user = window.AuthModule.currentUser || {};
    // Khớp action getPersonalReportLink của Backend
    const res = await window.GasApi.call("getPersonalReportLink", { maGV: user.maGV });
    const targetUrl = res && (res.sheetUrl || res.pdfExportUrl);
    if (res && res.success && targetUrl) {
      window.open(targetUrl, "_blank");
    } else {
      alert(res ? res.message : "Không tìm thấy link bảng kê cá nhân!");
    }
  }
};