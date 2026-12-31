package com.geodata.gps

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Collections
import java.util.Date
import java.util.Locale

/**
 * Native Android Foreground Location Service (FOREGROUND_SERVICE_LOCATION).
 * Keeps GPS recording and/or Background Chronology alive reliably all day with the screen off,
 * supporting continuous tracking, ultra-low-power sleep fixes (1/5/10 min), and parallel Chronology checks.
 */
class GpsRecordingService : Service() {

    companion object {
        const val ACTION_START = "com.geodata.gps.ACTION_START"
        const val ACTION_PAUSE = "com.geodata.gps.ACTION_PAUSE"
        const val ACTION_STOP = "com.geodata.gps.ACTION_STOP"
        const val EXTRA_SAMPLE_MODE = "sample_mode"

        const val ACTION_CHRONO_START = "com.geodata.gps.ACTION_CHRONO_START"
        const val ACTION_CHRONO_STOP = "com.geodata.gps.ACTION_CHRONO_STOP"
        const val EXTRA_CHRONO_INTERVAL_MIN = "chrono_interval_min"
        const val EXTRA_CHRONO_NIGHT_OVERRIDE_KEY = "chrono_night_override_key"

        private const val CHRONO_PREFS = "geodata_chrono_buffer"
        private const val CHRONO_KEY = "points_json"

        private const val CHANNEL_ID = "geodata_gps_recording"
        private const val NOTIFICATION_ID = 4101

        data class RecordedFix(
            val lat: Double,
            val lon: Double,
            val ele: Double,
            val time: Long,
            val speed: Double,
            val accuracy: Float,
            val sleepFix: Boolean
        )

        @Volatile
        var onLivePoint: ((RecordedFix) -> Unit)? = null

        @Volatile
        var onLiveChronoPoint: ((RecordedFix) -> Unit)? = null

        @Volatile
        var onSleepStateChanged: ((Boolean, Long) -> Unit)? = null

        private val bufferedFixes: MutableList<RecordedFix> =
            Collections.synchronizedList(mutableListOf())

        private val chronoLock = Any()
        private val recBufferLock = Any()
        private const val REC_BUFFER_FILE = "rec_buffer.ndjson"

        fun appendRecFixToDisk(context: Context, fix: RecordedFix) {
            synchronized(recBufferLock) {
                try {
                    val file = java.io.File(context.filesDir, REC_BUFFER_FILE)
                    val line = JSONObject().apply {
                        put("lat", fix.lat)
                        put("lon", fix.lon)
                        put("ele", fix.ele)
                        put("time", fix.time)
                        put("speed", fix.speed)
                        put("accuracy", fix.accuracy.toDouble())
                        put("sleepFix", fix.sleepFix)
                    }.toString() + "\n"
                    java.io.FileOutputStream(file, true).use { it.write(line.toByteArray(Charsets.UTF_8)) }
                } catch (_: Exception) {}
            }
        }

        private fun loadAndClearRecFixesFromDisk(context: Context): List<RecordedFix> {
            synchronized(recBufferLock) {
                val out = mutableListOf<RecordedFix>()
                try {
                    val file = java.io.File(context.filesDir, REC_BUFFER_FILE)
                    if (!file.exists()) return out
                    file.forEachLine(Charsets.UTF_8) { rawLine ->
                        val line = rawLine.trim()
                        if (line.isNotEmpty()) {
                            try {
                                val obj = JSONObject(line)
                                out.add(
                                    RecordedFix(
                                        lat = obj.getDouble("lat"),
                                        lon = obj.getDouble("lon"),
                                        ele = obj.optDouble("ele", 0.0),
                                        time = obj.optLong("time", System.currentTimeMillis()),
                                        speed = obj.optDouble("speed", 0.0),
                                        accuracy = obj.optDouble("accuracy", 0.0).toFloat(),
                                        sleepFix = obj.optBoolean("sleepFix", false)
                                    )
                                )
                            } catch (_: Exception) {}
                        }
                    }
                    file.delete()
                } catch (_: Exception) {}
                return out
            }
        }

        fun drainBufferAsJson(context: Context? = null): String {
            val copy = mutableListOf<RecordedFix>()
            if (context != null) {
                copy.addAll(loadAndClearRecFixesFromDisk(context))
            }
            synchronized(bufferedFixes) {
                if (copy.isEmpty()) {
                    copy.addAll(bufferedFixes)
                }
                bufferedFixes.clear()
            }
            val arr = JSONArray()
            for (p in copy) {
                arr.put(
                    JSONObject().apply {
                        put("lat", p.lat)
                        put("lon", p.lon)
                        put("ele", p.ele)
                        put("time", p.time)
                        put("speed", p.speed)
                        put("accuracy", p.accuracy.toDouble())
                        put("sleepFix", p.sleepFix)
                    }
                )
            }
            return arr.toString()
        }

        fun appendChronoFixToPrefs(context: Context, fix: RecordedFix) {
            synchronized(chronoLock) {
                val prefs = context.getSharedPreferences(CHRONO_PREFS, Context.MODE_PRIVATE)
                val arr = try {
                    JSONArray(prefs.getString(CHRONO_KEY, "[]") ?: "[]")
                } catch (_: Exception) {
                    JSONArray()
                }
                arr.put(
                    JSONObject().apply {
                        put("lat", fix.lat)
                        put("lon", fix.lon)
                        put("ele", fix.ele)
                        put("time", fix.time)
                        put("accuracy", fix.accuracy.toDouble())
                    }
                )
                val trimmed = if (arr.length() > 3000) {
                    val out = JSONArray()
                    for (i in (arr.length() - 3000) until arr.length()) {
                        out.put(arr.get(i))
                    }
                    out
                } else {
                    arr
                }
                prefs.edit().putString(CHRONO_KEY, trimmed.toString()).apply()
            }
        }

        fun drainChronoBufferAsJson(context: Context): String {
            synchronized(chronoLock) {
                val prefs = context.getSharedPreferences(CHRONO_PREFS, Context.MODE_PRIVATE)
                val raw = prefs.getString(CHRONO_KEY, "[]") ?: "[]"
                prefs.edit().remove(CHRONO_KEY).apply()
                return raw
            }
        }
    }

    private lateinit var locationManager: LocationManager
    private val handler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null

    private var isTrackRecordingActive: Boolean = false
    private var currentMode: String = "adaptive"
    private var isPaused: Boolean = false
    private var pointCount: Int = 0
    private var lastGpsProviderFixMs: Long = 0L
    private var lastEmittedContinuousTimeMs: Long = 0L
    private var sleepWakeRunnable: Runnable? = null
    private var singleFixTimeoutRunnable: Runnable? = null
    private var sleepGpsEscalationRunnable: Runnable? = null
    private var activeSingleFixListener: LocationListener? = null

    private var isChronologyActive: Boolean = false
    private var chronoIntervalMin: Int = 15
    private var chronoNightOverrideKey: String = ""
    private var chronoPointCount: Int = 0
    private var chronoWakeRunnable: Runnable? = null
    private var chronoFixTimeoutRunnable: Runnable? = null
    private var chronoGpsEscalationRunnable: Runnable? = null
    private var activeChronoFixListener: LocationListener? = null

    private fun findBestFreshCachedLocation(maxAgeMs: Long, maxAccuracyMeters: Float): Location? {
        if (!hasLocationPermission()) return null
        val now = System.currentTimeMillis()
        val providers = listOf(
            LocationManager.NETWORK_PROVIDER,
            LocationManager.PASSIVE_PROVIDER,
            LocationManager.GPS_PROVIDER
        )
        return try {
            providers.mapNotNull { prov ->
                try { locationManager.getLastKnownLocation(prov) } catch (_: SecurityException) { null }
            }.filter { loc ->
                val age = now - loc.time
                age in 0..maxAgeMs && loc.accuracy <= maxAccuracyMeters
            }.minWithOrNull(compareBy<Location> { it.accuracy }.thenByDescending { it.time })
        } catch (_: Exception) {
            null
        }
    }

    private val continuousListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            if (!isTrackRecordingActive || isPaused) return
            val nowMs = System.currentTimeMillis()
            val isGps = location.provider == LocationManager.GPS_PROVIDER
            if (isGps) {
                if (location.hasAccuracy() && location.accuracy > 45f) return
                lastGpsProviderFixMs = nowMs
            } else {
                if (lastGpsProviderFixMs > 0L && (nowMs - lastGpsProviderFixMs) < 25_000L) return
                if (location.hasAccuracy() && location.accuracy > 25f) return
                val fixAgeMs = nowMs - location.time
                if (location.time > 0L && (fixAgeMs > 10_000L || fixAgeMs < -5_000L)) return
            }
            emitLocation(location, isSleepFix = false)
        }

        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
        override fun onProviderEnabled(provider: String) {}
        override fun onProviderDisabled(provider: String) {}
    }

    override fun onCreate() {
        super.onCreate()
        locationManager = getSystemService(Context.LOCATION_SERVICE) as LocationManager
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                isTrackRecordingActive = false
                isPaused = false
                stopTrackLocationRequests()
                if (!isChronologyActive) {
                    releaseWakeLock()
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                    return START_NOT_STICKY
                }
                updateNotification(modeLabelText())
                return START_STICKY
            }
            ACTION_PAUSE -> {
                if (isTrackRecordingActive) {
                    isPaused = true
                    stopTrackLocationRequests()
                    if (!isChronologyActive) releaseWakeLock()
                    updateNotification(modeLabelText())
                }
                return START_STICKY
            }
            ACTION_CHRONO_START -> {
                isChronologyActive = true
                chronoIntervalMin = (intent.getIntExtra(EXTRA_CHRONO_INTERVAL_MIN, 15)).coerceIn(1, 180)
                chronoNightOverrideKey = intent.getStringExtra(EXTRA_CHRONO_NIGHT_OVERRIDE_KEY) ?: ""
                startForegroundCompat(buildNotification(modeLabelText()))
                scheduleNextChronologyCycle(immediate = true)
                return START_STICKY
            }
            ACTION_CHRONO_STOP -> {
                isChronologyActive = false
                chronoNightOverrideKey = ""
                stopChronoRequests()
                if (!isTrackRecordingActive) {
                    releaseWakeLock()
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    stopSelf()
                    return START_NOT_STICKY
                }
                updateNotification(modeLabelText())
                return START_STICKY
            }
            else -> {
                isTrackRecordingActive = true
                currentMode = intent?.getStringExtra(EXTRA_SAMPLE_MODE) ?: currentMode
                isPaused = false
                startForegroundCompat(buildNotification(modeLabelText()))
                configureLocationMode()
                return START_STICKY
            }
        }
    }

    override fun onDestroy() {
        stopTrackLocationRequests()
        stopChronoRequests()
        releaseWakeLock()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun sleepIntervalMs(mode: String): Long = when (mode) {
        "sleep1m" -> 60_000L
        "sleep5m" -> 5 * 60_000L
        "sleep10m" -> 10 * 60_000L
        else -> 0L
    }

    private fun modeLabelText(): String {
        val parts = mutableListOf<String>()
        if (isTrackRecordingActive) {
            if (isPaused) {
                parts.add("Grabación en pausa ($pointCount pts)")
            } else {
                val sleepMs = sleepIntervalMs(currentMode)
                if (sleepMs > 0) {
                    parts.add("Ahorro ${sleepMs / 60_000L}m ($pointCount pts)")
                } else {
                    parts.add("Grabando GPS ($pointCount pts)")
                }
            }
        }
        if (isChronologyActive) {
            val nightPause = !canChronoSampleAt(System.currentTimeMillis())
            if (nightPause) {
                parts.add("Cronología en reposo (22–08h)")
            } else {
                parts.add("Cronología ahorro ${chronoIntervalMin}m ($chronoPointCount pts)")
            }
        }
        return if (parts.isEmpty()) "geoData GPS activo" else parts.joinToString(" · ")
    }

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    }

    private fun stopTrackLocationRequests() {
        try {
            locationManager.removeUpdates(continuousListener)
        } catch (_: Exception) {}
        activeSingleFixListener?.let {
            try {
                locationManager.removeUpdates(it)
            } catch (_: Exception) {}
            activeSingleFixListener = null
        }
        sleepWakeRunnable?.let { handler.removeCallbacks(it) }
        sleepWakeRunnable = null
        singleFixTimeoutRunnable?.let { handler.removeCallbacks(it) }
        singleFixTimeoutRunnable = null
        sleepGpsEscalationRunnable?.let { handler.removeCallbacks(it) }
        sleepGpsEscalationRunnable = null
    }

    private fun stopChronoRequests() {
        activeChronoFixListener?.let {
            try {
                locationManager.removeUpdates(it)
            } catch (_: Exception) {}
            activeChronoFixListener = null
        }
        chronoWakeRunnable?.let { handler.removeCallbacks(it) }
        chronoWakeRunnable = null
        chronoFixTimeoutRunnable?.let { handler.removeCallbacks(it) }
        chronoFixTimeoutRunnable = null
        chronoGpsEscalationRunnable?.let { handler.removeCallbacks(it) }
        chronoGpsEscalationRunnable = null
    }

    private fun configureLocationMode() {
        stopTrackLocationRequests()
        if (!isTrackRecordingActive || !hasLocationPermission()) return

        val sleepMs = sleepIntervalMs(currentMode)
        if (sleepMs > 0L) {
            captureOneSleepFix(sleepMs)
        } else {
            acquirePartialWakeLock(12 * 3600 * 1000L)
            onSleepStateChanged?.invoke(false, 0L)
            try {
                if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                    locationManager.requestLocationUpdates(
                        LocationManager.GPS_PROVIDER,
                        1000L,
                        0f,
                        continuousListener,
                        Looper.getMainLooper()
                    )
                }
                if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                    locationManager.requestLocationUpdates(
                        LocationManager.NETWORK_PROVIDER,
                        4000L,
                        5f,
                        continuousListener,
                        Looper.getMainLooper()
                    )
                }
            } catch (_: SecurityException) {}
        }
    }

    private fun captureOneSleepFix(intervalMs: Long) {
        if (!isTrackRecordingActive || isPaused || !hasLocationPermission()) return
        val approxAccThreshold = if (intervalMs >= 300_000L) 110f else 65f
        val cachedFresh = findBestFreshCachedLocation(15_000L, approxAccThreshold)
        if (cachedFresh != null) {
            emitLocation(cachedFresh, isSleepFix = true)
            if (isTrackRecordingActive && !isPaused) {
                val nextWakeAt = System.currentTimeMillis() + intervalMs
                onSleepStateChanged?.invoke(true, nextWakeAt)
                updateNotification(modeLabelText())
                val nextRun = Runnable { captureOneSleepFix(intervalMs) }
                sleepWakeRunnable = nextRun
                handler.postDelayed(nextRun, intervalMs)
            }
            return
        }

        onSleepStateChanged?.invoke(false, 0L)
        acquirePartialWakeLock(16_000L)
        updateNotification("Obteniendo ubicación (Ahorro máx.) · $pointCount pts")

        var finished = false
        var bestNetworkLoc: Location? = null
        val finishCycle: (Location?) -> Unit = { loc ->
            if (!finished) {
                finished = true
                activeSingleFixListener?.let {
                    try { locationManager.removeUpdates(it) } catch (_: Exception) {}
                    activeSingleFixListener = null
                }
                singleFixTimeoutRunnable?.let { handler.removeCallbacks(it) }
                singleFixTimeoutRunnable = null
                sleepGpsEscalationRunnable?.let { handler.removeCallbacks(it) }
                sleepGpsEscalationRunnable = null

                if (loc != null && isTrackRecordingActive && !isPaused) {
                    emitLocation(loc, isSleepFix = true)
                }
                if (!isTrackRecordingActive || sleepIntervalMs(currentMode) > 0L || isPaused) {
                    releaseWakeLock()
                }

                if (isTrackRecordingActive && !isPaused) {
                    val nextWakeAt = System.currentTimeMillis() + intervalMs
                    onSleepStateChanged?.invoke(true, nextWakeAt)
                    updateNotification(modeLabelText())
                    val nextRun = Runnable { captureOneSleepFix(intervalMs) }
                    sleepWakeRunnable = nextRun
                    handler.postDelayed(nextRun, intervalMs)
                }
            }
        }

        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                if (location.provider == LocationManager.NETWORK_PROVIDER || location.provider == LocationManager.PASSIVE_PROVIDER) {
                    if (bestNetworkLoc == null || location.accuracy < bestNetworkLoc!!.accuracy) {
                        bestNetworkLoc = location
                    }
                }
                if (location.accuracy <= approxAccThreshold) {
                    finishCycle(location)
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        activeSingleFixListener = listener

        var netRequested = false
        try {
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    500L,
                    0f,
                    listener,
                    Looper.getMainLooper()
                )
                netRequested = true
            }
            if (locationManager.isProviderEnabled(LocationManager.PASSIVE_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.PASSIVE_PROVIDER,
                    500L,
                    0f,
                    listener,
                    Looper.getMainLooper()
                )
            }
        } catch (_: SecurityException) {
            finishCycle(null)
            return
        }

        val startGpsIfNeeded = {
            if (!finished) {
                val netOk = bestNetworkLoc
                if (netOk != null && netOk.accuracy <= (approxAccThreshold * 1.4f)) {
                    finishCycle(netOk)
                } else {
                    var gpsStarted = false
                    try {
                        if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                            locationManager.requestLocationUpdates(
                                LocationManager.GPS_PROVIDER,
                                500L,
                                0f,
                                listener,
                                Looper.getMainLooper()
                            )
                            gpsStarted = true
                        }
                    } catch (_: SecurityException) {}
                    if (!gpsStarted && !netRequested) {
                        finishCycle(bestNetworkLoc)
                    }
                }
            }
        }

        if (!netRequested) {
            startGpsIfNeeded()
        } else {
            val escRun = Runnable { startGpsIfNeeded() }
            sleepGpsEscalationRunnable = escRun
            handler.postDelayed(escRun, 2_500L)
        }

        val timeout = Runnable {
            val fallback = bestNetworkLoc ?: findBestFreshCachedLocation(300_000L, 500f)
            finishCycle(fallback)
        }
        singleFixTimeoutRunnable = timeout
        handler.postDelayed(timeout, 13_000L)
    }

    private fun dateKeyForMillis(ts: Long): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        return fmt.format(Date(ts))
    }

    private fun isNightHour(ts: Long): Boolean {
        val cal = Calendar.getInstance().apply { timeInMillis = ts }
        val h = cal.get(Calendar.HOUR_OF_DAY)
        return h >= 22 || h < 8
    }

    private fun nightKeyForMillis(ts: Long): String {
        val cal = Calendar.getInstance().apply { timeInMillis = ts }
        val h = cal.get(Calendar.HOUR_OF_DAY)
        return if (h >= 22) {
            dateKeyForMillis(ts)
        } else if (h < 8) {
            dateKeyForMillis(ts - 12L * 3600_000L)
        } else {
            ""
        }
    }

    private fun canChronoSampleAt(ts: Long): Boolean {
        if (!isNightHour(ts)) return true
        return chronoNightOverrideKey.isNotEmpty() && chronoNightOverrideKey == nightKeyForMillis(ts)
    }

    private fun msUntilMorning0800(ts: Long): Long {
        val cal = Calendar.getInstance().apply { timeInMillis = ts }
        val h = cal.get(Calendar.HOUR_OF_DAY)
        if (h >= 22) {
            cal.add(Calendar.DAY_OF_MONTH, 1)
        }
        cal.set(Calendar.HOUR_OF_DAY, 8)
        cal.set(Calendar.MINUTE, 0)
        cal.set(Calendar.SECOND, 2)
        cal.set(Calendar.MILLISECOND, 0)
        return (cal.timeInMillis - ts).coerceAtLeast(60_000L)
    }

    private fun scheduleNextChronologyCycle(immediate: Boolean = false) {
        stopChronoRequests()
        if (!isChronologyActive) return
        val intervalMs = chronoIntervalMin.toLong() * 60_000L
        if (immediate) {
            captureOneChronologyFix()
        } else {
            val now = System.currentTimeMillis()
            val delayMs = if (!canChronoSampleAt(now)) {
                minOf(intervalMs, msUntilMorning0800(now))
            } else {
                intervalMs
            }
            val nextRun = Runnable { captureOneChronologyFix() }
            chronoWakeRunnable = nextRun
            handler.postDelayed(nextRun, delayMs)
        }
    }

    private fun captureOneChronologyFix() {
        if (!isChronologyActive) return
        val now = System.currentTimeMillis()
        if (!canChronoSampleAt(now)) {
            updateNotification(modeLabelText())
            scheduleNextChronologyCycle(immediate = false)
            return
        }
        if (!hasLocationPermission()) {
            scheduleNextChronologyCycle(immediate = false)
            return
        }

        // Ultra-low-power step 1: reuse fresh cached / passive / network location without waking radios
        val maxCacheAgeMs = (chronoIntervalMin.toLong() * 20_000L).coerceIn(60_000L, 180_000L)
        val cachedFresh = findBestFreshCachedLocation(maxCacheAgeMs, 250f)
        if (cachedFresh != null) {
            emitChronoLocation(cachedFresh)
            updateNotification(modeLabelText())
            scheduleNextChronologyCycle(immediate = false)
            return
        }

        val needTempLock = !(isTrackRecordingActive && !isPaused && sleepIntervalMs(currentMode) == 0L)
        if (needTempLock) acquirePartialWakeLock(14_000L)

        var finished = false
        var bestPassiveOrNet: Location? = null
        val finishCycle: (Location?) -> Unit = { loc ->
            if (!finished) {
                finished = true
                activeChronoFixListener?.let {
                    try { locationManager.removeUpdates(it) } catch (_: Exception) {}
                    activeChronoFixListener = null
                }
                chronoFixTimeoutRunnable?.let { handler.removeCallbacks(it) }
                chronoFixTimeoutRunnable = null
                chronoGpsEscalationRunnable?.let { handler.removeCallbacks(it) }
                chronoGpsEscalationRunnable = null

                if (loc != null && isChronologyActive) {
                    emitChronoLocation(loc)
                }
                if (needTempLock) releaseWakeLock()
                if (isChronologyActive) {
                    updateNotification(modeLabelText())
                    scheduleNextChronologyCycle(immediate = false)
                }
            }
        }

        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                if (bestPassiveOrNet == null || location.accuracy < bestPassiveOrNet!!.accuracy) {
                    bestPassiveOrNet = location
                }
                if (location.accuracy <= 300f) {
                    finishCycle(location)
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        activeChronoFixListener = listener

        var netOrPassiveRequested = false
        try {
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 500L, 0f, listener, Looper.getMainLooper())
                netOrPassiveRequested = true
            }
            if (locationManager.isProviderEnabled(LocationManager.PASSIVE_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.PASSIVE_PROVIDER, 500L, 0f, listener, Looper.getMainLooper())
            }
        } catch (_: SecurityException) {
            finishCycle(null)
            return
        }

        val escalateToGps = {
            if (!finished) {
                val cachedFallback = bestPassiveOrNet ?: findBestFreshCachedLocation(600_000L, 500f)
                if (cachedFallback != null) {
                    finishCycle(cachedFallback)
                } else {
                    var gpsStarted = false
                    try {
                        if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                            locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 500L, 0f, listener, Looper.getMainLooper())
                            gpsStarted = true
                        }
                    } catch (_: SecurityException) {}
                    if (!gpsStarted) {
                        finishCycle(null)
                    } else {
                        val finalTimeout = Runnable {
                            val fallback = bestPassiveOrNet ?: findBestFreshCachedLocation(Long.MAX_VALUE / 2, 1000f)
                            finishCycle(fallback)
                        }
                        chronoFixTimeoutRunnable = finalTimeout
                        handler.postDelayed(finalTimeout, 6_500L)
                    }
                }
            }
        }

        if (!netOrPassiveRequested) {
            escalateToGps()
        } else {
            val netTimeout = Runnable { escalateToGps() }
            chronoGpsEscalationRunnable = netTimeout
            handler.postDelayed(netTimeout, 5_500L)
        }
    }

    private fun emitChronoLocation(location: Location) {
        val fix = RecordedFix(
            lat = location.latitude,
            lon = location.longitude,
            ele = if (location.hasAltitude()) location.altitude else 5.0,
            time = if (location.time > 0L) location.time else System.currentTimeMillis(),
            speed = if (location.hasSpeed()) location.speed.toDouble() else 0.0,
            accuracy = location.accuracy,
            sleepFix = true
        )
        chronoPointCount += 1
        val cb = onLiveChronoPoint
        if (cb != null) {
            cb.invoke(fix)
        } else {
            appendChronoFixToPrefs(applicationContext, fix)
        }
    }

    private fun emitLocation(location: Location, isSleepFix: Boolean) {
        val fixTime = if (location.time > 0L) location.time else System.currentTimeMillis()
        if (!isSleepFix && lastEmittedContinuousTimeMs > 0L && fixTime <= lastEmittedContinuousTimeMs) {
            return
        }
        if (!isSleepFix) {
            lastEmittedContinuousTimeMs = fixTime
        }
        val fix = RecordedFix(
            lat = location.latitude,
            lon = location.longitude,
            ele = if (location.hasAltitude()) location.altitude else 5.0,
            time = fixTime,
            speed = if (location.hasSpeed()) location.speed.toDouble() else -1.0,
            accuracy = location.accuracy,
            sleepFix = isSleepFix
        )
        pointCount += 1
        val cb = onLivePoint
        if (cb != null) {
            cb.invoke(fix)
        } else {
            bufferedFixes.add(fix)
            if (bufferedFixes.size > 15_000) bufferedFixes.removeAt(0)
            appendRecFixToDisk(applicationContext, fix)
        }
        if (pointCount % 5 == 0 || isSleepFix) {
            updateNotification(modeLabelText())
        }
    }

    private fun acquirePartialWakeLock(timeoutMs: Long) {
        releaseWakeLock()
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "geoData:GpsRecordingLock").apply {
                setReferenceCounted(false)
                acquire(timeoutMs)
            }
        } catch (_: Exception) {}
    }

    private fun releaseWakeLock() {
        try {
            wakeLock?.let { if (it.isHeld) it.release() }
        } catch (_: Exception) {}
        wakeLock = null
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Grabación GPS geoData",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Mantiene activa la grabación GPS y cronología en segundo plano"
            }
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(text: String): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            this,
            0,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val title = when {
            isTrackRecordingActive && isChronologyActive -> "geoData GPS · Ruta + Cronología"
            isChronologyActive -> "geoData · Cronología activa"
            else -> "geoData GPS · Grabando ruta"
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pi)
            .build()
    }

    private fun updateNotification(text: String) {
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTIFICATION_ID, buildNotification(text))
        } catch (_: Exception) {}
    }

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }
}
