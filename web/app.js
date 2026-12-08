/* Tab Dự báo — chép nguyên từ dashboard "Mùa Noel 2026 vs 2025", chạy trên shim.js. */

/* ---------- Dữ liệu tính toán (calc) ---------- */
dash.calc('mo_hinh', {
  title: 'Mô hình dự báo theo acc',
  description: 'Tỷ lệ năm nay ÷ năm trước (cùng thứ) trong cửa sổ gần nhất, khoảng thấp–cao (các cửa sổ kết thúc trong 7 ngày gần nhất), và hệ số phần mùa còn lại.',
  inputs: ['ngay'],
  fn: (ngay) => {
    const W = Math.max(3, Number(dash.params().cua_so ?? 7));
    const day = (s, k) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
    const by = {};
    for (const r of ngay) { ((by[r.acc] ??= {})[r.nam] ??= {})[r.ngay_khop] = r; }
    const out = [];
    for (const a of Object.keys(by).filter((a) => by[a]['2026']).sort()) {
      const A = by[a]['2026'];
      /* Năm trước = TỔNG ornament toàn bộ store 2025 (file Sellerboard Summary), trừ acc có số 2025 của riêng nó */
      const ref = by[a]['2025'] ? a : (by['Toàn bộ store']?.['2025'] ? 'Toàn bộ store' : '630PM');
      const B = (by[ref] && by[ref]['2025']) || {};
      /* Ngày cuối có số ĐỦ: bỏ các ngày cuối mới đồng bộ dở (sale < 50% trung vị 7 ngày trước đó — vd hôm nay giờ LA,
         hay tổng toàn bộ store khi database BOHcom chưa về đủ số các store khác). Tối đa bỏ 3 ngày. */
      const ks = Object.keys(A).sort();
      let L = ks.at(-1), bo = 0;
      while (bo < 3 && ks.length > 8) {
        const i = ks.indexOf(L), truoc = ks.slice(Math.max(0, i - 7), i).map((d) => Number(A[d].sales) || 0).sort((x, y) => x - y);
        const tv = truoc.length ? truoc[Math.floor(truoc.length / 2)] : 0;
        if (tv > 0 && (Number(A[L].sales) || 0) < 0.5 * tv) { L = ks[i - 1]; bo++; } else break;
      }
      const H = Object.keys(B).sort().at(-1) ?? L;
      const row = { acc: a, ref, tham_chieu: ref + ' 2025', co_nam_truoc: !!by[a]['2025'], ngay_cuoi: L, ngay_het: H, cua_so: W, ngay_bo: ks.filter((d) => d > L) };
      for (const m of ['sales', 'units']) {
        const ratio = (end) => {
          let x = 0, y = 0;
          for (let i = 0; i < W; i++) { const d = day(end, -i); if (A[d] && B[d]) { x += Number(A[d][m]); y += Number(B[d][m]); } }
          return y > 0 ? x / y : null;
        };
        const r = ratio(L);
        const rs = [];
        for (let i = 0; i < 7; i++) { const v = ratio(day(L, -i)); if (v != null) rs.push(v); }
        let bw = 0;
        for (let i = 0; i < W; i++) { const d = day(L, -i); if (A[d] && B[d]) bw += Number(B[d][m]); }
        let bf = 0;
        for (let d = day(L, 1); d <= H; d = day(d, 1)) bf += Number(B[d]?.[m] ?? 0);
        row['ty_le_' + m] = r;
        row['thap_' + m] = rs.length ? Math.min(...rs) : r;
        row['cao_' + m] = rs.length ? Math.max(...rs) : r;
        row['he_so_con_lai_' + m] = bw > 0 ? bf / bw : null;
      }
      out.push(row);
    }
    return out;
  },
});

dash.calc('du_bao', {
  title: 'Sale theo ngày: thực tế, năm trước, dự báo',
  description: 'Theo acc và thước đo đang chọn; năm trước chỉ tính acc có số 2025.',
  inputs: ['ngay', 'mo_hinh'],
  fn: (ngay, mo_hinh) => {
    const p = dash.params();
    const m = p.do_do === 'units' ? 'units' : 'sales';
    const acc = p.acc ?? '630PM';
    const M = mo_hinh.filter((r) => (acc === 'Tất cả' ? r.acc !== 'Toàn bộ store' : r.acc === acc));
    if (!M.length) return [];
    const day = (s, k) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
    const by = {};
    for (const r of ngay) { ((by[r.acc] ??= {})[r.nam] ??= {})[r.ngay_khop] = r; }
    const het = M.map((r) => r.ngay_het).sort().at(-1);
    const out = [];
    let lk = 0, lkDb = 0, lkThap = 0, lkCao = 0, lkNt = 0;
    for (let d = '2026-11-01'; d <= het; d = day(d, 1)) {
      let thuc = 0, coNt = 0, cs = 0, th = 0, ca = 0, nt = null, conThuc = true, thieu = [];
      for (const r of M) {
        const A = by[r.acc]['2026'];
        const B = by[(r.ref ?? r.tham_chieu.split(' ')[0])]?.['2025'] ?? {};
        if (d <= r.ngay_cuoi) {
          if (A[d]) { const v = Number(A[d][m]); thuc += v; cs += v; th += v; ca += v; if (r.co_nam_truoc) coNt += v; }
          else thieu.push(r.acc);
        } else {
          conThuc = false;
          const b = Number(B[d]?.[m] ?? 0);
          cs += b * (r['ty_le_' + m] ?? 0); th += b * (r['thap_' + m] ?? 0); ca += b * (r['cao_' + m] ?? 0);
        }
        if (r.co_nam_truoc) { const own = by[r.acc]['2025']?.[d]; nt = (nt ?? 0) + Number(own?.[m] ?? 0); }
      }
      const row = { ngay: d, thuc: conThuc ? thuc : null, thuc_co_nam_truoc: conThuc ? coNt : null, co_so: conThuc ? null : cs, thap: conThuc ? null : th, cao: conThuc ? null : ca, nam_truoc: nt, thieu: thieu.join(', ') };
      if (conThuc) { lk += thuc; lkDb = lk; lkThap = lk; lkCao = lk; } else { lkDb += cs; lkThap += th; lkCao += ca; }
      if (nt != null) lkNt += nt;
      row.lk_thuc = conThuc ? lk : null; row.lk_co_so = lkDb; row.lk_thap = lkThap; row.lk_cao = lkCao; row.lk_nam_truoc = nt != null ? lkNt : null;
      out.push(row);
    }
    return out;
  },
});

dash.calc('chuoi_ngay', {
  title: 'Ads spend và TACoS theo ngày',
  description: 'Spend tách SP/SD/SB, sale và TACoS năm nay; spend và TACoS năm trước cùng thứ (acc có số 2025).',
  inputs: ['ngay'],
  fn: (ngay) => {
    const acc = dash.params().acc ?? '630PM';
    const sel = (a) => (acc === 'Tất cả' ? a !== 'Toàn bộ store' : a === acc);
    const co25 = new Set(ngay.filter((r) => r.nam === '2025').map((r) => r.acc));
    const g = new Map();
    for (const r of ngay) {
      if (!sel(r.acc)) continue;
      const k = r.ngay_khop;
      const o = g.get(k) ?? { ngay: k, ads_sp: null, ads_sd: null, ads_sb: null, ads: null, sales: null, ads_nam_truoc: null, sales_nam_truoc: null };
      if (r.nam === '2026') {
        o.ads_sp = (o.ads_sp ?? 0) + Number(r.ads_sp); o.ads_sd = (o.ads_sd ?? 0) + Number(r.ads_sd); o.ads_sb = (o.ads_sb ?? 0) + Number(r.ads_sb);
        o.ads = (o.ads ?? 0) + Number(r.ads); o.sales = (o.sales ?? 0) + Number(r.sales);
      } else if (co25.has(r.acc)) {
        o.ads_nam_truoc = (o.ads_nam_truoc ?? 0) + Number(r.ads); o.sales_nam_truoc = (o.sales_nam_truoc ?? 0) + Number(r.sales);
      }
      g.set(k, o);
    }
    return [...g.values()].sort((a, b) => (a.ngay < b.ngay ? -1 : 1)).map((o) => ({
      ...o,
      tacos: o.sales ? o.ads / o.sales : null,
      tacos_nam_truoc: o.sales_nam_truoc ? o.ads_nam_truoc / o.sales_nam_truoc : null,
    }));
  },
});

dash.calc('tong_ket', {
  title: 'Tổng kết mùa',
  description: 'Đã bán, cùng kỳ năm trước, ads, TACoS và dự báo phần còn lại cho acc đang chọn.',
  inputs: ['du_bao', 'chuoi_ngay', 'mo_hinh'],
  fn: (du_bao, chuoi_ngay, mo_hinh) => {
    if (!du_bao.length) return [];
    const p = dash.params();
    const acc = p.acc ?? '630PM';
    const m = p.do_do === 'units' ? 'units' : 'sales';
    const T = du_bao.filter((r) => r.thuc != null);
    const F = du_bao.filter((r) => r.co_so != null);
    const sum = (a, f) => a.reduce((s, r) => s + (Number(r[f]) || 0), 0);
    const da_ban = sum(T, 'thuc');
    const coNt = T.some((r) => r.nam_truoc != null);
    const cung_ky = coNt ? sum(T, 'nam_truoc') : null;
    const ads = sum(chuoi_ngay.filter((r) => r.ads != null), 'ads');
    const sales = sum(chuoi_ngay.filter((r) => r.sales != null), 'sales');
    const M = mo_hinh.filter((r) => (acc === 'Tất cả' ? r.acc !== 'Toàn bộ store' : r.acc === acc));
    const con_lai = sum(F, 'co_so');
    return [{
      acc, do_do: m, den: T.at(-1)?.ngay ?? null, het: du_bao.at(-1).ngay,
      da_ban, cung_ky, tang: coNt && cung_ky > 0 ? sum(T, 'thuc_co_nam_truoc') / cung_ky - 1 : null,
      ads, tacos: sales ? ads / sales : null,
      con_lai, con_lai_thap: sum(F, 'thap'), con_lai_cao: sum(F, 'cao'), ca_mua: da_ban + con_lai,
      ty_le: M.length === 1 ? M[0]['ty_le_' + m] : null,
    }];
  },
});

dash.calc('khop', {
  title: 'Dự báo từng mẫu theo ngày đến 24/12',
  description: 'Mỗi mẫu: dự báo units từng ngày từ ngày sau ngày có số gần nhất đến 24/12. Trộn (1) các mẫu ornament 2025 có đường orders + spend giống nhất và (2) hình dạng mùa của tổng ornament 2025, co theo mức bán của chính mẫu trong các ngày khớp.',
  inputs: ['asin_ngay', 'mo_hinh', 'ngay'],
  fn: (asin_ngay, mo_hinh, ngay) => {
    /* Mô hình "tỷ lệ theo mùa" (seasonal ratio / analog forecasting):
       dự báo ngày d = mức bán hiện tại của mẫu × (đường 2025 ngày d ÷ đường 2025 trong các ngày khớp).
       - Đường 2025 dời 364 ngày cho trùng thứ trong tuần, làm mượt 3 ngày (bớt nhiễu ngày lẻ).
       - Đường riêng: trung vị các mẫu 2025 khớp nhất (K mẫu). Đường chung: tổng ornament 2025.
       - Trộn theo độ tin cậy khớp α = 1 − độ lệch/1,5 (kẹp 0,2–0,9): khớp tốt → tin đường riêng, khớp kém → dựa đường chung.
       - Khoảng thấp–cao: phân vị của các mẫu khớp theo mức tin cậy chọn (50% / 80% / 90%). */
    const p = dash.params();
    const Wk = Math.min(30, Math.max(5, Number(p.so_ngay_khop ?? 14)));
    const K = Math.min(30, Math.max(1, Number(p.so_mau ?? 10)));
    const TC = { 50: [0.25, 0.75], 80: [0.1, 0.9], 90: [0.05, 0.95] }[Number(p.tin_cay ?? 80)] ?? [0.1, 0.9];
    const M = {};
    for (const r of mo_hinh) M[r.acc] = r;
    if (!Object.keys(M).length) return [];
    const D0 = Date.UTC(2026, 10, 1);
    const ix = (s) => Math.round((Date.parse(s + 'T00:00:00Z') - D0) / 864e5);
    const ngayCua = (i) => new Date(D0 + i * 864e5).toISOString().slice(0, 10);
    const END = ix('2026-12-24');
    const N = Math.max(END, ...Object.values(M).map((r) => ix(r.ngay_het))) + 2;
    const lib = new Map(), cur = new Map();
    for (const r of asin_ngay) {
      const i = ix(r.ngay_khop);
      if (i < 0 || i >= N) continue;
      let o;
      if (r.nam === '2025') { o = lib.get(r.asin); if (!o) lib.set(r.asin, (o = { asin: r.asin, u: new Float64Array(N), a: new Float64Array(N) })); }
      else if (r.nam === '2026' && M[r.acc]) { const k = r.acc + '|' + r.asin; o = cur.get(k); if (!o) cur.set(k, (o = { acc: r.acc, asin: r.asin, u: new Float64Array(N), a: new Float64Array(N) })); }
      else continue;
      o.u[i] += Number(r.units); o.a[i] += Number(r.ads);
    }
    const muot = (u) => { const v = new Float64Array(N); for (let i = 0; i < N; i++) { let s = 0, n = 0; for (let j = i - 1; j <= i + 1; j++) if (j >= 0 && j < N) { s += u[j]; n++; } v[i] = s / n; } return v; };
    /* Đường chung: tổng ornament 2025 (theo ngày khớp) */
    const TB = new Float64Array(N);
    for (const r of ngay) if (r.nam === '2025' && r.acc === 'Toàn bộ store') { const i = ix(r.ngay_khop); if (i >= 0 && i < N) TB[i] += Number(r.units); }
    const TBm = muot(TB);
    for (const b of lib.values()) { b.lu = b.u.map(Math.log1p); b.la = b.a.map(Math.log1p); b.m = muot(b.u); }
    const q = (arr, f) => { const s = [...arr].sort((x, y) => x - y); const pos = (s.length - 1) * f; const lo = Math.floor(pos); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (pos - lo); };
    /* Đà tăng của acc năm nay: units 7 ngày gần nhất ÷ 7 ngày trước đó (mọi mẫu của acc), lấy căn bậc hai (mức 0,5), kẹp 0,5–2,5.
       Backtest 21–27/11/2026 (giả định số chỉ có đến ngày X, so 7 ngày sau): không có đà tăng thì dự báo thấp hơn thực tế ~32%;
       có đà tăng acc 0,5 thì lệch tổng ~±11%; sai số tổng tuần từng mẫu ~56% (không đổi). Mẫu mới năm nay lên nhanh hơn nhịp mùa 2025. */
    const DA = {};
    for (const c of cur.values()) {
      const L = ix(M[c.acc].ngay_cuoi), g = (DA[c.acc] ??= [0, 0]);
      for (let i = L - 6; i <= L; i++) if (i >= 0) g[0] += c.u[i];
      for (let i = L - 13; i <= L - 7; i++) if (i >= 0) g[1] += c.u[i];
    }
    const daAcc = (a) => { const g = DA[a]; return g ? Math.sqrt(Math.min(2.5, Math.max(0.5, (g[0] + 1) / (g[1] + 1)))) : 1; };
    const out = [];
    for (const c of cur.values()) {
      const L = ix(M[c.acc].ngay_cuoi);
      const mDa = daAcc(c.acc);
      const from = Math.max(0, L - Wk + 1);
      let su = 0, sa = 0, tbw = 0;
      for (let i = from; i <= L; i++) { su += c.u[i]; sa += c.a[i]; tbw += TBm[i]; }
      if (su <= 0) continue;
      const lu = [], la = [];
      for (let i = from; i <= L; i++) { lu.push(Math.log1p(c.u[i])); la.push(Math.log1p(c.a[i])); }
      const cand = [];
      for (const b of lib.values()) {
        if (b.asin === c.asin) continue;
        let d = 0, bu = 0;
        for (let i = from, j = 0; i <= L; i++, j++) { const x = lu[j] - b.lu[i], y = la[j] - b.la[i]; d += x * x + y * y; bu += b.m[i]; }
        /* Chỉ ghép với mẫu 2025 đã bán thật trong các ngày khớp (≥ 3 cái, đã làm mượt): mẫu gần như 0 bán lúc đó thường là
           mẫu vừa lên kệ — đà tăng ra mắt của nó không phải nhịp mùa (02/12/2026: BSV688 bán 3 cái/7 ngày bị dự báo 14 → 101 → 255/tuần;
           thêm điều kiện còn 6 → 22 → 55, tổng mọi mẫu −4%) */
        if (bu >= 3) cand.push({ b, asin: b.asin, d: d / (L - from + 1), bu });
      }
      cand.sort((x, y) => x.d - y.d);
      const top = cand.slice(0, K);
      if (!top.length) continue;
      const sc = (t) => Math.min(4, Math.max(0.25, (su + 3) / (t.bu + 3)));
      const lech = Math.sqrt(top[0].d);
      const alpha = Math.min(0.9, Math.max(0.2, 1 - lech / 1.5));
      const scTB = tbw > 0 ? su / tbw : 0;
      /* Khoảng thấp – cao: phân vị TỔNG đến 24/12 của từng mẫu khớp (theo mức tin cậy), quy ra tỷ lệ so với trung vị,
         áp đều cho mọi ngày — tránh cộng biên từng ngày làm khoảng phình quá mức */
      const tongK = top.map((t) => { let x = 0; for (let i = L + 1; i <= END; i++) x += sc(t) * t.b.m[i]; return x; });
      /* Nới khoảng theo tỷ lệ (mũ 1,5): thử lùi 15–22/11, tổng 7 ngày của từng mẫu nằm trong khoảng 50/80/90% lần lượt 57/82/89%
         (không nới chỉ 45/70/79%); thử lại 23–25/11: 65/87/92% */
      const NOI = 1.5;
      const medT = q(tongK, 0.5), rLo = medT > 0 ? (q(tongK, TC[0]) / medT) ** NOI : 0.6, rHi = medT > 0 ? (q(tongK, TC[1]) / medT) ** NOI : 1.5;
      const d_co_so = [], d_thap = [], d_cao = [];
      for (let i = L + 1; i <= END; i++) {
        const v = top.map((t) => sc(t) * t.b.m[i]);
        const base = (alpha * q(v, 0.5) + (1 - alpha) * scTB * TBm[i]) * mDa;
        d_co_so.push(Math.round(base * 10) / 10); d_thap.push(Math.round(base * rLo * 10) / 10); d_cao.push(Math.round(base * rHi * 10) / 10);
      }
      const cong = (a) => Math.round(a.reduce((x, y) => x + y, 0));
      out.push({
        acc: c.acc, asin: c.asin, don_khop: su, spend_khop: Math.round(sa * 100) / 100,
        khop_1: top[0]?.asin ?? '', khop_2: top[1]?.asin ?? '', khop_3: top[2]?.asin ?? '',
        lech_1: lech, tin_cay_khop: alpha, he_so_da: mDa,
        mau_khop: top.map((t) => t.asin).join(' '),
        he_so: top.map((t) => sc(t).toFixed(4)).join(' '),
        he_so_quy_mo: q(top.map(sc), 0.5),
        /* Tổng dự báo = cộng các ngày chưa đến, từ ngày sau ngày có số gần nhất đến 24/12 */
        ngay_dau: ngayCua(L + 1), d_co_so, d_thap, d_cao,
        du_bao_units: cong(d_co_so), du_bao_thap: cong(d_thap), du_bao_cao: cong(d_cao),
        toc_7: (() => { let s = 0; for (let i = Math.max(0, L - 6); i <= L; i++) s += c.u[i]; return s / 7; })(),
      });
    }
    return out;
  },
});


dash.calc('xem_khop', {
  title: 'Mẫu đang xem và 3 mẫu 2025 khớp nhất',
  description: 'Orders và spend theo ngày của mẫu đang chọn, ba mẫu năm trước khớp nhất, và dự báo trung bình của cả nhóm mẫu khớp.',
  inputs: ['asin_ngay', 'khop', 'mo_hinh'],
  fn: (asin_ngay, khop, mo_hinh) => {
    const p = dash.params();
    const Wk = Math.min(30, Math.max(5, Number(p.so_ngay_khop ?? 14)));
    const acc = p.acc ?? '630PM';
    const k = khop.find((r) => r.acc + '|' + r.asin === (p.asin_xem ?? '')) ?? [...khop].filter((r) => acc === 'Tất cả' || acc === 'Toàn bộ store' || r.acc === acc).sort((a, b) => b.don_khop - a.don_khop)[0];
    if (!k) return [];
    const mh = mo_hinh.find((r) => r.acc === k.acc);
    const ids = k.mau_khop.split(' ');
    const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const L = mh.ngay_cuoi, H = mh.ngay_het, from = day(L, -(Wk - 1));
    const rows = new Map();
    for (let d = '2026-11-01'; d <= H; d = day(d, 1)) {
      const o = { ngay: d, asin_nay: k.asin, acc: k.acc, mau_1: ids[0] ?? '', mau_2: ids[1] ?? '', mau_3: ids[2] ?? '', don_nay: d <= L ? 0 : null, spend_nay: d <= L ? 0 : null, trong_cua_so: d >= from && d <= L, du_bao: null };
      for (let i = 1; i <= 3; i++) { o['don_' + i] = ids[i - 1] ? 0 : null; o['spend_' + i] = ids[i - 1] ? 0 : null; }
      rows.set(d, o);
    }
    const all = new Map(ids.map((a) => [a, new Map()]));
    for (const r of asin_ngay) {
      const o = rows.get(r.ngay_khop);
      if (!o) continue;
      if (r.nam === '2026' && r.acc === k.acc && r.asin === k.asin && r.ngay_khop <= L) { o.don_nay += Number(r.units); o.spend_nay += Number(r.ads); }
      else if (r.nam === '2025' && all.has(r.asin)) {
        const m = all.get(r.asin); m.set(r.ngay_khop, (m.get(r.ngay_khop) ?? 0) + Number(r.units));
        const i = ids.indexOf(r.asin) + 1;
        if (i >= 1 && i <= 3) { o['don_' + i] += Number(r.units); o['spend_' + i] += Number(r.ads); }
      }
    }
    let su = 0;
    for (const o of rows.values()) if (o.trong_cua_so) su += o.don_nay;
    const sc = ids.map((a) => { let bu = 0; for (const [d, v] of all.get(a)) if (d >= from && d <= L) bu += v; return Math.min(4, Math.max(0.25, (su + 3) / (bu + 3))); });
    for (const o of rows.values()) if (o.ngay > L) o.du_bao = ids.reduce((s, a, i) => s + sc[i] * (all.get(a).get(o.ngay) ?? 0), 0) / ids.length;
    return [...rows.values()];
  },
});


dash.calc('theo_doi', {
  title: 'Mẫu đang quản lý',
  description: 'Mỗi mẫu trong danh sách quản lý: đã bán từ 01/11, 7 ngày gần nhất, TACoS, nhóm BCG, mẫu 2025 khớp nhất và dự báo orders còn lại theo khớp đường.',
  inputs: ['mau_quan_ly', 'asin_ngay', 'khop', 'mo_hinh', 'bcg', 'ton_kho', 'du_bao_tay', 'di_sl', 'danh_gia_tay'],
  fn: (mau_quan_ly, asin_ngay, khop, mo_hinh, bcg, ton_kho, du_bao_tay, di_sl, danh_gia_tay) => {
    const HD = DG.bangHangDau(danh_gia_tay);
    const DI = new Map();
    for (const d of di_sl) DI.set(d.acc + '|' + d.asin, (DI.get(d.acc + '|' + d.asin) ?? 0) + Number(d.so_luong || 0));
    const acc = dash.params().acc ?? '630PM';
    /* Tồn mới nhất của từng acc (Available + Reserved + Inbound) */
    const ngayTon = {}, TON = new Map();
    for (const t of ton_kho) if (!ngayTon[t.acc] || t.ngay > ngayTon[t.acc]) ngayTon[t.acc] = t.ngay;
    for (const t of ton_kho) if (t.ngay === ngayTon[t.acc]) TON.set(t.acc + '|' + t.asin, (Number(t.av) || 0) + (Number(t.res) || 0) + (Number(t.inb) || 0));
    /* Dự báo chỉnh tay: dòng mới nhất là số đang dùng; giữ cả lịch sử để xem lại */
    const TAY = new Map();
    for (const x of du_bao_tay) (TAY.get(x.acc + '|' + x.asin) ?? TAY.set(x.acc + '|' + x.asin, []).get(x.acc + '|' + x.asin)).push(x);
    const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const M = Object.fromEntries(mo_hinh.map((r) => [r.acc, r]));
    const KH = new Map(khop.map((r) => [r.acc + '|' + r.asin, r]));
    const BC = new Map(bcg.map((r) => [r.acc + '|' + r.asin, r]));
    const list = mau_quan_ly.filter((r) => acc === 'Tất cả' || acc === 'Toàn bộ store' || r.acc === acc);
    const keys = new Set(list.map((r) => r.acc + '|' + r.asin));
    const agg = new Map();
    for (const r of asin_ngay) {
      if (r.nam !== '2026') continue;
      const k = r.acc + '|' + r.asin;
      if (!keys.has(k)) continue;
      const L = M[r.acc]?.ngay_cuoi;
      if (!L || r.ngay_khop > L) continue;
      const o = agg.get(k) ?? { units: 0, sales: 0, ads: 0, u7: 0, dau: null };
      const u = Number(r.units);
      o.units += u; o.sales += Number(r.sales); o.ads += Number(r.ads);
      if (r.ngay_khop > day(L, -7)) o.u7 += u;
      if (u > 0 && (!o.dau || r.ngay_khop < o.dau)) o.dau = r.ngay_khop;
      agg.set(k, o);
    }
    return list.map((m) => {
      const k = m.acc + '|' + m.asin, o = agg.get(k), kh = KH.get(k), b = BC.get(k);
      const da_ban = o?.units ?? 0;
      const ls = TAY.get(k) || [], tay = ls.length ? ls.at(-1).so_luong : null;
      const ton_tt = TON.has(k) ? TON.get(k) : null;
      /* Ước lượng hàng theo KẾ HOẠCH, không theo tồn thực tế: còn lại = ban đầu (mặc định 100, sửa ở tab Đánh giá) + đã đi thêm − đã bán cả mùa */
      const hd = HD.get(k) ?? DG.HANG_DAU, di = DI.get(k) ?? 0, ton = hd + di - da_ban;
      /* Nhu cầu còn lại = dự báo chỉnh tay nếu có, không thì dự báo theo đường xu hướng (khớp mẫu 2025) */
      const can = tay ?? kh?.du_bao_units ?? null;
      const toc = (o?.u7 ?? 0) / 7;
      /* Kết luận: tồn < 90% nhu cầu = Thiếu; tồn > 130% nhu cầu (và dư ≥ 20 cái) = Thừa; còn lại Đủ */
      const ket_luan = can == null ? null
        : ton < can * 0.9 ? 'Thiếu hàng' : ton > can * 1.3 && ton - can >= 20 ? 'Thừa hàng' : 'Đủ hàng';
      return {
        ngay_dau: kh?.ngay_dau ?? null, d_co_so: kh?.d_co_so ?? null, d_thap: kh?.d_thap ?? null, d_cao: kh?.d_cao ?? null,
        tin_cay_khop: kh?.tin_cay_khop ?? null, toc_7: kh?.toc_7 ?? (o?.u7 ?? 0) / 7,
        he_tay: tay != null && kh?.du_bao_units > 0 ? tay / kh.du_bao_units : tay === 0 ? 0 : 1,
        ton, ton_tt, hang_dau: hd, di_hang: di, du_bao_tay: tay, du_bao_dung: can, lich_su_tay: ls, chenh: ton != null && can != null ? ton - can : null,
        ngay_du_ban: toc > 0 ? Math.max(0, Math.round(ton / toc)) : null, ket_luan,
        ma: m.ma, acc: m.acc, asin: m.asin, sku: m.sku, niche: m.niche, chay_ads: m.chay_ads, anh: m.anh || '', anh_v: m.anh_v || 0,
        units_cs: b?.units ?? 0, sales_cs: b?.sales ?? 0, tang_tuong_doi: b?.tang_tuong_doi ?? null, moi: !!b?.moi, tacos_cs: b?.tacos ?? null, bien_lai: b?.bien_lai ?? null,
        trang_thai: !o ? 'Chưa có số' : da_ban === 0 ? 'Chưa bán' : 'Đang bán',
        ngay_dau_ban: o?.dau ?? null, da_ban, don_7_ngay: o?.u7 ?? 0,
        sales: o ? Math.round(o.sales * 100) / 100 : 0, ads: o ? Math.round(o.ads * 100) / 100 : 0,
        tacos: o && o.sales > 0 ? o.ads / o.sales : null, nhom: b?.nhom ?? (o && o.units > 0 ? 'Chưa đủ số' : 'Chưa bán'),
        khop_1: kh?.khop_1 ?? '', khop_2: kh?.khop_2 ?? '', khop_3: kh?.khop_3 ?? '', do_lech: kh?.lech_1 ?? null,
        du_bao_thap: kh?.du_bao_thap ?? null, du_bao_units: kh?.du_bao_units ?? null, du_bao_cao: kh?.du_bao_cao ?? null,
        ca_mua: da_ban + (can ?? 0),
      };
    }).sort((a, b) => b.ca_mua - a.ca_mua);
  },
});

dash.calc('theo_doi_tong', {
  title: 'Tổng mẫu đang quản lý',
  description: 'Cộng từ từng mẫu trong danh sách quản lý (acc đang chọn).',
  inputs: ['theo_doi'],
  fn: (theo_doi) => {
    const sum = (f) => theo_doi.reduce((s, r) => s + (Number(r[f]) || 0), 0);
    const dem = (t) => theo_doi.filter((r) => r.trang_thai === t).length;
    return [{
      so_ma: theo_doi.length, dang_ban: dem('Đang bán'), chua_ban: dem('Chưa bán'), chua_co_so: dem('Chưa có số'),
      da_ban: sum('da_ban'), don_7_ngay: sum('don_7_ngay'), du_bao: sum('du_bao_units'), du_bao_thap: sum('du_bao_thap'), du_bao_cao: sum('du_bao_cao'),
      ca_mua: sum('ca_mua'), lech_cao: theo_doi.filter((r) => r.do_lech != null && r.do_lech > 1).length,
      du_bao_dung: sum('du_bao_dung'), so_chinh_tay: theo_doi.filter((r) => r.du_bao_tay != null).length,
      thieu: theo_doi.filter((r) => r.ket_luan === 'Thiếu hàng').length, thua: theo_doi.filter((r) => r.ket_luan === 'Thừa hàng').length,
      du_hang: theo_doi.filter((r) => r.ket_luan === 'Đủ hàng').length,
      can_them: theo_doi.reduce((s, r) => s + (r.chenh != null && r.chenh < 0 ? -r.chenh : 0), 0),
      du_ra: theo_doi.reduce((s, r) => s + (r.ket_luan === 'Thừa hàng' ? r.chenh : 0), 0),
    }];
  },
});

dash.calc('theo_doi_ngay', {
  title: 'Mẫu đang quản lý theo ngày',
  description: 'Units thực tế mỗi ngày của các mẫu quản lý; dự báo từng ngày đến 24/12 = cộng dự báo ngày của từng mẫu (đã nhân theo dự báo chỉnh tay nếu có), kèm khoảng thấp – cao.',
  inputs: ['mau_quan_ly', 'asin_ngay', 'khop', 'mo_hinh', 'du_bao_tay'],
  fn: (mau_quan_ly, asin_ngay, khop, mo_hinh, du_bao_tay) => {
    const acc = dash.params().acc ?? '630PM';
    const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const accs = [...new Set(mau_quan_ly.filter((r) => acc === 'Tất cả' || acc === 'Toàn bộ store' || r.acc === acc).map((r) => r.acc))];
    const M = Object.fromEntries(mo_hinh.filter((r) => accs.includes(r.acc)).map((r) => [r.acc, r]));
    if (!Object.keys(M).length) return [];
    const keys = new Set(mau_quan_ly.filter((r) => M[r.acc]).map((r) => r.acc + '|' + r.asin));
    const TAY = new Map(); for (const x of du_bao_tay) TAY.set(x.acc + '|' + x.asin, x.so_luong);
    const act = new Map();
    for (const r of asin_ngay) if (r.nam === '2026' && keys.has(r.acc + '|' + r.asin) && r.ngay_khop <= M[r.acc].ngay_cuoi) { const k = r.acc + '|' + r.ngay_khop; act.set(k, (act.get(k) ?? 0) + Number(r.units)); }
    const fc = new Map();
    const cong = (k, d, i, v) => { const o = fc.get(k + '|' + d) ?? [0, 0, 0]; o[i] += v; fc.set(k + '|' + d, o); };
    for (const r of khop) {
      if (!keys.has(r.acc + '|' + r.asin)) continue;
      const tay = TAY.get(r.acc + '|' + r.asin), he = tay != null && r.du_bao_units > 0 ? tay / r.du_bao_units : tay === 0 ? 0 : 1;
      r.d_co_so.forEach((v, j) => { const d = day(r.ngay_dau, j); cong(r.acc, d, 0, v * he); cong(r.acc, d, 1, r.d_thap[j] * he); cong(r.acc, d, 2, r.d_cao[j] * he); });
    }
    const minL = Object.values(M).map((r) => r.ngay_cuoi).sort()[0];
    const out = [];
    let lk = 0, lkT = 0, lkC = 0;
    for (let d = '2026-11-01'; d <= '2026-12-24'; d = day(d, 1)) {
      let v = 0, th = 0, ca = 0;
      for (const a of Object.keys(M)) {
        if (d <= M[a].ngay_cuoi) { const x = act.get(a + '|' + d) ?? 0; v += x; th += x; ca += x; }
        else { const o = fc.get(a + '|' + d) ?? [0, 0, 0]; v += o[0]; th += o[1]; ca += o[2]; }
      }
      lk += v; lkT += d > minL ? th : v; lkC += d > minL ? ca : v;
      if (d <= minL) { lkT = lk; lkC = lk; }
      out.push({ ngay: d, thuc: d <= minL ? v : null, du_bao: d > minL ? v : null, thap: d > minL ? th : null, cao: d > minL ? ca : null,
        lk_thuc: d <= minL ? lk : null, lk_du_bao: d >= minL ? lk : null, lk_thap: d >= minL ? lkT : null, lk_cao: d >= minL ? lkC : null });
    }
    return out;
  },
});


dash.calc('bcg', {
  title: 'Phân loại ASIN (Ngôi sao / Bò sữa / Câu hỏi / Con chó)',
  description: 'Theo cửa sổ và các ngưỡng đang chọn; dự báo orders còn lại lấy từ các mẫu 2025 khớp đường nhất (không dùng chính ASIN đó năm trước).',
  inputs: ['asin_ngay', 'san_pham', 'mo_hinh', 'khop'],
  fn: (asin_ngay, san_pham, mo_hinh, khop) => {
    const p = dash.params();
    const acc = p.acc ?? '630PM';
    const W = Math.max(3, Number(p.cua_so ?? 7));
    const top = Number(p.top_pct ?? 20), tangN = Number(p.tang_nguong ?? 1);
    const tacosMax = Number(p.tacos_max ?? 30) / 100, marginMin = Number(p.margin_min ?? 0) / 100, umin = Number(p.units_min ?? 3);
    const day = (s, k) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
    const M = {};
    /* "Toàn bộ store" không có số theo mẫu → phân nhóm các mẫu quản lý như "Tất cả" */
    for (const r of mo_hinh) if (acc === 'Tất cả' || acc === 'Toàn bộ store' ? r.acc !== 'Toàn bộ store' : r.acc === acc) M[r.acc] = r;
    const ten = new Map(san_pham.map((r) => [r.acc + '|' + r.asin, r]));
    const KH = new Map(khop.map((r) => [r.acc + '|' + r.asin, r]));
    const g = new Map(), tong = {};
    for (const r of asin_ngay) {
      const mh = M[r.acc];
      if (!mh || r.nam !== '2026') continue;
      const d = r.ngay_khop, L = mh.ngay_cuoi;
      const k = r.acc + '|' + r.asin;
      const o = g.get(k) ?? { acc: r.acc, asin: r.asin, units: 0, sales: 0, ads: 0, lai: 0, sales_lai: 0, units_truoc: 0 };
      const t = (tong[r.acc] ??= { u: 0, u0: 0 });
      if (d > day(L, -W) && d <= L) {
        o.units += Number(r.units); o.sales += Number(r.sales); o.ads += Number(r.ads); t.u += Number(r.units);
        if (d.slice(8) !== '01') { o.lai += Number(r.loi_nhuan); o.sales_lai += Number(r.sales); }
      } else if (d > day(L, -2 * W) && d <= day(L, -W)) {
        o.units_truoc += Number(r.units); t.u0 += Number(r.units);
      } else continue;
      g.set(k, o);
    }
    const rows = [...g.values()].filter((o) => o.units > 0 || o.units_truoc > 0);
    const tongSales = rows.reduce((s, o) => s + o.sales, 0);
    const du = rows.filter((o) => o.units >= umin).sort((a, b) => b.sales - a.sales);
    const k = Math.max(1, Math.ceil(du.length * top / 100));
    const lon = new Set(du.slice(0, k).map((o) => o.acc + '|' + o.asin));
    return rows.map((o) => {
      const t = tong[o.acc], accG = t.u0 > 0 ? t.u / t.u0 : null;
      const moi = o.units_truoc === 0 && o.units > 0;
      const tang = !moi && o.units_truoc > 0 && accG ? (o.units / o.units_truoc) / accG : null;
      const tacos = o.sales > 0 ? o.ads / o.sales : null;
      const bien = o.sales_lai > 0 ? o.lai / o.sales_lai : null;
      const isLon = lon.has(o.acc + '|' + o.asin);
      const dangTang = moi || (tang != null && tang >= tangN);
      const laiOn = tacos != null && tacos <= tacosMax && (bien == null || bien >= marginMin);
      let nhom;
      if (o.units < umin) nhom = 'Chưa đủ số';
      else if (isLon) nhom = laiOn ? (dangTang ? 'Ngôi sao' : 'Bò sữa') : 'Câu hỏi';
      else nhom = dangTang ? 'Câu hỏi' : 'Con chó';
      const sp = ten.get(o.acc + '|' + o.asin) ?? {};
      const kh = KH.get(o.acc + '|' + o.asin);
      return {
        acc: o.acc, asin: o.asin, sku: sp.sku ?? '', ten: sp.ten ?? '', nhom, quy_mo_lon: isLon, moi,
        units: o.units, units_truoc: o.units_truoc, sales: Math.round(o.sales * 100) / 100, ads: Math.round(o.ads * 100) / 100,
        ty_trong: tongSales ? o.sales / tongSales : 0, tang_tuong_doi: tang, tacos, bien_lai: bien,
        khop_1: kh?.khop_1 ?? '', do_lech: kh?.lech_1 ?? null, du_bao_units: kh?.du_bao_units ?? null, du_bao_thap: kh?.du_bao_thap ?? null, du_bao_cao: kh?.du_bao_cao ?? null,
      };
    }).sort((a, b) => b.sales - a.sales);
  },
});

dash.calc('bcg_dem', {
  title: 'Đếm theo nhóm',
  description: 'Số ASIN, sale, orders trong cửa sổ và dự báo orders còn lại theo từng nhóm.',
  inputs: ['bcg'],
  fn: (bcg) => ['Ngôi sao', 'Bò sữa', 'Câu hỏi', 'Con chó', 'Chưa đủ số'].map((nhom) => {
    const r = bcg.filter((o) => o.nhom === nhom);
    return { nhom, so_asin: r.length, sales: r.reduce((s, o) => s + o.sales, 0), units: r.reduce((s, o) => s + o.units, 0), du_bao_units: r.reduce((s, o) => s + (o.du_bao_units ?? 0), 0) };
  }),
});

/* ---------- Trợ giúp vẽ ---------- */
const NB = window.NB = (() => {
  const parse = d3.utcParse('%Y-%m-%d');
  const fD = d3.utcFormat('%d/%m');
  const ok = (v) => v != null && isFinite(v);
  const fUSD = (v) => (ok(v) ? d3.format('$,.0f')(v) : '—');
  const fN = (v) => (ok(v) ? d3.format(',.0f')(v) : '—');
  const fP = (v) => (ok(v) ? d3.format('.0%')(v) : '—');
  const fPs = (v) => (ok(v) ? (v >= 0 ? '+' : '') + d3.format('.0%')(v) : '—');
  const fX = (v) => (ok(v) ? d3.format('.2~f')(v) + '×' : '—');
  const P = () => { const p = dash.params(); return { acc: p.acc ?? '630PM', m: p.do_do === 'units' ? 'units' : 'sales' }; };
  const fM = () => (P().m === 'units' ? fN : fUSD);
  const tick = () => (P().m === 'units' ? d3.format('~s') : (v) => '$' + d3.format('~s')(v));
  const C = (i) => dash.colors[i % dash.colors.length];
  const MUTED = 'var(--cds-chart-muted)';
  function state(el, d, msg) {
    if (d.status === 'loading') { el.replaceChildren(); el.classList.add('dash-skeleton'); return; }
    el.classList.remove('dash-skeleton');
    const p = document.createElement('p'); p.className = 'nb-empty';
    p.textContent = d.status === 'error' ? 'Không tải được số liệu cho biểu đồ này.' : (msg || 'Chưa có số.');
    el.replaceChildren(p);
  }
  function chart(el, { height = 260, x0, x1, yMax, yFmt, label, yMin = 0, mr: mrRieng, ml: mlRieng }) {
    el.classList.remove('dash-skeleton');
    el.replaceChildren();
    const W = Math.max(280, el.clientWidth || 600);
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('height', height).attr('viewBox', `0 0 ${W} ${height}`).attr('role', 'img').attr('aria-label', label);
    const y = d3.scaleLinear().domain([yMin, yMax || 1]).nice().range([height - 24, 8]);
    const ticks = y.ticks(5);
    const tmp = svg.append('g').attr('class', 'nb-axis');
    let mw = 0;
    for (const t of ticks) mw = Math.max(mw, tmp.append('text').text(yFmt(t)).node().getComputedTextLength());
    tmp.remove();
    const ml = mlRieng ?? Math.ceil(mw) + 10, mr = mrRieng ?? 10;
    const x = d3.scaleUtc().domain([x0, x1]).range([ml, W - mr]);
    svg.append('g').attr('class', 'nb-grid').selectAll('line').data(ticks).join('line').attr('x1', ml).attr('x2', W - mr).attr('y1', y).attr('y2', y);
    const ax = svg.append('g').attr('class', 'nb-axis');
    ax.selectAll('text.y').data(ticks).join('text').attr('class', 'y').attr('x', ml - 6).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text(yFmt);
    const step = Math.max(1, Math.ceil(d3.utcDay.count(x0, x1) / Math.max(2, Math.floor((W - ml) / 56))));
    const xt = d3.utcDay.range(x0, x1, step);
    const slot = x(d3.utcDay.offset(x0, 1)) - x(x0);
    ax.selectAll('text.x').data(xt).join('text').attr('class', 'x').attr('x', (t) => x(t) + slot / 2).attr('y', height - 6).attr('text-anchor', 'middle').text(fD);
    return { svg, x, y, W, H: height, ml, mr, slot, bw: Math.max(1, slot * 0.72), off: slot * 0.36 };
  }
  function tip(el) { const t = document.createElement('div'); t.className = 'nb-tip'; t.hidden = true; el.appendChild(t); return t; }
  function showTip(el, t, x, y, lines) {
    t.replaceChildren(...lines.filter(Boolean).map(([k, v, c, cls]) => {
      const r = document.createElement('div'); r.className = 'nb-tip-row';
      if (c) { const s = document.createElement('span'); s.className = 'nb-sw' + (cls ? ' ' + cls : ''); s.style.background = c; s.style.color = c; r.append(s); }
      const a = document.createElement('span'); a.textContent = k; r.append(a);
      if (v != null) { const b = document.createElement('b'); b.textContent = v; r.append(b); }
      return r;
    }));
    t.hidden = false;
    const w = el.clientWidth, tw = t.offsetWidth, th = t.offsetHeight;
    t.style.left = (x + 14 + tw > w ? Math.max(0, x - 14 - tw) : x + 14) + 'px';
    t.style.top = Math.max(0, Math.min(el.clientHeight - th, y - th / 2)) + 'px';
  }
  function hover(el, c, R, lines) {
    const t = tip(el);
    const guide = c.svg.append('line').attr('class', 'nb-guide').attr('y1', 8).attr('y2', c.H - 24).style('opacity', 0);
    c.svg.append('rect').attr('x', c.ml).attr('y', 0).attr('width', c.W - c.ml - c.mr).attr('height', c.H).style('fill', 'transparent')
      .on('pointermove', (ev) => {
        const [mx, my] = d3.pointer(ev, c.svg.node());
        const dd = d3.utcDay.floor(c.x.invert(mx));
        const r = R.find((q) => +q.t === +dd);
        if (!r) { t.hidden = true; guide.style('opacity', 0); return; }
        const gx = c.x(r.t) + c.off;
        guide.attr('x1', gx).attr('x2', gx).style('opacity', 1);
        showTip(el, t, gx, my, lines(r));
      })
      .on('pointerleave', () => { t.hidden = true; guide.style('opacity', 0); });
  }
  const fDL = d3.utcFormat('%a %d/%m/%Y');
  return { parse, fD, fDL, fUSD, fN, fP, fPs, fX, fM, tick, P, C, MUTED, state, chart, tip, showTip, hover };
})();

/* ---------- Bộ lọc ---------- */
const FIELDS = [
  ['f-acc', 'acc', (v) => v], ['f-do', 'do_do', (v) => v], ['f-cua-so', 'cua_so', Number],
  ['f-top', 'top_pct', Number], ['f-tang', 'tang_nguong', Number], ['f-tacos', 'tacos_max', Number],
  ['f-margin', 'margin_min', Number], ['f-umin', 'units_min', Number],
  ['f-so-ngay-khop', 'so_ngay_khop', Number], ['f-so-mau', 'so_mau', Number], ['f-tin-cay', 'tin_cay', Number],
];
function syncFields() {
  const p = dash.params();
  for (const [id, k] of FIELDS) {
    for (const el of document.querySelectorAll('#' + id)) {
      if (document.activeElement === el) continue;
      if (p[k] != null) el.value = String(p[k]);
    }
  }
  for (const b of document.querySelectorAll('.nb-group')) b.classList.toggle('on', (p.nhom ?? '') === b.dataset.nhom);
  for (const b of document.querySelectorAll('.nb-group')) b.setAttribute('aria-pressed', String((p.nhom ?? '') === b.dataset.nhom));
  for (const s of document.querySelectorAll('.nb-sw[data-c]')) {
    const c = s.dataset.c;
    const col = c === 'muted' ? NB.MUTED : NB.C(parseInt(c, 10) || 0);
    if (s.classList.contains('dash')) s.style.color = col; else s.style.background = col;
  }
}
for (const [id, k, conv] of FIELDS) {
  for (const el of document.querySelectorAll('#' + id)) {
    el.addEventListener('change', () => {
      if (el.tagName === 'INPUT' && !(el.value !== '' && el.validity.valid)) return;
      dash.setParams({ [k]: conv(el.value) });
    });
  }
}
for (const b of document.querySelectorAll('.nb-group')) {
  b.addEventListener('click', () => {
    const cur = dash.params().nhom ?? '';
    dash.setParams({ nhom: cur === b.dataset.nhom ? '' : b.dataset.nhom });
  });
}
dash.onData(syncFields);

/* ---------- Câu tóm tắt và thẻ số ---------- */
const TK = () => { const d = dash.data('tong_ket'); return d.status === 'ok' && d.data && d.data[0] ? d.data[0] : null; };
const dateVN = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
const put = (name, f) => dash.draw(name, (el) => { const r = TK(); el.textContent = r ? f(r) : '—'; });
put('tk-acc', (r) => (r.acc === 'Tất cả' ? 'Tất cả account' : r.acc));
put('tk-do', (r) => (r.do_do === 'units' ? 'orders' : 'sale'));
put('tk-da-ban', (r) => NB.fM()(r.da_ban));
put('tk-den', (r) => dateVN(r.den));
put('tk-het', (r) => dateVN(r.het));
put('tk-tang', (r) => NB.fPs(r.tang));
put('tk-cung-ky', (r) => (r.cung_ky == null ? 'chưa có số' : NB.fM()(r.cung_ky)));
put('tk-con-lai', (r) => NB.fM()(r.con_lai));
put('tk-thap', (r) => NB.fM()(r.con_lai_thap));
put('tk-cao', (r) => NB.fM()(r.con_lai_cao));
put('tk-ca-mua', (r) => NB.fM()(r.ca_mua));
put('tk-ads', (r) => NB.fUSD(r.ads));
put('tk-tacos', (r) => NB.fP(r.tacos));
put('tk-ty-le', (r) => (r.ty_le == null ? 'theo từng acc' : NB.fX(r.ty_le)));
dash.draw('tk-chon', (el) => {
  const r = TK();
  const co = !!(r && r.tang != null);
  for (const s of document.querySelectorAll('.cau-co')) s.hidden = !co;
  for (const s of document.querySelectorAll('.cau-khong')) s.hidden = co || !r;
});

/* ---------- Biểu đồ sale theo ngày ---------- */
dash.draw('c-sale', (el) => {
  const d = dash.data('du_bao');
  if (d.status !== 'ok' || !d.data?.length) return NB.state(el, d);
  const R = d.data.map((r) => ({ ...r, t: NB.parse(r.ngay) }));
  const f = NB.fM();
  const yMax = d3.max(R, (r) => Math.max(r.thuc ?? 0, r.cao ?? 0, r.nam_truoc ?? 0));
  const c = NB.chart(el, { x0: R[0].t, x1: d3.utcDay.offset(R.at(-1).t, 1), yMax, yFmt: NB.tick(), label: 'Sale theo ngày năm 2026 so với 2025 và dự báo đến cuối mùa' });
  const col = NB.C(0);
  c.svg.append('g').selectAll('rect').data(R.filter((r) => r.thuc != null)).join('rect')
    .attr('x', (r) => c.x(r.t) + (c.slot - c.bw) / 2).attr('width', c.bw).attr('y', (r) => c.y(r.thuc)).attr('height', (r) => c.y(0) - c.y(r.thuc)).style('fill', col);
  const F = R.filter((r) => r.co_so != null);
  const cx = (r) => c.x(r.t) + c.slot / 2;
  c.off = c.slot / 2;
  if (F.length) {
    c.svg.append('path').datum(F).attr('d', d3.area().x(cx).y0((r) => c.y(r.thap)).y1((r) => c.y(r.cao))).style('fill', col).style('opacity', 0.16);
    c.svg.append('path').datum(F).attr('d', d3.line().x(cx).y((r) => c.y(r.co_so))).style('fill', 'none').style('stroke', col).style('stroke-width', 3.2).style('stroke-dasharray', '7 4');
  }
  const N = R.filter((r) => r.nam_truoc != null);
  if (N.length) c.svg.append('path').datum(N).attr('d', d3.line().x(cx).y((r) => c.y(r.nam_truoc))).style('fill', 'none').style('stroke', NB.MUTED).style('stroke-width', 1.3).style('opacity', 0.4);
  NB.hover(el, c, R, (r) => [
    [NB.fDL(r.t)],
    r.thuc != null ? ['2026 thực tế', f(r.thuc), col] : ['2026 dự báo', f(r.co_so), col, 'dash'],
    r.thuc == null ? ['Khoảng', f(r.thap) + ' – ' + f(r.cao)] : null,
    r.nam_truoc != null ? ['2025 cùng thứ', f(r.nam_truoc), NB.MUTED] : null,
    r.thuc != null && r.nam_truoc ? ['Năm nay ÷ năm trước', NB.fX((r.thuc_co_nam_truoc ?? r.thuc) / r.nam_truoc)] : null,
    r.thieu ? ['Thiếu file: ' + r.thieu] : null,
  ]);
});

/* ---------- Lũy kế ---------- */
dash.draw('c-luy-ke', (el) => {
  const d = dash.data('du_bao');
  if (d.status !== 'ok' || !d.data?.length) return NB.state(el, d);
  const R = d.data.map((r) => ({ ...r, t: NB.parse(r.ngay) }));
  const f = NB.fM();
  const yMax = d3.max(R, (r) => Math.max(r.lk_cao ?? 0, r.lk_nam_truoc ?? 0));
  const c = NB.chart(el, { x0: R[0].t, x1: d3.utcDay.offset(R.at(-1).t, 1), yMax, yFmt: NB.tick(), label: 'Sale cộng dồn mùa 2026 so với 2025, kèm dự báo' });
  const col = NB.C(0);
  c.off = c.slot / 2;
  const cx = (r) => c.x(r.t) + c.slot / 2;
  const T = R.filter((r) => r.lk_thuc != null);
  const lastT = T.at(-1);
  const F = R.filter((r) => r.thuc == null);
  if (F.length && lastT) {
    const FF = [{ ...lastT, lk_thap: lastT.lk_thuc, lk_cao: lastT.lk_thuc, lk_co_so: lastT.lk_thuc }, ...F];
    c.svg.append('path').datum(FF).attr('d', d3.area().x(cx).y0((r) => c.y(r.lk_thap)).y1((r) => c.y(r.lk_cao))).style('fill', col).style('opacity', 0.16);
    c.svg.append('path').datum(FF).attr('d', d3.line().x(cx).y((r) => c.y(r.lk_co_so))).style('fill', 'none').style('stroke', col).style('stroke-width', 3.2).style('stroke-dasharray', '7 4');
  }
  const N = R.filter((r) => r.lk_nam_truoc != null);
  if (N.length) c.svg.append('path').datum(N).attr('d', d3.line().x(cx).y((r) => c.y(r.lk_nam_truoc))).style('fill', 'none').style('stroke', NB.MUTED).style('stroke-width', 1.3).style('opacity', 0.4);
  c.svg.append('path').datum(T).attr('d', d3.line().x(cx).y((r) => c.y(r.lk_thuc))).style('fill', 'none').style('stroke', col).style('stroke-width', 2.5);
  const lbl = (r, v, txt, color) => c.svg.append('text').attr('class', 'nb-axis-t').attr('x', cx(r)).attr('y', c.y(v) - 8).attr('text-anchor', 'end').style('fill', color).text(txt);
  if (lastT) lbl(lastT, lastT.lk_thuc, f(lastT.lk_thuc), 'var(--color-fg)');
  if (F.length) lbl(F.at(-1), F.at(-1).lk_co_so, f(F.at(-1).lk_co_so), 'var(--color-fg)');
  NB.hover(el, c, R, (r) => [
    [NB.fDL(r.t)],
    r.lk_thuc != null ? ['Cộng dồn 2026', f(r.lk_thuc), col] : ['Cộng dồn dự báo', f(r.lk_co_so), col, 'dash'],
    r.lk_thuc == null ? ['Khoảng', f(r.lk_thap) + ' – ' + f(r.lk_cao)] : null,
    r.lk_nam_truoc != null ? ['Cộng dồn 2025', f(r.lk_nam_truoc), NB.MUTED] : null,
  ]);
});

/* ---------- Ads spend ---------- */
dash.draw('c-ads', (el) => {
  const d = dash.data('chuoi_ngay');
  if (d.status !== 'ok' || !d.data?.length) return NB.state(el, d);
  const R = d.data.map((r) => ({ ...r, t: NB.parse(r.ngay) })).filter((r) => r.t >= NB.parse('2026-11-01'));
  const keys = ['ads_sp', 'ads_sd', 'ads_sb'];
  const yMax = d3.max(R, (r) => Math.max(keys.reduce((s, k) => s + (r[k] ?? 0), 0), r.ads_nam_truoc ?? 0));
  const c = NB.chart(el, { x0: R[0].t, x1: d3.utcDay.offset(R.at(-1).t, 1), yMax, yFmt: (v) => '$' + d3.format('~s')(v), label: 'Ads spend theo ngày năm 2026, tách theo loại quảng cáo, so với 2025' });
  c.off = c.slot / 2;
  const S = d3.stack().keys(keys).value((r, k) => r[k] ?? 0)(R.filter((r) => r.ads != null));
  c.svg.append('g').selectAll('g').data(S).join('g').style('fill', (_, i) => NB.C(i))
    .selectAll('rect').data((s) => s).join('rect')
    .attr('x', (p) => c.x(p.data.t) + (c.slot - c.bw) / 2).attr('width', c.bw).attr('y', (p) => c.y(p[1])).attr('height', (p) => Math.max(0, c.y(p[0]) - c.y(p[1])));
  const N = R.filter((r) => r.ads_nam_truoc != null);
  if (N.length) c.svg.append('path').datum(N).attr('d', d3.line().x((r) => c.x(r.t) + c.slot / 2).y((r) => c.y(r.ads_nam_truoc))).style('fill', 'none').style('stroke', NB.MUTED).style('stroke-width', 1.3).style('opacity', 0.4);
  NB.hover(el, c, R, (r) => [
    [NB.fDL(r.t)],
    r.ads != null ? ['Tổng spend 2026', NB.fUSD(r.ads)] : null,
    r.ads != null ? ['Sponsored Products', NB.fUSD(r.ads_sp), NB.C(0)] : null,
    r.ads != null ? ['Sponsored Display', NB.fUSD(r.ads_sd), NB.C(1)] : null,
    r.ads != null ? ['Sponsored Brands', NB.fUSD(r.ads_sb), NB.C(2)] : null,
    r.ads_nam_truoc != null ? ['Spend 2025 cùng thứ', NB.fUSD(r.ads_nam_truoc), NB.MUTED] : null,
  ]);
});

dash.draw('c-tacos', (el) => {
  const d = dash.data('chuoi_ngay');
  if (d.status !== 'ok' || !d.data?.length) return NB.state(el, d);
  const R = d.data.map((r) => ({ ...r, t: NB.parse(r.ngay) })).filter((r) => r.t >= NB.parse('2026-11-01'));
  const vals = R.flatMap((r) => [r.tacos, r.tacos_nam_truoc]).filter((v) => v != null && isFinite(v));
  const yMax = Math.min(1.5, d3.max(vals) ?? 0.3);
  const c = NB.chart(el, { height: 180, x0: R[0].t, x1: d3.utcDay.offset(R.at(-1).t, 1), yMax, yFmt: d3.format('.0%'), label: 'TACoS theo ngày năm 2026 so với 2025' });
  c.off = c.slot / 2;
  const cx = (r) => c.x(r.t) + c.slot / 2;
  const cl = (v) => c.y(Math.min(v, c.y.domain()[1]));
  const lim = Number(dash.params().tacos_max ?? 30) / 100;
  if (lim <= c.y.domain()[1]) {
    c.svg.append('line').attr('class', 'nb-ref').attr('x1', c.ml).attr('x2', c.W - c.mr).attr('y1', c.y(lim)).attr('y2', c.y(lim));
    c.svg.append('text').attr('class', 'nb-axis-t').attr('x', c.W - c.mr).attr('y', c.y(lim) - 4).attr('text-anchor', 'end').text('Trần TACoS ' + d3.format('.0%')(lim));
  }
  const N = R.filter((r) => r.tacos_nam_truoc != null);
  if (N.length) c.svg.append('path').datum(N).attr('d', d3.line().x(cx).y((r) => cl(r.tacos_nam_truoc))).style('fill', 'none').style('stroke', NB.MUTED).style('stroke-width', 1.3).style('opacity', 0.4);
  const T = R.filter((r) => r.tacos != null);
  c.svg.append('path').datum(T).attr('d', d3.line().x(cx).y((r) => cl(r.tacos))).style('fill', 'none').style('stroke', NB.C(0)).style('stroke-width', 2);
  c.svg.append('g').selectAll('circle').data(T.slice(-1)).join('circle').attr('cx', cx).attr('cy', (r) => cl(r.tacos)).attr('r', 3.5).style('fill', NB.C(0));
  NB.hover(el, c, R, (r) => [
    [NB.fDL(r.t)],
    r.tacos != null ? ['TACoS 2026', NB.fP(r.tacos), NB.C(0)] : null,
    r.tacos_nam_truoc != null ? ['TACoS 2025 cùng thứ', NB.fP(r.tacos_nam_truoc), NB.MUTED] : null,
  ]);
});

/* ---------- Nhóm BCG ---------- */
const NHOM_MAU = { 'Ngôi sao': () => 'var(--cds-chart-1, #3b82f6)', 'Bò sữa': () => 'var(--color-ok)', 'Câu hỏi': () => 'var(--color-warn)', 'Con chó': () => 'var(--color-bad)' };
const NHOM_CLS = { 'Ngôi sao': 'sao', 'Bò sữa': 'bo', 'Câu hỏi': 'hoi', 'Con chó': 'cho', 'Chưa đủ số': 'it' };
const demRow = (nhom) => { const d = dash.data('bcg_dem'); return d.status === 'ok' ? (d.data || []).find((r) => r.nhom === nhom) : null; };
dash.draw('dem', (el) => { const w = new URLSearchParams(el.dataset.where || ''); const r = demRow(w.get('nhom')); el.textContent = r ? NB.fN(r.so_asin) : '—'; });
dash.draw('dem-db', (el) => { const w = new URLSearchParams(el.dataset.where || ''); const r = demRow(w.get('nhom')); el.textContent = r ? NB.fN(r.du_bao_units) : '—'; });

dash.draw('c-bcg', (el) => {
  const d = dash.data('bcg');
  if (d.status !== 'ok') return NB.state(el, d);
  const p = dash.params();
  const nhomLoc = p.nhom ?? '';
  const R = (d.data || []).filter((r) => r.nhom !== 'Chưa đủ số' && r.ty_trong > 0 && (!nhomLoc || r.nhom === nhomLoc));
  if (!R.length) return NB.state(el, d, 'Không có ASIN nào trong nhóm này với các ngưỡng đang chọn.');
  el.classList.remove('dash-skeleton');
  el.replaceChildren();
  const W = Math.max(280, el.clientWidth || 600), H = 380;
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Ma trận phân loại ASIN theo tỷ trọng sale và tốc độ tăng');
  const YMIN = 0.2, YMAX = 5;
  const yv = (r) => (r.moi ? YMAX : Math.max(YMIN, Math.min(YMAX, r.tang_tuong_doi ?? YMIN)));
  const y = d3.scaleLog().domain([YMIN, YMAX]).range([H - 30, 12]);
  const yt = [0.25, 0.5, 1, 2, 4];
  const tmp = svg.append('g').attr('class', 'nb-axis'); let mw = 0;
  for (const t of yt) mw = Math.max(mw, tmp.append('text').text(NB.fX(t)).node().getComputedTextLength());
  tmp.remove();
  const ml = Math.ceil(mw) + 12, mr = 14;
  const xs = d3.extent(R, (r) => r.ty_trong);
  const x = d3.scaleLog().domain([Math.max(1e-5, xs[0] * 0.8), Math.max(xs[1] * 1.25, xs[0] * 2)]).range([ml, W - mr]);
  const rr = d3.scaleSqrt().domain([0, d3.max(R, (r) => r.ads) || 1]).range([2.5, 14]);
  svg.append('g').attr('class', 'nb-grid').selectAll('line').data(yt).join('line').attr('x1', ml).attr('x2', W - mr).attr('y1', y).attr('y2', y);
  const ax = svg.append('g').attr('class', 'nb-axis');
  ax.selectAll('text.y').data(yt).join('text').attr('x', ml - 6).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text(NB.fX);
  const xt = x.ticks(4).filter((v, i, a) => a.length < 6 || [1, 2, 5].includes(Math.round(v / 10 ** Math.floor(Math.log10(v)))));
  ax.selectAll('text.x').data(xt).join('text').attr('x', x).attr('y', H - 10).attr('text-anchor', 'middle').text(d3.format('.1~%'));
  const tang = Number(p.tang_nguong ?? 1);
  if (tang >= YMIN && tang <= YMAX) svg.append('line').attr('class', 'nb-ref').attr('x1', ml).attr('x2', W - mr).attr('y1', y(tang)).attr('y2', y(tang));
  const all = (d.data || []).filter((r) => r.quy_mo_lon);
  const bien = d3.min(all, (r) => r.ty_trong);
  if (bien && bien >= x.domain()[0] && bien <= x.domain()[1]) svg.append('line').attr('class', 'nb-ref').attr('x1', x(bien)).attr('x2', x(bien)).attr('y1', 12).attr('y2', H - 30);
  const T = NB.tip(el);
  const pts = svg.append('g').selectAll('circle').data([...R].sort((a, b) => b.ads - a.ads)).join('circle')
    .attr('cx', (r) => x(Math.max(x.domain()[0], r.ty_trong))).attr('cy', (r) => y(yv(r))).attr('r', (r) => rr(r.ads))
    .style('fill', (r) => NHOM_MAU[r.nhom]()).style('fill-opacity', 0.55).style('stroke', (r) => NHOM_MAU[r.nhom]()).style('stroke-width', 1);
  pts.on('pointerenter', (ev, r) => {
    const [mx, my] = d3.pointer(ev, el);
    NB.showTip(el, T, mx, my, [
      [r.asin + (r.acc ? ' · ' + r.acc : '')],
      [r.ten ? r.ten.slice(0, 60) : r.sku],
      ['Nhóm', r.nhom, NHOM_MAU[r.nhom]()],
      ['Sale', NB.fUSD(r.sales)], ['Orders (trước → nay)', NB.fN(r.units_truoc) + ' → ' + NB.fN(r.units)],
      ['Tăng so với acc', r.moi ? 'mới có orders' : NB.fX(r.tang_tuong_doi)], ['TACoS', NB.fP(r.tacos)], ['Biên lãi', NB.fP(r.bien_lai)],
      ['Dự báo orders còn lại', NB.fN(r.du_bao_units)],
    ]);
  }).on('pointerleave', () => { T.hidden = true; });
});

/* Bảng mẫu (gộp 2 bảng cũ): mọi mẫu quản lý, có ảnh, mã, lọc kiểu Excel, bấm dòng để xem khớp đường */
const DB = { sap: { f: 'ca_mua', chieu: -1 }, loc: {} };
const DB_COT = [
  ['anh', 'Ảnh', 'anh'], ['ma', 'Mã', 's'], ['asin', 'ASIN', 's'], ['acc', 'Acc', 's'], ['nhom', 'Nhóm', 'nhom'],
  ['units_cs', 'Orders (cửa sổ)', 'n'], ['sales_cs', 'Sale (cửa sổ)', 'usd'], ['tang_tuong_doi', 'Tăng so với acc', 'x'],
  ['tacos_cs', 'TACoS', 'p'], ['bien_lai', 'Biên lãi', 'p'], ['da_ban', 'Đã bán (mùa)', 'n'],
  ['khop_1', 'Khớp nhất (2025)', 's'], ['do_lech', 'Độ lệch', 'n2'],
  ['du_bao_units', 'Dự báo units đến 24/12 (theo đường)', 'n'], ['du_bao_thap', 'Thấp', 'n'], ['du_bao_cao', 'Cao', 'n'],
  ['du_bao_tay', 'Dự báo chỉnh tay', 'tay'], ['ca_mua', 'Cả mùa', 'n'],
  ['hang_dau', 'Hàng ban đầu', 'n'], ['di_hang', 'Đã đi thêm', 'n'], ['ton', 'Hàng còn lại theo KH', 'n'], ['ngay_du_ban', 'Đủ bán (ngày, theo tốc độ 7 ngày)', 'n'],
  ['chenh', 'Còn lại KH − dự báo', 'n'], ['ket_luan', 'Kết luận', 'kl'], ['ton_tt', 'Tồn thực tế (tham khảo)', 'n'],
];
const DB_SO = (k) => ['n', 'n2', 'usd', 'p', 'x', 'tay'].includes(k);
const dbNhan = (r, f) => (r[f] == null || r[f] === '' ? '(Trống)' : String(r[f]));
function dbQua(r, boQua) {
  const loc = dash.params().nhom ?? '';
  if (loc && r.nhom !== loc) return false;
  for (const [f, l] of Object.entries(DB.loc)) {
    if (f === boQua) continue;
    const c = DB_COT.find((x) => x[0] === f);
    if (l.vals && !l.vals.has(dbNhan(r, f))) return false;
    if (l.dk && !LOCX.dungDk(r[f], l.dk, c?.[2] === 'p')) return false;
  }
  return true;
}
function dbDong() {
  const d = dash.data('theo_doi');
  if (d.status !== 'ok') return null;
  const f = DB.sap.f;
  return d.data.filter((r) => dbQua(r)).sort((a, b) => {
    const x = a[f], y = b[f];
    if ((x == null || x === '') && (y == null || y === '')) return 0;
    if (x == null || x === '') return 1;
    if (y == null || y === '') return -1;
    return (typeof x === 'string' ? x.localeCompare(y, 'vi') : x - y) * DB.sap.chieu;
  });
}
const dbVeLai = () => { for (const n of ['db-head', 'bang', 'bang-note', 'dbt-head', 'dbt-bang', 'dbt-ngay', 'dbt-chinh-xac']) dash.draw(n); };
dash.draw('db-head', (thead) => {
  const tr = document.createElement('tr');
  for (const [f, t, kieu] of DB_COT) {
    const th = document.createElement('th');
    if (!DB_SO(kieu)) th.className = 'trai';
    const o = document.createElement('span'); o.className = 'nb-th';
    const b = document.createElement('button'); b.type = 'button'; b.className = 'nb-sap'; b.textContent = t + (DB.sap.f === f ? (DB.sap.chieu < 0 ? ' ↓' : ' ↑') : '');
    if (f !== 'anh') b.addEventListener('click', () => { DB.sap = { f, chieu: DB.sap.f === f ? -DB.sap.chieu : -1 }; dbVeLai(); });
    o.append(b);
    if (f !== 'anh') {
      const bat = !!DB.loc[f];
      const fb = document.createElement('button'); fb.type = 'button'; fb.className = 'nb-loc-nut' + (bat ? ' bat' : ''); fb.textContent = bat ? '▼' : '▾'; fb.setAttribute('aria-label', 'Lọc cột ' + t);
      fb.addEventListener('click', (e) => {
        e.stopPropagation();
        const d = dash.data('theo_doi'); if (d.status !== 'ok') return;
        const dem = new Map();
        for (const r of d.data) if (dbQua(r, f)) { const k = dbNhan(r, f); dem.set(k, (dem.get(k) ?? 0) + 1); }
        LOCX.mo(fb, {
          id: 'db-' + f, tieuDe: t, so: DB_SO(kieu), phanTram: kieu === 'p', ds: [...dem.entries()], cu: DB.loc[f],
          fmt: kieu === 'usd' ? (k) => NB.fUSD(Number(k)) : kieu === 'p' ? (k) => NB.fP(Number(k)) : kieu === 'x' ? (k) => NB.fX(Number(k)) : kieu === 'n2' ? (k) => d3.format('.2f')(Number(k)) : null,
          apDung: (l) => { if (l) DB.loc[f] = l; else delete DB.loc[f]; dbVeLai(); },
          sap: (chieu) => { DB.sap = { f, chieu }; dbVeLai(); },
        });
      });
      o.append(fb);
    }
    th.append(o); tr.append(th);
  }
  thead.replaceChildren(tr);
});
dash.draw('bang', (tb) => {
  tb.replaceChildren();
  const R = dbDong();
  if (!R) return;
  const xemD = dash.data('xem_khop');
  const xem = xemD.status === 'ok' && xemD.data?.[0] ? xemD.data[0].acc + '|' + xemD.data[0].asin_nay : '';
  const tacosMax = Number(dash.params().tacos_max ?? 30) / 100, marginMin = Number(dash.params().margin_min ?? 0) / 100;
  for (const r of R) {
    const tr = document.createElement('tr');
    tr.dataset.key = encodeURIComponent(r.acc) + ',' + encodeURIComponent(r.asin);
    const td = (txt, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; if (txt != null) c.textContent = txt; tr.append(c); return c; };
    for (const [f, , kieu] of DB_COT) {
      const v = r[f];
      if (kieu === 'anh') {
        const c = td(null, 'db-anh');
        const src = (w) => (r.anh_v ? `/anh/${encodeURIComponent(r.acc)}/${r.asin}?v=${r.anh_v}` : r.anh ? (/^https?:/.test(r.anh) ? r.anh : `https://lh3.googleusercontent.com/d/${r.anh}=w${w}`) : '');
        if (src(120)) {
          const a = document.createElement('a'); a.href = src(900); a.target = '_blank'; a.rel = 'noopener'; a.title = 'Mở ảnh lớn';
          a.addEventListener('click', (e) => e.stopPropagation());
          const im = document.createElement('img'); im.src = src(120); im.loading = 'lazy'; im.alt = r.ma || r.asin; im.width = 52; im.height = 52;
          im.addEventListener('error', () => a.remove()); a.append(im); c.append(a);
        }
        continue;
      }
      if (kieu === 'nhom') { const c = td(null, 'trai'); const p = document.createElement('span'); p.className = 'nb-pill ' + (NHOM_CLS[v] || 'it'); p.textContent = v ?? '—'; c.append(p); continue; }
      if ((f === 'asin' || f === 'khop_1') && v) {
        /* Bấm ASIN để mở trang Amazon (không chọn dòng) */
        const c = td(null, 'trai'); const a = document.createElement('a'); a.className = 'nb-asin'; a.textContent = v;
        a.href = 'https://www.amazon.com/dp/' + v; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Mở trang Amazon';
        a.addEventListener('click', (e) => e.stopPropagation()); c.append(a); continue;
      }
      if (kieu === 's') { td(v || '—', 'trai'); continue; }
      if (kieu === 'kl') {
        const c = td(null, 'trai'); if (!v) { c.textContent = '—'; continue; }
        const p = document.createElement('span'); p.className = 'nb-pill ' + ({ 'Thiếu hàng': 'cho', 'Thừa hàng': 'hoi', 'Đủ hàng': 'bo' }[v] || 'it'); p.textContent = v; c.append(p);
        /* Số cái thiếu / thừa so với nhu cầu còn lại (làm tròn tới 10 cho dễ đặt hàng) */
        const lech = r.chenh ?? 0, tron = (x) => Math.round(Math.abs(x) / 10) * 10 || Math.abs(x);
        if (v !== 'Đủ hàng' && lech) { const s = document.createElement('small'); s.className = 'kl-so'; s.textContent = (lech < 0 ? 'thiếu ~' : 'thừa ~') + NB.fN(tron(lech)) + ' cái'; c.append(s); }
        p.title = `Nhu cầu còn lại ${NB.fN(r.du_bao_dung)} (${r.du_bao_tay != null ? 'chỉnh tay' : 'theo đường'}) · hàng còn lại theo KH ${NB.fN(r.ton)} (= ${r.hang_dau} ban đầu + ${NB.fN(r.di_hang)} đi thêm − ${NB.fN(r.da_ban)} đã bán) · chênh ${NB.fN(r.chenh)}`;
        continue;
      }
      if (kieu === 'tay') {
        const c = td(null, 'db-tay');
        const i = document.createElement('input'); i.type = 'number'; i.min = '0'; i.step = '1'; i.inputMode = 'numeric';
        i.value = v ?? ''; i.placeholder = r.du_bao_units != null ? String(r.du_bao_units) : '—';
        i.setAttribute('aria-label', 'Dự báo chỉnh tay ' + (r.ma || r.asin)); i.dataset.cap = 'sale.edit'; i.dataset.need = 'edit';
        const ls = r.lich_su_tay || [];
        i.title = ls.length ? 'Lịch sử chỉnh:\n' + ls.slice(-10).map((x) => `${x.luc.replace('T', ' ').slice(5, 16)} · ${x.so_luong ?? 'bỏ chỉnh'} (đường ${x.du_bao_mo_hinh ?? '—'}, tồn ${x.ton ?? '—'})${x.nguoi ? ' · ' + x.nguoi : ''}`).join('\n') : 'Gõ số units bạn dự kiến còn bán (để trống = dùng dự báo theo đường). Mỗi lần sửa được lưu lại lịch sử.';
        for (const ev of ['click', 'mousedown', 'keydown']) i.addEventListener(ev, (e) => e.stopPropagation());
        i.addEventListener('change', async () => {
          const moi = i.value.trim() === '' ? null : Math.max(0, Math.round(Number(i.value)));
          if (moi === (v ?? null)) return;
          try {
            await API.post('/api/du-bao/dieu-chinh', { acc: r.acc, asin: r.asin, so_luong: moi, du_bao_mo_hinh: r.du_bao_units, ton: r.ton });
            dash.data('du_bao_tay').data.push({ acc: r.acc, asin: r.asin, so_luong: moi, du_bao_mo_hinh: r.du_bao_units, ton: r.ton, ghi_chu: '', nguoi: '', luc: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19) });
            dash.setSources({}); thongBao(`Đã lưu dự báo ${r.ma || r.asin}: ${moi ?? 'bỏ chỉnh tay'}.`);
          } catch (e) { thongBao('Không lưu được: ' + e.message, true); i.value = v ?? ''; }
        });
        if (ls.length > 1) { const s = document.createElement('small'); s.textContent = `${ls.length} lần chỉnh`; c.append(i, s); } else c.append(i);
        continue;
      }
      if (f === 'tang_tuong_doi') { td(r.moi ? 'mới' : NB.fX(v)); continue; }
      const txt = v == null ? '—' : kieu === 'usd' ? NB.fUSD(v) : kieu === 'p' ? NB.fP(v) : kieu === 'n2' ? d3.format('.2f')(v) : NB.fN(v);
      const c = td(txt);
      if ((f === 'tacos_cs' && v != null && v > tacosMax) || (f === 'bien_lai' && v != null && v < marginMin) || (f === 'do_lech' && v != null && v > 1)) c.className = 'nb-bad';
    }
    if (r.khop_1) {
      tr.classList.add('nb-click'); tr.tabIndex = 0;
      if (r.acc + '|' + r.asin === xem) tr.classList.add('nb-sel');
      const pick = () => { dash.setParams({ asin_xem: r.acc + '|' + r.asin }); document.getElementById('khop-duong')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      tr.addEventListener('click', pick);
      tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') pick(); });
    }
    tb.append(tr);
  }
});
dash.draw('bang-note', (el) => {
  const R = dbDong();
  if (!R) { el.textContent = ''; return; }
  const loc = dash.params().nhom ?? '', n = Object.keys(DB.loc).length;
  const kl = { 'Thiếu hàng': 0, 'Đủ hàng': 0, 'Thừa hàng': 0 }; let canThem = 0;
  for (const r of R) { if (r.ket_luan) kl[r.ket_luan]++; if (r.chenh != null && r.chenh < 0) canThem -= r.chenh; }
  el.textContent = `${NB.fN(R.length)} mẫu` + (loc ? ` · nhóm ${loc}` : '') + (n ? ` · đang lọc ${n} cột (▼)` : '')
    + ` · Thiếu hàng ${kl['Thiếu hàng']} mẫu (thiếu tổng ${NB.fN(canThem)} cái so với dự báo) · Đủ hàng ${kl['Đủ hàng']} · Thừa hàng ${kl['Thừa hàng']}` + '. Bấm ▾ ở tiêu đề để lọc như Excel, bấm tên cột để sắp xếp, bấm một dòng để xem mẫu đó bám theo đường mẫu nào năm 2025.';
});

/* ---------- Khớp đường ---------- */
const KHOP_MAU = () => [NB.C(1), NB.C(2), NB.C(3)];
const tenSP = (acc, asin) => {
  const d = dash.data('san_pham');
  if (d.status !== 'ok') return '';
  const r = d.data.find((x) => x.asin === asin && (!acc || x.acc === acc)) ?? d.data.find((x) => x.asin === asin);
  return r ? (r.sku || r.ten || '') : '';
};
dash.draw('khop-legend', (el) => {
  const d = dash.data('xem_khop');
  el.replaceChildren();
  if (d.status !== 'ok' || !d.data?.length) return;
  const r0 = d.data[0];
  const item = (col, cls, label, name) => {
    const li = document.createElement('li');
    const sw = document.createElement('span'); sw.className = 'nb-sw ' + cls; if (cls.includes('dash')) sw.style.color = col; else sw.style.background = col;
    const t = document.createElement('span'); t.textContent = label + ' ';
    const n = document.createElement('span'); n.className = 'nb-legend-name'; n.textContent = name;
    li.append(sw, t, n); el.append(li);
  };
  item(NB.C(0), 'line', '2026 · ' + r0.asin_nay, tenSP(r0.acc, r0.asin_nay).slice(0, 40));
  item(NB.C(0), 'dash', 'Dự báo trung bình nhóm khớp', '');
  [r0.mau_1, r0.mau_2, r0.mau_3].forEach((a, i) => { if (a) item(KHOP_MAU()[i], 'line', '2025 · ' + a, tenSP('630PM', a).slice(0, 40)); });
});
function veKhop(el, kind) {
  const d = dash.data('xem_khop');
  if (d.status !== 'ok' || !d.data?.length) return NB.state(el, d, 'Chưa có mẫu nào có orders trong các ngày khớp.');
  const R = d.data.map((r) => ({ ...r, t: NB.parse(r.ngay) }));
  const nay = kind === 'don' ? 'don_nay' : 'spend_nay';
  const k = [1, 2, 3].map((i) => (kind === 'don' ? 'don_' : 'spend_') + i);
  const yMax = d3.max(R, (r) => Math.max(r[nay] ?? 0, ...k.map((f) => r[f] ?? 0), kind === 'don' ? r.du_bao ?? 0 : 0));
  const fmt = kind === 'don' ? NB.fN : NB.fUSD;
  const c = NB.chart(el, { height: kind === 'don' ? 260 : 180, x0: R[0].t, x1: d3.utcDay.offset(R.at(-1).t, 1), yMax, yFmt: kind === 'don' ? d3.format('~s') : (v) => '$' + d3.format('~s')(v), label: (kind === 'don' ? 'Orders' : 'Spend') + ' mỗi ngày của mẫu đang xem so với 3 mẫu 2025 khớp nhất' });
  c.off = c.slot / 2;
  const cx = (r) => c.x(r.t) + c.slot / 2;
  const W = R.filter((r) => r.trong_cua_so);
  if (W.length) c.svg.insert('rect', ':first-child').attr('x', c.x(W[0].t)).attr('y', 8).attr('width', c.x(d3.utcDay.offset(W.at(-1).t, 1)) - c.x(W[0].t)).attr('height', c.H - 32).style('fill', 'var(--color-panel)');
  const cols = KHOP_MAU();
  k.forEach((f, i) => {
    const S = R.filter((r) => r[f] != null);
    if (S.length) c.svg.append('path').datum(S).attr('d', d3.line().x(cx).y((r) => c.y(r[f]))).style('fill', 'none').style('stroke', cols[i]).style('stroke-width', 1.5).style('opacity', 0.85);
  });
  if (kind === 'don') {
    const F = R.filter((r) => r.du_bao != null);
    if (F.length) c.svg.append('path').datum(F).attr('d', d3.line().x(cx).y((r) => c.y(r.du_bao))).style('fill', 'none').style('stroke', NB.C(0)).style('stroke-width', 3.2).style('stroke-dasharray', '7 4');
  }
  const T = R.filter((r) => r[nay] != null);
  c.svg.append('path').datum(T).attr('d', d3.line().x(cx).y((r) => c.y(r[nay]))).style('fill', 'none').style('stroke', NB.C(0)).style('stroke-width', 2.5);
  const r0 = R[0];
  NB.hover(el, c, R, (r) => [
    [NB.fDL(r.t)],
    r[nay] != null ? ['2026 · ' + r0.asin_nay, fmt(r[nay]), NB.C(0)] : null,
    kind === 'don' && r.du_bao != null ? ['Dự báo', NB.fN(r.du_bao), NB.C(0), 'dash'] : null,
    ...k.map((f, i) => (r[f] != null ? ['2025 · ' + r0['mau_' + (i + 1)], fmt(r[f]), cols[i]] : null)),
  ]);
}
dash.draw('c-khop-don', (el) => veKhop(el, 'don'));
dash.draw('c-khop-spend', (el) => veKhop(el, 'spend'));

/* ---------- Mẫu quản lý ---------- */
const TD = () => { const d = dash.data('theo_doi_tong'); return d.status === 'ok' && d.data?.[0] ? d.data[0] : null; };
const putTD = (name, f) => dash.draw(name, (el) => { const r = TD(); el.textContent = r ? f(r) : '—'; });
putTD('td-so-ma', (r) => NB.fN(r.so_ma));
putTD('td-dang-ban', (r) => NB.fN(r.dang_ban));
putTD('td-chua-ban', (r) => NB.fN(r.chua_ban));
putTD('td-chua-co-so', (r) => NB.fN(r.chua_co_so));
putTD('td-da-ban', (r) => NB.fN(r.da_ban));
putTD('td-7', (r) => NB.fN(r.don_7_ngay));
putTD('td-du-bao', (r) => NB.fN(r.du_bao));
putTD('td-thap', (r) => NB.fN(r.du_bao_thap));
putTD('td-cao', (r) => NB.fN(r.du_bao_cao));
putTD('td-ca-mua', (r) => NB.fN(r.ca_mua));
putTD('td-lech', (r) => NB.fN(r.lech_cao));
function veTD(el, lk) {
  const d = dash.data('theo_doi_ngay');
  if (d.status !== 'ok' || !d.data?.length) return NB.state(el, d, 'Chưa có mẫu quản lý nào cho acc này.');
  const R = d.data.map((r) => ({ ...r, t: NB.parse(r.ngay) }));
  const fa = lk ? 'lk_thuc' : 'thuc', fb = lk ? 'lk_du_bao' : 'du_bao', fl = lk ? 'lk_thap' : 'thap', fh = lk ? 'lk_cao' : 'cao';
  const yMax = d3.max(R, (r) => Math.max(r[fa] ?? 0, r[fb] ?? 0, r[fh] ?? 0));
  const c = NB.chart(el, { height: lk ? 180 : 240, x0: R[0].t, x1: d3.utcDay.offset(R.at(-1).t, 1), yMax, yFmt: d3.format('~s'), label: lk ? 'Orders cộng dồn của các mẫu quản lý, thực tế và dự báo' : 'Orders mỗi ngày của các mẫu quản lý, thực tế và dự báo' });
  c.off = c.slot / 2;
  const cx = (r) => c.x(r.t) + c.slot / 2;
  const col = NB.C(0);
  if (!lk) c.svg.append('g').selectAll('rect').data(R.filter((r) => r.thuc != null)).join('rect').attr('x', (r) => c.x(r.t) + (c.slot - c.bw) / 2).attr('width', c.bw).attr('y', (r) => c.y(r.thuc)).attr('height', (r) => c.y(0) - c.y(r.thuc)).style('fill', col);
  else c.svg.append('path').datum(R.filter((r) => r.lk_thuc != null)).attr('d', d3.line().x(cx).y((r) => c.y(r.lk_thuc))).style('fill', 'none').style('stroke', col).style('stroke-width', 2.5);
  const F = R.filter((r) => r[fb] != null);
  /* Khoảng thấp – cao theo mức tin cậy đang chọn */
  const B = R.filter((r) => r[fl] != null && r[fh] != null);
  if (B.length) c.svg.append('path').datum(B).attr('d', d3.area().x(cx).y0((r) => c.y(r[fl])).y1((r) => c.y(r[fh]))).style('fill', col).style('opacity', 0.15);
  if (F.length) c.svg.append('path').datum(F).attr('d', d3.line().x(cx).y((r) => c.y(r[fb]))).style('fill', 'none').style('stroke', col).style('stroke-width', 3.2).style('stroke-dasharray', '7 4');
  if (lk && F.length) { const e = F.at(-1); c.svg.append('text').attr('class', 'nb-axis-t').attr('x', cx(e)).attr('y', c.y(e[fb]) - 8).attr('text-anchor', 'end').style('fill', 'var(--color-fg)').text(NB.fN(e[fb])); }
  NB.hover(el, c, R, (r) => [
    [NB.fDL(r.t)],
    r[fa] != null ? ['Thực tế', NB.fN(r[fa]), col] : null,
    r[fb] != null && r[fa] == null ? ['Dự báo', NB.fN(r[fb]), col, 'dash'] : null,
    r[fl] != null && r[fa] == null ? ['Thấp – cao', NB.fN(r[fl]) + ' – ' + NB.fN(r[fh])] : null,
  ]);
}
dash.draw('c-td-ngay', (el) => veTD(el, false));
dash.draw('c-td-lk', (el) => veTD(el, true));
let tdTT = '', tdTim = '';
for (const el of document.querySelectorAll('#f-td-tt')) el.addEventListener('change', () => { tdTT = el.value; dash.draw('td-bang'); dash.draw('td-note'); });
for (const el of document.querySelectorAll('#f-td-tim')) el.addEventListener('input', () => { tdTim = el.value.trim().toLowerCase(); dash.draw('td-bang'); dash.draw('td-note'); });
const tdRows = () => {
  const d = dash.data('theo_doi');
  if (d.status !== 'ok') return null;
  return (d.data || []).filter((r) => (!tdTT || r.trang_thai === tdTT) && (!tdTim || [r.ma, r.asin, r.niche, r.sku].some((x) => (x || '').toLowerCase().includes(tdTim))));
};
dash.draw('td-bang', (tb) => {
  tb.replaceChildren();
  const R = tdRows();
  if (!R) return;
  const xemD = dash.data('xem_khop');
  const xem = xemD.status === 'ok' && xemD.data?.[0] ? xemD.data[0].acc + '|' + xemD.data[0].asin_nay : '';
  for (const r of R) {
    const tr = document.createElement('tr');
    tr.dataset.key = encodeURIComponent(r.acc) + ',' + encodeURIComponent(r.asin);
    const td = (txt, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; c.textContent = txt; tr.append(c); return c; };
    td(r.ma); td(r.asin); td(r.niche || '—'); td(r.acc); td(r.chay_ads || '—');
    const ct = td(''); const pt = document.createElement('span'); pt.className = 'nb-pill ' + (r.trang_thai === 'Đang bán' ? 'bo' : r.trang_thai === 'Chưa bán' ? 'hoi' : 'it'); pt.textContent = r.trang_thai; ct.append(pt);
    td(r.ngay_dau_ban ? r.ngay_dau_ban.slice(8, 10) + '/' + r.ngay_dau_ban.slice(5, 7) : '—');
    td(NB.fN(r.da_ban)); td(NB.fN(r.don_7_ngay));
    const tc = td(NB.fP(r.tacos)); if (r.tacos != null && r.tacos > Number(dash.params().tacos_max ?? 30) / 100) tc.className = 'nb-bad';
    const cn = td(''); if (r.nhom) { const p = document.createElement('span'); p.className = 'nb-pill ' + (NHOM_CLS[r.nhom] || 'it'); p.textContent = r.nhom; cn.append(p); } else cn.textContent = '—';
    td(r.khop_1 || '—');
    const cl = td(r.do_lech == null ? '—' : d3.format('.2f')(r.do_lech)); if (r.do_lech != null && r.do_lech > 1) cl.className = 'nb-bad';
    td(NB.fN(r.du_bao_units)); td(NB.fN(r.du_bao_thap)); td(NB.fN(r.du_bao_cao)); td(NB.fN(r.ca_mua));
    if (r.khop_1) {
      tr.classList.add('nb-click'); tr.tabIndex = 0;
      if (r.acc + '|' + r.asin === xem) tr.classList.add('nb-sel');
      const pick = () => { dash.setParams({ asin_xem: r.acc + '|' + r.asin }); document.getElementById('khop-duong')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
      tr.addEventListener('click', pick);
      tr.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') pick(); });
    }
    tb.append(tr);
  }
});
dash.draw('td-note', (el) => {
  const R = tdRows();
  el.textContent = R ? NB.fN(R.length) + ' mẫu, xếp theo cả mùa dự kiến. Bấm một mẫu đang bán để xem nó đang bám theo đường mẫu nào năm 2025. "Đã bán" tính từ 01/11/2026.' : '';
});


/* ---------- Dự báo hàng theo tuần đến 24/12 + so dự báo hôm trước với thực tế ---------- */
(() => {
  const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dmy = (s) => s.slice(8, 10) + '/' + s.slice(5, 7);
  const HET = '2026-12-24';
  /* Tuần thứ Hai → Chủ nhật, từ ngày dự báo sớm nhất đến 24/12 */
  function cacTuan(R) {
    const dau = R.map((r) => r.ngay_dau).filter(Boolean).sort()[0];
    if (!dau) return [];
    const out = [];
    let a = dau;
    while (a <= HET) {
      const t = new Date(a + 'T00:00:00Z').getUTCDay();
      let b = day(a, (7 - t) % 7); if (b > HET) b = HET;
      out.push([a, b]); a = day(b, 1);
    }
    return out;
  }
  /* Thực tế từng mẫu theo ngày */
  function thucTe() {
    const d = dash.data('asin_ngay'), m = new Map();
    if (d.status !== 'ok') return m;
    for (const r of d.data) if (r.nam === '2026') m.set(r.acc + '|' + r.asin + '|' + r.ngay_khop, (m.get(r.acc + '|' + r.asin + '|' + r.ngay_khop) ?? 0) + Number(r.units));
    return m;
  }
  /* So dự báo lập hôm trước (ngày đầu của bản chụp) với thực tế ngày đó */
  function soSanh(R) {
    const cx = dash.data('do_chinh_xac'), mh = dash.data('mo_hinh');
    if (cx.status !== 'ok' || mh.status !== 'ok') return null;
    const keys = new Set(R.map((r) => r.acc + '|' + r.asin));
    const cuoi = Object.fromEntries(mh.data.map((r) => [r.acc, r.ngay_cuoi]));
    const TT = thucTe(), ngay = new Map(), mau = new Map();
    for (const b of cx.data || []) {
      for (const [k, [dau, v, tay, tong]] of Object.entries(b.mau)) {
        if (!keys.has(k) || !v?.length) continue;
        const acc = k.split('|')[0];
        if (!cuoi[acc] || dau > cuoi[acc]) continue;  /* ngày đó chưa có số thực tế */
        const he = tay != null && tong > 0 ? tay / tong : tay === 0 ? 0 : 1;
        const f = v[0] * he, a = TT.get(k + '|' + dau) ?? 0;
        const o = ngay.get(dau) ?? { f: 0, a: 0, n: 0 }; o.f += f; o.a += a; o.n++; ngay.set(dau, o);
        const x = mau.get(k) ?? []; x.push([dau, f, a]); mau.set(k, x);
      }
    }
    return { ngay: [...ngay.entries()].sort((x, y) => (x[0] < y[0] ? 1 : -1)), mau };
  }
  const R0 = () => (typeof dbDong === 'function' ? dbDong() : null);

  dash.draw('dbt-head', (thead) => {
    const R = R0(); thead.replaceChildren(); if (!R) return;
    const tr = document.createElement('tr');
    const th = (t, cls, title) => { const e = document.createElement('th'); e.textContent = t; if (cls) e.className = cls; if (title) e.title = title; tr.append(e); };
    th('Ảnh', 'trai'); th('Mã', 'trai'); th('ASIN', 'trai'); th('Acc', 'trai');
    th('Tốc độ 7 ngày (cái/ngày)', null, 'Units bán bình quân mỗi ngày trong 7 ngày có số gần nhất');
    for (const [a, b] of cacTuan(R)) th(`${dmy(a)}–${dmy(b)}`, null, `Dự báo units từ ${dmy(a)} đến ${dmy(b)}`);
    th('Tổng dự báo đến 24/12', null, 'Cộng dự báo các ngày chưa đến (đã nhân theo dự báo chỉnh tay nếu có)');
    th('Thấp – cao'); th('Hàng còn lại theo KH'); th('Thiếu / thừa', 'trai');
    th('Tin cậy khớp', null, 'Mức tin đường của các mẫu 2025 khớp (phần còn lại dựa vào đường tổng ornament 2025)');
    th('Sai lệch dự báo (7 ngày)', null, 'Tổng |dự báo hôm trước − thực tế| ÷ tổng thực tế, 7 ngày gần nhất có so được');
    thead.append(tr);
  });

  dash.draw('dbt-bang', (tb) => {
    const R = R0(); tb.replaceChildren(); if (!R) return;
    const W = cacTuan(R), ss = soSanh(R);
    const tong = { tuan: W.map(() => 0), du: 0, th: 0, ca: 0, con: 0, toc: 0 };
    for (const r of R) {
      const tr = document.createElement('tr');
      const td = (t, cls) => { const c = document.createElement('td'); if (cls) c.className = cls; if (t != null) c.textContent = t; tr.append(c); return c; };
      const ca = td(null, 'db-anh');
      const src = r.anh_v ? `/anh/${encodeURIComponent(r.acc)}/${r.asin}?v=${r.anh_v}` : r.anh ? (/^https?:/.test(r.anh) ? r.anh : `https://lh3.googleusercontent.com/d/${r.anh}=w100`) : '';
      if (src) { const im = document.createElement('img'); im.src = src; im.loading = 'lazy'; im.alt = r.ma || r.asin; im.width = 44; im.height = 44; im.addEventListener('error', () => im.remove()); ca.append(im); }
      td(r.ma || '—', 'trai');
      const cAsin = td(null, 'trai'); const a = document.createElement('a'); a.className = 'nb-asin'; a.textContent = r.asin; a.href = 'https://www.amazon.com/dp/' + r.asin; a.target = '_blank'; a.rel = 'noopener'; cAsin.append(a);
      td(r.acc, 'trai');
      td(d3.format(',.1f')(r.toc_7 ?? 0)); tong.toc += r.toc_7 ?? 0;
      const he = r.he_tay ?? 1, d = r.d_co_so || [];
      W.forEach(([x, y], i) => {
        let s = 0;
        if (r.ngay_dau) d.forEach((v, j) => { const n = day(r.ngay_dau, j); if (n >= x && n <= y) s += v * he; });
        tong.tuan[i] += s; td(r.ngay_dau ? NB.fN(Math.round(s)) : '—');
      });
      const du = r.du_bao_dung, th = Math.round((r.du_bao_thap ?? 0) * he), cao = Math.round((r.du_bao_cao ?? 0) * he);
      const cd = td(du == null ? '—' : NB.fN(du)); if (r.du_bao_tay != null) { const s = document.createElement('small'); s.textContent = 'chỉnh tay'; cd.append(s); }
      td(du == null ? '—' : `${NB.fN(th)} – ${NB.fN(cao)}`);
      td(NB.fN(r.ton));
      const ck = td(null, 'trai');
      if (r.ket_luan) {
        const p = document.createElement('span'); p.className = 'nb-pill ' + ({ 'Thiếu hàng': 'cho', 'Thừa hàng': 'hoi', 'Đủ hàng': 'bo' }[r.ket_luan] || 'it'); p.textContent = r.ket_luan; ck.append(p);
        if (r.ket_luan !== 'Đủ hàng' && r.chenh) { const s = document.createElement('small'); s.textContent = (r.chenh < 0 ? 'thiếu ~' : 'thừa ~') + NB.fN(Math.round(Math.abs(r.chenh) / 10) * 10 || Math.abs(r.chenh)) + ' cái'; ck.append(s); }
      } else ck.textContent = '—';
      td(r.tin_cay_khop == null ? '—' : NB.fP(r.tin_cay_khop));
      const ls = ss?.mau.get(r.acc + '|' + r.asin)?.sort((x, y) => (x[0] < y[0] ? -1 : 1)).slice(-7) ?? [];
      const sa = ls.reduce((s, x) => s + x[2], 0), se = ls.reduce((s, x) => s + Math.abs(x[1] - x[2]), 0);
      const cl = td(ls.length ? (sa > 0 ? NB.fP(se / sa) : '—') : 'chưa có');
      if (ls.length) cl.title = ls.map(([n, f, a]) => `${dmy(n)}: dự báo ${d3.format(',.1f')(f)} · thực tế ${a}`).join('\n');
      if (du != null) { tong.du += du; tong.th += th; tong.ca += cao; }
      tong.con += r.ton ?? 0;
      tb.append(tr);
    }
    const tr = document.createElement('tr'); tr.className = 'dong-tong';
    const td = (t) => { const c = document.createElement('td'); c.textContent = t; tr.append(c); };
    td(''); td(`Tổng ${NB.fN(R.length)} mẫu`); td(''); td(''); td(d3.format(',.1f')(tong.toc));
    tong.tuan.forEach((v) => td(NB.fN(Math.round(v)))); td(NB.fN(tong.du)); td(`${NB.fN(tong.th)} – ${NB.fN(tong.ca)}`); td(NB.fN(tong.con)); td(''); td(''); td('');
    tb.append(tr);
  });

  dash.draw('dbt-ngay', (tb) => {
    const R = R0(); tb.replaceChildren(); if (!R) return;
    const ss = soSanh(R);
    if (!ss || !ss.ngay.length) { const tr = document.createElement('tr'), c = document.createElement('td'); c.colSpan = 5; c.textContent = 'Chưa có — dự báo từng ngày bắt đầu được lưu từ bản cập nhật này; sau 1–2 ngày có số mới là so được.'; tr.append(c); tb.append(tr); return; }
    for (const [n, o] of ss.ngay.slice(0, 21)) {
      const tr = document.createElement('tr');
      for (const t of [dmy(n), NB.fN(Math.round(o.f)), NB.fN(o.a), o.a > 0 ? (o.f >= o.a ? '+' : '') + NB.fP((o.f - o.a) / o.a) : '—', NB.fN(o.n)]) { const c = document.createElement('td'); c.textContent = t; tr.append(c); }
      tb.append(tr);
    }
  });
  dash.draw('dbt-chinh-xac', (el) => {
    const R = R0(); if (!R) { el.textContent = ''; return; }
    const ss = soSanh(R);
    let f = 0, a = 0, e = 0;
    for (const [, o] of (ss?.ngay || []).slice(0, 7)) { f += o.f; a += o.a; e += Math.abs(o.f - o.a); }
    const du = R.reduce((s, r) => s + (r.du_bao_dung ?? 0), 0), con = R.reduce((s, r) => s + (r.ton ?? 0), 0);
    const thieu = R.filter((r) => r.ket_luan === 'Thiếu hàng'), thieuSo = thieu.reduce((s, r) => s - Math.min(0, r.chenh ?? 0), 0);
    el.textContent = `Tổng dự báo còn bán đến 24/12: ${NB.fN(du)} cái · hàng còn lại theo KH: ${NB.fN(con)} cái · ${NB.fN(thieu.length)} mẫu thiếu, cần thêm khoảng ${NB.fN(Math.round(thieuSo / 10) * 10)} cái.`
      + (a > 0 ? ` Độ chính xác 7 ngày gần nhất (dự báo lập hôm trước): dự báo ${NB.fN(Math.round(f))} so với thực tế ${NB.fN(a)} cái, lệch ${NB.fP((f - a) / a)} tổng, sai số tuyệt đối ${NB.fP(e / a)}.` : ' Độ chính xác: chưa đủ ngày để so (dự báo từng ngày bắt đầu lưu từ bản này).');
  });
  for (const b of document.querySelectorAll('#dbt-copy')) b.addEventListener('click', () => { const t = document.getElementById('bang-tuan'); if (t && window.CHON) CHON.copyBang(t); });
})();

/* ---------- Thanh cuộn ngang nổi ở đáy màn hình ----------
   Bảng rộng hơn khung có thanh cuộn ngang ở đáy khung; khi khung dài hơn phần đang nhìn thấy thì thanh đó nằm khuất
   bên dưới. Thanh nổi này bám theo bảng đang vắt qua đáy màn hình (bảng Đánh giá, rồi tới bảng đi hàng khi kéo xuống),
   cuộn ngang đồng bộ hai chiều; ẩn khi thanh cuộn thật của bảng đã lên trong màn hình. */
(() => {
  if (matchMedia('(pointer: coarse)').matches) return;  /* điện thoại: vuốt ngang trực tiếp trên bảng */
  const bar = document.createElement('div'); bar.id = 'cuon-ngang'; bar.hidden = true; bar.setAttribute('aria-hidden', 'true');
  const ruot = document.createElement('div'); bar.append(ruot); document.body.append(bar);
  let wrap = null, hen = 0;
  const khop = (tu, den) => { if (Math.abs(den.scrollLeft - tu.scrollLeft) > 1) den.scrollLeft = tu.scrollLeft; };
  function capNhat() {
    hen = 0;
    const H = innerHeight;
    let w = null, rw = null;
    for (const el of document.querySelectorAll('.nb-table-wrap')) {
      if (el.scrollWidth <= el.clientWidth + 1 || el.closest('[hidden]')) continue;
      const r = el.getBoundingClientRect();
      if (r.top < H - 60 && r.bottom > H + 2) { w = el; rw = r; break; }
    }
    if (!w) { bar.hidden = true; wrap = null; return; }
    wrap = w;
    bar.style.left = rw.left + 'px'; bar.style.width = rw.width + 'px';
    ruot.style.width = w.scrollWidth + 'px';
    bar.hidden = false;
    khop(w, bar);
  }
  const hoan = () => { if (!hen) hen = requestAnimationFrame(capNhat); };
  addEventListener('scroll', (e) => {
    if (e.target === bar) return;
    if (e.target === wrap) khop(wrap, bar);  /* cuộn dọc trong khung cũng đi qua đây: khop không làm gì nếu scrollLeft không đổi */
    hoan();
  }, { capture: true, passive: true });
  bar.addEventListener('scroll', () => { if (wrap) khop(bar, wrap); }, { passive: true });
  addEventListener('resize', hoan);
  new ResizeObserver(hoan).observe(document.body);
  document.addEventListener('click', () => setTimeout(hoan, 50), true);  /* đổi tab, ẩn/hiện cột… */
  hoan();
})();
