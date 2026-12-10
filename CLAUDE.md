# CLAUDE.md

Panduan ringkas untuk AI agent dan kontributor pada repo profil GitHub `kobayashikaitoo/kobayashikaitoo`. Spesifikasi lengkap ada di `PRD.md`.

## Arsitektur Repo

- `main`: branch sumber (`README.md`, `assets/hero-{dark,light}.svg`, `scripts/generate-stats.mjs`, `.github/workflows/profile.yml`).
- `output`: branch hasil generate otomatis oleh GitHub Actions berisi SVG stats/streak/activity/wakatime dan 2 SVG snake. **Jangan pernah mengedit branch `output` secara manual.**
- `dist/`: folder output lokal untuk tes `generate-stats.mjs` (diabaikan di `.gitignore`).
- `reference/`: folder referensi lokal jika ada (read-only, diabaikan di `.gitignore`, tidak boleh di-commit).

## Aturan Kerja

1. Jangan menambahkan dependency npm atau framework baru tanpa persetujuan pemilik. `scripts/generate-stats.mjs` hanya memakai API bawaan Node 20+ (`fetch`, `node:fs`, `node:path`).
2. Jangan pernah menulis token, PAT, atau secret ke dalam file repo.
3. Jangan mengarang data pemilik (nama, kontak, project, statistik). Gunakan placeholder `TODO:` yang jelas jika data belum dikonfirmasi.
4. Semua gambar di `README.md` wajib mendukung mode gelap dan terang lewat `<picture>` (`prefers-color-scheme: dark` dan `light`) dan memiliki atribut `alt` yang deskriptif.
5. Jangan menyalin aset atau teks secara verbatim dari repo referensi.
6. Hindari `force-push` dan jangan menyentuh branch `output` secara manual.

## Setup dan Cara Menjalankan Workflow

### 1. Pengaturan di GitHub Repository
1. Pastikan repo `kobayashikaitoo/kobayashikaitoo` bersifat **Public**.
2. Buka **Settings -> Actions -> General -> Workflow permissions**, pilih **Read and write permissions**, lalu simpan.
3. (Opsional) Buka **Settings -> Secrets and variables -> Actions -> New repository secret**:
   - `GH_TOKEN`: Personal Access Token (`read:user`, `repo`) agar kontribusi private ikut terhitung. Jika tidak ditambahkan, workflow otomatis memakai `GITHUB_TOKEN` bawaan.
   - `WAKATIME_API_KEY`: API key WakaTime untuk membuat `wakatime-dark.svg` dan `wakatime-light.svg`.

### 2. Tes Generator Secara Lokal
Jalankan di PowerShell dengan token lokal (jangan simpan token di file):

```powershell
$env:GITHUB_USERNAME = "kobayashikaitoo"
$env:GITHUB_TOKEN = "ghp_your_token_here"
node scripts/generate-stats.mjs
```

Buka 6 file SVG hasil generate di `dist/` lewat browser untuk memeriksa tampilan mode gelap dan terang.

### 3. Deploy dan Publikasi Branch `output`
1. Commit dan push perubahan di branch `main` ke GitHub.
2. Buka tab **Actions** di GitHub, pilih workflow **Update Profile Stats**, lalu klik **Run workflow**.
3. Tunggu hingga workflow selesai (status hijau). Branch `output` akan terbentuk otomatis berisi:
   - `stats-dark.svg`, `stats-light.svg`
   - `streak-dark.svg`, `streak-light.svg`
   - `activity-dark.svg`, `activity-light.svg`
   - `wakatime-dark.svg`, `wakatime-light.svg` (jika `WAKATIME_API_KEY` diisi)
   - `snake-dark.svg`, `snake-light.svg`
4. Buka halaman profil `https://github.com/kobayashikaitoo` dalam mode gelap dan terang untuk memastikan semua gambar tampil normal.
