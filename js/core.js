// Kiraan tulen. Tiada DOM, tiada simpanan. Semua duit dalam sen.
export const PEMBEKAL = 'Bayar pembekal';
export const JENIS = { awal: 'Stok awal', masuk: 'Stok masuk', jual: 'Jualan', belanja: 'Belanja', duitmasuk: 'Duit masuk', kiraan: 'Kiraan stok' };

export function parseSen(s) {
  let v = String(s ?? '').replace(/rm/i, '').replace(/\s/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d{0,2})?$/.test(v)) v = v.replace(/,/g, '');
  else v = v.replace(',', '.');
  if (!/^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}
export function fmtRM(sen) {
  const [a, b] = (Math.abs(sen) / 100).toFixed(2).split('.');
  return (sen < 0 ? '−' : '') + 'RM' + a.replace(/\B(?=(\d{3})+$)/g, ',') + '.' + b;
}
const p2 = n => String(n).padStart(2, '0');
export function dayKey(ts) { const d = new Date(ts); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
export function parseDay(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }

export function range(kind, key) {
  const a = parseDay(key);
  if (kind === 'minggu') a.setDate(a.getDate() - (a.getDay() + 6) % 7);
  if (kind === 'bulan') a.setDate(1);
  const b = new Date(a);
  if (kind === 'bulan') b.setMonth(b.getMonth() + 1); else b.setDate(b.getDate() + (kind === 'minggu' ? 7 : 1));
  return [a.getTime(), b.getTime()];
}
export function shift(kind, key, n) {
  const d = parseDay(key);
  if (kind === 'bulan') d.setMonth(d.getMonth() + n, 1); else d.setDate(d.getDate() + n * (kind === 'minggu' ? 7 : 1));
  return dayKey(d);
}

export const aktif = rekod => rekod.filter(r => !r.voidedAt).sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
const within = (rekod, from, to) => aktif(rekod).filter(r => r.ts >= from && r.ts < to);

export function stockMap(rekod, until = Infinity) {
  const m = new Map();
  for (const r of aktif(rekod)) {
    if (r.ts >= until) break;
    for (const i of r.items) apply(m, r.type, i);
  }
  return m;
}
function apply(m, type, i) {
  const now = m.get(i.vid) || 0;
  m.set(i.vid, type === 'kiraan' ? i.counted : now + (type === 'jual' ? -i.qty : i.qty));
}
export const dayMoves = (rekod, day) => moves(rekod, ...range('hari', day));
export function moves(rekod, from = -Infinity, to = Infinity) {
  const out = new Map();
  const row = (vid, open = 0) => { if (!out.has(vid)) out.set(vid, { open, in: 0, sold: 0, laras: 0, expected: open }); return out.get(vid); };
  for (const [vid, q] of stockMap(rekod, from)) row(vid, q);
  for (const r of within(rekod, from, to)) for (const i of r.items) {
    const x = row(i.vid);
    if (r.type === 'jual') x.sold += i.qty;
    else if (r.type === 'kiraan') x.laras += i.counted - x.expected;
    else x.in += i.qty;
    x.expected = x.open + x.in - x.sold + x.laras;
  }
  return out;
}
// Kesan sesuatu rekod pada duit: + masuk, − keluar.
export function flow(r) {
  if (r.type === 'jual' || r.type === 'duitmasuk') return r.amount;
  if (r.type === 'belanja' || (r.type === 'masuk' && r.paid)) return -r.amount;
  return 0;
}
export function cash(rekod, from = -Infinity, to = Infinity) {
  const o = { masuk: 0, keluar: 0, baki: 0, byMethod: {} };
  for (const r of within(rekod, from, to)) {
    const f = flow(r); if (!f) continue;
    const m = o.byMethod[r.method] ||= { masuk: 0, keluar: 0 }, k = f > 0 ? 'masuk' : 'keluar';
    o[k] += Math.abs(f); m[k] += Math.abs(f); o.baki += f;
  }
  return o;
}
export function summary(rekod, from, to) {
  const o = { jualan: 0, helai: 0, masukHelai: 0, kos: 0, belanja: 0, kurang: 0, lebih: 0 }, top = new Map();
  for (const r of within(rekod, from, to)) {
    if (r.type === 'jual') {
      o.jualan += r.amount;
      for (const i of r.items) {
        o.helai += i.qty; o.kos += i.cost * i.qty;
        const x = top.get(i.pid) || { pid: i.pid, name: i.name, qty: 0 };
        x.qty += i.qty; x.name = i.name; top.set(i.pid, x);
      }
    } else if (r.type === 'masuk' || r.type === 'awal') for (const i of r.items) o.masukHelai += i.qty;
    else if (r.type === 'belanja' && r.category !== PEMBEKAL) o.belanja += r.amount;
    else if (r.type === 'kiraan') for (const i of r.items) { const d = i.counted - i.expected; if (d < 0) o.kurang -= d; else o.lebih += d; }
  }
  o.untungKasar = o.jualan - o.kos; o.untungBersih = o.untungKasar - o.belanja;
  o.top = [...top.values()].sort((a, b) => b.qty - a.qty);
  return o;
}
// Kalkulator: + − × ÷, darab dan bahagi dulu. Operator tergantung di hujung diabaikan. null kalau tak boleh dikira.
export function kira(expr) {
  const t = expr.replace(/[+\-×÷.]+$/, '').match(/^-?\d*\.?\d+|[+\-×÷]|\d*\.?\d+/g);
  if (!t) return null;
  const sum = [Number(t[0])];
  for (let i = 1; i < t.length; i += 2) {
    const n = Number(t[i + 1]);
    if (t[i] === '+') sum.push(n); else if (t[i] === '-') sum.push(-n);
    else sum.push(t[i] === '×' ? sum.pop() * n : sum.pop() / n);
  }
  const r = Math.round(sum.reduce((a, b) => a + b, 0) * 100) / 100;
  return Number.isFinite(r) ? r : null;
}
// Satu tekanan butang kalkulator. baru = jawapan tadi: nombor mula semula, operator sambung.
export function tekan({ e, baru }, k) {
  if (k === 'C') return { e: '', baru: false };
  if (k === '⌫') return { e: baru ? '' : e.slice(0, -1), baru: false };
  if (k === '=') { const r = kira(e); return r === null ? { e, baru } : { e: String(r), baru: true }; }
  if ('+-×÷'.includes(k)) return { e: e ? e.replace(/[+\-×÷.]+$/, '') + k : '', baru: false };
  if (baru) e = '';
  const last = e.split(/[+\-×÷]/).pop();
  if (last.replace('.', '').length >= 9 || (k === '.' && last.includes('.'))) return { e, baru: false };
  return { e: e + (k === '.' && !last ? '0.' : k), baru: false };
}
export function csv(rows) {
  return '\ufeff' + rows.map(r => r.map(v => typeof v === 'number' ? v : '"' + String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"').join(',') + '\r\n').join('');
}
const int = v => Number.isSafeInteger(v), str = v => typeof v === 'string';
export function checkBackup(b) {
  if (!b || b.app !== 'my-store' || b.version !== 1 || !Array.isArray(b.baju) || !Array.isArray(b.rekod)) return 'Ini bukan fail backup MY STORE.';
  const okB = p => p && str(p.id) && str(p.name) && int(p.cost) && int(p.price) && (!p.photo || (str(p.photo) && p.photo.startsWith('data:image/')))
    && Array.isArray(p.variants) && p.variants.every(v => v && str(v.id) && str(v.size) && str(v.color));
  const okI = (r, i) => i && str(i.vid) && str(i.pid) && (r.type === 'kiraan' ? int(i.counted) && int(i.expected) : int(i.qty) && int(i.cost));
  const okR = r => r && str(r.id) && Object.hasOwn(JENIS, r.type) && int(r.ts) && int(r.amount) && Array.isArray(r.items) && r.items.every(i => okI(r, i));
  return b.baju.every(okB) && b.rekod.every(okR) ? null : 'Fail backup ni rosak atau tak lengkap.';
}
