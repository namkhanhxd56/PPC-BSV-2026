"""Tồn kho + danh sách account đọc từ Postgres dùng chung với BOHcom (qua db_pg.py).

- CHỈ ĐỌC (db_pg đặt default_transaction_read_only=on). Không bao giờ đọc clientSecret / refreshToken.
- Chưa cài psycopg hoặc chưa đặt SALES_DB_URL → bat() = False, tool dùng tồn kho từ file Stock history (SQLite).
- Tồn kho làm mới 1 giờ/lần (người dùng chốt 25/11/2026); sau 31/12/2026 (giờ LA) thì dừng, giữ số cuối cùng.
"""
from __future__ import annotations

import threading
import time

try:
    import db_pg
    _CO = bool(db_pg.DSN)
except Exception:  # chưa cài psycopg (chạy ở máy) hoặc lỗi import
    db_pg = None
    _CO = False

_dem = {"luc": 0.0, "thu": 0.0, "ton": None, "acc": None, "loi": ""}
THU_LAI = 60  # Postgres lỗi thì 60 giây sau mới thử lại, không để mỗi lần mở trang chờ timeout
_khoa = threading.Lock()
GIU_DEM = 3600  # 1 giờ
HET_MUA = "2026-12-31"  # ngày dừng lấy dữ liệu


def bat() -> bool:
    return _CO


def hom_nay_la(gioi_han: bool = True) -> str:
    """Hôm nay giờ Los Angeles (không cần tzdata): giờ hè từ Chủ nhật thứ 2 tháng 3 tới Chủ nhật đầu tháng 11, 2:00 sáng.
    gioi_han=True: không vượt quá HET_MUA."""
    import datetime as dt
    utc = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    nam = utc.year
    cn = lambda thang, thu: (lambda d1: d1 + dt.timedelta(days=(6 - d1.weekday()) % 7 + 7 * (thu - 1)))(dt.datetime(nam, thang, 1))
    bat_dau = cn(3, 2) + dt.timedelta(hours=10)   # 2:00 PST = 10:00 UTC
    ket_thuc = cn(11, 1) + dt.timedelta(hours=9)  # 2:00 PDT = 9:00 UTC
    lech = 7 if bat_dau <= utc < ket_thuc else 8
    d = (utc - dt.timedelta(hours=lech)).date().isoformat()
    return min(d, HET_MUA) if gioi_han else d


def het_mua() -> bool:
    """Đã qua 31/12/2026 giờ LA → dừng tự làm mới tồn kho / tự đồng bộ."""
    return hom_nay_la(False) > HET_MUA


def _chan_doan(loi: str) -> str:
    """Pool chỉ báo "couldn't get a connection" — nối thẳng 1 lần để lấy lỗi thật của Postgres (giấu mật khẩu)."""
    if "couldn't get a connection" not in loi:
        return loi
    try:
        import psycopg
        with psycopg.connect(db_pg.DSN, connect_timeout=10) as c:
            c.execute("SELECT 1")
        return loi + " (nối thẳng thì được — thử lại sau)"
    except Exception as e:
        from urllib.parse import unquote, urlsplit
        u = urlsplit(db_pg.DSN or "")
        mk = u.password or ""
        that = str(e).strip().replace("\n", " ")
        for x in {mk, unquote(mk)} - {""}:  # mật khẩu ngắn hơn 4 ký tự thì khỏi thay (tránh thay nhầm chữ thường)
            that = that.replace(x, "***") if len(x) >= 4 else that
        dsn = f"{u.scheme}://{u.username or ''}:***@{u.hostname or ''}:{u.port or ''}{u.path}"
        return f"{that[:250]} | URL: {dsn}"


def _ten_ngan(label: str) -> str:
    nhan = label or ""
    for dau in ("—", "–", "-"):
        if dau in nhan:
            return nhan.split(dau)[0].strip()
    return nhan.strip()


def _tai() -> None:
    """Đọc 1 lần: account đang hoạt động + snapshot tồn kho (chỉ cột cần dùng)."""
    accs = db_pg.truy_van("""
        SELECT id, label, "countryCode", "isActive"
        FROM "AmazonAccount"
    """)
    # Mỗi tên ngắn (630PM, Shinavie…) có thể có nhiều marketplace: ưu tiên account US đang hoạt động.
    chon = {}
    for a in accs:
        ten = _ten_ngan(a["label"])
        if not ten:
            continue
        diem = (bool(a.get("isActive")), (a.get("countryCode") or "").upper() == "US")
        if ten.lower() not in chon or diem > chon[ten.lower()][0]:
            chon[ten.lower()] = (diem, ten, a)
    ds = sorted({v[1] for v in chon.values() if v[2].get("isActive")}, key=str.lower)
    id_ten = {v[2]["id"]: v[1] for v in chon.values()}
    dong = db_pg.truy_van("""
        SELECT s."amazonAccountId" AS acc_id, s.asin, s."sellerSku" AS sku,
               COALESCE(s.fulfillable, 0) AS available, COALESCE(s.reserved, 0) AS reserved,
               COALESCE(s.inbound, 0) AS inbound
        FROM "FbaInventorySnapshot" s
        WHERE s."amazonAccountId" = ANY(%s)
    """, (list(id_ten),))
    gom = {}
    for r in dong:
        asin = (r.get("asin") or "").strip().upper()
        if not asin.startswith("B0"):
            continue
        k = (id_ten[r["acc_id"]], asin)
        o = gom.setdefault(k, [0, 0, 0])
        o[0] += int(r["available"] or 0); o[1] += int(r["reserved"] or 0); o[2] += int(r["inbound"] or 0)
    # Lần đồng bộ gần nhất: snapshotAt = thời điểm Amazon chụp tồn (theo báo cáo SP-API). Lỗi thì bỏ qua.
    cap_nhat = {}
    try:
        for r in db_pg.truy_van("""
            SELECT "amazonAccountId" AS acc_id, max("snapshotAt") AS luc
            FROM "FbaInventorySnapshot" WHERE "amazonAccountId" = ANY(%s) GROUP BY 1
        """, (list(id_ten),)):
            t = r["luc"]
            cap_nhat[id_ten[r["acc_id"]]] = t.isoformat(timespec="minutes") if hasattr(t, "isoformat") else (str(t) if t else None)
    except Exception:
        pass
    _dem.update(luc=time.time(), acc={"ds": ds, "id": {v[1]: v[2]["id"] for v in chon.values()}, "cap_nhat": cap_nhat},
                ton=gom, loi="")


def du_lieu(ep: bool = False) -> dict | None:
    """{'ds': [tên acc], 'id': {tên: id}, 'cap_nhat': {tên: lastSyncedAt}, 'ton': {(acc, asin): [av, res, inb]}} hoặc None."""
    if not _CO:
        return None
    with _khoa:
        bay = time.time()
        cu = _dem["acc"] is not None and (bay - _dem["luc"] > GIU_DEM) and not het_mua()
        if (ep or _dem["acc"] is None or cu) and (ep or bay - _dem["thu"] > THU_LAI):
            _dem["thu"] = bay
            try:
                _tai()
            except Exception as e:  # database tạm không vào được → dùng đệm cũ nếu có
                _dem["loi"] = _chan_doan(str(e))[:400]
        if _dem["acc"] is None:
            return None
        return {**_dem["acc"], "ton": _dem["ton"], "loi": _dem["loi"]}


def ton_ngay(acc_id: str, asins: list[str], tu: str) -> list[dict]:
    """Tồn theo ngày của nhiều ASIN (FbaInventoryHistory, SKU → ASIN qua bảng snapshot): ngày, asin, onhand, reserved, inbound.
    Dùng cho cột "Hàng giảm" — tổng hàng giảm mỗi ngày ≈ số cái bán ra khi không còn đi thêm hàng."""
    if not _CO or not asins:
        return []
    return db_pg.truy_van("""
        WITH k AS (SELECT DISTINCT s."skuId", upper(s.asin) AS asin FROM "FbaInventorySnapshot" s
                   WHERE s."amazonAccountId" = %s AND upper(s.asin) = ANY(%s))
        SELECT h.date::date AS ngay, k.asin,
               COALESCE(sum(h.onhand), 0) AS onhand, COALESCE(sum(h.reserved), 0) AS reserved,
               COALESCE(sum(h.inbound), 0) AS inbound
        FROM "FbaInventoryHistory" h JOIN k ON k."skuId" = h."skuId"
        WHERE h."amazonAccountId" = %s AND h.date >= %s
        GROUP BY 1, 2
    """, (acc_id, [a.upper() for a in asins], acc_id, tu))


def lich_su_ton(acc_id: str, asin: str, tu: str = "2026-10-01") -> list[dict]:
    """Tồn theo ngày của 1 ASIN (FbaInventoryHistory không có cột asin → lấy skuId của ASIN ở bảng snapshot)."""
    if not _CO:
        return []
    rows = db_pg.truy_van("""
        SELECT h.date::date AS ngay,
               COALESCE(sum(h.onhand), 0) AS onhand, COALESCE(sum(h.reserved), 0) AS reserved,
               COALESCE(sum(h.inbound), 0) AS inbound
        FROM "FbaInventoryHistory" h
        WHERE h."amazonAccountId" = %s AND h.date >= %s
          AND h."skuId" IN (SELECT s."skuId" FROM "FbaInventorySnapshot" s WHERE s."amazonAccountId" = %s AND s.asin = %s)
        GROUP BY 1 ORDER BY 1
    """, (acc_id, tu, acc_id, asin))
    return [{"ngay": str(r["ngay"]), "onhand": int(r["onhand"]), "reserved": int(r["reserved"]), "inbound": int(r["inbound"])} for r in rows]


# ---------------------------------------------------------------- sale + ads theo ngày (đồng bộ 16:30)

def sale_ads(acc_id: str, tu: str, den: str, asins: list[str]) -> dict:
    """Số theo ngày của 1 account trong [tu, den] (chuỗi YYYY-MM-DD).

    - sale: SkuDailySales (báo cáo Orders SP-API) gộp theo ASIN — chỉ các ASIN đang quản lý.
    - ads : SpAdvertisedProductDailyMetric (Ads API, SP/SD/SB) gộp theo ASIN + loại ads — chỉ ASIN đang quản lý.
    - acc : tổng cả account (mọi ASIN) để tính TACoS/ROAS/ACOS cấp account.
    """
    sale = db_pg.truy_van("""
        SELECT d.date::date AS ngay, upper(k.asin) AS asin,
               COALESCE(sum(d."totalSales"), 0) AS sales, COALESCE(sum(d.units), 0) AS units,
               COALESCE(sum(d."ordersCount"), 0) AS orders
        FROM "SkuDailySales" d JOIN "Sku" k ON k.id = d."skuId"
        WHERE d."amazonAccountId" = %s AND d.date >= %s AND d.date < (%s::date + 1)
          AND upper(k.asin) = ANY(%s)
        GROUP BY 1, 2
    """, (acc_id, tu, den, asins))
    ads = db_pg.truy_van("""
        SELECT m.date::date AS ngay, upper(m.asin) AS asin, m."adProduct"::text AS loai,
               COALESCE(sum(m.impressions), 0) AS impressions, COALESCE(sum(m.clicks), 0) AS clicks,
               COALESCE(sum(m.cost), 0) AS spend, COALESCE(sum(m.sales7d), 0) AS sales,
               COALESCE(sum(m.orders7d), 0) AS orders, COALESCE(sum(m.units7d), 0) AS units
        FROM "SpAdvertisedProductDailyMetric" m
        WHERE m."amazonAccountId" = %s AND m.date >= %s AND m.date < (%s::date + 1)
          AND upper(m.asin) = ANY(%s)
        GROUP BY 1, 2, 3
    """, (acc_id, tu, den, asins))
    acc_sale = db_pg.truy_van("""
        SELECT d.date::date AS ngay, COALESCE(sum(d."totalSales"), 0) AS sales, COALESCE(sum(d.units), 0) AS units
        FROM "SkuDailySales" d
        WHERE d."amazonAccountId" = %s AND d.date >= %s AND d.date < (%s::date + 1)
        GROUP BY 1
    """, (acc_id, tu, den))
    acc_ads = db_pg.truy_van("""
        SELECT m.date::date AS ngay, COALESCE(sum(m.cost), 0) AS spend, COALESCE(sum(m.sales7d), 0) AS sales,
               COALESCE(sum(m.clicks), 0) AS clicks, COALESCE(sum(m.orders7d), 0) AS orders
        FROM "SpAdvertisedProductDailyMetric" m
        WHERE m."amazonAccountId" = %s AND m.date >= %s AND m.date < (%s::date + 1)
        GROUP BY 1
    """, (acc_id, tu, den))
    return {"sale": sale, "ads": ads, "acc_sale": acc_sale, "acc_ads": acc_ads}



def ads_ngay(acc_id: str, ngay: str, asins: list[str]) -> list[dict]:
    """Ads spend 1 ngày theo ASIN (mọi loại ads) — cho tab Realtime. Ads API thường trễ, có thể chưa có số hôm nay."""
    return db_pg.truy_van("""
        SELECT upper(m.asin) AS asin, COALESCE(sum(m.cost), 0) AS spend
        FROM "SpAdvertisedProductDailyMetric" m
        WHERE m."amazonAccountId" = %s AND m.date = %s::date AND upper(m.asin) = ANY(%s)
        GROUP BY 1
    """, (acc_id, ngay, asins))


def don_hang(acc_id: str, tu: str, den: str, asins: list[str]) -> list[dict]:
    """Từng đơn (AmazonOrderItem) gộp theo ngày marketplace × ASIN × trạng thái: số cái, tiền (itemPrice = tổng dòng),
    số cái đã có giá. Đơn pending Amazon chưa trả giá thì itemPrice = 0 → tool tính theo giá gần nhất của mẫu."""
    return db_pg.truy_van("""
        SELECT o."marketplaceDate"::date AS ngay, upper(o.asin) AS asin, COALESCE(o."orderStatus", '') AS trang_thai,
               COALESCE(sum(o.quantity), 0) AS so_luong, COALESCE(sum(o."itemPrice"), 0) AS tien,
               COALESCE(sum(CASE WHEN o."itemPrice" > 0 THEN o.quantity ELSE 0 END), 0) AS sl_co_gia
        FROM "AmazonOrderItem" o
        WHERE o."amazonAccountId" = %s AND o."marketplaceDate" >= %s AND o."marketplaceDate" < (%s::date + 1)
          AND upper(o.asin) = ANY(%s)
        GROUP BY 1, 2, 3
    """, (acc_id, tu, den, asins))


def tong_ornament(tu: str, den: str) -> list[dict]:
    """Tổng ornament TOÀN BỘ store (mọi account US trên database BOHcom) theo ngày × store:
    sale + số cái (SkuDailySales, Sku.productTitle chứa 'ornament') và ads spend (SpAdvertisedProductDailyMetric của các ASIN đó)."""
    sale = db_pg.truy_van("""
        SELECT d.date::date AS ngay, a.label AS store, COALESCE(sum(d."totalSales"), 0) AS sales, COALESCE(sum(d.units), 0) AS units
        FROM "SkuDailySales" d JOIN "Sku" k ON k.id = d."skuId" JOIN "AmazonAccount" a ON a.id = d."amazonAccountId"
        WHERE d.date >= %s AND d.date < (%s::date + 1) AND upper(COALESCE(a."countryCode", '')) = 'US'
          AND k."productTitle" ILIKE '%%ornament%%'
        GROUP BY 1, 2
    """, (tu, den))
    ads = db_pg.truy_van("""
        SELECT m.date::date AS ngay, a.label AS store, COALESCE(sum(m.cost), 0) AS ads, COALESCE(sum(m.sales7d), 0) AS ads_sales
        FROM "SpAdvertisedProductDailyMetric" m JOIN "AmazonAccount" a ON a.id = m."amazonAccountId"
        WHERE m.date >= %s AND m.date < (%s::date + 1) AND upper(COALESCE(a."countryCode", '')) = 'US'
          AND upper(m.asin) IN (SELECT upper(k.asin) FROM "Sku" k WHERE k."productTitle" ILIKE '%%ornament%%' AND k.asin IS NOT NULL)
        GROUP BY 1, 2
    """, (tu, den))
    out = {}
    for r in sale:
        o = out.setdefault((str(r["ngay"])[:10], _ten_ngan(r["store"])), {"sales": 0.0, "units": 0, "ads": 0.0, "ads_sales": 0.0})
        o["sales"] += float(r["sales"]); o["units"] += int(r["units"])
    for r in ads:
        o = out.setdefault((str(r["ngay"])[:10], _ten_ngan(r["store"])), {"sales": 0.0, "units": 0, "ads": 0.0, "ads_sales": 0.0})
        o["ads"] += float(r["ads"]); o["ads_sales"] += float(r["ads_sales"])
    return [{"ngay": d, "store": s, **v} for (d, s), v in out.items()]


def cot_gia() -> dict:
    """CHỈ ĐỌC danh mục (pg_catalog, ai cũng đọc được): bảng/cột nào có vẻ chứa giá bán, và user của tool có quyền SELECT
    cột đó không. Không đọc dữ liệu của bảng. Bỏ qua mọi cột có tên kiểu secret/token/password."""
    cot = db_pg.truy_van("""
        SELECT c.relname AS bang, a.attname AS cot, format_type(a.atttypid, a.atttypmod) AS kieu,
               has_column_privilege(c.oid, a.attnum, 'SELECT') AS doc_duoc
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p') AND a.attnum > 0 AND NOT a.attisdropped
          AND (a.attname ILIKE '%%price%%' OR a.attname ILIKE '%%sale%%' OR a.attname ILIKE '%%amount%%'
               OR a.attname ILIKE '%%buybox%%' OR a.attname ILIKE '%%offer%%' OR a.attname ILIKE '%%listing%%')
          AND a.attname !~* '(secret|token|password|key)'
        ORDER BY 1, 2
    """)
    bang = db_pg.truy_van("""
        SELECT c.relname AS bang, c.reltuples::bigint AS uoc_so_dong, has_table_privilege(c.oid, 'SELECT') AS doc_ca_bang,
               (SELECT string_agg(a.attname, ', ' ORDER BY a.attnum) FROM pg_attribute a
                 WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attname !~* '(secret|token|password|key)') AS cac_cot
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p')
          AND (c.relname ILIKE '%%price%%' OR c.relname ILIKE '%%listing%%' OR c.relname ILIKE '%%offer%%'
               OR c.relname ILIKE '%%product%%' OR c.relname = 'Sku' OR c.relname ILIKE '%%catalog%%')
        ORDER BY 1
    """)
    # purchasable_offer (our_price / discounted_price) thường nằm trong cột JSON của bảng listing → liệt kê mọi cột json/jsonb
    json_cot = db_pg.truy_van("""
        SELECT c.relname AS bang, a.attname AS cot, format_type(a.atttypid, a.atttypmod) AS kieu,
               has_column_privilege(c.oid, a.attnum, 'SELECT') AS doc_duoc, c.reltuples::bigint AS uoc_so_dong
        FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v', 'm', 'p') AND a.attnum > 0 AND NOT a.attisdropped
          AND a.atttypid IN ('json'::regtype, 'jsonb'::regtype)
          AND a.attname !~* '(secret|token|password|key)'
        ORDER BY 1, 2
    """)
    return {"cot": cot, "bang": bang, "json": json_cot}


def gia_listing(acc_id: str, asins: list[str]) -> list[dict]:
    """Bản listing mới nhất (ListingVersion, theo capturedAt) của từng SKU thuộc các ASIN → purchasable_offer (JSON) để
    gia_ban.gia_ban() chọn Sale price / Your Price. Chỉ lấy nhánh purchasable_offer, không kéo cả khối attrs.
    Cần quyền: GRANT SELECT ("skuId", "amazonAccountId", "capturedAt", attrs) ON "ListingVersion" TO ppc_reader."""
    if not asins:
        return []
    return db_pg.truy_van("""
        SELECT DISTINCT ON (lv."skuId") lv."skuId" AS sku_id, upper(k.asin) AS asin, lv."capturedAt" AS luc,
               lv.attrs->'attributes'->'purchasable_offer' AS po
        FROM "ListingVersion" lv JOIN "Sku" k ON k.id = lv."skuId"
        WHERE lv."amazonAccountId" = %s AND upper(k.asin) = ANY(%s)
        ORDER BY lv."skuId", lv."capturedAt" DESC
    """, (acc_id, asins))


def gia_don_moi(acc_id: str, asins: list[str]) -> list[dict]:
    """Đơn có giá mới nhất (30 ngày gần đây, bỏ đơn huỷ) của từng ASIN: giá 1 cái = itemPrice ÷ quantity.
    Dùng khi bản chụp listing cũ hơn đơn (giá đổi ngoài bohcom.app nên ListingVersion không chụp lại)."""
    if not asins:
        return []
    return db_pg.truy_van("""
        SELECT DISTINCT ON (upper(o.asin)) upper(o.asin) AS asin, o."marketplaceDate"::text AS luc,
               o."itemPrice"::float / o.quantity AS gia
        FROM "AmazonOrderItem" o
        WHERE o."amazonAccountId" = %s AND upper(o.asin) = ANY(%s) AND o."itemPrice" > 0 AND o.quantity > 0
          AND o."marketplaceDate" >= now() - interval '30 days' AND COALESCE(o."orderStatus", '') NOT ILIKE '%%cancel%%'
        ORDER BY upper(o.asin), o."marketplaceDate" DESC
    """, (acc_id, asins))
