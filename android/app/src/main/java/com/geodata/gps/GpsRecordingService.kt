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
import java.util.Collections

/**
 * Native Android Foreground Location Service (FOREGROUND_SERVICE_LOCATION).
 * Keeps GPS recording alive reliably all day with the screen off, supporting both
 * continuous tracking and ultra-low-power hardware GPS disconnect cycles (1 / 5 / 10 min).
 */
class GpsRecordingService : Service() {

    companion object {
        const val ACTION_START = "com.geodata.gps.ACTION_START"
        const val ACTION_PAUSE = "com.geodata.gps.ACTION_PAUSE"
        const val ACTION_STOP = "com.geodata.gps.ACTION_STOP"
        const val EXTRA_SAMPLE_MODE = "sample_mode"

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
        var onSleepStateChanged: ((Boolean, Long) -> Unit)? = null

        private val bufferedFixes: MutableList<RecordedFix> =
            Collections.synchronizedList(mutableListOf())

        fun drainBufferAsJson(): String {
            val copy = mutableListOf<RecordedFix>()
            synchronized(bufferedFixes) {
                copy.addAll(bufferedFixes)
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
    }

    private lateinit var locationManager: LocationManager
    private val handler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null

    private var currentMode: String = "adaptive"
    private var isPaused: Boolean = false
    private var pointCount: Int = 0
    private var sleepWakeRunnable: Runnable? = null
    private var singleFixTimeoutRunnable: Runnable? = null
    private var activeSingleFixListener: LocationListener? = null

    private val continuousListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            if (!isPaused) emitLocation(location, isSleepFix = false)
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
                stopAllLocationRequests()
                releaseWakeLock()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_PAUSE -> {
                isPaused = true
                stopAllLocationRequests()
                releaseWakeLock()
                updateNotification("Grabación en pausa (GPS apagado) · $pointCount pts")
                return START_STICKY
            }
            else -> {
                currentMode = intent?.getStringExtra(EXTRA_SAMPLE_MODE) ?: currentMode
                isPaused = false
                startForegroundCompat(buildNotification(modeLabelText()))
                configureLocationMode()
                return START_STICKY
            }
        }
    }

    override fun onDestroy() {
        stopAllLocationRequests()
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
        val sleepMs = sleepIntervalMs(currentMode)
        return if (sleepMs > 0) {
            "Ahorro máx. cada ${sleepMs / 60_000L} min (GPS OFF entre lecturas) · $pointCount pts"
        } else {
            "Grabando ruta GPS ($currentMode) · $pointCount pts"
        }
    }

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    }

    private fun stopAllLocationRequests() {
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
    }

    private fun configureLocationMode() {
        stopAllLocationRequests()
        if (!hasLocationPermission()) return

        val sleepMs = sleepIntervalMs(currentMode)
        if (sleepMs > 0L) {
            // Ultra-low-power cycle: acquire single GPS fix, immediately disconnect GPS chip, sleep until next interval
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
        if (isPaused || !hasLocationPermission()) return
        onSleepStateChanged?.invoke(false, 0L)
        // Brief 25s wake lock just to obtain the GPS fix, then release so CPU & GPS chip sleep
        acquirePartialWakeLock(25_000L)
        updateNotification("Obteniendo lectura GPS (Ahorro máx.) · $pointCount pts")

        var finished = false
        val finishCycle: (Location?) -> Unit = { loc ->
            if (!finished) {
                finished = true
                activeSingleFixListener?.let {
                    try { locationManager.removeUpdates(it) } catch (_: Exception) {}
                    activeSingleFixListener = null
                }
                singleFixTimeoutRunnable?.let { handler.removeCallbacks(it) }
                singleFixTimeoutRunnable = null

                if (loc != null && !isPaused) {
                    emitLocation(loc, isSleepFix = true)
                }
                releaseWakeLock()

                if (!isPaused) {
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
                if (location.accuracy <= 65f) {
                    finishCycle(location)
                }
            }
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        activeSingleFixListener = listener

        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    500L,
                    0f,
                    listener,
                    Looper.getMainLooper()
                )
            } else if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    500L,
                    0f,
                    listener,
                    Looper.getMainLooper()
                )
            } else {
                finishCycle(null)
                return
            }
        } catch (_: SecurityException) {
            finishCycle(null)
            return
        }

        val timeout = Runnable {
            val fallback = try {
                locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER)
                    ?: locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)
            } catch (_: SecurityException) {
                null
            }
            finishCycle(fallback)
        }
        singleFixTimeoutRunnable = timeout
        handler.postDelayed(timeout, 18_000L)
    }

    private fun emitLocation(location: Location, isSleepFix: Boolean) {
        val fix = RecordedFix(
            lat = location.latitude,
            lon = location.longitude,
            ele = if (location.hasAltitude()) location.altitude else 5.0,
            time = if (location.time > 0L) location.time else System.currentTimeMillis(),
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
                description = "Mantiene activa la grabación GPS de rutas en segundo plano"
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
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("geoData GPS · Grabando ruta")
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
