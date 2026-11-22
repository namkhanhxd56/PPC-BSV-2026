/* Tab Đánh giá: chỉ số từng mẫu quản lý theo khoảng ngày, ranking từ sheet PPC, đi thêm hàng, 4 nhóm, mục tiêu rev. */

const DG = (() => {
  const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const sum = (a, f) => a.reduce((s, r) => s + (Number(r[f]) || 0), 0);
  const chia = (a, b) => (b ? a / b : null);
  /* Khoảng ngày: mặc định 7 ngày, kết thúc ở ngày có số Sellerboard mới nhất của acc đang chọn. */
  function khoang(mo_hinh) {
    const p = dash.params();
    const acc = p.acc ?? '630PM';
    const M = mo_hinh.filter((r) => acc === 'Tất cả' || r.acc === acc);
    const cuoi = M.map((r) => r.ngay_cuoi).sort().at(-1) ?? '2026-11-01';
    let den = p.dg_den || cuoi, tu = p.dg_tu || day(den, -6);
    if (tu > den) [tu, den] = [den, tu];
    if (tu < '2026-01-01') tu = '2026-01-01';
    return { acc, tu, den, cuoi, so_ngay: Math.round((Date.parse(den) - Date.parse(tu)) / 864e5) + 1 };
  }
  /* Rank: lấy cột ngày mới nhất có số của ASIN; tốt nhất = vị trí nhỏ nhất (page-1)*48+No. */
  function rankCua(asin) {
    const d = dash.data('rank');
    if (d.status !== 'ok' || !d.data?.asin) return null;
    const b = d.data.asin[asin];
    if (!b || !b.kw.length) return { co: false };
    const ngay = d.data.cot_ngay;
    let iMoi = -1;
    for (let i = ngay.length - 1; i >= 0; i--) if (b.kw.some((k) => k.raw[i])) { iMoi = i; break; }
    let tot = null, totMoi = null;
    for (const k of b.kw) {
      k.pos.forEach((p, i) => { if (p != null && (!tot || p < tot.pos)) tot = { pos: p, kw: k.keyword, sv: k.sv, ngay: ngay[i], raw: k.raw[i] }; });
      const p = iMoi >= 0 ? k.pos[iMoi] : null;
      if (p != null && (!totMoi || p < totMoi.pos)) totMoi = { pos: p, kw: k.keyword, sv: k.sv, raw: k.raw[iMoi] };
    }
    const nhom = (p) => (p == null ? 'Ngoài top 150' : p <= 15 ? 'Top 1–15' : p <= 30 ? 'Top 16–30' : p <= 48 ? 'Top 31–48' : p <= 96 ? 'Trang 2' : p <= 144 ? 'Trang 3' : 'Ngoài top 150');
    const p1 = iMoi >= 0 ? b.kw.filter((k) => k.pos[iMoi] != null && k.pos[iMoi] <= 48).length : 0;
    return { co: true, ngay: iMoi >= 0 ? ngay[iMoi] : null, moi: totMoi, tot, nhom: iMoi >= 0 ? nhom(totMoi?.pos) : 'Chưa check', so_kw: b.kw.length, kw_trang1: p1 };
  }
  return { day, sum, chia, khoang, rankCua };
})();

dash.calc('dg_bang', {
  title: 'Đánh giá từng mẫu quản lý',
  inputs: ['mau_quan_ly', 'asin_ngay', 'ads_ngay', 'di_hang', 'mo_hinh', 'khop', 'bcg'],
  fn: (mau_quan_ly, asin_ngay, ads_ngay, di_hang, mo_hinh, khop, bcg) => {
    const K = DG.khoang(mo_hinh);
    const list = mau_quan_ly.filter((m) => K.acc === 'Tất cả' || m.acc === K.acc);
    const key = (a, s) => a + '|' + s;
    const R = new Map(list.map((m) => [key(m.acc, m.asin), {
      ...m, sales: 0, units: 0, ads: 0, sales_ppc: 0, loi_nhuan: 0, sessions: 0, impressions: 0, clicks: 0, ads_spend: 0, ads_sales: 0, ads_orders: 0,
      mua_sales: 0, mua_units: 0, theo_ngay: {}, di_hang: 0, lan_di: 0,
    }]));
    for (const r of asin_ngay) {
      if (r.nam !== '2026') continue;
      const o = R.get(key(r.acc, r.asin));
      if (!o) continue;
      o.mua_sales += Number(r.sales); o.mua_units += Number(r.units);
      if (r.ngay_khop < K.tu || r.ngay_khop > K.den) continue;
      o.sales += Number(r.sales); o.units += Number(r.units); o.ads += Number(r.ads); o.sales_ppc += Number(r.sales_ppc || 0);
      o.loi_nhuan += Number(r.loi_nhuan); o.sessions += Number(r.sessions || 0);
      o.theo_ngay[r.ngay_khop] = (o.theo_ngay[r.ngay_khop] ?? 0) + Number(r.units);
    }
    for (const r of ads_ngay) {
      if (r.ngay < K.tu || r.ngay > K.den) continue;
      const o = R.get(key(r.acc, r.asin));
      if (!o) continue;
      o.impressions += Number(r.impressions); o.clicks += Number(r.clicks); o.ads_spend += Number(r.spend);
      o.ads_sales += Number(r.sales); o.ads_orders += Number(r.orders);
    }
    for (const d of di_hang) { const o = R.get(key(d.acc, d.asin)); if (o) { o.di_hang += Number(d.so_luong); o.lan_di += 1; } }
    const KH = new Map(khop.map((r) => [key(r.acc, r.asin), r]));
    const BC = new Map(bcg.map((r) => [key(r.acc, r.asin), r]));
    return [...R.values()].map((o) => {
      const kh = KH.get(key(o.acc, o.asin)), rk = DG.rankCua(o.asin);
      const gia = o.mua_units ? o.mua_sales / o.mua_units : null;
      return {
        ma: o.ma, acc: o.acc, asin: o.asin, sku: o.sku, niche: o.niche, chay_ads: o.chay_ads, ghi_chu: o.ghi_chu,
        sales: Math.round(o.sales * 100) / 100, units: o.units, don_ngay: o.units / K.so_ngay, ads: Math.round(o.ads * 100) / 100,
        ads_sale_pct: DG.chia(o.sales_ppc, o.sales), tacos: DG.chia(o.ads, o.sales), loi_nhuan: Math.round(o.loi_nhuan * 100) / 100,
        impressions: o.impressions, clicks: o.clicks, ctr: DG.chia(o.clicks, o.impressions), cr_ads: DG.chia(o.ads_orders, o.clicks),
        cr: DG.chia(o.units, o.sessions), sessions: o.sessions, ads_orders: o.ads_orders, acos: DG.chia(o.ads_spend, o.ads_sales),
        rank_ngay: rk?.ngay ?? null, rank_moi: rk?.moi?.raw ?? (rk?.co ? 'Ngoài top 150' : null), rank_kw: rk?.moi?.kw ?? '', rank_sv: rk?.moi?.sv ?? null,
        rank_tot: rk?.tot?.raw ?? null, rank_tot_kw: rk?.tot?.kw ?? '', rank_tot_ngay: rk?.tot?.ngay ?? null, nhom_rank: rk ? (rk.co ? rk.nhom : 'Chưa có kw') : null,
        kw_trang1: rk?.kw_trang1 ?? null, so_kw: rk?.so_kw ?? null,
        nhom: BC.get(key(o.acc, o.asin))?.nhom ?? (o.units ? null : 'Chưa bán'),
        mua_units: o.mua_units, gia_tb: gia,
        du_bao_units: kh?.du_bao_units ?? null, du_bao_thap: kh?.du_bao_thap ?? null, du_bao_cao: kh?.du_bao_cao ?? null,
        du_bao_rev: kh?.du_bao_units != null && gia ? kh.du_bao_units * gia : null,
        di_hang: o.di_hang, lan_di: o.lan_di, theo_ngay: o.theo_ngay,
      };
    });
  },
});

dash.calc('dg_ngay', {
  title: 'Mẫu quản lý theo ngày',
  inputs: ['mau_quan_ly', 'asin_ngay', 'ads_ngay', 'mo_hinh'],
  fn: (mau_quan_ly, asin_ngay, ads_ngay, mo_hinh) => {
    const K = DG.khoang(mo_hinh);
    const keys = new Set(mau_quan_ly.filter((m) => K.acc === 'Tất cả' || m.acc === K.acc).map((m) => m.acc + '|' + m.asin));
    const g = new Map();
    const o = (d) => { let x = g.get(d); if (!x) g.set(d, (x = { ngay: d, sales: 0, units: 0, ads: 0, sales_ppc: 0, sessions: 0, impressions: 0, clicks: 0, ads_orders: 0, co_ads: false })); return x; };
    for (const r of asin_ngay) {
      if (r.nam !== '2026' || !keys.has(r.acc + '|' + r.asin)) continue;
      const x = o(r.ngay_khop);
      x.sales += Number(r.sales); x.units += Number(r.units); x.ads += Number(r.ads); x.sales_ppc += Number(r.sales_ppc || 0); x.sessions += Number(r.sessions || 0);
    }
    for (const r of ads_ngay) {
      if (!keys.has(r.acc + '|' + r.asin)) continue;
      const x = o(r.ngay);
      x.impressions += Number(r.impressions); x.clicks += Number(r.clicks); x.ads_orders += Number(r.orders); x.co_ads = true;
    }
    return [...g.values()].sort((a, b) => (a.ngay < b.ngay ? -1 : 1)).map((x) => ({
      ...x, trong_khoang: x.ngay >= K.tu && x.ngay <= K.den, tacos: DG.chia(x.ads, x.sales), ads_sale_pct: DG.chia(x.sales_ppc, x.sales),
      ctr: x.co_ads ? DG.chia(x.clicks, x.impressions) : null, cr_ads: x.co_ads ? DG.chia(x.ads_orders, x.clicks) : null, cr: DG.chia(x.units, x.sessions),
    }));
  },
});

dash.calc('dg_tong', {
  title: 'Tổng mẫu quản lý trong khoảng ngày',
  inputs: ['dg_bang', 'mo_hinh'],
  fn: (B, mo_hinh) => {
    const K = DG.khoang(mo_hinh);
    const s = (f) => DG.sum(B, f);
    const sales = s('sales');
    const sales_ppc = B.reduce((t, r) => t + (r.ads_sale_pct != null ? r.ads_sale_pct * r.sales : 0), 0);
    return [{
      acc: K.acc, tu: K.tu, den: K.den, so_ngay: K.so_ngay, so_mau: B.length, co_ban: B.filter((r) => r.units > 0).length,
      sales, units: s('units'), don_ngay: s('units') / K.so_ngay, sales_ngay: sales / K.so_ngay, ads: s('ads'), loi_nhuan: s('loi_nhuan'),
      ads_sale_pct: DG.chia(sales_ppc, sales), tacos: DG.chia(s('ads'), sales),
      ctr: DG.chia(s('clicks'), s('impressions')), cr_ads: DG.chia(s('ads_orders'), s('clicks')), cr: DG.chia(s('units'), s('sessions')),
      co_ads: s('impressions') > 0, di_hang: s('di_hang'),
    }];
  },
});

dash.calc('dg_muc_tieu', {
  title: 'Tiến độ mục tiêu rev cá nhân',
  description: 'Rev các mẫu quản lý (mọi acc) từ ngày bắt đầu mục tiêu; dự kiến = đã đạt + dự báo đơn còn lại × giá bán trung bình từng mẫu.',
  inputs: ['mau_quan_ly', 'asin_ngay', 'khop', 'cai_dat', 'mo_hinh'],
  fn: (mau_quan_ly, asin_ngay, khop, cai_dat, mo_hinh) => {
    const muc = Number(cai_dat.muc_tieu_rev || 0) || null;
    const tu = cai_dat.muc_tieu_tu || '2026-11-01';
    const den = cai_dat.muc_tieu_den || '2026-12-31';
    const keys = new Set(mau_quan_ly.map((m) => m.acc + '|' + m.asin));
    const gia = new Map();
    let dat = 0;
    for (const r of asin_ngay) {
      if (r.nam !== '2026' || !keys.has(r.acc + '|' + r.asin)) continue;
      const k = r.acc + '|' + r.asin, g = gia.get(k) ?? [0, 0];
      g[0] += Number(r.sales); g[1] += Number(r.units); gia.set(k, g);
      if (r.ngay_khop >= tu && r.ngay_khop <= den) dat += Number(r.sales);
    }
    let du_bao = 0;
    for (const r of khop) {
      const k = r.acc + '|' + r.asin, g = gia.get(k);
      if (keys.has(k) && g && g[1]) du_bao += (r.du_bao_units ?? 0) * g[0] / g[1];
    }
    const cuoi = mo_hinh.map((r) => r.ngay_cuoi).sort().at(-1) ?? tu;
    const con_ngay = Math.max(0, Math.round((Date.parse(den) - Date.parse(cuoi)) / 864e5));
    return [{
      muc_tieu: muc, tu, den, da_dat: dat, ty_le: muc ? dat / muc : null, du_kien: dat + du_bao, du_kien_ty_le: muc ? (dat + du_bao) / muc : null,
      con_thieu: muc ? Math.max(0, muc - dat) : null, con_ngay, can_moi_ngay: muc && con_ngay ? Math.max(0, muc - dat) / con_ngay : null, ngay_cuoi: cuoi,
    }];
  },
});

/* ---------- vẽ ---------- */
(() => {
  const T = () => { const d = dash.data('dg_tong'); return d.status === 'ok' && d.data?.[0] ? d.data[0] : null; };
  const MT = () => { const d = dash.data('dg_muc_tieu'); return d.status === 'ok' && d.data?.[0] ? d.data[0] : null; };
  const dmy = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
  const put = (name, get, f) => dash.draw(name, (el) => { const r = get(); el.textContent = r ? f(r) : '—'; });
  put('dg-khoang', T, (r) => `${dmy(r.tu)} → ${dmy(r.den)} (${r.so_ngay} ngày)`);
  put('dg-sales', T, (r) => NB.fUSD(r.sales));
  put('dg-sales-ngay', T, (r) => NB.fUSD(r.sales_ngay) + '/ngày');
  put('dg-units', T, (r) => NB.fN(r.units) + ' đơn · ' + d3.format(',.1f')(r.don_ngay) + '/ngày');
  put('dg-ads', T, (r) => NB.fUSD(r.ads));
  put('dg-tacos', T, (r) => NB.fP(r.tacos));
  put('dg-ads-pct', T, (r) => NB.fP(r.ads_sale_pct));
  put('dg-ctr', T, (r) => (r.co_ads ? d3.format('.2%')(r.ctr ?? 0) : 'chưa có file ads'));
  put('dg-cr-ads', T, (r) => (r.co_ads ? NB.fP(r.cr_ads) : 'chưa có file ads'));
  put('dg-cr', T, (r) => NB.fP(r.cr));
  put('dg-lai', T, (r) => NB.fUSD(r.loi_nhuan));
  put('dg-co-ban', T, (r) => `${NB.fN(r.co_ban)} / ${NB.fN(r.so_mau)}`);
  put('mt-muc', MT, (r) => (r.muc_tieu ? NB.fUSD(r.muc_tieu) : 'chưa đặt'));
  put('mt-dat', MT, (r) => NB.fUSD(r.da_dat));
  put('mt-ty-le', MT, (r) => (r.ty_le == null ? '—' : NB.fP(r.ty_le)));
  put('mt-du-kien', MT, (r) => NB.fUSD(r.du_kien) + (r.du_kien_ty_le == null ? '' : ' (' + NB.fP(r.du_kien_ty_le) + ' mục tiêu)'));
  put('mt-can', MT, (r) => (r.can_moi_ngay == null ? '—' : NB.fUSD(r.can_moi_ngay) + '/ngày trong ' + r.con_ngay + ' ngày còn lại'));
  put('mt-khoang', MT, (r) => `${dmy(r.tu)}/${r.tu.slice(0, 4)} → ${dmy(r.den)}/${r.den.slice(0, 4)}`);
  dash.draw('mt-thanh', (el) => {
    const r = MT();
    el.replaceChildren();
    if (!r || !r.muc_tieu) return;
    const mk = (cls, w) => { const s = document.createElement('span'); s.className = cls; s.style.width = Math.min(100, w * 100) + '%'; return s; };
    el.append(mk('mt-bar-dk', r.du_kien_ty_le ?? 0), mk('mt-bar-dat', r.ty_le ?? 0));
  });

  /* Biểu đồ sale + spend theo ngày, vùng nền = khoảng đang đánh giá */
  dash.draw('c-dg-ngay', (el) => {
    const d = dash.data('dg_ngay');
    if (d.status !== 'ok' || !d.data?.length) return NB.state(el, d, 'Chưa có số Sellerboard 2026 cho các mẫu quản lý.');
    const R = d.data.map((r) => ({ ...r, t: NB.parse(r.ngay) }));
    const yMax = d3.max(R, (r) => Math.max(r.sales, r.ads));
    const c = NB.chart(el, { x0: R[0].t, x1: d3.utcDay.offset(R.at(-1).t, 1), yMax, yFmt: (v) => '$' + d3.format('~s')(v), label: 'Doanh thu và ads spend mỗi ngày của các mẫu quản lý' });
    c.off = c.slot / 2;
    const W = R.filter((r) => r.trong_khoang);
    if (W.length) c.svg.insert('rect', ':first-child').attr('x', c.x(W[0].t)).attr('y', 8).attr('width', c.x(d3.utcDay.offset(W.at(-1).t, 1)) - c.x(W[0].t)).attr('height', c.H - 32).style('fill', 'var(--color-panel)');
    c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', (r) => c.x(r.t) + (c.slot - c.bw) / 2).attr('width', c.bw)
      .attr('y', (r) => c.y(r.sales)).attr('height', (r) => c.y(0) - c.y(r.sales)).style('fill', NB.C(0)).style('opacity', (r) => (r.trong_khoang ? 1 : 0.45));
    c.svg.append('path').datum(R).attr('d', d3.line().x((r) => c.x(r.t) + c.slot / 2).y((r) => c.y(r.ads))).style('fill', 'none').style('stroke', NB.C(1)).style('stroke-width', 2);
    NB.hover(el, c, R, (r) => [
      [NB.fDL(r.t)], ['Doanh thu', NB.fUSD(r.sales), NB.C(0)], ['Ads spend', NB.fUSD(r.ads), NB.C(1), 'line'], ['Đơn', NB.fN(r.units)],
      ['TACoS', NB.fP(r.tacos)], ['Sale ads / tổng', NB.fP(r.ads_sale_pct)],
      r.ctr != null ? ['CTR', d3.format('.2%')(r.ctr)] : ['CTR', 'chưa có file ads'], r.cr_ads != null ? ['CR ads', NB.fP(r.cr_ads)] : null,
    ]);
  });

  /* Bảng theo ngày */
  dash.draw('dg-bang-ngay', (tb) => {
    const d = dash.data('dg_ngay');
    tb.replaceChildren();
    if (d.status !== 'ok') return;
    for (const r of [...d.data].reverse()) {
      const tr = document.createElement('tr');
      if (r.trong_khoang) tr.className = 'nb-sel';
      const td = (t) => { const c = document.createElement('td'); c.textContent = t; tr.append(c); };
      td(NB.fDL(NB.parse(r.ngay))); td(NB.fUSD(r.sales)); td(NB.fN(r.units)); td(NB.fUSD(r.ads)); td(NB.fP(r.tacos)); td(NB.fP(r.ads_sale_pct));
      td(r.co_ads ? NB.fN(r.impressions) : '—'); td(r.co_ads ? NB.fN(r.clicks) : '—'); td(r.ctr != null ? d3.format('.2%')(r.ctr) : '—'); td(r.cr_ads != null ? NB.fP(r.cr_ads) : '—'); td(NB.fP(r.cr));
      tb.append(tr);
    }
  });

  /* Bảng từng mẫu */
  let sapXep = { f: 'sales', chieu: -1 }, timKw = '', locNhom = '';
  const COT = [
    ['ma', 'Mã', 's'], ['asin', 'ASIN', 's'], ['niche', 'Niche', 's'], ['acc', 'Acc', 's'], ['nhom', 'Nhóm', 's'],
    ['sales', 'Doanh thu', 'usd'], ['units', 'Đơn', 'n'], ['don_ngay', 'Đơn/ngày', 'n1'], ['spark', 'Đơn mỗi ngày', 'spark'],
    ['ads', 'Ads spend', 'usd'], ['ads_sale_pct', 'Sale ads / tổng', 'p'], ['tacos', 'TACoS', 'p'], ['ctr', 'CTR', 'p2'], ['cr_ads', 'CR ads', 'p'], ['cr', 'CR (đơn/session)', 'p'],
    ['loi_nhuan', 'Lãi', 'usd'], ['rank_moi', 'Rank tốt nhất (mới nhất)', 'rank'], ['rank_tot', 'Rank tốt nhất từ trước', 'rank2'], ['nhom_rank', 'Nhóm rank', 's'],
    ['du_bao_units', 'Dự báo đơn còn lại', 'n'], ['di_hang', 'Đã đi thêm', 'n'], ['them', '', 'btn'],
  ];
  for (const el of document.querySelectorAll('#dg-bang-head')) {
    el.replaceChildren(...COT.map(([f, t]) => {
      const th = document.createElement('th'); th.textContent = t; th.dataset.f = f;
      if (['ma', 'asin', 'niche', 'acc', 'nhom', 'rank_moi', 'rank_tot', 'nhom_rank'].includes(f)) th.classList.add('trai');
      if (!['spark', 'them'].includes(f)) { th.classList.add('nb-click'); th.addEventListener('click', () => { sapXep = { f, chieu: sapXep.f === f ? -sapXep.chieu : -1 }; dash.draw('dg-bang'); }); }
      return th;
    }));
  }
  for (const el of document.querySelectorAll('#dg-tim')) el.addEventListener('input', () => { timKw = el.value.trim().toLowerCase(); dash.draw('dg-bang'); dash.draw('dg-bang-note'); });
  for (const el of document.querySelectorAll('#dg-nhom')) el.addEventListener('change', () => { locNhom = el.value; dash.draw('dg-bang'); dash.draw('dg-bang-note'); });
  const loc = () => {
    const d = dash.data('dg_bang');
    if (d.status !== 'ok') return null;
    const R = d.data.filter((r) => (!locNhom || (r.nhom ?? 'Chưa bán') === locNhom) && (!timKw || [r.ma, r.asin, r.niche, r.sku, r.rank_kw].some((x) => (x || '').toLowerCase().includes(timKw))));
    const f = sapXep.f;
    return R.sort((a, b) => {
      const x = a[f], y = b[f];
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sapXep.chieu;
    });
  };
  function spark(o, tu, den) {
    const days = []; for (let d = tu; d <= den; d = DG.day(d, 1)) days.push(o[d] ?? 0);
    const w = Math.max(40, days.length * 6), h = 20, mx = Math.max(1, ...days);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Đơn mỗi ngày: ' + days.join(', '));
    days.forEach((v, i) => { const r = document.createElementNS(svg.namespaceURI, 'rect'); const bh = Math.max(v ? 2 : 1, (v / mx) * (h - 2)); r.setAttribute('x', i * (w / days.length) + 0.5); r.setAttribute('width', Math.max(1, w / days.length - 1)); r.setAttribute('y', h - bh); r.setAttribute('height', bh); r.style.fill = v ? NB.C(0) : 'var(--color-border-line)'; svg.append(r); });
    return svg;
  }
  dash.draw('dg-bang', (tb) => {
    tb.replaceChildren();
    const R = loc();
    if (!R) return;
    const t = T();
    const tacosMax = Number(dash.params().tacos_max ?? 30) / 100;
    for (const r of R) {
      const tr = document.createElement('tr');
      const td = (txt, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; if (txt != null) c.textContent = txt; tr.append(c); return c; };
      for (const [f, , kieu] of COT) {
        const v = r[f];
        if (kieu === 'spark') { td(null).append(spark(r.theo_ngay, t.tu, t.den)); continue; }
        if (kieu === 'btn') {
          const c = td(null); const b = document.createElement('button'); b.type = 'button'; b.className = 'nb-btn-sm'; b.textContent = '+ Đi hàng'; b.dataset.cap = 'sale.edit'; b.dataset.need = 'edit';
          b.addEventListener('click', () => moFormDiHang(r)); c.append(b); continue;
        }
        if (f === 'nhom') { const c = td(null, 'trai'); const p = document.createElement('span'); p.className = 'nb-pill ' + ({ 'Ngôi sao': 'sao', 'Bò sữa': 'bo', 'Câu hỏi': 'hoi', 'Con chó': 'cho' }[v] || 'it'); p.textContent = v ?? 'Chưa đủ số'; c.append(p); continue; }
        if (kieu === 'rank') { const c = td(v ?? '—', 'trai'); if (r.rank_kw) { const s = document.createElement('small'); s.textContent = r.rank_kw + (r.rank_sv ? ' (SV ' + NB.fN(r.rank_sv) + ')' : ''); c.append(s); c.classList.add('nb-name'); } continue; }
        if (kieu === 'rank2') { const c = td(v ?? '—', 'trai'); if (r.rank_tot_kw) { const s = document.createElement('small'); s.textContent = r.rank_tot_kw + (r.rank_tot_ngay ? ' · ' + dmy(r.rank_tot_ngay) : ''); c.append(s); c.classList.add('nb-name'); } continue; }
        if (f === 'acc' || f === 'nhom_rank') { td(v ?? '—', 'trai'); continue; }
        const txt = v == null ? '—' : kieu === 'usd' ? NB.fUSD(v) : kieu === 'n' ? NB.fN(v) : kieu === 'n1' ? d3.format(',.1f')(v) : kieu === 'p' ? NB.fP(v) : kieu === 'p2' ? d3.format('.2%')(v) : v;
        const c = td(txt);
        if (f === 'tacos' && v != null && v > tacosMax) c.className = 'nb-bad';
        if (f === 'loi_nhuan' && v < 0) c.className = 'nb-bad';
      }
      tb.append(tr);
    }
    if (window.AUTHUI) AUTHUI.apply(tb);
  });
  dash.draw('dg-bang-note', (el) => {
    const R = loc();
    el.textContent = R ? `${NB.fN(R.length)} mẫu. Bấm tiêu đề cột để sắp xếp. Nhóm theo cửa sổ ${dash.params().cua_so ?? 7} ngày và ngưỡng ở tab Dự báo; rank đọc trực tiếp từ tab Ranking của sheet PPC.` : '';
  });

  /* Đi thêm hàng */
  window.moFormDiHang = (r) => {
    const f = document.getElementById('form-di-hang');
    if (!f) return;
    f.elements.acc.value = r.acc; f.elements.asin.value = r.asin;
    f.elements.ngay.value = new Date().toISOString().slice(0, 10);
    document.getElementById('di-hang-mau').textContent = `${r.ma} · ${r.asin} · ${r.acc}` + (r.du_bao_units != null ? ` — dự báo còn bán ${NB.fN(r.du_bao_units)} đơn (thấp ${NB.fN(r.du_bao_thap)}, cao ${NB.fN(r.du_bao_cao)}), đã đi thêm ${NB.fN(r.di_hang)}` : '');
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
    f.elements.so_luong.focus();
  };
  dash.draw('dg-di-hang-log', (tb) => {
    const d = dash.data('di_hang'), sp = dash.data('mau_quan_ly');
    tb.replaceChildren();
    if (d.status !== 'ok') return;
    const ma = new Map((sp.data || []).map((m) => [m.acc + '|' + m.asin, m.ma]));
    const acc = dash.params().acc ?? '630PM';
    for (const r of d.data.filter((x) => acc === 'Tất cả' || x.acc === acc)) {
      const tr = document.createElement('tr');
      const td = (t) => { const c = document.createElement('td'); c.textContent = t; tr.append(c); return c; };
      td(dmy(r.ngay)); td(ma.get(r.acc + '|' + r.asin) || ''); td(r.asin); td(r.acc); td(NB.fN(r.so_luong)); td(r.ghi_chu || ''); td((r.nguoi || '').split('@')[0]);
      const c = td(''); const b = document.createElement('button'); b.type = 'button'; b.className = 'nb-btn-sm'; b.textContent = 'Xoá'; b.dataset.cap = 'sale.edit'; b.dataset.need = 'edit';
      b.addEventListener('click', async () => { b.disabled = true; await API.post('/api/di-hang/xoa', { id: r.id }); await API.napLai(); }); c.append(b);
      tb.append(tr);
    }
    if (window.AUTHUI) AUTHUI.apply(tb);
  });
})();
