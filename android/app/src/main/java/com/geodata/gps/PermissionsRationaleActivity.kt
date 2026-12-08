package com.geodata.gps

import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * Required by Android 13 / 14+ Google Health Connect to display a clear privacy & usage
 * rationale for reading Heart Rate, Steps, Calories, and SpO2.
 */
class PermissionsRationaleActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val pad = (24 * resources.displayMetrics.density).toInt()
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(pad, pad, pad, pad)
        }

        val title = TextView(this).apply {
            text = "geoData GPS · Datos de Google Health Connect"
            textSize = 20f
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        }

        val body = TextView(this).apply {
            text = "\ngeoData GPS solicita acceso de SOLO LECTURA a tus datos de Google Health Connect:\n\n" +
                "• Pulsaciones (frecuencia cardíaca): para sincronizar tu pulso con el trazado GPS, mostrar la gráfica de pulso y zonas Z1–Z5, y exportarlo en tus archivos GPX (<gpxtpx:hr>).\n" +
                "• Pasos y calorías quemadas: para incorporarlos al resumen estadístico de tu recorrido.\n" +
                "• Saturación de oxígeno (SpO₂): opcional, para mostrarla en el resumen de la ruta.\n\n" +
                "Privacidad 100 % local:\n" +
                "Tus datos de salud nunca se envían a ningún servidor externo ni se comparten con terceros. Se almacenan únicamente en tu propio dispositivo junto a tus rutas GPX."
            textSize = 15f
            setLineSpacing(4f, 1.15f)
        }

        val closeBtn = Button(this).apply {
            text = "Entendido"
            setOnClickListener { finish() }
        }

        container.addView(title)
        container.addView(body)
        container.addView(closeBtn)

        val scroll = ScrollView(this).apply { addView(container) }
        setContentView(scroll)
    }
}
