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
  SALES_DB_URL        Postgres dùng chung với BOHcom (chỉ đọc) → tồn kho + danh sách account tự động
  SAO_LUU_KEY         (service cũ) mở /api/sao-luu?khoa=… để tải zip kho.db + ảnh; ≥16 ký tự
  KHOI_PHUC_TU        (service mới) URL /api/sao-luu?khoa=… — kho trống lúc khởi động thì tự khôi phục
  PORT, HOST          cổng / địa chỉ bind
Chỉ dùng thư viện chuẩn Python 3.10+.
"""
from __future__ import annotations

import gzip
import json
import os
import threading
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

import auth
import kho
import khoi_phuc
import dong_bo
import cogs

GOC = Path(__file__).resolve().parent
WEB = GOC / "web"
PORT = int(os.environ.get("PORT", "8796"))
MAX_UPLOAD = 40 * 1024 * 1024
TINH = {"/": ("index.html", "text/html; charset=utf-8"), "/index.html": ("index.html", "text/html; charset=utf-8"),
        "/app.js": ("app.js", "text/javascript; charset=utf-8"), "/shim.js": ("shim.js", "text/javascript; charset=utf-8"),
        "/danh_gia.js": ("danh_gia.js", "text/javascript; charset=utf-8"), "/bang.js": ("bang.js", "text/javascript; charset=utf-8"), "/chi_tiet.js": ("chi_tiet.js", "text/javascript; charset=utf-8"), "/nhac.js": ("nhac.js", "text/javascript; charset=utf-8"), "/hanh_trinh.js": ("hanh_trinh.js", "text/javascript; charset=utf-8"), "/loc.js": ("loc.js", "text/javascript; charset=utf-8"), "/chon_o.js": ("chon_o.js", "text/javascript; charset=utf-8"), "/main.js": ("main.js", "text/javascript; charset=utf-8"), "/so_sanh.js": ("so_sanh.js", "text/javascript; charset=utf-8"), "/du_lieu.js": ("du_lieu.js", "text/javascript; charset=utf-8"), "/plan.js": ("plan.js", "text/javascript; charset=utf-8"), "/authui.js": ("authui.js", "text/javascript; charset=utf-8"), "/khoi-phuc": ("khoi_phuc.html", "text/html; charset=utf-8")}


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
        ds_da = kho.ds_du_an()
        if p.strip("/").lower() in {x["slug"] for x in ds_da}:  # trang dự án (/bsv-boh, /seaven…): cùng giao diện, lọc theo người care
            p = "/"
        if p in TINH:
            f, ct = TINH[p]
            body = (WEB / f).read_bytes()
            if f == "index.html":  # khung tab tách riêng (web/tab_*.html) + danh sách dự án cho ô chọn Dự án
                for ten in ("tab_so_sanh", "tab_du_lieu"):
                    body = body.replace(f"<!--TAB:{ten}-->".encode(), (WEB / f"{ten}.html").read_bytes(), 1)
                body = body.replace(b"<!--DU_AN-->", ("<script>window.DU_AN_DS=" + json.dumps(ds_da, ensure_ascii=False).replace("</", "<\\/") + "</script>").encode(), 1)
            return self._gui(200, body, ct)
        if p.startswith("/anh/"):
            parts = p.split("/")
            f = kho.file_anh(parts[2], parts[3]) if len(parts) == 4 else None
            if not f:
                return self._loi(404, "chưa có ảnh")
            ct = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp", "gif": "image/gif"}[f.suffix[1:]]
            body = f.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", ct)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "public, max-age=604800")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        try:
            if p == "/api/du-lieu":
                from urllib.parse import parse_qs
                da = parse_qs(self.path.partition("?")[2]).get("du_an", [""])[0]
                d = kho.du_lieu()
                return self._gui(200, _json(kho.loc_du_an(d, da) if da else d))
            if p == "/api/realtime":
                return self._gui(200, _json(kho.realtime("lam-moi" in (self.path.split("?") + [""])[1])))
            if p == "/api/anh-trang-thai":
                return self._gui(200, _json(kho.trang_thai_anh()))
            if p == "/api/du-bao/hanh-trinh":
                return self._gui(200, _json(kho.hanh_trinh_du_bao()))
            if p == "/api/du-bao/dieu-chinh.csv":
                body = kho.csv_du_bao_tay()
                self.send_response(200)
                self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header("Content-Disposition", 'attachment; filename="lich-su-chinh-du-bao.csv"')
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if p == "/api/du-bao/do-chinh-xac":
                return self._gui(200, _json(kho.do_chinh_xac()))
            if p == "/api/lich-su-nhom":
                return self._gui(200, _json(kho.lich_su_nhom()))
            if p == "/api/du-bao/csv":
                body = kho.csv_hanh_trinh()
                self.send_response(200)
                self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header("Content-Disposition", 'attachment; filename="hanh-trinh-du-bao.csv"')
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if p == "/api/cogs/so-sanh":
                return self._gui(200, _json(cogs.so_sanh()))
            if p == "/api/pg/trang-thai":
                return self._gui(200, _json({"luc": dong_bo.trang_thai().get("luc")}))
            if p == "/api/pg/cot-gia":
                import nguon_pg
                return self._gui(200, _json(nguon_pg.cot_gia()))
            if p == "/api/pg/so-sanh":
                return self._gui(200, _json(dong_bo.so_sanh()))
            if p == "/api/ton-lich-su":
                from urllib.parse import parse_qs
                q = parse_qs(self.path.partition("?")[2])
                return self._gui(200, _json(kho.lich_su_ton(q.get("acc", [""])[0], q.get("asin", [""])[0])))
            if p == "/api/sao-luu":
                # Chỉ mở khi service có đặt SAO_LUU_KEY và gọi đúng ?khoa=… — tool đang chạy công khai.
                from urllib.parse import parse_qs
                import hmac
                khoa = os.environ.get("SAO_LUU_KEY", "")
                gui = parse_qs(self.path.partition("?")[2]).get("khoa", [""])[0]
                if len(khoa) < 16 or not hmac.compare_digest(khoa, gui):
                    return self._loi(404, "không có")
                body = kho.sao_luu()
                self.send_response(200)
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Disposition", 'attachment; filename="ppc-bsv-2026-sao-luu.zip"')
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if p == "/api/plan-ngay":
                from urllib.parse import parse_qs
                return self._gui(200, _json(kho.plan_ngay(parse_qs(self.path.partition("?")[2]).get("du_an", [""])[0])))
            if p == "/api/rank":
                from urllib.parse import parse_qs
                da = parse_qs(self.path.partition("?")[2]).get("du_an", [""])[0]
                r = kho.ranking("tai-lai" in self.path)
                return self._gui(200, _json(kho.gon_rank(kho.loc_rank(r, da) if da else r)))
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
        if p == "/api/realtime/day":
            # Collector GoLogin (máy khác) đẩy snapshot hôm nay — xác thực bằng khoá riêng REALTIME_PUSH_KEY, không qua đăng nhập
            khoa = os.environ.get("REALTIME_PUSH_KEY", "").strip()
            import hmac
            if not khoa or not hmac.compare_digest(khoa, (self.headers.get("X-Realtime-Key") or "").strip()):
                return self._loi(401, "sai hoặc thiếu X-Realtime-Key")
            try:
                return self._gui(200, _json(kho.luu_rt_day(json.loads(self._body() or b"{}"))))
            except (kho.LoiNhap, ValueError) as e:
                return self._loi(400, str(e))
        ok, _ = auth.guard(self, p, "POST")
        if not ok:
            return
        try:
            if p == "/api/khoi-phuc":
                if not kho.kho_trong():
                    return self._loi(409, "kho đã có số liệu — không khôi phục đè")
                n = int(self.headers.get("Content-Length") or 0)
                if not 0 < n <= 500 * 1024 * 1024:
                    return self._loi(400, "file rỗng hoặc lớn hơn 500 MB")
                return self._gui(200, _json(khoi_phuc.khoi_phuc_zip(self.rfile.read(n))))
            if p == "/api/pg/dong-bo":
                return self._gui(200, _json(dong_bo.dong_bo("bấm tay")))
            if p == "/api/pg/hom-nay":
                return self._gui(200, _json(dong_bo.dong_bo_hom_nay("bấm tay")))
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
            if p == "/api/mau/anh-len":
                data = self._body()
                acc = unquote(self.headers.get("X-Acc") or "").strip()
                asin = unquote(self.headers.get("X-Asin") or "").strip()
                return self._gui(200, _json(kho.luu_anh(acc, asin, data)))
            if p == "/api/mau/tai-anh":
                threading.Thread(target=kho.tai_anh_ve, daemon=True).start()
                return self._gui(202, _json(kho.trang_thai_anh()))
            if p == "/api/mau/nhap-sheet":
                return self._gui(200, _json(kho.nhap_mau_tu_sheet()))
            if p == "/api/plan-ngay/nhap":
                import nguoi_ql
                d = json.loads(self._body() or b"{}")
                return self._gui(200, _json(nguoi_ql.nhap_plan_ngay(str(d.get("link") or ""))))
            if p == "/api/mau/nhap-phan-nhom":
                import nguoi_ql
                d = json.loads(self._body() or b"{}")
                return self._gui(200, _json(nguoi_ql.nhap_phan_nhom(str(d.get("link") or ""))))
            if p == "/api/mau/nhap-link":
                import nguoi_ql
                d = json.loads(self._body() or b"{}")
                return self._gui(200, _json(nguoi_ql.nhap(str(d.get("link") or ""), str(d.get("nguoi") or ""))))
            d = json.loads(self._body() or b"{}")
            if p == "/api/acc/them":
                return self._gui(200, _json({"acc": kho.them_acc(d.get("ten")), "ds_acc": kho.ds_acc()}))
            if p == "/api/du-bao/dieu-chinh":
                return self._gui(200, _json(kho.luu_du_bao_tay(d, self._nguoi())))
            if p == "/api/du-bao/luu":
                return self._gui(200, _json(kho.luu_du_bao(d)))
            if p == "/api/tai-len/xoa":
                return self._gui(200, _json(kho.xoa_tai_len(d.get("id"), self._nguoi())))
            if p == "/api/gia/tai-lai":
                return self._gui(200, _json(dong_bo.tai_lai_gia(str(d.get("acc", "")), str(d.get("asin", "")))))
            if p == "/api/mau/sua":
                return self._gui(200, _json(kho.sua_mau(d)))
            if p == "/api/mau/sua-asin":
                r = kho.sua_asin(d)
                # kéo lại sale/ads Postgres cho ASIN mới (chạy ngầm; đang đồng bộ thì bỏ qua, lần tự động sau sẽ kéo)
                threading.Thread(target=dong_bo.dong_bo, args=("đổi ASIN " + r["ma"],), daemon=True).start()
                return self._gui(200, _json(r))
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
            if p == "/api/du-an":
                return self._gui(200, _json({"du_an": kho.luu_du_an(d)}))
        except kho.CanNgay as e:  # tải file: không tự đọc được ngày → giao diện hỏi ngày
            return self._gui(400, _json({"loi": str(e), "can_ngay": True}))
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
    url_kp = os.environ.get("KHOI_PHUC_TU", "").strip()
    if url_kp:
        try:
            print("  khôi phục:", kho.khoi_phuc_tu(url_kp))
        except Exception as e:
            print("  khôi phục: LỖI —", e)
    kho.khoi_tao()
    def _chuyen_mot_lan():
        """Từ 22/11/2026 thông tin mẫu + ảnh sống trên tool (Volume); sheet chỉ còn dùng cho Ranking.
        Lúc khởi động: kho chưa có mẫu → chép Sheet1 một lần; mẫu có ID ảnh mà chưa có file → chép ảnh về Volume."""
        try:
            if kho.SHEET_ID and not kho.dem_mau():
                print("  mẫu    : kho trống — chép danh sách từ Sheet1 một lần:", kho.nhap_mau_tu_sheet())
            elif kho.SHEET_ID and kho.thieu_anh():
                print("  ảnh mẫu: điền ID ảnh còn thiếu từ Sheet1:", kho.cap_nhat_anh())
            print("  ảnh mẫu: chép ảnh về Volume:", kho.tai_anh_ve())
        except Exception as e:
            print("  khởi động: lỗi chép mẫu/ảnh —", e)
    threading.Thread(target=_chuyen_mot_lan, daemon=True).start()
    dong_bo.chay_nen()
    host = os.environ.get("HOST", "0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
    auth.init(host)
    print(f"Sale Ornament 2026: http://{host}:{PORT}  kho={kho.DB_PATH}")
    print(f"  auth    : {'bro-auth ' + auth.BASE_URL if auth.enabled() else 'TẮT — công khai, không đăng nhập'}")
    ThreadingHTTPServer((host, PORT), H).serve_forever()


if __name__ == "__main__":
    main()
