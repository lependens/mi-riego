/* Informe de campania: junta por parcela y cultivo lo apuntado entre dos fechas y lo compara con lo que recomendo la app.
 * Sin interfaz: se prueba con node. Todo se queda en este navegador.
 * Los datos semanales no guardan las semanas anteriores, asi que la recomendacion de cada semana se guarda aqui al abrir la app:
 * { p, s, l: lunes, c: cultivo, mm: mm brutos }. Mientras dura la semana manda la ultima, con la lluvia que ya ha caido. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Informe = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var MAX = 6000;            // unas 20 zonas durante cinco anios
  function fechaOk(f) { return typeof f === "string" && /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(Date.parse(f)) && new Date(f).toISOString().slice(0, 10) === f; }
  function mas(f, n) { return new Date(Date.parse(f) + n * 864e5).toISOString().slice(0, 10); }
  function id(x) { return typeof x === "string" && /^[\w-]{1,20}$/.test(x); }
  function clave(x) { return x.p + "|" + x.s + "|" + x.l; }

  function limpiar(x) {
    return (x && Array.isArray(x.semanas) ? x.semanas : []).filter(function (a) {
      return a && id(a.p) && id(a.s) && id(a.c) && fechaOk(a.l) && typeof a.mm === "number" && a.mm >= 0 && a.mm < 1000;
    }).map(function (a) { return { p: a.p, s: a.s, l: a.l, c: a.c, mm: a.mm }; });
  }
  // Pone las nuevas en su semana. Devuelve la misma lista si no cambia nada: asi no se escribe en cada apertura
  function anotar(l, nuevas) {
    var m = {}, cambia = false;
    l.forEach(function (x) { m[clave(x)] = x; });
    nuevas.forEach(function (x) { var a = m[clave(x)]; if (!a || a.mm !== x.mm || a.c !== x.c) { m[clave(x)] = x; cambia = true; } });
    return cambia ? Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.l < b.l ? -1 : a.l > b.l ? 1 : 0; }).slice(-MAX) : l;
  }
  // Al unir dos sectores, los riegos pasan al que queda: sus semanas tambien, salvo las que ese ya tiene
  function unir(l, p, viejo, nuevo) {
    var ya = {}; l.forEach(function (x) { if (x.p === p && x.s === nuevo) ya[x.l] = 1; });
    return l.filter(function (x) { return !(x.p === p && x.s === viejo && ya[x.l]); }).map(function (x) { return x.p === p && x.s === viejo ? Object.assign({}, x, { s: nuevo }) : x; });
  }

  /* e: { apuntes, semanas, hitos (siembras y finales de las zonas), de, a, lunes: el de esta semana, m2(p, s): lo que se riega ahora, o 0: solo para los riegos que no guardan sus m2 }
   * -> [{ p, parcela, sigpac, cultivos: [{ s, cultivo, siembra, acaba, n, min, mm, m3, kg, cosechas, semanas: [{ l, rec, reg }], rec, reg }], abonos, tareas, notas, lluvia: { mm, n }, manguera: litros dados a los arboles sueltos }]
   * La comparacion solo usa semanas enteras, ya acabadas y con recomendacion guardada. Lo no apuntado cuenta como no regado: hay que decirlo */
  function calcular(e) {
    var por = {}, orden = [];
    function dentro(f) { return f >= e.de && f <= e.a; }
    function parcela(a) {
      var x = por[a.p]; if (!x) { x = por[a.p] = { p: a.p, parcela: "", sigpac: "", cultivos: [], abonos: [], tareas: [], notas: [], lluvia: { mm: 0, n: 0 }, manguera: 0 }; orden.push(x); }
      x.parcela = x.parcela || a.parcela || ""; x.sigpac = x.sigpac || a.sigpac || "";
      return x;
    }
    function cultivo(a, c) {
      var x = parcela(a), y = x.cultivos.filter(function (q) { return q.s === a.s && q.cultivo === c; })[0];
      if (!y) { y = { s: a.s, cultivo: c, siembra: "", acaba: "", n: 0, min: 0, mm: 0, m3: 0, kg: 0, cosechas: 0, semanas: [], rec: 0, reg: 0 }; x.cultivos.push(y); }
      return y;
    }
    var l = e.apuntes.slice().sort(function (a, b) { return a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0; });
    l.forEach(function (a) {
      if (!dentro(a.fecha)) return;
      var x = parcela(a), y;
      if (a.tipo === "riego") { y = cultivo(a, a.cultivo); y.n++; y.min += a.min; y.mm += a.mm; var m = a.m2 || e.m2(a.p, a.s); y.m3 = m > 0 && y.m3 !== null ? y.m3 + a.mm * m / 1000 : null; }
      else if (a.tipo === "cosecha") { y = cultivo(a, a.cultivo); y.cosechas++; y.kg += a.kg || 0; }
      else if (a.tipo === "lluvia") { x.lluvia.mm += a.mm; x.lluvia.n++; }
      else if (a.tipo === "abono") x.abonos.push(a);
      else if (a.tipo === "nota") { x.notas.push(a); x.manguera += a.litros || 0; }
      else if (a.tipo === "tarea" && a.hecha) x.tareas.push(a);
    });
    e.hitos.forEach(function (h) {
      if (!dentro(h.fecha)) return;
      if (h.tipo === "siembra") cultivo(h, h.cultivo).siembra = h.fecha;
      else if (h.tipo === "acaba") cultivo(h, h.cultivo).acaba = h.fecha;
    });
    e.semanas.forEach(function (w) {
      var fin = mas(w.l, 6); if (w.l < e.de || fin > e.a || w.l >= e.lunes) return;
      var y = cultivo(w, w.c), reg = l.reduce(function (t, a) { return t + (a.tipo === "riego" && a.p === w.p && a.s === w.s && a.cultivo === w.c && a.fecha >= w.l && a.fecha <= fin ? a.mm : 0); }, 0);
      y.semanas.push({ l: w.l, rec: w.mm, reg: reg }); y.rec += w.mm; y.reg += reg;
    });
    orden.forEach(function (x) { x.cultivos.forEach(function (y) { if (!y.n && !(e.m2(x.p, y.s) > 0)) y.m3 = null; }); });      // si falta la superficie de un riego, no se da un total a medias
    return orden.filter(function (x) { return x.cultivos.length || x.abonos.length || x.tareas.length || x.notas.length || x.lluvia.n; })
      .sort(function (x, y) { return !x.p - !y.p; });      // lo que es de toda la finca, al final
  }
  return { limpiar: limpiar, anotar: anotar, unir: unir, calcular: calcular, fechaOk: fechaOk };
});
