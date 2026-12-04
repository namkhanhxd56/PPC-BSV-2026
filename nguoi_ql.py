"""Nhiều người quản lý: mỗi mẫu có cột `nguoi` (mặc định Nguyễn Khánh — danh sách gốc từ Sheet1 sheet PPC).
Người khác (vd Quang Anh) đưa mã vào bằng LINK Google Sheet của họ: tool đọc bảng, tự nhận cột theo tiêu đề
(Acc / ASIN / Mã nội bộ / SKU / Niche / Chạy ads / Ảnh), gắn người quản lý, tự thêm store mới vào danh sách acc.
Nhập lại cùng người → thay các mẫu lấy từ sheet của người đó; mẫu thêm tay và mẫu đã xoá trên tool giữ nguyên.
"""
from __future__ import annotations

import csv
import io
import json
import re
import urllib.request

import kho

NGUOI_GOC = "Nguyễn Khánh"

_COT = {
    "acc": ("acc", "account", "store", "tài khoản", "tai khoan", "shop"),
    "asin": ("asin",),
    "ma": ("mã nội bộ", "ma noi bo", "mã", "ma", "mã sp", "mã sản phẩm", "code", "mã mẫu", "sku nội bộ"),
    "sku": ("sku", "seller sku", "msku"),
    "niche": ("niche", "ngách", "ngach"),
    "chay_ads": ("chạy ads", "chay ads", "ads"),
    "ghi_chu": ("ghi chú", "ghi chu", "note", "tên mẫu", "ten mau", "tên sản phẩm"),
    "anh": ("ảnh", "anh", "hình", "hinh", "image", "ảnh mẫu", "ảnh main"),
}


def _tach_link(link: str) -> tuple[str, str]:
    m = re.search(r"/spreadsheets/d/([A-Za-z0-9_-]{20,})", link or "")
    if not m:
        raise kho.LoiNhap("link không phải Google Sheet (cần dạng https://docs.google.com/spreadsheets/d/…)")
    g = re.search(r"[#?&]gid=(\d+)", link)
    return m.group(1), g.group(1) if g else "0"


def _tai(url: str, timeout=90) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        return urllib.request.urlopen(req, timeout=timeout).read()
    except Exception as e:
        raise kho.LoiNhap(f"không mở được sheet — kiểm tra sheet đã chia sẻ 'Bất kỳ ai có đường liên kết' chưa ({e})")


def _cot_chu(i: int) -> str:
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def _anh_link_theo_asin(xlsx: bytes) -> dict[str, str]:
    """Mọi tab (kể cả tab ẩn): cột có tiêu đề chứa image/ảnh mà giá trị là link http → {ASIN: link}.
    Vd sheet Seaven: tab CONTENT_SV, cột main_image_url (Cloudinary)."""
    out = {}
    try:
        import bang
        for _ten, rows in bang.doc_bang(xlsx):
            for i, r in enumerate(rows[:5]):
                h = [kho._norm(x) for x in r]
                if "asin" not in h:
                    continue
                ca = h.index("asin")
                cots = [j for j, x in enumerate(h) if ("image" in x or "ảnh" in x or "anh" == x) and j != ca]
                for rr in rows[i + 1:]:
                    a = rr[ca].strip().upper() if ca < len(rr) else ""
                    if not re.fullmatch(r"B0[A-Z0-9]{8}", a) or a in out:
                        continue
                    for j in cots:
                        v = rr[j].strip() if j < len(rr) else ""
                        if v.startswith("http"):
                            out[a] = v
                            break
                break
    except Exception as e:
        print("  ảnh link theo ASIN: không đọc được —", e)
    return out


def _anh_xlsx(xlsx: bytes, asin_dau: str, cot: str) -> dict[int, str]:
    """ID ảnh Drive trong công thức =IMAGE(...) ở cột `cot` của tab chứa ASIN đầu tiên của danh sách
    (sheetId trong xlsx là số thứ tự tab, không phải gid trên link). Lỗi thì trả rỗng."""
    try:
        import html as _h, zipfile as _z
        z = _z.ZipFile(io.BytesIO(xlsx))
        ss = re.findall(r"<si>(.*?)</si>", z.read("xl/sharedStrings.xml").decode("utf-8", "replace"), re.S)
        idx = next((str(i) for i, x in enumerate(ss) if re.sub(r"<[^>]+>", "", x).strip() == asin_dau), None)
        xml = None
        for n in z.namelist():
            if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"):
                t = z.read(n).decode("utf-8", "replace")
                if idx and re.search(r'<c r="[A-Z]+\d+"[^>]*t="s"[^>]*><v>' + idx + "</v>", t):
                    xml = t
                    break
        if xml is None:
            return {}
        out = {}
        for cm in re.finditer(r'<c r="' + cot + r'(\d+)"[^>]*>(.*?)</c>', xml, re.S):
            f = re.search(r"<f[^>]*>(.*?)</f>", cm.group(2), re.S)
            k = f and re.search(r"(?:[?&]id=|/d/)([A-Za-z0-9_-]{20,})", _h.unescape(f.group(1)))
            if k:
                out[int(cm.group(1))] = k.group(1)
        return out
    except Exception as e:
        print("  ảnh sheet người QL: không đọc được —", e)
        return {}


def doc_sheet(link: str) -> list[dict]:
    sid, gid = _tach_link(link)
    rows = list(csv.reader(io.StringIO(_tai(f"https://docs.google.com/spreadsheets/d/{sid}/export?format=csv&gid={gid}").decode("utf-8"))))
    hd, ci = None, {}
    for i, r in enumerate(rows[:10]):
        h = [kho._norm(x) for x in r]
        if "asin" in h:
            hd = i
            for k, ten in _COT.items():
                ci[k] = next((h.index(t) for t in ten if t in h), None)
            break
    if hd is None:  # không có dòng tiêu đề → bố cục Sheet1 PPC (B=Mã, D=Acc, E=ASIN, F=SKU, K=Niche, P=Chạy ads, H=Ảnh)
        hd, ci = 0, {"ma": 1, "ghi_chu": 2, "acc": 3, "asin": 4, "sku": 5, "anh": 7, "niche": 10, "chay_ads": 15}
    if ci.get("acc") is None:
        raise kho.LoiNhap("sheet không có cột Acc / Account / Store")
    xlsx = _tai(f"https://docs.google.com/spreadsheets/d/{sid}/export?format=xlsx", 180)
    asin_dau = next((r[ci["asin"]].strip().upper() for r in rows[hd + 1:] if ci["asin"] < len(r) and r[ci["asin"]].strip().upper().startswith("B0")), "")
    anh = _anh_xlsx(xlsx, asin_dau, _cot_chu(ci["anh"])) if ci.get("anh") is not None else {}
    link_anh = _anh_link_theo_asin(xlsx)
    out = []
    for i, r in enumerate(rows[hd + 1:], start=hd + 2):
        get = lambda k: (r[ci[k]].strip() if ci.get(k) is not None and ci[k] < len(r) else "")
        asin, acc = get("asin").upper(), re.sub(r"\s+", " ", get("acc"))
        if not re.fullmatch(r"B0[A-Z0-9]{8}", asin):
            continue
        a_ = get("anh")
        id_anh = anh.get(i) or ((re.search(r"(?:[?&]id=|/d/)([A-Za-z0-9_-]{20,})", a_) or [None, ""])[1] if a_ else "") \
            or (a_ if a_.startswith("http") else "") or link_anh.get(asin, "")
        out.append({"acc": acc, "asin": asin, "ma": get("ma"), "sku": get("sku"), "niche": get("niche"),
                    "chay_ads": get("chay_ads"), "ghi_chu": get("ghi_chu"), "anh": id_anh})
    # Dòng bỏ trống Acc → gán store phổ biến nhất trong sheet (sheet của 1 dự án thường chỉ 1 store)
    from collections import Counter
    pho_bien = Counter(x["acc"] for x in out if x["acc"]).most_common(1)
    for x in out:
        if not x["acc"] and pho_bien:
            x["acc"] = pho_bien[0][0]
    out = [x for x in out if x["acc"]]
    if not out:
        raise kho.LoiNhap("sheet không có dòng nào có Acc + ASIN dạng B0…")
    return out


def nhap(link: str, nguoi: str) -> dict:
    nguoi = re.sub(r"\s+", " ", str(nguoi or "")).strip()[:40]
    if not nguoi:
        raise kho.LoiNhap("thiếu tên người quản lý")
    ds = doc_sheet(link)
    them_acc = []
    for a in sorted({x["acc"] for x in ds}):
        if a not in kho.ACCS:
            ten = kho.them_acc(a)
            them_acc.append(ten)
    accs = {a.lower(): a for a in kho.ds_acc()}
    with kho._khoa, kho.ket_noi() as c:
        xoa = {(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau_xoa")}
        cua_nguoi_khac = {(r["acc"], r["asin"]): r["nguoi"] for r in c.execute("SELECT acc, asin, nguoi FROM mau WHERE nguoi<>?", (nguoi,))}
        giu, trung = [], []
        for x in ds:
            acc = accs.get(x["acc"].lower(), x["acc"])
            k = (acc, x["asin"])
            if k in xoa:
                continue
            if k in cua_nguoi_khac:
                trung.append(f"{x['asin']} ({acc}) đang thuộc {cua_nguoi_khac[k]}")
                continue
            giu.append((acc, x["asin"], x["ma"], x["sku"], x["niche"], x["chay_ads"], x["ghi_chu"], x["anh"], nguoi))
        c.execute("DELETE FROM mau WHERE nguoi=? AND COALESCE(them_tay, 0)=0", (nguoi,))
        c.executemany("INSERT OR REPLACE INTO mau (acc, asin, ma, sku, niche, chay_ads, ghi_chu, anh, them_tay, nguoi) "
                      "VALUES (?,?,?,?,?,?,?,?,0,?)", giu)
        r = c.execute("SELECT v FROM cai_dat WHERE k='sheet_nguoi'").fetchone()
        links = json.loads(r[0]) if r else {}
        links[nguoi] = link
        c.execute("INSERT OR REPLACE INTO cai_dat VALUES ('sheet_nguoi', ?)", (json.dumps(links, ensure_ascii=False),))
        tong = c.execute("SELECT COUNT(*) FROM mau WHERE nguoi=?", (nguoi,)).fetchone()[0]
    # Kéo luôn số theo ngày (store không có trên API thì lấy từ sheet) — chạy ngầm
    import threading, dong_bo
    threading.Thread(target=lambda: dong_bo.dong_bo("sau khi nhập sheet " + nguoi), daemon=True).start()
    return {"nguoi": nguoi, "so_mau": tong, "tu_sheet": len(giu), "acc_moi": them_acc, "trung_nguoi_khac": trung[:20],
            "co_anh": sum(1 for g in giu if g[7])}


# ---------------------------------------------------------------- kế hoạch bán theo ngày
# Tab "Tracking Kế hoạch bán theo ngày": hàng 2 = ngày (dd/mm/yyyy) đầu mỗi khối, hàng 3 = tên cột; mỗi ngày có khối
# KẾ HOẠCH (Units, Doanh thu ($), Ads ($), TACoS, Lợi nhuận ($)), vài ngày có thêm khối THỰC TẾ (bỏ qua — tool có số thật).
# Số kiểu Việt: "1.316" = 1316, "18,0%" = 18%.
def _so_vn(x: str) -> float:
    t = (x or "").strip().replace(".", "").replace(",", ".").replace("%", "").replace("$", "")
    try:
        return float(t) if t not in ("", "-") else 0.0
    except ValueError:
        return 0.0


def nhap_plan_ngay(link: str) -> dict:
    sid, gid = _tach_link(link)
    R = list(csv.reader(io.StringIO(_tai(f"https://docs.google.com/spreadsheets/d/{sid}/export?format=csv&gid={gid}").decode("utf-8"))))
    hd = next((i for i, r in enumerate(R[:10]) if r and kho._norm(r[0]) == "asin"), None)
    if hd is None or hd < 2:
        raise kho.LoiNhap("không thấy dòng tiêu đề có cột ASIN (tab Tracking Kế hoạch bán theo ngày)")
    h, hn, hk = R[hd], R[hd - 1], R[hd - 2]
    khoi = []  # (ngày ISO, cột Units) của các khối KẾ HOẠCH — khối đầu tiên của mỗi ngày; khối lặp lại cùng ngày là THỰC TẾ
    da = set()
    for i, x in enumerate(h):
        m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", hn[i].strip()) if i < len(hn) else None
        if m and kho._norm(x) == "units" and kho._norm(hk[i]) != "thực tế":
            ngay = f"{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}"
            if ngay not in da:
                da.add(ngay)
                khoi.append((ngay, i))
    if not khoi:
        raise kho.LoiNhap("không thấy khối KẾ HOẠCH theo ngày (hàng ngày dd/mm/yyyy + cột Units)")
    ten = [kho._norm(x) for x in h]
    def cot_sau(i0, *ten_cot):  # cột trong khối (Units, Doanh thu, Ads, TACoS, Lợi nhuận) tính từ cột Units
        for j in range(i0, min(i0 + 6, len(ten))):
            if any(ten[j].startswith(t) for t in ten_cot):
                return j
        return None
    with kho.ket_noi() as c:
        theo_asin = {}
        for r in c.execute("SELECT acc, asin FROM mau"):
            theo_asin.setdefault(r["asin"].upper(), r["acc"])
    rows, thieu = [], []
    for r in R[hd + 1:]:
        asin = (r[0] if r else "").strip().upper()
        if not re.fullmatch(r"B0[A-Z0-9]{8}", asin):
            continue
        acc = theo_asin.get(asin)
        if not acc:
            thieu.append(asin)
            continue
        for ngay, i0 in khoi:
            g = lambda j: _so_vn(r[j]) if j is not None and j < len(r) else 0.0
            u, dt, ad, ln = g(i0), g(cot_sau(i0, "doanh thu")), g(cot_sau(i0, "ads")), g(cot_sau(i0, "lợi nhuận"))
            if u or dt or ad or ln:
                rows.append((acc, asin, ngay, u, dt, ad, ln))
    if not rows:
        raise kho.LoiNhap("sheet không có dòng kế hoạch nào khớp ASIN trên tool")
    tt = {"luc": kho.bay_gio(), "link": link, "so_asin": len({x[1] for x in rows}), "so_dong": len(rows),
          "tu": min(x[2] for x in rows), "den": max(x[2] for x in rows), "thieu": len(thieu), "thieu_mau": thieu[:20]}
    with kho._khoa, kho.ket_noi() as c:
        c.execute("DELETE FROM plan_ngay")
        c.executemany("INSERT OR REPLACE INTO plan_ngay VALUES (?,?,?,?,?,?,?)", rows)
        c.execute("INSERT OR REPLACE INTO cai_dat VALUES ('plan_ngay_nap', ?)", (json.dumps(tt, ensure_ascii=False),))
    return tt


# ---------------------------------------------------------------- phân nhóm dự án × người quản lý
# Sheet "Data phân nhóm": mỗi dòng 1 ASIN với cột Mã/ASIN, Account, Dự án, Người quản lý.
# Ghi vào bảng phan_nhom (không đụng cột của bảng mau nên nhập lại Sheet1 / sheet người khác không làm mất phân nhóm).
# ASIN chưa có trên tool thì thêm vào danh sách mẫu (them_tay=2: không bị xoá khi nhập lại sheet người quản lý).
ACC_BI_DANH = {"thiesora": "SEAVEN"}  # sheet ghi THIESORA, tool dùng SEAVEN (chốt 02/12/2026)
TEN_GON = {"khánh": "Nguyễn Khánh"}
CHUA_PHAN = "Chưa phân"


def _chuan_nguoi(ten: str, ds_ten: list[str]) -> str:
    t = re.sub(r"\s+", " ", ten or "").strip()
    if not t:
        return CHUA_PHAN
    k = t.lower()
    if k in TEN_GON:
        return TEN_GON[k]
    for x in ds_ten:  # trùng tên đầy đủ (không phân biệt hoa thường) hoặc chỉ ghi tên gọi (từ cuối)
        if x.lower() == k or x.lower().split()[-1] == k:
            return x
    return t[:40]


def nhap_phan_nhom(link: str) -> dict:
    from collections import Counter
    sid, gid = _tach_link(link)
    rows = list(csv.reader(io.StringIO(_tai(f"https://docs.google.com/spreadsheets/d/{sid}/export?format=csv&gid={gid}").decode("utf-8"))))
    hd = next((i for i, r in enumerate(rows[:10]) if {"dự án", "account"} <= {kho._norm(x) for x in r}), None)
    if hd is None:
        raise kho.LoiNhap("sheet cần các cột Mã (ASIN), Account, Dự án, Người quản lý")
    h = [kho._norm(x) for x in rows[hd]]
    ci = {"asin": next((h.index(t) for t in ("asin", "mã") if t in h), None), "acc": h.index("account"), "du_an": h.index("dự án"),
          "nguoi": next((h.index(t) for t in ("người quản lý", "người care ads", "người care") if t in h), None)}
    if ci["asin"] is None or ci["nguoi"] is None:
        raise kho.LoiNhap("sheet thiếu cột Mã/ASIN hoặc Người quản lý")
    with kho.ket_noi() as c:
        ds_ten = sorted({r[0] for r in c.execute("SELECT DISTINCT nguoi FROM mau WHERE COALESCE(nguoi,'')<>''")} | {"Nguyễn Khánh"})
    ds = []
    for r in rows[hd + 1:]:
        g = lambda k: (r[ci[k]].strip() if ci[k] < len(r) else "")
        asin = g("asin").upper()
        if not re.fullmatch(r"B0[A-Z0-9]{8}", asin):
            continue
        acc = re.sub(r"\s+", " ", g("acc"))
        acc = ACC_BI_DANH.get(acc.lower(), acc)
        ds.append({"asin": asin, "acc": acc, "du_an": re.sub(r"\s+", " ", g("du_an"))[:40], "nguoi": _chuan_nguoi(g("nguoi"), ds_ten)})
    if not ds:
        raise kho.LoiNhap("sheet không có dòng nào có ASIN dạng B0…")
    # Thiếu Account: dự án chỉ có 1 account thì điền account đó, còn lại bỏ và báo
    acc_da = {}
    for x in ds:
        if x["acc"] and x["du_an"]:
            acc_da.setdefault(x["du_an"], Counter())[x["acc"]] += 1
    bo = []
    with kho.ket_noi() as c:
        acc_tool = {}
        for r in c.execute("SELECT acc, asin FROM mau"):
            acc_tool.setdefault(r["asin"], r["acc"])
    for x in ds:
        if not x["acc"]:
            a = acc_da.get(x["du_an"])
            if x["asin"] in acc_tool:  # ASIN đã có trên tool → dùng account trên tool
                x["acc"] = acc_tool[x["asin"]]
            elif a and len(a) == 1:
                x["acc"] = next(iter(a))
            else:
                bo.append(f"{x['asin']} ({x['du_an'] or 'chưa có dự án'})")
    ds = [x for x in ds if x["acc"]]
    them_acc = []
    accs = {a.lower(): a for a in kho.ds_acc()}
    for a in sorted({x["acc"] for x in ds}):
        if a.lower() not in accs:
            them_acc.append(kho.them_acc(a))
    accs = {a.lower(): a for a in kho.ds_acc()}
    for x in ds:
        x["acc"] = accs.get(x["acc"].lower(), x["acc"])
    with kho._khoa, kho.ket_noi() as c:
        co = {(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau")}
        xoa = {(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau_xoa")}
        theo_asin = {}
        for (a, s) in co:
            theo_asin.setdefault(s, []).append(a)
        moi, da_xoa, doi_acc = [], 0, 0
        c.execute("DELETE FROM phan_nhom")
        for x in ds:
            k = (x["acc"], x["asin"])
            if k not in co and theo_asin.get(x["asin"]):  # ASIN đã có trên tool ở account khác → theo account trên tool
                k = (theo_asin[x["asin"]][0], x["asin"]); doi_acc += 1
            if k in xoa:
                da_xoa += 1
                continue
            c.execute("INSERT OR REPLACE INTO phan_nhom VALUES (?,?,?,?)", (k[0], k[1], x["du_an"], x["nguoi"]))
            if k not in co:
                moi.append((k[0], k[1], "", "", "", "", "", "", 2, x["nguoi"]))
                co.add(k)
        c.executemany("INSERT OR IGNORE INTO mau (acc, asin, ma, sku, niche, chay_ads, ghi_chu, anh, them_tay, nguoi) VALUES (?,?,?,?,?,?,?,?,?,?)", moi)
        c.execute("INSERT OR REPLACE INTO cai_dat VALUES ('sheet_phan_nhom', ?)", (json.dumps(link),))
    # Dự án mới trong sheet → thêm vào danh sách dự án (đường dẫn tự đặt từ tên)
    ten_da = [x["ten"] for x in kho.ds_du_an()]
    da_moi = []
    for ten in sorted({x["du_an"] for x in ds if x["du_an"]}):
        if ten not in ten_da:
            slug = re.sub(r"[^a-z0-9]+", "-", _bo_dau(ten).lower()).strip("-")[:30] or "du-an"
            nguoi = Counter(x["nguoi"] for x in ds if x["du_an"] == ten and x["nguoi"] != CHUA_PHAN).most_common(1)
            kho.luu_du_an({"slug": slug, "ten": ten, "nguoi": nguoi[0][0] if nguoi and len({x["nguoi"] for x in ds if x["du_an"] == ten}) == 1 else ""})
            da_moi.append(f"{ten} (/{slug})")
    dem = Counter((x["du_an"] or "(trống)", x["nguoi"]) for x in ds)
    import threading, dong_bo
    if moi:
        threading.Thread(target=lambda: dong_bo.dong_bo("sau khi nhập phân nhóm"), daemon=True).start()
    return {"so_dong": len(ds), "mau_moi": len(moi), "bo_thieu_acc": bo[:30], "so_bo_thieu_acc": len(bo), "bo_da_xoa": da_xoa,
            "theo_acc_tool": doi_acc, "acc_moi": them_acc, "du_an_moi": da_moi,
            "nhom": [{"du_an": a, "nguoi": n, "so_mau": k} for (a, n), k in sorted(dem.items())]}


def _bo_dau(s: str) -> str:
    import unicodedata
    return "".join(ch for ch in unicodedata.normalize("NFD", s.replace("đ", "d").replace("Đ", "D")) if unicodedata.category(ch) != "Mn")


# ---------------------------------------------------------------- rank từ sheet của người quản lý
# Cột "Ranking Page 1/2/3", mỗi ô dạng "10 KW | tốt nhất #1: egypt christmas ornament (vol 589)":
# số keyword đang ở trang đó + vị trí tốt nhất (#vị trí tổng) + keyword + search volume.

def rank_tu_sheet(link: str) -> dict:
    sid, gid = _tach_link(link)
    rows = list(csv.reader(io.StringIO(_tai(f"https://docs.google.com/spreadsheets/d/{sid}/export?format=csv&gid={gid}").decode("utf-8"))))
    hd = next((i for i, r in enumerate(rows[:10]) if "asin" in [kho._norm(x) for x in r]), None)
    if hd is None:
        return {}
    h = [kho._norm(x) for x in rows[hd]]
    ci_asin = h.index("asin")
    ci_acc = next((h.index(t) for t in _COT["acc"] if t in h), None)
    trang = {}
    for i, x in enumerate(h):
        m = re.fullmatch(r"ranking\s*page\s*(\d)", x)
        if m:
            trang[int(m.group(1))] = i
    if not trang:
        return {}
    out = {}
    for r in rows[hd + 1:]:
        asin = (r[ci_asin].strip().upper() if ci_asin < len(r) else "")
        if not re.fullmatch(r"B0[A-Z0-9]{8}", asin):
            continue
        o = {}
        for p, ci in trang.items():
            s = r[ci].strip() if ci < len(r) else ""
            m = re.match(r"\s*(\d+)\s*KW\s*\|\s*tốt nhất\s*#\s*(\d+)\s*:\s*(.*?)\s*(?:\(vol\s*([^)]*)\))?\s*$", s, re.I)
            if not m:
                continue
            vol = m.group(4) or ""
            sv = float(re.sub(r"[^\d.]", "", vol)) if re.search(r"\d", vol) else None
            o[p] = (int(m.group(1)), int(m.group(2)), m.group(3).strip(), sv)
        if o:
            out[asin] = {"acc": (r[ci_acc].strip() if ci_acc is not None and ci_acc < len(r) else ""), "trang": o}
    return out


# ---------------------------------------------------------------- số theo ngày từ sheet (store không có trên API)
# Sheet Seaven: cột ngày "dd/mm" = SỐ CÁI bán mỗi ngày (thực tế). Không có sale $ và ads theo ngày, nên:
#  - sale = số cái × giá bán thực của mẫu (SALE 7 ngày ÷ số cái 7 ngày; mẫu không bán trong 7 ngày → giá trung vị)
#  - ads  = "LAST 7 DAY · SPEND" chia đều 7 ngày gần nhất có số; phần còn lại của "TOTAL SPEND · Spend(USD)"
#           chia cho các ngày trước theo số cái của mẫu. Sale ads = (SALE − ORGANIC) 7 ngày, chia theo số cái.
# Đây là số ƯỚC TÍNH — ngày nào có file Sellerboard Dashboard thì tool dùng số file.

def so_lieu_sheet(link: str, nam: int = 2026) -> dict:
    import statistics as st
    sid, gid = _tach_link(link)
    rows = list(csv.reader(io.StringIO(_tai(f"https://docs.google.com/spreadsheets/d/{sid}/export?format=csv&gid={gid}").decode("utf-8"))))
    hd = next((i for i, r in enumerate(rows[:10]) if "asin" in [kho._norm(x) for x in r]), None)
    if hd is None:
        return {}
    h = [kho._norm(x) for x in rows[hd]]
    h_tren = [kho._norm(x) for x in (rows[hd - 1] if hd else [])] + [""] * len(h)
    ci_asin = h.index("asin")
    ci_acc = next((h.index(t) for t in _COT["acc"] if t in h), None)
    ngay = {}
    for i, x in enumerate(h):
        m = re.fullmatch(r"(\d{1,2})/(\d{1,2})", x)
        if m:
            ngay[i] = f"{nam}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    # cột 7 ngày / tổng mùa: tìm theo tiêu đề nhóm (hàng trên) + tiêu đề cột
    def cot(nhom: str, ten: str):
        cur = ""
        for i, x in enumerate(h):
            if h_tren[i]:
                cur = h_tren[i]
            if nhom in cur and x == ten:
                return i
        return None
    c7_sp, c7_sa, c7_org = cot("last 7 day", "spend"), cot("last 7 day", "sale"), cot("last 7 day", "organic")
    c_tong_sp = cot("total spend", "spend(usd)")
    so = lambda v: float(re.sub(r"[^\d.\-]", "", str(v)) or 0) if re.search(r"\d", str(v or "")) else 0.0
    du = []
    for r in rows[hd + 1:]:
        asin = r[ci_asin].strip().upper() if ci_asin < len(r) else ""
        if not re.fullmatch(r"B0[A-Z0-9]{8}", asin):
            continue
        acc = r[ci_acc].strip() if ci_acc is not None and ci_acc < len(r) else ""
        u = {d: so(r[i]) for i, d in ngay.items() if i < len(r) and str(r[i]).strip() != ""}
        g = lambda c: so(r[c]) if c is not None and c < len(r) else 0.0
        du.append({"acc": acc, "asin": asin, "u": u, "sp7": g(c7_sp), "sa7": g(c7_sa), "org7": g(c7_org), "sp_tong": g(c_tong_sp)})
    if not du:
        return {}
    co_so = sorted({d for x in du for d, v in x["u"].items() if v > 0})
    if not co_so:
        return {}
    cuoi = co_so[-1]
    import datetime as dt
    w7 = [(dt.date.fromisoformat(cuoi) - dt.timedelta(days=k)).isoformat() for k in range(6, -1, -1)]
    gia_ds = [x["sa7"] / sum(x["u"].get(d, 0) for d in w7) for x in du if sum(x["u"].get(d, 0) for d in w7) > 0 and x["sa7"] > 0]
    gia_tv = st.median(gia_ds) if gia_ds else 9.95
    acc_pb = max({x["acc"] for x in du if x["acc"]}, key=lambda a: sum(1 for x in du if x["acc"] == a), default="")
    out = {}
    for x in du:
        acc = x["acc"] or acc_pb
        u7 = sum(x["u"].get(d, 0) for d in w7)
        gia = x["sa7"] / u7 if u7 > 0 and x["sa7"] > 0 else gia_tv
        ppc7 = max(0.0, x["sa7"] - x["org7"])
        truoc = {d: v for d, v in x["u"].items() if d < w7[0] and v > 0}
        sp_truoc = max(0.0, x["sp_tong"] - x["sp7"])
        u_truoc = sum(truoc.values())
        for d in sorted(set(x["u"]) | set(w7)):
            if d > cuoi:
                continue
            u = x["u"].get(d, 0.0)
            if d in w7:
                ads = x["sp7"] / 7
                sppc = ppc7 * (u / u7) if u7 else 0.0
            else:
                ads = sp_truoc * (u / u_truoc) if u_truoc else 0.0
                sppc = 0.0
            if u or ads:
                out.setdefault(acc, []).append({"ngay": d, "asin": x["asin"], "units": int(u), "sales": round(u * gia, 2),
                                                "ads": round(ads, 2), "sales_ppc": round(sppc, 2),
                                                "units_ppc": int(round(u * (sppc / (u * gia)) if u and gia else 0))})
    return {"den": cuoi, "accs": out}
