/* Tab Đánh giá: chỉ số từng mẫu quản lý theo khoảng ngày, ranking từ sheet PPC, đi thêm hàng, 4 nhóm, mục tiêu rev. */

const DG = (() => {
  const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const sum = (a, f) => a.reduce((s, r) => s + (Number(r[f]) || 0), 0);
  const chia = (a, b) => (b ? a / b : null);
  /* Hôm nay theo giờ Los Angeles (Amazon US chốt ngày theo giờ Pacific), tối đa 31/12/2026. */
  const HET_MUA = '2026-12-31';
  function homNayLA() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    const d = `${p.year}-${p.month}-${p.day}`;
    return d > HET_MUA ? HET_MUA : d;
  }
  /* Khoảng ngày tính chỉ số: mặc định 7 ngày, kết thúc ở ngày có số mới nhất của acc đang chọn (không vượt quá hôm qua giờ LA
     — ngày hôm nay còn dở nên không kéo trung bình xuống).
     Cột ngày (cot_den): mỗi ngày giờ LA tự thêm 1 cột tới hôm nay, kéo dài tới 31/12/2026 — kể cả ngày chưa có số. */
  function khoang(mo_hinh) {
    const p = dash.params();
    /* "Toàn bộ store" chỉ dùng ở tab Dự báo — tab Đánh giá coi như "Tất cả" (các mẫu quản lý) */
    const acc = p.acc === 'Toàn bộ store' ? 'Tất cả' : (p.acc ?? '630PM');
    const M = mo_hinh.filter((r) => r.acc !== 'Toàn bộ store' && (acc === 'Tất cả' || r.acc === acc));
    const homNay = homNayLA(), homQua = day(homNay, -1);
    let cuoi = M.map((r) => r.ngay_cuoi).sort().at(-1) ?? '2026-11-01';
    if (cuoi > homQua) cuoi = homQua;
    /* Nút chọn nhanh (dg_nhanh = 1 / 7 / 14 / mua) luôn bám ngày mới nhất; hq = đúng ngày hôm qua (giờ LA);
       chọn ngày tay thì giữ đúng ngày đó. */
    const n = p.dg_nhanh;
    let den = p.dg_den || (n === 'hq' && !p.dg_tu ? homQua : cuoi);
    let tu = p.dg_tu || (n === 'mua' ? '2026-11-01' : n === 'hq' ? den : day(den, -((Number(n) || 7) - 1)));
    if (tu > den) [tu, den] = [den, tu];
    if (tu < '2026-01-01') tu = '2026-01-01';
    const cot_den = p.dg_den ? den : (homNay > den ? homNay : den);
    return { acc, tu, den, cuoi, cot_den, so_ngay: Math.round((Date.parse(den) - Date.parse(tu)) / 864e5) + 1 };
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
    /* Nhãn giống cột Nhóm rank của sheet PPC (Trang 3+ = ngoài top 150) */
    const nhom = (p) => (p == null ? 'Trang 3+' : p <= 15 ? 'Top 1–15' : p <= 30 ? 'Top 16–30' : p <= 48 ? 'Top 31–48' : p <= 96 ? 'Trang 2' : p <= 144 ? 'Trang 3' : 'Trang 3+');
    const p1 = iMoi >= 0 ? b.kw.filter((k) => k.pos[iMoi] != null && k.pos[iMoi] <= 48).length : 0;
    return { co: true, ngay: iMoi >= 0 ? ngay[iMoi] : null, moi: totMoi, tot, nhom: iMoi >= 0 ? nhom(totMoi?.pos) : 'Chưa check', so_kw: b.kw.length, kw_trang1: p1 };
  }
  /* Mục tiêu rev theo người quản lý: Nguyễn Khánh dùng khoá gốc (muc_tieu_rev), người khác muc_tieu_rev@<tên>;
     "Tất cả" = cộng mục tiêu từng người, khoảng ngày rộng nhất. */
  /* Mốc mục tiêu mặc định: 20/12/2026 (chốt 02/12/2026) */
  const MUC_TIEU_DEN = '2026-12-20';
  function mucTieu(cd, nguoi) {
    const lay = (n) => { const h = !n || n === 'Nguyễn Khánh' ? '' : '@' + n; return { rev: Number(cd['muc_tieu_rev' + h] || 0) || null, tu: cd['muc_tieu_tu' + h] || '2026-11-01', den: cd['muc_tieu_den' + h] || MUC_TIEU_DEN }; };
    if (nguoi && nguoi !== 'Tất cả') return lay(nguoi);
    const ds = ['Nguyễn Khánh', ...new Set(Object.keys(cd).filter((k) => k.startsWith('muc_tieu_rev@')).map((k) => k.slice(13)))].map(lay).filter((x) => x.rev);
    if (!ds.length) return lay('');
    return { rev: ds.reduce((s, x) => s + x.rev, 0), tu: ds.map((x) => x.tu).sort()[0], den: ds.map((x) => x.den).sort().at(-1) };
  }
  /* Hàng ban đầu theo kế hoạch: mỗi mẫu 100 cái (số kế hoạch, chưa có số thật) */
  const HANG_DAU = 100;
  /* Hàng ban đầu của một mẫu: số sửa tay ở tab Đánh giá (danh_gia_tay, trường hang_dau), không có thì 100 */
  const hangDau = (v) => { const n = Number(v); return v != null && v !== '' && Number.isFinite(n) && n >= 0 ? n : HANG_DAU; };
  const bangHangDau = (tay) => new Map((tay || []).filter((x) => x.truong === 'hang_dau').map((x) => [x.acc + '|' + x.asin, hangDau(x.gia_tri)]));
  return { day, sum, chia, khoang, rankCua, homNayLA, mucTieu, HANG_DAU, hangDau, bangHangDau, MUC_TIEU_DEN };
})();

dash.calc('dg_bang', {
  title: 'Đánh giá từng mẫu quản lý',
  inputs: ['mau_quan_ly', 'asin_ngay', 'ads_ngay', 'di_sl', 'danh_gia_tay', 'mo_hinh', 'khop', 'bcg', 'ton_kho', 'ton_ngay'],
  fn: (mau_quan_ly, asin_ngay, ads_ngay, di_sl, danh_gia_tay, mo_hinh, khop, bcg, ton_kho, ton_ngay) => {
    const K = DG.khoang(mo_hinh);
    /* Hàng giảm mỗi ngày: tổng hàng (Available + Reserved + Inbound, Postgres FbaInventoryHistory) ngày trước − ngày này.
       Không còn đi thêm hàng nên mỗi cái giảm ≈ 1 cái bán ra; hàng chuyển Inbound → Reserved → Available không làm đổi tổng.
       Tổng tăng = hàng nhập thêm / khách trả, không tính là bán. Ngày thiếu số thì phần giảm dồn vào ngày có số kế tiếp. */
    const GIAM = new Map();
    {
      let k0 = null, truoc = null;
      for (const [a, s, d, t] of ton_ngay || []) {
        const k = a + '|' + s;
        if (k !== k0) { k0 = k; truoc = null; GIAM.set(k, {}); }
        if (truoc) {
          const gop = Math.round((Date.parse(d) - Date.parse(truoc[0])) / 864e5);
          GIAM.get(k)[d] = { giam: Math.max(0, truoc[1] - t), them: Math.max(0, t - truoc[1]), tong: t, gop };
        } else GIAM.get(k)[d] = { giam: null, them: 0, tong: t, gop: 0 };
        truoc = [d, t];
      }
    }
    const list = mau_quan_ly.filter((m) => K.acc === 'Tất cả' || m.acc === K.acc);
    const key = (a, s) => a + '|' + s;
    const R = new Map(list.map((m) => [key(m.acc, m.asin), {
      ...m, sales: 0, units: 0, ads: 0, sales_ppc: 0, loi_nhuan: 0, lai_uoc: 0, lai_uoc_thieu: 0, sessions: 0, impressions: 0, clicks: 0, ads_spend: 0, ads_sales: 0, ads_orders: 0,
      units_ppc: 0, mua_sales: 0, mua_units: 0, t12_units: 0, theo_ngay: {}, sale_ngay: {}, ads_ngay: {}, mua_ngay: {}, ads_rep: {}, di_hang: 0, di_lan: {}, tay: {},
    }]));
    for (const r of asin_ngay) {
      if (r.nam !== '2026') continue;
      const o = R.get(key(r.acc, r.asin));
      if (!o) continue;
      o.mua_sales += Number(r.sales); o.mua_units += Number(r.units);
      if (r.ngay_khop.slice(5, 7) === '12') o.t12_units += Number(r.units);  /* tổng bán tháng 12 (cho cột % đã bán T12) */
      const m = (o.mua_ngay[r.ngay_khop] ??= { u: 0, s: 0, a: 0, up: 0, l: 0, lu: 0 });
      m.u += Number(r.units); m.s += Number(r.sales); m.a += Number(r.ads); m.up += Number(r.units_ppc || 0);
      m.l += Number(r.loi_nhuan) || 0; m.lu += Number(r.lai_uoc) || 0;  /* lãi Sellerboard / lãi ước tính (ngày chưa có file) */
      /* Ô ngày: tới hôm nay giờ LA (cot_den), kể cả ngày sau khoảng tính chỉ số */
      if (r.ngay_khop >= K.tu && r.ngay_khop <= K.cot_den) {
        o.theo_ngay[r.ngay_khop] = (o.theo_ngay[r.ngay_khop] ?? 0) + Number(r.units);
        o.ads_ngay[r.ngay_khop] = (o.ads_ngay[r.ngay_khop] ?? 0) + Number(r.ads);
        o.sale_ngay[r.ngay_khop] = (o.sale_ngay[r.ngay_khop] ?? 0) + Number(r.sales);
      }
      if (r.ngay_khop < K.tu || r.ngay_khop > K.den) continue;
      o.units_ppc += Number(r.units_ppc || 0);
      o.sales += Number(r.sales); o.units += Number(r.units); o.ads += Number(r.ads); o.sales_ppc += Number(r.sales_ppc || 0);
      o.loi_nhuan += Number(r.loi_nhuan); o.sessions += Number(r.sessions || 0);
      if (r.lai_uoc == null) { if (Number(r.units)) o.lai_uoc_thieu += 1; } else o.lai_uoc += Number(r.lai_uoc);
    }
    for (const r of ads_ngay) {
      const o = R.get(key(r.acc, r.asin));
      if (!o) continue;
      const x = (o.ads_rep[r.ngay] ??= { i: 0, c: 0, o: 0, sp: 0 });
      x.i += Number(r.impressions); x.c += Number(r.clicks); x.o += Number(r.orders); x.sp += Number(r.spend);
      if (r.ngay < K.tu || r.ngay > K.den) continue;
      o.impressions += Number(r.impressions); o.clicks += Number(r.clicks); o.ads_spend += Number(r.spend);
      o.ads_sales += Number(r.sales); o.ads_orders += Number(r.orders);
    }
    for (const d of di_sl) { const o = R.get(key(d.acc, d.asin)); if (o) { o.di_hang += Number(d.so_luong); o.di_lan[d.lan] = Number(d.so_luong); } }
    for (const d of danh_gia_tay) { const o = R.get(key(d.acc, d.asin)); if (o) o.tay[d.truong] = d.gia_tri; }
    /* Tồn kho: luôn lấy ngày tồn mới nhất của từng acc. File tồn thường là ngày hôm nay, đi trước
       ngày Dashboard mới nhất (D-1) — không được giới hạn theo khoảng ngày đang xem, nếu không sẽ không hiện. */
    const ngayTon = {};
    for (const t of ton_kho) if (!ngayTon[t.acc] || t.ngay > ngayTon[t.acc]) ngayTon[t.acc] = t.ngay;
    for (const t of ton_kho) {
      if (t.ngay !== ngayTon[t.acc]) continue;
      const o = R.get(key(t.acc, t.asin)); if (o) o.ton = { av: t.av, res: t.res, inb: t.inb, ngay: t.ngay };
    }
    const KH = new Map(khop.map((r) => [key(r.acc, r.asin), r]));
    const BC = new Map(bcg.map((r) => [key(r.acc, r.asin), r]));
    /* Ngày mới nhất có số của từng acc: ô ngày tới mốc này mà không có orders thì hiện 0 */
    const cuoiAcc = Object.fromEntries(mo_hinh.map((r) => [r.acc, r.ngay_cuoi]));
    return [...R.values()].map((o) => {
      const kh = KH.get(key(o.acc, o.asin)), rk = DG.rankCua(o.asin);
      const gia = o.mua_units ? o.mua_sales / o.mua_units : null;
      const gm = GIAM.get(key(o.acc, o.asin)) || {};
      let hang_giam = null, hang_them = 0;
      for (const [d, x] of Object.entries(gm)) if (d >= K.tu && d <= K.den && x.giam != null) { hang_giam = (hang_giam || 0) + x.giam; hang_them += x.them; }
      return {
        ngay_co_so: cuoiAcc[o.acc] || null,
        ma: o.ma, acc: o.acc, nguoi: o.nguoi || 'Nguyễn Khánh', asin: o.asin, sku: o.sku_amz || o.sku, gia: o.gia ?? null, gia_ngay: o.gia_ngay, gia_nguon: o.gia_nguon, gia_ct: o.gia_ct, niche: o.niche, chay_ads: o.chay_ads, ghi_chu: o.ghi_chu,
        sales: Math.round(o.sales * 100) / 100, units: o.units, don_ngay: o.units / K.so_ngay, ads: Math.round(o.ads * 100) / 100,
        ads_sale_pct: DG.chia(o.sales_ppc, o.sales), units_ppc: o.units_ppc, orders_ads_pct: DG.chia(o.units_ppc, o.units), tacos: DG.chia(o.ads, o.sales), loi_nhuan: Math.round(o.loi_nhuan * 100) / 100, lai_uoc: Math.round(o.lai_uoc * 100) / 100, lai_uoc_thieu: o.lai_uoc_thieu,
        impressions: o.impressions, clicks: o.clicks, ctr: DG.chia(o.clicks, o.impressions), cr_ads: DG.chia(o.ads_orders, o.clicks),
        cr: DG.chia(o.units, o.sessions), sessions: o.sessions, ads_orders: o.ads_orders, acos: DG.chia(o.ads_spend, o.ads_sales),
        rank_ngay: rk?.ngay ?? null, rank_moi: rk?.moi?.raw ?? (rk?.co ? 'Ngoài top 150' : null), rank_kw: rk?.moi?.kw ?? '', rank_sv: rk?.moi?.sv ?? null,
        rank_tot: rk?.tot?.raw ?? null, rank_tot_kw: rk?.tot?.kw ?? '', rank_tot_ngay: rk?.tot?.ngay ?? null, nhom_rank: rk ? (rk.co ? rk.nhom : 'Chưa có kw') : null,
        kw_trang1: rk?.kw_trang1 ?? null, so_kw: rk?.so_kw ?? null,
        nhom: BC.get(key(o.acc, o.asin))?.nhom ?? (o.units ? null : 'Chưa bán'),
        mua_units: o.mua_units, gia_tb: gia,
        du_bao_units: kh?.du_bao_units ?? null, du_bao_thap: kh?.du_bao_thap ?? null, du_bao_cao: kh?.du_bao_cao ?? null,
        du_bao_rev: kh?.du_bao_units != null && gia ? kh.du_bao_units * gia : null,
        di_hang: o.di_hang, di_lan: o.di_lan, theo_ngay: o.theo_ngay, sale_theo_ngay: o.sale_ngay, ads_theo_ngay: o.ads_ngay, mua_ngay: o.mua_ngay, ads_rep: o.ads_rep, anh: o.anh || '', anh_v: o.anh_v || 0,
        ton_av: o.ton?.av ?? null, ton_res: o.ton?.res ?? null, ton_in: o.ton?.inb ?? null, ton_ngay: o.ton?.ngay ?? null,
        /* Lãi / item = Lãi ÷ item bán trong khoảng; % đã bán = item bán ÷ (item bán + tồn Available + Reserved + Inbound) */
        lai_item: o.units ? Math.round((o.loi_nhuan / o.units) * 100) / 100 : null,
        /* Hàng theo kế hoạch (không dùng tồn thực tế): còn lại = đã đi thêm + ban đầu − đã bán cả mùa;
           % đã bán = đã bán cả mùa ÷ (ban đầu + đã đi thêm) = đã bán ÷ (đã bán + còn lại theo KH) */
        hang_dau: DG.hangDau(o.tay.hang_dau), con_lai_kh: o.di_hang + DG.hangDau(o.tay.hang_dau) - o.mua_units,
        /* Tổng hàng thực = Available + Reserved + Inbound (file tồn mới nhất của acc) */
        hang_giam, hang_them, giam_ngay: gm,
        tong_hang: o.ton ? (Number(o.ton.av) || 0) + (Number(o.ton.res) || 0) + (Number(o.ton.inb) || 0) : null,
        hanh_dong: o.tay.hanh_dong ?? '', ngay_hanh_dong: o.tay.ngay_hanh_dong ?? '',
        /* % đã bán T12 = bán tháng 12 ÷ (Available + Reserved + Inbound + bán tháng 12); chưa có file tồn thì để trống */
        t12_units: o.t12_units,
        pct_ban: o.ton ? DG.chia(o.t12_units, (Number(o.ton.av) || 0) + (Number(o.ton.res) || 0) + (Number(o.ton.inb) || 0) + o.t12_units) : null,
        pct_hang: DG.chia(o.mua_units, DG.hangDau(o.tay.hang_dau) + o.di_hang),  /* cột thanh: đã bán ÷ tổng hàng theo KH (ban đầu + đã đi thêm) */
        danh_gia: o.tay.danh_gia ?? '', ghi_chu_tay: o.tay.ghi_chu_tay ?? '', nhom_tay: o.tay.nhom_tay ?? '',
        plan_gross: o.tay.plan_gross != null && o.tay.plan_gross !== '' ? Number(o.tay.plan_gross) : null,
        plan_spend: o.tay.plan_spend != null && o.tay.plan_spend !== '' ? Number(o.tay.plan_spend) : null,
      };
    });
  },
});

dash.calc('dg_ngay', {
  title: 'Mẫu quản lý theo ngày',
  inputs: ['mau_quan_ly', 'asin_ngay', 'ads_ngay', 'mo_hinh', 'ngay_file_lai'],
  fn: (mau_quan_ly, asin_ngay, ads_ngay, mo_hinh, ngay_file_lai) => {
    const K = DG.khoang(mo_hinh);
    /* Lợi nhuận: acc|ngày có file Sellerboard → Lãi Sellerboard; chưa có file → Lãi ước tính */
    const coFile = new Set((ngay_file_lai || []).map(([a, d]) => a + '|' + d));
    const keys = new Set(mau_quan_ly.filter((m) => K.acc === 'Tất cả' || m.acc === K.acc).map((m) => m.acc + '|' + m.asin));
    const g = new Map();
    const o = (d) => { let x = g.get(d); if (!x) g.set(d, (x = { ngay: d, sales: 0, units: 0, ads: 0, sales_ppc: 0, units_ppc: 0, sessions: 0, impressions: 0, clicks: 0, ads_orders: 0, co_ads: false, lai: 0, lai_uoc_ngay: false })); return x; };
    for (const r of asin_ngay) {
      if (r.nam !== '2026' || !keys.has(r.acc + '|' + r.asin)) continue;
      const x = o(r.ngay_khop);
      x.sales += Number(r.sales); x.units += Number(r.units); x.ads += Number(r.ads); x.sales_ppc += Number(r.sales_ppc || 0); x.units_ppc += Number(r.units_ppc || 0); x.sessions += Number(r.sessions || 0);
      if (coFile.has(r.acc + '|' + r.ngay_khop)) x.lai += Number(r.loi_nhuan) || 0;
      else { x.lai += Number(r.lai_uoc) || 0; if (Number(r.units)) x.lai_uoc_ngay = true; }
    }
    for (const r of ads_ngay) {
      if (!keys.has(r.acc + '|' + r.asin)) continue;
      const x = o(r.ngay);
      x.impressions += Number(r.impressions); x.clicks += Number(r.clicks); x.ads_orders += Number(r.orders); x.co_ads = true;
    }
    return [...g.values()].sort((a, b) => (a.ngay < b.ngay ? -1 : 1)).map((x) => ({
      ...x, trong_khoang: x.ngay >= K.tu && x.ngay <= K.den, tacos: DG.chia(x.ads, x.sales), ads_sale_pct: DG.chia(x.sales_ppc, x.sales), orders_ads_pct: DG.chia(x.units_ppc, x.units),
      ctr: x.co_ads ? DG.chia(x.clicks, x.impressions) : null, cr_ads: x.co_ads ? DG.chia(x.ads_orders, x.clicks) : null, cr: DG.chia(x.units, x.sessions),
    }));
  },
});

dash.calc('dg_tong', {
  title: 'Tổng mẫu quản lý trong khoảng ngày',
  inputs: ['dg_bang', 'mo_hinh', 'ads_acc'],
  fn: (B, mo_hinh, ads_acc) => {
    const K = DG.khoang(mo_hinh);
    const AA = ads_acc.filter((r) => (K.acc === 'Tất cả' || r.acc === K.acc) && r.ngay >= K.tu && r.ngay <= K.den);
    const sa = (f) => AA.reduce((t, r) => t + (Number(r[f]) || 0), 0);
    const s = (f) => DG.sum(B, f);
    const sales = s('sales');
    const sales_ppc = B.reduce((t, r) => t + (r.ads_sale_pct != null ? r.ads_sale_pct * r.sales : 0), 0);
    return [{
      acc: K.acc, tu: K.tu, den: K.den, cot_den: K.cot_den, so_ngay: K.so_ngay, so_mau: B.length, co_ban: B.filter((r) => r.units > 0).length,
      sales, units: s('units'), don_ngay: s('units') / K.so_ngay, sales_ngay: sales / K.so_ngay, ads: s('ads'), loi_nhuan: s('loi_nhuan'), lai_uoc: s('lai_uoc'),
      ads_sale_pct: DG.chia(sales_ppc, sales), units_ppc: s('units_ppc'), orders_ads_pct: DG.chia(s('units_ppc'), s('units')), tacos: DG.chia(s('ads'), sales),
      ctr: DG.chia(s('clicks'), s('impressions')), cr_ads: DG.chia(s('ads_orders'), s('clicks')), cr: DG.chia(s('units'), s('sessions')),
      co_ads: s('impressions') > 0, di_hang: s('di_hang'),
      ton_av: B.some((r) => r.ton_av != null) ? s('ton_av') : null, ton_res: s('ton_res'), ton_in: s('ton_in'),
      ton_ngay: B.map((r) => r.ton_ngay).filter(Boolean).sort().at(-1) ?? null,
      sb_ngay: new Set(AA.map((r) => r.ngay)).size, sb_spent: sa('ad_spent'), sb_ppc: sa('ppc_sales'), sb_sales: sa('sales'),
    }];
  },
});

dash.calc('dg_muc_tieu', {
  title: 'Tiến độ mục tiêu rev cá nhân',
  description: 'Rev các mẫu quản lý (mọi acc) từ ngày bắt đầu mục tiêu; dự kiến = đã đạt + dự báo orders còn lại × giá bán trung bình từng mẫu.',
  inputs: ['mau_quan_ly', 'asin_ngay', 'khop', 'cai_dat', 'mo_hinh'],
  fn: (mau_quan_ly, asin_ngay, khop, cai_dat, mo_hinh) => {
    const mt = DG.mucTieu(cai_dat, dash.params().nguoi || 'Tất cả');
    const muc = mt.rev, tu = mt.tu, den = mt.den;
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
      if (!keys.has(k) || !g || !g[1]) continue;
      /* Chỉ cộng dự báo các ngày tới mốc mục tiêu (dự báo ngày chạy tới 24/12) */
      let u = r.du_bao_units ?? 0;
      if (Array.isArray(r.d_co_so) && r.ngay_dau) { u = 0; r.d_co_so.forEach((v, i) => { if (DG.day(r.ngay_dau, i) <= den) u += v || 0; }); }
      du_bao += u * g[0] / g[1];
    }
    const cuoi = mo_hinh.map((r) => r.ngay_cuoi).sort().at(-1) ?? tu;
    const con_ngay = Math.max(0, Math.round((Date.parse(den) - Date.parse(cuoi)) / 864e5));
    return [{
      muc_tieu: muc, tu, den, da_dat: dat, ty_le: muc ? dat / muc : null, du_kien: dat + du_bao, du_kien_ty_le: muc ? (dat + du_bao) / muc : null,
      con_thieu: muc ? Math.max(0, muc - dat) : null, con_ngay, can_moi_ngay: muc && con_ngay ? Math.max(0, muc - dat) / con_ngay : null, ngay_cuoi: cuoi,
    }];
  },
});


dash.calc('dg_trang1', {
  title: 'Số mẫu ở trang 1 (rank tốt nhất ≤ 48) — tất cả account và từng acc',
  description: 'Theo tab Ranking: ngày check mới nhất so với ngày check liền trước; một mẫu tính là trang 1 khi có ít nhất 1 keyword ở Page 1. Tăng/giảm = tổng hôm nay − tổng lần check trước.',
  inputs: ['mau_quan_ly'],
  fn: (mau_quan_ly) => {
    const rk = dash.data('rank');
    if (rk.status !== 'ok' || !rk.data?.asin || !rk.data.cot_ngay?.length) return [];
    const ngay = rk.data.cot_ngay;
    const coSo = (m, i) => !!rk.data.asin[m.asin]?.kw.some((k) => k.raw[i]);
    /* "hôm nay" = cột mới nhất có số của ít nhất 1 mẫu quản lý; "hôm qua" = cột có số liền trước (chung cho cả 3 acc) */
    const idx = [];
    for (let i = ngay.length - 1; i >= 0 && idx.length < 2; i--) if (mau_quan_ly.some((m) => coSo(m, i))) idx.push(i);
    if (!idx.length) return [];
    const [i0, i1] = idx;
    const tot = (m, i) => { const b = rk.data.asin[m.asin]; if (!b) return null; let p = null; for (const k of b.kw) { const v = k.pos[i]; if (v != null && (p == null || v < p)) p = v; } return p; };
    const tr1 = (m, i) => { if (i == null) return false; const p = tot(m, i); return p != null && p <= 48; };
    const tinh = (acc, list) => {
      const c0 = list.filter((m) => coSo(m, i0)), chung = list.filter((m) => coSo(m, i0) && i1 != null && coSo(m, i1));
      const moi = c0.filter((m) => i1 == null || !coSo(m, i1));
      const nayC = chung.filter((m) => tr1(m, i0)), quaC = chung.filter((m) => tr1(m, i1));
      return {
        acc, ngay: ngay[i0], ngay_truoc: i1 != null ? ngay[i1] : null, so_mau: list.length, duoc_check: c0.length,
        so: list.filter((m) => tr1(m, i0)).length, so_truoc: i1 != null ? list.filter((m) => tr1(m, i1)).length : null,
        so_chung: chung.length, so_nay_chung: nayC.length, so_qua_chung: quaC.length,
        /* Người dùng chốt 22/11: so thẳng tổng hôm nay với tổng lần check trước (kể cả mẫu mới check). */
        chenh: i1 != null ? list.filter((m) => tr1(m, i0)).length - list.filter((m) => tr1(m, i1)).length : null,
        moi_check: moi.length, moi_tr1: moi.filter((m) => tr1(m, i0)).length,
        vao: list.filter((m) => tr1(m, i0) && !tr1(m, i1)).map((m) => m.ma || m.asin),
        ra: list.filter((m) => !tr1(m, i0) && tr1(m, i1)).map((m) => m.ma || m.asin),
      };
    };
    const accs = [...new Set(mau_quan_ly.map((m) => m.acc))];
    return [tinh('Tất cả account', mau_quan_ly), ...accs.map((a) => tinh(a, mau_quan_ly.filter((m) => m.acc === a)))];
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
  put('dg-items', T, (r) => NB.fN(r.units));
  put('dg-units', T, (r) => d3.format(',.1f')(r.don_ngay) + ' item/ngày');
  put('dg-ads', T, (r) => NB.fUSD(r.ads));
  put('dg-tacos', T, (r) => NB.fP(r.tacos));
  put('dg-ads-pct', T, (r) => `${NB.fN(r.units_ppc)} / ${NB.fN(r.units)} (${NB.fP(r.orders_ads_pct)})`);
  put('dg-ctr', T, (r) => (r.co_ads ? d3.format('.2%')(r.ctr ?? 0) : 'chưa có file ads'));
  put('dg-cr-ads', T, (r) => (r.co_ads ? NB.fP(r.cr_ads) : 'chưa có file ads'));
  put('dg-lai', T, (r) => NB.fUSD(r.loi_nhuan));
  put('dg-co-ban', T, (r) => `${NB.fN(r.co_ban)} / ${NB.fN(r.so_mau)}`);
  put('tk-ton-av', T, (r) => (r.ton_av == null ? 'chưa có file tồn' : NB.fN(r.ton_av)));
  put('tk-ton-res', T, (r) => NB.fN(r.ton_res));
  put('tk-ton-in', T, (r) => NB.fN(r.ton_in));
  put('tk-ton-ngay', T, (r) => (r.ton_ngay ? dmy(r.ton_ngay) : '—'));
  dash.draw('dg-ads-sb', (el) => {
    const r = T();
    el.textContent = !r || !r.sb_ngay ? 'Chưa có Advertising Performance (Sellerboard) trong khoảng này'
      : `Theo Advertising Performance (${r.sb_ngay}/${r.so_ngay} ngày): spend ${NB.fUSD(r.sb_spent)} · PPC sales ${NB.fUSD(r.sb_ppc)} · ACOS ${r.sb_ppc ? NB.fP(r.sb_spent / r.sb_ppc) : '—'} · TACoS ${r.sb_sales ? NB.fP(r.sb_spent / r.sb_sales) : '—'}`;
  });
  const TR = () => {
    const d = dash.data('dg_trang1');
    if (d.status !== 'ok' || !d.data?.length) return null;
    const acc = dash.params().acc ?? '630PM';
    return acc === 'Tất cả' ? d.data[0] : d.data.find((r) => r.acc === acc) ?? d.data[0];
  };
  put('tr1-acc-ten', TR, (r) => (r.acc === 'Tất cả account' ? 'tất cả account' : r.acc));
  put('tr1-so', TR, (r) => NB.fN(r.so));
  put('tr1-ngay', TR, (r) => dmy(r.ngay));
  dash.draw('tr1-acc', (el) => {
    const d = dash.data('dg_trang1');
    el.replaceChildren();
    if (d.status !== 'ok' || !d.data?.length) return;
    for (const r of d.data.slice(1)) {
      const li = document.createElement('li');
      const b = document.createElement('b'); b.textContent = r.acc + ' ' + NB.fN(r.so);
      const c = document.createElement('span');
      c.className = 'tr1-chenh ' + (r.chenh > 0 ? 'tang' : r.chenh < 0 ? 'giam' : 'bang');
      c.textContent = r.chenh == null ? '' : r.chenh > 0 ? ' ▲+' + r.chenh : r.chenh < 0 ? ' ▼' + r.chenh : ' =0';
      li.append(b, c);
      if (r.moi_check) { const m = document.createElement('small'); m.textContent = ` · ${r.moi_check} mới check`; li.append(m); }
      el.append(li);
    }
  });
  put('tr1-check', TR, (r) => (r.moi_check ? `Mới check: ${NB.fN(r.moi_check)} mẫu, ${NB.fN(r.moi_tr1)} ở trang 1 · ` : '') + `${NB.fN(r.duoc_check)}/${NB.fN(r.so_mau)} mẫu có check`);
  dash.draw('tr1-chenh', (el) => {
    const r = TR();
    el.className = 'tr1-chenh';
    if (!r) { el.textContent = 'chưa đọc được tab Ranking'; return; }
    if (r.chenh == null) { el.textContent = 'chưa có ngày check trước để so'; return; }
    el.textContent = (r.chenh > 0 ? '▲ +' : r.chenh < 0 ? '▼ ' : '= ') + r.chenh + ' so với ' + dmy(r.ngay_truoc) + ` (${NB.fN(r.so_truoc)})`;
    el.classList.add(r.chenh > 0 ? 'tang' : r.chenh < 0 ? 'giam' : 'bang');
  });
  dash.draw('tr1-doi', (el) => {
    const r = TR();
    el.textContent = '';
    if (!r || r.chenh == null || (!r.vao.length && !r.ra.length)) return;
    const ngan = (a) => (a.length > 8 ? a.slice(0, 8).join(', ') + ` +${a.length - 8}` : a.join(', '));
    el.textContent = [r.vao.length ? `Vào: ${ngan(r.vao)}` : '', r.ra.length ? `Rớt: ${ngan(r.ra)}` : ''].filter(Boolean).join(' · ');
    el.title = [r.vao.length ? 'Vào trang 1: ' + r.vao.join(', ') : '', r.ra.length ? 'Rớt khỏi trang 1: ' + r.ra.join(', ') : ''].filter(Boolean).join('\n');
  });

  put('mt-muc', MT, (r) => (r.muc_tieu ? NB.fUSD(r.muc_tieu) : 'chưa đặt'));
  put('mt-dat', MT, (r) => NB.fUSD(r.da_dat));
  put('mt-ty-le', MT, (r) => (r.ty_le == null ? '—' : NB.fP(r.ty_le)));
  put('mt-du-kien', MT, (r) => NB.fUSD(r.du_kien) + (r.du_kien_ty_le == null ? '' : ' (' + NB.fP(r.du_kien_ty_le) + ' mục tiêu)'));
  put('mt-can', MT, (r) => (r.can_moi_ngay == null ? '—' : NB.fUSD(r.can_moi_ngay) + '/ngày trong ' + r.con_ngay + ' ngày còn lại'));
  put('mt-khoang', MT, (r) => `${dmy(r.tu)}/${r.tu.slice(0, 4)} → ${dmy(r.den)}/${r.den.slice(0, 4)}`);
  /* Hành trình mùa: 01/11 → 24/12 là ngày kết thúc làm việc */
  const HT_TU = '2026-11-01', HT_DEN = '2026-12-24';
  const homNayVN = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  dash.draw('hanh-trinh', (el) => {
    const nay = homNayVN();
    const tong = Math.round((Date.parse(HT_DEN) - Date.parse(HT_TU)) / 864e5) + 1;
    const thu = Math.min(tong, Math.max(0, Math.round((Date.parse(nay) - Date.parse(HT_TU)) / 864e5) + 1));
    const con = Math.max(0, Math.round((Date.parse(HT_DEN) - Date.parse(nay)) / 864e5));
    el.replaceChildren();
    const chu = document.createElement('div'); chu.className = 'ht-chu';
    const b = document.createElement('b'); b.textContent = 'Hành trình 01/11 → 24/12';
    const s = document.createElement('span');
    s.textContent = nay > HT_DEN ? ' · đã kết thúc làm việc (24/12)' : ` · hôm nay ${dmy(nay)}, ngày ${thu}/${tong} · còn ${con} ngày đến 24/12 (kết thúc làm việc)`;
    chu.append(b, s);
    const thanh = document.createElement('div'); thanh.className = 'ht-thanh'; thanh.setAttribute('role', 'img'); thanh.setAttribute('aria-label', `Đã đi ${thu}/${tong} ngày của hành trình`);
    const da = document.createElement('span'); da.className = 'ht-da'; da.style.width = (thu / tong) * 100 + '%';
    thanh.append(da);
    for (const [d, t, ten] of [['2026-11-27', 'BF', 'Black Friday'], ['2026-11-30', 'CM · hạn đi hàng', 'Cyber Monday — hạn đi hàng muộn nhất'], ['2026-12-24', '24/12', 'Kết thúc làm việc']]) {
      const m = document.createElement('i'); m.className = 'ht-moc'; m.style.left = ((Math.round((Date.parse(d) - Date.parse(HT_TU)) / 864e5) + 0.5) / tong) * 100 + '%'; m.title = ten + ' ' + dmy(d); m.dataset.t = t; thanh.append(m);
    }
    el.append(chu, thanh);
  });
  setInterval(() => { dash.draw('hanh-trinh'); dash.draw('han-di-hang'); }, 10 * 60 * 1000);
  /* Hạn đi hàng muộn nhất: 30/11 */
  const HAN_DI = '2026-11-30';
  dash.draw('han-di-hang', (el) => {
    const nay = homNayVN(), con = Math.round((Date.parse(HAN_DI) - Date.parse(nay)) / 864e5);
    el.classList.toggle('qua', con < 0);
    el.textContent = con > 0 ? `Hạn đi hàng muộn nhất: 30/11 — còn ${con} ngày` : con === 0 ? 'Hôm nay (30/11) là hạn đi hàng muộn nhất' : 'Đã qua hạn đi hàng (30/11) — số dưới đây chỉ để ghi lại';
  });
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
    /* Cột sale chia 2 phần: từ Ads (dưới) + Organic (trên) = tổng sale — trục trái.
       Ads spend là đường, trục riêng bên phải để thấy rõ thay đổi (spend nhỏ hơn sale nhiều lần). */
    const R = d.data.map((r) => { const ppc = Math.min(Math.max(0, r.sales_ppc || 0), r.sales); return { ...r, t: NB.parse(r.ngay), s_ads: ppc, s_org: Math.max(0, r.sales - ppc) }; });
    const fT = (v) => '$' + (v < 1000 ? d3.format(',.2~f')(v) : d3.format('~s')(v));
    /* Trục phải gấp đôi spend lớn nhất: đường ads nằm khoảng nửa dưới–giữa biểu đồ, không chạm đỉnh, không đè lên đầu cột */
    const y2 = d3.scaleLinear().domain([0, Math.max(1, d3.max(R, (r) => r.ads)) * 2]).nice();
    const mr = Math.max(...y2.ticks(5).map((v) => fT(v).length)) * 7 + 14;
    const c = NB.chart(el, { x0: R[0].t, x1: d3.utcDay.offset(R.at(-1).t, 1), yMax: d3.max(R, (r) => r.sales), yFmt: fT, mr, label: 'Sale mỗi ngày (cột, trục trái: organic và từ ads) và ads spend (đường, trục phải) của các mẫu quản lý' });
    c.off = c.slot / 2;
    y2.range(c.y.range());
    const W = R.filter((r) => r.trong_khoang);
    if (W.length) c.svg.insert('rect', ':first-child').attr('x', c.x(W[0].t)).attr('y', 8).attr('width', c.x(d3.utcDay.offset(W.at(-1).t, 1)) - c.x(W[0].t)).attr('height', c.H - 32).style('fill', 'var(--color-panel)');
    const bx = (r) => c.x(r.t) + (c.slot - c.bw) / 2, mo = (r) => (r.trong_khoang ? 1 : 0.45);
    c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', bx).attr('width', c.bw)
      .attr('y', (r) => c.y(r.s_ads)).attr('height', (r) => c.y(0) - c.y(r.s_ads)).style('fill', NB.C(0)).style('opacity', mo);
    c.svg.append('g').selectAll('rect').data(R).join('rect').attr('x', bx).attr('width', c.bw)
      .attr('y', (r) => c.y(r.sales)).attr('height', (r) => c.y(r.s_ads) - c.y(r.sales)).style('fill', 'var(--color-ok)').style('opacity', mo);
    const cx = (r) => c.x(r.t) + c.slot / 2;
    c.svg.append('path').datum(R).attr('d', d3.line().x(cx).y((r) => y2(r.ads))).style('fill', 'none').style('stroke', NB.C(1)).style('stroke-width', 2.2);
    c.svg.append('g').selectAll('circle').data(R.filter((r) => r.ads > 0)).join('circle').attr('cx', cx).attr('cy', (r) => y2(r.ads)).attr('r', 2.6).style('fill', NB.C(1));
    c.svg.append('g').attr('class', 'nb-axis').selectAll('text').data(y2.ticks(5)).join('text').attr('x', c.W - c.mr + 6).attr('y', (v) => y2(v)).attr('dy', '0.32em').attr('text-anchor', 'start').style('fill', NB.C(1)).text(fT);
    NB.hover(el, c, R, (r) => [
      [NB.fDL(r.t)], ['Sale', NB.fUSD(r.sales)], ['· Organic', NB.fUSD(r.s_org), 'var(--color-ok)'], ['· Từ ads', NB.fUSD(r.s_ads), NB.C(0)], ['Ads spend', NB.fUSD(r.ads), NB.C(1), 'line'], ['Lợi nhuận' + (r.lai_uoc_ngay ? ' (ước tính)' : ''), NB.fUSD(r.lai)], ['Orders', NB.fN(r.units)],
      ['TACoS', NB.fP(r.tacos)], ['Orders ads / Total', `${NB.fN(r.units_ppc)} / ${NB.fN(r.units)} (${NB.fP(r.orders_ads_pct)})`],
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
      td(NB.fDL(NB.parse(r.ngay))); td(NB.fUSD(r.sales)); td(NB.fN(r.units)); td(NB.fUSD(r.ads)); td(NB.fP(r.tacos)); td(`${NB.fN(r.units_ppc)} / ${NB.fN(r.units)} (${NB.fP(r.orders_ads_pct)})`);
      td(r.co_ads ? NB.fN(r.impressions) : '—'); td(r.co_ads ? NB.fN(r.clicks) : '—'); td(r.ctr != null ? d3.format('.2%')(r.ctr) : '—'); td(r.cr_ads != null ? NB.fP(r.cr_ads) : '—');
      tb.append(tr);
    }
  });

})();
