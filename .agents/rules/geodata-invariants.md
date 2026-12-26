---
trigger: always_on
---

# geoData Architecture & Release Invariants

- **Static Offline-First Web Architecture:** No bundler, no build step, no backend server. Scripts are classic IIFEs loaded in strict order inside `index.html` exposing globals on `window.*` (do NOT convert to ES modules).
- **Never Edit Synced Android Web Assets Directly:** `android/app/src/main/assets/www/` is automatically overwritten by Gradle task `syncWebAssets` from root `index.html`, `ayuda.html`, `css/`, `js/`, `vendor/`, `thumbs/`. Edit root files only.
- **Zero API Keys for AI:** All AI features must use the zero-key clipboard + external/Custom Tabs browser flow (`js/ai-assistant.js`). Never embed API keys or add paid LLM endpoints.
- **Mandatory Web Fallback for Native Bridges:** Every call to `window.GeoDataAndroid.*` must guard existence and degrade gracefully in desktop/mobile browsers and PWAs.
- **Release & Git Hygiene:**
  - Never commit `android/.kotlin/` or temporary scratch/test files.
  - On every release bump: `versionCode` and `versionName` in `android/app/build.gradle.kts`, `WEB_APP_VERSION` in `js/app.js`, `#appVersionBadge` and `?v=` in `index.html`, `CACHE_NAME` and `?v=` in `sw.js`, and release notes in `.github/workflows/build-android-apk.yml` (title is extracted automatically from `build.gradle.kts`).
  - Run `node --check` on every modified `js/*.js` file before committing.
