/* Modo tecnico: la cuenta de una zona por dentro y la ficha de cada cultivo. Solo ensena: no calcula ninguna dosis ni cambia ningun valor.
 * Los numeros salen de cultivos.js y de S.plan(); aqui solo esta de donde viene cada uno y que tipo de valor es. Sin interfaz: se prueba con node.
 * Etiquetas: t (tuyo: lo ha puesto el usuario o su tecnico), r (regional: medido o ajustado en una zona de Espania), g (general: publicado para muchos sitios, o medido fuera),
 * e (estimado: calculado, no medido), s (supuesto: sin fuente para este caso, decision de la app).
 * Contrastado con las fuentes el 1-1-2027: tablas 11, 12, 19 y 22 de la FAO-56, Dossier Tecnic 88, manuales del CICYTEX (olivo y vid), El Chaparrillo, Martinez-Macias et al., Rosa (2019),
 * Horticultura 108, Cajamar e IFAPA. Sin poder abrir ese dia: Pereira et al. (2023), la vina segun la copa.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./cultivos.js"), require("./sectores.js"));
  else root.Fichas = factory(root.Cultivos, root.Sectores);
})(typeof self !== "undefined" ? self : this, function (C, S) {
  "use strict";
  function tiene(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  var FAO = "https://www.fao.org/4/X0490e/x0490e0", CAJAMAR = "https://core.ac.uk/download/480703149.pdf";
  // Los nombres, en textos.js (fi_fuente)
  var FUENTES = {
    fao: FAO + "b.htm", fao19: FAO + "c.htm", fao22: FAO + "e.htm",
    olivo: "https://cicytex.juntaex.es/documents/46972/51803/manual_riego_olivo_de_almazara-1.pdf/4990741d-81c1-450c-a42a-6457f3af8162",
    vid: "https://cicytex.juntaex.es/documents/46972/95615/Manual+pr%C3%A1ctico+de+riego+de+vid+para+vinificaci%C3%B3n/62791961-1bf0-412c-9e4d-265208cb6942",
    pereira: "https://doi.org/10.1007/s00271-023-00901-7", cajamar: CAJAMAR,
    dossier88: "https://ruralcat.gencat.cat/documents/20181/125709/010418_Dossier+Tecnic+88_def.pdf/c711eaf9-1ebb-451a-b4ca-79f63ccb016d",
    chaparrillo: "https://chaparrillo.castillalamancha.es/sites/default/files/2025-07/Riego%20deficitario%20Olivo%20y%20ppistacho%20Fases%20del%20fruto.pdf",
    higuera: "https://www.scielo.org.mx/pdf/remexca/v14n7/2007-0934-remexca-14-07-e3293-en.pdf", algarve: "https://www.drapalgarve.gov.pt/images/destaques/Livro_WEB_Rega_Culturas.pdf",
    jardin: "https://www.mapa.gob.es/ministerio/pags/biblioteca/revistas/pdf_Hort/Hort_1995_108_117_127.pdf", california: "https://ucanr.edu/site/center-landscape-urban-horticulture/using-ansi/asabe-s623-slide-estimate-landscape-water",
    almendro: "https://www.juntadeandalucia.es/agriculturaypesca/ifapa/web/sites/default/files/IFAPA%20Galer%C3%ADa%20docs/Recomendaciones%20almendro%20con%20portada.pdf",
    almazara: "https://www.juntadeandalucia.es/agriculturaypesca/ifapa/servifapa/registro-servifapa/86eec268-d626-4465-8e74-e73073360f1b/download"
  };
  // Kc que no son de la FAO-56: tipo de valor y fuentes
  var KC = { olivo: ["r", "olivo"], granado: ["r", "dossier88"], caqui: ["r", "dossier88"], higuera: ["g", "higuera"], pistacho: ["g", "chaparrillo"], nogal: ["g", "dossier88"], cesped: ["g", "california"], cesped_frio: ["g", "california"], algarrobo: ["e", "algarve"],
    j_flores: ["e", "jardin", "california"], j_rastreras: ["e", "jardin"], j_aromaticas: ["e", "jardin", "california"], j_arbustos: ["e", "jardin"], j_mixto: ["e", "jardin"] };
  /* FAO-56, T22: el otro extremo del tramo de raices (m). La app usa siempre el corto.
   * Los que no estan aqui no salen en la tabla y su raiz y su p son prestadas (DE) */
  var ZR_MAX = { citricos: 1.5, almendro: 2, olivo: 1.7, vina: 2, tomate_verano: 1.5, cesped: 1, frutal_hueso: 2, frutal_pepita: 2, aguacate: 1, alfalfa: 2, patata: 0.6, cebolla: 0.6, lechuga: 0.5, pimiento: 1, melon: 1.5,
    sandia: 1.5, calabacin: 1, maiz: 1.7, uva_mesa: 2, pistacho: 1.5, nogal: 2.4, alcachofa: 0.9, haba: 0.7, berenjena: 1.2, col: 0.7, repollo: 0.8, judia: 0.7, calabaza: 1.5, boniato: 1.5, zanahoria: 1, ajo: 0.5, espinaca: 0.5, apio: 0.5,
    pepino: 1.2, guisante: 1, remolacha_mesa: 1, maiz_dulce: 1.2, esparrago: 1.8, trigo: 1.8, cebada: 1.5, sorgo: 2, girasol: 1.5, algodon: 1.7, remolacha: 1.2, judia_seca: 0.9, lenteja: 0.8, cacahuete: 1, pradera: 1, cesped_frio: 1 };
  var DE = { granado: "hueso", caqui: "hueso", higuera: "hueso", algarrobo: "olivo", j_flores: "jardin", j_rastreras: "jardin", j_aromaticas: "jardin", j_arbustos: "jardin", j_mixto: "jardin" };
  // FAO-56, T11: meses de siembra y clima de la fila usada. Sin clima, la tabla no lo dice
  var FILA = { citricos: [[1], "med"], almendro: [[3], "cal"], vina: [[4], "vino"], uva_mesa: [[3], "cal"], tomate_verano: [[4, 5], "med"], frutal_hueso: [[3], "cal"], frutal_pepita: [[3], "cal"], patata: [[5], "cont"], cebolla: [[4], "med"],
    lechuga: [[4], "med"], pimiento: [[4, 6], "med"], melon: [[5], "med"], sandia: [[4], "ita"], calabacin: [[4, 12], "medarid"], maiz: [[4], "esp"], alcachofa: [[4], "cal"], haba: [[3, 4], "med"], berenjena: [[5, 6], "med"], col: [[4], "med"], repollo: [[9], "cal"],
    judia: [[2, 3], "medcal"], calabaza: [[3, 8], "med"], boniato: [[4], "med"], zanahoria: [[2, 3], "med"], ajo: [[10, 1], "cal"], espinaca: [[4, 9, 10], "med"], apio: [[4], "med"], pepino: [[6, 8], "arid"], guisante: [[3, 4], "med"],
    remolacha_mesa: [[4, 5], "med"], maiz_dulce: [[5, 6], "med"], esparrago: [[2], "med"], trigo: [[11], "med"], cebada: [[11], ""], sorgo: [[5, 6], "medusa"], girasol: [[4, 5], "medcal"], algodon: [[3, 4, 5], "calarid"], remolacha: [[5], "med"],
    judia_seca: [[5, 6], "cont"], lenteja: [[4], "eur"], cacahuete: [[5, 6], "med"] };
  var RDC = { vina: ["vid"], almendro: ["almendro"], olivo: ["almazara"] };

  /* Ficha de un cultivo, con los valores de partida: planta adulta, sin decir copa ni fase.
   * kc: { et, fuente } | mes: 12 valores, o fases: { dias, fuera, inicio } con kc3 (inicial, medio, final), o todo: un solo Kc todo el anio | otros: [nombre, 12 valores] | fila: { m, z, et } de la tabla 11
   * epocas: [{ m: meses de siembra, f: dias }] | copas: [[% de suelo cubierto, Kc]] y copa: { ref, et } | jardin: { a, d, m } | raiz: { v, max, et, de } | p: { v, et, de } | rdc: recortes de ensayos | ojo: avisos | fuentes */
  function ficha(k) {
    var cu = C.de(k); if (!cu || !S.PARTIDA[k]) return null;
    var anual = tiene(C.ANUALES, k), otra = tiene(KC, k) ? KC[k] : null, a = tiene(C.ARBOLES, k) && C.ARBOLES[k], jar = tiene(C.JARDIN, k), de = tiene(DE, k) ? DE[k] : "";
    var o = { clave: k, anual: anual, kc: { et: otra ? otra[0] : "g" }, kc3: [cu.Kc_ini, cu.Kc_mid, cu.Kc_end], ojo: [], fuentes: otra ? otra.slice(1) : ["fao"],
      raiz: { v: cu.Zr_m, max: tiene(ZR_MAX, k) ? ZR_MAX[k] : 0, et: de ? "s" : "g", de: de }, p: { v: cu.p, et: de ? "s" : "g", de: de }, otros: [] };
    if (cu.mes) o.mes = cu.mes.slice();
    else if (cu.fases_dias) {
      o.fases = { dias: cu.fases_dias.slice(), inicio: cu.inicio || "", fuera: typeof cu.Kc_fuera_temporada === "number" ? cu.Kc_fuera_temporada : null };
      o.fila = { m: FILA[k][0], z: FILA[k][1], et: k === "ajo" ? "s" : "g" };
    } else o.todo = cu.Kc_mid;
    if (tiene(C.FAO_MES, k)) { o.otros.push(["fao", C.FAO_MES[k]]); o.fuentes.push("fao"); }
    if (k === "vina") { Object.keys(C.KC_VINAS).forEach(function (x) { o.otros.push([x, C.KC_VINAS[x]]); }); o.fuentes.push("pereira", "vid", "cajamar"); }
    if (anual) {
      o.epocas = []; for (var m = 1; m <= 12; m++) {
        var f = C.conEpoca(k, cu, "2027-" + (m < 10 ? "0" : "") + m + "-01").fases_dias, y = f !== cu.fases_dias && o.epocas.filter(function (e) { return e.f === f; })[0];
        if (y) y.m.push(m); else if (f !== cu.fases_dias) o.epocas.push({ m: [m], f: f });
      }
    }
    if (a) {
      o.copas = C.COPAS.map(function (c) { return [c, C.conCopa(k, cu, c).Kc_mid]; });
      // ref: a que copa se refiere el Kc de partida. En granado, la de Intrigliolo et al. (2019); en los que van con ec98, supuesta
      o.copa = k === "citricos" ? { ref: 70, et: "g", m: "tabla" } : k === "olivo" ? { ref: 50, et: "r", m: "kr" } : k === "vina" ? { ref: 0, et: "g", m: "vid" } : k === "algarrobo" ? { ref: 50, et: "s", m: "doble" } : { ref: Math.round(a.ref * 100), et: "s", m: k === "granado" ? "ec98g" : "ec98" };
    }
    if (jar) o.jardin = C.JARDIN[k];
    if (tiene(RDC, k)) { o.rdc = C.DEFICIT[k]; RDC[k].forEach(function (x) { if (o.fuentes.indexOf(x) < 0) o.fuentes.push(x); }); }
    if (o.raiz.et === "g") o.fuentes.push("fao22");
    if (!otra) o.ojo.push("clima");
    if (anual) o.ojo.push("ini");
    if (o.todo && !jar && k !== "cesped" && k !== "cesped_frio") o.ojo.push("todo");
    if (a && k !== "citricos") o.ojo.push("joven");
    if (k === "repollo" || k === "melon") o.ojo.push(k);
    if (k === "cesped" || k === "cesped_frio") { o.ojo.push("cesped"); o.fuentes.push("fao"); }
    return o;
  }

  // De donde sale el Kc de una zona: el texto que lo dice (textos.js) y su etiqueta
  function kcDe(s) {
    var manual = s.cultivo === "vina" && !!s.rdc && s.rdc !== "libre", f = s.fk || "fao";
    if (s.kc) return { x: "como_f_tecnico", et: "t" };
    if (S.criDe(s).kc) return { x: "como_f_cri", et: "t" };
    if (s.cultivo === "vina") return manual ? { x: "como_f_vina_rd", et: "r" } : S.cubre(s) ? { x: "como_f_vina", et: "g" } : { x: "como_f_vina_" + f, et: f === "fao" ? "g" : "r" };
    return { x: C.FUENTE[s.cultivo] ? "como_f_" + C.FUENTE[s.cultivo] : C.EXTRA[s.cultivo] ? "como_extra" : "como_f_fao", et: tiene(KC, s.cultivo) ? KC[s.cultivo][0] : "g" };
  }

  /* La semana dia a dia, tal como la hace Balance.cuenta(). x: lo que da S.plan(); d: los datos de la region; cae: { fecha: mm } de lluvia, la medida por el usuario incluida.
   * kc: el que entra en la cuenta, ya con el recorte si lo hay; parte: lo que deja ese recorte (1 = sin recorte), si se pasa la zona s. Siempre: queda = queda de ayer + cuenta - pierde + riego - gasta */
  function dias(x, d, cae, s) {
    return x.diario.map(function (q, i) {
      var e = x.punto.semana_hoy[i], f = d.dias_semana[i], l = cae && tiene(cae, f) && typeof cae[f] === "number" ? cae[f] : null;
      return { f: f, prev: (x.punto.semana_hoy_tipo || [])[i] !== "est", et0: e, kc: e > 0 ? q.gasta / e : null, gasta: q.gasta, parte: s ? C.parte(s, f) : 1, cae: l, cuenta: q.lluvia, pierde: q.pierde, riego: q.riego, fuera: q.fuera, queda: q.queda };
    });
  }
  /* Del consumo a las horas, en mm: [clave, valor, signo]. Las cuatro primeras suman: etc + debe - aprovecha = neto. mmh: lo que echa la instalacion en una hora.
   * Lo regado sale de la cuenta diaria: S.plan() no lo da si con la lluvia ya no toca regar, o si falta el caudal */
  function pasos(x, s) {
    var i = S.instalacion(s), mmh = i.m2 && i.lh ? i.lh / i.m2 : 0, l = [["etc", x.etc, 1]], ya = x.diario.reduce(function (n, q) { return n + q.riego + q.fuera; }, 0) / x.eficiencia;
    if (x.mas) l.push(["debe", x.debe, 1]);
    l.push(["aprovecha", x.lluvia, -1], ["neto", x.neta, 0], ["bruto", x.bruta, 0]);
    if (ya > 0) l.push(["regado", ya, 0], ["falta", Math.max(0, -x.diario[6].queda) / x.eficiencia, 0]);
    return { filas: l, mmh: mmh, n: x.estado === "riega" ? x.n : 0, minutos: x.estado === "riega" ? x.minutos : 0 };
  }
  // El marco y el caudal siguen siendo los que pone la app al elegir cultivo o sistema (sectores.js y app.js): el usuario no ha cambiado ninguno
  function dePartida(s) {
    var b = S.PARTIDA[s.cultivo];
    if (b.sistema !== s.sistema) b = s.sistema === "superficie" ? { sup: 1000, q: 20 } : s.sistema === "aspersion" ? { a: 12, b: 12, q: 1500 } : { a: 1, b: .5, g: 1, q: 2 };
    return (s.sistema === "superficie" ? ["sup", "q"] : s.sistema === "aspersion" ? ["a", "b", "q"] : ["a", "b", "g", "q"]).every(function (k) { return Number(String(s[k]).replace(",", ".")) === (b[k] === undefined ? 1000 : b[k]); });
  }
  /* Parametros de la zona: { k: nombre, n: nombre si es el del lunes, porque la raiz crece cada dia, v: valor, d: decimales, u: unidad, et: etiqueta, f: clave del texto que dice de donde sale }.
   * Si lo ha puesto en «Mi criterio tecnico»: f = fi_cri, desde: { f: fecha, m: motivo } y app: el valor que usaria la app. hoy: AAAA-MM-DD */
  function parametros(x, s, hoy, suelos) {
    var cri = S.criDe(s), app = S.cultivoDe(S.sinCri(s), hoy), cu = S.cultivoDe(s, hoy), fi = ficha(s.cultivo), l = [], ser = S.serieKc(s, hoy), serA = cri.kc && S.serieKc(S.sinCri(s), hoy), cub = S.cubre(s), i = S.instalacion(s), tawA = suelos[S.sueloDe(s.suelo)].agua_disponible_mm_por_m, taw = cri.taw || tawA, zr = x.raw / (cu.p * taw), roca = S.prof(s.prof) / 100, kc = kcDe(s), suyo = !dePartida(s);
    function pon(k, v, d, u, et, f) { l.push({ k: k, n: fi.anual && (k === "raiz" || k === "facil") ? k + "_l" : k, v: v, d: d, u: u, et: et, f: f }); }
    function mio(k, v) { var q = l[l.length - 1]; q.et = "t"; q.f = "fi_cri"; q.desde = S.criDesde(s, k); q.app = v; }
    if (ser && ser.hoy.k !== null) {
      // con un criterio que solo cambia otra fase, el Kc de hoy sigue siendo el de la app
      var otra = serA && Math.abs(serA.hoy.k - ser.hoy.k) < 1e-9 ? kcDe(S.sinCri(s)) : kc;
      pon("kc", ser.hoy.k, 2, "", otra.et, otra.x); if (serA && otra === kc) mio("kc", serA.hoy.k);
    }
    if (ser && ser.hoy.p < 1) pon("parte", ser.hoy.p * 100, 0, "%", s.epocas ? "t" : "r", s.epocas ? "fi_tuyo" : "fi_ensayo");
    if (fi.copa && !s.kc) pon("copa", cub || fi.copa.ref || null, 0, "%", cub ? "t" : fi.copa.ref ? "s" : "g", cub ? "fi_tuyo" : "fi_copa_no");
    pon("raiz", zr, 2, "m", roca && Math.abs(zr - roca) < 1e-6 ? "t" : fi.raiz.et, roca && Math.abs(zr - roca) < 1e-6 ? "fi_roca" : fi.raiz.de ? "fi_de_" + fi.raiz.de : fi.anual ? "fi_t22_anual" : "fi_t22");
    if (cri.zr && !(roca && Math.abs(zr - roca) < 1e-6)) mio("zr", app.Zr_m);
    pon("suelo", taw, 0, "mm/m", S.sueloDicho(s) ? "g" : "s", S.sueloDicho(s) ? S.sueloDe(s.suelo) === "franco_arcilloso" ? "fi_t19_medio" : "fi_t19" : "fi_suelo_no");
    if (cri.taw) mio("taw", tawA);
    pon("p", cu.p, 2, "", fi.p.et, fi.p.de ? "fi_de_" + fi.p.de : "fi_t22p");
    if (cri.p) mio("p", app.p);
    pon("facil", x.raw, 0, "mm", "", "fi_facil");
    pon("ef", x.eficiencia * 100, 0, "%", S.eficiencia(s.ef) ? "t" : "g", S.eficiencia(s.ef) ? "fi_tuyo" : "fi_ef");
    if (i.m2 && i.lh) pon("mmh", i.lh / i.m2, 2, "mm/h", suyo ? "t" : "s", suyo ? "fi_inst" : "fi_inst_no");
    if (x.cabe) pon("cabe", x.cabe, 0, "min", s.sistema !== "goteo" ? "e" : s.cultivo === "aguacate" ? "r" : "s", s.sistema !== "goteo" ? "fi_cabe_no" : s.cultivo === "aguacate" ? "fi_cabe_ag" : "fi_cabe");
    return l;
  }
  // Tabla para Excel en castellano, como la del cuaderno: punto y coma, coma decimal y BOM. Un texto que empiece por = + - @ no se ejecuta como formula
  function csv(filas) {
    return "\ufeff" + filas.map(function (f) {
      return f.map(function (v) {
        if (v === null || v === undefined) return "";
        if (typeof v === "number") return String(Math.round(v * 1000) / 1000).replace(".", ",");
        v = /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
        return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(";");
    }).join("\r\n") + "\r\n";
  }
  return { FUENTES: FUENTES, ETIQUETAS: ["t", "r", "g", "e", "s"], ficha: ficha, kcDe: kcDe, dias: dias, pasos: pasos, parametros: parametros, csv: csv };
});
