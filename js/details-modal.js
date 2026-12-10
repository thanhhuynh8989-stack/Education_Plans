// ============================================================================
// MODULE MODAL CHI TIẾT BẢNG KÊ (KHỚP VỚI BACKEND getTeacherDetails / saveTeacherDetails)
// ============================================================================
window.DetailsModule = {
  currentMaGV: "",
  currentHoTen: "",
  isCurrentLocked: false,
  activeZone: "v1",
  zoneData: { v1: [], v2: [], v3: [], v4: [], v8: [0, 0, 0] },
  zone8Labels: ["Đề tài NCKH", "Hướng dẫn sinh viên NCKH", "Hoạt động khác"],
  tkbCatalogCache: null,

  async openDetailsModal(maGV, hoTen) {
    this.currentMaGV = maGV;
    this.currentHoTen = hoTen;
    this.activeZone = "v1";

    document.getElementById("modalTeacherTitle").innerText = `Bảng kê: [${maGV}] ${hoTen}`;
    document.getElementById("modalTeacherSub").innerText = "⏳ Đang nạp dữ liệu chi tiết từ Google Sheets...";
    document.getElementById("modalZonesBody").innerHTML = '<div style="text-align:center; padding:40px;">⏳ Đang tải bảng kê...</div>';
    document.getElementById("detailsModal").style.display = "flex";
    this.disableSaveBtn();

    const res = await window.GasApi.call("getTeacherDetails", { maGV });

    if (!res || !res.success) {
      document.getElementById("detailsModal").style.display = "none";
      alert("❌ " + (res ? res.message : "Không thể tải bảng kê chi tiết!"));
      return;
    }

    this.isCurrentLocked = Boolean(res.isLocked);
    if (this.isCurrentLocked) {
      document.getElementById("modalTeacherSub").innerHTML =
        `<span style="color:#d93025; font-weight:700;">🔒 Bảng kê đang ở chế độ CHỈ XEM (Đã khóa). Tổng quy chuẩn: ${Number(res.totalQuyChuan || 0).toFixed(2)}</span>`;
    } else {
      document.getElementById("modalTeacherSub").innerText =
        `Chỉnh sửa trực tiếp và bấm CẬP NHẬT để lưu đồng bộ 2 chiều. Tổng quy chuẩn hiện tại: ${Number(res.totalQuyChuan || 0).toFixed(2)}`;
    }

    // Chuyển đổi dữ liệu từ res.zones (zone_1..zone_4) & res.zone8 sang state Frontend
    const z1Raw = (res.zones && res.zones.zone_1 && res.zones.zone_1.rows) || [];
    const z2Raw = (res.zones && res.zones.zone_2 && res.zones.zone_2.rows) || [];
    const z3Raw = (res.zones && res.zones.zone_3 && res.zones.zone_3.rows) || [];
    const z4Raw = (res.zones && res.zones.zone_4 && res.zones.zone_4.rows) || [];

    // Cột trên file cá nhân (0-based): B=1(Mã chữ), C=2(Mã số), F=5(Khối), G=6(Loại), H=7(HK), I=8(SV), J=9(ĐV), K=10(Giờ), L=11(Hệ số)
    this.zoneData.v1 = z1Raw
      .filter(r => r.cells && (r.cells[1] || r.cells[2]))
      .map(r => [r.cells[1], r.cells[2], r.cells[5], r.cells[6], r.cells[7], r.cells[8], r.cells[11], r.cells[10]]);

    this.zoneData.v2 = z2Raw
      .filter(r => r.cells && (r.cells[1] || r.cells[2]))
      .map(r => [r.cells[1], r.cells[2], r.cells[5], r.cells[6], r.cells[7], r.cells[9], r.cells[10], r.cells[11]]);

    this.zoneData.v3 = z3Raw
      .filter(r => r.cells && (r.cells[1] || r.cells[2]))
      .map(r => [r.cells[1], r.cells[2], r.cells[5], r.cells[6], r.cells[7], r.cells[10]]);

    this.zoneData.v4 = z4Raw
      .filter(r => r.cells && (r.cells[1] || r.cells[2]))
      .map(r => [r.cells[1], r.cells[2], r.cells[5], r.cells[6], r.cells[7], r.cells[10]]);

    const z8Arr = res.zone8 || [];
    this.zone8Labels = [
      (z8Arr[0] && z8Arr[0].label) || "Đề tài NCKH",
      (z8Arr[1] && z8Arr[1].label) || "Hướng dẫn sinh viên NCKH",
      (z8Arr[2] && z8Arr[2].label) || "Hoạt động khác"
    ];
    this.zoneData.v8 = [
      (z8Arr[0] && z8Arr[0].value) || 0,
      (z8Arr[1] && z8Arr[1].value) || 0,
      (z8Arr[2] && z8Arr[2].value) || 0
    ];

    this.switchZone("v1");
  },

  closeModal() {
    document.getElementById("detailsModal").style.display = "none";
  },

  enableSaveBtn() {
    if (this.isCurrentLocked) return;
    const btn = document.getElementById("btnSaveDetails");
    if (btn) {
      btn.disabled = false;
      btn.className = "btn-save-active";
    }
  },

  disableSaveBtn() {
    const btn = document.getElementById("btnSaveDetails");
    if (btn) {
      btn.disabled = true;
      btn.className = "btn-save-disabled";
    }
  },

  switchZone(zoneKey) {
    this.captureCurrentZoneInputs();
    this.activeZone = zoneKey;

    document.querySelectorAll(".zone-tab").forEach(btn => {
      btn.classList.toggle("active", btn.getAttribute("data-zone") === zoneKey);
    });

    this.renderActiveZone();
  },

  renderActiveZone() {
    const body = document.getElementById("modalZonesBody");
    const z = this.activeZone;
    const ro = this.isCurrentLocked ? "disabled" : "";

    if (z === "v1" || z === "v2") {
      const rows = this.zoneData[z] || [];
      const addBtnHtml = this.isCurrentLocked ? "" : `
        <div style="margin-bottom:12px; display:flex; justify-content:space-between; align-items:center;">
          <strong>Danh sách lớp (${rows.length} dòng)</strong>
          <button type="button" class="btn-info" onclick="window.DetailsModule.openAddPopup()">➕ Thêm lớp từ TKB</button>
        </div>
      `;

      const cardsHtml = rows.map((r, idx) => `
        <div class="zone-card" data-row-idx="${idx}">
          <div class="zone-card-grid">
            <div><label>Mã chữ</label><input ${ro} type="text" data-field="0" value="${r[0] || ''}"></div>
            <div><label>Mã số</label><input ${ro} type="text" data-field="1" value="${r[1] || ''}"></div>
            <div><label>Khối lớp</label><input ${ro} type="text" data-field="2" value="${r[2] || ''}"></div>
            <div><label>Loại lớp</label><input ${ro} type="text" data-field="3" value="${r[3] || ''}"></div>
            <div><label>Học kỳ</label><input ${ro} type="text" data-field="4" value="${r[4] || ''}"></div>
            <div><label>${z === 'v1' ? 'Số SV' : 'Số SV / ĐA'}</label><input ${ro} type="number" data-field="5" value="${r[5] || ''}"></div>
            <div><label>${z === 'v1' ? 'Hệ số' : 'Số giờ'}</label><input ${ro} type="number" step="0.1" data-field="6" value="${r[6] || ''}"></div>
            <div><label>${z === 'v1' ? 'Số giờ' : 'Hệ số'}</label><input ${ro} type="number" step="0.1" data-field="7" value="${r[7] || ''}"></div>
            ${this.isCurrentLocked ? "" : `
              <div>
                <button type="button" class="btn-logout" style="width:100%;" onclick="window.DetailsModule.removeZoneCard('${z}', ${idx})">🗑️ Xóa</button>
              </div>
            `}
          </div>
        </div>
      `).join("");

      body.innerHTML = addBtnHtml + (cardsHtml || '<div style="color:#888; padding:20px; text-align:center;">Chưa có lớp nào trong vùng này.</div>');
    } else if (z === "v3" || z === "v4") {
      const rows = this.zoneData[z] || [];
      body.innerHTML = rows.map((r, idx) => `
        <div class="zone-card" data-row-idx="${idx}">
          <div class="zone-card-grid">
            <div><label>Mã chữ</label><input ${ro} type="text" data-field="0" value="${r[0] || ''}"></div>
            <div><label>Mã số</label><input ${ro} type="text" data-field="1" value="${r[1] || ''}"></div>
            <div><label>Khối lớp</label><input ${ro} type="text" data-field="2" value="${r[2] || ''}"></div>
            <div><label>Loại lớp</label><input ${ro} type="text" data-field="3" value="${r[3] || ''}"></div>
            <div><label>Học kỳ</label><input ${ro} type="text" data-field="4" value="${r[4] || ''}"></div>
            <div><label>Số bài / Số đề</label><input ${ro} type="number" step="0.5" data-field="5" value="${r[5] || ''}"></div>
            ${this.isCurrentLocked ? "" : `
              <div>
                <button type="button" class="btn-logout" style="width:100%;" onclick="window.DetailsModule.removeZoneCard('${z}', ${idx})">🗑️ Xóa</button>
              </div>
            `}
          </div>
        </div>
      `).join("") || '<div style="color:#888; padding:20px; text-align:center;">Không có dữ liệu trong vùng này.</div>';
    } else if (z === "v58") {
      const v8 = this.zoneData.v8 || [0, 0, 0];
      body.innerHTML = `
        <div class="zone-card">
          <h4>Vùng 8: Nghiên cứu khoa học & Hoạt động khác (Ô cố định N262:N264)</h4>
          <div class="zone-card-grid" style="margin-top:12px;">
            <div><label>${this.zone8Labels[0]}</label><input ${ro} type="number" step="0.5" id="inp_v8_0" value="${v8[0] ?? 0}"></div>
            <div><label>${this.zone8Labels[1]}</label><input ${ro} type="number" step="0.5" id="inp_v8_1" value="${v8[1] ?? 0}"></div>
            <div><label>${this.zone8Labels[2]}</label><input ${ro} type="number" step="0.5" id="inp_v8_2" value="${v8[2] ?? 0}"></div>
          </div>
        </div>
      `;
    }
  },

  captureCurrentZoneInputs() {
    const z = this.activeZone;
    const body = document.getElementById("modalZonesBody");
    if (!body) return;

    if (["v1", "v2", "v3", "v4"].includes(z)) {
      const cards = body.querySelectorAll(".zone-card");
      if (cards.length > 0 || (this.zoneData[z] && this.zoneData[z].length === 0)) {
        const updated = [];
        cards.forEach(card => {
          const rowArr = [];
          card.querySelectorAll("input[data-field]").forEach(inp => {
            rowArr[parseInt(inp.getAttribute("data-field"), 10)] = inp.value;
          });
          updated.push(rowArr);
        });
        this.zoneData[z] = updated;
      }
    } else if (z === "v58") {
      const el0 = document.getElementById("inp_v8_0");
      if (el0) {
        this.zoneData.v8 = [
          el0.value,
          document.getElementById("inp_v8_1").value,
          document.getElementById("inp_v8_2").value
        ];
      }
    }
  },

  removeZoneCard(zoneKey, idx) {
    this.captureCurrentZoneInputs();
    this.zoneData[zoneKey].splice(idx, 1);
    this.renderActiveZone();
    this.enableSaveBtn();
  },

  async openAddPopup() {
    document.getElementById("addCoursePopup").style.display = "flex";
    if (!this.tkbCatalogCache) {
      const sel = document.getElementById("catalogSelect");
      sel.innerHTML = "<option>⏳ Đang tải danh mục lớp từ TKB...</option>";
      const res = await window.GasApi.call("getCompressedTkbCatalog", {});
      // Backend trả về res.items dạng mảng nén 12 cột: [HK, MaChu, MaSo, TenMon, SoTC, KhoiLop, LoaiLop, MaGV, TenGV, SoGio, SoSV, HeSo]
      const rawItems = (res && res.success) ? (res.items || []) : [];
      this.tkbCatalogCache = rawItems.map(arr => ({
        hocky: arr[0] || "",
        maChu: arr[1] || "",
        maSo: arr[2] || "",
        tenMon: arr[3] || "",
        soTC: arr[4] || 0,
        khoi: arr[5] || "",
        loai: arr[6] || "LEC",
        gio: arr[9] || 0,
        sv: arr[10] || 0,
        heSo: arr[11] || 1.0
      }));
    }
    this.filterCatalog();
  },

  closeAddPopup() {
    document.getElementById("addCoursePopup").style.display = "none";
  },

  filterCatalog() {
    const q = (document.getElementById("catalogSearchInput").value || "").toLowerCase().trim();
    const list = (this.tkbCatalogCache || []).filter(item =>
      `${item.maChu} ${item.maSo} ${item.khoi} ${item.tenMon}`.toLowerCase().includes(q)
    ).slice(0, 100);

    const sel = document.getElementById("catalogSelect");
    sel.innerHTML = list.map((item, i) =>
      `<option value="${i}" data-json='${JSON.stringify(item).replace(/'/g, "&#39;")}'>[${item.hocky}] ${item.maChu} ${item.maSo} - Khối: ${item.khoi} (${item.loai})</option>`
    ).join("");
  },

  onSelectCatalogItem() {
    const sel = document.getElementById("catalogSelect");
    const opt = sel.options[sel.selectedIndex];
    if (!opt || !opt.getAttribute("data-json")) return;
    const item = JSON.parse(opt.getAttribute("data-json"));

    document.getElementById("addHocKy").value = item.hocky || "";
    document.getElementById("addLoaiLop").value = item.loai || "LEC";
    document.getElementById("addMaChu").value = item.maChu || "";
    document.getElementById("addMaSo").value = item.maSo || "";
    document.getElementById("addKhoiLop").value = item.khoi || "";
    document.getElementById("addSoSv").value = item.sv || 60;
    document.getElementById("addSoGio").value = item.gio || 3;
    document.getElementById("addHeSo").value = item.heSo || 1.0;
  },

  confirmAndAppendNewCard() {
    this.captureCurrentZoneInputs();
    const z = (this.activeZone === "v2") ? "v2" : "v1";

    const maChu = document.getElementById("addMaChu").value.trim();
    const maSo = document.getElementById("addMaSo").value.trim();
    const khoi = document.getElementById("addKhoiLop").value.trim();
    const loai = document.getElementById("addLoaiLop").value.trim() || "LEC";
    const hk = document.getElementById("addHocKy").value.trim();
    const sv = document.getElementById("addSoSv").value;
    const gio = document.getElementById("addSoGio").value;
    const heSo = document.getElementById("addHeSo").value;

    if (!maChu || !maSo) return alert("Vui lòng nhập Mã chữ và Mã số học phần!");

    const newRow = (z === "v1")
      ? [maChu, maSo, khoi, loai, hk, sv, heSo, gio]
      : [maChu, maSo, khoi, loai, hk, sv, gio, heSo];

    this.zoneData[z].push(newRow);
    this.closeAddPopup();
    this.switchZone(z);
    this.enableSaveBtn();
  },

  /**
   * Chuyển đổi mảng thẻ Frontend sang mảng 18 cột (A..R) của sheet cá nhân Backend
   * B=1(MaChu), C=2(MaSo), F=5(Khoi), G=6(Loai), H=7(HK), I=8(SV_V1), J=9(DV_V2), K=10(Gio), L=11(HeSo)
   */
  buildSheetRowsForZone(zoneKey) {
    const rows = this.zoneData[zoneKey] || [];
    return rows.map(r => {
      const sheetRow = new Array(18).fill("");
      sheetRow[1] = r[0] || "";
      sheetRow[2] = r[1] || "";
      sheetRow[5] = r[2] || "";
      sheetRow[6] = r[3] || "";
      sheetRow[7] = r[4] || "";

      if (zoneKey === "v1") {
        sheetRow[8] = r[5] || "";
        sheetRow[11] = r[6] || "";
        sheetRow[10] = r[7] || "";
      } else if (zoneKey === "v2") {
        sheetRow[9] = r[5] || "";
        sheetRow[10] = r[6] || "";
        sheetRow[11] = r[7] || "";
      } else {
        sheetRow[10] = r[5] || "";
      }
      return sheetRow;
    });
  },

  async saveAllChanges() {
    if (this.isCurrentLocked) return;
    this.captureCurrentZoneInputs();

    const btn = document.getElementById("btnSaveDetails");
    btn.disabled = true;
    btn.innerText = "⏳ Đang lưu...";

    // Khớp đúng action saveTeacherDetails của Backend (tự động ghi file cá nhân & đồng bộ về TKB tổng)
    const payload = {
      maGV: this.currentMaGV,
      zones: {
        zone_1: this.buildSheetRowsForZone("v1"),
        zone_2: this.buildSheetRowsForZone("v2"),
        zone_3: this.buildSheetRowsForZone("v3"),
        zone_4: this.buildSheetRowsForZone("v4")
      },
      zone8: this.zoneData.v8
    };

    const res = await window.GasApi.call("saveTeacherDetails", payload);
    btn.innerText = "💾 CẬP NHẬT";

    if (res && res.success) {
      alert(`✅ ${res.message}\nTổng giờ quy chuẩn mới: ${Number(res.totalQuyChuan || 0).toFixed(2)}`);
      this.disableSaveBtn();
      if (window.TeachersModule) {
        window.TeachersModule.reloadTeachersList();
      }
    } else {
      this.enableSaveBtn();
      alert("❌ " + (res ? res.message : "Lưu dữ liệu thất bại!"));
    }
  }
};