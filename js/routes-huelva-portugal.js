/* ==========================================================================
   Catálogo Provincial de Rutas — Huelva y Portugal Fronterizo (146 rutas)
   Cubre:
   - Sierra de Aracena y Picos de Aroche (34 rutas)
   - El Andévalo y Cuenca Minera / Sierra Norte (24 rutas)
   - Doñana Huelva, El Rocío, Marismas del Odiel y Costa Oriental (22 rutas)
   - Costa Occidental de Huelva: Punta Umbría, Rompido, Isla Cristina, Ayamonte (20 rutas)
   - Portugal · Algarve Oriental hasta Tavira y Ría Formosa (24 rutas)
   - Portugal · Margen del Guadiana frente al Andévalo y Baixo Alentejo (22 rutas)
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
        const ripple = Math.sin((i * subdivisions + s) * 0.72) * 0.6;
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

  const HUELVA_PORTUGAL_SPECS = [
    // =========================================================================
    // 1. SIERRA DE ARACENA Y PICOS DE AROCHE (34 rutas)
    // =========================================================================
    [
      'huelva-aracena-linares-alajar',
      'Aracena – Linares de la Sierra – Alájar (Peña de Arias Montano)',
      'Sierra de Aracena', 'senderismo', 'Media', false,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Clásico enlace serrano por caminos empedrados entre dehesas de encinas, castañares, los famosos llanos empedrados de Linares de la Sierra y la monumental Peña de Arias Montano.',
      'Imprescindible en otoño cuando el castañar se tiñe de ocre y dorado.',
      [[37.8915, -6.5612, 715], [37.8842, -6.5925, 585], [37.8798, -6.6215, 498], [37.8765, -6.6495, 620], [37.8745, -6.6655, 575]],
      [
        ['Lavadero y Llanos Empedrados de Linares', 'historia', 37.8798, -6.6215, 'Conjunto etnológico único con mosaicos de guijarros frente a cada casa.'],
        ['Peña de Arias Montano (Alájar)', 'mirador', 37.8765, -6.6495, 'Monumento Natural y santuario colgado sobre el valle de Alájar.']
      ]
    ],
    [
      'huelva-bosque-de-las-letras-santa-ana',
      'Bosque de las Letras (Santa Ana la Real – Castaño del Robledo)',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Ayuntamiento de Santa Ana la Real',
      'Encantador recorrido circular por bosques de castaños, alcornoques y riberas jalonado con poemas tallados en madera y antiguos caminos empedrados.',
      'Muy recomendable en familia y durante los meses de octubre y noviembre.',
      [[37.8642, -6.7248, 635], [37.8755, -6.7165, 715], [37.8885, -6.7065, 745], [37.8785, -6.7215, 690], [37.8642, -6.7248, 635]],
      [
        ['Castañar y Poemas del Bosque de las Letras', 'naturaleza', 37.8755, -6.7165, 'Senda literaria entre castaños centenarios y muros de piedra seca.'],
        ['Iglesia Inacabada de Castaño del Robledo', 'historia', 37.8885, -6.7065, 'Singular templo neoclásico del siglo XVIII sin techumbre.']
      ]
    ],
    [
      'huelva-chorros-joyarancon-santa-ana',
      'Sendero de los Chorros de Joyarancón (Santa Ana la Real)',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Precioso sendero entre alcornoques y encinares descendiendo a un barranco húmedo donde el arroyo forma la cascada natural de los Chorros de Joyarancón.',
      'Espectacular tras las lluvias de invierno y primavera.',
      [[37.8642, -6.7248, 635], [37.8565, -6.7355, 560], [37.8512, -6.7425, 495], [37.8585, -6.7330, 575], [37.8642, -6.7248, 635]],
      [
        ['Cascada Chorros de Joyarancón', 'naturaleza', 37.8512, -6.7425, 'Salto de agua rodeado de helechos, alisos y roca pizarrosa.']
      ]
    ],
    [
      'huelva-castano-galaroza-fuenteheridos',
      'Triángulo del Castañar: Castaño del Robledo – Galaroza – Fuenteheridos',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Una de las circulares más bellas de Andalucía, recorriendo la Ribera de Jabugo, fuentes históricas y el corazón verde del bosque de castaños.',
      'Parada obligada en la Fuente de los Doce Caños en Fuenteheridos.',
      [[37.8895, -6.7055, 738], [37.9265, -6.7105, 565], [37.9035, -6.6625, 702], [37.8895, -6.7055, 738]],
      [
        ['Fuente de los Doce Caños (Fuenteheridos)', 'fuente', 37.9035, -6.6625, 'Manantial emblemático de agua serrana en la plaza del Coso.'],
        ['Fuente de Nuestra Señora del Carmen (Galaroza)', 'historia', 37.9265, -6.7105, 'Fuente monumental conocida popularmente como la Fuente de los Doce Caños de Galaroza.']
      ]
    ],
    [
      'huelva-fuenteheridos-los-marines-aracena',
      'Camino de los Castañares: Fuenteheridos – Los Marines – Aracena',
      'Sierra de Aracena', 'senderismo', 'Baja', false,
      'Diputación de Huelva · Senderos Serranos',
      'Agradable travesía por viejos caminos de herradura entre paredes de piedra seca, huertas tradicionales y frondosos castañares hasta la capital serrana.',
      'Sombra abundante y fuentes en los tres pueblos.',
      [[37.9035, -6.6625, 702], [37.9025, -6.6225, 718], [37.8965, -6.5920, 730], [37.8915, -6.5612, 715]],
      [
        ['Mirador de Los Marines', 'mirador', 37.9025, -6.6225, 'Panorámica sobre el valle de castaños y el castillo de Aracena.']
      ]
    ],
    [
      'huelva-almonaster-san-cristobal-mezquita',
      'Almonaster la Real: Mezquita Califal y Subida al Cerro San Cristóbal',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Desde la única mezquita rural andalusí conservada casi intacta en España (s. X) se asciende hasta el mirador del Cerro de San Cristóbal (913 m), techo de la comarca.',
      'Las vistas desde la cumbre alcanzan hasta Portugal y el mar en días claros.',
      [[37.8722, -6.7875, 613], [37.8745, -6.7862, 665], [37.8825, -6.7745, 795], [37.8892, -6.7655, 913], [37.8795, -6.7785, 730], [37.8722, -6.7875, 613]],
      [
        ['Mezquita Andalusí de Almonaster (s. X)', 'historia', 37.8745, -6.7862, 'Joya califal construida sobre una basílica visigoda dentro del castillo.'],
        ['Cima Cerro de San Cristóbal (913 m)', 'mirador', 37.8892, -6.7655, 'Segundo pico más alto de Huelva con vistas de 360° a toda la sierra.']
      ]
    ],
    [
      'huelva-aracena-gruta-castillo-templario',
      'Aracena: Gruta de las Maravillas, Castillo Templario y Cerro del Castillo',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Turismo de Aracena',
      'Paseo patrimonial y panorámico por Aracena uniendo la célebre Gruta de las Maravillas, la fortaleza medieval del siglo XIII, la Iglesia Prioral y las sendas del entorno.',
      'Reservar entrada para la Gruta de las Maravillas con antelación en fines de semana.',
      [[37.8902, -6.5625, 715], [37.8918, -6.5578, 765], [37.8955, -6.5515, 735], [37.8885, -6.5545, 710], [37.8902, -6.5625, 715]],
      [
        ['Gruta de las Maravillas', 'naturaleza', 37.8902, -6.5625, 'Cueva kárstica monumental con lagos subterráneos descubierta en el siglo XIX.'],
        ['Castillo e Iglesia Prioral de Aracena', 'historia', 37.8918, -6.5578, 'Fortaleza islámico-templaria sobre el cerro que domina el casco blanco.']
      ]
    ],
    [
      'huelva-cortegana-castillo-valle-chanza',
      'Cortegana: Castillo Medieval y Sendero del Valle del Chanza',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Ayuntamiento de Cortegana',
      'Ruta circular saliendo desde el imponente Castillo medieval de Cortegana por dehesas de alcornoques y encinas hacia los manantiales del río Chanza.',
      'Visitar el castillo restaurado con su torre del homenaje y aljibe.',
      [[37.9095, -6.8195, 675], [37.9122, -6.8178, 735], [37.9215, -6.8325, 625], [37.9145, -6.8425, 590], [37.9095, -6.8195, 675]],
      [
        ['Castillo Fortaleza de Cortegana (s. XIII)', 'historia', 37.9122, -6.8178, 'Una de las fortalezas defensivas mejor conservadas de la Banda Gallega.']
      ]
    ],
    [
      'huelva-aroche-turobriga-san-mames',
      'Aroche: Ciudad Romana de Turóbriga y Llanos de la Belleza',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Enclave Arqueológico',
      'Itinerario arqueológico por el fértil valle del Chanza visitando la única ciudad romana visitable de Huelva (Arucci/Turobriga) y la ermita gótico-mudéjar de San Mamés.',
      'Combinar con visita al castillo almohade y la muralla de Aroche.',
      [[37.9435, -6.9545, 420], [37.9545, -6.9685, 345], [37.9625, -6.9795, 325], [37.9515, -6.9645, 365], [37.9435, -6.9545, 420]],
      [
        ['Enclave Arqueológico de Turóbriga', 'historia', 37.9625, -6.9795, 'Foro, termas, campus y viviendas romanas del siglo I junto a la ermita de San Mamés.']
      ]
    ],
    [
      'huelva-valdelarco-barranco-navahermosa',
      'Valdelarco – Barranco de Navahermosa – Galaroza',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Sendero frondoso por el barranco de Navahermosa y el mirador del Talenque, atravesando huertas en bancales, castaños y bosque de ribera.',
      'Precioso recorrido en cualquier época por su frescura y sombra.',
      [[37.9512, -6.6835, 625], [37.9435, -6.6955, 570], [37.9315, -6.7045, 545], [37.9415, -6.6895, 610], [37.9512, -6.6835, 625]],
      [
        ['Mirador del Talenque (Valdelarco)', 'mirador', 37.9512, -6.6835, 'Balcón natural sobre los bosques del valle de Valdelarco.']
      ]
    ],
    [
      'huelva-cortelazor-charco-malo',
      'Cortelazor y Cascada de Charco Malo (Barranco del Guijarro)',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Ayuntamiento de Cortelazor',
      'Ruta muy popular entre encinas y alcornoques descendiendo al paraje recóndito de Charco Malo, poza natural y cascada encajonada entre pizarras.',
      'Mejor entre noviembre y mayo cuando baja buen caudal de agua.',
      [[37.9355, -6.6245, 625], [37.9485, -6.6335, 545], [37.9615, -6.6425, 455], [37.9465, -6.6305, 555], [37.9355, -6.6245, 625]],
      [
        ['Poza y Cascada de Charco Malo', 'naturaleza', 37.9615, -6.6425, 'Rincón escondido de aguas limpias bajo bosque de galería serrano.']
      ]
    ],
    [
      'huelva-la-nava-ribera-murtigas',
      'Ribera del Río Múrtigas (La Nava – Galaroza)',
      'Sierra de Aracena', 'senderismo', 'Baja', false,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Sendero fluvial paralelo al río Múrtigas entre alisos, chopos, fresnos y antiguos molinos harineros de agua en uno de los valles más verdes de Huelva.',
      'Fácil, muy sombreado y con puentes rústicos.',
      [[37.9625, -6.7455, 418], [37.9515, -6.7345, 455], [37.9385, -6.7225, 505], [37.9265, -6.7105, 565]],
      [
        ['Puente y Molinos del Múrtigas', 'naturaleza', 37.9515, -6.7345, 'Cauce permanente de agua rodeado de huertas de melocotoneros y bosque de ribera.']
      ]
    ],
    [
      'huelva-jabugo-el-repilado-romeros',
      'Jabugo – Los Romeros – El Repilado (Dehesas del Jamón)',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Ruta del Jamón Ibérico · Sierra de Aracena',
      'Recorrido por las célebres dehesas de encinas y alcornoques que dan vida al jamón ibérico de Jabugo, enlazando aldeas tradicionales y el edificio del Tiro Pichón.',
      'Ideal para combinar senderismo suave con gastronomía serrana.',
      [[37.9165, -6.7285, 658], [37.9195, -6.7525, 595], [37.9245, -6.7745, 540], [37.9155, -6.7515, 605], [37.9165, -6.7285, 658]],
      [
        ['Aldea de Los Romeros y Dehesas', 'naturaleza', 37.9195, -6.7525, 'Dehesa centenaria de encinar y alcornocal en el corazón de Jabugo.']
      ]
    ],
    [
      'huelva-alajar-sillita-del-rey',
      'Alájar – Cueva de la Sillita del Rey – Calabacino',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Club Senderismo Sierra de Aracena',
      'Paseo mágico visitando la aldea ecológica de El Calabacino, cuevas kársticas en la peña y senderos bajo castaños con vistas panorámicas.',
      'Calzado cómodo para subir a la peña caliza.',
      [[37.8745, -6.6655, 575], [37.8815, -6.6785, 695], [37.8865, -6.6885, 745], [37.8795, -6.6715, 655], [37.8745, -6.6655, 575]],
      [
        ['Aldea de El Calabacino', 'historia', 37.8815, -6.6785, 'Encantadora aldea peatonal restaurada en piedra seca entre castaños.']
      ]
    ],
    [
      'huelva-puerto-moral-embalse-aracena',
      'Puerto Moral – Embalse de Aracena – Corteconcepción',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Ruta circular bordeando la cola del embalse de Aracena y visitando la singular Iglesia mudéjar de San Pedro y San Pablo en Puerto Moral.',
      'Muy agradable en invierno y primavera con el embalse lleno.',
      [[37.8915, -6.4795, 518], [37.9025, -6.4945, 485], [37.9115, -6.5065, 545], [37.8985, -6.4895, 505], [37.8915, -6.4795, 518]],
      [
        ['Iglesia Mudéjar de Puerto Moral (s. XV)', 'historia', 37.8915, -6.4795, 'Templo de arcos transversales considerado joya del mudéjar serrano.'],
        ['Mirador del Embalse de Aracena', 'mirador', 37.9025, -6.4945, 'Lámina de agua rodeada de encinares y montes suaves.']
      ]
    ],
    [
      'huelva-zufre-embalse-vicaria',
      'Zufre: Casco Monumental, Embalse y Sendero de la Vicaria',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Turismo de Zufre',
      'Recorrido desde el mirador-balcón de Zufre descendiendo por olivares y dehesas hacia el gran Embalse de Zufre y la ribera de Huelva.',
      'Imprescindible visitar el Paseo de los Alcaldes y las murallas almohades de Zufre.',
      [[37.8335, -6.3385, 450], [37.8245, -6.3225, 310], [37.8165, -6.3085, 245], [37.8265, -6.3265, 340], [37.8335, -6.3385, 450]],
      [
        ['Mirador y Murallas de Zufre', 'mirador', 37.8335, -6.3385, 'Balcón panorámico a 450 m dominando todo el embalse y la Sierra Norte.']
      ]
    ],
    [
      'huelva-higuera-sierra-sierra-santa',
      'Higuera de la Sierra y Sendero de la Sierra de Santa Bárbara',
      'Sierra Norte', 'senderismo', 'Baja', true,
      'Ayuntamiento de Higuera de la Sierra',
      'Paseo serrano desde Higuera de la Sierra entre encinares y alcornocales hasta las ermitas y miradores de la Sierra Norte onubense.',
      'Parada recomendada en el Museo de la Cabalgata de Reyes Magos.',
      [[37.8365, -6.4475, 620], [37.8445, -6.4365, 695], [37.8515, -6.4495, 735], [37.8435, -6.4565, 665], [37.8365, -6.4475, 620]],
      [
        ['Mirador de la Sierra de Santa Bárbara', 'mirador', 37.8515, -6.4495, 'Amplias vistas hacia el valle de Aracena y la provincia de Sevilla.']
      ]
    ],
    [
      'huelva-santa-olalla-cala-castillo-rivera',
      'Santa Olalla del Cala: Castillo Medieval y Rivera de Cala',
      'Sierra Norte', 'senderismo', 'Media', true,
      'Diputación de Huelva · Sierra Norte',
      'Ruta fronteriza entre Huelva y Sevilla uniendo la colosal fortaleza medieval de Sancho IV en Santa Olalla con los molinos y riberas del río Cala.',
      'Fortaleza con espectaculares vistas de la Vía de la Plata.',
      [[37.9065, -6.2285, 535], [37.9082, -6.2255, 585], [37.9185, -6.2445, 465], [37.9125, -6.2365, 510], [37.9065, -6.2285, 535]],
      [
        ['Castillo de Santa Olalla del Cala (1293)', 'historia', 37.9082, -6.2255, 'Gran fortaleza de la Banda Gallega con diez torres defensivas.']
      ]
    ],
    [
      'huelva-cala-minas-rivera',
      'Cala: Antiguas Minas de Hierro y Sendero de la Sierra Norte',
      'Sierra Norte', 'senderismo', 'Media', true,
      'Ayuntamiento de Cala',
      'Recorrido por dehesas centenarias y el patrimonio industrial de las históricas Minas de Cala en el extremo nororiental de Huelva.',
      'Excelente terreno para primavera y otoño.',
      [[37.9715, -6.3165, 588], [37.9625, -6.3025, 535], [37.9535, -6.2915, 490], [37.9645, -6.3085, 545], [37.9715, -6.3165, 588]],
      [
        ['Castillo y Minas Históricas de Cala', 'historia', 37.9715, -6.3165, 'Restos de fortaleza medieval y patrimonio minero del hierro.']
      ]
    ],
    [
      'huelva-cumbres-mayores-castillo-sancho',
      'Cumbres Mayores: Castillo de Sancho IV y Dolmen de la Pasada',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Ayuntamiento de Cumbres Mayores',
      'Itinerario patrimonial y de dehesa saliendo del monumental Castillo de Sancho IV (s. XIII) hacia viejas veredas ganaderas y restos megalíticos.',
      'Uno de los castillos mejor conservados de toda la Sierra de Huelva.',
      [[38.0625, -6.6465, 711], [38.0715, -6.6585, 675], [38.0785, -6.6415, 695], [38.0695, -6.6345, 705], [38.0625, -6.6465, 711]],
      [
        ['Castillo Fortaleza de Sancho IV (Cumbres Mayores)', 'historia', 38.0625, -6.6465, 'Monumental fortaleza gótica con patio de armas y adarve visitable.']
      ]
    ],
    [
      'huelva-cumbres-san-bartolome-encinasola',
      'Cumbres de San Bartolomé – Castillo de Torres – Rivera de Múrtigas',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Diputación de Huelva',
      'Ruta tranquila entre dehesas del extremo norte de Huelva visitando las ruinas del Castillo de Torres junto a la rivera.',
      'Zona muy poco masificada con abundante fauna ibérica.',
      [[38.0765, -6.7435, 585], [38.0665, -6.7595, 495], [38.0575, -6.7725, 425], [38.0685, -6.7545, 515], [38.0765, -6.7435, 585]],
      [
        ['Ruinas del Castillo de Torres', 'historia', 38.0575, -6.7725, 'Antigua fortaleza medieval fronteriza junto a la ribera.']
      ]
    ],
    [
      'huelva-encinasola-baluartes-ardila',
      'Encinasola: Baluartes Fronterizos y Río Ardila (La Raya)',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Ayuntamiento de Encinasola',
      'Recorrido histórico por la frontera luso-española visitando los fuertes de San Felipe y San Juan (s. XVII) y los encinares junto al río Ardila frente a Barrancos.',
      'Conecta visualmente con el Parque de Natureza de Noudar en Portugal.',
      [[38.1365, -6.8715, 433], [38.1445, -6.8855, 365], [38.1525, -6.9025, 295], [38.1425, -6.8815, 385], [38.1365, -6.8715, 433]],
      [
        ['Fuerte de San Felipe y Torre de Encinasola', 'historia', 38.1365, -6.8715, 'Fortificaciones abaluartadas de las Guerras de Restauración portuguesa.']
      ]
    ],
    [
      'huelva-rosal-frontera-pico-aroche',
      'Rosal de la Frontera y Sendero de la Rivera del Chanza',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Ayuntamiento de Rosal de la Frontera',
      'Paseo fronterizo junto al río Chanza, dehesas de encinas y la histórica Casa-Museo de Miguel Hernández en la puerta de entrada al Alentejo.',
      'Muy agradable y llano junto a la ribera.',
      [[37.9685, -7.2195, 215], [37.9755, -7.2345, 192], [37.9825, -7.2465, 178], [37.9745, -7.2315, 198], [37.9685, -7.2195, 215]],
      [
        ['Ribera Fronteriza del Chanza', 'naturaleza', 37.9825, -7.2465, 'Límite natural entre Huelva y el Alentejo portugués.']
      ]
    ],
    [
      'huelva-canaveral-de-leon-laguna-hinojales',
      'Cañaveral de León: La Laguna y Sendero a Hinojales',
      'Sierra Norte', 'senderismo', 'Baja', false,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Encantador camino entre olivares y dehesas desde la famosa Laguna-piscina de Cañaveral de León hasta el pueblo vecino de Hinojales.',
      'En verano la Laguna central de Cañaveral es una estampa única.',
      [[38.0135, -6.5285, 533], [38.0115, -6.5515, 565], [38.0095, -6.5725, 595], [38.0082, -6.5915, 606]],
      [
        ['La Laguna de Cañaveral de León', 'historia', 38.0135, -6.5285, 'Estanque histórico alimentado por manantial en el centro de la plaza.']
      ]
    ],
    [
      'huelva-nerva-pena-hierro-nacimiento-tinto',
      'Peña de Hierro y Nacimiento del Río Tinto (Nerva)',
      'Sierra Norte', 'senderismo', 'Baja', true,
      'Parque Minero de Riotinto',
      'Espectacular recorrido por paisajes marcianos: corta minera a cielo abierto de Peña de Hierro, túnel ferroviario y el nacimiento de las aguas rojas del Río Tinto.',
      'Paisaje único en la Tierra estudiado por la NASA por su similitud con Marte.',
      [[37.7235, -6.5545, 425], [37.7295, -6.5485, 455], [37.7355, -6.5415, 435], [37.7285, -6.5525, 440], [37.7235, -6.5545, 425]],
      [
        ['Corta Minera de Peña de Hierro', 'historia', 37.7235, -6.5545, 'Lago ácido de tonos rojos y ocres en antigua explotación romana y moderna.'],
        ['Nacimiento del Río Tinto', 'naturaleza', 37.7355, -6.5415, 'Surgencia de aguas ferruginosas de intenso color granate.']
      ]
    ],
    [
      'huelva-minas-riotinto-corta-atalaya',
      'Minas de Riotinto: Corta Atalaya, Cerro Colorado y Ferrocarril Minero',
      'Sierra Norte', 'bici', 'Media', true,
      'Parque Minero de Riotinto',
      'Ruta panorámica por la Cuenca Minera bordeando la monumental Corta Atalaya, el barrio victoriano de Bella Vista y la plataforma del antiguo ferrocarril del Tinto.',
      'Respetar los vallados de seguridad de las explotaciones activas.',
      [[37.6945, -6.5945, 415], [37.7025, -6.6125, 445], [37.7115, -6.5885, 465], [37.6985, -6.5785, 425], [37.6945, -6.5945, 415]],
      [
        ['Corta Atalaya (Riotinto)', 'mirador', 37.7025, -6.6125, 'Una de las mayores minas a cielo abierto históricas de Europa (1.200 m de diámetro).'],
        ['Barrio Inglés de Bella Vista', 'historia', 37.6945, -6.5945, 'Conjunto de arquitectura victoriana construido en el siglo XIX.']
      ]
    ],
    [
      'huelva-berrocal-rio-tinto-barranco',
      'Berrocal y Sendero del Paisaje Protegido del Río Tinto',
      'Sierra Norte', 'senderismo', 'Media', true,
      'Junta de Andalucía · Paisaje Protegido',
      'Impresionante descenso desde Berrocal entre bosques de pinos y jarales hasta los meandros rojos del Río Tinto y los puentes de hierro del ferrocarril minero.',
      'Llevar agua abundante; fuerte subida de regreso al pueblo.',
      [[37.6085, -6.5425, 285], [37.6025, -6.5585, 195], [37.5965, -6.5745, 125], [37.6035, -6.5565, 205], [37.6085, -6.5425, 285]],
      [
        ['Meandros y Puente de Hierro del Río Tinto', 'mirador', 37.5965, -6.5745, 'Estampa cinematográfica del río granate entre paredes de pizarra.']
      ]
    ],
    [
      'huelva-zalamea-dolmenes-pozuelo',
      'Zalamea la Real y Conjunto Dolménico de El Pozuelo',
      'Sierra Norte', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Patrimonio Megalítico',
      'Ruta arqueológica por las dehesas de Zalamea enlazando varios dólmenes neolíticos de corredor múltiple del tercer milenio a.C., únicos en la Península.',
      'Muy bien señalizado con paneles interpretativos.',
      [[37.6245, -6.6895, 355], [37.6195, -6.6785, 368], [37.6135, -6.6695, 375], [37.6205, -6.6815, 362], [37.6245, -6.6895, 355]],
      [
        ['Dólmenes de El Pozuelo (3.000 a.C.)', 'historia', 37.6135, -6.6695, 'Conjunto megalítico con cámaras múltiples en plena dehesa de encinas.']
      ]
    ],
    [
      'huelva-campofrio-embalse-plaza-toros',
      'Campofrío: Plaza de Toros Histórica (1718) y Embalse',
      'Sierra Norte', 'senderismo', 'Baja', true,
      'Ayuntamiento de Campofrío',
      'Tranquilo recorrido circular desde la plaza de toros más antigua de España aún en uso (1718) hasta los pinares y orillas del embalse de Campofrío.',
      'Ideal para una mañana relajada en la Cuenca Minera.',
      [[37.7665, -6.5785, 485], [37.7725, -6.5665, 455], [37.7785, -6.5745, 462], [37.7715, -6.5845, 478], [37.7665, -6.5785, 485]],
      [
        ['Plaza de Toros de Campofrío (1718)', 'historia', 37.7665, -6.5785, 'Coso circular de mampostería declarado Bien de Interés Cultural.']
      ]
    ],
    [
      'huelva-linares-madroneros-alajar',
      'Linares de la Sierra – Los Madroñeros – Alájar',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Circular deliciosa entre bosques de alcornoques, castaños y la pequeña aldea blanca de Los Madroñeros.',
      'Camino empedrado muy fotogénico en primavera y otoño.',
      [[37.8798, -6.6215, 498], [37.8715, -6.6345, 545], [37.8685, -6.6515, 585], [37.8755, -6.6385, 535], [37.8798, -6.6215, 498]],
      [
        ['Aldea de Los Madroñeros', 'historia', 37.8715, -6.6345, 'Caserío tradicional serrano rodeado de huertas y muros de piedra.']
      ]
    ],
    [
      'huelva-fuenteheridos-calaboza-castanar',
      'Sendero del Castañar: Fuenteheridos – La Calaboza – Castaño',
      'Sierra de Aracena', 'senderismo', 'Baja', true,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Paseo sombreado y suave por el corazón de los castañares más densos de Fuenteheridos y la ermita de la Reina de los Ángeles.',
      'Espectacular alfombra de hojas ocres en noviembre.',
      [[37.9035, -6.6625, 702], [37.8965, -6.6785, 735], [37.8905, -6.6965, 755], [37.8985, -6.6815, 725], [37.9035, -6.6625, 702]],
      [
        ['Castañares Centenarios de Fuenteheridos', 'naturaleza', 37.8965, -6.6785, 'Bosque caducifolio de castaños cultivados desde hace siglos.']
      ]
    ],
    [
      'huelva-gr48-aracena-santa-olalla',
      'GR-48 Sierra Morena: Aracena – Zufre – Santa Olalla (BTT / Trekking)',
      'Sierra Norte', 'bici', 'Alta', false,
      'FEDME · Gran Recorrido GR-48',
      'Gran etapa serrana del GR-48 atravesando de oeste a este el Parque Natural de Aracena, el embalse de Zufre y las dehesas de Santa Olalla del Cala.',
      'Etapa larga y exigente, magnífica en bicicleta de montaña o gravel.',
      [[37.8915, -6.5612, 715], [37.8885, -6.4795, 520], [37.8335, -6.3385, 450], [37.8725, -6.2845, 485], [37.9065, -6.2285, 535]],
      [
        ['Paso del GR-48 por Zufre', 'mirador', 37.8335, -6.3385, 'Punto intermedio panorámico del gran sendero de Sierra Morena.']
      ]
    ],
    [
      'huelva-aroche-picos-de-aroche-cumbre',
      'Ascensión al Puerto de los Picos de Aroche',
      'Sierra de Aracena', 'senderismo', 'Media', true,
      'Club Montañero de Aroche',
      'Subida por pistas forestales y veredas de alcornoques y pinos desde Aroche hacia las crestas que dan nombre a los Picos de Aroche.',
      'Buenas vistas hacia la frontera portuguesa y el valle del Chanza.',
      [[37.9435, -6.9545, 420], [37.9345, -6.9425, 565], [37.9255, -6.9315, 710], [37.9355, -6.9455, 545], [37.9435, -6.9545, 420]],
      [
        ['Mirador de los Picos de Aroche', 'mirador', 37.9255, -6.9315, 'Atalaya natural sobre los bosques occidentales de la sierra.']
      ]
    ],
    [
      'huelva-cortegana-almonaster-vereda',
      'Camino Serrano Cortegana – Almonaster la Real',
      'Sierra de Aracena', 'senderismo', 'Baja', false,
      'Junta de Andalucía · PN Sierra de Aracena',
      'Clásico enlace entre los dos castillos emblemáticos del sector oeste de la sierra a través de encinares, alcornoques y huertas.',
      'Fácil y muy agradecido en ambos sentidos.',
      [[37.9095, -6.8195, 675], [37.8975, -6.8095, 645], [37.8845, -6.7985, 630], [37.8722, -6.7875, 613]],
      [
        ['Dehesa entre Cortegana y Almonaster', 'naturaleza', 37.8975, -6.8095, 'Tramo tradicional de caminos serranos con muros de piedra.']
      ]
    ],

    // =========================================================================
    // 2. EL ANDÉVALO Y CONDADO DE HUELVA (24 rutas)
    // =========================================================================
    [
      'huelva-via-verde-molinos-agua',
      'Vía Verde de los Molinos del Agua (San Juan del Puerto – Valverde)',
      'El Andévalo', 'bici', 'Baja', false,
      'Fundación Ferrocarriles Españoles · Vía Verde',
      'Antiguo ferrocarril minero de Buitrón reconvertido en vía verde de 35 km atravesando dehesas, pinares y los molinos de agua de Trigueros y Beas hasta Valverde del Camino.',
      'Ideal para bicicleta gravel o BTT con pendiente suave constante.',
      [[37.3145, -6.8395, 14], [37.3825, -6.8245, 75], [37.4655, -6.7985, 145], [37.5355, -6.7745, 225], [37.5755, -6.7545, 272]],
      [
        ['Estación y Molinos de Trigueros / Beas', 'historia', 37.3825, -6.8245, 'Antiguas infraestructuras ferroviarias mineras y molinos tradicionales.'],
        ['Antigua Estación de Valverde del Camino', 'historia', 37.5755, -6.7545, 'Final de la vía verde en el corazón de El Andévalo.']
      ]
    ],
    [
      'huelva-via-verde-guadiana-puerto-laja',
      'Vía Verde del Guadiana (El Granado – Puerto de la Laja)',
      'El Andévalo', 'bici', 'Baja', true,
      'Diputación de Huelva · Vía Verde del Guadiana',
      'Impresionante antiguo trazado minero descendiendo desde La Isabel (El Granado) hasta el mítico embarcadero fluvial del Puerto de la Laja, frente a Pomarão (Portugal).',
      'Imprescindible contemplar los muelles de piedra del siglo XIX sobre el Guadiana.',
      [[37.5215, -7.4165, 145], [37.5365, -7.4485, 95], [37.5475, -7.4795, 48], [37.5525, -7.5035, 14], [37.5395, -7.4615, 75], [37.5215, -7.4165, 145]],
      [
        ['Embarcadero Histórico Puerto de la Laja', 'historia', 37.5525, -7.5035, 'Antiguo puerto fluvial minero en el Bajo Guadiana frente a tierras portuguesas.'],
        ['Molino de Viento La Solana (El Granado)', 'historia', 37.5215, -7.4165, 'Molino harinero tradicional restaurado sobre un cabezo del Andévalo.']
      ]
    ],
    [
      'huelva-sanlucar-guadiana-castillo-embarcadero',
      'Sanlúcar de Guadiana: Castillo de San Marcos y Ribera (frente a Alcoutim)',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Turismo del Bajo Guadiana',
      'Precioso recorrido sobre el río Guadiana enlazando el Castillo de San Marcos (s. XVII), la tirolina transfronteriza hacia Portugal y los senderos junto al agua.',
      'Desde el embarcadero sale la barca regular hacia Alcoutim (Portugal) en 5 minutos.',
      [[37.4725, -7.4655, 16], [37.4748, -7.4632, 92], [37.4825, -7.4695, 65], [37.4785, -7.4715, 22], [37.4725, -7.4655, 16]],
      [
        ['Castillo de San Marcos (Sanlúcar de Guadiana)', 'historia', 37.4748, -7.4632, 'Fortaleza fronteriza del siglo XVII mirando cara a cara al castillo portugués de Alcoutim.'],
        ['Embarcadero del Guadiana', 'mirador', 37.4725, -7.4655, 'Puerto fluvial navegable entre España y Portugal.']
      ]
    ],
    [
      'huelva-puebla-guzman-ermita-pena',
      'Puebla de Guzmán: Santuario de la Peña y Cabezos del Andévalo',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de Puebla de Guzmán',
      'Sendero panorámico desde Puebla de Guzmán hasta el Cerro del Águila y el Santuario de Nuestra Señora de la Peña, con vistas inmensas a Portugal y la Sierra.',
      'Preciosa luz de atardecer sobre las dehesas onduladas del Andévalo.',
      [[37.6125, -7.2485, 214], [37.6245, -7.2625, 265], [37.6335, -7.2745, 312], [37.6225, -7.2595, 255], [37.6125, -7.2485, 214]],
      [
        ['Santuario de la Virgen de la Peña', 'mirador', 37.6335, -7.2745, 'Ermita histórica sobre un mirador natural que domina todo El Andévalo.']
      ]
    ],
    [
      'huelva-tharsis-corta-filon-norte',
      'Tharsis: Corta Filón Norte y Paisaje Minero del Andévalo',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Museo Minero de Tharsis',
      'Recorrido por una de las cuencas mineras más antiguas del mundo (tartésica y romana), rodeando las cortas de tonos cobrizos, malacates y el Pueblo Nuevo inglés.',
      'Visitar el Museo Minero de Tharsis y el mirador de Filón Norte.',
      [[37.5965, -7.1165, 245], [37.6035, -7.1245, 278], [37.6095, -7.1145, 265], [37.6015, -7.1085, 252], [37.5965, -7.1165, 245]],
      [
        ['Corta Minera Filón Norte (Tharsis)', 'historia', 37.6035, -7.1245, 'Impresionante cráter minero de aguas rojizas y estratos multicolores.']
      ]
    ],
    [
      'huelva-alosno-cabezos-tharsis',
      'Camino de Alosno a Tharsis por los Cabezos del Andévalo',
      'El Andévalo', 'senderismo', 'Baja', false,
      'Mancomunidad Beturia · Andévalo',
      'Travesía tradicional por dehesas de encinas, jarales y viejas veredas mineras uniendo la cuna del fandango (Alosno) con las minas de Tharsis.',
      'Precioso en primavera cuando florecen las jaras blancas.',
      [[37.5495, -7.1155, 185], [37.5645, -7.1165, 215], [37.5815, -7.1155, 232], [37.5965, -7.1165, 245]],
      [
        ['Dehesas y Cabezos de Alosno', 'naturaleza', 37.5645, -7.1165, 'Paisaje típico ondulado del Andévalo con ganado ovino e ibérico.']
      ]
    ],
    [
      'huelva-paymogo-castillo-ribera-chanza',
      'Paymogo: Castillo Fortaleza y Ribera Fronteriza del Chanza',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de Paymogo',
      'Itinerario fronterizo en El Andévalo occidental uniendo el Castillo-Iglesia de Paymogo con las dehesas y ribera del Chanza frente a Santana de Cambas (Portugal).',
      'Famosa zona de recolección de gurumelos en primavera.',
      [[37.7405, -7.3455, 177], [37.7485, -7.3625, 145], [37.7565, -7.3795, 118], [37.7475, -7.3605, 152], [37.7405, -7.3455, 177]],
      [
        ['Castillo Fortaleza de Paymogo (s. XVII)', 'historia', 37.7405, -7.3455, 'Fortificación defensiva de la frontera con Portugal.']
      ]
    ],
    [
      'huelva-cabezas-rubias-pico-buitre',
      'Cabezas Rubias y Subida al Pico del Buitre',
      'El Andévalo', 'senderismo', 'Media', true,
      'Mancomunidad del Andévalo',
      'Ascenso suave entre encinares hasta los cabezo-miradores de Cabezas Rubias con vistas panorámicas a toda la Sierra de Aracena y el Alentejo.',
      'Muy tranquilo; excelente para observación de rapaces.',
      [[37.7255, -7.0865, 318], [37.7345, -7.0955, 395], [37.7425, -7.1025, 455], [37.7335, -7.0915, 385], [37.7255, -7.0865, 318]],
      [
        ['Mirador Cabezo del Buitre', 'mirador', 37.7425, -7.1025, 'Una de las cotas más elevadas de todo El Andévalo.']
      ]
    ],
    [
      'huelva-santa-barbara-casa-molinos',
      'Santa Bárbara de Casa: Molinos de Agua y Ermita de la Virgen',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de Santa Bárbara de Casa',
      'Recorrido rural por las dehesas del Andévalo norte descubriendo antiguos molinos harineros de agua y la romera ermita de Santa Bárbara.',
      'Agradable todo el año salvo horas centrales de verano.',
      [[37.7955, -7.1885, 316], [37.8025, -7.2015, 275], [37.8095, -7.2135, 245], [37.8015, -7.1995, 282], [37.7955, -7.1885, 316]],
      [
        ['Molinos Tradicionales del Andévalo', 'historia', 37.8095, -7.2135, 'Conjunto de molinos de agua de piedra seca en la ribera.']
      ]
    ],
    [
      'huelva-el-almendro-castillejos-molinos',
      'El Almendro y Villanueva de los Castillejos: Ruta de los Molinos de Viento',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Mancomunidad Beturia',
      'Paseo etnológico enlazando los cabezos coronados por molinos de viento del siglo XVIII, las dehesas y la ermita de Piedras Albas.',
      'Uno de los conjuntos de molinos de viento mejor conservados de Andalucía.',
      [[37.5055, -7.2715, 229], [37.5125, -7.2835, 248], [37.5185, -7.2955, 215], [37.5095, -7.2805, 238], [37.5055, -7.2715, 229]],
      [
        ['Molinos de Viento de El Almendro (s. XVIII)', 'historia', 37.5125, -7.2835, 'Molinos harineros blancos restaurados sobre la cresta del cabezo.']
      ]
    ],
    [
      'huelva-el-almendro-piedras-albas-chanza',
      'Ermita de Piedras Albas y Embalse del Chanza (El Almendro)',
      'El Andévalo', 'bici', 'Baja', true,
      'Diputación de Huelva · Andévalo',
      'Ruta de pista forestal y dehesas desde la histórica ermita de Piedras Albas hasta los miradores del gran Embalse del Chanza en la frontera portuguesa.',
      'Muy recomendable en bicicleta BTT o gravel.',
      [[37.5345, -7.3245, 195], [37.5525, -7.3585, 145], [37.5715, -7.3925, 95], [37.5515, -7.3545, 152], [37.5345, -7.3245, 195]],
      [
        ['Mirador del Embalse del Chanza', 'mirador', 37.5715, -7.3925, 'Vistas sobre el gran embalse fronterizo que abastece a toda Huelva.']
      ]
    ],
    [
      'huelva-san-bartolome-torre-pinares',
      'San Bartolomé de la Torre: Torre Medieval y Pinares del Andévalo',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de San Bartolomé',
      'Paseo sencillo uniendo la Torre medieval del siglo XIV con los senderos sombreados de pinares y dehesas del Andévalo sur.',
      'Ideal para familias y caminatas matutinas.',
      [[37.4455, -7.1065, 128], [37.4525, -7.1185, 145], [37.4595, -7.1055, 152], [37.4515, -7.0965, 136], [37.4455, -7.1065, 128]],
      [
        ['Torre Medieval de San Bartolomé', 'historia', 37.4455, -7.1065, 'Torre vigía y defensiva de origen medieval que da nombre al municipio.']
      ]
    ],
    [
      'huelva-calanas-sotiel-coronada-odiel',
      'Calañas – Sotiel Coronada y Puente Romano del Odiel',
      'El Andévalo', 'senderismo', 'Media', true,
      'Ayuntamiento de Calañas',
      'Recorrido por la cuenca del Odiel visitando los puentes históricos, los molinos de agua de Sotiel Coronada y el paraje del Embalse del Calabazar.',
      'Gran contraste entre agua ferruginosa, bosque de ribera y patrimonio minero.',
      [[37.6535, -6.8785, 291], [37.6285, -6.8545, 185], [37.6045, -6.8425, 115], [37.6295, -6.8615, 195], [37.6535, -6.8785, 291]],
      [
        ['Puente y Molinos de Sotiel Coronada', 'historia', 37.6045, -6.8425, 'Histórico paso sobre el río Odiel con restos romanos y mineros.']
      ]
    ],
    [
      'huelva-via-verde-odiel-buitron',
      'Vía Verde del Odiel (El Buitrón – Valverde del Camino)',
      'El Andévalo', 'bici', 'Baja', false,
      'Diputación de Huelva · Vías Verdes',
      'Ramal ferroviario minero por tierras onduladas de encinas y pinos conectando el histórico poblado minero de El Buitrón con Valverde del Camino.',
      'Pista cómoda de tierra compacta apta para bici y senderismo.',
      [[37.6325, -6.7825, 235], [37.6125, -6.7715, 248], [37.5935, -6.7625, 262], [37.5755, -6.7545, 272]],
      [
        ['Poblado Minero de El Buitrón', 'historia', 37.6325, -6.7825, 'Vestigios del ferrocarril minero del siglo XIX.']
      ]
    ],
    [
      'huelva-valverde-dolmenes-gabrieles',
      'Valverde del Camino y Dólmenes de Los Gabrieles',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de Valverde del Camino',
      'Ruta megalítica por el pinar de Valverde visitando el conjunto de siete dólmenes de corredor de Los Gabrieles (3.000 a.C.).',
      'Recorrido muy ameno y didáctico con mesas interpretativas.',
      [[37.5755, -6.7545, 272], [37.5845, -6.7385, 295], [37.5925, -6.7245, 310], [37.5835, -6.7405, 292], [37.5755, -6.7545, 272]],
      [
        ['Conjunto Dolménico de Los Gabrieles', 'historia', 37.5925, -6.7245, 'Necrópolis megalítica neolítica rodeada de pinares y encinas.']
      ]
    ],
    [
      'huelva-el-cerro-andevalo-san-benito',
      'El Cerro de Andévalo y Ermita de San Benito',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de El Cerro de Andévalo',
      'Camino tradicional romero por encinares y jarales desde El Cerro de Andévalo hasta el histórico santuario de San Benito.',
      'Zona de gran valor etnológico y musical (danzas y romería centenaria).',
      [[37.7345, -6.9375, 296], [37.7465, -6.9525, 335], [37.7585, -6.9665, 365], [37.7455, -6.9505, 330], [37.7345, -6.9375, 296]],
      [
        ['Santuario de San Benito', 'historia', 37.7585, -6.9665, 'Ermita histórica en plena dehesa andevaleña.']
      ]
    ],
    [
      'huelva-la-zarza-corta-silos',
      'Minas de La Zarza y Corta de los Silos (El Andévalo)',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Cuenca Minera de Huelva',
      'Impresionante paseo de arqueología industrial bordeando la inmensa Corta de los Silos (3 km de perímetro) y las galerías históricas de La Zarza.',
      'Colores minerales espectaculares en paredes y aguas.',
      [[37.7115, -6.8545, 275], [37.7185, -6.8665, 315], [37.7245, -6.8525, 298], [37.7165, -6.8455, 282], [37.7115, -6.8545, 275]],
      [
        ['Mirador Corta de los Silos (La Zarza)', 'mirador', 37.7185, -6.8665, 'Gran corta minera de pirita explotada desde época tartésica y romana.']
      ]
    ],
    [
      'huelva-san-silvestre-pinares-guadiana',
      'San Silvestre de Guzmán: Molino y Pinares del Bajo Guadiana',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de San Silvestre de Guzmán',
      'Sendero entre pinares piñoneros, alcornoques y molinos de viento en las colinas cercanas al río Guadiana y la frontera portuguesa.',
      'Muy agradable en otoño y primavera.',
      [[37.3895, -7.3475, 134], [37.3965, -7.3625, 148], [37.4035, -7.3755, 122], [37.3955, -7.3605, 142], [37.3895, -7.3475, 134]],
      [
        ['Molino de Viento y Pinar de San Silvestre', 'naturaleza', 37.3965, -7.3625, 'Vistas hacia la desembocadura del Guadiana y Castro Marim.']
      ]
    ],
    [
      'huelva-villablanca-molino-dehesa',
      'Villablanca: Molino de Viento y Dehesa de la Blanca',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de Villablanca',
      'Paseo sencillo desde la plaza de Villablanca entre pinares y dehesas hasta la ermita de la Virgen de la Blanca y el molino tradicional.',
      'Fácil y muy tranquilo a pocos minutos de Ayamonte.',
      [[37.3045, -7.3415, 100], [37.3125, -7.3525, 112], [37.3195, -7.3395, 108], [37.3115, -7.3315, 104], [37.3045, -7.3415, 100]],
      [
        ['Ermita de la Virgen de la Blanca', 'historia', 37.3125, -7.3525, 'Ermita rodeada de pinar y escenario de danzas tradicionales.']
      ]
    ],
    [
      'huelva-niebla-murallas-puente-romano',
      'Niebla: Murallas Almohades, Castillo y Puente Romano del Tinto',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Turismo de Niebla',
      'Espectacular recorrido rodeando los 2 km de murallas almohades de tapial rojo mejor conservadas de Europa, el Castillo de los Guzmanes y el puente romano sobre el Río Tinto.',
      'Imprescindible entrar por la Puerta del Buey y ver las aguas rojas bajo el puente.',
      [[37.3615, -6.6785, 45], [37.3645, -6.6745, 48], [37.3595, -6.6725, 28], [37.3575, -6.6805, 42], [37.3615, -6.6785, 45]],
      [
        ['Murallas Almohades y Castillo de Niebla', 'historia', 37.3615, -6.6785, 'Recinto amurallado completo con 40 torres y 5 puertas monumentales.'],
        ['Puente Romano sobre el Río Tinto', 'historia', 37.3595, -6.6725, 'Puente de origen romano cruzando las llamativas aguas rojas del Tinto.']
      ]
    ],
    [
      'huelva-la-palma-condado-embalse-corumbel',
      'La Palma del Condado: Viñedos y Embalse del Corumbel',
      'El Andévalo', 'bici', 'Baja', true,
      'Ruta del Vino Condado de Huelva',
      'Ruta entre suaves lomas de viñedos del Condado de Huelva y pinares hasta el paraje natural del Embalse del Corumbel.',
      'Precioso durante la vendimia en septiembre.',
      [[37.3865, -6.5525, 93], [37.4125, -6.5445, 128], [37.4385, -6.5385, 145], [37.4105, -6.5485, 122], [37.3865, -6.5525, 93]],
      [
        ['Mirador del Embalse del Corumbel', 'mirador', 37.4385, -6.5385, 'Embalse rodeado de dehesas al pie de la sierra de Paterna.']
      ]
    ],
    [
      'huelva-bollullos-ruta-vinedos-condado',
      'Bollullos Par del Condado: Caminos de Viñedos y Pinares',
      'El Andévalo', 'bici', 'Baja', true,
      'Ruta del Vino Condado de Huelva',
      'Recorrido rodador entre viñas de uva Zalema, ermitas rurales y pinares en el corazón vitivinícola del Condado de Huelva.',
      'Llano y perfecto para bicicleta híbrida o gravel.',
      [[37.3395, -6.5375, 131], [37.3265, -6.5195, 118], [37.3155, -6.5355, 112], [37.3285, -6.5505, 124], [37.3395, -6.5375, 131]],
      [
        ['Mirador de los Viñedos del Condado', 'mirador', 37.3265, -6.5195, 'Mar de cepas tradicionales con vistas hacia Doñana.']
      ]
    ],
    [
      'huelva-paterna-campo-pata-caballo',
      'Paterna del Campo y Monte Pata del Caballo (Sierra de Tejada)',
      'Sierra Norte', 'senderismo', 'Media', true,
      'Diputación de Huelva',
      'Ruta forestal por el hermoso paraje natural de Pata del Caballo entre alcornoques, encinas y arroyos serranos en el límite con Sevilla.',
      'Zona muy frecuentada por ciervos y aves forestales.',
      [[37.4185, -6.4025, 186], [37.4685, -6.3955, 295], [37.5145, -6.3885, 415], [37.4665, -6.3995, 285], [37.4185, -6.4025, 186]],
      [
        ['Paraje Natural Pata del Caballo', 'naturaleza', 37.5145, -6.3885, 'Extenso monte público mediterráneo entre el Condado y la Sierra Norte.']
      ]
    ],
    [
      'huelva-el-granado-santa-cataliana-molinos',
      'El Granado: Circular de los Molinos y Ribera del Chanza',
      'El Andévalo', 'senderismo', 'Baja', true,
      'Ayuntamiento de El Granado',
      'Paseo panorámico en el pueblo más occidental del Andévalo visitando sus molinos de viento restaurados y caminos hacia el barranco del Chanza.',
      'Ideal para combinar con la Vía Verde del Guadiana.',
      [[37.5215, -7.4165, 145], [37.5295, -7.4285, 165], [37.5355, -7.4125, 152], [37.5275, -7.4065, 148], [37.5215, -7.4165, 145]],
      [
        ['Molino de la Solana y Mirador', 'mirador', 37.5295, -7.4285, 'Estampa abierta sobre las colinas del Guadiana y Portugal.']
      ]
    ],

    // =========================================================================
    // 3. DOÑANA HUELVA, EL ROCÍO, ODIEL Y COSTA ORIENTAL (22 rutas)
    // =========================================================================
    [
      'huelva-donana-la-rocina-charco-boca',
      'Doñana: Sendero de la Rocina y Charco de la Boca (El Rocío)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Espacio Natural de Doñana',
      'Sendero icónico de pasarelas de madera junto al arroyo de La Rocina, con cinco observatorios ornitológicos para ver garzas, martín pescador, calamón y águilas calzadas.',
      'Totalmente llano y accesible; llevar prismáticos y silenciar el móvil en los observatorios.',
      [[37.1255, -6.5065, 12], [37.1225, -6.5155, 10], [37.1195, -6.5235, 11], [37.1235, -6.5145, 12], [37.1255, -6.5065, 12]],
      [
        ['Centro de Visitantes La Rocina', 'fuente', 37.1255, -6.5065, 'Exposición gratuita sobre la marisma y la aldea de El Rocío.'],
        ['Observatorio Charco de la Boca', 'aves', 37.1195, -6.5235, 'Mirador de madera sobre el bosque en galería y la laguna del arroyo.']
      ]
    ],
    [
      'huelva-donana-palacio-acebron',
      'Doñana: Sendero del Palacio del Acebrón (Bosque en Galería)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Espacio Natural de Doñana',
      'Precioso circuito sombreado de pasarelas por un bosque subtropical de helechos, sauces, fresnos y alcornoques rodeando la laguna del Palacio del Acebrón.',
      'Muy fresco incluso en meses cálidos; visita gratuita al palacio-museo.',
      [[37.1635, -6.5565, 22], [37.1675, -6.5625, 20], [37.1695, -6.5545, 21], [37.1655, -6.5505, 23], [37.1635, -6.5565, 22]],
      [
        ['Palacio del Acebrón (Museo Etnográfico)', 'historia', 37.1635, -6.5565, 'Edificio señorial en plena naturaleza con exposición sobre el hombre y Doñana.']
      ]
    ],
    [
      'huelva-donana-el-acebuche-lagunas',
      'Doñana: Sendero Lagunas de El Acebuche (Observatorios)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Parque Nacional de Doñana',
      'Recorrido circular por pinares y pasarelas rodeando la Laguna de El Acebuche con múltiples observatorios de aves acuáticas y centro de visitantes principal.',
      'Punto de partida oficial de las excursiones guiadas al Parque Nacional.',
      [[37.0495, -6.5655, 24], [37.0445, -6.5585, 21], [37.0415, -6.5665, 20], [37.0465, -6.5725, 23], [37.0495, -6.5655, 24]],
      [
        ['Centro de Visitantes El Acebuche', 'fuente', 37.0495, -6.5655, 'Principal puerta de entrada a Doñana con observatorios de aves.']
      ]
    ],
    [
      'huelva-cuesta-maneli-acantilado-asperillo',
      'Monumento Natural Acantilado del Asperillo y Cuesta Maneli',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Monumento Natural',
      'Espectacular pasarela de madera sobre dunas fósiles de pino y sabina descendiendo por el monumental Acantilado del Asperillo (hasta 100 m de arenisca dorada) hasta una playa virgen infinita.',
      'Puestas de sol inolvidables sobre los acantilados anaranjados del Atlántico.',
      [[37.0685, -6.6785, 42], [37.0635, -6.6825, 58], [37.0585, -6.6865, 14], [37.0635, -6.6815, 55], [37.0685, -6.6785, 42]],
      [
        ['Mirador del Acantilado del Asperillo', 'mirador', 37.0635, -6.6825, 'Sistema de dunas fósiles declarado Monumento Natural único en Europa.'],
        ['Playa Virgen de Cuesta Maneli', 'playa', 37.0585, -6.6865, 'Kilómetros de arena virgen sin edificaciones al pie del acantilado.']
      ]
    ],
    [
      'huelva-matalascanas-torre-higuera-castilla',
      'Matalascañas: Torre de la Higuera y Playa de Castilla',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Almonte · Doñana',
      'Caminata costera desde la icónica Torre de la Higuera —volcada sobre la orilla tras el terremoto de Lisboa de 1755— hacia los acantilados vírgenes de Playa de Castilla.',
      'Mejor caminar en marea baja por la arena compacta.',
      [[37.0075, -6.5675, 5], [37.0185, -6.5925, 6], [37.0315, -6.6215, 7], [37.0195, -6.5955, 6], [37.0075, -6.5675, 5]],
      [
        ['Torre de la Higuera (s. XVI)', 'historia', 37.0075, -6.5675, 'Antigua torre vigía invertida en el agua, símbolo de Matalascañas.']
      ]
    ],
    [
      'huelva-laguna-del-jaral-donana',
      'Sendero de la Laguna del Jaral y Pinares (Matalascañas)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Espacio Natural de Doñana',
      'Paseo por arenas, sabinares y pinar costero hasta la laguna natural del Jaral y los miradores del acantilado de Doñana.',
      'Agradable en invierno y primavera; evitar horas centrales en julio y agosto.',
      [[37.0355, -6.6325, 34], [37.0415, -6.6415, 38], [37.0475, -6.6495, 42], [37.0405, -6.6395, 36], [37.0355, -6.6325, 34]],
      [
        ['Laguna del Jaral', 'naturaleza', 37.0475, -6.6495, 'Humedal interdunario rodeado de pino piñonero y monte blanco.']
      ]
    ],
    [
      'huelva-mazagon-pino-centenario-rompeculos',
      'Mazagón: Pino Centenario del Parador y Playa Rompeculos',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Mazagón',
      'Recorrido forestal y litoral visitando el monumental Pino Centenario de Mazagón (Monumento Natural), los acantilados de arenas rojizas y la playa salvaje de Rompeculos.',
      'Precioso contraste entre el pinar verde y los acantilados ocres.',
      [[37.1055, -6.7745, 38], [37.0985, -6.7625, 32], [37.0925, -6.7525, 8], [37.0995, -6.7645, 34], [37.1055, -6.7745, 38]],
      [
        ['Pino Centenario del Parador de Mazagón', 'naturaleza', 37.1055, -6.7745, 'Espectacular pino piñonero monumental de copa inmensa junto al acantilado.']
      ]
    ],
    [
      'huelva-mazagon-lagunas-palos-las-madres',
      'Paraje Natural Lagunas de Palos y Las Madres (Jardín Botánico)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Paraje Natural',
      'Circuito llano alrededor de las lagunas costeras de Las Madres y La Jara junto al Jardín Botánico José Celestino Mutis, refugio de avifauna y galápagos.',
      'Excelente excursión educativa y familiar.',
      [[37.1595, -6.8545, 16], [37.1645, -6.8465, 14], [37.1695, -6.8555, 15], [37.1645, -6.8635, 17], [37.1595, -6.8545, 16]],
      [
        ['Laguna de Las Madres y Observatorio', 'aves', 37.1645, -6.8465, 'Humedal litoral rodeado de turberas, cañaverales y pinares.']
      ]
    ],
    [
      'huelva-palos-la-rabida-carabelas',
      'Ruta Colombina: Monasterio de La Rábida, Muelle de las Carabelas y Palos',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Diputación de Huelva · Lugares Colombinos',
      'Recorrido histórico imprescindible uniendo el Monasterio de La Rábida (s. XV), el Muelle de las Carabelas (réplicas de la Niña, Pinta y Santa María) y el Estero Domingo Rubio.',
      'Visitar el claustro mudéjar de La Rábida y el parque botánico Celestino Mutis.',
      [[37.2075, -6.9255, 28], [37.2095, -6.9225, 12], [37.2185, -6.9115, 16], [37.2125, -6.9195, 22], [37.2075, -6.9255, 28]],
      [
        ['Monasterio de Santa María de La Rábida', 'historia', 37.2075, -6.9255, 'Monasterio franciscano donde Cristóbal Colón preparó el viaje del Descubrimiento.'],
        ['Muelle de las Carabelas', 'historia', 37.2095, -6.9225, 'Museo con las réplicas navegables de las tres naves de 1492.']
      ]
    ],
    [
      'huelva-moguer-platero-ribera-tinto',
      'Moguer: Ruta de Platero, Fuentepiña y Ribera del Tinto',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Fundación Juan Ramón Jiménez · Moguer',
      'Paseo literario y natural desde el casco blanco de Moguer y el Monasterio de Santa Clara hasta el pinar de Fuentepiña —lugar de descanso de Platero— y el muelle del Tinto.',
      'Combinar con visita a la Casa-Museo de Juan Ramón Jiménez.',
      [[37.2745, -6.8385, 51], [37.2665, -6.8245, 42], [37.2585, -6.8145, 38], [37.2695, -6.8315, 46], [37.2745, -6.8385, 51]],
      [
        ['Pino de la Corona y Fuentepiña', 'historia', 37.2585, -6.8145, 'Finca inmortalizada por Juan Ramón Jiménez en «Platero y yo».']
      ]
    ],
    [
      'huelva-coto-mazagon-torre-del-loro',
      'Sendero de Torre del Loro y Playa de Arenas Gordas',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Doñana',
      'Caminata litoral hasta las ruinas de la Torre del Loro (s. XVI), punto donde se encuentran los cuatro municipios del entorno de Doñana sobre un arroyo costero.',
      'Precioso atardecer junto a los restos de la torre en la orilla.',
      [[37.0815, -6.7165, 18], [37.0755, -6.7065, 8], [37.0695, -6.6965, 6], [37.0765, -6.7075, 10], [37.0815, -6.7165, 18]],
      [
        ['Torre del Loro (s. XVI)', 'historia', 37.0755, -6.7065, 'Ruinas pintorescas de torre almenara costera junto a un arroyo virgen.']
      ]
    ],
    [
      'huelva-almonte-camino-llanos-rocio',
      'Camino de los Llanos (Almonte – Aldea de El Rocío)',
      'Costa de Huelva y Doñana', 'bici', 'Baja', false,
      'Ayuntamiento de Almonte',
      'Histórico camino romero de 15 km entre pinares piñoneros y arenas blancas que une Almonte con el Santuario y las marismas de El Rocío.',
      'Firme arenoso en algunos tramos; excelente para BTT o caminata invernal.',
      [[37.2615, -6.5175, 75], [37.2185, -6.5065, 52], [37.1755, -6.4965, 28], [37.1315, -6.4865, 8]],
      [
        ['Santuario y Marisma de El Rocío', 'historia', 37.1315, -6.4865, 'Aldea de calles de arena frente a la Madre de las Marismas de Doñana.']
      ]
    ],
    [
      'huelva-hinojos-marismas-pino-mil-duros',
      'Hinojos: Marismas de Doñana y Pino de los Mil Duros',
      'Costa de Huelva y Doñana', 'bici', 'Baja', true,
      'Junta de Andalucía · Espacio Natural de Doñana',
      'Gran recorrido por los pinares de Hinojos y la entrada norte de la marisma de Doñana, hábitat clave del lince ibérico y el águila imperial.',
      'Respetar los caminos públicos señalizados; increíble espectáculo de aves en invierno.',
      [[37.2915, -6.3785, 90], [37.2545, -6.3865, 45], [37.2185, -6.3955, 12], [37.2565, -6.3825, 48], [37.2915, -6.3785, 90]],
      [
        ['Marismas de Hinojos (Doñana)', 'aves', 37.2185, -6.3955, 'Extensas marismas naturales con caballos marismeños y flamencos.']
      ]
    ],
    [
      'huelva-rociana-arroyo-rocina-pinares',
      'Rociana del Condado: Pinares y Arroyo de la Rocina',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Ayuntamiento de Rociana del Condado',
      'Sendero suave entre pinares y bosque de ribera junto a las cabeceras del arroyo de La Rocina en el entorno norte de Doñana.',
      'Muy agradable en primavera por su floración de jaguarzos y cantuesos.',
      [[37.3085, -6.5975, 98], [37.2945, -6.5885, 74], [37.2815, -6.5785, 58], [37.2955, -6.5915, 78], [37.3085, -6.5975, 98]],
      [
        ['Bosque de Ribera de la Rocina', 'naturaleza', 37.2815, -6.5785, 'Corredor verde que alimenta las marismas de Doñana.']
      ]
    ],
    [
      'huelva-lucena-pinares-abalario',
      'Lucena del Puerto y Pinares de El Abalario (Doñana)',
      'Costa de Huelva y Doñana', 'bici', 'Baja', true,
      'Junta de Andalucía · Doñana',
      'Pistas forestales arenosas entre pinares piñoneros y lagunas temporales del Abalario, territorio emblemático del lince ibérico.',
      'Ideal para BTT con ruedas anchas.',
      [[37.2245, -6.7085, 55], [37.1885, -6.6965, 48], [37.1525, -6.6855, 42], [37.1895, -6.7015, 49], [37.2245, -6.7085, 55]],
      [
        ['Pinares del Abalario', 'naturaleza', 37.1525, -6.6855, 'Corredor forestal estratégico dentro del Espacio Natural de Doñana.']
      ]
    ],
    [
      'huelva-bonares-arboreto-el-villar',
      'Bonares: Arboreto del Villar (Bosque Histórico de Eucaliptos)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Red Forestal',
      'Singular paseo botánico por el Arboreto de El Villar, plantación científica de 1955 con más de 70 especies distintas de eucaliptos gigantes de Australia.',
      'Totalmente llano, sombreado y con placas botánicas en cada parcela.',
      [[37.2465, -6.6625, 62], [37.2415, -6.6545, 58], [37.2365, -6.6615, 56], [37.2425, -6.6685, 60], [37.2465, -6.6625, 62]],
      [
        ['Arboreto Forestal El Villar', 'naturaleza', 37.2415, -6.6545, 'Colección botánica única en Europa con árboles colosales.']
      ]
    ],
    [
      'huelva-marismas-odiel-calatilla-bacuta',
      'Marismas del Odiel: Sendero de la Calatilla y Salinas de Bacuta',
      'Costa de Huelva y Doñana', 'bici', 'Baja', true,
      'Junta de Andalucía · Reserva de la Biosfera',
      'Recorrido imprescindible por el Paraje Natural Marismas del Odiel, enlazando el Centro de Visitantes Anastasio Senra, las salinas activas y los observatorios de espátulas y flamencos.',
      'Uno de los mejores lugares de Europa para fotografiar flamencos y águilas pescadoras.',
      [[37.2215, -6.9685, 4], [37.2045, -6.9565, 3], [37.1865, -6.9445, 3], [37.2025, -6.9585, 4], [37.2215, -6.9685, 4]],
      [
        ['Centro de Visitantes Anastasio Senra', 'aves', 37.2215, -6.9685, 'Puerta de la Reserva de la Biosfera Marismas del Odiel.'],
        ['Observatorio Salinas de Bacuta', 'aves', 37.2045, -6.9565, 'Colonia de flamencos, espátulas y limícolas sobre las balsas salineras.']
      ]
    ],
    [
      'huelva-marismas-odiel-isla-saltes',
      'Marismas del Odiel: Isla de Saltés y Ciudad Almohade de Salthish',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Reserva de la Biosfera',
      'Ruta por la Isla de Saltés entre pinares, marismas y las excavaciones de la antigua ciudad portuaria islámica de Salthish (siglos X–XIII).',
      'Consultar acceso libre o visitas guiadas en el Centro Anastasio Senra.',
      [[37.2215, -6.9685, 4], [37.2345, -6.9525, 5], [37.2445, -6.9415, 6], [37.2335, -6.9545, 5], [37.2215, -6.9685, 4]],
      [
        ['Yacimiento Islámico de Saltés (Salthish)', 'historia', 37.2445, -6.9415, 'Antigua medina medieval portuaria en medio de la ría del Odiel.']
      ]
    ],
    [
      'huelva-dique-juan-carlos-i-espigon',
      'Espigón de Huelva y Dique Juan Carlos I (Bici / Paseo Marino)',
      'Costa de Huelva y Doñana', 'bici', 'Baja', true,
      'Reserva de la Biosfera Marismas del Odiel',
      'Largo recorrido marítimo completamente llano por el Dique Juan Carlos I adentrándose kilómetros en el Atlántico entre la Playa del Espigón y la ría.',
      'Espectacular brisa atlántica y avistamiento de aves marinas.',
      [[37.1865, -6.9445, 4], [37.1625, -6.9315, 4], [37.1385, -6.9185, 4], [37.1615, -6.9325, 4], [37.1865, -6.9445, 4]],
      [
        ['Playa Virgen del Espigón', 'playa', 37.1625, -6.9315, 'Playa natural dentro del Paraje Natural Marismas del Odiel.']
      ]
    ],
    [
      'huelva-capital-muelle-tinto-conquero',
      'Huelva Capital: Muelle del Tinto, Parque Moret y Cabezos del Conquero',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Huelva',
      'Paseo urbano-natural conectando el espectacular Muelle Embarcadero de mineral de Riotinto (1876), el Paseo de la Ría, el mirador del Conquero y el Parque Moret.',
      'El atardecer sobre el Muelle del Tinto es uno de los más fotografiados de Andalucía.',
      [[37.2495, -6.9585, 5], [37.2615, -6.9565, 22], [37.2725, -6.9525, 55], [37.2665, -6.9415, 45], [37.2495, -6.9585, 5]],
      [
        ['Muelle Embarcadero del Río Tinto (1876)', 'historia', 37.2495, -6.9585, 'Joya de la ingeniería británica del siglo XIX adentrándose en la ría.'],
        ['Mirador del Conquero y Santuario de la Cinta', 'mirador', 37.2725, -6.9525, 'Atalaya natural sobre las Marismas del Odiel.']
      ]
    ],
    [
      'huelva-estero-domingo-rubio-bici',
      'Carril Bici Huelva – Estero Domingo Rubio – La Rábida',
      'Costa de Huelva y Doñana', 'bici', 'Baja', true,
      'Diputación de Huelva',
      'Cómodo trazado ciclista bordeando el Paraje Natural Estero Domingo Rubio y la ría del Tinto hasta el Monumento a la Fe Descubridora y La Rábida.',
      'Totalmente llano y apto para toda la familia.',
      [[37.2465, -6.9515, 5], [37.2245, -6.9365, 6], [37.2075, -6.9255, 24], [37.2265, -6.9385, 6], [37.2465, -6.9515, 5]],
      [
        ['Paraje Natural Estero Domingo Rubio', 'aves', 37.2245, -6.9365, 'Humedal mareal con flamencos, garzas y calamones.']
      ]
    ],
    [
      'huelva-aljaraque-pinar-corrales-bellavista',
      'Aljaraque: Pinares de Bellavista y Marismas de Corrales',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Ayuntamiento de Aljaraque',
      'Recorrido forestal y marismeño desde el histórico pueblo minero de Corrales entre pinos piñoneros y miradores sobre el Odiel.',
      'Muy agradable en cualquier estación.',
      [[37.2585, -7.0185, 16], [37.2525, -7.0025, 12], [37.2445, -7.0155, 22], [37.2515, -7.0285, 18], [37.2585, -7.0185, 16]],
      [
        ['Teatro Cinema y Barrio Inglés de Corrales', 'historia', 37.2525, -7.0025, 'Patrimonio minero de la compañía de Tharsis junto a la ría del Odiel.']
      ]
    ],

    // =========================================================================
    // 4. COSTA OCCIDENTAL DE HUELVA: PUNTA UMBRÍA A AYAMONTE (20 rutas)
    // =========================================================================
    [
      'huelva-punta-umbria-enebrales-bota',
      'Paraje Natural Enebrales de Punta Umbría y Playa de la Bota',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Paraje Natural',
      'Precioso recorrido por pasarelas de madera atravesando uno de los pocos bosques litorales de enebro costero y sabina de Andalucía hasta la amplia Playa de la Bota.',
      'Ideal para observar camaleones y caminar junto a la orilla en bajamar.',
      [[37.1945, -6.9765, 8], [37.2035, -6.9945, 9], [37.2115, -7.0125, 6], [37.2025, -6.9925, 8], [37.1945, -6.9765, 8]],
      [
        ['Pasarela de Los Enebrales de Punta Umbría', 'naturaleza', 37.2035, -6.9945, 'Ecosistema dunar protegido con enebros centenarios, pinos y retamas.']
      ]
    ],
    [
      'huelva-punta-umbria-torre-almenara-ria',
      'Punta Umbría: Torre Almenara, Casas Inglesas y Paseo de la Ría',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Punta Umbría',
      'Paseo marítimo-histórico por la península de Punta Umbría uniendo la Torre Almenara (s. XVII), la Casa Museo de los Ingleses y la ría frente a las Marismas del Odiel.',
      'Muy agradable todo el año; se puede cruzar en la histórica Canoa hacia Huelva.',
      [[37.1815, -6.9665, 6], [37.1765, -6.9615, 5], [37.1855, -6.9595, 5], [37.1885, -6.9685, 7], [37.1815, -6.9665, 6]],
      [
        ['Torre Almenara de Punta Umbría (s. XVII)', 'historia', 37.1815, -6.9665, 'Torre defensiva costera declarada Bien de Interés Cultural.']
      ]
    ],
    [
      'huelva-el-portil-laguna-observatorio',
      'Reserva Natural Laguna de El Portil (Sendero Circular)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Reserva Natural',
      'Paseo ornitológico y forestal rodeando la Laguna costera de El Portil, humedal de aguas dulces entre dunas y pinares con observatorio de madera.',
      'Hogar de porrón europeo, focha común y galápago leproso.',
      [[37.2145, -7.0475, 12], [37.2185, -7.0415, 10], [37.2215, -7.0495, 11], [37.2175, -7.0555, 13], [37.2145, -7.0475, 12]],
      [
        ['Observatorio Laguna de El Portil', 'aves', 37.2185, -7.0415, 'Laguna peridunar protegida a pocos metros del océano Atlántico.']
      ]
    ],
    [
      'huelva-el-rompido-faro-pinares-cartaya',
      'El Rompido: Faros Históricos, Ría del Piedras y Pinares de Cartaya',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Cartaya · El Rompido',
      'Encantador recorrido combinando el paseo junto a las marismas del Río Piedras, los dos faros de El Rompido y los senderos sombreados del pinar de Cartaya.',
      'Desde la playa salen ferris cortos para cruzar a la Flecha virgen.',
      [[37.2175, -7.1255, 14], [37.2235, -7.1145, 22], [37.2295, -7.1295, 25], [37.2215, -7.1365, 10], [37.2175, -7.1255, 14]],
      [
        ['Faro Antiguo de El Rompido (1861)', 'mirador', 37.2175, -7.1255, 'Faro decimonónico mirando a la lengua arenosa de la Flecha.']
      ]
    ],
    [
      'huelva-flecha-nueva-umbria-lepe',
      'Paraje Natural Flecha de Nueva Umbría (Travesía Arenal Virgen)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Paraje Natural',
      'Una de las playas vírgenes más singulares de España: lengua de arena móvil de 12 km que crece cada año separando el Atlántico de la ría del Piedras, con el antiguo Real de la Almadraba.',
      'Llevar agua y gorra; sin sombras ni edificaciones en todo el arenal.',
      [[37.2065, -7.1885, 4], [37.2085, -7.1525, 4], [37.2115, -7.1165, 3], [37.2095, -7.1545, 4], [37.2065, -7.1885, 4]],
      [
        ['Real de la Almadraba de Nueva Umbría', 'historia', 37.2065, -7.1885, 'Antiguo poblado pesquero del atún del siglo XX junto a la pasarela.'],
        ['Punta de la Flecha de El Rompido', 'playa', 37.2115, -7.1165, 'Extremo móvil donde se unen el Atlántico y el estuario del Piedras.']
      ]
    ],
    [
      'huelva-el-terron-torre-catalan-lepe',
      'El Terrón, Torre del Catalán y Marismas del Piedras (Lepe)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Lepe',
      'Ruta panorámica desde el puerto pesquero de El Terrón bordeando las marismas del Piedras hasta la Torre del Catalán (s. XVI) con vistas a la Flecha de Nueva Umbría.',
      'Precioso contraste entre barcas pesqueras, pinares y torre almenara.',
      [[37.2245, -7.1755, 5], [37.2165, -7.1925, 22], [37.2125, -7.2065, 34], [37.2195, -7.1905, 18], [37.2245, -7.1755, 5]],
      [
        ['Torre del Catalán (s. XVI)', 'historia', 37.2125, -7.2065, 'Torre almenara restaurada sobre el cabezo frente al Atlántico.']
      ]
    ],
    [
      'huelva-la-antilla-islantilla-parque-camaleon',
      'La Antilla – Islantilla: Parque del Camaleón y Sendero Litoral',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Islantilla',
      'Paseo combinado de playa atlántica y miradores interiores a través del Parque del Camaleón y los pinares de Islantilla.',
      'Muy cómodo y familiar con excelentes miradores al mar.',
      [[37.2045, -7.2185, 5], [37.2065, -7.2365, 8], [37.2135, -7.2415, 32], [37.2115, -7.2245, 24], [37.2045, -7.2185, 5]],
      [
        ['Parque y Mirador del Camaleón (Islantilla)', 'mirador', 37.2135, -7.2415, 'Espacio verde elevado con vistas a toda la costa de Lepe e Isla Cristina.']
      ]
    ],
    [
      'huelva-isla-cristina-marismas-molino-pintado',
      'Marismas de Isla Cristina y Molino de Mareas El Pintado',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Junta de Andalucía · Paraje Natural',
      'Recorrido por las marismas y esteros de Isla Cristina visitando el Ecomuseo Molino Mareal de El Pintado (s. XVIII), ingenio hidráulico movido por las mareas.',
      'Imprescindible visitar el molino y contemplar los flamencos en las salinas.',
      [[37.2065, -7.3165, 4], [37.2145, -7.3285, 4], [37.2215, -7.3415, 5], [37.2135, -7.3265, 4], [37.2065, -7.3165, 4]],
      [
        ['Ecomuseo Molino de Mareas El Pintado (s. XVIII)', 'historia', 37.2215, -7.3415, 'Antiguo molino harinero mareal restaurado con centro de interpretación.']
      ]
    ],
    [
      'huelva-isla-cristina-ruta-camaleon-dunas',
      'Isla Cristina: Sendero del Camaleón y Dunas de la Casita Azul',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Ayuntamiento de Isla Cristina',
      'Agradable recorrido sobre pasarelas de madera entre pinares piñoneros, dunas móviles y las playas vírgenes de Isla Cristina hacia Islantilla.',
      'Muy recomendable al atardecer con vistas a la costa portuguesa.',
      [[37.1975, -7.3185, 6], [37.1995, -7.2985, 7], [37.2015, -7.2785, 6], [37.1985, -7.2995, 7], [37.1975, -7.3185, 6]],
      [
        ['Pinar y Playa de la Casita Azul', 'playa', 37.1995, -7.2985, 'Tramo dunar protegido con pasarelas y hábitat de camaleones.']
      ]
    ],
    [
      'huelva-via-verde-litoral-cartaya-ayamonte',
      'Vía Verde del Litoral (Cartaya – Lepe – Isla Cristina – Ayamonte)',
      'Costa de Huelva y Doñana', 'bici', 'Media', false,
      'Fundación Ferrocarriles Españoles · Vía Verde',
      'Antiguo trazado del ferrocarril Huelva-Ayamonte (38 km) cruzando pinares, naranjales y marismas hasta la desembocadura del Guadiana en la frontera con Portugal.',
      'Ideal para cicloturismo; conecta con el ferry de Ayamonte a Vila Real de Santo António.',
      [[37.2825, -7.1545, 25], [37.2565, -7.2045, 18], [37.2255, -7.2945, 12], [37.2135, -7.3585, 9], [37.2145, -7.4065, 8]],
      [
        ['Puente sobre las Marismas de Isla Cristina', 'mirador', 37.2255, -7.2945, 'Tramo elevado con vistas a salinas y colonias de aves.'],
        ['Antigua Estación de Ayamonte (Guadiana)', 'historia', 37.2145, -7.4065, 'Meta occidental junto al estuario fronterizo del Guadiana.']
      ]
    ],
    [
      'huelva-ayamonte-isla-canela-punta-moral',
      'Ayamonte: Isla Canela, Punta del Moral y Mausoleo Romano',
      'Costa de Huelva y Doñana', 'bici', 'Baja', true,
      'Turismo de Ayamonte',
      'Circuito costero y marismeño por Isla Canela enlazando la Torre de Canela (s. XVI), los extensos arenales atlánticos, el puerto de Punta del Moral y el mausoleo romano del siglo IV.',
      'Apto para bici o paseo llano; vistas directas a Monte Gordo y VRSA.',
      [[37.1855, -7.3725, 5], [37.1755, -7.3525, 4], [37.1815, -7.3385, 5], [37.1965, -7.3545, 4], [37.1855, -7.3725, 5]],
      [
        ['Torre de Isla Canela (s. XVI)', 'historia', 37.1965, -7.3545, 'Torre almenara restaurada junto a los esteros de Isla Canela.'],
        ['Mausoleo Romano de Punta del Moral (s. IV)', 'historia', 37.1815, -7.3385, 'Sepulcro romano de época tardía junto a la barra de Carreras.']
      ]
    ],
    [
      'huelva-ayamonte-barrio-villa-guadiana',
      'Ayamonte: Barrio de la Villa, Mirador del Parador y Puerto del Guadiana',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Ayamonte',
      'Paseo patrimonial por la ciudad fronteriza subiendo a las ruinas del Castillo y Parador (vistas sobre el Guadiana y Castro Marim) y descendiendo al embarcadero del transbordador a Portugal.',
      'Cruzar en el ferry histórico hacia Vila Real de Santo António completa la jornada.',
      [[37.2135, -7.4085, 6], [37.2195, -7.4065, 58], [37.2245, -7.4095, 62], [37.2165, -7.4105, 18], [37.2135, -7.4085, 6]],
      [
        ['Mirador del Parador de Ayamonte', 'mirador', 37.2245, -7.4095, 'Panorámica espectacular sobre la desembocadura del Guadiana y el Algarve.'],
        ['Embarcadero del Transbordador España-Portugal', 'fuente', 37.2135, -7.4085, 'Ferry peatonal y para bicicletas hacia Vila Real de Santo António.']
      ]
    ],
    [
      'huelva-gibraleon-rio-odiel-puente',
      'Gibraleón: Castillo, Ribera del Río Odiel y Vía Verde',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Ayuntamiento de Gibraleón',
      'Paseo fluvial por la vega del Odiel uniendo los restos del Alcázar de Gibraleón, el antiguo puente y el inicio de la Vía Verde del Litoral.',
      'Muy agradable en otoño y primavera.',
      [[37.3745, -6.9685, 26], [37.3795, -6.9765, 14], [37.3865, -6.9695, 18], [37.3815, -6.9615, 24], [37.3745, -6.9685, 26]],
      [
        ['Alcázar y Puente sobre el Río Odiel', 'historia', 37.3795, -6.9765, 'Paso histórico sobre el río antes de su entrada en las marismas.']
      ]
    ],
    [
      'huelva-cartaya-castillo-embalse-piedras',
      'Cartaya: Castillo de los Zúñiga y Embalse del Piedras',
      'Costa de Huelva y Doñana', 'bici', 'Baja', true,
      'Ayuntamiento de Cartaya',
      'Ruta de pinares desde el castillo medieval de los Zúñiga en Cartaya hasta los miradores del Embalse del Piedras.',
      'Pistas forestales anchas con mucha sombra de pino piñonero.',
      [[37.2825, -7.1545, 26], [37.3145, -7.1625, 48], [37.3425, -7.1725, 62], [37.3125, -7.1585, 45], [37.2825, -7.1545, 26]],
      [
        ['Castillo Fortaleza de los Zúñiga (s. XV)', 'historia', 37.2825, -7.1545, 'Recinto fortificado medieval visitable en el centro de Cartaya.']
      ]
    ],
    [
      'huelva-lepe-ermita-bella-cabezo',
      'Lepe: Ermita de Nuestra Señora de la Bella y Marismas',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Lepe',
      'Camino romero tradicional entre naranjales y pinar desde Lepe hasta el recinto de la Bella junto a las marismas del Piedras.',
      'Fácil y llano; magníficas vistas sobre la ría desde el cabezo.',
      [[37.2545, -7.2025, 18], [37.2415, -7.1925, 24], [37.2295, -7.1845, 32], [37.2425, -7.1955, 22], [37.2545, -7.2025, 18]],
      [
        ['Ermita de la Bella (Lepe)', 'historia', 37.2295, -7.1845, 'Santuario romero rodeado de pinares frente al puerto de El Terrón.']
      ]
    ],
    [
      'huelva-pozo-camino-salinas-duque',
      'Pozo del Camino y Salinas del Duque (Isla Cristina)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Paraje Natural Marismas de Isla Cristina',
      'Tranquilo recorrido marismeño entre caños y salinas artesanales tradicionales donde se recoge flor de sal y abundan avocetas y flamencos.',
      'Mejor al amanecer o atardecer para fotografía de reflejos.',
      [[37.2165, -7.3385, 6], [37.2245, -7.3525, 4], [37.2185, -7.3625, 4], [37.2125, -7.3485, 5], [37.2165, -7.3385, 6]],
      [
        ['Salinas Artesanales del Duque', 'aves', 37.2245, -7.3525, 'Salinas tradicionales activas en el corazón de la marisma.']
      ]
    ],
    [
      'huelva-eurovelo1-ayamonte-rompido',
      'EuroVelo 1 Costa Atlántica (Ayamonte – Isla Cristina – El Rompido)',
      'Costa de Huelva y Doñana', 'bici', 'Media', false,
      'EuroVelo 1 · Ruta Atlántica',
      'Etapa cicloturista de la gran ruta europea EuroVelo 1 recorriendo toda la Costa Occidental de Huelva desde la frontera del Guadiana hasta El Rompido.',
      'Enlaza por el oeste con la Ecovia do Litoral del Algarve portugués.',
      [[37.2135, -7.4085, 8], [37.2065, -7.3165, 6], [37.2055, -7.2265, 8], [37.2175, -7.1255, 14]],
      [
        ['Conexión EuroVelo 1 en Ayamonte', 'mirador', 37.2135, -7.4085, 'Puerta española de la ruta ciclista atlántica procedente de Portugal.']
      ]
    ],
    [
      'huelva-punta-moral-esteros-carreras',
      'Punta del Moral y Esteros de la Barra de Carreras',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Turismo de Ayamonte',
      'Paseo relajado bordeando el puerto deportivo de Punta del Moral, la barra arenosa de Carreras y las marismas frente a Isla Cristina.',
      'Espectacular para ver entrar los barcos pesqueros por la tarde.',
      [[37.1815, -7.3385, 4], [37.1895, -7.3325, 4], [37.1965, -7.3415, 5], [37.1885, -7.3465, 4], [37.1815, -7.3385, 4]],
      [
        ['Puerto y Marismas de Punta del Moral', 'playa', 37.1815, -7.3385, 'Barrio marinero tradicional rodeado de playas y caños mareales.']
      ]
    ],
    [
      'huelva-cartaya-laguna-tariquejo-malpica',
      'Pinar de Malpica y Laguna de Tariquejo (Cartaya)',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Ayuntamiento de Cartaya',
      'Circuito forestal sombreado por el extenso campo común de pinares de Cartaya visitando la laguna de Tariquejo y antiguos chozos forestales.',
      'Sombra abundante y caminos arenosos suaves.',
      [[37.2565, -7.1365, 32], [37.2485, -7.1225, 28], [37.2415, -7.1355, 25], [37.2495, -7.1475, 30], [37.2565, -7.1365, 32]],
      [
        ['Laguna Forestal de Tariquejo', 'naturaleza', 37.2415, -7.1355, 'Charca natural rodeada de pinos piñoneros y matorral mediterráneo.']
      ]
    ],
    [
      'huelva-san-juan-puerto-marismas-tinto',
      'San Juan del Puerto: Marismas del Tinto y Muelle Histórico',
      'Costa de Huelva y Doñana', 'senderismo', 'Baja', true,
      'Ayuntamiento de San Juan del Puerto',
      'Paseo junto a los antiguos muelles del Tinto y las marismas mareales donde arranca la Vía Verde de los Molinos del Agua.',
      'Excelente atardecer sobre las aguas rojizas del estuario.',
      [[37.3145, -6.8395, 12], [37.3065, -6.8345, 6], [37.2995, -6.8435, 5], [37.3085, -6.8485, 8], [37.3145, -6.8395, 12]],
      [
        ['Muelle Histórico del Tinto (San Juan)', 'historia', 37.3065, -6.8345, 'Antiguo embarcadero fluvial rodeado de marismas y esteros.']
      ]
    ],

    // =========================================================================
    // 5. PORTUGAL · ALGARVE ORIENTAL HASTA TAVIRA Y RÍA FORMOSA (24 rutas)
    // =========================================================================
    [
      'pt-vrsa-ponta-areia-mata-dunas',
      'Vila Real de Santo António: Ponta da Areia, Farol y Mata das Dunas',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Turismo do Algarve · VRSA',
      'Desde la plaza pombalina de VRSA (frente a Ayamonte), paseo por el estuario del Guadiana hasta el espigón de Ponta da Areia y regreso sombreado por la Mata Nacional das Dunas Litorais.',
      'Accesible a pie directamente bajando del ferry de Ayamonte.',
      [[37.1935, -7.4135, 5], [37.1765, -7.4055, 4], [37.1735, -7.4245, 6], [37.1855, -7.4285, 9], [37.1935, -7.4135, 5]],
      [
        ['Farol de VRSA y Ponta da Areia', 'mirador', 37.1765, -7.4055, 'Desembocadura del río Guadiana mirando a Isla Canela (España).'],
        ['Mata Nacional das Dunas Litorais', 'naturaleza', 37.1855, -7.4285, 'Extenso pinar litoral que protege las dunas hasta Monte Gordo.']
      ]
    ],
    [
      'pt-castro-marim-sapal-salinas',
      'Reserva Natural do Sapal de Castro Marim e VRSA (Salinas y Flamencos)',
      'Portugal · Algarve y Tavira', 'bici', 'Baja', true,
      'ICNF Portugal · Reserva Natural',
      'Primera reserva natural creada en Portugal (1975): recorrido llano entre salinas blancas artesanales, esteros del Guadiana y observatorios de flamencos, cigüeñuelas y espátulas.',
      'Visitar las salinas activas donde se produce la famosa Flor de Sal de Castro Marim.',
      [[37.2165, -7.4425, 6], [37.2065, -7.4315, 3], [37.2015, -7.4485, 3], [37.2115, -7.4565, 5], [37.2165, -7.4425, 6]],
      [
        ['Centro de Interpretação do Sapal', 'aves', 37.2165, -7.4425, 'Observatorios sobre las salinas y marismas del Bajo Guadiana.']
      ]
    ],
    [
      'pt-castro-marim-castelo-forte-sebastiao',
      'Castro Marim: Castelo Medieval, Forte de São Sebastião y Salinas',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Município de Castro Marim',
      'Paseo monumental uniendo las dos colinas fortificadas de Castro Marim: el castillo medieval sede de la Orden de Cristo y el Fuerte abaluartado del siglo XVII con panorámicas a Ayamonte.',
      'Vistas inmejorables de los dos países separados por el Guadiana.',
      [[37.2185, -7.4425, 38], [37.2145, -7.4465, 42], [37.2115, -7.4385, 14], [37.2165, -7.4365, 22], [37.2185, -7.4425, 38]],
      [
        ['Castelo de Castro Marim (s. XIII)', 'historia', 37.2185, -7.4425, 'Fortaleza medieval templaria y de la Orden de Cristo con museo interior.'],
        ['Forte de São Sebastião (s. XVII)', 'historia', 37.2145, -7.4465, 'Baluarte estrellado de la Guerra de Restauración frente a España.']
      ]
    ],
    [
      'pt-monte-gordo-altura-praia-verde',
      'Caminata Costera Monte Gordo – Praia Verde – Altura',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Turismo do Algarve',
      'Agradable recorrido costero uniendo las playas de arenas doradas y pasarelas de Monte Gordo, Cabeço, Praia Verde y Altura con regreso entre pinos.',
      'Ideal en bajamar por la orilla firme o por los pinares sombreados.',
      [[37.1775, -7.4515, 5], [37.1745, -7.4795, 6], [37.1725, -7.5025, 7], [37.1775, -7.4825, 12], [37.1775, -7.4515, 5]],
      [
        ['Pinar y Mirador de Praia Verde', 'playa', 37.1745, -7.4795, 'Playa rodeada de bosque de pinos piñoneros junto al mar.']
      ]
    ],
    [
      'pt-manta-rota-cacela-velha-fabrica',
      'Manta Rota – Cacela Velha y Praia da Fábrica (Ría Formosa)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Parque Natural da Ria Formosa',
      'Una de las estampas más bellas de todo Portugal: desde Manta Rota hasta la aldea blanca amurallada de Cacela Velha mirando a los bancos de arena turquesa de la Ría Formosa.',
      'En marea baja se puede cruzar a pie hacia la isla-barrera de Praia da Fábrica.',
      [[37.1655, -7.5215, 6], [37.1615, -7.5345, 9], [37.1575, -7.5465, 18], [37.1615, -7.5335, 10], [37.1655, -7.5215, 6]],
      [
        ['Fortaleza e Igreja de Cacela Velha', 'mirador', 37.1575, -7.5465, 'Balcón encalado del siglo XVIII sobre el extremo oriental de la Ría Formosa.'],
        ['Lagoa y Praia da Fábrica', 'playa', 37.1545, -7.5515, 'Aguas cristalinas y bancos de arena cambiantes con las mareas.']
      ]
    ],
    [
      'pt-cabanas-tavira-forte-sao-joao',
      'Cabanas de Tavira: Paseo Ría Formosa y Forte de São João da Barra',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Município de Tavira · Ria Formosa',
      'Recorrido litoral desde el paseo de madera de Cabanas de Tavira hasta la histórica fortaleza estrellada de São João da Barra frente a la isla de Cabanas.',
      'Excelente zona para ver barcos de pesca artesanal y mariscadores en bajamar.',
      [[37.1345, -7.5995, 5], [37.1415, -7.5865, 6], [37.1475, -7.5745, 9], [37.1405, -7.5885, 6], [37.1345, -7.5995, 5]],
      [
        ['Forte de São João da Barra (s. XVII)', 'historia', 37.1475, -7.5745, 'Fuerte costero abaluartado protegiendo la antigua barra de Tavira.']
      ]
    ],
    [
      'pt-tavira-monumental-ponte-castelo-salinas',
      'Tavira Monumental: Ponte Romana, Castelo y Salinas de Tavira',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Turismo de Tavira',
      'Paseo imprescindible por la ciudad más monumental del Algarve oriental: Puente Romano sobre el río Gilão, Castelo de Tavira con su jardín, iglesias y salida a las salinas blancas.',
      'Subir a las murallas del castillo para ver los típicos tejados «de tesouro» de Tavira.',
      [[37.1265, -7.6495, 8], [37.1252, -7.6515, 28], [37.1195, -7.6415, 4], [37.1145, -7.6345, 3], [37.1225, -7.6435, 5], [37.1265, -7.6495, 8]],
      [
        ['Ponte Romana y Castelo de Tavira', 'historia', 37.1265, -7.6495, 'Puente de siete arcos sobre el río Gilão y castillo medieval con jardines.'],
        ['Salinas Tradicionais de Tavira', 'aves', 37.1145, -7.6345, 'Extensas salinas activas frecuentadas por flamencos y cigüeñuelas.']
      ]
    ],
    [
      'pt-santa-luzia-barril-cemiterio-ancoras',
      'Santa Luzia – Pedras d’El Rei – Praia do Barril (Cemitério das Âncoras)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Parque Natural da Ria Formosa',
      'Famoso recorrido desde el pueblo pulpero de Santa Luzia cruzando la Ría Formosa por el puente peatonal de Pedras d’El Rei hasta la Praia do Barril y su icónico Cementerio de Anclas de la almadraba.',
      'Se puede regresar en el pintoresco tren turístico sobre la marisma.',
      [[37.1015, -7.6615, 5], [37.0955, -7.6745, 5], [37.0875, -7.6695, 4], [37.0945, -7.6725, 5], [37.1015, -7.6615, 5]],
      [
        ['Cemitério das Âncoras (Praia do Barril)', 'historia', 37.0875, -7.6695, 'Más de 200 anclas oxidadas clavadas en la duna en homenaje a la pesca del atún.']
      ]
    ],
    [
      'pt-ilha-de-tavira-travesia-barril',
      'Ilha de Tavira: Travesía Virgen Praia de Tavira – Praia do Barril',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', false,
      'Parque Natural da Ria Formosa',
      'Caminata atlántica de 4 km por la orilla virgen de la Ilha de Tavira conectando el muelle de Quatro Águas con las dunas de la Praia do Barril.',
      'Acceso en barco desde Quatro Águas (Tavira) y regreso andando por Santa Luzia.',
      [[37.1075, -7.6245, 3], [37.0995, -7.6425, 3], [37.0925, -7.6565, 4], [37.0875, -7.6695, 4]],
      [
        ['Praia da Ilha de Tavira', 'playa', 37.1075, -7.6245, 'Isla barrera de arena blanca dentro del Parque Natural da Ria Formosa.']
      ]
    ],
    [
      'pt-tavira-pego-do-inferno-cascata',
      'Tavira: Pego do Inferno y Cascata de Santo Estêvão (Río Asseca)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Município de Tavira',
      'Sendero por el Barrocal algarvío entre algarrobos, olivos y naranjales hasta la laguna esmeralda y cascada travertínica de Pego do Inferno.',
      'Respetar siempre las señales locales de acceso y conservación del paraje.',
      [[37.1525, -7.6945, 78], [37.1575, -7.6985, 62], [37.1615, -7.7025, 54], [37.1565, -7.6965, 68], [37.1525, -7.6945, 78]],
      [
        ['Cascata y Lagoa Pego do Inferno', 'naturaleza', 37.1615, -7.7025, 'Salto de agua sobre roca calcárea formando una poza verde turquesa.']
      ]
    ],
    [
      'pt-tavira-mata-nacional-conceicao',
      'Mata Nacional da Conceição de Tavira (Alcornocal y Fauna)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'ICNF Portugal · Mata Nacional',
      'Circuito forestal sombreado por el parque forestal de Conceição de Tavira, entre pinos, alcornoques, alcorques y cercados de gamos y ciervos.',
      'Muy bien señalizado con áreas de merendero.',
      [[37.1665, -7.5965, 65], [37.1745, -7.6025, 95], [37.1815, -7.5945, 118], [37.1735, -7.5885, 86], [37.1665, -7.5965, 65]],
      [
        ['Parque Florestal da Conceição de Tavira', 'naturaleza', 37.1745, -7.6025, 'Bosque mediterráneo protegido a pocos minutos de Cabanas y Tavira.']
      ]
    ],
    [
      'pt-cachopo-serra-caldeirao-pr1',
      'PR1 TVR Cachopo: Caminhos da Serra do Caldeirão (Tavira)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Media', true,
      'Município de Tavira · PR1 TVR',
      'Inmersión en el Algarve profundo y montañoso: aldeas de piedra de esquisto, molinos de viento tradicionales y bosques de alcornoques y madroños en Cachopo.',
      'Probar el famoso medronho artesanal de la Serra do Caldeirão.',
      [[37.3335, -7.8165, 295], [37.3425, -7.8045, 365], [37.3515, -7.8185, 425], [37.3415, -7.8265, 345], [37.3335, -7.8165, 295]],
      [
        ['Aldea de Esquisto de Cachopo', 'historia', 37.3335, -7.8165, 'Arquitectura rural tradicional en el corazón de la Serra do Caldeirão.']
      ]
    ],
    [
      'pt-ecovia-litoral-vrsa-tavira',
      'Ecovia do Litoral (EuroVelo 1): VRSA – Monte Gordo – Cacela – Tavira',
      'Portugal · Algarve y Tavira', 'bici', 'Baja', false,
      'EuroVelo 1 · Ecovia do Algarve',
      'Espectacular etapa cicloturista de 29 km enlazando Vila Real de Santo António con Tavira por pinares, caminos rurales costeros, Cacela Velha y la Ría Formosa.',
      'Prácticamente llana; se puede regresar en tren regional (CP) con la bici hasta VRSA.',
      [[37.1935, -7.4135, 5], [37.1775, -7.4515, 6], [37.1655, -7.5215, 8], [37.1575, -7.5465, 16], [37.1345, -7.5995, 6], [37.1265, -7.6495, 8]],
      [
        ['Miradouro de Cacela Velha (Ecovia)', 'mirador', 37.1575, -7.5465, 'Parada panorámica estrella a mitad de la etapa ciclista.']
      ]
    ],
    [
      'pt-odeleite-barragem-dragao-azul',
      'Barragem de Odeleite (Río del Dragón Azul · Castro Marim)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Media', true,
      'Município de Castro Marim',
      'Sendero serrano bordeando el célebre embalse de Odeleite, cuya forma sinuosa vista desde las colinas recuerda a un dragón azul rodeado de almendros y jaras.',
      'Precioso en enero-febrero cuando florecen todos los almendros.',
      [[37.3325, -7.4865, 48], [37.3265, -7.5045, 95], [37.3215, -7.5225, 138], [37.3295, -7.5065, 88], [37.3325, -7.4865, 48]],
      [
        ['Miradouro da Barragem de Odeleite', 'mirador', 37.3215, -7.5225, 'Vista aérea sobre los meandros del «Río del Dragón Azul».']
      ]
    ],
    [
      'pt-foz-de-odeleite-guadiana',
      'Foz de Odeleite y Ribera del Guadiana (Castro Marim)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Grande Rota do Guadiana · GR15',
      'Tranquila caminata desde la pintoresca aldea ribereña de Foz de Odeleite siguiendo el cauce del Guadiana frente a las tierras de El Andévalo.',
      'Muy agradable para pasear junto al río y ver embarcaciones de vela.',
      [[37.3495, -7.4485, 12], [37.3625, -7.4465, 28], [37.3745, -7.4515, 42], [37.3615, -7.4525, 24], [37.3495, -7.4485, 12]],
      [
        ['Aldea Fluvial de Foz de Odeleite', 'historia', 37.3495, -7.4485, 'Encantador caserío blanco en la confluencia de la ribera con el Guadiana.']
      ]
    ],
    [
      'pt-azinhal-cerro-enho-castro-marim',
      'Azinhal y Miradouro del Cerro do Enho (Castro Marim)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Município de Castro Marim',
      'Ruta por colinas de almendros, higueras y algarrobos desde Azinhal coronando amplios miradores hacia el Puente Internacional del Guadiana y la costa de Huelva.',
      'Parada en el Centro Multiusos de Azinhal y queserías locales.',
      [[37.2835, -7.4655, 85], [37.2915, -7.4795, 145], [37.2985, -7.4685, 178], [37.2895, -7.4585, 122], [37.2835, -7.4655, 85]],
      [
        ['Miradouro do Cerro do Enho', 'mirador', 37.2985, -7.4685, 'Panorámica del Baixo Guadiana y la desembocadura entre España y Portugal.']
      ]
    ],
    [
      'pt-junqueira-sapal-molino-marea',
      'Junqueira – Salinas y Moinho de Maré (Castro Marim)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Reserva Natural do Sapal',
      'Paseo llano entre la aldea blanca de Junqueira y las marismas del Sapal observando salinas, norias antiguas y bandadas de flamencos.',
      'Recorrido muy fotogénico a primera hora de la mañana.',
      [[37.2425, -7.4585, 14], [37.2345, -7.4465, 6], [37.2265, -7.4545, 5], [37.2355, -7.4635, 10], [37.2425, -7.4585, 14]],
      [
        ['Marismas del Norte del Sapal', 'aves', 37.2345, -7.4465, 'Zona tranquila de nidificación y reposo de avifauna acuática.']
      ]
    ],
    [
      'pt-santa-catarina-fonte-bispo-barrocal',
      'Santa Catarina da Fonte do Bispo: Ruta del Barrocal y Norias (Tavira)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Município de Tavira',
      'Encantador paseo por el Barrocal interior de Tavira entre hornos tradicionales de ladrillo artesano, norias de agua y olivares milenarios.',
      'Famoso por sus tejas y baldosas artesanales de barro cocido.',
      [[37.1555, -7.7885, 125], [37.1645, -7.7785, 165], [37.1715, -7.7915, 195], [37.1625, -7.7985, 152], [37.1555, -7.7885, 125]],
      [
        ['Hornos Artesanales del Barrocal', 'historia', 37.1555, -7.7885, 'Tradición alfarera centenaria en el interior de Tavira.']
      ]
    ],
    [
      'pt-tavira-fonte-da-zorra-barrocal',
      'Tavira: Percurso da Fonte da Zorra y Montes del Barrocal',
      'Portugal · Algarve y Tavira', 'senderismo', 'Media', true,
      'Município de Tavira · PR',
      'Subida suave al norte de Tavira entre algarrobos, muros de piedra seca y fuentes antiguas con vistas panorámicas a la ciudad y la Ría Formosa.',
      'Agradable todo el invierno y la primavera.',
      [[37.1455, -7.6585, 55], [37.1565, -7.6665, 125], [37.1665, -7.6545, 175], [37.1545, -7.6485, 105], [37.1455, -7.6585, 55]],
      [
        ['Miradouro do Barrocal sobre Tavira', 'mirador', 37.1665, -7.6545, 'Vista abierta sobre el río Gilão y las islas de la Ría Formosa.']
      ]
    ],
    [
      'pt-luz-tavira-torre-aires-ria',
      'Luz de Tavira: Torre de Aires (Balsa Romana) y Ría Formosa',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Parque Natural da Ria Formosa',
      'Paseo arqueológico y litoral desde Luz de Tavira hasta la Torre de Aires y los vestigios de la gran ciudad portuaria romana de Balsa junto a la Ría Formosa.',
      'Llano y muy tranquilo, entre salinas, higueras y marisma.',
      [[37.0915, -7.7045, 14], [37.0845, -7.6945, 8], [37.0785, -7.6885, 5], [37.0855, -7.6985, 9], [37.0915, -7.7045, 14]],
      [
        ['Torre de Aires y Ciudad Romana de Balsa', 'historia', 37.0785, -7.6885, 'Antiguo puerto romano de gran importancia comercial en la Ría Formosa.']
      ]
    ],
    [
      'pt-santa-rita-cacela-velha-naranjales',
      'Santa Rita – Cacela Velha (Caminos de Naranjales y Barrocal)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Município de Vila Real de Santo António',
      'Encantador circuito rural enlazando la aldea de Santa Rita con la costa histórica de Cacela Velha entre huertas de cítricos y almendros.',
      'Aroma de azahar impresionante en primavera.',
      [[37.1815, -7.5425, 45], [37.1695, -7.5445, 26], [37.1575, -7.5465, 18], [37.1715, -7.5375, 32], [37.1815, -7.5425, 45]],
      [
        ['Centro de Investigação de Cacela (Santa Rita)', 'historia', 37.1815, -7.5425, 'Antigua escuela rural dedicada al patrimonio natural del Sotavento.']
      ]
    ],
    [
      'pt-tavira-santo-estevao-cerro-cabeca',
      'Santo Estêvão y Mirador de los Algarrobos (Tavira)',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Município de Tavira',
      'Paseo tranquilo en torno a la iglesia blanca de Santo Estêvão por caminos empedrados y huertas del barrocal algarvío.',
      'Cerca del paraje de Pego do Inferno.',
      [[37.1275, -7.7145, 65], [37.1355, -7.7225, 108], [37.1415, -7.7115, 132], [37.1335, -7.7045, 92], [37.1275, -7.7145, 65]],
      [
        ['Igreja de Santo Estêvão', 'historia', 37.1275, -7.7145, 'Templo algarvío tradicional con vistas al océano.']
      ]
    ],
    [
      'pt-tavira-salinas-quatro-aguas-observatorio',
      'Tavira: Ruta Ornitológica Quatro Águas y Barra de Tavira',
      'Portugal · Algarve y Tavira', 'senderismo', 'Baja', true,
      'Parque Natural da Ria Formosa',
      'Paseo llano ideal para fotografía de aves rodeando las salinas entre el puente de Tavira y el embarcadero de Quatro Águas.',
      'Avistamiento garantizado de flamencos, avocetas y charrancitos.',
      [[37.1235, -7.6445, 4], [37.1185, -7.6325, 3], [37.1135, -7.6245, 3], [37.1195, -7.6355, 4], [37.1235, -7.6445, 4]],
      [
        ['Muelle de Quatro Águas (Ría Formosa)', 'aves', 37.1135, -7.6245, 'Confluencia de canales mareales y salida de ferris a la Ilha de Tavira.']
      ]
    ],
    [
      'pt-castro-marim-ponte-internacional-guadiana',
      'Sendero del Puente Internacional del Guadiana (Castro Marim)',
      'Portugal · Algarve y Tavira', 'bici', 'Baja', true,
      'Baixo Guadiana · EuroVelo 1',
      'Ruta panorámica entre marismas y colinas contemplando la esbelta silueta atirantada del Puente Internacional del Guadiana que une Portugal y Huelva.',
      'Excelente para combinar con la Reserva do Sapal.',
      [[37.2185, -7.4425, 22], [37.2325, -7.4285, 16], [37.2485, -7.4245, 24], [37.2345, -7.4345, 18], [37.2185, -7.4425, 22]],
      [
        ['Miradouro da Ponte Internacional do Guadiana', 'mirador', 37.2485, -7.4245, 'Vistas directas del gran puente atirantado entre Ayamonte y Castro Marim.']
      ]
    ],

    // =========================================================================
    // 6. PORTUGAL · MARGEN DEL GUADIANA FRENTE AL ANDÉVALO Y ALENTEJO (22 rutas)
    // =========================================================================
    [
      'pt-alcoutim-castelo-praia-fluvial',
      'Alcoutim: Castelo Medieval, Praia Fluvial y Miradouro de Sanlúcar',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Município de Alcoutim',
      'Paseo encantador por el pueblo blanco de Alcoutim —justo enfrente de Sanlúcar de Guadiana— visitando su Castillo del siglo XIV, la playa fluvial del Pego Fundo y el Castelo Velho.',
      'Puedes cruzar en barco desde Sanlúcar de Guadiana (Huelva) en 5 minutos.',
      [[37.4715, -7.4725, 18], [37.4728, -7.4735, 42], [37.4665, -7.4795, 25], [37.4815, -7.4745, 78], [37.4715, -7.4725, 18]],
      [
        ['Castelo de Alcoutim (s. XIV)', 'historia', 37.4728, -7.4735, 'Fortaleza fronteriza frente a España con museo arqueológico y juegos de tablero islámicos.'],
        ['Praia Fluvial do Pego Fundo', 'playa', 37.4665, -7.4795, 'Playa de agua dulce junto a la ribera de Cadavais en Alcoutim.']
      ]
    ],
    [
      'pt-alcoutim-pr1-encantos-cadavais',
      'PR1 ACT: Os Encantos de Alcoutim (Ribeira de Cadavais y Guadiana)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Media', true,
      'Município de Alcoutim · PR1 ACT',
      'Ruta oficial señalizada recorriendo colinas de jaras, almendros y la ribera de Cadavais con espectaculares miradores sobre el valle del Guadiana y el Andévalo onubense.',
      'Precioso recorrido circular de ~12 km saliendo del centro de Alcoutim.',
      [[37.4715, -7.4725, 18], [37.4645, -7.4895, 115], [37.4565, -7.5025, 185], [37.4735, -7.4985, 145], [37.4715, -7.4725, 18]],
      [
        ['Miradouro do Vale do Guadiana (PR1)', 'mirador', 37.4565, -7.5025, 'Vistas sobre el cañón fluvial y las lomas españolas de El Andévalo.']
      ]
    ],
    [
      'pt-alcoutim-pr2-descida-guadiana',
      'PR2 ACT: Descida do Guadiana (Alcoutim – Guerreiros do Rio – Laranjeiras)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', false,
      'Município de Alcoutim · PR2 ACT',
      'Uno de los paseos ribereños más bellos del sur ibérico, caminando pegado al Guadiana entre naranjales, aldeas blancas y la villa romana de Montinho das Laranjeiras.',
      'Parada imprescindible en el Museo del Río en Guerreiros do Rio.',
      [[37.4715, -7.4725, 18], [37.4345, -7.4545, 16], [37.4055, -7.4485, 14], [37.3865, -7.4525, 12]],
      [
        ['Museu do Rio (Guerreiros do Rio)', 'historia', 37.4055, -7.4485, 'Pequeño museo etnográfico dedicado a la navegación y pesca tradicional del Guadiana.'],
        ['Villa Romana de Montinho das Laranjeiras', 'historia', 37.3865, -7.4525, 'Ruinas romanas y visigodas a orillas del río Guadiana.']
      ]
    ],
    [
      'pt-alcoutim-pr3-vaqueiros-agua',
      'PR3 ACT: Caminhos da Água (Vaqueiros – Serra de Alcoutim)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Media', true,
      'Município de Alcoutim · PR3 ACT',
      'Sendero serrano interior en Vaqueiros recorriendo fuentes antiguas, norias, molinos y montes cubiertos de estepa y encinas.',
      'Auténtico paisaje rural del interior algarvío.',
      [[37.3845, -7.7285, 225], [37.3925, -7.7165, 285], [37.3995, -7.7315, 315], [37.3915, -7.7415, 265], [37.3845, -7.7285, 225]],
      [
        ['Aldea Serrana de Vaqueiros', 'historia', 37.3845, -7.7285, 'Pueblo blanco tradicional rodeado de colinas de jaras y alcornoques.']
      ]
    ],
    [
      'pt-alcoutim-pr4-martim-longo',
      'PR4 ACT: Em Busca da Serra (Martim Longo – Alcoutim)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Município de Alcoutim · PR4 ACT',
      'Ruta circular por las tierras altas de Martim Longo entre dehesas, olivares y miradores hacia el Baixo Alentejo.',
      'Ideal para caminar en primavera y otoño.',
      [[37.4385, -7.7685, 305], [37.4465, -7.7565, 345], [37.4525, -7.7715, 362], [37.4445, -7.7795, 325], [37.4385, -7.7685, 305]],
      [
        ['Igreja Matriz de Martim Longo', 'historia', 37.4385, -7.7685, 'Templo manuelino del siglo XVI en el interior de Alcoutim.']
      ]
    ],
    [
      'pt-alcoutim-menires-lavajo-pereiro',
      'Pereiro – Giões y Menires do Lavajo (Alcoutim)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Município de Alcoutim · Patrimonio Megalítico',
      'Itinerario arqueológico por las colinas entre Pereiro y Afonso Vicente visitando los menhires neolíticos decorados de Lavajo.',
      'Lugar solitario y mágico con vistas a la sierra.',
      [[37.4485, -7.5885, 245], [37.4565, -7.5745, 275], [37.4635, -7.5855, 292], [37.4545, -7.5965, 262], [37.4485, -7.5885, 245]],
      [
        ['Menires Neolíticos do Lavajo', 'historia', 37.4635, -7.5855, 'Monolitos prehistóricos erguidos hace más de 5.000 años.']
      ]
    ],
    [
      'pt-gr15-grande-rota-guadiana-alcoutim-vrsa',
      'GR15 Grande Rota do Guadiana: Alcoutim – Odeleite – VRSA (BTT)',
      'Portugal · Guadiana y Alentejo', 'bici', 'Alta', false,
      'GR15 · Grande Rota do Guadiana',
      'Travesía integral de 65 km de la célebre GR15 recorriendo toda la ribera portuguesa del Guadiana desde Alcoutim hasta el Atlántico en Vila Real de Santo António.',
      'Señalización roja y blanca en todo el trazado; perfecta en 1 etapa BTT o 3 a pie.',
      [[37.4715, -7.4725, 18], [37.4055, -7.4485, 16], [37.3495, -7.4485, 14], [37.2835, -7.4655, 82], [37.2185, -7.4425, 22], [37.1935, -7.4135, 5]],
      [
        ['Etapa Fluvial GR15 en Foz de Odeleite', 'mirador', 37.3495, -7.4485, 'Espectacular paso intermedio mirando a la orilla española de Huelva.']
      ]
    ],
    [
      'pt-mertola-castelo-mesquita-guadiana',
      'Mértola Vila Museu: Castelo, Mesquita y Orilla del Guadiana',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Parque Natural do Vale do Guadiana · Mértola',
      'Imprescindible recorrido por la «Vila Museu» islámica de Mértola: el Castillo medieval, la antigua Mezquita almohade (hoy iglesia), la Torre do Rio y el sendero junto al Guadiana.',
      'Mértola es uno de los pueblos más fascinantes del sur de Portugal, a 35 min de Paymogo.',
      [[37.6385, -7.6615, 78], [37.6402, -7.6602, 95], [37.6355, -7.6575, 28], [37.6325, -7.6645, 32], [37.6385, -7.6615, 78]],
      [
        ['Castelo e Igreja-Mesquita de Mértola (s. XII)', 'historia', 37.6402, -7.6602, 'Única mezquita medieval portuguesa conservada con su mihrab original.'],
        ['Torre do Rio (Antiguo Puerto Fluvial)', 'historia', 37.6355, -7.6575, 'Muelle fortificado sobre las aguas navegables del Guadiana.']
      ]
    ],
    [
      'pt-pulo-do-lobo-garganta-guadiana',
      'Pulo do Lobo (Salto del Lobo) — Garganta del Guadiana (Mértola)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Parque Natural do Vale do Guadiana',
      'Espectacular cascada y desfiladero de 20 metros donde el gran río Guadiana se estrecha tanto que, según la leyenda, un lobo puede cruzarlo de un salto.',
      'Acceso por pistas de tierra desde Amendoeira da Serra o Mértola; precaución en las rocas.',
      [[37.8045, -7.6325, 118], [37.8065, -7.6355, 82], [37.8085, -7.6395, 58], [37.8055, -7.6345, 95], [37.8045, -7.6325, 118]],
      [
        ['Cascata y Garganta do Pulo do Lobo', 'mirador', 37.8085, -7.6395, 'El mayor salto de agua del sur de Portugal en el corazón del Parque Natural.']
      ]
    ],
    [
      'pt-mina-sao-domingos-tapada-achada',
      'Mina de São Domingos: Tapada Grande, Achada do Gamo y Paisaje Minero',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Parque Natural do Vale do Guadiana',
      'Justo frente a Paymogo y El Granado (Huelva): circuito fascinante por la antigua mina de pirita de São Domingos (s. XIX), su playa fluvial de Tapada Grande, ruinas industriales y lagos ácidos multicolores.',
      'Parada imprescindible en la Achada do Gamo y la playa fluvial.',
      [[37.6715, -7.4985, 165], [37.6645, -7.5085, 152], [37.6545, -7.5165, 138], [37.6655, -7.5015, 158], [37.6715, -7.4985, 165]],
      [
        ['Corta y Praia Fluvial da Mina de São Domingos', 'historia', 37.6715, -7.4985, 'Antigua explotación inglesa con poblado minero y embalse apto para el baño.'],
        ['Ruinas Industriales de Achada do Gamo', 'historia', 37.6545, -7.5165, 'Fábrica de azufre y lagunas ácidas de intensos colores ocres y rojos.']
      ]
    ],
    [
      'pt-pomarao-ferrocarril-chanza-guadiana',
      'Pomarão: Antigua Línea Minera y Confluencia Chanza-Guadiana',
      'Portugal · Guadiana y Alentejo', 'bici', 'Baja', true,
      'Parque Natural do Vale do Guadiana',
      'Frente al Puerto de la Laja (El Granado): sigue el viejo ferrocarril minero desde el puerto fluvial de Pomarão bordeando la frontera exacta donde el Chanza desemboca en el Guadiana.',
      'Se puede cruzar por el puente internacional del Bajo Guadiana hacia El Granado.',
      [[37.5565, -7.5235, 16], [37.5745, -7.5165, 58], [37.5965, -7.5095, 102], [37.5755, -7.5185, 62], [37.5565, -7.5235, 16]],
      [
        ['Puerto Fluvial Histórico de Pomarão', 'historia', 37.5565, -7.5235, 'Antiguo embarcadero del mineral de São Domingos frente al Andévalo onubense.']
      ]
    ],
    [
      'pt-mertola-pr3-moinhos-oeiras',
      'PR3 MTL: Os Moinhos da Ribeira de Oeiras (Mértola)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Media', true,
      'Parque Natural do Vale do Guadiana · PR3',
      'Ruta oficial por el cañón de la Ribeira de Oeiras descubriendo decenas de molinos de agua de piedra, presas y bosque de galería alentejano.',
      'Llevar calzado de montaña; sendero precioso en primavera.',
      [[37.6245, -7.6745, 65], [37.6145, -7.6885, 52], [37.6045, -7.7025, 48], [37.6155, -7.6865, 56], [37.6245, -7.6745, 65]],
      [
        ['Molinos Hidráulicos de la Ribeira de Oeiras', 'historia', 37.6045, -7.7025, 'Conjunto etnológico de aceñas y azudes entre adelfas y fresnos.']
      ]
    ],
    [
      'pt-mertola-pr5-ritmo-aguas-guadiana',
      'PR5 MTL: Ao Ritmo das Águas do Guadiana (Mértola – Azenhas)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Parque Natural do Vale do Guadiana · PR5',
      'Caminata pegada a la orilla del Guadiana al sur de Mértola visitando antiguas aceñas, barcas de paso y vistas majestuosas de la villa amurallada.',
      'Muy agradable para familias y fotografía de atardecer.',
      [[37.6385, -7.6615, 32], [37.6265, -7.6545, 24], [37.6145, -7.6485, 22], [37.6275, -7.6565, 26], [37.6385, -7.6615, 32]],
      [
        ['Azenhas del Río Guadiana', 'naturaleza', 37.6145, -7.6485, 'Antiguos molinos fluviales rodeados de tarajes y avifauna.']
      ]
    ],
    [
      'pt-mertola-pr6-rota-contrabando',
      'PR6 MTL: Rota do Contrabando (Santana de Cambas – Frontera Paymogo)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Parque Natural do Vale do Guadiana · PR6',
      'Evocador sendero histórico por los viejos caminos del contrabando de café y textiles entre la aldea portuguesa de Santana de Cambas y la frontera de Paymogo (Huelva).',
      'Paisaje abierto de montado alentejano y puestos antiguos de la Guarda Fiscal.',
      [[37.6945, -7.4545, 185], [37.7065, -7.4325, 165], [37.7185, -7.4085, 138], [37.7055, -7.4345, 168], [37.6945, -7.4545, 185]],
      [
        ['Posto Antigo da Guarda Fiscal (Frontera)', 'historia', 37.7185, -7.4085, 'Memoria viva de la frontera histórica entre el Alentejo y el Andévalo.']
      ]
    ],
    [
      'pt-corte-do-pinto-mina-sao-domingos',
      'Corte do Pinto – Mina de São Domingos (Trilho Mineiro)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Município de Mértola',
      'Camino tradicional que recorrían a diario los mineros desde la aldea blanca de Corte do Pinto hasta la Mina de São Domingos entre encinas y jaras.',
      'Fácil y muy interesante desde el punto de vista histórico.',
      [[37.6945, -7.4825, 205], [37.6845, -7.4895, 186], [37.6715, -7.4985, 165], [37.6835, -7.4905, 184], [37.6945, -7.4825, 205]],
      [
        ['Aldea de Corte do Pinto', 'historia', 37.6945, -7.4825, 'Pueblo alentejano tradicional vinculado a la historia minera.']
      ]
    ],
    [
      'pt-serpa-castelo-aqueduto-planicie',
      'Serpa: Castelo, Aqueduto y Sendero de la Planície Alentejana',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Turismo do Alentejo · Serpa',
      'Recorrido monumental y rural por la ciudad amurallada de Serpa —frente a la Sierra de Aroche—, visitando su castillo, el acueducto del siglo XVII y los olivares alentejanos.',
      'Probar el famoso queso DOP de Serpa tras la caminata.',
      [[37.9445, -7.5975, 225], [37.9495, -7.6085, 212], [37.9565, -7.5965, 198], [37.9485, -7.5885, 216], [37.9445, -7.5975, 225]],
      [
        ['Castelo y Aqueduto de Serpa', 'historia', 37.9445, -7.5975, 'Murallas medievales integradas con un acueducto monumental y noria.']
      ]
    ],
    [
      'pt-barrancos-castelo-noudar',
      'Barrancos: Parque de Natureza de Noudar y Castelo de Noudar',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Parque de Natureza de Noudar',
      'Justo frente a Encinasola (Huelva): recorrido por la finca ecológica del Parque de Natureza de Noudar hasta la imponente villa medieval amurallada y castillo sobre el río Ardila.',
      'Excelente estado de conservación de la dehesa y posibilidad de ver buitre negro.',
      [[38.1755, -7.0415, 265], [38.1745, -7.0545, 295], [38.1715, -7.0625, 312], [38.1745, -7.0515, 285], [38.1755, -7.0415, 265]],
      [
        ['Castelo Medieval de Noudar (1307)', 'historia', 38.1715, -7.0625, 'Fortaleza de la Orden de Avis encaramada entre el río Ardila y la ribera de Múrtiga.']
      ]
    ],
    [
      'pt-noudar-trilho-rio-ardila-barrancos',
      'Parque de Noudar: Trilho do Rio Ardila y Dehesas (Barrancos)',
      'Portugal · Guadiana y Alentejo', 'bici', 'Baja', true,
      'Parque de Natureza de Noudar',
      'Circuito de naturaleza entre encinas centenarias descendiendo hasta las frescas orillas del río Ardila en la frontera exacta con Huelva.',
      'Acceso libre peatonal o en bicicleta previa entrada en el centro del parque.',
      [[38.1655, -7.0325, 255], [38.1585, -7.0485, 215], [38.1545, -7.0645, 195], [38.1625, -7.0465, 228], [38.1655, -7.0325, 255]],
      [
        ['Ribera del Río Ardila', 'naturaleza', 38.1545, -7.0645, 'Corredor fluvial virgen poblado de nutrias, ciervos y cigüeñas negras.']
      ]
    ],
    [
      'pt-amendoeira-serra-pulo-lobo-este',
      'Amendoeira da Serra – Miradouro Este de Pulo do Lobo (Margen Izquierda)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Media', true,
      'Parque Natural do Vale do Guadiana',
      'Acceso desde la margen izquierda del Guadiana (lado de Serpa/Huelva) atravesando colinas de encinas hasta el vertiginoso balcón oriental sobre el Pulo do Lobo.',
      'Ofrece la mejor perspectiva fotográfica frontal de la cascada.',
      [[37.8015, -7.6025, 165], [37.8045, -7.6185, 132], [37.8075, -7.6345, 86], [37.8035, -7.6165, 138], [37.8015, -7.6025, 165]],
      [
        ['Miradouro Oriental do Pulo do Lobo', 'mirador', 37.8075, -7.6345, 'Balcón rocoso de espectacular altura sobre la garganta del Guadiana.']
      ]
    ],
    [
      'pt-espirito-santo-mesquita-guadiana',
      'Espírito Santo – Mesquita y Miradores del Guadiana (Mértola)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Município de Mértola',
      'Tranquilo recorrido alentejano enlazando aldeas blancas entre el Guadiana y el río Chanza frente al Andévalo onubense.',
      'Paisaje sereno de estepa cerealista y encinares.',
      [[37.5425, -7.5685, 135], [37.5515, -7.5545, 118], [37.5585, -7.5395, 78], [37.5495, -7.5565, 122], [37.5425, -7.5685, 135]],
      [
        ['Aldea de Mesquita (Mértola)', 'historia', 37.5585, -7.5395, 'Pequeño caserío blanco mirando al valle del Guadiana y Pomarão.']
      ]
    ],
    [
      'pt-alcaria-ruiva-serra-mertola',
      'Alcaria Ruiva y Miradouro de la Estepa Alentejana (Mértola)',
      'Portugal · Guadiana y Alentejo', 'senderismo', 'Baja', true,
      'Parque Natural do Vale do Guadiana',
      'Ruta por la ZEPA de Castro Verde y Alcaria Ruiva, santuario de aves esteparias (avutarda, sisón y cernícalo primilla) con vistas infinitas.',
      'Llevar prismáticos para observación de aves esteparias.',
      [[37.7165, -7.8045, 245], [37.7245, -7.7915, 295], [37.7315, -7.7785, 342], [37.7225, -7.7935, 288], [37.7165, -7.8045, 245]],
      [
        ['Cerro de Alcaria Ruiva (342 m)', 'aves', 37.7315, -7.7785, 'Atalaya panorámica sobre las llanuras esteparias del Baixo Alentejo.']
      ]
    ],
    [
      'pt-vale-poco-barragem-chanza-alentejo',
      'Vale do Poço – Miradores del Embalse del Chanza (Lado Portugués)',
      'Portugal · Guadiana y Alentejo', 'bici', 'Baja', true,
      'Baixo Alentejo · Frontera del Chanza',
      'Recorrido en bici o a pie por pistas tranquilas del lado portugués frente a El Almendro y El Granado contemplando el gran Embalse del Chanza.',
      'Magnífico para enlazar en bicicleta con Pomarão y Mina de São Domingos.',
      [[37.6245, -7.4585, 165], [37.6065, -7.4345, 132], [37.5885, -7.4125, 104], [37.6085, -7.4365, 138], [37.6245, -7.4585, 165]],
      [
        ['Miradouro Português do Chança', 'mirador', 37.5885, -7.4125, 'Vistas frontales hacia El Andévalo onubense sobre las aguas del embalse.']
      ]
    ]
  ];

  if (global.SanlucarLibrary && Array.isArray(global.SanlucarLibrary.ROUTES)) {
    const existingIds = new Set(global.SanlucarLibrary.ROUTES.map((r) => r.id));
    for (const spec of HUELVA_PORTUGAL_SPECS) {
      if (!existingIds.has(spec[0])) {
        global.SanlucarLibrary.ROUTES.push(makeRoute(spec));
      }
    }
  }
})(window);
