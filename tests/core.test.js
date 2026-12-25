import test from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../js/core.js';
const t = (d, h = 10) => new Date(2026, 0, d, h).getTime();
let n = 0;
const r = (type, ts, o = {}) => ({ id: 'r' + ++n, type, ts, items: [], amount: 0, ...o });
const it = (vid, qty, o = {}) => ({ pid: 'p', vid, qty, cost: 2000, price: 5000, name: 'Kurung', ...o });

test('parseSen', () => {
  for (const [s, v] of [['12.50', 1250], ['12,50', 1250], ['RM 1,200', 120000], ['1,200.5', 120050], ['0.29', 29], ['0', 0], ['.5', 50]]) assert.equal(c.parseSen(s), v, s);
  for (const s of ['', 'abc', '-5', '1.234', '1.2.3']) assert.equal(c.parseSen(s), null, s);
});
test('fmtRM', () => { assert.equal(c.fmtRM(120050), 'RM1,200.50'); assert.equal(c.fmtRM(-5), '−RM0.05'); });

const base = () => [r('awal', t(1), { items: [it('M', 10)] }), r('masuk', t(2, 9), { items: [it('M', 5)], amount: 10000, paid: true, method: 'Tunai' }),
  r('jual', t(2, 12), { items: [it('M', 3)], amount: 14000, method: 'QR' })];
test('audit harian: 10 + 5 - 3 = 12', () => {
  assert.deepEqual(c.dayMoves(base(), '2026-01-02').get('M'), { open: 10, in: 5, sold: 3, laras: 0, expected: 12 });
});
test('kiraan menetapkan stok; batal jualan lama tak ubah stok semasa', () => {
  const x = base(); x.push(r('kiraan', t(2, 21), { items: [{ pid: 'p', vid: 'M', expected: 12, counted: 11 }] }));
  assert.equal(c.stockMap(x).get('M'), 11);
  assert.equal(c.dayMoves(x, '2026-01-02').get('M').laras, -1);
  assert.equal(c.summary(x, ...c.range('hari', '2026-01-02')).kurang, 1);
  x[2].voidedAt = t(3); assert.equal(c.stockMap(x).get('M'), 11);
  x.push(r('jual', t(3), { items: [it('M', 1)], amount: 5000 })); assert.equal(c.stockMap(x).get('M'), 10);
});
test('masuk, keluar, baki sejak mula', () => {
  const x = base(); x.push(r('kiraan', t(3), { items: [{ pid: 'p', vid: 'M', expected: 12, counted: 11 }] }));
  assert.deepEqual(c.moves(x).get('M'), { open: 0, in: 15, sold: 3, laras: -1, expected: 11 });
});
test('batal jualan pulangkan stok dan duit', () => {
  const x = base(); x[2].voidedAt = 1;
  assert.equal(c.stockMap(x).get('M'), 15); assert.equal(c.cash(x).masuk, 0);
});
test('duit dan untung', () => {
  const x = [...base(), r('belanja', t(2), { amount: 1000, category: 'Sewa', method: 'Tunai' }),
    r('belanja', t(2), { amount: 9999, category: c.PEMBEKAL, method: 'Tunai' }), r('duitmasuk', t(2), { amount: 500, method: 'Tunai' }),
    r('masuk', t(2), { items: [it('M', 1)], amount: 7777, paid: false })];
  const k = c.cash(x, ...c.range('hari', '2026-01-02'));
  assert.equal(k.masuk, 14500); assert.equal(k.keluar, 20999); assert.equal(k.baki, -6499);
  assert.deepEqual(k.byMethod.QR, { masuk: 14000, keluar: 0 });
  const s = c.summary(x, ...c.range('hari', '2026-01-02'));
  assert.equal(s.jualan, 14000); assert.equal(s.helai, 3); assert.equal(s.masukHelai, 6);
  assert.equal(s.untungKasar, 8000); assert.equal(s.belanja, 1000); assert.equal(s.untungBersih, 7000);
  assert.deepEqual(s.top, [{ pid: 'p', name: 'Kurung', qty: 3 }]);
});
test('julat minggu mula Isnin, bulan lintas tahun', () => {
  const [a, b] = c.range('minggu', '2026-01-04'); // Ahad
  assert.equal(c.dayKey(a), '2025-12-29'); assert.equal(c.dayKey(b), '2026-01-05');
  assert.equal(c.shift('bulan', '2026-01-31', 1), '2026-02-01'); assert.equal(c.shift('bulan', '2026-01-31', -1), '2025-12-01');
});
test('kalkulator', () => {
  for (const [e, v] of [['89.9×2', 179.8], ['10+5×2', 20], ['100-59.9', 40.1], ['0.1+0.2', 0.3], ['-5+8', 3], ['10÷4', 2.5], ['50+', 50], ['5÷0', null], ['', null]]) assert.equal(c.kira(e), v, e);
  const taip = (ks, s = { e: '', baru: false }) => [...ks].reduce(c.tekan, s);
  assert.equal(taip('100-59.9=').e, '40.1');
  assert.equal(taip('5+×2').e, '5×2');       // tukar operator
  assert.equal(taip('1.2.3').e, '1.23');     // satu titik sahaja
  assert.equal(taip('2×3=7').e, '7');        // nombor selepas = mula semula
  assert.equal(taip('2×3=+1=').e, '7');      // operator selepas = sambung
  assert.equal(taip('12⌫+⌫3').e, '13'); assert.equal(taip('12C').e, '');
  assert.equal(taip('2-5=+1=').e, '-2');
});
test('csv selamat untuk Excel', () => {
  assert.equal(c.csv([['a"b', '=1+1', -5, 'x,y']]), '\ufeff"a""b","\'=1+1",-5,"x,y"\r\n');
});
test('backup rosak ditolak', () => {
  const ok = { app: 'my-store', version: 1, baju: [{ id: 'p', name: 'K', cost: 1, price: 2, variants: [{ id: 'M', size: 'M', color: '' }] }], rekod: base() };
  assert.equal(c.checkBackup(ok), null);
  for (const bad of [null, {}, { ...ok, app: 'x' }, { ...ok, baju: [{}] }, { ...ok, rekod: [{ id: 'x', type: 'jual', ts: 'x', items: [] }] },
    { ...ok, rekod: [r('jual', 1, { items: [{ vid: 'M' }] })] }, { ...ok, baju: [{ ...ok.baju[0], photo: 'http://x' }] }]) assert.ok(c.checkBackup(bad));
});
