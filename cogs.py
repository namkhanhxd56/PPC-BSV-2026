"""Giá vốn (COGS) theo List của người dùng → so với COGS Sellerboard đang dùng, và tính lại Lãi.

- File List COGS tải ở ô "Tải file" tab Dữ liệu (tự nhận ra nhờ cột SKU/ASIN/Mã + cột COGS/giá vốn).
  Mỗi lần tải là THAY CẢ danh sách (List mới nhất là chuẩn).
- Khớp từng dòng Sellerboard (acc, ngày, ASIN, SKU) theo thứ tự: SKU → ASIN → Mã nội bộ (Mã của mẫu, hoặc SKU bắt đầu bằng Mã).
  Có cột "từ ngày" thì dùng giá có hiệu lực tại ngày đó.
- Lãi theo List = NetProfit Sellerboard − Cost of Goods Sellerboard (số âm) − số cái × COGS List.
  Chỉ tính được ở dòng có cột Cost of Goods (file Dashboard tải từ 25/11/2026 trở đi, hoặc tải lại file cũ).
"""
from __future__ import annotations

import re

import bang
import kho

_KHOA = {"sku": ("sku", "seller sku", "msku"), "asin": ("asin",),
         "ma": ("mã", "ma", "mã nội bộ", "ma noi bo", "mã sp", "mã sản phẩm", "code", "internal sku", "mã mẫu")}
_GIA = ("cogs", "cogs/unit", "cogs ($)", "cogs usd", "giá vốn", "gia von", "giá nhập", "gia nhap", "unit cost", "cost per unit",
        "product cost", "cost", "cost of goods", "giá vốn/cái", "giá vốn ($)")
_NGAY = ("costperiodstartdate", "từ ngày", "tu ngay", "ngày áp dụng", "ngay ap dung", "from", "start date", "date", "ngày", "effective date")
_ACC = ("acc", "account", "tài khoản", "tai khoan")


def _vi_tri(h: list[str], ten: tuple) -> int | None:
    for t in ten:
        if t in h:
            return h.index(t)
    return None


def _tieu_de(rows: list[list[str]]):
    """Dòng tiêu đề trong 15 dòng đầu: có cột khoá (SKU/ASIN/Mã) và cột giá."""
    for i, r in enumerate(rows[:15]):
        h = [kho._norm(x) for x in r]
        gia = _vi_tri(h, _GIA)
        if gia is None:
            gia = next((j for j, x in enumerate(h) if "cogs" in x or "giá vốn" in x or "gia von" in x), None)
        khoa = {k: _vi_tri(h, v) for k, v in _KHOA.items()}
        if gia is not None and any(v is not None for v in khoa.values()):
            return i, h, gia, khoa
    return None


def la_file_cogs(data: bytes) -> bool:
    try:
        return any(_tieu_de(rows) for _, rows in bang.doc_bang(data))
    except Exception:
        return False


def _ngay(v) -> str:
    s = str(v or "").strip()
    if not s:
        return ""
    m = re.match(r"(\d{4})-(\d{1,2})-(\d{1,2})", s)
    if m:
        return f"{m[1]}-{int(m[2]):02d}-{int(m[3]):02d}"
    m = re.match(r"(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})", s)
    if m:  # ưu tiên dd/mm/yyyy (file Việt); 13+ ở vị trí 2 thì là mm/dd
        a, b = int(m[1]), int(m[2])
        d, mo = (b, a) if b > 12 else (a, b)
        return f"{m[3]}-{mo:02d}-{d:02d}"
    try:
        n = float(s)  # số ngày kiểu Excel
        if 30000 < n < 60000:
            import datetime as dt
            return (dt.date(1899, 12, 30) + dt.timedelta(days=int(n))).isoformat()
    except ValueError:
        pass
    return ""


def _gia(raw: str) -> float:
    """$1.20 / 1,20 (dấu phẩy thập phân kiểu Việt) / 25,000 hoặc 25.000 (hàng nghìn)."""
    s = re.sub(r"[^\d.,-]", "", str(raw))
    if "," in s and "." in s:  # 1,234.50 hoặc 1.234,50: dấu đứng sau là thập phân
        s = s.replace(",", "") if s.rfind(".") > s.rfind(",") else s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".") if s.count(",") == 1 and len(s.split(",")[1]) in (1, 2) else s.replace(",", "")
    elif s.count(".") == 1 and len(s.split(".")[1]) == 3 and float(s.replace(".", "") or 0) >= 1000:
        s = s.replace(".", "")  # 25.000 = hai mươi lăm nghìn
    try:
        return float(s)
    except ValueError:
        return 0.0


def doc(data: bytes) -> list[dict]:
    for _ten, rows in bang.doc_bang(data):
        t = _tieu_de(rows)
        if not t:
            continue
        i, h, ci_gia, khoa = t
        ci_ngay, ci_acc = _vi_tri(h, _NGAY), _vi_tri(h, _ACC)
        out = []
        for r in rows[i + 1:]:
            get = lambda j: (r[j] if j is not None and j < len(r) else "")
            gia_raw = str(get(ci_gia)).strip()
            if not gia_raw:
                continue
            gia = _gia(gia_raw)
            if gia <= 0:
                continue
            acc = str(get(ci_acc)).strip()
            ngay = _ngay(get(ci_ngay))
            # Lưu theo MỌI khoá có trên dòng (SKU, ASIN, Mã) để dòng nào thiếu SKU vẫn khớp được theo ASIN
            for loai in ("sku", "asin", "ma"):
                v = str(get(khoa[loai])).strip()
                if v:
                    out.append({"loai": loai, "khoa": v.upper(), "acc": acc, "tu_ngay": ngay, "gia": gia})
        if out:
            return out
    raise kho.LoiNhap("không đọc được dòng giá vốn nào — cần cột SKU / ASIN / Mã và cột COGS (giá vốn mỗi cái, USD)")


def nhap(data: bytes, ten_file: str, nguoi: str = "") -> dict:
    """File COGS Sellerboard tên dạng TENACC_Cost_of_Goods_Sold_… → chỉ thay giá của acc đó (tải lần lượt 3 acc không đè nhau).
    Tên file không có acc → thay cả danh sách."""
    ds = doc(data)
    acc_file = kho.acc_tu_ten(ten_file) or ""
    if acc_file:
        for x in ds:
            x["acc"] = x["acc"] or acc_file
    nghi_vnd = sum(1 for x in ds if x["gia"] >= 100)
    with kho._khoa, kho.ket_noi() as c:
        if acc_file:
            c.execute("DELETE FROM cogs WHERE lower(acc)=lower(?)", (acc_file,))
        else:
            c.execute("DELETE FROM cogs")
        c.executemany("INSERT OR REPLACE INTO cogs (loai, khoa, acc, tu_ngay, gia) VALUES (?,?,?,?,?)",
                      [(x["loai"], x["khoa"], x["acc"], x["tu_ngay"], x["gia"]) for x in ds])
        r = c.execute("SELECT v FROM cai_dat WHERE k='cogs_file'").fetchone()
        cu = kho.json.loads(r[0]) if r else {}
        if not isinstance(cu, dict) or "theo_acc" not in cu:
            cu = {"theo_acc": {}}
        cu["theo_acc"][acc_file or "tất cả"] = {"ten_file": ten_file, "luc": kho.bay_gio(), "nguoi": nguoi, "so_dong": len(ds)}
        if not acc_file:
            cu["theo_acc"] = {"tất cả": cu["theo_acc"]["tất cả"]}
        c.execute("INSERT OR REPLACE INTO cai_dat (k, v) VALUES ('cogs_file', ?)", (kho.json.dumps(cu, ensure_ascii=False),))
        c.execute("INSERT INTO tai_len (luc, nguoi, ten_file, loai, acc, tu, den, so_dong, ghi_chu) VALUES (?,?,?,?,?,?,?,?,?)",
                  (kho.bay_gio(), nguoi, ten_file, "cogs", acc_file or "tất cả", "", "", len(ds),
                   f"{nghi_vnd} dòng giá ≥ 100 — kiểm tra có phải VND" if nghi_vnd else ""))
    loai = {k: sum(1 for x in ds if x["loai"] == k) for k in ("sku", "asin", "ma")}
    return {"id": None, "loai": "Giá vốn (COGS)", "acc": acc_file or "tất cả acc", "tu": "", "den": "", "so_dong": len(ds),
            "trung": None, "thay": [], "theo": loai, "nghi_vnd": nghi_vnd}


class _Bang:
    """Tra COGS List cho 1 dòng Sellerboard."""
    def __init__(self, c, ma_cua: dict):
        self.d = {}
        for r in c.execute("SELECT * FROM cogs ORDER BY tu_ngay"):
            self.d.setdefault((r["loai"], r["khoa"]), []).append((r["acc"] or "", r["tu_ngay"] or "", r["gia"]))
        self.ma_cua = ma_cua  # (acc, asin) → Mã
        self.ma_ds = sorted({k for (l, k) in self.d if l == "ma"}, key=len, reverse=True)

    def _chon(self, ds, acc, ngay):
        hop = [x for x in ds if (not x[0] or x[0].lower() == acc.lower()) and (not x[1] or x[1] <= ngay)]
        return hop[-1][2] if hop else None

    def gia(self, acc, ngay, asin, sku):
        sku, asin = (sku or "").upper(), (asin or "").upper()
        for khoa in (("sku", sku), ("asin", asin), ("ma", (self.ma_cua.get((acc, asin)) or "").upper())):
            if khoa[1] and khoa in self.d:
                g = self._chon(self.d[khoa], acc, ngay)
                if g is not None:
                    return g, khoa[0]
        for m in self.ma_ds:  # SKU dạng BSV648-SW-1 → Mã BSV648
            if sku.startswith(m + "-") or sku == m:
                g = self._chon(self.d[("ma", m)], acc, ngay)
                if g is not None:
                    return g, "ma"
        return None, None


def so_sanh() -> dict:
    """Từng mẫu quản lý, mùa năm nay: COGS List vs COGS Sellerboard (mỗi cái), Lãi Sellerboard vs Lãi theo List."""
    nam = str(kho.NAM_NAY)
    with kho.ket_noi() as c:
        mau = {(r["acc"], r["asin"]): dict(r) for r in c.execute("SELECT acc, asin, ma, sku FROM mau")}
        tra = _Bang(c, {k: v["ma"] for k, v in mau.items()})
        co_list = c.execute("SELECT COUNT(*) FROM cogs").fetchone()[0]
        f = c.execute("SELECT v FROM cai_dat WHERE k='cogs_file'").fetchone()
        dong = c.execute("SELECT acc, ngay, asin, sku, units, loi_nhuan, cogs FROM sb WHERE ngay >= ?", (nam + "-01-01",)).fetchall()
    out = {}
    for r in dong:
        k = (r["acc"], r["asin"])
        if k not in mau:
            continue
        o = out.setdefault(k, {"acc": r["acc"], "asin": r["asin"], "ma": mau[k]["ma"], "sku": r["sku"] or mau[k]["sku"],
                               "units": 0, "lai_sb": 0.0, "units_co_cogs": 0, "cogs_sb": 0.0, "lai_sb_co_cogs": 0.0,
                               "lai_list": 0.0, "cogs_list": None, "khop_theo": None, "units_thieu_list": 0})
        u = int(r["units"] or 0)
        o["units"] += u
        o["lai_sb"] += r["loi_nhuan"] or 0
        g, theo = tra.gia(r["acc"], r["ngay"], r["asin"], r["sku"])
        if g is not None:
            o["cogs_list"], o["khop_theo"] = g, theo
        elif u:
            o["units_thieu_list"] += u
        if r["cogs"] is not None:  # dòng có Cost of Goods của Sellerboard (số âm)
            o["units_co_cogs"] += u
            o["cogs_sb"] += -(r["cogs"] or 0)
            o["lai_sb_co_cogs"] += r["loi_nhuan"] or 0
            if g is not None:
                # NetProfit đã trừ COGS Sellerboard (cột Cost of Goods là số âm): bỏ nó ra rồi trừ COGS theo List
                o["lai_list"] += (r["loi_nhuan"] or 0) - (r["cogs"] or 0) - u * g
    ds = []
    for o in out.values():
        o["cogs_sb_cai"] = round(o["cogs_sb"] / o["units_co_cogs"], 3) if o["units_co_cogs"] else None
        o["lech_cai"] = round(o["cogs_list"] - o["cogs_sb_cai"], 3) if o["cogs_list"] is not None and o["cogs_sb_cai"] is not None else None
        for x in ("lai_sb", "cogs_sb", "lai_sb_co_cogs", "lai_list"):
            o[x] = round(o[x], 2)
        o["chenh_lai"] = round(o["lai_list"] - o["lai_sb_co_cogs"], 2) if o["units_co_cogs"] and o["cogs_list"] is not None else None
        ds.append(o)
    ds.sort(key=lambda o: (o["acc"], -(abs(o["chenh_lai"]) if o["chenh_lai"] is not None else -1), o["ma"] or ""))
    tong = {}
    for o in ds:
        t = tong.setdefault(o["acc"], {"acc": o["acc"], "so_mau": 0, "co_list": 0, "units": 0, "units_co_cogs": 0,
                                        "lai_sb": 0.0, "lai_sb_co_cogs": 0.0, "lai_list": 0.0})
        t["so_mau"] += 1; t["co_list"] += o["cogs_list"] is not None; t["units"] += o["units"]; t["units_co_cogs"] += o["units_co_cogs"]
        t["lai_sb"] += o["lai_sb"]
        if o["chenh_lai"] is not None:
            t["lai_sb_co_cogs"] += o["lai_sb_co_cogs"]; t["lai_list"] += o["lai_list"]
    for t in tong.values():
        for x in ("lai_sb", "lai_sb_co_cogs", "lai_list"):
            t[x] = round(t[x], 2)
    fi = kho.json.loads(f[0]) if f else None
    if fi and "theo_acc" not in fi:  # bản lưu cũ (1 file)
        fi = {"theo_acc": {"tất cả": fi}}
    return {"co_list": co_list, "file": fi, "tong": list(tong.values()), "mau": ds}
