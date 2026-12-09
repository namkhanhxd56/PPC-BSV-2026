"""Kho dữ liệu (SQLite trên Volume) + đọc file Sellerboard / Advertised product + ranking từ sheet PPC.

Bảng:
  sb       — Sellerboard "Dashboard by product", 1 dòng = acc × ngày × ASIN (cộng mọi marketplace)
  ads      — Amazon Ads "Advertised product", 1 dòng = acc × ngày × ASIN
  tai_len  — nhật ký file đã tải lên
  mau      — danh sách mẫu đang quản lý (nhập từ Sheet1, sửa trên tool)
  di_hang  — các lần đi thêm hàng
  cai_dat  — mục tiêu rev, ngưỡng phân loại…
Nạp lại cùng acc + ngày thì GHI ĐÈ (xoá dòng cũ của acc + ngày đó rồi mới ghi), không cộng dồn.
"""
from __future__ import annotations

import csv
import datetime as dt
import io
import json
import os
import re
import sqlite3
import threading
import time
import urllib.request
from pathlib import Path

import bang
import nguon_pg

DATA_DIR = Path(os.path.expanduser(os.environ.get("DATA_DIR", "").strip() or (Path(__file__).parent / "data")))
DB_PATH = DATA_DIR / "kho.db"
SHEET_ID = os.environ.get("SHEET_PPC_ID", "").strip()
GID_MAU = os.environ.get("SHEET_PPC_GID_MAU", "0")
GID_RANK = os.environ.get("SHEET_PPC_GID_RANK", "2076978018")
ACC_GOC = ["630PM", "Shinavie", "Shinewis"]


def ds_acc() -> list:
    """Danh sách account = 3 acc gốc + acc thêm (tay ở tab Dữ liệu, hoặc tự nhận từ tên file Sellerboard)."""
    try:
        with ket_noi() as c:
            r = c.execute("SELECT v FROM cai_dat WHERE k='ds_acc'").fetchone()
            them = json.loads(r[0]) if r else []
    except Exception:
        them = []
    out = []
    # Chỉ acc đang quản lý (3 acc gốc + acc thêm tay). Acc khác trong Postgres BOHcom KHÔNG tự thêm (người dùng chốt 25/11/2026).
    for a in ACC_GOC + list(them):
        if a and a.lower() not in [x.lower() for x in out]:
            out.append(a)
    return out


def _ten_acc_chuan(ten: str, ds: list) -> str:
    """Tên acc Postgres ('shinavie') → đúng cách viết đang dùng trong tool ('Shinavie')."""
    for a in ds:
        if a.lower() == ten.lower():
            return a
    return ten


def nguon_ton(ql=None) -> tuple:
    """Tồn kho hiện tại từ Postgres nếu nối được: (dòng [acc, ngày, asin, av, res, inb], thông tin nguồn) — không thì (None, {...})."""
    if not nguon_pg.bat():
        return None, {"loai": "file"}
    pg = nguon_pg.du_lieu()
    if not pg:
        return None, {"loai": "file", "loi_pg": nguon_pg._dem.get("loi") or "không nối được Postgres"}
    ds = ds_acc()
    hom_nay = bay_gio()[:10]
    dong = []
    for (a, asin), (av, res, inb) in sorted(pg["ton"].items()):
        a = _ten_acc_chuan(a, ds)
        if ql is None or (a, asin) in ql:
            dong.append([a, hom_nay, asin, av, res, inb])
    ds_thap = {x.lower() for x in ds}
    cap = {_ten_acc_chuan(a, ds): t for a, t in (pg.get("cap_nhat") or {}).items() if a.lower() in ds_thap}
    acc_pg = sorted({_ten_acc_chuan(a, ds) for (a, _s) in pg["ton"]})  # acc có tồn kho trên Postgres
    return dong, {"loai": "postgres", "cap_nhat": cap, "loi_pg": pg.get("loi") or "", "so_asin": len(pg["ton"]), "acc_pg": acc_pg}


class _DsAcc:
    """Giữ cú pháp cũ `acc in ACCS` / `for a in ACCS` nhưng đọc danh sách động."""
    def __contains__(self, a):
        return a in ds_acc()

    def __iter__(self):
        return iter(ds_acc())


ACCS = _DsAcc()


def them_acc(ten: str) -> str:
    ten = re.sub(r"\s+", " ", str(ten or "")).strip()
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 ._-]{1,29}", ten) or ten.lower() in ("tất cả", "tat ca", "all"):
        raise LoiNhap("tên account 2–30 ký tự, chỉ chữ không dấu, số, khoảng trắng, . _ -")
    for a in ds_acc():
        if a.lower() == ten.lower():
            return a
    with ket_noi() as c:
        r = c.execute("SELECT v FROM cai_dat WHERE k='ds_acc'").fetchone()
        them = json.loads(r[0]) if r else []
        them.append(ten)
        c.execute("INSERT OR REPLACE INTO cai_dat VALUES ('ds_acc', ?)", (json.dumps(them, ensure_ascii=False),))
    return ten
NAM_NAY = int(os.environ.get("NAM_NAY", "2026"))
TU_LOC = "ornament"
# Mẫu "67 ornament" (trend 6-7 bùng giữa mùa 2025, ~36% số cái 2025): bỏ khỏi tập mẫu năm trước để không làm méo
# hình dạng mùa và không bị chọn làm mẫu khớp. Bắt "67", "6 7", "6-7", "six seven" đứng riêng (không bắt 1967, 670…).
LA_67 = re.compile(r"(?<![0-9.,])6\s*-?\s*7(?![0-9])|six[\s-]*seven", re.I)

_khoa = threading.Lock()


class LoiNhap(Exception):
    pass


def bay_gio() -> str:
    """Giờ Việt Nam (UTC+7) dạng 2026-11-23T16:30:00 — server Railway chạy giờ UTC."""
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=7))).replace(tzinfo=None).isoformat(timespec="seconds")


# ------------------------------------------------------------------ SQLite

def ket_noi() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DB_PATH, timeout=30)
    c.row_factory = sqlite3.Row
    return c


def khoi_tao() -> None:
    with ket_noi() as c:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS sb (
          acc TEXT, ngay TEXT, asin TEXT, sku TEXT, ten TEXT,
          sales REAL, sales_org REAL, sales_ppc REAL, units INTEGER, units_org INTEGER, units_ppc INTEGER,
          ads REAL, ads_sp REAL, ads_sd REAL, ads_sb REAL, loi_nhuan REAL, sessions INTEGER, refunds REAL,
          PRIMARY KEY (acc, ngay, asin));
        CREATE TABLE IF NOT EXISTS ads (
          acc TEXT, ngay TEXT, asin TEXT, impressions INTEGER, clicks INTEGER, spend REAL,
          sales REAL, orders INTEGER, units INTEGER,
          PRIMARY KEY (acc, ngay, asin));
        CREATE TABLE IF NOT EXISTS tai_len (
          id INTEGER PRIMARY KEY AUTOINCREMENT, luc TEXT, nguoi TEXT, ten_file TEXT, loai TEXT,
          acc TEXT, tu TEXT, den TEXT, so_dong INTEGER, ghi_chu TEXT);
        CREATE TABLE IF NOT EXISTS mau (
          acc TEXT, asin TEXT, ma TEXT, sku TEXT, niche TEXT, chay_ads TEXT, ghi_chu TEXT,
          PRIMARY KEY (acc, asin));
        CREATE TABLE IF NOT EXISTS di_hang (
          id INTEGER PRIMARY KEY AUTOINCREMENT, acc TEXT, asin TEXT, ngay TEXT, so_luong INTEGER,
          ghi_chu TEXT, nguoi TEXT, luc TEXT);
        CREATE TABLE IF NOT EXISTS cai_dat (k TEXT PRIMARY KEY, v TEXT);
        CREATE TABLE IF NOT EXISTS phan_nhom (acc TEXT, asin TEXT, du_an TEXT, nguoi TEXT, PRIMARY KEY (acc, asin));
        CREATE TABLE IF NOT EXISTS plan_ngay (acc TEXT, asin TEXT, ngay TEXT, units REAL, doanh_thu REAL, ads REAL, loi_nhuan REAL, PRIMARY KEY (acc, asin, ngay));
        CREATE TABLE IF NOT EXISTS rt_day (ngay TEXT, luc TEXT, nguon TEXT, noi_dung TEXT, PRIMARY KEY (ngay, nguon));
        CREATE TABLE IF NOT EXISTS mau_xoa (acc TEXT, asin TEXT, luc TEXT, PRIMARY KEY (acc, asin));
        CREATE TABLE IF NOT EXISTS danh_gia_tay (
          acc TEXT, asin TEXT, truong TEXT, gia_tri TEXT, nguoi TEXT, luc TEXT, PRIMARY KEY (acc, asin, truong));
        CREATE TABLE IF NOT EXISTS dot_di (lan INTEGER PRIMARY KEY, ngay TEXT);
        CREATE TABLE IF NOT EXISTS di_sl (
          acc TEXT, asin TEXT, lan INTEGER, so_luong INTEGER, nguoi TEXT, luc TEXT, PRIMARY KEY (acc, asin, lan));
        CREATE TABLE IF NOT EXISTS ton_kho (
          acc TEXT, ngay TEXT, asin TEXT, sku TEXT, fnsku TEXT, available INTEGER, reserved INTEGER, inbound INTEGER, gia_tri REAL,
          PRIMARY KEY (acc, ngay, asin));
        CREATE TABLE IF NOT EXISTS ads_acc (
          acc TEXT, ngay TEXT, sales REAL, ppc_sales REAL, organic REAL, ad_spent REAL, cr REAL, cpc REAL, tacos REAL, roas REAL, ppc_acos REAL,
          PRIMARY KEY (acc, ngay));
        CREATE TABLE IF NOT EXISTS cogs (
          loai TEXT, khoa TEXT, acc TEXT, tu_ngay TEXT, gia REAL, PRIMARY KEY (loai, khoa, acc, tu_ngay));
        CREATE TABLE IF NOT EXISTS pg_ton_ngay (
          acc TEXT, ngay TEXT, asin TEXT, av INTEGER, res INTEGER, inb INTEGER, PRIMARY KEY (acc, ngay, asin));
        CREATE TABLE IF NOT EXISTS pg_sale (
          acc TEXT, ngay TEXT, asin TEXT, sales REAL, units INTEGER, orders INTEGER, PRIMARY KEY (acc, ngay, asin));
        CREATE TABLE IF NOT EXISTS pg_ads (
          acc TEXT, ngay TEXT, asin TEXT, loai TEXT, impressions INTEGER, clicks INTEGER, spend REAL,
          sales REAL, orders INTEGER, units INTEGER, PRIMARY KEY (acc, ngay, asin, loai));
        CREATE TABLE IF NOT EXISTS pg_acc (
          acc TEXT, ngay TEXT, sales REAL, units INTEGER, ppc_sales REAL, ad_spent REAL, clicks INTEGER, ads_orders INTEGER,
          PRIMARY KEY (acc, ngay));
        CREATE TABLE IF NOT EXISTS pg_pham_vi (acc TEXT PRIMARY KEY, tu TEXT, den TEXT);
        CREATE TABLE IF NOT EXISTS pg_tong (
          ngay TEXT, store TEXT, sales REAL, units INTEGER, ads REAL, ads_sales REAL, PRIMARY KEY (ngay, store));
        CREATE TABLE IF NOT EXISTS rank_sheet (
          ngay TEXT, asin TEXT, acc TEXT, trang INTEGER, so_kw INTEGER, pos INTEGER, keyword TEXT, sv REAL,
          PRIMARY KEY (ngay, asin, trang));
        CREATE TABLE IF NOT EXISTS pg_gia (
          acc TEXT, asin TEXT, gia REAL, your_price REAL, sale_price REAL, loai TEXT, sale_het_han INTEGER,
          luc_chup TEXT, luc_keo TEXT, PRIMARY KEY (acc, asin));
        CREATE TABLE IF NOT EXISTS pg_don (
          acc TEXT, ngay TEXT, asin TEXT, trang_thai TEXT, so_luong INTEGER, tien REAL, sl_co_gia INTEGER,
          PRIMARY KEY (acc, ngay, asin, trang_thai));
        CREATE TABLE IF NOT EXISTS du_bao_tay (
          id INTEGER PRIMARY KEY AUTOINCREMENT, acc TEXT, asin TEXT, so_luong INTEGER, du_bao_mo_hinh INTEGER,
          ton INTEGER, ghi_chu TEXT, nguoi TEXT, luc TEXT);
        CREATE TABLE IF NOT EXISTS du_bao_luu (
          id INTEGER PRIMARY KEY AUTOINCREMENT, luc TEXT, khoa TEXT UNIQUE, ngay_du_lieu TEXT,
          tham_so TEXT, tong TEXT, theo_mau TEXT);
        """)
        if "cogs" not in {r[1] for r in c.execute("PRAGMA table_info(sb)")}:
            c.execute("ALTER TABLE sb ADD COLUMN cogs REAL")  # Cost of Goods Sellerboard (âm); NULL = file tải trước 25/11/2026
        if "van_tay" not in {r[1] for r in c.execute("PRAGMA table_info(tai_len)")}:
            c.execute("ALTER TABLE tai_len ADD COLUMN van_tay TEXT DEFAULT ''")
        cot_gia = {r[1] for r in c.execute("PRAGMA table_info(pg_gia)")}
        for ten_, kieu_ in (("don_gia", "REAL"), ("don_luc", "TEXT")):
            if ten_ not in cot_gia:
                c.execute(f"ALTER TABLE pg_gia ADD COLUMN {ten_} {kieu_}")
        cot = {r[1] for r in c.execute("PRAGMA table_info(mau)")}
        if "anh" not in cot:
            c.execute("ALTER TABLE mau ADD COLUMN anh TEXT DEFAULT ''")
        if "them_tay" not in cot:
            c.execute("ALTER TABLE mau ADD COLUMN them_tay INTEGER DEFAULT 0")
        if "nguoi" not in cot:  # người quản lý mẫu (27/11/2026): danh sách cũ là của Nguyễn Khánh
            c.execute("ALTER TABLE mau ADD COLUMN nguoi TEXT DEFAULT 'Nguyễn Khánh'")
            c.execute("UPDATE mau SET nguoi='Nguyễn Khánh' WHERE COALESCE(nguoi,'')=''")
        for acc, moi in c.execute("SELECT acc, MAX(ngay) FROM ton_kho GROUP BY acc").fetchall():
            if c.execute("DELETE FROM ton_kho WHERE acc=? AND ngay<?", (acc, moi)).rowcount:
                c.execute("UPDATE tai_len SET loai='xoa', ghi_chu='Tồn kho', ten_file='(tự xoá — đã có tồn mới hơn) ' || ten_file "
                          "WHERE loai='ton_kho' AND acc=? AND den<?", (acc, moi))
        if not c.execute("SELECT 1 FROM dot_di LIMIT 1").fetchone():
            c.executemany("INSERT INTO dot_di (lan, ngay) VALUES (?, '')", [(i,) for i in range(1, 7)])


# ------------------------------------------------------------------ đọc / nạp file tải lên: xem nap_file.py


# ------------------------------------------------------------------ sheet PPC

def _tai_csv(gid: str) -> list[list[str]]:
    if not SHEET_ID:
        raise LoiNhap("chưa đặt biến môi trường SHEET_PPC_ID (ID sheet PPC-10K3D BSV-BOH)")
    url = f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=csv&gid={gid}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    txt = urllib.request.urlopen(req, timeout=60).read().decode("utf-8")
    return list(csv.reader(io.StringIO(txt)))


def _anh_sheet1() -> dict[int, str]:
    """Đọc ID ảnh Drive trong công thức =IMAGE(...) cột H của Sheet1 (bản xlsx giữ công thức, CSV thì mất).
    Trả {số dòng: id}. Lỗi thì trả rỗng — ảnh không được làm hỏng việc nhập danh sách."""
    try:
        import html as _h, zipfile as _z
        url = f"https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=xlsx"
        data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=120).read()
        z = _z.ZipFile(io.BytesIO(data))
        wb = z.read("xl/workbook.xml").decode("utf-8", "replace")
        rels = z.read("xl/_rels/workbook.xml.rels").decode("utf-8", "replace")
        ten = os.environ.get("SHEET_PPC_TEN_MAU", "Sheet1")
        m = re.search(r'<sheet\b[^>]*name="' + re.escape(ten) + r'"[^>]*r:id="([^"]+)"', wb)
        if not m:
            return {}
        t = re.search(r'<Relationship\b[^>]*Id="' + m.group(1) + r'"[^>]*Target="([^"]+)"', rels) or \
            re.search(r'<Relationship\b[^>]*Target="([^"]+)"[^>]*Id="' + m.group(1) + '"', rels)
        path = t.group(1).lstrip("/")
        path = path if path.startswith("xl/") else "xl/" + path
        xml = z.read(path).decode("utf-8", "replace")
        out = {}
        for cm in re.finditer(r'<c r="H(\d+)"[^>]*>(.*?)</c>', xml, re.S):
            f = re.search(r"<f[^>]*>(.*?)</f>", cm.group(2), re.S)
            if not f:
                continue
            k = re.search(r"(?:[?&]id=|/d/)([A-Za-z0-9_-]{20,})", _h.unescape(f.group(1)))
            if k:
                out[int(cm.group(1))] = k.group(1)
        return out
    except Exception as e:
        print("  ảnh Sheet1: không đọc được —", e)
        return {}


def nhap_mau_tu_sheet() -> dict:
    """Nhập lại danh sách từ Sheet1. Giữ mẫu thêm tay; bỏ qua mẫu đã xoá trên tool."""
    rows = _tai_csv(GID_MAU)
    anh = _anh_sheet1()
    out = []
    for i, r in enumerate(rows[1:], start=2):
        r = r + [""] * 20
        asin, acc = r[4].strip(), r[3].strip()
        if asin.startswith("B0") and acc in ACCS:
            out.append((acc, asin, r[1].strip(), r[5].strip(), r[10].strip(), r[15].strip(), r[2].strip(), anh.get(i, "")))
    if not out:
        raise LoiNhap("Sheet1 không có dòng nào có Acc + ASIN")
    with _khoa, ket_noi() as c:
        xoa = {(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau_xoa")}
        giu = [o for o in out if (o[0], o[1]) not in xoa]
        # Sheet1 PPC = danh sách của Nguyễn Khánh; không đụng mẫu của người quản lý khác
        c.execute("DELETE FROM mau WHERE COALESCE(them_tay, 0) = 0 AND COALESCE(nguoi, 'Nguyễn Khánh') = 'Nguyễn Khánh'")
        khac = {(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau WHERE COALESCE(nguoi, 'Nguyễn Khánh') <> 'Nguyễn Khánh'")}
        giu = [o for o in giu if (o[0], o[1]) not in khac]
        c.executemany("INSERT OR REPLACE INTO mau (acc, asin, ma, sku, niche, chay_ads, ghi_chu, anh, them_tay, nguoi) "
                      "VALUES (?,?,?,?,?,?,?,?,0,'Nguyễn Khánh')", giu)
        tong = c.execute("SELECT COUNT(*) FROM mau").fetchone()[0]
    return {"so_mau": tong, "tu_sheet": len(giu), "bo_qua_da_xoa": len(out) - len(giu), "co_anh": sum(1 for o in giu if o[7])}


def cap_nhat_anh() -> dict:
    """Chỉ điền cột ảnh cho mẫu đang thiếu (theo ASIN ở Sheet1). Chạy ngầm lúc khởi động."""
    if not SHEET_ID:
        return {"co_anh": 0, "loi": "chưa đặt SHEET_PPC_ID"}
    rows = _tai_csv(GID_MAU)
    anh = _anh_sheet1()
    theo_asin = {}
    for i, r in enumerate(rows[1:], start=2):
        r = r + [""] * 20
        if r[4].strip().startswith("B0") and anh.get(i):
            theo_asin[(r[3].strip(), r[4].strip())] = anh[i]
    with _khoa, ket_noi() as c:
        n = 0
        for (acc, asin), a in theo_asin.items():
            n += c.execute("UPDATE mau SET anh=? WHERE acc=? AND asin=? AND COALESCE(anh,'')=''", (a, acc, asin)).rowcount
        co = c.execute("SELECT COUNT(*) FROM mau WHERE COALESCE(anh,'')<>''").fetchone()[0]
    return {"them_anh": n, "co_anh": co, "doc_duoc": len(theo_asin)}


def dem_mau() -> int:
    with ket_noi() as c:
        return c.execute("SELECT COUNT(*) FROM mau").fetchone()[0]


def thieu_anh() -> int:
    with ket_noi() as c:
        return c.execute("SELECT COUNT(*) FROM mau WHERE COALESCE(anh,'')=''").fetchone()[0]


# ------------------------------------------------------------------ ảnh lưu trên Volume
# Ảnh mẫu nằm ở DATA_DIR/anh/<acc>_<asin>.<đuôi>. Tool phục vụ ảnh từ đây, không phụ thuộc Drive/Sheet.
ANH_DIR = DATA_DIR / "anh"
DUOI = {b"\xff\xd8\xff": "jpg", b"\x89PNG": "png", b"RIFF": "webp", b"GIF8": "gif"}


def _duoi_anh(data: bytes) -> str | None:
    for k, v in DUOI.items():
        if data.startswith(k):
            return v
    return None


def file_anh(acc: str, asin: str) -> Path | None:
    if acc not in ACCS or not re.fullmatch(r"B0[A-Z0-9]{8}", asin or ""):
        return None
    for d in ("jpg", "png", "webp", "gif"):
        f = ANH_DIR / f"{acc}_{asin}.{d}"
        if f.exists():
            return f
    return None


def luu_anh(acc: str, asin: str, data: bytes) -> dict:
    if acc not in ACCS or not re.fullmatch(r"B0[A-Z0-9]{8}", asin or ""):
        raise LoiNhap("acc / ASIN không hợp lệ")
    d = _duoi_anh(data[:12])
    if not d:
        raise LoiNhap("chỉ nhận ảnh JPG, PNG, WEBP hoặc GIF")
    if len(data) > 8 * 1024 * 1024:
        raise LoiNhap("ảnh lớn hơn 8 MB")
    ANH_DIR.mkdir(parents=True, exist_ok=True)
    cu = file_anh(acc, asin)
    if cu:
        cu.unlink()
    (ANH_DIR / f"{acc}_{asin}.{d}").write_bytes(data)
    return {"acc": acc, "asin": asin, "kb": round(len(data) / 1024)}


_tai_anh = {"dang_chay": False, "xong": 0, "tong": 0, "loi": 0}


def tai_anh_ve() -> dict:
    """Chép ảnh Drive (ID ở cột anh) về Volume cho mẫu chưa có file. Chạy ngầm; gọi lại an toàn."""
    if _tai_anh["dang_chay"]:
        return dict(_tai_anh)
    with ket_noi() as c:
        ds = [(r["acc"], r["asin"], r["anh"]) for r in c.execute("SELECT acc, asin, anh FROM mau WHERE COALESCE(anh,'')<>''")]
    ds = [x for x in ds if not file_anh(x[0], x[1])]
    _tai_anh.update(dang_chay=True, xong=0, tong=len(ds), loi=0)
    def mot(x):
        acc, asin, gid = x
        try:
            url = gid if gid.startswith("http") else f"https://lh3.googleusercontent.com/d/{gid}=w500"  # link ảnh trực tiếp hoặc ID Drive
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            luu_anh(acc, asin, urllib.request.urlopen(req, timeout=40).read())
            _tai_anh["xong"] += 1
        except Exception:
            _tai_anh["loi"] += 1
    try:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(8) as ex:
            list(ex.map(mot, ds))
    finally:
        _tai_anh["dang_chay"] = False
    return dict(_tai_anh)


def trang_thai_anh() -> dict:
    with ket_noi() as c:
        tong = c.execute("SELECT COUNT(*) FROM mau").fetchone()[0]
        ds = [(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau")]
    return {**_tai_anh, "so_mau": tong, "co_file": sum(1 for a, s in ds if file_anh(a, s))}


def chon_gia_pg(r) -> tuple | None:
    """1 dòng pg_gia → (giá, ngày, nguồn, chi tiết). So thời điểm bản chụp listing với đơn có giá mới nhất: cái nào mới
    hơn thì lấy (giá đổi ngoài bohcom.app thì ListingVersion không chụp lại → listing cũ, đơn mới phản ánh giá thật).
    Cùng ngày mà không so được giờ thì tin listing."""
    r = dict(r)
    ct = f"Your Price ${r['your_price']:.2f}" if r.get("your_price") is not None else "chưa có Your Price"
    if r.get("sale_price") is not None:
        ct += f" · Sale ${r['sale_price']:.2f}" + (" (hết hạn / chưa tới ngày — không tính)" if r.get("sale_het_han") else "")
    lc, dl = (r.get("luc_chup") or ""), (r.get("don_luc") or "")
    co_listing, co_don = r.get("gia") is not None, r.get("don_gia") is not None
    if co_don and dl:
        if not co_listing or not lc:
            don_moi_hon = True
        elif len(dl) > 10 and len(lc) > 10:
            from datetime import datetime as _dt
            def _t(x):
                try:
                    t = _dt.fromisoformat(x.replace("Z", "+00:00").replace(" ", "T"))
                    return t if t.tzinfo else t.replace(tzinfo=__import__("datetime").timezone.utc)
                except ValueError:
                    return None
            a_, b_ = _t(dl), _t(lc)
            don_moi_hon = (a_ > b_) if a_ and b_ else dl[:10] > lc[:10]
        else:
            don_moi_hon = dl[:10] > lc[:10]
        if don_moi_hon:
            dmy = lambda x: "/".join(reversed(x[:10].split("-"))) if x else "—"
            ghi = (f"Giá 1 cái của đơn mới nhất ({dmy(dl)}) — mới hơn bản chụp listing ({dmy(lc)}: {ct})" if co_listing
                   else f"Giá 1 cái của đơn mới nhất ({dmy(dl)}) — Postgres chưa có bản chụp listing")
            return (r["don_gia"], dl[:10], "don", ghi)
    if co_listing:
        return (r["gia"], lc[:10], "listing", ct)
    return None


def gia_hien_tai(c) -> dict:
    """(acc, asin) → (giá, ngày, nguồn, chi tiết). Lấy cái MỚI NHẤT giữa:
    - bản chụp listing (ListingVersion: Sale price nếu > 0 và đang trong hạn, không thì Your Price) hoặc đơn có giá
      mới nhất (AmazonOrderItem) — chon_gia_pg;
    - giá trung bình ngày bán gần nhất: Sales ÷ Units (SkuDailySales trên Postgres, file Sellerboard, đơn theo ngày).
    ListingVersion chỉ được chụp khi sửa qua bohcom.app; giá đổi ở chỗ khác thì bản chụp cũ → ngày bán sau bản chụp
    phản ánh giá thật. Ngày bán chỉ thắng khi SAU ngày chụp (cùng ngày thì tin listing). Ngày đổi giá có thể ra số lẻ
    (trung bình 2 mức giá)."""
    dmy = lambda x: "/".join(reversed(x[:10].split("-"))) if x else "—"
    gia = {}
    for r in c.execute("SELECT * FROM pg_gia"):
        g_ = chon_gia_pg(r)
        if g_:
            gia[(r["acc"], r["asin"])] = g_
    ngay = {}  # ngày bán gần nhất: (ngày, giá TB, nguồn); cùng ngày ưu tiên file Sellerboard (đủ ngày), rồi SkuDailySales
    uu = {"sb": 3, "pg": 2, "don": 1}
    nguon_sql = (
        ("sb", f"SELECT acc, asin, ngay, sales s, units u FROM sb WHERE units > 0 AND sales > 0 AND ngay >= '{NAM_NAY}-01-01'"),
        ("pg", "SELECT acc, asin, ngay, sales s, units u FROM pg_sale WHERE units > 0 AND sales > 0"),
        ("don", """SELECT acc, asin, ngay, SUM(tien) s, SUM(sl_co_gia) u FROM pg_don
                   WHERE sl_co_gia > 0 AND lower(trang_thai) NOT LIKE '%cancel%' GROUP BY acc, asin, ngay"""),
    )
    for ten, sql in nguon_sql:
        for r in c.execute(sql):
            k, x = (r["acc"], r["asin"]), (r["ngay"], uu[ten])
            if r["u"] and (k not in ngay or x > (ngay[k][0], uu[ngay[k][2]])):
                ngay[k] = (r["ngay"], r["s"] / r["u"], ten)
    TEN = {"sb": "file Sellerboard", "pg": "SkuDailySales", "don": "đơn trong ngày"}
    for k, (d, g, ten) in ngay.items():
        cu = gia.get(k)
        if cu and d[:10] <= (cu[1] or "")[:10]:
            continue
        ghi = f"Giá TB ngày bán gần nhất {dmy(d)} (Sales ÷ Units, {TEN[ten]})"
        if cu:
            ghi += f" — mới hơn {'bản chụp listing' if cu[2] == 'listing' else 'đơn có giá'} {dmy(cu[1])}: {cu[3] if cu[2] == 'listing' else f'${cu[0]:.2f}'}"
        gia[k] = (g, d, "ngay", ghi)
    return gia


SUA_DUOC = {"ma", "sku", "niche", "nguoi"}


def sua_mau(d: dict) -> dict:
    acc, asin, truong = str(d.get("acc", "")), str(d.get("asin", "")), str(d.get("truong", ""))
    if acc not in ACCS or not asin.startswith("B0") or truong not in SUA_DUOC:
        raise LoiNhap("chỉ sửa được Mã, SKU, Niche, Người quản lý")
    v = str(d.get("gia_tri") or "").strip()[:200]
    with _khoa, ket_noi() as c:
        n = c.execute(f"UPDATE mau SET {truong}=? WHERE acc=? AND asin=?", (v, acc, asin)).rowcount
    if not n:
        raise LoiNhap("không thấy mẫu này trong danh sách")
    return {"ok": True}


BANG_THEO_MAU = ("phan_nhom", "danh_gia_tay", "di_sl", "di_hang", "du_bao_tay")  # dữ liệu nhập tay gắn theo (acc, asin)


def sua_asin(d: dict) -> dict:
    """Đổi ASIN của một mẫu (nhập nhầm ASIN). Chuyển theo mọi dữ liệu nhập tay (phân nhóm, đánh giá, plan,
    đi hàng, dự báo chỉnh tay, ảnh). ASIN cũ ghi vào mau_xoa để lần nhập Sheet1 sau không thêm lại; mẫu thành
    'thêm tay' để lần nhập Sheet1 không xoá. Số sale/ads theo ASIN mới cần kéo lại từ Postgres / Sellerboard."""
    acc = str(d.get("acc", "")).strip()
    cu, moi = str(d.get("asin", "")).strip().upper(), str(d.get("asin_moi", "")).strip().upper()
    if acc not in ACCS or not re.fullmatch(r"B0[A-Z0-9]{8}", cu):
        raise LoiNhap("không thấy mẫu này trong danh sách")
    if not re.fullmatch(r"B0[A-Z0-9]{8}", moi):
        raise LoiNhap("ASIN mới phải dạng B0XXXXXXXX (10 ký tự)")
    if moi == cu:
        raise LoiNhap("ASIN mới trùng ASIN cũ")
    with _khoa, ket_noi() as c:
        m = c.execute("SELECT ma FROM mau WHERE acc=? AND asin=?", (acc, cu)).fetchone()
        if not m:
            raise LoiNhap("không thấy mẫu này trong danh sách")
        trung = c.execute("SELECT ma FROM mau WHERE acc=? AND asin=?", (acc, moi)).fetchone()
        if trung:
            raise LoiNhap(f"{acc} đã có mẫu {trung['ma'] or ''} dùng ASIN {moi} — xoá mẫu đó trước")
        c.execute("UPDATE mau SET asin=?, them_tay=1 WHERE acc=? AND asin=?", (moi, acc, cu))
        for b in BANG_THEO_MAU:
            if not c.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (b,)).fetchone():
                continue
            c.execute(f"UPDATE OR REPLACE {b} SET asin=? WHERE acc=? AND asin=?", (moi, acc, cu))
        c.execute("DELETE FROM mau_xoa WHERE acc=? AND asin=?", (acc, moi))
        c.execute("INSERT OR REPLACE INTO mau_xoa VALUES (?,?,?)", (acc, cu, bay_gio()))
    f = file_anh(acc, cu)
    if f and not file_anh(acc, moi):
        try:
            f.rename(f.with_name(f"{acc}_{moi}{f.suffix}"))
        except OSError:
            pass
    return {"ok": True, "acc": acc, "asin": moi, "asin_cu": cu, "ma": m["ma"] or ""}


def xoa_mau(items: list) -> int:
    """Xoá mẫu khỏi danh sách quản lý (nhớ lại để lần nhập Sheet1 sau không thêm lại)."""
    ds = [(str(x.get("acc", "")), str(x.get("asin", ""))) for x in items or []]
    ds = [(a, s) for a, s in ds if a in ACCS and s.startswith("B0")]
    if not ds:
        raise LoiNhap("chưa chọn mẫu nào")
    luc = bay_gio()
    with _khoa, ket_noi() as c:
        c.executemany("DELETE FROM mau WHERE acc=? AND asin=?", ds)
        c.executemany("INSERT OR REPLACE INTO mau_xoa VALUES (?,?,?)", [(a, s, luc) for a, s in ds])
    return len(ds)


def them_mau(d: dict) -> dict:
    acc, asin = str(d.get("acc", "")).strip(), str(d.get("asin", "")).strip().upper()
    if acc not in ACCS or not re.fullmatch(r"B0[A-Z0-9]{8}", asin):
        raise LoiNhap("cần acc và ASIN dạng B0XXXXXXXX")
    with _khoa, ket_noi() as c:
        c.execute("DELETE FROM mau_xoa WHERE acc=? AND asin=?", (acc, asin))
        nguoi = re.sub(r"\s+", " ", str(d.get("nguoi") or "")).strip()[:40] or "Nguyễn Khánh"
        c.execute("INSERT OR REPLACE INTO mau (acc, asin, ma, sku, niche, chay_ads, ghi_chu, anh, them_tay, nguoi) VALUES (?,?,?,?,?,?,?,?,1,?)",
                  (acc, asin, str(d.get("ma") or "").strip(), str(d.get("sku") or "").strip(), str(d.get("niche") or "").strip(),
                   str(d.get("chay_ads") or "").strip(), "", str(d.get("anh") or "").strip(), nguoi))
    return {"acc": acc, "asin": asin}


TRUONG_TAY = {"danh_gia", "ghi_chu_tay", "nhom_tay", "plan_gross", "plan_spend", "plan_units", "hang_dau", "hanh_dong", "ngay_hanh_dong"}  # plan_*: plan Gross / Ads spend mỗi ngày của từng mẫu (tab So sánh)


def luu_du_bao_tay(d: dict, nguoi: str) -> dict:
    """Chỉnh dự báo units còn lại của một mẫu. Mỗi lần chỉnh là MỘT DÒNG MỚI (không ghi đè) để giữ lịch sử;
    số đang dùng = dòng mới nhất của mẫu. so_luong rỗng = bỏ chỉnh tay, quay về dự báo theo đường."""
    acc, asin = str(d.get("acc", "")), str(d.get("asin", "")).upper()
    if not acc or not asin.startswith("B0"):
        raise LoiNhap("thiếu acc / ASIN")
    v = d.get("so_luong")
    v = None if v in (None, "") else int(round(float(str(v).replace(",", ""))))
    if v is not None and not (0 <= v <= 1_000_000):
        raise LoiNhap("số lượng dự báo không hợp lệ")
    so = lambda x: None if x in (None, "") else int(round(float(x)))
    with _khoa, ket_noi() as c:
        c.execute("INSERT INTO du_bao_tay (acc, asin, so_luong, du_bao_mo_hinh, ton, ghi_chu, nguoi, luc) VALUES (?,?,?,?,?,?,?,?)",
                  (acc, asin, v, so(d.get("du_bao_mo_hinh")), so(d.get("ton")), str(d.get("ghi_chu") or "")[:500], nguoi, bay_gio()))
    return {"ok": True}


def csv_du_bao_tay() -> bytes:
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["luc", "nguoi", "acc", "asin", "ma", "du_bao_chinh_tay", "du_bao_theo_duong_luc_chinh", "ton_luc_chinh", "ghi_chu"])
    with ket_noi() as c:
        ma = {(r["acc"], r["asin"]): r["ma"] for r in c.execute("SELECT acc, asin, ma FROM mau")}
        for r in c.execute("SELECT * FROM du_bao_tay ORDER BY id"):
            w.writerow([r["luc"], r["nguoi"], r["acc"], r["asin"], ma.get((r["acc"], r["asin"]), ""),
                        "" if r["so_luong"] is None else r["so_luong"], r["du_bao_mo_hinh"], r["ton"], r["ghi_chu"]])
    return ("\ufeff" + out.getvalue()).encode("utf-8")


def luu_danh_gia(d: dict, nguoi: str) -> None:
    acc, asin, truong = str(d.get("acc", "")), str(d.get("asin", "")), str(d.get("truong", ""))
    if acc not in ACCS or not asin.startswith("B0") or truong not in TRUONG_TAY:
        raise LoiNhap("thiếu acc / ASIN / trường")
    v = str(d.get("gia_tri") or "")[:2000]
    with _khoa, ket_noi() as c:
        if v.strip():
            c.execute("INSERT OR REPLACE INTO danh_gia_tay VALUES (?,?,?,?,?,?)",
                      (acc, asin, truong, v, nguoi, bay_gio()))
        else:
            c.execute("DELETE FROM danh_gia_tay WHERE acc=? AND asin=? AND truong=?", (acc, asin, truong))


def luu_di_sl(items: list, nguoi: str) -> int:
    """Ghi nhiều ô đi hàng một lúc: [{acc, asin, lan, so_luong}] — so_luong rỗng/None = xoá ô."""
    luc = bay_gio()
    n = 0
    with _khoa, ket_noi() as c:
        for x in items or []:
            acc, asin, lan = str(x.get("acc", "")), str(x.get("asin", "")), int(x.get("lan") or 0)
            if acc not in ACCS or not asin.startswith("B0") or not (1 <= lan <= 50):
                continue
            v = x.get("so_luong")
            v = None if v in (None, "") else int(round(float(str(v).replace(",", ""))))
            if v is None:
                c.execute("DELETE FROM di_sl WHERE acc=? AND asin=? AND lan=?", (acc, asin, lan))
            else:
                c.execute("INSERT OR REPLACE INTO di_sl VALUES (?,?,?,?,?,?)", (acc, asin, lan, v, nguoi, luc))
            if not c.execute("SELECT 1 FROM dot_di WHERE lan=?", (lan,)).fetchone():
                c.execute("INSERT INTO dot_di (lan, ngay) VALUES (?, '')", (lan,))
            n += 1
    return n


def luu_dot(d: dict) -> None:
    lan = int(d.get("lan") or 0)
    if not (1 <= lan <= 50):
        raise LoiNhap("lần đi hàng 1–50")
    ngay = str(d.get("ngay") or "")
    if ngay:
        dt.date.fromisoformat(ngay)
    with _khoa, ket_noi() as c:
        c.execute("INSERT OR REPLACE INTO dot_di (lan, ngay) VALUES (?, ?)", (lan, ngay))


_rank_cache = {"luc": 0, "data": None, "loi": ""}


def _pos(s: str):
    m = re.match(r"\s*Page\s*(\d+)\s*No\s*(\d+)", s or "", re.I)
    return (int(m[1]) - 1) * 48 + int(m[2]) if m else None


def ranking(tai_lai: bool = False) -> dict:
    """Đọc tab Ranking của sheet PPC (cache 10 phút).
    Trả {cot_ngay: [...], asin: {ASIN: {acc, kw: [{keyword, sv, pos: [..theo ngày..]}]}}}."""
    if not tai_lai and _rank_cache["data"] and time.time() - _rank_cache["luc"] < 600:
        return _rank_cache["data"]
    try:
        R = _tai_csv(GID_RANK)
    except Exception as e:  # sheet không mở được thì dùng bản cũ (vẫn gộp rank từ sheet của người quản lý khác)
        _rank_cache["loi"] = str(e)
        if _rank_cache["data"]:
            return _rank_cache["data"]
        ngay, out = _gop_rank_sheet([], {})
        return {"cot_ngay": ngay, "asin": out, "loi": str(e)}
    head = R[0] if R else []
    cot = [i for i, x in enumerate(head) if re.fullmatch(r"\d{1,2}/\d{1,2}", x.strip())]
    nam = int(os.environ.get("NAM_RANK", "2026"))
    ngay = [f"{nam}-{int(head[i].split('/')[1]):02d}-{int(head[i].split('/')[0]):02d}" for i in cot]
    out, cur = {}, None
    for r in R[1:]:
        r = r + [""] * (len(head) - len(r))
        if r[0].strip() == "STT":
            continue
        if r[4].strip().startswith("B0"):
            cur = out.setdefault(r[4].strip(), {"acc": r[2].strip(), "kw": []})
        if cur is None or not r[5].strip():
            continue
        sv = _so(r[6]) if r[6].strip() else None
        cur["kw"].append({"keyword": r[5].strip(), "sv": sv, "pos": [_pos(r[i]) for i in cot],
                          "raw": [r[i].strip() for i in cot]})
    ngay, out = _gop_rank_sheet(ngay, out, cot_ngay_goc=cot)
    data = {"cot_ngay": ngay, "asin": out, "luc": bay_gio()}
    _rank_cache.update(luc=time.time(), data=data, loi="")
    return data


def _gop_rank_sheet(ngay: list, out: dict, cot_ngay_goc=None) -> tuple[list, dict]:
    """Rank của người quản lý khác (cột Ranking Page 1/2/3 trong sheet của họ): mỗi ngày lưu 1 bản chụp vào rank_sheet,
    rồi gộp mọi ngày đã chụp vào bảng rank chung (thêm cột ngày nếu chưa có). Mỗi trang = so_kw dòng keyword:
    dòng đầu là keyword tốt nhất (vị trí thật), các dòng còn lại đặt ở cuối trang đó để đếm đúng số keyword trang 1."""
    try:
        import nguoi_ql
        with ket_noi() as c:
            r = c.execute("SELECT v FROM cai_dat WHERE k='sheet_nguoi'").fetchone()
        links = json.loads(r[0]) if r else {}
        hom_nay = bay_gio()[:10]
        for nguoi, link in links.items():
            try:
                rk = nguoi_ql.rank_tu_sheet(link)
            except Exception as e:
                print("  rank sheet", nguoi, "—", e)
                continue
            if rk:
                with _khoa, ket_noi() as c:
                    c.execute("DELETE FROM rank_sheet WHERE ngay=? AND asin IN (%s)" % ",".join("?" * len(rk)), (hom_nay, *rk))
                    c.executemany("INSERT OR REPLACE INTO rank_sheet VALUES (?,?,?,?,?,?,?,?)",
                                  [(hom_nay, a, v["acc"], p, n, pos, kw, sv) for a, v in rk.items() for p, (n, pos, kw, sv) in v["trang"].items()])
        with ket_noi() as c:
            snap = [dict(x) for x in c.execute("SELECT * FROM rank_sheet ORDER BY ngay")]
    except Exception as e:
        print("  rank sheet: lỗi —", e)
        return ngay, out
    if not snap:
        return ngay, out
    tat_ca = sorted(set(ngay) | {x["ngay"] for x in snap})
    if tat_ca != ngay:  # thêm cột ngày mới: chèn None vào mảng pos/raw của rank cũ
        vi_tri = {d: i for i, d in enumerate(ngay)}
        for b in out.values():
            for k in b["kw"]:
                k["pos"] = [k["pos"][vi_tri[d]] if d in vi_tri else None for d in tat_ca]
                k["raw"] = [k["raw"][vi_tri[d]] if d in vi_tri else "" for d in tat_ca]
        ngay = tat_ca
    idx = {d: i for i, d in enumerate(ngay)}
    theo_asin = {}
    for x in snap:
        theo_asin.setdefault(x["asin"], []).append(x)
    raw = lambda p: f"Page {(p - 1) // 48 + 1} No {(p - 1) % 48 + 1}"
    for asin, ds in theo_asin.items():
        if asin in out:  # đã có trong tab Ranking sheet PPC
            continue
        kw = {}
        for x in ds:
            i, p, n = idx[x["ngay"]], x["trang"], max(1, x["so_kw"] or 1)
            for j in range(n):
                k = kw.setdefault((p, j), {"keyword": "", "sv": None, "pos": [None] * len(ngay), "raw": [""] * len(ngay)})
                vt = x["pos"] if j == 0 else p * 48
                k["pos"][i], k["raw"][i] = vt, raw(vt)
                if j == 0:
                    k["keyword"], k["sv"] = x["keyword"], x["sv"]
                else:
                    k["keyword"] = f"(+{j} keyword khác ở trang {p})"
        out[asin] = {"acc": ds[-1]["acc"], "kw": [kw[k] for k in sorted(kw)], "nguon": "sheet"}
    return ngay, out


# ------------------------------------------------------------------ đọc cho giao diện

# ------------------------------------------------------------------ dự án
# Mỗi dự án = 1 trang riêng (/<slug>) + 1 người care; mẫu thuộc dự án theo cột Người quản lý của mẫu.
# nguoi = người phụ trách chính: mẫu chưa có trong bảng phân nhóm thì thuộc dự án của người quản lý của mẫu.
DU_AN_MAC_DINH = [{"slug": "bsv-boh", "ten": "BOH 2", "nguoi": "Nguyễn Khánh"}, {"slug": "seaven", "ten": "Seaven", "nguoi": "Quang Anh"}]


def ds_du_an() -> list:
    try:
        with ket_noi() as c:
            r = c.execute("SELECT v FROM cai_dat WHERE k='du_an'").fetchone()
        ds = json.loads(r["v"]) if r else None
    except Exception:
        ds = None
    return ds if isinstance(ds, list) and ds else [dict(x) for x in DU_AN_MAC_DINH]


def luu_du_an(d: dict) -> list:
    """Thêm / sửa / xoá 1 dự án: {slug, ten, nguoi} (xoa=true để xoá). slug = đường dẫn trang, chữ thường không dấu."""
    slug = str(d.get("slug") or "").strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,29}", slug) or slug in {"api", "anh", "khoi-phuc", "healthz", "auth", "index.html"}:
        raise LoiNhap("đường dẫn 2–30 ký tự: chữ thường không dấu, số, dấu -")
    ds = [x for x in ds_du_an() if x["slug"] != slug]
    if not d.get("xoa"):
        ten = re.sub(r"\s+", " ", str(d.get("ten") or "")).strip()[:40]
        nguoi = re.sub(r"\s+", " ", str(d.get("nguoi") or "")).strip()[:40]
        if not ten:
            raise LoiNhap("thiếu tên dự án")
        cu = [i for i, x in enumerate(ds_du_an()) if x["slug"] == slug]
        ds.insert(cu[0] if cu else len(ds), {"slug": slug, "ten": ten, "nguoi": nguoi})
    if not ds:
        raise LoiNhap("phải còn ít nhất 1 dự án")
    with _khoa, ket_noi() as c:
        c.execute("INSERT OR REPLACE INTO cai_dat VALUES ('du_an', ?)", (json.dumps(ds, ensure_ascii=False),))
    return ds


# ------------------------------------------------------------------ realtime hôm nay (tạm tính)
# Hai nguồn: (1) đơn hàng Postgres BOHcom (AmazonOrderItem, chu kỳ cập nhật của BOHcom), đọc lại tối đa mỗi 60 giây;
# (2) collector GoLogin đẩy snapshot (POST /api/realtime/day, khuôn data-contract.json) — số mới hơn 15 phút thì ưu tiên.
# Gross tạm tính = Lãi ước tính như ngày chưa có file Sellerboard: sale + phí/cái của acc × units − ads − giá vốn List.
_UOC: dict = {}
_UOC_TAM: dict = {}
_RT = {"luc": 0.0, "ngay": "", "dong": [], "loi": "", "luc_pg": None}
RT_GOLOGIN_TUOI = 15 * 60


def uoc_gross(acc: str, asin: str, sales: float, units: int, ads, co_ads: bool) -> float:
    if not _UOC:
        du_lieu()
    ph = (_UOC.get("phi") or {}).get(acc)
    g = (_UOC.get("g") or {}).get((acc, asin))
    ads_dung = ads or 0
    if not co_ads and acc in (_UOC.get("tacos") or {}):
        ads_dung = sales * _UOC["tacos"][acc]
    if ph is None:
        return round(sales - (sales * 0.19 + units * 3.10) - ads_dung - units * (g if g is not None else 1.20), 2)
    return round(sales + units * ph - ads_dung - units * (g or 0), 2)


def luu_rt_day(d: dict) -> dict:
    """Collector GoLogin đẩy snapshot hôm nay. Chỉ giữ bản mới nhất của mỗi ngày."""
    meta = d.get("meta") or {}
    ngay = str(meta.get("dayKey") or "")[:10]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", ngay) or not isinstance(d.get("items"), list):
        raise LoiNhap("thiếu meta.dayKey (YYYY-MM-DD) hoặc items")
    with _khoa, ket_noi() as c:
        c.execute("INSERT OR REPLACE INTO rt_day VALUES (?,?,?,?)", (ngay, bay_gio(), "gologin", json.dumps(d, ensure_ascii=False)))
    return {"ok": True, "ngay": ngay, "so_asin": len(d["items"])}


def _rt_pg(ngay: str, ep: bool = False) -> None:
    import nguon_pg
    if not nguon_pg.bat():
        _RT.update(loi="chưa nối Postgres", ngay=ngay, dong=[])
        return
    if not ep and _RT["ngay"] == ngay and time.time() - _RT["luc"] < 60:
        return
    try:
        pg = nguon_pg.du_lieu() or {}
        id_ten = {k.lower(): v for k, v in (pg.get("id") or {}).items()}
        with ket_noi() as c:
            mau = [(r["acc"], r["asin"]) for r in c.execute("SELECT acc, asin FROM mau")]
        dong = []
        for acc in sorted({a for a, _ in mau}):
            acc_id = id_ten.get(acc.lower())
            if not acc_id:
                continue
            asins = sorted({s.upper() for a, s in mau if a == acc})
            for r in nguon_pg.don_hang(acc_id, ngay, ngay, asins):
                if "cancel" in (r["trang_thai"] or "").lower():
                    continue
                dong.append({"acc": acc, "asin": r["asin"], "units": int(r["so_luong"]), "tien": float(r["tien"]), "sl_co_gia": int(r["sl_co_gia"])})
            for r in nguon_pg.ads_ngay(acc_id, ngay, asins):
                dong.append({"acc": acc, "asin": r["asin"], "ads": float(r["spend"])})
        _RT.update(luc=time.time(), ngay=ngay, dong=dong, loi="", luc_pg=bay_gio())
    except Exception as e:
        _RT.update(luc=time.time(), ngay=ngay, loi=str(e)[:300])


def realtime(ep: bool = False) -> dict:
    import nguon_pg
    ngay = nguon_pg.hom_nay_la(False)
    _rt_pg(ngay, ep)
    if not _UOC:
        du_lieu()
    with ket_noi() as c:
        mau = {(r["acc"], r["asin"]): dict(r) for r in c.execute("SELECT acc, asin, ma, nguoi FROM mau")}
        da_nguoi = {}
        for x in ds_du_an():
            if x.get("nguoi"):
                da_nguoi.setdefault(x["nguoi"], x["ten"])
        for r in c.execute("SELECT * FROM phan_nhom"):  # dự án + người theo bảng phân nhóm
            m_ = mau.get((r["acc"], r["asin"]))
            if m_:
                m_["du_an"] = r["du_an"] or ""
                if r["nguoi"]:
                    m_["nguoi"] = r["nguoi"]
        gl = c.execute("SELECT luc, noi_dung FROM rt_day WHERE ngay=? AND nguon='gologin'", (ngay,)).fetchone()
    it = {}
    rong = lambda: {"units": 0, "revenue": 0.0, "ads": None, "budget": None, "nguon": "postgres", "chua_gia": 0}
    for r in _RT["dong"]:
        o = it.setdefault((r["acc"], r["asin"]), rong())
        if "ads" in r:
            o["ads"] = (o["ads"] or 0) + r["ads"]
            continue
        o["units"] += r["units"]
        g = None
        if r["sl_co_gia"]:
            g = r["tien"] / r["sl_co_gia"]
        o["revenue"] += r["tien"] + (r["units"] - r["sl_co_gia"]) * (g or _gia_ban(r["acc"], r["asin"]) or 0)
        o["chua_gia"] += r["units"] - r["sl_co_gia"]
    luc_gl = None
    if gl:
        luc_gl = gl["luc"]
        tuoi = (dt.datetime.fromisoformat(bay_gio()) - dt.datetime.fromisoformat(gl["luc"])).total_seconds()
        if tuoi <= RT_GOLOGIN_TUOI:
            snap = json.loads(gl["noi_dung"])
            acc_ten = {a.lower(): a for a in ds_acc()}
            for x in snap.get("items") or []:
                asin = str(x.get("asin") or "").upper()
                acc = acc_ten.get(str(x.get("account") or "").split(" ")[0].lower()) or next((a for (a, s) in mau if s == asin), None)
                t = x.get("today") or {}
                if not acc or not asin.startswith("B0"):
                    continue
                it[(acc, asin)] = {"units": int(t.get("units") or 0), "revenue": float(t.get("revenue") or 0),
                                    "ads": float(t["adSpend"]) if t.get("adSpend") is not None else None,
                                    "budget": float(t["budgetSet"]) if t.get("budgetSet") is not None else None, "nguon": "gologin", "chua_gia": 0}
    items = []
    for (acc, asin), o in it.items():
        if (acc, asin) not in mau:
            continue
        m = mau[(acc, asin)]
        co_ads = o["ads"] is not None
        items.append({"acc": acc, "asin": asin, "ma": m.get("ma") or "", "nguoi": m.get("nguoi") or "Nguyễn Khánh",
                      "du_an": m.get("du_an") or da_nguoi.get(m.get("nguoi") or "Nguyễn Khánh", ""),
                      "units": o["units"], "revenue": round(o["revenue"], 2), "ads": round(o["ads"], 2) if co_ads else None,
                      "budget": o["budget"], "nguon": o["nguon"], "chua_gia": o["chua_gia"],
                      "gross": uoc_gross(acc, asin, o["revenue"], o["units"], o["ads"], co_ads)})
    return {"ngay": ngay, "luc": bay_gio(), "items": items,
            "nguon": {"postgres": {"luc": _RT.get("luc_pg"), "loi": _RT.get("loi") or ""}, "gologin": {"luc": luc_gl, "tuoi_toi_da_phut": RT_GOLOGIN_TUOI // 60}}}


def _gia_ban(acc: str, asin: str):
    """Giá bán/cái gần nhất của mẫu (14 ngày gần nhất có bán) — cho đơn pending chưa có giá."""
    with ket_noi() as c:
        r = c.execute("SELECT sum(sales) s, sum(units) u FROM (SELECT sales, units FROM sb WHERE acc=? AND asin=? AND units>0 ORDER BY ngay DESC LIMIT 14)", (acc, asin)).fetchone()
    return r["s"] / r["u"] if r and r["u"] else None


def cai_dat() -> dict:
    with ket_noi() as c:
        return {r["k"]: json.loads(r["v"]) for r in c.execute("SELECT k, v FROM cai_dat")}


def luu_cai_dat(d: dict) -> dict:
    """Mục tiêu rev theo người quản lý: gửi kèm "nguoi" → lưu khoá muc_tieu_rev@<người>. Nguyễn Khánh dùng khoá gốc."""
    cho_phep = {"muc_tieu_rev", "muc_tieu_tu", "muc_tieu_den", "nguong", "canh_bao_hang"}
    nguoi = re.sub(r"\s+", " ", str(d.get("nguoi") or "")).strip()[:40]
    hau_to = "" if not nguoi or nguoi in ("Nguyễn Khánh", "Tất cả") else "@" + nguoi
    with _khoa, ket_noi() as c:
        for k, v in d.items():
            if k in cho_phep:
                kk = k + (hau_to if k.startswith("muc_tieu") else "")
                c.execute("INSERT OR REPLACE INTO cai_dat VALUES (?, ?)", (kk, json.dumps(v, ensure_ascii=False)))
    return cai_dat()


# ------------------------------------------------------------------ hành trình dự báo
# Mỗi lần số liệu đổi (acc nào có thêm ngày mới), giao diện tự chụp lại dự báo (tham số chuẩn) và gửi về đây.
# "khoa" = ngày cuối có số của từng acc → cùng một bộ số chỉ lưu một lần. Cuối mùa đối chiếu với thực tế.

def luu_du_bao(d: dict) -> dict:
    khoa = str(d.get("khoa") or "").strip()[:200]
    if not khoa or not isinstance(d.get("tong"), dict):
        raise LoiNhap("thiếu khoá hoặc số tổng của bản chụp dự báo")
    with _khoa, ket_noi() as c:
        cur = c.execute("INSERT OR IGNORE INTO du_bao_luu (luc, khoa, ngay_du_lieu, tham_so, tong, theo_mau) VALUES (?,?,?,?,?,?)",
                        (bay_gio(), khoa, str(d.get("ngay_du_lieu") or "")[:10], json.dumps(d.get("tham_so") or {}, ensure_ascii=False),
                         json.dumps(d["tong"], ensure_ascii=False), json.dumps(d.get("theo_mau") or [], ensure_ascii=False)))
        moi = cur.rowcount > 0
        n = c.execute("SELECT COUNT(*) FROM du_bao_luu").fetchone()[0]
    return {"moi": moi, "so_ban": n}


def hanh_trinh_du_bao() -> list[dict]:
    with ket_noi() as c:
        return [{"id": r["id"], "luc": r["luc"], "khoa": r["khoa"], "ngay_du_lieu": r["ngay_du_lieu"],
                 "tham_so": json.loads(r["tham_so"] or "{}"), "tong": json.loads(r["tong"] or "{}")}
                for r in c.execute("SELECT id, luc, khoa, ngay_du_lieu, tham_so, tong FROM du_bao_luu ORDER BY id")]


def csv_hanh_trinh() -> bytes:
    """Mỗi dòng = một bản chụp × một mẫu: dự báo orders còn lại (thấp / cơ sở / cao) + đã bán lúc chụp
    + nhóm phân loại lúc chụp và các chỉ số dùng để xếp nhóm (bản chụp từ 30/11/2026)."""
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["luc_luu", "so_lieu_den", "acc", "asin", "ma", "da_ban_luc_luu", "du_bao_con_lai", "thap", "cao", "ca_mua_du_kien", "mau_2025_khop_nhat",
                "nhom_theo_acc", "nhom_tat_ca_acc", "units_7_ngay", "units_7_ngay_truoc", "tacos_7_ngay", "bien_lai_7_ngay", "tang_so_voi_acc",
                "du_bao_chinh_tay", "ton", "ket_luan_hang"])
    with ket_noi() as c:
        for r in c.execute("SELECT luc, ngay_du_lieu, theo_mau FROM du_bao_luu ORDER BY id"):
            for m in json.loads(r["theo_mau"] or "[]"):
                acc, asin, ma, da, db, th, ca, k1, n1, n2, u7, u0, tc, bl, tg, tay, ton, kl = (m + [None] * 18)[:18]
                w.writerow([r["luc"], r["ngay_du_lieu"], acc, asin, ma, da, db, th, ca, (da or 0) + (db or 0), k1, n1, n2, u7, u0, tc, bl, tg, tay, ton, kl])
    return ("\ufeff" + out.getvalue()).encode("utf-8")


def _ban_chup_theo_ngay(c, so_ngay: int | None = None) -> list[tuple[str, dict]]:
    """Gộp mọi bản chụp của cùng một ngày số liệu theo từng mẫu (bản sau đè bản trước) — trang /bsv-boh và /seaven
    chụp riêng phần mẫu của mình nên phải gộp, không lấy mỗi bản cuối."""
    ngay_ds = [r[0] for r in c.execute("SELECT DISTINCT ngay_du_lieu FROM du_bao_luu ORDER BY ngay_du_lieu DESC")]
    if so_ngay:
        ngay_ds = ngay_ds[:so_ngay]
    out = []
    for n in sorted(ngay_ds):
        gop = {}
        for r in c.execute("SELECT theo_mau FROM du_bao_luu WHERE ngay_du_lieu=? ORDER BY id", (n,)):
            for m in json.loads(r["theo_mau"] or "[]"):
                if len(m) >= 2:
                    k = f"{m[0]}|{m[1]}"
                    if len(m) >= len(gop.get(k, [])):  # bản có nhiều trường hơn (mới hơn) đè bản cũ
                        gop[k] = m
        out.append((n, gop))
    return out


def do_chinh_xac(so_ngay: int = 30) -> list:
    """Dự báo từng ngày đã lưu (bản chụp cuối của mỗi ngày số liệu, tối đa `so_ngay` ngày gần nhất):
    [{ngay_du_lieu, mau: {"acc|asin": [ngày dự báo đầu, [7 ngày đầu], dự báo chỉnh tay, tổng đến 24/12]}}] — để so với thực tế."""
    with ket_noi() as c:
        ds = _ban_chup_theo_ngay(c, so_ngay)
    out = []
    for n, gop in ds:
        mau = {k: [m[18], m[19][:7], m[15], round(sum(m[19]))] for k, m in gop.items() if len(m) >= 20 and m[18] and m[19]}
        if mau:
            out.append({"ngay_du_lieu": n, "mau": mau})
    return out


def lich_su_nhom() -> dict:
    """Nhóm phân loại theo từng ngày số liệu (lấy bản chụp cuối cùng của mỗi ngày).
    Trả {ngay: [...], nhom: {"acc|asin": [nhóm theo acc ở từng ngày, None nếu chưa có]}}."""
    with ket_noi() as c:
        ds = _ban_chup_theo_ngay(c)
    ngay, nhom = [], {}
    for n, gop in ds:
        rows = [m for m in gop.values() if len(m) >= 9]
        if not rows:
            continue
        i = len(ngay)
        ngay.append(n)
        for m in rows:
            a = nhom.setdefault(f"{m[0]}|{m[1]}", [])
            a.extend([None] * (i - len(a)))
            a.append(m[8])
    for a in nhom.values():
        a.extend([None] * (len(ngay) - len(a)))
    return {"ngay": ngay, "nhom": nhom}


def _trang_thai_pg(c, k: str = "pg_dong_bo") -> dict:
    r = c.execute("SELECT v FROM cai_dat WHERE k=?", (k,)).fetchone()
    return json.loads(r[0]) if r else {}


def du_lieu() -> dict:
    """Mọi thứ giao diện cần. Chỉ giữ mẫu có Name chứa 'ornament' hoặc nằm trong danh sách quản lý."""
    with ket_noi() as c:
        mau = [dict(r) for r in c.execute("SELECT * FROM mau ORDER BY acc, ma")]
        # Dự án + người quản lý theo bảng phân nhóm (nhập từ sheet "Data phân nhóm"); mẫu chưa phân nhóm thì
        # thuộc dự án có người phụ trách chính = người quản lý của mẫu
        pn = {(r["acc"], r["asin"]): r for r in c.execute("SELECT * FROM phan_nhom")}
        da_nguoi = {}
        for x in ds_du_an():
            if x.get("nguoi"):
                da_nguoi.setdefault(x["nguoi"], x["ten"])
        for m in mau:
            f = file_anh(m["acc"], m["asin"])
            m["anh_v"] = int(f.stat().st_mtime) if f else 0
            p_ = pn.get((m["acc"], m["asin"]))
            if p_ and p_["nguoi"]:
                m["nguoi"] = p_["nguoi"]
            m["du_an"] = (p_["du_an"] if p_ and p_["du_an"] else "") or da_nguoi.get(m.get("nguoi") or "Nguyễn Khánh", "")
        ql = {(m["acc"], m["asin"]) for m in mau}
        ten = {}
        for r in c.execute("SELECT acc, asin, sku, ten, MAX(ngay) n FROM sb WHERE ten<>'' GROUP BY acc, asin"):
            ten[(r["acc"], r["asin"])] = (r["sku"], r["ten"])
        for m in mau:  # SKU Amazon thật (theo file Sellerboard mới nhất); chưa có thì dùng SKU đã lưu
            m["sku_amz"] = (ten.get((m["acc"], m["asin"])) or ("", ""))[0] or m.get("sku") or ""
        # Giá bán hiện tại, theo thứ tự: (1) giá listing từ ListingVersion; (2) giá khách trả ở ngày có đơn gần nhất
        # (AmazonOrderItem.itemPrice ÷ số cái, chưa trừ coupon); (3) Sales ÷ Units ngày gần nhất trong file Sellerboard.
        gia = gia_hien_tai(c)
        for m in mau:
            g = gia.get((m["acc"], m["asin"]))
            m["gia"], m["gia_ngay"], m["gia_nguon"], m["gia_ct"] = (round(g[0], 2), g[1], g[2], g[3]) if g else (None, None, None, "")
        orn = {k for k, (_, t) in ten.items() if TU_LOC in t.lower() and not LA_67.search(t)}
        giu = orn | ql
        # Năm nay chỉ hiện mẫu đang quản lý; năm trước giữ cả bộ ornament làm tập mẫu để khớp.
        nam_nay = str(NAM_NAY)
        asin_ngay = []
        tong = {}
        # Sale + ads năm nay: ngày ĐÃ CÓ file Sellerboard Dashboard thì dùng file (đầy đủ giá, ads, lãi — so 25/11: Postgres
        # thiếu giá đơn pending, Shinavie dừng từ 21/11, 630PM/Shinavie không có ads). Postgres chỉ lấp ngày chưa có file.
        pv = {r["acc"]: (r["tu"], r["den"]) for r in c.execute("SELECT * FROM pg_pham_vi")}
        # Chỉ dùng Postgres cho ngày mà Postgres THỰC SỰ có số của acc đó (sale và ads xét riêng) — ngày thiếu thì giữ số file.
        co_sale = {(r[0], r[1]) for r in c.execute("SELECT acc, ngay FROM pg_acc WHERE sales > 0 OR units > 0")}
        co_ads = {(r[0], r[1]) for r in c.execute("SELECT acc, ngay FROM pg_acc WHERE ad_spent > 0")}
        phu_pg = lambda a, d: (a, d) in co_ads
        pgv = {}
        rong = lambda: {"sales": 0.0, "units": 0, "ads": 0.0, "ads_sp": 0.0, "ads_sd": 0.0, "ads_sb": 0.0, "sales_ppc": 0.0, "units_ppc": 0}
        for r in c.execute("SELECT * FROM pg_sale"):
            if (r["acc"], r["asin"]) in ql:
                o = pgv.setdefault((r["acc"], r["ngay"], r["asin"]), rong()); o["sales"] += r["sales"]; o["units"] += r["units"]
        # Sale theo từng đơn (AmazonOrderItem): giá thật của đơn đã có giá + đơn pending (chưa có giá) × giá bán gần nhất của
        # chính mẫu đó (đơn có giá gần nhất, tới ngày đó). Bỏ đơn huỷ. Không có bảng đơn thì giữ SkuDailySales.
        don = {}
        for r in c.execute("SELECT * FROM pg_don ORDER BY ngay"):
            if (r["acc"], r["asin"]) in ql and "cancel" not in (r["trang_thai"] or "").lower():
                x = don.setdefault((r["acc"], r["ngay"], r["asin"]), [0.0, 0, 0])
                x[0] += r["tien"] or 0; x[1] += r["so_luong"] or 0; x[2] += r["sl_co_gia"] or 0
        gia_gan, gia_moc = {}, {}
        for (a_, d_, s_) in sorted(don, key=lambda k: k[1]):
            t_, sl_, cg_ = don[(a_, d_, s_)]
            if cg_:
                gia_moc[(a_, s_)] = t_ / cg_  # giá/cái của các đơn đã có giá trong ngày (đơn chưa có giá: tien = 0)
            gia_gan[(a_, d_, s_)] = gia_moc.get((a_, s_))
        co_don = {(a_, d_) for (a_, d_, _) in don}
        for (a_, d_, s_), (t_, sl_, cg_) in don.items():
            o = pgv.setdefault((a_, d_, s_), rong())
            g_ = gia_gan.get((a_, d_, s_))
            if g_ is None:  # trước ngày này mẫu chưa có đơn nào có giá → lấy giá mới nhất của mẫu
                g_ = gia_moc.get((a_, s_))
            o["sales"] = round(t_ + (sl_ - cg_) * (g_ or 0), 2)
            o["don_chua_gia"] = sl_ - cg_
            if not o["units"]:  # ngày SkuDailySales chưa có (vd hôm nay) → units theo số cái của đơn
                o["units"] = sl_
        co_sale |= co_don  # ngày có bảng đơn (kể cả hôm nay, khi báo cáo ngày chưa về) cũng tính là có số sale
        for k_, o in pgv.items():
            if (k_[0], k_[1]) in co_don and (k_[0], k_[1], k_[2]) not in don:
                o["sales"] = 0.0  # ngày có bảng đơn mà mẫu không có đơn (trừ huỷ)
        LOAI_ADS = {"SPONSORED_PRODUCTS": "ads_sp", "SPONSORED_DISPLAY": "ads_sd", "SPONSORED_BRANDS": "ads_sb"}
        for r in c.execute("SELECT * FROM pg_ads"):
            if (r["acc"], r["asin"]) in ql:
                o = pgv.setdefault((r["acc"], r["ngay"], r["asin"]), rong())
                o["ads"] += r["spend"]; o[LOAI_ADS.get(r["loai"], "ads_sb" if "BRAND" in (r["loai"] or "") else "ads_sp")] += r["spend"]
                o["sales_ppc"] += r["sales"]; o["units_ppc"] += r["units"]
        dong_sb = []
        co_file = set()
        gia = {}  # giá trung bình từng mẫu theo file (đơn pending trên Postgres chưa có giá)
        for r in c.execute("SELECT * FROM sb ORDER BY ngay"):
            r = dict(r)
            if r["ngay"][:4] == nam_nay:
                co_file.add((r["acc"], r["ngay"]))
                g = gia.setdefault((r["acc"], r["asin"]), [0.0, 0])
                g[0] += r["sales"] or 0; g[1] += r["units"] or 0
            dong_sb.append(r)
        gia_acc = {}
        for (a_, _), (sv, uv) in gia.items():
            x = gia_acc.setdefault(a_, [0.0, 0]); x[0] += sv; x[1] += uv
        def gia_mau(a_, s_):
            sv, uv = gia.get((a_, s_), (0, 0))
            if uv >= 3:
                return sv / uv
            sv, uv = gia_acc.get(a_, (0, 0))
            return sv / uv if uv else 0
        for (a, d, s_), o in pgv.items():
            if (a, d) in co_file or not ((a, d) in co_sale or (a, d) in co_ads):
                continue
            if (a, d) not in co_sale:
                o = {**o, "sales": 0.0, "units": 0}
            if (a, d) not in co_ads:
                o = {**o, **{f: 0 for f in ("ads", "ads_sp", "ads_sd", "ads_sb", "sales_ppc", "units_ppc")}}
            if (a, d) not in co_don:  # chưa có bảng đơn → đơn pending tính tạm theo giá trung bình mẫu như trước
                o = {**o, "sales": max(o["sales"], round(o["units"] * gia_mau(a, s_), 2))}
            o.pop("don_chua_gia", None)
            dong_sb.append({"acc": a, "ngay": d, "asin": s_, **o, "sales_org": o["sales"] - o["sales_ppc"], "loi_nhuan": 0.0, "sessions": 0, "tu_pg": 1})
        dong_sb.sort(key=lambda r: r["ngay"])
        # Lãi theo List COGS (người dùng chốt 25/11/2026): Lãi = NetProfit − Cost of Goods Sellerboard (âm) − số cái × COGS List.
        # Áp cho MỌI ngày có cột Cost of Goods; ngày chưa có cột đó (file tải trước 25/11) hoặc mẫu không có trong List → giữ NetProfit.
        import cogs as _cogs
        tra = _cogs._Bang(c, {(m["acc"], m["asin"]): m["ma"] for m in mau}) if c.execute("SELECT 1 FROM cogs LIMIT 1").fetchone() else None
        lai_cogs = {"theo_list": 0, "chua_co_cogs_sb": 0, "khong_co_trong_list": 0}
        # Lãi ước tính (cột riêng cạnh Lãi): Sale − phí Amazon/cái × số cái − Ads − COGS List × số cái.
        # Phí/cái = TRUNG VỊ của (NetProfit − Sale + Ads − Cost of Goods) ÷ số cái trên từng dòng mẫu×ngày của file Sellerboard
        # đã tải, theo acc (gồm phí bán, phí FBA, hoàn tiền, khuyến mãi). Trung vị để bỏ qua ngày Amazon thu phí một lần
        # (ngày 01, phí nhập kho…): thử 15–23/11 — Shinewis lệch ±$7/ngày, Shinavie 20–23/11 lệch $8–32/ngày.
        import statistics as _st
        # Dòng lấy từ API không có SKU → dùng SKU của mẫu (file Sellerboard mới nhất, hoặc SKU đã lưu) để khớp List COGS
        sku_mau = {(m["acc"], m["asin"]): (ten.get((m["acc"], m["asin"])) or ("", ""))[0] or m.get("sku") or "" for m in mau}
        gia_list = lambda r: (tra.gia(r["acc"], r["ngay"], r["asin"], r.get("sku") or sku_mau.get((r["acc"], r["asin"]), ""))[0] if tra else None)
        # Phí/cái theo acc = TRUNG VỊ của phí/cái từng NGÀY (cộng cả acc trong ngày) của 14 ngày có file gần nhất, bỏ ngày 01
        # và ngày < 5 cái. Thử 12–23/11 (25/11/2026): ngày thường lệch ±$8–16 so với Lãi thật; trung vị theo từng dòng lệch tới $400.
        ngay_phi = {}
        for r in dong_sb:
            if r["ngay"][:4] != nam_nay or r.get("tu_pg") or r["ngay"][8:] == "01" or not r.get("units") or (r["acc"], r["asin"]) not in ql:
                continue
            g = gia_list(r)
            cogs_sb = r["cogs"] if r.get("cogs") is not None else (-(r["units"]) * g if g is not None else None)
            if cogs_sb is None:
                continue
            x = ngay_phi.setdefault((r["acc"], r["ngay"]), [0.0, 0])
            x[0] += (r["loi_nhuan"] or 0) - (r["sales"] or 0) + (r["ads"] or 0) - cogs_sb; x[1] += r["units"]
        hoc_acc = {}
        for (a_, d_), (f_, u_) in sorted(ngay_phi.items(), key=lambda kv: kv[0][1]):
            if u_ >= 5:
                hoc_acc.setdefault(a_, []).append(f_ / u_)
        phi_acc = {a_: _st.median(v[-14:]) for a_, v in hoc_acc.items() if len(v) >= 3}
        phi_cai = lambda a_, s_: phi_acc.get(a_)
        # Ngày lấy từ API mà acc không có ads trên API (630PM, Shinavie): Lãi ước tính trừ ads ƯỚC theo TACoS
        # (trung vị TACoS từng ngày của 14 ngày có file gần nhất). Cột Ads vẫn giữ số thật (0) — chỉ Lãi ước tính dùng số ước.
        ngay_tacos = {}
        for r in dong_sb:
            if r["ngay"][:4] != nam_nay or r.get("tu_pg") or (r["acc"], r["asin"]) not in ql:
                continue
            x = ngay_tacos.setdefault((r["acc"], r["ngay"]), [0.0, 0.0]); x[0] += r["ads"] or 0; x[1] += r["sales"] or 0
        tacos_ngay = {}
        for (a_, d_), (ad_, sa_) in sorted(ngay_tacos.items(), key=lambda kv: kv[0][1]):
            if sa_ > 50:
                tacos_ngay.setdefault(a_, []).append(ad_ / sa_)
        tacos_acc = {a_: _st.median(v[-14:]) for a_, v in tacos_ngay.items() if len(v) >= 3}
        lai_cogs_ads_uoc = 0
        for r in dong_sb:
            if r["ngay"][:4] != nam_nay or (r["acc"], r["asin"]) not in ql:
                continue
            u = r.get("units") or 0
            ph = phi_cai(r["acc"], r["asin"])
            g = gia_list(r)
            if g is None and r.get("cogs") is not None and u:
                g = -r["cogs"] / u
            ads_dung = r["ads"] or 0
            if r.get("tu_pg") and (r["acc"], r["ngay"]) not in co_ads and r["acc"] in tacos_acc:
                ads_dung = (r["sales"] or 0) * tacos_acc[r["acc"]]
                lai_cogs_ads_uoc += 1
            if ph is None:
                # Acc chưa có file Sellerboard để học phí (vd SEAVEN chỉ có số từ sheet): dùng bộ chi phí tab P&L sheet Seaven —
                # referral 15% + VAT 1,5% + refund 2% + TNCN 0,5% của sale; FBA $2,77 + lưu kho $0,03 + CP khác $0,30 mỗi cái.
                phi_tien = -((r["sales"] or 0) * 0.19 + u * 3.10)
                g = g if g is not None else 1.20
            else:
                phi_tien = u * ph
            r["lai_uoc"] = round((r["sales"] or 0) + phi_tien - ads_dung - u * (g or 0), 2)
            if g is not None and r["ngay"] >= _UOC_TAM.get("g_ngay", {}).get((r["acc"], r["asin"]), ""):
                _UOC_TAM.setdefault("g", {})[(r["acc"], r["asin"])] = g
                _UOC_TAM.setdefault("g_ngay", {})[(r["acc"], r["asin"])] = r["ngay"]
        _UOC.update(phi=dict(phi_acc), tacos=dict(tacos_acc), g=dict(_UOC_TAM.get("g", {})), luc=time.time())
        if tra:
            for r in dong_sb:
                if r["ngay"][:4] != nam_nay or r.get("tu_pg") or (r["acc"], r["asin"]) not in ql or not (r.get("units") or r.get("cogs")):
                    continue
                if r.get("cogs") is None:
                    lai_cogs["chua_co_cogs_sb"] += 1
                    continue
                g, _ = tra.gia(r["acc"], r["ngay"], r["asin"], r.get("sku"))
                if g is None:
                    lai_cogs["khong_co_trong_list"] += 1
                    continue
                r["loi_nhuan"] = (r["loi_nhuan"] or 0) - (r["cogs"] or 0) - (r["units"] or 0) * g
                lai_cogs["theo_list"] += 1
        for r in dong_sb:
            k = (r["acc"], r["asin"])
            if k not in (ql if r["ngay"][:4] == nam_nay else giu):
                continue
            nam = int(r["ngay"][:4])
            d = dt.date.fromisoformat(r["ngay"])
            khop = (d + dt.timedelta(days=364 * (2026 - nam))).isoformat()
            if r["units"] or r["ads"] or r["sales"] or r["sessions"]:
                asin_ngay.append([r["acc"], nam, khop, r["asin"], r["sales"], r["units"], r["ads"], r["loi_nhuan"],
                                  r["sessions"], r["sales_ppc"], r["units_ppc"], r.get("lai_uoc")])
            t = tong.setdefault((r["acc"], nam, r["ngay"], khop), [0.0] * 10)
            for i, f in enumerate(["sales", "sales_org", "sales_ppc", "units", "ads", "ads_sp", "ads_sd", "ads_sb", "loi_nhuan", "sessions"]):
                t[i] += r[f] or 0
        # Số 2025 (file Sellerboard Summary) là TỔNG ornament MỌI store — trước đây gắn nhãn 630PM. Gắn lại "Toàn bộ store".
        # 2026 của "Toàn bộ store" = tổng ornament mọi account US trên database BOHcom (bảng pg_tong, đồng bộ 16:30).
        TB = "Toàn bộ store"
        ngay = [[TB if n == NAM_NAY - 1 else a, n, d, k, *[round(x, 2) for x in v]] for (a, n, d, k), v in sorted(tong.items(), key=lambda x: (x[0][2], x[0][0]))]
        tong_store = {}
        for r in c.execute("SELECT ngay, SUM(sales) s, SUM(units) u, SUM(ads) a, SUM(ads_sales) ap FROM pg_tong GROUP BY ngay ORDER BY ngay"):
            d_ = dt.date.fromisoformat(r["ngay"])
            ngay.append([TB, NAM_NAY, r["ngay"], r["ngay"], round(r["s"], 2), round(r["s"] - r["ap"], 2), round(r["ap"], 2), r["u"],
                         round(r["a"], 2), round(r["a"], 2), 0, 0, 0, 0])
        for r in c.execute("SELECT store, MIN(ngay) tu, MAX(ngay) den, SUM(sales) s, SUM(units) u, SUM(ads) a FROM pg_tong GROUP BY store ORDER BY s DESC"):
            tong_store[r["store"]] = {"tu": r["tu"], "den": r["den"], "sales": round(r["s"], 2), "units": r["u"], "ads": round(r["a"], 2)}
        ads = [[r["acc"], r["ngay"], r["asin"], r["impressions"], r["clicks"], r["spend"], r["sales"], r["orders"], r["units"]]
               for r in c.execute("SELECT * FROM ads ORDER BY ngay") if (r["acc"], r["asin"]) in ql and not phu_pg(r["acc"], r["ngay"])]
        ads += [[r["acc"], r["ngay"], r["asin"], r["i"], r["c"], round(r["sp"], 2), round(r["sa"], 2), r["o"], r["u"]]
                for r in c.execute("SELECT acc, ngay, asin, SUM(impressions) i, SUM(clicks) c, SUM(spend) sp, SUM(sales) sa, "
                                   "SUM(orders) o, SUM(units) u FROM pg_ads GROUP BY acc, ngay, asin ORDER BY ngay")
                if (r["acc"], r["asin"]) in ql and phu_pg(r["acc"], r["ngay"])]
        dot = [dict(r) for r in c.execute("SELECT * FROM dot_di ORDER BY lan")]
        ton = [[r["acc"], r["ngay"], r["asin"], r["available"], r["reserved"], r["inbound"]]
               for r in c.execute("SELECT * FROM ton_kho ORDER BY ngay") if (r["acc"], r["asin"]) in ql]
        ton_pg, nguon = nguon_ton(ql)
        if ton_pg is not None:
            # Acc có trên Postgres → tồn kho tự động; acc không có (vd SEAVEN) → giữ tồn kho từ file Stock history
            co_pg = {a.lower() for a in nguon.get("acc_pg", [])}
            ton = ton_pg + [t for t in ton if t[0].lower() not in co_pg]
        du_pg = lambda a, d: (a, d) in co_sale and (a, d) in co_ads
        ads_acc = [dict(r) for r in c.execute("SELECT * FROM ads_acc ORDER BY ngay")]
        co_file_acc = {(r["acc"], r["ngay"]) for r in ads_acc}
        chia = lambda a, b: a / b if b else 0
        for r in c.execute("SELECT * FROM pg_acc ORDER BY ngay"):
            if du_pg(r["acc"], r["ngay"]) and (r["acc"], r["ngay"]) not in co_file_acc:
                ads_acc.append({"acc": r["acc"], "ngay": r["ngay"], "sales": r["sales"], "ppc_sales": r["ppc_sales"],
                                "organic": r["sales"] - r["ppc_sales"], "ad_spent": r["ad_spent"], "cr": chia(r["ads_orders"], r["clicks"]),
                                "cpc": chia(r["ad_spent"], r["clicks"]), "tacos": chia(r["ad_spent"], r["sales"]) * 100,
                                "roas": chia(r["ppc_sales"], r["ad_spent"]), "ppc_acos": chia(r["ad_spent"], r["ppc_sales"]), "nguon": "postgres"})
        ads_acc.sort(key=lambda r: r["ngay"])
        # Tồn theo ngày (Postgres FbaInventoryHistory) của mẫu quản lý: [acc, asin, ngay, Available + Reserved + Inbound]
        ton_ngay = [[r["acc"], r["asin"], r["ngay"], (r["av"] or 0) + (r["res"] or 0) + (r["inb"] or 0)]
                    for r in c.execute("SELECT * FROM pg_ton_ngay WHERE ngay >= ? ORDER BY acc, asin, ngay", (nam_nay + "-10-25",))
                    if (r["acc"], r["asin"]) in ql]
        ngay_file_lai = sorted({(r[0], r[1]) for r in c.execute("SELECT DISTINCT acc, ngay FROM sb WHERE ngay >= ?", (nam_nay + "-01-01",))})
        di_sl = [[r["acc"], r["asin"], r["lan"], r["so_luong"]] for r in c.execute("SELECT * FROM di_sl")]
        tay = [[r["acc"], r["asin"], r["truong"], r["gia_tri"]] for r in c.execute("SELECT * FROM danh_gia_tay")]
        db_tay = [[r["acc"], r["asin"], r["so_luong"], r["du_bao_mo_hinh"], r["ton"], r["ghi_chu"], (r["nguoi"] or "").split("@")[0], r["luc"]]
                  for r in c.execute("SELECT * FROM du_bao_tay ORDER BY id")]
        tl = [dict(r) for r in c.execute("SELECT * FROM tai_len ORDER BY id DESC LIMIT 60")]
        for r in tl:
            b = bi_thay_boi(c, r)
            r["bi_thay"] = {"luc": b["luc"], "ten_file": b["ten_file"]} if b else None
            r.pop("van_tay", None)
        phu = {}
        for r in c.execute("SELECT acc, substr(ngay,1,4) nam, MIN(ngay) tu, MAX(ngay) den, COUNT(DISTINCT ngay) n, "
                           "COUNT(DISTINCT asin) so_asin, ROUND(SUM(sales), 2) sales, SUM(units) units FROM sb GROUP BY acc, nam"):
            phu.setdefault("sellerboard", []).append(dict(r))
        for r in c.execute("SELECT acc, MIN(ngay) tu, MAX(ngay) den, COUNT(DISTINCT ngay) n FROM ads GROUP BY acc"):
            phu.setdefault("ads", []).append(dict(r))
        for r in c.execute("SELECT acc, MIN(ngay) tu, MAX(ngay) den, COUNT(DISTINCT ngay) n FROM ads_acc GROUP BY acc"):
            phu.setdefault("ads_acc", []).append(dict(r))
        for r in c.execute("SELECT acc, MIN(ngay) tu, MAX(ngay) den, COUNT(DISTINCT ngay) n FROM ton_kho GROUP BY acc"):
            phu.setdefault("ton_kho", []).append(dict(r))
    san_pham = [[a, s, *ten.get((a, s), ("", ""))] for (a, s) in sorted(giu)]
    return {
        "cot": {
            "ngay": ["acc", "nam", "ngay", "ngay_khop", "sales", "sales_org", "sales_ppc", "units", "ads", "ads_sp", "ads_sd", "ads_sb", "loi_nhuan", "sessions"],
            "asin_ngay": ["acc", "nam", "ngay_khop", "asin", "sales", "units", "ads", "loi_nhuan", "sessions", "sales_ppc", "units_ppc", "lai_uoc"],
            "ads_ngay": ["acc", "ngay", "asin", "impressions", "clicks", "spend", "sales", "orders", "units"],
            "san_pham": ["acc", "asin", "sku", "ten"],
        },
        "ngay": ngay, "asin_ngay": asin_ngay, "ads_ngay": ads, "san_pham": san_pham,
        "ds_acc": ds_acc(), "mau_quan_ly": mau, "dot_di": dot, "ton_kho": ton, "ads_acc": ads_acc, "di_sl": di_sl, "danh_gia_tay": tay, "du_bao_tay": db_tay, "tai_len": tl, "pham_vi": phu, "cai_dat": cai_dat(), "du_an": ds_du_an(),
        "nguon_ton": nguon,
        "nguon_sale": {"pham_vi": {a: {"tu": t, "den": d} for a, (t, d) in pv.items()}, "dong_bo": _trang_thai_pg(c), "hom_nay": _trang_thai_pg(c, "pg_hom_nay")},
        "ngay_file_lai": [list(x) for x in ngay_file_lai],
        "ton_ngay": ton_ngay,
        "tong_store": tong_store,
        "lai_cogs": {**lai_cogs, "phi_cai_acc": {a_: round(v, 2) for a_, v in phi_acc.items()},
                     "tacos_acc": {a_: round(v, 4) for a_, v in tacos_acc.items()}, "dong_ads_uoc": lai_cogs_ads_uoc},
    }


def loc_du_an(d: dict, ten: str) -> dict:
    """Trang dự án chỉ nhận số của dự án đó (điện thoại đỡ phải tải + tính ~5MB của mọi dự án).
    Giống bộ lọc cũ ở trình duyệt: số 2026 chỉ giữ các acc có mẫu của dự án; số 2025 (tham chiếu dự báo) và
    "Toàn bộ store" giữ nguyên. Mẫu của dự án khác chỉ gửi vài cột để mục Dự án ở tab Dữ liệu vẫn đếm được."""
    ql = [m for m in d["mau_quan_ly"] if m.get("du_an") == ten]
    acc = {m["acc"] for m in ql}
    giu = lambda a, nam: a == "Toàn bộ store" or str(nam) == "2025" or a in acc
    d["ngay"] = [r for r in d["ngay"] if giu(r[0], r[1])]
    d["asin_ngay"] = [r for r in d["asin_ngay"] if giu(r[0], r[1])]
    for k in ("ads_ngay", "san_pham", "ton_kho", "di_sl", "du_bao_tay", "ngay_file_lai", "ton_ngay"):
        d[k] = [r for r in d.get(k) or [] if r[0] in acc]
    d["ads_acc"] = [r for r in d.get("ads_acc") or [] if r.get("acc") in acc]
    d["ds_acc"] = [a for a in d.get("ds_acc") or [] if a in acc]
    pv = (d.get("nguon_sale") or {}).get("pham_vi")
    if pv:
        d["nguon_sale"]["pham_vi"] = {a: v for a, v in pv.items() if a in acc}
    d["mau_quan_ly"] = [m if m.get("du_an") == ten else {k: m.get(k) for k in ("acc", "asin", "ma", "nguoi", "du_an")}
                        for m in d["mau_quan_ly"]]
    return d


def loc_rank(r: dict, ten: str) -> dict:
    """Rank chỉ của các ASIN thuộc dự án."""
    con = {m["asin"].upper() for m in du_lieu_mau_du_an(ten)}
    return {**r, "asin": {a: v for a, v in (r.get("asin") or {}).items() if a.upper() in con}}


def plan_ngay(du_an: str = "") -> dict:
    """Kế hoạch bán theo ngày × ASIN (nhập từ tab "Tracking Kế hoạch bán theo ngày"). Trang dự án chỉ lấy mẫu của dự án."""
    giu = {(m["acc"], m["asin"]) for m in du_lieu_mau_du_an(du_an)} if du_an else None
    with ket_noi() as c:
        rows = [list(r) for r in c.execute("SELECT acc, asin, ngay, units, doanh_thu, ads, loi_nhuan FROM plan_ngay ORDER BY ngay")
                if giu is None or (r[0], r[1]) in giu]
        r_ = c.execute("SELECT v FROM cai_dat WHERE k='plan_ngay_nap'").fetchone()
    return {"cot": ["acc", "asin", "ngay", "units", "doanh_thu", "ads", "loi_nhuan"], "rows": rows, "nap": json.loads(r_[0]) if r_ else None}


def gon_rank(r: dict) -> dict:
    """Gửi gọn chữ của ô rank, trình duyệt dựng lại (raw_gon): "Page p No n" suy ra được từ vị trí → null,
    "Not In Top 150" (phần lớn các ô) → "~"."""
    def gon(k):
        raw = [None if (p_ is not None and x == f"Page {(p_ - 1) // 48 + 1} No {(p_ - 1) % 48 + 1}")
               else "~" if x == "Not In Top 150" else x
               for p_, x in zip(k.get("pos") or [], k.get("raw") or [])]
        return {**k, "raw": raw}
    return {**r, "raw_gon": 1, "asin": {a: {**v, "kw": [gon(k) for k in v.get("kw") or []]} for a, v in (r.get("asin") or {}).items()}}


def du_lieu_mau_du_an(ten: str) -> list:
    """Danh sách mẫu (acc, asin) thuộc dự án — theo bảng phân nhóm, mẫu chưa phân nhóm theo người phụ trách chính."""
    with ket_noi() as c:
        mau = [dict(r) for r in c.execute("SELECT acc, asin, nguoi FROM mau")]
        pn = {(r["acc"], r["asin"]): r for r in c.execute("SELECT * FROM phan_nhom")}
    da_nguoi = {}
    for x in ds_du_an():
        if x.get("nguoi"):
            da_nguoi.setdefault(x["nguoi"], x["ten"])
    out = []
    for m in mau:
        p_ = pn.get((m["acc"], m["asin"]))
        nguoi = (p_["nguoi"] if p_ and p_["nguoi"] else None) or m.get("nguoi") or "Nguyễn Khánh"
        da = (p_["du_an"] if p_ and p_["du_an"] else "") or da_nguoi.get(nguoi, "")
        if da == ten:
            out.append(m)
    return out


# ---------------------------------------------------------------- sao lưu / khôi phục (chuyển sang service mới)

def sao_luu() -> bytes:
    """Zip gồm kho.db (chụp nhất quán bằng sqlite backup) + thư mục ảnh."""
    import tempfile
    import zipfile
    with tempfile.TemporaryDirectory() as tmp:
        ban = Path(tmp) / "kho.db"
        with ket_noi() as c, sqlite3.connect(ban) as dich:
            c.backup(dich)
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            z.write(ban, "kho.db")
            thu_muc = DATA_DIR / "anh"
            if thu_muc.is_dir():
                for f in sorted(thu_muc.iterdir()):
                    if f.is_file():
                        z.write(f, "anh/" + f.name, compress_type=zipfile.ZIP_STORED)
        return buf.getvalue()


def kho_trong() -> bool:
    """Chưa có gì do người dùng tạo: không có số Sellerboard, không có lần tải file, không có số đi hàng / đánh giá tay.
    Danh sách mẫu chép tự động từ Sheet1 KHÔNG tính — bản sao lưu có đủ mẫu đó nên được phép ghi đè."""
    if not DB_PATH.exists():
        return True
    try:
        with sqlite3.connect(DB_PATH) as c:
            for b in ("sb", "tai_len", "di_sl", "danh_gia_tay"):
                try:
                    if c.execute(f"SELECT 1 FROM {b} LIMIT 1").fetchone():
                        return False
                except sqlite3.OperationalError:  # bảng chưa có
                    pass
            return True
    except sqlite3.Error:
        return True


def khoi_phuc_tu(url: str) -> str:
    """Kho đang trống → tải bản sao lưu từ service cũ và đặt vào DATA_DIR. Kho đã có dữ liệu thì không đụng."""
    import zipfile
    if not kho_trong():
        return "bỏ qua — kho đã có dữ liệu"
    req = urllib.request.Request(url, headers={"User-Agent": "ppc-bsv-2026-khoi-phuc"})
    with urllib.request.urlopen(req, timeout=300) as r:
        data = r.read()
    z = zipfile.ZipFile(io.BytesIO(data))
    ten = z.namelist()
    if "kho.db" not in ten:
        raise RuntimeError("bản sao lưu không có kho.db")
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "anh").mkdir(exist_ok=True)
    tam = DATA_DIR / "kho.db.khoi-phuc"
    tam.write_bytes(z.read("kho.db"))
    with sqlite3.connect(tam) as c:
        if c.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise RuntimeError("kho.db trong bản sao lưu bị hỏng")
    for duoi in ("", "-wal", "-shm"):
        p = Path(str(DB_PATH) + duoi)
        if p.exists():
            p.unlink()
    tam.replace(DB_PATH)
    so_anh = 0
    for n in ten:
        if n.startswith("anh/") and "/" not in n[4:] and n[4:] and ".." not in n:
            (DATA_DIR / "anh" / n[4:]).write_bytes(z.read(n))
            so_anh += 1
    return f"đã khôi phục kho.db ({len(data) // 1024} KB zip) + {so_anh} ảnh"


def lich_su_ton(acc: str, asin: str) -> dict:
    """Tồn theo ngày của 1 mẫu từ Postgres (FbaInventoryHistory) — cho biểu đồ ở khung chi tiết."""
    if not nguon_pg.bat():
        return {"nguon": "file", "dong": []}
    pg = nguon_pg.du_lieu() or {}
    acc_id = next((v for k, v in (pg.get("id") or {}).items() if k.lower() == acc.lower()), None)
    if not acc_id:
        return {"nguon": "postgres", "dong": [], "loi": f"không thấy account {acc} trên Postgres"}
    return {"nguon": "postgres", "dong": nguon_pg.lich_su_ton(acc_id, asin.upper())}


# Đọc / nạp file tải lên nằm ở nap_file.py (tách riêng cho cộng tác viên); giữ tên cũ kho.<hàm> cho mọi nơi đang gọi.
from nap_file import (  # noqa: E402
    BANG_LOAI, CanNgay, TEN_LOAI, THANG, _bang_chinh, _cot, _doc_ngay, _ngay_mot, _ngay_thang_ten, _ngay_tu_ten, _norm, _so, acc_tu_ten, bi_thay_boi, doan_acc, doc_ads, doc_ads_acc, doc_sellerboard, doc_ton_kho, nhan_dang, nhap_file, xoa_tai_len,
)
