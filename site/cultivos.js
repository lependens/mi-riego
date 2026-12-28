/* Cultivos de la app de riego: valores, calendario de Kc y ajuste por copa. Son de esta app: no se leen de los datos semanales.
 * Fuente: Allen et al. (1998), FAO-56. T11 = duracion de fases, T12 = Kc, T22 = raices (extremo inferior) y p.
 * ESTUDIADOS: los 6 del estudio 05 de Capitulo-2, copiados el 28-12-2026 (config/thresholds_v5.json, Apache 2.0). EXTRA: anadidos aqui.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Cultivos = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var DIA = 864e5;
  function c(ini, mid, end, fases, inicio, fuera, zr, p) {
    return { Kc_ini: ini, Kc_mid: mid, Kc_end: end, fases_dias: fases, inicio: inicio, Kc_fuera_temporada: fuera, Zr_m: zr, p: p };
  }
  var ESTUDIADOS = {
    citricos: c(0.70, 0.65, 0.70, [60, 90, 120, 95], "01-01", null, 1.2, 0.5),        // plantacion adulta sin cubierta, 70 % de copa
    almendro: c(0.40, 0.90, 0.65, [30, 50, 130, 30], "03-01", 0.2, 1.0, 0.4),         // sin cubierta vegetal
    olivo: c(0.65, 0.70, 0.70, [30, 90, 60, 90], "03-01", 0.5, 1.2, 0.65),            // 40-60 % de suelo cubierto por la copa
    vina: c(0.30, 0.70, 0.45, [30, 60, 40, 80], "04-01", 0.2, 1.0, 0.45),             // uva de vino
    tomate_verano: c(0.60, 1.15, 0.80, [30, 40, 45, 30], "04-15", null, 0.7, 0.4),    // de mesa, al aire libre, sin acolchado
    cesped: c(0.80, 0.85, 0.85, null, null, null, 0.5, 0.5)                           // de estacion calida (bermuda, paspalum)
  };
  var EXTRA = {
    // Frutales: T11 «Deciduous orchard», California, marzo (la misma fila que el almendro del 05); T12 sin cubierta y sin heladas
    frutal_hueso: c(0.55, 0.90, 0.65, [30, 50, 130, 30], "03-01", 0.2, 1.0, 0.5),
    frutal_pepita: c(0.60, 0.95, 0.75, [30, 50, 130, 30], "03-01", 0.2, 1.0, 0.5),
    // T11 no da fases del aguacate: Kc medio todo el anio (en invierno puede pasarse)
    aguacate: c(0.60, 0.85, 0.75, null, null, null, 0.5, 0.7),
    // Kc medio de T12 con el efecto de los cortes, todo el anio (en invierno puede pasarse)
    alfalfa: c(0.40, 0.95, 0.90, null, null, null, 1.0, 0.55),
    // Anuales: el usuario pone la fecha de siembra o trasplante
    patata: c(0.50, 1.15, 0.75, [25, 30, 45, 30], null, null, 0.4, 0.35),
    cebolla: c(0.70, 1.05, 0.75, [15, 25, 70, 40], null, null, 0.3, 0.3),
    lechuga: c(0.70, 1.00, 0.95, [20, 30, 15, 10], null, null, 0.3, 0.3),
    pimiento: c(0.60, 1.05, 0.90, [30, 35, 40, 20], null, null, 0.5, 0.3),
    melon: c(0.50, 1.05, 0.75, [25, 35, 40, 20], null, null, 0.8, 0.4),
    sandia: c(0.40, 1.00, 0.75, [20, 30, 30, 30], null, null, 0.8, 0.4),
    calabacin: c(0.50, 0.95, 0.75, [25, 35, 25, 15], null, null, 0.6, 0.5),
    maiz: c(0.30, 1.20, 0.60, [30, 40, 50, 30], null, null, 1.0, 0.55)
  };
  var ANUALES = { tomate_verano: 1, patata: 1, cebolla: 1, lechuga: 1, pimiento: 1, melon: 1, sandia: 1, calabacin: 1, maiz: 1 };
  /* Fases segun el mes de siembra o trasplante: otras filas de T11, solo donde la tabla da otra duracion para esa epoca.
   * De clima mediterraneo si la hay; si no, de clima arido o de California. Los meses sin fila propia usan la de arriba. Son una guia: la FAO pide datos locales */
  var EPOCAS = {
    lechuga: [[[11, 12, 1], [30, 40, 25, 10]], [[2], [35, 50, 45, 10]], [[10], [25, 35, 30, 10]]],
    cebolla: [[[10, 11, 12, 1], [20, 35, 110, 45]]],
    pimiento: [[[10], [30, 40, 110, 30]]],
    melon: [[[12, 1], [30, 45, 65, 20]]],
    tomate_verano: [[[10, 11], [35, 45, 70, 30]]]
  };
  function conEpoca(clave, cultivo, inicio) {
    var mes = inicio ? +inicio.slice(5, 7) : 0, f = (EPOCAS[clave] || []).filter(function (x) { return x[0].indexOf(mes) >= 0; })[0];
    return f ? Object.assign({}, cultivo, { fases_dias: f[1] }) : cultivo;
  }
  /* «Ya cubre el suelo» en la fecha `pleno`: el pleno desarrollo empieza ese dia y lo anterior se estira o se encoge en proporcion.
   * Las fases media y final conservan su duracion, asi que el final se mueve lo mismo */
  function conPleno(cultivo, inicio, pleno) {
    var f = cultivo.fases_dias, n = Math.round((Date.parse(pleno) - Date.parse(inicio)) / DIA), a = Math.round(n * f[0] / (f[0] + f[1]));
    return n < 2 ? cultivo : Object.assign({}, cultivo, { fases_dias: [a, n - a, f[2], f[3]] });
  }
  /* Copa. ref = suelo cubierto al que se refiere el Kc de la tabla; h = altura (T12).
   * Citricos: T12 da Kc y T22 raices (extremo inferior) para 20, 50 y 70 % de copa, y se interpola. El resto: factor de la ec. 98 de FAO-56 relativo al de ref,
   * con Kc minimo 0,15. La ec. 98 es para Kcb; usarla con el Kc unico es una simplificacion de esta app, sin validar en campo. */
  var ARBOLES = { citricos: {}, almendro: { ref: 0.7, h: 5 }, olivo: { ref: 0.5, h: 4 }, frutal_hueso: { ref: 0.7, h: 3 },
    frutal_pepita: { ref: 0.7, h: 4 }, aguacate: { ref: 0.7, h: 3 } };
  var COPAS = [20, 35, 50, 70];
  var CIT = [[20, 0.50, 0.45, 0.55, 0.8], [50, 0.65, 0.60, 0.65, 1.1], [70, 0.70, 0.65, 0.70, 1.2]];

  function kd(f, h) { return Math.min(1, 2 * f, Math.pow(f, 1 / (1 + h))); }
  function conCopa(clave, cultivo, copa) {
    var a = ARBOLES[clave];
    if (!a || !(copa > 0)) return cultivo;
    var o = Object.assign({}, cultivo);
    if (clave === "citricos") {
      var x = Math.max(20, Math.min(70, copa)), i = x <= 50 ? 0 : 1, w = (x - CIT[i][0]) / (CIT[i + 1][0] - CIT[i][0]);
      ["Kc_ini", "Kc_mid", "Kc_end", "Zr_m"].forEach(function (k, j) { o[k] = CIT[i][j + 1] + w * (CIT[i + 1][j + 1] - CIT[i][j + 1]); });
      return o;
    }
    var f = Math.min(1, kd(copa / 100, a.h) / kd(a.ref, a.h));
    ["Kc_ini", "Kc_mid", "Kc_end", "Kc_fuera_temporada"].forEach(function (k) {
      if (typeof o[k] === "number") o[k] = Math.min(o[k], 0.15 + Math.max(0, o[k] - 0.15) * f);
    });
    return o;
  }

  function kcDia(cu, k) {            // k = dia del ciclo (1 = inicio); null fuera del ciclo. Igual que balance._season_kc del 05
    var f = cu.fases_dias, a = f[0], b = a + f[1], m = b + f[2], e = m + f[3];
    if (k < 1 || k > e) return null;
    if (k <= a) return cu.Kc_ini;
    if (k <= b) return cu.Kc_ini + (cu.Kc_mid - cu.Kc_ini) * (k - a) / f[1];
    if (k <= m) return cu.Kc_mid;
    return cu.Kc_mid + (cu.Kc_end - cu.Kc_mid) * (k - m) / f[3];
  }
  // Dia del ciclo (1 = inicio). inicio: fecha de siembra del usuario o vacio para el calendario del cultivo
  function diaCiclo(cu, d, inicio) { return Math.round((Date.parse(d) - Date.parse(inicio || d.slice(0, 4) + "-" + cu.inicio)) / DIA) + 1; }
  /* Raiz (m) de los anuales en cada dia: 0,15 m en la fase inicial, crece en la de desarrollo y es la de la tabla desde el pleno desarrollo.
   * FAO-56, anexo 8, ec. 8-1 y 8-2: crece en proporcion al Kc, y de 0,15 a 0,20 m al sembrar. Sin validar en campo. */
  var ZR_SIEMBRA = 0.15;
  function raices(cu, dias, inicio, fase) {
    var a = cu.fases_dias[0], des = cu.fases_dias[1], deFase = { inicial: 0, desarrollo: 0.5, media: 1, final: 1, fuera: 1 };
    return dias.map(function (d) {
      var x = fase in deFase ? deFase[fase] : Math.max(0, Math.min(1, (diaCiclo(cu, d, inicio) - a) / des));
      return ZR_SIEMBRA + (cu.Zr_m - ZR_SIEMBRA) * x;
    });
  }
  // Kc de cada dia (ISO). inicio: fecha de siembra del usuario (AAAA-MM-DD) o vacio para el calendario del cultivo
  function kcSerie(cu, dias, inicio) {
    if (!cu.fases_dias) return dias.map(function () { return cu.Kc_mid; });
    var total = cu.fases_dias.reduce(function (s, v) { return s + v; }, 0), fuera = typeof cu.Kc_fuera_temporada === "number" ? cu.Kc_fuera_temporada : null;
    return dias.map(function (d) {
      var v = kcDia(cu, diaCiclo(cu, d, inicio));
      return v !== null ? v : fuera !== null ? fuera : total >= 365 ? cu.Kc_end : null;
    });
  }
  /* Codigo de producto de SIGPAC -> cultivo de la app (codigossigpac/cod_producto.json del FEGA, leido el 28-12-2026).
   * Solo los que son claramente el mismo cultivo; las mezclas y lo demas quedan sin proponer */
  var DECLARADO = {};
  [["citricos", 204, 205, 206, 207, 208, 209, 210, 356, 911, 915, 1005, 1011], ["almendro", 104], ["olivo", 101], ["vina", 102, 103, 221], ["tomate_verano", 197, 198],
    ["frutal_hueso", 105, 106, 107, 110, 111, 201, 202, 437, 506, 1070, 1071, 1072, 1073], ["frutal_pepita", 108, 109, 211, 909], ["aguacate", 343], ["patata", 99],
    ["cebolla", 157, 167], ["lechuga", 155], ["pimiento", 98, 152, 182], ["melon", 153], ["sandia", 156], ["calabacin", 163], ["maiz", 4, 326, 585], ["alfalfa", 60]
  ].forEach(function (x) { x.slice(1).forEach(function (k) { DECLARADO[k] = x[0]; }); });
  return { DECLARADO: DECLARADO, ESTUDIADOS: ESTUDIADOS, EXTRA: EXTRA, ANUALES: ANUALES, ARBOLES: ARBOLES, COPAS: COPAS, conCopa: conCopa, conEpoca: conEpoca, conPleno: conPleno, diaCiclo: diaCiclo, kcSerie: kcSerie, raices: raices };
});
