# Reka bentuk: MY STORE (PWA)

**Tujuan:** peniaga baju seorang diri rekod duit keluar masuk dan stok, dan setiap hujung hari kira stok, tahu berapa terjual dan masuk, dan nampak kalau ada yang hilang.

**Dipersetujui:** seorang pengguna, satu phone, Bahasa Melayu, tanpa login, boleh offline.
**Skrin (versi 2, ikut maklum balas pengguna):** tiga bahagian sahaja: JUAL (jumlah hari ini dan butang jual), STOK (saiz, masuk, keluar, baki), UNTUNG (hari, minggu, bulan). Pilihan jarang guna disorok. Dwibahasa BM/EN.

**Pendekatan dipertimbang**
1. Data dalam phone (IndexedDB): dipilih. Tiada kos, offline. Perlu backup sendiri.
2. Data online + login: boleh kongsi, tapi setup lebih banyak. Ditolak sebab seorang pengguna.

**Keputusan pembina**
- HTML/CSS/JS biasa, tiada library, tiada langkah build.
- Semua kejadian ialah satu `rekod` (awal, masuk, jual, belanja, duitmasuk, kiraan). Stok dan duit dikira dari rekod, tak disimpan berasingan, jadi tak boleh bercanggah.
- Rekod tak dipadam, hanya ditanda batal.
- Kiraan sebenar menetapkan stok pada masa itu. Membatalkan jualan sebelum kiraan tak mengubah stok selepas kiraan.
- Duit disimpan dalam sen (nombor bulat).
- Kos baju disalin ke jualan semasa dijual; ubah kos kemudian tak ubah untung lama.
- Bayar pembekal bukan belanja dalam kiraan untung, sebab kos baju dah ditolak semasa jual.
- Nama app: MY STORE. Setiap pengguna boleh letak nama kedai sendiri di Lagi; data setiap orang duduk dalam phone masing-masing.
