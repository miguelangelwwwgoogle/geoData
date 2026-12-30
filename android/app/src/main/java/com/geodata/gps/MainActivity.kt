package com.geodata.gps

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.ExifInterface
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.browser.customtabs.CustomTabsIntent
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.exifinterface.media.ExifInterface as AndroidXExifInterface
import androidx.health.connect.client.PermissionController
import androidx.webkit.WebViewAssetLoader
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream

/**
 * Pure native Android WebView shell (zero Capacitor) for geoData GPS.
 * Bundles the entire web app locally via WebViewAssetLoader (100% offline capable),
 * keeps system status/nav bars visible (safe below camera cutout & clock on Android 15+),
 * and exposes Foreground GPS Recording Service and Google Health Connect (HR, Steps, Calories, SpO2)
 * via window.GeoDataAndroid.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val mainScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private var pendingFileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var pendingCameraPhotoUri: Uri? = null
    private var pendingCameraPhotoName: String = ""
    @Volatile
    private var pendingCameraDiarySubdir: String = ""
    private var pendingCameraTempFile: File? = null
    @Volatile
    private var lastPickedPhotoMetaJson: String = ""
    private var pendingHealthPermCallbackId: String? = null
    private var pendingLargeJsonCallbackId: String? = null
    private var pendingIncomingGpxJson: String? = null
    private var pendingIncomingGeoJson: String? = null
    private var webPageFinished: Boolean = false
    private var lastBackPressAt: Long = 0L

    private val largeJsonPickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cbId = pendingLargeJsonCallbackId
        pendingLargeJsonCallbackId = null
        if (cbId.isNullOrBlank()) return@registerForActivityResult
        val uri = result.data?.data
        if (result.resultCode != RESULT_OK || uri == null) {
            deliverNativeCallback(cbId, """{"ok":false,"cancelled":true}""")
            return@registerForActivityResult
        }
        Thread {
            try {
                val outFile = java.io.File(cacheDir, "geodata_import.json")
                if (outFile.exists()) outFile.delete()
                var fileName = "cronologia.json"
                try {
                    contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                        if (c.moveToFirst()) {
                            val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                            if (idx >= 0) {
                                val nm = c.getString(idx)
                                if (!nm.isNullOrBlank()) fileName = nm
                            }
                        }
                    }
                } catch (_: Exception) {}
                var totalBytes = 0L
                contentResolver.openInputStream(uri)?.use { input ->
                    java.io.FileOutputStream(outFile).use { output ->
                        val buf = ByteArray(65536)
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            output.write(buf, 0, n)
                            totalBytes += n
                        }
                        output.flush()
                    }
                } ?: throw IllegalStateException("No se pudo abrir el stream del archivo.")
                if (totalBytes <= 0L) throw IllegalStateException("El archivo seleccionado está vacío (0 bytes).")
                val payload = org.json.JSONObject().apply {
                    put("ok", true)
                    put("url", "https://appassets.androidplatform.net/geodata-temp/geodata_import.json?t=${System.currentTimeMillis()}")
                    put("sizeBytes", totalBytes)
                    put("fileName", fileName)
                }.toString()
                deliverNativeCallback(cbId, payload)
            } catch (e: Exception) {
                val errPayload = org.json.JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Error leyendo archivo")
                }.toString()
                deliverNativeCallback(cbId, errPayload)
            }
        }.start()
    }

    private val locationPermLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { /* Permissions handled gracefully by GPS service & WebView */ }

    private fun capturePickedPhotoMeta(uri: Uri, fromCamera: Boolean, knownName: String = "") {
        try {
            var dispName = knownName
            var relPath = if (fromCamera) "Pictures/geoData" else ""
            val cols = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                arrayOf(MediaStore.Images.Media.DISPLAY_NAME, MediaStore.Images.Media.RELATIVE_PATH)
            } else {
                arrayOf(MediaStore.Images.Media.DISPLAY_NAME)
            }
            try {
                contentResolver.query(uri, cols, null, null, null)?.use { c ->
                    if (c.moveToFirst()) {
                        val nIdx = c.getColumnIndex(MediaStore.Images.Media.DISPLAY_NAME)
                        if (nIdx >= 0) {
                            val v = c.getString(nIdx)
                            if (!v.isNullOrBlank()) dispName = v
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            val rIdx = c.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH)
                            if (rIdx >= 0) {
                                val rp = c.getString(rIdx)
                                if (!rp.isNullOrBlank()) relPath = rp.trimEnd('/')
                            }
                        }
                    }
                }
            } catch (_: Exception) {}
            val json = JSONObject().apply {
                put("uri", uri.toString())
                put("fileName", dispName)
                put("relativePath", relPath)
                put("fromCamera", fromCamera)
                put("pickedAt", System.currentTimeMillis())
            }
            lastPickedPhotoMetaJson = json.toString()
        } catch (_: Exception) {}
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cb = pendingFileChooserCallback
        val camUri = pendingCameraPhotoUri
        val camName = pendingCameraPhotoName
        val camTempFile = pendingCameraTempFile
        val camSubdir = pendingCameraDiarySubdir
        pendingFileChooserCallback = null
        pendingCameraPhotoUri = null
        pendingCameraPhotoName = ""
        pendingCameraTempFile = null
        pendingCameraDiarySubdir = ""
        if (cb == null) {
            try { camTempFile?.delete() } catch (_: Exception) {}
            return@registerForActivityResult
        }

        if (camUri != null) {
            if (result.resultCode == RESULT_OK) {
                if (camTempFile != null && camTempFile.exists()) {
                    Thread {
                        val finalUri: Uri = try {
                            val bytes = camTempFile.readBytes()
                            val safeSub = sanitizeDiarySubdir(camSubdir)
                            val saved = writeBytesToDiaryFolder(safeSub, "fotos", camName, "image/jpeg", bytes, true)
                            if (saved.first && saved.second != null) {
                                val meta = JSONObject().apply {
                                    put("uri", saved.second.toString())
                                    put("fileName", camName)
                                    put("relativePath", saved.third)
                                    put("fromCamera", true)
                                    put("pickedAt", System.currentTimeMillis())
                                }
                                lastPickedPhotoMetaJson = meta.toString()
                                saved.second!!
                            } else {
                                // Fallback: copy into Pictures/geoData/diario/<safeSub>/fotos via MediaStore
                                val msUri = writeCameraBytesToMediaStore(safeSub, camName, bytes)
                                if (msUri != null) {
                                    capturePickedPhotoMeta(msUri, true, camName)
                                    msUri
                                } else {
                                    capturePickedPhotoMeta(camUri, true, camName)
                                    camUri
                                }
                            }
                        } catch (_: Exception) {
                            capturePickedPhotoMeta(camUri, true, camName)
                            camUri
                        }
                        runOnUiThread {
                            cb.onReceiveValue(arrayOf(finalUri))
                            try {
                                Handler(Looper.getMainLooper()).postDelayed({
                                    try { camTempFile.delete() } catch (_: Exception) {}
                                }, 8000L)
                            } catch (_: Exception) {}
                        }
                    }.start()
                } else {
                    capturePickedPhotoMeta(camUri, true, camName)
                    cb.onReceiveValue(arrayOf(camUri))
                }
            } else {
                if (camTempFile != null) {
                    try { camTempFile.delete() } catch (_: Exception) {}
                } else {
                    try { contentResolver.delete(camUri, null, null) } catch (_: Exception) {}
                }
                cb.onReceiveValue(null)
            }
            return@registerForActivityResult
        }

        val uris: Array<Uri>? = when {
            result.resultCode != RESULT_OK || result.data == null -> null
            result.data?.clipData != null -> {
                val clip = result.data!!.clipData!!
                Array(clip.itemCount) { i -> clip.getItemAt(i).uri }
            }
            result.data?.data != null -> arrayOf(result.data!!.data!!)
            else -> null
        }
        if (uris != null && uris.isNotEmpty()) {
            val first = uris[0]
            val mime = try { contentResolver.getType(first) ?: "" } catch (_: Exception) { "" }
            if (mime.startsWith("image/", ignoreCase = true) || first.toString().contains("image", ignoreCase = true)) {
                capturePickedPhotoMeta(first, false, "")
            }
        }
        cb.onReceiveValue(uris)
    }

    private val healthPermLauncher = registerForActivityResult(
        PermissionController.createRequestPermissionResultContract()
    ) { granted: Set<String> ->
        val cbId = pendingHealthPermCallbackId
        pendingHealthPermCallbackId = null
        if (cbId != null) {
            val anyGranted = granted.any { it in HealthConnectBridge.REQUIRED_PERMISSIONS }
            val json = JSONObject().apply {
                put("ok", true)
                put("granted", anyGranted)
                put("grantedPermissions", JSONArray(granted.toList()))
                if (!anyGranted) put("error", "No se concedieron permisos de Health Connect.")
            }.toString()
            deliverNativeCallback(cbId, json)
        }
    }

    private lateinit var googleDriveBridge: GoogleDriveBridge

    private val driveAuthLauncher = registerForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult()
    ) { result ->
        if (::googleDriveBridge.isInitialized) {
            googleDriveBridge.handleAuthorizationResult(result.resultCode, result.data)
        }
    }

    private var pendingLocalBackupPickCbId: String? = null
    private var pendingGeotagTreeCbId: String? = null
    private var pendingGeotagTreeFromMs: Long = 0L
    private var pendingGeotagTreeToMs: Long = 0L

    private fun resolveSafTreeDisplayName(treeUri: Uri): String {
        return try {
            val treeDocId = DocumentsContract.getTreeDocumentId(treeUri)
            val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId)
            contentResolver.query(
                docUri,
                arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME),
                null,
                null,
                null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val name = cursor.getString(0)
                    if (!name.isNullOrBlank()) return name
                }
            }
            treeDocId.substringAfterLast(':').ifBlank { "Carpeta local" }
        } catch (_: Exception) {
            treeUri.lastPathSegment?.substringAfterLast(':')?.ifBlank { "Carpeta local" } ?: "Carpeta local"
        }
    }

    private val defaultSyncDirPath = "/DriveSyncFiles/Geodata"

    private fun normalizeSyncDirPath(raw: String?): String {
        val trimmed = (raw ?: "").trim().replace('\\', '/')
        if (trimmed.isEmpty()) return ""
        val collapsed = trimmed.replace(Regex("/+"), "/").trimEnd('/')
        if (collapsed.isEmpty() || collapsed == "/") return ""
        return if (collapsed.startsWith("/")) collapsed else "/$collapsed"
    }

    private fun getSavedSyncDirPath(): String {
        val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
        if (!prefs.contains("sync_dir_path")) return defaultSyncDirPath
        return normalizeSyncDirPath(prefs.getString("sync_dir_path", ""))
    }

    private fun setSavedSyncDirPath(raw: String): String {
        val normalized = normalizeSyncDirPath(raw)
        val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
        val prev = if (prefs.contains("sync_dir_path")) normalizeSyncDirPath(prefs.getString("sync_dir_path", "")) else defaultSyncDirPath
        val ed = prefs.edit().putString("sync_dir_path", normalized)
        if (normalized.isEmpty()) {
            val uriStr = prefs.getString("tree_uri", null)
            if (!uriStr.isNullOrBlank()) {
                try {
                    contentResolver.releasePersistableUriPermission(
                        Uri.parse(uriStr),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    )
                } catch (_: Exception) {}
            }
            ed.remove("tree_uri").remove("folder_name")
        } else if (!normalized.equals(prev, ignoreCase = true)) {
            // Path changed manually: keep old URI cleared until user authorizes new folder
            val uriStr = prefs.getString("tree_uri", null)
            if (!uriStr.isNullOrBlank()) {
                val prevDocPath = try {
                    val d = DocumentsContract.getTreeDocumentId(Uri.parse(uriStr)).substringAfter(':', "")
                    normalizeSyncDirPath(d)
                } catch (_: Exception) { "" }
                if (prevDocPath.isNotEmpty() && !prevDocPath.equals(normalized, ignoreCase = true)) {
                    ed.remove("tree_uri").remove("folder_name")
                }
            }
        }
        ed.apply()
        return normalized
    }

    private fun buildInitialUriFromRelativePath(rawPath: String): Uri? {
        val normalized = normalizeSyncDirPath(rawPath)
        if (normalized.isEmpty()) return null
        val rel = normalized.trimStart('/')
        return try {
            DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:$rel")
        } catch (_: Exception) {
            null
        }
    }

    private fun getSavedLocalBackupTreeUri(): Uri? {
        val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
        val raw = prefs.getString("tree_uri", null) ?: return null
        if (raw.isBlank()) return null
        return try { Uri.parse(raw) } catch (_: Exception) { null }
    }

    private fun getAuthorizedSyncTreeUri(): Uri? {
        if (getSavedSyncDirPath().isEmpty()) return null
        val treeUri = getSavedLocalBackupTreeUri() ?: return null
        val hasPerm = try {
            contentResolver.persistedUriPermissions.any {
                it.uri == treeUri && it.isReadPermission && it.isWritePermission
            }
        } catch (_: Exception) { false }
        return if (hasPerm) treeUri else null
    }

    private fun getSyncDirInitialDocUri(): Uri? {
        val treeUri = getAuthorizedSyncTreeUri()
        if (treeUri != null) {
            return try {
                DocumentsContract.buildDocumentUriUsingTree(treeUri, DocumentsContract.getTreeDocumentId(treeUri))
            } catch (_: Exception) {
                buildInitialUriFromRelativePath(getSavedSyncDirPath())
            }
        }
        return buildInitialUriFromRelativePath(getSavedSyncDirPath())
    }

    private fun writeBytesToSyncFolder(fileName: String, mimeType: String, bytes: ByteArray): Pair<Boolean, String> {
        val treeUri = getAuthorizedSyncTreeUri() ?: return Pair(false, "")
        return try {
            val treeDocId = DocumentsContract.getTreeDocumentId(treeUri)
            val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId)
            var existingDocId: String? = null
            val proj = arrayOf(
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE
            )
            contentResolver.query(childrenUri, proj, null, null, null)?.use { c ->
                while (c.moveToNext()) {
                    val dId = c.getString(0) ?: continue
                    val name = c.getString(1) ?: continue
                    val mime = c.getString(2) ?: ""
                    if (mime == DocumentsContract.Document.MIME_TYPE_DIR) continue
                    if (name.equals(fileName, ignoreCase = false)) {
                        existingDocId = dId
                        break
                    }
                }
            }
            val targetUri = if (!existingDocId.isNullOrBlank()) {
                DocumentsContract.buildDocumentUriUsingTree(treeUri, existingDocId)
            } else {
                val parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId)
                DocumentsContract.createDocument(
                    contentResolver,
                    parentUri,
                    mimeType.ifBlank { "application/octet-stream" },
                    fileName
                )
            } ?: return Pair(false, "")

            val out = try {
                contentResolver.openOutputStream(targetUri, "wt")
            } catch (_: Exception) {
                contentResolver.openOutputStream(targetUri, "w")
            } ?: return Pair(false, "")
            out.use {
                it.write(bytes)
                it.flush()
            }
            val label = getSavedSyncDirPath().ifBlank { resolveSafTreeDisplayName(treeUri) }
            Pair(true, label)
        } catch (_: Exception) {
            Pair(false, "")
        }
    }

    private val localBackupFolderLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cbId = pendingLocalBackupPickCbId
        pendingLocalBackupPickCbId = null
        if (cbId.isNullOrBlank()) return@registerForActivityResult
        if (result.resultCode != RESULT_OK || result.data?.data == null) {
            deliverNativeCallback(cbId, JSONObject().apply {
                put("ok", false)
                put("cancelled", true)
                put("error", "Selección de carpeta cancelada.")
            }.toString())
            return@registerForActivityResult
        }
        val treeUri = result.data!!.data!!
        try {
            val takeFlags = (result.data!!.flags and
                (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION))
                .let { if (it == 0) (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) else it }
            contentResolver.takePersistableUriPermission(treeUri, takeFlags)
            val label = resolveSafTreeDisplayName(treeUri)
            val resolvedRelPath = try {
                val docId = DocumentsContract.getTreeDocumentId(treeUri)
                val afterColon = docId.substringAfter(':', "")
                normalizeSyncDirPath(afterColon).ifBlank { getSavedSyncDirPath().ifBlank { "/$label" } }
            } catch (_: Exception) {
                getSavedSyncDirPath().ifBlank { "/$label" }
            }
            getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("tree_uri", treeUri.toString())
                .putString("folder_name", label)
                .putString("sync_dir_path", resolvedRelPath)
                .apply()
            deliverNativeCallback(cbId, JSONObject().apply {
                put("ok", true)
                put("folderUri", treeUri.toString())
                put("folderName", label)
                put("syncDirPath", resolvedRelPath)
            }.toString())
        } catch (e: Exception) {
            deliverNativeCallback(cbId, JSONObject().apply {
                put("ok", false)
                put("error", "No se pudo guardar el permiso de la carpeta: ${e.message}")
            }.toString())
        }
    }

    private var pendingDiaryPickCbId: String? = null

    private fun getSavedDiaryDirPath(): String {
        val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
        return normalizeSyncDirPath(prefs.getString("diary_dir_path", ""))
    }

    private fun setSavedDiaryDirPath(raw: String): String {
        val normalized = normalizeSyncDirPath(raw)
        val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
        val prev = normalizeSyncDirPath(prefs.getString("diary_dir_path", ""))
        val ed = prefs.edit().putString("diary_dir_path", normalized)
        if (normalized.isEmpty()) {
            val uriStr = prefs.getString("diary_tree_uri", null)
            if (!uriStr.isNullOrBlank()) {
                try {
                    contentResolver.releasePersistableUriPermission(
                        Uri.parse(uriStr),
                        Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                    )
                } catch (_: Exception) {}
            }
            ed.remove("diary_tree_uri").remove("diary_folder_name")
        } else if (!normalized.equals(prev, ignoreCase = true)) {
            val uriStr = prefs.getString("diary_tree_uri", null)
            if (!uriStr.isNullOrBlank()) {
                val prevDocPath = try {
                    val d = DocumentsContract.getTreeDocumentId(Uri.parse(uriStr)).substringAfter(':', "")
                    normalizeSyncDirPath(d)
                } catch (_: Exception) { "" }
                if (prevDocPath.isNotEmpty() && !prevDocPath.equals(normalized, ignoreCase = true)) {
                    ed.remove("diary_tree_uri").remove("diary_folder_name")
                }
            }
        }
        ed.apply()
        return normalized
    }

    private fun getAuthorizedDiaryTreeUri(): Uri? {
        if (getSavedDiaryDirPath().isEmpty()) return null
        val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
        val raw = prefs.getString("diary_tree_uri", null) ?: return null
        if (raw.isBlank()) return null
        val treeUri = try { Uri.parse(raw) } catch (_: Exception) { return null }
        val hasPerm = try {
            contentResolver.persistedUriPermissions.any {
                it.uri == treeUri && it.isReadPermission && it.isWritePermission
            }
        } catch (_: Exception) { false }
        return if (hasPerm) treeUri else null
    }

    private fun resolveActiveDiaryTreeAndBase(): Triple<Uri?, List<String>, String> {
        val customPath = getSavedDiaryDirPath()
        if (customPath.isNotEmpty()) {
            val customTree = getAuthorizedDiaryTreeUri()
            if (customTree != null) {
                return Triple(customTree, emptyList(), customPath)
            }
        }
        val syncTree = getAuthorizedSyncTreeUri()
        if (syncTree != null) {
            val syncLabel = getSavedSyncDirPath().ifBlank { resolveSafTreeDisplayName(syncTree) }
            return Triple(syncTree, listOf("diario"), "$syncLabel/diario")
        }
        val fallbackLabel = if (customPath.isNotEmpty()) customPath else "Descargas/geoData/diario"
        return Triple(null, emptyList(), fallbackLabel)
    }

    private fun sanitizeDiarySubdir(raw: String?): String {
        val cleaned = (raw ?: "").trim()
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
            .replace(Regex("_+"), "_")
            .trim('_')
            .take(64)
        if (cleaned.isNotEmpty()) return cleaned
        val today = java.text.SimpleDateFormat("yyyy-MM-dd", Locale.US).format(java.util.Date())
        return "${today}_general"
    }

    private fun ensureSafSubdir(treeUri: Uri, segments: List<String>): String? {
        return try {
            var currentDocId = DocumentsContract.getTreeDocumentId(treeUri)
            val proj = arrayOf(
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE
            )
            for (segRaw in segments) {
                val seg = segRaw.trim()
                if (seg.isEmpty()) continue
                val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, currentDocId)
                var foundDocId: String? = null
                contentResolver.query(childrenUri, proj, null, null, null)?.use { c ->
                    while (c.moveToNext()) {
                        val dId = c.getString(0) ?: continue
                        val name = c.getString(1) ?: continue
                        val mime = c.getString(2) ?: ""
                        if (mime == DocumentsContract.Document.MIME_TYPE_DIR && name.equals(seg, ignoreCase = false)) {
                            foundDocId = dId
                            break
                        }
                    }
                }
                if (foundDocId.isNullOrBlank()) {
                    val parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, currentDocId)
                    val created = DocumentsContract.createDocument(
                        contentResolver,
                        parentUri,
                        DocumentsContract.Document.MIME_TYPE_DIR,
                        seg
                    ) ?: return null
                    foundDocId = DocumentsContract.getDocumentId(created)
                }
                currentDocId = foundDocId!!
            }
            currentDocId
        } catch (_: Exception) {
            null
        }
    }

    private fun resolvePrimaryStorageFilePath(treeUri: Uri, subSegments: List<String>, fileName: String): String? {
        return try {
            val docId = DocumentsContract.getTreeDocumentId(treeUri)
            if (!docId.startsWith("primary:", ignoreCase = true)) return null
            val baseRel = docId.substringAfter(':').trim('/')
            val parts = mutableListOf<String>()
            if (baseRel.isNotEmpty()) parts.add(baseRel)
            subSegments.filter { it.isNotBlank() }.forEach { parts.add(it.trim('/')) }
            if (fileName.isNotBlank()) parts.add(fileName)
            File(Environment.getExternalStorageDirectory(), parts.joinToString("/")).absolutePath
        } catch (_: Exception) {
            null
        }
    }

    private fun scanMediaFileIfPossible(filePath: String?, mimeType: String?) {
        if (filePath.isNullOrBlank()) return
        try {
            val f = File(filePath)
            if (f.exists()) {
                MediaScannerConnection.scanFile(
                    applicationContext,
                    arrayOf(f.absolutePath),
                    if (!mimeType.isNullOrBlank()) arrayOf(mimeType) else null,
                    null
                )
            }
        } catch (_: Exception) {}
    }

    private fun writeBytesToDiaryFolder(
        subDir: String,
        innerFolder: String,
        fileName: String,
        mimeType: String,
        bytes: ByteArray,
        scanMedia: Boolean
    ): Triple<Boolean, Uri?, String> {
        val safeSub = sanitizeDiarySubdir(subDir)
        val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "archivo.bin" }
        val (treeUri, baseSegments, rootLabel) = resolveActiveDiaryTreeAndBase()
        val allSegments = baseSegments.toMutableList()
        allSegments.add(safeSub)
        if (innerFolder.isNotBlank()) allSegments.add(innerFolder)
        val relDisplay = if (innerFolder.isNotBlank()) "$rootLabel/$safeSub/$innerFolder/$safeName" else "$rootLabel/$safeSub/$safeName"

        if (treeUri != null) {
            return try {
                val targetDirDocId = ensureSafSubdir(treeUri, allSegments) ?: return Triple(false, null, "")
                val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, targetDirDocId)
                var existingDocId: String? = null
                val proj = arrayOf(
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE
                )
                contentResolver.query(childrenUri, proj, null, null, null)?.use { c ->
                    while (c.moveToNext()) {
                        val dId = c.getString(0) ?: continue
                        val name = c.getString(1) ?: continue
                        val mime = c.getString(2) ?: ""
                        if (mime == DocumentsContract.Document.MIME_TYPE_DIR) continue
                        if (name.equals(safeName, ignoreCase = false)) {
                            existingDocId = dId
                            break
                        }
                    }
                }
                val targetUri = if (!existingDocId.isNullOrBlank()) {
                    DocumentsContract.buildDocumentUriUsingTree(treeUri, existingDocId)
                } else {
                    val parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, targetDirDocId)
                    DocumentsContract.createDocument(
                        contentResolver,
                        parentUri,
                        mimeType.ifBlank { "application/octet-stream" },
                        safeName
                    )
                } ?: return Triple(false, null, "")

                val out = try {
                    contentResolver.openOutputStream(targetUri, "wt")
                } catch (_: Exception) {
                    contentResolver.openOutputStream(targetUri, "w")
                } ?: return Triple(false, null, "")
                out.use {
                    it.write(bytes)
                    it.flush()
                }
                if (scanMedia) {
                    val absPath = resolvePrimaryStorageFilePath(treeUri, allSegments, safeName)
                    scanMediaFileIfPossible(absPath, mimeType)
                }
                Triple(true, targetUri, relDisplay)
            } catch (_: Exception) {
                Triple(false, null, "")
            }
        }

        // Fallback without SAF authorization: Downloads/geoData/diario/<subDir>/... (or Pictures/... for images)
        val isImg = mimeType.startsWith("image/", ignoreCase = true)
        return try {
            if (isImg) {
                val msUri = writeCameraBytesToMediaStore(safeSub, safeName, bytes)
                if (msUri != null) Triple(true, msUri, "Pictures/geoData/diario/$safeSub/fotos/$safeName")
                else Triple(false, null, "")
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val relDir = Environment.DIRECTORY_DOWNLOADS + "/geoData/diario/$safeSub" +
                    if (innerFolder.isNotBlank()) "/$innerFolder" else ""
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType.ifBlank { "application/octet-stream" })
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relDir)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return Triple(false, null, "")
                contentResolver.openOutputStream(uri)?.use { it.write(bytes); it.flush() }
                if (scanMedia) {
                    val absPath = File(Environment.getExternalStorageDirectory(), "$relDir/$safeName").absolutePath
                    scanMediaFileIfPossible(absPath, mimeType)
                }
                Triple(true, uri, "$relDir/$safeName")
            } else {
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "geoData/diario/$safeSub" + if (innerFolder.isNotBlank()) "/$innerFolder" else ""
                )
                if (!dir.exists()) dir.mkdirs()
                val outFile = File(dir, safeName)
                FileOutputStream(outFile).use { it.write(bytes); it.flush() }
                if (scanMedia) scanMediaFileIfPossible(outFile.absolutePath, mimeType)
                Triple(true, Uri.fromFile(outFile), "Descargas/geoData/diario/$safeSub/$safeName")
            }
        } catch (_: Exception) {
            Triple(false, null, "")
        }
    }

    /** Streams a file (e.g. large MP4 video) directly to the Diary folder without loading it into RAM. */
    private fun writeFileToDiaryFolder(
        subDir: String,
        innerFolder: String,
        fileName: String,
        mimeType: String,
        srcFile: File,
        scanMedia: Boolean
    ): Triple<Boolean, Uri?, String> {
        if (!srcFile.exists() || !srcFile.isFile) return Triple(false, null, "")
        val safeSub = sanitizeDiarySubdir(subDir)
        val safeName = fileName.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "archivo.mp4" }
        val (treeUri, baseSegments, rootLabel) = resolveActiveDiaryTreeAndBase()
        val allSegments = baseSegments.toMutableList()
        allSegments.add(safeSub)
        if (innerFolder.isNotBlank()) allSegments.add(innerFolder)
        val relDisplay = if (innerFolder.isNotBlank()) "$rootLabel/$safeSub/$innerFolder/$safeName" else "$rootLabel/$safeSub/$safeName"
        val buf = ByteArray(64 * 1024)

        if (treeUri != null) {
            return try {
                val targetDirDocId = ensureSafSubdir(treeUri, allSegments) ?: return Triple(false, null, "")
                val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, targetDirDocId)
                var existingDocId: String? = null
                val proj = arrayOf(
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE
                )
                contentResolver.query(childrenUri, proj, null, null, null)?.use { c ->
                    while (c.moveToNext()) {
                        val dId = c.getString(0) ?: continue
                        val name = c.getString(1) ?: continue
                        val mime = c.getString(2) ?: ""
                        if (mime == DocumentsContract.Document.MIME_TYPE_DIR) continue
                        if (name.equals(safeName, ignoreCase = false)) {
                            existingDocId = dId
                            break
                        }
                    }
                }
                val targetUri = if (!existingDocId.isNullOrBlank()) {
                    DocumentsContract.buildDocumentUriUsingTree(treeUri, existingDocId)
                } else {
                    val parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, targetDirDocId)
                    DocumentsContract.createDocument(
                        contentResolver,
                        parentUri,
                        mimeType.ifBlank { "video/mp4" },
                        safeName
                    )
                } ?: return Triple(false, null, "")

                val out = try {
                    contentResolver.openOutputStream(targetUri, "wt")
                } catch (_: Exception) {
                    contentResolver.openOutputStream(targetUri, "w")
                } ?: return Triple(false, null, "")
                FileInputStream(srcFile).use { ins ->
                    out.use { os ->
                        while (true) {
                            val r = ins.read(buf)
                            if (r <= 0) break
                            os.write(buf, 0, r)
                        }
                        os.flush()
                    }
                }
                if (scanMedia) {
                    val absPath = resolvePrimaryStorageFilePath(treeUri, allSegments, safeName)
                    scanMediaFileIfPossible(absPath, mimeType)
                }
                Triple(true, targetUri, relDisplay)
            } catch (_: Throwable) {
                Triple(false, null, "")
            }
        }

        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val relDir = Environment.DIRECTORY_DOWNLOADS + "/geoData/diario/$safeSub" +
                    if (innerFolder.isNotBlank()) "/$innerFolder" else ""
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                    put(MediaStore.MediaColumns.MIME_TYPE, mimeType.ifBlank { "video/mp4" })
                    put(MediaStore.MediaColumns.RELATIVE_PATH, relDir)
                }
                val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return Triple(false, null, "")
                FileInputStream(srcFile).use { ins ->
                    contentResolver.openOutputStream(uri)?.use { os ->
                        while (true) {
                            val r = ins.read(buf)
                            if (r <= 0) break
                            os.write(buf, 0, r)
                        }
                        os.flush()
                    }
                }
                if (scanMedia) {
                    val absPath = File(Environment.getExternalStorageDirectory(), "$relDir/$safeName").absolutePath
                    scanMediaFileIfPossible(absPath, mimeType)
                }
                Triple(true, uri, "$relDir/$safeName")
            } else {
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "geoData/diario/$safeSub" + if (innerFolder.isNotBlank()) "/$innerFolder" else ""
                )
                if (!dir.exists()) dir.mkdirs()
                val outFile = File(dir, safeName)
                FileInputStream(srcFile).use { ins ->
                    FileOutputStream(outFile).use { os ->
                        while (true) {
                            val r = ins.read(buf)
                            if (r <= 0) break
                            os.write(buf, 0, r)
                        }
                        os.flush()
                    }
                }
                if (scanMedia) scanMediaFileIfPossible(outFile.absolutePath, mimeType)
                Triple(true, Uri.fromFile(outFile), "Descargas/geoData/diario/$safeSub/$safeName")
            }
        } catch (_: Throwable) {
            Triple(false, null, "")
        }
    }

    private fun writeCameraBytesToMediaStore(safeSub: String, safeName: String, bytes: ByteArray): Uri? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val relDir = Environment.DIRECTORY_PICTURES + "/geoData/diario/$safeSub/fotos"
                val values = ContentValues().apply {
                    put(MediaStore.Images.Media.DISPLAY_NAME, safeName)
                    put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                    put(MediaStore.Images.Media.RELATIVE_PATH, relDir)
                }
                val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return null
                contentResolver.openOutputStream(uri)?.use { it.write(bytes); it.flush() }
                val absPath = File(Environment.getExternalStorageDirectory(), "$relDir/$safeName").absolutePath
                scanMediaFileIfPossible(absPath, "image/jpeg")
                uri
            } else {
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES),
                    "geoData/diario/$safeSub/fotos"
                )
                if (!dir.exists()) dir.mkdirs()
                val outFile = File(dir, safeName)
                FileOutputStream(outFile).use { it.write(bytes); it.flush() }
                scanMediaFileIfPossible(outFile.absolutePath, "image/jpeg")
                Uri.fromFile(outFile)
            }
        } catch (_: Exception) {
            null
        }
    }

    private val diaryFolderLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cbId = pendingDiaryPickCbId
        pendingDiaryPickCbId = null
        if (cbId.isNullOrBlank()) return@registerForActivityResult
        if (result.resultCode != RESULT_OK || result.data?.data == null) {
            deliverNativeCallback(cbId, JSONObject().apply {
                put("ok", false)
                put("cancelled", true)
                put("error", "Selección de carpeta cancelada.")
            }.toString())
            return@registerForActivityResult
        }
        val treeUri = result.data!!.data!!
        try {
            val takeFlags = (result.data!!.flags and
                (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION))
                .let { if (it == 0) (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) else it }
            contentResolver.takePersistableUriPermission(treeUri, takeFlags)
            val label = resolveSafTreeDisplayName(treeUri)
            val resolvedRelPath = try {
                val docId = DocumentsContract.getTreeDocumentId(treeUri)
                val afterColon = docId.substringAfter(':', "")
                normalizeSyncDirPath(afterColon).ifBlank { "/$label" }
            } catch (_: Exception) {
                "/$label"
            }
            getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("diary_tree_uri", treeUri.toString())
                .putString("diary_folder_name", label)
                .putString("diary_dir_path", resolvedRelPath)
                .apply()
            deliverNativeCallback(cbId, JSONObject().apply {
                put("ok", true)
                put("treeUri", treeUri.toString())
                put("folderName", label)
                put("diaryDirPath", resolvedRelPath)
            }.toString())
        } catch (e: Exception) {
            deliverNativeCallback(cbId, JSONObject().apply {
                put("ok", false)
                put("error", "No se pudo guardar el permiso de la carpeta de diario: ${e.message}")
            }.toString())
        }
    }

    private var pendingDiaryMusicCbId: String? = null

    private val diaryMusicPickerLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cbId = pendingDiaryMusicCbId
        pendingDiaryMusicCbId = null
        if (cbId.isNullOrBlank()) return@registerForActivityResult
        if (result.resultCode != RESULT_OK || result.data?.data == null) {
            deliverNativeCallback(cbId, JSONObject().apply {
                put("ok", false)
                put("cancelled", true)
            }.toString())
            return@registerForActivityResult
        }
        val uri = result.data!!.data!!
        var displayName = "musica.mp3"
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val n = c.getString(0)
                    if (!n.isNullOrBlank()) displayName = n
                }
            }
        } catch (_: Exception) {}
        try {
            contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } catch (_: Exception) {}
        deliverNativeCallback(cbId, JSONObject().apply {
            put("ok", true)
            put("uri", uri.toString())
            put("name", displayName)
        }.toString())
    }

    private fun parseExifDateMs(raw: String?): Long {
        if (raw.isNullOrBlank()) return 0L
        val clean = raw.trim().replace('\u0000', ' ').trim()
        val formats = arrayOf("yyyy:MM:dd HH:mm:ss", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd'T'HH:mm:ss")
        for (fmt in formats) {
            try {
                val sdf = java.text.SimpleDateFormat(fmt, Locale.US)
                val dt = sdf.parse(clean)
                if (dt != null && dt.time > 0L) return dt.time
            } catch (_: Exception) {}
        }
        return 0L
    }

    private fun decodeCompactThumbDataUrl(uri: Uri, maxDim: Int, quality: Int, orientation: Int): String? {
        return try {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
            val w = opts.outWidth
            val h = opts.outHeight
            if (w <= 0 || h <= 0) return null
            var sample = 1
            while (w / (sample * 2) >= maxDim && h / (sample * 2) >= maxDim) {
                sample *= 2
            }
            val decOpts = BitmapFactory.Options().apply { inSampleSize = sample }
            val bmp = contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, decOpts) } ?: return null
            val scale = minOf(1f, maxDim.toFloat() / maxOf(bmp.width, bmp.height).toFloat())
            val tw = maxOf(16, (bmp.width * scale).toInt())
            val th = maxOf(16, (bmp.height * scale).toInt())
            val scaled = if (tw != bmp.width || th != bmp.height) Bitmap.createScaledBitmap(bmp, tw, th, true) else bmp
            val rotDeg = when (orientation) {
                ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                else -> 0f
            }
            val finalBmp = if (rotDeg != 0f) {
                val m = android.graphics.Matrix().apply { postRotate(rotDeg) }
                Bitmap.createBitmap(scaled, 0, 0, scaled.width, scaled.height, m, true)
            } else scaled
            val baos = ByteArrayOutputStream()
            finalBmp.compress(Bitmap.CompressFormat.JPEG, quality, baos)
            if (finalBmp != scaled) finalBmp.recycle()
            if (scaled != bmp) scaled.recycle()
            bmp.recycle()
            "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
        } catch (_: Exception) {
            null
        }
    }

    private fun extractGeotagPhotoJson(
        displayUri: Uri,
        readUri: Uri,
        fileName: String,
        folderName: String,
        fallbackDateMs: Long,
        fromMs: Long,
        toMs: Long
    ): JSONObject? {
        var orientation = ExifInterface.ORIENTATION_NORMAL
        var exifDateMs = 0L
        var hasGps = false
        var lat = Double.NaN
        var lon = Double.NaN
        var altitude: Double? = null
        var camera = ""

        fun readExif(u: Uri) {
            contentResolver.openInputStream(u)?.use { ins ->
                val exif = ExifInterface(ins)
                orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
                val dtStr = exif.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL)
                    ?: exif.getAttribute(ExifInterface.TAG_DATETIME_DIGITIZED)
                    ?: exif.getAttribute(ExifInterface.TAG_DATETIME)
                val parsed = parseExifDateMs(dtStr)
                if (parsed > 0L) exifDateMs = parsed
                val latLon = FloatArray(2)
                if (exif.getLatLong(latLon)) {
                    val la = latLon[0].toDouble()
                    val lo = latLon[1].toDouble()
                    if (!la.isNaN() && !lo.isNaN() && kotlin.math.abs(la) <= 90.0 && kotlin.math.abs(lo) <= 180.0 &&
                        !(kotlin.math.abs(la) < 0.0001 && kotlin.math.abs(lo) < 0.0001)
                    ) {
                        hasGps = true
                        lat = la
                        lon = lo
                    }
                }
                val alt = exif.getAltitude(Double.NaN)
                if (!alt.isNaN() && alt > -500.0 && alt < 10000.0) altitude = alt
                val make = (exif.getAttribute(ExifInterface.TAG_MAKE) ?: "").trim()
                val model = (exif.getAttribute(ExifInterface.TAG_MODEL) ?: "").trim()
                camera = listOf(make, model).filter { it.isNotEmpty() }.joinToString(" ").trim()
            }
        }

        try { readExif(readUri) } catch (_: Exception) {}
        if (!hasGps && exifDateMs <= 0L && readUri != displayUri) {
            try { readExif(displayUri) } catch (_: Exception) {}
        }

        val effDateMs = if (exifDateMs > 0L) exifDateMs else fallbackDateMs
        if (fromMs > 0L && toMs > 0L && effDateMs > 0L) {
            if (effDateMs < fromMs || effDateMs > toMs) return null
        }

        val thumb = decodeCompactThumbDataUrl(displayUri, 340, 62, orientation) ?: return null
        return JSONObject().apply {
            put("name", fileName)
            put("folder", folderName)
            put("uri", displayUri.toString())
            put("dateMs", effDateMs)
            put("hasGps", hasGps)
            if (hasGps) {
                put("lat", lat)
                put("lon", lon)
            }
            if (altitude != null) put("altitude", altitude)
            if (camera.isNotEmpty()) put("camera", camera)
            put("thumbDataUrl", thumb)
        }
    }

    private val geotagFolderTreeLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val cbId = pendingGeotagTreeCbId
        val fromMs = pendingGeotagTreeFromMs
        val toMs = pendingGeotagTreeToMs
        pendingGeotagTreeCbId = null
        pendingGeotagTreeFromMs = 0L
        pendingGeotagTreeToMs = 0L
        if (cbId.isNullOrBlank()) return@registerForActivityResult
        if (result.resultCode != RESULT_OK || result.data?.data == null) {
            deliverNativeCallback(cbId, JSONObject().apply {
                put("ok", false)
                put("cancelled", true)
            }.toString())
            return@registerForActivityResult
        }
        val treeUri = result.data!!.data!!
        mainScope.launch(Dispatchers.IO) {
            try {
                val folderLabel = resolveSafTreeDisplayName(treeUri)
                val treeDocId = DocumentsContract.getTreeDocumentId(treeUri)
                val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId)
                val proj = arrayOf(
                    DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                    DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                    DocumentsContract.Document.COLUMN_MIME_TYPE,
                    DocumentsContract.Document.COLUMN_LAST_MODIFIED
                )
                val candidates = mutableListOf<Triple<Uri, String, Long>>()
                contentResolver.query(childrenUri, proj, null, null, null)?.use { c ->
                    val idIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
                    val nameIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
                    val mimeIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE)
                    val modIdx = c.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
                    while (c.moveToNext()) {
                        val docId = if (idIdx >= 0) c.getString(idIdx) else null
                        val name = if (nameIdx >= 0) (c.getString(nameIdx) ?: "") else ""
                        val mime = if (mimeIdx >= 0) (c.getString(mimeIdx) ?: "") else ""
                        val lastMod = if (modIdx >= 0) c.getLong(modIdx) else 0L
                        if (docId.isNullOrBlank() || name.isBlank()) continue
                        val isImg = mime.startsWith("image/", ignoreCase = true) ||
                            Regex("\\.(jpe?g|png|webp|heic)$", RegexOption.IGNORE_CASE).containsMatchIn(name)
                        if (!isImg) continue
                        val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                        candidates.add(Triple(docUri, name, lastMod))
                    }
                }
                // Sort newest first so capping picks the latest images cleanly
                candidates.sortByDescending { it.third }
                val photosArr = JSONArray()
                val maxPhotos = 200
                var scanned = 0
                var truncated = false
                for ((docUri, name, lastMod) in candidates) {
                    scanned++
                    val obj = extractGeotagPhotoJson(docUri, docUri, name, folderLabel, lastMod, fromMs, toMs)
                    if (obj != null) {
                        if (photosArr.length() >= maxPhotos) {
                            truncated = true
                            break
                        }
                        photosArr.put(obj)
                    }
                }
                deliverNativeCallback(cbId, JSONObject().apply {
                    put("ok", true)
                    put("folderName", folderLabel)
                    put("scanned", scanned)
                    put("total", candidates.size)
                    put("truncated", truncated)
                    put("photos", photosArr)
                }.toString())
            } catch (e: Exception) {
                deliverNativeCallback(cbId, JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Error leyendo carpeta de fotos")
                }.toString())
            }
        }
    }

    private data class GeotagWriteItem(
        val rawUriStr: String,
        val resolvedUri: Uri?,
        val fileName: String,
        val dateMs: Long,
        val lat: Double,
        val lon: Double,
        val ele: Double?,
        val fallbackBase64: String
    )

    private data class PendingGeotagWriteJob(
        val callbackId: String,
        val modifyOriginals: Boolean,
        val copyToGallery: Boolean,
        val items: List<GeotagWriteItem>
    )

    private var pendingGeotagWriteJob: PendingGeotagWriteJob? = null

    private val mediaWriteRequestLauncher = registerForActivityResult(
        ActivityResultContracts.StartIntentSenderForResult()
    ) { result ->
        val job = pendingGeotagWriteJob
        pendingGeotagWriteJob = null
        if (job == null) return@registerForActivityResult
        val approved = result.resultCode == RESULT_OK
        mainScope.launch(Dispatchers.IO) {
            executeGeotagWriteJob(job, mediaStoreWriteApproved = approved)
        }
    }

    private fun writeGpsExifToFd(fd: java.io.FileDescriptor, lat: Double, lon: Double, ele: Double?, dateMs: Long) {
        val exif = AndroidXExifInterface(fd)
        exif.setLatLong(lat, lon)
        if (ele != null && !ele.isNaN() && ele > -500.0 && ele < 10000.0) {
            exif.setAltitude(ele)
        }
        if (dateMs > 0L) {
            val existingDt = exif.getAttribute(AndroidXExifInterface.TAG_DATETIME_ORIGINAL)
            if (existingDt.isNullOrBlank()) {
                val fmt = java.text.SimpleDateFormat("yyyy:MM:dd HH:mm:ss", Locale.US).format(java.util.Date(dateMs))
                exif.setAttribute(AndroidXExifInterface.TAG_DATETIME_ORIGINAL, fmt)
                exif.setAttribute(AndroidXExifInterface.TAG_DATETIME, fmt)
            }
        }
        exif.saveAttributes()
    }

    private fun copyPhotoToGalleryWithGps(item: GeotagWriteItem): JSONObject? {
        val cleanOrig = item.fileName.trim().ifBlank { "foto_${System.currentTimeMillis()}.jpg" }
        val baseNoExt = cleanOrig.replace(Regex("\\.[^.]+$"), "").ifBlank { "foto_${System.currentTimeMillis()}" }
        val outName = if (baseNoExt.endsWith("_gps", ignoreCase = true)) "$baseNoExt.jpg" else "${baseNoExt}_gps.jpg"

        val values = ContentValues().apply {
            put(MediaStore.Images.Media.DISPLAY_NAME, outName)
            put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
            if (item.dateMs > 0L) {
                put(MediaStore.Images.Media.DATE_TAKEN, item.dateMs)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/geoData")
                put(MediaStore.Images.Media.IS_PENDING, 1)
            }
        }

        val newUri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: return null
        try {
            var wroteBytes = false
            val srcUri = item.resolvedUri
            if (srcUri != null) {
                val srcMime = (contentResolver.getType(srcUri) ?: "").lowercase(Locale.US)
                val isJpeg = srcMime.contains("jpeg") || srcMime.contains("jpg") ||
                    cleanOrig.endsWith(".jpg", ignoreCase = true) || cleanOrig.endsWith(".jpeg", ignoreCase = true)
                if (isJpeg) {
                    contentResolver.openInputStream(srcUri)?.use { ins ->
                        contentResolver.openOutputStream(newUri)?.use { outs ->
                            ins.copyTo(outs, 65536)
                            outs.flush()
                            wroteBytes = true
                        }
                    }
                } else {
                    // Transcode PNG/WebP/HEIC to high-quality JPEG so EXIF GPS tags are stored reliably
                    val bmp = contentResolver.openInputStream(srcUri)?.use { BitmapFactory.decodeStream(it) }
                    if (bmp != null) {
                        contentResolver.openOutputStream(newUri)?.use { outs ->
                            bmp.compress(Bitmap.CompressFormat.JPEG, 95, outs)
                            outs.flush()
                            wroteBytes = true
                        }
                        bmp.recycle()
                    }
                }
            }
            if (!wroteBytes && item.fallbackBase64.isNotBlank()) {
                val bytes = Base64.decode(item.fallbackBase64, Base64.DEFAULT)
                if (bytes.isNotEmpty()) {
                    contentResolver.openOutputStream(newUri)?.use { outs ->
                        outs.write(bytes)
                        outs.flush()
                        wroteBytes = true
                    }
                }
            }
            if (!wroteBytes) {
                try { contentResolver.delete(newUri, null, null) } catch (_: Exception) {}
                return null
            }

            // Embed GPS EXIF into the newly created Gallery image
            contentResolver.openFileDescriptor(newUri, "rw")?.use { pfd ->
                writeGpsExifToFd(pfd.fileDescriptor, item.lat, item.lon, item.ele, item.dateMs)
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val doneVals = ContentValues().apply { put(MediaStore.Images.Media.IS_PENDING, 0) }
                contentResolver.update(newUri, doneVals, null, null)
            }

            val newId = newUri.lastPathSegment?.toLongOrNull()
            return JSONObject().apply {
                put("id", if (newId != null) "android_$newId" else "android_${System.currentTimeMillis()}")
                put("name", outName)
                put("folder", "Pictures/geoData")
                put("uri", newUri.toString())
                put("lat", item.lat)
                put("lon", item.lon)
                put("dateMs", if (item.dateMs > 0L) item.dateMs else System.currentTimeMillis())
            }
        } catch (e: Exception) {
            try { contentResolver.delete(newUri, null, null) } catch (_: Exception) {}
            return null
        }
    }

    private fun executeGeotagWriteJob(job: PendingGeotagWriteJob, mediaStoreWriteApproved: Boolean) {
        var modifiedCount = 0
        var modifyFailed = 0
        var modifySkippedNotFound = 0
        var copiedCount = 0
        var copyFailed = 0
        val copiedPhotosArr = JSONArray()
        val writeDenied = job.modifyOriginals && !mediaStoreWriteApproved

        for (item in job.items) {
            if (job.modifyOriginals) {
                val targetUri = item.resolvedUri
                if (targetUri == null) {
                    modifySkippedNotFound++
                } else {
                    val isMediaStore = targetUri.authority == MediaStore.AUTHORITY
                    if (isMediaStore && !mediaStoreWriteApproved && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        modifyFailed++
                    } else {
                        try {
                            var okWrite = false
                            contentResolver.openFileDescriptor(targetUri, "rw")?.use { pfd ->
                                writeGpsExifToFd(pfd.fileDescriptor, item.lat, item.lon, item.ele, item.dateMs)
                                okWrite = true
                            }
                            if (okWrite) modifiedCount++ else modifyFailed++
                        } catch (_: Exception) {
                            modifyFailed++
                        }
                    }
                }
            }

            if (job.copyToGallery) {
                val copied = try { copyPhotoToGalleryWithGps(item) } catch (_: Exception) { null }
                if (copied != null) {
                    copiedCount++
                    copiedPhotosArr.put(copied)
                } else {
                    copyFailed++
                }
            }
        }

        deliverNativeCallback(job.callbackId, JSONObject().apply {
            put("ok", true)
            put("modifiedCount", modifiedCount)
            put("modifyFailed", modifyFailed)
            put("modifySkippedNotFound", modifySkippedNotFound)
            put("writeDenied", writeDenied)
            put("copiedCount", copiedCount)
            put("copyFailed", copyFailed)
            put("copiedPhotos", copiedPhotosArr)
        }.toString())
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        googleDriveBridge = GoogleDriveBridge(this, driveAuthLauncher)

        // Keep Android status bar (clock, notifications, battery, camera cutout) and nav bar visible
        WindowCompat.setDecorFitsSystemWindows(window, true)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            show(WindowInsetsCompat.Type.systemBars())
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        requestRuntimePermissionsIfNeeded()

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#111827"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.allowFileAccess = true
            settings.allowContentAccess = true
            settings.setGeolocationEnabled(true)
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            addJavascriptInterface(GeoDataAndroidBridge(), "GeoDataAndroid")

            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    val path = request.url.path ?: ""
                    if (path.startsWith("/geodata-temp/")) {
                        val safeName = path.removePrefix("/geodata-temp/").substringBefore("?").replace("..", "")
                        val f = java.io.File(cacheDir, safeName)
                        if (f.exists() && f.isFile) {
                            return WebResourceResponse(
                                "application/json",
                                "UTF-8",
                                200,
                                "OK",
                                mapOf("Cache-Control" to "no-store"),
                                java.io.FileInputStream(f)
                            )
                        }
                    }
                    return assetLoader.shouldInterceptRequest(request.url)
                }

                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val url = request.url.toString()
                    if (url.startsWith("https://appassets.androidplatform.net/")) {
                        return false
                    }
                    // Open external URLs (Google Maps, Wikipedia, external guides) in native Android apps
                    return try {
                        val intent = Intent(Intent.ACTION_VIEW, request.url)
                        startActivity(intent)
                        true
                    } catch (_: Exception) {
                        false
                    }
                }

                override fun onPageFinished(view: WebView, url: String?) {
                    super.onPageFinished(view, url)
                    webPageFinished = true
                    val payload = pendingIncomingGpxJson
                    if (!payload.isNullOrBlank()) {
                        val js = "window.__onAndroidExternalGpx && window.__onAndroidExternalGpx(${JSONObject.quote(payload)});"
                        view.evaluateJavascript(js) { res ->
                            if (res == "true") {
                                pendingIncomingGpxJson = null
                            }
                        }
                    }
                    val geoPayload = pendingIncomingGeoJson
                    if (!geoPayload.isNullOrBlank()) {
                        val jsGeo = "window.__onAndroidExternalGeo && window.__onAndroidExternalGeo(${JSONObject.quote(geoPayload)});"
                        view.evaluateJavascript(jsGeo) { res ->
                            if (res == "true") {
                                pendingIncomingGeoJson = null
                            }
                        }
                    }
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onGeolocationPermissionsShowPrompt(
                    origin: String,
                    callback: GeolocationPermissions.Callback
                ) {
                    callback.invoke(origin, true, false)
                }

                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams
                ): Boolean {
                    pendingFileChooserCallback?.onReceiveValue(null)
                    pendingFileChooserCallback = filePathCallback
                    return try {
                        val accept = fileChooserParams.acceptTypes ?: emptyArray()
                        val isImageCapture = fileChooserParams.isCaptureEnabled &&
                            accept.any { it.contains("image", ignoreCase = true) }
                        if (isImageCapture) {
                            val camDisplayName = "geoData_${System.currentTimeMillis()}.jpg"
                            val safeSub = sanitizeDiarySubdir(pendingCameraDiarySubdir)
                            val (diaryTree, _, _) = resolveActiveDiaryTreeAndBase()
                            if (diaryTree != null) {
                                val tempDir = File(cacheDir, "cam_capture").apply { if (!exists()) mkdirs() }
                                val tempFile = File(tempDir, camDisplayName)
                                val tempUri = FileProvider.getUriForFile(
                                    this@MainActivity,
                                    "${packageName}.fileprovider",
                                    tempFile
                                )
                                pendingCameraTempFile = tempFile
                                pendingCameraDiarySubdir = safeSub
                                pendingCameraPhotoUri = tempUri
                                pendingCameraPhotoName = camDisplayName
                                val camIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                                    putExtra(MediaStore.EXTRA_OUTPUT, tempUri)
                                    clipData = ClipData.newUri(contentResolver, camDisplayName, tempUri)
                                    addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                }
                                fileChooserLauncher.launch(camIntent)
                                return true
                            }
                            pendingCameraTempFile = null
                            val values = ContentValues().apply {
                                put(MediaStore.Images.Media.DISPLAY_NAME, camDisplayName)
                                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                    put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/geoData/diario/$safeSub/fotos")
                                }
                            }
                            val photoUri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
                            if (photoUri != null) {
                                pendingCameraPhotoUri = photoUri
                                pendingCameraPhotoName = camDisplayName
                                val camIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                                    putExtra(MediaStore.EXTRA_OUTPUT, photoUri)
                                    addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                }
                                fileChooserLauncher.launch(camIntent)
                                return true
                            }
                        }
                        val needsAnyType = accept.isEmpty() || accept.any {
                            it.contains("gpx", ignoreCase = true) ||
                                it.contains("tcx", ignoreCase = true) ||
                                it.contains("kmz", ignoreCase = true) ||
                                it.contains("kml", ignoreCase = true) ||
                                it.contains("geojson", ignoreCase = true) ||
                                it.contains("xml", ignoreCase = true) ||
                                it.contains("json", ignoreCase = true) ||
                                it.contains("zip", ignoreCase = true) ||
                                it.contains("octet-stream", ignoreCase = true)
                        }
                        val syncInitUri = getSyncDirInitialDocUri()
                        val intent = if (needsAnyType) {
                            Intent(if (syncInitUri != null) Intent.ACTION_OPEN_DOCUMENT else Intent.ACTION_GET_CONTENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "*/*"
                                if (fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                                }
                                if (syncInitUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                                    putExtra(DocumentsContract.EXTRA_INITIAL_URI, syncInitUri)
                                }
                            }
                        } else {
                            fileChooserParams.createIntent().apply {
                                if (fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE) {
                                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                                }
                            }
                        }
                        fileChooserLauncher.launch(intent)
                        true
                    } catch (_: Exception) {
                        pendingFileChooserCallback = null
                        false
                    }
                }
            }
        }

        // Wrap WebView in a dark root container padded by systemBars + displayCutout insets
        // so Android 15+ edge-to-edge enforcement NEVER overlaps top tabs with the camera/status bar
        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#111827"))
            addView(
                webView,
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
        }
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { v, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            v.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }

        setContentView(rootContainer)
        ViewCompat.requestApplyInsets(rootContainer)

        // Hook hardware back button to close modals/sidebar first
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript("window.__handleAndroidBack && window.__handleAndroidBack()") { result ->
                    if (result == "true") return@evaluateJavascript
                    val now = System.currentTimeMillis()
                    if (now - lastBackPressAt < 2000L) {
                        finish()
                    } else {
                        lastBackPressAt = now
                        Toast.makeText(this@MainActivity, "Pulsa atrás otra vez para salir", Toast.LENGTH_SHORT).show()
                    }
                }
            }
        })

        // Connect live GPS service callbacks when activity is active
        GpsRecordingService.onLivePoint = { fix ->
            runOnUiThread {
                val js = "window.__onNativeGpsPoint && window.__onNativeGpsPoint(" +
                    "${fix.lat},${fix.lon},${fix.ele},${fix.time},${fix.speed},${fix.accuracy},${fix.sleepFix});"
                webView.evaluateJavascript(js, null)
            }
        }
        GpsRecordingService.onLiveChronoPoint = { fix ->
            runOnUiThread {
                val js = "window.__onNativeChronoPoint && window.__onNativeChronoPoint(" +
                    "${fix.lat},${fix.lon},${fix.ele},${fix.time},${fix.accuracy});"
                webView.evaluateJavascript(js, null)
            }
        }
        GpsRecordingService.onSleepStateChanged = { sleeping, nextWakeAt ->
            runOnUiThread {
                val js = "window.__onNativeGpsState && window.__onNativeGpsState($sleeping,$nextWakeAt);"
                webView.evaluateJavascript(js, null)
            }
        }

        // Clear stale WebView HTTP cache (never localStorage/IndexedDB) whenever APK version changes
        val prefs = getSharedPreferences("geodata_app_meta", MODE_PRIVATE)
        val (pkgVerName, pkgVerCode) = getInstalledVersionPair()
        val currentBuild = "$pkgVerName+$pkgVerCode"
        if (prefs.getString("last_web_version", "") != currentBuild) {
            webView.clearCache(true)
            prefs.edit().putString("last_web_version", currentBuild).apply()
        }

        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
        handleIncomingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun resolveUriDisplayName(uri: Uri): String {
        try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) {
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) {
                        val name = c.getString(idx)
                        if (!name.isNullOrBlank()) return name
                    }
                }
            }
        } catch (_: Exception) {}
        return uri.lastPathSegment?.substringAfterLast('/')?.ifBlank { "ruta.gpx" } ?: "ruta.gpx"
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return
        if (action != Intent.ACTION_VIEW && action != Intent.ACTION_SEND) return

        val streamUri: Uri? = when (action) {
            Intent.ACTION_VIEW -> intent.data
            Intent.ACTION_SEND -> {
                val u = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_STREAM)
                }
                u ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri
            }
            else -> null
        }

        val extraText = if (action == Intent.ACTION_SEND) intent.getStringExtra(Intent.EXTRA_TEXT) else null
        val extraSubject = if (action == Intent.ACTION_SEND) intent.getStringExtra(Intent.EXTRA_SUBJECT) else null
        if (streamUri == null && extraText.isNullOrBlank()) return

        val uriScheme = streamUri?.scheme?.lowercase(Locale.US) ?: ""
        val isGeoOrWebUri = uriScheme == "geo" || uriScheme == "http" || uriScheme == "https"
        val isTextGeoShare = streamUri == null && !extraText.isNullOrBlank() && !extraText.contains("<gpx", ignoreCase = true)

        if (isGeoOrWebUri || isTextGeoShare) {
            mainScope.launch(Dispatchers.IO) {
                try {
                    val rawUriStr = streamUri?.toString() ?: ""
                    val rawTextStr = extraText ?: rawUriStr
                    val urlRegex = Regex("""https?://[^\s<>"']+""")
                    val candidateUrl = when {
                        uriScheme == "http" || uriScheme == "https" -> rawUriStr
                        else -> urlRegex.find(rawTextStr)?.value ?: ""
                    }
                    val resolvedInfo = if (candidateUrl.isNotBlank()) resolveUrlAndMeta(candidateUrl) else null
                    val payload = JSONObject().apply {
                        put("rawText", rawTextStr)
                        put("subject", extraSubject ?: "")
                        put("rawUrl", candidateUrl.ifBlank { rawUriStr })
                        put("resolvedUrl", resolvedInfo?.optString("resolvedUrl", "") ?: candidateUrl.ifBlank { rawUriStr })
                        put("pageTitle", resolvedInfo?.optString("pageTitle", "") ?: "")
                        put("pageDesc", resolvedInfo?.optString("pageDesc", "") ?: "")
                        put("pageImage", resolvedInfo?.optString("pageImage", "") ?: "")
                    }.toString()
                    pendingIncomingGeoJson = payload
                    if (webPageFinished) {
                        runOnUiThread {
                            val js = "window.__onAndroidExternalGeo && window.__onAndroidExternalGeo(${JSONObject.quote(payload)});"
                            webView.evaluateJavascript(js) { res ->
                                if (res == "true") {
                                    pendingIncomingGeoJson = null
                                }
                            }
                        }
                    }
                } catch (e: Exception) {
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, "Error procesando ubicación compartida: ${e.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }
            return
        }

        mainScope.launch(Dispatchers.IO) {
            try {
                val filename: String
                val xmlText: String
                if (streamUri != null) {
                    filename = resolveUriDisplayName(streamUri)
                    val bytes = contentResolver.openInputStream(streamUri)?.use { input ->
                        val buffer = ByteArrayOutputStream()
                        val chunk = ByteArray(16384)
                        var total = 0
                        while (true) {
                            val n = input.read(chunk)
                            if (n <= 0) break
                            total += n
                            if (total > 15 * 1024 * 1024) break
                            buffer.write(chunk, 0, n)
                        }
                        buffer.toByteArray()
                    } ?: return@launch
                    xmlText = String(bytes, Charsets.UTF_8)
                } else {
                    filename = "ruta-compartida.gpx"
                    xmlText = extraText ?: ""
                }

                if (!filename.endsWith(".gpx", ignoreCase = true) && !xmlText.contains("<gpx", ignoreCase = true)) {
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, "El archivo recibido no es un GPX válido.", Toast.LENGTH_SHORT).show()
                    }
                    return@launch
                }

                val payload = JSONObject().apply {
                    put("filename", filename)
                    put("xmlText", xmlText)
                }.toString()

                pendingIncomingGpxJson = payload
                if (webPageFinished) {
                    runOnUiThread {
                        val js = "window.__onAndroidExternalGpx && window.__onAndroidExternalGpx(${JSONObject.quote(payload)});"
                        webView.evaluateJavascript(js) { res ->
                            if (res == "true") {
                                pendingIncomingGpxJson = null
                            }
                        }
                    }
                }
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this@MainActivity, "Error abriendo GPX: ${e.message}", Toast.LENGTH_LONG).show()
                }
            }
        }
    }

    private fun resolveUrlAndMeta(startUrl: String): JSONObject {
        val out = JSONObject()
        var currentUrl = startUrl.trim()
        out.put("resolvedUrl", currentUrl)
        if (!currentUrl.startsWith("http://", true) && !currentUrl.startsWith("https://", true)) {
            return out
        }
        try {
            var hops = 0
            var finalConn: HttpURLConnection? = null
            while (hops < 8) {
                val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = false
                    connectTimeout = 9000
                    readTimeout = 9000
                    requestMethod = "GET"
                    setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36")
                    setRequestProperty("Accept-Language", "es-ES,es;q=0.9,en;q=0.8")
                }
                val code = conn.responseCode
                if (code in 300..399) {
                    val loc = conn.getHeaderField("Location")
                    conn.disconnect()
                    if (loc.isNullOrBlank()) break
                    currentUrl = URL(URL(currentUrl), loc).toString()
                    out.put("resolvedUrl", currentUrl)
                    hops++
                    continue
                }
                finalConn = conn
                break
            }
            if (finalConn != null) {
                try {
                    val ct = finalConn.contentType ?: ""
                    if (ct.contains("text/html", ignoreCase = true)) {
                        val html = finalConn.inputStream.bufferedReader(Charsets.UTF_8).use { br ->
                            val sb = StringBuilder()
                            val buf = CharArray(4096)
                            var total = 0
                            while (total < 65536) {
                                val n = br.read(buf)
                                if (n <= 0) break
                                sb.append(buf, 0, n)
                                total += n
                            }
                            sb.toString()
                        }
                        fun extractMeta(prop: String): String {
                            val r1 = Regex("""<meta[^>]+(?:property|name)=["']$prop["'][^>]+content=["']([^"']+)["']""", RegexOption.IGNORE_CASE)
                            val r2 = Regex("""<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']$prop["']""", RegexOption.IGNORE_CASE)
                            return (r1.find(html)?.groupValues?.getOrNull(1) ?: r2.find(html)?.groupValues?.getOrNull(1) ?: "").trim()
                        }
                        val titleTag = Regex("""<title[^>]*>([^<]+)</title>""", RegexOption.IGNORE_CASE).find(html)?.groupValues?.getOrNull(1)?.trim() ?: ""
                        val ogTitle = extractMeta("og:title")
                        val ogDesc = extractMeta("og:description")
                        val ogImg = extractMeta("og:image")
                        out.put("pageTitle", ogTitle.ifBlank { titleTag })
                        out.put("pageDesc", ogDesc)
                        if (ogImg.startsWith("http", ignoreCase = true) && !ogImg.contains("maps.gstatic.com/tactile/basepage", true)) {
                            out.put("pageImage", ogImg)
                        }
                        // Also check canonical link if resolvedUrl was still short/consent
                        val canon = Regex("""<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']""", RegexOption.IGNORE_CASE).find(html)?.groupValues?.getOrNull(1)
                        if (!canon.isNullOrBlank() && canon.contains("/maps/", true) && !currentUrl.contains("/dir/", true)) {
                            out.put("resolvedUrl", canon)
                        }
                    }
                } finally {
                    finalConn.disconnect()
                }
            }
        } catch (_: Exception) {}
        return out
    }

    override fun onResume() {
        super.onResume()
        GpsRecordingService.onLivePoint = { fix ->
            runOnUiThread {
                val js = "window.__onNativeGpsPoint && window.__onNativeGpsPoint(" +
                    "${fix.lat},${fix.lon},${fix.ele},${fix.time},${fix.speed},${fix.accuracy},${fix.sleepFix});"
                webView.evaluateJavascript(js, null)
            }
        }
        GpsRecordingService.onLiveChronoPoint = { fix ->
            runOnUiThread {
                val js = "window.__onNativeChronoPoint && window.__onNativeChronoPoint(" +
                    "${fix.lat},${fix.lon},${fix.ele},${fix.time},${fix.accuracy});"
                webView.evaluateJavascript(js, null)
            }
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            webView.postDelayed({
                try {
                    webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('geodata-app-focus'));", null)
                } catch (_: Exception) {}
            }, 180L)
        }
    }

    override fun onPause() {
        // While WebView is backgrounded, let GpsRecordingService buffer points safely
        GpsRecordingService.onLivePoint = null
        GpsRecordingService.onLiveChronoPoint = null
        super.onPause()
    }

    override fun onDestroy() {
        GpsRecordingService.onLivePoint = null
        GpsRecordingService.onLiveChronoPoint = null
        GpsRecordingService.onSleepStateChanged = null
        BluetoothHrBridge.disconnect()
        mainScope.cancel()
        super.onDestroy()
    }

    private fun requestRuntimePermissionsIfNeeded() {
        val toRequest = mutableListOf<String>()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            toRequest.add(Manifest.permission.ACCESS_FINE_LOCATION)
            toRequest.add(Manifest.permission.ACCESS_COARSE_LOCATION)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            toRequest.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_SCAN) != PackageManager.PERMISSION_GRANTED) {
                toRequest.add(Manifest.permission.BLUETOOTH_SCAN)
            }
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
                toRequest.add(Manifest.permission.BLUETOOTH_CONNECT)
            }
        }
        if (toRequest.isNotEmpty()) {
            locationPermLauncher.launch(toRequest.toTypedArray())
        }
    }

    private fun getInstalledVersionPair(): Pair<String, Long> {
        return try {
            val pInfo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                packageManager.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0)
            }
            val verName = pInfo.versionName ?: "1.8.37"
            val verCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pInfo.longVersionCode else @Suppress("DEPRECATION") pInfo.versionCode.toLong()
            Pair(verName, verCode)
        } catch (_: Exception) {
            Pair("1.8.37", 73L)
        }
    }

    private fun compareSemver(a: String, b: String): Int {
        val pa = a.trim().removePrefix("v").split('.').map { it.takeWhile { ch -> ch.isDigit() }.toIntOrNull() ?: 0 }
        val pb = b.trim().removePrefix("v").split('.').map { it.takeWhile { ch -> ch.isDigit() }.toIntOrNull() ?: 0 }
        val n = maxOf(pa.size, pb.size)
        for (i in 0 until n) {
            val va = if (i < pa.size) pa[i] else 0
            val vb = if (i < pb.size) pb[i] else 0
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }

    private fun openConnectionFollowingRedirects(urlStr: String, acceptHeader: String): HttpURLConnection {
        var current = urlStr
        var redirects = 0
        while (redirects < 6) {
            val conn = (URL(current).openConnection() as HttpURLConnection).apply {
                instanceFollowRedirects = false
                connectTimeout = 15_000
                readTimeout = 30_000
                setRequestProperty("User-Agent", "geoData-GPS-Android")
                if (acceptHeader.isNotEmpty()) setRequestProperty("Accept", acceptHeader)
            }
            val code = conn.responseCode
            if (code in 300..308) {
                val loc = conn.getHeaderField("Location") ?: break
                conn.disconnect()
                current = URL(URL(current), loc).toString()
                redirects++
                continue
            }
            return conn
        }
        throw IllegalStateException("Demasiadas redirecciones al conectar con el repositorio.")
    }

    private fun deliverNativeCallback(cbId: String, jsonPayload: String) {
        runOnUiThread {
            val escaped = JSONObject.quote(jsonPayload)
            val idQuoted = JSONObject.quote(cbId)
            webView.evaluateJavascript("window.__onNativeCallback && window.__onNativeCallback($idQuoted, $escaped);", null)
        }
    }

    inner class GeoDataAndroidBridge {

        @JavascriptInterface
        fun isNativeApp(): Boolean = true

        @JavascriptInterface
        fun getAppVersion(): String = getInstalledVersionPair().first

        @JavascriptInterface
        fun getAppVersionInfo(): String {
            val (vName, vCode) = getInstalledVersionPair()
            return JSONObject().apply {
                put("versionName", vName)
                put("versionCode", vCode)
            }.toString()
        }

        @JavascriptInterface
        fun canInstallApkPackages(): Boolean {
            return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()
        }

        @JavascriptInterface
        fun openUnknownSourcesSettings(): Boolean {
            return try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    val intent = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES).apply {
                        data = Uri.parse("package:$packageName")
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(intent)
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun checkLatestRepoRelease(callbackId: String) {
            mainScope.launch(Dispatchers.IO) {
                try {
                    val conn = openConnectionFollowingRedirects(
                        "https://api.github.com/repos/miguelangelwwwgoogle/geoData/releases/tags/android-latest",
                        "application/vnd.github+json"
                    )
                    val code = conn.responseCode
                    val bodyText = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
                    conn.disconnect()
                    if (code !in 200..299 || bodyText.isEmpty()) {
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", "GitHub respondió HTTP $code al comprobar la última versión.")
                        }.toString())
                        return@launch
                    }
                    val rel = JSONObject(bodyText)
                    val relName = rel.optString("name", "")
                    val relBody = rel.optString("body", "")
                    val tagName = rel.optString("tag_name", "android-latest")
                    val publishedAt = rel.optString("published_at", "")
                    val htmlUrl = rel.optString("html_url", "https://github.com/miguelangelwwwgoogle/geoData/releases/tag/android-latest")
                    val assets = rel.optJSONArray("assets") ?: JSONArray()
                    var downloadUrl = ""
                    var assetName = ""
                    var assetSize = 0L
                    var updatedAt = publishedAt
                    for (i in 0 until assets.length()) {
                        val a = assets.optJSONObject(i) ?: continue
                        val aName = a.optString("name", "")
                        if (aName.endsWith(".apk", ignoreCase = true)) {
                            downloadUrl = a.optString("browser_download_url", "")
                            assetName = aName
                            assetSize = a.optLong("size", 0L)
                            updatedAt = a.optString("updated_at", publishedAt)
                            break
                        }
                    }
                    if (downloadUrl.isEmpty()) {
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", "No se encontró el archivo APK en la última release del repositorio.")
                        }.toString())
                        return@launch
                    }
                    val verMatch = Regex("""v(\d+\.\d+\.\d+)""").find("$relName $relBody")
                    val remoteVersion = verMatch?.groupValues?.getOrNull(1) ?: tagName
                    val (installedName, installedCode) = getInstalledVersionPair()
                    val hasUpdate = verMatch != null && compareSemver(remoteVersion, installedName) > 0
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", true)
                        put("installedVersionName", installedName)
                        put("installedVersionCode", installedCode)
                        put("remoteVersionName", remoteVersion)
                        put("releaseName", relName)
                        put("releaseBody", relBody)
                        put("publishedAt", publishedAt)
                        put("updatedAt", updatedAt)
                        put("assetName", assetName)
                        put("assetSize", assetSize)
                        put("downloadUrl", downloadUrl)
                        put("htmlUrl", htmlUrl)
                        put("hasUpdate", hasUpdate)
                    }.toString())
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error al consultar el repositorio")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun downloadAndInstallRepoApk(downloadUrl: String, callbackId: String) {
            if (!canInstallApkPackages()) {
                runOnUiThread { openUnknownSourcesSettings() }
                deliverNativeCallback(callbackId, JSONObject().apply {
                    put("ok", false)
                    put("needsInstallPermission", true)
                    put("error", "Activa «Permitir desde esta fuente» para geoData GPS y vuelve a pulsar Actualizar.")
                }.toString())
                return
            }
            val safeUrl = downloadUrl.trim()
            if (!safeUrl.startsWith("https://github.com/miguelangelwwwgoogle/geoData/") &&
                !safeUrl.startsWith("https://objects.githubusercontent.com/")
            ) {
                deliverNativeCallback(callbackId, JSONObject().apply {
                    put("ok", false)
                    put("error", "Origen de descarga no autorizado.")
                }.toString())
                return
            }
            mainScope.launch(Dispatchers.IO) {
                try {
                    val conn = openConnectionFollowingRedirects(safeUrl, "application/octet-stream")
                    val code = conn.responseCode
                    if (code !in 200..299) {
                        conn.disconnect()
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", "Error descargando APK (HTTP $code).")
                        }.toString())
                        return@launch
                    }
                    val totalBytes = conn.contentLengthLong.coerceAtLeast(0L)
                    val updatesDir = File(cacheDir, "updates").apply { if (!exists()) mkdirs() }
                    val tmpFile = File(updatesDir, "geoData-latest.apk.tmp")
                    val destFile = File(updatesDir, "geoData-latest.apk")
                    if (tmpFile.exists()) tmpFile.delete()
                    var downloaded = 0L
                    var lastReportAt = 0L
                    conn.inputStream.use { ins ->
                        FileOutputStream(tmpFile).use { outs ->
                            val buf = ByteArray(16384)
                            while (true) {
                                val r = ins.read(buf)
                                if (r < 0) break
                                outs.write(buf, 0, r)
                                downloaded += r
                                val now = System.currentTimeMillis()
                                if (now - lastReportAt >= 200L) {
                                    lastReportAt = now
                                    val pct = if (totalBytes > 0) ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100) else -1
                                    runOnUiThread {
                                        webView.evaluateJavascript("window.__onNativeApkUpdateProgress && window.__onNativeApkUpdateProgress($pct,$downloaded,$totalBytes);", null)
                                    }
                                }
                            }
                            outs.flush()
                        }
                    }
                    conn.disconnect()

                    if (downloaded < 100_000L) {
                        tmpFile.delete()
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", "El APK descargado está incompleto ($downloaded bytes).")
                        }.toString())
                        return@launch
                    }
                    // Verify ZIP/APK PK header
                    val magic = ByteArray(2)
                    tmpFile.inputStream().use { it.read(magic) }
                    if (magic[0] != 0x50.toByte() || magic[1] != 0x4B.toByte()) {
                        tmpFile.delete()
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", "El archivo descargado no es un paquete APK válido.")
                        }.toString())
                        return@launch
                    }
                    if (destFile.exists()) destFile.delete()
                    if (!tmpFile.renameTo(destFile)) {
                        tmpFile.copyTo(destFile, overwrite = true)
                        tmpFile.delete()
                    }
                    runOnUiThread {
                        webView.evaluateJavascript("window.__onNativeApkUpdateProgress && window.__onNativeApkUpdateProgress(100,$downloaded,$totalBytes);", null)
                        val apkUri = FileProvider.getUriForFile(this@MainActivity, "${packageName}.fileprovider", destFile)
                        val installIntent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(apkUri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        startActivity(installIntent)
                    }
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", true)
                        put("bytes", downloaded)
                        put("fileName", destFile.name)
                    }.toString())
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error al descargar o instalar el APK")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun saveSilentJsonBackup(filename: String, jsonText: String): Boolean {
            return try {
                val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_").ifBlank { "geodata-preupdate-backup.json" }
                val bytes = jsonText.toByteArray(Charsets.UTF_8)
                val (wroteSync, _) = writeBytesToSyncFolder(safeName, "application/json", bytes)
                if (wroteSync) return true
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                        put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
                        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/geoData")
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                } else {
                    val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "geoData")
                    if (!dir.exists()) dir.mkdirs()
                    FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        // --- Native Bluetooth Heart Rate (BLE + Legacy Classic Watches & Chest Straps) ---

        @JavascriptInterface
        fun isNativeBleAvailable(): Boolean = BluetoothHrBridge.isAvailable(this@MainActivity)

        @JavascriptInterface
        fun requestNativeBlePermissions() {
            runOnUiThread { requestRuntimePermissionsIfNeeded() }
        }

        @JavascriptInterface
        fun scanNativeBluetooth(includeLegacy: Boolean, callbackId: String) {
            runOnUiThread {
                if (!BluetoothHrBridge.hasScanPermissions(this@MainActivity)) {
                    requestRuntimePermissionsIfNeeded()
                }
                BluetoothHrBridge.scanDevices(this@MainActivity, includeLegacy) { json ->
                    deliverNativeCallback(callbackId, json)
                }
            }
        }

        @JavascriptInterface
        fun connectNativeBluetooth(address: String, callbackId: String) {
            runOnUiThread {
                BluetoothHrBridge.connect(
                    context = this@MainActivity,
                    address = address,
                    onBpm = { bpm, batteryPct ->
                        runOnUiThread {
                            webView.evaluateJavascript(
                                "window.__onNativeBleBpm && window.__onNativeBleBpm($bpm, $batteryPct);",
                                null
                            )
                        }
                    },
                    onDisconnected = { name ->
                        runOnUiThread {
                            val nq = JSONObject.quote(name)
                            webView.evaluateJavascript(
                                "window.__onNativeBleDisconnected && window.__onNativeBleDisconnected($nq);",
                                null
                            )
                        }
                    },
                    onResult = { json ->
                        deliverNativeCallback(callbackId, json)
                    }
                )
            }
        }

        @JavascriptInterface
        fun disconnectNativeBluetooth() {
            BluetoothHrBridge.disconnect()
        }

        // --- Foreground GPS Service Controls & Single Fix Locate ---

        @JavascriptInterface
        fun getLowPowerFix(callbackId: String) {
            runOnUiThread {
                val hasFine = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                val hasCoarse = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                if (!hasFine && !hasCoarse) {
                    val err = JSONObject().apply {
                        put("ok", false)
                        put("error", "Concede permiso de ubicación")
                    }.toString()
                    deliverNativeCallback(callbackId, err)
                    return@runOnUiThread
                }
                val lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
                val now = System.currentTimeMillis()
                val bestRecent: Location? = try {
                    listOfNotNull(
                        lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER),
                        lm.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER),
                        lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                    ).filter { (now - it.time) in 0..120_000L && it.accuracy <= 250f }
                        .minByOrNull { it.accuracy }
                } catch (_: SecurityException) {
                    null
                }
                if (bestRecent != null) {
                    val okJson = JSONObject().apply {
                        put("ok", true)
                        put("lat", bestRecent.latitude)
                        put("lon", bestRecent.longitude)
                        put("ele", if (bestRecent.hasAltitude()) bestRecent.altitude else 5.0)
                        put("accuracy", bestRecent.accuracy.toDouble())
                    }.toString()
                    deliverNativeCallback(callbackId, okJson)
                    return@runOnUiThread
                }

                val localHandler = Handler(Looper.getMainLooper())
                var finished = false
                var singleListener: LocationListener? = null
                var timeoutRun: Runnable? = null

                val finishFix: (Location?) -> Unit = { loc ->
                    if (!finished) {
                        finished = true
                        singleListener?.let { l ->
                            try { lm.removeUpdates(l) } catch (_: Exception) {}
                        }
                        timeoutRun?.let { r -> localHandler.removeCallbacks(r) }
                        if (loc != null) {
                            val okJson = JSONObject().apply {
                                put("ok", true)
                                put("lat", loc.latitude)
                                put("lon", loc.longitude)
                                put("ele", if (loc.hasAltitude()) loc.altitude else 5.0)
                                put("accuracy", loc.accuracy.toDouble())
                            }.toString()
                            deliverNativeCallback(callbackId, okJson)
                        } else {
                            getSingleGpsFix(callbackId)
                        }
                    }
                }

                val listener = object : LocationListener {
                    override fun onLocationChanged(location: Location) {
                        finishFix(location)
                    }
                    @Deprecated("Deprecated in Java")
                    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {}
                }
                singleListener = listener

                var requested = false
                try {
                    if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                        lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 400L, 0f, listener, Looper.getMainLooper())
                        requested = true
                    }
                    if (lm.isProviderEnabled(LocationManager.PASSIVE_PROVIDER)) {
                        lm.requestLocationUpdates(LocationManager.PASSIVE_PROVIDER, 400L, 0f, listener, Looper.getMainLooper())
                    }
                } catch (_: SecurityException) {
                    finishFix(null)
                    return@runOnUiThread
                }

                if (!requested) {
                    finishFix(null)
                    return@runOnUiThread
                }

                val tRun = Runnable { finishFix(null) }
                timeoutRun = tRun
                localHandler.postDelayed(tRun, 4_500L)
            }
        }

        @JavascriptInterface
        fun getSingleGpsFix(callbackId: String) {
            runOnUiThread {
                val hasFine = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                val hasCoarse = ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                if (!hasFine && !hasCoarse) {
                    requestRuntimePermissionsIfNeeded()
                    val err = JSONObject().apply {
                        put("ok", false)
                        put("error", "Concede permiso de ubicación")
                    }.toString()
                    deliverNativeCallback(callbackId, err)
                    return@runOnUiThread
                }
                val lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
                val now = System.currentTimeMillis()
                val bestRecent: Location? = try {
                    val cands = listOfNotNull(
                        lm.getLastKnownLocation(LocationManager.GPS_PROVIDER),
                        lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
                    )
                    cands
                        .filter { (now - it.time) < 15_000L && it.accuracy <= 65f }
                        .minByOrNull { it.accuracy }
                } catch (_: SecurityException) {
                    null
                }
                if (bestRecent != null) {
                    val okJson = JSONObject().apply {
                        put("ok", true)
                        put("lat", bestRecent.latitude)
                        put("lon", bestRecent.longitude)
                        put("ele", if (bestRecent.hasAltitude()) bestRecent.altitude else 5.0)
                        put("accuracy", bestRecent.accuracy.toDouble())
                    }.toString()
                    deliverNativeCallback(callbackId, okJson)
                    return@runOnUiThread
                }

                val localHandler = Handler(Looper.getMainLooper())
                var finished = false
                var singleListener: LocationListener? = null
                var timeoutRun: Runnable? = null

                val finishFix: (Location?) -> Unit = { loc ->
                    if (!finished) {
                        finished = true
                        singleListener?.let { l ->
                            try { lm.removeUpdates(l) } catch (_: Exception) {}
                        }
                        timeoutRun?.let { r -> localHandler.removeCallbacks(r) }
                        if (loc != null) {
                            val okJson = JSONObject().apply {
                                put("ok", true)
                                put("lat", loc.latitude)
                                put("lon", loc.longitude)
                                put("ele", if (loc.hasAltitude()) loc.altitude else 5.0)
                                put("accuracy", loc.accuracy.toDouble())
                            }.toString()
                            deliverNativeCallback(callbackId, okJson)
                        } else {
                            val errJson = JSONObject().apply {
                                put("ok", false)
                                put("error", "No se pudo obtener la posición GPS actual.")
                            }.toString()
                            deliverNativeCallback(callbackId, errJson)
                        }
                    }
                }

                val listener = object : LocationListener {
                    override fun onLocationChanged(location: Location) {
                        finishFix(location)
                    }
                    @Deprecated("Deprecated in Java")
                    override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {}
                }
                singleListener = listener

                try {
                    var reqCount = 0
                    if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                        lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 400L, 0f, listener, Looper.getMainLooper())
                        reqCount++
                    }
                    if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                        lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 400L, 0f, listener, Looper.getMainLooper())
                        reqCount++
                    }
                    if (reqCount == 0) {
                        val fallback = try {
                            lm.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                                ?: lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
                        } catch (_: SecurityException) {
                            null
                        }
                        finishFix(fallback)
                        return@runOnUiThread
                    }
                } catch (_: SecurityException) {
                    finishFix(null)
                    return@runOnUiThread
                }

                val tRun = Runnable {
                    val fallback = try {
                        val list = listOfNotNull(
                            lm.getLastKnownLocation(LocationManager.GPS_PROVIDER),
                            lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
                        )
                        list.minByOrNull { it.accuracy }
                    } catch (_: SecurityException) {
                        null
                    }
                    finishFix(fallback)
                }
                timeoutRun = tRun
                localHandler.postDelayed(tRun, 7_000L)
            }
        }

        @JavascriptInterface
        fun startNativeGpsRecording(sampleMode: String) {
            val intent = Intent(this@MainActivity, GpsRecordingService::class.java).apply {
                action = GpsRecordingService.ACTION_START
                putExtra(GpsRecordingService.EXTRA_SAMPLE_MODE, sampleMode)
            }
            ContextCompat.startForegroundService(this@MainActivity, intent)
        }

        @JavascriptInterface
        fun pauseNativeGpsRecording(paused: Boolean) {
            val intent = Intent(this@MainActivity, GpsRecordingService::class.java).apply {
                action = if (paused) GpsRecordingService.ACTION_PAUSE else GpsRecordingService.ACTION_START
            }
            ContextCompat.startForegroundService(this@MainActivity, intent)
        }

        @JavascriptInterface
        fun stopNativeGpsRecording() {
            val intent = Intent(this@MainActivity, GpsRecordingService::class.java).apply {
                action = GpsRecordingService.ACTION_STOP
            }
            startService(intent)
        }

        @JavascriptInterface
        fun drainBufferedNativePoints(): String {
            return GpsRecordingService.drainBufferAsJson(this@MainActivity)
        }

        @JavascriptInterface
        fun startNativeChronology(intervalMin: Int, nightOverrideKey: String) {
            val intent = Intent(this@MainActivity, GpsRecordingService::class.java).apply {
                action = GpsRecordingService.ACTION_CHRONO_START
                putExtra(GpsRecordingService.EXTRA_CHRONO_INTERVAL_MIN, intervalMin.coerceIn(1, 180))
                putExtra(GpsRecordingService.EXTRA_CHRONO_NIGHT_OVERRIDE_KEY, nightOverrideKey)
            }
            ContextCompat.startForegroundService(this@MainActivity, intent)
        }

        @JavascriptInterface
        fun stopNativeChronology() {
            val intent = Intent(this@MainActivity, GpsRecordingService::class.java).apply {
                action = GpsRecordingService.ACTION_CHRONO_STOP
            }
            startService(intent)
        }

        @JavascriptInterface
        fun drainBufferedChronologyPoints(): String {
            return GpsRecordingService.drainChronoBufferAsJson(this@MainActivity)
        }

        // --- Google Health Connect (Heart Rate, Steps, Calories, SpO2) ---

        @JavascriptInterface
        fun getHealthConnectStatus(): String {
            return HealthConnectBridge.getAvailabilityStatus(this@MainActivity)
        }

        @JavascriptInterface
        fun openHealthConnectSettings() {
            runOnUiThread {
                HealthConnectBridge.openHealthConnectSettings(this@MainActivity)
            }
        }

        @JavascriptInterface
        fun requestHealthPermissions(callbackId: String) {
            val status = HealthConnectBridge.getAvailabilityStatus(this@MainActivity)
            if (status != "AVAILABLE") {
                val err = JSONObject().apply {
                    put("ok", false)
                    put("granted", false)
                    put("error", if (status == "UPDATE_REQUIRED") "Actualiza Google Health Connect en Play Store." else "Google Health Connect no disponible.")
                }.toString()
                deliverNativeCallback(callbackId, err)
                return
            }
            runOnUiThread {
                pendingHealthPermCallbackId = callbackId
                healthPermLauncher.launch(HealthConnectBridge.REQUIRED_PERMISSIONS)
            }
        }

        @JavascriptInterface
        fun readHealthData(startIso: String, endIso: String, callbackId: String) {
            mainScope.launch(Dispatchers.IO) {
                val json = try {
                    HealthConnectBridge.readHealthWindowJson(this@MainActivity, startIso, endIso)
                } catch (e: Exception) {
                    JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error leyendo Google Health Connect")
                    }.toString()
                }
                deliverNativeCallback(callbackId, json)
            }
        }

        @JavascriptInterface
        fun readHealthConnectRecovery(daysBack: Int, callbackId: String) {
            mainScope.launch(Dispatchers.IO) {
                val json = try {
                    HealthConnectBridge.readDailyRecoveryJson(this@MainActivity, daysBack)
                } catch (e: Exception) {
                    JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error leyendo recuperación de Google Health Connect")
                    }.toString()
                }
                deliverNativeCallback(callbackId, json)
            }
        }

        // --- Keep Screen On during GPS Follow / Recording ---

        @JavascriptInterface
        fun setKeepScreenOn(enabled: Boolean) {
            runOnUiThread {
                if (enabled) {
                    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            }
        }

        // --- Native File Export (GPX, KMZ, ZIP, JSON -> Android Downloads) ---

        @JavascriptInterface
        fun saveFileBase64(filename: String, mimeType: String, base64Data: String): Boolean {
            return try {
                val bytes = Base64.decode(base64Data, Base64.DEFAULT)
                val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                val effectiveMime = if (safeName.endsWith(".kmz", ignoreCase = true)) {
                    "application/octet-stream"
                } else {
                    mimeType.ifBlank { "application/octet-stream" }
                }
                val (wroteSync, syncLabel) = writeBytesToSyncFolder(safeName, effectiveMime, bytes)
                if (wroteSync) {
                    runOnUiThread {
                        Toast.makeText(
                            this@MainActivity,
                            "Guardado en $syncLabel/$safeName",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                    return true
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
                        put(MediaStore.MediaColumns.MIME_TYPE, effectiveMime)
                        put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/geoData")
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: return false
                    contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                } else {
                    val dir = File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "geoData"
                    )
                    if (!dir.exists()) dir.mkdirs()
                    FileOutputStream(File(dir, safeName)).use { it.write(bytes) }
                }
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Guardado en Descargas/geoData/$safeName",
                        Toast.LENGTH_LONG
                    ).show()
                }
                true
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Error al guardar archivo: ${e.message}",
                        Toast.LENGTH_LONG
                    ).show()
                }
                false
            }
        }

        @JavascriptInterface
        fun consumePendingExternalGpx(): String? {
            val payload = pendingIncomingGpxJson
            pendingIncomingGpxJson = null
            return payload
        }

        @JavascriptInterface
        fun consumePendingExternalGeo(): String? {
            val payload = pendingIncomingGeoJson
            pendingIncomingGeoJson = null
            return payload
        }

        @JavascriptInterface
        fun resolveRedirectUrl(url: String): String {
            return try {
                resolveUrlAndMeta(url).toString()
            } catch (_: Exception) {
                JSONObject().put("resolvedUrl", url).toString()
            }
        }

        @JavascriptInterface
        fun shareFileBase64(filename: String, mimeType: String, base64Data: String, chooserTitle: String): Boolean {
            return try {
                val bytes = Base64.decode(base64Data, Base64.DEFAULT)
                val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
                val exportDir = File(cacheDir, "exports").apply { if (!exists()) mkdirs() }
                val outFile = File(exportDir, safeName)
                FileOutputStream(outFile).use { it.write(bytes) }
                val uri = FileProvider.getUriForFile(this@MainActivity, "${packageName}.fileprovider", outFile)
                val isPdf = safeName.endsWith(".pdf", ignoreCase = true)
                val isImg = mimeType.startsWith("image/", ignoreCase = true) ||
                    safeName.endsWith(".jpg", ignoreCase = true) ||
                    safeName.endsWith(".jpeg", ignoreCase = true) ||
                    safeName.endsWith(".png", ignoreCase = true) ||
                    safeName.endsWith(".webp", ignoreCase = true)
                val resolvedMime = when {
                    isPdf -> "application/pdf"
                    isImg -> if (mimeType.startsWith("image/", ignoreCase = true)) mimeType else "image/jpeg"
                    else -> "*/*"
                }
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = resolvedMime
                    putExtra(Intent.EXTRA_STREAM, uri)
                    putExtra(Intent.EXTRA_SUBJECT, safeName)
                    if (chooserTitle.isNotBlank()) putExtra(Intent.EXTRA_TEXT, chooserTitle)
                    if (!isPdf && !isImg && mimeType.isNotBlank()) {
                        putExtra(Intent.EXTRA_MIME_TYPES, arrayOf(mimeType, "application/octet-stream", "*/*"))
                    }
                    clipData = ClipData.newUri(contentResolver, safeName, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                val title = chooserTitle.ifBlank { "Compartir $safeName" }
                runOnUiThread {
                    try {
                        startActivity(Intent.createChooser(sendIntent, title))
                    } catch (ex: Exception) {
                        Toast.makeText(
                            this@MainActivity,
                            "No hay aplicación compatible: ${ex.message}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
                true
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        "Error al compartir archivo: ${e.message}",
                        Toast.LENGTH_LONG
                    ).show()
                }
                false
            }
        }

        @JavascriptInterface
        fun pickAndReadLargeJson(callbackId: String) {
            runOnUiThread {
                try {
                    pendingLargeJsonCallbackId = callbackId
                    val syncInitUri = getSyncDirInitialDocUri()
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "*/*"
                        putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/json", "application/octet-stream", "*/*"))
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        if (syncInitUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            putExtra(DocumentsContract.EXTRA_INITIAL_URI, syncInitUri)
                        }
                    }
                    largeJsonPickerLauncher.launch(intent)
                } catch (e: Exception) {
                    pendingLargeJsonCallbackId = null
                    deliverNativeCallback(callbackId, """{"ok":false,"error":"No se pudo abrir el selector"}""")
                }
            }
        }

        @JavascriptInterface
        fun openExternalUrl(url: String, floating: Boolean): Boolean {
            return try {
                val trimmed = url.trim()
                if (!trimmed.startsWith("https://", ignoreCase = true) && !trimmed.startsWith("http://", ignoreCase = true)) {
                    return false
                }
                val uri = Uri.parse(trimmed)
                val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    if (floating && Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && isInMultiWindowMode) {
                        addFlags(Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT)
                    }
                }
                runOnUiThread {
                    try {
                        startActivity(intent)
                    } catch (ex: Exception) {
                        Toast.makeText(
                            this@MainActivity,
                            "No se pudo abrir el navegador: ${ex.message}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun openAiBrowser(url: String, useExternal: Boolean): Boolean {
            if (useExternal) {
                return openExternalUrl(url, true)
            }
            return try {
                val trimmed = url.trim()
                if (!trimmed.startsWith("https://", ignoreCase = true) && !trimmed.startsWith("http://", ignoreCase = true)) {
                    return false
                }
                val uri = Uri.parse(trimmed)
                runOnUiThread {
                    try {
                        val customTabsIntent = CustomTabsIntent.Builder()
                            .setShowTitle(true)
                            .setUrlBarHidingEnabled(true)
                            .setShareState(CustomTabsIntent.SHARE_STATE_ON)
                            .setColorScheme(CustomTabsIntent.COLOR_SCHEME_SYSTEM)
                            .build()
                        customTabsIntent.launchUrl(this@MainActivity, uri)
                    } catch (_: Exception) {
                        openExternalUrl(trimmed, true)
                    }
                }
                true
            } catch (_: Exception) {
                openExternalUrl(url, true)
            }
        }

        @JavascriptInterface
        fun copyToClipboard(text: String): Boolean {
            return try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return false
                val clip = ClipData.newPlainText("geoData AI Prompt", text)
                runOnUiThread {
                    try {
                        cm.setPrimaryClip(clip)
                    } catch (_: Exception) {}
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun readClipboardText(): String {
            return try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return ""
                val clip = cm.primaryClip ?: return ""
                if (clip.itemCount <= 0) return ""
                val item = clip.getItemAt(0) ?: return ""
                item.coerceToText(this@MainActivity)?.toString() ?: ""
            } catch (_: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun readClipboardHtml(): String {
            return try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return ""
                val clip = cm.primaryClip ?: return ""
                if (clip.itemCount <= 0) return ""
                val item = clip.getItemAt(0) ?: return ""
                item.htmlText ?: ""
            } catch (_: Exception) {
                ""
            }
        }

        @JavascriptInterface
        fun shareText(text: String, chooserTitle: String): Boolean {
            return try {
                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                    type = "text/plain"
                    putExtra(Intent.EXTRA_TEXT, text)
                    if (chooserTitle.isNotBlank()) putExtra(Intent.EXTRA_SUBJECT, chooserTitle)
                }
                val title = chooserTitle.ifBlank { "Compartir prompt de ruta" }
                runOnUiThread {
                    try {
                        startActivity(Intent.createChooser(sendIntent, title))
                    } catch (ex: Exception) {
                        Toast.makeText(
                            this@MainActivity,
                            "No hay aplicación compatible: ${ex.message}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        // --- Native Android Photo Gallery Scanner, Smart Cross-Device Viewer & Google Photos Fallback ---

        private fun normalizeToCanonicalMediaStoreUri(rawUri: Uri, cleanName: String, dateMs: Long): Uri? {
            try {
                val auth = rawUri.authority.orEmpty()
                // 1. Already a MediaStore external/external_primary image URI -> normalize to EXTERNAL_CONTENT_URI/<id>
                if (auth == MediaStore.AUTHORITY) {
                    val segs = rawUri.pathSegments
                    val idStr = segs.lastOrNull()
                    val numId = idStr?.toLongOrNull()
                    if (numId != null && numId >= 0L && segs.contains("images")) {
                        val canonical = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, numId)
                        var matched = false
                        contentResolver.query(
                            canonical,
                            arrayOf(MediaStore.Images.Media.DISPLAY_NAME),
                            null,
                            null,
                            null
                        )?.use { c ->
                            if (c.moveToFirst()) {
                                val col = c.getColumnIndex(MediaStore.Images.Media.DISPLAY_NAME)
                                val foundName = if (col >= 0) (c.getString(col) ?: "") else ""
                                matched = cleanName.isBlank() || foundName.equals(cleanName, ignoreCase = true)
                            }
                        }
                        if (matched) return canonical
                    }
                }
                // 2. DocumentsProvider media URI (content://com.android.providers.media.documents/document/image%3A12345)
                if (auth == "com.android.providers.media.documents") {
                    val docId = try { DocumentsContract.getDocumentId(rawUri) } catch (_: Exception) { null }
                    val numId = docId?.substringAfter(':')?.toLongOrNull()
                    if (numId != null && numId >= 0L) {
                        val canonical = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, numId)
                        var matched = false
                        contentResolver.query(
                            canonical,
                            arrayOf(MediaStore.Images.Media.DISPLAY_NAME),
                            null,
                            null,
                            null
                        )?.use { c ->
                            if (c.moveToFirst()) {
                                val col = c.getColumnIndex(MediaStore.Images.Media.DISPLAY_NAME)
                                val foundName = if (col >= 0) (c.getString(col) ?: "") else ""
                                matched = cleanName.isBlank() || foundName.equals(cleanName, ignoreCase = true)
                            }
                        }
                        if (matched) return canonical
                    }
                }
                // 3. Other readable content:// URI (e.g. Photo Picker or FileProvider): inspect DISPLAY_NAME & verify readable
                var probedName = ""
                var readable = false
                contentResolver.query(
                    rawUri,
                    arrayOf(OpenableColumns.DISPLAY_NAME),
                    null,
                    null,
                    null
                )?.use { c ->
                    if (c.moveToFirst()) {
                        readable = true
                        val col = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (col >= 0) probedName = c.getString(col) ?: ""
                    }
                }
                val lookupName = cleanName.ifBlank { probedName }
                if (lookupName.isNotBlank()) {
                    val msHit = queryMediaStoreImageUri(lookupName, dateMs)
                    if (msHit != null) return msHit
                }
                if (readable && (cleanName.isBlank() || probedName.equals(cleanName, ignoreCase = true))) {
                    return rawUri
                }
            } catch (_: Exception) {}
            return null
        }

        private fun queryMediaStoreImageUri(cleanName: String, dateMs: Long): Uri? {
            val proj = arrayOf(
                MediaStore.Images.Media._ID,
                MediaStore.Images.Media.DISPLAY_NAME,
                MediaStore.Images.Media.DATE_TAKEN,
                MediaStore.Images.Media.DATE_MODIFIED
            )
            if (cleanName.isNotBlank()) {
                try {
                    var bestId = -1L
                    var bestDiff = Long.MAX_VALUE
                    contentResolver.query(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                        proj,
                        "LOWER(${MediaStore.Images.Media.DISPLAY_NAME}) = ?",
                        arrayOf(cleanName.lowercase(Locale.US)),
                        null
                    )?.use { c ->
                        val idIdx = c.getColumnIndex(MediaStore.Images.Media._ID)
                        val takenIdx = c.getColumnIndex(MediaStore.Images.Media.DATE_TAKEN)
                        val modIdx = c.getColumnIndex(MediaStore.Images.Media.DATE_MODIFIED)
                        while (c.moveToNext()) {
                            val id = if (idIdx >= 0) c.getLong(idIdx) else -1L
                            if (id < 0L) continue
                            val taken = if (takenIdx >= 0) c.getLong(takenIdx) else 0L
                            val mod = if (modIdx >= 0) c.getLong(modIdx) * 1000L else 0L
                            val ts = if (taken > 0L) taken else mod
                            val diff = if (dateMs > 0L && ts > 0L) kotlin.math.abs(ts - dateMs) else 0L
                            if (bestId < 0L || diff < bestDiff) {
                                bestId = id
                                bestDiff = diff
                            }
                        }
                    }
                    if (bestId >= 0L) {
                        return ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, bestId)
                    }
                } catch (_: Exception) {}
            }
            if (dateMs > 0L) {
                try {
                    var bestId = -1L
                    var bestDiff = Long.MAX_VALUE
                    val secMin = (dateMs / 1000L) - 10L
                    val secMax = (dateMs / 1000L) + 10L
                    contentResolver.query(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                        proj,
                        "(${MediaStore.Images.Media.DATE_TAKEN} BETWEEN ? AND ?) OR (${MediaStore.Images.Media.DATE_MODIFIED} BETWEEN ? AND ?)",
                        arrayOf(
                            (dateMs - 8000L).toString(),
                            (dateMs + 8000L).toString(),
                            secMin.toString(),
                            secMax.toString()
                        ),
                        null
                    )?.use { c ->
                        val idIdx = c.getColumnIndex(MediaStore.Images.Media._ID)
                        val takenIdx = c.getColumnIndex(MediaStore.Images.Media.DATE_TAKEN)
                        val modIdx = c.getColumnIndex(MediaStore.Images.Media.DATE_MODIFIED)
                        while (c.moveToNext()) {
                            val id = if (idIdx >= 0) c.getLong(idIdx) else -1L
                            if (id < 0L) continue
                            val taken = if (takenIdx >= 0) c.getLong(takenIdx) else 0L
                            val mod = if (modIdx >= 0) c.getLong(modIdx) * 1000L else 0L
                            val ts = if (taken > 0L) taken else mod
                            val diff = kotlin.math.abs(ts - dateMs)
                            if (bestId < 0L || diff < bestDiff) {
                                bestId = id
                                bestDiff = diff
                            }
                        }
                    }
                    if (bestId >= 0L) {
                        return ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, bestId)
                    }
                } catch (_: Exception) {}
            }
            return null
        }

        private fun resolveLocalPhotoUri(contentUriStr: String, fileName: String, dateMs: Long): Pair<Uri, String>? {
            val cleanName = fileName.trim()
            if (contentUriStr.startsWith("content://")) {
                val u = normalizeToCanonicalMediaStoreUri(Uri.parse(contentUriStr), cleanName, dateMs)
                if (u != null) return Pair(u, "uri")
            }
            val ms = queryMediaStoreImageUri(cleanName, dateMs)
            if (ms != null) return Pair(ms, "mediastore")
            return null
        }

        private fun buildViewImageIntent(targetUri: Uri, targetPackage: String? = null): Intent {
            val mime = contentResolver.getType(targetUri) ?: "image/jpeg"
            return Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(targetUri, mime)
                addCategory(Intent.CATEGORY_DEFAULT)
                clipData = ClipData.newRawUri("", targetUri)
                if (!targetPackage.isNullOrBlank()) {
                    setPackage(targetPackage)
                }
                // NEW_DOCUMENT | MULTIPLE_TASK ensures OEM galleries (Xiaomi/MIUI/HyperOS, Samsung)
                // open a fresh viewer on THIS exact image instead of resuming a previously opened photo.
                addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION or
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_NEW_DOCUMENT or
                    Intent.FLAG_ACTIVITY_MULTIPLE_TASK
                )
            }
        }

        private fun openUrlInBrowserExcludingPhotos(url: String): Boolean {
            val uri = Uri.parse(url)
            // First try Custom Tabs (always opens in user's real browser, never hijacked by Google Photos app)
            try {
                val customTabs = CustomTabsIntent.Builder().build()
                customTabs.intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                // Explicitly resolve a web browser package (using https://example.com so Google Photos isn't matched)
                val probe = Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com"))
                val browserPkg = probe.resolveActivity(packageManager)?.packageName
                if (!browserPkg.isNullOrBlank() && browserPkg != "android" && browserPkg != "com.google.android.apps.photos") {
                    customTabs.intent.setPackage(browserPkg)
                }
                runOnUiThread {
                    try {
                        customTabs.launchUrl(this@MainActivity, uri)
                    } catch (_: Exception) {
                        val fallback = Intent(Intent.ACTION_VIEW, uri).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        try { startActivity(fallback) } catch (_: Exception) {}
                    }
                }
                return true
            } catch (_: Exception) {}
            return try {
                val browserProbe = Intent(Intent.ACTION_VIEW, Uri.parse("https://example.com"))
                val browserPkg = browserProbe.resolveActivity(packageManager)?.packageName
                val webIntent = Intent(Intent.ACTION_VIEW, uri).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    if (!browserPkg.isNullOrBlank() && browserPkg != "android" && browserPkg != "com.google.android.apps.photos") {
                        setPackage(browserPkg)
                    }
                }
                runOnUiThread {
                    try { startActivity(webIntent) } catch (_: Exception) {}
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun openGalleryPhoto(contentUriStr: String): Boolean {
            return try {
                val raw = Uri.parse(contentUriStr)
                val targetUri = normalizeToCanonicalMediaStoreUri(raw, "", 0L) ?: raw
                val intent = buildViewImageIntent(targetUri)
                runOnUiThread {
                    try {
                        startActivity(intent)
                    } catch (e: Exception) {
                        Toast.makeText(this@MainActivity, "No se pudo abrir en galería: ${e.message}", Toast.LENGTH_SHORT).show()
                    }
                }
                true
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this@MainActivity, "No se pudo abrir en galería: ${e.message}", Toast.LENGTH_SHORT).show()
                }
                false
            }
        }

        @JavascriptInterface
        fun openGalleryPhotoSmart(
            contentUriStr: String,
            fileName: String,
            dateMs: Long,
            placeName: String,
            callbackId: String
        ) {
            Thread {
                val cleanName = fileName.trim()
                val baseNoExt = cleanName.replace(Regex("\\.[^.]+$"), "").trim()
                val datePart = if (dateMs > 0L) {
                    try {
                        java.text.SimpleDateFormat("yyyy-MM-dd", Locale.US).format(java.util.Date(dateMs))
                    } catch (_: Exception) { "" }
                } else ""
                val gPhotosQuery = when {
                    baseNoExt.isNotBlank() && !baseNoExt.equals("foto", true) -> baseNoExt
                    datePart.isNotBlank() && placeName.isNotBlank() -> "$datePart ${placeName.trim()}"
                    datePart.isNotBlank() -> datePart
                    placeName.isNotBlank() -> placeName.trim()
                    else -> cleanName
                }

                fun openUriNow(targetUri: Uri): Boolean {
                    return try {
                        val intent = buildViewImageIntent(targetUri)
                        runOnUiThread {
                            try { startActivity(intent) } catch (_: Exception) {}
                        }
                        true
                    } catch (_: Exception) {
                        false
                    }
                }

                try {
                    val found = resolveLocalPhotoUri(contentUriStr, cleanName, dateMs)
                    if (found != null && openUriNow(found.first)) {
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", true)
                            put("source", found.second)
                            put("resolvedUri", found.first.toString())
                        }.toString())
                        return@Thread
                    }

                    // Not found locally on this device -> let JS offer/open Google Photos web search
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("notFoundLocally", true)
                        put("googlePhotosQuery", gPhotosQuery)
                    }.toString())
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("notFoundLocally", true)
                        put("googlePhotosQuery", gPhotosQuery)
                        put("error", e.message ?: "Error buscando foto local")
                    }.toString())
                }
            }.start()
        }

        @JavascriptInterface
        fun getLastPickedPhotoInfo(): String {
            return lastPickedPhotoMetaJson
        }

        @JavascriptInterface
        fun sharePhotoSmart(
            contentUriStr: String,
            fileName: String,
            dateMs: Long,
            fallbackBase64: String,
            chooserTitle: String
        ): Boolean {
            Thread {
                val cleanName = fileName.trim()
                try {
                    val found = resolveLocalPhotoUri(contentUriStr, cleanName, dateMs)
                    if (found != null) {
                        val u = found.first
                        val mime = contentResolver.getType(u) ?: "image/jpeg"
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            type = mime
                            putExtra(Intent.EXTRA_STREAM, u)
                            if (chooserTitle.isNotBlank()) putExtra(Intent.EXTRA_TEXT, chooserTitle)
                            clipData = ClipData.newRawUri("", u)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        val title = chooserTitle.ifBlank { "Compartir foto" }
                        runOnUiThread {
                            try { startActivity(Intent.createChooser(sendIntent, title)) } catch (_: Exception) {}
                        }
                        return@Thread
                    }

                    // Fallback: share embedded JPEG bytes as native image/jpeg
                    if (fallbackBase64.isNotBlank()) {
                        val safeName = if (cleanName.isNotBlank()) cleanName else "foto_geodata.jpg"
                        shareFileBase64(safeName, "image/jpeg", fallbackBase64, chooserTitle)
                    }
                } catch (e: Exception) {
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, "Error compartiendo foto: ${e.message}", Toast.LENGTH_LONG).show()
                    }
                }
            }.start()
            return true
        }

        @JavascriptInterface
        fun openInGooglePhotosSmart(
            contentUriStr: String,
            fileName: String,
            dateMs: Long,
            query: String
        ): Boolean {
            Thread {
                try {
                    val found = resolveLocalPhotoUri(contentUriStr, fileName.trim(), dateMs)
                    if (found != null) {
                        val photosPkg = "com.google.android.apps.photos"
                        val appIntent = buildViewImageIntent(found.first, photosPkg)
                        if (appIntent.resolveActivity(packageManager) != null) {
                            runOnUiThread {
                                try { startActivity(appIntent) } catch (_: Exception) {}
                            }
                            return@Thread
                        }
                    }
                    // Not local or Google Photos app unavailable -> open Google Photos web search in browser
                    // (Google Photos native app does NOT execute /search/ URLs, so we must use a real browser)
                    val clean = query.trim()
                    val url = if (clean.isNotBlank()) {
                        "https://photos.google.com/search/${Uri.encode(clean)}"
                    } else {
                        "https://photos.google.com/"
                    }
                    openUrlInBrowserExcludingPhotos(url)
                } catch (e: Exception) {
                    runOnUiThread {
                        Toast.makeText(this@MainActivity, "No se pudo abrir Google Fotos: ${e.message}", Toast.LENGTH_SHORT).show()
                    }
                }
            }.start()
            return true
        }

        @JavascriptInterface
        fun openInGooglePhotos(query: String): Boolean {
            val clean = query.trim()
            val url = if (clean.isNotBlank()) {
                "https://photos.google.com/search/${Uri.encode(clean)}"
            } else {
                "https://photos.google.com/"
            }
            return try {
                // Open Google Photos search in a real web browser (CustomTabs/browser),
                // because the native com.google.android.apps.photos app ignores /search/ deep links.
                openUrlInBrowserExcludingPhotos(url)
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this@MainActivity, "No se pudo abrir Google Fotos: ${e.message}", Toast.LENGTH_SHORT).show()
                }
                false
            }
        }

        // --- Native Google Drive Backup & Incremental Sync Bridge (folder: "geodata") ---

        @JavascriptInterface
        fun driveGetInfo(): String {
            return try {
                googleDriveBridge.getInfoJson().toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Error Drive")
                }.toString()
            }
        }

        @JavascriptInterface
        fun driveAuthorize(interactive: Boolean, callbackId: String) {
            runOnUiThread {
                googleDriveBridge.authorize(interactive) { result ->
                    deliverNativeCallback(callbackId, result.toString())
                }
            }
        }

        @JavascriptInterface
        fun driveRevoke(token: String, callbackId: String) {
            googleDriveBridge.revoke(token) { result ->
                deliverNativeCallback(callbackId, result.toString())
            }
        }

        @JavascriptInterface
        fun driveEnsureFolder(token: String, callbackId: String) {
            Thread {
                val res = try {
                    googleDriveBridge.ensureGeodataFolder(token)
                } catch (e: Exception) {
                    JSONObject().apply { put("ok", false); put("error", e.message ?: "Error Drive") }
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        @JavascriptInterface
        fun driveListFiles(token: String, folderId: String, callbackId: String) {
            Thread {
                val res = try {
                    googleDriveBridge.listFiles(token, folderId)
                } catch (e: Exception) {
                    JSONObject().apply { put("ok", false); put("error", e.message ?: "Error Drive") }
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        @JavascriptInterface
        fun driveDownloadFile(token: String, fileId: String, cacheKey: String, callbackId: String) {
            Thread {
                val safeKey = cacheKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(80).ifBlank { "drive_dl" }
                val cacheFile = File(cacheDir, "geodata_drive_$safeKey.json")
                val res = try {
                    googleDriveBridge.downloadFileToCache(token, fileId, cacheFile)
                } catch (e: Exception) {
                    JSONObject().apply { put("ok", false); put("error", e.message ?: "Error descargando Drive") }
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        @JavascriptInterface
        fun driveStageStart(stageKey: String): Boolean {
            return try {
                val safe = stageKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(64).ifBlank { "upload" }
                val f = File(cacheDir, "geodata_stage_$safe.json")
                if (f.exists()) f.delete()
                f.createNewFile()
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun driveStageAppend(stageKey: String, chunk: String): Boolean {
            return try {
                val safe = stageKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(64).ifBlank { "upload" }
                val f = File(cacheDir, "geodata_stage_$safe.json")
                FileOutputStream(f, true).use { it.write(chunk.toByteArray(Charsets.UTF_8)) }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun driveUploadStaged(
            token: String,
            folderId: String,
            fileName: String,
            existingFileId: String,
            stageKey: String,
            callbackId: String
        ) {
            Thread {
                val safe = stageKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(64).ifBlank { "upload" }
                val f = File(cacheDir, "geodata_stage_$safe.json")
                val res = try {
                    googleDriveBridge.uploadFileFromCache(
                        token,
                        folderId,
                        fileName,
                        existingFileId.ifBlank { null },
                        f
                    )
                } catch (e: Exception) {
                    JSONObject().apply { put("ok", false); put("error", e.message ?: "Error subiendo Drive") }
                } finally {
                    try { if (f.exists()) f.delete() } catch (_: Exception) {}
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        @JavascriptInterface
        fun driveDeleteFile(token: String, fileId: String, callbackId: String) {
            Thread {
                val res = try {
                    googleDriveBridge.deleteFile(token, fileId)
                } catch (e: Exception) {
                    JSONObject().apply { put("ok", false); put("error", e.message ?: "Error borrando Drive") }
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        /**
         * Streams a staged JSON payload via POST to a user's Google Apps Script Web App URL
         * (zero-OAuth Drive sync into "Mi unidad / geodata"), properly converting Google's
         * 302/303 redirect into a follow-up GET and saving the JSON response to /geodata-temp/.
         */
        @JavascriptInterface
        fun appsScriptPostStaged(webAppUrl: String, stageKey: String, cacheKey: String, callbackId: String) {
            Thread {
                val safeStage = stageKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(64).ifBlank { "apps_req" }
                val stageFile = File(cacheDir, "geodata_stage_$safeStage.json")
                val safeOut = cacheKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(64).ifBlank { "apps_resp" }
                val outFile = File(cacheDir, "geodata_apps_$safeOut.json")
                var postConn: HttpURLConnection? = null
                var getConn: HttpURLConnection? = null
                try {
                    val trimmedUrl = webAppUrl.trim()
                    if (!trimmedUrl.startsWith("https://script.google.com/")) {
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", "La URL debe empezar por https://script.google.com/")
                        }.toString())
                        return@Thread
                    }
                    if (!stageFile.exists()) {
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", "Archivo temporal de petición no encontrado.")
                        }.toString())
                        return@Thread
                    }

                    postConn = (URL(trimmedUrl).openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        instanceFollowRedirects = false
                        doOutput = true
                        connectTimeout = 25000
                        readTimeout = 90000
                        setRequestProperty("Content-Type", "text/plain; charset=UTF-8")
                        setRequestProperty("Accept", "application/json, text/plain, */*")
                        setFixedLengthStreamingMode(stageFile.length())
                    }
                    java.io.BufferedOutputStream(postConn.outputStream, 32768).use { out ->
                        java.io.FileInputStream(stageFile).use { fis ->
                            val buf = ByteArray(32768)
                            while (true) {
                                val n = fis.read(buf)
                                if (n <= 0) break
                                out.write(buf, 0, n)
                            }
                        }
                        out.flush()
                    }

                    var code = postConn.responseCode
                    var activeConn: HttpURLConnection = postConn
                    var redirects = 0
                    while (code in 300..308 && redirects < 6) {
                        val loc = activeConn.getHeaderField("Location") ?: break
                        val nextUrl = URL(activeConn.url, loc).toString()
                        if (activeConn !== postConn) activeConn.disconnect()
                        getConn = (URL(nextUrl).openConnection() as HttpURLConnection).apply {
                            requestMethod = "GET"
                            instanceFollowRedirects = false
                            connectTimeout = 25000
                            readTimeout = 90000
                            setRequestProperty("Accept", "application/json, text/plain, */*")
                        }
                        activeConn = getConn
                        code = activeConn.responseCode
                        redirects++
                    }

                    val stream = if (code in 200..299) activeConn.inputStream else activeConn.errorStream
                    if (outFile.exists()) outFile.delete()
                    var total = 0L
                    if (stream != null) {
                        java.io.BufferedInputStream(stream, 32768).use { inp ->
                            FileOutputStream(outFile).use { fos ->
                                val buf = ByteArray(32768)
                                while (true) {
                                    val n = inp.read(buf)
                                    if (n <= 0) break
                                    fos.write(buf, 0, n)
                                    total += n
                                }
                                fos.flush()
                            }
                        }
                    }

                    if (code !in 200..299) {
                        val snippet = try { outFile.readText(Charsets.UTF_8).take(260) } catch (_: Exception) { "" }
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("status", code)
                            put("error", "Apps Script respondió HTTP $code: $snippet")
                        }.toString())
                        return@Thread
                    }

                    // Guard against HTML Google login page when Web App access wasn't set to "Anyone"
                    val head = try {
                        java.io.FileInputStream(outFile).use { fis ->
                            val b = ByteArray(128)
                            val n = fis.read(b)
                            if (n > 0) String(b, 0, n, Charsets.UTF_8).trimStart() else ""
                        }
                    } catch (_: Exception) { "" }
                    if (head.startsWith("<")) {
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", "El script devolvió una página HTML en vez de JSON. En Apps Script, al implementar elige «Quién tiene acceso: Cualquier persona» y usa la URL terminada en /exec.")
                        }.toString())
                        return@Thread
                    }

                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", true)
                        put("sizeBytes", total)
                        put("url", "https://appassets.androidplatform.net/geodata-temp/${outFile.name}?t=${System.currentTimeMillis()}")
                    }.toString())
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error conectando con Apps Script")
                    }.toString())
                } finally {
                    try { postConn?.disconnect() } catch (_: Exception) {}
                    try { getConn?.disconnect() } catch (_: Exception) {}
                    try { if (stageFile.exists()) stageFile.delete() } catch (_: Exception) {}
                }
            }.start()
        }

        /* ====================================================================
           Local Folder Incremental Backup via Android SAF (Zero Cloud / Zero OAuth)
           ==================================================================== */

        @JavascriptInterface
        fun localBackupGetInfo(): String {
            return try {
                val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
                val uriStr = prefs.getString("tree_uri", "") ?: ""
                val name = prefs.getString("folder_name", "") ?: ""
                val syncPath = getSavedSyncDirPath()
                var hasPerm = false
                if (uriStr.isNotBlank() && syncPath.isNotBlank()) {
                    val uri = Uri.parse(uriStr)
                    hasPerm = contentResolver.persistedUriPermissions.any {
                        it.uri == uri && it.isReadPermission && it.isWritePermission
                    }
                }
                JSONObject().apply {
                    put("ok", true)
                    put("supported", true)
                    put("configured", uriStr.isNotBlank() && hasPerm && syncPath.isNotBlank())
                    put("folderUri", if (hasPerm && syncPath.isNotBlank()) uriStr else "")
                    put("folderName", if (hasPerm && syncPath.isNotBlank()) name else "")
                    put("syncDirPath", syncPath)
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("supported", true)
                    put("syncDirPath", defaultSyncDirPath)
                    put("error", e.message ?: "Error leyendo carpeta local")
                }.toString()
            }
        }

        @JavascriptInterface
        fun localBackupSetSyncPath(path: String): String {
            return try {
                val normalized = setSavedSyncDirPath(path)
                val info = JSONObject(localBackupGetInfo())
                info.put("syncDirPath", normalized)
                info.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Error guardando ruta de sincronización")
                }.toString()
            }
        }

        @JavascriptInterface
        fun localBackupPickFolder(callbackId: String) {
            localBackupPickFolderWithPath(getSavedSyncDirPath(), callbackId)
        }

        @JavascriptInterface
        fun localBackupPickFolderWithPath(initialPath: String, callbackId: String) {
            runOnUiThread {
                try {
                    val targetPath = normalizeSyncDirPath(initialPath).ifBlank { getSavedSyncDirPath() }
                    if (targetPath.isNotBlank()) setSavedSyncDirPath(targetPath)
                    pendingLocalBackupPickCbId = callbackId
                    val initUri = buildInitialUriFromRelativePath(targetPath)
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                        addFlags(
                            Intent.FLAG_GRANT_READ_URI_PERMISSION or
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                                Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                        )
                        if (initUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            putExtra(DocumentsContract.EXTRA_INITIAL_URI, initUri)
                        }
                    }
                    localBackupFolderLauncher.launch(intent)
                } catch (e: Exception) {
                    pendingLocalBackupPickCbId = null
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", "No se pudo abrir el selector de carpetas: ${e.message}")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun localBackupDisconnect(): Boolean {
            return try {
                val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
                val uriStr = prefs.getString("tree_uri", null)
                if (!uriStr.isNullOrBlank()) {
                    try {
                        contentResolver.releasePersistableUriPermission(
                            Uri.parse(uriStr),
                            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                        )
                    } catch (_: Exception) {}
                }
                prefs.edit().remove("tree_uri").remove("folder_name").apply()
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun localBackupListFiles(callbackId: String) {
            Thread {
                val res = try {
                    val treeUri = getSavedLocalBackupTreeUri()
                        ?: throw IllegalStateException("No hay carpeta local seleccionada.")
                    val treeDocId = DocumentsContract.getTreeDocumentId(treeUri)
                    val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, treeDocId)
                    val files = JSONArray()
                    val proj = arrayOf(
                        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                        DocumentsContract.Document.COLUMN_SIZE,
                        DocumentsContract.Document.COLUMN_MIME_TYPE
                    )
                    contentResolver.query(childrenUri, proj, null, null, null)?.use { c ->
                        while (c.moveToNext()) {
                            val docId = c.getString(0) ?: continue
                            val name = c.getString(1) ?: continue
                            val mod = c.getLong(2)
                            val size = c.getLong(3)
                            val mime = c.getString(4) ?: ""
                            if (mime == DocumentsContract.Document.MIME_TYPE_DIR) continue
                            if (!name.startsWith("geodata-") || !name.endsWith(".json")) continue
                            files.put(JSONObject().apply {
                                put("id", docId)
                                put("name", name)
                                put("modifiedTime", mod.toString())
                                put("size", size.toString())
                            })
                        }
                    }
                    JSONObject().apply {
                        put("ok", true)
                        put("files", files)
                    }
                } catch (e: Exception) {
                    JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error leyendo archivos de la carpeta local")
                    }
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        @JavascriptInterface
        fun localBackupDownloadFile(docId: String, cacheKey: String, callbackId: String) {
            Thread {
                val res = try {
                    val treeUri = getSavedLocalBackupTreeUri()
                        ?: throw IllegalStateException("No hay carpeta local seleccionada.")
                    val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                    val safeKey = cacheKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(80).ifBlank { "local_dl" }
                    val cacheFile = File(cacheDir, "geodata_local_$safeKey.json")
                    if (cacheFile.exists()) cacheFile.delete()
                    var total = 0L
                    contentResolver.openInputStream(docUri)?.use { input ->
                        FileOutputStream(cacheFile).use { output ->
                            val buf = ByteArray(32768)
                            while (true) {
                                val n = input.read(buf)
                                if (n <= 0) break
                                output.write(buf, 0, n)
                                total += n
                            }
                            output.flush()
                        }
                    } ?: throw IllegalStateException("No se pudo leer el archivo local.")
                    JSONObject().apply {
                        put("ok", true)
                        put("sizeBytes", total)
                        put("url", "https://appassets.androidplatform.net/geodata-temp/${cacheFile.name}?t=${System.currentTimeMillis()}")
                    }
                } catch (e: Exception) {
                    JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error leyendo archivo local")
                    }
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        @JavascriptInterface
        fun localBackupUploadStaged(
            fileName: String,
            existingDocId: String,
            stageKey: String,
            callbackId: String
        ) {
            Thread {
                val safe = stageKey.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(64).ifBlank { "local_up" }
                val stageFile = File(cacheDir, "geodata_stage_$safe.json")
                val res = try {
                    val treeUri = getSavedLocalBackupTreeUri()
                        ?: throw IllegalStateException("No hay carpeta local seleccionada.")
                    val treeDocId = DocumentsContract.getTreeDocumentId(treeUri)
                    var targetUri: Uri? = null
                    if (existingDocId.isNotBlank()) {
                        targetUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, existingDocId)
                    }
                    if (targetUri == null) {
                        val parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, treeDocId)
                        targetUri = DocumentsContract.createDocument(
                            contentResolver,
                            parentUri,
                            "application/json",
                            fileName
                        ) ?: throw IllegalStateException("No se pudo crear $fileName en la carpeta local.")
                    }
                    val outStream = try {
                        contentResolver.openOutputStream(targetUri, "wt")
                    } catch (_: Exception) {
                        contentResolver.openOutputStream(targetUri, "w")
                    } ?: throw IllegalStateException("No se pudo escribir en $fileName.")
                    outStream.use { out ->
                        java.io.FileInputStream(stageFile).use { fis ->
                            val buf = ByteArray(32768)
                            while (true) {
                                val n = fis.read(buf)
                                if (n <= 0) break
                                out.write(buf, 0, n)
                            }
                            out.flush()
                        }
                    }
                    val docId = DocumentsContract.getDocumentId(targetUri)
                    JSONObject().apply {
                        put("ok", true)
                        put("id", docId)
                        put("name", fileName)
                        put("size", stageFile.length().toString())
                    }
                } catch (e: Exception) {
                    JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error guardando $fileName en carpeta local")
                    }
                } finally {
                    try { if (stageFile.exists()) stageFile.delete() } catch (_: Exception) {}
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        @JavascriptInterface
        fun localBackupDeleteFile(docId: String, callbackId: String) {
            Thread {
                val res = try {
                    val treeUri = getSavedLocalBackupTreeUri()
                    if (treeUri != null && docId.isNotBlank()) {
                        val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                        try { DocumentsContract.deleteDocument(contentResolver, docUri) } catch (_: Exception) {}
                    }
                    JSONObject().apply { put("ok", true) }
                } catch (e: Exception) {
                    JSONObject().apply { put("ok", false); put("error", e.message ?: "Error borrando archivo local") }
                }
                deliverNativeCallback(callbackId, res.toString())
            }.start()
        }

        @JavascriptInterface
        fun localBackupOpenFolder(): Boolean {
            return try {
                val treeUri = getSavedLocalBackupTreeUri() ?: return false
                val intent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(treeUri, DocumentsContract.Document.MIME_TYPE_DIR)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                runOnUiThread {
                    try {
                        startActivity(intent)
                    } catch (_: Exception) {
                        val fallback = Intent(Intent.ACTION_VIEW, treeUri).apply {
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        try { startActivity(fallback) } catch (_: Exception) {}
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun listAndroidGalleryFolders(callbackId: String) {
            val needPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Manifest.permission.READ_MEDIA_IMAGES
            } else {
                Manifest.permission.READ_EXTERNAL_STORAGE
            }
            val missingPerms = mutableListOf<String>()
            if (ContextCompat.checkSelfPermission(this@MainActivity, needPerm) != PackageManager.PERMISSION_GRANTED) {
                missingPerms.add(needPerm)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_MEDIA_LOCATION) != PackageManager.PERMISSION_GRANTED
            ) {
                missingPerms.add(Manifest.permission.ACCESS_MEDIA_LOCATION)
            }
            if (missingPerms.isNotEmpty()) {
                runOnUiThread { locationPermLauncher.launch(missingPerms.toTypedArray()) }
                deliverNativeCallback(callbackId, JSONObject().apply {
                    put("ok", false)
                    put("error", "Permiso de galería solicitado.")
                }.toString())
                return
            }
            mainScope.launch(Dispatchers.IO) {
                try {
                    val folders = linkedSetOf<String>()
                    val proj = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        arrayOf(MediaStore.Images.Media.RELATIVE_PATH)
                    } else {
                        arrayOf(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
                    }
                    contentResolver.query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, proj, null, null, null)?.use { c ->
                        while (c.moveToNext()) {
                            val f = (c.getString(0) ?: "").trimEnd('/')
                            if (f.isNotEmpty()) folders.add(f)
                        }
                    }
                    val arr = JSONArray()
                    folders.sorted().forEach { arr.put(it) }
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", true)
                        put("folders", arr)
                    }.toString())
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error listando carpetas")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun pickDocumentTreePhotosForGeotag(fromMs: Long, toMs: Long, callbackId: String) {
            runOnUiThread {
                try {
                    pendingGeotagTreeCbId = callbackId
                    pendingGeotagTreeFromMs = fromMs
                    pendingGeotagTreeToMs = toMs
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
                    }
                    geotagFolderTreeLauncher.launch(intent)
                } catch (e: Exception) {
                    pendingGeotagTreeCbId = null
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "No se pudo abrir el explorador de carpetas")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun scanAndroidFolderForGeotag(folderPath: String, fromMs: Long, toMs: Long, callbackId: String) {
            val needPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Manifest.permission.READ_MEDIA_IMAGES
            } else {
                Manifest.permission.READ_EXTERNAL_STORAGE
            }
            val missingPerms = mutableListOf<String>()
            if (ContextCompat.checkSelfPermission(this@MainActivity, needPerm) != PackageManager.PERMISSION_GRANTED) {
                missingPerms.add(needPerm)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_MEDIA_LOCATION) != PackageManager.PERMISSION_GRANTED
            ) {
                missingPerms.add(Manifest.permission.ACCESS_MEDIA_LOCATION)
            }
            if (missingPerms.isNotEmpty()) {
                runOnUiThread { locationPermLauncher.launch(missingPerms.toTypedArray()) }
                deliverNativeCallback(callbackId, JSONObject().apply {
                    put("ok", false)
                    put("error", "Permiso de galería solicitado. Pulsa de nuevo tras aceptarlo.")
                }.toString())
                return
            }

            mainScope.launch(Dispatchers.IO) {
                try {
                    val targetClean = folderPath.trim().trimEnd('/')
                    val targetLow = targetClean.lowercase(Locale.ROOT)
                    val proj = mutableListOf(
                        MediaStore.Images.Media._ID,
                        MediaStore.Images.Media.DISPLAY_NAME,
                        MediaStore.Images.Media.DATE_TAKEN,
                        MediaStore.Images.Media.DATE_MODIFIED
                    )
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        proj.add(MediaStore.Images.Media.RELATIVE_PATH)
                    } else {
                        proj.add(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
                    }

                    val sortOrder = "${MediaStore.Images.Media.DATE_TAKEN} DESC, ${MediaStore.Images.Media.DATE_MODIFIED} DESC"
                    val photosArr = JSONArray()
                    val maxPhotos = 200
                    var scanned = 0
                    var matchedFolderTotal = 0
                    var truncated = false

                    contentResolver.query(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                        proj.toTypedArray(),
                        null,
                        null,
                        sortOrder
                    )?.use { c ->
                        val idCol = c.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                        val nameCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
                        val dateCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_TAKEN)
                        val modCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_MODIFIED)
                        val relCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            c.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH)
                        } else {
                            c.getColumnIndex(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
                        }

                        while (c.moveToNext()) {
                            val rel = if (relCol >= 0) (c.getString(relCol) ?: "").trimEnd('/') else ""
                            if (targetLow.isNotEmpty() && !rel.lowercase(Locale.ROOT).equals(targetLow, ignoreCase = true)) {
                                continue
                            }
                            matchedFolderTotal++
                            val rawTaken = c.getLong(dateCol)
                            val rawModMs = c.getLong(modCol) * 1000L
                            val fallbackDateMs = if (rawTaken > 0L) rawTaken else rawModMs
                            // Fast metadata pre-filter when route date window is active (±2h margin already included by caller)
                            if (fromMs > 0L && toMs > 0L && fallbackDateMs > 0L) {
                                // Allow wide 24h guard at MediaStore level in case EXIF DateTimeOriginal differs slightly from file mtime
                                if (fallbackDateMs < (fromMs - 86400000L) || fallbackDateMs > (toMs + 86400000L)) {
                                    continue
                                }
                            }
                            scanned++
                            val id = c.getLong(idCol)
                            val name = c.getString(nameCol) ?: "foto_$id.jpg"
                            val baseUri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
                            val readUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                try { MediaStore.setRequireOriginal(baseUri) } catch (_: Exception) { baseUri }
                            } else baseUri

                            val obj = extractGeotagPhotoJson(baseUri, readUri, name, rel.ifEmpty { targetClean }, fallbackDateMs, fromMs, toMs)
                            if (obj != null) {
                                if (photosArr.length() >= maxPhotos) {
                                    truncated = true
                                    break
                                }
                                obj.put("id", "android_$id")
                                photosArr.put(obj)
                            }
                        }
                    }

                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", true)
                        put("folderName", targetClean.ifEmpty { "Galería" })
                        put("scanned", scanned)
                        put("total", matchedFolderTotal)
                        put("truncated", truncated)
                        put("photos", photosArr)
                    }.toString())
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error leyendo carpeta de fotos")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun applyGeotagToDevicePhotos(payloadJson: String, callbackId: String) {
            mainScope.launch(Dispatchers.IO) {
                try {
                    val root = JSONObject(payloadJson)
                    val modifyOriginals = root.optBoolean("modifyOriginals", false)
                    val copyToGallery = root.optBoolean("copyToGallery", false)
                    val arr = root.optJSONArray("items") ?: JSONArray()
                    val resolvedItems = mutableListOf<GeotagWriteItem>()
                    val mediaStoreUrisToWrite = linkedSetOf<Uri>()

                    for (i in 0 until arr.length()) {
                        val obj = arr.optJSONObject(i) ?: continue
                        val lat = obj.optDouble("lat", Double.NaN)
                        val lon = obj.optDouble("lon", Double.NaN)
                        if (lat.isNaN() || lon.isNaN()) continue
                        val eleRaw = if (obj.has("ele") && !obj.isNull("ele")) obj.optDouble("ele", Double.NaN) else Double.NaN
                        val ele = if (eleRaw.isNaN()) null else eleRaw
                        val rawUri = obj.optString("uri", "").trim()
                        val fileName = obj.optString("fileName", "").trim()
                        val dateMs = obj.optLong("dateMs", 0L)
                        val fallbackB64 = obj.optString("fallbackBase64", "")

                        var resolvedUri: Uri? = null
                        if (rawUri.startsWith("content://")) {
                            val parsed = Uri.parse(rawUri)
                            // Keep SAF document URIs directly if writable/readable; otherwise normalize to canonical MediaStore URI
                            if (parsed.authority == "com.android.externalstorage.documents" ||
                                parsed.authority == "com.android.providers.downloads.documents"
                            ) {
                                resolvedUri = parsed
                            } else {
                                resolvedUri = resolveLocalPhotoUri(rawUri, fileName, dateMs)?.first
                            }
                        }
                        if (resolvedUri == null && (fileName.isNotBlank() || dateMs > 0L)) {
                            resolvedUri = resolveLocalPhotoUri("", fileName, dateMs)?.first
                        }

                        if (modifyOriginals && resolvedUri != null && resolvedUri.authority == MediaStore.AUTHORITY) {
                            mediaStoreUrisToWrite.add(resolvedUri)
                        }

                        resolvedItems.add(
                            GeotagWriteItem(
                                rawUriStr = rawUri,
                                resolvedUri = resolvedUri,
                                fileName = fileName,
                                dateMs = dateMs,
                                lat = lat,
                                lon = lon,
                                ele = ele,
                                fallbackBase64 = fallbackB64
                            )
                        )
                    }

                    val job = PendingGeotagWriteJob(
                        callbackId = callbackId,
                        modifyOriginals = modifyOriginals,
                        copyToGallery = copyToGallery,
                        items = resolvedItems
                    )

                    if (modifyOriginals && mediaStoreUrisToWrite.isNotEmpty() && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        runOnUiThread {
                            try {
                                pendingGeotagWriteJob = job
                                val pi = MediaStore.createWriteRequest(contentResolver, mediaStoreUrisToWrite.toList())
                                mediaWriteRequestLauncher.launch(IntentSenderRequest.Builder(pi.intentSender).build())
                            } catch (e: Exception) {
                                pendingGeotagWriteJob = null
                                mainScope.launch(Dispatchers.IO) {
                                    executeGeotagWriteJob(job, mediaStoreWriteApproved = false)
                                }
                            }
                        }
                        return@launch
                    }

                    executeGeotagWriteJob(job, mediaStoreWriteApproved = true)
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error guardando GPS EXIF en las fotos")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun scanAndroidGalleryPhotos(folderFilter: String, fromMs: Long, toMs: Long, callbackId: String) {
            val needPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                Manifest.permission.READ_MEDIA_IMAGES
            } else {
                Manifest.permission.READ_EXTERNAL_STORAGE
            }
            val missingPerms = mutableListOf<String>()
            if (ContextCompat.checkSelfPermission(this@MainActivity, needPerm) != PackageManager.PERMISSION_GRANTED) {
                missingPerms.add(needPerm)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.ACCESS_MEDIA_LOCATION) != PackageManager.PERMISSION_GRANTED
            ) {
                missingPerms.add(Manifest.permission.ACCESS_MEDIA_LOCATION)
            }
            if (missingPerms.isNotEmpty()) {
                runOnUiThread { locationPermLauncher.launch(missingPerms.toTypedArray()) }
                deliverNativeCallback(callbackId, JSONObject().apply {
                    put("ok", false)
                    put("error", "Permiso de galería y ubicación EXIF solicitado. Pulsa de nuevo tras aceptarlo.")
                }.toString())
                return
            }

            mainScope.launch(Dispatchers.IO) {
                try {
                    val filterLow = folderFilter.trim().lowercase()
                    val proj = mutableListOf(
                        MediaStore.Images.Media._ID,
                        MediaStore.Images.Media.DISPLAY_NAME,
                        MediaStore.Images.Media.DATE_TAKEN,
                        MediaStore.Images.Media.DATE_MODIFIED,
                        MediaStore.Images.Media.DESCRIPTION
                    )
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        proj.add(MediaStore.Images.Media.RELATIVE_PATH)
                    }
                    val cursor = contentResolver.query(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                        proj.toTypedArray(),
                        null,
                        null,
                        "${MediaStore.Images.Media.DATE_MODIFIED} DESC"
                    )
                    var scanned = 0
                    var totalFound = 0
                    var totalApprox = 0
                    val totalCursor = cursor?.count ?: 0
                    var batch = JSONArray()
                    val geocoder = if (Geocoder.isPresent()) Geocoder(this@MainActivity, Locale("es", "ES")) else null
                    val geocodeCache = HashMap<String, Pair<Double, Double>?>()

                    fun flushBatch(isProgressOnly: Boolean = false) {
                        if (batch.length() == 0 && !isProgressOnly) return
                        val payload = JSONObject().apply {
                            put("scanned", scanned)
                            put("total", totalCursor)
                            put("found", totalFound)
                            put("approx", totalApprox)
                            put("photos", batch)
                        }.toString()
                        batch = JSONArray()
                        runOnUiThread {
                            val idQ = JSONObject.quote(callbackId)
                            val payQ = JSONObject.quote(payload)
                            webView.evaluateJavascript("window.__onNativeGalleryBatch && window.__onNativeGalleryBatch($idQ, $payQ);", null)
                        }
                    }

                    cursor?.use { c ->
                        val idCol = c.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                        val nameCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
                        val dateCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_TAKEN)
                        val modCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_MODIFIED)
                        val descCol = c.getColumnIndex(MediaStore.Images.Media.DESCRIPTION)
                        val relCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            c.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH)
                        } else -1

                        while (c.moveToNext()) {
                            scanned++
                            val id = c.getLong(idCol)
                            val name = c.getString(nameCol) ?: "foto_$id.jpg"
                            val rawTaken = c.getLong(dateCol)
                            val rawModMs = c.getLong(modCol) * 1000L
                            val dateMs = if (rawTaken > 0) rawTaken else rawModMs
                            if (fromMs > 0 && dateMs > 0 && dateMs < fromMs) {
                                if (scanned % 100 == 0) flushBatch(true)
                                continue
                            }
                            if (toMs > 0 && dateMs > 0 && dateMs > toMs) {
                                if (scanned % 100 == 0) flushBatch(true)
                                continue
                            }
                            val folder = if (relCol >= 0) (c.getString(relCol) ?: "Galería").trimEnd('/') else "Galería"
                            if (filterLow.isNotEmpty() && !folder.lowercase().contains(filterLow) && !name.lowercase().contains(filterLow)) {
                                if (scanned % 100 == 0) flushBatch(true)
                                continue
                            }
                            val mediaDesc = if (descCol >= 0) c.getString(descCol) else null
                            val baseUri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
                            val readUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                                try { MediaStore.setRequireOriginal(baseUri) } catch (_: Exception) { baseUri }
                            } else baseUri

                            val latLon = FloatArray(2)
                            var hasGps = false
                            var approxLocation = false
                            var orientation = ExifInterface.ORIENTATION_NORMAL
                            var exifPlace = ""

                            fun readExifFromUri(u: Uri) {
                                contentResolver.openInputStream(u)?.use { ins ->
                                    val exif = ExifInterface(ins)
                                    hasGps = exif.getLatLong(latLon)
                                    orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
                                    if (exifPlace.isEmpty()) {
                                        val area = cleanPlaceCandidate(exif.getAttribute(ExifInterface.TAG_GPS_AREA_INFORMATION))
                                        val desc = cleanPlaceCandidate(exif.getAttribute(ExifInterface.TAG_IMAGE_DESCRIPTION))
                                        val comment = cleanPlaceCandidate(exif.getAttribute(ExifInterface.TAG_USER_COMMENT))
                                        exifPlace = area.ifEmpty { desc.ifEmpty { comment } }
                                    }
                                }
                            }

                            try { readExifFromUri(readUri) } catch (_: Exception) {}
                            if (!hasGps && readUri != baseUri) {
                                try { readExifFromUri(baseUri) } catch (_: Exception) {}
                            }

                            var lat = if (hasGps) latLon[0].toDouble() else Double.NaN
                            var lon = if (hasGps) latLon[1].toDouble() else Double.NaN
                            if (hasGps && (lat.isNaN() || lon.isNaN() || kotlin.math.abs(lat) > 90.0 || kotlin.math.abs(lon) > 180.0 || (kotlin.math.abs(lat) < 0.0001 && kotlin.math.abs(lon) < 0.0001))) {
                                hasGps = false
                            }

                            var placeName = exifPlace
                            if (placeName.isEmpty()) {
                                placeName = cleanPlaceCandidate(mediaDesc)
                            }

                            // Inspect first 64 KB for XMP GPS coordinates or XMP/IPTC street/place tags
                            if (!hasGps || placeName.isEmpty()) {
                                val (xLat, xLon, xPlace) = extractXmpGpsAndPlace(if (readUri != baseUri) readUri else baseUri, baseUri)
                                if (!hasGps && xLat != null && xLon != null) {
                                    lat = xLat
                                    lon = xLon
                                    hasGps = true
                                }
                                if (xPlace.isNotEmpty()) {
                                    // Prefer structured XMP/IPTC location over generic EXIF comment
                                    placeName = xPlace
                                }
                            }

                            // If still no GPS coordinates, geocode extracted street/place name for approximate location
                            if (!hasGps && placeName.isNotEmpty() && geocoder != null) {
                                val cacheKey = placeName.lowercase(Locale.ROOT)
                                val coords = if (geocodeCache.containsKey(cacheKey)) {
                                    geocodeCache[cacheKey]
                                } else {
                                    val resolved = geocodePlaceName(geocoder, placeName)
                                    geocodeCache[cacheKey] = resolved
                                    resolved
                                }
                                if (coords != null) {
                                    lat = coords.first
                                    lon = coords.second
                                    hasGps = true
                                    approxLocation = true
                                    totalApprox++
                                }
                            }

                            if (!hasGps) {
                                if (scanned % 100 == 0) flushBatch(true)
                                continue
                            }
                            if (lat.isNaN() || lon.isNaN() || kotlin.math.abs(lat) > 90.0 || kotlin.math.abs(lon) > 180.0) continue
                            if (kotlin.math.abs(lat) < 0.0001 && kotlin.math.abs(lon) < 0.0001) continue

                            val pinThumb = decodeThumbDataUrl(baseUri, 52, 62, orientation)
                            val viewThumb = decodeThumbDataUrl(baseUri, 340, 62, orientation)
                            if (pinThumb == null) continue

                            val obj = JSONObject().apply {
                                put("id", "android_$id")
                                put("name", name)
                                put("folder", folder)
                                put("uri", baseUri.toString())
                                put("lat", lat)
                                put("lon", lon)
                                put("dateMs", dateMs)
                                if (placeName.isNotEmpty()) put("placeName", placeName)
                                if (approxLocation) put("approxLocation", true)
                                put("pinThumb", pinThumb)
                                put("viewThumb", viewThumb ?: pinThumb)
                            }
                            batch.put(obj)
                            totalFound++
                            if (batch.length() >= 35) {
                                flushBatch(false)
                            }
                        }
                    }
                    flushBatch(false)
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", true)
                        put("scanned", scanned)
                        put("total", totalCursor)
                        put("found", totalFound)
                        put("approx", totalApprox)
                        put("streamed", true)
                    }.toString())
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "Error escaneando galería")
                    }.toString())
                }
            }
        }

        private fun cleanPlaceCandidate(raw: String?): String {
            if (raw.isNullOrBlank()) return ""
            val s = raw
                .replace(Regex("^(ASCII|UNICODE|JIS)\\u0000*", RegexOption.IGNORE_CASE), "")
                .replace("\u0000", " ")
                .replace(Regex("[\\r\\n\\t]+"), " ")
                .replace(Regex("\\s{2,}"), " ")
                .trim()
            if (s.length < 3 || s.length > 150) return ""
            val low = s.lowercase(Locale.ROOT)
            // Reject common camera/software boilerplate strings that are not street/place names
            if (low in setOf("default", "none", "null", "unknown", "hdr", "burst", "panorama", "portrait", "selfie", "bokeh", "samsung", "android", "dcim", "camera", "whatsapp")) return ""
            if (Regex("^(img|dsc|pxl|vid|mvimg|screenshot|photo|image|samsung|olympus|canon|nikon|sony|xiaomi|huawei|shot on|taken with|captured by|exif|xmp|http|https|www\\.)", RegexOption.IGNORE_CASE).containsMatchIn(s)) return ""
            if (Regex("^[0-9_\\-.:/\\s]+$").matches(s)) return ""
            if (!Regex("[\\p{L}]{2,}").containsMatchIn(s)) return ""
            return s
        }

        private fun decodeXmlEntities(s: String): String {
            return s
                .replace("&amp;", "&")
                .replace("&apos;", "'")
                .replace("&quot;", "\"")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
        }

        private fun parseXmpCoord(raw: String?): Double? {
            val s = raw?.trim() ?: return null
            if (s.isEmpty()) return null
            val m = Regex("""^([+-]?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?(?:,(\d+(?:\.\d+)?))?\s*([NSEW])?$""", RegexOption.IGNORE_CASE).find(s)
                ?: return null
            val d = m.groupValues[1].toDoubleOrNull() ?: return null
            val min = m.groupValues[2].toDoubleOrNull() ?: 0.0
            val sec = m.groupValues[3].toDoubleOrNull() ?: 0.0
            val ref = m.groupValues[4].uppercase(Locale.ROOT)
            val sign = if (d < 0 || ref == "S" || ref == "W") -1.0 else 1.0
            val absVal = kotlin.math.abs(d) + min / 60.0 + sec / 3600.0
            val v = sign * absVal
            return if (v.isNaN() || kotlin.math.abs(v) > 180.0) null else v
        }

        private fun extractXmpTag(xmp: String, tagName: String): String? {
            val elemRe = Regex("<[^>\\s]*:$tagName(?:\\s[^>]*)?>([^<]{1,180})</[^>\\s]*:$tagName>", RegexOption.IGNORE_CASE)
            elemRe.find(xmp)?.groupValues?.getOrNull(1)?.trim()?.let {
                if (it.isNotEmpty()) return decodeXmlEntities(it)
            }
            val attrRe = Regex(":$tagName=\"([^\"]{1,180})\"", RegexOption.IGNORE_CASE)
            attrRe.find(xmp)?.groupValues?.getOrNull(1)?.trim()?.let {
                if (it.isNotEmpty()) return decodeXmlEntities(it)
            }
            return null
        }

        private fun extractXmpGpsAndPlace(primaryUri: Uri, fallbackUri: Uri): Triple<Double?, Double?, String> {
            val buf = ByteArray(65536)
            var bytesRead = 0
            try {
                contentResolver.openInputStream(primaryUri)?.use { ins ->
                    bytesRead = ins.read(buf)
                }
            } catch (_: Exception) {}
            if (bytesRead <= 0 && primaryUri != fallbackUri) {
                try {
                    contentResolver.openInputStream(fallbackUri)?.use { ins ->
                        bytesRead = ins.read(buf)
                    }
                } catch (_: Exception) {}
            }
            if (bytesRead <= 0) return Triple(null, null, "")

            val header = String(buf, 0, bytesRead, Charsets.ISO_8859_1)
            val xmpStart = header.indexOf("<x:xmpmeta").let { if (it >= 0) it else header.indexOf("<rdf:RDF") }
            if (xmpStart < 0) return Triple(null, null, "")
            val xmpEnd = header.indexOf("</x:xmpmeta>", xmpStart).let { if (it > xmpStart) it + 12 else bytesRead }
            val xmp = String(buf, xmpStart, (xmpEnd - xmpStart).coerceAtLeast(0), Charsets.UTF_8)

            var lat = parseXmpCoord(extractXmpTag(xmp, "GPSLatitude"))
            var lon = parseXmpCoord(extractXmpTag(xmp, "GPSLongitude"))
            if (lat != null && lon != null && (kotlin.math.abs(lat) > 90.0 || kotlin.math.abs(lon) > 180.0 || (kotlin.math.abs(lat) < 0.0001 && kotlin.math.abs(lon) < 0.0001))) {
                lat = null
                lon = null
            }

            val subloc = cleanPlaceCandidate(extractXmpTag(xmp, "Location") ?: extractXmpTag(xmp, "Sublocation"))
            val city = cleanPlaceCandidate(extractXmpTag(xmp, "City"))
            val state = cleanPlaceCandidate(extractXmpTag(xmp, "State") ?: extractXmpTag(xmp, "ProvinceState"))
            val country = cleanPlaceCandidate(extractXmpTag(xmp, "Country") ?: extractXmpTag(xmp, "CountryName"))

            val parts = linkedSetOf<String>()
            if (subloc.isNotEmpty()) parts.add(subloc)
            if (city.isNotEmpty()) parts.add(city)
            if (state.isNotEmpty() && parts.size < 3) parts.add(state)
            if (country.isNotEmpty() && parts.size < 3) parts.add(country)

            return Triple(lat, lon, parts.joinToString(", "))
        }

        private fun geocodePlaceName(geocoder: Geocoder, placeName: String): Pair<Double, Double>? {
            return try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    var result: Pair<Double, Double>? = null
                    val latch = CountDownLatch(1)
                    geocoder.getFromLocationName(placeName, 1) { list ->
                        val addr = list.firstOrNull()
                        if (addr != null && addr.hasLatitude() && addr.hasLongitude()) {
                            val la = addr.latitude
                            val lo = addr.longitude
                            if (kotlin.math.abs(la) <= 90.0 && kotlin.math.abs(lo) <= 180.0 && (kotlin.math.abs(la) > 0.0001 || kotlin.math.abs(lo) > 0.0001)) {
                                result = Pair(la, lo)
                            }
                        }
                        latch.countDown()
                    }
                    latch.await(4, TimeUnit.SECONDS)
                    result
                } else {
                    @Suppress("DEPRECATION")
                    val list = geocoder.getFromLocationName(placeName, 1)
                    val addr = list?.firstOrNull()
                    if (addr != null && addr.hasLatitude() && addr.hasLongitude()) {
                        val la = addr.latitude
                        val lo = addr.longitude
                        if (kotlin.math.abs(la) <= 90.0 && kotlin.math.abs(lo) <= 180.0 && (kotlin.math.abs(la) > 0.0001 || kotlin.math.abs(lo) > 0.0001)) {
                            Pair(la, lo)
                        } else null
                    } else null
                }
            } catch (_: Exception) {
                null
            }
        }

        @JavascriptInterface
        fun geocodeAddress(query: String, callbackId: String) {
            mainScope.launch(Dispatchers.IO) {
                try {
                    val q = query.trim()
                    if (q.isEmpty() || !Geocoder.isPresent()) {
                        deliverNativeCallback(callbackId, JSONObject().apply { put("ok", false) }.toString())
                        return@launch
                    }
                    val geocoder = Geocoder(this@MainActivity, Locale("es", "ES"))
                    val coords = geocodePlaceName(geocoder, q)
                    if (coords != null) {
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", true)
                            put("lat", coords.first)
                            put("lon", coords.second)
                        }.toString())
                    } else {
                        deliverNativeCallback(callbackId, JSONObject().apply { put("ok", false) }.toString())
                    }
                } catch (_: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply { put("ok", false) }.toString())
                }
            }
        }

        @JavascriptInterface
        fun reverseGeocode(lat: Double, lon: Double, callbackId: String) {
            mainScope.launch(Dispatchers.IO) {
                try {
                    if (!Geocoder.isPresent()) {
                        deliverNativeCallback(callbackId, JSONObject().apply { put("ok", false) }.toString())
                        return@launch
                    }
                    val geocoder = Geocoder(this@MainActivity, Locale("es", "ES"))
                    var addrObj: android.location.Address? = null
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        val latch = CountDownLatch(1)
                        geocoder.getFromLocation(lat, lon, 1) { list ->
                            addrObj = list.firstOrNull()
                            latch.countDown()
                        }
                        latch.await(4, TimeUnit.SECONDS)
                    } else {
                        @Suppress("DEPRECATION")
                        addrObj = geocoder.getFromLocation(lat, lon, 1)?.firstOrNull()
                    }
                    val a = addrObj
                    if (a != null) {
                        val street = listOfNotNull(a.thoroughfare, a.subThoroughfare).joinToString(" ").trim()
                        val city = (a.locality ?: a.subAdminArea ?: a.adminArea ?: "").trim()
                        val label = listOf(street, city).filter { it.isNotEmpty() }.joinToString(", ")
                            .ifEmpty { (a.featureName ?: "").trim() }
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", label.isNotEmpty())
                            put("street", street)
                            put("city", city)
                            put("label", label)
                        }.toString())
                    } else {
                        deliverNativeCallback(callbackId, JSONObject().apply { put("ok", false) }.toString())
                    }
                } catch (_: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply { put("ok", false) }.toString())
                }
            }
        }

        private fun httpGetTextWithHeaders(urlStr: String, ua: String, acceptLang: String, cookie: String = ""): String? {
            var current = urlStr
            var redirects = 0
            while (redirects < 5) {
                val conn = (URL(current).openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = false
                    connectTimeout = 8_000
                    readTimeout = 8_000
                    setRequestProperty("User-Agent", ua)
                    setRequestProperty("Accept-Language", acceptLang)
                    if (cookie.isNotEmpty()) setRequestProperty("Cookie", cookie)
                }
                try {
                    val code = conn.responseCode
                    if (code in 300..308) {
                        val loc = conn.getHeaderField("Location") ?: return null
                        conn.disconnect()
                        current = URL(URL(current), loc).toString()
                        redirects++
                        continue
                    }
                    if (code !in 200..299) return null
                    val ct = (conn.contentType ?: "").lowercase(Locale.US)
                    if (ct.contains("octet-stream")) return null
                    return conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                } finally {
                    try { conn.disconnect() } catch (_: Exception) {}
                }
            }
            return null
        }

        @JavascriptInterface
        fun resolveGooglePlace(placeId: String, lat: Double, lon: Double, callbackId: String) {
            mainScope.launch(Dispatchers.IO) {
                try {
                    val pid = placeId.trim()
                    val chromeUa = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
                    val acceptLang = "es-ES,es;q=0.9"
                    val consentCookie = "SOCS=CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVzIAEaBgiAo_CmBg; CONSENT=YES+cb.20210720-07-p0.es+FX+410"

                    // Tier A: Google Maps Place ID lookup (no API key needed)
                    if (pid.isNotEmpty()) {
                        try {
                            val pageUrl = "https://www.google.com/maps/place/?q=place_id:${URLEncoder.encode(pid, "UTF-8")}&hl=es"
                            val html = httpGetTextWithHeaders(pageUrl, chromeUa, acceptLang, consentCookie)
                            if (!html.isNullOrEmpty()) {
                                val prefMatch = Regex("/maps/preview/place\\?[^\"'<>\\\\]*pb=[^\"'<>\\\\]+").find(html)
                                if (prefMatch != null) {
                                    // Strip &sig= so Google returns JSON instead of binary octet-stream
                                    val previewPath = prefMatch.value
                                        .replace("&amp;", "&")
                                        .replace(Regex("&sig=[^&]+"), "")
                                    val previewUrl = "https://www.google.com$previewPath"
                                    val pdata = httpGetTextWithHeaders(previewUrl, chromeUa, acceptLang, consentCookie)
                                    if (!pdata.isNullOrEmpty()) {
                                        val clean = pdata.replaceFirst(Regex("^\\)\\]\\}'\\s*"), "")
                                        val root = JSONArray(clean)
                                        val s6 = root.optJSONArray(6)
                                        if (s6 != null) {
                                            val name = s6.optString(11, "").trim().let { if (it == "null") "" else it }
                                            if (name.isNotEmpty()) {
                                                val typesArr = s6.optJSONArray(13)
                                                val typesList = mutableListOf<String>()
                                                if (typesArr != null) {
                                                    for (i in 0 until typesArr.length()) {
                                                        val t = typesArr.optString(i, "").trim()
                                                        if (t.isNotEmpty() && t != "null") typesList.add(t)
                                                    }
                                                }
                                                val addr = s6.optString(39, "").trim().let { if (it == "null") "" else it }
                                                    .ifEmpty { s6.optString(18, "").trim().let { if (it == "null") "" else it } }
                                                val s4 = s6.optJSONArray(4)
                                                val ratingVal = s4?.optDouble(7, Double.NaN) ?: Double.NaN
                                                val reviewCount = s4?.optInt(8, 0) ?: 0
                                                val website = s6.optJSONArray(7)?.optString(0, "")?.trim()?.let { if (it == "null") "" else it } ?: ""
                                                val s32 = s6.optJSONArray(32)
                                                var summary = ""
                                                if (s32 != null) {
                                                    val c1 = s32.optJSONArray(1)?.optString(1, "")?.trim() ?: ""
                                                    val c0 = s32.optJSONArray(0)?.optString(1, "")?.trim() ?: ""
                                                    summary = when {
                                                        c1.isNotEmpty() && c1 != "null" -> c1
                                                        c0.isNotEmpty() && c0 != "null" -> c0
                                                        else -> ""
                                                    }
                                                }
                                                deliverNativeCallback(callbackId, JSONObject().apply {
                                                    put("ok", true)
                                                    put("source", "google_maps")
                                                    put("name", name)
                                                    put("types", typesList.joinToString(", "))
                                                    put("address", addr)
                                                    put("summary", summary)
                                                    if (ratingVal.isFinite() && ratingVal > 0.0) put("rating", ratingVal)
                                                    if (reviewCount > 0) put("reviewCount", reviewCount)
                                                    put("website", website)
                                                }.toString())
                                                return@launch
                                            }
                                        }
                                    }
                                }
                                // Tier A2: og:title / itemprop="name" fallback inside Google Maps HTML
                                val ogTitle = Regex("""<meta[^>]+content="([^"]+)"[^>]+property="og:title"""").find(html)?.groupValues?.getOrNull(1)
                                    ?: Regex("""<meta[^>]+content="([^"]+)"[^>]+itemprop="name"""").find(html)?.groupValues?.getOrNull(1)
                                    ?: ""
                                val cleanOgTitle = ogTitle.replace("&amp;", "&").replace("&#39;", "'").replace("&quot;", "\"").trim()
                                if (cleanOgTitle.isNotEmpty() && !cleanOgTitle.equals("Google Maps", ignoreCase = true)) {
                                    val ogDesc = Regex("""<meta[^>]+content="([^"]+)"[^>]+property="og:description"""").find(html)?.groupValues?.getOrNull(1) ?: ""
                                    val parts = cleanOgTitle.split(" · ").map { it.trim() }.filter { it.isNotEmpty() }
                                    val gName = parts.firstOrNull() ?: cleanOgTitle
                                    val gAddr = if (parts.size > 1) parts.drop(1).joinToString(" · ") else ""
                                    val cleanDesc = ogDesc.replace("&amp;", "&").replace("&#39;", "'").replace("&quot;", "\"").trim()
                                    val gSummary = if (cleanDesc.contains("negocios locales", ignoreCase = true) || cleanDesc.contains("local businesses", ignoreCase = true)) "" else cleanDesc
                                    deliverNativeCallback(callbackId, JSONObject().apply {
                                        put("ok", true)
                                        put("source", "google_maps")
                                        put("name", gName)
                                        put("types", "")
                                        put("address", gAddr)
                                        put("summary", gSummary)
                                    }.toString())
                                    return@launch
                                }
                            }
                        } catch (_: Exception) {
                            // Fallback to Tier B
                        }
                    }

                    val hasCoords = lat.isFinite() && lon.isFinite() && (lat != 0.0 || lon != 0.0)
                    val latStr = if (hasCoords) String.format(Locale.US, "%.6f", lat) else ""
                    val lonStr = if (hasCoords) String.format(Locale.US, "%.6f", lon) else ""

                    // Tier B: Overpass OSM nearby named POI within 65 m
                    if (hasCoords) {
                        val ql = """[out:json][timeout:6];(node(around:65,$latStr,$lonStr)["name"][~"^(amenity|shop|tourism|historic|leisure|office|healthcare|craft|sport|building|public_transport)$"~"."];way(around:65,$latStr,$lonStr)["name"][~"^(amenity|shop|tourism|historic|leisure|office|healthcare|craft|sport|building)$"~"."];);out center tags 8;"""
                        val endpoints = listOf(
                            "https://overpass-api.de/api/interpreter?data=",
                            "https://overpass.private.coffee/api/interpreter?data="
                        )
                        for (ep in endpoints) {
                            try {
                                val ovUrl = ep + URLEncoder.encode(ql, "UTF-8")
                                val ovBody = httpGetTextWithHeaders(ovUrl, "geoData-GPS/1.8.37", acceptLang)
                                if (ovBody.isNullOrEmpty()) continue
                                val ovObj = JSONObject(ovBody)
                                val elems = ovObj.optJSONArray("elements") ?: continue
                                var bestTags: JSONObject? = null
                                var bestScore = Double.MAX_VALUE
                                for (i in 0 until elems.length()) {
                                    val el = elems.optJSONObject(i) ?: continue
                                    val tags = el.optJSONObject("tags") ?: continue
                                    val n = tags.optString("name:es", "").trim().ifEmpty { tags.optString("name", "").trim() }
                                    if (n.isEmpty() || n == "null") continue
                                    val eLat = el.optDouble("lat", el.optJSONObject("center")?.optDouble("lat", Double.NaN) ?: Double.NaN)
                                    val eLon = el.optDouble("lon", el.optJSONObject("center")?.optDouble("lon", Double.NaN) ?: Double.NaN)
                                    var distM = 50.0
                                    if (eLat.isFinite() && eLon.isFinite()) {
                                        val dLat = Math.toRadians(eLat - lat)
                                        val dLon = Math.toRadians(eLon - lon)
                                        val a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                                            Math.cos(Math.toRadians(lat)) * Math.cos(Math.toRadians(eLat)) *
                                            Math.sin(dLon / 2) * Math.sin(dLon / 2)
                                        distM = 6371000.0 * 2.0 * Math.atan2(Math.sqrt(a), Math.sqrt(1.0 - a))
                                    }
                                    val isRichPoi = listOf("amenity", "shop", "tourism", "historic", "office", "healthcare", "leisure", "craft", "sport")
                                        .any { tags.optString(it, "").isNotEmpty() }
                                    val score = distM + if (isRichPoi) 0.0 else 45.0
                                    if (score < bestScore) {
                                        bestScore = score
                                        bestTags = tags
                                    }
                                }
                                if (bestTags != null) {
                                    val name = bestTags.optString("name:es", "").trim().ifEmpty { bestTags.optString("name", "").trim() }
                                    val types = listOf("amenity", "shop", "tourism", "historic", "office", "healthcare", "leisure", "craft", "sport", "building")
                                        .mapNotNull { k -> bestTags.optString(k, "").trim().takeIf { it.isNotEmpty() && it != "null" && it != "yes" }?.let { "$k, $it" } }
                                        .joinToString(", ")
                                    val st = listOf(bestTags.optString("addr:street", "").trim(), bestTags.optString("addr:housenumber", "").trim())
                                        .filter { it.isNotEmpty() && it != "null" }.joinToString(" ")
                                    val ct = bestTags.optString("addr:city", "").trim().let { if (it == "null") "" else it }
                                    val addr = listOf(st, ct).filter { it.isNotEmpty() }.joinToString(", ")
                                    val summary = bestTags.optString("description", "").trim().let { if (it == "null") "" else it }
                                    val website = bestTags.optString("website", "").trim().let { if (it == "null") "" else it }
                                    val wpRaw = bestTags.optString("wikipedia", "").trim().let { if (it == "null") "" else it }
                                    var wikiUrl = ""
                                    val wpIdx = wpRaw.indexOf(':')
                                    if (wpIdx > 0) {
                                        val lang = wpRaw.substring(0, wpIdx).trim()
                                        val title = wpRaw.substring(wpIdx + 1).trim().replace(' ', '_')
                                        if (lang.isNotEmpty() && title.isNotEmpty()) {
                                            wikiUrl = "https://$lang.wikipedia.org/wiki/${URLEncoder.encode(title, "UTF-8")}"
                                        }
                                    }
                                    deliverNativeCallback(callbackId, JSONObject().apply {
                                        put("ok", true)
                                        put("source", "overpass")
                                        put("name", name)
                                        put("types", types)
                                        put("address", addr)
                                        put("summary", summary)
                                        put("website", website)
                                        put("wikiUrl", wikiUrl)
                                    }.toString())
                                    return@launch
                                }
                                break
                            } catch (_: Exception) {}
                        }
                    }

                    // Tier C: Nominatim reverse geocode with explicit User-Agent
                    var nomFallback: JSONObject? = null
                    if (hasCoords) {
                        try {
                            val nomUrl = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=$latStr&lon=$lonStr&zoom=18&addressdetails=1&extratags=1&namedetails=1"
                            val body = httpGetTextWithHeaders(nomUrl, "geoData-GPS/1.8.37", acceptLang)
                            if (!body.isNullOrEmpty()) {
                                val obj = JSONObject(body)
                                val named = obj.optJSONObject("namedetails")
                                val name = obj.optString("name", "").trim()
                                    .ifEmpty { named?.optString("name:es", "")?.trim() ?: "" }
                                    .ifEmpty { named?.optString("name", "")?.trim() ?: "" }
                                    .let { if (it == "null") "" else it }
                                val types = listOf(
                                    obj.optString("category", ""),
                                    obj.optString("type", ""),
                                    obj.optString("addresstype", ""),
                                    obj.optString("class", "")
                                ).map { it.trim() }.filter { it.isNotEmpty() && it != "null" }.distinct().joinToString(", ")
                                val a = obj.optJSONObject("address")
                                val road = listOf(
                                    a?.optString("road", "")?.trim() ?: "",
                                    a?.optString("pedestrian", "")?.trim() ?: "",
                                    a?.optString("square", "")?.trim() ?: ""
                                ).firstOrNull { it.isNotEmpty() && it != "null" } ?: ""
                                val house = a?.optString("house_number", "")?.trim()?.let { if (it == "null") "" else it } ?: ""
                                val roadPart = listOf(road, house).filter { it.isNotEmpty() }.joinToString(" ")
                                val cityPart = listOf(
                                    a?.optString("city", "")?.trim() ?: "",
                                    a?.optString("town", "")?.trim() ?: "",
                                    a?.optString("village", "")?.trim() ?: "",
                                    a?.optString("municipality", "")?.trim() ?: ""
                                ).firstOrNull { it.isNotEmpty() && it != "null" } ?: ""
                                val addr = listOf(roadPart, cityPart).filter { it.isNotEmpty() }.joinToString(", ")
                                val extra = obj.optJSONObject("extratags")
                                val summary = extra?.optString("description", "")?.trim()?.let { if (it == "null") "" else it } ?: ""
                                val website = extra?.optString("website", "")?.trim()?.let { if (it == "null") "" else it } ?: ""
                                val wpRaw = extra?.optString("wikipedia", "")?.trim()?.let { if (it == "null") "" else it } ?: ""
                                var wikiUrl = ""
                                val wpIdx = wpRaw.indexOf(':')
                                if (wpIdx > 0) {
                                    val lang = wpRaw.substring(0, wpIdx).trim()
                                    val title = wpRaw.substring(wpIdx + 1).trim().replace(' ', '_')
                                    if (lang.isNotEmpty() && title.isNotEmpty()) {
                                        wikiUrl = "https://$lang.wikipedia.org/wiki/${URLEncoder.encode(title, "UTF-8")}"
                                    }
                                }
                                if (name.isNotEmpty()) {
                                    deliverNativeCallback(callbackId, JSONObject().apply {
                                        put("ok", true)
                                        put("source", "nominatim")
                                        put("name", name)
                                        put("types", types)
                                        put("address", addr)
                                        put("summary", summary)
                                        put("website", website)
                                        put("wikiUrl", wikiUrl)
                                    }.toString())
                                    return@launch
                                } else if (addr.isNotEmpty()) {
                                    nomFallback = JSONObject().apply {
                                        put("ok", true)
                                        put("source", "nominatim")
                                        put("name", "")
                                        put("types", types)
                                        put("address", addr)
                                        put("summary", summary)
                                        put("website", website)
                                        put("wikiUrl", wikiUrl)
                                    }
                                }
                            }
                        } catch (_: Exception) {}
                    }

                    // Tier D1: Photon reverse geocode (often catches named shops/buildings)
                    if (hasCoords) {
                        try {
                            val phUrl = "https://photon.komoot.io/reverse?lat=$latStr&lon=$lonStr&limit=4"
                            val phBody = httpGetTextWithHeaders(phUrl, "geoData-GPS/1.8.37", acceptLang)
                            if (!phBody.isNullOrEmpty()) {
                                val feats = JSONObject(phBody).optJSONArray("features")
                                if (feats != null) {
                                    for (i in 0 until feats.length()) {
                                        val props = feats.optJSONObject(i)?.optJSONObject("properties") ?: continue
                                        val pName = props.optString("name", "").trim()
                                        val osmKey = props.optString("osm_key", "").trim()
                                        if (pName.isNotEmpty() && pName != "null" && osmKey != "highway") {
                                            val pVal = props.optString("osm_value", "").trim()
                                            val pAddr = listOf(
                                                props.optString("street", "").trim(),
                                                props.optString("housenumber", "").trim(),
                                                props.optString("city", "").trim().ifEmpty { props.optString("town", "").trim() }
                                            ).filter { it.isNotEmpty() && it != "null" }.joinToString(", ")
                                            deliverNativeCallback(callbackId, JSONObject().apply {
                                                put("ok", true)
                                                put("source", "photon")
                                                put("name", pName)
                                                put("types", listOf(osmKey, pVal).filter { it.isNotEmpty() && it != "null" }.joinToString(", "))
                                                put("address", pAddr)
                                            }.toString())
                                            return@launch
                                        }
                                    }
                                }
                            }
                        } catch (_: Exception) {}
                    }

                    if (nomFallback != null) {
                        deliverNativeCallback(callbackId, nomFallback.toString())
                        return@launch
                    }

                    // Tier D2: Android Geocoder fallback
                    if (hasCoords && Geocoder.isPresent()) {
                        try {
                            val geocoder = Geocoder(this@MainActivity, Locale("es", "ES"))
                            var addrObj: android.location.Address? = null
                            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                                val latch = CountDownLatch(1)
                                geocoder.getFromLocation(lat, lon, 1) { list ->
                                    addrObj = list.firstOrNull()
                                    latch.countDown()
                                }
                                latch.await(4, TimeUnit.SECONDS)
                            } else {
                                @Suppress("DEPRECATION")
                                addrObj = geocoder.getFromLocation(lat, lon, 1)?.firstOrNull()
                            }
                            if (addrObj != null) {
                                val street = listOfNotNull(addrObj!!.thoroughfare, addrObj!!.subThoroughfare).joinToString(" ").trim()
                                val city = (addrObj!!.locality ?: addrObj!!.subAdminArea ?: addrObj!!.adminArea ?: "").trim()
                                val feat = (addrObj!!.featureName ?: "").trim()
                                val addrLabel = listOf(street, city).filter { it.isNotEmpty() }.joinToString(", ").ifEmpty { feat }
                                if (addrLabel.isNotEmpty()) {
                                    deliverNativeCallback(callbackId, JSONObject().apply {
                                        put("ok", true)
                                        put("source", "geocoder")
                                        put("name", "")
                                        put("types", "")
                                        put("address", addrLabel)
                                    }.toString())
                                    return@launch
                                }
                            }
                        } catch (_: Exception) {}
                    }

                    deliverNativeCallback(callbackId, JSONObject().apply { put("ok", false) }.toString())
                } catch (_: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply { put("ok", false) }.toString())
                }
            }
        }

        private fun decodeThumbDataUrl(uri: Uri, maxDim: Int, quality: Int, orientation: Int): String? {
            return try {
                val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
                val w = opts.outWidth
                val h = opts.outHeight
                if (w <= 0 || h <= 0) return null
                var sample = 1
                while (w / (sample * 2) >= maxDim && h / (sample * 2) >= maxDim) {
                    sample *= 2
                }
                val decOpts = BitmapFactory.Options().apply { inSampleSize = sample }
                val bmp = contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, decOpts) } ?: return null
                val scale = minOf(1f, maxDim.toFloat() / maxOf(bmp.width, bmp.height).toFloat())
                val tw = maxOf(16, (bmp.width * scale).toInt())
                val th = maxOf(16, (bmp.height * scale).toInt())
                val scaled = if (tw != bmp.width || th != bmp.height) Bitmap.createScaledBitmap(bmp, tw, th, true) else bmp
                val rotDeg = when (orientation) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
                val finalBmp = if (rotDeg != 0f) {
                    val m = android.graphics.Matrix().apply { postRotate(rotDeg) }
                    Bitmap.createBitmap(scaled, 0, 0, scaled.width, scaled.height, m, true)
                } else scaled
                val baos = ByteArrayOutputStream()
                finalBmp.compress(Bitmap.CompressFormat.JPEG, quality, baos)
                if (finalBmp != scaled) finalBmp.recycle()
                if (scaled != bmp) scaled.recycle()
                bmp.recycle()
                "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            } catch (_: Exception) {
                null
            }
        }
        // --- Diary Storage, Artifacts Listing & Camera Subdir Bridge ---

        @JavascriptInterface
        fun setPendingCameraDiarySubdir(subDir: String) {
            pendingCameraDiarySubdir = sanitizeDiarySubdir(subDir)
        }

        @JavascriptInterface
        fun getDiaryStorageConfig(): String {
            val prefs = getSharedPreferences("geodata_local_backup_prefs", Context.MODE_PRIVATE)
            val diaryDirPath = getSavedDiaryDirPath()
            val diaryTree = getAuthorizedDiaryTreeUri()
            val diaryFolderName = prefs.getString("diary_folder_name", "") ?: ""
            val syncDirPath = getSavedSyncDirPath()
            val syncTree = getAuthorizedSyncTreeUri()
            val (activeTree, baseSegs, effectivePath) = resolveActiveDiaryTreeAndBase()
            return JSONObject().apply {
                put("diaryDirPath", diaryDirPath)
                put("hasDiaryTree", diaryTree != null)
                put("diaryFolderName", diaryFolderName)
                put("syncDirPath", syncDirPath)
                put("hasSyncTree", syncTree != null)
                put("hasActiveTree", activeTree != null)
                put("usesSyncDefault", diaryDirPath.isEmpty() || diaryTree == null)
                put("baseSegments", JSONArray(baseSegs))
                put("effectivePath", effectivePath)
            }.toString()
        }

        @JavascriptInterface
        fun setDiaryDirPath(rawPath: String): String {
            setSavedDiaryDirPath(rawPath)
            return getDiaryStorageConfig()
        }

        @JavascriptInterface
        fun pickDiaryFolder(callbackId: String) {
            runOnUiThread {
                try {
                    pendingDiaryPickCbId = callbackId
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                        addFlags(
                            Intent.FLAG_GRANT_READ_URI_PERMISSION or
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or
                                Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
                        )
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            val initPath = getSavedDiaryDirPath().ifBlank { getSavedSyncDirPath() }
                            val initUri = buildInitialUriFromRelativePath(initPath)
                            if (initUri != null) {
                                putExtra(DocumentsContract.EXTRA_INITIAL_URI, initUri)
                            }
                        }
                    }
                    diaryFolderLauncher.launch(intent)
                } catch (e: Exception) {
                    pendingDiaryPickCbId = null
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "No se pudo abrir el selector de carpetas.")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun saveDiaryFileBase64(
            subDir: String,
            filename: String,
            mimeType: String,
            base64Data: String,
            scanMedia: Boolean
        ): String {
            return try {
                val bytes = Base64.decode(base64Data, Base64.DEFAULT)
                val safeSub = sanitizeDiarySubdir(subDir)
                val inner = if (mimeType.startsWith("image/", ignoreCase = true)) "fotos" else ""
                val (ok, uri, displayPath) = writeBytesToDiaryFolder(
                    safeSub,
                    inner,
                    filename,
                    mimeType.ifBlank { "application/octet-stream" },
                    bytes,
                    scanMedia
                )
                JSONObject().apply {
                    put("ok", ok)
                    put("subDir", safeSub)
                    put("filename", filename)
                    put("displayPath", displayPath)
                    put("uri", uri?.toString() ?: "")
                    put("size", bytes.size)
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Error al guardar en carpeta de diario.")
                }.toString()
            }
        }

        @JavascriptInterface
        fun listDiaryArtifacts(): String {
            return try {
                val (treeUri, baseSegments, rootLabel) = resolveActiveDiaryTreeAndBase()
                val foldersArr = JSONArray()
                val dateRegex = Regex("^(\\d{4}-\\d{2}-\\d{2})")
                if (treeUri != null) {
                    val rootDocId = if (baseSegments.isEmpty()) {
                        DocumentsContract.getTreeDocumentId(treeUri)
                    } else {
                        ensureSafSubdir(treeUri, baseSegments)
                    }
                    if (rootDocId != null) {
                        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, rootDocId)
                        val proj = arrayOf(
                            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                            DocumentsContract.Document.COLUMN_MIME_TYPE,
                            DocumentsContract.Document.COLUMN_SIZE,
                            DocumentsContract.Document.COLUMN_LAST_MODIFIED
                        )
                        val subDirs = mutableListOf<Pair<String, String>>()
                        contentResolver.query(childrenUri, proj, null, null, null)?.use { c ->
                            while (c.moveToNext()) {
                                val dId = c.getString(0) ?: continue
                                val name = c.getString(1) ?: continue
                                val mime = c.getString(2) ?: ""
                                if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                                    subDirs.add(Pair(dId, name))
                                }
                            }
                        }
                        for ((dirId, dirName) in subDirs) {
                            val pdfs = JSONArray()
                            val videos = JSONArray()
                            val photos = JSONArray()
                            val innerUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, dirId)
                            contentResolver.query(innerUri, proj, null, null, null)?.use { c ->
                                while (c.moveToNext()) {
                                    val dId = c.getString(0) ?: continue
                                    val name = c.getString(1) ?: continue
                                    val mime = c.getString(2) ?: ""
                                    val size = try { c.getLong(3) } catch (_: Exception) { 0L }
                                    val lm = try { c.getLong(4) } catch (_: Exception) { 0L }
                                    if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                                        if (name.equals("fotos", ignoreCase = true)) {
                                            val fUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, dId)
                                            contentResolver.query(fUri, proj, null, null, null)?.use { fc ->
                                                while (fc.moveToNext()) {
                                                    val fdId = fc.getString(0) ?: continue
                                                    val fName = fc.getString(1) ?: continue
                                                    val fMime = fc.getString(2) ?: ""
                                                    val fSize = try { fc.getLong(3) } catch (_: Exception) { 0L }
                                                    val fLm = try { fc.getLong(4) } catch (_: Exception) { 0L }
                                                    if (fMime != DocumentsContract.Document.MIME_TYPE_DIR) {
                                                        val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, fdId)
                                                        photos.put(JSONObject().apply {
                                                            put("name", fName)
                                                            put("uri", docUri.toString())
                                                            put("size", fSize)
                                                            put("lastModified", fLm)
                                                        })
                                                    }
                                                }
                                            }
                                        }
                                        continue
                                    }
                                    val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, dId)
                                    val item = JSONObject().apply {
                                        put("name", name)
                                        put("uri", docUri.toString())
                                        put("size", size)
                                        put("lastModified", lm)
                                    }
                                    val low = name.lowercase(Locale.US)
                                    when {
                                        low.endsWith(".pdf") || mime.equals("application/pdf", ignoreCase = true) -> pdfs.put(item)
                                        low.endsWith(".mp4") || low.endsWith(".webm") || mime.startsWith("video/", ignoreCase = true) -> videos.put(item)
                                        low.endsWith(".jpg") || low.endsWith(".jpeg") || low.endsWith(".png") || low.endsWith(".webp") || mime.startsWith("image/", ignoreCase = true) -> photos.put(item)
                                    }
                                }
                            }
                            if (pdfs.length() > 0 || videos.length() > 0 || photos.length() > 0) {
                                val dm = dateRegex.find(dirName)?.groupValues?.get(1) ?: ""
                                foldersArr.put(JSONObject().apply {
                                    put("subDir", dirName)
                                    put("dateKey", dm)
                                    put("pdfs", pdfs)
                                    put("videos", videos)
                                    put("photos", photos)
                                })
                            }
                        }
                    }
                } else {
                    val baseDir = File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "geoData/diario"
                    )
                    if (baseDir.exists() && baseDir.isDirectory) {
                        baseDir.listFiles()?.filter { it.isDirectory }?.forEach { dir ->
                            val pdfs = JSONArray()
                            val videos = JSONArray()
                            val photos = JSONArray()
                            dir.listFiles()?.filter { it.isFile }?.forEach { f ->
                                val item = JSONObject().apply {
                                    put("name", f.name)
                                    put("uri", Uri.fromFile(f).toString())
                                    put("size", f.length())
                                    put("lastModified", f.lastModified())
                                }
                                val low = f.name.lowercase(Locale.US)
                                when {
                                    low.endsWith(".pdf") -> pdfs.put(item)
                                    low.endsWith(".mp4") || low.endsWith(".webm") -> videos.put(item)
                                    low.endsWith(".jpg") || low.endsWith(".jpeg") || low.endsWith(".png") -> photos.put(item)
                                }
                            }
                            if (pdfs.length() > 0 || videos.length() > 0 || photos.length() > 0) {
                                val dm = dateRegex.find(dir.name)?.groupValues?.get(1) ?: ""
                                foldersArr.put(JSONObject().apply {
                                    put("subDir", dir.name)
                                    put("dateKey", dm)
                                    put("pdfs", pdfs)
                                    put("videos", videos)
                                    put("photos", photos)
                                })
                            }
                        }
                    }
                }
                JSONObject().apply {
                    put("ok", true)
                    put("rootLabel", rootLabel)
                    put("folders", foldersArr)
                }.toString()
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("error", e.message ?: "Error listando diarios.")
                    put("folders", JSONArray())
                }.toString()
            }
        }

        @JavascriptInterface
        fun openOrShareDiaryFile(uriStr: String, mimeType: String, shareMode: Boolean, title: String): Boolean {
            return try {
                val srcUri = Uri.parse(uriStr)
                val resolvedMime = mimeType.ifBlank { contentResolver.getType(srcUri) ?: "application/octet-stream" }
                val shareUri: Uri = if (srcUri.scheme.equals("file", ignoreCase = true)) {
                    val f = File(srcUri.path ?: return false)
                    val exportDir = File(cacheDir, "exports").apply { if (!exists()) mkdirs() }
                    val copy = File(exportDir, f.name)
                    f.inputStream().use { ins -> FileOutputStream(copy).use { outs -> ins.copyTo(outs) } }
                    FileProvider.getUriForFile(this@MainActivity, "${packageName}.fileprovider", copy)
                } else {
                    srcUri
                }
                val intent = if (shareMode) {
                    Intent(Intent.ACTION_SEND).apply {
                        type = resolvedMime
                        putExtra(Intent.EXTRA_STREAM, shareUri)
                        if (title.isNotBlank()) putExtra(Intent.EXTRA_SUBJECT, title)
                        if (title.isNotBlank()) putExtra(Intent.EXTRA_TEXT, title)
                        clipData = ClipData.newUri(contentResolver, title.ifBlank { "Diario" }, shareUri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                } else {
                    Intent(Intent.ACTION_VIEW).apply {
                        setDataAndType(shareUri, resolvedMime)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                }
                runOnUiThread {
                    try {
                        startActivity(
                            if (shareMode) Intent.createChooser(intent, title.ifBlank { "Compartir diario" })
                            else intent
                        )
                    } catch (ex: Exception) {
                        Toast.makeText(
                            this@MainActivity,
                            "No hay aplicación para abrir este archivo: ${ex.message}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        // --- Native Image Proxy (guarantees PDF & Video photos load without CORS / 403 / content:// issues) ---

        @JavascriptInterface
        fun fetchImageAsDataUrl(src: String, maxDim: Int): String {
            val cleanSrc = src.trim()
            if (cleanSrc.isEmpty()) return ""
            val cap = maxDim.coerceIn(200, 1280)
            return try {
                val rawBytes: ByteArray?
                var exifOrient = ExifInterface.ORIENTATION_NORMAL
                when {
                    cleanSrc.startsWith("http://", true) || cleanSrc.startsWith("https://", true) -> {
                        var currentUrl = cleanSrc
                        var bytes: ByteArray? = null
                        for (hop in 0..4) {
                            val conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                                instanceFollowRedirects = false
                                connectTimeout = 8000
                                readTimeout = 10000
                                setRequestProperty("User-Agent", "geoDataGPS/2.4 (Android; https://github.com/miguelangelwwwgoogle/geoData)")
                                setRequestProperty("Accept", "image/*,*/*;q=0.8")
                            }
                            try {
                                val code = conn.responseCode
                                if (code in 300..399) {
                                    val loc = conn.getHeaderField("Location")
                                    if (!loc.isNullOrBlank()) {
                                        currentUrl = URL(URL(currentUrl), loc).toString()
                                        continue
                                    }
                                    break
                                }
                                if (code in 200..299) {
                                    bytes = conn.inputStream.use { it.readBytes() }
                                }
                                break
                            } finally {
                                conn.disconnect()
                            }
                        }
                        rawBytes = bytes
                    }
                    cleanSrc.startsWith("content://", true) -> {
                        val uri = Uri.parse(cleanSrc)
                        exifOrient = try {
                            contentResolver.openInputStream(uri)?.use { ins ->
                                AndroidXExifInterface(ins).getAttributeInt(
                                    AndroidXExifInterface.TAG_ORIENTATION,
                                    ExifInterface.ORIENTATION_NORMAL
                                )
                            } ?: ExifInterface.ORIENTATION_NORMAL
                        } catch (_: Exception) { ExifInterface.ORIENTATION_NORMAL }
                        rawBytes = contentResolver.openInputStream(uri)?.use { it.readBytes() }
                    }
                    cleanSrc.startsWith("file://", true) -> {
                        val f = File(Uri.parse(cleanSrc).path ?: return "")
                        if (!f.exists() || !f.isFile) return ""
                        exifOrient = try {
                            AndroidXExifInterface(f.absolutePath).getAttributeInt(
                                AndroidXExifInterface.TAG_ORIENTATION,
                                ExifInterface.ORIENTATION_NORMAL
                            )
                        } catch (_: Exception) { ExifInterface.ORIENTATION_NORMAL }
                        rawBytes = f.readBytes()
                    }
                    else -> return ""
                }
                if (rawBytes == null || rawBytes.isEmpty()) return ""

                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, bounds)
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return ""
                var sample = 1
                while (bounds.outWidth / (sample * 2) >= cap && bounds.outHeight / (sample * 2) >= cap) {
                    sample *= 2
                }
                val decOpts = BitmapFactory.Options().apply { inSampleSize = sample }
                val decoded = BitmapFactory.decodeByteArray(rawBytes, 0, rawBytes.size, decOpts) ?: return ""
                val scale = minOf(1f, cap.toFloat() / maxOf(decoded.width, decoded.height).toFloat())
                val tw = maxOf(1, (decoded.width * scale).toInt())
                val th = maxOf(1, (decoded.height * scale).toInt())
                val scaled = if (tw != decoded.width || th != decoded.height) {
                    Bitmap.createScaledBitmap(decoded, tw, th, true)
                } else decoded
                val rotDeg = when (exifOrient) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90f
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180f
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270f
                    else -> 0f
                }
                val finalBmp = if (rotDeg != 0f) {
                    val m = android.graphics.Matrix().apply { postRotate(rotDeg) }
                    Bitmap.createBitmap(scaled, 0, 0, scaled.width, scaled.height, m, true)
                } else scaled
                val baos = ByteArrayOutputStream()
                finalBmp.compress(Bitmap.CompressFormat.JPEG, 86, baos)
                if (finalBmp != scaled) finalBmp.recycle()
                if (scaled != decoded) scaled.recycle()
                decoded.recycle()
                "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            } catch (_: Exception) {
                ""
            }
        }

        // --- Phase 2: Native Vertical MP4 Diary Video Bridge ---

        @JavascriptInterface
        fun pickDiaryMusicFile(callbackId: String) {
            runOnUiThread {
                try {
                    pendingDiaryMusicCbId = callbackId
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "audio/*"
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                    }
                    diaryMusicPickerLauncher.launch(intent)
                } catch (e: Exception) {
                    pendingDiaryMusicCbId = null
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", e.message ?: "No se pudo abrir el selector de música.")
                    }.toString())
                }
            }
        }

        @JavascriptInterface
        fun beginDiaryVideoJob(jobId: String): Boolean {
            return try {
                val safeId = jobId.replace(Regex("[^a-zA-Z0-9_-]"), "_").ifBlank { "job" }
                val root = File(cacheDir, "video_tmp/$safeId")
                if (root.exists()) root.deleteRecursively()
                root.mkdirs()
                File(root, "slides.json").writeText("[]")
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun addDiaryVideoSlide(
            jobId: String,
            index: Int,
            jpegBase64: String,
            durationMs: Int,
            narrationText: String
        ): Boolean {
            return addDiaryVideoSlideV2(jobId, index, jpegBase64, durationMs, narrationText, "fade")
        }

        @JavascriptInterface
        fun addDiaryVideoSlideV2(
            jobId: String,
            index: Int,
            jpegBase64: String,
            durationMs: Int,
            narrationText: String,
            transition: String
        ): Boolean {
            return try {
                val safeId = jobId.replace(Regex("[^a-zA-Z0-9_-]"), "_").ifBlank { "job" }
                val root = File(cacheDir, "video_tmp/$safeId").apply { if (!exists()) mkdirs() }
                val cleanB64 = if (jpegBase64.contains(",")) jpegBase64.substringAfter(",") else jpegBase64
                val bytes = Base64.decode(cleanB64, Base64.DEFAULT)
                val imgFile = File(root, "slide_${index}.jpg")
                FileOutputStream(imgFile).use { it.write(bytes); it.flush() }
                val safeTrans = when (transition.trim().lowercase(Locale.ROOT)) {
                    "slide_left", "zoom", "cut", "fade" -> transition.trim().lowercase(Locale.ROOT)
                    else -> "fade"
                }
                val metaFile = File(root, "slides.json")
                val arr = if (metaFile.exists()) JSONArray(metaFile.readText()) else JSONArray()
                arr.put(JSONObject().apply {
                    put("index", index)
                    put("path", imgFile.absolutePath)
                    put("durationMs", durationMs.coerceIn(2000, 60000))
                    put("narration", narrationText)
                    put("transition", safeTrans)
                })
                metaFile.writeText(arr.toString())
                true
            } catch (_: Throwable) {
                false
            }
        }

        @JavascriptInterface
        fun encodeDiaryVideoJob(jobId: String, optionsJson: String, callbackId: String) {
            Thread {
                val safeId = jobId.replace(Regex("[^a-zA-Z0-9_-]"), "_").ifBlank { "job" }
                val root = File(cacheDir, "video_tmp/$safeId")
                try {
                    val opts = JSONObject(optionsJson.ifBlank { "{}" })
                    val subDir = sanitizeDiarySubdir(opts.optString("subDir", ""))
                    val filename = opts.optString("filename", "diario-video.mp4")
                        .replace(Regex("[^a-zA-Z0-9._-]"), "_")
                        .let { if (it.endsWith(".mp4", true)) it else "$it.mp4" }
                    val metaFile = File(root, "slides.json")
                    val arr = if (metaFile.exists()) JSONArray(metaFile.readText()) else JSONArray()
                    val slides = mutableListOf<DiaryVideoEncoder.SlideSpec>()
                    for (i in 0 until arr.length()) {
                        val o = arr.getJSONObject(i)
                        val f = File(o.optString("path", ""))
                        if (f.exists()) {
                            slides.add(
                                DiaryVideoEncoder.SlideSpec(
                                    index = o.optInt("index", i),
                                    imageFile = f,
                                    durationMs = o.optLong("durationMs", 5000L),
                                    narrationText = o.optString("narration", ""),
                                    transition = o.optString("transition", "fade")
                                )
                            )
                        }
                    }
                    slides.sortBy { it.index }
                    val musicUriStr = opts.optString("musicUri", "")
                    val encOpts = DiaryVideoEncoder.EncodeOptions(
                        width = opts.optInt("width", 720),
                        height = opts.optInt("height", 1280),
                        fps = opts.optInt("fps", 15),
                        maxSizeBytes = opts.optLong("maxSizeBytes", 19_000_000L),
                        autoDuration = opts.optBoolean("autoDuration", true),
                        targetTotalMs = opts.optLong("targetTotalMs", 0L),
                        respectSlideDurations = opts.optBoolean("respectSlideDurations", false),
                        voiceMode = opts.optString("voiceMode", "neural"),
                        voiceId = opts.optString("voiceId", ""),
                        speechRate = opts.optDouble("speechRate", 0.95).toFloat(),
                        musicUri = if (musicUriStr.isNotBlank()) Uri.parse(musicUriStr) else null
                    )
                    val res = DiaryVideoEncoder.encode(this@MainActivity, root, slides, encOpts) { pct, msg ->
                        runOnUiThread {
                            val msgQ = JSONObject.quote(msg)
                            webView.evaluateJavascript("window.__onDiaryVideoProgress && window.__onDiaryVideoProgress($pct, $msgQ);", null)
                        }
                    }
                    if (!res.ok || res.mp4File == null) {
                        deliverNativeCallback(callbackId, JSONObject().apply {
                            put("ok", false)
                            put("error", res.error ?: "Error codificando vídeo MP4.")
                        }.toString())
                        return@Thread
                    }
                    val mp4Size = res.mp4File.length()
                    val (savedOk, savedUri, dispPath) = writeFileToDiaryFolder(
                        subDir,
                        "",
                        filename,
                        "video/mp4",
                        res.mp4File,
                        true
                    )
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", savedOk)
                        put("filename", filename)
                        put("subDir", subDir)
                        put("displayPath", dispPath)
                        put("uri", savedUri?.toString() ?: "")
                        put("sizeBytes", mp4Size)
                        put("durationSec", res.durationSec)
                        put("voiceUsed", res.voiceUsed)
                        if (!savedOk) put("error", "Vídeo generado pero no se pudo guardar en la carpeta del diario.")
                    }.toString())
                } catch (t: Throwable) {
                    val errMsg = if (t is OutOfMemoryError) {
                        "Memoria insuficiente en el dispositivo. Prueba con calidad Móvil WhatsApp o menos duración."
                    } else {
                        t.message ?: "Error procesando vídeo del diario."
                    }
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("error", errMsg)
                    }.toString())
                } finally {
                    try { root.deleteRecursively() } catch (_: Exception) {}
                }
            }.start()
        }

        @JavascriptInterface
        fun listDiaryTtsVoices(callbackId: String) {
            Thread {
                try {
                    val voices = DiaryVideoEncoder.listInstalledSpanishVoices(this@MainActivity)
                    val arr = JSONArray()
                    for (v in voices) {
                        arr.put(JSONObject().apply {
                            put("id", v["id"] ?: "")
                            put("label", v["label"] ?: "")
                        })
                    }
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", true)
                        put("voices", arr)
                    }.toString())
                } catch (e: Exception) {
                    deliverNativeCallback(callbackId, JSONObject().apply {
                        put("ok", false)
                        put("voices", JSONArray())
                        put("error", e.message ?: "")
                    }.toString())
                }
            }.start()
        }

        @JavascriptInterface
        fun previewDiaryVoice(voiceId: String, speechRate: Float, sampleText: String, callbackId: String) {
            Thread {
                val (ok, voiceUsed) = try {
                    DiaryVideoEncoder.previewVoice(
                        this@MainActivity,
                        voiceId,
                        speechRate,
                        sampleText.ifBlank { "Hola. Este es un adelanto de la narración documental para tu diario de ruta en geoData." }
                    )
                } catch (e: Exception) {
                    Pair(false, e.message ?: "")
                }
                deliverNativeCallback(callbackId, JSONObject().apply {
                    put("ok", ok)
                    put("voiceUsed", voiceUsed)
                }.toString())
            }.start()
        }
    }
}
