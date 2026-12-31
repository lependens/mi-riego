/* Cuaderno de la app: riegos, abonados, cosechas, tareas y notas. Todo en este navegador. Sin interfaz: se prueba con node.
 * Cada apunte guarda una foto de la parcela y del sector: cambiar la instalacion despues no cambia lo apuntado. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Cuaderno = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var TIPOS = { riego: 1, abono: 1, nota: 1, lluvia: 1, cosecha: 1, tarea: 1 };
  // Se guardan aparte de los demas: una version antigua de la app descarta los tipos que no conoce y los borraria al guardar
  var APARTE = { cosecha: 1, tarea: 1 };
  function repartir(apuntes) { return [apuntes.filter(function (a) { return APARTE[a.tipo] !== 1; }), apuntes.filter(function (a) { return APARTE[a.tipo] === 1; })]; }
  function fechaOk(f) { return typeof f === "string" && /^\d{4}-\d\d-\d\d$/.test(f) && !isNaN(Date.parse(f)) && new Date(f).toISOString().slice(0, 10) === f; }
  function pos(x) { x = +x; return isFinite(x) && x > 0 ? x : 0; }
  function txt(x, n) { return String(x === undefined || x === null ? "" : x).slice(0, n); }

  // mm brutos aplicados: litros que salen en esos minutos entre los m2 que riegan
  function mm(inst, minutos) { return inst.m2 > 0 && inst.lh > 0 ? inst.lh * minutos / 60 / inst.m2 : 0; }

  function limpiar(x) {
    if (!x || !Array.isArray(x.apuntes)) return [];
    return x.apuntes.filter(function (a) {
      return a && TIPOS[a.tipo] === 1 && typeof a.id === "string" && /^[a-z0-9]+$/.test(a.id) && fechaOk(a.fecha) && (a.tipo !== "riego" || (pos(a.min) && pos(a.mm))) && (a.tipo !== "tarea" || txt(a.texto, 300).trim());
    }).map(function (a) {
      var o = { id: a.id, tipo: a.tipo, fecha: a.fecha, p: txt(a.p, 20), s: txt(a.s, 20), parcela: txt(a.parcela, 40), cultivo: txt(a.cultivo, 20),
        sigpac: /^[\d:]*$/.test(txt(a.sigpac, 60)) ? txt(a.sigpac, 60) : "", min: pos(a.min), mm: pos(a.mm), producto: txt(a.producto, 80), kgha: pos(a.kgha), texto: txt(a.texto, 300) };
      if (a.tipo === "riego" && pos(a.m2)) o.m2 = Math.min(pos(a.m2), 1e8);                  // m2 que se regaron ese dia: aunque cambie el dibujo, los litros son los de entonces
      if (a.tipo === "nota" && pos(a.litros)) o.litros = Math.min(pos(a.litros), 1e7);      // lo que salio de la manguera en una ruta de arboles sueltos
      if (a.tipo === "cosecha") o.kg = Math.min(pos(a.kg), 1e7);
      if (a.tipo === "tarea") {
        o.hecha = a.hecha === true;
        // Nota y foto al crearla; comentario y foto al cerrarla. La foto es solo su identificador (ver fotos.js)
        ["nota", "cierre"].forEach(function (k) { if (txt(a[k], 300).trim()) o[k] = txt(a[k], 300); });
        ["foto", "fotoc"].forEach(function (k) { if (typeof a[k] === "string" && /^[a-z0-9]{1,30}$/.test(a[k])) o[k] = a[k]; });
      }
      return o;
    });
  }

  // mm brutos regados cada dia de la semana en un sector
  function semana(apuntes, p, s, dias) {
    return dias.map(function (d) {
      return apuntes.reduce(function (t, a) { return t + (a.tipo === "riego" && a.p === p && a.s === s && a.fecha === d ? a.mm : 0); }, 0);
    });
  }

  // Lluvia medida por el usuario en una parcela: { fecha: mm }. Un 0 tambien vale: alli no llovio
  function lluvias(apuntes, p) {
    var m = {};
    ordenar(apuntes).reverse().forEach(function (a) { if (a.tipo === "lluvia" && a.p === p) m[a.fecha] = a.mm; });
    return m;
  }

  /* Agua regada en un anio natural, por sector: [{ s, mm, m3 }]. Cada riego cuenta con sus m2. A los apuntados antes de guardarlos (enero de 2027) se les pone
   * `area(s)`, los m2 de ahora, o 0 si no se saben. m3 es null si no se sabe la superficie de ninguno; `sin`, si falta la de alguno; `otra`, si alguno se rego con otra superficie que la de ahora */
  function anual(apuntes, p, anio, area) {
    var m = {};
    apuntes.forEach(function (a) { if (a.tipo === "riego" && a.p === p && a.fecha.slice(0, 4) === anio) m[a.s] = (m[a.s] || []).concat(a); });
    return Object.keys(m).map(function (s) {
      var x = area(s), o = { s: s, mm: 0, m3: null }, sin = false;
      m[s].forEach(function (a) {
        var k = a.m2 || x; o.mm += a.mm;
        if (k > 0) o.m3 += a.mm * k / 1000; else sin = true;
        if (x > 0 && Math.abs(k - x) > x * .01) o.otra = true;
      });
      if (sin && o.m3 !== null) o.sin = true;
      return o;
    });
  }

  /* m3 dados con la manguera a los arboles sueltos en un anio. No se cuentan dos veces con los del sector: en goteo y aspersion la copa ya se resta de su superficie,
   * y a manta los m3 salen del caudal y el tiempo */
  function deArboles(apuntes, p, anio) { return apuntes.reduce(function (n, a) { return n + (a.p === p && a.fecha.slice(0, 4) === anio && a.litros ? a.litros : 0); }, 0) / 1000; }

  // El ultimo riego apuntado de un sector, o null
  function ultimo(apuntes, p, s) { return ordenar(apuntes.filter(function (a) { return a.tipo === "riego" && a.p === p && a.s === s; }))[0] || null; }

  function ordenar(apuntes) { return apuntes.slice().sort(function (a, b) { return a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : a.id < b.id ? 1 : -1; }); }

  // Tareas sin hacer, de la mas antigua a la mas lejana. `recientes`: las recien marcadas siguen a la vista para poder deshacer
  function pendientes(apuntes, recientes) {
    return ordenar(apuntes.filter(function (a) { return a.tipo === "tarea" && (!a.hecha || (recientes && recientes[a.id])); })).reverse();
  }

  /* Dias de un mes "2026-06": { hueco, dias }. hueco = casillas vacias antes del dia 1, con la semana empezando en lunes */
  function mes(ym) {
    var a = +ym.slice(0, 4), m = +ym.slice(5, 7), n = new Date(Date.UTC(a, m, 0)).getUTCDate(), l = [];
    for (var i = 1; i <= n; i++) l.push(ym + "-" + (i < 10 ? "0" : "") + i);
    return { hueco: (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7, dias: l };
  }
  function otroMes(ym, k) { return new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + k, 1)).toISOString().slice(0, 7); }

  // Numero escrito a mano: "12,5", "12.5" y "1.200" (mil doscientos). NaN si no es un numero
  function numero(s) {
    s = String(s).trim();
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "");
    return /^\d+([.,]\d+)?$/.test(s) ? parseFloat(s.replace(",", ".")) : NaN;
  }

  /* Una tarea como fichero de calendario (RFC 5545): dia entero, con aviso a las 8 de la manana. `ahora` = Date */
  function ics(a, lugar, ahora) {
    function e(x) { return String(x).replace(/\\/g, "\\\\").replace(/([;,])/g, "\\$1").replace(/\r?\n|\r/g, "\\n"); }
    function dia(f, n) { return new Date(Date.parse(f) + n * 864e5).toISOString().slice(0, 10).replace(/-/g, ""); }
    // Lineas de 75 bytes como mucho, sin partir una letra
    function dobla(l) {
      var o = "", n = 0;
      Array.from(l).forEach(function (c) { var k = c.codePointAt(0), b = k < 128 ? 1 : k < 2048 ? 2 : k < 65536 ? 3 : 4; if (n + b > 74) { o += "\r\n "; n = 1; } o += c; n += b; });
      return o;
    }
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mi riego//ES", "BEGIN:VEVENT", "UID:" + a.id + "@mi-riego", "DTSTAMP:" + ahora.toISOString().replace(/[-:]|\.\d+/g, ""),
      "DTSTART;VALUE=DATE:" + dia(a.fecha, 0), "DTEND;VALUE=DATE:" + dia(a.fecha, 1), "SUMMARY:" + e(a.texto), "DESCRIPTION:" + e(lugar),
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + e(a.texto), "TRIGGER:PT8H", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].map(dobla).join("\r\n") + "\r\n";
  }

  // CSV para Excel en castellano: punto y coma, coma decimal y BOM. Un texto que empiece por = + - @ no se ejecuta como formula
  function celda(v) {
    var s = typeof v === "number" ? String(v).replace(".", ",") : String(v);
    if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function csv(apuntes, cab, nombres) {
    var f = [cab].concat(ordenar(apuntes).reverse().map(function (a) {
      var r = a.tipo === "riego";
      return [a.fecha, nombres.tipos[a.tipo === "tarea" && a.hecha ? "hecha" : a.tipo], a.parcela, a.sigpac, nombres.cultivos[a.cultivo] || "", r ? a.min : "", r || a.tipo === "lluvia" ? Math.round(a.mm * 10) / 10 : "",
        r ? Math.round(a.mm * 10) : "", a.producto || "", a.kgha || "", [a.texto, a.nota, a.cierre].filter(Boolean).join(" · "), a.kg || ""];
    }));
    return "\ufeff" + f.map(function (l) { return l.map(celda).join(";"); }).join("\r\n") + "\r\n";
  }
  return { mm: mm, limpiar: limpiar, semana: semana, lluvias: lluvias, anual: anual, deArboles: deArboles, ultimo: ultimo, ordenar: ordenar, csv: csv, repartir: repartir, pendientes: pendientes, mes: mes, otroMes: otroMes, numero: numero, ics: ics, fechaOk: fechaOk };
});
