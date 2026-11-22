"""Đọc bảng thô từ .xlsx / .csv chỉ bằng thư viện chuẩn (chép từ Kho Keyword)."""
from __future__ import annotations

import csv
import html
import io
import re
import zipfile


class LoiDocFile(Exception):
    pass


def _xlsx_sheets(data: bytes) -> list[tuple[str, list[list[str]]]]:
    """Đọc mọi sheet của xlsx → [(tên, rows)], không cần openpyxl."""
    z = zipfile.ZipFile(io.BytesIO(data))
    with z:
        try:
            raw = z.read("xl/sharedStrings.xml").decode("utf-8", "replace")
            shared = [html.unescape("".join(re.findall(r"<t[^>]*>(.*?)</t>", si, re.S)))
                      for si in re.findall(r"<si>(.*?)</si>", raw, re.S)]
        except KeyError:
            shared = []
        wb = z.read("xl/workbook.xml").decode("utf-8", "replace")
        rels = z.read("xl/_rels/workbook.xml.rels").decode("utf-8", "replace")
        rid2t = {}
        for m in re.finditer(r"<Relationship\b[^>]*>", rels):
            tag = m.group(0)
            i, t = re.search(r'Id="([^"]+)"', tag), re.search(r'Target="([^"]+)"', tag)
            if i and t:
                rid2t[i.group(1)] = t.group(1)
        out = []
        for m in re.finditer(r"<sheet\b[^>]*>", wb):
            tag = m.group(0)
            name = re.search(r'name="([^"]*)"', tag)
            rid = re.search(r'r:id="([^"]+)"', tag)
            if not rid or rid.group(1) not in rid2t:
                continue
            tgt = rid2t[rid.group(1)]
            path = tgt.lstrip("/") if tgt.startswith("/") else "xl/" + tgt
            try:
                xml = z.read(path).decode("utf-8", "replace")
            except KeyError:
                continue
            out.append((html.unescape(name.group(1) if name else ""), _xlsx_rows(xml, shared)))
        return out


def _col_so(col: str) -> int:
    n = 0
    for ch in col:
        n = n * 26 + ord(ch) - 64
    return n


def _xlsx_rows(xml: str, shared: list[str]) -> list[list[str]]:
    rows = []
    for rm in re.finditer(r"<row\b[^>]*>(.*?)</row>", xml, re.S):
        cells = {}
        for cm in re.finditer(r'<c\b([^>]*?)(?:/>|>(.*?)</c>)', rm.group(1), re.S):
            attrs, inner = cm.group(1), cm.group(2) or ""
            ref = re.search(r'r="([A-Z]+)\d+"', attrs)
            if not ref:
                continue
            if 't="inlineStr"' in attrs:
                val = html.unescape("".join(re.findall(r"<t[^>]*>(.*?)</t>", inner, re.S)))
            else:
                v = re.search(r"<v>(.*?)</v>", inner, re.S)
                if not v:
                    val = ""
                elif 't="s"' in attrs:
                    k = int(v.group(1))
                    val = shared[k] if 0 <= k < len(shared) else ""
                else:
                    val = html.unescape(v.group(1))
            cells[_col_so(ref.group(1))] = val
        if cells:
            rows.append([cells.get(i, "") for i in range(1, max(cells) + 1)])
    return rows


def _csv_rows(data: bytes) -> list[list[str]]:
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            text = data.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    # file xuất từ Excel VN hay dùng ; hoặc tab
    first = text.split("\n", 3)[:3]
    delim = max([",", ";", "\t"], key=lambda d: sum(l.count(d) for l in first))
    return list(csv.reader(io.StringIO(text), delimiter=delim))


def doc_bang(data: bytes) -> list[tuple[str, list[list[str]]]]:
    """Trả [(tên sheet, rows)] cho xlsx, [("", rows)] cho csv."""
    if data[:2] == b"PK":
        try:
            return _xlsx_sheets(data)
        except (zipfile.BadZipFile, KeyError) as e:
            raise LoiDocFile(f"không đọc được xlsx: {e}")
    if data[:8] == b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1":
        raise LoiDocFile("file .xls đời cũ — mở bằng Excel rồi lưu lại dạng .xlsx hoặc .csv")
    return [("", _csv_rows(data))]
