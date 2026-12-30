package com.geodata.gps

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Rect
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.math.max
import kotlin.math.min

/**
 * Ultra-low-RAM native Android vertical MP4 encoder (H.264 + AAC-LC) for Route Diary Videos.
 * - Streams ALL audio (Edge Neural TTS MP3, offline Android TTS WAV, and optional background music MP3)
 *   through temporary 16-bit mono 44.1 kHz raw PCM files on disk using a single 2 KB mixing buffer.
 * - Uses a lazy 2-frame YUV sliding window (current + next slide only during transitions) with
 *   row-by-row ARGB->YUV conversion so peak heap stays well under ~15 MB even with long 5-min HD videos.
 * - Supports per-slide transitions: "fade", "slide_left", "zoom", "cut".
 * - Catches Throwable (including OutOfMemoryError) safely so the app never crashes.
 */
object DiaryVideoEncoder {

    data class SlideSpec(
        val index: Int,
        val imageFile: File,
        val durationMs: Long,
        val narrationText: String,
        val transition: String = "fade" // "fade" | "slide_left" | "zoom" | "cut"
    )

    data class EncodeOptions(
        val width: Int = 720,
        val height: Int = 1280,
        val fps: Int = 15,
        val maxSizeBytes: Long = 19_000_000L, // 0L = uncapped HD
        val autoDuration: Boolean = true,
        val targetTotalMs: Long = 0L,
        val respectSlideDurations: Boolean = false,
        val voiceMode: String = "neural", // legacy: "neural" | "offline" | "none"
        val voiceId: String = "", // "edge:es-ES-AlvaroNeural", "android:auto", "android:<name>", "none"
        val speechRate: Float = 0.95f,
        val musicUri: Uri? = null
    )

    data class EncodeResult(
        val ok: Boolean,
        val mp4File: File? = null,
        val durationSec: Double = 0.0,
        val sizeBytes: Long = 0L,
        val error: String? = null,
        val voiceUsed: String = ""
    )

    private const val AUDIO_SAMPLE_RATE = 44100
    private const val AUDIO_BITRATE = 96_000
    private const val MAX_TOTAL_DURATION_MS = 300_000L // Hard 5-minute cap
    private const val TRANSITION_MS = 400L

    @Volatile private var previewPlayer: android.media.MediaPlayer? = null
    @Volatile private var previewTts: TextToSpeech? = null

    private class YuvFrame(val y: ByteArray, val u: ByteArray, val v: ByteArray, val width: Int, val height: Int)

    private class StreamingAudioMixer(
        private val slideStartSamples: IntArray,
        private val slidePcmFiles: Array<File?>,
        private val slidePcmLengths: IntArray,
        private val musicFile: File?,
        private val musicTotalSamples: Int,
        private val hasVoice: Boolean,
        private val totalSamples: Int
    ) {
        private var voiceSlideIdx = -1
        private var voiceStream: FileInputStream? = null
        private var voiceBytesBuf = ByteArray(4096)

        private var musicStream: FileInputStream? = null
        private var musicPos = 0
        private var musicBytesBuf = ByteArray(4096)
        private val musicVol = if (hasVoice) 0.12f else 0.55f
        private val fadeOutSamples = min(totalSamples, (AUDIO_SAMPLE_RATE * 1.5).toInt())
        private val fadeStart = totalSamples - fadeOutSamples

        private fun readLittleEndianShorts(
            stream: FileInputStream,
            byteBuf: ByteArray,
            dstOffset: Int,
            count: Int,
            outShorts: ShortArray
        ): Int {
            val needBytes = count * 2
            var filled = 0
            while (filled < needBytes) {
                val r = stream.read(byteBuf, filled, min(byteBuf.size - filled, needBytes - filled))
                if (r <= 0) break
                filled += r
            }
            val gotShorts = filled / 2
            for (i in 0 until gotShorts) {
                val lo = byteBuf[i * 2].toInt() and 0xFF
                val hi = byteBuf[i * 2 + 1].toInt()
                outShorts[dstOffset + i] = ((hi shl 8) or lo).toShort()
            }
            return gotShorts
        }

        private val tmpVoice = ShortArray(1024)
        private val tmpMusic = ShortArray(1024)

        fun readChunk(startSample: Int, outBuf: ShortArray, count: Int) {
            for (i in 0 until count) {
                outBuf[i] = 0
            }

            // 1. Mix voice slides overlapping [startSample, startSample + count)
            for (sIdx in slideStartSamples.indices) {
                val f = slidePcmFiles[sIdx] ?: continue
                val len = slidePcmLengths[sIdx]
                if (len <= 0) continue
                val slStart = slideStartSamples[sIdx]
                val slEnd = slStart + len
                if (slEnd <= startSample || slStart >= startSample + count) continue

                if (voiceSlideIdx != sIdx) {
                    try { voiceStream?.close() } catch (_: Exception) {}
                    voiceStream = try { FileInputStream(f) } catch (_: Exception) { null }
                    voiceSlideIdx = sIdx
                    // Skip ahead if chunk starts mid-slide (normally 0)
                    val skipSamples = max(0, startSample - slStart)
                    if (skipSamples > 0 && voiceStream != null) {
                        var toSkip = skipSamples.toLong() * 2L
                        while (toSkip > 0L) {
                            val skipped = voiceStream!!.skip(toSkip)
                            if (skipped <= 0L) break
                            toSkip -= skipped
                        }
                    }
                }
                val vs = voiceStream ?: continue
                val overlapStart = max(startSample, slStart)
                val overlapEnd = min(startSample + count, slEnd)
                val need = overlapEnd - overlapStart
                if (need <= 0) continue

                val got = readLittleEndianShorts(vs, voiceBytesBuf, 0, need, tmpVoice)
                val dstBase = overlapStart - startSample
                for (k in 0 until got) {
                    outBuf[dstBase + k] = tmpVoice[k]
                }
            }

            // 2. Mix looped background music with fade-out
            if (musicFile != null && musicTotalSamples > 0) {
                var remaining = count
                var dstIdx = 0
                while (remaining > 0) {
                    if (musicStream == null) {
                        musicStream = try { FileInputStream(musicFile) } catch (_: Exception) { null }
                        musicPos = 0
                        if (musicStream == null) break
                    }
                    val ms = musicStream ?: break
                    val canRead = min(remaining, musicTotalSamples - musicPos)
                    val take = min(canRead, tmpMusic.size)
                    val got = readLittleEndianShorts(ms, musicBytesBuf, 0, take, tmpMusic)
                    if (got <= 0) {
                        // Rewind for seamless loop
                        try { ms.close() } catch (_: Exception) {}
                        musicStream = null
                        musicPos = 0
                        continue
                    }
                    for (k in 0 until got) {
                        val absPos = startSample + dstIdx + k
                        var gain = musicVol
                        if (absPos >= fadeStart && fadeOutSamples > 0) {
                            gain *= ((totalSamples - absPos).toFloat() / fadeOutSamples.toFloat()).coerceAtLeast(0f)
                        }
                        val sum = outBuf[dstIdx + k].toFloat() + tmpMusic[k].toFloat() * gain
                        outBuf[dstIdx + k] = sum.toInt().coerceIn(-32767, 32767).toShort()
                    }
                    dstIdx += got
                    remaining -= got
                    musicPos += got
                    if (musicPos >= musicTotalSamples) {
                        try { ms.close() } catch (_: Exception) {}
                        musicStream = null
                        musicPos = 0
                    }
                }
            }
        }

        fun close() {
            try { voiceStream?.close() } catch (_: Exception) {}
            try { musicStream?.close() } catch (_: Exception) {}
            voiceStream = null
            musicStream = null
        }
    }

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

        val tempFiles = mutableListOf<File>()
        val slidePcmFiles = arrayOfNulls<File>(slides.size)
        val slidePcmLengths = IntArray(slides.size)
        var musicPcmFile: File? = null
        var musicTotalSamples = 0
        var tts: TextToSpeech? = null
        var videoCodec: MediaCodec? = null
        var audioCodec: MediaCodec? = null
        var muxer: MediaMuxer? = null
        var muxerStarted = false
        var mixer: StreamingAudioMixer? = null

        try {
            // 1. Optional Spanish narration (Edge Neural TTS first, gender-matched offline Android TTS fallback)
            val effectiveVoiceId = resolveVoiceId(options)
            val speechRate = options.speechRate.coerceIn(0.65f, 1.45f)
            val wantMale = wantMaleFromVoiceId(effectiveVoiceId)
            var voiceUsedLabel = "Sin voz"
            var edgeSuccessCount = 0
            var androidFallbackCount = 0
            var androidVoiceLabel = ""

            if (effectiveVoiceId != "none") {
                val useEdge = effectiveVoiceId.startsWith("edge:")
                val edgeVoiceName = if (useEdge) effectiveVoiceId.removePrefix("edge:").ifBlank { "es-ES-AlvaroNeural" } else ""
                if (!useEdge) {
                    onProgress(10, "Inicializando voz española del dispositivo...")
                    val initPair = initSpanishTts(context, effectiveVoiceId, speechRate, wantMale, preferOffline = true)
                    tts = initPair?.first
                    androidVoiceLabel = initPair?.second ?: "Español (móvil)"
                    voiceUsedLabel = "Voz offline móvil: $androidVoiceLabel"
                } else {
                    onProgress(10, "Conectando voz neuronal ${friendlyEdgeVoiceLabel(edgeVoiceName)}...")
                }

                slides.forEachIndexed { i, sl ->
                    val text = sl.narrationText.trim()
                    if (text.isNotEmpty()) {
                        val pct = 12 + ((i * 22) / max(1, slides.size))
                        var gotAudio = false
                        val pcmFile = File(workDir, "pcm_${sl.index}.raw")
                        if (useEdge) {
                            onProgress(pct, "Sintetizando voz neuronal (${i + 1}/${slides.size})...")
                            val mp3File = File(workDir, "tts_${sl.index}.mp3")
                            tempFiles.add(mp3File)
                            if (EdgeTtsClient.synthesizeToMp3(text, edgeVoiceName, speechRate, mp3File)) {
                                val count = decodeAudioFileToPcmFile(mp3File, pcmFile, 90_000L)
                                try { mp3File.delete() } catch (_: Exception) {}
                                if (count > 0) {
                                    tempFiles.add(pcmFile)
                                    slidePcmFiles[i] = pcmFile
                                    slidePcmLengths[i] = count
                                    gotAudio = true
                                    edgeSuccessCount++
                                }
                            }
                        }
                        if (!gotAudio) {
                            if (tts == null) {
                                val reason = if (useEdge && EdgeTtsClient.lastError.isNotBlank()) " (${EdgeTtsClient.lastError})" else ""
                                onProgress(pct, "Usando voz offline del móvil$reason (${i + 1}/${slides.size})...")
                                val initPair = initSpanishTts(context, if (useEdge) "android:auto" else effectiveVoiceId, speechRate, wantMale, preferOffline = true)
                                tts = initPair?.first
                                androidVoiceLabel = initPair?.second ?: "Español (móvil)"
                            } else {
                                onProgress(pct, "Sintetizando voz offline (${i + 1}/${slides.size})...")
                            }
                            val localTts = tts
                            if (localTts != null) {
                                val wavFile = File(workDir, "tts_${sl.index}.wav")
                                tempFiles.add(wavFile)
                                if (synthesizeSlideToWav(localTts, text, wavFile)) {
                                    val count = convertWavToPcmFile(wavFile, pcmFile)
                                    try { wavFile.delete() } catch (_: Exception) {}
                                    if (count > 0) {
                                        tempFiles.add(pcmFile)
                                        slidePcmFiles[i] = pcmFile
                                        slidePcmLengths[i] = count
                                        androidFallbackCount++
                                    }
                                }
                            }
                        }
                    }
                }
                // Release TTS engine before heavy encoding to free native RAM
                try { tts?.stop(); tts?.shutdown() } catch (_: Exception) {}
                tts = null

                voiceUsedLabel = when {
                    useEdge && edgeSuccessCount > 0 && androidFallbackCount == 0 ->
                        "Voz neuronal: ${friendlyEdgeVoiceLabel(edgeVoiceName)}"
                    useEdge && edgeSuccessCount > 0 ->
                        "Voz neuronal: ${friendlyEdgeVoiceLabel(edgeVoiceName)} (parcial offline: $androidVoiceLabel)"
                    useEdge && androidFallbackCount > 0 -> {
                        val reason = EdgeTtsClient.lastError.ifBlank { "sin red" }
                        "Voz offline móvil: $androidVoiceLabel (respaldo: $reason)"
                    }
                    androidFallbackCount > 0 ->
                        "Voz offline móvil: $androidVoiceLabel"
                    else ->
                        "Sin audio de voz"
                }
            }

            // 2. Compute slide durations (auto from TTS, AI-specified per slide, or fixed total; hard-capped at 5 min)
            val durationsMs = LongArray(slides.size) { i ->
                val sl = slides[i]
                val ttsDurMs = (slidePcmLengths[i] * 1000L) / AUDIO_SAMPLE_RATE
                when {
                    options.respectSlideDurations -> {
                        val aiDur = max(2500L, sl.durationMs)
                        if (ttsDurMs > 0L) max(aiDur, ttsDurMs + 600L) else aiDur
                    }
                    options.autoDuration && ttsDurMs > 0L -> max(3500L, ttsDurMs + 850L)
                    else -> max(3000L, sl.durationMs)
                }
            }
            if (!options.autoDuration && !options.respectSlideDurations && options.targetTotalMs > 0L) {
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
            // Anti-overlap clip: ensure no slide's narration spills into the next slide (especially in 30 s mode)
            for (i in slides.indices) {
                if (slidePcmLengths[i] > 0) {
                    val maxVoiceSamples = (((durationsMs[i] - 320L).coerceAtLeast(1000L)) * AUDIO_SAMPLE_RATE / 1000L).toInt()
                    slidePcmLengths[i] = min(slidePcmLengths[i], maxVoiceSamples)
                }
            }
            val totalDurationSec = max(1.0, totalDurationMs / 1000.0)
            val totalSamples = max(1, (totalDurationSec * AUDIO_SAMPLE_RATE).toInt())

            val slideStartSamples = IntArray(slides.size)
            var cursorS = 0
            val leadInSamples = (AUDIO_SAMPLE_RATE * 250) / 1000
            for (i in slides.indices) {
                slideStartSamples[i] = cursorS + leadInSamples
                cursorS += ((durationsMs[i] * AUDIO_SAMPLE_RATE) / 1000L).toInt()
            }

            // 3. Stream background music straight to disk PCM file bounded to video length (ZERO huge RAM arrays!)
            if (options.musicUri != null) {
                onProgress(38, "Preparando música de fondo en streaming...")
                val mFile = File(workDir, "music.raw")
                tempFiles.add(mFile)
                val maxMusicMs = min(totalDurationMs + 2000L, MAX_TOTAL_DURATION_MS)
                val mCount = decodeAudioUriToPcmFile(context, options.musicUri, mFile, maxMusicMs)
                if (mCount > 0) {
                    musicPcmFile = mFile
                    musicTotalSamples = mCount
                } else {
                    try { mFile.delete() } catch (_: Exception) {}
                }
            }

            val hasVoice = slidePcmLengths.any { it > 0 }
            mixer = StreamingAudioMixer(
                slideStartSamples = slideStartSamples,
                slidePcmFiles = slidePcmFiles,
                slidePcmLengths = slidePcmLengths,
                musicFile = musicPcmFile,
                musicTotalSamples = musicTotalSamples,
                hasVoice = hasVoice,
                totalSamples = totalSamples
            )

            // 4. Dynamic bitrate budget guaranteeing <= 20 MB in WhatsApp mode
            onProgress(44, "Configurando codificador H.264 / AAC...")
            val videoBitrate = if (options.maxSizeBytes > 0L) {
                val budgetBps = ((options.maxSizeBytes * 8L) / max(1L, totalDurationSec.toLong())) - AUDIO_BITRATE
                budgetBps.coerceIn(280_000L, 1_800_000L).toInt()
            } else {
                3_200_000
            }

            // 5. Configure H.264 encoder
            val vFormat = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, width, height).apply {
                setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
                setInteger(MediaFormat.KEY_BIT_RATE, videoBitrate)
                setInteger(MediaFormat.KEY_FRAME_RATE, fps)
                setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2)
            }
            videoCodec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC)
            videoCodec.configure(vFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            videoCodec.start()

            // 6. Configure AAC-LC audio encoder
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
                        outIdx == MediaCodec.INFO_TRY_AGAIN_LATER -> if (!eos) break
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

            val totalVideoFrames = max(1, ((totalDurationMs * fps) / 1000L).toInt())
            val frameCumEndMs = LongArray(slides.size)
            var accMs = 0L
            for (i in slides.indices) {
                accMs += durationsMs[i]
                frameCumEndMs[i] = accMs
            }

            val transFrames = max(1, ((TRANSITION_MS * fps) / 1000L).toInt())
            val audioChunkSamples = 1024
            val audioChunkBuf = ShortArray(audioChunkSamples) // 2 KB total!
            var audioSampleCursor = 0
            var audioEosSent = false
            var slideCursor = 0

            val blendY = ByteArray(width * height)
            val blendU = ByteArray((width / 2) * (height / 2))
            val blendV = ByteArray((width / 2) * (height / 2))
            val blendOut = YuvFrame(blendY, blendU, blendV, width, height)

            // Lazy 2-frame sliding window (NEVER preload all slides!)
            var curLoadedIdx = -1
            var curYuv: YuvFrame? = null
            var nextLoadedIdx = -1
            var nextYuv: YuvFrame? = null

            // Prime AAC format before video frame 0 so muxer starts before first I-frame
            val primeLimit = min(totalSamples, audioChunkSamples * 2)
            while (audioSampleCursor < primeLimit) {
                val aInIdx = audioCodec.dequeueInputBuffer(10_000L)
                if (aInIdx < 0) break
                val buf = audioCodec.getInputBuffer(aInIdx) ?: break
                buf.clear()
                val count = min(audioChunkSamples, min(totalSamples - audioSampleCursor, buf.remaining() / 2))
                mixer.readChunk(audioSampleCursor, audioChunkBuf, count)
                for (k in 0 until count) {
                    val s = audioChunkBuf[k].toInt()
                    buf.put((s and 0xFF).toByte())
                    buf.put(((s shr 8) and 0xFF).toByte())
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

            // 7. Encode interleaved video & audio frames
            var vFrame = 0
            while (vFrame < totalVideoFrames) {
                val ptsMs = (vFrame * 1000L) / fps
                while (slideCursor < slides.size - 1 && ptsMs >= frameCumEndMs[slideCursor]) {
                    slideCursor++
                }

                // Update lazy current frame
                if (curLoadedIdx != slideCursor || curYuv == null) {
                    if (nextLoadedIdx == slideCursor && nextYuv != null) {
                        curYuv = nextYuv
                        curLoadedIdx = slideCursor
                        nextYuv = null
                        nextLoadedIdx = -1
                    } else {
                        curYuv = loadAndScaleToYuv(slides[slideCursor].imageFile, width, height)
                        curLoadedIdx = slideCursor
                    }
                }
                val activeCur = curYuv!!

                val frameEndMs = frameCumEndMs[slideCursor]
                val nextSlideIdx = if (slideCursor < slides.size - 1) slideCursor + 1 else slideCursor
                val framesRemainingInSlide = (((frameEndMs - ptsMs) * fps) / 1000L).toInt()
                val transMode = slides[slideCursor].transition.lowercase(Locale.ROOT)
                val frameData = if (nextSlideIdx != slideCursor && transMode != "cut" && framesRemainingInSlide in 0 until transFrames) {
                    if (nextLoadedIdx != nextSlideIdx || nextYuv == null) {
                        nextYuv = loadAndScaleToYuv(slides[nextSlideIdx].imageFile, width, height)
                        nextLoadedIdx = nextSlideIdx
                    }
                    val alpha = 1f - (framesRemainingInSlide.toFloat() / transFrames.toFloat())
                    when (transMode) {
                        "slide_left" -> slideLeftYuv(activeCur, nextYuv!!, alpha, blendOut)
                        "zoom" -> zoomBlendYuv(activeCur, nextYuv!!, alpha, blendOut)
                        else -> blendYuv(activeCur, nextYuv!!, alpha, blendOut)
                    }
                } else {
                    activeCur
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
                    mixer.readChunk(audioSampleCursor, audioChunkBuf, count)
                    for (k in 0 until count) {
                        val s = audioChunkBuf[k].toInt()
                        buf.put((s and 0xFF).toByte())
                        buf.put(((s shr 8) and 0xFF).toByte())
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
                        mixer.readChunk(audioSampleCursor, audioChunkBuf, count)
                        for (k in 0 until count) {
                            val s = audioChunkBuf[k].toInt()
                            buf.put((s and 0xFF).toByte())
                            buf.put(((s shr 8) and 0xFF).toByte())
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
                sizeBytes = outMp4.length(),
                voiceUsed = voiceUsedLabel
            )
        } catch (t: Throwable) {
            val msg = if (t is OutOfMemoryError) {
                "Memoria insuficiente en el dispositivo. Prueba con calidad Móvil WhatsApp o menos duración."
            } else {
                t.message ?: "Error codificando vídeo MP4."
            }
            return EncodeResult(ok = false, error = msg)
        } finally {
            try { mixer?.close() } catch (_: Exception) {}
            try { tts?.stop(); tts?.shutdown() } catch (_: Exception) {}
            try { videoCodec?.stop(); videoCodec?.release() } catch (_: Exception) {}
            try { audioCodec?.stop(); audioCodec?.release() } catch (_: Exception) {}
            try { if (muxerStarted) muxer?.stop(); muxer?.release() } catch (_: Exception) {}
            tempFiles.forEach { try { if (it.exists()) it.delete() } catch (_: Exception) {} }
        }
    }

    private fun friendlyEdgeVoiceLabel(edgeName: String): String {
        return when (edgeName.trim()) {
            "es-ES-AlvaroNeural" -> "Álvaro (España · hombre)"
            "es-ES-ElviraNeural" -> "Elvira (España · mujer)"
            "es-ES-XimenaNeural" -> "Ximena (España · mujer)"
            "es-MX-JorgeNeural" -> "Jorge (México · hombre)"
            "es-MX-DaliaNeural" -> "Dalia (México · mujer)"
            "es-AR-TomasNeural" -> "Tomás (Argentina · hombre)"
            "es-AR-ElenaNeural" -> "Elena (Argentina · mujer)"
            "es-CO-GonzaloNeural" -> "Gonzalo (Colombia · hombre)"
            "es-CO-SalomeNeural" -> "Salomé (Colombia · mujer)"
            else -> edgeName
        }
    }

    private fun wantMaleFromVoiceId(voiceId: String): Boolean? {
        val low = voiceId.lowercase(Locale.ROOT)
        if (low.contains("alvaro") || low.contains("jorge") || low.contains("tomas") ||
            low.contains("gonzalo") || low.contains("diego") || low.contains("eed") ||
            low.contains("eef") || low.contains("esd") || low.contains("esf") ||
            low.contains("male") || low.contains("hombre")
        ) return true
        if (low.contains("elvira") || low.contains("ximena") || low.contains("dalia") ||
            low.contains("elena") || low.contains("salome") || low.contains("eea") ||
            low.contains("eec") || low.contains("ana") || low.contains("esc") ||
            low.contains("female") || low.contains("mujer")
        ) return false
        return null
    }

    private fun detectAndroidVoiceGender(name: String): String {
        val low = name.lowercase(Locale.ROOT)
        return when {
            low.contains("eed") || low.contains("eef") || low.contains("esd") || low.contains("esf") ||
                low.contains("male") || low.contains("hombre") || low.contains("jorge") ||
                low.contains("alvaro") || low.contains("diego") -> "male"
            low.contains("eea") || low.contains("eec") || low.contains("ana") || low.contains("esc") ||
                low.contains("female") || low.contains("mujer") || low.contains("elvira") ||
                low.contains("elena") -> "female"
            else -> ""
        }
    }

    private fun friendlyAndroidVoiceLabel(v: android.speech.tts.Voice): String {
        val country = when (v.locale?.country?.uppercase(Locale.ROOT)) {
            "ES" -> "España"
            "MX" -> "México"
            "AR" -> "Argentina"
            "CO" -> "Colombia"
            "US" -> "EE. UU."
            else -> v.locale?.displayCountry?.ifBlank { v.locale?.country ?: "" } ?: ""
        }.ifBlank { "Español" }
        val nameLow = v.name.lowercase(Locale.ROOT)
        val genderTag = when {
            nameLow.contains("eed") -> "Hombre 1"
            nameLow.contains("eef") -> "Hombre 2"
            nameLow.contains("eea") -> "Mujer 1"
            nameLow.contains("eec") -> "Mujer 2"
            nameLow.contains("ana") -> "Mujer clásica"
            detectAndroidVoiceGender(v.name) == "male" -> "Hombre"
            detectAndroidVoiceGender(v.name) == "female" -> "Mujer"
            else -> ""
        }
        val qual = if (v.quality >= android.speech.tts.Voice.QUALITY_HIGH) "Alta" else if (v.quality >= android.speech.tts.Voice.QUALITY_NORMAL) "Normal" else "Básica"
        val net = if (v.isNetworkConnectionRequired) "red" else "offline"
        return if (genderTag.isNotEmpty()) {
            "$country · $genderTag ($qual · $net)"
        } else {
            "$country · $qual · $net (${v.name.takeLast(10)})"
        }
    }

    private fun scoreSpanishVoice(
        v: android.speech.tts.Voice,
        wantMale: Boolean? = null,
        preferOffline: Boolean = true
    ): Int {
        val nameLow = v.name.lowercase(Locale.ROOT)
        var score = 0
        if (v.locale != null && v.locale.country.equals("ES", true)) score += 120
        score += v.quality
        if (nameLow.contains("eed") || nameLow.contains("eef") || nameLow.contains("eec") ||
            nameLow.contains("eea") || nameLow.contains("neural") || nameLow.contains("wavenet")
        ) {
            score += 70
        }
        if (preferOffline) {
            if (!v.isNetworkConnectionRequired) score += 160
        } else if (v.isNetworkConnectionRequired) {
            score += 25
        }
        if (wantMale != null) {
            val g = detectAndroidVoiceGender(v.name)
            if ((wantMale && g == "male") || (!wantMale && g == "female")) {
                score += 240
            } else if ((wantMale && g == "female") || (!wantMale && g == "male")) {
                score -= 120
            }
        }
        return score
    }

    private fun openTtsEngine(context: Context, enginePkg: String?): TextToSpeech? {
        val latch = CountDownLatch(1)
        var ok = false
        val listener = TextToSpeech.OnInitListener { status ->
            ok = status == TextToSpeech.SUCCESS
            latch.countDown()
        }
        val engine = try {
            if (enginePkg != null) TextToSpeech(context.applicationContext, listener, enginePkg)
            else TextToSpeech(context.applicationContext, listener)
        } catch (_: Exception) {
            return null
        }
        try {
            latch.await(if (enginePkg != null) 3500L else 5000L, TimeUnit.MILLISECONDS)
        } catch (_: Exception) {}
        if (!ok) {
            try { engine.shutdown() } catch (_: Exception) {}
            return null
        }
        return engine
    }

    private fun initSpanishTts(
        context: Context,
        voiceId: String,
        speechRate: Float = 0.95f,
        wantMale: Boolean? = null,
        preferOffline: Boolean = true
    ): Pair<TextToSpeech, String>? {
        val engine = openTtsEngine(context, "com.google.android.tts")
            ?: openTtsEngine(context, null)
            ?: return null
        var chosenLabel = "Español (móvil)"
        try {
            val es = Locale("es", "ES")
            engine.language = es
            engine.setSpeechRate(speechRate.coerceIn(0.65f, 1.45f))
            var chosenPitch = 1.0f
            val voices = engine.voices
            if (voices != null && voices.isNotEmpty()) {
                val esVoices = voices.filter { v ->
                    v.locale != null && v.locale.language.equals("es", ignoreCase = true)
                }
                val wantedName = if (voiceId.startsWith("android:")) voiceId.removePrefix("android:") else ""
                val effectiveWantMale = wantMale ?: wantMaleFromVoiceId(wantedName)
                val chosen = if (wantedName.isNotEmpty() && wantedName != "auto") {
                    esVoices.firstOrNull { it.name == wantedName }
                        ?: esVoices.maxByOrNull { scoreSpanishVoice(it, effectiveWantMale, preferOffline) }
                } else {
                    esVoices.maxByOrNull { scoreSpanishVoice(it, effectiveWantMale, preferOffline) }
                }
                if (chosen != null) {
                    engine.voice = chosen
                    chosenLabel = friendlyAndroidVoiceLabel(chosen)
                    val g = detectAndroidVoiceGender(chosen.name)
                    if (effectiveWantMale == true && g != "male") {
                        chosenPitch = 0.84f
                    }
                } else if (effectiveWantMale == true) {
                    chosenPitch = 0.84f
                }
            } else if (wantMale == true) {
                chosenPitch = 0.84f
            }
            engine.setPitch(chosenPitch)
        } catch (_: Exception) {}
        return Pair(engine, chosenLabel)
    }

    fun listInstalledSpanishVoices(context: Context): List<Map<String, String>> {
        val initPair = initSpanishTts(context, "android:auto", 0.95f, wantMale = null, preferOffline = true) ?: return emptyList()
        val engine = initPair.first
        return try {
            val voices = engine.voices ?: return emptyList()
            voices
                .filter { it.locale != null && it.locale.language.equals("es", ignoreCase = true) }
                .sortedByDescending { scoreSpanishVoice(it, wantMale = null, preferOffline = true) }
                .take(18)
                .map { v ->
                    mapOf(
                        "id" to "android:${v.name}",
                        "label" to friendlyAndroidVoiceLabel(v)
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

    fun previewVoice(context: Context, voiceId: String, speechRate: Float, sampleText: String): Pair<Boolean, String> {
        stopVoicePreview()
        val rate = speechRate.coerceIn(0.65f, 1.45f)
        val cleanVoice = voiceId.trim().ifBlank { "edge:es-ES-AlvaroNeural" }
        if (cleanVoice == "none") return Pair(false, "Sin voz")

        val isEdge = cleanVoice.startsWith("edge:")
        val wantMale = wantMaleFromVoiceId(cleanVoice)
        if (isEdge) {
            val tmpMp3 = File(context.cacheDir, "voice_preview.mp3")
            val edgeName = cleanVoice.removePrefix("edge:").ifBlank { "es-ES-AlvaroNeural" }
            if (EdgeTtsClient.synthesizeToMp3(sampleText, edgeName, rate, tmpMp3)) {
                val ok = try {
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
                if (ok) return Pair(true, "Voz neuronal: ${friendlyEdgeVoiceLabel(edgeName)}")
            }
        }

        val initPair = initSpanishTts(
            context,
            if (cleanVoice.startsWith("android:")) cleanVoice else "android:auto",
            rate,
            wantMale,
            preferOffline = true
        ) ?: return Pair(false, if (isEdge && EdgeTtsClient.lastError.isNotBlank()) "Error Edge: ${EdgeTtsClient.lastError}" else "TTS no disponible")

        val engine = initPair.first
        val localLabel = initPair.second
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
        val started = engine.speak(sampleText.take(220), TextToSpeech.QUEUE_FLUSH, Bundle(), uttId) == TextToSpeech.SUCCESS
        val usedText = if (isEdge) {
            val reason = EdgeTtsClient.lastError.ifBlank { "sin red" }
            "Voz offline móvil: $localLabel (respaldo: $reason)"
        } else {
            "Voz offline móvil: $localLabel"
        }
        return Pair(started, usedText)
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

    /** Streams a RIFF WAV file directly into a 44.1 kHz mono 16-bit LE raw PCM file. */
    private fun convertWavToPcmFile(wavFile: File, outPcmFile: File): Int {
        var outStream: BufferedOutputStream? = null
        return try {
            val raf = RandomAccessFile(wavFile, "r")
            raf.use { f ->
                val fileLen = f.length()
                if (fileLen < 44L) return 0
                val hdr = ByteArray(12)
                f.readFully(hdr)
                if (hdr[0] != 'R'.code.toByte() || hdr[8] != 'W'.code.toByte()) return 0

                var pos = 12L
                var sampleRate = AUDIO_SAMPLE_RATE
                var channels = 1
                var bitsPerSample = 16
                var dataStart = -1L
                var dataLen = 0L
                val chHdr = ByteArray(8)
                val chBb = ByteBuffer.wrap(chHdr).order(ByteOrder.LITTLE_ENDIAN)

                while (pos + 8L <= fileLen) {
                    f.seek(pos)
                    f.readFully(chHdr)
                    val chunkId = String(chHdr, 0, 4, Charsets.US_ASCII)
                    val chunkSize = chBb.getInt(4).toLong() and 0xFFFFFFFFL
                    val bodyStart = pos + 8L
                    if (chunkId == "fmt " && chunkSize >= 16L && bodyStart + 16L <= fileLen) {
                        val fmt = ByteArray(16)
                        f.readFully(fmt)
                        val fmtBb = ByteBuffer.wrap(fmt).order(ByteOrder.LITTLE_ENDIAN)
                        channels = fmtBb.getShort(2).toInt().coerceAtLeast(1)
                        sampleRate = fmtBb.getInt(4).coerceAtLeast(8000)
                        bitsPerSample = fmtBb.getShort(14).toInt().coerceAtLeast(8)
                    } else if (chunkId == "data") {
                        dataStart = bodyStart
                        dataLen = min(chunkSize, fileLen - bodyStart)
                        break
                    }
                    pos = bodyStart + chunkSize + (chunkSize and 1L)
                }
                if (dataStart < 0L || dataLen <= 0L || bitsPerSample != 16) return 0

                f.seek(dataStart)
                outStream = BufferedOutputStream(FileOutputStream(outPcmFile), 8192)
                val frameBytes = channels * 2
                val totalFrames = (dataLen / frameBytes).toInt()
                val rawChunk = ByteArray(4096 * frameBytes)
                val outByteBuf = ByteArray(8192)
                var outBytePos = 0
                var writtenSamples = 0
                var framesLeft = totalFrames
                val ratio = sampleRate.toDouble() / AUDIO_SAMPLE_RATE.toDouble()
                var srcPos = 0.0
                var prevMono = ShortArray(0)
                var baseFrameIdx = 0

                while (framesLeft > 0) {
                    val toReadFrames = min(framesLeft, 4096)
                    val toReadBytes = toReadFrames * frameBytes
                    f.readFully(rawChunk, 0, toReadBytes)
                    val bb = ByteBuffer.wrap(rawChunk, 0, toReadBytes).order(ByteOrder.LITTLE_ENDIAN)
                    val mono = ShortArray(toReadFrames)
                    for (i in 0 until toReadFrames) {
                        var sum = 0
                        val base = i * frameBytes
                        for (ch in 0 until channels) sum += bb.getShort(base + ch * 2).toInt()
                        mono[i] = (sum / channels).toShort()
                    }
                    val endFrameIdx = baseFrameIdx + toReadFrames
                    while (srcPos < endFrameIdx - 1) {
                        val i0 = srcPos.toInt()
                        val frac = (srcPos - i0).toFloat()
                        val s0 = if (i0 < baseFrameIdx && prevMono.isNotEmpty()) prevMono[prevMono.size - 1].toFloat() else mono[(i0 - baseFrameIdx).coerceIn(0, mono.size - 1)].toFloat()
                        val s1 = mono[(i0 + 1 - baseFrameIdx).coerceIn(0, mono.size - 1)].toFloat()
                        val v = (s0 * (1f - frac) + s1 * frac).toInt().coerceIn(-32767, 32767)
                        outByteBuf[outBytePos++] = (v and 0xFF).toByte()
                        outByteBuf[outBytePos++] = ((v shr 8) and 0xFF).toByte()
                        writtenSamples++
                        if (outBytePos >= outByteBuf.size) {
                            outStream!!.write(outByteBuf, 0, outBytePos)
                            outBytePos = 0
                        }
                        srcPos += ratio
                    }
                    prevMono = mono
                    baseFrameIdx = endFrameIdx
                    framesLeft -= toReadFrames
                }
                if (outBytePos > 0) outStream!!.write(outByteBuf, 0, outBytePos)
                outStream!!.flush()
                writtenSamples
            }
        } catch (_: Throwable) {
            0
        } finally {
            try { outStream?.close() } catch (_: Exception) {}
        }
    }

    private fun decodeAudioFileToPcmFile(file: File, outPcmFile: File, maxMs: Long): Int {
        val extractor = MediaExtractor()
        return try {
            extractor.setDataSource(file.absolutePath)
            decodeExtractorToPcmFile(extractor, outPcmFile, maxMs)
        } catch (_: Throwable) {
            try { extractor.release() } catch (_: Exception) {}
            0
        }
    }

    private fun decodeAudioUriToPcmFile(context: Context, uri: Uri, outPcmFile: File, maxMs: Long): Int {
        val extractor = MediaExtractor()
        return try {
            extractor.setDataSource(context, uri, null)
            decodeExtractorToPcmFile(extractor, outPcmFile, maxMs)
        } catch (_: Throwable) {
            try { extractor.release() } catch (_: Exception) {}
            0
        }
    }

    /** Zero-ArrayList streaming MediaCodec decoder writing 44.1 kHz mono 16-bit LE PCM directly to disk. */
    private fun decodeExtractorToPcmFile(extractor: MediaExtractor, outPcmFile: File, maxMs: Long): Int {
        var codec: MediaCodec? = null
        var outStream: BufferedOutputStream? = null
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
            if (trackIdx < 0 || format == null) return 0
            extractor.selectTrack(trackIdx)
            val mime = format.getString(MediaFormat.KEY_MIME) ?: return 0
            var srcRate = if (format.containsKey(MediaFormat.KEY_SAMPLE_RATE)) format.getInteger(MediaFormat.KEY_SAMPLE_RATE) else AUDIO_SAMPLE_RATE
            var srcChannels = if (format.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) format.getInteger(MediaFormat.KEY_CHANNEL_COUNT) else 1

            codec = MediaCodec.createDecoderByType(mime)
            codec.configure(format, null, null, 0)
            codec.start()

            outStream = BufferedOutputStream(FileOutputStream(outPcmFile), 8192)
            val maxOutSamples = ((maxMs * AUDIO_SAMPLE_RATE) / 1000L).toInt().coerceAtMost(AUDIO_SAMPLE_RATE * 305)
            val outByteBuf = ByteArray(8192)
            var outBytePos = 0
            var writtenSamples = 0
            var srcPos = 0.0
            var baseFrameIdx = 0L
            var lastSampleVal = 0f
            val info = MediaCodec.BufferInfo()
            var inDone = false
            var outDone = false
            var monoChunk = ShortArray(2048)

            while (!outDone && writtenSamples < maxOutSamples) {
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
                    if (of.containsKey(MediaFormat.KEY_SAMPLE_RATE)) srcRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE).coerceAtLeast(8000)
                    if (of.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) srcChannels = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT).coerceAtLeast(1)
                } else if (outIdx >= 0) {
                    val outBuf = codec.getOutputBuffer(outIdx)
                    if (outBuf != null && info.size > 0) {
                        outBuf.position(info.offset)
                        outBuf.limit(info.offset + info.size)
                        val sb = outBuf.order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
                        val ch = srcChannels.coerceAtLeast(1)
                        val frames = sb.remaining() / ch
                        if (frames > 0) {
                            if (monoChunk.size < frames) monoChunk = ShortArray(frames)
                            for (i in 0 until frames) {
                                var sum = 0
                                for (c in 0 until ch) sum += sb.get().toInt()
                                monoChunk[i] = (sum / ch).toShort()
                            }
                            val ratio = srcRate.toDouble() / AUDIO_SAMPLE_RATE.toDouble()
                            val endFrameIdx = baseFrameIdx + frames
                            while (srcPos < endFrameIdx - 1 && writtenSamples < maxOutSamples) {
                                val i0 = srcPos.toLong()
                                val frac = (srcPos - i0.toDouble()).toFloat()
                                val s0 = if (i0 < baseFrameIdx) lastSampleVal else monoChunk[(i0 - baseFrameIdx).toInt().coerceIn(0, frames - 1)].toFloat()
                                val s1 = monoChunk[(i0 + 1 - baseFrameIdx).toInt().coerceIn(0, frames - 1)].toFloat()
                                val v = (s0 * (1f - frac) + s1 * frac).toInt().coerceIn(-32767, 32767)
                                outByteBuf[outBytePos++] = (v and 0xFF).toByte()
                                outByteBuf[outBytePos++] = ((v shr 8) and 0xFF).toByte()
                                writtenSamples++
                                if (outBytePos >= outByteBuf.size) {
                                    outStream.write(outByteBuf, 0, outBytePos)
                                    outBytePos = 0
                                }
                                srcPos += ratio
                            }
                            lastSampleVal = monoChunk[frames - 1].toFloat()
                            baseFrameIdx = endFrameIdx
                        }
                    }
                    codec.releaseOutputBuffer(outIdx, false)
                    if ((info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) outDone = true
                }
            }
            if (outBytePos > 0) outStream.write(outByteBuf, 0, outBytePos)
            outStream.flush()
            writtenSamples
        } catch (_: Throwable) {
            0
        } finally {
            try { outStream?.close() } catch (_: Exception) {}
            try { codec?.stop(); codec?.release() } catch (_: Exception) {}
            try { extractor.release() } catch (_: Exception) {}
        }
    }

    /** Memory-safe row-by-row ARGB -> YUV420 converter (uses only 1 row IntArray instead of width*height). */
    private fun loadAndScaleToYuv(file: File, width: Int, height: Int): YuvFrame {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.absolutePath, bounds)
        var sample = 1
        while (bounds.outWidth > 0 && bounds.outHeight > 0 && bounds.outWidth / (sample * 2) >= width && bounds.outHeight / (sample * 2) >= height) {
            sample *= 2
        }
        val decOpts = BitmapFactory.Options().apply {
            inSampleSize = sample
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val rawBmp = BitmapFactory.decodeFile(file.absolutePath, decOpts)
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        canvas.drawColor(Color.rgb(8, 21, 18))
        if (rawBmp != null) {
            val sc = max(width.toFloat() / rawBmp.width.toFloat(), height.toFloat() / rawBmp.height.toFloat())
            val sw = (width / sc).toInt().coerceIn(1, rawBmp.width)
            val sh = (height / sc).toInt().coerceIn(1, rawBmp.height)
            val sx = (rawBmp.width - sw) / 2
            val sy = (rawBmp.height - sh) / 2
            canvas.drawBitmap(rawBmp, Rect(sx, sy, sx + sw, sy + sh), Rect(0, 0, width, height), null)
            rawBmp.recycle()
        }

        val yPlane = ByteArray(width * height)
        val uvW = width / 2
        val uvH = height / 2
        val uPlane = ByteArray(uvW * uvH)
        val vPlane = ByteArray(uvW * uvH)
        val rowBuf = IntArray(width)

        for (j in 0 until height) {
            bmp.getPixels(rowBuf, 0, width, 0, j, width, 1)
            val yRow = j * width
            val isEvenRow = (j and 1) == 0
            val uvRow = (j shr 1) * uvW
            for (i in 0 until width) {
                val c = rowBuf[i]
                val r = (c shr 16) and 0xFF
                val g = (c shr 8) and 0xFF
                val b = c and 0xFF
                val y = ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
                yPlane[yRow + i] = y.coerceIn(0, 255).toByte()
                if (isEvenRow && (i and 1) == 0) {
                    val u = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
                    val v = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
                    val idx = uvRow + (i shr 1)
                    uPlane[idx] = u.coerceIn(0, 255).toByte()
                    vPlane[idx] = v.coerceIn(0, 255).toByte()
                }
            }
        }
        bmp.recycle()
        return YuvFrame(yPlane, uPlane, vPlane, width, height)
    }

    private fun blendYuv(a: YuvFrame, b: YuvFrame, alpha: Float, out: YuvFrame): YuvFrame {
        val wAlpha = (alpha.coerceIn(0f, 1f) * 256f).toInt()
        val inv = 256 - wAlpha
        val outY = out.y
        val outU = out.u
        val outV = out.v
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
        return out
    }

    private fun slideLeftYuv(a: YuvFrame, b: YuvFrame, alpha: Float, out: YuvFrame): YuvFrame {
        val w = a.width
        val h = a.height
        val shift = ((alpha.coerceIn(0f, 1f) * w).toInt() / 2) * 2
        val splitX = (w - shift).coerceIn(0, w)
        for (row in 0 until h) {
            val rOff = row * w
            if (splitX > 0) System.arraycopy(a.y, rOff + shift, out.y, rOff, splitX)
            if (shift > 0) System.arraycopy(b.y, rOff, out.y, rOff + splitX, shift)
        }
        val uvW = w / 2
        val uvH = h / 2
        val uvShift = shift / 2
        val uvSplit = uvW - uvShift
        for (row in 0 until uvH) {
            val rOff = row * uvW
            if (uvSplit > 0) {
                System.arraycopy(a.u, rOff + uvShift, out.u, rOff, uvSplit)
                System.arraycopy(a.v, rOff + uvShift, out.v, rOff, uvSplit)
            }
            if (uvShift > 0) {
                System.arraycopy(b.u, rOff, out.u, rOff + uvSplit, uvShift)
                System.arraycopy(b.v, rOff, out.v, rOff + uvSplit, uvShift)
            }
        }
        return out
    }

    private fun zoomBlendYuv(a: YuvFrame, b: YuvFrame, alpha: Float, out: YuvFrame): YuvFrame {
        val w = a.width
        val h = a.height
        val clAlpha = alpha.coerceIn(0f, 1f)
        val wAlpha = (clAlpha * 256f).toInt()
        val inv = 256 - wAlpha
        val scale = 1f + clAlpha * 0.08f
        val invScale = 1f / scale
        val cx = w * 0.5f
        val cy = h * 0.5f
        for (row in 0 until h) {
            val sy = (cy + (row - cy) * invScale).toInt().coerceIn(0, h - 1)
            val srcOff = sy * w
            val dstOff = row * w
            for (col in 0 until w) {
                val sx = (cx + (col - cx) * invScale).toInt().coerceIn(0, w - 1)
                val ya = a.y[srcOff + sx].toInt() and 0xFF
                val yb = b.y[dstOff + col].toInt() and 0xFF
                out.y[dstOff + col] = ((ya * inv + yb * wAlpha) shr 8).toByte()
            }
        }
        val uvW = w / 2
        val uvH = h / 2
        val ucx = uvW * 0.5f
        val ucy = uvH * 0.5f
        for (row in 0 until uvH) {
            val sy = (ucy + (row - ucy) * invScale).toInt().coerceIn(0, uvH - 1)
            val srcOff = sy * uvW
            val dstOff = row * uvW
            for (col in 0 until uvW) {
                val sx = (ucx + (col - ucx) * invScale).toInt().coerceIn(0, uvW - 1)
                val ua = a.u[srcOff + sx].toInt() and 0xFF
                val ub = b.u[dstOff + col].toInt() and 0xFF
                val va = a.v[srcOff + sx].toInt() and 0xFF
                val vb = b.v[dstOff + col].toInt() and 0xFF
                out.u[dstOff + col] = ((ua * inv + ub * wAlpha) shr 8).toByte()
                out.v[dstOff + col] = ((va * inv + vb * wAlpha) shr 8).toByte()
            }
        }
        return out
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
