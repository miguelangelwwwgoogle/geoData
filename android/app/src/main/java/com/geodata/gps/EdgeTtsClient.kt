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
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Pure-Kotlin Microsoft Edge Neural TTS WebSocket client (zero Python required).
 * Upgraded to the Sec-MS-GEC v2 handshake required by Microsoft since October 2026
 * (including strict Western Europe / Spain clusters) with RFC-1123 clock-skew calibration
 * and automatic fallback across both Edge endpoints:
 *   1) wss://speech.platform.bing.com/.../edge/v1 (TrustedClientToken + Sec-MS-GEC v2)
 *   2) wss://api.msedgeservices.com/.../websocket/v1 (Ocp-Apim-Subscription-Key + Sec-MS-GEC v2)
 *   3) wss://api.msedgeservices.com/.../websocket/v1 (Ocp-Apim-Subscription-Key + Sec-MS-GEC v1)
 *
 * Produces natural Spanish documentary voices (e.g., es-ES-AlvaroNeural, es-ES-ElviraNeural)
 * as MP3 files directly on Android. Never throws — returns false and populates [lastError]
 * so callers can fall back cleanly to offline Android TextToSpeech.
 */
object EdgeTtsClient {

    private const val TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4"
    private const val CHROMIUM_VERSION = "143.0.3650.75"
    private const val CHROMIUM_MAJOR = "143"
    private const val CHROMIUM_FULL_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/$CHROMIUM_MAJOR.0.0.0 Safari/537.36 Edg/$CHROMIUM_MAJOR.0.0.0"
    private const val TOKEN_PREFIX = "Copyright (C) Microsoft Corporation. All rights reserved."
    private const val WINDOWS_EPOCH_S = 11_644_473_600L

    @Volatile
    var lastError: String = ""

    @Volatile
    private var clockSkewSec: Long = 0L

    private val client: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(18, TimeUnit.SECONDS)
            .writeTimeout(8, TimeUnit.SECONDS)
            .build()
    }

    private fun toHexUpper(bytes: ByteArray): String {
        val sb = StringBuilder(bytes.size * 2)
        for (b in bytes) {
            sb.append(String.format(Locale.US, "%02X", b))
        }
        return sb.toString()
    }

    private fun isoTimestampUtc(): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date())
    }

    private fun parseHttpDateEpochSec(dateHeader: String?): Long? {
        if (dateHeader.isNullOrBlank()) return null
        val patterns = arrayOf(
            "EEE, dd MMM yyyy HH:mm:ss z",
            "EEEE, dd-MMM-yy HH:mm:ss z",
            "EEE MMM d HH:mm:ss yyyy"
        )
        for (p in patterns) {
            try {
                val fmt = SimpleDateFormat(p, Locale.US)
                fmt.timeZone = TimeZone.getTimeZone("GMT")
                val parsed = fmt.parse(dateHeader.trim())
                if (parsed != null) return parsed.time / 1000L
            } catch (_: Exception) {}
        }
        return null
    }

    private fun randomMuidHex(): String {
        return UUID.randomUUID().toString().replace("-", "").uppercase(Locale.US)
    }

    private fun roundedWindowsTicks(): Long {
        val unixSec = (System.currentTimeMillis() / 1000L) + clockSkewSec
        val winEpochSec = unixSec + WINDOWS_EPOCH_S
        val roundedSec = (winEpochSec / 300L) * 300L
        return roundedSec * 10_000_000L
    }

    private fun rol16(x: UInt): UInt = (x shl 16) or (x shr 16)

    private fun swapTerm(word: UInt, key: UInt, a: UInt, b: UInt, c: UInt): UInt {
        val sum = (word * key) + (rol16(word) * a)
        val product = rol16(sum) * b
        return (rol16(product) * c) + product
    }

    private fun mixTerm(start: UInt, m0: UInt, m1: UInt, m2: UInt, m3: UInt): UInt {
        var v = start
        v = rol16(v) * m0
        v = rol16(v) * m1
        v = rol16(v) * m2
        v = rol16(v) * m3
        return v
    }

    private fun readUInt32LE(buf: ByteArray, off: Int): UInt {
        return (buf[off].toUInt() and 0xFFu) or
            ((buf[off + 1].toUInt() and 0xFFu) shl 8) or
            ((buf[off + 2].toUInt() and 0xFFu) shl 16) or
            ((buf[off + 3].toUInt() and 0xFFu) shl 24)
    }

    private fun writeUInt32LE(buf: ByteArray, off: Int, v: UInt) {
        buf[off] = (v and 0xFFu).toByte()
        buf[off + 1] = ((v shr 8) and 0xFFu).toByte()
        buf[off + 2] = ((v shr 16) and 0xFFu).toByte()
        buf[off + 3] = ((v shr 24) and 0xFFu).toByte()
    }

    /** Exact 64-bit checksum for Sec-MS-GEC v2 (rany2/edge-tts#492). */
    private fun checksumV2(message: ByteArray, digest: ByteArray): ByteArray {
        val firstKey = readUInt32LE(digest, 0) or 1u
        val secondKey = readUInt32LE(digest, 4) or 1u
        val paddedLen = ((message.size + 7) / 8) * 8
        val padded = ByteArray(paddedLen)
        System.arraycopy(message, 0, padded, 0, message.size)

        var swapSum = 0u
        var lastSwap = 0u
        var mix = 0u
        var mixSum = 0u

        var o = 0
        while (o < paddedLen) {
            val w1 = readUInt32LE(padded, o)
            val w2 = readUInt32LE(padded, o + 4)
            val s1 = swapTerm(w1, firstKey, 0xef0569fbu, 0x76f50f34u, 0xc3efea97u)
            lastSwap = swapTerm(w2, secondKey, 0xc31713dbu, 0x1881ce3cu, 0x35bd1ec9u)
            swapSum = swapSum + s1 + lastSwap

            mix = mixTerm((mix + w1) * firstKey, 0xcf98b111u, 0x87085b9fu, 0x12ceb96du, 0x257e1d83u)
            mixSum += mix
            mix = mixTerm((mix + w2) * secondKey, 0xa27416f5u, 0xd38396ffu, 0x7c932b89u, 0xbfa49f69u)
            mixSum += mix
            o += 8
        }

        val out = ByteArray(8)
        writeUInt32LE(out, 0, lastSwap xor mix)
        writeUInt32LE(out, 4, swapSum xor mixSum)
        return out
    }

    internal fun generateSecMsGecV2(): String {
        val ticks = roundedWindowsTicks()
        val message = "$TOKEN_PREFIX$ticks$TRUSTED_CLIENT_TOKEN".toByteArray(Charsets.US_ASCII)
        val digest = MessageDigest.getInstance("SHA-256").digest(message)
        return "${toHexUpper(checksumV2(message, digest))}-${toHexUpper(digest)}"
    }

    private fun generateSecMsGecV1(): String {
        val ticks = roundedWindowsTicks()
        val message = "$ticks$TRUSTED_CLIENT_TOKEN".toByteArray(Charsets.US_ASCII)
        val digest = MessageDigest.getInstance("SHA-256").digest(message)
        return toHexUpper(digest)
    }

    private fun escapeXml(raw: String): String {
        return raw
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&apos;")
    }

    private fun tryEndpoint(
        wsUrl: String,
        connId: String,
        cleanText: String,
        safeVoice: String,
        rateStr: String,
        outMp3File: File
    ): Pair<Boolean, Pair<Int, String?>> {
        val audioOut = ByteArrayOutputStream(32 * 1024)
        val latch = CountDownLatch(1)
        var turnEnded = false
        var httpCode = 0
        var serverDate: String? = null
        var failureReason = ""

        val request = Request.Builder()
            .url(wsUrl)
            .header("Origin", "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold")
            .header("Pragma", "no-cache")
            .header("Cache-Control", "no-cache")
            .header("User-Agent", CHROMIUM_FULL_UA)
            .header("Accept-Encoding", "gzip, deflate, br")
            .header("Accept-Language", "es-ES,es;q=0.9,en;q=0.8")
            .header("Cookie", "muid=${randomMuidHex()};")
            .build()

        var ws: WebSocket? = null
        return try {
            ws = client.newWebSocket(request, object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    val ts = isoTimestampUtc()
                    val configMsg =
                        "X-Timestamp:$ts\r\n" +
                            "Content-Type:application/json; charset=utf-8\r\n" +
                            "Path:speech.config\r\n\r\n" +
                            "{\"context\":{\"synthesis\":{\"audio\":{\"metadataoptions\":{\"sentenceBoundaryEnabled\":false,\"wordBoundaryEnabled\":false},\"outputFormat\":\"audio-24khz-48kbitrate-mono-mp3\"}}}}"
                    webSocket.send(configMsg)

                    val lang = if (safeVoice.length >= 5 && safeVoice[2] == '-') safeVoice.substring(0, 5) else "es-ES"
                    val escaped = escapeXml(cleanText)
                    val ssml =
                        "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='$lang'>" +
                            "<voice name='$safeVoice'>" +
                            "<prosody pitch='+0Hz' rate='$rateStr' volume='+0%'>$escaped</prosody>" +
                            "</voice></speak>"
                    val ssmlMsg =
                        "X-RequestId:$connId\r\n" +
                            "Content-Type:application/ssml+xml\r\n" +
                            "X-Timestamp:$ts\r\n" +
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
                    httpCode = response?.code ?: 0
                    serverDate = response?.header("Date")
                    failureReason = if (httpCode > 0) "HTTP $httpCode" else (t.message?.take(48) ?: "sin red")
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
                lastError = ""
                Pair(true, Pair(101, null))
            } else {
                lastError = failureReason.ifBlank {
                    if (httpCode > 0) "HTTP $httpCode" else "sin audio"
                }
                Pair(false, Pair(httpCode, serverDate))
            }
        } catch (e: Exception) {
            try { ws?.cancel() } catch (_: Exception) {}
            lastError = e.message?.take(48) ?: "sin red"
            Pair(false, Pair(0, null))
        }
    }

    fun synthesizeToMp3(text: String, voiceName: String, speechRate: Float, outMp3File: File): Boolean {
        val clean = text
            .replace(Regex("[#*_`>~]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(850)
        if (clean.isEmpty()) {
            lastError = "texto vacío"
            return false
        }

        val safeVoice = voiceName.trim().ifBlank { "es-ES-AlvaroNeural" }
        val pct = ((speechRate.coerceIn(0.65f, 1.45f) - 1.0f) * 100f).roundToInt()
        val rateStr = if (pct >= 0) "+${pct}%" else "${pct}%"

        // Attempt 1: Legacy host + Sec-MS-GEC v2 (verified working globally incl. EU/Spain)
        val connId1 = UUID.randomUUID().toString().replace("-", "")
        val url1 = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
            "?TrustedClientToken=$TRUSTED_CLIENT_TOKEN" +
            "&ConnectionId=$connId1" +
            "&Sec-MS-GEC=${generateSecMsGecV2()}" +
            "&Sec-MS-GEC-Version=2-$CHROMIUM_VERSION"
        val r1 = tryEndpoint(url1, connId1, clean, safeVoice, rateStr, outMp3File)
        if (r1.first) return true

        // If 403 with a server Date header indicating clock drift > 60 s, calibrate and retry Attempt 1 once
        if (r1.second.first == 403) {
            val serverEpoch = parseHttpDateEpochSec(r1.second.second)
            if (serverEpoch != null) {
                val localEpoch = System.currentTimeMillis() / 1000L
                val delta = serverEpoch - localEpoch
                if (abs(delta) > 60L) {
                    clockSkewSec = delta
                    val connIdRetry = UUID.randomUUID().toString().replace("-", "")
                    val url1Retry = "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1" +
                        "?TrustedClientToken=$TRUSTED_CLIENT_TOKEN" +
                        "&ConnectionId=$connIdRetry" +
                        "&Sec-MS-GEC=${generateSecMsGecV2()}" +
                        "&Sec-MS-GEC-Version=2-$CHROMIUM_VERSION"
                    val r1b = tryEndpoint(url1Retry, connIdRetry, clean, safeVoice, rateStr, outMp3File)
                    if (r1b.first) return true
                }
            }
        }

        // Attempt 2: New api.msedgeservices.com endpoint + Ocp-Apim-Subscription-Key + Sec-MS-GEC v2
        val connId2 = UUID.randomUUID().toString().replace("-", "")
        val url2 = "wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1" +
            "?Ocp-Apim-Subscription-Key=$TRUSTED_CLIENT_TOKEN" +
            "&ConnectionId=$connId2" +
            "&Sec-MS-GEC=${generateSecMsGecV2()}" +
            "&Sec-MS-GEC-Version=2-$CHROMIUM_VERSION"
        val r2 = tryEndpoint(url2, connId2, clean, safeVoice, rateStr, outMp3File)
        if (r2.first) return true

        // Attempt 3: New api.msedgeservices.com endpoint + Ocp-Apim-Subscription-Key + Sec-MS-GEC v1
        val connId3 = UUID.randomUUID().toString().replace("-", "")
        val url3 = "wss://api.msedgeservices.com/tts/cognitiveservices/websocket/v1" +
            "?Ocp-Apim-Subscription-Key=$TRUSTED_CLIENT_TOKEN" +
            "&ConnectionId=$connId3" +
            "&Sec-MS-GEC=${generateSecMsGecV1()}" +
            "&Sec-MS-GEC-Version=1-$CHROMIUM_VERSION"
        val r3 = tryEndpoint(url3, connId3, clean, safeVoice, rateStr, outMp3File)
        return r3.first
    }
}
