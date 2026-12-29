package com.geodata.gps

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.Scope
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.UUID

/**
 * Native Google Drive authorization (Google Play Services Identity AuthorizationClient)
 * + lightweight Drive REST API v3 client for the user's "geodata" folder.
 * Uses the device's default Google account and requests consent only the first time.
 */
class GoogleDriveBridge(
    private val activity: Activity,
    private val authLauncher: ActivityResultLauncher<IntentSenderRequest>
) {
    companion object {
        const val DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file"
        const val FOLDER_NAME = "geodata"
        private const val PREFS_NAME = "geodata_drive_prefs"
        private const val KEY_DEVICE_ID = "device_id"
    }

    private var pendingAuthCallback: ((JSONObject) -> Unit)? = null

    fun getDeviceId(): String {
        val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        var id = prefs.getString(KEY_DEVICE_ID, null)
        if (id.isNullOrBlank()) {
            id = "and-" + UUID.randomUUID().toString().replace("-", "").take(12)
            prefs.edit().putString(KEY_DEVICE_ID, id).apply()
        }
        return id
    }

    fun getDeviceName(): String {
        val m = (Build.MANUFACTURER ?: "").trim()
        val d = (Build.MODEL ?: "").trim()
        return if (d.startsWith(m, ignoreCase = true)) d else "$m $d".trim().ifBlank { "Android" }
    }

    @Suppress("DEPRECATION")
    fun getSigningSha1(): String {
        return try {
            val sigBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                val info = activity.packageManager.getPackageInfo(
                    activity.packageName,
                    PackageManager.GET_SIGNING_CERTIFICATES
                )
                info.signingInfo?.apkContentsSigners?.firstOrNull()?.toByteArray()
            } else {
                val info = activity.packageManager.getPackageInfo(
                    activity.packageName,
                    PackageManager.GET_SIGNATURES
                )
                info.signatures?.firstOrNull()?.toByteArray()
            } ?: return ""
            val md = MessageDigest.getInstance("SHA-1")
            md.digest(sigBytes).joinToString(":") { "%02X".format(it) }
        } catch (_: Exception) {
            ""
        }
    }

    fun isPlayServicesAvailable(): Boolean {
        return try {
            GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(activity) == ConnectionResult.SUCCESS
        } catch (_: Exception) {
            false
        }
    }

    fun getInfoJson(): JSONObject {
        return JSONObject().apply {
            put("ok", true)
            put("native", true)
            put("deviceId", getDeviceId())
            put("deviceName", getDeviceName())
            put("packageName", activity.packageName)
            put("sha1", getSigningSha1())
            put("playServicesAvailable", isPlayServicesAvailable())
            put("folderName", FOLDER_NAME)
        }
    }

    fun authorize(interactive: Boolean, onResult: (JSONObject) -> Unit) {
        if (!isPlayServicesAvailable()) {
            onResult(JSONObject().apply {
                put("ok", false)
                put("error", "Google Play Services no está disponible en este dispositivo.")
            })
            return
        }
        val req = AuthorizationRequest.builder()
            .setRequestedScopes(listOf(Scope(DRIVE_FILE_SCOPE)))
            .build()

        Identity.getAuthorizationClient(activity)
            .authorize(req)
            .addOnSuccessListener { result ->
                if (result.hasResolution()) {
                    val pendingIntent = result.pendingIntent
                    if (!interactive || pendingIntent == null) {
                        onResult(JSONObject().apply {
                            put("ok", false)
                            put("needsAuth", true)
                            put("error", "Se requiere conceder permiso a Google Drive.")
                        })
                        return@addOnSuccessListener
                    }
                    pendingAuthCallback = onResult
                    try {
                        authLauncher.launch(IntentSenderRequest.Builder(pendingIntent.intentSender).build())
                    } catch (e: Exception) {
                        pendingAuthCallback = null
                        onResult(JSONObject().apply {
                            put("ok", false)
                            put("error", "No se pudo abrir la pantalla de permisos de Google: ${e.message}")
                        })
                    }
                } else {
                    val token = result.accessToken
                    if (token.isNullOrBlank()) {
                        onResult(JSONObject().apply {
                            put("ok", false)
                            put("needsAuth", true)
                            put("error", "Google no devolvió un token de acceso válido.")
                        })
                    } else {
                        fetchAccountInfoAsync(token, onResult)
                    }
                }
            }
            .addOnFailureListener { e ->
                val code = (e as? ApiException)?.statusCode ?: -1
                val needsSetup = code == 10 || code == 16 || (e.message?.contains("DEVELOPER_ERROR", true) == true) ||
                    (e.message?.contains("28444", true) == true) || (e.message?.contains("NEED_REMOTE_CONSENT", true) == true)
                onResult(JSONObject().apply {
                    put("ok", false)
                    put("statusCode", code)
                    put("needsCloudSetup", needsSetup)
                    put("packageName", activity.packageName)
                    put("sha1", getSigningSha1())
                    put("error", if (needsSetup) {
                        "Falta registrar el cliente Android OAuth en Google Cloud Console para ${activity.packageName} (código $code)."
                    } else {
                        e.message ?: "Error al autorizar Google Drive (código $code)."
                    })
                })
            }
    }

    fun handleAuthorizationResult(resultCode: Int, data: Intent?) {
        val cb = pendingAuthCallback
        pendingAuthCallback = null
        if (cb == null) return

        if (resultCode != Activity.RESULT_OK || data == null) {
            cb(JSONObject().apply {
                put("ok", false)
                put("cancelled", true)
                put("error", "Autorización de Google Drive cancelada.")
            })
            return
        }
        try {
            val authResult = Identity.getAuthorizationClient(activity).getAuthorizationResultFromIntent(data)
            val token = authResult.accessToken
            if (token.isNullOrBlank()) {
                cb(JSONObject().apply {
                    put("ok", false)
                    put("error", "No se obtuvo token tras conceder permisos de Google Drive.")
                })
            } else {
                fetchAccountInfoAsync(token, cb)
            }
        } catch (e: Exception) {
            val code = (e as? ApiException)?.statusCode ?: -1
            cb(JSONObject().apply {
                put("ok", false)
                put("statusCode", code)
                put("error", e.message ?: "Error al completar la autorización de Google Drive.")
            })
        }
    }

    private fun fetchAccountInfoAsync(token: String, onResult: (JSONObject) -> Unit) {
        Thread {
            var email = ""
            var displayName = ""
            try {
                val resp = httpRequest(
                    "GET",
                    "https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)",
                    token
                )
                if (resp.first in 200..299) {
                    val user = JSONObject(resp.second).optJSONObject("user")
                    email = user?.optString("emailAddress", "") ?: ""
                    displayName = user?.optString("displayName", "") ?: ""
                }
            } catch (_: Exception) {}
            onResult(JSONObject().apply {
                put("ok", true)
                put("accessToken", token)
                put("accountEmail", email)
                put("accountName", displayName)
                put("deviceId", getDeviceId())
                put("deviceName", getDeviceName())
            })
        }.start()
    }

    fun revoke(token: String?, onResult: (JSONObject) -> Unit) {
        Thread {
            try {
                if (!token.isNullOrBlank()) {
                    val url = "https://oauth2.googleapis.com/revoke?token=${URLEncoder.encode(token, "UTF-8")}"
                    val conn = (URL(url).openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        connectTimeout = 10000
                        readTimeout = 10000
                        setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
                    }
                    try {
                        conn.responseCode
                    } finally {
                        conn.disconnect()
                    }
                }
            } catch (_: Exception) {}
            onResult(JSONObject().apply { put("ok", true) })
        }.start()
    }

    fun ensureGeodataFolder(token: String): JSONObject {
        val q = URLEncoder.encode(
            "name='$FOLDER_NAME' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false",
            "UTF-8"
        )
        val listUrl = "https://www.googleapis.com/drive/v3/files?q=$q&fields=files(id,name)&spaces=drive&pageSize=5"
        val (code, body) = httpRequest("GET", listUrl, token)
        if (code == 401) {
            return JSONObject().apply { put("ok", false); put("authExpired", true); put("error", "Token expirado (401).") }
        }
        if (code !in 200..299) {
            return JSONObject().apply { put("ok", false); put("status", code); put("error", "Error buscando carpeta geodata ($code): ${body.take(240)}") }
        }
        val files = JSONObject(body).optJSONArray("files")
        if (files != null && files.length() > 0) {
            val f = files.getJSONObject(0)
            val fId = f.getString("id")
            return JSONObject().apply {
                put("ok", true)
                put("folderId", fId)
                put("folderUrl", "https://drive.google.com/drive/folders/$fId")
                put("created", false)
            }
        }

        // Create folder "geodata" in Drive root
        val meta = JSONObject().apply {
            put("name", FOLDER_NAME)
            put("mimeType", "application/vnd.google-apps.folder")
            put("parents", JSONArray().put("root"))
        }.toString()
        val (cCode, cBody) = httpRequest(
            "POST",
            "https://www.googleapis.com/drive/v3/files?fields=id,name",
            token,
            contentType = "application/json; charset=UTF-8",
            bodyBytes = meta.toByteArray(Charsets.UTF_8)
        )
        if (cCode !in 200..299) {
            return JSONObject().apply { put("ok", false); put("status", cCode); put("error", "No se pudo crear carpeta geodata ($cCode): ${cBody.take(240)}") }
        }
        val created = JSONObject(cBody)
        val createdId = created.getString("id")
        return JSONObject().apply {
            put("ok", true)
            put("folderId", createdId)
            put("folderUrl", "https://drive.google.com/drive/folders/$createdId")
            put("created", true)
        }
    }

    fun listFiles(token: String, folderId: String): JSONObject {
        val q = URLEncoder.encode("'$folderId' in parents and trashed=false", "UTF-8")
        val url = "https://www.googleapis.com/drive/v3/files?q=$q&fields=files(id,name,modifiedTime,size)&orderBy=name&pageSize=200"
        val (code, body) = httpRequest("GET", url, token)
        if (code == 401) {
            return JSONObject().apply { put("ok", false); put("authExpired", true); put("error", "Token expirado (401).") }
        }
        if (code !in 200..299) {
            return JSONObject().apply { put("ok", false); put("status", code); put("error", "Error listando Drive ($code): ${body.take(240)}") }
        }
        val arr = JSONObject(body).optJSONArray("files") ?: JSONArray()
        return JSONObject().apply {
            put("ok", true)
            put("files", arr)
        }
    }

    fun downloadFileToCache(token: String, fileId: String, cacheFile: File): JSONObject {
        val url = "https://www.googleapis.com/drive/v3/files/${URLEncoder.encode(fileId, "UTF-8")}?alt=media"
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 20000
            readTimeout = 60000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Accept", "application/json")
        }
        return try {
            val code = conn.responseCode
            if (code == 401) {
                return JSONObject().apply { put("ok", false); put("authExpired", true); put("error", "Token expirado (401).") }
            }
            if (code !in 200..299) {
                val errText = try { conn.errorStream?.bufferedReader()?.readText() ?: "" } catch (_: Exception) { "" }
                return JSONObject().apply { put("ok", false); put("status", code); put("error", "Error descargando archivo ($code): ${errText.take(240)}") }
            }
            if (cacheFile.exists()) cacheFile.delete()
            var total = 0L
            BufferedInputStream(conn.inputStream, 32768).use { input ->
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
            }
            JSONObject().apply {
                put("ok", true)
                put("sizeBytes", total)
                put("url", "https://appassets.androidplatform.net/geodata-temp/${cacheFile.name}?t=${System.currentTimeMillis()}")
            }
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("error", e.message ?: "Error descargando desde Drive")
            }
        } finally {
            conn.disconnect()
        }
    }

    fun uploadFileFromCache(
        token: String,
        folderId: String,
        fileName: String,
        existingFileId: String?,
        sourceFile: File
    ): JSONObject {
        if (!sourceFile.exists()) {
            return JSONObject().apply { put("ok", false); put("error", "Archivo temporal de subida no encontrado.") }
        }
        val boundary = "geodata_drive_boundary_${System.currentTimeMillis()}"
        val isUpdate = !existingFileId.isNullOrBlank()
        val endpoint = if (isUpdate) {
            "https://www.googleapis.com/upload/drive/v3/files/${URLEncoder.encode(existingFileId, "UTF-8")}?uploadType=multipart&fields=id,name,modifiedTime,size"
        } else {
            "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size"
        }
        val metaObj = JSONObject().apply {
            put("name", fileName)
            put("mimeType", "application/json")
            if (!isUpdate) put("parents", JSONArray().put(folderId))
        }
        val headerPart = buildString {
            append("--").append(boundary).append("\r\n")
            append("Content-Type: application/json; charset=UTF-8\r\n\r\n")
            append(metaObj.toString()).append("\r\n")
            append("--").append(boundary).append("\r\n")
            append("Content-Type: application/json; charset=UTF-8\r\n\r\n")
        }.toByteArray(Charsets.UTF_8)
        val footerPart = "\r\n--$boundary--\r\n".toByteArray(Charsets.UTF_8)

        val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            if (isUpdate) setRequestProperty("X-HTTP-Method-Override", "PATCH")
            doOutput = true
            connectTimeout = 25000
            readTimeout = 90000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "multipart/related; boundary=$boundary")
            val totalLen = headerPart.size.toLong() + sourceFile.length() + footerPart.size.toLong()
            setFixedLengthStreamingMode(totalLen)
        }
        return try {
            BufferedOutputStream(conn.outputStream, 32768).use { out ->
                out.write(headerPart)
                FileInputStream(sourceFile).use { fis ->
                    val buf = ByteArray(32768)
                    while (true) {
                        val n = fis.read(buf)
                        if (n <= 0) break
                        out.write(buf, 0, n)
                    }
                }
                out.write(footerPart)
                out.flush()
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = try { stream?.bufferedReader()?.readText() ?: "" } catch (_: Exception) { "" }
            if (code == 401) {
                return JSONObject().apply { put("ok", false); put("authExpired", true); put("error", "Token expirado (401).") }
            }
            if (code !in 200..299) {
                return JSONObject().apply { put("ok", false); put("status", code); put("error", "Error subiendo $fileName ($code): ${body.take(240)}") }
            }
            val parsed = JSONObject(body)
            JSONObject().apply {
                put("ok", true)
                put("id", parsed.optString("id", ""))
                put("name", parsed.optString("name", fileName))
                put("modifiedTime", parsed.optString("modifiedTime", ""))
                put("size", parsed.optString("size", sourceFile.length().toString()))
            }
        } catch (e: Exception) {
            JSONObject().apply {
                put("ok", false)
                put("error", e.message ?: "Error subiendo a Google Drive")
            }
        } finally {
            conn.disconnect()
        }
    }

    fun deleteFile(token: String, fileId: String): JSONObject {
        val url = "https://www.googleapis.com/drive/v3/files/${URLEncoder.encode(fileId, "UTF-8")}"
        val (code, body) = httpRequest("DELETE", url, token)
        if (code in 200..299 || code == 404) {
            return JSONObject().apply { put("ok", true) }
        }
        return JSONObject().apply {
            put("ok", false)
            put("status", code)
            put("error", "Error borrando archivo ($code): ${body.take(200)}")
        }
    }

    private fun httpRequest(
        method: String,
        urlStr: String,
        token: String,
        contentType: String? = null,
        bodyBytes: ByteArray? = null
    ): Pair<Int, String> {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 20000
            readTimeout = 45000
            setRequestProperty("Authorization", "Bearer $token")
            if (contentType != null) setRequestProperty("Content-Type", contentType)
            if (bodyBytes != null) {
                doOutput = true
                setFixedLengthStreamingMode(bodyBytes.size)
            }
        }
        return try {
            if (bodyBytes != null) {
                conn.outputStream.use { it.write(bodyBytes) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = try { stream?.bufferedReader()?.readText() ?: "" } catch (_: Exception) { "" }
            Pair(code, text)
        } finally {
            conn.disconnect()
        }
    }
}
