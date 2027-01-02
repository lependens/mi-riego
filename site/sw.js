/* Abre la app sin cobertura con lo ultimo descargado. Primero siempre la red; la copia, solo si falla.
 * Solo guarda ficheros de este dominio (la app y los datos semanales de Capitulo-2): ni teselas del mapa ni respuestas de SIGPAC. */
"use strict";
// La app antigua (/Capitulo-2/app/) esta en el mismo dominio y borra toda copia que empiece por "riego-": aqui, otro prefijo,
// y solo se borran y se leen las propias.
var PROPIAS = "mi-riego-";
var CACHE = "mi-riego-v2";
var BASE = ["./", "app.css?v=41", "balance.js?v=6", "cultivos.js?v=15", "goteros.js?v=2", "reserva.js?v=1", "sectores.js?v=47", "polygon-clipping.js?v=1", "zonas.js?v=2", "cuaderno.js?v=8", "fotos.js?v=1", "tiempo.js?v=2", "arboles.js?v=8", "suelos.js?v=1", "informe.js?v=3", "historia.js?v=1", "epocas.js?v=2", "fichas.js?v=2", "textos.js?v=64", "app.js?v=65",
  "fuentes/archivo.woff2", "app.webmanifest", "icono-192.png"];
self.addEventListener("install", function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(BASE.map(function (u) { return new Request(u, { cache: "no-cache" }); })); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (l) { return Promise.all(l.filter(function (k) { return k !== CACHE && k.indexOf(PROPIAS) === 0; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
// La pagina pregunta que ficheros lleva esta version. Si no son los suyos, avisa de que hay una nueva (ya descargada entera)
self.addEventListener("message", function (e) { if (e.data === "version" && e.source) e.source.postMessage({ ficheros: BASE }); });
var ESPERA = 4000;   // con mala cobertura la red puede tardar un minuto en fallar: a los 4 s se abre la copia, si la hay
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== self.location.origin) return;
  // GitHub Pages deja guardar la pagina 10 minutos: al abrir se pregunta siempre si ha cambiado
  var red = (e.request.mode === "navigate" ? fetch(e.request, { cache: "no-cache" }) : fetch(e.request)).then(function (r) {
    if (!r.ok) return r;
    var c = r.clone();
    return caches.open(CACHE).then(function (k) { return k.put(e.request, c); }).then(function () { return r; }, function () { return r; });
  });
  function copia() { return caches.open(CACHE).then(function (k) { return k.match(e.request, { ignoreSearch: e.request.mode === "navigate" }); }); }
  e.waitUntil(red.catch(function () {}));          // si llega tarde, la copia queda al dia para la proxima vez
  e.respondWith(Promise.race([red, new Promise(function (ok) { setTimeout(ok, ESPERA); }).then(copia).then(function (r) { return r || red; })])
    .catch(function () { return copia().then(function (r) { return r || Response.error(); }); }));
});
