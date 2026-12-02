# Đẩy số realtime từ collector GoLogin vào tool

Tab **Realtime hôm nay** đọc 2 nguồn:

1. **Đơn hàng Postgres BOHcom** (`AmazonOrderItem`): tool tự đọc, tối đa mỗi 60 giây.
2. **Collector GoLogin** (máy chạy `tracker.mjs`): tự đẩy snapshot lên tool. Snapshot mới hơn 15 phút thì được ưu tiên hơn Postgres. Khi đang có số GoLogin, trang tự làm mới mỗi 5 giây.

## Endpoint

```
POST https://<tool>/api/realtime/day
Header: X-Realtime-Key: <giá trị biến REALTIME_PUSH_KEY trên Railway>
Header: Content-Type: application/json
Body:   khuôn data-contract.json (gói Profit Dashboard)
```

Ví dụ body:

```json
{
  "meta": { "dayKey": "2026-12-02", "generatedAt": "2026-12-02T09:30:05Z" },
  "items": [
    { "asin": "B0HN3V297R", "account": "630PM",
      "today": { "units": 7, "revenue": 84.5, "adSpend": 12.3, "budgetSet": 20 } }
  ]
}
```

Các trường tool dùng:

| Trường | Ý nghĩa |
|---|---|
| `meta.dayKey` | Ngày Amazon theo giờ Mỹ (PT) |
| `items[].asin` | ASIN |
| `items[].account` | Tên account, khớp tên acc trong tool, ví dụ `630PM` |
| `today.units`, `today.revenue` | Units và revenue trong ngày |
| `today.adSpend` | Spend theo báo cáo campaign theo ngày |
| `today.budgetSet` | Budget đang đặt; dùng để tính TACoS = budget ÷ revenue |

Các trường khác trong khuôn được nhận nhưng chưa dùng. Gross tạm tính do tool tự tính theo cùng cách với Lãi ước tính.

- Mỗi lần đẩy sẽ **thay toàn bộ** snapshot của ngày đó, nên phải gửi đủ mọi ASIN.
- ASIN không có trong danh sách mẫu của tool thì bị bỏ qua.
- Thiếu hoặc sai khoá thì trả về `401`.
- Chưa đặt biến `REALTIME_PUSH_KEY` thì endpoint luôn từ chối.
