# Hướng dẫn cộng tác

Bạn được giao 2 phần: **tab So sánh tổng quan** và **nạp dữ liệu**. Nạp dữ liệu gồm tải file Sellerboard / List COGS và giao diện tab Dữ liệu. Mọi thay đổi đi qua pull request. Chủ repo xem rồi merge.

## Bạn được sửa những file nào

Danh sách chuẩn nằm ở [`.github/pham-vi-cong-tac.txt`](.github/pham-vi-cong-tac.txt):

| Phần | File |
|---|---|
| Tab So sánh tổng quan | [`web/so_sanh.js`](web/so_sanh.js) (tính số + vẽ), [`web/tab_so_sanh.html`](web/tab_so_sanh.html) (khung HTML + CSS riêng) |
| Giao diện tab Dữ liệu | [`web/du_lieu.js`](web/du_lieu.js), [`web/tab_du_lieu.html`](web/tab_du_lieu.html) |
| Đọc / nạp file Sellerboard (Dashboard, Ads, Stock) | [`nap_file.py`](nap_file.py) |
| Đọc List COGS | [`cogs.py`](cogs.py) |
| Ghi chú, file thử của bạn | thư mục `cong-tac/` |

Trên mỗi pull request có một kiểm tra tự động tên **"Phạm vi cộng tác"**. Kiểm tra này báo đỏ khi PR sửa file nằm ngoài danh sách trên. Nếu bạn cần sửa file khác (ví dụ thêm API ở `server.py` hay đổi cách tính trong `kho.py`), hãy ghi rõ trong PR hoặc nhắn chủ repo để chủ repo sửa.

`web/so_sanh.js` còn chứa ô chọn Dự án, mục Dự án ở tab Dữ liệu và tab Realtime. Khi sửa file này, đừng làm hỏng các phần đó.

## Chạy tool ở máy

Cần Python 3.11 trở lên. Phần tải file không cần cài thêm thư viện: file `.xlsx` được đọc bằng `bang.py` có sẵn. Hai gói trong `requirements.txt` chỉ dùng khi nối Postgres, nên chạy ở máy có thể bỏ qua.

```bash
DATA_DIR=./data HOST=127.0.0.1 PORT=8796 python3 -u server.py
```

Sau đó mở http://127.0.0.1:8796.

- Kho mới sẽ trống. Vào tab **Dữ liệu** và tải vài file Sellerboard để có số.
- Không đặt `BRO_AUTH_*` thì tool chạy không cần đăng nhập. Không đặt `SALES_DB_URL` thì tool không nối Postgres; phần tải file vẫn chạy bình thường.
- **Không commit** thư mục `data/`, file `.env` hay mật khẩu nào. `.gitignore` đã chặn sẵn `data/` và `.env`.

Sửa file `.js` / `.html` thì chỉ cần tải lại trang. Sửa file `.py` thì phải tắt server và chạy lại.

## Quy trình đẩy code

1. Tạo nhánh riêng, đừng làm trên `main`:
   ```bash
   git checkout main && git pull
   ```
   ```bash
   git checkout -b cong-tac/so-sanh-them-cot
   ```
2. Sửa code, chạy thử ở máy, rồi commit và push nhánh:
   ```bash
   git push -u origin cong-tac/so-sanh-them-cot
   ```
3. Mở pull request vào `main`, ghi rõ sửa gì và đã thử thế nào.
4. Đợi kiểm tra **Phạm vi cộng tác** báo xanh. Chủ repo xem rồi merge. Bản chạy thật chỉ cập nhật sau khi merge.

**Không push thẳng lên `main`.** Nếu push thẳng mà sửa file ngoài phạm vi, kiểm tra sẽ báo đỏ và tự mở issue báo chủ repo.

## Cách tool lắp các phần

- Server chèn `web/tab_so_sanh.html` và `web/tab_du_lieu.html` vào `index.html` khi trả trang. Chỗ chèn được đánh dấu bằng `<!--TAB:tab_so_sanh-->` và `<!--TAB:tab_du_lieu-->`.
- Giao diện dùng lớp `dash` trong `web/shim.js`:
  - `dash.calc(id, {inputs, fn})`: tính số, nhớ kết quả cho tới khi dữ liệu hoặc bộ lọc đổi.
  - `dash.draw(ten, fn)`: vẽ lại mọi phần tử có `data-draw="ten"` đang hiện trên trang.
  - `dash.data(id)`: lấy dữ liệu nguồn hoặc kết quả của calc.
  - `dash.params()` / `dash.setParams()`: đọc / đặt bộ lọc.
- Dữ liệu nguồn nạp từ `/api/du-lieu` (xem `API.napLai` trong `web/main.js`). Các nguồn hay dùng:
  - `asin_ngay`: số theo acc × ngày × ASIN, gồm `sales`, `units`, `ads`, `loi_nhuan` (lãi Sellerboard), `lai_uoc`.
  - `mau_quan_ly`: danh sách mẫu.
  - `ton_kho`.
  - `ngay_file_lai`: các cặp acc × ngày đã có file Sellerboard.
  - `danh_gia_tay`: các ô nhập tay, kể cả `plan_gross` / `plan_spend`.
  - `cai_dat`.
- Hàm dùng chung có sẵn ở `web/main.js` và `web/app.js`: `API.post(url, body)`, `API.napLai()`, `thongBao(chữ, laLoi)`, `thuocDuAn(acc)`, `NB.fUSD`, `NB.fN`, `NB.fP`.
- `nap_file.py` được gọi qua `kho.nhap_file(...)`. Server gọi hàm này khi tải file lên (`POST /api/tai-len`). Các hàm trong file vẫn gọi được bằng `kho.<tên>` như cũ.

## Cách tính đang dùng ở tab So sánh

- **Gross** = Lãi Sellerboard của ngày có file; ngày chưa có file thì dùng Lãi ước tính.
- **Gross / item** = Σ Gross ÷ Σ units.
- **So với TB 3 ngày**: lấy trung bình mỗi ngày của khoảng đang xem, so với trung bình 3 ngày ngay trước khoảng đó.
- **Cảnh báo hàng** = units của ngày cuối ÷ (Available + Reserved) > ngưỡng (mặc định 10%, sửa được ngay trên tab).
- **Đạt plan** = Σ Gross ÷ Σ (plan Gross/ngày × số ngày), chỉ tính các mẫu đã nhập plan. Spend tính tương tự.
