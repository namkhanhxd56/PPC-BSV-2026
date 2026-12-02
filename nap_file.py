"""Đọc và nạp file tải lên ở tab Dữ liệu: Sellerboard Dashboard by product, Advertising Performance Report,
Stock history report (và file Ads console cũ). Nhận dạng loại file, đọc ngày / acc từ tên file, ghi vào kho SQLite.

Phần này tách khỏi kho.py (02/12/2026) để cộng tác viên sửa riêng — xem HUONG-DAN-CONG-TAC.md.
Các hàm vẫn gọi được qua kho.<tên> như cũ (kho.py nạp lại toàn bộ tên ở cuối file).
"""
from __future__ import annotations

import datetime as dt
import json
import re

import bang
from kho import ACCS, LoiNhap, NAM_NAY, _khoa, bay_gio, ds_acc, ket_noi, them_acc

# ------------------------------------------------------------------ tiện ích

def _norm(s) -> str:
    return re.sub(r"\s+", " ", str(s or "")).strip().lower()


def _so(v) -> float:
    s = str(v if v is not None else "").strip().replace("$", "").replace(",", "").replace("%", "")
    if s in ("", "-", "—", "N/A", "n/a"):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return 0.0


def _cot(header: list[str], *ten: str):
    h = [_norm(x) for x in header]
    for t in ten:
        t = _norm(t)
        if t in h:
            return h.index(t)
    for t in ten:  # khớp mềm: tiêu đề bắt đầu bằng tên
        t = _norm(t)
        for i, x in enumerate(h):
            if x.startswith(t):
                return i
    return None


def _ngay_tu_ten(ten: str):
    """product_DD_MM_YYYY-DD_MM_YYYY → (từ, đến) dạng date."""
    m = re.search(r"(\d{2})_(\d{2})_(\d{4})-(\d{2})_(\d{2})_(\d{4})", ten)
    if not m:
        return None
    g = list(map(int, m.groups()))
    try:
        return dt.date(g[2], g[1], g[0]), dt.date(g[5], g[4], g[3])
    except ValueError:
        return None


THANG = {t: i for i, t in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], 1)}


def _ngay_thang_ten(ten: str):
    """Tên file có ngày kiểu tiếng Anh: Products_Nov_2_2026, Products_Nov_22_2026, Products-November-2-2026 → date."""
    m = re.search(r"(?<![A-Za-z])(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[ _.-]+(\d{1,2})(?:st|nd|rd|th)?[ _.,-]+(\d{4})", ten, re.I)
    if not m:
        return None
    try:
        return dt.date(int(m[3]), THANG[m[1].lower()], int(m[2]))
    except ValueError:
        return None


def _doc_ngay(s: str, uu_tien_dmy: bool | None = None):
    s = str(s or "").strip()
    if not s:
        return None
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return dt.date(int(m[1]), int(m[2]), int(m[3]))
    if re.fullmatch(r"\d{5}(\.0+)?", s):  # số ngày kiểu Excel
        return dt.date(1899, 12, 30) + dt.timedelta(days=int(float(s)))
    m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{2,4})", s)
    if m:
        a, b, y = int(m[1]), int(m[2]), int(m[3])
        y = y + 2000 if y < 100 else y
        if a > 12:
            return dt.date(y, b, a)
        if b > 12:
            return dt.date(y, a, b)
        return dt.date(y, b, a) if uu_tien_dmy is not False else dt.date(y, a, b)
    for f in ("%b %d, %Y", "%d %b %Y", "%B %d, %Y"):
        try:
            return dt.datetime.strptime(s, f).date()
        except ValueError:
            pass
    return None


def acc_tu_ten(ten: str) -> str | None:
    """Acc theo tên file Sellerboard: 'Summary_Dashboard…' = 630PM; '<ACC>_Dashboard_by_product…' = ACC
    (acc chưa có trong danh sách thì tự thêm)."""
    t = ten.upper()
    if t.startswith("SUMMARY_"):
        return "630PM"
    for a in ds_acc():
        if t.startswith(a.upper() + "_") or t.startswith(a.upper() + " ") or t.startswith(a.upper() + "-"):
            return a
    m = re.match(r"^([A-Za-z0-9]+)_(?:Dashboard_by_product|Stock_history_report|Advertising_Performance_Report)", ten, re.I)
    if m:
        return them_acc(m.group(1))
    for a in ds_acc():
        if a.upper() in t:
            return a
    return None


def _bang_chinh(data: bytes, can: str) -> tuple[list[str], list[list[str]]]:
    """Tìm sheet + dòng tiêu đề có cột `can` (trong 15 dòng đầu)."""
    for _ten, rows in bang.doc_bang(data):
        for i, r in enumerate(rows[:15]):
            if any(_norm(x) == _norm(can) for x in r):
                return r, rows[i + 1:]
    return [], []


def nhan_dang(data: bytes) -> str:
    for _ten, rows in bang.doc_bang(data):
        for r in rows[:15]:
            h = [_norm(x) for x in r]
            if "salesorganic" in h and "asin" in h:
                return "sellerboard"
            if "fba/fbm stock" in h and "asin" in h:
                return "ton_kho"       # Sellerboard Stock history report
            if "ad spent" in h and "ppc acos" in h:
                return "ads_acc"       # Sellerboard Advertising Performance Report (số tổng cả account)
            if "advertised asin" in h:
                return "ads"
            if "products" in h and "impressions" in h and any(x.startswith("spend") for x in h):
                return "ads"  # bản xuất trang Products của Ads console: cột Products = "ASIN-SKU"
    return ""


# ------------------------------------------------------------------ Sellerboard

def doc_sellerboard(data: bytes, ten_file: str, ngay_chon: str | None = None):
    header, rows = _bang_chinh(data, "SalesOrganic")
    if not header:
        raise LoiNhap("không thấy cột SalesOrganic — không phải file Sellerboard 'Dashboard by product'")
    ci = {k: _cot(header, k) for k in [
        "Date", "ASIN", "SKU", "Name", "SalesOrganic", "SalesPPC", "UnitsOrganic", "UnitsPPC", "Ads spend",
        "SponsoredProducts", "SponsoredDisplay", "SponsoredBrands", "SponsoredBrandsVideo", "NetProfit",
        "Sessions", "Refunds", "Cost of Goods"]}
    if ci["ASIN"] is None:
        raise LoiNhap("thiếu cột ASIN")
    khoang = _ngay_tu_ten(ten_file)
    # Ngày trong TÊN FILE luôn thắng ô "Ngày của số liệu": ô đó chỉ dùng khi tên file không ghi ngày.
    # (02/12/2026: ô ngày còn nhớ 13/11 → 3 file 01/12 bị ghi đè lên ngày 13/11.)
    ngay_co_dinh = None
    if khoang and khoang[0] == khoang[1]:
        ngay_co_dinh = khoang[0]
    elif ngay_chon and not khoang:
        ngay_co_dinh = dt.date.fromisoformat(ngay_chon)

    def ngay_dong(r):
        if ngay_co_dinh:
            return ngay_co_dinh
        if ci["Date"] is None:
            raise LoiNhap("file nhiều ngày nhưng không có cột Date — chọn ngày khi tải lên")
        raw = r[ci["Date"]] if ci["Date"] < len(r) else ""
        for uu in (True, False):
            d = _doc_ngay(raw, uu)
            if d and (not khoang or khoang[0] <= d <= khoang[1]):
                return d
        return _doc_ngay(raw)

    g = {}
    get = lambda r, k: (r[ci[k]] if ci[k] is not None and ci[k] < len(r) else "")
    for r in rows:
        asin = str(get(r, "ASIN")).strip()
        if not asin or not asin.upper().startswith("B0"):
            continue
        d = ngay_dong(r)
        if not d:
            continue
        k = (d.isoformat(), asin)
        o = g.setdefault(k, {"sku": "", "ten": "", "sales": 0, "sales_org": 0, "sales_ppc": 0, "units": 0, "units_org": 0,
                             "units_ppc": 0, "ads": 0, "ads_sp": 0, "ads_sd": 0, "ads_sb": 0, "loi_nhuan": 0, "sessions": 0, "refunds": 0,
                             "cogs": 0.0 if ci["Cost of Goods"] is not None else None})
        so = lambda kk: _so(get(r, kk))
        o["sku"] = o["sku"] or str(get(r, "SKU")).strip()
        o["ten"] = o["ten"] or str(get(r, "Name")).strip()[:200]
        o["sales_org"] += so("SalesOrganic"); o["sales_ppc"] += so("SalesPPC")
        o["units_org"] += so("UnitsOrganic"); o["units_ppc"] += so("UnitsPPC")
        o["ads"] += -so("Ads spend"); o["ads_sp"] += -so("SponsoredProducts"); o["ads_sd"] += -so("SponsoredDisplay")
        o["ads_sb"] += -(so("SponsoredBrands") + so("SponsoredBrandsVideo"))
        o["loi_nhuan"] += so("NetProfit"); o["sessions"] += so("Sessions"); o["refunds"] += so("Refunds")
        if o["cogs"] is not None:
            o["cogs"] += so("Cost of Goods")  # số âm, NetProfit đã trừ khoản này
    for o in g.values():
        o["sales"] = o["sales_org"] + o["sales_ppc"]; o["units"] = o["units_org"] + o["units_ppc"]
    if not g:
        raise LoiNhap("không có dòng ASIN nào")
    return g


# ------------------------------------------------------------------ Advertised product

def doc_ads(data: bytes, ten_file: str, ngay_chon: str | None = None):
    header, rows = _bang_chinh(data, "Advertised ASIN")
    if not header:
        header, rows = _bang_chinh(data, "Products")
    if not header:
        raise LoiNhap("không thấy cột 'Advertised ASIN' hay 'Products' — không phải báo cáo sản phẩm của Ads")
    ci = {
        "ngay": _cot(header, "Date", "Start Date", "Day"),
        "asin": _cot(header, "Advertised ASIN", "Products"),
        "impr": _cot(header, "Impressions"),
        "clicks": _cot(header, "Clicks"),
        "spend": _cot(header, "Spend", "Spend(USD)", "Total cost", "Cost"),
        "sales": _cot(header, "7 Day Total Sales", "7 Day Total Sales ($)", "Sales 7d", "Sales(USD)", "Sales", "14 Day Total Sales"),
        "orders": _cot(header, "7 Day Total Orders (#)", "7 Day Total Orders", "Purchases 7d", "Purchases", "Orders"),
        "units": _cot(header, "7 Day Total Units (#)", "7 Day Total Units", "Units sold 7d", "Units sold", "Units"),
    }
    # Ngày: (1) cột Date trong file → theo từng dòng; (2) tên file kiểu Products_Nov_2_2026 → 02/11/2026
    # (người dùng chốt: tên file chính là ngày của số liệu); (3) tên file dd_mm_yyyy-dd_mm_yyyy 1 ngày; (4) ô Ngày chọn tay.
    khoang = _ngay_tu_ten(ten_file)
    ngay_co_dinh = _ngay_thang_ten(ten_file) or (khoang[0] if khoang and khoang[0] == khoang[1] else None) \
        or (dt.date.fromisoformat(ngay_chon) if ngay_chon else None)
    if ci["ngay"] is None and not ngay_co_dinh:
        raise LoiNhap("không biết ngày của file: file không có cột ngày và tên file không có dạng Products_Nov_2_2026 — đổi tên file theo ngày, hoặc chọn ô 'Ngày của số liệu' rồi tải lại")
    get = lambda r, k: (r[ci[k]] if ci[k] is not None and ci[k] < len(r) else "")
    g = {}
    for r in rows:
        asin = str(get(r, "asin")).strip().split("-")[0].strip().upper()
        if not asin.startswith("B0"):
            continue
        d = (_doc_ngay(get(r, "ngay"), False) if ci["ngay"] is not None else None) or ngay_co_dinh
        if not d:
            continue
        o = g.setdefault((d.isoformat(), asin), {"impressions": 0, "clicks": 0, "spend": 0, "sales": 0, "orders": 0, "units": 0})
        o["impressions"] += _so(get(r, "impr")); o["clicks"] += _so(get(r, "clicks")); o["spend"] += _so(get(r, "spend"))
        o["sales"] += _so(get(r, "sales")); o["orders"] += _so(get(r, "orders")); o["units"] += _so(get(r, "units"))
    if not g:
        raise LoiNhap("không có dòng Advertised ASIN nào")
    return g


def bi_thay_boi(c, r) -> dict | None:
    if r["loai"] not in BANG_LOAI:
        return None
    m = c.execute("SELECT id, luc, ten_file FROM tai_len WHERE loai=? AND acc=? AND id>? AND tu<=? AND den>=? ORDER BY id LIMIT 1",
                  (r["loai"], r["acc"], r["id"], r["den"], r["tu"])).fetchone()
    return dict(m) if m else None


def xoa_tai_len(i: int, nguoi: str = "") -> dict:
    """Xoá số của một lần tải lên: mọi dòng cùng loại, cùng acc, trong khoảng ngày của file đó.
    Không xoá bộ 2025 (bộ tham chiếu không tải lại được trên giao diện)."""
    with _khoa, ket_noi() as c:
        r = c.execute("SELECT * FROM tai_len WHERE id=?", (int(i),)).fetchone()
        if not r or r["loai"] not in BANG_LOAI:
            raise LoiNhap("không thấy lần tải lên này")
        if str(r["tu"]).startswith(str(NAM_NAY - 1)) or str(r["den"]).startswith(str(NAM_NAY - 1)):
            raise LoiNhap("không xoá số năm trước trên giao diện")
        sau = bi_thay_boi(c, r)
        if sau:
            raise LoiNhap(f"lần tải này đã bị lần tải lúc {sau['luc'].replace('T', ' ')[:16]} ({sau['ten_file']}) thay — số đang dùng là của lần đó; muốn gỡ thì xoá ở dòng đó")
        bang = BANG_LOAI[r["loai"]]
        n = c.execute(f"DELETE FROM {bang} WHERE acc=? AND ngay BETWEEN ? AND ?", (r["acc"], r["tu"], r["den"])).rowcount
        # Các lần tải TRƯỚC có ngày chồng lên đã bị lần này thay, số của chúng không còn → ghi lại cho nhật ký đúng sự thật
        c.execute("UPDATE tai_len SET loai='xoa', ghi_chu=?, ten_file='(đã bị thay rồi xoá) ' || ten_file "
                  "WHERE loai=? AND acc=? AND id<? AND tu<=? AND den>=?",
                  (TEN_LOAI[r["loai"]], r["loai"], r["acc"], r["id"], r["den"], r["tu"]))
        c.execute("DELETE FROM tai_len WHERE id=?", (int(i),))
        c.execute("INSERT INTO tai_len (luc, nguoi, ten_file, loai, acc, tu, den, so_dong, ghi_chu) VALUES (?,?,?,?,?,?,?,?,?)",
                  (bay_gio(), nguoi, "(đã xoá) " + r["ten_file"], "xoa", r["acc"], r["tu"], r["den"], n,
                   TEN_LOAI[r["loai"]]))
    return {"so_dong": n, "loai": TEN_LOAI[r["loai"]], "acc": r["acc"], "tu": r["tu"], "den": r["den"]}


def _ngay_mot(ten_file: str, ngay_chon: str | None):
    """Ngày của báo cáo 1 ngày: _DD_MM_YYYY-DD_MM_YYYY (phải trùng nhau) hoặc _DD_MM_YYYY_ (Stock history)."""
    khoang = _ngay_tu_ten(ten_file)
    if khoang:
        if khoang[0] != khoang[1]:
            raise LoiNhap("báo cáo gồm nhiều ngày — tải lại cho đúng 1 ngày (từ ngày = đến ngày)")
        return khoang[0]
    m = re.search(r"_(\d{2})_(\d{2})_(\d{4})(?:_|\.|\s|\()", ten_file)
    if m:
        try:
            return dt.date(int(m[3]), int(m[2]), int(m[1]))
        except ValueError:
            pass
    if ngay_chon:
        return dt.date.fromisoformat(ngay_chon)
    raise LoiNhap("không đọc được ngày trong tên file — giữ nguyên tên file Sellerboard hoặc chọn ô Ngày")


def doc_ton_kho(data: bytes, ten_file: str, ngay_chon: str | None = None):
    """Stock history report: chỉ lấy dòng Amazon.com. Dòng Amazon.com.mx là cùng kho Mỹ (cùng FNSKU, cùng số) — cộng vào sẽ đếm đôi."""
    header, rows = _bang_chinh(data, "ASIN")
    ci = {k: _cot(header, k) for k in ["ASIN", "SKU", "Marketplace", "FBA/FBM Stock", "FBA/FBM Stock value", "FNSKU", "Reserved", "Sent to FBA"]}
    if ci["FBA/FBM Stock"] is None:
        raise LoiNhap("không thấy cột FBA/FBM Stock — không phải Stock history report")
    d = _ngay_mot(ten_file, ngay_chon).isoformat()
    get = lambda r, k: (r[ci[k]] if ci[k] is not None and ci[k] < len(r) else "")
    g = {}
    for r in rows:
        asin = str(get(r, "ASIN")).strip().upper()
        if not asin.startswith("B0"):
            continue
        mk = str(get(r, "Marketplace")).strip().lower()
        cu = g.get((d, asin))
        if cu and not (mk == "amazon.com" and cu["_mk"] != "amazon.com"):
            continue  # đã có dòng Amazon.com (hoặc dòng đầu) — bỏ dòng marketplace khác
        g[(d, asin)] = {"_mk": mk, "sku": str(get(r, "SKU")).strip(), "fnsku": str(get(r, "FNSKU")).strip(),
                        "available": int(_so(get(r, "FBA/FBM Stock"))), "reserved": int(_so(get(r, "Reserved"))),
                        "inbound": int(_so(get(r, "Sent to FBA"))), "gia_tri": round(_so(get(r, "FBA/FBM Stock value")), 2)}
    if not g:
        raise LoiNhap("không có dòng ASIN nào")
    for o in g.values():
        o.pop("_mk", None)
    return g


def doc_ads_acc(data: bytes, ten_file: str, ngay_chon: str | None = None):
    """Advertising Performance Report: số tổng cả account của 1 ngày (dòng đầu có số)."""
    header, rows = _bang_chinh(data, "Ad Spent")
    ci = {k: _cot(header, k) for k in ["Sales", "PPC Sales", "Organic Turnover", "Ad Spent", "Conversion Rate", "CPC", "TACOS", "ROAS", "PPC ACOS"]}
    d = _ngay_mot(ten_file, ngay_chon).isoformat()
    get = lambda r, k: (r[ci[k]] if ci[k] is not None and ci[k] < len(r) else "")
    for r in rows:
        if str(get(r, "Ad Spent")).strip() == "" and str(get(r, "Sales")).strip() == "":
            continue
        return {(d, "_acc"): {"sales": _so(get(r, "Sales")), "ppc_sales": _so(get(r, "PPC Sales")), "organic": _so(get(r, "Organic Turnover")),
                              "ad_spent": _so(get(r, "Ad Spent")), "cr": _so(get(r, "Conversion Rate")) / 100, "cpc": _so(get(r, "CPC")),
                              "tacos": _so(get(r, "TACOS")), "roas": _so(get(r, "ROAS")), "ppc_acos": _so(get(r, "PPC ACOS")) / 100}}
    raise LoiNhap("báo cáo không có dòng số nào")


TEN_LOAI = {"sellerboard": "Sellerboard Dashboard", "ads": "Advertised product", "ton_kho": "Tồn kho (Stock history)", "ads_acc": "Advertising Performance"}
BANG_LOAI = {"sellerboard": "sb", "ads": "ads", "ton_kho": "ton_kho", "ads_acc": "ads_acc"}


def doan_acc(asins: set[str]) -> str | None:
    """Đoán acc theo ASIN đã biết (mẫu quản lý + Sellerboard)."""
    if not asins:
        return None
    with ket_noi() as c:
        dem = {}
        q = ",".join("?" * len(asins))
        for r in c.execute(f"SELECT acc, COUNT(DISTINCT asin) n FROM (SELECT acc, asin FROM mau WHERE asin IN ({q}) "
                           f"UNION SELECT acc, asin FROM sb WHERE asin IN ({q})) GROUP BY acc", [*asins, *asins]):
            dem[r["acc"]] = r["n"]
    return max(dem, key=dem.get) if dem else None


# ------------------------------------------------------------------ ghi

def nhap_file(data: bytes, ten_file: str, acc: str | None, ngay: str | None, nguoi: str = "", nam: int | None = None) -> dict:
    """`nam` = chỉ nhận file có MỌI ngày thuộc năm đó. Ô tải trên giao diện luôn gửi năm nay (2026),
    nên không nạp nhầm số năm trước; bộ 2025 chỉ nạp qua X-Nam: 2025 (không có trên giao diện)."""
    loai = nhan_dang(data)
    if not loai:
        import cogs  # List giá vốn: không theo acc/ngày, thay cả danh sách
        if cogs.la_file_cogs(data):
            return cogs.nhap(data, ten_file, nguoi)
        raise LoiNhap("không nhận ra loại file (cần Sellerboard Dashboard by product, Advertising Performance Report, Stock history report, hoặc List COGS có cột SKU/ASIN/Mã + COGS)")
    if nam and nam != NAM_NAY and loai != "sellerboard":
        raise LoiNhap(f"mục tham chiếu {nam} chỉ nhận file Sellerboard 'Dashboard by product'")
    if loai == "sellerboard":
        g = doc_sellerboard(data, ten_file, ngay or None)
        acc = acc or acc_tu_ten(ten_file) or doan_acc({a for _, a in g})
    elif loai == "ton_kho":
        g = doc_ton_kho(data, ten_file, ngay or None)
        acc = acc or acc_tu_ten(ten_file) or doan_acc({a for _, a in g})
    elif loai == "ads_acc":
        g = doc_ads_acc(data, ten_file, ngay or None)
        acc = acc or acc_tu_ten(ten_file)
        if not acc:
            raise LoiNhap("báo cáo không có ASIN nên không đoán được acc — giữ tên file Sellerboard (TENACC_Advertising_Performance_Report…) hoặc chọn acc")
    else:
        g = doc_ads(data, ten_file, ngay or None)
        acc = acc or doan_acc({a for _, a in g}) or acc_tu_ten(ten_file)
    if acc not in ACCS:
        raise LoiNhap("không xác định được acc — chọn acc khi tải lên")
    ngays = sorted({d for d, _ in g})
    if nam and any(d[:4] != str(nam) for d in ngays):
        sai = [d for d in ngays if d[:4] != str(nam)]
        raise LoiNhap(f"file có ngày ngoài năm {nam} ({sai[0]}{'…' if len(sai) > 1 else ''}) — chỉ nhận số năm {nam}; bộ 2025 đã nạp sẵn, không tải lại ở đây")
    import hashlib
    van_tay = hashlib.sha1(json.dumps(sorted((k, sorted(v.items())) for k, v in g.items()), default=str).encode()).hexdigest()[:20]
    with _khoa, ket_noi() as c:
        truoc = [dict(r) for r in c.execute(
            "SELECT id, luc, ten_file, tu, den, van_tay FROM tai_len WHERE loai=? AND acc=? AND tu<=? AND den>=? ORDER BY id DESC",
            (loai, acc, ngays[-1], ngays[0]))]
        trung = next((r for r in truoc if r["van_tay"] and r["van_tay"] == van_tay), None)
        if loai == "sellerboard":
            c.executemany("DELETE FROM sb WHERE acc=? AND ngay=?", [(acc, d) for d in ngays])
            c.executemany("INSERT INTO sb (acc, ngay, asin, sku, ten, sales, sales_org, sales_ppc, units, units_org, units_ppc, "
                          "ads, ads_sp, ads_sd, ads_sb, loi_nhuan, sessions, refunds, cogs) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", [
                (acc, d, a, o["sku"], o["ten"], round(o["sales"], 2), round(o["sales_org"], 2), round(o["sales_ppc"], 2),
                 int(o["units"]), int(o["units_org"]), int(o["units_ppc"]), round(o["ads"], 2), round(o["ads_sp"], 2),
                 round(o["ads_sd"], 2), round(o["ads_sb"], 2), round(o["loi_nhuan"], 2), int(o["sessions"]), round(o["refunds"], 2),
                 None if o.get("cogs") is None else round(o["cogs"], 2))
                for (d, a), o in g.items()])
        elif loai == "ton_kho":
            # Tồn kho chỉ giữ file MỚI NHẤT của mỗi acc (người dùng chốt 23/11/2026); orders và ads thì lưu cả lịch sử.
            moi_nhat = c.execute("SELECT MAX(ngay) FROM ton_kho WHERE acc=?", (acc,)).fetchone()[0]
            if moi_nhat and ngays[-1] < moi_nhat:
                raise LoiNhap(f"đã có tồn kho {acc} ngày {moi_nhat[8:10]}/{moi_nhat[5:7]} mới hơn — tồn kho chỉ giữ file mới nhất, file ngày {ngays[-1][8:10]}/{ngays[-1][5:7]} không cần tải")
            c.execute("DELETE FROM ton_kho WHERE acc=?", (acc,))
            c.executemany("INSERT INTO ton_kho VALUES (?,?,?,?,?,?,?,?,?)", [
                (acc, d, a, o["sku"], o["fnsku"], o["available"], o["reserved"], o["inbound"], o["gia_tri"]) for (d, a), o in g.items()])
            c.execute("UPDATE tai_len SET loai='xoa', ghi_chu='Tồn kho', ten_file='(tự xoá — đã có tồn mới hơn) ' || ten_file "
                      "WHERE loai='ton_kho' AND acc=? AND den<?", (acc, ngays[-1]))
        elif loai == "ads_acc":
            c.executemany("DELETE FROM ads_acc WHERE acc=? AND ngay=?", [(acc, d) for d in ngays])
            c.executemany("INSERT INTO ads_acc VALUES (?,?,?,?,?,?,?,?,?,?,?)", [
                (acc, d, round(o["sales"], 2), round(o["ppc_sales"], 2), round(o["organic"], 2), round(o["ad_spent"], 2),
                 o["cr"], o["cpc"], o["tacos"], o["roas"], o["ppc_acos"]) for (d, _), o in g.items()])
        else:
            c.executemany("DELETE FROM ads WHERE acc=? AND ngay=?", [(acc, d) for d in ngays])
            c.executemany("INSERT INTO ads VALUES (?,?,?,?,?,?,?,?,?)", [
                (acc, d, a, int(o["impressions"]), int(o["clicks"]), round(o["spend"], 2), round(o["sales"], 2),
                 int(o["orders"]), int(o["units"])) for (d, a), o in g.items()])
        cur = c.execute("INSERT INTO tai_len (luc, nguoi, ten_file, loai, acc, tu, den, so_dong, ghi_chu, van_tay) VALUES (?,?,?,?,?,?,?,?,?,?)",
                        (bay_gio(), nguoi, ten_file, loai, acc, ngays[0], ngays[-1], len(g), "", van_tay))
        id_tl = cur.lastrowid
    return {"id": id_tl, "loai": TEN_LOAI[loai], "acc": acc,
            "tu": ngays[0], "den": ngays[-1], "so_ngay": len(ngays), "so_dong": len(g),
            # trùng: dữ liệu giống hệt một lần tải trước → số không đổi; thay: các lần tải trước có ngày bị số mới thay
            "trung": {"luc": trung["luc"], "ten_file": trung["ten_file"]} if trung else None,
            "thay": [] if trung else [{"luc": r["luc"], "ten_file": r["ten_file"], "tu": r["tu"], "den": r["den"]} for r in truoc[:5]]}
