# PPC BSV 2026

Tool theo dõi mùa Noel 2026 cho các mẫu ornament: **Đánh giá** từng mẫu theo ngày, **Dự báo** sale đến cuối mùa, và **Dữ liệu** (tải file hằng ngày, danh sách mẫu, mục tiêu rev).

Chỉ dùng thư viện chuẩn Python 3.10+, không cần `pip install`. Giao diện dùng d3 từ cdnjs.

## Ba tab

**Đánh giá** — các mẫu trong danh sách quản lý, theo khoảng ngày chọn (mặc định 7 ngày tới ngày có số mới nhất):
- Tổng sale, sale hằng ngày, đơn/ngày, ads spend, sale ads / tổng sale, TACoS, lãi (NetProfit)
- CTR = click ÷ hiển thị, CR ads = đơn ÷ click (từ file Ads); CR = đơn ÷ session (Sellerboard)
- Rank tốt nhất ở ngày check mới nhất (kèm keyword và SV), rank tốt nhất từ trước tới nay, nhóm rank (Top 1–15 / 16–30 / 31–48 / Trang 2 / Trang 3 / Ngoài top 150) — đọc trực tiếp tab Ranking của sheet PPC, cache 10 phút
- 4 nhóm Ngôi sao / Bò sữa / Câu hỏi / Con chó (ngưỡng chỉnh ở tab Dự báo)
- Đi thêm hàng: ghi số lượng theo ngày cho từng mẫu, lưu trên tool
- Mục tiêu rev cá nhân: đã đạt, dự kiến cuối mùa, cần mỗi ngày

**Dự báo** — chỉ mẫu có Name chứa "Ornament" (cộng các mẫu trong danh sách quản lý):
- Năm trước dời +364 ngày cho trùng thứ; tổng acc = đường năm trước × tỷ lệ năm nay ÷ năm trước (chỉ để tham khảo vì số mẫu mỗi năm khác nhau)
- Từng mẫu: khớp đường đơn + spend với mọi mẫu ornament năm trước *khác* (không dùng chính ASIN đó), dự báo = trung vị các mẫu khớp
- Mẫu quản lý: tổng cộng từ từng mẫu

**Dữ liệu** — kéo thả nhiều file một lần. Tool nhận theo tiêu đề cột:

| File | Nhận ra nhờ | Ngày | Acc |
|---|---|---|---|
| Sellerboard "Dashboard by product" (.xlsx/.csv) | cột `SalesOrganic` + `ASIN` | từ tên file `product_DD_MM_YYYY-…`, hoặc cột Date | tên file: `SHINAVIE_…`, `SHINEWIS_…`, `Summary_Dashboard…` = 630PM |
| Ads "Advertised product" | cột `Advertised ASIN` | cột Date; không có thì chọn ở ô Ngày | đoán theo ASIN |
| Ads console, trang Products | cột `Products` = `ASIN-SKU` + `Impressions` + `Spend(USD)` | **phải chọn ở ô Ngày** (file không ghi ngày) | đoán theo ASIN |

Mục **Số liệu tham chiếu 2025** (cùng tab) là vùng tải riêng cho bộ Sellerboard mùa 2025: chỉ nhận file Sellerboard có mọi ngày thuộc 2025, có nút xoá số 2025 (theo acc hoặc tất cả) để nạp lại bộ đã lọc, và bảng tóm tắt số ngày / số mẫu / đơn / doanh thu.

Nạp lại cùng acc + ngày thì số cũ bị thay, không cộng dồn. Sellerboard cộng mọi marketplace theo ASIN.

## Chạy ở máy

```bash
SHEET_PPC_ID=<id sheet PPC> python3 server.py
```

Mở http://127.0.0.1:8796. Ở máy (bind 127.0.0.1) không cần đăng nhập. Dữ liệu nằm ở `./data/kho.db`.

## Deploy Railway

1. New Project → Deploy from GitHub repo → chọn repo này.
2. Gắn **Volume**, mount `/data`, đặt biến `DATA_DIR=/data` (không có Volume thì mỗi lần deploy mất hết số).
3. Biến môi trường:
   - `SHEET_PPC_ID` — ID sheet PPC-10K3D BSV-BOH (Sheet1 = danh sách mẫu, tab Ranking = rank). Sheet phải để "ai có link đều xem được".
   - (tuỳ chọn) `BRO_AUTH_URL`, `BRO_AUTH_API_KEY` — bật đăng nhập bro-auth. **Mặc định không đặt: tool chạy công khai**, ai có link đều xem, tải file, ghi đi hàng và đổi mục tiêu được.
   - (tuỳ chọn) `SHEET_PPC_GID_MAU` (mặc định 0), `SHEET_PPC_GID_RANK` (mặc định 2076978018).
4. Lần đầu: tab Dữ liệu → "Nhập lại từ Sheet1", rồi kéo thả toàn bộ file Sellerboard 2025 (01/11–31/12) và 2026.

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
