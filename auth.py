"""Phân tầng quyền cho Sale Ornament 2026, dựa trên bro-auth.

Hai quyết định thiết kế đáng giải thích:

1. GÁC MỘT CHỖ, KHÔNG RẢI. Bảng ROUTES dưới đây map path → (capability, mức).
   `guard()` được gọi đúng một lần ở đầu do_GET/do_POST. Rải require() ra 25
   endpoint thì sớm muộn cũng quên một cái, và một cái quên là một lỗ hở.

2. MẶC ĐỊNH CHẶN. Path không khai trong ROUTES vẫn đòi đăng nhập (mức view của
   sale.view). Thêm endpoint mới mà quên khai quyền thì nó bị CHẶN, chứ không
   phải hở ra. Sai theo hướng an toàn.

Chế độ không-auth: chỉ bật khi (a) chưa cấu hình BRO_AUTH_URL, VÀ (b) server
đang bind loopback. Bind ra ngoài (tức là đã deploy) mà thiếu cấu hình thì
REFUSE khởi động — để không bao giờ vô tình đẩy một tool không khoá lên mạng.

Dùng CHUNG bro-auth với Content-Listing: cùng tài khoản, cùng vai. Nhưng
cookie phiên là host-only nên hai tool ở hai tên miền Railway khác nhau vẫn
phải đăng nhập riêng từng cái — cùng mật khẩu, hai lần gõ.
"""
import os
import sys
from pathlib import Path

# Client thuần stdlib. Ưu tiên vendor/ vì Railway chỉ deploy repo NÀY — repo
# bro-auth không có ở đó. Cạnh nhà thì lấy bản gốc để dev không phải copy tay.
_HERE = Path(__file__).parent
for _c in (_HERE.parent / "bro-auth" / "clients" / "python", _HERE / "vendor"):
    if (_c / "bro_auth.py").is_file():
        sys.path.insert(0, str(_c))
        break

try:
    from bro_auth import BroAuth
except ImportError:
    BroAuth = None

def _normalize_url(raw: str) -> str:
    """Railway hiển thị domain KHÔNG kèm scheme ("abc.up.railway.app"), nên
    người dùng copy vào là thiếu https:// và urllib nổ với "unknown url type"
    — thông báo chẳng chỉ ra sai ở đâu. Tự thêm cho xong.

    localhost/127.0.0.1 mặc định http vì máy không có chứng chỉ."""
    u = (raw or "").strip().rstrip("/")
    if not u or "://" in u:
        return u
    host = u.split("/")[0].split(":")[0]
    scheme = "http" if host in ("localhost", "127.0.0.1", "::1") else "https"
    return f"{scheme}://{u}"


BASE_URL = _normalize_url(os.environ.get("BRO_AUTH_URL"))
API_KEY = os.environ.get("BRO_AUTH_API_KEY") or ""

ROLES = ["ADMIN", "EDITOR", "VIEWER"]

# (id, label, group, defaults) — ĐÚNG hợp đồng validateRegistry của bro-auth:
#   id      /^[a-zA-Z0-9._-]{1,64}$/
#   label   chuỗi không rỗng   ← BẮT BUỘC, tên "name" bị từ chối
#   group   chuỗi không rỗng   ← BẮT BUỘC, dùng để gom nhóm trên trang /admin
#   defaults role phải nằm trong ROLES, mức chỉ none/view/edit
CAPS = [
    ("sale.view", "Xem dự báo và đánh giá sale", "Sale Ornament",
     {"ADMIN": "edit", "EDITOR": "edit", "VIEWER": "view"}),
    # Tải file lên là GHI vào kho chung: file sai acc/ngày làm cả nhóm đọc số sai.
    ("sale.upload", "Tải file Sellerboard / Ads, nhập danh sách mẫu", "Sale Ornament",
     {"ADMIN": "edit", "EDITOR": "edit", "VIEWER": "none"}),
    # Đi thêm hàng, mục tiêu rev, ngưỡng phân loại.
    ("sale.edit", "Ghi đi thêm hàng, mục tiêu, ngưỡng", "Sale Ornament",
     {"ADMIN": "edit", "EDITOR": "edit", "VIEWER": "none"}),
]

# path → (capability, mức tối thiểu). Path KHÔNG khai ở đây vẫn bị chặn ở
# mức view của sale.view — thêm endpoint mà quên khai thì nó đóng, không hở.
ROUTES = {
    "/": ("sale.view", "view"),
    "/index.html": ("sale.view", "view"),
    "/app.js": ("sale.view", "view"),
    "/shim.js": ("sale.view", "view"),
    "/danh_gia.js": ("sale.view", "view"),
    "/bang.js": ("sale.view", "view"),
    "/chi_tiet.js": ("sale.view", "view"),
    "/nhac.js": ("sale.view", "view"),
    "/hanh_trinh.js": ("sale.view", "view"),
    "/loc.js": ("sale.view", "view"),
    "/chon_o.js": ("sale.view", "view"),
    "/api/acc/them": ("sale.upload", "edit"),
    "/api/du-bao/luu": ("sale.view", "view"),
    "/api/du-bao/hanh-trinh": ("sale.view", "view"),
    "/api/du-bao/csv": ("sale.view", "view"),
    "/api/lich-su-nhom": ("sale.view", "view"),
    "/api/du-bao/do-chinh-xac": ("sale.view", "view"),
    "/api/du-bao/dieu-chinh.csv": ("sale.view", "view"),
    "/api/du-bao/dieu-chinh": ("sale.edit", "edit"),
    "/main.js": ("sale.view", "view"),
    "/so_sanh.js": ("sale.view", "view"),
    "/du_lieu.js": ("sale.view", "view"),
    "/api/du-lieu": ("sale.view", "view"),
    "/api/rank": ("sale.view", "view"),
    "/api/plan-ngay": ("sale.view", "view"),
    "/plan.js": ("sale.view", "view"),
    "/api/ton-lich-su": ("sale.view", "view"),
    "/api/pg/cot-gia": ("sale.upload", "edit"),
    "/api/pg/so-sanh": ("sale.view", "view"),
    "/api/pg/trang-thai": ("sale.view", "view"),
    "/api/cogs/so-sanh": ("sale.view", "view"),
    "/api/pg/dong-bo": ("sale.upload", "edit"),
    "/api/pg/hom-nay": ("sale.upload", "edit"),
    "/api/sao-luu": ("sale.upload", "edit"),
    "/khoi-phuc": ("sale.upload", "edit"),
    "/api/khoi-phuc": ("sale.upload", "edit"),
    "/api/tai-len": ("sale.upload", "edit"),
    "/api/mau/nhap-sheet": ("sale.upload", "edit"),
    "/api/mau/nhap-link": ("sale.upload", "edit"),
    "/api/mau/nhap-phan-nhom": ("sale.upload", "edit"),
    "/api/plan-ngay/nhap": ("sale.upload", "edit"),
    "/api/tai-len/xoa": ("sale.upload", "edit"),
    "/api/mau/xoa": ("sale.upload", "edit"),
    "/api/mau/anh": ("sale.upload", "edit"),
    "/api/mau/anh-len": ("sale.upload", "edit"),
    "/api/mau/tai-anh": ("sale.upload", "edit"),
    "/api/gia/tai-lai": ("sale.edit", "edit"),
    "/api/mau/sua": ("sale.upload", "edit"),
    "/api/mau/sua-asin": ("sale.upload", "edit"),
    "/api/anh-trang-thai": ("sale.view", "view"),
    "/api/mau/them": ("sale.upload", "edit"),
    "/api/danh-gia": ("sale.edit", "edit"),
    "/api/di-hang/o": ("sale.edit", "edit"),
    "/api/di-hang/dot": ("sale.edit", "edit"),
    "/api/cai-dat": ("sale.edit", "edit"),
    "/api/realtime": ("sale.view", "view"),
    "/api/du-an": ("sale.edit", "edit"),
}

# Hai path này GET đọc / POST ghi trên cùng một địa chỉ thì khai ở đây.
# Hiện không có path nào như vậy — giữ chỗ cho sau này.
POST_IS_WRITE: set = set()

# Tài nguyên trang login tự dùng. Quên là trang login trắng bóc vì CSS 403.
PUBLIC = {"/healthz", "/favicon.ico", "/authui.js"}

_auth = None


def configured() -> bool:
    return bool(BASE_URL and API_KEY and BroAuth)


def init(bind_host: str) -> None:
    """Dựng client. Chưa cấu hình bro-auth thì chạy CÔNG KHAI (người dùng chốt 22/11/2026:
    tool để public, không khoá). Muốn khoá lại chỉ cần đặt BRO_AUTH_URL + BRO_AUTH_API_KEY."""
    global _auth
    if not configured():
        if bind_host not in ("127.0.0.1", "localhost", "::1"):
            print(f"  auth    : CHẠY CÔNG KHAI — bind {bind_host}, không có đăng nhập; ai có link đều xem, tải file và sửa được")
        if BASE_URL and not API_KEY:
            print("  auth    : có BRO_AUTH_URL nhưng THIẾU BRO_AUTH_API_KEY → tắt auth")
        return

    _auth = BroAuth(
        BASE_URL, API_KEY,
        app_name="Sale Ornament 2026",
        # localhost dùng http nên cookie không đặt được cờ Secure.
        secure_cookie=bind_host not in ("127.0.0.1", "localhost", "::1"),
    )
    # register_app chỉ SEEDING mặc định quyền lên bro-auth. Hỏng thì
    # verify() vẫn gác đúng — capabilities rỗng nghĩa là chặn hết, tức là
    # fail-closed. Nên đừng để nó giết container: crash-loop khiến tool chết
    # hẳn chỉ vì bro-auth lỡ khởi động chậm hơn vài giây.
    try:
        res = _auth.register_app(ROLES, [
            {"id": i, "label": l, "group": g, "defaults": d} for i, l, g, d in CAPS
        ])
        if not res.get("ok"):
            print(f"  auth    : register_app lỗi — {res.get('error')}")
            print(f"  auth    : vẫn chạy tiếp; quyền sẽ rỗng cho tới khi đăng ký được")
    except Exception as e:
        print(f"  auth    : không gọi được {BASE_URL} — {e}")
        print(f"  auth    : vẫn chạy tiếp; /login sẽ báo lỗi cho tới khi auth service lên")


def enabled() -> bool:
    return _auth is not None


def handle_routes(handler) -> bool:
    """Trả True nghĩa là /login hoặc /logout đã trả lời xong."""
    return _auth.handle_auth_routes(handler) if _auth else False


def guard(handler, path: str, method: str):
    """Chặn nếu thiếu quyền. Trả (True, session) nếu được đi tiếp.

    Trả (False, None) khi ĐÃ tự gửi trả lời — nơi gọi chỉ cần return.
    """
    if not _auth:
        return True, None
    if path in PUBLIC:
        return True, None

    cap, need = ROUTES.get(path, ("sale.view", "view"))
    if method == "POST" and path in POST_IS_WRITE:
        need = "edit"

    sess = _auth.require(handler, cap, need)
    return (sess is not None), sess


def session(handler):
    return _auth.session(handler) if _auth else None


# Dữ liệu sale là CHUNG của nhóm, không tách theo người.

def me(handler) -> dict:
    """Cho giao diện biết được làm gì, để ẩn/hiện nút."""
    if not _auth:
        return {"auth": False, "caps": {i: "edit" for i, _, _, _ in CAPS}}
    s = _auth.session(handler)
    if not s:
        return {"auth": True, "user": None, "caps": {}}
    return {
        "auth": True,
        "user": s["user"], "role": s["role"],
        "caps": {i: s.get("capabilities", {}).get(i, "none") for i, _, _, _ in CAPS},
    }
