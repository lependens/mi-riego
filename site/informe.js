/* Informe de campania: junta por parcela y cultivo lo apuntado entre dos fechas y lo compara con lo que recomendo la app.
 * Sin interfaz: se prueba con node. Todo se queda en este navegador.
 * Los datos semanales no guardan las semanas anteriores, asi que la recomendacion de cada semana se guarda aqui al abrir la app:
 * { p, s, l: lunes, c: cultivo, mm: mm brutos, h }. Mientras dura la semana manda la ultima, con la lluvia que ya ha caido.
 * h: todas las que se han ensenado, [hora UTC, version de la app, mm] y, si entonces habia otro cultivo, cual. Solo se aniade: ni una
 * version nueva ni un cambio de datos alteran lo ya recomendado. Lo guardado antes de tener h va sin hora ni version: ["", "", mm] */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Informe = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var MAX = 6000;            // unas 20 zonas durante cinco anios
  var CAMBIOS = 24;          // por semana y zona: si hay mas, se quedan la primera y las ultimas
  var SEGUIDO = 10 * 6e4;    // mientras se rellenan los datos la cifra baila: en 10 minutos solo cuenta la ultima
  function fechaOk(f) { return typeof f === "string" && /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(Date.parse(f)) && new Date(f).toISOString().slice(0, 10) === f; }
  function mas(f, n) { return new Date(Date.parse(f) + n * 864e5).toISOString().slice(0, 10); }
  function id(x) { return typeof x === "string" && /^[\w-]{1,20}$/.test(x); }
  function clave(x) { return x.p + "|" + x.s + "|" + x.l; }

  function limpiar(x) {
    return (x && Array.isArray(x.semanas) ? x.semanas : []).filter(function (a) {
      return a && id(a.p) && id(a.s) && id(a.c) && fechaOk(a.l) && typeof a.mm === "number" && a.mm >= 0 && a.mm < 1000;
    }).map(function (a) {
      var o = { p: a.p, s: a.s, l: a.l, c: a.c, mm: a.mm }, h = (Array.isArray(a.h) ? a.h : []).filter(vale).map(function (x) { return x.slice(0, 4); });
      if (h.length) o.h = recorta(h);
      return o;
    });
  }
  function vale(x) {
    return Array.isArray(x) && (x[0] === "" || typeof x[0] === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(x[0]) && !isNaN(Date.parse(x[0]))) &&
      typeof x[1] === "string" && /^[\w.?-]{0,12}$/.test(x[1]) && typeof x[2] === "number" && x[2] >= 0 && x[2] < 1000 && (x.length < 4 || id(x[3]));
  }
  function recorta(h) { return h.length > CAMBIOS ? [h[0]].concat(h.slice(1 - CAMBIOS)) : h; }
  function conCultivo(h, c) { return h.map(function (x) { return x.length > 3 ? x : x.concat(c); }); }
  function historial(a) { return a.h || [["", "", a.mm]]; }
  // La semana a con la recomendacion x, que se ha ensenado a la hora t con la version v
  function suma(a, x, t, v) {
    var h = a ? historial(a) : [], u;
    if (a && a.c !== x.c) h = conCultivo(h, a.c);
    if (a && !a.h && a.c === x.c && a.mm === x.mm) h = [];          // la misma cifra de antes, ya con su hora
    u = h[h.length - 1];
    if (u && u.length < 4 && u[1] === v && Date.parse(t) - Date.parse(u[0]) < SEGUIDO && Date.parse(t) >= Date.parse(u[0])) h = h.slice(0, -1);
    u = h[h.length - 1];
    if (!u || u.length > 3 || u[2] !== x.mm) h = h.concat([[t, v, x.mm]]);
    return Object.assign({}, x, { h: recorta(h) });
  }
  // Pone las nuevas en su semana. Devuelve la misma lista si no cambia nada: asi no se escribe en cada apertura
  function anotar(l, nuevas, t, v) {
    var m = {}, cambia = false;
    l.forEach(function (x) { m[clave(x)] = x; });
    nuevas.forEach(function (x) { var a = m[clave(x)]; if (!a || !a.h || a.mm !== x.mm || a.c !== x.c) { m[clave(x)] = suma(a, x, t, v); cambia = true; } });
    return cambia ? ordena(m) : l;
  }
  function ordena(m) { return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.l < b.l ? -1 : a.l > b.l ? 1 : 0; }).slice(-MAX); }
  // Al recuperar una copia: se juntan las recomendaciones de las dos, por hora, y manda la ultima. Sin horas, manda la copia
  function juntar(l, copia) {
    var m = {};
    l.forEach(function (x) { m[clave(x)] = x; });
    copia.forEach(function (y) {
      var x = m[clave(y)], ya = {}, a, b, h; if (!x || !x.h && !y.h) { m[clave(y)] = y; return; }
      function fin(w) { return w.h ? w.h[w.h.length - 1][0] : ""; }
      a = fin(x) > fin(y) ? x : y; b = a === x ? y : x;
      h = historial(a).concat(b.c === a.c ? historial(b) : conCultivo(historial(b), b.c)).filter(function (q) { var k = JSON.stringify(q); return ya[k] ? false : ya[k] = true; });
      h = h.filter(function (q) { return q[0] || !h.some(function (r) { return r[0] && r[2] === q[2]; }); });      // sin hora solo si no esta ya con ella
      h.sort(function (p, q) { return p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0; });
      m[clave(y)] = Object.assign({}, a, { h: recorta(h) });
    });
    return ordena(m);
  }
  // Al unir dos sectores, los riegos pasan al que queda: sus semanas tambien, salvo las que ese ya tiene
  function unir(l, p, viejo, nuevo) {
    var ya = {}; l.forEach(function (x) { if (x.p === p && x.s === nuevo) ya[x.l] = 1; });
    return l.filter(function (x) { return !(x.p === p && x.s === viejo && ya[x.l]); }).map(function (x) { return x.p === p && x.s === viejo ? Object.assign({}, x, { s: nuevo }) : x; });
  }

  /* e: { apuntes, semanas, hitos (siembras y finales de las zonas), de, a, lunes: el de esta semana, m2(p, s): lo que se riega ahora, o 0: solo para los riegos que no guardan sus m2 }
   * -> [{ p, parcela, sigpac, cultivos: [{ s, cultivo, siembra, acaba, n, min, mm, m3, kg, cosechas, semanas: [{ l, rec, reg, h }], rec, reg }], abonos, tareas, notas, lluvia: { mm, n }, manguera: litros dados a los arboles sueltos }]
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
      y.semanas.push({ l: w.l, rec: w.mm, reg: reg, h: (w.h || []).filter(function (x) { return x.length < 4; }) }); y.rec += w.mm; y.reg += reg;
    });
    orden.forEach(function (x) { x.cultivos.forEach(function (y) { if (!y.n && !(e.m2(x.p, y.s) > 0)) y.m3 = null; }); });      // si falta la superficie de un riego, no se da un total a medias
    return orden.filter(function (x) { return x.cultivos.length || x.abonos.length || x.tareas.length || x.notas.length || x.lluvia.n; })
      .sort(function (x, y) { return !x.p - !y.p; });      // lo que es de toda la finca, al final
  }
  return { limpiar: limpiar, anotar: anotar, juntar: juntar, unir: unir, calcular: calcular, fechaOk: fechaOk };
});
