package com.geodata.gps

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.BluetoothSocket
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Native Android Bluetooth Heart Rate bridge (BLE GATT + Legacy Classic Bluetooth SPP).
 * Works directly inside Android WebView where Web Bluetooth is unavailable,
 * supporting modern BLE sensors (0x180D/0x2A37) as well as older watches and chest straps
 * (Polar, Garmin, Suunto, Wahoo, Decathlon, Mi Band, Amazfit, Polar WearLink+, Zephyr HxM).
 */
object BluetoothHrBridge {

    private val UUID_HR_SERVICE = UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb")
    private val UUID_HR_MEASUREMENT = UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb")
    private val UUID_BATTERY_SERVICE = UUID.fromString("0000180f-0000-1000-8000-00805f9b34fb")
    private val UUID_BATTERY_LEVEL = UUID.fromString("00002a19-0000-1000-8000-00805f9b34fb")
    private val UUID_CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
    private val UUID_SPP = UUID.fromString("00001101-0000-1000-8000-00805f9b34fb")

    private val mainHandler = Handler(Looper.getMainLooper())
    private var activeGatt: BluetoothGatt? = null
    private var activeSocket: BluetoothSocket? = null
    private var activeThread: Thread? = null
    private var activeDeviceName: String = ""
    @Volatile
    private var activeBatteryPct: Int = -1
    @Volatile
    private var connected: Boolean = false

    fun hasScanPermissions(context: Context): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun getAdapter(context: Context): BluetoothAdapter? {
        val mgr = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return mgr?.adapter
    }

    fun isAvailable(context: Context): Boolean {
        return getAdapter(context) != null
    }

    @SuppressLint("MissingPermission")
    fun scanDevices(
        context: Context,
        includeLegacy: Boolean,
        onComplete: (String) -> Unit
    ) {
        val adapter = getAdapter(context)
        if (adapter == null) {
            onComplete(JSONObject().apply {
                put("ok", false)
                put("error", "Este dispositivo no tiene hardware Bluetooth.")
                put("devices", JSONArray())
            }.toString())
            return
        }
        if (!adapter.isEnabled) {
            onComplete(JSONObject().apply {
                put("ok", false)
                put("error", "Activa el Bluetooth en tu teléfono y vuelve a intentarlo.")
                put("devices", JSONArray())
            }.toString())
            return
        }
        if (!hasScanPermissions(context)) {
            onComplete(JSONObject().apply {
                put("ok", false)
                put("needsPermission", true)
                put("error", "Concede los permisos de Dispositivos cercanos (Bluetooth) para buscar sensores.")
                put("devices", JSONArray())
            }.toString())
            return
        }

        val found = ConcurrentHashMap<String, JSONObject>()

        // 1. Immediately add already-paired/bonded devices (includes legacy Classic BT & dual watches/straps)
        try {
            adapter.bondedDevices?.forEach { dev ->
                val addr = dev.address ?: return@forEach
                val name = dev.name?.takeIf { it.isNotBlank() } ?: "Dispositivo BT (${addr.takeLast(5)})"
                val proto = when (dev.type) {
                    BluetoothDevice.DEVICE_TYPE_CLASSIC -> "BT Clásico (emparejado)"
                    BluetoothDevice.DEVICE_TYPE_DUAL -> "BLE + BT Clásico"
                    BluetoothDevice.DEVICE_TYPE_LE -> "BLE (emparejado)"
                    else -> "Bluetooth (emparejado)"
                }
                if (includeLegacy || dev.type != BluetoothDevice.DEVICE_TYPE_CLASSIC) {
                    found[addr] = JSONObject().apply {
                        put("id", addr)
                        put("name", name)
                        put("protocol", proto)
                        put("bonded", true)
                        put("deviceType", dev.type)
                    }
                }
            }
        } catch (_: Exception) {}

        // 2. Run a 3.5-second BLE scan to pick up active BLE heart-rate straps & watches nearby
        val scanner = try {
            adapter.bluetoothLeScanner
        } catch (_: Exception) {
            null
        }

        if (scanner == null) {
            val arr = JSONArray()
            found.values.forEach { arr.put(it) }
            onComplete(JSONObject().apply {
                put("ok", true)
                put("devices", arr)
            }.toString())
            return
        }

        val scanCb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                try {
                    val dev = result.device ?: return
                    val addr = dev.address ?: return
                    val rawName = result.scanRecord?.deviceName ?: dev.name
                    val hasHrUuid = result.scanRecord?.serviceUuids?.any { it.uuid == UUID_HR_SERVICE } == true
                    if (!includeLegacy && !hasHrUuid && rawName.isNullOrBlank()) return
                    if (rawName.isNullOrBlank() && !hasHrUuid) return

                    val displayName = rawName?.takeIf { it.isNotBlank() } ?: "Sensor BLE (${addr.takeLast(5)})"
                    val proto = if (hasHrUuid) "BLE FC (0x180D)" else "BLE cercano"
                    if (!found.containsKey(addr) || hasHrUuid) {
                        found[addr] = JSONObject().apply {
                            put("id", addr)
                            put("name", displayName)
                            put("protocol", proto)
                            put("bonded", dev.bondState == BluetoothDevice.BOND_BONDED)
                            put("deviceType", dev.type)
                            put("rssi", result.rssi)
                        }
                    }
                } catch (_: Exception) {}
            }
        }

        try {
            val settings = ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
                .build()
            scanner.startScan(null, settings, scanCb)
        } catch (_: Exception) {
            val arr = JSONArray()
            found.values.forEach { arr.put(it) }
            onComplete(JSONObject().apply {
                put("ok", true)
                put("devices", arr)
            }.toString())
            return
        }

        mainHandler.postDelayed({
            try {
                scanner.stopScan(scanCb)
            } catch (_: Exception) {}
            // Sort: 0x180D HR devices first, then bonded, then by name
            val sorted = found.values.sortedWith(
                compareByDescending<JSONObject> { it.optString("protocol").contains("0x180D") }
                    .thenByDescending { it.optBoolean("bonded", false) }
                    .thenBy { it.optString("name").lowercase() }
            )
            val arr = JSONArray()
            sorted.forEach { arr.put(it) }
            onComplete(JSONObject().apply {
                put("ok", true)
                put("devices", arr)
            }.toString())
        }, 3500L)
    }

    @SuppressLint("MissingPermission")
    fun connect(
        context: Context,
        address: String,
        onBpm: (Int, Int) -> Unit,
        onDisconnected: (String) -> Unit,
        onResult: (String) -> Unit
    ) {
        disconnect()
        val adapter = getAdapter(context)
        if (adapter == null || !adapter.isEnabled) {
            onResult(JSONObject().apply {
                put("ok", false)
                put("error", "Bluetooth desactivado.")
            }.toString())
            return
        }
        if (!hasScanPermissions(context)) {
            onResult(JSONObject().apply {
                put("ok", false)
                put("error", "Faltan permisos de Bluetooth.")
            }.toString())
            return
        }

        val device = try {
            adapter.getRemoteDevice(address)
        } catch (e: Exception) {
            onResult(JSONObject().apply {
                put("ok", false)
                put("error", "Dirección Bluetooth no válida.")
            }.toString())
            return
        }

        val devName = try {
            device.name?.takeIf { it.isNotBlank() } ?: "Sensor Bluetooth"
        } catch (_: Exception) {
            "Sensor Bluetooth"
        }
        activeDeviceName = devName
        activeBatteryPct = -1

        // Pure Classic Bluetooth (old Polar WearLink+ BT / Zephyr HxM / BT 2.1 watches)
        if (device.type == BluetoothDevice.DEVICE_TYPE_CLASSIC) {
            connectClassicSpp(device, devName, onBpm, onDisconnected, onResult)
            return
        }

        var resultDelivered = false
        val deliverOnce: (JSONObject) -> Unit = { payload ->
            if (!resultDelivered) {
                resultDelivered = true
                onResult(payload.toString())
            }
        }

        val gattCallback = object : BluetoothGattCallback() {
            override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    connected = true
                    try {
                        gatt.discoverServices()
                    } catch (e: Exception) {
                        deliverOnce(JSONObject().apply {
                            put("ok", false)
                            put("error", "Error descubriendo servicios: ${e.message}")
                        })
                    }
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    val wasConn = connected
                    connected = false
                    try { gatt.close() } catch (_: Exception) {}
                    if (activeGatt == gatt) activeGatt = null
                    if (!resultDelivered) {
                        deliverOnce(JSONObject().apply {
                            put("ok", false)
                            put("error", "No se pudo conectar con «$devName» (estado $status).")
                        })
                    } else if (wasConn) {
                        onDisconnected(devName)
                    }
                }
            }

            override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    deliverOnce(JSONObject().apply {
                        put("ok", false)
                        put("error", "Error al leer servicios GATT de «$devName».")
                    })
                    return
                }

                // Read battery level asynchronously if present
                try {
                    val battChar = gatt.getService(UUID_BATTERY_SERVICE)?.getCharacteristic(UUID_BATTERY_LEVEL)
                    if (battChar != null) gatt.readCharacteristic(battChar)
                } catch (_: Exception) {}

                var hrChar: BluetoothGattCharacteristic? = gatt.getService(UUID_HR_SERVICE)?.getCharacteristic(UUID_HR_MEASUREMENT)
                var protoLabel = "BLE FC (0x180D)"
                var useLegacy = false

                // Fallback search for legacy/proprietary watches & chest straps
                if (hrChar == null) {
                    for (svc in gatt.services) {
                        for (ch in svc.characteristics) {
                            val u = ch.uuid.toString().lowercase()
                            if (u.contains("2a37") || u.contains("2ad2") || u.contains("2acd") || u.contains("2ace") || u.contains("6e400003")) {
                                hrChar = ch
                                useLegacy = !u.contains("2a37")
                                protoLabel = "BLE Legacy"
                                break
                            }
                        }
                        if (hrChar != null) break
                    }
                }

                if (hrChar == null) {
                    if (device.type == BluetoothDevice.DEVICE_TYPE_DUAL) {
                        try { gatt.disconnect(); gatt.close() } catch (_: Exception) {}
                        activeGatt = null
                        connected = false
                        connectClassicSpp(device, devName, onBpm, onDisconnected, onResult)
                        return
                    }
                    try { gatt.disconnect(); gatt.close() } catch (_: Exception) {}
                    activeGatt = null
                    connected = false
                    deliverOnce(JSONObject().apply {
                        put("ok", false)
                        put("error", "«$devName» no expone servicio de pulso BLE (0x180D). Activa «Compartir FC / Broadcast HR» en el reloj o cinta.")
                    })
                    return
                }

                try {
                    gatt.setCharacteristicNotification(hrChar, true)
                    val cccd = hrChar.getDescriptor(UUID_CCCD)
                    if (cccd != null) {
                        val enableVal = if ((hrChar.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0) {
                            BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        } else {
                            BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                        }
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            gatt.writeDescriptor(cccd, enableVal)
                        } else {
                            @Suppress("DEPRECATION")
                            cccd.value = enableVal
                            @Suppress("DEPRECATION")
                            gatt.writeDescriptor(cccd)
                        }
                    }
                } catch (_: Exception) {}

                deliverOnce(JSONObject().apply {
                    put("ok", true)
                    put("name", devName)
                    put("id", address)
                    put("protocol", protoLabel)
                    if (activeBatteryPct >= 0) put("batteryPct", activeBatteryPct)
                })
            }

            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicRead(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                status: Int
            ) {
                if (status == BluetoothGatt.GATT_SUCCESS && characteristic.uuid == UUID_BATTERY_LEVEL) {
                    @Suppress("DEPRECATION")
                    val bytes = characteristic.value
                    if (bytes != null && bytes.isNotEmpty()) {
                        val pct = bytes[0].toInt() and 0xFF
                        if (pct in 0..100) activeBatteryPct = pct
                    }
                }
            }

            override fun onCharacteristicRead(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray,
                status: Int
            ) {
                if (status == BluetoothGatt.GATT_SUCCESS && characteristic.uuid == UUID_BATTERY_LEVEL && value.isNotEmpty()) {
                    val pct = value[0].toInt() and 0xFF
                    if (pct in 0..100) activeBatteryPct = pct
                }
            }

            @Deprecated("Deprecated in API 33")
            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic
            ) {
                @Suppress("DEPRECATION")
                val bytes = characteristic.value ?: return
                val bpm = parseBpmBytes(bytes, characteristic.uuid != UUID_HR_MEASUREMENT)
                if (bpm in 30..240) onBpm(bpm, activeBatteryPct)
            }

            override fun onCharacteristicChanged(
                gatt: BluetoothGatt,
                characteristic: BluetoothGattCharacteristic,
                value: ByteArray
            ) {
                val bpm = parseBpmBytes(value, characteristic.uuid != UUID_HR_MEASUREMENT)
                if (bpm in 30..240) onBpm(bpm, activeBatteryPct)
            }
        }

        try {
            activeGatt = device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE)
        } catch (e: Exception) {
            deliverOnce(JSONObject().apply {
                put("ok", false)
                put("error", "Error conectando BLE: ${e.message}")
            })
        }
    }

    @SuppressLint("MissingPermission")
    private fun connectClassicSpp(
        device: BluetoothDevice,
        devName: String,
        onBpm: (Int, Int) -> Unit,
        onDisconnected: (String) -> Unit,
        onResult: (String) -> Unit
    ) {
        val t = Thread {
            var socket: BluetoothSocket? = null
            try {
                socket = try {
                    device.createRfcommSocketToServiceRecord(UUID_SPP)
                } catch (_: Exception) {
                    device.createInsecureRfcommSocketToServiceRecord(UUID_SPP)
                }
                socket.connect()
                activeSocket = socket
                connected = true
                onResult(JSONObject().apply {
                    put("ok", true)
                    put("name", devName)
                    put("id", device.address)
                    put("protocol", "BT Clásico SPP")
                }.toString())

                val input = socket.inputStream
                val tmp = ByteArray(64)
                val ring = ArrayList<Int>(128)
                while (connected && activeSocket == socket) {
                    val n = input.read(tmp)
                    if (n <= 0) break
                    for (i in 0 until n) {
                        ring.add(tmp[i].toInt() and 0xFF)
                        if (ring.size > 128) ring.removeAt(0)
                    }
                    // Polar WearLink+ BT frame (0xFE, len, 255-len, seq, status, HR)
                    val fe = ring.indexOf(0xFE)
                    if (fe >= 0 && ring.size >= fe + 6) {
                        val len = ring[fe + 1]
                        if (len in 6..16 && ring[fe + 2] == (255 - len)) {
                            val hr = ring[fe + 5]
                            if (hr in 35..230) onBpm(hr, -1)
                            repeat((fe + len).coerceAtMost(ring.size)) { ring.removeAt(0) }
                            continue
                        }
                    }
                    // Zephyr HxM frame (0x02, 0x26, ..., HR at offset 12)
                    val stx = ring.indexOf(0x02)
                    if (stx >= 0 && ring.size >= stx + 14 && ring[stx + 1] == 0x26) {
                        val hr = ring[stx + 12]
                        if (hr in 35..230) onBpm(hr, -1)
                        repeat((stx + 14).coerceAtMost(ring.size)) { ring.removeAt(0) }
                        continue
                    }
                    // Fallback ASCII text packet
                    val bpm = parseBpmBytes(tmp.copyOf(n), true)
                    if (bpm in 35..230) onBpm(bpm, -1)
                }
            } catch (e: Exception) {
                if (!connected) {
                    onResult(JSONObject().apply {
                        put("ok", false)
                        put("error", "No se pudo conectar por BT Clásico con «$devName»: ${e.message}")
                    }.toString())
                }
            } finally {
                val wasConn = connected
                connected = false
                try { socket?.close() } catch (_: Exception) {}
                if (activeSocket == socket) activeSocket = null
                if (wasConn) onDisconnected(devName)
            }
        }
        activeThread = t
        t.start()
    }

    private fun parseBpmBytes(bytes: ByteArray, allowTextFallback: Boolean): Int {
        if (bytes.isEmpty()) return -1
        if (bytes.size == 1) {
            val v = bytes[0].toInt() and 0xFF
            return if (v in 30..240) v else -1
        }
        val flags = bytes[0].toInt() and 0xFF
        val is16Bit = (flags and 0x01) != 0
        val std = if (is16Bit && bytes.size >= 3) {
            (bytes[1].toInt() and 0xFF) or ((bytes[2].toInt() and 0xFF) shl 8)
        } else {
            bytes[1].toInt() and 0xFF
        }
        if (!allowTextFallback) return std
        if (std in 35..230) return std
        return try {
            val txt = String(bytes, StandardCharsets.UTF_8)
            val m = Regex("(?:HR|BPM|FC)[^0-9]{0,4}(\\d{2,3})", RegexOption.IGNORE_CASE).find(txt)
                ?: Regex("\\b(1?\\d{2}|2[0-3]\\d)\\b").find(txt)
            m?.groupValues?.getOrNull(1)?.toIntOrNull() ?: -1
        } catch (_: Exception) {
            -1
        }
    }

    @SuppressLint("MissingPermission")
    fun disconnect() {
        connected = false
        try { activeGatt?.disconnect() } catch (_: Exception) {}
        try { activeGatt?.close() } catch (_: Exception) {}
        activeGatt = null
        try { activeSocket?.close() } catch (_: Exception) {}
        activeSocket = null
        try { activeThread?.interrupt() } catch (_: Exception) {}
        activeThread = null
        activeBatteryPct = -1
    }
}
