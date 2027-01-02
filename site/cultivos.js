/* Cultivos de la app de riego: valores, calendario de Kc y ajuste por copa. Son de esta app: no se leen de los datos semanales.
 * Fuente: Allen et al. (1998), FAO-56. T11 = duracion de fases, T12 = Kc, T22 = raices (extremo inferior) y p.
 * Lo que no es de la FAO-56 lleva su fuente al lado y en FUENTE. Lo que no tiene Kc publicado no se inventa.
 * ESTUDIADOS: los 6 del estudio 05 de Capitulo-2, copiados el 28-12-2026 (config/thresholds_v5.json, Apache 2.0). EXTRA: anadidos aqui.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Cultivos = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var DIA = 864e5;
  function c(ini, mid, end, fases, inicio, fuera, zr, p) {
    return { Kc_ini: ini, Kc_mid: mid, Kc_end: end, fases_dias: fases, inicio: inicio, Kc_fuera_temporada: fuera, Zr_m: zr, p: p };
  }
  /* Kc de cada mes (enero a diciembre), tal como se publica. 0 = la fuente no da valor porque el arbol esta sin hojas.
   * Las fases a mano usan el primer mes con hojas, el mayor y el ultimo. La raiz y p son las de T22 si estan; si no, las de los frutales de hueso (supuesto) */
  function m(mes, zr, p) {
    var con = mes.filter(function (v) { return v > 0; });
    return { Kc_ini: con[0], Kc_mid: Math.max.apply(null, mes), Kc_end: con[con.length - 1], mes: mes, fases_dias: null, inicio: null, Kc_fuera_temporada: 0, Zr_m: zr, p: p };
  }
  var ESTUDIADOS = {
    citricos: c(0.70, 0.65, 0.70, [60, 90, 120, 95], "01-01", null, 1.2, 0.5),        // plantacion adulta sin cubierta, 70 % de copa
    almendro: c(0.40, 0.90, 0.65, [30, 50, 130, 30], "03-01", 0.2, 1.0, 0.4),         // sin cubierta vegetal
    olivo: c(0.65, 0.70, 0.70, [30, 90, 60, 90], "03-01", 0.5, 1.2, 0.65),            // 40-60 % de suelo cubierto por la copa
    vina: c(0.30, 0.70, 0.45, [30, 60, 40, 80], "04-01", 0.2, 1.0, 0.45),             // uva de vino
    tomate_verano: c(0.60, 1.15, 0.80, [30, 40, 45, 30], "04-15", null, 0.7, 0.4),    // de mesa, al aire libre, sin acolchado
    cesped: c(0.80, 0.85, 0.85, null, null, null, 0.5, 0.5)                           // de estacion calida (bermuda, paspalum)
  };
  var EXTRA = {
    // Frutales: T11 «Deciduous orchard», California, marzo (la misma fila que el almendro del 05); T12 sin cubierta y sin heladas
    frutal_hueso: c(0.55, 0.90, 0.65, [30, 50, 130, 30], "03-01", 0.2, 1.0, 0.5),
    frutal_pepita: c(0.60, 0.95, 0.75, [30, 50, 130, 30], "03-01", 0.2, 1.0, 0.5),
    // T11 no da fases del aguacate: Kc medio todo el anio (en invierno puede pasarse)
    aguacate: c(0.60, 0.85, 0.75, null, null, null, 0.5, 0.7),
    // Kc medio de T12 con el efecto de los cortes, todo el anio (en invierno puede pasarse)
    alfalfa: c(0.40, 0.95, 0.90, null, null, null, 1.0, 0.55),
    // Anuales: el usuario pone la fecha de siembra o trasplante
    patata: c(0.50, 1.15, 0.75, [25, 30, 45, 30], null, null, 0.4, 0.35),
    cebolla: c(0.70, 1.05, 0.75, [15, 25, 70, 40], null, null, 0.3, 0.3),
    lechuga: c(0.70, 1.00, 0.95, [20, 30, 15, 10], null, null, 0.3, 0.3),
    pimiento: c(0.60, 1.05, 0.90, [30, 35, 40, 20], null, null, 0.5, 0.3),
    melon: c(0.50, 1.05, 0.75, [25, 35, 40, 20], null, null, 0.8, 0.4),
    sandia: c(0.40, 1.00, 0.75, [20, 30, 30, 30], null, null, 0.8, 0.4),
    calabacin: c(0.50, 0.95, 0.75, [25, 35, 25, 15], null, null, 0.6, 0.5),
    maiz: c(0.30, 1.20, 0.60, [30, 40, 50, 30], null, null, 1.0, 0.55),
    // Uva de mesa: T12 «Table or raisin»; T11 da la fila de California, marzo
    uva_mesa: c(0.30, 0.85, 0.45, [20, 50, 75, 60], "03-01", 0.2, 1.0, 0.35),
    // Granado y caqui adultos: IVIA (Intrigliolo y Bonet), en Dossier Tecnic 88, Generalitat de Catalunya, 2017
    granado: m([0, 0, 0.29, 0.39, 0.48, 0.58, 0.63, 0.64, 0.70, 0.70, 0.39, 0], 1.0, 0.5),
    caqui: m([0, 0, 0.18, 0.42, 0.52, 0.66, 0.84, 0.89, 0.95, 0.78, 0.48, 0], 1.0, 0.5),
    // Higuera: Rodriguez y Valdes (1999), leido en Martinez-Macias et al. (2023, Rev. Mex. Cienc. Agric. 14-7), no en el original
    higuera: m([0.14, 0.15, 0.16, 0.45, 0.60, 0.63, 0.65, 0.65, 0.65, 0.50, 0.22, 0.14], 1.0, 0.5),
    // Pistacho: Goldhamer et al. (1985), el que publica El Chaparrillo (Junta de Castilla-La Mancha)
    pistacho: m([0, 0, 0, 0.25, 0.80, 1.13, 1.19, 1.16, 0.93, 0.56, 0.35, 0], 1.0, 0.4),
    // Nogal: Goldhamer (2012), por quincenas en Dossier Tecnic 88 (Girona, IRTA). Aqui, la media de cada mes; la quincena sin valor cuenta 0
    nogal: m([0, 0, 0.06, 0.61, 0.83, 0.97, 1.14, 1.14, 1.03, 0.70, 0.14, 0], 1.7, 0.5),
    /* Algarrobo adulto: ESTIMADO, no medido. Kc de cada mes de la Direccion Regional de Agricultura del Algarve (Rosa, 2019, «Rega das culturas», quadro 2: abril 0,35, mayo 0,45,
     * junio 0,50, julio 0,55) por el 0,7 de ahorro con goteo que esa tabla aplica en sus m3 (lo deducimos: sale 0,70 en todos sus meses).
     * https://www.drapalgarve.gov.pt/images/destaques/Livro_WEB_Rega_Culturas.pdf
     * De agosto a octubre la tabla sigue (0,50, 0,45 y 0,35); aqui se para en julio, como recomiendan el IVIA (2020) y Tous (2024), cerca de la cosecha.
     * Contraste nuestro con la regla de riego de la app: mediana de 1.100 m3/ha al anio en Baleares (el IRFAP riega con unos 1.000) y 1.900 en Andalucia y Extremadura (IVIA y Tous: 1.500 a 2.000).
     * Raiz y p: las del olivo (supuesto) */
    algarrobo: m([0, 0, 0, 0.245, 0.315, 0.35, 0.385, 0, 0, 0, 0, 0], 1.2, 0.65),
    alcachofa: c(0.50, 1.00, 0.95, [40, 40, 250, 30], null, null, 0.6, 0.45),
    haba: c(0.50, 1.15, 1.10, [20, 30, 35, 15], null, null, 0.5, 0.45),               // en verde
    berenjena: c(0.60, 1.05, 0.90, [30, 45, 40, 25], null, null, 0.7, 0.45),
    col: c(0.70, 1.05, 0.95, [20, 30, 20, 10], null, null, 0.4, 0.45),                // brocoli y coliflor
    repollo: c(0.70, 1.05, 0.95, [40, 60, 50, 15], null, null, 0.5, 0.45),            // T11 «Cabbage», septiembre, desierto de California; T22, 0,5-0,8. Aparte desde el 2-1-2027 (decision de Josep)
    judia: c(0.50, 1.05, 0.90, [20, 30, 30, 10], null, null, 0.5, 0.45),              // verde
    calabaza: c(0.50, 1.00, 0.80, [20, 30, 30, 20], null, null, 1.0, 0.35),
    boniato: c(0.50, 1.15, 0.65, [20, 30, 60, 40], null, null, 1.0, 0.65),
    zanahoria: c(0.70, 1.05, 0.95, [30, 40, 60, 20], null, null, 0.5, 0.35),
    ajo: c(0.70, 1.00, 0.70, [20, 35, 110, 45], null, null, 0.3, 0.3),                // T11 no lo trae: fases de la cebolla de otonio (supuesto)
    espinaca: c(0.70, 1.00, 0.95, [20, 20, 25, 5], null, null, 0.3, 0.2),
    apio: c(0.70, 1.05, 1.00, [25, 40, 45, 15], null, null, 0.3, 0.2),
    pepino: c(0.60, 1.00, 0.75, [20, 30, 40, 15], null, null, 0.7, 0.5),              // para fresco
    guisante: c(0.50, 1.15, 1.10, [20, 30, 35, 15], null, null, 0.6, 0.35),           // en verde
    remolacha_mesa: c(0.50, 1.05, 0.95, [15, 25, 20, 10], null, null, 0.6, 0.5),
    maiz_dulce: c(0.30, 1.15, 1.05, [20, 25, 25, 10], null, null, 0.8, 0.5),
    // Perenne: T11, Mediterraneo, febrero (365 dias). La fase inicial es la cosecha de los turiones; el Kc medio, el de la mata que crece despues
    esparrago: c(0.50, 0.95, 0.30, [90, 30, 200, 45], "02-01", null, 1.2, 0.45),
    // Extensivos. Kc final para cosecha mecanizada; donde T12 da un tramo, el medio, y en girasol el alto (el bajo es de secano)
    trigo: c(0.70, 1.15, 0.25, [30, 140, 40, 30], null, null, 1.5, 0.55),             // de invierno, suelo sin helar
    cebada: c(0.30, 1.15, 0.25, [40, 60, 60, 40], null, null, 1.0, 0.55),             // y avena: mismos Kc
    sorgo: c(0.30, 1.05, 0.55, [20, 35, 40, 30], null, null, 1.0, 0.55),              // de grano
    girasol: c(0.35, 1.15, 0.35, [25, 35, 45, 25], null, null, 0.8, 0.45),
    algodon: c(0.35, 1.175, 0.60, [30, 50, 60, 55], null, null, 1.0, 0.65),
    remolacha: c(0.35, 1.20, 0.70, [25, 35, 50, 50], null, null, 0.7, 0.55),          // azucarera
    judia_seca: c(0.40, 1.15, 0.35, [20, 30, 40, 20], null, null, 0.6, 0.45),
    lenteja: c(0.40, 1.10, 0.30, [20, 30, 60, 40], null, null, 0.6, 0.5),
    cacahuete: c(0.40, 1.15, 0.60, [35, 45, 35, 25], null, null, 0.5, 0.5),
    // Raigras para siega: Kc medio con el efecto de los cortes, todo el anio (en invierno puede pasarse)
    pradera: c(0.95, 1.05, 1.00, null, null, null, 0.6, 0.6),
    cesped_frio: c(0.90, 0.95, 0.95, null, null, null, 0.5, 0.4),                     // festuca, raigras, poa
    // Jardin: el Kc sale de JARDIN. Raiz y p no estan en la FAO-56: supuestas, como en hortalizas y arbustos bajos
    j_flores: jardin(0.80, 0.3, 0.3), j_rastreras: jardin(0.50, 0.4, 0.4), j_aromaticas: jardin(0.30, 0.4, 0.5), j_arbustos: jardin(0.50, 0.6, 0.5), j_mixto: jardin(0.55, 0.4, 0.4)
  };
  function jardin(k, zr, p) { return c(k, k, k, null, null, null, zr, p); }
  /* Jardin: Kc = consumo (a) x suelo que tapan las plantas (d) x sitio (m). De menos a mas; `de`, lo que se usa sin tocar nada. ESTIMADOS, no medidos: para que el jardin se vea bien.
   * Cuadro 2 de «Estimacion de las necesidades hidricas de las plantas de jardin», Horticultura 108 (1995), con el metodo del coeficiente de jardin de California
   *   (https://www.mapa.gob.es/ministerio/pags/biblioteca/revistas/pdf_Hort/Hort_1995_108_117_127.pdf): tapizantes, arbustos y plantacion mixta. El tapado a medias es la media de los dos extremos (nuestro).
   * Norma ANSI/ASABE S623, en la Universidad de California: 0,8 flores de temporada, 0,5 vivaces, 0,3 plantas de sitios secos.
   *   (https://ucanr.edu/site/center-landscape-urban-horticulture/using-ansi/asabe-s623-slide-estimate-landscape-water)
   * Las aromaticas no salen en ninguna de las dos con su nombre: 0,3 es el de las plantas de sitios secos, y el romero esta en «bajas» (0,1 a 0,3) en la clasificacion de Murcia (Contreras et al.,
   *   https://core.ac.uk/download/60416992.pdf). Sus otros dos valores son el bajo y el medio de los tapizantes. En flores, d y m son los de los tapizantes (supuesto) */
  var JARDIN = {
    j_flores: { a: [0.5, 0.8], d: [0.5, 0.75, 1], m: [0.5, 1, 1.2] },
    j_rastreras: { a: [0.2, 0.5, 0.7], d: [0.5, 0.75, 1], m: [0.5, 1, 1.2] },
    j_aromaticas: { a: [0.2, 0.3, 0.5], d: [0.5, 0.75, 1], m: [0.5, 1, 1.2] },
    j_arbustos: { a: [0.2, 0.5, 0.7], d: [0.5, 0.75, 1], m: [0.5, 1, 1.3] },
    j_mixto: { a: [0.2, 0.5, 0.9], d: [0.6, 0.85, 1.1], m: [0.5, 1, 1.4] }
  }, JARDIN_DE = { a: 1, d: 2, m: 1 };
  // Lo elegido, { a, d, m } con la posicion en cada lista; lo que falte o no valga, lo de partida
  function jardinDe(clave, j) {
    var o = {}; Object.keys(JARDIN_DE).forEach(function (k) { var v = j && j[k]; o[k] = typeof v === "number" && JARDIN[clave][k][v] !== undefined ? v : JARDIN_DE[k]; });
    return o;
  }
  function conJardin(clave, cultivo, j) {
    if (!Object.prototype.hasOwnProperty.call(JARDIN, clave)) return cultivo;
    var x = JARDIN[clave], e = jardinDe(clave, j), k = x.a[e.a] * x.d[e.d] * x.m[e.m];
    return Object.assign({}, cultivo, { Kc_ini: k, Kc_mid: k, Kc_end: k });
  }
  /* PROPIO: manda sobre ESTUDIADOS, que se queda como en el estudio 05 de Capitulo-2.
   * Olivo: Kc de cada mes y Kr segun el suelo cubierto, del CICYTEX (Perez, Parras, Lara y Prieto, «Manual practico de riego. Olivo de almazara», tablas 1 y 3),
   * ajustados para Extremadura. Decision de Josep, ingeniero agronomo, el 29-12-2026: la fila de la FAO-56 (0,65-0,70-0,70) pide un 30-40 % mas en verano.
   * Las fases a mano: la media es la de julio y agosto, y las de los lados, las de abril y octubre */
  var PROPIO = {
    olivo: { Kc_ini: 0.70, Kc_mid: 0.55, Kc_end: 0.70, mes: [0.75, 0.75, 0.75, 0.70, 0.65, 0.60, 0.55, 0.55, 0.65, 0.70, 0.75, 0.75], fases_dias: null, inicio: null, Kc_fuera_temporada: 0.75, Zr_m: 1.2, p: 0.65 },
    // Norma ANSI/ASABE S623 (Universidad de California), cespedes de uso general: 0,6 y 0,8. Son medias de todo el anio, para California y un aspecto aceptable; no valen para deporte ni golf.
    // La FAO-56 (0,85 y 0,95) es para cesped denso y sin falta de agua. Decision de Josep, ingeniero agronomo, el 2-1-2027
    cesped: c(0.60, 0.60, 0.60, null, null, null, 0.5, 0.5), cesped_frio: c(0.80, 0.80, 0.80, null, null, null, 0.5, 0.4)
  };
  var KR_OLIVO = [0, 0.15, 0.27, 0.38, 0.48, 0.57, 0.65, 0.73, 0.80, 0.86, 0.91, 0.95, 0.99];      // de 5 en 5 % de suelo cubierto; mas del 60 %: 1
  // Para comparar: FAO-56, T12, nota 24 (Pastor y Orgaz, 1994), olivares de Espana con el 60 % de suelo cubierto
  var FAO_MES = { olivo: [0.50, 0.50, 0.65, 0.60, 0.55, 0.50, 0.45, 0.45, 0.55, 0.60, 0.65, 0.50] };
  function de(clave) { return [PROPIO, EXTRA, ESTUDIADOS].reduce(function (x, l) { return x || (Object.prototype.hasOwnProperty.call(l, clave) ? l[clave] : null); }, null); }
  // De donde sale el Kc de los que no son de la FAO-56 (textos como_f_*)
  var FUENTE = { olivo: "olivo", granado: "ivia", caqui: "ivia", higuera: "higuera", pistacho: "pistacho", nogal: "nogal", algarrobo: "algarrobo", ajo: "ajo", cesped: "cesped", cesped_frio: "cesped", j_flores: "jardin", j_rastreras: "jardin", j_aromaticas: "jardin", j_arbustos: "jardin", j_mixto: "jardin" };
  /* Riego deficitario: parte de las necesidades que se da en cada epoca, segun ensayos. [desde, hasta, parte], MM-DD incluidos; fuera de ellas, todo.
   * vina: CICYTEX, Manual practico de riego de vid para vinificacion, tabla 3 (Extremadura): antes y despues del envero. No da fecha: el cambio a 1 de agosto es el de su tabla 4.
   * almendro: IFAPA, recomendaciones de riego del almendro, estrategia RDC_1: 50 % en el llenado; critico de marzo a mediados de mayo y en septiembre y octubre.
   *   Se aplica al Kc de referencia de ese manual (KC_VINA), no al de la FAO-56, que es mas bajo: si no, se recortaria dos veces.
   * olivo, solo de almazara: Alegre et al. (2001), Arbequina en Les Garrigues, en Pastor, Vega e Hidalgo (IFAPA): 50 % de principio de julio a mitad de septiembre, sin perder produccion media.
   * Los Kc a los que se aplican son de cultivo sin estres. Sin validar en campo con la app */
  var DEFICIT = {
    vina: { producir: [["04-01", "07-31", 0.7], ["08-01", "10-31", 0.4]], calidad: [["04-01", "07-31", 0.2], ["08-01", "10-31", 0.35]] },
    almendro: { si: [["05-16", "08-31", 0.5]] },
    olivo: { si: [["07-01", "09-15", 0.5]] }
  };
  var KC_VINA = [0.2, 0.2, 0.2, 0.25, 0.55, 0.85, 0.85, 0.95, 0.90, 0.80, 0.2, 0.2];      // CICYTEX, tabla 4, sin limitaciones, de abril a octubre; el resto, el 0,20 de invierno de la app
  /* Envero de partida, MM-DD. Generico: 1 de agosto (el de Lleida). A menos de 100 km de un sitio con fecha publicada, la suya:
   * Badajoz, Tempranillo, 15 y 19 de julio de 2009 y 2010 (https://pmc.ncbi.nlm.nih.gov/articles/PMC9182882); Lleida, Tempranillo, dia 213 de media en 2018-2020 (https://doi.org/10.1007/s00271-023-00855-w).
   * Al encontrar mas fechas, se anaden aqui. El punto de cada sitio es el de su capital, aproximado */
  var ENVEROS = [{ k: "badajoz", lat: 38.88, lon: -6.97, f: "07-17" }, { k: "lleida", lat: 41.62, lon: 0.62, f: "08-01" }], ENVERO = "08-01", KM_ENVERO = 100;
  function envero(lat, lon) {
    var x = ENVEROS.filter(function (e) { var y = (e.lat - lat) * 111.2, z = (e.lon - lon) * 111.2 * Math.cos(lat * Math.PI / 180); return Math.sqrt(y * y + z * z) <= KM_ENVERO; })[0];
    return { f: x ? x.f : ENVERO, k: x ? x.k : "" };
  }
  // Fecha escrita por el usuario; fuera de junio a septiembre no es un envero y no se usa
  function enveroOk(f) { return typeof f === "string" && /^0[6-9]-([0-2]\d|3[01])$/.test(f) && f > "06-01" && f <= "09-30" ? f : ""; }
  // Epocas y partes de los ensayos para un sector. En vina, el cambio cae en la fecha de envero
  function recortes(s) {
    var l = Object.prototype.hasOwnProperty.call(DEFICIT, s.cultivo) && DEFICIT[s.cultivo][s.rdc]; if (!l || s.cultivo !== "vina") return l || null;
    var f = enveroOk(s.envero) || ENVERO, antes = new Date(Date.parse("2027-" + f) - DIA).toISOString().slice(5, 10);
    return [[l[0][0], antes, l[0][2]], [f, l[1][1], l[1][2]]];
  }
  var TOPES = [10, 20, 30, 40, 50, 60, 70, 80], TOPE = 50, COPA_JOVEN = 35;      // recorte maximo, en %; la copa de arboles jovenes a los que no se recorta
  /* Epocas puestas por el usuario con su tecnico (s.epocas): [desde, hasta, recorte en %]. Mandan sobre las de los ensayos y no llevan maximo.
   * epocas() da por buenas las que se pueden usar; si dos se pisan vale la primera, y una que acaba antes de empezar pasa de un anio al siguiente.
   * Con s.rdc = "libre" valen en cualquier cultivo de regadio, sobre el Kc de siempre y sin ensayo detras: el tanto por ciento es del usuario */
  var DIAS_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], MAX_EPOCAS = 6;
  function mmdd(m, d) { m = Math.max(1, Math.min(12, m)); d = Math.max(1, Math.min(DIAS_MES[m - 1], d)); return (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d; }
  function dentro(x, m) { return x[0] <= x[1] ? m >= x[0] && m <= x[1] : m >= x[0] || m <= x[1]; }
  function pisan(x, y) { return dentro(x, y[0]) || dentro(y, x[0]); }
  function epocas(l) {
    var f = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
    return (Array.isArray(l) ? l : []).filter(function (x) { return Array.isArray(x) && f.test(x[0]) && f.test(x[1]) && isFinite(x[2]); }).slice(0, MAX_EPOCAS)
      .map(function (x) { return [x[0], x[1], Math.round(Math.max(0, Math.min(100, +x[2])))]; });
  }
  // Para empezar a ajustar: lo que la app aplica ahora, con su maximo y sin recortar en arboles jovenes
  function epocasDe(s) { return recortes(s).map(function (x) { return [x[0], x[1], Math.round((1 - parte(Object.assign({}, s, { epocas: null }), "2027-" + x[0])) * 100)]; }); }
  // Con el ancho medido (s.c) no se supone que el arbol es joven: puede ser adulto y estar muy separado. En vina, tener poca copa es lo normal
  function joven(s) { return s.cultivo !== "vina" && !(s.c > 0 && s.sistema === "goteo") && s.copa > 0 && s.copa <= COPA_JOVEN; }
  // Parte de las necesidades que se da el dia d. s: { cultivo, rdc, tope, copa, epocas }
  function parte(s, d) {
    var e = recortes(s), m = d.slice(5);
    if ((e || s.rdc === "libre") && s.epocas) { var y = s.epocas.filter(function (x) { return dentro(x, m); })[0]; return y ? 1 - y[2] / 100 : 1; }
    if (!e || joven(s)) return 1;
    var f = e.filter(function (x) { return m >= x[0] && m <= x[1]; })[0];
    return f ? Math.max(f[2], 1 - (s.tope || TOPE) / 100) : 1;
  }
  // Orden y grupos de las listas de la app
  var GRUPOS = [["arboles", ["citricos", "almendro", "olivo", "vina", "uva_mesa", "algarrobo", "higuera", "granado", "caqui", "frutal_hueso", "frutal_pepita", "aguacate", "pistacho", "nogal"]],
    ["huerta", ["tomate_verano", "patata", "cebolla", "lechuga", "pimiento", "berenjena", "calabacin", "calabaza", "melon", "sandia", "col", "repollo", "alcachofa", "haba", "judia", "guisante", "boniato", "zanahoria", "remolacha_mesa", "ajo", "espinaca", "apio", "pepino", "esparrago", "maiz_dulce"]],
    ["campo", ["trigo", "cebada", "maiz", "sorgo", "alfalfa", "pradera", "girasol", "algodon", "remolacha", "cacahuete", "judia_seca", "lenteja"]],
    ["jardin", ["cesped", "cesped_frio", "j_flores", "j_rastreras", "j_aromaticas", "j_arbustos", "j_mixto"]]];
  var ANUALES = { tomate_verano: 1, patata: 1, cebolla: 1, lechuga: 1, pimiento: 1, melon: 1, sandia: 1, calabacin: 1, maiz: 1, alcachofa: 1, haba: 1, berenjena: 1, col: 1, repollo: 1, judia: 1, calabaza: 1, boniato: 1,
    zanahoria: 1, ajo: 1, espinaca: 1, apio: 1, pepino: 1, guisante: 1, remolacha_mesa: 1, maiz_dulce: 1, trigo: 1, cebada: 1, sorgo: 1, girasol: 1, algodon: 1, remolacha: 1, judia_seca: 1, lenteja: 1, cacahuete: 1 };
  /* Fases segun el mes de siembra o trasplante: otras filas de T11, solo donde la tabla da otra duracion para esa epoca.
   * De clima mediterraneo si la hay; si no, de clima arido o de California. Los meses sin fila propia usan la de arriba. Son una guia: la FAO pide datos locales */
  var EPOCAS = {
    lechuga: [[[11, 12, 1], [30, 40, 25, 10]], [[2], [35, 50, 45, 10]], [[10], [25, 35, 30, 10]]],
    cebolla: [[[10, 11, 12, 1], [20, 35, 110, 45]]],
    pimiento: [[[10], [30, 40, 110, 30]]],
    melon: [[[12, 1], [30, 45, 65, 20]]],
    tomate_verano: [[[10, 11], [35, 45, 70, 30]]],
    haba: [[[10, 11, 12], [90, 45, 40, 0]]],
    col: [[[2], [25, 35, 25, 10]], [[9], [35, 50, 40, 15]], [[10, 11], [30, 35, 90, 40]]],
    // Las filas de «Crucifers» del Mediterraneo juntan todas las coles: el repollo, que es de los largos, solo toma la de octubre y noviembre
    repollo: [[[10, 11], [30, 35, 90, 40]]],
    judia: [[[8, 9], [15, 25, 25, 10]]],
    zanahoria: [[[10], [30, 50, 90, 30]]],
    espinaca: [[[11], [20, 30, 40, 10]]],
    apio: [[[10], [25, 40, 95, 20]], [[1], [30, 55, 105, 20]]],
    pepino: [[[11, 2], [25, 35, 50, 20]]],
    remolacha_mesa: [[[2, 3], [25, 30, 25, 10]]],
    trigo: [[[12], [20, 60, 70, 30]], [[3, 4], [20, 25, 60, 30]]],
    cebada: [[[12], [20, 50, 60, 30]], [[3, 4], [20, 25, 60, 30]]],
    remolacha: [[[9], [25, 65, 100, 65]], [[11], [45, 75, 80, 30]], [[3], [30, 45, 90, 15]]],
    lenteja: [[[10, 11], [25, 35, 70, 40]]]
  };
  function conEpoca(clave, cultivo, inicio) {
    var mes = inicio ? +inicio.slice(5, 7) : 0, f = (EPOCAS[clave] || []).filter(function (x) { return x[0].indexOf(mes) >= 0; })[0];
    return f ? Object.assign({}, cultivo, { fases_dias: f[1] }) : cultivo;
  }
  /* «Ya cubre el suelo» en la fecha `pleno`: el pleno desarrollo empieza ese dia y lo anterior se estira o se encoge en proporcion.
   * Las fases media y final conservan su duracion, asi que el final se mueve lo mismo */
  function conPleno(cultivo, inicio, pleno) {
    var f = cultivo.fases_dias, n = Math.round((Date.parse(pleno) - Date.parse(inicio)) / DIA), a = Math.round(n * f[0] / (f[0] + f[1]));
    return n < 2 ? cultivo : Object.assign({}, cultivo, { fases_dias: [a, n - a, f[2], f[3]] });
  }
  /* Suelo cubierto (%) con copas de `c` metros en un marco a x b: circulos y, si las de la fila se tocan, como mucho una franja de ese ancho.
   * En vina, siempre la franja: en espaldera la vegetacion de la fila es seguida */
  function cubierto(clave, c, a, b) {
    var franja = c / Math.max(a, b) * 100;
    return !(c > 0 && a > 0 && b > 0) ? 0 : Math.min(100, franja, clave === "vina" || clave === "uva_mesa" ? 100 : Math.PI * c * c / 4 / (a * b) * 100);
  }
  /* Copa. Olivo: Kr del CICYTEX; sin copa, la de 50 % (la fila de la FAO-56 es de 40 a 60 %). Vina: Kc por suelo cubierto de Pereira et al. (2023, https://doi.org/10.1007/s00271-023-00901-7,
   * tabla 3), interpolado entre los centros de sus tramos, y sin copa la fila de la FAO-56. El resto: ref = suelo cubierto al que se refiere el Kc de la tabla; h = altura (T12).
   * Citricos: T12 da Kc y T22 raices (extremo inferior) para 20, 50 y 70 % de copa, y se interpola. El resto: factor de la ec. 98 de FAO-56 relativo al de ref,
   * con Kc minimo 0,15. Algarrobo: Kr = 2 x suelo cubierto, maximo 1 (IFAPA, el mismo de arboles.js); la tabla no dice con que copa, el 50 % es un supuesto.
   * La ec. 98 es para Kcb; usarla con el Kc unico es una simplificacion de esta app, sin validar en campo. */
  var ARBOLES = { citricos: {}, algarrobo: {}, almendro: { ref: 0.7, h: 5 }, olivo: {}, vina: {}, uva_mesa: { ref: 0.5, h: 2 }, frutal_hueso: { ref: 0.7, h: 3 },
    frutal_pepita: { ref: 0.7, h: 4 }, aguacate: { ref: 0.7, h: 3 },
    // granado: ref de Intrigliolo et al. (2019). Higuera: ref deducida de Pereira et al. (2024), 0,60 con 20-30 % y 0,80 con 30-50 %. El resto, supuesta como en los demas frutales
    granado: { ref: 0.56, h: 3 }, higuera: { ref: 0.3, h: 2 }, caqui: { ref: 0.7, h: 4 }, pistacho: { ref: 0.7, h: 4 }, nogal: { ref: 0.7, h: 4.5 } };
  var COPAS = [20, 35, 50, 70];
  var CIT = [[20, 0.50, 0.45, 0.55, 0.8], [50, 0.65, 0.60, 0.65, 1.1], [70, 0.70, 0.65, 0.70, 1.2]];

  var VID = [[7.5, 0.30, 0.35, 0.30], [25, 0.35, 0.60, 0.40], [42.5, 0.40, 0.80, 0.55], [57.5, 0.40, 0.95, 0.65], [70, 0.45, 1.05, 0.70]];
  function interpola(t, x) {         // filas de t = [x, valores...]; fuera de la tabla, el extremo
    x = Math.max(t[0][0], Math.min(t[t.length - 1][0], x));
    var i = 0; while (i < t.length - 2 && x > t[i + 1][0]) i++;
    var w = (x - t[i][0]) / (t[i + 1][0] - t[i][0]);
    return t[i].slice(1).map(function (v, j) { return v + w * (t[i + 1][j + 1] - v); });
  }
  function krOlivo(copa) { var x = Math.min(60, copa > 0 ? copa : 50) / 5, i = Math.min(11, Math.floor(x)); return copa > 60 ? 1 : KR_OLIVO[i] + (x - i) * (KR_OLIVO[i + 1] - KR_OLIVO[i]); }
  // Vina con riego deficitario: el Kc del manual. Con poca copa baja como lo hace el de Pereira et al. respecto a 0,95 (decision de esta app)
  function vinaManual(cultivo, copa) {
    var f = copa > 0 ? Math.min(1, interpola(VID, copa)[1] / 0.95) : 1;
    return Object.assign({}, cultivo, { Kc_ini: 0.25 * f, Kc_mid: 0.90 * f, Kc_end: 0.80 * f, mes: KC_VINA.map(function (k) { return k * f; }) });
  }
  /* Vina sin decir la copa: de partida la FAO-56 (T12: 0,30-0,70-0,45), y otros valores publicados para elegir (s.fk). Decision de Josep, ingeniero agronomo, el 29-12-2026.
   * cicytex: KC_VINA, espaldera adulta sin limitaciones, Extremadura.
   * cajamar: Buesa et al. (2017), «Manejo del agua y la vegetacion en el vinedo mediterraneo», Cajamar, Documentos Tecnicos 10, tablas 3 y 6 (Requena, maximizar produccion;
   *   la 9, de Ontur, igual). Ya llevan dentro el riego deficitario. https://core.ac.uk/download/480703149.pdf . Diciembre, 0; noviembre, 0,2 solo en la 3 y la 9.
   * Para contrastar la FAO-56: lisimetro de Albacete, maximos de 0,75, 0,60 y 0,70 con el 45, 33 y 40 % de suelo cubierto (Lopez-Urrea et al., 2012, https://doi.org/10.1016/j.agwat.2012.05.009) */
  var KC_VINAS = { cicytex: KC_VINA, cajamar: [0, 0, 0, 0.2, 0.3, 0.4, 0.6, 0.6, 0.4, 0.3, 0.2, 0] };
  function vinaDe(cultivo, k) {
    var m = Object.prototype.hasOwnProperty.call(KC_VINAS, k) && KC_VINAS[k];
    return m ? Object.assign({}, cultivo, { Kc_ini: m[3], Kc_mid: (m[6] + m[7]) / 2, Kc_end: m[9], mes: m }) : cultivo;
  }
  function kd(f, h) { return Math.min(1, 2 * f, Math.pow(f, 1 / (1 + h))); }
  function conCopa(clave, cultivo, copa) {
    var a = ARBOLES[clave];
    if (clave === "algarrobo") {
      var ka = copa > 0 ? Math.min(1, copa / 50) : 1, g = Object.assign({}, cultivo, { mes: cultivo.mes.map(function (k) { return k * ka; }) });
      ["Kc_ini", "Kc_mid", "Kc_end"].forEach(function (k) { g[k] *= ka; });
      return g;
    }
    if (clave === "olivo") {
      var kr = krOlivo(copa), q = Object.assign({}, cultivo);
      ["Kc_ini", "Kc_mid", "Kc_end", "Kc_fuera_temporada"].forEach(function (k) { q[k] *= kr; });
      q.mes = q.mes && q.mes.map(function (k) { return k * kr; });
      return q;
    }
    if (!a || !(copa > 0)) return cultivo;
    var o = Object.assign({}, cultivo);
    if (clave === "vina") { interpola(VID, copa).forEach(function (v, j) { o[["Kc_ini", "Kc_mid", "Kc_end"][j]] = v; }); return o; }
    if (clave === "citricos") {
      var x = Math.max(20, Math.min(70, copa)), i = x <= 50 ? 0 : 1, w = (x - CIT[i][0]) / (CIT[i + 1][0] - CIT[i][0]);
      ["Kc_ini", "Kc_mid", "Kc_end", "Zr_m"].forEach(function (k, j) { o[k] = CIT[i][j + 1] + w * (CIT[i + 1][j + 1] - CIT[i][j + 1]); });
      return o;
    }
    var f = Math.min(1, kd(copa / 100, a.h) / kd(a.ref, a.h)), baja = function (v) { return Math.min(v, 0.15 + Math.max(0, v - 0.15) * f); };
    ["Kc_ini", "Kc_mid", "Kc_end", "Kc_fuera_temporada"].forEach(function (k) { if (typeof o[k] === "number") o[k] = baja(o[k]); });
    if (o.mes) o.mes = o.mes.map(baja);
    return o;
  }

  function kcDia(cu, k) {            // k = dia del ciclo (1 = inicio); null fuera del ciclo. Igual que balance._season_kc del 05
    var f = cu.fases_dias, a = f[0], b = a + f[1], m = b + f[2], e = m + f[3];
    if (k < 1 || k > e) return null;
    if (k <= a) return cu.Kc_ini;
    if (k <= b) return cu.Kc_ini + (cu.Kc_mid - cu.Kc_ini) * (k - a) / f[1];
    if (k <= m) return cu.Kc_mid;
    return cu.Kc_mid + (cu.Kc_end - cu.Kc_mid) * (k - m) / f[3];
  }
  // Dia del ciclo (1 = inicio). inicio: fecha de siembra del usuario o vacio para el calendario del cultivo
  function diaCiclo(cu, d, inicio) { return Math.round((Date.parse(d) - Date.parse(inicio || d.slice(0, 4) + "-" + cu.inicio)) / DIA) + 1; }
  /* Raiz (m) de los anuales en cada dia: 0,15 m en la fase inicial, crece en la de desarrollo y es la de la tabla desde el pleno desarrollo.
   * FAO-56, anexo 8, ec. 8-1 y 8-2: crece en proporcion al Kc, y de 0,15 a 0,20 m al sembrar. Sin validar en campo. */
  var ZR_SIEMBRA = 0.15;
  function raices(cu, dias, inicio, fase) {
    var a = cu.fases_dias[0], des = cu.fases_dias[1], deFase = { inicial: 0, desarrollo: 0.5, media: 1, final: 1, fuera: 1 };
    return dias.map(function (d) {
      var x = fase in deFase ? deFase[fase] : Math.max(0, Math.min(1, (diaCiclo(cu, d, inicio) - a) / des));
      return ZR_SIEMBRA + (cu.Zr_m - ZR_SIEMBRA) * x;
    });
  }
  // Kc de cada dia (ISO). inicio: fecha de siembra del usuario (AAAA-MM-DD) o vacio para el calendario del cultivo
  function kcSerie(cu, dias, inicio) {
    if (cu.mes) return dias.map(function (d) { return cu.mes[+d.slice(5, 7) - 1]; });
    if (!cu.fases_dias) return dias.map(function () { return cu.Kc_mid; });
    var total = cu.fases_dias.reduce(function (s, v) { return s + v; }, 0), fuera = typeof cu.Kc_fuera_temporada === "number" ? cu.Kc_fuera_temporada : null;
    return dias.map(function (d) {
      var v = kcDia(cu, diaCiclo(cu, d, inicio));
      return v !== null ? v : fuera !== null ? fuera : total >= 365 ? cu.Kc_end : null;
    });
  }
  /* Codigo de producto de SIGPAC -> cultivo de la app (codigossigpac/cod_producto.json del FEGA, leido el 28-12-2026).
   * Solo los que son claramente el mismo cultivo; las mezclas y lo demas quedan sin proponer */
  var DECLARADO = {};
  [["citricos", 204, 205, 206, 207, 208, 209, 210, 356, 911, 915, 1005, 1011], ["almendro", 104], ["olivo", 101], ["vina", 102], ["uva_mesa", 103, 221], ["algarrobo", 122], ["higuera", 218], ["granado", 217], ["caqui", 213], ["pistacho", 124], ["nogal", 112],
    ["alcachofa", 164], ["berenjena", 162], ["col", 154, 160], ["repollo", 172, 173, 174], ["judia", 180], ["calabaza", 185], ["boniato", 121], ["tomate_verano", 197, 198],
    ["frutal_hueso", 105, 106, 107, 110, 111, 201, 202, 437, 506, 1070, 1071, 1072, 1073], ["frutal_pepita", 108, 109, 211, 909], ["aguacate", 343], ["patata", 99],
    ["cebolla", 157, 167], ["lechuga", 155], ["pimiento", 98, 152, 182], ["melon", 153], ["sandia", 156], ["calabacin", 163], ["maiz", 4, 585], ["alfalfa", 60],
    ["maiz_dulce", 326], ["trigo", 1, 3], ["cebada", 5, 8], ["sorgo", 7], ["girasol", 33], ["lenteja", 51], ["pradera", 69, 78, 524, 525, 526], ["algodon", 81, 599, 601], ["remolacha", 590], ["cacahuete", 87],
    ["apio", 158], ["pepino", 165], ["ajo", 169], ["zanahoria", 178], ["espinaca", 183], ["remolacha_mesa", 327], ["esparrago", 279], ["judia_seca", 49]
  ].forEach(function (x) { x.slice(1).forEach(function (k) { DECLARADO[k] = x[0]; }); });
  return { JARDIN: JARDIN, jardinDe: jardinDe, conJardin: conJardin, de: de, FAO_MES: FAO_MES, recortes: recortes, pisan: pisan, joven: joven, envero: envero, enveroOk: enveroOk, ENVERO: ENVERO, cubierto: cubierto, vinaManual: vinaManual, KC_VINAS: KC_VINAS, vinaDe: vinaDe, DECLARADO: DECLARADO, FUENTE: FUENTE, GRUPOS: GRUPOS, DEFICIT: DEFICIT, TOPES: TOPES, TOPE: TOPE, COPA_JOVEN: COPA_JOVEN, MAX_EPOCAS: MAX_EPOCAS, mmdd: mmdd, epocas: epocas, epocasDe: epocasDe, parte: parte, ESTUDIADOS: ESTUDIADOS, EXTRA: EXTRA, ANUALES: ANUALES, ARBOLES: ARBOLES, COPAS: COPAS, conCopa: conCopa, conEpoca: conEpoca, conPleno: conPleno, diaCiclo: diaCiclo, kcSerie: kcSerie, raices: raices };
});
