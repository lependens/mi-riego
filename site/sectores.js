/* Riego por sectores de «Mis parcelas»: de la necesidad semanal (balance.js) a horas de riego.
 * Se ejecuta en el navegador y en los tests con node. No cambia el balance: lo usa.
 *  - Goteo: litros por planta = mm brutos x (filas x plantas); caudal = goteros x L/h.
 *  - Aspersion: el marco es el de los aspersores; caudal = L/h de cada uno.
 *  - A manta: superficie del sector (m2) y caudal total (m3/h).
 *  - Copa: el Kc de los arboles y la vina depende del suelo que cubre la copa (cultivos.js): en goteo, del ancho medido y el marco; si no, a ojo.
 *  - Vina sin copa: Kc de la FAO-56 o el publicado que elija el usuario (s.fk, cultivos.js).
 *  - Reserva del invierno (s.res, reserva.js): apagada de partida; en los que no son anuales, agua que ya habia en el suelo antes de la semana pasada.
 *  - Kc del tecnico (s.kc, 12 meses): se usa tal cual, sin copa ni fase.
 *  - Criterio del tecnico (s.cri): Kc de los anuales, agua del suelo, raiz y p de esa zona, con su fecha y su motivo. Ver criDe().
 *  - Suelo sin elegir o «no lo se»: se cuenta el arenoso, el que menos agua guarda.
 *  - Anuales: la raiz crece desde la siembra (cultivos.js) y la lluvia, la de la semana pasada y la de esta, solo cuenta hasta el agua
 *    que alcanza. balance.js no pone ese tope a la de esta semana; en los demas cultivos se sigue igual.
 *  - Riego ya apuntado esta semana: se descuenta (en mm brutos) y lo que falta se reparte en los dias que quedan.
 *    Lo regado la semana pasada no entra: se supone que cubrio lo que tocaba, como en la pagina de datos.
 *  - Lluvia medida por el usuario: sustituye a la de los datos en ese dia, tambien la de hoy.
 *  - Horas de cada riego = litros / caudal / numero de riegos de la semana, redondeadas a 5 minutos
 *    (a 1 minuto si son menos de 30: en riegos cortos, 5 minutos de mas pueden ser el doble de agua).
 *  - Tandas: un riego largo se parte sin cambiar el agua de la semana. Manda el maximo de horas seguidas del usuario (s.max) y, en goteo,
 *    lo que cabe en las raices (topeSuelo). Antes que partir un dia se proponen mas dias: ver plan().
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./balance.js"), require("./cultivos.js"), require("./goteros.js"), require("./reserva.js"));
  else root.Sectores = factory(root.Balance, root.Cultivos, root.Goteros, root.Reserva);
})(typeof self !== "undefined" ? self : this, function (Balance, Cultivos, Goteros, Reserva) {
  "use strict";

  // Datos semanales de Capitulo-2, contrato v1 (prototipo_web/CONTRATO_DATOS.md de ese repo). Las regiones, sus limites y sus
  // errores salen de indice.json: aqui no se copian. «region», en todo el fichero, es una entrada de esa lista.
  var DATOS = "https://lependens.github.io/Capitulo-2/data/v1/", CONTRATO = 1;
  // Solo para descartar coordenadas imposibles al leer lo guardado: no dice donde hay datos
  var ESPANA = { oeste: -19, sur: 27, este: 5, norte: 44.5 };
  var KM_ESTACION = 1.0;
  var MM_MINIMO = 1;            // por debajo de 1 mm en toda la semana no se piden riegos
  // Dias que se marcan al elegir cuantos riegos se dan (lunes = 0)
  var REPARTO = { 1: [0], 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 5], 5: [0, 1, 3, 4, 6], 6: [0, 1, 2, 3, 4, 5], 7: [0, 1, 2, 3, 4, 5, 6] };
  // Marcos e instalaciones de partida: solo rellenan el formulario; cada usuario pone los suyos
  var PARTIDA = {
    citricos: { sistema: "goteo", a: 6, b: 4, g: 8, q: 4 }, almendro: { sistema: "goteo", a: 7, b: 6, g: 8, q: 4 },
    olivo: { sistema: "goteo", a: 7, b: 5, g: 6, q: 4 }, vina: { sistema: "goteo", a: 2.5, b: 1.2, g: 2, q: 2 },
    tomate_verano: { sistema: "goteo", a: 1.5, b: 0.4, g: 1, q: 2 }, cesped: { sistema: "aspersion", a: 5, b: 5, g: 1, q: 300 },
    frutal_hueso: { sistema: "goteo", a: 5, b: 3, g: 6, q: 4 }, frutal_pepita: { sistema: "goteo", a: 4, b: 1.5, g: 3, q: 4 },
    aguacate: { sistema: "goteo", a: 6, b: 4, g: 10, q: 4 }, alfalfa: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    patata: { sistema: "goteo", a: 0.8, b: 0.3, g: 1, q: 2 }, cebolla: { sistema: "goteo", a: 0.5, b: 0.3, g: 1, q: 2 },
    lechuga: { sistema: "goteo", a: 0.5, b: 0.3, g: 1, q: 2 }, pimiento: { sistema: "goteo", a: 1, b: 0.4, g: 1, q: 2 },
    melon: { sistema: "goteo", a: 2, b: 1, g: 2, q: 2 }, sandia: { sistema: "goteo", a: 2.5, b: 1, g: 2, q: 2 },
    calabacin: { sistema: "goteo", a: 1.5, b: 0.8, g: 2, q: 2 }, maiz: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    uva_mesa: { sistema: "goteo", a: 3, b: 2.5, g: 4, q: 4 }, granado: { sistema: "goteo", a: 5, b: 4, g: 8, q: 4 },
    caqui: { sistema: "goteo", a: 5, b: 4, g: 8, q: 4 }, higuera: { sistema: "goteo", a: 6, b: 5, g: 8, q: 4 },
    pistacho: { sistema: "goteo", a: 7, b: 6, g: 8, q: 4 }, nogal: { sistema: "goteo", a: 7, b: 7, g: 12, q: 4 },
    algarrobo: { sistema: "goteo", a: 8, b: 8, g: 8, q: 4, secano: true }, alcachofa: { sistema: "goteo", a: 1.5, b: 0.8, g: 2, q: 2 },
    haba: { sistema: "goteo", a: 0.8, b: 0.3, g: 1, q: 2 }, berenjena: { sistema: "goteo", a: 1.2, b: 0.5, g: 1, q: 2 },
    col: { sistema: "goteo", a: 0.8, b: 0.4, g: 1, q: 2 }, repollo: { sistema: "goteo", a: 0.8, b: 0.4, g: 1, q: 2 }, judia: { sistema: "goteo", a: 1, b: 0.3, g: 1, q: 2 },
    calabaza: { sistema: "goteo", a: 2.5, b: 1, g: 2, q: 2 }, boniato: { sistema: "goteo", a: 1, b: 0.3, g: 1, q: 2 },
    zanahoria: { sistema: "goteo", a: 0.5, b: 0.1, g: 1, q: 2 },
    ajo: { sistema: "goteo", a: 0.5, b: 0.15, g: 1, q: 2 },
    espinaca: { sistema: "goteo", a: 0.5, b: 0.2, g: 1, q: 2 },
    apio: { sistema: "goteo", a: 0.6, b: 0.3, g: 1, q: 2 },
    pepino: { sistema: "goteo", a: 1.5, b: 0.5, g: 1, q: 2 },
    guisante: { sistema: "goteo", a: 1, b: 0.2, g: 1, q: 2 },
    remolacha_mesa: { sistema: "goteo", a: 0.5, b: 0.2, g: 1, q: 2 },
    maiz_dulce: { sistema: "goteo", a: 0.8, b: 0.25, g: 1, q: 2 },
    esparrago: { sistema: "goteo", a: 1.5, b: 0.3, g: 1, q: 2 },
    trigo: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    cebada: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    sorgo: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    pradera: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    remolacha: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    lenteja: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    judia_seca: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    cacahuete: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    girasol: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 },
    algodon: { sistema: "goteo", a: 0.95, b: 0.2, g: 1, q: 2 },
    cesped_frio: { sistema: "aspersion", a: 5, b: 5, g: 1, q: 300 },
    j_flores: { sistema: "goteo", a: 0.3, b: 0.3, g: 1, q: 2 },
    j_rastreras: { sistema: "goteo", a: 0.5, b: 0.5, g: 1, q: 2 },
    j_aromaticas: { sistema: "goteo", a: 0.8, b: 0.5, g: 1, q: 2 },
    j_arbustos: { sistema: "goteo", a: 1, b: 1, g: 2, q: 2 },
    j_mixto: { sistema: "goteo", a: 0.5, b: 0.3, g: 1, q: 2 }
  };

  function km(lat1, lon1, lat2, lon2) {
    var r = Math.PI / 180, dp = (lat2 - lat1) * r, dl = (lon2 - lon1) * r;
    var a = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * 6371 * Math.asin(Math.sqrt(a));
  }

  function dentro(b, lat, lon) { return lat >= b.sur && lat <= b.norte && lon >= b.oeste && lon <= b.este; }
  function enEspana(lat, lon) { return dentro(ESPANA, lat, lon); }
  /* Region de un sitio, o null si no cae en ninguna caja. La caja solo descarta: si cae en varias, gana la region del punto mas cercano
   * (contrato). Si ese punto queda a mas de su max_km, puntoDe no lo da y el sitio esta fuera de zona. datos: ficheros ya leidos, por id.
   * Un punto a mas del max_km de su region no quita el sitio a otra que si llega. Mientras falte alguno por leer no se elige: se devuelve esa region y
   * sinDatos dice «cargando». Una region caida (no disponible o con error) no apaga a sus vecinas: solo se devuelve si ninguna otra tiene un punto a menos de su max_km. */
  function regionDe(regiones, lat, lon, datos) {
    var l = regiones.filter(function (r) { return dentro(r.bbox, lat, lon); });
    if (l.length < 2) return l[0] || null;
    var falta = null, caida = null, mejor = null, md = Infinity, llega = false;
    l.forEach(function (r) {
      var d = datos && datos[r.id];
      if (r.disponible !== true || d === "error") { caida = caida || r; return; }
      if (!d) { falta = falta || r; return; }
      var c = cerca(d, lat, lon).km, si = c <= r.max_km; if (si === llega ? c < md : si) { md = c; mejor = r; llega = si; }
    });
    return falta || (caida && !llega ? caida : mejor);
  }

  // indice.json: null si no es de este contrato. Una region sin limites o sin fichero no se puede usar y se descarta
  function indice(x) {
    if (!x || x.contrato !== CONTRATO || !Array.isArray(x.regiones)) return null;
    var l = x.regiones.filter(function (r) {
      return r && r.bbox && ["oeste", "sur", "este", "norte"].every(function (k) { return typeof r.bbox[k] === "number"; }) && r.max_km > 0 && /^[\w-]+\.json$/.test(r.fichero);
    });
    return l.length ? Object.assign({}, x, { regiones: l }) : null;
  }
  function datosOk(d, region) {
    return !!d && d.contrato === CONTRATO && d.region === region.id && Array.isArray(d.dias_semana) && d.dias_semana.length === 7 && Array.isArray(d.puntos) && !!d.estaciones && !!d.suelos;
  }
  /* Por que no se puede dar una cantidad, o null si se puede. hoy: AAAA-MM-DD en Madrid.
   * fuera | sin_region | cargando | error | espera (aun no han salido los de esta semana) | caducado (de hace mas de una semana)
   * atrasado (de esta semana, pero calculados hace mas de MAX_ATRASO dias): puede haber llovido despues. Si el usuario ha apuntado la lluvia de esos dias (mia: { fecha: mm }), si se puede.
   * El limite es el de la alarma de Capitulo-2 (publicar_v1.py); decision de Josep, ingeniero agronomo, el 31-12-2026 */
  var ATRASO = 2, MAX_ATRASO = 3;
  function atraso(d, hoy) { return d && fechaOk(d.fecha_calculo) ? Math.max(0, Math.round((Date.parse(hoy) - Date.parse(d.fecha_calculo)) / 864e5)) : 0; }      // dias desde el ultimo calculo
  // Queda algun dia desde el calculo hasta ayer sin lluvia apuntada
  function faltaLluvia(d, hoy, mia) { return (d.dias_pasada || []).concat(d.dias_semana).some(function (f) { return f >= d.fecha_calculo && f < hoy && !(mia && propia(mia, f)); }); }
  function sinDatos(region, d, hoy, mia) {
    if (!region) return "fuera";
    if (region.disponible !== true) return "sin_region";
    if (!d) return "cargando";
    if (d === "error") return "error";
    if (d.dias_semana.indexOf(hoy) >= 0) {
      return atraso(d, hoy) > MAX_ATRASO && faltaLluvia(d, hoy, mia) ? "atrasado" : null;
    }
    return Date.parse(hoy) - Date.parse(d.dias_semana[6]) > 7 * 864e5 ? "caducado" : "espera";
  }

  // La estacion SiAR a menos de 1 km y el punto de rejilla mas cercano. km: distancia al mas proximo de los dos (Infinity si no hay)
  function cerca(datos, lat, lon) {
    var best = null, bd = Infinity, est = null, ed = Infinity;
    datos.puntos.forEach(function (p) {
      var e = datos.estaciones[p.id];
      if (e) { var k = km(lat, lon, e.lat, e.lon); if (k <= KM_ESTACION && k < ed) { est = p; ed = k; } return; }
      var d = km(lat, lon, p.lat, p.lon); if (d < bd) { bd = d; best = p; }
    });
    return { estacion: est, rejilla: best, kmRejilla: bd, km: Math.min(bd, ed) };
  }
  // El mismo criterio que la pagina de detalle: la estacion si la hay; si no, el punto de rejilla
  function puntoDe(datos, region, lat, lon) {
    var c = cerca(datos, lat, lon);
    return c.estacion || (c.kmRejilla <= region.max_km ? c.rejilla : null);
  }

  function num(x) { var v = parseFloat(String(x).replace(",", ".")); return isFinite(v) && v > 0 ? v : 0; }

  // Eficiencia escrita por el usuario, en %. Fuera de 30-100 se ignora: «0,9» por «90» pediria cien veces mas agua
  function eficiencia(x) { x = num(x); return x >= 30 && x <= 100 ? x : 0; }
  function redondear(m) { return m < 30 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5; }

  /* Minutos seguidos de goteo que caben en las raices, o 0 si no se sabe. Metodo del IFAPA: Martinez-Ferri, Moreno-Ortega y Pliego (2021),
   * «Manejo sostenible del riego en el cultivo de aguacate»: agua facil de tomar (mm) x suelo mojado por gotero (m2) / caudal.
   *  - Suelo mojado: bulbo de diametro 0,7 + 0,11 x L/h (textura media, tabla 3.3, hasta 4 L/h), sin pasar de lo que toca a cada gotero en el marco.
   *  - Agua facil de tomar: en aguacate, la de esa guia a 30 cm y -20 kPa (tabla 3.5). En los demas, el mismo RAW de la FAO-56 que usa el balance:
   *    llevar el metodo a otros cultivos es una decision de esta app, sin validar en campo. */
  function sueloDe(k) { return k === "franco_arcilloso" ? k : "franco_arenoso"; }
  // Profundidad de la roca o capa dura, en cm, si la dice el usuario (0 = sin decir). El limite es la menor entre ella y la raiz del cultivo (decision de Josep, ingeniero agronomo, el 31-12-2026)
  function prof(x) { x = Math.round(num(x)); return x >= 10 && x <= 300 ? x : 0; }
  function sueloCon(suelos, k, cm) { var x = suelos[sueloDe(k)], h = prof(cm); return h ? Object.assign({}, x, { prof_m: h / 100 }) : x; }
  var MM_AGUACATE = { franco_arenoso: 13.5, franco_arcilloso: 9 };
  function topeSuelo(s, raw) {
    var g = num(s.g), q = num(s.q), mm = s.cultivo === "aguacate" ? MM_AGUACATE[sueloDe(s.suelo)] * Math.min(1, (prof(s.prof) || 30) / 30) : raw;
    if (s.sistema !== "goteo" || !g || !q || !(mm > 0)) return 0;
    var db = 0.7 + 0.11 * Math.min(q, 4), m = Math.min(Math.PI * db * db / 4, num(s.a) * num(s.b) / g) * mm / q * 60;
    return m < 30 ? Math.max(1, Math.floor(m)) : Math.floor(m / 5) * 5;
  }
  var TOPES = [1, 2, 3, 4, 5, 6, 8, 10, 12];                 // horas seguidas que puede elegir el usuario
  // Parte `min` en tandas iguales de `tope` minutos como mucho (0 = sin tope): { n, min: lo que dura cada una }. Al minuto: de 5 en 5, dos tandas de 32,5 pasarian a 70 minutos
  function tandas(min, tope) {
    var n = tope > 0 ? Math.max(1, Math.ceil(min / tope)) : 1;
    return { n: n, min: n > 1 ? Math.max(1, Math.round(min / n)) : min };
  }

  function instalacion(s) {
    if (s.sistema === "superficie") return { m2: num(s.sup), lh: num(s.q) * 1000 };
    return { m2: num(s.a) * num(s.b), lh: (s.sistema === "goteo" ? num(s.g) : 1) * num(s.q) };
  }

  // d: un dia de la semana que se calcula; solo hace falta para saber de que anio es la fecha de partida del cultivo
  function cubre(s) { return s.sistema === "goteo" && num(s.c) ? Cultivos.cubierto(s.cultivo, num(s.c), num(s.a), num(s.b)) : s.copa || 0; }
  function cultivoDe(s, d) {
    var cu = cultivoApp(s, d), c = criDe(s), o = {};
    if (!cu || !(c.zr || c.p)) return cu;
    if (c.zr) o.Zr_m = c.zr; if (c.p) o.p = c.p;
    return Object.assign({}, cu, o);
  }
  /* «Mi criterio tecnico»: s.cri = [{ f: dia en que se puso, m: motivo, kc: [inicial, medio, final] o null el que no se cambia (solo anuales), taw: mm/m, zr: m, p }]. Cada entrada lleva el juego entero;
   * una sin valores es la vuelta a los de la app. Lo anterior se queda: dice que se uso y por que.
   *  - Kc: cada dia lleva el que valia ese dia, asi que cambiarlo no toca los dias ya pasados.
   *  - Suelo, raiz y p describen el terreno: vale el ultimo en toda la cuenta. Con el de antes, lo que ya no cabe seguiria contando.
   * Las recomendaciones ya guardadas (informe.js) no se rehacen */
  var MAX_CRI = 12, CRI = { kc: [0, 2], taw: [20, 250], zr: [0.15, 3], p: [0.1, 0.8] }, SIN_CRI = {};
  function criDe(s) { return s.cri && s.cri.length ? s.cri[s.cri.length - 1] : SIN_CRI; }
  function hayCri(c) { return !!(c.kc || c.taw || c.zr || c.p); }
  function kcCri(s, cu, d) {
    var c = (s.cri || []).filter(function (x) { return x.f <= d; }).pop(), k = c && c.kc; if (!k) return cu;
    return Object.assign({}, cu, { Kc_ini: k[0] === null ? cu.Kc_ini : k[0], Kc_mid: k[1] === null ? cu.Kc_mid : k[1], Kc_end: k[2] === null ? cu.Kc_end : k[2] });
  }
  function enCri(k, v) { return typeof v === "number" && v >= CRI[k][0] && v <= CRI[k][1]; }
  // Una entrada con solo lo que vale. Lo que esta fuera de CRI se quita
  function entradaCri(x, anual) {
    var o = { f: x.f, m: String(x.m || "").trim().slice(0, 140) }, kc = anual && Array.isArray(x.kc) && x.kc.length === 3 ? x.kc.map(function (v) { return enCri("kc", v) ? v : null; }) : null;
    if (kc && kc.some(function (v) { return v !== null; })) o.kc = kc;
    ["taw", "zr", "p"].forEach(function (k) { if (enCri(k, x[k])) o[k] = x[k]; });
    return o;
  }
  function valoresCri(x) { return JSON.stringify([x.kc || 0, x.taw || 0, x.zr || 0, x.p || 0]); }
  function mismoCri(a, b) { function v(x) { return valoresCri(Object.assign({}, x, { kc: x.kc && x.kc.some(function (k) { return k !== null; }) ? x.kc : 0 })); } return v(a) === v(b); }
  function limpiarCri(l, cultivo) {
    l = (Array.isArray(l) ? l : []).filter(function (x) { return x && fechaOk(x.f); }).map(function (x) { return entradaCri(x, propia(Cultivos.ANUALES, cultivo)); });
    l.sort(function (a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : 0; });
    return l.reduce(function (q, x) {
      var u = q[q.length - 1]; if (u ? valoresCri(x) !== valoresCri(u) || x.m !== u.m : hayCri(x)) q.push(x);
      return q;
    }, []).slice(-MAX_CRI);
  }
  // Pone x desde el dia x.f. Dos cambios el mismo dia son uno: queda el ultimo
  function conCri(s, x) { return limpiarCri((s.cri || []).filter(function (y) { return y.f < x.f; }).concat([x]), s.cultivo); }
  // Al cambiar de cultivo solo sigue valiendo el agua del suelo
  function criSuelo(s, cultivo) { return limpiarCri((s.cri || []).map(function (x) { return { f: x.f, m: x.m, taw: x.taw }; }).filter(function (x, i, l) { return x.taw || i && l[i - 1].taw; }), cultivo); }
  // Desde cuando y por que se usa el valor k (kc | taw | zr | p) de ahora: la entrada en la que se puso, o null
  function criDesde(s, k) {
    var l = s.cri || [], i = l.length - 1, v = i >= 0 && JSON.stringify(l[i][k]); if (!v) return null;
    while (i > 0 && JSON.stringify(l[i - 1][k]) === v) i--;
    return l[i];
  }
  // La misma zona con los valores de la app: sin este criterio, sin el Kc mes a mes y sin la eficiencia que haya puesto
  function sinCri(s) { var o = Object.assign({}, s, { ef: 0 }); delete o.cri; delete o.kc; return o; }
  function sueloZona(datos, s) { var x = sueloCon(datos.suelos, s.suelo, s.prof), c = criDe(s); return c.taw ? Object.assign({}, x, { agua_disponible_mm_por_m: c.taw }) : x; }
  function cultivoApp(s, d) {
    var base = Cultivos.de(s.cultivo);
    if (!base) return null;
    var cu = Cultivos.conEpoca(s.cultivo, Cultivos.conJardin(s.cultivo, Cultivos.conCopa(s.cultivo, base, cubre(s)), s.j), s.inicio);
    if (s.cultivo === "vina" && s.rdc && s.rdc !== "libre") cu = Cultivos.vinaManual(cu, cubre(s));      // los recortes del manual van con su Kc
    else if (s.cultivo === "vina" && !cubre(s)) cu = Cultivos.vinaDe(cu, s.fk);
    if (s.kc) return Object.assign({}, cu, { mes: s.kc });
    return propia(Cultivos.ANUALES, s.cultivo) && posterior(s.pleno, s, cu, d) ? Cultivos.conPleno(cu, inicioDe(s, cu, d), s.pleno) : cu;
  }
  function inicioDe(s, cu, d) { return s.inicio || (cu.inicio ? d.slice(0, 4) + "-" + cu.inicio : ""); }
  /* Fin del ciclo de los anuales. Las fases son de tabla y el cultivo puede seguir en el campo: no se deja sin dosis sin preguntar.
   * La semana en que se acaba sigue con el Kc final; desde la siguiente se pregunta, y un «sigue» vale SIGUE_DIAS dias.
   * s.sigue y s.fin son fechas que pone el usuario. Las anteriores a la siembra son de otro cultivo y no cuentan */
  var SIGUE_DIAS = 30;
  function porCalendario(s) { return !s.fase || s.fase === "calendario"; }
  function pasado(s, cu, d) { return propia(Cultivos.ANUALES, s.cultivo) && Cultivos.diaCiclo(cu, d, s.inicio) > cu.fases_dias.reduce(function (t, v) { return t + v; }, 0); }
  function posterior(f, s, cu, d) { return !!f && f > inicioDe(s, cu, d); }
  function terminado(s, cu, d) { return propia(Cultivos.ANUALES, s.cultivo) && posterior(s.fin, s, cu, d); }
  function preguntar(s, cu, lunes) {
    return porCalendario(s) && pasado(s, cu, lunes) && !(posterior(s.sigue, s, cu, lunes) && Date.parse(lunes) - Date.parse(s.sigue) <= SIGUE_DIAS * 864e5);
  }
  // Con riego deficitario, el Kc ya recortado de cada dia (cultivos.js)
  function kcs(s, cu, dias) {
    return kcsEnteros(s, cu, dias).map(function (k, i) { return k === null ? k : k * Cultivos.parte(s, dias[i]); });
  }
  function kcsEnteros(s, cu, dias) {
    if (s.cri && propia(Cultivos.ANUALES, s.cultivo)) return dias.map(function (d) { return kcsDe(s, kcCri(s, cu, d), [d])[0]; });
    return kcsDe(s, cu, dias);
  }
  function kcsDe(s, cu, dias) {
    if (!porCalendario(s) && !s.kc) {
      var k = Balance.kcDeFase(cu, s.fase);
      return dias.map(function () { return k; });
    }
    return Cultivos.kcSerie(cu, dias, s.inicio).map(function (k, i) { return k === null && pasado(s, cu, dias[i]) ? cu.Kc_end : k; });
  }

  /* Kc dia a dia para ensenarlo: el anio natural de `hoy` o, en los anuales, el ciclo entero. null si falta la fecha de siembra.
   * k: sin recorte (0 si no hay cultivo); p: parte que se da ese dia; desde: primer dia de cada fase en los anuales que van por fecha; hoy: { k, p } de hoy, k null si no hay cultivo */
  function serieKc(s, hoy) {
    var cu = cultivoDe(s, hoy), anual = propia(Cultivos.ANUALES, s.cultivo), ini = cu && (anual ? inicioDe(s, cu, hoy) : hoy.slice(0, 4) + "-01-01");
    if (!ini) return null;
    var n = 0, desde = null, dias = [];
    if (anual) { desde = [ini].concat(cu.fases_dias.map(function (v) { n += v; return mas(ini, n); })); if (!porCalendario(s)) desde = null; }
    else n = Math.round((Date.parse(mas(hoy.slice(0, 4) + "-12-31", 1)) - Date.parse(ini)) / 864e5);
    for (var i = 0; i < n; i++) dias.push(mas(ini, i));
    return { dias: dias, k: kcsEnteros(s, cu, dias).map(function (v) { return v || 0; }), p: dias.map(function (d) { return Cultivos.parte(s, d); }), desde: desde,
      hoy: { k: kcsEnteros(s, cu, [hoy])[0], p: Cultivos.parte(s, hoy) } };
  }

  // Kc de cada mes (dia 15) sin recortes, para ensenarlo y como punto de partida del tecnico
  function kcMeses(s, anio) {
    var l = []; for (var i = 1; i <= 12; i++) l.push(anio + "-" + (i < 10 ? "0" : "") + i + "-15");
    return Cultivos.kcSerie(cultivoDe(s, l[0]), l, "");
  }
  // 12 valores entre 0 y 2, o nada
  function kcPropio(x) { return Array.isArray(x) && x.length === 12 && x.every(function (v) { return typeof v === "number" && v >= 0 && v <= 2; }) ? x.slice() : null; }

  function mas(f, n) { return new Date(Date.parse(f) + n * 864e5).toISOString().slice(0, 10); }
  /* Linea de un anual sembrado: en que dia y fase esta hoy y cuando cambia. null si no es anual, falta la fecha, la fase es manual o aun no toca.
   * fase: 0 inicial, 1 desarrollo, 2 media, 3 final, 4 pasado el ciclo de tabla. desde[i] = primer dia de la fase i; desde[4] = el siguiente al ultimo */
  function linea(s, hoy) {
    var cu = propia(Cultivos.ANUALES, s.cultivo) && porCalendario(s) && cultivoDe(s, hoy), ini = cu && inicioDe(s, cu, hoy);
    if (!ini) return null;
    var dia = Cultivos.diaCiclo(cu, hoy, ini), n = 0, desde = [ini].concat(cu.fases_dias.map(function (v) { n += v; return mas(ini, n); }));
    if (dia < 1) return null;
    return { dia: dia, total: n, fases: cu.fases_dias, desde: desde, fase: desde.filter(function (f) { return f <= hoy; }).length - 1,
      pleno: posterior(s.pleno, s, cu, hoy) ? s.pleno : "", cosecha: posterior(s.cosecha, s, cu, hoy) ? s.cosecha : "", fin: posterior(s.fin, s, cu, hoy) ? s.fin : "" };
  }
  /* Fechas de una parcela que el cuaderno ensena sin que haya que apuntarlas: salen de lo que ya sabe cada sector.
   * tipos: siembra, empieza (la cosecha), acaba (cultivo terminado) y fin (final de ciclo de tabla, solo si esta por venir) */
  function hitos(p, hoy) {
    var l = [];
    p.sectores.forEach(function (s, i) {
      function pon(tipo, fecha, cultivo) { if (fecha) l.push({ tipo: tipo, fecha: fecha, p: p.id, s: s.id, i: i, parcela: p.nombre, cultivo: cultivo, sigpac: p.sigpac ? p.sigpac.ref : "" }); }
      (s.antes || []).forEach(function (x) { if (propia(Cultivos.ANUALES, x.cultivo)) { pon("siembra", x.inicio, x.cultivo); pon("acaba", x.fin, x.cultivo); } });
      if (!propia(Cultivos.ANUALES, s.cultivo)) return;
      var li = linea(s, hoy);
      pon("siembra", s.inicio, s.cultivo);
      if (s.cosecha && s.cosecha > s.inicio) pon("empieza", s.cosecha, s.cultivo);
      if (s.fin && s.fin > s.inicio) pon("acaba", s.fin, s.cultivo);
      if (li && !li.fin && li.desde[4] >= hoy) pon("fin", li.desde[4], s.cultivo);
    });
    return l;
  }

  /* Al guardar otro cultivo u otra siembra en un sector ya recogido, lo de antes pasa a su historia. `nueva`: el usuario ha pulsado «Nueva siembra». Corregir la fecha o la instalacion no es otra siembra */
  var MAX_ANTES = 20;
  function resembrar(viejo, nuevo, nueva) {
    var o = Object.assign({}, nuevo);
    if (!viejo || !viejo.fin || (!nueva && nuevo.cultivo === viejo.cultivo && !(nuevo.inicio > viejo.inicio && nuevo.inicio >= viejo.fin))) return o;
    o.antes = (viejo.antes || []).concat([{ cultivo: viejo.cultivo, inicio: viejo.inicio, fin: viejo.fin }]).slice(-MAX_ANTES);
    ["pleno", "cosecha", "sigue", "fin"].forEach(function (k) { delete o[k]; });
    return o;
  }

  // Lo que guarda el suelo cada dia (RAW, mm): en los anuales crece con la raiz
  function guarda(s, cu, suelo, dias) {
    var zr = propia(Cultivos.ANUALES, s.cultivo) && Cultivos.raices(cu, dias, s.inicio, s.fase);
    return dias.map(function (_, i) { return Balance.raw(zr ? Object.assign({}, cu, { Zr_m: zr[i] }) : cu, suelo); });
  }
  /* «Regue lo que tocaba»: los mm netos que la app habria pedido cada dia marcado (on) de una semana, mirando cada vez solo la lluvia ya caida.
   * Pasa por la misma cuenta que lo apuntado: el mismo riego da la misma dosis, se apunte o se conteste. x: { kc, et0, lluvia, raw } por dia y antes */
  function tocaba(x, on, gota) {
    var r = on.map(function () { return 0; });
    on.forEach(function (v, i) {
      if (!v) return;
      var q = Balance.cuenta(x.antes || 0, { kc: x.kc, et0: x.et0, lluvia: x.lluvia, raw: x.raw, pasados: on.map(function (_, j) { return j < i; }), riego: r, cabe: gota ? Infinity : x.raw });
      r[i] = Math.max(0, -q[q.length - 1].queda) / on.slice(i).filter(Boolean).length;
    });
    return r;
  }
  /* Los proximos 7 dias, desde hoy. La misma cuenta diaria, seguida despues del domingo. Informa: no cambia la dosis.
   * Despues del domingo se usa la prevision publicada (dias_despues y et0_despues, desde enero de 2027). El dia que no la tenga lleva la ET0 media de esta semana, que es un supuesto sin validar (aprox). La lluvia que falta por caer no se cuenta.
   * c: { sem, diario, raws, sobrante, hecho, ef, gota, bulbo, cu, suelo, dias: datos.dias_semana, despues: { fecha: ET0 prevista } }
   * -> { dias: [{ f, gasta, queda, aprox }], gasta: mm en los 7, riega: si se cuenta con los riegos que faltan esta semana, nada: si toca regar, ya ha pasado algun dia de riego y no hay ninguno apuntado (se cuenta como no regado; decision de Josep, 1-1-2027), acaba: primer dia desde el que falta agua hasta el final, o null,
   * falta: mm brutos que faltarian al acabar, cabe: en fin de semana, { mm brutos de mas que aun caben hoy, acaba } } */
  function proximos(s, c) {
    var h = c.hecho.hoy, m = c.sem.et0Semana.reduce(function (t, v) { return t + v; }, 0) / 7, extra = [];
    for (var i = 1; i <= h; i++) extra.push(mas(c.dias[6], i));
    var on = s.dias.map(function (v, j) { return v && j >= h && !c.hecho.mm[j]; }), n = on.filter(Boolean).length, neto = Math.max(0, -c.diario[6].queda);
    if (neto / c.ef < MM_MINIMO) neto = 0;
    function prev(f) { var v = propia(c.despues, f) ? c.despues[f] : null; return typeof v === "number" && v >= 0 ? v : null; }
    var raws = c.raws.concat(guarda(s, c.cu, c.suelo, extra)), l = Balance.cuenta(c.sobrante, { kc: c.sem.kcSemana.concat(kcs(s, c.cu, extra)), et0: c.sem.et0Semana.concat(extra.map(function (f) { return prev(f) === null ? m : prev(f); })), lluvia: c.sem.lluviaSemana.concat(extra.map(function () { return null; })),
      pasados: c.sem.pasados.concat(extra.map(function () { return false; })), raw: raws, riego: c.hecho.mm.map(function (v, j) { return v * c.ef + (on[j] ? neto / n : 0); }), cabe: c.gota || c.hecho.junto ? Infinity : raws }).slice(h);
    function acaba(suma) { var k = 7; while (k > 0 && l[k - 1].queda + suma < -MM_MINIMO) k--; return k < 7 ? k : null; }
    var f = c.dias.slice(h).concat(extra), a = acaba(0), fin = Math.max(0, -l[6].queda), o = { dias: l.map(function (q, j) { return { f: f[j], gasta: q.gasta, queda: q.queda, aprox: j + h > 6 && prev(f[j]) === null }; }),
      gasta: l.reduce(function (t, q) { return t + q.gasta; }, 0), riega: neto > 0 && n > 0, nada: neto > 0 && !c.hecho.mm.some(function (v) { return v > 0; }) && s.dias.some(function (v, j) { return v && j < h; }), acaba: a === null ? null : f[a], falta: a === null ? 0 : fin / c.ef };
    // Un riego de mas solo se propone si el lunes la app lo contara: desde MM_SOBRA y hasta lo que cabe
    if (h >= 5 && a !== null) {
      var sitio = Math.min.apply(null, l.slice(0, 7 - h).map(function (q, j) { return (c.gota ? c.bulbo : raws[h + j]) - q.queda; })), de = Math.min(sitio, fin), b = acaba(de);
      if (l[6 - h].queda + de >= MM_SOBRA && (b === null || b > a)) o.cabe = { mm: de / c.ef, acaba: b === null ? null : f[b] };
    }
    return o;
  }
  /* Lo que queda este lunes del riego de la semana pasada (decision de Josep, ingeniero agronomo, el 30-12-2026). Solo si es un riego grande: MM_SOBRA o mas,
   * para no guardar el pico de cada semana, cuando lo que falta no se arrastra. En goteo cabe lo del bulbo (topeSuelo). Solo mira una semana atras */
  var MM_SOBRA = 5;
  function sobraRiego(e, antes, riego, ef, tope) {
    if (!riego || !riego.some(function (v) { return v > 0; })) return 0;
    return Math.max(0, Balance.cuenta(antes, { kc: e.kcPasada, et0: e.et0Pasada, lluvia: e.lluviaPasada, raw: e.rawPasada, riego: riego.map(function (v) { return v * ef; }), cabe: tope })[6].queda);
  }

  // La lluvia de SiAR (S) u Open-Meteo (O) solo es provisional donde despues llega la de AEMET (A, E). Si AEMET falla en toda la region, lo dice el indice
  function conAemet(datos, region) {
    return /AEMET/.test(region.lluvia_pasada && region.lluvia_pasada.es || "") || datos.puntos.some(function (p) { return (p.lluvia_pasada_fuente || []).concat(p.lluvia_semana_fuente || []).some(function (c) { return c === "A" || c === "E"; }); });
  }

  // Lluvia de cada dia: la medida por el usuario ({ fecha: mm }) manda sobre la de los datos
  function lluviaDe(dias, serie, mia) { return dias.map(function (d, i) { return mia && propia(mia, d) ? mia[d] : serie ? serie[i] : null; }); }
  function siarDe(datos, p) { return datos.estaciones[p.id] && p.siar_pasada && p.siar_pasada.completa ? p.siar_pasada : null; }
  // «completa» solo mira la ET0: si a la estacion le falta la lluvia de un dia, vale la de la red
  function llovioPasada(p, siar) { return siar ? siar.lluvia.map(function (v, i) { return v === null ? p.lluvia_pasada[i] : v; }) : p.lluvia_pasada; }
  // La que dan los datos para la parcela, sin corregir: { fecha: mm o null }, solo de los dias ya pasados
  function lluviaDatos(datos, region, parcela) {
    var p = puntoDe(datos, region, parcela.lat, parcela.lon), siar = p && siarDe(datos, p), m = {};
    if (!p) return m;
    llovioPasada(p, siar).forEach(function (v, i) { m[datos.dias_pasada[i]] = v; });
    lluviaDe(datos.dias_semana, p.lluvia_semana).forEach(function (v, i) { m[datos.dias_semana[i]] = (p.semana_hoy_tipo || [])[i] === "est" ? v : null; });
    return m;
  }

  // Dias de esta semana con la lluvia ya caida. Si la ha medido el usuario, tambien
  function pasadosDe(datos, p, mia) { var tipos = p.semana_hoy_tipo || []; return datos.dias_semana.map(function (d, i) { return tipos[i] === "est" || (!!mia && propia(mia, d)); }); }
  // ET0 y lluvia de la parcela para el resumen: { et0Pasada, et0Semana, lluviaPasada, lluviaSemana }, 7 dias cada una y null si falta. La lluvia medida manda
  function clima(datos, region, parcela, mia) {
    var p = puntoDe(datos, region, parcela.lat, parcela.lon); if (!p) return null;
    var siar = siarDe(datos, p), l = lluviaDatos(datos, region, parcela);
    function de(dias) { return lluviaDe(dias, dias.map(function (d) { return l[d]; }), mia); }
    return { et0Pasada: siar ? siar.et0 : p.et0_pasada, et0Semana: p.semana_hoy, lluviaPasada: de(datos.dias_pasada), lluviaSemana: de(datos.dias_semana) };
  }
  // Lo mismo con sus fechas y que dias de esta semana ya han pasado: para los arboles sueltos (arboles.js)
  function climaDias(datos, region, parcela, mia) {
    var c = clima(datos, region, parcela, mia); if (!c) return null;
    c.diasPasada = datos.dias_pasada; c.diasSemana = datos.dias_semana; c.pasados = pasadosDe(datos, puntoDe(datos, region, parcela.lat, parcela.lon), mia);
    return c;
  }

  /* Reserva del invierno para esta semana: { antes, ahora } en mm (ver balance.js) y k: "" | pidiendo (falta la lluvia pasada) | caduca (hay que volver a mirar el suelo), o null si no se usa */
  function reservaDe(datos, s, cu, raw, hecho) {
    var r = s.res; if (!r || propia(Cultivos.ANUALES, s.cultivo)) return null;
    if (r.m === "lluvia") {
      var tr = Reserva.tramo(datos.dias_pasada[0]), x = hecho && hecho.hist; if (!tr) return { k: "", antes: 0, ahora: 0 };
      if (!Reserva.vale(x, tr)) return { k: "pidiendo", antes: 0, ahora: 0 };
      var dias = []; for (var i = 0; i < tr.n; i++) dias.push(mas(tr.de, i));
      return { k: "", antes: Reserva.cuenta(x, tr.n, Cultivos.kcSerie(cu, dias, s.inicio), raw * r.p / 100, Balance.UMBRAL_LLUVIA, hecho.lluvia), ahora: 0 };
    }
    var b = Reserva.base(r, datos.dias_semana[0]);
    return { k: b.caduca ? "caduca" : "", dicho: b.ahora !== undefined, antes: (b.antes || 0) * raw, ahora: (b.ahora || 0) * raw };
  }
  /* El usuario dice hoy como esta el suelo (niv, %) y se cuenta la parte p. Se pasa al lunes de esta semana quitando lo que ha llovido y lo regado, y sumando lo gastado desde entonces.
   * Sin datos de la semana (r = null) se da por bueno para el lunes */
  function declara(r, s, niv, p, lunes, hoy) {
    var x = niv * p / 1e4;
    if (r && r.diario && r.raw > 0) x -= r.diario.slice(0, Math.max(0, hoy)).reduce(function (t, q) { return t + q.lluvia - q.pierde + q.riego - q.gasta; }, 0) / r.raw;
    return { m: "dicho", p: p, niv: niv, l: lunes, x: niv ? Math.round(Math.max(0, Math.min(1, x)) * 1000) / 1000 : 0 };
  }

  /* estado: fuera | varios (solo cuentan los arboles sueltos: sin dosis de zona) | secano (no se riega: sin dosis) | sin_fecha | acabado (hay que preguntar si sigue en el campo) | incompleto | sin_lluvia | sin_cultivo | nada | sin_caudal | hecho | riega
   * hecho: { hoy: 0..6 (lunes = 0), mm: [7] mm brutos ya apuntados esta semana, lluvia: { fecha: mm } medida por el usuario,
   *          antes: [7] mm brutos apuntados la semana pasada, resp: lo que ha contestado de la semana pasada (si | no | nose | "" = sin contestar), suele: si apunta riegos en ese sector,
   *          debe: mm netos que faltan de semanas anteriores (ver debe()), mas: true si ha pedido sumarlos, junto: true si `mm` es la suma de varios riegos (no se sabe cuanto fue de una vez) } o nada
   * proximos: los proximos 7 dias (ver proximos()), si hecho dice que dia es hoy
   * pregunta: hay que preguntar si rego la semana pasada (llovio: cambia lo que queda en el suelo | apunte: suele apuntar y esa semana no hay nada). Mientras, la dosis cuenta que no queda agua
   * debe: mm que faltan de semanas anteriores, solo desde MM_SOBRA; mas: ya estan sumados. Nunca se suman solos (decisiones de Josep, ingeniero agronomo, el 31-12-2026)
   * sobraRiego: mm que quedan del riego de la semana pasada | perdido: mm del riego de esta semana que han pasado de las raices; en goteo no se descuentan (seguro: false) */
  function plan(datos, region, parcela, s, hecho) {
    var r = planCon(datos, region, parcela, s, hecho);
    if (!s.rdc || r.bruta === undefined) return r;
    // recorte: lo que se quita esta semana, en % del consumo, y los mm brutos que tocarian sin recortar
    var e = planCon(datos, region, parcela, Object.assign({}, s, { epocas: [] }), hecho);
    r.recorte = { pct: e.etc > 0 ? Math.round((1 - r.etc / e.etc) * 100) : 0, bruta: e.bruta };
    return r;
  }
  function planCon(datos, region, parcela, s, hecho) {
    var p = puntoDe(datos, region, parcela.lat, parcela.lon);
    if (!p) return { estado: "fuera" };
    var out = { punto: p, conError: (region.dominios_con_error || []).indexOf(p.dominio) >= 0, estado: "incompleto", n: (s.dias || []).filter(Boolean).length };
    var siar = siarDe(datos, p), mia = hecho && hecho.lluvia;
    out.lluviaPropia = !!mia && datos.dias_pasada.concat(datos.dias_semana).some(function (d) { return propia(mia, d); });
    if (s.varios) { out.estado = "varios"; return out; }
    var cu = cultivoDe(s, datos.dias_semana[0]);
    if (!cu) return out;
    if (s.secano) { out.estado = "secano"; return out; }
    if (Cultivos.ANUALES[s.cultivo] && !cu.inicio && !s.inicio && porCalendario(s)) { out.estado = "sin_fecha"; return out; }
    if (terminado(s, cu, datos.dias_semana[0])) { out.terminado = true; out.estado = "sin_cultivo"; return out; }
    if (preguntar(s, cu, datos.dias_semana[0])) { out.estado = "acabado"; return out; }
    out.adulto = propia(Cultivos.ARBOLES, s.cultivo) && !(cubre(s) > 0) && !s.kc;
    var kn = kcs(s, cu, datos.dias_semana);
    out.provisional = conAemet(datos, region) && ((p.lluvia_pasada_fuente || []).filter(function (_, i) { return !siar || siar.lluvia[i] === null; }).concat(p.lluvia_semana_fuente || []))
      .some(function (c) { return c === "S" || c === "O"; });
    if (!kn.some(function (k) { return k !== null; })) { out.estado = "sin_cultivo"; return out; }
    var ef = eficiencia(s.ef) / 100 || Balance.EFICIENCIAS[s.sistema], inst = instalacion(s);
    var suelo = sueloZona(datos, s), pasados = pasadosDe(datos, p, mia);
    var lluvia = lluviaDe(datos.dias_semana, p.lluvia_semana, mia);
    var raws = guarda(s, cu, suelo, datos.dias_semana), raw = raws[0], res = reservaDe(datos, s, cu, raw, hecho), sem = {
      et0Pasada: siar ? siar.et0 : p.et0_pasada, lluviaPasada: lluviaDe(datos.dias_pasada, llovioPasada(p, siar), mia), kcPasada: kcs(s, cu, datos.dias_pasada),
      raw: raw, rawPasada: guarda(s, cu, suelo, datos.dias_pasada), rawSemana: raws,
      et0Semana: p.semana_hoy, kcSemana: kn, lluviaSemana: lluvia,
      pasados: pasados, eficiencia: ef, superficieM2: inst.m2
    };
    var r = Balance.semanaEnCurso(Object.assign({}, sem, res ? { reservaAntes: res.antes, reservaAhora: res.ahora } : {}));
    out.raw = raw;
    // Lo que cabe de un riego, en mm: en goteo, el bulbo; en lo demas, el agua facil de todo el suelo
    var gota = s.sistema === "goteo", bulbo = gota ? topeSuelo(s, raw) / 60 * inst.lh / inst.m2 || 0 : raw;
    if (r.neta === null) { out.estado = r.lluviaDesconocida ? "sin_lluvia" : "incompleto"; return out; }
    if (res) out.reserva = { k: res.k, mm: r.sobrante - Balance.semanaEnCurso(sem).sobrante };      // lo que suma a la cuenta de siempre
    if (!(res && res.dicho)) {                               // si esta semana ha dicho como esta el suelo, manda eso
      var ya = res ? res.antes : 0, apunto = !!hecho && !!hecho.antes && hecho.antes.some(function (v) { return v > 0; }), sabe = hecho && hecho.resp !== undefined && !apunto, sim = sabe && hecho.resp !== "no" ?
        tocaba({ kc: sem.kcPasada, et0: sem.et0Pasada, lluvia: sem.lluviaPasada, raw: sem.rawPasada, antes: ya }, s.dias, gota).map(function (v) { return v / ef; }) : null;
      var queda = sobraRiego(sem, ya, sim && hecho.resp === "si" ? sim : hecho && hecho.antes, ef, bulbo);
      if (queda - r.sobrante >= MM_SOBRA) {
        out.sobraRiego = queda - r.sobrante;
        r = Balance.semanaEnCurso(Object.assign({}, sem, { reservaAhora: queda }));
      } else if (sim && !hecho.resp && r.bruta >= MM_MINIMO) {
        if (sobraRiego(sem, ya, sim, ef, bulbo) - r.sobrante >= MM_SOBRA) out.pregunta = "llovio";
        else if (hecho.suele && sim.reduce(function (t, v) { return t + v; }, 0) >= MM_SOBRA) out.pregunta = "apunte";
      }
      if (hecho && hecho.debe >= MM_SOBRA && !out.pregunta) {
        out.debe = hecho.debe;
        if (hecho.mas) { out.mas = true; delete out.sobraRiego; r = Balance.semanaEnCurso(Object.assign({}, sem, { falta: hecho.debe })); }
      }
    }
    // La misma cuenta, ahora con lo regado. En goteo lo que cabe es muy estimado: se avisa sin descontar
    var mm = hecho && hecho.mm || [0, 0, 0, 0, 0, 0, 0], libre = gota || hecho && hecho.junto;
    out.sobrante = r.sobrante;
    out.diario = Balance.cuenta(r.sobrante, { kc: kn, et0: p.semana_hoy, lluvia: lluvia, pasados: pasados, raw: raws, riego: mm.map(function (v) { return v * ef; }), cabe: libre ? Infinity : raws });
    if (hecho && hecho.hoy >= 0 && kn.some(function (k) { return k > 0; })) out.proximos = proximos(s, { sem: sem, diario: out.diario, raws: raws, sobrante: r.sobrante, hecho: { hoy: hecho.hoy, mm: mm, junto: hecho.junto }, ef: ef, gota: gota, bulbo: bulbo, cu: cu, suelo: suelo, dias: datos.dias_semana,
      despues: (Array.isArray(datos.dias_despues) && Array.isArray(p.et0_despues) ? datos.dias_despues : []).reduce(function (o, f, i) { o[f] = p.et0_despues[i]; return o; }, {}) });
    var fuera = out.diario.reduce(function (t, q) { return t + q.fuera; }, 0);
    out.eficiencia = ef; out.etc = r.etcSemana; out.neta = r.neta; out.bruta = r.bruta;
    out.lluvia = r.etcSemana + Math.max(0, -r.sobrante) - r.neta;      // la parte de la lluvia que el cultivo aprovecha esta semana
    var suyo = TOPES.indexOf(s.max) >= 0 ? s.max * 60 : 0, puestos = s.dias.filter(Boolean).length, minimo = Math.min.apply(null, raws);
    if (gota && !(hecho && hecho.junto) && !suyo && puestos < 7) {      // con tandas, el riego de un dia no va seguido
      var cb = topeSuelo(s, minimo) / 60 * inst.lh / inst.m2;
      if (cb > 0) fuera = mm.reduce(function (t, v) { return t + Math.max(0, v - cb); }, 0);
    }
    if (fuera >= 1) out.perdido = { mm: fuera, seguro: !gota };
    if (r.bruta < MM_MINIMO) { out.estado = "nada"; out.fuera = !kn.some(function (k) { return k > 0; }); return out; }
    if (!inst.m2 || !inst.lh || !out.n) { out.estado = "sin_caudal"; return out; }
    var falta = r.bruta, regado = hecho && hecho.hoy >= 0 ? hecho.mm.reduce(function (t, v) { return t + v; }, 0) : 0;
    if (regado > 0) {                                        // con algo apuntado: lo que falta, en los dias que quedan
      out.regado = regado; falta = Math.max(0, -out.diario[6].queda) / ef; out.falta = falta;
      if (falta < MM_MINIMO) { out.estado = "hecho"; return out; }
      var quedan = s.dias.filter(function (on, j) { return on && j >= hecho.hoy && !hecho.mm[j]; }).length;
      out.sinDias = !quedan; out.n = quedan || 1;
    }
    out.litros = falta * inst.m2;
    out.minutosSemana = out.litros / inst.lh * 60;
    out.minutos = redondear(out.minutosSemana / out.n);
    // Si no cabe en las raices, primero mas dias (masDias); solo con los siete puestos se parte cada dia. El maximo del usuario parte siempre
    // En aspersion y a manta, lo mismo con el agua facil de todo el suelo: un riego mas largo se perderia en parte
    var cabe = gota ? topeSuelo(s, minimo) : Math.floor(minimo / ef * inst.m2 / inst.lh * 60);
    out.cabe = cabe;
    if (cabe && out.minutos > cabe && puestos < 7) out.masDias = Math.min(7, Math.max(puestos + 1, Math.ceil(r.bruta * inst.m2 / inst.lh * 60 / cabe)));
    out.tope = gota && cabe && puestos === 7 ? Math.min(suyo || cabe, cabe) : suyo;
    out.tanda = tandas(out.minutos, out.tope);
    if (out.tanda.n > 1) out.minutos = out.tanda.n * out.tanda.min;   // asi las tandas suman justo lo que se ensena y se apunta
    out.estado = "riega";
    return out;
  }

  /* Consulta rapida: un cultivo en un sitio, sin parcela guardada. n: riegos por semana. regado: { mm } o { horas } desde el lunes.
   * Los riegos se reparten solo entre los dias que quedan. Sin caudal no hay horas: `falta` son los litros por m2 */
  function consulta(datos, region, lugar, s, hoy, regado) {
    var i = instalacion(s), n = Math.max(1, (s.dias || []).filter(Boolean).length), mm = regado && regado.horas ? (i.m2 ? regado.horas * i.lh / i.m2 : 0) : regado && regado.mm || 0;
    var l = [0, 0, 0, 0, 0, 0, 0]; if (mm > 0) l[Math.max(0, hoy - 1)] = mm;
    var de = mm > 0 && hoy === 0 ? 1 : hoy;
    function con(k) { return plan(datos, region, lugar, Object.assign({}, s, { dias: l.map(function (_, j) { return j >= de && j < de + k; }) }), { hoy: hoy, mm: l, lluvia: {}, junto: true }); }
    var r = con(Math.min(n, 7 - de));
    if (r.bruta === undefined || r.estado === "nada") return r;
    var falta = Math.max(0, r.bruta - mm);
    // con parte del agua puesta quedan menos riegos, de una duracion parecida a la de siempre
    if (mm > 0 && r.estado === "riega") r = con(Math.min(Math.max(1, Math.round(n * falta / r.bruta)), 7 - de));
    if (r.estado === "sin_caudal" && mm > 0) { r.regado = mm; if (falta < MM_MINIMO) r.estado = "hecho"; }
    r.falta = falta;
    return r;
  }

  /* Como esta un sector hoy, para el color del dibujo. r = lo que da plan(); hecho = lo mismo que se le paso.
   * toca: hoy es dia de riego y no se ha apuntado, o falta agua y no quedan dias | dia: hoy nada; prox = proximo dia de riego de esta semana, si hay
   * falta: el usuario tiene que completar algo | sin: no hay datos para saberlo */
  function situacion(r, s, hecho) {
    if (r.estado === "riega") {
      if (r.sinDias || (s.dias[hecho.hoy] && !hecho.mm[hecho.hoy])) return { k: "toca" };
      for (var j = hecho.hoy + 1; j < 7; j++) if (s.dias[j] && !hecho.mm[j]) return { k: "dia", prox: j };
      return { k: "dia" };
    }
    if (r.estado === "nada" || r.estado === "hecho" || r.estado === "sin_cultivo" || r.estado === "secano" || r.estado === "varios") return { k: "dia" };
    var i = instalacion(s);
    return { k: r.estado === "sin_fecha" || r.estado === "acabado" || r.estado === "sin_caudal" || !i.m2 || !i.lh ? "falta" : "sin" };
  }

  // Con ese caudal no caben las horas en el dia o en la semana: seguramente hay un dato mal puesto
  function imposible(r) { return r.estado === "riega" && (r.minutos > 24 * 60 || r.minutosSemana > 7 * 24 * 60); }

  /* Lo que ensena el inicio. l = [{ id, r: lo que da plan(), s: sector, hecho: lo que se le paso, o null sin datos }]. Devuelve
   * hoy: [{ id, min, hecho }] los que tocan hoy y los ya regados hoy; prox: { dia: 0..6, l: [{ id, min }] } el siguiente dia de riego de la semana, o null
   * avisos: [{ id, k }] lo que tiene que mirar el usuario: sin_fecha | acabado | sin_caudal | imposible | sin_dias (falta agua y no quedan dias)
   * sin: cuantos no tienen datos
   * estado: toca | hecho (el riego de hoy) | no (hoy no, otro dia si) | sin_dias | sin (nada se sabe) | falta (hay que completar datos) | nada | semana (hecha) | sin_cultivo | secano | ya */
  function inicio(l) {
    var o = { hoy: [], prox: null, avisos: [], sin: 0 }, sabe = [];
    l.forEach(function (x) {
      var k = situacion(x.r, x.s, x.hecho), h = x.hecho, regado = !!h && h.mm[h.hoy] > 0;
      if (regado) o.hoy.push({ id: x.id, min: 0, hecho: true });
      if (k.k === "sin") { o.sin++; return; }
      if (k.k === "falta") { o.avisos.push({ id: x.id, k: x.r.estado === "sin_fecha" || x.r.estado === "acabado" ? x.r.estado : "sin_caudal" }); return; }
      sabe.push(x.r.estado);
      if (imposible(x.r)) o.avisos.push({ id: x.id, k: "imposible" });
      else if (x.r.sinDias) o.avisos.push({ id: x.id, k: "sin_dias" });
      else if (k.k === "toca") o.hoy.push({ id: x.id, min: x.r.minutos, hecho: false });
      else if (k.prox !== undefined && (!o.prox || k.prox <= o.prox.dia)) {
        if (!o.prox || k.prox < o.prox.dia) o.prox = { dia: k.prox, l: [] };
        o.prox.l.push({ id: x.id, min: x.r.minutos });
      }
    });
    function todos(e) { return sabe.length === l.length && sabe.every(function (y) { return e.indexOf(y) >= 0; }); }
    function hay(k) { return o.avisos.some(function (y) { return y.k === k; }); }
    o.estado = o.hoy.some(function (y) { return !y.hecho; }) ? "toca" : o.hoy.length ? "hecho" : o.prox ? "no" : hay("sin_dias") ? "sin_dias" : hay("imposible") ? "falta" :
      !sabe.length ? (o.sin ? "sin" : "falta") : todos(["secano"]) ? "secano" : todos(["sin_cultivo", "secano"]) ? "sin_cultivo" : todos(["nada", "sin_cultivo", "secano"]) ? "nada" : todos(["nada", "hecho", "sin_cultivo", "secano"]) ? "semana" : "ya";
    return o;
  }

  // Contorno y centro de un WKT de SIGPAC (POLYGON o MULTIPOLYGON, lon lat): anillo exterior mas largo
  function wkt(txt) {
    var anillos = (String(txt || "").match(/\([^()]+\)/g) || []).map(function (a) {
      return a.slice(1, -1).split(",").map(function (q) { var v = q.trim().split(/\s+/).map(Number); return [v[1], v[0]]; })
        .filter(function (v) { return isFinite(v[0]) && isFinite(v[1]); });
    }).filter(function (a) { return a.length > 3; });
    if (!anillos.length) return null;
    function area(a) {
      var s = 0, x = 0, y = 0, o = a[0];
      for (var i = 0; i < a.length - 1; i++) {
        var ax = a[i][1] - o[1], ay = a[i][0] - o[0], bx = a[i + 1][1] - o[1], by = a[i + 1][0] - o[0], c = ax * by - bx * ay;
        s += c; x += (ax + bx) * c; y += (ay + by) * c;
      }
      return { s: Math.abs(s), lat: s ? o[0] + y / (3 * s) : o[0], lon: s ? o[1] + x / (3 * s) : o[1] };
    }
    var mayor = anillos.map(function (a) { return { a: a, m: area(a) }; }).sort(function (x, y) { return y.m.s - x.m.s; })[0];
    return { contorno: mayor.a, lat: mayor.m.lat, lon: mayor.m.lon };
  }

  // Contorno guardado con la parcela: pares [lat, lon] con 6 decimales (unos 10 cm). Si no tiene forma de contorno, null y la app sigue sin el
  var MAX_CONTORNO = 3000;
  function contorno(x) {
    if (!Array.isArray(x) || x.length < 4 || x.length > MAX_CONTORNO) return null;
    var c = [];
    for (var i = 0; i < x.length; i++) {
      var q = x[i];
      if (!Array.isArray(q) || typeof q[0] !== "number" || typeof q[1] !== "number" || !enEspana(q[0], q[1])) return null;
      c.push([Math.round(q[0] * 1e6) / 1e6, Math.round(q[1] * 1e6) / 1e6]);
    }
    return c;
  }

  // Encaja el contorno `c` en un dibujo de an x al pixeles, sin mapa ni internet: norte arriba, centrado y sin deformar
  function encaja(c, an, al) {
    var k = Math.cos(c[0][0] * Math.PI / 180), xs = c.map(function (q) { return q[1] * k; }), ys = c.map(function (q) { return -q[0]; });
    var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), w = Math.max.apply(null, xs) - x0, h = Math.max.apply(null, ys) - y0;
    var e = Math.min(an / (w || 1e-9), al / (h || 1e-9)), dx = (an - w * e) / 2, dy = (al - h * e) / 2;
    return function (z) { return z.map(function (q) { return [(q[1] * k - x0) * e + dx, (-q[0] - y0) * e + dy]; }); };
  }

  // Superficie de un contorno [lat, lon], en m2, sin sus huecos `h` si los hay. Plano local: de sobra para una parcela
  function area(c, h) {
    var ky = 111195, kx = ky * Math.cos(c[0][0] * Math.PI / 180), s = 0;
    for (var i = 0; i < c.length; i++) {
      var a = c[i], b = c[(i + 1) % c.length];
      s += (a[1] - c[0][1]) * (b[0] - c[0][0]) - (b[1] - c[0][1]) * (a[0] - c[0][0]);
    }
    return (h || []).reduce(function (m, x) { return m - area(x); }, Math.abs(s) * kx * ky / 2);
  }

  /* Corta una zona con la raya que va de `a` a `b`. La raya se alarga hasta los bordes, y se corta por el tramo interior que mas ha recorrido:
   * en una parcela con entrantes parte solo el brazo por el que se pasa. null si no cruza (casi) de lado a lado o si deja un trozo minimo */
  var CRUCE = 0.6, MIN_ZONA = 10;
  function cortar(c, a, b) {
    var p = c.slice(), n = p.length, x = [], mejor = null;
    if (p[0][0] === p[n - 1][0] && p[0][1] === p[n - 1][1]) { p.pop(); n--; }
    var k = Math.cos(p[0][0] * Math.PI / 180), dx = (b[1] - a[1]) * k, dy = b[0] - a[0], l2 = dx * dx + dy * dy;
    if (!l2) return null;
    function lado(q) { return dx * (q[0] - a[0]) - dy * (q[1] - a[1]) * k; }
    p.forEach(function (q, i) {
      var r = p[(i + 1) % n], u = lado(q), v = lado(r);
      if ((u >= 0) === (v >= 0)) return;
      var w = u / (u - v), m = [q[0] + w * (r[0] - q[0]), q[1] + w * (r[1] - q[1])];
      x.push({ i: i, m: m, t: ((m[1] - a[1]) * k * dx + (m[0] - a[0]) * dy) / l2 });
    });
    x.sort(function (u, v) { return u.t - v.t; });
    for (var j = 0; j + 1 < x.length; j += 2) {              // entre cruces, dentro y fuera se alternan
      var pasa = Math.min(x[j + 1].t, 1) - Math.max(x[j].t, 0);
      if (pasa > 0 && pasa >= CRUCE * (x[j + 1].t - x[j].t) && (!mejor || pasa > mejor.pasa)) mejor = { pasa: pasa, u: x[j], v: x[j + 1] };
    }
    if (!mejor) return null;
    var e = mejor.u.i < mejor.v.i ? mejor.u : mejor.v, f = e === mejor.u ? mejor.v : mejor.u;
    var A = [e.m].concat(p.slice(e.i + 1, f.i + 1), [f.m, e.m]), B = [f.m].concat(p.slice(f.i + 1), p.slice(0, e.i + 1), [e.m, f.m]);
    return area(A) < MIN_ZONA || area(B) < MIN_ZONA ? null : { partes: [A, B], largo: mejor.pasa * Math.sqrt(l2), desde: mejor.u.t, hasta: mejor.v.t };
  }

  // Un punto bien dentro de la zona, para poner su nombre: el mas alejado de los bordes, tambien los de los huecos `h`, en una rejilla
  function interior(z, h) {
    var xs = z.map(function (q) { return q[1]; }), ys = z.map(function (q) { return q[0]; }), k = Math.cos(z[0][0] * Math.PI / 180), N = 20;
    var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), w = Math.max.apply(null, xs) - x0, alto = Math.max.apply(null, ys) - y0, best = z[0], bd = -1, l = [z].concat(h || []);
    for (var i = 1; i < N; i++) for (var j = 1; j < N; j++) {
      var y = y0 + alto * i / N, x = x0 + w * j / N, den = false, d = Infinity;
      for (var n = 0; n < l.length; n++) for (var m = 0; m < l[n].length; m++) {
        var a = l[n][m], b = l[n][(m + 1) % l[n].length];
        if ((a[0] > y) !== (b[0] > y) && x < (b[1] - a[1]) * (y - a[0]) / (b[0] - a[0]) + a[1]) den = !den;
        var ux = (b[1] - a[1]) * k, uy = b[0] - a[0], px = (x - a[1]) * k, py = y - a[0], u2 = ux * ux + uy * uy, t = u2 ? Math.max(0, Math.min(1, (px * ux + py * uy) / u2)) : 0;
        d = Math.min(d, (px - t * ux) * (px - t * ux) + (py - t * uy) * (py - t * uy));
      }
      if (den && d > bd) { bd = d; best = [y, x]; }
    }
    return best;
  }

  /* Zonas dibujadas: trozos del contorno de la parcela, cada uno con el identificador de su sector ("" = sin cultivo)
   * y, si rodea a otra, con sus huecos en `h`.
   * Lista vacia = sin dividir. Un sector puede tener varios trozos o ninguno. */
  var MAX_ZONAS = 30;
  function zonas(x, sectores) {
    if (!Array.isArray(x) || x.length < 2 || x.length > MAX_ZONAS) return [];
    var l = x.map(function (z) { return { c: z && contorno(z.c), s: z && sectores.some(function (s) { return s.id === z.s; }) ? z.s : "" }; });
    x.forEach(function (z, i) { var h = z && Array.isArray(z.h) ? z.h.slice(0, MAX_ZONAS).map(contorno).filter(Boolean) : []; if (h.length) l[i].h = h; });
    return l.every(function (z) { return z.c; }) ? l : [];
  }

  /* Zonas propuestas con lo declarado en SIGPAC (GeoJSON de cultivo_declarado, un poligono por cultivo): [{ c, cultivo, secano }], cultivo = "" si la app no lo tiene.
   * secano: el sistema de explotacion declarado es S.
   * Las entradas sin producto repiten el sitio de otra y se quitan. De cada poligono solo se usa el borde de fuera */
  function declaradas(g) {
    return (g && Array.isArray(g.features) ? g.features : []).filter(function (f) { return f && f.geometry && f.properties && f.properties.parc_producto > 0; }).reduce(function (l, f) {
      var k = f.properties.parc_producto, q = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [];
      return l.concat(q.map(function (a) { return { c: contorno((a[0] || []).map(function (v) { return [v[1], v[0]]; })), cultivo: propia(Cultivos.DECLARADO, k) ? Cultivos.DECLARADO[k] : "", secano: f.properties.parc_sistexp === "S" }; }));
    }, []).filter(function (z) { return z.c && area(z.c) >= MIN_ZONA; }).slice(0, MAX_ZONAS);
  }

  /* Sectores que no tienen sitio en una parcela dividida. `con`: el sector dibujado del mismo cultivo, si hay uno y solo uno
   * (casi siempre es el mismo cultivo apuntado dos veces); si no, null */
  function sobrantes(p) {
    if (!(p.zonas || []).length) return [];
    function dibujado(s) { return p.zonas.some(function (z) { return z.s === s.id; }); }
    return p.sectores.filter(function (s) { return !dibujado(s); }).map(function (s) {
      var i = p.sectores.filter(function (o) { return o.cultivo === s.cultivo && !o.varios && dibujado(o); });
      return { s: s, con: i.length === 1 ? i[0] : null };
    });
  }
  // Queda la instalacion del dibujado, que es la mas nueva; si le falta el marco o el caudal, la del otro
  function instalacionAlUnir(viejo, dibujado) { var i = instalacion(dibujado); return i.m2 && i.lh ? dibujado : viejo; }
  /* Une dos sectores del mismo cultivo: queda uno, en la zona del dibujado, con todos los apuntes de los dos. Devuelve copias */
  function unirSectores(p, viejo, dibujado, apuntes) {
    var queda = Object.assign({}, instalacionAlUnir(viejo, dibujado), { id: dibujado.id }), rev = Goteros.limpiar((viejo.goteros || []).concat(dibujado.goteros || []));
    if (rev.length) queda.goteros = rev;
    delete queda.varios;
    return {
      sectores: p.sectores.filter(function (s) { return s.id !== viejo.id; }).map(function (s) { return s.id === dibujado.id ? queda : s; }),
      apuntes: apuntes.map(function (a) { return a.p === p.id && a.s === viejo.id ? Object.assign({}, a, { s: dibujado.id }) : a; })
    };
  }

  /* Las parcelas `ids` pasan a la finca `nombre`, y las que eran de la finca `antes` y no estan en la lista quedan sueltas.
   * Si ya hay una finca que se llama igual salvo mayusculas, es esa. Devuelve copias: no cambia lo que recibe */
  function enFinca(l, ids, nombre, antes) {
    nombre = nombre.trim().slice(0, 40);
    var ya = l.filter(function (p) { return p.finca && p.finca !== antes && p.finca.toLowerCase() === nombre.toLowerCase(); })[0];
    return l.map(function (p) {
      var q = Object.assign({}, p), esta = ids.indexOf(p.id) >= 0;
      if (esta && nombre) q.finca = ya ? ya.finca : nombre;
      else if (esta || (antes && p.finca === antes)) delete q.finca;
      return q;
    });
  }

  /* Parcelas por finca: [{ nombre, parcelas }], en el orden en que se anadieron; las que no tienen finca, al final con nombre "" */
  function fincas(l) {
    var g = [], sin = { nombre: "", parcelas: [] };
    l.forEach(function (p) {
      var f = p.finca ? g.filter(function (x) { return x.nombre === p.finca; })[0] : sin;
      if (!f) g.push(f = { nombre: p.finca, parcelas: [] });
      f.parcelas.push(p);
    });
    return sin.parcelas.length ? g.concat([sin]) : g;
  }

  /* Lo que hay que regar de hoy al domingo, para quien riega. l = [{ id, r: lo que da plan(), s: sector, hecho: lo que se le paso }]. Devuelve
   * dias: [7] listas de { id, min }; sinDia: falta agua y no quedan dias; pasados: dias de riego ya pasados sin apuntar; no: los que no hay que regar o no se sabe */
  function hoja(l) {
    var o = { dias: [[], [], [], [], [], [], []], sinDia: [], pasados: [], no: [] };
    l.forEach(function (x) {
      if (x.r.estado !== "riega") { o.no.push({ id: x.id }); return; }
      var h = x.hecho, quedan = false, antes = [];
      x.s.dias.forEach(function (on, j) {
        if (!on || h.mm[j]) return;
        if (j < h.hoy) antes.push(j); else { quedan = true; o.dias[j].push({ id: x.id, min: x.r.minutos }); }
      });
      if (!quedan) o.sinDia.push({ id: x.id, min: x.r.regado ? x.r.minutos : redondear(x.r.minutosSemana) });
      if (antes.length) o.pasados.push({ id: x.id, dias: antes });
    });
    return o;
  }

  function lunesDe(f) { return mas(f, -((new Date(f + "T12:00:00Z").getUTCDay() + 6) % 7)); }
  /* Los riegos con los que se hace la cuenta de varias semanas, en mm brutos: { r: { fecha: mm }, sup: lo que se da por hecho, { fecha: mm }, sabe: si el usuario ha dicho algo de alguna de esas semanas }.
   * En una semana ya pasada sin ningun riego apuntado se da por hecho que se rego lo que tocaba, como hace la dosis, salvo que el usuario diga que no.
   * riego: { fecha: mm brutos } apuntados; resp: { lunes: si | no | nose }; lunes: el de esta semana, en la que solo cuenta lo apuntado */
  function riegoDicho(datos, s, x, riego, resp, lunes) {
    var o = { r: Object.assign({}, riego), sup: {}, sabe: false }, cu = x && !s.secano && !s.varios && cultivoDe(s, x.dias[x.dias.length - 1]), sem = {};
    if (!cu) return o;
    var suelo = sueloZona(datos, s), ef = eficiencia(s.ef) / 100 || Balance.EFICIENCIAS[s.sistema], kc = kcs(s, cu, x.dias), raw = guarda(s, cu, suelo, x.dias);
    x.dias.forEach(function (f, i) { var l = lunesDe(f); if (l < lunes) (sem[l] = sem[l] || []).push(i); });
    Object.keys(sem).forEach(function (l) {
      var n = sem[l]; function de(a) { return n.map(function (i) { return a[i]; }); }
      if (resp && propia(resp, l) && resp[l] === "no" || [0, 1, 2, 3, 4, 5, 6].some(function (j) { return riego[mas(l, j)] > 0; })) { o.sabe = true; return; }
      tocaba({ kc: de(kc), et0: de(x.et0), lluvia: de(x.lluvia), raw: de(raw) }, n.map(function (i) { return s.dias[(new Date(x.dias[i] + "T12:00:00Z").getUTCDay() + 6) % 7]; }), s.sistema === "goteo")
        .forEach(function (v, j) { if (v > 0) o.r[x.dias[n[j]]] = o.sup[x.dias[n[j]]] = v / ef; });
    });
    return o;
  }
  /* mm netos que faltaban el domingo pasado por debajo del agua facil, segun la misma cuenta del grafico. La dosis de cada semana deja el suelo en ese punto: con esto se vuelve a el.
   * Los recortes elegidos no son una falta: aqui el cultivo gasta con ellos.
   * dicho: lo que da riegoDicho(). Si el usuario no apunta ni contesta nunca, no se le dice que falta: no lo sabemos */
  function debe(datos, s, x, dicho, lleno) {
    var l = dicho.sabe && balanceLargo(datos, s, x, dicho.r, lleno, true) || [], u = l.filter(function (q) { return q.f === datos.dias_pasada[6]; })[0];
    return u ? Math.max(0, u.falta - u.limite) : 0;
  }

  /* Balance de varias semanas: agua que falta en el suelo al acabar cada dia (agotamiento Dr de la FAO-56, cap. 8, ec. 85), en mm. Para el grafico y para debe().
   * x: lo que da Historia.serie(); riego: { fecha: mm brutos }; lleno: si se empieza con el suelo lleno; si no, con el agua facil gastada, como la reserva del invierno.
   * El cultivo gasta su Kc entero, sin recortes (con ellos, si `corte`), y menos cuando pasa de RAW (Ks, ec. 84). Lo que cae con el suelo lleno se pierde.
   * -> [{ f, gasta, lluvia, riego (netos), falta, limite: RAW de ese dia }] o null si no hay cultivo que contar */
  function balanceLargo(datos, s, x, riego, lleno, corte) {
    if (!x || s.secano || s.varios) return null;
    var fin = x.dias[x.dias.length - 1], cu = cultivoDe(s, fin), anual = propia(Cultivos.ANUALES, s.cultivo), ini = cu && anual ? inicioDe(s, cu, fin) : "";
    if (!cu || (anual && !ini)) return null;
    var de = x.dias.filter(function (f) { return f < ini; }).length, dias = x.dias.slice(de), kc = (corte ? kcs : kcsEnteros)(s, cu, dias), suelo = sueloZona(datos, s), ef = eficiencia(s.ef) / 100 || Balance.EFICIENCIAS[s.sistema];
    if (!dias.some(function (f, i) { return kc[i] > 0; })) return null;
    var zr = anual ? Cultivos.raices(cu, dias, s.inicio, s.fase) : null, falta = null;
    return dias.map(function (f, i) {
      var c = zr ? Object.assign({}, cu, { Zr_m: zr[i] }) : cu, raw = Balance.raw(c, suelo), taw = raw / cu.p, e = Math.max(0, x.et0[de + i]), l = x.lluvia[de + i];
      if (falta === null) falta = lleno || de ? 0 : raw;
      var ks = falta > raw ? Math.max(0, (taw - falta) / (taw - raw)) : 1, g = (kc[i] || 0) * e * ks, r = (riego[f] || 0) * ef;
      l = l > 0 && l >= Balance.UMBRAL_LLUVIA * e ? l : 0;
      falta = Math.min(taw, Math.max(0, falta + g - l - r));
      return { f: f, gasta: g, lluvia: l, riego: r, falta: falta, limite: raw };
    });
  }

  /* Limite de litros al dia: es del agua que llega a la finca, asi que lo comparten sus parcelas; una parcela sin finca tiene el suyo.
   * Se guarda en todas (p.ldia). Si al juntarlas no coincide, vale el menor */
  function grupo(l, p) { return p.finca ? l.filter(function (x) { return x.finca === p.finca; }) : [p]; }
  function limiteDia(l, p) { return grupo(l, p).reduce(function (m, x) { return x.ldia && (!m || x.ldia < m) ? x.ldia : m; }, 0); }
  /* ¿Cabe lo que falta por regar esta semana en el limite de cada dia? l = [{ id, litros, on: [7] dias marcados que quedan, puede: [7] dias que quedan sin regar }],
   * lim = litros al dia, hoy = 0..6, ya = litros puestos hoy, fijo: [7] litros de cada dia que no son de ninguna zona (arboles sueltos). Cada zona reparte sus litros por igual entre sus dias, como plan(). Devuelve
   * dias: [7] litros de cada dia; pasa: dias que se pasan; mas: [{ id, dias }] que hay que anadir para que quepa, o null si anadiendo no basta;
   * falta: litros que no caben ni regando todos los dias. Las zonas sin dias marcados ya tienen su aviso: solo cuentan si ademas algun dia se pasa */
  function reparto(l, lim, hoy, ya, fijo) {
    var dias0 = [0, 1, 2, 3, 4, 5, 6], base = dias0.map(function (j) { return j < hoy ? 0 : (j === hoy ? ya : 0) + (fijo ? fijo[j] : 0); });
    function carga(on) {
      var c = base.slice(), sin = 0;
      l.forEach(function (x, i) { var n = on[i].filter(Boolean).length; if (!n) sin += x.litros; else on[i].forEach(function (v, j) { if (v) c[j] += x.litros / n; }); });
      return { c: c, sin: sin, de: c.reduce(function (t, v, j) { return t + (base[j] > lim ? v - base[j] : Math.max(0, v - lim)); }, sin) };
    }
    var on = l.map(function (x) { return x.on.slice(); }), r = carga(on), o = { dias: r.c, pasa: dias0.filter(function (j) { return j >= hoy && r.c[j] > lim + .5; }), mas: null, falta: 0 };
    if (!o.pasa.length) return o;
    var todos = l.map(function (x) { return x.on.map(function (v, j) { return v || x.puede[j]; }); }), fin = carga(todos).de, queda = r.de;
    o.falta = l.reduce(function (t, x) { return t + x.litros; }, 0) - dias0.reduce(function (t, j) { return t + (j < hoy ? 0 : Math.max(0, lim - base[j])); }, 0);
    o.falta = o.falta > .5 ? o.falta : 0;
    while (queda > .5) {                                     // cada vez, el dia que mas alivia
      var mejor = null;
      l.forEach(function (x, i) { x.puede.forEach(function (v, j) {
        if (!v || on[i][j]) return;
        on[i][j] = true; var q = carga(on).de; on[i][j] = false;
        if (q < queda - .01 && (!mejor || q < mejor.q - .01)) mejor = { q: q, i: i, j: j };
      }); });
      if (!mejor) break;
      on[mejor.i][mejor.j] = true; queda = mejor.q;
    }
    if (queda > .5 && fin <= .5) { on = todos; queda = fin; }
    if (queda <= .5) o.mas = l.map(function (x, i) { return { id: x.id, dias: dias0.filter(function (j) { return on[i][j] && !x.on[j]; }) }; }).filter(function (x) { return x.dias.length; });
    return o;
  }

  function dias(n) { var on = REPARTO[n] || REPARTO[3]; return [0, 1, 2, 3, 4, 5, 6].map(function (i) { return on.indexOf(i) >= 0; }); }

  function sectorNuevo(cultivo) {
    return Object.assign({ cultivo: cultivo, fase: "calendario", suelo: "", sup: 1000, copa: 0, ef: 0, inicio: "", dias: dias(3) }, PARTIDA[cultivo]);
  }

  function fechaOk(f) { return /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(Date.parse(f)); }
  function propia(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  // Lee lo guardado sin fiarse de ello: descarta lo que no tenga forma de parcela.
  // No mira las regiones: si una deja de servirse o el indice no carga, la parcela se conserva
  var MAX_COPA = 15, MAX_RESP = 60;
  function limpiar(x) {
    if (!x || !Array.isArray(x.parcelas)) return [];
    return x.parcelas.filter(function (p) {
      return p && typeof p.id === "string" && /^[a-z0-9]+$/.test(p.id) && isFinite(p.lat) && isFinite(p.lon) && enEspana(+p.lat, +p.lon) && Array.isArray(p.sectores);
    }).map(function (p) {
      var q = { id: p.id, nombre: String(p.nombre || "").slice(0, 40), lat: +p.lat, lon: +p.lon,
        sigpac: p.sigpac && /^[\d:]+$/.test(p.sigpac.ref) ? { ref: p.sigpac.ref, ha: +p.sigpac.ha || 0, uso: String(p.sigpac.uso || "").slice(0, 4), contorno: contorno(p.sigpac.contorno) } : null,
        sectores: p.sectores.filter(function (s) {
          return s && propia(PARTIDA, s.cultivo) && propia(Balance.EFICIENCIAS, s.sistema) && Array.isArray(s.dias) && s.dias.length === 7;
        }).map(function (s, i) {
          var o = { id: /^[a-z0-9]{1,20}$/.test(s.id) ? s.id : "s" + i, copa: Cultivos.COPAS.indexOf(+s.copa) >= 0 ? +s.copa : 0,
            ef: eficiencia(s.ef), inicio: /^\d{4}-\d\d-\d\d$/.test(s.inicio) && !isNaN(Date.parse(s.inicio)) ? s.inicio : "",
            cultivo: s.cultivo, sistema: s.sistema, a: num(s.a), b: num(s.b), g: num(s.g), q: num(s.q), sup: num(s.sup),
            fase: ["calendario", "inicial", "desarrollo", "media", "final", "fuera"].indexOf(s.fase) >= 0 ? s.fase : "calendario",
            suelo: ["", "nose", "franco_arcilloso"].indexOf(s.suelo) >= 0 ? s.suelo : "franco_arenoso", dias: s.dias.map(Boolean) };
          ["sigue", "fin", "pleno", "cosecha"].forEach(function (k) { if (fechaOk(s[k])) o[k] = s[k]; });
          if (TOPES.indexOf(+s.max) >= 0) o.max = +s.max;
          if (prof(s.prof)) o.prof = prof(s.prof);
          var reg = {}; Object.keys(s.reg && typeof s.reg === "object" ? s.reg : {}).filter(function (k) { return fechaOk(k) && ["si", "no", "nose"].indexOf(s.reg[k]) >= 0; }).sort().slice(-MAX_RESP).forEach(function (k) { reg[k] = s.reg[k]; });
          if (Object.keys(reg).length) o.reg = reg;        // lo contestado de cada semana, por su lunes
          if (fechaOk(s.mas)) o.mas = s.mas;               // lunes de la semana en la que ha pedido sumar lo que faltaba
          if (propia(Cultivos.ARBOLES, s.cultivo) && num(s.c)) o.c = Math.min(num(s.c), MAX_COPA);
          if (propia(Cultivos.JARDIN, s.cultivo) && s.j) o.j = Cultivos.jardinDe(s.cultivo, s.j);
          var kc = !propia(Cultivos.ANUALES, s.cultivo) && kcPropio(s.kc); if (kc) o.kc = kc;
          var cri = limpiarCri(s.cri, s.cultivo); if (cri.length) o.cri = cri;
          if (s.cultivo === "vina" && propia(Cultivos.KC_VINAS, s.fk)) o.fk = s.fk;
          var res = !propia(Cultivos.ANUALES, s.cultivo) && Reserva.limpiar(s.res); if (res) o.res = res;
          var antes = (Array.isArray(s.antes) ? s.antes : []).filter(function (x) { return x && propia(PARTIDA, x.cultivo) && fechaOk(x.fin); }).slice(-MAX_ANTES);
          if (propia(Cultivos.DEFICIT, s.cultivo) && propia(Cultivos.DEFICIT[s.cultivo], s.rdc)) { o.rdc = s.rdc; o.tope = Cultivos.TOPES.indexOf(+s.tope) >= 0 ? +s.tope : Cultivos.TOPE; var ep = Cultivos.epocas(s.epocas); if (ep.length) o.epocas = ep; if (s.cultivo === "vina" && Cultivos.enveroOk(s.envero)) o.envero = s.envero; }
          else if (s.rdc === "libre") { var li = Cultivos.epocas(s.epocas); if (li.length) { o.rdc = "libre"; o.epocas = li; } }
          // meses de siembra (a) y cosecha (b) que ha puesto el usuario, en bits: enero es el 0
          ["a", "b"].forEach(function (k) { var v = s.mes && s.mes[k]; if (v > 0 && v < 4096 && v % 1 === 0) { o.mes = o.mes || {}; o.mes[k] = v; } });
          if (s.secano === true) o.secano = true;
          if (s.varios === true) o.varios = true;          // el cultivo y la instalacion se quedan guardados, por si vuelve
          var rev = Goteros.limpiar(s.goteros), medias = Goteros.medias(s.mide);
          if (rev.length) o.goteros = rev;
          if (medias) o.mide = medias;
          if (antes.length) o.antes = antes.map(function (x) { return { cultivo: x.cultivo, inicio: fechaOk(x.inicio) ? x.inicio : "", fin: x.fin }; });
          return o;
        }) };
      if (typeof p.finca === "string" && p.finca.trim()) q.finca = p.finca.trim().slice(0, 40);
      if (num(p.limite)) q.limite = Math.min(num(p.limite), 1e8);      // m3 al anio, si el usuario lo pone
      if (num(p.ldia)) q.ldia = Math.min(num(p.ldia), 1e9);            // litros al dia de toda la finca, si el usuario lo pone
      q.zonas = q.sigpac && q.sigpac.contorno ? zonas(p.zonas, q.sectores) : [];
      return q;
    });
  }

  /* Prueba del rollo con la tierra mojada (FAO, metodo del anillo) y el suelo de la app que le toca. Solo hay dos, porque son los que publica
   * Capitulo-2: el franco y el arcilloso de la FAO-56 (tabla 19) guardan casi lo mismo que el franco arcillo-limoso, y van con el.
   * El arenoso puro (bola) guarda menos que el franco arenoso: va con el por ser el mas parecido, y la app lo avisa. */
  var TACTO = { bola: "franco_arenoso", corto: "franco_arenoso", curva: "franco_arcilloso", anillo: "franco_arcilloso" };

  return { TACTO: TACTO, cubre: cubre, sueloDe: sueloDe, prof: prof, sueloCon: sueloCon, CRI: CRI, criDe: criDe, hayCri: hayCri, mismoCri: mismoCri, conCri: conCri, criSuelo: criSuelo, criDesde: criDesde, sinCri: sinCri, cultivoDe: cultivoDe, sueloDicho: function (s) { return !!criDe(s).taw || s.suelo === "franco_arenoso" || s.suelo === "franco_arcilloso"; }, kcMeses: kcMeses, serieKc: serieKc, declara: declara, MAX_COPA: MAX_COPA, TOPES: TOPES, tandas: tandas, topeSuelo: topeSuelo, hitos: hitos, DATOS: DATOS, enEspana: enEspana, indice: indice, datosOk: datosOk, sinDatos: sinDatos, atraso: atraso, faltaLluvia: faltaLluvia, ATRASO: ATRASO, PARTIDA: PARTIDA, plan: plan, lluviaDatos: lluviaDatos, clima: clima, climaDias: climaDias, consulta: consulta, situacion: situacion, imposible: imposible, inicio: inicio, linea: linea, resembrar: resembrar, puntoDe: puntoDe, regionDe: regionDe, instalacion: instalacion, wkt: wkt, contorno: contorno, encaja: encaja, area: area, cortar: cortar, interior: interior, declaradas: declaradas, fincas: fincas, enFinca: enFinca, hoja: hoja, balanceLargo: balanceLargo, riegoDicho: riegoDicho, debe: debe, grupo: grupo, limiteDia: limiteDia, reparto: reparto, sobrantes: sobrantes, instalacionAlUnir: instalacionAlUnir, unirSectores: unirSectores, MAX_ZONAS: MAX_ZONAS, MIN_ZONA: MIN_ZONA, CRUCE: CRUCE,
           dias: dias, eficiencia: eficiencia, sectorNuevo: sectorNuevo, limpiar: limpiar, MM_MINIMO: MM_MINIMO };
});
