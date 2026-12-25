import * as c from './core.js';
import * as db from './db.js';

const { fmtRM, parseSen, dayKey } = c;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]);
const uid = () => Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), x => x.toString(16).padStart(2, '0')).join('');
const rm = sen => (sen / 100).toFixed(2);
const today = () => dayKey(Date.now());
// Dua bahasa: L('Melayu', 'English'). Data disimpan dalam Melayu, tr() menterjemah masa papar.
const en = () => S.tetapan.bahasa === 'en';
const L = (bm, eng) => en() ? eng : bm;
const loc = () => en() ? 'en-MY' : 'ms-MY';
const KAMUS = {
  'Tunai': ['Tunai', 'Cash'], 'Transfer': ['Transfer', 'Transfer'],
  'Plastik & bungkus': ['Plastik & bungkus', 'Packaging'], 'Pos': ['Pos', 'Postage'], 'Sewa': ['Sewa', 'Rent'], 'Iklan': ['Iklan', 'Ads'], 'Petrol': ['Minyak', 'Petrol'],
  'Makan': ['Makan', 'Food'], 'Gaji': ['Gaji', 'Wages'], 'Bayar pembekal': ['Bayar pembekal', 'Pay supplier'], 'Lain-lain': ['Lain-lain', 'Other'], 'Modal': ['Duit pusingan', 'Own money added'],
  'Dah bayar': ['Dah bayar', 'Paid'], 'Belum': ['Belum', 'Not yet'],
  'Stok awal': ['Baju ditambah', 'Clothes added'], 'Stok masuk': ['Stok masuk', 'Stock in'], 'Jualan': ['Jualan', 'Sale'], 'Belanja': ['Duit keluar', 'Money out'], 'Duit masuk': ['Duit masuk', 'Money in'], 'Kiraan stok': ['Kira stok', 'Stock count'],
  'Ini bukan fail backup MY STORE.': ['Ini bukan fail backup MY STORE.', 'This is not a MY STORE backup file.'], 'Fail backup ni rosak atau tak lengkap.': ['Fail backup ni rosak atau tak lengkap.', 'This backup file is damaged or incomplete.'],
};
const tr = x => KAMUS[x] ? L(...KAMUS[x]) : x;
const helai = n => n + L(' helai', n === 1 ? ' pc' : ' pcs');
const tarikh = k => c.parseDay(k).toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long' });
const pendek = ts => new Date(ts).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' });
const jam = ts => new Date(ts).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' });
const vname = v => [v.size, v.color].filter(Boolean).join(' · ');
const CARA = ['Tunai', 'QR', 'Transfer'];
const SAIZ = ['S', 'M', 'L', 'XL', 'XXL', 'Free size'];
const KATEGORI = ['Plastik & bungkus', 'Pos', 'Sewa', 'Iklan', 'Petrol', 'Makan', 'Gaji', c.PEMBEKAL, 'Lain-lain'];

let S = { baju: [], rekod: [], tetapan: {} };
let cart = null, form = null, tally = null, q = '';
let lap = { kind: 'hari', day: today() };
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
    console.error(e); toast(L('Tak berjaya simpan. Semak ruang simpanan phone, kemudian cuba lagi.', 'Could not save. Check your phone storage, then try again.'));
    return false;
  } finally { busy = false; }
}
const rekod = (type, o) => ({ id: uid(), type, ts: Date.now(), items: [], amount: 0, note: '', ...o });
const tsFor = day => day === today() ? Date.now() : c.parseDay(day).getTime() + 12 * 36e5;
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); }
function ask(text, ok) {
  const d = $('#dlg');
  d.innerHTML = `<p>${esc(text)}</p><div><button value="0">${L('Tak jadi', 'Cancel')}</button><button class="pri" value="1">${esc(ok)}</button></div>`;
  d.showModal();
  return new Promise(res => {
    d.returnValue = '';
    d.querySelectorAll('button').forEach(b => b.onclick = () => d.close(b.value));
    d.onclose = () => res(d.returnValue === '1');
  });
}

/* ---------- bahagian kecil ---------- */
const pic = p => p?.photo ? `<img class="pic" src="${esc(p.photo)}" alt="">` : `<span class="pic" aria-hidden="true">${esc((p?.name || '?')[0].toUpperCase())}</span>`;
const chips = (act, list, cur) => `<div class="chips">${list.map(x => `<button type="button" data-act="${act}" data-v="${esc(x)}" aria-pressed="${Array.isArray(cur) ? cur.includes(x) : cur === x}">${esc(tr(x))}</button>`).join('')}</div>`;
const tajukRekod = r => tr(r.type === 'belanja' || r.type === 'duitmasuk' ? (r.category || c.JENIS[r.type]) : c.JENIS[r.type]);
function rowRekod(r) {
  const f = c.flow(r), n = r.items.reduce((a, i) => a + (i.qty || 0), 0);
  const nama = [...new Set(r.items.map(i => i.name))];
  const info = [r.type !== 'kiraan' && nama.length ? nama[0] + (nama.length > 1 ? ` +${nama.length - 1}` : '') : '', n ? helai(n) : '', jam(r.ts), r.note, r.voidedAt ? L('Dibatalkan', 'Cancelled') : ''].filter(Boolean).join(' · ');
  return `<li><a class="row ${r.voidedAt ? 'void' : ''}" href="#/rekod/${esc(r.id)}"><span class="g">${esc(tajukRekod(r))}<small>${esc(info)}</small></span>${f ? `<span class="num ${f > 0 ? 'masuk' : 'keluar'}">${f > 0 ? '+' : ''}${fmtRM(f)}</span>` : ''}</a></li>`;
}
const listRekod = (list, kosong) => list.length ? `<ul class="list">${[...list].sort((a, b) => b.ts - a.ts).map(rowRekod).join('')}</ul>` : `<p class="empty">${kosong}</p>`;
const antara = (a, b) => S.rekod.filter(r => r.ts >= a && r.ts < b);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function tips() {
  if (!standalone()) {
    const ios = /iphone|ipad/i.test(navigator.userAgent);
    return `<div class="note"><p><b>${L('Pasang app ni di phone dulu.', 'Install this app on your phone first.')}</b></p>${installEvt ? `<button class="pri" data-act="install">${L('Pasang app', 'Install app')}</button>` : ios ? L('Dalam Safari, tekan Kongsi, kemudian “Add to Home Screen”.', 'In Safari, tap Share, then “Add to Home Screen”.') : L('Dalam Chrome, tekan menu ⋮, kemudian “Install app”.', 'In Chrome, tap the ⋮ menu, then “Install app”.')}</div>`;
  }
  const last = S.tetapan.backup || S.rekod.reduce((m, r) => Math.min(m, r.ts), Infinity);
  if (S.rekod.length && Date.now() - last > 7 * 864e5) return `<p class="note">${L('Dah seminggu tak buat backup.', 'No backup for over a week.')} <a href="#/lagi">${L('Buat sekarang', 'Back up now')}</a></p>`;
  return '';
}
const lebih = (label, isi) => { const o = form || cart; return `<details data-more ${o?.more ? 'open' : ''}><summary>${label}</summary>${isi}</details>`; };

/* ---------- skrin ---------- */
const V = {};
// 1. JUAL
V[''] = () => {
  const [a, b] = c.range('hari', today()), s = c.summary(S.rekod, a, b);
  return { title: S.tetapan.kedai || 'MY STORE', tab: 0, html: `${tips()}
  <section class="tag"><div>${L('Jualan hari ini', 'Sales today')}</div><div class="big">${fmtRM(s.jualan)}</div><div>${L(helai(s.helai) + ' terjual', helai(s.helai) + ' sold')}</div></section>
  ${jualable().length ? `<a class="btn pri big-btn" href="#/jual">${L('JUAL', 'SELL')}</a><div class="two"><button data-act="kalk">${L('Kalkulator', 'Calculator')}</button><a class="btn" href="#/belanja">${L('Duit keluar', 'Money out')}</a></div>`
      : `<p>${L('Mula dengan masukkan baju yang awak jual.', 'Start by adding the clothes you sell.')}</p><a class="btn pri big-btn" href="#/baju-baru">${L('Tambah baju', 'Add clothes')}</a>`}
  <h2>${L('Rekod hari ini', 'Today’s records')}</h2>${listRekod(antara(a, b), L('Belum ada rekod hari ini.', 'No records yet today.'))}` };
};
const cari = () => `<input type="search" data-in="q" placeholder="${L('Cari baju', 'Search clothes')}" aria-label="${L('Cari baju', 'Search clothes')}">`;
// 2. STOK
const KOSONG = { open: 0, in: 0, sold: 0, laras: 0, expected: 0 };
function jadual(p, mv) {
  return `<table><thead><tr><th>${L('Saiz', 'Size')}</th><th>${L('Masuk', 'In')}</th><th>${L('Keluar', 'Out')}</th><th>${L('Baki', 'Balance')}</th></tr></thead><tbody>${vars(p).map(v => {
    const m = mv.get(v.id) || KOSONG;
    const nota = [m.laras ? L(`${m.laras < 0 ? 'Hilang' : 'Lebih'} ${Math.abs(m.laras)} masa kira`, `${Math.abs(m.laras)} ${m.laras < 0 ? 'missing' : 'extra'} at count`) : '', m.expected > 0 && m.expected <= p.low ? L('Tinggal sikit', 'Running low') : m.expected <= 0 && m.in ? L('Dah habis', 'Sold out') : ''].filter(Boolean);
    return `<tr><td>${esc(vname(v))}${nota.map(x => `<small>${x}</small>`).join('')}</td><td>${m.in}</td><td>${m.sold}</td><td>${m.expected}</td></tr>`; }).join('')}</tbody></table>`;
}
V.stok = () => {
  const mv = c.moves(S.rekod), st = c.stockMap(S.rekod), all = jualable(), off = S.baju.filter(p => p.archived);
  return { title: L('Stok', 'Stock'), tab: 1, html: `${all.length ? `<a class="btn pri big-btn" href="#/masuk">${L('STOK MASUK', 'STOCK IN')}</a>
  <div class="two"><a class="btn" href="#/baju-baru">${L('Tambah baju', 'Add clothes')}</a><a class="btn" href="#/tutup">${L('Kira stok', 'Count stock')}</a></div>
  <h2>${L('Semua baju: baki ', 'All clothes: ')}${helai(all.reduce((n, p) => n + jumlah(p, st), 0))}</h2>${all.length > 4 ? cari() : ''}
  ${all.map(p => `<section class="card" data-nama="${esc(p.name.toLowerCase())}"><a class="row" href="#/baju/${esc(p.id)}">${pic(p)}<span class="g"><b>${esc(p.name)}</b><small>${fmtRM(p.price)}</small></span><span class="dim">${L('Buka', 'Open')} ›</span></a>${jadual(p, mv)}</section>`).join('')}`
    : `<p class="empty">${L('Belum ada baju.', 'No clothes yet.')}</p><a class="btn pri big-btn" href="#/baju-baru">${L('Tambah baju', 'Add clothes')}</a>`}
  ${off.length ? `<details><summary>${L('Baju yang dah tak dijual', 'Clothes no longer sold')} (${off.length})</summary><ul class="list">${off.map(p => `<li><a class="row" href="#/baju/${esc(p.id)}">${pic(p)}<span class="g">${esc(p.name)}</span></a></li>`).join('')}</ul></details>` : ''}` };
};
V.baju = id => {
  const p = baju(id); if (!p) return hilang();
  return { title: p.name, back: 1, html: `<div class="row" style="padding:0">${pic(p)}<span class="g">${L('Harga jual', 'Price')} <b>${fmtRM(p.price)}</b><small>${L('Modal', 'Cost')} ${fmtRM(p.cost)} · ${L('Untung sehelai', 'Profit each')} ${fmtRM(p.price - p.cost)}</small></span></div>
  <section class="card">${jadual(p, c.moves(S.rekod))}</section>
  <div class="two" style="margin-top:12px"><a class="btn" href="#/baju-ubah/${esc(id)}">${L('Ubah', 'Edit')}</a><button data-act="arkib">${p.archived ? L('Jual semula', 'Sell again') : L('Berhenti jual', 'Stop selling')}</button></div>
  <h2>${L('Rekod baju ini', 'Records for this item')}</h2>${listRekod(S.rekod.filter(r => r.items.some(i => i.pid === id)), L('Belum ada rekod.', 'No records yet.'))}` };
};
V['baju-baru'] = () => { if (form?.id !== null) form = { id: null, name: '', cost: '', price: '', low: '2', sizes: [], colors: '', extra: '', qty: {}, drop: [], photo: '' }; return borang(L('Tambah baju', 'Add clothes')); };
V['baju-ubah'] = id => {
  const p = baju(id); if (!p) return hilang();
  if (form?.id !== id) form = { id, name: p.name, cost: rm(p.cost), price: rm(p.price), low: String(p.low), sizes: [], colors: '', extra: '', qty: {}, drop: [], photo: p.photo || '' };
  return borang(L('Ubah baju', 'Edit clothes'));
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
const komboHtml = () => kombo().map(v => { const k = kunci(v.size, v.color), n = esc(vname(v)); return `<li class="row"><span class="g">${n}</span><input class="qty" inputmode="numeric" data-qty="${esc(k)}" value="${esc(form.qty[k] || '')}" placeholder="0" aria-label="${L('Berapa helai', 'How many')} ${n}"><button data-act="buang" data-v="${esc(k)}" aria-label="${L('Buang', 'Remove')} ${n}">✕</button></li>`; }).join('');
function borang(title) {
  const f = form, st = c.stockMap(S.rekod), p = f.id && baju(f.id);
  return { title, back: 1, bar: `<button class="pri wide" data-act="simpan-baju">${L('Simpan', 'Save')}</button>`, html: `
  <label for="nm">${L('Nama baju', 'Name')}</label><input id="nm" data-f="name" value="${esc(f.name)}" placeholder="${L('Contoh', 'Example')}: Kurung Mawar" maxlength="80">
  <div class="two"><div><label for="ks">${L('Harga modal (RM)', 'Cost price (RM)')}</label><input id="ks" data-f="cost" inputmode="decimal" value="${esc(f.cost)}" placeholder="0.00"></div><div><label for="hg">${L('Harga jual (RM)', 'Selling price (RM)')}</label><input id="hg" data-f="price" inputmode="decimal" value="${esc(f.price)}" placeholder="0.00"></div></div>
  ${p ? `<span class="lbl">${L('Saiz sekarang', 'Current sizes')}</span><ul class="list">${vars(p).map(v => `<li class="row"><span class="g">${esc(vname(v))}<small>${helai(st.get(v.id) || 0)}</small></span>${st.get(v.id) ? '' : `<button data-act="sorok" data-v="${esc(v.id)}" aria-label="${L('Buang', 'Remove')} ${esc(vname(v))}">✕</button>`}</li>`).join('')}</ul>` : ''}
  <span class="lbl">${p ? L('Tambah saiz', 'Add a size') : L('Saiz apa yang ada?', 'Which sizes do you have?')}</span>${chips('saiz', SAIZ, f.sizes)}
  <div id="kombo-wrap" ${kombo().length ? '' : 'hidden'}><span class="lbl">${L('Berapa helai ada sekarang?', 'How many do you have now?')}</span><ul class="list" id="kombo">${komboHtml()}</ul></div>
  ${lebih(L('Tambah warna, gambar atau saiz lain', 'Add colours, photo or other sizes'), `
  <label for="wr">${L('Warna', 'Colours')}</label><input id="wr" data-f="colors" value="${esc(f.colors)}" placeholder="${L('Contoh: Hitam, Merah', 'Example: Black, Red')}">
  <label for="sz">${L('Saiz lain', 'Other sizes')}</label><input id="sz" data-f="extra" value="${esc(f.extra)}" placeholder="${L('Contoh', 'Example')}: 38, 40, 42">
  <label for="gb">${L('Gambar', 'Photo')}</label><div class="row" style="padding:0">${pic(f)}<input id="gb" type="file" accept="image/*" data-file="photo"></div>
  <label for="lw">${L('Ingatkan bila stok tinggal berapa helai?', 'Warn me when stock is down to')}</label><input id="lw" data-f="low" inputmode="numeric" value="${esc(f.low)}">`)}` };
}

/* jual & stok masuk berkongsi satu aliran: pilih, kemudian semak */
const baruCart = mode => ({ mode, items: [], disc: '', given: '', method: 'Tunai', paid: true, note: '', day: today(), open: null });
const cartQty = () => cart.items.reduce((n, i) => n + i.qty, 0);
const cartSum = () => cart.items.reduce((n, i) => n + (parseSen(i.unit) || 0) * i.qty, 0);
const alatCart = () => { const n = cartQty(); return `<div class="two" style="margin:12px 0"><button data-act="kalk">${L('Kalkulator', 'Calculator')}</button><button class="danger" data-act="batal-cart" ${n ? '' : 'disabled style="opacity:.35"'}>${L('Batal semua', 'Cancel all')}</button></div>`; };
const tajukCart = mode => mode === 'jual' ? L('Jual', 'Sell') : L('Stok masuk', 'Stock in');
function pilih(mode) {
  if (cart?.mode !== mode) cart = baruCart(mode);
  const st = c.stockMap(S.rekod), jual = mode === 'jual', n = cartQty(), all = jualable();
  if (all.length === 1 && cart.open === null) cart.open = all[0].id;
  return { title: tajukCart(mode), back: 1, bar: n ? `<a class="btn pri wide" href="#/${mode}-semak">${helai(n)} · ${fmtRM(cartSum())} · ${L('Seterusnya', 'Next')}</a>` : '', html: !all.length ? `<p class="empty">${L('Belum ada baju.', 'No clothes yet.')}</p><a class="btn pri wide" href="#/baju-baru">${L('Tambah baju', 'Add clothes')}</a>` : `
  <p>${jual ? L('Pilih baju, kemudian tekan + pada saiz yang terjual.', 'Pick an item, then tap + on the size sold.') : L('Pilih baju, kemudian tekan + pada saiz yang baru sampai.', 'Pick an item, then tap + on the size that arrived.')} ${L('Tertekan lebih? Tekan −.', 'Too many? Tap −.')}</p>${alatCart()}${all.length > 4 ? cari() : ''}
  <ul class="list" style="margin-top:12px">${all.map(p => `<li data-nama="${esc(p.name.toLowerCase())}"><button class="row" data-act="buka" data-v="${esc(p.id)}" aria-expanded="${cart.open === p.id}">${pic(p)}<span class="g"><b>${esc(p.name)}</b><small>${fmtRM(jual ? p.price : p.cost)}</small></span><span class="num">${L('Baki', 'Left:')} ${jumlah(p, st)}</span></button>
  ${cart.open === p.id ? `<div class="pick">${vars(p).map(v => { const x = cart.items.find(i => i.vid === v.id)?.qty || 0, n = esc(vname(v)); return `<div class="row ${x ? 'ada' : ''}"><span class="g"><b>${n}</b><small>${L('Baki', 'Left:')} ${st.get(v.id) || 0}</small></span><span class="step"><button data-act="tolak" data-v="${esc(v.id)}" ${x ? '' : 'disabled'} aria-label="${L('Kurang satu', 'One less')} ${n}">−</button><b>${x}</b><button data-act="tambah" data-v="${esc(v.id)}" aria-label="${L('Tambah satu', 'One more')} ${n}">+</button></span></div>`; }).join('')}</div>` : ''}</li>`).join('')}</ul>
  ${jual ? '' : `<p style="margin-top:12px"><a class="btn wide" href="#/baju-baru">${L('Baju baru? Tambah di sini', 'New item? Add it here')}</a></p>`}` };
}
V.jual = () => pilih('jual'); V.masuk = () => pilih('masuk');
function cartTotal() {
  const sum = cartSum(), d = cart.disc.trim() ? parseSen(cart.disc) : 0;
  return { sum, d, tot: sum - (d || 0) };
}
function semak(mode) {
  if (cart?.mode !== mode || !cart.items.length) return { title: tajukCart(mode), back: 1, html: `<p class="empty">${L('Belum pilih baju.', 'Nothing picked yet.')}</p>` };
  const jual = mode === 'jual';
  return { title: tajukCart(mode), back: 1, bar: `<button class="pri wide" data-act="simpan-cart"></button>`, html: `
  <ul class="list">${cart.items.map((i, n) => `<li class="line"><div class="row"><span class="g"><b>${esc(i.name)}</b><small>${esc(i.vname)}</small></span><span class="step"><button data-act="kurang" data-v="${n}" aria-label="${L('Kurang satu', 'One less')}">−</button><b>${i.qty}</b><button data-act="lagi1" data-v="${n}" aria-label="${L('Tambah satu', 'One more')}">+</button></span></div>
  <div class="two"><div><label for="u${n}">${jual ? L('Harga sehelai (RM)', 'Price each (RM)') : L('Modal sehelai (RM)', 'Cost each (RM)')}</label><input id="u${n}" data-unit="${n}" inputmode="decimal" value="${esc(i.unit)}"></div></div></li>`).join('')}</ul>
  ${jual ? '' : `<span class="lbl">${L('Dah bayar pembekal?', 'Paid the supplier?')}</span>${chips('bayar', ['Dah bayar', 'Belum'], cart.paid ? 'Dah bayar' : 'Belum')}${cart.paid ? '' : `<p class="dim" style="margin-top:8px">${L('Bila dah bayar nanti, tekan “Duit keluar” dan pilih “Bayar pembekal”.', 'When you pay later, tap “Money out” and choose “Pay supplier”.')}</p>`}`}
  ${jual || cart.paid ? `<span class="lbl">${jual ? L('Pelanggan bayar guna apa?', 'How did the customer pay?') : L('Bayar guna apa?', 'How did you pay?')}</span>${chips('cara', CARA, cart.method)}` : ''}
  ${jual && cart.method === 'Tunai' ? `<label for="gv">${L('Pelanggan bagi berapa? (RM)', 'How much did they give? (RM)')}</label><input id="gv" data-c="given" inputmode="decimal" value="${esc(cart.given)}" placeholder="0.00"><div class="chips" style="margin-top:8px">${[10, 20, 50, 100].map(n => `<button data-act="bagi" data-v="${n}">RM${n}</button>`).join('')}</div><div id="pulang"></div>` : ''}
  ${alatCart()}
  ${lebih(jual ? L('Diskaun, tarikh atau nota', 'Discount, date or note') : L('Tarikh atau nota', 'Date or note'), `${jual ? `<label for="ds">${L('Diskaun', 'Discount')} (RM)</label><input id="ds" data-c="disc" inputmode="decimal" value="${esc(cart.disc)}" placeholder="0.00">` : ''}
  <label for="th">${L('Tarikh', 'Date')}</label><input id="th" type="date" data-c="day" value="${cart.day}" max="${today()}">
  <label for="nt">${L('Nota', 'Note')}</label><input id="nt" data-c="note" value="${esc(cart.note)}" maxlength="200">`)}` };
}
V['jual-semak'] = () => semak('jual'); V['masuk-semak'] = () => semak('masuk');
function kiraPulang() {
  const d = $('#pulang'); if (!d) return;
  const g = cart.given.trim() ? parseSen(cart.given) : undefined, b = g - cartTotal().tot;
  d.className = g === undefined ? '' : 'pulang' + (g === null || b < 0 ? ' tak' : '');
  d.innerHTML = g === undefined ? '' : g === null ? L('Tulis jumlah yang betul, contoh 50.00.', 'Enter a valid amount, e.g. 50.00.') : `<span>${b < 0 ? L('Tak cukup lagi', 'Still short') : L('Pulangkan baki', 'Give change')}</span><b>${fmtRM(Math.abs(b))}</b>`;
}
let kal = { e: '', baru: false };
const KEKUNCI = ['C', '⌫', '÷', '×', '7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', '=', '0', '.'];
function paparKal() {
  const r = c.kira(kal.e), indah = x => x.replace(/-/g, '−');
  $('#dlg .skrin').innerHTML = `<span>${kal.baru ? '' : esc(indah(kal.e))}</span><b>${kal.e ? r === null ? '–' : indah(r.toLocaleString('en-MY', { maximumFractionDigits: 2 })) : '0'}</b>`;
}
function butangCart() { kiraPulang(); const b = $('[data-act=simpan-cart]'); if (b) b.textContent = `${L('Simpan', 'Save')} · ${fmtRM(cartTotal().tot)}`; }

function duitForm(type) {
  const keluar = type === 'belanja';
  if (form?.duit !== type) form = { duit: type, amt: '', cat: keluar ? 'Plastik & bungkus' : 'Modal', method: 'Tunai', note: '', day: today() };
  return { title: keluar ? L('Duit keluar', 'Money out') : L('Duit masuk lain', 'Other money in'), back: 1, bar: `<button class="pri wide" data-act="simpan-duit">${L('Simpan', 'Save')}</button>`, html: `
  <label for="am">${L('Berapa? (RM)', 'How much? (RM)')}</label><input id="am" data-f="amt" inputmode="decimal" value="${esc(form.amt)}" placeholder="0.00" style="font-size:1.6rem">
  <span class="lbl">${keluar ? L('Untuk apa?', 'What for?') : L('Dari mana?', 'Where from?')}</span>${chips('kat', keluar ? KATEGORI : ['Modal', 'Lain-lain'], form.cat)}
  <span class="lbl">${L('Bayar guna apa?', 'How was it paid?')}</span>${chips('dcara', CARA, form.method)}
  ${lebih(L('Tarikh atau nota', 'Date or note'), `<label for="dt">${L('Tarikh', 'Date')}</label><input id="dt" type="date" data-f="day" value="${form.day}" max="${today()}">
  <label for="dn">${L('Nota', 'Note')}</label><input id="dn" data-f="note" value="${esc(form.note)}" maxlength="200">`)}` };
}
V.belanja = () => duitForm('belanja'); V['duit-masuk'] = () => duitForm('duitmasuk');

// 3. UNTUNG
const lapLabel = () => { const [a, b] = c.range(lap.kind, lap.day); return lap.kind === 'hari' ? tarikh(lap.day) : lap.kind === 'bulan' ? new Date(a).toLocaleDateString(loc(), { month: 'long', year: 'numeric' }) : `${pendek(a)} – ${pendek(b - 1)}`; };
V.untung = () => {
  const [a, b] = c.range(lap.kind, lap.day), s = c.summary(S.rekod, a, b), k = c.cash(S.rekod, a, b), NM = { hari: L('Hari', 'Day'), minggu: L('Minggu', 'Week'), bulan: L('Bulan', 'Month') };
  const kini = Date.now() >= a && Date.now() < b, rugi = s.untungBersih < 0;
  const bila = kini ? { hari: L('hari ini', 'today'), minggu: L('minggu ini', 'this week'), bulan: L('bulan ini', 'this month') }[lap.kind] : '';
  return { title: L('Untung', 'Profit'), tab: 2, html: `<div class="chips" style="margin-bottom:12px">${Object.keys(NM).map(x => `<button data-act="lap" data-v="${x}" aria-pressed="${x === lap.kind}">${NM[x]}</button>`).join('')}</div>
  <div class="bul"><button data-act="lap-alih" data-v="-1" aria-label="${L('Sebelum', 'Previous')}">‹</button><b>${lapLabel()}</b><button data-act="lap-alih" data-v="1" aria-label="${L('Selepas', 'Next')}" ${b <= Date.now() ? '' : 'disabled style="opacity:.35"'}>›</button></div>
  <section class="tag ${rugi ? 'rugi' : ''}"><div>${rugi ? L('Rugi', 'Loss') : L('Untung', 'Profit')} ${bila}</div><div class="big">${fmtRM(Math.abs(s.untungBersih))}</div></section>
  <h2>${L('Macam mana kira?', 'How is this worked out?')}</h2>
  <dl class="sum"><dt>${L('Jualan', 'Sales')}</dt><dd>${fmtRM(s.jualan)}</dd><dt>${L('Tolak modal baju yang terjual', 'Less cost of clothes sold')}</dt><dd>${fmtRM(-s.kos)}</dd><dt>${L('Tolak belanja', 'Less expenses')}</dt><dd>${fmtRM(-s.belanja)}</dd><dt class="tot">${rugi ? L('Rugi', 'Loss') : L('Untung', 'Profit')}</dt><dd class="tot">${fmtRM(s.untungBersih)}</dd></dl>
  <h2>${L('Baju', 'Clothes')}</h2><dl class="sum"><dt>${L('Terjual', 'Sold')}</dt><dd>${helai(s.helai)}</dd><dt>${L('Stok masuk', 'Stock in')}</dt><dd>${helai(s.masukHelai)}</dd>${s.kurang ? `<dt>${L('Hilang masa kira stok', 'Missing at stock count')}</dt><dd class="keluar">${helai(s.kurang)}</dd>` : ''}${s.lebih ? `<dt>${L('Lebih masa kira stok', 'Extra at stock count')}</dt><dd>${helai(s.lebih)}</dd>` : ''}</dl>
  ${s.top.length ? `<h2>${L('Paling laku', 'Best sellers')}</h2><ul class="list">${s.top.slice(0, 5).map(x => `<li class="row">${pic(baju(x.pid) || x)}<span class="g">${esc(x.name)}</span><span class="num">${helai(x.qty)}</span></li>`).join('')}</ul>` : ''}
  <h2>${L('Duit keluar masuk', 'Money in and out')}</h2><dl class="sum"><dt>${L('Duit masuk', 'Money in')}</dt><dd class="masuk">${fmtRM(k.masuk)}</dd><dt>${L('Duit keluar', 'Money out')}</dt><dd class="keluar">${fmtRM(k.keluar)}</dd><dt class="tot">${L('Baki', 'Balance')}</dt><dd class="tot">${fmtRM(k.baki)}</dd>${Object.entries(k.byMethod).map(([m, x]) => `<dt class="dim">${esc(tr(m))}</dt><dd class="dim">${fmtRM(x.masuk - x.keluar)}</dd>`).join('')}</dl>
  <p class="dim" style="margin-top:8px">${L('Baki tak sama dengan untung, sebab duit beli stok pun dah keluar.', 'Balance differs from profit because money spent on stock is also counted.')}</p>
  <div class="two"><a class="btn" href="#/duit-masuk">+ ${L('Duit masuk', 'Money in')}</a><a class="btn" href="#/belanja">− ${L('Duit keluar', 'Money out')}</a></div>
  <details><summary>${L('Tengok semua rekod', 'See all records')}</summary>${listRekod(antara(a, b), L('Tiada rekod.', 'No records.'))}</details>
  <details><summary>${L('Muat turun untuk Excel', 'Download for Excel')}</summary><div class="two"><button data-act="csv-rekod">${L('Rekod', 'Records')}</button><button data-act="csv-stok">${L('Stok', 'Stock')}</button></div></details>` };
};
V.duit = V.laporan = V.untung;
V.tutup = () => {
  if (tally?.day !== today()) tally = { day: today(), v: {} };
  const mv = c.dayMoves(S.rekod, today()), ps = S.baju.filter(p => !p.archived || p.variants.some(v => mv.get(v.id)?.expected));
  return { title: L('Kira stok', 'Count stock'), back: 1, bar: ps.length ? '<button class="pri wide" data-act="simpan-kira"></button>' : '', html: ps.length ? `
  <p>${L('Kira baju yang ada depan awak, kemudian tulis jumlahnya di kotak. App akan beritahu kalau ada yang hilang.', 'Count the clothes in front of you and type the number in the box. The app tells you if any are missing.')}</p>
  <button class="wide" data-act="semua-betul">${L('Semua cukup, isi untuk saya', 'All correct, fill in for me')}</button>
  ${ps.map(p => `<h2>${esc(p.name)}</h2><ul class="list count">${p.variants.filter(v => !v.hidden || mv.get(v.id)?.expected).map(v => {
    const m = mv.get(v.id) || KOSONG;
    return `<li class="row"><span class="g"><b>${esc(vname(v))}</b>: ${L('patut ada', 'should be')} ${m.expected}<div class="calc">${L(`Pagi tadi ${m.open}, masuk ${m.in}, jual ${m.sold}`, `This morning ${m.open}, in ${m.in}, sold ${m.sold}`)}${m.laras ? `, ${m.laras < 0 ? L('hilang', 'missing') : L('lebih', 'extra')} ${Math.abs(m.laras)}` : ''}</div><div class="diff" data-diff="${esc(v.id)}"></div></span><input class="qty" inputmode="numeric" data-kira="${esc(v.id)}" data-exp="${m.expected}" value="${esc(tally.v[v.id] ?? '')}" aria-label="${L('Jumlah sebenar', 'Actual count')} ${esc(p.name + ' ' + vname(v))}"></li>`; }).join('')}</ul>`).join('')}` : `<p class="empty">${L('Belum ada baju untuk dikira.', 'No clothes to count yet.')}</p>` };
};
const bil = s => /^\d{1,6}$/.test(String(s).trim()) ? Number(s) : null;
function kiraDiff() {
  let n = 0, beza = 0;
  document.querySelectorAll('[data-kira]').forEach(i => {
    const x = bil(i.value), d = $(`[data-diff="${CSS.escape(i.dataset.kira)}"]`), e = +i.dataset.exp;
    if (x !== null) { n++; if (x !== e) beza++; }
    d.textContent = i.value.trim() === '' ? '' : x === null ? L('Tulis nombor sahaja', 'Numbers only') : x === e ? L('Cukup', 'Correct') : x < e ? L('Kurang ', 'Missing ') + (e - x) : L('Lebih ', 'Extra ') + (x - e);
    d.className = 'diff ' + (x === e ? 'masuk' : 'keluar');
  });
  const b = $('[data-act=simpan-kira]'); if (b) b.textContent = L('Simpan', 'Save') + (n ? ' · ' + (beza ? L(beza + ' tak sama', beza + ' different') : L('semua cukup', 'all correct')) : '');
}
V.rekod = id => {
  const r = S.rekod.find(x => x.id === id); if (!r) return hilang();
  const f = c.flow(r);
  return { title: tajukRekod(r), back: 1, html: `${r.voidedAt ? `<p class="note">${L('Rekod ni dah dibatalkan pada', 'This record was cancelled on')} ${pendek(r.voidedAt)}, ${jam(r.voidedAt)}.</p>` : ''}
  <p class="dim">${pendek(r.ts)}, ${jam(r.ts)}${f && r.method ? ' · ' + esc(tr(r.method)) : ''}${r.type === 'masuk' && !r.paid ? ' · ' + L('Belum bayar masa direkod', 'Unpaid when recorded') : ''}</p>
  ${r.items.length ? `<ul class="list">${r.items.map(i => `<li class="row"><span class="g">${esc(i.name)}<small>${esc(i.vname)}</small></span><span class="num">${r.type === 'kiraan' ? L(`Patut ${i.expected}, ada ${i.counted}`, `Expected ${i.expected}, found ${i.counted}`) : `${i.qty} × ${fmtRM(r.type === 'jual' ? i.price : i.cost)}`}</span></li>`).join('')}</ul>` : ''}
  ${r.amount ? `<dl class="sum" style="margin-top:12px">${r.disc ? `<dt>${L('Diskaun', 'Discount')}</dt><dd>${fmtRM(-r.disc)}</dd>` : ''}<dt class="tot">${L('Jumlah', 'Total')}</dt><dd class="tot">${fmtRM(r.amount)}</dd></dl>` : ''}
  ${r.note ? `<p style="margin-top:12px">${L('Nota', 'Note')}: ${esc(r.note)}</p>` : ''}
  ${r.voidedAt ? '' : `<button class="wide danger" style="margin-top:20px" data-act="batal">${L('Salah rekod? Batalkan', 'Wrong record? Cancel it')}</button>`}` };
};
V.lagi = () => ({ title: L('Tetapan', 'Settings'), back: 1, html: `
  <label for="kd">${L('Nama kedai', 'Shop name')}</label><input id="kd" data-set="kedai" value="${esc(S.tetapan.kedai)}" placeholder="MY STORE" maxlength="40">
  <h2>${L('Backup data', 'Back up your data')}</h2><p>${L('Data ada dalam phone ni sahaja. Kalau phone hilang, data pun hilang. Buat backup seminggu sekali dan simpan di Google Drive atau WhatsApp sendiri.', 'Your data is only on this phone. If the phone is lost, so is the data. Back up once a week and keep the file in Google Drive or your own WhatsApp.')}</p>
  <p class="dim">${L('Backup terakhir', 'Last backup')}: ${S.tetapan.backup ? pendek(S.tetapan.backup) + ', ' + jam(S.tetapan.backup) : L('belum pernah', 'never')}</p>
  <button class="pri wide" data-act="backup">${L('Buat backup', 'Back up now')}</button>
  <label for="rs">${L('Masukkan semula data dari fail backup', 'Restore from a backup file')}</label><input id="rs" type="file" accept=".json,application/json" data-file="pulih">` });
const hilang = () => ({ title: L('Tak jumpa', 'Not found'), back: 1, html: `<p class="empty">${L('Rekod ini tak dijumpai.', 'This record was not found.')}</p>` });

const ic = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const TABS = [['', 'JUAL', 'SELL', '<path d="M12 3l7 6v11H5V9z"/><circle cx="12" cy="9.5" r="1.2"/>'], ['stok', 'STOK', 'STOCK', '<path d="M8 4L3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 01-8 0z"/>'], ['untung', 'UNTUNG', 'PROFIT', '<path d="M5 20V11M12 20V4M19 20v-6"/>']];

let lastHash = null;
const route = () => { const [, n = '', id] = location.hash.split('/'); return [n, id && decodeURIComponent(id)]; };
function render() {
  const [n, id] = route(), same = lastHash === location.hash, y = scrollY;
  if (!same) q = '';
  if (!['baju-baru', 'baju-ubah', 'belanja', 'duit-masuk'].includes(n)) form = null;
  document.documentElement.lang = en() ? 'en' : 'ms';
  const v = (V[n] || hilang)(id);
  $('#top').innerHTML = (v.back ? `<button class="back" data-act="back" aria-label="${L('Kembali', 'Back')}">←</button>` : '') + `<h1>${esc(v.title)}</h1>`
    + `<div class="lang" role="group" aria-label="Bahasa / Language"><button data-act="bahasa" data-v="bm" aria-pressed="${!en()}">BM</button><button data-act="bahasa" data-v="en" aria-pressed="${en()}">EN</button></div>`
    + (v.back ? '' : `<a class="btn gear" href="#/lagi" aria-label="${L('Tetapan', 'Settings')}">${ic('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>')}</a>`);
  $('#main').innerHTML = v.html;
  $('#bar').innerHTML = v.bar || ''; $('#bar').className = v.back ? 'low' : '';
  $('#nav').hidden = !!v.back;
  $('#nav').innerHTML = TABS.map((t, i) => `<a href="#/${t[0]}" ${v.tab === i ? 'aria-current="page"' : ''}>${ic(t[3])}${L(t[1], t[2])}</a>`).join('');
  butangCart(); if (n === 'tutup') kiraDiff();
  const s = $('[data-in=q]'); if (s) { s.value = q; tapis(); }
  scrollTo(0, same ? y : 0); lastHash = location.hash;
}
const tapis = () => document.querySelectorAll('[data-nama]').forEach(li => { li.hidden = !li.dataset.nama.includes(q.trim().toLowerCase()); });

/* ---------- tindakan ---------- */
const toggle = (a, x) => a.includes(x) ? a.filter(y => y !== x) : [...a, x];
const fail = (sel, m) => { toast(m); const e = $(sel), d = e?.closest('details'); if (d) d.open = true; e?.focus(); };
const A = {
  back: () => history.length > 1 ? history.back() : go('/'),
  async install() { const e = installEvt; installEvt = null; await e?.prompt(); render(); },
  async bahasa(v) { if (await commit([['tetapan', { id: 'bahasa', value: v }]])) render(); },
  saiz(v) { form.sizes = toggle(form.sizes, v); render(); },
  buang(v) { form.drop.push(v); if (!kombo().length && !form.id) { form.drop.pop(); toast(L('Kena ada sekurang-kurangnya satu saiz.', 'Keep at least one size.')); } render(); },
  async sorok(v) {
    const p = baju(form.id);
    if (vars(p).length < 2) return toast(L('Kena ada sekurang-kurangnya satu saiz.', 'Keep at least one size.'));
    if (await commit([['baju', { ...p, variants: p.variants.map(x => x.id === v ? { ...x, hidden: true } : x) }]])) render();
  },
  async 'simpan-baju'() {
    const f = form, name = f.name.trim(), cost = parseSen(f.cost), price = parseSen(f.price), low = bil(f.low);
    if (!name) return fail('#nm', L('Tulis nama baju dulu.', 'Enter a name first.'));
    if (cost === null) return fail('#ks', L('Tulis harga modal, contoh 25.00.', 'Enter the cost price, e.g. 25.00.'));
    if (price === null) return fail('#hg', L('Tulis harga jual, contoh 59.90.', 'Enter the selling price, e.g. 59.90.'));
    if (low === null) return fail('#lw', L('Tulis nombor sahaja, contoh 2.', 'Enter a whole number, e.g. 2.'));
    const baru = kombo(), qty = baru.map(v => f.qty[kunci(v.size, v.color)]?.trim() ? bil(f.qty[kunci(v.size, v.color)]) : 0);
    if (qty.includes(null)) return toast(L('Jumlah helai kena nombor sahaja.', 'Quantities must be whole numbers.'));
    const old = f.id && baju(f.id), id = f.id || uid();
    const vs = baru.map(v => ({ id: uid(), ...v }));
    const p = { ...(old || { id }), name, cost, price, low, photo: f.photo, variants: [...(old ? old.variants : []), ...vs] };
    const items = vs.map((v, i) => ({ pid: id, vid: v.id, name, vname: vname(v), qty: qty[i], cost })).filter(i => i.qty);
    const w = [['baju', p]]; if (items.length) w.push(['rekod', rekod('awal', { items })]);
    if (await commit(w, L('Baju dah disimpan', 'Clothes saved'))) { form = null; f.id ? history.back() : location.replace('#/baju/' + id); }
  },
  async arkib() {
    const p = baju(route()[1]);
    if (!p.archived && !await ask(L(`Berhenti jual ${p.name}? Rekod lama tetap ada.`, `Stop selling ${p.name}? Old records are kept.`), L('Berhenti jual', 'Stop selling'))) return;
    if (await commit([['baju', { ...p, archived: !p.archived }]])) render();
  },
  buka(v) { cart.open = cart.open === v ? null : v; render(); },
  tambah(vid) {
    const p = baju(cart.open), v = p.variants.find(x => x.id === vid), x = cart.items.find(i => i.vid === vid);
    if (x) x.qty++; else cart.items.push({ pid: p.id, vid, name: p.name, vname: vname(v), qty: 1, unit: rm(cart.mode === 'jual' ? p.price : p.cost) });
    render();
  },
  tolak(vid) { const n = cart.items.findIndex(i => i.vid === vid); if (n >= 0) A.kurang(n); },
  async 'batal-cart'() {
    if (!await ask(L(`Batal semua ${helai(cartQty())} yang dipilih?`, `Clear all ${helai(cartQty())} picked?`), L('Batal semua', 'Clear all'))) return;
    const m = cart.mode, open = cart.open; cart = { ...baruCart(m), open };
    if (route()[0] === m) render(); else history.back();
  },
  bagi(v) { cart.given = $('#gv').value = v + '.00'; kiraPulang(); },
  kalk() {
    const t = cart?.items.length && route()[0].startsWith(cart.mode) ? cartTotal().tot / 100 : 0;
    kal = { e: t > 0 ? String(t) : '', baru: t > 0 };
    const d = $('#dlg'), NM = { C: L('Padam semua', 'Clear'), '⌫': L('Padam satu', 'Delete'), '÷': L('Bahagi', 'Divide'), '×': L('Darab', 'Multiply'), '-': L('Tolak', 'Minus'), '+': L('Campur', 'Plus'), '=': L('Sama dengan', 'Equals') };
    d.onclose = null;
    d.innerHTML = `<p><b>${L('Kalkulator', 'Calculator')}</b></p><div class="skrin" style="display:block" aria-live="polite"></div><div class="keys">${KEKUNCI.map(k => `<button data-act="kekunci" data-v="${k}" ${NM[k] ? `class="op" aria-label="${NM[k]}"` : ''}>${k === '-' ? '−' : k}</button>`).join('')}<button class="pri" style="grid-column:span 2;font-size:1rem" data-act="tutup-kalk">${L('Tutup', 'Close')}</button></div>`;
    d.showModal(); paparKal();
  },
  kekunci(k) { kal = c.tekan(kal, k); paparKal(); },
  'tutup-kalk'() { $('#dlg').close(); },
  lagi1(n) { cart.items[n].qty++; render(); },
  kurang(n) { if (!--cart.items[n].qty) cart.items.splice(n, 1); render(); },
  bayar(v) { cart.paid = v === 'Dah bayar'; render(); },
  cara(v) { cart.method = v; render(); },
  async 'simpan-cart'() {
    const k = cart, jual = k.mode === 'jual', bad = k.items.findIndex(i => parseSen(i.unit) === null), t = cartTotal();
    if (bad >= 0) return fail('#u' + bad, L('Tulis harga yang betul, contoh 59.90.', 'Enter a valid price, e.g. 59.90.'));
    if (t.d === null) return fail('#ds', L('Tulis diskaun yang betul, contoh 5.00.', 'Enter a valid discount, e.g. 5.00.'));
    if (t.tot < 0) return fail('#ds', L('Diskaun lebih besar daripada jumlah.', 'The discount is more than the total.'));
    if (!k.day || k.day > today()) return fail('#th', L('Pilih tarikh hari ini atau sebelumnya.', 'Choose today or an earlier date.'));
    if (jual) {
      const st = c.stockMap(S.rekod), over = k.items.filter(i => i.qty > (st.get(i.vid) || 0));
      if (over.length && !await ask(L('Stok dalam rekod tak cukup:\n', 'Not enough stock on record:\n') + over.map(i => `${i.name} ${i.vname}: ${L('ada', 'have')} ${st.get(i.vid) || 0}, ${L('jual', 'selling')} ${i.qty}`).join('\n'), L('Simpan juga', 'Save anyway'))) return;
    }
    const items = k.items.map(({ unit, ...i }) => jual ? { ...i, price: parseSen(unit), cost: baju(i.pid).cost } : { ...i, cost: parseSen(unit) });
    const w = [['rekod', rekod(k.mode, { ts: tsFor(k.day), items, amount: t.tot, disc: t.d, method: k.method, note: k.note.trim(), ...(jual ? {} : { paid: k.paid }) })]];
    if (!jual) for (const pid of new Set(items.map(i => i.pid))) { // kos terkini ikut stok yang baru masuk
      const p = baju(pid), kos = items.findLast(i => i.pid === pid).cost;
      if (p.cost !== kos) w.push(['baju', { ...p, cost: kos }]);
    }
    if (await commit(w, jual ? L('Jualan dah disimpan', 'Sale saved') : L('Stok masuk dah disimpan', 'Stock in saved'))) { cart = null; go(jual ? '/' : '/stok'); }
  },
  kat(v) { form.cat = v; render(); }, dcara(v) { form.method = v; render(); },
  async 'simpan-duit'() {
    const f = form, amount = parseSen(f.amt);
    if (!amount) return fail('#am', L('Tulis jumlah, contoh 15.00.', 'Enter an amount, e.g. 15.00.'));
    if (!f.day || f.day > today()) return fail('#dt', L('Pilih tarikh hari ini atau sebelumnya.', 'Choose today or an earlier date.'));
    if (await commit([['rekod', rekod(f.duit, { ts: tsFor(f.day), amount, category: f.cat, method: f.method, note: f.note.trim() })]], L('Dah disimpan', 'Saved'))) { form = null; lap = { kind: 'hari', day: f.day }; go('/untung'); }
  },
  lap(v) { lap = { kind: v, day: today() }; render(); },
  'lap-alih'(n) { lap.day = c.shift(lap.kind, lap.day, +n); render(); },
  'semua-betul'() { document.querySelectorAll('[data-kira]').forEach(i => { if (!i.value.trim() && +i.dataset.exp >= 0) tally.v[i.dataset.kira] = i.value = i.dataset.exp; }); kiraDiff(); },
  async 'simpan-kira'() {
    const now = c.stockMap(S.rekod), items = [];
    for (const i of document.querySelectorAll('[data-kira]')) {
      if (!i.value.trim()) continue;
      const counted = bil(i.value), vid = i.dataset.kira;
      if (counted === null) { i.focus(); return toast(L('Tulis nombor sahaja.', 'Numbers only.')); }
      const p = S.baju.find(p => p.variants.some(v => v.id === vid));
      items.push({ pid: p.id, vid, name: p.name, vname: vname(p.variants.find(v => v.id === vid)), expected: now.get(vid) || 0, counted });
    }
    if (!items.length) return toast(L('Tulis jumlah untuk sekurang-kurangnya satu saiz.', 'Enter a count for at least one size.'));
    const beza = items.filter(i => i.counted !== i.expected);
    if (beza.length && !await ask(L('Ada yang tak sama:\n', 'Some counts differ:\n') + beza.slice(0, 8).map(i => `${i.name} ${i.vname}: ${L(`patut ${i.expected}, ada ${i.counted}`, `expected ${i.expected}, found ${i.counted}`)}`).join('\n') + (beza.length > 8 ? L(`\ndan ${beza.length - 8} lagi`, `\nand ${beza.length - 8} more`) : '') + L('\n\nBaki stok akan ikut jumlah yang awak kira.', '\n\nStock will be set to what you counted.'), L('Simpan', 'Save'))) return;
    const r = rekod('kiraan', { items });
    if (await commit([['rekod', r]], L('Kiraan dah disimpan', 'Count saved'))) { tally = null; go('/stok'); }
  },
  async batal() {
    const r = S.rekod.find(x => x.id === route()[1]);
    if (!await ask(L('Batalkan rekod ini? Stok dan duit akan dibetulkan semula.', 'Cancel this record? Stock and money will be corrected.'), L('Batalkan', 'Cancel record'))) return;
    if (await commit([['rekod', { ...r, voidedAt: Date.now() }]], L('Rekod dah dibatalkan', 'Record cancelled'))) render();
  },
  async backup() {
    const d = { app: 'my-store', version: 1, kedai: S.tetapan.kedai || '', dibuat: new Date().toISOString(), baju: S.baju, rekod: S.rekod };
    if (await hantar(`my-store-backup-${today()}.json`, JSON.stringify(d), 'application/json') && await commit([['tetapan', { id: 'backup', value: Date.now() }]], L('Backup dah siap', 'Backup done'))) render();
  },
  'csv-rekod'() {
    const [a, b] = c.range(lap.kind, lap.day), rows = [L(['Tarikh', 'Masa', 'Jenis', 'Baju', 'Saiz/Warna', 'Helai', 'Harga/Modal sehelai (RM)', 'Patut ada', 'Kiraan sebenar', 'Duit masuk (RM)', 'Duit keluar (RM)', 'Diskaun (RM)', 'Cara bayar', 'Untuk apa', 'Nota', 'Status'], ['Date', 'Time', 'Type', 'Item', 'Size/Colour', 'Qty', 'Price/Cost each (RM)', 'Expected', 'Counted', 'Money in (RM)', 'Money out (RM)', 'Discount (RM)', 'Payment', 'Category', 'Note', 'Status'])];
    for (const r of S.rekod.filter(r => r.ts >= a && r.ts < b).sort((x, y) => x.ts - y.ts)) {
      const f = c.flow(r);
      (r.items.length ? r.items : [null]).forEach((i, n) => rows.push([dayKey(r.ts), jam(r.ts), tr(c.JENIS[r.type]), i?.name, i?.vname, i?.qty ?? '', i && r.type !== 'kiraan' ? (r.type === 'jual' ? i.price : i.cost) / 100 : '', i?.expected ?? '', i?.counted ?? '', !n && f > 0 ? f / 100 : '', !n && f < 0 ? -f / 100 : '', !n && r.disc ? r.disc / 100 : '', f ? tr(r.method) : '', tr(r.category), r.note, r.voidedAt ? L('Dibatalkan', 'Cancelled') : '']));
    }
    hantar(`my-store-rekod-${dayKey(a)}.csv`, c.csv(rows), 'text/csv');
  },
  'csv-stok'() {
    const mv = c.moves(S.rekod), rows = [L(['Baju', 'Saiz', 'Warna', 'Masuk', 'Keluar', 'Baki', 'Modal (RM)', 'Harga jual (RM)', 'Jumlah modal (RM)'], ['Item', 'Size', 'Colour', 'In', 'Out', 'Balance', 'Cost (RM)', 'Price (RM)', 'Total cost (RM)'])];
    for (const p of jualable()) for (const v of vars(p)) { const m = mv.get(v.id) || KOSONG, n = m.expected; rows.push([p.name, v.size, v.color, m.in, m.sold, n, p.cost / 100, p.price / 100, n * p.cost / 100]); }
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
  let b, err; try { b = JSON.parse(await file.text()); err = c.checkBackup(b); } catch { err = L('Fail ini tak boleh dibaca.', 'This file cannot be read.'); }
  if (err) return toast(tr(err));
  if (!await ask(L(`Backup ini ada ${b.baju.length} baju dan ${b.rekod.length} rekod.\n\nSemua data dalam phone sekarang akan diganti.`, `This backup has ${b.baju.length} items and ${b.rekod.length} records.\n\nIt will replace all data on this phone.`), L('Ganti data', 'Replace data'))) return render();
  try {
    await db.replaceAll(b.baju, b.rekod);
    if (typeof b.kedai === 'string' && b.kedai) await db.save([['tetapan', { id: 'kedai', value: b.kedai.slice(0, 40) }]]);
    S = await db.loadAll(); cart = form = tally = null; toast(L('Data dah masuk semula', 'Data restored')); go('/');
  } catch (e) { console.error(e); toast(L('Tak berjaya. Data lama masih ada.', 'That did not work. Your old data is still here.')); }
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (b && !busy) A[b.dataset.act](b.dataset.v);
});
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.in) { q = t.value; tapis(); }
  if (d.f) { form[d.f] = t.value; if (d.f === 'colors' || d.f === 'extra') { $('#kombo').innerHTML = komboHtml(); $('#kombo-wrap').hidden = !kombo().length; } }
  if (d.qty !== undefined) form.qty[d.qty] = t.value;
  if (d.unit) { cart.items[d.unit].unit = t.value; butangCart(); }
  if (d.c) { cart[d.c] = t.value; butangCart(); }
  if (d.kira) { tally.v[d.kira] = t.value; kiraDiff(); }
});
document.addEventListener('change', async e => {
  const t = e.target, file = t.files?.[0];
  if (t.dataset.set) commit([['tetapan', { id: t.dataset.set, value: t.value.trim() }]], L('Nama kedai dah disimpan', 'Shop name saved'));
  if (!file) return;
  if (t.dataset.file === 'photo') { const f = form; try { f.photo = await kecilkan(file); } catch { toast(L('Gambar ini tak boleh dibuka. Cuba gambar lain.', 'This photo cannot be opened. Try another one.')); } if (form === f) render(); }
  if (t.dataset.file === 'pulih') pulih(file);
});
document.addEventListener('toggle', e => { if (e.target.dataset?.more !== undefined && (form || cart)) (form || cart).more = e.target.open; }, true);
addEventListener('hashchange', render);
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (route()[0] === '') render(); });
let hariBuka = today(); // app dibiar terbuka lepas tengah malam
document.addEventListener('visibilitychange', () => {
  if (document.hidden || hariBuka === today()) return;
  if (lap.day === hariBuka) lap.day = today();
  if (cart?.day === hariBuka) cart.day = today();
  hariBuka = today(); if (!form) render();
});

try { S = await db.loadAll(); render(); navigator.storage?.persist?.(); }
catch (e) { console.error(e); $('#main').innerHTML = '<p class="note">App tak dapat buka simpanan phone. Kalau guna mod private/incognito, buka semula dalam mod biasa.</p>'; }
if ('serviceWorker' in navigator) {
  // Versi baru dah sampai: muat semula sendiri kalau pengguna tak tengah isi apa-apa.
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (!form && !cart?.items.length && !tally && !busy) location.reload(); }, { once: true });
  navigator.serviceWorker.register('sw.js').catch(console.error);
}
