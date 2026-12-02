/* Tab Dữ liệu: tải file (Sellerboard Dashboard / Ads / Stock / List COGS), phạm vi số liệu, đồng bộ Postgres,
   danh sách mẫu, người quản lý, mục tiêu, giá vốn (COGS).
   Tách khỏi main.js (02/12/2026) để cộng tác viên sửa riêng — xem HUONG-DAN-CONG-TAC.md.
   Dùng chung từ main.js: API (napLai, post, dongBo, dongBoHomNay), thongBao, thuocDuAn, ACC_DA. */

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
  /* Hỏi ngày cho 1 file khi tool không tự đọc được (tên file và nội dung đều không ghi ngày). Trả 'YYYY-MM-DD' hoặc null (bỏ qua). */
  function hoiNgay(tenFile, lyDo) {
    return new Promise((xong) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'hoi-ngay';
      dlg.setAttribute('aria-labelledby', 'hoi-ngay-tieu-de');
      const f = document.createElement('form'); f.method = 'dialog';
      const h = document.createElement('h3'); h.id = 'hoi-ngay-tieu-de'; h.textContent = 'File này là số của ngày nào?';
      const p = document.createElement('p'); p.className = 'nb-sub'; p.textContent = `${tenFile} — ${lyDo}. Chọn ngày của số liệu để nạp.`;
      const lb = document.createElement('label'); lb.className = 'nb-field'; lb.textContent = 'Ngày của số liệu ';
      const inp = document.createElement('input'); inp.type = 'date'; inp.required = true; inp.autocomplete = 'off';
      inp.max = new Date().toISOString().slice(0, 10);
      lb.append(inp);
      const nut = document.createElement('div'); nut.className = 'nb-controls';
      const ok = document.createElement('button'); ok.type = 'submit'; ok.className = 'nb-btn'; ok.value = 'ok'; ok.textContent = 'Nạp với ngày này';
      const bo = document.createElement('button'); bo.type = 'button'; bo.className = 'nb-btn-sm'; bo.textContent = 'Bỏ qua file này';
      bo.addEventListener('click', () => dlg.close('bo'));
      nut.append(ok, bo);
      f.append(h, p, lb, nut); dlg.append(f); document.body.append(dlg);
      dlg.addEventListener('close', () => { const v = dlg.returnValue === 'ok' && inp.value ? inp.value : null; dlg.remove(); xong(v); });
      dlg.showModal(); inp.focus();
    });
  }
  /* Gửi 1 file; lỗi "không đọc được ngày" (can_ngay) thì hỏi ngày rồi gửi lại */
  async function guiFile(f, h) {
    for (;;) {
      const res = await fetch('/api/tai-len', { method: 'POST', body: f, headers: h });
      let o = {};
      try { o = await res.json(); } catch {}
      if (res.ok) return o;
      if (o.can_ngay && !h['X-Ngay']) {
        const ngay = await hoiNgay(f.name, o.loi);
        if (!ngay) throw new Error('bỏ qua — chưa chọn ngày của số liệu');
        h = { ...h, 'X-Ngay': ngay };
        continue;
      }
      throw new Error(o.loi || `Máy chủ trả ${res.status}`);
    }
  }
  async function taiLen(files, o) {
    const acc = document.getElementById(o.acc).value;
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
        const h = { 'X-Filename': encodeURIComponent(f.name), 'X-Acc': encodeURIComponent(accGui) };
        if (o.nam) h['X-Nam'] = String(o.nam);
        const r = await guiFile(f, h);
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
  noiVung('tai-vung', 'tai-file', { acc: 'tai-acc', ds: 'tai-ds' });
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
  /* Phân nhóm dự án × người quản lý từ sheet "Data phân nhóm" (cột Mã/ASIN, Account, Dự án, Người quản lý) */
  const fp = document.getElementById('form-phan-nhom');
  dash.onData(() => { const l = dash.data('cai_dat').data?.sheet_phan_nhom; if (fp && l && !fp.elements.link.value) fp.elements.link.value = l; });
  if (fp) fp.addEventListener('submit', async (e) => {
    e.preventDefault();
    const b = fp.querySelector('button[type=submit]'), kq = document.getElementById('phan-nhom-kq');
    b.disabled = true; b.textContent = 'Đang đọc sheet…';
    try {
      const r = await API.post('/api/mau/nhap-phan-nhom', { link: fp.elements.link.value });
      thongBao(`Đã phân nhóm ${NB.fN(r.so_dong)} mã · thêm ${NB.fN(r.mau_moi)} mẫu mới` + (r.acc_moi.length ? ` · store mới: ${r.acc_moi.join(', ')}` : '') + (r.du_an_moi.length ? ` · dự án mới: ${r.du_an_moi.join(', ')}` : '') + '.');
      if (kq) {
        const dong = r.nhom.map((x) => `${x.du_an} · ${x.nguoi}: ${NB.fN(x.so_mau)}`).join(' | ');
        kq.textContent = `${dong}${r.so_bo_thieu_acc ? ` — bỏ ${r.so_bo_thieu_acc} dòng thiếu Account: ${r.bo_thieu_acc.join(', ')}${r.so_bo_thieu_acc > r.bo_thieu_acc.length ? '…' : ''}` : ''}${r.bo_da_xoa ? ` — ${r.bo_da_xoa} mã đã xoá trên tool nên bỏ qua` : ''}`;
      }
      dash.dsDuAn.splice(0, Infinity, ...((await (await fetch('/api/du-lieu')).json()).du_an || dash.dsDuAn));
      window.veChonDuAn?.();
      await API.napLai();
    } catch (er) { thongBao('Không nhập được: ' + er.message, true); }
    b.disabled = false; b.textContent = 'Nhập phân nhóm';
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
      const o = (dem[x.nguoi] ??= { n: 0, acc: new Set(), da: new Set() }); o.n++; o.acc.add(x.acc); if (x.du_an) o.da.add(x.du_an); }
    for (const [ng, o] of Object.entries(dem)) {
      const tr = document.createElement('tr');
      for (const t of [ng, [...o.da].sort().join(', ') || '—', NB.fN(o.n), [...o.acc].sort().join(', ')]) { const td = document.createElement('td'); td.textContent = t; tr.append(td); }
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
