---
name: android-native-bridge
description: Guide for extending geoData's Kotlin/WebView native bridges (Health Connect, Bluetooth, Android Intents, permissions) with clean web fallbacks and Playwright mobile verification.
---

# Android Native Bridge Guide (`geoData`)

Use this skill whenever modifying `android/app/src/main/java/com/geodata/gps/` or `android/app/src/main/AndroidManifest.xml`.

## Steps
1. **Manifest Permissions:**
   - Declare required permissions in `android/app/src/main/AndroidManifest.xml`.
   - For Google Health Connect read permissions, use `android.permission.health.READ_*` and keep `PermissionsRationaleActivity` / `ViewPermissionUsageActivity` intact.
2. **Kotlin Bridge Implementation:**
   - Add pure Jetpack/Android logic inside the dedicated helper object (e.g., `HealthConnectBridge.kt`).
   - Check partial grants using `granted.any { ... }` so missing optional permissions never block available metrics.
   - Return structured JSON (`{ ok: true/false, ... }`) rather than throwing unhandled exceptions.
3. **WebView `@JavascriptInterface` Wiring (`MainActivity.kt`):**
   - Expose methods on the `GeoDataAndroid` bridge using `lifecycleScope.launch(Dispatchers.IO)` for I/O or suspend calls.
   - Deliver results back to JS safely on the UI thread via `webView.evaluateJavascript(...)` using properly escaped JSON strings.
4. **JavaScript Caller & Web Fallback:**
   - Guard calls with `window.GeoDataAndroid && typeof window.GeoDataAndroid.<method> === 'function'`.
   - Provide a clear fallback (manual entry, file import, or informative toast) when running in web/PWA mode.
5. **Verification:**
   - Run `node --check` on all modified JS files.
   - Verify UI and bridge callbacks via Playwright in mobile viewport `360×800` by mocking `window.GeoDataAndroid`.
   - Bump `versionCode` / `versionName` in `android/app/build.gradle.kts`, `CACHE_NAME` in `sw.js`, and `?v=` query strings in `index.html` / `sw.js`.
   - Push to `main` (excluding `android/.kotlin/`) and confirm the GitHub Actions APK build completes successfully.
