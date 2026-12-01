// ============================================================================
// MODULE MODAL CHI TIẾT BẢNG KÊ 8 VÙNG (ĐÃ FIX LỖI KẸT NÚT LƯU KHI THÊM/XÓA)
// ============================================================================
window.DetailsModule = {
  currentMaGV: "",
  currentHoTen: "",
  activeZone: "v1",
  zoneData: { v1: [], v2: [], v3: [], v4: [], v5: [], v6: [], v7: [], v8: { N262: "", N263: "", N264: "" } },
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

    const res = await window.GasApi.call("getTeacherDetailsData", { maGV });

    if (!res || !res.success) {
      document.getElementById("detailsModal").style.display = "none";
      if (res && res.isLocked) {
        this.showLockNoticePopup();
      } else {
        alert("❌ " + (res ? res.message : "Không thể tải bảng kê chi tiết!"));
      }
      return;
    }

    document.getElementById("modalTeacherSub").innerText = "Chỉnh sửa trực tiếp và bấm CẬP NHẬT để lưu đồng bộ 2 chiều.";
    this.zoneData = res.data;
    this.switchZone("v1");
  },

  closeModal() {
    document.getElementById("detailsModal").style.display = "none";
  },

  enableSaveBtn() {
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
    // Lưu trạng thái nhập liệu hiện tại trước khi chuyển tab vùng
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

    if (z === "v1" || z === "v2") {
      const rows = this.zoneData[z] || [];
      const addBtnHtml = `
        <div style="margin-bottom:12px; display:flex; justify-content:space-between; align-items:center;">
          <strong>Danh sách lớp (${rows.length} dòng)</strong>
          <button type="button" class="btn-info" onclick="window.DetailsModule.openAddPopup()">➕ Thêm lớp từ TKB</button>
        </div>
      `;

      const cardsHtml = rows.map((r, idx) => `
        <div class="zone-card" data-row-idx="${idx}">
          <div class="zone-card-grid">
            <div><label>Mã chữ</label><input type="text" data-field="0" value="${r[0] || ''}"></div>
            <div><label>Mã số</label><input type="text" data-field="1" value="${r[1] || ''}"></div>
            <div><label>Khối lớp</label><input type="text" data-field="2" value="${r[2] || ''}"></div>
            <div><label>Loại lớp</label><input type="text" data-field="3" value="${r[3] || ''}"></div>
            <div><label>Học kỳ</label><input type="text" data-field="4" value="${r[4] || ''}"></div>
            <div><label>${z === 'v1' ? 'Số SV' : 'Số SV / ĐA'}</label><input type="number" data-field="5" value="${r[5] || ''}"></div>
            <div><label>${z === 'v1' ? 'Hệ số' : 'Số giờ'}</label><input type="number" step="0.1" data-field="6" value="${r[6] || ''}"></div>
            <div><label>${z === 'v1' ? 'Số giờ' : 'Hệ số'}</label><input type="number" step="0.1" data-field="7" value="${r[7] || ''}"></div>
            <div>
              <button type="button" class="btn-logout" style="width:100%;" onclick="window.DetailsModule.removeZoneCard('${z}', ${idx})">🗑️ Xóa</button>
            </div>
          </div>
        </div>
      `).join("");

      body.innerHTML = addBtnHtml + (cardsHtml || '<div style="color:#888; padding:20px; text-align:center;">Chưa có lớp nào trong vùng này.</div>');
    } else if (z === "v3" || z === "v4") {
      const rows = this.zoneData[z] || [];
      body.innerHTML = rows.map((r, idx) => `
        <div class="zone-card" data-row-idx="${idx}">
          <div class="zone-card-grid">
            <div><label>Mã chữ</label><input type="text" data-field="0" value="${r[0] || ''}"></div>
            <div><label>Mã số</label><input type="text" data-field="1" value="${r[1] || ''}"></div>
            <div><label>Khối lớp</label><input type="text" data-field="2" value="${r[2] || ''}"></div>
            <div><label>Loại lớp</label><input type="text" data-field="3" value="${r[3] || ''}"></div>
            <div><label>Học kỳ</label><input type="text" data-field="4" value="${r[4] || ''}"></div>
            <div><label>Số lượng / Giờ</label><input type="number" step="0.5" data-field="5" value="${r[5] || ''}"></div>
            <div>
              <button type="button" class="btn-logout" style="width:100%;" onclick="window.DetailsModule.removeZoneCard('${z}', ${idx})">🗑️ Xóa</button>
            </div>
          </div>
        </div>
      `).join("") || '<div style="color:#888; padding:20px; text-align:center;">Không có dữ liệu trong vùng này.</div>';
    } else if (z === "v58") {
      const v5 = (this.zoneData.v5 && this.zoneData.v5[0]) || ["", "", ""];
      const v6 = (this.zoneData.v6 && this.zoneData.v6[0]) || ["", ""];
      const v7 = (this.zoneData.v7 && this.zoneData.v7[0]) || ["", ""];
      const v8 = this.zoneData.v8 || { N262: "", N263: "", N264: "" };

      body.innerHTML = `
        <div class="zone-card">
          <h4>Vùng 5: Coi thi (HK1 / HK2 / Hè)</h4>
          <div class="zone-card-grid" style="margin-top:8px;">
            <div><label>Học kỳ 1</label><input type="number" id="inp_v5_0" value="${v5[0] || ''}"></div>
            <div><label>Học kỳ 2</label><input type="number" id="inp_v5_1" value="${v5[1] || ''}"></div>
            <div><label>Học kỳ Hè</label><input type="number" id="inp_v5_2" value="${v5[2] || ''}"></div>
          </div>
        </div>
        <div class="zone-card">
          <h4>Vùng 6: Sinh hoạt công dân / Chào cờ</h4>
          <div class="zone-card-grid" style="margin-top:8px;">
            <div><label>Học kỳ 1</label><input type="number" id="inp_v6_0" value="${v6[0] || ''}"></div>
            <div><label>Học kỳ 2</label><input type="number" id="inp_v6_1" value="${v6[1] || ''}"></div>
          </div>
        </div>
        <div class="zone-card">
          <h4>Vùng 7: Cố vấn học tập</h4>
          <div class="zone-card-grid" style="margin-top:8px;">
            <div><label>Học kỳ 1</label><input type="number" id="inp_v7_0" value="${v7[0] || ''}"></div>
            <div><label>Học kỳ 2</label><input type="number" id="inp_v7_1" value="${v7[1] || ''}"></div>
          </div>
        </div>
        <div class="zone-card">
          <h4>Vùng 8: Nghiên cứu khoa học (NCKH)</h4>
          <div class="zone-card-grid" style="margin-top:8px;">
            <div><label>Chỉ tiêu NCKH 1 (N262)</label><input type="number" step="0.5" id="inp_v8_262" value="${v8.N262 || ''}"></div>
            <div><label>Chỉ tiêu NCKH 2 (N263)</label><input type="number" step="0.5" id="inp_v8_263" value="${v8.N263 || ''}"></div>
            <div><label>Chỉ tiêu NCKH 3 (N264)</label><input type="number" step="0.5" id="inp_v8_264" value="${v8.N264 || ''}"></div>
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
      const el50 = document.getElementById("inp_v5_0");
      if (el50) {
        this.zoneData.v5 = [[el50.value, document.getElementById("inp_v5_1").value, document.getElementById("inp_v5_2").value]];
        this.zoneData.v6 = [[document.getElementById("inp_v6_0").value, document.getElementById("inp_v6_1").value]];
        this.zoneData.v7 = [[document.getElementById("inp_v7_0").value, document.getElementById("inp_v7_1").value]];
        this.zoneData.v8 = {
          N262: document.getElementById("inp_v8_262").value,
          N263: document.getElementById("inp_v8_263").value,
          N264: document.getElementById("inp_v8_264").value
        };
      }
    }
  },

  removeZoneCard(zoneKey, idx) {
    this.captureCurrentZoneInputs();
    this.zoneData[zoneKey].splice(idx, 1);
    this.renderActiveZone();
    // ⚡ FIX LỖI KẸT NÚT LƯU: Bật sáng nút Cập nhật ngay khi xóa thẻ
    this.enableSaveBtn();
  },

  async openAddPopup() {
    document.getElementById("addCoursePopup").style.display = "flex";
    if (!this.tkbCatalogCache) {
      const sel = document.getElementById("catalogSelect");
      sel.innerHTML = "<option>⏳ Đang tải danh mục lớp từ TKB...</option>";
      const res = await window.GasApi.call("getCompressedTkbCatalog", {});
      this.tkbCatalogCache = (res && res.success) ? res.data : [];
    }
    this.filterCatalog();
  },

  closeAddPopup() {
    document.getElementById("addCoursePopup").style.display = "none";
  },

  filterCatalog() {
    const q = (document.getElementById("catalogSearchInput").value || "").toLowerCase().trim();
    const list = (this.tkbCatalogCache || []).filter(item =>
      `${item.maChu} ${item.maSo} ${item.khoi}`.toLowerCase().includes(q)
    ).slice(0, 100);

    const sel = document.getElementById("catalogSelect");
    sel.innerHTML = list.map((item, i) =>
      `<option value="${i}" data-json='${JSON.stringify(item)}'>[${item.hocky}] ${item.maChu} ${item.maSo} - Khối: ${item.khoi} (${item.loai})</option>`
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
    // ⚡ FIX LỖI KẸT NÚT LƯU: Bật sáng nút Cập nhật ngay khi thêm thẻ mới
    this.enableSaveBtn();
  },

  async saveAllChanges() {
    this.captureCurrentZoneInputs();
    const btn = document.getElementById("btnSaveDetails");
    btn.disabled = true;
    btn.innerText = "⏳ Đang lưu...";

    // Chuyển đổi dữ liệu mảng sang cấu trúc { colIndex, value } khớp với Backend
    const mapZone1 = (this.zoneData.v1 || []).map(r => [
      { colIndex: 2, value: r[0] }, { colIndex: 3, value: r[1] },
      { colIndex: 6, value: r[2] }, { colIndex: 7, value: r[3] },
      { colIndex: 8, value: r[4] }, { colIndex: 9, value: r[5] },
      { colIndex: 12, value: r[6] }, { colIndex: 11, value: r[7] }
    ]);

    const mapZone2 = (this.zoneData.v2 || []).map(r => [
      { colIndex: 2, value: r[0] }, { colIndex: 3, value: r[1] },
      { colIndex: 6, value: r[2] }, { colIndex: 7, value: r[3] },
      { colIndex: 8, value: r[4] }, { colIndex: 10, value: r[5] },
      { colIndex: 11, value: r[6] }, { colIndex: 12, value: r[7] }
    ]);

    const mapZone34 = (arr) => (arr || []).map(r => [
      { colIndex: 2, value: r[0] }, { colIndex: 3, value: r[1] },
      { colIndex: 6, value: r[2] }, { colIndex: 7, value: r[3] },
      { colIndex: 8, value: r[4] }, { colIndex: 11, value: r[5] }
    ]);

    const payload = {
      maGV: this.currentMaGV,
      v1: mapZone1,
      v2: mapZone2,
      v3: mapZone34(this.zoneData.v3),
      v4: mapZone34(this.zoneData.v4),
      v5: this.zoneData.v5,
      v6: this.zoneData.v6,
      v7: this.zoneData.v7,
      v8: this.zoneData.v8
    };

    // Chạy song song 2 luồng cập nhật: File riêng GV & TKB Tổng
    const [resFile, resTkb] = await Promise.all([
      window.GasApi.call("saveFrontendToFileRiengGV", payload),
      window.GasApi.call("syncFrontendToTkbTong", payload)
    ]);

    btn.innerText = "💾 CẬP NHẬT";

    if (resFile && resFile.success && resTkb && resTkb.success) {
      alert("✅ Đã cập nhật thành công bảng kê cá nhân và đồng bộ lên TKB Tổng!");
      this.disableSaveBtn();
      if (resFile.updatedData) {
        window.TeachersModule.allTeachers = resFile.updatedData;
        window.TeachersModule.filterTeachers();
      }
    } else {
      this.enableSaveBtn();
      alert("⚠️ Cảnh báo lưu dữ liệu:\n- File riêng: " + (resFile?.message || "OK") + "\n- TKB Tổng: " + (resTkb?.message || "OK"));
    }
  },

  showLockNoticePopup() {
    const old = document.getElementById("lockNoticePopup");
    if (old) old.remove();

    document.body.insertAdjacentHTML("beforeend", `
      <div id="lockNoticePopup" onclick="this.remove()" style="position:fixed; inset:0; background:rgba(0,0,0,0.55); display:flex; align-items:center; justify-content:center; z-index:99999;">
        <div onclick="event.stopPropagation()" style="background:#fff; padding:28px 24px; border-radius:12px; max-width:400px; width:90%; text-align:center;">
          <div style="font-size:44px; margin-bottom:10px;">🔒</div>
          <h3 style="color:#d93025; margin-bottom:12px;">Bảng kê đang bị KHÓA</h3>
          <p style="font-size:14px; color:#3c4043; line-height:1.6; margin-bottom:20px;">
            Bảng kê chi tiết của bạn hiện đang ở trạng thái <strong>KHÓA (LOCK)</strong>.<br>
            Vui lòng liên hệ <strong>Trưởng Bộ môn</strong> hoặc <strong>Admin</strong> để mở khóa.
          </p>
          <button type="button" class="btn-primary" style="background:#d93025;" onclick="document.getElementById('lockNoticePopup').remove()">Đã hiểu</button>
        </div>
      </div>
    `);
  }
};