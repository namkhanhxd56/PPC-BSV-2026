"""Đồng bộ sale + ads theo ngày từ Postgres BOHcom vào kho SQLite (bảng pg_*), mỗi ngày lúc 16:30 giờ VN.

- Kéo lại cả mùa (01/11 → hôm qua) mỗi lần: Amazon còn sửa số ads vài ngày sau (attribution 7 ngày).
- Chỉ ĐỌC Postgres. Lãi + sessions vẫn lấy từ file Sellerboard Dashboard (người dùng tải).
- Đồng bộ lỗi thì giữ nguyên số lần trước, ghi lỗi vào cai_dat 'pg_dong_bo'.
"""
from __future__ import annotations

import datetime as dt
import json
import threading
import time

import gia_ban
import kho
import nguon_pg

TU_NGAY = "2026-11-01"
HET_MUA = "2026-12-31"
GIO = (16, 30)
HOM_NAY_PHUT = 15  # kéo riêng ngày hôm nay (giờ LA) mỗi 15 phút: đơn hàng + ads của 1 ngày, nhẹ
_khoa = threading.Lock()


def _vn() -> dt.datetime:
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).replace(tzinfo=None)


def hom_nay_la() -> str:
    return nguon_pg.hom_nay_la()


def trang_thai() -> dict:
    with kho.ket_noi() as c:
        r = c.execute("SELECT v FROM cai_dat WHERE k='pg_dong_bo'").fetchone()
    return json.loads(r[0]) if r else {}


def _ghi_trang_thai(tt: dict) -> None:
    with kho.ket_noi() as c:
        c.execute("INSERT OR REPLACE INTO cai_dat (k, v) VALUES ('pg_dong_bo', ?)", (json.dumps(tt, ensure_ascii=False),))


def dong_bo(ly_do: str = "tay") -> dict:
    """Kéo sale + ads từ TU_NGAY tới hôm qua cho mọi acc đang quản lý có trên Postgres."""
    if not nguon_pg.bat():
        return {"ok": False, "loi": "chưa nối Postgres (thiếu SALES_DB_URL)"}
    if not _khoa.acquire(blocking=False):
        return {"ok": False, "loi": "đang đồng bộ, đợi chút"}
    try:
        bat_dau = time.time()
        den = hom_nay_la()  # tới hôm nay giờ LA (ngày Amazon US) — ngày đang chạy là số dở, lần đồng bộ sau tự cập nhật
        pg = nguon_pg.du_lieu(ep=True)
        if not pg:
            raise RuntimeError(nguon_pg._dem.get("loi") or "không đọc được danh sách account")
        id_theo_ten = {k.lower(): v for k, v in pg["id"].items()}
        with kho.ket_noi() as c:
            mau = [(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau")]
        accs = sorted({a for a, _ in mau})
        ket_qua, loi = {}, {}
        for acc in accs:
            acc_id = id_theo_ten.get(acc.lower())
            if not acc_id:
                loi[acc] = "không có trên Postgres"
                continue
            asins = sorted({s.upper() for a, s in mau if a == acc})
            try:
                d = nguon_pg.sale_ads(acc_id, TU_NGAY, den, asins)
            except Exception as e:
                loi[acc] = str(e)[:300]
                continue
            n = lambda x: str(x)[:10]
            with kho._khoa, kho.ket_noi() as c:
                for b in ("pg_sale", "pg_ads", "pg_acc"):
                    c.execute(f"DELETE FROM {b} WHERE acc=? AND ngay BETWEEN ? AND ?", (acc, TU_NGAY, den))
                c.executemany("INSERT OR REPLACE INTO pg_sale VALUES (?,?,?,?,?,?)",
                              [(acc, n(r["ngay"]), r["asin"], float(r["sales"]), int(r["units"]), int(r["orders"])) for r in d["sale"]])
                c.executemany("INSERT OR REPLACE INTO pg_ads VALUES (?,?,?,?,?,?,?,?,?,?)",
                              [(acc, n(r["ngay"]), r["asin"], r["loai"] or "", int(r["impressions"]), int(r["clicks"]),
                                float(r["spend"]), float(r["sales"]), int(r["orders"]), int(r["units"])) for r in d["ads"]])
                tong = {}
                for r in d["acc_sale"]:
                    tong.setdefault(n(r["ngay"]), {})["sale"] = r
                for r in d["acc_ads"]:
                    tong.setdefault(n(r["ngay"]), {})["ads"] = r
                c.executemany("INSERT OR REPLACE INTO pg_acc VALUES (?,?,?,?,?,?,?,?)", [
                    (acc, ng, float(x.get("sale", {}).get("sales", 0)), int(x.get("sale", {}).get("units", 0)),
                     float(x.get("ads", {}).get("sales", 0)), float(x.get("ads", {}).get("spend", 0)),
                     int(x.get("ads", {}).get("clicks", 0)), int(x.get("ads", {}).get("orders", 0)))
                    for ng, x in tong.items()])
                c.execute("INSERT OR REPLACE INTO pg_pham_vi VALUES (?,?,?)", (acc, TU_NGAY, den))
            ket_qua[acc] = {"dong_sale": len(d["sale"]), "dong_ads": len(d["ads"]), "ngay_acc": len(tong)}
            ket_qua[acc]["ton_ngay"] = _keo_ton_ngay(acc, acc_id, asins, "2026-10-25")
            # Đơn từng dòng (giá thật + đơn pending chưa có giá). Lỗi ở đây không làm hỏng phần sale/ads đã lấy.
            try:
                don = nguon_pg.don_hang(acc_id, TU_NGAY, den, asins)
                with kho._khoa, kho.ket_noi() as c:
                    c.execute("DELETE FROM pg_don WHERE acc=? AND ngay BETWEEN ? AND ?", (acc, TU_NGAY, den))
                    c.executemany("INSERT OR REPLACE INTO pg_don VALUES (?,?,?,?,?,?,?)",
                                  [(acc, n(r["ngay"]), r["asin"], r["trang_thai"] or "", int(r["so_luong"]), float(r["tien"]),
                                    int(r["sl_co_gia"])) for r in don])
                ket_qua[acc]["dong_don"] = len(don)
                ket_qua[acc]["cai_chua_gia"] = sum(int(r["so_luong"]) - int(r["sl_co_gia"]) for r in don
                                                   if "cancel" not in (r["trang_thai"] or "").lower())
            except Exception as e:
                loi[acc + " (đơn)"] = str(e)[:200]
        # Tổng ornament TOÀN BỘ store (mọi account US) cho mục "Toàn bộ store" ở tab Dự báo
        try:
            tong = nguon_pg.tong_ornament(TU_NGAY, den)
            with kho._khoa, kho.ket_noi() as c:
                c.execute("DELETE FROM pg_tong WHERE ngay BETWEEN ? AND ?", (TU_NGAY, den))
                c.executemany("INSERT OR REPLACE INTO pg_tong VALUES (?,?,?,?,?,?)",
                              [(r["ngay"], r["store"], r["sales"], r["units"], r["ads"], r["ads_sales"]) for r in tong])
            ket_qua["Toàn bộ store"] = {"dong": len(tong), "store": len({r["store"] for r in tong})}
        except Exception as e:
            loi["Toàn bộ store"] = str(e)[:200]
        # Store không có trên Postgres (vd SEAVEN): lấy số theo ngày từ Google Sheet của người quản lý (ước tính)
        thieu = {a for a, e in loi.items() if e == "không có trên Postgres"}
        if thieu:
            try:
                import json as _j, nguoi_ql
                with kho.ket_noi() as c:
                    r_ = c.execute("SELECT v FROM cai_dat WHERE k='sheet_nguoi'").fetchone()
                for nguoi, link in (_j.loads(r_[0]) if r_ else {}).items():
                    sl = nguoi_ql.so_lieu_sheet(link)
                    for acc_s, ds in (sl.get("accs") or {}).items():
                        acc = next((a for a in thieu if a.lower() == acc_s.lower()), None)
                        if not acc:
                            continue
                        ghi_sheet(acc, ds, sl["den"])
                        ket_qua[acc] = {"nguon": f"sheet {nguoi}", "dong_sale": len(ds), "den": sl["den"]}
                        loi.pop(acc, None)
            except Exception as e:
                loi["sheet"] = str(e)[:200]
        tt = {"luc": kho.bay_gio(), "ly_do": ly_do, "tu": TU_NGAY, "den": den, "ket_qua": ket_qua, "loi": loi,
              "giay": round(time.time() - bat_dau, 1), "ok": bool(ket_qua)}
        _ghi_trang_thai(tt)
        return tt
    except Exception as e:
        tt = {**trang_thai(), "luc_loi": kho.bay_gio(), "loi_chung": nguon_pg._chan_doan(str(e))[:400], "ok": False}
        _ghi_trang_thai(tt)
        return tt
    finally:
        _khoa.release()


def _keo_gia(acc: str, acc_id: str, asins: list[str]) -> dict:
    """Giá listing mới nhất từng ASIN (ListingVersion) → pg_gia. Lỗi (vd chưa có quyền đọc ListingVersion) không làm
    hỏng phần sale/ads: trả {'loi': ...} và giữ giá lần trước."""
    try:
        rows = nguon_pg.gia_listing(acc_id, asins)
    except Exception as e:
        rows, loi_listing = None, nguon_pg._chan_doan(str(e))[:300]
    else:
        loi_listing = None
    try:
        don = {r["asin"]: r for r in nguon_pg.gia_don_moi(acc_id, asins)}
    except Exception as e:
        don = None
    if rows is None and don is None:
        return {"loi": loi_listing}
    rows = rows or []
    chon = {}  # 1 ASIN có thể có nhiều SKU: ưu tiên SKU có giá, rồi bản chụp mới nhất
    for r in rows:
        g = gia_ban.gia_ban(r["po"])
        luc = r["luc"].isoformat() if hasattr(r["luc"], "isoformat") else str(r["luc"] or "")
        diem = (g["gia"] is not None, luc)
        if r["asin"] not in chon or diem > chon[r["asin"]][0]:
            chon[r["asin"]] = (diem, g, luc)
    bay = kho.bay_gio()
    rong = {"gia": None, "your_price": None, "sale_price": None, "loai": None, "sale_het_han": False}
    ds = []
    for a in sorted(set(chon) | set(don or {})):
        _, g, luc = chon.get(a, (None, rong, ""))
        d = (don or {}).get(a)
        ds.append((acc, a, g["gia"], g["your_price"], g["sale_price"], g["loai"], int(g["sale_het_han"]), luc, bay,
                   round(float(d["gia"]), 2) if d else None, (d["luc"] if d else None)))
    with kho._khoa, kho.ket_noi() as c:
        if don is None:  # lỗi đọc đơn: giữ giá đơn lần trước
            cu = {r["asin"]: (r["don_gia"], r["don_luc"]) for r in c.execute("SELECT asin, don_gia, don_luc FROM pg_gia WHERE acc=?", (acc,))}
            ds = [x[:9] + cu.get(x[1], (None, None)) for x in ds]
        if rows == [] and loi_listing:  # lỗi đọc listing: giữ giá listing lần trước
            cu = {r["asin"]: tuple(r)[2:8] for r in c.execute("SELECT asin, acc, gia, your_price, sale_price, loai, sale_het_han, luc_chup FROM pg_gia WHERE acc=?", (acc,))}
            ds = [(x[0], x[1]) + (cu[x[1]] if x[1] in cu else x[2:8]) + x[8:] for x in ds]
        c.executemany("INSERT OR REPLACE INTO pg_gia (acc, asin, gia, your_price, sale_price, loai, sale_het_han, luc_chup, luc_keo, don_gia, don_luc) VALUES (?,?,?,?,?,?,?,?,?,?,?)", ds)
    return {"so_asin": len(ds), "co_gia_listing": sum(1 for x in ds if x[2] is not None), "sale": sum(1 for x in ds if x[5] == "sale"),
            "co_gia_don": sum(1 for x in ds if x[9] is not None), "loi_listing": loi_listing, "loi_don": None if don is not None else "không đọc được đơn"}


def _keo_ton_ngay(acc: str, acc_id: str, asins: list[str], tu: str) -> dict:
    """Tồn theo ngày từ tu đến nay → pg_ton_ngay (thay các ngày đó). Lỗi thì giữ số cũ."""
    try:
        rows = nguon_pg.ton_ngay(acc_id, asins, tu)
    except Exception as e:
        return {"loi": nguon_pg._chan_doan(str(e))[:300]}
    with kho._khoa, kho.ket_noi() as c:
        c.execute("DELETE FROM pg_ton_ngay WHERE acc=? AND ngay>=?", (acc, tu))
        c.executemany("INSERT OR REPLACE INTO pg_ton_ngay VALUES (?,?,?,?,?,?)",
                      [(acc, str(r["ngay"])[:10], r["asin"], int(r["onhand"]), int(r["reserved"]), int(r["inbound"])) for r in rows])
    return {"dong": len(rows)}


def tai_lai_gia(acc: str, asin: str) -> dict:
    """Nút ↻ ở cột Giá: kéo ngay giá listing của 1 ASIN từ Postgres (ListingVersion), không chờ vòng 15 phút."""
    asin = (asin or "").strip().upper()
    if acc not in kho.ACCS or not asin.startswith("B0"):
        raise kho.LoiNhap("acc / ASIN không hợp lệ")
    if not nguon_pg.bat():
        raise kho.LoiNhap("chưa nối Postgres (thiếu SALES_DB_URL)")
    pg = nguon_pg.du_lieu() or {}
    acc_id = {k.lower(): v for k, v in (pg.get("id") or {}).items()}.get(acc.lower())
    if not acc_id:
        raise kho.LoiNhap(f"không thấy account {acc} trong Postgres")
    kq = _keo_gia(acc, acc_id, [asin])
    if kq.get("loi"):
        raise kho.LoiNhap("không đọc được giá listing: " + kq["loi"])
    with kho.ket_noi() as c:
        g = kho.gia_hien_tai(c).get((acc, asin))
    if not g:
        raise kho.LoiNhap("chưa có bản listing, đơn hay ngày bán nào có giá cho ASIN này")
    return {"gia": round(g[0], 2), "gia_ngay": g[1], "gia_nguon": g[2], "gia_ct": g[3]}


def dong_bo_hom_nay(ly_do: str = "tay") -> dict:
    """Chỉ kéo NGÀY HÔM NAY (giờ LA = ngày Amazon US) cho mọi acc quản lý: SkuDailySales + ads + từng đơn.
    Thay đúng các dòng của ngày đó trong pg_*; ngày khác giữ nguyên. Số của ngày đang chạy là số tạm."""
    if not nguon_pg.bat():
        return {"ok": False, "loi": "chưa nối Postgres (thiếu SALES_DB_URL)"}
    if not _khoa.acquire(blocking=False):
        return {"ok": False, "loi": "đang đồng bộ, đợi chút"}
    try:
        bat_dau = time.time()
        ngay = hom_nay_la()
        pg = nguon_pg.du_lieu() or {}
        if not pg.get("id"):
            raise RuntimeError(nguon_pg._dem.get("loi") or "không đọc được danh sách account")
        id_theo_ten = {k.lower(): v for k, v in pg["id"].items()}
        with kho.ket_noi() as c:
            mau = [(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau")]
        ket_qua, loi = {}, {}
        for acc in sorted({a for a, _ in mau}):
            acc_id = id_theo_ten.get(acc.lower())
            if not acc_id:
                continue
            asins = sorted({s.upper() for a, s in mau if a == acc})
            try:
                d = nguon_pg.sale_ads(acc_id, ngay, ngay, asins)
                don = nguon_pg.don_hang(acc_id, ngay, ngay, asins)
            except Exception as e:
                loi[acc] = str(e)[:300]
                continue
            sa = d["acc_sale"][0] if d["acc_sale"] else {}
            ad = d["acc_ads"][0] if d["acc_ads"] else {}
            with kho._khoa, kho.ket_noi() as c:
                for b in ("pg_sale", "pg_ads", "pg_acc", "pg_don"):
                    c.execute(f"DELETE FROM {b} WHERE acc=? AND ngay=?", (acc, ngay))
                c.executemany("INSERT OR REPLACE INTO pg_sale VALUES (?,?,?,?,?,?)",
                              [(acc, ngay, r["asin"], float(r["sales"]), int(r["units"]), int(r["orders"])) for r in d["sale"]])
                c.executemany("INSERT OR REPLACE INTO pg_ads VALUES (?,?,?,?,?,?,?,?,?,?)",
                              [(acc, ngay, r["asin"], r["loai"] or "", int(r["impressions"]), int(r["clicks"]),
                                float(r["spend"]), float(r["sales"]), int(r["orders"]), int(r["units"])) for r in d["ads"]])
                if sa or ad:
                    c.execute("INSERT OR REPLACE INTO pg_acc VALUES (?,?,?,?,?,?,?,?)",
                              (acc, ngay, float(sa.get("sales", 0)), int(sa.get("units", 0)), float(ad.get("sales", 0)),
                               float(ad.get("spend", 0)), int(ad.get("clicks", 0)), int(ad.get("orders", 0))))
                c.executemany("INSERT OR REPLACE INTO pg_don VALUES (?,?,?,?,?,?,?)",
                              [(acc, ngay, r["asin"], r["trang_thai"] or "", int(r["so_luong"]), float(r["tien"]), int(r["sl_co_gia"]))
                               for r in don])
                r_ = c.execute("SELECT tu, den FROM pg_pham_vi WHERE acc=?", (acc,)).fetchone()
                if not r_ or (r_[1] or "") < ngay:
                    c.execute("INSERT OR REPLACE INTO pg_pham_vi VALUES (?,?,?)", (acc, (r_[0] if r_ else TU_NGAY), ngay))
            gia_kq = _keo_gia(acc, acc_id, asins)
            with kho.ket_noi() as c:  # lần đầu (chưa có tồn theo ngày của acc) thì kéo cả mùa, sau đó chỉ 3 ngày gần nhất
                co_ton = c.execute("SELECT 1 FROM pg_ton_ngay WHERE acc=? LIMIT 1", (acc,)).fetchone()
            ton_kq = _keo_ton_ngay(acc, acc_id, asins, (dt.date.fromisoformat(ngay) - dt.timedelta(days=3)).isoformat() if co_ton else "2026-10-25")
            khong_huy = [r for r in don if "cancel" not in (r["trang_thai"] or "").lower()]
            ket_qua[acc] = {"units_don": sum(int(r["so_luong"]) for r in khong_huy), "tien_don": round(sum(float(r["tien"]) for r in khong_huy), 2),
                            "ads": round(sum(float(r["spend"]) for r in d["ads"]), 2), "dong_sale": len(d["sale"]), "gia": gia_kq, "ton_ngay": ton_kq}
        tt = {"luc": kho.bay_gio(), "ly_do": ly_do, "ngay": ngay, "ket_qua": ket_qua, "loi": loi,
              "giay": round(time.time() - bat_dau, 1), "ok": bool(ket_qua)}
    except Exception as e:
        tt = {"luc": kho.bay_gio(), "ly_do": ly_do, "ok": False, "loi_chung": nguon_pg._chan_doan(str(e))[:400]}
    finally:
        _khoa.release()
    with kho.ket_noi() as c:
        c.execute("INSERT OR REPLACE INTO cai_dat (k, v) VALUES ('pg_hom_nay', ?)", (json.dumps(tt, ensure_ascii=False),))
    return tt


def ghi_sheet(acc: str, ds: list, den: str) -> None:
    """Ghi số theo ngày đọc từ sheet vào cùng các bảng pg_* (tool gộp như số API: ngày có file Sellerboard thì dùng file)."""
    tong = {}
    with kho._khoa, kho.ket_noi() as c:
        for b in ("pg_sale", "pg_ads", "pg_acc", "pg_don"):
            c.execute(f"DELETE FROM {b} WHERE acc=?", (acc,))
        c.executemany("INSERT OR REPLACE INTO pg_sale VALUES (?,?,?,?,?,?)",
                      [(acc, r["ngay"], r["asin"], r["sales"], r["units"], r["units"]) for r in ds if r["units"]])
        c.executemany("INSERT OR REPLACE INTO pg_ads VALUES (?,?,?,?,?,?,?,?,?,?)",
                      [(acc, r["ngay"], r["asin"], "SPONSORED_PRODUCTS", 0, 0, r["ads"], r["sales_ppc"], r["units_ppc"], r["units_ppc"])
                       for r in ds if r["ads"] or r["sales_ppc"]])
        for r in ds:
            t = tong.setdefault(r["ngay"], [0.0, 0, 0.0, 0.0, 0])
            t[0] += r["sales"]; t[1] += r["units"]; t[2] += r["sales_ppc"]; t[3] += r["ads"]; t[4] += r["units_ppc"]
        c.executemany("INSERT OR REPLACE INTO pg_acc VALUES (?,?,?,?,?,?,?,?)",
                      [(acc, d, t[0], t[1], t[2], t[3], 0, t[4]) for d, t in tong.items()])
        c.execute("INSERT OR REPLACE INTO pg_pham_vi VALUES (?,?,?)", (acc, TU_NGAY, den))


def _can_chay(bay: dt.datetime) -> bool:
    """Đã qua 16:30 hôm nay mà lần đồng bộ thành công gần nhất trước mốc đó → chạy. Chưa từng chạy → chạy ngay."""
    # Dừng lấy dữ liệu sau 31/12/2026: lần tự động cuối là 16:30 ngày 01/01/2027 (giờ VN) để chốt đủ số ngày 31/12.
    if nguon_pg.hom_nay_la(False) > "2027-01-01":
        return False
    tt = trang_thai()
    luc = tt.get("luc")
    if not luc:
        return True
    moc = bay.replace(hour=GIO[0], minute=GIO[1], second=0, microsecond=0)
    if bay < moc:
        moc -= dt.timedelta(days=1)
    return luc < moc.isoformat(timespec="seconds")


def chay_nen() -> None:
    """Luồng nền: mỗi phút xem có tới giờ đồng bộ chưa. Lỗi thì 30 phút sau thử lại."""
    if not nguon_pg.bat():
        print("  sale/ads: chưa nối Postgres — dùng file Sellerboard như cũ")
        return
    def vong():
        thu_lai = 0.0
        lan_hom_nay = 0.0
        while True:
            # Ngày hôm nay: mỗi HOM_NAY_PHUT phút (sau lần đồng bộ cả mùa), dừng sau mùa
            try:
                if time.time() - lan_hom_nay >= HOM_NAY_PHUT * 60 and not nguon_pg.het_mua() and trang_thai().get("luc"):
                    lan_hom_nay = time.time()
                    kq = dong_bo_hom_nay(f"tự động mỗi {HOM_NAY_PHUT} phút")
                    if not kq.get("ok"):
                        print("  sale/ads hôm nay: lỗi —", kq.get("loi_chung") or kq.get("loi"))
            except Exception as e:
                print("  sale/ads hôm nay: lỗi luồng —", e)
            try:
                if time.time() >= thu_lai and _can_chay(_vn()):
                    kq = dong_bo("tự động 16:30" if _vn().hour * 60 + _vn().minute >= GIO[0] * 60 + GIO[1] else "tự động khi khởi động")
                    print("  sale/ads: đồng bộ Postgres —", {k: kq.get(k) for k in ("ok", "den", "ket_qua", "loi", "loi_chung", "giay")})
                    if not kq.get("ok"):
                        thu_lai = time.time() + 1800
            except Exception as e:
                print("  sale/ads: lỗi luồng đồng bộ —", e)
                thu_lai = time.time() + 1800
            time.sleep(60)
    threading.Thread(target=vong, daemon=True).start()


def so_sanh() -> dict:
    """So từng acc × ngày: số Sellerboard (file) vs Postgres, chỉ các mẫu đang quản lý."""
    with kho.ket_noi() as c:
        sb = {(r[0], r[1]): r[2:] for r in c.execute(
            "SELECT s.acc, s.ngay, SUM(s.sales), SUM(s.units), SUM(s.ads), SUM(s.sales_ppc), SUM(s.units_ppc) "
            "FROM sb s JOIN mau m ON m.acc=s.acc AND m.asin=s.asin WHERE s.ngay >= ? GROUP BY 1, 2", (TU_NGAY,))}
        ps = {(r[0], r[1]): r[2:] for r in c.execute(
            "SELECT acc, ngay, SUM(sales), SUM(units) FROM pg_sale GROUP BY 1, 2")}
        pa = {(r[0], r[1]): r[2:] for r in c.execute(
            "SELECT acc, ngay, SUM(spend), SUM(sales), SUM(units) FROM pg_ads GROUP BY 1, 2")}
    out = []
    for k in sorted(set(sb) | set(ps) | set(pa), key=lambda x: (x[0], x[1])):
        s = sb.get(k, (None,) * 5); p = ps.get(k, (0, 0)); a = pa.get(k, (0, 0, 0))
        out.append({"acc": k[0], "ngay": k[1],
                    "sb": {"sales": s[0], "units": s[1], "ads": s[2], "sales_ppc": s[3], "units_ppc": s[4]},
                    "pg": {"sales": round(p[0], 2), "units": p[1], "ads": round(a[0], 2), "sales_ppc": round(a[1], 2), "units_ppc": a[2]}})
    return {"trang_thai": trang_thai(), "ngay": out}
