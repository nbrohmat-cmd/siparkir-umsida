/* Anggaran OPEX (RAB) per pos: rincian, anggaran vs realisasi, titik impas (BEP), modal kerja, versi & impor Excel */
(function (root) {
  'use strict';

  // =====================================================================
  //  PEMBACA WORKBOOK OPEX (tanpa ketergantungan UI — dipakai juga oleh uji Node)
  // =====================================================================
  const BULAN = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];
  const BLN_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'], ALIAS = { agt: 7, ags: 7, peb: 1, nop: 10 };
  const pad = (n) => String(n).padStart(2, '0');
  const RabExcel = {
    teks: (v) => (v === null || v === undefined ? '' : (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).replace(/\s+/g, ' ').trim())),
    /** Angka dari sel/ketikan Indonesia: 3.000.000 · 34682,08 · 6,54% · 0.05 */
    bil(v) {
      if (typeof v === 'number') return isFinite(v) ? v : 0;
      if (v instanceof Date || v === null || v === undefined) return 0;
      let s = String(v).trim();
      if (!s) return 0;
      const pct = /%\s*$/.test(s);
      s = s.replace(/[^0-9,.\-]/g, '');
      if (s.indexOf(',') > -1 && s.indexOf('.') > -1) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
      else if (s.indexOf(',') > -1) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
      else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
      const n = Number(s);
      return isFinite(n) ? (pct ? n / 100 : n) : 0;
    },
    /** Bulan (YYYY-MM) dari tanggal Excel, teks "1 Februari 2027", "2027-02" atau "01/02/2027" */
    bulan(v, X) {
      if (v instanceof Date && !isNaN(v)) { const d = new Date(v.getTime() + 12 * 3600000); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
      if (typeof v === 'number') { if (v > 20000 && v < 80000 && X && X.SSF) { const p = X.SSF.parse_date_code(v); return p.y + '-' + pad(p.m); } return null; }
      const s = RabExcel.teks(v).toLowerCase();
      let m = s.match(/(\d{4})-(\d{1,2})/);
      if (m) return m[1] + '-' + pad(m[2]);
      m = s.match(/([a-z]+)\s+(\d{4})/);
      if (m) {
        let i = BULAN.indexOf(m[1]);
        if (i < 0) i = BLN_EN.indexOf(m[1].slice(0, 3));
        if (i < 0) i = BULAN.findIndex((b) => b.slice(0, 3) === m[1].slice(0, 3));
        if (i < 0 && ALIAS[m[1].slice(0, 3)] !== undefined) i = ALIAS[m[1].slice(0, 3)];
        if (i > -1) return m[2] + '-' + pad(i + 1);
      }
      m = s.match(/(\d{1,2})[/.](\d{1,2})[/.](\d{4})/);
      return m ? m[3] + '-' + pad(m[2]) : null;
    },
    aoa: (ws, X) => (ws ? X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false }) : []),
    /** Peta kolom dari baris judul memakai pola */
    kolom(row, peta) {
      const o = {};
      (row || []).forEach((c, i) => {
        const t = RabExcel.teks(c).toLowerCase();
        if (!t) return;
        for (const k in peta) if (o[k] === undefined && peta[k].test(t)) { o[k] = i; break; }
      });
      return o;
    },
    /** Cari sel berlabel lalu ambil nilai pertama di kanannya yang lolos fungsi ambil */
    cariLabel(rows, re, ambil) {
      for (const r of rows) {
        const i = r.findIndex((c) => typeof c === 'string' && re.test(c));
        if (i === -1) continue;
        for (let j = i + 1; j < r.length; j++) { const v = ambil(r[j]); if (v !== null && v !== undefined) return v; }
      }
      return null;
    },
    angka: (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?[\d.,]+\s*%?\s*$/.test(v) ? RabExcel.bil(v) : null),
    sifat(s, kel) {
      s = String(s || '').toLowerCase();
      if (/variabel/.test(s)) return 'Variabel';
      if (/non.?kas/.test(s)) return 'Non-kas';
      if (/sekali/.test(s)) return 'Sekali bayar';
      if (/tetap/.test(s)) return 'Tetap';
      return kel === 'F' ? 'Non-kas' : kel === 'M' ? 'Sekali bayar' : 'Tetap';
    },
    judul(s) {
      return String(s || '').toLowerCase().replace(/(^|[\s(–-])([a-z])/g, (a, b, c) => b + c.toUpperCase())
        .replace(/\b(Opex|Rab|Capex|Bep|Rs|Umsida|Pbjt|K3)\b/g, (w) => w.toUpperCase()).slice(0, 120);
    },
    parse(wb, X) {
      const T = RabExcel.teks, names = wb.SheetNames;
      const HDR = { kat: /^kategori/, rv: /^rumus vol/, rh: /^rumus harga/, kode: /^kode$/, uraian: /^uraian|^pos biaya/, dasar: /dasar/, satuan: /^satuan/, volume: /^volume|^vol\b|^qty|^jumlah unit/, harga: /harga/,
        nilai: /per bulan|^nilai|^jumlah$|^biaya$|^total$/, sifat: /^sifat/, ket: /^keterangan|^ket\b|^catatan/ };
      const coba = (n) => {
        const rs = RabExcel.aoa(wb.Sheets[n], X);
        for (let i = 0; i < Math.min(rs.length, 40); i++) {
          const c = RabExcel.kolom(rs[i], HDR);
          if (c.kode !== undefined && c.uraian !== undefined && c.volume !== undefined && c.harga !== undefined) return { rs, i, c, n };
        }
        return null;
      };
      let f = null;
      const pilih = names.filter((x) => /opex|anggaran|rab/i.test(x) && !/realisasi/i.test(x)).concat(names);
      for (const n of pilih) { f = coba(n); if (f) break; }
      if (!f) throw new Error('Tabel anggaran tidak ditemukan. Pastikan ada baris judul berisi kolom Kode, Uraian, Volume dan Harga satuan.');
      const rows = f.rs, col = f.c, pos = [], peringatan = [], kelompok = {};
      let mode = 'opex', mcol = null, totalExcel = null, modalExcel = null, judul = '';
      for (let i = 0; i < f.i; i++) { const t = rows[i].map(T).find((x) => x); if (t && /anggaran|opex|rab|biaya/i.test(t)) { judul = t; break; } }
      for (let i = f.i + 1; i < rows.length; i++) {
        const r = rows[i], sel = r.map(T), isi = sel.filter((x) => x);
        if (!isi.length) continue;
        const gabung = isi.join(' ').toLowerCase();
        if (mode === 'opex' && /modal kerja/.test(gabung) && !/^[A-F]\d*$/i.test(sel[col.kode] || '')) { mode = 'modal'; continue; }
        if (mode === 'modal') {
          const c = RabExcel.kolom(r, HDR);
          if (!mcol) { if (c.uraian !== undefined && (c.volume !== undefined || c.nilai !== undefined)) mcol = c; continue; }
          if (/^total/.test(gabung)) { if (mcol.nilai !== undefined) modalExcel = RabExcel.bil(r[mcol.nilai]); mode = 'selesai'; continue; }
          const no = isi[0], ur = sel[mcol.uraian];
          if (!ur || !/^\d{1,3}$/.test(no)) continue;
          let vol = mcol.volume !== undefined ? RabExcel.bil(r[mcol.volume]) : 1, hrg = mcol.harga !== undefined ? RabExcel.bil(r[mcol.harga]) : 0;
          const nil = mcol.nilai !== undefined ? RabExcel.bil(r[mcol.nilai]) : vol * hrg;
          if (!hrg && nil) { vol = vol || 1; hrg = nil / vol; }
          pos.push({ kode: 'M' + Number(no), kelompok: 'M', uraian: ur, dasar: '', satuan: mcol.satuan !== undefined ? sel[mcol.satuan] : 'paket', volume: vol, harga_satuan: hrg,
            nilai: nil, sifat: 'Sekali bayar', keterangan: mcol.ket !== undefined ? sel[mcol.ket] : '', kode_kategori: mcol.kat !== undefined ? sel[mcol.kat] : '' });
          continue;
        }
        if (mode !== 'opex') continue;
        const kode = (sel[col.kode] || '').toUpperCase(), ur = sel[col.uraian] || '';
        if (/^total (opex|biaya) kas|^total opex/i.test(ur)) { if (totalExcel === null && col.nilai !== undefined) totalExcel = RabExcel.bil(r[col.nilai]); continue; }
        if (/^[A-F]$/.test(kode) && !(RabExcel.bil(r[col.volume]) || RabExcel.bil(r[col.harga]))) { kelompok[kode] = ur; continue; }
        if (!/^[A-F]\d{0,3}$/.test(kode)) continue;
        let vol = RabExcel.bil(r[col.volume]), hrg = RabExcel.bil(r[col.harga]);
        const nil = col.nilai !== undefined ? RabExcel.bil(r[col.nilai]) : vol * hrg;
        if (!hrg && !vol && nil) { vol = 1; hrg = nil; }
        const k = kode.length === 1 ? kode + '1' : kode;
        if (col.nilai !== undefined && Math.abs(vol * hrg - nil) > 1) peringatan.push(k + ': volume × harga (' + Math.round(vol * hrg).toLocaleString('id-ID') + ') berbeda dengan nilai di Excel (' + Math.round(nil).toLocaleString('id-ID') + ').');
        if (pos.some((p) => p.kode === k)) { peringatan.push('Kode ' + k + ' muncul lebih dari sekali — baris berikutnya diabaikan.'); continue; }
        pos.push({ kode: k, kelompok: k.charAt(0), uraian: ur || 'Pos ' + k, dasar: col.dasar !== undefined ? sel[col.dasar] : '', satuan: col.satuan !== undefined ? sel[col.satuan] : '',
          volume: vol, harga_satuan: hrg, nilai: nil, sifat: RabExcel.sifat(col.sifat !== undefined ? sel[col.sifat] : '', k.charAt(0)), keterangan: col.ket !== undefined ? sel[col.ket] : '',
          kode_kategori: col.kat !== undefined ? sel[col.kat] : '', rumus_volume: col.rv !== undefined ? sel[col.rv] : '', rumus_harga: col.rh !== undefined ? sel[col.rh] : '' });
      }
      const as = RabExcel.aoa(wb.Sheets[names.find((x) => /asumsi/i.test(x))], X), pr = RabExcel.aoa(wb.Sheets[names.find((x) => /proyeksi|bep|impas/i.test(x))], X);
      const bln = (v) => RabExcel.bulan(v, X);
      const mulai = RabExcel.cariLabel(as, /rencana mulai|tanggal mulai|mulai operasi|mulai berlaku/i, bln) || RabExcel.cariLabel(as, /mulai/i, bln);
      const kas = pos.filter((p) => 'ABCDE'.indexOf(p.kelompok) > -1).reduce((a, p) => a + p.nilai, 0);
      if (!pos.some((p) => 'ABCDE'.indexOf(p.kelompok) > -1)) peringatan.push('Tidak ada pos biaya kas (kode A1–E9) yang terbaca.');
      return {
        lembar: f.n, judul, nama: judul ? RabExcel.judul(judul) : 'Anggaran OPEX', berlaku_mulai: mulai || '',
        hari_operasi: RabExcel.cariLabel(as, /hari operasional|hari operasi/i, RabExcel.angka) || 30,
        kontribusi_trx: RabExcel.cariLabel(pr, /kontribusi bersih|kontribusi.*per transaksi/i, RabExcel.angka) || 0,
        trx_hari_asumsi: RabExcel.cariLabel(pr, /per hari saat ini/i, RabExcel.angka) || 0,
        kapasitas_petak: RabExcel.cariLabel(pr, /kapasitas petak/i, RabExcel.angka) || 0,
        pos, kelompok, total_kas: kas, total_excel: totalExcel, modal_excel: modalExcel, peringatan
      };
    }
  };
  /** Pos templat kosong: struktur umum OPEX parkir, angka diisi sendiri; rumus antar-pos sudah terpasang */
  RabExcel.TEMPLAT = [
    ['A1', 'Gaji pokok petugas parkir', 'orang', 0, 0, 'Tetap', 'GAJ', '', ''], ['A2', 'Tunjangan koordinator lapangan', 'orang', 0, 0, 'Tetap', 'GAJ', '', ''],
    ['A3', 'Upah lembur', 'jam', 0, 0, 'Tetap', 'LMB', '', 'A1.harga / 173 * 2'], ['A4', 'BPJS Ketenagakerjaan porsi perusahaan', '% upah', 0.0654, 0, 'Tetap', 'BPJ', '', 'A1.nilai + A2.nilai'],
    ['A5', 'BPJS Kesehatan porsi perusahaan', 'orang', 0, 0, 'Tetap', 'BPJ', 'A1.vol', ''], ['A6', 'Cadangan THR (1/12 gaji)', 'orang', 0, 0, 'Tetap', 'THR', 'A1.vol', 'A1.harga / 12'],
    ['A7', 'Pelatihan, orientasi K3 & penggantian personel', 'bulan', 1, 0, 'Tetap', 'LNN', '', ''],
    ['B1', 'Langganan internet', 'lokasi', 1, 0, 'Tetap', 'INT', '', ''], ['B2', 'Paket data smartphone operasional', 'unit', 1, 0, 'Tetap', 'INT', '', ''],
    ['B3', 'Kertas thermal tiket & struk', 'roll', 0, 0, 'Variabel', 'ATK', '', ''], ['B4', 'ATK, formulir & cetak laporan', 'bulan', 1, 0, 'Tetap', 'ATK', '', ''],
    ['B5', 'Kebersihan & perlengkapan pos', 'lokasi', 1, 0, 'Tetap', 'LNN', '', ''], ['C1', 'Hosting / langganan aplikasi parkir', 'bulan', 1, 0, 'Tetap', 'INT', '', ''],
    ['C2', 'Pemeliharaan & suku cadang (5% nilai perangkat per tahun)', 'Rp nilai', 0, 0.05 / 12, 'Tetap', 'PML', '', ''], ['D1', 'Administrasi rekening', 'rekening', 2, 0, 'Tetap', 'ADM', '', ''],
    ['D2', 'Cadangan biaya appraisal klaim kehilangan', 'klaim', 1 / 12, 0, 'Tetap', 'APR', '', ''], ['E1', 'Kontinjensi', '% OPEX', 0.05, 0, 'Tetap', 'LNN', '', 'SUM(A,B,C,D)'],
    ['F1', 'Memo: amortisasi CAPEX (non-kas)', 'bulan', 1, 0, 'Non-kas', 'CPX', '', ''],
    ['M1', 'Uang kembalian / kas kecil di pos', 'paket', 1, 0, 'Sekali bayar', 'LNN', '', ''], ['M2', 'Rekrutmen petugas', 'paket', 1, 0, 'Sekali bayar', 'LNN', '', ''],
    ['M3', 'Pemeriksaan kesehatan & SKCK petugas', 'orang', 0, 0, 'Sekali bayar', 'LNN', '', ''], ['M4', 'Pelatihan awal sistem, SOP & K3', 'paket', 1, 0, 'Sekali bayar', 'LNN', '', ''],
    ['M5', 'Biaya pemasangan internet', 'lokasi', 1, 0, 'Sekali bayar', 'INT', '', '']
  ].map((x) => ({ kode: x[0], kelompok: x[0].charAt(0), uraian: x[1], satuan: x[2], volume: x[3], harga_satuan: x[4], nilai: 0, sifat: x[5], kode_kategori: x[6], rumus_volume: x[7], rumus_harga: x[8], dasar: '', keterangan: '' }));
  const NAMA_KEL = { A: 'BIAYA SUMBER DAYA MANUSIA', B: 'BIAYA OPERASIONAL LAPANGAN', C: 'SISTEM & PEMELIHARAAN', D: 'ADMINISTRASI & KEUANGAN', E: 'CADANGAN TAK TERDUGA', F: 'AMORTISASI CAPEX (NON-KAS)' };
  /** Workbook OPEX dengan format yang bisa diimpor kembali (dipakai untuk templat & unduhan versi) */
  RabExcel.buku = (X, d) => {
    const num = (v) => Number(v) || 0, pos = d.pos || [];
    const KOL = ['Kode', 'Uraian', 'Dasar perjanjian / aturan', 'Satuan', 'Volume', 'Harga satuan', 'Biaya per bulan', 'Biaya per tahun', 'Sifat', 'Kategori', 'Rumus volume', 'Rumus harga', 'Keterangan'];
    const nm = String(d.nama || 'Anggaran OPEX');
    const aoa = [[/anggaran|opex/i.test(nm) ? nm.toUpperCase() : 'ANGGARAN OPEX – ' + nm.toUpperCase()],
      ['Isi Volume & Harga satuan; biaya dihitung otomatis. Jangan mengubah baris judul kolom. Simpan, lalu impor di menu Anggaran OPEX → Versi & Impor.'], KOL];
    const baris = (p) => { const r = aoa.length + 1, n = Math.round(num(p.volume) * num(p.harga_satuan));
      aoa.push([p.kode, p.uraian, p.dasar || '', p.satuan || '', num(p.volume), num(p.harga_satuan), { t: 'n', f: 'ROUND(E' + r + '*F' + r + ',0)', v: num(p.nilai) || n },
        { t: 'n', f: 'G' + r + '*12', v: (num(p.nilai) || n) * 12 }, p.sifat || '', p.kode_kategori || '', p.rumus_volume || '', p.rumus_harga || '', p.keterangan || '']); };
    const sub = []; let kas = 0;
    ['A', 'B', 'C', 'D', 'E'].forEach((k) => {
      aoa.push([k, NAMA_KEL[k]]);
      const s0 = aoa.length + 1, list = pos.filter((p) => p.kelompok === k); list.forEach(baris);
      const s1 = aoa.length, r = s1 + 1, t = list.reduce((a, p) => a + num(p.nilai), 0); kas += t;
      aoa.push(['', 'Subtotal ' + k, '', '', '', '', { t: 'n', f: list.length ? 'SUM(G' + s0 + ':G' + s1 + ')' : '0', v: t }, { t: 'n', f: 'G' + r + '*12', v: t * 12 }]); sub.push(r); aoa.push([]);
    });
    const rt = aoa.length + 1;
    aoa.push(['', 'TOTAL OPEX KAS PER BULAN (A+B+C+D+E)', '', '', '', '', { t: 'n', f: sub.map((r) => 'G' + r).join('+'), v: kas }, { t: 'n', f: 'G' + rt + '*12', v: kas * 12 }], []);
    aoa.push(['F', NAMA_KEL.F]); pos.filter((p) => p.kelompok === 'F').forEach(baris); aoa.push([], []);
    aoa.push(['Modal kerja & biaya awal (sekali bayar)'], ['No', 'Uraian', '', 'Satuan', 'Volume', 'Harga satuan', 'Jumlah', '', '', 'Kategori', '', '', 'Keterangan']);
    const m0 = aoa.length + 1, ml = pos.filter((p) => p.kelompok === 'M');
    ml.forEach((p, i) => { const r = aoa.length + 1; aoa.push([i + 1, p.uraian, '', p.satuan || '', num(p.volume), num(p.harga_satuan), { t: 'n', f: 'ROUND(E' + r + '*F' + r + ',0)', v: num(p.nilai) || Math.round(num(p.volume) * num(p.harga_satuan)) }, '', '', p.kode_kategori || '', '', '', p.keterangan || '']); });
    aoa.push(['', 'Total modal kerja & biaya awal', '', '', '', '', { t: 'n', f: ml.length ? 'SUM(G' + m0 + ':G' + (aoa.length) + ')' : '0', v: ml.reduce((a, p) => a + num(p.nilai), 0) }]);
    const wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [6, 44, 24, 10, 12, 14, 15, 16, 10, 10, 16, 20, 40].map((w) => ({ wch: w }));
    X.utils.book_append_sheet(wb, ws, 'OPEX Bulanan');
    const as = X.utils.aoa_to_sheet([['ASUMSI & INPUT'], [], ['Uraian', 'Satuan', 'Nilai', 'Keterangan'], ['Rencana mulai berlaku', 'bulan', d.berlaku_mulai || '', 'Format TAHUN-BULAN, mis. 2027-02'],
      ['Hari operasional per bulan', 'hari', num(d.hari_operasi) || 30, 'Dipakai menghitung titik impas']]); as['!cols'] = [{ wch: 34 }, { wch: 8 }, { wch: 12 }, { wch: 40 }];
    X.utils.book_append_sheet(wb, as, 'Asumsi');
    const pr = X.utils.aoa_to_sheet([['PROYEKSI & TITIK IMPAS'], [], ['Uraian', 'Satuan', 'Nilai'], ['Kontribusi bersih ke Pengelola per transaksi', 'Rp/trx', num(d.kontribusi_trx)],
      ['Transaksi berbayar per hari saat ini (asumsi)', 'trx/hari', num(d.trx_hari_asumsi)], ['Total kapasitas petak lokasi aktif', 'petak', num(d.kapasitas_petak)]]); pr['!cols'] = [{ wch: 46 }, { wch: 10 }, { wch: 12 }];
    X.utils.book_append_sheet(wb, pr, 'Proyeksi & BEP');
    const pt = X.utils.aoa_to_sheet([['Petunjuk'], [], ['Kode', 'Huruf kelompok + nomor: A Biaya SDM, B Operasional lapangan, C Sistem & pemeliharaan, D Administrasi & keuangan, E Cadangan tak terduga, F memo amortisasi (non-kas). Tambah pos dengan menyisipkan baris, mis. B6.'],
      ['Volume / Harga satuan', 'Angka saja. Persen ditulis desimal: 6,54% = 0,0654; 5% = 0,05.'], ['Sifat', 'Tetap, Variabel, atau Non-kas.'],
      ['Kategori', 'Kode kategori biaya (GAJ, BPJ, LMB, THR, INT, ATK, PML, APR, ADM, LNN, CPX) atau namanya. Dipakai untuk membaca realisasi dari Pengeluaran.'],
      ['Rumus volume / harga', 'Opsional. Contoh: A1.vol · A1.harga / 173 * 2 · A1.nilai + A2.nilai · SUM(A,B,C,D). Pos berumus dihitung ulang aplikasi setelah impor.'],
      ['Modal kerja', 'Biaya sekali bayar di awal (nomor urut 1, 2, 3…). Menjadi pos M1, M2, M3…'], ['Asumsi', 'Isi bulan mulai berlaku & hari operasional. Lembar Proyeksi & BEP boleh dikosongkan.']]);
    pt['!cols'] = [{ wch: 22 }, { wch: 120 }]; X.utils.book_append_sheet(wb, pt, 'Petunjuk');
    return wb;
  };
  if (typeof module === 'object' && module.exports) { module.exports = RabExcel; return; }
  root.RabExcel = RabExcel;

  // =====================================================================
  //  HALAMAN
  // =====================================================================
  const { $, $$, esc, fmt, S, API, can, Lib, Router, BLN3, LS } = SP;
  const KAS = ['A', 'B', 'C', 'D', 'E'], WARNA = { A: '#00a65a', B: '#0073b7', C: '#f39c12', D: '#605ca8', E: '#d81b60', F: '#8a8a8a', M: '#00a7d0' };
  const nf = (d) => new Intl.NumberFormat('id-ID', { maximumFractionDigits: d });
  const angka = (v, d) => (v === null || v === undefined || v === '' ? '-' : nf(d === undefined ? 4 : d).format(Number(v) || 0));
  const persen = (s) => /%/.test(s || '');
  const tVol = (p) => (persen(p.satuan) && Math.abs(Number(p.volume)) < 1 ? angka(Number(p.volume) * 100, 3) + '%' : angka(p.volume));
  const tHarga = (v) => (Math.abs(Number(v)) >= 100 ? fmt.rp(Math.round(v)) + (Number(v) % 1 ? '<span class="muted">,' + String(Math.round((Math.abs(v) % 1) * 100)).padStart(2, '0') + '</span>' : '') : angka(v, 6));
  const inp = (v) => (v === null || v === undefined || v === '' ? '' : String(Number(v)).replace('.', ','));
  const bisaTulis = () => can.role('SUPER_ADMIN', 'PIMPINAN', 'ADMIN_KEU') && !S.viewAs;
  const bisaSah = () => can.role('SUPER_ADMIN', 'PIMPINAN') && !S.viewAs;
  const ikonRumus = (r) => (r ? ` <i class="fa-solid fa-link text-biru fs-11" title="Rumus: ${esc(r)}"></i>` : '');
  function simpanMaster(d) { if (d && d.pos_master && S.boot && S.boot.master) { S.boot.master.posAnggaran = d.pos_master; LS.set('sp_boot', S.boot); } }
  const segarkan = () => SP.App.render();

  SP.Pages.anggaran = {
    title: 'Anggaran OPEX', sub: 'Rencana biaya operasional per pos — acuan yang dapat direvisi mengikuti kondisi lapangan',
    prefetch() { API.prefetch('rab.list', {}); },
    render(el, p, ctx) {
      const tab = p.tab || 'rincian';
      el.innerHTML = '<div data-head></div>' + UI.tabs([{ id: 'rincian', t: 'Rincian Pos', i: 'fa-list-ol' }, { id: 'realisasi', t: 'Anggaran vs Realisasi', i: 'fa-bullseye' },
        { id: 'bep', t: 'Titik Impas', i: 'fa-scale-balanced' }, { id: 'modal', t: 'Modal Kerja', i: 'fa-coins' }, { id: 'versi', t: 'Versi & Impor', i: 'fa-code-branch' }], tab) + `<div data-tb>${UI.skBox(2)}</div>`;
      $$('[data-tab]', el).forEach((b) => b.onclick = () => Router.go('anggaran', Object.assign(p.id ? { id: p.id } : {}, { tab: b.dataset.tab })));
      const tb = $('[data-tb]', el), head = $('[data-head]', el);
      API.swr('rab.list', {}, (L) => {
        if (!ctx.live()) return;
        const id = p.id && L.rows.some((x) => x.id_rab === p.id) ? p.id : L.acuan;
        head.innerHTML = kepala(L, id);
        const sv = $('[data-ver]', head);
        if (sv) sv.onchange = () => Router.go('anggaran', { id: sv.value, tab: tab === 'realisasi' || tab === 'versi' ? 'rincian' : tab });
        if (tab === 'versi') return tabVersi(tb, L);
        if (tab === 'realisasi') return tabRealisasi(tb, ctx);
        if (!L.rows.length) { tb.innerHTML = kosong(); tb.onclick = klikUmum; return; }
        if (tab === 'bep') return tabBep(tb, id, ctx);
        tabRincian(tb, id, ctx, tab === 'modal');
      }, { onError: (e) => { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
    }
  };

  function kepala(L, id) {
    if (!L.rows.length) return '';
    const r = L.rows.find((x) => x.id_rab === id) || L.rows[0];
    return `<div class="panel p-polos"><div class="panel-b d-flex gap-2 flex-wrap align-items-center">
      <i class="fa-solid fa-calculator text-hijau"></i><select class="form-select form-select-sm" style="max-width:460px" data-ver aria-label="Pilih versi anggaran">${L.rows.map((x) =>
        `<option value="${esc(x.id_rab)}" ${x.id_rab === r.id_rab ? 'selected' : ''}>${esc(x.nama)} — ${esc(x.status)}${x.berlaku_sekarang ? ' (berlaku)' : ''}</option>`).join('')}</select>
      ${UI.badge(r.status)}<span class="fs-13 muted">Mulai ${esc(fmt.per(r.berlaku_mulai))}${r.berlaku_sampai ? ' s.d. ' + esc(fmt.per(r.berlaku_sampai)) : ''}${r.berlaku_sekarang ? ' · <b class="text-hijau">dipakai bulan ini</b>' : ''}</span>
      <div class="flex-fill"></div><span class="fs-13">OPEX kas/bulan <b>${fmt.rp(r.total_kas)}</b></span></div></div>`;
  }
  const kosong = () => `<div class="panel"><div class="panel-b text-center py-5"><i class="fa-solid fa-calculator fa-3x text-hijau mb-3"></i><h5>Belum ada anggaran OPEX</h5>
    <p class="muted mb-3">Impor file Excel OPEX yang sudah disusun, atau unduh templat lalu isi angkanya di Excel.</p>${bisaTulis() ? '<button class="btn btn-hijau" data-imp><i class="fa-solid fa-file-import"></i> Impor dari Excel</button> <button class="btn btn-abu" data-tplrab><i class="fa-solid fa-file-arrow-down"></i> Unduh Templat</button> <button class="btn btn-biru" data-baru><i class="fa-solid fa-plus"></i> Buat Kosong</button>' : ''}</div></div>`;
  function klikUmum(e) {
    if (e.target.closest('[data-imp]')) imporDialog();
    else if (e.target.closest('[data-baru]')) formHeader(null);
    else if (e.target.closest('[data-tplrab]')) unduhTemplat(e.target.closest('[data-tplrab]'));
  }

  // ---------------- Rincian pos ----------------
  function tabRincian(tb, id, ctx, modal) {
    API.swr('rab.get', { id }, (d) => {
      if (!ctx.live()) return;
      simpanMaster(d);
      if (!d.rab) { tb.innerHTML = kosong(); tb.onclick = klikUmum; return; }
      tb.innerHTML = (modal ? htmlModal(d) : htmlRincian(d));
      tb.onclick = (e) => klikRincian(e, d);
    }, { onError: (e) => { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
  }
  function bannerStatus(d) {
    const r = d.rab;
    if (r.status === 'Draft') return UI.callout('fa-pen-ruler', `<b>Draft</b> — belum dipakai untuk realisasi dan titik impas sampai disahkan Pimpinan. Periksa volume & harga per pos lebih dulu.`, 'oranye',
      d.bisa_sahkan && !S.viewAs ? '<button class="btn btn-sm btn-hijau" data-sah><i class="fa-solid fa-stamp"></i> Sahkan</button>' : '');
    if (r.status === 'Arsip') return UI.callout('fa-box-archive', 'Versi <b>Arsip</b> — disimpan sebagai riwayat.', 'abu', bisaTulis() ? '<button class="btn btn-sm btn-biru" data-rev><i class="fa-solid fa-code-branch"></i> Revisi dari versi ini</button>' : '');
    return UI.callout('fa-circle-check', `<b>Aktif</b> sejak ${esc(fmt.per(r.berlaku_mulai))}${r.disahkan_oleh ? ' · disahkan ' + esc(r.disahkan_oleh) : ''}. Kondisi lapangan berubah? Buat revisi yang berlaku mulai bulan tertentu — angka bulan-bulan sebelumnya tetap memakai versi ini.`, 'hijau',
      bisaTulis() ? '<button class="btn btn-sm btn-biru" data-rev><i class="fa-solid fa-code-branch"></i> Buat Revisi</button>' : '');
  }
  function htmlRincian(d) {
    const g = d.ringkas, ubah = d.bisa_ubah && !S.viewAs, kat = {};
    d.kategori.forEach((k) => { kat[k.kode] = k.nama; });
    const kpi = `<div class="row g-3"><div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(g.kas), l: 'OPEX kas per bulan (A–E)', sub: fmt.rp(g.kas * 12) + ' per tahun', c: 'merah', i: 'fa-wallet' })}</div>
      <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(g.tetap), l: 'Biaya tetap', sub: g.kas ? Math.round(g.tetap * 100 / g.kas) + '% dari OPEX kas' : '', c: 'biru', i: 'fa-lock' })}</div>
      <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(g.variabel), l: 'Biaya variabel', sub: 'Ikut volume transaksi', c: 'oranye', i: 'fa-chart-line' })}</div>
      <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(g.amortisasi), l: 'Amortisasi CAPEX (non-kas)', sub: 'Total ' + fmt.rp(g.kas + g.amortisasi) + '/bln', c: 'abu', i: 'fa-building' })}</div></div>`;
    const alat = `<div class="d-flex gap-2 flex-wrap mb-3">${ubah ? '<button class="btn btn-sm btn-biru" data-hdr><i class="fa-solid fa-pen"></i> Ubah info anggaran</button>' : ''}
      <button class="btn btn-sm btn-abu" data-xls title="Format yang sama dengan impor: ubah di Excel lalu impor sebagai versi baru"><i class="fa-solid fa-file-excel"></i> Unduh Excel</button><div class="flex-fill"></div>
      ${d.rab.catatan ? `<span class="fs-12 muted" title="${esc(d.rab.catatan)}"><i class="fa-solid fa-note-sticky"></i> ${esc(String(d.rab.catatan).slice(0, 90))}</span>` : ''}</div>`;
    const grup = ['A', 'B', 'C', 'D', 'E', 'F'].map((k) => {
      const list = d.pos.filter((p) => p.kelompok === k);
      if (!list.length && !ubah) return '';
      const sub = list.reduce((a, p) => a + Number(p.nilai), 0);
      const body = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Kode</th><th>Uraian</th><th>Satuan</th><th class="num">Volume</th><th class="num">Harga satuan</th><th class="num">Per bulan</th><th class="num">Per tahun</th><th class="num">Porsi</th><th>Sifat</th><th>Kategori</th>${ubah ? '<th></th>' : ''}</tr></thead><tbody>
        ${list.length ? list.map((p) => `<tr data-id="${esc(p.id)}"><td><b>${esc(p.kode)}</b></td><td>${esc(p.uraian)}${p.dasar ? `<div class="fs-11 muted">${esc(p.dasar)}</div>` : ''}${p.keterangan ? `<div class="fs-11 muted" title="${esc(p.keterangan)}"><i class="fa-regular fa-comment"></i> ${esc(String(p.keterangan).slice(0, 70))}${String(p.keterangan).length > 70 ? '…' : ''}</div>` : ''}</td>
          <td>${esc(p.satuan || '')}</td><td class="num">${tVol(p)}${ikonRumus(p.rumus_volume)}</td><td class="num">${tHarga(p.harga_satuan)}${ikonRumus(p.rumus_harga)}</td>
          <td class="num fw-600">${fmt.rp(p.nilai)}</td><td class="num">${fmt.rp(p.nilai * 12)}</td><td class="num">${k !== 'F' && g.kas ? fmt.pct(p.nilai * 100 / g.kas, 1) : '-'}</td>
          <td>${UI.badge(p.sifat, p.sifat === 'Variabel' ? 'oranye' : p.sifat === 'Tetap' ? 'biru' : 'abu')}</td><td>${p.kode_kategori ? `<span class="tag">${esc(kat[p.kode_kategori] || p.kode_kategori)}</span>` : '<span class="muted">—</span>'}</td>
          ${ubah ? `<td class="text-nowrap">${UI.btnAct('ed', '', 'biru', 'fa-pen', 'Ubah')} ${UI.btnAct('del', '', 'merah', 'fa-trash', 'Hapus')}</td>` : ''}</tr>`).join('')
          : `<tr><td colspan="${ubah ? 11 : 10}">${UI.empty('Belum ada pos di kelompok ini')}</td></tr>`}</tbody>
        <tfoot><tr><td colspan="5">Subtotal ${esc(k)} — ${esc(d.kelompok[k])}</td><td class="num">${fmt.rp(sub)}</td><td class="num">${fmt.rp(sub * 12)}</td><td class="num">${k !== 'F' && g.kas ? fmt.pct(sub * 100 / g.kas, 1) : '-'}</td><td colspan="${ubah ? 3 : 2}"></td></tr></tfoot></table></div>`;
      return UI.panel({ t: `<span class="d-inline-block rounded-circle me-1" style="width:10px;height:10px;background:${WARNA[k]}"></span>${esc(k)} · ${esc(d.kelompok[k])}`, p0: true, body,
        tools: ubah ? `<button class="btn btn-xs btn-hijau" data-add="${k}"><i class="fa-solid fa-plus"></i> Pos</button>` : '' });
    }).join('');
    const total = UI.panel({ t: 'Total', i: 'fa-equals', body: `<div class="row g-2">
      <div class="col-6 col-lg-3">${UI.mini('OPEX kas / bulan', `<span class="text-merah">${fmt.rp(g.kas)}</span>`, 'merah', 'Dibayar dari porsi 75% Pengelola')}</div>
      <div class="col-6 col-lg-3">${UI.mini('OPEX kas / tahun', fmt.rp(g.kas * 12), 'oranye')}</div>
      <div class="col-6 col-lg-3">${UI.mini('+ Amortisasi / bulan', fmt.rp(g.amortisasi), 'abu', 'Non-kas')}</div>
      <div class="col-6 col-lg-3">${UI.mini('Total biaya / bulan', fmt.rp(g.kas + g.amortisasi), 'biru')}</div></div>` });
    return kpi + bannerStatus(d) + alat + grup + total;
  }
  function htmlModal(d) {
    const ubah = d.bisa_ubah && !S.viewAs, list = d.pos.filter((p) => p.kelompok === 'M');
    const ang = list.reduce((a, p) => a + Number(p.nilai), 0), real = list.reduce((a, p) => a + Number(p.realisasi || 0), 0);
    return `<div class="row g-3"><div class="col-md-4">${UI.kpi({ v: fmt.rp(ang), l: 'Anggaran modal kerja & biaya awal', sub: 'Sekali bayar', c: 'biru', i: 'fa-coins' })}</div>
      <div class="col-md-4">${UI.kpi({ v: fmt.rp(real), l: 'Sudah terealisasi', sub: ang ? Math.round(real * 100 / ang) + '% dari anggaran' : '', c: 'hijau', i: 'fa-receipt' })}</div>
      <div class="col-md-4">${UI.kpi({ v: fmt.rp(ang - real), l: 'Sisa anggaran', c: ang - real < 0 ? 'merah' : 'oranye', i: 'fa-hourglass-half' })}</div></div>
      ${UI.callout('fa-circle-info', 'Modal kerja dibayar sekali di awal (kas kecil, rekrutmen, SKCK, pelatihan, pemasangan internet). Catat pembayarannya di menu <a href="#/pengeluaran">Pengeluaran</a> dan pilih <b>Pos Anggaran</b> M… agar realisasinya terbaca di sini. Uang kembalian/kas kecil kembali di akhir kontrak.', 'biru')}
      ${UI.panel({ t: 'Modal Kerja & Biaya Awal', i: 'fa-coins', p0: true, tools: ubah ? '<button class="btn btn-xs btn-hijau" data-add="M"><i class="fa-solid fa-plus"></i> Pos</button>' : '',
        body: `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Kode</th><th>Uraian</th><th>Satuan</th><th class="num">Volume</th><th class="num">Harga satuan</th><th class="num">Anggaran</th><th class="num">Realisasi</th><th class="num">Sisa</th><th style="min-width:110px">Serapan</th>${ubah ? '<th></th>' : ''}</tr></thead><tbody>
          ${list.length ? list.map((p) => { const pc = Number(p.nilai) ? Math.min(100, Math.round(Number(p.realisasi || 0) * 100 / Number(p.nilai))) : 0; return `<tr data-id="${esc(p.id)}"><td><b>${esc(p.kode)}</b></td><td>${esc(p.uraian)}${p.keterangan ? `<div class="fs-11 muted">${esc(p.keterangan)}</div>` : ''}</td><td>${esc(p.satuan || '')}</td>
            <td class="num">${tVol(p)}</td><td class="num">${tHarga(p.harga_satuan)}</td><td class="num fw-600">${fmt.rp(p.nilai)}</td><td class="num">${fmt.rp(p.realisasi || 0)}</td><td class="num ${Number(p.nilai) - Number(p.realisasi || 0) < 0 ? 'text-merah' : ''}">${fmt.rp(Number(p.nilai) - Number(p.realisasi || 0))}</td>
            <td><div class="progress" style="height:8px" title="${pc}%"><div class="progress-bar ${Number(p.realisasi) > Number(p.nilai) ? 'bg-danger' : 'bg-success'}" style="width:${pc}%"></div></div></td>
            ${ubah ? `<td class="text-nowrap">${UI.btnAct('ed', '', 'biru', 'fa-pen', 'Ubah')} ${UI.btnAct('del', '', 'merah', 'fa-trash', 'Hapus')}</td>` : ''}</tr>`; }).join('')
            : `<tr><td colspan="${ubah ? 10 : 9}">${UI.empty('Belum ada pos modal kerja')}</td></tr>`}</tbody>
          <tfoot><tr><td colspan="5">Jumlah</td><td class="num">${fmt.rp(ang)}</td><td class="num">${fmt.rp(real)}</td><td class="num">${fmt.rp(ang - real)}</td><td colspan="${ubah ? 2 : 1}"></td></tr></tfoot></table></div>` })}`;
  }
  async function klikRincian(e, d) {
    const t = (s) => e.target.closest(s);
    const tr = e.target.closest('tr[data-id]'), pos = tr ? d.pos.find((x) => x.id === tr.dataset.id) : null;
    if (t('[data-add]')) return formPos(d, null, t('[data-add]').dataset.add);
    if (t('[data-act="ed"]') && pos) return formPos(d, pos);
    if (t('[data-act="del"]') && pos) {
      if (!(await UI.confirm({ title: 'Hapus pos ' + esc(pos.kode), msg: `Hapus <b>${esc(pos.kode)} — ${esc(pos.uraian)}</b> (${fmt.rp(pos.nilai)}/bulan) dari anggaran ini?`, ok: 'Hapus', danger: true }))) return;
      try { await UI.run(null, () => API.call('rab.hapusPos', { id_rab: d.rab.id_rab, id: pos.id }), 'Pos ' + pos.kode + ' dihapus'); } catch (er) { return; }
      return segarkan();
    }
    if (t('[data-sah]')) return ubahStatus(d.rab, 'aktifkan', t('[data-sah]'));
    if (t('[data-rev]')) return revisi(d.rab);
    if (t('[data-hdr]')) return formHeader(d.rab);
    if (t('[data-xls]')) return unduhExcel(d, t('[data-xls]'));
  }
  function kodeBaru(pos, kel) {
    const n = pos.filter((p) => p.kelompok === kel).map((p) => Number(String(p.kode).slice(1)) || 0);
    return kel + ((n.length ? Math.max.apply(null, n) : 0) + 1);
  }
  function formPos(d, p, kel) {
    const baru = !p;
    p = p || { kelompok: kel, kode: kodeBaru(d.pos, kel), sifat: kel === 'F' ? 'Non-kas' : kel === 'M' ? 'Sekali bayar' : 'Tetap', volume: 1, harga_satuan: 0, satuan: kel === 'M' ? 'paket' : 'bulan' };
    const kat = d.kategori.filter((k) => k.aktif !== false && k.sifat !== 'CAPEX');
    const v = (k) => esc(p[k] === undefined || p[k] === null ? '' : p[k]);
    const m = UI.modal({ title: (baru ? 'Tambah' : 'Ubah') + ' Pos Anggaran', size: 'lg', body: `<div class="row g-2">
      <div class="col-4 col-md-2"><label class="form-label">Kode <span class="req">*</span></label><input class="form-control" data-f="kode" value="${v('kode')}" maxlength="4"></div>
      <div class="col-8 col-md-10"><label class="form-label">Uraian <span class="req">*</span></label><input class="form-control" data-f="uraian" value="${v('uraian')}" maxlength="200"></div>
      <div class="col-md-6"><label class="form-label">Dasar perjanjian / aturan</label><input class="form-control" data-f="dasar" value="${v('dasar')}" maxlength="200" placeholder="mis. Pasal 9(6); Lamp. D"></div>
      <div class="col-6 col-md-3"><label class="form-label">Satuan</label><input class="form-control" data-f="satuan" value="${v('satuan')}" maxlength="40" placeholder="orang, bulan, % upah…"></div>
      <div class="col-6 col-md-3"><label class="form-label">Sifat</label><select class="form-select" data-f="sifat">${['Tetap', 'Variabel', 'Non-kas', 'Sekali bayar'].map((s) => `<option ${s === p.sifat ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div class="col-6 col-md-3"><label class="form-label">Volume</label><input class="form-control text-end" inputmode="decimal" data-f="volume" value="${esc(inp(p.volume))}"></div>
      <div class="col-6 col-md-3"><label class="form-label">Harga satuan (Rp)</label><input class="form-control text-end" inputmode="decimal" data-f="harga_satuan" value="${esc(inp(p.harga_satuan))}"></div>
      <div class="col-md-6"><label class="form-label">Kategori biaya <span class="muted fs-12">(realisasi otomatis)</span></label><select class="form-select" data-f="kode_kategori"><option value="">— tanpa kategori —</option>${kat.map((k) => `<option value="${esc(k.kode)}" ${k.kode === p.kode_kategori ? 'selected' : ''}>${esc(k.kode)} — ${esc(k.nama)}</option>`).join('')}</select></div>
      <div class="col-md-6"><label class="form-label">Rumus volume <span class="muted fs-12">(opsional)</span></label><input class="form-control font-monospace" data-f="rumus_volume" value="${v('rumus_volume')}" placeholder="mis. A1.vol"></div>
      <div class="col-md-6"><label class="form-label">Rumus harga satuan <span class="muted fs-12">(opsional)</span></label><input class="form-control font-monospace" data-f="rumus_harga" value="${v('rumus_harga')}" placeholder="mis. A1.harga / 173 * 2"></div>
      <div class="col-12"><label class="form-label">Keterangan</label><textarea class="form-control" rows="2" data-f="keterangan" maxlength="500">${v('keterangan')}</textarea></div></div>
      <div class="mt-2 fs-14" data-prev></div>
      <div class="mt-2">${UI.callout('fa-circle-info', 'Rumus membuat pos ikut berubah bila pos acuannya diubah. Contoh: <code>A1.vol</code> · <code>A1.harga / 173 * 2</code> · <code>A1.nilai + A2.nilai</code> · <code>SUM(A,B,C,D)</code>. Kosongkan rumus untuk mengisi angka sendiri. Persen boleh ditulis <code>6,54%</code> atau <code>0,0654</code>.', 'biru')}</div>`,
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-hijau" data-ok><i class="fa-solid fa-floppy-disk"></i> Simpan</button>' });
    const baca = () => {
      const o = baru ? {} : { id: p.id };
      m.$$('[data-f]').forEach((i) => { o[i.dataset.f] = i.value.trim(); });
      o.kode = o.kode.toUpperCase(); o.kelompok = o.kode.charAt(0); o.volume = RabExcel.bil(o.volume); o.harga_satuan = RabExcel.bil(o.harga_satuan); o.urut = p.urut;
      return o;
    };
    const prev = () => { const o = baca(); m.$('[data-prev]').innerHTML = o.rumus_volume || o.rumus_harga ? '<span class="muted">Nilai per bulan dihitung dari rumus saat disimpan.</span>' : `Nilai per bulan: <b>${fmt.rp(Math.round(o.volume * o.harga_satuan))}</b> <span class="muted">· per tahun ${fmt.rp(Math.round(o.volume * o.harga_satuan) * 12)}</span>`; };
    m.el.addEventListener('input', prev); prev();
    m.$('[data-ok]').onclick = async (e) => {
      const o = baca();
      if (!/^[A-Z][0-9]{1,3}$/.test(o.kode)) return UI.toast('Kode = huruf kelompok + nomor, mis. A11 atau M7', 'warn');
      if (!o.uraian) return UI.toast('Uraian wajib diisi', 'warn');
      try { await UI.run(e.currentTarget, () => API.call('rab.savePos', { id_rab: d.rab.id_rab, row: o }), 'Pos ' + o.kode + ' disimpan'); } catch (er) { return; }
      m.close(); segarkan();
    };
  }
  function formHeader(r) {
    const baru = !r;
    r = r || { nama: 'Anggaran OPEX', berlaku_mulai: SP.addMonth(SP.periodeNow(), 1), hari_operasi: 30 };
    const v = (k) => esc(r[k] === undefined || r[k] === null ? '' : r[k]);
    const m = UI.modal({ title: baru ? 'Buat Anggaran Kosong' : 'Ubah Info Anggaran', body: `<div class="row g-2">
      <div class="col-12"><label class="form-label">Nama <span class="req">*</span></label><input class="form-control" data-h="nama" value="${v('nama')}" maxlength="120"></div>
      <div class="col-6"><label class="form-label">Berlaku mulai <span class="req">*</span></label><input type="month" class="form-control" data-h="berlaku_mulai" value="${v('berlaku_mulai')}"></div>
      <div class="col-6"><label class="form-label">Berlaku sampai <span class="muted fs-12">(kosongkan bila terus)</span></label><input type="month" class="form-control" data-h="berlaku_sampai" value="${v('berlaku_sampai')}"></div>
      <div class="col-6"><label class="form-label">Hari operasional / bulan</label><input class="form-control" inputmode="numeric" data-h="hari_operasi" value="${v('hari_operasi')}"></div>
      <div class="col-6"><label class="form-label">Kontribusi bersih / transaksi (Rp)</label><input class="form-control" inputmode="decimal" data-h="kontribusi_trx" value="${esc(inp(r.kontribusi_trx))}" placeholder="dipakai bila data aktual belum ada"></div>
      <div class="col-6"><label class="form-label">Asumsi transaksi berbayar / hari</label><input class="form-control" inputmode="decimal" data-h="trx_hari_asumsi" value="${esc(inp(r.trx_hari_asumsi))}"></div>
      <div class="col-6"><label class="form-label">Kapasitas petak lokasi aktif</label><input class="form-control" inputmode="numeric" data-h="kapasitas_petak" value="${v('kapasitas_petak')}"></div>
      <div class="col-12"><label class="form-label">Catatan</label><textarea class="form-control" rows="3" data-h="catatan" maxlength="3000">${v('catatan')}</textarea></div></div>`,
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-hijau" data-ok><i class="fa-solid fa-floppy-disk"></i> Simpan</button>' });
    m.$('[data-ok]').onclick = async (e) => {
      const o = baru ? {} : { id_rab: r.id_rab };
      m.$$('[data-h]').forEach((i) => { o[i.dataset.h] = i.value.trim(); });
      ['hari_operasi', 'kontribusi_trx', 'trx_hari_asumsi', 'kapasitas_petak'].forEach((k) => { o[k] = RabExcel.bil(o[k]); });
      if (!o.nama || !/^\d{4}-\d{2}$/.test(o.berlaku_mulai)) return UI.toast('Isi nama dan bulan mulai berlaku', 'warn');
      let res; try { res = await UI.run(e.currentTarget, () => API.call('rab.save', { row: o }), 'Info anggaran disimpan'); } catch (er) { return; }
      m.close(); Router.go('anggaran', { id: res.rab.id_rab, tab: 'rincian' });
    };
  }
  async function ubahStatus(rab, aksi, btn) {
    const t = {
      aktifkan: ['Sahkan Anggaran', `Sahkan <b>${esc(rab.nama)}</b> sebagai anggaran yang berlaku mulai <b>${esc(fmt.per(rab.berlaku_mulai))}</b>?<div class="fs-13 muted mt-2">Anggaran Aktif lain dengan bulan mulai yang sama otomatis diarsipkan. Setelah sah, perubahan dilakukan lewat revisi.</div>`, 'Ya, sahkan'],
      arsipkan: ['Arsipkan Anggaran', `Arsipkan <b>${esc(rab.nama)}</b>? Versi ini tidak lagi dipakai untuk bulan mana pun.`, 'Arsipkan'],
      draft: ['Kembalikan ke Draft', `Kembalikan <b>${esc(rab.nama)}</b> ke Draft agar bisa diubah langsung? Selama Draft, bulan-bulan yang dicakupnya memakai versi Aktif sebelumnya.`, 'Kembalikan']
    }[aksi];
    if (!(await UI.confirm({ title: t[0], msg: t[1], ok: t[2], danger: aksi !== 'aktifkan' }))) return;
    try { await UI.run(btn, () => API.call('rab.status', { id: rab.id_rab, aksi }), aksi === 'aktifkan' ? 'Anggaran disahkan' : 'Status diperbarui'); } catch (e) { return; }
    segarkan();
  }
  function revisi(rab) {
    const m = UI.modal({ title: 'Buat Revisi Anggaran', size: 'sm', body: `<p class="fs-13">Semua pos disalin menjadi <b>Draft</b> baru. Sesuaikan volume/harga dengan kondisi lapangan, lalu minta Pimpinan mengesahkan. Versi lama tetap dipakai untuk bulan-bulan sebelum revisi berlaku.</p>
      <label class="form-label">Berlaku mulai</label><input type="month" class="form-control" data-m value="${SP.addMonth(SP.periodeNow(), 1)}">
      <label class="form-label mt-2">Nama <span class="muted fs-12">(boleh dikosongkan)</span></label><input class="form-control" data-n maxlength="120" placeholder="otomatis: … (revisi Bulan Tahun)">`,
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-hijau" data-ok><i class="fa-solid fa-code-branch"></i> Buat Revisi</button>' });
    m.$('[data-ok]').onclick = async (e) => {
      let r; try { r = await UI.run(e.currentTarget, () => API.call('rab.revisi', { id: rab.id_rab, berlaku_mulai: m.$('[data-m]').value, nama: m.$('[data-n]').value.trim() }), 'Revisi dibuat sebagai Draft'); } catch (er) { return; }
      m.close(); Router.go('anggaran', { id: r.rab.id_rab, tab: 'rincian' });
    };
  }
  async function unduhExcel(d, btn) {
    await UI.run(btn, async () => {
      const X = await Lib.xlsx();
      X.writeFile(RabExcel.buku(X, Object.assign({}, d.rab, { pos: d.pos })), 'Anggaran_OPEX_' + d.rab.berlaku_mulai + '_' + d.rab.status + '.xlsx');
    }, 'Excel diunduh — bisa diubah lalu diimpor sebagai versi baru');
  }
  async function unduhTemplat(btn) {
    await UI.run(btn, async () => {
      const X = await Lib.xlsx();
      X.writeFile(RabExcel.buku(X, { nama: 'Anggaran OPEX', berlaku_mulai: SP.addMonth(SP.periodeNow(), 1), hari_operasi: 30, pos: RabExcel.TEMPLAT }), 'Templat_Anggaran_OPEX.xlsx');
    });
  }


  // ---------------- Versi & impor ----------------
  function tabVersi(tb, L) {
    const tulis = bisaTulis(), sah = bisaSah();
    tb.innerHTML = `${tulis ? '<div class="d-flex gap-2 mb-3 flex-wrap"><button class="btn btn-hijau" data-imp><i class="fa-solid fa-file-import"></i> Impor dari Excel OPEX</button><button class="btn btn-abu" data-tplrab><i class="fa-solid fa-file-arrow-down"></i> Unduh Templat</button><button class="btn btn-biru" data-baru><i class="fa-solid fa-plus"></i> Buat Anggaran Kosong</button></div>' : ''}
      ${UI.callout('fa-route', 'Alur: <b>Impor / buat</b> → <b>Draft</b> (diperiksa Admin Keuangan) → <b>disahkan Pimpinan</b> (Aktif) → dipakai untuk realisasi & titik impas mulai bulan berlakunya. Bila kondisi lapangan berubah, buat <b>Revisi</b> yang berlaku mulai bulan tertentu — versi lama tetap dipakai untuk bulan-bulan sebelumnya.', 'biru')}
      ${UI.panel({ t: 'Versi Anggaran', i: 'fa-code-branch', p0: true, body: '<div data-t></div>' })}`;
    const tombol = (r) => [
      r.status === 'Draft' && sah ? UI.btnAct('sah', 'Sahkan', 'hijau', 'fa-stamp') : '',
      r.status === 'Draft' && tulis ? UI.btnAct('ubah', '', 'biru', 'fa-pen', 'Ubah info') : '',
      r.status !== 'Draft' && tulis ? UI.btnAct('rev', 'Revisi', 'biru', 'fa-code-branch') : '',
      r.status === 'Aktif' && sah ? UI.btnAct('arsip', '', 'abu', 'fa-box-archive', 'Arsipkan') : '',
      r.status !== 'Draft' && sah ? UI.btnAct('draft', '', 'oranye', 'fa-rotate-left', 'Kembalikan ke Draft') : '',
      r.status === 'Draft' && tulis ? UI.btnAct('hapus', '', 'merah', 'fa-trash', 'Hapus draft') : ''].join(' ');
    UI.table($('[data-t]', tb), { key: 'id_rab', rows: L.rows, search: false, size: 20, empty: 'Belum ada anggaran. Impor dari file Excel OPEX untuk memulai.',
      onClick: (r) => Router.go('anggaran', { id: r.id_rab, tab: 'rincian' }),
      cols: [{ k: 'nama', l: 'Nama', f: (v, r) => `<b>${esc(v)}</b>${r.berlaku_sekarang ? ' <span class="badge-s s-hijau">berlaku</span>' : ''}<div class="fs-11 muted">${esc(r.id_rab)}${r.sumber_file ? ' · ' + esc(r.sumber_file) : ''}</div>` },
        { k: 'berlaku_mulai', l: 'Berlaku', f: (v, r) => esc(fmt.per(v)) + (r.berlaku_sampai ? ' – ' + esc(fmt.per(r.berlaku_sampai)) : ' →') },
        { k: 'status', l: 'Status', t: 'badge' }, { k: 'jumlah_pos', l: 'Pos', t: 'n' }, { k: 'total_kas', l: 'OPEX kas/bln', t: 'rp' }, { k: 'modal', l: 'Modal kerja', t: 'rp' },
        { k: 'disahkan_oleh', l: 'Disahkan', f: (v, r) => (v ? esc(v) + `<div class="fs-11 muted">${esc(fmt.tglw(r.waktu_sah))}</div>` : '<span class="muted">—</span>') },
        { k: '_a', l: '', sort: false, f: (v, r) => `<span class="text-nowrap">${tombol(r)}</span>` }],
      onAct: async (act, r, btn) => {
        if (act === 'sah') return ubahStatus(r, 'aktifkan', btn);
        if (act === 'arsip') return ubahStatus(r, 'arsipkan', btn);
        if (act === 'draft') return ubahStatus(r, 'draft', btn);
        if (act === 'rev') return revisi(r);
        if (act === 'ubah') return formHeader(r);
        if (act === 'hapus') {
          if (!(await UI.confirm({ title: 'Hapus Draft', msg: `Hapus draft <b>${esc(r.nama)}</b> beserta ${r.jumlah_pos} posnya? Tindakan ini tidak bisa dibatalkan.`, ok: 'Hapus', danger: true }))) return;
          try { await UI.run(btn, () => API.call('rab.hapus', { id: r.id_rab }), 'Draft dihapus'); } catch (e) { return; }
          Router.go('anggaran', { tab: 'versi' });
        }
      } });
    tb.onclick = klikUmum;
  }
  function pratinjau(h, file) {
    const per = {};
    h.pos.forEach((p) => { per[p.kelompok] = per[p.kelompok] || { n: 0, t: 0 }; per[p.kelompok].n++; per[p.kelompok].t += p.nilai; });
    const cocok = h.total_excel === null || Math.abs(Math.round(h.total_kas) - Math.round(h.total_excel)) <= 1;
    const modal = per.M ? per.M.t : 0, nama = { A: 'Biaya SDM', B: 'Operasional lapangan', C: 'Sistem & pemeliharaan', D: 'Administrasi & keuangan', E: 'Cadangan tak terduga', F: 'Amortisasi CAPEX (non-kas)', M: 'Modal kerja & biaya awal' };
    return `<div class="fs-13 muted mb-2"><i class="fa-solid fa-file-excel text-hijau"></i> ${esc(file)} · lembar <b>${esc(h.lembar)}</b> · ${h.pos.length} pos terbaca</div>
      <div class="row g-2 mb-2"><div class="col-md-8"><label class="form-label">Nama anggaran</label><input class="form-control" data-h="nama" value="${esc(h.nama)}" maxlength="120"></div>
        <div class="col-md-4"><label class="form-label">Berlaku mulai <span class="req">*</span></label><input type="month" class="form-control" data-h="berlaku_mulai" value="${esc(h.berlaku_mulai)}"></div>
        <div class="col-6 col-md-3"><label class="form-label">Hari operasi/bln</label><input class="form-control" data-h="hari_operasi" value="${esc(inp(h.hari_operasi))}"></div>
        <div class="col-6 col-md-3"><label class="form-label">Kontribusi/trx (Rp)</label><input class="form-control" data-h="kontribusi_trx" value="${esc(inp(Math.round(h.kontribusi_trx * 100) / 100))}"></div>
        <div class="col-6 col-md-3"><label class="form-label">Asumsi trx/hari</label><input class="form-control" data-h="trx_hari_asumsi" value="${esc(inp(h.trx_hari_asumsi))}"></div>
        <div class="col-6 col-md-3"><label class="form-label">Kapasitas petak</label><input class="form-control" data-h="kapasitas_petak" value="${esc(inp(h.kapasitas_petak))}"></div></div>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Kelompok</th><th class="num">Pos</th><th class="num">Per bulan</th></tr></thead><tbody>
        ${Object.keys(per).sort((a, b) => 'ABCDEFM'.indexOf(a) - 'ABCDEFM'.indexOf(b)).map((k) => `<tr><td><b>${k}</b> · ${esc(h.kelompok[k] ? RabExcel.judul(h.kelompok[k]) : nama[k])}</td><td class="num">${per[k].n}</td><td class="num">${fmt.rp(Math.round(per[k].t))}${k === 'M' ? ' <span class="muted fs-12">(sekali)</span>' : ''}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>OPEX kas (A–E)</td><td></td><td class="num">${fmt.rp(Math.round(h.total_kas))}</td></tr></tfoot></table></div>
      ${h.total_excel !== null ? UI.callout(cocok ? 'fa-circle-check' : 'fa-triangle-exclamation', cocok ? `Total OPEX kas sama dengan total di Excel (${fmt.rp(Math.round(h.total_excel))}).` : `Total terbaca ${fmt.rp(Math.round(h.total_kas))} berbeda dengan total di Excel ${fmt.rp(Math.round(h.total_excel))}. Periksa baris yang mungkin tidak berkode A1–E9.`, cocok ? 'hijau' : 'oranye') : ''}
      ${h.modal_excel !== null && Math.abs(modal - h.modal_excel) > 1 ? UI.callout('fa-triangle-exclamation', `Modal kerja terbaca ${fmt.rp(modal)}, di Excel ${fmt.rp(h.modal_excel)}.`, 'oranye') : ''}
      ${h.peringatan.length ? UI.callout('fa-circle-exclamation', '<b>Catatan pembacaan:</b><ul class="mb-0 ps-3">' + h.peringatan.slice(0, 8).map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>', 'oranye') : ''}
      <details class="mt-2"><summary class="fs-13">Lihat ${h.pos.length} pos</summary><div class="tbl-wrap mt-2" style="max-height:260px;overflow:auto"><table class="tbl"><thead><tr><th>Kode</th><th>Uraian</th><th class="num">Volume</th><th class="num">Harga</th><th class="num">Nilai</th><th>Sifat</th></tr></thead><tbody>
        ${h.pos.map((p) => `<tr><td>${esc(p.kode)}</td><td>${esc(p.uraian)}</td><td class="num">${tVol(p)}</td><td class="num">${tHarga(p.harga_satuan)}</td><td class="num">${fmt.rp(Math.round(p.nilai))}</td><td>${esc(p.sifat)}</td></tr>`).join('')}</tbody></table></div></details>
      <div class="fs-12 muted mt-2">Kategori biaya tiap pos ditebak otomatis dari uraiannya (bisa diubah). Rumus antar-pos yang umum (lembur, BPJS, THR, kontinjensi) dipasang bila hasilnya sama dengan angka Excel.</div>`;
  }
  function imporDialog() {
    const m = UI.modal({ title: '<i class="fa-solid fa-file-import"></i> Impor Anggaran dari Excel', size: 'lg', static: true, body: `
      <p class="fs-13">Pilih file Excel OPEX. Aplikasi membaca lembar <b>OPEX Bulanan</b> (pos A–E, memo amortisasi F, modal kerja), bulan mulai & hari operasional dari lembar <b>Asumsi</b>, serta kontribusi per transaksi dari lembar <b>Proyeksi & BEP</b>. Hasilnya menjadi <b>Draft</b> yang bisa diperiksa sebelum disahkan.</p>
      <input type="file" class="form-control" accept=".xlsx,.xlsm,.xls" data-file><div class="fs-12 mt-1">Belum punya file? <a href="#" data-tplrab>Unduh templat Excel</a> · atau unduh Excel dari versi yang ada (tab Rincian Pos) untuk diubah.</div><div data-prev class="mt-3"></div>`,
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-hijau" data-ok disabled><i class="fa-solid fa-check"></i> Impor sebagai Draft</button>' });
    let hasil = null, file = '';
    m.$('[data-tplrab]').onclick = (e) => { e.preventDefault(); unduhTemplat(null); };
    m.$('[data-file]').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      file = f.name; hasil = null; m.$('[data-ok]').disabled = true;
      m.$('[data-prev]').innerHTML = '<div class="sk line" style="width:50%"></div><div class="sk box"></div>';
      try {
        if (f.size > 8 * 1024 * 1024) throw new Error('File terlalu besar (maks 8 MB).');
        const X = await Lib.xlsx();
        hasil = RabExcel.parse(X.read(await f.arrayBuffer(), { type: 'array', cellDates: true }), X);
        m.$('[data-prev]').innerHTML = pratinjau(hasil, file);
        m.$('[data-ok]').disabled = !hasil.pos.length;
      } catch (er) { m.$('[data-prev]').innerHTML = UI.callout('fa-circle-xmark', esc(er.message || String(er)), 'merah'); }
    };
    m.$('[data-ok]').onclick = async (e) => {
      if (!hasil) return;
      const g = (k) => (m.$('[data-h="' + k + '"]') || {}).value || '';
      if (!/^\d{4}-\d{2}$/.test(g('berlaku_mulai'))) return UI.toast('Isi bulan mulai berlaku', 'warn');
      let r;
      try {
        r = await UI.run(e.currentTarget, () => API.call('rab.impor', { nama: g('nama').trim() || hasil.nama, berlaku_mulai: g('berlaku_mulai'), hari_operasi: RabExcel.bil(g('hari_operasi')) || 30,
          kontribusi_trx: RabExcel.bil(g('kontribusi_trx')), trx_hari_asumsi: RabExcel.bil(g('trx_hari_asumsi')), kapasitas_petak: RabExcel.bil(g('kapasitas_petak')), sumber_file: file, pos: hasil.pos }, { timeout: 90000 }),
          (x) => x.pos.length + ' pos diimpor sebagai Draft');
      } catch (er) { return; }
      m.close();
      if (r.rumus_dipasang && r.rumus_dipasang.length) setTimeout(() => UI.toast('Rumus otomatis dipasang di pos ' + r.rumus_dipasang.join(', ')), 400);
      Router.go('anggaran', { id: r.rab.id_rab, tab: 'rincian' });
    };
  }

  // ---------------- Anggaran vs realisasi ----------------
  function tabRealisasi(tb, ctx) {
    const th = S.periode.slice(0, 4);
    API.swr('rab.realisasi', { tahun: th, periode: S.periode }, (d) => {
      if (!ctx.live()) return;
      const b = d.bulan, lbl = b.map((x) => BLN3[Number(x.periode.slice(5)) - 1]);
      const rows = b.filter((x) => !x.masa_depan && (x.id_rab || (x.realisasi && x.realisasi.kas))).map((x) => ({ periode: x.periode, anggaran: x.anggaran.kas, realisasi: x.realisasi.kas,
        selisih: x.realisasi.kas - x.anggaran.kas, serap: x.anggaran.kas ? Math.round(x.realisasi.kas * 1000 / x.anggaran.kas) / 10 : null, luar: x.realisasi.luar, hak: x.hak_pengelola,
        surplus: x.surplus, beruntun: x.defisit_beruntun, dasar: x.dasar, berjalan: x.berjalan }));
      const rc = d.rinci || { pos: [] };
      tb.innerHTML = `${d.berhak_evaluasi ? UI.callout('fa-triangle-exclamation', `<b>Defisit ${d.defisit_beruntun} bulan berturut-turut.</b> Porsi Pengelola tidak menutup biaya operasional — sesuai Pasal 6 ayat 5, Pengelola berhak mengajukan evaluasi kerja sama.`, 'merah', '<a class="btn btn-sm btn-merah" href="#/analisis?tab=bep">Draf surat evaluasi</a>')
          : d.defisit_beruntun ? UI.callout('fa-circle-exclamation', `Defisit ${d.defisit_beruntun} bulan berturut-turut. Hak evaluasi (Pasal 6 ayat 5) timbul bila defisit 3 bulan berturut-turut.`, 'oranye') : ''}
        ${!rows.length ? UI.callout('fa-circle-info', `Belum ada anggaran Aktif yang berlaku untuk bulan berjalan di ${th}. Sahkan anggaran di tab <a href="#/anggaran?tab=versi">Versi & Impor</a>.`, 'biru') : ''}
        ${UI.panel({ t: 'Anggaran vs Realisasi OPEX Kas ' + th, i: 'fa-chart-column', body: '<div style="height:280px"><canvas data-c></canvas></div>',
          foot: '<span>Realisasi = pengeluaran Disetujui/Dibayar tanpa CAPEX. Surplus/defisit = porsi Pengelola − biaya kas (memakai anggaran bila realisasi bulan itu belum dicatat).</span>' })}
        ${UI.panel({ t: 'Ringkasan per Bulan', i: 'fa-table', p0: true, body: '<div data-t></div>' })}
        ${UI.panel({ t: 'Rincian per Pos — ' + fmt.per(rc.periode), i: 'fa-list-check', p0: true, body: '<div data-r></div>',
          foot: rc.otomatis ? `<span>${rc.otomatis} pengeluaran dipetakan otomatis dari kategori biaya. Pilih <b>Pos Anggaran</b> di formulir pengeluaran agar pemetaannya tepat.</span>` : '' })}
        ${rc.luar ? UI.panel({ t: 'Pengeluaran di Luar Anggaran — ' + fmt.rp(rc.luar), i: 'fa-circle-question', c: 'oranye', p0: true, body: '<div data-l></div>' }) : ''}`;
      UI.chart($('[data-c]', tb), { type: 'bar', data: { labels: lbl, datasets: [
        { label: 'Anggaran kas', data: b.map((x) => (x.id_rab ? x.anggaran.kas : null)), backgroundColor: '#c9d6e0' },
        { label: 'Realisasi kas', data: b.map((x) => (x.masa_depan ? null : x.realisasi.kas)), backgroundColor: '#dd4b39' },
        { label: 'Porsi Pengelola', type: 'line', data: b.map((x) => (x.masa_depan ? null : x.hak_pengelola)), borderColor: '#00a65a', backgroundColor: '#00a65a', tension: 0.25 }] },
        options: { plugins: { tooltip: { callbacks: { label: (c) => c.dataset.label + ': ' + fmt.rp(c.raw) } } }, scales: { y: { ticks: { callback: UI.rpTick } } } } });
      UI.table($('[data-t]', tb), { key: 'periode', rows, search: false, size: 12, excel: 'Anggaran_vs_Realisasi_' + th, rowCls: (r) => (r.surplus !== null && r.surplus < 0 ? 'row-merah' : ''),
        cols: [{ k: 'periode', l: 'Periode', t: 'month' }, { k: 'anggaran', l: 'Anggaran', t: 'rp', sum: true }, { k: 'realisasi', l: 'Realisasi', t: 'rp', sum: true },
          { k: 'selisih', l: 'Selisih', t: 'rp', sum: true, f: (v) => `<span class="${v > 0 ? 'text-merah' : 'text-hijau'}">${fmt.rp(v)}</span>` },
          { k: 'serap', l: 'Serapan', f: (v) => (v === null ? '-' : fmt.pct(v, 1)), x: (v) => v },
          { k: 'hak', l: 'Porsi Pengelola', t: 'rp', sum: true },
          { k: 'surplus', l: 'Surplus/defisit', t: 'rp', f: (v, r) => (v === null ? (r.berjalan ? '<span class="muted fs-12">bulan berjalan</span>' : '<span class="muted">—</span>') : `<span class="${v < 0 ? 'text-merah fw-600' : 'text-hijau'}">${fmt.rp(v)}</span>${r.dasar === 'anggaran' ? ' <i class="fa-solid fa-circle-info muted" title="Realisasi belum dicatat — memakai anggaran"></i>' : ''}`) },
          { k: 'beruntun', l: 'Defisit beruntun', f: (v) => (v ? `<span class="badge-s s-${v >= 3 ? 'merah' : 'oranye'}">${v} bln</span>` : '<span class="muted">—</span>') }] });
      UI.table($('[data-r]', tb), { key: 'kode', rows: rc.pos, search: true, size: 30, excel: 'Realisasi_Pos_' + rc.periode, empty: 'Tidak ada anggaran Aktif untuk periode ini',
        rowCls: (r) => (r.anggaran && r.realisasi > r.anggaran ? 'row-merah' : ''),
        cols: [{ k: 'kode', l: 'Kode', f: (v) => `<b>${esc(v)}</b>` }, { k: 'uraian', l: 'Uraian' }, { k: 'anggaran', l: 'Anggaran', t: 'rp', sum: true }, { k: 'realisasi', l: 'Realisasi', t: 'rp', sum: true },
          { k: 'selisih', l: 'Selisih', t: 'rp', sum: true, f: (v) => `<span class="${v > 0 ? 'text-merah' : ''}">${fmt.rp(v)}</span>` },
          { k: 'serap', l: 'Serapan', sort: false, x: (v) => v, f: (v) => (v === null ? '<span class="muted">—</span>' : `<div class="d-flex align-items-center gap-2" style="min-width:120px"><div class="progress flex-fill" style="height:8px"><div class="progress-bar ${v > 100 ? 'bg-danger' : v >= 80 ? 'bg-warning' : 'bg-success'}" style="width:${Math.min(100, v)}%"></div></div><span class="fs-12">${fmt.pct(v, 0)}</span></div>`) }] });
      if (rc.luar) UI.table($('[data-l]', tb), { key: 'id', rows: rc.luar_list, search: false, size: 10, cols: [{ k: 'id', l: 'No.' }, { k: 'uraian', l: 'Uraian' }, { k: 'kode_kategori', l: 'Kategori' }, { k: 'nominal', l: 'Nominal', t: 'rp', sum: true }] });
    }, { onError: (e) => { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
  }

  // ---------------- Titik impas ----------------
  function tabBep(tb, id, ctx) {
    API.swr('rab.bep', { id }, (d) => {
      if (!ctx.live()) return;
      if (!d.rab) { tb.innerHTML = kosong(); tb.onclick = klikUmum; return; }
      const sekarang = d.aktual ? d.aktual.trx_hari : d.trx_hari_asumsi, pc = d.bep_kas_per_hari ? Math.round((sekarang || 0) * 100 / d.bep_kas_per_hari) : 0;
      tb.innerHTML = `${!d.kontribusi_per_trx ? UI.callout('fa-triangle-exclamation', 'Kontribusi bersih per transaksi belum diketahui. Isi di <b>Ubah info anggaran</b> (tab Rincian) atau tunggu data rekap bulan lalu.', 'oranye') : ''}
        <div class="row g-3"><div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(d.opex_kas), l: 'OPEX kas per bulan', sub: '+ amortisasi ' + fmt.rp(d.amortisasi), c: 'merah', i: 'fa-wallet' })}</div>
        <div class="col-md-6 col-xl-3">${UI.kpi({ v: fmt.rp(Math.round(d.kontribusi_per_trx)), l: 'Porsi Pengelola per transaksi', sub: d.sumber_kontribusi === 'aktual' ? 'Aktual ' + fmt.per(d.aktual.periode) : d.sumber_kontribusi === 'asumsi' ? 'Asumsi anggaran' : 'Belum ada', c: 'hijau', i: 'fa-ticket' })}</div>
        <div class="col-md-6 col-xl-3">${UI.kpi({ v: angka(d.bep_kas_per_hari, 1) + '<small>trx/hari</small>', l: 'Titik impas (menutup OPEX kas)', sub: 'Termasuk amortisasi: ' + angka(d.bep_total_per_hari, 1) + ' trx/hari', c: 'biru', i: 'fa-scale-balanced' })}</div>
        <div class="col-md-6 col-xl-3">${UI.kpi({ v: angka(sekarang, 1) + '<small>trx/hari</small>', l: 'Transaksi berbayar saat ini', sub: (d.aktual ? 'Aktual ' + fmt.per(d.aktual.periode) : 'Asumsi anggaran') + (d.bep_kas_per_hari ? ' · ' + pc + '% dari titik impas' : ''), c: pc >= 100 ? 'hijau' : 'oranye', i: 'fa-car' })}</div></div>
        ${UI.panel({ t: 'Posisi terhadap Titik Impas', i: 'fa-gauge', body: `<div class="progress mb-2" style="height:14px"><div class="progress-bar ${pc >= 100 ? 'bg-success' : pc >= 70 ? 'bg-warning' : 'bg-danger'}" style="width:${Math.min(100, pc)}%">${pc}%</div></div>
          <div class="fs-13">${d.bep_kas_per_hari ? `Perlu <b>${angka(d.bep_kas_per_hari, 1)}</b> transaksi berbayar per hari agar porsi Pengelola menutup OPEX kas${d.cakupan !== null ? `; bulan ${esc(fmt.per(d.aktual.periode))} porsi Pengelola menutup <b>${fmt.pct(d.cakupan, 1)}</b> OPEX kas` : ''}.` : ''}
          ${d.perputaran_perlu ? ` Dengan ${fmt.n(d.kapasitas_petak)} petak, itu setara <b>${angka(d.perputaran_perlu, 2)}</b> kendaraan berbayar per petak per hari — periksa apakah realistis.` : ''}</div>` })}
        ${UI.panel({ t: 'Sensitivitas Transaksi Berbayar per Hari', i: 'fa-chart-line', body: '<div style="height:260px"><canvas data-c></canvas></div>' })}
        ${UI.panel({ t: 'Tabel Sensitivitas', i: 'fa-table', p0: true, body: '<div data-t></div>', foot: `<span>Porsi Pengelola = transaksi/hari × ${fmt.rp(Math.round(d.kontribusi_per_trx))} × ${d.hari_operasi} hari.</span>` })}`;
      const s = d.sensitivitas;
      UI.chart($('[data-c]', tb), { type: 'line', data: { labels: s.map((x) => x.trx_hari), datasets: [
        { label: 'Porsi Pengelola', data: s.map((x) => x.bagian_pengelola), borderColor: '#00a65a', backgroundColor: '#00a65a', tension: 0.2 },
        { label: 'OPEX kas', data: s.map((x) => x.opex_kas), borderColor: '#dd4b39', backgroundColor: '#dd4b39', borderDash: [6, 4] },
        { label: 'OPEX + amortisasi', data: s.map((x) => x.opex_kas + d.amortisasi), borderColor: '#8a8a8a', backgroundColor: '#8a8a8a', borderDash: [2, 3] }] },
        options: { plugins: { tooltip: { callbacks: { title: (c) => c[0].label + ' trx/hari', label: (c) => c.dataset.label + ': ' + fmt.rp(c.raw) } } }, scales: { y: { ticks: { callback: UI.rpTick } }, x: { title: { display: true, text: 'Transaksi berbayar per hari' } } } } });
      UI.table($('[data-t]', tb), { key: 'trx_hari', rows: s, search: false, size: 20, excel: 'Sensitivitas_BEP', rowCls: (r) => (r.surplus < 0 ? 'row-merah' : ''),
        cols: [{ k: 'trx_hari', l: 'Trx berbayar/hari', t: 'n' }, { k: 'bagian_pengelola', l: 'Porsi Pengelola/bln', t: 'rp' }, { k: 'opex_kas', l: 'OPEX kas/bln', t: 'rp' },
          { k: 'surplus', l: 'Surplus (defisit) kas', t: 'rp', f: (v) => `<span class="${v < 0 ? 'text-merah' : 'text-hijau'} fw-600">${fmt.rp(v)}</span>` },
          { k: 'surplus_setelah_amortisasi', l: 'Setelah amortisasi', t: 'rp' }, { k: '_s', l: 'Status', sort: false, f: (v, r) => UI.badge(r.surplus >= 0 ? 'Impas / surplus' : 'Defisit', r.surplus >= 0 ? 'hijau' : 'merah') }] });
    }, { onError: (e) => { tb.innerHTML = UI.callout('fa-circle-xmark', esc(e.message), 'merah'); } });
  }
})(typeof window !== 'undefined' ? window : this);
