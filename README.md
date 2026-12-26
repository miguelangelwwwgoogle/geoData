# geoData — Rutas GPS, GPX/KMZ, Fotos EXIF, Bibliotecas Públicas y Enrutador Peatonal

Aplicación web 100% estática (HTML, CSS y JavaScript puro, sin servidor) desplegada sobre **GitHub Pages**, que amplía todas las funciones de [GPSapp](https://miguelangelwwwgoogle.github.io/GPSapp/) con capacidades avanzadas de fotografía EXIF, paquetes KMZ, búsqueda geográfica y generación de rutas sobre OpenStreetMap.

- **Aplicación en vivo (GitHub Pages):** https://miguelangelwwwgoogle.github.io/geoData/
- **Repositorio:** https://github.com/miguelangelwwwgoogle/geoData

## Novedades 

1. **Fotos y metadatos EXIF completos en puntos de interés (POIs):**
   - Adjunta fotos al crear un punto o sobre cualquier punto existente (también en comentarios).
   - Extracción automática de metadatos EXIF con `exifr` (cámara, objetivo, fecha de captura, apertura `f/`, velocidad de obturación, ISO, distancia focal, resolución, GPS y altitud) + opción de usar las coordenadas GPS de la foto directamente.
   - Visor Lightbox ampliable con tabla completa de metadatos EXIF en el mapa y en el panel lateral.
2. **Importación y exportación en formato KMZ / KML (además de GPX):**
   - Importa archivos `.kmz` (incluyendo las imágenes embebidas dentro del archivo) y `.kml` (`<LineString>`, `<gx:Track>`, `<Placemark>`).
   - Exporta rutas a `.kmz` con opciones para **incluir miniaturas de las fotos de los puntos**, **comentarios de ruta y puntos** y **metadatos EXIF** compatibles con Google Earth, Organic Maps y OsmAnd.
3. **Pestaña dedicada «Fotos» (Geoetiquetado masivo según la ruta activa):**
   - Sube un lote de fotos y geolocalízalas automáticamente sobre la ruta activa (por hora EXIF con ajuste de inicio/desfase de reloj o repartidas a lo largo del recorrido, con deslizador de `Km` individual en tiempo real sobre el mapa).
   - Escribe las etiquetas **GPS EXIF binarias reales** (`GPSLatitude`, `GPSLongitude`, `GPSAltitude`) dentro de los archivos JPEG (`piexifjs`) para descargarlos uno a uno o todos juntos en `.zip`.
   - Crea automáticamente **puntos de interés y comentarios con foto** en la ruta con un clic.
4. **Buscador de lugares, cercanía y bibliotecas públicas en «Biblioteca»:**
   - Busca cualquier lugar por nombre (por ejemplo `"Restaurante El Bigote, Sanlúcar"`), coordenadas o enlace de Google Maps (vía Photon/Nominatim + enlace directo a Google Maps) y colócalo en el mapa.
   - Filtra rutas por **radio desde el punto seleccionado en el mapa** y por **distancia total de la ruta (mín–máx km)**.
   - Consulta **bibliotecas públicas de rutas** (OpenStreetMap / Overpass / Waymarked Trails) con ese mismo filtro de radio y distancia, cargándolas directamente al mapa con altitudes reales (Open-Meteo DEM).
5. **Buscador y creador de rutas entre dos puntos (A → B):**
   - Dados un origen **A** y un destino **B**, busca coincidencias en la **biblioteca local**, busca rutas públicas en la **web** (Overpass OSM + enlaces directos a Wikiloc, Waymarked Trails y Google Maps) y permite **generar automáticamente una ruta peatonal o ciclista por caminos existentes** usando los motores de enrutamiento de OpenStreetMap (`routing.openstreetmap.de` + altitudes Copernicus DEM de Open-Meteo).


- Seguimiento GPS en vivo y simulador con **alturas que quedan (`+m` / `-m`)**, alerta fuera de ruta y gráficas interactivas de altitud, pendiente y velocidad sincronizadas con el mapa.
- Grabador GPS real y modo demo, compartición mediante enlace comprimido y copia de seguridad JSON.

## Fuentes, créditos y licencias

### Mapas base y capas temáticas
- **OpenStreetMap:** © Colaboradores de OpenStreetMap — datos bajo [ODbL 1.0](https://www.openstreetmap.org/copyright) y teselas [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/).
- **OpenTopoMap:** © [OpenTopoMap](https://opentopomap.org/about) (CC BY-SA 3.0), con datos OSM y SRTM.
- **Satélite:** Tiles © [Esri](https://www.esri.com/) — World Imagery (Maxar, Earthstar Geographics y comunidad GIS).
- **Senderos (WMT):** © [Waymarked Trails](https://hiking.waymarkedtrails.org/) (datos OpenStreetMap, ODbL 1.0).
- **IGN España (MTN y Límites):** © [Instituto Geográfico Nacional (CNIG)](https://www.ign.es/) — CC BY 4.0.
- **Catastro:** © [Dirección General del Catastro](https://www.sedecatastro.gob.es/) (WMS oficial).

### Catálogo inicial de rutas y POIs (292 rutas)
- **Trazados GPS y enrutado:** derivados de **OpenStreetMap / Waymarked Trails** y enrutado **OSRM** (ODbL 1.0). Los ficheros del catálogo derivado (`js/routes-*.js`) permanecen disponibles públicamente en este repositorio bajo **ODbL 1.0**.
- **Red pública de senderos:** referencias y denominaciones de la **Junta de Andalucía**, **Diputaciones de Cádiz y Huelva**, Ayuntamientos / Oficinas de Turismo y **Vías Verdes (FFE)**.
- **Puntos de interés (POIs):** extractos y enlaces de [Wikipedia (ES / PT)](https://es.wikipedia.org/) bajo licencia [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.es), datos de OpenStreetMap (ODbL 1.0) e hitos curados propios de geoData.
- **Miniaturas y fotos representativas (`thumbs/*.jpg`, `thumbs/photos/*.jpg`):** mapas renderizados sobre teselas de OpenStreetMap (© Colaboradores de OpenStreetMap) y fotos decorativas de referencia procedentes de [Wikimedia Commons](https://commons.wikimedia.org/) / Wikipedia bajo licencias abiertas (CC BY / CC BY-SA / Dominio público).

### Elevaciones, búsqueda y meteorología
- **Elevaciones DEM y tiempo:** [Open-Meteo](https://open-meteo.com/) (Copernicus DEM 30 m y previsiones meteorológicas, CC BY 4.0) y datos SRTM (NASA).
- **Búsqueda de lugares y senderos:** **Nominatim** (OSM), **Photon** (Komoot / OSM) y **Overpass API** (OSM).
