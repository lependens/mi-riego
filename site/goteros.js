/* Revision de goteros: caudal real y uniformidad con 16 goteros. Sin interfaz: se prueba con node.
 * No cambia la dosis de riego: solo cambia si el usuario pulsa el boton para que la app use el caudal medido.
 * Metodo de Merriam y Keller (1978), como lo usan el IFAPA y el Servicio de Asesoramiento al Regante de Andalucia:
 *  - 4 lineas (la mas cercana a la toma, a 1/3, a 2/3 y la mas lejana) y 4 goteros en cada una, con el mismo criterio.
 *  - Uniformidad = 100 x media de los 4 que menos dan / media de los 16.
 *  - Limites: mas de 94 excelente; 86-94 buena; 80-86 aceptable; 70-80 pobre; menos de 70 inaceptable
 *    (Bohorquez y Ruiz, IFAPA, Vida Rural 327, 2011, cuadro I). Otras guias usan 90, 80 y 70. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Goteros = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var N = 16, MINUTOS = [1, 2, 3, 5, 10], PARTIDA = 3, MAX_ML = 1e5, MAX = 10;
  var CLASES = [[95, "excelente"], [86, "buena"], [80, "aceptable"], [70, "pobre"], [0, "inaceptable"]];

  // Lo escrito en una casilla: ml, o null si esta vacia o no vale. Un 0 vale: es un gotero que no da agua
  function ml(x) {
    if (typeof x === "string") x = /^\s*\d+([.,]\d+)?\s*$/.test(x) ? +x.replace(",", ".") : null;
    return typeof x === "number" && x >= 0 && x <= MAX_ML ? x : null;
  }
  // Se clasifica el numero redondeado, que es el que se ensena
  function clase(u) { return CLASES.filter(function (c) { return u >= c[0]; })[0][1]; }

  /* r = { min, ml: [16] }. lh: L/h de cada gotero; peores: los 4 que menos dan, del que menos al que mas. null si falta alguno o no sale agua */
  function calcular(r) {
    if (!r || !(r.min > 0) || !Array.isArray(r.ml) || r.ml.length !== N || r.ml.some(function (v) { return ml(v) === null; })) return null;
    var lh = r.ml.map(function (v) { return v / r.min * 60 / 1000; });
    var orden = lh.map(function (v, i) { return i; }).sort(function (a, b) { return lh[a] - lh[b] || a - b; }), peores = orden.slice(0, N / 4);
    function media(l) { return l.reduce(function (t, i) { return t + lh[i]; }, 0) / l.length; }
    var m = media(orden); if (!(m > 0)) return null;
    var u = Math.round(100 * media(peores) / m);
    return { lh: lh, media: m, uniformidad: u, clase: clase(u), peores: peores, iguales: lh[orden[0]] === lh[orden[N - 1]], secos: lh.filter(function (v) { return v === 0; }).length };
  }

  // El caudal medido, tal como se ensena y se guarda en la instalacion: una cifra decimal, o dos por debajo de 1 L/h
  function caudal(m) { var k = m < 1 ? 100 : 10; return Math.max(Math.round(m * k), 1) / k; }
  /* Caudal medido frente al que usa ahora la app (q). dif: % que dan de mas o de menos los goteros; horas: % que cambiarian las horas al usarlo.
   * raro: menos de la mitad o mas del doble; casi siempre es un fallo al medir y no se ofrece usarlo */
  function comparar(media, q) {
    var v = caudal(media);
    if (!(q > 0)) return { v: v, igual: false, dif: 0, horas: 0, raro: false };
    return { v: v, igual: v === q, dif: Math.round((v / q - 1) * 100), horas: Math.round((q / v - 1) * 100), raro: v < q / 2 || v > q * 2 };
  }

  function minutos(x) { return MINUTOS.indexOf(x) >= 0 ? x : PARTIDA; }
  // La que esta a medias: { min, ml: [16, con null en los que faltan] }, o null si no hay nada escrito
  function medias(x) {
    if (!x || !Array.isArray(x.ml) || x.ml.length !== N) return null;
    var l = x.ml.map(function (v) { return ml(v); });
    return l.some(function (v) { return v !== null; }) ? { min: minutos(x.min), ml: l } : null;
  }
  // Revisiones guardadas, de la mas antigua a la mas nueva. q: L/h por gotero que habia puestos ese dia
  function limpiar(l) {
    return (Array.isArray(l) ? l : []).filter(function (r) { return r && /^\d{4}-\d\d-\d\d$/.test(r.f) && !isNaN(Date.parse(r.f)) && MINUTOS.indexOf(r.min) >= 0 && calcular(r); })
      .map(function (r) { return { f: r.f, min: r.min, ml: r.ml.slice(), q: r.q > 0 && isFinite(r.q) ? +r.q : 0 }; })
      .sort(function (a, b) { return a.f < b.f ? -1 : a.f > b.f ? 1 : 0; }).slice(-MAX);
  }
  return { N: N, MINUTOS: MINUTOS, PARTIDA: PARTIDA, ml: ml, clase: clase, calcular: calcular, caudal: caudal, comparar: comparar, medias: medias, limpiar: limpiar };
});
