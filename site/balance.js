/* Balance semanal de riego (se ejecuta en el navegador y en los tests con node).
 * Copiado de Capitulo-2 el 28-12-2026 (Apache 2.0, ver NOTICE); desde entonces es de esta app y puede cambiar.
 *
 * Reglas:
 *  - ETc = suma diaria de Kc x ET0 (Kc del calendario FAO-56 del estudio 05 o de la fase elegida).
 *  - Lluvia efectiva: la lluvia de un dia cuenta si es >= 0,2 x ET0 de ese dia; por debajo se evapora
 *    (FAO-56, cap. 8: «precipitation less than about 0.2 ETo is normally entirely evaporated»).
 *  - Una sola cuenta, dia a dia (cuenta(), FAO-56 cap. 8, ec. 85 y 88): entra la lluvia y el riego, sale lo que gasta el cultivo, y al acabar
 *    cada dia el suelo no guarda mas que el agua facilmente utilizable RAW = p x TAW (ec. 82-83). Lo que pasa de ahi se pierde ese dia.
 *  - Lo que queda al acabar la semana pasada pasa a esta. Riego neto = lo que falta al acabar esta semana. Bruto = neto / eficiencia.
 *  - 1 mm = 1 litro por m2.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Balance = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var UMBRAL_LLUVIA = 0.2; // fraccion de la ET0 diaria (FAO-56 cap. 8)

  // Eficiencias de aplicacion orientativas (FAO, Irrigation Water Management, Training manual 4, Brouwer et al. 1989)
  var EFICIENCIAS = { goteo: 0.9, aspersion: 0.75, superficie: 0.6 };

  var DIAS = 7, DIAS_NO = [0, 0, 0, 0, 0, 0, 0];

  // Una semana es completa solo con exactamente 7 numeros finitos (auditoria 10: una serie corta o con texto no da total)
  function completo(a) {
    return Array.isArray(a) && a.length === DIAS && a.every(function (v) { return typeof v === "number" && isFinite(v); });
  }

  function kcValido(kc) {   // 7 posiciones; null = sin cultivo ese dia
    return Array.isArray(kc) && kc.length === DIAS &&
      kc.every(function (k) { return k === null || (typeof k === "number" && isFinite(k)); });
  }

  function faltan(a) {      // dias sin dato de una serie de 7 (o 7 si la serie no vale)
    if (!Array.isArray(a) || a.length !== DIAS) return DIAS;
    return a.filter(function (v) { return !(typeof v === "number" && isFinite(v)); }).length;
  }

  function suma(a) {
    if (!completo(a)) return null;
    return a.reduce(function (s, v) { return s + v; }, 0);
  }

  function etc(kc, et0) {
    if (!completo(et0) || !kcValido(kc)) return null;
    var s = 0;
    for (var i = 0; i < et0.length; i++) {
      var k = kc[i];
      if (k === null || k === undefined) continue; // sin cultivo ese dia (tomate fuera de ciclo)
      s += k * Math.max(et0[i], 0);
    }
    return s;
  }

  function lluviaEfectiva(lluvia, et0) {
    if (!completo(lluvia) || !completo(et0)) return null;
    var s = 0;
    for (var i = 0; i < lluvia.length; i++) {
      if (lluvia[i] >= UMBRAL_LLUVIA * et0[i] && lluvia[i] > 0) s += lluvia[i];
    }
    return s;
  }

  // suelo.prof_m (opcional): profundidad a la que hay roca o capa dura; la raiz no pasa de ahi
  function raw(cultivo, suelo) {
    return cultivo.p * suelo.agua_disponible_mm_por_m * (suelo.prof_m > 0 ? Math.min(cultivo.Zr_m, suelo.prof_m) : cultivo.Zr_m);
  }

  function de(x, i) { return Array.isArray(x) ? x[i] : x; }
  /* Cuenta del agua dia a dia, en mm netos. antes: lo que hay al empezar. x: { kc, et0, lluvia: por dia; pasados: por dia, true si la lluvia cuenta (sin el, cuentan todos);
   * raw: lo que guarda el suelo (numero o por dia); riego: neto por dia, opcional; cabe: hasta donde llena el riego (numero o por dia; sin el, raw. Infinity: no se descuenta nada) }
   * El riego entra despues de la lluvia del mismo dia. -> por dia { gasta, lluvia: la que cuenta, pierde: la parte de esa lluvia que no cabe, riego: el que entra, fuera: el que no cabe,
   * queda: al acabar el dia; negativo = falta }. Siempre: queda = queda de ayer + lluvia - pierde + riego - gasta */
  function cuenta(antes, x) {
    var q = antes;
    return x.et0.map(function (e, i) {
      var g = (x.kc[i] || 0) * Math.max(e, 0), cae = !x.pasados || x.pasados[i] ? x.lluvia[i] : 0, l = cae > 0 && cae >= UMBRAL_LLUVIA * e ? cae : 0;
      var raw = de(x.raw, i), r = x.riego && x.riego[i] || 0;
      q -= g;
      var le = Math.min(l, Math.max(0, raw - q)); q += le;
      var re = Math.min(r, Math.max(0, (x.cabe === undefined ? raw : de(x.cabe, i)) - q)); q += re;
      return { gasta: g, lluvia: l, pierde: l - le, riego: re, fuera: r - re, queda: q };
    });
  }

  function kcDeFase(cultivo, fase) {
    var ini = cultivo.Kc_ini, mid = cultivo.Kc_mid, end = cultivo.Kc_end;
    switch (fase) {
      case "inicial": return ini;
      case "desarrollo": return (ini + mid) / 2;
      case "media": return mid;
      case "final": return (mid + end) / 2;
      case "fuera": return cultivo.Kc_fuera_temporada === null ? 0 : cultivo.Kc_fuera_temporada;
      case "permanente": return mid;
      default: throw new Error("fase desconocida: " + fase);
    }
  }

  /* e: {et0Pasada[7], kcPasada[7], lluviaPasada[7], et0Proxima[7], kcProxima[7], raw (numero, o los 7 de la semana pasada), eficiencia, superficieM2}
   * reservaAntes (mm, opcional): agua que ya habia en el suelo al empezar la semana pasada (reserva.js); sin ella, cero */
  function necesidad(e) {
    var etcPas = etc(e.kcPasada, e.et0Pasada);
    var pe = lluviaEfectiva(e.lluviaPasada, e.et0Pasada);
    var out = { etcPasada: etcPas, lluviaEfectiva: pe, netaPasada: null, sobrante: null,
                etcProxima: etc(e.kcProxima, e.et0Proxima), netaProxima: null, brutaPasada: null, brutaProxima: null,
                litrosPasada: null, litrosProxima: null };
    if (etcPas !== null && pe !== null) {
      out.netaPasada = Math.max(0, etcPas - pe);
      out.sobrante = Math.max(0, cuenta(e.reservaAntes || 0, { kc: e.kcPasada, et0: e.et0Pasada, lluvia: e.lluviaPasada, raw: e.raw })[DIAS - 1].queda);
    }
    if (out.etcProxima !== null && out.sobrante !== null) out.netaProxima = Math.max(0, out.etcProxima - out.sobrante);
    var ef = e.eficiencia;
    if (!(ef > 0 && ef <= 1)) throw new Error("eficiencia fuera de (0, 1]");
    if (out.netaPasada !== null) out.brutaPasada = out.netaPasada / ef;
    if (out.netaProxima !== null) out.brutaProxima = out.netaProxima / ef;
    if (e.superficieM2 > 0) {
      if (out.brutaPasada !== null) out.litrosPasada = out.brutaPasada * e.superficieM2;
      if (out.brutaProxima !== null) out.litrosProxima = out.brutaProxima * e.superficieM2;
    }
    return out;
  }

  /* Semana en curso (lunes-domingo), fase 1c:
   *  neto = lo que falta el domingo en cuenta(), empezando con el sobrante de la semana pasada y con la lluvia de los dias ya pasados.
   *  La lluvia prevista no se cuenta. e: {et0Pasada, kcPasada, lluviaPasada, raw, et0Semana[7], kcSemana[7],
   *  lluviaSemana[7] (null en los dias que faltan), pasados[7] (true = dia ya pasado), eficiencia, superficieM2,
   *  falta (mm, opcional): lo que falta de semanas anteriores y el usuario ha pedido sumar,
   *  rawPasada, rawSemana (opcionales: [7], si la raiz crece; sin ellos, raw)}
   *  Un dia ya pasado sin lluvia no cuenta como cero: la lluvia es desconocida y no hay resultado
   *  (lluviaDesconocida = true). Sin «pasados» (previsiones del lunes y media historica) no se cuenta lluvia. */
  function semanaEnCurso(e) {
    var ant = necesidad({ et0Pasada: e.et0Pasada, kcPasada: e.kcPasada, lluviaPasada: e.lluviaPasada,
                          et0Proxima: e.et0Pasada, kcProxima: e.kcPasada, raw: e.rawPasada || e.raw, eficiencia: e.eficiencia,
                          superficieM2: 0, reservaAntes: e.reservaAntes });
    if (ant.sobrante !== null && e.reservaAhora > 0) ant.sobrante = Math.min(e.raw, Math.max(ant.sobrante, e.reservaAhora));      // agua del suelo este lunes, dicha por el usuario
    if (ant.sobrante !== null && e.falta > 0) ant.sobrante = -e.falta;      // la semana empieza debiendo agua de las anteriores
    var out = { sobrante: ant.sobrante, etcSemana: etc(e.kcSemana, e.et0Semana), lluviaEfectiva: 0,
                neta: null, bruta: null, litros: null,
                lluviaDesconocida: ant.lluviaEfectiva === null && completo(e.et0Pasada) };
    if (out.etcSemana === null || out.sobrante === null) return out;
    var pasados = e.pasados || [];
    for (var i = 0; i < DIAS; i++) {
      if (!pasados[i]) continue;                       // dia que falta: la lluvia prevista no se cuenta
      var l = e.lluviaSemana ? e.lluviaSemana[i] : null;
      if (typeof l !== "number" || !isFinite(l)) { out.lluviaDesconocida = true; return out; }
      if (l > 0 && l >= UMBRAL_LLUVIA * e.et0Semana[i]) out.lluviaEfectiva += l;
    }
    out.neta = Math.max(0, -cuenta(out.sobrante, { kc: e.kcSemana, et0: e.et0Semana, lluvia: e.lluviaSemana || [], pasados: DIAS_NO.map(function (_, j) { return !!pasados[j]; }), raw: e.rawSemana || e.raw })[DIAS - 1].queda);
    if (!(e.eficiencia > 0 && e.eficiencia <= 1)) throw new Error("eficiencia fuera de (0, 1]");
    out.bruta = out.neta / e.eficiencia;
    if (e.superficieM2 > 0) out.litros = out.bruta * e.superficieM2;
    return out;
  }

  return { semanaEnCurso: semanaEnCurso, cuenta: cuenta, UMBRAL_LLUVIA: UMBRAL_LLUVIA, EFICIENCIAS: EFICIENCIAS, suma: suma, etc: etc,
           lluviaEfectiva: lluviaEfectiva, raw: raw, kcDeFase: kcDeFase, necesidad: necesidad, completo: completo,
           faltan: faltan };
});
