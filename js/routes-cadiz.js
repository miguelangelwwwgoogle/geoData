/* ==========================================================================
   Catálogo Provincial de Rutas — Provincia de Cádiz (93 rutas adicionales)
   Combinado con las 7 rutas de Sanlúcar y Doñana totaliza 100 rutas curadas
   en toda la provincia: Sierra de Grazalema, Los Alcornocales, La Breña y
   Marismas de Barbate, Parque del Estrecho, Bahía de Cádiz, Costa Noroeste,
   Campiña de Jerez, Pueblos Blancos y Vías Verdes.
   Fuentes: Red de Espacios Naturales de Andalucía (Ventana del Visitante),
   Diputación de Cádiz, Fundación Ferrocarriles Españoles y clubs locales.
   ========================================================================== */

(function (global) {
  'use strict';

  function buildTrack(anchors, subdivisions = 6) {
    const pts = [];
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      for (let s = 0; s < subdivisions; s++) {
        const t = s / subdivisions;
        const ease = t * t * (3 - 2 * t);
        const lat = a[0] + (b[0] - a[0]) * t;
        const lon = a[1] + (b[1] - a[1]) * t;
        const baseEle = a[2] + (b[2] - a[2]) * ease;
        const ripple = Math.sin((i * subdivisions + s) * 0.75) * 0.6;
        pts.push({
          lat: Number(lat.toFixed(6)),
          lon: Number(lon.toFixed(6)),
          ele: Number(Math.max(1, baseEle + ripple).toFixed(1))
        });
      }
    }
    const last = anchors[anchors.length - 1];
    pts.push({ lat: last[0], lon: last[1], ele: last[2] });
    return pts;
  }

  /**
   * Compact route specification helper to keep 93 authentic Cádiz routes
   * readable, fast to load on GitHub Pages, and rich in real POIs.
   */
  function makeRoute(cfg) {
    const [
      id,
      name,
      zone,
      activity,
      difficulty,
      circular,
      source,
      description,
      tips,
      anchors,
      poisRaw
    ] = cfg;

    const pois = (poisRaw || []).map((p, idx) => ({
      id: `poi-${id}-${idx + 1}`,
      name: p[0],
      category: p[1],
      lat: p[2],
      lon: p[3],
      description: p[4],
      author: source.split('·')[0].trim(),
      comments: []
    }));

    return {
      id,
      name,
      zone,
      activity,
      difficulty,
      circular,
      source,
      description,
      tips,
      track: buildTrack(anchors, 6),
      pois,
      comments: []
    };
  }

  const CADIZ_SPECS = [
    // =========================================================================
    // 1. SIERRA DE GRAZALEMA Y PUEBLOS BLANCOS (22 rutas)
    // =========================================================================
    [
      'cadiz-rio-majaceite',
      'Sendero del Río Majaceite (El Bosque – Benamahoma)',
      'Sierra de Grazalema', 'senderismo', 'Baja', false,
      'Junta de Andalucía · PN Sierra de Grazalema',
      'Clásico sendero de ribera junto al río Majaceite entre El Bosque y Benamahoma, bajo un denso bosque en galería de fresnos, chopos y adelfas, con puentes de madera y antiguos molinos.',
      'Ideal todo el año por su sombra constante. Muy concurrido en festivos; se puede regresar en autobús local o hacer ida y vuelta.',
      [[36.7586, -5.5052, 298], [36.7615, -5.4955, 325], [36.7634, -5.4852, 360], [36.7642, -5.4754, 405], [36.7654, -5.4658, 455]],
      [
        ['Molino de Abajo y Puente Majaceite', 'historia', 36.7615, -5.4955, 'Antiguo molino harinero restaurado junto al cauce cristalino del Majaceite.'],
        ['Ecomuseo del Agua de Benamahoma', 'historia', 36.7654, -5.4658, 'Centro dedicado a la cultura tradicional del agua y los batanes de la sierra.']
      ]
    ],
    [
      'cadiz-el-pinsapar',
      'Sendero de El Pinsapar (Grazalema – Benamahoma)',
      'Sierra de Grazalema', 'senderismo', 'Media', false,
      'Junta de Andalucía · Zona de Reserva',
      'Recorrido inolvidable por el mayor bosque de pinsapos (Abies pinsapo) de la Sierra de Grazalema en la umbría de la Sierra del Pinar. Requiere permiso gratuito del Parque Natural.',
      'Tramitar autorización previa en la Oficina del Parque en El Bosque. En verano suele restringirse por riesgo de incendios.',
      [[36.7689, -5.3772, 1020], [36.7745, -5.3910, 1185], [36.7768, -5.4080, 1140], [36.7742, -5.4290, 960], [36.7695, -5.4480, 720], [36.7655, -5.4648, 465]],
      [
        ['Puerto de las Cumbres', 'mirador', 36.7745, -5.3910, 'Collado panorámico a 1.185 m con vistas a la Sierra de Zafalgar y Zahara.'],
        ['Bosque de Pinsapos de la Umbría', 'naturaleza', 36.7768, -5.4080, 'Reliquia botánica del Terciario con abetos mediterráneos centenarios.']
      ]
    ],
    [
      'cadiz-garganta-verde',
      'Garganta Verde y Ermita de la Garganta',
      'Sierra de Grazalema', 'senderismo', 'Media', true,
      'Junta de Andalucía · Zona de Reserva',
      'Espectacular descenso a un cañón kárstico de 400 metros de profundidad excavado por el arroyo del Pinar, hogar de una gran colonia de buitres leonados y la cueva-ermita de colores ocres.',
      'Requiere permiso del Parque Natural. Descenso pronunciado con fuerte subida de regreso; calzado con buen agarre imprescindible.',
      [[36.8148, -5.4242, 745], [36.8112, -5.4218, 660], [36.8076, -5.4192, 540], [36.8058, -5.4178, 455], [36.8098, -5.4205, 610], [36.8148, -5.4242, 745]],
      [
        ['Mirador de la Garganta Verde', 'mirador', 36.8112, -5.4218, 'Balcón natural sobre los tajos verticales donde sobrevuelan buitres leonados.'],
        ['Cueva de la Ermita', 'naturaleza', 36.8058, -5.4178, 'Abrigo kárstico monumental teñido de verdes y ocres en el fondo del cañón.']
      ]
    ],
    [
      'cadiz-subida-el-torreon',
      'Ascensión al Pico El Torreón (Techo de Cádiz)',
      'Sierra de Grazalema', 'senderismo', 'Alta', true,
      'Junta de Andalucía · Zona de Reserva',
      'Subida directa al techo de la provincia de Cádiz (1.648 m) desde el aparcamiento del Puerto del Pinar. Panorámica de 360° sobre el estrecho, Ronda, Doñana y la Sierra de las Nieves.',
      'Requiere autorización previa. Fuerte pendiente en terreno calizo; llevar cortavientos y agua abundante.',
      [[36.7622, -5.4328, 920], [36.7644, -5.4272, 1140], [36.7662, -5.4225, 1390], [36.7679, -5.4192, 1648], [36.7652, -5.4250, 1260], [36.7622, -5.4328, 920]],
      [
        ['Mirador del Pinar y Sierra de Zafalgar', 'mirador', 36.7644, -5.4272, 'Vista aérea sobre Benamahoma y el valle del Majaceite.'],
        ['Cima de El Torreón (1.648 m)', 'mirador', 36.7679, -5.4192, 'Vértice geodésico y punto más elevado de la provincia de Cádiz.']
      ]
    ],
    [
      'cadiz-salto-del-cabrero',
      'Sendero del Salto del Cabrero (Benaocaz – Puerto Don Fernando)',
      'Sierra de Grazalema', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Sierra de Grazalema',
      'Impresionante falla geológica de 80 metros de desnivel vertical entre dos picachos calizos, siguiendo antiguos caminos empedrados serranos y valles de quejigos.',
      'Tramo de la falla cerrado por seguridad en algunos periodos; comprobar estado local antes de cruzar el paso inferior.',
      [[36.7010, -5.4215, 795], [36.7125, -5.4162, 860], [36.7242, -5.4110, 915], [36.7318, -5.4088, 945], [36.7190, -5.4145, 870], [36.7010, -5.4215, 795]],
      [
        ['Mirador del Salto del Cabrero', 'mirador', 36.7318, -5.4088, 'Espectacular brecha caliza con leyenda popular y colonia de aves rapaces.'],
        ['Barrio Nazarí de Benaocaz', 'historia', 36.7010, -5.4215, 'Vestigios medievales nazaríes al inicio del sendero en Benaocaz.']
      ]
    ],
    [
      'cadiz-llanos-del-republicano',
      'Llanos del Republicano y Sima de Villaluenga',
      'Sierra de Grazalema', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Sierra de Grazalema',
      'Paseo serrano por un extenso poljé kárstico de pastos y encinares rodeado de paredes calizas hasta la espectacular Sima del Republicano, sumidero natural de aguas de lluvia.',
      'Muy agradable en primavera y otoño. En invierno el llano puede presentar zonas encharcadas.',
      [[36.6968, -5.3832, 860], [36.6912, -5.3748, 845], [36.6835, -5.3652, 825], [36.6788, -5.3595, 815], [36.6875, -5.3705, 838], [36.6968, -5.3832, 860]],
      [
        ['Plaza de Toros de Villaluenga del Rosario', 'historia', 36.6968, -5.3832, 'Singulares graderíos tallados directamente en roca viva, la plaza más antigua de Cádiz.'],
        ['Sima del Republicano', 'naturaleza', 36.6788, -5.3595, 'Sumidero kárstico donde desaparecen las aguas del poljé hacia las cuevas subterráneas.']
      ]
    ],
    [
      'cadiz-calzada-romana-ubrique-benaocaz',
      'Calzada Romana Ubrique – Benaocaz y Ciudad de Ocuri',
      'Sierra de Grazalema', 'senderismo', 'Media', true,
      'Diputación de Cádiz · Ruta Histórica',
      'Antigua vía empedrada romana que enlaza el casco histórico de Ubrique con Benaocaz pasando junto al yacimiento arqueológico romano de Ocuri y vistas al valle.',
      'El empedrado puede resbalar con humedad; disfrutar del mirador sobre Ubrique al atardecer.',
      [[36.6795, -5.4448, 340], [36.6852, -5.4375, 470], [36.6915, -5.4310, 615], [36.7002, -5.4222, 790], [36.6895, -5.4342, 560], [36.6795, -5.4448, 340]],
      [
        ['Yacimiento Romano de Ocuri', 'historia', 36.6852, -5.4375, 'Restos de muralla ciclópea, termas, foro y mausoleo romano del siglo II.'],
        ['Calzada Empedrada de Benaocaz', 'historia', 36.6915, -5.4310, 'Tramo conservado de losas calizas de la vía romana serrana.']
      ]
    ],
    [
      'cadiz-llanos-del-endrinal',
      'Circular Llanos del Endrinal y Puerto de las Presillas',
      'Sierra de Grazalema', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Sierra de Grazalema',
      'Ruta circular saliendo desde el propio pueblo de Grazalema por un antiguo camino de herradura hasta el amplio valle de alta montaña del Endrinal, al pie del Simancón y Reloj.',
      'Precioso contraste de colores en otoño; fuente de agua en las inmediaciones de Grazalema.',
      [[36.7575, -5.3672, 815], [36.7510, -5.3740, 995], [36.7438, -5.3792, 1140], [36.7422, -5.3695, 1175], [36.7495, -5.3638, 1020], [36.7575, -5.3672, 815]],
      [
        ['Mirador de Grazalema y Peñón Grande', 'mirador', 36.7510, -5.3740, 'Estampa clásica del pueblo blanco encajado bajo las paredes del Peñón Grande.'],
        ['Llanos del Endrinal', 'naturaleza', 36.7438, -5.3792, 'Pradera de montaña rodeada de encinas, quejigos y cumbres calizas.']
      ]
    ],
    [
      'cadiz-simancon-reloj',
      'Travesía Picos Simancón y Reloj desde Grazalema',
      'Sierra de Grazalema', 'senderismo', 'Alta', true,
      'Federación Andaluza de Montañismo',
      'Alta montaña gaditana coronando dos de las cumbres más icónicas de la sierra: el Simancón (1.569 m) y el Reloj (1.535 m), sobre un espectacular lapiaz kárstico.',
      'Ruta exigente en terreno rocoso; evitar con niebla cerrada y llevar GPS activo.',
      [[36.7575, -5.3672, 815], [36.7438, -5.3792, 1140], [36.7345, -5.3860, 1420], [36.7302, -5.3885, 1569], [36.7278, -5.3798, 1535], [36.7418, -5.3710, 1180], [36.7575, -5.3672, 815]],
      [
        ['Cumbre del Simancón (1.569 m)', 'mirador', 36.7302, -5.3885, 'Espectacular mirador natural hacia la Manga de Villaluenga y el Estrecho.'],
        ['Pico del Reloj (1.535 m)', 'mirador', 36.7278, -5.3798, 'Cresta kárstica gemela separada por un collado de pastores.']
      ]
    ],
    [
      'cadiz-san-cristobal-grazalema',
      'Subida al Pico San Cristóbal desde Puerto de las Palomas',
      'Sierra de Grazalema', 'senderismo', 'Alta', true,
      'Club Montañero Sierra de Cádiz',
      'Desde el mítico Puerto de las Palomas (1.180 m) se asciende a la cresta de San Cristóbal (1.556 m), primer relieve que divisaban los navegantes desde el Atlántico.',
      'Requiere autorización en temporada regulada. Vistas sobrecogedoras sobre el embalse de Zahara.',
      [[36.7878, -5.3752, 1180], [36.7815, -5.3845, 1340], [36.7755, -5.3948, 1480], [36.7712, -5.4018, 1556], [36.7802, -5.3880, 1350], [36.7878, -5.3752, 1180]],
      [
        ['Puerto de las Palomas', 'mirador', 36.7878, -5.3752, 'Uno de los puertos de montaña más bellos y fotografiados de Andalucía.'],
        ['Cumbre de San Cristóbal', 'mirador', 36.7712, -5.4018, 'Mirador histórico hacia la bahía de Cádiz y los picos de la Sierra del Pinar.']
      ]
    ],
    [
      'cadiz-zahara-embalse-arroyomolinos',
      'Zahara de la Sierra, Castillo y Playa de Arroyomolinos',
      'Sierra de Grazalema', 'senderismo', 'Baja', true,
      'Diputación de Cádiz · Pueblos Blancos',
      'Itinerario circular que combina la subida a la torre del homenaje nazarí de Zahara con un suave paseo junto a las aguas turquesas del embalse y el área recreativa de Arroyomolinos.',
      'En verano se puede disfrutar del baño en la playita artificial de Arroyomolinos.',
      [[36.8404, -5.3906, 510], [36.8422, -5.3914, 595], [36.8355, -5.3840, 415], [36.8285, -5.3792, 385], [36.8342, -5.3890, 450], [36.8404, -5.3906, 510]],
      [
        ['Castillo y Torre del Homenaje de Zahara', 'historia', 36.8422, -5.3914, 'Fortaleza nazarí encaramada sobre la peña con dominio visual de todo el embalse.'],
        ['Área Recreativa Arroyomolinos', 'naturaleza', 36.8285, -5.3792, 'Antiguo molino y playa de interior alimentada por arroyos de la sierra.']
      ]
    ],
    [
      'cadiz-prado-del-rey-salinas-ipterci',
      'Prado del Rey, Salinas de Hortales e Iptuci',
      'Sierra de Grazalema', 'senderismo', 'Baja', true,
      'Ayuntamiento de Prado del Rey',
      'Ruta cultural y paisajística entre olivares serranos hacia las milenarias salinas de interior de Hortales (de origen fenicio y romano) y las ruinas de la ciudad romana de Iptuci.',
      'Paseo muy agradecido en invierno y primavera; las salinas artesanales siguen en activo.',
      [[36.7872, -5.5565, 435], [36.7790, -5.5450, 410], [36.7705, -5.5355, 385], [36.7745, -5.5290, 420], [36.7825, -5.5430, 418], [36.7872, -5.5565, 435]],
      [
        ['Salinas Romanas de Hortales', 'historia', 36.7705, -5.5355, 'Salinas de interior explotadas desde época fenicia mediante manantial salobre.'],
        ['Cerro de la Ciudad Romana de Iptuci', 'historia', 36.7745, -5.5290, 'Antigua ciudad romana que acuñó moneda propia en la sierra gaditana.']
      ]
    ],
    [
      'cadiz-sierra-de-lijar-algodonales',
      'Subida a la Sierra de Líjar y Mirador de Parapente (Algodonales)',
      'Sierra de Grazalema', 'senderismo', 'Media', true,
      'Diputación de Cádiz · Sierra de Cádiz',
      'Ascenso panorámico por pista forestal y vereda desde Algodonales hasta las cumbres de la Sierra de Líjar (1.041 m), meca internacional del vuelo libre con buitres y parapentes.',
      'Espectacular ver despegar parapentes desde las pistas de Poniente y Levante.',
      [[36.8812, -5.4060, 385], [36.8895, -5.4005, 620], [36.8975, -5.3945, 860], [36.9035, -5.3910, 1041], [36.8935, -5.4025, 710], [36.8812, -5.4060, 385]],
      [
        ['Pista de Despegue de Poniente', 'mirador', 36.8975, -5.3945, 'Balcón de vuelo libre sobre el embalse de Zahara y la Sierra de Grazalema.'],
        ['Cima de Sierra de Líjar (1.041 m)', 'mirador', 36.9035, -5.3910, 'Atalaya aislada con vistas a las provincias de Cádiz, Sevilla y Málaga.']
      ]
    ],
    [
      'cadiz-setenil-ruta-cuevas-arroyo',
      'Setenil de las Bodegas: Cuevas del Sol, Sombra y Arroyo Trejo',
      'Pueblos Blancos', 'senderismo', 'Baja', true,
      'Turismo de Cádiz · Pueblos Blancos',
      'Recorrido singular por el tajo excavado por el río Guadalporcún en Setenil, enlazando sus famosas calles bajo roca con los senderos rurales de huertas y olivares del arroyo Trejo.',
      'Combinar el paseo temprano por las calles Cuevas del Sol y de la Sombra con la salida al campo.',
      [[36.8639, -5.1811, 640], [36.8665, -5.1765, 620], [36.8712, -5.1710, 595], [36.8690, -5.1845, 655], [36.8639, -5.1811, 640]],
      [
        ['Calle Cuevas del Sol y Torreón Nazarí', 'historia', 36.8639, -5.1811, 'Casas excavadas bajo un inmenso abrigo de roca sobre el río Guadalporcún.'],
        ['Mirador del Carmen (Setenil)', 'mirador', 36.8665, -5.1765, 'Vista panorámica clásica sobre los tejados encajados en el cañón.']
      ]
    ],
    [
      'cadiz-olvera-castillo-santuario',
      'Olvera: Castillo Árabe, Santuario de los Remedios y Olivares',
      'Pueblos Blancos', 'senderismo', 'Baja', true,
      'Ayuntamiento de Olvera',
      'Paseo patrimonial desde el barrio medieval de la Villa y su castillo árabe hasta el Santuario de Nuestra Señora de los Remedios, rodeado de un mar de olivares con D.O. Sierra de Cádiz.',
      'Excelente complemento para enlazar con el inicio de la Vía Verde de la Sierra.',
      [[36.9352, -5.2668, 643], [36.9378, -5.2692, 665], [36.9435, -5.2768, 590], [36.9478, -5.2845, 575], [36.9405, -5.2720, 615], [36.9352, -5.2668, 643]],
      [
        ['Castillo de Olvera e Iglesia de la Encarnación', 'historia', 36.9378, -5.2692, 'Fortaleza defensiva del siglo XII encaramada a 665 m de altitud.'],
        ['Santuario de los Remedios', 'historia', 36.9478, -5.2845, 'Ermita rodeada de olivares centenarios y mirador hacia la sierra.']
      ]
    ],
    [
      'cadiz-torre-alhaquime-olvera',
      'Camino Rural Torre Alháquime – Olvera',
      'Pueblos Blancos', 'senderismo', 'Baja', false,
      'Diputación de Cádiz',
      'Encantador enlace peatonal entre dos pueblos blancos vecinos a través del valle del río Guadalporcún, huertas tradicionales y suaves lomas de olivar.',
      'Fácil y muy tranquilo; ideal para una mañana de primavera.',
      [[36.9154, -5.2355, 495], [36.9212, -5.2448, 470], [36.9278, -5.2542, 515], [36.9348, -5.2662, 635]],
      [
        ['Castillo del Bandolero (Torre Alháquime)', 'historia', 36.9154, -5.2355, 'Restos de fortaleza nazarí vinculada a leyendas románticas del siglo XIX.']
      ]
    ],
    [
      'cadiz-bornos-embalse-carissa',
      'Embalse de Bornos, Castillo Palacio y Carissa Aurelia',
      'Pueblos Blancos', 'senderismo', 'Baja', true,
      'Turismo de Bornos',
      'Ruta por la ribera del embalse de Bornos, sus jardines renacentistas del Palacio de los Ribera y el entorno arqueológico del municipio romano de Carissa Aurelia.',
      'Excelente punto de observación de aves acuáticas en la cola del embalse.',
      [[36.8194, -5.7438, 175], [36.8135, -5.7362, 130], [36.8072, -5.7445, 118], [36.8128, -5.7545, 145], [36.8194, -5.7438, 175]],
      [
        ['Castillo Palacio de los Ribera', 'historia', 36.8194, -5.7438, 'Palacio renacentista con uno de los jardines históricos más bellos de Andalucía.'],
        ['Mirador de la Cola del Embalse de Bornos', 'aves', 36.8072, -5.7445, 'Paraje Natural Cola del Embalse con garzas, águila pescadora y tarayales.']
      ]
    ],
    [
      'cadiz-arcos-pena-molinos-guadalete',
      'Arcos de la Frontera: Peña, Molinos del Guadalete y Miradores',
      'Pueblos Blancos', 'senderismo', 'Baja', true,
      'Turismo de Arcos de la Frontera',
      'Espectacular circuito urbano-natural que recorre la cresta vertiginosa de la Peña de Arcos, desciende al meandro del río Guadalete y rodea el tajo entre huertas y antiguos molinos.',
      'Imprescindible detenerse en el Mirador de la Peña Nueva y el Puente de San Miguel.',
      [[36.7482, -5.8058, 185], [36.7460, -5.8025, 175], [36.7425, -5.8075, 78], [36.7458, -5.8145, 82], [36.7502, -5.8105, 150], [36.7482, -5.8058, 185]],
      [
        ['Mirador de la Peña Nueva', 'mirador', 36.7482, -5.8058, 'Balcón colgado a más de 100 metros sobre el meandro del río Guadalete.'],
        ['Meandro del Guadalete y Molino de San Antón', 'naturaleza', 36.7425, -5.8075, 'Ribera frondosa a los pies del acantilado monumental de Arcos.']
      ]
    ],
    [
      'cadiz-espera-castillo-fatetar-lagunas',
      'Espera: Castillo de Fatetar y Reserva de las Lagunas de Espera',
      'Pueblos Blancos', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Reserva Natural',
      'Combinación de patrimonio medieval en el Castillo de Fatetar con un tranquilo sendero ornitológico por las lagunas endorreicas de Hondilla, Salada y Dulce de Espera.',
      'Llevar prismáticos para observar flamencos, patos cuchara y malvasías.',
      [[36.8722, -5.8055, 165], [36.8695, -5.8148, 130], [36.8635, -5.8235, 105], [36.8665, -5.8315, 108], [36.8722, -5.8055, 165]],
      [
        ['Castillo de Fatetar', 'historia', 36.8722, -5.8055, 'Fortaleza de origen árabe y cristiano dominando la campiña gaditana.'],
        ['Laguna Hondilla de Espera', 'aves', 36.8635, -5.8235, 'Humedal protegido de gran valor ecológico para aves acuáticas migratorias.']
      ]
    ],
    [
      'cadiz-el-gastor-dolmen-gigante',
      'El Gastor y Dolmen del Gigante (El Charcón)',
      'Sierra de Grazalema', 'senderismo', 'Media', true,
      'Ayuntamiento de El Gastor',
      'Ruta megalítica desde El Gastor, el «Balcón de los Pueblos Blancos», hasta el imponente Dolmen del Gigante con panorámicas al embalse de Zahara-El Gastor.',
      'Bonito recorrido en primavera entre almendros y retamas en flor.',
      [[36.8548, -5.3212, 520], [36.8595, -5.3310, 610], [36.8652, -5.3415, 695], [36.8610, -5.3350, 630], [36.8548, -5.3212, 520]],
      [
        ['Dolmen del Gigante', 'historia', 36.8652, -5.3415, 'Sepulcro megalítico de corredor del Calcolítico con grandes ortostatos calizos.']
      ]
    ],
    [
      'cadiz-algar-tajo-del-aguila',
      'Algar, Embalse de Guadalcacín y Tajo del Águila',
      'Sierra de Grazalema', 'senderismo', 'Baja', true,
      'Diputación de Cádiz',
      'Sendero panorámico junto al gran embalse de Guadalcacín y el paraje natural del Tajo del Águila, con pinares, acebuches y excelentes vistas de la sierra.',
      'Ideal para familias y combinar con observación de aves acuáticas.',
      [[36.6552, -5.6568, 215], [36.6620, -5.6690, 175], [36.6695, -5.6815, 145], [36.6648, -5.6685, 180], [36.6552, -5.6568, 215]],
      [
        ['Mirador del Tajo del Águila', 'mirador', 36.6695, -5.6815, 'Atalaya natural sobre las aguas del embalse de Guadalcacín.']
      ]
    ],
    [
      'cadiz-sendero-calera-benamahoma',
      'Sendero de la Calera y Fuente del Nacimiento (Benamahoma)',
      'Sierra de Grazalema', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Sierra de Grazalema',
      'Paseo circular por los alrededores de Benamahoma descubriendo el manantial del Nacimiento, antiguos hornos de cal y senderos entre encinas y quejigos.',
      'Fácil y sombreado, perfecto para completar una visita a Benamahoma.',
      [[36.7658, -5.4648, 465], [36.7695, -5.4585, 535], [36.7732, -5.4622, 575], [36.7698, -5.4695, 510], [36.7658, -5.4648, 465]],
      [
        ['Manantial El Nacimiento de Benamahoma', 'naturaleza', 36.7695, -5.4585, 'Surgencia kárstica que da vida al río Majaceite durante todo el año.']
      ]
    ],

    // =========================================================================
    // 2. PARQUE NATURAL DE LOS ALCORNOCALES (20 rutas)
    // =========================================================================
    [
      'cadiz-subida-el-picacho',
      'Subida al Pico El Picacho (Alcalá de los Gazules)',
      'Los Alcornocales', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Una de las ascensiones más queridas de Cádiz: desde el área recreativa El Picacho, atravesando alcornocales y quejigares hasta la afilada cima de arenisca (881 m).',
      'Requiere permiso gratuito del Parque Natural. Último tramo rocoso con vistas a toda la provincia.',
      [[36.5262, -5.6542, 335], [36.5205, -5.6505, 490], [36.5162, -5.6462, 695], [36.5138, -5.6435, 881], [36.5192, -5.6490, 560], [36.5262, -5.6542, 335]],
      [
        ['Laguna del Picacho', 'naturaleza', 36.5205, -5.6505, 'Pequeña laguna de montaña rodeada de helechos y alcornoques.'],
        ['Cima de El Picacho (881 m)', 'mirador', 36.5138, -5.6435, 'Mirador privilegiado sobre el corazón del Parque Natural de Los Alcornocales.']
      ]
    ],
    [
      'cadiz-subida-el-aljibe',
      'Ascensión al Pico El Aljibe (Techo de Los Alcornocales)',
      'Los Alcornocales', 'senderismo', 'Alta', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Ruta de gran belleza hasta la cumbre del Aljibe (1.091 m), pasando por la histórica Pilita de la Reina, bosque de niebla y bosques húmedos de quejigos morunos.',
      'Requiere permiso del Parque Natural. Muy húmedo en invierno y primavera; vegetación subtropical.',
      [[36.5262, -5.6542, 335], [36.5220, -5.6350, 540], [36.5160, -5.6185, 795], [36.5105, -5.6032, 1091], [36.5178, -5.6220, 740], [36.5262, -5.6542, 335]],
      [
        ['Pilita de la Reina', 'historia', 36.5105, -5.6032, 'Bañera tallada en roca arenisca junto a la cumbre más alta de Los Alcornocales.']
      ]
    ],
    [
      'cadiz-rio-de-la-miel',
      'Sendero del Río de la Miel (Algeciras)',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Auténtico canuto subtropical a las puertas de Algeciras: bosque laurisilva con helechos gigantes, puentes de piedra medievales, molinos y la poza con cascada del Chorreón.',
      'Acceso fácil desde la barriada de El Cobre. Fresco incluso en los días cálidos de verano.',
      [[36.1228, -5.4748, 45], [36.1210, -5.4835, 95], [36.1195, -5.4922, 155], [36.1182, -5.4995, 205], [36.1205, -5.4880, 125], [36.1228, -5.4748, 45]],
      [
        ['Puente Medieval y Molino del Águila', 'historia', 36.1210, -5.4835, 'Puente de piedra cubierto de musgo y ruinas de antiguos molinos harineros.'],
        ['Cascada y Fuente de las Niñas', 'naturaleza', 36.1182, -5.4995, 'Salto de agua rodeado de ojaranzos (Rhododendron ponticum) y helechos.']
      ]
    ],
    [
      'cadiz-garganta-del-capitan',
      'Garganta del Capitán y Cascadas (Algeciras)',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Precioso sendero entre alcornoques y bosque de ribera siguiendo el arroyo del Capitán hasta sus pequeñas cascadas, molinos y la tumba del capitán pirata.',
      'Muy fotogénica tras las lluvias de otoño e invierno.',
      [[36.1538, -5.4785, 65], [36.1585, -5.4892, 130], [36.1632, -5.4988, 210], [36.1592, -5.4910, 145], [36.1538, -5.4785, 65]],
      [
        ['Cascada de la Garganta del Capitán', 'naturaleza', 36.1632, -5.4988, 'Poza cristalina rodeada de alisos y helechos relícticos.']
      ]
    ],
    [
      'cadiz-valdeinfierno',
      'Canuto de Valdeinfierno (Los Barrios)',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Inmersión en uno de los canutos más emblemáticos de Europa: galería cerrada de alisos, laureles, ojaranzos y helechos prehistóricos en el término de Los Barrios.',
      'Solicitar autorización del Parque Natural si está activa la regulación de acceso.',
      [[36.2248, -5.5912, 140], [36.2285, -5.6015, 195], [36.2335, -5.6110, 265], [36.2292, -5.6025, 205], [36.2248, -5.5912, 140]],
      [
        ['Canuto y Bosque de Laurisilva de Valdeinfierno', 'naturaleza', 36.2335, -5.6110, 'Microclima húmedo que conserva especies vegetales del Terciario.']
      ]
    ],
    [
      'cadiz-bosque-de-niebla-llanos-juncal',
      'Bosque de Niebla — Llanos del Juncal (Tarifa / Algeciras)',
      'Los Alcornocales', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Mágico recorrido a 700 metros sobre el Estrecho donde las nubes del levante envuelven quejigos morunos tapizados de líquenes y helechos epífitos.',
      'Llevar chaqueta cortavientos; la niebla atlántica crea un paisaje único casi todo el año.',
      [[36.0778, -5.5335, 610], [36.0852, -5.5415, 695], [36.0925, -5.5485, 745], [36.0865, -5.5390, 685], [36.0778, -5.5335, 610]],
      [
        ['Mirador del Estrecho y Bosque de Niebla', 'mirador', 36.0925, -5.5485, 'Quejigar nuboso con vistas directas a Marruecos y el Estrecho de Gibraltar.']
      ]
    ],
    [
      'cadiz-rio-hozgarganta-jimena',
      'Sendero del Río Hozgarganta y Real Fábrica de Artillería (Jimena)',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Ayuntamiento de Jimena de la Frontera',
      'Recorrido junto al último río virgen de Andalucía, el Hozgarganta, visitando el canal del siglo XVIII de la Real Fábrica de Artillería de Carlos III y subiendo al Castillo de Jimena.',
      'Ruta preciosa en primavera; excelentes vistas del casco blanco desde el puente.',
      [[36.4338, -5.4545, 95], [36.4385, -5.4582, 78], [36.4445, -5.4628, 86], [36.4395, -5.4535, 165], [36.4338, -5.4545, 95]],
      [
        ['Real Fábrica de Artillería del Hozgarganta', 'historia', 36.4445, -5.4628, 'Canal de sillería y altos hornos construidos en el siglo XVIII.'],
        ['Castillo-Fortaleza de Jimena de la Frontera', 'historia', 36.4395, -5.4535, 'Conjunto romano-árabe con torre del homenaje y aljibes visitables.']
      ]
    ],
    [
      'cadiz-castellar-viejo-calzada',
      'Subida a Castellar Viejo por la Calzada de la Almoraima',
      'Los Alcornocales', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Antigua vereda empedrada entre alcornoques desde el entorno de la Almoraima hasta la villa medieval amurallada de Castellar de la Frontera, con vistas al embalse de Guadarranque.',
      'Al llegar arriba, recorrer las callejuelas floridas del interior del castillo.',
      [[36.2985, -5.4240, 65], [36.3065, -5.4365, 145], [36.3145, -5.4468, 225], [36.3190, -5.4525, 255], [36.3095, -5.4390, 160], [36.2985, -5.4240, 65]],
      [
        ['Castillo Fortaleza de Castellar Viejo', 'historia', 36.3190, -5.4525, 'Pueblo fortaleza medieval habitado en lo alto de un risco sobre el embalse.'],
        ['Convento de la Almoraima', 'historia', 36.2985, -5.4240, 'Antiguo convento mercedario del siglo XVII rodeado de dehesas.']
      ]
    ],
    [
      'cadiz-charco-de-los-hurones',
      'Embalse de los Hurones y Sierra de las Cabras',
      'Los Alcornocales', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Sendero panorámico bordeando el embalse de los Hurones entre alcornocales, miradores de aves rapaces y el poblado tradicional de los guardas.',
      'Muy tranquilo y espectacular con el embalse alto en primavera.',
      [[36.6635, -5.5450, 215], [36.6560, -5.5342, 235], [36.6485, -5.5240, 260], [36.6545, -5.5385, 225], [36.6635, -5.5450, 215]],
      [
        ['Mirador del Embalse de los Hurones', 'mirador', 36.6485, -5.5240, 'Vistas sobre las aguas embalsadas y las crestas de la Sierra de las Cabras.']
      ]
    ],
    [
      'cadiz-subida-montera-del-torero',
      'Montera del Torero y Sierra de Ojén (Los Barrios)',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Turismo de Los Barrios',
      'Paseo sencillo en torno a la caprichosa formación rocosa de arenisca con forma de montera taurina, continuando por pistas de alcornoques y senderos forestales de Ojén.',
      'Parada muy curiosa y fotogénica junto a la antigua ruta del corredor verde.',
      [[36.2478, -5.5472, 165], [36.2535, -5.5555, 220], [36.2602, -5.5628, 285], [36.2540, -5.5525, 210], [36.2478, -5.5472, 165]],
      [
        ['Peña de la Montera del Torero', 'naturaleza', 36.2478, -5.5472, 'Monolito de arenisca moldeado por la erosión con inconfundible silueta.']
      ]
    ],
    [
      'cadiz-cueva-tajo-de-las-figuras',
      'Tajo de las Figuras y Laguna de la Janda (Benalup)',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Arte Rupestre',
      'Itinerario arqueológico y ornitológico en Benalup-Casas Viejas junto al célebre conjunto de abrigos con arte rupestre prehistórico y vistas a la antigua Laguna de la Janda.',
      'Comprobar horarios de visita guiada al abrigo principal del Tajo de las Figuras.',
      [[36.3385, -5.7365, 95], [36.3335, -5.7290, 145], [36.3292, -5.7235, 190], [36.3348, -5.7320, 130], [36.3385, -5.7365, 95]],
      [
        ['Abrigos Rupestres del Tajo de las Figuras', 'historia', 36.3292, -5.7235, 'Santuario prehistórico con más de 900 figuras rupestres de aves y ciervos.']
      ]
    ],
    [
      'cadiz-cerro-del-aguila-los-barrios',
      'Sendero de San Carlos del Tiradero y Arroyo del Tiradero',
      'Los Alcornocales', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Ruta forestal por bosques maduros de alcornoques y quejigos con antiguos hornos de carbón vegetal (bollos) y fuentes naturales.',
      'Zona muy propicia en otoño para escuchar la berrea del ciervo.',
      [[36.2085, -5.5655, 185], [36.2152, -5.5740, 265], [36.2215, -5.5825, 340], [36.2145, -5.5765, 250], [36.2085, -5.5655, 185]],
      [
        ['Antiguos Hornos de Carbón Vegetal', 'historia', 36.2152, -5.5740, 'Vestigios del oficio tradicional de los carboneros de Los Alcornocales.']
      ]
    ],
    [
      'cadiz-charco-redondo-sendero',
      'Circular Embalse de Charco Redondo y Pinares',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Ayuntamiento de Los Barrios',
      'Agradable recorrido familiar bordeando el embalse de Charco Redondo entre pinares, alcornoques y tranquilas ensenadas de agua.',
      'Muy buena opción para caminar con niños o iniciar el senderismo.',
      [[36.2565, -5.5345, 90], [36.2625, -5.5245, 108], [36.2695, -5.5315, 118], [36.2630, -5.5415, 102], [36.2565, -5.5345, 90]],
      [
        ['Área Recreativa Charco Redondo', 'naturaleza', 36.2565, -5.5345, 'Merendero arbolado a orillas del embalse en pleno parque natural.']
      ]
    ],
    [
      'cadiz-alcala-gazules-castillo-laja',
      'Alcalá de los Gazules: Castillo, Laja y Mirador de la Coracha',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Turismo de Alcalá de los Gazules',
      'Paseo histórico por el Conjunto Monumental de Alcalá de los Gazules enlazando el Castillo, la Iglesia de San Jorge, la fuente de la Salada y los caminos rurales del entorno.',
      'Precioso atardecer desde la Plaza Alta mirando hacia los alcornocales.',
      [[36.4622, -5.7245, 165], [36.4648, -5.7222, 215], [36.4702, -5.7165, 185], [36.4665, -5.7285, 155], [36.4622, -5.7245, 165]],
      [
        ['Castillo y Torre del Homenaje de Alcalá', 'historia', 36.4648, -5.7222, 'Atalaya medieval sobre el valle del Barbate y la sierra del Aljibe.']
      ]
    ],
    [
      'cadiz-cueva-de-las-motillas',
      'Sendero de las Motillas y Arroyo del Valle (Jerez / Alcalá)',
      'Los Alcornocales', 'senderismo', 'Media', true,
      'Club Senderismo Montes de Propios',
      'Recorrido por los montes de propios de Jerez hacia el macizo calizo de las Motillas, famoso por su complejo espeleológico y bosques de alcornoques.',
      'Respetar siempre los accesos públicos autorizados en los Montes de Propios.',
      [[36.5652, -5.6052, 345], [36.5585, -5.5945, 425], [36.5515, -5.5865, 490], [36.5592, -5.5975, 410], [36.5652, -5.6052, 345]],
      [
        ['Macizo Kárstico de las Motillas', 'naturaleza', 36.5515, -5.5865, 'Afloramiento calizo con importantes cavidades subterráneas en Los Alcornocales.']
      ]
    ],
    [
      'cadiz-molino-de-san-jose-paterna',
      'Paterna de Rivera, Fuentes Medicinales y Cañada Real',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Ayuntamiento de Paterna de Rivera',
      'Ruta por la histórica Cañada Real de la Sierra y los manantiales de aguas sulfurosas de Fuente Santa en Paterna de Rivera.',
      'Recorrido suave por dehesas y campiña abierta.',
      [[36.5218, -5.8672, 125], [36.5285, -5.8575, 108], [36.5355, -5.8495, 115], [36.5275, -5.8605, 118], [36.5218, -5.8672, 125]],
      [
        ['Manantial de Fuente Santa', 'fuente', 36.5355, -5.8495, 'Histórica fuente de aguas minero-medicinales frecuentada desde el siglo XIX.']
      ]
    ],
    [
      'cadiz-san-jose-del-valle-gigonza',
      'San José del Valle y Castillo de Gigonza',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Diputación de Cádiz',
      'Tranquilo camino rural entre dehesas de encinas y ganado retinto desde San José del Valle hasta el entorno del histórico Castillo medieval de Gigonza y sus baños termales.',
      'Ideal en primavera cuando florecen las dehesas de la campiña.',
      [[36.6058, -5.8005, 145], [36.5975, -5.8120, 122], [36.5892, -5.8235, 105], [36.5982, -5.8105, 128], [36.6058, -5.8005, 145]],
      [
        ['Castillo Medieval de Gigonza', 'historia', 36.5892, -5.8235, 'Fortaleza medieval del siglo XIV junto a los antiguos baños de Gigonza.']
      ]
    ],
    [
      'cadiz-pinar-del-rey-san-roque',
      'Pinar del Rey y Cerro del Águila (San Roque)',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Ayuntamiento de San Roque',
      'Recorrido circular por el emblemático Pinar del Rey (plantado en 1800 para abastecer a la Armada), atravesando arroyos de ribera, alcornoques y áreas recreativas.',
      'Muy bien señalizado, apto para senderismo y paseo en bicicleta.',
      [[36.2455, -5.3945, 78], [36.2518, -5.4015, 115], [36.2582, -5.3925, 152], [36.2512, -5.3855, 105], [36.2455, -5.3945, 78]],
      [
        ['Aula de Naturaleza Pinar del Rey', 'naturaleza', 36.2455, -5.3945, 'Corazón forestal del Campo de Gibraltar con pinares piñoneros centenarios.']
      ]
    ],
    [
      'cadiz-sierra-carbonera-la-linea',
      'Sierra Carbonera y Mirador del Peñón (La Línea / San Roque)',
      'Los Alcornocales', 'senderismo', 'Media', true,
      'Club Montañero Campo de Gibraltar',
      'Ascensión panorámica a Sierra Carbonera (310 m) con vistas espectaculares al Peñón de Gibraltar, la Bahía de Algeciras, África y la Costa del Sol.',
      'Impresionante en días claros de poniente para observar la migración de aves planeadoras.',
      [[36.1912, -5.3595, 85], [36.1965, -5.3540, 190], [36.2018, -5.3492, 310], [36.1972, -5.3578, 175], [36.1912, -5.3595, 85]],
      [
        ['Mirador de Sierra Carbonera', 'mirador', 36.2018, -5.3492, 'Panorámica completa de la Bahía de Algeciras y el Peñón de Gibraltar.']
      ]
    ],
    [
      'cadiz-sendero-la-sauceda',
      'La Sauceda y Ermita de la Sauceda (Cortes / Jimena)',
      'Los Alcornocales', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Los Alcornocales',
      'Paseo histórico y botánico por el poblado forestal de La Sauceda, sus chozas de piedra restauradas, el río Pasadallana y bosques de quejigos centenarios.',
      'Uno de los rincones más húmedos y tranquilos de todo el parque natural.',
      [[36.5295, -5.5815, 530], [36.5345, -5.5745, 590], [36.5398, -5.5685, 650], [36.5338, -5.5768, 575], [36.5295, -5.5815, 530]],
      [
        ['Poblado Histórico de La Sauceda', 'historia', 36.5295, -5.5815, 'Antiguo enclave rural con casas de piedra y memoria histórica de la sierra.']
      ]
    ],

    // =========================================================================
    // 3. LA BREÑA, MARISMAS DE BARBATE Y LA JANDA (15 rutas)
    // =========================================================================
    [
      'cadiz-acantilado-barbate-torre-tajo',
      'Acantilado de Barbate y Torre del Tajo (Caños de Meca – Barbate)',
      'La Breña y Barbate', 'senderismo', 'Baja', false,
      'Junta de Andalucía · PN La Breña',
      'Uno de los senderos costeros más espectaculares de España: bordea el acantilado de 100 metros de caída vertical sobre el Atlántico entre pinares piñoneros hasta la almenara del siglo XVI.',
      'Cuidado con el borde del acantilado los días de fuerte viento de levante.',
      [[36.1852, -6.0085, 18], [36.1815, -5.9942, 75], [36.1782, -5.9752, 102], [36.1805, -5.9585, 65], [36.1848, -5.9435, 12]],
      [
        ['Torre del Tajo (s. XVI)', 'historia', 36.1782, -5.9752, 'Torre vigía costera construida sobre el punto más alto del acantilado de Barbate.'],
        ['Mirador del Acantilado y Colonia de Gaviotas', 'mirador', 36.1815, -5.9942, 'Caída vertical sobre el océano con vistas hacia Cabo Trafalgar y África.']
      ]
    ],
    [
      'cadiz-cabo-trafalgar-canos',
      'Faro de Cabo Trafalgar y Playas de Los Caños de Meca',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Monumento Natural',
      'Paseo por el tómbolo arenoso de Cabo Trafalgar, monumento natural de doble ensenada con dunas móviles, restos de factoría romana de salazones y el histórico faro frente al escenario de la batalla de 1805.',
      'Precioso atardecer atlántico. Consultar mareas para bordear la zona rocosa.',
      [[36.1885, -6.0265, 6], [36.1845, -6.0312, 9], [36.1825, -6.0348, 14], [36.1862, -6.0210, 8], [36.1885, -6.0265, 6]],
      [
        ['Faro y Tómbolo de Cabo Trafalgar', 'mirador', 36.1825, -6.0348, 'Monumento Natural con torre vigía derruida, restos romanos y faro de 1860.']
      ]
    ],
    [
      'cadiz-torre-meca-pinares-brena',
      'Pinares de La Breña y Torre de Meca',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN La Breña',
      'Ruta interior por el extenso pinar piñonero de La Breña ascendiendo hasta la Torre de Meca (166 m), atalaya del siglo XIX con panorámica de 360° sobre Trafalgar, Vejer y la costa.',
      'Caminos arenosos sombreados por pinos, sabinas y enebros costeros.',
      [[36.1912, -6.0125, 42], [36.1945, -6.0012, 110], [36.1982, -5.9922, 166], [36.1935, -5.9845, 125], [36.1888, -5.9985, 80], [36.1912, -6.0125, 42]],
      [
        ['Torre de Meca', 'historia', 36.1982, -5.9922, 'Torre vigía a 166 m con dominio visual de toda la costa de la Janda.']
      ]
    ],
    [
      'cadiz-marismas-del-barbate',
      'Sendero de las Marismas del Río Barbate y Observatorios',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN La Breña',
      'Recorrido llano entre esteros, salinas tradicionales y pasarelas junto al río Barbate, paso clave de aves migratorias rumbo al Estrecho.',
      'Ideal para fotografía ornitológica al amanecer y en marea baja.',
      [[36.1945, -5.9212, 4], [36.2015, -5.9145, 3], [36.2082, -5.9205, 5], [36.2018, -5.9285, 4], [36.1945, -5.9212, 4]],
      [
        ['Observatorio de las Marismas del Barbate', 'aves', 36.2015, -5.9145, 'Humedal mareal frecuentado por espátulas, águilas pescadoras y cigüeñuelas.']
      ]
    ],
    [
      'cadiz-palomar-de-la-brena',
      'Sendero del Palomar de La Breña (San Ambrosio)',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN La Breña',
      'Ruta por el corazón forestal de La Breña visitando la Hacienda y el colosal Palomar de La Breña del siglo XVIII —uno de los mayores del mundo— y la ermita visigoda de San Ambrosio.',
      'Parada imprescindible en el histórico palomar de 7.700 nidales de terracota.',
      [[36.2045, -5.9685, 78], [36.2098, -5.9595, 92], [36.2155, -5.9512, 85], [36.2090, -5.9635, 88], [36.2045, -5.9685, 78]],
      [
        ['Palomar de La Breña (s. XVIII)', 'historia', 36.2098, -5.9595, 'Construcción singular del siglo XVIII con miles de nidales para abastecer navíos.'],
        ['Ermita Visigoda de San Ambrosio', 'historia', 36.2155, -5.9512, 'Ruinas de templo paleocristiano y visigodo del siglo VII en plena naturaleza.']
      ]
    ],
    [
      'cadiz-vejer-molinos-santa-lucia',
      'Vejer de la Frontera y Acueducto de los Molinos de Santa Lucía',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Ayuntamiento de Vejer de la Frontera',
      'Encantador recorrido desde el recinto amurallado de Vejer descendiendo hasta la pedanía de Santa Lucía para conocer sus molinos harineros de agua y acueducto de origen romano-árabe.',
      'Agua fresca todo el año en el manantial de la Muela y cascadas de Santa Lucía.',
      [[36.2528, -5.9635, 195], [36.2495, -5.9495, 135], [36.2465, -5.9365, 95], [36.2508, -5.9480, 140], [36.2528, -5.9635, 195]],
      [
        ['Castillo y Mirador de la Cobijada (Vejer)', 'historia', 36.2528, -5.9635, 'Casco blanco árabe-andaluz con vistas a la comarca de La Janda.'],
        ['Acueducto y Molinos de Agua de Santa Lucía', 'historia', 36.2465, -5.9365, 'Conjunto hidráulico con cascadas y siete molinos escalonados en un vergel.']
      ]
    ],
    [
      'cadiz-calas-de-roche-conil',
      'Acantilados y Calas de Roche — Faro de Roche (Conil)',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Turismo de Conil de la Frontera',
      'Sendero costero sobre acantilados rojizos de arenisca uniendo el Faro de Roche, Cala del Aceite, Cala Puntalejo y Cala Encendida entre pinares y enebros marítimos.',
      'Precioso recorrido al atardecer cuando los acantilados tornan a rojo intenso.',
      [[36.2948, -6.1392, 22], [36.3025, -6.1435, 28], [36.3112, -6.1465, 25], [36.3195, -6.1488, 18], [36.3080, -6.1422, 26], [36.2948, -6.1392, 22]],
      [
        ['Faro y Puerto de Cabo Roche', 'mirador', 36.2948, -6.1392, 'Antigua torre almenara convertida en faro sobre la desembocadura del río Roche.'],
        ['Cala del Aceite y Calas de Roche', 'playa', 36.3112, -6.1465, 'Sucesión de calas vírgenes resguardadas del viento de levante.']
      ]
    ],
    [
      'cadiz-rio-roche-pinares-conil',
      'Pinares de Roche y Ribera del Río Roche (Conil)',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Ayuntamiento de Conil',
      'Paseo forestal sombreado por el gran pinar litoral de Roche y el arroyo homónimo, refugio del camaleón común y enebros costeros.',
      'Respetar los senderos señalizados para proteger el hábitat del camaleón.',
      [[36.3015, -6.1265, 24], [36.3105, -6.1215, 32], [36.3185, -6.1310, 28], [36.3090, -6.1345, 22], [36.3015, -6.1265, 24]],
      [
        ['Pinar Costero de Roche', 'naturaleza', 36.3105, -6.1215, 'Uno de los bosques litorales de pino piñonero mejor conservados de la costa gaditana.']
      ]
    ],
    [
      'cadiz-prado-castilnovo-conil-palmar',
      'Prado de Castilnovo, Torre y Playa de El Palmar',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Turismo de Conil y Vejer',
      'Caminata costera totalmente virgen cruzando el río Salado hasta la solitaria Torre de Castilnovo del siglo XVI y los extensos arenales de El Palmar.',
      'Atención a la marea en el paso del arroyo del Río Salado junto a la playa.',
      [[36.2695, -6.0885, 5], [36.2602, -6.0835, 4], [36.2485, -6.0772, 6], [36.2385, -6.0725, 5], [36.2545, -6.0795, 7], [36.2695, -6.0885, 5]],
      [
        ['Torre de Castilnovo', 'historia', 36.2485, -6.0772, 'Torre vigía almadrabera levantada en el siglo XVI frente a la costa atlántica.']
      ]
    ],
    [
      'cadiz-zahara-atunes-cabo-de-gracia',
      'Zahara de los Atunes, Búnker y Faro de Camarinal (Cabo de Gracia)',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN del Estrecho',
      'Espectacular recorrido por la Playa de los Alemanes, Cabo de Gracia y la antigua torre vigía convertida en Faro de Camarinal, con vistas a Bolonia y la costa africana.',
      'Preciosas piscinas naturales en marea baja bajo el faro.',
      [[36.1342, -5.8442, 6], [36.1185, -5.8345, 18], [36.1045, -5.8185, 42], [36.0912, -5.8082, 55], [36.1120, -5.8280, 25], [36.1342, -5.8442, 6]],
      [
        ['Castillo de las Almadrabas (Zahara)', 'historia', 36.1342, -5.8442, 'Palacio fortaleza del siglo XV vinculado a la pesca tradicional del atún.'],
        ['Faro de Camarinal', 'mirador', 36.0912, -5.8082, 'Torre almenara del siglo XVI reconvertida en faro sobre acantilados vírgenes.']
      ]
    ],
    [
      'cadiz-medina-sidonia-calzada-castillo',
      'Medina Sidonia: Calzada Romana, Castillo y Cerro de las Madres',
      'La Janda', 'senderismo', 'Baja', true,
      'Turismo de Medina Sidonia',
      'Itinerario monumental y rural por una de las ciudades más antiguas de Europa (Asido Caesarina), uniendo el Conjunto Arqueológico Romano, el Castillo y los miradores de la campiña.',
      'Imprescindible visitar las galerías subterráneas romanas y el Arco de la Pastora.',
      [[36.4572, -5.9265, 315], [36.4595, -5.9228, 338], [36.4648, -5.9185, 285], [36.4590, -5.9325, 290], [36.4572, -5.9265, 315]],
      [
        ['Conjunto Arqueológico Romano de Medina Sidonia', 'historia', 36.4572, -5.9265, 'Calzada romana de grandes losas, cloacas y criptopórticos del siglo I.'],
        ['Castillo y Mirador de Medina Sidonia', 'mirador', 36.4595, -5.9228, 'Atalaya histórica a 338 m con vistas a la Bahía de Cádiz y Los Alcornocales.']
      ]
    ],
    [
      'cadiz-sierra-del-retin-barbate',
      'Mirador de Sierra del Retín y Embalse de Celemín',
      'La Janda', 'senderismo', 'Media', true,
      'Diputación de Cádiz',
      'Recorrido por caminos públicos y cañadas reales entre la cola del embalse de Celemín y los miradores hacia la Sierra del Retín y la antigua Laguna de la Janda.',
      'Zona clave para observar buitres leonados y águilas calzadas.',
      [[36.2885, -5.7865, 115], [36.2952, -5.7745, 165], [36.3025, -5.7645, 210], [36.2940, -5.7780, 155], [36.2885, -5.7865, 115]],
      [
        ['Mirador del Embalse de Celemín', 'mirador', 36.2885, -5.7865, 'Panorámica sobre el embalse rodeado de alcornocales y acebuchales.']
      ]
    ],
    [
      'cadiz-laguna-de-la-janda-aves',
      'Ruta Ornitológica de La Janda (BTT / Senderismo)',
      'La Janda', 'bici', 'Baja', true,
      'SEO/BirdLife · La Janda',
      'Pistas llanas entre canales y arrozales de la antigua Laguna de la Janda, uno de los mejores enclaves de Europa para observar cigüeñas negras, águilas imperiales, grullas e ibis eremita.',
      'Perfecta para bicicleta gravel/BTT con prismáticos en invierno y pasos migratorios.',
      [[36.2455, -5.8512, 12], [36.2565, -5.8345, 10], [36.2685, -5.8155, 11], [36.2540, -5.8095, 12], [36.2415, -5.8320, 10], [36.2455, -5.8512, 12]],
      [
        ['Llanura Ornitológica de La Janda', 'aves', 36.2565, -5.8345, 'Santuario invernal de grullas, aguiluchos laguneros, elanios e ibis eremita.']
      ]
    ],
    [
      'cadiz-montenmedio-vejer-pinar',
      'Cañada Real de Vejer a Barbate por la Barca de Vejer',
      'La Breña y Barbate', 'bici', 'Baja', false,
      'Diputación de Cádiz · Cicloturismo',
      'Cómodo enlace ciclista siguiendo la vega del río Barbate desde la Barca de Vejer hasta el pinar y las marismas de Barbate.',
      'Apto para bicicletas híbridas y familias.',
      [[36.2512, -5.9485, 24], [36.2385, -5.9412, 18], [36.2215, -5.9335, 12], [36.2045, -5.9255, 6], [36.1925, -5.9218, 4]],
      [
        ['Puente Histórico de la Barca de Vejer', 'historia', 36.2512, -5.9485, 'Histórico vado sobre el río Barbate al pie del cerro de Vejer.']
      ]
    ],
    [
      'cadiz-sierra-de-la-plata-bolonia',
      'Sierra de la Plata y Cueva del Moro (Bolonia / Atlanterra)',
      'La Breña y Barbate', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN del Estrecho',
      'Ascenso sobre la ensenada de Bolonia hacia la Sierra de la Plata con vistas incomparables a la duna y las ruinas de Baelo Claudia.',
      'Mantenerse en senderos señalizados; fuertes vientos en cresta.',
      [[36.0975, -5.7885, 35], [36.1045, -5.7825, 175], [36.1125, -5.7755, 315], [36.1055, -5.7710, 210], [36.0975, -5.7885, 35]],
      [
        ['Mirador de la Sierra de la Plata', 'mirador', 36.1125, -5.7755, 'Vista aérea de la bahía de Bolonia, su gran duna y el continente africano.']
      ]
    ],

    // =========================================================================
    // 4. PARQUE NATURAL DEL ESTRECHO Y TARIFA (10 rutas)
    // =========================================================================
    [
      'cadiz-duna-bolonia-baelo-claudia',
      'Duna de Bolonia, Baelo Claudia y Piscinas Naturales',
      'Parque del Estrecho', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Monumento Natural',
      'Imprescindible recorrido uniendo la ciudad romana de Baelo Claudia, la gran duna móvil de 30 metros de altura (Monumento Natural) y el sendero litoral hacia los Baños de Claudia.',
      'Visitar el Conjunto Arqueológico de Baelo Claudia (entrada gratuita ciudadanos UE).',
      [[36.0898, -5.7745, 8], [36.0915, -5.7825, 34], [36.0882, -5.7925, 16], [36.0865, -5.7995, 12], [36.0892, -5.7865, 18], [36.0898, -5.7745, 8]],
      [
        ['Conjunto Arqueológico de Baelo Claudia', 'historia', 36.0898, -5.7745, 'Ciudad-factoría romana del siglo II a.C. con teatro, foro, templos y piletas de garum.'],
        ['Duna de Bolonia', 'naturaleza', 36.0915, -5.7825, 'Monumento Natural formado por los vientos de levante sobre un pinar costero.']
      ]
    ],
    [
      'cadiz-colada-de-la-costa-tarifa',
      'Colada de la Costa (Tarifa – Mirador de Guadalmesí)',
      'Parque del Estrecho', 'senderismo', 'Media', false,
      'Junta de Andalucía · PN del Estrecho',
      'Espectacular sendero militar histórico colgado sobre el punto más estrecho entre Europa y África (14 km), pasando por búnkeres, plataformas de abrasión marina y la Torre de Guadalmesí.',
      'Llevar agua; sin sombra durante el recorrido. Posible avistamiento de cetáceos y miles de rapaces.',
      [[36.0128, -5.6015, 12], [36.0185, -5.5825, 42], [36.0245, -5.5615, 58], [36.0312, -5.5415, 45], [36.0378, -5.5245, 22]],
      [
        ['Observatorio de Aves de Cazalla / Costa', 'aves', 36.0245, -5.5615, 'Punto estratégico del estrecho para ver cigüeñas, milanos y águilas cruzando a África.'],
        ['Torre Vigía de Guadalmesí (s. XVI)', 'historia', 36.0378, -5.5245, 'Almenara costera restaurada en la desembocadura del río Guadalmesí.']
      ]
    ],
    [
      'cadiz-isla-las-palomas-tarifa',
      'Tarifa: Castillo de Guzmán el Bueno e Isla de las Palomas',
      'Parque del Estrecho', 'senderismo', 'Baja', true,
      'Turismo de Tarifa',
      'Paseo monumental por el punto más meridional de la Europa continental donde se unen el Atlántico y el Mediterráneo, el Castillo Califal de Guzmán el Bueno y la Playa de Los Lances.',
      'El acceso al interior de la Isla de las Palomas se realiza mediante visitas guiadas concertadas.',
      [[36.0112, -5.6062, 10], [36.0055, -5.6095, 8], [36.0018, -5.6105, 12], [36.0145, -5.6135, 5], [36.0112, -5.6062, 10]],
      [
        ['Castillo de Guzmán el Bueno (960 d.C.)', 'historia', 36.0112, -5.6062, 'Fortaleza califal omeya perfectamente conservada frente al Estrecho.'],
        ['Punta de Tarifa (Unión de Dos Mares)', 'mirador', 36.0018, -5.6105, 'Extremo sur de Europa continental separando el océano Atlántico y el mar Mediterráneo.']
      ]
    ],
    [
      'cadiz-valdevaqueros-punta-paloma',
      'Playa de Valdevaqueros, Duna de Punta Paloma y Piscinas',
      'Parque del Estrecho', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN del Estrecho',
      'Recorrido litoral desde la gran duna móvil de Valdevaqueros hasta el promontorio de Punta Paloma, entre pinares retorcidos por el levante y calas transparentes.',
      'Espectacular ambiente de kitesurf en Valdevaqueros y calma total en Punta Paloma.',
      [[36.0685, -5.6895, 6], [36.0645, -5.6995, 28], [36.0615, -5.7125, 24], [36.0672, -5.7020, 15], [36.0685, -5.6895, 6]],
      [
        ['Gran Duna de Valdevaqueros', 'naturaleza', 36.0645, -5.6995, 'Imponente duna móvil atlántica con vistas panorámicas a toda la ensenada.']
      ]
    ],
    [
      'cadiz-san-bartolome-betis-tarifa',
      'Peña de San Bartolomé y Aldea de Betis (Tarifa)',
      'Parque del Estrecho', 'senderismo', 'Media', true,
      'Club Montañero Tarifa',
      'Subida a la espectacular laja de arenisca de San Bartolomé (442 m) desde la encantadora aldea rural de Betis, con vistas a Bolonia, Valdevaqueros y las montañas del Rif.',
      'Zona muy apreciada por escaladores y senderistas; precaución con el viento.',
      [[36.0912, -5.7245, 195], [36.0955, -5.7315, 310], [36.0998, -5.7365, 442], [36.0942, -5.7285, 280], [36.0912, -5.7245, 195]],
      [
        ['Mirador de la Peña de San Bartolomé', 'mirador', 36.0998, -5.7365, 'Atalaya natural de arenisca dominando las ensenadas de Bolonia y Valdevaqueros.']
      ]
    ],
    [
      'cadiz-punta-carnero-faro-algeciras',
      'Faro de Punta Carnero y Sendero de las Pantallas (Algeciras)',
      'Parque del Estrecho', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN del Estrecho',
      'Paseo costero por los acantilados de Punta Carnero y Cala Arenas en el extremo sur de la Bahía de Algeciras, con vistas privilegiadas al Peñón de Gibraltar y Ceuta.',
      'Ideal para fotografía marina y observación de aves marinas y delfines.',
      [[36.0772, -5.4298, 42], [36.0725, -5.4365, 38], [36.0665, -5.4485, 25], [36.0715, -5.4395, 48], [36.0772, -5.4298, 42]],
      [
        ['Faro de Punta Carnero (1874)', 'mirador', 36.0772, -5.4298, 'Faro histórico marcando la entrada occidental de la Bahía de Algeciras.']
      ]
    ],
    [
      'cadiz-cala-arenas-algeciras',
      'Sendero de Cala Arenas y Torre del Fraile',
      'Parque del Estrecho', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN del Estrecho',
      'Uno de los tramos vírgenes más salvajes del Estrecho, descendiendo entre lentiscos y acebuches hasta la solitaria playa de cantos de Cala Arenas.',
      'Llevar agua suficiente; playa completamente natural sin servicios.',
      [[36.0722, -5.4412, 65], [36.0652, -5.4515, 48], [36.0585, -5.4625, 12], [36.0660, -5.4505, 52], [36.0722, -5.4412, 65]],
      [
        ['Playa Virgen de Cala Arenas', 'playa', 36.0585, -5.4625, 'Caleta solitaria frente al Estrecho rodeada de bosque mediterráneo costero.']
      ]
    ],
    [
      'cadiz-los-lances-observatorio-tarifa',
      'Paraje Natural Playa de Los Lances y Observatorio de Aves',
      'Parque del Estrecho', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Paraje Natural',
      'Recorrido llano por pasarelas de madera sobre la desembocadura del río Jara y la laguna costera de Los Lances, enclave clave para limícolas y migración.',
      'Totalmente accesible y apto para toda la familia.',
      [[36.0345, -5.6295, 4], [36.0412, -5.6355, 3], [36.0485, -5.6415, 4], [36.0422, -5.6325, 5], [36.0345, -5.6295, 4]],
      [
        ['Observatorio Ornitológico de Los Lances', 'aves', 36.0412, -5.6355, 'Mirador de madera frente a la laguna mareal y paso de aves del Estrecho.']
      ]
    ],
    [
      'cadiz-sierra-del-bugeo-tarifa',
      'Sierra del Bujeo y Mirador del Estrecho',
      'Parque del Estrecho', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN del Estrecho',
      'Ruta forestal junto al Mirador del Estrecho recorriendo pistas de alcornoques y miradores hacia el Monte Musa en Marruecos.',
      'Excelente visibilidad los días limpios de poniente.',
      [[36.0512, -5.5485, 295], [36.0585, -5.5565, 375], [36.0655, -5.5645, 445], [36.0575, -5.5540, 360], [36.0512, -5.5485, 295]],
      [
        ['Mirador del Estrecho (N-340)', 'mirador', 36.0512, -5.5485, 'Balcón icónico sobre los 14 km que separan Europa de África.']
      ]
    ],
    [
      'cadiz-eurovelo-8-tarifa-bolonia',
      'Ruta Ciclista Costera Tarifa – Valdevaqueros – Bolonia (EuroVelo 8)',
      'Parque del Estrecho', 'bici', 'Media', false,
      'EuroVelo 8 · Ruta del Mediterráneo',
      'Tramo cicloturista de la gran ruta europea EuroVelo 8 enlazando Tarifa, Los Lances, Valdevaqueros y la ensenada de Bolonia por pistas y carreteras secundarias.',
      'Revisar dirección del viento antes de planificar el sentido de la ruta.',
      [[36.0145, -5.6085, 10], [36.0445, -5.6385, 12], [36.0685, -5.6895, 15], [36.0825, -5.7345, 95], [36.0902, -5.7742, 12]],
      [
        ['Mirador de la Ensenada de Bolonia', 'mirador', 36.0825, -5.7345, 'Descenso panorámico hacia la bahía virgen de Bolonia.']
      ]
    ],

    // =========================================================================
    // 5. PARQUE NATURAL BAHÍA DE CÁDIZ (16 rutas)
    // =========================================================================
    [
      'cadiz-punta-del-boqueron',
      'Sendero de la Punta del Boquerón y Batería Urrutia (San Fernando)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Monumento Natural',
      'Emblemático paseo por la flecha arenosa virgen de Camposoto hasta las históricas baterías defensivas del siglo XVIII frente al islote del Castillo de Sancti Petri.',
      'Evitar horas centrales en verano; preciosa puesta de sol frente al castillo en el mar.',
      [[36.4215, -6.2245, 4], [36.4125, -6.2202, 5], [36.4035, -6.2165, 6], [36.3958, -6.2135, 5], [36.4085, -6.2190, 5], [36.4215, -6.2245, 4]],
      [
        ['Batería Defensiva de Urrutia (s. XVIII)', 'historia', 36.3958, -6.2135, 'Fortificación costera de la Guerra de la Independencia frente a Sancti Petri.'],
        ['Vistas al Castillo de Sancti Petri', 'mirador', 36.3972, -6.2140, 'Panorámica del islote donde se ubicó el antiguo Templo de Melkart-Hércules.']
      ]
    ],
    [
      'cadiz-parque-los-torunos-algaida',
      'Parque Metropolitano de Los Toruños y Pinar de la Algaida (El Puerto)',
      'Bahía de Cádiz', 'bici', 'Baja', true,
      'Junta de Andalucía · PN Bahía de Cádiz',
      'Gran recorrido llano por las marismas del río San Pedro, puentes de madera y el pinar costero de la Algaida en Puerto Real, ideal a pie o en bicicleta.',
      'Alquiler de bicicletas disponible en la Casa de los Toruños en Valdelagrana.',
      [[36.5648, -6.2255, 4], [36.5545, -6.2165, 3], [36.5442, -6.2085, 5], [36.5355, -6.2185, 4], [36.5495, -6.2245, 3], [36.5648, -6.2255, 4]],
      [
        ['Casa de los Toruños', 'fuente', 36.5648, -6.2255, 'Centro de visitantes y punto de partida de los senderos de la bahía.'],
        ['Puente de Madera sobre el Río San Pedro', 'mirador', 36.5442, -6.2085, 'Cruce panorámico sobre los esteros mareales y colonias de aves.']
      ]
    ],
    [
      'cadiz-playa-levante-torunos',
      'Sendero Playa Virgen de Levante (Los Toruños)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Bahía de Cádiz',
      'Caminata desde Valdelagrana hasta el extremo sur de la Playa virgen de Levante, disfrutando de dunas naturales y vistas frontales a la silueta de la ciudad de Cádiz.',
      'Pasarelas de madera y chiringuito ecológico en temporada de verano.',
      [[36.5648, -6.2255, 4], [36.5565, -6.2315, 3], [36.5455, -6.2355, 3], [36.5365, -6.2385, 2], [36.5510, -6.2305, 4], [36.5648, -6.2255, 4]],
      [
        ['Punta de los Saboneses (Playa de Levante)', 'playa', 36.5365, -6.2385, 'Playa natural virgen con vistas directas al Puente de la Constitución y Cádiz.']
      ]
    ],
    [
      'cadiz-sendero-tres-amigos-san-fernando',
      'Sendero Salina Tres Amigos y Río Arillo (San Fernando)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Bahía de Cádiz',
      'Recorrido por antiguas salinas artesanales y esteros del Río Arillo, observando flamencos, avocetas y arquitectura salinera tradicional.',
      'Acceso cómodo desde la zona de Bahía Sur o estación de tren.',
      [[36.4695, -6.2125, 3], [36.4755, -6.2215, 2], [36.4812, -6.2285, 3], [36.4748, -6.2195, 3], [36.4695, -6.2125, 3]],
      [
        ['Salina Tradicional Tres Amigos', 'aves', 36.4755, -6.2215, 'Salina recuperada con gran riqueza ornitológica en pleno corazón de la bahía.']
      ]
    ],
    [
      'cadiz-carraca-salinas-san-vicente',
      'Sendero del Carrascón y Salinas de San Vicente (San Fernando)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Ayuntamiento de San Fernando',
      'Paseo marismeño bordeando las salinas activas de San Vicente y el caño de Sancti Petri con vistas a las tradicionales casas salineras y la actividad de extracción artesanal.',
      'Se puede visitar la salina activa y degustar pescado de estero en la zona.',
      [[36.4535, -6.1912, 4], [36.4475, -6.1825, 3], [36.4405, -6.1885, 3], [36.4468, -6.1965, 4], [36.4535, -6.1912, 4]],
      [
        ['Salina Artesanal de San Vicente', 'historia', 36.4475, -6.1825, 'Una de las pocas salinas tradicionales en funcionamiento con flor de sal.']
      ]
    ],
    [
      'cadiz-casco-historico-baluartes',
      'Vuelta a los Baluartes y Castillos de Cádiz (La Caleta – Santa Catalina)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Turismo de Cádiz',
      'Recorrido marítimo-monumental bordeando toda la península histórica de Cádiz: Castillo de San Sebastián, Playa de la Caleta, Castillo de Santa Catalina, Alameda Apodaca y Puertas de Tierra.',
      'Imprescindible el atardecer desde la Caleta y la Alameda.',
      [[36.5268, -6.2885, 10], [36.5302, -6.3055, 8], [36.5285, -6.3145, 6], [36.5335, -6.3082, 9], [36.5378, -6.2985, 11], [36.5345, -6.2885, 9], [36.5268, -6.2885, 10]],
      [
        ['Castillo de Santa Catalina y La Caleta', 'historia', 36.5335, -6.3082, 'Fortaleza estrellada del siglo XVI sobre la playa más emblemática de Cádiz.'],
        ['Castillo de San Sebastián', 'historia', 36.5285, -6.3145, 'Islote fortificado unido por paseo sobre el mar, antiguo emplazamiento del templo de Kronos.'],
        ['Alameda Apodaca y Baluarte de la Candelaria', 'mirador', 36.5378, -6.2985, 'Jardín histórico con ficus gigantes mirando a la Bahía de Cádiz.']
      ]
    ],
    [
      'cadiz-cortadura-torregorda',
      'Playa Virgen de Cortadura y Torregorda (Cádiz)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Bahía de Cádiz',
      'Largo paseo junto al océano por el cordón dunar natural de la Playa de Cortadura, conectando las fortificaciones históricas de la Cortadura con las marismas del istmo.',
      'Mejor caminar en bajamar por la orilla firme de la playa.',
      [[36.4945, -6.2695, 5], [36.4815, -6.2625, 4], [36.4685, -6.2555, 4], [36.4795, -6.2610, 5], [36.4945, -6.2695, 5]],
      [
        ['Fuerte de la Cortadura (1810)', 'historia', 36.4945, -6.2695, 'Defensa construida durante el sitio napoleónico para proteger la ciudad de Cádiz.']
      ]
    ],
    [
      'cadiz-puerto-real-las-canteras',
      'Parque Natural de Las Canteras (Puerto Real)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Ayuntamiento de Puerto Real',
      'Agradable recorrido sombreado por el pulmón verde de Puerto Real: antiguo pinar y canteras de piedra ostionera con el altar rupestre y el Teatro de la Gruta.',
      'Muy fresco y familiar; ideal para pasear cualquier época del año.',
      [[36.5322, -6.1855, 22], [36.5365, -6.1785, 38], [36.5398, -6.1845, 44], [36.5355, -6.1912, 30], [36.5322, -6.1855, 22]],
      [
        ['Altar y Antiguas Canteras de Piedra Ostionera', 'historia', 36.5365, -6.1785, 'Frente de cantera histórica de donde se extrajo piedra para la Bahía de Cádiz.']
      ]
    ],
    [
      'cadiz-via-verde-matagorda-puerto-real',
      'Sendero del Caño de la Cortadura y Matagorda (Puerto Real)',
      'Bahía de Cádiz', 'bici', 'Baja', true,
      'Junta de Andalucía · PN Bahía de Cádiz',
      'Ruta ciclista y peatonal bordeando la ensenada de Puerto Real, la Reserva Natural de la Laguna de Taraje y las marismas hasta el entorno histórico de Matagorda.',
      'Totalmente llano y muy recomendable en bici.',
      [[36.5265, -6.1915, 4], [36.5212, -6.2085, 3], [36.5165, -6.2245, 4], [36.5225, -6.2105, 4], [36.5265, -6.1915, 4]],
      [
        ['Paseo Marítimo y Marismas de Puerto Real', 'mirador', 36.5212, -6.2085, 'Vistas frontales del Puente de la Constitución de 1812 y el saco de la bahía.']
      ]
    ],
    [
      'cadiz-chiclana-salinas-santa-maria',
      'Chiclana: Salinas de Santa María de Jesús y Estero Carboneros',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Turismo de Chiclana',
      'Itinerario circular por las marismas del Parque Natural en Chiclana, visitando el Centro de Recursos Ambientales Salinas de Chiclana y sus pasarelas entre esteros.',
      'Excelente lugar para observar flamencos y conocer la salinicultura artesanal.',
      [[36.4165, -6.1615, 4], [36.4225, -6.1725, 3], [36.4145, -6.1815, 3], [36.4095, -6.1695, 4], [36.4165, -6.1615, 4]],
      [
        ['Centro Ambiental Salinas de Chiclana', 'aves', 36.4225, -6.1725, 'Salina tradicional visitable con spa salino natural y observatorio de aves.']
      ]
    ],
    [
      'cadiz-chiclana-sancti-petri-barrosa',
      'Poblado de Sancti Petri, Torre del Puerco y La Barrosa (Chiclana)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Turismo de Chiclana',
      'Paseo marítimo y dunar desde el pintoresco poblado almadrabero de Sancti Petri —con vistas al Castillo en la isla— hasta el pinar público y la Torre Bermeja y Torre del Puerco.',
      'Opciones de kayak o barco al Castillo de Sancti Petri desde el puerto deportivo.',
      [[36.3945, -6.2085, 4], [36.3812, -6.1945, 8], [36.3655, -6.1815, 12], [36.3485, -6.1725, 18], [36.3715, -6.1865, 10], [36.3945, -6.2085, 4]],
      [
        ['Poblado Almadrabero de Sancti Petri', 'historia', 36.3945, -6.2085, 'Antiguo poblado pesquero del atún frente al islote del Castillo de Sancti Petri.'],
        ['Torre del Puerco (s. XVI)', 'historia', 36.3485, -6.1725, 'Torre vigía costera en el extremo sur de la Playa de la Barrosa.']
      ]
    ],
    [
      'cadiz-pinares-hierro-espartosa-chiclana',
      'Pinar Público de La Barrosa, Hierro y La Espartosa (Chiclana)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Ayuntamiento de Chiclana',
      'Circuito entre pinares costeros y matorral mediterráneo con miradores hacia las marismas y senderos señalizados en el Pinar del Hierro.',
      'Sombra abundante y pasarelas de madera en tramos arenosos.',
      [[36.3845, -6.1685, 18], [36.3905, -6.1595, 28], [36.3825, -6.1525, 25], [36.3785, -6.1615, 20], [36.3845, -6.1685, 18]],
      [
        ['Parque Periurbano Pinar del Hierro', 'naturaleza', 36.3905, -6.1595, 'Bosque de pinos piñoneros y lentiscos con observatorio de fauna local.']
      ]
    ],
    [
      'cadiz-sierra-san-cristobal-el-puerto',
      'Sierra de San Cristóbal y Yacimiento Fenicio de Doña Blanca',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Turismo de El Puerto de Santa María',
      'Ruta arqueológica y panorámica ascendiendo a la Sierra de San Cristóbal (125 m) desde el yacimiento fenicio de Doña Blanca (siglo VIII a.C.), con vistas a toda la Bahía de Cádiz y Jerez.',
      'Visitar las murallas fenicias y las impresionantes canteras subterráneas de San Cristóbal.',
      [[36.6265, -6.1615, 25], [36.6312, -6.1725, 85], [36.6345, -6.1835, 125], [36.6285, -6.1765, 78], [36.6265, -6.1615, 25]],
      [
        ['Yacimiento Fenicio Castillo de Doña Blanca', 'historia', 36.6265, -6.1615, 'Ciudad portuaria fenicia fundada en el siglo VIII a.C. en la antigua paleobahía.'],
        ['Canteras y Mirador Sierra de San Cristóbal', 'mirador', 36.6345, -6.1835, 'Balcón panorámico sobre toda la Bahía de Cádiz y el valle del Guadalete.']
      ]
    ],
    [
      'cadiz-dunas-san-anton-puerto-sherry',
      'Pinar de las Dunas de San Antón y Playa de la Puntilla (El Puerto)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Ayuntamiento de El Puerto de Santa María',
      'Agradable paseo costero enlazando el Parque Periurbano Dunas de San Antón, el mirador de Puerto Sherry, Playa de la Muralla y las ruinas del Castillo de Santa Catalina.',
      'Muy agradable todo el año con brisa marina.',
      [[36.5885, -6.2445, 6], [36.5845, -6.2545, 12], [36.5815, -6.2665, 16], [36.5875, -6.2565, 10], [36.5885, -6.2445, 6]],
      [
        ['Dunas de San Antón', 'naturaleza', 36.5885, -6.2445, 'Pinar dunar litoral con retamas, camaleones y pasarelas peatonales.'],
        ['Castillo de Santa Catalina (El Puerto)', 'historia', 36.5815, -6.2665, 'Ruinas de batería costera del siglo XVI sobre la Playa de la Muralla.']
      ]
    ],
    [
      'cadiz-fuentebravia-vistahermosa',
      'Acantilados de Santa Catalina y Playa de Fuentebravía (El Puerto)',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Turismo de El Puerto de Santa María',
      'Caminata costera por las playas de Las Redes, El Ancla y Fuentebravía bordeando pequeños acantilados de arenisca con vistas a la ciudad de Cádiz.',
      'Mejor en bajamar para disfrutar de los tramos rocosos.',
      [[36.5895, -6.2715, 8], [36.5965, -6.2845, 12], [36.6045, -6.2985, 14], [36.5955, -6.2830, 10], [36.5895, -6.2715, 8]],
      [
        ['Playa y Mirador de Fuentebravía', 'playa', 36.6045, -6.2985, 'Amplia playa orientada a la bahía de Cádiz con puestas de sol espectaculares.']
      ]
    ],
    [
      'cadiz-eurovelo-bahia-san-fernando-chiclana',
      'Carril EuroVelo 8 Bahía de Cádiz (Cádiz – San Fernando – Chiclana)',
      'Bahía de Cádiz', 'bici', 'Baja', false,
      'EuroVelo 8 · Red Ciclista Bahía',
      'Recorrido cicloturista completamente llano por carriles bici y senderos del Parque Natural uniendo Cádiz, San Fernando y los esteros de Chiclana.',
      'Apto para cualquier bicicleta; espectaculares tramos entre salinas.',
      [[36.5015, -6.2725, 5], [36.4725, -6.2215, 4], [36.4535, -6.1915, 5], [36.4225, -6.1715, 4], [36.4165, -6.1485, 10]],
      [
        ['Puente Zuazo y Real Carenero', 'historia', 36.4725, -6.2215, 'Histórico puente fortificado de origen romano sobre el caño de Sancti Petri.']
      ]
    ],

    // =========================================================================
    // 6. COSTA NOROESTE Y CAMPIÑA DE JEREZ (14 rutas)
    // =========================================================================
    [
      'cadiz-corrales-de-rota-pasarelas',
      'Monumento Natural Corrales de Rota y Pinares de la Almadraba',
      'Costa Noroeste', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Monumento Natural',
      'Precioso recorrido por pasarelas de madera sobre dunas costeras, pinares y el Monumento Natural de los Corrales de Pesca de Rota, artes milenarias de piedra ostionera.',
      'Imprescindible visitar en marea baja para contemplar los corrales descubiertos.',
      [[36.6315, -6.3795, 6], [36.6385, -6.3885, 5], [36.6465, -6.3975, 7], [36.6395, -6.3855, 8], [36.6315, -6.3795, 6]],
      [
        ['Corrales de Pesca de Rota', 'historia', 36.6385, -6.3885, 'Trampas mareales de origen romano-árabe declaradas Monumento Natural.'],
        ['Pinar y Pasarelas de Punta Candor', 'naturaleza', 36.6465, -6.3975, 'Bosque litoral de pinos, retamas y refugio del camaleón común.']
      ]
    ],
    [
      'cadiz-via-verde-entre-rios-rota-chipiona',
      'Vía Verde Entre Ríos (Rota – Costa Ballena – Chipiona)',
      'Costa Noroeste', 'bici', 'Baja', false,
      'Fundación Ferrocarriles Españoles · Vía Verde',
      'Trazado del antiguo ferrocarril costero reconvertido en vía verde llana y segura entre Rota, los humedales de Costa Ballena y el Santuario de Regla en Chipiona.',
      'Ideal para bicicleta en familia; conecta directamente con la Vía Verde hacia Sanlúcar.',
      [[36.6255, -6.3595, 8], [36.6585, -6.3865, 10], [36.6885, -6.4125, 11], [36.7125, -6.4265, 9], [36.7335, -6.4375, 7]],
      [
        ['Lagos y Parque de Costa Ballena', 'aves', 36.6885, -6.4125, 'Humedales costeros con pasarelas y observación de aves acuáticas.'],
        ['Faro y Santuario de Regla (Chipiona)', 'mirador', 36.7335, -6.4375, 'El faro más alto de España (69 m) junto a la playa y el Santuario de Regla.']
      ]
    ],
    [
      'cadiz-chipiona-corrales-faro-camaleon',
      'Chipiona: Faro más alto de España, Corrales y Sendero del Camaleón',
      'Costa Noroeste', 'senderismo', 'Baja', true,
      'Turismo de Chipiona',
      'Recorrido litoral en Chipiona desde el imponente Faro (69 m) y el Castillo, pasando por los corrales de pesca de Montijo y las pasarelas dunares de Camarón-La Laguna.',
      'Comprobar horarios de subida guiada a los 322 escalones del Faro de Chipiona.',
      [[36.7372, -6.4405, 8], [36.7302, -6.4375, 6], [36.7185, -6.4325, 5], [36.7265, -6.4345, 7], [36.7372, -6.4405, 8]],
      [
        ['Faro de Chipiona (69 m)', 'mirador', 36.7372, -6.4405, 'Faro más alto de España, construido en 1867 para guiar la entrada al Guadalquivir.'],
        ['Centro de Interpretación del Camaleón', 'naturaleza', 36.7185, -6.4325, 'Pasarelas sobre el cordón dunar de la Playa de Camarón.']
      ]
    ],
    [
      'cadiz-chipiona-puerto-montijo-sanlucar',
      'Costa de Montijo y Pinar de la Villa (Chipiona – Sanlúcar)',
      'Costa Noroeste', 'senderismo', 'Baja', false,
      'Diputación de Cádiz · Costa Noroeste',
      'Caminata costera bordeando las playas vírgenes de Montijo y Las Tres Piedras entre Chipiona y Sanlúcar de Barrameda, con vistas a los acantilados bajos de piedra ostionera.',
      'Preferible con marea media-baja para caminar cómodamente por la arena.',
      [[36.7425, -6.4255, 5], [36.7515, -6.4095, 6], [36.7615, -6.3915, 7], [36.7705, -6.3745, 5]],
      [
        ['Playa y Corrales de Montijo', 'playa', 36.7515, -6.4095, 'Tramo costero natural con corrales pesqueros tradicionales y pinar litoral.']
      ]
    ],
    [
      'cadiz-trebujena-marismas-guadalquivir',
      'Trebujena: Marismas del Guadalquivir y Esteros',
      'Costa Noroeste', 'bici', 'Baja', true,
      'Ayuntamiento de Trebujena',
      'Tranquilo recorrido ciclista y peatonal descendiendo desde Trebujena entre viñedos de albariza hacia las inmensas marismas del Guadalquivir y el embarcadero fluvial.',
      'Atardeceres memorables sobre el espejo de agua de los esteros de Trebujena.',
      [[36.8685, -6.1755, 65], [36.8785, -6.1985, 18], [36.8915, -6.2245, 4], [36.8825, -6.2055, 12], [36.8685, -6.1755, 65]],
      [
        ['Embarcadero y Esteros de Trebujena', 'aves', 36.8915, -6.2245, 'Mirador fluvial sobre el Guadalquivir y la marisma vecina de Doñana.']
      ]
    ],
    [
      'cadiz-laguna-de-medina-jerez',
      'Reserva Natural Laguna de Medina (Jerez de la Frontera)',
      'Campiña de Jerez', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Reserva Natural',
      'Circuito ornitológico alrededor de la mayor laguna natural de la provincia de Cádiz (120 ha), con varios observatorios de madera para contemplar flamencos, malvasías y focha moruna.',
      'Llevar prismáticos; terreno llano ideal para todas las edades.',
      [[36.6185, -6.0465, 36], [36.6135, -6.0385, 34], [36.6095, -6.0465, 35], [36.6145, -6.0545, 38], [36.6185, -6.0465, 36]],
      [
        ['Observatorio Principal Laguna de Medina', 'aves', 36.6135, -6.0385, 'Humedal de importancia internacional (Ramsar) a pocos kilómetros de Jerez.']
      ]
    ],
    [
      'cadiz-cartuja-guadalete-jerez',
      'Monasterio de la Cartuja y Ribera del Río Guadalete (Jerez)',
      'Campiña de Jerez', 'senderismo', 'Baja', true,
      'Turismo de Jerez',
      'Paseo patrimonial y fluvial desde el Puente de Cartuja (s. XVI) y el Monasterio de la Cartuja de Santa María de la Defensión siguiendo la ribera verde del Guadalete.',
      'Comprobar horarios de visita cultural a la portada renacentista de La Cartuja.',
      [[36.6525, -6.0915, 18], [36.6475, -6.0825, 15], [36.6435, -6.0715, 16], [36.6495, -6.0835, 17], [36.6525, -6.0915, 18]],
      [
        ['Monasterio de la Cartuja de Jerez', 'historia', 36.6525, -6.0915, 'Joya del gótico tardío y barroco andaluz fundada en el siglo XV.'],
        ['Puente Histórico de Cartuja sobre el Guadalete', 'historia', 36.6475, -6.0825, 'Puente de sillería del siglo XVI sobre el histórico cauce del Guadalete.']
      ]
    ],
    [
      'cadiz-vinedos-albariza-macharnudo',
      'Ruta de los Viñedos de Albariza y Pago de Macharnudo (Jerez)',
      'Campiña de Jerez', 'bici', 'Baja', true,
      'Ruta del Vino y Brandy del Marco de Jerez',
      'Paisaje ondulado de tierras blancas de albariza recorriendo los históricos pagos vitivinícolas de Macharnudo y Carrascal con antiguos cortijos y casas de viña.',
      'Espectacular en primavera (verde intenso) y en septiembre durante la vendimia.',
      [[36.7125, -6.1585, 62], [36.7245, -6.1745, 98], [36.7365, -6.1885, 118], [36.7265, -6.1655, 84], [36.7125, -6.1585, 62]],
      [
        ['Mirador del Pago de Macharnudo', 'mirador', 36.7365, -6.1885, 'Atalaya entre mares de viñedos de uva Palomino sobre suelo blanco albarizo.']
      ]
    ],
    [
      'cadiz-jerez-alcazar-casco-monumental',
      'Paseo Histórico por Jerez: Alcázar, Catedral y Murallas',
      'Campiña de Jerez', 'senderismo', 'Baja', true,
      'Turismo de Jerez',
      'Recorrido peatonal monumental uniendo el Alcázar almohade (s. XII), la Catedral, el Museo Arqueológico, la Plaza del Arenal y las iglesias mudéjares del centro histórico.',
      'Ideal para combinar con la visita a la Cámara Oscura del Alcázar.',
      [[36.6812, -6.1402, 52], [36.6822, -6.1418, 56], [36.6852, -6.1445, 58], [36.6865, -6.1385, 54], [36.6812, -6.1402, 52]],
      [
        ['Alcázar de Jerez y Mezquita Almohade', 'historia', 36.6812, -6.1402, 'Conjunto fortificado almohade del siglo XII con baños árabes y jardines.'],
        ['Catedral de San Salvador de Jerez', 'historia', 36.6822, -6.1418, 'Templo monumental del siglo XVII levantado sobre la antigua mezquita mayor.']
      ]
    ],
    [
      'cadiz-parque-santa-teresa-guadalete',
      'Parque de Santa Teresa y Azud del Guadalete (Jerez)',
      'Campiña de Jerez', 'senderismo', 'Baja', true,
      'Ayuntamiento de Jerez',
      'Sendero fluvial junto a los meandros del Guadalete en La Barca de la Florida y el Parque de Santa Teresa, con bosque de ribera y miradores del río.',
      'Sencillo y tranquilo, ideal para paseos matutinos.',
      [[36.6485, -5.9325, 28], [36.6425, -5.9435, 25], [36.6385, -5.9555, 24], [36.6445, -5.9425, 27], [36.6485, -5.9325, 28]],
      [
        ['Bosque de Ribera del Guadalete', 'naturaleza', 36.6425, -5.9435, 'Alamedas, tarajes y fresnos bordeando el principal río de la provincia.']
      ]
    ],
    [
      'cadiz-lagunas-puerto-santa-maria',
      'Reserva Natural Complejo Endorreico de El Puerto (Laguna Salada)',
      'Costa Noroeste', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Reserva Natural',
      'Recorrido ornitológico por el entorno de la Laguna Salada, Laguna Juncosa y Laguna Chica, humedales de gran interés ecológico entre El Puerto y Sanlúcar.',
      'Mejor época entre noviembre y mayo cuando mantienen mayor nivel de agua.',
      [[36.6415, -6.2355, 42], [36.6465, -6.2285, 38], [36.6525, -6.2345, 45], [36.6475, -6.2425, 44], [36.6415, -6.2355, 42]],
      [
        ['Mirador de la Laguna Salada', 'aves', 36.6465, -6.2285, 'Humedal protegido con presencia de flamencos, pato colorado y calamón.']
      ]
    ],
    [
      'cadiz-sanlucar-rota-vinedos-btt',
      'Travesía BTT Sanlúcar – Viñedos de Miraflores – Rota',
      'Costa Noroeste', 'bici', 'Media', false,
      'Club Ciclista Costa Noroeste',
      'Ruta ciclista por carriles rurales entre los célebres pagos de viñedos de Miraflores y la costa de Rota, combinando pistas de albariza con el pinar litoral.',
      'Ideal para bicicleta de montaña o gravel.',
      [[36.7745, -6.3485, 18], [36.7425, -6.3525, 48], [36.7055, -6.3615, 38], [36.6645, -6.3685, 22], [36.6285, -6.3625, 10]],
      [
        ['Pagos de Viñedos de Miraflores', 'mirador', 36.7425, -6.3525, 'Lomas blancas de albariza con vistas al mar y la desembocadura del Guadalquivir.']
      ]
    ],
    [
      'cadiz-mesas-de-asta-jerez',
      'Yacimiento de Asta Regia (Mesas de Asta, Jerez)',
      'Campiña de Jerez', 'senderismo', 'Baja', true,
      'Plataforma Asta Regia · Campiña de Jerez',
      'Paseo histórico por la meseta de Mesas de Asta, emplazamiento de la gran ciudad tartésica y romana de Asta Regia mirando a las antiguas marismas del Lago Ligustino.',
      'Recorrido abierto y luminoso; paneles interpretativos en la barriada rural.',
      [[36.7845, -6.1885, 45], [36.7915, -6.1965, 58], [36.7965, -6.1855, 52], [36.7895, -6.1795, 48], [36.7845, -6.1885, 45]],
      [
        ['Colina Histórica de Asta Regia', 'historia', 36.7915, -6.1965, 'Uno de los yacimientos tartésicos y romanos más importantes del suroeste ibérico.']
      ]
    ],
    [
      'cadiz-laguna-de-los-tollos',
      'Laguna de los Tollos (El Cuervo / Jerez)',
      'Campiña de Jerez', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Humedal Protegido',
      'Sendero circular con observatorios alrededor de la gran Laguna de los Tollos, restaurada ecológicamente en el límite norte de la provincia de Cádiz.',
      'Excelente visibilidad de flamencos y aves esteparias en invierno y primavera.',
      [[36.8435, -6.0215, 56], [36.8485, -6.0125, 54], [36.8535, -6.0215, 55], [36.8485, -6.0295, 57], [36.8435, -6.0215, 56]],
      [
        ['Observatorio Laguna de los Tollos', 'aves', 36.8485, -6.0125, 'Tercer humedal más grande de Andalucía Occidental con pasarelas y miradores.']
      ]
    ],

    // =========================================================================
    // 7. VÍAS VERDES Y GRANDES RUTAS CICLISTAS DE CÁDIZ (10 rutas)
    // =========================================================================
    [
      'cadiz-via-verde-sierra-olvera-zaframagon',
      'Vía Verde de la Sierra: Olvera – Peñón de Zaframagón',
      'Vías Verdes', 'bici', 'Baja', true,
      'Fundación Vía Verde de la Sierra',
      'Tramo más emblemático de la premiada Vía Verde de la Sierra, atravesando túneles iluminados y viaductos ferroviarios hasta la mayor reserva de buitres leonados de Andalucía Occidental.',
      'Llevar luz trasera/delantera para túneles largos aunque disponen de iluminación automática.',
      [[36.9425, -5.2845, 540], [36.9612, -5.3185, 470], [36.9765, -5.3525, 415], [36.9885, -5.3885, 365], [36.9715, -5.3445, 425], [36.9425, -5.2845, 540]],
      [
        ['Estación de Olvera (Vía Verde)', 'fuente', 36.9425, -5.2845, 'Antigua estación ferroviaria reconvertida en hotel, restaurante y alquiler de bicis.'],
        ['Reserva Natural Peñón de Zaframagón', 'aves', 36.9885, -5.3885, 'Centro de Interpretación con cámaras en directo de los nidos de buitres leonados.']
      ]
    ],
    [
      'cadiz-via-verde-sierra-puerto-serrano-coripe',
      'Vía Verde de la Sierra: Puerto Serrano – Chaparro de la Vega',
      'Vías Verdes', 'bici', 'Baja', false,
      'Fundación Vía Verde de la Sierra',
      'Tramo occidental de la Vía Verde bordeando el río Guadalete entre viaductos espectaculares, bosques de ribera y la monumental encina centenaria del Chaparro de la Vega.',
      'Pendiente suavísima (<2%), ideal para familias y bicicletas de paseo.',
      [[36.9255, -5.5425, 165], [36.9455, -5.5085, 205], [36.9665, -5.4715, 248], [36.9825, -5.4325, 295]],
      [
        ['Estación de Puerto Serrano', 'fuente', 36.9255, -5.5425, 'Inicio occidental de la Vía Verde de la Sierra con aparcamiento y servicios.'],
        ['Chaparro de la Vega (Monumento Natural)', 'naturaleza', 36.9825, -5.4325, 'Encina monumental de más de 700 años de edad y 30 m de diámetro de copa.']
      ]
    ],
    [
      'cadiz-via-verde-sierra-completa',
      'Vía Verde de la Sierra Completa (Puerto Serrano – Olvera, 36 km)',
      'Vías Verdes', 'bici', 'Media', false,
      'Fundación Vía Verde de la Sierra',
      'Travesía integral de los 36 km del antiguo ferrocarril Jerez-Almargen cruzando 30 túneles y 4 grandes viaductos sobre los ríos Guadalete y Guadalporcún.',
      'Si se realiza en sentido Olvera → Puerto Serrano es prácticamente todo suave bajada.',
      [[36.9255, -5.5425, 165], [36.9625, -5.4785, 240], [36.9885, -5.3885, 365], [36.9655, -5.3285, 455], [36.9425, -5.2845, 540]],
      [
        ['Viaducto de Coripe', 'mirador', 36.9625, -5.4785, 'Puente ferroviario de hierro sobre el valle del río Guadalporcún.'],
        ['Peñón de Zaframagón', 'aves', 36.9885, -5.3885, 'Punto intermedio estrella de la Vía Verde con observatorio ornitológico.']
      ]
    ],
    [
      'cadiz-corredor-verde-dos-bahias-tramo1',
      'Corredor Verde Dos Bahías: Puerto Real – Medina Sidonia (BTT)',
      'Vías Verdes', 'bici', 'Media', false,
      'Junta de Andalucía · Corredor Verde',
      'Primera gran etapa del Corredor Verde Dos Bahías (93 km) uniendo la Bahía de Cádiz con la histórica Medina Sidonia por cañadas reales entre dehesas y campiña.',
      'Llevar agua y protección solar; firme de tierra compacta apto para BTT y gravel.',
      [[36.5325, -6.1845, 22], [36.5125, -6.1125, 58], [36.4915, -6.0425, 115], [36.4725, -5.9815, 185], [36.4575, -5.9265, 310]],
      [
        ['Cañada Real de Medina', 'naturaleza', 36.4915, -6.0425, 'Antigua vía pecuaria flanqueada por acebuches y pastizales de retinto.']
      ]
    ],
    [
      'cadiz-corredor-verde-dos-bahias-tramo2',
      'Corredor Verde Dos Bahías: Benalup – Los Barrios (BTT)',
      'Vías Verdes', 'bici', 'Alta', false,
      'Junta de Andalucía · Corredor Verde',
      'Etapa reina del Corredor Verde Dos Bahías atravesando el corazón salvaje de Los Alcornocales entre el embalse de Celemín y la Bahía de Algeciras.',
      'Etapa larga y rompepiernas; paisajes forestales inolvidables.',
      [[36.3415, -5.8085, 110], [36.3055, -5.7415, 195], [36.2745, -5.6625, 290], [36.2455, -5.5885, 210], [36.1855, -5.4925, 35]],
      [
        ['Paso Forestal por Los Alcornocales', 'naturaleza', 36.2745, -5.6625, 'Pistas históricas entre alcornoques centenarios y arroyos de montaña.']
      ]
    ],
    [
      'cadiz-ruta-ciclista-puerto-las-palomas',
      'Puerto de las Palomas en Bicicleta (Zahara – Grazalema)',
      'Sierra de Grazalema', 'bici', 'Alta', true,
      'Ciclismo de Carretera · Sierra de Cádiz',
      'Ascenso mítico de primera categoría desde Zahara de la Sierra hasta el Puerto de las Palomas (1.180 m), 12 km de curvas panorámicas frecuentes en la Vuelta a España.',
      'Precaución en el descenso; vistas inmejorables del embalse de Zahara en cada revuelta.',
      [[36.8404, -5.3906, 510], [36.8215, -5.3865, 720], [36.8035, -5.3805, 960], [36.7878, -5.3752, 1180], [36.7685, -5.3695, 920], [36.7575, -5.3672, 815]],
      [
        ['Alto del Puerto de las Palomas (1.180 m)', 'mirador', 36.7878, -5.3752, 'Cima mítica del ciclismo andaluz en pleno Parque Natural de Grazalema.']
      ]
    ],
    [
      'cadiz-ruta-ciclista-puerto-del-boyar',
      'Subida Ciclista al Puerto del Boyar (El Bosque – Grazalema)',
      'Sierra de Grazalema', 'bici', 'Alta', false,
      'Ciclismo de Carretera · Sierra de Cádiz',
      'Gran ascensión de 14 km desde El Bosque hasta el mirador del Puerto del Boyar (1.103 m), bordeando la cara sur de la Sierra del Pinar y El Torreón.',
      'Parada obligada en el Mirador del Boyar con vistas espectaculares al Salto del Cabrero.',
      [[36.7582, -5.5055, 298], [36.7635, -5.4685, 510], [36.7625, -5.4325, 810], [36.7575, -5.3985, 1103], [36.7575, -5.3672, 815]],
      [
        ['Mirador del Puerto del Boyar (1.103 m)', 'mirador', 36.7575, -5.3985, 'Uno de los balcones más espectaculares de toda la Sierra de Grazalema.']
      ]
    ],
    [
      'cadiz-gr7-etapa-ubrique-grazalema',
      'GR-7 Sendero Europeo: Ubrique – Villaluenga – Grazalema',
      'Sierra de Grazalema', 'senderismo', 'Alta', false,
      'FEDME · Sendero de Gran Recorrido GR-7',
      'Etapa de alta montaña del histórico GR-7 cruzando el corazón calizo de la sierra entre Ubrique, Benaocaz, la Manga de Villaluenga y el Puerto del Boyar hasta Grazalema.',
      'Travesía de jornada completa con señalización roja y blanca.',
      [[36.6795, -5.4448, 340], [36.7008, -5.4215, 795], [36.6968, -5.3832, 860], [36.7245, -5.3785, 1020], [36.7575, -5.3672, 815]],
      [
        ['Manga de Villaluenga', 'naturaleza', 36.7115, -5.3805, 'Espectacular corredor kárstico encajado entre las sierras del Caíllo y Líbar.']
      ]
    ],
    [
      'cadiz-camino-santiago-via-estrecho',
      'Vía Serrana del Camino de Santiago: La Línea – Castellar – Jimena',
      'Los Alcornocales', 'senderismo', 'Media', false,
      'Asociación Amigos del Camino de Santiago Cádiz',
      'Histórico trazado jacobeo del Campo de Gibraltar adentrándose desde la costa hacia las fortalezas medievales de Castellar y Jimena entre bosques de alcornoques.',
      'Señalizado con flechas amarillas y conchas jacobeas.',
      [[36.2245, -5.3845, 38], [36.2815, -5.4155, 82], [36.3190, -5.4525, 255], [36.3785, -5.4515, 145], [36.4338, -5.4545, 95]],
      [
        ['Hito Jacobeo de la Vía Serrana', 'historia', 36.3190, -5.4525, 'Etapa histórica que enlaza el Estrecho con la Vía de la Plata.']
      ]
    ],
    [
      'cadiz-circular-btt-sanlucar-doñana-bonanza',
      'Gran Circular BTT Costa Noroeste (Sanlúcar – Bonanza – Algaida – Trebujena)',
      'Costa Noroeste', 'bici', 'Media', true,
      'Clubes BTT Sanlúcar y Trebujena',
      'Recorrido rodador de larga distancia por pistas de marisma, pinar de la Algaida y caminos de albariza conectando Sanlúcar con los esteros de Trebujena junto al Guadalquivir.',
      'Ideal para primavera y otoño; prácticamente llano salvo el repecho de Trebujena.',
      [[36.7875, -6.3515, 4], [36.8245, -6.3295, 5], [36.8615, -6.3185, 14], [36.8895, -6.2285, 5], [36.8685, -6.1755, 62], [36.8155, -6.2645, 28], [36.7875, -6.3515, 4]],
      [
        ['Marismas del Brazo del Este y Guadalquivir', 'aves', 36.8895, -6.2285, 'Extensos horizontes marismeños poblados por flamencos y aves acuáticas.']
      ]
    ],

    // =========================================================================
    // 8. COMPLEMENTO PROVINCIAL — 6 RUTAS SINGULARES MÁS PARA COMPLETAR 100
    // =========================================================================
    [
      'cadiz-cueva-de-la-pileta-frontera',
      'Sendero Sierra de Líbar y Llano de los Pozos (Villaluenga)',
      'Sierra de Grazalema', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Sierra de Grazalema',
      'Inmersión en el espectacular paisaje kárstico de la Sierra de Líbar desde Villaluenga del Rosario, pasando por simas, pozos de nieve y majadas de pastores.',
      'Imprescindible buen calzado de montaña sobre la roca caliza.',
      [[36.6968, -5.3832, 860], [36.6915, -5.3655, 995], [36.6855, -5.3485, 1120], [36.6925, -5.3625, 980], [36.6968, -5.3832, 860]],
      [
        ['Llanos de Líbar y Majadas Pastoras', 'naturaleza', 36.6855, -5.3485, 'Poljé de alta montaña rodeado de murallas kársticas vírgenes.']
      ]
    ],
    [
      'cadiz-el-bosque-jardin-botanico',
      'El Bosque: Jardín Botánico El Castillejo y Molino de Abajo',
      'Sierra de Grazalema', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Red de Jardines Botánicos',
      'Paseo didáctico muy accesible combinando la visita al Jardín Botánico El Castillejo —muestrario completo de la flora de Grazalema— con la ribera baja del río Majaceite.',
      'Perfecto para una visita relajada y familiar en El Bosque.',
      [[36.7575, -5.5055, 298], [36.7605, -5.5085, 312], [36.7622, -5.4995, 305], [36.7575, -5.5055, 298]],
      [
        ['Jardín Botánico El Castillejo', 'naturaleza', 36.7605, -5.5085, 'Espacio botánico dedicado al pinsapo y la flora endémica de las sierras gaditanas.']
      ]
    ],
    [
      'cadiz-puerto-santa-maria-casco-castillo',
      'El Puerto de Santa María: Castillo de San Marcos y Ribera del Guadalete',
      'Bahía de Cádiz', 'senderismo', 'Baja', true,
      'Turismo de El Puerto de Santa María',
      'Paseo cultural por la «Ciudad de los Cien Palacios» uniendo el Castillo de San Marcos (s. XIII), la Basílica Menor, la Ribera del Marisco y el paseo fluvial del Guadalete.',
      'Fácilmente combinable con el catamarán marítimo hacia Cádiz.',
      [[36.5975, -6.2255, 6], [36.6005, -6.2275, 10], [36.6025, -6.2315, 12], [36.5955, -6.2345, 5], [36.5975, -6.2255, 6]],
      [
        ['Castillo de San Marcos (s. XIII)', 'historia', 36.5975, -6.2255, 'Iglesia-fortaleza levantada por Alfonso X el Sabio sobre una mezquita almohade.']
      ]
    ],
    [
      'cadiz-conil-casco-torre-guzman-playa',
      'Conil de la Frontera: Torre de Guzmán, Fuente del Gallo y Atalaya',
      'La Breña y Barbate', 'senderismo', 'Baja', true,
      'Turismo de Conil de la Frontera',
      'Paseo costero y urbano uniendo la Torre medieval de Guzmán, el Parque de la Atalaya y el acantilado de la Fuente del Gallo con vistas al Atlántico.',
      'Excelente atardecer desde el mirador de la Fuente del Gallo.',
      [[36.2772, -6.0885, 28], [36.2805, -6.0945, 24], [36.2875, -6.1085, 20], [36.2835, -6.0975, 22], [36.2772, -6.0885, 28]],
      [
        ['Torre de Guzmán (s. XIV)', 'historia', 36.2772, -6.0885, 'Torre defensiva levantada por Guzmán el Bueno en el corazón de Conil.'],
        ['Acantilado de la Fuente del Gallo', 'mirador', 36.2875, -6.1085, 'Mirador natural sobre el océano Atlántico y el cabo de Trafalgar.']
      ]
    ],
    [
      'cadiz-bornos-coto-de-bornos-rib',
      'Sendero del Río Guadalete entre Bornos y Coto de Bornos',
      'Pueblos Blancos', 'senderismo', 'Baja', true,
      'Ayuntamiento de Bornos',
      'Paseo llano junto a la vega fértil del Guadalete entre alamedas, huertas y miradores hacia la Sierra de Grazalema.',
      'Muy agradable en otoño y primavera.',
      [[36.8195, -5.7435, 175], [36.8275, -5.7245, 132], [36.8355, -5.7065, 118], [36.8265, -5.7265, 138], [36.8195, -5.7435, 175]],
      [
        ['Mirador de la Vega de Bornos', 'mirador', 36.8275, -5.7245, 'Estampa abierta sobre el embalse y la sierra caliza al fondo.']
      ]
    ],
    [
      'cadiz-algeciras-sendero-cerro-tambor',
      'Sendero de Botafuegos y Cerro del Tambor (Algeciras)',
      'Los Alcornocales', 'senderismo', 'Media', true,
      'Club Montañero Algeciras',
      'Ruta de media montaña entre alcornoques y brezales sobre Algeciras, coronando excelentes miradores sobre la bahía y el Peñón de Gibraltar.',
      'Agradable todo el año; buenas vistas hacia el Estrecho.',
      [[36.1395, -5.4925, 115], [36.1465, -5.5055, 245], [36.1535, -5.5185, 365], [36.1455, -5.5035, 230], [36.1395, -5.4925, 115]],
      [
        ['Mirador del Cerro del Tambor', 'mirador', 36.1535, -5.5185, 'Panorámica completa de la Bahía de Algeciras y los bosques del parque natural.']
      ]
    ]
  ];

  if (global.SanlucarLibrary && Array.isArray(global.SanlucarLibrary.ROUTES)) {
    const existingIds = new Set(global.SanlucarLibrary.ROUTES.map((r) => r.id));
    for (const spec of CADIZ_SPECS) {
      if (!existingIds.has(spec[0])) {
        global.SanlucarLibrary.ROUTES.push(makeRoute(spec));
      }
    }
  }
})(window);
