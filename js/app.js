import * as c from './core.js';
import * as db from './db.js';

const { fmtRM, parseSen, dayKey } = c;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]);
const uid = () => Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), x => x.toString(16).padStart(2, '0')).join('');
const rm = sen => (sen / 100).toFixed(2);
const today = () => dayKey(Date.now());
const tarikh = k => c.parseDay(k).toLocaleDateString('ms-MY', { weekday: 'long', day: 'numeric', month: 'long' });
const pendek = ts => new Date(ts).toLocaleDateString('ms-MY', { day: 'numeric', month: 'short', year: 'numeric' });
const jam = ts => new Date(ts).toLocaleTimeString('ms-MY', { hour: 'numeric', minute: '2-digit' });
const vname = v => [v.size, v.color].filter(Boolean).join(' · ');
const CARA = ['Tunai', 'QR', 'Transfer'];
const SAIZ = ['S', 'M', 'L', 'XL', 'XXL', 'Free size'];
const KATEGORI = ['Plastik & bungkus', 'Pos', 'Sewa', 'Iklan', 'Petrol', 'Makan', 'Gaji', c.PEMBEKAL, 'Lain-lain'];

let S = { baju: [], rekod: [], tetapan: {} };
let cart = null, form = null, tally = null, q = '';
let lap = { kind: 'hari', day: today() }, duitDay = today();
let busy = false, installEvt = null;

const baju = id => S.baju.find(p => p.id === id);
const jualable = () => S.baju.filter(p => !p.archived).sort((a, b) => a.name.localeCompare(b.name));
const vars = p => p.variants.filter(v => !v.hidden);
const jumlah = (p, st) => vars(p).reduce((n, v) => n + (st.get(v.id) || 0), 0);
const go = h => { location.hash = h; };

/* ---------- simpan ---------- */
async function commit(writes, msg) {
  if (busy) return false;
  busy = true;
  try {
    await db.save(writes);
    for (const [s, v] of writes) {
      if (s === 'tetapan') { S.tetapan[v.id] = v.value; continue; }
      const i = S[s].findIndex(x => x.id === v.id);
      if (i < 0) S[s].push(v); else S[s][i] = v;
    }
    if (msg) toast(msg);
    return true;
  } catch (e) {
    console.error(e); toast('Tak berjaya simpan. Semak ruang simpanan phone, kemudian cuba lagi.');
    return false;
  } finally { busy = false; }
}
const rekod = (type, o) => ({ id: uid(), type, ts: Date.now(), items: [], amount: 0, note: '', ...o });
const tsFor = day => day === today() ? Date.now() : c.parseDay(day).getTime() + 12 * 36e5;
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); }
function ask(text, ok) {
  const d = $('#dlg');
  d.innerHTML = `<p>${esc(text)}</p><div><button value="0">Tak jadi</button><button class="pri" value="1">${esc(ok)}</button></div>`;
  d.showModal();
  return new Promise(res => {
    d.returnValue = '';
    d.querySelectorAll('button').forEach(b => b.onclick = () => d.close(b.value));
    d.onclose = () => res(d.returnValue === '1');
  });
}

/* ---------- bahagian kecil ---------- */
const pic = p => p?.photo ? `<img class="pic" src="${esc(p.photo)}" alt="">` : `<span class="pic" aria-hidden="true">${esc((p?.name || '?')[0].toUpperCase())}</span>`;
const chips = (act, list, cur) => `<div class="chips">${list.map(x => `<button type="button" data-act="${act}" data-v="${esc(x)}" aria-pressed="${Array.isArray(cur) ? cur.includes(x) : cur === x}">${esc(x)}</button>`).join('')}</div>`;
const tajukRekod = r => r.type === 'belanja' || r.type === 'duitmasuk' ? (r.category || c.JENIS[r.type]) : c.JENIS[r.type];
function rowRekod(r) {
  const f = c.flow(r), n = r.items.reduce((a, i) => a + (i.qty || 0), 0);
  const info = [jam(r.ts), n ? n + ' helai' : '', r.method && f ? r.method : '', r.note, r.voidedAt ? 'Dibatalkan' : ''].filter(Boolean).join(' · ');
  return `<li><a class="row ${r.voidedAt ? 'void' : ''}" href="#/rekod/${esc(r.id)}"><span class="g">${esc(tajukRekod(r))}<small>${esc(info)}</small></span>${f ? `<span class="num ${f > 0 ? 'masuk' : 'keluar'}">${f > 0 ? '+' : ''}${fmtRM(f)}</span>` : ''}</a></li>`;
}
const listRekod = (list, kosong) => list.length ? `<ul class="list">${list.sort((a, b) => b.ts - a.ts).map(rowRekod).join('')}</ul>` : `<p class="empty">${kosong}</p>`;
const padaHari = day => { const [a, b] = c.range('hari', day); return S.rekod.filter(r => r.ts >= a && r.ts < b); };
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function tips() {
  if (!standalone()) {
    const ios = /iphone|ipad/i.test(navigator.userAgent);
    return `<div class="note"><p><b>Pasang di phone dulu sebelum key in data.</b></p>${installEvt ? '<button class="pri" data-act="install">Pasang app</button>' : ios ? 'Dalam Safari, tekan Kongsi, kemudian “Add to Home Screen”. Lepas tu buka app dari ikon di skrin phone.' : 'Dalam Chrome, buka menu ⋮, kemudian “Install app” atau “Add to Home screen”.'}</div>`;
  }
  const last = S.tetapan.backup || Math.min(...S.rekod.map(r => r.ts));
  if (S.rekod.length && Date.now() - last > 7 * 864e5) return `<p class="note">Dah lebih seminggu tak backup. <a href="#/lagi">Buat backup sekarang</a></p>`;
  return '';
}

/* ---------- skrin ---------- */
const V = {};
V[''] = () => {
  const [a, b] = c.range('hari', today()), s = c.summary(S.rekod, a, b), k = c.cash(S.rekod, a, b), st = c.stockMap(S.rekod);
  const low = jualable().flatMap(p => vars(p).filter(v => (st.get(v.id) || 0) <= p.low).map(v => ({ p, v, n: st.get(v.id) || 0 })));
  const kira = padaHari(today()).some(r => r.type === 'kiraan' && !r.voidedAt);
  return { title: S.tetapan.kedai || 'MY STORE', tab: 0, html: `${tips()}
  <p class="dim">${tarikh(today())}</p>
  <section class="tag"><div>Jualan hari ini</div><div class="big">${fmtRM(s.jualan)}</div>
  <dl><div><dt>Terjual</dt><dd>${s.helai} helai</dd></div><div><dt>Stok masuk</dt><dd>${s.masukHelai} helai</dd></div><div><dt>Baki duit</dt><dd>${fmtRM(k.baki)}</dd></div></dl></section>
  ${S.baju.length ? `<div class="acts"><a class="btn pri" href="#/jual">Jual</a><a class="btn" href="#/masuk">Stok masuk</a><a class="btn" href="#/belanja">Belanja</a><a class="btn" style="grid-column:1/-1" href="#/tutup">${kira ? 'Tutup hari: dah kira ✓' : 'Tutup hari: kira stok'}</a></div>`
      : `<p>Mula dengan tambah baju yang awak jual dan berapa helai ada sekarang.</p><a class="btn pri wide" href="#/baju-baru">Tambah baju pertama</a>`}
  ${low.length ? `<h2>Stok tinggal sikit</h2><ul class="list">${low.slice(0, 8).map(x => `<li><a class="row" href="#/baju/${esc(x.p.id)}"><span class="g">${esc(x.p.name)}<small>${esc(vname(x.v))}</small></span><span class="num ${x.n <= 0 ? 'keluar' : ''}">${x.n <= 0 ? (x.n < 0 ? x.n : 'Habis') : x.n + ' helai'}</span></a></li>`).join('')}</ul>${low.length > 8 ? `<p class="dim">Dan ${low.length - 8} lagi di Stok.</p>` : ''}` : ''}
  <h2>Rekod hari ini</h2>${listRekod(padaHari(today()), 'Belum ada rekod hari ini.')}` };
};
const cari = `<input type="search" data-in="q" placeholder="Cari baju" aria-label="Cari baju">`;
V.stok = () => {
  const st = c.stockMap(S.rekod), all = jualable(), off = S.baju.filter(p => p.archived);
  const kos = all.reduce((n, p) => n + Math.max(0, jumlah(p, st)) * p.cost, 0);
  return { title: 'Stok', tab: 1, html: `<div class="two"><a class="btn pri" href="#/baju-baru">Tambah baju</a><a class="btn" href="#/masuk">Stok masuk</a></div>
  ${all.length ? `<p style="margin-top:16px">${all.reduce((n, p) => n + jumlah(p, st), 0)} helai dalam stok, nilai kos ${fmtRM(kos)}</p>${cari}
  <ul class="list" style="margin-top:12px">${all.map(p => `<li data-nama="${esc(p.name.toLowerCase())}"><a class="row" href="#/baju/${esc(p.id)}">${pic(p)}<span class="g">${esc(p.name)}<small>${fmtRM(p.price)}</small></span><span class="num">${jumlah(p, st)} helai</span></a></li>`).join('')}</ul>` : '<p class="empty">Belum ada baju. Tambah yang pertama.</p>'}
  ${off.length ? `<details><summary>Baju yang dah tak dijual (${off.length})</summary><ul class="list">${off.map(p => `<li><a class="row" href="#/baju/${esc(p.id)}">${pic(p)}<span class="g">${esc(p.name)}</span></a></li>`).join('')}</ul></details>` : ''}` };
};
V.baju = id => {
  const p = baju(id); if (!p) return hilang();
  const st = c.stockMap(S.rekod), hist = S.rekod.filter(r => r.items.some(i => i.pid === id));
  return { title: p.name, back: 1, html: `<div class="row" style="padding:0 0 12px">${pic(p)}<span class="g">Jual ${fmtRM(p.price)}<small>Kos ${fmtRM(p.cost)}, untung ${fmtRM(p.price - p.cost)} sehelai</small></span></div>
  <ul class="list">${vars(p).map(v => `<li class="row"><span class="g">${esc(vname(v))}</span><span class="num">${st.get(v.id) || 0} helai</span></li>`).join('')}</ul>
  <div class="two" style="margin-top:12px"><a class="btn" href="#/baju-ubah/${esc(id)}">Ubah</a><button data-act="arkib">${p.archived ? 'Jual semula' : 'Berhenti jual'}</button></div>
  <h2>Sejarah</h2>${listRekod(hist, 'Belum ada rekod.')}` };
};
V['baju-baru'] = () => { if (form?.id !== null) form = { id: null, name: '', cost: '', price: '', low: '2', sizes: [], colors: '', extra: '', qty: {}, drop: [], photo: '' }; return borang('Tambah baju'); };
V['baju-ubah'] = id => {
  const p = baju(id); if (!p) return hilang();
  if (form?.id !== id) form = { id, name: p.name, cost: rm(p.cost), price: rm(p.price), low: String(p.low), sizes: [], colors: '', extra: '', qty: {}, drop: [], photo: p.photo || '' };
  return borang('Ubah baju');
};
const kunci = (s, w) => (s + '|' + w).toLowerCase();
const pecah = s => [...new Map(s.split(/[,،\n]/).map(x => x.trim()).filter(Boolean).map(x => [x.toLowerCase(), x])).values()];
function kombo() { // varian baru daripada pilihan saiz × warna
  const old = form.id ? vars(baju(form.id)).map(v => kunci(v.size, v.color)) : [];
  const ss = pecah([...form.sizes, form.extra].join(',')), ww = pecah(form.colors);
  if (!ss.length && !ww.length) return form.id ? [] : [{ size: 'Free size', color: '' }];
  return (ss.length ? ss : ['Free size']).flatMap(size => (ww.length ? ww : ['']).map(color => ({ size, color })))
    .filter(v => !old.includes(kunci(v.size, v.color)) && !form.drop.includes(kunci(v.size, v.color)));
}
const komboHtml = () => kombo().map(v => { const k = kunci(v.size, v.color); return `<li class="row"><span class="g">${esc(vname(v))}</span><input class="qty" inputmode="numeric" data-qty="${esc(k)}" value="${esc(form.qty[k] || '')}" placeholder="0" aria-label="Bilangan ${esc(vname(v))}"><button data-act="buang" data-v="${esc(k)}" aria-label="Buang ${esc(vname(v))}">✕</button></li>`; }).join('');
function borang(title) {
  const f = form, st = c.stockMap(S.rekod), p = f.id && baju(f.id);
  return { title, back: 1, bar: `<button class="pri wide" data-act="simpan-baju">Simpan</button>`, html: `
  <label for="nm">Nama baju</label><input id="nm" data-f="name" value="${esc(f.name)}" placeholder="Contoh: Kurung Mawar" maxlength="80">
  <div class="two"><div><label for="ks">Kos sehelai (RM)</label><input id="ks" data-f="cost" inputmode="decimal" value="${esc(f.cost)}" placeholder="0.00"></div><div><label for="hg">Harga jual (RM)</label><input id="hg" data-f="price" inputmode="decimal" value="${esc(f.price)}" placeholder="0.00"></div></div>
  <label for="gb">Gambar (tak wajib)</label><div class="row" style="padding:0">${pic(f)}<input id="gb" type="file" accept="image/*" data-file="photo"></div>
  ${p ? `<span class="lbl">Saiz dan warna sekarang</span><ul class="list">${vars(p).map(v => `<li class="row"><span class="g">${esc(vname(v))}<small>${st.get(v.id) || 0} helai</small></span>${st.get(v.id) ? '' : `<button data-act="sorok" data-v="${esc(v.id)}" aria-label="Buang ${esc(vname(v))}">✕</button>`}</li>`).join('')}</ul><h2>Tambah saiz atau warna</h2>` : ''}
  <span class="lbl">Saiz</span>${chips('saiz', SAIZ, f.sizes)}
  <label for="sz">Saiz lain</label><input id="sz" data-f="extra" value="${esc(f.extra)}" placeholder="Contoh: 38, 40, 42">
  <label for="wr">Warna (tak wajib)</label><input id="wr" data-f="colors" value="${esc(f.colors)}" placeholder="Contoh: Hitam, Merah">
  <span class="lbl">Berapa helai ada sekarang</span><ul class="list" id="kombo">${komboHtml()}</ul>
  <label for="lw">Beri amaran bila tinggal (helai)</label><input id="lw" data-f="low" inputmode="numeric" value="${esc(f.low)}">` };
}

/* jual & stok masuk berkongsi satu aliran: pilih, kemudian semak */
const baruCart = mode => ({ mode, items: [], disc: '', method: 'Tunai', paid: true, note: '', day: today(), open: null });
const cartQty = () => cart.items.reduce((n, i) => n + i.qty, 0);
const cartSum = () => cart.items.reduce((n, i) => n + (parseSen(i.unit) || 0) * i.qty, 0);
function pilih(mode) {
  if (cart?.mode !== mode) cart = baruCart(mode);
  const st = c.stockMap(S.rekod), jual = mode === 'jual', n = cartQty();
  return { title: jual ? 'Jual' : 'Stok masuk', back: 1, bar: n ? `<a class="btn pri wide" href="#/${mode}-semak">${n} helai · ${fmtRM(cartSum())} · Seterusnya</a>` : '', html: !jualable().length ? '<p class="empty">Belum ada baju.</p><a class="btn pri wide" href="#/baju-baru">Tambah baju</a>' : `
  <p class="dim">Tekan baju, kemudian tekan saiz. Setiap tekan tambah 1 helai.</p>${cari}
  <ul class="list" style="margin-top:12px">${jualable().map(p => `<li data-nama="${esc(p.name.toLowerCase())}"><button class="row" data-act="buka" data-v="${esc(p.id)}" aria-expanded="${cart.open === p.id}">${pic(p)}<span class="g">${esc(p.name)}<small>${fmtRM(jual ? p.price : p.cost)}</small></span><span class="num">${jumlah(p, st)} helai</span></button>
  ${cart.open === p.id ? `<div class="chips pick">${vars(p).map(v => { const x = cart.items.find(i => i.vid === v.id)?.qty; return `<button data-act="tambah" data-v="${esc(v.id)}" aria-pressed="${!!x}">${esc(vname(v))}${x ? ' × ' + x : ''} <small>ada ${st.get(v.id) || 0}</small></button>`; }).join('')}</div>` : ''}</li>`).join('')}</ul>
  ${jual ? '' : '<p style="margin-top:12px"><a class="btn wide" href="#/baju-baru">Baju ni belum ada dalam senarai</a></p>'}` };
}
V.jual = () => pilih('jual'); V.masuk = () => pilih('masuk');
function cartTotal() {
  const sum = cartSum(), d = cart.disc.trim() ? parseSen(cart.disc) : 0;
  return { sum, d, tot: sum - (d || 0) };
}
function semak(mode) {
  if (cart?.mode !== mode || !cart.items.length) return { title: 'Semak', back: 1, html: '<p class="empty">Belum pilih baju.</p>' };
  const jual = mode === 'jual';
  return { title: jual ? 'Semak jualan' : 'Semak stok masuk', back: 1, bar: `<button class="pri wide" data-act="simpan-cart"></button>`, html: `
  <ul class="list">${cart.items.map((i, n) => `<li class="line"><div class="row"><span class="g">${esc(i.name)}<small>${esc(i.vname)}</small></span><span class="step"><button data-act="kurang" data-v="${n}" aria-label="Kurang satu">−</button><b>${i.qty}</b><button data-act="lagi1" data-v="${n}" aria-label="Tambah satu">+</button></span></div>
  <div class="two"><div><label for="u${n}">${jual ? 'Harga' : 'Kos'} sehelai (RM)</label><input id="u${n}" data-unit="${n}" inputmode="decimal" value="${esc(i.unit)}"></div></div></li>`).join('')}</ul>
  ${jual ? `<label for="ds">Diskaun (RM)</label><input id="ds" data-c="disc" inputmode="decimal" value="${esc(cart.disc)}" placeholder="0.00">` : `<span class="lbl">Dah bayar pembekal?</span>${chips('bayar', ['Dah bayar', 'Belum'], cart.paid ? 'Dah bayar' : 'Belum')}${cart.paid ? '' : `<p class="dim" style="margin-top:8px">Bila dah bayar nanti, rekod di Belanja dan pilih “${c.PEMBEKAL}”.</p>`}`}
  ${jual || cart.paid ? `<span class="lbl">Cara bayaran</span>${chips('cara', CARA, cart.method)}` : ''}
  <label for="th">Tarikh</label><input id="th" type="date" data-c="day" value="${cart.day}" max="${today()}">
  <label for="nt">Nota (tak wajib)</label><input id="nt" data-c="note" value="${esc(cart.note)}" maxlength="200">` };
}
V['jual-semak'] = () => semak('jual'); V['masuk-semak'] = () => semak('masuk');
function butangCart() { const b = $('[data-act=simpan-cart]'); if (b) b.textContent = `${cart.mode === 'jual' ? 'Simpan jualan' : 'Simpan stok masuk'} · ${fmtRM(cartTotal().tot)}`; }

function duitForm(type) {
  const keluar = type === 'belanja';
  if (form?.duit !== type) form = { duit: type, amt: '', cat: keluar ? 'Plastik & bungkus' : 'Modal', method: 'Tunai', note: '', day: today() };
  return { title: keluar ? 'Belanja' : 'Duit masuk lain', back: 1, bar: '<button class="pri wide" data-act="simpan-duit">Simpan</button>', html: `
  <label for="am">Jumlah (RM)</label><input id="am" data-f="amt" inputmode="decimal" value="${esc(form.amt)}" placeholder="0.00" style="font-size:1.6rem">
  <span class="lbl">Untuk apa</span>${chips('kat', keluar ? KATEGORI : ['Modal', 'Lain-lain'], form.cat)}
  <span class="lbl">Cara bayaran</span>${chips('dcara', CARA, form.method)}
  <label for="dt">Tarikh</label><input id="dt" type="date" data-f="day" value="${form.day}" max="${today()}">
  <label for="dn">Nota (tak wajib)</label><input id="dn" data-f="note" value="${esc(form.note)}" maxlength="200">` };
}
V.belanja = () => duitForm('belanja'); V['duit-masuk'] = () => duitForm('duitmasuk');

const bulatan = (act, label, next) => `<div class="bul"><button data-act="${act}" data-v="-1" aria-label="Sebelum">‹</button><b>${label}</b><button data-act="${act}" data-v="1" aria-label="Selepas" ${next ? '' : 'disabled style="opacity:.35"'}>›</button></div>`;
V.duit = () => {
  const [a, b] = c.range('hari', duitDay), k = c.cash(S.rekod, a, b), all = c.cash(S.rekod);
  return { title: 'Duit', tab: 2, html: `<div class="two" style="margin-bottom:16px"><a class="btn" href="#/duit-masuk">+ Duit masuk</a><a class="btn" href="#/belanja">− Belanja</a></div>
  ${bulatan('duit-hari', tarikh(duitDay), duitDay < today())}
  <dl class="sum"><dt>Duit masuk</dt><dd class="masuk">${fmtRM(k.masuk)}</dd><dt>Duit keluar</dt><dd class="keluar">${fmtRM(k.keluar)}</dd><dt class="tot">Baki hari ini</dt><dd class="tot">${fmtRM(k.baki)}</dd></dl>
  ${Object.keys(k.byMethod).length ? `<h2>Ikut cara bayaran</h2><dl class="sum">${Object.entries(k.byMethod).map(([m, x]) => `<dt>${esc(m)}</dt><dd>${fmtRM(x.masuk - x.keluar)}</dd>`).join('')}</dl>` : ''}
  <p class="dim" style="margin-top:12px">Baki keseluruhan sejak mula guna app: <b>${fmtRM(all.baki)}</b></p>
  <h2>Rekod</h2>${listRekod(padaHari(duitDay).filter(c.flow), 'Tiada duit keluar masuk pada hari ini.')}` };
};
const lapLabel = () => { const [a, b] = c.range(lap.kind, lap.day); return lap.kind === 'hari' ? tarikh(lap.day) : lap.kind === 'bulan' ? new Date(a).toLocaleDateString('ms-MY', { month: 'long', year: 'numeric' }) : `${pendek(a)} – ${pendek(b - 1)}`; };
V.laporan = () => {
  const [a, b] = c.range(lap.kind, lap.day), s = c.summary(S.rekod, a, b), NM = { hari: 'Hari', minggu: 'Minggu', bulan: 'Bulan' };
  return { title: 'Laporan', tab: 3, html: `<div class="chips" style="margin-bottom:12px">${Object.keys(NM).map(k => `<button data-act="lap" data-v="${k}" aria-pressed="${k === lap.kind}">${NM[k]}</button>`).join('')}</div>
  ${bulatan('lap-alih', lapLabel(), b <= Date.now())}
  <dl class="sum"><dt>Jualan</dt><dd>${fmtRM(s.jualan)}</dd><dt>Kos baju yang terjual</dt><dd>${fmtRM(-s.kos)}</dd><dt class="tot">Untung kasar</dt><dd class="tot">${fmtRM(s.untungKasar)}</dd><dt>Belanja lain</dt><dd>${fmtRM(-s.belanja)}</dd><dt class="tot">Untung bersih</dt><dd class="tot">${fmtRM(s.untungBersih)}</dd></dl>
  <h2>Stok</h2><dl class="sum"><dt>Terjual</dt><dd>${s.helai} helai</dd><dt>Masuk</dt><dd>${s.masukHelai} helai</dd><dt>Kurang masa kira stok</dt><dd class="${s.kurang ? 'keluar' : ''}">${s.kurang} helai</dd><dt>Lebih masa kira stok</dt><dd>${s.lebih} helai</dd></dl>
  <h2>Paling laku</h2>${s.top.length ? `<ul class="list">${s.top.slice(0, 10).map(x => `<li class="row">${pic(baju(x.pid) || x)}<span class="g">${esc(x.name)}</span><span class="num">${x.qty} helai</span></li>`).join('')}</ul>` : '<p class="empty">Belum ada jualan dalam tempoh ini.</p>'}
  <h2>Muat turun untuk Excel</h2><div class="two"><button data-act="csv-rekod">Rekod tempoh ini</button><button data-act="csv-stok">Stok sekarang</button></div>` };
};
V.tutup = () => {
  if (tally?.day !== today()) tally = { day: today(), v: {} };
  const mv = c.dayMoves(S.rekod, today()), ps = S.baju.filter(p => !p.archived || p.variants.some(v => mv.get(v.id)?.expected));
  return { title: 'Tutup hari', back: 1, bar: ps.length ? '<button class="pri wide" data-act="simpan-kira"></button>' : '', html: ps.length ? `
  <p>Kira baju yang betul-betul ada, kemudian masukkan jumlahnya. Biar kosong kalau tak kira.</p>
  <button class="wide" data-act="semua-betul">Isi semua ikut rekod</button>
  ${ps.map(p => `<h2>${esc(p.name)}</h2><ul class="list count">${p.variants.filter(v => !v.hidden || mv.get(v.id)?.expected).map(v => {
    const m = mv.get(v.id) || { open: 0, in: 0, sold: 0, laras: 0, expected: 0 };
    return `<li class="row"><span class="g"><b>${esc(vname(v))}</b>: patut ada ${m.expected}<div class="calc">Pagi ${m.open} + masuk ${m.in} − jual ${m.sold}${m.laras ? ` ${m.laras > 0 ? '+' : '−'} laras ${Math.abs(m.laras)}` : ''}</div><div class="diff" data-diff="${esc(v.id)}"></div></span><input class="qty" inputmode="numeric" data-kira="${esc(v.id)}" data-exp="${m.expected}" value="${esc(tally.v[v.id] ?? '')}" aria-label="Kiraan sebenar ${esc(p.name + ' ' + vname(v))}"></li>`; }).join('')}</ul>`).join('')}` : '<p class="empty">Belum ada baju untuk dikira.</p>' };
};
const bil = s => /^\d{1,6}$/.test(String(s).trim()) ? Number(s) : null;
function kiraDiff() {
  let n = 0, beza = 0;
  document.querySelectorAll('[data-kira]').forEach(i => {
    const x = bil(i.value), d = $(`[data-diff="${CSS.escape(i.dataset.kira)}"]`), e = +i.dataset.exp;
    if (x !== null) { n++; if (x !== e) beza++; }
    d.textContent = i.value.trim() === '' ? '' : x === null ? 'Masukkan nombor bulat' : x === e ? 'Betul' : x < e ? `Kurang ${e - x}` : `Lebih ${x - e}`;
    d.className = 'diff ' + (x === e ? 'masuk' : 'keluar');
  });
  const b = $('[data-act=simpan-kira]'); if (b) b.textContent = n ? `Simpan kiraan · ${beza ? beza + ' tak sama' : 'semua betul'}` : 'Simpan kiraan';
}
V.rekod = id => {
  const r = S.rekod.find(x => x.id === id); if (!r) return hilang();
  const f = c.flow(r);
  return { title: tajukRekod(r), back: 1, html: `${r.voidedAt ? `<p class="note">Dibatalkan pada ${pendek(r.voidedAt)}, ${jam(r.voidedAt)}. Rekod ni tak dikira lagi.</p>` : ''}
  <p class="dim">${pendek(r.ts)}, ${jam(r.ts)}${f && r.method ? ' · ' + esc(r.method) : ''}${r.type === 'masuk' && !r.paid ? ' · Belum bayar masa direkod' : ''}</p>
  ${r.items.length ? `<ul class="list">${r.items.map(i => `<li class="row"><span class="g">${esc(i.name)}<small>${esc(i.vname)}</small></span><span class="num">${r.type === 'kiraan' ? `${i.expected} → ${i.counted}` : `${i.qty} × ${fmtRM(r.type === 'jual' ? i.price : i.cost)}`}</span></li>`).join('')}</ul>${r.type === 'kiraan' ? '<p class="dim">Patut ada → kiraan sebenar</p>' : ''}` : ''}
  ${r.amount ? `<dl class="sum" style="margin-top:12px">${r.disc ? `<dt>Diskaun</dt><dd>${fmtRM(-r.disc)}</dd>` : ''}<dt class="tot">Jumlah</dt><dd class="tot">${fmtRM(r.amount)}</dd></dl>` : ''}
  ${r.note ? `<p style="margin-top:12px">Nota: ${esc(r.note)}</p>` : ''}
  ${r.voidedAt ? '' : '<button class="wide danger" style="margin-top:20px" data-act="batal">Batalkan rekod ini</button>'}` };
};
V.lagi = () => ({ title: 'Lagi', tab: 4, html: `
  <label for="kd">Nama kedai</label><input id="kd" data-set="kedai" value="${esc(S.tetapan.kedai)}" placeholder="MY STORE" maxlength="40"><p class="dim" style="margin-top:6px">Nama ni keluar di skrin utama.</p>
  <h2>Backup</h2><p>Semua data duduk dalam phone ni sahaja. Kalau phone hilang atau app dibuang, data hilang sekali. Simpan backup di Google Drive, Files atau WhatsApp sendiri seminggu sekali.</p>
  <p class="dim">Backup terakhir: ${S.tetapan.backup ? pendek(S.tetapan.backup) + ', ' + jam(S.tetapan.backup) : 'belum pernah'}</p>
  <button class="pri wide" data-act="backup">Buat backup</button>
  <label for="rs">Pulihkan dari fail backup</label><input id="rs" type="file" accept=".json,application/json" data-file="pulih">
  ${standalone() ? '' : tips()}` });
const hilang = () => ({ title: 'Tak jumpa', back: 1, html: '<p class="empty">Rekod ini tak dijumpai.</p>' });

const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const TABS = [['', 'Hari Ini', '<path d="M12 3l7 6v11H5V9z"/><circle cx="12" cy="9.5" r="1.2"/>'], ['stok', 'Stok', '<path d="M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 01-8 0z"/>'], ['duit', 'Duit', '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/>'], ['laporan', 'Laporan', '<path d="M5 20V11M12 20V4M19 20v-6"/>'], ['lagi', 'Lagi', '<path d="M4 7h16M4 12h16M4 17h16"/>']];

let lastHash = null;
const route = () => { const [, n = '', id] = location.hash.split('/'); return [n, id && decodeURIComponent(id)]; };
function render() {
  const [n, id] = route(), same = lastHash === location.hash, y = scrollY;
  if (!same) q = '';
  if (!['baju-baru', 'baju-ubah', 'belanja', 'duit-masuk'].includes(n)) form = null;
  const v = (V[n] || hilang)(id);
  $('#top').innerHTML = (v.back ? '<button class="back" data-act="back" aria-label="Kembali">←</button>' : '') + `<h1>${esc(v.title)}</h1>`;
  $('#main').innerHTML = v.html;
  $('#bar').innerHTML = v.bar || ''; $('#bar').className = v.back ? 'low' : '';
  $('#nav').hidden = !!v.back;
  $('#nav').innerHTML = TABS.map((t, i) => `<a href="#/${t[0]}" ${v.tab === i ? 'aria-current="page"' : ''}>${ic(t[2])}${t[1]}</a>`).join('');
  butangCart(); if (n === 'tutup') kiraDiff();
  const s = $('[data-in=q]'); if (s) { s.value = q; tapis(); }
  scrollTo(0, same ? y : 0); lastHash = location.hash;
}
const tapis = () => document.querySelectorAll('[data-nama]').forEach(li => { li.hidden = !li.dataset.nama.includes(q.trim().toLowerCase()); });

/* ---------- tindakan ---------- */
const toggle = (a, x) => a.includes(x) ? a.filter(y => y !== x) : [...a, x];
const fail = (sel, m) => { toast(m); $(sel)?.focus(); };
const A = {
  back: () => history.length > 1 ? history.back() : go('/'),
  async install() { const e = installEvt; installEvt = null; await e?.prompt(); render(); },
  saiz(v) { form.sizes = toggle(form.sizes, v); render(); },
  buang(v) { form.drop.push(v); if (!kombo().length && !form.id) { form.drop.pop(); toast('Perlu sekurang-kurangnya satu saiz.'); } render(); },
  async sorok(v) {
    const p = baju(form.id);
    if (vars(p).length < 2) return toast('Perlu sekurang-kurangnya satu saiz.');
    if (await commit([['baju', { ...p, variants: p.variants.map(x => x.id === v ? { ...x, hidden: true } : x) }]])) render();
  },
  async 'simpan-baju'() {
    const f = form, name = f.name.trim(), cost = parseSen(f.cost), price = parseSen(f.price), low = bil(f.low);
    if (!name) return fail('#nm', 'Masukkan nama baju.');
    if (cost === null) return fail('#ks', 'Masukkan kos, contoh 25.00.');
    if (price === null) return fail('#hg', 'Masukkan harga jual, contoh 59.90.');
    if (low === null) return fail('#lw', 'Amaran stok mesti nombor bulat.');
    const baru = kombo(), qty = baru.map(v => f.qty[kunci(v.size, v.color)]?.trim() ? bil(f.qty[kunci(v.size, v.color)]) : 0);
    if (qty.includes(null)) return toast('Bilangan helai mesti nombor bulat.');
    const old = f.id && baju(f.id), id = f.id || uid();
    const vs = baru.map(v => ({ id: uid(), ...v }));
    const p = { ...(old || { id }), name, cost, price, low, photo: f.photo, variants: [...(old ? old.variants : []), ...vs] };
    const items = vs.map((v, i) => ({ pid: id, vid: v.id, name, vname: vname(v), qty: qty[i], cost })).filter(i => i.qty);
    const w = [['baju', p]]; if (items.length) w.push(['rekod', rekod('awal', { items })]);
    if (await commit(w, 'Baju disimpan')) { form = null; f.id ? history.back() : location.replace('#/baju/' + id); }
  },
  async arkib() {
    const p = baju(route()[1]);
    if (!p.archived && !await ask(`Berhenti jual ${p.name}? Baju ni tak keluar lagi di Jual, tapi semua sejarahnya kekal.`, 'Berhenti jual')) return;
    if (await commit([['baju', { ...p, archived: !p.archived }]])) render();
  },
  buka(v) { cart.open = cart.open === v ? null : v; render(); },
  tambah(vid) {
    const p = baju(cart.open), v = p.variants.find(x => x.id === vid), x = cart.items.find(i => i.vid === vid);
    if (x) x.qty++; else cart.items.push({ pid: p.id, vid, name: p.name, vname: vname(v), qty: 1, unit: rm(cart.mode === 'jual' ? p.price : p.cost) });
    render();
  },
  lagi1(n) { cart.items[n].qty++; render(); },
  kurang(n) { if (!--cart.items[n].qty) cart.items.splice(n, 1); render(); },
  bayar(v) { cart.paid = v === 'Dah bayar'; render(); },
  cara(v) { cart.method = v; render(); },
  async 'simpan-cart'() {
    const k = cart, jual = k.mode === 'jual', bad = k.items.findIndex(i => parseSen(i.unit) === null), t = cartTotal();
    if (bad >= 0) return fail('#u' + bad, 'Masukkan harga yang betul, contoh 59.90.');
    if (t.d === null) return fail('#ds', 'Masukkan diskaun yang betul, contoh 5.00.');
    if (t.tot < 0) return fail('#ds', 'Diskaun lebih besar daripada jumlah.');
    if (!k.day || k.day > today()) return fail('#th', 'Pilih tarikh hari ini atau sebelumnya.');
    if (jual) {
      const st = c.stockMap(S.rekod), over = k.items.filter(i => i.qty > (st.get(i.vid) || 0));
      if (over.length && !await ask('Jualan ni lebih daripada stok dalam rekod:\n' + over.map(i => `${i.name} ${i.vname}: ada ${st.get(i.vid) || 0}, jual ${i.qty}`).join('\n'), 'Simpan juga')) return;
    }
    const items = k.items.map(({ unit, ...i }) => jual ? { ...i, price: parseSen(unit), cost: baju(i.pid).cost } : { ...i, cost: parseSen(unit) });
    const w = [['rekod', rekod(k.mode, { ts: tsFor(k.day), items, amount: t.tot, disc: t.d, method: k.method, note: k.note.trim(), ...(jual ? {} : { paid: k.paid }) })]];
    if (!jual) for (const pid of new Set(items.map(i => i.pid))) { // kos terkini ikut stok yang baru masuk
      const p = baju(pid), kos = items.findLast(i => i.pid === pid).cost;
      if (p.cost !== kos) w.push(['baju', { ...p, cost: kos }]);
    }
    if (await commit(w, jual ? 'Jualan disimpan' : 'Stok masuk disimpan')) { cart = null; go('/'); }
  },
  kat(v) { form.cat = v; render(); }, dcara(v) { form.method = v; render(); },
  async 'simpan-duit'() {
    const f = form, amount = parseSen(f.amt);
    if (!amount) return fail('#am', 'Masukkan jumlah, contoh 15.00.');
    if (!f.day || f.day > today()) return fail('#dt', 'Pilih tarikh hari ini atau sebelumnya.');
    if (await commit([['rekod', rekod(f.duit, { ts: tsFor(f.day), amount, category: f.cat, method: f.method, note: f.note.trim() })]], 'Rekod disimpan')) { form = null; duitDay = f.day; go('/duit'); }
  },
  'duit-hari'(n) { duitDay = c.shift('hari', duitDay, +n); render(); },
  lap(v) { lap = { kind: v, day: today() }; render(); },
  'lap-alih'(n) { lap.day = c.shift(lap.kind, lap.day, +n); render(); },
  'semua-betul'() { document.querySelectorAll('[data-kira]').forEach(i => { if (!i.value.trim() && +i.dataset.exp >= 0) tally.v[i.dataset.kira] = i.value = i.dataset.exp; }); kiraDiff(); },
  async 'simpan-kira'() {
    const now = c.stockMap(S.rekod), items = [];
    for (const i of document.querySelectorAll('[data-kira]')) {
      if (!i.value.trim()) continue;
      const counted = bil(i.value), vid = i.dataset.kira;
      if (counted === null) { i.focus(); return toast('Kiraan mesti nombor bulat.'); }
      const p = S.baju.find(p => p.variants.some(v => v.id === vid));
      items.push({ pid: p.id, vid, name: p.name, vname: vname(p.variants.find(v => v.id === vid)), expected: now.get(vid) || 0, counted });
    }
    if (!items.length) return toast('Masukkan sekurang-kurangnya satu kiraan.');
    const beza = items.filter(i => i.counted !== i.expected);
    if (beza.length && !await ask('Kiraan tak sama dengan rekod:\n' + beza.slice(0, 8).map(i => `${i.name} ${i.vname}: ${i.expected} → ${i.counted}`).join('\n') + (beza.length > 8 ? `\ndan ${beza.length - 8} lagi` : '') + '\n\nStok akan ikut kiraan sebenar.', 'Simpan kiraan')) return;
    const r = rekod('kiraan', { items });
    if (await commit([['rekod', r]], 'Kiraan disimpan')) { tally = null; lap = { kind: 'hari', day: today() }; go('/laporan'); }
  },
  async batal() {
    const r = S.rekod.find(x => x.id === route()[1]);
    if (!await ask('Batalkan rekod ini? Stok dan duit akan dikira semula. Rekod masih boleh dilihat dalam sejarah.', 'Batalkan')) return;
    if (await commit([['rekod', { ...r, voidedAt: Date.now() }]], 'Rekod dibatalkan')) render();
  },
  async backup() {
    const d = { app: 'my-store', version: 1, kedai: S.tetapan.kedai || '', dibuat: new Date().toISOString(), baju: S.baju, rekod: S.rekod };
    if (await hantar(`my-store-backup-${today()}.json`, JSON.stringify(d), 'application/json') && await commit([['tetapan', { id: 'backup', value: Date.now() }]], 'Backup dibuat')) render();
  },
  'csv-rekod'() {
    const [a, b] = c.range(lap.kind, lap.day), rows = [['Tarikh', 'Masa', 'Jenis', 'Baju', 'Saiz/Warna', 'Helai', 'Harga/Kos sehelai (RM)', 'Patut ada', 'Kiraan sebenar', 'Duit masuk (RM)', 'Duit keluar (RM)', 'Diskaun (RM)', 'Cara', 'Kategori', 'Nota', 'Status']];
    for (const r of S.rekod.filter(r => r.ts >= a && r.ts < b).sort((x, y) => x.ts - y.ts)) {
      const f = c.flow(r);
      (r.items.length ? r.items : [null]).forEach((i, n) => rows.push([dayKey(r.ts), jam(r.ts), c.JENIS[r.type], i?.name, i?.vname, i?.qty ?? '', i && r.type !== 'kiraan' ? (r.type === 'jual' ? i.price : i.cost) / 100 : '', i?.expected ?? '', i?.counted ?? '', !n && f > 0 ? f / 100 : '', !n && f < 0 ? -f / 100 : '', !n && r.disc ? r.disc / 100 : '', f ? r.method : '', r.category, r.note, r.voidedAt ? 'Dibatalkan' : '']));
    }
    hantar(`my-store-rekod-${dayKey(a)}.csv`, c.csv(rows), 'text/csv');
  },
  'csv-stok'() {
    const st = c.stockMap(S.rekod), rows = [['Baju', 'Saiz', 'Warna', 'Stok', 'Kos (RM)', 'Harga jual (RM)', 'Nilai kos (RM)']];
    for (const p of jualable()) for (const v of vars(p)) { const n = st.get(v.id) || 0; rows.push([p.name, v.size, v.color, n, p.cost / 100, p.price / 100, n * p.cost / 100]); }
    hantar(`my-store-stok-${today()}.csv`, c.csv(rows), 'text/csv');
  },
};
// Phone: menu kongsi (Drive, WhatsApp, Files). Lain: muat turun biasa.
async function hantar(name, text, type) {
  const f = new File([text], name, { type });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); return true;
}
async function kecilkan(file) {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, 480 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
    cv.width = Math.max(1, im.naturalWidth * k); cv.height = Math.max(1, im.naturalHeight * k);
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(im, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', .8);
  } finally { URL.revokeObjectURL(url); }
}
async function pulih(file) {
  let b, err; try { b = JSON.parse(await file.text()); err = c.checkBackup(b); } catch { err = 'Fail ini tak boleh dibaca.'; }
  if (err) return toast(err);
  if (!await ask(`Backup ini ada ${b.baju.length} baju dan ${b.rekod.length} rekod.\n\nSemua data dalam phone sekarang akan diganti.`, 'Ganti data')) return render();
  try {
    await db.replaceAll(b.baju, b.rekod);
    if (typeof b.kedai === 'string' && b.kedai) await db.save([['tetapan', { id: 'kedai', value: b.kedai.slice(0, 40) }]]);
    S = await db.loadAll(); cart = form = tally = null; toast('Data dipulihkan'); go('/');
  } catch (e) { console.error(e); toast('Tak berjaya pulihkan. Data lama masih ada.'); }
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (b && !busy) A[b.dataset.act](b.dataset.v);
});
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.in) { q = t.value; tapis(); }
  if (d.f) { form[d.f] = t.value; if (d.f === 'colors' || d.f === 'extra') $('#kombo').innerHTML = komboHtml(); }
  if (d.qty !== undefined) form.qty[d.qty] = t.value;
  if (d.unit) { cart.items[d.unit].unit = t.value; butangCart(); }
  if (d.c) { cart[d.c] = t.value; butangCart(); }
  if (d.kira) { tally.v[d.kira] = t.value; kiraDiff(); }
});
document.addEventListener('change', async e => {
  const t = e.target, file = t.files?.[0];
  if (t.dataset.set) commit([['tetapan', { id: t.dataset.set, value: t.value.trim() }]], 'Nama kedai disimpan');
  if (!file) return;
  if (t.dataset.file === 'photo') { const f = form; try { f.photo = await kecilkan(file); } catch { toast('Gambar ini tak boleh dibuka. Cuba gambar lain.'); } if (form === f) render(); }
  if (t.dataset.file === 'pulih') pulih(file);
});
addEventListener('hashchange', render);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (route()[0] === '') render(); });
let hariBuka = today(); // app dibiar terbuka lepas tengah malam
document.addEventListener('visibilitychange', () => {
  if (document.hidden || hariBuka === today()) return;
  if (duitDay === hariBuka) duitDay = today();
  if (lap.day === hariBuka) lap.day = today();
  if (cart?.day === hariBuka) cart.day = today();
  hariBuka = today(); if (!form) render();
});

try { S = await db.loadAll(); render(); navigator.storage?.persist?.(); }
catch (e) { console.error(e); $('#main').innerHTML = '<p class="note">App tak dapat buka simpanan phone. Kalau guna mod private/incognito, buka semula dalam mod biasa.</p>'; }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
