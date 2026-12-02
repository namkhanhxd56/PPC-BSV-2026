/* Lớp "dash" tối giản: cùng hợp đồng với dashboard Claude (calc / draw / data / params),
   để code dự báo chạy y nguyên trong tool.
   - Nguồn (source) nạp từ /api/du-lieu và /api/rank.
   - calc tính lười, nhớ kết quả tới khi dữ liệu hoặc bộ lọc đổi.
   - draw chạy lại mọi phần tử data-draw đang hiện (không nằm trong [hidden]). */
window.dash = (() => {
  const calcs = {}, draws = new Map(), onDatas = [];
  let sources = {}, cache = {}, status = 'loading';
  const MAC_DINH = { nguoi: 'Tất cả', acc: '630PM', do_do: 'sales', cua_so: 7, top_pct: 20, tang_nguong: 1, tacos_max: 30, margin_min: 0, units_min: 3, nhom: '', so_ngay_khop: 7, so_mau: 10, tin_cay: 80, asin_xem: '' };
  let params = { ...MAC_DINH };
  try { Object.assign(params, JSON.parse(localStorage.getItem('sale-orn-params') || '{}')); } catch {}
  params.asin_xem = '';
  /* Dự án theo đường dẫn: /bsv-boh = Nguyễn Khánh, /seaven = Quang Anh. Trang / là trang tổng (chọn người ở ô Người QL). */
  /* Danh sách dự án do server chèn vào trang (window.DU_AN_DS, lưu ở tool — thêm ở tab Dữ liệu) */
  const DS_DU_AN = Array.isArray(window.DU_AN_DS) && window.DU_AN_DS.length ? window.DU_AN_DS : [{ slug: 'bsv-boh', ten: 'BOH 2', nguoi: 'Nguyễn Khánh' }, { slug: 'seaven', ten: 'Seaven', nguoi: 'Quang Anh' }];
  const DU_AN = Object.fromEntries(DS_DU_AN.map((x) => [x.slug, x]));
  const duAn = DU_AN[(location.pathname.split('/')[1] || '').toLowerCase()] || null;
  if (duAn) params.nguoi = 'Tất cả';  /* trang dự án: mặc định cả dự án, chọn người ở ô Người QL */
  /* Khoảng ngày chọn tay không lưu qua lần mở sau — để có số ngày mới là bảng tự chạy tới ngày đó */
  delete params.dg_tu; delete params.dg_den; delete params.ss_tu; delete params.ss_den;
  const colors = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];

  function data(id) {
    if (id in sources) return { status: 'ok', data: sources[id] };
    const c = calcs[id];
    if (!c) return { status: status === 'error' ? 'error' : 'loading', data: [] };
    if (!(id in cache)) {
      const ins = c.inputs.map((i) => data(i));
      if (ins.some((x) => x.status === 'error')) return { status: 'error', data: [] };
      if (ins.some((x) => x.status !== 'ok')) return { status: 'loading', data: [] };
      const t0 = performance.now();
      try { cache[id] = c.fn(...ins.map((x) => x.data)); (window.__tg ??= {})['calc:' + id] = Math.round(performance.now() - t0); }
      catch (e) { console.error('calc', id, e); cache[id] = undefined; return { status: 'error', data: [], message: String(e) }; }
    }
    return { status: 'ok', data: cache[id] };
  }
  let hen = 0, henT = 0;
  /* Vẽ ở khung hình kế tiếp; tab nền / khung bị ẩn không chạy requestAnimationFrame nên có setTimeout dự phòng. */
  function veLai() {
    cancelAnimationFrame(hen); clearTimeout(henT);
    const ve = () => {
      cancelAnimationFrame(hen); clearTimeout(henT);
      for (const f of onDatas) try { f(); } catch (e) { console.error(e); }
      for (const name of draws.keys()) chay(name);
    };
    hen = requestAnimationFrame(ve);
    henT = setTimeout(ve, 80);
  }
  function chay(name) {
    const fn = draws.get(name);
    if (!fn) return;
    for (const el of document.querySelectorAll(`[data-draw="${name}"]`)) {
      if (el.parentElement?.closest('[hidden]')) continue; /* bản thân phần tử được tự ẩn/hiện */
      const t0 = performance.now();
      try { fn(el); } catch (e) { console.error('draw', name, e); }
      (window.__tg ??= {})['draw:' + name] = Math.round(performance.now() - t0);
    }
  }
  let rong = 0;
  window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - rong) > 4) { rong = window.innerWidth; veLai(); } });
  return {
    colors,
    calc(id, o) { calcs[id] = o; },
    loader() {},
    data,
    draw(name, fn) { if (fn) draws.set(name, fn); else chay(name); },
    onData(fn) { onDatas.push(fn); },
    params: () => params,
    duAn, dsDuAn: DS_DU_AN,
    setParams(o) {
      for (const [k, v] of Object.entries(o)) { if (v === null || v === undefined) params[k] = MAC_DINH[k] ?? ''; else params[k] = v; }
      try { const { asin_xem, dg_tu, dg_den, ss_tu, ss_den, ...luu } = params; if (duAn) delete luu.nguoi; localStorage.setItem('sale-orn-params', JSON.stringify(luu)); } catch {}
      cache = {}; veLai();
    },
    resetParams() { params = { ...MAC_DINH }; cache = {}; veLai(); },
    tinhVoi(p, fn) {
      const cu = params, cacheCu = cache;
      params = { ...MAC_DINH, ...p }; cache = {};
      try { return fn(); } finally { params = cu; cache = cacheCu; }
    },
    macDinh: () => ({ ...MAC_DINH }),
    setLink() {},
    refresh() {},
    setSources(o, st) { Object.assign(sources, o); if (st) status = st; cache = {}; veLai(); },
    setStatus(st) { status = st; veLai(); },
    redraw: veLai,
  };
})();
