# Hệ Thống Quản Lý Khối Lượng Giảng Dạy — DTU (`Education_Plans`)

Ứng dụng web SPA hỗ trợ kê khai, rà soát, đồng bộ và thống kê **Kế hoạch Khối lượng Đào tạo Đại học Duy Tân** theo **Quyết định 2067A/QĐ-ĐHDT ngày 08/08/2014** (Mẫu **KL 01a**, **KL 02**, **KL 03**, **KL 04**), kết nối backend Google Apps Script (GAS) với file `MASTER` và tích hợp đăng nhập SSO với **SET@DTU**.

## Cấu trúc mã nguồn

```text
Education_Plans/
├── index.html            # Giao diện SPA (native <dialog>, KPI strip, ARIA tabs)
├── css/
│   └── style.css         # Hệ thống giao diện responsive, @container table, toast
└── js/
    ├── config.js         # Cấu hình URL GAS API, SET@DTU, timeout, allowed origins
    ├── utils.js          # Chống XSS, tìm kiếm tiếng Việt không dấu, công thức hs!$A$1:$I$2, học kỳ, Toast
    ├── api.js            # Lớp gọi GAS API (AbortController timeout, parse JSON an toàn)
    ├── auth-sso.js       # Đăng nhập thủ công + SSO URL/postMessage + chuẩn hóa phân quyền
    ├── teachers-ui.js    # Bảng kê Giảng viên, KPI tổng quan, lọc Khoa → Bộ môn, khóa/đồng bộ
    ├── details-modal.js  # Modal chi tiết 6 vùng theo Mẫu KL 01a & tổng hợp HK I / HK II / HK Hè / NCKH
    ├── courses-dmhp.js   # Phân công Lớp HP (phân trang, autocomplete GV) & Danh mục Học phần (DMHP)
    ├── reports-upload.js # Upload TKB Excel (kéo-thả, chọn sheet), Preview Google Sheet & xuất Excel nhanh
    └── main.js           # Điều phối khởi chạy SPA, kiểm tra quyền chuyển tab & điều hướng bàn phím
```

## Cơ chế phân quyền (3 cấp)

Phân quyền được xác thực bởi backend GAS dựa trên bảng `DS_GV` (`CONFIG!Q1:R15`: cột `A` Mã GV, `M` Mật khẩu, `P` Chức vụ, `D` Khoa, `K` Bộ môn) và trả về qua `token` + `user` (`role`, `isManager`). Mọi API gửi kèm `token` để backend lọc đúng phạm vi dữ liệu; frontend đồng bộ ẩn/hiện giao diện và chặn chuyển tab trái phép:

| Cấp quyền | Điều kiện nhận diện | Phạm vi & chức năng |
|---|---|---|
| **Giảng viên** | `!isManager && !isAdmin` | Chỉ thấy Tab 1 (bảng kê của chính mình); chỉnh sửa và lưu 6 vùng khi chưa bị khóa (`!isLocked`); xem trước Google Sheet, xuất Excel KL 01a và mở link file cá nhân. |
| **Quản lý** (Trưởng/Phó Khoa, Trưởng/Phó BM…) | `user.isManager === true` | Mở thêm `.manager-only`: xem/lọc GV thuộc đơn vị quản lý, Khóa/Mở khóa từng GV (không được mở khi Admin bật Master Lock), Đồng bộ TKB → File cá nhân, Thống kê Giờ quy chuẩn, Xuất Excel nhanh, Tab 2 (`Phân công Lớp HP`), Tab 3 (`DMHP & Hệ số`). |
| **Admin / Phòng Đào tạo** | `role` chứa `ADMIN`, `PDT`, `PHÒNG ĐÀO TẠO`, `SUPERADMIN` | Toàn quyền của Quản lý + `.admin-only`: nút **Master Lock** (`CONFIG!B24 = TRUE/FALSE`), mở khóa bất kỳ GV nào, và Tab 4 (`Đồng bộ TKB Tổng`). |

## Các quy chuẩn tính giờ theo Mẫu KL 01a & sheet `MASTER`

| Vùng | Loại lớp (`CONFIG!B6:B7`) | Công thức quy chuẩn (`GVCH`) |
|---|---|---|
| **Vùng 1** | `LEC, DIS, WOR, DEM, LAB, STD, CON, FLD` | `Giờ giảng dạy (L) × Hệ số lớp (J, công thức khóa) × Hệ số môn (K)` |
| **Vùng 2** | `CLC, INT, PRJ` (ĐVT: `SV`, `Giờ`, `Ngày`, `Buổi`, `Bài`) | `Số lượng (K) × Hệ số trung bình (L)` |
| **Vùng 3** | Chấm bài cuối kỳ (ĐVT: `Bài`, hệ số công thức `0.04`) | `Số bài (K) × Hệ số (L)` |
| **Vùng 4** | Ra đề thi (ĐVT: `Đề`, hệ số công thức `0.8`) | `Số đề (K) × Hệ số (L)` |
| **Vùng 5** | Mục 5 (Coi thi: HKI, HKII, Hè), Mục 6 (Sinh hoạt khoa/BM: HKI, HKII), Mục 7 (CVHT: HKI, HKII) | `M + N (+ O)` (dòng `252`, `255`, `258`) |
| **Vùng 6** | Mục 8 (Hoạt động NCKH — Cột `N`: dòng `262–265`) | `SUM(N262:N265)` |

### Bảng tra Hệ số lớp tự động (`GVCH!J14 = HLOOKUP($I14, hs!$A$1:$I$2, 2, 1)`)

Trường **Hệ số lớp** ở Vùng 1 là trường công thức **chỉ đọc (không cho sửa thủ công)**, tự động cập nhật theo Số sinh viên:

| Số SV (`I`) | 1–60 | 61–75 | 76–90 | 91–105 | 106–120 | 121–140 | 141–160 | 161–180 | ≥181 |
|---|---|---|---|---|---|---|---|---|---|
| **Hệ số lớp (`J`)** | `1.00` | `1.05` | `1.10` | `1.15` | `1.20` | `1.25` | `1.30` | `1.35` | `1.40` |

## Chạy cục bộ để kiểm thử

```bash
python3 -m http.server 3000
```

Truy cập `http://localhost:3000`.
