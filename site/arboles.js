/* Arboles sueltos que se riegan con manguera. Sin interfaz: se prueba con node.
 * Aqui no hay marco de plantacion: con el vecino lejos contaria suelo vacio como si fuera arbol. Se usa el ancho de la copa:
 *   litros al dia = mm netos al dia x m2 de copa, con ETc = ET0 x coeficiente.
 * Coeficiente:
 *   «cosecha»  = 2 x Kc de la app, con maximo 1,45. El doble sale de la reduccion por copa Kr = 2 x suelo cubierto, valida por debajo del 50 %
 *                (IFAPA, https://core.ac.uk/download/48516135.pdf): el marco se cancela. El 1,45 lo calculamos con los datos del resumen de
 *                Goodwin y otros, 2006 (https://doi.org/10.1007/s00271-005-0010-z): UN melocotonero aislado.
 *   «mantener» = 0,5 (Universidad de California, arboles aislados de jardin: https://www.ucanr.edu/node/131596). No promete cosecha.
 *                Nunca mas que 2 x Kc: sin hojas no hay consumo.
 * Agua que cabe de una vez = agua facil de tomar (FAO-56) x m2 de la poceta. Llevarlo a la manguera es decision nuestra, sin probar en campo. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./balance.js"), require("./cultivos.js"));
  else root.Arboles = factory(root.Balance, root.Cultivos);
})(typeof self !== "undefined" ? self : this, function (Balance, Cultivos) {
  "use strict";
  var MAX_COEF = 1.45, MANTENER = 0.5, MAX = 100, MM_MINIMO = 1, DIAS = [2, 3, 4, 5, 7, 10, 14], MIN_CUBO = 5, MAX_TRAMO = 3 * 3600;
  // cu: cultivo del que toma el Kc y la raiz; c: copa de partida (m); o: objetivo de partida
  var TIPOS = {
    olivo: { cu: "olivo", c: 3.5, o: "mantener" }, almendro: { cu: "almendro", c: 3.5, o: "mantener" }, higuera: { cu: "higuera", c: 4, o: "mantener" }, algarrobo: { cu: "algarrobo", c: 5, o: "mantener" },
    limonero: { cu: "citricos", c: 3, o: "cosecha" }, naranjo: { cu: "citricos", c: 3, o: "cosecha" }, melocotonero: { cu: "frutal_hueso", c: 3, o: "cosecha" },
    ciruelo: { cu: "frutal_hueso", c: 3, o: "cosecha" }, granado: { cu: "granado", c: 3, o: "cosecha" }, manzano: { cu: "frutal_pepita", c: 3, o: "cosecha" }
  };
  function propia(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function cultivo(k) { var c = TIPOS[k].cu; return Cultivos.de(c); }
  function m2(d) { return Math.PI * d * d / 4; }

  // ------------------------------------------------------------ guardado: { id de parcela: { l: arboles, d: cada cuantos dias, q: L/min (0 = sin medir), cubo, med, peso: el cubo se pesa, tara: kg del cubo vacio o null, seg: segundos de un llenado que falta pesar, g: grifo, r: ruta a medias, s: suelo elegido (sin el, el del primer sector), h: cm hasta la roca, 0 = no hay (sin el, los del primer sector) } }
  function vacio() { return { l: [], d: 7, q: 0, cubo: 10, med: [], peso: false, tara: null, seg: 0, g: null, r: null }; }
  function entre(x, a, b, si) { x = +x; return isFinite(x) && x >= a && x <= b ? x : si; }
  function sitio(x) { return Array.isArray(x) && typeof x[0] === "number" && typeof x[1] === "number" && Math.abs(x[0]) <= 90 && Math.abs(x[1]) <= 180 ? [x[0], x[1]] : null; }
  function fechaOk(f) { return typeof f === "string" && /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(Date.parse(f)); }
  function limpiar(x) {
    var o = {};
    if (!x || typeof x !== "object" || !x.sueltos || typeof x.sueltos !== "object") return o;
    Object.keys(x.sueltos).forEach(function (p) {
      var y = x.sueltos[p], v = vacio(), ids = {};
      if (!/^[a-z0-9]+$/.test(p) || !y || !Array.isArray(y.l)) return;
      y.l.forEach(function (a) {
        var s = a && sitio([a.lat, a.lon]), n = a && Math.round(entre(a.n, 1, 9999, 0));
        if (!s || !n || ids[n] || !propia(TIPOS, a.k) || v.l.length >= MAX) return;
        ids[n] = 1;
        v.l.push({ n: n, k: a.k, lat: s[0], lon: s[1], c: entre(a.c, .5, 12, TIPOS[a.k].c), p: entre(a.p, .5, 4, 2), o: ["mantener", "cosecha", "no"].indexOf(a.o) >= 0 ? a.o : TIPOS[a.k].o, u: fechaOk(a.u) ? a.u : "" });
      });
      v.d = DIAS.indexOf(+y.d) >= 0 ? +y.d : 7; v.q = entre(y.q, .5, 200, 0); v.cubo = entre(y.cubo, 1, 200, 10); v.g = sitio(y.g);
      v.med = (Array.isArray(y.med) ? y.med : []).filter(function (q) { return entre(q, .5, 200, 0) > 0; }).slice(-3);
      v.peso = y.peso === true; v.tara = typeof y.tara === "number" ? entre(y.tara, 0, 50, null) : null; v.seg = entre(y.seg, MIN_CUBO, 86400, 0);
      if (["franco_arenoso", "franco_arcilloso", "nose"].indexOf(y.s) >= 0) v.s = y.s;
      if (y.h === 0 || typeof y.h === "number" && entre(y.h, 10, 300, 0)) v.h = Math.round(y.h);
      var r = y.r;
      if (r && Array.isArray(r.l) && r.h && typeof r.h === "object") {
        var l = r.l.filter(function (q) { return Array.isArray(q) && ids[q[0]] && isFinite(q[1]) && q[1] >= 0; }).map(function (q) { return [+q[0], +q[1]]; }), h = {};
        l.forEach(function (q) { if (propia(r.h, q[0]) && isFinite(r.h[q[0]]) && r.h[q[0]] >= 0) h[q[0]] = +r.h[q[0]]; });
        if (l.length) v.r = { l: l, h: h, s: entre(r.s, 0, 1e7, 0), t: entre(r.t, 0, 1e14, 0) };
      }
      o[p] = v;
    });
    return o;
  }
  // Arbol nuevo: copia las medidas del ultimo del mismo tipo. null si ya no caben mas
  function nuevo(x, k, lat, lon) {
    if (!propia(TIPOS, k) || x.l.length >= MAX) return null;
    var igual = x.l.filter(function (a) { return a.k === k; }).pop(), n = x.l.reduce(function (m, a) { return Math.max(m, a.n); }, 0) + 1;
    var a = { n: n, k: k, lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6, c: igual ? igual.c : TIPOS[k].c, p: igual ? igual.p : 2, o: igual ? igual.o : TIPOS[k].o, u: "" };
    x.l.push(a); return a;
  }

  // ------------------------------------------------------------ litros
  function coef(kc, o) { return kc === null || !(kc > 0) ? 0 : Math.min(o === "cosecha" ? MAX_COEF : MANTENER, 2 * kc); }
  function redondo(l) { return l >= 20 ? Math.round(l / 5) * 5 : Math.max(1, Math.round(l)); }
  /* Lo que pide un arbol. cl: lo que da Sectores.clima; suelo: datos.suelos[...]; d: dias entre riegos.
   * estado: no (el usuario no lo riega) | sin_lluvia | nada | riega. Con «riega»: dia (L al dia), pide (L en d dias), cabe (L de una vez), litros (lo que se le da), corto (no le cabe), dias (cada cuantos le cabe) */
  function dosis(a, cl, suelo, d) {
    var cu = cultivo(a.k);
    if (a.o === "no") return { estado: "no" };
    function cs(dias) { return Cultivos.kcSerie(cu, dias).map(function (k) { return coef(k, a.o); }); }
    var raw = Balance.raw(cu, suelo);
    var r = Balance.semanaEnCurso({ et0Pasada: cl.et0Pasada, kcPasada: cs(cl.diasPasada), lluviaPasada: cl.lluviaPasada, raw: raw, et0Semana: cl.et0Semana, kcSemana: cs(cl.diasSemana), lluviaSemana: cl.lluviaSemana, pasados: cl.pasados, eficiencia: 1 });
    if (r.neta === null) return { estado: "sin_lluvia" };
    if (r.neta < MM_MINIMO) return { estado: "nada" };
    return reparto(r.neta / 7 * m2(a.c), raw * m2(a.p), d);
  }
  function reparto(dia, cabe, d) {
    var pide = dia * d, corto = pide > cabe * 1.02;
    return { estado: "riega", dia: dia, pide: pide, cabe: cabe, litros: redondo(Math.min(pide, cabe)), corto: corto, dias: Math.max(1, Math.floor(cabe * 1.02 / dia)) };
  }
  // Ejemplo de pleno verano, para ver el orden de magnitud en invierno: ET0 de `et0` mm al dia, sin lluvia, con el Kc mas alto del anio
  function verano(a, suelo, d, et0) {
    var cu = cultivo(a.k); if (a.o === "no") return null;
    var k = Math.max.apply(null, Cultivos.kcSerie(cu, ["2027-06-15", "2027-07-01", "2027-07-15", "2027-08-01"]).map(function (x) { return x || 0; }));
    return k ? reparto(et0 * coef(k, a.o) * m2(a.c), Balance.raw(cu, suelo) * m2(a.p), d) : null;
  }

  // ------------------------------------------------------------ manguera
  // L/min de llenar un cubo; 0 si ha sido demasiado corto para fiarse o no es posible
  function caudal(litros, s) { return s >= MIN_CUBO && litros > 0 ? entre(litros / s * 60, .5, 200, 0) : 0; }
  // Litros de un cubo pesado: un kilo de agua es un litro. null si falta un peso o queda menos de 1 kg de agua, poco para una balanza de casa
  function pesado(lleno, vacio) { return vacio >= 0 && lleno <= 250 && lleno - vacio >= 1 ? Math.round((lleno - vacio) * 100) / 100 : null; }
  function media(l) { return l.length ? Math.round(l.reduce(function (a, b) { return a + b; }, 0) / l.length * 10) / 10 : 0; }

  // ------------------------------------------------------------ a quien le toca y en que orden
  function hace(u, hoy) { return u ? Math.round((Date.parse(hoy) - Date.parse(u)) / 864e5) : Infinity; }
  function toca(a, d, hoy) { var n = hace(a.u, hoy); return n >= d || n < 0; }
  // Litros de los arboles cada dia de `dias`, desde hoy: los que toca, y otra vez cada d dias. de: { n: dosis }. El que ya tocaba y no se rego cuenta hoy
  function previstos(l, de, d, dias, hoy) {
    var r = dias.map(function () { return 0; }), h = dias.indexOf(hoy);
    if (h >= 0) l.forEach(function (a) { var z = de[a.n]; if (z && z.estado === "riega") for (var j = toca(a, d, hoy) ? h : h + d - hace(a.u, hoy); j < r.length; j += d) r[j] += z.litros; });
    return r;
  }
  function metros(a, b) { var y = (a[0] - b[0]) * 111320, x = (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180); return Math.sqrt(x * x + y * y); }
  // Siempre al mas cercano, desde el grifo; sin grifo, desde el primero
  function orden(l, g) {
    var q = l.slice(), o = [], de = g;
    while (q.length) {
      var i = 0;
      if (de) q.forEach(function (a, j) { if (metros(de, [a.lat, a.lon]) < metros(de, [q[i].lat, q[i].lon])) i = j; });
      var a = q.splice(i, 1)[0]; de = [a.lat, a.lon]; o.push(a);
    }
    return o;
  }

  // ------------------------------------------------------------ ruta a medias: r = { l: [[n, litros]], h: { n: litros dados, 0 = saltado }, s: segundos acumulados, t: reloj en marcha desde (ms) o 0 }
  function empezar(l) { return { l: l, h: {}, s: 0, t: 0 }; }
  function actual(r) { for (var i = 0; i < r.l.length; i++) if (!propia(r.h, r.l[i][0])) return i; return -1; }
  function segundos(r, ahora) { return Math.min(MAX_TRAMO, r.s + (r.t ? Math.max(0, ahora - r.t) / 1000 : 0)); }
  function reloj(r, ahora) { if (r.t) { r.s = segundos(r, ahora); r.t = 0; } else r.t = ahora; }
  // Cierra el arbol en curso; da su numero y los litros. Con `salta`, ninguno
  function cerrar(r, ahora, q, salta) {
    var i = actual(r); if (i < 0) return null;
    var l = salta ? 0 : Math.round(segundos(r, ahora) / 60 * q); r.h[r.l[i][0]] = l; r.s = 0; r.t = 0;
    return { n: r.l[i][0], litros: l };
  }

  return { previstos: previstos, TIPOS: TIPOS, DIAS: DIAS, MAX: MAX, MIN_CUBO: MIN_CUBO, vacio: vacio, limpiar: limpiar, nuevo: nuevo, cultivo: cultivo, coef: coef, dosis: dosis, verano: verano, m2: m2, caudal: caudal, pesado: pesado, media: media,
           toca: toca, hace: hace, orden: orden, metros: metros, empezar: empezar, actual: actual, segundos: segundos, reloj: reloj, cerrar: cerrar };
});
