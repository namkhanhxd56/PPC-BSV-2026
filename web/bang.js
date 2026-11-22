/* Tab Đánh giá — bảng từng mẫu (ảnh, tích chọn xoá, lọc theo cột, cột ngày sổ/đóng, ô điền tay)
   và bảng đi hàng kiểu sheet (Lần 1..N, ngày chọn đi hàng, chọn vùng / copy / dán / xoá). */
(() => {
  const dmy = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
  const key = (r) => r.acc + '|' + r.asin;
  const anhUrl = (id, w) => (id ? `https://lh3.googleusercontent.com/d/${id}=w${w}` : '');
  const NHOM_CLS = { 'Ngôi sao': 'sao', 'Bò sữa': 'bo', 'Câu hỏi': 'hoi', 'Con chó': 'cho' };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const T = () => { const d = dash.data('dg_tong'); return d.status === 'ok' && d.data?.[0] ? d.data[0] : null; };
  const cacNgay = () => { const t = T(); const out = []; if (!t) return out; for (let d = t.tu; d <= t.den; d = DG.day(d, 1)) out.push(d); return out; };

  /* ---------- trạng thái bảng ---------- */
  const S = { sap: { f: 'sales', chieu: -1 }, loc: {}, tim: '', nhom: '', chon: new Set(), moDon: false, moAds: false };
  try { const l = JSON.parse(localStorage.getItem('sale-orn-bang') || '{}'); S.moDon = !!l.moDon; S.moAds = !!l.moAds; } catch {}
  const luuMo = () => { try { localStorage.setItem('sale-orn-bang', JSON.stringify({ moDon: S.moDon, moAds: S.moAds })); } catch {} };

  /* Cột: [khoá, tiêu đề, kiểu, lọc được?] — kiểu quyết định cách hiện và cách lọc */
  const COT = [
    ['chon', '', 'chon', false], ['anh', 'Ảnh', 'anh', false], ['ma', 'Mã', 's', true], ['asin', 'ASIN', 'asin', true],
    ['niche', 'Niche', 's', true], ['acc', 'Acc', 's', true], ['chay_ads', 'Chạy ads', 's', true], ['nhom', 'Nhóm', 'nhom', true],
    ['sales', 'Doanh thu', 'usd', true], ['units', 'Đơn', 'n', true], ['don_ngay', 'Đơn/ngày', 'n1', true],
    ['NGAY_DON', 'Đơn mỗi ngày', 'nhom-ngay', false],
    ['ads', 'Ads spend', 'usd', true],
    ['NGAY_ADS', 'Ads mỗi ngày', 'nhom-ngay', false],
    ['ads_sale_pct', 'Sale ads / tổng', 'p', true], ['tacos', 'TACoS', 'p', true], ['ctr', 'CTR', 'p2', true], ['cr_ads', 'CR ads', 'p', true],
    ['cr', 'CR (đơn/session)', 'p', true], ['loi_nhuan', 'Lãi', 'usd', true],
    ['rank_moi', 'Rank tốt nhất (mới nhất)', 'rank', true], ['rank_tot', 'Rank tốt nhất từ trước', 'rank2', true], ['nhom_rank', 'Nhóm rank', 's', true],
    ['du_bao_units', 'Dự báo đơn còn lại', 'n', true], ['di_hang', 'Đã đi thêm', 'n', true],
    ['danh_gia', 'Đánh giá', 'tay', true], ['ghi_chu_tay', 'Ghi chú', 'tay', true], ['them', '', 'btn', false],
  ];

  /* ---------- lọc ---------- */
  function khopLoc(v, q, kieu) {
    q = q.trim();
    if (!q) return true;
    if (q === '-' || q.toLowerCase() === 'trống') return v == null || v === '';
    const so = ['usd', 'n', 'n1', 'p', 'p2'].includes(kieu);
    if (so) {
      if (v == null) return false;
      const x = kieu === 'p' || kieu === 'p2' ? v * 100 : v;
      const m = q.replace(',', '.').match(/^(>=|<=|>|<|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:-\s*(-?\d+(?:\.\d+)?))?\s*%?$/);
      if (!m) return String(x).includes(q);
      const a = Number(m[2]);
      if (m[3] != null) return x >= a && x <= Number(m[3]);
      return { '>': x > a, '<': x < a, '>=': x >= a, '<=': x <= a, '=': x === a }[m[1] || '='] ?? x === a;
    }
    const s = String(v ?? '').toLowerCase();
    return q.toLowerCase().split(',').map((t) => t.trim()).filter(Boolean).some((t) => (t.startsWith('!') ? !s.includes(t.slice(1)) : s.includes(t)));
  }
  function dong() {
    const d = dash.data('dg_bang');
    if (d.status !== 'ok') return null;
    const R = d.data.filter((r) => {
      if (S.nhom && (r.nhom ?? 'Chưa đủ số') !== S.nhom) return false;
      if (S.tim && ![r.ma, r.asin, r.niche, r.sku, r.rank_kw, r.danh_gia, r.ghi_chu_tay].some((x) => (x || '').toLowerCase().includes(S.tim))) return false;
      for (const [f, q] of Object.entries(S.loc)) {
        const c = COT.find((x) => x[0] === f);
        if (c && !khopLoc(r[f], q, c[2])) return false;
      }
      return true;
    });
    const f = S.sap.f;
    return R.sort((a, b) => {
      const x = a[f], y = b[f];
      if ((x == null || x === '') && (y == null || y === '')) return 0;
      if (x == null || x === '') return 1;
      if (y == null || y === '') return -1;
      return (typeof x === 'string' ? x.localeCompare(y, 'vi') : x - y) * S.sap.chieu;
    });
  }
  window.BANG = { dong, S };

  /* ---------- tiêu đề + hàng lọc ---------- */
  dash.draw('dg-bang-head', (thead) => {
    const ngay = cacNgay();
    const h1 = el('tr'), h2 = el('tr', 'nb-loc');
    for (const [f, t, kieu, loc] of COT) {
      if (kieu === 'nhom-ngay') {
        const mo = f === 'NGAY_DON' ? S.moDon : S.moAds;
        const nut = el('button', 'nb-sap', (mo ? '▾ ' : '▸ ') + t);
        nut.type = 'button'; nut.title = mo ? 'Thu gọn các cột ngày' : 'Sổ ra từng ngày trong khoảng đang chọn';
        nut.addEventListener('click', () => { if (f === 'NGAY_DON') S.moDon = !S.moDon; else S.moAds = !S.moAds; luuMo(); dash.draw('dg-bang-head'); dash.draw('dg-bang'); });
        if (mo) {
          const th = el('th', 'nb-ngay-dau'); th.colSpan = ngay.length; th.append(nut); h1.append(th);
          for (const d of ngay) h2.append(el('th', 'nb-ngay', dmy(d)));
        } else { const th = el('th'); th.append(nut); h1.append(th); h2.append(el('th')); }
        continue;
      }
      const th = el('th', 'c-' + f + (['s', 'asin', 'nhom', 'rank', 'rank2', 'tay'].includes(kieu) ? ' trai' : ''));
      if (kieu === 'chon') {
        const cb = el('input'); cb.type = 'checkbox'; cb.setAttribute('aria-label', 'Chọn tất cả mẫu đang hiện');
        const R = dong() || [];
        cb.checked = R.length > 0 && R.every((r) => S.chon.has(key(r)));
        cb.addEventListener('change', () => { for (const r of dong() || []) cb.checked ? S.chon.add(key(r)) : S.chon.delete(key(r)); dash.draw('dg-bang'); dash.draw('dg-chon'); });
        th.append(cb);
      } else if (t) {
        const b = el('button', 'nb-sap', t + (S.sap.f === f ? (S.sap.chieu < 0 ? ' ↓' : ' ↑') : ''));
        b.type = 'button';
        b.addEventListener('click', () => { S.sap = { f, chieu: S.sap.f === f ? -S.sap.chieu : -1 }; dash.draw('dg-bang-head'); dash.draw('dg-bang'); dash.draw('di-luoi'); });
        th.append(b);
        if (f === 'rank_moi') {
          const sync = el('button', 'nb-sync', '⟳'); sync.type = 'button'; sync.title = 'Đồng bộ rank từ tab Ranking của sheet PPC'; sync.setAttribute('aria-label', sync.title);
          sync.addEventListener('click', async (e) => {
            e.stopPropagation(); sync.classList.add('quay'); sync.disabled = true;
            await API.napRank(true);
            const r = dash.data('rank'); thongBao(r.data?.loi ? 'Không đọc được tab Ranking: ' + r.data.loi : `Đã đồng bộ rank (${r.data?.cot_ngay?.length || 0} ngày check, mới nhất ${dmy(r.data?.cot_ngay?.at(-1))}).`, !!r.data?.loi);
          });
          th.append(sync);
        }
      }
      h1.append(th);
      const t2 = el('th', 'c-' + f);
      if (loc) {
        const i = el('input'); i.type = 'search'; i.value = S.loc[f] || '';
        i.placeholder = ['usd', 'n', 'n1', 'p', 'p2'].includes(kieu) ? 'vd >10' : 'lọc…';
        i.setAttribute('aria-label', 'Lọc cột ' + t);
        i.addEventListener('input', () => { if (i.value.trim()) S.loc[f] = i.value; else delete S.loc[f]; dash.draw('dg-bang'); dash.draw('dg-bang-note'); dash.draw('di-luoi'); });
        t2.append(i);
      }
      h2.append(t2);
    }
    thead.replaceChildren(h1, h2);
  });

  /* ---------- thân bảng ---------- */
  async function luuTay(r, truong, v, o) {
    try {
      await API.post('/api/danh-gia', { acc: r.acc, asin: r.asin, truong, gia_tri: v });
      r[truong] = v;
      const src = dash.data('danh_gia_tay').data;
      const i = src.findIndex((x) => x.acc === r.acc && x.asin === r.asin && x.truong === truong);
      if (i >= 0) { if (v) src[i].gia_tri = v; else src.splice(i, 1); } else if (v) src.push({ acc: r.acc, asin: r.asin, truong, gia_tri: v });
      o.classList.add('da-luu'); setTimeout(() => o.classList.remove('da-luu'), 900);
    } catch (e) { thongBao('Không lưu được: ' + e.message, true); o.classList.add('loi'); }
  }
  dash.draw('dg-bang', (tb) => {
    const R = dong();
    tb.replaceChildren();
    if (!R) return;
    const ngay = cacNgay();
    const tacosMax = Number(dash.params().tacos_max ?? 30) / 100;
    const frag = document.createDocumentFragment();
    for (const r of R) {
      const tr = el('tr');
      if (S.chon.has(key(r))) tr.classList.add('nb-chon');
      const td = (txt, cls) => { const c = el('td', cls, txt); tr.append(c); return c; };
      for (const [f, , kieu] of COT) {
        const v = r[f];
        if (kieu === 'chon') {
          const cb = el('input'); cb.type = 'checkbox'; cb.checked = S.chon.has(key(r)); cb.setAttribute('aria-label', 'Chọn ' + r.ma);
          cb.addEventListener('change', () => { cb.checked ? S.chon.add(key(r)) : S.chon.delete(key(r)); tr.classList.toggle('nb-chon', cb.checked); dash.draw('dg-chon'); });
          td(null, 'c-chon').append(cb); continue;
        }
        if (kieu === 'anh') {
          const c = td(null, 'c-anh');
          if (r.anh) { const a = el('a'); a.href = anhUrl(r.anh, 900); a.target = '_blank'; a.rel = 'noopener'; const im = el('img'); im.src = anhUrl(r.anh, 140); im.loading = 'lazy'; im.alt = r.ma; im.width = 56; im.height = 56; im.addEventListener('error', () => { a.replaceWith(el('span', 'nb-khong-anh', 'lỗi ảnh')); }); a.append(im); c.append(a); }
          continue;
        }
        if (kieu === 'asin') { const c = td(null, 'trai'); const a = el('a', 'nb-asin', r.asin); a.href = 'https://www.amazon.com/dp/' + r.asin; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Mở trang Amazon'; c.append(a); continue; }
        if (kieu === 'nhom-ngay') {
          const src = f === 'NGAY_DON' ? r.theo_ngay : r.ads_theo_ngay;
          const mo = f === 'NGAY_DON' ? S.moDon : S.moAds;
          if (mo) for (const d of ngay) { const x = src[d]; td(x == null ? '' : f === 'NGAY_DON' ? NB.fN(x) : d3.format(',.2f')(x), 'nb-ngay' + (x ? '' : ' rong')); }
          else td(null).append(spark(src, ngay, f === 'NGAY_ADS'));
          continue;
        }
        if (kieu === 'nhom') { const c = td(null, 'trai'); c.append(el('span', 'nb-pill ' + (NHOM_CLS[v] || 'it'), v ?? 'Chưa đủ số')); continue; }
        if (kieu === 'rank' || kieu === 'rank2') {
          const c = td(v ?? '—', 'trai nb-name');
          const kw = kieu === 'rank' ? r.rank_kw + (r.rank_sv ? ' (SV ' + NB.fN(r.rank_sv) + ')' : '') : r.rank_tot_kw + (r.rank_tot_ngay ? ' · ' + dmy(r.rank_tot_ngay) : '');
          if (kw.trim()) c.append(el('small', null, kw));
          continue;
        }
        if (kieu === 'tay') {
          const c = td(null, 'c-tay');
          const o = el('textarea'); o.rows = 1; o.value = v || ''; o.setAttribute('aria-label', (f === 'danh_gia' ? 'Đánh giá ' : 'Ghi chú ') + r.ma);
          o.dataset.cap = 'sale.edit'; o.dataset.need = 'edit';
          o.addEventListener('change', () => luuTay(r, f, o.value.trim(), o));
          o.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); o.blur(); } });
          c.append(o); continue;
        }
        if (kieu === 'btn') {
          const b = el('button', 'nb-btn-sm', '+ Đi hàng'); b.type = 'button'; b.dataset.cap = 'sale.edit'; b.dataset.need = 'edit';
          b.addEventListener('click', () => LUOI.toi(r)); td(null).append(b); continue;
        }
        if (f === 'di_hang') {
          const c = td(v ? NB.fN(v) : '—');
          const lan = Object.entries(r.di_lan || {}).sort((a, b) => a[0] - b[0]);
          if (lan.length) c.title = lan.map(([l, n]) => `Lần ${l}: ${NB.fN(n)}`).join('\n');
          continue;
        }
        if (kieu === 's') { td(v || '—', 'trai'); continue; }
        const txt = v == null ? '—' : kieu === 'usd' ? NB.fUSD(v) : kieu === 'n' ? NB.fN(v) : kieu === 'n1' ? d3.format(',.1f')(v) : kieu === 'p' ? NB.fP(v) : kieu === 'p2' ? d3.format('.2%')(v) : v;
        const c = td(txt);
        if ((f === 'tacos' && v != null && v > tacosMax) || (f === 'loi_nhuan' && v < 0)) c.className = 'nb-bad';
      }
      frag.append(tr);
    }
    tb.append(frag);
    if (window.AUTHUI) AUTHUI.apply(tb);
  });
  function spark(o, days, tien) {
    const vals = days.map((d) => o[d] ?? 0);
    const w = Math.max(48, vals.length * 6), h = 22, mx = Math.max(tien ? 0.01 : 1, ...vals);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', (tien ? 'Ads mỗi ngày: ' : 'Đơn mỗi ngày: ') + vals.map((v) => (tien ? v.toFixed(2) : v)).join(', '));
    vals.forEach((v, i) => { const r = document.createElementNS(svg.namespaceURI, 'rect'); const bh = Math.max(v ? 2 : 1, (v / mx) * (h - 2)); r.setAttribute('x', i * (w / vals.length) + 0.5); r.setAttribute('width', Math.max(1, w / vals.length - 1)); r.setAttribute('y', h - bh); r.setAttribute('height', bh); r.style.fill = v ? (tien ? NB.C(1) : NB.C(0)) : 'var(--color-border-line)'; svg.append(r); });
    return svg;
  }
  dash.draw('dg-bang-note', (p) => {
    const R = dong();
    const n = Object.keys(S.loc).length;
    p.textContent = R ? `${NB.fN(R.length)} mẫu${n ? ` (đang lọc ${n} cột)` : ''}. Lọc số: ">10", "<5", "10-20" (cột % gõ theo %, ví dụ ">30"); lọc chữ: gõ một phần, nhiều giá trị cách nhau dấu phẩy, "!" để loại, "-" để tìm ô trống. Bấm tiêu đề để sắp xếp.` : '';
  });

  /* ---------- thanh chọn + xoá ---------- */
  dash.draw('dg-chon', (box) => {
    box.hidden = S.chon.size === 0;
    const n = box.querySelector('[data-so]'); if (n) n.textContent = NB.fN(S.chon.size);
  });
  for (const b of document.querySelectorAll('#dg-bo-chon')) b.addEventListener('click', () => { S.chon.clear(); dash.draw('dg-bang'); dash.draw('dg-bang-head'); dash.draw('dg-chon'); });
  for (const b of document.querySelectorAll('#dg-xoa-chon')) b.addEventListener('click', async () => {
    if (!b.dataset.chac) { b.dataset.chac = '1'; b.textContent = `Bấm lần nữa để xoá ${S.chon.size} mẫu khỏi danh sách`; setTimeout(() => { delete b.dataset.chac; b.textContent = 'Xoá khỏi danh sách quản lý'; }, 4000); return; }
    delete b.dataset.chac; b.disabled = true;
    const items = [...S.chon].map((k) => { const [acc, asin] = k.split('|'); return { acc, asin }; });
    try {
      const r = await API.post('/api/mau/xoa', { items });
      S.chon.clear(); thongBao(`Đã xoá ${r.so_mau} mẫu khỏi danh sách. Lần "Nhập lại từ Sheet1" sau sẽ không thêm lại; muốn dùng lại thì thêm tay ở tab Dữ liệu.`);
      await API.napLai();
    } catch (e) { thongBao('Không xoá được: ' + e.message, true); }
    b.disabled = false; b.textContent = 'Xoá khỏi danh sách quản lý';
  });
  for (const i of document.querySelectorAll('#dg-tim')) i.addEventListener('input', () => { S.tim = i.value.trim().toLowerCase(); dash.draw('dg-bang'); dash.draw('dg-bang-note'); dash.draw('di-luoi'); });
  for (const i of document.querySelectorAll('#dg-nhom')) i.addEventListener('change', () => { S.nhom = i.value; dash.draw('dg-bang'); dash.draw('dg-bang-note'); dash.draw('di-luoi'); });
  for (const b of document.querySelectorAll('#dg-xoa-loc')) b.addEventListener('click', () => { S.loc = {}; S.tim = ''; S.nhom = ''; for (const i of document.querySelectorAll('#dg-tim, #dg-nhom')) i.value = ''; dash.draw('dg-bang-head'); dash.draw('dg-bang'); dash.draw('dg-bang-note'); dash.draw('di-luoi'); });
})();

/* =================== Bảng đi hàng kiểu sheet =================== */
window.LUOI = (() => {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const CO_DINH = [['ma', 'Mã'], ['asin', 'ASIN'], ['acc', 'Acc'], ['niche', 'Niche'], ['du_bao_units', 'Dự báo còn lại']];
  let rows = [], lans = [], sel = { r0: 0, c0: CO_DINH.length, r1: 0, c1: CO_DINH.length }, dangSua = null, keo = false;
  const soCot = () => CO_DINH.length + lans.length + 1;
  const laSua = (c) => c >= CO_DINH.length && c < CO_DINH.length + lans.length;
  const lanCua = (c) => lans[c - CO_DINH.length];
  const vungChon = () => ({ ra: Math.min(sel.r0, sel.r1), rb: Math.max(sel.r0, sel.r1), ca: Math.min(sel.c0, sel.c1), cb: Math.max(sel.c0, sel.c1) });
  function giaTri(r, c) {
    const o = rows[r];
    if (!o) return '';
    if (c < CO_DINH.length) { const v = o[CO_DINH[c][0]]; return v == null ? '' : String(v); }
    if (laSua(c)) { const v = o.di_lan?.[lanCua(c)]; return v == null ? '' : String(v); }
    const t = Object.values(o.di_lan || {}).reduce((s, x) => s + Number(x), 0);
    return t ? String(t) : '';
  }
  function veChon(bang) {
    const { ra, rb, ca, cb } = vungChon();
    for (const td of bang.querySelectorAll('td[data-r]')) {
      const r = +td.dataset.r, c = +td.dataset.c;
      td.classList.toggle('chon', r >= ra && r <= rb && c >= ca && c <= cb);
      td.classList.toggle('dau', r === sel.r1 && c === sel.c1);
    }
  }
  async function ghi(items) {
    if (!items.length) return;
    try {
      await API.post('/api/di-hang/o', { items: items.map(({ acc, asin, lan, so_luong }) => ({ acc, asin, lan, so_luong })) });
      const src = dash.data('di_sl').data;
      for (const it of items) {
        const i = src.findIndex((x) => x.acc === it.acc && x.asin === it.asin && x.lan === it.lan);
        if (it.so_luong === null) { if (i >= 0) src.splice(i, 1); }
        else if (i >= 0) src[i].so_luong = it.so_luong; else src.push({ acc: it.acc, asin: it.asin, lan: it.lan, so_luong: it.so_luong });
      }
      dash.setSources({ di_sl: src });
      thongBao(`Đã lưu ${items.length} ô đi hàng.`);
    } catch (e) { thongBao('Không lưu được ô đi hàng: ' + e.message, true); dash.redraw(); }
  }
  const soHoa = (t) => { t = String(t ?? '').trim().replace(/[,\s]/g, ''); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? Math.round(n) : undefined; };
  function datO(r, c, t, gom) {
    if (!laSua(c) || !rows[r]) return;
    const v = soHoa(t);
    if (v === undefined) return;
    const o = rows[r];
    gom.push({ acc: o.acc, asin: o.asin, lan: lanCua(c), so_luong: v });
  }
  function batDauSua(bang, ban_dau) {
    const td = bang.querySelector(`td[data-r="${sel.r1}"][data-c="${sel.c1}"]`);
    if (!td || !laSua(sel.c1)) return;
    const i = el('input', 'luoi-sua'); i.value = ban_dau ?? giaTri(sel.r1, sel.c1); i.inputMode = 'numeric';
    td.textContent = ''; td.append(i); i.focus(); if (ban_dau == null) i.select();
    dangSua = { r: sel.r1, c: sel.c1, i };
    const xong = (luu, buoc) => {
      if (!dangSua) return;
      const { r, c } = dangSua; dangSua = null;
      if (luu) { const g = []; datO(r, c, i.value, g); if (g.length && String(g[0].so_luong ?? '') !== giaTri(r, c)) ghi(g); else dash.draw('di-luoi'); }
      else dash.draw('di-luoi');
      if (buoc) { sel.r0 = sel.r1 = Math.min(rows.length - 1, Math.max(0, r + buoc[0])); sel.c0 = sel.c1 = Math.min(soCot() - 1, Math.max(0, c + buoc[1])); }
      setTimeout(() => { veChon(bang); bang.focus(); }, 0);
    };
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); xong(true, [1, 0]); }
      else if (e.key === 'Tab') { e.preventDefault(); xong(true, [0, e.shiftKey ? -1 : 1]); }
      else if (e.key === 'Escape') { e.preventDefault(); xong(false); }
      e.stopPropagation();
    });
    i.addEventListener('blur', () => xong(true));
  }

  dash.draw('di-luoi', (bang) => {
    const d = dash.data('dg_bang'), dot = dash.data('dot_di');
    if (d.status !== 'ok' || dot.status !== 'ok') { bang.replaceChildren(); return; }
    if (dangSua) return; /* đang gõ thì không vẽ lại để khỏi mất chữ */
    rows = window.BANG?.dong() || [];
    lans = [...new Set([...dot.data.map((x) => x.lan), 1, 2, 3, 4, 5, 6])].sort((a, b) => a - b);
    const ngay = Object.fromEntries(dot.data.map((x) => [x.lan, x.ngay]));
    const thead = el('thead'), h1 = el('tr'), h2 = el('tr', 'luoi-ngay');
    CO_DINH.forEach(([, t], c) => { const th = el('th', 'luoi-cot', t); th.addEventListener('click', () => chonCot(c)); h1.append(th); h2.append(el('th', null, c === 0 ? 'Ngày chọn đi hàng →' : '')); });
    lans.forEach((l, k) => {
      const c = CO_DINH.length + k;
      const th = el('th', 'luoi-cot', 'Lần ' + l); th.title = 'Bấm để chọn cả cột'; th.addEventListener('click', () => chonCot(c)); h1.append(th);
      const t2 = el('th'); const di = el('input'); di.type = 'date'; di.value = ngay[l] || ''; di.setAttribute('aria-label', 'Ngày chọn đi hàng lần ' + l);
      di.dataset.cap = 'sale.edit'; di.dataset.need = 'edit';
      di.addEventListener('change', async () => {
        if (di.value && !di.validity.valid) return;
        try { await API.post('/api/di-hang/dot', { lan: l, ngay: di.value }); const src = dash.data('dot_di').data; const o = src.find((x) => x.lan === l); if (o) o.ngay = di.value; else src.push({ lan: l, ngay: di.value }); thongBao(`Đã lưu ngày đi hàng lần ${l}.`); }
        catch (e) { thongBao('Không lưu được ngày: ' + e.message, true); }
      });
      t2.append(di); h2.append(t2);
    });
    const thT = el('th', 'luoi-cot', 'Tổng'); thT.addEventListener('click', () => chonCot(soCot() - 1)); h1.append(thT); h2.append(el('th'));
    thead.append(h1, h2);
    const tbody = el('tbody');
    const tong = Array(lans.length + 1).fill(0);
    rows.forEach((o, r) => {
      const tr = el('tr');
      for (let c = 0; c < soCot(); c++) {
        const v = giaTri(r, c);
        const td = el('td', laSua(c) ? 'sua' : c === soCot() - 1 ? 'tong' : c < 2 ? 'trai' : 'trai mo', c === 4 && v ? NB.fN(Number(v)) : v);
        td.dataset.r = r; td.dataset.c = c;
        if (c >= CO_DINH.length && v) tong[c - CO_DINH.length] += Number(v);
        tr.append(td);
      }
      tbody.append(tr);
    });
    const tf = el('tfoot'), trf = el('tr');
    CO_DINH.forEach((_, c) => trf.append(el('td', 'trai', c === 0 ? `Tổng ${rows.length} mẫu` : '')));
    tong.forEach((v) => trf.append(el('td', 'tong', v ? NB.fN(v) : '')));
    tf.append(trf);
    bang.replaceChildren(thead, tbody, tf);
    sel.r0 = Math.min(sel.r0, Math.max(0, rows.length - 1)); sel.r1 = Math.min(sel.r1, Math.max(0, rows.length - 1));
    veChon(bang);
    if (window.AUTHUI) AUTHUI.apply(bang);
  });

  function chonCot(c) { sel = { r0: 0, c0: c, r1: Math.max(0, rows.length - 1), c1: c }; for (const b of document.querySelectorAll('#di-luoi')) { veChon(b); b.focus(); } }

  /* chuột + phím + copy/dán */
  for (const bang of document.querySelectorAll('#di-luoi')) {
    bang.tabIndex = 0;
    bang.addEventListener('mousedown', (e) => {
      const td = e.target.closest('td[data-r]');
      if (!td || e.target.tagName === 'INPUT') return;
      e.preventDefault(); bang.focus();
      const r = +td.dataset.r, c = +td.dataset.c;
      if (e.shiftKey) { sel.r1 = r; sel.c1 = c; } else sel = { r0: r, c0: c, r1: r, c1: c };
      keo = true; veChon(bang);
    });
    bang.addEventListener('mouseover', (e) => { if (!keo) return; const td = e.target.closest('td[data-r]'); if (!td) return; sel.r1 = +td.dataset.r; sel.c1 = +td.dataset.c; veChon(bang); });
    window.addEventListener('mouseup', () => { keo = false; });
    bang.addEventListener('dblclick', (e) => { if (e.target.closest('td.sua')) batDauSua(bang); });
    bang.addEventListener('keydown', (e) => {
      if (dangSua || e.target.tagName === 'INPUT') return;
      const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (mv) {
        e.preventDefault();
        const r = Math.min(rows.length - 1, Math.max(0, sel.r1 + mv[0])), c = Math.min(soCot() - 1, Math.max(0, sel.c1 + mv[1]));
        if (e.shiftKey) { sel.r1 = r; sel.c1 = c; } else sel = { r0: r, c0: c, r1: r, c1: c };
        veChon(bang);
        bang.querySelector(`td[data-r="${sel.r1}"][data-c="${sel.c1}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); batDauSua(bang); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const { ra, rb, ca, cb } = vungChon(), g = [];
        for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) if (laSua(c) && giaTri(r, c) !== '') datO(r, c, '', g);
        ghi(g); return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); sel = { r0: 0, c0: 0, r1: rows.length - 1, c1: soCot() - 1 }; veChon(bang); return; }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && /^[0-9-]$/.test(e.key)) { e.preventDefault(); batDauSua(bang, e.key); }
    });
    bang.addEventListener('copy', (e) => {
      if (dangSua) return;
      const { ra, rb, ca, cb } = vungChon(), lines = [];
      for (let r = ra; r <= rb; r++) { const l = []; for (let c = ca; c <= cb; c++) l.push(giaTri(r, c)); lines.push(l.join('\t')); }
      e.clipboardData.setData('text/plain', lines.join('\n')); e.preventDefault();
      thongBao(`Đã copy ${rb - ra + 1} × ${cb - ca + 1} ô.`);
    });
    bang.addEventListener('paste', (e) => {
      if (dangSua) return;
      e.preventDefault();
      const txt = (e.clipboardData.getData('text/plain') || '').replace(/\r/g, '').replace(/\n$/, '');
      if (!txt) return;
      const M = txt.split('\n').map((l) => l.split('\t'));
      const { ra, rb, ca, cb } = vungChon(), g = [];
      if (M.length === 1 && M[0].length === 1 && (rb > ra || cb > ca)) { for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) datO(r, c, M[0][0], g); }
      else M.forEach((l, i) => l.forEach((t, j) => datO(ra + i, ca + j, t, g)));
      const bo = M.flat().length - g.length;
      ghi(g);
      if (bo > 0) setTimeout(() => thongBao(`Đã lưu ${g.length} ô; bỏ qua ${bo} ô (cột không sửa được hoặc không phải số).`), 600);
    });
  }
  for (const b of document.querySelectorAll('#di-them-lan')) b.addEventListener('click', async () => {
    const l = Math.max(0, ...lans) + 1;
    try { await API.post('/api/di-hang/dot', { lan: l, ngay: '' }); dash.data('dot_di').data.push({ lan: l, ngay: '' }); dash.draw('di-luoi'); thongBao(`Đã thêm cột Lần ${l}.`); }
    catch (e) { thongBao('Không thêm được: ' + e.message, true); }
  });
  for (const b of document.querySelectorAll('#di-copy-het')) b.addEventListener('click', async () => {
    const lines = [[...CO_DINH.map((x) => x[1]), ...lans.map((l) => 'Lần ' + l), 'Tổng'].join('\t')];
    rows.forEach((_, r) => { const l = []; for (let c = 0; c < soCot(); c++) l.push(giaTri(r, c)); lines.push(l.join('\t')); });
    try { await navigator.clipboard.writeText(lines.join('\n')); thongBao(`Đã copy cả bảng (${rows.length} dòng) — dán thẳng vào Google Sheets / Excel.`); }
    catch { thongBao('Trình duyệt chặn copy tự động — bấm vào bảng, Cmd/Ctrl+A rồi Cmd/Ctrl+C.', true); }
  });

  /* Từ bảng trên: nhảy tới dòng của mẫu, chọn ô lần còn trống đầu tiên và mở ô nhập */
  function toi(o) {
    const bang = document.getElementById('di-luoi');
    if (!bang) return;
    const r = rows.findIndex((x) => x.acc === o.acc && x.asin === o.asin);
    if (r < 0) { thongBao('Mẫu này đang bị lọc khỏi bảng đi hàng — bỏ bớt bộ lọc rồi thử lại.', true); return; }
    let k = lans.findIndex((l) => o.di_lan?.[l] == null); if (k < 0) k = lans.length - 1;
    sel = { r0: r, c0: CO_DINH.length + k, r1: r, c1: CO_DINH.length + k };
    veChon(bang);
    const td = bang.querySelector(`td[data-r="${r}"][data-c="${sel.c1}"]`);
    td?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    setTimeout(() => { bang.focus(); batDauSua(bang); }, 350);
  }
  return { toi };
})();
