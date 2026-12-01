// ============================================================================
// MODULE UPLOAD EXCEL TKB, XEM TRƯỚC BẢNG KÊ CÁ NHÂN & XUẤT FILE TỔNG HỢP
// ============================================================================
window.ReportsModule = {
  currentDownloadUrl: "",

  async uploadTkbExcel() {
    const fileInput = document.getElementById("tkbExcelFileInput");
    const logBox = document.getElementById("uploadResultLog");
    const btn = document.getElementById("btnUploadTkb");

    if (!fileInput.files || fileInput.files.length === 0) {
      return alert("Vui lòng chọn file Excel (.xlsx) trước khi tải lên!");
    }

    const file = fileInput.files[0];
    btn.disabled = true;
    btn.innerText = "⏳ Đang đọc & gửi file...";
    logBox.innerHTML = "⏳ Hệ thống đang phân tích và tách dòng lịch giảng dạy...";

    const reader = new FileReader();
    reader.onload = async (e) => {
      const base64Data = e.target.result.split(",")[1];
      const res = await window.GasApi.call("processUploadedFile", {
        base64Data: base64Data,
        fileName: file.name
      });

      btn.disabled = false;
      btn.innerText = "🚀 Tải lên & Đồng bộ TKB";
      logBox.innerHTML = res ? res.message : "❌ Lỗi không xác định!";
    };
    reader.readAsDataURL(file);
  },

  async openPersonalPreview() {
    const maGV = window.DetailsModule.currentMaGV;
    if (!maGV) return;

    const res = await window.GasApi.call("chuanBiPreviewBangKeCaNhan", { maGV });
    if (!res || !res.success) {
      return alert("❌ " + (res ? res.message : "Không thể tạo bản xem trước!"));
    }

    this.currentDownloadUrl = res.downloadUrl;
    document.getElementById("previewIframe").src = res.previewUrl;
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

    if (!confirm(`Xuất File Tổng hợp Khối lượng cho ${list.length} giảng viên đang lọc?`)) return;

    const progBox = document.getElementById("syncProgressContainer");
    const progBar = document.getElementById("syncProgressBar");
    const progPct = document.getElementById("syncProgressPercent");
    const progLbl = document.getElementById("syncProgressLabel");

    progBox.style.display = "block";
    const BATCH_SIZE = 15;
    const totalBatches = Math.ceil(list.length / BATCH_SIZE);

    for (let b = 0; b < totalBatches; b++) {
      const batch = list.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
      const pct = Math.round(((b + 1) / totalBatches) * 100);
      progBar.style.width = `${pct}%`;
      progPct.innerText = `${pct}%`;
      progLbl.innerText = `📊 Đang tổng hợp dữ liệu đợt ${b + 1}/${totalBatches}...`;

      const res = await window.GasApi.call("thongKeKhoiLuongHangLoat", {
        teachers: batch,
        isFirst: (b === 0),
        isLast: (b === totalBatches - 1)
      });

      if (!res || !res.success) {
        progBox.style.display = "none";
        return alert("❌ Lỗi xuất báo cáo: " + (res ? res.message : ""));
      }

      if (b === totalBatches - 1 && res.url) {
        progBox.style.display = "none";
        if (confirm(`${res.message}\n\nBạn có muốn mở ngay File Tổng hợp vừa tạo không?`)) {
          window.open(res.url, "_blank");
        }
      }
    }
  },

  async openLatestReportLink() {
    const res = await window.GasApi.call("layLinkBaoCaoTheoMaGV", {});
    if (res && res.success && res.url && res.url.startsWith("http")) {
      window.open(res.url, "_blank");
    } else {
      alert(res ? res.url : "Không tìm thấy link báo cáo!");
    }
  }
};