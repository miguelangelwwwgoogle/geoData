## Novedades en v2.5.6 (Corrección al quitar o eliminar puntos de la lista de POIs)
- **Desmarcar / quitar POIs en la lista** (`chkPoiSelectAll`, `.poi-vis-chk`): desactiva `poiZoneLiveSync` al desmarcar para que los puntos quitados no vuelvan a aparecer al mover o hacer zoom en el mapa.
- **Eliminar POIs de Biblioteca / agrupados** (`deleteLibraryPoiById`, `deleteSinglePoiSilent`): elimina también todas las referencias vinculadas en rutas (`userPoisByRoute`, `userRoutes.pois` y `deletedPoiIds`) y los sub-elementos agrupados (`relatedItems`) para que no reaparezcan en la lista.

## Novedades en v2.5.5 (Ajuste de tamaño de «Filtro dinámico» en Visualización)
- **Visualización**: ajustado el tamaño del texto y checkbox de **«Filtro dinámico»** (`10.5 px`) para igualarlo al resto de controles de la misma fila (`Tipo` y `🎛 Filtros`).

## Novedades en v2.5.4 (Barra POI en una sola línea en Visualización)
- **Visualización (Experto y Simple)**: `☑ Todos` y `🎯 POI ruta activa` quedan compactados en la misma línea encima de los selectores de POI, sin saltos de línea ni desbordamientos en móvil.

## Novedades en v2.5.3 (Eliminación definitiva de saltos GPS de red/caché en grabación)
- **Servicio GPS nativo (`GpsRecordingService`)**: bloquea los puntos de `NETWORK_PROVIDER` (antenas/Wi‑Fi con saltos de 100–1000+ m) siempre que el GPS satelital haya emitido en los últimos 25 s, descarta fijaciones antiguas o fuera de orden temporal y exige precisión `<= 25 m` en red.
- **Filtro de velocidad real en grabación (`pushRecordedPoint` / `isSpuriousGpsJump`)**: usa velocidad máxima lógica por actividad (`senderismo`: 25 km/h, `correr`: 35 km/h, `bici`: 85 km/h), verifica siempre la velocidad implícita por distancia aunque el sensor indique velocidad baja, y rechaza puntos desordenados en el tiempo o frente al último punto guardado.
- **Poda en tiempo real (`pruneRecentRecordingSpikes`)**: elimina también rebotes laterales o ida/vuelta grandes (`> 120 m`, sin tope superior) y saltos con marca temporal no monótona.

## Novedades en v2.5.2 (Reorganización de pestaña Visualización + Selector Todos/ninguno POI + Modo Simple por defecto)
- **Visualización (Experto y Simple)**: el bloque de **Rutas** sube justo debajo del buscador de Ruta/POI y del botón `↺ POI`, con el botón **`↺ Rutas`** más grande justo debajo de `↺ POI`.
- **Controles encima de los selectores de POI**: nueva barra con **`Todos / ninguno`** (con estado parcial) y **`🎯 Solo POI ruta activa`** justo encima de las categorías de POI.
- **Modo Simple**: al entrar por primera vez en modo Simple se marcan por defecto únicamente los POIs de **ℹ️ Información** y **🏰 Historia**.

## Novedades en v2.5.1 (Carpetas listas para subir a la IA sin `.zip` + Selector simplificado PPT/Cartel/Vídeo + Carpeta PDF para IA)
- **Sin archivos `.zip`**: tanto desde **✨ Multimedia IA** como desde **📄 Diario PDF**, todos los materiales físicos se guardan ahora **sueltos y planos en una única carpeta** (`<diario>/<fecha_ruta>/ia-ppt/`, `ia-cartel/`, `ia-video/` o `ia-pdf/`), sin subcarpetas ni descompresión: `00_INSTRUCCIONES_IA.txt`, `01_CONTENIDOS_Y_COMENTARIOS.md`, `02_DOSSIER_VISUAL.html`, `mapa_ruta.jpg`, `perfil_altitud.png` y `foto_01..NN.jpg`.
- **Pestaña «✨ Multimedia IA» simplificada**: solo eliges el tipo (**📊 PPT**, **🖼 Cartel** o **🎬 Vídeo**) y pulsas **«📁 Guardar Carpeta para IA»** o **«🤖 Guardar Carpeta y Abrir IA»**.
- **Pestaña «📄 Diario PDF»**: añadido el botón **«📁 Preparar Carpeta PDF para IA»** para guardar todos los archivos sueltos y pedirle a tu IA un PDF descargable.
- **Guía clara paso a paso en pantalla** con la ruta exacta de la carpeta para entrar, pulsar **Seleccionar todo** y subir todo el contenido a la IA (más botón **📤 Compartir archivos** para envío múltiple desde Android).

## Novedades en v2.5.0 (Eliminada generación local de vídeo + Nuevo preparador de Paquetes Multimedia IA `.zip` para PPT, Cartel y Vídeo)
- **Eliminada por completo la generación local de vídeo**: retirados el codificador Android `MediaCodec`, el cliente TTS online (`EdgeTtsClient`), `okhttp3`, la grabación web `MediaRecorder`, el selector de voces/música MP3 y el flujo local de vídeo. La APK queda mucho más ligera y sin problemas de memoria ni voces robóticas.
- **Nueva pestaña «✨ Multimedia IA» en el Diario de Ruta**:
  - Reutiliza exactamente la misma selección de **contenidos y comentarios** que el Diario PDF (`Mapa / inicio`, `Perfil altitud`, `Índice / línea`, `Paradas / POIs`, `Fotos`, `Comentarios` individuales, `Salud/esfuerzo` y `Hoja de giros`, además del ámbito de recorridos).
  - Permite elegir el **formato que quieres que genere la IA**: **📊 PPT** (`.pptx` descargable), **🖼 Cartel** (`.png`/`.pdf` descargable) o **🎬 Vídeo** (`.mp4` descargable), junto con la **duración objetivo** (`Automática` o `30 s`–`5 min`, para PPT/Vídeo), **nivel de detalle** (`Resumen` / `Normal` / `Detallado`) e **instrucciones adicionales**.
  - **Paquete `.zip` con todos los materiales físicos incluidos** para adjuntar directamente a la IA:
    - **`fotos/*.jpg`**: todas las fotografías reales de la ruta (POIs, comentarios multimedia adjuntos/inline y galería cercana `≤ 150 m`), sin fotos ajenas ni duplicados.
    - **`mapa_ruta.jpg`** y **`perfil_altitud.png`** (si están marcados).
    - **`01_CONTENIDOS_Y_COMENTARIOS.md`** con todos los comentarios multimedia seleccionados completos y **`02_DOSSIER_VISUAL.html`** + **`manifest.json`**.
    - **`00_PROMPT_IA.txt`** con instrucciones claras pidiendo a la IA que use el material adjunto y devuelva el archivo final **listo para descargar**.
  - Botones directos **«📦 Preparar y Guardar Paquete IA (.zip)»**, **«🤖 Preparar Paquete y Abrir IA»**, vista previa/copia del prompt y **listado/compartición de los `.zip`** dentro de la pestaña **Diario**.

## Novedades en v2.4.4 (Corrección de fotos ajenas en el vídeo + Voz neuronal Álvaro Sec-MS-GEC v2 y selector claro Hombre/Mujer)
- **Corrección de fotos ajenas a la ruta en el vídeo**:
  - Eliminado el volcado sin filtrar de las primeras 32 fotos generales de la galería del teléfono (`galleryPhotos.slice(0, 32)`). Ahora solo se añaden fotos de galería ubicadas a **`≤ 150 m` del track** de la propia ruta (o del mismo día a `≤ 500 m`, o a `≤ 120 m` de un POI si no hay track), tanto en duración automática como en **30 s**.
  - Agrupadas la `URI` y la miniatura de cada foto de galería en una sola entrada para evitar duplicados.
  - En duraciones fijas cortas (ej. **`30 s`**), se ajusta automáticamente el número de escenas y el recorte anti-solape del audio para que las voces no se pisen entre diapositivas.
- **Corrección de la voz neuronal (Álvaro / Elvira / Ximena / Jorge / Dalia / Tomás)**:
  - Actualizado el cliente nativo `EdgeTtsClient` al protocolo **Microsoft Sec-MS-GEC v2** (necesario en Europa/España desde octubre de 2026 para evitar el error HTTP 403), con cabecera `Cookie: muid=...`, marcas de tiempo ISO-8601 UTC, calibración automática de reloj ante 403 y respaldo entre ambos endpoints (`speech.platform.bing.com` v2 → `api.msedgeservices.com` v2/v1).
  - **Respaldo offline inteligente por género**: si no hay red o Edge falla, el motor local de Android prioriza `com.google.android.tts` y voces **offline** del mismo género (Hombre `eed`/`eef` cuando eliges Álvaro/Jorge/Tomás, o ajuste de tono grave si el móvil no tiene voz masculina offline instalada).
  - Etiquetas claras **`Hombre` / `Mujer` (`offline`/`red`)** en el desplegable de voces locales y aviso visible (`🎙 ...`) en **▶ Probar** y al terminar el vídeo indicando qué voz se utilizó realmente.

## Novedades en v2.4.3 (Vídeo documental limpio: sin datos GPS, fotos dentro de cada parada y narración centrada en el lugar)
- **Sin datos GPS ni números técnicos en el vídeo**: eliminados kilómetros, desnivel, altitud, minutos, coordenadas, banda numérica del mapa, indicadores numéricos de portada y referencias a *geoData*, *GPS*, *POI* o *Biblioteca*.
- **Cada foto sale en su propia parada** (sin repetir el mapa en todos los puntos ni acumular todas las fotos al final):
  - Ahora se precargan **todas las fotos antes de montar las diapositivas**, con respaldo automático de miniatura embebida si una URI `content://` no se puede leer y asociación automática de fotos de comentarios propios del punto y galería cercana (`≤ 90–250 m`).
  - El **mapa de la ruta** aparece únicamente en la presentación inicial. Si un punto no tiene foto propia, muestra una foto sin usar o una tarjeta editorial limpia (nunca repite el mapa).
  - La galería final solo muestra fotos verdaderamente inéditas (sin duplicar las ya enseñadas en cada parada).
- **Narración natural centrada en qué hay en la ruta**: tanto el guión automático como el prompt del **Director IA** hablan exclusivamente de los paisajes, lugares, historia y sensaciones del camino (sin mencionar cómo está organizada la ruta en la app).

## Novedades en v2.4.2 (Vídeo ultrabajo consumo de RAM + Director IA Vídeo / PPT + Contenidos compartidos)
- **Corrección de cierre por falta de memoria (`OutOfMemoryError`) al generar vídeo con música MP3**:
  - **Audio 100% en streaming desde disco**: la música MP3/audio y las voces TTS ya no se cargan enteras en RAM (`ArrayList<Short>`/`ShortArray` eliminados); se decodifican y remuestrean por bloques pequeños a ficheros PCM temporales y se mezclan con un único búfer de `2 KB`.
  - **Ventana deslizante de vídeo de 2 fotogramas**: solo se cargan en memoria la diapositiva actual y la siguiente durante la transición (con conversión YUV fila a fila), en lugar de precargar todas las imágenes HD en RAM.
  - **Guardado del MP4 final en streaming** (sin `readBytes()`) y captura segura de `OutOfMemoryError` con mensaje claro en español + `android:largeHeap="true"`.
- **Selección de contenidos compartida entre PDF y Vídeo**:
  - El desplegable **«Contenidos a incluir»** (ámbito de recorridos, mapa, perfil, índice/línea de tiempo, paradas/POIs, fotos, comentarios seleccionados, salud y giros) se comparte ahora entre el **Diario PDF**, el **Vídeo normal** y el **Director IA**.
- **Nuevo Director IA para Vídeo / Presentación PPT (`GEODATA_VIDEO_SCRIPT`)**:
  - Botón **«🤖 Enviar contenido a IA (Vídeo / PPT)»** que envía los datos seleccionados y el **catálogo numerado de fotos (`F1..FN`)** junto con tus instrucciones para generar un guión de vídeo o presentación PPT.
  - Al pegar la respuesta de la IA con el bloque `GEODATA_VIDEO_SCRIPT`, se muestra el resumen (diapositivas, duración, fotos asignadas, transiciones y voz) y aparece el botón **«🎬✨ Generar Vídeo con Guión IA»** para compilar el MP4 en local aplicando **exactamente** las duraciones, fotos, narración mejorada y **transiciones reales** (`fade`, `slide_left`, `zoom`, `cut`).

## Novedades en v2.4.1 (Vídeo Documental rediseñado: mapa al inicio, índice, varias fotos y voces neuronales naturales)
- **Vídeo vertical 9:16 sin pantallas vacías**:
  - **Mapa de la ruta al principio (Diapositiva 1)** con tira de miniaturas fotográficas, **4 indicadores clave** (km, D+, duración y paradas) y perfil de elevación.
  - **Nuevo Índice del Recorrido (Diapositiva 2)** con mosaico superior de fotos, lista numerada de paradas con miniaturas y sus kilómetros, y perfil de altitud inferior.
  - **Múltiples fotos y collages (`2×2` / `1+2` / `2-up`)**: cada parada muestra hasta **4 fotos propias** con altura dinámica según el texto (sin huecos vacíos), recoge fotos de **todos los comentarios multimedia** (incluyendo `![...](...)` y `poi:Nombre`), `decorativePhotos` y galería cercana, y añade diapositivas de **Galería Destacada** con las fotos restantes.
  - Si una parada no tiene foto propia, muestra el **mapa alineado con la ruta y perfil de elevación** (nunca un recuadro vacío con brújula).
- **Voces neuronales naturales en español (sin efecto robótico) + selector y velocidad**:
  - Integración nativa **Microsoft Edge Neural TTS** dentro de la APK (`es-ES-AlvaroNeural`, `Elvira`, `Ximena`, `Jorge`, `Dalia`, `Tomás`), con **respaldo automático offline** a la mejor voz española de Android si no hay red.
  - Lista automática de **todas las voces españolas instaladas en el móvil**.
  - **Deslizador de velocidad de voz (`0.75× – 1.30×`)** y botón **▶ Probar** para escuchar cada voz antes de generar el vídeo.

## Novedades en v2.4.0 (Fase 2 — Vídeo Documental Vertical + Fotos forzadas en PDF + Ajustes Diario)
- **Generador nativo de Vídeo Documental Vertical 9:16 (MP4 offline dentro de la APK)**:
  - Codificación nativa Android `MediaCodec` (H.264 + AAC-LC) y `MediaMuxer` con transiciones suaves entre diapositivas y estética documental vertical (`9:16`).
  - **Duración configurable**: *Automática* según contenido o manual de **`30 s` a `5 min` máx.**
  - **Nivel de detalle**: deslizador *Resumen / Normal / Verbose* que adapta las diapositivas y la narración.
  - **Calidad WhatsApp y HD**: modo *Móvil WhatsApp* (`720×1280`, ajustado automáticamente a **`≤ 20 MB`**) y modo *Alta (HD)* (`1080×1920`) con **aviso previo si supera los `20 MB`**.
  - **Audio**: narración en español (`TextToSpeech` del dispositivo, ritmo `-5%`) o sin voz + música de fondo MP3/audio opcional mezclada al `12%` bajo la voz (`55%` sin voz).
  - **Progreso en vivo, guardado y compartir**: barra de progreso en tiempo real, guardado automático en `diario/<fecha_ruta>/` con escaneo multimedia, respaldo web `MediaRecorder` en navegador y botones de **Compartir** y **Abrir/Descargar**.
- **Fotos forzadas dentro de todos los PDF (Guía, Diario de Ruta y Diario de Viaje)**:
  - Nueva descarga nativa en Android (`fetchImageAsDataUrl`) que evita bloqueos CORS/403 (Wikimedia, URLs remotas y URIs `content://`/`file://`) y corrige rotación EXIF.
  - Inclusión automática de fotos de **POIs, Biblioteca, comentarios multimedia, `decorativePhotos` y galería indexada** cercana al recorrido.
  - Salvaguarda **«📷 Álbum Fotográfico»**: si alguna foto cargada no quedó dibujada en las paradas o comentarios, se añade automáticamente al final del PDF para garantizar que no falte ninguna.
- **Ajustes en Diario**:
  - **«Incluir en viaje» por ruta** (no por día): cada tarjeta de ruta en el Diario tiene su propio botón `☐ Viaje` / `☑️ En viaje` (máximo 10 rutas).
  - **Navegación de fechas simplificada** en ambas pestañas (superior e inferior): solo **◀ Anterior**, selector de fecha, **Hoy** y **Próxima ▶** (saltando directamente entre fechas con rutas).

## Novedades en v2.3.0 (Fase 1 — Diario de Ruta y Diario de Viaje)
- **Botón grande «Diario» siempre visible en Ruta y Recorrido** (tanto en modo Simple como en Experto, aunque la pestaña Diario esté oculta en Ajustes): abre el nuevo **Panel de Diario de Ruta** con barra de progreso, compartir y abrir/descargar.
- **Plantilla PDF «Visual» con línea de tiempo de miniaturas** (además de *Historia* y *Resumen*):
  - Portada con mosaico de fotos destacadas + mapa alineado y KPIs.
  - **Línea visual de paradas y distancia** con **miniaturas fotográficas redondeadas** en cada nodo de POI y sus kilómetros.
  - Selector de apartados (mapa, perfil de altitud, línea de tiempo, paradas, fotos, comentarios, salud, giros), **checklist individual de comentarios** y desplegable de **ámbito de recorridos** (`Ruta + recorrido en curso`, `Ruta + todos`, o `Solo recorrido`).
- **Carpetas `diario/<YYYY-MM-DD>_<ruta>/` y carpeta personalizada en Ajustes**:
  - Los diarios generados se guardan en `<carpeta de copia>/diario/<fecha_ruta>/`.
  - Desde **Ajustes → Copia y sincronización** se puede elegir y autorizar **otra carpeta personalizada** solo para el Diario y sus fotos.
- **Fotos originales de cámara en la carpeta del Diario (con escaneo para Google Fotos)**:
  - Las fotos tomadas con la cámara desde la app se almacenan directamente en `diario/<fecha_ruta>/fotos/` (si la ruta aún no tiene fecha de diario, se crea con la fecha de la primera foto añadida) y se indexan automáticamente con `MediaScannerConnection` para aparecer en Galería y Google Fotos.
- **Nueva pestaña superior e inferior «📔 Diario»** (opcional y **mutuamente excluyente con Cronología** en Ajustes → Visibilidad):
  - **Calendario mensual ocultable** con indicadores diferenciados por día (rutas, PDFs generados, vídeos y selección de viaje) y navegación izquierda/derecha igual que Cronología.
  - **Diario de Viaje multidía (hasta 10 días)**: marca varias jornadas, añade instrucciones para la IA, genera **Compendio + Índice con IA** (`GEODATA_TRAVEL_DIARY`) y exporta un único PDF de viaje uniendo todas las jornadas.
  - **Pestaña inferior Diario** con gesto de deslizamiento horizontal que dibuja todas las rutas/recorridos del día superpuestos en el mapa.
- **Nota:** El generador nativo de **Vídeo vertical 9:16 MP4** (`MediaCodec` H.264/AAC, 30 s–5 min/auto, ≤ 20 MB WhatsApp, voz española y música MP3) se entregará en la **Fase 2 (v2.4.0)** sobre esta misma pestaña y panel.

## Novedades en v2.2.1
- **Fotos de POIs de Biblioteca («POIs Biblos») integradas dentro de los comentarios multimedia y de la guía PDF**:
  - Los comentarios multimedia (tanto en pantalla de la app como al exportar el informe PDF) detectan e incrustan automáticamente a gran tamaño las fotos existentes en los **POIs de ruta y POIs de Biblioteca** mencionados en cada apartado del relato (además de soportar `![...](poi:Nombre)`, `[...](https://...jpg)` y URLs remotas con carga reforzada).
  - En el editor de comentarios multimedia del Asistente IA se añade el botón **📚 +Fotos POIs** para adjuntar en un toque las fotos de los POIs de la ruta y de la biblioteca cercanos.
- **Informe PDF rediseñado como «Guía Visual de Campo» con letra mucho más grande para móvil**:
  - **Tipografía extra-grande (`34 px` cuerpo / `54 px` portada)** pensada para leer cómodamente en la pantalla del teléfono sin necesidad de hacer zoom.
  - **Estructura de guía con hilo narrativo**: Portada con marcas de agua de viajes → **I. Perfil con hitos numerados e Hilo visual de paradas** (`Salida → ① Km X → ② Km Y → ... → Meta`) que conecta la historia completa → **II. Historia del recorrido y crónicas multimedia** con fotos integradas dentro del texto → **III. Guía visual de paradas** (POIs de ruta + POIs de Biblioteca en orden de recorrido, con barra resumida de datos en fichas, fotos a ancho completo, descripción, enlaces pulsables y comentarios) → **IV. Hoja de giros**.

## Novedades en v2.2.0
- **Visor completo desplazable para muchas fotos en el mismo punto**: cuando hay varias fotos de galería en las mismas coordenadas (donde hacer zoom no puede separarlas), ya no se recortan a 12 ni aparece el aviso inútil de «haz zoom». El popup permite desplazamiento táctil sin mover el mapa y, a partir de 9 fotos (o pulsando **📂 Cuadrícula**), se abre un **visor en cuadrícula desplazable** con **todas las fotos** del punto y botones **◀ Anterior / Siguiente ▶** dentro de la vista ampliada para recorrerlas una a una.
- **Informe PDF «Cuaderno de Campo» rediseñado para lectura cómoda en móvil**:
  - **Imágenes grandes a ancho completo**: todas las fotos de los POIs y las imágenes incrustadas o adjuntas de los comentarios multimedia se muestran a gran tamaño (una por fila a todo el ancho de la pantalla móvil, con marco polaroid y sombra suave).
  - **Tipografía notablemente más grande** en portada, encabezados, textos, comentarios, tablas, citas, enlaces pulsables, fichas de POIs y hoja de giros para leer sin hacer zoom en el teléfono.
  - **Fondo editorial de viajes con marcas de agua vectoriales**: papel pergamino degradado con marcas de agua sutiles de **rosa de los vientos, curvas de nivel topográficas, matasellos de expedición y siluetas de montaña/sendero** alternadas entre páginas y esquinas ornamentadas en portada.

## Novedades en v2.1.9
- **Eliminar fotos de galería incrustadas en geoData (`🗑 Quitar de geoData`)**: añadido botón en el panel de detalle y popup de cualquier foto de galería sobre el mapa para quitarla del índice interno de geoData y del mapa **sin borrar ni modificar la foto original** en la galería del dispositivo.
- **Nuevo informe PDF de ruta estilo «Cuaderno de Campo» pensado para lectura en móvil (`9:16`)**:
  - Formato vertical optimizado para pantalla de móvil (tipografía grande y lectura cómoda sin necesidad de hacer zoom, sustituyendo el antiguo formato A4 apaisado/reducido).
  - **Estética de cuaderno de campo**: papel crema con trama sutil de libreta, encuadernación lateral verde bosque, **Portada dedicada** con título editorial, zona/actividad, mapa topográfico alineado a gran tamaño, métricas clave e índice de apartados.
  - **Apartados diferenciados** (*I. Perfil y Ficha técnica*, *II. Descripción y consejos*, *III. Comentarios, análisis y multimedia*, *IV. Puntos de interés y fotografías*, *V. Hoja de giros*).
  - **Comentarios con formato y multimedia real**: renderiza títulos, negritas, cursivas, listas, citas, tablas, **todas las fotos adjuntas e imágenes inline (`![...](...)`)** en marco polaroid, fichas EXIF y **enlaces pulsables** directamente en el visor PDF del móvil.

## Novedades en v2.1.8
- **Modificar fotos originales con GPS EXIF en «📷 GeoTag fotos» (`✏️ Modificar originales`)**: nueva casilla en el lote de geoetiquetado que graba directamente las coordenadas GPS (latitud, longitud y altitud) en los metadatos EXIF de las fotos originales del dispositivo sin pérdida de calidad ni resolución (usando el permiso nativo en lote de Android `MediaStore.createWriteRequest` o acceso directo en carpetas SAF). Ideal para geolocalizar fotos recibidas de terceros antes de moverlas o sincronizarlas.
- **Copiar fotos en galería con GPS actualizado (`🖼 Copiar en galería con GPS`)**: nueva casilla que guarda una copia a resolución original con los datos GPS EXIF actualizados en `Pictures/geoData` (visible al instante en tu galería y Google Fotos, y añadida automáticamente al índice local de fotos de la app). Ambas casillas pueden usarse junto con POIs/comentarios o de forma independiente (sin crear POIs).

## Novedades en v2.1.7
- **Botón «📁 Carpeta» en «📷 GeoTag fotos» (sin pasar por el selector estilo Google Fotos)**: nuevo botón junto a *📂 Elegir fotos* y *🖼 Galería* para cargar fotos directamente desde una carpeta concreta del dispositivo. En Android abre un selector rápido con todas las carpetas reales del móvil (`DCIM/Camera`, `Pictures/geoData`, `Download/...`, etc.), filtro opcional por fecha/hora de la ruta (`±2 h`) y botón **📂 Explorar otra carpeta (Archivos)** (`ACTION_OPEN_DOCUMENT_TREE`); en PC/navegador abre directamente el selector nativo de carpetas del sistema.

## Novedades en v2.1.6
- **Nuevo icono (`↱`) y panel de configuración/confirmación de giros automáticos**: el botón de giros automáticos en Ruta activa usa ahora la flecha de giro a la derecha (`↱`) de la plantilla de giros y abre un panel con **Aceptar / Cancelar** que explica la creación de giros automáticos con ángulo superior a `15°` (y separación mínima `50 m`, ajustables) al activar, y avisa de que se borrarán todos los giros de la ruta al desactivar.
- **Ayuda contextual deslizando despacio el dedo sobre cada panel**: al pasar el dedo despacio sobre botones, pestañas y secciones en cualquier panel se va resaltando cada control y mostrando su bocadillo explicativo en vivo de elemento en elemento, sin interferir con el deslizamiento rápido para ocultar las pestañas inferiores ni cambiar de día en Cronología (ni con el desplazamiento normal).
- **Opción en Ajustes para deshabilitar la ayuda al deslizar**: nueva casilla **💬 Ayuda al deslizar** en **Ajustes → 👁 Visibilidad** (disponible en modo Simple y Experto).

## Novedades en v2.1.5
- **Corrección de «☁️ G.Fotos» en fotos de galería sobre el mapa**: si la foto existe en el teléfono, ahora se abre directamente esa imagen exacta dentro de la app de Google Fotos (`openInGooglePhotosSmart`); si no está en el dispositivo (por ejemplo sincronizada desde otro móvil), abre la búsqueda de Google Fotos en el navegador real (Custom Tabs) en lugar de enviarla al visor nativo que ignoraba las URLs `/search/`.
- **Corrección de «🖼 Ir a galería» / «🖼 Ir a origen» en la app Galería de Xiaomi/MIUI/HyperOS y Samsung**: normalización automática al URI canónico de `MediaStore` (`content://media/external/images/media/<id>`) y apertura en ventana de documento nueva (`FLAG_ACTIVITY_NEW_DOCUMENT | FLAG_ACTIVITY_MULTIPLE_TASK` sin `CLEAR_TOP`/`CLEAR_TASK`) para que Galería muestre siempre la foto elegida en lugar de quedarse en la última foto abierta.
- **Compresión ultra-ligera de fotos incrustadas en POIs (~15–28 KB por foto)**: las nuevas fotos incrustadas en POIs y miniaturas de galería se ajustan automáticamente a un máximo de `360 px` en su lado mayor con presupuesto automático `≤ 28 KB` (~20 KB reales), reduciendo el espacio unas 4–5 veces (20 fotos pasan de ~1,86 MB a ~0,4 MB). Además, el botón **Ajustes → Almacenamiento → 🗜 Comprimir fotos** ahora recomprime todas las fotos existentes mayores de `30 KB` (en POIs de biblioteca, rutas, recorridos y comentarios) sin tocar las originales en `Pictures/geoData/` ni en tu galería.

## Novedades en v2.1.4
- **Ir al origen de las fotos de un POI a tamaño original (`🖼 Ir a origen`)**: añadido tanto en la ficha del POI como en el visor ampliado. Si la foto se tomó con cámara la abre en resolución completa desde **`Pictures/geoData/`**; si proviene de la galería u otra carpeta del móvil, desde su ubicación original; si es una foto web, en el navegador (y si no está en el dispositivo ofrece buscarla en Google Fotos).
- **Ampliación real con zoom (`🔍 Ampliar`) y botón Compartir (`↗️ Compartir`) en fotos de POIs**: pulsa cualquier foto del POI o el botón **🔍 Ampliar** para abrir el visor a pantalla casi completa y vuelve a tocar la foto para alternar zoom `1× ↔ 2,2×` con desplazamiento táctil. El botón **↗️ Compartir** envía la foto original a máxima resolución si está en el dispositivo (o la foto del POI como imagen JPEG nativa).

## Novedades en v2.1.3
- **Descarga real de la guía HTML del asistente «🤖 ¿Cómo lo hago?»**: corregido el guardado tanto en Android (guardando mediante el puente nativo en `/DriveSyncFiles/Geodata` o `Descargas/geoData` con aviso del destino) como en PC/web, e incrustando las capturas de pantalla móvil en base64 para que el archivo HTML descargado se abra 100% offline con todas sus imágenes.
- **Capturas de pantalla móvil reales en la guía flotante y descargable**: cada paso de la guía flotante muestra la miniatura real de la pantalla móvil correspondiente (las mismas del manual HTML y PDF oficial en `docs/img/`), ampliable a pantalla completa con 1 toque para ver exactamente dónde pulsar.
- **Botón `↗ Ir` inteligente con apertura de pestaña, scroll y foco automático**: corregido el salto a **Ajustes** y al resto de pestañas (abriendo siempre el panel lateral, cerrándolo si el paso es en el mapa o abriendo el cajón inferior/modal en vivo), expandiendo automáticamente cualquier acordeón cerrado, desplazándose suavemente hasta el botón o campo exacto con un resaltado verde pulsante y posicionando el cursor directamente dentro si es un campo editable.

## Novedades en v2.1.2
- **Compartir trazado recorrido actual en Seguimiento en vivo (`📡`)**: nueva casilla **Compartir trazado recorrido actual (seguimiento o grabación)** en el modal de compartir en vivo que transmite en tiempo real el camino ya recorrido (desde el inicio de la grabación GPS o desde que se sigue una ruta) y lo dibuja como línea continua diferenciada tanto en la app como en `live.html`.
- **Sincronización inmediata de pestañas (Altitud, Velocidad, GPS y HUD) al activar o cambiar de ruta durante una grabación**: al iniciar una grabación sin ruta activa las gráficas muestran el track grabado, pero al activar, empezar a seguir o cambiar a cualquier otra ruta, todas las pestañas se actualizan al instante a la ruta activa (distancia/desnivel restante, ETE/ETA y perfil) sin quedar bloqueadas en la grabación ni detener el seguimiento GPS.
- **Corrección de inversión temporal de sentido (`⇄`) y extremos de gráficas**: invertida correctamente la geometría, marcadores `S`/`M`, progreso GPS y perfiles de **Altitud** y **Velocidad** (eliminando marcas temporales descendentes al invertir, protegiendo el orden del cache DEM y sincronizando todas las vistas y capas al invertir o restaurar).
- **Panel flotante de guía «¿Cómo lo hago?» movible y redimensionable**: arrastra la cabecera (`⠿`) para colocar la guía en cualquier zona de la pantalla y tira de la esquina inferior derecha (`◢`) para ajustar libremente tanto el ancho como el alto (táctil y ratón) y liberar la parte de la app que quieras tocar.

## Novedades en v2.1.1
- **Asistente IA «🤖 ¿Cómo lo hago?» en Ajustes**: disponible en Modo Simple y Experto con **8 accesos rápidos preconfigurados** (cargar/buscar ruta, crear/editar, seguir y grabar GPS, transmitir en vivo/unirse, copia de seguridad y Drive/Autosync, POIs/fotos/Google Maps, actividades/gráficas y configuración inicial) + pregunta libre. Envía como referencia la guía HTML y el PDF actualizados junto al mapa exacto de pantallas y botones.
- **Guía interactiva flotante a un lado + descarga offline**: al volver con la respuesta de la IA, puedes pulsar **📌 Abrir guía a un lado** para dejar abierta una lista compacta y minimizable con casillas tachables, botones exactos y saltos rápidos (**↗ Ir**) a cada pestaña mientras sigues los pasos en la app, o pulsar **⬇ Descargar guía** para guardarla en HTML.
- **Guía de Ayuda (`ayuda.html`) y PDF (`Guia_geoData_GPS.pdf`) actualizados a v2.1.1 con 14 capturas reales en vivo**: nueva sección completa de **Configuración en Ajustes desde cero** y ampliación a **18 casos de uso** cubriendo todas las revisiones recientes (públicas en `Nuevas`, Google Maps ida/vuelta, Tracks y ruta madre, vista tabular y gráfica de 3 campos, filtro dinámico y límite de POIs, Drive/Autosync `/DriveSyncFiles/Geodata` y seguimiento en vivo `live.html`).

## Novedades en v2.1.0
- **Seguimiento multiusuario en vivo sin configuración (0 €) + web pública en GitHub Pages (`live.html`)**: nuevo botón **📡** en la barra superior del mapa para compartir tu posición y ruta activa o unirte a una ruta compartida sin cuentas ni claves externas (motor WSS MQTT 3.1.1 con mensajes retenidos y servidor Firebase RTDB opcional).
- **3 modos de visibilidad**: **🔒 Privado** (solo accesible mediante enlace secreto `live.html?sala=...`), **👥 Sala** (código de grupo para salir varios amigos en la misma ruta o en rutas diferentes) y **🌍 Público** (listado abierto en vivo tanto en `live.html` como en la pestaña *Unirse / Públicas* de la app).
- **Unirse a una ruta compartida**: al unirte a una sala o ruta pública puedes cargar su trazado como ruta activa con 1 toque (**📥 Cargar como activa**) y ver a todos los participantes en tiempo real.
- **Iconografía diferenciada y ficha de usuario**: el propio usuario que mira el mapa aparece siempre como **flecha direccional (`🧭`)** orientada con su rumbo, y los demás participantes como **muñequitos** con color único que al pulsarlos muestran su **identificador de usuario de Ajustes**, velocidad actual/media, altitud, distancia hecha/restante, % de progreso, ruta activa y botones *Seguir* / *Usar su ruta*.

## Novedades en v2.0.4
- **Directorio de sincronización por defecto (`/DriveSyncFiles/Geodata`) para *Autosync for Google Drive***: añadido campo editable en **Ajustes → ☁️ Copia y sincronización automática** relleno por defecto con `/DriveSyncFiles/Geodata` y botón **📁 Autorizar carpeta** que abre el selector de Android directamente posicionado en esa ruta.
- **Sincronización unificada (Drive directo o Directorio de sincronización)**: los botones **🔄 Sincronizar ahora**, **📦 Copia completa** y la sincronización automática 24 h / al arrancar utilizan Google Drive si está conectado (OAuth o Apps Script) o, si no, el directorio de sincronización configurado (copias incrementales + completas + integración automática de cambios traídos por *Autosync*).
- **Exportaciones, backups e importaciones en el directorio de sincronización por defecto**: cuando el directorio está relleno y autorizado, todas las exportaciones (GPX, KMZ, ZIP, JSON, PDF, Excel, CSV, capas GIS) y el backup pre-actualización se guardan directamente en `/DriveSyncFiles/Geodata` en lugar de `Descargas/geoData`, y todos los selectores de importación de Android se abren directamente en esa carpeta. Si vacías el directorio, vuelve automáticamente a `Descargas/geoData`.

## Novedades en v2.0.3
- **Conexión con Google Drive en 1 toque (sin scripts ni edición de código)**: el panel **Ajustes → ☁️ Copia y sincronización automática** pasa a mostrar un único botón directo **☁️ Conectar con Google Drive** (tanto en Android mediante OAuth nativo `drive.file` como en navegador/PC mediante Google Identity Services), manteniendo el modo Apps Script oculto dentro de *⚙️ Opciones avanzadas* para no complicar la interfaz a usuarios no técnicos.
- **Copia incremental automática en carpeta local del móvil (offline, sin cuenta Google)**: añadido botón **📁 Carpeta del móvil** (Android SAF) para elegir una carpeta del teléfono una sola vez y guardar ahí copias incrementales automáticas cada 24 h con el mismo formato compatible.
- **Corrección de compatibilidad en subidas/actualizaciones OAuth Android**: uso de `POST` con `X-HTTP-Method-Override: PATCH` en `GoogleDriveBridge` y devolución directa de `folderUrl` para **📂 Abrir carpeta**.

## Novedades en v2.0.2
- **Sincronización en Google Drive sin OAuth ni Google Cloud (Google Apps Script → `Mi unidad / geodata`)**: copia con un toque el script personal (con clave privada auto-generada), pégalo una vez en `script.google.com` e introduce tu URL en **Ajustes → ☁️ Copia en Google Drive**. Funciona gratis (0 €) en Android y navegador/PC con copias incrementales cada 24 h, integración al arrancar, copia completa manual y botón para copiar enlace+clave a otro dispositivo.
- **Descarga directa y enriquecida de rutas públicas en la categoría «Nuevas»**: al buscar rutas públicas (respetando el radio, distancia, modalidad y puntos A/B elegidos), las rutas encontradas se descargan y guardan directamente en tu Biblioteca dentro de la categoría **Nuevas**, enriquecidas automáticamente con las mismas fuentes y apartados del catálogo original (altitudes DEM Open-Meteo, POIs de OpenStreetMap + Wikipedia ES, fotos de Wikimedia Commons, guía de POIs, miniatura de mapa y lugar).

## Novedades en v2.0.1
- **Corrección crítica en el puente nativo de Google Drive y fotos entre dispositivos**: las respuestas asíncronas de Android (`window.__onNativeCallback`) ahora se entregan correctamente al motor de Google Drive (`drive-sync.js`) y al buscador inteligente de galería (`openGalleryPhotoSmart`), evitando que la solicitud de permisos o sincronización quedara en espera sin mostrar respuesta ni error.
- **Acceso directo a la carpeta `Mi unidad / geodata`**: una vez conectada la copia en Google Drive, el panel de Ajustes incluye un botón **📂 Abrir carpeta en Drive** para abrir directamente tu carpeta `geodata` y ver los archivos de copia.

## Novedades en v2.0.0
- **Copia de seguridad incremental automática en Google Drive (carpeta `geodata`)**: solicita permisos con tu cuenta de Google por defecto la primera vez y sincroniza cada 24 horas o al arrancar la aplicación. La primera copia es completa y las siguientes guardan únicamente cambios incrementales, con botón para lanzar una **copia completa manual** en cualquier momento.
- **Sincronización bidireccional multidispositivo al arrancar**: al iniciar la app comprueba si hay cambios nuevos en Drive y los integra automáticamente en la base de datos local: ajustes, filtros activos de Biblioteca y POIs, cronología, categorías y asignaciones, nuevas rutas, ediciones de comentarios y POIs, recorridos, capas GIS y miniaturas de galería.
- **Búsqueda inteligente de fotos entre dispositivos y Google Fotos**: las fotos se sincronizan en miniatura ligera; al pulsar **🖼 Ir a galería** en otro dispositivo, geoData busca la foto original en toda la memoria local del teléfono y, si no la encuentra, ofrece buscarla directamente en **Google Fotos** (con acceso directo **☁️ G.Fotos**).

## Novedades en v1.9.8
- **Indicador fijo y no intrusivo de límite de POIs**: el aviso de límite máximo de POIs pasa a mostrarse como una etiqueta fija y compacta en la esquina inferior izquierda del mapa (`pointer-events: none`), sin botones ni necesidad de cerrarlo manualmente; desaparece automáticamente al bajar del límite.
- **Colores distintos para rutas adyacentes o que se tocan**: algoritmo espacial de coloreado de grafos (DSATUR sobre rejilla espacial con detección de cruces y contactos) para que las rutas visibles (tanto de biblioteca como públicas) que se tocan o cruzan en algún punto se dibujen siempre con colores distintos y bien diferenciados.

## Novedades en v1.9.7
- **Movimiento y zoom mucho más fluidos con POIs**: al desplazar o hacer zoom en el mapa, se conservan los POIs ya mostrados mientras sigan en pantalla hasta el límite configurado y no se recalculan ni buscan nuevos hasta que el número de visibles baje de ese límite. Añadida además caché de catálogo unificado de POIs (`getUnifiedPoisList`) y búsqueda O(1) de UIDs para eliminar bloqueos al mover el mapa.
- **POIs de Cronología excluidos de `Todos`**: los puntos de cronología ya no saturan el filtro `Todos`; únicamente aparecen al seleccionar expresamente el origen **🕒 Cronología**.

## Novedades en v1.9.6
- **Todos los POIs (incluidos los de rutas) gobernados por la lista y radio de POIs**: las rutas fuera del radio configurado ya no dibujan sus POIs ni los muestran en la lista; reducir el radio o aplicar el límite de POIs filtra de forma uniforme tanto los POIs independientes como los de cualquier ruta visible o activa.
- **Ampliación automática de radio al refinar filtros**: si el límite de POIs había acortado el radio, al aplicar un filtro adicional (categoría, texto, origen o ruta activa) se recupera automáticamente el radio previo para mostrar más POIs coincidentes hasta el límite configurado.

## Novedades en v1.9.5
- **Límite de POIs en pantalla configurable en Ajustes (por defecto 100)**: nuevo campo **📍 Límite POIs en pantalla** en **Ajustes → Visibilidad** (rango `20–1000`, valor por defecto `100`) que ajusta dinámicamente el tope de POIs visibles, el radio automático y el aviso flotante a la derecha.

## Novedades en v1.9.4
- **Límite inteligente de 200 POIs con ajuste automático de radio**: cuando el número de POIs visibles o filtrados supera los **200**, se limita automáticamente el radio hasta los 200 puntos más cercanos para mantener el rendimiento fluido del mapa y la lista.
- **Aviso flotante claro a la derecha**: al activarse el límite de 200 POIs, aparece un aviso visible en la parte derecha del mapa indicando cuántos POIs hay, el radio ajustado y un acceso directo **🎛 Filtrar** para acotar por categoría, texto, origen o ruta activa.

## Novedades en v1.9.3
- **Visualización de POIs independiente de las rutas**: pulsar **📍 Ver POIs** sin rutas seleccionadas muestra en pantalla y marca en la lista todos los POIs del área visible (incluidos los de rutas, Biblioteca y públicos) según los filtros activos.
- **Radio de POIs coherente con el zoom (`Filtro dinámico`)**: renombrado el checkbox **En pantalla** a **Filtro dinámico**; al hacer zoom o encuadrar desde IA/POIs, el radio de la pestaña POI se recalcula automáticamente a partir de la altura vertical visible del mapa para mantener 100 % sincronizados el mapa y la lista de POIs.
- **Retorno filtrado estricto desde asistentes IA**: al volver de la IA con POIs o rutas filtradas, solo se muestran en mapa los POIs filtrados y todos los visibles aparecen activos y marcados en la pestaña POI si cumplen el filtro actual.
- **Check `🎯 Ruta activa` sin auto-activación**: mantiene el estado elegido por el usuario al limpiar o cambiar filtros, sin activarse solo.
- **Barra de pestañas inferior más compacta**: ajustada a la altura de sus etiquetas (`28 px`) para dar más espacio útil al contenido inferior.

## Novedades en v1.9.2
- **Intercambio limpio de nombres al convertir recorrido en ruta madre**: al promover un recorrido a ruta madre, la ruta adopta el nombre del itinerario promovido y la ruta madre anterior pasa a la lista de Recorridos conservando su nombre original (sin el sufijo `(madre anterior)`).
- **Informe de novedades en actualización y Ajustes**: al pulsar **🚀 Actualizar app** y haber una nueva versión disponible, el panel de actualización incluye el botón **✨ Novedades** que abre el informe formateado de la release (con vista de última versión o historial completo); tras actualizar, el botón **✨ Novedades** queda disponible junto a **🚀 Actualizar app** en Ajustes.
- **Asistente IA en vivo sin opciones de vuelta al inicio cuando no se sigue ruta**: tanto en exploración libre como durante una grabación GPS sin seguimiento de ruta, se eliminan las opciones y listados de «volver al inicio» (manteniendo los datos de grabación, distancia, tiempo, velocidad media y rendimiento) y se muestran las rutas cercanas reales de la biblioteca.

## Novedades en v1.9.1
- **Selector rápido entre asistentes IA (`🗺 Rutas | 📍 POIs | 🧭 En vivo`)**: el botón IA de la pantalla principal abre por defecto **🗺 Rutas** e incluye pestañas superiores en los tres paneles para cambiar al instante entre Rutas, POIs y GPS en vivo.
- **Checkboxes combinables en Asistente IA de POIs**: sustituidos los botones excluyentes por 3 casillas independientes (`POIs visibles en pantalla`, `POIs de ruta corta activa`, `Búsqueda de sitios públicos`).
- **Panel resumen tras acciones de IA**: al aplicar cualquier filtro o acción a la vuelta de un asistente IA, se cierra el asistente y se abre un resumen con la acción realizada, distancias, desnivel, número de rutas/POIs/paradas y avisos.
- **Detección dual en Exploración IA en vivo**: si el asistente de exploración devuelve filtros de rutas, POIs/sitios públicos o ambos a la vez, aplica automáticamente todo y muestra el resumen combinado.
- **Botón Atrás / gesto lateral universal en Android**: cerrar cualquier panel modal (incluidos los de IA y resumen), tarjeta de ruta, popup o panel de pestañas superior antes de preguntar si salir de la app.
- **Limpiar manteniendo ruta activa + filtro `🎯 Ruta activa`**: al limpiar mapa conservando la ruta activa, se mantienen sus POIs según filtros y estado de visibilidad, y aparece el check **`🎯 Ruta activa`** en Visualización (solo con ruta activa) para filtrar solo los POIs de esa ruta o abrir los filtros a toda la zona visible según `En pantalla`.
- **Visualizador de rutas coherente y filtros aditivos**: ver ruta, abrir desde POI/cronología o crear/filtrar desde IA habilita automáticamente el visualizador de rutas y marca la ruta en lista; cambiar un filtro conserva el estado marcado/desmarcado de las rutas ya listadas y marca automáticamente las que entran nuevas.

## Novedades en v1.9.0

- ✅ **Versión 1.9.0 verificada E2E con Playwright (14/14 pruebas en verde, 0 errores JS en escritorio y móvil 390×844):** consolida el nuevo visualizador simétrico de Rutas y POIs, sincronización del origen POI, ruta corta sin forzar Biblioteca, unificación Biblioteca+Ruta, receptor nativo de Google Maps (`/dir/` y `geo:`), recálculo multi-parada con ruta madre destacada en Recorridos/Análisis/Tracks, Asistente IA para POIs y scroll unificado en Cronología.
- 🐛 Corregido en `resetLibrarySearchAndFilters`: pulsar **↺ Reset** antes de estrenar el modo Simple ya no impide que «En pantalla» arranque activado por defecto la primera vez que se entra en modo Simple.

## Novedades en v1.8.57

- 👁 **Botones Rutas y POIs simétricos e independientes:** el botón de Rutas ahora activa/desactiva las rutas en pantalla sin alterar filtros ni selección (y al activarse marca los POIs de esas rutas que cumplan los filtros de POI); el botón de POIs busca/muestra POIs del área visible según filtros y zoom (con «En pantalla») sin quitar los ya seleccionados ni los de rutas. Con origen «Todos» y sin rutas muestra todos los puntos tengan o no ruta.
- 🔄 **Filtro de origen POI sincronizado** en doble sentido entre la pestaña POI y la tarjeta inferior de visualización.
- 🚶 **Ruta corta sin cambiar origen a Biblioteca:** añadir POIs o fotos de galería a una ruta corta mantiene intacto su origen (públicos y fotos pasan a ser propios de la ruta corta, salvo que antes se guarden en Biblioteca).
- 🔗 **Unificación de POIs compartidos (Biblioteca + Ruta):** se muestran como POI de ruta con todos los comentarios y fotos unificados; al editar o borrar pregunta si actuar sobre el punto unificado (recomendado por defecto) o solo en la ruta/Biblioteca.
- 📍 **Receptor nativo desde Google Maps y apps de geolocalización (`geo:`, `maps.app.goo.gl`, `/dir/...`):** geoData aparece como destino al compartir o abrir ubicaciones/rutas. Sitúa el mapa, busca coincidencias para enriquecer con Maps + OSM/Wikipedia o crear en Biblioteca; en rutas `/dir/...` resuelve redirecciones, extrae/geocodifica cada parada en `<wpt>` y permite calcular el trazado a pie/bici.
- 🧭 **Recálculo multi-parada y comparación en Recorridos:** cualquier ruta o ruta corta tiene botón **🔄 Recalcular** (pie/bici, criterio, comparar 2–3 opciones como recorridos o aplicar directo). En A→B con «Comparar» la más corta queda como ruta madre y el resto como recorridos.
- ⭐ **Ruta madre como recorrido destacado (no borrable):** cuando una ruta tiene recorridos, la ruta madre aparece destacada al principio de Recorridos y en Análisis para comparar distancia/velocidad/rendimiento (y `Tracks` exige ≥ 2 recorridos contando la madre). Botón **⭐ Convertir en ruta** en cualquier recorrido para sustituir a la ruta madre (conservando la anterior como recorrido).
- 🤖 **Asistente IA para POIs** (cuando no hay ruta activa y hay POIs seleccionados/visibles): 3 modos (*Asistente de POIs*, *Ruta con POIs activos*, *Búsqueda de sitios públicos*), 3 acciones de vuelta (*Aplicar filtro*, *Añadir a ruta corta*, *Crear ruta con todos*), aviso si hay puntos ocultos por filtros activos y auto-zoom si quedan fuera de pantalla.
- 🕒 **Cronología:** desplazamiento unificado de toda la parte visible del panel de detalle para ver más líneas de golpe.

## Novedades en v1.8.56

- 🔎 Barra superior única en la tarjeta de visualización para buscar **Ruta** o **POI**, con desplegable al lado (por defecto en **Ruta**), eliminando las dos barras separadas anteriores.
- 👁 Tamaño y espaciado de los selectores de categorías **POI** unificados en modo **Simple** y **Experto** (con el estilo compacto del modo Simple actual).

## Novedades en v1.8.55

- 👁 Tarjeta inferior de visualización simplificada: se eliminan las pestañas de zona y el resto de categorías no generales, dejando solo los botones **Tracks**, **Mis rutas**, **Actividades** y **Recientes** (con toggle al volver a pulsar).
- 📍 Si hay una categoría de zona (p. ej. **Cádiz**, **Huelva**, **Portugal**) u otra categoría marcada desde Biblioteca, se muestra su nombre como texto informativo (`📍 ...` y en el resumen `Cat: ...`).

## Novedades en v1.8.54

- 👁 Casillas de categorías **POI** más compactas verticalmente (en modo Experto y Simple) para dejar más espacio a la descripción del filtro de rutas.
- 🔍 Búsqueda de **ruta por nombre** visible también en **modo Simple** (tanto en la pestaña inferior de visualización como en Biblioteca).
- 📚 Botón **Biblioteca** visible y más grande tanto en **modo Simple** como en **modo Experto**.
- 🗺 Casilla **En pantalla**: activada por defecto la primera vez que se entra en modo Simple, pero si se cambia en modo Experto se guarda y se mantiene al volver a modo Simple.

## Novedades en v1.8.53

- 🤖 Corregido el filtro de IA (`GEODATA_FILTER`) cuando devuelve `ids` concretos: desactiva la sincronización de zona (`zoneRoutesLiveSync`) y evita que la lista de rutas visibles en pantalla sobrescriba la selección explícita de la IA (ahora solo quedan marcadas y dibujadas en el mapa las rutas indicadas en `ids`).
- 🧹 Limpieza defensiva de comillas, corchetes o puntos alrededor de los `ids` devueltos por la IA.

## Novedades en v1.8.52

- 🗺 Actualización dinámica de rutas al hacer zoom o mover el mapa **solo** cuando está marcada la casilla **En pantalla**. Si **En pantalla** está desmarcada, las rutas visibles se mantienen fijas hasta que cambies algún filtro o pulses de nuevo el botón **🗺 Rutas**.

## Novedades en v1.8.51

- 🗺 Botón **Rutas** (zona visible en vivo): ahora respeta estrictamente **todos** los filtros de Biblioteca (incl. proximidad, reglas avanzadas, búsqueda, tipo y categoría) y al hacer zoom o mover el mapa añade las rutas que entran y quita las que salen. Ocultar una ruta la mantiene oculta aunque siga en la lista; **🧹 Limpiar** desmarca todas sin borrar filtros.
- 🤖 Filtros de IA convertidos en reglas y controles reales (`Distancia ≥/≤ X km`, `Circular`, `Dificultad`, `Subida`, `Tipo`, `Texto` y checkboxes).
- 👁 Pestaña inferior de visualización: POIs más compactos verticalmente para que se vea debajo el bloque desplazable completo de filtros de **Rutas** (resumen en texto plano desplazable, búsqueda, tipo, *En pantalla*, constructor avanzado de reglas con chips, agrupaciones y categorías), sincronizado en doble sentido con Biblioteca.

## Novedades en v1.8.50

- 🤖 Botón IA de la pantalla principal: si hay varias rutas visibles en pantalla abre el asistente de rutas (como en Biblioteca) para filtrarlas; con 0 o 1 ruta entra en modo en vivo.
- 🧭 Apartados dinámicos en IA en vivo: al **seguir ruta** muestra los apartados de ruta en vivo; **sin seguir ruta** muestra apartados de **exploración** (*qué hay de interés cerca*, entorno, rutas cercanas, regreso y meteo); y si estás **grabando con GPS** añade el apartado de **rendimiento** (con datos reales de distancia, desnivel y pulso).
- 👁 Pestaña inferior de visualización/filtros: muestra los filtros duros establecidos desde Biblioteca con **desplazamiento vertical** si el texto es largo y botón **↺ Reset filtros** directo.

## Novedades en v1.8.49

- 🧹 Eliminado el botón superior **📖 Informe** en la pestaña Ruta (ya está disponible abajo en Descargar / Compartir); la fila principal queda con **Desactivar** e **IA** a ancho completo.
- 🤖 Asistente IA de rutas (Biblioteca y Actividades): corregido el recorte tras la primera ruta cuando el contexto supera el límite de URL (ahora nunca se trunca ni degrada en la URL; si es largo se abre la IA limpia con el prompt completo copiado al portapapeles).
- 📝 Más información por ruta en el contexto IA: **hasta 100 palabras por ruta** (zona, categorías, actividad, dificultad, métricas completas, nº de recorridos, tramos, descripción, consejos, hasta 12 POIs y hasta 4 comentarios).

## Novedades en v1.8.48

- 🛡️ Eliminación en tiempo real de picos y rebotes GPS urbanos durante la grabación (`pruneRecentRecordingSpikes`): detecta y borra sobre la marcha rebotes en parado, saltos laterales agudos, zig-zags dobles y excursiones de 2 puntos, redibujando la línea y recalculando la distancia al instante sin afectar a cambios de sentido reales.
- 🎯 Filtro de precisión GPS más estricto en grabación en vivo (45 m máx.; 95 m tras recuperación en ahorro).
- 💾 Limpieza automática de ruido al recuperar un borrador de grabación.

## Novedades en v1.8.47

- ⚙️ En Ajustes → Visibilidad se añaden **📏 Medir / Polilínea** y **📌 Punto en recorrido** (siguen visibles en modo Simple para poder activarlos a mano, y al cambiar a modo Simple se desactivan automáticamente).
- 📄 Acceso directo **Detalles** en el panel de ruta en el mapa y en la ficha de ruta cuando la ruta está activa (abre la pestaña Ruta).
- 🗂 Botones de ruta reorganizados en 2 filas: primera fila con texto (**Activar/Desactivar ruta**, **Informe**, **IA** y **Detalles** si está activa) y segunda fila con iconos compactos.

## Novedades en v1.8.46

- 🔘 Botones laterales flotantes de GPS más compactos (34×34 px y menos separación).
- 📐 En modo **Medir polilínea**, el botón pasa a **✏️ Crear ruta** y crea una ruta manual usando todos los puntos dibujados en el orden exacto (el modo **📏 Medir** mantiene el cálculo automático A→B).

## Novedades en v1.8.45

- 🧭 GPS centrado con estado activo/inactivo bien visible + botones **Medir** (`📏` desde GPS al punto tocado) y **Medir polilínea** (`📐` suma segmentos), con acceso rápido **🛣 Ruta → B**.
- 📐 Corrección global de coordenadas al tocar/arrastrar con mapa rotado (rumbo ≠ Norte) en modo capas GIS, editor y mediciones.
- ✏️ Botón compacto **Edición** junto a la pestaña **Capas** en la barra inferior.
- 🏁 Grabación GPS: al iniciar con ruta activa muestra distancia al punto más cercano con opciones Seguir y grabar / Ruta nueva / Cancelar; al finalizar con <60% de solapamiento pregunta si guardar como recorrido o como ruta aparte (cancelar solo en el nombre descarta).
- 🔄 Re-sincronización de avance en ruta según el sentido de marcha al volver tras un desvío.
- ↗️ Botón **Convertir en ruta principal** en el detalle de un recorrido.
- 📌 Botón **Añadir punto solo a la grabación** separado del botón normal de añadir punto.
- 🪧 Botón estado **Giros automáticos** (≥50 m, ≥15°): al activar crea giros izq./der. (borrables individualmente desde su popup); al desactivar borra todos los giros de la ruta.
- 📄 Informe PDF de ruta y recorrido alineado en Web Mercator sobre el mapa base seleccionado, con iconos `S`/`M`, giros y POIs pequeños.

## Novedades en v1.8.44

- 🛡️ Filtro estricto de saltos GPS imposibles por actividad durante la grabación (25 km/h andar, 35 km/h correr, 75 km/h bici), incluso tras recuperación de señal.
- ⏱ Barra superior HUD: pulsa en **ETE** para alternar a **ETA** (hora estimada de llegada) y volver a **ETE**.

## Novedades en v1.8.43

- 🚗 Botón compacto de Google Maps con icono de coche + km · tiempo en todas las vistas (lista de rutas, tarjeta al pulsar ruta en el mapa, panel de ruta, ficha y punto).

## Novedades en v1.8.42

- 🗺 Botón Maps con distancia/tiempo en coche al inicio de la ruta en la cabecera del panel de ruta (siempre visible) y en cada tarjeta de la lista de rutas.

## Novedades en v1.8.41

- 🗺 Botón Google Maps en el panel de POI, en la foto de galería y en ruta/ficha (la ruta abre indicaciones en coche al punto de salida).
- 🚗 Distancia y tiempo estimado en coche desde tu GPS en la ficha de ruta y de punto.
- 🏃 Botón Actividades en la lista de rutas con recorridos (filtra la pestaña Actividades por esa ruta).

Novedades en `v1.8.40`:
- **Contraste corregido en campos de texto de IA (Análisis de Actividades y GPS en vivo)**: ahora usan el mismo patrón de colores y bordes que **Ruta** y **Biblioteca** (`var(--bg-surface)`, `var(--bg-surface-alt)`, `var(--ink-primary)`, `var(--border-subtle)`), asegurando perfecta legibilidad tanto en tema oscuro como claro
- **Nueva gráfica de evolución en panel aparte (`#actMetricsChartModal`)**: accesible desde el botón **`📈`** de la barra de **Actividades** y desde **`📈 Gráfica`** en la barra de selección (`#actCompareBar`); permite elegir **hasta 3 campos** de la tabla de análisis (35 métricas numéricas), alternar escala **Norm.** (independiente por serie) / **Real**, consultar valores exactos al tocar o deslizar sobre la gráfica, ver tarjetas resumen (*Ini → Fin*, Δ%, *Mín/Med/Máx*) y la tabla cronológica de las actividades seleccionadas

Novedades previas en `v1.8.39`:
- **Nueva categoría `Actividades` en General (`cat-actividades`)**: asignación manual de tus rutas habituales sin palabras clave automáticas
- **Detección automática ≥95 % al subir un GPX en Ruta**: si el archivo GPX coincide en un 95 % o más con alguna ruta de la categoría **Actividades**, pregunta si guardarlo como **recorrido** dentro de esa ruta o como **ruta aparte** (tanto desde selector de archivos como al abrir/compartir GPX desde otras apps)
- **Filtro `🏅 Solo Act.` en Actividades**: checkbox para mostrar únicamente actividades pertenecientes a rutas de la categoría **Actividades**
- **Botón `🏃 Actividades` en rutas con recorridos**: disponible tanto en **Ruta activa** (cabecera de Recorridos) como en **Ficha**; salta directamente a la pestaña **Actividades** filtrada por esa ruta, con barra superior y botón **`↺ Ver todas`** para resetear el filtro
- **Vista tabular completa en Actividades (`📊 Tabla`)**: conmutador **Tarjetas / Tabla** con todos los datos de análisis (distancia, tiempos, velocidades, ritmo, GAP, D+/D−, VAM, pulso/zonas, calorías, cadencia, TRIMP, TSS, IF, potencia, VO₂max, eficiencia, deriva GAP:FC, durabilidad, split, CV%, recuperación FC y RPE/sRPE), desplazamiento horizontal suave, primera columna fija y ordenación por cabeceras

Novedades previas en `v1.8.38`:
- **Análisis posterior deportivo completo (sin cambios en vivo ni en senderismo normal / Modo Simple)**:
  - **Zonas HR `Z1–Z5` corregidas y ponderadas por tiempo real `dt`**: arreglado el bug de zonas a `0%` en **Ficha** (`#routeStatsModal`), añadidos umbrales opcionales en **Ajustes** (`FCmáx real`, `LTHR`, `Equipo kg`), deriva cardíaca ajustada a pendiente (`GAP:FC` / `Potencia:FC`), caché LRU de métricas y PRs separados por deporte
  - **Gráficos multi-métrica y ergonomía móvil**: chips **`+Ritmo` / `+GAP` / `+FC`** en modo `Altura` (máx. 2 simultáneos, ocultos en Modo Simple), formato automático `min/km` en andar/correr y `km/h` en bici, ***pinch-to-zoom* con 2 dedos**, paddings dinámicos para `360×800`, tooltip fijo sin recortes y fix del split de progreso con zoom/downsampling
  - **PMC 42 días + Foster 7d + Polarización 80/20** en **Actividades** (Modo Experto) y **comparador `#routeAnalyticsModal` abierto desde 1 sola sesión** con primera columna fija (`sticky`)
  - **Recuperación diaria (Google Health Connect)**: lectura de **Sueño** (profundo/REM), **FC en reposo** y **HRV RMSSD** con índice `0–100` vs línea base personal de 28 días + `TSB`, sparkline de 14 días y entrada manual de respaldo (`✏️`)
  - **Objetivos semanales/mensuales** con barras de progreso y racha, **RPE `1–10`** en Ficha y enriquecimiento del **Asistente IA de Actividades** con recuperación, objetivos y RPE
  - **Segmentos 100 % automáticos y deterministas (`js/segments.js`)**: partición fija por distancia (`250 m / 500 m / 1 km / 2 km / 5 km`) o por **cambios de pendiente** (`↗ Subida` / `➡ Llano` / `↘ Bajada` + `Cat. 1–4`), alineados entre ejecuciones con etiqueta `★ PR`

Novedades previas en `v1.8.37`:
- **Capa meteorológica y viento se apagan al desactivar o cambiar de ruta**: al pulsar **⏹ Desactivar** (o al activar otra ruta distinta), se limpian y ocultan automáticamente la capa meteorológica temporal, las flechas de viento y los avisos de lluvia/puesta de sol
- **Botón `★ Activar` / `★ Ruta activa` en la lista de rutas**: pulsar sobre la tarjeta de una ruta en **Biblioteca** ahora solo la muestra y encuadra en el mapa **sin activarla**; para activarla se usa el nuevo botón **★ Activar**, que en la ruta activa cambia a **★ Ruta activa** para ir directamente a su pestaña

Novedades previas en `v1.8.36`:
- **Eliminado botón duplicado `🤖 Analizar ruta con IA`** en la parte superior de **Ruta activa** (queda el botón **🤖** en la barra compacta de comandos)
- **Importar / Exportar movido al final de la pestaña Ruta activa** (`#detailImportExportCard`), dejando al principio la cabecera, controles, comentarios, recorridos y puntos

Novedades previas en `v1.8.35`:
- **Barra compacta de iconos y controles arriba en Ruta activa (`#panel-detail`)**: los botones principales pasan a una barra de comandos solo con iconos (sin texto) — **📋** Ficha, **🤖** IA, **⏹** Desactivar, **⇄** Sentido, **↩** Volver atrás, **✏️** Editar, **➕** Nueva, **📖** Exportar diario de ruta (icono de libro), **🗺** Maps y **🗑**/ojo tachado (eliminar u ocultar ruta) — y se suben junto a **Meteo**, **Previsión del recorrido**, **GeoTag**, **Offline**, **Salud** y **DEM**, dejando **Comentarios** justo encima de **Recorridos** y **Puntos**. En modo **Simple** muestra una única fila limpia de 5 iconos
- **Controles de giros y avisos trasladados a Ajustes (`🎨 Color y marcas`)**: **🪧 Ver giros**, **🔔 Aviso POI** y **🔊 Aviso giros 50m** pasan a ser ajustes globales junto al color y modo de trazado de la ruta, aplicándose a todas las rutas

Novedades previas en `v1.8.34`:
- **Ficha completa sin activar la ruta (`#routeStatsModal`)**: al pulsar **📋 Ficha** desde la Biblioteca o desde el panel flotante del mapa, la ficha muestra además de todas las estadísticas el resumen, categorías, descripción, vista previa, acciones (**📍 Encuadrar**, **🤖 IA**, **🗺 Maps ↗**), fotos decorativas, comentarios Markdown con fotos y minimapas intercalados, recorridos guardados (con cambio de ficha), POIs con foto/descripción/enlaces y **📍 Mapa**, y giros/indicaciones — todo **sin activar** la ruta. El botón inferior pasa a llamarse **★ Activar ruta**
- **Botón `Ver` renombrado a `Lista` y `Ficha` destacada**: en el panel flotante de ruta (`#mapRouteInfoCard`) el botón **Ver** pasa a **Lista** junto al botón destacado **Ficha** (todo ajustado a `360 px` sin desbordamiento); en el panel de POI (`#poiContextOverlay`) y el popup público de POI el botón **📋 Ver** pasa a **📋 Lista**
- **Visor de fotos por encima de modales**: `#lightboxModal` con `z-index: 9950` para abrir cualquier foto desde dentro de la Ficha o de los modales de IA, y cierre automático de Ficha al pulsar **📍 Mapa** / **🎯 Ver aquí**

Novedades previas en `v1.8.33`:
- **Formato Markdown real en los comentarios de ruta**: encabezados, negritas, cursivas, listas, citas, tablas desplazables, código y enlaces clicables renderizados directamente dentro del comentario (sin mostrar `**`, `###` ni `|---|`)
- **Fotos y minimapas estáticos intercalados en el texto**: las imágenes Markdown (`![título](url)`), las fotos locales insertadas con el botón **📌** (`photo:N`), el botón **🗺 +Mapa ruta** (`route-map`) y los enlaces de Google Maps / OpenStreetMap / `geo:` o coordenadas `(lat, lon)` se muestran en el punto exacto donde aparecen en el texto, usando minimapas ligeros de teselas OSM (sin instancias extra de Leaflet) con botón **🎯 Ver aquí** y visor Lightbox. Las fotos/enlaces ya incrustados en el texto no se duplican ni arriba ni al final del comentario
- **Limpieza automática de artefactos de ChatGPT y portapapeles HTML en Android**: elimina tokens internos (`entity`, `cite`, `turn0search`, `【…†…】`, `utm_source=chatgpt.com`) y añade lectura `MainActivity.readClipboardHtml()` para conservar estructura, imágenes y enlaces al copiar desde el navegador; las vistas previas en la tarjeta del mapa y el PDF usan texto limpio sin símbolos de formato

Novedades previas en `v1.8.32`:
- **Pre-relleno compacto por URL en los 4 asistentes de IA**: **Ruta activa** (`#btnDetailOpenAi`), **tarjeta de ruta en Biblioteca**, **Biblioteca IA**, **GPS en vivo IA** y **Actividades IA** envían ahora una versión compacta cuando el prompt completo supera el límite de URL (`7600` caracteres), manteniendo el prompt completo copiado en el portapapeles
- **Autopegado automático al volver del navegador de IA (`MainActivity.onWindowFocusChanged`)**: al regresar a geoData se lee el portapapeles de forma automática (ignorando el prompt saliente recién enviado):
  - En **Biblioteca IA** y **GPS en vivo IA**, si el portapapeles contiene un bloque `GEODATA_FILTER`, se pega directamente en el cuadro de filtro (además se añade botón manual **📋 Pegar**)
  - En **Analizar ruta con IA**, se pega directamente la última respuesta en **Guardar respuesta de la IA**, extrayendo enlaces y vistas previas de fotos y abriendo el panel multimedia
- **Cierre automático al ejecutar filtro**: al pulsar **Ejecutar filtro en Biblioteca** o **Aplicar filtro en Biblioteca**, se cierra automáticamente el modal del asistente para ver las rutas filtradas al instante

Novedades previas en `v1.8.31`:
- **Reclasificación estricta de las categorías precargadas (`catalogVersion = 4`)**: eliminadas las mezclas entre provincias y comarcas (p. ej. **Sanlúcar y Doñana** pasa de 72 a 14 rutas sin rutas de Huelva ni Portugal). Ahora las categorías regionales aplican `zoneMatch`, `bbox` geográfico y palabras clave limpias (sin buscar en comentarios ni descripciones de POI), migrando automáticamente el estado guardado y conservando las categorías personalizadas del usuario
- **Fotos representativas ligeras y comentarios multimedia sin POI (`292/292` rutas)**: añadidas **335 fotos JPEG** progresivas (`240×144`, `quality=55`, **1,98 MB** totales) procedentes de **Wikimedia Commons / Wikipedia** en `thumbs/photos/` e integradas como comentarios decorativos (sin crear POIs) con enlace a Wikipedia. Visibles en una franja horizontal en `#mapRouteInfoCard` (parte superior en móvil) y en `#panel-detail` con visor Lightbox. El formulario **Añadir comentario** admite ahora varias fotos decorativas comprimidas y enlaces clicables opcionales, además de borrado de comentarios propios
- **Guardar respuesta de la IA como comentario multimedia en la ruta**: al abrir el navegador desde **Analizar ruta con IA**, se despliega automáticamente el panel **«📥 Guardar respuesta de la IA en esta ruta (fotos y enlaces)»** con **Pegar del portapapeles** (puente nativo `MainActivity.readClipboardText()` + Web Clipboard API), extracción automática de texto limpio, enlaces y URLs de imagen, adjunto de fotos locales comprimidas y guardado directo en la ruta (o recorrido activo)
- **Créditos actualizados**: añadida atribución de **Wikimedia Commons** en **Ajustes → Fuentes, créditos y licencias** y en `README.md`

Novedades previas en `v1.8.30`:
- **Fuentes, créditos y licencias en Ajustes y `README.md`**: añadida la tarjeta desplegable **«📜 Fuentes, créditos y licencias»** (`#settingsAttributionCard`, visible tanto en modo **Simple** como **Experto**) con atribución y licencias de OpenStreetMap (ODbL 1.0 / CC BY-SA 2.0), OpenTopoMap, Esri World Imagery, Waymarked Trails, IGN España (CC BY 4.0), Catastro, red pública de senderos (Junta de Andalucía, Diputaciones de Cádiz y Huelva, FFE), Wikipedia ES/PT (CC BY-SA 4.0), Open-Meteo (Copernicus DEM 30 m, CC BY 4.0), SRTM, Nominatim, Photon y Overpass

Novedades previas en `v1.8.29`:
- **Rejilla alineada `3×3` en la pestaña inferior de Visualización de POI**: los 9 tipos de POI se muestran ahora en filas y columnas (`repeat(3, minmax(0, 1fr))`) con todos los checkboxes alineados vertical y horizontalmente (`colDiffs: 0 px`, `rowDiffs: 0 px`)
- **Modo Simple ampliado en Visualización de POI**: aprovechando el espacio libre al ocultar el selector de origen y la barra de filtros de ruta, las celdas (`30 px`), iconos/texto (`12,5 px`) y checkboxes (`18×18 px`) se muestran más grandes y cómodos de pulsar

Novedades previas en `v1.8.28`:
- **Pre-rellenado de URL en el asistente IA de Biblioteca**: ampliado `MAX_AI_URL_LENGTH` a `7.600` caracteres, añadido fallback automático compacto en dos niveles cuando el prompt completo supera el límite de URL (manteniendo siempre el prompt completo en el portapapeles) y actualizado el encabezado a `RUTAS SELECCIONADAS`
- **Icono de ruta y botones superiores dinámicos en el mapa**: sustituido `👁` por un icono SVG de ruta en `#btnShowVisibleAreaRoutes`. Los botones superiores (ruta, limpiar, galería, capas, POI e IA) se redimensionan automáticamente al mayor tamaño que permita el ancho de pantalla —recalculándose al abrir, girar, cambiar tamaño o alternar módulos de visibilidad— hasta el tope de los botones laterales (`40 px` en móvil / `42 px` en escritorio), manteniendo fijos los selectores de **Mapa** y **Rumbo/Brújula**

Novedades previas en `v1.8.27`:
- **Asistente IA de Biblioteca solo con rutas seleccionadas**: el botón `🤖 IA` de Biblioteca analiza únicamente las rutas marcadas con checkbox (`state.selectedMapRouteIds`), e incluye el filtro fijo de categorías en el resumen de contexto. Si no hay ninguna seleccionada, abre el asistente en modo guiado vacío para construir un filtro
- **Filtro fijo global de categorías en Ajustes**: nuevo desplegable **Filtro fijo de categorías** dentro de **Ajustes → Visibilidad** (`#settingsGlobalCatDetails`, persistido y con botón `↺ Todas`). Limita globalmente las rutas frecuentes (Biblioteca, búsquedas cercanas/A↔B y Actividades) y sus POIs asociados (sin afectar a Cronología). Si se marca solo 1 categoría, Biblioteca oculta las pestañas regionales y muestra únicamente esa categoría más las automáticas (`Recientes`, `Tracks`, `Mis Rutas`, y `Cronología` si está visible)

Novedades previas en `v1.8.26`:
- **Navegador integrado (Chrome Custom Tabs) para los modos IA**: nueva opción en **Ajustes → Asistente IA** (**Navegador externo: No / Sí**). Por defecto (`No`) abre la IA en una pestaña integrada dentro de `geoData` con tu sesión de Chrome (sin bloqueos de login ni Cloudflare) y vuelta instantánea al mapa con `✕`; en `Sí` abre el navegador externo completo
- **Pre-rellenado automático en URL (`?q=...`)**: nueva opción en **Ajustes → Asistente IA** (**Pegado en URL: Sí / No**). Por defecto (`Sí`), copia siempre el prompt al portapapeles y además lo pre-rellena automáticamente en la URL cuando cabe (~3.600 caracteres) para `chatgpt.com`, `claude.ai`, `perplexity.ai`, `copilot.microsoft.com` o cualquier URL personalizada con `{prompt}`

Novedades previas en `v1.8.25`:
- **Corrección de «Limpiar pantalla»**: `clearAllRoutesSelection()` limpia ahora incondicionalmente rutas, POIs, galería, capas temporales/overlay y el estado de selección (`allSelected` / `showAllOnMap` / `selectedMapPoiUids`); además `poiUi.allSelected` pasa a `false` por defecto y el modo Simple ya no auto-selecciona ni redibuja rutas en segundo plano al mover el mapa o renderizar la lista
- **Checkboxes de rutas y `Todas / Ninguna` visibles en ambos modos**: restaurados los checkboxes individuales de cada ruta (`.route-vis-wrap`) y el checkbox general `Todas / Ninguna` (`#chkSelectAllCategory`) en modo **Simple** y **Experto** (manteniendo ocultos en Simple «En pantalla» y los selectores de tipo/orden)

Novedades previas en `v1.8.24`:
- **Nuevo modo interfaz `Simple / Experto`** en **Ajustes** (`#settingsUiMode`): cambia solo la visibilidad de módulos al alternar (guardando y restaurando la configuración de módulos de Experto) sin tocar el resto de ajustes
- **Biblioteca en modo Simple**: muestra únicamente categorías, botón `🤖 IA` y la lista de rutas del área visible en pantalla, todas seleccionadas en el mapa y ordenadas por fecha descendente sin checkboxes, barra de selección ni selector de orden
- **Importar / Exportar / Análisis IA al principio de Ruta Activa (en todos los modos)**: `#detailImportExportCard` pasa a ser la primera tarjeta de `#panel-detail`; en modo Simple muestra solo **Importar GPX** y **Análisis IA**
- **Ruta Activa esencial en modo Simple**: mantiene **Ficha**, **IA**, **Desactivar**, **Cambiar sentido**, **Volver atrás**, **Comentarios**, **Recorridos** y **Puntos**, ocultando edición, meteo, GeoTag, offline, salud y DEM
- **Visualización POI simplificada**: en modo Simple oculta el selector de origen (fijándolo en `Todos`), los filtros de biblioteca y el botón de reset de rutas
- **Ajustes esenciales en modo Simple**: conserva únicamente **Modo interfaz**, **Visibilidad de módulos** (pudiendo reactivar POI, Actividades, Capas o Cronología), **Accesos** (Ayuda, Tema claro/oscuro) y **Actualizar App**

Novedades previas en `v1.8.23`:
- **Botón `🤖` IA en la barra superior del mapa**: reubicado entre la visibilidad de POIs (`📍`) y el selector de capa base (`#mapLayerSelect`), con ajuste compacto para evitar solapamientos en pantallas de `360 px`
- **Reset rápido de filtros de POI**: nuevo botón `↺` en la pestaña **POI** (`#btnPoiResetFilters`) y `↺ POI` en la pestaña inferior **Visualización** (`#btnBtmResetPois`) que limpia texto, origen, categorías y fechas
- **Ocultar Cronología oculta también sus POIs y su opción de origen**: al desmarcar Cronología en **Ajustes → Visibilidad**, se elimina `🕒 Cronología` de los selectores `#poiSourceFilter` y `#btmPoiSourceFilter` y se filtran todos los POIs creados por cronología incluso con el filtro en `Todos`
- **Acciones de Ruta agrupadas en la barra de selección POI**: el botón de desmarcar ruta (`✕`) se mueve junto a sustituir (`🔄`) y añadir (`➕`) dentro de un único recuadro **`Ruta`** (`#poiRouteActionsGroup`)
- **Filtro de fechas Alta/Modif. en una sola línea**: compactado `#poiDateField`, `#poiDateFrom`, `#poiDateTo` y `#btnPoiClearDates` en `.poi-date-filter-row` sin desbordar ni saltar de fila en móvil
- **Modo deportivo fijo en Ajustes (`Andar` / `Bici` / `Correr`)**: nuevo selector `#settingsLockedActivityMode` que oculta los selectores de modalidad en biblioteca, búsqueda, detalle, editor y actividades, filtra rutas y actividades a ese modo (dejando aparte las **Cronologías**), y asigna esa modalidad por defecto al crear, grabar o importar rutas

Novedades previas en `v1.8.22`:
- **Navegación de Cronología en una sola fila y por colores**: selector de fecha más compacto (`92–122 px`) y botones `«Mes`, `‹Día`, `Hoy`, `Día›`, `Mes»` alineados en una única fila incluso en pantallas de `360 px`, con colores diferenciados (mes neutro, día en morado y `Hoy` en ámbar)
- **Gesto deslizable para cambiar de día**: deslizar el dedo hacia la izquierda sobre cualquier punto de la pestaña inferior de Cronología (Modo Día) pasa al día anterior (`‹Día`) y hacia la derecha pasa al día posterior (`Día›`), sin interferir con el colapso vertical ni disparar clics accidentales
- **Ordenación en detalle de Sitios visitados**: nuevo selector `#cronoPlacesSort` persistido con **🕒 Reciente ↓**, **🔢 Nº veces ↓**, **🔤 A–Z ↑** y **🏷 Tipo ↑**, mostrando categoría y última fecha en cada fila

Novedades previas en `v1.8.21`:
- **Panel unificado de POI (pantalla + detalle) y paridad en Cronología**: pulsar un marcador POI en mapa (Biblioteca, Rutas, **Cronología Modo Día** o **Cronología Modo Sitios**) abre directamente el mismo panel unificado (`#poiContextOverlay`) sin popup intermedio ni botón redundante `🔎 Detalle`, con secciones separadas de **🕒 Cronologías** y **🗺 Rutas asociadas** clicables (al pulsar una cronología salta directamente a ese día en Modo Día) y botón **`📋 Ver`** para localizar y resaltar el POI en la lista (incluso si está fuera del radio actual)
- **Nuevo filtro de origen `🕒 Cronología`**: añadido tanto en la pestaña **POI** (`#poiSourceFilter`) como en la pestaña inferior **Visualización** (`#btmPoiSourceFilter`), sincronizados entre sí y excluyendo los POIs creados por cronología de `⭐ Biblioteca` y `🗺 De rutas` (mostrando badge `🕒 Crono.`)
- **Fechas clicables en barra inferior de Cronología (Modo Sitios)**: cada visita desplegada permite saltar en un toque al día correspondiente

Novedades previas en `v1.8.20`:
- **Resolución multifuente de nombres en Cronología (conservando enlace Google Maps)**: si Google Maps no devuelve nombre para un `placeId` (`Lugar Google (ChIJ...)`), ahora recurre automáticamente a Overpass OSM (65 m), Nominatim, Photon y Android `Geocoder` (y dirección legible como último recurso) **sin perder nunca `googlePlaceId` ni el enlace `query_place_id=...` a Google Maps**
- **Mayor tasa de importación desde Google Timeline**: eliminado el descarte fijo de estancias `< 30 min` (nuevo campo editable `Dur. mín. (m):`, por defecto `10 min`), se calcula `Math.max` entre la probabilidad de `visit` y `topCandidate` (y los campos de confianza de Takeout) para no perder visitas válidas en zonas densas, y se muestra el desglose de estancias filtradas (`< min`, `prob. < %`, `GPS débil`)
- **Enriquecimiento ampliado y cancelable**: límite subido de `120` a `300` POIs, botón `🔍 Completar nombres (N)` convertible en `⏹ Detener (i/N)` con guardado cada `5` lugares, y cabecera EU `SOCS` + respaldo HTML (`og:title` / `itemprop="name"`) en Android

Novedades previas en `v1.8.19`:
- **Almacenamiento principal ampliado en IndexedDB (100 MB+ / GB)**: migración automática desde el límite fijo de ~5 MB de `localStorage` a `IndexedDB` (`geodata_primary_idb_v1`) para cronologías, fotos de POIs, rutas propias, recorridos, miniaturas, caché DEM y capas GIS (con `navigator.storage.persist()` y liberación del espacio antiguo de `localStorage`)
- **Panel «🗄️ Almacenamiento (IndexedDB)» en Ajustes**: muestra el espacio total usado/disponible y el desglose exacto por bloque (**Cronologías**, **Fotos incrustadas en POIs**, **Miniaturas de mapa**, **Rutas propias**, **Actividades/Salud**, **Capas GIS** y **Caché DEM**)
- **Botones de optimización**: `🧹 Miniaturas` limpia miniaturas regenerables sin perder rutas, POIs ni fotos; `🗜 Comprimir fotos` re-comprime fotos incrustadas >90 KB a JPEG máx. 960 px para ahorrar espacio

Novedades previas en `v1.8.18`:
- **Corrección de borrado y reimportación en Cronología**: `deleteChronologyByDateRange()` invalida ahora la caché por fecha (`invalidateChronologyDateIndex()`), limpia `deletedRouteIds` y resetea `currentStay`; `getOrCreateChronologyRoute()` valida que el registro en caché siga existiendo en `state.userRoutes` para poder reimportar días borrados sin bloqueos
- **Estancias ligeras (`●` naranja) siempre visibles y para cualquier visita sin POI**: las visitas por debajo del umbral de probabilidad, sin `placeId`/nombre de Google o con creación de POI desactivada se conservan como marcas ligeras de estancia (con llegada, salida y duración), se muestran con un marcador naranja de alto contraste sobre la línea morada y se incluyen aunque el día no tenga track
- **Regla estricta Google-only vs cronología interna**: las importaciones de Google Timeline solo crean/enriquecen POIs desde Google (`googleOnly: true`, sin inventar lugares desde OSM/Nominatim), y la cronología interna en vivo solo crea POI si encuentra un lugar real con nombre (`requireNamedPoi: true`, sin convertir calles en POIs); en caso contrario registra una estancia ligera

Novedades previas en `v1.8.17`:
- **Resolución real de lugares desde Google Maps (sin API key)**: nuevo puente nativo `resolveGooglePlace()` en Android que consulta la ficha de Google Maps a partir del `placeId` (`ChIJ...`) y extrae nombre real, tipos/categoría en español, resumen editorial de Google, valoración/reseñas, dirección y web (con respaldo en Google Places API si hay clave y Nominatim/Photon/Overpass en web)
- **Botón `🔍 Completar nombres Google (N)` en Cronología**: permite enriquecer en un toque los POIs ya importados que quedaron como `Lugar Google (ChIJ...)` o sin descripción, actualizando nombre, categoría, descripción, comentarios de visita y enlaces ocultos
- **Corrección de llamadas rotas a `searchPublicPois`**: el registro en vivo de estancias de cronología y el botón `+ Info Maps / Senderos` del modal manual de POI usan ahora el nuevo resolutor unificado de Google Maps / web

Novedades previas en `v1.8.16`:
- **Categorías, nombres y descripciones corregidos en lugares importados de Google Timeline**: `inferChronoCategoryFromText()` usa ahora las categorías reales de `POI_CATEGORIES` (ej.: escuelas, universidades e idiomas → `museos`/Cultura en lugar de `naturaleza`), y al importar con creación de POIs se enriquecen automáticamente los nombres genéricos (`Lugar Google (...)`) con Nominatim/GeoServices (nombre, categoría, descripción y enlaces ocultos de Wikipedia/web/Maps)
- **🏠 Casa y 🏢 Trabajo configurables en Cronología (excluidos de POIs)**: nueva tarjeta en la pestaña Cronología para fijar o borrar Casa y Trabajo desde GPS o centro del mapa; detecta automáticamente `INFERRED_HOME` / `INFERRED_WORK` y proximidad sin saturar la biblioteca de POIs
- **Marcas ligeras de estancia (`●`, `🏠`, `🏢`) en mapa, panel, barra inferior y PDF**: las estancias de Casa, Trabajo o sin POI cercano se guardan como marcas ligeras con llegada, salida y duración (azul `🏠`, ámbar `🏢`, círculo naranja grande `●`), con popup escueto y sección dedicada en el informe PDF del día

Novedades previas en `v1.8.15`:
- **Contexto enriquecido en el Asistente IA de Biblioteca**: cada ruta incluye ahora métricas completas (distancia, desnivel +/−, cota, duración, velocidad), tramos/perfil resumido y pendiente máxima, inicio, descripción/notas, POIs y comentarios (hasta 150 rutas aprovechando el contexto amplio de la IA)
- **Arranque limpio en tu GPS**: la app ya no carga por defecto «Corre, corre... Guadiana»; al iniciar solo encuadra si hay una grabación interrumpida o una ruta activa guardada, y si no, arranca con pantalla limpia centrada en el GPS del móvil a zoom normal
- **Orden «Seleccionadas» en Biblioteca y POI**: nuevo criterio al principio de ambos desplegables que coloca primero las rutas o POIs seleccionados y se activa automáticamente cuando se seleccionan elementos mediante filtros, el botón `👁` o el asistente IA

Novedades previas en `v1.8.6`:
- **Asistente IA de Biblioteca ampliado a 150 rutas con aviso desde 40**: si hay más de 40 rutas seleccionadas avisa de que puede tardar o dar resultados poco concluyentes y recomienda construir primero un filtro — **Aceptar** continúa con las rutas (hasta 150) y **Cancelar** abre el panel en vacío enfocado en el campo de criterio para pedir el filtro `GEODATA_FILTER` y pegarlo en Biblioteca

Novedades previas en `v1.8.5`:
- **Asistente IA en Biblioteca (`🤖 IA`)**: envía un resumen compacto (máx. 25 rutas para no saturar el contexto) de las rutas filtradas y filtros activos (desmarcable si solo quieres pedir un filtro nuevo), checkboxes de consulta + `Marcar todos / nada`, pregunta propia, botón `🌐 Abrir navegador` y cuadro **«Pegar filtro / selección devuelto por la IA»** con `▶ Ejecutar filtro en Biblioteca` que aplica automáticamente el bloque `GEODATA_FILTER`
- **Ayuda ilustrada (`ayuda.html` y `Guia_geoData_GPS.pdf`)**: incorporadas capturas reales de la pantalla principal y de cada pestaña en los apartados correspondientes

Novedades previas en `v1.8.4`:
- **Botón `🤖 IA` en la cabecera de `Ruta activa`**: acceso directo junto a `📋 Ficha` y `⏹ Desactivar`
- **Panel previo del asistente IA configurable**: checkboxes para los 8 apartados del informe (todos activos por defecto) + `Quitar / poner todos`, campo editable para preguntas concretas (ej.: *«¿Va a llover?, ¿hay sombra?, ¿hay un puente romano cerca?...»*), vista previa en vivo y botón `🌐 Abrir navegador` que copia los apartados marcados + pregunta al portapapeles y abre la IA configurada

Novedades previas en `v1.8.3`:
- **Asistente «Analizar ruta con IA» (sin API ni claves)**: nuevo botón `🤖 IA` en la tarjeta flotante de ruta, en `Biblioteca` y en `Ruta activa`. Construye un informe estructurado con datos reales de la ruta, geometría simplificada, POIs/capas GIS cercanas y posición GPS si está activa (sin datos personales), lo copia al portapapeles, abre la URL configurada en `Ajustes` (por defecto `https://chatgpt.com/`) en navegador externo/flotante y permite copiar de nuevo, editar preguntas o compartir vía Android
- **Tarjeta flotante de ruta más práctica**: permanece visible al pulsar en espacio en blanco o un POI, se cierra con `✕`, `📚 Ver`, `🙈 Ocultar` o `⋮`, y reserva el hueco de `⋮` en una sola fila de botones sin saltos de línea
- **Panel inferior `👁` limpio**: oculta los controles `+`/`−` de zoom de gráfica en pestañas no gráficas (`👁`, `Capas`, `Crono.`, `GPS`)

Novedades previas en `v1.8.2`:
- **Botón `👁` respeta categoría y filtros de Biblioteca**: ya no resetea a categoría general `Todas`; muestra solo las rutas que cumplen la categoría y filtros actuales en el área visible
- **Filtrado real de POIs de rutas (mapa y lista)**: los POIs pertenecientes a rutas ahora respetan los filtros activos (categorías, origen y texto) tanto desde la pestaña `POI` como desde la pestaña inferior `👁`, y al usar `En pantalla` se muestran todos los POIs visibles sin recorte por radio
- **Tarjeta flotante de ruta compacta y arriba**: fijada en la parte superior del mapa para dejar más espacio visible, sin chips de categoría, botón `⋮` solo en la ruta activa y carga automática DEM del perfil de elevación si faltan datos

Novedades previas en `v1.8.1`:
- **Cronología indexada por fecha**: conectado `getChronologyRouteByDateFast` / `invalidateChronologyDateIndex` al motor de cronología para búsquedas y renderizado diario instantáneo
- **Mapas**: recuperado `🥾 Senderos (WMT)` y retirado `Transporte Público`
- **Convertir en recorrido desde Biblioteca**: botón `↪` en todas las tarjetas normales de ruta (además de en Duplicadas)
- **Sincronización natural Pantalla ↔ POI / Biblioteca**: nuevo filtro `En pantalla` en Biblioteca y selección de POIs visibles
- **Panel inferior sin botón `Ocultar` + nueva pestaña `👁` de filtros**: deslizar hacia abajo (≥60% de altura) oculta el panel y tocar cualquier pestaña lo reabre; corregido el bug tras guardar en el editor de rutas; nueva pestaña inferior `👁` sincronizada con filtros de POI, resumen de filtros de ruta y botón `↺ Reset rutas`
- **Tarjeta de ruta en mapa enriquecida**: mini perfil de elevación SVG, cuadro desplazable con comentarios y POIs, y botones `Ocultar`, `Ficha`, `Ver` (en Biblioteca) y `⋮` (ir a `Ruta activa`)

Novedades previas en `v1.8.0`:
- **Optimización energética y de rendimiento para salidas largas**: persistencia incremental GPS en IndexedDB (`geodata_rec_draft_v1`) y disco nativo (`rec_buffer.ndjson` en `GpsRecordingService`), estadísticas `O(1)` durante grabación (`statsAcc`), simplificación de polilíneas Douglas-Peucker según zoom, actualización ligera en `applyFollowPosition()` sin recrear capas estáticas, actualización diferencial DOM agrupada con `requestAnimationFrame()`, suspensión al apagar pantalla (`visibilitychange`), caché LRU en memoria de teselas (`offline-tiles.js`) y reducción min-max en gráficas (`charts.js`)
- **Previsión meteorológica y análisis solar/viento DEM en `Ruta activa`**: selector de fecha y hora de salida con temperatura, sensación térmica, viento/rachas, probabilidad de lluvia, puesta de sol, caché por zona/fecha (30 min) y estimación de horas de sol y sombra (DEM y cobertura de bosque/pinar)
- **Rutas y POIs duplicados + convertir en recorrido**: buscador de rutas con trazado ≥97% idéntico agrupadas consecutivamente con opción `↪ A recorrido` para moverla dentro de otra ruta; buscador de POIs duplicados que excluye referencias compartidas y puntos con contenido distinto
- **Categorías reorganizables y eliminación segura**: botones `◀`/`▶` para reordenar categorías dentro de su grupo, renombrado y borrado que nunca elimina rutas ni contenido
- **Mapas limpios, tooltip de gráfica y límite de 500 puntos**: eliminados `Modo Oscuro`, `Híbrido` y `Senderos`; tooltip de gráfica movido por encima de las pestañas para no tapar la curva; aviso claro si se intenta mostrar >500 POIs simultáneamente

Novedades previas en `v1.7.2`:
- **Compartir rutas en `Ruta` como KMZ (con fotos en miniatura), GPX y PDF completo**: nuevos botones `⬇ PDF`, `📤 KMZ`, `📤 GPX` y `📤 PDF` junto a la exportación, generando informe PDF con mapa/trazado, perfil, estadísticas, comentarios, POIs y miniaturas y abriendo el selector nativo de Android (WhatsApp, Dropbox, Gestor de ficheros, etc.). Se elimina la caja obsoleta de enlace y botón copiar en `Ajustes`
- **Abrir y recibir `.gpx` desde otras apps y gestores de archivos**: `geoData GPS` aparece en «Abrir con» (`ACTION_VIEW`) y «Compartir» (`ACTION_SEND`) para archivos GPX, importando la ruta y poniéndola activa automáticamente
- **Selector desplegable compacto de mapas (`#mapLayerSelect`)**: sustituye a los botones fijos para dejar espacio al botón de visibilidad de POIs, añadiendo `🌙 Modo Oscuro` (CartoDB Dark Matter), `📐 Catastro / Límites`, `🥾 Senderos` (Waymarked Trails), `🛰 Híbrido (Sat.+Etiq.)`, `🇪🇸 IGN España` y `🚌 Transporte Público`
- **Silenciar aviso de giro con un toque**: al pulsar sobre el cartel grande `#dirAlertBanner` o sobre el icono del giro en el mapa se detiene de inmediato el aviso sonoro de llegada
- **Añadir punto en pantalla (`📍`)**: selecciona por defecto el icono `ℹ️ Información` y sitúa el foco en los comentarios con todo el texto seleccionado para sobrescribir directamente al empezar a escribir

Novedades previas en `v1.7.1`:
- **Botón GPS como toggle «Centrar y seguir GPS»**: se activa automáticamente al empezar a grabar o seguir una ruta, se desbloquea al arrastrar el mapa a mano (permitiendo zoom con dos dedos sin desactivarse), vuelve a centrar al zoom actual y prioriza el GPS sobre el gemelo o la ruta
- **Panel inferior `GPS` optimizado**: etiqueta arriba a la izquierda y valor más grande centrado en los dos tercios derechos
- **Cursor GPS más grande + flechas de sentido más discretas + brújula compacta**: cursor mayor que las flechas de sentido e indicativo superior con cardinal de máx. 2 letras y grados (`N 0°`, `SO 225°`) sin la palabra «Rumbo»
- **Puntos de dirección asociados a la ruta**: nueva herramienta `🪧 Giro` solo editable/movible/borrable en `✏️ Editar ruta` (excluidos del buscador de POIs) con icono claro, comentario en letra grande, aviso sonoro fuerte y creciente desde 50 m, icono ampliado parpadeante y toggles en `Ruta activa` para ocultar indicaciones o desactivar avisos de POI/giros

Novedades previas en `v1.7.0`:
- **Desactivación limpia sin reasignar ruta**: al desactivar o quitar la ruta activa no se selecciona otra por defecto (`activeRouteId = null`)
- **Sentido temporal/definitivo y `↩ Volver atrás`**: permite invertir la ruta temporalmente (con confirmación durante seguimiento) o de forma definitiva, y crear una vuelta circular desde el track realizado o recorrido fusionando POIs con tramo hecho en gris y retorno delante en mapa y gráfica
- **Barra HUD en una línea + panel GPS en vivo mejorado**: `ETE` al próximo POI/meta ponderado por pendiente (penalización configurable en `Ajustes`), `DTW`, primeros 10 caracteres del `POI`, `D+ Pto` y subida sin unidades en una sola fila; en `GPS` inferior añade `V.Med` (sin contar pausas), `Vel`, `Hec/Qda` sin `km`, `D+ Res` y `ETE Fin`, centrados verticalmente, más sub-pestaña `Datos en vivo` en `Ajustes → Visibilidad`
- **Meteorología y alertas**: aviso de **🌅 Ocaso** (< 1 h antes de la puesta de sol), comprobación cada 30 min de lluvia y viento con polígonos de intensidad (probabilidad y mm/h) y flechas de dirección/fuerza del viento en capa temporal controlable desde `Ruta activa` y `Capas GIS` (`⬇ Debajo`/`⬆ Encima` y guardar como capa normal)

Novedades previas en `v1.6.12`:
- **Corrección en borrado masivo de POIs seleccionados**: lee de forma fiable las casillas marcadas en la lista (`getCheckedUnifiedPoiItems` con respaldo DOM y `routePlanPoiUids`), distingue claramente `🗑 Borrar filtrados` frente a `🗑 Borrar (N)` seleccionados en `#poiSelectionBar` y permite quitar también POIs públicos seleccionados

Novedades previas en `v1.6.11`:
- **Borrado masivo sobre elementos seleccionados en `Biblioteca` y `POI`**: botón `🗑 Borrar (N)` directo en la barra de selección de rutas (preguntando qué hacer con sus POIs igual que en borrado individual) y botón `🗑 Borrar` en la barra de selección de `POI` (quitándolos de todas las rutas donde estén y del todo si era la única), con confirmación previa y progreso en directo con botón `⏹ Parar`
- **Ahorro máximo de batería en Cronología e intervalos > 1 min**: prioriza caché reciente, ubicación pasiva y red/Wi-Fi (`NETWORK_PROVIDER` / `enableHighAccuracy: false`) sin despertar el chip GPS satélite salvo cuando no hay ubicación aproximada disponible

Novedades previas en `v1.6.10`:
- **Corrección definitiva de nombres al importar fotos como POI**: en `Ruta` (GeoTag fotos y galería→ruta) el punto se nombra `I_<kilómetro>` y en `POI` → `Biblioteca` (fotos y galería→biblioteca) se nombra `I<aammddhhmm>`, guardando el nombre del fichero en descripción y comentarios

Novedades previas en `v1.6.9`:
- **Nombres compactos en importación de fotos**: `I_<kilómetro>` al importar a rutas desde `Ruta` e `I<aammddhhmm>` al importar a biblioteca desde `POI`

Novedades previas en `v1.6.8`:
- **Nombre compacto `I_<kilómetro>` al importar fotos como POI**: tanto al geoetiquetar en `Ruta` como al importar fotos a `Biblioteca` desde `POI`, el punto se nombra `I_<kilómetro>` y el nombre del fichero se guarda en comentarios/descripción

Novedades previas en `v1.6.7`:
- **Más espacio en la barra inferior para `Capas` y `Crono.`**: eliminada la pestaña combinada `Alt+Vel` de la barra de gráficas inferior y establecida `Altura` como vista por defecto

Novedades previas en `v1.6.6`:
- **Centrado automático del mapa en GPS al grabar o seguir ruta**: el mapa se mantiene centrado en la posición actual tanto en modo `Norte` como en modo `Rumbo` mientras la pantalla está en primer plano (respeta arrastre manual durante 4 s, se reactiva al pulsar situar GPS y centra en la última posición al volver a primer plano)

Novedades previas en `v1.6.5`:
- **Botón `🚀 Actualizar app` reparado en APK Android**: ahora `initNativeAndroidUI()` siempre inicializa los listeners de actualización y versión desde el repositorio (mantiene SW desactivado en WebView nativo)
- **Cronología inteligente sin duplicar POIs**: la detección de estancias solo asocia un POI existente cercano de `Biblioteca` (≤ 100 m) sin crear nuevos puntos automáticamente
- **GeoTag fotos mejorado**: explicación movida a bocadillo de pulsación larga, confirmación previa antes de procesos largos, ventana de progreso en directo con botón `Cancelar` y pregunta de deshacer o mantener al cancelar
- **Fechas de alta/modificación y borrado masivo cancelable**: nuevos filtros por fecha de alta y modificación en `Biblioteca` y `POI`, borrado masivo por filtro con recuento exacto previo, 3 opciones de POIs al borrar rutas (exclusivos / dejar en biblioteca / borrar todos incl. biblioteca) y progreso cancelable
- **Pestaña inferior `🕒 Crono.`**: duplica los controles de navegación (`« Mes`, `‹ Día`, fecha, `Hoy`, `Día ›`, `Mes »`, `Encuadrar`, `Ocultar`) sincronizada con la pestaña superior y actualizando la capa del mapa al instante

Novedades previas en `v1.6.4`:
- **Buscador unificado en `Biblioteca`**: panel siempre abierto sin títulos intermedios, filas `A`/`B` compactas (asignables desde mapa, GPS o resultados de búsqueda), búsqueda unificada (`Biblioteca` / `Públicas`) para cercanía y `A ↔ B` en cualquier sentido, y aviso para añadir a la lista o resetear
- **Constructor `+pie` / `+bici` multi-opción**: selector de preferencia (`Varias`, `Más corta`, `Menos pendiente`, `Evitar carretera`, `Senderos / pistas`) con cálculo combinado OSRM + BRouter y etiquetado automático en ficha y comentarios
- **Ordenación por fecha (recientes)**: nueva opción `Fecha (recientes)` en orden descendente según la grabación de la ruta o sus recorridos
- **GeoTag global sin ruta activa**: en la pestaña `Ruta` sin ruta seleccionada permite buscar fotos en galería o directorio y asignarlas como POI de observación al recorrido o ruta correspondiente (hora → recorrido/ruta; solo GPS → ruta y si no recorrido)
- **Reinstalación desde repositorio en la misma versión**: el botón `🚀 Actualizar app` pregunta si reinstalar la misma versión conservando todos los datos y permisos

Novedades previas en `v1.6.0`:
- **Miniaturas de mapa con pendiente variable y paraje editable**: las 292 rutas del catálogo y las rutas/recorridos nuevos muestran su vista previa sobre mapa con color de pendiente variable y la información de población/parque natural editable en `Biblioteca`, `Ruta` y `Actividades`
- **Botón situar GPS estilo Google Maps siempre activo**: visible bajo añadir punto aunque se oculten el resto de pestañas y funcional sin necesidad de estar grabando ni siguiendo ruta
- **Ruta corta ampliada y acciones en bloque en `POI`**: permite añadir cualquier punto, POI o foto a ruta corta (autocreando POI si falta) e incorpora barra de selección en bloque (`🖥 Pantalla`, `⭐ +Biblioteca`, `🔄 Ruta`, `➕ +Rutas`) y fotos indexadas
- **🕒 Modo Cronología en 2º plano (`cronologia_<día>`)**: registro diario paralelo con intervalo configurable, pausa nocturna automática (`22:00–08:00`) con anulación manual nocturna, detección de estancias (`> 30 min` o `> 2 lecturas`), categoría exclusiva no borrable `🕒 Cronología` y pestaña `Crono.` (`« Mes`, `‹ Día`, `Día ›`, `Mes »`)
- **Recuperación inteligente de grabación GPS interrumpida**: al reabrir la app pregunta si continuar añadiendo puntos al mismo track o guardar el anterior como ruta distinta y empezar una nueva
- **Paridad completa al visualizar recorridos**: datos de salud, actualización DEM, mapa offline, paraje editable, Maps y GeoTag de fotos por metadatos GPS o por hora (desde archivo o galería) tanto en rutas como en recorridos
- **Pantalla siempre encendida** al seguir o grabar rutas con GPS y selector de archivos compatible en Android para importar capas `.kmz`/`.kml`/`.geojson`
- **100 % offline**, **Grabación GPS nativa en segundo plano**, **Capas GIS y Gestión Forestal** y **Google Health Connect**
