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
      const d = await json(await fetch('/api/du-lieu'));
      /* Trang dự án (/bsv-boh, /seaven): số 2026 chỉ giữ các acc có mẫu của người quản lý dự án.
         Số 2025 (tham chiếu, "Toàn bộ store") và tổng "Toàn bộ store" 2026 giữ nguyên. Trang tổng (/) giữ hết. */
      if (dash.duAn) {
        const ten = dash.duAn.nguoi;
        const acc = new Set((d.mau_quan_ly || []).filter((m) => (m.nguoi || 'Nguyễn Khánh') === ten).map((m) => m.acc));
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
        if (d.nguon_sale?.pham_vi) d.nguon_sale.pham_vi = Object.fromEntries(Object.entries(d.nguon_sale.pham_vi).filter(([a]) => acc.has(a)));
      }
      dash.setSources({
        ngay: doiObj(d.cot.ngay, d.ngay), asin_ngay: doiObj(d.cot.asin_ngay, d.asin_ngay), ads_ngay: doiObj(d.cot.ads_ngay, d.ads_ngay),
        san_pham: doiObj(d.cot.san_pham, d.san_pham), mau_tat_ca: (d.mau_quan_ly || []).map((m) => ({ ...m, nguoi: m.nguoi || 'Nguyễn Khánh' })), cai_dat: d.cai_dat || {},
        ds_acc: d.ds_acc || ['630PM', 'Shinavie', 'Shinewis'], dot_di: d.dot_di || [],
        ton_kho: (d.ton_kho || []).map(([acc, ngay, asin, av, res, inb]) => ({ acc, ngay, asin, av, res, inb })), ads_acc: d.ads_acc || [], di_sl: (d.di_sl || []).map(([acc, asin, lan, so_luong]) => ({ acc, asin, lan, so_luong })),
        danh_gia_tay: (d.danh_gia_tay || []).map(([acc, asin, truong, gia_tri]) => ({ acc, asin, truong, gia_tri })),
        du_bao_tay: (d.du_bao_tay || []).map(([acc, asin, so_luong, du_bao_mo_hinh, ton, ghi_chu, nguoi, luc]) => ({ acc, asin, so_luong, du_bao_mo_hinh, ton, ghi_chu, nguoi, luc })),
        tai_len: d.tai_len, tong_store: d.tong_store || {}, pham_vi: { ...d.pham_vi, nguon_ton: d.nguon_ton || { loai: 'file' }, nguon_sale: d.nguon_sale || {} },
        nguon_sale: d.nguon_sale || {}, ngay_file_lai: d.ngay_file_lai || [], lai_cogs: d.lai_cogs || {},
      }, 'ok');
    } catch (e) {
      dash.setStatus('error');
      thongBao('Không tải được dữ liệu: ' + e.message, true);
    }
  }
  async function napRank(taiLai) {
    try { dash.setSources({ rank: await json(await fetch('/api/rank' + (taiLai ? '?tai-lai' : ''))) }); }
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
  return { napLai, napRank, post, dongBo, dongBoHomNay };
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
  const TABS = ['so-sanh', 'realtime', 'du-bao', 'danh-gia', 'du-lieu'];
  function mo(id) {
    if (!TABS.includes(id)) id = 'danh-gia';
    for (const t of TABS) {
      for (const s of document.querySelectorAll('#tab-' + t)) s.hidden = t !== id;
      for (const b of document.querySelectorAll(`[data-tab="${t}"]`)) { b.classList.toggle('on', t === id); b.setAttribute('aria-selected', String(t === id)); }
    }
    try { localStorage.setItem('sale-orn-tab', id); } catch {}
    if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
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
  fn: (m) => [...new Set(['Nguyễn Khánh', ...m.map((x) => x.nguoi)])].sort((a, b) => (a === 'Nguyễn Khánh' ? -1 : b === 'Nguyễn Khánh' ? 1 : a.localeCompare(b))),
});
dash.calc('mau_quan_ly', {
  title: 'Mẫu của người quản lý đang chọn', inputs: ['mau_tat_ca'],
  fn: (m) => { const n = dash.params().nguoi || 'Tất cả'; return n === 'Tất cả' ? m : m.filter((x) => x.nguoi === n); },
});
(() => {
  const sel = document.getElementById('f-nguoi');
  if (!sel) return;
  if (dash.duAn) {
    sel.closest('label').hidden = true;
    const b = document.querySelector('.brand'); if (b) b.textContent = 'PPC 2026 · ' + dash.duAn.ten;
    /* Trang dự án chỉ nói về dự án: ẩn bảng tổng ornament theo store và dòng so với 2025 toàn bộ store */
    for (const id of ['tong-store-sec', 'tk-cung-ky-note']) { const e = document.getElementById(id); if (e) e.hidden = true; }
    for (const e of document.querySelectorAll('.chi-tong')) e.hidden = true;
    document.title = 'PPC 2026 · ' + dash.duAn.ten;
    for (const el of document.querySelectorAll('#form-nguoi-ql input[name="nguoi"], #form-them-mau input[name="nguoi"]')) el.value = dash.duAn.nguoi;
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
    const d = dash.data('dg_tong');
    if (d.status !== 'ok' || !d.data?.[0]) return;
    if (tu && document.activeElement !== tu) tu.value = d.data[0].tu;
    if (den && document.activeElement !== den) den.value = d.data[0].den;
    /* Tô nút chọn nhanh đang khớp với khoảng ngày (Ngày mới nhất / 7 / 14 ngày / Cả mùa) */
    const mh = dash.data('mo_hinh').data || [];
    const cuoi = DG.khoang(mh).cuoi, t0 = d.data[0].tu, t1 = d.data[0].den;
    const khop = { 1: t0 === cuoi, 7: t0 === DG.day(cuoi, -6), 14: t0 === DG.day(cuoi, -13), mua: t0 === '2026-11-01' };
    for (const b of document.querySelectorAll('[data-nhanh]')) {
      const on = t1 === cuoi && !!khop[b.dataset.nhanh];
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    }
  });
})();

/* ---------- Tab Dữ liệu ---------- */
(() => {
  /* Một hàm tải cho cả 2 vùng: vùng chính (năm nay + ads) và vùng tham chiếu 2025 (X-Nam = 2025). */
  /* Nút xoá số của một lần tải lên (bấm 2 lần để chắc). Xoá mọi dòng cùng loại, cùng acc, trong khoảng ngày của file. */
  function nutXoa(r, xong) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'nb-btn-sm nb-nguy'; b.textContent = 'Xoá';
    b.dataset.cap = 'sale.upload'; b.dataset.need = 'edit';
    const ngay = r.tu === r.den ? r.tu : r.tu + ' → ' + r.den;
    b.title = `Xoá số ${r.loai === 'ads' ? 'Advertised product' : r.loai === 'sellerboard' ? 'Sellerboard' : r.loai} của ${r.acc}, ngày ${ngay}`;
    b.addEventListener('click', async () => {
      if (!b.dataset.chac) { b.dataset.chac = '1'; b.textContent = 'Bấm lần nữa để xoá'; setTimeout(() => { delete b.dataset.chac; b.textContent = 'Xoá'; }, 4000); return; }
      b.disabled = true;
      try {
        const x = await API.post('/api/tai-len/xoa', { id: r.id });
        thongBao(`Đã xoá ${x.so_dong} dòng ${x.loai} của ${x.acc}, ngày ${x.tu === x.den ? x.tu : x.tu + ' → ' + x.den}. Những ngày này giờ trống — tải lại file đúng.`);
        b.remove();
        if (xong) xong();
        await API.napLai();
      } catch (e) { b.disabled = false; thongBao('Không xoá được: ' + e.message, true); }
    });
    return b;
  }
  async function taiLen(files, o) {
    const acc = document.getElementById(o.acc).value, ngay = o.ngay ? document.getElementById(o.ngay).value : '';
    const dsEl = document.getElementById(o.ds);
    const list = [...files].filter((f) => /\.(xlsx|csv|txt|tsv)$/i.test(f.name) && !f.name.startsWith('~$'));
    if (!list.length) return;
    let ok = 0, trung = 0, thay = 0;
    for (const f of list) {
      const li = document.createElement('li'); li.textContent = f.name + ' — đang đọc…'; dsEl.prepend(li);
      try {
        /* Trang dự án 1 store (vd /seaven): file Summary_… của Sellerboard là của store đó, không phải 630PM */
        const accDuAn = [...new Set((dash.data('mau_quan_ly').data || []).map((m) => m.acc))];
        const accGui = acc || (dash.duAn && accDuAn.length === 1 && /^summary_/i.test(f.name) ? accDuAn[0] : '');
        const h = { 'X-Filename': encodeURIComponent(f.name), 'X-Acc': encodeURIComponent(accGui), 'X-Ngay': encodeURIComponent(ngay) };
        if (o.nam) h['X-Nam'] = String(o.nam);
        const r = await API.post('/api/tai-len', f, h);
        const kn = r.tu === r.den ? r.tu : r.tu + ' → ' + r.den;
        const gio = (x) => x.replace('T', ' ').slice(0, 16);
        let ghi = '';
        if (r.trung) { ghi = ` — TRÙNG dữ liệu với lần tải lúc ${gio(r.trung.luc)} (${r.trung.ten_file}): số giữ nguyên, không cộng đôi`; trung++; }
        else if (r.thay.length) { ghi = ` — ĐÃ THAY số cũ ngày ${kn} (tải lúc ${gio(r.thay[0].luc)}: ${r.thay[0].ten_file})`; thay++; }
        li.textContent = `${f.name} — ${r.loai} · ${r.acc} · ${kn} · ${r.so_dong} dòng ASIN${ghi} `;
        li.className = r.trung || r.thay.length ? 'canh' : 'ok'; ok++;
        if (r.id != null) li.append(nutXoa({ id: r.id, ten_file: f.name, loai: r.loai, acc: r.acc, tu: r.tu, den: r.den }, () => { li.className = 'loi'; li.firstChild.textContent = `${f.name} — đã xoá số của file này `; }));
        else if (r.theo) li.textContent = `${f.name} — ${r.loai}: ${r.so_dong} dòng (theo SKU ${r.theo.sku}, ASIN ${r.theo.asin}, Mã ${r.theo.ma})${r.nghi_vnd ? ` — ${r.nghi_vnd} dòng giá ≥ 100, kiểm tra có phải VND` : ''}`;
      } catch (e) { li.textContent = `${f.name} — KHÔNG nhận: ${e.message}`; li.className = 'loi'; }
    }
    thongBao(`Đã nhận ${ok}/${list.length} file${o.nam ? ' tham chiếu ' + o.nam : ''}.` + (trung ? ` ${trung} file trùng dữ liệu đã có (số giữ nguyên).` : '') + (thay ? ` ${thay} file thay số cũ của ngày đã có — kiểm tra lại nếu tải nhầm.` : ''), ok < list.length || thay > 0);
    await API.napLai();
  }
  function noiVung(vungId, inputId, o) {
    const v = document.getElementById(vungId), inp = document.getElementById(inputId);
    if (inp) inp.addEventListener('change', () => { taiLen(inp.files, o); inp.value = ''; });
    if (!v) return;
    v.addEventListener('dragover', (e) => { e.preventDefault(); v.classList.add('keo'); });
    v.addEventListener('dragleave', () => v.classList.remove('keo'));
    v.addEventListener('drop', (e) => { e.preventDefault(); v.classList.remove('keo'); taiLen(e.dataTransfer.files, o); });
  }
  noiVung('tai-vung', 'tai-file', { acc: 'tai-acc', ngay: 'tai-ngay', ds: 'tai-ds' });
  dash.draw('tc-tom-tat', (tb) => {
    const d = dash.data('pham_vi');
    tb.replaceChildren();
    if (d.status !== 'ok') return;
    const R = (d.data.sellerboard || []).filter((r) => r.nam === '2025');
    if (!R.length) { const tr = document.createElement('tr'); const c = document.createElement('td'); c.colSpan = 7; c.textContent = 'Chưa có số 2025 trên kho — tab Dự báo cần bộ này để có đường năm trước và tập mẫu khớp.'; tr.append(c); tb.append(tr); return; }
    for (const r of R) {
      const tr = document.createElement('tr');
      for (const t of ['Toàn bộ store', r.tu, r.den, r.n, NB.fN(r.so_asin), NB.fN(r.units), NB.fUSD(r.sales)]) {  /* file Summary 2025 = tổng ornament mọi store */ const c = document.createElement('td'); c.textContent = t ?? ''; tr.append(c); }
      tb.append(tr);
    }
  });
  const ca = document.getElementById('chep-anh');
  if (ca) ca.addEventListener('click', async () => {
    ca.disabled = true;
    try {
      let r = await API.post('/api/mau/tai-anh', {});
      thongBao('Đang chép ảnh về tool…');
      for (let k = 0; k < 120; k++) { await new Promise((x) => setTimeout(x, 2000)); r = await (await fetch('/api/anh-trang-thai')).json(); if (!r.dang_chay) break; }
      thongBao(`Ảnh trên tool: ${r.co_file}/${r.so_mau} mẫu` + (r.loi ? ` (lỗi ${r.loi} ảnh)` : '') + '.');
      await API.napLai();
    } catch (e) { thongBao('Không chép được ảnh: ' + e.message, true); }
    ca.disabled = false;
  });
  dash.draw('dl-anh', (el) => { const d = dash.data('mau_quan_ly'); el.textContent = d.status === 'ok' ? `${NB.fN(d.data.filter((m) => m.anh_v).length)} mẫu có ảnh trên tool` : '—'; });
  const fa = document.getElementById('form-them-acc');
  if (fa) fa.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const r = await API.post('/api/acc/them', { ten: fa.elements.ten.value }); thongBao(`Đã có account ${r.acc}.`); fa.reset(); await API.napLai(); }
    catch (er) { thongBao('Không thêm được account: ' + er.message, true); }
  });
  /* Nhập mã của người quản lý khác từ link Google Sheet */
  const fn = document.getElementById('form-nguoi-ql');
  if (fn) fn.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = fn.querySelector('button[type=submit]'); b.disabled = true; b.textContent = 'Đang đọc sheet…';
    try {
      const r = await API.post('/api/mau/nhap-link', { nguoi: fn.elements.nguoi.value, link: fn.elements.link.value });
      thongBao(`Đã nhập ${r.tu_sheet} mẫu của ${r.nguoi} (tổng ${r.so_mau}, ${r.co_anh} có ảnh)` + (r.acc_moi.length ? ` · thêm store: ${r.acc_moi.join(', ')}` : '') + (r.trung_nguoi_khac.length ? ` · bỏ qua ${r.trung_nguoi_khac.length} mẫu đang thuộc người khác` : '') + '.');
      await API.napLai();
      if (r.co_anh) API.post('/api/mau/tai-anh', {}).catch(() => {});
    } catch (er) { thongBao('Không nhập được: ' + er.message, true); }
    b.disabled = false; b.textContent = 'Nhập từ sheet';
  });
  dash.draw('dl-nguoi', (tb) => {
    const m = dash.data('mau_tat_ca'), c = dash.data('cai_dat');
    if (m.status !== 'ok') return;
    tb.replaceChildren();
    const links = (c.data || {}).sheet_nguoi || {};
    const dem = {};
    for (const x of m.data) {
      if (dash.duAn && x.nguoi !== dash.duAn.nguoi) continue; const o = (dem[x.nguoi] ??= { n: 0, acc: new Set() }); o.n++; o.acc.add(x.acc); }
    for (const [ng, o] of Object.entries(dem)) {
      const tr = document.createElement('tr');
      for (const t of [ng, NB.fN(o.n), [...o.acc].sort().join(', ')]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); }
      const td = document.createElement('td');
      if (links[ng]) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'nb-btn-sm'; b.textContent = 'Nhập lại từ sheet';
        b.dataset.cap = 'sale.upload'; b.dataset.need = 'edit'; b.title = links[ng];
        b.addEventListener('click', async () => { b.disabled = true; try { const r = await API.post('/api/mau/nhap-link', { nguoi: ng, link: links[ng] }); thongBao(`Đã nhập lại ${r.tu_sheet} mẫu của ${ng}.`); await API.napLai(); } catch (er) { thongBao('Không nhập được: ' + er.message, true); } b.disabled = false; });
        td.append(b);
      } else td.textContent = ng === 'Nguyễn Khánh' ? 'Sheet1 sheet PPC' : 'thêm tay';
      tr.append(td); tb.append(tr);
    }
  });
  dash.draw('dl-ds-acc', (el) => { const d = dash.data('ds_acc'); el.textContent = d.status === 'ok' ? d.data.filter((a) => thuocDuAn(a)).join(', ') : '—'; });
  const ft = document.getElementById('form-them-mau');
  if (ft) ft.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const fd = new FormData(ft), anh = fd.get('anh_file'); fd.delete('anh_file');
      const r = await API.post('/api/mau/them', Object.fromEntries(fd.entries()));
      if (anh && anh.size) await API.post('/api/mau/anh-len', anh, { 'X-Acc': encodeURIComponent(r.acc), 'X-Asin': r.asin });
      thongBao(`Đã thêm ${r.asin} (${r.acc}) vào danh sách quản lý.`); ft.reset(); await API.napLai();
    } catch (er) { thongBao('Không thêm được: ' + er.message, true); }
  });
  const nr = document.getElementById('tai-lai-rank');
  if (nr) nr.addEventListener('click', async () => { nr.disabled = true; await API.napRank(true); nr.disabled = false; thongBao('Đã đọc lại tab Ranking.'); });

  const fm = document.getElementById('form-muc-tieu');
  if (fm) fm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const nguoi = dash.params().nguoi || 'Tất cả';
      if (nguoi === 'Tất cả') { thongBao('Chọn một người quản lý ở thanh trên cùng trước khi đặt mục tiêu (mục tiêu "Tất cả" = cộng mục tiêu từng người).', true); return; }
      await API.post('/api/cai-dat', { nguoi, muc_tieu_rev: Number(fm.elements.muc_tieu_rev.value || 0), muc_tieu_tu: fm.elements.muc_tieu_tu.value, muc_tieu_den: fm.elements.muc_tieu_den.value });
      for (const el of fm.elements) delete el.dataset.daSua;
      thongBao(`Đã lưu mục tiêu của ${nguoi}.`); await API.napLai();
    } catch (er) { thongBao('Không lưu được: ' + er.message, true); }
  });
  dash.onData(() => {
    const c = dash.data('cai_dat');
    if (c.status !== 'ok' || !fm) return;
    const mt = DG.mucTieu(c.data, dash.params().nguoi || 'Tất cả');
    const ten = document.getElementById('mt-nguoi'); if (ten) ten.textContent = dash.params().nguoi || 'Tất cả';
    for (const [k, v] of [['muc_tieu_rev', mt.rev ?? ''], ['muc_tieu_tu', mt.tu], ['muc_tieu_den', mt.den]]) {
      const el = fm.elements[k];
      if (el && document.activeElement !== el && !el.dataset.daSua) el.value = v;
    }
  });

  dash.draw('dl-pham-vi', (tb) => {
    const d = dash.data('pham_vi');
    tb.replaceChildren();
    if (d.status !== 'ok') return;
    const dong = (loai, r) => {
      if (!thuocDuAn(r.acc, r.nam || (r.tu || '').slice(0, 4))) return;
      const tr = document.createElement('tr');
      const nam = r.nam || (r.tu || '').slice(0, 4);
      for (const t of [loai, String(nam).startsWith('2025') ? 'Toàn bộ store' : r.acc, nam, r.tu, r.den, r.n]) { const c = document.createElement('td'); c.textContent = t ?? ''; tr.append(c); }
      tb.append(tr);
    };
    const ns = d.data.nguon_sale || {}, db = ns.dong_bo || {};
    for (const [acc, v] of Object.entries(ns.pham_vi || {})) dong('Sale + Ads (Postgres, tự động 16:30)', { acc, nam: '2026', tu: v.tu, den: v.den, n: '' });
    {
      const tr = document.createElement('tr'), c = document.createElement('td');
      c.colSpan = 6;
      const tin = document.createElement('span');
      tin.textContent = db.luc ? `Lần đồng bộ sale/ads gần nhất: ${db.luc.replace('T', ' ').slice(0, 16)} (${db.ly_do || ''})` : 'Chưa đồng bộ sale/ads từ Postgres.';
      if (db.ok === false) tin.textContent += ` — LỖI: ${db.loi_chung || Object.entries(db.loi || {}).map(([a, e]) => a + ': ' + e).join('; ')}`;
      else if (db.loi && Object.keys(db.loi).length) tin.textContent += ` — ${Object.entries(db.loi).map(([a, e]) => a + ': ' + e).join('; ')}`;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'nb-btn-sm'; b.textContent = 'Đồng bộ ngay'; b.style.marginLeft = '8px';
      b.dataset.cap = 'sale.upload'; b.dataset.need = 'edit';
      b.addEventListener('click', async () => {
        b.disabled = true; b.textContent = 'Đang đồng bộ…';
        await API.dongBo(); b.disabled = false; b.textContent = 'Đồng bộ ngay';
      });
      c.append(tin, b); tr.append(c); tb.append(tr);
    }
    {
      /* Ngày hôm nay (giờ LA): kéo riêng, tự động mỗi 15 phút */
      const hn = ns.hom_nay || {};
      const tr = document.createElement('tr'), c = document.createElement('td');
      c.colSpan = 6;
      const tin = document.createElement('span');
      const kq = Object.entries(hn.ket_qua || {}).filter(([a]) => thuocDuAn(a)).map(([a, x]) => `${a} ${x.units_don} units / $${(x.tien_don || 0).toFixed(2)} / ads $${(x.ads || 0).toFixed(2)}`).join(' · ');
      tin.textContent = hn.luc ? `Sale + ads hôm nay (${hn.ngay || '—'}, giờ Mỹ) từ Postgres, kéo lúc ${hn.luc.replace('T', ' ').slice(0, 16)} (${hn.ly_do || ''})${kq ? ': ' + kq : ''}. Tự kéo lại mỗi 15 phút; số ngày đang chạy là số tạm, ads thường về chậm.` : 'Chưa kéo sale + ads hôm nay từ Postgres (tự kéo mỗi 15 phút sau lần đồng bộ đầu tiên).';
      if (hn.ok === false) tin.textContent += ` — LỖI: ${hn.loi_chung || (typeof hn.loi === 'string' ? hn.loi : Object.entries(hn.loi || {}).map(([a, e]) => a + ': ' + e).join('; '))}`;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'nb-btn-sm'; b.textContent = 'Kéo hôm nay'; b.style.marginLeft = '8px';
      b.dataset.cap = 'sale.upload'; b.dataset.need = 'edit';
      b.addEventListener('click', async () => { b.disabled = true; b.textContent = 'Đang kéo…'; await API.dongBoHomNay(); b.disabled = false; b.textContent = 'Kéo hôm nay'; });
      c.append(tin, b); tr.append(c); tb.append(tr);
    }
    for (const r of d.data.sellerboard || []) dong(Object.keys(ns.pham_vi || {}).length ? 'Sellerboard Dashboard (lãi)' : 'Sellerboard Dashboard', r);
    for (const r of d.data.ads_acc || []) dong('Advertising Performance', r);
    const nt = d.data.nguon_ton || {};
    if (nt.loai === 'postgres') {
      for (const [acc, luc] of Object.entries(nt.cap_nhat || {})) dong('Tồn kho (Postgres, tự động)', { acc, nam: '2026', tu: '—', den: luc ? luc.replace('T', ' ').slice(0, 16) : 'không rõ', n: '' });
      if (!Object.keys(nt.cap_nhat || {}).length) dong('Tồn kho (Postgres, tự động)', { acc: 'tất cả', nam: '2026', tu: '—', den: 'đang dùng', n: nt.so_asin });
      if (nt.loi_pg) dong('⚠ Postgres lỗi, đang dùng số đệm', { acc: '', tu: nt.loi_pg.slice(0, 80) });
    } else {
      if (nt.loi_pg) dong('⚠ Không nối được Postgres — dùng file Stock history', { acc: '', tu: nt.loi_pg.slice(0, 80) });
      for (const r of d.data.ton_kho || []) dong('Tồn kho', r);
    }
    for (const r of d.data.ads || []) dong('Advertised product (cũ)', r);
  });
  dash.draw('dl-nhat-ky', (tb) => {
    const d = dash.data('tai_len');
    tb.replaceChildren();
    if (d.status !== 'ok') return;
    for (const r of d.data.filter((x) => thuocDuAn(x.acc, x.tu)).slice(0, 40)) {
      const tr = document.createElement('tr');
      const TEN = { ads: 'Advertised product (cũ)', sellerboard: 'Sellerboard Dashboard', ton_kho: 'Tồn kho', ads_acc: 'Advertising Performance', cogs: 'Giá vốn (COGS)' };
      const loai = r.loai === 'xoa' ? 'Đã xoá ' + (r.ghi_chu || '') : TEN[r.loai] || r.loai;
      for (const t of [r.luc.replace('T', ' ').slice(0, 16), r.ten_file, loai, r.acc, r.tu === r.den ? r.tu : (r.tu || '') + ' → ' + (r.den || ''), r.so_dong, (r.nguoi || '').split('@')[0]]) {
        const c = document.createElement('td'); c.textContent = t ?? ''; tr.append(c);
      }
      const cx = document.createElement('td');
      if (r.bi_thay) {
        cx.textContent = `đã bị thay lúc ${r.bi_thay.luc.replace('T', ' ').slice(5, 16)}`;
        cx.title = `Số của những ngày này đang lấy từ lần tải sau: ${r.bi_thay.ten_file}. Muốn gỡ thì xoá ở dòng đó.`;
        tr.classList.add('mo');
      } else if (['ads', 'sellerboard', 'ton_kho', 'ads_acc'].includes(r.loai) && !String(r.tu).startsWith('2025')) cx.append(nutXoa(r));
      tr.append(cx);
      if (r.loai === 'xoa') tr.classList.add('mo');
      tb.append(tr);
    }
  });
  dash.draw('dl-so-mau', (el) => { const d = dash.data('mau_quan_ly'); el.textContent = d.status === 'ok' ? NB.fN(d.data.length) : '—'; });
})();

(async () => {
  if (window.AUTHUI) await AUTHUI.boot();
  await API.napLai();
  API.napRank(false);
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

/* ---------- Giá vốn (COGS): so List với Sellerboard ---------- */
(() => {
  const tong = document.getElementById('cogs-tong'), mau = document.getElementById('cogs-mau'), tin = document.getElementById('cogs-tin');
  if (!tong) return;
  const usd = (v) => (v == null ? '—' : NB.fUSD(v)), so = (v, d = 2) => (v == null ? '—' : '$' + Number(v).toFixed(d));
  const dong = (tb, cells, cls) => { const tr = document.createElement('tr'); for (const [t, c] of cells) { const td = document.createElement('td'); td.textContent = t ?? '—'; if (c) td.className = c; tr.append(td); } if (cls) tr.className = cls; tb.append(tr); };
  const mauChenh = (v) => (v == null ? '' : v < -0.005 ? 'nb-bad' : '');
  async function nap() {
    try {
      const d = await (await fetch('/api/cogs/so-sanh')).json();
      tong.replaceChildren(); mau.replaceChildren();
      tin.textContent = d.file ? 'List đang dùng: ' + Object.entries(d.file.theo_acc || {}).filter(([a]) => thuocDuAn(a)).map(([a, f]) => `${a}: ${f.ten_file} (${f.so_dong} dòng, ${f.luc.replace('T', ' ').slice(5, 16)})`).join(' · ') : 'Chưa tải List COGS.';
      for (const t of d.tong.filter((x) => thuocDuAn(x.acc))) dong(tong, [[t.acc], [NB.fN(t.so_mau)], [NB.fN(t.co_list)], [NB.fN(t.units)], [NB.fN(t.units_co_cogs)], [usd(t.lai_sb)], [usd(t.lai_sb_co_cogs)], [usd(t.lai_list)], [usd(t.lai_list - t.lai_sb_co_cogs), mauChenh(t.lai_list - t.lai_sb_co_cogs)]]);
      const THEO = { sku: 'SKU', asin: 'ASIN', ma: 'Mã' };
      for (const o of d.mau.filter((x) => thuocDuAn(x.acc))) dong(mau, [[o.acc], [o.ma], [o.asin], [o.sku], [so(o.cogs_list)], [THEO[o.khop_theo] || (o.units ? 'không có trong List' : '')], [so(o.cogs_sb_cai, 3)], [o.lech_cai == null ? '—' : (o.lech_cai > 0 ? '+' : '') + o.lech_cai.toFixed(3), Math.abs(o.lech_cai || 0) >= 0.01 ? 'nb-bad' : ''], [NB.fN(o.units)], [NB.fN(o.units_co_cogs)], [usd(o.lai_sb_co_cogs)], [o.chenh_lai == null ? '—' : usd(o.lai_list)], [usd(o.chenh_lai), mauChenh(o.chenh_lai)]]);
    } catch (e) { tin.textContent = 'Không tải được bảng COGS: ' + e.message; }
  }
  const ap = document.getElementById('cogs-ap');
  dash.onData(() => {
    const l = dash.data('lai_cogs');
    if (l.status !== 'ok' || !ap) return;
    const x = l.data;
    const phi = Object.entries(x.phi_cai_acc || {}).map(([a, v]) => `${a} $${(-v).toFixed(2)}`).join(' · ');
    const tc = Object.entries(x.tacos_acc || {}).map(([a, v]) => `${a} ${(v * 100).toFixed(1)}%`).join(' · ');
    ap.textContent = (phi ? `Lãi ước tính = Sale − phí Amazon/cái × số cái − Ads − COGS List × số cái; phí/cái (trung vị theo ngày, 14 ngày có file gần nhất): ${phi}. Ngày lấy từ API mà acc không có ads trên API: ads ước = Sale × TACoS (${tc}) — ${NB.fN(x.dong_ads_uoc || 0)} dòng. ` : '') + `Cột Lãi đang tính theo List ở ${NB.fN(x.theo_list || 0)} dòng mẫu×ngày; giữ NetProfit Sellerboard ở ${NB.fN(x.chua_co_cogs_sb || 0)} dòng chưa có cột Cost of Goods (tải lại file Dashboard ngày đó) và ${NB.fN(x.khong_co_trong_list || 0)} dòng mẫu không có trong List.`;
  });
  /* Chỉ nạp lại khi nhật ký tải lên đổi (có file mới / xoá file), không nạp mỗi lần vẽ lại */
  let khoa = null;
  dash.onData(() => {
    const tl = dash.data('tai_len');
    if (tl.status !== 'ok') return;
    const k = (tl.data[0]?.id ?? '') + '|' + (tl.data[0]?.luc ?? '') + '|' + tl.data.length;
    if (k === khoa) return;
    khoa = k; nap();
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
