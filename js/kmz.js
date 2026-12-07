/* ==========================================================================
   KMZ & KML Importer / Exporter (with Photo Thumbnails, EXIF & Comments)
   Uses JSZip to read/write standard Google Earth / GIS .kmz archives.
   ========================================================================== */

(function (global) {
  'use strict';

  function escapeXml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function stripHtml(html) {
    if (!html) return '';
    return String(html)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function inferPoiCategory(text) {
    const t = String(text || '').toLowerCase();
    if (/ave|flamenco|observ|laguna|pájaro|bird/.test(t)) return 'aves';
    if (/mirador|vista|faro|duna|panor/.test(t)) return 'mirador';
    if (/castillo|palacio|iglesia|historia|santuario|pozo|romano/.test(t)) return 'historia';
    if (/playa|mar|río|costa|corral/.test(t)) return 'playa';
    if (/bar|bodega|venta|gastro|restaurante|tapa/.test(t)) return 'gastronomia';
    if (/fuente|agua|parking|aparcamiento/.test(t)) return 'fuente';
    return 'naturaleza';
  }

  function parseCoordList(text) {
    const pts = [];
    const tokens = String(text || '').trim().split(/\s+/);
    for (const tok of tokens) {
      const parts = tok.split(',');
      if (parts.length < 2) continue;
      const lon = parseFloat(parts[0]);
      const lat = parseFloat(parts[1]);
      const ele = parts.length >= 3 ? parseFloat(parts[2]) : 0;
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        pts.push({
          lat: Number(lat.toFixed(6)),
          lon: Number(lon.toFixed(6)),
          ele: Number.isFinite(ele) ? Number(ele.toFixed(1)) : 0
        });
      }
    }
    return pts;
  }

  /**
   * Parse KML XML string into a geoData route object, optionally resolving
   * embedded images from an unpacked KMZ imageMap.
   */
  function parseKML(kmlText, fallbackName = 'Ruta KMZ/KML', imageMap = {}) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(kmlText, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('El archivo KML/KMZ no contiene XML válido.');
    }

    const docName =
      doc.querySelector('Document > name')?.textContent.trim() ||
      doc.querySelector('Folder > name')?.textContent.trim() ||
      fallbackName.replace(/\.(kmz|kml)$/i, '');

    const rawDocDesc = doc.querySelector('Document > description')?.textContent || '';
    const docDesc = stripHtml(rawDocDesc).slice(0, 600) ||
      'Ruta importada desde archivo KMZ/KML con puntos y geometría completa.';

    const track = [];
    const pois = [];

    const placemarks = Array.from(doc.querySelectorAll('Placemark'));
    placemarks.forEach((pm, idx) => {
      const pmName = pm.querySelector('name')?.textContent.trim() || `Elemento ${idx + 1}`;
      const pmRawDesc = pm.querySelector('description')?.textContent || '';

      // 1. Check gx:Track (Google Earth / GPS tracks with timestamps)
      const gxCoords = Array.from(pm.getElementsByTagNameNS('*', 'coord'));
      const whens = Array.from(pm.getElementsByTagName('when'));
      if (gxCoords.length >= 2) {
        gxCoords.forEach((el, i) => {
          const parts = el.textContent.trim().split(/\s+/);
          const lon = parseFloat(parts[0]);
          const lat = parseFloat(parts[1]);
          const ele = parts[2] ? parseFloat(parts[2]) : 0;
          if (Number.isFinite(lat) && Number.isFinite(lon)) {
            track.push({
              lat: Number(lat.toFixed(6)),
              lon: Number(lon.toFixed(6)),
              ele: Number.isFinite(ele) ? Number(ele.toFixed(1)) : 0,
              time: whens[i]?.textContent.trim() || null
            });
          }
        });
      }

      // 2. Check LineString(s)
      const lineStrings = Array.from(pm.querySelectorAll('LineString > coordinates'));
      if (lineStrings.length > 0) {
        for (const ls of lineStrings) {
          const pts = parseCoordList(ls.textContent);
          for (const p of pts) track.push(p);
        }
      }

      // 3. Check Point -> POI
      const pointCoords = pm.querySelector('Point > coordinates');
      if (pointCoords) {
        const pts = parseCoordList(pointCoords.textContent);
        if (pts.length > 0) {
          const pt = pts[0];
          // Look for embedded image reference in description (<img src="images/...">)
          let photo = null;
          const imgMatch = pmRawDesc.match(/<img[^>]+src=["']([^"']+)["']/i);
          if (imgMatch) {
            const src = imgMatch[1].replace(/^\.\//, '');
            const base = src.split('/').pop();
            photo = imageMap[src] || imageMap[base] || (src.startsWith('data:image/') ? src : null);
          }

          // Parse ExtendedData if present
          const extData = {};
          Array.from(pm.querySelectorAll('ExtendedData Data')).forEach((d) => {
            const key = d.getAttribute('name');
            const val = d.querySelector('value')?.textContent.trim();
            if (key && val) extData[key] = val;
          });

          const cleanDesc = stripHtml(pmRawDesc).slice(0, 400) || 'Punto importado desde KMZ/KML.';
          pois.push({
            id: 'kmz-poi-' + Date.now().toString(36) + '-' + idx,
            name: pmName,
            category: extData.category || inferPoiCategory(pmName + ' ' + cleanDesc),
            lat: pt.lat,
            lon: pt.lon,
            description: cleanDesc,
            author: extData.author || 'Importado KMZ',
            photo,
            exif: extData.exif_summary
              ? {
                  camera: extData.exif_camera || null,
                  dateFormatted: extData.exif_date || null,
                  hasGps: true,
                  lat: pt.lat,
                  lon: pt.lon,
                  altitude: pt.ele,
                  summaryText: extData.exif_summary
                }
              : null,
            comments: []
          });
        }
      }
    });

    // If KMZ only contained Points and no LineString, connect the points into a route track
    if (track.length < 2 && pois.length >= 2) {
      for (const poi of pois) {
        track.push({ lat: poi.lat, lon: poi.lon, ele: 0 });
      }
    }

    if (track.length < 2) {
      throw new Error('El archivo KMZ/KML no contiene un trazado (<LineString> / <gx:Track>) con al menos 2 puntos.');
    }

    // Gentle downsample if enormous
    let finalTrack = track;
    if (track.length > 1600) {
      const step = Math.ceil(track.length / 1200);
      finalTrack = track.filter((_, i) => i % step === 0 || i === track.length - 1);
    }

    const analyzed = global.GPXEngine.analyzeTrack(finalTrack, 'senderismo');
    const activity = analyzed.stats.avgSpeedKmh > 10.5 ? 'bici' : 'senderismo';
    const isCircular =
      global.GPXEngine.haversineMeters(
        finalTrack[0].lat,
        finalTrack[0].lon,
        finalTrack[finalTrack.length - 1].lat,
        finalTrack[finalTrack.length - 1].lon
      ) < 350;

    return {
      id: 'kmz-' + Date.now().toString(36),
      name: docName,
      zone: 'Mis Rutas',
      activity,
      difficulty:
        analyzed.stats.distanceKm > 18 || analyzed.stats.ascentM > 350
          ? 'Alta'
          : analyzed.stats.distanceKm > 10 || analyzed.stats.ascentM > 140
            ? 'Media'
            : 'Baja',
      circular: isCircular,
      source: 'Archivo KMZ/KML',
      description: docDesc,
      tips: 'Ruta cargada desde KMZ/KML. Puedes seguirla con GPS, añadir fotos o volver a exportarla.',
      isUserRoute: true,
      track: finalTrack,
      pois,
      comments: []
    };
  }

  /**
   * Unpack a .kmz archive with JSZip, extract embedded images, and parse doc.kml.
   */
  async function parseKMZ(file) {
    if (!global.JSZip) {
      throw new Error('JSZip no está disponible para leer archivos KMZ.');
    }
    const zip = await global.JSZip.loadAsync(file);
    const kmlEntries = Object.keys(zip.files).filter((name) => /\.kml$/i.test(name) && !zip.files[name].dir);
    if (kmlEntries.length === 0) {
      throw new Error('No se encontró ningún archivo .kml dentro del paquete .kmz.');
    }

    // Prefer doc.kml if present
    const mainKmlName = kmlEntries.find((n) => /(^|\/)doc\.kml$/i.test(n)) || kmlEntries[0];
    const kmlText = await zip.files[mainKmlName].async('string');

    // Extract embedded images as data URLs
    const imageMap = {};
    const imgEntries = Object.keys(zip.files).filter(
      (name) => /\.(jpe?g|png|webp|gif)$/i.test(name) && !zip.files[name].dir
    );
    for (const imgPath of imgEntries) {
      const b64 = await zip.files[imgPath].async('base64');
      const ext = imgPath.split('.').pop().toLowerCase();
      const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/jpeg';
      const dataUrl = `data:${mime};base64,${b64}`;
      imageMap[imgPath] = dataUrl;
      imageMap[imgPath.split('/').pop()] = dataUrl;
    }

    return parseKML(kmlText, file.name, imageMap);
  }

  /**
   * Generate a rich .kmz archive including track, POIs, optional embedded photo
   * thumbnails (images/poi_X.jpg), EXIF metadata, and route/POI comments.
   */
  async function generateKMZBlob(route, options = {}) {
    if (!global.JSZip) {
      throw new Error('JSZip no está disponible para generar archivos KMZ.');
    }

    const includePhotos = options.includePhotos !== false;
    const includeComments = options.includeComments !== false;
    const zip = new global.JSZip();
    const analyzed = route.analyzed || global.GPXEngine.analyzeTrack(route.track, route.activity);
    const s = analyzed.stats;
    const cats = (global.SanlucarLibrary && global.SanlucarLibrary.POI_CATEGORIES) || {};

    // Route description HTML (with optional route comments)
    let docDescHtml = `<div style="font-family:sans-serif;max-width:420px;">
      <p>${escapeHtml(route.description || '')}</p>
      <p><b>Distancia:</b> ${s.distanceKm} km · <b>Desnivel:</b> +${s.ascentM}m / -${s.descentM}m · <b>Cota:</b> ${s.minEle}–${s.maxEle}m · <b>Vel. media:</b> ${s.avgSpeedKmh} km/h</p>`;

    if (route.tips) {
      docDescHtml += `<p><b>Consejo:</b> ${escapeHtml(route.tips)}</p>`;
    }

    if (includeComments && route.comments && route.comments.length > 0) {
      docDescHtml += `<h4>Comentarios de la ruta (${route.comments.length})</h4>`;
      for (let ci = 0; ci < route.comments.length; ci++) {
        const c = route.comments[ci];
        let cImgTag = '';
        if (includePhotos && c.photo && c.photo.startsWith('data:image/')) {
          const fname = `images/comment_${ci + 1}.jpg`;
          zip.file(fname, global.PhotoExifEngine.dataUrlToUint8Array(c.photo));
          cImgTag = `<br/><img src="${fname}" style="max-width:300px;margin-top:4px;border-radius:6px;"/>`;
        }
        docDescHtml += `<div style="margin-bottom:8px;padding:6px;background:#f4f4f0;border-radius:4px;">
          <b>${escapeHtml(c.author)}</b> (${escapeHtml(c.date || '')}) ${c.tag ? `[${escapeHtml(c.tag)}]` : ''}<br/>
          ${escapeHtml(c.text)}${cImgTag}
        </div>`;
      }
    }
    docDescHtml += `</div>`;

    // Track coordinates string
    const trackCoords = analyzed.points
      .map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)},${p.ele.toFixed(1)}`)
      .join('\n          ');

    // POI Placemarks
    const poiPlacemarks = [];
    const pois = route.pois || [];
    for (let i = 0; i < pois.length; i++) {
      const poi = pois[i];
      const cat = cats[poi.category] || { label: 'Punto de interés', icon: '📍' };
      const nearIdx = global.GPXEngine.findNearestTrackIndex(analyzed.points, poi.lat, poi.lon);
      const nearPt = analyzed.points[nearIdx] || { ele: 0, distKm: 0 };
      const ele = poi.exif && Number.isFinite(poi.exif.altitude) ? poi.exif.altitude : nearPt.ele;

      let poiHtml = `<div style="font-family:sans-serif;max-width:360px;">`;
      poiHtml += `<div style="color:#1b5e4b;font-weight:bold;font-size:12px;">${escapeHtml(cat.label)} · Km ${nearPt.distKm.toFixed(1)} · ${Math.round(ele)} m</div>`;

      // Embed thumbnail photo inside KMZ archive (supports local dataURL and remote Wikipedia/OSM URLs)
      if (includePhotos && poi.photo) {
        if (poi.photo.startsWith('data:image/')) {
          const imgFile = `images/poi_${i + 1}.jpg`;
          zip.file(imgFile, global.PhotoExifEngine.dataUrlToUint8Array(poi.photo));
          poiHtml += `<p style="margin:6px 0;"><img src="${imgFile}" style="max-width:340px;height:auto;border-radius:6px;"/></p>`;
        } else if (/^https?:\/\//i.test(poi.photo)) {
          let embedded = false;
          try {
            const imgRes = await fetch(poi.photo);
            if (imgRes.ok) {
              const buf = await imgRes.arrayBuffer();
              const imgFile = `images/poi_${i + 1}.jpg`;
              zip.file(imgFile, new Uint8Array(buf));
              poiHtml += `<p style="margin:6px 0;"><img src="${imgFile}" style="max-width:340px;height:auto;border-radius:6px;"/></p>`;
              embedded = true;
            }
          } catch (_) {}
          if (!embedded) {
            poiHtml += `<p style="margin:6px 0;"><img src="${escapeHtml(poi.photo)}" style="max-width:340px;height:auto;border-radius:6px;"/></p>`;
          }
        }
      }

      poiHtml += `<p>${escapeHtml(poi.description || '')}</p>`;

      // Practical info (opening hours, fee, wheelchair, links)
      const practical = [];
      if (poi.openingHours) practical.push(`<b>Horario:</b> ${escapeHtml(poi.openingHours)}`);
      if (poi.fee) practical.push(`<b>Acceso:</b> ${escapeHtml(poi.fee)}`);
      if (poi.wheelchair) practical.push(`<b>Accesibilidad:</b> ${escapeHtml(poi.wheelchair)}`);
      if (poi.website) practical.push(`<a href="${escapeHtml(poi.website)}" target="_blank">Web oficial</a>`);
      if (poi.wikiUrl) practical.push(`<a href="${escapeHtml(poi.wikiUrl)}" target="_blank">Wikipedia</a>`);
      if (practical.length > 0) {
        poiHtml += `<div style="font-size:11.5px;color:#1f2937;padding:5px;background:#eef6f3;border-radius:4px;margin-top:5px;">${practical.join(' · ')}</div>`;
      }

      // EXIF metadata block
      if (poi.exif) {
        const exifLine = global.PhotoExifEngine.formatExifLine(poi.exif);
        if (exifLine) {
          poiHtml += `<div style="font-size:11px;color:#555;padding:5px;background:#f3f4f6;border-radius:4px;margin-top:6px;"><b>Metadatos EXIF:</b> ${escapeHtml(exifLine)}</div>`;
        }
      }

      // POI comments
      if (includeComments && poi.comments && poi.comments.length > 0) {
        poiHtml += `<div style="margin-top:8px;border-top:1px solid #ddd;padding-top:6px;"><b>Comentarios:</b>`;
        for (const c of poi.comments) {
          poiHtml += `<p style="margin:4px 0;font-size:12px;"><b>${escapeHtml(c.author)}</b> (${escapeHtml(c.date || '')}): ${escapeHtml(c.text)}</p>`;
        }
        poiHtml += `</div>`;
      }
      poiHtml += `</div>`;

      const extSummary = poi.exif ? global.PhotoExifEngine.formatExifLine(poi.exif) : '';
      poiPlacemarks.push(`      <Placemark>
        <name>${escapeXml(poi.name)}</name>
        <styleUrl>#poiStyle</styleUrl>
        <description><![CDATA[${poiHtml}]]></description>
        <ExtendedData>
          <Data name="category"><value>${escapeXml(poi.category || 'naturaleza')}</value></Data>
          <Data name="author"><value>${escapeXml(poi.author || '')}</value></Data>
          ${poi.exif?.camera ? `<Data name="exif_camera"><value>${escapeXml(poi.exif.camera)}</value></Data>` : ''}
          ${poi.exif?.dateFormatted ? `<Data name="exif_date"><value>${escapeXml(poi.exif.dateFormatted)}</value></Data>` : ''}
          ${extSummary ? `<Data name="exif_summary"><value>${escapeXml(extSummary)}</value></Data>` : ''}
        </ExtendedData>
        <Point>
          <coordinates>${poi.lon.toFixed(6)},${poi.lat.toFixed(6)},${Number(ele).toFixed(1)}</coordinates>
        </Point>
      </Placemark>`);
    }

    const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${escapeXml(route.name)}</name>
    <description><![CDATA[${docDescHtml}]]></description>
    <Style id="routeLineStyle">
      <LineStyle>
        <color>ff4b5e1b</color>
        <width>4</width>
      </LineStyle>
    </Style>
    <Style id="poiStyle">
      <IconStyle>
        <color>ff325ac8</color>
        <scale>1.1</scale>
        <Icon><href>http://maps.google.com/mapfiles/kml/paddle/grn-circle.png</href></Icon>
      </IconStyle>
    </Style>
    <Folder>
      <name>Trazado GPS</name>
      <Placemark>
        <name>${escapeXml(route.name)}</name>
        <styleUrl>#routeLineStyle</styleUrl>
        <LineString>
          <tessellate>1</tessellate>
          <altitudeMode>clampToGround</altitudeMode>
          <coordinates>
          ${trackCoords}
          </coordinates>
        </LineString>
      </Placemark>
    </Folder>
    <Folder>
      <name>Puntos de Interés (${pois.length})</name>
${poiPlacemarks.join('\n')}
    </Folder>
  </Document>
</kml>`;

    zip.file('doc.kml', kml);
    const uint8 = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    const blob = new Blob([uint8], { type: 'application/vnd.google-earth.kmz' });
    const slug = route.name
      .replace(/\.(kmz|kml|zip)$/i, '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    return {
      blob,
      filename: `${slug || 'ruta-geodata'}.kmz`
    };
  }

  global.KMZEngine = {
    parseKML,
    parseKMZ,
    generateKMZBlob
  };
})(window);
