-- User Postgres CHỈ ĐỌC cho PPC-BSV-2026. Chạy MỘT LẦN bằng user postgres (Railway → Postgres → Data → Query).
-- KHÔNG phải migration: không tạo/sửa bảng nào của BOHcom, chỉ tạo user và cấp quyền SELECT trên đúng các cột tool dùng.
-- Đổi mật khẩu trước khi chạy. Nếu DB không tên 'railway' thì sửa dòng GRANT CONNECT (xem tên ở cuối SALES_DB_URL).

CREATE ROLE ppc_reader LOGIN PASSWORD 'DOI_MAT_KHAU_NAY';
ALTER ROLE ppc_reader SET default_transaction_read_only = on;
GRANT CONNECT ON DATABASE railway TO ppc_reader;
GRANT USAGE ON SCHEMA public TO ppc_reader;

-- AmazonAccount: KHÔNG cấp clientSecret, refreshToken (khoá SP-API).
GRANT SELECT (id, label, marketplace, "countryCode", "isActive") ON "AmazonAccount" TO ppc_reader;

GRANT SELECT ("amazonAccountId", "skuId", "sellerSku", asin, onhand, fulfillable, reserved, inbound, researching, "snapshotAt")
  ON "FbaInventorySnapshot" TO ppc_reader;
GRANT SELECT ("amazonAccountId", "skuId", date, onhand, reserved, inbound, researching)
  ON "FbaInventoryHistory" TO ppc_reader;

-- Sale + ads theo ngày (đồng bộ 16:30).
GRANT SELECT (id, asin) ON "Sku" TO ppc_reader;
GRANT SELECT ("amazonAccountId", "skuId", date, "totalSales", units, "ordersCount") ON "SkuDailySales" TO ppc_reader;
GRANT SELECT ("amazonAccountId", date, asin, "adProduct", impressions, clicks, cost, sales7d, orders7d, units7d)
  ON "SpAdvertisedProductDailyMetric" TO ppc_reader;

-- Sau đó đặt trên service PPC-BSV-2026:
--   SALES_DB_URL = postgresql://ppc_reader:<mật khẩu>@postgres.railway.internal:5432/railway
