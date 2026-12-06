/* Chọn ô và copy kiểu sheet cho các bảng xem số (Đánh giá, Dự báo):
   - Kéo chuột trên các ô để chọn một vùng; Shift + bấm để nới vùng.
   - Cmd/Ctrl + bấm tiêu đề cột: chọn cả cột; thêm Shift để chọn nhiều cột liền nhau.
   - Cmd/Ctrl + C: copy vùng đang chọn dạng bảng (dán thẳng vào Google Sheets / Excel). Chọn cả cột thì kèm dòng tiêu đề.
   - CHON.copyDong(table, các <tr>) / CHON.copyBang(table): copy dòng / cả bảng kèm tiêu đề. */
window.CHON = (() => {
  let hienTai = null; /* { table, r0, c0, r1, c1, caCot } */
  let keo = false, daKeo = false;
  /* Ô điền tay (Đánh giá, Ghi chú, Tự phân nhóm): bấm vào là gõ; giữ chuột kéo sang ô khác (hoặc Shift + bấm) là chọn vùng như sheet */
  let choKeo = null; /* { table, td, r, c } khi nhấn chuột trong ô nhập, chưa kéo ra ngoài */

  const sach = (t) => String(t ?? '').replace(/[▾▼↓↑⟳↻▸✎]/g, '').replace(/\s*\n\s*/g, ' · ').replace(/\t/g, ' ').replace(/^[\s·]+|[\s·]+$/g, '');
  /* Giá trị copy của một ô: ô nhập lấy chữ trong ô, ảnh để trống, còn lại lấy chữ hiển thị */
  function giaTri(td) {
    if (!td) return '';
    const o = td.querySelector('textarea, input:not([type=checkbox])');
    if (o) return sach(o.value);
    if (td.querySelector('input[type=checkbox]') && !td.innerText.trim()) return '';
    return sach(td.innerText);
  }
  const dongThan = (table) => [...table.tBodies[0]?.rows || []];
  /* Tiêu đề theo đúng thứ tự cột của thân bảng (nhóm cột ngày lấy nhãn ngày ở hàng tiêu đề thứ 2) */
  function tieuDe(table) {
    const h = table.tHead?.rows || [];
    if (!h.length) return [];
    const r2 = h[1] ? [...h[1].cells] : [];
    let k = 0;
    const out = [];
    for (const th of h[0].cells) {
      if (th.colSpan > 1) for (let i = 0; i < th.colSpan; i++) out.push(sach(r2[k++]?.innerText));
      else out.push(sach(th.innerText));
    }
    return out;
  }
  /* Cột (trong thân bảng) ứng với một ô tiêu đề hàng 1 */
  function cotCuaTh(th) {
    let c = 0;
    for (const x of th.parentElement.cells) { if (x === th) return [c, c + x.colSpan - 1]; c += x.colSpan; }
    return null;
  }
  const vung = () => ({ ra: Math.min(hienTai.r0, hienTai.r1), rb: Math.max(hienTai.r0, hienTai.r1), ca: Math.min(hienTai.c0, hienTai.c1), cb: Math.max(hienTai.c0, hienTai.c1) });

  function boChon() {
    if (!hienTai) return;
    for (const td of hienTai.table.querySelectorAll('.o-chon')) td.classList.remove('o-chon');
    hienTai = null;
  }
  function ve() {
    if (!hienTai) return;
    const { table } = hienTai, { ra, rb, ca, cb } = vung();
    for (const td of table.querySelectorAll('.o-chon')) td.classList.remove('o-chon');
    dongThan(table).forEach((tr, r) => {
      if (r < ra || r > rb) return;
      for (let c = ca; c <= cb && c < tr.cells.length; c++) tr.cells[c].classList.add('o-chon');
    });
  }
  function tsv(table, rows, ca, cb, kemTieuDe) {
    const lines = [];
    if (kemTieuDe) lines.push(tieuDe(table).slice(ca, cb + 1).join('\t'));
    for (const tr of rows) { const l = []; for (let c = ca; c <= cb; c++) l.push(giaTri(tr.cells[c])); lines.push(l.join('\t')); }
    return lines.join('\n');
  }
  async function ghiClipboard(text, tin) {
    try { await navigator.clipboard.writeText(text); thongBao(tin); }
    catch { thongBao('Trình duyệt chặn copy — bấm vào vùng đã chọn rồi nhấn Cmd/Ctrl + C.', true); }
  }

  function gan(table) {
    if (!table || table.dataset.chonO) return;
    table.dataset.chonO = '1';
    table.classList.add('chon-o');
    const viTri = (td) => { const tr = td.parentElement; return [dongThan(table).indexOf(tr), td.cellIndex]; };
    table.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const th = e.target.closest('thead th');
      if (th && (e.metaKey || e.ctrlKey) && !e.target.closest('.keo-cot')) {
        /* Cmd/Ctrl + bấm tiêu đề: chọn cả cột (Shift: nới thêm cột) */
        e.preventDefault(); e.stopPropagation();
        const cc = cotCuaTh(th); if (!cc) return;
        const n = dongThan(table).length - 1;
        if (e.shiftKey && hienTai?.table === table && hienTai.caCot) { hienTai.c1 = cc[0] > hienTai.c0 ? cc[1] : cc[0]; }
        else { boChon(); hienTai = { table, r0: 0, r1: n, c0: cc[0], c1: cc[1], caCot: true }; }
        ve(); return;
      }
      const td = e.target.closest('tbody td');
      if (td && td.classList.contains('c-tay') && e.target.closest('input, textarea') && !e.target.closest('.keo-o')) {
        const [r, c] = viTri(td);
        if (r < 0) return;
        if (e.shiftKey) {
          /* Shift + bấm: nới vùng từ ô đang chọn / ô đang gõ tới ô này */
          const goc = hienTai?.table === table ? null : document.activeElement?.closest?.('tbody td.c-tay');
          if (hienTai?.table === table || goc) {
            e.preventDefault();
            if (goc) { const [r0, c0] = viTri(goc); boChon(); hienTai = { table, r0, c0, r1: r, c1: c, caCot: false }; }
            else { hienTai.r1 = r; hienTai.c1 = c; hienTai.caCot = false; }
            document.activeElement?.blur?.(); ve(); return;
          }
        }
        boChon(); choKeo = { table, td, r, c }; return;
      }
      if (!td || e.target.closest('input, textarea, select, button, a, label, .keo-cot, .keo-o')) return;
      const [r, c] = viTri(td);
      if (r < 0) return;
      if (e.shiftKey && hienTai?.table === table) { hienTai.r1 = r; hienTai.c1 = c; hienTai.caCot = false; ve(); e.preventDefault(); return; }
      boChon();
      hienTai = { table, r0: r, c0: c, r1: r, c1: c, caCot: false };
      keo = true; daKeo = false; ve();
    }, true);
    /* Cmd/Ctrl + bấm tiêu đề để chọn cột thì không sắp xếp */
    table.addEventListener('click', (e) => { if (e.target.closest('thead') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); } }, true);
    table.addEventListener('mouseover', (e) => {
      if (choKeo?.table === table) {
        const td = e.target.closest('tbody td');
        if (td && td !== choKeo.td) {
          /* Kéo từ ô nhập sang ô khác: bỏ chế độ gõ, chuyển sang chọn vùng */
          document.activeElement?.blur?.(); window.getSelection()?.removeAllRanges();
          hienTai = { table, r0: choKeo.r, c0: choKeo.c, r1: choKeo.r, c1: choKeo.c, caCot: false };
          choKeo = null; keo = true; daKeo = true;
        } else return;
      }
      if (!keo || hienTai?.table !== table) return;
      const td = e.target.closest('tbody td'); if (!td) return;
      const [r, c] = viTri(td);
      if (r < 0 || (r === hienTai.r1 && c === hienTai.c1)) return;
      hienTai.r1 = r; hienTai.c1 = c; daKeo = true;
      window.getSelection()?.removeAllRanges();
      ve();
    });
    /* Vừa kéo chọn xong thì không mở khung chi tiết / không nhảy tới mẫu */
    table.addEventListener('click', (e) => { if (daKeo && e.target.closest('tbody')) { e.preventDefault(); e.stopPropagation(); daKeo = false; } }, true);
  }
  window.addEventListener('mouseup', () => { keo = false; choKeo = null; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') boChon(); });
  document.addEventListener('mousedown', (e) => { if (hienTai && !e.target.closest('table.chon-o') && !e.target.closest('.nb-btn-sm')) boChon(); });
  document.addEventListener('copy', (e) => {
    if (!hienTai || !hienTai.table.isConnected) return;
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return;
    if (String(window.getSelection() || '').trim() && !hienTai) return;
    const { ra, rb, ca, cb } = vung();
    e.clipboardData.setData('text/plain', tsv(hienTai.table, dongThan(hienTai.table).slice(ra, rb + 1), ca, cb, hienTai.caCot));
    e.preventDefault();
    thongBao(`Đã copy ${rb - ra + 1} dòng × ${cb - ca + 1} cột${hienTai.caCot ? ' (kèm tiêu đề)' : ''}.`);
  });

  return {
    gan, boChon,
    /* Các ô đang chọn của một bảng (để bảng tự xử lý phím Delete) */
    oDangChon(table) {
      if (!hienTai || hienTai.table !== table) return [];
      const { ra, rb, ca, cb } = vung(), out = [];
      dongThan(table).forEach((tr, r) => { if (r >= ra && r <= rb) for (let c = ca; c <= cb && c < tr.cells.length; c++) out.push(tr.cells[c]); });
      return out;
    },
    copyDong(table, trs) {
      const n = Math.max(0, ...dongThan(table).map((tr) => tr.cells.length)) - 1;
      ghiClipboard(tsv(table, trs, 0, n, true), `Đã copy ${trs.length} dòng (kèm tiêu đề).`);
    },
    copyBang(table) {
      const rows = dongThan(table), n = Math.max(0, ...rows.map((tr) => tr.cells.length)) - 1;
      ghiClipboard(tsv(table, rows, 0, n, true), `Đã copy cả bảng: ${rows.length} dòng (kèm tiêu đề) — dán thẳng vào Google Sheets / Excel.`);
    },
  };
})();
