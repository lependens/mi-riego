/* Agua que el suelo guardo en otono e invierno. Sin interfaz ni red: se prueba con node.
 * Los datos semanales solo traen dos semanas; lo de antes sale de lo que diga el usuario o de la lluvia pasada de Open-Meteo, si la activa.
 *  s.res = { m: "dicho", p, niv, l, x, n } | { m: "lluvia", p }
 *   p: parte de la reserva que se cuenta, en % (de partida la mitad: decision de Josep, ingeniero agronomo, el 29-12-2026)
 *   niv: como dijo que estaba el suelo (0 seco, 50 a medias, 100 lleno)
 *   x: agua contada el lunes l, como parte del agua facil (RAW); n: la del lunes siguiente, que se rehace mientras cambien los datos de esa semana
 *  La lluvia y la ET0 de Open-Meteo van sin corregir. Con ellas la cuenta empieza a cero el 1 de octubre. Sin validar en campo. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Reserva = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var API = "https://archive-api.open-meteo.com/v1/archive", DIA = 864e5, PARTES = [25, 50, 75, 100], PARTE = 50, NIVELES = [0, 50, 100];
  function mas(f, n) { return new Date(Date.parse(f) + n * DIA).toISOString().slice(0, 10); }
  function fechaOk(f) { return typeof f === "string" && /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(Date.parse(f)); }
  function entre(v, a, b) { return typeof v === "number" && v >= a && v <= b; }

  // Dias que hacen falta: desde el 1 de octubre hasta el dia antes de los datos semanales (lunes = primer dia de la semana pasada). null si no falta ninguno
  function tramo(lunes) {
    var a = +lunes.slice(0, 4), de = (lunes >= a + "-10-01" ? a : a - 1) + "-10-01";
    return lunes > de ? { de: de, hasta: mas(lunes, -1), n: Math.round((Date.parse(lunes) - Date.parse(de)) / DIA) } : null;
  }
  // clave: el punto redondeado a dos decimales (alrededor de 1 km) de tiempo.js
  function url(clave, tr) {
    var c = clave.split(",");
    return API + "?latitude=" + c[0] + "&longitude=" + c[1] + "&start_date=" + tr.de + "&end_date=" + tr.hasta + "&daily=precipitation_sum,et0_fao_evapotranspiration&timezone=Europe%2FMadrid";
  }
  // { de, l: [mm], e: [mm] } o null. Con un solo dia sin dato no vale: no se cuenta como cero
  function leer(j, tr) {
    var d = j && j.daily, l = d && d.precipitation_sum, e = d && d.et0_fao_evapotranspiration;
    if (!d || ![d.time, l, e].every(function (x) { return Array.isArray(x) && x.length === tr.n; })) return null;
    if (d.time[0] !== tr.de || d.time[tr.n - 1] !== tr.hasta) return null;
    return serie({ de: tr.de, l: l, e: e });
  }
  function serie(x) {
    if (!x || !fechaOk(x.de) || !Array.isArray(x.l) || !Array.isArray(x.e) || x.l.length !== x.e.length || !x.l.length || x.l.length > 370) return null;
    if (!x.l.every(function (v) { return entre(v, 0, 1000); }) || !x.e.every(function (v) { return entre(v, 0, 30); })) return null;
    return { de: x.de, l: x.l.map(function (v) { return Math.round(v * 10) / 10; }), e: x.e.map(function (v) { return Math.round(v * 100) / 100; }) };
  }
  function vale(x, tr) { return !!x && x.de === tr.de && x.l.length >= tr.n; }
  // Lo guardado en el movil: { clave: serie }
  function guardadas(g) {
    var o = {};
    if (g && typeof g === "object") Object.keys(g).forEach(function (k) { var x = /^-?\d+\.\d\d,-?\d+\.\d\d$/.test(k) && serie(g[k]); if (x) o[k] = x; });
    return o;
  }

  // Lo que queda (mm) tras n dias, empezando a cero. kc: el de cada dia; tope: mm que se cuentan como mucho; mia: { fecha: mm } medida por el usuario
  function cuenta(x, n, kc, tope, umbral, mia) {
    var r = 0;
    for (var i = 0; i < n; i++) {
      var f = mia && mas(x.de, i), l = f && Object.prototype.hasOwnProperty.call(mia, f) ? mia[f] : x.l[i];
      r = Math.min(tope, Math.max(0, r + (l > 0 && l >= umbral * x.e[i] ? l : 0) - (kc[i] || 0) * x.e[i]));
    }
    return r;
  }

  function limpiar(r) {
    if (!r || PARTES.indexOf(+r.p) < 0) return null;
    if (r.m === "lluvia") return { m: "lluvia", p: +r.p };
    if (r.m !== "dicho" || NIVELES.indexOf(r.niv) < 0 || !fechaOk(r.l) || !entre(r.x, 0, 1)) return null;
    var o = { m: "dicho", p: +r.p, niv: r.niv, l: r.l, x: r.x };
    if (entre(r.n, 0, 1)) o.n = r.n;
    return o;
  }
  /* Donde esta la cuenta de lo dicho por el usuario en la semana que empieza el lunes m:
   * { ahora: x } dicho esta semana | { antes: x } al empezar la pasada | { gastada } | { caduca } sin abrir la app no se sabe que paso: hay que volver a mirarlo */
  function base(r, m) {
    if (r.l === m) return { ahora: r.x };
    if (r.l === mas(m, -7)) return { antes: r.x, l: r.l };
    if (r.l === mas(m, -14) && r.n !== undefined) return { antes: r.n, l: mas(m, -7) };
    return (r.n !== undefined ? r.n : r.x) === 0 ? { gastada: true } : r.l > m ? {} : { caduca: true };
  }
  // Pasa la cuenta de semana. queda: lo que da el plan para este lunes, como parte del RAW. Devuelve el mismo objeto si no cambia nada
  function avanza(r, m, queda) {
    var b = r.m === "dicho" && base(r, m); if (!b || b.antes === undefined || !entre(queda, 0, 1)) return r;
    var n = Math.round(Math.min(Math.max(r.p / 100, 0), queda) * 1000) / 1000;
    return r.l === b.l && r.n === n ? r : { m: "dicho", p: r.p, niv: r.niv, l: b.l, x: b.antes, n: n };
  }
  // Otra parte: lo ya contado cambia en proporcion
  function conParte(r, p) {
    var o = Object.assign({}, r, { p: p });
    ["x", "n"].forEach(function (k) { if (o[k] !== undefined) o[k] = Math.min(1, Math.round(o[k] * p / r.p * 1000) / 1000); });
    return o;
  }

  return { PARTES: PARTES, PARTE: PARTE, NIVELES: NIVELES, tramo: tramo, url: url, leer: leer, vale: vale, guardadas: guardadas, cuenta: cuenta, limpiar: limpiar, base: base, avanza: avanza, conParte: conParte };
});
