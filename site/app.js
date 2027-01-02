/* App de riego. Parcelas y cuaderno se guardan solo en este navegador (localStorage); no hay cuentas ni cookies.
 * Lo unico que sale del navegador: las teselas del mapa (OpenStreetMap, IGN); solo si el usuario pulsa buscar en SIGPAC,
 * el punto o el codigo de la parcela (servicio publico de consultas del FEGA); y, solo si activa el tiempo, un punto
 * redondeado a 1 km (Open-Meteo). */
(function () {
  "use strict";
  var S = window.Sectores, C = window.Cultivos, Q = window.Cuaderno, Z = window.Zonas, M = window.Tiempo, G = window.Goteros, F = window.Fotos, AR = window.Arboles, SU = window.Suelos, IN = window.Informe, RV = window.Reserva, H = window.Historia, EP = window.Epocas, FI = window.Fichas, T = window.TEXTOS_PARCELAS;
  var CLAVE = "et0_parcelas_v1", CLAVE_IDIOMA = "et0_idioma", CLAVE_CUADERNO = "et0_cuaderno_v1", CLAVE_TAREAS = "mi_riego_tareas_v1", CLAVE_TIEMPO = "mi_riego_tiempo_v1", CLAVE_ARBOLES = "mi_riego_arboles_v1", CLAVE_SEMANAS = "mi_riego_semanas_v1", CLAVE_PASADA = "mi_riego_lluvia_v1", CLAVE_COPIA = "mi_riego_copia_v1", CLAVE_COPIA_AV = "mi_riego_copia_aviso_v1", CLAVE_DIAS = "mi_riego_dias_v1", CLAVE_TECNICO = "mi_riego_tecnico_v1", SIG = "https://sigpac-hubcloud.es/";
  var CORREO = "miriegoapp@gmail.com";
  var WEB = "https://lependens.github.io/Capitulo-2/";      // pagina informativa: mapa, marcador y boletin
  var FUENTE_GOTEROS = "https://www.mapa.gob.es/ministerio/pags/Biblioteca/Revistas/pdf_Vrural/Vrural_2011_327_46_51.pdf";
  // Provincias de SIGPAC por codigo (1 a 50). Estan todas: donde hay datos lo dice el indice, no esta lista
  var PROV = ("Álava,Albacete,Alicante,Almería,Ávila,Badajoz,Illes Balears,Barcelona,Burgos,Cáceres,Cádiz,Castellón,Ciudad Real,Córdoba,A Coruña,Cuenca,Girona,Granada,Guadalajara,Gipuzkoa," +
    "Huelva,Huesca,Jaén,León,Lleida,La Rioja,Lugo,Madrid,Málaga,Murcia,Navarra,Ourense,Asturias,Palencia,Las Palmas,Pontevedra,Salamanca,Santa Cruz de Tenerife,Cantabria,Segovia,Sevilla,Soria," +
    "Tarragona,Teruel,Toledo,Valencia,Valladolid,Bizkaia,Zamora,Zaragoza").split(",").map(function (n, i) { return { codigo: i + 1, nombre: n }; }).sort(function (a, b) { return a.nombre.localeCompare(b.nombre, "es"); });
  var app = document.getElementById("app"), pie = document.getElementById("pie"), barra = document.getElementById("barra"), nueva = document.getElementById("nueva");
  var indice = null, datos = {}, parcelas = [], apuntes = [], sueltos = {}, semanas = [], historia = {}, filtro = "", aviso = "", lang = "es", guarda = true, tecnico = false, borrador = null, mapa = null, armado = null, dia = "", rutaAnt = null,
    diaCua = "", mesCua = "", recientes = {}, cerrada = "", fotoF = null;      // cuaderno: dia elegido ("" = hoy), mes a la vista, tareas recien marcadas, la ultima y la foto del formulario

  function t(k, v) {
    var s = T[lang][k];
    if (v) Object.keys(v).forEach(function (x) { s = s.split("{" + x + "}").join(v[x]); });
    return typeof s === "string" ? s.replace(/ %/g, "\u00a0%") : s;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(x, d) { return x.toLocaleString(lang === "ca" ? "ca-ES" : "es-ES", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function $(id) { return document.getElementById(id); }

  // ------------------------------------------------------------ guardado
  function leer(k) { try { return localStorage.getItem(k); } catch (e) { guarda = false; return null; } }
  function escribir(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { guarda = false; return false; } }
  function cargarParcelas() { try { parcelas = S.limpiar(JSON.parse(leer(CLAVE) || "null")); } catch (e) { parcelas = []; } }
  function guardar() {
    avanzarReservas(); limpiarPasada(); limpiarDias();
    var ok = escribir(CLAVE, JSON.stringify({ v: 1, parcelas: parcelas }));
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    anotarSemanas();
    return ok;
  }
  // Reserva del invierno dicha por el usuario: cada semana parte de la anterior, y los datos solo traen dos. Dice si ha cambiado algo
  function avanzarReservas() {
    var hay = false;
    parcelas.forEach(function (p) {
      if (sinDatos(p)) return;
      p.sectores.forEach(function (s) {
        if (!s.res || s.res.m !== "dicho") return;
        var r = planDe(p, s), n = r.raw > 0 && r.sobrante >= 0 ? RV.avanza(s.res, datos[regionDe(p).id].dias_semana[0], r.sobrante / r.raw) : s.res;
        if (n !== s.res) { s.res = n; hay = true; }
      });
    });
    return hay;
  }
  // Tareas y cosechas van en su propia clave (ver cuaderno.js); en memoria y en la copia, todo junto
  function cargarApuntes() {
    apuntes = [CLAVE_CUADERNO, CLAVE_TAREAS].reduce(function (l, k) { try { return l.concat(Q.limpiar(JSON.parse(leer(k) || "null"))); } catch (e) { return l; } }, []);
  }
  function guardarApuntes() {
    var x = Q.repartir(apuntes), a = escribir(CLAVE_CUADERNO, JSON.stringify({ v: 1, apuntes: x[0] })), b = escribir(CLAVE_TAREAS, JSON.stringify({ v: 1, apuntes: x[1] }));
    anotarSemanas();
    return a && b;
  }
  function versionApp() { var s = document.querySelector('script[src^="app.js"]'); return s ? s.getAttribute("src").split("v=")[1] : "?"; }
  // Lo recomendado cada semana, para el informe: los datos de semanas anteriores no se pueden volver a pedir. Si falla, la app sigue igual
  function cargarSemanas() { try { semanas = IN.limpiar(JSON.parse(leer(CLAVE_SEMANAS) || "null")); } catch (e) { semanas = []; } }
  function guardarSemanas(l) { if (l !== semanas) { semanas = l; escribir(CLAVE_SEMANAS, JSON.stringify({ v: 1, semanas: semanas })); } }
  function anotarSemanas() {
    var l = [];
    parcelas.forEach(function (p) {
      if (sinDatos(p)) return;
      p.sectores.forEach(function (s) {
        var r = s.id && !s.varios && planDe(p, s);
        if (r && typeof r.bruta === "number" && isFinite(r.bruta)) l.push({ p: p.id, s: s.id, l: datos[regionDe(p).id].dias_semana[0], c: s.cultivo, mm: Math.round(r.bruta * 10) / 10 });
      });
    });
    guardarSemanas(IN.anotar(semanas, l, new Date().toISOString().slice(0, 16) + "Z", versionApp()));
    anotarDias();
  }
  // ET0 y lluvia de los dias ya pasados, para el balance de varias semanas (historia.js). Tampoco se pueden volver a pedir
  function cargarDias() { try { historia = H.limpiar(JSON.parse(leer(CLAVE_DIAS) || "null")); } catch (e) { historia = {}; } }
  function guardarDias(h) { if (h !== historia) { historia = h; escribir(CLAVE_DIAS, JSON.stringify(h)); } }
  function anotarDias() {
    var h = historia;
    parcelas.forEach(function (p) {
      var c = sinDatos(p) ? null : S.climaDias(datos[regionDe(p).id], regionDe(p), p, null); if (!c) return;
      h = H.anotar(h, M.clave(p), c.diasPasada.map(function (f, i) { return [f, (c.et0Pasada || [])[i], (c.lluviaPasada || [])[i]]; }).concat(c.diasSemana.map(function (f, i) { return [f, (c.et0Semana || [])[i], (c.lluviaSemana || [])[i]]; }).filter(function (x, i) { return c.pasados[i]; })));
    });
    guardarDias(h);
  }
  // Los de sitios que ya no tienen parcela se borran
  function limpiarDias() {
    var o = {}, usa = {}; parcelas.forEach(function (p) { usa[M.clave(p)] = true; });
    var k = Object.keys(historia), q = k.filter(function (x) { return usa[x]; }); if (q.length === k.length) return;
    q.forEach(function (x) { o[x] = historia[x]; }); guardarDias(o);
  }
  // Arboles sueltos: en su propia clave, para que una version antigua de la app no los borre al guardar la parcela
  function cargarArboles() { try { sueltos = AR.limpiar(JSON.parse(leer(CLAVE_ARBOLES) || "null")); } catch (e) { sueltos = {}; } }
  function guardarArboles() { return escribir(CLAVE_ARBOLES, JSON.stringify({ v: 1, sueltos: sueltos })); }
  function nuevoId() { return Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36); }

  // ------------------------------------------------------------ fechas
  function hoyMadrid() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date()); }
  function fecha(iso, conMes) {
    var d = new Date(iso + "T12:00:00Z");
    return new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", conMes ? { day: "numeric", month: "long", timeZone: "UTC" } : { day: "numeric", timeZone: "UTC" }).format(d);
  }
  function rango(d) {
    var a = d.dias_semana[0], b = d.dias_semana[6];
    return t("semana", { a: fecha(a, a.slice(0, 7) !== b.slice(0, 7)), b: fecha(b, true) });
  }
  function diaHoy(d) { return d.dias_semana.indexOf(hoyMadrid()); }      // -1: los datos son de otra semana

  // ------------------------------------------------------------ indice de Capitulo-2: regiones, errores, avisos y atribucion
  function regiones() { return indice && indice !== "error" ? indice.regiones : null; }
  var regionesDe = {};      // region de cada sitio: con cajas que se pisan hay que recorrer los puntos. Se vacia al llegar datos
  function regionDe(p) {
    if (!regiones()) return null;
    var k = p.lat + "," + p.lon;
    if (!(k in regionesDe)) regionesDe[k] = S.regionDe(regiones(), p.lat, p.lon, datos);
    return regionesDe[k];
  }
  function delIndice(x) { return x ? esc(x[lang] || x.es || "").replace(/ %/g, "\u00a0%") : ""; }
  function errores(reg, magnitud) { return (reg.errores || []).filter(function (e) { return e.magnitud === magnitud; }).map(function (e) { return delIndice(e.texto); }).join(" "); }
  // Los de una magnitud que esta version no conoce: se ensenan igual, cada uno en su parrafo
  function otrosErrores(reg) { return (reg.errores || []).filter(function (e) { return ["et0_estimada", "et0_prevista", "lluvia"].indexOf(e.magnitud) < 0; }).map(function (e) { return delIndice(e.texto); }); }
  function zonas() {
    var l = regiones(); if (!l) return "";
    return [["zonas", true], ["zonas_prueba", false]].map(function (x) {
      var n = l.filter(function (r) { return (r.estado === "comprobada") === x[1]; }).map(function (r) { return delIndice(r.nombre); }).join(", ");
      return n ? t(x[0], { z: n }) : "";
    }).join(" ").trim();
  }
  function fuentes() { return "<p>" + (regiones() ? delIndice(indice.atribucion) + " " : "") + t("pie_fuentes") + "</p>"; }
  // El de los errores va junto a ellos, en «¿Cómo lo calculamos?»; uno nuevo se ensena arriba, a la vista
  function avisosIndice(junto) {
    return !regiones() ? "" : (indice.avisos || []).filter(function (a) { return (a.id === "error_no_es_riego") === junto; }).map(function (a) { return '<p class="' + (junto ? "" : "aviso peq") + '">' + delIndice(a.texto) + "</p>"; }).join("");
  }

  // ------------------------------------------------------------ calculo y textos del resultado
  function sinDatos(p) {
    if (!regiones()) return indice ? "error" : "cargando";
    var r = regionDe(p); return S.sinDatos(r, r && datos[r.id], hoyMadrid(), Q.lluvias(apuntes, p.id));
  }
  // De que dia son los datos, siempre a la vista; con varias parcelas, los mas antiguos. Desde S.ATRASO dias, con aviso si falta lluvia por apuntar.
  // Con «Datos atrasados» el aviso ya va en su texto
  function fechaDatos(l) {
    var hoy = hoyMadrid(), f = "", viejos = false;
    l.forEach(function (p) {
      var r = regionDe(p), d = r && datos[r.id]; if (!d || !d.dias_semana || diaHoy(d) < 0 || !d.fecha_calculo) return;
      if (!f || d.fecha_calculo < f) f = d.fecha_calculo;
      if (S.atraso(d, hoy) >= S.ATRASO && !sinDatos(p) && S.faltaLluvia(d, hoy, Q.lluvias(apuntes, p.id))) viejos = true;
    });
    return f ? { f: f, viejos: viejos } : null;
  }
  function fechaDatosTxt(l) { var x = fechaDatos(l); return !x ? "" : t(x.viejos ? "da_viejos" : "da_del", { f: fecha(x.f, true) }); }
  function fechaDatosHTML(l) { var x = fechaDatos(l); return x ? '<p class="' + (x.viejos ? "aviso" : "suave") + ' peq" id="datos-del">' + fechaDatosTxt(l) + "</p>" : ""; }
  function hechoDe(p, s) {
    var d = datos[regionDe(p).id], hay = !!s.id && !s.secano && !s.varios, x = hay && serieDe(p), y = x && riegosDe(p, s, d, x), a = d.dias_pasada[0], de = new Date(Date.parse(a) - 28 * 864e5).toISOString().slice(0, 10);
    return { resp: hay ? s.reg && s.reg[a] || "" : undefined, suele: hay && apuntes.some(function (q) { return q.tipo === "riego" && q.p === p.id && q.s === s.id && q.fecha >= de && q.fecha < a; }),
      debe: x ? S.debe(d, s, x, y, !x.om) : 0, mas: s.mas === d.dias_semana[0], hoy: diaHoy(d), mm: s.id ? Q.semana(apuntes, p.id, s.id, d.dias_semana) : [0, 0, 0, 0, 0, 0, 0], antes: s.id ? Q.semana(apuntes, p.id, s.id, d.dias_pasada) : null, lluvia: Q.lluvias(apuntes, p.id), hist: s.res && s.res.m === "lluvia" ? pasadaDe(p, d) : null };
  }
  // Los dias guardados de una parcela, y los riegos de un sector: los apuntados y los que se dan por hechos (sectores.js)
  function serieDe(p) { return H.serie(historia[M.clave(p)], pasada[M.clave(p)], Q.lluvias(apuntes, p.id)); }
  function riegosDe(p, s, d, x) {
    var r = {}; apuntes.forEach(function (a) { if (a.tipo === "riego" && a.p === p.id && a.s === s.id) r[a.fecha] = (r[a.fecha] || 0) + a.mm; });
    return S.riegoDicho(d, s, x, r, s.reg, d.dias_semana[0]);
  }
  // Color y texto de un sector hoy
  function situacion(p, s) {
    if (s.varios) { var y = arbolesHoy(p); return hayArboles(p) ? { k: y.toca ? "toca" : y.sin ? "sin" : "dia", txt: y.txt } : { k: "falta", txt: t("va_pon") }; }
    var r = planDe(p, s), h = sinDatos(p) ? null : hechoDe(p, s), x = S.situacion(r, s, h);
    x.txt = x.k === "toca" ? t("hoy") : x.prox !== undefined ? (x.prox === h.hoy + 1 ? t("manana") : t("proximo", { d: t("dias")[x.prox] })) :
      r.estado === "riega" ? t("ya") : x.k === "falta" && r.estado !== "sin_fecha" && r.estado !== "acabado" ? t("sin_caudal") : titular(r);
    return x;
  }
  function planDe(p, s) {
    var no = sinDatos(p); if (no) return { estado: no };
    var r = regionDe(p), d = datos[r.id];
    return S.plan(d, r, p, s, hechoDe(p, s));
  }
  function horas(m) {
    var h = Math.floor(m / 60), r = m % 60;
    if (!h) return t("min", { m: r });
    return r ? t("h_min", { h: h, m: (r < 10 ? "0" : "") + r }) : t("hora", { h: h });
  }
  function titular(r) {
    if (r.estado === "riega") return (r.regado ? t(r.n === 1 ? "falta_uno" : "faltan") + " " : "") + t(r.n === 1 ? "riego" : "riegos", { n: r.n, h: horas(r.minutos) });
    return r.estado === "cargando" ? "…" : t(r.estado);
  }
  function notaNada(r) { return t(r.fuera ? "nada_fuera" : "nada_det"); }      // fuera: su Kc de estos dias es 0
  function cantidad(r, s) {
    if (r.estado === "nada") return notaNada(r);
    if (r.estado !== "riega") return r.estado === "cargando" ? t("cargando") : t(r.estado + "_det", { mm: fmt(r.regado || 0, 1) });
    if (r.regado) return t(r.sinDias ? "faltan_sin" : "faltan_det", { mm: fmt(r.regado, 1), f: fmt(r.falta, 1) });
    if (s.sistema === "superficie") return t("l_total", { l: fmt(r.litros / 1000, 1) });
    return t(s.sistema === "goteo" ? "l_planta" : "l_aspersor", { l: fmt(r.litros, r.litros < 10 ? 1 : 0) });
  }
  // «2 tandas de 4 h 30», o nada si se riega de una vez
  function tandasTxt(min, r) { var x = S.tandas(min, r.tope); return x.n > 1 && !S.imposible(r) ? t("tandas", { n: x.n, h: horas(x.min) }) : ""; }
  function avisoHoras(r) {
    if (r.estado !== "riega") return "";
    if (S.imposible(r)) return t("imposible");
    if (r.masDias) return t("ta_raices", { h: horas(r.cabe) });
    return r.tanda.min > 8 * 60 ? t(r.n < 7 ? "largo" : "largo_7") : "";
  }
  // ------------------------------------------------------------ rutas
  function ruta() {
    var m = location.hash.replace(/^#\/?/, "").split("/");
    if (m[0] === "cuaderno") return m[1] === "nuevo" ? { v: "formApunte", tipo: ["abono", "nota", "tarea", "cosecha"].indexOf(m[2]) >= 0 ? m[2] : "riego" } : m[1] === "apuntar" ? { v: "elegirApunte" } : m[1] === "siembra" ? { v: "siembras" } : m[1] === "informe" ? { v: "informe" } : m[1] === "tarea" ? { v: "tarea", id: m[2] || "" } : { v: "cuaderno", lista: m[1] === "lista" };
    if (m[0] === "mas") return { v: "mas" };
    if (m[0] === "consulta") return { v: "consulta" };
    if (m[0] === "fichas") return { v: "fichas" };
    if (m[0] === "ficha" && FI.ficha(m[1])) return { v: "ficha", c: m[1] };
    if (m[0] === "hoja" && parcelas.length) { var fi = ""; try { fi = decodeURIComponent(m[1] || ""); } catch (e) { /* direccion rota: todas */ } return { v: "hoja", finca: parcelas.some(function (x) { return x.finca === fi; }) ? fi : "" }; }
    if (m[0] === "finca" && parcelas.length > 1) { var fn = ""; try { fn = decodeURIComponent(m[1] || ""); } catch (e) { /* direccion rota: una nueva */ } return { v: "finca", finca: parcelas.some(function (x) { return x.finca === fn; }) ? fn : "" }; }
    if (m[0] === "resumen") { var si = sitioDe(m[1], m[2]); if (si) return { v: "resumen", s: si }; }
    if (m[0] === "nueva") return { v: m[1] === "riego" ? "sector" : "parcela", nueva: true };
    var p = m[0] === "p" && parcelas.filter(function (x) { return x.id === m[1]; })[0];
    if (!p) return { v: "casa" };
    if (m[2] === "zonas" && contornoDe(p) && p.sectores.length) return { v: "zonas", p: p };
    if (m[2] === "mapa" && contornoDe(p)) return { v: "mapa", p: p };
    if (m[2] === "arboles" || (!p.sectores.length && (!m[2] || +m[2] >= 0))) {
      var ar = arbolesDe(p).l.filter(function (a) { return a.n === +m[3]; })[0];
      return m[3] === "ruta" ? { v: "arRuta", p: p } : m[3] === "manguera" ? { v: "arManguera", p: p } : ar ? { v: "arbol", p: p, a: ar } : { v: "arboles", p: p };
    }
    if (m[2] === "lluvia") return { v: "lluvia", p: p };
    if (["agua", "epoca"].indexOf(m[2]) >= 0 && p.sectores[+m[3] || 0]) return { v: "menu", k: m[2], p: p, i: +m[3] || 0 };
    // el formulario, por partes. #/p/<id>/sector/<i> es la direccion de antes: abre la instalacion
    if ((m[2] === "cultivo" || m[2] === "inst" || m[2] === "suelo" || m[2] === "sector") && p.sectores[m[3] === "nuevo" ? -1 : +m[3] || 0]) return { v: "sector", parte: m[2] === "sector" ? "inst" : m[2], p: p, i: +m[3] || 0 };
    if (m[2] === "editar") return { v: "parcela", p: p };
    if (m[2] === "regado" && p.sectores[+m[3] || 0]) return { v: "formApunte", tipo: "riego", p: p, i: +m[3] || 0 };
    if (m[2] === "goteros" && p.sectores[+m[3] || 0] && p.sectores[+m[3] || 0].sistema === "goteo") return { v: m[4] === "nueva" || !p.sectores[+m[3] || 0].goteros ? "formGoteros" : "goteros", p: p, i: +m[3] || 0 };
    if ((m[2] === "kc" || m[2] === "recorte") && p.sectores[+m[3] || 0] && !p.sectores[+m[3] || 0].secano && !p.sectores[+m[3] || 0].varios) return { v: m[2], p: p, i: +m[3] || 0 };
    if ((m[2] === "tecnico" || m[2] === "ficha" || m[2] === "criterio") && p.sectores[+m[3] || 0] && !p.sectores[+m[3] || 0].secano && !p.sectores[+m[3] || 0].varios) return { v: m[2], p: p, i: +m[3] || 0, c: p.sectores[+m[3] || 0].cultivo };
    if (m[2] === "sector") return { v: "sector", p: p, i: p.sectores.length };
    return { v: "ver", p: p, i: Math.min(+m[2] || 0, Math.max(0, p.sectores.length - 1)) };
  }
  function ir(h, reemplaza) { if (reemplaza) { history.replaceState(null, "", h); pintar(); } else location.hash = h; }

  function pintar() {
    var r = ruta(), clave = location.hash, cambia = clave !== rutaAnt;
    var foco = !cambia && document.activeElement && document.activeElement.getAttribute("data-k");
    if (cambia) armado = null;
    if (r.v !== "parcela" && r.v !== "sector" && r.v !== "zonas" && r.v !== "kc" && r.v !== "recorte" && r.v !== "criterio") borrador = null;      // cambios sin guardar: no reaparecen al volver
    if (r.v === "sector" && r.nueva && (!borrador || !borrador.parcela)) return ir("#/nueva", true);
    if (mapa) { mapa.remove(); mapa = null; }
    if (cambia) { arModo = { m: "ver", k: arModo.k }; arCubo = 0; }
    if (r.v !== "arRuta") pantallaLibre();
    document.documentElement.lang = lang;
    document.body.className = r.v === "casa" || r.v === "cuaderno" || r.v === "mas" ? "" : "hoja";
    if (cambia) { aviso = ""; recientes = {}; cerrada = ""; }
    app.className = r.v === "casa" || r.v === "ver" ? r.v : "";
    app.tabIndex = -1;
    ({ tecnico: verTecnico, criterio: verCriterio, ficha: verFicha, fichas: verFichas, kc: verKc, recorte: verRecorte, casa: casa, consulta: consulta, ver: ver, parcela: formParcela, finca: formFinca, zonas: formZonas, mapa: verMapa, lluvia: formLluvia, goteros: verGoteros, formGoteros: formGoteros, hoja: hoja, resumen: resumen, arboles: verArboles, arbol: verArbol, arManguera: verManguera, arRuta: verRutaArboles, sector: formSector, cuaderno: cuaderno, formApunte: formApunte, elegirApunte: elegirApunte, siembras: siembras, informe: informe, tarea: verTarea, mas: mas, menu: verMenu })[r.v](r);
    if (location.hash !== clave) return;                       // la vista ha llevado a otra: ya esta pintada
    pintarPie(r); pintarBarra(r); pintarNueva(r);
    document.title = r.v === "ver" ? r.p.nombre : (app.querySelector("h1") || {}).textContent || t("titulo");
    if (cambia && rutaAnt !== null) { window.scrollTo(0, 0); app.focus({ preventScroll: true }); }
    else if (foco) { var f = app.querySelector('[data-k="' + foco + '"]'); if (f) f.focus({ preventScroll: true }); }
    rutaAnt = clave;
  }
  // De vuelta a la parcela, en la zona que se estaba viendo
  var vista = { p: "", i: 0 };
  function vuelta(p) { return "#/p/" + p.id + (vista.p === p.id && vista.i ? "/" + vista.i : ""); }
  function volver(h, txt) { return '<a class="volver" href="' + h + '">' + esc(txt) + "</a>"; }

  function pintarPie(r) {
    pie.className = r.v === "casa" || r.v === "ver" ? r.v : "";
    pie.innerHTML = r.v === "casa" ? "<p>" + t(guarda ? "guardado" : "no_guarda") + "</p>" : r.v === "ver" || r.v === "resumen" || r.v === "arboles" || r.v === "tecnico" ? fuentes() : r.v === "parcela" ? "<p>" + t("pie_priv_txt") + "</p>" : "";
  }
  // Aviso de version nueva. Solo en pantallas sin nada a medio escribir: actualizar vuelve a cargar la pagina
  var hayNueva = false, mirada = Date.now(), registro = null;
  function pintarNueva(r) {
    var h = hayNueva && ["casa", "ver", "resumen", "cuaderno", "mas"].indexOf(r.v) >= 0 ? '<div><p><strong>' + t("nv_t") + "</strong><span>" + t("nv_ay") + '</span></p><button type="button" data-a="actualizar">' + t("nv_b") + "</button></div>" : "";
    if (nueva.innerHTML !== h) nueva.innerHTML = h;
  }
  // La pagina es vieja si alguno de sus ficheros (con su ?v=) no esta entre los de la version recien descargada
  function comparaVersion(l) {
    hayNueva = [].some.call(document.querySelectorAll("script[src], link[rel=stylesheet]"), function (e) {
      var f = e.getAttribute("src") || e.getAttribute("href"); return /^[\w-]+\.(js|css)\?v=/.test(f) && l.indexOf(f) < 0;
    });
    pintarNueva(ruta());
  }
  function buscaVersion() { if (registro && Date.now() - mirada > 6e5) { mirada = Date.now(); registro.update().catch(function () {}); } }
  function pintarBarra(r) {
    var act = r.v === "cuaderno" || r.v === "elegirApunte" || r.v === "siembras" || r.v === "informe" || r.v === "tarea" || (r.v === "formApunte" && !r.p) ? "cuaderno" : r.v === "mas" || r.v === "fichas" || (r.v === "ficha" && !r.p) ? "mas" : "riego";
    var hoy = hoyMadrid(), n = Q.pendientes(apuntes).filter(function (a) { return a.fecha <= hoy; }).length;      // tareas de hoy o atrasadas
    barra.setAttribute("aria-label", t("menu"));
    barra.innerHTML = [["riego", "#/", "M12 3c4 5.200 7 8.600 7 12a7 7 0 0 1-14 0c0-3.400 3-6.800 7-12z"], ["cuaderno", "#/cuaderno", "M6 3h12v18H6zM9 8h6M9 12h6M9 16h4"], ["mas", "#/mas", "M4 7h16M4 12h16M4 17h16"]].map(function (x) {
      return '<a href="' + x[1] + '"' + (x[0] === act ? ' aria-current="page"' : "") + '><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + x[2] + '"/></svg>' + t("b_" + x[0]) + (n && x[0] === "cuaderno" ? '<b class="num-t"><span aria-hidden="true">' + n + '</span><span class="oculto">' + t(n === 1 ? "ta_num_una" : "ta_num", { n: n }) + "</span></b>" : "") + "</a>";
    }).join("");
  }

  // Dibujo de la parcela con sus zonas, con lo guardado: sin mapa ni internet. El color dice como esta cada una hoy.
  // Las que no son la elegida (`sel`) van atenuadas, con el numero en blanco.
  // Con `sel`, cada zona lleva el numero de su sector (el de la lista de debajo) y lo abre. Con un solo sector, su nombre
  function contornoDe(p) { return p.sigpac && p.sigpac.contorno; }
  function zonasDe(p) { return p.zonas || []; }
  function dibujo(p, an, al, sel) {
    var c = contornoDe(p); if (!c) return "";
    var f = S.encaja(c, an - 8, al - 8), con = sel !== undefined;
    function pol(z, k) { return '<path class="' + k + '" d="' + Z.anillos(z).map(function (a) { return "M" + f(a).map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" ") + "Z"; }).join("") + '"/>'; }
    var ar = con ? arbolesDibujo(p, f, an, al) : { g: "", pisa: function () { return false; } };
    var nombres = "", marco = "";                            // encima de todas las zonas: si no, la vecina los tapa
    // con un solo sector y sin dividir, la parcela entera es suya; con varios sin dividir, no se sabe donde esta cada uno
    var zs = zonasDe(p).length ? zonasDe(p) : [{ c: c, s: p.sectores.length === 1 ? p.sectores[0].id : null }];
    var l = zs.map(function (z) {
      var i = indiceDe(p, z.s), x0 = i < 0 ? null : situacion(p, p.sectores[i]), otra = con && i !== sel && zs.length > 1 ? " otra" : "", g = pol(z, (i < 0 ? "libre" : "e-" + x0.k) + otra);
      if (!con || z.s === null) return g;
      if (i === sel && zs.length > 1) marco += pol(z, "elegida");
      var n = i < 0 ? t("z_libre") : nombreSector(p, i), e = i < 0 ? "" : t("e_" + x0.k), m = f([S.interior(z.c, z.h)])[0];
      if (p.sectores.length > 1) {
        if (i >= 0) nombres += '<a href="#/p/' + p.id + "/" + i + '" tabindex="-1" aria-hidden="true"><circle class="' + (otra ? "num-o" : "e-" + x0.k) + '" cx="' + m[0].toFixed(1) + '" cy="' + m[1].toFixed(1) + '" r="' + (otra ? 10 : 13) + '"/><text x="' + m[0].toFixed(1) + '" y="' + (m[1] + 5).toFixed(1) + '" class="n' + (otra ? " no" : "") + '">' + (i + 1) + "</text></a>";
      } else {
        var ancho = Math.max(n.length * 8, e.length * 7.5) + 6, x = f(z.c).map(function (q) { return q[0]; });
        // si el nombre taparia un arbol, no se pone: esta en la lista de debajo
        if (Math.max.apply(null, x) - Math.min.apply(null, x) > ancho && !ar.pisa(m, ancho)) nombres += '<text class="' + (e ? "t-" + x0.k : "") + '" x="' + m[0].toFixed(1) + '" y="' + (m[1] + (e ? -2 : 5)).toFixed(1) + '">' + n + (e ? '<tspan x="' + m[0].toFixed(1) + '" dy="16">' + e + "</tspan>" : "") + "</text>";
      }
      return i < 0 ? g : '<a href="#/p/' + p.id + "/" + i + '" aria-label="' + n + ". " + x0.txt + '">' + g + "</a>";
    });
    return '<svg class="silueta' + (con ? " grande-z" : "") + '"' + (con ? "" : ' aria-hidden="true" width="' + an + '" height="' + al + '"') + ' viewBox="-4 -4 ' + an + " " + al + '">' + l.join("") + pol({ c: c }, "borde") + marco + ar.g + nombres + "</svg>";
  }
  // Los arboles sueltos encima del dibujo, mas pequenos si estan muy juntos. pisa(m, ancho): si un texto centrado en m tapa alguno
  function arbolesDibujo(p, f, an, al) {
    var l = !hayArboles(p) ? [] : arbolesDe(p).l.map(function (a) { return { a: a, q: f([[a.lat, a.lon]])[0] }; }).filter(function (x) { return x.q[0] > 0 && x.q[0] < an - 8 && x.q[1] > 0 && x.q[1] < al - 8; });
    var cerca = l.reduce(function (n, x, i) { return l.slice(i + 1).reduce(function (k, y) { return Math.min(k, Math.sqrt(Math.pow(x.q[0] - y.q[0], 2) + Math.pow(x.q[1] - y.q[1], 2))); }, n); }, 99), r = Math.max(6, Math.min(10, cerca / 2)), d = r * 1.5;
    return {
      g: l.map(function (x) {
        return '<a href="#/p/' + p.id + "/arboles/" + x.a.n + '" tabindex="-1" aria-hidden="true"><circle class="arbol-d" cx="' + x.q[0].toFixed(1) + '" cy="' + x.q[1].toFixed(1) + '" r="' + r.toFixed(1) + '"/>' + frutoSVG(x.a.k, d.toFixed(1), 'x="' + (x.q[0] - d / 2).toFixed(1) + '" y="' + (x.q[1] - d / 2).toFixed(1) + '"') + "</a>";
      }).join(""),
      pisa: function (m, ancho) { return l.some(function (x) { return Math.abs(x.q[0] - m[0]) < ancho / 2 + r && x.q[1] > m[1] - 16 - r && x.q[1] < m[1] + 18 + r; }); }
    };
  }
  // Que arboles hay, por tipo: [[tipo, cuantos]...], en el orden de los tipos
  function cuentaArboles(p) { return Object.keys(AR.TIPOS).map(function (k) { return [k, arbolesDe(p).l.filter(function (a) { return a.k === k; }).length]; }).filter(function (x) { return x[1]; }); }
  function indiceDe(p, id) { return id ? p.sectores.map(function (s) { return s.id; }).indexOf(id) : -1; }
  function nombreSector(p, i) {
    var c = p.sectores[i].cultivo, v = !!p.sectores[i].varios, igual = p.sectores.filter(function (z) { return !!z.varios === v && (v || z.cultivo === c); }).length > 1;
    return (v ? t("varios") : T[lang].cultivos[c]) + (igual ? " " + (i + 1) : "");
  }
  // Sectores que no estan en el dibujo: se ofrece unirlos con el que parece el mismo. Nunca se tocan solos
  function sobrantesHTML(p) {
    return S.sobrantes(p).map(function (x) {
      var i = indiceDe(p, x.s.id), n = nombreSector(p, i), k = "unir" + x.s.id;
      if (!x.con) return '<p class="aviso peq">' + t("sobra", { n: n }) + "</p>";
      var j = indiceDe(p, x.con.id), c = nombreSector(p, j), q = S.instalacionAlUnir(x.s, x.con) === x.s ? n : c;
      return '<div class="aviso peq"><p>' + t("sobra_par", { n: n, c: c, q: q }) + '</p><button type="button" class="boton" data-a="unir" data-i="' + i + '" data-j="' + j + '" data-k="' + k + '">' + t(armado === k ? "unir_si" : "unir", { n: n, c: c }) + "</button></div>";
    }).join("");
  }
  function m2Libre(p) { return zonasDe(p).reduce(function (n, z) { return n + (indiceDe(p, z.s) < 0 ? Z.m2(z) : 0); }, 0); }
  // Los mismos colores y numeros, con todo escrito: una fila por sector y, si lo hay, lo que esta sin cultivo
  function listaEstados(p, sel) {
    return '<ul class="estados">' + p.sectores.map(function (s, i) {
      var x = situacion(p, s), m = zonasDe(p).length || copaEn(p, s.id) ? m2Neto(p, s.id) : 0;
      return '<li><a href="#/p/' + p.id + "/" + i + '"' + (i === sel ? ' aria-current="true"' : "") + '><i class="e-' + x.k + '">' + (i + 1) + "</i><span><strong>" + nombreSector(p, i) + "</strong>" + (m ? " · " + m2(m) : "") + "<br>" + x.txt + "</span></a></li>";
    }).join("") + (m2Libre(p) ? '<li class="libre"><i></i><span>' + t("z_libre") + " · " + m2(m2Libre(p)) + "</span></li>" : "") +
      (hayArboles(p) && !hayVarios(p) ? '<li><a href="#/p/' + p.id + '/arboles"><i class="fruto-l">' + frutoSVG(cuentaArboles(p)[0][0], 20) + "</i><span><strong>" + t("ar_t") + "</strong> · " + arbolesDe(p).l.length + "<br>" + (arbolesHoy(p).toca || arbolesHoy(p).nada ? arbolesHoy(p).txt : cuentaArboles(p).map(function (x) { return T[lang].ar_k[x[0]] + " (" + x[1] + ")"; }).join(", ")) + "</span></a></li>" : "") + "</ul>";
  }
  function m2(v) { return v >= 1e4 ? fmt(v / 1e4, 2) + "\u00a0ha" : fmt(v >= 1000 ? Math.round(v / 10) * 10 : Math.round(v), 0) + "\u00a0m²"; }
  function hayVarios(p) { return p.sectores.some(function (s) { return s.varios; }); }
  /* Superficie del sector sin la copa de los arboles sueltos que caen dentro: esos se riegan aparte. En «Varios» no se resta: es la superficie de los arboles.
   * 0 si no se sabe donde esta el sector */
  function zonasDeSector(p, id) {
    var l = zonasDe(p); if (l.length) return l.filter(function (z) { return z.s === id; });
    return p.sectores.length === 1 && contornoDe(p) ? [{ c: contornoDe(p) }] : [];
  }
  function copaEn(p, id) { return (p.sectores[indiceDe(p, id)] || {}).varios ? 0 : Z.descuento(arbolesDe(p).l, zonasDeSector(p, id)); }
  function m2Neto(p, id) { return zonasDeSector(p, id).reduce(function (n, z) { return n + Z.m2(z); }, 0) - copaEn(p, id); }
  function restaHTML(p) {
    var n = p.sectores.reduce(function (n, s) { return n + copaEn(p, s.id); }, 0);
    return n >= .5 ? '<p class="suave peq">' + t("ar_resta", { x: m2(n) }) + "</p>" : "";
  }
  function m2Sector(p, id) { return zonasDe(p).reduce(function (n, z) { return n + (z.s === id ? Z.m2(z) : 0); }, 0); }
  function superficie(p) {
    var ha = p.sigpac ? p.sigpac.ha : 0;
    return !ha ? "" : ha < 0.1 ? fmt(ha * 1e4, 0) + "\u00a0m²" : fmt(ha, 2) + "\u00a0ha";
  }

  // ------------------------------------------------------------ inicio
  function casa() {
    var h = ['<div class="cab"><h1>' + t(parcelas.length ? "titulo" : "vacio_t") + '</h1><button type="button" class="idioma" data-a="idioma" data-k="idioma" lang="' + (lang === "es" ? "ca" : "es") + '">' + t("otro_idioma") + "</button></div>"];
    if (!parcelas.length) {
      h.push("<p>" + t("vacio") + '</p><a class="boton lleno" href="#/nueva">' + t("anadir") + '</a><a class="boton" href="#/consulta">' + t("co_ir") + '</a><p class="suave peq">' + zonas() + "</p>");
      app.innerHTML = h.join(""); return;
    }
    var l = [], de = {};
    parcelas.forEach(function (p) { p.sectores.forEach(function (s, i) { if (s.varios) return; var x = { id: p.id + "/" + i, p: p, i: i, s: s, r: planDe(p, s), hecho: sinDatos(p) ? null : hechoDe(p, s) }; l.push(x); de[x.id] = x; }); });
    var o = S.inicio(l), sola = l.length === 1, motivos = l.map(function (x) { return x.r.estado; }).filter(function (e, i, m) { return m.indexOf(e) === i; });
    h = [l.length ? heroeHTML(o, de, sola, motivos) : cabHoy("gris") + "<h1>" + t("ar_t") + "</h1></div>"];
    if (aviso) h.push('<p class="sello" role="status">' + esc(aviso) + "</p>");
    ["espera", "caducado", "atrasado", "sin_region"].forEach(function (k) { if (motivos.indexOf(k) >= 0 && !(o.estado === "sin" && motivos.length === 1)) h.push('<p class="aviso peq">' + t(k + "_det") + "</p>"); });
    o.avisos.forEach(function (a) {
      var x = de[a.id];
      h.push('<a class="aviso toca-a" href="#/p/' + x.p.id + (a.k === "acabado" || a.k === "sin_dias" ? "/" : a.k === "sin_fecha" ? "/cultivo/" : "/inst/") + x.i + '"><span><strong>' + t(a.k === "sin_dias" ? "hoja_sin_dia" : a.k === "imposible" ? "sin_caudal" : a.k) + "</strong><span>" + sitioTxt(x) + "</span></span></a>");
    });
    var dudas = l.filter(function (x) { return x.r.pregunta; });
    if (dudas.length) h.push('<a class="aviso toca-a" href="#/p/' + dudas[0].id + '"><span><strong>' + t("rg_t") + "</strong><span>" + (dudas.length > 1 ? t("i_n", { n: dudas.length }) : sitioTxt(dudas[0])) + "</span></span></a>");
    S.fincas(parcelas).forEach(function (g) {
      (g.nombre ? g.parcelas.slice(0, 1) : g.parcelas).forEach(function (p) {
        var c = cargaDia(p); if (!c || !c.pasa.length) return;
        h.push('<a class="aviso toca-a" href="#/p/' + c.l.filter(function (x) { return x.on[c.pasa[0]]; }).concat({ id: p.id })[0].id + '"><span><strong>' + t("ld_casa") + "</strong><span>" + esc(g.nombre || p.nombre) + ": " + listaDias(c.pasa) + "</span></span></a>");
      });
    });
    parcelas.forEach(function (p) {
      var x = arbolesHoy(p); if (!x.r && !x.toca) return;
      h.push('<a class="aviso toca-a arbolada" href="#/p/' + p.id + "/arboles" + (x.r ? "/ruta" : "") + '"><span><strong>' + (x.r ? t("ar_seguir") : x.txt) + "</strong><span>" + esc(p.nombre) + (x.r ? "" : " · " + x.det) + "</span></span></a>");
    });
    if (copiaVieja()) h.push('<section class="aviso junta"><p><strong>' + t("copia_vieja") + "</strong><br>" + t("copia_vieja_det") + '</p><button type="button" class="boton" data-a="copia_ir">' + t("copia_b") + '</button><button type="button" class="boton plano" data-a="copia_luego">' + t("copia_luego") + "</button></section>");
    h.push(avisosIndice(false), fechaDatosHTML(parcelas));
    var grupos = S.fincas(parcelas), hay = grupos.some(function (g) { return g.nombre; });
    grupos.forEach(function (g) {
      h.push('<section class="grupo"><div class="grupo-t"><h2>' + (g.nombre ? esc(g.nombre) : t(hay ? "fi_otras" : parcelas.length === 1 ? "tu_parcela" : "mis")) + "</h2>" +
        (g.nombre && parcelas.length > 1 ? '<a href="' + rutaFinca(g.nombre) + '" aria-label="' + t("fi_cambiar") + ": " + esc(g.nombre) + '">' + t("fi_cambiar") + "</a>" : "") + '</div><div class="lista">');
      M.sitios(g).forEach(function (s) { h.push('<div class="caja">' + tiraHTML(s) + s.parcelas.map(filaHTML).join("") + "</div>"); });
      h.push("</div>");
      // con una sola finca, casi siempre se quiere ampliar esa
      if (!g.nombre && parcelas.length > 1) h.push('<a class="boton plano" href="' + rutaFinca(grupos.length === 2 ? grupos[0].nombre : "") + '">' + (grupos.length === 2 ? t("fi_ampliar", { f: esc(grupos[0].nombre) }) : t("fi_juntar")) + "</a>");
      h.push("</section>");
    });
    h.push('<a class="boton" href="#/hoja">' + t("hoja_ir") + '</a><a class="boton plano" href="#/nueva">+ ' + t("anadir") + '</a><a class="boton plano" href="#/consulta">' + t("co_ir") + "</a>");
    app.innerHTML = h.join("");
  }
  function mayus(x) { return x.charAt(0).toUpperCase() + x.slice(1); }
  function sitioTxt(x) { return nombreSector(x.p, x.i) + " · " + esc(x.p.nombre); }
  function cabHoy(color) {
    var hoy = hoyMadrid();
    return '<div class="heroe hoy' + (color ? " " + color.trim() : "") + '"><div class="cab"><span>' + mayus(t("dias")[(new Date(hoy + "T12:00:00Z").getUTCDay() + 6) % 7]) + " " + fecha(hoy, true) + '</span><button type="button" class="idioma" data-a="idioma" data-k="idioma" lang="' + (lang === "es" ? "ca" : "es") + '">' + t("otro_idioma") + "</button></div>";
  }
  // Lo de hoy de un vistazo. Con un solo sector, el titulo ya dice las horas
  function heroeHTML(o, de, sola, motivos) {
    var quedan = o.hoy.filter(function (x) { return !x.hecho; }), hechos = o.hoy.length - quedan.length, e = o.estado, uno = motivos.length === 1 ? motivos[0] : "incompleto", sub = "";
    var tit = e === "toca" ? (hechos ? t(quedan.length === 1 ? "i_queda" : "i_quedan", { n: quedan.length }) : sola ? t("i_horas", { h: horas(quedan[0].min) }) : t(quedan.length === 1 ? "i_una" : "i_zonas", { n: quedan.length })) :
      e === "sin" ? t(uno === "espera" ? "i_espera" : uno) : e === "ya" ? t("i_no") : t({ hecho: "i_hecho", no: "i_no", sin_dias: "hoja_sin_dia", falta: "i_falta", nada: "i_nada", semana: "hecho", sin_cultivo: "sin_cultivo", secano: "secano" }[e]);
    if (e === "hecho" || e === "no" || e === "ya") {
      var x = o.prox && o.prox.l.length === 1 && o.prox.l[0];
      sub = !o.prox ? t("ya") + "." : t("i_prox", { d: o.prox.dia === diaDe(o, de) + 1 ? t("i_manana") : t("i_el", { d: t("dias")[o.prox.dia] }), q: x ? (sola ? "" : sitioTxt(de[x.id]) + ", ") + horas(x.min) : t("i_n", { n: o.prox.l.length }) });
    } else if (e === "nada") {
      var notas = Object.keys(de).map(function (k) { return de[k].r; }).filter(function (r) { return r.estado === "nada"; }).map(notaNada);
      sub = notas.every(function (n) { return n === notas[0]; }) ? notas[0] : "";
    } else if (e === "sin_cultivo" || e === "secano") sub = t(e + "_det");
    else if (e === "sin" && uno !== "cargando" && motivos.length === 1) sub = t(uno + "_det");
    if (o.sin && e !== "sin") sub += (sub ? " " : "") + t(o.sin === 1 ? "i_sin_una" : "i_sin", { n: o.sin });
    var color = e === "toca" ? "" : e === "sin" ? " gris" : e === "falta" || e === "sin_dias" ? " ojo" : " verde";
    return cabHoy(color) + "<h1>" + tit + "</h1>" + (sub ? "<p>" + sub + "</p>" : "") +
      (o.hoy.length ? "<ul>" + o.hoy.map(function (y) { return hoyHTML(de[y.id], y, sola); }).join("") + "</ul>" : "") + "</div>";
  }
  function diaDe(o, de) { return de[o.prox.l[0].id].hecho.hoy; }
  function hoyHTML(x, y, sola) {
    var at = ' data-p="' + x.p.id + '" data-i="' + x.i + '"', k = x.p.id + x.s.id, que = sitioTxt(x);
    if (!y.hecho) return "<li><div><span><strong>" + (sola ? nombreSector(x.p, x.i) : horas(y.min)) + "</strong><span>" + (sola ? esc(x.p.nombre) : que) + "</span>" + (tandasTxt(y.min, x.r) ? "<span>" + mayus(t("en_tandas", { x: tandasTxt(y.min, x.r) })) + "</span>" : "") + '</span><button type="button" class="regar" data-a="regar" data-k="h' + k + '"' + at + ' aria-label="' + t("he_regado") + ": " + que + ", " + horas(y.min) + '">' + t("he_regado") + "</button></div></li>";
    var u = regadoHoy(x.p, x.s), p = pasoDe(u.min);
    function boton(s) { return '<button type="button" data-a="horas" data-d="' + s + '" data-k="' + (s < 0 ? "m" : "n") + k + '"' + at + ' aria-label="' + t(s < 0 ? "i_menos" : "i_mas", { m: p }) + ": " + que + '">' + (s < 0 ? "−" : "+") + "</button>"; }
    return "<li><div><span><strong>✓ " + t("i_regado", { h: horas(Math.round(u.total)) }) + "</strong><span>" + que + '</span></span><button type="button" class="enlace" data-a="deshacer" data-k="h' + k + '"' + at + ' aria-label="' + t("deshacer") + ": " + que + '">' + t("deshacer") + '</button></div><div class="otras"><span>' + t("i_otras") + "</span><span>" + boton(-1) + boton(1) + "</span></div></li>";
  }
  // Una parcela en una fila: su dibujo y, por sector, que toca y cuando
  function filaHTML(p) {
    return '<a class="fila-p" href="#/p/' + p.id + '">' + dibujo(p, 52, 52) + '<span class="cuerpo"><strong class="nom">' + esc(p.nombre) + "</strong>" + p.sectores.map(function (s, i) {
      // con arboles puestos, «Varios» ya sale en su linea
      if (s.varios) return hayArboles(p) ? "" : '<span class="z"><span>' + nombreSector(p, i) + '</span><b class="c-falta">' + t("va_pon") + "</b></span>";
      var r = planDe(p, s), x = situacion(p, s), h = sinDatos(p) ? null : hechoDe(p, s), hrs = r.estado === "riega" ? ", " + horas(r.minutos) : "";
      var txt = S.imposible(r) ? t("sin_caudal") : r.sinDias ? t("i_sin_dias") : x.k === "toca" ? t("llu_hoy") + hrs : h && h.mm[h.hoy] > 0 ? t("i_regado_hoy") :
        x.prox !== undefined ? mayus(x.prox === h.hoy + 1 ? t("i_manana") : t("dias")[x.prox]) + hrs : r.estado === "nada" ? t("i_corto_nada") : x.k === "falta" ? t("i_dato") : r.estado === "espera" ? t("i_esperando") : x.k === "sin" && r.estado !== "fuera" && r.estado !== "cargando" ? t("e_sin") : x.txt;
      return '<span class="z"><span>' + nombreSector(p, i) + '</span><b class="c-' + x.k + '">' + txt + "</b></span>";
    }).join("") + (hayArboles(p) ? '<span class="z"><span>' + t("ar_t") + '</span><b class="c-' + (arbolesHoy(p).toca ? "toca" : "dia") + '">' + arbolesHoy(p).corto + "</b></span>" : "") + "</span></a>";
  }

  // ------------------------------------------------------------ resumen de la finca y tiempo
  // La prevision se pide solo si el usuario la activa, al abrir el inicio o el resumen, y como mucho una vez por hora
  var tiempo = M.limpiar(null), pidiendo = {}, fallo = {};
  function cargarTiempo() { try { tiempo = M.limpiar(JSON.parse(leer(CLAVE_TIEMPO) || "null")); } catch (e) { tiempo = M.limpiar(null); } }
  function ahoraMadrid() { return hoyMadrid() + "T" + new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", hourCycle: "h23" }).format(new Date()).slice(0, 2); }
  function sitios() { return S.fincas(parcelas).reduce(function (l, g) { return l.concat(M.sitios(g)); }, []); }
  function sitioDe(tipo, id) {
    try { id = decodeURIComponent(id || ""); } catch (e) { return null; }
    return sitios().filter(function (s) { return tipo === "f" ? s.finca && s.finca === id : !s.finca && s.parcelas.some(function (p) { return p.id === id; }); })[0];
  }
  function rutaSitio(s) { return "#/resumen/" + (s.finca ? "f/" + encodeURIComponent(s.finca) : "p/" + s.parcelas[0].id); }
  function nombreSitio(s) { return s.finca || s.parcelas.map(function (p) { return p.nombre; }).join(" · "); }
  function pedirTiempo(s) {
    var k = M.clave(s), ms = Date.now();
    if (!tiempo.si || pidiendo[k] || !M.vieja(tiempo.l[k], ms) || ms - (fallo[k] || 0) < 3e5) return;
    pidiendo[k] = true;
    fetch(M.url(s), { credentials: "omit", referrerPolicy: "no-referrer" }).then(function (x) { if (!x.ok) throw new Error(x.status); return x.json(); }).then(function (j) {
      var x = M.leer(j); if (!x) throw new Error("respuesta");
      if (!tiempo.si) return;                                // desactivado mientras llegaba
      tiempo = M.guardar(tiempo, k, x, Date.now()); delete fallo[k]; escribir(CLAVE_TIEMPO, JSON.stringify(tiempo));
    }).catch(function () { fallo[k] = Date.now(); }).then(function () { delete pidiendo[k]; var v = ruta().v; if (v === "casa" || v === "resumen" || v === "ver") pintar(); });
  }
  /* Lluvia y ET0 desde octubre, para la reserva del invierno. Solo se pide si algun sector la usa, y una vez por semana y sitio.
   * Lo guardado de sitios que ya no la usan se borra */
  var pasada = {};
  function cargarPasada() { try { pasada = RV.guardadas(JSON.parse(leer(CLAVE_PASADA) || "null")); } catch (e) { pasada = {}; } }
  function limpiarPasada() {
    var usa = {}; parcelas.forEach(function (p) { if (p.sectores.some(function (s) { return s.res && s.res.m === "lluvia"; })) usa[M.clave(p)] = true; });
    var sobra = Object.keys(pasada).filter(function (k) { return !usa[k]; }); if (!sobra.length) return;
    sobra.forEach(function (k) { delete pasada[k]; });
    escribir(CLAVE_PASADA, JSON.stringify(pasada));
  }
  function pasadaDe(p, d) {
    var k = M.clave(p), id = "r" + k, tr = RV.tramo(d.dias_pasada[0]);
    if (!tr || RV.vale(pasada[k], tr)) return pasada[k] || null;
    if (pidiendo[id] || Date.now() - (fallo[id] || 0) < 3e5) return null;
    pidiendo[id] = true;
    fetch(RV.url(k, tr), { credentials: "omit", referrerPolicy: "no-referrer" }).then(function (x) { if (!x.ok) throw new Error(x.status); return x.json(); }).then(function (j) {
      var x = RV.leer(j, tr); if (!x) throw new Error("respuesta");
      pasada[k] = x; delete fallo[id]; escribir(CLAVE_PASADA, JSON.stringify(pasada));
    }).catch(function () { fallo[id] = Date.now(); }).then(function () { delete pidiendo[id]; anotarSemanas(); repintar(); });
    return null;
  }
  function vistaDe(s) { pedirTiempo(s); return tiempo.si ? M.vista(tiempo.l[M.clave(s)], ahoraMadrid()) : null; }
  var CIELO = {
    sol: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>',
    luna: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>',
    claros: '<path d="M8 3v1.500M2.800 8.500h1.500M4.200 4.700l1.100 1.100M11.800 4.700l-1 1M5.500 11.500a3.500 3.500 0 1 1 6-3.400"/><path d="M8.500 20h8.500a3.700 3.700 0 0 0 .4-7.400 5 5 0 0 0-9.600.9A3.300 3.300 0 0 0 8.500 20z"/>',
    nubes: '<path d="M7 19h10.500a4.200 4.200 0 0 0 .5-8.400 6 6 0 0 0-11.500 1A3.800 3.800 0 0 0 7 19z"/>',
    niebla: '<path d="M4 8h13M7 12h13M4 16h11M18 16h2"/>',
    llovizna: '<path d="M7 14.500h10.500a4 4 0 0 0 .4-8A6 6 0 0 0 6.500 7.500a3.600 3.600 0 0 0 .5 7zM9 18v1.500M15 18v1.500"/>',
    lluvia: '<path d="M7 14.500h10.500a4 4 0 0 0 .4-8A6 6 0 0 0 6.500 7.500a3.600 3.600 0 0 0 .5 7zM8.500 17.500l-1 3.500M12.500 17.500l-1 3.500M16.500 17.500l-1 3.500"/>',
    nieve: '<path d="M7 14.500h10.500a4 4 0 0 0 .4-8A6 6 0 0 0 6.500 7.500a3.600 3.600 0 0 0 .5 7zM8 18.500v.1M12 18.500v.1M16 18.500v.1M10 21.500v.1M14 21.500v.1"/>',
    tormenta: '<path d="M7 14.500h10.500a4 4 0 0 0 .4-8A6 6 0 0 0 6.500 7.500a3.600 3.600 0 0 0 .5 7zM13 12.500l-3 4.500h3.500L11 21.500"/>'
  };
  function icono(c, tam, noche) {
    var k = M.cielo(c); if (!k) return "";
    return '<svg class="cielo" aria-hidden="true" width="' + tam + '" height="' + tam + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + CIELO[noche && k === "sol" ? "luna" : k] + "</svg>";
  }
  function cieloTxt(c, noche) { var k = M.cielo(c); return k ? t("cielos")[noche && k === "sol" ? "noche" : k] : ""; }
  function grados(x) { return x === null ? "–" : fmt(Math.round(x) || 0, 0) + "°"; }
  function viento(x) { var i = M.rumbo(x.d); return x.v === null ? "–" : (i < 0 ? "" : t("rumbos")[i] + " ") + fmt(x.v, 0) + "\u00a0km/h"; }
  function lluviaTxt(x) { return x.mm === null ? "–" : (x.mm >= .1 ? fmt(x.mm, 1) + "\u00a0mm" : "0\u00a0mm") + (x.p === null ? "" : " · " + fmt(x.p, 0) + "\u00a0%"); }
  function diaTxt(f) { return f === hoyMadrid() ? t("llu_hoy") : t("dias")[(new Date(f + "T12:00:00Z").getUTCDay() + 6) % 7]; }
  function cuando(f) { return t(f.slice(0, 10) === hoyMadrid() ? "ti_hoy_h" : "ti_dia_h", { d: diaTxt(f.slice(0, 10)), h: +f.slice(11, 13) }); }
  function avisosTiempo(s, v) {
    return M.avisos(v, s.parcelas.some(function (p) { return p.sectores.some(function (x) { return x.sistema === "aspersion"; }); })).map(function (a) {
      return { corto: t("ti_c_" + a.k), txt: a.k === "helada" ? t("ti_helada", { t: grados(a.t), c: cuando(a.f) }) : a.k === "lluvia" ? t("ti_lluvia", { mm: fmt(a.mm, 0) }) : t("ti_viento", { v: fmt(a.v, 0), c: cuando(a.f), m: fmt(a.min, 0) }) };
    });
  }
  // Tira del inicio: el tiempo de un vistazo, y la puerta al resumen
  function tiraHTML(s) {
    var v = vistaDe(s), c;
    if (!v) c = "<span><strong>" + t("re_t") + '</strong><span class="suave peq">' + t(!tiempo.si ? "re_que" : pidiendo[M.clave(s)] ? "ti_pidiendo" : "ti_no") + "</span></span>";
    else {
      var a = avisosTiempo(s, v), noche = v.ya.s === 0;
      c = icono(v.ya.c, 32, noche) + '<span><span><b class="ahora">' + grados(v.ya.t) + "</b> " + cieloTxt(v.ya.c, noche) + "</span>" +
        (a.length ? '<span class="ojo-t peq">' + a.map(function (x) { return x.corto; }).join(" · ") + "</span>" : "") + "</span>";
    }
    return '<a class="tira" href="' + rutaSitio(s) + '">' + c + "</a>";
  }
  function dato(et, v) { return "<li><span>" + et + "</span><strong>" + v + "</strong></li>"; }
  function tiempoHTML(s) {
    if (!tiempo.si) return '<section class="plano-p"><h2>' + t("ti_t") + "</h2><p>" + t("ti_invita") + '</p><button type="button" class="boton lleno" data-a="tiempo_si">' + t("ti_ver") + '</button><p class="suave peq">' + t("ti_priv") + "</p></section>";
    var v = vistaDe(s), k = M.clave(s), g = tiempo.l[k], dejar = '<button type="button" class="boton plano" data-a="tiempo_no">' + t("ti_dejar") + "</button>";
    if (!v) return '<section class="plano-p"><h2>' + t("ti_t") + '</h2><p role="status">' + t(pidiendo[k] ? "ti_pidiendo" : "ti_no") + "</p>" + (pidiendo[k] ? "" : '<button type="button" class="boton" data-a="tiempo_otra">' + t("ti_otra") + "</button>") + dejar + "</section>";
    var y = v.ya, d = v.dias[0], noche = y.s === 0, h = [];
    h.push('<section class="plano-p"><h2>' + t("ti_ahora") + '</h2><div class="tiempo-ya">' + icono(y.c, 64, noche) + '<p><b class="cifra">' + grados(y.t) + "</b><br>" + cieloTxt(y.c, noche) + '</p></div><ul class="datos">' +
      dato(t("ti_hoy_mm"), grados(d.max) + " / " + grados(d.min)) + dato(t("ti_viento_et"), viento(y)) + dato(t("ti_rachas"), y.r === null ? "–" : fmt(y.r, 0) + "\u00a0km/h") + dato(t("ti_humedad"), y.h === null ? "–" : fmt(y.h, 0) + "\u00a0%") + dato(t("ti_ll_hoy"), lluviaTxt(d)) + "</ul></section>");
    avisosTiempo(s, v).forEach(function (a) { h.push('<p class="aviso"><strong>' + a.corto + ".</strong> " + a.txt + "</p>"); });
    var dias = "<section><h2>" + t("ti_dias") + '</h2><ul class="dias-t">' + v.dias.map(function (x) {
      return '<li><span class="d"><strong>' + diaTxt(x.f) + "</strong> " + fecha(x.f) + '<span class="suave peq">' + cieloTxt(x.c) + "</span></span>" + icono(x.c, 32) + '<span class="g"><strong>' + grados(x.max) + "</strong> " + grados(x.min) + '</span><span class="peq l">' + lluviaTxt(x) + "<br>" + viento(x) + "</span></li>";
    }).join("") + "</ul></section>";
    var hs = "<section><h2>" + t("ti_horas") + '</h2><ol class="horas" tabindex="0" aria-label="' + t("ti_horas") + '">' + v.horas.map(function (x, i) {
      return "<li><strong>" + (i ? +x.f.slice(11, 13) + "\u00a0h" : t("ti_ya")) + "</strong>" + icono(x.c, 32, x.s === 0) + '<span class="oculto">' + cieloTxt(x.c, x.s === 0) + "</span><b>" + grados(x.t) + "</b><span>" + (x.mm === null ? "–" : fmt(x.mm, x.mm >= .1 ? 1 : 0) + "\u00a0mm") + "</span><span>" + viento(x) + "</span></li>";
    }).join("") + "</ol></section>";
    var mas = "<details><summary>" + t("ti_mas") + '</summary><div><ul class="datos">' + (d.sale ? dato(t("ti_sale"), d.sale) : "") + (d.pone ? dato(t("ti_pone"), d.pone) : "") + dato(t("ti_luna"), t("lunas")[M.luna(Date.now())]) + "</ul></div></details>";
    var hora = new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(g.ms));
    return { arriba: h.join(""), abajo: hs + dias, final: mas + '<p class="suave peq">' + t("ti_nota", { h: hora }) + (fallo[k] ? " " + t("ti_no_nueva") : "") + "</p>" + dejar };
  }
  // Suma de una serie de 7 dias, o null si falta alguno de los que se cuentan
  function suma(l, n) { l = (l || []).slice(0, n); return l.length === n && l.every(function (v) { return typeof v === "number"; }) ? l.reduce(function (a, b) { return a + b; }, 0) : null; }
  function aguaTiempoHTML(s) {
    var p = s.parcelas[0], no = sinDatos(p), h = "<section><h2>" + t("re_agua") + "</h2>";
    var d = no ? null : datos[regionDe(p).id], x = d && S.clima(d, regionDe(p), p, Q.lluvias(apuntes, p.id));
    if (!x) return h + '<p class="suave">' + (no === "cargando" ? t(no) : t((no || "fuera") + "_det")) + "</p></section>";
    function mm(v) { return v === null ? t("re_sin") : fmt(v, 1) + "\u00a0mm"; }
    var hay = x.lluviaSemana.filter(function (v) { return typeof v === "number"; }).length, seguidos = x.lluviaSemana.slice(0, hay).every(function (v) { return typeof v === "number"; });
    return h + '<p class="suave peq">' + t("re_agua_ay") + '</p><table class="agua-t"><thead><tr><td></td><th scope="col">' + t("re_pasada") + '</th><th scope="col">' + t("re_esta") + '</th></tr></thead><tbody><tr><th scope="row">' + t("re_et0") + "</th><td>" + mm(suma(x.et0Pasada, 7)) + "</td><td>" + mm(suma(x.et0Semana, 7)) + '</td></tr><tr><th scope="row">' + t("re_llovido") + "</th><td>" + mm(suma(x.lluviaPasada, 7)) + "</td><td>" + mm(hay && seguidos ? suma(x.lluviaSemana, hay) : null) + '</td></tr></tbody></table><p class="suave peq">' + t("re_agua_nota") + (s.parcelas.length > 1 ? " " + t("re_agua_de", { p: esc(p.nombre) }) : "") + "</p></section>";
  }
  function resumen(r) {
    var s = r.s, x = tiempoHTML(s), con = typeof x === "object", ha = s.parcelas.every(function (p) { return p.sigpac && p.sigpac.ha; }) ? s.parcelas.reduce(function (n, p) { return n + p.sigpac.ha; }, 0) : 0;
    var h = [volver("#/", t("mis")) + "<h1>" + esc(nombreSitio(s)) + '</h1><p class="suave">' + diaTxt(hoyMadrid()) + ", " + fecha(hoyMadrid(), true) + (ha ? " · " + superficie({ sigpac: { ha: ha } }) : "") + "</p>"];
    h.push(con ? x.arriba : "");
    h.push("<section><h2>" + t("re_riego") + '</h2><ul class="estados">' + s.parcelas.map(function (p) {
      return p.sectores.map(function (q, i) {
        if (q.varios && hayArboles(p)) return "";
        var e = situacion(p, q), z = planDe(p, q);
        return '<li><a href="#/p/' + p.id + "/" + i + '"><i class="e-' + e.k + '"></i><span><strong>' + (s.parcelas.length > 1 ? esc(p.nombre) + " · " : "") + nombreSector(p, i) + "</strong><br>" + e.txt + (z.estado === "riega" ? ". " + titular(z) : "") + "</span></a></li>";
      }).join("") + (hayArboles(p) ? '<li><a href="#/p/' + p.id + '/arboles"><i class="e-' + (arbolesHoy(p).toca ? "toca" : "dia") + '"></i><span><strong>' + (s.parcelas.length > 1 ? esc(p.nombre) + " · " : "") + t("ar_t") + "</strong><br>" + arbolesHoy(p).txt + "</span></a></li>" : "");
    }).join("") + "</ul></section>");
    h.push(con ? x.abajo : x, aguaTiempoHTML(s), con ? x.final : "");
    app.innerHTML = h.join("");
  }


  // ------------------------------------------------------------ arboles sueltos con manguera (el calculo, en arboles.js)
  var FRUTO = {
    olivo: '<path d="M12 5q2-4 7-3-2 4-7 3" fill="#4d7a2a"/><ellipse cx="12" cy="14" rx="6" ry="8" fill="#6f8f2f"/>',
    limonero: '<path d="M2 13q2-1 3-3c3-6 11-6 14 0q1 2 3 3-2 1-3 3c-3 6-11 6-14 0q-1-2-3-3" fill="#f4cf1f"/>',
    naranjo: '<path d="M12 5q3-4 8-3-3 5-8 3" fill="#4d7a2a"/><circle cx="12" cy="14" r="8" fill="#f28a1c"/><path d="M9 11h.1M14 10h.1M16 14h.1M11 16h.1M14 18h.1" stroke="#b55c05" stroke-width="1.6" stroke-linecap="round"/>',
    melocotonero: '<path d="M12 5q3-5 8-3-3 5-8 3" fill="#4d7a2a"/><circle cx="12" cy="14" r="8" fill="#f2a07a"/><path d="M12 6q-4 7 0 16" fill="none" stroke="#b94a22" stroke-width="1.6"/>',
    ciruelo: '<path d="M12 6q0-3 3-5" fill="none" stroke="#6b4a2a" stroke-width="2"/><ellipse cx="12" cy="14" rx="7" ry="8.500" fill="#46408c"/><path d="M12 6q-3 8 0 16" fill="none" stroke="#a9a4dc" stroke-width="1.400"/>',
    higuera: '<path d="M12 2q1 5 5 9c5 6 0 12-5 12s-10-6-5-12q4-4 5-9" fill="#6b3a78"/>',
    granado: '<path d="M8 1l2.500 3L12 1l1.500 3L16 1v6H8z" fill="#a3222b"/><circle cx="12" cy="14.500" r="8" fill="#c8323c"/>',
    manzano: '<path d="M12 7q0-4 3-6" fill="none" stroke="#6b4a2a" stroke-width="2"/><path d="M12 7c-3-2-9-1-9 6 0 5 4 10 9 9 5 1 9-4 9-9 0-7-6-8-9-6" fill="#8fb43a"/>',
    almendro: '<path d="M12 2c7 7 9 20 0 20s-7-13 0-20" fill="#b0713a"/><path d="M12 7v11M9 11v6M15 11v6" stroke="#7a4a20" stroke-width="1.200"/>',
    algarrobo: '<path d="M5 3c0 9 5 16 14 18 2 0 3-2 1-3C14 15 10 10 9 3 8 1 5 1 5 3" fill="#5a2f1c"/><path d="M8 8h.1M11 13h.1M15 17h.1" stroke="#b98a63" stroke-width="2" stroke-linecap="round"/>'
  };
  var arModo = { m: "ver", k: "olivo" }, arCapa = null, arCubo = 0, arLuz = null;      // modo del mapa: ver, pon, grifo o mueve; ult: el ultimo puesto. arCubo: cuando se empezo a llenar el cubo
  function arbolesDe(p) { return sueltos[p.id] || (sueltos[p.id] = AR.vacio()); }
  function hayArboles(p) { return !!sueltos[p.id] && sueltos[p.id].l.length > 0; }
  function nombreArbol(a) { return T[lang].ar_k[a.k] + " " + a.n; }
  function frutoSVG(k, tam, at) { return '<svg aria-hidden="true" ' + (at || "") + ' width="' + tam + '" height="' + tam + '" viewBox="0 0 24 24">' + FRUTO[k] + "</svg>"; }
  function litrosTxt(p, l) { var q = arbolesDe(p).q, c = t("ar_l", { l: fmt(l, 0) }); return q ? horas(Math.max(1, Math.round(l / q))) + " (" + c + ")" : c; }
  function sueloDeArboles(p) { return arbolesDe(p).s || (p.sectores[0] || {}).suelo || ""; }
  function profDeArboles(p) { var h = arbolesDe(p).h; return h === undefined ? S.prof((p.sectores[0] || {}).prof) : h; }
  function sueloArboles(p, d) { return S.sueloCon(d.suelos, sueloDeArboles(p), profDeArboles(p)); }
  /* Como estan hoy los arboles de una parcela: toca = los que hay que regar, en orden de ruta (null si ninguno); de = { n: dosis }; txt y det, para el inicio; corto, para la fila */
  function arbolesHoy(p) {
    var x = arbolesDe(p), hoy = hoyMadrid(), no = sinDatos(p), reg = no ? null : regionDe(p), d = reg && datos[reg.id], cl = d && S.climaDias(d, reg, p, Q.lluvias(apuntes, p.id)), o = { de: {}, toca: null, r: x.r, txt: "", det: "", corto: "" };
    x.l.forEach(function (a) { o.de[a.n] = cl ? AR.dosis(a, cl, sueloArboles(p, d), x.d) : { estado: a.o === "no" ? "no" : no || "fuera" }; });
    var riega = x.l.filter(function (a) { return o.de[a.n].estado === "riega"; }), l = riega.filter(function (a) { return AR.toca(a, x.d, hoy); });
    var cuantos = t(x.l.length === 1 ? "ar_uno" : "ar_n", { n: x.l.length });
    if (l.length) {
      var suma = l.reduce(function (n, a) { return n + o.de[a.n].litros; }, 0), min = x.q ? l.reduce(function (n, a) { return n + Math.max(1, Math.round(o.de[a.n].litros / x.q)); }, 0) : 0;
      o.toca = AR.orden(l, x.g); o.txt = t(l.length === 1 ? "ar_toca_uno" : "ar_toca", { n: l.length });
      o.det = min ? t("ar_total", { h: horas(min), l: fmt(suma, 0) }) : t("ar_total_l", { l: fmt(suma, 0) }); o.corto = t("llu_hoy") + (min ? ", " + horas(min) : "");
    } else if (riega.length) {
      var u = riega.map(function (a) { return a.u; }).sort()[0], f = new Date(Date.parse(u) + x.d * 864e5).toISOString().slice(0, 10), en = AR.hace(hoy, f);
      o.txt = t("ar_no_toca"); o.det = t("ar_prox", { d: en === 1 ? t("i_manana") : t("i_el", { d: t("dias")[(new Date(f + "T12:00:00Z").getUTCDay() + 6) % 7] + " " + fecha(f, en > 6) }) }); o.corto = en === 1 ? mayus(t("i_manana")) : en > 6 ? fecha(f, true) : mayus(t("dias")[(new Date(f + "T12:00:00Z").getUTCDay() + 6) % 7]);
    } else if (x.l.some(function (a) { return o.de[a.n].estado === "nada"; })) { o.nada = true; o.txt = t("ar_no_hace"); o.det = t("ar_no_hace_det"); o.corto = t("ar_nada"); }
    else { o.sin = !x.l.every(function (a) { return o.de[a.n].estado === "no"; }); o.txt = o.corto = cuantos; o.det = o.sin ? t((no || (cl ? "sin_lluvia" : "fuera")) + (no === "cargando" ? "" : "_det")) : ""; }
    return o;
  }
  function estadoArbol(p, a, z) {
    return z.estado === "riega" ? litrosTxt(p, z.litros) : t({ no: "ar_noriego", nada: "ar_nada" }[z.estado] || "ar_sindatos");
  }
  // La pantalla no se apaga durante la ruta, si el navegador lo permite. No hay alarma ni sonido
  function pantallaViva() { if (navigator.wakeLock && !arLuz) navigator.wakeLock.request("screen").then(function (l) { if (ruta().v !== "arRuta" || arLuz) return l.release(); arLuz = l; l.addEventListener("release", function () { arLuz = null; }); }).catch(function () {}); }
  function pantallaLibre() { if (arLuz) { arLuz.release().catch(function () {}); arLuz = null; } }

  /* Dibujo propio, sin mapa ni internet: contorno, arboles a escala, grifo y orden de la ruta. h: { n: litros } de los ya hechos; act: numero del que toca */
  function dibujoArboles(p, orden, h, act) {
    var x = arbolesDe(p), W = 340, H = 240, M = 26, pts = x.l.map(function (a) { return [a.lat, a.lon]; }).concat(x.g ? [x.g] : []); if (!pts.length) return "";
    // un margen de 6 m: con un solo arbol, o todos en fila, tambien hay dibujo
    var dy = 6 / 111320, dx = dy / Math.cos(pts[0][0] * Math.PI / 180), caja = pts.reduce(function (l, q) { return l.concat([[q[0] - dy, q[1] - dx], [q[0] + dy, q[1] + dx]]); }, []);
    var f0 = S.encaja(caja, W - 2 * M, H - 2 * M), f = function (l) { return f0(l).map(function (q) { return [q[0] + M, q[1] + M]; }); };
    var e = f([[pts[0][0] + dy, pts[0][1]]])[0][1], esc1 = Math.abs(f([pts[0]])[0][1] - e) / 6;      // pixeles por metro
    function xy(q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }
    var g = '<rect width="' + W + '" height="' + H + '" fill="#b3ab7c"/>', c = contornoDe(p);
    if (c) g += '<path d="M' + f(c).map(xy).join(" ") + 'Z" fill="#c1b98b" stroke="#fff" stroke-width="2"/>';
    if (orden && orden.length) g += '<path d="M' + f((x.g ? [x.g] : []).concat(orden.map(function (a) { return [a.lat, a.lon]; }))).map(xy).join("L") + '" fill="none" stroke="#fff" stroke-width="2.500" stroke-dasharray="5 5"/>';
    x.l.forEach(function (a) {
      var q = f([[a.lat, a.lon]])[0], ya = h && h[a.n] > 0;
      g += '<a href="#/p/' + p.id + "/arboles/" + a.n + '" aria-label="' + nombreArbol(a) + '"><circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + Math.max(16, a.c / 2 * esc1).toFixed(1) + '" fill="' + (ya ? "#2b6b2f" : "#5c7d3c") + '" stroke="' + (a.n === act ? "#e0a92a" : "#fff") + '" stroke-width="' + (a.n === act ? 5 : 1.5) + '"/><circle cx="' + q[0].toFixed(1) + '" cy="' + (q[1] - 3).toFixed(1) + '" r="11" fill="#fff"/>' + frutoSVG(a.k, 17, 'x="' + (q[0] - 8.5).toFixed(1) + '" y="' + (q[1] - 12).toFixed(1) + '"') + '<text x="' + q[0].toFixed(1) + '" y="' + (q[1] + 20).toFixed(1) + '">' + (ya ? "✓" : "") + a.n + "</text></a>";
    });
    if (x.g) { var z = f([x.g])[0]; g += '<circle cx="' + z[0].toFixed(1) + '" cy="' + z[1].toFixed(1) + '" r="7" fill="#0b5c8a" stroke="#fff" stroke-width="2"/><text x="' + z[0].toFixed(1) + '" y="' + (z[1] + 20).toFixed(1) + '">' + t("ar_grifo") + "</text>"; }
    return '<svg class="plano-ar" role="group" aria-label="' + t("ar_t") + '" viewBox="0 0 ' + W + " " + H + '">' + g + "</svg>";
  }

  function verArboles(r) {
    var p = r.p, x = arbolesDe(p), caja;
    if (!x.l.length && arModo.m === "ver") arModo.m = "pon";
    app.innerHTML = volver(p.sectores.length ? vuelta(p) : "#/", p.sectores.length ? p.nombre : t("mis")) + "<h1>" + t("ar_t") + '</h1><p class="suave">' + esc(p.nombre) + '</p><div id="ar_hoy" aria-live="polite"></div>' + (aviso ? '<p class="sello" role="status">' + esc(aviso) + "</p>" : "") +
      '<div id="ar_util"></div><div id="mapa" class="alto" role="application" aria-label="' + t("ar_t") + '"></div><p id="ar_aviso" class="peq" role="status"></p><div id="ar_plano"></div><div id="ar_lista"></div>' +
      "<details><summary>" + t("como") + '</summary><div class="peq">' + t("ar_como").map(function (q) { return "<p>" + q + "</p>"; }).join("") + '<p id="ar_err"></p><p><a href="https://core.ac.uk/download/48516135.pdf">IFAPA</a> · <a href="https://doi.org/10.1007/s00271-005-0010-z">Goodwin 2006</a> · <a href="https://www.ucanr.edu/node/131596">University of California</a></p></div></details>' +
      (p.sectores.length ? "" : '<a class="boton" href="#/p/' + p.id + '/sector/nuevo">' + t("ar_cultivo") + '</a><a class="boton plano" href="#/p/' + p.id + '/lluvia">' + t("llu_ir") + '</a><a class="boton plano" href="#/p/' + p.id + '/editar">' + t("editar") + "</a>");
    utilArboles(p); listaArboles(p); caja = $("mapa");
    cargarLeaflet().then(function () { if (caja.isConnected && !mapa) mapaArboles(p, caja); })
      .catch(function () { if (!caja.isConnected) return; caja.hidden = true; $("ar_aviso").textContent = t("ar_sin_mapa"); $("ar_plano").innerHTML = dibujoArboles(p); });
  }
  function utilArboles(p) {
    var x = arbolesDe(p), m = arModo, h = [], a = m.m === "mueve" && x.l.filter(function (q) { return q.n === m.n; })[0], u = m.ult && x.l.filter(function (q) { return q.n === m.ult; })[0];
    function b(k, et) { return '<button type="button" class="op" data-a="ar_modo" data-m="' + k + '" data-k="arm' + k + '" aria-pressed="' + (m.m === k) + '">' + et + "</button>"; }
    h.push('<div class="ops-ar">' + (x.l.length ? b("ver", t("ar_ver")) : "") + b("pon", t("ar_pon")) + (x.l.length ? b("grifo", t("ar_grifo")) : "") + "</div>");
    if (m.m === "pon") h.push('<div class="ops-ar frutos">' + Object.keys(AR.TIPOS).map(function (k) { return '<button type="button" class="op" data-a="ar_tipo" data-t="' + k + '" data-k="art' + k + '" aria-pressed="' + (m.k === k) + '"><i>' + frutoSVG(k, 22) + "</i>" + T[lang].ar_k[k] + "</button>"; }).join("") + "</div>");
    h.push("<p>" + (a ? t("ar_guia_mueve", { a: nombreArbol(a) }) : t(m.m === "grifo" ? "ar_guia_grifo" : m.m === "pon" ? "ar_guia" : "ar_guia_ver")) + "</p>");
    if (m.m !== "ver") h.push('<button type="button" class="boton plano" data-a="ar_gps">' + t("ar_aqui") + "</button>");
    if (u) h.push('<button type="button" class="boton" data-a="ar_deshacer">' + t("ar_quitar_ult", { a: nombreArbol(u) }) + "</button>");
    var foco = document.activeElement && document.activeElement.getAttribute("data-k");
    $("ar_util").innerHTML = h.join("");
    if (foco) { var f = $("ar_util").querySelector('[data-k="' + foco + '"]'); if (f) f.focus({ preventScroll: true }); }
  }
  // Lo que toca y la lista: se rehacen solos, sin mover el mapa
  function listaArboles(p) {
    if (!$("ar_lista")) return;                               // han llegado los datos entre cambiar de direccion y pintar
    var x = arbolesDe(p), y = arbolesHoy(p), base = "#/p/" + p.id + "/arboles", hoy = hoyMadrid(), h = [], cortos = x.l.filter(function (a) { return y.de[a.n].corto; }).length, reg = !sinDatos(p) && regionDe(p);
    if (reg) $("ar_err").innerHTML = t("como_et0") + " " + errores(reg, "et0_estimada") + " " + errores(reg, "lluvia");
    var est = $("mapa") && $("mapa").hidden; if (est) $("ar_plano").innerHTML = dibujoArboles(p);
    if (!x.l.length) { $("ar_hoy").innerHTML = '<p class="aviso peq">' + t("ar_vacio") + "</p>"; $("ar_lista").innerHTML = ""; return; }
    $("ar_hoy").innerHTML = fechaDatosHTML([p]) + '<div class="caja hoy-ar"><p class="gran-ar">' + y.txt + "</p>" + (y.det ? "<p>" + y.det + "</p>" : "") + (x.q ? "" : '<p class="ojo-t">' + t("ar_sin_q") + "</p>") +
      '<a class="boton lleno" href="' + base + (x.q ? "/ruta" : "/manguera") + '">' + t(!x.q ? "ar_medir" : x.r ? "ar_seguir" : "ar_ruta") + "</a></div>" + (cortos ? '<p class="aviso peq">' + t(cortos === 1 ? "ar_corto_uno" : "ar_corto", { n: cortos, d: x.d }) + "</p>" : "");
    h.push('<label class="campo" for="ar_d">' + t("ar_cada") + '<select id="ar_d" data-ar="d">' + AR.DIAS.map(function (d) { return '<option value="' + d + '"' + (d === x.d ? " selected" : "") + ">" + t("ar_dias", { d: d }) + "</option>"; }).join("") + "</select></label>");
    if (x.q) h.push('<a class="boton" href="' + base + '/manguera">' + t("ar_q", { q: fmt(x.q, x.q % 1 ? 1 : 0) }) + "</a>");
    h.push('<ul class="lista-ar">' + x.l.map(function (a) {
      return '<li><a href="' + base + "/" + a.n + '">' + frutoSVG(a.k, 28) + "<span><strong>" + nombreArbol(a) + '</strong><span class="suave peq">' + t("ar_copa_l", { m: fmt(a.c, a.c % 1 ? 1 : 0) + "\u00a0m" }) + (a.u === hoy ? " · " + t("ar_regado") : "") + "</span></span><b>" + estadoArbol(p, a, y.de[a.n]) + "</b></a></li>";
    }).join("") + "</ul>");
    h.push(campoSuelo("ar_s", 'data-ar="s"', sueloDeArboles(p)) + campoProf("ar_h", 'data-ar="h"', profDeArboles(p)) + guiaSuelo(arTacto.p === p.id ? arTacto.k : "", sueloDeArboles(p), p));
    $("ar_lista").innerHTML = h.join("");
  }
  var arTacto = {};                                          // la prueba del suelo hecha en esta pantalla: { p: parcela, k: resultado }
  function ponSueloArboles(p, suelo, k) { arbolesDe(p).s = suelo; arTacto = { p: p.id, k: k }; hechoArboles(p, ""); }
  function hechoArboles(p, txt) {
    var ok = guardarArboles(); utilArboles(p); listaArboles(p); marcasArboles(p);
    $("ar_aviso").textContent = ok ? txt : t("no_guarda");
  }
  // Pone, mueve o situa el grifo, segun el modo. error: metros del GPS, si viene de el
  function ponArbol(p, lat, lon, error) {
    var x = arbolesDe(p), m = arModo, a;
    if (!S.enEspana(lat, lon)) { $("ar_aviso").textContent = t("fuera_zona"); return; }
    if (m.m === "grifo") { x.g = [lat, lon]; arModo = { m: "ver", k: m.k }; return hechoArboles(p, error ? t("ar_gps", { m: error }) : ""); }
    if (x.l.some(function (q) { return q.n !== m.n && AR.metros([q.lat, q.lon], [lat, lon]) < (error ? .1 : .7); })) { $("ar_aviso").textContent = t("ar_ya"); return; }
    if (m.m === "mueve") { a = x.l.filter(function (q) { return q.n === m.n; })[0]; if (a) { a.lat = lat; a.lon = lon; } arModo = { m: "ver", k: m.k }; }
    else {
      a = AR.nuevo(x, m.k, lat, lon); if (!a) { $("ar_aviso").textContent = t("ar_max", { n: AR.MAX }); return; }
      arModo.ult = a.n;
    }
    hechoArboles(p, error ? t("ar_gps", { m: error }) : a && m.m === "pon" ? t("ar_puesto", { a: nombreArbol(a) }) : "");
    if (error && mapa) mapa.panTo([lat, lon], { animate: false });
  }
  function mapaArboles(p, caja) {
    var L = window.L, x = arbolesDe(p), c = contornoDe(p), pts = x.l.map(function (a) { return [a.lat, a.lon]; }).concat(x.g ? [x.g] : []);
    mapa = L.map(caja, { zoomSnap: .5, maxZoom: 21 });
    if (pts.length) mapa.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 20, animate: false });
    else if (c) mapa.fitBounds(L.latLngBounds(c), { padding: [18, 18], maxZoom: 20, animate: false });
    else mapa.setView([p.lat, p.lon], 19);
    capas("foto");
    if (c) L.polygon(c, { color: "#fff", weight: 3, fill: false, interactive: false }).addTo(mapa);
    zonasEnMapa(p).addTo(mapa);
    arCapa = L.featureGroup().addTo(mapa); marcasArboles(p);
    mapa.on("click", function (e) {
      if (arModo.m === "ver") return;
      if (mapa.getZoom() < 17) { $("ar_aviso").textContent = t("ar_acerca"); return; }
      ponArbol(p, e.latlng.lat, e.latlng.lng);
    });
  }
  function marcasArboles(p) {
    if (!mapa || !arCapa) return;
    var L = window.L, x = arbolesDe(p), y = arbolesHoy(p); arCapa.clearLayers();
    x.l.forEach(function (a) {
      var toca = y.toca && y.toca.indexOf(a) >= 0;
      L.circle([a.lat, a.lon], { radius: a.c / 2, color: "#fff", weight: 1.5, fillColor: "#5c9a3c", fillOpacity: .35, interactive: false }).addTo(arCapa);
      L.marker([a.lat, a.lon], { title: nombreArbol(a), alt: nombreArbol(a), icon: L.divIcon({ className: "marca-ar" + (toca ? " toca" : ""), iconSize: [36, 36], html: frutoSVG(a.k, 22) + "<b>" + a.n + "</b>" }) })
        .on("click", function (e) { if (arModo.m === "ver") location.hash = "#/p/" + p.id + "/arboles/" + a.n; else if (arModo.m === "pon") $("ar_aviso").textContent = t("ar_ya"); else ponArbol(p, e.latlng.lat, e.latlng.lng); }).addTo(arCapa);
    });
    if (x.g) L.marker(x.g, { interactive: false, keyboard: false, icon: L.divIcon({ className: "grifo-ar", iconSize: [0, 0], html: "<span>" + t("ar_grifo") + "</span>" }) }).addTo(arCapa);
  }

  function verArbol(r) {
    var p = r.p, a = r.a;
    function regla(k, et, ay, min, max) { return '<label class="campo" for="ar_' + k + '"><span>' + t(et) + ': <strong id="ar_v' + k + '">' + fmt(a[k], a[k] % 1 ? 1 : 0) + ' m</strong></span><input type="range" id="ar_' + k + '" data-ar="' + k + '" min="' + min + '" max="' + max + '" step=".5" value="' + a[k] + '"></label><p class="suave peq">' + t(ay) + "</p>"; }
    app.innerHTML = volver("#/p/" + p.id + "/arboles", t("ar_t")) + '<h1 class="tit-ar">' + frutoSVG(a.k, 32) + " " + nombreArbol(a) + "</h1>" + (aviso ? '<p class="ojo-t" role="status">' + esc(aviso) + "</p>" : "") + '<div id="ar_res" aria-live="polite"></div>' +
      "<section>" + regla("c", "ar_copa", "ar_copa_ay", .5, 12) + regla("p", "ar_poceta", "ar_poceta_ay", .5, 4) + "</section>" +
      "<section><h2>" + t("ar_obj") + '</h2><div class="ops-ar">' + ["mantener", "cosecha", "no"].map(function (o) { return '<button type="button" class="op" data-a="ar_obj" data-o="' + o + '" data-k="aro' + o + '" aria-pressed="' + (a.o === o) + '">' + t(o === "no" ? "ar_noriego" : "ar_" + o) + "</button>"; }).join("") + "</div>" + '<p class="suave peq">' + t("ar_obj_ay") + (a.k === "algarrobo" ? " " + t("como_f_algarrobo") : "") + "</p>" + "</section>" +
      '<label class="campo" for="ar_u">' + t("ar_ultimo") + '<input type="date" id="ar_u" data-ar="u" max="' + hoyMadrid() + '" value="' + a.u + '"></label>' +
      '<button type="button" class="boton" data-a="ar_mover">' + t("ar_mover") + '</button><button type="button" class="boton plano rojo" data-a="ar_borrar" data-k="ar_borrar">' + t("ar_borrar") + "</button>";
    resultadoArbol(r);
  }
  function resultadoArbol(r) {
    var p = r.p, a = r.a, x = arbolesDe(p), z = arbolesHoy(p).de[a.n], reg = !sinDatos(p) && regionDe(p), v = reg && AR.verano(a, sueloArboles(p, datos[reg.id]), x.d, 6), riega = z.estado === "riega";
    $("ar_res").innerHTML = '<div class="caja hoy-ar"><p class="suave">' + t("ar_cadariego", { d: x.d }) + '</p><p class="gran-ar">' + estadoArbol(p, a, z) + "</p>" + (riega && !x.q ? '<a class="boton" href="#/p/' + p.id + '/arboles/manguera">' + t("ar_medir") + "</a>" : "") + "</div>" +
      (z.corto ? '<p class="aviso peq">' + t(z.dias > 1 ? "ar_nocabe" : "ar_nocabe_uno", { l: fmt(Math.round(z.cabe / 5) * 5, 0), d: z.dias }) + "</p>" : "") + (v ? '<p class="suave peq">' + t("ar_verano", { x: litrosTxt(p, v.litros), d: x.d }) + "</p>" : "");
  }
  function leerArbol(e) {
    var r = ruta(), k = e.getAttribute("data-ar"), x = arbolesDe(r.p);
    if (k === "d") { x.d = +e.value; guardarArboles(); listaArboles(r.p); marcasArboles(r.p); $("ar_d").focus({ preventScroll: true }); return; }
    if (k === "s") { ponSueloArboles(r.p, e.value, ""); $("ar_s").focus({ preventScroll: true }); return; }
    if (k === "h") {                                         // vacio = sin roca; un valor que no vale no se guarda
      var h = S.prof(e.value), mal = !!e.value.trim() && !h;
      if (!mal) { x.h = h; guardarArboles(); listaArboles(r.p); marcasArboles(r.p); }
      $("ar_h_mal").hidden = !mal; $("ar_h").focus({ preventScroll: true }); return;
    }
    if (!r.a) return;
    if (k === "u") { if (e.value && (!Q.fechaOk(e.value) || e.value > hoyMadrid())) return; r.a.u = e.value; }
    else { r.a[k] = +e.value; $("ar_v" + k).textContent = fmt(+e.value, +e.value % 1 ? 1 : 0) + " m"; }
    guardarArboles(); resultadoArbol(r);
  }

  function verManguera(r) {
    var p = r.p, x = arbolesDe(p);
    var medio = arCubo || x.seg, coma = function (v) { return String(v).replace(".", ","); };
    app.innerHTML = volver("#/p/" + p.id + "/arboles", t("ar_t")) + "<h1>" + t("ar_m_t") + "</h1>" + (aviso ? '<p class="sello" role="status">' + esc(aviso) + "</p>" : "") + (x.q ? '<div class="caja hoy-ar"><p class="gran-ar">' + t("ar_q", { q: fmt(x.q, x.q % 1 ? 1 : 0) }) + "</p>" + (x.med.length > 1 ? '<p class="suave">' + t("ar_m_media", { n: x.med.length, l: x.med.map(function (q) { return fmt(q, 1); }).join(" · ") }) + "</p>" : "") + "</div>" : "") +
      (medio ? "" : '<div class="dos">' + [false, true].map(function (k) { return '<button type="button" class="op" data-a="ar_peso" data-k="ar_peso' + +k + '"' + (k ? " data-si" : "") + ' aria-pressed="' + (x.peso === k) + '">' + t(k ? "ar_m_peso" : "ar_m_sabe") + "</button>"; }).join("") + "</div>") +
      '<ol class="pasos-ar">' + t(x.peso ? "ar_mp" : "ar_m").map(function (q) { return "<li>" + q + "</li>"; }).join("") + "</ol>" +
      (x.seg ? "<p><strong>" + t("ar_m_seg", { s: fmt(x.seg, 0) }) + '</strong></p><div class="dos">' + campo("ar_lleno", t("ar_m_kg"), 'inputmode="decimal"') + campo("ar_tara", t("ar_m_tara"), 'inputmode="decimal" value="' + (x.tara === null ? "" : coma(x.tara)) + '"') + '</div><p class="suave peq">' + t("ar_m_tara_ay") + "</p>" :
        x.peso ? "" : campo("ar_cubo", t("ar_cubo"), 'inputmode="decimal" value="' + coma(x.cubo) + '"' + (arCubo ? " disabled" : ""))) +
      (arCubo ? '<p class="crono-m" id="ar_seg" role="timer">0,0 s</p>' : "") + '<p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-a="' + (x.seg ? "ar_pesar" : "ar_medir") + '" data-k="ar_medir">' + t(x.seg ? "ar_m_calcula" : arCubo ? (x.peso ? "ar_m_quita" : "ar_m_lleno") : x.med.length ? "ar_m_otra" : "ar_m_empezar") + "</button>" +
      (x.seg ? '<button type="button" class="boton plano" data-a="ar_repite">' + t("ar_m_repite") + "</button>" : "") +
      (medio ? "" : campo("ar_q", t("ar_m_mano"), 'inputmode="decimal" value="' + (x.q ? String(x.q).replace(".", ",") : "") + '"') + '<button type="button" class="boton" data-a="ar_q">' + t("guardar") + "</button>");
  }

  function verRutaArboles(r) {
    var p = r.p, x = arbolesDe(p), y = arbolesHoy(p), base = "#/p/" + p.id + "/arboles", h = [volver(base, t("ar_t"))], q = x.r;
    if (!x.l.length) return ir(base, true);
    if (!x.q) return ir(base + "/manguera", true);
    function de(n) { return x.l.filter(function (a) { return a.n === n; })[0]; }
    var i = q ? AR.actual(q) : -1;
    if (q && i >= 0) {
      var a = de(q.l[i][0]), sig = q.l.slice(i + 1).filter(function (z) { return !(z[0] in q.h); })[0];
      h.push('<div class="crono" id="ar_cr"><p>' + t("ar_de", { i: i + 1, n: q.l.length }) + "</p><h1>" + frutoSVG(a.k, 34) + " " + nombreArbol(a) + '</h1><p id="ar_et"></p><p class="t" id="ar_ti" role="timer" aria-live="off"></p><div class="barra-ar"><i id="ar_ba"></i></div><p id="ar_li"></p>' +
        '<button type="button" class="boton" data-a="ar_agua" id="ar_ag" data-k="ar_agua"></button><button type="button" class="boton otro" data-a="ar_listo" data-k="ar_listo">' + t("ar_listo") + "</button></div><p>" + (sig ? t("ar_despues", { a: nombreArbol(de(sig[0])) + (sig[1] ? ", " + litrosTxt(p, sig[1]) : "") }) : t("ar_es_ultimo")) + "</p>" +
        dibujoArboles(p, q.l.map(function (z) { return de(z[0]); }), q.h, a.n) + '<div class="dos"><button type="button" class="op" data-a="ar_saltar">' + t("ar_saltar") + '</button><button type="button" class="op" data-a="ar_dejar">' + t("ar_dejar") + '</button></div><p class="suave peq">' + t("ar_pantalla") + "</p>");
      app.innerHTML = h.join(""); relojArboles(); if (q.t) pantallaViva();
      return;
    }
    var l = y.toca || AR.orden(x.l.filter(function (b) { return b.o !== "no"; }), x.g);
    h.push("<h1>" + t("ar_ruta") + "</h1>" + (aviso ? '<p class="sello" role="status">' + esc(aviso) + "</p>" : "") + '<div class="caja hoy-ar"><p class="gran-ar">' + y.txt + "</p>" + (y.det ? "<p>" + y.det + "</p>" : "") +
      (y.toca ? '<button type="button" class="boton lleno" data-a="ar_empezar">' + t("ar_empezar") + "</button>" : l.length ? '<button type="button" class="boton" data-a="ar_empezar" data-todos>' + t("ar_igual") + "</button>" + (l.some(function (b) { return !y.de[b.n].litros; }) ? '<p class="suave peq">' + t("ar_igual_ay") + "</p>" : "") : "") + "</div>");
    h.push(dibujoArboles(p, l) + '<p class="suave peq">' + t("ar_orden") + '</p><ol class="lista-ar">' + l.map(function (b) { return '<li><a href="' + base + "/" + b.n + '">' + frutoSVG(b.k, 28) + "<span><strong>" + nombreArbol(b) + "</strong></span><b>" + estadoArbol(p, b, y.de[b.n]) + "</b></a></li>"; }).join("") + "</ol>");
    app.innerHTML = h.join("");
  }
  function reloj(s) { s = Math.max(0, Math.round(s)); var m = s % 60; return Math.floor(s / 60) + ":" + (m < 10 ? "0" : "") + m; }
  // Solo cambian el color y el texto: sin alarma, sonido ni vibracion
  function relojArboles() {
    if (arCubo && $("ar_seg")) $("ar_seg").textContent = fmt((Date.now() - arCubo) / 1000, 1) + " s";
    if (!$("ar_cr")) return;
    var x = arbolesDe(ruta().p), q = x.r, i = q ? AR.actual(q) : -1; if (i < 0) return;
    var s = AR.segundos(q, Date.now()), l = q.l[i][1], total = l / x.q * 60, queda = total - s, pasa = l > 0 && queda <= 0;
    $("ar_et").textContent = t(!l ? "ar_llevas" : pasa ? "ar_mas" : "ar_faltan"); $("ar_ti").textContent = reloj(l ? Math.abs(queda) : s);
    $("ar_cr").classList.toggle("pasa", pasa); $("ar_ba").style.width = l ? Math.min(100, s / total * 100).toFixed(1) + "%" : "0";
    $("ar_li").textContent = l ? t("ar_litros", { a: fmt(s / 60 * x.q, 0), b: fmt(l, 0) }) : t("ar_l", { l: fmt(s / 60 * x.q, 0) });
    $("ar_ag").textContent = t(q.t ? "ar_parar" : s ? "ar_sigue" : "ar_abrir_agua");
  }
  setInterval(function () { if (!document.hidden) relojArboles(); }, 250);
  function siguienteArbol(salta) {
    var p = ruta().p, x = arbolesDe(p); if (!x.r) return;
    anotaArbol(x, AR.cerrar(x.r, Date.now(), x.q, salta));
    if (AR.actual(x.r) < 0) return cierraRuta(p);
    if (!guardarArboles()) aviso = t("no_guarda");
    pintar(); window.scrollTo(0, 0);
  }
  // Con menos de la mitad de lo que pedia, el arbol sigue tocando
  function anotaArbol(x, z) { if (z && z.litros > 0 && z.litros >= x.r.l.filter(function (q) { return q[0] === z.n; })[0][1] / 2) x.l.forEach(function (a) { if (a.n === z.n) a.u = hoyMadrid(); }); }
  // Fin de la ruta, entera o a medias: una nota en el cuaderno con lo regado. El arbol en curso cuenta si ya habia salido agua
  function cierraRuta(p) {
    var x = arbolesDe(p), q = x.r; if (!q) return;
    if (AR.actual(q) >= 0) anotaArbol(x, AR.cerrar(q, Date.now(), x.q, false));
    var l = q.l.filter(function (z) { return q.h[z[0]] > 0; }), suma = l.reduce(function (n, z) { return n + q.h[z[0]]; }, 0), ok = true; x.r = null;
    if (l.length) {
      var a = apunteDe(p, null, "nota", hoyMadrid(), 0), txt = l.map(function (z) { return nombreArbol(x.l.filter(function (b) { return b.n === z[0]; })[0]) + " (" + fmt(q.h[z[0]], 0) + " l)"; }).join(", ");
      a.litros = suma; a.texto = t("ar_nota", { l: fmt(suma, 0), x: txt }); if (a.texto.length > 300) a.texto = a.texto.slice(0, 297) + "…";
      apuntes = apuntes.concat(Q.limpiar({ apuntes: [a] })); ok = guardarApuntes();
    }
    ok = guardarArboles() && ok; pantallaLibre();
    ir("#/p/" + p.id + "/arboles", true);
    aviso = !ok ? t("no_guarda") : l.length ? t(l.length === 1 ? "ar_fin_uno" : "ar_fin", { n: l.length, l: fmt(suma, 0) }) : t("ar_fin_nada"); pintar();
  }

  // Lo regado hoy en un sector: el ultimo apunte de riego y los minutos de todos
  function regadoHoy(p, s) {
    var l = Q.ordenar(apuntes.filter(function (a) { return a.tipo === "riego" && a.p === p.id && a.s === s.id && a.fecha === hoyMadrid(); }));
    return { a: l[0], min: l.length ? l[0].min : 0, total: l.reduce(function (n, a) { return n + a.min; }, 0) };
  }
  function pasoDe(min) { return min < 30 ? 1 : min < 120 ? 5 : 15; }

  // ------------------------------------------------------------ el agua del suelo, dia a dia
  function frase(x, j, hoy, d) {
    return "<strong>" + (j === hoy ? t("llu_hoy") : t("dias")[j].charAt(0).toUpperCase() + t("dias")[j].slice(1)) + " " + fecha(d.dias_semana[j]) + "</strong>. " +
      [t("su_gasta", { mm: fmt(x.gasta, 1) }), x.lluvia ? t("su_llueve", { mm: fmt(x.lluvia, 1) }) : "", x.riego ? t("su_riegas", { mm: fmt(x.riego, 1) }) : "", x.pierde + x.fuera >= .05 ? t("su_pierde", { mm: fmt(x.pierde + x.fuera, 1) }) : ""].filter(Boolean).join(", ") + ". " + t(x.queda < -.05 ? "su_faltan" : "su_quedan", { mm: fmt(Math.abs(x.queda), 1) });
  }
  // Columnas: arriba lo que entra, abajo lo que gasta. Linea: lo que queda, a trazos desde hoy porque es prevision. Tocar un dia da sus numeros
  function sueloHTML(x, hoy, d) {
    var l = x.diario, W = 336, H = 170, M = 28, an = (W - M) / 7, sup = Math.max(x.sobrante, 1), inf = Math.min(-1, x.sobrante);
    l.forEach(function (q) { sup = Math.max(sup, q.lluvia + q.riego, q.queda); inf = Math.min(inf, -q.gasta, q.queda); });
    var paso = [1, 2, 5, 10, 20, 50, 100, 200, 500].filter(function (v) { return (sup - inf) / v <= 5; })[0] || 1000, k = (H - 16) / (sup - inf), g = "", c = "";
    function y(v) { return 8 + (sup - v) * k; }
    function col(j, a, b, cl) {                              // columna de a hasta b, con la punta redondeada en b
      var X = M + (j + .5) * an - 9, h = Math.abs(a - b) * k, r = Math.min(4, h), s = b > a ? 1 : -1, Y = y(b);
      return h < .5 ? "" : '<path class="' + cl + '" d="M' + X + "," + y(a).toFixed(1) + "V" + (Y + s * r).toFixed(1) + "q0," + -s * r + " " + r + "," + -s * r + "h" + (18 - 2 * r) + "q" + r + ",0 " + r + "," + s * r + "V" + y(a).toFixed(1) + 'z"/>';
    }
    for (var v = Math.ceil(inf / paso) * paso; v <= sup; v += paso) g += '<path class="' + (v ? "reja" : "cero") + '" d="M' + M + "," + y(v).toFixed(1) + "H" + W + '"/><text x="' + (M - 5) + '" y="' + (y(v) + 4).toFixed(1) + '">' + (v < 0 ? "−" : "") + Math.abs(v) + "</text>";
    var pts = [[M, x.sobrante]].concat(l.map(function (q, j) {
      c += col(j, 0, -q.gasta, "c-gasta") + col(j, 0, q.lluvia, "c-lluvia") + col(j, q.lluvia + (q.lluvia && q.riego ? 2 / k : 0), q.lluvia + q.riego, "c-riego");
      return [M + (j + .5) * an, q.queda];
    })).map(function (q) { return q[0].toFixed(1) + "," + y(q[1]).toFixed(1); });
    var fin = l[6].queda;
    return "<section><h2>" + t("su_t") + '</h2><p class="suave peq">' + t("su_que") + '</p><div class="suelo"><svg aria-hidden="true" viewBox="0 0 ' + W + " " + H + '">' + g + c +
      '<polyline class="nivel" points="' + pts.slice(0, hoy + 1).join(" ") + '"/><polyline class="nivel previsto" points="' + pts.slice(hoy).join(" ") + '"/><circle cx="' + pts[7].split(",")[0] + '" cy="' + pts[7].split(",")[1] + '" r="4.5"/></svg><div>' + l.map(function (q, j) {
        return '<button type="button" data-a="suelo" data-i="' + j + '" data-k="su' + j + '" aria-pressed="' + (j === hoy) + '" aria-label="' + frase(q, j, hoy, d).replace(/<[^>]+>/g, "") + '">' + t("letras")[j] + "</button>";
      }).join("") + '</div></div><ul class="leyenda"><li><i class="c-gasta"></i>' + t("su_l_gasta") + '</li><li><i class="c-lluvia"></i>' + t("t_lluvia") + '</li><li><i class="c-riego"></i>' + t("t_riego") + '</li><li><i class="raya"></i>' + t("su_l_queda") + '</li></ul><p id="suelo_dia" aria-live="polite">' + frase(l[hoy], hoy, hoy, d) + "</p><p>" +
      (fin < -.05 ? t("su_fin", { mm: fmt(-fin, 1) }) : t("su_fin_ok")) + '</p><p class="suave peq">' + t("su_nota" + (x.mas ? "_d" : x.sobraRiego ? "_s" : "")) + "</p></section>";
  }

  // ------------------------------------------------------------ los proximos 7 dias
  function proximosHTML(p, x) {
    var q = x.proximos; if (!q) return "";
    function d(f) { return t("dias")[(new Date(f + "T12:00:00Z").getUTCDay() + 6) % 7] + " " + +f.slice(8); }
    function antes(f) { return d(new Date(Date.parse(f) - 864e5).toISOString().slice(0, 10)); }
    var fin = q.dias[6].f, hoy = q.dias[0].f, ap = q.dias.filter(function (z) { return z.aprox; })[0], l = [t("px_gasta", { f: d(fin), mm: lm2(q.gasta) })], sitio = q.acaba && sitios().filter(function (z) { return z.parcelas.indexOf(p) >= 0; })[0], v = sitio && tiempo.si && vistaDe(sitio), mm = v ? M.espera(v, fin) : 0;
    l.push("<strong>" + (!q.acaba ? t(q.riega ? "px_llega" : "px_llega_sin", { f: d(fin) }) : q.acaba === hoy ? t("px_hoy") : t(q.riega ? "px_dura" : "px_dura_sin", { f: antes(q.acaba) })) + "</strong>" + (q.acaba ? " " + t("px_falta", { f: d(fin), mm: lm2(q.falta) }) : ""));
    if (q.cabe) l.push(t("px_cabe", { mm: lm2(q.cabe.mm), f: q.cabe.acaba ? antes(q.cabe.acaba) : d(fin) }));
    if (mm) l.push(t("px_lluvia", { mm: fmt(mm, 0) }));
    return '<section id="proximos"><h2>' + t("px_t") + "</h2>" + (q.nada ? '<p class="aviso peq">' + t("px_nada") + "</p>" : "") + "<p>" + l.join("</p><p>") + '</p><p class="suave peq">' + t("px_num") + '</p><ul class="siete">' + q.dias.map(function (z) {
      var n = Math.round(z.queda) || 0;
      return "<li" + (z.aprox ? ' class="aprox"' : "") + '><span aria-hidden="true">' + t("letras")[(new Date(z.f + "T12:00:00Z").getUTCDay() + 6) % 7] + '</span><span class="oculto">' + d(z.f) + ': </span><strong' + (n < 0 ? ' class="ojo-t"' : "") + ">" + (n < 0 ? "−" : "") + Math.abs(n) + "</strong></li>";
    }).join("") + '</ul><p class="suave peq">' + (ap ? t("px_aprox", { f: d(ap.f) }) + " " : "") + t("px_nota") + "</p></section>";
  }

  // ------------------------------------------------------------ balance de varias semanas
  // Hasta seis semanas seguidas: linea, el agua que falta en el suelo; columnas, lluvia y riego; a trazos, desde donde la planta empieza a pasar sed
  var LARGO = 42;
  function largoHTML(p, s, d) {
    var x = serieDe(p), dicho = x && riegosDe(p, s, d, x);
    var todo = x && S.balanceLargo(d, s, x, dicho.r, !x.om); if (!todo || todo.length < 7) return "";
    var l = todo.slice(-LARGO), n = l.length, u = l[n - 1], W = 336, A = 180, M0 = 28, an = (W - M0) / n, sup = 5, g = "", c = "", e = "";
    l.forEach(function (q) { sup = Math.max(sup, q.falta, q.limite, q.lluvia + q.riego); });
    var paso = [2, 5, 10, 20, 50, 100, 200, 500].filter(function (v) { return sup / v <= 5; })[0] || 1000, k = (A - 12) / sup, w = Math.max(3, Math.min(14, an - 2));
    function X(i) { return (M0 + (i + .5) * an).toFixed(1); }
    function Y(v) { return (A - v * k).toFixed(1); }
    function caja(i, a, b, cl) { return b - a < .05 ? "" : '<rect class="' + cl + '" x="' + (X(i) - w / 2).toFixed(1) + '" y="' + Y(b) + '" width="' + w.toFixed(1) + '" height="' + ((b - a) * k).toFixed(1) + '"/>'; }
    for (var v = 0; v <= sup; v += paso) g += '<path class="' + (v ? "reja" : "cero") + '" d="M' + M0 + "," + Y(v) + "H" + W + '"/><text x="' + (M0 - 5) + '" y="' + (+Y(v) + 4).toFixed(1) + '">' + v + "</text>";
    l.forEach(function (q, i) {
      c += caja(i, 0, q.lluvia, "c-lluvia") + caja(i, q.lluvia, q.lluvia + q.riego, "c-riego");
      if ((new Date(q.f + "T12:00:00Z").getUTCDay() + 6) % 7 === 0 && n - i > 2) e += '<text class="eje" x="' + X(i) + '" y="' + (A + 16) + '">' + (+q.f.slice(8)) + "/" + (+q.f.slice(5, 7)) + "</text>";
    });
    function linea(cl, y) { return '<polyline class="' + cl + '" points="' + l.map(function (q, i) { return X(i) + "," + Y(q[y]); }).join(" ") + '"/>'; }
    var ll = l.reduce(function (a, q) { return a + q.lluvia; }, 0), ri = l.reduce(function (a, q) { return a + q.riego; }, 0), ga = l.reduce(function (a, q) { return a + q.gasta; }, 0), pasa = u.falta > u.limite + .05;
    return '<details class="largo" id="largo"><summary>' + t("la_t") + '</summary><div><p class="suave peq">' + t("la_que") + '</p><div class="suelo largo-g"><svg aria-hidden="true" viewBox="0 0 ' + W + " " + (A + 22) + '">' + g + c + linea("sed", "limite") + linea("falta", "falta") + '<circle cx="' + X(n - 1) + '" cy="' + Y(u.falta) + '" r="4.5"/>' + e +
      '</svg></div><ul class="leyenda"><li><i class="raya l-falta"></i>' + t("la_falta") + '</li><li><i class="raya l-sed"></i>' + t("la_sed") + '</li><li><i class="c-lluvia"></i>' + t("t_lluvia") + '</li><li><i class="c-riego"></i>' + t("t_riego") + "</li></ul><p><strong>" +
      (u.falta < .5 ? t("la_lleno", { f: fecha(u.f, true) }) : t("la_hoy", { f: fecha(u.f, true), mm: fmt(u.falta, 0) })) + "</strong> " + t(pasa ? "la_pasa" : "la_bien", { r: fmt(u.limite, 0) }) + (pasa && s.rdc ? " " + t("la_rec") : "") + "</p><p>" + t("la_suma", { f: fecha(l[0].f, true), g: fmt(ga, 0), l: fmt(ll, 0), r: fmt(ri, 0) }) + (function (n) { return n >= .5 ? " " + t("la_sup", { r: fmt(n, 0) }) : ri ? "" : " <strong>" + t("la_sin") + "</strong>"; })(l.reduce(function (n, q) { return n + (dicho.sup[q.f] ? q.riego : 0); }, 0)) + '</p><p class="suave peq">' +
      [t("la_apunta"), todo.length > n ? "" : t(x.om ? "la_seco" : "la_ini", { f: fecha(l[0].f, true) }), n < LARGO && !C.ANUALES[s.cultivo] ? t("la_guarda") : "", x.om && l[0].f <= x.dias[x.om - 1] ? t("la_om") : "", t("la_nota")].filter(Boolean).join(" ") + "</p></div></details>";
  }

  // ------------------------------------------------------------ lluvia medida en la parcela
  // Un campo por dia, de ayer hacia atras y con hoy primero. Vacio = vale la de los datos
  function formLluvia(r) {
    var p = r.p, h = [volver(vuelta(p), p.nombre) + "<h1>" + t("llu_t") + "</h1>"];
    var no = sinDatos(p), reg = regionDe(p), hay = no && no !== "atrasado" ? {} : S.lluviaDatos(datos[reg.id], reg, p);
    if (!Object.keys(hay).length) { app.innerHTML = h.join("") + "<p>" + (no === "cargando" ? t(no) : t((no || "fuera") + "_det")) + "</p>"; return; }
    var mia = Q.lluvias(apuntes, p.id), hoy = hoyMadrid();
    h.push("<p>" + t("llu_ayuda") + '</p><p class="aviso peq">' + t("llu_dosis") + '</p><div class="dias-ll">');
    Object.keys(hay).filter(function (f) { return f <= hoy; }).sort().reverse().forEach(function (f) {
      var dia = t("dias")[(new Date(f + "T12:00:00Z").getUTCDay() + 6) % 7];
      h.push('<label class="fila-ll" for="ll_' + f + '"><span><strong>' + (f === hoy ? t("llu_hoy") : dia + " " + fecha(f)) + '</strong><span class="suave peq">' + (typeof hay[f] === "number" ? t("llu_app", { mm: fmt(hay[f], 1) }) : t("llu_sin")) +
        '</span></span><span class="mide"><input id="ll_' + f + '" data-ll="' + f + '" inputmode="decimal" autocomplete="off" value="' + (f in mia ? String(Math.round(mia[f] * 10) / 10).replace(".", ",") : "") + '"> mm</span></label>');
    });
    h.push('</div><p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-a="lluvia_ok">' + t("guardar") + "</button>");
    app.innerHTML = h.join("");
  }

  // ------------------------------------------------------------ hoja para quien riega
  // Las mismas lineas sirven para la pantalla, el papel y el mensaje: [titulo, [linea...], con casilla]
  function lineasHoja(finca) {
    var l = [], nom = {}, res = {}, pl = {}, hoy = -1, d = null;
    parcelas.forEach(function (p) {
      if (finca && p.finca !== finca) return;
      p.sectores.forEach(function (s, i) {
        if (s.varios) return;
        var id = p.id + "/" + i, no = sinDatos(p), r = planDe(p, s), h = no ? null : hechoDe(p, s);
        if (h) { hoy = h.hoy; d = datos[regionDe(p).id]; }
        nom[id] = p.nombre + " · " + nombreSector(p, i); res[id] = titular(r); pl[id] = r; l.push({ id: id, r: r, s: s, hecho: h });
      });
    });
    var o = S.hoja(l), b = [];
    function fila(x) { var y = tandasTxt(x.min, pl[x.id]); return nom[x.id] + ": " + horas(x.min) + (y ? " (" + t("en_tandas", { x: y }) + ")" : ""); }
    o.dias.forEach(function (q, j) { if (q.length || j === hoy) b.push([(j === hoy ? t("llu_hoy") + ", " : "") + t("dias")[j] + " " + fecha(d.dias_semana[j], true), q.length ? q.map(fila) : [t("hoja_hoy_no")], q.length > 0]); });
    parcelas.forEach(function (p) {
      var x = arbolesHoy(p); if ((finca && p.finca !== finca) || !x.toca) return;
      b.push([t("ar_t") + " · " + p.nombre, x.toca.map(function (a) { return nombreArbol(a) + ": " + litrosTxt(p, x.de[a.n].litros); }), true]);
    });
    if (o.sinDia.length) b.push([t("hoja_sin_dia"), o.sinDia.map(fila), true]);
    if (o.no.length) b.push([t("hoja_no"), o.no.map(function (x) { return nom[x.id] + ": " + res[x.id]; }), false]);
    if (o.pasados.length) b.push([t("hoja_pasados"), o.pasados.map(function (x) { return nom[x.id] + ": " + x.dias.map(function (j) { return t("dias")[j]; }).join(", "); }), false]);
    return b.map(function (x) { return [x[0].charAt(0).toUpperCase() + x[0].slice(1), x[1], x[2]]; });
  }
  function notaHoja(finca) { return t("hoja_nota", { f: fecha(hoyMadrid(), true) }) + " " + fechaDatosTxt(parcelas.filter(function (p) { return !finca || p.finca === finca; })); }
  // Con varias fincas, se elige de cual es la hoja
  function fincasHoja(f) {
    var g = S.fincas(parcelas); if (g.length < 2) return "";
    return '<nav class="fincas-h no-papel" aria-label="' + t("fi_elige") + '">' + [""].concat(g.map(function (x) { return x.nombre; }).filter(Boolean)).map(function (n) {
      return '<a class="op" href="#/hoja' + (n ? "/" + encodeURIComponent(n) : "") + '"' + (n === f ? ' aria-current="true"' : "") + ">" + (n ? esc(n) : t("todas")) + "</a>";
    }).join("") + "</nav>";
  }
  function hoja(r) {
    var l = lineasHoja(r.finca);
    app.innerHTML = volver("#/", t("mis")) + "<h1>" + t("hoja_t") + (r.finca ? " · " + esc(r.finca) : "") + '</h1><p class="suave no-papel">' + t("hoja_ay") + "</p>" + fincasHoja(r.finca) +
      l.map(function (x) { return '<section class="hoja-r"><h2>' + esc(x[0]) + "</h2><ul>" + x[1].map(function (y) { return "<li" + (x[2] ? ' class="casilla"' : "") + ">" + esc(y) + "</li>"; }).join("") + "</ul></section>"; }).join("") +
      '<p class="suave peq">' + notaHoja(r.finca) + '</p><p id="falta" class="sello no-papel" role="status" hidden></p><button type="button" class="boton lleno no-papel" data-a="compartir">' + t(navigator.share ? "hoja_enviar" : "hoja_copiar") + '</button><button type="button" class="boton no-papel" data-a="imprimir">' + t("imprimir") + "</button>";
  }

  // ------------------------------------------------------------ agua del anio
  // m2 que se riegan de verdad en un sector: los que pone el usuario (a manta), los de sus zonas o, si es el unico, los de la parcela
  function m2Regados(p, id) {
    var s = p.sectores[indiceDe(p, id)]; if (!s) return 0;
    if (s.sistema === "superficie") return S.instalacion(s).m2;
    return zonasDe(p).length || contornoDe(p) ? m2Neto(p, id) : p.sectores.length > 1 || !p.sigpac ? 0 : p.sigpac.ha * 1e4;
  }
  function m3(v) { return fmt(v, v < 10 ? 1 : 0) + "\u00a0m³"; }
  function aguaHTML(p) {
    var anio = hoyMadrid().slice(0, 4), l = Q.anual(apuntes, p.id, anio, function (s) { return m2Regados(p, s); }), sin = l.filter(function (x) { return x.m3 === null || x.sin; }), h = ["<section><h2>" + t("agua_t", { a: anio }) + "</h2>"];
    var sueltosM3 = Q.deArboles(apuntes, p.id, anio), total = l.reduce(function (n, x) { return n + (x.m3 || 0); }, sueltosM3), hay = l.length || sueltosM3, lim = p.limite || 0, queda = lim - total;
    if (!hay) h.push('<p class="suave">' + t("agua_nada") + "</p>");
    else if (sin.length < l.length || sueltosM3) h.push('<p class="cifra">' + (sin.length ? '<span class="suave peq">' + t("agua_minimo") + "</span> " : "") + m3(total) + "</p>");
    if (lim) h.push('<div class="limite' + (queda < 0 ? " pasado" : "") + '"><i style="width:' + Math.min(100, total / lim * 100).toFixed(1) + '%"></i></div><p' + (queda < 0 ? ' class="ojo-t"' : "") + ">" + (queda < 0 ? t("agua_pasado", { x: m3(-queda), l: m3(lim) }) : t(sin.length ? "agua_queda_max" : "agua_queda", { x: m3(queda), l: m3(lim) })) + "</p>");
    if (hay) h.push('<ul class="aguas">' + l.map(function (x) {
      var i = indiceDe(p, x.s), n = i < 0 ? t("agua_quitado") : nombreSector(p, i) + ((p.sectores[i].antes || []).some(function (y) { return y.fin >= anio; }) ? " " + t("agua_antes") : "");
      return "<li><span>" + n + "</span><span>" + (x.m3 === null ? "" : "<strong>" + m3(x.m3) + "</strong> · ") + fmt(x.mm * 10, 0) + "\u00a0m³/ha</span></li>";
    }).join("") + (sueltosM3 ? "<li><span>" + t("ar_t") + "</span><span><strong>" + m3(sueltosM3) + "</strong></span></li>" : "") + "</ul>");
    if (sin.some(function (x) { return indiceDe(p, x.s) >= 0; })) h.push('<p class="aviso peq">' + t(contornoDe(p) ? "agua_zonas" : "agua_sigpac") + "</p>");
    l.forEach(function (x) {
      var i = indiceDe(p, x.s); if (!x.otra || i < 0 || p.sectores[i].sistema === "superficie") return;      // a manta los litros salen del caudal: la superficie no los cambia
      h.push('<div class="aviso junta peq"><p>' + t("agua_otra", { z: nombreSector(p, i), a: m2(m2Regados(p, x.s)) }) + '</p><button type="button" class="op" data-a="agua_m2" data-c="' + x.s + '" data-k="am' + i + '">' + t("agua_corrige") + "</button></div>");
    });
    h.push((hay ? '<p class="suave peq">' + t("agua_nota") + (sueltosM3 ? " " + t("agua_arboles") : "") + "</p>" : "") + "<details><summary>" + t(lim ? "agua_lim_cambia" : "agua_lim") + '</summary><div>' + campo("limite", t("agua_lim_et"), 'inputmode="numeric" value="' + (lim || "") + '"') +
      '<button type="button" class="boton" data-a="limite">' + t("guardar") + "</button></div></details></section>");
    return h.join("");
  }

  // ------------------------------------------------------------ la linea del cultivo
  /* En que dia y fase esta un anual, y botones para corregirlo con lo que se ve en el campo. Lo que se marca se puede quitar.
   * «Ya cubre el suelo» mueve las fases, y con ellas la dosis. La cosecha solo se apunta: de la FAO-56 no sale cuando empieza */
  function lineaHTML(s) {
    var l = S.linea(s, hoyMadrid()), h = [], antes = (s.antes || []).slice().reverse();
    if (!C.ANUALES[s.cultivo]) return "";
    if (l && !l.fin) {
      h.push("<h2>" + t("li_dia", { d: l.dia }) + ": " + t("li_f")[l.fase] + '</h2><div class="ciclo" aria-hidden="true">' + l.fases.map(function (n, j) { return '<i class="f' + j + '" style="flex:' + n + '"></i>'; }).join("") +
        '<b style="left:' + (Math.min(1, (l.dia - .5) / l.total) * 100).toFixed(1) + '%"></b></div><ul class="leyenda">' + t("li_l").map(function (x, j) { return '<li><i class="f' + j + '"></i>' + x + "</li>"; }).join("") + "</ul>");
      function fila(et, f, quita) { return "<li><span>" + t(et) + "</span><span><strong>" + fecha(f, true) + "</strong>" + (quita ? '<button type="button" data-a="li_quita" data-c="' + quita + '" data-k="lq' + quita + '" aria-label="' + t("li_quita") + ": " + t(et) + '">' + t("li_quita") + "</button>" : "") + "</span></li>"; }
      h.push('<ul class="hitos">' + fila("li_inicio", l.desde[0]) + (l.pleno ? fila("li_cubre", l.pleno, "pleno") : fila(l.fase < 2 ? "li_pleno" : "li_pleno_ya", l.desde[2])) + (l.cosecha ? fila("li_cosecha", l.cosecha, "cosecha") : "") + fila(l.fase < 4 ? "li_fin" : "li_fin_ya", l.desde[4]) + "</ul>");
      h.push('<div class="dos">' + (l.pleno || l.fase > 2 || l.dia < 3 ? "" : '<button type="button" class="op" data-a="li_pon" data-c="pleno">' + t("li_b_cubre") + "</button>") + (l.cosecha ? "" : '<button type="button" class="op" data-a="li_pon" data-c="cosecha">' + t("li_b_cosecha") + "</button>") +
        (l.fase > 3 ? "" : '<button type="button" class="op" data-a="recogido">' + t("li_b_fin") + "</button>") + '</div><p class="suave peq">' + t("li_nota") + "</p>");
    } else if (s.fase !== "calendario") h.push("<h2>" + t("li_t") + '</h2><p class="suave peq">' + t("li_mano") + "</p>");
    if (antes.length) h.push("<h2>" + t("li_antes") + '</h2><ul class="hitos">' + antes.map(function (x) { return "<li><span>" + T[lang].cultivos[x.cultivo] + "</span><span>" + (x.inicio ? fechaAnio(x.inicio) + " – " : "") + fechaAnio(x.fin) + "</span></li>"; }).join("") + "</ul>");
    return h.length ? "<section>" + h.join("") + "</section>" : "";
  }
  // ------------------------------------------------------------ meses habituales de siembra y cosecha: solo orientan
  function epocaDe(p, s, k) { return k === "a" && !C.ANUALES[s.cultivo] && s.cultivo !== "alfalfa" ? null : EP.de(s.cultivo, k, EP.provincia(p.sigpac && p.sigpac.ref), s.mes); }
  function mesesTxt(m) {
    if (EP.cuantos(m) > 8) return t("ep_todo");
    var n = nombresMes(true);
    function de(i) { return (lang === "ca" && /^[aeiou]/.test(n[i]) ? "d'" : "de ") + n[i]; }
    var l = EP.tramos(m).map(function (x) { return x[0] === x[1] ? n[x[0]] : (x[0] + 1) % 12 === x[1] ? n[x[0]] + (lang === "ca" ? " i " : " y ") + n[x[1]] : de(x[0]) + " a " + n[x[1]]; });
    return l.join("; ");
  }
  function provinciaTxt(p) { var n = EP.provincia(p.sigpac && p.sigpac.ref), x = PROV.filter(function (y) { return y.codigo === n; })[0]; return x ? x.nombre : ""; }
  // Una frase: que, donde y cuando. Con `corta`, tambien de donde sale, para la ficha del sector
  function epocaTxt(p, s, k, corta) {
    var x = epocaDe(p, s, k); if (!x) return "";
    return '<p class="' + (corta ? "suave peq" : "") + '">' + t("ep_" + k + (x.de === "mio" ? "_mio" : ""), { d: x.de === "prov" ? provinciaTxt(p) : t("ep_esp"), m: mesesTxt(x.m) }) + (corta && x.de !== "mio" ? " " + t("ep_corto") : "") + "</p>";
  }
  function epocaHTML(p, s) {
    var l = ["a", "b"].map(function (k) { return [k, epocaDe(p, s, k)]; }).filter(function (x) { return x[1]; });
    if (!l.length) return "";
    var antes = $("op_ep"), n = nombresMes(false), largo = nombresMes(true), por = l.map(function (x) { return x[1].de; }).filter(function (d, i, a) { return d !== "prov" && d !== "mio" && a.indexOf(d) === i; });
    return "<section><h2>" + t(l.length > 1 ? "ep_t" : "ep_t_b") + "</h2>" + l.map(function (x) { return epocaTxt(p, s, x[0]); }).join("") + por.map(function (d) { return '<p class="aviso peq">' + t("ep_" + d) + "</p>"; }).join("") +
      '<p class="suave peq">' + t("ep_nota") + "</p><details" + (antes && antes.open ? " open" : "") + ' id="op_ep"><summary>' + t("ep_cambia") + "</summary><div>" + l.map(function (x) {
        return '<p id="ep_l' + x[0] + '"><strong>' + t("ep_l_" + x[0]) + '</strong></p><div class="meses" role="group" aria-labelledby="ep_l' + x[0] + '">' + n.map(function (m, i) {
          return '<button type="button" class="op" data-a="ep_mes" data-c="' + x[0] + '" data-i="' + i + '" data-k="em' + x[0] + i + '" aria-label="' + largo[i] + '" aria-pressed="' + !!(x[1].m >> i & 1) + '">' + m.replace(".", "") + "</button>";
        }).join("") + "</div>";
      }).join("") + (s.mes ? '<button type="button" class="boton plano" data-a="ep_quita">' + t("ep_vuelve") + "</button>" : "") + '<p class="suave peq">' + t("ep_fuente") + "</p></div></details></section>";
  }
  function fechaAnio(f) { return f.split("-").reverse().map(Number).join("/"); }

  // ------------------------------------------------------------ revision de goteros
  // Las 4 lineas y los 4 goteros de cada una. Sin `r`, donde medir; con `r`, lo que da cada uno y en naranja los que menos
  function dibujoGoteros(r) {
    var g = '<path d="M34 6V214"/>';
    [0, 1, 2, 3].forEach(function (i) {
      var y = 26 + i * 56;
      g += '<path d="M34 ' + y + 'H322"/><text class="linea" x="14" y="' + (y + 5) + '">' + (i + 1) + "</text>";
      [0, 1, 2, 3].forEach(function (j) {
        var n = i * 4 + j, x = 64 + j * 82, mal = r && !r.iguales && r.peores.indexOf(n) >= 0;
        g += '<circle class="' + (mal ? "poco" : "") + '" cx="' + x + '" cy="' + y + '" r="' + (mal ? 11 : 8) + '"/>' + (r ? '<text x="' + x + '" y="' + (y + 28) + '">' + fmt(r.lh[n], 1) + "</text>" : "");
      });
    });
    return '<svg class="goteros" viewBox="0 0 340 ' + (r ? 228 : 214) + '" aria-hidden="true">' + g + "</svg>";
  }
  function goteroTxt(n) { return t("go_uno", { l: Math.floor(n / 4) + 1, g: t("go_pos")[n % 4].toLowerCase() }); }
  function uniformidadTxt(c) { return t("go_u", { u: c.uniformidad }) + ": " + t("go_clases")[c.clase]; }
  function goterosHTML(p, i) {
    var s = p.sectores[i], l = s.goteros || [], u = l[l.length - 1];
    if (s.secano || s.sistema !== "goteo" || !S.instalacion(s).lh) return "";
    return "<section><h2>" + t("go_t") + "</h2><p>" + (u ? "<strong>" + uniformidadTxt(G.calcular(u)) + "</strong><br>" + fechaAnio(u.f) : t("go_invita")) + '</p><a class="boton" href="#/p/' + p.id + "/goteros/" + i + (s.mide ? "/nueva" : "") + '">' + t(s.mide ? "go_seguir" : u ? "go_ver" : "go_empezar") + "</a></section>";
  }
  function formGoteros(r) {
    var p = r.p, s = p.sectores[r.i], m = s.mide || { min: G.PARTIDA, ml: [] }, hay = (s.goteros || []).length;
    app.innerHTML = volver("#/p/" + p.id + (hay ? "/goteros/" : "/") + r.i, hay ? t("go_t") : p.nombre) + "<h1>" + t("go_empezar") + '</h1><p class="suave">' + esc(p.nombre) + " · " + nombreSector(p, r.i) + "</p>" +
      '<ol class="pasos">' + t("go_pasos").map(function (x) { return "<li>" + x + "</li>"; }).join("") + "</ol>" + dibujoGoteros() + '<p class="suave peq">' + t("go_pocas") + "</p>" +
      '<label class="campo" for="g_min">' + t("go_min") + '<select id="g_min" data-g="min">' + G.MINUTOS.map(function (x) { return '<option value="' + x + '"' + (x === m.min ? " selected" : "") + ">" + t("min", { m: x }) + "</option>"; }).join("") + "</select></label>" +
      t("go_lineas").map(function (x, i) {
        return '<fieldset class="linea-g"><legend>' + (i + 1) + ". " + x + '</legend><div class="dos">' + t("go_pos").map(function (y, j) {
          var n = i * 4 + j, v = m.ml[n];
          return '<label class="campo" for="g_' + n + '">' + y + '<span class="mide"><input id="g_' + n + '" data-g="' + n + '" inputmode="decimal" autocomplete="off" value="' + (typeof v === "number" ? String(v).replace(".", ",") : "") + '"> ml</span></label>';
        }).join("") + "</div></fieldset>";
      }).join("") +
      '<p class="suave peq">' + t("go_guarda") + '</p><p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-a="goteros_ok">' + t("go_ok") + "</button>" +
      '<button type="button" class="boton plano rojo" id="g_vaciar" data-a="goteros_vaciar"' + (s.mide ? "" : " hidden") + ">" + t("go_vaciar") + "</button>";
  }
  function lh(v) { return v.toLocaleString(lang === "ca" ? "ca-ES" : "es-ES", { maximumFractionDigits: 2 }) + "\u00a0L/h"; }
  // Pasar el caudal medido a la instalacion cambia las horas: antes se ensena cuanto, y despues se puede volver al que habia
  function usarHTML(p, s, u, q, bien) {
    if (q.igual) return "<p>" + t("go_igual") + "</p>" + (u.q && u.q !== s.q ? '<button type="button" class="boton" data-a="goteros_volver">' + t("go_volver", { q: lh(u.q) }) + "</button>" : "");
    if (q.raro) return '<p class="ojo-t">' + t("go_raro") + "</p>";
    var a = planDe(p, s), b = planDe(p, Object.assign({}, s, { q: q.v })), semana = a.estado === "riega" && b.estado === "riega" && titular(a) !== titular(b);
    return (q.dif ? "<p>" + t(q.dif < 0 ? "go_menos" : "go_mas", { d: Math.abs(q.dif) }) + "</p>" : "") +
      (q.horas ? "<p>" + t(q.horas > 0 ? "go_mas_h" : "go_menos_h", { d: Math.abs(q.horas) }) + (semana ? " " + t("go_semana", { a: titular(a), b: titular(b) }) : "") + "</p>" : "") + (bien ? "" : '<p class="ojo-t">' + t("go_antes_arregla") + "</p>") +
      '<button type="button" class="boton" data-a="goteros_usar">' + t("go_usar", { q: lh(q.v) }) + '</button><p class="suave peq">' + t("go_dosis") + "</p>";
  }
  function verGoteros(r) {
    var p = r.p, s = p.sectores[r.i], l = s.goteros.slice().reverse(), u = l[0], c = G.calcular(u), h = [], q = G.comparar(c.media, s.q), bien = c.uniformidad >= 86;
    h.push(volver("#/p/" + p.id + "/" + r.i, p.nombre) + "<h1>" + t("go_t") + '</h1><p class="suave">' + esc(p.nombre) + " · " + nombreSector(p, r.i) + " · " + fechaAnio(u.f) + "</p>");
    if (aviso) h.push('<p class="sello" role="status">' + esc(aviso) + "</p>");
    h.push('<section class="plano-p"><h2>' + t("go_reparto") + '</h2><p class="cifra">' + c.uniformidad + "\u00a0% <span>" + t("go_clases")[c.clase] + "</span></p><p>" + t("go_que", { u: c.uniformidad }) + "</p></section>");
    if (!bien) h.push('<div class="aviso"><p><strong>' + t("go_mal_t") + "</strong></p><p>" + t("go_mal") + "</p></div>");
    h.push("<section><h2>" + t("go_cada") + "</h2>" + dibujoGoteros(c) + (c.iguales ? "" : '<p class="peq"><i class="poco-l"></i>' + t("go_peores", { l: c.peores.map(goteroTxt).join("; ") }) + "</p>") + (c.secos ? '<p class="ojo-t">' + t(c.secos === 1 ? "go_seco" : "go_secos", { n: c.secos }) + "</p>" : "") + "</section>");
    h.push("<section><h2>" + t("go_caudal") + '</h2><ul class="datos">' + dato(t("go_medido"), lh(q.v)) + (s.q ? dato(t("go_puesto"), lh(s.q)) : "") + "</ul>" + usarHTML(p, s, u, q, c.uniformidad >= 80) + "</section>");
    if (l.length > 1) h.push("<section><h2>" + t("go_antes") + '</h2><ul class="datos">' + l.slice(1).map(function (x) { var y = G.calcular(x); return dato(fechaAnio(x.f), uniformidadTxt(y) + " · " + lh(G.caudal(y.media))); }).join("") + "</ul></section>");
    h.push("<details><summary>" + t("go_como") + '</summary><div class="peq"><p>' + t("go_metodo") + '</p><p><a href="' + FUENTE_GOTEROS + '">' + t("go_fuente") + "</a></p></div></details>");
    h.push('<a class="boton" href="#/p/' + p.id + "/goteros/" + r.i + '/nueva">' + t(s.mide ? "go_seguir" : "go_otra") + '</a><button type="button" class="boton plano rojo" data-a="goteros_borrar" data-k="gb">' + t(armado === "gb" ? "go_borrar_si" : "go_borrar") + "</button>");
    app.innerHTML = h.join("");
  }
  function cambiarCaudal(f) {
    var s = ruta().p.sectores[ruta().i];
    s.q = f(s.goteros[s.goteros.length - 1]);
    aviso = guardar() ? t("go_usado", { q: lh(s.q) }) : t("no_guarda"); pintar(); window.scrollTo(0, 0);
  }
  // Cada casilla se guarda al escribirla: medir 16 goteros lleva un rato y el movil puede cerrar la app
  function leerGotero(e) {
    var r = ruta(), s = r.p.sectores[r.i], f = e.getAttribute("data-g"), m = s.mide || { min: +$("g_min").value, ml: [] };
    for (var i = 0; i < G.N; i++) if (m.ml[i] === undefined) m.ml[i] = null;
    if (f === "min") m.min = +e.value; else m.ml[+f] = G.ml(e.value);
    if (G.medias(m)) s.mide = m; else delete s.mide;
    $("g_vaciar").hidden = !s.mide;
    if (!guardar()) $("falta").textContent = t("no_guarda");
  }

  // ------------------------------------------------------------ una parcela
  // Litros por m2 de cada riego y de la semana; y los totales de la zona, si se sabe su superficie
  function lm2(v) { return fmt(v, 1) + "\u00a0L/m²"; }
  function litros(v) { return v >= 1e6 ? m3(v / 1000) : fmt(v < 100 ? Math.round(v) : Math.round(v / 10) * 10, 0) + "\u00a0L"; }
  function lm2HTML(x) {
    if (x.estado !== "riega" && x.estado !== "sin_caudal") return "";
    var v = x.falta === undefined ? x.bruta : x.falta;
    return "<p><strong>" + (x.sinDias ? lm2(v) : x.n > 1 ? t(x.regado ? "lm_cada" : "lm_dos", { a: lm2(v / x.n), b: lm2(v) }) : x.regado ? t("lm_cada", { a: lm2(v) }) : t("lm_sem", { b: lm2(v) })) + "</strong></p>";
  }
  function totalesHTML(p, s, x) {
    var m = m2Regados(p, s.id), l = [["necesita", x.etc], [x.sobraRiego || x.reserva && x.reserva.mm >= .05 ? "rv_barra" : "llovido", x.lluvia]];
    if (x.mas) l.push(["de_barra", x.debe]);
    if (x.estado !== "nada") l.push(["to_riego", x.bruta]);
    if (x.regado) l.push(["to_ya", x.regado]);
    if ((x.estado === "riega" || x.estado === "sin_caudal") && !x.sinDias) l.push(["to_cada", (x.falta === undefined ? x.bruta : x.falta) / x.n]);
    return '<details id="totales"><summary>' + t("to_t") + '</summary><div><ul class="aguas">' + l.map(function (q) { return "<li><span>" + t(q[0]) + "</span><span>" + (m ? "<strong>" + litros(q[1] * m) + "</strong> · " : "") + lm2(q[1]) + "</span></li>"; }).join("") + '</ul><p class="suave peq">' + (m ? t("to_sup", { m: m2(m) }) : t("to_sin")) + " " + t("to_eq") + "</p></div></details>";
  }

  // ------------------------------------------------------------ dias de riego y limite de litros al dia
  /* Lo que falta por regar esta semana en todas las zonas que comparten el limite. sin: zonas que riegan y no se sabe su superficie.
   * arb: [7] litros de los arboles sueltos: los ya dados hoy y los que tocaran, si se riegan el dia que toca */
  function cargaDia(p) {
    var lim = S.limiteDia(parcelas, p), o = { lim: lim, l: [], sin: [], ya: 0, hoy: -1, de: {}, arb: [0, 0, 0, 0, 0, 0, 0] };
    if (!lim) return null;
    S.grupo(parcelas, p).forEach(function (q) {
      if (sinDatos(q)) return;
      if (hayArboles(q)) {
        var w = datos[regionDe(q).id].dias_semana, x = arbolesDe(q), hoy = hoyMadrid(), j = w.indexOf(hoy);
        AR.previstos(x.l, arbolesHoy(q).de, x.d, w, hoy).forEach(function (v, k) { o.arb[k] += v; });
        if (j >= 0) { o.hoy = j; o.arb[j] += apuntes.reduce(function (n, a) { return n + (a.p === q.id && a.fecha === hoy && a.litros || 0); }, 0) + (x.r ? Object.keys(x.r.h).reduce(function (n, k) { return n + x.r.h[k]; }, 0) : 0); }
      }
      q.sectores.forEach(function (s, i) {
        if (s.secano || s.varios) return;
        var r = planDe(q, s), h = hechoDe(q, s), m = m2Regados(q, s.id), id = q.id + "/" + i, pide = r.estado === "riega" || r.estado === "sin_caudal";
        o.hoy = h.hoy; o.ya += h.mm[h.hoy] * m; o.de[id] = { p: q, i: i, s: s };
        if (!pide) return;
        if (!m) { o.sin.push(id); return; }
        var puede = h.mm.map(function (v, j) { return j >= h.hoy && !v; });
        o.l.push({ id: id, litros: (r.falta === undefined ? r.bruta : r.falta) * m, on: puede.map(function (v, j) { return v && s.dias[j]; }), puede: puede });
      });
    });
    return o.hoy < 0 ? null : Object.assign(o, S.reparto(o.l, lim, o.hoy, o.ya, o.arb));
  }
  function listaDias(l) { l = l.map(function (j) { return t("dias")[j]; }); return l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + " " + t("y") + " " + l[l.length - 1]; }
  function limiteHTML(p, i) {
    var lim = S.limiteDia(parcelas, p), ir = ' <a href="#/p/' + p.id + "/inst/" + i + '">' + t(lim ? "rv_ir" : "ld_pon") + "</a>", o = cargaDia(p);
    if (!lim) return '<p class="peq">' + t("ld_no") + ir + "</p>";
    if (!o) return '<p class="peq">' + t("ld_hay", { l: litros(lim) }) + ir + "</p>";
    var nom = function (id) { var x = o.de[id]; return S.grupo(parcelas, p).length > 1 ? sitioTxt(x) : nombreSector(x.p, x.i); }, max = Math.max.apply(null, o.dias.slice(o.hoy)), h = "";
    if (o.pasa.length) {
      h = '<div class="aviso" role="status"><p><strong>' + t(o.pasa.length > 1 ? "ld_pasan" : "ld_pasa", { d: mayus(listaDias(o.pasa)), l: litros(lim) }) + "</strong></p>";
      if (o.mas && o.mas.length) h += "<p>" + t("ld_mas") + '</p><ul class="peq">' + o.mas.map(function (x) { return "<li>" + nom(x.id) + ": " + listaDias(x.dias) + "</li>"; }).join("") + '</ul><button type="button" class="boton" data-a="cabe" data-k="cabe">' + t("ld_anade") + "</button>";
      else h += "<p>" + (o.falta ? t("ld_falta", { l: litros(o.falta) }) : t(o.pasa.some(function (j) { return o.arb[j] > lim; }) ? "ld_arb" : "ld_mano")) + "</p>";
      h += "</div>";
    }
    return h + '<p class="peq">' + (o.pasa.length ? t("ld_hay", { l: litros(lim) }) : max > 0 ? t("ld_cabe", { x: litros(max), l: litros(lim) }) : t("ld_hay", { l: litros(lim) })) + (function (l) { return l.length ? " " + t("ld_arboles", { l: l.join(", ") }) : ""; })(o.arb.map(function (v, j) { return v > 0 && j >= o.hoy ? t("dias")[j].toLowerCase() + " " + litros(v) : ""; }).filter(Boolean)) + ir + "</p>" +
      (o.sin.length ? '<p class="aviso peq">' + t("ld_sin", { z: o.sin.map(nom).join(", ") }) + "</p>" : "");
  }
  // De lunes a domingo, siempre a la vista: que dias se riega y, si toca, cuanto (horas:minutos) o lo ya regado
  function diasHTML(p, i, x) {
    var s = p.sectores[i], h = sinDatos(p) ? null : hechoDe(p, s), riega = x.estado === "riega" && !x.sinDias && !S.imposible(x);
    return '<section id="dias"><h2>' + t("dias_t") + "</h2>" + (x.estado === "nada" || x.estado === "hecho" ? "<p>" + t("dias_" + x.estado) + "</p>" : "") + '<div class="semana">' + s.dias.map(function (on, j) {
      var ya = h && h.mm[j] > 0, toca = riega && on && j >= h.hoy && !ya, m = x.minutos;
      return '<button type="button" data-a="dia" data-i="' + j + '" data-k="d' + j + '" aria-pressed="' + on + '"' + (h && j === h.hoy ? ' class="es-hoy"' : "") + ' aria-label="' + t("dias")[j] + (h && j === h.hoy ? ", " + t("llu_hoy").toLowerCase() : "") + (ya ? ", " + t("ya_regado") : toca ? ", " + horas(m) : "") + '"><span>' + t("letras")[j] +
        '</span><svg aria-hidden="true" width="16" height="20" viewBox="0 0 18 22"><path d="M9 1c4 5.2 7.500 9 7.500 13a7.500 7.500 0 0 1-15 0C1.500 10 5 6.200 9 1z" fill="currentColor"/></svg><small>' + (ya ? "✓" : toca ? Math.floor(m / 60) + ":" + (m % 60 < 10 ? "0" : "") + m % 60 : "") + "</small></button>";
    }).join("") + '</div><p class="suave peq">' + t("dias_ayuda") + (riega ? " " + t("dias_horas") : "") + "</p>" + limiteHTML(p, i) + '<label class="campo" for="tope">' + t("ta_max") + '<select id="tope"><option value="0">' + t("ta_sin") + "</option>" + S.TOPES.map(function (k) {
      return '<option value="' + k + '"' + (s.max === k ? " selected" : "") + ">" + t("hora", { h: k }) + "</option>";
    }).join("") + '</select></label><p class="suave peq">' + t(x.tanda && x.tanda.n > 1 ? "ta_junta" : "ta_ay") + "</p></section>";
  }
  // En «Instalacion»: el limite, que vale para toda la finca
  function formLimite(p) {
    var n = S.grupo(parcelas, p).length, v = borrador.ldia === undefined ? S.limiteDia(parcelas, p) : borrador.ldia;
    return "<section><h2>" + t("ld_t") + '</h2><label class="campo" for="ldia">' + t("ld_et") + '<input id="ldia" data-f="ldia" inputmode="numeric" autocomplete="off" value="' + (v ? fmt(v, 0) : "") + '"></label><p class="suave peq">' + (n > 1 ? t("ld_finca", { f: esc(p.finca), n: n }) : t("ld_parcela")) + " " + t("ld_ay") + "</p></section>";
  }

  // La semana pasada y las anteriores: la pregunta, lo contestado y el boton para sumar lo que falta. Nada de esto cambia la dosis sin que el usuario lo pida
  function antesHTML(p, s, x, d) {
    var h = "", y = hechoDe(p, s), resp = y.resp && !y.antes.some(function (v) { return v > 0; }) ? y.resp : "";
    if (x.pregunta) h += '<section class="aviso junta" id="regaste"><p><strong>' + t("rg_t") + "</strong><br>" + t("rg_" + x.pregunta) + "</p>" + ["si", "no", "nose"].map(function (k) { return '<button type="button" class="op" data-a="regaste" data-c="' + k + '" data-k="rg' + k + '">' + t("rg_" + k) + "</button>"; }).join("") + '<p class="peq">' + t("rg_apunta") + "</p></section>";
    else if (resp) h += '<p class="suave peq" id="regaste">' + t("rg_fue_" + resp) + ' <button type="button" class="enlace" data-a="regaste" data-c="" data-k="rgx">' + t("rg_cambia") + "</button></p>";
    if (x.debe) {
      var otra = S.plan(d, regionDe(p), p, s, Object.assign({}, y, { mas: !x.mas })), a = x.mas ? otra : x, b = x.mas ? x : otra;
      h += '<section class="aviso junta" id="debe"><p><strong>' + t(x.mas ? "de_si" : "de_t", { mm: lm2(x.debe) }) + "</strong><br>" + t(x.mas ? "de_si_det" : "de_det", { a: lm2(a.bruta), b: lm2(b.bruta) }) + '</p><button type="button" class="op" data-a="debe" data-k="debe">' + t(x.mas ? "de_quita" : "de_pon") + "</button></section>";
    }
    return h;
  }

  function ver(r) {
    var p = r.p, i = r.i, s = p.sectores[i], h = [];
    if (!s) return ir("#/p/" + p.id + "/arboles", true);
    var x = planDe(p, s), ok = !sinDatos(p), reg = regionDe(p), d = ok && datos[reg.id];
    vista = { p: p.id, i: i };
    h.push('<div class="heroe">' + volver("#/", t("mis")));
    if (p.sectores.length > 1) {
      h.push('<div class="sectores">' + p.sectores.map(function (q, j) {
        return '<button type="button" data-a="ver" data-i="' + j + '" data-k="s' + j + '" aria-pressed="' + (j === i) + '">' + '<b class="num-b">' + (j + 1) + "</b>" + nombreSector(p, j) + "</button>";
      }).join("") + "</div>");
    }
    var mia = zonasDe(p).length ? m2Neto(p, s.id) : 0, arb = s.varios && arbolesHoy(p), sup = mia ? m2(mia) : superficie(p);
    h.push("<h1>" + esc(p.nombre) + (p.sectores.length > 1 ? "" : " · " + nombreSector(p, i)) + (ok ? "<br>" + rango(d) : "") + (sup ? "<br>" + sup : "") + '</h1><p class="grande' + (x.estado === "riega" ? "" : " texto") + '" aria-live="polite">' + (arb ? situacion(p, s).txt : titular(x)) + "</p>" + (tandasTxt(x.minutos, x) ? "<p><strong>" + t("cada_tandas", { x: tandasTxt(x.minutos, x) }) + "</strong></p>" : "") + "<p>" + (arb ? hayArboles(p) ? arb.det : t("va_det") : cantidad(x, s)) + "</p>" + lm2HTML(x) + "</div>");
    h.push(avisosIndice(false), fechaDatosHTML([p]));
    if (x.estado === "atrasado") h.push('<a class="boton lleno" href="#/p/' + p.id + '/lluvia">' + t("da_llovio") + "</a>");
    if (ok) h.push(antesHTML(p, s, x, d));
    var av = avisoHoras(x); if (av) h.push('<p class="ojo-t">' + av + "</p>");
    if (x.perdido) h.push('<p class="ojo-t" id="perdido">' + t(x.perdido.seguro ? "pe_si" : "pe_quiza", { mm: fmt(x.perdido.mm, 0) }) + "</p>");
    if (x.masDias && !S.imposible(x)) h.push('<button type="button" class="boton" data-a="masdias" data-n="' + x.masDias + '" data-k="masdias">' + t(x.masDias === 7 ? "ta_diario" : "ta_dias", { n: x.masDias }) + "</button>");
    if (aviso) h.push('<p class="sello" role="status">' + esc(aviso) + "</p>");
    if (x.estado === "acabado") h.push('<div class="dos"><button type="button" class="op" data-a="sigue">' + t("si_sigue") + '</button><button type="button" class="op" data-a="recogido">' + t("no_sigue") + "</button></div>");
    else if (x.terminado) h.push('<button type="button" class="boton lleno" data-a="resembrar">' + t("resembrar") + '</button><button type="button" class="boton" data-a="sigue">' + t("vuelve") + "</button>");
    if (arb) h.push('<a class="boton lleno" href="#/p/' + p.id + '/arboles">' + t(hayArboles(p) ? "ar_abrir" : "ar_poner") + "</a>");
    else if (!s.secano && !S.instalacion(s).lh) h.push('<a class="boton lleno" href="#/p/' + p.id + "/inst/" + i + '">' + t("decir") + "</a>");
    else if (ok && !s.secano && !x.terminado) h.push('<a class="boton lleno" href="#/p/' + p.id + "/regado/" + i + '">' + t("he_regado") + "</a>");
    // En tableta, dos columnas: dibujo y necesidades, y al lado el agua del suelo y los dias. En el movil, todo seguido
    h.push('<div class="dos-col"><div><section class="plano-p"><h2>' + t("tu_parcela") + "</h2>" + (contornoDe(p) ?
      dibujo(p, 340, 210, i) + (p.sectores.length > 1 || hayArboles(p) ? listaEstados(p, i) : "") + restaHTML(p) + '<p class="suave peq">' + [superficie(p), t(zonasDe(p).length ? "z_toca" : "z_invita")].filter(Boolean).join(". ") + '</p><div class="dos"><a class="op" href="#/p/' + p.id + '/zonas">' + t(zonasDe(p).length ? "z_cambiar" : "z_dividir") + '</a><a class="op" href="#/p/' + p.id + '/mapa">' + t("ver_mapa") + "</a></div>" + sobrantesHTML(p) :
      '<p class="suave peq">' + t(p.sigpac ? "sin_contorno" : "sin_sigpac") + '</p><button type="button" class="boton" data-a="contorno" data-k="contorno">' + t(p.sigpac ? "sig_contorno" : "sig_buscar") + "</button>" + dibujoArboles(p) + (p.sectores.length > 1 || hayArboles(p) ? listaEstados(p, i) : "")) + "</section>");
    if (x.adulto) h.push('<p class="aviso peq"><strong>' + t("adulto_t") + "</strong> " + t("adulto") + ' <a href="#/p/' + p.id + "/kc/" + i + '">' + t("adulto_ir") + "</a></p>");
    if (x.etc !== undefined && !S.sueloDicho(s)) h.push('<p class="aviso peq">' + t("suelo_nose") + ' <a href="#/p/' + p.id + "/suelo/" + i + '">' + t("suelo_ir") + "</a></p>");
    if (x.etc !== undefined) {
      var barra = function (et, v, c) { return '<div><div class="barra"><span>' + t(et) + "</span><strong>" + lm2(v) + '</strong></div><div style="background:' + c + ";width:" + (x.etc > 0 ? Math.max(0, Math.min(100, v / x.etc * 100)) : 0).toFixed(1) + '%"></div></div>'; };
      h.push("<section><h2>" + t("porque") + "</h2>" + barra("necesita", x.etc, "var(--sol)") + barra(x.sobraRiego || x.reserva && x.reserva.mm >= .05 ? "rv_barra" : "llovido", x.lluvia, "var(--lluvia)") + (x.mas ? barra("de_barra", x.debe, "var(--sol)") : "") + barra("toca", x.neta, "var(--agua)") + (x.reserva ? '<p class="peq' + (x.reserva.k ? " ojo-t" : "") + '"><strong>' + reservaTxt(x) + "</strong>" + (x.reserva.k === "" && x.reserva.mm >= .05 ? " " + t("rv_nota") : "") + ' <a href="#/p/' + p.id + "/suelo/" + i + '">' + t("rv_ir") + "</a></p>" : "") + (x.sobraRiego ? '<p class="peq" id="sobra"><strong>' + t("pe_sobra", { mm: fmt(x.sobraRiego, 0) }) + "</strong> " + t("rv_nota") + "</p>" : "") + (x.recorte ? '<p class="peq"><strong>' + recorteTxt(x) + "</strong></p>" : "") +
        (S.hayCri(S.criDe(s)) ? '<p class="peq"><strong>' + t("cri_usa", { f: fecha(S.criDe(s).f, true) }) + '</strong> <a href="#/p/' + p.id + "/criterio/" + i + '">' + t("cri_ir") + "</a></p>" : "") +
        (x.estado === "nada" ? "" : '<p class="suave peq">' + t("perdida", { s: t("s_" + s.sistema), p: Math.round((1 - x.eficiencia) * 100), mm: fmt(x.bruta, 1) }) + "</p>") + (x.lluviaPropia ? '<p class="peq"><strong>' + t("llu_usada") + "</strong></p>" : "") + (x.regado ? '<p class="peq"><strong>' + t("regado_mm", { mm: fmt(x.regado, 1) }) + "</strong></p>" : "") + totalesHTML(p, s, x) + "</section>");
    }
    h.push("</div><div>");
    if (x.diario) h.push(sueloHTML(x, diaHoy(d), d), proximosHTML(p, x), largoHTML(p, s, d));
    if (!s.secano && !s.varios && !x.terminado && x.estado !== "fuera" && x.estado !== "sin_region") h.push(diasHTML(p, i, x));
    h.push("</div></div>", celdasHTML(p, i));
    if (x.punto && !arb) {
      var tipo = !x.conError ? "ojo" : reg.estado !== "comprobada" ? "exp" : "ok";
      h.push('<div class="sello' + (tipo === "ok" ? "" : " ojo") + '"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="' + (tipo === "ok" ? "#2b6b2f" : "#8a3b00") +
        '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="' + (tipo === "ok" ? "M4 12.500l5.500 5.500L20 6.500" : "M12 5v8M12 18v.2") + '"/></svg><p><strong>' + t(tipo + "_t") + "</strong> " + (tipo === "exp" ? errores(reg, "et0_prevista") : t(tipo, { a: fmt(x.punto.alt, 0) })) + "</p></div>");
      h.push("<details><summary>" + t("como") + '</summary><div class="peq">' + [t("como_et0") + " " + errores(reg, "et0_estimada"), errores(reg, "et0_prevista"), errores(reg, "lluvia")].concat(otrosErrores(reg)).map(function (q) { return q ? "<p>" + q + "</p>" : ""; }).join("") + avisosIndice(true) +
        (x.lluviaPropia ? "<p>" + t("como_lluvia") + "</p>" : "") + (x.regado ? "<p>" + t("como_regado") + "</p>" : "") + (x.cabe ? "<p>" + t(s.sistema !== "goteo" ? "como_cabe_no" : s.cultivo === "aguacate" ? "como_cabe_ag" : "como_cabe", { h: horas(x.cabe) }) + "</p>" : "") + "<p>" + fuenteKc(s) + "</p>" + (C.ANUALES[s.cultivo] ? "<p>" + t("como_raiz") + "</p>" : "") + (x.conError ? "" : "<p><strong>" + t("como_sin") + "</strong></p>") + (x.provisional ? "<p>" + t("provisional") + "</p>" : "") + "<p>" + t("como_kc") + " " + t("como_red") +
        '</p><p><a href="' + WEB + '?lang=' + lang + "&region=" + encodeURIComponent(reg.id) + "#punto=" + p.lat.toFixed(4) + "," + p.lon.toFixed(4) + "," + (C.EXTRA[s.cultivo] || s.cultivo === "olivo" || s.cultivo === "cesped" ? "x" : s.cultivo) + '">' + t("todo") + "</a></p></div></details>");
    }
    h.push('<a class="boton plano" href="#/p/' + p.id + '/editar">' + t("editar") + "</a>");
    app.innerHTML = h.join("");
  }

  // Celdas: un nombre corto y lo que hay puesto. Arriba las de la zona elegida, debajo las de toda la parcela
  var DIBUJO = {
    cultivo: "M12 21v-9M12 12c0-5 3-8 8-8 0 5-3 8-8 8zM12 15c0-4-3-6-7-6 0 4 3 6 7 6z", inst: "M3 7h18M7 7v5M12 7v5M17 7v5M7 16v.2M12 16v.2M17 16v.2M7 20v.2M12 20v.2M17 20v.2",
    kc: "M4 4v16h16M7 16c3 0 3-9 6-9s3 5 7 5", recorte: "M12 3c4 5.200 7 8.600 7 12a7 7 0 0 1-14 0c0-3.400 3-6.800 7-12zM9 15h6", suelo: "M3 9h18M3 14h18M3 19h18M8 9V4M8 6l3-2M16 9V5",
    epoca: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4", lluvia: "M7 15a4 4 0 0 1 0-8 5 5 0 0 1 9.600 1A3.500 3.500 0 0 1 17 15M8 18v2M12 18v3M16 18v2", agua: "M4 20V11M10 20V6M16 20v-6M3 20h18", arboles: "M12 21v-6M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12z", otro: "M12 5v14M5 12h14", tecnico: "M4 4h16v16H4zM4 10h16M4 15h16M10 4v16", criterio: "M4 7h8M17 7h3M4 17h3M12 17h8M14.500 4.500v5M9.500 14.500v5"
  };
  function celda(k, h, det, n) { return '<a class="celda" href="' + h + '"><svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + DIBUJO[k] + '"/></svg><strong>' + (n || t("ce_" + k)) + '</strong><span>' + det + "</span></a>"; }
  function mesesCorto(m) { var n = nombresMes(false); return EP.cuantos(m) > 8 ? t("ce_todo") : EP.tramos(m).map(function (x) { return n[x[0]].replace(".", "") + (x[0] === x[1] ? "" : "–" + n[x[1]].replace(".", "")); }).join(", "); }
  function celdasHTML(p, i) {
    var s = p.sectores[i], b = "#/p/" + p.id + "/", riega = !s.secano && !s.varios, l = [], u = [], ep = s.varios ? null : epocaDe(p, s, "b"), as = s.varios ? null : epocaDe(p, s, "a"), anio = hoyMadrid().slice(0, 4);
    l.push(celda("cultivo", b + "cultivo/" + i, s.varios ? t("r_varios") : T[lang].cultivos[s.cultivo] + ", " + t(s.secano ? "r_secano" : "r_regadio").toLowerCase()));
    if (riega) {
      l.push(celda("inst", b + "inst/" + i, t(s.sistema) + (s.sistema === "goteo" && s.q ? ", " + lh(s.q) : "")));
      l.push(celda("kc", b + "kc/" + i, kcResumen(s)));
      l.push(celda("recorte", b + "recorte/" + i, recorteResumen(s)));
      if (tecnico) l.push(celda("tecnico", b + "tecnico/" + i, t("dt_celda")));
      if (tecnico || S.hayCri(S.criDe(s))) l.push(celda("criterio", b + "criterio/" + i, criResumen(s)));      // si cambia la cuenta, se ve aunque el modo tecnico este apagado
      l.push(celda("suelo", b + "suelo/" + i, s.suelo ? t(s.suelo) + (S.prof(s.prof) ? ", " + S.prof(s.prof) + "\u00a0cm" : "") : t("suelo_elige")));
    }
    if (ep) l.push(celda("epoca", b + "epoca/" + i, as ? t("ce_cos", { m: mesesCorto(ep.m) }) : mesesCorto(ep.m), as && t("ce_siembra")));
    var m = Q.anual(apuntes, p.id, anio, function (q) { return m2Regados(p, q); }).reduce(function (n, q) { return n + (q.m3 || 0); }, Q.deArboles(apuntes, p.id, anio)), n = arbolesDe(p).l.length;
    u.push(celda("lluvia", b + "lluvia", t(Object.keys(Q.lluvias(apuntes, p.id)).length ? "ce_ll_tuya" : "ce_ll")));
    u.push(celda("agua", b + "agua/" + i, m ? m3(m) + (p.limite ? " " + t("ce_de", { x: m3(p.limite) }) : "") : t("ce_sin")));
    u.push(celda("arboles", b + "arboles", n ? t(n === 1 ? "ar_uno" : "ar_n", { n: n }) : t("ce_nada")));
    u.push(celda("otro", b + "sector/nuevo", t("ce_otro_d")));
    return '<div class="grupos-c"><section><h2>' + (p.sectores.length > 1 ? '<b class="num-b">' + (i + 1) + "</b>" : "") + nombreSector(p, i) + '</h2><div class="celdas">' + l.join("") + '</div></section><section><h2>' + t("ce_toda") + '</h2><div class="celdas">' + u.join("") + "</div></section></div>";
  }
  // Lo que solo se mira o se guarda al tocarlo: el agua del anio y los meses de cosecha
  function verMenu(r) {
    var p = r.p;
    app.innerHTML = volver("#/p/" + p.id + "/" + r.i, p.nombre) + "<h1>" + t(r.k === "epoca" && epocaDe(p, p.sectores[r.i], "a") ? "ce_siembra" : "ce_" + r.k) + '</h1><p class="suave">' + (r.k === "agua" ? esc(p.nombre) : nombreSector(p, r.i)) + "</p>" + (aviso ? '<p class="sello" role="status">' + esc(aviso) + "</p>" : "") + (r.k === "agua" ? aguaHTML(p) : epocaHTML(p, p.sectores[r.i]));
  }

  // ------------------------------------------------------------ modo tecnico (fichas.js): solo ensena, no cambia ninguna dosis
  function num(v, d) { return v === null || v === undefined ? "–" : fmt(Math.abs(v) < .5 * Math.pow(10, -d) ? 0 : v, d).replace("-", "−"); }
  function etq(k) { return k ? '<span class="etq ' + k + '">' + t("et_" + k) + "</span>" : ""; }
  function etiquetas() { return "<details><summary>" + t("et_que") + '</summary><dl class="etqs peq">' + FI.ETIQUETAS.map(function (k) { return "<dt>" + etq(k) + "</dt><dd>" + t("et_ay_" + k) + "</dd>"; }).join("") + "</dl></details>"; }
  function param(n, v, de, et) { return "<li><span>" + n + "</span><strong>" + v + "</strong><small>" + de + "</small>" + etq(et) + "</li>"; }
  function diaCorto(f) { return new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(f + "T12:00:00Z")).replace(/[.,]/g, ""); }
  function varios(l) { return l.length < 2 ? l.join("") : l.slice(0, -1).join(", ") + t("fi_y") + l[l.length - 1]; }
  function mesesDe(l) { var n = nombresMes(true); return varios(l.map(function (m) { return n[m - 1]; })); }
  // Lo que se ensena, se envia y se descarga sale de aqui: una sola vez, los mismos numeros
  function tecnicoDe(r) {
    var p = r.p, s = p.sectores[r.i], x = planDe(p, s), o = { x: x, s: s, p: p, nombre: nombreSector(p, r.i) };
    if (x.etc === undefined || !x.diario) return o;
    var reg = regionDe(p), d = datos[reg.id], mia = Q.lluvias(apuntes, p.id), e = d.estaciones[x.punto.id], f = {};
    o.reg = reg; o.d = d; o.dias = FI.dias(x, d, Object.assign(S.lluviaDatos(d, reg, p), mia), s); o.pasos = FI.pasos(x, s);
    o.params = FI.parametros(x, s, hoyMadrid(), d.suelos).map(function (q) {
      return { n: t("pa_" + q.n), q: q, v: q.v === null ? t("fi_sin_decir") : q.k === "cabe" ? horas(q.v) : num(q.v, q.d) + (q.u ? "\u00a0" + q.u : ""), de: q.desde ? t("fi_cri", { f: fecha(q.desde.f, true), m: esc(q.desde.m.replace(/\.$/, "")), v: num(q.app, q.d) }) : t(q.f) };
    });
    o.dias.forEach(function (q, i) { q.de = mia[q.f] !== undefined ? "mia" : q.cae === null ? "" : (x.punto.lluvia_semana_fuente || [])[i] || ""; if (q.de) f[q.de] = 1; });
    o.sitio = e ? [t("dt_estacion"), esc(e.nombre)] : [t("dt_punto"), fmt(x.punto.lat, 2) + " / " + fmt(x.punto.lon, 2)];
    o.lluvia = varios(Object.keys(f).map(function (k) { return t("ll_" + k); }));
    o.filas = o.pasos.filas.map(function (q) { return [t("dt_" + q[0], q[0] === "bruto" ? { e: num(x.eficiencia, 2) } : null), (q[2] < 0 && q[1] > 0 ? "−" : "") + num(q[1], 1) + "\u00a0mm"]; });
    if (o.pasos.n) o.filas.push([t(o.pasos.n === 1 ? "dt_una" : "dt_varios", { n: o.pasos.n, v: num(o.pasos.mmh, 2) }), horas(o.pasos.minutos)]);
    o.notas = notasDias(o);
    return o;
  }
  function notasDias(o) {
    var suma = function (k) { return o.dias.reduce(function (n, q) { return n + q[k]; }, 0); }, l = [], re = o.dias.filter(function (q) { return q.parte < 1; }),
      mas = o.dias.filter(function (q) { return q.cae !== null && q.cae - q.cuenta + q.pierde >= .05; });
    if (mas.length) l.push(t("dt_caida", { l: varios(mas.map(function (q) { return diaCorto(q.f) + " (" + num(q.cae, 1) + "\u00a0mm)"; })) }));
    if (suma("pierde") >= .05) l.push(t("dt_pierde", { mm: num(suma("pierde"), 1) }));
    if (o.dias.some(function (q) { return q.cae > 0 && !q.cuenta; })) l.push(t("dt_menuda"));
    if (suma("fuera") >= .05) l.push(t("dt_fuera", { mm: num(suma("fuera"), 1) }));
    if (o.x.perdido && !o.x.perdido.seguro) l.push(t("dt_gota", { mm: num(o.x.perdido.mm, 1) }));
    if (re.length) l.push(re.length === 7 ? t("dt_recorte") : t("dt_recorte_d", { d: varios(re.map(function (q) { return diaCorto(q.f); })) }));
    return l;
  }
  function verTecnico(r) {
    var o = tecnicoDe(r), b = "#/p/" + r.p.id + "/", hoy = hoyMadrid(), h = [volver(b + r.i, r.p.nombre) + "<h1>" + t("ce_tecnico") + '</h1><p class="suave">' + o.nombre + (o.d ? ". " + rango(o.d) : "") + "</p>"];
    if (!o.dias) { app.innerHTML = h[0] + '<section><p class="peq"><strong>' + titular(o.x) + "</strong></p><p>" + t("dt_no") + '</p><a class="boton" href="' + b + "ficha/" + r.i + '">' + t("fi_ver") + "</a></section>"; return; }
    h.push("<section><h2>" + t("dt_dias") + '</h2><p class="suave peq">' + t("dt_dias_ay") + '</p><table class="mt"><thead><tr>' + ["dia", "et0", "kc", "gasta", "lluvia", "riego", "queda"].map(function (k) { return '<th scope="col">' + t("dc_" + k) + "</th>"; }).join("") +
      '</tr></thead><tbody><tr><th scope="row" colspan="6">' + t("dt_antes") + "</th><td>" + num(o.x.sobrante, 1) + "</td></tr>" + o.dias.map(function (q) {
        var c = q.prev ? ' class="prev"' : "";
        return "<tr" + (q.f === hoy ? ' class="es-hoy"' : "") + '><th scope="row">' + diaCorto(q.f) + "</th><td" + c + ">" + num(q.et0, 1) + "</td><td>" + num(q.kc, 2) + "</td><td" + c + ">" + num(q.gasta, 1) + "</td><td>" + (q.cae === null ? "–" : num(q.cuenta - q.pierde, 1)) + "</td><td>" + (q.riego ? num(q.riego, 1) : "–") + "</td><td>" + num(q.queda, 1) + "</td></tr>";
      }).join("") + "</tbody></table>" + o.notas.map(function (x) { return '<p class="peq">' + x + "</p>"; }).join("") + "</section>");
    h.push("<section><h2>" + t("dt_pasos") + '</h2><ul class="cuentas">' + o.filas.map(function (f) { return "<li><span>" + f[0] + "</span><strong>" + f[1] + "</strong></li>"; }).join("") + "</ul>" + (o.pasos.n ? '<p class="suave peq">' + t("dt_redondeo") + "</p>" : "") + "</section>");
    h.push("<section><h2>" + t("dt_params") + '</h2><ul class="params">' + o.params.map(function (q) { return param(q.n, q.v, q.de, q.q.et); }).join("") + "</ul>" + etiquetas() + '<a class="boton no-papel" href="' + b + "criterio/" + r.i + '">' + t("ce_criterio") + '</a><a class="boton no-papel" href="' + b + "ficha/" + r.i + '">' + t("fi_ver") + "</a></section>");
    h.push("<section><h2>" + t("dt_origen") + '</h2><ul class="datos">' + [o.sitio, [t("dt_alt"), fmt(o.x.punto.alt, 0) + "\u00a0m"], [t("dt_region"), delIndice(o.reg.nombre)], [t("dt_calc"), fecha(o.d.fecha_calculo, true)], [t("dt_version"), versionApp()]].concat(o.lluvia ? [[t("dt_ll_de"), o.lluvia]] : []).map(function (f) { return "<li><span>" + f[0] + "</span><strong>" + f[1] + "</strong></li>"; }).join("") + "</ul>" +
      [o.x.conError ? errores(o.reg, "et0_estimada") : t("como_sin"), o.x.conError && errores(o.reg, "et0_prevista"), o.x.conError && errores(o.reg, "lluvia")].map(function (q) { return q ? '<p class="peq">' + q + "</p>" : ""; }).join("") + '<div class="peq">' + avisosIndice(true) + "</div></section>");
    h.push('<p id="falta" class="sello no-papel" role="status" hidden></p><button type="button" class="boton lleno no-papel" data-a="dt_enviar">' + t(navigator.share ? "hoja_enviar" : "hoja_copiar") + '</button><button type="button" class="boton no-papel" data-a="imprimir">' + t("imprimir") + '</button><button type="button" class="boton no-papel" data-a="dt_csv">' + t("csv") + "</button>");
    app.innerHTML = h.join("");
  }
  function tecnicoTexto(r) {
    var o = tecnicoDe(r), c = ["et0", "kc", "gasta", "lluvia", "riego", "queda"];
    return [t("ce_tecnico") + " · " + r.p.nombre + " · " + desescapa(o.nombre) + "\n" + rango(o.d),
      t("dt_dias") + " (mm)\n" + t("dt_antes") + ": " + num(o.x.sobrante, 1) + "\n" + o.dias.map(function (q) { return diaCorto(q.f) + (q.prev ? " (" + t("dt_prev") + ")" : "") + ": " + c.map(function (k) { return t("dc_" + k) + " " + (k === "lluvia" ? q.cae === null ? "–" : num(q.cuenta - q.pierde, 1) : num(q[k], k === "kc" ? 2 : 1)); }).join(" · "); }).join("\n") + o.notas.map(function (x) { return "\n" + x; }).join(""),
      t("dt_pasos") + "\n" + o.filas.map(function (f) { return f[0] + ": " + f[1]; }).join("\n"),
      t("dt_params") + "\n" + o.params.map(function (q) { return q.n + ": " + q.v + (q.q.et ? " [" + t("et_" + q.q.et) + "]" : "") + ". " + q.de; }).join("\n"),
      t("dt_origen") + "\n" + o.sitio.join(": ") + ". " + t("dt_region") + ": " + delIndice(o.reg.nombre) + ". " + (o.lluvia ? t("dt_ll_de") + ": " + o.lluvia + ". " : "") + t("dt_calc") + " " + fecha(o.d.fecha_calculo, true) + ". " + t("dt_version") + " " + versionApp() + "."].map(desescapa).join("\n\n");
  }
  // Tres tablas seguidas: dias, cuenta y parametros. Los numeros, sin redondear a la vista
  function tecnicoCsv(r) {
    var o = tecnicoDe(r);
    return [[t("ce_tecnico"), r.p.nombre, desescapa(o.nombre)], [desescapa(o.sitio[0]), desescapa(o.sitio[1]), t("dt_region"), desescapa(delIndice(o.reg.nombre)), t("dt_calc"), o.d.fecha_calculo, t("dt_version"), versionApp()], [], t("dt_cab")].concat(o.dias.map(function (q) { return [q.f, t(q.prev ? "dt_prev" : "dt_est"), q.et0, q.kc, q.parte * 100, q.gasta, q.cae, q.de ? t("ll_" + q.de) : "", q.cae === null ? null : q.cuenta, q.cae === null ? null : q.pierde, q.riego, q.fuera, q.queda]; }),
      [[], [t("dt_antes"), o.x.sobrante, "mm"]], o.pasos.filas.map(function (q) { return [t("dt_" + q[0], { e: num(o.x.eficiencia, 2) }), q[2] < 0 ? -q[1] : q[1], "mm"]; }), o.pasos.n ? [[t("dt_n"), o.pasos.n, ""], [t("dt_min"), o.pasos.minutos, "min"]] : [],
      [[], t("dt_cab_p")], o.params.map(function (q) { return [q.n, q.q.v, q.q.u, q.q.et ? t("et_" + q.q.et) : "", desescapa(q.de)]; }));
  }

  // ------------------------------------------------------------ mi criterio tecnico (s.cri, sectores.js): unico sitio del modo tecnico que cambia la dosis
  function criResumen(s) { var c = S.criDe(s); return S.hayCri(c) ? t("cri_desde", { f: fecha(c.f, true) }) : t("cri_no"); }
  var CAMPOS_CRI = [["taw", 0, " mm/m"], ["zr", 2, " m"], ["p", 2, ""]];
  function criValores(c) {      // «Kc 0,60 / 1,15 / –»: lo que lleva una entrada, en una linea
    return (c.kc ? ["Kc " + c.kc.map(function (v) { return num(v, 2); }).join(" / ")] : []).concat(CAMPOS_CRI.filter(function (q) { return c[q[0]]; }).map(function (q) { return t("cri_" + q[0] + "_c") + " " + num(c[q[0]], q[1]) + q[2].replace(" ", "\u00a0"); })).join(" · ") || t("cri_vuelta");
  }
  function campoCri(k, et, v, app) {
    return '<label class="campo" for="cri_' + k + '">' + et + '<input id="cri_' + k + '" data-f="cri" data-k="cri_' + k + '" data-c="' + k + '" inputmode="decimal" autocomplete="off" placeholder="' + app + '" value="' + esc(v) + '"></label>';
  }
  function verCriterio(r) {
    var p = r.p, s = p.sectores[r.i], c = S.criDe(s), anual = C.ANUALES[s.cultivo], b = "#/p/" + p.id + "/", hoy = hoyMadrid(), d = sinDatos(p) ? null : datos[regionDe(p).id], a = S.cultivoDe(S.sinCri(s), hoy), h = [], x;
    function txt(v) { return v === null || v === undefined ? "" : String(v).replace(".", ","); }
    if (!borrador || !borrador.cri || borrador.clave !== location.hash) borrador = { clave: location.hash, cri: { kc0: txt(c.kc && c.kc[0]), kc1: txt(c.kc && c.kc[1]), kc2: txt(c.kc && c.kc[2]), taw: txt(c.taw), zr: txt(c.zr), p: txt(c.p), m: "" } };
    borrador.para = p; borrador.i = r.i; x = borrador.cri;
    var deApp = { taw: d ? num(d.suelos[S.sueloDe(s.suelo)].agua_disponible_mm_por_m, 0) : "", zr: num(a.Zr_m, 2), p: num(a.p, 2) };
    h.push(volver(b + r.i, p.nombre) + "<h1>" + t("ce_criterio") + '</h1><p class="suave">' + nombreSector(p, r.i) + "</p><p>" + t("cri_ay") + "</p>");
    h.push("<section><h2>" + t("cri_kc") + "</h2>" + (anual ? '<div class="tres">' + [a.Kc_ini, a.Kc_mid, a.Kc_end].map(function (v, j) { return campoCri("kc" + j, t("cri_kc" + j), x["kc" + j], num(v, 2)); }).join("") + '</div><p class="suave peq">' + t("cri_app", { v: [a.Kc_ini, a.Kc_mid, a.Kc_end].map(function (v) { return num(v, 2); }).join(" / ") }) + " " + t("cri_kc_ay") + "</p>" :
      "<p>" + t(s.kc ? "cri_kc_tuyo" : "cri_kc_mes") + '</p><a class="boton" href="' + b + "kc/" + r.i + '">' + t("ce_kc") + "</a>") + "</section>");
    h.push("<section><h2>" + t("cri_suelo") + "</h2>" + CAMPOS_CRI.map(function (q) { var k = q[0]; return campoCri(k, t("cri_" + k), x[k], deApp[k]) + '<p class="suave peq">' + (deApp[k] ? t("cri_app", { v: deApp[k] + q[2].replace(" ", "\u00a0") }) + " " : "") + t("cri_" + k + (k === "zr" && anual ? "_an" : "_ay")) + "</p>"; }).join("") + '<p class="peq">' + t("cri_lluvia") + "</p></section>");
    h.push('<section><label class="campo" for="cri_m">' + t("cri_m") + '<input id="cri_m" data-f="cri" data-k="cri_m" data-c="m" maxlength="140" autocomplete="off" value="' + esc(x.m) + '"></label><p class="suave peq">' + t("cri_m_ay") + "</p></section>");
    h.push('<section><h2>' + t("cri_ve") + '</h2><div id="cri_ve" aria-live="polite"></div></section>');
    h.push('<p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-a="cri_ok">' + t("guardar") + "</button>" + (S.hayCri(c) ? '<button type="button" class="boton" data-a="cri_app">' + t("cri_quita") + "</button>" : ""));
    if (s.cri) h.push("<section><h2>" + t("cri_antes") + '</h2><ul class="cambios-c">' + s.cri.slice().reverse().map(function (y) { return "<li><strong>" + fechaLarga(y.f) + "</strong><span>" + criValores(y) + "</span>" + (y.m ? '<span class="suave">' + esc(y.m) + "</span>" : "") + "</li>"; }).join("") + '</ul><p class="suave peq">' + t("cri_antes_ay") + "</p></section>");
    h.push('<p class="suave peq">' + t("cri_otros") + "</p>");
    app.innerHTML = h.join(""); pintaCri();
  }
  // Lo escrito: { x: entrada para S.conCri, mal: clave del primer campo que no vale }
  function leerCri() {
    var b = borrador.cri, x = { f: hoyMadrid(), m: b.m.trim(), kc: [null, null, null] }, mal = "";
    function pon(k, r) {
      var s = b[k].trim(), v = /^\d*[.,]?\d+$/.test(s) ? +s.replace(",", ".") : NaN;
      if (!s) return null;
      if (v >= S.CRI[r][0] && v <= S.CRI[r][1]) return v;
      mal = mal || r; return null;
    }
    [0, 1, 2].forEach(function (j) { x.kc[j] = pon("kc" + j, "kc"); });
    CAMPOS_CRI.forEach(function (q) { var v = pon(q[0], q[0]); if (v) x[q[0]] = v; });
    return { x: x, mal: mal };
  }
  function pintaCri() {
    var p = borrador.para, s = p.sectores[borrador.i], l = leerCri(), y = Object.assign({}, s, { cri: S.conCri(s, l.x) }), a = planDe(p, S.sinCri(s)), b = planDe(p, y), e = $("cri_ve"), dif;
    $("falta").textContent = l.mal ? malCri(l.mal) : "";
    if (a.bruta === undefined || b.bruta === undefined) { e.innerHTML = "<p>" + t("cri_sin") + " " + titular(b) + ".</p>"; return; }
    function riego(x) { return x.estado === "riega" ? (x.n > 1 ? x.n + " × " : "") + horas(x.minutos) : "–"; }
    dif = a.bruta >= S.MM_MINIMO ? Math.round((b.bruta / a.bruta - 1) * 100) : null;
    e.innerHTML = tablaMt(["", t("cri_de_app"), t("cri_tuyo")], [[t("cri_l_etc"), num(a.etc, 1), num(b.etc, 1)], [t("cri_l_riego"), num(a.bruta, 1), num(b.bruta, 1)], [t(b.regado ? "cri_falta" : "cri_riegos"), riego(a), riego(b)], [t(C.ANUALES[s.cultivo] ? "pa_facil_l" : "pa_facil") + " (mm)", num(a.raw, 0), num(b.raw, 0)]]) +
      "<p><strong>" + (Math.abs(b.bruta - a.bruta) < .05 ? t("cri_igual") : t(b.bruta > a.bruta ? "cri_mas" : "cri_menos", { v: lm2(Math.abs(b.bruta - a.bruta)), p: (dif ? " (" + (dif > 0 ? "+" : "−") + Math.abs(dif) + "\u00a0%)" : "") })) + "</strong></p>" + ((y.cri || []).some(function (x) { return x.kc; }) ? '<p class="suave peq">' + t("cri_hoy") + "</p>" : "") + (s.kc || s.ef ? '<p class="suave peq">' + t("cri_ef") + "</p>" : "");
  }
  function malCri(k) { var d = k === "taw" ? 0 : 2; return t("cri_mal", { k: t(k === "kc" ? "cri_kc" : "cri_" + k), a: num(S.CRI[k][0], d), b: num(S.CRI[k][1], d) }); }
  function guardaCri(x, k) {
    var p = borrador.para, i = borrador.i, s = p.sectores[i], l = S.conCri(s, x);
    if (l.length) s.cri = l; else delete s.cri;
    var ok = guardar(); borrador = null; ir("#/p/" + p.id + "/" + i, true); aviso = t(ok ? k : "no_guarda"); pintar();
  }

  function verFichas() {
    var n = C.GRUPOS.reduce(function (l, g) { return l.concat(g[1]); }, []);
    app.innerHTML = volver("#/mas", t("b_mas")) + "<h1>" + t("fl_t") + '</h1><p class="suave">' + t("fl_ay", { n: n.length }) + "</p>" + C.GRUPOS.map(function (g) {
      return '<section class="enlaces"><h2>' + t("cu_" + g[0]) + "</h2>" + g[1].map(function (k) { return '<a href="#/ficha/' + k + '">' + T[lang].cultivos[k] + "</a>"; }).join("") + "</section>";
    }).join("") + "<section>" + etiquetas() + "</section>";
  }
  function tablaMt(cab, filas) { return '<table class="mt"><thead><tr>' + cab.map(function (c) { return '<th scope="col">' + c + "</th>"; }).join("") + "</tr></thead><tbody>" + filas.map(function (f) { return "<tr" + (f.hoy ? ' class="es-hoy"' : "") + '><th scope="row">' + f[0] + "</th>" + f.slice(1).map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table>"; }
  function verFicha(r) {
    var f = FI.ficha(r.c), nombre = T[lang].cultivos[r.c], m = nombresMes(true), hoy = +hoyMadrid().slice(5, 7) - 1, h = [], kc = FI.kcDe({ cultivo: r.c }), fase = T[lang].fases, v = function (x) { return num(x, 2); };
    h.push((r.p ? volver("#/p/" + r.p.id + "/tecnico/" + r.i, t("ce_tecnico")) : volver("#/fichas", t("fl_t"))) + "<h1>" + nombre + '</h1><p class="suave">' + t(f.anual || f.jardin || f.todo ? "fi_sub" : "fi_sub_adulto") + "</p>");
    h.push('<p class="aviso peq"><strong>' + t("fi_campo") + "</strong> " + t(kc.x) + "</p>");
    var k = "<section><h2>" + t(f.mes ? "fi_meses" : f.fases ? "fi_fases" : "fi_kc") + "</h2><p>" + etq(f.kc.et) + "</p>";
    if (f.mes) k += tablaMt([t("kc_mes"), t("kc_usa")].concat(f.otros.map(function (x) { return t("vk_n_" + x[0]); })), f.mes.map(function (x, i) { var l = [m[i], v(x)].concat(f.otros.map(function (y) { return v(y[1][i]); })); l.hoy = i === hoy; return l; })) + (r.c === "olivo" ? '<p class="suave peq">' + t("fi_olivo") + "</p>" : "");
    else if (f.fases) {
      k += tablaMt([t("fi_fase"), "Kc", t("fi_dias")], [[fase.inicial, v(f.kc3[0])], [fase.desarrollo, t("fi_de_a", { a: v(f.kc3[0]), b: v(f.kc3[1]) })], [fase.media, v(f.kc3[1])], [fase.final, t("fi_de_a", { a: v(f.kc3[1]), b: v(f.kc3[2]) })]].map(function (x, i) { return x.concat(f.fases.dias[i]); })) +
        '<p class="peq">' + (f.fases.inicio ? t("fi_empieza", { f: fecha("2027-" + f.fases.inicio, true) }) : t("fi_siembra")) + (f.fases.fuera !== null ? " " + t("fi_fuera", { k: v(f.fases.fuera) }) : "") + "</p>" +
        '<p class="peq">' + etq(f.fila.et) + " " + t(r.c === "ajo" ? "fi_fila_ajo" : f.fila.z ? "fi_fila" : "fi_fila_sin", { m: mesesDe(f.fila.m), z: f.fila.z && T[lang].fi_clima[f.fila.z] }) + "</p>";
      if (f.otros.length) k += "<h3>" + t("fi_otros") + "</h3>" + tablaMt([t("kc_mes")].concat(f.otros.map(function (x) { return t("vk_n_" + x[0]); })), m.map(function (x, i) { var l = [x].concat(f.otros.map(function (y) { return v(y[1][i]); })); l.hoy = i === hoy; return l; })) + '<p class="suave peq">' + t("fi_otros_ay") + "</p>";
      if (f.epocas && f.epocas.length) k += "<h3>" + t("fi_epocas") + "</h3>" + tablaMt([t("fi_mes_s")].concat([1, 2, 3, 4].map(function (x) { return t("fi_f" + x); })), f.epocas.map(function (e) { return [mesesDe(e.m)].concat(e.f); })) + '<p class="suave peq">' + t("fi_epocas_ay") + "</p>";
    } else if (f.jardin) {
      var de = C.jardinDe(r.c);
      k += '<p class="peq">' + t("fi_jardin", { k: v(f.todo) }) + "</p>" + '<ul class="cuentas">' + ["a", "d", "m"].map(function (x) { return "<li><span>" + t("fi_j_" + x) + "</span><span>" + f.jardin[x].map(function (y, i) { return i === de[x] ? "<strong>" + v(y) + "</strong>" : v(y); }).join(" · ") + "</span></li>"; }).join("") + "</ul>";
    } else k += '<p class="peq">' + t(f.ojo.indexOf("cesped") > -1 ? "fi_todo_c" : "fi_todo", { k: v(f.todo), a: v(f.kc3[0]), b: v(f.kc3[1]), c: v(f.kc3[2]) }) + "</p>";
    h.push(k + "</section>");
    if (f.copas) h.push("<section><h2>" + t("fi_copa") + "</h2>" + tablaMt([t("fi_cubre"), t(r.c === "olivo" ? "fi_kc_verano" : f.mes ? "fi_kc_alto" : "fi_kc_pleno")], f.copas.map(function (c) { return [c[0] + "\u00a0%", v(c[1])]; })) + '<p class="peq">' + etq(f.copa.et) + " " + t("fi_c_" + f.copa.m, { r: f.copa.ref }) + "</p></section>");
    var l = [param(t("pa_raiz"), v(f.raiz.v) + "\u00a0m", f.raiz.de ? t("fi_de_" + f.raiz.de) : t("fi_t22_de", { a: v(f.raiz.v), b: v(f.raiz.max) }), f.raiz.et)];
    if (f.anual) l.push(param(t("fi_raiz_s"), v(.15) + "\u00a0m", t("fi_anexo"), "g"));
    l.push(param(t("pa_p"), v(f.p.v), t(f.p.de ? "fi_de_" + f.p.de : "fi_t22p"), f.p.et));
    if (f.rdc) Object.keys(f.rdc).forEach(function (x) { l.push(param(t("fi_recorte") + (x === "si" ? "" : ": " + t("rd_" + x).toLowerCase()), f.rdc[x].map(function (y) { return Math.round(y[2] * 100) + "\u00a0%"; }).join(" / "), f.rdc[x].map(function (y) { return t("rd_epoca", { a: fecha("2027-" + y[0], true), b: fecha("2027-" + y[1], true), p: Math.round(y[2] * 100) }); }).join(" ") + " " + t("fi_apagado"), "r")); });
    h.push("<section><h2>" + t("fi_resto") + '</h2><ul class="params">' + l.join("") + "</ul>" + etiquetas() + "</section>");
    if (f.ojo.length) h.push("<section><h2>" + t("fi_ojo") + '</h2><ul class="peq ojos">' + f.ojo.map(function (x) { return "<li>" + t("oj_" + x, { k: x === "cesped" ? v(r.c === "cesped" ? .85 : .95) : "" }) + "</li>"; }).join("") + "</ul></section>");
    h.push('<section class="enlaces"><h2>' + t("fi_fuentes") + "</h2>" + f.fuentes.map(function (x) { return '<a href="' + esc(FI.FUENTES[x]) + '" rel="noopener">' + T[lang].fi_fuente[x] + "</a>"; }).join("") + "</section>");
    app.innerHTML = h.join("");
  }

  // ------------------------------------------------------------ situar la parcela
  var leaflet = null;
  function cargarLeaflet() {
    if (leaflet) return leaflet;
    leaflet = new Promise(function (ok, mal) {
      var c = document.createElement("link"); c.rel = "stylesheet"; c.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      c.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="; c.crossOrigin = ""; document.head.appendChild(c);
      var s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      s.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="; s.crossOrigin = "";
      s.onload = ok; s.onerror = function () { leaflet = null; mal(); }; document.head.appendChild(s);
    });
    return leaflet;
  }

  function cultivosHTML(act) {
    return C.GRUPOS.map(function (g) {
      return '<details class="grupo-cu"' + (g[1].indexOf(act) >= 0 ? " open" : "") + "><summary>" + t("cu_" + g[0]) + '</summary><div><div class="dos" role="group" aria-label="' + t("cu_" + g[0]) + '">' + g[1].map(function (c) {
        return '<button type="button" class="op" data-a="cultivo" data-c="' + c + '" data-k="c' + c + '" aria-pressed="' + (c === act) + '">' + T[lang].cultivos[c] + "</button>";
      }).join("") + "</div></div></details>";
    }).join("");
  }
  function campo(id, et, extra) { return '<label class="campo" for="' + id + '">' + et + '<input id="' + id + '" autocomplete="off" ' + (extra || "") + "></label>"; }

  function rutaFinca(n) { return "#/finca" + (n ? "/" + encodeURIComponent(n) : ""); }
  // Que parcelas forman una finca: una nueva, o ampliar, partir o cambiar de nombre la que ya hay
  function formFinca(r) {
    var f = r.finca, dos = parcelas.length === 2;
    app.innerHTML = volver("#/", t("mis")) + "<h1>" + (f ? esc(f) : t("fi_juntar")) + "</h1><p>" + t("fi_ay") + "</p>" +
      campo("fi_nombre", t("fi_nombre"), 'maxlength="40" value="' + esc(f) + '"') +
      '<fieldset class="marcar"><legend>' + t("fi_cuales") + "</legend>" + parcelas.map(function (p) {
        return '<label><input type="checkbox" name="fi_p" value="' + p.id + '"' + ((f ? p.finca === f : dos) ? " checked" : "") + ">" + dibujo(p, 44, 44) + "<span><strong>" + esc(p.nombre) + "</strong><span>" +
          [superficie(p), p.finca && p.finca !== f ? t("fi_esta", { f: esc(p.finca) }) : ""].filter(Boolean).join(" · ") + "</span></span></label>";
      }).join("") + '</fieldset><p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-a="finca_ok">' + t("guardar") + "</button>";
  }
  /* En la ficha de la parcela: suelta, de una finca que ya hay, junto a otra parcela suelta (las dos forman una finca) o de una finca nueva.
   * borrador.fi = "" | "f:" + finca | "p:" + parcela | "+" */
  function fincaHTML(b) {
    var otras = parcelas.filter(function (p) { return p.id !== b.id; }), g = S.fincas(otras), fi;
    if (borrador.fi === undefined) borrador.fi = !b.finca ? "" : g.some(function (x) { return x.nombre === b.finca; }) ? "f:" + b.finca : "+";
    if (!otras.length && !b.finca) return "";
    fi = borrador.fi;
    function op(v, n) { return '<option value="' + esc(v) + '"' + (v === fi ? " selected" : "") + ">" + n + "</option>"; }
    return '<label class="campo" for="fi_que">' + t("fi_que") + '<select id="fi_que">' + op("", t("fi_suelta")) + g.map(function (x) {
      return x.nombre ? op("f:" + x.nombre, t("fi_de", { f: esc(x.nombre) })) : x.parcelas.map(function (p) { return op("p:" + p.id, t("fi_con", { p: esc(p.nombre) })); }).join("");
    }).join("") + op("+", t("fi_nueva")) + "</select></label>" +
      (/^[p+]/.test(fi) ? campo("finca", t("fi_nombre"), 'maxlength="40" value="' + esc(b.finca || "") + '"') : "");
  }
  function formParcela(r) {
    if (!borrador || !borrador.parcela || (r.p ? borrador.parcela.id !== r.p.id : !borrador.nueva)) {
      borrador = r.p ? { parcela: Object.assign({}, r.p) } : { nueva: true, cultivo: "citricos", parcela: { id: Date.now().toString(36), nombre: "", lat: null, lon: null, sigpac: null, sectores: [] } };
    }
    var b = borrador.parcela, nueva = !!borrador.nueva;
    app.innerHTML = volver(nueva ? "#/" : "#/p/" + b.id, nueva ? t("mis") : r.p.nombre) + "<h1>" + t(nueva ? "nueva" : "editar_t") + "</h1>" +
      campo("nombre", t("nombre"), 'maxlength="40" placeholder="' + t("nombre_ej") + '" value="' + esc(b.nombre) + '"') +
      '<div id="fi_caja">' + fincaHTML(b) + "</div>" +
      "<section><h2>" + t("donde") + '</h2><p class="suave peq">' + t("mapa_ayuda") + '</p><div id="mapa" role="application" aria-label="' + t("mapa_aria") + '"></div><p id="lugar" class="peq" aria-live="polite"></p>' +
      '<button type="button" class="boton" data-a="gps">' + t("ubicacion") + '</button><button type="button" class="boton plano" id="b_sig" data-a="sigpunto" hidden>' + t("sig_buscar") + "</button>" +
      "<details><summary>" + t("sig_codigo") + '</summary><div><label class="campo" for="s_prov">' + t("provincia") + '<select id="s_prov"><option value=""></option>' +
      PROV.map(function (x) { return '<option value="' + x.codigo + '">' + x.nombre + "</option>"; }).join("") + '</select></label><label class="campo" for="s_mun">' + t("municipio") + '<select id="s_mun" disabled></select></label><div class="tres">' +
      campo("s_pol", t("poligono"), 'inputmode="numeric"') + campo("s_par", t("parcela"), 'inputmode="numeric"') + campo("s_rec", t("recinto"), 'inputmode="numeric" value="1"') +
      '</div><button type="button" class="boton" data-a="sigcodigo">' + t("buscar") + "</button></div></details>" +
      "<details><summary>" + t("coords") + '</summary><div><div class="dos">' + campo("lat", t("lat"), 'inputmode="text" placeholder="39.55"') + campo("lon", t("lon"), 'inputmode="text" placeholder="2.73"') +
      '</div><button type="button" class="boton" data-a="coords">' + t("ir") + "</button></div></details></section>" +
      (nueva ? "<section><h2>" + t("cultivas") + '</h2><button type="button" class="boton" data-a="parcela_ok" data-arboles>' + t("ar_nuevo") + '</button><p class="suave peq">' + t("ar_nuevo_ay") + "</p>" + cultivosHTML(borrador.cultivo) + "</section>" : "") +
      '<p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-a="parcela_ok">' + t(nueva ? "siguiente" : "guardar") + "</button>" +
      (nueva ? "" : '<button type="button" class="boton plano rojo" data-a="borrar" data-k="borrar">' + t("borrar") + "</button>");
    lugar();
    var caja = $("mapa");
    cargarLeaflet().then(function () { if (caja.isConnected && !mapa) hacerMapa(caja); })
      .catch(function () { if (caja.isConnected) { caja.hidden = true; lugar(t("mapa_no")); } });
  }

  // Mapa y foto aerea, con su selector; `cual` es la que se ve al abrir
  function capas(cual) {
    var L = window.L, bases = {};
    var osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 21, maxNativeZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' });
    var foto = L.tileLayer("https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}",
      { maxZoom: 21, maxNativeZoom: 19, attribution: "PNOA &copy; IGN, CC BY 4.0" });
    (cual === "foto" ? foto : osm).addTo(mapa);
    bases[t("callejero")] = osm; bases[t("foto")] = foto;
    L.control.layers(bases, null, { collapsed: cual === "foto" }).addTo(mapa);
  }
  var marca = null, contorno = null;
  function hacerMapa(caja) {
    var L = window.L, b = borrador.parcela;
    marca = null; contorno = null;
    mapa = L.map(caja);
    if (b.lat !== null) mapa.setView([b.lat, b.lon], 16);
    else if (regiones()) mapa.fitBounds(regiones().reduce(function (l, r) { return l.concat([[r.bbox.sur, r.bbox.oeste], [r.bbox.norte, r.bbox.este]]); }, []));
    else mapa.setView([40, -3.7], 5);
    capas("mapa");
    mapa.on("click", function (e) { situar(e.latlng.lat, e.latlng.lng, null, null, true); });
    if (b.lat !== null) ponerMarca();
    if (b.sigpac && b.sigpac.contorno) { ponerContorno(b.sigpac.contorno); zonasEnMapa(b).addTo(contorno); }
  }
  function ponerContorno(c) {
    contorno = window.L.featureGroup([window.L.polygon(c, { color: "#0b5c8a", weight: 3, fillOpacity: .2, interactive: false })]).addTo(mapa);
    mapa.fitBounds(contorno.getBounds(), { maxZoom: 18, animate: false });
  }
  function ponerMarca() {
    if (!mapa) return;
    var L = window.L, b = borrador.parcela;
    if (marca) marca.setLatLng([b.lat, b.lon]);
    else marca = L.circleMarker([b.lat, b.lon], { radius: 9, weight: 3, color: "#fff", fillColor: "#0b5c8a", fillOpacity: 1, interactive: false }).addTo(mapa);
  }
  function lugar(txt) {
    var el = $("lugar"), b = borrador && borrador.parcela; if (!el || !b) return;
    el.textContent = txt || (b.sigpac ? t("sig_ok", { r: b.sigpac.ref, h: fmt(b.sigpac.ha, 2), u: T[lang].usos[b.sigpac.uso] || b.sigpac.uso }) : b.lat !== null ? fmt(b.lat, 4) + " · " + fmt(b.lon, 4) : "");
    if ($("b_sig")) $("b_sig").hidden = b.lat === null || !!b.sigpac;
  }
  function situar(lat, lon, sigpac, poligono, sinMover) {
    if (regiones() ? !regionDe({ lat: lat, lon: lon }) : !S.enEspana(lat, lon)) { lugar(t(poligono ? "sig_fuera" : "fuera_zona")); return false; }
    var b = borrador.parcela;
    b.lat = Math.round(lat * 1e5) / 1e5; b.lon = Math.round(lon * 1e5) / 1e5; b.sigpac = sigpac || null;
    $("falta").textContent = "";
    ponerMarca(); lugar(); if (borrador.co) previo();
    if (mapa) {
      if (contorno) { mapa.removeLayer(contorno); contorno = null; }
      if (poligono) ponerContorno(poligono);
      else if (!sinMover) mapa.setView([b.lat, b.lon], 16);
    }
    return true;
  }

  // Un recinto de SIGPAC, por punto o por codigo; null si ahi no hay ninguno
  function pedirRecinto(camino) {
    return fetch(SIG + "servicioconsultassigpac/query/" + camino + ".json", { credentials: "omit", referrerPolicy: "no-referrer" })
      .then(function (x) { if (!x.ok) throw new Error(x.status); return x.json(); })
      .then(function (l) {
        var r = Array.isArray(l) ? l[0] : null, w = r && S.wkt(r.wkt);
        if (!w) return null;
        var ref = [r.provincia, r.municipio, r.agregado, r.zona, r.poligono, r.parcela, r.recinto].map(function (n) { return parseInt(n, 10) || 0; }).join(":");
        return { lat: w.lat, lon: w.lon, poligono: w.contorno, sigpac: { ref: ref, ha: +r.superficie || 0, uso: String(r.uso_sigpac || ""), contorno: S.contorno(w.contorno) } };
      });
  }
  function sigpac(camino, punto) {
    var b = borrador.parcela;
    lugar(t("sig_buscando"));
    pedirRecinto(camino).then(function (r) {
      if (!borrador || borrador.parcela !== b || !$("lugar")) return;
      if (punto && (punto[0] !== b.lat || punto[1] !== b.lon)) return;   // mientras tanto se ha tocado otro punto
      if (!r) { lugar(t("sig_nada")); return; }
      situar(punto ? punto[0] : r.lat, punto ? punto[1] : r.lon, r.sigpac, r.poligono);
    }).catch(function () { if (borrador && borrador.parcela === b) lugar(t("sig_error")); });
  }
  function municipios(prov) {
    var sel = $("s_mun"); sel.innerHTML = ""; sel.disabled = true;
    if (!prov) return;
    fetch(SIG + "codigossigpac/municipio" + prov + ".json", { credentials: "omit", referrerPolicy: "no-referrer" })
      .then(function (x) { if (!x.ok) throw new Error(x.status); return x.json(); })
      .then(function (l) {
        if (!sel.isConnected || $("s_prov").value !== prov) return;
        l.codigos.forEach(function (c) { var o = document.createElement("option"); o.value = parseInt(c.codigo, 10); o.textContent = c.descripcion; sel.appendChild(o); });
        sel.disabled = false;
      }).catch(function () { if (sel.isConnected) lugar(t("sig_error")); });
  }

  // ------------------------------------------------------------ zonas: dividir la parcela con el dedo
  // La parcela y sus zonas sobre la foto aerea, solo para mirar: aqui tocar el mapa no cambia nada
  function zonasEnMapa(p, nombres) {
    var L = window.L, g = L.featureGroup();
    zonasDe(p).forEach(function (z) {
      var i = indiceDe(p, z.s), k = nombres && i >= 0 ? situacion(p, p.sectores[i]).k : "";      // editando no hay colores: el dia no importa
      L.polygon(Z.anillos(z), { className: k && "e-" + k, color: "#fff", weight: 2.5, fillColor: i < 0 ? "#43585e" : "#0b5c8a", fillOpacity: k ? .5 : .3, interactive: false }).addTo(g);
      if (k) L.marker(S.interior(z.c, z.h), { interactive: false, keyboard: false, icon: L.divIcon({ className: "num-z num-s e-" + k, iconSize: [28, 28], html: String(i + 1) }) }).addTo(g);
    });
    return g;
  }
  // Dentro del mapa: que es cada numero, en corto (superficie y riego van en la lista de debajo). Se puede plegar si tapa algo
  function leyendaMapa(p) {
    var L = window.L, c = L.control({ position: "bottomleft" });
    c.onAdd = function () {
      var d = L.DomUtil.create("details", "leyenda-m"); d.open = true;
      d.innerHTML = "<summary>" + t("z_leyenda") + "</summary><ul>" + p.sectores.map(function (s, i) {
        return m2Sector(p, s.id) ? '<li><i class="e-' + situacion(p, s).k + '">' + (i + 1) + "</i>" + nombreSector(p, i) + "</li>" : "";
      }).join("") + (m2Libre(p) ? "<li><i></i>" + t("z_libre") + "</li>" : "") +
        cuentaArboles(p).map(function (x) { return '<li><i class="fruto-l">' + frutoSVG(x[0], 18) + "</i>" + T[lang].ar_k[x[0]] + " (" + x[1] + ")</li>"; }).join("") + "</ul>";
      L.DomEvent.disableClickPropagation(d); L.DomEvent.disableScrollPropagation(d);
      return d;
    };
    return c;
  }
  function verMapa(r) {
    var p = r.p, c = contornoDe(p);
    app.innerHTML = volver(vuelta(p), p.nombre) + "<h1>" + t("ver_mapa") + '</h1><div id="mapa" class="alto" role="application" aria-label="' + esc(p.nombre) + '"></div><p id="z_aviso" class="ojo-t" role="status"></p>' +
      '<p class="suave">' + [superficie(p), zonasDe(p).length ? t("z_cuantas", { n: zonasDe(p).length }) : t("z_una")].filter(Boolean).join(" · ") + "</p>" + (zonasDe(p).length || hayArboles(p) ? listaEstados(p) : "") + '<a class="boton" href="#/p/' + p.id + '/zonas">' + t(zonasDe(p).length ? "z_cambiar" : "z_dividir") + "</a>";
    var caja = $("mapa");
    cargarLeaflet().then(function () {
      if (!caja.isConnected || mapa) return;
      var L = window.L;
      mapa = L.map(caja, { zoomSnap: .25, maxZoom: 21 });
      var ley = (zonasDe(p).length || hayArboles(p)) && leyendaMapa(p).addTo(mapa).getContainer(), lim = L.latLngBounds(c), an = ley ? ley.offsetWidth + 14 : 18, al = ley ? ley.offsetHeight + 32 : 18;
      // la parcela, al lado de la leyenda o encima: donde salga mas grande
      var lado = !ley || mapa.getBoundsZoom(lim, false, L.point(an + 12, 36)) >= mapa.getBoundsZoom(lim, false, L.point(36, al + 18));
      mapa.fitBounds(lim, { paddingTopLeft: [lado ? an : 18, 18], paddingBottomRight: [lado && ley ? 12 : 18, lado ? 18 : al], animate: false });
      capas("foto");
      L.polygon(c, { color: "#fff", weight: 3, fill: false, interactive: false }).addTo(mapa);
      zonasEnMapa(p, true).addTo(mapa);
      // sin numero y mas pequenos que en «Arboles sueltos»: aqui se ve la parcela entera
      arbolesDe(p).l.forEach(function (a) {
        L.marker([a.lat, a.lon], { title: nombreArbol(a), alt: nombreArbol(a), zIndexOffset: -500, icon: L.divIcon({ className: "marca-ar", iconSize: [26, 26], html: frutoSVG(a.k, 17) }) }).on("click", function () { location.hash = "#/p/" + p.id + "/arboles/" + a.n; }).addTo(mapa);
      });
    }).catch(function () { if (caja.isConnected) { caja.hidden = true; $("z_aviso").textContent = t("z_sin_foto"); } });
  }

  /* borrador.zonas = [{ c: contorno, h: huecos, v: valor }], con v = "" (sin cultivo), "s:" + sector que ya existe, "n:" + cultivo nuevo (uno para todas sus zonas)
   * u "o:" + cultivo que ya esta pero se riega aparte (uno por zona).
   * Nada cambia en la parcela hasta «Guardar». */
  var capaZ = null, capaP = null;
  function formZonas(r) {
    var p = r.p, c = contornoDe(p);
    if (!borrador || !borrador.zonas || borrador.para !== p) {
      var z = zonasDe(p);
      borrador = { para: p, atras: [], zonas: z.length ? z.map(function (x) { return { c: x.c, h: x.h, v: x.s ? "s:" + x.s : "" }; }) : [{ c: c, v: "s:" + p.sectores[0].id }] };
    }
    app.innerHTML = volver(vuelta(p), p.nombre) + "<h1>" + t("z_dividir") + "</h1>" + '<div id="z_util"></div><div id="mapa" class="alto" role="application" aria-label="' + t("z_dividir") + '"></div><p id="z_aviso" class="ojo-t" role="status"></p>' +
      (p.sigpac ? '<button type="button" class="boton" data-a="z_sigpac">' + t("z_sigpac") + "</button>" : "") + '<div id="z_lista"></div>';
    capaZ = capaP = null; modoZonas("mover"); listaZonas();
    var caja = $("mapa");
    cargarLeaflet().then(function () { if (caja.isConnected && !mapa) mapaZonas(caja, c); })
      .catch(function () { if (caja.isConnected) { caja.hidden = $("z_util").hidden = true; $("z_aviso").textContent = t("z_sin_mapa"); } });
  }
  function listaZonas() {
    var b = borrador, p = b.para, l = b.zonas, tiene = {}, otro = {}, pares = b.pares = vecinas(l);
    p.sectores.forEach(function (s) { if (!s.varios) tiene[s.cultivo] = otro[s.cultivo] = 1; });      // los que ya hay no salen como nuevos: asi no se duplican sin querer
    l.forEach(function (z) { if (/^[no]:/.test(z.v)) otro[z.v.slice(2)] = 1; });
    $("z_lista").innerHTML = "<section><h2>" + t(l.length > 1 ? "z_que" : "z_una") + "</h2>" + (l.length < 2 ? "" : l.map(function (z, i) {
      function op(v, n) { return '<option value="' + v + '"' + (v === z.v ? " selected" : "") + ">" + n + "</option>"; }
      return '<label class="campo" for="z_' + i + '">' + t("z_n", { n: i + 1 }) + " · " + m2(Z.m2(z)) + '<select id="z_' + i + '" data-z="' + i + '">' + op("", t("z_libre")) + '<optgroup label="' + t("z_tuyos") + '">' + p.sectores.map(function (s, j) { return op("s:" + s.id, nombreSector(p, j)); }).join("") + "</optgroup>" + op(valorVarios(p, l, i), t("va_zona")) +
        '<optgroup label="' + t("z_nuevo") + '">' + C.GRUPOS.reduce(function (n, g) { return n.concat(g[1]); }, []).filter(function (c) { return !tiene[c]; }).map(function (c) { return op("n:" + c, T[lang].cultivos[c]); }).join("") +
        '</optgroup><optgroup label="' + t("z_aparte") + '">' + Object.keys(otro).map(function (c) { return op("o:" + c, t("z_otro", { c: T[lang].cultivos[c] })); }).join("") + "</optgroup></select></label>" + pares.map(function (x, k) { return x.j === i ? parHTML(x, k, l) : ""; }).join("");
    }).join("") + '<p class="suave peq">' + t("z_nota") + "</p>") + "</section>" +
      '<button type="button" class="boton lleno" data-a="z_ok">' + t("guardar") + "</button>" +
      (b.atras.length ? '<button type="button" class="boton plano" data-a="z_deshacer">' + t("z_deshacer") + "</button>" : "") +
      (l.length > 1 ? '<button type="button" class="boton plano rojo" data-a="z_quitar">' + t("z_quitar") + "</button>" : "");
  }
  /* «Varios» en el desplegable. "v:" + sector: ese sector pasa a «Varios» y guarda lo apuntado; se elige si la zona es la unica de ese sector.
   * "v:" solo: un sector nuevo, uno para todas sus zonas */
  function valorVarios(p, l, i) {
    var v = l[i].v, id = v.slice(2), s = v.charAt(0) === "s" && p.sectores[indiceDe(p, id)];
    return v.charAt(0) === "v" ? v : s && !s.varios && l.filter(function (z) { return z.v === v; }).length === 1 ? "v:" + id : "v:";
  }
  function esVarios(p, v) { return v.charAt(0) === "v" || (v.charAt(0) === "s" && !!(p.sectores[indiceDe(p, v.slice(2))] || {}).varios); }
  // Dos zonas vecinas con lo mismo: se riegan juntas aunque el dibujo las separe. Se pueden unir o hacer de una otro sector
  function parHTML(x, k, l) {
    var v = l[x.i].v, n = { a: x.i + 1, b: x.j + 1 }, une = l.length > 2 || /^s:|^v:./.test(v), va = esVarios(borrador.para, v);      // la parcela entera no puede quedar sin cultivo ni con uno sin guardar
    if (!une && !v) return "";
    return '<div class="aviso peq junta"><p>' + t(va ? "va_juntas" : v ? "z_juntas" : "z_juntas_no", n) + "</p>" + (une ? '<button type="button" class="boton" data-a="z_unir" data-i="' + k + '">' + t("z_unir", n) + "</button>" : "") +
      (v && !va ? '<button type="button" class="boton plano" data-a="z_aparte" data-i="' + k + '">' + t("z_separar", { n: menor(x, l) + 1 }) + "</button>" : "") + "</div>";
  }
  function menor(x, l) { return Z.m2(l[x.i]) < Z.m2(l[x.j]) ? x.i : x.j; }
  function pintarZonas() {
    if (!mapa || !capaZ) return;
    var L = window.L; capaZ.clearLayers();
    borrador.zonas.forEach(function (z, i) {
      L.polygon(Z.anillos(z), { color: "#fff", weight: 2.5, fillColor: z.v ? "#0b5c8a" : "#43585e", fillOpacity: .35, interactive: false }).addTo(capaZ);
      if (borrador.zonas.length > 1) L.marker(S.interior(z.c, z.h), { interactive: false, keyboard: false, icon: L.divIcon({ className: "num-z", html: String(i + 1), iconSize: [28, 28] }) }).addTo(capaZ);
    });
  }
  // Por defecto los dedos mueven el mapa. Cortar y marcar puntos se eligen, y al acabar se vuelve a mover
  function modoZonas(m) {
    var b = borrador, corta = m === "cortar", libre = m === "mover";
    b.modo = m; b.puntos = [];
    function boton(k, clase, no) { return '<button type="button" class="op' + clase + '" data-a="' + k + '"' + (no ? " disabled" : "") + ">" + t(k) + "</button>"; }
    $("z_util").innerHTML = "<p>" + t("z_ay_" + m) + '</p><div class="dos">' + (libre ? boton("z_cortar", "") + boton("z_puntos", "") :
      (corta ? "" : boton("z_cerrar", " lleno", true) + boton("z_punto_menos", "", true)) + boton("z_cancelar", "")) + "</div>";
    $("z_aviso").textContent = "";
    if (!mapa || !capaZ) return;
    ["dragging", "touchZoom", "scrollWheelZoom", "boxZoom"].forEach(function (k) { if (mapa[k]) mapa[k][corta ? "disable" : "enable"](); });
    mapa.doubleClickZoom[libre ? "enable" : "disable"]();
    mapa.getContainer().style.touchAction = "none";
    mapa.getContainer().style.cursor = libre ? "" : "crosshair";
    pintarPuntos();
  }
  function pintarPuntos() {
    var L = window.L, l = borrador.puntos, est = { color: "#ffd34d", weight: 4, dashArray: "8 7", interactive: false };
    app.querySelectorAll("[data-a=z_cerrar], [data-a=z_punto_menos]").forEach(function (e) { e.disabled = l.length < (e.getAttribute("data-a") === "z_cerrar" ? 3 : 1); });
    if (!mapa || !capaP) return;
    capaP.clearLayers();
    (l.length > 2 ? L.polygon(l, Object.assign({ fillColor: "#ffd34d", fillOpacity: .25 }, est)) : L.polyline(l, est)).addTo(capaP);
    l.forEach(function (q) { L.circleMarker(q, { radius: 7, color: "#10252c", weight: 2, fillColor: "#ffd34d", fillOpacity: 1, interactive: false }).addTo(capaP); });
  }
  function ponerPunto(e) {
    var b = borrador;
    if (!b || !b.zonas || b.modo !== "puntos") return;
    var x = mapa.latLngToContainerPoint(e.latlng), una = b.puntos[0];
    $("z_aviso").textContent = "";
    if (b.puntos.length > 2 && mapa.latLngToContainerPoint(una).distanceTo(x) < 18) return cerrarRecinto();      // tocar el primer punto cierra
    b.puntos.push(Z.pegar(b.zonas, [e.latlng.lat, e.latlng.lng], mapa.distance(e.latlng, mapa.containerPointToLatLng([x.x + 12, x.y]))));
    pintarPuntos();
  }
  function cerrarRecinto() {
    var b = borrador, x = Z.recinto(contornoDe(b.para), b.zonas, b.puntos), k = !x ? "z_rec_mal" : x.zonas.length >= S.MAX_ZONAS ? "z_max" : "";
    if (k) { $("z_aviso").textContent = t(k); return; }
    b.atras.push(b.zonas);
    b.zonas = x.zonas.concat([Object.assign(x.nueva, { v: valorNuevo(b, x.zonas) })]);
    hecho(b.zonas.length);
  }
  // Lo que se pone de entrada en una zona nueva: un sector que aun no este en el dibujo o, si no hay, nada
  function valorNuevo(b, l) {
    var s = b.para.sectores.filter(function (y) { return !l.some(function (z) { return z.v.slice(2) === y.id; }); })[0];
    return s ? "s:" + s.id : "";
  }
  function hecho(n) { modoZonas("mover"); pintarZonas(); listaZonas(); $("z_aviso").textContent = t("z_hecha", { n: n }); }
  function mapaZonas(caja, c) {
    var L = window.L, de = null, raya = null;
    mapa = L.map(caja, { zoomSnap: .25, maxZoom: 21 }); mapa.fitBounds(L.latLngBounds(c), { padding: [18, 18], animate: false });
    capas("foto"); capaZ = L.layerGroup().addTo(mapa); capaP = L.layerGroup().addTo(mapa);
    pintarZonas(); modoZonas(borrador.modo);
    mapa.on("click", ponerPunto);
    function fin() { if (raya) raya.remove(); raya = null; de = null; }
    caja.addEventListener("pointerdown", function (e) {
      if (!borrador || borrador.modo !== "cortar" || e.target.closest(".leaflet-control")) return;
      if (de) return fin();                                   // segundo dedo: no es un corte
      e.preventDefault(); try { caja.setPointerCapture(e.pointerId); } catch (x) { /* sin captura tambien vale */ }
      $("z_aviso").textContent = "";
      de = mapa.mouseEventToLatLng(e); raya = L.polyline([de, de], { color: "#ffd34d", weight: 4, dashArray: "8 7", interactive: false }).addTo(mapa);
    });
    caja.addEventListener("pointermove", function (e) { if (de) raya.setLatLngs([de, mapa.mouseEventToLatLng(e)]); });
    caja.addEventListener("pointerup", function (e) {
      if (!de) return;
      var a = [de.lat, de.lng], h = mapa.mouseEventToLatLng(e); fin();
      cortarZona(a, [h.lat, h.lng]);
    });
    caja.addEventListener("pointercancel", fin);
  }
  function cortarZona(a, h) {
    var b = borrador, mejor = null, k = -1;
    b.zonas.forEach(function (z, i) { var x = Z.cortar(z, a, h); if (x && (!mejor || x.largo > mejor.largo)) { mejor = x; k = i; } });
    if (!mejor) { $("z_aviso").textContent = t("z_mal"); return; }
    if (b.zonas.length + mejor.partes.length - 1 > S.MAX_ZONAS) { $("z_aviso").textContent = t("z_max"); return; }
    var l = mejor.partes.sort(function (x, y) { return Z.m2(y) - Z.m2(x); }), v = valorNuevo(b, b.zonas);      // la mayor sigue con lo que habia
    b.atras.push(b.zonas);
    b.zonas = b.zonas.slice(0, k).concat(l.map(function (z, i) { return Object.assign(z, { v: i ? i === 1 ? v : "" : b.zonas[k].v }); }), b.zonas.slice(k + 1));
    hecho(k + 2);
  }
  // Zonas que se tocan y llevan lo mismo: { i, j, z: las dos en una }
  function vecinas(l) {
    var r = [];
    l.forEach(function (a, i) {
      if (a.v.charAt(0) === "o") return;                      // «otro sector»: cada zona es uno distinto
      for (var j = i + 1; j < l.length; j++) { var z = l[j].v === a.v && Z.unir(a, l[j]); if (z) r.push({ i: i, j: j, z: Object.assign(z, { v: a.v }) }); }
    });
    return r;
  }

  // ------------------------------------------------------------ instalacion
  function pasoHTML(id, et, v, d, max) {
    return '<div class="paso"><label for="f_' + id + '">' + et + '</label><span><button type="button" data-a="paso" data-f="' + id + '" data-d="-' + d + '" aria-label="' + t("menos") + ": " + et + '">−</button><input id="f_' + id + '" data-f="' + id +
      '" inputmode="decimal" autocomplete="off" data-max="' + max + '" value="' + String(v).replace(".", ",") + '"><button type="button" data-a="paso" data-f="' + id + '" data-d="' + d + '" aria-label="' + t("mas") + ": " + et + '">+</button></span></div>';
  }
  // «Varios» no toca nada mas: al volver, el cultivo, la instalacion y lo apuntado siguen como estaban
  function ponRegimen(s, k) {
    if (k === "varios") { s.varios = true; return; }
    delete s.varios; if (k === "secano") s.secano = true; else delete s.secano;
  }
  function regimenHTML(s, con) {
    var va = s.varios ? "varios" : s.secano ? "secano" : "regadio";
    return '<div class="' + (con ? "tres" : "dos") + ' regimen" role="group" aria-label="' + t("regimen") + '">' + ["regadio", "secano"].concat(con ? ["varios"] : []).map(function (k) {
      return '<button type="button" class="op" data-a="regimen" data-c="' + k + '" data-k="g' + k + '" aria-pressed="' + (k === va) + '">' + t("r_" + k) + "</button>";
    }).join("") + "</div>";
  }
  // ------------------------------------------------------------ Kc por fechas y recortes: dos paginas de cada cultivo de regadio
  function opAbierto() { return !!$("op_mas") && $("op_mas").open; }
  function hoja2(r, titulo) {
    var p = r.p;
    if (!borrador || !borrador.sector || borrador.clave !== location.hash) borrador = { sector: JSON.parse(JSON.stringify(p.sectores[r.i])), clave: location.hash };
    borrador.para = p; borrador.i = r.i;
    return [volver("#/p/" + p.id + "/" + r.i, p.nombre) + "<h1>" + titulo + '</h1><p class="suave">' + nombreSector(p, r.i) + '</p><section id="kc_graf"></section>'];
  }
  function finHoja2(h) {
    h.push('<div class="previo" id="previo" aria-live="polite"></div><p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-a="sector_ok">' + t("guardar") + "</button>");
    app.innerHTML = h.join(""); previo();
  }
  function verKc(r) {
    var h = hoja2(r, t("kc_t")), s = borrador.sector, anual = C.ANUALES[s.cultivo];
    if (anual) {
      h.push("<section>" + '<label class="campo" for="f_inicio">' + t("siembra") + '<input type="date" id="f_inicio" data-f="inicio" value="' + s.inicio + '"></label>' + (s.cultivo === "tomate_verano" ? '<p class="suave peq">' + t("siembra_tomate") + "</p>" : "") +
        '<div id="kc_pleno"' + (s.fase === "calendario" ? "" : " hidden") + '><label class="campo" for="f_pleno">' + t("kc_cubrio") + '<input type="date" id="f_pleno" data-f="pleno" max="' + hoyMadrid() + '" value="' + (s.pleno || "") + '"></label><p class="suave peq">' + t("kc_cubrio_ay") + "</p></div></section>");
      h.push("<section><h2>" + t("fase") + '</h2><div id="kc_fases">' + fasesHTML(s) + "</div></section>");
    } else {
      if (C.ARBOLES[s.cultivo] && !s.kc) h.push('<p class="aviso peq">' + t("kc_edad") + "</p>", copaHTML(s, s.sistema === "goteo", true));
      if (C.JARDIN[s.cultivo]) h.push(jardinHTML(s, true));
      else if (!s.kc) h.push("<details" + (s.fase !== "calendario" || ($("op_fase") && $("op_fase").open) ? " open" : "") + ' id="op_fase"><summary>' + t("kc_fase_mano") + '</summary><div id="kc_fases">' + fasesHTML(s) + "</div></details>");
      formKc(h, s);
    }
    finHoja2(h);
    if (tecnico) $("previo").insertAdjacentHTML("beforebegin", '<a class="boton" href="#/p/' + r.p.id + "/ficha/" + r.i + '">' + t("fi_ver") + "</a>");
  }
  function verRecorte(r) { var h = hoja2(r, t("rc_t")); formDeficit(h, borrador.sector); finHoja2(h); }
  // «Segun la fecha» o una fase fija, cada una con su Kc
  function fasesHTML(s) {
    return '<div class="dos" role="group" aria-label="' + t("fase") + '">' + Object.keys(T.es.fases).map(function (k) {
      var x = S.serieKc(Object.assign({}, s, { fase: k }), hoyMadrid()), v = x && x.hoy.k;
      if (k !== "calendario" && k !== s.fase && typeof v === "number" && !isFinite(v)) return "";
      return '<button type="button" class="op" data-a="fase_pon" data-c="' + k + '" data-k="fa' + k + '" aria-pressed="' + (s.fase === k) + '">' + T[lang].fases[k] + (isFinite(v) && v !== null && v !== undefined ? "<small>Kc " + fmt(v, 2) + "</small>" : "") + "</button>";
    }).join("") + '</div><p class="suave peq">' + t("kc_fase_ay") + "</p>";
  }
  function alto(l) { return l.reduce(function (a, b) { return Math.max(a, b); }, 0); }
  function masKc(x) { return x ? "<small>" + t("kc_max_n", { k: fmt(alto(x.k), 2) }) + "</small>" : ""; }
  /* Grafica del Kc: el anio, o el ciclo entero en los anuales, con el dia de hoy. antes: lo guardado, a trazos si lo que se esta marcando lo cambia */
  function kcGrafHTML(s, antes) {
    var hoy = hoyMadrid(), x = S.serieKc(s, hoy), a = antes && S.serieKc(antes, hoy);
    if (!x) return "<p>" + t("kc_sin_fecha") + "</p>";
    var n = x.dias.length, W = 336, H = 170, M = 28, an = (W - M - 4) / n, r = x.k.map(function (v, i) { return v * x.p[i]; }), anual = !!C.ANUALES[s.cultivo];
    var salto = a ? Math.round((Date.parse(a.dias[0]) - Date.parse(x.dias[0])) / 864e5) : 0, cambia = !!a && (JSON.stringify([a.k, a.p, a.dias[0]]) !== JSON.stringify([x.k, x.p, x.dias[0]]) || a.hoy.k !== x.hoy.k);
    var top = Math.max(1, Math.ceil(Math.max(alto(x.k), cambia ? alto(a.k) : 0) * 5 - 1e-9) / 5), g = "", k = (H - 38) / top, id = x.dias.indexOf(hoy);
    function X(i) { return M + i * an; }
    function y(v) { return 16 + (top - v) * k; }
    function traza(l, de, hasta, cl) { var d = "", i; for (i = de; i <= hasta; i++) d += (d ? "L" : "M") + X(i).toFixed(1) + "," + y(l[i]).toFixed(1) + "H" + X(i + 1).toFixed(1); return '<path class="' + cl + '" d="' + d + '"/>'; }
    // tramos con recorte: fondo y linea propia
    var tr = []; x.p.forEach(function (v, i) { if (v < 1) { if (tr.length && tr[tr.length - 1][1] === i - 1) tr[tr.length - 1][1] = i; else tr.push([i, i]); } });
    tr.forEach(function (q) { g += '<rect class="c-corte" x="' + X(q[0]).toFixed(1) + '" y="16" width="' + ((q[1] - q[0] + 1) * an).toFixed(1) + '" height="' + (H - 38) + '"/>'; });
    for (var v = 0; v <= top + 1e-9; v += .2) g += '<path class="' + (v ? "reja" : "cero") + '" d="M' + M + "," + y(v).toFixed(1) + "H" + (W - 4) + '"/><text x="' + (M - 5) + '" y="' + (y(v) + 4).toFixed(1) + '">' + fmt(v, 1) + "</text>";
    if (x.desde) x.desde.slice(0, 4).forEach(function (f, j) { var i = x.dias.indexOf(f), z = j < 3 ? x.dias.indexOf(x.desde[j + 1]) : n; if (i >= 0) g += '<rect class="f' + j + '" x="' + X(i).toFixed(1) + '" y="' + (y(0) + 1).toFixed(1) + '" width="' + Math.max(0, ((z < 0 ? n : z) - i) * an - 1).toFixed(1) + '" height="5"/>'; });
    var ult = -99, corto = nombresMes(false);
    x.dias.forEach(function (d, i) {
      if (d.slice(8) !== "01") return;
      var c = X(i) + (anual ? 0 : 15 * an); if (c - ult < (anual ? 34 : 20) || c > W - 8) return; ult = c;
      g += '<text class="m" x="' + c.toFixed(1) + '" y="' + (H - 4) + '">' + (anual ? corto[+d.slice(5, 7) - 1].replace(/^de |^d['’]|\.$/g, "") : corto[+d.slice(5, 7) - 1].charAt(0).toUpperCase()) + "</text>";
    });
    if (cambia) { var l = [], i0 = Math.max(0, salto), i1 = Math.min(n, salto + a.k.length); for (var i = i0; i < i1; i++) l[i] = a.k[i - salto] * a.p[i - salto]; if (i1 > i0) g += traza(l, i0, i1 - 1, "antes"); }
    g += traza(x.k, 0, n - 1, tr.length ? "nivel fino" : "nivel");
    tr.forEach(function (q) { g += traza(r, q[0], q[1], "nivel corte"); });
    if (id >= 0) { var cx = X(id + .5); g += '<path class="hoy" d="M' + cx.toFixed(1) + ",16V" + y(0).toFixed(1) + '"/><circle cx="' + cx.toFixed(1) + '" cy="' + y(x.k[id]).toFixed(1) + '" r="5"/><text class="m fuerte" x="' + Math.max(M + 12, Math.min(W - 14, cx)).toFixed(1) + '" y="11">' + t("kc_hoy_l") + "</text>"; }
    function de(z) { return z.hoy.k === null ? "—" : fmt(z.hoy.k, 2); }
    function mayor(z) { return fmt(alto(z.k), 2); }
    var im = x.k.indexOf(alto(x.k)), h = ['<p class="cifra"><span class="suave peq">' + t("kc_hoy") + "</span> " + de(x) + "</p>"];
    h.push("<p>" + (x.hoy.k === null ? t("kc_nada") : (x.hoy.k ? t("kc_que", { p: Math.round(x.hoy.k * 100) }) : t("kc_cero")) + (x.hoy.p < 1 && x.hoy.k ? " " + t("kc_con_corte", { p: Math.round(x.hoy.p * 100) }) : "")) + "</p>");
    if (cambia) h.push('<p class="sello"><span>' + ([de(a) === de(x) ? "" : t("kc_cambia", { a: de(a), b: de(x) }), mayor(a) === mayor(x) ? "" : t("kc_cambia_m", { c: mayor(a), d: mayor(x) }), a.hoy.p === x.hoy.p ? "" : t("rc_cambia", { a: Math.round(a.hoy.p * 100), b: Math.round(x.hoy.p * 100) })].filter(Boolean).join(" ") || t("kc_cambia_no")) + "</span></p>");
    h.push('<div class="suelo kc-g"><svg aria-hidden="true" viewBox="0 0 ' + W + " " + H + '">' + g + '</svg></div><ul class="leyenda"><li><i class="raya"></i>' + t("kc_l") + "</li>" + (tr.length ? '<li><i class="raya corte"></i>' + t("kc_l_corte") + "</li>" : "") + (cambia ? '<li><i class="raya antes"></i>' + t("kc_l_antes") + "</li>" : "") +
      (x.desde ? t("li_l").map(function (q, j) { return x.desde[j] < x.desde[j + 1] ? '<li><i class="f' + j + '"></i>' + q + "</li>" : ""; }).join("") : "") + "</ul>");
    if (alto(x.k) > 0) h.push('<p class="suave peq">' + t("kc_mayor", { k: fmt(alto(x.k), 2), f: fecha(x.dias[im], true) }) + (anual ? " " + fuenteKc(s) : "") + "</p>");
    return h.join("");
  }
  // Para la ficha de la parcela: el Kc de hoy y el recorte, en pocas palabras
  function kcResumen(s) { var x = S.serieKc(s, hoyMadrid()); return x && x.hoy.k !== null ? t("kc_corto", { k: fmt(x.hoy.k, 2) }) : t("kc_corto_no"); }
  function recorteResumen(s) {
    var hoy = hoyMadrid(), v = Math.round((1 - C.parte(s, hoy)) * 100), a = hoy.slice(0, 4), l;
    if (!s.rdc) return t("rc_no");
    if (v) return t("rc_hoy", { p: 100 - v });
    l = (s.epocas || C.recortes(s)).map(function (x) { return x[0]; }).filter(function (d) { return C.parte(s, "2027-" + d) < 1; }).sort();
    return l.length ? t("rc_luego", { f: fecha(a + "-" + (l.filter(function (d) { return d > hoy.slice(5); })[0] || l[0]), true) }) : t("rc_no");
  }
  var siembra = false;                                      // se llega por «Nueva siembra»: la fecha sale vacia
  function formSector(r) {
    var p = r.nueva ? borrador.parcela : r.p, otro = !r.nueva && !p.sectores[r.i];
    if (!borrador || !borrador.sector || borrador.clave !== location.hash) {
      var base = r.nueva ? S.sectorNuevo(borrador.cultivo) : otro ? S.sectorNuevo("citricos") : JSON.parse(JSON.stringify(p.sectores[r.i]));
      borrador = r.nueva ? Object.assign(borrador, { sector: base, clave: location.hash }) : { sector: base, clave: location.hash };
      if (siembra && !r.nueva && !otro) { base.inicio = ""; olvida(base); borrador.siembra = true; }
      siembra = false;
    }
    borrador.para = p; borrador.i = r.i;
    var s = borrador.sector, h = [];
    if (borrador.sueloFuera === undefined) borrador.sueloFuera = !!r.parte || !s.suelo;      // sin elegir, a la vista; y ahi se queda hasta guardar
    h.push(volver(r.nueva ? "#/nueva" : otro ? vuelta(p) : "#/p/" + p.id + "/" + r.i, r.nueva ? t("nueva") : p.nombre) + "<h1>" + t(r.parte ? "ce_" + r.parte : "riegas") + '</h1><p class="suave">' + (r.parte ? nombreSector(p, r.i) : esc(p.nombre)) + (r.nueva ? " · " + T[lang].cultivos[s.cultivo] : "") + "</p>");
    if (r.parte) return formParte(h, s, r);
    if (otro && !s.varios) h.push("<section><h2>" + t("cultivas") + "</h2>" + cultivosHTML(s.cultivo) + "</section>");
    h.push(regimenHTML(s, otro));
    if (s.varios) h.push('<p class="suave peq">' + t("va_ay") + "</p>");
    else if (!s.secano) formRiego(h, s, r, otro);
    if (C.ANUALES[s.cultivo] && !s.varios) h.push(inicioHTML(p, s));
    if (!s.secano && !s.varios) { formSuelo(h, s); formReserva(h, s); formOpciones(h, s); }
    h.push(guardaHTML(s));
    app.innerHTML = h.join("");
    previo();
  }
  function guardaHTML(s) { return (s.varios ? "" : '<div class="previo" id="previo" aria-live="polite"></div>') + '<p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-a="sector_ok">' + t("guardar") + "</button>"; }
  function inicioHTML(p, s) {
    return '<label class="campo" for="f_inicio">' + t("siembra") + '<input type="date" id="f_inicio" data-f="inicio" value="' + s.inicio + '"></label>' + (s.cultivo === "tomate_verano" ? '<p class="suave peq">' + t("siembra_tomate") + "</p>" : "") + epocaTxt(p, s, "a", true);
  }
  // Un sector que ya existe se cambia por partes, cada una desde su celda. El consumo y los recortes tienen su propia pagina
  function formParte(h, s, r) {
    var p = r.p, ya = p.sectores[r.i], riega = !s.secano && !s.varios, linea = r.parte === "cultivo" && !ya.varios && !borrador.siembra ? lineaHTML(ya) : "";
    if (r.parte === "cultivo") {
      h.push("<section><h2>" + t("ce_como") + "</h2>" + regimenHTML(s, true) + '<p class="suave peq">' + t(s.varios ? "va_ay" : "reg_ay") + "</p></section>");
      if (!s.varios && C.ANUALES[s.cultivo]) h.push(inicioHTML(p, s));
      if (!s.varios) h.push("<details" + (borrador.siembra ? " open" : "") + "><summary>" + t("ce_cual", { c: T[lang].cultivos[s.cultivo] }) + "</summary><div>" + cultivosHTML(s.cultivo) + "</div></details>");
    } else if (!riega) h.push("<p>" + t(s.varios ? "va_ay" : "secano_det") + "</p>");
    else if (r.parte === "inst") { formRiego(h, s, r, false, false, true); h.push(formLimite(p)); formOpciones(h, s); }
    else { h.push("<section>" + sueloHTMLForm(s) + "</section>"); formReserva(h, s); }
    if (r.parte === "cultivo" || riega) h.push(guardaHTML(s));
    if (r.parte === "inst") h.push(goterosHTML(p, r.i));
    h.push(linea);
    if (r.parte === "cultivo" && p.sectores.length > 1) h.push('<button type="button" class="boton plano rojo" data-a="quitar" data-k="quitar">' + t("quitar_s") + "</button>");
    app.innerHTML = h.join("");
    previo();
  }
  // Cuanto suelo cubre la copa. conKc: con el Kc mas alto del anio en cada boton, para ver lo que cambia
  function copaHTML(s, ancho, conKc) {
    var vid = s.cultivo === "vina" || s.cultivo === "uva_mesa";
    return "<section><h2>" + t("copa") + "</h2>" + (ancho ? pasoHTML("c", t(vid ? "copa_c_vid" : "copa_c"), s.c || "", .5, S.MAX_COPA) + '<p class="peq" id="cubre" role="status"></p>' : "") + '<p class="suave peq">' + t(!ancho ? "copa_ay" : vid ? "copa_ojo_vid" : "copa_ojo") + '</p><div class="dos" role="group" aria-label="' + t("copa") + '">' + C.COPAS.map(function (k) {
      return '<button type="button" class="op" data-a="copa" data-c="' + k + '" data-k="o' + k + '" aria-pressed="' + (s.copa === k && !(ancho && s.c)) + '">' + t(k === 20 && vid ? "copa_20_vid" : "copa_" + k) + (conKc ? masKc(S.serieKc(Object.assign({}, s, { copa: k, c: 0 }), hoyMadrid())) : "") + "</button>";
    }).join("") + "</div>" + ('<div id="copa_falta">' + (s.cultivo === "vina" ? vinaHTML(s) : '<p class="peq suave">' + t(vid ? "copa_no_vid" : "copa_no") + "</p>") + "</div>") + '<p class="suave peq">' + t("copa_f_" + ({ olivo: "olivo", algarrobo: "algarrobo", citricos: "citricos", vina: "vina" }[s.cultivo] || "resto")) + "</p></section>";
  }
  // Jardin: que consumen las plantas, cuanto suelo tapan y como es el sitio. conKc: con el Kc de cada boton
  var JARDIN_WEB = [["ja_ref1", "https://www.mapa.gob.es/ministerio/pags/biblioteca/revistas/pdf_Hort/Hort_1995_108_117_127.pdf"], ["ja_ref2", "https://ucanr.edu/site/center-landscape-urban-horticulture/using-ansi/asabe-s623-slide-estimate-landscape-water"]];
  function jardinHTML(s, conKc) {
    if (s.kc) return "";
    var x = C.jardinDe(s.cultivo, s.j), flores = s.cultivo === "j_flores";
    return "<section>" + ["a", "d", "m"].map(function (k) {
      var l = t("ja_" + k + (k === "a" && flores ? "_flores" : "")), tit = t("ja_t_" + k + (k === "a" && flores ? "_flores" : ""));
      return "<h2>" + tit + "</h2>" + (k === "a" && !flores ? '<p class="suave peq">' + t("ja_ay_" + s.cultivo) + "</p>" : "") + '<div class="' + (l.length === 2 ? "dos" : "tres") + '" role="group" aria-label="' + tit + '">' + l.map(function (et, i) {
        var j = Object.assign({}, x); j[k] = i;
        return '<button type="button" class="op" data-a="jardin" data-c="' + k + i + '" data-k="ja' + k + i + '" aria-pressed="' + (x[k] === i) + '">' + et + (conKc ? "<small>Kc " + fmt(C.conJardin(s.cultivo, {}, j).Kc_mid, 2) + "</small>" : "") + "</button>";
      }).join("") + "</div>";
    }).join("") + '<p class="suave peq">' + t("como_f_jardin") + " " + JARDIN_WEB.map(function (r) { return '<a href="' + r[1] + '" rel="noopener">' + t(r[0]) + "</a>"; }).join(" · ") + ".</p></section>";
  }
  // sinQ: en la consulta rapida, sin marco ni caudal; la copa va entonces por lo que se ve
  // sinCopa: en «Instalacion» no sale, esta en «Consumo (Kc)»
  function formRiego(h, s, r, otro, sinQ, sinCopa) {
    var as = s.sistema === "aspersion";
    h.push('<div class="tres" role="group" aria-label="' + t("sistema") + '">' + ["goteo", "aspersion", "superficie"].map(function (k) {
      return '<button type="button" class="op" data-a="sistema" data-c="' + k + '" data-k="r' + k + '" aria-pressed="' + (s.sistema === k) + '">' + t(k) + "</button>";
    }).join("") + "</div>" + (sinQ ? "" : "<div>"));
    if (sinQ) { /* sin numeros */ }
    else if (s.sistema === "superficie") h.push(pasoHTML("sup", t("f_sup"), s.sup, 100, 1e6), pasoHTML("q", t("f_q_su"), s.q, 1, 5000));
    else {
      h.push(pasoHTML("a", t(as ? "f_a_as" : "f_a"), s.a, .5, 50), pasoHTML("b", t(as ? "f_b_as" : "f_b"), s.b, as ? .5 : .1, 50));
      if (!as) h.push(pasoHTML("g", t("f_g"), s.g, 1, 200));
      h.push(pasoHTML("q", t(as ? "f_q_as" : "f_q"), s.q, as ? 50 : .5, 20000));
    }
    if (!sinQ) h.push(pasoHTML("n", t("f_n"), s.dias.filter(Boolean).length || 3, 1, 7) + "</div>");
    if (!sinQ && s.sistema === "goteo" && C.JARDIN[s.cultivo]) h.push('<p class="suave peq">' + t("ja_tubo") + "</p>");
    if (!sinQ && (r.nueva || otro || !s.q)) h.push('<p class="suave peq">' + t(s.q ? "partida" : "partida_q") + "</p>");
    if (C.ARBOLES[s.cultivo] && !sinCopa) h.push(copaHTML(s, s.sistema === "goteo" && !sinQ));
    if (C.JARDIN[s.cultivo] && !sinCopa) h.push(jardinHTML(s));
  }
  // Vina sin copa: que Kc publicado se usa, para elegir. Con deficitario o con el Kc del tecnico mandan esos
  var KC_WEB = { fao: "https://www.fao.org/4/x0490e/x0490e0b.htm", cicytex: "https://cicytex.juntaex.es/documents/46972/95615/Manual+pr%C3%A1ctico+de+riego+de+vid+para+vinificaci%C3%B3n/62791961-1bf0-412c-9e4d-265208cb6942", cajamar: "https://core.ac.uk/download/480703149.pdf", albacete: "https://doi.org/10.1016/j.agwat.2012.05.009" };
  function deManual(s) { return s.cultivo === "vina" && !!s.rdc && s.rdc !== "libre"; }      // sus recortes van con el Kc del mismo manual
  function vinaHTML(s) {
    if (s.kc || deManual(s)) return '<p class="peq suave">' + t(s.kc ? "como_f_tecnico" : "como_f_vina_rd") + "</p>";
    var f = s.fk || "fao", ref = function (k) { return '<a href="' + KC_WEB[k] + '" rel="noopener">' + t("vk_ref_" + k) + "</a>"; };
    return '<p class="peq">' + t("vk_ay") + '</p><div class="tres" role="group" aria-label="' + t("vk_t") + '">' + ["fao", "cicytex", "cajamar"].map(function (k) {
      return '<button type="button" class="op" data-a="vk" data-c="' + k + '" data-k="vk' + k + '" aria-pressed="' + (f === k) + '">' + t("vk_" + k) + "</button>";
    }).join("") + '</div><p class="peq">' + t("vk_d_" + f) + " " + ref(f) + '.</p><p class="suave peq">' + t("vk_albacete") + " " + ref("albacete") + ".</p>";
  }
  /* Reserva del invierno: apagada de partida. El usuario dice como esta el suelo, o el movil pide la lluvia pasada */
  function formReserva(h, s) {
    if (C.ANUALES[s.cultivo]) return;
    var r = s.res, m = r ? r.m : "";
    h.push("<section><h2>" + t("rv_t") + '</h2><p class="suave peq">' + t("rv_ay") + '</p><div class="tres" role="group" aria-label="' + t("rv_t") + '">' + ["", "dicho", "lluvia"].map(function (k) {
      return '<button type="button" class="op" data-a="rv_modo" data-c="' + k + '" data-k="rv' + k + '" aria-pressed="' + ((borrador.rv === undefined ? m : borrador.rv) === k) + '">' + t("rv_" + (k || "no")) + "</button>";
    }).join("") + "</div>");
    if (borrador.rv === "dicho" || (borrador.rv === undefined && m === "dicho")) h.push('<p class="peq" id="rv_como">' + t("rv_como") + '</p><div class="tres" role="group" aria-labelledby="rv_como">' + RV.NIVELES.map(function (n) {
      return '<button type="button" class="op" data-a="rv_nivel" data-c="' + n + '" data-k="rn' + n + '" aria-pressed="' + (!!r && r.niv === n) + '">' + t("rv_" + n) + "</button>";
    }).join("") + '</div><p class="suave peq">' + t("rv_palpa") + "</p>");
    if (m === "lluvia") h.push('<p class="suave peq">' + t("rv_priv") + "</p>");
    if (r) h.push('<label class="campo" for="f_rvp">' + t("rv_parte") + '<select id="f_rvp" data-f="rvp">' + RV.PARTES.map(function (k) { return '<option value="' + k + '"' + (k === r.p ? " selected" : "") + ">" + k + "\u00a0%</option>"; }).join("") + '</select></label><p class="peq" id="rv_res" role="status"></p><p class="ojo-t peq">' + t(m === "lluvia" ? "rv_ojo_ll" : "rv_ojo") + "</p>");
    h.push("</section>");
  }
  // Lo que suma esta semana, o por que no suma. enlace: a cambiarlo
  function reservaTxt(x) {
    var r = x.reserva; if (!r) return "";
    return r.k === "caduca" ? t("rv_caduca") : r.k === "pidiendo" ? t(Object.keys(pidiendo).some(function (k) { return k.charAt(0) === "r"; }) ? "rv_pidiendo" : "rv_falla") : r.mm >= .05 ? t("rv_mm", { mm: fmt(r.mm, 1) }) : t("rv_cero");
  }
  // Si no se ha elegido nunca, el suelo se pregunta a la vista: antes venia puesto «Arenoso»
  function sueloHTMLForm(s) { return campoSuelo("f_suelo", 'data-f="suelo"', s.suelo) + campoProf("f_prof", 'data-f="prof" data-max="9999"', s.prof) + guiaSuelo(borrador.tacto, s.suelo, borrador.para); }
  function formSuelo(h, s) { if (borrador.sueloFuera) h.push("<section><h2>" + t("suelo") + "</h2>" + sueloHTMLForm(s) + "</section>"); }
  function fuenteKc(s) { return t(FI.kcDe(s).x); }
  function nombresMes(largo) { return Array.from({ length: 12 }, function (_, i) { return new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", { month: largo ? "long" : "short", timeZone: "UTC" }).format(new Date(Date.UTC(2027, i, 15))); }); }
  // El Kc que se usa cada mes, el de la FAO al lado si es otro, y el del tecnico si lo pone
  function formKc(h, s) {
    if (C.ANUALES[s.cultivo]) return;
    var antes = $("op_kc"), m = nombresMes(true);
    h.push("<details" + (s.kc || (antes && antes.open) ? " open" : "") + ' id="op_kc"><summary>' + t(s.kc ? "kc_tec" : "kc_meses") + '</summary><div><p class="peq">' + fuenteKc(s) + "</p>" + (s.kc ? '<p class="suave peq">' + t("kc_tuyo") + '</p><div class="dos">' + s.kc.map(function (v, i) {
      return '<label class="campo" for="kc_' + i + '">' + m[i].charAt(0).toUpperCase() + m[i].slice(1) + '<input id="kc_' + i + '" data-f="kc" data-m="' + i + '" inputmode="decimal" autocomplete="off" value="' + kcTxt(v) + '"></label>';
    }).join("") + '</div><p id="kc_mal" class="ojo-t peq" role="status"></p><button type="button" class="boton plano" data-a="kc_app" data-k="kca">' + t("kc_app") + "</button>" :
      '<div id="kc_tabla"></div>' + (C.FAO_MES[s.cultivo] || s.cultivo === "vina" ? '<p class="suave peq">' + t("kc_fao_" + s.cultivo) + "</p>" : "") + '<button type="button" class="boton" data-a="kc_tecnico" data-k="kct">' + t("kc_poner") + "</button>") + "</div></details>");
  }
  function kcTxt(v) { return v === null ? "0" : String(Math.round(v * 100) / 100).replace(".", ","); }
  // Otros valores publicados, al lado del que se usa: [nombre, 12 meses]
  function otrosKc(s) {
    if (C.FAO_MES[s.cultivo]) return [["FAO-56", C.FAO_MES[s.cultivo]]];
    if (s.cultivo !== "vina") return [];
    var usa = s.kc || S.cubre(s) || deManual(s) ? "" : s.fk || "fao";
    return [["fao", S.kcMeses({ cultivo: "vina", sistema: s.sistema, copa: 0 }, hoyMadrid().slice(0, 4))]].concat(Object.keys(C.KC_VINAS).map(function (k) { return [k, C.KC_VINAS[k]]; }))
      .filter(function (x) { return x[0] !== usa; }).map(function (x) { return [t("vk_n_" + x[0]), x[1]]; });
  }
  function tablaKc(s) {
    var f = otrosKc(s), m = nombresMes(true), hoy = +hoyMadrid().slice(5, 7) - 1;
    return '<table class="tabla-kc"><thead><tr><th scope="col">' + t("kc_mes") + '</th><th scope="col">' + t("kc_usa") + "</th>" + f.map(function (x) { return '<th scope="col">' + x[0] + "</th>"; }).join("") + "</tr></thead><tbody>" + S.kcMeses(s, hoyMadrid().slice(0, 4)).map(function (v, i) {
      return "<tr" + (i === hoy ? ' class="es-hoy"' : "") + '><th scope="row">' + m[i] + "</th><td>" + fmt(v || 0, 2) + "</td>" + f.map(function (x) { return "<td>" + fmt(x[1][i] || 0, 2) + "</td>"; }).join("") + "</tr>";
    }).join("") + "</tbody></table>";
  }
  function listaRecortes(s) { return C.recortes(s).map(function (x) { return "<li>" + t("rd_epoca", { a: fecha("2027-" + x[0], true), b: fecha("2027-" + x[1], true), p: Math.round(x[2] * 100) }) + "</li>"; }).join(""); }
  // Fecha de envero: de partida, la publicada mas cercana o la generica, y siempre se dice cual es
  function formEnvero(s) {
    var p = borrador.para, x = C.envero(p.lat, p.lon), a = hoyMadrid().slice(0, 4);
    return s.cultivo !== "vina" ? "" : '<label class="campo" for="f_envero">' + t("env_t") + '<input type="date" id="f_envero" data-f="envero" min="' + a + '-06-02" max="' + a + '-09-30" value="' + a + "-" + (s.envero || C.ENVERO) + '"></label><p class="suave peq">' + t("env_" + (x.k || "gen")) + "</p>";
  }
  function formDeficit(h, s) {
    var e = C.DEFICIT[s.cultivo], l = [""].concat(Object.keys(e || {}), "libre");
    h.push('<section><p class="suave peq">' + t(e ? "rd_ay" : "rc_ay") + '</p><div class="' + (l.length === 3 ? "tres" : "dos") + '" role="group" aria-label="' + t("rc_t") + '">' + l.map(function (k) {
      return '<button type="button" class="op" data-a="rdc" data-c="' + k + '" data-k="d' + k + '" aria-pressed="' + ((s.rdc || "") === k) + '">' + t(k === "si" && s.cultivo === "olivo" ? "rd_almazara" : "rd_" + (k || "no")) + "</button>";
    }).join("") + "</div>");
    if (s.rdc && s.epocas) formEpocas(h, s);
    else if (s.rdc) h.push(formEnvero(s) + '<ul class="peq" id="rd_l">' + listaRecortes(s) + '</ul><label class="campo" for="f_tope">' + t("rd_tope") + '<select id="f_tope" data-f="tope">' +
      C.TOPES.map(function (k) { return '<option value="' + k + '"' + (k === (s.tope || C.TOPE) ? " selected" : "") + ">" + (100 - k) + "\u00a0%</option>"; }).join("") + '</select></label><p class="suave peq">' + t("rd_f_" + s.cultivo) + " " + t("rd_ojo") + "</p>" + (C.joven(s) ? '<p class="ojo-t peq">' + t("rd_joven") + "</p>" : "") + '<button type="button" class="boton" data-a="rd_ajusta" data-k="rda">' + t("rd_ajusta") + "</button>");
    h.push("</section>");
  }
  // Fechas y recortes que pone cada uno con su tecnico
  function formEpocas(h, s) {
    var meses = nombresMes(true);
    var lista = function (i, x, et, v, l) { return '<label class="campo" for="ep_' + i + x + '">' + et + '<select id="ep_' + i + x + '" data-f="epoca" data-e="' + i + '" data-x="' + x + '">' + l.map(function (y, j) { return '<option value="' + (j + 1) + '"' + (j + 1 === v ? " selected" : "") + ">" + y + "</option>"; }).join("") + "</select></label>"; };
    var dias = Array.from({ length: 31 }, function (_, i) { return i + 1; });
    var libre = s.rdc === "libre";
    h.push('<p class="peq">' + t(libre ? "rc_tuyo" : "rd_tuyo") + "</p>" + s.epocas.map(function (e, i) {
      var f = function (k, a, b) { return '<div class="dos">' + lista(i, k + "d", t(a), +e[k].slice(3), dias) + lista(i, k + "m", t(b), +e[k].slice(0, 2), meses) + "</div>"; };
      return '<fieldset class="linea-g epoca"><legend>' + t("rd_n", { n: i + 1 }) + "</legend>" + f(0, "rd_de_d", "rd_de_m") + f(1, "rd_a_d", "rd_a_m") +
        '<label class="campo" for="ep_' + i + 'p">' + t("rd_pct") + '<input id="ep_' + i + 'p" data-f="epoca" data-e="' + i + '" data-x="p" inputmode="numeric" autocomplete="off" value="' + (e[2] ? 100 - e[2] : "") + '"></label>' + (s.epocas.length > 1 ? '<button type="button" class="boton plano rojo" data-a="rd_quita" data-i="' + i + '" data-k="rdq' + i + '">' + t("rc_quita", { n: i + 1 }) + "</button>" : "") + "</fieldset>";
    }).join("") + '<p id="ep_mal" class="ojo-t peq" role="status">' + epocasMal(s.epocas) + "</p>" +
      (s.epocas.length < C.MAX_EPOCAS ? '<button type="button" class="boton" data-a="rd_mas" data-k="rdm">' + t("rd_mas") + "</button>" : "") + (libre ? "" : '<button type="button" class="boton plano" data-a="rd_vuelve" data-k="rdv">' + t("rd_vuelve") + "</button>") +
      '<p class="aviso peq">' + t("rc_ojo") + (C.joven(s) ? " <strong>" + t("rc_joven") + "</strong>" : "") + "</p>");
  }
  function epocasMal(l) {
    return [l.some(function (x) { return !x[2]; }) ? t("rc_falta") : "", l.some(function (x) { return x[0] > x[1]; }) ? t("rc_cruza") : "",
      l.some(function (x, i) { return l.some(function (y, j) { return j > i && C.pisan(x, y); }); }) ? t("rd_pisa") : ""].filter(Boolean).join(" ");
  }
  function leerEpoca(e) {
    var x = borrador.sector.epocas[+e.getAttribute("data-e")], k = e.getAttribute("data-x"), j = +k.charAt(0), v = parseFloat(e.value.replace(",", "."));
    if (k === "p") x[2] = isFinite(v) ? 100 - Math.round(Math.max(0, Math.min(100, v))) : 0;      // se escribe lo que se cubre y se guarda lo que falta
    else {
      x[j] = k.charAt(1) === "m" ? C.mmdd(v, +x[j].slice(3)) : C.mmdd(+x[j].slice(0, 2), v);
      $("ep_" + e.getAttribute("data-e") + j + "d").value = +x[j].slice(3);      // 31 de junio no existe: se queda en 30
    }
    $("ep_mal").textContent = epocasMal(borrador.sector.epocas);
  }
  // Lo que cambia el recorte esta semana
  function recorteTxt(x) { return !x.recorte ? "" : x.recorte.pct ? t("rd_ahora", { p: 100 - x.recorte.pct, a: fmt(x.recorte.bruta, 1), b: fmt(x.bruta, 1) }) : t("rd_ahora_no"); }
  // Guia para elegir el suelo con la prueba del rollo. Solo dibujos y texto: no guarda mas que el suelo elegido
  var ROLLO = {
    bola: '<circle cx="21" cy="27" r="4.500"/><circle cx="32" cy="29" r="5"/><circle cx="43" cy="27" r="4"/><circle cx="27" cy="17" r="3"/><circle cx="38" cy="16" r="2.500"/><circle cx="53" cy="31" r="2"/><circle cx="12" cy="31" r="2"/>',
    corto: '<path class="r" d="M7 21h15M29 23h9M46 20h11"/>',
    curva: '<path class="r" d="M9 30C10 19 17 12 26 10M38 10c9 2 16 9 17 20"/>',
    anillo: '<circle class="r" cx="32" cy="20" r="13"/>'
  };
  function campoSuelo(id, at, suelo) {
    return '<label class="campo" for="' + id + '">' + t("suelo") + '<select id="' + id + '" ' + at + ">" + (suelo ? "" : '<option value="" selected>' + t("suelo_elige") + "</option>") + ["franco_arenoso", "franco_arcilloso", "nose"].map(function (k) { return '<option value="' + k + '"' + (suelo === k ? " selected" : "") + ">" + t(k) + "</option>"; }).join("") + "</select></label>";
  }
  // Opcional: hasta donde pueden bajar las raices
  function campoProf(id, at, v) {
    return '<label class="campo" for="' + id + '">' + t("prof") + '<input id="' + id + '" ' + at + ' inputmode="numeric" autocomplete="off" aria-describedby="' + id + '_ay" value="' + (v || "") + '"></label><p id="' + id + '_mal" class="ojo-t peq" role="status"' + (!v || S.prof(v) ? " hidden" : "") + ">" + t("prof_mal") + '</p><p class="suave peq" id="' + id + '_ay">' + t("prof_ay") + "</p>";
  }
  // Lo que se ha analizado cerca, con su fuente. Propone, pero no elige: el boton lo hace el usuario
  function zonaSuelo(p, suelo) {
    var x = p && typeof p.lat === "number" ? SU.cerca(p.lat, p.lon) : null; if (!x) return "";
    var h = [], f = [];
    if (x.n) { h.push(t("sz_n", { n: x.n, a: x.a, m: x.n - x.a, km: SU.KM })); f.push('<a href="https://doi.org/10.1594/PANGAEA.884517">CARBOSOL</a>'); }
    if (x.isla) { h.push(t("sz_" + x.isla.k)); if (x.n) f = ['<a href="https://info.igme.es/SidPDF/166000/772/166772_0000001.pdf">IGME</a>']; f.push('<a href="' + x.isla.url + '">' + t("sz_pliego") + "</a>"); }
    if (!h.length) return '<p class="suave peq">' + t("sz_nada", { km: SU.KM }) + "</p>";
    return '<div class="plano-p zona-s"><p><strong>' + t("sz_t") + "</strong></p><p>" + h.join(" ") + "</p><p>" + (x.s ? t("sz_propone", { s: t(x.s) }) : t("sz_duda")) + "</p>" +
      (x.s && x.s !== suelo ? '<button type="button" class="boton" data-a="suelo_zona" data-c="' + x.s + '" data-k="sz">' + t("sz_usar", { s: t(x.s) }) + "</button>" : "") +
      '<p class="suave peq">' + (x.n && !x.isla ? t("sz_monte") + " " : "") + t("sz_fuente") + " " + f.join(" · ") + "</p></div>";
  }
  // k: resultado marcado, si lo hay. Al repintar sigue abierta si lo estaba
  function guiaSuelo(k, suelo, p) {
    var antes = $("op_suelo");
    return zonaSuelo(p, suelo) + '<details class="guia"' + (antes && antes.open ? " open" : "") + ' id="op_suelo"><summary>' + t("gs_t") + "</summary><div><ol>" + [1, 2, 3].map(function (i) { return "<li>" + t("gs_" + i) + "</li>"; }).join("") + '</ol><p><strong id="gs_que">' + t("gs_que") + '</strong></p><div class="dos" role="group" aria-labelledby="gs_que">' + Object.keys(S.TACTO).map(function (x) {
      return '<button type="button" class="op rollo" data-a="tacto" data-c="' + x + '" data-k="ts' + x + '" aria-pressed="' + (k === x) + '"><svg aria-hidden="true" viewBox="0 0 64 40">' + ROLLO[x] + "</svg>" + t("gs_" + x) + "</button>";
    }).join("") + '</div><p id="gs_sale" class="sale" role="status">' + (k ? t("gs_sale", { s: t(suelo) }) + (k === "bola" ? " " + t("gs_arena") : "") : "") + '</p><p class="suave peq">' + t("gs_piedras") + '</p><p class="suave peq">' + t("gs_para") + '</p><p class="suave peq">' + t("gs_fuente") + "</p></div></details>";
  }
  function formOpciones(h, s) {
    h.push("<details" + (borrador.abierto ? " open" : "") + ' id="op_mas"><summary>' + t(borrador.sueloFuera ? "opciones_f" : "opciones") + '</summary><div>' + (borrador.sueloFuera ? "" : sueloHTMLForm(s)) + '<label class="campo" for="f_ef">' + t("eficiencia") + '<input id="f_ef" data-f="ef" data-max="100" inputmode="decimal" placeholder="' + { goteo: 90, aspersion: 75, superficie: 60 }[s.sistema] + '" value="' + (s.ef || "") + '"></label><p id="ef_mal" class="ojo-t peq" role="status"' + (!s.ef || S.eficiencia(s.ef) ? " hidden" : "") + ">" + t("ef_mal") + "</p></div></details>");
  }
  function previo() {
    if (borrador && borrador.co) return resultadoConsulta();
    var el = $("previo"); if (!el) return;
    var s = borrador.sector, r = planDe(borrador.para, s), av = avisoHoras(r);
    if ($("copa_falta")) $("copa_falta").hidden = S.cubre(s) > 0;
    if ($("cubre")) $("cubre").textContent = s.c ? t("copa_cubre", { p: fmt(S.cubre(s), 0) }) : "";
    if ($("kc_graf")) $("kc_graf").innerHTML = kcGrafHTML(s, borrador.para.sectores[borrador.i]);
    if ($("kc_fases") && !$("kc_fases").contains(document.activeElement)) $("kc_fases").innerHTML = fasesHTML(s);
    if ($("kc_tabla")) $("kc_tabla").innerHTML = tablaKc(s);
    if ($("rv_res")) $("rv_res").textContent = reservaTxt(r);
    if ($("rd_l")) $("rd_l").innerHTML = listaRecortes(s);
    el.innerHTML = "<span>" + t("te_tocaria") + "</span><strong>" + titular(r) + '</strong><span class="suave">' + (r.estado === "riega" && tandasTxt(r.minutos, r) ? t("cada_tandas", { x: tandasTxt(r.minutos, r) }) + " " : "") + cantidad(r, s) + "</span>" + (r.recorte ? "<span>" + recorteTxt(r) + "</span>" : "") + (av ? '<span class="ojo-t">' + av + "</span>" : "");
  }

  // ------------------------------------------------------------ consulta rapida: cuanto toca esta semana, sin crear la parcela
  var consultaAnt = null;                                    // solo en memoria: al salir y volver sigue ahi, y al cerrar la app se pierde
  function consulta() {
    if (!borrador || !borrador.co) borrador = consultaAnt || { co: { q: false, ya: false, v: 0 }, sector: null, parcela: { id: "", lat: null, lon: null, sigpac: null, sectores: [] } };
    consultaAnt = borrador; borrador.para = borrador.parcela;
    app.innerHTML = volver("#/", t(parcelas.length ? "mis" : "b_riego")) + "<h1>" + t("co_t") + '</h1><p class="suave">' + t("co_ay") + "</p><section><h2>" + t("donde") + '</h2><button type="button" class="boton" data-a="gps">' + t("ubicacion") + '</button><p class="suave peq">' + t("co_mapa") + '</p><div id="mapa" role="application" aria-label="' + t("mapa_aria") + '"></div><p id="lugar" class="peq" aria-live="polite"></p><p id="falta" hidden></p></section><div id="co_form"></div><div class="previo" id="previo" aria-live="polite"></div><div id="co_notas"></div>';
    lugar(); formConsulta();
    var caja = $("mapa");
    cargarLeaflet().then(function () { if (caja.isConnected && !mapa) hacerMapa(caja); }).catch(function () { if (caja.isConnected) { caja.hidden = true; lugar(t("mapa_no")); } });
  }
  // Marco de ejemplo y caudal a cero: las horas solo salen con el caudal del usuario
  function ponCultivoConsulta(c) {
    var antes = borrador.sector;
    borrador.sector = c ? Object.assign(S.sectorNuevo(c), { q: 0, suelo: antes ? antes.suelo : "" }) : null; borrador.co.v = 0;
    if (c) delete borrador.sector.secano;                    // quien pregunta cuanto regar, riega
  }
  function dosOpciones(accion, et, si, a, b) {
    return '<h2 id="l_' + accion + '">' + et + '</h2><div class="dos" role="group" aria-labelledby="l_' + accion + '">' + [["no", a], ["si", b]].map(function (x) {
      return '<button type="button" class="op" data-a="' + accion + '" data-c="' + x[0] + '" data-k="' + accion + x[0] + '" aria-pressed="' + (si === (x[0] === "si")) + '">' + x[1] + "</button>";
    }).join("") + "</div>";
  }
  // Aparte del mapa, para no volver a cargarlo con cada boton
  function formConsulta() {
    var b = borrador, s = b.sector, k = b.co, h = [], a = document.activeElement, foco = a && (a.getAttribute("data-k") ? '[data-k="' + a.getAttribute("data-k") + '"]' : a.id === "co_cultivo" ? "#co_cultivo" : "");
    h.push('<label class="campo" for="co_cultivo">' + t("cultivas") + '<select id="co_cultivo"><option value="">' + t("suelo_elige") + "</option>" + C.GRUPOS.map(function (g) {
      return '<optgroup label="' + t("cu_" + g[0]) + '">' + g[1].map(function (c) { return '<option value="' + c + '"' + (s && s.cultivo === c ? " selected" : "") + ">" + T[lang].cultivos[c] + "</option>"; }).join("") + "</optgroup>";
    }).join("") + "</select></label>");
    if (s) {
      if (C.ANUALES[s.cultivo]) h.push('<label class="campo" for="f_inicio">' + t("siembra") + '<input type="date" id="f_inicio" data-f="inicio" value="' + s.inicio + '"></label>' + (s.cultivo === "tomate_verano" ? '<p class="suave peq">' + t("siembra_tomate") + "</p>" : ""));
      h.push("<section>" + dosOpciones("co_q", t("co_q"), k.q, t("co_q_no"), t("co_q_si")) + "</section>");
      formRiego(h, s, { nueva: true }, false, !k.q);
      h.push(campoSuelo("f_suelo", 'data-f="suelo"', s.suelo));
      h.push("<section>" + dosOpciones("co_ya", t("co_ya"), k.ya, t("co_no"), t("co_si")) + (k.ya ? campo("co_v", t(k.q ? "co_v_h" : "co_v_mm"), 'inputmode="decimal" value="' + (k.v ? String(k.v).replace(".", ",") : "") + '"') : "") + "</section>");
    }
    $("co_form").innerHTML = h.join("");
    if (foco && app.querySelector(foco)) app.querySelector(foco).focus({ preventScroll: true });
    resultadoConsulta();
  }
  function resultadoConsulta() {
    var el = $("previo"), b = borrador, p = b.parcela, s = b.sector, k = b.co, n = [], g = "";
    if (!el || !$("co_notas")) return;
    function pon(et, gr, det) { el.innerHTML = (et ? "<span>" + et + "</span>" : "") + "<strong>" + gr + "</strong>" + (det ? '<span class="suave">' + det + "</span>" : ""); }
    $("co_notas").innerHTML = "";
    if (p.lat === null || !s) return pon("", t("co_falta"), t(p.lat === null ? "co_falta_sitio" : "co_falta_cultivo"));
    if ($("copa_falta")) $("copa_falta").hidden = S.cubre(s) > 0;
    if ($("cubre")) $("cubre").textContent = s.c ? t("copa_cubre", { p: fmt(S.cubre(s), 0) }) : "";
    var no = sinDatos(p); if (no) return pon("", titular({ estado: no }), cantidad({ estado: no }, s));
    var reg = regionDe(p), d = datos[reg.id], x = S.consulta(d, reg, p, k.q ? s : Object.assign({}, s, { q: 0 }), diaHoy(d), k.ya && k.v ? k.q ? { horas: k.v } : { mm: k.v } : null);
    var hasta = t(x.regado ? "co_queda" : "co_hasta", { f: fecha(d.dias_semana[6], true) }), lm = x.falta === undefined ? "" : t("co_lm", { l: fmt(x.falta, x.falta < 10 ? 1 : 0) });
    if (x.estado === "riega") pon(hasta, t(x.n === 1 ? "riego" : "riegos", { n: x.n, h: horas(x.minutos) }), (tandasTxt(x.minutos, x) ? t("cada_tandas", { x: tandasTxt(x.minutos, x) }) + " " : "") + t("co_son", { l: lm }) + (x.regado ? "" : " " + cantidad(x, s) + "."));
    else if (x.estado === "sin_caudal") pon(hasta, lm, t(k.q ? "co_pon_q" : "co_sin_q", { p: Math.round(x.eficiencia * 100) }));
    else pon("", titular(x), x.estado === "sin_fecha" ? t("co_fecha") : cantidad(x, s));
    if (x.estado === "acabado") el.innerHTML += '<button type="button" class="boton" data-a="co_sigue">' + t("si_sigue") + "</button>";
    var av = avisoHoras(x); if (av) n.push('<p class="ojo-t">' + av + "</p>");
    if (x.etc !== undefined) {
      if (k.ya && !k.v) n.push('<p class="ojo-t">' + t("co_ya_falta") + "</p>");
      if (k.q && s.q) n.push('<p class="aviso peq">' + t("co_marco") + "</p>");
      if (x.adulto) n.push('<p class="aviso peq"><strong>' + t("adulto_t") + "</strong> " + t("adulto") + "</p>");
      if (!S.sueloDicho(s)) n.push('<p class="aviso peq">' + t("suelo_nose") + "</p>");
      if (x.provisional) n.push('<p class="aviso peq">' + t("provisional") + "</p>");
      n.push('<p class="aviso peq"><strong>' + t(!x.conError ? "ojo_t" : reg.estado !== "comprobada" ? "exp_t" : "ok_t") + "</strong> " + (x.conError ? reg.estado !== "comprobada" ? errores(reg, "et0_prevista") : t("ok") : t("co_ojo", { a: fmt(x.punto.alt, 0) })) + "</p>");
      g = '<p class="suave peq">' + t("co_pie") + "</p>";
    }
    $("co_notas").innerHTML = avisosIndice(false) + fechaDatosHTML([p]) + n.join("") + g + '<button type="button" class="boton" data-a="co_guardar">' + t("co_guardar") + "</button>";
  }

  // ------------------------------------------------------------ cuaderno
  // Cada marca tiene su forma, para no depender del color
  var MARCAS = { riego: "M12 3c4 5 7 8.500 7 12a7 7 0 0 1-14 0c0-3.500 3-7 7-12z", siembra: "M12 21V11M12 12C12 7 8 5 3 5c0 5 4 7 9 7zM12 10c0-4 3-6 9-6 0 5-4 7-9 7",
    cosecha: "M3 10h18l-2.500 10h-13zM7 10a5 5 0 0 1 10 0", tarea: "M4 4h16v16H4z", hecha: "M4 12.500l5.500 5.500L20 6.500", fin: "M6 21V4h13l-4 4.500 4 4.500H6", otro: "M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10" };
  var MARCA_DE = { riego: "riego", siembra: "siembra", cosecha: "cosecha", empieza: "cosecha", tarea: "tarea", fin: "fin" }, ORDEN = ["riego", "siembra", "cosecha", "tarea", "fin", "otro"];
  function marcaSVG(k, tam) { return '<svg class="marca m-' + k + '" aria-hidden="true" width="' + tam + '" height="' + tam + '" viewBox="0 0 24 24"><path d="' + MARCAS[k] + '"/></svg>'; }
  function claseDe(a) { return MARCA_DE[a.tipo] || "otro"; }
  function marcaDe(a) { return a.tipo === "tarea" && a.hecha ? "hecha" : claseDe(a); }

  function hitosTodos() { var hoy = hoyMadrid(); return parcelas.reduce(function (l, p) { return l.concat(S.hitos(p, hoy)); }, []); }
  function delFiltro(l) { return l.filter(function (a) { return !filtro || !a.parcela || a.parcela === filtro; }); }      // lo que es de toda la finca sale siempre
  function todaFinca() { return t(S.fincas(parcelas).filter(function (g) { return g.nombre; }).length > 1 ? "ta_todas" : "ta_toda"); }
  // Lo principal de un apunte y donde es, sin escapar
  function queDe(a) {
    return a.tipo === "riego" ? horas(Math.round(a.min)) + " · " + fmt(a.mm * 10, 0) + "\u00a0m³/ha" : a.tipo === "lluvia" ? fmt(a.mm, 1) + "\u00a0mm" : a.tipo === "abono" ? a.producto + (a.kgha ? " · " + fmt(a.kgha, a.kgha % 1 ? 1 : 0) + "\u00a0kg/ha" : "") :
      a.tipo === "cosecha" ? (a.kg ? fmt(a.kg, a.kg % 1 ? 1 : 0) + " kg" : T[lang].cultivos[a.cultivo] || t("t_cosecha")) : a.tipo === "nota" || a.tipo === "tarea" ? a.texto : T[lang].cultivos[a.cultivo] || "";
  }
  function dondeDe(a) { return a.parcela ? a.parcela + (a.cultivo ? " · " + (T[lang].cultivos[a.cultivo] || "") : "") : a.tipo === "tarea" ? todaFinca() : ""; }
  function casillaHTML(a, lista) {
    return '<button type="button" class="casilla-t" data-a="tarea" data-i="' + a.id + '" data-k="t' + lista + a.id + '" aria-pressed="' + !!a.hecha + '" aria-label="' + t("ta_marca", { q: esc(a.texto) }) + '"><svg aria-hidden="true" width="30" height="30" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="4"/>' +
      (a.hecha ? '<path d="M7 12.500l3.500 3.500 6.500-7"/>' : "") + "</svg></button>";
  }
  // Nota y comentario de una tarea, y si lleva foto. La foto se ve al abrirla
  function extraHTML(a) {
    return [a.nota, a.cierre].filter(Boolean).map(function (x) { return '<span class="peq">' + esc(x) + "</span>"; }).join("") + (a.foto || a.fotoc ? '<span class="peq suave">' + t("fo_con") + "</span>" : "");
  }
  // Un apunte en una fila. Lo que sale de la zona (siembra, fin de ciclo) se corrige alli: no se borra aqui
  function apunteHTML(a, conFecha, conCasilla) {
    var q = queDe(a), et = t("t_" + (a.tipo === "tarea" && a.hecha ? "hecha" : a.tipo));
    return '<li' + (a.tipo === "tarea" && a.hecha && conCasilla ? ' class="tachada"' : "") + ">" + (a.tipo === "tarea" && conCasilla ? casillaHTML(a, "d") : marcaSVG(marcaDe(a), 24)) + '<div><span class="suave peq">' + (conFecha ? fecha(a.fecha, true) + " · " : "") + et + "</span><strong>" + esc(q) + '</strong><span class="peq">' +
      esc(a.id ? dondeDe(a) : a.parcela) + (conFecha && a.id && a.sigpac ? " · SIGPAC " + a.sigpac : "") + "</span>" + ((a.tipo === "abono" || a.tipo === "cosecha") && a.texto ? '<span class="peq">' + esc(a.texto) + "</span>" : "") + extraHTML(a) + (a.tipo === "fin" ? '<span class="peq">' + t("c_fin") + "</span>" : "") + "</div>" +
      (a.tipo === "tarea" ? '<a class="ver-z no-papel" href="#/cuaderno/tarea/' + a.id + '" aria-label="' + t("ta_ver_t") + ": " + esc(q) + '">' + t("c_ver") + "</a>" : a.id ? '<button type="button" class="no-papel" data-a="borrar_apunte" data-i="' + a.id + '" data-k="x' + a.id + '" aria-label="' + t(armado === "x" + a.id ? "seguro" : "borrar_a") + ": " + esc(q) + '">' + t(armado === "x" + a.id ? "seguro" : "borrar_a") + "</button>" :
        '<a class="ver-z no-papel" href="#/p/' + a.p + "/" + a.i + '" aria-label="' + t("c_ver_z") + ": " + esc(q) + '">' + t("c_ver") + "</a>") + "</li>";
  }
  function nombreMes(ym) { return mayus(new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(ym + "-01T12:00:00Z"))); }
  function diaLargo(f) { return new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(f + "T12:00:00Z")).replace(",", ""); }

  function cuaderno(r) {
    var ps = {}, h = ['<h1>' + t("b_cuaderno") + "</h1>"], todo = apuntes.concat(hitosTodos());
    todo.forEach(function (a) { if (a.parcela) ps[a.parcela] = 1; });
    var nombres = Object.keys(ps).sort(); if (filtro && !ps[filtro]) filtro = "";
    if (aviso) h.push('<p class="sello" role="status">' + esc(aviso) + "</p>");
    var c = apuntes.filter(function (a) { return a.id === cerrada && a.hecha; })[0];
    if (c && !aviso) h.push('<p class="sello cerrada" role="status"><span>' + t("ta_cerrada") + '</span> <a href="#/cuaderno/tarea/' + c.id + '">' + t("ta_mas") + "</a></p>");
    if (!parcelas.length) h.push("<p>" + t("cua_sin_parcela") + '</p><a class="boton lleno" href="#/nueva">' + t("anadir") + "</a>");
    if (parcelas.length || apuntes.length) {
      h.push('<nav class="vistas no-papel" aria-label="' + t("b_cuaderno") + '">' + [["c_mes", "#/cuaderno", !r.lista], ["c_lista", "#/cuaderno/lista", r.lista]].map(function (x) { return '<a class="op" href="' + x[1] + '"' + (x[2] ? ' aria-current="page"' : "") + ">" + t(x[0]) + "</a>"; }).join("") + "</nav>");
      if (nombres.length > 1) h.push('<label class="filtro no-papel" for="filtro">' + t("parcela") + '<select id="filtro" data-k="filtro"><option value="">' + t("todas") + "</option>" + nombres.map(function (n) { return '<option' + (n === filtro ? " selected" : "") + ' value="' + esc(n) + '">' + esc(n) + "</option>"; }).join("") + "</select></label>");
      h.push((r.lista ? listaCuaderno : mesCuaderno)(delFiltro(todo)));
      h.push('<a class="boton no-papel" href="#/cuaderno/informe">' + t("inf_t") + "</a>");
    }
    h.push('<p class="aviso peq">' + t("cua_aviso") + "</p>");
    app.innerHTML = h.join("");
  }
  // Lo hecho hasta hoy, de lo ultimo a lo primero. Las tareas por hacer estan en la vista de mes
  function listaCuaderno(l) {
    var hoy = hoyMadrid(), mes = "", h = [];
    l = Q.ordenar(l.filter(function (a) { return a.fecha <= hoy && a.tipo !== "fin" && (a.tipo !== "tarea" || a.hecha); }));
    if (!l.length) return '<p class="suave">' + t("cua_vacio") + "</p>";
    l.forEach(function (a) {
      var m = a.fecha.slice(0, 7);
      if (m !== mes) { h.push((mes ? "</ul>" : "") + '<h2 class="mes">' + nombreMes(m) + '</h2><ul class="apuntes">'); mes = m; }
      h.push(apunteHTML(a, true, false));
    });
    return h.join("") + '</ul><div class="dos no-papel"><button type="button" class="boton" data-a="csv">' + t("csv") + '</button><button type="button" class="boton" data-a="imprimir">' + t("imprimir") + "</button></div>";
  }
  function mesCuaderno(l) {
    var hoy = hoyMadrid(), sel = diaCua || hoy, ym = mesCua || sel.slice(0, 7), m = Q.mes(ym), por = {}, h = [];
    Q.ordenar(l).reverse().forEach(function (a) { (por[a.fecha] = por[a.fecha] || []).push(a); });
    h.push('<section class="mes-c"><div><button type="button" data-a="c_mes" data-n="-1" data-k="m-" aria-label="' + t("c_antes") + '">‹</button><h2 aria-live="polite">' + nombreMes(ym) + '</h2><button type="button" data-a="c_mes" data-n="1" data-k="m+" aria-label="' + t("c_despues") + '">›</button></div><div class="dias-c">' +
      t("c_dias").map(function (x) { return '<span aria-hidden="true">' + x + "</span>"; }).join("") + m.dias.map(function (f, i) {
        var x = por[f] || [], hay = ORDEN.filter(function (k) { return x.some(function (a) { return claseDe(a) === k; }); });
        var tipos = x.map(function (a) { return t("t_" + (a.tipo === "tarea" && a.hecha ? "hecha" : a.tipo)); }).filter(function (v, j, y) { return y.indexOf(v) === j; });
        return '<button type="button"' + (f === hoy ? ' class="hoy-c" aria-current="date"' : "") + (i ? "" : ' style="grid-column-start:' + (m.hueco + 1) + '"') + ' data-a="c_dia" data-f="' + f + '" data-k="d' + f + '" aria-pressed="' + (f === sel) + '" aria-label="' + diaLargo(f) + (x.length ? ": " + t(x.length === 1 ? "c_uno" : "c_varios", { n: x.length }) + " (" + tipos.join(", ") + ")" : "") + '"><b>' + (i + 1) + "</b><span>" +
          hay.map(function (k) { return marcaSVG(k === "tarea" && x.every(function (a) { return a.tipo !== "tarea" || a.hecha; }) ? "hecha" : k, 14); }).join("") + "</span></button>";
      }).join("") + '</div><ul class="ley-c">' + ORDEN.map(function (k, i) { return "<li>" + marcaSVG(k, 15) + t("c_ley")[i] + "</li>"; }).join("") + "</ul></section>");
    var x = por[sel] || [];
    h.push('<section><h2 aria-live="polite">' + (sel === hoy ? t("c_hoy", { d: diaLargo(sel) }) : mayus(diaLargo(sel))) + "</h2>" + (x.length ? '<ul class="apuntes">' + x.map(function (a) { return apunteHTML(a, false, true); }).join("") + "</ul>" : '<p class="suave">' + t("c_nada") + "</p>") +
      (parcelas.length ? '<a class="boton lleno" href="#/cuaderno/' + (sel > hoy ? "nuevo/tarea" : "apuntar") + '">+ ' + t(sel > hoy ? "c_tarea" : "c_apuntar") + "</a>" : "") + "</section>");
    var pe = Q.pendientes(l, recientes);
    if (pe.length) h.push("<section><h2>" + t("ta_pend") + '</h2><ul class="apuntes">' + pe.map(function (a) {
      var tarde = a.fecha < hoy && !a.hecha;
      return "<li" + (a.hecha ? ' class="tachada"' : "") + ">" + casillaHTML(a, "p") + '<a class="ir-t" href="#/cuaderno/tarea/' + a.id + '" data-k="i' + a.id + '"><span><strong>' + esc(a.texto) + '</strong><span class="peq">' + esc(dondeDe(a)) + "</span></span><span" + (tarde ? ' class="c-falta"' : a.fecha === hoy ? ' class="c-toca"' : ' class="suave"') + ">" +
        (tarde ? "<span>" + t("ta_atras") + "</span>" : "") + (a.fecha === hoy ? mayus(t("llu_hoy")) : a.fecha === new Date(Date.parse(hoy) + 864e5).toISOString().slice(0, 10) ? mayus(t("i_manana")) : fecha(a.fecha, true)) + "</span></a></li>";
    }).join("") + "</ul></section>");
    return h.join("");
  }
  function elegirApunte() {
    if (!parcelas.length) return ir("#/cuaderno", true);
    var hoy = hoyMadrid(), f = diaCua && diaCua <= hoy ? diaCua : hoy;
    app.innerHTML = volver("#/cuaderno", t("b_cuaderno")) + "<h1>" + t("c_que") + '</h1><p class="suave">' + (f === hoy ? t("c_hoy", { d: diaLargo(f) }) : mayus(diaLargo(f))) + '</p><div class="elige-a">' + ["riego", "tarea", "cosecha", "siembra", "abono", "nota"].map(function (k) {
      return '<a href="#/cuaderno/' + (k === "siembra" ? k : "nuevo/" + k) + '">' + marcaSVG(MARCA_DE[k] || "otro", 28) + t("t_" + k) + "</a>";
    }).join("") + "</div>";
  }
  // La siembra no es un apunte: es la fecha de la zona. Con el cultivo en el campo se abre la zona, donde se da por terminado
  function siembras() {
    var hoy = hoyMadrid(), l = parcelas.reduce(function (n, p) { return n.concat(p.sectores.map(function (s, i) { return { p: p, s: s, i: i }; })); }, []).filter(function (x) { return C.ANUALES[x.s.cultivo] && !x.s.varios; });
    app.innerHTML = volver("#/cuaderno/apuntar", t("c_que")) + "<h1>" + t("si_t") + "</h1><p>" + t(l.length ? "si_det" : "si_nada") + "</p>" + (l.length ? '<div class="caja">' + l.map(function (x) {
      var fin = x.s.fin && x.s.fin > x.s.inicio && x.s.fin <= hoy, campo = x.s.inicio && !fin;
      return '<a class="fila-p" href="#/p/' + x.p.id + (campo ? "/" : "/cultivo/") + x.i + '"><span class="cuerpo"><strong class="nom">' + nombreSector(x.p, x.i) + " · " + esc(x.p.nombre) + '</strong><span class="suave">' + (campo ? t("si_en", { f: fecha(x.s.inicio, true) }) : t(fin ? "si_libre" : "si_sin")) + "</span></span></a>";
    }).join("") + "</div>" : "");
  }
  // ---- foto de una tarea. fotoF: null, sin tocar; "", quitada; "data:...", nueva
  function fotoHTML(id) {
    return '<div class="foto"><div id="foto_v">' + (id ? imagenHTML(id, "fo_altc") : "") + '</div><label class="boton" for="a_foto"><span id="foto_b">' + t(id ? "fo_otra" : "fo_pon") + '</span><input type="file" id="a_foto" accept="image/*" class="oculto"></label><button type="button" class="boton plano rojo" id="foto_q" data-a="foto_quita"' + (id ? "" : " hidden") + ">" + t("fo_quita") + '</button><p id="foto_e" class="suave peq" role="status">' + t("fo_det") + "</p></div>";
  }
  function imagenHTML(id, alt) { return '<img data-foto="' + id + '" alt="' + t(alt) + '">'; }
  function traerFotos() {
    var l = [].slice.call(app.querySelectorAll("img[data-foto]")); if (!l.length) return;
    F.leer(l.map(function (e) { return e.getAttribute("data-foto"); })).catch(function () { return {}; }).then(function (o) {
      l.forEach(function (e) {
        var u = o[e.getAttribute("data-foto")];
        if (u) { e.src = u; return; }
        var q = document.createElement("p"); q.className = "suave peq"; q.textContent = t("fo_falta"); if (e.parentNode) e.parentNode.replaceChild(q, e);
      });
    });
  }
  function ponFoto(u) {
    fotoF = u; $("foto_v").innerHTML = u ? '<img alt="' + t("fo_alt") + '">' : ""; if (u) $("foto_v").firstChild.src = u;
    $("foto_b").textContent = t(u ? "fo_otra" : "fo_pon"); $("foto_q").hidden = !u; $("foto_e").textContent = t("fo_det"); $("falta").textContent = "";
  }
  function leerFoto(e) {
    var f = e.files[0]; if (!f) return;
    e.value = ""; $("foto_e").textContent = t("fo_espera"); ocupado(true);
    F.reducir(f).then(function (u) { if (e.isConnected) ponFoto(u); }, function () { if (e.isConnected) $("foto_e").textContent = t("fo_mal"); }).then(function () { ocupado(false); });
  }
  // Mientras se prepara o se guarda una foto no se puede guardar dos veces ni sin ella
  function ocupado(si) { app.querySelectorAll("[data-guarda]").forEach(function (b) { b.disabled = si; }); }
  // Primero la foto y despues el apunte: si no cabe, no queda una tarea que diga que la tiene. `listo(id)`: el de la foto nueva, o ""
  function conFoto(listo) {
    if (!fotoF) return listo("");
    var id = nuevoId(), o = {}; o[id] = fotoF; ocupado(true);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    F.guardar(o).then(function () { listo(id); }, function () { ocupado(false); if ($("falta")) $("falta").textContent = t("fo_no"); });
  }
  function sinFotos(ids) { if (ids.length) F.borrar(ids).catch(function () {}); }

  function verTarea(r) {
    var a = apuntes.filter(function (x) { return x.id === r.id && x.tipo === "tarea"; })[0], h = [volver("#/cuaderno", t("b_cuaderno"))];
    fotoF = null;
    if (!a) { app.innerHTML = h[0] + "<h1>" + t("ta_una") + "</h1><p>" + t("ta_no_esta") + "</p>"; return; }
    h.push("<h1>" + esc(a.texto) + '</h1><p class="suave">' + mayus(diaLargo(a.fecha)) + "<br>" + esc(dondeDe(a)) + "</p>");
    if (aviso) h.push('<p class="sello" role="status">' + esc(aviso) + "</p>");
    if (a.nota) h.push('<p class="nota-t">' + esc(a.nota) + "</p>");
    if (a.foto) h.push('<div class="foto">' + imagenHTML(a.foto, "fo_alt") + "</div>");
    h.push("<section><h2>" + t(a.hecha ? "t_hecha" : "ta_cerrar") + '</h2><label class="campo" for="a_cierre">' + t("ta_cierre") + '<textarea id="a_cierre" rows="2" maxlength="300">' + esc(a.cierre || "") + "</textarea></label>" + fotoHTML(a.fotoc || "") +
      '<p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-guarda data-a="cerrar">' + t(a.hecha ? "ta_guarda" : "ta_hecho") + "</button></section>");
    if (a.hecha) h.push('<button type="button" class="boton" data-guarda data-a="cerrar" data-abre>' + t("ta_abre") + "</button>");
    h.push('<button type="button" class="boton plano rojo" data-guarda data-a="borrar_apunte" data-i="' + a.id + '" data-k="x' + a.id + '">' + t("ta_borra") + "</button>");
    app.innerHTML = h.join("");
    traerFotos();
  }
  function formApunte(r) {
    if (!parcelas.length || (r.tipo === "riego" && !parcelas.some(function (p) { return p.sectores.some(function (s) { return !s.varios; }); }))) return ir(parcelas.length ? "#/p/" + parcelas[0].id + "/arboles" : "#/cuaderno", true);
    var h = [volver(r.p ? "#/p/" + r.p.id + "/" + r.i : "#/cuaderno", r.p ? r.p.nombre : t("b_cuaderno")) + "<h1>" + t("n_" + r.tipo) + "</h1>"], hoy = hoyMadrid(), sug = null, tarea = r.tipo === "tarea";
    if (tarea) h.push(campo("a_txt", t("ta_que"), 'maxlength="120"') + '<div class="ideas">' + t("ta_ideas").map(function (x) { return '<button type="button" class="op" data-a="idea">' + x + "</button>"; }).join("") + "</div>");
    if (r.p) {
      var s = r.p.sectores[r.i], x = planDe(r.p, s); sug = x.estado === "riega" ? x.minutos : null;
      h.push('<p class="suave">' + esc(r.p.nombre) + " · " + T[lang].cultivos[s.cultivo] + "</p>");
    } else h.push('<label class="campo" for="a_donde">' + t("a_donde") + '<select id="a_donde">' + (tarea ? '<option value="">' + todaFinca() + "</option>" : "") + parcelas.map(function (p) {
      return p.sectores.map(function (s, i) { return s.varios ? "" : '<option value="' + p.id + "/" + i + '">' + esc(p.nombre) + " · " + T[lang].cultivos[s.cultivo] + (p.sectores.length > 1 ? " " + (i + 1) : "") + "</option>"; }).join("") + (r.tipo !== "riego" && (hayArboles(p) || hayVarios(p) || !p.sectores.length) ? '<option value="' + p.id + '/a">' + esc(p.nombre) + " · " + t("ar_t") + "</option>" : "");
    }).join("") + "</select></label>");
    var f = r.p || !diaCua || (!tarea && diaCua > hoy) ? hoy : diaCua;      // el dia elegido en el calendario
    h.push('<label class="campo" for="a_fecha">' + t("a_fecha") + '<input type="date" id="a_fecha"' + (tarea ? "" : ' max="' + hoy + '"') + ' value="' + f + '"></label>');
    if (r.tipo === "riego") h.push('<div class="dos">' + campo("a_h", t("a_h"), 'inputmode="numeric" value="' + (sug ? Math.floor(sug / 60) : "") + '"') + campo("a_m", t("a_m"), 'inputmode="numeric" value="' + (sug ? sug % 60 : "") + '"') + "</div>" + (sug ? '<p class="suave peq">' + t("a_sug") + "</p>" : ""));
    if (r.tipo === "abono") h.push(campo("a_prod", t("a_prod"), 'maxlength="80"') + campo("a_kg", t("a_kg"), 'inputmode="decimal"'));
    if (r.tipo === "cosecha") h.push(campo("a_kilos", t("co_kg"), 'inputmode="decimal" maxlength="12"'));
    if (r.tipo !== "riego" && !tarea) h.push('<label class="campo" for="a_txt">' + t(r.tipo === "nota" ? "t_nota" : "a_obs") + '<textarea id="a_txt" rows="3" maxlength="300"></textarea></label>');
    fotoF = null;
    if (tarea) h.push('<label class="campo" for="a_nota">' + t("ta_nota") + '<textarea id="a_nota" rows="2" maxlength="300"></textarea></label>' + fotoHTML(""));
    h.push('<p id="falta" class="ojo-t" role="alert"></p><button type="button" class="boton lleno" data-guarda data-a="apuntar">' + t("guardar") + "</button>" + (tarea ? '<button type="button" class="boton" data-guarda data-a="apuntar" data-cal>' + t("ta_cal") + '</button><p class="suave peq">' + t("ta_cal_det") + "</p>" : ""));
    app.innerHTML = h.join("");
  }

  // ------------------------------------------------------------ informe de campania (informe.js)
  var inf = { de: "", a: "", p: "" };          // periodo y parcela elegidos; vacio: del 1 de enero a hoy y todas
  function informePeriodo() { var hoy = hoyMadrid(); return { de: inf.de || hoy.slice(0, 4) + "-01-01", a: inf.a || hoy }; }
  function m3ha(mm) { return fmt(mm * 10, 0) + "\u00a0m³/ha"; }
  function fechaLarga(f) { return new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(f + "T12:00:00Z")); }
  function informeDatos() {
    var x = informePeriodo(), hoy = hoyMadrid(), lunes = new Date(Date.parse(hoy) - (new Date(hoy + "T12:00:00Z").getUTCDay() + 6) % 7 * 864e5).toISOString().slice(0, 10);
    return IN.calcular({ apuntes: apuntes, semanas: semanas, hitos: hitosTodos().filter(function (h) { return h.fecha <= hoy; }), de: x.de, a: x.a, lunes: lunes,
      m2: function (id, s) { var p = parcelas.filter(function (q) { return q.id === id; })[0]; return p ? m2Regados(p, s) : 0; } });
  }
  /* Las mismas lineas para la pantalla, el papel y el mensaje: [{ t, sub, l: [{ t, filas: [[dato, valor]], sem: [[semana, valor]], peq }] }]. Sin escapar */
  function informeBloques() {
    return informeDatos().map(function (x) {
      var p = parcelas.filter(function (q) { return q.id === x.p; })[0], l = [], con = x.cultivos.filter(function (y) { return y.n; });
      if (!x.p) return { p: "", t: todaFinca(), sub: "", l: [], x: x };
      x.cultivos.forEach(function (y) {
        var i = p ? indiceDe(p, y.s) : -1, nom = T[lang].cultivos[y.cultivo] || t("inf_general"), f = [], b;
        if (i >= 0 && p.sectores[i].cultivo === y.cultivo) nom = desescapa(nombreSector(p, i));
        else if (y.cultivo && p) nom += " (" + t("inf_antes") + ")";
        if (y.siembra) f.push([t("li_inicio"), fechaLarga(y.siembra)]);
        if (y.acaba) f.push([t("inf_acaba"), fechaLarga(y.acaba)]);
        if (y.n) f.push([t("inf_riegos"), fmt(y.n, 0) + " · " + horas(Math.round(y.min))], [t("inf_agua"), (y.m3 === null ? "" : m3(y.m3) + " · ") + m3ha(y.mm)]);
        else if (y.semanas.length) f.push([t("inf_riegos"), t("inf_ninguno")]);
        if (y.cosechas) f.push([t("inf_cosecha"), y.kg ? fmt(y.kg, y.kg % 1 ? 1 : 0) + "\u00a0kg" : t("inf_sin_kg")]);
        b = { t: nom, filas: f, sem: y.semanas.map(function (w) { return [t("semana", { a: fecha(w.l, true), b: fecha(domingo(w.l), true) }), t("inf_sem", { r: fmt(w.rec * 10, 0), g: fmt(w.reg * 10, 0) }), cambios(w.h)]; }) };
        if (y.semanas.length) f.push([t("inf_rec", { n: y.semanas.length }), m3ha(y.rec)], [t("inf_reg"), m3ha(y.reg)]);
        else if (y.n) b.peq = t("inf_sin_rec");
        l.push(b);
      });
      if (x.manguera) l.push({ t: t("inf_sueltos"), filas: [[t("inf_agua"), m3(x.manguera / 1000)]], sem: [] });
      if (con.length + (x.manguera ? 1 : 0) > 1 && con.every(function (y) { return y.m3 !== null; })) l.push({ t: t("inf_total"), filas: [[t("inf_agua"), m3(con.reduce(function (n, y) { return n + y.m3; }, x.manguera / 1000))]], sem: [] });
      return { p: x.p, t: p ? p.nombre : x.parcela, sub: x.sigpac ? "SIGPAC " + x.sigpac : "", l: l, x: x };
    }).map(function (b) {
      function lista(k, et, v) { if (b.x[k].length) b.l.push({ t: t(et), filas: b.x[k].map(function (a) { return [fecha(a.fecha, true), v(a)]; }), sem: [] }); }
      lista("abonos", "inf_abonos", function (a) { return [queDe(a), T[lang].cultivos[a.cultivo], a.texto].filter(Boolean).join(" · "); });
      if (b.x.lluvia.n) b.l.push({ t: t("inf_lluvia"), filas: [[t("inf_lluvia_n", { n: b.x.lluvia.n }), fmt(b.x.lluvia.mm, 1) + "\u00a0mm"]], sem: [] });
      lista("tareas", "inf_tareas", function (a) { return [a.texto, a.nota, a.cierre].filter(Boolean).join(" · "); });
      lista("notas", "inf_notas", function (a) { return a.texto; });
      delete b.x; return b;
    });
  }
  // Lo que fue diciendo la app esa semana, con el dia y la version. Con una sola cifra basta la fecha
  function cambios(h) {
    var l = h.filter(function (x) { return x[0]; }), v = l.map(function (x) { return x[1]; }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    if (!l.length) return "";
    return (h.length > 1 ? t("inf_cambios", { x: h.map(function (x) { return fmt(x[2] * 10, 0) + (x[0] ? " (" + cuando(x[0]) + ")" : ""); }).join(" · ") }) : t("inf_visto", { f: cuando(l[0][0]) })) + " " + t("inf_version", { v: v.join(", ") });
  }
  function cuando(x) { return new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }).format(new Date(x)); }
  function domingo(l) { return new Date(Date.parse(l) + 6 * 864e5).toISOString().slice(0, 10); }
  function desescapa(h) { var e = document.createElement("textarea"); e.innerHTML = h; return e.value; }
  function informeTexto(l) {
    var x = informePeriodo();
    return [t("inf_t") + "\n" + t("inf_de_a", { a: fechaLarga(x.de), b: fechaLarga(x.a) })].concat(l.map(function (b) {
      return b.t.toUpperCase() + (b.sub ? "\n" + b.sub : "") + b.l.map(function (y) { return "\n\n" + y.t + y.filas.map(function (f) { return "\n- " + f[0] + ": " + f[1]; }).join("") + (y.peq ? "\n" + y.peq : ""); }).join("");
    }), [T[lang].inf_notas_pie.join("\n")]).join("\n\n");
  }
  function informe() {
    var x = informePeriodo(), mal = x.de > x.a, l = mal ? [] : informeBloques(), hay = l.filter(function (b) { return b.p; });
    if (inf.p && !hay.some(function (b) { return b.p === inf.p; })) inf.p = "";
    if (inf.p) l = l.filter(function (b) { return b.p === inf.p; });
    app.innerHTML = volver("#/cuaderno", t("b_cuaderno")) + "<h1>" + t("inf_t") + '</h1><p class="suave no-papel">' + t("inf_ay") + "</p>" +
      '<div class="fechas-i no-papel"><label class="campo" for="inf_de">' + t("inf_desde") + '<input type="date" id="inf_de" data-k="inf_de" value="' + x.de + '"></label><label class="campo" for="inf_a">' + t("inf_hasta") + '<input type="date" id="inf_a" data-k="inf_a" value="' + x.a + '"></label></div>' +
      (hay.length > 1 ? '<label class="filtro no-papel" for="inf_p">' + t("parcela") + '<select id="inf_p" data-k="inf_p"><option value="">' + t("todas") + "</option>" + hay.map(function (b) { return '<option value="' + esc(b.p) + '"' + (b.p === inf.p ? " selected" : "") + ">" + esc(b.t) + "</option>"; }).join("") + "</select></label>" : "") +
      (mal ? '<p class="ojo-t" role="alert">' + t("inf_mal") + "</p>" : !l.length ? '<p role="status">' + t("inf_vacio") + "</p>" : '<p class="papel">' + t("inf_de_a", { a: fechaLarga(x.de), b: fechaLarga(x.a) }) + "</p>" +
        l.map(function (b) {
          return '<section class="inf"><h2>' + esc(b.t) + "</h2>" + (b.sub ? '<p class="suave peq">' + esc(b.sub) + "</p>" : "") + b.l.map(function (y) {
            return "<h3>" + esc(y.t) + '</h3><ul class="datos">' + y.filas.map(filaInforme).join("") + "</ul>" + (y.peq ? '<p class="suave peq">' + y.peq + "</p>" : "") +
              (y.sem.length ? "<details><summary>" + t("inf_semanas") + '</summary><div><ul class="datos">' + y.sem.map(filaInforme).join("") + "</ul></div></details>" : "");
          }).join("") + "</section>";
        }).join("") + '<div class="aviso peq">' + t("inf_notas_pie").map(function (q) { return "<p>" + q + "</p>"; }).join("") + "</div>" +
        '<p id="falta" class="sello no-papel" role="status" hidden></p><button type="button" class="boton lleno no-papel" data-a="inf_enviar">' + t(navigator.share ? "hoja_enviar" : "hoja_copiar") + '</button><button type="button" class="boton no-papel" data-a="imprimir">' + t("imprimir") + "</button>");
  }
  function filaInforme(f) { return "<li><span>" + esc(f[0]) + "</span><strong>" + esc(f[1]) + "</strong>" + (f[2] ? '<small class="suave">' + esc(f[2]) + "</small>" : "") + "</li>"; }
  // En papel, las semanas tambien se ven
  window.addEventListener("beforeprint", function () { if (ruta().v === "informe") app.querySelectorAll("details").forEach(function (d) { d.open = true; }); });

  // ------------------------------------------------------------ mas
  // Abre el correo del usuario con las preguntas. Solo lleva la version de la app y el idioma: nada de las parcelas ni del cuaderno
  function opinar() {
    var texto = t("op_correo").map(function (x) { return x + "\r\n\r\n\r\n"; }).join("") + t("op_version", { v: versionApp(), l: lang });
    return "mailto:" + CORREO + "?subject=" + encodeURIComponent(t("op_asunto")) + "&body=" + encodeURIComponent(texto);
  }
  function mas() {
    var q = "?lang=" + lang, ios = /iPhone|iPad|iPod/.test(navigator.userAgent), puesta = window.matchMedia("(display-mode: standalone)").matches, nube = hayNube(), hecha = fechaCopia();
    app.innerHTML = "<h1>" + t("b_mas") + "</h1>" + (aviso ? '<p class="sello" role="status">' + esc(aviso) + "</p>" : "") +
      (puesta ? "" : "<section><h2>" + t("instalar_t") + "</h2><p>" + t(ios ? "instalar_ios" : "instalar") + "</p>" + (instalar ? '<button type="button" class="boton" data-a="instalar">' + t("instalar_b") + "</button>" : ios ? "" : '<p class="suave peq">' + t("instalar_no") + "</p>") + "</section>") +
      '<section id="s_copia"><h2>' + t("copia_t") + "</h2><p>" + t("copia") + '</p><p id="copia_f" class="suave peq" hidden></p>' + (hecha ? '<p class="suave peq">' + t("copia_fecha", { f: hecha }) + "</p>" : "") +
      (nube ? '<button type="button" class="boton lleno" data-a="copia_nube">' + t("copia_nube") + "</button>" : "") + '<button type="button" class="boton" data-a="copia">' + t(nube ? "copia_aqui" : "copia_b") + '</button><label class="boton plano" for="restaura">' + t("copia_r") + '<input type="file" id="restaura" accept=".json,.txt,application/json,text/plain" class="oculto"></label>' +
      (nube ? "<details><summary>" + t("copia_como") + "</summary><div>" + t("copia_pasos").map(function (x) { return '<p class="peq">' + x + "</p>"; }).join("") + "</div></details>" : "") + "</section>" +
      '<section id="s_tecnico"><h2>' + t("mt_t") + "</h2><p>" + t("mt_ay") + '</p><div class="dos" role="group" aria-label="' + t("mt_t") + '">' + [["", "mt_no"], ["1", "mt_si"]].map(function (x) {
        return '<button type="button" class="op" data-a="tecnico" data-c="' + x[0] + '" data-k="mt' + x[0] + '" aria-pressed="' + (!!x[0] === tecnico) + '">' + t(x[1]) + "</button>";
      }).join("") + "</div>" + (tecnico ? '<p class="suave peq">' + t("mt_donde") + '</p><a class="boton" href="#/fichas">' + t("fl_t") + "</a>" : "") + "</section>" +
      "<section><h2>" + t("op_t") + "</h2><p>" + t("op_txt") + '</p><a class="boton" href="' + esc(opinar()) + '">' + t("op_b") + '</a><p class="suave peq">' + t("op_sin") + ' <strong class="correo">' + CORREO + "</strong></p></section>" +
      '<section class="enlaces"><h2>' + t("info_t") + '</h2><a href="info.html' + q + '">' + t("pie_web") + '</a><a href="' + WEB + q + '">' + t("pie_datos") + '</a><a href="' + WEB + q + '#marcador">' + t("pie_acierto") + '</a><a href="' + WEB + q + '#boletin">' + t("pie_boletin") + '</a><a href="privacidad.html' + q + '">' + t("pie_priv") + "</a></section>" +
      '<p class="suave peq">' + t("pie_priv_txt") + '</p><div class="suave peq">' + fuentes() + "</div>";
    if (nube) prepararCopia();
    var ids = F.de(apuntes);
    if (ids.length) F.leer(ids).then(function (o) {
      var e = $("copia_f"), n = Object.keys(o).length; if (!e || !n) return;
      e.hidden = false; e.textContent = t(n === 1 ? "fo_copia_una" : "fo_copia", { n: n, m: fmt(Math.max(.1, F.peso(o) / 1e6), 1) });
    }).catch(function () {});
  }
  var instalar = null;
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); instalar = e; if (ruta().v === "mas") pintar(); });
  function bajar(nombre, texto, tipo) {
    var u = URL.createObjectURL(new Blob([texto], { type: tipo })), a = document.createElement("a");
    a.href = u; a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 10000);
  }
  // ---- copia de seguridad. Sale solo por donde elija el usuario: descargada, o por el menu de compartir del movil a su Drive, iCloud...
  var lista = null;      // la del menu, ya montada: el navegador solo lo abre si se le llama nada mas tocar
  function nombreCopia() { return "mis-parcelas-" + hoyMadrid(); }
  // Las fotos van dentro. Si no se pueden leer, la copia sale igual y se dice
  function montarCopia() {
    var ids = F.de(apuntes);
    function texto(o) { return JSON.stringify(Object.assign({ v: 1, parcelas: parcelas, apuntes: apuntes, sueltos: sueltos, semanas: semanas, dias: historia }, ids.length ? { fotos: o } : {})); }
    return (ids.length ? F.leer(ids) : Promise.resolve({})).then(function (o) { return { x: texto(o), mal: false }; }, function () { return { x: texto({}), mal: true }; });
  }
  // Chrome no comparte ficheros .json: el mismo contenido va como .txt, que si admite
  function ficheroCopia(x) { return new File([x], nombreCopia() + ".txt", { type: "text/plain" }); }
  // Solo en moviles y tabletas: en un ordenador el menu de compartir no suele llevar a la nube
  function hayNube() {
    try { return !!navigator.share && !!navigator.canShare && window.matchMedia("(pointer: coarse)").matches && navigator.canShare({ files: [ficheroCopia("{}")] }); } catch (e) { return false; }
  }
  function prepararCopia() {
    var yo = lista = { c: null };
    yo.p = montarCopia().then(function (c) { c.f = ficheroCopia(c.x); yo.c = c; return c; });
    return yo;
  }
  function copiaHecha(c, k) {
    escribir(CLAVE_COPIA, hoyMadrid());
    aviso = [k ? t(k) : "", c.mal ? t("fo_copia_no") : ""].filter(Boolean).join(" ");
    if (ruta().v === "mas") pintar();
  }
  function fechaCopia() {
    var f = leer(CLAVE_COPIA);
    return IN.fechaOk(f) ? new Intl.DateTimeFormat(lang === "ca" ? "ca-ES" : "es-ES", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(f + "T12:00:00Z")) : "";
  }
  // Se avisa a los 30 dias de la ultima copia. Sin copia, o tras «Ahora no», se cuentan desde el dia apuntado en CLAVE_COPIA_AV
  function copiaVieja() {
    var hoy = hoyMadrid(), l = [leer(CLAVE_COPIA), leer(CLAVE_COPIA_AV)].filter(function (f) { return IN.fechaOk(f) && f <= hoy; }).sort();
    if (!l.length) { escribir(CLAVE_COPIA_AV, hoy); return false; }
    return Date.parse(hoy) - Date.parse(l[l.length - 1]) > 30 * 864e5;
  }
  function bajarCopia(c, k) { bajar(nombreCopia() + ".json", c.x, "application/json"); copiaHecha(c, k); }
  // Une la copia con lo que hay: lo de la copia manda si coincide el identificador
  function unir(a, b) { var m = {}; a.concat(b).forEach(function (x) { m[x.id] = x; }); return Object.keys(m).map(function (k) { return m[k]; }); }
  function restaurar(f) {
    f.text().then(function (x) {
      var j = JSON.parse(x), p = S.limpiar(j), q = Q.limpiar(j);
      if (!p.length && !q.length) throw new Error("vacia");
      parcelas = unir(parcelas, p); apuntes = unir(apuntes, q);
      semanas = IN.juntar(semanas, IN.limpiar(j)); escribir(CLAVE_SEMANAS, JSON.stringify({ v: 1, semanas: semanas }));
      guardarDias(H.unir(historia, H.limpiar(j.dias)));
      var ar = AR.limpiar(j); parcelas.forEach(function (x) { if (ar[x.id]) sueltos[x.id] = ar[x.id]; });
      aviso = guardar() && guardarApuntes() && guardarArboles() ? t("copia_ok", { p: p.length, a: q.length }) : t("no_guarda");
      var o = F.limpiar(j.fotos), n = Object.keys(o).length;
      if (n) return F.guardar(o).then(function () { aviso += t("fo_rec", { n: n }); }, function () { aviso += t("fo_rec_mal"); });
    }).catch(function () { aviso = t("copia_mal"); }).then(pintar);
  }

  // Otro cultivo, otra siembra u otra fase: lo marcado ya no vale. La historia del sector se queda
  function olvida(s) { ["sigue", "fin", "pleno", "cosecha"].forEach(function (k) { delete s[k]; }); }
  function leerCampo(inp) {
    var f = inp.getAttribute("data-f"), s = borrador.sector;
    if (f === "cri") { borrador.cri[inp.getAttribute("data-c")] = inp.value; pintaCri(); return; }
    if (f === "tope") s.tope = +inp.value;
    else if (f === "ldia") borrador.ldia = Math.min(+inp.value.split(",")[0].replace(/\D/g, "") || 0, 1e9);
    else if (f === "rvp") s.res = RV.conParte(s.res, +inp.value);
    else if (f === "envero") { var en = C.enveroOk(inp.value.slice(5)); if (en) s.envero = en; }
    else if (f === "kc") {
      var bien = true;                                       // se miran los doce: corregir uno no tapa el fallo de otro
      app.querySelectorAll("[data-f=kc]").forEach(function (x) { var v = parseFloat(x.value.replace(",", ".")); if (v >= 0 && v <= 2) s.kc[+x.getAttribute("data-m")] = v; else bien = false; });
      $("kc_mal").textContent = bien ? "" : t("kc_mal");
    }
    else if (f === "epoca") leerEpoca(inp);
    else if (f === "pleno") { if (inp.value && inp.value <= hoyMadrid()) s.pleno = inp.value; else delete s.pleno; }
    else if (f === "suelo" || f === "fase" || f === "inicio") {
      s[f] = inp.value;
      if (f !== "suelo") { olvida(s); if ($("f_pleno")) $("f_pleno").value = ""; }
      else if (borrador.tacto) {                             // elegido a mano: la prueba ya no es lo que manda
        delete borrador.tacto; $("gs_sale").textContent = "";
        app.querySelectorAll("[data-a=tacto]").forEach(function (b) { b.setAttribute("aria-pressed", "false"); });
      }
    }
    else {
      var v = parseFloat(inp.value.replace(",", ".")), max = +inp.getAttribute("data-max");
      v = isFinite(v) && v > 0 ? Math.min(v, max) : 0;
      if (f === "n") { v = Math.max(1, Math.min(7, Math.round(v))); if (v !== s.dias.filter(Boolean).length) s.dias = S.dias(v); }
      else s[f] = v;
      if (f === "c") {
        if (v) s.copa = 0; else delete s.c;
        app.querySelectorAll("[data-a=copa]").forEach(function (b) { b.setAttribute("aria-pressed", String(!v && s.copa === +b.getAttribute("data-c"))); });
      }
    }
    if (f === "prof") $("f_prof_mal").hidden = !s.prof || !!S.prof(s.prof);
    if (f === "ef") $("ef_mal").hidden = !s.ef || !!S.eficiencia(s.ef);
    previo();
  }

  function apunteDe(p, s, tipo, f, min) {
    return { id: nuevoId(), tipo: tipo, fecha: f, p: p.id, s: s ? s.id : "", parcela: p.nombre, cultivo: s ? s.cultivo : "", sigpac: p.sigpac ? p.sigpac.ref : "", min: min, mm: min ? Q.mm(S.instalacion(s), min) : 0, m2: min && s ? m2Regados(p, s.id) : 0 };
  }

  function sectorDe(e) {
    var p = parcelas.filter(function (x) { return x.id === e.getAttribute("data-p"); })[0], s = p && p.sectores[+e.getAttribute("data-i")];
    return s ? { p: p, s: s } : null;
  }

  function compartirTexto(x) {
    function dice(k) { var e = $("falta"); if (e) { e.hidden = false; e.textContent = t(k); } }
    function copiar() { return navigator.clipboard.writeText(x).then(function () { dice("hoja_copiada"); }); }
    Promise.resolve().then(function () { return navigator.share ? navigator.share({ text: x }) : copiar(); }).catch(function (e) { if (!e || e.name !== "AbortError") return Promise.resolve().then(copiar).catch(function () { dice("hoja_mal"); }); });
  }

  // ------------------------------------------------------------ acciones
  var A = {
    idioma: function () { lang = lang === "es" ? "ca" : "es"; escribir(CLAVE_IDIOMA, lang); pintar(); },
    tiempo_si: function () { tiempo.si = true; fallo = {}; escribir(CLAVE_TIEMPO, JSON.stringify(tiempo)); pintar(); },
    tiempo_otra: function () { fallo = {}; pintar(); },
    // Al dejarlo se borra tambien lo guardado
    tiempo_no: function () { tiempo = M.limpiar(null); try { localStorage.removeItem(CLAVE_TIEMPO); } catch (e) { guarda = false; } pintar(); window.scrollTo(0, 0); },
    ver: function (e) { ir("#/p/" + ruta().p.id + "/" + e.getAttribute("data-i"), true); },
    regaste: function (e) {
      var r = ruta(), s = r.p.sectores[r.i], k = e.getAttribute("data-c"), f = datos[regionDe(r.p).id].dias_pasada[0];
      s.reg = Object.assign({}, s.reg); if (k) s.reg[f] = k; else delete s.reg[f];
      guardar(); pintar();
    },
    debe: function () {
      var r = ruta(), s = r.p.sectores[r.i], f = datos[regionDe(r.p).id].dias_semana[0];
      if (s.mas === f) delete s.mas; else s.mas = f;
      guardar(); pintar();
    },
    dia: function (e) {
      var r = ruta(), s = r.p.sectores[r.i], j = +e.getAttribute("data-i");
      s.dias[j] = !s.dias[j];
      if (!s.dias.some(Boolean)) s.dias[j] = true;
      guardar(); pintar();
    },
    // Pone los dias propuestos para que quepa en el limite, en todas las zonas que haga falta
    cabe: function () {
      var o = cargaDia(ruta().p); if (!o || !o.mas) return;
      o.mas.forEach(function (x) { x.dias.forEach(function (j) { o.de[x.id].s.dias[j] = true; }); });
      aviso = guardar() ? "" : t("no_guarda"); pintar();
    },
    masdias: function (e) { var r = ruta(); r.p.sectores[r.i].dias = S.dias(+e.getAttribute("data-n")); aviso = guardar() ? "" : t("no_guarda"); pintar(); },
    // ¿Sigue en el campo? Dos respuestas, y las dos se pueden cambiar despues
    sigue: function () { var r = ruta(), s = r.p.sectores[r.i]; delete s.fin; s.sigue = hoyMadrid(); aviso = guardar() ? "" : t("no_guarda"); pintar(); },
    recogido: function () { var r = ruta(), s = r.p.sectores[r.i]; delete s.sigue; s.fin = hoyMadrid(); borrador = null; aviso = guardar() ? "" : t("no_guarda"); pintar(); },
    resembrar: function () { siembra = true; ir("#/p/" + ruta().p.id + "/cultivo/" + ruta().i); },
    // Cada mes se pone o se quita; el ultimo no se puede quitar
    ep_mes: function (e) {
      var r = ruta(), s = r.p.sectores[r.i], k = e.getAttribute("data-c"), x = epocaDe(r.p, s, k), v = (x ? x.m : 0) ^ (1 << +e.getAttribute("data-i"));
      if (!v) return;
      s.mes = Object.assign({}, s.mes); s.mes[k] = v; aviso = guardar() ? "" : t("no_guarda"); pintar();
    },
    ep_quita: function () { delete ruta().p.sectores[ruta().i].mes; aviso = guardar() ? "" : t("no_guarda"); pintar(); $("op_ep").querySelector("summary").focus({ preventScroll: true }); },
    li_pon: function (e) { ruta().p.sectores[ruta().i][e.getAttribute("data-c")] = hoyMadrid(); borrador = null; aviso = guardar() ? "" : t("no_guarda"); pintar(); },
    li_quita: function (e) { delete ruta().p.sectores[ruta().i][e.getAttribute("data-c")]; borrador = null; aviso = guardar() ? "" : t("no_guarda"); pintar(); },
    gps: function () {
      if (!navigator.geolocation) { lugar(t("ubic_no")); return; }
      navigator.geolocation.getCurrentPosition(function (g) { if ($("lugar")) situar(g.coords.latitude, g.coords.longitude); }, function () { if ($("lugar")) lugar(t("ubic_no")); }, { enableHighAccuracy: true, timeout: 15000 });
    },
    coords: function () {
      var la = parseFloat($("lat").value.replace(",", ".")), lo = parseFloat($("lon").value.replace(",", "."));
      if (isFinite(la) && isFinite(lo)) situar(la, lo); else lugar(t("fuera_zona"));
    },
    // Parcelas sin contorno guardado: se pide por su codigo SIGPAC o, si se situo a mano, por su punto. Solo si el usuario pulsa
    contorno: function () {
      var p = ruta().p, clave = location.hash, ref = p.sigpac ? p.sigpac.ref : "";
      aviso = t("sig_buscando"); pintar();
      pedirRecinto(ref ? "recinfo/" + ref.split(":").join("/") : "recinfobypoint/4326/" + p.lon.toFixed(5) + "/" + p.lat.toFixed(5)).then(function (r) {
        if (!r || (ref && r.sigpac.ref !== ref) || !r.sigpac.contorno) return t("sig_nada_c");
        var q = parcelas.filter(function (x) { return x.id === p.id; })[0];
        if (!q || (q.sigpac ? q.sigpac.ref : "") !== ref || q.lat !== p.lat || q.lon !== p.lon) return "";
        q.sigpac = r.sigpac;
        return guardar() ? t("sig_contorno_ok") : t("no_guarda");
      }).catch(function () { return t("sig_error_c"); }).then(function (x) { if (location.hash === clave) { aviso = x; pintar(); } });
    },
    sigpunto: function () { var b = borrador.parcela; sigpac("recinfobypoint/4326/" + b.lon.toFixed(5) + "/" + b.lat.toFixed(5), [b.lat, b.lon]); },
    sigcodigo: function () {
      var c = ["s_prov", "s_mun", "s_pol", "s_par", "s_rec"].map(function (i) { return parseInt($(i).value, 10); });
      if (c.some(function (n) { return !(n > 0); })) { lugar(t("sig_nada")); return; }
      sigpac("recinfo/" + [c[0], c[1], 0, 0, c[2], c[3], c[4]].join("/"));
    },
    suelo_zona: function (e) {
      var k = e.getAttribute("data-c");
      if (ruta().v === "arboles") { ponSueloArboles(ruta().p, k, ""); $("ar_s").focus({ preventScroll: true }); return; }
      delete borrador.tacto; borrador.sector.suelo = k; borrador.abierto = !borrador.sueloFuera; pintar(); $("f_suelo").focus({ preventScroll: true });
    },
    tacto: function (e) {
      var k = e.getAttribute("data-c");
      if (ruta().v === "arboles") { ponSueloArboles(ruta().p, S.TACTO[k], k); app.querySelector('[data-k="ts' + k + '"]').focus({ preventScroll: true }); return; }
      borrador.tacto = k; borrador.sector.suelo = S.TACTO[k]; borrador.abierto = !borrador.sueloFuera; pintar();
    },
    jardin: function (e) { var s = borrador.sector, k = e.getAttribute("data-c"); s.j = C.jardinDe(s.cultivo, s.j); s.j[k.charAt(0)] = +k.charAt(1); if (borrador.co) return formConsulta(); borrador.abierto = opAbierto(); pintar(); },
    copa: function (e) { var s = borrador.sector, k = +e.getAttribute("data-c"); s.copa = s.copa === k && !(s.sistema === "goteo" && s.c) ? 0 : k; delete s.c; if (borrador.co) return formConsulta(); borrador.abierto = opAbierto(); pintar(); },
    cultivo: function (e) {
      var c = e.getAttribute("data-c");
      if (borrador.sector && ruta().v === "sector") {
        var nuevo = !borrador.para.sectores[borrador.i];
        if (nuevo) borrador.sector = Object.assign(S.sectorNuevo(c), { suelo: borrador.sector.suelo, prof: borrador.sector.prof }); else { ["c", "j", "kc", "fk", "res", "envero", "mes"].forEach(function (x) { delete borrador.sector[x]; }); delete borrador.rv; var cri = S.criSuelo(borrador.sector, c); if (cri.length) borrador.sector.cri = cri; else delete borrador.sector.cri; borrador.sector.cultivo = c; delete borrador.sector.rdc; delete borrador.sector.tope; delete borrador.sector.epocas; borrador.sector.copa = 0; borrador.sector.inicio = ""; borrador.sector.fase = "calendario"; olvida(borrador.sector); }
        pintar();
      } else {
        borrador.cultivo = c; borrador.sector = null;
        app.querySelectorAll("[data-a=cultivo]").forEach(function (x) { x.setAttribute("aria-pressed", String(x === e)); });
      }
    },
    rdc: function (e) { var s = borrador.sector, k = e.getAttribute("data-c"); if (k === (s.rdc || "")) return; delete s.epocas; if (k === "libre") { s.rdc = k; delete s.tope; s.epocas = [[C.mmdd(+hoyMadrid().slice(5, 7), 1), C.mmdd(+hoyMadrid().slice(5, 7), 31), 0]]; } else if (k) { s.rdc = k; s.tope = s.tope || C.TOPE; if (s.cultivo === "vina" && !s.envero) s.envero = C.envero(borrador.para.lat, borrador.para.lon).f; } else { delete s.rdc; delete s.tope; } borrador.abierto = opAbierto(); pintar(); },
    vk: function (e) { var k = e.getAttribute("data-c"), s = borrador.sector; if (k === "fao") delete s.fk; else s.fk = k; if (borrador.co) return formConsulta(); borrador.abierto = opAbierto(); pintar(); },
    rv_modo: function (e) {
      var k = e.getAttribute("data-c"), b = borrador, s = b.sector;
      b.rv = k; if (k === "lluvia") { s.res = { m: "lluvia", p: s.res ? s.res.p : RV.PARTE }; delete fallo["r" + M.clave(b.para)]; } else if (!s.res || s.res.m !== k) delete s.res;
      b.abierto = opAbierto(); pintar();
    },
    rv_nivel: function (e) {
      var b = borrador, s = b.sector, r = null, no = sinDatos(b.para), hoy = hoyMadrid(), i = (new Date(hoy + "T12:00:00Z").getUTCDay() + 6) % 7, p = s.res ? s.res.p : RV.PARTE;
      if (!no) r = planDe(b.para, Object.assign({}, s, { res: null }));
      s.res = S.declara(r, s, +e.getAttribute("data-c"), p, new Date(Date.parse(hoy) - i * 864e5).toISOString().slice(0, 10), i);
      b.abierto = opAbierto(); pintar();
    },
    kc_tecnico: function () { var s = borrador.sector; s.kc = S.kcMeses(s, hoyMadrid().slice(0, 4)).map(function (v) { return Math.round((v || 0) * 100) / 100; }); borrador.abierto = opAbierto(); pintar(); $("kc_0").focus({ preventScroll: true }); },
    kc_app: function () { delete borrador.sector.kc; borrador.abierto = opAbierto(); pintar(); },
    rd_ajusta: function () { var s = borrador.sector; s.epocas = C.epocasDe(s); borrador.abierto = opAbierto(); pintar(); },
    rd_vuelve: function () { delete borrador.sector.epocas; borrador.abierto = opAbierto(); pintar(); },
    rd_quita: function (e) { borrador.sector.epocas.splice(+e.getAttribute("data-i"), 1); pintar(); },
    fase_pon: function (e) { var s = borrador.sector, k = e.getAttribute("data-c"); if (k === s.fase) return; s.fase = k; if (k !== "calendario") olvida(s); pintar(); },
    rd_mas: function () { var l = borrador.sector.epocas, u = l[l.length - 1][1], d = new Date(Date.parse("2027-" + u + "T12:00:00Z") + 864e5), m = d.getUTCFullYear() > 2027 ? 12 : d.getUTCMonth() + 1;
      l.push([C.mmdd(m, m === 12 && u === "12-31" ? 31 : d.getUTCDate()), C.mmdd(m, 31), 0]); borrador.abierto = opAbierto(); pintar(); },
    co_q: function (e) { var b = borrador; b.co.q = e.getAttribute("data-c") === "si"; b.co.v = 0; delete b.sector.c; formConsulta(); },
    co_ya: function (e) { borrador.co.ya = e.getAttribute("data-c") === "si"; borrador.co.v = 0; formConsulta(); },
    co_sigue: function () { borrador.sector.sigue = hoyMadrid(); resultadoConsulta(); },
    // La consulta pasa a parcela con lo ya puesto. Lo que no se ha dicho queda por rellenar
    co_guardar: function () {
      var b = borrador, p = b.parcela, s = JSON.parse(JSON.stringify(b.sector));
      if (!b.co.q) s.q = 0;
      borrador = { nueva: true, cultivo: s.cultivo, sector: s, clave: "#/nueva/riego", parcela: { id: Date.now().toString(36), nombre: "", lat: p.lat, lon: p.lon, sigpac: null, sectores: [] } };
      ir("#/nueva");
    },
    regimen: function (e) { var s = borrador.sector; ponRegimen(s, e.getAttribute("data-c")); borrador.abierto = opAbierto(); pintar(); },
    sistema: function (e) {
      var k = e.getAttribute("data-c"), s = borrador.sector; if (k === s.sistema) return;
      s.sistema = k;
      if (k === "superficie") { s.sup = s.sup || 1000; s.q = 20; }
      else if (k === "aspersion") { s.a = 12; s.b = 12; s.q = 1500; }
      else { var b = S.PARTIDA[s.cultivo]; b = b.sistema === "goteo" ? b : { a: 1, b: .5, g: 1, q: 2 }; s.a = b.a; s.b = b.b; s.g = b.g; s.q = b.q; }
      if (borrador.co) { s.q = 0; formConsulta(); return; }
      borrador.abierto = opAbierto(); pintar();
    },
    paso: function (e) {
      var inp = $("f_" + e.getAttribute("data-f")), d = +e.getAttribute("data-d"), min = Math.abs(d);
      var v = Math.round(((parseFloat(inp.value.replace(",", ".")) || 0) + d) * 100) / 100;
      inp.value = String(Math.max(min, Math.min(+inp.getAttribute("data-max"), v))).replace(".", ","); leerCampo(inp);
    },
    ar_modo: function (e) { arModo = { m: e.getAttribute("data-m"), k: arModo.k }; utilArboles(ruta().p); },
    ar_tipo: function (e) { arModo = { m: "pon", k: e.getAttribute("data-t") }; utilArboles(ruta().p); },
    ar_deshacer: function () {
      var p = ruta().p, x = arbolesDe(p); if (!arModo.ult) return;
      x.l = x.l.filter(function (a) { return a.n !== arModo.ult; }); arModo.ult = 0; hechoArboles(p, "");
    },
    ar_gps: function () {
      var p = ruta().p, clave = location.hash, dice = function (k) { if (location.hash === clave && $("ar_aviso")) $("ar_aviso").textContent = t(k); };
      if (!navigator.geolocation) return dice("ubic_no");
      dice("cargando");
      navigator.geolocation.getCurrentPosition(function (g) { if (location.hash === clave && $("ar_aviso")) ponArbol(p, g.coords.latitude, g.coords.longitude, Math.max(1, Math.round(g.coords.accuracy))); }, function () { dice("ubic_no"); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    },
    ar_mover: function () { var r = ruta(); location.hash = "#/p/" + r.p.id + "/arboles"; setTimeout(function () { if (ruta().v !== "arboles") return; arModo = { m: "mueve", k: r.a.k, n: r.a.n }; utilArboles(ruta().p); }, 60); },
    ar_obj: function (e) { var r = ruta(); r.a.o = e.getAttribute("data-o"); aviso = guardarArboles() ? "" : t("no_guarda"); pintar(); },
    ar_borrar: function (e) {
      if (armado !== "ar_borrar") { armado = "ar_borrar"; e.textContent = t("ar_borrar_si"); e.classList.add("seguro"); return; }
      var r = ruta(), x = arbolesDe(r.p); x.l = x.l.filter(function (a) { return a !== r.a; });
      if (x.r) { x.r.l = x.r.l.filter(function (q) { return q[0] !== r.a.n; }); if (!x.r.l.length) x.r = null; }
      guardarArboles(); ir("#/p/" + r.p.id + "/arboles", true); aviso = t("ar_quitado"); pintar();
    },
    ar_medir: function () {
      var p = ruta().p, x = arbolesDe(p), mal = "";
      aviso = "";
      if (!arCubo && x.peso) arCubo = Date.now();
      else if (arCubo && x.peso) {                              // el tiempo se guarda ya: pesar el cubo puede llevar un rato
        var s = Math.round((Date.now() - arCubo) / 100) / 10; arCubo = 0;
        if (s >= AR.MIN_CUBO) { x.seg = s; if (!guardarArboles()) mal = "no_guarda"; } else mal = "ar_m_corto";
      } else if (!arCubo) {
        var l = parseFloat($("ar_cubo").value.replace(",", ".")); if (!(l >= 1 && l <= 200)) { $("falta").textContent = t("ar_m_cubo_mal"); return; }
        x.cubo = l; arCubo = Date.now(); guardarArboles();
      } else {
        var q = AR.caudal(x.cubo, (Date.now() - arCubo) / 1000); arCubo = 0;
        if (q) { x.med = x.med.concat(q).slice(-3); x.q = AR.media(x.med); if (!guardarArboles()) mal = "no_guarda"; } else mal = "ar_m_corto";
      }
      pintar(); if (mal) $("falta").textContent = t(mal);
    },
    ar_peso: function (e) { var x = arbolesDe(ruta().p); x.peso = e.hasAttribute("data-si"); aviso = guardarArboles() ? "" : t("no_guarda"); pintar(); },
    ar_repite: function () { var x = arbolesDe(ruta().p); x.seg = 0; guardarArboles(); pintar(); },
    // Lo que pesa el agua son los litros. Se queda como cubo conocido: llenandolo hasta la misma marca no hay que volver a pesar
    ar_pesar: function () {
      var x = arbolesDe(ruta().p), num = function (id) { return $(id).value.trim() ? parseFloat($(id).value.replace(",", ".")) : NaN; }, tara = num("ar_tara"), l = AR.pesado(num("ar_lleno"), tara);
      if (l === null) { $("falta").textContent = t("ar_m_peso_mal"); return; }
      var q = AR.caudal(l, x.seg); if (!q) { $("falta").textContent = t("ar_m_raro"); return; }
      x.tara = tara; x.seg = 0; x.cubo = Math.min(200, Math.round(l * 10) / 10); x.med = x.med.concat(q).slice(-3); x.q = AR.media(x.med);
      aviso = guardarArboles() ? t("ar_m_pesado", { l: fmt(l, 1) }) : t("no_guarda"); pintar(); window.scrollTo(0, 0);
    },
    ar_q: function () {
      var x = arbolesDe(ruta().p), q = parseFloat($("ar_q").value.replace(",", ".")); if (!(q >= .5 && q <= 200)) { $("falta").textContent = t("ar_m_mal"); return; }
      x.q = Math.round(q * 10) / 10; x.med = []; guardarArboles(); pintar();
    },
    ar_empezar: function (e) {
      var p = ruta().p, x = arbolesDe(p), y = arbolesHoy(p), todos = e.hasAttribute("data-todos"), l = todos ? AR.orden(x.l.filter(function (a) { return a.o !== "no"; }), x.g) : y.toca;
      if (!l || !l.length || !x.q) return;
      x.r = AR.empezar(l.map(function (a) { return [a.n, y.de[a.n].litros || 0]; })); guardarArboles(); pintar(); window.scrollTo(0, 0);
    },
    ar_agua: function () { var x = arbolesDe(ruta().p); if (!x.r) return; AR.reloj(x.r, Date.now()); guardarArboles(); if (x.r.t) pantallaViva(); relojArboles(); },
    ar_listo: function () { siguienteArbol(false); },
    ar_saltar: function () { siguienteArbol(true); },
    ar_dejar: function () { cierraRuta(ruta().p); },
    parcela_ok: function (e) {
      var b = borrador.parcela;
      if (b.lat === null) { $("falta").textContent = t("falta_punto"); if (e.hasAttribute("data-arboles")) { lugar(t("falta_punto")); $("lugar").scrollIntoView({ block: "center" }); } return; }
      b.nombre = $("nombre").value.trim() || t("nombre_ej");
      var fi = borrador.fi || "", nf = fi.charAt(0) === "f" ? fi.slice(2) : fi ? $("finca").value.trim() : "";
      if (fi && !nf) { $("falta").textContent = t("fi_falta"); $("finca").focus(); return; }
      borrador.juntas = { ids: [b.id].concat(fi.charAt(0) === "p" ? [fi.slice(2)] : []), nombre: nf };
      if (borrador.nueva && e.hasAttribute("data-arboles")) { b.zonas = []; parcelas = S.enFinca(parcelas.concat([b]), borrador.juntas.ids, nf); guardar(); borrador = null; ir("#/p/" + b.id + "/arboles", true); return; }
      if (borrador.nueva) { ir("#/nueva/riego"); return; }
      parcelas = parcelas.map(function (p) {
        if (p.id !== b.id) return p;
        if (JSON.stringify(contornoDe(p)) !== JSON.stringify(contornoDe(b))) b.zonas = [];     // otro recinto: las zonas dibujadas ya no valen
        return b;
      });
      parcelas = S.enFinca(parcelas, borrador.juntas.ids, nf);
      guardar(); borrador = null; ir("#/p/" + b.id);
    },
    finca_ok: function () {
      var f = ruta().finca, n = $("fi_nombre").value.trim(), ids = [].map.call(app.querySelectorAll("[name=fi_p]:checked"), function (x) { return x.value; });
      var falta = !f && ids.length < 2 ? "fi_dos" : ids.length && !n ? "fi_falta" : "";
      if (falta) { $("falta").textContent = t(falta); return; }
      parcelas = S.enFinca(parcelas, ids, n, f);
      var ok = guardar(); ir("#/", true); aviso = t(ok ? "fi_ok" : "no_guarda"); pintar();
    },
    cri_ok: function () {
      var l = leerCri(), s = borrador.para.sectores[borrador.i], c = S.criDe(s), hay = l.x.taw || l.x.zr || l.x.p || l.x.kc.some(function (v) { return v !== null; });
      function dice(x, k) { $("falta").textContent = x; $("cri_" + k).focus(); }
      if (l.mal) return dice(malCri(l.mal), l.mal === "kc" ? [0, 1, 2].map(function (j) { return "kc" + j; }).filter(function (k) { var v = borrador.cri[k].trim(); return v && !(+v.replace(",", ".") <= 2); })[0] || "kc0" : l.mal);
      if (!hay && !S.hayCri(c)) return dice(t("cri_nada"), C.ANUALES[s.cultivo] ? "kc0" : "taw");
      if (!l.x.m && S.mismoCri(l.x, c)) { ir("#/p/" + borrador.para.id + "/" + borrador.i, true); return; }      // no ha cambiado nada
      if (hay && !l.x.m) return dice(t("cri_m_falta"), "m");
      guardaCri(l.x, hay ? "cri_bien" : "cri_fuera");
    },
    cri_app: function () { guardaCri({ f: hoyMadrid(), m: borrador.cri.m.trim() }, "cri_fuera"); },
    sector_ok: function () {
      var b = borrador, p = b.para;
      if ($("f_suelo") && !b.sector.suelo && !b.sector.secano && !b.sector.varios) { $("falta").textContent = t("suelo_falta"); $("f_suelo").focus(); return; }
      if ($("kc_mal") && $("kc_mal").textContent) { $("falta").textContent = t("kc_mal"); return; }
      if (b.rv === "dicho" && !b.sector.res) { $("falta").textContent = t("rv_falta"); return; }
      if (!b.sector.id) b.sector.id = nuevoId();
      b.sector.ef = S.eficiencia(b.sector.ef);
      p.sectores[b.i || 0] = S.resembrar(p.sectores[b.i || 0], b.sector, b.siembra);
      if (b.nueva) parcelas = S.enFinca(parcelas.concat([p]), b.juntas.ids, b.juntas.nombre);
      if (b.ldia !== undefined) S.grupo(parcelas, p).forEach(function (q) { if (b.ldia) q.ldia = b.ldia; else delete q.ldia; });
      var i = b.i || 0; guardar(); borrador = null; ir("#/p/" + p.id + "/" + i, true);
    },
    unir: function (e) {
      var k = e.getAttribute("data-k"), p = ruta().p, a = p.sectores[+e.getAttribute("data-i")], b = p.sectores[+e.getAttribute("data-j")];
      if (armado !== k) { armado = k; pintar(); return; }
      var x = S.unirSectores(p, a, b, apuntes); armado = null;
      p.sectores = x.sectores; apuntes = x.apuntes; guardarSemanas(IN.unir(semanas, p.id, a.id, b.id));
      var ok = guardar() && guardarApuntes();
      ir("#/p/" + p.id + "/" + indiceDe(p, b.id), true);
      aviso = t(ok ? "unido" : "no_guarda"); pintar();
    },
    z_cortar: function () { modoZonas("cortar"); },
    z_puntos: function () { modoZonas("puntos"); },
    z_cancelar: function () { modoZonas("mover"); },
    z_punto_menos: function () { borrador.puntos.pop(); $("z_aviso").textContent = ""; pintarPuntos(); },
    z_cerrar: cerrarRecinto,
    z_unir: function (e) {
      var b = borrador, x = b.pares[+e.getAttribute("data-i")];
      b.atras.push(b.zonas); b.zonas = b.zonas.map(function (z, i) { return i === x.i ? x.z : z; }).filter(function (z, i) { return i !== x.j; });
      pintarZonas(); listaZonas(); $("z_aviso").textContent = t("z_unidas");
    },
    z_aparte: function (e) {
      var b = borrador, n = menor(b.pares[+e.getAttribute("data-i")], b.zonas), v = b.zonas[n].v;
      var c = v.charAt(0) === "s" ? b.para.sectores[indiceDe(b.para, v.slice(2))].cultivo : v.slice(2);
      b.atras.push(b.zonas); b.zonas = b.zonas.map(function (z, i) { return i === n ? Object.assign({}, z, { v: "o:" + c }) : z; });
      pintarZonas(); listaZonas(); $("z_" + n).focus();
    },
    z_deshacer: function () { $("z_aviso").textContent = ""; borrador.zonas = borrador.atras.pop(); pintarZonas(); listaZonas(); },
    // Lo declarado en SIGPAC, solo si se pulsa: se envia el codigo del recinto. Es una propuesta: nada cambia hasta guardar, y se puede deshacer
    z_sigpac: function () {
      var b = borrador, p = b.para, r = p.sigpac.ref.split(":"), dice = function (k, v) { if (borrador === b && $("z_aviso")) $("z_aviso").textContent = t(k, v); };
      dice("sig_buscando");
      fetch(SIG + "ogcapi/collections/cultivo_declarado/items?f=json&limit=100&properties=parc_producto,parc_sistexp&" + ["provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto"].map(function (k, i) { return k + "=" + r[i]; }).join("&"), { credentials: "omit", referrerPolicy: "no-referrer" })
        .then(function (x) { if (!x.ok) throw new Error(x.status); return x.json(); })
        .then(function (g) {
          if (borrador !== b || !$("z_aviso")) return;
          var l = S.declaradas(g), libres = l.filter(function (z) { return !z.cultivo; }).length;
          if (!l.length) return dice("z_sig_nada");
          if (l.length < 2) return l[0].cultivo ? dice("z_sig_uno", { c: T[lang].cultivos[l[0].cultivo] }) : dice("z_sig_otro");
          // Un cultivo nuevo sale de secano si todas sus zonas declaradas lo son. En los que ya tienes no se cambia nada
          b.secano = {}; l.forEach(function (z) { b.secano[z.cultivo] = z.secano && b.secano[z.cultivo] !== false; });
          b.atras.push(b.zonas);
          b.zonas = l.map(function (z) {
            var s = p.sectores.filter(function (x) { return x.cultivo === z.cultivo; })[0];
            return { c: z.c, v: !z.cultivo ? "" : s ? "s:" + s.id : "n:" + z.cultivo };
          });
          pintarZonas(); listaZonas(); $("z_aviso").textContent = t("z_sig_ok", { n: l.length }) + (libres ? " " + t("z_sig_libres") : "") + (b.zonas.some(function (z) { return z.v.charAt(0) === "n" && b.secano[z.v.slice(2)]; }) ? " " + t("z_sig_secano") : "");
        }).catch(function () { dice("sig_error_c"); });
    },
    z_quitar: function () { var b = borrador; b.atras.push(b.zonas); b.zonas = [{ c: contornoDe(b.para), v: "s:" + b.para.sectores[0].id }]; pintarZonas(); listaZonas(); },
    z_ok: function () {
      var b = borrador, p = b.para, nuevos = 0, hechos = {};
      if (b.puntos.length) { $("z_aviso").textContent = t("z_abierto"); $("z_util").scrollIntoView(); return; }
      function pon(z, id) { var x = { c: z.c, s: id }; if (z.h) x.h = z.h; return x; }
      b.zonas.forEach(function (z) { if (/^v:./.test(z.v)) p.sectores[indiceDe(p, z.v.slice(2))].varios = true; });
      p.zonas = b.zonas.length < 2 ? [] : b.zonas.map(function (z) {
        if (z.v !== "v:" && !/^[no]:/.test(z.v)) return pon(z, z.v.slice(2));
        if (hechos[z.v]) return pon(z, hechos[z.v]);
        // el sector de «Varios» se crea al final, detras de los cultivos nuevos
        if (z.v === "v:") { hechos[z.v] = nuevoId(); return pon(z, hechos[z.v]); }
        // sector nuevo sin caudal: hasta que se diga como se riega, la app no da horas
        var id; do { id = nuevoId(); } while (indiceDe(p, id) >= 0);
        p.sectores.push(Object.assign(S.sectorNuevo(z.v.slice(2)), { id: id, q: 0, sup: Math.round(Z.m2(z)) }, b.secano && z.v.charAt(0) === "n" && z.v.slice(2) in b.secano ? { secano: b.secano[z.v.slice(2)] } : {})); nuevos++;
        if (z.v.charAt(0) === "n") hechos[z.v] = id;
        return pon(z, id);
      });
      var i = nuevos ? p.sectores.length - nuevos : 0;
      if (hechos["v:"]) p.sectores.push(Object.assign(S.sectorNuevo(p.sectores.length ? p.sectores[0].cultivo : "olivo"), { id: hechos["v:"], q: 0, varios: true }));
      var ok = guardar();
      borrador = null; ir("#/p/" + p.id + "/" + i, true);
      aviso = t(!ok ? "no_guarda" : nuevos ? "z_ok_nuevo" : "z_ok"); pintar();
    },
    borrar: function (e) {
      if (armado !== "borrar") { armado = "borrar"; e.textContent = t("borrar_si"); e.classList.add("seguro"); return; }
      var id = borrador.parcela.id; parcelas = parcelas.filter(function (p) { return p.id !== id; }); guardar(); if (sueltos[id]) { delete sueltos[id]; guardarArboles(); } borrador = null; ir("#/", true);
    },
    // Desde el inicio. Apunta justo las horas que se ven en la pantalla
    regar: function (e) {
      var x = sectorDe(e), r = x && planDe(x.p, x.s); if (!r || r.estado !== "riega" || S.imposible(r)) return;
      apuntes = apuntes.concat(Q.limpiar({ apuntes: [apunteDe(x.p, x.s, "riego", hoyMadrid(), r.minutos)] }));
      aviso = guardarApuntes() ? "" : t("no_guarda"); pintar();
    },
    horas: function (e) {
      var x = sectorDe(e), u = x && regadoHoy(x.p, x.s); if (!u || !u.a) return;
      var min = Math.max(1, Math.min(24 * 60, u.min + pasoDe(u.min) * +e.getAttribute("data-d"))), n = Q.mm(S.instalacion(x.s), min);
      if (n > 0) apuntes = apuntes.map(function (a) { return a.id === u.a.id ? Object.assign({}, a, { min: min, mm: n }) : a; });
      aviso = guardarApuntes() ? "" : t("no_guarda"); pintar();
    },
    suelo: function (e) {
      var r = ruta(), j = +e.getAttribute("data-i"), d = datos[regionDe(r.p).id], x = planDe(r.p, r.p.sectores[r.i]); if (!x.diario) return;
      app.querySelectorAll("[data-a=suelo]").forEach(function (b) { b.setAttribute("aria-pressed", String(b === e)); });
      $("suelo_dia").innerHTML = frase(x.diario[j], j, diaHoy(d), d);
    },
    lluvia_ok: function () {
      var p = ruta().p, mia = Q.lluvias(apuntes, p.id), mal = false, quita = {}, pon = [];
      app.querySelectorAll("[data-ll]").forEach(function (e) {
        var f = e.getAttribute("data-ll"), x = e.value.trim().replace(",", "."), v = +x;
        if (x !== "" && !(v >= 0 && v <= 500)) { if (!mal) e.focus(); mal = true; return; }
        if (x === "" ? !(f in mia) : f in mia && Math.round(mia[f] * 10) / 10 === v) return;       // sin cambios
        quita[f] = 1;
        if (x !== "") pon.push({ id: nuevoId() + pon.length, tipo: "lluvia", fecha: f, p: p.id, parcela: p.nombre, sigpac: p.sigpac ? p.sigpac.ref : "", mm: v });
      });
      if (mal) { $("falta").textContent = t("llu_mal"); return; }
      apuntes = apuntes.filter(function (a) { return !(a.tipo === "lluvia" && a.p === p.id && quita[a.fecha]); }).concat(Q.limpiar({ apuntes: pon }));
      var ok = guardarApuntes();
      ir(vuelta(p), true); aviso = t(ok ? "llu_ok" : "no_guarda"); pintar();
    },
    goteros_ok: function () {
      var r = ruta(), s = r.p.sectores[r.i], faltan = [], dice = function (x) { $("falta").textContent = x; };
      for (var i = 0; i < G.N; i++) if (G.ml($("g_" + i).value) === null) faltan.push(i);
      if (faltan.length) { dice(t(faltan.length === 1 ? "go_falta" : "go_faltan", { n: faltan.length, g: goteroTxt(faltan[0]) })); $("g_" + faltan[0]).focus(); return; }
      var x = { f: hoyMadrid(), min: s.mide.min, ml: s.mide.ml, q: s.q };
      if (!G.calcular(x)) return dice(t("go_nada"));
      s.goteros = G.limpiar((s.goteros || []).concat([x])); delete s.mide;
      var ok = guardar();
      ir("#/p/" + r.p.id + "/goteros/" + r.i, true); if (!ok) { aviso = t("no_guarda"); pintar(); }
      window.scrollTo(0, 0);
    },
    goteros_usar: function () { cambiarCaudal(function (u) { return G.caudal(G.calcular(u).media); }); },
    goteros_volver: function () { cambiarCaudal(function (u) { return u.q; }); },
    goteros_vaciar: function (e) {
      if (armado !== "gv") { armado = "gv"; e.textContent = t("go_vaciar_si"); e.classList.add("seguro"); return; }
      armado = null; delete ruta().p.sectores[ruta().i].mide; guardar(); pintar(); window.scrollTo(0, 0);
    },
    goteros_borrar: function () {
      if (armado !== "gb") { armado = "gb"; pintar(); return; }
      var r = ruta(), s = r.p.sectores[r.i]; armado = null; s.goteros.pop(); if (!s.goteros.length) delete s.goteros;
      aviso = guardar() ? "" : t("no_guarda");
      if (s.goteros) pintar(); else ir("#/p/" + r.p.id + "/" + r.i, true);
    },
    // «5.000» son cinco mil: fuera los puntos, y sin decimales
    // Si la superficie estaba mal, los riegos de este anio de esa zona pasan a contar con la de ahora
    agua_m2: function (e) {
      var p = ruta().p, s = e.getAttribute("data-c"), v = m2Regados(p, s), anio = hoyMadrid().slice(0, 4); if (!v) return;
      apuntes = apuntes.map(function (a) { return a.tipo === "riego" && a.p === p.id && a.s === s && a.fecha.slice(0, 4) === anio ? Object.assign({}, a, { m2: v }) : a; });
      aviso = guardarApuntes() ? "" : t("no_guarda"); pintar();
    },
    limite: function () {
      var p = ruta().p, v = +$("limite").value.split(",")[0].replace(/\D/g, "");
      if (v) p.limite = Math.min(v, 1e8); else delete p.limite;
      if (!guardar()) aviso = t("no_guarda");
      pintar();
    },
    deshacer: function (e) {
      var x = sectorDe(e), u = x && regadoHoy(x.p, x.s); if (!u || !u.a) return;
      apuntes = apuntes.filter(function (a) { return a.id !== u.a.id; }); aviso = guardarApuntes() ? "" : t("no_guarda"); pintar();
    },
    apuntar: function (e) {
      var r = ruta(), p = r.p, i = r.i, f = $("a_fecha").value, tarea = r.tipo === "tarea";
      if (!p) { var v = $("a_donde").value.split("/"); p = parcelas.filter(function (x) { return x.id === v[0]; })[0]; i = +v[1]; if (!p && !(tarea && !v[0])) return; }
      var s = p && p.sectores[i], mal = function (k) { $("falta").textContent = t(k); };
      if (!Q.fechaOk(f) || f < "2000") return mal(tarea ? "ta_mal_fecha" : "mal_fecha");
      if (!tarea && f > hoyMadrid()) return mal("mal_fecha");
      var min = r.tipo === "riego" ? (parseFloat($("a_h").value.replace(",", ".")) || 0) * 60 + (parseFloat($("a_m").value.replace(",", ".")) || 0) : 0;
      var a = p ? apunteDe(p, s, r.tipo, f, min) : { id: nuevoId(), tipo: r.tipo, fecha: f };
      if (r.tipo === "riego") {
        if (!(a.min > 0 && a.min <= 1440)) return mal("mal_horas");
        if (!(a.mm > 0)) return mal("sin_caudal_det");
      } else {
        a.texto = $("a_txt").value.trim();
        if (r.tipo === "abono") { a.producto = $("a_prod").value.trim(); a.kgha = parseFloat($("a_kg").value.replace(",", ".")) || 0; }
        if (r.tipo === "cosecha" && $("a_kilos").value.trim()) { a.kg = Q.numero($("a_kilos").value); if (!(a.kg > 0)) return mal("co_mal"); }
        if (tarea && !a.texto) return mal("ta_vacia");
        if (!tarea && r.tipo !== "cosecha" && !(r.tipo === "abono" ? a.producto : a.texto)) return mal("mal_vacio");
      }
      if (tarea) a.nota = $("a_nota").value.trim();
      var clave = location.hash;
      conFoto(function (foto) {
        if (foto) a.foto = foto;
        apuntes = apuntes.concat(Q.limpiar({ apuntes: [a] }));
        var ok = guardarApuntes(), fuera = e.hasAttribute("data-cal");
        if (fuera) bajar("tarea-" + f + ".ics", Q.ics(a, (p ? p.nombre + (s ? " · " + T[lang].cultivos[a.cultivo] : "") : todaFinca()) + (a.nota ? "\n" + a.nota : ""), new Date()), "text/calendar;charset=utf-8");
        if (!r.p) { diaCua = f; mesCua = f.slice(0, 7); }
        if (location.hash !== clave) return pintar();      // se ha ido mientras se guardaba la foto
        ir(r.p ? "#/p/" + p.id + "/" + i : "#/cuaderno", true);
        aviso = t(!ok ? "no_guarda" : fuera ? "ta_cal_ok" : "apuntado"); pintar();
      });
    },
    foto_quita: function () { ponFoto(""); $("a_foto").focus(); },
    // Da la tarea por hecha o la devuelve a pendiente, con el comentario y la foto que haya
    cerrar: function (e) {
      var id = ruta().id, texto = $("a_cierre").value.trim(), hecha = !e.hasAttribute("data-abre"), quita = fotoF === "", clave = location.hash;
      conFoto(function (foto) {
        var viejas = [];
        apuntes = Q.limpiar({ apuntes: apuntes.map(function (a) {
          if (a.id !== id) return a;
          if (a.fotoc && (foto || quita)) viejas.push(a.fotoc);
          return Object.assign({}, a, { hecha: hecha, cierre: texto, fotoc: foto || (quita ? "" : a.fotoc) });
        }) });
        var ok = guardarApuntes(); if (ok) sinFotos(viejas);
        if (location.hash !== clave) return pintar();
        ir("#/cuaderno", true); aviso = t(!ok ? "no_guarda" : hecha ? "ta_cerrada" : "apuntado"); pintar();
      });
    },
    idea: function (e) { $("a_txt").value = e.textContent; $("falta").textContent = ""; },
    c_dia: function (e) { diaCua = e.getAttribute("data-f"); mesCua = diaCua.slice(0, 7); armado = null; pintar(); },
    // Al cambiar de mes se elige su dia 1, u hoy si es el mes en curso
    c_mes: function (e) {
      var hoy = hoyMadrid(); mesCua = Q.otroMes(mesCua || hoy.slice(0, 7), +e.getAttribute("data-n"));
      diaCua = mesCua === hoy.slice(0, 7) ? hoy : mesCua + "-01"; armado = null; pintar();
    },
    tarea: function (e) {
      var id = e.getAttribute("data-i");
      apuntes = apuntes.map(function (a) { return a.id === id ? Object.assign({}, a, { hecha: !a.hecha }) : a; });
      recientes[id] = 1; cerrada = id; aviso = guardarApuntes() ? "" : t("no_guarda"); pintar();
    },
    borrar_apunte: function (e) {
      var id = e.getAttribute("data-i");
      if (armado !== "x" + id) {
        armado = "x" + id;
        if (ruta().v === "tarea") { e.textContent = t("seguro"); e.classList.add("seguro"); } else pintar();      // en la tarea puede haber algo escrito
        return;
      }
      var fotos = F.de(apuntes.filter(function (a) { return a.id === id; })), ok;
      apuntes = apuntes.filter(function (a) { return a.id !== id; }); armado = null; ok = guardarApuntes(); if (ok) sinFotos(fotos);
      if (ruta().v === "tarea") ir("#/cuaderno", true);
      aviso = ok ? "" : t("no_guarda"); pintar();
    },
    csv: function () {
      var hoy = hoyMadrid(), l = delFiltro(apuntes.concat(hitosTodos().filter(function (a) { return a.fecha <= hoy && a.tipo !== "fin"; })));
      bajar("cuaderno-riego-" + hoyMadrid() + ".csv", Q.csv(l, T[lang].cab, { tipos: ["riego", "abono", "nota", "lluvia", "cosecha", "tarea", "hecha", "siembra", "empieza", "acaba"].reduce(function (o, k) { o[k] = t("t_" + k); return o; }, {}), cultivos: T[lang].cultivos }), "text/csv;charset=utf-8");
    },
    // El texto sale solo por la aplicacion que elija el usuario, o al portapapeles
    compartir: function () {
      var f = ruta().finca;
      compartirTexto([t("hoja_t") + (f ? " · " + f : "")].concat(lineasHoja(f).map(function (b) { return b[0] + "\n" + b[1].map(function (y) { return "- " + y; }).join("\n"); }), [notaHoja(f)]).join("\n\n"));
    },
    inf_enviar: function () { compartirTexto(informeTexto(informeBloques().filter(function (b) { return !inf.p || b.p === inf.p; }))); },
    imprimir: function () { window.print(); },
    tecnico: function (e) {
      tecnico = !!e.getAttribute("data-c");
      if (tecnico) escribir(CLAVE_TECNICO, "1"); else try { localStorage.removeItem(CLAVE_TECNICO); } catch (x) { guarda = false; }
      pintar();
    },
    dt_enviar: function () { compartirTexto(tecnicoTexto(ruta())); },
    dt_csv: function () { var r = ruta(); bajar("datos-tecnicos-" + hoyMadrid() + ".csv", FI.csv(tecnicoCsv(r)), "text/csv;charset=utf-8"); },
    copia: function () { montarCopia().then(function (c) { bajarCopia(c); }); },
    copia_ir: function () { ir("#/mas"); setTimeout(function () { var s = $("s_copia"); if (s) s.scrollIntoView(); }, 50); },
    copia_luego: function () { escribir(CLAVE_COPIA_AV, hoyMadrid()); pintar(); app.focus({ preventScroll: true }); },
    copia_nube: function () {
      function abre(c) {
        return navigator.share({ files: [c.f] }).then(function () { copiaHecha(c); }, function (e) {
          if (e && (e.name === "AbortError" || e.name === "InvalidStateError")) return;      // cerrado sin elegir, o ya abierto
          bajarCopia(c, "copia_sin_menu");
        });
      }
      var l = lista || prepararCopia();
      if (l.c) abre(l.c); else l.p.then(abre);
    },
    actualizar: function () { location.reload(); },
    instalar: function () { if (instalar) { instalar.prompt(); instalar = null; pintar(); } },
    quitar: function (e) {
      if (armado !== "quitar") { armado = "quitar"; e.textContent = t("quitar_si"); e.classList.add("seguro"); return; }
      var p = borrador.para, fuera = p.sectores.splice(borrador.i, 1)[0];
      zonasDe(p).forEach(function (z) { if (z.s === fuera.id) z.s = ""; }); guardar(); borrador = null; ir("#/p/" + p.id, true);
    }
  };
  document.addEventListener("click", function (ev) {
    var e = ev.target.closest && ev.target.closest("button[data-a]");
    if (e && A[e.getAttribute("data-a")]) A[e.getAttribute("data-a")](e);
  });
  app.addEventListener("input", function (ev) {
    var e = ev.target;
    if (e.id === "nombre" || e.id === "finca") borrador.parcela[e.id] = e.value;
    else if (e.id === "fi_que") {
      var bp = borrador.parcela, con = e.value.charAt(0) === "p" && parcelas.filter(function (p) { return "p:" + p.id === e.value; })[0];
      borrador.fi = e.value; bp.finca = con ? con.nombre : "";
      $("fi_caja").innerHTML = fincaHTML(bp); $("fi_que").focus();
    }
    else if (e.id === "co_cultivo") { ponCultivoConsulta(e.value); formConsulta(); }
    else if (e.id === "co_v") { var cv = parseFloat(e.value.replace(",", ".")); borrador.co.v = cv > 0 ? Math.min(cv, 500) : 0; previo(); }
    else if (e.id === "s_prov") municipios(e.value);
    else if (e.id === "inf_de" || e.id === "inf_a") { inf[e.id.slice(4)] = IN.fechaOk(e.value) ? e.value : ""; pintar(); }
    else if (e.id === "inf_p") { inf.p = e.value; pintar(); }
    else if (e.id === "filtro") { filtro = e.value; pintar(); }
    else if (e.id === "tope") { var rt = ruta(), sx = rt.p.sectores[rt.i]; if (+e.value) sx.max = +e.value; else delete sx.max; aviso = guardar() ? "" : t("no_guarda"); pintar(); $("tope").focus({ preventScroll: true }); }
    else if (e.id === "a_foto") leerFoto(e);
    else if (e.id === "restaura") { if (e.files[0]) restaurar(e.files[0]); }
    else if (e.getAttribute("data-z")) { borrador.zonas = borrador.zonas.map(function (z, i) { return i === +e.getAttribute("data-z") ? Object.assign({}, z, { v: e.value }) : z; }); pintarZonas(); listaZonas(); $(e.id).focus(); }
    else if (e.getAttribute("data-ar")) leerArbol(e);
    else if (e.getAttribute("data-f")) leerCampo(e);
    else if (e.getAttribute("data-g")) leerGotero(e);
  });

  // Al llegar datos: solo se repinta lo que no se esta escribiendo
  function repintar() { var v = ruta().v; if (v === "casa" || v === "ver" || v === "menu" || v === "mas" || v === "tecnico" || v === "hoja" || v === "resumen" || v === "mapa" || (v === "lluvia" && !app.querySelector("[data-ll]"))) pintar(); else if (v === "sector" || v === "consulta" || v === "kc" || v === "recorte") previo(); else if (v === "criterio") { if (app.contains(document.activeElement) && document.activeElement.getAttribute("data-f")) pintaCri(); else pintar(); } else if (v === "arboles") listaArboles(ruta().p); else if (v === "arbol") resultadoArbol(ruta()); else if (v === "arRuta" && !arbolesDe(ruta().p).r) pintar(); }

  function cargarDatos() {
    function pedir(f) {
      return fetch(S.DATOS + f, { credentials: "omit", cache: "no-cache" }).then(function (x) { if (!x.ok) throw new Error(x.status); return x.json(); });
    }
    function listo() { regionesDe = {}; if (avanzarReservas()) escribir(CLAVE, JSON.stringify({ v: 1, parcelas: parcelas })); anotarSemanas(); repintar(); }
    pedir("indice.json").then(function (x) { indice = S.indice(x) || "error"; }, function () { indice = indice || "error"; }).then(function () {
      listo();
      (regiones() || []).forEach(function (r) {
        if (r.disponible !== true) return;
        pedir(r.fichero).then(function (d) { if (!S.datosOk(d, r)) throw new Error("contrato"); datos[r.id] = d; })
          .catch(function () { datos[r.id] = datos[r.id] || "error"; }).then(listo);
      });
    });
  }

  lang = /[?&]lang=ca(&|$)/.test(location.search) ? "ca" : /[?&]lang=es(&|$)/.test(location.search) ? "es" : leer(CLAVE_IDIOMA) === "ca" ? "ca" : "es";
  tecnico = leer(CLAVE_TECNICO) === "1";
  cargarParcelas(); cargarApuntes(); cargarArboles(); cargarSemanas(); cargarDias(); cargarTiempo(); cargarPasada(); limpiarPasada();
  if ("serviceWorker" in navigator) {
    // La primera vez, los datos se piden antes de que sw.js este en marcha y no quedan guardados: al arrancar, se piden otra vez
    navigator.serviceWorker.addEventListener("controllerchange", cargarDatos);
    navigator.serviceWorker.addEventListener("controllerchange", function () { var c = navigator.serviceWorker.controller; if (c) c.postMessage("version"); });
    navigator.serviceWorker.addEventListener("message", function (e) { if (e.data && Array.isArray(e.data.ficheros)) comparaVersion(e.data.ficheros); });
    navigator.serviceWorker.register("sw.js").then(function (r) { registro = r; }).catch(function () {});
  }
  window.addEventListener("hashchange", pintar);
  // La app instalada puede quedar abierta dias: al volver a ella, el dia de hoy, los datos y la prevision se ponen al dia
  document.addEventListener("visibilitychange", function () { var v = ruta().v; if (document.hidden) return; buscaVersion(); if (dia !== hoyMadrid()) { dia = hoyMadrid(); diaCua = mesCua = ""; cargarDatos(); } if (v === "casa" || v === "cuaderno" || (tiempo.si && v === "resumen")) pintar(); });
  window.addEventListener("storage", function (e) { if ((e.key === CLAVE || e.key === CLAVE_CUADERNO || e.key === CLAVE_TAREAS || e.key === CLAVE_ARBOLES || e.key === CLAVE_SEMANAS || e.key === CLAVE_DIAS) && !borrador && ruta().v !== "formApunte" && ruta().v !== "tarea" && ruta().v !== "lluvia" && ruta().v !== "formGoteros") { cargarParcelas(); cargarApuntes(); cargarArboles(); cargarSemanas(); cargarDias(); pintar(); } });
  dia = hoyMadrid();
  pintar();
  cargarDatos();
})();
