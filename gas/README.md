# Tự động đồng bộ & Deploy Google Apps Script (`Education Plan`) qua `clasp` + GitHub Actions

Thư mục `gas/` chứa mã nguồn backend Google Apps Script (Script ID: `1exysBwEtmKUDPxjO7J67FRvWnD-nd4MwQXPyHi0muT_oz-2MCjA9frQ8`) được đồng bộ tự động bằng workflow [`.github/workflows/deploy-gas.yml`](../.github/workflows/deploy-gas.yml).

## Thiết lập 1 lần duy nhất (~2 phút)

### Bước 1: Bật Google Apps Script API
1. Truy cập https://script.google.com/home/usersettings (bằng tài khoản `thanhhuynh8989@gmail.com`).
2. Bật **Google Apps Script API** sang trạng thái **On**.

### Bước 2: Lấy mã ủy quyền `clasp` trên máy cá nhân (1 lần duy nhất)
Mở Terminal / PowerShell trên máy cá nhân và chạy:
```bash
npx @google/clasp@2.4.2 login
```
Trình duyệt sẽ mở cửa sổ đăng nhập Google (`thanhhuynh8989@gmail.com`) và tạo file `~/.clasprc.json` (trên Windows là `C:\Users\<TenUser>\.clasprc.json`).

### Bước 3: Lưu Secret vào GitHub Repository
1. Vào GitHub Repo **`Education_Plans` → Settings → Secrets and variables → Actions → New repository secret**.
2. Tạo secret bắt buộc:
   - **Name**: `CLASPRC_JSON`
   - **Secret**: Dán toàn bộ nội dung file `~/.clasprc.json` vừa tạo ở Bước 2.
3. *(Tùy chọn)* Tạo thêm secret `GAS_DEPLOYMENT_ID` nếu sau này anh đổi sang Web App Deployment ID khác. Hiện workflow đã cấu hình sẵn Deployment ID đang chạy trong `js/config.js`:
   `AKfycbz0_wG6J_R3FZk_rv75251mgV_lsaErVWhnSFd-tIghVETqM1d-LogzItMan5iKriaQ` (để khi deploy mới **không bao giờ đổi URL Web App**!).

---

## Quy trình sử dụng hằng ngày

### Lần đầu tiên — Kéo code GAS hiện có vào repo (bảo đảm không ghi đè mất code cũ)
1. Vào tab **Actions** trên GitHub → chọn workflow **Deploy Google Apps Script (Education Plan)**.
2. Bấm **Run workflow** → chọn **`mode: pull_and_pr`** → **Run workflow**.
3. GitHub Actions sẽ tự kéo toàn bộ file hiện có trên GAS (`appsscript.json`, `Code.gs`, ...) về thư mục `gas/` (giữ nguyên `gas/SyncPatch.gs`) và mở sẵn 1 **Pull Request**.
4. Nối 6 nhánh `action` sau vào hàm `doPost(e)` trong PR đó rồi **Merge vào `main`**:
   - `saveTeacherDetails` → `handleSaveTeacherDetails_(payload, sessionUser)`
   - `updateClassAssignment` → `handleUpdateClassAssignment_(payload, sessionUser)`
   - `importTkbData` → `handleImportTkbData_(payload, sessionUser)`
   - `startBatchSync` → `handleBatchSyncSmartMerge_(payload, sessionUser)`
   - `getSpecialCourseRules` → `handleGetSpecialCourseRules_(payload, sessionUser)`
   - `saveSpecialCourseRules` → `handleSaveSpecialCourseRules_(payload, sessionUser)`

### Từ các lần sau trở đi — Tự động 100%
- Mọi commit/PR sửa bất kỳ file nào trong `gas/` khi merge vào `main` sẽ tự động:
  1. Kiểm tra an toàn (`appsscript.json` + hàm `doPost()` tồn tại + `node --check` cú pháp toàn bộ `.gs`).
  2. Chạy `clasp push --force` lên dự án `Education Plan`.
  3. Chạy `clasp deploy --deploymentId ...` để phát hành phiên bản mới giữ nguyên URL Web App!
