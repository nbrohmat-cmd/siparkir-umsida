/* Bagi Hasil & Rekonsiliasi — Tutup Buku (F-09): Cek Kesiapan → Hitung → Tinjau → Terbitkan → Konfirmasi BA → Setor */
(function () {
  'use strict';
  const { $, $$, esc, fmt, S, API, can, namaLokasi, Router, addMonth, periodeNow } = SP;
  const URUT = { '': 0, Draft: 2, Ditinjau: 3, Terbit: 4, 'BA Dikonfirmasi': 5, Lunas: 6 };
  /** yang ditransfer ke RS: periode 1.6+ sudah memperhitungkan PPN (ditagihkan ke RS) & PPh 23 (dipotong RS) */
  const wajibRS = (r) => r && r.pajak_jasa ? (r.transfer_rs || 0) : ((r && r.hak_rs_neto) || 0);

  SP.Pages.rekon = {
    title: 'Bagi Hasil & Rekonsiliasi', sub: 'Tutup buku bulanan, kalkulasi PNBH 75:25 & Berita Acara (Pasal 9–10 PKS)',
    prefetch() { API.prefetch('rekon.get', { periode: addMonth(periodeNow(), -1) }); },
    render(el, p, ctx) {
      const per = p.periode || (S.periode < periodeNow() ? S.periode : addMonth(periodeNow(), -1));
      const isRS = can.role('RS_UMSIDA'), ro = !!S.viewAs;
      el.innerHTML = `<div class="panel p-polos"><div class="panel-b d-flex gap-2 align-items-center flex-wrap"><span class="fw-600 fs-12 muted">PERIODE</span><input type="month" class="form-control form-control-sm" style="max-width:170px" value="${per}" max="${periodeNow()}" data-per><span data-st></span><div class="flex-fill"></div><div class="d-flex gap-2 flex-wrap" data-docs></div></div></div>
        <div data-main>${UI.skBox(3)}</div>
        ${UI.panel({ t: 'Riwayat Rekonsiliasi & Status Tutup Buku', i: 'fa-clock-rotate-left', p0: true, body: '<div data-hist></div>', foot: '<span><i class="fa-solid fa-lock"></i> Periode "BA Dikonfirmasi/Lunas" terkunci; perubahan hanya lewat Koreksi (Pasal 9 ayat 7)</span>' })}
        ${!isRS ? UI.panel({ t: 'Koreksi Periode Terkunci', i: 'fa-pen-to-square', c: 'oranye', p0: true, body: '<div data-kor></div>' }) : ''}`;
      $('[data-per]', el).onchange = (e) => e.target.value && Router.go('rekon', { periode: e.target.value });
      UI.bindForm(el);
      API.swr('rekon.daftar', {}, (rows) => {
        const h = $('[data-hist]', el); if (!h) return;
        UI.table(h, { key: 'periode', rows, size: 6, excel: 'Riwayat_Rekon', onClick: (r) => Router.go('rekon', { periode: r.periode }),
          cols: [{ k: 'periode', l: 'Periode', f: (v) => `<b>${fmt.per(v)}</b>` }, { k: 'ppk_total', l: 'Total PPK', t: 'rp' }, { k: 'pnbh', l: 'PNBH', t: 'rp' }, { k: 'hak_pengelola', l: 'Pengelola', t: 'rp' }, { k: 'hak_rs_neto', l: 'Ditransfer ke RS', f: (v, r) => fmt.rp(wajibRS(r)) + (r.pajak_jasa && wajibRS(r) !== v ? `<div class="fs-11 muted">hak neto ${fmt.rp(v)}</div>` : '') }, { k: 'tgl_laporan', l: 'Terbit', t: 'tgl' }, { k: 'tgl_setor', l: 'Setor', t: 'tgl' }, { k: 'status', l: 'Status', f: (v, r) => UI.badge(v) + (r.terkunci ? ' <i class="fa-solid fa-lock muted"></i>' : '') }] });
      });
      if (!isRS) { const k = $('[data-kor]', el); if (k) UI.entity(k, 'koreksi', { defaults: { periode_dibukukan: periodeNow() }, formNote: () => UI.callout('fa-circle-info', 'Koreksi atas periode terkunci dibukukan ke periode berjalan setelah disetujui Pimpinan (BR-21). Nilai negatif mengurangi.', 'biru'), canEdit: (r) => r.status !== 'Disetujui', canDel: (r) => r.status !== 'Disetujui' }); }
      load();
      function load(force) {
        if (force) { SP.Cache.drop('rekon.'); SP.Cache.drop('dash.'); }
        API.swr('rekon.get', { periode: per }, (d) => { if (ctx.live()) draw(d); }, { ttl: force ? 0 : 10000, onError: (e) => { $('[data-main]', el).innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
      }
      function draw(d) {
        const r = d.rekon, st = r ? r.status : '', h = r || d.berjalan, k = d.kesiapan;
        const main = $('[data-main]', el);
        $('[data-st]', el).innerHTML = r ? UI.badge(st) + (r.terkunci ? ' <span class="badge-s s-hitam"><i class="fa-solid fa-lock"></i> Terkunci</span>' : '') : '<span class="badge-s s-abu">Belum dihitung</span>';
        if (isRS && !r) { main.innerHTML = UI.callout('fa-hourglass-half', 'Laporan periode ' + fmt.per(per) + ' belum diterbitkan oleh Pengelola.' + (d.tenggat ? ' Tenggat laporan: ' + fmt.tgl(d.tenggat.laporan) + '.' : ''), 'biru'); $('[data-docs]', el).innerHTML = ''; return; }
        const terbit = ['Terbit', 'BA Dikonfirmasi', 'Lunas'].indexOf(st) > -1;
        $('[data-docs]', el).innerHTML = terbit ? `<button class="btn btn-sm btn-biru" data-doc="LB"><i class="fa-solid fa-file-pdf"></i> Laporan Bulanan</button><button class="btn btn-sm btn-biru" data-doc="BA"><i class="fa-solid fa-file-signature"></i> BA Rekonsiliasi</button><button class="btn btn-sm btn-biru" data-doc="DC"><i class="fa-solid fa-shield-halved"></i> Laporan Dana Cadangan</button><button class="btn btn-sm btn-hijau" data-alok><i class="fa-solid fa-sitemap"></i> Alokasi Dana</button>${r.pdf_ba_ttd ? `<button class="btn btn-sm btn-garis" data-view="${esc(r.pdf_ba_ttd)}"><i class="fa-solid fa-signature"></i> Scan BA bertanda tangan</button>` : ''}` : '';
        const cur = r ? URUT[st] : (k && k.siap ? 1 : 0);
        const steps = [{ nm: 'Cek kesiapan', ds: k ? (k.siap ? 'Lolos' : 'Belum lengkap') : '' }, { nm: 'Hitung PNBH', ds: r ? 'Formula BR-01..04' : '' }, { nm: 'Tinjau Pimpinan', ds: st === 'Ditinjau' ? 'Sedang berjalan' : '' },
          { nm: 'Terbitkan laporan & BA', ds: r && r.tgl_laporan ? fmt.tgl(r.tgl_laporan) : 'Tenggat ' + fmt.tgl(d.tenggat.laporan) }, { nm: 'Konfirmasi RS', ds: r && r.ba_dikonfirmasi_pada ? fmt.tgl(r.ba_dikonfirmasi_pada) : 'Maks ' + fmt.tgl(d.tenggat.ba) }, { nm: 'Penyetoran', ds: r && r.jatuh_tempo_setor ? 'Batas ' + fmt.tgl(r.jatuh_tempo_setor) : '' }];
        const ri = (r && r.rincian) || { per_lokasi: h.per_lokasi || [] };
        const baris = (lbl, ket, v, kls) => `<tr class="${kls || ''}"><td>${lbl}</td><td class="fs-12 muted">${ket}</td><td class="num">${v}</td></tr>`;
        main.innerHTML = `${UI.panel({ cls: 'mb-3', body: UI.stepper(steps, cur), collapse: false })}
          ${k && !isRS ? UI.panel({ t: 'Pemeriksaan Kesiapan Rekonsiliasi (Audit Gate)', i: 'fa-list-check', tools: `<span class="badge-s ${k.siap ? 's-hijau' : 's-merah'}">${k.cek.filter((c) => c.ok).length}/${k.cek.length} lolos</span>`,
            body: `<div class="row g-2">${k.cek.map((c) => `<div class="col-md-6 col-xl-4"><div class="cekbox ${c.ok ? 'ok' : c.bisaLewat ? 'warn' : 'no'}"><i class="fa-solid ${c.ok ? 'fa-circle-check' : c.bisaLewat ? 'fa-triangle-exclamation' : 'fa-circle-xmark'}"></i><div><div class="jd">${esc(c.judul)}</div><div class="dt">${esc(c.detail)}</div></div></div></div>`).join('')}</div>` }) : ''}
          <div class="row g-3"><div class="col-lg-7">${UI.panel({ t: 'Kalkulasi PNBH & Bagi Hasil ' + (S.boot.set.PERSEN_PENGELOLA || 75) + ':' + (S.boot.set.PERSEN_RS || 25), i: 'fa-calculator', tools: !r ? '<span class="badge-s s-aqua">Estimasi berjalan</span>' : '', p0: true,
            body: `<table class="tbl"><thead><tr><th>Komponen</th><th>Dasar / klausul</th><th class="num">Nilai (IDR)</th></tr></thead><tbody>
              ${baris('<b>Pendapatan Parkir Kotor (PPK)</b>', 'Tunai, QRIS, inap, denda tiket, tarif zonasi, iklan/sewa', '<b>' + fmt.rp(h.ppk_total) + '</b>')}
              ${baris('<span class="text-merah">− PBJT ' + (S.boot.set.PBJT_PERSEN || '') + '%</span>', 'Pajak daerah per komponen kena PBJT (BR-07)', '<span class="text-merah">' + fmt.rp(-h.pbjt) + '</span>')}
              ${baris('<span class="text-merah">− Kontribusi DC trx berbayar</span>', fmt.n(h.trx_berbayar) + ' trx × Rp' + (S.boot.set.DC_PER_TRX || 500), '<span class="text-merah">' + fmt.rp(-h.dc_berbayar) + '</span>')}
              ${baris('<span class="text-merah">− Refund sah</span>', 'Bukti + persetujuan Pimpinan (BR-09)', '<span class="text-merah">' + fmt.rp(-h.refund) + '</span>')}
              ${baris('<span class="text-merah">− MDR QRIS & biaya transaksi</span>', h.mdr_estimasi ? '<span class="text-oranye">Estimasi — impor mutasi bank</span>' : 'QRIS rekap − settlement bank (BR-08)', '<span class="text-merah">' + fmt.rp(-h.mdr) + '</span>')}
              ${h.koreksi ? baris('Koreksi dibukukan', 'Koreksi periode terkunci (BR-21)', fmt.rp(h.koreksi)) : ''}
              <tr style="background:#e3f4ea"><td><b class="text-hijau">(=) PNBH</b></td><td class="fs-12">Pendapatan Neto yang Dapat Dibagihasilkan</td><td class="num"><b class="text-hijau fs-5">${fmt.rp(h.pnbh)}</b></td></tr></tbody></table>
              <div class="p-2"><div class="d-flex justify-content-between fs-12 fw-700 mb-1"><span class="text-hijau">PORSI PENGELOLA ${S.boot.set.PERSEN_PENGELOLA || 75}% (${fmt.rp(h.hak_pengelola)})</span><span class="text-biru">PORSI RS BRUTO ${S.boot.set.PERSEN_RS || 25}% (${fmt.rp(h.hak_rs_bruto)})</span></div>
              <div class="bar-2"><div style="width:${S.boot.set.PERSEN_PENGELOLA || 75}%;background:var(--hijau)">${S.boot.set.PERSEN_PENGELOLA || 75}% PENGELOLA</div><div style="flex:1;background:var(--biru)">${S.boot.set.PERSEN_RS || 25}% RS</div></div></div>` })}</div>
          <div class="col-lg-5">${UI.panel({ t: 'Penyesuaian Hak Bersih RS (BR-04)', i: 'fa-hospital', c: 'biru',
            body: `<table class="tbl mb-2"><tbody><tr><td>Porsi RS bruto</td><td class="num">${fmt.rp(h.hak_rs_bruto)}</td></tr><tr class="row-merah"><td class="text-merah">(−) Kompensasi parkir gratis<div class="fs-11 muted">${fmt.n(h.trx_gratis)} trx × Rp${S.boot.set.DC_PER_TRX || 500} (Pasal 16 ay. 3)</div></td><td class="num text-merah">${fmt.rp(-h.dc_gratis)}</td></tr>
              <tr><td>Carry-over bulan lalu</td><td class="num">${fmt.rp(h.carry_masuk)}</td></tr>${h.carry_keluar ? `<tr class="row-oranye"><td>Carry-over ke bulan berikut</td><td class="num">${fmt.rp(h.carry_keluar)}</td></tr>` : ''}${h.tagihan_rs ? `<tr class="row-oranye"><td>Ditagihkan ke RS</td><td class="num">${fmt.rp(h.tagihan_rs)}</td></tr>` : ''}</tbody></table>
              ${h.pajak_jasa && (h.ppn_jasa || h.pph23_jasa) ? `<table class="tbl mb-2"><tbody><tr style="background:#eef6fb"><td><b>Hak RS neto (BA)</b></td><td class="num"><b>${fmt.rp(h.hak_rs_neto)}</b></td></tr>
                ${h.ppn_jasa ? `<tr class="row-merah"><td class="text-merah">(−) PPN atas jasa pengelolaan<div class="fs-11 muted">${h.tarif_ppn}% × DPP nilai lain ${fmt.rp(h.dpp_nl_jasa)} (bagian Pengelola ${fmt.rp(h.dpp_jasa)}) — ditagihkan ke RS lewat Faktur Pajak</div></td><td class="num text-merah">${fmt.rp(-h.ppn_jasa)}</td></tr>` : ''}
                ${h.pph23_jasa ? `<tr><td class="text-hijau">(+) PPh 23 dipotong RS<div class="fs-11 muted">${h.tarif_pph23}% × ${fmt.rp(h.dpp_jasa)} — disetor RS, bukti potong untuk Pengelola</div></td><td class="num text-hijau">${fmt.rp(h.pph23_jasa)}</td></tr>` : ''}
                ${h.tagihan_pajak_rs ? `<tr class="row-oranye"><td>RS kurang bayar PPN (ditagihkan)</td><td class="num">${fmt.rp(h.tagihan_pajak_rs)}</td></tr>` : ''}</tbody></table>` : ''}
              <div class="mini l-biru"><div class="lb">${h.pajak_jasa && (h.ppn_jasa || h.pph23_jasa) ? 'Ditransfer ke RS (setelah PPN & PPh 23)' : 'Kewajiban bersih setor ke RS (hak RS neto)'}</div><div class="vl text-biru" style="font-size:28px">${fmt.rp(wajibRS(h))}</div>${S.boot.set.REKENING_RS ? `<div class="fs-12 muted">Rekening: ${esc(S.boot.set.REKENING_RS)}</div>` : ''}
              ${r && r.tgl_setor ? `<div class="fs-12 text-hijau mt-1"><i class="fa-solid fa-circle-check"></i> Disetor ${fmt.rp(r.nominal_setor)} pada ${fmt.tgl(r.tgl_setor)}${r.denda_telat ? ' · denda telat ' + fmt.rp(r.denda_telat) : ''}</div>` : ''}</div>` })}
            ${UI.panel({ t: 'Linimasa Kepatuhan (Pasal 10 PKS)', i: 'fa-calendar-check', c: 'oranye', body: `<div class="tl">
              <div class="ev ${r && r.tgl_laporan ? '' : 'cur'}"><b>Penerbitan Laporan Bulanan</b> ${r && r.tgl_laporan ? UI.badge(r.tgl_laporan <= d.tenggat.laporan ? 'Tepat waktu' : 'Terlambat', r.tgl_laporan <= d.tenggat.laporan ? 'hijau' : 'merah') : ''}<div class="fs-12 muted">Tenggat ${fmt.tgl(d.tenggat.laporan)}${r && r.tgl_laporan ? ' · terbit ' + fmt.tgl(r.tgl_laporan) : ''}</div></div>
              <div class="ev ${r && r.ba_dikonfirmasi_pada ? '' : (st === 'Terbit' ? 'cur' : 'no')}"><b>Penandatanganan BA</b><div class="fs-12 muted">Tenggat ${fmt.tgl(r && r.tgl_ba ? r.tgl_ba : d.tenggat.ba)} (tgl ${S.boot.set.TGL_BA || 12} atau +4 HK)${r && r.ba_dikonfirmasi_oleh ? ' · dikonfirmasi ' + esc(r.ba_dikonfirmasi_oleh) : ''}</div></div>
              <div class="ev ${st === 'Lunas' ? '' : (st === 'BA Dikonfirmasi' ? 'cur' : 'no')}"><b>Penyetoran bagian RS</b><div class="fs-12 muted">${r && r.jatuh_tempo_setor ? 'Jatuh tempo ' + fmt.tgl(r.jatuh_tempo_setor) : 'Maks 8 Hari Kerja setelah BA'}</div></div></div>
              ${UI.callout('fa-triangle-exclamation', '<b>Denda keterlambatan (Pasal 10 ay. 5):</b> ' + (S.boot.set.DENDA_TELAT ? esc(S.boot.set.DENDA_TELAT) + '% per hari dari nilai tertunggak.' : 'menunggu kesepakatan Lampiran Komersial.'), 'merah')}` })}</div></div>
          ${UI.panel({ t: 'Rincian Kontribusi per Lokasi Parkir', i: 'fa-location-dot', p0: true, body: '<div data-lok></div>', foot: '<span>*Pendapatan lain & MDR tidak dialokasikan per lokasi</span>' })}
          ${aksiBar(r, k, st, d)}`;
        UI.table($('[data-lok]', main), { key: 'id_lokasi', rows: ri.per_lokasi || [], search: false, excel: 'Rincian_Lokasi_' + per,
          cols: [{ k: 'id_lokasi', l: 'Lokasi', f: (v) => `<b class="text-biru">${esc(namaLokasi(v))}</b>` }, { k: 'trx_berbayar', l: 'Trx bayar', t: 'n', sum: true }, { k: 'trx_gratis', l: 'Trx gratis', t: 'n', sum: true }, { k: 'ppk', l: 'PPK kotor', t: 'rp', sum: true }, { k: 'pbjt', l: 'PBJT', t: 'rp', sum: true }, { k: 'pnbh', l: 'PNBH', t: 'rp', sum: true }, { k: 'hak_pengelola', l: 'Pengelola', t: 'rp', sum: true }, { k: 'hak_rs', l: 'RS bruto', t: 'rp', sum: true }] });
        el._d = d;
      }
      function aksiBar(r, k, st, d) {
        if (ro) return '';
        const b = [];
        if (can.int() && (!r || st === 'Draft' || st === 'Ditinjau') && per < periodeNow()) b.push(`<div class="d-flex gap-2 align-items-center flex-wrap"><select class="form-select form-select-sm" style="max-width:240px" data-opsi><option value="CARRY">Hak RS negatif → carry-over</option><option value="TAGIH" ${r && r.opsi_negatif === 'TAGIH' ? 'selected' : ''}>Hak RS negatif → tagih RS</option></select>
          <input class="form-control form-control-sm money" style="max-width:170px" placeholder="MDR manual (opsional)" data-mdr><button class="btn btn-garis" data-hitung><i class="fa-solid fa-calculator"></i> ${r ? 'Hitung Ulang' : 'Hitung Tutup Buku'}</button></div>`);
        if (can.role('ADMIN_KEU', 'SUPER_ADMIN') && st === 'Draft') b.push('<button class="btn btn-oranye" data-tinjau><i class="fa-solid fa-paper-plane"></i> Ajukan Tinjauan Pimpinan</button>');
        if (can.role('PIMPINAN', 'SUPER_ADMIN') && (st === 'Draft' || st === 'Ditinjau')) b.push(`${r.mdr_estimasi ? '<label class="form-check"><input type="checkbox" class="form-check-input" data-mdrok> <span class="fs-12">Setujui MDR estimasi</span></label>' : ''}<button class="btn btn-hijau" data-terbit><i class="fa-solid fa-stamp"></i> Finalisasi & Terbitkan ke RS UMSIDA</button>`);
        if (can.role('RS_UMSIDA', 'SUPER_ADMIN') && st === 'Terbit') b.push('<button class="btn btn-hijau" data-konfirm><i class="fa-solid fa-file-signature"></i> Konfirmasi BA Rekonsiliasi</button>');
        if (can.role('ADMIN_KEU', 'SUPER_ADMIN') && (st === 'BA Dikonfirmasi')) b.push('<button class="btn btn-biru" data-setor><i class="fa-solid fa-money-bill-transfer"></i> Catat Setoran ke RS</button>');
        if (can.role('SUPER_ADMIN') && r && r.terkunci) b.push('<button class="btn btn-merah" data-buka><i class="fa-solid fa-lock-open"></i> Buka Kunci Periode</button>');
        if (!b.length) return '';
        return `<div class="panel p-polos"><div class="panel-b d-flex gap-3 align-items-center justify-content-between flex-wrap"><div class="d-flex gap-2 align-items-center"><i class="fa-solid fa-shield-halved text-oranye fa-lg"></i><div><b>Otorisasi tutup buku ${fmt.per(per)}</b><div class="fs-12 muted">Setiap langkah tercatat di Audit_Log</div></div></div><div class="d-flex gap-2 flex-wrap align-items-center">${b.join('')}</div></div></div>`;
      }
      el.addEventListener('click', async (e) => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.matches('[data-view]')) return UI.viewFile(t.dataset.view);
        if (t.matches('[data-alok]')) return Router.go('alokasi', { periode: per });
        if (t.matches('[data-hitung]')) {
          const mdr = $('[data-mdr]', el).value; const r = await UI.run(t, () => API.call('rekon.hitung', { periode: per, opsi_negatif: $('[data-opsi]', el).value, mdr_manual: mdr ? UI.parseRp(mdr) : undefined }), 'Perhitungan tersimpan (Draft)');
          load(true);
        }
        if (t.matches('[data-tinjau]')) { await UI.run(t, () => API.call('rekon.tinjau', { periode: per }), 'Diajukan ke Pimpinan'); load(true); }
        if (t.matches('[data-terbit]')) {
          const c = await UI.confirm({ title: 'Terbitkan laporan ' + fmt.per(per), msg: 'Laporan Bulanan, draf BA Rekonsiliasi & Laporan Dana Cadangan akan terbit dengan kode QR, kontribusi Dana Cadangan dibukukan, dan email dikirim ke pejabat penghubung RS.', ok: 'Terbitkan' });
          if (!c) return;
          const mok = $('[data-mdrok]', el);
          const res = await UI.run(t, () => API.call('rekon.terbitkan', { periode: per, setujui_mdr_estimasi: mok ? mok.checked : false }), 'Laporan terbit — kode QR dibuat');
          load(true);
          setTimeout(async () => { try { const d = await API.get('rekon.dokumen', { periode: per }, { force: true }); for (const j of ['LB', 'BA', 'DC']) await SP.Doc.pdf(j, d, { simpan: true, kode: d.dok[j].kode, nama: j + '_' + per + '.pdf' }); } catch (x) { UI.err(x); } }, 400);
        }
        if (t.matches('[data-doc]')) { const j = t.dataset.doc; await UI.run(t, async () => { const d = await API.get('rekon.dokumen', { periode: per }, { ttl: 60000 }); await SP.Doc.pdf(j, d, { simpan: can.int(), kode: d.dok[j].kode, nama: j + '_' + per + '.pdf' }); }); }
        if (t.matches('[data-konfirm]')) konfirmasiBA(per, () => load(true));
        if (t.matches('[data-setor]')) catatSetor(per, el._d.rekon, () => load(true));
        if (t.matches('[data-buka]')) {
          const c = await UI.confirm({ title: 'Buka kunci ' + fmt.per(per), msg: 'Periode akan kembali ke status Draft dan perlu diterbitkan & dikonfirmasi ulang. Pimpinan menerima notifikasi otomatis.', danger: true, ok: 'Buka kunci', input: { label: 'Alasan (wajib)', req: true } });
          if (c) { await UI.run(t, () => API.call('rekon.bukaKunci', { periode: per, alasan: c.nilai }), 'Periode dibuka kuncinya'); load(true); }
        }
      });
    }
  };
  function konfirmasiBA(per, done) {
    const m = UI.modal({ title: 'Konfirmasi BA Rekonsiliasi ' + fmt.per(per), static: true,
      body: `${UI.callout('fa-circle-info', 'Dengan mengonfirmasi, periode ini terkunci dan jatuh tempo setor bagian RS dihitung 8 Hari Kerja sejak hari ini. Unggah pindaian BA bertanda tangan basah bila sudah tersedia.', 'biru')}
        <label class="form-label">Catatan RS</label><textarea class="form-control" rows="2" data-cat></textarea>
        <label class="form-label mt-2">Pindaian BA bertanda tangan (PDF/JPG, opsional)</label><input type="file" class="form-control" accept="application/pdf,image/*" data-f>`,
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-hijau" data-ok><i class="fa-solid fa-check"></i> Konfirmasi BA</button>' });
    m.$('[data-ok]').onclick = async (e) => {
      const f = m.$('[data-f]').files[0]; let file = null;
      if (f) { const c = await SP.Files.compress(f, 1800, 0.85); file = { data: c.data, mime: c.mime }; }
      try { const r = await UI.run(e.currentTarget, () => API.call('rekon.konfirmasiBA', { periode: per, catatan: m.$('[data-cat]').value, file }), (x) => 'BA dikonfirmasi — jatuh tempo setor ' + fmt.tgl(x.jatuh_tempo_setor)); m.close(); done(); } catch (x) { }
    };
  }
  function catatSetor(per, r, done) {
    const sisa = Math.max(0, wajibRS(r) - (r.nominal_setor || 0));
    const f = [{ n: 'tgl_setor', l: 'Tanggal setor', t: 'date', req: true }, { n: 'nominal', l: 'Nominal disetor', t: 'money', req: true }, { n: 'bukti_setor', l: 'Bukti transfer', t: 'file' }];
    const m = UI.modal({ title: 'Catat setoran bagian RS — ' + fmt.per(per), body: `${UI.callout('fa-circle-info', `${r.pajak_jasa ? 'Ditransfer ke RS ' + fmt.rp(wajibRS(r)) + ' (hak RS neto ' + fmt.rp(r.hak_rs_neto) + ' − PPN ' + fmt.rp(r.ppn_jasa) + ' + PPh 23 ' + fmt.rp(r.pph23_jasa) + ')' : 'Hak RS neto ' + fmt.rp(r.hak_rs_neto)}, sudah disetor ${fmt.rp(r.nominal_setor || 0)}. Jumlah tidak disengketakan tetap dapat dicatat (Pasal 10 ay. 5).`, 'biru')}` + UI.form(f, { tgl_setor: SP.today(), nominal: sisa }, { cols: 1, fileKat: 'laporan' }), foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-biru" data-ok>Simpan</button>' });
    UI.bindForm(m.el);
    m.$('[data-ok]').onclick = async (e) => { const d = UI.readForm(m.el, f); if (!UI.validate(m.el, f, d)) return; d.periode = per; try { await UI.run(e.currentTarget, () => API.call('rekon.catatSetor', d), (x) => 'Tersimpan — status ' + x.status); m.close(); done(); } catch (x) { } };
  }
})();

/* Alokasi Dana — semua pendapatan masuk satu rekening penampungan, lalu dialokasikan per pasal PKS
   (PBJT Pasal 9 ay. 2–3, Dana Cadangan Pasal 16 ay. 2–3, bagian RS Pasal 9 ay. 5 & Pasal 10 ay. 4, bagian Pengelola Pasal 9 ay. 5–6) */
(function () {
  'use strict';
  const { $, esc, fmt, S, API, can, Router, addMonth, periodeNow } = SP;
  const WARNA = { PBJT: '#7b3fa0', DC_BAYAR: 'var(--oranye)', DC_GRATIS: '#d9a54a', HAK_RS: 'var(--biru)', HAK_PENGELOLA: 'var(--hijau)', TALANGAN: 'var(--merah)' };
  const IKON = { PBJT: 'fa-landmark', DC_BAYAR: 'fa-shield-halved', DC_GRATIS: 'fa-shield-heart', HAK_RS: 'fa-hospital', HAK_PENGELOLA: 'fa-briefcase', TALANGAN: 'fa-hand-holding-dollar' };
  const rekTeks = (x) => !x ? '<span class="text-merah">— belum diatur di Pengaturan → Rekening Bank</span>'
    : `<b>${esc(x.nama)}</b>${x.bank || x.no_rekening ? `<div class="fs-12 muted">${esc([x.bank, x.no_rekening].filter(Boolean).join(' · '))}${x.atas_nama ? ' a.n. ' + esc(x.atas_nama) : ''}</div>` : '<div class="fs-12 text-oranye">Nomor rekening belum diisi</div>'}`;

  SP.Pages.alokasi = {
    title: 'Alokasi Dana', sub: 'Satu rekening penampungan → alokasi otomatis per pasal PKS (PBJT, Dana Cadangan, bagian RS & Pengelola)',
    render(el, p, ctx) {
      const per = p.periode || (S.periode < periodeNow() ? S.periode : addMonth(periodeNow(), -1));
      const isRS = can.role('RS_UMSIDA'), bisa = can.role('ADMIN_KEU', 'SUPER_ADMIN') && !S.viewAs, bisaRek = can.role('PIMPINAN', 'SUPER_ADMIN') && !S.viewAs;
      if (!document.getElementById('css-alokasi')) document.head.insertAdjacentHTML('beforeend', `<style id="css-alokasi">.ico-bulat{display:inline-flex;width:30px;height:30px;border-radius:50%;align-items:center;justify-content:center;color:#fff;font-size:13px}
        .tbl-alok td{vertical-align:top}.tbl-alok .row-abu td{background:#f7f7f7;font-size:12px}.alur-pnp{display:flex;gap:14px;align-items:center;flex-wrap:wrap}.alur-pnp .sumber{display:flex;gap:10px;align-items:center;border:1px solid var(--garis);border-left:4px solid var(--aqua);border-radius:3px;padding:8px 12px;min-width:240px;background:#fff}.alur-pnp .sumber>i{font-size:22px;color:var(--aqua)}</style>`);
      el.innerHTML = `<div class="panel p-polos"><div class="panel-b d-flex gap-2 align-items-center flex-wrap"><span class="fw-600 fs-12 muted">PERIODE</span><input type="month" class="form-control form-control-sm" style="max-width:170px" value="${per}" max="${periodeNow()}" data-per><span data-st></span><div class="flex-fill"></div><div class="d-flex gap-2 flex-wrap" data-akt></div></div></div><div data-main>${UI.skBox(2)}</div>`;
      $('[data-per]', el).onchange = (e) => e.target.value && Router.go('alokasi', { periode: e.target.value });
      load();
      function load(force) {
        if (force) { SP.Cache.drop('alokasi.'); SP.Cache.drop('rekon.'); SP.Cache.drop('bank.'); SP.Cache.drop('dash.'); }
        API.swr('alokasi.get', { periode: per }, (d) => { if (ctx.live()) draw(d); }, { ttl: force ? 0 : 10000, onError: (e) => { $('[data-main]', el).innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
      }
      function draw(d) {
        el._d = d;
        const main = $('[data-main]', el), rk = d.rekon || {}, baris = d.baris || [], pv = d.pratinjau || [], ada = baris.length > 0;
        $('[data-st]', el).innerHTML = rk.status ? UI.badge(rk.status) + (ada ? ' ' + UI.badge(d.ringkas.sisa > 0 ? 'Alokasi berjalan' : 'Alokasi selesai', d.ringkas.sisa > 0 ? 'oranye' : 'hijau') : '') : '';
        if (isRS && !d.terbit) { main.innerHTML = UI.callout('fa-hourglass-half', esc(d.pesan || 'Laporan periode ini belum terbit.'), 'biru'); $('[data-akt]', el).innerHTML = ''; return; }
        const akt = [];
        if (bisa && d.terbit) akt.push(`<button class="btn btn-sm btn-hijau" data-buat><i class="fa-solid fa-wand-magic-sparkles"></i> ${ada ? 'Perbarui Alokasi' : 'Buat Alokasi'}</button>`);
        if (bisa && ada) akt.push('<button class="btn btn-sm btn-biru" data-cocok><i class="fa-solid fa-link"></i> Cocokkan Mutasi</button>');
        if (ada || pv.length) akt.push('<button class="btn btn-sm btn-garis" data-xls><i class="fa-solid fa-file-excel"></i> Unduh Excel</button>');
        akt.push(`<button class="btn btn-sm btn-garis" data-rekon><i class="fa-solid fa-right-left"></i> Tutup Buku ${esc(fmt.per(per))}</button>`);
        $('[data-akt]', el).innerHTML = akt.join('');
        const src = ada ? baris : pv, total = src.reduce((a, x) => a + (x.nominal || 0), 0);
        const peringatan = [];
        if (!d.mode_penampungan) peringatan.push(UI.callout('fa-building-columns', '<b>Rekening penampungan belum ada.</b> Tambahkan satu rekening berfungsi <b>Penampungan</b> agar semua setoran tunai, settlement QRIS & pendapatan lain masuk lewat satu pintu (Pasal 10 ayat 1). Sementara ini alokasi memakai rekening Operasional sebagai asal dana.', 'oranye', bisaRek ? '<button class="btn btn-sm btn-oranye" data-siap><i class="fa-solid fa-plus"></i> Siapkan rekening alokasi</button>' : ''));
        else if ((d.rekening.kurang || []).length) peringatan.push(UI.callout('fa-circle-info', 'Rekening tujuan belum lengkap: <b>' + d.rekening.kurang.map(esc).join(', ') + '</b>. Tambahkan di Pengaturan → Rekening Bank agar instruksi transfer lengkap.', 'biru', bisaRek ? '<button class="btn btn-sm btn-biru" data-siap><i class="fa-solid fa-plus"></i> Tambahkan otomatis</button>' : ''));
        if (!d.terbit) peringatan.push(UI.callout('fa-calculator', `<b>Pratinjau.</b> Angka di bawah dihitung dari data ${rk.status === 'Berjalan' ? 'berjalan' : 'tutup buku status ' + esc(rk.status)} dan bisa berubah. Alokasi resmi dibuat setelah Laporan Bulanan terbit.`, 'biru'));
        else if (!ada && bisa) peringatan.push(UI.callout('fa-wand-magic-sparkles', 'Laporan Bulanan sudah terbit. Klik <b>Buat Alokasi</b> untuk menyimpan instruksi transfer per pasal dari rekening penampungan.', 'hijau'));
        const rg = d.ringkas, pen = d.rekening.penampungan, pn = d.penampungan;
        const kpi = `<div class="row g-3 mb-1"><div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(total), l: 'Total Dialokasikan', sub: 'PPK − refund − MDR', c: 'biru', i: 'fa-sitemap' })}</div>
          <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(rg.ditransfer), l: 'Sudah Ditransfer', sub: ada ? rg.baris_ditransfer + ' dari ' + rg.baris + ' baris' : 'Belum ada baris tersimpan', c: 'hijau', i: 'fa-circle-check' })}</div>
          <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(ada ? rg.sisa : total), l: 'Belum Ditransfer', sub: rg.terlambat ? rg.terlambat + ' baris lewat tenggat' : 'Sesuai tenggat', c: rg.terlambat ? 'merah' : 'oranye', i: 'fa-hourglass-half' })}</div>
          <div class="col-md-6 col-xl-3">${UI.kpi({ v: pn && pn.saldo_terakhir !== null ? fmt.rp(pn.saldo_terakhir) : '—', l: 'Saldo Rekening Penampungan', sub: pn && pn.tgl_saldo ? 'Mutasi terakhir ' + fmt.tgl(pn.tgl_saldo) : (isRS ? 'Hanya untuk Pengelola' : 'Impor mutasi di Kas & Bank'), c: 'aqua', i: 'fa-building-columns' })}</div></div>`;
        const bar = total > 0 ? `<div class="bar-2 my-2" style="height:22px">${src.filter((x) => x.nominal > 0).map((x) => `<div title="${esc(x.nama)}: ${fmt.rp(x.nominal)}" style="width:${Math.max(3, x.nominal * 100 / total)}%;background:${WARNA[x.komponen] || 'var(--muted)'}">${x.nominal * 100 / total >= 9 ? Math.round(x.nominal * 100 / total) + '%' : ''}</div>`).join('')}</div>
          <div class="d-flex gap-3 flex-wrap fs-12">${src.filter((x) => x.nominal > 0).map((x) => `<span><i class="fa-solid fa-square" style="color:${WARNA[x.komponen]}"></i> ${esc(x.nama)}</span>`).join('')}</div>` : '';
        const baris2 = src.map((x, i) => {
          const st = ada ? x.status : 'Pratinjau';
          const aksi = !ada || !bisa ? '' : st === 'Ditransfer'
            ? (x.komponen !== 'HAK_RS' ? `<button class="btn btn-xs btn-garis" data-batal="${esc(x.id)}" title="Batalkan tanda transfer"><i class="fa-solid fa-rotate-left"></i></button>` : '')
            : `<button class="btn btn-xs btn-biru" data-tf="${esc(x.id)}"><i class="fa-solid fa-money-bill-transfer"></i> Catat Transfer</button>`;
          return `<tr class="${x.terlambat ? 'row-merah' : ''}"><td class="text-center"><span class="ico-bulat" style="background:${WARNA[x.komponen]}"><i class="fa-solid ${IKON[x.komponen] || 'fa-arrow-right'}"></i></span></td>
            <td><b>${esc(x.nama)}</b><div class="fs-12 text-biru">${esc(x.pasal)}</div><div class="fs-11 muted">${esc(x.uraian)}</div>${x.catatan ? `<div class="fs-11 text-oranye"><i class="fa-solid fa-circle-exclamation"></i> ${esc(x.catatan)}</div>` : ''}</td>
            <td>${x.dari && x.dari.id !== (pen && pen.id) ? '<div class="fs-11 text-merah">dari ' + esc(x.dari.nama) + '</div>' : ''}${rekTeks(x.ke)}</td>
            <td>${x.tenggat ? fmt.tgl(x.tenggat) + (x.terlambat ? '<div class="fs-11 text-merah fw-600">Lewat tenggat</div>' : '') : '<span class="muted">—</span>'}</td>
            <td class="num"><b>${fmt.rp(x.nominal)}</b></td>
            <td>${UI.badge(st, st === 'Ditransfer' ? 'hijau' : st === 'Rencana' ? 'oranye' : 'aqua')}${x.tgl_transfer ? `<div class="fs-11 muted">${fmt.tgl(x.tgl_transfer)}${x.no_ref ? ' · ' + esc(x.no_ref) : ''}</div>` : ''}${x.ref_mutasi ? '<div class="fs-11 text-hijau"><i class="fa-solid fa-link"></i> cocok mutasi</div>' : ''}${x.bukti && /^[\w-]{20,}$/.test(x.bukti) ? `<button class="btn btn-xs btn-garis mt-1" data-view="${esc(x.bukti)}"><i class="fa-solid fa-paperclip"></i> Bukti</button>` : ''}</td>
            <td class="text-end">${aksi}</td></tr>`;
        }).join('');
        const info = `<tr class="row-abu"><td></td><td colspan="3"><span class="muted">Tidak ditransfer dari penampungan:</span> MDR QRIS ${fmt.rp(rk.mdr || 0)} (sudah dipotong bank saat settlement) · Refund sah ${fmt.rp(rk.refund || 0)} (dibayar ke pengguna) — Pasal 9 ayat (4)</td><td class="num muted">${fmt.rp((rk.mdr || 0) + (rk.refund || 0))}</td><td colspan="2"></td></tr>`;
        const tabel = `<table class="tbl tbl-alok"><thead><tr><th style="width:44px"></th><th>Komponen & dasar pasal</th><th>Tujuan transfer</th><th>Tenggat</th><th class="num">Nominal</th><th>Status</th><th></th></tr></thead><tbody>${baris2 || `<tr><td colspan="7">${UI.empty('Belum ada data')}</td></tr>`}${info}</tbody>
          <tfoot><tr><td></td><td colspan="3"><b>TOTAL ALOKASI</b> <span class="fs-12 muted">= PBJT + DC berbayar + PNBH ${fmt.rp(rk.pnbh || 0)}</span></td><td class="num"><b>${fmt.rp(total)}</b></td><td colspan="2"></td></tr></tfoot></table>`;
        const alur = `<div class="alur-pnp"><div class="sumber"><i class="fa-solid fa-building-columns"></i><div><div class="fs-11 muted">REKENING PENAMPUNGAN</div>${pen ? `<b>${esc(pen.nama)}</b><div class="fs-12 muted">${esc([pen.bank, pen.no_rekening].filter(Boolean).join(' · ') || 'nomor rekening belum diisi')}</div>` : '<b class="text-merah">Belum diatur</b>'}</div></div><i class="fa-solid fa-arrow-right-long fa-lg muted d-none d-md-block"></i><div class="flex-fill">${bar}</div></div>`;
        const rekonPnp = pn ? UI.panel({ t: 'Rekonsiliasi Rekening Penampungan — ' + fmt.per(per), i: 'fa-scale-balanced', c: pn.ada_mutasi && Math.abs(pn.selisih) > 0 ? 'oranye' : '', p0: true,
          body: !pn.ada_mutasi ? `<div class="p-3">${UI.callout('fa-file-import', 'Belum ada mutasi rekening penampungan untuk ' + esc(fmt.per(per)) + '. Impor rekening koran di <b>Kas & Bank</b> agar dana masuk bisa dibandingkan dengan yang harus dialokasikan.', 'biru')}</div>`
            : `<table class="tbl"><tbody><tr><td>Setoran tunai masuk</td><td class="num">${fmt.rp(pn.setoran_tunai)}</td></tr><tr><td>Settlement QRIS masuk (sudah dipotong MDR)</td><td class="num">${fmt.rp(pn.settlement_qris)}</td></tr><tr><td>Penerimaan lain (iklan, sewa area, dll.)</td><td class="num">${fmt.rp(pn.masuk_lain)}</td></tr>
              <tr style="background:#eef6fb"><td><b>Total dana masuk</b></td><td class="num"><b>${fmt.rp(pn.masuk)}</b></td></tr><tr><td>Yang harus dialokasikan (PPK − refund − MDR)</td><td class="num">${fmt.rp(pn.seharusnya)}</td></tr>
              <tr class="${pn.selisih ? 'row-oranye' : ''}"><td><b>Selisih</b><div class="fs-11 muted">Umumnya: setoran H+1 di awal bulan berikutnya, selisih kas petugas, atau pendapatan lain yang belum masuk rekening</div></td><td class="num"><b class="${pn.selisih < 0 ? 'text-merah' : pn.selisih > 0 ? 'text-oranye' : 'text-hijau'}">${fmt.rp(pn.selisih)}</b></td></tr></tbody></table>` }) : '';
        const pj = d.pajak, pajakPnl = pj && (pj.ppn || pj.pph23) ? UI.panel({ t: 'Pajak atas Jasa Pengelolaan — ' + fmt.per(per), i: 'fa-file-invoice-dollar', c: 'biru', p0: true,
          tools: '<a class="btn btn-xs btn-garis" href="#/pajak"><i class="fa-solid fa-arrow-right"></i> Menu Pajak</a>',
          body: `<table class="tbl"><tbody><tr><td>DPP = bagian Pengelola</td><td class="num">${fmt.rp(pj.dpp)}</td><td></td></tr>
            ${pj.ppn ? `<tr><td>PPN ${pj.tarif_ppn}% × DPP nilai lain ${fmt.rp(pj.dpp_nl)}<div class="fs-11 muted">Ditagihkan ke RS → dikurangkan dari transfer RS, masuk ke bagian Pengelola, disetor Pengelola lewat SPT Masa PPN</div></td><td class="num">${fmt.rp(pj.ppn)}</td><td>${pj.no_faktur ? UI.badge('Dibuat') + `<div class="fs-11">${esc(pj.no_faktur)}</div>` : UI.badge(d.terbit ? 'Belum dibuat' : 'Menunggu terbit')}</td></tr>` : ''}
            ${pj.pph23 ? `<tr><td>PPh 23 ${pj.tarif_pph23}%<div class="fs-11 muted">Dipotong RS → ditambahkan ke transfer RS, disetor RS; bukti potong jadi kredit pajak Pengelola</div></td><td class="num">${fmt.rp(pj.pph23)}</td><td>${pj.no_bupot ? UI.badge('Diterima') + `<div class="fs-11">${esc(pj.no_bupot)}</div>` : UI.badge(d.terbit ? 'Belum diterima' : 'Menunggu terbit')}</td></tr>` : ''}
            <tr style="background:#eef6fb"><td><b>Transfer ke RS</b> = hak RS neto ${fmt.rp(pj.hak_rs_neto)}${pj.ppn ? ' − PPN' : ''}${pj.pph23 ? ' + PPh 23' : ''}</td><td class="num"><b>${fmt.rp(pj.transfer_rs)}</b></td><td>${pj.tagihan_pajak_rs ? '<span class="fs-11 text-merah">RS kurang bayar PPN ' + fmt.rp(pj.tagihan_pajak_rs) + '</span>' : ''}</td></tr></tbody></table>` }) : '';
        main.innerHTML = peringatan.join('') + kpi + UI.panel({ t: 'Instruksi Alokasi ' + fmt.per(per) + (ada ? '' : ' (pratinjau)'), i: 'fa-sitemap', p0: true, body: `<div class="p-3 pb-1">${alur}</div><div class="tbl-wrap">${tabel}</div>`,
          foot: '<span><i class="fa-solid fa-circle-info"></i> Debit rekening penampungan yang nominalnya sama dengan satu baris alokasi otomatis ditautkan saat impor mutasi. Bagian RS hanya dapat ditransfer setelah BA Rekonsiliasi dikonfirmasi (Pasal 10 ayat 4).</span>' }) + pajakPnl + rekonPnp;
      }
      el.addEventListener('click', async (e) => {
        const t = e.target.closest('button'); if (!t) return;
        const d = el._d;
        if (t.matches('[data-view]')) return UI.viewFile(t.dataset.view);
        if (t.matches('[data-rekon]')) return Router.go('rekon', { periode: per });
        if (t.matches('[data-buat]')) {
          const r = await UI.run(t, () => API.call('alokasi.buat', { periode: per }), (x) => x.baru ? x.baru + ' baris alokasi dibuat' + (x.cocok ? ', ' + x.cocok + ' tertaut mutasi' : '') : 'Alokasi diperbarui' + (x.beda.length ? ' — ' + x.beda.length + ' baris yang sudah ditransfer berbeda dari hitung ulang' : ''));
          load(true);
        }
        if (t.matches('[data-cocok]')) { await UI.run(t, () => API.call('alokasi.cocok', { periode: per }), (x) => x.cocok ? x.cocok + ' transfer tertaut ke mutasi rekening' : 'Tidak ada mutasi baru yang cocok'); load(true); }
        if (t.matches('[data-siap]')) {
          const c = await UI.confirm({ title: 'Siapkan rekening alokasi', msg: 'Sistem menambahkan rekening yang belum ada: Penampungan Pendapatan, RS UMSIDA, dan Kas Daerah (PBJT). Rekening lama tidak diubah. Setelah itu lengkapi bank & nomor rekeningnya di Pengaturan → Rekening Bank.', ok: 'Tambahkan' });
          if (!c) return;
          await UI.run(t, () => API.call('alokasi.siapkanRekening', {}), (x) => x.ditambah.length ? x.ditambah.length + ' rekening ditambahkan' : 'Semua rekening sudah ada');
          await SP.App.boot(true); load(true);
        }
        if (t.matches('[data-tf]')) catatTransfer(d.baris.find((x) => x.id === t.dataset.tf), () => load(true));
        if (t.matches('[data-batal]')) {
          const c = await UI.confirm({ title: 'Batalkan tanda transfer', msg: 'Baris kembali berstatus Rencana dan tautan ke mutasi rekening dilepas.', danger: true, ok: 'Batalkan', input: { label: 'Alasan (wajib)', req: true } });
          if (c) { await UI.run(t, () => API.call('alokasi.transfer', { id: t.dataset.batal, batal: true, alasan: c.nilai }), 'Tanda transfer dibatalkan'); load(true); }
        }
        if (t.matches('[data-xls]')) {
          await UI.run(t, async () => {
            const X = await SP.Lib.xlsx(), src = d.baris.length ? d.baris : d.pratinjau, pen = d.rekening.penampungan || {};
            const aoa = [['INSTRUKSI ALOKASI DANA — ' + fmt.per(per)], ['Rekening asal (penampungan)', [pen.nama, pen.bank, pen.no_rekening].filter(Boolean).join(' · ')], ['Status tutup buku', (d.rekon || {}).status || ''], [],
              ['No', 'Komponen', 'Dasar pasal', 'Perhitungan', 'Dari rekening', 'Ke rekening', 'Bank', 'No. rekening', 'Atas nama', 'Tenggat', 'Nominal', 'Status', 'Tgl transfer', 'No. referensi']];
            src.forEach((x, i) => { const k = x.ke || {}; aoa.push([i + 1, x.nama, x.pasal, x.uraian, (x.dari || pen).nama || '', k.nama || '', k.bank || '', k.no_rekening || '', k.atas_nama || '', x.tenggat || '', x.nominal, d.baris.length ? x.status : 'Pratinjau', x.tgl_transfer || '', x.no_ref || '']); });
            aoa.push([], ['', 'TOTAL ALOKASI', '', '', '', '', '', '', '', '', src.reduce((a, x) => a + x.nominal, 0)], ['', 'Tidak ditransfer: MDR QRIS', 'Pasal 9 ayat (4)', 'Dipotong bank saat settlement', '', '', '', '', '', '', (d.rekon || {}).mdr || 0], ['', 'Tidak ditransfer: refund sah', 'Pasal 9 ayat (4)', 'Dibayar kembali ke pengguna', '', '', '', '', '', '', (d.rekon || {}).refund || 0]);
            const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = [5, 34, 26, 48, 28, 28, 12, 20, 24, 12, 16, 12, 12, 18].map((w) => ({ wch: w }));
            const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Alokasi ' + per); X.writeFile(wb, 'Alokasi_Dana_' + per + '.xlsx');
          });
        }
      });
    }
  };
  function catatTransfer(x, done) {
    if (!x) return;
    const k = x.ke || {};
    const f = [{ n: 'tgl_transfer', l: 'Tanggal transfer', t: 'date', req: true }, { n: 'no_ref', l: 'Nomor referensi / NTPD', t: 'text' }, { n: 'bukti', l: 'Bukti transfer', t: 'file' }];
    const m = UI.modal({ title: 'Catat transfer — ' + x.nama, body: `${UI.callout('fa-money-bill-transfer', `<b>${fmt.rp(x.nominal)}</b> ke <b>${esc(k.nama || '-')}</b>${k.bank || k.no_rekening ? ' (' + esc([k.bank, k.no_rekening].filter(Boolean).join(' ')) + ')' : ''}<div class="fs-12">${esc(x.pasal)} · ${esc(x.uraian)}</div>${x.komponen === 'HAK_RS' ? '<div class="fs-12 mt-1">Setoran ini sekaligus dicatat di Tutup Buku (status Lunas bila nilainya penuh).</div>' : x.komponen === 'PBJT' ? '<div class="fs-12 mt-1">Catatan Setor PBJT periode ini ikut diperbarui.</div>' : ''}`, 'biru')}` + UI.form(f, { tgl_transfer: SP.today() }, { cols: 1, fileKat: 'laporan' }) + '<div class="form-text">Isi nomor referensi atau unggah bukti (salah satu wajib).</div>',
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-biru" data-ok><i class="fa-solid fa-check"></i> Simpan</button>' });
    UI.bindForm(m.el);
    m.$('[data-ok]').onclick = async (e) => { const v = UI.readForm(m.el, f); if (!UI.validate(m.el, f, v)) return; v.id = x.id; try { await UI.run(e.currentTarget, () => API.call('alokasi.transfer', v), 'Transfer dicatat'); m.close(); done(); } catch (er) { } };
  }
})();
