/* Nạp dữ liệu, chuyển tab, tab Dữ liệu (tải file, danh sách mẫu, mục tiêu), bộ lọc ngày của tab Đánh giá. */

window.API = (() => {
  const doiObj = (cot, rows) => rows.map((r) => Object.fromEntries(cot.map((c, i) => [c, c === 'nam' ? String(r[i]) : r[i]])));
  async function json(res) {
    let o = {};
    try { o = await res.json(); } catch {}
    if (!res.ok) throw new Error(o.loi || `Máy chủ trả ${res.status}`);
    return o;
  }
  async function napLai() {
    try {
      /* Trang dự án: server chỉ gửi số của dự án (nhẹ hơn nhiều cho điện thoại); bộ lọc dưới đây giữ để chắc chắn */
      const d = await json(await fetch('/api/du-lieu' + (dash.duAn ? '?du_an=' + encodeURIComponent(dash.duAn.ten) : '')));
      /* Trang dự án (/bsv-boh, /seaven): số 2026 chỉ giữ các acc có mẫu của người quản lý dự án.
         Số 2025 (tham chiếu, "Toàn bộ store") và tổng "Toàn bộ store" 2026 giữ nguyên. Trang tổng (/) giữ hết. */
      /* Toàn bộ mẫu (mọi dự án) — cho mục Dự án ở tab Dữ liệu đếm số mẫu từng dự án */
      const mauToanBo = (d.mau_quan_ly || []).map((m) => ({ ...m, nguoi: m.nguoi || 'Nguyễn Khánh' }));
      if (dash.duAn) {
        /* Trang dự án: chỉ các mẫu thuộc dự án (cột du_an — theo bảng phân nhóm, hoặc theo người phụ trách chính) */
        d.mau_quan_ly = (d.mau_quan_ly || []).filter((m) => m.du_an === dash.duAn.ten);
        const acc = new Set(d.mau_quan_ly.map((m) => m.acc));
        const giu = (a, nam) => a === 'Toàn bộ store' || String(nam) === '2025' || acc.has(a);
        d.ngay = d.ngay.filter((r) => giu(r[0], r[1]));
        d.asin_ngay = d.asin_ngay.filter((r) => giu(r[0], r[1]));
        d.ads_ngay = (d.ads_ngay || []).filter((r) => acc.has(r[0]));
        d.san_pham = (d.san_pham || []).filter((r) => acc.has(r[0]));
        d.ton_kho = (d.ton_kho || []).filter((r) => acc.has(r[0]));
        d.ads_acc = (d.ads_acc || []).filter((r) => acc.has(r.acc));
        d.di_sl = (d.di_sl || []).filter((r) => acc.has(r[0]));
        d.du_bao_tay = (d.du_bao_tay || []).filter((r) => acc.has(r[0]));
        d.ds_acc = (d.ds_acc || []).filter((a) => acc.has(a));
        d.ngay_file_lai = (d.ngay_file_lai || []).filter(([a]) => acc.has(a));
        d.ton_ngay = (d.ton_ngay || []).filter(([a]) => acc.has(a));
        if (d.nguon_sale?.pham_vi) d.nguon_sale.pham_vi = Object.fromEntries(Object.entries(d.nguon_sale.pham_vi).filter(([a]) => acc.has(a)));
      }
      dash.setSources({
        ngay: doiObj(d.cot.ngay, d.ngay), asin_ngay: doiObj(d.cot.asin_ngay, d.asin_ngay), ads_ngay: doiObj(d.cot.ads_ngay, d.ads_ngay),
        san_pham: doiObj(d.cot.san_pham, d.san_pham), mau_tat_ca: (d.mau_quan_ly || []).map((m) => ({ ...m, nguoi: m.nguoi || 'Nguyễn Khánh' })), mau_toan_bo: mauToanBo, cai_dat: d.cai_dat || {},
        ds_acc: d.ds_acc || ['630PM', 'Shinavie', 'Shinewis'], dot_di: d.dot_di || [],
        ton_kho: (d.ton_kho || []).map(([acc, ngay, asin, av, res, inb]) => ({ acc, ngay, asin, av, res, inb })), ads_acc: d.ads_acc || [], di_sl: (d.di_sl || []).map(([acc, asin, lan, so_luong]) => ({ acc, asin, lan, so_luong })),
        danh_gia_tay: (d.danh_gia_tay || []).map(([acc, asin, truong, gia_tri]) => ({ acc, asin, truong, gia_tri })),
        du_bao_tay: (d.du_bao_tay || []).map(([acc, asin, so_luong, du_bao_mo_hinh, ton, ghi_chu, nguoi, luc]) => ({ acc, asin, so_luong, du_bao_mo_hinh, ton, ghi_chu, nguoi, luc })),
        tai_len: d.tai_len, tong_store: d.tong_store || {}, pham_vi: { ...d.pham_vi, nguon_ton: d.nguon_ton || { loai: 'file' }, nguon_sale: d.nguon_sale || {} },
        nguon_sale: d.nguon_sale || {}, ngay_file_lai: d.ngay_file_lai || [], lai_cogs: d.lai_cogs || {}, ton_ngay: d.ton_ngay || [],
      }, 'ok');
    } catch (e) {
      dash.setStatus('error');
      thongBao('Không tải được dữ liệu: ' + e.message, true);
    }
  }
  /* Rank (~3MB cho mọi dự án) chỉ tải khi mở tab Đánh giá; trang dự án chỉ lấy rank các ASIN của dự án */
  let rankDaNap = false;
  async function napRank(taiLai) {
    rankDaNap = true;
    const q = [taiLai ? 'tai-lai' : '', dash.duAn ? 'du_an=' + encodeURIComponent(dash.duAn.ten) : ''].filter(Boolean).join('&');
    try {
      const r = await json(await fetch('/api/rank' + (q ? '?' + q : '')));
      if (r.raw_gon) for (const v of Object.values(r.asin || {})) for (const k of v.kw || []) k.raw = k.raw.map((x, i) => (x === '~' ? 'Not In Top 150' : x == null && k.pos[i] != null ? `Page ${Math.floor((k.pos[i] - 1) / 48) + 1} No ${(k.pos[i] - 1) % 48 + 1}` : x));
      dash.setSources({ rank: r });
    }
    catch (e) { dash.setSources({ rank: { cot_ngay: [], asin: {}, loi: e.message } }); }
  }
  const post = async (url, body, headers) => json(await fetch(url, { method: 'POST', body: body instanceof Blob ? body : JSON.stringify(body), headers: headers || { 'Content-Type': 'application/json' } }));
  /* Đồng bộ sale/ads bằng tay (nút ở tab Đánh giá + tab Dữ liệu) */
  async function dongBo() {
    try {
      const k = await post('/api/pg/dong-bo', {});
      const loi = k.loi_chung || (typeof k.loi === 'string' ? k.loi : Object.entries(k.loi || {}).map(([a, e]) => a + ': ' + e).join('; '));
      thongBao(k.ok ? `Đã đồng bộ sale/ads tới ${k.den}${loi ? ' — ' + loi : ''}.` : 'Đồng bộ lỗi: ' + loi, !k.ok);
    } catch (e) { thongBao('Đồng bộ lỗi: ' + e.message, true); }
    await napLai();
  }
  /* Kéo riêng ngày hôm nay (giờ LA): đơn hàng + ads từ Postgres — tự động mỗi 15 phút, nút ở tab Dữ liệu */
  async function dongBoHomNay() {
    try {
      const k = await post('/api/pg/hom-nay', {});
      const loi = k.loi_chung || (typeof k.loi === 'string' ? k.loi : Object.entries(k.loi || {}).map(([a, e]) => a + ': ' + e).join('; '));
      const tong = Object.values(k.ket_qua || {}).reduce((t, x) => [t[0] + (x.units_don || 0), t[1] + (x.tien_don || 0), t[2] + (x.ads || 0)], [0, 0, 0]);
      thongBao(k.ok ? `Đã kéo hôm nay ${k.ngay}: ${tong[0]} units · $${tong[1].toFixed(2)} · ads $${tong[2].toFixed(2)}${loi ? ' — ' + loi : ''}.` : 'Kéo hôm nay lỗi: ' + loi, !k.ok);
    } catch (e) { thongBao('Kéo hôm nay lỗi: ' + e.message, true); }
    await napLai();
  }
  const canRank = () => { if (!rankDaNap) napRank(false); };
  return { napLai, napRank, canRank, post, dongBo, dongBoHomNay };
})();

/* Nút "Đồng bộ sale/ads" ở tab Đánh giá */
(() => {
  const b = document.getElementById('dg-dong-bo'), tin = document.getElementById('dg-dong-bo-tin');
  if (!b) return;
  b.addEventListener('click', async () => {
    b.disabled = true; const cu = b.textContent; b.textContent = 'Đang đồng bộ…';
    await API.dongBo();
    b.disabled = false; b.textContent = cu;
  });
  dash.onData(() => {
    const ns = dash.data('nguon_sale');
    if (ns.status !== 'ok' || !tin) return;
    const db = ns.data.dong_bo || {};
    tin.textContent = db.ok === false ? `Đồng bộ lỗi lúc ${(db.luc_loi || '').slice(11, 16)}: ${db.loi_chung || ''}`
      : db.luc ? `Đồng bộ lần cuối ${db.luc.slice(8, 10)}/${db.luc.slice(5, 7)} ${db.luc.slice(11, 16)} (giờ VN) · có số tới ${db.den ? db.den.slice(8, 10) + '/' + db.den.slice(5, 7) : '—'}` : 'Chưa đồng bộ';
  });
})();

/* Thông báo nổi ở góc dưới (không chiếm chỗ trong trang → không làm trang nhảy), tự ẩn. */
let _hetTB = 0;
function thongBao(t, loi) {
  for (const el of document.querySelectorAll('#thong-bao')) {
    el.textContent = t; el.classList.toggle('loi', !!loi); el.hidden = !t;
    clearTimeout(_hetTB); if (t) _hetTB = setTimeout(() => { el.hidden = true; }, loi ? 9000 : 4000);
  }
}

/* ---------- Tab ---------- */
(() => {
  const TABS = ['so-sanh', 'plan', 'realtime', 'du-bao', 'danh-gia', 'du-lieu'];
  function mo(id) {
    if (!TABS.includes(id)) id = 'danh-gia';
    for (const t of TABS) {
      for (const s of document.querySelectorAll('#tab-' + t)) s.hidden = t !== id;
      for (const b of document.querySelectorAll(`[data-tab="${t}"]`)) { b.classList.toggle('on', t === id); b.setAttribute('aria-selected', String(t === id)); }
    }
    try { localStorage.setItem('sale-orn-tab', id); } catch {}
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
    if (id === 'danh-gia') API.canRank();
    dash.redraw();
  }
  for (const b of document.querySelectorAll('[data-tab]')) b.addEventListener('click', () => mo(b.dataset.tab));
  window.addEventListener('hashchange', () => mo(location.hash.slice(1)));
  let dau = location.hash.slice(1);
  if (!dau) try { dau = localStorage.getItem('sale-orn-tab') || ''; } catch {}
  mo(dau || 'danh-gia');
})();

/* ---------- Trang dự án (/bsv-boh, /seaven): chỉ hiện acc có mẫu của người quản lý dự án ----------
   Số 2025 tham chiếu (tổng mọi store) giữ nguyên; số 2026 chỉ các acc / mã của dự án. Trang tổng (/) thấy hết. */
window.ACC_DA = () => {
  if (!dash.duAn) return null;
  const m = dash.data('mau_quan_ly');
  return m.status === 'ok' ? new Set(m.data.map((x) => x.acc)) : null;
};
window.thuocDuAn = (acc, nam) => {
  const s = ACC_DA();
  if (!s || String(nam || '').startsWith('2025')) return true;
  return !acc || acc === 'tất cả' || s.has(acc);
};

/* ---------- Bộ lọc acc dùng chung (thanh trên cùng) ---------- */
(() => {
  /* Các ô chọn acc lấy danh sách từ server (acc thêm tay hoặc tự nhận khi nạp file) */
  let dsCu = '';
  dash.onData(() => {
    const d0 = dash.data('ds_acc');
    if (d0.status !== 'ok') return;
    const d = { data: d0.data.filter((a) => thuocDuAn(a)) };
    const khoa = d.data.join('|');
    if (khoa === dsCu) return;
    dsCu = khoa;
    const dien = (sel, dau, cuoi) => {
      const cu = sel.value;
      sel.replaceChildren(...dau.map(([v, t]) => new Option(t, v)), ...d.data.map((a) => new Option(a, a)), ...cuoi.map(([v, t]) => new Option(t, v)));
      if ([...sel.options].some((o) => o.value === cu)) sel.value = cu;
    };
    /* Trang dự án: chỉ nói về dự án — không có lựa chọn "Toàn bộ store" */
    for (const s of document.querySelectorAll('#f-acc')) dien(s, [], dash.duAn ? [['Tất cả', 'Tất cả account của dự án']] : [['Tất cả', 'Tất cả account'], ['Toàn bộ store', 'Toàn bộ store (tổng ornament mọi store)']]);
    for (const s of document.querySelectorAll('#tai-acc')) dien(s, [['', 'Tự nhận']], []);
    for (const s of document.querySelectorAll('#form-them-mau select[name="acc"]')) dien(s, [], []);
    for (const s of document.querySelectorAll('#f-acc')) s.value = dash.params().acc ?? '630PM';
  });
  /* Ô Acc trên cùng: chỉ các acc có mẫu của người quản lý đang chọn */
  let accNguoiCu = '';
  dash.onData(() => {
    const m = dash.data('mau_quan_ly'), sel = document.getElementById('f-acc-chung');
    if (m.status !== 'ok' || !sel) return;
    const accs = [...new Set(m.data.map((x) => x.acc))].sort();
    const khoa = accs.join('|');
    if (khoa !== accNguoiCu) {
      accNguoiCu = khoa;
      sel.replaceChildren(...accs.map((a) => new Option(a, a)), new Option(dash.duAn ? 'Tất cả account của dự án' : 'Tất cả account', 'Tất cả'), ...(dash.duAn ? [] : [new Option('Toàn bộ store', 'Toàn bộ store')]));
    }
    const p = dash.params().acc ?? '630PM';
    if (dash.duAn && p === 'Toàn bộ store') { dash.setParams({ acc: 'Tất cả' }); return; }
    if (p !== 'Tất cả' && p !== 'Toàn bộ store' && accs.length && !accs.includes(p)) { dash.setParams({ acc: accs.length === 1 ? accs[0] : 'Tất cả' }); return; }
    if (document.activeElement !== sel) sel.value = p;
  });
  for (const el of document.querySelectorAll('#f-acc-chung')) el.addEventListener('change', () => dash.setParams({ acc: el.value, asin_xem: '' }));
  dash.onData(() => { for (const el of document.querySelectorAll('#f-acc')) if (document.activeElement !== el) el.value = dash.params().acc ?? '630PM'; });
})();

/* ---------- Người quản lý (thanh trên cùng): lọc mẫu + mục tiêu rev theo người ---------- */
dash.calc('ds_nguoi', {
  title: 'Danh sách người quản lý', inputs: ['mau_tat_ca'],
  fn: (m) => [...new Set([...(dash.duAn ? [] : ['Nguyễn Khánh']), ...m.map((x) => x.nguoi)])].sort((a, b) => (a === 'Nguyễn Khánh' ? -1 : b === 'Nguyễn Khánh' ? 1 : a.localeCompare(b))),
});
dash.calc('mau_quan_ly', {
  title: 'Mẫu của người quản lý đang chọn', inputs: ['mau_tat_ca'],
  fn: (m) => { const n = dash.params().nguoi || 'Tất cả'; return n === 'Tất cả' ? m : m.filter((x) => x.nguoi === n); },
});
(() => {
  const sel = document.getElementById('f-nguoi');
  if (!sel) return;
  if (dash.duAn) {
    const b = document.querySelector('.brand'); if (b) b.textContent = 'PPC 2026 · ' + dash.duAn.ten;
    /* Trang dự án chỉ nói về dự án: ẩn bảng tổng ornament theo store và dòng so với 2025 toàn bộ store */
    for (const id of ['tong-store-sec', 'tk-cung-ky-note']) { const e = document.getElementById(id); if (e) e.hidden = true; }
    for (const e of document.querySelectorAll('.chi-tong')) e.hidden = true;
    document.title = 'PPC 2026 · ' + dash.duAn.ten;
    if (dash.duAn.nguoi) for (const el of document.querySelectorAll('#form-nguoi-ql input[name="nguoi"], #form-them-mau input[name="nguoi"]')) el.value = dash.duAn.nguoi;
  }
  let cu = '';
  dash.onData(() => {
    const d = dash.data('ds_nguoi');
    if (d.status !== 'ok') return;
    const k = d.data.join('|');
    if (k !== cu) { cu = k; sel.replaceChildren(new Option('Tất cả', 'Tất cả'), ...d.data.map((n) => new Option(n, n))); }
    if (document.activeElement !== sel) sel.value = dash.params().nguoi || 'Tất cả';
    for (const el of document.querySelectorAll('#ds-nguoi-goi-y')) el.replaceChildren(...d.data.map((n) => new Option(n)));
  });
  sel.addEventListener('change', () => dash.setParams({ nguoi: sel.value, asin_xem: '' }));
})();

/* ---------- Khoảng ngày tab Đánh giá ---------- */
(() => {
  const tu = document.getElementById('dg-tu'), den = document.getElementById('dg-den');
  const nhan = (el, k) => el && el.addEventListener('change', () => { if (el.value && el.validity.valid) dash.setParams({ [k]: el.value }); });  /* ngày chọn tay: chỉ giữ trong lần mở trang này */
  nhan(tu, 'dg_tu'); nhan(den, 'dg_den');
  for (const b of document.querySelectorAll('[data-nhanh]')) b.addEventListener('click', () => {
    const d = dash.data('dg_tong');
    const cuoi = (dash.data('mo_hinh').data || []).filter((r) => (dash.params().acc ?? '630PM') === 'Tất cả' || r.acc === (dash.params().acc ?? '630PM')).map((r) => r.ngay_cuoi).sort().at(-1);
    if (!cuoi) return;
    dash.setParams({ dg_nhanh: b.dataset.nhanh, dg_tu: null, dg_den: null });
    void d;
  });
  dash.onData(() => {
    if (document.getElementById('tab-danh-gia')?.hidden) return;  /* tab ẩn: khỏi tính bảng Đánh giá */
    const d = dash.data('dg_tong');
    if (d.status !== 'ok' || !d.data?.[0]) return;
    if (tu && document.activeElement !== tu) tu.value = d.data[0].tu;
    if (den && document.activeElement !== den) den.value = d.data[0].den;
    /* Tô nút chọn nhanh đang dùng (Ngày mới nhất / Hôm qua / 7 / 14 ngày / Cả mùa); chọn ngày tay thì không tô nút nào */
    const p = dash.params(), dang = p.dg_tu || p.dg_den ? '' : (p.dg_nhanh || '7');
    for (const b of document.querySelectorAll('[data-nhanh]')) {
      const on = b.dataset.nhanh === dang;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    }
  });
})();

/* Tab Dữ liệu (tải file, phạm vi, mẫu, mục tiêu, COGS): web/du_lieu.js */

(async () => {
  if (window.AUTHUI) await AUTHUI.boot();
  await API.napLai();
})();

/* Chọn ô + copy kiểu sheet cho bảng Đánh giá và bảng Dự báo */
(() => {
  const bangDG = document.querySelector('.nb-bang-chinh'), bangDB = document.querySelector('.nb-bang-db');
  CHON.gan(bangDG); CHON.gan(bangDB);
  for (const b of document.querySelectorAll('#dg-copy-bang')) b.addEventListener('click', () => CHON.copyBang(bangDG));
  for (const b of document.querySelectorAll('#db-copy-bang')) b.addEventListener('click', () => CHON.copyBang(bangDB));
  for (const b of document.querySelectorAll('#dg-copy-dong')) b.addEventListener('click', () => {
    const trs = [...bangDG.querySelectorAll('tbody tr.nb-chon')];
    if (!trs.length) { thongBao('Chưa tích dòng nào.', true); return; }
    CHON.copyDong(bangDG, trs);
  });
})();


/* ---------- Tab Dự báo: tổng ornament theo từng store (database BOHcom) ---------- */
dash.draw('tong-store', (tb) => {
  const d = dash.data('tong_store');
  tb.replaceChildren();
  if (d.status !== 'ok') return;
  const ds = Object.entries(d.data);
  if (!ds.length) { const tr = document.createElement('tr'), td = document.createElement('td'); td.colSpan = 7; td.textContent = 'Chưa có số — bấm Đồng bộ sale/ads (tab Đánh giá) hoặc đợi 16:30.'; tr.append(td); tb.append(tr); return; }
  let S = 0, U = 0, A = 0;
  const dong = (ten, x, dam) => {
    const tr = document.createElement('tr');
    for (const t of [ten, x.tu ? x.tu.slice(8, 10) + '/' + x.tu.slice(5, 7) : '', x.den ? x.den.slice(8, 10) + '/' + x.den.slice(5, 7) : '', NB.fUSD(x.sales), NB.fN(x.units), NB.fUSD(x.ads), x.sales ? NB.fP(x.ads / x.sales) : '—']) {
      const td = document.createElement('td'); td.textContent = t; if (dam) td.style.fontWeight = '600'; tr.append(td);
    }
    tb.append(tr);
  };
  for (const [s, x] of ds) { dong(s, x); S += x.sales; U += x.units; A += x.ads; }
  dong('Tổng', { sales: S, units: U, ads: A }, true);
});
