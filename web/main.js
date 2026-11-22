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
      dash.setSources({
        ngay: doiObj(d.cot.ngay, d.ngay), asin_ngay: doiObj(d.cot.asin_ngay, d.asin_ngay), ads_ngay: doiObj(d.cot.ads_ngay, d.ads_ngay),
        san_pham: doiObj(d.cot.san_pham, d.san_pham), mau_quan_ly: d.mau_quan_ly, di_hang: d.di_hang, cai_dat: d.cai_dat || {},
        tai_len: d.tai_len, pham_vi: d.pham_vi,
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
  return { napLai, napRank, post };
})();

function thongBao(t, loi) {
  for (const el of document.querySelectorAll('#thong-bao')) { el.textContent = t; el.classList.toggle('loi', !!loi); el.hidden = !t; }
}

/* ---------- Tab ---------- */
(() => {
  const TABS = ['du-bao', 'danh-gia', 'du-lieu'];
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

/* ---------- Bộ lọc acc dùng chung (thanh trên cùng) ---------- */
(() => {
  for (const el of document.querySelectorAll('#f-acc-chung')) el.addEventListener('change', () => dash.setParams({ acc: el.value, asin_xem: '' }));
  dash.onData(() => { for (const el of document.querySelectorAll('#f-acc-chung, #f-acc')) if (document.activeElement !== el) el.value = dash.params().acc ?? '630PM'; });
})();

/* ---------- Khoảng ngày tab Đánh giá ---------- */
(() => {
  const tu = document.getElementById('dg-tu'), den = document.getElementById('dg-den');
  const nhan = (el, k) => el && el.addEventListener('change', () => { if (el.value && el.validity.valid) dash.setParams({ [k]: el.value }); });
  nhan(tu, 'dg_tu'); nhan(den, 'dg_den');
  for (const b of document.querySelectorAll('[data-nhanh]')) b.addEventListener('click', () => {
    const d = dash.data('dg_tong');
    const cuoi = (dash.data('mo_hinh').data || []).filter((r) => (dash.params().acc ?? '630PM') === 'Tất cả' || r.acc === (dash.params().acc ?? '630PM')).map((r) => r.ngay_cuoi).sort().at(-1);
    if (!cuoi) return;
    const n = b.dataset.nhanh;
    const tuMoi = n === 'mua' ? '2026-11-01' : DG.day(cuoi, -(Number(n) - 1));
    dash.setParams({ dg_tu: tuMoi, dg_den: cuoi });
    void d;
  });
  dash.onData(() => {
    const d = dash.data('dg_tong');
    if (d.status !== 'ok' || !d.data?.[0]) return;
    if (tu && document.activeElement !== tu) tu.value = d.data[0].tu;
    if (den && document.activeElement !== den) den.value = d.data[0].den;
  });
})();

/* ---------- Tab Dữ liệu ---------- */
(() => {
  /* Một hàm tải cho cả 2 vùng: vùng chính (năm nay + ads) và vùng tham chiếu 2025 (X-Nam = 2025). */
  async function taiLen(files, o) {
    const acc = document.getElementById(o.acc).value, ngay = o.ngay ? document.getElementById(o.ngay).value : '';
    const dsEl = document.getElementById(o.ds);
    const list = [...files].filter((f) => /\.(xlsx|csv|txt|tsv)$/i.test(f.name) && !f.name.startsWith('~$'));
    if (!list.length) return;
    let ok = 0;
    for (const f of list) {
      const li = document.createElement('li'); li.textContent = f.name + ' — đang đọc…'; dsEl.prepend(li);
      try {
        const h = { 'X-Filename': encodeURIComponent(f.name), 'X-Acc': encodeURIComponent(acc), 'X-Ngay': encodeURIComponent(ngay) };
        if (o.nam) h['X-Nam'] = String(o.nam);
        const r = await API.post('/api/tai-len', f, h);
        li.textContent = `${f.name} — ${r.loai} · ${r.acc} · ${r.tu === r.den ? r.tu : r.tu + ' → ' + r.den} · ${r.so_dong} dòng ASIN`;
        li.className = 'ok'; ok++;
      } catch (e) { li.textContent = `${f.name} — KHÔNG nhận: ${e.message}`; li.className = 'loi'; }
    }
    thongBao(`Đã nhận ${ok}/${list.length} file${o.nam ? ' tham chiếu ' + o.nam : ''}.`, ok < list.length);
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
  noiVung('tc-vung', 'tc-file', { acc: 'tc-acc', ds: 'tc-ds', nam: 2025 });
  const xoa = document.getElementById('tc-xoa');
  if (xoa) xoa.addEventListener('click', async () => {
    const acc = document.getElementById('tc-acc').value;
    if (!xoa.dataset.chac) { xoa.dataset.chac = '1'; xoa.textContent = `Bấm lần nữa để xoá số 2025 của ${acc || 'mọi acc'}`; setTimeout(() => { delete xoa.dataset.chac; xoa.textContent = 'Xoá số 2025 để nạp lại'; }, 4000); return; }
    delete xoa.dataset.chac; xoa.disabled = true;
    try { const r = await API.post('/api/xoa-nam', { nam: 2025, acc }); thongBao(`Đã xoá ${r.so_dong} dòng số 2025${acc ? ' của ' + acc : ''}.`); await API.napLai(); }
    catch (e) { thongBao('Không xoá được: ' + e.message, true); }
    xoa.disabled = false; xoa.textContent = 'Xoá số 2025 để nạp lại';
  });
  dash.draw('tc-tom-tat', (tb) => {
    const d = dash.data('pham_vi');
    tb.replaceChildren();
    if (d.status !== 'ok') return;
    const R = (d.data.sellerboard || []).filter((r) => r.nam === '2025');
    if (!R.length) { const tr = document.createElement('tr'); const c = document.createElement('td'); c.colSpan = 7; c.textContent = 'Chưa có số 2025 — tab Dự báo cần bộ này để có đường năm trước và tập mẫu khớp.'; tr.append(c); tb.append(tr); return; }
    for (const r of R) {
      const tr = document.createElement('tr');
      for (const t of [r.acc, r.tu, r.den, r.n, NB.fN(r.so_asin), NB.fN(r.units), NB.fUSD(r.sales)]) { const c = document.createElement('td'); c.textContent = t ?? ''; tr.append(c); }
      tb.append(tr);
    }
  });
  const nut = document.getElementById('nhap-mau');
  if (nut) nut.addEventListener('click', async () => {
    nut.disabled = true;
    try { const r = await API.post('/api/mau/nhap-sheet', {}); thongBao(`Đã nhập ${r.so_mau} mẫu từ Sheet1.`); await API.napLai(); }
    catch (e) { thongBao('Không nhập được danh sách: ' + e.message, true); }
    nut.disabled = false;
  });
  const nr = document.getElementById('tai-lai-rank');
  if (nr) nr.addEventListener('click', async () => { nr.disabled = true; await API.napRank(true); nr.disabled = false; thongBao('Đã đọc lại tab Ranking.'); });

  const fm = document.getElementById('form-muc-tieu');
  if (fm) fm.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await API.post('/api/cai-dat', { muc_tieu_rev: Number(fm.elements.muc_tieu_rev.value || 0), muc_tieu_tu: fm.elements.muc_tieu_tu.value, muc_tieu_den: fm.elements.muc_tieu_den.value });
      thongBao('Đã lưu mục tiêu.'); await API.napLai();
    } catch (er) { thongBao('Không lưu được: ' + er.message, true); }
  });
  dash.onData(() => {
    const c = dash.data('cai_dat');
    if (c.status !== 'ok' || !fm) return;
    for (const [k, mac] of [['muc_tieu_rev', ''], ['muc_tieu_tu', '2026-11-01'], ['muc_tieu_den', '2026-12-31']]) {
      const el = fm.elements[k];
      if (el && document.activeElement !== el && !el.dataset.daSua) el.value = c.data[k] ?? mac;
    }
  });
  const fd = document.getElementById('form-di-hang');
  if (fd) fd.addEventListener('submit', async (e) => {
    e.preventDefault();
    const o = Object.fromEntries(new FormData(fd).entries());
    try {
      await API.post('/api/di-hang', o);
      thongBao(`Đã ghi đi thêm ${o.so_luong} cái cho ${o.asin}.`);
      fd.elements.so_luong.value = ''; fd.elements.ghi_chu.value = '';
      await API.napLai();
    } catch (er) { thongBao('Không ghi được: ' + er.message, true); }
  });

  dash.draw('dl-pham-vi', (tb) => {
    const d = dash.data('pham_vi');
    tb.replaceChildren();
    if (d.status !== 'ok') return;
    const dong = (loai, r) => {
      const tr = document.createElement('tr');
      for (const t of [loai, r.acc, r.nam || (r.tu || '').slice(0, 4), r.tu, r.den, r.n]) { const c = document.createElement('td'); c.textContent = t ?? ''; tr.append(c); }
      tb.append(tr);
    };
    for (const r of d.data.sellerboard || []) dong('Sellerboard', r);
    for (const r of d.data.ads || []) dong('Advertised product', r);
  });
  dash.draw('dl-nhat-ky', (tb) => {
    const d = dash.data('tai_len');
    tb.replaceChildren();
    if (d.status !== 'ok') return;
    for (const r of d.data.slice(0, 40)) {
      const tr = document.createElement('tr');
      for (const t of [r.luc.replace('T', ' ').slice(0, 16), r.ten_file, r.loai === 'ads' ? 'Advertised product' : 'Sellerboard', r.acc, r.tu === r.den ? r.tu : r.tu + ' → ' + r.den, r.so_dong, (r.nguoi || '').split('@')[0]]) {
        const c = document.createElement('td'); c.textContent = t ?? ''; tr.append(c);
      }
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
