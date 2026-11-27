/* Nhắc cập nhật kết quả bán hàng.
   Quy định: từ 16:30 (giờ Việt Nam) ngày D phải có kết quả ngày D-1. Acc đã đồng bộ Postgres: sale/ads tự động, chỉ đòi file Dashboard (lãi);
   acc chưa đồng bộ: đòi file Sellerboard + file Ads như cũ;
   trước 16:30 thì chỉ đòi tới ngày D-2. Thiếu thì hiện thanh nhắc ở đầu trang, mọi tab. */
(() => {
  const dmy = (s) => s.slice(8, 10) + '/' + s.slice(5, 7);
  const day = (s, n) => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  /* Giờ hiện tại ở Việt Nam, không phụ thuộc múi giờ máy */
  function bayGioVN() {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(new Date()).map((x) => [x.type, x.value]));
    return { ngay: `${p.year}-${p.month}-${p.day}`, phut: (Number(p.hour) % 24) * 60 + Number(p.minute) };
  }
  window.NHAC = {
    /* Ngày gần nhất bắt buộc phải có số tại thời điểm này */
    ngayPhaiCo() { const n = bayGioVN(); return day(n.ngay, n.phut >= 16 * 60 + 30 ? -1 : -2); },
  };

  function thieu() {
    const ng = dash.data('ngay'), ad = dash.data('ads_acc'), tk = dash.data('ton_kho'), mq = dash.data(dash.duAn ? 'mau_quan_ly' : 'mau_tat_ca');  /* trang dự án: chỉ nhắc store của dự án */
    const ns = dash.data('nguon_sale'), fl = dash.data('ngay_file_lai'), nt = dash.data('pham_vi');
    if ([ng, ad, tk, mq, ns, fl, nt].some((x) => x.status !== 'ok')) return null;
    const den = NHAC.ngayPhaiCo();
    const accs = [...new Set(mq.data.map((m) => m.acc))];
    const pv = ns.data.pham_vi || {};
    const ntn = nt.data.nguon_ton || {};
    /* Acc có tồn kho trên Postgres thì khỏi đòi file tồn; acc không có (vd SEAVEN) vẫn đòi file Stock history */
    const tonPG = (a) => ntn.loai === 'postgres' && (ntn.acc_pg || Object.keys(ntn.cap_nhat || {})).some((x) => x.toLowerCase() === a.toLowerCase());
    /* Acc đã đồng bộ Postgres: sale/ads tự động → chỉ đòi file Dashboard để có LÃI. Acc chưa đồng bộ: đòi như cũ. */
    const coFile = new Set(fl.data.map(([a, d]) => a + '|' + d));
    const coAds = new Set(ad.data.map((r) => r.acc + '|' + r.ngay));
    const dauAds = {}, tonMoi = {};
    for (const r of ad.data) if (!dauAds[r.acc] || r.ngay < dauAds[r.acc]) dauAds[r.acc] = r.ngay;
    for (const r of tk.data) if (!tonMoi[r.acc] || r.ngay > tonMoi[r.acc]) tonMoi[r.acc] = r.ngay;
    const ngays = []; for (let i = 6; i >= 0; i--) ngays.push(day(den, -i));
    const out = { den, sb: {}, ads: {}, ton: {}, tuDong: Object.keys(pv).length > 0, dongBo: ns.data.dong_bo || {} };
    for (const a of accs) {
      const auto = !!pv[a];
      for (const d of ngays) {
        if (d < '2026-11-01') continue;
        if (!coFile.has(a + '|' + d)) (out.sb[d] ??= []).push(a);
        if (auto) { if (!tonPG(a) && d === den && (!tonMoi[a] || tonMoi[a] < den)) (out.ton[d] ??= []).push(a); continue; }
        /* Advertising Performance chỉ là số tổng acc (người dùng chốt 26/11: không quan trọng) → chỉ đòi acc đã từng tải */
        if (dauAds[a] && !coAds.has(a + '|' + d) && d >= dauAds[a]) (out.ads[d] ??= []).push(a);
        if (!tonPG(a) && d === den && (!tonMoi[a] || tonMoi[a] < den)) (out.ton[d] ??= []).push(a);
      }
    }
    return out;
  }

  function ve(box) {
    const t = thieu();
    if (!t) { box.hidden = true; return; }
    const ngays = [...new Set([...Object.keys(t.sb), ...Object.keys(t.ads), ...Object.keys(t.ton)])].sort();
    const loiDB = t.tuDong && t.dongBo.ok === false ? (t.dongBo.loi_chung || Object.values(t.dongBo.loi || {})[0] || 'lỗi') : '';
    if (!ngays.length && !loiDB) { box.hidden = true; return; }
    box.hidden = false;
    box.replaceChildren();
    const chinh = t.sb[t.den] || t.ads[t.den] || t.ton[t.den];
    const tieu = document.createElement('b');
    tieu.textContent = t.tuDong
      ? (chinh ? `Tải file Sellerboard Dashboard ngày ${dmy(t.den)} để có Lãi (sale, ads đã tự đồng bộ)` : 'Còn thiếu file Dashboard (Lãi) những ngày trước')
      : (chinh ? `Cập nhật kết quả bán hàng ngày ${dmy(t.den)} (sale, ads, tồn kho)` : 'Còn thiếu kết quả bán hàng những ngày trước');
    box.append(tieu);
    if (loiDB) { const p = document.createElement('p'); p.textContent = `⚠ Đồng bộ sale/ads từ Postgres lỗi: ${loiDB}. Bấm "Đồng bộ ngay" ở tab Dữ liệu để thử lại.`; box.append(p); }
    /* Hiện tối đa 2 ngày gần nhất; các ngày còn lại gói trong "Xem thêm" (mặc định đóng) */
    const dongNgay = (d) => {
      const li = document.createElement('li');
      const phan = [];
      if (t.sb[d]) phan.push(`${t.tuDong ? 'Dashboard (lãi)' : 'Dashboard (sale)'}: ${t.sb[d].join(', ')}`);
      if (t.ads[d]) phan.push(`Advertising Performance: ${t.ads[d].join(', ')}`);
      if (t.ton[d]) phan.push(`Tồn kho: ${t.ton[d].join(', ')}`);
      li.textContent = `${dmy(d)} — thiếu ${phan.join(' · ')}`;
      return li;
    };
    const ds = ngays.reverse();
    const ul = document.createElement('ul');
    for (const d of ds.slice(0, 2)) ul.append(dongNgay(d));
    box.append(ul);
    if (ds.length > 2) {
      const them = document.createElement('details');
      them.className = 'nhac-them';
      them.open = !!box.dataset.moThem;
      them.addEventListener('toggle', () => { if (them.open) box.dataset.moThem = '1'; else delete box.dataset.moThem; });
      const sm = document.createElement('summary');
      sm.textContent = `Xem thêm ${ds.length - 2} ngày còn thiếu`;
      const ul2 = document.createElement('ul');
      for (const d of ds.slice(2)) ul2.append(dongNgay(d));
      them.append(sm, ul2);
      box.append(them);
    }
    const nut = document.createElement('button');
    nut.type = 'button'; nut.className = 'nb-btn-sm'; nut.textContent = 'Mở tab Dữ liệu để tải';
    nut.addEventListener('click', () => { location.hash = '#du-lieu'; });
    box.append(nut);
  }
  dash.draw('nhac-cap-nhat', ve);
  /* Qua mốc 16:30 khi đang mở trang thì thanh nhắc tự hiện */
  setInterval(() => dash.draw('nhac-cap-nhat'), 60 * 1000);
  /* Trang mở qua giờ đồng bộ (16:30): có lần đồng bộ mới thì tự nạp lại số → bảng tự có cột ngày mới */
  setInterval(async () => {
    const ns = dash.data('nguon_sale');
    if (ns.status !== 'ok' || !Object.keys(ns.data.pham_vi || {}).length) return;
    try {
      const r = await (await fetch('/api/pg/trang-thai')).json();
      if (r.luc && r.luc !== (ns.data.dong_bo || {}).luc) { await API.napLai(); thongBao(`Đã có số sale/ads mới (đồng bộ lúc ${r.luc.slice(11, 16)}).`); }
    } catch {}
  }, 5 * 60 * 1000);
})();
