/* Ô chọn Dự án (thanh trên cùng), tab So sánh tổng quan, tab Realtime hôm nay, quản lý dự án (tab Dữ liệu).
   Cách tính theo gói "Profit Dashboard" (SPEC.md / metrics.js), đổi nguồn số:
   - Gross = Lãi Sellerboard (ngày có file) hoặc Lãi ước tính (ngày chưa có file). ASIN lãi = Gross ≥ 0.
   - Gross / item = Σ Gross ÷ Σ units (item = cái bán, không phải số ASIN).
   - So với TB 3 ngày: trung bình mỗi ngày của khoảng đang xem so với trung bình 3 ngày ngay trước khoảng.
   - Cảnh báo hàng: units ngày cuối ÷ on-hand (Available + Reserved) × 100 > ngưỡng (mặc định 10%). Inbound chỉ hiển thị.
   - Đạt plan: Σ Gross ÷ Σ (plan Gross/ngày × số ngày) của các mẫu có plan; spend tương tự (plan nhập ở bảng Đánh giá). */
(() => {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dmy = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
  const usd = (v) => (v == null || !Number.isFinite(v) ? '—' : d3.format('$,.0f')(v).replace('$-', '-$'));
  const usd2 = (v) => (v == null || !Number.isFinite(v) ? '—' : d3.format('$,.2f')(v).replace('$-', '-$'));
  const pct = (v, f = '.0%') => (v == null || !Number.isFinite(v) ? '—' : d3.format(f)(v));
  const soNgay = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 864e5) + 1;
  const nguongHang = () => Number(dash.data('cai_dat').data?.canh_bao_hang) || 10;
  /* Mũi tên: tangTot=true thì tăng là tốt (lãi, gross); false thì tăng là xấu (số mã / tổng lỗ) */
  function mui(delta, tangTot, fmt) {
    if (delta == null || !Number.isFinite(delta) || Math.abs(delta) < 0.005) return el('span', 'ss-mui', '→ 0');
    const tot = tangTot ? delta > 0 : delta < 0;
    return el('span', 'ss-mui ' + (tot ? 'ss-tot' : 'ss-xau'), (delta > 0 ? '▲ ' : '▼ ') + (fmt ? fmt(Math.abs(delta)) : d3.format(',.1~f')(Math.abs(delta))));
  }
  const mauPlan = (p) => (p == null ? '' : p >= 1 ? 'ss-tot' : p >= 0.8 ? 'ss-vua' : 'ss-xau');

  /* ================= Ô chọn Dự án ================= */
  (() => {
    const sel = document.getElementById('f-du-an');
    if (!sel) return;
    const ve = () => {
      const cur = dash.duAn?.slug || '';
      sel.replaceChildren(new Option('Tất cả dự án', ''), ...dash.dsDuAn.map((x) => new Option(`${x.ten} · ${x.nguoi}`, x.slug)));
      sel.value = cur;
    };
    ve();
    sel.addEventListener('change', () => { location.href = '/' + sel.value + location.hash; });
    window.veChonDuAn = ve;
  })();

  /* ================= Dự án (tab Dữ liệu) ================= */
  dash.draw('du-an-ds', (box) => {
    const t = el('table', 'nb-table');
    t.innerHTML = '<thead><tr><th>Dự án</th><th>Người care</th><th>Trang</th><th>Số mẫu</th><th></th></tr></thead>';
    const tb = el('tbody'), m = dash.data('mau_tat_ca').data || [];
    for (const x of dash.dsDuAn) {
      const tr = el('tr');
      tr.append(el('td', null, x.ten), el('td', null, x.nguoi));
      const a = el('a', null, '/' + x.slug); a.href = '/' + x.slug; const c = el('td'); c.append(a); tr.append(c);
      tr.append(el('td', null, NB.fN(m.filter((q) => q.nguoi === x.nguoi).length)));
      const cn = el('td'), s = el('button', 'nb-btn-sm', 'Sửa'), xo = el('button', 'nb-btn-sm', 'Xoá');
      s.type = xo.type = 'button'; s.dataset.cap = xo.dataset.cap = 'sale.edit'; s.dataset.need = xo.dataset.need = 'edit';
      s.addEventListener('click', () => { const f = document.getElementById('form-du-an'); f.slug.value = x.slug; f.ten.value = x.ten; f.nguoi.value = x.nguoi; f.ten.focus(); });
      xo.addEventListener('click', async () => {
        if (!xo.dataset.chac) { xo.dataset.chac = '1'; xo.textContent = `Bấm lần nữa để xoá dự án ${x.ten}`; setTimeout(() => { delete xo.dataset.chac; xo.textContent = 'Xoá'; }, 4000); return; }
        try { const k = await API.post('/api/du-an', { slug: x.slug, xoa: true }); dash.dsDuAn.splice(0, Infinity, ...k.du_an); veChonDuAn(); dash.redraw(); thongBao(`Đã xoá dự án ${x.ten} (mẫu và số liệu giữ nguyên).`); }
        catch (e) { thongBao('Không xoá được: ' + e.message, true); }
      });
      cn.append(s, ' ', xo); tr.append(cn); tb.append(tr);
    }
    t.append(tb); box.replaceChildren(t);
  });
  const fDa = document.getElementById('form-du-an');
  if (fDa) fDa.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = { slug: fDa.slug.value.trim().toLowerCase(), ten: fDa.ten.value.trim(), nguoi: fDa.nguoi.value.trim() };
    try { const k = await API.post('/api/du-an', d); dash.dsDuAn.splice(0, Infinity, ...k.du_an); veChonDuAn(); dash.redraw(); fDa.reset(); thongBao(`Đã lưu dự án ${d.ten} — trang /${d.slug}.`); }
    catch (err) { thongBao('Không lưu được: ' + err.message, true); }
  });

  /* ================= So sánh tổng quan ================= */
  const SS = { sap: { f: 'gross', chieu: -1 }, nguoi: null, an: new Set() };
  try { const l = JSON.parse(localStorage.getItem('sale-orn-ss') || '{}'); if (Array.isArray(l.an)) SS.an = new Set(l.an); } catch {}

  /* Ngày mới nhất có số của phạm vi đang xem */
  dash.calc('ss_ngay_cuoi', {
    title: 'Ngày mới nhất có số (tab So sánh)', inputs: ['asin_ngay', 'mau_quan_ly'],
    fn: (an, mq) => { const ql = new Set(mq.map((m) => m.acc + '|' + m.asin)); let x = ''; for (const r of an) if (r.nam === '2026' && Number(r.units) && ql.has(r.acc + '|' + r.asin) && r.ngay_khop > x) x = r.ngay_khop; return x || null; },
  });
  const khoang = () => {
    const cuoi = dash.data('ss_ngay_cuoi').data;
    const p = dash.params();
    let den = p.ss_den || cuoi, tu = p.ss_tu || den;
    if (tu && den && tu > den) [tu, den] = [den, tu];
    return { tu, den, cuoi };
  };

  dash.calc('ss_mau', {
    title: 'Từng mẫu trong khoảng (tab So sánh)', inputs: ['asin_ngay', 'mau_quan_ly', 'ngay_file_lai', 'ton_kho', 'danh_gia_tay', 'ss_ngay_cuoi', 'cai_dat'],
    fn: (an, mq, nfl, ton, tay) => {
      const { tu, den } = khoang();
      if (!tu || !den) return [];
      const N = soNgay(tu, den), t3 = day(tu, -3), t1 = day(tu, -1);
      const file = new Set(nfl.map(([a, d]) => a + '|' + d));
      const R = new Map(mq.map((m) => [m.acc + '|' + m.asin, { m, units: 0, sales: 0, gross: 0, ads: 0, uoc: 0, g3: 0, u3: 0, n3: {}, uCuoi: 0, gCuoi: 0 }]));
      for (const r of an) {
        if (r.nam !== '2026' || r.ngay_khop < t3 || r.ngay_khop > den) continue;
        const o = R.get(r.acc + '|' + r.asin); if (!o) continue;
        const coFile = file.has(r.acc + '|' + r.ngay_khop);
        const g = coFile ? Number(r.loi_nhuan) || 0 : Number(r.lai_uoc) || 0;
        if (r.ngay_khop >= tu) {
          o.units += Number(r.units) || 0; o.sales += Number(r.sales) || 0; o.ads += Number(r.ads) || 0; o.gross += g;
          if (!coFile && Number(r.units)) o.uoc += 1;
          if (r.ngay_khop === den) { o.uCuoi += Number(r.units) || 0; o.gCuoi += g; }
        } else if (r.ngay_khop <= t1) { o.g3 += g; o.u3 += Number(r.units) || 0; o.n3[r.ngay_khop] = (o.n3[r.ngay_khop] || 0) + g; }
      }
      const ngT = {};
      for (const t of ton) if (!ngT[t.acc] || t.ngay > ngT[t.acc]) ngT[t.acc] = t.ngay;
      const T = new Map(ton.filter((t) => t.ngay === ngT[t.acc]).map((t) => [t.acc + '|' + t.asin, t]));
      const P = {};
      for (const x of tay) if (x.truong === 'plan_gross' || x.truong === 'plan_spend') (P[x.acc + '|' + x.asin] ??= {})[x.truong] = Number(x.gia_tri);
      const thr = nguongHang();
      return [...R.entries()].map(([k, o]) => {
        const m = o.m, t = T.get(k), onHand = t ? (Number(t.av) || 0) + (Number(t.res) || 0) : null;
        const tbNgay = o.gross / N, tb3 = o.g3 / 3;
        const p = P[k] || {};
        const banOn = onHand ? o.uCuoi / onHand : null;
        return {
          k, acc: m.acc, asin: m.asin, ma: m.ma || '', nguoi: m.nguoi || 'Nguyễn Khánh', anh: m.anh, anh_v: m.anh_v,
          units: o.units, sales: o.sales, gross: o.gross, ads: o.ads, gpi: o.units ? o.gross / o.units : null, uoc: o.uoc,
          tb_ngay: tbNgay, tb3, d3: tbNgay - tb3, g3: o.g3, n3: o.n3,
          lai: o.gross >= 0, co_ban: o.units > 0 || o.ads > 0,
          on_hand: onHand, inbound: t ? Number(t.inb) || 0 : null, u_cuoi: o.uCuoi, ban_on: banOn, canh_bao: banOn != null && banOn * 100 > thr,
          het_hang: onHand === 0 && o.units > 0,
          spu: o.units ? o.ads / o.units : null, tacos: o.sales ? o.ads / o.sales : null,
          plan_g: Number.isFinite(p.plan_gross) ? p.plan_gross * N : null, plan_s: Number.isFinite(p.plan_spend) ? p.plan_spend * N : null,
        };
      });
    },
  });

  function goiY(r) {
    const ds = [];
    if (r.canh_bao || r.het_hang) ds.push(r.het_hang ? 'Hết on-hand — đi hàng' : 'Chú ý hàng, xem đi thêm');
    if (!r.lai) ds.push(r.tacos != null && r.tacos > 0.3 ? 'Giảm bid/budget (TACoS cao)' : r.d3 > 0 ? 'Đang cải thiện, giữ hướng' : 'Xem lại ads / giá vốn');
    else ds.push(r.d3 >= 0 ? 'Giữ, cân nhắc tăng budget' : 'Lãi giảm — theo dõi');
    return ds.join(' · ');
  }

  function gop(rows, N) {
    const t = { units: 0, sales: 0, gross: 0, ads: 0, pc: 0, ps: 0, lc: 0, ls: 0, pHon: 0, lCai: 0, canh: 0, pg: 0, pgG: 0, psp: 0, psA: 0, so: 0, a3: { pc: 0, ps: 0, lc: 0, ls: 0 } };
    for (const r of rows) {
      if (!r.co_ban && !r.g3) continue;
      t.so += 1; t.units += r.units; t.sales += r.sales; t.gross += r.gross; t.ads += r.ads;
      if (r.co_ban) {
        if (r.lai) { t.pc += 1; t.ps += r.gross; if (r.d3 > 0) t.pHon += 1; } else { t.lc += 1; t.ls += -r.gross; if (r.d3 > 0) t.lCai += 1; }
      }
      if (r.canh_bao || r.het_hang) t.canh += 1;
      if (r.plan_g != null) { t.pg += r.plan_g; t.pgG += r.gross; }
      if (r.plan_s != null) { t.psp += r.plan_s; t.psA += r.ads; }
      for (const g of Object.values(r.n3 || {})) { if (g >= 0) { t.a3.pc += 1; t.a3.ps += g; } else { t.a3.lc += 1; t.a3.ls += -g; } }
    }
    for (const k of Object.keys(t.a3)) t.a3[k] /= 3;
    /* so số mã/tổng lãi lỗ trung bình mỗi ngày của khoảng với TB 3 ngày trước — khoảng 1 ngày thì là chính ngày đó */
    Object.assign(t, { N, gpi: t.units ? t.gross / t.units : null, ban_ngay: t.units / N, plan_g_pct: t.pg ? t.pgG / t.pg : null, plan_s_pct: t.psp ? t.psA / t.psp : null });
    return t;
  }

  dash.calc('ss_nguoi', {
    title: 'Từng người (tab So sánh)', inputs: ['ss_mau'],
    fn: (rows) => {
      const { tu, den } = khoang(); if (!tu) return [];
      const N = soNgay(tu, den), by = {};
      for (const r of rows) (by[r.nguoi] ??= []).push(r);
      return Object.entries(by).map(([nguoi, rs]) => ({ nguoi, du_an: dash.dsDuAn.filter((x) => x.nguoi === nguoi).map((x) => x.ten).join(', '), ...gop(rs, N), rows: rs }));
    },
  });

  dash.draw('ss-the', (box) => {
    const ds = dash.data('ss_nguoi');
    if (ds.status !== 'ok') { box.textContent = ds.status === 'error' ? 'Lỗi tính số.' : 'Đang tải…'; return; }
    const { tu, den } = khoang();
    const all = gop(dash.data('ss_mau').data, tu ? soNgay(tu, den) : 1);
    const nay = DG.homNayLA(), con = Math.max(0, soNgay(nay, '2026-12-31') - 1);
    const the = (nhan, lon, ghi, lop) => { const c = el('div', 'nb-card'); c.append(el('span', 'nb-card-label', nhan)); const b = el('span', 'nb-big' + (lop ? ' ' + lop : '')); if (lon instanceof Node) b.append(lon); else b.textContent = lon; c.append(b); for (const g of [].concat(ghi)) if (g != null) { const n = el('span', 'nb-card-note'); if (g instanceof Node) n.append(g); else n.textContent = g; c.append(n); } return c; };
    const kh = tu === den ? dmy(den) : `${dmy(tu)} → ${dmy(den)} (${all.N} ngày)`;
    const lo = el('span'); lo.append(el('span', 'ss-tot', NB.fN(all.pc)), ' / ', el('span', 'ss-xau', NB.fN(all.lc)));
    const pl = el('span'); pl.append(el('span', mauPlan(all.plan_g_pct), pct(all.plan_g_pct)), ' · ', el('span', all.plan_s_pct == null ? '' : all.plan_s_pct <= 1.1 ? 'ss-tot' : 'ss-xau', pct(all.plan_s_pct)));
    box.replaceChildren(
      the('Gross · ' + kh, usd(all.gross), [`${usd2(all.gpi)} / item · ${NB.fN(all.units)} units · ${d3.format(',.1f')(all.ban_ngay)} units/ngày`], all.gross < 0 ? 'ss-xau' : ''),
      the('ASIN lãi / lỗ', lo, [`Lãi ${usd(all.ps)} · Lỗ ${usd(all.ls)}`, `Lãi hơn TB 3 ngày: ${all.pHon}/${all.pc} · lỗ cải thiện: ${all.lCai}/${all.lc}`]),
      the('Đạt plan (gross · spend)', pl, [all.pg ? `Plan gross ${usd(all.pg)} · plan spend ${usd(all.psp)}` : 'Chưa nhập plan — nhập cột Plan Gross/ngày, Plan Ads/ngày ở bảng Đánh giá']),
      the('ASIN cảnh báo hàng', NB.fN(all.canh), [`Bán ${dmy(den)} > ${nguongHang()}% on-hand hoặc hết on-hand`], all.canh ? 'ss-xau' : 'ss-tot'),
      the('Mục tiêu tháng 12', `Còn ${con} ngày`, ['Mã lãi → lãi hơn · mã lỗ → lãi lại / hoà vốn']),
    );
  });

  const COT_NG = [
    ['nguoi', 'Người · dự án', 'trai'], ['units', 'Units'], ['ban_ngay', 'Bán / ngày'], ['gross', 'Gross'], ['gpi', 'Gross / item'],
    ['ps', 'ASIN lãi · tổng lãi'], ['ls', 'ASIN lỗ · tổng lỗ'], ['plan_g_pct', 'Đạt plan (gross · spend)'], ['canh', 'Cảnh báo hàng'],
  ];
  dash.draw('ss-nguoi', (box) => {
    const ds = dash.data('ss_nguoi');
    if (ds.status !== 'ok') { box.textContent = 'Đang tải…'; return; }
    const R = [...ds.data].sort((a, b) => { const f = SS.sap.f; const x = a[f], y = b[f]; return (typeof x === 'string' ? String(x).localeCompare(y) : (x ?? -Infinity) - (y ?? -Infinity)) * SS.sap.chieu; });
    if (!R.length) { box.replaceChildren(el('p', 'nb-empty', 'Chưa có số trong khoảng này.')); return; }
    const t = el('table', 'nb-table ss-bang'), hr = el('tr');
    for (const [f, ten, lop] of COT_NG) {
      const th = el('th', lop || '', ten + (SS.sap.f === f ? (SS.sap.chieu < 0 ? ' ▼' : ' ▲') : ''));
      th.tabIndex = 0; th.setAttribute('aria-sort', SS.sap.f === f ? (SS.sap.chieu < 0 ? 'descending' : 'ascending') : 'none');
      const sap = () => { SS.sap = { f, chieu: SS.sap.f === f ? -SS.sap.chieu : -1 }; dash.draw('ss-nguoi'); };
      th.addEventListener('click', sap); th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sap(); } });
      hr.append(th);
    }
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    const o2 = (main, sub, lop) => { const c = el('td', lop || ''); if (main instanceof Node) c.append(main); else c.append(main); if (sub != null) { const s = el('small'); if (sub instanceof Node) s.append(sub); else s.textContent = sub; c.append(s); } return c; };
    for (const r of R) {
      const tr = el('tr'); if (SS.nguoi === r.nguoi) tr.className = 'on';
      tr.tabIndex = 0; tr.setAttribute('aria-label', 'Xem mã của ' + r.nguoi);
      const mo = () => { SS.nguoi = SS.nguoi === r.nguoi ? null : r.nguoi; dash.draw('ss-nguoi'); dash.draw('ss-chi-tiet'); if (SS.nguoi) document.getElementById('ss-chi-tiet')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      tr.addEventListener('click', mo); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') mo(); });
      tr.append(o2(r.nguoi, r.du_an || '—', 'trai'));
      tr.append(o2(NB.fN(r.units), `${NB.fN(r.so)} mẫu`));
      tr.append(o2(d3.format(',.1f')(r.ban_ngay), 'units/ngày'));
      tr.append(o2(usd(r.gross), null, r.gross < 0 ? 'ss-xau' : ''));
      tr.append(o2(usd2(r.gpi)));
      const lai = el('span'); lai.append(`${NB.fN(r.pc)} mã · ${usd(r.ps)}`, mui(r.ps / r.N - r.a3.ps, true, usd));
      tr.append(o2(lai, `Lãi hơn TB 3 ngày: ${r.pHon}/${r.pc} · TB 3 ngày ${d3.format(',.1f')(r.a3.pc)} mã/ngày`));
      const lo = el('span'); lo.append(`${NB.fN(r.lc)} mã · ${usd(r.ls)}`, mui(r.ls / r.N - r.a3.ls, false, usd));
      tr.append(o2(lo, `Cải thiện: ${r.lCai}/${r.lc} · TB 3 ngày ${d3.format(',.1f')(r.a3.lc)} mã/ngày`));
      const pl = el('span'); pl.append(el('span', mauPlan(r.plan_g_pct), pct(r.plan_g_pct)), ' · ', el('span', r.plan_s_pct == null ? '' : r.plan_s_pct <= 1.1 ? 'ss-tot' : 'ss-xau', pct(r.plan_s_pct)));
      tr.append(o2(pl, r.pg ? `plan ${usd(r.pg)}` : 'chưa có plan'));
      tr.append(o2(el('span', r.canh ? 'ss-xau' : 'ss-tot', NB.fN(r.canh)), 'mã'));
      tb.append(tr);
    }
    t.append(tb); box.replaceChildren(t);
  });

  const COT_MA = [
    ['anh', 'Ảnh'], ['ma', 'Mã · ASIN'], ['acc', 'Acc'], ['on_hand', 'On-hand'], ['inbound', 'Inbound'], ['ban_on', 'Bán / on-hand'],
    ['units', 'Units'], ['gross', 'Gross'], ['gpi', 'Gross / item'], ['ads', 'Ads spend'], ['spu', 'Spend / unit'], ['tacos', 'TACoS'],
    ['d3', 'So với TB 3 ngày'], ['plan', 'Đạt plan'], ['goi_y', 'Gợi ý'],
  ];
  dash.draw('ss-chi-tiet', (box) => {
    const ds = dash.data('ss_nguoi');
    const ng = ds.status === 'ok' && SS.nguoi ? ds.data.find((x) => x.nguoi === SS.nguoi) : null;
    if (!ng) { box.replaceChildren(); return; }
    const h = el('h2', null, `Chi tiết · ${ng.nguoi}`);
    const nut = el('button', 'nb-btn-sm', 'Cột hiển thị'); nut.type = 'button'; nut.setAttribute('aria-expanded', 'false');
    const chon = el('div', 'ss-cot-chon'); chon.hidden = true;
    for (const [f, ten] of COT_MA) {
      const l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = !SS.an.has(f);
      c.addEventListener('change', () => { if (c.checked) SS.an.delete(f); else SS.an.add(f); try { localStorage.setItem('sale-orn-ss', JSON.stringify({ an: [...SS.an] })); } catch {} dash.draw('ss-chi-tiet'); });
      l.append(c, ten); chon.append(l);
    }
    nut.addEventListener('click', () => { chon.hidden = !chon.hidden; nut.setAttribute('aria-expanded', String(!chon.hidden)); });
    const dau = el('div', 'nb-controls'); dau.append(nut, el('span', 'nb-sub', 'Bấm một mã để xem biểu đồ theo ngày.'));
    const rows = ng.rows.filter((r) => r.co_ban || r.g3);
    const nhom = [
      ['Đang lãi', rows.filter((r) => r.co_ban && r.lai).sort((a, b) => b.gross - a.gross)],
      ['Đang lỗ', rows.filter((r) => r.co_ban && !r.lai).sort((a, b) => a.gross - b.gross)],
      ['Cảnh báo hàng', ng.rows.filter((r) => r.canh_bao || r.het_hang).sort((a, b) => (b.ban_on ?? 9) - (a.ban_on ?? 9))],
    ];
    const cot = COT_MA.filter(([f]) => !SS.an.has(f));
    const dgMap = new Map((dash.data('dg_bang').data || []).map((r) => [r.acc + '|' + r.asin, r]));
    const khoi = [h, dau, chon];
    for (const [ten, rs] of nhom) {
      const w = el('div', 'ss-nhom'); w.append(el('h3', null, `${ten} (${rs.length})`));
      if (!rs.length) { w.append(el('p', 'nb-empty', 'Không có mã.')); khoi.push(w); continue; }
      const wrap = el('div', 'nb-table-wrap'), t = el('table', 'nb-table ss-bang'), hr = el('tr');
      for (const [f, tc] of cot) { const th = el('th', 'khong-sap' + (f === 'ma' || f === 'goi_y' || f === 'acc' ? ' trai' : ''), tc); hr.append(th); }
      const th = el('thead'); th.append(hr); t.append(th);
      const tb = el('tbody');
      for (const r of rs) {
        const tr = el('tr'); tr.tabIndex = 0;
        const mo = () => { const d = dgMap.get(r.k); if (d) CT.mo(d); else thongBao('Mẫu này chưa có trong bảng Đánh giá của khoảng đang chọn.', true); };
        tr.addEventListener('click', mo); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') mo(); });
        for (const [f] of cot) {
          const c = el('td');
          if (f === 'anh') { if (r.anh_v || r.anh) { const im = el('img', 'ss-anh'); im.loading = 'lazy'; im.alt = r.ma; im.src = r.anh_v ? `/anh/${encodeURIComponent(r.acc)}/${r.asin}?v=${r.anh_v}` : (/^https?:/.test(r.anh) ? r.anh : `https://lh3.googleusercontent.com/d/${r.anh}=w120`); c.append(im); } }
          else if (f === 'ma') { c.className = 'trai'; c.append(r.ma || '—'); const s = el('small'); const a = el('a', null, r.asin); a.href = 'https://www.amazon.com/dp/' + r.asin; a.target = '_blank'; a.rel = 'noopener'; a.addEventListener('click', (e) => e.stopPropagation()); s.append(a); c.append(s); }
          else if (f === 'acc') { c.className = 'trai'; c.textContent = r.acc; }
          else if (f === 'on_hand') c.textContent = r.on_hand == null ? '—' : NB.fN(r.on_hand);
          else if (f === 'inbound') c.textContent = r.inbound == null ? '—' : NB.fN(r.inbound);
          else if (f === 'ban_on') { c.textContent = r.ban_on == null ? (r.het_hang ? 'hết' : '—') : pct(r.ban_on, '.1%'); if (r.canh_bao || r.het_hang) c.className = 'ss-xau'; else if (r.ban_on != null) c.className = 'ss-tot'; c.title = `Bán ${dmy(khoang().den)}: ${r.u_cuoi} · on-hand ${r.on_hand ?? '—'}`; }
          else if (f === 'units') c.textContent = NB.fN(r.units);
          else if (f === 'gross') { c.textContent = usd2(r.gross); if (r.gross < 0) c.className = 'ss-xau'; if (r.uoc) c.title = `${r.uoc} ngày chưa có file Sellerboard — dùng Lãi ước tính`; }
          else if (f === 'gpi') c.textContent = usd2(r.gpi);
          else if (f === 'ads') c.textContent = usd2(r.ads);
          else if (f === 'spu') c.textContent = usd2(r.spu);
          else if (f === 'tacos') { c.textContent = pct(r.tacos); if (r.tacos != null) c.className = r.tacos < 0.2 ? 'ss-tot' : r.tacos <= 0.3 ? 'ss-vua' : 'ss-xau'; }
          else if (f === 'd3') { c.append(usd2(r.tb_ngay) + '/ngày', mui(r.d3, true, usd2)); const s = el('small', null, r.lai ? (r.d3 > 0 ? 'Lãi hơn' : 'Lãi ít hơn') + ` TB 3 ngày (${usd2(r.tb3)})` : (r.d3 > 0 ? 'Lỗ cải thiện' : 'Lỗ thêm') + ` so với TB 3 ngày (${usd2(r.tb3)})`); c.append(s); }
          else if (f === 'plan') { const p = r.plan_g ? r.gross / r.plan_g : null; c.append(el('span', mauPlan(p), pct(p))); if (r.plan_s) c.append(el('small', r.ads / r.plan_s <= 1.1 ? 'ss-tot' : 'ss-xau', 'spend ' + pct(r.ads / r.plan_s))); }
          else if (f === 'goi_y') { c.className = 'trai'; c.textContent = goiY(r); c.style.whiteSpace = 'normal'; c.style.minWidth = '180px'; }
          tr.append(c);
        }
        tb.append(tr);
      }
      t.append(tb); wrap.append(t); w.append(wrap); khoi.push(w);
    }
    box.replaceChildren(...khoi);
  });

  /* Điều khiển khoảng ngày + ngưỡng */
  const iTu = document.getElementById('ss-tu'), iDen = document.getElementById('ss-den'), iNg = document.getElementById('ss-nguong');
  dash.onData(() => {
    const { tu, den, cuoi } = khoang();
    if (iTu && document.activeElement !== iTu) { iTu.value = tu || ''; iTu.max = cuoi || ''; }
    if (iDen && document.activeElement !== iDen) { iDen.value = den || ''; iDen.max = cuoi || ''; }
    if (iNg && document.activeElement !== iNg) iNg.value = nguongHang();
  });
  iTu?.addEventListener('change', () => dash.setParams({ ss_tu: iTu.value || '', ss_den: iDen.value || '' }));
  iDen?.addEventListener('change', () => dash.setParams({ ss_tu: iTu.value || '', ss_den: iDen.value || '' }));
  document.getElementById('ss-moi-nhat')?.addEventListener('click', () => dash.setParams({ ss_tu: '', ss_den: '' }));
  document.getElementById('ss-7')?.addEventListener('click', () => { const c = dash.data('ss_ngay_cuoi').data; if (c) dash.setParams({ ss_tu: day(c, -6), ss_den: c }); });
  iNg?.addEventListener('change', async () => {
    const v = Math.min(100, Math.max(1, Number(iNg.value) || 10));
    try { const cd = await API.post('/api/cai-dat', { canh_bao_hang: v }); dash.setSources({ cai_dat: cd }); thongBao(`Ngưỡng cảnh báo hàng: ${v}%.`); }
    catch (e) { thongBao('Không lưu được ngưỡng: ' + e.message, true); }
  });

  /* ================= Realtime hôm nay ================= */
  const RT = { d: null, truoc: null, loi: '', t: null, nguoi: null, dang: false };
  const tabRt = () => !document.getElementById('tab-realtime')?.hidden;
  async function napRt(ep) {
    if (RT.dang) return;
    RT.dang = true;
    try {
      const r = await fetch('/api/realtime' + (ep ? '?lam-moi' : ''));
      const d = await r.json();
      if (!r.ok) throw new Error(d.loi || r.status);
      /* Mũi tên so với lần cập nhật trước có số khác (poll không đổi số thì giữ mốc so cũ) */
      const vt = (x) => JSON.stringify((x?.items || []).map((i) => [i.acc, i.asin, i.units, i.revenue, i.ads, i.gross]));
      if (!RT.d || RT.d.ngay !== d.ngay) RT.truoc = null; else if (vt(RT.d) !== vt(d)) RT.truoc = RT.d;
      RT.d = d; RT.loi = '';
    } catch (e) { RT.loi = String(e.message || e); }
    RT.dang = false;
    for (const n of ['rt-nguon', 'rt-the', 'rt-nguoi', 'rt-chi-tiet']) dash.draw(n);
    henRt();
  }
  function henRt() {
    clearTimeout(RT.t);
    if (!tabRt() || document.hidden) return;
    const gl = RT.d?.items?.some((x) => x.nguon === 'gologin');
    RT.t = setTimeout(() => napRt(false), gl ? 5000 : 60000);
  }
  const trongPhamVi = (x) => { const n = dash.params().nguoi || 'Tất cả'; return n === 'Tất cả' || x.nguoi === n; };
  function gopRt(items) {
    const t = { units: 0, revenue: 0, gross: 0, ads: 0, budget: 0, pc: 0, pGross: 0, lc: 0, lNet: 0, co_ads: false, co_budget: false };
    for (const x of items) {
      t.units += x.units; t.revenue += x.revenue; t.gross += x.gross;
      if (x.ads != null) { t.ads += x.ads; t.co_ads = true; }
      if (x.budget != null) { t.budget += x.budget; t.co_budget = true; }
      if (x.gross >= 0) { t.pc += 1; t.pGross += x.gross; } else { t.lc += 1; t.lNet += x.gross; }
    }
    t.gpi = t.units ? t.gross / t.units : null;
    return t;
  }
  const itemsRt = (d) => (d?.items || []).filter(trongPhamVi);
  dash.draw('rt-nguon', (box) => {
    if (RT.loi) { box.textContent = 'Không đọc được realtime: ' + RT.loi; return; }
    const d = RT.d; if (!d) { box.textContent = 'Đang tải…'; return; }
    const pg = d.nguon.postgres, gl = d.nguon.gologin;
    const gio = (s) => (s ? s.slice(11, 16) : '—');
    box.textContent = `Ngày ${dmy(d.ngay)} · cập nhật ${gio(d.luc)} giờ VN · Postgres: ${pg.loi ? 'lỗi — ' + pg.loi : 'đọc lúc ' + gio(pg.luc)} · GoLogin: ${gl.luc ? 'nhận lúc ' + gio(gl.luc) + (itemsRt(d).some((x) => x.nguon === 'gologin') ? ' (đang dùng)' : ` (cũ hơn ${gl.tuoi_toi_da_phut} phút, không dùng)`) : 'chưa nối'}`;
  });
  dash.draw('rt-the', (box) => {
    const d = RT.d; if (!d) { box.replaceChildren(); return; }
    const a = gopRt(itemsRt(d)), b = RT.truoc ? gopRt(itemsRt(RT.truoc)) : null;
    const the = (nhan, gt, fmt, cu, tangTot, ghi) => {
      const c = el('div', 'nb-card'); c.append(el('span', 'nb-card-label', nhan));
      const s = el('span'); s.append(el('span', 'nb-big', fmt(gt))); if (cu != null) s.append(mui(gt - cu, tangTot, fmt)); c.append(s);
      if (ghi) c.append(el('span', 'nb-card-note', ghi)); return c;
    };
    box.replaceChildren(
      the('Gross tạm tính', a.gross, usd2, b?.gross, true, `Revenue ${usd2(a.revenue)}`),
      the('Units', a.units, NB.fN, b?.units, true, `${NB.fN(itemsRt(d).filter((x) => x.units).length)} mã có bán`),
      the('Gross / item', a.gpi ?? 0, usd2, b?.gpi, true),
      the('Gross mã lãi', a.pGross, usd2, b?.pGross, true, `${a.pc} mã`),
      the('Lãi/lỗ ròng mã lỗ', a.lNet, usd2, b?.lNet, true, `${a.lc} mã${a.co_ads ? '' : ' · chưa có ads hôm nay — ads ước theo TACoS'}`),
    );
  });
  dash.draw('rt-nguoi', (box) => {
    const d = RT.d; if (!d) { box.replaceChildren(); return; }
    const by = {}; for (const x of itemsRt(d)) (by[x.nguoi] ??= []).push(x);
    const byT = {}; for (const x of itemsRt(RT.truoc)) (byT[x.nguoi] ??= []).push(x);
    const t = el('table', 'nb-table ss-bang');
    t.innerHTML = '<thead><tr><th class="trai khong-sap">Người</th><th class="khong-sap">Units</th><th class="khong-sap">Revenue</th><th class="khong-sap">Gross tạm tính</th><th class="khong-sap">Gross / item</th><th class="khong-sap">Ads spend</th><th class="khong-sap">Mã lãi · lỗ</th></tr></thead>';
    const tb = el('tbody');
    const R = Object.entries(by).map(([n, xs]) => ({ n, a: gopRt(xs), b: byT[n] ? gopRt(byT[n]) : null })).sort((x, y) => y.a.gross - x.a.gross);
    if (!R.length) { box.replaceChildren(el('p', 'nb-empty', 'Hôm nay chưa có đơn của các mẫu quản lý.')); return; }
    for (const { n, a, b } of R) {
      const tr = el('tr'); if (RT.nguoi === n) tr.className = 'on'; tr.tabIndex = 0;
      const mo = () => { RT.nguoi = RT.nguoi === n ? null : n; dash.draw('rt-nguoi'); dash.draw('rt-chi-tiet'); };
      tr.addEventListener('click', mo); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') mo(); });
      const c = (v, cu, fmt, tangTot) => { const td = el('td', null, fmt(v)); if (cu != null) td.append(mui(v - cu, tangTot, fmt)); return td; };
      tr.append(el('td', 'trai', n), c(a.units, b?.units, NB.fN, true), c(a.revenue, b?.revenue, usd2, true), c(a.gross, b?.gross, usd2, true), el('td', null, usd2(a.gpi)), el('td', null, a.co_ads ? usd2(a.ads) : '—'));
      const ll = el('td'); ll.append(el('span', 'ss-tot', String(a.pc)), ' · ', el('span', 'ss-xau', String(a.lc))); tr.append(ll);
      tb.append(tr);
    }
    t.append(tb); box.replaceChildren(t);
  });
  dash.draw('rt-chi-tiet', (box) => {
    const d = RT.d; if (!d || !RT.nguoi) { box.replaceChildren(); return; }
    const chiLo = document.getElementById('rt-chi-lo')?.checked;
    const cu = new Map(itemsRt(RT.truoc).map((x) => [x.acc + '|' + x.asin, x]));
    const xs = itemsRt(d).filter((x) => x.nguoi === RT.nguoi && (!chiLo || x.gross < 0)).sort((a, b) => a.gross - b.gross);
    const t = el('table', 'nb-table ss-bang');
    t.innerHTML = '<thead><tr><th class="trai khong-sap">Mã · ASIN</th><th class="trai khong-sap">Acc</th><th class="khong-sap">Units</th><th class="khong-sap">Revenue</th><th class="khong-sap">Ads spend</th><th class="khong-sap">Budget</th><th class="khong-sap">TACoS</th><th class="khong-sap">Lãi/lỗ tạm tính</th><th class="khong-sap">Xu hướng</th><th class="trai khong-sap">Nguồn</th></tr></thead>';
    const tb = el('tbody');
    for (const x of xs) {
      const tr = el('tr'), p = cu.get(x.acc + '|' + x.asin);
      const ma = el('td', 'trai'); ma.append(x.ma || '—'); const s = el('small'); s.textContent = x.asin; ma.append(s);
      const tac = x.revenue > 0 ? (x.budget != null ? x.budget : x.ads != null ? x.ads : null) : null;
      const tacos = tac != null ? tac / x.revenue : null;
      const tdT = el('td', null, pct(tacos)); if (tacos != null) tdT.className = tacos < 0.2 ? 'ss-tot' : tacos <= 0.3 ? 'ss-vua' : 'ss-xau';
      if (x.budget != null) tdT.title = 'TACoS = budget đang set ÷ revenue (giả định tiêu hết budget)';
      const g = el('td', x.gross < 0 ? 'ss-xau' : '', usd2(x.gross));
      const xu = el('td'); xu.append(p ? mui(x.gross - p.gross, true, usd2) : '—');
      tr.append(ma, el('td', 'trai', x.acc), el('td', null, NB.fN(x.units) + (x.chua_gia ? ` (${x.chua_gia} chưa giá)` : '')), el('td', null, usd2(x.revenue)), el('td', null, x.ads == null ? '—' : usd2(x.ads)), el('td', null, x.budget == null ? '—' : usd2(x.budget)), tdT, g, xu, el('td', 'trai', x.nguon === 'gologin' ? 'GoLogin' : 'Postgres'));
      tb.append(tr);
    }
    t.append(tb);
    const w = el('div', 'nb-table-wrap'); w.append(t);
    box.replaceChildren(el('h2', null, `Từng mã · ${RT.nguoi} (${xs.length})`), xs.length ? w : el('p', 'nb-empty', chiLo ? 'Không có mã đang lỗ.' : 'Chưa có đơn.'));
  });
  document.getElementById('rt-lam-moi')?.addEventListener('click', () => napRt(true));
  document.getElementById('rt-chi-lo')?.addEventListener('change', () => dash.draw('rt-chi-tiet'));
  const theoDoiTab = () => { if (tabRt() && !document.hidden) { if (!RT.d || !RT.t) napRt(false); } else { clearTimeout(RT.t); RT.t = null; } };
  new MutationObserver(theoDoiTab).observe(document.getElementById('tab-realtime'), { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', theoDoiTab);
  theoDoiTab();
})();
