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
    /* Lợi nhuận: ngày có file Sellerboard → Lãi Sellerboard (thực tế); ngày chưa có file → Lãi ước tính */
    const coFile = new Set((dash.data('ngay_file_lai').data || []).map(([a, d]) => a + '|' + d));
    let luyKe = 0;
    for (let d = tu; d <= den; d = day(d, 1)) {
      const m = r.mua_ngay?.[d] || {}, a = r.ads_rep?.[d];
      const thuc = coFile.has(r.acc + '|' + d), lai = thuc ? (m.l ?? 0) : (m.lu ?? 0);
      luyKe += lai;
      R.push({
        ngay: d, t: NB.parse(d), hg: r.giam_ngay?.[d]?.giam ?? null, hgx: r.giam_ngay?.[d] || null, u: m.u ?? 0, s: m.s ?? 0, a: m.a ?? 0, up: m.up ?? 0, lai, thuc, lk: luyKe,
        i: a ? a.i : null, c: a ? a.c : null, o: a ? a.o : null,
        ctr: a && a.i ? a.c / a.i : null, cr: a && a.c ? a.o / a.c : null,
        trong: t ? d >= t.tu && d <= t.den : false,
      });
    }
    nen = el('div', 'ct-nen');
    const hop = el('div', 'ct-hop'); hop.setAttribute('role', 'dialog'); hop.setAttribute('aria-modal', 'true'); hop.setAttribute('aria-label', 'Chi tiết ' + (r.ma || r.asin));
    nen.addEventListener('mousedown', (e) => { if (e.target === nen) dong(); });

    const dau = el('div', 'ct-dau');
    if (r.anh_v || r.anh) { const im = el('img'); im.src = r.anh_v ? `/anh/${encodeURIComponent(r.acc)}/${r.asin}?v=${r.anh_v}` : (/^https?:/.test(r.anh) ? r.anh : `https://lh3.googleusercontent.com/d/${r.anh}=w200`); im.alt = r.ma || r.asin; dau.append(im); }
    const ten = el('div', 'ct-ten');
    ten.append(el('b', null, `${r.ma || ''} · ${r.asin}`), el('span', null, `${r.acc}${r.niche ? ' · ' + r.niche : ''}${r.nhom ? ' · ' + r.nhom : ''}`));
    dau.append(ten);
    const x = el('button', 'ct-dong', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Đóng'); x.addEventListener('click', dong); dau.append(x);
    hop.append(dau);

    const sum = (f) => R.reduce((s, q) => s + (q[f] ?? 0), 0);
    const I = sum('i'), C = sum('c'), O = sum('o');
    const tom = el('p', 'nb-sub');
    const laiThuc = R.filter((q) => q.thuc).reduce((s, q) => s + q.lai, 0);
    tom.textContent = `Cả mùa từ 01/11: ${NB.fN(sum('u'))} orders (${NB.fN(sum('up'))} từ ads) · Sale ${NB.fUSD(sum('s'))} · Giá TB ${sum('u') ? NB.fUSD(sum('s') / sum('u')) : '—'} · Ads ${NB.fUSD(sum('a'))} · Lợi nhuận cộng dồn ${NB.fUSD(sum('lai'))} (thực tế Sellerboard ${NB.fUSD(laiThuc)}) · CTR ${I ? p2(C / I) : '—'} · CR ads ${C ? NB.fP(O / C) : '—'}. Nền xám = khoảng ngày đang đánh giá. CTR/CR chỉ có ở ngày đã tải file Ads.`;
    hop.append(tom);

    const khoi = (tieu) => { const w = el('div', 'ct-khoi'); w.append(el('h3', 'nb-h3', tieu)); const c = el('div', 'nb-chart ct-chart'); w.append(c); hop.append(w); return c; };
    const c1 = khoi('Orders mỗi ngày: Organic + từ Ads = Total · Giá TB ($/item) đường · trục phải');
    const c2 = khoi('Sale ($) cột · trục trái — Ads spend đường · trục phải');
    const cL = khoi('Lợi nhuận mỗi ngày (cột) · trục trái — Lợi nhuận cộng dồn (đường) · trục phải');
    const c3 = khoi('CTR và CR ads mỗi ngày');
    const chuGiai = (c, ds) => { const lg = el('ul', 'nb-legend'); for (const [t2, mau, cls] of ds) { const li = el('li'); const sw = el('span', 'nb-sw' + (cls ? ' ' + cls : '')); sw.style.background = mau; li.append(sw, t2); lg.append(li); } c.parentElement.insertBefore(lg, c); };
    chuGiai(c1, [['Organic', 'var(--color-ok)'], ['Từ ads', NB.C(0)], ['Hàng giảm (tổng hàng hôm trước − hôm nay) — đứt nét', 'var(--color-fg)', 'line'], ['Giá TB = Sale ÷ Units — trục phải', NB.C(4), 'line']]);
    chuGiai(c2, [['Sale ($) — trục trái', NB.C(0)], ['Ads spend — trục phải', NB.C(1), 'line']]);
    chuGiai(cL, [['Lãi (Sellerboard)', 'var(--color-ok)'], ['Lỗ (Sellerboard)', 'var(--color-bad, #d64545)'], ['Ước tính — ngày chưa có file Sellerboard', 'var(--color-fg-muted, #999)'], ['Lợi nhuận cộng dồn — trục phải', NB.C(4), 'line']]);
    const bang = el('div', 'nb-table-wrap ct-bang');
    const tb = el('table', 'nb-table');
    tb.innerHTML = '<thead><tr><th>Ngày</th><th>Orders</th><th>Orders ads</th><th>Hàng giảm</th><th>Sale</th><th>Giá TB</th><th>Ads spend</th><th>Lợi nhuận</th><th>LN cộng dồn</th><th>Hiển thị</th><th>Click</th><th>CTR</th><th>CR ads</th></tr></thead>';
    const body = el('tbody');
    for (const q of [...R].reverse()) {
      const tr = el('tr'); if (q.trong) tr.className = 'nb-sel';
      for (const v of [NB.fDL(q.t), NB.fN(q.u), NB.fN(q.up), q.hg == null ? '—' : NB.fN(q.hg) + (q.hgx?.gop > 1 ? ` (${q.hgx.gop} ngày)` : '') + (q.hgx?.them ? ` +${q.hgx.them}` : ''), NB.fUSD(q.s), q.u ? NB.fUSD(q.s / q.u) : '—', NB.fUSD(q.a), NB.fUSD(q.lai) + (q.thuc ? '' : ' (ước)'), NB.fUSD(q.lk), q.i == null ? '—' : NB.fN(q.i), q.c == null ? '—' : NB.fN(q.c), p2(q.ctr), q.cr == null ? '—' : NB.fP(q.cr)]) tr.append(el('td', null, v));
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
    /* Ba biểu đồ dùng chung lề trái + lề phải để các cột ngày thẳng hàng với nhau */
    const fU = (v) => (v < 1000 ? d3.format(',.2~f')(v) : d3.format('~s')(v));
    const fT = (v) => '$' + (v < 1000 ? d3.format(',.2~f')(v) : d3.format('~s')(v));
    const maxU = Math.max(1, d3.max(R, (q) => Math.max(q.u, q.hg ?? 0))), maxS = Math.max(1, d3.max(R, (q) => q.s)), maxA = Math.max(1, d3.max(R, (q) => q.a));
    const mxP = Math.max(0.01, d3.max(R, (q) => Math.max(q.ctr ?? 0, q.cr ?? 0)));
    const fP3 = mxP < 0.1 ? d3.format('.1~%') : d3.format('.0%');
    const doRong = (txt) => { const t = document.createElementNS('http://www.w3.org/2000/svg', 'text'); const sv = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); sv.setAttribute('class', 'nb-chart'); sv.style.position = 'absolute'; sv.style.visibility = 'hidden'; const g = document.createElementNS(sv.namespaceURI, 'g'); g.setAttribute('class', 'nb-axis'); t.textContent = txt; g.append(t); sv.append(g); document.body.append(sv); const w = t.getComputedTextLength(); sv.remove(); return w; };
    const nhanU = d3.scaleLinear().domain([0, maxU]).nice().ticks(5).map(fU);
    const nhanTrai = [...nhanU, ...d3.scaleLinear().domain([0, maxS]).nice().ticks(5).map(fT), ...d3.scaleLinear().domain([0, Math.min(1, mxP)]).nice().ticks(5).map(fP3)];
    const y2 = d3.scaleLinear().domain([0, maxA]).nice();
    /* Giá TB mỗi ngày = Sale ÷ Units (chỉ ngày có bán); trục riêng bên phải biểu đồ 1 */
    for (const q of R) q.gia = q.u > 0 ? q.s / q.u : null;
    const yG = d3.scaleLinear().domain([0, Math.max(1, d3.max(R, (q) => q.gia ?? 0))]).nice();
    const fG = (v) => '$' + d3.format(',.0f')(v);
    /* Lợi nhuận có thể âm: trục trái theo lãi/lỗ ngày, trục phải theo cộng dồn */
    const fL = (v) => (v < 0 ? '−' : '') + fT(Math.abs(v));
    const yL = d3.scaleLinear().domain([Math.min(0, d3.min(R, (q) => q.lai)), Math.max(1, d3.max(R, (q) => q.lai))]).nice();
    const yK = d3.scaleLinear().domain([Math.min(0, d3.min(R, (q) => q.lk)), Math.max(1, d3.max(R, (q) => q.lk))]).nice();
    /* Hai trục chung vạch 0: phần âm chiếm cùng tỷ lệ chiều cao ở cả hai trục (hạ đáy trục có phần âm ít hơn) */
    const phanAm = (d) => -d[0] / (d[1] - d[0]);
    {
      const F = Math.max(phanAm(yL.domain()), phanAm(yK.domain()));
      for (const y of [yL, yK]) { const [a, b] = y.domain(); y.domain([Math.min(a, -F / (1 - F) * b), b]); }
    }
    nhanTrai.push(...yL.ticks(5).map(fL));
    const ML = Math.ceil(Math.max(...nhanTrai.map(doRong))) + 10;
    const MR = Math.ceil(Math.max(...y2.ticks(5).map(fT).map(doRong), ...yG.ticks(5).map(fG).map(doRong), ...yK.ticks(5).map(fL).map(doRong))) + 14;
    /* 1. Orders = Organic (xanh lá, trên) + từ Ads (xanh dương, dưới) → chiều cao cột = Total */
    {
      const c = NB.chart(c1, { height: 170, x0, x1, yMax: maxU, yFmt: fU, ml: ML, mr: MR, label: 'Orders mỗi ngày của ' + r.asin + ': organic và từ ads' });
      c.off = c.slot / 2; nenKhoang(c);
      const bx = (q) => c.x(q.t) + (c.slot - c.bw) / 2;
      const ads = (q) => Math.min(q.up, q.u), org = (q) => Math.max(0, q.u - Math.min(q.up, q.u));
      c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', bx).attr('width', c.bw)
        .attr('y', (q) => c.y(ads(q))).attr('height', (q) => c.y(0) - c.y(ads(q))).style('fill', NB.C(0));
      c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', bx).attr('width', c.bw)
        .attr('y', (q) => c.y(q.u)).attr('height', (q) => c.y(ads(q)) - c.y(q.u)).style('fill', 'var(--color-ok)');
      yG.range(c.y.range());
      const cx = (q) => c.x(q.t) + c.slot / 2;
      /* Hàng giảm (tổng hàng hôm trước − hôm nay) — chấm đứt nét cùng trục orders, để so với số bán */
      c.svg.append('path').datum(R).attr('d', d3.line().defined((q) => q.hg != null).x((q) => c.x(q.t) + c.slot / 2).y((q) => c.y(q.hg))).style('fill', 'none').style('stroke', 'var(--color-fg)').style('stroke-width', 1.5).style('stroke-dasharray', '4 3').style('opacity', 0.7);
      c.svg.append('path').datum(R).attr('d', d3.line().defined((q) => q.gia != null).x(cx).y((q) => yG(q.gia))).style('fill', 'none').style('stroke', NB.C(4)).style('stroke-width', 2);
      c.svg.append('g').selectAll('circle').data(R.filter((q) => q.gia != null)).join('circle').attr('cx', cx).attr('cy', (q) => yG(q.gia)).attr('r', 2.6).style('fill', NB.C(4));
      c.svg.append('g').attr('class', 'nb-axis').selectAll('text').data(yG.ticks(5)).join('text').attr('x', c.W - c.mr + 6).attr('y', (v) => yG(v)).attr('dy', '0.32em').attr('text-anchor', 'start').style('fill', NB.C(4)).text(fG);
      NB.hover(c1, c, R, (q) => [[NB.fDL(q.t)], ['Organic', NB.fN(org(q)), 'var(--color-ok)'], ['Từ ads', NB.fN(ads(q)), NB.C(0)], ['Total', NB.fN(q.u)], ['Hàng giảm', q.hg == null ? '—' : NB.fN(q.hg) + (q.hgx?.gop > 1 ? ` (gộp ${q.hgx.gop} ngày)` : '') + (q.hgx?.them ? ` · +${q.hgx.them} nhập` : ''), 'var(--color-fg)', 'line'], ['Sale', NB.fUSD(q.s)], ['Giá TB', q.gia == null ? '—' : NB.fUSD(q.gia), NB.C(4), 'line']]);
    }
    /* 2. Sale ($) dạng cột — trục trái; Ads spend dạng đường — trục phải (hai đại lượng khác tỷ lệ) */
    {
      const c = NB.chart(c2, { height: 170, x0, x1, yMax: maxS, yFmt: fT, ml: ML, mr: MR, label: 'Sale (cột, trục trái) và ads spend (đường, trục phải) mỗi ngày của ' + r.asin });
      c.off = c.slot / 2; nenKhoang(c);
      y2.range(c.y.range());
      c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', (q) => c.x(q.t) + (c.slot - c.bw) / 2).attr('width', c.bw)
        .attr('y', (q) => c.y(q.s)).attr('height', (q) => c.y(0) - c.y(q.s)).style('fill', NB.C(0)).style('opacity', 0.85);
      const cx = (q) => c.x(q.t) + c.slot / 2;
      c.svg.append('path').datum(R).attr('d', d3.line().x(cx).y((q) => y2(q.a))).style('fill', 'none').style('stroke', NB.C(1)).style('stroke-width', 2.2);
      c.svg.append('g').selectAll('circle').data(R.filter((q) => q.a > 0)).join('circle').attr('cx', cx).attr('cy', (q) => y2(q.a)).attr('r', 2.6).style('fill', NB.C(1));
      const ax = c.svg.append('g').attr('class', 'nb-axis');
      ax.selectAll('text.y2').data(y2.ticks(5)).join('text').attr('class', 'y2').attr('x', c.W - c.mr + 6).attr('y', (v) => y2(v)).attr('dy', '0.32em').attr('text-anchor', 'start').style('fill', NB.C(1)).text(fT);
      NB.hover(c2, c, R, (q) => [[NB.fDL(q.t)], ['Sale', NB.fUSD(q.s), NB.C(0)], ['Ads spend', NB.fUSD(q.a), NB.C(1), 'line'], ['TACoS', q.s ? NB.fP(q.a / q.s) : '—']]);
    }
    /* 2b. Lợi nhuận mỗi ngày (cột xanh lãi / đỏ lỗ; nhạt = ước tính khi chưa có file Sellerboard) + cộng dồn (đường, trục phải) */
    {
      const [l0, l1] = yL.domain();
      const c = NB.chart(cL, { height: 170, x0, x1, yMin: l0, yMax: l1, yFmt: fL, ml: ML, mr: MR, label: 'Lợi nhuận mỗi ngày (cột, trục trái) và lợi nhuận cộng dồn (đường, trục phải) của ' + r.asin });
      c.off = c.slot / 2; nenKhoang(c);
      /* Trục trái bị làm tròn lại trong NB.chart → chỉnh trục phải theo đúng vị trí vạch 0 của trục trái */
      {
        const F = phanAm(c.y.domain()), [a, b] = yK.domain();
        if (F > 0 && F < 1) { if (phanAm([a, b]) < F) yK.domain([-F / (1 - F) * b, b]); else yK.domain([a, -a * (1 - F) / F]); }
      }
      yK.range(c.y.range());
      const mauCot = (q) => (q.thuc ? (q.lai >= 0 ? 'var(--color-ok)' : 'var(--color-bad, #d64545)') : 'var(--color-fg-muted, #999)');
      c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', (q) => c.x(q.t) + (c.slot - c.bw) / 2).attr('width', c.bw)
        .attr('y', (q) => c.y(Math.max(0, q.lai))).attr('height', (q) => Math.abs(c.y(q.lai) - c.y(0))).style('fill', mauCot).style('opacity', (q) => (q.thuc ? 0.9 : 0.5));
      c.svg.append('line').attr('x1', c.x.range()[0]).attr('x2', c.x.range()[1]).attr('y1', c.y(0)).attr('y2', c.y(0)).style('stroke', 'var(--color-border-line)');
      const cx = (q) => c.x(q.t) + c.slot / 2;
      c.svg.append('path').datum(R).attr('d', d3.line().x(cx).y((q) => yK(q.lk))).style('fill', 'none').style('stroke', NB.C(4)).style('stroke-width', 2.2);
      c.svg.append('g').selectAll('circle').data(R).join('circle').attr('cx', cx).attr('cy', (q) => yK(q.lk)).attr('r', 2.4).style('fill', NB.C(4));
      c.svg.append('g').attr('class', 'nb-axis').selectAll('text').data(yK.ticks(5)).join('text').attr('x', c.W - c.mr + 6).attr('y', (v) => yK(v)).attr('dy', '0.32em').attr('text-anchor', 'start').style('fill', NB.C(4)).text(fL);
      NB.hover(cL, c, R, (q) => [[NB.fDL(q.t)], [q.thuc ? 'Lợi nhuận (Sellerboard)' : 'Lợi nhuận (ước tính)', NB.fUSD(q.lai), mauCot(q)], ['Cộng dồn', NB.fUSD(q.lk), NB.C(4), 'line'], ['Sale', NB.fUSD(q.s)], ['Ads', NB.fUSD(q.a)]]);
    }
    /* 3. CTR & CR ads */
    {
      const c = NB.chart(c3, { height: 150, x0, x1, yMax: Math.min(1, mxP), yFmt: fP3, ml: ML, mr: MR, label: 'CTR và CR ads mỗi ngày của ' + r.asin });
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
    /* 4. Tồn kho theo ngày — chỉ có khi tool nối Postgres (FbaInventoryHistory) */
    fetch(`/api/ton-lich-su?acc=${encodeURIComponent(r.acc)}&asin=${encodeURIComponent(r.asin)}`).then((x) => x.json()).then((d) => {
      if (!nen || d.nguon !== 'postgres' || !d.dong?.length) return;
      const T = d.dong.map((q) => ({ ...q, t: NB.parse(q.ngay) })).filter((q) => q.t >= x0 && q.t <= x1);
      if (!T.length) return;
      const c4 = khoi('Tồn kho FBA mỗi ngày (tự động từ Postgres)');
      const mx = Math.max(1, ...T.map((q) => Math.max(q.onhand, q.inbound)));
      const c = NB.chart(c4, { height: 150, x0, x1, yMax: mx, yFmt: NB.fN, ml: ML, mr: MR, label: 'Tồn kho mỗi ngày của ' + r.asin });
      const cx = (q) => c.x(q.t) + c.slot / 2;
      const ds = [['onhand', 'On hand', NB.C(0)], ['inbound', 'Inbound', NB.C(2)]];
      for (const [f, , mau] of ds) c.svg.append('path').datum(T).attr('d', d3.line().x(cx).y((q) => c.y(q[f]))).style('fill', 'none').style('stroke', mau).style('stroke-width', 2);
      NB.hover(c4, c, T, (q) => [[NB.fDL(q.t)], ['On hand', NB.fN(q.onhand), NB.C(0), 'line'], ['Reserved', NB.fN(q.reserved)], ['Inbound', NB.fN(q.inbound), NB.C(2), 'line']]);
      chuGiai(c4, ds.map(([, t2, mau]) => [t2, mau, 'line']));
    }).catch(() => {});
  }
  return { mo, dong };
})();
