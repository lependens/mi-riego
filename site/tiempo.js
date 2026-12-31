/* Prevision del tiempo (Open-Meteo) para el resumen de la finca. Sin interfaz ni red: se prueba con node.
 * Es solo informativa: ninguna de estas cifras entra en el calculo del riego, que sigue saliendo de los datos semanales. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Tiempo = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var API = "https://api.open-meteo.com/v1/forecast";
  var HORA = 36e5, FRESCA = HORA, KM_JUNTAS = 3;
  // Umbrales de los avisos. Son orientativos: no salen de un estudio propio
  var HELADA = 2, VIENTO = 15, LLUVIA = 5, PROB = 50;       // °C a 2 m, km/h, mm en 48 h, %
  var H = { t: "temperature_2m", h: "relative_humidity_2m", p: "precipitation_probability", mm: "precipitation", c: "weather_code", v: "wind_speed_10m", r: "wind_gusts_10m", d: "wind_direction_10m", s: "is_day" };
  var D = { c: "weather_code", max: "temperature_2m_max", min: "temperature_2m_min", mm: "precipitation_sum", p: "precipitation_probability_max", v: "wind_speed_10m_max", r: "wind_gusts_10m_max", d: "wind_direction_10m_dominant" };
  function vals(o) { return Object.keys(o).map(function (k) { return o[k]; }); }

  // Dos decimales: alrededor de 1 km. El punto exacto de la parcela no sale del movil
  function clave(l) { return l.lat.toFixed(2) + "," + l.lon.toFixed(2); }
  function url(l) {
    var c = clave(l).split(",");
    return API + "?latitude=" + c[0] + "&longitude=" + c[1] + "&hourly=" + vals(H).join(",") + "&daily=" + vals(D).join(",") + ",sunrise,sunset&timezone=Europe%2FMadrid&forecast_days=7";
  }

  function numero(x) { return typeof x === "number" && isFinite(x) ? x : null; }
  function filas(o, campos, re) {
    if (!o || !Array.isArray(o.time)) return [];
    return o.time.map(function (f, i) {
      var x = { f: f }; if (typeof f !== "string" || !re.test(f)) return null;
      Object.keys(campos).forEach(function (k) { x[k] = numero((o[campos[k]] || [])[i]); });
      return x;
    }).filter(Boolean);
  }
  // De la respuesta de Open-Meteo a { horas, dias }, o null si no sirve. Un dato que falta es null, nunca cero
  function leer(j) {
    var hs = filas(j && j.hourly, H, /^\d{4}-\d\d-\d\dT\d\d:00$/).filter(function (x) { return x.t !== null; });
    var ds = filas(j && j.daily, D, /^\d{4}-\d\d-\d\d$/).filter(function (x) { return x.max !== null && x.min !== null; });
    if (!hs.length || !ds.length) return null;
    ds.forEach(function (x) {
      var i = j.daily.time.indexOf(x.f);
      ["sunrise", "sunset"].forEach(function (k) { var v = String((j.daily[k] || [])[i] || "").slice(11, 16); x[k === "sunrise" ? "sale" : "pone"] = /^\d\d:\d\d$/.test(v) ? v : ""; });
    });
    return { horas: hs, dias: ds };
  }
  // Lo guardado en el movil, comprobado otra vez antes de ensenarlo
  function limpiar(g) {
    var l = {};
    if (g && g.l && typeof g.l === "object") Object.keys(g.l).forEach(function (k) {
      var x = g.l[k];
      if (/^-?\d+\.\d\d,-?\d+\.\d\d$/.test(k) && x && numero(x.ms) !== null && Array.isArray(x.horas) && Array.isArray(x.dias) && x.horas.concat(x.dias).every(function (q) {
        return q && /^[\dT:-]+$/.test(q.f) && /^[\d:]*$/.test((q.sale || "") + (q.pone || "")) && Object.keys(q).every(function (c) { return c === "f" || c === "sale" || c === "pone" || q[c] === null || numero(q[c]) !== null; });
      })) l[k] = x;
    });
    return { si: !!(g && g.si === true), l: l };
  }
  // Las ultimas 6 zonas: basta para varias fincas y no llena el movil
  function guardar(g, k, x, ms) {
    var l = Object.assign({}, g.l); l[k] = { ms: ms, horas: x.horas, dias: x.dias };
    var o = {}; Object.keys(l).sort(function (a, b) { return l[b].ms - l[a].ms; }).slice(0, 6).forEach(function (q) { o[q] = l[q]; });
    return { si: g.si, l: o };
  }
  function vieja(x, ms) { return !x || ms - x.ms > FRESCA || ms < x.ms; }

  /* Lo que se ensena ahora, o null si ya no llega a hoy. ahora: "AAAA-MM-DDTHH" en Madrid.
   * horas: desde la hora en curso, 24 como mucho; dias: desde hoy */
  function vista(x, ahora) {
    if (!x) return null;
    var hs = x.horas.filter(function (h) { return h.f.slice(0, 13) >= ahora; }), ds = x.dias.filter(function (d) { return d.f >= ahora.slice(0, 10); });
    if (!hs.length || !ds.length || hs[0].f.slice(0, 13) !== ahora || ds[0].f !== ahora.slice(0, 10)) return null;
    return { ya: hs[0], horas: hs.slice(0, 24), dias: ds, avisos: hs.slice(0, 48) };
  }

  /* Avisos utiles para regar, de las proximas horas (v.avisos): [{ k, ... }]
   * helada: minima en 36 h | lluvia: la que se espera en 48 h | viento: el maximo en 24 h y la hora mas tranquila, solo con aspersion */
  function avisos(v, aspersion) {
    var o = [], h36 = v.avisos.slice(0, 36), h24 = v.avisos.slice(0, 24);
    var fria = h36.reduce(function (a, b) { return b.t < a.t ? b : a; });
    if (fria.t <= HELADA) o.push({ k: "helada", t: fria.t, f: fria.f });
    var mm = v.avisos.reduce(function (n, x) { return n + (x.mm || 0); }, 0), p = Math.max.apply(null, v.avisos.map(function (x) { return x.p || 0; }));
    if (mm >= LLUVIA && p >= PROB) o.push({ k: "lluvia", mm: mm, p: p });
    var con = h24.filter(function (x) { return x.v !== null; });
    if (aspersion && con.length) {
      var max = con.reduce(function (a, b) { return b.v > a.v ? b : a; }), min = con.reduce(function (a, b) { return b.v < a.v ? b : a; });
      if (max.v >= VIENTO) o.push({ k: "viento", v: max.v, f: min.f, min: min.v });
    }
    return o;
  }

  // Codigo WMO del cielo a uno de los dibujos de la app
  // mm de lluvia que se esperan de hoy al dia `hasta`, contando solo los dias con probabilidad de PROB o mas; 0 si no llegan a LLUVIA. Solo para avisar: nunca se descuenta del riego
  function espera(v, hasta) { var mm = v.dias.reduce(function (n, x) { return n + (x.f <= hasta && x.p >= PROB && x.mm || 0); }, 0); return mm >= LLUVIA ? mm : 0; }
  function cielo(c) {
    return c === null ? "" : c <= 1 ? "sol" : c === 2 ? "claros" : c === 3 ? "nubes" : c === 45 || c === 48 ? "niebla" : c >= 95 ? "tormenta" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "nieve" : c >= 51 && c <= 57 ? "llovizna" : c >= 61 && c <= 82 ? "lluvia" : "nubes";
  }
  function rumbo(g) { return g === null ? -1 : Math.round((((g % 360) + 360) % 360) / 45) % 8; }       // 0 = norte, en el sentido de las agujas
  // Fase de la luna, de 0 (nueva) a 7, con el mes lunar medio. Puede fallar unas horas: para ocho fases, basta
  function luna(ms) { var d = (ms - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853; return Math.round((d - Math.floor(d)) * 8) % 8; }

  /* Sitios con un tiempo propio dentro de un grupo de S.fincas(): una finca con nombre es uno solo; las parcelas sueltas se juntan si estan a menos de 3 km */
  function sitios(g) {
    var l = [];
    g.parcelas.forEach(function (p) {
      var s = g.nombre ? l[0] : l.filter(function (x) { var q = x.parcelas[0]; return Math.hypot((p.lat - q.lat) * 111, (p.lon - q.lon) * 111 * Math.cos(p.lat * Math.PI / 180)) < KM_JUNTAS; })[0];
      if (!s) l.push(s = { finca: g.nombre, parcelas: [] });
      s.parcelas.push(p);
    });
    return l.map(function (s) {
      var n = s.parcelas.length;
      s.lat = s.parcelas.reduce(function (t, p) { return t + p.lat; }, 0) / n; s.lon = s.parcelas.reduce(function (t, p) { return t + p.lon; }, 0) / n;
      return s;
    });
  }

  return { espera: espera, clave: clave, url: url, leer: leer, limpiar: limpiar, guardar: guardar, vieja: vieja, vista: vista, avisos: avisos, cielo: cielo, rumbo: rumbo, luna: luna, sitios: sitios };
});
