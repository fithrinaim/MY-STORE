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
  await p.click('main >> text=Tambah baju');
  await p.fill('#nm', 'Kurung <b>Mawar</b>'); await p.fill('#ks', '35'); await p.fill('#hg', '89,90');
  await act('saiz', 'M'); await act('saiz', 'L'); await p.click('summary'); await p.fill('#wr', 'Merah, Hitam');
  assert.equal(await p.locator('[data-qty]').count(), 4);
  await p.fill('[data-qty="m|merah"]', '10'); await p.fill('[data-qty="l|hitam"]', '2'); await shot('borang');
  await act('simpan-baju'); await has('Kurung <b>Mawar</b>'); await p.locator('td:text-is("10")').first().waitFor();
  // masuk 5 M Merah, kos baru
  await p.goto(url + '#/masuk'); await p.locator('[data-act=tambah]').first().click(); await p.click('text=Seterusnya');
  for (let i = 0; i < 4; i++) await act('lagi1'); await p.fill('#u0', '36'); await act('simpan-cart'); await p.waitForURL('**/#/stok'); await p.goto(url + '#/'); await has('−RM180.00');
  // jual 3 dengan diskaun, tekan dua kali
  await p.click('text="JUAL" >> nth=0'); for (let i = 0; i < 4; i++) await p.locator('[data-act=tambah]').first().click();
  await act('batal-cart'); await p.click('dialog button[value="1"]'); await p.waitForTimeout(100); assert.equal(await p.locator('#bar').textContent(), '');
  for (let i = 0; i < 4; i++) await p.locator('[data-act=tambah]').first().click(); await p.locator('[data-act=tolak]').first().click(); await has('3 helai · RM269.70');
  await act('kalk'); assert.equal(await p.locator('.skrin b').textContent(), '269.7'); for (const k of ['-', '9', '.', '7', '=']) await act('kekunci', k); assert.equal(await p.locator('.skrin b').textContent(), '260'); await shot('kalkulator'); await act('tutup-kalk');
  await shot('jual'); await p.click('text=Seterusnya');
  await p.click('summary'); await p.fill('#ds', '9.70'); await act('bagi', 100); await has('Tak cukup lagi'); await p.fill('#gv', '300'); await has('Pulangkan baki'); await has('RM40.00'); await p.waitForTimeout(3300); await p.locator('#gv').scrollIntoViewIfNeeded(); await shot('baki'); await act('cara', 'QR'); await shot('semak'); await p.locator('[data-act=simpan-cart]').dblclick(); await has('RM260.00');
  await p.waitForTimeout(300); assert.equal(await p.locator('a.row:has-text("Jualan")').count(), 1, 'jualan berganda'); 
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(3300); await shot('hari-ini');
  // jual melebihi stok
  await p.click('text="JUAL" >> nth=0'); const lh = p.locator('[data-act=tambah][aria-label$="L · Hitam"]'); for (let i = 0; i < 3; i++) await lh.click();
  await p.click('text=Seterusnya'); await act('simpan-cart'); await has('ada 2, jual 3'); await p.click('dialog button[value="0"]'); await act('kurang', 0); await act('kurang', 0); await act('kurang', 0); await has('Belum pilih baju');
  // belanja
  await p.goto(url + '#/belanja'); await p.fill('#am', '15'); await act('simpan-duit'); await has('RM65.00');
  // tutup hari
  await p.goto(url + '#/tutup'); await has('patut ada 12'); await has('Pagi tadi 0, masuk 15, jual 3');
  await p.locator('[data-kira]').first().fill('11'); await act('semua-betul'); await has('Kurang 1'); await shot('tutup');
  await act('simpan-kira'); await p.click('dialog button[value="1"]'); await has('Hilang 1 masa kira'); await p.waitForTimeout(3300); await shot('stok'); await p.click('nav >> text=UNTUNG'); await has('RM137.00'); await shot('untung'); await p.locator('main details').last().locator('summary').click();
  const dl = async a => { const [d] = await Promise.all([p.waitForEvent('download'), act(a)]); return fs.readFileSync(await d.path(), 'utf8'); };
  assert.match(await dl('csv-rekod'), /"Kira stok".*12,11/); assert.match(await dl('csv-stok'), /"M","Merah",15,3,11,36/);
  // backup, rosak, offline, pulih
  await p.goto(url + '#/lagi'); await p.fill('#kd', 'Butik Seri'); await p.press('#kd', 'Tab'); await p.waitForTimeout(200); const bk = await dl('backup');
  await p.waitForTimeout(200); await p.setInputFiles('#rs', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') }); await has('bukan fail backup');
  await p.goto(url + '#/'); await p.waitForTimeout(200); await p.click('a.row:has-text("Jualan")'); await act('batal'); await p.click('dialog button[value="1"]'); await has('dah dibatalkan pada');
  await p.goto(url + '#/stok'); await has('baki 13 helai');
  await x.setOffline(true); await p.reload(); await has('baki 13 helai');
  await p.goto(url + '#/lagi'); await p.setInputFiles('#rs', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from(bk) }); await p.click('dialog button[value="1"]'); await has('Butik Seri'); await has('RM260.00');
  // ubah baju: tambah saiz, kekal yang lama
  await p.goto(url + '#/stok'); await p.click('.card a'); await p.click('text="Ubah"'); await act('saiz', 'XL'); await p.fill('[data-qty="xl|"]', '4'); await act('simpan-baju'); await p.locator('td:text-is("4")').first().waitFor(); await p.locator('td:text-is("11")').waitFor();
  // Inggeris: tiada perkataan Melayu tertinggal pada mana-mana skrin
  await act('bahasa', 'en'); await p.goto(url + '#/stok'); await has('STOCK IN'); const pid = (await p.locator('.card a').first().getAttribute('href')).split('/')[2];
  await p.goto(url + '#/'); const rid = (await p.locator('.list a').first().getAttribute('href')).split('/')[2];
  for (const h of ['', 'stok', 'untung', 'jual', 'masuk', 'belanja', 'duit-masuk', 'tutup', 'lagi', 'baju-baru', 'baju/' + pid, 'baju-ubah/' + pid, 'rekod/' + rid]) {
    await p.goto(url + '#/' + h); await p.waitForTimeout(80);
    const m = (await p.evaluate(() => ['top','main','bar','nav'].map(i => document.getElementById(i).textContent).join(' ') + [...document.querySelectorAll('[placeholder],[aria-label]')].map(e => (e.placeholder || '') + ' ' + (e.ariaLabel || '')).join(' '))).match(/\b(helai|stok|baju|duit|untung|jual|baki|tambah|simpan|masuk|keluar|saiz|warna|hari|belum|tarikh|nota|kira|modal|harga|berapa)\b/i);
    assert.equal(m, null, h + ': ' + m?.[0]); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'melebar ' + h); }
  await p.goto(url + '#/untung'); await shot('english');
  await p.emulateMedia({ colorScheme: 'dark' }); await p.goto(url + '#/'); await shot('gelap');
  assert.deepEqual(errs, []); console.log('E2E LULUS'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
