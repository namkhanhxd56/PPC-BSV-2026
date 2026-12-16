/* Tab Đánh giá — bảng từng mẫu (ảnh, tích chọn xoá, lọc theo cột, cột ngày sổ/đóng, ô điền tay)
   và bảng đi hàng kiểu sheet (Lần 1..N, ngày chọn đi hàng, chọn vùng / copy / dán / xoá). */
(() => {
  const dmy = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
  const key = (r) => r.acc + '|' + r.asin;
  /* Ảnh lưu trên Volume của tool (/anh/acc/asin); chưa chép xong thì tạm lấy từ Drive. */
  const anhUrl = (r, w) => (r.anh_v ? `/anh/${encodeURIComponent(r.acc)}/${r.asin}?v=${r.anh_v}` : r.anh ? (/^https?:/.test(r.anh) ? r.anh : `https://lh3.googleusercontent.com/d/${r.anh}=w${w}`) : '');
  const NHOM_CLS = { 'Ngôi sao': 'sao', 'Bò sữa': 'bo', 'Câu hỏi': 'hoi', 'Con chó': 'cho' };
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const T = () => { const d = dash.data('dg_tong'); return d.status === 'ok' && d.data?.[0] ? d.data[0] : null; };
  /* Cột ngày: từ ngày đầu khoảng tới hôm nay giờ LA (cot_den) — mỗi ngày tự thêm 1 cột, tới 31/12/2026 */
  const cacNgay = () => { const t = T(); const out = []; if (!t) return out; for (let d = t.tu; d <= (t.cot_den || t.den); d = DG.day(d, 1)) out.push(d); return out; };

  /* ---------- trạng thái bảng ---------- */
  /* Nhóm cột Units / Ads: moMuc 0 = thu gọn (biểu đồ nhỏ), 1 = mở theo tuần, 2 = mở theo ngày (kèm cột cộng mỗi tuần) */
  const S = { sap: { f: 'sales', chieu: -1 }, loc: {}, tim: '', nhom: '', chon: new Set(), moMuc: 0 };
  try { const l = JSON.parse(localStorage.getItem('sale-orn-bang') || '{}'); S.moMuc = Number(l.moMuc ?? ((l.moNgay ?? l.moDon) ? 2 : 0)) || 0; } catch {}
  const luuMo = () => { try { localStorage.setItem('sale-orn-bang', JSON.stringify({ moMuc: S.moMuc })); } catch {} };
  /* Tuần thứ Hai -> Chủ nhật trong các ngày đang hiện */
  function cacTuan(ngay) {
    const out = [];
    for (const d of ngay) {
      const t = new Date(d + 'T00:00:00Z').getUTCDay();
      if (!out.length || t === 1) out.push({ t: 'tuan', ds: [] });
      out.at(-1).ds.push(d);
    }
    for (const w of out) { w.a = w.ds[0]; w.b = w.ds.at(-1); }
    return out;
  }
  /* Danh sách cột con đang hiện của nhóm Units / Ads */
  function cotCon(ngay) {
    const W = cacTuan(ngay);
    if (S.moMuc === 1) return W;
    if (S.moMuc === 2) return ngay.map((d) => ({ t: 'ngay', d }));
    return [];
  }

  /* Cột: [khoá, tiêu đề, kiểu, lọc được?] — kiểu quyết định cách hiện và cách lọc */
  const COT = [
    ['chon', '', 'chon', false], ['anh', 'Ảnh', 'anh', false], ['ma', 'Mã', 's', true], ['asin', 'ASIN', 'asin', true], ['nam_2026', 'Năm 2026', 'tay-chk', true], ['sku', 'SKU', 's', true], ['gia', 'Giá', 'usd2', true],
    ['niche', 'Niche', 's', true], ['acc', 'Acc', 's', true], ['nguoi', 'Người QL', 's', true], ['nhom', 'Nhóm', 'nhom', true],
    ['danh_gia', 'Đánh giá', 'tay', true], ['nhom_tay', 'Tự phân nhóm', 'tay-nhom', true],
    ['hanh_dong', 'Hành động tiếp theo', 'tay', true], ['ngay_hanh_dong', 'Ngày hành động', 'tay-ngay', true],
    ['sales', 'Sale ($)', 'usd', true], ['units', 'Units', 'n', true], ['don_ngay', 'Units/ngày', 'n1', true],
    ['NGAY', 'Units / Ads mỗi ngày', 'nhom-ngay', false],
    ['ads', 'Ads spend', 'usd2', true],
    ['orders_ads_pct', 'Ord ads/Total', 'oat', true], ['tacos', 'TACoS', 'p', true], ['ctr', 'CTR', 'p2', true], ['cr_ads', 'CR', 'p', true],
    ['loi_nhuan', 'Lãi', 'usd', true], ['lai_uoc', 'Lãi ước tính', 'usd', true], ['lai_item', 'Lãi / item', 'usd2', true], ['pct_ban', '% đã bán T12', 'p', true], ['pct_hang', '% hàng bán', 'pbar', true],
    ['rank_moi', 'Rank tốt nhất (mới nhất)', 'rank', true], ['nhom_rank', 'Nhóm rank', 'nhomrank', true],
    ['ton_av', 'Available', 'n', true], ['ton_res', 'Reserved', 'n', true], ['ton_in', 'Inbound', 'n', true],
    ['tong_hang', 'Tổng hàng thực', 'n', true], ['hang_dau', 'Hàng ban đầu', 'tay-so', true], ['di_hang', 'Đã đi thêm', 'n', true], ['con_lai_kh', 'Hàng còn lại theo KH', 'n', true],
    ['plan_gross', 'Plan Gross/ngày', 'tay-so', true], ['plan_spend', 'Plan Ads/ngày', 'tay-so', true],
    ['ghi_chu_tay', 'Ghi chú', 'tay', true], ['them', '', 'btn', false],
  ];
  const TEN_COT = Object.fromEntries(COT.map(([f, t]) => [f, t || (f === 'them' ? 'Nút đi hàng' : f === 'chon' ? 'Ô chọn' : f)]));

  /* ---------- cấu hình cột: thứ tự, ẩn, cố định đến cột nào (lưu theo trình duyệt) ---------- */
  const CFG = { thuTu: COT.map((c) => c[0]), an: new Set(), coDinh: 'ma' };
  try {
    const l = JSON.parse(localStorage.getItem('sale-orn-cot') || '{}');
    if (Array.isArray(l.thuTu)) {
      /* Cột mới thêm sau này: chèn ngay sau cột đứng trước nó trong COT (vd SKU cạnh ASIN), không dồn xuống cuối */
      const tt = l.thuTu.filter((f) => TEN_COT[f]);
      COT.forEach(([f], i) => { if (!tt.includes(f)) { const j = i ? tt.indexOf(COT[i - 1][0]) : -1; tt.splice(j + 1, 0, f); } });
      CFG.thuTu = tt;
    }
    if (Array.isArray(l.an)) CFG.an = new Set(l.an.filter((f) => TEN_COT[f] && f !== 'chon'));
    if (l.coDinh && TEN_COT[l.coDinh]) CFG.coDinh = l.coDinh;
  } catch {}
  const LUON_HIEN = new Set(['ton_av']); /* Available luôn hiện, không cho ẩn */
  for (const f of LUON_HIEN) CFG.an.delete(f);
  const luuCot = () => { try { localStorage.setItem('sale-orn-cot', JSON.stringify({ thuTu: CFG.thuTu, an: [...CFG.an], coDinh: CFG.coDinh })); } catch {} };
  /* Cột đang hiện theo thứ tự đã chọn; ô chọn luôn đứng đầu */
  const cotHien = () => ['chon', ...CFG.thuTu.filter((f) => f !== 'chon')].filter((f) => !CFG.an.has(f)).map((f) => COT.find((c) => c[0] === f));
  /* Các cột được cố định: từ đầu tới cột CFG.coDinh, dừng trước nhóm cột ngày */
  function cotCoDinh() {
    const out = [];
    for (const [f, , kieu] of cotHien()) {
      if (kieu === 'nhom-ngay') break;
      out.push(f);
      if (f === CFG.coDinh) return out;
    }
    return CFG.coDinh === 'chon' ? ['chon'] : out.length && !cotHien().some((c) => c[0] === CFG.coDinh) ? out.slice(0, 1) : out;
  }

  /* ---------- lọc kiểu Excel ----------
     S.loc[f] = { vals: Set nhãn được giữ | null, dk: điều kiện số ">10", "10-20"… | '' } */
  const LA_SO = (k) => ['usd', 'usd2', 'n', 'n1', 'p', 'p2', 'pbar'].includes(k);
  const nhan = (r, f) => {
    if (f === 'nhom') return r.nhom ?? 'Chưa đủ số';
    const v = r[f];
    return v == null || String(v).trim() === '' ? '(Trống)' : String(v).trim();
  };
  function dungDk(v, q, kieu) {
    q = (q || '').trim();
    if (!q) return true;
    if (q === '-' || q.toLowerCase() === 'trống') return v == null || v === '';
    if (v == null) return false;
    const x = kieu === 'p' || kieu === 'p2' || kieu === 'pbar' ? v * 100 : v;
    /* Nhiều điều kiện cùng lúc (phải đúng hết): ">1 <2", ">1 và <2", ">1 & <2", ">1; <2", ">1<2" */
    const phan = q.split(/\s*[&;]\s*|\s+(?:và|and)\s+|\s+(?=[<>=])|(?<=[\d%])(?=[<>=])/i).filter(Boolean);
    if (phan.length > 1) return phan.every((p) => dungDk(v, p, kieu));
    const m = q.replace(',', '.').match(/^(>=|<=|>|<|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:-\s*(-?\d+(?:\.\d+)?))?\s*%?$/);
    if (!m) return true;
    const a = Number(m[2]);
    if (m[3] != null) return x >= a && x <= Number(m[3]);
    return { '>': x > a, '<': x < a, '>=': x >= a, '<=': x <= a, '=': Math.abs(x - a) < 1e-9 }[m[1] || '='];
  }
  function qua(r, boQua) {
    if (S.nhom && (r.nhom ?? 'Chưa đủ số') !== S.nhom) return false;
    if (S.tim && ![r.ma, r.asin, r.niche, r.sku, r.rank_kw, r.danh_gia, r.ghi_chu_tay, r.hanh_dong].some((x) => (x || '').toLowerCase().includes(S.tim))) return false;
    for (const [f, l] of Object.entries(S.loc)) {
      if (f === boQua) continue;
      const c = COT.find((x) => x[0] === f);
      if (!c) continue;
      if (l.vals && !l.vals.has(nhan(r, f))) return false;
      if (l.dk && !dungDk(r[f], l.dk, c[2])) return false;
    }
    return true;
  }
  const dangLoc = (f) => !!(S.loc[f] && (S.loc[f].vals || S.loc[f].dk));

  function dong() {
    const d = dash.data('dg_bang');
    if (d.status !== 'ok') return null;
    const R = d.data.filter((r) => qua(r));
    const f = S.sap.f;
    return R.sort((a, b) => {
      const x = a[f], y = b[f];
      if ((x == null || x === '') && (y == null || y === '')) return 0;
      if (x == null || x === '') return 1;
      if (y == null || y === '') return -1;
      return (typeof x === 'string' ? x.localeCompare(y, 'vi') : x - y) * S.sap.chieu;
    });
  }
  window.BANG = { dong, S };

  /* ---------- tiêu đề (một hàng, nút ▾ lọc kiểu Excel) ---------- */
  /* ---------- Lưu lọc + sắp xếp ----------
     Trạng thái hiện tại tự nhớ (sale-orn-loc) để tải lại trang vẫn giữ; bộ lọc đặt tên lưu ở sale-orn-loc-luu (trên trình duyệt này). */
  const chupLoc = () => ({
    sap: { ...S.sap }, tim: S.tim, nhom: S.nhom,
    loc: Object.fromEntries(Object.entries(S.loc).filter(([f]) => dangLoc(f)).map(([f, l]) => [f, { vals: l.vals ? [...l.vals] : null, dk: l.dk || '' }])),
  });
  const apLoc = (x) => {
    if (!x) return;
    if (x.sap?.f) S.sap = { f: x.sap.f, chieu: x.sap.chieu < 0 ? -1 : 1 };
    S.tim = x.tim || ''; S.nhom = x.nhom || '';
    S.loc = Object.fromEntries(Object.entries(x.loc || {}).map(([f, l]) => [f, { vals: l.vals ? new Set(l.vals) : null, dk: l.dk || '' }]));
    for (const i of document.querySelectorAll('#dg-tim')) i.value = S.tim;
    for (const i of document.querySelectorAll('#dg-nhom')) i.value = S.nhom;
  };
  const luuTam = () => { try { localStorage.setItem('sale-orn-loc', JSON.stringify(chupLoc())); } catch {} };
  const dsLuu = () => { try { return JSON.parse(localStorage.getItem('sale-orn-loc-luu') || '{}'); } catch { return {}; } };
  const ghiDsLuu = (d) => { try { localStorage.setItem('sale-orn-loc-luu', JSON.stringify(d)); } catch {} };
  const veLai = () => { luuTam(); dash.draw('dg-bang-head'); dash.draw('dg-bang'); dash.draw('dg-bang-note'); dash.draw('di-luoi'); };
  dash.draw('dg-bang-head', (thead) => {
    const ngay = cacNgay();
    const mo = () => S.moMuc > 0 && ngay.length;
    const coNgay = mo();
    const con = cotCon(ngay);
    const h1 = el('tr'), h2 = coNgay ? el('tr', 'nb-dong-ngay') : null;
    for (const [f, t, kieu, loc] of cotHien()) {
      const xuong = h2 ? 2 : 1;
      if (kieu === 'nhom-ngay') {
        /* 2 nấc mở: Tuần (mỗi tuần 1 cột cộng) và Ngày (từng ngày + cột cộng cuối mỗi tuần); bấm lại nấc đang mở để thu gọn */
        const th = el('th', 'nb-ngay-dau k-' + f);
        th.append(el('span', 'nhom-ngay-ten', t + ' '));
        for (const [n, ten, goi] of [[1, 'Tuần', 'Mở theo tuần (mỗi tuần cộng 1 cột)'], [2, 'Ngày', 'Mở theo từng ngày (không có cột tuần)']]) {
          const b = el('button', 'nb-btn-sm mo-nac' + (S.moMuc === n ? ' bat' : ''), (S.moMuc === n ? '▾ ' : '▸ ') + ten);
          b.type = 'button'; b.title = S.moMuc === n ? 'Thu gọn' : goi; b.setAttribute('aria-pressed', String(S.moMuc === n));
          b.addEventListener('click', (e) => { e.stopPropagation(); S.moMuc = S.moMuc === n ? 0 : n; luuMo(); dash.draw('dg-bang-head'); dash.draw('dg-bang'); });
          th.append(b);
        }
        keoChuyen(th, f);
        if (mo(f)) {
          th.colSpan = con.length;
          for (const x of con) h2.append(x.t === 'ngay' ? el('th', 'nb-ngay', dmy(x.d)) : el('th', 'nb-ngay nb-tuan', `Tuần ${dmy(x.a)}–${dmy(x.b)}`));
        } else th.rowSpan = xuong;
        h1.append(th);
        continue;
      }
      const th = el('th', 'c-' + f + ' k-' + f + (['s', 'asin', 'nhom', 'rank', 'rank2', 'tay', 'tay-nhom', 'nhomrank'].includes(kieu) ? ' trai' : ''));
      const GIAI = { gia: 'Giá theo báo cáo tồn FBA mới nhất trên Postgres (Amazon cập nhật mỗi ngày): Sale price nếu có, không thì Your Price. Mẫu chưa có trong báo cáo FBA thì lấy bản chụp listing. Tự cập nhật mỗi 15 phút; bấm ↻ để lấy lại ngay. Rê chuột vào ô để xem chi tiết.', lai_item: 'Lãi ÷ số item bán trong khoảng ngày đang chọn', pct_ban: 'Tổng hàng bán tháng 12 ÷ (Available + Reserved + Inbound + Tổng hàng bán tháng 12). Tồn lấy ngày tồn mới nhất của acc. Rê chuột vào ô để xem số.', hang_dau: 'Số hàng ban đầu của mẫu, mặc định 100. Gõ số để sửa; xoá trắng là về 100. Dùng để tính Hàng còn lại theo KH, % hàng bán và kết luận hàng ở tab Dự báo', tong_hang: 'Available + Reserved + Inbound, theo file tồn mới nhất của acc', nam_2026: 'Tick nếu sản phẩm có in năm 2026 — ảnh mẫu sẽ hiện nhãn đỏ "2026" ở góc. Lọc cột này để xem riêng mẫu có / không có 2026', hanh_dong: 'Việc cần làm tiếp với mẫu này', ngay_hanh_dong: 'Ngày làm hành động tiếp theo. Gõ ngày hoặc bấm biểu tượng lịch để chọn; ngày đã qua hoặc là hôm nay được tô màu', con_lai_kh: 'Đã đi thêm + Hàng ban đầu − Units đã bán cả mùa (từ 01/11). Âm = đã bán quá số hàng kế hoạch' };
      if (GIAI[f]) th.title = GIAI[f];
      th.rowSpan = xuong;
      if (kieu !== 'chon') { tayKeo(th, f); keoChuyen(th, f); }
      if (kieu === 'chon') {
        const cb = el('input'); cb.type = 'checkbox'; cb.setAttribute('aria-label', 'Chọn tất cả mẫu đang hiện');
        const R = dong() || [];
        cb.checked = R.length > 0 && R.every((r) => S.chon.has(key(r)));
        cb.addEventListener('change', () => { for (const r of dong() || []) cb.checked ? S.chon.add(key(r)) : S.chon.delete(key(r)); dash.draw('dg-bang'); dash.draw('dg-chon'); });
        th.append(cb);
      } else if (t) {
        const o = el('span', 'nb-th');
        const b = el('button', 'nb-sap', t + (S.sap.f === f ? (S.sap.chieu < 0 ? ' ↓' : ' ↑') : ''));
        b.type = 'button'; b.title = 'Sắp xếp';
        b.addEventListener('click', () => { S.sap = { f, chieu: S.sap.f === f ? -S.sap.chieu : -1 }; veLai(); });
        o.append(b);
        if (loc) {
          const fb = el('button', 'nb-loc-nut' + (dangLoc(f) ? ' bat' : ''), dangLoc(f) ? '▼' : '▾');
          fb.type = 'button'; fb.title = dangLoc(f) ? 'Đang lọc — bấm để sửa' : 'Lọc'; fb.setAttribute('aria-label', 'Lọc cột ' + t);
          fb.addEventListener('click', (e) => { e.stopPropagation(); moLoc(fb, f, t, kieu); });
          o.append(fb);
        }
        if (f === 'rank_moi') {
          const sync = el('button', 'nb-sync', '⟳'); sync.type = 'button'; sync.title = 'Đồng bộ rank từ tab Ranking của sheet PPC'; sync.setAttribute('aria-label', sync.title);
          sync.addEventListener('click', async (e) => {
            e.stopPropagation(); sync.classList.add('quay'); sync.disabled = true;
            await API.napRank(true);
            const r = dash.data('rank'); thongBao(r.data?.loi ? 'Không đọc được tab Ranking: ' + r.data.loi : `Đã đồng bộ rank (${r.data?.cot_ngay?.length || 0} ngày check, mới nhất ${dmy(r.data?.cot_ngay?.at(-1))}).`, !!r.data?.loi);
          });
          o.append(sync);
        }
        th.append(o);
      }
      h1.append(th);
    }
    thead.replaceChildren(...(h2 ? [h1, h2] : [h1]));
  });

  /* Hộp lọc: tìm, chọn tất cả, danh sách giá trị có số dòng, điều kiện số, sắp xếp */
  let pop = null;
  const dongPop = () => { pop?.remove(); pop = null; };
  document.addEventListener('mousedown', (e) => { if (pop && !pop.contains(e.target) && !e.target.closest('.nb-loc-nut')) dongPop(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dongPop(); });
  function moLoc(nut, f, t, kieu) {
    if (pop?.dataset.f === f) { dongPop(); return; }
    dongPop();
    const d = dash.data('dg_bang');
    if (d.status !== 'ok') return;
    const dem = new Map();
    for (const r of d.data) if (qua(r, f)) { const k = nhan(r, f); dem.set(k, (dem.get(k) ?? 0) + 1); }
    const so = LA_SO(kieu);
    let ds = [...dem.entries()];
    ds.sort((a, b) => (so ? Number(a[0]) - Number(b[0]) : a[0].localeCompare(b[0], 'vi')));
    const cu = S.loc[f] || {};
    const giu = new Set(cu.vals ?? ds.map((x) => x[0]));
    pop = el('div', 'loc-pop'); pop.dataset.f = f; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Lọc ' + t);
    const r0 = nut.getBoundingClientRect();
    pop.style.top = r0.bottom + window.scrollY + 4 + 'px';
    pop.style.left = Math.max(8, Math.min(window.innerWidth - 300, r0.left + window.scrollX - 120)) + 'px';
    const hang = el('div', 'loc-sap');
    const s1 = el('button', 'nb-btn-sm', so ? 'Nhỏ → lớn' : 'A → Z'), s2 = el('button', 'nb-btn-sm', so ? 'Lớn → nhỏ' : 'Z → A');
    s1.type = s2.type = 'button';
    s1.addEventListener('click', () => { S.sap = { f, chieu: 1 }; dongPop(); veLai(); });
    s2.addEventListener('click', () => { S.sap = { f, chieu: -1 }; dongPop(); veLai(); });
    hang.append(s1, s2); pop.append(hang);
    let dk = null;
    if (so) {
      const lb = el('label', 'loc-dk', 'Điều kiện ');
      dk = el('input'); dk.type = 'text'; dk.value = cu.dk || ''; dk.placeholder = kieu.startsWith('p') ? '>30 <50  (theo %)' : '>1 <2, 10-20, <5';
      dk.title = 'Một điều kiện: >10, <5, >=3, =0, 10-20. Hai đầu: gõ cả hai, vd ">1 <2" hoặc ">1 và <2" (phải đúng cả hai). "-" = ô trống.';
      lb.append(dk); pop.append(lb);
    }
    const tim = el('input', 'loc-tim'); tim.type = 'search'; tim.placeholder = 'Tìm giá trị…'; pop.append(tim);
    const tatCa = el('label', 'loc-muc tat-ca'); const cbAll = el('input'); cbAll.type = 'checkbox'; tatCa.append(cbAll, el('span', null, '(Chọn tất cả)')); pop.append(tatCa);
    const list = el('div', 'loc-list'); pop.append(list);
    const fmt = (k) => (so && k !== '(Trống)' ? (kieu === 'usd' || kieu === 'usd2' ? NB.fUSD(Number(k)) : kieu.startsWith('p') ? NB.fP(Number(k)) : k) : k);
    const cbs = [];
    const ve = () => {
      const q = tim.value.trim().toLowerCase();
      list.replaceChildren();
      cbs.length = 0;
      for (const [k, n] of ds) {
        if (q && !String(fmt(k)).toLowerCase().includes(q)) continue;
        const lb = el('label', 'loc-muc'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = giu.has(k);
        cb.addEventListener('change', () => { cb.checked ? giu.add(k) : giu.delete(k); cbAll.checked = cbs.every((x) => x.checked); });
        cbs.push(cb);
        lb.append(cb, el('span', null, fmt(k)), el('small', null, String(n))); list.append(lb);
      }
      cbAll.checked = cbs.length > 0 && cbs.every((x) => x.checked);
    };
    cbAll.addEventListener('change', () => { for (const cb of cbs) cb.checked = cbAll.checked; const q = tim.value.trim().toLowerCase(); for (const [k] of ds) if (!q || String(fmt(k)).toLowerCase().includes(q)) cbAll.checked ? giu.add(k) : giu.delete(k); });
    tim.addEventListener('input', ve);
    ve();
    const nut2 = el('div', 'loc-nut');
    const ok = el('button', 'nb-btn', 'Lọc'), xoa = el('button', 'nb-btn-sm', 'Bỏ lọc cột này');
    ok.type = xoa.type = 'button';
    ok.addEventListener('click', () => {
      const tatCaGiu = ds.every(([k]) => giu.has(k));
      const l = { vals: tatCaGiu ? null : new Set(giu), dk: dk ? dk.value.trim() : '' };
      if (l.vals || l.dk) S.loc[f] = l; else delete S.loc[f];
      dongPop(); veLai();
    });
    xoa.addEventListener('click', () => { delete S.loc[f]; dongPop(); veLai(); });
    nut2.append(xoa, ok); pop.append(nut2);
    document.body.append(pop);
    (dk || tim).focus();
  }

  /* ---------- kéo giá trị kiểu Excel (Đánh giá, Tự phân nhóm, Ghi chú) ----------
     Nắm ô vuông nhỏ ở góc dưới-phải ô rồi kéo lên/xuống: chép giá trị ô gốc vào các ô cùng cột.
     Chỉ áp vào các dòng đang hiện trong bảng (dòng bị bộ lọc ẩn thì không đụng tới). */
  const KEO = { R: [], dang: null };
  KEO.gan = (c, f, ri, o) => {
    c.dataset.keoF = f; c.dataset.keoI = ri;
    const h = el('span', 'keo-o'); h.title = 'Kéo lên/xuống để chép giá trị sang các dòng đang hiện';
    h.dataset.cap = 'sale.edit'; h.dataset.need = 'edit';
    h.addEventListener('mousedown', (e) => {
      e.preventDefault(); e.stopPropagation();
      KEO.dang = { f, i0: ri, i1: ri, v: o.value.trim(), y: e.clientY, x: e.clientX, khung: c.closest('.nb-table-wrap') };
      document.body.classList.add('dang-keo');
      veKeo();
      requestAnimationFrame(tuCuon);
    });
    c.append(h);
  };
  function veKeo() {
    for (const x of document.querySelectorAll('td.keo-vung')) x.classList.remove('keo-vung');
    const d = KEO.dang; if (!d) return;
    const a = Math.min(d.i0, d.i1), b = Math.max(d.i0, d.i1);
    for (const x of document.querySelectorAll(`td[data-keo-f="${d.f}"]`)) { const i = +x.dataset.keoI; if (i >= a && i <= b) x.classList.add('keo-vung'); }
  }
  /* Dòng dưới con trỏ (theo toạ độ, vì khi tự cuộn chuột đứng yên mà dòng chạy qua) */
  function capNhatDong() {
    const d = KEO.dang; if (!d) return;
    /* Ô cùng cột có dòng chứa toạ độ y; con trỏ nằm trên dòng Tổng / tiêu đề / ngoài bảng thì lấy ô gần nhất còn nhìn thấy */
    const r = d.khung?.getBoundingClientRect();
    const tren = r ? r.top : -Infinity, duoi = r ? r.bottom : Infinity;
    let c = null, gan = Infinity;
    for (const x of document.querySelectorAll(`td[data-keo-f="${d.f}"]`)) {
      const b = x.getBoundingClientRect();
      if (b.bottom < tren || b.top > duoi) continue;
      if (d.y >= b.top && d.y < b.bottom) { c = x; break; }
      const k = d.y < b.top ? b.top - d.y : d.y - b.bottom;
      if (k < gan) { gan = k; c = x; }
    }
    if (c && +c.dataset.keoI !== d.i1) { d.i1 = +c.dataset.keoI; veKeo(); }
  }
  /* Kéo sát mép trên/dưới khung bảng (hoặc cửa sổ) thì tự cuộn; càng sát mép càng nhanh */
  function tuCuon() {
    const d = KEO.dang; if (!d) return;
    const VUNG = 48, buoc = (k) => Math.ceil(((VUNG - k) / VUNG) * 22);
    const r = d.khung?.getBoundingClientRect();
    const tren = Math.max(r ? r.top : 0, 0), duoi = Math.min(r ? r.bottom : innerHeight, innerHeight);
    const head = d.khung?.querySelector('thead')?.getBoundingClientRect().height || 0;
    let dy = 0;
    if (d.y > duoi - VUNG) dy = buoc(Math.max(0, duoi - d.y));
    else if (d.y < tren + head + VUNG) dy = -buoc(Math.max(0, d.y - tren - head));
    if (dy) {
      const truoc = d.khung ? d.khung.scrollTop : 0;
      if (d.khung) d.khung.scrollTop += dy;
      if (!d.khung || d.khung.scrollTop === truoc) window.scrollBy(0, dy);
      capNhatDong();
    }
    requestAnimationFrame(tuCuon);
  }
  document.addEventListener('mousemove', (e) => { const d = KEO.dang; if (!d) return; d.x = e.clientX; d.y = e.clientY; capNhatDong(); });
  document.addEventListener('mouseup', async () => {
    const d = KEO.dang; if (!d) return;
    KEO.dang = null; document.body.classList.remove('dang-keo');
    const a = Math.min(d.i0, d.i1), b = Math.max(d.i0, d.i1);
    const dich = KEO.R.slice(a, b + 1).filter((r) => (r[d.f] || '') !== d.v); /* gồm cả ô gốc nếu vừa gõ mà chưa lưu */
    if (!dich.length) { veKeo(); return; }
    const loi = await ghiNhieu(dich, d.f, d.v);
    for (const x of document.querySelectorAll(`td[data-keo-f="${d.f}"]`)) {
      const r = KEO.R[+x.dataset.keoI]; const o = x.querySelector('input, textarea');
      if (r && o && document.activeElement !== o) o.value = r[d.f] || '';
    }
    veKeo();
    thongBao(loi ? `Đã chép sang ${dich.length - loi} dòng, lỗi ${loi} dòng.` : `Đã chép "${d.v || '(trống)'}" sang ${dich.length} dòng đang hiện.`, !!loi);
  });

  /* ---------- thân bảng ---------- */
  /* Tự lưu khi đang gõ: ngừng gõ 0,8 giây là lưu; rời ô (blur) hoặc đóng/tải lại trang thì lưu ngay */
  const CHO = new Map(); /* key ô → { t: timer, r, truong, o } */
  function henLuu(r, truong, o) {
    const k = key(r) + '|' + truong;
    clearTimeout(CHO.get(k)?.t);
    o.classList.add('dang-go');
    CHO.set(k, { r, truong, o, t: setTimeout(() => { CHO.delete(k); luuTay(r, truong, o.value.trim(), o); }, 800) });
  }
  function luuNgay(r, truong, o) { const k = key(r) + '|' + truong; clearTimeout(CHO.get(k)?.t); CHO.delete(k); luuTay(r, truong, o.value.trim(), o); }
  window.addEventListener('pagehide', () => {
    for (const { r, truong, o, t } of CHO.values()) {
      clearTimeout(t);
      try { fetch('/api/danh-gia', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acc: r.acc, asin: r.asin, truong, gia_tri: o.value.trim() }) }); } catch {}
    }
    CHO.clear();
  });
  window.addEventListener('beforeunload', (e) => { if (CHO.size) { for (const x of CHO.values()) luuNgay(x.r, x.truong, x.o); e.preventDefault(); e.returnValue = ''; } });
  /* Rê chuột vào ảnh mẫu: hiện ảnh to bên cạnh (một khung nổi dùng chung) */
  let phong = null;
  function phongAnh(khung, url, co2026) {
    if (!phong) { phong = el('div', 'anh-phong'); phong.append(el('img')); phong.append(el('span', 'nhan-2026', '2026')); document.body.append(phong); }
    const im = phong.querySelector('img'); if (im.getAttribute('src') !== url) im.src = url;
    phong.querySelector('.nhan-2026').hidden = !co2026;
    const b = khung.getBoundingClientRect(), W = 320, gap = 12;
    let x = b.right + gap; if (x + W > window.innerWidth - 8) x = Math.max(8, b.left - gap - W);
    const y = Math.min(Math.max(8, b.top + b.height / 2 - W / 2), window.innerHeight - W - 8);
    phong.style.left = x + 'px'; phong.style.top = y + 'px'; phong.classList.add('hien');
  }
  function anPhong() { phong?.classList.remove('hien'); }
  window.addEventListener('scroll', anPhong, true);
  async function luuTay(r, truong, v, o) {
    if ((r[truong] || '') === v) { o.classList.remove('dang-go'); return; }
    try {
      await API.post('/api/danh-gia', { acc: r.acc, asin: r.asin, truong, gia_tri: v });
      o.classList.remove('dang-go', 'loi');
      r[truong] = v;
      const src = dash.data('danh_gia_tay').data;
      const i = src.findIndex((x) => x.acc === r.acc && x.asin === r.asin && x.truong === truong);
      if (i >= 0) { if (v) src[i].gia_tri = v; else src.splice(i, 1); } else if (v) src.push({ acc: r.acc, asin: r.asin, truong, gia_tri: v });
      o.classList.add('da-luu'); setTimeout(() => o.classList.remove('da-luu'), 900);
    } catch (e) { thongBao('Không lưu được: ' + e.message, true); o.classList.remove('dang-go'); o.classList.add('loi'); }
  }
  /* Ghi một giá trị vào nhiều dòng (kéo giá trị, xoá nội dung nhiều dòng); trả số dòng lỗi */
  async function ghiNhieu(rows, truong, v) {
    let loi = 0;
    for (let k = 0; k < rows.length; k += 6) {
      await Promise.all(rows.slice(k, k + 6).map(async (r) => {
        try {
          await API.post('/api/danh-gia', { acc: r.acc, asin: r.asin, truong, gia_tri: v });
          r[truong] = v;
          const src = dash.data('danh_gia_tay').data;
          const i = src.findIndex((x) => x.acc === r.acc && x.asin === r.asin && x.truong === truong);
          if (i >= 0) { if (v) src[i].gia_tri = v; else src.splice(i, 1); } else if (v) src.push({ acc: r.acc, asin: r.asin, truong, gia_tri: v });
        } catch { loi += 1; }
      }));
    }
    return loi;
  }
  dash.draw('dg-bang', (tb) => {
    const R = dong();
    tb.replaceChildren();
    if (!R) return;
    KEO.R = R;
    const ngay = cacNgay();
    const tacosMax = Number(dash.params().tacos_max ?? 30) / 100;
    const frag = document.createDocumentFragment();
    for (const [ri, r] of R.entries()) {
      const tr = el('tr');
      if (S.chon.has(key(r))) tr.classList.add('nb-chon');
      let fh = '';
      const td = (txt, cls) => { const c = el('td', ((cls || '') + ' k-' + fh).trim(), txt); tr.append(c); return c; };
      for (const [f, , kieu] of cotHien()) {
        const v = r[f];
        fh = f;
        if (kieu === 'chon') {
          const cb = el('input'); cb.type = 'checkbox'; cb.checked = S.chon.has(key(r)); cb.setAttribute('aria-label', 'Chọn ' + r.ma);
          cb.addEventListener('change', () => { cb.checked ? S.chon.add(key(r)) : S.chon.delete(key(r)); tr.classList.toggle('nb-chon', cb.checked); dash.draw('dg-chon'); });
          td(null, 'c-chon').append(cb); continue;
        }
        if (kieu === 'anh') {
          const c = td(null, 'c-anh');
          const khung = el('div', 'anh-khung');
          if (r.anh_v || r.anh) { khung.addEventListener('mouseenter', () => phongAnh(khung, anhUrl(r, 600), r.nam_2026)); khung.addEventListener('mouseleave', anPhong); const a = el('a'); a.href = anhUrl(r, 900); a.target = '_blank'; a.rel = 'noopener'; const im = el('img'); im.src = anhUrl(r, 140); im.loading = 'lazy'; im.alt = r.ma; im.width = 56; im.height = 56; im.addEventListener('error', () => { a.replaceWith(el('span', 'nb-khong-anh', 'lỗi ảnh')); }); a.append(im); khung.append(a); }
          else khung.append(el('span', 'nb-khong-anh', 'chưa có ảnh'));
          if (r.nam_2026) khung.append(el('span', 'nhan-2026', '2026'));
          const doi = el('label', 'anh-doi', 'Đổi ảnh'); doi.title = 'Tải ảnh mới cho mẫu này (JPG/PNG/WEBP)'; doi.dataset.cap = 'sale.upload'; doi.dataset.need = 'edit';
          const fi = el('input'); fi.type = 'file'; fi.accept = 'image/*'; fi.hidden = true; doi.append(fi);
          fi.addEventListener('change', async () => {
            const f0 = fi.files[0]; if (!f0) return;
            try {
              await API.post('/api/mau/anh-len', f0, { 'X-Acc': encodeURIComponent(r.acc), 'X-Asin': r.asin });
              const v = Math.floor(Date.now() / 1000);
              r.anh_v = v; const m = dash.data('mau_quan_ly').data.find((x) => x.acc === r.acc && x.asin === r.asin); if (m) m.anh_v = v;
              giuCuonChinh(() => dash.draw('dg-bang')); thongBao(`Đã đổi ảnh ${r.ma}.`);
            } catch (e) { thongBao('Không đổi được ảnh: ' + e.message, true); }
          });
          khung.append(doi); c.append(khung);
          continue;
        }
        if (kieu === 'asin') { const c = td(null, 'trai'); const a = el('a', 'nb-asin', r.asin); a.href = 'https://www.amazon.com/dp/' + r.asin; a.target = '_blank'; a.rel = 'noopener'; a.title = 'Mở trang Amazon'; c.append(a);
          const sb = el('button', 'sua-asin');  /* hình bút vẽ bằng CSS ::before → không lẫn vào chữ khi copy ô/cột */ sb.type = 'button'; sb.title = 'Sửa ASIN (nhập nhầm ASIN)'; sb.setAttribute('aria-label', 'Sửa ASIN của ' + (r.ma || r.asin));
          sb.dataset.cap = 'sale.upload'; sb.dataset.need = 'edit';
          sb.addEventListener('click', (e) => { e.stopPropagation(); suaAsin(c, r); });
          c.append(sb); continue; }
        if (kieu === 'nhom-ngay') {
          /* Một ô = orders (trên, tô xanh theo số) + ads spend (dưới). Bấm để mở biểu đồ chi tiết của mẫu. */
          if (S.moMuc > 0) for (const sp of cotCon(ngay)) {
            if (sp.t === 'tuan') {
              /* Cột cộng tuần: units và ads của các ngày trong tuần */
              let x = 0, a = 0, coSo = false, coSoLieu = false;
              for (const d of sp.ds) { if (r.theo_ngay[d] != null) { x += r.theo_ngay[d]; coSoLieu = true; } a += r.ads_theo_ngay[d] || 0; if (r.ngay_co_so && d <= r.ngay_co_so) coSo = true; }
              const c = td(null, 'nb-ngay nb-tuan o2 nb-mo-ct' + (x || a || coSo ? '' : ' rong'));
              const tren = el('span', 'o2-u', coSoLieu || coSo ? NB.fN(x) : ''), duoi = el('span', 'o2-a', a ? '$' + d3.format(',.2f')(a) : '');
              if (x > 0) { const m = Math.min(x / sp.ds.length, 5) / 5; tren.style.background = `color-mix(in srgb, var(--color-ok) ${Math.round(14 + m * 62)}%, var(--color-bg))`; if (m >= 0.8) tren.classList.add('dam'); }
              c.append(tren, duoi); c.title = `Tuần ${dmy(sp.a)}–${dmy(sp.b)} · Units ${x} · Ads $${a.toFixed(2)} — bấm để xem biểu đồ`;
              c.addEventListener('click', () => CT.mo(r));
              continue;
            }
            const d = sp.d;
            const x = r.theo_ngay[d], a = r.ads_theo_ngay[d];
            const c = td(null, 'nb-ngay o2 nb-mo-ct' + (x || a || (r.ngay_co_so && d <= r.ngay_co_so) ? '' : ' rong'));
            /* Ngày đã có số (≤ ngày mới nhất của acc) mà mẫu không bán: hiện 0 */
            const coSo = r.ngay_co_so && d <= r.ngay_co_so;
            const tren = el('span', 'o2-u', x == null ? (coSo ? '0' : '') : NB.fN(x)), duoi = el('span', 'o2-a', a ? '$' + d3.format(',.2f')(a) : '');
            if (x > 0) { const m = Math.min(x, 5) / 5; tren.style.background = `color-mix(in srgb, var(--color-ok) ${Math.round(14 + m * 62)}%, var(--color-bg))`; if (m >= 0.8) tren.classList.add('dam'); }
            c.append(tren, duoi); c.title = `${dmy(d)} · Units ${x ?? 0} · Ads $${(a ?? 0).toFixed(2)} — bấm để xem biểu đồ`;
            c.addEventListener('click', () => CT.mo(r));
          }
          else { const c = td(null, 'nb-mo-ct'); c.title = `Cột xanh lá = units, cột dưới = ads, đường = giá TB (Sale ÷ Units)${r.units ? ' · Giá TB khoảng đang xem $' + (r.sales / r.units).toFixed(2) : ''} — bấm để xem biểu đồ chi tiết`; c.append(spark2(r.theo_ngay, r.ads_theo_ngay, ngay, r.sale_theo_ngay)); c.addEventListener('click', () => CT.mo(r)); }
          continue;
        }
        if (kieu === 'oat') {
          const c = td(r.units ? `${NB.fN(r.units_ppc)} / ${NB.fN(r.units)}` : '—');
          if (r.units) c.append(el('small', null, NB.fP(v)));
          continue;
        }
        if (kieu === 'nhom') {
          const c = td(null, 'trai'); const pill = el('span', 'nb-pill ' + (NHOM_CLS[v] || 'it'), v ?? 'Chưa đủ số'); c.append(pill);
          /* Lịch sử nhóm theo ngày số liệu (bản chụp mỗi ngày) — hiện khi rê chuột; đổi nhóm so với lần trước thì có mũi tên */
          const ls = dash.data('lich_su_nhom'); const hs = ls.status === 'ok' ? ls.data?.nhom?.[key(r)] : null;
          if (hs) {
            const ds = ls.data.ngay.map((d, i) => [d, hs[i]]).filter(([, n]) => n);
            if (ds.length) {
              pill.title = 'Lịch sử nhóm (theo ngày số liệu):\n' + ds.slice(-14).map(([d, n]) => `${dmy(d)}  ${n}`).join('\n');
              const truoc = ds.length > 1 ? ds[ds.length - 2][1] : null;
              if (truoc && truoc !== ds.at(-1)[1]) c.append(el('small', 'nhom-doi', `từ ${truoc}`));
            }
          }
          continue;
        }
        if (kieu === 'rank' || kieu === 'rank2') {
          const c = td(v ?? '—', 'trai nb-name');
          const kw = kieu === 'rank' ? r.rank_kw + (r.rank_sv ? ' (SV ' + NB.fN(r.rank_sv) + ')' : '') : r.rank_tot_kw + (r.rank_tot_ngay ? ' · ' + dmy(r.rank_tot_ngay) : '');
          if (kw.trim()) c.append(el('small', null, kw));
          continue;
        }
        if (kieu === 'tay-nhom') {
          const c = td(null, 'c-tay');
          const o = el('input', 'nhom-o'); o.value = v || ''; o.setAttribute('list', 'ds-nhom-tay'); o.placeholder = 'tự điền…';
          o.setAttribute('aria-label', 'Tự phân nhóm ' + r.ma); o.dataset.cap = 'sale.edit'; o.dataset.need = 'edit';
          o.addEventListener('input', () => henLuu(r, f, o));
          o.addEventListener('change', () => luuNgay(r, f, o));
          o.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); o.blur(); } });
          c.append(o); KEO.gan(c, f, ri, o); continue;
        }
        if (kieu === 'nhomrank') {
          const c = td(null, 'trai');
          const lop = { 'Top 1–15': 'r1', 'Top 16–30': 'r2', 'Top 31–48': 'r3', 'Trang 2': 'r4', 'Trang 3': 'r5', 'Trang 3+': 'r6' }[v] || 'r0';
          c.append(el('span', 'pill-rank ' + lop, v ?? '—'));
          continue;
        }
        if (kieu === 'tay') {
          const c = td(null, 'c-tay');
          const o = el('textarea'); o.rows = 2; o.value = v || ''; o.setAttribute('aria-label', TEN_COT[f] + ' ' + r.ma);
          o.dataset.cap = 'sale.edit'; o.dataset.need = 'edit';
          o.addEventListener('input', () => henLuu(r, f, o));
          o.addEventListener('change', () => luuNgay(r, f, o));
          o.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); o.blur(); } });
          c.append(o); KEO.gan(c, f, ri, o); continue;
        }
        if (kieu === 'tay-so') {
          /* Plan mỗi ngày của mẫu ($) — dùng ở tab So sánh tổng quan (Đạt plan ngày) */
          const c = td(null, 'c-tay c-tay-so');
          const hd = f === 'hang_dau';
          const o = el('input'); o.type = 'text'; o.inputMode = hd ? 'numeric' : 'decimal'; o.value = v ?? ''; o.placeholder = hd ? String(DG.HANG_DAU) : '$';
          o.setAttribute('aria-label', TEN_COT[f] + ' ' + r.ma);
          o.dataset.cap = 'sale.edit'; o.dataset.need = 'edit';
          const sach = () => { const t = o.value.replace(/[$,\s]/g, ''); if (t && (!Number.isFinite(Number(t)) || (hd && Number(t) < 0))) { o.value = ''; return; } o.value = hd && t ? String(Math.round(Number(t))) : t; };
          if (hd) {
            /* Hàng ban đầu: chỉ lưu khi gõ xong (Enter / rời ô), rồi tính lại Hàng còn lại theo KH, % hàng bán, kết luận hàng */
            o.addEventListener('change', async () => {
              sach();
              const moi = o.value === '' || Number(o.value) === DG.HANG_DAU ? '' : o.value;
              if (String(r.hang_dau) === (moi || String(DG.HANG_DAU))) { o.value = String(r.hang_dau); return; }
              await luuTay(r, f, moi, o);
              if (!o.classList.contains('loi')) giuCuonChinh(() => dash.setSources({ danh_gia_tay: dash.data('danh_gia_tay').data }));
            });
          } else {
            o.addEventListener('input', () => henLuu(r, f, o));
            o.addEventListener('change', () => { sach(); luuNgay(r, f, o); });
          }
          o.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); o.blur(); } });
          c.append(o); KEO.gan(c, f, ri, o); continue;
        }
        if (kieu === 'tay-chk') {
          /* Năm 2026: tick nếu sản phẩm có in năm 2026 → hiện nhãn "2026" ở góc ảnh */
          const c = td(null, 'c-tay-chk'); /* không dùng c-tay: c-tay có position: relative, đè mất sticky khi cột được cố định */
          const o = el('input'); o.type = 'checkbox'; o.checked = !!v;
          o.setAttribute('aria-label', TEN_COT[f] + ' ' + r.ma);
          o.dataset.cap = 'sale.edit'; o.dataset.need = 'edit';
          o.addEventListener('change', async () => {
            await luuTay(r, f, o.checked ? 'Có' : '', o);
            const khung = c.parentElement?.querySelector('.anh-khung');
            if (khung) { khung.querySelector('.nhan-2026')?.remove(); if (r.nam_2026) khung.append(el('span', 'nhan-2026', '2026')); }
          });
          c.append(o); continue;
        }
        if (kieu === 'tay-ngay') {
          /* Ngày hành động: gõ ngày hoặc chọn trên lịch; tới hạn (hôm nay hoặc đã qua) thì tô màu */
          const c = td(null, 'c-tay c-tay-ngay');
          const o = el('input'); o.type = 'date'; o.value = /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
          o.setAttribute('aria-label', TEN_COT[f] + ' ' + r.ma);
          o.dataset.cap = 'sale.edit'; o.dataset.need = 'edit';
          const toiHan = () => { const h = DG.homNayLA ? DG.homNayLA() : new Date().toISOString().slice(0, 10); c.classList.toggle('toi-han', !!o.value && o.value <= h); };
          toiHan();
          o.addEventListener('change', () => { toiHan(); luuNgay(r, f, o); });
          c.append(o); KEO.gan(c, f, ri, o); continue;
        }
        if (kieu === 'btn') {
          const b = el('button', 'nb-btn-sm', '+ Đi hàng'); b.type = 'button'; b.dataset.cap = 'sale.edit'; b.dataset.need = 'edit';
          b.addEventListener('click', () => LUOI.toi(r)); td(null).append(b); continue;
        }
        if (f === 'di_hang') {
          const c = td(v ? NB.fN(v) : '—');
          const lan = Object.entries(r.di_lan || {}).sort((a, b) => a[0] - b[0]);
          if (lan.length) c.title = lan.map(([l, n]) => `Lần ${l}: ${NB.fN(n)}`).join('\n');
          continue;
        }
        if (f === 'ma' || f === 'niche' || f === 'sku') {
          const c = td(v || '—', 'trai c-' + f + ' sua-duoc'); c.title = 'Bấm đúp để sửa';
          c.addEventListener('dblclick', () => suaTaiCho(c, r, f));
          continue;
        }
        if (kieu === 's') { td(v || '—', 'trai c-' + f); continue; }
        if (kieu === 'pbar') {
          /* Thanh ngang xanh lá: đã bán ÷ tổng hàng theo KH (quá 100% thì thanh đầy) */
          const c = td(null, 'c-pbar');
          if (v == null) { c.textContent = '—'; continue; }
          const tb = el('div', 'pbar'), fill = el('span', 'pbar-fill');
          fill.style.width = Math.max(0, Math.min(100, v * 100)) + '%';
          tb.append(fill); c.append(tb, el('span', 'pbar-so', NB.fP(v)));
          c.title = `Đã bán ${NB.fN(r.mua_units)} / tổng hàng theo KH ${NB.fN((r.hang_dau ?? DG.HANG_DAU) + (r.di_hang || 0))}`;
          continue;
        }
        const txt = v == null ? '—' : kieu === 'usd' ? NB.fUSD(v) : kieu === 'usd2' ? d3.format('$,.2f')(v).replace('$-', '-$') : kieu === 'n' ? NB.fN(v) : kieu === 'n1' ? d3.format(',.1f')(v) : kieu === 'p' ? NB.fP(v) : kieu === 'p2' ? d3.format('.2%')(v) : v;
        const c = td(txt);
        if (f === 'pct_ban' && r.ton_ngay) {
        c.title = `Bán T12 ${NB.fN(r.t12_units)} ÷ (Available ${NB.fN(r.ton_av)} + Reserved ${NB.fN(r.ton_res)} + Inbound ${NB.fN(r.ton_in)} + bán T12 ${NB.fN(r.t12_units)}) · tồn ngày ${r.ton_ngay.split('-').reverse().join('/')}`;
      }
      if (f === 'gia' && r.gia_ngay) {
          const nd = r.gia_ngay.split('-').reverse().join('/');
          c.title = r.gia_nguon === 'listing' ? `Giá listing (bản chụp ${nd}): ${r.gia_ct}`
            : (r.gia_ct || `Giá bán ngày ${nd}`);
        }
        if (f === 'gia') {
          /* ↻ vẽ bằng CSS ::before → không lẫn vào chữ khi copy ô/cột */
          const tb = el('button', 'tai-gia'); tb.type = 'button'; tb.title = 'Lấy lại giá listing của ASIN này ngay từ Postgres';
          tb.setAttribute('aria-label', 'Lấy lại giá của ' + (r.ma || r.asin)); tb.dataset.cap = 'sale.edit'; tb.dataset.need = 'edit';
          tb.addEventListener('click', (e) => { e.stopPropagation(); taiLaiGia(c, tb, r); });
          c.append(tb);
        }
        if ((f === 'tacos' && v != null && v > tacosMax) || ((f === 'loi_nhuan' || f === 'lai_uoc' || f === 'con_lai_kh') && v < 0)) c.className = 'nb-bad';
      }
      frag.append(tr);
    }
    /* Dòng Tổng (các dòng đang hiện, theo bộ lọc) — dính ở đáy khung bảng */
    const CONG = { sales: 'usd2', units: 'n', loi_nhuan: 'usd2', lai_uoc: 'usd2', ton_av: 'n', ton_res: 'n', ton_in: 'n', tong_hang: 'n', di_hang: 'n', hang_dau: 'n', con_lai_kh: 'n' };
    const trT = el('tr', 'dong-tong');
    let daGhiTen = false;
    for (const [f, , kieu] of cotHien()) {
      if (kieu === 'nhom-ngay') {
        if (S.moMuc > 0) for (const sp of cotCon(ngay)) {
          const ds = sp.t === 'tuan' ? sp.ds : [sp.d];
          const s = R.reduce((t, r) => t + ds.reduce((u, d) => u + (Number(r.theo_ngay[d]) || 0), 0), 0);
          trT.append(el('td', 'nb-ngay k-' + f + (sp.t === 'tuan' ? ' nb-tuan' : ''), s ? NB.fN(s) : ''));
        }
        else trT.append(el('td', 'k-' + f));
        continue;
      }
      let txt = '', s = 0;
      if (CONG[f]) {
        s = R.reduce((t, r) => t + (Number(r[f]) || 0), 0);
        txt = CONG[f] === 'n' ? NB.fN(s) : d3.format('$,.2f')(s).replace('$-', '-$');
      } else if (!daGhiTen && ['ma', 'asin', 'sku', 'niche', 'acc'].includes(f)) { txt = `Tổng ${NB.fN(R.length)} mẫu`; daGhiTen = true; }
      const c = el('td', 'k-' + f + (CONG[f] ? '' : ' trai'), txt);
      if ((f === 'loi_nhuan' || f === 'lai_uoc') && s < 0) c.classList.add('nb-bad');
      trT.append(c);
    }
    frag.append(trT);
    tb.append(frag);
    if (window.AUTHUI) AUTHUI.apply(tb);
    coDinh(tb.closest('table'));
  });
  function giuCuonChinh(fn) {
    const w = document.querySelector('#dg-tung-mau .nb-table-wrap'); const t = w?.scrollTop, l = w?.scrollLeft, y = window.scrollY;
    fn(); if (w) { w.scrollTop = t; w.scrollLeft = l; } window.scrollTo(window.scrollX, y);
  }
  /* Đổi ASIN của mẫu: dữ liệu nhập tay đi theo; server tự kéo lại sale/ads Postgres cho ASIN mới */
  function suaAsin(c, r) {
    if (c.querySelector('input')) return;
    const cu = r.asin, giu = [...c.childNodes];
    const i = el('input', 'sua-o'); i.value = cu; i.maxLength = 10; i.setAttribute('aria-label', 'ASIN mới cho ' + (r.ma || cu));
    c.textContent = ''; c.append(i); i.focus(); i.select();
    let xong = false;
    const tra = () => { c.textContent = ''; c.append(...giu); };
    const ket = async (luu) => {
      if (xong) return; xong = true;
      const v = i.value.trim().toUpperCase();
      if (!luu || v === cu) return tra();
      if (!/^B0[A-Z0-9]{8}$/.test(v)) { tra(); return thongBao('ASIN mới phải dạng B0XXXXXXXX (10 ký tự).', true); }
      if (!confirm(`Đổi ASIN của ${r.ma || ''} (${r.acc}) từ ${cu} sang ${v}?\n\nPhân nhóm, đánh giá, plan, đi hàng, dự báo chỉnh tay và ảnh chuyển sang ASIN mới. Tool sẽ kéo lại sale/ads từ Postgres; số Sellerboard của ASIN mới lấy từ các file đã tải.`)) return tra();
      try {
        const o = await API.post('/api/mau/sua-asin', { acc: r.acc, asin: cu, asin_moi: v });
        thongBao(`Đã đổi ASIN ${o.ma || ''}: ${cu} → ${v}. Đang kéo lại sale/ads từ Postgres…`);
        await API.napLai();
      } catch (e) { tra(); thongBao('Không đổi được ASIN: ' + e.message, true); }
    };
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ket(true); } else if (e.key === 'Escape') ket(false); });
    i.addEventListener('blur', () => ket(true));
  }
  async function taiLaiGia(c, tb, r) {
    if (tb.classList.contains('dang')) return;
    tb.classList.add('dang');
    try {
      const o = await API.post('/api/gia/tai-lai', { acc: r.acc, asin: r.asin });
      Object.assign(r, o);
      const m = dash.data('mau_quan_ly').data.find((x) => x.acc === r.acc && x.asin === r.asin); if (m) Object.assign(m, o);
      const t = [...c.childNodes].find((n) => n.nodeType === 3);
      const txt = d3.format('$,.2f')(o.gia); if (t) t.nodeValue = txt; else c.prepend(txt);
      c.classList.remove('gia-tam');
      c.title = o.gia_nguon === 'listing' ? `Giá listing (bản chụp ${o.gia_ngay.split('-').reverse().join('/')}): ${o.gia_ct}` : o.gia_ct;
      thongBao(`${r.ma || r.asin}: ${txt} — ${o.gia_ct}.`);
    } catch (e) { thongBao(`Không lấy lại được giá ${r.ma || r.asin}: ${e.message}`, true); }
    finally { tb.classList.remove('dang'); }
  }
  function suaTaiCho(c, r, f) {
    if (c.querySelector('input')) return;
    const cu = r[f] || '';
    const i = el('input', 'sua-o'); i.value = cu; c.textContent = ''; c.append(i); i.focus(); i.select();
    let xong = false;
    const ket = async (luu) => {
      if (xong) return; xong = true;
      const v = i.value.trim();
      if (!luu || v === cu) { c.textContent = cu || '—'; return; }
      try {
        await API.post('/api/mau/sua', { acc: r.acc, asin: r.asin, truong: f, gia_tri: v });
        r[f] = v; const m = dash.data('mau_quan_ly').data.find((x) => x.acc === r.acc && x.asin === r.asin); if (m) m[f] = v;
        c.textContent = v || '—'; thongBao(`Đã lưu ${{ ma: 'Mã', sku: 'SKU', niche: 'Niche' }[f] || f} cho ${r.asin}.`);
      } catch (e) { c.textContent = cu || '—'; thongBao('Không lưu được: ' + e.message, true); }
    };
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ket(true); } else if (e.key === 'Escape') ket(false); });
    i.addEventListener('blur', () => ket(true));
  }

  /* ---------- co kéo độ rộng cột: lưu theo trình duyệt ---------- */
  try { S.rong = JSON.parse(localStorage.getItem('sale-orn-rong') || '{}'); } catch { S.rong = {}; }
  const theRong = (() => { const st = document.createElement('style'); st.id = 'do-rong-cot'; document.head.append(st); return st; })();
  function apRong() {
    theRong.textContent = Object.entries(S.rong).map(([f, w]) => `.nb-bang-chinh .k-${f}{box-sizing:border-box;width:${w}px;min-width:${w}px;max-width:${w}px;overflow:hidden;text-overflow:ellipsis;white-space:normal;overflow-wrap:anywhere}`).join('\n');
  }
  apRong();
  function tayKeo(th, f) {
    const h = el('span', 'keo-cot'); h.title = 'Kéo để đổi độ rộng · bấm đúp để về mặc định';
    h.addEventListener('click', (e) => e.stopPropagation());
    h.addEventListener('dblclick', (e) => { e.stopPropagation(); delete S.rong[f]; apRong(); try { localStorage.setItem('sale-orn-rong', JSON.stringify(S.rong)); } catch {} coDinh(th.closest('table')); });
    h.addEventListener('mousedown', (e) => {
      e.preventDefault(); e.stopPropagation();
      const x0 = e.clientX, w0 = th.getBoundingClientRect().width;
      document.body.classList.add('dang-keo');
      const mv = (ev) => { S.rong[f] = Math.max(36, Math.round(w0 + ev.clientX - x0)); apRong(); };
      const up = () => {
        document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); document.body.classList.remove('dang-keo');
        try { localStorage.setItem('sale-orn-rong', JSON.stringify(S.rong)); } catch {}
        coDinh(th.closest('table'));
      };
      document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up);
    });
    th.append(h);
  }

  /* ---------- giữ chuột ở tiêu đề rồi kéo để chuyển cột ---------- */
  let dangKeo = null;
  function keoChuyen(th, f) {
    th.draggable = true;
    th.title = (th.title ? th.title + ' · ' : '') + 'Giữ chuột và kéo để chuyển cột';
    th.addEventListener('dragstart', (e) => {
      if (e.target.closest('.keo-cot')) { e.preventDefault(); return; }
      dangKeo = f; th.classList.add('dang-keo-cot');
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f);
    });
    th.addEventListener('dragend', () => { dangKeo = null; for (const x of document.querySelectorAll('.keo-den-trai, .keo-den-phai, .dang-keo-cot')) x.classList.remove('keo-den-trai', 'keo-den-phai', 'dang-keo-cot'); });
    th.addEventListener('dragover', (e) => {
      if (!dangKeo || dangKeo === f) return;
      e.preventDefault();
      const r = th.getBoundingClientRect(), phai = e.clientX > r.left + r.width / 2;
      th.classList.toggle('keo-den-phai', phai); th.classList.toggle('keo-den-trai', !phai);
    });
    th.addEventListener('dragleave', () => th.classList.remove('keo-den-trai', 'keo-den-phai'));
    th.addEventListener('drop', (e) => {
      e.preventDefault();
      const tu = dangKeo; if (!tu || tu === f) return;
      const r = th.getBoundingClientRect(), phai = e.clientX > r.left + r.width / 2;
      const ds = CFG.thuTu.filter((x) => x !== tu);
      ds.splice(ds.indexOf(f) + (phai ? 1 : 0), 0, tu);
      CFG.thuTu = ds; luuCot(); veLai();
    });
  }
  /* Bảng chọn cột: hiện/ẩn từng cột, cố định đến cột nào, về mặc định */
  let popCot = null;
  const dongCot = () => { popCot?.remove(); popCot = null; };
  document.addEventListener('mousedown', (e) => { if (popCot && !popCot.contains(e.target) && e.target.id !== 'dg-cot-nut') dongCot(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dongCot(); });
  for (const nut of document.querySelectorAll('#dg-cot-nut')) nut.addEventListener('click', () => {
    if (popCot) { dongCot(); return; }
    popCot = el('div', 'cot-pop'); popCot.setAttribute('role', 'dialog'); popCot.setAttribute('aria-label', 'Chọn cột');
    const r0 = nut.getBoundingClientRect();
    popCot.style.top = r0.bottom + window.scrollY + 4 + 'px';
    popCot.style.left = Math.max(8, Math.min(window.innerWidth - 316, r0.left + window.scrollX)) + 'px';
    const lbF = el('label', 'loc-dk', 'Cố định đến cột ');
    const sel = el('select', 'dash-select');
    const ve = () => {
      sel.replaceChildren();
      for (const [f, , kieu] of cotHien()) { if (kieu === 'nhom-ngay') break; const o = new Option(TEN_COT[f], f); sel.append(o); }
      sel.value = cotCoDinh().at(-1) || 'chon';
    };
    sel.addEventListener('change', () => { CFG.coDinh = sel.value; luuCot(); coDinh(document.querySelector('.nb-bang-chinh')); });
    lbF.append(sel); popCot.append(lbF);
    popCot.append(el('p', 'nb-sub', 'Tích để hiện cột, bỏ tích để ẩn. Đổi thứ tự: giữ chuột ở tiêu đề cột trên bảng rồi kéo sang trái/phải.'));
    const ds = el('div', 'cot-ds');
    for (const f of CFG.thuTu) {
      if (f === 'chon') continue;
      const lb = el('label', 'cot-muc'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = !CFG.an.has(f);
      if (LUON_HIEN.has(f)) { cb.checked = true; cb.disabled = true; lb.title = 'Cột này luôn hiện'; }
      cb.addEventListener('change', () => { cb.checked ? CFG.an.delete(f) : CFG.an.add(f); luuCot(); veLai(); ve(); });
      lb.append(cb, el('span', null, TEN_COT[f])); ds.append(lb);
    }
    popCot.append(ds);
    const md = el('button', 'nb-btn-sm', 'Về mặc định (hiện hết, thứ tự gốc, cố định đến Mã)'); md.type = 'button';
    md.addEventListener('click', () => { CFG.thuTu = COT.map((c) => c[0]); CFG.an = new Set(); CFG.coDinh = 'ma'; luuCot(); dongCot(); veLai(); });
    popCot.append(md);
    ve();
    document.body.append(popCot);
  });

  /* Cố định 3 cột đầu (chọn, ảnh, mã) + hàng tiêu đề: đo độ rộng thật rồi đặt left/top,
     để tiêu đề và thân bảng luôn thẳng hàng khi cuộn ngang và dọc. */
  function coDinh(table) {
    if (!table) return;
    const h1 = table.tHead?.rows[0];
    if (!h1) return;
    for (const c of table.querySelectorAll('.co-dinh')) { c.classList.remove('co-dinh', 'co-dinh-cuoi'); c.style.left = ''; }
    let left = 0;
    const ds = cotCoDinh();
    ds.forEach((f, i) => {
      const th = h1.querySelector('th.k-' + f);
      if (!th) return;
      for (const c of table.querySelectorAll('th.k-' + f + ', td.k-' + f)) { c.style.left = left + 'px'; c.classList.add('co-dinh'); if (i === ds.length - 1) c.classList.add('co-dinh-cuoi'); }
      left += th.getBoundingClientRect().width;
    });
    const h2 = table.tHead.rows[1];
    if (h2) { const top = h1.getBoundingClientRect().height; for (const th of h2.cells) th.style.top = top + 'px'; }
  }
  window.addEventListener('resize', () => coDinh(document.querySelector('.nb-bang-chinh')));
  /* Biểu đồ nhỏ 2 tầng: orders (cột xanh, phía trên) và ads spend (cột cam, phía dưới) */
  function spark2(u, a, days, s = {}) {
    const vu = days.map((d) => u[d] ?? 0), va = days.map((d) => a[d] ?? 0);
    /* Giá TB mỗi ngày = Sale ÷ Units, vẽ đường mảnh trên nửa trên (thang riêng) */
    const vg = days.map((d, i) => (vu[i] > 0 && s[d] != null ? s[d] / vu[i] : null));
    const w = Math.max(56, days.length * 7), h = 34, mid = 18, mu = Math.max(1, ...vu), ma = Math.max(0.01, ...va), bw = w / Math.max(1, days.length);
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Orders mỗi ngày: ' + vu.join(', ') + '; ads mỗi ngày: ' + va.map((v) => v.toFixed(2)).join(', '));
    days.forEach((_, i) => {
      const c1 = document.createElementNS(ns, 'rect'), h1 = Math.max(vu[i] ? 2 : 1, (vu[i] / mu) * (mid - 2));
      c1.setAttribute('x', i * bw + 0.5); c1.setAttribute('width', Math.max(1, bw - 1)); c1.setAttribute('y', mid - 1 - h1); c1.setAttribute('height', h1);
      c1.style.fill = vu[i] ? 'var(--color-ok)' : 'var(--color-border-line)'; svg.append(c1);
      const c2 = document.createElementNS(ns, 'rect'), h2 = Math.max(va[i] ? 2 : 0, (va[i] / ma) * (h - mid - 1));
      c2.setAttribute('x', i * bw + 0.5); c2.setAttribute('width', Math.max(1, bw - 1)); c2.setAttribute('y', mid + 1); c2.setAttribute('height', h2);
      c2.style.fill = NB.C(1); c2.style.opacity = '.8'; svg.append(c2);
    });
    const coG = vg.filter((v) => v != null);
    if (coG.length) {
      const mg = Math.max(...coG), ng = Math.min(...coG), pad = mg - ng < 0.01 ? 1 : 0;
      const yg = (v) => 2 + (1 - (v - ng + pad / 2) / (mg - ng + pad)) * (mid - 5);
      let dd = '', moi = true;
      vg.forEach((v, i) => { if (v == null) { moi = true; return; } dd += (moi ? 'M' : 'L') + (i * bw + bw / 2).toFixed(1) + ',' + yg(v).toFixed(1); moi = false; });
      const p = document.createElementNS(ns, 'path'); p.setAttribute('d', dd); p.style.fill = 'none'; p.style.stroke = NB.C(4); p.style.strokeWidth = '1.4'; svg.append(p);
      vg.forEach((v, i) => { if (v == null) return; const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', i * bw + bw / 2); c.setAttribute('cy', yg(v)); c.setAttribute('r', 1.4); c.style.fill = NB.C(4); svg.append(c); });
      const tu = d3.sum(days, (d) => s[d] || 0), mu2 = d3.sum(vu);
      svg.setAttribute('aria-label', svg.getAttribute('aria-label') + `; giá TB ${mu2 ? '$' + (tu / mu2).toFixed(2) : '—'}`);
    }
    return svg;
  }
  function spark(o, days, tien) {
    const vals = days.map((d) => o[d] ?? 0);
    const w = Math.max(48, vals.length * 6), h = 22, mx = Math.max(tien ? 0.01 : 1, ...vals);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', (tien ? 'Ads mỗi ngày: ' : 'Orders mỗi ngày: ') + vals.map((v) => (tien ? v.toFixed(2) : v)).join(', '));
    vals.forEach((v, i) => { const r = document.createElementNS(svg.namespaceURI, 'rect'); const bh = Math.max(v ? 2 : 1, (v / mx) * (h - 2)); r.setAttribute('x', i * (w / vals.length) + 0.5); r.setAttribute('width', Math.max(1, w / vals.length - 1)); r.setAttribute('y', h - bh); r.setAttribute('height', bh); r.style.fill = v ? (tien ? NB.C(1) : NB.C(0)) : 'var(--color-border-line)'; svg.append(r); });
    return svg;
  }
  dash.draw('dg-bang-note', (p) => {
    const R = dong();
    const n = Object.keys(S.loc).filter(dangLoc).length;
    p.textContent = R ? `${NB.fN(R.length)} mẫu${n ? ` (đang lọc ${n} cột — nút ▼ đậm)` : ''}. Bấm ▾ cạnh tiêu đề để lọc như Excel (tích giá trị, cột số có ô điều kiện ">10", "10-20"); bấm tên cột để sắp xếp. Copy: kéo chuột chọn ô, Cmd/Ctrl + bấm tiêu đề chọn cột (Shift chọn nhiều cột), Cmd/Ctrl + C; tích dòng rồi bấm "Copy dòng đã chọn".` : '';
  });

  /* ---------- thanh chọn + xoá ---------- */
  dash.draw('dg-chon', (box) => {
    box.hidden = S.chon.size === 0;
    const n = box.querySelector('[data-so]'); if (n) n.textContent = NB.fN(S.chon.size);
  });
  for (const b of document.querySelectorAll('#dg-bo-chon')) b.addEventListener('click', () => { S.chon.clear(); dash.draw('dg-bang'); dash.draw('dg-bang-head'); dash.draw('dg-chon'); });
  for (const b of document.querySelectorAll('#dg-xoa-chon')) b.addEventListener('click', async () => {
    if (!b.dataset.chac) { b.dataset.chac = '1'; b.textContent = `Bấm lần nữa để xoá ${S.chon.size} mẫu khỏi danh sách`; setTimeout(() => { delete b.dataset.chac; b.textContent = 'Xoá khỏi danh sách quản lý'; }, 4000); return; }
    delete b.dataset.chac; b.disabled = true;
    const items = [...S.chon].map((k) => { const [acc, asin] = k.split('|'); return { acc, asin }; });
    try {
      const r = await API.post('/api/mau/xoa', { items });
      S.chon.clear(); thongBao(`Đã xoá ${r.so_mau} mẫu khỏi danh sách. Lần "Nhập lại từ Sheet1" sau sẽ không thêm lại; muốn dùng lại thì thêm tay ở tab Dữ liệu.`);
      await API.napLai();
    } catch (e) { thongBao('Không xoá được: ' + e.message, true); }
    b.disabled = false; b.textContent = 'Xoá khỏi danh sách quản lý';
  });
  /* Chọn vùng ô (kéo chuột hoặc Shift + bấm) rồi nhấn Delete / Backspace: xoá nội dung Đánh giá / Ghi chú / Tự phân nhóm trong vùng */
  document.addEventListener('keydown', async (e) => {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    const a = document.activeElement;
    if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
    const table = document.querySelector('table.nb-bang-chinh');
    if (!table || !window.CHON) return;
    const o = CHON.oDangChon(table).filter((td) => td.dataset.keoF);
    if (!o.length) return;
    e.preventDefault();
    const theoCot = {};
    for (const td of o) { const r = KEO.R[+td.dataset.keoI]; if (r && (r[td.dataset.keoF] || '') !== '') (theoCot[td.dataset.keoF] ??= []).push(r); }
    const n = Object.values(theoCot).reduce((t, x) => t + x.length, 0);
    if (!n) { thongBao('Các ô đã chọn đều trống.'); return; }
    let loi = 0;
    for (const [f, ds] of Object.entries(theoCot)) loi += await ghiNhieu(ds, f, '');
    for (const td of o) { const r = KEO.R[+td.dataset.keoI], i = td.querySelector('input, textarea'); if (r && i) i.value = r[td.dataset.keoF] || ''; }
    thongBao(loi ? `Đã xoá ${n - loi} ô, lỗi ${loi} ô.` : `Đã xoá nội dung ${n} ô.`, !!loi);
  });
  for (const i of document.querySelectorAll('#dg-tim')) i.addEventListener('input', () => { S.tim = i.value.trim().toLowerCase(); luuTam(); dash.draw('dg-bang'); dash.draw('dg-bang-note'); dash.draw('di-luoi'); });
  for (const i of document.querySelectorAll('#dg-nhom')) i.addEventListener('change', () => { S.nhom = i.value; luuTam(); dash.draw('dg-bang'); dash.draw('dg-bang-note'); dash.draw('di-luoi'); });
  for (const b of document.querySelectorAll('#dg-xoa-loc')) b.addEventListener('click', () => { S.loc = {}; S.tim = ''; S.nhom = ''; for (const i of document.querySelectorAll('#dg-tim, #dg-nhom')) i.value = ''; veLai(); });
  /* Bộ lọc đã lưu: chọn để áp, "Lưu bộ lọc" đặt tên cho lọc + sắp xếp đang dùng, "Xoá" bỏ bộ đang chọn */
  const selLuu = document.getElementById('dg-loc-luu');
  const veDsLuu = (chon) => {
    if (!selLuu) return;
    const d = dsLuu();
    selLuu.textContent = '';
    selLuu.append(new Option(Object.keys(d).length ? '— Chọn bộ lọc đã lưu —' : '(chưa lưu bộ lọc nào)', ''));
    for (const k of Object.keys(d).sort((a, b) => a.localeCompare(b, 'vi'))) selLuu.append(new Option(k, k));
    selLuu.value = chon && d[chon] ? chon : '';
    const xoaB = document.getElementById('dg-loc-xoa'); if (xoaB) xoaB.disabled = !selLuu.value;
  };
  const moTa = (x) => {
    const tenCot = (f) => (COT.find((c) => c[0] === f) || [f, f])[1];
    const p = [];
    if (x.sap?.f) p.push(`sắp ${tenCot(x.sap.f)} ${x.sap.chieu < 0 ? '↓' : '↑'}`);
    const n = Object.keys(x.loc || {}).length; if (n) p.push(`lọc ${n} cột: ${Object.keys(x.loc).map(tenCot).join(', ')}`);
    if (x.nhom) p.push(`nhóm ${x.nhom}`); if (x.tim) p.push(`tìm "${x.tim}"`);
    return p.join(' · ');
  };
  if (selLuu) {
    veDsLuu();
    selLuu.addEventListener('change', () => {
      const x = dsLuu()[selLuu.value];
      document.getElementById('dg-loc-xoa').disabled = !selLuu.value;
      if (!x) return;
      apLoc(x); veLai(); thongBao(`Đã áp bộ lọc "${selLuu.value}": ${moTa(x) || 'không lọc'}.`);
    });
    document.getElementById('dg-loc-luu-nut')?.addEventListener('click', () => {
      const x = chupLoc();
      const ten = (prompt(`Đặt tên cho bộ lọc + sắp xếp đang dùng (${moTa(x) || 'chưa lọc gì'}):`, selLuu.value || '') || '').trim().slice(0, 60);
      if (!ten) return;
      const d = dsLuu();
      if (d[ten] && ten !== selLuu.value && !confirm(`Đã có bộ lọc "${ten}". Ghi đè?`)) return;
      d[ten] = x; ghiDsLuu(d); veDsLuu(ten);
      thongBao(`Đã lưu bộ lọc "${ten}" (${moTa(x) || 'không lọc'}). Lưu trên trình duyệt này.`);
    });
    document.getElementById('dg-loc-xoa')?.addEventListener('click', () => {
      const ten = selLuu.value; if (!ten) return;
      const d = dsLuu(); delete d[ten]; ghiDsLuu(d); veDsLuu();
      thongBao(`Đã xoá bộ lọc "${ten}" khỏi danh sách đã lưu. Bảng giữ nguyên lọc đang dùng.`);
    });
  }
  /* Tải lại trang: áp lại lọc + sắp xếp lần trước */
  try { apLoc(JSON.parse(localStorage.getItem('sale-orn-loc') || 'null')); } catch {}
})();

/* =================== Bảng đi hàng kiểu sheet =================== */
window.LUOI = (() => {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const CO_DINH = [['ma', 'Mã'], ['asin', 'ASIN'], ['acc', 'Acc'], ['niche', 'Niche'], ['du_bao_units', 'Dự báo còn lại']];
  let rows = [], lans = [], sel = { r0: 0, c0: CO_DINH.length, r1: 0, c1: CO_DINH.length }, dangSua = null, keo = false;
  const soCot = () => CO_DINH.length + lans.length + 1;
  const laSua = (c) => c >= CO_DINH.length && c < CO_DINH.length + lans.length;
  const lanCua = (c) => lans[c - CO_DINH.length];
  const vungChon = () => ({ ra: Math.min(sel.r0, sel.r1), rb: Math.max(sel.r0, sel.r1), ca: Math.min(sel.c0, sel.c1), cb: Math.max(sel.c0, sel.c1) });
  function giaTri(r, c) {
    const o = rows[r];
    if (!o) return '';
    if (c < CO_DINH.length) { const v = o[CO_DINH[c][0]]; return v == null ? '' : String(v); }
    if (laSua(c)) { const v = o.di_lan?.[lanCua(c)]; return v == null ? '' : String(v); }
    const t = Object.values(o.di_lan || {}).reduce((s, x) => s + Number(x), 0);
    return t ? String(t) : '';
  }
  /* Ô đếm tổng phía trên bảng: tổng đã đặt (các dòng đang hiện) + tổng vùng đang chọn như thanh SUM của Google Sheets */
  let tongBang = { sl: 0, o: 0, mau: 0, lan: 0 };
  function veTong() {
    const box = document.getElementById('di-tong');
    if (!box) return;
    const { ra, rb, ca, cb } = vungChon();
    let s = 0, n = 0;
    for (let r = ra; r <= rb; r++) for (let c = Math.max(ca, CO_DINH.length); c <= cb; c++) { const v = giaTri(r, c); if (v !== '') { s += Number(v); n += 1; } }
    const nhieu = rb > ra || cb > ca;
    box.replaceChildren();
    const a = el('span'); a.append('Tổng đã đặt: ', el('b', null, NB.fN(tongBang.sl)), ` cái · ${NB.fN(tongBang.o)} ô · ${NB.fN(tongBang.mau)} mẫu · ${tongBang.lan} lần`);
    box.append(a);
    if (nhieu && n) { const b = el('span', 'chon-sum'); b.append('Vùng chọn: Tổng ', el('b', null, NB.fN(s)), ` · Đếm ${NB.fN(n)} ô · TB ${NB.fN(Math.round(s / n))}`); box.append(b); }
  }
  function veChon(bang) {
    veTong();
    const { ra, rb, ca, cb } = vungChon();
    for (const td of bang.querySelectorAll('td[data-r]')) {
      const r = +td.dataset.r, c = +td.dataset.c;
      td.classList.toggle('chon', r >= ra && r <= rb && c >= ca && c <= cb);
      td.classList.toggle('dau', r === sel.r1 && c === sel.c1);
    }
  }
  async function ghi(items) {
    if (!items.length) return;
    try {
      await API.post('/api/di-hang/o', { items: items.map(({ acc, asin, lan, so_luong }) => ({ acc, asin, lan, so_luong })) });
      const src = dash.data('di_sl').data;
      for (const it of items) {
        const i = src.findIndex((x) => x.acc === it.acc && x.asin === it.asin && x.lan === it.lan);
        if (it.so_luong === null) { if (i >= 0) src.splice(i, 1); }
        else if (i >= 0) src[i].so_luong = it.so_luong; else src.push({ acc: it.acc, asin: it.asin, lan: it.lan, so_luong: it.so_luong });
      }
      /* Không tính lại cả trang: sửa thẳng các dòng đang có rồi vẽ lại 2 bảng, giữ nguyên chỗ cuộn. */
      const R = dash.data('dg_bang').data || [];
      for (const it of items) {
        const o = R.find((x) => x.acc === it.acc && x.asin === it.asin);
        if (!o) continue;
        o.di_lan = { ...(o.di_lan || {}) };
        if (it.so_luong === null) delete o.di_lan[it.lan]; else o.di_lan[it.lan] = it.so_luong;
        o.di_hang = Object.values(o.di_lan).reduce((t, x) => t + Number(x), 0);
      }
      giuCuon(() => { dash.draw('dg-bang'); dash.draw('di-luoi'); });
      thongBao(`Đã lưu ${items.length} ô đi hàng.`);
    } catch (e) { thongBao('Không lưu được ô đi hàng: ' + e.message, true); dash.redraw(); }
  }
  function giuCuon(fn) {
    const wraps = [...document.querySelectorAll('#tab-danh-gia .nb-table-wrap')].map((w) => [w, w.scrollTop, w.scrollLeft]);
    const y = window.scrollY, x = window.scrollX;
    fn();
    for (const [w, t, l] of wraps) { w.scrollTop = t; w.scrollLeft = l; }
    window.scrollTo(x, y);
  }
  const soHoa = (t) => { t = String(t ?? '').trim().replace(/[,\s]/g, ''); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? Math.round(n) : undefined; };
  function datO(r, c, t, gom) {
    if (!laSua(c) || !rows[r]) return;
    const v = soHoa(t);
    if (v === undefined) return;
    const o = rows[r];
    gom.push({ acc: o.acc, asin: o.asin, lan: lanCua(c), so_luong: v });
  }
  function batDauSua(bang, ban_dau) {
    const td = bang.querySelector(`td[data-r="${sel.r1}"][data-c="${sel.c1}"]`);
    if (!td || !laSua(sel.c1)) return;
    const i = el('input', 'luoi-sua'); i.value = ban_dau ?? giaTri(sel.r1, sel.c1); i.inputMode = 'numeric';
    td.textContent = ''; td.append(i); i.focus(); if (ban_dau == null) i.select();
    dangSua = { r: sel.r1, c: sel.c1, i };
    const xong = (luu, buoc) => {
      if (!dangSua) return;
      const { r, c } = dangSua; dangSua = null;
      if (luu) { const g = []; datO(r, c, i.value, g); if (g.length && String(g[0].so_luong ?? '') !== giaTri(r, c)) ghi(g); else dash.draw('di-luoi'); }
      else dash.draw('di-luoi');
      if (buoc) { sel.r0 = sel.r1 = Math.min(rows.length - 1, Math.max(0, r + buoc[0])); sel.c0 = sel.c1 = Math.min(soCot() - 1, Math.max(0, c + buoc[1])); }
      setTimeout(() => { veChon(bang); bang.focus(); }, 0);
    };
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); xong(true, [1, 0]); }
      else if (e.key === 'Tab') { e.preventDefault(); xong(true, [0, e.shiftKey ? -1 : 1]); }
      else if (e.key === 'Escape') { e.preventDefault(); xong(false); }
      e.stopPropagation();
    });
    i.addEventListener('blur', () => xong(true));
  }

  dash.draw('di-luoi', (bang) => {
    const d = dash.data('dg_bang'), dot = dash.data('dot_di');
    if (d.status !== 'ok' || dot.status !== 'ok') { bang.replaceChildren(); return; }
    if (dangSua) return; /* đang gõ thì không vẽ lại để khỏi mất chữ */
    rows = window.BANG?.dong() || [];
    lans = [...new Set([...dot.data.map((x) => x.lan), 1, 2, 3, 4, 5, 6])].sort((a, b) => a - b);
    const ngay = Object.fromEntries(dot.data.map((x) => [x.lan, x.ngay]));
    const thead = el('thead'), h1 = el('tr'), h2 = el('tr', 'luoi-ngay');
    CO_DINH.forEach(([, t], c) => { const th = el('th', 'luoi-cot', t); th.addEventListener('click', () => chonCot(c)); h1.append(th); h2.append(el('th', null, c === 0 ? 'Ngày chọn đi hàng →' : '')); });
    lans.forEach((l, k) => {
      const c = CO_DINH.length + k;
      const th = el('th', 'luoi-cot', 'Lần ' + l); th.title = 'Bấm để chọn cả cột'; th.addEventListener('click', () => chonCot(c)); h1.append(th);
      const t2 = el('th'); const di = el('input'); di.type = 'date'; di.value = ngay[l] || ''; di.setAttribute('aria-label', 'Ngày chọn đi hàng lần ' + l);
      di.dataset.cap = 'sale.edit'; di.dataset.need = 'edit';
      di.addEventListener('change', async () => {
        if (di.value && !di.validity.valid) return;
        try { await API.post('/api/di-hang/dot', { lan: l, ngay: di.value }); const src = dash.data('dot_di').data; const o = src.find((x) => x.lan === l); if (o) o.ngay = di.value; else src.push({ lan: l, ngay: di.value }); thongBao(`Đã lưu ngày đi hàng lần ${l}.`); }
        catch (e) { thongBao('Không lưu được ngày: ' + e.message, true); }
      });
      t2.append(di); h2.append(t2);
    });
    const thT = el('th', 'luoi-cot', 'Tổng'); thT.addEventListener('click', () => chonCot(soCot() - 1)); h1.append(thT); h2.append(el('th'));
    thead.append(h1, h2);
    const tbody = el('tbody');
    const tong = Array(lans.length + 1).fill(0);
    rows.forEach((o, r) => {
      const tr = el('tr');
      for (let c = 0; c < soCot(); c++) {
        const v = giaTri(r, c);
        const td = el('td', laSua(c) ? 'sua' : c === soCot() - 1 ? 'tong' : c < 2 ? 'trai' : 'trai mo', c === 4 && v ? NB.fN(Number(v)) : v);
        td.dataset.r = r; td.dataset.c = c;
        if (c >= CO_DINH.length && v) tong[c - CO_DINH.length] += Number(v);
        tr.append(td);
      }
      tbody.append(tr);
    });
    const tf = el('tfoot'), trf = el('tr');
    CO_DINH.forEach((_, c) => trf.append(el('td', 'trai', c === 0 ? `Tổng ${rows.length} mẫu` : '')));
    tong.forEach((v) => trf.append(el('td', 'tong', v ? NB.fN(v) : '')));
    tf.append(trf);
    tongBang = { sl: tong[tong.length - 1], o: rows.reduce((t, o) => t + Object.values(o.di_lan || {}).filter((x) => x != null).length, 0), mau: rows.filter((o) => Object.keys(o.di_lan || {}).length).length, lan: lans.filter((l) => rows.some((o) => o.di_lan?.[l] != null)).length };
    bang.replaceChildren(thead, tbody, tf);
    sel.r0 = Math.min(sel.r0, Math.max(0, rows.length - 1)); sel.r1 = Math.min(sel.r1, Math.max(0, rows.length - 1));
    veChon(bang);
    if (window.AUTHUI) AUTHUI.apply(bang);
  });

  function chonCot(c) { sel = { r0: 0, c0: c, r1: Math.max(0, rows.length - 1), c1: c }; for (const b of document.querySelectorAll('#di-luoi')) { veChon(b); b.focus(); } }

  /* chuột + phím + copy/dán */
  for (const bang of document.querySelectorAll('#di-luoi')) {
    bang.tabIndex = 0;
    bang.addEventListener('mousedown', (e) => {
      const td = e.target.closest('td[data-r]');
      if (!td || e.target.tagName === 'INPUT') return;
      e.preventDefault(); bang.focus();
      const r = +td.dataset.r, c = +td.dataset.c;
      if (e.shiftKey) { sel.r1 = r; sel.c1 = c; } else sel = { r0: r, c0: c, r1: r, c1: c };
      keo = true; veChon(bang);
    });
    bang.addEventListener('mouseover', (e) => { if (!keo) return; const td = e.target.closest('td[data-r]'); if (!td) return; sel.r1 = +td.dataset.r; sel.c1 = +td.dataset.c; veChon(bang); });
    window.addEventListener('mouseup', () => { keo = false; });
    bang.addEventListener('dblclick', (e) => { if (e.target.closest('td.sua')) batDauSua(bang); });
    bang.addEventListener('keydown', (e) => {
      if (dangSua || e.target.tagName === 'INPUT') return;
      const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if (mv) {
        e.preventDefault();
        const r = Math.min(rows.length - 1, Math.max(0, sel.r1 + mv[0])), c = Math.min(soCot() - 1, Math.max(0, sel.c1 + mv[1]));
        if (e.shiftKey) { sel.r1 = r; sel.c1 = c; } else sel = { r0: r, c0: c, r1: r, c1: c };
        veChon(bang);
        bang.querySelector(`td[data-r="${sel.r1}"][data-c="${sel.c1}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        return;
      }
      if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); batDauSua(bang); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const { ra, rb, ca, cb } = vungChon(), g = [];
        for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) if (laSua(c) && giaTri(r, c) !== '') datO(r, c, '', g);
        ghi(g); return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); sel = { r0: 0, c0: 0, r1: rows.length - 1, c1: soCot() - 1 }; veChon(bang); return; }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && /^[0-9-]$/.test(e.key)) { e.preventDefault(); batDauSua(bang, e.key); }
    });
    bang.addEventListener('copy', (e) => {
      if (dangSua) return;
      const { ra, rb, ca, cb } = vungChon(), lines = [];
      for (let r = ra; r <= rb; r++) { const l = []; for (let c = ca; c <= cb; c++) l.push(giaTri(r, c)); lines.push(l.join('\t')); }
      e.clipboardData.setData('text/plain', lines.join('\n')); e.preventDefault();
      thongBao(`Đã copy ${rb - ra + 1} × ${cb - ca + 1} ô.`);
    });
    bang.addEventListener('paste', (e) => {
      if (dangSua) return;
      e.preventDefault();
      const txt = (e.clipboardData.getData('text/plain') || '').replace(/\r/g, '').replace(/\n$/, '');
      if (!txt) return;
      const M = txt.split('\n').map((l) => l.split('\t'));
      const { ra, rb, ca, cb } = vungChon(), g = [];
      if (M.length === 1 && M[0].length === 1 && (rb > ra || cb > ca)) { for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) datO(r, c, M[0][0], g); }
      else M.forEach((l, i) => l.forEach((t, j) => datO(ra + i, ca + j, t, g)));
      const bo = M.flat().length - g.length;
      ghi(g);
      if (bo > 0) setTimeout(() => thongBao(`Đã lưu ${g.length} ô; bỏ qua ${bo} ô (cột không sửa được hoặc không phải số).`), 600);
    });
  }
  for (const b of document.querySelectorAll('#di-them-lan')) b.addEventListener('click', async () => {
    const l = Math.max(0, ...lans) + 1;
    try { await API.post('/api/di-hang/dot', { lan: l, ngay: '' }); dash.data('dot_di').data.push({ lan: l, ngay: '' }); dash.draw('di-luoi'); thongBao(`Đã thêm cột Lần ${l}.`); }
    catch (e) { thongBao('Không thêm được: ' + e.message, true); }
  });
  for (const b of document.querySelectorAll('#di-copy-het')) b.addEventListener('click', async () => {
    const lines = [[...CO_DINH.map((x) => x[1]), ...lans.map((l) => 'Lần ' + l), 'Tổng'].join('\t')];
    rows.forEach((_, r) => { const l = []; for (let c = 0; c < soCot(); c++) l.push(giaTri(r, c)); lines.push(l.join('\t')); });
    try { await navigator.clipboard.writeText(lines.join('\n')); thongBao(`Đã copy cả bảng (${rows.length} dòng) — dán thẳng vào Google Sheets / Excel.`); }
    catch { thongBao('Trình duyệt chặn copy tự động — bấm vào bảng, Cmd/Ctrl+A rồi Cmd/Ctrl+C.', true); }
  });

  /* Ẩn/hiện cả phần đi hàng; nhớ theo trình duyệt. Khi ẩn, bảng không vẽ (dash.draw bỏ qua phần [hidden]). */
  const nutAn = document.getElementById('di-an-hien'), than = document.getElementById('di-hang-than');
  function datAn(an, luu) {
    if (!nutAn || !than) return;
    than.hidden = an;
    document.getElementById('di-hang')?.classList.toggle('an', an);
    nutAn.textContent = an ? 'Hiện phần đi hàng' : 'Ẩn phần đi hàng';
    nutAn.setAttribute('aria-expanded', String(!an));
    if (luu) try { localStorage.setItem('sale-orn-di-an', an ? '1' : ''); } catch {}
    if (!an) { dash.draw('han-di-hang'); dash.draw('di-luoi'); }
  }
  try { if (localStorage.getItem('sale-orn-di-an') === '1') datAn(true, false); } catch {}
  nutAn?.addEventListener('click', () => datAn(!than.hidden, true));

  /* Từ bảng trên: nhảy tới dòng của mẫu, chọn ô lần còn trống đầu tiên và mở ô nhập */
  function toi(o) {
    const bang = document.getElementById('di-luoi');
    if (!bang) return;
    if (than?.hidden) datAn(false, true);
    const r = rows.findIndex((x) => x.acc === o.acc && x.asin === o.asin);
    if (r < 0) { thongBao('Mẫu này đang bị lọc khỏi bảng đi hàng — bỏ bớt bộ lọc rồi thử lại.', true); return; }
    let k = lans.findIndex((l) => o.di_lan?.[l] == null); if (k < 0) k = lans.length - 1;
    sel = { r0: r, c0: CO_DINH.length + k, r1: r, c1: CO_DINH.length + k };
    veChon(bang);
    const td = bang.querySelector(`td[data-r="${r}"][data-c="${sel.c1}"]`);
    td?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    setTimeout(() => { bang.focus(); batDauSua(bang); }, 350);
  }
  return { toi };
})();
