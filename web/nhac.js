/* Nhắc cập nhật kết quả bán hàng.
   Quy định: từ 16:30 (giờ Việt Nam) ngày D phải có kết quả ngày D-1 (file Sellerboard + file Ads của từng acc);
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
    const ng = dash.data('ngay'), ad = dash.data('ads_acc'), tk = dash.data('ton_kho'), mq = dash.data('mau_quan_ly');
    if (ng.status !== 'ok' || ad.status !== 'ok' || tk.status !== 'ok' || mq.status !== 'ok') return null;
    const den = NHAC.ngayPhaiCo();
    const accs = [...new Set(mq.data.map((m) => m.acc))];
    const coSB = new Set(ng.data.filter((r) => r.nam === '2026').map((r) => r.acc + '|' + r.ngay));
    const coAds = new Set(ad.data.map((r) => r.acc + '|' + r.ngay));
    const coTon = new Set(tk.data.map((r) => r.acc + '|' + r.ngay));
    const dauAds = {}, dauTon = {};
    for (const r of ad.data) if (!dauAds[r.acc] || r.ngay < dauAds[r.acc]) dauAds[r.acc] = r.ngay;
    for (const r of tk.data) if (!dauTon[r.acc] || r.ngay < dauTon[r.acc]) dauTon[r.acc] = r.ngay;
    /* Xét 7 ngày tới ngày bắt buộc. Ads chỉ đòi từ ngày đầu tiên acc đó có file Ads (riêng ngày bắt buộc thì luôn đòi). */
    const ngays = []; for (let i = 6; i >= 0; i--) ngays.push(day(den, -i));
    const out = { den, sb: {}, ads: {}, ton: {} };
    for (const a of accs) {
      for (const d of ngays) {
        if (d < '2026-11-01') continue;
        if (!coSB.has(a + '|' + d)) (out.sb[d] ??= []).push(a);
        if (!coAds.has(a + '|' + d) && (d === den || (dauAds[a] && d >= dauAds[a]))) (out.ads[d] ??= []).push(a);
        if (!coTon.has(a + '|' + d) && (d === den || (dauTon[a] && d >= dauTon[a]))) (out.ton[d] ??= []).push(a);
      }
    }
    return out;
  }

  function ve(box) {
    const t = thieu();
    if (!t) { box.hidden = true; return; }
    const ngays = [...new Set([...Object.keys(t.sb), ...Object.keys(t.ads), ...Object.keys(t.ton)])].sort();
    if (!ngays.length) { box.hidden = true; return; }
    box.hidden = false;
    box.replaceChildren();
    const chinh = t.sb[t.den] || t.ads[t.den] || t.ton[t.den];
    const tieu = document.createElement('b');
    tieu.textContent = chinh ? `Cập nhật kết quả bán hàng ngày ${dmy(t.den)} (sale, ads, tồn kho)` : 'Còn thiếu kết quả bán hàng những ngày trước';
    box.append(tieu);
    const ul = document.createElement('ul');
    for (const d of ngays.reverse()) {
      const li = document.createElement('li');
      const phan = [];
      if (t.sb[d]) phan.push(`Dashboard (sale): ${t.sb[d].join(', ')}`);
      if (t.ads[d]) phan.push(`Advertising Performance: ${t.ads[d].join(', ')}`);
      if (t.ton[d]) phan.push(`Tồn kho: ${t.ton[d].join(', ')}`);
      li.textContent = `${dmy(d)} — thiếu ${phan.join(' · ')}`;
      ul.append(li);
    }
    box.append(ul);
    const nut = document.createElement('button');
    nut.type = 'button'; nut.className = 'nb-btn-sm'; nut.textContent = 'Mở tab Dữ liệu để tải';
    nut.addEventListener('click', () => { location.hash = '#du-lieu'; });
    box.append(nut);
  }
  dash.draw('nhac-cap-nhat', ve);
  /* Qua mốc 16:30 khi đang mở trang thì thanh nhắc tự hiện */
  setInterval(() => dash.draw('nhac-cap-nhat'), 60 * 1000);
})();
