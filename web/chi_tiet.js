/* Khung chi tiết một mẫu: bấm vào ô "Orders / Ads mỗi ngày" ở bảng Đánh giá.
   Biểu đồ Orders & Sale, Ads spend, CTR & CR ads theo từng ngày của mùa + bảng số. */
window.CT = (() => {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const dmy = (s) => s.slice(8, 10) + '/' + s.slice(5, 7);
  const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const p2 = (v) => (v == null ? '—' : d3.format('.2%')(v));
  let nen = null;

  function dong() { nen?.remove(); nen = null; document.removeEventListener('keydown', phim); }
  function phim(e) { if (e.key === 'Escape') dong(); }

  function mo(r) {
    dong();
    const ngays = [...new Set([...Object.keys(r.mua_ngay || {}), ...Object.keys(r.ads_rep || {})])].sort();
    const t = dash.data('dg_tong').data?.[0];
    const tu = '2026-11-01', den = ngays.at(-1) || t?.den || tu;
    const R = [];
    for (let d = tu; d <= den; d = day(d, 1)) {
      const m = r.mua_ngay?.[d] || {}, a = r.ads_rep?.[d];
      R.push({
        ngay: d, t: NB.parse(d), u: m.u ?? 0, s: m.s ?? 0, a: m.a ?? 0, up: m.up ?? 0,
        i: a ? a.i : null, c: a ? a.c : null, o: a ? a.o : null,
        ctr: a && a.i ? a.c / a.i : null, cr: a && a.c ? a.o / a.c : null,
        trong: t ? d >= t.tu && d <= t.den : false,
      });
    }
    nen = el('div', 'ct-nen');
    const hop = el('div', 'ct-hop'); hop.setAttribute('role', 'dialog'); hop.setAttribute('aria-modal', 'true'); hop.setAttribute('aria-label', 'Chi tiết ' + (r.ma || r.asin));
    nen.addEventListener('mousedown', (e) => { if (e.target === nen) dong(); });

    const dau = el('div', 'ct-dau');
    if (r.anh_v || r.anh) { const im = el('img'); im.src = r.anh_v ? `/anh/${encodeURIComponent(r.acc)}/${r.asin}?v=${r.anh_v}` : `https://lh3.googleusercontent.com/d/${r.anh}=w200`; im.alt = r.ma || r.asin; dau.append(im); }
    const ten = el('div', 'ct-ten');
    ten.append(el('b', null, `${r.ma || ''} · ${r.asin}`), el('span', null, `${r.acc}${r.niche ? ' · ' + r.niche : ''}${r.nhom ? ' · ' + r.nhom : ''}`));
    dau.append(ten);
    const x = el('button', 'ct-dong', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Đóng'); x.addEventListener('click', dong); dau.append(x);
    hop.append(dau);

    const sum = (f) => R.reduce((s, q) => s + (q[f] ?? 0), 0);
    const I = sum('i'), C = sum('c'), O = sum('o');
    const tom = el('p', 'nb-sub');
    tom.textContent = `Cả mùa từ 01/11: ${NB.fN(sum('u'))} orders (${NB.fN(sum('up'))} từ ads) · Sale ${NB.fUSD(sum('s'))} · Ads ${NB.fUSD(sum('a'))} · CTR ${I ? p2(C / I) : '—'} · CR ads ${C ? NB.fP(O / C) : '—'}. Nền xám = khoảng ngày đang đánh giá. CTR/CR chỉ có ở ngày đã tải file Ads.`;
    hop.append(tom);

    const khoi = (tieu) => { const w = el('div', 'ct-khoi'); w.append(el('h3', 'nb-h3', tieu)); const c = el('div', 'nb-chart ct-chart'); w.append(c); hop.append(w); return c; };
    const c1 = khoi('Orders mỗi ngày (cột) · Sale trong chú thích');
    const c2 = khoi('Ads spend mỗi ngày');
    const c3 = khoi('CTR và CR ads mỗi ngày');
    const bang = el('div', 'nb-table-wrap ct-bang');
    const tb = el('table', 'nb-table');
    tb.innerHTML = '<thead><tr><th>Ngày</th><th>Orders</th><th>Orders ads</th><th>Sale</th><th>Ads spend</th><th>Hiển thị</th><th>Click</th><th>CTR</th><th>CR ads</th></tr></thead>';
    const body = el('tbody');
    for (const q of [...R].reverse()) {
      const tr = el('tr'); if (q.trong) tr.className = 'nb-sel';
      for (const v of [NB.fDL(q.t), NB.fN(q.u), NB.fN(q.up), NB.fUSD(q.s), NB.fUSD(q.a), q.i == null ? '—' : NB.fN(q.i), q.c == null ? '—' : NB.fN(q.c), p2(q.ctr), q.cr == null ? '—' : NB.fP(q.cr)]) tr.append(el('td', null, v));
      body.append(tr);
    }
    tb.append(body); bang.append(tb); hop.append(bang);
    nen.append(hop); document.body.append(nen);
    document.addEventListener('keydown', phim);
    x.focus();

    const nenKhoang = (c) => {
      const W = R.filter((q) => q.trong);
      if (W.length) c.svg.insert('rect', ':first-child').attr('x', c.x(W[0].t)).attr('y', 8).attr('width', c.x(d3.utcDay.offset(W.at(-1).t, 1)) - c.x(W[0].t)).attr('height', c.H - 32).style('fill', 'var(--color-panel)');
    };
    const x0 = R[0].t, x1 = d3.utcDay.offset(R.at(-1).t, 1);
    /* 1. Orders */
    {
      const c = NB.chart(c1, { height: 170, x0, x1, yMax: Math.max(1, d3.max(R, (q) => q.u)), yFmt: (v) => (v < 1000 ? d3.format(',.2~f')(v) : d3.format('~s')(v)), label: 'Orders mỗi ngày của ' + r.asin });
      c.off = c.slot / 2; nenKhoang(c);
      c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', (q) => c.x(q.t) + (c.slot - c.bw) / 2).attr('width', c.bw)
        .attr('y', (q) => c.y(q.u)).attr('height', (q) => c.y(0) - c.y(q.u)).style('fill', 'var(--color-ok)');
      c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', (q) => c.x(q.t) + (c.slot - c.bw) / 2).attr('width', c.bw)
        .attr('y', (q) => c.y(q.up)).attr('height', (q) => c.y(0) - c.y(q.up)).style('fill', NB.C(0)).style('opacity', 0.75);
      NB.hover(c1, c, R, (q) => [[NB.fDL(q.t)], ['Orders', NB.fN(q.u), 'var(--color-ok)'], ['Orders từ ads', NB.fN(q.up), NB.C(0)], ['Sale', NB.fUSD(q.s)]]);
    }
    /* 2. Ads spend */
    {
      const c = NB.chart(c2, { height: 150, x0, x1, yMax: Math.max(1, d3.max(R, (q) => q.a)), yFmt: (v) => '$' + (v < 1000 ? d3.format(',.2~f')(v) : d3.format('~s')(v)), label: 'Ads spend mỗi ngày của ' + r.asin });
      c.off = c.slot / 2; nenKhoang(c);
      c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', (q) => c.x(q.t) + (c.slot - c.bw) / 2).attr('width', c.bw)
        .attr('y', (q) => c.y(q.a)).attr('height', (q) => c.y(0) - c.y(q.a)).style('fill', NB.C(1));
      NB.hover(c2, c, R, (q) => [[NB.fDL(q.t)], ['Ads spend', NB.fUSD(q.a), NB.C(1)], ['TACoS', q.s ? NB.fP(q.a / q.s) : '—']]);
    }
    /* 3. CTR & CR ads */
    {
      const mx = Math.max(0.01, d3.max(R, (q) => Math.max(q.ctr ?? 0, q.cr ?? 0)));
      const c = NB.chart(c3, { height: 150, x0, x1, yMax: Math.min(1, mx), yFmt: mx < 0.1 ? d3.format('.1~%') : d3.format('.0%'), label: 'CTR và CR ads mỗi ngày của ' + r.asin });
      c.off = c.slot / 2; nenKhoang(c);
      const cx = (q) => c.x(q.t) + c.slot / 2;
      for (const [f, mau] of [['ctr', NB.C(2)], ['cr', NB.C(3)]]) {
        const D = R.filter((q) => q[f] != null);
        c.svg.append('path').datum(R).attr('d', d3.line().defined((q) => q[f] != null).x(cx).y((q) => c.y(Math.min(q[f], 1)))).style('fill', 'none').style('stroke', mau).style('stroke-width', 2);
        c.svg.append('g').selectAll('circle').data(D).join('circle').attr('cx', cx).attr('cy', (q) => c.y(Math.min(q[f], 1))).attr('r', 3).style('fill', mau);
      }
      NB.hover(c3, c, R, (q) => [[NB.fDL(q.t)], ['CTR', p2(q.ctr), NB.C(2), 'line'], ['CR ads', q.cr == null ? '—' : NB.fP(q.cr), NB.C(3), 'line'], q.c != null ? ['Click / hiển thị', `${NB.fN(q.c)} / ${NB.fN(q.i)}`] : null]);
      const lg = el('ul', 'nb-legend');
      for (const [t2, mau] of [['CTR', NB.C(2)], ['CR ads', NB.C(3)]]) { const li = el('li'); const sw = el('span', 'nb-sw line'); sw.style.background = mau; li.append(sw, t2); lg.append(li); }
      c3.parentElement.insertBefore(lg, c3);
    }
  }
  return { mo, dong };
})();
