---
name: sync-subpath-pwa
description: >-
  Shallow-clones a GitHub repository containing a built PWA and Android APK
  under docs/ and screenshots/icons under assets/, integrates them into a
  subpath (such as /daycare/) of an Express + Vite website, redeploys to Cloud
  Run, and verifies all live routes and headers. Use when updating or adding a
  hosted subpath PWA/APK release on zzninety7.com or a similar Express site.
---

# Sync Subpath PWA & APK Release

Use this procedure whenever pulling a fresh release of a GitHub-hosted PWA/APK
(such as `Z3BR/daycare-tracker-app`) into a subpath on an Express + Vite site.

## Steps

1. **Shallow-clone outside the workspace** (never inside the site repo):
   ```bash
   rm -rf /tmp/<repo-name>
   gh repo clone <owner>/<repo-name> /tmp/<repo-name> -- --depth=1
   ```
2. **Copy `docs/` and curated `assets/` into `public/`**:
   ```bash
   mkdir -p public/<subpath> public/images/<subpath>
   cp -r /tmp/<repo-name>/docs/. public/<subpath>/
   cp /tmp/<repo-name>/assets/play-store-icon-512.png public/images/<subpath>/icon-512.png
   # Copy selected screenshots from /tmp/<repo-name>/assets/screenshots/raw/
   ```
3. **Verify relative PWA asset paths**:
   Inspect `public/<subpath>/manifest.webmanifest`, `public/<subpath>/sw.js`,
   and `public/<subpath>/index.html` to confirm `start_url`, `scope`, icons,
   scripts, and stylesheets use relative `./` paths (not root-absolute `/` paths
   that break under `/<subpath>/`).
4. **Verify Express subpath middleware (`server.js`)**:
   - Exact trailing-slash redirect middleware (`if (req.path === '/<subpath>') return res.redirect(301, '/<subpath>/');` — never `app.get('/<subpath>', ...)`).
   - `express.static(path.join(__dirname, 'public', '<subpath>'))` mounted **before** the SPA wildcard `app.get('*', ...)`.
   - Headers: `.apk` (`application/vnd.android.package-archive`, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`), `.webmanifest` (`application/manifest+json; charset=utf-8`), and `sw.js`/`.html` (`Cache-Control: no-cache, must-revalidate`).
5. **Clean temp clone, build, and redeploy**:
   ```bash
   rm -rf /tmp/<repo-name>
   bun run build && node --check server.js
   ```
   Deploy via `cloud-run-deploy` (`--source . --no-build --base-image=nodejs22 --run-upload`).
6. **Verify every live route before reporting success**:
   ```bash
   BASE="https://<service-url>"
   curl -sI "${BASE}/" | grep -iE 'HTTP/|cache-control'
   curl -sI "${BASE}/<subpath>" | grep -iE 'HTTP/|location'
   curl -sI "${BASE}/<subpath>/" | grep -iE 'HTTP/|content-type|cache-control'
   curl -sI "${BASE}/<subpath>/manifest.webmanifest" | grep -iE 'HTTP/|content-type'
   curl -sI "${BASE}/<subpath>/downloads/<file>.apk" | grep -iE 'HTTP/|content-type|content-disposition|content-length'
   curl -sI "${BASE}/<subpath>/privacy-policy.html" | grep -iE 'HTTP/|content-type'
   ```
   Confirm `/` has `no-cache, no-store`, `/<subpath>` returns `301` → `/<subpath>/`,
   `/<subpath>/` returns `200` (not `301`), and the APK returns `200` with
   `Content-Disposition: attachment`.
7. **Commit and push** updated assets and code to `origin main` if requested.
