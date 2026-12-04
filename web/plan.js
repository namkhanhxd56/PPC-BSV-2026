/* Tab "Plan & thực tế": kế hoạch bán theo ngày × ASIN (tab Tracking Kế hoạch bán theo ngày của sheet) so với số thật của tool.
   - Nguồn plan_ngay: /api/plan-ngay (chỉ tải khi mở tab; trang dự án chỉ lấy mẫu của dự án).
   - Thực tế: asin_ngay 2026 (sales, units, ads); lợi nhuận = Lãi Sellerboard ngày có file, còn lại Lãi ước tính (giống tab So sánh).
   - "Ngày mới nhất có số đủ" dùng chung calc ss_ngay_cuoi của tab So sánh; ngày sau đó là số tạm. */
(() => {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const anhUrl = (r, w) => (r.anh_v ? `/anh/${encodeURIComponent(r.acc)}/${r.asin}?v=${r.anh_v}` : r.anh ? (/^https?:/.test(r.anh) ? r.anh : `https://lh3.googleusercontent.com/d/${r.anh}=w${w}`) : '');
  const dm = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
  const chia = (a, b) => (b ? a / b : null);
  const CS = { U: ['Units', NB.fN], S: ['Doanh thu', NB.fUSD], L: ['Lợi nhuận', NB.fUSD], A: ['Ads', NB.fUSD] };
  const PL = { sx: null };

  /* ---------- nạp plan khi mở tab ---------- */
  let dangNap = false, daNap = false;
  async function napPlan() {
    if (dangNap) return;
    dangNap = true;
    try {
      const q = dash.duAn ? '?du_an=' + encodeURIComponent(dash.duAn.ten) : '';
      const r = await fetch('/api/plan-ngay' + q); const d = await r.json();
      if (!r.ok) throw new Error(d.loi || r.status);
      const C = d.cot;
      dash.setSources({ plan_ngay: d.rows.map((x) => Object.fromEntries(C.map((c, i) => [c, x[i]]))), plan_nap: d.nap || null });
      daNap = true;
    } catch (e) { dash.setSources({ plan_ngay: [], plan_nap: { loi: e.message } }); }
    dangNap = false;
  }
  const tab = document.getElementById('tab-plan');
  const theoDoi = () => { if (tab && !tab.hidden && !daNap) napPlan(); };
  if (tab) new MutationObserver(theoDoi).observe(tab, { attributes: true, attributeFilter: ['hidden'] });
  theoDoi();

  /* ---------- tính ---------- */
  dash.calc('pl_so', {
    title: 'Plan & thực tế theo ngày × ASIN',
    inputs: ['plan_ngay', 'asin_ngay', 'mau_quan_ly', 'ngay_file_lai', 'ss_ngay_cuoi'],
    fn: (plan, an, mq, nfl, cuoi) => {
      const p = dash.params(), nguoi = p.nguoi || 'Tất cả', acc = p.pl_acc || 'Tất cả';
      const M = new Map(mq.filter((m) => (nguoi === 'Tất cả' || (m.nguoi || 'Nguyễn Khánh') === nguoi) && (acc === 'Tất cả' || m.acc === acc)).map((m) => [m.acc + '|' + m.asin, m]));
      const ngay = [...new Set(plan.map((r) => r.ngay))].sort();
      if (!ngay.length) return null;
      const d0 = ngay[0], d1 = ngay.at(-1);
      const file = new Set(nfl.map(([a, d]) => a + '|' + d));
      const ma = new Map();
      const lay = (k, m) => { let o = ma.get(k); if (!o) ma.set(k, (o = { m, ngay: {} })); return o; };
      const o0 = () => ({ pU: 0, pS: 0, pA: 0, pL: 0, tU: 0, tS: 0, tA: 0, tL: 0 });
      for (const r of plan) {
        const k = r.acc + '|' + r.asin, m = M.get(k); if (!m) continue;
        const x = (lay(k, m).ngay[r.ngay] ??= o0());
        x.pU += +r.units || 0; x.pS += +r.doanh_thu || 0; x.pA += +r.ads || 0; x.pL += +r.loi_nhuan || 0;
      }
      for (const r of an) {
        if (r.nam !== '2026' || r.ngay_khop < d0 || r.ngay_khop > d1) continue;
        const k = r.acc + '|' + r.asin, m = M.get(k); if (!m) continue;
        const x = (lay(k, m).ngay[r.ngay_khop] ??= o0());
        x.tU += +r.units || 0; x.tS += +r.sales || 0; x.tA += +r.ads || 0;
        x.tL += file.has(r.acc + '|' + r.ngay_khop) ? (+r.loi_nhuan || 0) : (+r.lai_uoc || 0);
      }
      return { ngay, d0, d1, cuoi: cuoi && cuoi >= d0 ? (cuoi > d1 ? d1 : cuoi) : null, homNay: DG.homNayLA(), ma: [...ma.values()] };
    },
  });
  const khoang = (S) => {
    const p = dash.params(), n = p.pl_nhanh || 'ca', cuoi = S.cuoi || S.d0;
    let tu, den;
    if (p.pl_tu || p.pl_den) { tu = p.pl_tu || S.d0; den = p.pl_den || S.d1; }
    else if (n === 'ca') { tu = S.d0; den = S.d1; }
    else if (n === 'luy-ke') { tu = S.d0; den = cuoi; }
    else { den = cuoi; tu = day(den, -(Number(n) - 1)); if (tu < S.d0) tu = S.d0; }
    if (tu > den) [tu, den] = [den, tu];
    return { tu, den, n: p.pl_tu || p.pl_den ? '' : n };
  };
  /* Lưới: mỗi ASIN × mỗi ngày trong khoảng — không cộng tổng (tổng xem ở tab Đánh giá) */
  dash.calc('pl_luoi', {
    title: 'Plan & thực tế từng ASIN × từng ngày',
    inputs: ['pl_so'],
    fn: (S) => {
      if (!S) return null;
      const K = khoang(S);
      const ngay = S.ngay.filter((d) => d >= K.tu && d <= K.den).map((d) => ({ d, tam: !S.cuoi || d > S.cuoi, tuong_lai: d > S.homNay }));
      const ma = S.ma.filter((o) => ngay.some(({ d }) => o.ngay[d] && (o.ngay[d].pU || o.ngay[d].pS || o.ngay[d].tU)));
      return { ...K, d0: S.d0, d1: S.d1, cuoi: S.cuoi, ngay, ma };
    },
  });

  /* ---------- vẽ ---------- */
  dash.draw('pl-nap', (e) => {
    const n = dash.data('plan_nap').data, f = document.getElementById('form-plan');
    if (f && n?.link && !f.elements.link.value) f.elements.link.value = n.link;
    const L = dash.data('pl_luoi'), T = L.status === 'ok' ? L.data : null;
    e.textContent = n?.loi ? 'Không tải được plan: ' + n.loi : n?.luc ? `Plan nạp lúc ${n.luc.replace('T', ' ').slice(0, 16)} · kế hoạch ${dm(n.tu)} → ${dm(n.den)}${n.thieu ? ` · ${n.thieu} ASIN trong sheet chưa có trên tool nên bỏ qua` : ''}${T ? ` · ngày mới nhất có số đủ: ${dm(T.cuoi)} · đang xem ${NB.fN(T.ma.length)} ASIN` : ''}.` : daNap ? 'Chưa có plan — dán link tab Tracking Kế hoạch bán theo ngày ở cuối trang rồi bấm Nạp lại plan.' : 'Đang tải plan…';
  });
  const mauO = (k) => (k == null ? '' : k >= 1 ? 'pl-x' : k >= 0.7 ? 'pl-v' : 'pl-d');
  dash.draw('pl-luoi', (e) => {
    const L = dash.data('pl_luoi');
    if (L.status !== 'ok' || !L.data) { e.replaceChildren(el('p', 'nb-sub', daNap ? 'Chưa có plan cho phạm vi đang xem.' : 'Đang tải…')); return; }
    const { ngay, ma, cuoi } = L.data, k = dash.params().pl_cs || 'U', f = CS[k][1];
    /* Nhóm cột: nhiều ngày → mỗi ngày 1 nhóm (chỉ số đang chọn); xem 1 ngày → 4 chỉ số của ngày đó */
    const G = ngay.length === 1 ? ['U', 'S', 'A', 'L'].map((kk) => ({ n: ngay[0], k: kk })) : ngay.map((n) => ({ n, k }));
    const q = (document.getElementById('pl-tim')?.value || '').trim().toLowerCase(), chuaDat = document.getElementById('pl-chua-dat')?.checked;
    const o = (r, d) => r.ngay[d] || null;
    const kq = (r, d) => { const x = o(r, d); return x ? chia(x['t' + k], x['p' + k]) : null; };
    let R = ma.filter((r) => !q || [r.m.ma, r.m.asin, r.m.niche, r.m.acc, r.m.nguoi].some((x) => String(x || '').toLowerCase().includes(q)));
    const dKt = ngay.length === 1 ? ngay[0].d : cuoi;  /* xem 1 ngày: "chưa đạt" xét đúng ngày đó */
    if (chuaDat && dKt) R = R.filter((r) => { const x = o(r, dKt); return x && x['p' + k] > 0 && x['t' + k] < x['p' + k]; });
    /* Sắp xếp: bấm tiêu đề — cột thông tin theo chữ, cột KH theo số, cột TT theo % đạt */
    const sx = PL.sx || { c: 'ma' }, g = sx.giam ? -1 : 1;
    const gt = (r) => (sx.c === 'ma' ? r.m.ma || r.m.asin : sx.c === 'acc' ? r.m.acc : sx.c === 'nguoi' ? r.m.nguoi : sx.c === 'niche' ? r.m.niche
      : (() => { const [d, kk] = sx.c.split('|'), x = o(r, d); return !x ? null : sx.loai === 'kh' ? x['p' + kk] : chia(x['t' + kk], x['p' + kk]); })());
    R = R.slice().sort((a, b) => { const x = gt(a), y = gt(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * g; });
    const t = el('table', 'nb-table pl-luoi'), th = el('thead'), h1 = el('tr'), h2 = el('tr');
    const sap = (c, cot, loai) => {
      c.classList.add('pl-sap'); if (sx.c === cot && (sx.loai || '') === (loai || '')) c.textContent += sx.giam ? ' ▼' : ' ▲';
      c.addEventListener('click', () => { PL.sx = sx.c === cot && (sx.loai || '') === (loai || '') ? { ...sx, giam: !sx.giam } : { c: cot, loai, giam: !!loai }; dash.draw('pl-luoi'); });
    };
    for (const [c, ten, cls] of [['ma', 'Mã · ASIN', 'trai pl-dinh'], ['acc', 'Acc', 'trai'], ['nguoi', 'Người QL', 'trai'], ['niche', 'Niche', 'trai']]) {
      const x = el('th', cls, ten); x.rowSpan = 2; sap(x, c); h1.append(x);
    }
    for (const { n, k: kk } of G) {
      const x = el('th', 'pl-ngay-dau', (G.length > 1 && ngay.length === 1 ? CS[kk][0] + ' · ' : '') + NB.fDL(NB.parse(n.d)).slice(0, 9) + (n.tuong_lai ? '' : n.tam ? ' (tạm)' : '')); x.colSpan = 2; x.style.textAlign = 'center'; h1.append(x);
      const a = el('th', 'pl-ngay-dau', 'KH'), b = el('th', null, 'TT'); sap(a, n.d + '|' + kk, 'kh'); sap(b, n.d + '|' + kk, 'tt'); h2.append(a, b);
    }
    th.append(h1, h2); t.append(th);
    const tb = el('tbody');
    for (const r of R.slice(0, 400)) {
      const tr = el('tr');
      /* Cột đứng yên: ảnh (bấm mở ảnh lớn) + mã + ASIN (bấm mở trang Amazon) */
      const c0 = el('td', 'trai pl-dinh'), hop = el('div', 'pl-ma');
      const u = anhUrl(r.m, 140);
      if (u) {
        const a = el('a'); a.href = anhUrl(r.m, 900); a.target = '_blank'; a.rel = 'noopener'; a.title = 'Mở ảnh lớn';
        const im = el('img'); im.src = u; im.loading = 'lazy'; im.alt = r.m.ma || r.m.asin; im.width = 44; im.height = 44;
        im.addEventListener('error', () => a.replaceWith(el('span', 'pl-khong-anh', '—'))); a.append(im); hop.append(a);
      } else hop.append(el('span', 'pl-khong-anh', '—'));
      const ch = el('div'), la = el('a', 'nb-asin', r.m.asin);
      la.href = 'https://www.amazon.com/dp/' + r.m.asin; la.target = '_blank'; la.rel = 'noopener'; la.title = 'Mở trang Amazon';
      ch.append(el('b', null, r.m.ma || '—'), el('br'), la); hop.append(ch);
      for (const a of hop.querySelectorAll('a')) a.addEventListener('click', (ev) => ev.stopPropagation());  /* không mở biểu đồ chi tiết */
      c0.append(hop); tr.append(c0);
      tr.append(el('td', 'trai', r.m.acc), el('td', 'trai', r.m.nguoi || 'Nguyễn Khánh'), el('td', 'trai', r.m.niche || '—'));
      for (const { n, k: kk } of G) {
        const f = CS[kk][1], x = o(r, n.d), pv = x ? x['p' + kk] : 0, tv = x ? x['t' + kk] : 0;
        tr.append(el('td', 'pl-kh pl-ngay-dau', pv ? f(pv) : '—'));
        const c = el('td');
        if (n.tuong_lai) c.textContent = '';
        else {
          const kk = pv ? tv / pv : null;
          c.textContent = f(tv); c.className = [kk === 'A' ? '' : mauO(pv ? kk : (tv > 0 ? 1 : null)), n.tam ? 'pl-tam' : ''].join(' ');
          c.title = `${dm(n.d)} · KH ${f(pv)} · TT ${f(tv)}${kk != null ? ' · đạt ' + NB.fP(kk) : ''}${n.tam ? ' · số tạm' : ''}`;
        }
        tr.append(c);
      }
      tr.addEventListener('click', () => { const d = (dash.data('dg_bang').data || []).find((x) => x.acc === r.m.acc && x.asin === r.m.asin); if (d) CT.mo(d); else thongBao('Mẫu này chưa có trong bảng Đánh giá (ô Acc ở tab Đánh giá đang lọc acc khác?).', true); });
      tb.append(tr);
    }
    t.append(tb);
    e.replaceChildren(t, ...(R.length > 400 ? [el('p', 'nb-sub', `Hiện 400 / ${NB.fN(R.length)} mã — dùng ô tìm hoặc ô Acc để lọc.`)] : []));
  });

  /* ---------- điều khiển ---------- */
  const iTu = document.getElementById('pl-tu'), iDen = document.getElementById('pl-den'), sAcc = document.getElementById('pl-acc'), sCs = document.getElementById('pl-cs');
  const nut = document.querySelectorAll('[data-pl-nhanh]');
  dash.onData(() => {
    if (!tab || tab.hidden) return;
    const L = dash.data('pl_luoi'), T = L.status === 'ok' ? L.data : null, p = dash.params();
    if (T) {
      if (document.activeElement !== iTu) { iTu.value = T.tu; iTu.min = T.d0; iTu.max = T.d1; }
      if (document.activeElement !== iDen) { iDen.value = T.den; iDen.min = T.d0; iDen.max = T.d1; }
      for (const b of nut) { const on = b.dataset.plNhanh === T.n; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    }
    /* Ô "Xem ngày": mỗi ngày của kế hoạch; chọn 1 ngày = Từ = Đến = ngày đó */
    const s1 = document.getElementById('pl-mot-ngay'), S = dash.data('pl_so');
    if (s1 && S.status === 'ok' && S.data) {
      const khoa = S.data.ngay.join() + '|' + S.data.cuoi;
      if (s1.dataset.khoa !== khoa) s1.dataset.khoa = khoa, s1.replaceChildren(new Option('Nhiều ngày (theo khoảng)', ''), ...S.data.ngay.map((d) => new Option(NB.fDL(NB.parse(d)) + (S.data.cuoi && d > S.data.cuoi ? (d > S.data.homNay ? ' · chưa tới' : ' · số tạm') : ''), d)));
      if (document.activeElement !== s1) s1.value = T && T.tu === T.den ? T.tu : '';
    }
    const accs = [...new Set((dash.data('mau_quan_ly').data || []).map((m) => m.acc))].sort();
    const cur = p.pl_acc || 'Tất cả';
    if (sAcc && sAcc.options.length !== accs.length + 1) sAcc.replaceChildren(new Option('Tất cả', 'Tất cả'), ...accs.map((a) => new Option(a, a)));
    if (sAcc) sAcc.value = accs.includes(cur) ? cur : 'Tất cả';
    if (sCs) sCs.value = p.pl_cs || 'U';
  });
  iTu?.addEventListener('change', () => dash.setParams({ pl_tu: iTu.value || '', pl_den: iDen.value || '' }));
  iDen?.addEventListener('change', () => dash.setParams({ pl_tu: iTu.value || '', pl_den: iDen.value || '' }));
  for (const b of nut) b.addEventListener('click', () => dash.setParams({ pl_nhanh: b.dataset.plNhanh, pl_tu: '', pl_den: '' }));
  sAcc?.addEventListener('change', () => dash.setParams({ pl_acc: sAcc.value }));
  const s1 = document.getElementById('pl-mot-ngay');
  s1?.addEventListener('change', () => dash.setParams(s1.value ? { pl_tu: s1.value, pl_den: s1.value } : { pl_nhanh: 'ca', pl_tu: '', pl_den: '' }));
  sCs?.addEventListener('change', () => dash.setParams({ pl_cs: sCs.value }));
  document.getElementById('pl-tim')?.addEventListener('input', () => dash.draw('pl-luoi'));
  document.getElementById('pl-chua-dat')?.addEventListener('change', () => dash.draw('pl-luoi'));
  const fp = document.getElementById('form-plan');
  fp?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const b = fp.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Đang đọc sheet…';
    try {
      const r = await API.post('/api/plan-ngay/nhap', { link: fp.elements.link.value });
      thongBao(`Đã nạp plan ${dm(r.tu)} → ${dm(r.den)}: ${NB.fN(r.so_asin)} ASIN${r.thieu ? ` · ${r.thieu} ASIN chưa có trên tool nên bỏ qua` : ''}.`);
      daNap = false; await napPlan();
    } catch (er) { thongBao('Không nạp được plan: ' + er.message, true); }
    b.disabled = false; b.textContent = 'Nạp lại plan';
  });
})();
