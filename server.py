#!/usr/bin/env python3
"""
Sale Ornament 2026 — dự báo mùa Noel + đánh giá từng mẫu theo ngày.

Chạy ở máy:   python3 server.py              (http://127.0.0.1:8796, không cần đăng nhập)
Trên Railway: đặt BRO_AUTH_URL + BRO_AUTH_API_KEY, gắn Volume và DATA_DIR=/data.

Biến môi trường:
  DATA_DIR            thư mục chứa kho.db (Railway: mount Volume vào /data rồi đặt DATA_DIR=/data)
  SHEET_PPC_ID        sheet PPC-10K3D BSV-BOH (đọc Sheet1 = danh sách mẫu, tab Ranking = rank)
  SHEET_PPC_GID_MAU   gid Sheet1 (mặc định 0)
  SHEET_PPC_GID_RANK  gid tab Ranking (mặc định 2076978018)
  PORT, HOST          cổng / địa chỉ bind
Chỉ dùng thư viện chuẩn Python 3.10+.
"""
from __future__ import annotations

import gzip
import json
import os
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

import auth
import kho

GOC = Path(__file__).resolve().parent
WEB = GOC / "web"
PORT = int(os.environ.get("PORT", "8796"))
MAX_UPLOAD = 40 * 1024 * 1024
TINH = {"/": ("index.html", "text/html; charset=utf-8"), "/index.html": ("index.html", "text/html; charset=utf-8"),
        "/app.js": ("app.js", "text/javascript; charset=utf-8"), "/shim.js": ("shim.js", "text/javascript; charset=utf-8"),
        "/danh_gia.js": ("danh_gia.js", "text/javascript; charset=utf-8"), "/bang.js": ("bang.js", "text/javascript; charset=utf-8"), "/main.js": ("main.js", "text/javascript; charset=utf-8"), "/authui.js": ("authui.js", "text/javascript; charset=utf-8")}


def _json(o) -> bytes:
    return json.dumps(o, ensure_ascii=False, separators=(",", ":")).encode()


class H(BaseHTTPRequestHandler):
    def _gui(self, code, body: bytes, ctype="application/json; charset=utf-8", extra=None):
        if len(body) > 2048 and "gzip" in (self.headers.get("Accept-Encoding") or "") and ctype.startswith(("application/json", "text/")):
            body = gzip.compress(body, 6)
            extra = {**(extra or {}), "Content-Encoding": "gzip"}
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _loi(self, code, tin):
        return self._gui(code, _json({"loi": tin}))

    def _nguoi(self) -> str:
        s = auth.session(self)
        return (s or {}).get("user", {}).get("email", "") if isinstance((s or {}).get("user"), dict) else str((s or {}).get("user") or "")

    def do_GET(self):
        p = self.path.split("?")[0]
        if auth.handle_routes(self):
            return
        if p == "/api/me":
            return self._gui(200, _json(auth.me(self)))
        if p == "/healthz":
            return self._gui(200, b"ok", "text/plain")
        ok, _ = auth.guard(self, p, "GET")
        if not ok:
            return
        if p in TINH:
            f, ct = TINH[p]
            return self._gui(200, (WEB / f).read_bytes(), ct)
        try:
            if p == "/api/du-lieu":
                return self._gui(200, _json(kho.du_lieu()))
            if p == "/api/rank":
                return self._gui(200, _json(kho.ranking("tai-lai" in self.path)))
        except Exception as e:
            traceback.print_exc()
            return self._loi(500, f"Lỗi máy chủ: {e}")
        self._loi(404, "không có")

    do_HEAD = do_GET

    def _body(self) -> bytes:
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_UPLOAD:
            raise kho.LoiNhap("file lớn hơn 40 MB")
        return self.rfile.read(n) if n > 0 else b""

    def do_POST(self):
        p = self.path.split("?")[0]
        if auth.handle_routes(self):
            return
        ok, _ = auth.guard(self, p, "POST")
        if not ok:
            return
        try:
            if p == "/api/tai-len":
                data = self._body()
                if not data:
                    return self._loi(400, "File rỗng")
                ten = os.path.basename(unquote(self.headers.get("X-Filename") or "").replace("\\", "/")).strip()
                acc = unquote(self.headers.get("X-Acc") or "").strip() or None
                ngay = unquote(self.headers.get("X-Ngay") or "").strip() or None
                nam = unquote(self.headers.get("X-Nam") or "").strip()
                return self._gui(200, _json(kho.nhap_file(data, ten, acc, ngay, self._nguoi(), int(nam) if nam else kho.NAM_NAY)))
            if p == "/api/mau/anh":
                return self._gui(200, _json(kho.cap_nhat_anh()))
            if p == "/api/mau/nhap-sheet":
                return self._gui(200, _json(kho.nhap_mau_tu_sheet()))
            d = json.loads(self._body() or b"{}")
            if p == "/api/mau/xoa":
                return self._gui(200, _json({"so_mau": kho.xoa_mau(d.get("items"))}))
            if p == "/api/mau/them":
                return self._gui(200, _json(kho.them_mau(d)))
            if p == "/api/danh-gia":
                kho.luu_danh_gia(d, self._nguoi())
                return self._gui(200, _json({"ok": True}))
            if p == "/api/di-hang/o":
                return self._gui(200, _json({"so_o": kho.luu_di_sl(d.get("items"), self._nguoi())}))
            if p == "/api/di-hang/dot":
                kho.luu_dot(d)
                return self._gui(200, _json({"ok": True}))
            if p == "/api/cai-dat":
                return self._gui(200, _json(kho.luu_cai_dat(d)))
        except kho.LoiNhap as e:
            return self._loi(400, str(e))
        except (ValueError, KeyError) as e:
            return self._loi(400, f"Dữ liệu không hợp lệ: {e}")
        except Exception as e:
            traceback.print_exc()
            return self._loi(500, f"Lỗi máy chủ: {e}")
        self._loi(404, "không có")

    def log_message(self, fmt, *a):
        if "/healthz" not in (a[0] if a else ""):
            super().log_message(fmt, *a)


def main():
    kho.khoi_tao()
    if kho.SHEET_ID and kho.thieu_anh():
        import threading
        def _anh():
            try:
                print("  ảnh mẫu: tự điền ảnh còn thiếu từ Sheet1 —", kho.cap_nhat_anh())
            except Exception as e:
                print("  ảnh mẫu: lỗi —", e)
        threading.Thread(target=_anh, daemon=True).start()
    host = os.environ.get("HOST", "0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
    auth.init(host)
    print(f"Sale Ornament 2026: http://{host}:{PORT}  kho={kho.DB_PATH}")
    print(f"  auth    : {'bro-auth ' + auth.BASE_URL if auth.enabled() else 'TẮT — công khai, không đăng nhập'}")
    ThreadingHTTPServer((host, PORT), H).serve_forever()


if __name__ == "__main__":
    main()
