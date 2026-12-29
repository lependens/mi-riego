/* Fotos de las tareas. Solo en este navegador (IndexedDB: en localStorage no caben) y dentro de la copia de seguridad.
 * Cada una se reduce y se vuelve a codificar antes de guardarla: ocupa poco y pierde la ubicacion que le puso la camara. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Fotos = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var BASE = "mi-riego-fotos", LADO = 1280, CALIDAD = .72, MAX = 4e6;

  function valida(id, u) { return /^[a-z0-9]+$/.test(id) && typeof u === "string" && u.length <= MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/.test(u); }
  // Lo que venga en una copia: { id: "data:image/jpeg;base64,..." }. Lo que no sea una foto se descarta
  function limpiar(x) {
    var o = {};
    if (x && typeof x === "object") Object.keys(x).forEach(function (k) { if (valida(k, x[k])) o[k] = x[k]; });
    return o;
  }
  function medidas(an, al) { var k = Math.min(1, LADO / Math.max(an, al)); return [Math.max(1, Math.round(an * k)), Math.max(1, Math.round(al * k))]; }
  function de(apuntes) { return apuntes.reduce(function (l, a) { return l.concat([a.foto, a.fotoc].filter(Boolean)); }, []); }
  function peso(o) { return Object.keys(o).reduce(function (n, k) { return n + o[k].length; }, 0); }

  var db = null;
  function abrir() {
    if (!db) db = new Promise(function (ok, mal) {
      var q = indexedDB.open(BASE, 1);
      q.onupgradeneeded = function () { q.result.createObjectStore("fotos"); };
      q.onsuccess = function () { q.result.onclose = q.result.onversionchange = function () { q.result.close(); db = null; }; ok(q.result); };
      q.onerror = q.onblocked = function () { mal(q.error || new Error("bloqueada")); };
    }).catch(function (e) { db = null; throw e; });
    return db;
  }
  function con(modo, f) {
    return abrir().then(function (b) {
      return new Promise(function (ok, mal) {
        var x = b.transaction("fotos", modo), o = {};
        x.oncomplete = function () { ok(o); }; x.onerror = x.onabort = function () { mal(x.error || new Error("foto")); };
        f(x.objectStore("fotos"), o);
      });
    });
  }
  function guardar(o) { return con("readwrite", function (s) { Object.keys(o).forEach(function (k) { s.put(o[k], k); }); }); }
  function leer(ids) { return con("readonly", function (s, o) { ids.forEach(function (k) { var q = s.get(k); q.onsuccess = function () { if (q.result) o[k] = q.result; }; }); }); }
  function borrar(ids) { return con("readwrite", function (s) { ids.forEach(function (k) { s.delete(k); }); }); }

  function reducir(f) {
    return new Promise(function (ok, mal) {
      var u = URL.createObjectURL(f), i = new Image();
      i.onload = function () {
        URL.revokeObjectURL(u);
        try {
          var m = medidas(i.naturalWidth, i.naturalHeight), c = document.createElement("canvas"), x = c.getContext("2d");
          c.width = m[0]; c.height = m[1]; x.fillStyle = "#fff"; x.fillRect(0, 0, m[0], m[1]); x.drawImage(i, 0, 0, m[0], m[1]);
          var d = c.toDataURL("image/jpeg", CALIDAD);
          if (valida("x", d)) ok(d); else mal(new Error("foto"));
        } catch (e) { mal(e); }
      };
      i.onerror = function () { URL.revokeObjectURL(u); mal(new Error("foto")); };
      i.src = u;
    });
  }
  return { limpiar: limpiar, medidas: medidas, de: de, peso: peso, guardar: guardar, leer: leer, borrar: borrar, reducir: reducir };
});
