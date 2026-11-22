/* Hộp lọc kiểu Excel dùng chung: sắp xếp, tìm, (Chọn tất cả), tích giá trị kèm số dòng, điều kiện số. */
window.LOCX = (() => {
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  let pop = null;
  const dong = () => { pop?.remove(); pop = null; };
  document.addEventListener('mousedown', (e) => { if (pop && !pop.contains(e.target) && !e.target.closest('.nb-loc-nut')) dong(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') dong(); });

  /* Điều kiện số: ">10", "<5", ">=3", "10-20", "-" (ô trống); cột % gõ theo % */
  function dungDk(v, q, phanTram) {
    q = (q || '').trim();
    if (!q) return true;
    if (q === '-' || q.toLowerCase() === 'trống') return v == null || v === '';
    if (v == null || v === '') return false;
    const x = phanTram ? v * 100 : v;
    const m = q.replace(',', '.').match(/^(>=|<=|>|<|=)?\s*(-?\d+(?:\.\d+)?)\s*(?:-\s*(-?\d+(?:\.\d+)?))?\s*%?$/);
    if (!m) return true;
    const a = Number(m[2]);
    if (m[3] != null) return x >= a && x <= Number(m[3]);
    return { '>': x > a, '<': x < a, '>=': x >= a, '<=': x <= a, '=': Math.abs(x - a) < 1e-9 }[m[1] || '='];
  }

  /* o = { id, tieuDe, so, phanTram, ds: [[nhãn, số dòng]], fmt(nhãn), cu: {vals:Set|null, dk}, apDung(l|null), sap(chieu) } */
  function mo(nut, o) {
    if (pop?.dataset.id === o.id) { dong(); return; }
    dong();
    const ds = [...o.ds].sort((a, b) => (o.so ? Number(a[0]) - Number(b[0]) : String(a[0]).localeCompare(String(b[0]), 'vi')));
    const giu = new Set(o.cu?.vals ?? ds.map((x) => x[0]));
    pop = el('div', 'loc-pop'); pop.dataset.id = o.id; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', 'Lọc ' + o.tieuDe);
    const r0 = nut.getBoundingClientRect();
    pop.style.top = r0.bottom + window.scrollY + 4 + 'px';
    pop.style.left = Math.max(8, Math.min(window.innerWidth - 300, r0.left + window.scrollX - 120)) + 'px';
    const hang = el('div', 'loc-sap');
    const s1 = el('button', 'nb-btn-sm', o.so ? 'Nhỏ → lớn' : 'A → Z'), s2 = el('button', 'nb-btn-sm', o.so ? 'Lớn → nhỏ' : 'Z → A');
    s1.type = s2.type = 'button';
    s1.addEventListener('click', () => { dong(); o.sap(1); });
    s2.addEventListener('click', () => { dong(); o.sap(-1); });
    hang.append(s1, s2); pop.append(hang);
    let dk = null;
    if (o.so) {
      const lb = el('label', 'loc-dk', 'Điều kiện ');
      dk = el('input'); dk.type = 'text'; dk.value = o.cu?.dk || ''; dk.placeholder = o.phanTram ? '>30  (theo %)' : '>10, <5, 10-20';
      lb.append(dk); pop.append(lb);
    }
    const tim = el('input', 'loc-tim'); tim.type = 'search'; tim.placeholder = 'Tìm giá trị…'; pop.append(tim);
    const tatCa = el('label', 'loc-muc tat-ca'); const cbAll = el('input'); cbAll.type = 'checkbox'; tatCa.append(cbAll, el('span', null, '(Chọn tất cả)')); pop.append(tatCa);
    const list = el('div', 'loc-list'); pop.append(list);
    const fmt = (k) => (o.fmt && k !== '(Trống)' ? o.fmt(k) : k);
    const cbs = [];
    const khop = (k) => { const q = tim.value.trim().toLowerCase(); return !q || String(fmt(k)).toLowerCase().includes(q); };
    const ve = () => {
      list.replaceChildren(); cbs.length = 0;
      for (const [k, n] of ds) {
        if (!khop(k)) continue;
        const lb = el('label', 'loc-muc'); const cb = el('input'); cb.type = 'checkbox'; cb.checked = giu.has(k);
        cb.addEventListener('change', () => { cb.checked ? giu.add(k) : giu.delete(k); cbAll.checked = cbs.every((x) => x.checked); });
        cbs.push(cb); lb.append(cb, el('span', null, fmt(k)), el('small', null, String(n))); list.append(lb);
      }
      cbAll.checked = cbs.length > 0 && cbs.every((x) => x.checked);
    };
    cbAll.addEventListener('change', () => { for (const cb of cbs) cb.checked = cbAll.checked; for (const [k] of ds) if (khop(k)) cbAll.checked ? giu.add(k) : giu.delete(k); });
    tim.addEventListener('input', ve);
    ve();
    const nut2 = el('div', 'loc-nut');
    const ok = el('button', 'nb-btn', 'Lọc'), xoa = el('button', 'nb-btn-sm', 'Bỏ lọc cột này');
    ok.type = xoa.type = 'button';
    ok.addEventListener('click', () => {
      const l = { vals: ds.every(([k]) => giu.has(k)) ? null : new Set(giu), dk: dk ? dk.value.trim() : '' };
      dong(); o.apDung(l.vals || l.dk ? l : null);
    });
    xoa.addEventListener('click', () => { dong(); o.apDung(null); });
    nut2.append(xoa, ok); pop.append(nut2);
    document.body.append(pop);
    (dk || tim).focus();
  }
  return { mo, dong, dungDk };
})();
