---
description: Project-specific visual, routing, caching, Firestore, and deployment guardrails for www.zzninety7.com (Z3BR/zzninety7.com).
---

# zzninety7.com Project Guardrails

## Visual Theme & Brand Identity
- **Dark Grey Default:** Keep the site in its dark slate-grey theme (`#181A1E` canvas, `#1F2228` alternating bands, `#252931` cards) with crisp lighter text (`#F3F5F8` primary, `#C5CBD6` body, `#F0714D` warm accent). Never revert to a white/light theme unless explicitly requested.
- **No Flash of White:** Keep `<meta name="color-scheme" content="dark" />` and an inline critical `html, body { background-color: #181a1e; color: #f3f5f8; }` block in `index.html` `<head>`, paired with `color-scheme: dark;` on `:root` in `src/styles.css`.
- **Canonical Links & Infra:**
  - Domain: `www.zzninety7.com` (registered on Namecheap)
  - GitHub: `Z3BR/zzninety7.com` (related app repo: `Z3BR/daycare-tracker-app`)
  - Support link: `https://ko-fi.com/zzninety7`
  - Cloud Run service: `zzninety7-studio` (project `lyrical-insight-z61wv`, region `us-west1` with `www.zzninety7.com` & `zzninety7.com` mapped; Firestore DB `zzninety7-db` in `us-west2`)

## Express Caching & Subpath Routing (`server.js`)
- **Never cache `index.html`:** Serve Vite's content-hashed `/assets/*` with `maxAge: '7d', immutable: true`, mount `dist/` with `{ index: false, maxAge: 0 }`, and send `Cache-Control: no-cache, no-store, must-revalidate`, `Pragma: no-cache`, and `Expires: 0` on `index.html` so CSS/UI redeploys appear immediately.
- **Subpath Trailing-Slash Redirects:** Never use `app.get('/daycare', ...)` in Express 4 to redirect to `/daycare/`—Express matches optional trailing slashes and creates an infinite 301 loop. Always check `if (req.path === '/daycare') return res.redirect(301, '/daycare/');` inside middleware before `express.static`.
- **Subpath Static Precedence & Headers:** Mount subpath static middleware (e.g., `/daycare`) **before** the SPA wildcard `app.get('*', ...)`. Set:
  - `.apk` → `Content-Type: application/vnd.android.package-archive`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`
  - `.webmanifest` → `Content-Type: application/manifest+json; charset=utf-8`
  - `sw.js` & `.html` → `Cache-Control: no-cache, must-revalidate`

## Firestore Rules & Seeding Invariants
- **Single Verified Owner Writes:** Keep owner-managed portfolio writes restricted to verified `zzninety7@gmail.com`; split `allow get` (null-safe `resource != null && resource.data.get('isPublic', false) == true`) from `allow list` (`isAdmin() || resource.data.isPublic == true`).
- **Server Seed Handoff & One-Time Migrations:** Keep the one-time `'zzninety7-studio'` → `request.auth.uid` handoff on `siteProfile/main`, route "Restore Starter Showcase" through ID-token-verified `POST /api/seed` (never client batch writes over immutable fields), and guard one-time server content migrations with `_serverMigrations/{id}` sentinel docs so owner edits or deletions are never overwritten on restart.

## Git Hygiene in Remote Home Workspace
- Keep `.gitignore` excluding `node_modules/`, `dist/`, `.env*`, and VM home-directory dotfiles (`.android/`, `.bashrc`, `.bash_logout`, `.bun/`, `.cache/`, `.config/`, `.gemini/`, `.gitconfig`, `.gradle/`, `.local/`, `.npm/`, `.profile`, `.ssh/`).
