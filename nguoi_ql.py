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


def _anh_xlsx(sid: str, gid: str, cot: str) -> dict[int, str]:
    """ID ảnh Drive trong công thức =IMAGE(...) ở cột `cot` của tab có sheetId = gid. Lỗi thì trả rỗng."""
    try:
        import html as _h, zipfile as _z
        z = _z.ZipFile(io.BytesIO(_tai(f"https://docs.google.com/spreadsheets/d/{sid}/export?format=xlsx", 120)))
        wb = z.read("xl/workbook.xml").decode("utf-8", "replace")
        rels = z.read("xl/_rels/workbook.xml.rels").decode("utf-8", "replace")
        m = re.search(r'<sheet\b[^>]*sheetId="' + gid + r'"[^>]*r:id="([^"]+)"', wb) or \
            re.search(r'<sheet\b[^>]*r:id="([^"]+)"', wb)
        t = re.search(r'<Relationship\b[^>]*Id="' + m.group(1) + r'"[^>]*Target="([^"]+)"', rels) or \
            re.search(r'<Relationship\b[^>]*Target="([^"]+)"[^>]*Id="' + m.group(1) + '"', rels)
        path = t.group(1).lstrip("/")
        xml = z.read(path if path.startswith("xl/") else "xl/" + path).decode("utf-8", "replace")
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
    anh = _anh_xlsx(sid, gid, _cot_chu(ci["anh"])) if ci.get("anh") is not None else {}
    out = []
    for i, r in enumerate(rows[hd + 1:], start=hd + 2):
        get = lambda k: (r[ci[k]].strip() if ci.get(k) is not None and ci[k] < len(r) else "")
        asin, acc = get("asin").upper(), re.sub(r"\s+", " ", get("acc"))
        if not re.fullmatch(r"B0[A-Z0-9]{8}", asin) or not acc:
            continue
        a_ = get("anh")
        id_anh = anh.get(i) or ((re.search(r"(?:[?&]id=|/d/)([A-Za-z0-9_-]{20,})", a_) or [None, ""])[1] if a_ else "")
        out.append({"acc": acc, "asin": asin, "ma": get("ma"), "sku": get("sku"), "niche": get("niche"),
                    "chay_ads": get("chay_ads"), "ghi_chu": get("ghi_chu"), "anh": id_anh})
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
    return {"nguoi": nguoi, "so_mau": tong, "tu_sheet": len(giu), "acc_moi": them_acc, "trung_nguoi_khac": trung[:20],
            "co_anh": sum(1 for g in giu if g[7])}
