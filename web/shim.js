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
  delete params.dg_tu; delete params.dg_den; delete params.ss_tu; delete params.ss_den; delete params.pl_tu; delete params.pl_den;
  const colors = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)', 'var(--c6)'];

  /* Ghi lại mỗi calc đọc những bộ lọc (params) và nguồn/calc nào, để khi đổi bộ lọc hoặc nạp thêm nguồn chỉ tính lại
     các calc bị ảnh hưởng (trước đây xoá hết → mỗi lần bấm nút điện thoại phải tính lại cả các tab đang ẩn). */
  let deps = {};
  const khung = [];
  function data(id) {
    if (khung.length) khung[khung.length - 1].d.add(id);
    if (id in sources) return { status: 'ok', data: sources[id] };
    const c = calcs[id];
    if (!c) return { status: status === 'error' ? 'error' : 'loading', data: [] };
    if (!(id in cache)) {
      const f = { p: new Set(), d: new Set(c.inputs), all: false };
      khung.push(f);
      try {
        const ins = c.inputs.map((i) => data(i));
        if (ins.some((x) => x.status === 'error')) return { status: 'error', data: [] };
        if (ins.some((x) => x.status !== 'ok')) return { status: 'loading', data: [] };
        const t0 = performance.now();
        try { cache[id] = c.fn(...ins.map((x) => x.data)); (window.__tg ??= {})['calc:' + id] = Math.round(performance.now() - t0); }
        catch (e) { console.error('calc', id, e); cache[id] = undefined; return { status: 'error', data: [], message: String(e) }; }
      } finally { khung.pop(); deps[id] = f; }
    }
    return { status: 'ok', data: cache[id] };
  }
  function boDi(doiP, doiD) {
    const bo = new Set();
    for (const id of Object.keys(cache)) {
      const f = deps[id];
      if (!f || f.all || [...doiP].some((k) => f.p.has(k)) || [...doiD].some((k) => f.d.has(k))) bo.add(id);
    }
    for (let them = true; them;) {
      them = false;
      for (const id of Object.keys(cache)) if (!bo.has(id) && [...deps[id].d].some((k) => bo.has(k))) { bo.add(id); them = true; }
    }
    for (const id of bo) delete cache[id];
  }
  const theoDoi = (t) => new Proxy(t, {
    get(o, k) { if (khung.length && typeof k === 'string') khung[khung.length - 1].p.add(k); return o[k]; },
    ownKeys(o) { if (khung.length) khung[khung.length - 1].all = true; return Reflect.ownKeys(o); },
  });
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
    params: () => (khung.length ? theoDoi(params) : params),
    duAn, dsDuAn: DS_DU_AN,
    setParams(o) {
      const doi = new Set();
      for (const [k, v] of Object.entries(o)) {
        const moi = v === null || v === undefined ? (MAC_DINH[k] ?? '') : v;
        if (params[k] !== moi) doi.add(k);
        params[k] = moi;
      }
      try { const { asin_xem, dg_tu, dg_den, ss_tu, ss_den, pl_tu, pl_den, ...luu } = params; if (duAn) delete luu.nguoi; localStorage.setItem('sale-orn-params', JSON.stringify(luu)); } catch {}
      if (doi.size) boDi(doi, new Set()); else cache = {};  /* gọi setParams không đổi gì = ép tính lại hết (như cũ) */
      veLai();
    },
    resetParams() { params = { ...MAC_DINH }; cache = {}; veLai(); },
    tinhVoi(p, fn) {
      const cu = params, cacheCu = cache, depsCu = deps;
      params = { ...MAC_DINH, ...p }; cache = {}; deps = {};
      try { return fn(); } finally { params = cu; cache = cacheCu; deps = depsCu; }
    },
    macDinh: () => ({ ...MAC_DINH }),
    setLink() {},
    refresh() {},
    setSources(o, st) { Object.assign(sources, o); if (st) status = st; boDi(new Set(), new Set(Object.keys(o))); veLai(); },
    setStatus(st) { status = st; veLai(); },
    redraw: veLai,
  };
})();
