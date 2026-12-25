const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..'), out = process.env.SHOTS || require('os').tmpdir();
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, s) => { let f = decodeURIComponent(q.url.split('?')[0]).replace('/app/', '/'); if (f === '/') f = '/index.html';
  fs.readFile(path.join(root, path.normalize(f)), (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'text/plain' }); s.end(d); }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/app/`;
  const b = await chromium.launch(), x = await b.newContext({ ...devices['Pixel 7'], acceptDownloads: true }), p = await x.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  const act = (a, v) => p.click(`[data-act="${a}"]${v === undefined ? '' : `[data-v="${v}"]`}`), has = async t => { await p.getByText(t).first().waitFor({ timeout: 4000 }); };
  const shot = async n => { await p.waitForTimeout(150); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'melebar: ' + n); await p.screenshot({ path: `${out}/${n}.png` }); };
  await p.goto(url); await p.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }); return navigator.serviceWorker.ready; });
  await p.click('text=Tambah baju pertama');
  await p.fill('#nm', 'Kurung <b>Mawar</b>'); await p.fill('#ks', '35'); await p.fill('#hg', '89,90');
  await act('saiz', 'M'); await act('saiz', 'L'); await p.fill('#wr', 'Merah, Hitam');
  assert.equal(await p.locator('[data-qty]').count(), 4);
  await p.fill('[data-qty="m|merah"]', '10'); await p.fill('[data-qty="l|hitam"]', '2'); await shot('borang');
  await act('simpan-baju'); await has('Kurung <b>Mawar</b>'); await has('10 helai');
  // masuk 5 M Merah, kos baru
  await p.goto(url + '#/masuk'); await act('buka'); await act('tambah'); await p.click('text=Seterusnya');
  for (let i = 0; i < 4; i++) await act('lagi1'); await p.fill('#u0', '36'); await act('simpan-cart'); await has('+RM0.00').catch(() => {}); await has('−RM180.00');
  // jual 3 dengan diskaun, tekan dua kali
  await p.click('text="Jual"'); await act('buka'); for (let i = 0; i < 3; i++) await act('tambah'); await shot('jual'); await p.click('text=Seterusnya');
  await p.fill('#ds', '9.70'); await act('cara', 'QR'); await shot('semak'); await p.locator('[data-act=simpan-cart]').dblclick(); await has('RM260.00');
  await p.waitForTimeout(300); assert.equal(await p.locator('a.row:has-text("Jualan")').count(), 1, 'jualan berganda'); 
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(3300); await shot('hari-ini');
  // jual melebihi stok
  await p.click('text="Jual"'); await act('buka'); const lh = p.locator('[data-act=tambah]', { hasText: 'L · Hitam' }); for (let i = 0; i < 3; i++) await lh.click();
  await p.click('text=Seterusnya'); await act('simpan-cart'); await has('ada 2, jual 3'); await p.click('dialog button[value="0"]'); await act('kurang', 0); await act('kurang', 0); await act('kurang', 0); await has('Belum pilih baju');
  // belanja
  await p.goto(url + '#/belanja'); await p.fill('#am', '15'); await act('simpan-duit'); await has('RM65.00'); await shot('duit');
  // tutup hari
  await p.goto(url + '#/tutup'); await has('patut ada 12'); await has('Pagi 0 + masuk 15 − jual 3');
  await p.locator('[data-kira]').first().fill('11'); await act('semua-betul'); await has('Kurang 1'); await shot('tutup');
  await act('simpan-kira'); await p.click('dialog button[value="1"]'); await has('Untung bersih'); await has('RM137.00'); await p.waitForTimeout(3300); await shot('laporan');
  const dl = async a => { const [d] = await Promise.all([p.waitForEvent('download'), act(a)]); return fs.readFileSync(await d.path(), 'utf8'); };
  assert.match(await dl('csv-rekod'), /"Kiraan stok".*12,11/); assert.match(await dl('csv-stok'), /"M","Merah",11,36/);
  // backup, rosak, offline, pulih
  await p.goto(url + '#/lagi'); await p.fill('#kd', 'Butik Seri'); await p.press('#kd', 'Tab'); await p.waitForTimeout(200); const bk = await dl('backup');
  await p.waitForTimeout(200); await p.setInputFiles('#rs', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await has('bukan fail backup');
  await p.goto(url + '#/'); await p.waitForTimeout(200); await p.click('a.row:has-text("Jualan")'); await act('batal'); await p.click('dialog button[value="1"]'); await has('Dibatalkan pada');
  await p.goto(url + '#/stok'); await has('13 helai');
  await x.setOffline(true); await p.reload(); await has('13 helai');
  await p.goto(url + '#/lagi'); await p.setInputFiles('#rs', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(bk) }); await p.click('dialog button[value="1"]'); await has('Butik Seri'); await has('RM260.00');
  // ubah baju: tambah saiz, kekal yang lama
  await p.goto(url + '#/stok'); await p.click('.list a'); await p.click('text="Ubah"'); await act('saiz', 'XL'); await p.fill('[data-qty="xl|"]', '4'); await act('simpan-baju'); await has('4 helai'); await has('11 helai');
  await p.emulateMedia({ colorScheme: 'dark' }); await p.goto(url + '#/'); await shot('gelap');
  assert.deepEqual(errs, []); console.log('E2E LULUS'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
