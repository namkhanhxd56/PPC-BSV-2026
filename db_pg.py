# -*- coding: utf-8 -*-
"""
db_pg.py — doc du lieu ton kho tu Postgres cho PPC-BSV-2026.

Cai dat: them vao requirements.txt
    psycopg[binary]>=3.1

Bien moi truong can co:
    SALES_DB_URL = postgresql://ppc_reader:...@postgres.railway.internal:5432/railway
"""

import os
from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

DSN = os.environ.get("SALES_DB_URL") or os.environ.get("DATABASE_URL")

# Pool dung chung cho ca app. Postgres mac dinh max_connections ~100 va
# da co BOHcom + dashboard dung chung, nen giu pool nho.
_pool = None


def _lay_pool():
    global _pool
    if _pool is None:
        if not DSN:
            raise RuntimeError("Chua dat bien SALES_DB_URL")
        _pool = ConnectionPool(
            DSN,
            min_size=0,
            max_size=3,
            open=True,
            timeout=15,
            # CHỈ ĐỌC: mọi phiên đều ở chế độ read-only — lỡ có câu lệnh ghi cũng bị Postgres từ chối.
            # Database dùng chung với BOHcom; app này không bao giờ ghi / migrate.
            kwargs={"row_factory": dict_row, "connect_timeout": 10,
                    "options": "-c default_transaction_read_only=on -c statement_timeout=20000"},
        )
    return _pool


@contextmanager
def ket_noi():
    with _lay_pool().connection() as conn:
        yield conn


def truy_van(sql, params=None):
    """Chay SELECT, tra ve list[dict]."""
    with ket_noi() as conn:
        with conn.cursor() as cur:
            cur.execute(sql, params or ())
            return cur.fetchall()


def co_ket_noi():
    """Kiem tra ket noi. Dung cho health check hoac fallback sang SQLite."""
    try:
        truy_van("SELECT 1 AS ok")
        return True
    except Exception:
        return False


# ---------------------------------------------------------------- tai khoan

def danh_sach_acc(chi_dang_hoat_dong=True):
    """Danh sach tai khoan Amazon, dung do dropdown 'Acc'.

    label co dang '630PM - US'; ten_ngan la phan truoc dau gach.
    """
    sql = """
        SELECT id, label, marketplace, "countryCode", "isActive"
        FROM "AmazonAccount"
        {dieu_kien}
        ORDER BY label
    """.format(dieu_kien='WHERE "isActive"' if chi_dang_hoat_dong else "")

    rows = truy_van(sql)
    for r in rows:
        nhan = r.get("label") or ""
        # tach '630PM - US' -> '630PM'; chap nhan ca dau gach ngang dai
        for dau in ("—", "–", "-"):
            if dau in nhan:
                nhan = nhan.split(dau)[0]
                break
        r["ten_ngan"] = nhan.strip()
    return rows


def tim_acc_id(ten):
    """Doi '630PM' thanh id cuid. Tra ve None neu khong thay."""
    for r in danh_sach_acc(chi_dang_hoat_dong=False):
        if r["ten_ngan"].lower() == str(ten).strip().lower():
            return r["id"]
    return None


# ------------------------------------------------------------------ ton kho

def ton_kho_hien_tai(acc_id=None):
    """Tong ton kho FBA hien tai.

    Tra ve dict: so_sku, onhand, available, reserved, inbound, researching.
    acc_id = None -> gop tat ca tai khoan.
    """
    sql = """
        SELECT count(DISTINCT s."skuId")           AS so_sku,
               COALESCE(sum(s.onhand), 0)          AS onhand,
               COALESCE(sum(s.fulfillable), 0)     AS available,
               COALESCE(sum(s.reserved), 0)        AS reserved,
               COALESCE(sum(s.inbound), 0)         AS inbound,
               COALESCE(sum(s.researching), 0)     AS researching
        FROM "FbaInventorySnapshot" s
        WHERE (%s::text IS NULL OR s."amazonAccountId" = %s)
    """
    rows = truy_van(sql, (acc_id, acc_id))
    return rows[0] if rows else {}


def ton_kho_theo_sku(acc_id=None, gioi_han=500):
    """Ton kho chi tiet tung SKU, sap xep theo so luong ban duoc giam dan."""
    sql = """
        SELECT s."skuId",
               s."sellerSku",
               s.asin,
               s.onhand,
               s.fulfillable   AS available,
               s.reserved,
               s.inbound,
               s.researching
        FROM "FbaInventorySnapshot" s
        WHERE (%s::text IS NULL OR s."amazonAccountId" = %s)
        ORDER BY s.fulfillable DESC NULLS LAST
        LIMIT %s
    """
    return truy_van(sql, (acc_id, acc_id, gioi_han))


def ton_kho_theo_ngay(tu_ngay, den_ngay, acc_id=None):
    """Lich su ton kho theo ngay, dung ve bieu do.

    tu_ngay / den_ngay: chuoi 'YYYY-MM-DD' hoac datetime.date.
    Khoang lay la [tu_ngay, den_ngay] — bao gom ca ngay cuoi.
    """
    sql = """
        SELECT h.date::date                        AS ngay,
               COALESCE(sum(h.onhand), 0)          AS onhand,
               COALESCE(sum(h.reserved), 0)        AS reserved,
               COALESCE(sum(h.inbound), 0)         AS inbound,
               COALESCE(sum(h.researching), 0)     AS researching
        FROM "FbaInventoryHistory" h
        WHERE h.date >= %s
          AND h.date <  (%s::date + INTERVAL '1 day')
          AND (%s::text IS NULL OR h."amazonAccountId" = %s)
        GROUP BY 1
        ORDER BY 1
    """
    return truy_van(sql, (tu_ngay, den_ngay, acc_id, acc_id))


def ton_kho_noi_dia():
    """Ton thanh pham tai kho rieng (ngoai Amazon)."""
    sql = """
        SELECT "skuId", "localOnHand", "updatedAt"
        FROM "FinishedGoodStock"
        WHERE "localOnHand" > 0
        ORDER BY "localOnHand" DESC
    """
    return truy_van(sql)


# ------------------------------------------------------------------- chay thu

if __name__ == "__main__":
    import json

    print("Ket noi:", "OK" if co_ket_noi() else "THAT BAI")

    accs = danh_sach_acc()
    print("\nSo tai khoan:", len(accs))
    for a in accs[:10]:
        print("  ", a["ten_ngan"], "->", a["id"])

    acc_id = tim_acc_id("630PM")
    print("\n630PM =", acc_id)

    print("\nTon kho 630PM:")
    print(json.dumps(ton_kho_hien_tai(acc_id), indent=2, default=str))

    print("\nTon kho tat ca tai khoan:")
    print(json.dumps(ton_kho_hien_tai(), indent=2, default=str))

    print("\n5 ngay gan nhat cua 630PM:")
    for r in ton_kho_theo_ngay("2026-11-18", "2026-11-22", acc_id):
        print("  ", r)
