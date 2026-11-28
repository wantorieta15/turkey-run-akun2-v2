# Turkey Run — Midnight Corn Maze (v2)

[![make.fun](https://make.fun/badge/turkey-run-game-01.svg)](https://make.fun/c/turkey-run-game-01)
[![rank](https://make.fun/badge/turkey-run-game-01/wantorieta15/turkey-run-game-akun2-v2/rank.svg)](https://make.fun/c/turkey-run-game-01)
[![reward](https://make.fun/badge/turkey-run-game-01/wantorieta15/turkey-run-game-akun2-v2/reward.svg)](https://make.fun/c/turkey-run-game-01)

Game kabur top-down untuk bounty **Make the best turkey escape game**
(`turkey-run-game-01`) di [make.fun](https://make.fun/c/turkey-run-game-01),
dibuat oleh [@wantorieta15](https://make.fun/u/wantorieta15). Versi 2 dari
entri yang sama: malamnya lebih terang (moonlit, bukan hitam pekat), ada
dash, combo jagung, bulu emas dan labu.

## Ceritanya

Besok adalah Thanksgiving — dan kamu adalah santapannya. Malam ini, seekor
kalkun kabur dari peternakan lewat labirin ladang jagung yang diterangi
bulan, dikejar petani bergarpu rumput dan anjingnya, menghindari oven yang
membara dan pisau ukir yang berpatroli, sampai ke gerbang hutan. Tiga
level: **Farmyard → Corn Maze → Kitchen**. Lolos dari dapur berarti bebas.

## Cara main

Buka `game/index.html` di desktop Chrome (atau `node serve.ts` lalu buka
http://localhost:8080). Tanpa build, tanpa network — semua file statis di
bawah `game/`.

| Kontrol | Aksi |
| --- | --- |
| WASD / panah | Berlari ke 4 arah |
| SHIFT | Dash — loncatan cepat (cooldown 2,5 detik) |
| ENTER / klik | Mulai / main lagi |
| R | Restart |
| P | Pause |
| M | Suara on/off |

- **Makan jagung** (+50 skor, combo sampai ×4 kalau makan beruntun).
- **Bulu emas** memberi perisai 8 detik — satu pukulan ditahan perisai,
  bukan nyawa. **Labu** mengembalikan 1 nyawa.
- **Sembunyi di jagung tinggi** — petani kehilangan jejakmu di sana
  (tulisan HIDDEN muncul di atas kalkun).
- **Hati-hati:** oven membakar, pisau ukir memotong, petani dan anjing
  menangkap. 3 nyawa; tertangkap 3 kali berarti tamat.
- **Jarak ke gerbang** terlihat di bar "TO FREEDOM" pada HUD; makin dekat,
  makin hijau barnya. Bar DASH menunjukkan kapan dash siap lagi.
- **SPOTTED!** berkedip saat petani sudah melihatmu — lari atau dash!

## Yang ada di dalam game

- Labirin yang dibuat prosedural (seeded, beda tiap level dan tiap run),
  dengan jalan pintas ekstra supaya kejar-kejaran tetap adil.
- Musuh dengan AI sendiri: petani mencari jalan (BFS) dan memburu posisi
  terakhir yang ia lihat; anjing lebih cepat tapi berhenti mengendus
  tiap beberapa detik dan berlari di tengah koridor, bukan menempel
  dinding; pisau ukir berpatroli di koridor lurus dengan jejak gerak.
- Malam diterangi bulan: kalkun membawa lingkaran cahaya hangat selebar
  300 px, lentera petani dan mulut oven menyala menembus gelap; dinding
  jagung punya tiga varian (tegak berbuah, rimbun muda, kering berdaun
  jatuh) supaya labirin tidak terasa seperti wallpaper yang diulang.
- Semua sprite digambar di canvas dengan kode (tanpa aset unduhan): kalkun
  dengan kipas bulu dan kaki yang melangkah, petani bertopi jerami membawa
  garpu rumput, anjing dengan ekor bergoyang, oven bata, jagung, bulu emas,
  labu, dan gerbang hutan.
- Suara synth WebAudio (tanpa file suara): bunyi makan jagung, chime combo
  yang naik tiap kelipatan, whoosh dash, dentuman tertangkap, dan fanfare
  saat lolos.
- Layar judul, HUD lengkap (nyawa, skor, jagung, combo, dash, level,
  jarak, waktu, perisai), layar tertangkap dengan tips dash, dan layar
  lolos dengan statistik lari.

## Yang berubah di v2

- **Terang:** tirai malam 0,46 → 0,30, cahaya pemain 230 → 300 px,
  lantai tanah hangat dan terang, jagung hijau jenuh — frame tetap
  terbaca saat dikecilkan jadi contact sheet juri.
- **Baru:** dash (SHIFT), combo jagung ×4, bulu emas (perisai 8 detik),
  labu (+1 nyawa), HUD combo + bar dash + timer perisai.
- **Keterbacaan:** kalkun, petani dan anjing digambar lebih besar;
  petani membawa garpu rumput; pisau ukir lebih besar dengan jejak gerak;
  label "sniff sniff…" anjing kini di atas pil gelap supaya tidak
  menimpa kalkun; jam di layar judul menunjukkan --:-- (run belum mulai).
- **Screenshot play:** staging kini memilih frame kejar-kejaran — 3/3
  nyawa dengan petani atau anjing cukup dekat untuk terlihat — bukan
  sekadar frame dengan skor tertinggi. Label gerbang ("FOREST →" /
  "BACK DOOR") digambar terakhir supaya tidak tertutup kalkun yang
  berdiri di pintu keluar.

## Uji lokal

```sh
node serve.ts
# buka http://localhost:8080 di desktop Chrome
```

Serahkan entrinya (di luar grader, `MAKEFUN_OUTPUT_DIR` menggantikan `/output`):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Uji determinisme (dua kali jalan harus identik):

```sh
mkdir -p out1 out2
MAKEFUN_OUTPUT_DIR=out1 node main.ts
MAKEFUN_OUTPUT_DIR=out2 node main.ts
diff -r out1 out2
```
