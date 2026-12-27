# Hệ Thống Quản Lý Khối Lượng Giảng Dạy — DTU (`Education_Plans`)

Ứng dụng web SPA hỗ trợ kê khai, rà soát, đồng bộ và thống kê **Kế hoạch Khối lượng Đào tạo Đại học Duy Tân** theo **Quyết định 2067A/QĐ-ĐHDT ngày 08/08/2014** (Mẫu **KL 01a**, **KL 02**, **KL 03**, **KL 04**), kết nối backend Google Apps Script (GAS) và tích hợp đăng nhập SSO với **SET@DTU**.

## Cấu trúc mã nguồn

```text
Education_Plans/
├── index.html            # Giao diện SPA (native <dialog>, KPI strip, ARIA tabs)
├── css/
│   └── style.css         # Hệ thống giao diện responsive, @container table, toast
└── js/
    ├── config.js         # Cấu hình URL GAS API, SET@DTU, timeout, allowed origins
    ├── utils.js          # Chống XSS, tìm kiếm tiếng Việt không dấu, số thập phân, học kỳ, Toast
    ├── api.js            # Lớp gọi GAS API (AbortController timeout, parse JSON an toàn)
    ├── auth-sso.js       # Đăng nhập thủ công + SSO URL/postMessage + dọn phiên/cache
    ├── teachers-ui.js    # Bảng kê Giảng viên, KPI tổng quan, lọc Khoa → Bộ môn, khóa/đồng bộ
    ├── details-modal.js  # Modal chi tiết 6 vùng theo Mẫu KL 01a & tổng hợp HK I / HK II / HK Hè / NCKH
    ├── courses-dmhp.js   # Phân công Lớp HP (phân trang, autocomplete GV) & Danh mục Học phần (DMHP)
    ├── reports-upload.js # Upload TKB Excel (kéo-thả, chọn sheet), Preview Google Sheet & xuất Excel nhanh
    └── main.js           # Điều phối khởi chạy SPA & điều hướng bàn phím cho tab
```

## Các quy chuẩn tính giờ theo Mẫu KL 01a

| Vùng | Nội dung | Công thức quy chuẩn |
|---|---|---|
| **Vùng 1** | Giảng dạy lý thuyết, thực hành (`LEC`, `LAB`, `STD`, `DIS`, `WOR`…) | `Giờ giảng dạy × Hệ số lớp × Hệ số môn` |
| **Vùng 2** | Hướng dẫn đồ án, thực tập (`PRJ`, `INT`… — ĐVT: `SV`, `Giờ`, `Ngày`, `Buổi`, `Bài`) | `Số lượng × Hệ số trung bình` |
| **Vùng 3** | Chấm bài cuối kỳ (ĐVT: `Bài`, hệ số mặc định `0.04`) | `Số bài × Hệ số` |
| **Vùng 4** | Ra đề thi (ĐVT: `Đề`, hệ số mặc định `0.8`) | `Số đề × Hệ số` |
| **Vùng 5** | Mục 5 (Coi thi: HKI, HKII, Hè), Mục 6 (Sinh hoạt khoa/BM: HKI, HKII), Mục 7 (Cố vấn học tập: HKI, HKII) | `HK I + HK II (+ HK Hè)` |
| **Vùng 6** | Mục 8 (Hoạt động NCKH — Cột N: dòng 262–265) | Tổng cột `N` |

- **I. Khối lượng giảng dạy ĐH, CĐ** = `Tổng HK I + Tổng HK II + Tổng HK Hè` (từ Vùng 1 → Vùng 5)
- **II. Nghiên cứu khoa học** = Tổng Vùng 6
- **TỔNG QUI CHUẨN** = `I + II`

## Chạy cục bộ để kiểm thử

Vì là ứng dụng tĩnh thuần HTML/CSS/JS, có thể mở qua bất kỳ static server nào:

```bash
python3 -m http.server 3000
```

Sau đó truy cập `http://localhost:3000`.
