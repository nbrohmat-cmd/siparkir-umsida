/* Lembur & Gaji (versi 1.7) — kehadiran harian, lembur PP 35/2021, gaji bulanan pegawai PKWT.
   Semua angka dihitung server; halaman ini menampilkan rinciannya apa adanya agar dapat diperiksa siapa pun yang berhak. */
(function () {
  'use strict';
  const { $, $$, esc, fmt, S, API, can, Router, master, namaShift, namaLokasi, HARI, LS, Lib, Files } = SP;
  const STATUS = ['Hadir', 'Libur', 'Cuti', 'Sakit', 'Izin', 'Alpa'];
  const WARNA_JENIS = { Kerja: 'biru', 'Istirahat mingguan': 'oranye', 'Libur resmi': 'merah' };
  const jam = (v) => (v === undefined || v === null || v === '' || Number(v) === 0 ? '<span class="muted">–</span>' : String(Math.round(Number(v) * 100) / 100).replace('.', ','));
  const jamT = (v) => String(Math.round((Number(v) || 0) * 100) / 100).replace('.', ',');
  const kali = (v) => (Number(v) ? String(Math.round(Number(v) * 100) / 100).replace('.', ',') + '×' : '<span class="muted">–</span>');
  // metode upah lembur: Opsi 1 PP 35/2021 (pengali 1,5×–4×) atau Opsi 2 flat (setiap jam 1× tarif flat) — dari data gaji, atau dari aturan bila belum ada
  // gaji yang sudah dibekukan memakai metode saat dibekukan (tanpa keterangan = versi 1.7.0 = PP 35/2021), bukan pengaturan saat ini
  const flatB = (b, a, status) => (b && b.metode_lembur ? /flat/i.test(b.metode_lembur) : !(status && status !== 'Draft') && !!(a && a.metode === 'flat'));
  const kaliH = (v, f) => (f ? (Number(v) ? '1×' : '<span class="muted">–</span>') : kali(v));
  const namaMetode = (f) => (f ? 'Opsi 2 — flat kebijakan perusahaan' : 'Opsi 1 — PP 35/2021');
  // gaji beku yang metodenya berbeda dengan pengaturan sekarang → jelaskan supaya tidak dikira salah hitung
  const catatanBeku = (d) => {
    if (!d || !d.status || d.status === 'Draft' || !d.aturan || !d.aturan.metode || !d.bulan) return '';
    const fB = flatB(d.bulan, null), fS = d.aturan.metode === 'flat';
    if (fB === fS) return '';
    return UI.callout('fa-lock', `Gaji ini sudah <b>${esc(d.status)}</b> dan dibekukan dengan <b>${namaMetode(fB)}</b>. Pengaturan sekarang <b>${namaMetode(fS)}</b>, yang berlaku untuk gaji berstatus Draft. Untuk menghitung ulang dengan metode sekarang: ${d.status === 'Diajukan' ? '<b>Kembalikan ke Draft</b> di tab Rekap Gaji' : 'Super Admin menekan <b>Buka</b> di tab Rekap Gaji'} → ajukan lagi.`, 'biru');
  };
  const tglHari = (t) => { const d = new Date(t + 'T00:00:00Z'); return HARI[d.getUTCDay()] + ' ' + Number(t.slice(8, 10)); };
  const BLN = (per) => fmt.per(per);
  const css = () => {
    if (document.getElementById('css-lembur')) return;
    document.head.insertAdjacentHTML('beforeend', `<style id="css-lembur">
      .tbl-hadir td,.tbl-hadir th{padding:4px 6px;white-space:nowrap;vertical-align:middle}
      .tbl-hadir select,.tbl-hadir input{font-size:13px;padding:2px 6px;height:30px}
      .tbl-hadir select.st{width:96px}.tbl-hadir select.sh{width:120px}.tbl-hadir input[type=time]{width:96px}.tbl-hadir input.ct{width:150px}
      .tbl-hadir tr.r-libur td{background:#fff1f1}.tbl-hadir tr.r-ist td{background:#fff7e6}.tbl-hadir tr.r-min td:first-child{color:#c0392b;font-weight:600}
      .tbl-hadir tr.r-flag td:first-child{box-shadow:inset 3px 0 0 #dc3545}.tbl-hadir tr.r-luar td{opacity:.55}
      .tbl-hadir .fl{color:#b02a37;font-size:12px;white-space:normal;min-width:180px}
      .slip-t td{padding:4px 8px;border-bottom:1px solid #eee}.slip-t td.r{text-align:right;white-space:nowrap}.slip-t tr.tot td{font-weight:700;border-top:2px solid #333}
      .slip-t tr.sub td{color:#666;font-size:12px}.unsaved{color:#b45309;font-weight:600}
    </style>`);
  };

  SP.Pages.lembur = {
    title: () => (can.int() ? 'Lembur & Gaji' : can.role('SUPERVISOR') ? 'Kehadiran & Lembur' : 'Lembur Saya'),
    sub: 'Kehadiran harian, lembur (PP 35/2021 atau flat sesuai pengaturan) dan gaji bulanan pegawai PKWT',
    prefetch() { if (can.int()) API.prefetch('gaji.rekap', { periode: S.periode }); else API.prefetch('gaji.saya', { periode: S.periode }); },
    render(el, p, ctx) {
      css();
      const T = { rekap: { id: 'rekap', t: 'Rekap Gaji', i: 'fa-money-check-dollar' }, hadir: { id: 'hadir', t: 'Kehadiran & Lembur', i: 'fa-calendar-days' },
        pegawai: { id: 'pegawai', t: 'Pegawai', i: 'fa-id-card' }, saya: { id: 'saya', t: can.role('OPERATOR') ? 'Lembur Saya' : 'Lembur & Gaji Saya', i: 'fa-user-clock' }, aturan: { id: 'aturan', t: 'Cara Menghitung', i: 'fa-scale-balanced' } };
      const tabs = can.int() ? [T.rekap, T.hadir, T.pegawai, T.aturan] : can.role('SUPERVISOR') ? [T.hadir, T.saya, T.aturan] : [T.saya, T.aturan];
      const tab = tabs.some((t) => t.id === p.tab) ? p.tab : tabs[0].id;
      el.innerHTML = UI.tabs(tabs, tab) + '<div data-tb></div>';
      $$('[data-tab]', el).forEach((b) => b.onclick = () => Router.go('lembur', { tab: b.dataset.tab }));
      const tb = $('[data-tb]', el);
      if (tab === 'rekap') return tabRekap(tb, p, ctx);
      if (tab === 'hadir') return tabHadir(tb, p, ctx);
      if (tab === 'pegawai') return tabPegawai(tb, p, ctx);
      if (tab === 'saya') return tabSaya(tb, p, ctx);
      return tabAturan(tb, ctx);
    }
  };

  // =====================================================================
  //  REKAP GAJI (Admin Keuangan, Pimpinan, Super Admin)
  // =====================================================================
  function tabRekap(tb, p, ctx) {
    tb.innerHTML = UI.skKpi(4) + UI.skBox(1);
    API.swr('gaji.rekap', { periode: S.periode }, (d) => { if (ctx.live()) renderRekap(tb, d, ctx); }, { onError: (e) => { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
  }
  function renderRekap(tb, d, ctx) {
    const t = d.total, st = d.status || {}, ro = !!S.viewAs;
    const stTeks = ['Draft', 'Diajukan', 'Disetujui', 'Dibayar'].filter((s) => st[s]).map((s) => UI.badge(s) + ' ' + st[s]).join(' &nbsp; ');
    tb.innerHTML = `<div class="row g-3 mb-1">
        <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(t.biaya_perusahaan), l: 'Biaya SDM ' + BLN(d.periode), sub: d.rows.length + ' pegawai · gaji, lembur, BPJS' + (t.tunj_pph ? ', tunjangan PPh' : ''), c: 'biru', i: 'fa-people-group' })}</div>
        <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(t.upah_lembur), l: 'Upah Lembur · ' + (d.aturan && d.aturan.metode === 'flat' ? 'Opsi 2 flat' : 'Opsi 1 PP 35'), sub: jamT(t.jam_lembur_hk) + ' jam di hari kerja · ' + jamT(t.jam_lembur_libur) + ' jam di hari istirahat/libur' + (d.aturan && d.aturan.metode === 'flat' && t.upah_lembur_pp35 ? ' · menurut PP 35/2021: ' + fmt.rp(t.upah_lembur_pp35) : ''), c: 'oranye', i: 'fa-user-clock' })}</div>
        <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(t.diterima), l: 'Total Diterima Pegawai', sub: 'Setelah iuran BPJS pekerja' + (t.pph21 ? ' & PPh 21' : ''), c: 'hijau', i: 'fa-hand-holding-dollar' })}</div>
        <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(t.pph21), l: 'PPh 21 Pegawai', sub: t.tunj_pph ? 'Gross-up: ' + fmt.rp(t.tunj_pph) + ' ditanggung perusahaan' : 'Dipotong dari gaji (gross)', c: 'aqua', i: 'fa-receipt' })}</div></div>
      ${UI.callout('fa-calendar-check', `Status: ${stTeks || '—'} · Gaji & lembur ${BLN(d.periode)} dibayar paling lambat <b>${fmt.tgl(d.bayar_paling_lambat)}</b> (PKWT Pasal 5 ayat 2). Angka berstatus <b>Draft</b> masih mengikuti perubahan kehadiran; setelah <b>Diajukan</b> angka & rincian harian dibekukan.`, 'biru')}
      ${UI.panel({ t: 'Rekap gaji & lembur — ' + BLN(d.periode), i: 'fa-money-check-dollar', p0: true, body: '<div data-t></div>',
        foot: '<span>Klik nama untuk melihat rincian (slip). Centang beberapa pegawai untuk memproses sebagian; tanpa centang, aksi berlaku untuk semua yang statusnya sesuai.</span>' })}`;
    if (!d.rows.length) { $('[data-t]', tb).innerHTML = UI.callout('fa-circle-info', 'Belum ada pegawai PKWT aktif pada periode ini. Tambahkan di tab <b>Pegawai</b>.', 'oranye'); return; }
    const boleh = (r) => !ro && can.role(...r);
    const tools = [
      boleh(['ADMIN_KEU', 'SUPER_ADMIN']) ? '<button class="btn btn-sm btn-biru" data-aksi="ajukan"><i class="fa-solid fa-paper-plane"></i> Ajukan</button>' : '',
      boleh(['PIMPINAN', 'SUPER_ADMIN']) ? '<button class="btn btn-sm btn-hijau" data-aksi="setujui"><i class="fa-solid fa-check"></i> Setujui</button>' : '',
      boleh(['PIMPINAN', 'SUPER_ADMIN', 'ADMIN_KEU']) ? '<button class="btn btn-sm btn-garis" data-aksi="kembalikan"><i class="fa-solid fa-rotate-left"></i> Kembalikan ke Draft</button>' : '',
      boleh(['ADMIN_KEU', 'SUPER_ADMIN']) ? '<button class="btn btn-sm btn-hijau" data-aksi="bayar"><i class="fa-solid fa-money-bill"></i> Tandai dibayar</button>' : '',
      boleh(['SUPER_ADMIN']) ? '<button class="btn btn-sm btn-merah" data-aksi="buka"><i class="fa-solid fa-lock-open"></i> Buka</button>' : '',
      '<button class="btn btn-sm btn-garis" data-xls2><i class="fa-solid fa-file-excel"></i> Unduh Excel</button>'].join('');
    const T = UI.table($('[data-t]', tb), {
      key: 'id_pegawai', rows: d.rows, sel: !ro, size: 50, search: true, tools, sort: 'nama', dir: 1,
      cols: [{ k: 'nama', l: 'Pegawai', f: (v, r) => `<a href="#" data-rinci="${esc(r.id_pegawai)}"><b>${esc(v)}</b></a><div class="fs-11 muted">${esc(r.jabatan || '')} · ${esc(r.metode_pph || '')}</div>` },
        { k: 'hadir', l: 'Shift', t: 'n' }, { k: 'jam_lembur_hk', l: 'Lembur HK (jam)', t: 'number', f: (v) => jam(v) }, { k: 'jam_lembur_libur', l: 'Lembur libur (jam)', t: 'number', f: (v) => jam(v) },
        { k: 'upah_tetap', l: 'Upah tetap', t: 'rp' }, { k: 'upah_lembur', l: 'Upah lembur', t: 'rp' }, { k: 'thr', l: 'THR + lain', t: 'rp', f: (v, r) => fmt.rp((Number(r.thr) || 0) + (Number(r.tunj_lain) || 0)) },
        { k: 'pph21', l: 'PPh 21', t: 'rp' }, { k: 'diterima', l: 'Diterima', t: 'rp', f: (v) => '<b>' + fmt.rp(v) + '</b>' }, { k: 'biaya_perusahaan', l: 'Biaya perusahaan', t: 'rp' },
        { k: 'peringatan', l: 'Catatan', t: 'n', f: (v) => (Number(v) ? `<span class="badge-s s-oranye">${v} peringatan</span>` : '<span class="muted">—</span>') },
        { k: 'status', l: 'Status', t: 'badge', f: (v, r) => UI.badge(v) + (r.alasan && v === 'Draft' ? `<div class="fs-11 text-merah" title="${esc(r.alasan)}">dikembalikan</div>` : '') }],
      actions: (r) => UI.btnAct('rinci', '', 'abu', 'fa-eye', 'Rincian') + UI.btnAct('hadir', '', 'biru', 'fa-calendar-days', 'Kehadiran') + (r.status === 'Draft' && !ro ? UI.btnAct('ubah', '', 'oranye', 'fa-pen', 'THR, tunjangan & potongan lain') : ''),
      onAct: (a, r) => { if (a === 'rinci') slip(r.id_pegawai, d.periode); if (a === 'hadir') Router.go('lembur', { tab: 'hadir', peg: r.id_pegawai }); if (a === 'ubah') ubahManual(r, d.periode); }
    });
    const muat = () => { SP.Cache.drop('gaji.'); tabRekap(tb, {}, ctx); };
    tb.onclick = async (e) => {
      const ri = e.target.closest('[data-rinci]'); if (ri) { e.preventDefault(); slip(ri.dataset.rinci, d.periode); return; }
      if (e.target.closest('[data-xls2]')) { await UI.run(e.target.closest('[data-xls2]'), () => excelRekap(d.periode)); return; }
      const b = e.target.closest('[data-aksi]'); if (!b) return;
      const aksi = b.dataset.aksi, DARI = { ajukan: ['Draft'], setujui: ['Diajukan'], kembalikan: ['Diajukan'], bayar: ['Disetujui'], buka: ['Disetujui', 'Dibayar'] }[aksi];
      const NAMA = { ajukan: 'Ajukan', setujui: 'Setujui', kembalikan: 'Kembalikan ke Draft', bayar: 'Tandai dibayar', buka: 'Buka kembali' }[aksi];
      const pilih = T.selected().length ? T.selected() : d.rows;
      const ok = pilih.filter((r) => DARI.indexOf(r.status) > -1);
      if (!ok.length) { UI.toast('Tidak ada pegawai berstatus ' + DARI.join('/') + (T.selected().length ? ' di pilihan Anda' : ''), 'warn'); return; }
      const flag = ok.filter((r) => Number(r.peringatan)).length;
      let msg = `${NAMA} gaji <b>${ok.length}</b> pegawai (${esc(ok.map((r) => r.nama).join(', '))}) periode ${BLN(d.periode)}?`;
      if (aksi === 'ajukan') msg += `<div class="mt-2 fs-13">Angka & rincian harian dibekukan saat diajukan. Kehadiran tidak dapat diubah sampai dikembalikan ke Draft.</div>` + (flag ? `<div class="mt-2 text-oranye fs-13"><i class="fa-solid fa-triangle-exclamation"></i> ${flag} pegawai masih memiliki peringatan. Periksa rinciannya lebih dulu.</div>` : '');
      if (aksi === 'bayar') msg += `<div class="mt-3"><label class="form-label">Tanggal bayar</label><input type="date" class="form-control" data-tgl value="${SP.today()}"></div>`;
      let tanggal = '';
      const c = await new Promise((res) => {
        const m = UI.modal({ title: NAMA, size: 'sm', static: true, body: msg + (aksi === 'kembalikan' || aksi === 'buka' ? '<div class="mt-3"><label class="form-label">Alasan <span class="req">*</span></label><textarea class="form-control" rows="3" data-al></textarea></div>' : ''),
          foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-hijau" data-ok>' + esc(NAMA) + '</button>', onClose: () => res(null) });
        m.$('[data-ok]').onclick = () => {
          const al = m.$('[data-al]'), tg = m.$('[data-tgl]');
          if (al && !al.value.trim()) { UI.toast('Alasan wajib diisi', 'warn'); return; }
          if (tg && !tg.value) { UI.toast('Tanggal bayar wajib diisi', 'warn'); return; }
          tanggal = tg ? tg.value : ''; const v = { alasan: al ? al.value.trim() : '' }; m.el.remove(); if (!$('.sp-modal')) document.body.style.overflow = ''; res(v);
        };
      });
      if (!c) return;
      const r = await UI.run(b, () => API.call('gaji.status', { periode: d.periode, aksi, ids: ok.map((x) => x.id_pegawai), alasan: c.alasan, tanggal }), (x) => NAMA + ': ' + x.berhasil.length + ' pegawai' + (x.dilewati.length ? ' · ' + x.dilewati.length + ' dilewati' : ''));
      if (r && r.dilewati.length) UI.toast(r.dilewati.join('; '), 'warn');
      muat();
    };
  }
  function ubahManual(r, periode) {
    const m = UI.modal({ title: 'THR, tunjangan & potongan lain — ' + esc(r.nama), static: true,
      body: `<div class="row g-2"><div class="col-md-4"><label class="form-label">THR dibayar bulan ini</label><input class="form-control money" inputmode="numeric" data-k="thr" value="${fmt.n(r.thr || 0)}"></div>
        <div class="col-md-4"><label class="form-label">Tunjangan tidak tetap lain</label><input class="form-control money" inputmode="numeric" data-k="tunj_lain" value="${fmt.n(r.tunj_lain || 0)}"></div>
        <div class="col-md-4"><label class="form-label">Potongan lain</label><input class="form-control money" inputmode="numeric" data-k="potongan_lain" value="${fmt.n(r.potongan_lain || 0)}"></div>
        <div class="col-12"><label class="form-label">Catatan</label><input class="form-control" data-k="catatan" maxlength="300" value="${esc(r.catatan || '')}"></div></div>
        <div class="form-text mt-2">THR & tunjangan lain menambah penghasilan bruto PPh 21. Potongan lain (mis. kasbon) dikurangkan setelah pajak dan tidak mengurangi bruto.</div>`,
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-biru" data-s><i class="fa-solid fa-floppy-disk"></i> Simpan</button>' });
    UI.bindForm(m.el);
    m.$('[data-s]').onclick = async (e) => {
      const v = (k) => m.$(`[data-k="${k}"]`).value;
      await UI.run(e.currentTarget, () => API.call('gaji.ubah', { periode, id_pegawai: r.id_pegawai, thr: UI.parseRp(v('thr')), tunj_lain: UI.parseRp(v('tunj_lain')), potongan_lain: UI.parseRp(v('potongan_lain')), catatan: v('catatan') }), 'Tersimpan');
      m.close(); SP.Cache.drop('gaji.'); SP.App.render();
    };
  }

  // =====================================================================
  //  RINCIAN / SLIP
  // =====================================================================
  async function slip(idPeg, periode) {
    const m = UI.modal({ title: 'Rincian gaji & lembur', size: 'xl', body: UI.skBox(1) });
    let d; try { d = await API.get('gaji.kehadiran', { periode, id_pegawai: idPeg }, { force: true }); } catch (e) { m.$('.md-b').innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); return; }
    m.$('.md-b').innerHTML = slipHtml(d) + `<h6 class="mt-3">Rincian per hari</h6>` + tabelHarian(d, true) + mingguHtml(d);
    m.$('.md-f').innerHTML = `<button class="btn btn-abu" data-x>Tutup</button>${can.int() ? '<button class="btn btn-garis" data-kh><i class="fa-solid fa-calendar-days"></i> Buka kehadiran</button>' : ''}<button class="btn btn-biru" data-pdf><i class="fa-solid fa-file-pdf"></i> Unduh slip (PDF)</button>`;
    const kh = m.$('[data-kh]'); if (kh) kh.onclick = () => { m.close(); Router.go('lembur', { tab: 'hadir', peg: idPeg }); };
    m.$('[data-pdf]').onclick = (e) => UI.run(e.currentTarget, () => slipPdf(d));
  }
  function slipHtml(d, cetak) {
    const b = d.bulan, peg = d.pegawai, a = d.aturan || {};
    const baris = (l, v, cls, sub) => `<tr class="${cls || ''}"><td>${l}${sub ? `<div class="fs-11 muted">${sub}</div>` : ''}</td><td class="r">${v}</td></tr>`;
    const neg = (v) => (Number(v) ? '−' + fmt.rp(v) : fmt.rp(0));
    const prorata = b.hari_aktif < b.hari_bulan ? `${fmt.rp(b.upah_bulan)} × ${b.hari_aktif}/${b.hari_bulan} hari (mulai/selesai PKWT di tengah bulan)` : `gaji pokok + tunjangan tetap ${fmt.rp(b.upah_bulan)}`;
    const pph = b.rinci_pph;
    const dasarPph = pph ? `Setahun: bruto ${fmt.rp(pph.bruto)} − biaya jabatan ${fmt.rp(pph.biaya_jabatan)} − iuran JHT/JP ${fmt.rp(pph.iuran)} = neto ${fmt.rp(pph.neto)}; PTKP ${esc(b.ptkp)} ${fmt.rp(pph.ptkp)}; PKP ${fmt.rp(pph.pkp)}; PPh setahun ${fmt.rp(pph.pph_setahun)} − sudah dipotong ${fmt.rp(pph.sudah_dipotong)}` : esc(b.dasar_pph || '');
    const status = d.status === 'Draft' ? UI.badge('Draft') + ' <span class="fs-12 muted">perhitungan sementara — mengikuti perubahan kehadiran</span>' : UI.badge(d.status) + (b.diajukan_oleh ? ` <span class="fs-12 muted">diajukan ${esc(b.diajukan_oleh)}${b.disetujui_oleh ? ' · disetujui ' + esc(b.disetujui_oleh) : ''}${b.tgl_bayar ? ' · dibayar ' + fmt.tgl(b.tgl_bayar) : ''}</span>` : '');
    return `${cetak ? '' : catatanBeku(d)}<div class="d-flex flex-wrap justify-content-between gap-2 mb-2"><div><div class="fw-700 fs-16">${esc(b.nama || peg.nama)}</div><div class="fs-13 muted">${esc(b.jabatan || peg.jabatan || '')}${peg.lokasi_tugas ? ' · ' + esc(namaLokasi(peg.lokasi_tugas)) : ''} · PPh 21 ${esc(b.metode_pph || '')} · PTKP ${esc(b.ptkp || '')}</div></div><div class="text-end"><div class="fw-600">${BLN(d.periode)}</div><div>${status}</div></div></div>
      <div class="row g-3"><div class="col-lg-6"><table class="slip-t w-100"><tbody>
        <tr><td colspan="2" class="fw-600 text-hijau">Penghasilan</td></tr>
        ${baris('Upah tetap', fmt.rp(b.upah_tetap), '', prorata)}
        ${b.potongan_alpa ? baris('Potongan tidak hadir tanpa alasan sah (' + b.alpa + ' hari)', neg(b.potongan_alpa), '', `${b.alpa} × ${fmt.rp(b.upah_bulan)} ÷ ${a.pembagi_harian || 21}`) : ''}
        ${flatB(b, a, d.status)
    ? baris('Upah lembur <span class="fs-11 muted">(Opsi 2 — flat)</span>', fmt.rp(b.upah_lembur), '', `${jamT(b.jam_lembur_hk)} jam hari kerja + ${jamT(b.jam_lembur_libur)} jam hari istirahat/libur → ${jamT(b.pengali_lembur)} jam dibayar × tarif ${fmt.rp(Math.round(b.upah_sejam))}/jam (${esc(b.tarif_lembur || (a.flat_dasar === 'tetap' ? 'gaji + tunjangan' : 'gaji pokok') + ' ÷ ' + (a.flat_hari || 25) + ' hari ÷ ' + (a.flat_jam || 8) + ' jam')}), tanpa pengali`)
      + (b.upah_lembur_pp35 !== undefined && b.upah_lembur_pp35 !== '' ? baris('<span class="fs-12 muted">Pembanding: lembur menurut PP 35/2021 (Opsi 1)</span>', '<span class="fs-12 muted">' + fmt.rp(b.upah_lembur_pp35) + '</span>', 'sub', 'hanya terlihat oleh Admin Keuangan & Pimpinan') : '')
    : baris('Upah lembur <span class="fs-11 muted">(Opsi 1 — PP 35/2021)</span>', fmt.rp(b.upah_lembur), '', `${jamT(b.jam_lembur_hk)} jam hari kerja + ${jamT(b.jam_lembur_libur)} jam hari istirahat/libur → total pengali ${jamT(b.pengali_lembur)} × upah sejam ${fmt.rp(Math.round(b.upah_sejam))} (${fmt.rp(b.upah_bulan)} ÷ ${a.pembagi || 173})`)}
        ${b.thr ? baris('THR', fmt.rp(b.thr)) : ''}${b.tunj_lain ? baris('Tunjangan tidak tetap lain', fmt.rp(b.tunj_lain)) : ''}
        ${b.tunj_pph ? baris('Tunjangan PPh 21 (gross-up)', fmt.rp(b.tunj_pph), '', 'ditanggung perusahaan, besarnya = PPh 21 yang dipotong') : ''}
        <tr><td colspan="2" class="fw-600 text-merah pt-2">Potongan</td></tr>
        ${baris('Iuran JHT pekerja', neg(b.jht_k))}${baris('Iuran Jaminan Pensiun pekerja', neg(b.jp_k))}${baris('Iuran BPJS Kesehatan pekerja', neg(b.kes_k))}
        ${baris('PPh 21', Number(b.pph21) < 0 ? '+' + fmt.rp(-b.pph21) : neg(b.pph21), '', dasarPph + (Number(b.pph21) < 0 ? ' — lebih potong dikembalikan' : ''))}
        ${b.potongan_lain ? baris('Potongan lain', neg(b.potongan_lain), '', esc(b.catatan || '')) : ''}
        ${baris('Gaji diterima', fmt.rp(b.diterima), 'tot')}
      </tbody></table></div>
      <div class="col-lg-6"><table class="slip-t w-100"><tbody>
        <tr><td colspan="2" class="fw-600 text-biru">Ditanggung perusahaan (tidak dipotong dari gaji)</td></tr>
        ${baris('JKK', fmt.rp(b.jkk))}${baris('JKM', fmt.rp(b.jkm))}${baris('JHT perusahaan', fmt.rp(b.jht_p))}${baris('Jaminan Pensiun perusahaan', fmt.rp(b.jp_p))}${baris('BPJS Kesehatan perusahaan', fmt.rp(b.kes_p))}
        ${baris('Total biaya perusahaan', fmt.rp(b.biaya_perusahaan), 'tot', 'upah + lembur + THR/tunjangan + BPJS perusahaan' + (b.tunj_pph ? ' + tunjangan PPh' : ''))}
        <tr><td colspan="2" class="fw-600 pt-2">Kehadiran</td></tr>
        ${baris('Shift dikerjakan', fmt.n(b.hadir))}${baris('Total jam kerja', jamT(b.jam_kerja) + ' jam')}${baris('Jatah makan & minum lembur ≥ 4 jam', fmt.n(b.jatah_makan) + ' kali', 'sub', 'diberikan dalam bentuk makanan & minuman ≥ 1.400 kkal, tidak diganti uang')}
      </tbody></table>
      ${(b.daftar_peringatan || []).length ? UI.callout('fa-triangle-exclamation', '<b>Peringatan</b><ul class="mb-0 ps-3 fs-13">' + b.daftar_peringatan.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>', 'oranye') : ''}</div></div>`;
  }
  function tabelHarian(d, rupiah) {
    const H = d.harian.filter((x) => x.tanggal >= d.periode + '-01' && x.status), fl = flatB(d.bulan, d.aturan, d.status);
    if (!H.length) return UI.empty('Belum ada catatan kehadiran pada periode ini');
    return `<div class="tbl-wrap"><table class="tbl tbl-hadir"><thead><tr><th>Tanggal</th><th>Status</th><th>Shift / jam</th><th>Jenis hari</th><th class="num">Jam kerja</th><th class="num">Normal</th><th class="num">Lembur</th><th class="num">Pengali</th>${rupiah && d.rupiah ? '<th class="num">Upah lembur</th>' : ''}<th>Catatan</th></tr></thead><tbody>
      ${H.map((x) => `<tr class="${x.libur_resmi ? 'r-libur' : x.jenis === 'Istirahat mingguan' ? 'r-ist' : ''} ${x.hari === 0 ? 'r-min' : ''} ${(x.flags || []).length ? 'r-flag' : ''} ${x.status === 'Hadir' && !x.dihitung ? 'r-luar' : ''}">
        <td>${tglHari(x.tanggal)}</td><td>${UI.badge(x.status, x.status === 'Hadir' ? 'hijau' : x.status === 'Alpa' ? 'merah' : 'abu')}</td>
        <td>${x.status === 'Hadir' ? esc(x.id_shift ? namaShift(x.id_shift) : 'Jam khusus') + ` <span class="muted fs-12">${esc(x.masuk || '')}–${esc(x.pulang || '')}</span>` : ''}</td>
        <td>${x.jenis ? UI.badge(x.jenis, WARNA_JENIS[x.jenis]) : ''}</td><td class="num">${jam(x.jam)}</td><td class="num">${jam(x.jam_normal)}</td><td class="num">${jam(x.jam_lembur)}</td><td class="num">${kaliH(x.pengali, fl)}</td>
        ${rupiah && d.rupiah ? `<td class="num">${x.upah_lembur ? fmt.rp(x.upah_lembur) : '<span class="muted">–</span>'}</td>` : ''}
        <td class="fl">${(x.flags || []).map(esc).join('<br>')}${x.catatan ? `<span class="muted">${(x.flags || []).length ? '<br>' : ''}${esc(x.catatan)}</span>` : ''}${x.makan ? `<span class="text-hijau">${(x.flags || []).length || x.catatan ? '<br>' : ''}<i class="fa-solid fa-utensils"></i> jatah makan</span>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function mingguHtml(d) {
    const M = (d.minggu || []).filter((m) => m.hadir);
    if (!M.length) return '';
    return `<h6 class="mt-3">Per minggu (Senin–Minggu)</h6><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Minggu mulai</th><th class="num">Hari kerja</th><th class="num">Hari istirahat dipakai</th><th class="num">Kerja di libur resmi</th><th class="num">Lembur hari kerja</th><th class="num">Lembur istirahat/libur</th><th>Catatan</th></tr></thead><tbody>
      ${M.map((m) => `<tr><td>${fmt.tgl(m.senin)}${m.senin < d.periode + '-01' ? ' <span class="fs-11 muted">(lanjutan bulan lalu)</span>' : ''}</td><td class="num">${m.hari_kerja}</td><td class="num">${m.hari_istirahat}</td><td class="num">${m.hari_libur}</td><td class="num ${m.lembur_hk > 18 ? 'text-merah fw-600' : ''}">${jamT(m.lembur_hk)} jam</td><td class="num">${jamT(m.lembur_libur)} jam</td><td class="fs-12">${(m.flags || []).map(esc).join('<br>')}</td></tr>`).join('')}</tbody></table></div>`;
  }
  async function slipPdf(d) {
    const b = d.bulan, h2p = await Lib.pdf();
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-10000px;top:0;z-index:-1';
    const set = S.boot.set || {};
    box.innerHTML = `<div class="doc" style="font-size:11px"><div class="kop"><div class="tx"><b>${esc(set.NAMA_PENGELOLA || 'Pengelola Parkir')}</b>Slip Gaji & Lembur — ${esc(BLN(d.periode))}</div></div>${slipHtml(d, true)}<h4 style="margin-top:10px">Rincian per hari</h4>${tabelHarian(d, true)}${mingguHtml(d)}
      <p style="margin-top:8px;color:#555">Lembur dihitung dengan ${flatB(b, d.aturan, d.status) ? 'metode flat kebijakan perusahaan (Opsi 2)' : 'ketentuan PP 35/2021 (Opsi 1)'} sesuai pengaturan aplikasi. Dicetak ${esc(fmt.tglw(SP.nowLocal()))} dari ${esc(set.NAMA_APLIKASI || 'SiParkir')}.</p></div>`;
    document.body.appendChild(box);
    try {
      const nama = 'Slip_' + String(b.nama || d.pegawai.nama).replace(/[^A-Za-z0-9]+/g, '_') + '_' + d.periode + '.pdf';
      const blob = await h2p().set({ margin: [8, 8, 10, 8], filename: nama, image: { type: 'jpeg', quality: 0.95 }, html2canvas: { scale: 2, backgroundColor: '#ffffff' }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'landscape' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['tr'] } }).from(box.firstChild).outputPdf('blob');
      Files.download(blob, nama, 'application/pdf');
    } finally { box.remove(); }
  }

  // =====================================================================
  //  KEHADIRAN & LEMBUR (input harian)
  // =====================================================================
  async function tabHadir(tb, p, ctx) {
    tb.innerHTML = UI.skBox(1);
    let d; try { d = await API.get('gaji.pegawai', { periode: S.periode }, { ttl: 15000 }); } catch (e) { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); return; }
    if (!ctx.live()) return;
    const list = d.pegawai.filter((x) => x.aktif_periode || x.id_pegawai === p.peg).sort((a, b) => String(a.nama).localeCompare(String(b.nama), 'id'));
    if (!list.length) { tb.innerHTML = UI.callout('fa-circle-info', 'Belum ada pegawai PKWT aktif pada ' + BLN(S.periode) + '.' + (can.int() ? ' Tambahkan di tab <b>Pegawai</b>.' : ' Hubungi Admin Keuangan.'), 'oranye'); return; }
    const simpan = LS.get('sp_lembur_peg', '');
    const id = list.some((x) => x.id_pegawai === p.peg) ? p.peg : list.some((x) => x.id_pegawai === simpan) ? simpan : list[0].id_pegawai;
    LS.set('sp_lembur_peg', id);
    tb.innerHTML = `<div class="d-flex flex-wrap gap-2 align-items-center mb-2"><label class="fw-600 fs-13" for="lb-peg">Pegawai</label>
      <select class="form-select form-select-sm" id="lb-peg" data-peg style="max-width:360px">${list.map((x) => `<option value="${esc(x.id_pegawai)}" ${x.id_pegawai === id ? 'selected' : ''}>${esc(x.nama)} — ${esc(x.jabatan || '')}${x.status_gaji !== 'Draft' ? ' · ' + x.status_gaji : ''}</option>`).join('')}</select>
      <span class="fs-12 muted">Periode ${BLN(S.periode)} (ganti di filter periode atas)</span></div><div data-grid></div>`;
    $('[data-peg]', tb).onchange = (e) => Router.go('lembur', { tab: 'hadir', peg: e.target.value });
    const box = $('[data-grid]', tb); box.innerHTML = UI.skBox(1);
    let k; try { k = await API.get('gaji.kehadiran', { periode: S.periode, id_pegawai: id }, { force: true }); } catch (e) { box.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); return; }
    if (!ctx.live()) return;
    grid(box, k, list.find((x) => x.id_pegawai === id), ctx);
  }

  function grid(box, d, peg, ctx) {
    const awal = d.periode + '-01', shifts = master('shift').filter((s) => s.aktif !== false);
    const tgl = []; { const [y, m] = d.periode.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(); for (let i = 1; i <= n; i++) tgl.push(d.periode + '-' + String(i).padStart(2, '0')); }
    const st = {}; // tanggal → isian
    const dariData = (x) => ({ status: x.status || '', id_shift: x.id_shift || '', jam_masuk: x.status === 'Hadir' ? (x.masuk || '') : '', jam_pulang: x.status === 'Hadir' ? (x.pulang || '') : '', lembur_diperintah: x.lembur_diperintah !== false, catatan: x.catatan || '', sumber: x.sumber || '' });
    const isiDari = (dd) => { tgl.forEach((t) => { const x = dd.harian.find((h) => h.tanggal === t) || {}; st[t] = dariData(x); }); };
    isiDari(d);
    let hasil = d, kotor = false, seq = 0;
    const ubah = d.bisa_ubah && !S.viewAs, rp = d.rupiah;
    const mulaiPkwt = String(d.pegawai.tgl_mulai || ''), akhirPkwt = String(d.pegawai.tgl_selesai || '');
    const payload = () => tgl.filter((t) => st[t].status).map((t) => Object.assign({ tanggal: t }, st[t]));

    box.innerHTML = `${!d.bisa_ubah ? UI.callout('fa-lock', d.status !== 'Draft' ? `Gaji ${BLN(d.periode)} berstatus <b>${esc(d.status)}</b> — kehadiran dikunci. ${can.int() ? 'Kembalikan ke Draft di tab Rekap Gaji untuk mengubah.' : ''}` : 'Anda hanya dapat melihat kehadiran pegawai ini.', 'biru') : ''}
      <div data-ring></div>${UI.panel({ t: 'Kehadiran harian — ' + esc(d.pegawai.nama), i: 'fa-calendar-days', p0: true,
        tools: (ubah ? `<button class="btn btn-sm btn-garis" data-pola><i class="fa-solid fa-repeat"></i> Isi dari pola rotasi</button>${d.pegawai.id_pengguna ? '<button class="btn btn-sm btn-garis" data-shift><i class="fa-solid fa-clock-rotate-left"></i> Isi dari data shift</button>' : ''}<button class="btn btn-sm btn-garis" data-kosong><i class="fa-solid fa-eraser"></i> Kosongkan</button>` : '') + '<button class="btn btn-sm btn-garis" data-xls><i class="fa-solid fa-file-excel"></i> Excel</button>',
        body: '<div data-tbl></div>', foot: `<span>Sistem ${esc(d.aturan.sistem)} hari kerja: ${d.aturan.jam_normal} jam normal/hari. Hari kerja ke-${d.aturan.batas_hari_kerja + 1} dst. dalam satu minggu (Senin–Minggu) = hari istirahat mingguan. Shift lintas tengah malam dicatat pada tanggal mulai shift.</span>${ubah ? `<span class="d-flex gap-2 align-items-center"><span data-kotor class="unsaved d-none"><i class="fa-solid fa-circle"></i> Belum disimpan</span><button class="btn btn-hijau" data-simpan><i class="fa-solid fa-floppy-disk"></i> Simpan kehadiran</button></span>` : ''}` })}
      <div data-minggu></div>`;
    const tblEl = $('[data-tbl]', box), ringEl = $('[data-ring]', box), mgEl = $('[data-minggu]', box);

    const opsShift = (v) => `<option value="">Jam khusus</option>${shifts.map((s) => `<option value="${esc(s.id_shift)}" ${s.id_shift === v ? 'selected' : ''}>${esc(s.nama)}</option>`).join('')}`;
    function baris(t) {
      const x = st[t], h = hasil.harian.find((y) => y.tanggal === t) || {}, hadir = x.status === 'Hadir', dis = ubah ? '' : 'disabled';
      const luar = (mulaiPkwt && t < mulaiPkwt) || (akhirPkwt && t > akhirPkwt);
      const cls = [h.libur_resmi ? 'r-libur' : h.jenis === 'Istirahat mingguan' ? 'r-ist' : '', new Date(t + 'T00:00:00Z').getUTCDay() === 0 ? 'r-min' : '', (h.flags || []).length ? 'r-flag' : '', luar ? 'r-luar' : ''].join(' ');
      return `<tr class="${cls}" data-t="${t}"><td>${tglHari(t)}${h.libur_resmi ? ' <i class="fa-solid fa-flag text-merah fs-11" title="Libur resmi"></i>' : ''}</td>
        <td><select class="form-select st" data-f="status" ${dis}><option value="">—</option>${STATUS.map((s) => `<option ${s === x.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
        <td>${hadir ? `<select class="form-select sh" data-f="id_shift" ${dis}>${opsShift(x.id_shift)}</select>` : ''}</td>
        <td>${hadir ? `<input type="time" class="form-control" data-f="jam_masuk" value="${esc(x.jam_masuk)}" ${dis}>` : ''}</td>
        <td>${hadir ? `<input type="time" class="form-control" data-f="jam_pulang" value="${esc(x.jam_pulang)}" ${dis}>` : ''}</td>
        <td class="text-center">${hadir ? `<input type="checkbox" class="form-check-input" data-f="lembur_diperintah" ${x.lembur_diperintah ? 'checked' : ''} ${dis} title="Lembur atas perintah tertulis / jadwal">` : ''}</td>
        <td>${h.jenis ? UI.badge(h.jenis, WARNA_JENIS[h.jenis]) : ''}</td><td class="num">${jam(h.jam)}</td><td class="num">${jam(h.jam_lembur)}</td><td class="num">${kaliH(h.pengali, flatB(hasil.bulan, hasil.aturan, hasil.status))}</td>
        ${rp ? `<td class="num">${h.upah_lembur ? fmt.rp(h.upah_lembur) : '<span class="muted">–</span>'}</td>` : ''}
        <td><input class="form-control ct" data-f="catatan" maxlength="200" value="${esc(x.catatan)}" placeholder="catatan" ${dis}>${(h.flags || []).length ? `<div class="fl">${h.flags.map(esc).join('<br>')}</div>` : ''}${luar && x.status ? '<div class="fl">Di luar masa PKWT</div>' : ''}</td></tr>`;
    }
    function gambarTabel() {
      tblEl.innerHTML = `<div class="tbl-wrap"><table class="tbl tbl-hadir"><thead><tr><th>Tanggal</th><th>Status</th><th>Shift</th><th>Masuk</th><th>Pulang</th><th title="Lembur atas perintah tertulis atau sesuai jadwal (PKWT Pasal 4 ayat 1)">Perintah lembur</th><th>Jenis hari</th><th class="num">Jam kerja</th><th class="num">Lembur</th><th class="num">Pengali</th>${rp ? '<th class="num">Upah lembur</th>' : ''}<th>Catatan</th></tr></thead><tbody>${tgl.map(baris).join('')}</tbody></table></div>`;
    }
    function gambarRingkas() {
      const b = hasil.bulan || {};
      const k = rp ? 'col-6 col-md-4 col-xl-2' : 'col-6 col-md-4 col-xl';
      ringEl.innerHTML = catatanBeku(hasil) + UI.panel({ t: 'Ringkasan ' + BLN(d.periode) + (hasil.pratinjau ? ' <span class="fs-11 unsaved">pratinjau — belum disimpan</span>' : ''), i: 'fa-chart-simple', body: `<div class="row g-2">
          <div class="${k}">${UI.mini('Shift dikerjakan', fmt.n(b.hadir), 'hijau', jamT(b.jam_kerja) + ' jam kerja')}</div>
          <div class="${k}">${UI.mini('Lembur hari kerja', jamT(b.jam_lembur_hk) + ' jam', 'oranye')}</div>
          <div class="${k}">${UI.mini('Lembur hari istirahat/libur', jamT(b.jam_lembur_libur) + ' jam', 'merah')}</div>
          <div class="${k}">${flatB(b, hasil.aturan, hasil.status) ? UI.mini('Jam lembur dibayar', jamT(b.pengali_lembur) + ' jam', 'biru', 'Opsi 2 flat · 1×' + (rp && b.upah_sejam ? ' · ' + fmt.rp(Math.round(b.upah_sejam)) + '/jam' : '')) : UI.mini('Total pengali', jamT(b.pengali_lembur) + '×', 'biru', 'PP 35/2021' + (rp && b.upah_sejam ? ' · upah sejam ' + fmt.rp(Math.round(b.upah_sejam)) : ''))}</div>
          ${rp ? `<div class="${k}">${UI.mini('Upah lembur', fmt.rp(b.upah_lembur), 'hijau', can.int() || d.pegawai.id_pengguna === S.user.id ? '<a href="#" data-slip>Lihat rincian gaji →</a>' : '')}</div>` : ''}
          <div class="${k}">${UI.mini('Jatah makan lembur ≥ 4 jam', fmt.n(b.jatah_makan) + ' kali', '')}</div></div>
          ${(b.daftar_peringatan || []).length ? '<div class="mt-2">' + UI.callout('fa-triangle-exclamation', '<ul class="mb-0 ps-3 fs-12">' + b.daftar_peringatan.slice(0, 12).map((x) => '<li>' + esc(x) + '</li>').join('') + (b.daftar_peringatan.length > 12 ? '<li>…</li>' : '') + '</ul>', 'oranye') + '</div>' : ''}` });
      mgEl.innerHTML = mingguHtml(hasil);
    }
    gambarTabel(); gambarRingkas();
    const tandai = (v) => { kotor = v; const k = $('[data-kotor]', box); if (k) k.classList.toggle('d-none', !v); };
    const pratinjau = SP.debounce(async () => {
      const my = ++seq;
      try {
        const r = await API.raw('gaji.kehadiran', { periode: d.periode, id_pegawai: d.pegawai.id_pegawai, rows: payload() });
        if (my !== seq || !ctx.live()) return;
        hasil = r; perbaruiHitung();
      } catch (e) { if (my === seq) UI.err(e); }
    }, 500);
    function perbaruiHitung() {
      // perbarui kolom hitungan tanpa menggambar ulang isian (fokus tidak hilang)
      tgl.forEach((t) => {
        const tr = tblEl.querySelector(`tr[data-t="${t}"]`); if (!tr) return;
        const tmp = document.createElement('tbody'); tmp.innerHTML = baris(t);
        const baru = tmp.firstElementChild; tr.className = baru.className;
        const tdL = tr.children, tdB = baru.children;
        for (let i = 6; i < tdL.length - 1; i++) tdL[i].innerHTML = tdB[i].innerHTML;
        const flB = Array.from(tdB[tdB.length - 1].querySelectorAll('.fl'));
        $$('.fl', tdL[tdL.length - 1]).forEach((x) => x.remove()); flB.forEach((x) => tdL[tdL.length - 1].appendChild(x));
        tdL[0].innerHTML = tdB[0].innerHTML;
      });
      gambarRingkas();
    }
    if (ubah) {
      tblEl.addEventListener('change', (e) => {
        const f = e.target.dataset.f; if (!f) return;
        const t = e.target.closest('tr').dataset.t, x = st[t];
        if (f === 'lembur_diperintah') x.lembur_diperintah = e.target.checked; else x[f] = e.target.value;
        if (f === 'status') {
          if (x.status === 'Hadir' && !x.id_shift && !x.jam_masuk) { const s0 = shifts[0]; if (s0) { x.id_shift = s0.id_shift; x.jam_masuk = s0.jam_mulai; x.jam_pulang = s0.jam_selesai; } }
          if (x.status !== 'Hadir') { x.id_shift = ''; x.jam_masuk = ''; x.jam_pulang = ''; }
          x.sumber = 'Manual';
          const tr = e.target.closest('tr'), tmp = document.createElement('tbody'); tmp.innerHTML = baris(t); tr.replaceWith(tmp.firstElementChild);
        }
        if (f === 'id_shift') { const s = shifts.find((z) => z.id_shift === x.id_shift); if (s) { x.jam_masuk = s.jam_mulai; x.jam_pulang = s.jam_selesai; const tr = e.target.closest('tr'); tr.querySelector('[data-f="jam_masuk"]').value = x.jam_masuk; tr.querySelector('[data-f="jam_pulang"]').value = x.jam_pulang; } }
        tandai(true); pratinjau();
      });
      tblEl.addEventListener('input', (e) => { if (e.target.dataset.f === 'catatan') { st[e.target.closest('tr').dataset.t].catatan = e.target.value; tandai(true); } });
    }
    box.onclick = async (e) => {
      if (e.target.closest('[data-slip]')) { e.preventDefault(); slip(d.pegawai.id_pegawai, d.periode); return; }
      if (e.target.closest('[data-xls]')) { await UI.run(e.target.closest('[data-xls]'), () => excelHadir(hasil)); return; }
      if (e.target.closest('[data-kosong]')) {
        if (!(await UI.confirm({ title: 'Kosongkan kehadiran', msg: `Hapus semua isian ${esc(d.pegawai.nama)} pada ${BLN(d.periode)} dari layar? Data tersimpan baru berubah setelah Anda menekan <b>Simpan kehadiran</b>.`, ok: 'Kosongkan', danger: true }))) return;
        tgl.forEach((t) => { st[t] = dariData({}); }); gambarTabel(); tandai(true); pratinjau(); return;
      }
      if (e.target.closest('[data-pola]')) { pola(d, peg, st, tgl, shifts, () => { gambarTabel(); tandai(true); pratinjau(); }); return; }
      const bs = e.target.closest('[data-shift]');
      if (bs) {
        const r = await UI.run(bs, () => API.call('gaji.dariShift', { periode: d.periode, id_pegawai: d.pegawai.id_pegawai }, { keepCache: true }));
        if (!r.jumlah) { UI.toast('Tidak ada setoran/rekap shift atas akun ini pada ' + BLN(d.periode), 'warn'); return; }
        r.rows.forEach((x) => { st[x.tanggal] = dariData({ status: 'Hadir', id_shift: x.id_shift, masuk: x.jam_masuk, pulang: x.jam_pulang, lembur_diperintah: true, catatan: x.catatan, sumber: x.sumber }); });
        gambarTabel(); tandai(true); pratinjau(); UI.toast(r.jumlah + ' shift diisi dari data shift — periksa lalu simpan'); return;
      }
      const sv = e.target.closest('[data-simpan]');
      if (sv) {
        const r = await UI.run(sv, () => API.call('gaji.simpanKehadiran', { periode: d.periode, id_pegawai: d.pegawai.id_pegawai, rows: payload() }),
          (x) => 'Kehadiran tersimpan' + (x.perubahan ? ` (${x.perubahan.tambah} baru, ${x.perubahan.ubah} diubah, ${x.perubahan.hapus} dihapus)` : ''));
        seq++; hasil = r; isiDari(r); gambarTabel(); gambarRingkas(); tandai(false); SP.Cache.drop('gaji.');
      }
    };
  }

  /** Isi kehadiran dari pola rotasi berulang (siklus) — hasil tampil dulu, baru tersimpan setelah "Simpan kehadiran" */
  function pola(d, peg, st, tgl, shifts, selesai) {
    const s1 = shifts[0] ? shifts[0].id_shift : 'SIANG', s2 = shifts[1] ? shifts[1].id_shift : s1;
    const PRESET = [
      [`${s1} ${s1} ${s2} ${s2} L L L`, '4 shift/minggu: 2 ' + namaShift(s1).toLowerCase() + ', 2 ' + namaShift(s2).toLowerCase() + ', 3 libur (siklus 7 hari)'],
      [`${s1} ${s1} ${s2} ${s2} L L L L`, '2 ' + namaShift(s1).toLowerCase() + ', 2 ' + namaShift(s2).toLowerCase() + ', 4 libur (siklus 8 hari)'],
      [`${s1} ${s1} ${s1} ${s1} ${s1} L L`, '5 hari ' + namaShift(s1).toLowerCase() + ', 2 libur (siklus 7 hari)'],
      ['', 'Pola sendiri…']];
    const mulai = [d.periode + '-01', String(d.pegawai.tgl_mulai || '')].sort().pop().slice(0, 10);
    const m = UI.modal({ title: 'Isi dari pola rotasi', size: 'lg', static: true,
      body: `<div class="row g-2"><div class="col-12"><label class="form-label">Pola</label><select class="form-select" data-pre>${PRESET.map((p, i) => `<option value="${i}">${esc(p[1])}</option>`).join('')}</select></div>
        <div class="col-12"><label class="form-label">Urutan pola (dipisah spasi)</label><input class="form-control font-monospace" data-isi value="${esc(PRESET[0][0])}">
          <div class="form-text">Kode shift: ${shifts.map((s) => `<code>${esc(s.id_shift)}</code> = ${esc(s.nama)} ${esc(s.jam_mulai)}–${esc(s.jam_selesai)}`).join(' · ')} · <code>L</code> = libur. Pola diulang terus sampai akhir bulan.</div></div>
        <div class="col-md-4"><label class="form-label">Mulai tanggal</label><input type="date" class="form-control" data-mulai value="${esc(mulai)}" min="${d.periode}-01" max="${tgl[tgl.length - 1]}"></div>
        <div class="col-md-4"><label class="form-label">Mulai dari urutan ke-</label><input type="number" min="1" class="form-control" data-off value="1"><div class="form-text">Geser urutan agar jadwal antarpegawai tidak bertabrakan</div></div>
        <div class="col-md-4 d-flex align-items-end"><label class="form-check"><input type="checkbox" class="form-check-input" data-timpa checked> <span class="form-check-label">Timpa tanggal yang sudah terisi</span></label></div>
        <div class="col-12" data-prev></div></div>`,
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-biru" data-ok><i class="fa-solid fa-check"></i> Terapkan ke tabel</button>' });
    const kode = () => m.$('[data-isi]').value.trim().split(/\s+/).filter(String).map((x) => x.toUpperCase());
    const rencana = () => {
      const K = kode(), mul = m.$('[data-mulai]').value, off = Math.max(1, Number(m.$('[data-off]').value) || 1) - 1, out = [];
      if (!K.length) return { err: 'Isi urutan pola' };
      const bad = K.filter((x) => x !== 'L' && !shifts.some((s) => s.id_shift === x)); if (bad.length) return { err: 'Kode tidak dikenal: ' + bad.join(', ') };
      tgl.filter((t) => t >= mul && (!d.pegawai.tgl_mulai || t >= d.pegawai.tgl_mulai) && (!d.pegawai.tgl_selesai || t <= d.pegawai.tgl_selesai)).forEach((t, i) => out.push([t, K[(i + off) % K.length]]));
      return { out };
    };
    const prev = () => { const r = rencana(); m.$('[data-prev]').innerHTML = r.err ? `<div class="text-merah fs-13">${esc(r.err)}</div>` : `<div class="fs-12 muted mb-1">Pratinjau (${r.out.filter((x) => x[1] !== 'L').length} shift):</div><div class="d-flex flex-wrap gap-1">${r.out.map((x) => `<span class="badge-s s-${x[1] === 'L' ? 'abu' : x[1] === s1 ? 'biru' : 'ungu'}" title="${x[0]}">${tglHari(x[0])}: ${x[1] === 'L' ? 'Libur' : esc(namaShift(x[1]))}</span>`).join('')}</div>`; };
    m.$('[data-pre]').onchange = (e) => { const p = PRESET[Number(e.target.value)]; if (p[0]) m.$('[data-isi]').value = p[0]; else m.$('[data-isi]').focus(); prev(); };
    ['[data-isi]', '[data-mulai]', '[data-off]'].forEach((s) => m.$(s).addEventListener('input', prev));
    prev();
    m.$('[data-ok]').onclick = () => {
      const r = rencana(); if (r.err) { UI.toast(r.err, 'warn'); return; }
      const timpa = m.$('[data-timpa]').checked;
      r.out.forEach(([t, k]) => {
        if (!timpa && st[t].status) return;
        const s = shifts.find((z) => z.id_shift === k);
        st[t] = k === 'L' ? { status: 'Libur', id_shift: '', jam_masuk: '', jam_pulang: '', lembur_diperintah: true, catatan: '', sumber: 'Pola' }
          : { status: 'Hadir', id_shift: k, jam_masuk: s.jam_mulai, jam_pulang: s.jam_selesai, lembur_diperintah: true, catatan: '', sumber: 'Pola' };
      });
      m.close(); selesai(); UI.toast('Pola diterapkan — periksa lalu tekan Simpan kehadiran');
    };
  }

  // =====================================================================
  //  PEGAWAI (master PKWT)
  // =====================================================================
  async function tabPegawai(tb, p, ctx) {
    tb.innerHTML = UI.skBox(1);
    let d; try { d = await API.get('gaji.pegawai', { periode: S.periode }, { ttl: 15000 }); } catch (e) { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); return; }
    if (!ctx.live()) return;
    const akun = d.pengguna || [];
    tb.innerHTML = UI.panel({ t: 'Pegawai PKWT', i: 'fa-id-card', p0: true, body: '<div data-t></div>',
      foot: '<span>Gaji pokok, tunjangan tetap, status PTKP & metode PPh 21 mengikuti PKWT masing-masing. Tautkan <b>Akun SiParkir</b> agar pegawai dapat melihat lembur sendiri dan kehadiran dapat diisi dari data shift. Perubahan gaji tidak mengubah periode yang sudah diajukan.</span>' });
    UI.entity($('[data-t]', tb), 'pegawai', { size: 20, defaults: { sistem_kerja: '5 hari', ptkp: 'TK/0', metode_pph: 'Gross-up', ikut_bpjs: true, status: 'Aktif', lokasi_tugas: (master('lokasi')[0] || {}).id_lokasi },
      formFields: (ff) => ff.map((f) => (f.n === 'id_pengguna' ? Object.assign({}, f, { t: 'select', opts: akun.map((a) => a.id) }) : f)),
      afterForm: (m) => { const s = m.el.querySelector('[name="id_pengguna"]'); if (!s) return; Array.from(s.options).forEach((o) => { const a = akun.find((x) => x.id === o.value); if (a) o.textContent = a.nama + ' — ' + a.email + ' (' + a.peran + ')'; else if (!o.value) o.textContent = '— tidak ditautkan —'; }); },
      extraActions: () => UI.btnAct('kh', '', 'biru', 'fa-calendar-days', 'Kehadiran'),
      onAct: (a, r) => { if (a === 'kh') Router.go('lembur', { tab: 'hadir', peg: r.id_pegawai }); },
      onSaved: () => SP.Cache.drop('gaji.') });
  }

  // =====================================================================
  //  LEMBUR SAYA (Operator / Supervisor / siapa pun yang ditautkan)
  // =====================================================================
  function tabSaya(tb, p, ctx) {
    tb.innerHTML = UI.skBox(2);
    API.swr('gaji.saya', { periode: S.periode }, (d) => {
      if (!ctx.live()) return;
      if (!d.ada) { tb.innerHTML = UI.callout('fa-circle-info', 'Akun Anda belum ditautkan ke data pegawai PKWT. Minta Admin Keuangan mengisi <b>Akun SiParkir</b> pada data pegawai Anda.', 'oranye'); return; }
      tb.innerHTML = (d.periode < String(d.pegawai.tgl_mulai || '').slice(0, 7) ? UI.callout('fa-circle-info', 'PKWT Anda mulai ' + fmt.tgl(d.pegawai.tgl_mulai) + '.', 'biru') : '') +
        UI.panel({ t: 'Gaji & lembur ' + BLN(d.periode), i: 'fa-receipt', body: slipHtml(d), tools: '<button class="btn btn-sm btn-biru" data-pdf><i class="fa-solid fa-file-pdf"></i> Unduh slip</button>' }) +
        UI.panel({ t: 'Rincian lembur per hari', i: 'fa-calendar-days', p0: true, body: tabelHarian(d, true) + '<div class="p-2">' + mingguHtml(d) + '</div>',
          foot: '<span>Jam ke-9 dst. pada hari kerja (sistem 5 hari) adalah lembur; kerja di hari istirahat mingguan atau libur resmi seluruhnya lembur dengan tarif hari libur. Ada yang tidak sesuai? Sampaikan ke Supervisor/Admin Keuangan sebelum gaji diajukan.</span>' });
      const b = $('[data-pdf]', tb); if (b) b.onclick = () => UI.run(b, () => slipPdf(d));
    }, { onError: (e) => { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
  }

  // =====================================================================
  //  CARA MENGHITUNG
  // =====================================================================
  function tabAturan(tb, ctx) {
    tb.innerHTML = UI.skBox(1);
    API.swr('gaji.aturan', { periode: S.periode }, (a) => {
      if (!ctx.live()) return;
      const B = a.bpjs, pc = (v) => String(v).replace('.', ',') + '%', fA = a.metode === 'flat';
      const dasarF = a.flat_dasar === 'tetap' ? 'gaji pokok + tunjangan tetap' : 'gaji pokok', tarifF = Math.round(3000000 / a.flat_hari / a.flat_jam);
      const contoh35 = Math.round(3000000 / a.pembagi), opsi = (aktif, judul, isi) => (!aktif && !can.int() ? '' : `<div class="${can.int() ? 'col-md-6' : 'col-12'}"><div class="border rounded-3 p-3 h-100 ${aktif ? 'border-success border-2' : 'opacity-75'}"><div class="d-flex justify-content-between gap-2 mb-1"><b>${judul}</b>${aktif ? UI.badge('Dipakai', 'hijau') : UI.badge('Tidak dipakai', 'abu')}</div><div class="fs-13">${isi}</div></div></div>`);
      tb.innerHTML = UI.panel({ t: 'Metode upah lembur', i: 'fa-sliders', body: `<div class="row g-2">
          ${opsi(!fA, 'Opsi 1 — sesuai PP 35/2021', `Upah sejam = (gaji pokok + tunjangan tetap) ÷ ${a.pembagi}. Jam lembur dikali pengali: hari kerja 1,5× lalu 2×; hari istirahat/libur 2×, 3×, 4×.<div class="muted mt-1">Contoh gaji Rp3.000.000, shift 12 jam di hari kerja (4 jam lembur): 7,5 × ${fmt.rp(contoh35)} = <b>${fmt.rp(Math.round(7.5 * 3000000 / a.pembagi))}</b>.</div>`)}
          ${opsi(fA, 'Opsi 2 — flat kebijakan perusahaan', `Tarif per jam = ${dasarF} ÷ ${a.flat_hari} hari ÷ ${a.flat_jam} jam. Setiap jam lembur (hari kerja, istirahat maupun libur) dibayar 1× tarif, tanpa pengali.<div class="muted mt-1">Contoh gaji Rp3.000.000: ${fmt.rp(3000000)} ÷ ${a.flat_hari} ÷ ${a.flat_jam} = ${fmt.rp(tarifF)}/jam; shift 12 jam di hari kerja (4 jam lembur) = <b>${fmt.rp(4 * tarifF)}</b>.</div>`)}</div>
        <p class="fs-12 muted mb-0 mt-2">Jam lembur, batas 4 jam/hari & 18 jam/minggu, perintah lembur dan jatah makan dihitung sama di kedua opsi. Gaji yang sudah diajukan tidak berubah bila opsi diganti; yang berubah hanya rekap berstatus Draft.</p>`,
        foot: can.role('SUPER_ADMIN', 'PIMPINAN') ? '<span>Opsi dipilih di <a href="#/pengaturan">Pengaturan → Parameter Bisnis → SDM & penggajian → LEMBUR_METODE</a>.</span>' : '' }) +
        UI.panel({ t: 'Cara aplikasi menghitung lembur & gaji', i: 'fa-scale-balanced', body: `<ol class="mb-0 lh-lg">
        ${fA ? `<li><b>Tarif lembur per jam (Opsi 2 — flat)</b> = ${dasarF} ÷ <b>${a.flat_hari}</b> hari ÷ <b>${a.flat_jam}</b> jam. Contoh: Rp3.000.000 ÷ ${a.flat_hari} ÷ ${a.flat_jam} = ${fmt.rp(tarifF)}. Upah lembur = jam lembur × tarif (1×). Butir 3–4 di bawah (pengali PP 35/2021) hanya dipakai sebagai pembanding.</li>`
    : `<li><b>Upah sejam (Opsi 1 — PP 35/2021)</b> = (gaji pokok + tunjangan tetap) ÷ <b>${a.pembagi}</b> (PP 35/2021 Pasal 32). Contoh: Rp3.300.000 ÷ ${a.pembagi} = ${fmt.rp(Math.round(3300000 / a.pembagi))}.</li>`}
        <li><b>Waktu kerja normal</b>: sistem 5 hari = 8 jam/hari, sistem 6 hari = 7 jam/hari, 40 jam/minggu. Pada shift 12 jam (sistem 5 hari): 8 jam pertama normal, jam ke-9 s.d. ke-12 lembur.</li>
        <li><b>Lembur di hari kerja</b>${fA ? ' (Opsi 1, pembanding)' : ''}: jam lembur pertama <b>1,5×</b> upah sejam, jam berikutnya <b>2×</b>. Shift 12 jam = 1,5 + 2 + 2 + 2 = <b>7,5×</b> upah sejam.</li>
        <li><b>Hari istirahat mingguan & hari libur resmi</b>: seluruh jam kerja dihitung lembur${fA ? ' (Opsi 2: setiap jam 1× tarif flat; pengali berikut berlaku untuk Opsi 1)' : ''}. Sistem 5 hari: jam 1–8 <b>2×</b>, jam ke-9 <b>3×</b>, jam 10–12 <b>4×</b> (12 jam = 31×). Sistem 6 hari: jam 1–7 2×, jam ke-8 3×, jam 9–11 4×.</li>
        <li><b>Hari istirahat mingguan</b> = hari kerja ke-6 dan seterusnya (sistem 5 hari) atau ke-7 (sistem 6 hari) dalam satu minggu Senin–Minggu. Hari libur resmi diambil dari menu Pengaturan → Hari Libur.</li>
        <li><b>Batas</b> (PP 35/2021 Pasal 26): lembur paling lama 4 jam/hari dan 18 jam/minggu di hari kerja. Pelanggaran tetap dibayar sesuai jam yang dikerjakan tetapi diberi peringatan.</li>
        <li><b>Perintah lembur</b>: lembur dibayar bila atas perintah tertulis atau sesuai jadwal (PKWT Pasal 4 ayat 1). Hilangkan centang "Perintah lembur" untuk jam lembur yang tidak diperintahkan.</li>
        <li><b>Makan & minum</b> paling sedikit 1.400 kkal untuk lembur ≥ 4 jam (Pasal 27) — dihitung sebagai jatah, diberikan dalam bentuk makanan, tidak diganti uang.</li>
        <li><b>Upah tetap</b> bulan pertama/terakhir PKWT dibayar sebanding hari kalender aktif. Hari <b>Alpa</b> (tidak hadir tanpa alasan sah) dipotong upah ÷ ${a.pembagi_harian} per hari (PKWT Pasal 5 ayat 4).</li>
        <li><b>BPJS</b> (dasar gaji pokok + tunjangan tetap): JKK ${pc(B.jkk)}, JKM ${pc(B.jkm)}, JHT ${pc(B.jht_p)} perusahaan + ${pc(B.jht_k)} pekerja, Jaminan Pensiun ${pc(B.jp_p)} + ${pc(B.jp_k)}${B.jp_maks ? ' (dasar maks. ' + fmt.rp(B.jp_maks) + ')' : ''}, Kesehatan ${pc(B.kes_p)} + ${pc(B.kes_k)} (dasar ${B.kes_min_umk ? 'minimal UMK ' + fmt.rp(a.umk) + ', ' : ''}maks. ${fmt.rp(B.kes_maks)}).</li>
        <li><b>PPh 21</b>: Januari–November tarif efektif (TER) PP 58/2023 atas bruto sebulan (gaji, lembur, THR, tunjangan, premi JKK/JKM/BPJS Kesehatan perusahaan). Bulan Desember atau bulan terakhir PKWT dihitung ulang dengan tarif Pasal 17 setahun dikurangi yang sudah dipotong. <b>Gross</b>: PPh dipotong dari gaji. <b>Gross-up</b>: perusahaan memberi tunjangan PPh sebesar PPh terutang sehingga gaji tidak berkurang.</li>
        <li><b>Pembayaran</b>: gaji & lembur bulan berjalan dibayar paling lambat tanggal 11 bulan berikutnya (PKWT Pasal 4–5). Alur: Admin Keuangan <i>ajukan</i> → Pimpinan <i>setujui</i> → Admin Keuangan <i>tandai dibayar</i>. Setelah diajukan, angka dan rincian harian dibekukan.</li></ol>`,
        foot: can.role('SUPER_ADMIN', 'PIMPINAN') ? '<span>Angka parameter (pembagi 173, UMK, tarif BPJS) diubah di <a href="#/pengaturan">Pengaturan → Parameter Bisnis → SDM & penggajian</a>.</span>' : '' });
    }, { onError: (e) => { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
  }

  // =====================================================================
  //  EXCEL
  // =====================================================================
  const kolomHarian = (rp) => [['Tanggal', (x) => x.tanggal], ['Hari', (x) => HARI[new Date(x.tanggal + 'T00:00:00Z').getUTCDay()]], ['Status', (x) => x.status], ['Shift', (x) => (x.status === 'Hadir' ? (x.id_shift ? namaShift(x.id_shift) : 'Jam khusus') : '')],
    ['Masuk', (x) => x.masuk || ''], ['Pulang', (x) => x.pulang || ''], ['Jenis hari', (x) => x.jenis || ''], ['Jam kerja', (x) => Number(x.jam) || 0], ['Jam normal', (x) => Number(x.jam_normal) || 0],
    ['Jam lembur', (x) => Number(x.jam_lembur) || 0], ['Pengali', (x) => Number(x.pengali) || 0]].concat(rp ? [['Upah lembur', (x) => Number(x.upah_lembur) || 0]] : [])
    .concat([['Perintah lembur', (x) => (x.status === 'Hadir' ? (x.lembur_diperintah === false ? 'Tidak' : 'Ya') : '')], ['Jatah makan', (x) => (x.makan ? 'Ya' : '')], ['Peringatan', (x) => (x.flags || []).join('; ')], ['Catatan', (x) => x.catatan || '']]);
  async function excelHadir(d) {
    const X = await Lib.xlsx(), wb = X.utils.book_new(), K = kolomHarian(d.rupiah);
    const H = d.harian.filter((x) => x.tanggal >= d.periode + '-01');
    const a = [['KEHADIRAN & LEMBUR — ' + d.pegawai.nama + ' — ' + BLN(d.periode)], [], K.map((k) => k[0])].concat(H.map((x) => K.map((k) => k[1](x))));
    const ws = X.utils.aoa_to_sheet(a); ws['!cols'] = K.map((k, i) => ({ wch: i === K.length - 2 ? 50 : 12 })); X.utils.book_append_sheet(wb, ws, 'Kehadiran');
    const b = d.bulan, r = [['RINGKASAN'], ['Shift dikerjakan', b.hadir], ['Jam kerja', b.jam_kerja], ['Lembur hari kerja (jam)', b.jam_lembur_hk], ['Lembur hari istirahat/libur (jam)', b.jam_lembur_libur], ['Total pengali', b.pengali_lembur], ['Jatah makan', b.jatah_makan], ['Metode upah lembur', namaMetode(flatB(b, d.aturan, d.status))]];
    if (d.rupiah) r.push([flatB(b, d.aturan, d.status) ? 'Tarif lembur per jam (flat)' : 'Upah sejam', b.upah_sejam], ['Upah lembur', b.upah_lembur], ['Upah tetap', b.upah_tetap], ['Gaji diterima', b.diterima]);
    r.push([], ['PER MINGGU', 'Hari kerja', 'Hari istirahat dipakai', 'Kerja di libur resmi', 'Lembur hari kerja', 'Lembur istirahat/libur', 'Catatan']);
    (d.minggu || []).forEach((m) => r.push([m.senin, m.hari_kerja, m.hari_istirahat, m.hari_libur, m.lembur_hk, m.lembur_libur, (m.flags || []).join('; ')]));
    (b.daftar_peringatan || []).forEach((x, i) => { if (!i) r.push([], ['PERINGATAN']); r.push(['', x]); });
    const w2 = X.utils.aoa_to_sheet(r); w2['!cols'] = [{ wch: 34 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 60 }]; X.utils.book_append_sheet(wb, w2, 'Ringkasan');
    X.writeFile(wb, 'Kehadiran_' + String(d.pegawai.nama).replace(/[^A-Za-z0-9]+/g, '_') + '_' + d.periode + '.xlsx');
  }
  async function excelRekap(periode) {
    const d = await API.raw('gaji.rekap', { periode, harian: true }), X = await Lib.xlsx(), wb = X.utils.book_new();
    const C = [['Nama', 'nama'], ['Jabatan', 'jabatan'], ['Status', 'status'], ['Metode PPh 21', 'metode_pph'], ['PTKP', 'ptkp'], ['Gaji pokok + tunj. tetap', 'upah_bulan'], ['Hari aktif', 'hari_aktif'], ['Upah tetap dibayar', 'upah_tetap'],
      ['Shift', 'hadir'], ['Alpa (hari)', 'alpa'], ['Potongan alpa', 'potongan_alpa'], ['Jam kerja', 'jam_kerja'], ['Lembur hari kerja (jam)', 'jam_lembur_hk'], ['Lembur istirahat/libur (jam)', 'jam_lembur_libur'], ['Total pengali', 'pengali_lembur'],
      ['Metode lembur', 'metode_lembur'], ['Upah sejam / tarif lembur', 'upah_sejam'], ['Upah lembur', 'upah_lembur'], ['Lembur menurut PP 35/2021 (pembanding)', 'upah_lembur_pp35'], ['THR', 'thr'], ['Tunjangan lain', 'tunj_lain'], ['Tunjangan PPh (gross-up)', 'tunj_pph'], ['Bruto PPh 21', 'bruto'], ['PPh 21', 'pph21'], ['Dasar PPh 21', 'dasar_pph'],
      ['JHT pekerja', 'jht_k'], ['JP pekerja', 'jp_k'], ['BPJS Kes pekerja', 'kes_k'], ['Potongan lain', 'potongan_lain'], ['GAJI DITERIMA', 'diterima'],
      ['JKK', 'jkk'], ['JKM', 'jkm'], ['JHT perusahaan', 'jht_p'], ['JP perusahaan', 'jp_p'], ['BPJS Kes perusahaan', 'kes_p'], ['BIAYA PERUSAHAAN', 'biaya_perusahaan'], ['Jatah makan', 'jatah_makan'], ['Peringatan', (r) => (r.daftar_peringatan || []).join('; ')], ['Catatan', 'catatan']];
    const v = (r, c) => (typeof c[1] === 'function' ? c[1](r) : r[c[1]] === undefined ? '' : r[c[1]]);
    const a = [['REKAP GAJI & LEMBUR — ' + BLN(periode)], ['Dibayar paling lambat ' + d.bayar_paling_lambat], [], C.map((c) => c[0])].concat(d.rows.map((r) => C.map((c) => v(r, c))));
    a.push(C.map((c, i) => (!i ? 'TOTAL' : typeof c[1] === 'string' && d.total[c[1]] !== undefined ? d.total[c[1]] : '')));
    const ws = X.utils.aoa_to_sheet(a); ws['!cols'] = C.map((c, i) => ({ wch: i < 2 ? 24 : c[0] === 'Peringatan' || c[0] === 'Dasar PPh 21' ? 50 : 14 })); X.utils.book_append_sheet(wb, ws, 'Rekap Gaji');
    const K = kolomHarian(true), h = [['Pegawai'].concat(K.map((k) => k[0]))];
    d.rows.forEach((r) => (r.harian || []).filter((x) => x.status && x.tanggal >= periode + '-01').forEach((x) => h.push([r.nama].concat(K.map((k) => k[1](Object.assign({ flags: [] }, x)))))));
    const w2 = X.utils.aoa_to_sheet(h); w2['!cols'] = [{ wch: 24 }].concat(K.map(() => ({ wch: 12 }))); X.utils.book_append_sheet(wb, w2, 'Rincian Harian');
    const A = d.aturan, B = A.bpjs, fA = A.metode === 'flat', t = [['CARA MENGHITUNG'], ['Metode upah lembur yang dipakai', namaMetode(fA)],
      ['Opsi 2 — flat', 'tarif per jam = ' + (A.flat_dasar === 'tetap' ? 'gaji pokok + tunjangan tetap' : 'gaji pokok') + ' ÷ ' + A.flat_hari + ' hari ÷ ' + A.flat_jam + ' jam; setiap jam lembur (hari kerja, istirahat & libur) dibayar 1× tarif' + (fA ? ' — DIPAKAI' : ' — tidak dipakai')],
      ['Opsi 1 — Upah sejam', '(gaji pokok + tunjangan tetap) ÷ ' + A.pembagi + (fA ? ' — tidak dipakai, hanya pembanding' : ' — DIPAKAI')], ['Lembur hari kerja (Opsi 1)', 'jam ke-1 1,5×; jam berikutnya 2× upah sejam'],
      ['Hari istirahat/libur 5 hari kerja (Opsi 1)', 'jam 1–8 2×; jam 9 3×; jam 10–12 4×'], ['Hari istirahat/libur 6 hari kerja (Opsi 1)', 'jam 1–7 2×; jam 8 3×; jam 9–11 4×'], ['Hari istirahat mingguan', 'hari kerja ke-6 dst. (5 hari) / ke-7 (6 hari) dalam minggu Senin–Minggu'],
      ['Batas lembur', '4 jam/hari & 18 jam/minggu di hari kerja'], ['UMK', A.umk], ['BPJS', `JKK ${B.jkk}%, JKM ${B.jkm}%, JHT ${B.jht_p}% + ${B.jht_k}%, JP ${B.jp_p}% + ${B.jp_k}%, Kesehatan ${B.kes_p}% + ${B.kes_k}%`],
      ['PPh 21', 'TER PP 58/2023 Jan–Nov; Pasal 17 setahun di Desember/bulan terakhir PKWT'], ['Potongan alpa', 'upah ÷ ' + A.pembagi_harian + ' per hari']];
    const w3 = X.utils.aoa_to_sheet(t); w3['!cols'] = [{ wch: 36 }, { wch: 90 }]; X.utils.book_append_sheet(wb, w3, 'Cara Menghitung');
    X.writeFile(wb, 'Rekap_Gaji_Lembur_' + periode + '.xlsx');
  }
})();
