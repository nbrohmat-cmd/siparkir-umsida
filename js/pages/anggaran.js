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
  // =====================================================================
  //  KALKULATOR SDM — lembur (PP 35/2021), BPJS, THR, PPh 21 gross-up (PP 58/2023 & PMK 168/2023)
  //  Murni perhitungan, tanpa UI — dipakai juga oleh uji Node.
  // =====================================================================
  RabExcel.SDM = (function () {
    // Tarif efektif bulanan (Lampiran PP 58/2023): [batas atas penghasilan bruto sebulan, tarif %]
    const TER = {
      A: [[5400000, 0], [5650000, 0.25], [5950000, 0.5], [6300000, 0.75], [6750000, 1], [7500000, 1.25], [8550000, 1.5], [9650000, 1.75], [10050000, 2], [10350000, 2.25], [10700000, 2.5], [11050000, 3], [11600000, 3.5], [12500000, 4], [13750000, 5], [15100000, 6], [16950000, 7], [19750000, 8], [24150000, 9], [26450000, 10], [28000000, 11], [30050000, 12], [32400000, 13], [35400000, 14], [39100000, 15], [43850000, 16], [47800000, 17], [51400000, 18], [56300000, 19], [62200000, 20], [68600000, 21], [77500000, 22], [89000000, 23], [103000000, 24], [125000000, 25], [157000000, 26], [206000000, 27], [337000000, 28], [454000000, 29], [550000000, 30], [695000000, 31], [910000000, 32], [1400000000, 33], [Infinity, 34]],
      B: [[6200000, 0], [6500000, 0.25], [6850000, 0.5], [7300000, 0.75], [9200000, 1], [10750000, 1.5], [11250000, 2], [11600000, 2.5], [12600000, 3], [13600000, 4], [14950000, 5], [16400000, 6], [18450000, 7], [21850000, 8], [26000000, 9], [27700000, 10], [29350000, 11], [31450000, 12], [33950000, 13], [37100000, 14], [41100000, 15], [45800000, 16], [49500000, 17], [53800000, 18], [58500000, 19], [64000000, 20], [71000000, 21], [80000000, 22], [93000000, 23], [109000000, 24], [129000000, 25], [163000000, 26], [211000000, 27], [374000000, 28], [459000000, 29], [555000000, 30], [704000000, 31], [957000000, 32], [1405000000, 33], [Infinity, 34]],
      C: [[6600000, 0], [6950000, 0.25], [7350000, 0.5], [7800000, 0.75], [8850000, 1], [9800000, 1.25], [10950000, 1.5], [11200000, 1.75], [12050000, 2], [12950000, 3], [14150000, 4], [15550000, 5], [17050000, 6], [19500000, 7], [22700000, 8], [26600000, 9], [28100000, 10], [30100000, 11], [32600000, 12], [35400000, 13], [38900000, 14], [43000000, 15], [47400000, 16], [51200000, 17], [55800000, 18], [60400000, 19], [66700000, 20], [74500000, 21], [83200000, 22], [95600000, 23], [110000000, 24], [134000000, 25], [169000000, 26], [221000000, 27], [390000000, 28], [463000000, 29], [561000000, 30], [709000000, 31], [965000000, 32], [1419000000, 33], [Infinity, 34]]
    };
    const PTKP = { 'TK/0': 54000000, 'TK/1': 58500000, 'TK/2': 63000000, 'TK/3': 67500000, 'K/0': 58500000, 'K/1': 63000000, 'K/2': 67500000, 'K/3': 72000000 };
    const KAT = { 'TK/0': 'A', 'TK/1': 'A', 'K/0': 'A', 'TK/2': 'B', 'TK/3': 'B', 'K/1': 'B', 'K/2': 'B', 'K/3': 'C' };
    const P17 = [[60000000, 5], [250000000, 15], [500000000, 25], [5000000000, 30], [Infinity, 35]]; // UU HPP
    const kategori = (st) => KAT[st] || 'A';
    function terPct(bruto, st) { const t = TER[kategori(st)]; for (let k = 0; k < t.length; k++) if (bruto <= t[k][0]) return t[k][1]; return 34; }
    const potong = (bruto, pct) => Math.floor(Math.round(bruto * pct * 100) / 10000);
    /** Tunjangan PPh T sehingga T = TER(bruto + T) × (bruto + T) — barisan naik monoton, pasti berhenti */
    function grossTER(b, st) { let T = 0; for (let k = 0; k < 100; k++) { const t2 = potong(b + T, terPct(b + T, st)); if (t2 <= T) return T; T = t2; } return T; }
    function pasal17(pkp) { let sisa = pkp, bawah = 0, pajak = 0; for (let k = 0; k < P17.length && sisa > 0; k++) { const lap = Math.min(sisa, P17[k][0] - bawah); pajak += lap * P17[k][1] / 100; sisa -= lap; bawah = P17[k][0]; } return Math.floor(pajak); }
    /** Simulasi 12 bulan: Januari–November TER gross-up, Desember tarif Pasal 17 setahun (gross-up) */
    function setahun(bruto12, st, iuranSetahun) {
      const t = []; let sumT = 0, sumB = 0;
      for (let m = 0; m < 11; m++) { const T = grossTER(bruto12[m], st); t.push(T); sumT += T; sumB += bruto12[m]; }
      sumB += bruto12[11];
      const hitung = (T12) => {
        const bruto = sumB + sumT + T12, bj = Math.min(Math.floor(bruto * 5 / 100), 6000000), neto = bruto - bj - iuranSetahun;
        const pkp = Math.max(0, Math.floor((neto - PTKP[st]) / 1000) * 1000), pph = pasal17(pkp);
        return { bruto: bruto, biaya_jabatan: bj, iuran: iuranSetahun, neto: neto, ptkp: PTKP[st], pkp: pkp, pph: pph, des: pph - sumT };
      };
      let T12 = 0;
      for (let k = 0; k < 100; k++) { const t2 = Math.max(0, hitung(T12).des); if (t2 <= T12) break; T12 = t2; }
      const h = hitung(T12); t.push(T12);
      return { bulanan: t, total: sumT + T12, rinci: h, lebih_potong: Math.max(0, -h.des) };
    }
    /** Metode gross (PPh dipotong dari gaji): Januari–November TER atas bruto, Desember Pasal 17 setahun dikurangi yang sudah dipotong */
    function setahunGross(bruto12, st, iuranSetahun) {
      const t = []; let sumT = 0, sumB = 0;
      for (let m = 0; m < 11; m++) { const T = potong(bruto12[m], terPct(bruto12[m], st)); t.push(T); sumT += T; sumB += bruto12[m]; }
      sumB += bruto12[11];
      const bj = Math.min(Math.floor(sumB * 5 / 100), 6000000), neto = sumB - bj - iuranSetahun;
      const pkp = Math.max(0, Math.floor((neto - PTKP[st]) / 1000) * 1000), pph = pasal17(pkp), des = pph - sumT;
      t.push(Math.max(0, des)); // lebih potong (des < 0) dikembalikan ke pegawai di Desember → PPh setahun tetap = Pasal 17
      return { bulanan: t, total: pph, rinci: { bruto: sumB, biaya_jabatan: bj, iuran: iuranSetahun, neto: neto, ptkp: PTKP[st], pkp: pkp, pph: pph, des: des }, lebih_potong: Math.max(0, -des) };
    }
    /** Pengali upah lembur di hari kerja untuk 'ex' jam (jam pertama 1,5×, berikutnya 2×) */
    function kaliHK(ex) { let k = 0; for (let h = 1; h <= Math.ceil(ex); h++) k += Math.min(1, ex - (h - 1)) * (h === 1 ? 1.5 : 2); return k; }
    /** Pengali upah lembur untuk 'jam' jam kerja di hari istirahat mingguan / libur resmi */
    function kaliLibur(jam, sistem) { const n = sistem === '6' ? 7 : 8; let k = 0; for (let h = 1; h <= Math.ceil(jam); h++) k += Math.min(1, jam - (h - 1)) * (h <= n ? 2 : h === n + 1 ? 3 : 4); return k; }
    const DEF = {
      petugas: 2, pos: 1, jamLayanan: 24, hariOperasi: 7, jamShift: 12, sistem: '5', liburNasional: 17,
      gaji: 3000000, tunjTetap: 0, koordN: 1, koordTunj: 300000, makanShift: 0, umk: 5554949,
      ptkp: 'TK/0', metodePph: 'grossup', metodeLembur: 'pp35', flatHari: 25, flatJam: 8, flatDasar: 'pokok', thrKali: 1, bulanThr: 3, kesMinUmk: true, kesMaks: 12000000,
      jkk: 0.54, jkm: 0.3, jhtP: 3.7, jhtK: 2, jpP: 2, jpK: 1, kesP: 4, kesK: 1
    };
    const MPW = 52 / 12;
    function hitung(input) {
      const i = Object.assign({}, DEF, input || {});
      ['petugas', 'pos', 'jamLayanan', 'hariOperasi', 'jamShift', 'liburNasional', 'gaji', 'tunjTetap', 'koordN', 'koordTunj', 'makanShift', 'umk', 'thrKali', 'bulanThr', 'kesMaks', 'jkk', 'jkm', 'jhtP', 'jhtK', 'jpP', 'jpK', 'kesP', 'kesK', 'flatHari', 'flatJam']
        .forEach((k) => { i[k] = Math.max(0, Number(i[k]) || 0); });
      i.flatHari = i.flatHari || 25; i.flatJam = i.flatJam || 8;
      i.metodeLembur = i.metodeLembur === 'flat' ? 'flat' : 'pp35'; i.flatDasar = i.flatDasar === 'tetap' ? 'tetap' : 'pokok'; const flat = i.metodeLembur === 'flat';
      i.petugas = Math.max(1, Math.floor(i.petugas)); i.pos = Math.max(1, Math.floor(i.pos)); i.jamShift = Math.min(24, Math.max(1, i.jamShift));
      i.jamLayanan = Math.min(24, Math.max(1, i.jamLayanan)); i.hariOperasi = Math.min(7, Math.max(1, i.hariOperasi)); i.sistem = i.sistem === '6' ? '6' : '5';
      i.bulanThr = Math.min(12, Math.max(1, Math.floor(i.bulanThr) || 3)); if (!PTKP[i.ptkp]) i.ptkp = 'TK/0';
      i.metodePph = i.metodePph === 'gross' ? 'gross' : 'grossup'; const gross = i.metodePph === 'gross';
      const n = i.petugas, nK = Math.min(n, Math.floor(i.koordN));
      const shiftHari = Math.ceil(i.jamLayanan / i.jamShift) * i.pos, perluMinggu = shiftHari * i.hariOperasi, s = perluMinggu / n;
      const hk = i.sistem === '6' ? 6 : 5, jamNormal = i.sistem === '6' ? 7 : 8;
      const sHK = Math.min(s, hk), sIst = Math.max(0, s - hk), ex = Math.max(0, i.jamShift - jamNormal);
      const exMinggu = Math.max(0, sHK * Math.min(i.jamShift, jamNormal) - 40);
      const lemburHKMinggu = sHK * ex + exMinggu, lemburIstMinggu = sIst * i.jamShift;
      const shiftLiburBln = shiftHari * i.liburNasional / 12 / n;
      const kaliBln = (sHK * kaliHK(ex) + exMinggu * 2 + sIst * kaliLibur(i.jamShift, i.sistem)) * MPW + shiftLiburBln * kaliLibur(i.jamShift, i.sistem);
      const shiftBln = s * MPW, jamLemburBln = (lemburHKMinggu + lemburIstMinggu) * MPW + shiftLiburBln * i.jamShift;
      const orang = (tunjTetap) => {
        const upahTetap = i.gaji + tunjTetap, makan = Math.round(shiftBln * i.makanShift);
        const dasarLembur = makan > 0 && upahTetap < 0.75 * (upahTetap + makan) ? 0.75 * (upahTetap + makan) : upahTetap;
        const sejam = dasarLembur / 173, lembur35 = Math.round(kaliBln * sejam);
        // Opsi 2 (flat): tarif per jam = dasar gaji ÷ hari ÷ jam, setiap jam lembur 1× tanpa pengali
        const sejamFlat = (i.flatDasar === 'tetap' ? upahTetap : i.gaji) / i.flatHari / i.flatJam;
        const lembur = flat ? Math.round(jamLemburBln * sejamFlat) : lembur35, sejamLembur = flat ? sejamFlat : sejam;
        const pc = (x) => x / 100, kesDasar = Math.min(i.kesMaks || Infinity, i.kesMinUmk ? Math.max(upahTetap, i.umk) : upahTetap);
        const co = { jkk: Math.round(upahTetap * pc(i.jkk)), jkm: Math.round(upahTetap * pc(i.jkm)), jht: Math.round(upahTetap * pc(i.jhtP)), jp: Math.round(upahTetap * pc(i.jpP)), kes: Math.round(kesDasar * pc(i.kesP)) };
        const pg = { jht: Math.round(upahTetap * pc(i.jhtK)), jp: Math.round(upahTetap * pc(i.jpK)), kes: Math.round(kesDasar * pc(i.kesK)) };
        const thr = Math.round(i.thrKali * upahTetap);
        // Penghasilan bruto PPh 21: gaji, tunjangan, lembur, premi JKK/JKM/BPJS Kes yang dibayar pemberi kerja (JHT & JP perusahaan tidak termasuk)
        const brutoBln = upahTetap + makan + lembur + co.jkk + co.jkm + co.kes;
        const bruto12 = []; for (let m = 1; m <= 12; m++) bruto12.push(brutoBln + (m === i.bulanThr ? thr : 0));
        const pph = gross ? setahunGross(bruto12, i.ptkp, (pg.jht + pg.jp) * 12) : setahun(bruto12, i.ptkp, (pg.jht + pg.jp) * 12);
        const bpjsCo = co.jkk + co.jkm + co.jht + co.jp + co.kes;
        // gross-up: PPh jadi biaya perusahaan (tunjangan PPh); gross: PPh dipotong dari gaji, bukan biaya perusahaan
        const biaya = upahTetap + makan + lembur + bpjsCo + thr / 12 + (gross ? 0 : pph.total / 12);
        const pphBlnBiasa = gross ? potong(brutoBln, terPct(brutoBln, i.ptkp)) : grossTER(brutoBln, i.ptkp);
        return { upahTetap: upahTetap, makan: makan, dasarLembur: dasarLembur, sejam: sejam, sejamLembur: sejamLembur, lembur: lembur, lembur35: lembur35, co: co, pg: pg, bpjsCo: bpjsCo, thr: thr, brutoBln: brutoBln, bruto12: bruto12,
          pph: pph, pphBlnBiasa: pphBlnBiasa, terBlnBiasa: terPct(brutoBln + (gross ? 0 : pphBlnBiasa), i.ptkp), biaya: Math.round(biaya),
          potPph: gross ? Math.round(pph.total / 12) : 0,
          diterima: upahTetap + makan + lembur - pg.jht - pg.jp - pg.kes - (gross ? Math.round(pph.total / 12) : 0) };
      };
      const ptg = orang(i.tunjTetap), kd = nK > 0 ? orang(i.tunjTetap + i.koordTunj) : null;
      const jml = (f) => (n - nK) * f(ptg) + (kd ? nK * f(kd) : 0);
      const tim = { orang: n, koord: nK, gaji: n * (i.gaji + i.tunjTetap), tunjKoord: nK * i.koordTunj, makan: jml((o) => o.makan), lembur: jml((o) => o.lembur), lembur35: jml((o) => o.lembur35),
        bpjs: jml((o) => o.bpjsCo), bpjsKes: jml((o) => o.co.kes), bpjsTK: jml((o) => o.co.jkk + o.co.jkm + o.co.jht + o.co.jp), thrBln: Math.round(jml((o) => o.thr) / 12),
        pphTahun: jml((o) => o.pph.total), biaya: Math.round(jml((o) => o.biaya)) };
      tim.pphBln = Math.round(tim.pphTahun / 12); tim.pphDitanggung = gross ? 0 : tim.pphTahun;
      const jamMinggu = s * i.jamShift, lemburJamBln = jamLemburBln;
      const pr = [];
      if (s > 7) pr.push({ k: 'KURANG', t: 'Petugas tidak cukup: ' + n + ' orang harus menutup ' + perluMinggu + ' shift per minggu (lebih dari 1 shift per orang per hari). Minimal ' + Math.ceil(perluMinggu / 7) + ' orang.' });
      if (s > 6 && s <= 7) pr.push({ k: 'TANPA_LIBUR', t: 'Setiap petugas bekerja ' + nf1(s) + ' shift per minggu, tidak ada hari istirahat mingguan (wajib 1 hari per minggu, UU Ketenagakerjaan Pasal 79). Tambah petugas.' });
      if (ex > 4) pr.push({ k: 'HARIAN', t: 'Shift ' + i.jamShift + ' jam berarti lembur ' + ex + ' jam per hari kerja; batas PP 35/2021 paling lama 4 jam sehari.' });
      if (lemburHKMinggu > 18) pr.push({ k: 'MINGGUAN', t: 'Lembur di hari kerja ' + nf1(lemburHKMinggu) + ' jam per minggu per orang; batas PP 35/2021 paling lama 18 jam seminggu.' });
      if (sIst > 0) pr.push({ k: 'ISTIRAHAT', t: 'Setiap petugas bekerja ' + nf1(sIst) + ' shift per minggu di hari istirahat mingguannya, dibayar tarif lembur hari libur (2×–4×).', info: true });
      if (i.gaji + i.tunjTetap < i.umk) pr.push({ k: 'UMK', t: 'Gaji pokok + tunjangan tetap ' + rp0(i.gaji + i.tunjTetap) + ' di bawah UMK ' + rp0(i.umk) + '. Upah lembur tidak dihitung sebagai pemenuhan UMK; pengecualian hanya untuk usaha mikro & kecil berdasarkan kesepakatan tertulis (PP 36/2021 Pasal 36).' });
      return { input: i, shiftHari: shiftHari, perluMinggu: perluMinggu, shiftPerOrang: s, sHK: sHK, sIst: sIst, lemburPerShift: ex, lemburHKMinggu: lemburHKMinggu, lemburIstMinggu: lemburIstMinggu,
        shiftLiburBln: shiftLiburBln, jamMinggu: jamMinggu, lemburJamBln: lemburJamBln, kaliBln: kaliBln, shiftBln: shiftBln, ptg: ptg, kd: kd, tim: tim, peringatan: pr, flat: flat,
        patuh: !pr.some((x) => !x.info && x.k !== 'UMK'), kategori: kategori(i.ptkp), gross: gross };
    }
    function nf1(x) { return (Math.round(x * 10) / 10).toString().replace('.', ','); }
    function rp0(x) { return 'Rp' + Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
    /** Bandingkan beberapa pola: shift 8 & 12 jam, jumlah petugas dari minimum sampai +3 */
    function banding(input) {
      const out = [];
      [8, 12].forEach((js) => {
        const b = hitung(Object.assign({}, input, { jamShift: js })), min = Math.max(1, Math.ceil(b.perluMinggu / 7));
        for (let n = min; n <= min + 3; n++) {
          const h = hitung(Object.assign({}, input, { jamShift: js, petugas: n }));
          out.push({ jamShift: js, petugas: n, jamMinggu: h.jamMinggu, lemburMinggu: h.lemburHKMinggu + h.lemburIstMinggu, biaya: h.tim.biaya, pphTahun: h.tim.pphTahun, patuh: h.patuh, masalah: h.peringatan.filter((x) => !x.info && x.k !== 'UMK').length });
        }
      });
      return out.sort((a, b) => a.biaya - b.biaya);
    }
    return { TER: TER, PTKP: PTKP, terPct: terPct, grossTER: grossTER, pasal17: pasal17, setahun: setahun, setahunGross: setahunGross, kaliHK: kaliHK, kaliLibur: kaliLibur, hitung: hitung, banding: banding, DEF: DEF, kategori: kategori };
  })();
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
        { id: 'bep', t: 'Titik Impas', i: 'fa-scale-balanced' }, { id: 'modal', t: 'Modal Kerja', i: 'fa-coins' }, { id: 'sdm', t: 'Kalkulator SDM & PPh 21', i: 'fa-user-clock' }, { id: 'versi', t: 'Versi & Impor', i: 'fa-code-branch' }], tab) + `<div data-tb>${UI.skBox(2)}</div>`;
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
        if (tab === 'sdm') return tabSDM(tb, id, L, ctx);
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

  // ---------------- Kalkulator SDM, lembur & PPh 21 (gross-up) ----------------
  const SDM = RabExcel.SDM, LS_SDM = 'sp_kalksdm';
  const BLN_PJG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const F_SDM = [
    { g: 'Pola layanan', f: [['jamLayanan', 'Jam layanan berpetugas per hari', 'n'], ['pos', 'Pos jaga berpetugas bersamaan', 'n'], ['hariOperasi', 'Hari operasi per minggu', 'n'],
      ['jamShift', 'Jam kerja per shift', 'n'], ['sistem', 'Sistem waktu kerja', 's', [['5', '5 hari × 8 jam (40 jam/minggu)'], ['6', '6 hari × 7 jam (40 jam/minggu)']]],
      ['petugas', 'Jumlah petugas (termasuk koordinator)', 'n'], ['liburNasional', 'Hari libur nasional per tahun', 'n']] },
    { g: 'Metode upah lembur', f: [['metodeLembur', 'Metode lembur', 's', [['pp35', 'Opsi 1 — PP 35/2021 (1/173 × 1,5×–4×)'], ['flat', 'Opsi 2 — flat (gaji ÷ hari ÷ jam, tanpa pengali)']]],
      ['flatHari', 'Opsi 2: hari kerja per bulan', 'n'], ['flatJam', 'Opsi 2: jam kerja per hari', 'n'], ['flatDasar', 'Opsi 2: dasar gaji', 's', [['pokok', 'Gaji pokok saja'], ['tetap', 'Gaji pokok + tunjangan tetap']]]] },
    { g: 'Upah', f: [['gaji', 'Gaji pokok per orang', 'rp'], ['tunjTetap', 'Tunjangan tetap per orang', 'rp'], ['koordN', 'Jumlah koordinator lapangan', 'n'], ['koordTunj', 'Tunjangan koordinator per bulan', 'rp'],
      ['makanShift', 'Uang makan/transport per shift (tidak tetap)', 'rp'], ['umk', 'UMK Sidoarjo', 'rp']] },
    { g: 'PPh 21, THR & BPJS', f: [['metodePph', 'Metode PPh 21', 's', [['grossup', 'Gross-up — ditanggung perusahaan'], ['gross', 'Gross — dipotong dari gaji petugas']]], ['ptkp', 'Status PTKP petugas', 's', Object.keys(SDM.PTKP).map((k) => [k, k + ' — TER ' + SDM.kategori(k)])],
      ['bulanThr', 'THR dibayar bulan', 's', BLN_PJG.map((b, i) => [String(i + 1), b])], ['thrKali', 'THR (kali upah sebulan)', 'n'], ['kesMinUmk', 'Dasar BPJS Kesehatan minimal UMK', 'c']] },
    { g: 'Tarif BPJS (%)', tutup: true, f: [['jkk', 'JKK perusahaan', 'p'], ['jkm', 'JKM perusahaan', 'p'], ['jhtP', 'JHT perusahaan', 'p'], ['jhtK', 'JHT pegawai', 'p'], ['jpP', 'JP perusahaan', 'p'],
      ['jpK', 'JP pegawai', 'p'], ['kesP', 'Kesehatan perusahaan', 'p'], ['kesK', 'Kesehatan pegawai', 'p'], ['kesMaks', 'Batas dasar BPJS Kesehatan (Rp)', 'rp']] }
  ];
  const n1 = (x) => angka(x, 1);
  function tabSDM(tb, id, L, ctx) {
    // metode lembur bawaan mengikuti Pengaturan (LEMBUR_METODE) bila belum pernah dipilih di kalkulator
    const st0 = (S.boot && S.boot.set) || {}, awalSet = { metodeLembur: String(st0.LEMBUR_METODE || '1').charAt(0) === '2' ? 'flat' : 'pp35', flatHari: Number(st0.LEMBUR_FLAT_HARI) || 25, flatJam: Number(st0.LEMBUR_FLAT_JAM) || 8, flatDasar: /TUNJ/i.test(st0.LEMBUR_FLAT_DASAR || '') ? 'tetap' : 'pokok' };
    let v = Object.assign({}, SDM.DEF, awalSet, LS.get(LS_SDM, {})), d = null, h = null;
    if (!document.getElementById('css-sdm')) document.head.insertAdjacentHTML('beforeend', '<style id="css-sdm">.tbl .row-hijau td{background:#e8f5ec}.tbl .row-abu td{background:#f4f6f8}</style>');
    const r = L.rows.find((x) => x.id_rab === id);
    const fld = (k, l, t, ops) => {
      const val = v[k];
      if (t === 's') return `<label class="form-label fs-12 mb-0">${esc(l)}</label><select class="form-select form-select-sm mb-2" data-k="${k}">${ops.map((o) => `<option value="${esc(o[0])}" ${String(val) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
      if (t === 'c') return `<div class="form-check mb-2"><input class="form-check-input" type="checkbox" id="sdm-${k}" data-k="${k}" ${val ? 'checked' : ''}><label class="form-check-label fs-13" for="sdm-${k}">${esc(l)}</label></div>`;
      return `<label class="form-label fs-12 mb-0" for="sdm-${k}">${esc(l)}</label><input class="form-control form-control-sm mb-2" id="sdm-${k}" type="number" min="0" step="${t === 'rp' ? 1000 : t === 'p' ? 0.01 : 1}" data-k="${k}" value="${esc(val)}">`;
    };
    tb.innerHTML = `<div class="row g-3"><div class="col-xl-4"><div class="panel"><div class="panel-h"><i class="fa-solid fa-sliders"></i> Asumsi</div><div class="panel-b" data-form>
      ${F_SDM.map((g) => g.tutup ? `<details><summary class="fw-600 fs-13 mb-2">${esc(g.g)}</summary>${g.f.map((x) => fld(...x)).join('')}</details>` : `<div class="fw-600 fs-13 text-hijau mt-1 mb-1">${esc(g.g)}</div>${g.f.map((x) => fld(...x)).join('')}`).join('')}
      <div class="d-flex gap-2 flex-wrap mt-2"><button class="btn btn-sm btn-garis" data-ambil ${r ? '' : 'disabled'}><i class="fa-solid fa-download"></i> Ambil dari anggaran</button><button class="btn btn-sm btn-garis" data-reset><i class="fa-solid fa-rotate-left"></i> Atur ulang</button></div>
      </div></div></div><div class="col-xl-8" data-hasil></div></div>`;
    const form = $('[data-form]', tb), hasil = $('[data-hasil]', tb);
    const baca = () => $$('[data-k]', form).forEach((e) => { const k = e.dataset.k; v[k] = e.type === 'checkbox' ? e.checked : (e.tagName === 'SELECT' && !/^\d+$/.test(e.value) ? e.value : (e.tagName === 'SELECT' && k === 'sistem' ? e.value : Number(e.value))); });
    const isi = () => $$('[data-k]', form).forEach((e) => { const k = e.dataset.k; if (e.type === 'checkbox') e.checked = !!v[k]; else e.value = v[k]; });
    let kunci = '';
    const ulang = (paksa) => {
      const k = JSON.stringify(v) + '|' + (d && d.rab ? d.rab.id_rab + d.rab.status : '');
      if (!paksa && k === kunci) return; // 'change' setelah 'input' yang sama tidak menggambar ulang (klik tombol tidak hilang)
      h = SDM.hitung(v); v = Object.assign({}, h.input); LS.set(LS_SDM, v); hasil.innerHTML = htmlSDM(h, d, r); kunci = JSON.stringify(v) + '|' + (d && d.rab ? d.rab.id_rab + d.rab.status : '');
    };
    form.addEventListener('input', () => { baca(); ulang(); });
    form.addEventListener('change', () => { baca(); ulang(); });
    tb.onclick = async (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.matches('[data-reset]')) { v = Object.assign({}, SDM.DEF); isi(); ulang(true); }
      if (t.matches('[data-ambil]') && d) {
        const P = d.pos || [], a1 = P.find((x) => x.kode === 'A1'), a2 = P.find((x) => x.kode === 'A2');
        if (a1) { v.petugas = Math.max(1, Math.round(Number(a1.volume) || v.petugas)); v.gaji = Math.round(Number(a1.harga_satuan) || v.gaji); v.tunjTetap = 0; }
        if (a2) { v.koordN = Math.round(Number(a2.volume) || 0); v.koordTunj = Math.round(Number(a2.harga_satuan) || 0); }
        isi(); ulang(); UI.toast('Jumlah petugas, gaji & tunjangan koordinator diambil dari ' + d.rab.nama, 'ok');
      }
      if (t.matches('[data-pakai]')) { const [n, js] = t.dataset.pakai.split('|').map(Number); v.petugas = n; v.jamShift = js; isi(); ulang(); hasil.scrollIntoView({ behavior: 'smooth' }); }
      if (t.matches('[data-xls]')) await UI.run(t, () => unduhSDM(h));
      if (t.matches('[data-terap]') && d) terapkanSDM(h, d, () => { SP.Cache.drop('rab.'); Router.go('anggaran', { id: d.rab.id_rab, tab: 'rincian' }); });
    };
    ulang();
    if (r) API.swr('rab.get', { id: r.id_rab }, (x) => { if (!ctx.live()) return; d = x; ulang(true); }, { onError: () => {} });
  }
  function htmlSDM(h, d, r) {
    const i = h.input, p = h.ptg, k = h.kd, tim = h.tim;
    const bisa = d && d.rab && d.bisa_ubah && bisaTulis();
    const aksi = `<div class="d-flex gap-2 flex-wrap mb-2"><button class="btn btn-sm btn-garis" data-xls><i class="fa-solid fa-file-excel"></i> Unduh Excel</button>
      ${bisa ? `<button class="btn btn-sm btn-hijau" data-terap><i class="fa-solid fa-arrow-right-to-bracket"></i> Terapkan ke anggaran “${esc(d.rab.nama)}”</button>` : r ? `<span class="fs-12 muted align-self-center">Untuk menerapkan ke anggaran, pilih versi berstatus Draft (Admin Keuangan) atau Aktif (Pimpinan).</span>` : ''}</div>`;
    const kpi = `<div class="row g-3 mb-1"><div class="col-sm-6">${UI.kpi({ v: fmt.rp(tim.biaya), l: 'Biaya SDM Tim / Bulan', sub: tim.orang + ' petugas' + (tim.koord ? ' (' + tim.koord + ' koordinator)' : ''), c: 'biru', i: 'fa-people-group' })}</div>
      <div class="col-sm-6">${UI.kpi({ v: fmt.rp(p.lembur), l: 'Lembur per Petugas / Bulan', sub: n1(h.lemburJamBln) + ' jam lembur · ' + (h.flat ? 'Opsi 2 flat (PP 35: ' + fmt.rp(p.lembur35) + ')' : 'Opsi 1 PP 35/2021'), c: 'oranye', i: 'fa-user-clock' })}</div>
      <div class="col-sm-6">${UI.kpi(h.gross ? { v: fmt.rp(tim.pphTahun), l: 'PPh 21 Dipotong dari Gaji / Tahun', sub: 'Metode gross — bukan biaya perusahaan', c: 'aqua', i: 'fa-receipt' } : { v: fmt.rp(tim.pphTahun), l: 'PPh 21 Ditanggung / Tahun', sub: 'Tunjangan pajak (gross-up) seluruh tim', c: 'aqua', i: 'fa-receipt' })}</div>
      <div class="col-sm-6">${UI.kpi({ v: h.patuh ? 'Sesuai' : 'Melanggar', l: 'Jam Kerja (PP 35/2021)', sub: n1(h.jamMinggu) + ' jam kerja/orang/minggu', c: h.patuh ? 'hijau' : 'merah', i: h.patuh ? 'fa-circle-check' : 'fa-triangle-exclamation' })}</div></div>`;
    const warn = h.peringatan.map((x) => UI.callout(x.info ? 'fa-circle-info' : 'fa-triangle-exclamation', esc(x.t), x.info ? 'biru' : x.k === 'UMK' ? 'oranye' : 'merah')).join('');
    const baris = (l, a, b, cls) => `<tr class="${cls || ''}"><td>${l}</td><td class="num">${a}</td>${k ? `<td class="num">${b}</td>` : ''}</tr>`;
    const per = (o) => o;
    const rinci = `<table class="tbl"><thead><tr><th>Per orang per bulan</th><th class="num">Petugas</th>${k ? '<th class="num">Koordinator</th>' : ''}</tr></thead><tbody>
      ${baris('Gaji pokok + tunjangan tetap', fmt.rp(p.upahTetap), k && fmt.rp(k.upahTetap))}
      ${i.makanShift ? baris('Uang makan/transport (' + n1(h.shiftBln) + ' shift)', fmt.rp(p.makan), k && fmt.rp(k.makan)) : ''}
      ${baris('Upah lembur <span class="fs-11 muted">(' + (h.flat ? 'Opsi 2 flat: ' + n1(h.lemburJamBln) + ' jam × ' + fmt.rp(Math.round(p.sejamLembur)) + ' = ' + (i.flatDasar === 'tetap' ? 'gaji + tunjangan' : 'gaji pokok') + ' ÷ ' + i.flatHari + ' ÷ ' + i.flatJam : 'Opsi 1 PP 35/2021, upah sejam ' + fmt.rp(Math.round(p.sejam))) + ')</span>', fmt.rp(p.lembur), k && fmt.rp(k.lembur))}
      ${h.flat ? baris('<span class="fs-12 muted">Pembanding: lembur menurut PP 35/2021 (Opsi 1)</span>', '<span class="fs-12 muted">' + fmt.rp(p.lembur35) + '</span>', k && '<span class="fs-12 muted">' + fmt.rp(k.lembur35) + '</span>') : ''}
      ${baris('BPJS Ketenagakerjaan perusahaan <span class="fs-11 muted">(JKK, JKM, JHT, JP)</span>', fmt.rp(p.co.jkk + p.co.jkm + p.co.jht + p.co.jp), k && fmt.rp(k.co.jkk + k.co.jkm + k.co.jht + k.co.jp))}
      ${baris('BPJS Kesehatan perusahaan', fmt.rp(p.co.kes), k && fmt.rp(k.co.kes))}
      ${baris('Cadangan THR (1/12)', fmt.rp(Math.round(p.thr / 12)), k && fmt.rp(Math.round(k.thr / 12)))}
      ${h.gross ? '' : baris('Tunjangan PPh 21 gross-up <span class="fs-11 muted">(rata-rata, setahun ÷ 12)</span>', fmt.rp(Math.round(p.pph.total / 12)), k && fmt.rp(Math.round(k.pph.total / 12)))}
      ${baris('<b>Total biaya perusahaan</b>', '<b>' + fmt.rp(p.biaya) + '</b>', k && '<b>' + fmt.rp(k.biaya) + '</b>', 'row-abu')}
      ${baris('Potongan iuran pegawai <span class="fs-11 muted">(JHT, JP, Kesehatan)</span>', '−' + fmt.rp(p.pg.jht + p.pg.jp + p.pg.kes), k && '−' + fmt.rp(k.pg.jht + k.pg.jp + k.pg.kes))}
      ${h.gross ? baris('Potongan PPh 21 <span class="fs-11 muted">(rata-rata, setahun ÷ 12)</span>', '−' + fmt.rp(p.potPph), k && '−' + fmt.rp(k.potPph)) : ''}
      ${baris('<b>Diterima petugas</b> <span class="fs-11 muted">(' + (h.gross ? 'PPh dipotong dari gaji' : 'PPh ditanggung perusahaan, tidak memotong gaji') + ')</span>', '<b>' + fmt.rp(p.diterima) + '</b>', k && '<b>' + fmt.rp(k.diterima) + '</b>')}
      </tbody></table>`;
    const pola = `<table class="tbl"><tbody>
      <tr><td>Kebutuhan shift</td><td class="num">${h.shiftHari} shift/hari × ${i.hariOperasi} hari = <b>${h.perluMinggu}</b> shift/minggu</td></tr>
      <tr><td>Shift per petugas</td><td class="num"><b>${n1(h.shiftPerOrang)}</b>/minggu (${n1(h.sHK)} di hari kerja, ${n1(h.sIst)} di hari istirahat)</td></tr>
      <tr><td>Lembur di hari kerja</td><td class="num">${n1(h.lemburPerShift)} jam/shift · <b class="${h.lemburHKMinggu > 18 ? 'text-merah' : ''}">${n1(h.lemburHKMinggu)}</b> jam/minggu <span class="fs-11 muted">(batas 4/hari, 18/minggu)</span></td></tr>
      <tr><td>Kerja di hari istirahat mingguan</td><td class="num">${n1(h.lemburIstMinggu)} jam/minggu</td></tr>
      <tr><td>Shift di hari libur nasional</td><td class="num">${n1(h.shiftLiburBln)} shift/bulan</td></tr>
      <tr><td>Total jam lembur</td><td class="num"><b>${n1(h.lemburJamBln)}</b> jam/bulan per petugas</td></tr>
      <tr><td>Metode upah lembur</td><td class="num">${h.flat ? 'Opsi 2 — flat, setiap jam 1× ' + fmt.rp(Math.round(p.sejamLembur)) : 'Opsi 1 — PP 35/2021 (1,5×–4× upah sejam)'}</td></tr></tbody></table>`;
    const kat = h.kategori, s = p.pph.rinci, tb2 = (m) => (h.gross ? 0 : p.pph.bulanan[m]);
    const pph = `<table class="tbl"><thead><tr><th>Bulan</th><th class="num">Penghasilan bruto</th><th class="num">${h.gross ? 'PPh dipotong dari gaji' : 'Tunjangan PPh = PPh dipotong'}</th><th>Dasar</th></tr></thead><tbody>
      ${p.bruto12.map((b, m) => `<tr><td>${BLN_PJG[m]}${m + 1 === i.bulanThr ? ' <span class="fs-11 text-oranye">+THR</span>' : ''}</td><td class="num">${fmt.rp(b + tb2(m))}</td><td class="num">${fmt.rp(p.pph.bulanan[m])}</td><td class="fs-12">${m < 11 ? 'TER ' + kat + ' ' + angka(SDM.terPct(b + tb2(m), i.ptkp), 2) + '%' : 'Pasal 17 setahun'}</td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="4" class="fs-12">Setahun: bruto ${fmt.rp(s.bruto)} − biaya jabatan ${fmt.rp(s.biaya_jabatan)} − iuran JHT/JP pegawai ${fmt.rp(s.iuran)} = neto ${fmt.rp(s.neto)}; PTKP ${esc(i.ptkp)} ${fmt.rp(s.ptkp)}; PKP ${fmt.rp(s.pkp)}; <b>PPh 21 setahun ${fmt.rp(s.pph)}</b>${p.pph.lebih_potong ? '; lebih potong ' + fmt.rp(p.pph.lebih_potong) + ' dikembalikan di Desember' : ''}.</td></tr></tfoot></table>`;
    const bd = SDM.banding(i);
    const banding = `<table class="tbl"><thead><tr><th>Pola</th><th class="num">Jam kerja/orang/minggu</th><th class="num">Lembur/orang/minggu</th><th class="num">PPh 21 tim/tahun</th><th class="num">Biaya tim/bulan</th><th>Status</th><th></th></tr></thead><tbody>
      ${bd.map((x) => { const ini = x.petugas === i.petugas && x.jamShift === i.jamShift; return `<tr class="${ini ? 'row-hijau' : ''}"><td>${x.petugas} petugas × shift ${x.jamShift} jam${ini ? ' <b class="fs-11">(dipakai)</b>' : ''}</td><td class="num">${n1(x.jamMinggu)}</td><td class="num">${n1(x.lemburMinggu)}</td><td class="num">${fmt.rp(x.pphTahun)}</td><td class="num"><b>${fmt.rp(x.biaya)}</b></td><td>${x.patuh ? UI.badge('Sesuai', 'hijau') : UI.badge('Melanggar', 'merah')}</td><td>${ini ? '' : `<button class="btn btn-xs btn-garis" data-pakai="${x.petugas}|${x.jamShift}">Pakai</button>`}</td></tr>`; }).join('')}</tbody></table>`;
    return aksi + kpi + warn +
      `<div class="row g-3"><div class="col-lg-6">${UI.panel({ t: 'Pola kerja per petugas', i: 'fa-calendar-week', p0: true, body: pola })}</div><div class="col-lg-6">${UI.panel({ t: 'Biaya per orang per bulan', i: 'fa-money-bill-wave', p0: true, body: rinci })}</div></div>` +
      UI.panel({ t: 'Bandingkan pola (termurah di atas)', i: 'fa-table-list', p0: true, body: '<div class="tbl-wrap">' + banding + '</div>', foot: '<span>Semua pola memakai gaji, tunjangan, BPJS & PPh yang sama. Hari istirahat mingguan wajib 1 hari; kerja di hari istirahat dibayar tarif lembur hari libur.</span>' }) +
      UI.panel({ t: 'PPh 21 petugas setahun — ' + (h.gross ? 'metode gross (dipotong dari gaji)' : 'metode gross-up (ditanggung perusahaan)'), i: 'fa-receipt', p0: true, body: '<div class="tbl-wrap">' + pph + '</div>',
        foot: '<span>Januari–November memakai tarif efektif bulanan (PP 58/2023) atas bruto' + (h.gross ? '' : ' termasuk tunjangan PPh') + '; Desember dihitung ulang dengan tarif Pasal 17 setahun' + (h.gross ? ' dikurangi PPh yang sudah dipotong' : '') + '. Bruto memuat premi JKK, JKM & BPJS Kesehatan yang dibayar perusahaan. ' + (h.gross ? 'Pada metode gross, PPh dipotong dari gaji petugas sehingga tidak menambah biaya perusahaan. ' : '') + 'Ini perkiraan perencanaan; gaji aktual dihitung di modul penggajian.</span>' });
  }
  function posSDM(h, d) {
    const P = d.pos || [], i = h.input, dipakai = [];
    const cari = (k) => P.find((x) => x.kode === k) || {};
    const cariUr = (re) => P.find((x) => x.kelompok === 'A' && re.test(x.uraian || ''));
    const kodeBaru = () => { let n = 1; while (P.some((x) => x.kode === 'A' + n) || dipakai.indexOf('A' + n) > -1) n++; dipakai.push('A' + n); return 'A' + n; };
    const a1 = i.gaji + i.tunjTetap, h2 = a1 / 173 * 2;
    const L = [
      { kode: 'A1', uraian: cari('A1').uraian || 'Gaji pokok petugas parkir', satuan: 'orang', volume: i.petugas, harga_satuan: a1, rumus_volume: '', rumus_harga: '', kode_kategori: 'GAJ', keterangan: 'Kalkulator SDM: gaji pokok' + (i.tunjTetap ? ' + tunjangan tetap' : '') },
      { kode: 'A2', uraian: cari('A2').uraian || 'Tunjangan koordinator lapangan', satuan: 'orang', volume: h.tim.koord, harga_satuan: i.koordTunj, rumus_volume: '', rumus_harga: '', kode_kategori: 'GAJ', keterangan: 'Kalkulator SDM' },
      h.flat
        ? { kode: 'A3', uraian: cari('A3').uraian || 'Upah lembur', satuan: 'jam', volume: Math.round(h.tim.lembur / Math.round(h.ptg.sejamLembur) * 100) / 100, harga_satuan: Math.round(h.ptg.sejamLembur), rumus_volume: '', rumus_harga: '', kode_kategori: 'LMB',
          keterangan: 'Kalkulator SDM Opsi 2 flat: ' + n1(h.lemburJamBln) + ' jam lembur/orang/bulan × ' + fmt.rp(Math.round(h.ptg.sejamLembur)) + ' (' + (i.flatDasar === 'tetap' ? 'gaji + tunjangan' : 'gaji pokok') + ' ÷ ' + i.flatHari + ' ÷ ' + i.flatJam + '); menurut PP 35/2021 ' + fmt.rp(h.tim.lembur35) + '/bulan' }
        : { kode: 'A3', uraian: cari('A3').uraian || 'Upah lembur', satuan: 'jam', volume: Math.round(h.tim.lembur / h2 * 100) / 100, harga_satuan: 0, rumus_volume: '', rumus_harga: 'A1.harga / 173 * 2', kode_kategori: 'LMB',
          keterangan: 'Kalkulator SDM: ' + n1(h.lemburJamBln) + ' jam lembur/orang/bulan (hari kerja 1,5×–2×, hari istirahat & libur 2×–4×), dinyatakan setara jam × 2 upah sejam' },
      { kode: 'A4', uraian: cari('A4').uraian || 'BPJS Ketenagakerjaan porsi perusahaan', satuan: '% upah', volume: Math.round((i.jkk + i.jkm + i.jhtP + i.jpP) * 100) / 10000, harga_satuan: 0, rumus_volume: '', rumus_harga: 'A1.nilai + A2.nilai', kode_kategori: 'BPJ', keterangan: 'JKK ' + i.jkk + '% + JKM ' + i.jkm + '% + JHT ' + i.jhtP + '% + JP ' + i.jpP + '%' },
      { kode: 'A5', uraian: cari('A5').uraian || 'BPJS Kesehatan porsi perusahaan', satuan: 'orang', volume: 0, harga_satuan: h.ptg.co.kes, rumus_volume: 'A1.vol', rumus_harga: '', kode_kategori: 'BPJ', keterangan: i.kesP + '% × ' + (i.kesMinUmk ? 'maks(upah, UMK)' : 'upah') },
      { kode: 'A6', uraian: cari('A6').uraian || 'Cadangan THR (1/12 gaji)', satuan: 'bulan', volume: 1, harga_satuan: 0, rumus_volume: '', rumus_harga: i.thrKali === 1 ? '(A1.nilai + A2.nilai) / 12' : '(A1.nilai + A2.nilai) * ' + i.thrKali + ' / 12', kode_kategori: 'THR', keterangan: 'THR ' + i.thrKali + '× (gaji + tunjangan tetap & koordinator), dibayar ' + BLN_PJG[i.bulanThr - 1] },
    ];
    // gross-up: pos tunjangan PPh ditambah/diperbarui; gross: pos yang sudah ada dinolkan (PPh dipotong dari gaji, bukan biaya)
    const posPph = cariUr(/PPh\s*21/i);
    if (!h.gross) L.push({ kode: (posPph || {}).kode || kodeBaru(), uraian: 'Tunjangan PPh 21 ditanggung perusahaan (gross-up)', satuan: 'bulan', volume: 1, harga_satuan: h.tim.pphBln, rumus_volume: '', rumus_harga: '', kode_kategori: 'GAJ',
      keterangan: 'Kalkulator SDM: PPh 21 setahun ' + fmt.rp(h.tim.pphTahun) + ' ÷ 12; TER kategori ' + h.kategori + ' Jan–Nov, Pasal 17 Desember; status ' + i.ptkp });
    else if (posPph) L.push({ kode: posPph.kode, uraian: posPph.uraian, satuan: 'bulan', volume: 1, harga_satuan: 0, rumus_volume: '', rumus_harga: '', kode_kategori: 'GAJ',
      keterangan: 'Kalkulator SDM: metode gross — PPh 21 ' + fmt.rp(h.tim.pphTahun) + '/tahun dipotong dari gaji petugas, bukan biaya perusahaan' });
    if (i.makanShift > 0) L.push({ kode: (cariUr(/uang makan/i) || {}).kode || kodeBaru(), uraian: 'Uang makan/transport per shift', satuan: 'shift', volume: Math.round(h.shiftBln * i.petugas * 100) / 100, harga_satuan: i.makanShift, rumus_volume: '', rumus_harga: '', kode_kategori: 'GAJ', keterangan: 'Kalkulator SDM' });
    // perkiraan nilai baru untuk pratinjau
    const nA1 = i.petugas * a1, nA2 = h.tim.koord * i.koordTunj;
    const perk = { A1: nA1, A2: nA2, A3: h.tim.lembur, A4: Math.round((nA1 + nA2) * (i.jkk + i.jkm + i.jhtP + i.jpP) / 100), A5: i.petugas * h.ptg.co.kes, A6: Math.round((nA1 + nA2) * i.thrKali / 12) };
    L.forEach((x) => { x._baru = perk[x.kode] !== undefined ? perk[x.kode] : Math.round(x.volume * x.harga_satuan); x._lama = (P.find((q) => q.kode === x.kode) || {}).nilai; });
    return L;
  }
  function terapkanSDM(h, d, done) {
    const L = posSDM(h, d), tot = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);
    const m = UI.modal({ title: 'Terapkan ke anggaran ' + d.rab.nama, size: 'lg',
      body: `${UI.callout('fa-circle-info', 'Pos kelompok A berikut akan diperbarui (yang belum ada ditambahkan). Pos lain tidak diubah. Status anggaran tetap ' + esc(d.rab.status) + '.', 'biru')}
        <table class="tbl"><thead><tr><th>Kode</th><th>Uraian</th><th class="num">Nilai sekarang</th><th class="num">Nilai baru</th></tr></thead><tbody>
        ${L.map((x) => `<tr><td>${esc(x.kode)}</td><td>${esc(x.uraian)}<div class="fs-11 muted">${esc(x.keterangan)}</div></td><td class="num">${x._lama === undefined ? '<span class="muted">baru</span>' : fmt.rp(x._lama)}</td><td class="num"><b>${fmt.rp(x._baru)}</b></td></tr>`).join('')}
        </tbody><tfoot><tr><td></td><td><b>Jumlah</b></td><td class="num">${fmt.rp(tot(L.map((x) => x._lama)))}</td><td class="num"><b>${fmt.rp(tot(L.map((x) => x._baru)))}</b></td></tr></tfoot></table>`,
      foot: '<button class="btn btn-abu" data-x>Batal</button><button class="btn btn-hijau" data-ok><i class="fa-solid fa-check"></i> Terapkan</button>' });
    m.$('[data-ok]').onclick = async (e) => {
      const pos = L.map((x) => { const o = Object.assign({}, x); delete o._baru; delete o._lama; return o; });
      try { await UI.run(e.currentTarget, () => API.call('rab.terapkanSDM', { id_rab: d.rab.id_rab, pos: pos, catatan: h.input.petugas + ' petugas × shift ' + h.input.jamShift + ' jam · PPh 21 ' + (h.gross ? 'gross' : 'gross-up') }), 'Anggaran diperbarui dari Kalkulator SDM'); m.close(); done(); } catch (er) { }
    };
  }
  async function unduhSDM(h) {
    const X = await Lib.xlsx(), i = h.input, p = h.ptg, wb = X.utils.book_new();
    const a = [['KALKULATOR SDM, LEMBUR & PPh 21 (' + (h.gross ? 'GROSS — DIPOTONG DARI GAJI' : 'GROSS-UP — DITANGGUNG PERUSAHAAN') + ')'], [], ['ASUMSI']];
    F_SDM.forEach((g) => g.f.forEach((f) => a.push([f[1], typeof i[f[0]] === 'boolean' ? (i[f[0]] ? 'Ya' : 'Tidak') : i[f[0]]])));
    a.push([], ['POLA KERJA'], ['Shift per minggu (kebutuhan)', h.perluMinggu], ['Shift per petugas per minggu', h.shiftPerOrang], ['Lembur hari kerja (jam/minggu)', h.lemburHKMinggu], ['Kerja di hari istirahat (jam/minggu)', h.lemburIstMinggu],
      ['Shift libur nasional (per bulan)', h.shiftLiburBln], ['Total jam lembur per petugas per bulan', h.lemburJamBln], ['Kepatuhan PP 35/2021', h.patuh ? 'Sesuai' : 'Melanggar'],
      ['Metode upah lembur', h.flat ? 'Opsi 2 — flat' : 'Opsi 1 — PP 35/2021'], ['Tarif lembur per jam (petugas)', Math.round(h.ptg.sejamLembur)], ['Lembur per petugas menurut PP 35/2021', h.ptg.lembur35]);
    h.peringatan.forEach((x) => a.push(['Catatan', x.t]));
    a.push([], ['BIAYA PER ORANG PER BULAN', 'Petugas', 'Koordinator']);
    const k = h.kd || {}, kk = (f) => (h.kd ? f(h.kd) : '');
    [['Gaji pokok + tunjangan tetap', (o) => o.upahTetap], ['Uang makan/transport', (o) => o.makan], ['Upah lembur', (o) => o.lembur], ['BPJS TK perusahaan', (o) => o.co.jkk + o.co.jkm + o.co.jht + o.co.jp],
      ['BPJS Kesehatan perusahaan', (o) => o.co.kes], ['Cadangan THR', (o) => Math.round(o.thr / 12)], ['Tunjangan PPh 21 (rata-rata)', (o) => (h.gross ? 0 : Math.round(o.pph.total / 12))], ['Total biaya perusahaan', (o) => o.biaya],
      ['Potongan iuran pegawai', (o) => -(o.pg.jht + o.pg.jp + o.pg.kes)], ['Potongan PPh 21 (rata-rata)', (o) => -o.potPph], ['Diterima petugas', (o) => o.diterima]].forEach((r) => a.push([r[0], r[1](p), kk(r[1])]));
    a.push([], ['TIM PER BULAN'], ['Jumlah petugas', h.tim.orang], ['Biaya SDM tim per bulan', h.tim.biaya], [h.gross ? 'PPh 21 dipotong dari gaji per tahun' : 'PPh 21 ditanggung per tahun', h.tim.pphTahun]);
    const tb2 = (m) => (h.gross ? 0 : p.pph.bulanan[m]);
    a.push([], ['PPh 21 PETUGAS SETAHUN', 'Penghasilan bruto', h.gross ? 'PPh dipotong dari gaji' : 'Tunjangan PPh = PPh dipotong', 'Dasar']);
    p.bruto12.forEach((b, m) => a.push([BLN_PJG[m], b + tb2(m), p.pph.bulanan[m], m < 11 ? 'TER ' + h.kategori + ' ' + SDM.terPct(b + tb2(m), i.ptkp) + '%' : 'Pasal 17 setahun']));
    const s = p.pph.rinci; a.push(['Setahun', s.bruto, s.pph, 'neto ' + s.neto + '; PTKP ' + s.ptkp + '; PKP ' + s.pkp]);
    a.push([], ['BANDINGKAN POLA', 'Jam kerja/orang/minggu', 'Lembur/orang/minggu', 'PPh 21 tim/tahun', 'Biaya tim/bulan', 'Status']);
    SDM.banding(i).forEach((x) => a.push([x.petugas + ' petugas × shift ' + x.jamShift + ' jam', x.jamMinggu, x.lemburMinggu, x.pphTahun, x.biaya, x.patuh ? 'Sesuai' : 'Melanggar']));
    const ws = X.utils.aoa_to_sheet(a); ws['!cols'] = [{ wch: 46 }, { wch: 20 }, { wch: 24 }, { wch: 22 }, { wch: 18 }, { wch: 12 }];
    X.utils.book_append_sheet(wb, ws, 'Kalkulator SDM'); X.writeFile(wb, 'Kalkulator_SDM_' + i.petugas + 'org_shift' + i.jamShift + 'jam_' + (h.gross ? 'gross' : 'grossup') + '.xlsx');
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
