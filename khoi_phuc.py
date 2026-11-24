"""Khôi phục kho từ file zip sao lưu (tải lên tay ở trang /khoi-phuc).

Tool chạy công khai nên chỉ nhận khi kho CHƯA có số liệu do người dùng tạo (kho.kho_trong()):
khôi phục xong một lần là đóng, không ai ghi đè được nữa.
Ghi vào kho đang chạy bằng sqlite backup API, không cần khởi động lại.
"""
from __future__ import annotations

import io
import sqlite3
import tempfile
import zipfile
from pathlib import Path

import kho

_ANH_HOP_LE = {".jpg", ".png", ".webp", ".gif"}


def khoi_phuc_zip(data: bytes) -> dict:
    if not kho.kho_trong():
        raise kho.LoiNhap("kho đã có số liệu — không khôi phục đè. Chỉ khôi phục được khi kho còn trống.")
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        raise kho.LoiNhap("file không phải zip sao lưu")
    if "kho.db" not in z.namelist():
        raise kho.LoiNhap("zip không có kho.db")
    with tempfile.TemporaryDirectory() as tmp:
        ban = Path(tmp) / "kho.db"
        ban.write_bytes(z.read("kho.db"))
        with sqlite3.connect(ban) as src:
            if src.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                raise kho.LoiNhap("kho.db trong zip bị hỏng")
            so = {b: src.execute(f"SELECT COUNT(*) FROM {b}").fetchone()[0] for b in ("mau", "sb", "tai_len")}
            with kho._khoa:
                if not kho.kho_trong():
                    raise kho.LoiNhap("kho vừa có số liệu — không khôi phục đè")
                kho.DATA_DIR.mkdir(parents=True, exist_ok=True)
                dich = sqlite3.connect(kho.DB_PATH, timeout=30)
                try:
                    src.backup(dich)
                finally:
                    dich.close()
    thu_muc = kho.DATA_DIR / "anh"
    thu_muc.mkdir(exist_ok=True)
    so_anh = 0
    for n in z.namelist():
        ten = n[4:] if n.startswith("anh/") else ""
        if ten and "/" not in ten and ".." not in ten and Path(ten).suffix.lower() in _ANH_HOP_LE:
            (thu_muc / ten).write_bytes(z.read(n))
            so_anh += 1
    kho.khoi_tao()  # bổ sung bảng/cột mới nếu bản sao lưu cũ hơn code
    return {"ok": True, "mau": so["mau"], "dong_sellerboard": so["sb"], "lan_tai": so["tai_len"], "anh": so_anh}
