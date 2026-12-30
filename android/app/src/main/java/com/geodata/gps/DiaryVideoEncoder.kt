package com.geodata.gps

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min

/**
 * Zero-dependency native Android vertical MP4 encoder (H.264 + AAC-LC) for Route Diary Videos.
 * Uses built-in MediaCodec + MediaMuxer + TextToSpeech (Spanish) + optional background music track
 * mixed at 12% under voice (or 55% without voice). Strictly keeps WhatsApp-mode output <= 20 MB.
 */
object DiaryVideoEncoder {

    data class SlideSpec(
        val index: Int,
        val imageFile: File,
        val durationMs: Long,
        val narrationText: String
    )

    data class EncodeOptions(
        val width: Int = 720,
        val height: Int = 1280,
        val fps: Int = 15,
        val maxSizeBytes: Long = 19_000_000L, // 0L = uncapped HD
        val autoDuration: Boolean = true,
        val targetTotalMs: Long = 0L,
        val voiceMode: String = "neural", // legacy: "neural" | "offline" | "none"
        val voiceId: String = "", // e.g. "edge:es-ES-AlvaroNeural", "android:auto", "android:<name>", "none"
        val speechRate: Float = 0.95f,
        val musicUri: Uri? = null
    )

    data class EncodeResult(
        val ok: Boolean,
        val mp4File: File? = null,
        val durationSec: Double = 0.0,
        val sizeBytes: Long = 0L,
        val error: String? = null
    )

    private const val AUDIO_SAMPLE_RATE = 44100
    private const val AUDIO_BITRATE = 96_000
    private const val MAX_TOTAL_DURATION_MS = 300_000L // Hard 5-minute cap
    private const val CROSSFADE_MS = 400L

    @Volatile private var previewPlayer: android.media.MediaPlayer? = null
    @Volatile private var previewTts: TextToSpeech? = null

    private class YuvFrame(val y: ByteArray, val u: ByteArray, val v: ByteArray, val width: Int, val height: Int)

    private fun resolveVoiceId(options: EncodeOptions): String {
        val explicit = options.voiceId.trim()
        if (explicit.isNotEmpty()) return explicit
        return when (options.voiceMode) {
            "none" -> "none"
            "offline" -> "android:auto"
            else -> "edge:es-ES-AlvaroNeural"
        }
    }

    fun encode(
        context: Context,
        workDir: File,
        slides: List<SlideSpec>,
        options: EncodeOptions,
        onProgress: (Int, String) -> Unit
    ): EncodeResult {
        if (slides.isEmpty()) return EncodeResult(ok = false, error = "No hay diapositivas para codificar.")
        val width = (options.width / 2) * 2
        val height = (options.height / 2) * 2
        val fps = options.fps.coerceIn(10, 30)
        val outMp4 = File(workDir, "output_${System.currentTimeMillis()}.mp4")

        val ttsFiles = mutableMapOf<Int, File>()
        val slidePcms = mutableMapOf<Int, ShortArray>()
        var tts: TextToSpeech? = null
        var videoCodec: MediaCodec? = null
        var audioCodec: MediaCodec? = null
        var muxer: MediaMuxer? = null
        var muxerStarted = false

        try {
            // 1. Optional Spanish narration (Edge Neural TTS first, automatic offline Android TTS fallback)
            val effectiveVoiceId = resolveVoiceId(options)
            val speechRate = options.speechRate.coerceIn(0.65f, 1.45f)
            if (effectiveVoiceId != "none") {
                val useEdge = effectiveVoiceId.startsWith("edge:")
                val edgeVoiceName = if (useEdge) effectiveVoiceId.removePrefix("edge:").ifBlank { "es-ES-AlvaroNeural" } else ""
                if (!useEdge) {
                    onProgress(10, "Inicializando voz española del dispositivo...")
                    tts = initSpanishTts(context, effectiveVoiceId, speechRate)
                } else {
                    onProgress(10, "Conectando voz neuronal documental...")
                }

                slides.forEachIndexed { i, sl ->
                    val text = sl.narrationText.trim()
                    if (text.isNotEmpty()) {
                        val pct = 12 + ((i * 22) / max(1, slides.size))
                        var gotAudio = false
                        if (useEdge) {
                            onProgress(pct, "Sintetizando voz neuronal (${i + 1}/${slides.size})...")
                            val mp3File = File(workDir, "tts_${sl.index}.mp3")
                            if (EdgeTtsClient.synthesizeToMp3(text, edgeVoiceName, speechRate, mp3File)) {
                                ttsFiles[sl.index] = mp3File
                                val pcm = decodeAudioFileToMono44kPcm(mp3File, 90_000L)
                                if (pcm.isNotEmpty()) {
                                    slidePcms[sl.index] = pcm
                                    gotAudio = true
                                }
                            }
                        }
                        if (!gotAudio) {
                            if (tts == null) {
                                onProgress(pct, "Usando voz offline del móvil (${i + 1}/${slides.size})...")
                                tts = initSpanishTts(context, if (useEdge) "android:auto" else effectiveVoiceId, speechRate)
                            } else {
                                onProgress(pct, "Sintetizando voz offline (${i + 1}/${slides.size})...")
                            }
                            val localTts = tts
                            if (localTts != null) {
                                val wavFile = File(workDir, "tts_${sl.index}.wav")
                                if (synthesizeSlideToWav(localTts, text, wavFile)) {
                                    ttsFiles[sl.index] = wavFile
                                    val pcm = readWavAsMono44kPcm(wavFile)
                                    if (pcm.isNotEmpty()) slidePcms[sl.index] = pcm
                                }
                            }
                        }
                    }
                }
            }

            // 2. Compute slide durations (auto from TTS or fixed/scaled, hard-capped at 5 min)
            val durationsMs = LongArray(slides.size) { i ->
                val sl = slides[i]
                val pcm = slidePcms[sl.index]
                val ttsDurMs = if (pcm != null && pcm.isNotEmpty()) (pcm.size * 1000L) / AUDIO_SAMPLE_RATE else 0L
                if (options.autoDuration && ttsDurMs > 0L) {
                    max(3500L, ttsDurMs + 850L)
                } else {
                    max(3000L, sl.durationMs)
                }
            }
            if (!options.autoDuration && options.targetTotalMs > 0L) {
                val desired = options.targetTotalMs.coerceIn(15_000L, MAX_TOTAL_DURATION_MS)
                val current = durationsMs.sum().coerceAtLeast(1L)
                for (i in durationsMs.indices) {
                    durationsMs[i] = max(2500L, (durationsMs[i] * desired) / current)
                }
            }
            var totalDurationMs = durationsMs.sum()
            if (totalDurationMs > MAX_TOTAL_DURATION_MS) {
                val scale = MAX_TOTAL_DURATION_MS.toDouble() / totalDurationMs.toDouble()
                for (i in durationsMs.indices) {
                    durationsMs[i] = max(2000L, (durationsMs[i] * scale).toLong())
                }
                totalDurationMs = durationsMs.sum()
            }
            val totalDurationSec = max(1.0, totalDurationMs / 1000.0)
            val totalSamples = max(1, (totalDurationSec * AUDIO_SAMPLE_RATE).toInt())

            // 3. Build mixed PCM audio track (voice + optional looped music at 12% or 55%)
            onProgress(36, "Mezclando pista de audio...")
            val mixedPcm = ShortArray(totalSamples)
            var cursorSample = 0
            for (i in slides.indices) {
                val pcm = slidePcms[slides[i].index]
                val slideStartSample = cursorSample + (AUDIO_SAMPLE_RATE * 250 / 1000) // slight lead-in
                if (pcm != null && pcm.isNotEmpty()) {
                    val maxCopy = min(pcm.size, max(0, totalSamples - slideStartSample))
                    for (s in 0 until maxCopy) {
                        mixedPcm[slideStartSample + s] = pcm[s]
                    }
                }
                cursorSample += ((durationsMs[i] * AUDIO_SAMPLE_RATE) / 1000L).toInt()
            }

            if (options.musicUri != null) {
                onProgress(40, "Procesando música de fondo...")
                val musicPcm = decodeAudioUriToMono44kPcm(context, options.musicUri, MAX_TOTAL_DURATION_MS)
                if (musicPcm.isNotEmpty()) {
                    val hasVoice = slidePcms.isNotEmpty()
                    val vol = if (hasVoice) 0.12f else 0.55f
                    val fadeOutSamples = min(totalSamples, (AUDIO_SAMPLE_RATE * 1.5).toInt())
                    val fadeStart = totalSamples - fadeOutSamples
                    for (i in 0 until totalSamples) {
                        var gain = vol
                        if (i >= fadeStart && fadeOutSamples > 0) {
                            gain *= ((totalSamples - i).toFloat() / fadeOutSamples.toFloat())
                        }
                        val mSample = musicPcm[i % musicPcm.size].toFloat() * gain
                        val sum = mixedPcm[i].toFloat() + mSample
                        mixedPcm[i] = sum.toInt().coerceIn(-32767, 32767).toShort()
                    }
                }
            }

            // 4. Pre-convert slide bitmaps to YUV420 buffers once (fast & GC-friendly)
            onProgress(45, "Preparando diapositivas HD...")
            val yuvFrames = slides.map { sl ->
                loadAndScaleToYuv(sl.imageFile, width, height)
            }

            // 5. Dynamic bitrate budget guaranteeing <= 20 MB in WhatsApp mode
            val videoBitrate = if (options.maxSizeBytes > 0L) {
                val budgetBps = ((options.maxSizeBytes * 8L) / max(1L, totalDurationSec.toLong())) - AUDIO_BITRATE
                budgetBps.coerceIn(280_000L, 1_800_000L).toInt()
            } else {
                3_200_000
            }

            // 6. Configure H.264 encoder
            val vFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
                setInteger(MediaFormat.KEY_BIT_RATE, videoBitrate)
                setInteger(MediaFormat.KEY_FRAME_RATE, fps)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            }
            videoCodec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            videoCodec.configure(vFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            videoCodec.start()

            // 7. Configure AAC-LC audio encoder
            val aFormat = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, AUDIO_SAMPLE_RATE, 1).apply {
                setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC)
                setInteger(MediaFormat.KEY_BIT_RATE, AUDIO_BITRATE)
                setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 16384)
            }
            audioCodec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC)
            audioCodec.configure(aFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            audioCodec.start()

            val activeMuxer = MediaMuxer(outMp4.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            muxer = activeMuxer
            var videoTrackIdx = -1
            var audioTrackIdx = -1
            val vBufInfo = MediaCodec.BufferInfo()
            val aBufInfo = MediaCodec.BufferInfo()

            val startMuxerIfReady = {
                if (!muxerStarted && videoTrackIdx >= 0 && audioTrackIdx >= 0) {
                    activeMuxer.start()
                    muxerStarted = true
                }
            }

            val drainCodec = { codec: MediaCodec, info: MediaCodec.BufferInfo, isVideo: Boolean, eos: Boolean ->
                var loopCount = 0
                while (loopCount < 4000) {
                    loopCount++
                    val outIdx = codec.dequeueOutputBuffer(info, if (eos) 10_000L else 0L)
                    when {
                        outIdx == MediaCodec.INFO_TRY_AGAIN_LATER -> {
                            if (!eos) break
                        }
                        outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                            if (isVideo && videoTrackIdx < 0) {
                                videoTrackIdx = activeMuxer.addTrack(codec.outputFormat)
                            } else if (!isVideo && audioTrackIdx < 0) {
                                audioTrackIdx = activeMuxer.addTrack(codec.outputFormat)
                            }
                            startMuxerIfReady()
                        }
                        outIdx >= 0 -> {
                            val outBuf = codec.getOutputBuffer(outIdx)
                            if (outBuf != null && (info.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && info.size > 0 && muxerStarted) {
                                outBuf.position(info.offset)
                                outBuf.limit(info.offset + info.size)
                                val track = if (isVideo) videoTrackIdx else audioTrackIdx
                                if (track >= 0) activeMuxer.writeSampleData(track, outBuf, info)
                            }
                            codec.releaseOutputBuffer(outIdx, false)
                            if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break
                        }
                        else -> break
                    }
                }
            }

            // 8. Feed video & audio frames interleaved so MediaMuxer starts promptly
            val totalVideoFrames = max(1, ((totalDurationMs * fps) / 1000L).toInt())
            val frameCumEndMs = LongArray(slides.size)
            var accMs = 0L
            for (i in slides.indices) {
                accMs += durationsMs[i]
                frameCumEndMs[i] = accMs
            }

            val crossfadeFrames = max(1, ((CROSSFADE_MS * fps) / 1000L).toInt())
            val audioChunkSamples = 1024
            var audioSampleCursor = 0
            var audioEosSent = false
            var slideCursor = 0
            val blendY = ByteArray(width * height)
            val blendU = ByteArray((width / 2) * (height / 2))
            val blendV = ByteArray((width / 2) * (height / 2))

            // Prime AAC output format before feeding video frames so muxer.start() fires before frame 0's I-frame is dequeued
            val primeLimit = min(totalSamples, audioChunkSamples * 2)
            while (audioSampleCursor < primeLimit) {
                val aInIdx = audioCodec.dequeueInputBuffer(10_000L)
                if (aInIdx < 0) break
                val buf = audioCodec.getInputBuffer(aInIdx) ?: break
                buf.clear()
                val count = min(audioChunkSamples, min(totalSamples - audioSampleCursor, buf.remaining() / 2))
                for (k in 0 until count) {
                    val s = mixedPcm[audioSampleCursor + k]
                    buf.put((s.toInt() and 0xFF).toByte())
                    buf.put(((s.toInt() shr 8) and 0xFF).toByte())
                }
                val aPtsUs = (audioSampleCursor * 1_000_000L) / AUDIO_SAMPLE_RATE
                audioCodec.queueInputBuffer(aInIdx, 0, count * 2, aPtsUs, 0)
                audioSampleCursor += count
                drainCodec(audioCodec, aBufInfo, false, false)
            }
            var primeTries = 0
            while (audioTrackIdx < 0 && primeTries < 20) {
                drainCodec(audioCodec, aBufInfo, false, false)
                if (audioTrackIdx >= 0) break
                try { Thread.sleep(10L) } catch (_: InterruptedException) {}
                primeTries++
            }

            var vFrame = 0
            while (vFrame < totalVideoFrames) {
                val ptsMs = (vFrame * 1000L) / fps
                while (slideCursor < slides.size - 1 && ptsMs >= frameCumEndMs[slideCursor]) {
                    slideCursor++
                }
                val frameEndMs = frameCumEndMs[slideCursor]
                val nextSlideIdx = if (slideCursor < slides.size - 1) slideCursor + 1 else slideCursor
                val framesRemainingInSlide = (((frameEndMs - ptsMs) * fps) / 1000L).toInt()
                val frameData = if (nextSlideIdx != slideCursor && framesRemainingInSlide in 0 until crossfadeFrames) {
                    val alpha = 1f - (framesRemainingInSlide.toFloat() / crossfadeFrames.toFloat())
                    blendYuv(yuvFrames[slideCursor], yuvFrames[nextSlideIdx], alpha, blendY, blendU, blendV)
                } else {
                    yuvFrames[slideCursor]
                }

                // Queue video frame
                var inIdx = videoCodec.dequeueInputBuffer(10_000L)
                var retry = 0
                while (inIdx < 0 && retry < 20) {
                    drainCodec(videoCodec, vBufInfo, true, false)
                    inIdx = videoCodec.dequeueInputBuffer(10_000L)
                    retry++
                }
                if (inIdx >= 0) {
                    val img = videoCodec.getInputImage(inIdx)
                    if (img != null) {
                        fillImageFromYuv(img, frameData)
                        img.close()
                    }
                    val ptsUs = (vFrame * 1_000_000L) / fps
                    videoCodec.queueInputBuffer(inIdx, 0, (width * height * 3) / 2, ptsUs, 0)
                }
                drainCodec(videoCodec, vBufInfo, true, false)

                // Keep audio caught up with current video pts
                val targetAudioSample = min(totalSamples, ((ptsMs + 250L) * AUDIO_SAMPLE_RATE / 1000L).toInt())
                while (audioSampleCursor < targetAudioSample) {
                    val aInIdx = audioCodec.dequeueInputBuffer(5_000L)
                    if (aInIdx < 0) {
                        drainCodec(audioCodec, aBufInfo, false, false)
                        break
                    }
                    val buf = audioCodec.getInputBuffer(aInIdx) ?: break
                    buf.clear()
                    val count = min(audioChunkSamples, min(totalSamples - audioSampleCursor, buf.remaining() / 2))
                    for (k in 0 until count) {
                        val s = mixedPcm[audioSampleCursor + k]
                        buf.put((s.toInt() and 0xFF).toByte())
                        buf.put(((s.toInt() shr 8) and 0xFF).toByte())
                    }
                    val aPtsUs = (audioSampleCursor * 1_000_000L) / AUDIO_SAMPLE_RATE
                    audioCodec.queueInputBuffer(aInIdx, 0, count * 2, aPtsUs, 0)
                    audioSampleCursor += count
                    drainCodec(audioCodec, aBufInfo, false, false)
                }

                if (vFrame % max(1, totalVideoFrames / 25) == 0) {
                    val pct = 48 + ((vFrame * 46) / max(1, totalVideoFrames))
                    onProgress(pct, "Codificando vídeo (${vFrame + 1}/$totalVideoFrames fot.)...")
                }
                vFrame++
            }

            // Finish remaining audio samples
            while (audioSampleCursor < totalSamples) {
                val aInIdx = audioCodec.dequeueInputBuffer(10_000L)
                if (aInIdx >= 0) {
                    val buf = audioCodec.getInputBuffer(aInIdx)
                    if (buf != null) {
                        buf.clear()
                        val count = min(audioChunkSamples, min(totalSamples - audioSampleCursor, buf.remaining() / 2))
                        for (k in 0 until count) {
                            val s = mixedPcm[audioSampleCursor + k]
                            buf.put((s.toInt() and 0xFF).toByte())
                            buf.put(((s.toInt() shr 8) and 0xFF).toByte())
                        }
                        val aPtsUs = (audioSampleCursor * 1_000_000L) / AUDIO_SAMPLE_RATE
                        audioCodec.queueInputBuffer(aInIdx, 0, count * 2, aPtsUs, 0)
                        audioSampleCursor += count
                    }
                }
                drainCodec(audioCodec, aBufInfo, false, false)
            }

            // Send EOS to both encoders
            val vEosIdx = videoCodec.dequeueInputBuffer(10_000L)
            if (vEosIdx >= 0) {
                videoCodec.queueInputBuffer(vEosIdx, 0, 0, (totalVideoFrames * 1_000_000L) / fps, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            }
            if (!audioEosSent) {
                val aEosIdx = audioCodec.dequeueInputBuffer(10_000L)
                if (aEosIdx >= 0) {
                    audioCodec.queueInputBuffer(aEosIdx, 0, 0, (totalSamples * 1_000_000L) / AUDIO_SAMPLE_RATE, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                    audioEosSent = true
                }
            }
            onProgress(95, "Finalizando archivo MP4...")
            drainCodec(videoCodec, vBufInfo, true, true)
            drainCodec(audioCodec, aBufInfo, false, true)

            val wasMuxerStarted = muxerStarted
            if (muxerStarted) {
                try {
                    muxer?.stop()
                } finally {
                    muxerStarted = false
                }
            }
            try { muxer?.release() } catch (_: Exception) {}
            muxer = null

            if (!wasMuxerStarted || !outMp4.exists() || outMp4.length() < 1024L) {
                return EncodeResult(ok = false, error = "No se pudo finalizar el vídeo MP4 en este dispositivo.")
            }

            onProgress(98, "Guardando vídeo en la carpeta de diario...")
            return EncodeResult(
                ok = true,
                mp4File = outMp4,
                durationSec = totalDurationSec,
                sizeBytes = outMp4.length()
            )
        } catch (e: Exception) {
            return EncodeResult(ok = false, error = e.message ?: "Error codificando vídeo MP4.")
        } finally {
            try { tts?.stop(); tts?.shutdown() } catch (_: Exception) {}
            try { videoCodec?.stop(); videoCodec?.release() } catch (_: Exception) {}
            try { audioCodec?.stop(); audioCodec?.release() } catch (_: Exception) {}
            try { if (muxerStarted) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
            ttsFiles.values.forEach { try { it.delete() } catch (_: Exception) {} }
        }
    }

    private fun scoreSpanishVoice(v: android.speech.tts.Voice): Int {
        val nameLow = v.name.lowercase(Locale.ROOT)
        var score = 0
        if (v.locale != null && v.locale.country.equals("ES", true)) score += 120
        score += v.quality
        // Prefer Google modern WaveNet/neural local Spanish voices over legacy robotic voices
        if (nameLow.contains("eed") || nameLow.contains("eef") || nameLow.contains("eec") || nameLow.contains("eea") || nameLow.contains("neural") || nameLow.contains("wavenet")) {
            score += 90
        }
        if (v.isNetworkConnectionRequired) score += 25
        return score
    }

    private fun initSpanishTts(context: Context, voiceId: String, speechRate: Float = 0.95f): TextToSpeech? {
        val latch = CountDownLatch(1)
        var ok = false
        var engine: TextToSpeech? = null
        engine = TextToSpeech(context.applicationContext) { status ->
            ok = status == TextToSpeech.SUCCESS
            latch.countDown()
        }
        try {
            latch.await(5, TimeUnit.SECONDS)
        } catch (_: Exception) {}
        if (!ok) {
            try { engine.shutdown() } catch (_: Exception) {}
            return null
        }
        try {
            val es = Locale("es", "ES")
            engine.language = es
            engine.setSpeechRate(speechRate.coerceIn(0.65f, 1.45f))
            engine.setPitch(1.0f)
            val voices = engine.voices
            if (voices != null && voices.isNotEmpty()) {
                val esVoices = voices.filter { v ->
                    v.locale != null && v.locale.language.equals("es", ignoreCase = true)
                }
                val wantedName = if (voiceId.startsWith("android:")) voiceId.removePrefix("android:") else ""
                val chosen = if (wantedName.isNotEmpty() && wantedName != "auto") {
                    esVoices.firstOrNull { it.name == wantedName }
                        ?: esVoices.maxByOrNull { scoreSpanishVoice(it) }
                } else {
                    esVoices.maxByOrNull { scoreSpanishVoice(it) }
                }
                if (chosen != null) engine.voice = chosen
            }
        } catch (_: Exception) {}
        return engine
    }

    fun listInstalledSpanishVoices(context: Context): List<Map<String, String>> {
        val engine = initSpanishTts(context, "android:auto", 0.95f) ?: return emptyList()
        return try {
            val voices = engine.voices ?: return emptyList()
            voices
                .filter { it.locale != null && it.locale.language.equals("es", ignoreCase = true) }
                .sortedByDescending { scoreSpanishVoice(it) }
                .take(16)
                .map { v ->
                    val country = when (v.locale.country.uppercase(Locale.ROOT)) {
                        "ES" -> "España"
                        "MX" -> "México"
                        "AR" -> "Argentina"
                        "CO" -> "Colombia"
                        "US" -> "EE. UU."
                        else -> v.locale.displayCountry.ifBlank { v.locale.country }
                    }
                    val qual = if (v.quality >= android.speech.tts.Voice.QUALITY_HIGH) "Alta" else if (v.quality >= android.speech.tts.Voice.QUALITY_NORMAL) "Normal" else "Básica"
                    val net = if (v.isNetworkConnectionRequired) " · red" else " · offline"
                    val shortId = v.name.takeLast(14)
                    mapOf(
                        "id" to "android:${v.name}",
                        "label" to "$country · $qual$net ($shortId)"
                    )
                }
        } catch (_: Exception) {
            emptyList()
        } finally {
            try { engine.stop(); engine.shutdown() } catch (_: Exception) {}
        }
    }

    fun stopVoicePreview() {
        try { previewPlayer?.stop() } catch (_: Exception) {}
        try { previewPlayer?.release() } catch (_: Exception) {}
        previewPlayer = null
        try { previewTts?.stop() } catch (_: Exception) {}
        try { previewTts?.shutdown() } catch (_: Exception) {}
        previewTts = null
    }

    fun previewVoice(context: Context, voiceId: String, speechRate: Float, sampleText: String): Boolean {
        stopVoicePreview()
        val rate = speechRate.coerceIn(0.65f, 1.45f)
        val cleanVoice = voiceId.trim().ifBlank { "edge:es-ES-AlvaroNeural" }
        if (cleanVoice == "none") return false

        if (cleanVoice.startsWith("edge:")) {
            val tmpMp3 = File(context.cacheDir, "voice_preview.mp3")
            val edgeName = cleanVoice.removePrefix("edge:").ifBlank { "es-ES-AlvaroNeural" }
            if (EdgeTtsClient.synthesizeToMp3(sampleText, edgeName, rate, tmpMp3)) {
                return try {
                    val mp = android.media.MediaPlayer()
                    mp.setDataSource(tmpMp3.absolutePath)
                    mp.setOnCompletionListener {
                        try { it.release() } catch (_: Exception) {}
                        if (previewPlayer === it) previewPlayer = null
                    }
                    mp.setOnErrorListener { player, _, _ ->
                        try { player.release() } catch (_: Exception) {}
                        if (previewPlayer === player) previewPlayer = null
                        true
                    }
                    mp.prepare()
                    previewPlayer = mp
                    mp.start()
                    true
                } catch (_: Exception) {
                    false
                }
            }
        }

        // Offline fallback or explicit Android voice
        val engine = initSpanishTts(context, if (cleanVoice.startsWith("android:")) cleanVoice else "android:auto", rate) ?: return false
        previewTts = engine
        val uttId = "prev_${System.nanoTime()}"
        engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) {
                if (utteranceId == uttId) {
                    try { engine.shutdown() } catch (_: Exception) {}
                    if (previewTts === engine) previewTts = null
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                if (utteranceId == uttId) {
                    try { engine.shutdown() } catch (_: Exception) {}
                    if (previewTts === engine) previewTts = null
                }
            }
            override fun onError(utteranceId: String?, errorCode: Int) {
                if (utteranceId == uttId) {
                    try { engine.shutdown() } catch (_: Exception) {}
                    if (previewTts === engine) previewTts = null
                }
            }
        })
        return engine.speak(sampleText.take(220), TextToSpeech.QUEUE_FLUSH, Bundle(), uttId) == TextToSpeech.SUCCESS
    }

    private fun synthesizeSlideToWav(tts: TextToSpeech, text: String, outFile: File): Boolean {
        val clean = text.replace(Regex("[#*_`>]+"), " ").replace(Regex("\\s+"), " ").trim().take(750)
        if (clean.isEmpty()) return false
        val id = "utt_${System.nanoTime()}"
        val latch = CountDownLatch(1)
        var doneOk = false
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) {
                if (utteranceId == id) {
                    doneOk = true
                    latch.countDown()
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onError(utteranceId: String?) {
                if (utteranceId == id) latch.countDown()
            }
            override fun onError(utteranceId: String?, errorCode: Int) {
                if (utteranceId == id) latch.countDown()
            }
        })
        val params = Bundle()
        val r = tts.synthesizeToFile(clean, params, outFile, id)
        if (r != TextToSpeech.SUCCESS) return false
        try {
            latch.await(25, TimeUnit.SECONDS)
        } catch (_: Exception) {}
        return doneOk && outFile.exists() && outFile.length() > 44L
    }

    private fun readWavAsMono44kPcm(file: File): ShortArray {
        return try {
            val raf = RandomAccessFile(file, "r")
            raf.use { f ->
                val len = f.length().toInt()
                if (len < 44) return ShortArray(0)
                val bytes = ByteArray(len)
                f.readFully(bytes)
                val bb = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
                // Verify RIFF/WAVE
                if (bytes[0] != 'R'.code.toByte() || bytes[8] != 'W'.code.toByte()) return ShortArray(0)
                var pos = 12
                var sampleRate = AUDIO_SAMPLE_RATE
                var channels = 1
                var bitsPerSample = 16
                var dataStart = -1
                var dataLen = 0
                while (pos + 8 <= len) {
                    val chunkId = String(bytes, pos, 4, Charsets.US_ASCII)
                    val chunkSize = bb.getInt(pos + 4)
                    val bodyStart = pos + 8
                    if (chunkId == "fmt " && chunkSize >= 16 && bodyStart + 16 <= len) {
                        channels = bb.getShort(bodyStart + 2).toInt().coerceAtLeast(1)
                        sampleRate = bb.getInt(bodyStart + 4).coerceAtLeast(8000)
                        bitsPerSample = bb.getShort(bodyStart + 14).toInt().coerceAtLeast(8)
                    } else if (chunkId == "data") {
                        dataStart = bodyStart
                        dataLen = min(chunkSize, len - bodyStart)
                        break
                    }
                    pos = bodyStart + chunkSize + (chunkSize and 1)
                }
                if (dataStart < 0 || dataLen <= 0 || bitsPerSample != 16) return ShortArray(0)
                val frameCount = dataLen / (channels * 2)
                val mono = ShortArray(frameCount)
                for (i in 0 until frameCount) {
                    var sum = 0
                    val base = dataStart + i * channels * 2
                    for (ch in 0 until channels) {
                        sum += bb.getShort(base + ch * 2).toInt()
                    }
                    mono[i] = (sum / channels).toShort()
                }
                resampleLinear(mono, sampleRate, AUDIO_SAMPLE_RATE)
            }
        } catch (_: Exception) {
            ShortArray(0)
        }
    }

    private fun decodeAudioFileToMono44kPcm(file: File, maxMs: Long): ShortArray {
        val extractor = MediaExtractor()
        return try {
            extractor.setDataSource(file.absolutePath)
            decodeExtractorToMono44kPcm(extractor, maxMs)
        } catch (_: Exception) {
            try { extractor.release() } catch (_: Exception) {}
            ShortArray(0)
        }
    }

    private fun decodeAudioUriToMono44kPcm(context: Context, uri: Uri, maxMs: Long): ShortArray {
        val extractor = MediaExtractor()
        return try {
            extractor.setDataSource(context, uri, null)
            decodeExtractorToMono44kPcm(extractor, maxMs)
        } catch (_: Exception) {
            try { extractor.release() } catch (_: Exception) {}
            ShortArray(0)
        }
    }

    private fun decodeExtractorToMono44kPcm(extractor: MediaExtractor, maxMs: Long): ShortArray {
        var codec: MediaCodec? = null
        return try {
            var trackIdx = -1
            var format: MediaFormat? = null
            for (i in 0 until extractor.trackCount) {
                val f = extractor.getTrackFormat(i)
                val mime = f.getString(MediaFormat.KEY_MIME) ?: ""
                if (mime.startsWith("audio/")) {
                    trackIdx = i
                    format = f
                    break
                }
            }
            if (trackIdx < 0 || format == null) return ShortArray(0)
            extractor.selectTrack(trackIdx)
            val mime = format.getString(MediaFormat.KEY_MIME) ?: return ShortArray(0)
            var srcRate = if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) format.getInteger(MediaFormat.KEY_SAMPLE_RATE) else AUDIO_SAMPLE_RATE
            var srcChannels = if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) else 1

            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()

            val maxOutSamples = ((maxMs * srcRate) / 1000L).toInt().coerceAtMost(srcRate * 305)
            val collected = ArrayList<Short>(min(maxOutSamples, srcRate * 60))
            val info = MediaCodec.BufferInfo()
            var inDone = false
            var outDone = false
            while (!outDone && collected.size < maxOutSamples) {
                if (!inDone) {
                    val inIdx = codec.dequeueInputBuffer(5_000L)
                    if (inIdx >= 0) {
                        val buf = codec.getInputBuffer(inIdx)
                        if (buf != null) {
                            val sz = extractor.readSampleData(buf, 0)
                            if (sz < 0) {
                                codec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                inDone = true
                            } else {
                                codec.queueInputBuffer(inIdx, 0, sz, extractor.sampleTime, 0)
                                extractor.advance()
                            }
                        }
                    }
                }
                val outIdx = codec.dequeueOutputBuffer(info, 5_000L)
                if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    val of = codec.outputFormat
                    if (of.containsKey(MediaFormat.KEY_SAMPLE_RATE)) srcRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE)
                    if (of.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) srcChannels = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
                } else if (outIdx >= 0) {
                    val outBuf = codec.getOutputBuffer(outIdx)
                    if (outBuf != null && info.size > 0) {
                        outBuf.position(info.offset)
                        outBuf.limit(info.offset + info.size)
                        val sb = outBuf.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
                        val ch = srcChannels.coerceAtLeast(1)
                        val frames = sb.remaining() / ch
                        for (i in 0 until frames) {
                            if (collected.size >= maxOutSamples) break
                            var sum = 0
                            for (c in 0 until ch) sum += sb.get().toInt()
                            collected.add((sum / ch).toShort())
                        }
                    }
                    codec.releaseOutputBuffer(outIdx, false)
                    if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outDone = true
                }
            }
            val mono = ShortArray(collected.size) { collected[it] }
            resampleLinear(mono, srcRate, AUDIO_SAMPLE_RATE)
        } catch (_: Exception) {
            ShortArray(0)
        } finally {
            try { codec?.stop(); codec?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
        }
    }

    private fun resampleLinear(src: ShortArray, srcRate: Int, dstRate: Int): ShortArray {
        if (src.isEmpty() || srcRate <= 0 || srcRate == dstRate) return src
        val outLen = max(1, ((src.size.toLong() * dstRate.toLong()) / srcRate.toLong()).toInt())
        val out = ShortArray(outLen)
        val ratio = srcRate.toDouble() / dstRate.toDouble()
        for (i in 0 until outLen) {
            val pos = i * ratio
            val i0 = pos.toInt().coerceIn(0, src.size - 1)
            val i1 = min(src.size - 1, i0 + 1)
            val frac = (pos - i0).toFloat()
            val v = src[i0].toFloat() * (1f - frac) + src[i1].toFloat() * frac
            out[i] = v.toInt().coerceIn(-32767, 32767).toShort()
        }
        return out
    }

    private fun loadAndScaleToYuv(file: File, width: Int, height: Int): YuvFrame {
        val rawBmp = BitmapFactory.decodeFile(file.absolutePath)
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.rgb(12, 22, 19))
        if (rawBmp != null) {
            val sc = max(width.toFloat() / rawBmp.width.toFloat(), height.toFloat() / rawBmp.height.toFloat())
            val sw = (width / sc).toInt().coerceIn(1, rawBmp.width)
            val sh = (height / sc).toInt().coerceIn(1, rawBmp.height)
            val sx = (rawBmp.width - sw) / 2
            val sy = (rawBmp.height - sh) / 2
            canvas.drawBitmap(rawBmp, Rect(sx, sy, sx + sw, sy + sh), Rect(0, 0, width, height), null)
            rawBmp.recycle()
        }
        val argb = IntArray(width * height)
        bmp.getPixels(argb, 0, width, 0, 0, width, height)
        bmp.recycle()

        val yPlane = ByteArray(width * height)
        val uvW = width / 2
        val uvH = height / 2
        val uPlane = ByteArray(uvW * uvH)
        val vPlane = ByteArray(uvW * uvH)
        for (j in 0 until height) {
            for (i in 0 until width) {
                val c = argb[j * width + i]
                val r = (c shr 16) and 0xFF
                val g = (c shr 8) and 0xFF
                val b = c and 0xFF
                val y = ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
                yPlane[j * width + i] = y.coerceIn(0, 255).toByte()
                if ((j and 1) == 0 && (i and 1) == 0) {
                    val u = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
                    val v = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
                    val idx = (j shr 1) * uvW + (i shr 1)
                    uPlane[idx] = u.coerceIn(0, 255).toByte()
                    vPlane[idx] = v.coerceIn(0, 255).toByte()
                }
            }
        }
        return YuvFrame(yPlane, uPlane, vPlane, width, height)
    }

    private fun blendYuv(
        a: YuvFrame,
        b: YuvFrame,
        alpha: Float,
        outY: ByteArray,
        outU: ByteArray,
        outV: ByteArray
    ): YuvFrame {
        val wAlpha = (alpha.coerceIn(0f, 1f) * 256f).toInt()
        val inv = 256 - wAlpha
        for (i in outY.indices) {
            val ya = a.y[i].toInt() and 0xFF
            val yb = b.y[i].toInt() and 0xFF
            outY[i] = ((ya * inv + yb * wAlpha) shr 8).toByte()
        }
        for (i in outU.indices) {
            val ua = a.u[i].toInt() and 0xFF
            val ub = b.u[i].toInt() and 0xFF
            val va = a.v[i].toInt() and 0xFF
            val vb = b.v[i].toInt() and 0xFF
            outU[i] = ((ua * inv + ub * wAlpha) shr 8).toByte()
            outV[i] = ((va * inv + vb * wAlpha) shr 8).toByte()
        }
        return YuvFrame(outY, outU, outV, a.width, a.height)
    }

    private fun fillImageFromYuv(image: android.media.Image, yuv: YuvFrame) {
        val w = yuv.width
        val h = yuv.height
        val uvW = w / 2
        val uvH = h / 2

        val yPlane = image.planes[0]
        val yBuf = yPlane.buffer
        val yRowStride = yPlane.rowStride
        val yPixStride = yPlane.pixelStride
        for (row in 0 until h) {
            val dstRow = row * yRowStride
            val srcRow = row * w
            if (yPixStride == 1) {
                yBuf.position(dstRow)
                yBuf.put(yuv.y, srcRow, w)
            } else {
                for (col in 0 until w) {
                    yBuf.put(dstRow + col * yPixStride, yuv.y[srcRow + col])
                }
            }
        }

        val uPlane = image.planes[1]
        val uBuf = uPlane.buffer
        val uRowStride = uPlane.rowStride
        val uPixStride = uPlane.pixelStride
        val vPlane = image.planes[2]
        val vBuf = vPlane.buffer
        val vRowStride = vPlane.rowStride
        val vPixStride = vPlane.pixelStride

        for (row in 0 until uvH) {
            val srcRow = row * uvW
            val uDstRow = row * uRowStride
            val vDstRow = row * vRowStride
            if (uPixStride == 1 && vPixStride == 1) {
                uBuf.position(uDstRow)
                uBuf.put(yuv.u, srcRow, uvW)
                vBuf.position(vDstRow)
                vBuf.put(yuv.v, srcRow, uvW)
            } else {
                for (col in 0 until uvW) {
                    uBuf.put(uDstRow + col * uPixStride, yuv.u[srcRow + col])
                    vBuf.put(vDstRow + col * vPixStride, yuv.v[srcRow + col])
                }
            }
        }
    }
}
