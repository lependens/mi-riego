/* Riego por sectores de «Mis parcelas»: de la necesidad semanal (balance.js) a horas de riego.
 * Se ejecuta en el navegador y en los tests con node. No cambia el balance: lo usa.
 *  - Goteo: litros por planta = mm brutos x (filas x plantas); caudal = goteros x L/h.
 *  - Aspersion: el marco es el de los aspersores; caudal = L/h de cada uno.
 *  - A manta: superficie del sector (m2) y caudal total (m3/h).
 *  - Copa: el Kc de los arboles baja si la copa cubre menos suelo que el de la tabla (cultivos.js).
 *  - Anuales: la raiz crece desde la siembra (cultivos.js) y la lluvia, la de la semana pasada y la de esta, solo cuenta hasta el agua
 *    que alcanza. balance.js no pone ese tope a la de esta semana; en los demas cultivos se sigue igual.
 *  - Riego ya apuntado esta semana: se descuenta (en mm brutos) y lo que falta se reparte en los dias que quedan.
 *    Lo regado la semana pasada no entra: se supone que cubrio lo que tocaba, como en la pagina de datos.
 *  - Horas de cada riego = litros / caudal / numero de riegos de la semana, redondeadas a 5 minutos
 *    (a 1 minuto si son menos de 30: en riegos cortos, 5 minutos de mas pueden ser el doble de agua).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./balance.js"), require("./cultivos.js"));
  else root.Sectores = factory(root.Balance, root.Cultivos);
})(typeof self !== "undefined" ? self : this, function (Balance, Cultivos) {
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
    calabacin: { sistema: "goteo", a: 1.5, b: 0.8, g: 2, q: 2 }, maiz: { sistema: "aspersion", a: 12, b: 12, g: 1, q: 1500 }
  };

  function km(lat1, lon1, lat2, lon2) {
    var r = Math.PI / 180, dp = (lat2 - lat1) * r, dl = (lon2 - lon1) * r;
    var a = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * 6371 * Math.asin(Math.sqrt(a));
  }

  function dentro(b, lat, lon) { return lat >= b.sur && lat <= b.norte && lon >= b.oeste && lon <= b.este; }
  function enEspana(lat, lon) { return dentro(ESPANA, lat, lon); }
  // Si dos cajas se solapan, gana la primera (contrato)
  function regionDe(regiones, lat, lon) { return regiones.filter(function (r) { return dentro(r.bbox, lat, lon); })[0] || null; }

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
   * fuera | sin_region | cargando | error | espera (aun no han salido los de esta semana) | caducado (de hace mas de una semana) */
  function sinDatos(region, d, hoy) {
    if (!region) return "fuera";
    if (region.disponible !== true) return "sin_region";
    if (!d) return "cargando";
    if (d === "error") return "error";
    if (d.dias_semana.indexOf(hoy) >= 0) return null;
    return Date.parse(hoy) - Date.parse(d.dias_semana[6]) > 7 * 864e5 ? "caducado" : "espera";
  }

  // El mismo criterio que la pagina de detalle: la estacion SiAR a menos de 1 km; si no, el punto de rejilla mas cercano
  function puntoDe(datos, region, lat, lon) {
    var best = null, bd = Infinity, est = null;
    datos.puntos.forEach(function (p) {
      var e = datos.estaciones[p.id];
      if (e) { if (km(lat, lon, e.lat, e.lon) <= KM_ESTACION) est = p; return; }
      var d = km(lat, lon, p.lat, p.lon); if (d < bd) { bd = d; best = p; }
    });
    if (est) return est;
    return bd <= region.max_km ? best : null;
  }

  function num(x) { var v = parseFloat(String(x).replace(",", ".")); return isFinite(v) && v > 0 ? v : 0; }

  // Eficiencia escrita por el usuario, en %. Fuera de 30-100 se ignora: «0,9» por «90» pediria cien veces mas agua
  function eficiencia(x) { x = num(x); return x >= 30 && x <= 100 ? x : 0; }
  function redondear(m) { return m < 30 ? Math.max(1, Math.round(m)) : Math.round(m / 5) * 5; }

  function instalacion(s) {
    if (s.sistema === "superficie") return { m2: num(s.sup), lh: num(s.q) * 1000 };
    return { m2: num(s.a) * num(s.b), lh: (s.sistema === "goteo" ? num(s.g) : 1) * num(s.q) };
  }

  function cultivoDe(s) {
    var base = propia(Cultivos.EXTRA, s.cultivo) ? Cultivos.EXTRA[s.cultivo] : propia(Cultivos.ESTUDIADOS, s.cultivo) ? Cultivos.ESTUDIADOS[s.cultivo] : null;
    return base && Cultivos.conCopa(s.cultivo, base, s.copa);
  }
  function kcs(s, cu, dias) {
    if (s.fase && s.fase !== "calendario") {
      var k = Balance.kcDeFase(cu, s.fase);
      return [k, k, k, k, k, k, k];
    }
    return Cultivos.kcSerie(cu, dias, s.inicio);
  }

  /* Agua que falta en la semana (mm netos) si el suelo no puede guardar mas que raw[dia]. Se lleva la cuenta dia a dia: lo que sobra
   * por encima del tope se pierde; lo que falta queda pendiente y lo puede cubrir una lluvia posterior. Sin llegar al tope da lo mismo que balance.js */
  function faltaConTope(sobrante, kc, et0, lluvia, pasados, raw) {
    var s = sobrante;
    for (var i = 0; i < 7; i++) {
      var l = pasados[i] && lluvia[i] >= Balance.UMBRAL_LLUVIA * et0[i] ? lluvia[i] : 0;
      s = Math.min(raw[i], s + l - (kc[i] || 0) * Math.max(et0[i], 0));
    }
    return Math.max(0, -s);
  }

  // La lluvia de SiAR (S) u Open-Meteo (O) solo es provisional donde despues llega la de AEMET (A, E)
  function conAemet(datos) {
    return datos.puntos.some(function (p) { return (p.lluvia_pasada_fuente || []).concat(p.lluvia_semana_fuente || []).some(function (c) { return c === "A" || c === "E"; }); });
  }

  /* estado: fuera | sin_fecha | incompleto | sin_lluvia | sin_cultivo | nada | sin_caudal | hecho | riega
   * hecho: { hoy: 0..6 (lunes = 0), mm: [7] mm brutos ya apuntados esta semana } o nada */
  function plan(datos, region, parcela, s, hecho) {
    var p = puntoDe(datos, region, parcela.lat, parcela.lon);
    if (!p) return { estado: "fuera" };
    var out = { punto: p, conError: (region.dominios_con_error || []).indexOf(p.dominio) >= 0, estado: "incompleto", n: (s.dias || []).filter(Boolean).length };
    var siar = datos.estaciones[p.id] && p.siar_pasada && p.siar_pasada.completa ? p.siar_pasada : null;
    var tipos = p.semana_hoy_tipo || [], cu = cultivoDe(s);
    if (!cu) return out;
    if (Cultivos.ANUALES[s.cultivo] && !cu.inicio && !s.inicio && (!s.fase || s.fase === "calendario")) { out.estado = "sin_fecha"; return out; }
    out.adulto = propia(Cultivos.ARBOLES, s.cultivo) && !(s.copa > 0);
    var kn = kcs(s, cu, datos.dias_semana);
    out.provisional = conAemet(datos) && ((siar ? [] : p.lluvia_pasada_fuente || []).concat(p.lluvia_semana_fuente || []))
      .some(function (c) { return c === "S" || c === "O"; });
    if (!kn.some(function (k) { return k !== null; })) { out.estado = "sin_cultivo"; return out; }
    var ef = eficiencia(s.ef) / 100 || Balance.EFICIENCIAS[s.sistema], inst = instalacion(s);
    var suelo = datos.suelos[s.suelo || "franco_arenoso"], pasados = tipos.map(function (x) { return x === "est"; });
    var raws = propia(Cultivos.ANUALES, s.cultivo) && Cultivos.raices(cu, datos.dias_semana, s.inicio, s.fase).map(function (z) {
      return Balance.raw(Object.assign({}, cu, { Zr_m: z }), suelo);
    });
    var r = Balance.semanaEnCurso({
      et0Pasada: siar ? siar.et0 : p.et0_pasada, lluviaPasada: siar ? siar.lluvia : p.lluvia_pasada, kcPasada: kcs(s, cu, datos.dias_pasada),
      raw: raws ? raws[0] : Balance.raw(cu, suelo),
      et0Semana: p.semana_hoy, kcSemana: kn, lluviaSemana: p.lluvia_semana,
      pasados: pasados, eficiencia: ef, superficieM2: inst.m2
    });
    if (r.neta === null) { out.estado = r.lluviaDesconocida ? "sin_lluvia" : "incompleto"; return out; }
    if (raws) {
      r.neta = faltaConTope(r.sobrante, kn, p.semana_hoy, p.lluvia_semana, pasados, raws);
      r.bruta = r.neta / ef;
    }
    out.eficiencia = ef; out.etc = r.etcSemana; out.neta = r.neta; out.bruta = r.bruta;
    out.lluvia = r.etcSemana - r.neta;                       // la parte de la lluvia que el cultivo aprovecha esta semana
    if (r.bruta < MM_MINIMO) { out.estado = "nada"; return out; }
    if (!inst.m2 || !inst.lh || !out.n) { out.estado = "sin_caudal"; return out; }
    var falta = r.bruta, regado = hecho && hecho.hoy >= 0 ? hecho.mm.reduce(function (t, v) { return t + v; }, 0) : 0;
    if (regado > 0) {                                        // con algo apuntado: lo que falta, en los dias que quedan
      out.regado = regado; falta = Math.max(0, r.bruta - regado); out.falta = falta;
      if (falta < MM_MINIMO) { out.estado = "hecho"; return out; }
      var quedan = s.dias.filter(function (on, j) { return on && j >= hecho.hoy && !hecho.mm[j]; }).length;
      out.sinDias = !quedan; out.n = quedan || 1;
    }
    out.litros = falta * inst.m2;
    out.minutosSemana = out.litros / inst.lh * 60;
    out.minutos = redondear(out.minutosSemana / out.n);
    out.estado = "riega";
    return out;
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

  // Silueta del contorno para dibujarla sin mapa ni internet: norte arriba, sin deformar, centrada en un cuadrado de `lado`
  function silueta(c, lado) {
    var k = Math.cos(c[0][0] * Math.PI / 180), xs = c.map(function (q) { return q[1] * k; }), ys = c.map(function (q) { return -q[0]; });
    var x0 = Math.min.apply(null, xs), y0 = Math.min.apply(null, ys), an = Math.max.apply(null, xs) - x0, al = Math.max.apply(null, ys) - y0;
    var e = lado / (Math.max(an, al) || 1), dx = (lado - an * e) / 2, dy = (lado - al * e) / 2;
    return xs.map(function (x, i) { return ((x - x0) * e + dx).toFixed(1) + "," + ((ys[i] - y0) * e + dy).toFixed(1); }).join(" ");
  }

  function dias(n) { var on = REPARTO[n] || REPARTO[3]; return [0, 1, 2, 3, 4, 5, 6].map(function (i) { return on.indexOf(i) >= 0; }); }

  function sectorNuevo(cultivo) {
    return Object.assign({ cultivo: cultivo, fase: "calendario", suelo: "franco_arenoso", sup: 1000, copa: 0, ef: 0, inicio: "", dias: dias(3) }, PARTIDA[cultivo]);
  }

  function propia(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  // Lee lo guardado sin fiarse de ello: descarta lo que no tenga forma de parcela.
  // No mira las regiones: si una deja de servirse o el indice no carga, la parcela se conserva
  function limpiar(x) {
    if (!x || !Array.isArray(x.parcelas)) return [];
    return x.parcelas.filter(function (p) {
      return p && typeof p.id === "string" && /^[a-z0-9]+$/.test(p.id) && isFinite(p.lat) && isFinite(p.lon) && enEspana(+p.lat, +p.lon) && Array.isArray(p.sectores);
    }).map(function (p) {
      return { id: p.id, nombre: String(p.nombre || "").slice(0, 40), lat: +p.lat, lon: +p.lon,
        sigpac: p.sigpac && /^[\d:]+$/.test(p.sigpac.ref) ? { ref: p.sigpac.ref, ha: +p.sigpac.ha || 0, uso: String(p.sigpac.uso || "").slice(0, 4), contorno: contorno(p.sigpac.contorno) } : null,
        sectores: p.sectores.filter(function (s) {
          return s && propia(PARTIDA, s.cultivo) && propia(Balance.EFICIENCIAS, s.sistema) && Array.isArray(s.dias) && s.dias.length === 7;
        }).map(function (s, i) {
          return { id: /^[a-z0-9]{1,20}$/.test(s.id) ? s.id : "s" + i, copa: Cultivos.COPAS.indexOf(+s.copa) >= 0 ? +s.copa : 0,
            ef: eficiencia(s.ef), inicio: /^\d{4}-\d\d-\d\d$/.test(s.inicio) && !isNaN(Date.parse(s.inicio)) ? s.inicio : "",
            cultivo: s.cultivo, sistema: s.sistema, a: num(s.a), b: num(s.b), g: num(s.g), q: num(s.q), sup: num(s.sup),
            fase: ["calendario", "inicial", "desarrollo", "media", "final", "fuera"].indexOf(s.fase) >= 0 ? s.fase : "calendario",
            suelo: s.suelo === "franco_arcilloso" ? s.suelo : "franco_arenoso", dias: s.dias.map(Boolean) };
        }) };
    });
  }

  return { DATOS: DATOS, enEspana: enEspana, indice: indice, datosOk: datosOk, sinDatos: sinDatos, PARTIDA: PARTIDA, plan: plan, puntoDe: puntoDe, regionDe: regionDe, instalacion: instalacion, wkt: wkt, contorno: contorno, silueta: silueta,
           dias: dias, eficiencia: eficiencia, sectorNuevo: sectorNuevo, limpiar: limpiar, MM_MINIMO: MM_MINIMO };
});
