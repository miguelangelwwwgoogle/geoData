/* ==========================================================================
   Biblioteca Curada de Rutas — Sanlúcar de Barrameda y Doñana (Cádiz)
   Fuentes locales: Junta de Andalucía (Ventana del Visitante), Diputación de
   Cádiz, SEO/BirdLife, Fundación Ferrocarriles Españoles (Vías Verdes),
   Sanlúcar Turismo y clubes locales de senderismo y BTT.
   ========================================================================== */

(function (global) {
  'use strict';

  /**
   * Smoothly densifies anchor waypoints [lat, lon, ele] into a realistic GPS
   * track with ~120-200m spacing and gentle terrain micro-relief.
   */
  function buildTrackFromAnchors(anchors, subdivisions = 8) {
    const pts = [];
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      const steps = i === anchors.length - 2 ? subdivisions : subdivisions;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        // Smoothstep easing for natural elevation transition
        const ease = t * t * (3 - 2 * t);
        const lat = a[0] + (b[0] - a[0]) * t;
        const lon = a[1] + (b[1] - a[1]) * t;
        const baseEle = a[2] + (b[2] - a[2]) * ease;
        // Subtle natural terrain ripple (0.4m amplitude)
        const ripple = Math.sin((i * steps + s) * 0.7) * 0.4;
        pts.push({
          lat: Number(lat.toFixed(6)),
          lon: Number(lon.toFixed(6)),
          ele: Number(Math.max(0.5, baseEle + ripple).toFixed(1))
        });
      }
    }
    const last = anchors[anchors.length - 1];
    pts.push({ lat: last[0], lon: last[1], ele: last[2] });
    return pts;
  }

  const POI_CATEGORIES = {
    aves:        { label: 'Observatorio / Aves', icon: '🦩', color: '#0e7490' },
    mirador:     { label: 'Mirador / Paisaje',   icon: '🔭', color: '#1b5e4b' },
    historia:    { label: 'Historia / Patrimonio', icon: '🏰', color: '#9a3412' },
    naturaleza:  { label: 'Naturaleza / Pinar',  icon: '🌲', color: '#2f7a4f' },
    playa:       { label: 'Playa / Costa',       icon: '🌊', color: '#0369a1' },
    gastronomia: { label: 'Gastronomía / Bodega', icon: '🍷', color: '#b45309' },
    fuente:      { label: 'Acceso / Servicio',   icon: '💧', color: '#475569' }
  };

  const SANLUCAR_ROUTES = [
    {
      id: 'algaida-cerro-aguila',
      name: 'Pinar de la Algaida y Sendero Cerro del Águila',
      zone: 'La Algaida',
      activity: 'senderismo',
      difficulty: 'Baja',
      circular: true,
      source: 'Junta de Andalucía · Ventana del Visitante',
      description:
        'Itinerario circular emblemático por el monte Pinar de la Algaida dentro del Espacio Natural de Doñana. Combina pinares piñoneros repoblados en el siglo XV, observatorio ornitológico en la Laguna de Tarelo, chozos marismeños tradicionales y dunas fósiles con vistas al Guadalquivir y la otra orilla del Coto.',
      tips:
        'Lleva prismáticos para la Laguna de Tarelo (malvasía cabeciblanca en invierno y primavera). Terreno arenoso en tramos de duna fósil; mejor evitar horas centrales en verano.',
      track: buildTrackFromAnchors([
        [36.8442, -6.3168, 4.0],
        [36.8458, -6.3176, 3.5],
        [36.8472, -6.3181, 3.0],
        [36.8505, -6.3192, 6.5],
        [36.8548, -6.3204, 10.0],
        [36.8588, -6.3220, 15.5],
        [36.8618, -6.3224, 18.5],
        [36.8622, -6.3182, 20.0],
        [36.8595, -6.3145, 22.0],
        [36.8552, -6.3128, 14.0],
        [36.8508, -6.3126, 9.5],
        [36.8468, -6.3144, 6.0],
        [36.8442, -6.3168, 4.0]
      ], 10),
      pois: [
        {
          id: 'poi-algaida-1',
          name: 'Acceso Colonia Monte Algaida',
          category: 'fuente',
          lat: 36.8442,
          lon: -6.3168,
          description: 'Zona de aparcamiento junto a la carretera CA-9027 / CA-624, punto de inicio oficial del sendero señalizado Cerro del Águila.',
          author: 'Junta de Andalucía',
          comments: [
            { author: 'Manolo R.', date: '14/10/2026', text: 'Suele llenarse los domingos a partir de las 10:30, mejor llegar temprano.' }
          ]
        },
        {
          id: 'poi-algaida-2',
          name: 'Observatorio Laguna de Tarelo',
          category: 'aves',
          lat: 36.8472,
          lon: -6.3181,
          description: 'Humedal de 18 hectáreas originado por antiguas extracciones de áridos que afloraron el nivel freático. Refugio clave de malvasía cabeciblanca, somormujo lavanco, focha común y garceta.',
          author: 'SEO/BirdLife',
          comments: [
            { author: 'Elena V.', date: '02/11/2026', text: 'Hoy contamos más de 40 malvasías y varios zampullines desde el mirador de madera.' }
          ]
        },
        {
          id: 'poi-algaida-3',
          name: 'Chozos Marismeños Tradicionales',
          category: 'historia',
          lat: 36.8548,
          lon: -6.3204,
          description: 'Ejemplo reconstruido de arquitectura popular tradicional de los piñeros y guardas de la marisma, construidos con castañuela y madera de pino.',
          author: 'Grupo Senderismo Sanlúcar',
          comments: []
        },
        {
          id: 'poi-algaida-4',
          name: 'Pozo de los Cántaros / Santuario de Astarté',
          category: 'historia',
          lat: 36.8618,
          lon: -6.3224,
          description: 'Yacimiento arqueológico en el entorno del Cerro del Tesoro vinculado al antiguo santuario púnico-romano de la diosa Astarté / Lucero del Alba.',
          author: 'Sanlúcar Turismo',
          comments: []
        },
        {
          id: 'poi-algaida-5',
          name: 'Loma y Mirador del Cerro del Águila',
          category: 'mirador',
          lat: 36.8595,
          lon: -6.3145,
          description: 'Punto más elevado del recorrido sobre antiguas dunas fósiles de la flecha litoral, con panorámica entre el pinar piñonero y las marismas del Guadalquivir.',
          author: 'Ventana del Visitante',
          comments: []
        }
      ],
      comments: [
        {
          id: 'cmt-alg-1',
          author: 'Carmen G.',
          tag: 'Aves vistas',
          date: '18/11/2026',
          text: 'Ruta comodísima para hacer en familia. En la Laguna de Tarelo merece la pena pararse 15 minutos en silencio: vimos malvasías, patos cuchara y un aguilucho lagunero.'
        },
        {
          id: 'cmt-alg-2',
          author: 'Javier M. (Club Sanlúcar)',
          tag: 'Estado del camino',
          date: '29/11/2026',
          text: 'Pistas en muy buen estado tras las lluvias, solo un par de charcos evitables en la zona norte del pinar. Señalización de la Junta renovada.'
        }
      ]
    },

    {
      id: 'salinas-marismas-bonanza',
      name: 'Camino de las Salinas y Marismas de Bonanza',
      zone: 'Marismas y Salinas',
      activity: 'senderismo',
      difficulty: 'Baja',
      circular: true,
      source: 'Diputación Provincial de Cádiz · SEO/BirdLife',
      description:
        'Magnífica ruta ornitológica paralela al río Guadalquivir a través de las 2.700 hectáreas de marismas y salinas tradicionales de Bonanza. El contraste del blanco de las montañas de sal, las balsas rosadas y el verde del Coto de Doñana al otro lado del río la convierten en una de las rutas más fotogénicas de Cádiz.',
      tips:
        'Sin apenas sombra: imprescindible gorra, agua y protección solar. Evitar el carril interior en coche tras lluvias fuertes por el barro arcilloso. Ideal al atardecer con viento suave.',
      track: buildTrackFromAnchors([
        [36.8017, -6.3383, 3.0],
        [36.8095, -6.3366, 2.5],
        [36.8176, -6.3348, 2.0],
        [36.8225, -6.3396, 1.8],
        [36.8280, -6.3428, 2.0],
        [36.8365, -6.3435, 2.2],
        [36.8445, -6.3428, 1.5],
        [36.8520, -6.3414, 1.5],
        [36.8602, -6.3386, 2.0],
        [36.8648, -6.3352, 2.5],
        [36.8565, -6.3324, 2.0],
        [36.8460, -6.3318, 1.8],
        [36.8345, -6.3315, 2.0],
        [36.8240, -6.3326, 2.0],
        [36.8176, -6.3348, 2.0]
      ], 9),
      pois: [
        {
          id: 'poi-sal-1',
          name: 'Faro y Puerto Pesquero de Bonanza',
          category: 'historia',
          lat: 36.8017,
          lon: -6.3383,
          description: 'Proyectado en 1864 para guiar la navegación hacia el Puerto de Sevilla por la barra del Guadalquivir. Junto a la lonja pesquera de los famosos langostinos de Sanlúcar.',
          author: 'Autoridad Portuaria / Local',
          comments: []
        },
        {
          id: 'poi-sal-2',
          name: 'Acceso Salinas de Bonanza',
          category: 'naturaleza',
          lat: 36.8176,
          lon: -6.3348,
          description: 'Inicio oficial del sendero Camino de las Salinas de la Diputación de Cádiz (CA-9027). Salinas activas de aprovechamiento tradicional compatibles con la conservación.',
          author: 'Diputación de Cádiz',
          comments: []
        },
        {
          id: 'poi-sal-3',
          name: 'Observatorio de Flamencos y Avocetas',
          category: 'aves',
          lat: 36.8365,
          lon: -6.3435,
          description: 'Balsas salineras donde se concentran grandes bandos de flamenco común, avoceta, cigüeñuela, espátula, gaviota picofina y charrán común.',
          author: 'SEO/BirdLife',
          comments: [
            { author: 'Lucía P.', date: '22/11/2026', text: 'A última hora de la tarde la luz sobre los flamencos y el reflejo en las salinas es espectacular.' }
          ]
        },
        {
          id: 'poi-sal-4',
          name: 'Caño de Martín Ruiz (Águila Pescadora)',
          category: 'aves',
          lat: 36.8520,
          lon: -6.3414,
          description: 'Zona de esteros y caños mareales donde es habitual avistar águila pescadora posada en los postes, garza real y garza imperial.',
          author: 'Asociación Ornitológica',
          comments: []
        },
        {
          id: 'poi-sal-5',
          name: 'Orilla del Guadalquivir frente a Doñana',
          category: 'mirador',
          lat: 36.8648,
          lon: -6.3352,
          description: 'Vista limpia hacia el Parque Nacional de Doñana al otro lado del estuario y tránsito de cargueros remontando hacia Sevilla.',
          author: 'Comunidad Local',
          comments: []
        }
      ],
      comments: [
        {
          id: 'cmt-sal-1',
          author: 'Antonio D.',
          tag: 'Consejo',
          date: '11/11/2026',
          text: 'Es completamente llana pero el viento de poniente se nota mucho en la vuelta. Recomiendo hacerla en bici gravel o caminando temprano.'
        }
      ]
    },

    {
      id: 'btt-algaida-salinas',
      name: 'Gran Circular BTT: Bajo de Guía – Salinas – La Algaida',
      zone: 'La Algaida',
      activity: 'bici',
      difficulty: 'Media',
      circular: true,
      source: 'Grupos Ciclistas Sanlúcar · Doñana Activa',
      description:
        'La clásica circular en bicicleta de montaña o gravel de Sanlúcar. Sale desde Bajo de Guía bordeando la desembocadura, enlaza Puerto de Bonanza y las salinas, sube al bosque de pino piñonero de La Algaida y regresa por el carril cicloturista de la Laguna de Tarelo.',
      tips:
        'Apta para MTB y gravel (cubiertas >= 38mm por un par de tramos de arena suelta junto al pinar). Excelente para reponer fuerzas al terminar en Bajo de Guía.',
      track: buildTrackFromAnchors([
        [36.7876, -6.3514, 3.0],
        [36.7948, -6.3452, 2.5],
        [36.8017, -6.3383, 3.5],
        [36.8102, -6.3358, 3.0],
        [36.8176, -6.3348, 2.0],
        [36.8278, -6.3418, 2.0],
        [36.8385, -6.3422, 2.5],
        [36.8495, -6.3360, 4.0],
        [36.8555, -6.3260, 11.5],
        [36.8605, -6.3200, 18.0],
        [36.8595, -6.3145, 22.0],
        [36.8520, -6.3142, 13.0],
        [36.8472, -6.3181, 4.0],
        [36.8375, -6.3198, 6.5],
        [36.8260, -6.3235, 8.0],
        [36.8145, -6.3285, 6.0],
        [36.8035, -6.3355, 4.5],
        [36.7945, -6.3435, 3.5],
        [36.7876, -6.3514, 3.0]
      ], 8),
      pois: [
        {
          id: 'poi-btt-1',
          name: 'Bajo de Guía — Salida y Meta',
          category: 'gastronomia',
          lat: 36.7876,
          lon: -6.3514,
          description: 'Antiguo barrio marinero frente a Doñana, famoso por sus restaurantes tradicionales y el embarcadero del buque Real Fernando.',
          author: 'Sanlúcar BTT',
          comments: []
        },
        {
          id: 'poi-btt-2',
          name: 'Faro de Bonanza',
          category: 'mirador',
          lat: 36.8017,
          lon: -6.3383,
          description: 'Hito marítimo junto al puerto pesquero y el inicio de las marismas.',
          author: 'Sanlúcar BTT',
          comments: []
        },
        {
          id: 'poi-btt-3',
          name: 'Cruce Salinas – Pinar Norte',
          category: 'aves',
          lat: 36.8495,
          lon: -6.3360,
          description: 'Transición espectacular entre las balsas de sal, la marisma inundable y los primeros pinos piñoneros.',
          author: 'Doñana Activa',
          comments: []
        },
        {
          id: 'poi-btt-4',
          name: 'Carril Cicloturista de La Algaida',
          category: 'naturaleza',
          lat: 36.8472,
          lon: -6.3181,
          description: 'Tramo sombreado y rápido junto a la Laguna de Tarelo ideal para rodar cómodo de regreso hacia Sanlúcar.',
          author: 'Junta de Andalucía',
          comments: []
        }
      ],
      comments: [
        {
          id: 'cmt-btt-1',
          author: 'Rafa BTT',
          tag: 'Estado del camino',
          date: '25/11/2026',
          text: 'Saliendo a las 8:30 se rueda de lujo sin tráfico. En el tramo de dunas del km 10 conviene bajar un poco la presión de las ruedas.'
        }
      ]
    },

    {
      id: 'costa-bajo-guia-jara',
      name: 'Paseo de la Desembocadura: Bajo de Guía – Playa de la Jara',
      zone: 'Costa y Río',
      activity: 'senderismo',
      difficulty: 'Baja',
      circular: false,
      source: 'Sanlúcar Turismo · Rutas del Guadalquivir',
      description:
        'Recorrido litoral desde la Fábrica de Hielo en Bajo de Guía por toda la fachada marítima sanluqueña: Playa de la Calzada (escenario de las históricas Carreras de Caballos), Jardín de Las Piletas, Parque del Castillo del Espíritu Santo y la tranquila Playa de la Jara mirando a las dunas de Doñana.',
      tips:
        'Con marea baja puedes caminar por la orilla firme y ver los antiguos corrales de pesca en la zona de La Jara. Imprescindible ver la puesta de sol sobre Doñana.',
      track: buildTrackFromAnchors([
        [36.7876, -6.3514, 3.0],
        [36.7848, -6.3562, 3.5],
        [36.7815, -6.3620, 4.0],
        [36.7782, -6.3680, 5.0],
        [36.7740, -6.3745, 7.5],
        [36.7689, -6.3822, 14.0],
        [36.7642, -6.3895, 6.0],
        [36.7595, -6.3958, 4.0],
        [36.7548, -6.4025, 3.5],
        [36.7510, -6.4080, 3.0]
      ], 9),
      pois: [
        {
          id: 'poi-costa-1',
          name: 'Fábrica de Hielo y Embarcadero Real Fernando',
          category: 'historia',
          lat: 36.7876,
          lon: -6.3514,
          description: 'Centro de Visitantes del Parque Nacional de Doñana en Sanlúcar y punto de embarque de las barcazas hacia la orilla de Malandar y la romería del Rocío.',
          author: 'Sanlúcar Turismo',
          comments: []
        },
        {
          id: 'poi-costa-2',
          name: 'Playa de la Calzada y Las Piletas',
          category: 'playa',
          lat: 36.7800,
          lon: -6.3648,
          description: 'Hipódromo natural donde cada agosto se celebran las Carreras de Caballos de Sanlúcar (Fiesta de Interés Turístico Internacional desde 1845).',
          author: 'Sanlúcar Turismo',
          comments: []
        },
        {
          id: 'poi-costa-3',
          name: 'Parque Castillo del Espíritu Santo',
          category: 'mirador',
          lat: 36.7689,
          lon: -6.3822,
          description: 'Antiguo baluarte defensivo de la desembocadura, hoy mirador elevado sobre el encuentro del río Guadalquivir con el océano Atlántico.',
          author: 'Comunidad Local',
          comments: []
        },
        {
          id: 'poi-costa-4',
          name: 'Playa de la Jara y Zona de Corrales',
          category: 'playa',
          lat: 36.7548,
          lon: -6.4025,
          description: 'Tramo natural tranquilo alejado del casco urbano; en bajamar afloran los perfiles de antiguos corrales de pesca artesanal.',
          author: 'Vecinos de La Jara',
          comments: []
        }
      ],
      comments: [
        {
          id: 'cmt-cos-1',
          author: 'Marta S.',
          tag: 'Consejo',
          date: '05/12/2026',
          text: 'Si consultas la tabla de mareas y vas bajando la marea, caminar descalzo desde Las Piletas hasta La Jara al atardecer no tiene precio.'
        }
      ]
    },

    {
      id: 'via-verde-entre-rios',
      name: 'Camino Natural Vía Verde Entre Ríos (Sanlúcar – Chipiona – Rota)',
      zone: 'Vía Verde y Viñedos',
      activity: 'bici',
      difficulty: 'Baja',
      circular: false,
      source: 'Fundación Ferrocarriles Españoles · Vías Verdes',
      description:
        'Antiguo trazado ferroviario acondicionado de 16,2 km que une Sanlúcar de Barrameda, Chipiona y Rota a través de viñas de manzanilla y moscatel, campos de girasol, pinares litorales y pasarelas metálicas. Apta para bicicletas de paseo, familias y senderismo.',
      tips:
        'Tras temporales fuertes de lluvia pueden formarse charcos puntuales en los tramos bajos cerca de Chipiona. Cuenta con áreas de descanso con bancos a lo largo del recorrido.',
      track: buildTrackFromAnchors([
        [36.757369, -6.392912, 12.0],
        [36.7525, -6.3990, 16.0],
        [36.7465, -6.4085, 19.0],
        [36.7410, -6.4175, 13.0],
        [36.7355, -6.4240, 9.0],
        [36.7270, -6.4220, 12.0],
        [36.7160, -6.4185, 15.0],
        [36.7040, -6.4130, 21.0],
        [36.6920, -6.4070, 25.0],
        [36.6790, -6.3990, 20.0],
        [36.6660, -6.3910, 16.0],
        [36.6520, -6.3810, 14.0],
        [36.637064, -6.369908, 11.0]
      ], 10),
      pois: [
        {
          id: 'poi-vv-1',
          name: 'Inicio Vía Verde en Sanlúcar (La Jara)',
          category: 'fuente',
          lat: 36.757369,
          lon: -6.392912,
          description: 'Punto de acceso norte de la Vía Verde Entre Ríos con panel informativo y aparcamiento.',
          author: 'Vías Verdes',
          comments: []
        },
        {
          id: 'poi-vv-2',
          name: 'Viñedos de Manzanilla y Moscatel',
          category: 'gastronomia',
          lat: 36.7465,
          lon: -6.4085,
          description: 'Tierras de albariza y arenas donde conviven las cepas de Palomino Fino (Sanlúcar) y Moscatel (Chipiona).',
          author: 'Caminos Naturales',
          comments: []
        },
        {
          id: 'poi-vv-3',
          name: 'Antigua Estación de Chipiona',
          category: 'historia',
          lat: 36.7355,
          lon: -6.4240,
          description: 'Vestigio de la antigua línea ferroviaria de la Costa Noroeste que transportaba vino y productos agrícolas hacia el Puerto de Santa María.',
          author: 'Vías Verdes',
          comments: []
        },
        {
          id: 'poi-vv-4',
          name: 'Pasarela Metálica y Pinares',
          category: 'naturaleza',
          lat: 36.7160,
          lon: -6.4185,
          description: 'Una de las dos pasarelas metálicas del trazado, rodeada de áreas recreativas con bancos y sombra.',
          author: 'Vías Verdes',
          comments: []
        },
        {
          id: 'poi-vv-5',
          name: 'Llegada a Rota (Av. de la Libertad)',
          category: 'mirador',
          lat: 36.637064,
          lon: -6.369908,
          description: 'Extremo sur del Camino Natural, a pocos minutos del casco histórico y las playas de Rota.',
          author: 'Vías Verdes',
          comments: []
        }
      ],
      comments: [
        {
          id: 'cmt-vv-1',
          author: 'Pepe Cicloturista',
          tag: 'Estado del camino',
          date: '19/11/2026',
          text: 'Firme de tierra compactada muy rodador. Si haces ida y vuelta Sanlúcar–Chipiona–Sanlúcar salen unos 18 km muy agradables con parada para café en Chipiona.'
        }
      ]
    },

    {
      id: 'miradores-miraflores-btt',
      name: 'Barrio Alto, Miradores y Viñedos de Miraflores – Martín Miguel',
      zone: 'Vía Verde y Viñedos',
      activity: 'bici',
      difficulty: 'Media',
      circular: true,
      source: 'Club Senderismo y BTT Sanlúcar',
      description:
        'Ruta con auténtico desnivel para entrenar piernas y disfrutar de las mejores vistas elevadas de Sanlúcar. Sube desde la Plaza del Cabildo por la Cuesta de Belén hasta el Castillo de Santiago y el Barrio Alto, y continúa por los caminos blancos de albariza del Pago de Miraflores hasta la Loma de Martín Miguel (89 m).',
      tips:
        'Las rampas de Cuesta de Belén y la subida a Miraflores alcanzan el 7–9%. Llevar agua suficiente; las vistas panorámicas de la desembocadura y Doñana desde arriba compensan el esfuerzo.',
      track: buildTrackFromAnchors([
        [36.7782, -6.3543, 8.0],
        [36.7772, -6.3528, 22.0],
        [36.7764, -6.3517, 34.0],
        [36.7775, -6.3511, 39.0],
        [36.7805, -6.3465, 36.0],
        [36.7835, -6.3390, 44.0],
        [36.7868, -6.3310, 56.0],
        [36.7905, -6.3230, 68.0],
        [36.7940, -6.3155, 78.0],
        [36.7995, -6.3045, 89.0],
        [36.7965, -6.3125, 74.0],
        [36.7920, -6.3220, 58.0],
        [36.7880, -6.3320, 43.0],
        [36.7845, -6.3415, 30.0],
        [36.7815, -6.3490, 18.0],
        [36.7782, -6.3543, 8.0]
      ], 9),
      pois: [
        {
          id: 'poi-mir-1',
          name: 'Plaza del Cabildo',
          category: 'gastronomia',
          lat: 36.7782,
          lon: -6.3543,
          description: 'Corazón social y gastronómico del Barrio Bajo; punto perfecto de salida y celebración al terminar la ruta.',
          author: 'Sanlúcar Turismo',
          comments: []
        },
        {
          id: 'poi-mir-2',
          name: 'Palacio de Medina Sidonia e Iglesia de la O',
          category: 'historia',
          lat: 36.7764,
          lon: -6.3517,
          description: 'Conjunto monumental del Barrio Alto con vistas desde los jardines del palacio y arquitectura mudéjar del siglo XIV.',
          author: 'Shaluqa / Patrimonio',
          comments: []
        },
        {
          id: 'poi-mir-3',
          name: 'Castillo de Santiago (s. XV)',
          category: 'historia',
          lat: 36.7775,
          lon: -6.3511,
          description: 'Fortaleza gótica levantada por los Duques de Medina Sidonia dominando la desembocadura del Guadalquivir.',
          author: 'Sanlúcar Turismo',
          comments: []
        },
        {
          id: 'poi-mir-4',
          name: 'Pago de Miraflores (Tierras de Albariza)',
          category: 'gastronomia',
          lat: 36.7940,
          lon: -6.3155,
          description: 'Uno de los pagos históricos más prestigiosos del Marco de Jerez-Sanlúcar, famoso por sus suelos calizos blancos que retienen la humedad.',
          author: 'Ruta del Vino',
          comments: []
        },
        {
          id: 'poi-mir-5',
          name: 'Mirador Loma de Martín Miguel (89 m)',
          category: 'mirador',
          lat: 36.7995,
          lon: -6.3045,
          description: 'Techo de la ruta: panorámica de 360° sobre los viñedos, el Pinar de la Algaida, el estuario del Guadalquivir y las arenas de Doñana.',
          author: 'Club BTT Sanlúcar',
          comments: [
            { author: 'Sergio L.', date: '30/11/2026', text: 'En días despejados tras poniente se distingue hasta la línea del horizonte en Doñana y Chipiona.' }
          ]
        }
      ],
      comments: [
        {
          id: 'cmt-mir-1',
          author: 'Diego F.',
          tag: 'Consejo',
          date: '01/12/2026',
          text: 'La mejor ruta cerca de Sanlúcar si buscas algo de desnivel y gráficas con buenas subidas. El descenso desde Martín Miguel hacia el Barrio Alto es rapidísimo.'
        }
      ]
    }
  ];

  global.SanlucarLibrary = {
    POI_CATEGORIES,
    ROUTES: SANLUCAR_ROUTES
  };
})(window);
