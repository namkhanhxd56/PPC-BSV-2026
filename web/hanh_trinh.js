/* Hành trình dự báo: mỗi khi có thêm số ngày mới, chụp lại dự báo với tham số chuẩn và lưu trên tool,
   để cuối mùa đối chiếu dự báo từng lúc với số thực tế. */
(() => {
  const dmy = (s) => (s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
  let khoaDaChup = null, dangChup = false;

  /* Tham số chuẩn cho mọi bản chụp (không theo bộ lọc người xem đang chỉnh) */
  const CHUAN = () => { const m = dash.macDinh(); return { cua_so: m.cua_so, so_ngay_khop: m.so_ngay_khop, so_mau: m.so_mau, tin_cay: m.tin_cay, top_pct: m.top_pct, tang_nguong: m.tang_nguong, tacos_max: m.tacos_max, margin_min: m.margin_min, units_min: m.units_min }; };

  function khoaHienTai() {
    const mh = dash.data('mo_hinh'), mq = dash.data('mau_quan_ly');
    if (mh.status !== 'ok' || mq.status !== 'ok' || !mh.data.length) return null;
    return mh.data.map((r) => `${r.acc}:${r.ngay_cuoi}`).sort().join('|') + `|mau:${mq.data.length}|v4`;  /* v2: bản chụp có thêm nhóm phân loại */
  }

  async function chup() {
    const khoa = khoaHienTai();
    if (!khoa || khoa === khoaDaChup || dangChup) return;
    dangChup = true;
    await new Promise((r) => setTimeout(r, 1500)); /* để trang vẽ xong trước, việc chụp chạy sau */
    try {
      const chuan = CHUAN();
      const tong = { ty_le: {}, mau: {} };
      /* Nhóm phân loại lúc chụp: theo từng acc (top % trong acc) và theo "Tất cả" (top % trên mọi acc) */
      const nhomAcc = new Map(), nhomTatCa = new Map();
      for (const acc of [...(dash.data('ds_acc').data || []), 'Tất cả']) {
        tong.ty_le[acc] = {};
        for (const do_do of ['units', 'sales']) {
          dash.tinhVoi({ ...chuan, acc, do_do }, () => {
            const t = dash.data('tong_ket').data?.[0];
            if (t) tong.ty_le[acc][do_do] = { da_ban: t.da_ban, con_lai: t.con_lai, thap: t.con_lai_thap, cao: t.con_lai_cao, ca_mua: t.ca_mua, den: t.den, het: t.het };
            if (do_do === 'units') {
              for (const b of dash.data('bcg').data || []) (acc === 'Tất cả' ? nhomTatCa : nhomAcc).set(b.acc + '|' + b.asin, b);
              const m = dash.data('theo_doi_tong').data?.[0];
              if (m) tong.mau[acc] = { da_ban: m.da_ban, con_lai: m.du_bao, thap: m.du_bao_thap, cao: m.du_bao_cao, ca_mua: m.ca_mua, so_ma: m.so_ma, dang_ban: m.dang_ban };
            }
          });
        }
      }
      const theo_mau = dash.tinhVoi({ ...chuan, acc: 'Tất cả' }, () => (dash.data('theo_doi').data || [])
        .map((r) => {
          const k = r.acc + '|' + r.asin, b = nhomAcc.get(k), t = nhomTatCa.get(k);
          const so = (x, n) => (x == null ? null : Math.round(x * 10 ** n) / 10 ** n);
          /* 0–7: dự báo như cũ; 8–14: nhóm theo acc, nhóm theo tất cả, units 7 ngày, units 7 ngày trước, TACoS, biên lãi, tăng so với acc */
          return [r.acc, r.asin, r.ma, r.da_ban, r.du_bao_units, r.du_bao_thap, r.du_bao_cao, r.khop_1,
            b?.nhom ?? 'Chưa bán', t?.nhom ?? 'Chưa bán', b?.units ?? 0, b?.units_truoc ?? 0, so(b?.tacos, 4), so(b?.bien_lai, 4), so(b?.tang_tuong_doi, 3),
            /* 15–17: dự báo chỉnh tay, tồn, kết luận hàng lúc chụp */
            r.du_bao_tay ?? null, r.ton ?? null, r.ket_luan ?? null,
            /* 18–19: ngày dự báo đầu tiên + dự báo units từng ngày (theo đường, chưa nhân chỉnh tay) đến 24/12 */
            r.ngay_dau ?? null, r.d_co_so ?? null];
        }));
      const ngay = (dash.data('mo_hinh').data || []).map((r) => r.ngay_cuoi).sort().at(-1);
      await API.post('/api/du-bao/luu', { khoa, ngay_du_lieu: ngay, tham_so: chuan, tong, theo_mau });
      khoaDaChup = khoa;
      await napHanhTrinh();
    } catch (e) { console.error('chụp dự báo', e); }
    dangChup = false;
  }
  async function napHanhTrinh() {
    try { dash.setSources({ hanh_trinh: await (await fetch('/api/du-bao/hanh-trinh')).json() }); } catch {}
    try { dash.setSources({ lich_su_nhom: await (await fetch('/api/lich-su-nhom')).json() }); } catch {}
    try { dash.setSources({ do_chinh_xac: await (await fetch('/api/du-bao/do-chinh-xac')).json() }); } catch {}
  }

  /* Đọc giá trị theo lựa chọn "Xem" */
  const chon = () => (document.getElementById('ht-xem')?.value || 'mau|Tất cả').split('|');
  function dong() {
    const d = dash.data('hanh_trinh');
    if (d.status !== 'ok') return null;
    const [loai, acc, do_do] = chon();
    return d.data.map((b) => {
      const v = loai === 'mau' ? b.tong.mau?.[acc] : b.tong.ty_le?.[acc]?.[do_do || 'units'];
      return v ? { luc: b.luc, ngay: b.ngay_du_lieu, ...v } : null;
    }).filter(Boolean);
  }
  const fmt = () => (chon()[2] === 'sales' ? NB.fUSD : NB.fN);

  dash.draw('ht-bang', (tb) => {
    const R = dong();
    tb.replaceChildren();
    if (!R) return;
    const f = fmt(), thuc = R.at(-1)?.da_ban;
    for (const r of [...R].reverse()) {
      const tr = document.createElement('tr');
      for (const t of [r.luc.replace('T', ' ').slice(0, 16), dmy(r.ngay), f(r.da_ban), f(r.con_lai), `${f(r.thap)} – ${f(r.cao)}`, f(r.ca_mua), f(thuc)]) {
        const c = document.createElement('td'); c.textContent = t; tr.append(c);
      }
      tb.append(tr);
    }
  });
  dash.draw('ht-note', (p) => {
    const R = dong();
    p.textContent = !R ? '' : !R.length ? 'Chưa có bản chụp nào — bản đầu tiên được lưu ngay khi trang tải xong số liệu.'
      : `${R.length} bản chụp. Cột "Thực tế đến nay" là số đã bán ở bản chụp mới nhất; hết mùa (sau 24/12) cột này là thực tế cả mùa để so với "Cả mùa dự kiến" của từng bản.`;
  });
  dash.draw('c-hanh-trinh', (el) => {
    const R = dong();
    if (!R || !R.length) return NB.state(el, { status: R ? 'ok' : 'loading' }, 'Chưa có bản chụp dự báo.');
    el.classList.remove('dash-skeleton'); el.replaceChildren();
    const f = fmt(), W = Math.max(280, el.clientWidth || 600), H = 200;
    const D = R.map((r, i) => ({ ...r, i, ca_thap: r.da_ban + r.thap, ca_cao: r.da_ban + r.cao }));
    const yMax = d3.max(D, (r) => Math.max(r.ca_cao, r.ca_mua, r.da_ban)) || 1;
    const y = d3.scaleLinear().domain([0, yMax]).nice().range([H - 26, 10]);
    const ml = 56, mr = 14;
    const x = D.length > 1 ? d3.scalePoint().domain(D.map((r) => r.i)).range([ml, W - mr]) : () => (ml + W - mr) / 2;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Dự báo cả mùa qua từng bản chụp');
    svg.append('g').attr('class', 'nb-grid').selectAll('line').data(y.ticks(4)).join('line').attr('x1', ml).attr('x2', W - mr).attr('y1', y).attr('y2', y);
    const ax = svg.append('g').attr('class', 'nb-axis');
    ax.selectAll('text.y').data(y.ticks(4)).join('text').attr('x', ml - 6).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').text((v) => (chon()[2] === 'sales' ? '$' + d3.format('~s')(v) : d3.format('~s')(v)));
    const buoc = Math.max(1, Math.ceil(D.length / Math.max(2, Math.floor((W - ml) / 60))));
    ax.selectAll('text.x').data(D.filter((_, k) => k % buoc === 0 || k === D.length - 1)).join('text').attr('x', (r) => x(r.i)).attr('y', H - 8).attr('text-anchor', 'middle').text((r) => dmy(r.ngay));
    if (D.length > 1) svg.append('path').datum(D).attr('d', d3.area().x((r) => x(r.i)).y0((r) => y(r.ca_thap)).y1((r) => y(r.ca_cao))).style('fill', NB.C(0)).style('opacity', 0.15);
    svg.append('path').datum(D).attr('d', d3.line().x((r) => x(r.i)).y((r) => y(r.ca_mua))).style('fill', 'none').style('stroke', NB.C(0)).style('stroke-width', 2);
    svg.append('g').selectAll('circle').data(D).join('circle').attr('cx', (r) => x(r.i)).attr('cy', (r) => y(r.ca_mua)).attr('r', 3.5).style('fill', NB.C(0));
    svg.append('path').datum(D).attr('d', d3.line().x((r) => x(r.i)).y((r) => y(r.da_ban))).style('fill', 'none').style('stroke', 'var(--color-ok)').style('stroke-width', 2).style('stroke-dasharray', '4 3');
    const tip = NB.tip(el);
    svg.append('g').selectAll('rect').data(D).join('rect').attr('x', (r) => x(r.i) - 12).attr('width', 24).attr('y', 0).attr('height', H).style('fill', 'transparent')
      .on('pointerenter', (ev, r) => { const [mx, my] = d3.pointer(ev, el); NB.showTip(el, tip, mx, my, [[`Lưu ${r.luc.replace('T', ' ').slice(5, 16)} · số đến ${dmy(r.ngay)}`], ['Cả mùa dự kiến', f(r.ca_mua), NB.C(0)], ['Khoảng', `${f(r.ca_thap)} – ${f(r.ca_cao)}`], ['Đã bán lúc lưu', f(r.da_ban), 'var(--color-ok)']]); })
      .on('pointerleave', () => { tip.hidden = true; });
  });
  for (const s of document.querySelectorAll('#ht-xem')) s.addEventListener('change', () => { dash.draw('ht-bang'); dash.draw('ht-note'); dash.draw('c-hanh-trinh'); });

  dash.onData(() => { chup(); });
  napHanhTrinh();
})();
