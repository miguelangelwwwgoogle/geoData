package com.geodata.gps

import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.ByteString
import java.io.ByteArrayOutputStream
import java.io.File
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

/**
 * Pure-Kotlin Microsoft Edge Neural TTS v7 WebSocket client (zero Python required).
 * Produces natural BBC-documentary Spanish voices (e.g., es-ES-AlvaroNeural, es-ES-ElviraNeural)
 * as MP3 files directly on Android. Never throws — returns false so callers fall back cleanly
 * to offline Android TextToSpeech whenever there is no network.
 */
object EdgeTtsClient {

    private const val TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
    private const val SEC_MS_GEC_VERSION = "1-130.0.2849.68"
    private const val CHROMIUM_FULL_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0"

    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(18, TimeUnit.SECONDS)
            .writeTimeout(8, TimeUnit.SECONDS)
            .build()
    }

    private fun generateSecMsGec(): String {
        // Windows file-time ticks rounded down to 5-minute window
        val unixSec = System.currentTimeMillis() / 1000L
        val winEpochSec = unixSec + 11_644_473_600L
        val roundedSec = (winEpochSec / 300L) * 300L
        val ticks = roundedSec * 10_000_000L
        val toHash = "$ticks$TRUSTED_CLIENT_TOKEN"
        val digest = MessageDigest.getInstance("SHA-256").digest(toHash.toByteArray(Charsets.US_ASCII))
        val sb = StringBuilder(digest.size * 2)
        for (b in digest) {
            sb.append(String.format("%02X", b))
        }
        return sb.toString()
    }

    private fun escapeXml(raw: String): String {
        return raw
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&apos;")
    }

    fun synthesizeToMp3(text: String, voiceName: String, speechRate: Float, outMp3File: File): Boolean {
        val clean = text
            .replace(Regex("[#*_`>~]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(850)
        if (clean.isEmpty()) return false

        val safeVoice = voiceName.trim().ifBlank { "es-ES-AlvaroNeural" }
        val pct = ((speechRate.coerceIn(0.65f, 1.45f) - 1.0f) * 100f).roundToInt()
        val rateStr = if (pct >= 0) "+${pct}%" else "${pct}%"
        val connId = UUID.randomUUID().toString().replace("-", "")
        val reqId = UUID.randomUUID().toString().replace("-", "")
        val gec = generateSecMsGec()
        val wsUrl = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
            "?TrustedClientToken=$TRUSTED_CLIENT_TOKEN" +
            "&Sec-MS-GEC=$gec" +
            "&Sec-MS-GEC-Version=$SEC_MS_GEC_VERSION" +
            "&ConnectionId=$connId"

        val audioOut = ByteArrayOutputStream(32 * 1024)
        val latch = CountDownLatch(1)
        var turnEnded = false

        val request = Request.Builder()
            .url(wsUrl)
            .header("Origin", "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold")
            .header("Pragma", "no-cache")
            .header("Cache-Control", "no-cache")
            .header("User-Agent", CHROMIUM_FULL_UA)
            .build()

        var ws: WebSocket? = null
        return try {
            ws = client.newWebSocket(request, object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    val ts = java.util.Date().toString()
                    val configMsg =
                        "X-Timestamp:$ts\r\n" +
                            "Content-Type:application/json; charset=utf-8\r\n" +
                            "Path:speech.config\r\n\r\n" +
                            "{\"context\":{\"synthesis\":{\"audio\":{\"metadataoptions\":{\"sentenceBoundaryEnabled\":\"false\",\"wordBoundaryEnabled\":\"false\"},\"outputFormat\":\"audio-24khz-48kbitrate-mono-mp3\"}}}}"
                    webSocket.send(configMsg)

                    val lang = if (safeVoice.length >= 5 && safeVoice[2] == '-') safeVoice.substring(0, 5) else "es-ES"
                    val escaped = escapeXml(clean)
                    val ssml =
                        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='$lang'>" +
                            "<voice name='$safeVoice'>" +
                            "<prosody pitch='+0Hz' rate='$rateStr' volume='+0%'>$escaped</prosody>" +
                            "</voice></speak>"
                    val ssmlMsg =
                        "X-RequestId:$reqId\r\n" +
                            "Content-Type:application/ssml+xml\r\n" +
                            "X-Timestamp:${ts}Z\r\n" +
                            "Path:ssml\r\n\r\n" +
                            ssml
                    webSocket.send(ssmlMsg)
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    if (text.contains("Path:turn.end")) {
                        turnEnded = true
                        latch.countDown()
                    }
                }

                override fun onMessage(webSocket: WebSocket, bytes: ByteString) {
                    val arr = bytes.toByteArray()
                    if (arr.size < 2) return
                    val hdrLen = ((arr[0].toInt() and 0xFF) shl 8) or (arr[1].toInt() and 0xFF)
                    val payloadStart = 2 + hdrLen
                    if (payloadStart >= arr.size) return
                    val header = String(arr, 2, hdrLen.coerceAtMost(arr.size - 2), Charsets.UTF_8)
                    if (header.contains("Path:audio")) {
                        audioOut.write(arr, payloadStart, arr.size - payloadStart)
                    }
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    latch.countDown()
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    latch.countDown()
                }
            })

            latch.await(18, TimeUnit.SECONDS)
            try { ws.close(1000, "done") } catch (_: Exception) {}

            val mp3Bytes = audioOut.toByteArray()
            if (turnEnded && mp3Bytes.size > 512) {
                outMp3File.parentFile?.mkdirs()
                outMp3File.writeBytes(mp3Bytes)
                true
            } else {
                false
            }
        } catch (_: Exception) {
            try { ws?.cancel() } catch (_: Exception) {}
            false
        }
    }
}
