package com.geodata.gps

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.OxygenSaturationRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.TotalCaloriesBurnedRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import org.json.JSONArray
import org.json.JSONObject
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.roundToInt

/**
 * Pure Jetpack Health Connect bridge (zero Capacitor) to read Heart Rate series,
 * Steps, Total/Active Calories, SpO2, Sleep, Resting HR, and HRV synced by wearables.
 */
object HealthConnectBridge {

    val REQUIRED_PERMISSIONS: Set<String> = setOf(
        HealthPermission.getReadPermission(HeartRateRecord::class),
        HealthPermission.getReadPermission(StepsRecord::class),
        HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
        HealthPermission.getReadPermission(OxygenSaturationRecord::class),
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class)
    )

    fun getAvailabilityStatus(context: Context): String {
        return when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> "AVAILABLE"
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "UPDATE_REQUIRED"
            else -> "UNAVAILABLE"
        }
    }

    fun openHealthConnectSettings(context: Context) {
        try {
            val action = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                "android.health.connect.action.HEALTH_HOME_SETTINGS"
            } else {
                HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS
            }
            val intent = Intent(action).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
            context.startActivity(intent)
        } catch (_: Exception) {
            try {
                val fallback = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("market://details?id=com.google.android.apps.healthdata")
                ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                context.startActivity(fallback)
            } catch (_: Exception) {}
        }
    }

    suspend fun readHealthWindowJson(context: Context, startIso: String, endIso: String): String {
        val status = getAvailabilityStatus(context)
        if (status != "AVAILABLE") {
            return JSONObject().apply {
                put("ok", false)
                put("status", status)
                put(
                    "error",
                    if (status == "UPDATE_REQUIRED") {
                        "Actualiza la app Google Health Connect desde Play Store."
                    } else {
                        "Google Health Connect no está disponible en este dispositivo."
                    }
                )
            }.toString()
        }

        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        val hasCorePermission = granted.any { it in REQUIRED_PERMISSIONS }
        if (!hasCorePermission) {
            return JSONObject().apply {
                put("ok", false)
                put("needsPermissions", true)
                put("error", "Faltan permisos de lectura de Google Health Connect.")
            }.toString()
        }

        val start = runCatching { Instant.parse(startIso) }.getOrElse { Instant.now().minusSeconds(10800) }
        val end = runCatching { Instant.parse(endIso) }.getOrElse { Instant.now() }
        val range = TimeRangeFilter.between(start, if (end.isAfter(start)) end else start.plusSeconds(60))

        val hrSamplesJson = JSONArray()
        val hrValues = mutableListOf<Int>()

        // 1. Heart Rate time-series (pulsaciones)
        if (HealthPermission.getReadPermission(HeartRateRecord::class) in granted) {
            runCatching {
                val resp = client.readRecords(
                    ReadRecordsRequest(
                        recordType = HeartRateRecord::class,
                        timeRangeFilter = range
                    )
                )
                val flat = resp.records
                    .flatMap { it.samples }
                    .sortedBy { it.time }

                for (s in flat) {
                    val bpm = s.beatsPerMinute.toInt()
                    if (bpm in 25..245) {
                        hrValues.add(bpm)
                        hrSamplesJson.put(
                            JSONObject().apply {
                                put("time", s.time.toString())
                                put("hr", bpm)
                            }
                        )
                    }
                }
            }
        }

        // 2. Steps & Calories (deduplicated aggregate via Health Connect)
        var totalSteps: Long? = null
        var totalKcal: Int? = null
        val metrics = mutableSetOf<androidx.health.connect.client.aggregate.AggregateMetric<*>>()
        if (HealthPermission.getReadPermission(StepsRecord::class) in granted) {
            metrics.add(StepsRecord.COUNT_TOTAL)
        }
        if (HealthPermission.getReadPermission(TotalCaloriesBurnedRecord::class) in granted) {
            metrics.add(TotalCaloriesBurnedRecord.ENERGY_TOTAL)
        }
        if (HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class) in granted) {
            metrics.add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
        }

        if (metrics.isNotEmpty()) {
            runCatching {
                val agg = client.aggregate(
                    AggregateRequest(
                        metrics = metrics,
                        timeRangeFilter = range
                    )
                )
                agg[StepsRecord.COUNT_TOTAL]?.let { if (it > 0L) totalSteps = it }
                val activeKcal = agg[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories
                val totalBurnedKcal = agg[TotalCaloriesBurnedRecord.ENERGY_TOTAL]?.inKilocalories
                val chosenKcal = when {
                    activeKcal != null && activeKcal > 1.0 -> activeKcal
                    totalBurnedKcal != null && totalBurnedKcal > 1.0 -> totalBurnedKcal
                    else -> null
                }
                if (chosenKcal != null) {
                    totalKcal = chosenKcal.roundToInt()
                }
            }
        }

        // 3. Oxygen Saturation (SpO2, optional)
        var avgSpo2: Int? = null
        if (HealthPermission.getReadPermission(OxygenSaturationRecord::class) in granted) {
            runCatching {
                val resp = client.readRecords(
                    ReadRecordsRequest(
                        recordType = OxygenSaturationRecord::class,
                        timeRangeFilter = range
                    )
                )
                val vals = resp.records.map { it.percentage.value }.filter { it in 70.0..100.0 }
                if (vals.isNotEmpty()) {
                    avgSpo2 = vals.average().roundToInt()
                }
            }
        }

        val summary = JSONObject().apply {
            put("source", "Google Health Connect")
            if (hrValues.isNotEmpty()) {
                put("avgHr", hrValues.average().roundToInt())
                put("maxHr", hrValues.max())
                put("minHr", hrValues.min())
            }
            if (totalSteps != null) put("steps", totalSteps)
            if (totalKcal != null) put("calories", totalKcal)
            if (avgSpo2 != null) put("spo2", avgSpo2)
        }

        return JSONObject().apply {
            put("ok", true)
            put("samples", hrSamplesJson)
            put("summary", summary)
        }.toString()
    }

    suspend fun readDailyRecoveryJson(context: Context, daysBack: Int = 30): String {
        val status = getAvailabilityStatus(context)
        if (status != "AVAILABLE") {
            return JSONObject().apply {
                put("ok", false)
                put("status", status)
                put(
                    "error",
                    if (status == "UPDATE_REQUIRED") {
                        "Actualiza la app Google Health Connect desde Play Store."
                    } else {
                        "Google Health Connect no está disponible en este dispositivo."
                    }
                )
            }.toString()
        }

        val client = HealthConnectClient.getOrCreate(context)
        val granted = client.permissionController.getGrantedPermissions()
        val sleepPerm = HealthPermission.getReadPermission(SleepSessionRecord::class)
        val rhrPerm = HealthPermission.getReadPermission(RestingHeartRateRecord::class)
        val hrvPerm = HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class)

        if (sleepPerm !in granted && rhrPerm !in granted && hrvPerm !in granted) {
            return JSONObject().apply {
                put("ok", false)
                put("needsPermissions", true)
                put("error", "Faltan permisos de sueño, FC en reposo o HRV en Google Health Connect.")
            }.toString()
        }

        val clampedDays = daysBack.coerceIn(1, 60)
        val zoneId = ZoneId.systemDefault()
        val endInstant = Instant.now()
        val startInstant = LocalDate.now(zoneId).minusDays((clampedDays - 1).toLong()).atStartOfDay(zoneId).toInstant()
        val range = TimeRangeFilter.between(startInstant, endInstant)

        val sleepHoursMap = mutableMapOf<String, Double>()
        val sleepDeepMinMap = mutableMapOf<String, Long>()
        val sleepRemMinMap = mutableMapOf<String, Long>()
        val rhrMap = mutableMapOf<String, MutableList<Long>>()
        val hrvMap = mutableMapOf<String, MutableList<Double>>()

        if (sleepPerm in granted) {
            runCatching {
                val resp = client.readRecords(
                    ReadRecordsRequest(
                        recordType = SleepSessionRecord::class,
                        timeRangeFilter = range
                    )
                )
                for (rec in resp.records) {
                    val dateKey = rec.endTime.atZone(zoneId).toLocalDate().toString()
                    val durMin = Duration.between(rec.startTime, rec.endTime).toMinutes().coerceAtLeast(0L)
                    if (durMin in 15L..1080L) {
                        sleepHoursMap[dateKey] = (sleepHoursMap[dateKey] ?: 0.0) + (durMin / 60.0)
                    }
                    var deepMin = 0L
                    var remMin = 0L
                    for (st in rec.stages) {
                        val sMin = Duration.between(st.startTime, st.endTime).toMinutes().coerceAtLeast(0L)
                        if (st.stage == SleepSessionRecord.STAGE_TYPE_DEEP) deepMin += sMin
                        else if (st.stage == SleepSessionRecord.STAGE_TYPE_REM) remMin += sMin
                    }
                    if (deepMin > 0L) sleepDeepMinMap[dateKey] = (sleepDeepMinMap[dateKey] ?: 0L) + deepMin
                    if (remMin > 0L) sleepRemMinMap[dateKey] = (sleepRemMinMap[dateKey] ?: 0L) + remMin
                }
            }
        }

        if (rhrPerm in granted) {
            runCatching {
                val resp = client.readRecords(
                    ReadRecordsRequest(
                        recordType = RestingHeartRateRecord::class,
                        timeRangeFilter = range
                    )
                )
                for (rec in resp.records) {
                    val bpm = rec.beatsPerMinute
                    if (bpm in 32L..120L) {
                        val dateKey = rec.time.atZone(zoneId).toLocalDate().toString()
                        rhrMap.getOrPut(dateKey) { mutableListOf() }.add(bpm)
                    }
                }
            }
        }

        if (hrvPerm in granted) {
            runCatching {
                val resp = client.readRecords(
                    ReadRecordsRequest(
                        recordType = HeartRateVariabilityRmssdRecord::class,
                        timeRangeFilter = range
                    )
                )
                for (rec in resp.records) {
                    val ms = rec.heartRateVariabilityMillis
                    if (ms in 5.0..260.0) {
                        val dateKey = rec.time.atZone(zoneId).toLocalDate().toString()
                        hrvMap.getOrPut(dateKey) { mutableListOf() }.add(ms)
                    }
                }
            }
        }

        val allDates = (sleepHoursMap.keys + rhrMap.keys + hrvMap.keys).sorted()
        val daysArr = JSONArray()
        for (dateKey in allDates) {
            val obj = JSONObject().apply {
                put("date", dateKey)
                put("source", "Google Health Connect")
                sleepHoursMap[dateKey]?.let { put("sleepHours", (it * 10.0).roundToInt() / 10.0) }
                sleepDeepMinMap[dateKey]?.let { put("sleepDeepMin", it) }
                sleepRemMinMap[dateKey]?.let { put("sleepRemMin", it) }
                rhrMap[dateKey]?.takeIf { it.isNotEmpty() }?.let { put("restingHr", it.average().roundToInt()) }
                hrvMap[dateKey]?.takeIf { it.isNotEmpty() }?.let { put("hrvMs", (it.average() * 10.0).roundToInt() / 10.0) }
            }
            daysArr.put(obj)
        }

        return JSONObject().apply {
            put("ok", true)
            put("days", daysArr)
            put("grantedSleep", sleepPerm in granted)
            put("grantedRestingHr", rhrPerm in granted)
            put("grantedHrv", hrvPerm in granted)
        }.toString()
    }
}
