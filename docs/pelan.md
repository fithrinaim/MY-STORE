# Pelan pembinaan

Fail: `js/core.js` (kiraan tulen), `js/db.js` (IndexedDB), `js/app.js` (skrin), `sw.js` (offline), `tests/`.

- [x] 1. Kiraan stok, duit, untung, CSV, semakan backup, dengan ujian `npm test`
- [x] 2. Simpanan IndexedDB, satu transaksi untuk setiap simpanan
- [x] 3. Skrin dan aliran
- [x] 4. Manifest, ikon, service worker
- [x] 5. Ujian browser saiz phone: `node tests/e2e.cjs`

Fokus semakan: jual melebihi stok; tekan Simpan dua kali; "1,200" vs "12,50"; nama baju ada `<` atau `=`; backup rosak tak boleh padam data; batal jualan selepas kiraan.
