"""Giá bán từ thuộc tính purchasable_offer của Listings Items (SP-API), dạng:

    purchasable_offer[n].our_price[0].schedule[0].value_with_tax         → Your Price
    purchasable_offer[n].discounted_price[0].schedule[0].value_with_tax  → Sale price

Quy tắc: Sale price có giá trị > 0 (và đang trong thời gian chạy, nếu schedule có start_at/end_at) thì lấy Sale price;
còn lại lấy Your Price.

Chọn offer [n]: một listing có thể có nhiều offer (theo marketplace, theo audience ALL / B2B). Lấy offer của
marketplace US (ATVPDKIKX0DER), audience ALL (giá bán lẻ, không phải giá doanh nghiệp), tiền USD; thiếu trường nào thì
nới dần điều kiện đó."""
from __future__ import annotations

import json
from datetime import datetime, timezone

US = "ATVPDKIKX0DER"


def _so(x):
    try:
        v = float(x)
    except (TypeError, ValueError):
        return None
    return v if v == v else None  # bỏ NaN


def _dau(ds):
    return ds[0] if isinstance(ds, list) and ds else (ds if isinstance(ds, dict) else None)


def _thoi_diem(s):
    if not s:
        return None
    try:
        t = datetime.fromisoformat(str(s).replace("Z", "+00:00"))
        return t if t.tzinfo else t.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _gia_lich(muc, luc):
    """muc = our_price / discounted_price (list). Trả (giá, start, end) từ [0].schedule[0]; None nếu trống."""
    m = _dau(muc)
    if not m:
        return None
    lich = _dau(m.get("schedule")) or {}
    v = _so(lich.get("value_with_tax"))
    if v is None:
        return None
    return v, _thoi_diem(lich.get("start_at")), _thoi_diem(lich.get("end_at"))


def chon_offer(ds: list) -> dict | None:
    ds = [o for o in (ds or []) if isinstance(o, dict)]
    if not ds:
        return None
    diem = lambda o: (
        (o.get("marketplace_id") in (None, "", US)) * 4
        + (str(o.get("audience") or "ALL").upper() == "ALL") * 2
        + (str(o.get("currency") or "USD").upper() == "USD"))
    return max(ds, key=diem)  # max giữ offer đầu tiên khi bằng điểm


def gia_ban(purchasable_offer, luc: datetime | None = None) -> dict:
    """→ {gia, your_price, sale_price, loai: 'sale' | 'your' | None, sale_het_han: bool}"""
    if isinstance(purchasable_offer, str):
        try:
            purchasable_offer = json.loads(purchasable_offer)
        except ValueError:
            purchasable_offer = None
    if isinstance(purchasable_offer, dict):  # truyền cả attributes thay vì attributes.purchasable_offer
        purchasable_offer = purchasable_offer.get("purchasable_offer", [purchasable_offer])
    luc = luc or datetime.now(timezone.utc)
    o = chon_offer(purchasable_offer)
    out = {"gia": None, "your_price": None, "sale_price": None, "loai": None, "sale_het_han": False}
    if not o:
        return out
    our, sale = _gia_lich(o.get("our_price"), luc), _gia_lich(o.get("discounted_price"), luc)
    out["your_price"] = our[0] if our else None
    if sale and sale[0] > 0:
        out["sale_price"] = sale[0]
        _, a, b = sale
        if (a and luc < a) or (b and luc > b):
            out["sale_het_han"] = True  # có Sale price nhưng chưa tới / đã hết thời gian chạy
        else:
            out["gia"], out["loai"] = sale[0], "sale"
            return out
    if our and our[0] > 0:
        out["gia"], out["loai"] = our[0], "your"
    return out
