/* ET0 y lluvia de cada dia, guardadas en el movil para el balance de varias semanas. Sin interfaz ni red: se prueba con node.
 * Los datos semanales solo traen la semana pasada y la actual, y las anteriores no se pueden volver a pedir: se guardan al abrir la app.
 *  h = { clave: { fecha: [et0, lluvia o null] } }, con la clave del punto redondeado a 1 km (tiempo.js) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Historia = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var MAX = 400;             // dias por sitio
  function fechaOk(f) { return /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(Date.parse(f)); }
  function mas(f, n) { return new Date(Date.parse(f) + n * 864e5).toISOString().slice(0, 10); }
  function entre(v, a, b) { return typeof v === "number" && v >= a && v <= b; }
  function propia(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
  function dia(q) { return Array.isArray(q) && entre(q[0], -1, 30) && (q[1] === null || entre(q[1], 0, 1000)) ? [Math.round(q[0] * 100) / 100, q[1] === null ? null : Math.round(q[1] * 10) / 10] : null; }

  function limpiar(g) {
    var o = {};
    if (g && typeof g === "object") Object.keys(g).forEach(function (k) {
      if (!/^-?\d+\.\d\d,-?\d+\.\d\d$/.test(k) || !g[k] || typeof g[k] !== "object") return;
      var m = {}, n = 0;
      Object.keys(g[k]).filter(fechaOk).sort().slice(-MAX).forEach(function (f) { var q = dia(g[k][f]); if (q) { m[f] = q; n++; } });
      if (n) o[k] = m;
    });
    return o;
  }
  // l: [[fecha, et0, lluvia]]. Lo nuevo manda, porque los datos se corrigen; un hueco no borra lo que habia. Devuelve el mismo objeto si no cambia nada
  function anotar(h, k, l) {
    var m = Object.assign({}, h[k]), cambia = false;
    l.forEach(function (x) {
      var q = dia([x[1], typeof x[2] === "number" ? x[2] : null]), a = m[x[0]]; if (!q || !fechaOk(x[0])) return;
      if (q[1] === null && a) q[1] = a[1];
      if (!a || a[0] !== q[0] || a[1] !== q[1]) { m[x[0]] = q; cambia = true; }
    });
    if (!cambia) return h;
    var o = {}; Object.keys(m).sort().slice(-MAX).forEach(function (f) { o[f] = m[f]; });
    var r = Object.assign({}, h); r[k] = o; return r;
  }
  function unir(a, b) { Object.keys(b).forEach(function (k) { a = anotar(a, k, Object.keys(b[k]).filter(function (f) { return !propia(a[k], f); }).map(function (f) { return [f].concat(b[k][f]); })); }); return a; }
  /* Los dias seguidos, sin huecos, que acaban en el ultimo guardado. pasada: { de, l, e } de Open-Meteo (reserva.js), si el usuario la tiene, para los dias que faltan;
   * mia: { fecha: mm } medida por el usuario. Un dia sin lluvia conocida corta la serie: no se cuenta como cero.
   * -> { dias, et0, lluvia, om: cuantos salen de Open-Meteo } o null */
  function serie(m, pasada, mia) {
    var fs = Object.keys(m || {}).sort(), f = fs[fs.length - 1], o = { dias: [], et0: [], lluvia: [], om: 0 };
    while (f && propia(m, f) && m[f][1] === null && !propia(mia, f)) f = mas(f, -1);      // la lluvia de los ultimos dias puede no haber llegado
    for (; f && o.dias.length < MAX; f = mas(f, -1)) {
      var q = propia(m, f) ? m[f] : null, i = pasada ? Math.round((Date.parse(f) - Date.parse(pasada.de)) / 864e5) : -1, om = pasada && i >= 0 && i < pasada.l.length;
      var e = q ? q[0] : om ? pasada.e[i] : null, l = propia(mia, f) ? mia[f] : q && q[1] !== null ? q[1] : om ? pasada.l[i] : null;
      if (e === null || l === null) break;
      if (!q) o.om++;
      o.dias.unshift(f); o.et0.unshift(e); o.lluvia.unshift(l);
    }
    return o.dias.length ? o : null;
  }
  return { limpiar: limpiar, anotar: anotar, unir: unir, serie: serie };
});
