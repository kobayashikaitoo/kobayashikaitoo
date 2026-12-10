# PRD — README Profil GitHub `kobayashikaitoo`

> Dokumen ini untuk dikerjakan oleh AI agent (Claude Code, Cursor, dll.). Baca seluruhnya sebelum menulis kode. Kerjakan per fase, dan berhenti di akhir tiap fase untuk verifikasi.

## 1. Ringkasan

Membuat repo profil GitHub `kobayashikaitoo/kobayashikaitoo` dengan tampilan modern dan gambar yang **ter-update otomatis** lewat GitHub Actions. Semua gambar dinamis (stats, streak, activity graph, snake) dibuat sendiri oleh script di repo ini, bukan dari layanan pihak ketiga yang sering kena rate limit. Tampilan otomatis menyesuaikan mode gelap/terang GitHub.

## 2. Konteks Pemilik

- GitHub: `kobayashikaitoo`
- Domisili: Manado, Sulawesi Utara, Indonesia
- Afiliasi: Universitas Sam Ratulangi (mahasiswa)
- Fokus: web development dan AI (frontend, backend/REST API, fullstack)
- Stack: Laravel, Next.js, React, TypeScript
- Portfolio: `https://ferdinxl.dev`
- Bahasa README: **English** untuk teks profil (audiens global). Komunikasi dengan pemilik tetap Bahasa Indonesia.

## 3. Referensi

Struktur inspirasi: repo `0xEGUEN/0xEGUEN` (bila tersedia di folder `reference/`, **read-only, jangan di-commit**; masukkan `reference/` ke `.gitignore`).

Yang dipelajari dari referensi: **arsitektur**, bukan isi.

1. Script Node menghasilkan SVG dark dan light via GitHub API/GraphQL.
2. Workflow terjadwal menjalankan script lalu mempublikasikan hasil ke branch `output`.
3. README memuat gambar lewat `raw.githubusercontent.com/.../output/*.svg` dengan `<picture>` untuk dark/light.
4. Banner hero berupa SVG buatan tangan dengan animasi CSS ringan.

**Dilarang disalin:** `frieren-pixel.png` atau aset gambar lain, teks "About Me", data pribadi (email, Instagram, Discord, nama, link) milik 0xEGUEN, serta kode script secara verbatim. Tulis implementasi sendiri dengan struktur serupa. Referensi tidak punya LICENSE.

## 4. Tujuan dan Non-Tujuan

**Tujuan**
- Profil yang rapi, ringan, dan konsisten di dark/light mode.
- Gambar stats/streak/activity/snake ter-update otomatis tiap beberapa jam.
- Mudah diubah pemilik (data pribadi terpusat, tidak tersebar di banyak file).

**Non-tujuan**
- Tidak membuat website portfolio (sudah ada di `ferdinxl.dev`).
- Tidak memakai layanan eksternal untuk stats (`github-readme-stats.vercel.app` dan sejenisnya). Badge `shields.io` dan visitor counter masih boleh.
- Tidak menyimpan token atau secret di repo.

## 5. Struktur Repo Target

```
kobayashikaitoo/
├── .github/workflows/profile.yml
├── assets/
│   ├── hero-dark.svg
│   └── hero-light.svg
├── scripts/
│   └── generate-stats.mjs
├── PRD.md
├── CLAUDE.md          (opsional, ringkasan aturan untuk agent)
├── .gitignore         (dist/, reference/, .DS_Store)
└── README.md
```

Branch: `main` (sumber) dan `output` (dibuat otomatis oleh workflow, berisi SVG hasil generate; **jangan diedit manual**).

## 6. Kebutuhan Fungsional

### 6.1 Hero banner (`assets/hero-{dark,light}.svg`)
- Ukuran sekitar 880×230 (viewBox), dibuat tangan, tanpa dependency.
- Isi (gaya hybrid matte): latar polos tanpa gradien glossy atau dot grid, pill lokasi (`KOBAYASHIKAITOO · MANADO, ID`) dengan titik hijau berdetak, nama tampil (`Friederik Ferdinand`), tagline peran, bio singkat, dan panel kode (`ferdi.config.ts`) di kanan dengan kursor typing berkedip.
- Dua versi dengan palet berbeda: gelap (latar sekitar `#0d1117`) dan terang (latar sekitar `#ffffff`). Teks harus tetap terbaca (kontras cukup).
- Tidak boleh memuat font atau resource eksternal. Gunakan font stack sistem.

### 6.2 Generator SVG (`scripts/generate-stats.mjs`)
- Node 20+, **tanpa dependency npm** (hanya `fetch` dan `node:fs`).
- Input lewat environment: `GITHUB_USERNAME`, `GITHUB_TOKEN`, `OUT_DIR` (default `dist`).
- Menghasilkan 6 file, masing-masing versi dark dan light:
  - `stats-{dark,light}.svg`: total commit, PR, issue, star, repo, ditambah panel bahasa pemrograman terbanyak.
  - `streak-{dark,light}.svg`: total kontribusi, streak saat ini, streak terpanjang beserta rentang tanggal.
  - `activity-{dark,light}.svg`: grafik kontribusi 52 minggu.
- Semua teks yang berasal dari API harus di-escape sebelum masuk SVG.
- Tangani error dengan jelas: bila API gagal atau rate limit, script keluar dengan kode non-zero dan pesan yang informatif. Jangan menulis SVG kosong atau rusak.
- Warna bahasa berasal dari tabel warna di script, dengan fallback warna netral untuk bahasa yang tidak dikenal.

### 6.3 Workflow (`.github/workflows/profile.yml`)
- Trigger: `schedule` (cron `15 */2 * * *`), `workflow_dispatch`, dan `push` ke `main`.
- Permission: `contents: write`.
- Langkah: checkout, setup Node 20, jalankan `generate-stats.mjs`, buat snake dengan `Platane/snk@v3` (versi terang dan gelap), publikasikan `dist/` ke branch `output` dengan `crazy-max/ghaction-github-pages@v4`.
- Token: `${{ secrets.GH_TOKEN || secrets.GITHUB_TOKEN }}`. Dokumentasikan bahwa `GH_TOKEN` (PAT) bersifat opsional untuk menghitung kontribusi private.
- Pin versi action ke tag mayor yang jelas.

### 6.4 README (`README.md`)
Urutan bagian:
1. Hero banner (`<picture>` dark/light) yang menautkan ke `https://ferdinxl.dev`.
2. Baris badge: Portfolio, Email, WakaTime (jika ada), dan profile views.
3. **About Me**: 2-3 kalimat plus blok ringkas (lokasi Manado, fokus web dev dan AI, sedang belajar apa).
4. **Featured Projects**: 4 project dalam tabel 2×2 (nama, deskripsi satu kalimat, teknologi, link).
5. **Tech Stack**: badge `shields.io` dikelompokkan (Languages, Frontend, Backend, Tooling). Wajib: TypeScript, React, Next.js, Laravel, PHP, Tailwind CSS, MySQL, Git, GitHub Actions.
6. **GitHub Stats**: stats, streak, activity, snake (semua `<picture>` dark/light, URL dari branch `output`).
7. **Let's Connect**: tabel kontak.

Semua gambar punya `alt` yang deskriptif. Lebar gambar 100% atau ukuran tetap yang konsisten.

## 7. Data yang Harus Dikonfirmasi Pemilik

Agent **tidak boleh mengarang** data berikut. Jika belum diisi, pakai placeholder `TODO:` yang jelas dan daftarkan di laporan akhir fase.

| Data | Nilai |
| :--- | :--- |
| Nama tampil di banner | Friederik Ferdinand |
| Tagline peran (maks. 3) | Web Developer · Full Stack Software Engineer · AI |
| Email kontak | friederikferdinand@gmail.com |
| Instagram / LinkedIn / Discord | IG `@friederikferdinandd`, LinkedIn `friederikferdinand`, Discord `0xferdi` |
| WakaTime username | `@KobayashiKaito` |
| 4 project unggulan (nama, deskripsi, tech, link) | LaundryKu, KampusStore, My-Portfolio-Website, Warteg Business Manager (diisi di `README.md`) |
| Gaya warna aksen | default biru `#0969da` / `#58a6ff` |

## 8. Fase Pengerjaan

**Fase 1: Fondasi.** Buat struktur folder, `.gitignore`, kerangka `README.md` dengan placeholder, dan workflow. *Selesai bila:* workflow lolos lint YAML dan README tampil tanpa error Markdown.

**Fase 2: Hero banner.** Buat `hero-dark.svg` dan `hero-light.svg`. *Selesai bila:* kedua SVG valid (bisa dibuka di browser) dan terbaca di kedua mode.

**Fase 3: Generator.** Tulis `generate-stats.mjs` bertahap: stats, streak, activity. *Selesai bila:* `node scripts/generate-stats.mjs` lokal dengan token menghasilkan 6 SVG valid di `dist/`, dan 6 file itu tampil benar bila dibuka di browser.

**Fase 4: Integrasi.** Sambungkan README ke URL branch `output`, lalu dokumentasikan langkah setup di bagian akhir `CLAUDE.md`. *Selesai bila:* workflow dijalankan manual, branch `output` terbentuk, dan semua gambar tampil di README.

**Fase 5: Polish.** Rapikan spasi, alt text, dan konsistensi warna, lalu isi semua `TODO` dengan data dari pemilik.

## 9. Kriteria Penerimaan

- [ ] Repo bernama `kobayashikaitoo/kobayashikaitoo`, publik, dan README tampil di profil.
- [ ] Workflow sukses (hijau) saat `workflow_dispatch` dan menghasilkan branch `output` dengan 6 SVG stats ditambah 2 SVG snake.
- [ ] Semua gambar tampil benar di mode gelap **dan** terang.
- [ ] Tidak ada secret, token, atau data pribadi milik orang lain di repo.
- [ ] Tidak ada aset atau teks yang disalin dari repo referensi.
- [ ] Script berjalan tanpa `npm install`.
- [ ] Tidak ada `TODO` tersisa di README pada rilis akhir.

## 10. Aturan untuk Agent

1. Kerjakan satu fase sekali jalan, lalu laporkan hasil dan apa yang perlu diverifikasi manual.
2. Jangan mengubah branch `output` atau melakukan force-push tanpa diminta.
3. Jangan menambah dependency, framework, atau tool baru tanpa persetujuan.
4. Bila ada data pemilik yang belum diketahui, gunakan placeholder dan tanyakan, jangan menebak.
5. Jangan menjalankan perintah yang butuh token pribadi kecuali pemilik menyediakannya lewat environment lokal. Jangan pernah menulis token ke file.
6. Pesan commit singkat dan deskriptif, satu fase satu atau beberapa commit kecil.

## 11. Setup Manual oleh Pemilik (di luar tugas agent)

1. Buat repo kosong `kobayashikaitoo/kobayashikaitoo` di GitHub (publik).
2. Settings → Actions → General → Workflow permissions → **Read and write permissions**.
3. (Opsional) Settings → Secrets → tambahkan `GH_TOKEN` berisi personal access token.
4. Push kode dari agent, lalu jalankan workflow manual lewat tab Actions.