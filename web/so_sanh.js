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
      sel.replaceChildren(new Option('Tất cả dự án', ''), ...dash.dsDuAn.map((x) => new Option(x.nguoi ? `${x.ten} · ${x.nguoi}` : x.ten, x.slug)));
      sel.value = cur;
    };
    ve();
    sel.addEventListener('change', () => { location.href = '/' + sel.value + location.hash; });
    window.veChonDuAn = ve;
  })();

  /* ================= Dự án (tab Dữ liệu) ================= */
  dash.draw('du-an-ds', (box) => {
    const t = el('table', 'nb-table');
    t.innerHTML = '<thead><tr><th>Dự án</th><th>Người quản lý</th><th>Trang</th><th>Số mẫu</th><th></th></tr></thead>';
    const tb = el('tbody'), m = dash.data('mau_toan_bo').data || [];
    for (const x of dash.dsDuAn) {
      const tr = el('tr');
      const ng = [...new Set(m.filter((q) => q.du_an === x.ten).map((q) => q.nguoi))].sort();
      tr.append(el('td', null, x.ten), el('td', null, ng.join(', ') || x.nguoi || '—'));
      const a = el('a', null, '/' + x.slug); a.href = '/' + x.slug; const c = el('td'); c.append(a); tr.append(c);
      tr.append(el('td', null, NB.fN(m.filter((q) => q.du_an === x.ten).length)));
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

  /* ================= So sánh tổng quan (bố cục gói Profit Dashboard v4) ================= */
  /* Ngày đang xem = "hôm nay" (mặc định ngày mới nhất có số); "hôm qua" = khoảng liền trước, cùng số ngày.
     Gross = Lãi Sellerboard (đã trừ ads) — nên Gross và Lãi/lỗ là một số. Mã lãi = Gross ≥ 0.
     Cần bán (mùa) = Hàng ban đầu 100 + Đã đi thêm − Đã bán tới ngày đang xem. Plan units/ngày: trường plan_units (nạp từ file Kế hoạch). */
  const SS = { sap: { f: 'gross', chieu: -1 }, mo: null, bao: null, oBao: null, nhom: 'lai', an: new Set(), gon: false, chon: null };
  try { const l = JSON.parse(localStorage.getItem('sale-orn-ss') || '{}'); if (Array.isArray(l.an)) SS.an = new Set(l.an); SS.gon = !!l.gon; } catch {}
  const luuSS = () => { try { localStorage.setItem('sale-orn-ss', JSON.stringify({ an: [...SS.an], gon: SS.gon })); } catch {} };

  dash.calc('ss_ngay_cuoi', {
    title: 'Ngày mới nhất có số (tab So sánh)', inputs: ['asin_ngay', 'mau_quan_ly'],
    /* Ngày mới nhất có số ĐỦ: bỏ các ngày cuối mà units < 50% trung vị 7 ngày trước, hoặc sale/unit < 60% (đơn pending chưa có giá,
       hay Postgres chưa về số bán nhưng đã có ads) — lùi tối đa 5 ngày */
    fn: (an, mq) => {
      const ql = new Set(mq.map((m) => m.acc + '|' + m.asin)), T = {};
      for (const r of an) if (r.nam === '2026' && ql.has(r.acc + '|' + r.asin)) { const o = (T[r.ngay_khop] ??= { u: 0, s: 0 }); o.u += Number(r.units) || 0; o.s += Number(r.sales) || 0; }
      const ds = Object.keys(T).filter((d) => T[d].u > 0).sort();
      if (!ds.length) return null;
      const tv = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0; };
      let i = ds.length - 1;
      for (let lui = 0; lui < 5 && i >= 7; lui++) {
        const truoc = ds.slice(i - 7, i), mu = tv(truoc.map((d) => T[d].u)), mg = tv(truoc.filter((d) => T[d].u).map((d) => T[d].s / T[d].u));
        const o = T[ds[i]];
        if (o.u >= 0.5 * mu && (!mg || o.s / o.u >= 0.6 * mg)) break;
        i -= 1;
      }
      return ds[i];
    },
  });
  const khoang = () => {
    const c0 = dash.data('ss_ngay_cuoi').data, cuoi = typeof c0 === 'string' ? c0 : null;  /* lúc đang nạp data = [] */
    const p = dash.params();
    /* Giống tab Đánh giá: nút chọn nhanh (ss_nhanh = 1 / hq / 7 / 14 / mua) bám ngày mới nhất có số đủ, hq = đúng hôm qua giờ LA;
       chọn ngày tay (ss_tu / ss_den) thì giữ đúng ngày đó */
    let den, tu;
    if (p.ss_tu || p.ss_den) { den = p.ss_den || cuoi; tu = p.ss_tu || den; }
    else {
      const n = p.ss_nhanh || '1';
      den = n === 'hq' ? day(DG.homNayLA(), -1) : cuoi;
      tu = !den ? den : n === 'mua' ? '2026-11-01' : n === 'hq' ? den : day(den, -((Number(n) || 1) - 1));
    }
    if (tu && den && tu > den) [tu, den] = [den, tu];
    return { tu, den, cuoi };
  };

  dash.calc('ss_mau', {
    title: 'Từng mẫu (tab So sánh)', inputs: ['asin_ngay', 'mau_quan_ly', 'ngay_file_lai', 'ton_kho', 'danh_gia_tay', 'di_sl', 'ss_ngay_cuoi', 'cai_dat'],
    fn: (an, mq, nfl, ton, tay, disl) => {
      const { tu, den } = khoang();
      if (!tu || !den) return [];
      const N = soNgay(tu, den), qTu = day(tu, -N), qDen = day(tu, -1), t3 = day(tu, -3), b7 = day(den, -6);
      const file = new Set(nfl.map(([a, d]) => a + '|' + d));
      const rong = () => ({ units: 0, sales: 0, gross: 0, ads: 0, uoc: 0, yU: 0, yG: 0, yA: 0, yS: 0, n3: {}, uCuoi: 0, ban_mua: 0, ads_mua: 0, ngay: {} });
      const R = new Map(mq.map((m) => [m.acc + '|' + m.asin, { m, ...rong() }]));
      for (const r of an) {
        if (r.nam !== '2026' || r.ngay_khop > den) continue;
        const o = R.get(r.acc + '|' + r.asin); if (!o) continue;
        const d = r.ngay_khop, u = Number(r.units) || 0, a = Number(r.ads) || 0, s = Number(r.sales) || 0;
        const coFile = file.has(r.acc + '|' + d);
        const g = coFile ? Number(r.loi_nhuan) || 0 : Number(r.lai_uoc) || 0;
        o.ban_mua += u; o.ads_mua += a;
        if (d >= b7) { const x = (o.ngay[d] ??= { u: 0, g: 0, a: 0 }); x.u += u; x.g += g; x.a += a; }
        if (d >= tu) {
          o.units += u; o.sales += s; o.ads += a; o.gross += g;
          if (!coFile && u) o.uoc += 1;
          if (d === den) o.uCuoi += u;
        } else {
          if (d >= qTu && d <= qDen) { o.yU += u; o.yG += g; o.yA += a; o.yS += s; }
          if (d >= t3) o.n3[d] = (o.n3[d] || 0) + g;
        }
      }
      const ngT = {};
      for (const t of ton) if (!ngT[t.acc] || t.ngay > ngT[t.acc]) ngT[t.acc] = t.ngay;
      const T = new Map(ton.filter((t) => t.ngay === ngT[t.acc]).map((t) => [t.acc + '|' + t.asin, t]));
      const P = {};
      for (const x of tay) if (/^plan_/.test(x.truong)) (P[x.acc + '|' + x.asin] ??= {})[x.truong] = Number(x.gia_tri);
      const DI = {};
      for (const x of disl) DI[x.acc + '|' + x.asin] = (DI[x.acc + '|' + x.asin] || 0) + (Number(x.so_luong) || 0);
      const thr = nguongHang();
      const hang0 = (window.DG && DG.HANG_DAU) || 100;
      const HD = window.DG?.bangHangDau ? DG.bangHangDau(tay) : new Map();
      return [...R.entries()].map(([k, o]) => {
        const m = o.m, t = T.get(k), onHand = t ? (Number(t.av) || 0) + (Number(t.res) || 0) : null;
        const p = P[k] || {}, dat = (HD.get(k) ?? hang0) + (DI[k] || 0);
        const banOn = onHand ? o.uCuoi / onHand : null;
        const moi = !o.ads_mua;  /* Mã mới: chưa từng có spend tới ngày đang xem */
        const g = o.gross, yG = o.yG;
        /* Nhóm báo cáo so với hôm qua. Hôm qua không bán, không ads thì không coi là "đang lãi": lãi nay → lãi hơn, lỗ nay → lỗ hơn */
        const homQua = o.yU > 0 || o.yA > 0, coHd = homQua || o.units > 0 || o.ads > 0;
        const nhom = moi ? 'moi' : !coHd ? 'im' : g >= 0 ? (homQua && yG < 0 ? 'l2p' : g > yG || !homQua ? 'p_up' : 'p_down')
          : (homQua && yG >= 0 ? 'p2l' : g > yG ? 'l_less' : 'l_more');
        const planG = Number.isFinite(p.plan_gross) ? p.plan_gross * N : null;
        return {
          k, acc: m.acc, asin: m.asin, ma: m.ma || '', ten: m.ma || m.asin, nguoi: m.nguoi || 'Nguyễn Khánh', du_an: m.du_an || '', anh: m.anh, anh_v: m.anh_v,
          units: o.units, sales: o.sales, gross: g, ads: o.ads, gpi: o.units ? g / o.units : null, uoc: o.uoc,
          yU: o.yU, yG, yA: o.yA, n3: o.n3, ngay: o.ngay,
          lai: g >= 0, co_ban: o.units > 0 || o.ads > 0, moi, nhom,
          on_hand: onHand, inbound: t ? Number(t.inb) || 0 : null, u_cuoi: o.uCuoi, ban_on: banOn,
          canh_bao: (banOn != null && banOn * 100 > thr) || (onHand === 0 && o.units > 0), het_hang: onHand === 0 && o.units > 0,
          spu: o.units ? o.ads / o.units : null, tacos: o.sales ? o.ads / o.sales : null, bien_u: o.units ? (g + o.ads) / o.units : null,
          plan_g: planG, plan_s: Number.isFinite(p.plan_spend) ? p.plan_spend * N : null, plan_u: Number.isFinite(p.plan_units) ? p.plan_units * N : null,
          plan_ok: planG != null ? g >= planG : null, plan_pct: planG ? g / planG : null,
          dat, ban_truoc: o.ban_mua - o.units, can_ban: Math.max(0, dat - o.ban_mua),
        };
      });
    },
  });

  function gop(rows, N) {
    const t = { so: 0, moi: 0, units: 0, sales: 0, gross: 0, ads: 0, yU: 0, yG: 0, pc: 0, ps: 0, lc: 0, ls: 0, canh: 0, pg: 0, pgG: 0, psp: 0, psA: 0, pu: 0, puU: 0, can: 0, xau: 0, tot: 0, a3: { pc: 0, ps: 0, lc: 0, ls: 0 } };
    for (const r of rows) {
      t.so += 1; if (r.moi) t.moi += 1;
      t.units += r.units; t.sales += r.sales; t.gross += r.gross; t.ads += r.ads; t.yU += r.yU; t.yG += r.yG; t.can += r.can_ban;
      if (r.co_ban) { if (r.lai) { t.pc += 1; t.ps += r.gross; } else { t.lc += 1; t.ls += -r.gross; } }
      if (r.canh_bao) t.canh += 1;
      if (r.plan_g != null) { t.pg += r.plan_g; t.pgG += r.gross; }
      if (r.plan_s != null) { t.psp += r.plan_s; t.psA += r.ads; }
      if (r.plan_u != null) { t.pu += r.plan_u; t.puU += r.units; }
      if (r.co_ban && ['p_down', 'l_more', 'p2l'].includes(r.nhom)) t.xau += 1;
      if (r.co_ban && ['p_up', 'l_less', 'l2p'].includes(r.nhom)) t.tot += 1;
      for (const g of Object.values(r.n3 || {})) { if (g >= 0) { t.a3.pc += 1; t.a3.ps += g; } else { t.a3.lc += 1; t.a3.ls += -g; } }
    }
    for (const k of Object.keys(t.a3)) t.a3[k] /= 3;
    Object.assign(t, { N, gpi: t.units ? t.gross / t.units : null, yGpi: t.yU ? t.yG / t.yU : null,
      plan_g_pct: t.pg ? t.pgG / t.pg : null, plan_s_pct: t.psp ? t.psA / t.psp : null, plan_u_pct: t.pu ? t.puU / t.pu : null });
    return t;
  }

  dash.calc('ss_nguoi', {
    title: 'Từng người (tab So sánh)', inputs: ['ss_mau'],
    fn: (rows) => {
      const { tu, den } = khoang(); if (!tu) return [];
      const N = soNgay(tu, den), by = {};
      for (const r of rows) (by[r.nguoi] ??= []).push(r);
      return Object.entries(by).map(([nguoi, rs]) => ({ nguoi, du_an: [...new Set(rs.map((r) => r.du_an).filter(Boolean))].sort().join(', '), ...gop(rs, N), rows: rs }));
    },
  });

  const chu = (lop, txt) => el('span', lop, txt);
  const doi = (d, tangTot, fmt, sau = ' vs hôm qua') => {
    if (d == null || !Number.isFinite(d)) return chu('', '—');
    if (Math.abs(d) < 0.005) return chu('ss-mo', '▬ không đổi');
    const tot = tangTot ? d > 0 : d < 0;
    return chu(tot ? 'ss-tot' : 'ss-xau', (d > 0 ? '▲ +' : '▼ −') + fmt(Math.abs(d)) + sau);
  };
  const tenKy = () => { const { tu, den } = khoang(); return tu === den ? 'hôm qua' : 'kỳ trước'; };

  dash.draw('ss-the', (box) => {
    const ds = dash.data('ss_nguoi');
    if (ds.status !== 'ok') { box.textContent = ds.status === 'error' ? 'Lỗi tính số.' : 'Đang tải…'; return; }
    const { tu, den } = khoang();
    const all = gop(dash.data('ss_mau').data, tu ? soNgay(tu, den) : 1);
    const mt = DG.mucTieu(dash.data('cai_dat').data || {}, dash.params().nguoi || 'Tất cả');
    const nay = DG.homNayLA(), con = Math.max(0, soNgay(nay, mt.den) - 1);
    const the = (nhan, lon, ghi, lop) => { const c = el('div', 'nb-card'); c.append(el('span', 'nb-card-label', nhan)); const b = el('span', 'nb-big' + (lop ? ' ' + lop : '')); if (lon instanceof Node) b.append(lon); else b.textContent = lon; c.append(b); for (const g of [].concat(ghi)) if (g != null) { const n = el('span', 'nb-card-note'); if (g instanceof Node) n.append(g); else n.textContent = g; c.append(n); } return c; };
    const kh = tu === den ? dmy(den) : `${dmy(tu)} → ${dmy(den)}`;
    const lo = el('span'); lo.append(chu('ss-tot', NB.fN(all.pc)), ' / ', chu('ss-xau', NB.fN(all.lc)));
    box.replaceChildren(
      the(`Mục tiêu đến ${dmy(mt.den)}`, `Còn ${con} ngày`, ['Mã lãi → lãi hơn · mã lỗ → lãi lại / hoà vốn']),
      the('Gross · ' + kh, usd(all.gross), [`${usd2(all.gpi)} / item · ${NB.fN(all.units)} unit`], all.gross < 0 ? 'ss-xau' : ''),
      the('ASIN lãi / lỗ', lo, [`Lãi ${usd(all.ps)} · Lỗ ${usd(all.ls)}`]),
      the('Bán / plan', all.pu ? `${NB.fN(all.puU)} / ${NB.fN(all.pu)}` : `${NB.fN(all.units)} / —`, [`Cần bán đến cuối mùa: ${NB.fN(all.can)} unit`, all.pu ? null : 'Chưa có plan units — nạp file Kế hoạch']),
      the('ASIN dự báo hết', NB.fN(all.canh), [`Bán ${dmy(den)} > ${nguongHang()}% on-hand`], all.canh ? 'ss-xau' : 'ss-tot'),
    );
  });

  const COT_NG = [
    ['nguoi', 'Người'], ['gross', 'Gross'], ['gpi', 'Gross / item'], ['ps', 'ASIN lãi · tổng'], ['ls', 'ASIN lỗ · tổng'],
    ['plan_u_pct', 'Hàng & plan'], ['plan_g_pct', 'Đạt plan ngày'], ['canh', 'Dự báo hết'], ['bao', 'Báo cáo'],
  ];
  function oNguoi(r, tong) {
    const o = (chinh, phu) => { const c = el('td'); const v = el('div', 'ss-v'); if (chinh instanceof Node) v.append(chinh); else v.textContent = chinh; c.append(v); if (phu != null) { const s = el('small'); s.append(phu); c.append(s); } return c; };
    const ky = tenKy(), out = [];
    const ten = el('td', 'trai');
    if (tong) ten.append(el('b', null, 'TỔNG'));
    else {
      const b = el('button', 'ss-link', r.nguoi + (SS.mo === r.nguoi ? ' ▾' : ' ▸')); b.type = 'button'; b.title = 'Xem danh sách mã';
      b.addEventListener('click', (e) => { e.stopPropagation(); SS.mo = SS.mo === r.nguoi ? null : r.nguoi; SS.chon = null; dash.draw('ss-nguoi'); dash.draw('ss-ma'); if (SS.mo) setTimeout(() => document.getElementById('ss-ma-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); });
      ten.append(b, el('small', null, `${r.so} ASIN${r.moi ? ` · ${r.moi} mới` : ''}${r.du_an ? ' · ' + r.du_an : ''}`));
    }
    out.push(ten);
    out.push(o(usd(r.gross), tong ? null : doi(r.gross - r.yG, true, usd, ' vs ' + ky)));
    out.push(o(usd2(r.gpi), tong ? null : doi(r.gpi != null && r.yGpi != null ? r.gpi - r.yGpi : null, true, usd2, ' vs ' + ky)));
    out.push(o(chu('ss-tot', `${r.pc} mã · ${usd(r.ps)}`), tong ? null : doi(r.ps / r.N - r.a3.ps, true, usd, ' vs TB 3 ngày')));
    out.push(o(chu('ss-xau', `${r.lc} mã · ${usd(r.ls)}`), tong ? null : doi(r.ls / r.N - r.a3.ls, false, usd, ' vs TB 3 ngày')));
    {
      const p = r.plan_u_pct, mau = p == null ? '' : p >= 1 ? 'ss-tot' : p >= 0.8 ? 'ss-vua' : 'ss-xau';
      /* Có plan: so units của các mã có plan với tổng plan; tổng units mọi mã ghi ở dòng phụ */
      const c = el('td'); c.append(el('div', 'ss-v ' + mau, r.pu ? `Bán ${NB.fN(r.puU)} / Plan ${NB.fN(r.pu)} (${pct(p)})` : `Bán ${NB.fN(r.units)} / Plan —`));
      c.append(el('small', null, `${r.pu ? `Tổng bán ${NB.fN(r.units)} · ` : ''}Cần bán ${NB.fN(r.can)} (đến cuối mùa)`));
      const bar = el('div', 'ss-bar'), fill = el('div', 'ss-bar-in ' + mau); fill.style.width = Math.min(100, Math.round((p || 0) * 100)) + '%'; bar.append(fill); c.append(bar);
      out.push(c);
    }
    {
      const c = el('td'); c.append(el('div', 'ss-v ' + mauPlan(r.plan_g_pct), 'Gross ' + pct(r.plan_g_pct)));
      c.append(el('small', r.plan_s_pct == null ? '' : r.plan_s_pct <= 1.1 ? 'ss-tot' : 'ss-xau', 'Spend ' + pct(r.plan_s_pct))); out.push(c);
    }
    { const c = el('td'); c.append(el('span', 'ss-chip ' + (r.canh ? 'xau' : 'tot'), `${r.canh} mã`)); out.push(c); }
    {
      const c = el('td');
      if (!tong) {
        const b = el('button', 'nb-btn-sm ss-bao' + (SS.bao === r.nguoi ? ' bat' : '')); b.type = 'button'; b.title = `Báo cáo so với ${ky}`;
        b.append((SS.bao === r.nguoi ? '▾ ' : '▸ '), chu('ss-xau', '●' + r.xau), ' ', chu('ss-tot', '●' + r.tot));
        b.addEventListener('click', (e) => { e.stopPropagation(); SS.bao = SS.bao === r.nguoi ? null : r.nguoi; SS.oBao = null; dash.draw('ss-nguoi'); dash.draw('ss-bao'); if (SS.bao) setTimeout(() => document.getElementById('ss-bao-sec')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); });
        c.append(b);
      }
      out.push(c);
    }
    return out;
  }
  dash.draw('ss-nguoi', (box) => {
    const ds = dash.data('ss_nguoi');
    if (ds.status !== 'ok') { box.textContent = 'Đang tải…'; return; }
    const R = [...ds.data].sort((a, b) => { const f = SS.sap.f; const x = a[f], y = b[f]; return (typeof x === 'string' ? String(x).localeCompare(y) : (x ?? -Infinity) - (y ?? -Infinity)) * SS.sap.chieu; });
    if (!R.length) { box.replaceChildren(el('p', 'nb-empty', 'Chưa có số trong khoảng này.')); return; }
    const t = el('table', 'nb-table ss-bang ss-nguoi' + (SS.gon ? ' gon' : '')), hr = el('tr');
    for (const [f, ten] of COT_NG) {
      const sapDuoc = f !== 'bao';
      const th = el('th', (f === 'nguoi' ? 'trai' : '') + (sapDuoc ? '' : ' khong-sap'), ten + (SS.sap.f === f ? (SS.sap.chieu < 0 ? ' ▼' : ' ▲') : ''));
      if (sapDuoc) {
        th.tabIndex = 0; th.setAttribute('aria-sort', SS.sap.f === f ? (SS.sap.chieu < 0 ? 'descending' : 'ascending') : 'none');
        const sap = () => { SS.sap = { f, chieu: SS.sap.f === f ? -SS.sap.chieu : -1 }; dash.draw('ss-nguoi'); };
        th.addEventListener('click', sap); th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sap(); } });
      }
      hr.append(th);
    }
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    for (const r of R) { const tr = el('tr'); if (SS.mo === r.nguoi || SS.bao === r.nguoi) tr.className = 'on'; tr.append(...oNguoi(r)); tb.append(tr); }
    const { tu, den } = khoang();
    const tong = gop(R.flatMap((r) => r.rows), soNgay(tu, den));
    const tf = el('tr', 'ss-tong'); tf.append(...oNguoi(tong, true)); tb.append(tf);
    t.append(tb); box.replaceChildren(t);
  });

  /* ---------- Khối Báo cáo của 1 người: so với hôm qua (khoảng liền trước) ---------- */
  const KHOI_BAO = [
    ['MÃ ĐANG LÃI', [['p_up', 'Lãi nhiều hơn hôm qua', 'tot'], ['p_down', 'Lãi ít hơn hôm qua', 'xau'], ['l2p', 'Mới từ lỗ sang lãi', 'tot']]],
    ['MÃ ĐANG LỖ', [['l_less', 'Lỗ ít hơn hôm qua', 'tot'], ['l_more', 'Lỗ nhiều hơn hôm qua', 'xau'], ['p2l', 'Mới từ lãi sang lỗ', 'xau']]],
    ['PLAN GROSS NGÀY', [['plan_ok', 'Đạt', 'tot'], ['plan_no', 'Chưa đạt', 'xau'], ['plan_chua', 'Chưa nhập plan', 'mo']]],
  ];
  const trongO = (r, o) => (o === 'plan_ok' ? r.plan_ok === true : o === 'plan_no' ? r.plan_ok === false : o === 'plan_chua' ? r.plan_ok == null : r.nhom === o);
  dash.draw('ss-bao', (box) => {
    const ds = dash.data('ss_nguoi');
    const ng = ds.status === 'ok' && SS.bao ? ds.data.find((x) => x.nguoi === SS.bao) : null;
    if (!ng) { box.replaceChildren(); return; }
    const ky = tenKy(), so = ng.rows.filter((r) => !r.moi && r.co_ban);
    const dau = el('div', 'ss-dau');
    dau.append(el('h2', null, `Báo cáo của ${ng.nguoi} · so với ${ky === 'hôm qua' ? 'cả ngày hôm qua' : 'kỳ trước (cùng số ngày)'}`),
      el('span', 'nb-sub', `Mỗi mã chỉ nằm đúng một ô trong mỗi khối · ${so.length} mã có bán hoặc chạy ads · Mã mới (chưa chạy ads): ${ng.moi}, không tính vào so sánh`));
    const luoi = el('div', 'ss-khoi-luoi');
    for (const [tieu, os] of KHOI_BAO) {
      const k = el('div', 'nb-card ss-khoi'), n = so.filter((r) => os.some(([o]) => trongO(r, o))).length;
      const h = el('div', 'ss-khoi-dau'); h.append(el('span', 'ss-khoi-ten', tieu), el('b', null, `${n} mã`)); k.append(h);
      for (const [o, ten, lop] of os) {
        const b = el('button', 'ss-o ' + lop + (SS.oBao === o ? ' bat' : '')); b.type = 'button';
        b.append(el('span', null, ten), el('b', null, String(so.filter((r) => trongO(r, o)).length)));
        b.addEventListener('click', () => { SS.oBao = SS.oBao === o ? null : o; dash.draw('ss-bao'); });
        k.append(b);
      }
      luoi.append(k);
    }
    const out = [dau, luoi];
    if (SS.oBao) {
      const ten = KHOI_BAO.flatMap(([, os]) => os).find(([o]) => o === SS.oBao)?.[1] || '';
      const ds2 = so.filter((r) => trongO(r, SS.oBao)).sort((a, b) => a.gross - b.gross);
      const t = el('table', 'nb-table ss-bang' + (SS.gon ? ' gon' : ''));
      t.innerHTML = `<thead><tr><th class="trai khong-sap">Mã</th><th class="khong-sap">Lãi/lỗ ${ky} → nay</th><th class="khong-sap">Spend ${ky} → nay</th><th class="khong-sap">Gross nay</th></tr></thead>`;
      const tb = el('tbody');
      for (const r of ds2) {
        const tr = el('tr');
        const c0 = el('td', 'trai'); c0.append(...nutMa(r)); tr.append(c0);
        tr.append(el('td', r.gross >= 0 ? 'ss-tot' : 'ss-xau', `${usd2(r.yG)} → ${usd2(r.gross)}`), el('td', null, `${usd2(r.yA)} → ${usd2(r.ads)}`), el('td', null, usd2(r.gross)));
        tb.append(tr);
      }
      t.append(tb);
      const w = el('div', 'nb-table-wrap'); w.append(t);
      out.push(el('h3', 'nb-h3', `${ten} · ${ds2.length} mã`), ds2.length ? w : el('p', 'nb-empty', 'Không có mã nào.'));
    }
    box.replaceChildren(...out);
  });

  /* ASIN (bấm = copy) + nút Detail + nhãn MỚI + tên */
  function nutMa(r) {
    const cp = el('button', 'ss-cp', r.asin); cp.type = 'button'; cp.title = 'Bấm để copy ASIN';
    cp.addEventListener('click', async (e) => { e.stopPropagation(); try { await navigator.clipboard.writeText(r.asin); thongBao('Đã copy ' + r.asin); } catch { thongBao('Không copy được', true); } });
    const dt = el('button', 'ss-dt', 'Detail'); dt.type = 'button';
    dt.addEventListener('click', (e) => { e.stopPropagation(); SS.chon = r.k; veDetail(); });
    const out = [cp, ' ', dt];
    if (r.moi) out.push(' ', el('span', 'ss-chip moi', 'MỚI'));
    out.push(el('small', null, `${r.ma || '—'} · ${r.acc}`));
    return out;
  }

  /* ---------- Khối Mã của 1 người ---------- */
  const COT_MA = [
    ['on_hand', 'On-hand'], ['inbound', 'Inbound'], ['ban_on', 'Bán / on-hand'], ['gross', 'Gross (lãi/lỗ)'], ['ads', 'Spend tổng'],
    ['spu', 'Spend / unit'], ['plan', 'Gross / plan'], ['tacos', 'TACoS'], ['can', 'Cần bán (mùa)'],
  ];
  function oMa(f, r) {
    const ky = tenKy(), c = el('td');
    const v = (t, lop) => c.append(el('div', 'ss-v' + (lop ? ' ' + lop : ''), t));
    const s = (x, lop) => { const n = el('small', lop || ''); n.append(x); c.append(n); };
    if (f === 'on_hand') v(r.on_hand == null ? '—' : NB.fN(r.on_hand));
    else if (f === 'inbound') v(r.inbound ? NB.fN(r.inbound) : '–');
    else if (f === 'ban_on') { v(r.ban_on == null ? (r.het_hang ? 'hết' : '—') : pct(r.ban_on, '.1%'), r.canh_bao ? 'ss-xau' : r.ban_on != null ? 'ss-tot' : ''); if (r.canh_bao) s(`vượt ${nguongHang()}%`, 'ss-xau'); }
    else if (f === 'gross') {
      v(usd2(r.gross), r.gross >= 0 ? 'ss-tot' : 'ss-xau');
      const d = r.gross - r.yG, a = usd2(Math.abs(d));
      if (r.moi) s('mã mới', 'ss-mo');
      else if (r.gross >= 0) s(r.yG < 0 ? `✓ ${ky} đang lỗ ${usd2(-r.yG)}` : d >= 0 ? `▲ lãi hơn ${ky} ${a}` : `▼ lãi ít hơn ${ky} ${a}`, r.yG < 0 || d >= 0 ? 'ss-tot' : 'ss-xau');
      else s(r.yG >= 0 ? `✕ ${ky} đang lãi ${usd2(r.yG)}` : d >= 0 ? `▲ lỗ ít hơn ${ky} ${a}` : `▼ lỗ nhiều hơn ${ky} ${a}`, r.yG >= 0 || d < 0 ? 'ss-xau' : 'ss-tot');
      if (r.uoc) c.title = `${r.uoc} ngày chưa có file Sellerboard — dùng Lãi ước tính`;
    } else if (f === 'ads') { v(usd2(r.ads)); const d = r.ads - r.yA; s(`${d >= 0 ? '▲ +' : '▼ −'}${usd2(Math.abs(d))} vs ${ky}`, 'ss-mo'); }
    else if (f === 'spu') v(usd2(r.spu));
    else if (f === 'plan') { v(pct(r.plan_pct), mauPlan(r.plan_pct)); s(r.plan_g != null ? 'plan ' + usd(r.plan_g) : 'chưa có plan', 'ss-mo'); }
    else if (f === 'tacos') v(pct(r.tacos), r.tacos == null ? '' : r.tacos < 0.2 ? 'ss-tot' : r.tacos <= 0.3 ? 'ss-vua' : 'ss-xau');
    else if (f === 'can') { v(NB.fN(r.can_ban)); s(`đặt ${NB.fN(r.dat)} − bán ${NB.fN(r.ban_truoc + r.units)}`, 'ss-mo'); }
    return c;
  }
  dash.draw('ss-ma', (box) => {
    const ds = dash.data('ss_nguoi');
    const ng = ds.status === 'ok' && SS.mo ? ds.data.find((x) => x.nguoi === SS.mo) : null;
    if (!ng) { box.replaceChildren(); return; }
    const nhom = { lai: ng.rows.filter((r) => r.co_ban && r.lai).sort((a, b) => b.gross - a.gross), lo: ng.rows.filter((r) => r.co_ban && !r.lai).sort((a, b) => a.gross - b.gross), hang: ng.rows.filter((r) => r.canh_bao).sort((a, b) => (b.ban_on ?? 9) - (a.ban_on ?? 9)) };
    const dau = el('div', 'ss-dau ss-dau-hang');
    dau.append(el('h2', null, `Mã của ${ng.nguoi}`));
    for (const [k, ten] of [['lai', 'Đang lãi'], ['lo', 'Đang lỗ'], ['hang', 'Cảnh báo hàng']]) {
      const b = el('button', 'ss-pill' + (SS.nhom === k ? ' bat' : ''), `${ten} · ${nhom[k].length}`); b.type = 'button'; b.setAttribute('aria-pressed', String(SS.nhom === k));
      b.addEventListener('click', () => { SS.nhom = k; dash.draw('ss-ma'); }); dau.append(b);
    }
    dau.append(el('span', 'ss-gian'));
    const nutCot = el('button', 'nb-btn-sm', 'Cột hiển thị ▾'); nutCot.type = 'button';
    const nutGon = el('button', 'nb-btn-sm', 'Mật độ: ' + (SS.gon ? 'Gọn' : 'Thường')); nutGon.type = 'button';
    nutGon.addEventListener('click', () => { SS.gon = !SS.gon; luuSS(); dash.draw('ss-ma'); dash.draw('ss-nguoi'); dash.draw('ss-bao'); });
    dau.append(nutCot, nutGon);
    const chon = el('div', 'ss-cot-chon'); chon.hidden = !SS.moCot;
    chon.append(el('span', 'nb-sub', 'Chọn cột:'));
    for (const [f, ten] of COT_MA) {
      const b = el('button', 'ss-pill' + (SS.an.has(f) ? '' : ' bat'), ten); b.type = 'button'; b.setAttribute('aria-pressed', String(!SS.an.has(f)));
      b.addEventListener('click', () => { if (SS.an.has(f)) SS.an.delete(f); else SS.an.add(f); luuSS(); dash.draw('ss-ma'); }); chon.append(b);
    }
    nutCot.addEventListener('click', () => { SS.moCot = !SS.moCot; dash.draw('ss-ma'); });
    const cot = COT_MA.filter(([f]) => !SS.an.has(f)), rs = nhom[SS.nhom] || [];
    const t = el('table', 'nb-table ss-bang' + (SS.gon ? ' gon' : '')), hr = el('tr');
    hr.append(el('th', 'trai khong-sap', 'Mã'), ...cot.map(([, ten]) => el('th', 'khong-sap', ten)));
    const th = el('thead'); th.append(hr); t.append(th);
    const tb = el('tbody');
    for (const r of rs) { const tr = el('tr'); if (SS.chon === r.k) tr.className = 'on'; const c0 = el('td', 'trai'); c0.append(...nutMa(r)); tr.append(c0, ...cot.map(([f]) => oMa(f, r))); tb.append(tr); }
    t.append(tb);
    const w = el('div', 'nb-table-wrap'); w.append(t);
    box.replaceChildren(dau, chon, rs.length ? w : el('p', 'nb-empty', 'Không có mã nào trong nhóm này.'));
  });

  /* ---------- Ngăn Detail bên phải ---------- */
  function veDetail() {
    document.getElementById('ss-detail')?.remove();
    const r = (dash.data('ss_mau').data || []).find((x) => x.k === SS.chon);
    if (!r) return;
    const { den } = khoang();
    const nen = el('div', 'ss-nen'); nen.id = 'ss-detail';
    const ke = el('aside', 'ss-ke'); ke.setAttribute('role', 'dialog'); ke.setAttribute('aria-modal', 'true'); ke.setAttribute('aria-label', 'Chi tiết ' + r.asin);
    const dong = () => { nen.remove(); SS.chon = null; document.removeEventListener('keydown', esc); dash.draw('ss-ma'); };
    const esc = (e) => { if (e.key === 'Escape') dong(); };
    document.addEventListener('keydown', esc);
    nen.addEventListener('mousedown', (e) => { if (e.target === nen) dong(); });
    const dau = el('div', 'ss-ke-dau');
    const ten = el('div'); ten.append(el('div', 'ss-ke-ten', r.ma || r.asin));
    const sub = el('div', 'nb-sub'); const cp = el('button', 'ss-cp', r.asin); cp.type = 'button'; cp.addEventListener('click', () => navigator.clipboard?.writeText(r.asin).then(() => thongBao('Đã copy ' + r.asin)));
    sub.append(cp, ` · ${r.acc} · ${r.nguoi}`); ten.append(sub);
    const x = el('button', 'nb-btn-sm', 'Đóng'); x.type = 'button'; x.addEventListener('click', dong);
    dau.append(ten, x); ke.append(dau);
    const chips = el('div', 'ss-chips');
    chips.append(el('span', 'ss-chip ' + (r.moi ? 'moi' : r.lai ? 'tot' : 'xau'), r.moi ? 'Mã mới' : r.lai ? 'Đang lãi' : 'Đang lỗ'),
      el('span', 'ss-chip', `On-hand ${r.on_hand ?? '—'} · Inbound ${r.inbound ?? '—'}`), el('span', 'ss-chip', `Cần bán đến cuối mùa ${NB.fN(r.can_ban)}`));
    ke.append(chips);
    const so = el('div', 'ss-ke-so');
    for (const [nhan, gt, lop] of [['Sale', usd2(r.sales)], ['Ads spend', usd2(r.ads)], ['Gross (lãi/lỗ)', usd2(r.gross), r.gross >= 0 ? 'ss-tot' : 'ss-xau']]) {
      const c = el('div', 'nb-card'); c.append(el('span', 'nb-card-label', nhan), el('b', lop || '', gt)); so.append(c);
    }
    ke.append(so);
    const ly = [];
    if (!r.lai && r.spu != null && r.bien_u != null && r.spu > r.bien_u) ly.push(['xau', `Ads/unit (${usd2(r.spu)}) cao hơn lãi trước ads/unit (${usd2(r.bien_u)})`]);
    if (r.plan_pct != null && r.plan_pct < 0.8) ly.push(['vua', `Gross dưới plan (${pct(r.plan_pct)})`]);
    if (r.tacos != null && r.tacos > 0.3) ly.push(['xau', 'TACoS > 30%']);
    if (r.canh_bao) ly.push(['xau', r.het_hang ? 'Hết on-hand' : `Bán ${pct(r.ban_on, '.1%')} on-hand/ngày`]);
    if (r.moi) ly.push(['moi', 'Mã mới: chưa chạy ads, chưa có lịch sử']);
    if (!ly.length) ly.push(['tot', 'Không có điểm bất thường']);
    ke.append(el('h3', 'nb-h3', 'Lý do / điểm cần chú ý'));
    const lyb = el('div', 'ss-chips'); for (const [l, t] of ly) lyb.append(el('span', 'ss-chip ' + l, t)); ke.append(lyb);
    ke.append(el('p', 'nb-sub', r.lai ? 'Đang lãi: giữ nhịp, canh tồn kho.' : 'Đang lỗ: giảm spend về hoà vốn hoặc tối ưu ads để lãi lại.'));
    const ds7 = Array.from({ length: 7 }, (_, i) => day(den, i - 6));
    const cot = (tieu, f, laiLo) => {
      ke.append(el('h3', 'nb-h3', tieu));
      const vals = ds7.map((d) => r.ngay[d]?.[f] ?? 0), mx = Math.max(1e-9, ...vals.map(Math.abs));
      const w = el('div', 'ss-cot7');
      ds7.forEach((d, i) => {
        const v = vals[i], o = el('div', 'ss-cot7-o'), b = el('div', 'ss-cot7-b ' + (laiLo ? (v >= 0 ? 'tot' : 'xau') : 'u'));
        b.style.height = Math.max(3, Math.round(Math.abs(v) / mx * (laiLo ? 70 : 56))) + 'px'; b.title = `${dmy(d)}: ${laiLo ? usd2(v) : NB.fN(v)}`;
        o.append(b, el('span', 'nb-sub', i === 6 ? 'Nay' : i === 5 ? 'H.qua' : dmy(d))); w.append(o);
      });
      ke.append(w);
    };
    cot('Gross (lãi/lỗ) 7 ngày', 'g', true);
    cot('Unit bán 7 ngày', 'u', false);
    const bd = el('button', 'nb-btn-sm', 'Mở biểu đồ đầy đủ'); bd.type = 'button';
    bd.addEventListener('click', () => { const d = (dash.data('dg_bang').data || []).find((x) => x.acc === r.acc && x.asin === r.asin); if (d) { dong(); CT.mo(d); } else thongBao('Mẫu này chưa có trong bảng Đánh giá.', true); });
    ke.append(bd);
    nen.append(ke); document.body.append(nen); x.focus();
  }

  /* Điều khiển khoảng ngày + ngưỡng */
  const iTu = document.getElementById('ss-tu'), iDen = document.getElementById('ss-den'), iNg = document.getElementById('ss-nguong');
  const nutSS = document.querySelectorAll('[data-ss-nhanh]');
  dash.onData(() => {
    const { tu, den } = khoang(), p = dash.params(), mx = DG.homNayLA();
    if (iTu && document.activeElement !== iTu) { iTu.value = tu || ''; iTu.max = mx; }
    if (iDen && document.activeElement !== iDen) { iDen.value = den || ''; iDen.max = mx; }
    const dang = p.ss_tu || p.ss_den ? '' : (p.ss_nhanh || '1');
    for (const b of nutSS) { const on = b.dataset.ssNhanh === dang; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    if (iNg && document.activeElement !== iNg) iNg.value = nguongHang();
  });
  iTu?.addEventListener('change', () => dash.setParams({ ss_tu: iTu.value || '', ss_den: iDen.value || '' }));
  iDen?.addEventListener('change', () => dash.setParams({ ss_tu: iTu.value || '', ss_den: iDen.value || '' }));
  for (const b of nutSS) b.addEventListener('click', () => dash.setParams({ ss_nhanh: b.dataset.ssNhanh, ss_tu: '', ss_den: '' }));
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
  const trongPhamVi = (x) => { const n = dash.params().nguoi || 'Tất cả'; return (!dash.duAn || x.du_an === dash.duAn.ten) && (n === 'Tất cả' || x.nguoi === n); };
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
