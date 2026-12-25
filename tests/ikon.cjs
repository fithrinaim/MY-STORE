const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(), p = await b.newPage();
for (const [n, s, k] of [['180', 180, .8], ['192', 192, .8], ['512', 512, .8], ['maskable', 512, .62]]) {
  await p.setViewportSize({ width: s, height: s });
  await p.setContent(`<body style="margin:0;background:#7a1740;display:grid;place-items:center;height:100vh"><svg width="${s * k}" viewBox="0 0 100 100"><path d="M50 6 L82 32 V88 Q82 94 76 94 H24 Q18 94 18 88 V32Z" fill="#fff"/><circle cx="50" cy="26" r="6" fill="#7a1740"/><path d="M40 44 L26 53 L32 64 L37 61 V83 H63 V61 L68 64 L74 53 L60 44 Q50 54 40 44Z" fill="#7a1740"/></svg>`);
  await p.screenshot({ path: `${__dirname}/../icons/${n}.png` }); }
await b.close(); })();
