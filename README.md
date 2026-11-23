# PPC BSV 2026

Tool theo dõi mùa Noel 2026 cho các mẫu ornament: **Đánh giá** từng mẫu theo ngày, **Dự báo** sale đến cuối mùa, và **Dữ liệu** (tải file hằng ngày, danh sách mẫu, mục tiêu rev).

Chỉ dùng thư viện chuẩn Python 3.10+, không cần `pip install`. Giao diện dùng d3 từ cdnjs.

## Ba tab

**Đánh giá** — các mẫu trong danh sách quản lý, theo khoảng ngày chọn (mặc định 7 ngày tới ngày có số mới nhất):
- Tổng sale, sale hằng ngày, đơn/ngày, ads spend, sale ads / tổng sale, TACoS, lãi (NetProfit)
- CTR = click ÷ hiển thị, CR ads = đơn ÷ click (từ file Ads); CR = đơn ÷ session (Sellerboard)
- Rank tốt nhất ở ngày check mới nhất (kèm keyword và SV), rank tốt nhất từ trước tới nay, nhóm rank (Top 1–15 / 16–30 / 31–48 / Trang 2 / Trang 3 / Ngoài top 150) — đọc trực tiếp tab Ranking của sheet PPC, cache 10 phút
- 4 nhóm Ngôi sao / Bò sữa / Câu hỏi / Con chó (ngưỡng chỉnh ở tab Dự báo)
- Bảng từng mẫu: ảnh (từ =IMAGE cột H Sheet1), ASIN mở trang Amazon, hàng lọc dưới tiêu đề (">10", "10-20", chữ, "!" loại, "-" ô trống), tích chọn để xoá khỏi danh sách, cột "Đơn mỗi ngày" và "Ads mỗi ngày" sổ ra/đóng lại, cột Đánh giá + Ghi chú điền tay, nút ⟳ đồng bộ rank
- Đi thêm hàng: bảng kiểu sheet Lần 1..N (thêm lần được), mỗi lần có ngày chọn đi hàng; chọn vùng, copy/dán TSV với Google Sheets/Excel, gõ số, Delete
- Mục tiêu rev cá nhân: đã đạt, dự kiến cuối mùa, cần mỗi ngày

**Dự báo** — năm 2026 chỉ tính mẫu trong danh sách quản lý; năm 2025 là tập mẫu ornament để so nhịp mùa và khớp đường:
- Năm trước dời +364 ngày cho trùng thứ; tổng acc = đường năm trước × tỷ lệ năm nay ÷ năm trước (chỉ để tham khảo vì số mẫu mỗi năm khác nhau)
- Từng mẫu: khớp đường đơn + spend với mọi mẫu ornament năm trước *khác* (không dùng chính ASIN đó), dự báo = trung vị các mẫu khớp
- Mẫu quản lý: tổng cộng từ từng mẫu

**Dữ liệu** — kéo thả nhiều file một lần. Tool nhận theo tiêu đề cột:

| File | Nhận ra nhờ | Ngày | Acc |
|---|---|---|---|
| Sellerboard "Dashboard by product" (.xlsx/.csv) | cột `SalesOrganic` + `ASIN` | từ tên file `product_DD_MM_YYYY-…`, hoặc cột Date | tên file: `SHINAVIE_…`, `SHINEWIS_…`, `Summary_Dashboard…` = 630PM |
| Ads "Advertised product" | cột `Advertised ASIN` | cột Date; không có thì chọn ở ô Ngày | đoán theo ASIN |
| Ads console, trang Products | cột `Products` = `ASIN-SKU` + `Impressions` + `Spend(USD)` | **theo tên file**: `Products_Nov_2_2026…` = 02/11/2026 (không có thì chọn ô Ngày) | đoán theo ASIN |
| Sellerboard Advertising Performance Report | cột `Ad Spent` + `PPC ACOS` (số tổng cả acc, 1 ngày) | tên file `_DD_MM_YYYY-DD_MM_YYYY` (phải 1 ngày) | tiền tố tên file |
| Sellerboard Stock history report | cột `FBA/FBM Stock` + `ASIN` | tên file `_DD_MM_YYYY_` | tiền tố tên file |


Từ 23/11/2026 mỗi ngày tải 3 file Sellerboard: Dashboard by product (orders, sale, ads spend theo ASIN), Advertising Performance (ads tổng acc), Stock history (Available = FBA/FBM Stock, Reserved, Inbound = Sent to FBA; chỉ lấy dòng Amazon.com vì dòng Amazon.com.mx là cùng kho Mỹ). File Ads console không cần nữa, số cũ vẫn giữ. Nạp lại cùng acc + ngày thì số cũ bị thay, không cộng dồn. Tải nhầm: bấm **Xoá** ở dòng file vừa tải hoặc ở Nhật ký tải lên — xoá mọi số cùng loại, cùng acc, trong các ngày của file đó (số năm trước không xoá được). Sellerboard cộng mọi marketplace theo ASIN.

## Chạy ở máy

```bash
SHEET_PPC_ID=<id sheet PPC> python3 server.py
```

Mở http://127.0.0.1:8796. Ở máy (bind 127.0.0.1) không cần đăng nhập. Dữ liệu nằm ở `./data/kho.db`.

## Deploy Railway

1. New Project → Deploy from GitHub repo → chọn repo này.
2. Gắn **Volume**, mount `/data`, đặt biến `DATA_DIR=/data` (không có Volume thì mỗi lần deploy mất hết số).
3. Biến môi trường:
   - `SHEET_PPC_ID` — ID sheet PPC-10K3D BSV-BOH. Từ 22/11/2026 sheet chỉ còn dùng cho tab Ranking; danh sách mẫu + ảnh nằm trên Volume (lần khởi động đầu, kho trống thì tự chép Sheet1 một lần và chép ảnh Drive về `DATA_DIR/anh/`). Sheet phải để "ai có link đều xem được".
   - (tuỳ chọn) `BRO_AUTH_URL`, `BRO_AUTH_API_KEY` — bật đăng nhập bro-auth. **Mặc định không đặt: tool chạy công khai**, ai có link đều xem, tải file, ghi đi hàng và đổi mục tiêu được.
   - (tuỳ chọn) `SHEET_PPC_GID_MAU` (mặc định 0), `SHEET_PPC_GID_RANK` (mặc định 2076978018).
4. Lần đầu: tab Dữ liệu → "Nhập lại từ Sheet1", rồi kéo thả file Sellerboard 2026. Ô tải chỉ nhận số năm 2026 (biến `NAM_NAY`). Bộ 2025 không tải trên giao diện: nạp một lần bằng `POST /api/tai-len` kèm header `X-Nam: 2025`.

Khi bật bro-auth, quyền: `sale.view` xem; `sale.upload` tải file + nhập danh sách; `sale.edit` đi hàng + mục tiêu. VIEWER chỉ xem.

## Cấu trúc

```
server.py      HTTP + định tuyến
kho.py         SQLite, đọc file Sellerboard / Ads, đọc sheet PPC
bang.py        đọc xlsx/csv không cần thư viện ngoài
auth.py        quyền bro-auth (mặc định chặn)
web/index.html giao diện 3 tab
web/shim.js    lớp dash.* (calc / draw / params) cho code biểu đồ
web/app.js     tab Dự báo
web/danh_gia.js tab Đánh giá
web/main.js    nạp dữ liệu, tab Dữ liệu
```
