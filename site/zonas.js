/* Geometria de «Dividir en zonas»: cortar, unir y sacar recintos marcados con puntos.
 * Se ejecuta en el navegador y en los tests con node. Una zona es { c: borde, h: huecos }, en pares [lat, lon]; `h` solo esta si hay huecos.
 * Las cuentas de poligonos son de polygon-clipping (MIT); se le dan millonesimas de grado enteras, que es como se guardan los contornos.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./sectores.js"), require("./polygon-clipping.js"));
  else root.Zonas = factory(root.Sectores, root.polygonClipping);
})(typeof self !== "undefined" ? self : this, function (S, PC) {
  "use strict";

  var CERCA = 0.5;          // m: dos bordes a menos de esto son el mismo. Los contornos van redondeados a unos 10 cm
  var M = 0.111195;         // m por millonesima de grado de latitud

  function anillos(z) { return [z.c].concat(z.h || []); }
  function m2(z) { return S.area(z.c, z.h); }
  function aPlano(z) {
    return anillos(z).map(function (a) {
      var l = a.map(function (q) { return [Math.round(q[1] * 1e6), Math.round(q[0] * 1e6)]; }), u = l[l.length - 1];
      if (l[0][0] !== u[0] || l[0][1] !== u[1]) l.push(l[0]);
      return l;
    });
  }
  function deAnillo(a) { return a.map(function (q) { return [Math.round(q[1]) / 1e6, Math.round(q[0]) / 1e6]; }); }
  // Los huecos de menos de 1 m2 son restos del redondeo
  function dePlano(g) {
    var z = { c: deAnillo(g[0]) }, h = g.slice(1).map(deAnillo).filter(function (a) { return S.area(a) >= 1; });
    if (h.length) z.h = h;
    return z;
  }
  function escala(g) { return Math.cos(g[0][0][1] / 1e6 * Math.PI / 180); }

  // Distancia en m de `q` al tramo a-b, y en que parte del tramo cae (de 0 a 1)
  function alTramo(q, a, b, k) {
    var ux = (b[0] - a[0]) * k, uy = b[1] - a[1], px = (q[0] - a[0]) * k, py = q[1] - a[1], l = ux * ux + uy * uy;
    var t = l ? Math.max(0, Math.min(1, (px * ux + py * uy) / l)) : 0;
    return { t: t, d: Math.sqrt((px - t * ux) * (px - t * ux) + (py - t * uy) * (py - t * uy)) * M };
  }

  /* Pone en los bordes de `g` los vertices de `o` que caen encima: sin esto, dos zonas vecinas no comparten borde
   * (una tiene vertices que la otra no, o a unos centimetros) y al unirlas queda una rendija. Con `mueve`, los casi iguales se igualan */
  function casar(g, o, mueve) {
    var k = escala(g), v = [].concat.apply([], o);
    return g.map(function (a) {
      var b = mueve ? a.map(function (q) {
        var m = null, d = CERCA;
        v.forEach(function (w) { var x = Math.sqrt(Math.pow((w[0] - q[0]) * k, 2) + Math.pow(w[1] - q[1], 2)) * M; if (x <= d) { d = x; m = w; } });
        return m || q;
      }) : a, r = [];
      for (var i = 0; i + 1 < b.length; i++) {
        r.push(b[i]);
        v.map(function (w) { return { w: w, x: alTramo(w, b[i], b[i + 1], k) }; }).filter(function (y) { return y.x.d <= CERCA && y.x.t > 0 && y.x.t < 1; })
          .sort(function (x, y) { return x.x.t - y.x.t; }).forEach(function (y) { r.push(y.w); });
      }
      r.push(b[b.length - 1]);
      return r;
    });
  }

  // Dos zonas en una. null si no se tocan, o solo en una esquina
  function unir(a, b) {
    var A = casar(aPlano(a), aPlano(b), true), u = PC.union(A, casar(aPlano(b), A));
    return u.length === 1 ? dePlano(u[0]) : null;
  }

  function dentro(q, z) {
    return anillos(z).reduce(function (d, a) {
      for (var i = 0; i < a.length; i++) {
        var u = a[i], v = a[(i + 1) % a.length];
        if ((u[0] > q[0]) !== (v[0] > q[0]) && q[1] < (v[1] - u[1]) * (q[0] - u[0]) / (v[0] - u[0]) + u[1]) d = !d;
      }
      return d;
    }, false);
  }

  // m2 de copa de los arboles sueltos `l` ({ lat, lon, c: ancho en m }) que caen en alguna de las zonas. Nunca mas que las zonas
  function descuento(l, zonas) {
    var copa = l.reduce(function (n, a) { return n + (zonas.some(function (z) { return dentro([a.lat, a.lon], z); }) ? Math.PI * a.c * a.c / 4 : 0); }, 0);
    return Math.min(copa, zonas.reduce(function (n, z) { return n + m2(z); }, 0));
  }

  /* S.cortar, tambien con huecos: la raya ha de pasar por la mayor parte de la zona sin contar el hueco. Si no, una raya que solo
   * cruza el recinto de dentro partiria la zona que lo rodea */
  function cortar(z, a, b) {
    var x = S.cortar(z.c, a, b);
    if (!x || !z.h) return x && { partes: x.partes.map(function (c) { return { c: c }; }), largo: x.largo };
    for (var i = 0, libre = 0, pasa = 0; i < 200; i++) {
      var t = x.desde + (x.hasta - x.desde) * (i + .5) / 200;
      if (dentro([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], z)) { libre++; if (t >= 0 && t <= 1) pasa++; }
    }
    if (pasa < S.CRUCE * libre) return null;
    var h = z.h.map(function (c) { return aPlano({ c: c }); });
    var l = x.partes.reduce(function (r, c) { return r.concat(PC.difference(aPlano({ c: c }), h).map(dePlano)); }, []).filter(function (y) { return m2(y) >= S.MIN_ZONA; });
    return l.length < 2 ? null : { partes: l, largo: x.largo };
  }

  /* Recinto con los puntos marcados: lo que quede fuera de la parcela no cuenta, y lo de dentro se quita de las zonas que pisa.
   * { nueva, zonas }: las que quedan, con lo demas que llevaran. null si se cruza a si mismo, sale en varios trozos o es minimo */
  function recinto(parcela, zonas, puntos) {
    if (puntos.length < 3) return null;
    var p = PC.union(aPlano({ c: puntos }));
    if (p.length !== 1 || p[0].length !== 1) return null;
    var P = aPlano({ c: parcela }), n = PC.intersection(casar(p[0], P, true), P).filter(function (g) { return S.area(deAnillo(g[0])) >= S.MIN_ZONA; });
    if (n.length !== 1) return null;
    var N = n[0], nueva = dePlano(N), quedan = [];
    zonas.forEach(function (z) {
      var A = casar(aPlano(z), N), B = casar(N, A);
      if (PC.intersection(A, B).reduce(function (s, g) { return s + m2(dePlano(g)); }, 0) < 1) { quedan.push(z); return; }
      PC.difference(A, B).map(dePlano).forEach(function (x) {
        if (m2(x) >= S.MIN_ZONA) quedan.push(Object.assign({}, z, { h: undefined }, x));
        else nueva = unir(nueva, x) || nueva;                // una esquirla junto al borde se la queda el recinto
      });
    });
    return { nueva: nueva, zonas: quedan };
  }

  // El punto, llevado a la esquina o al borde que tenga a menos de `tol` metros: con el dedo no se acierta justo en el linde
  function pegar(zonas, q, tol) {
    var p = [q[1] * 1e6, q[0] * 1e6], k = Math.cos(q[0] * Math.PI / 180), v = null, b = null;
    zonas.forEach(function (z) {
      aPlano(z).forEach(function (a) {
        for (var i = 0; i + 1 < a.length; i++) {
          var e = alTramo(p, a[i], a[i], k).d, x = alTramo(p, a[i], a[i + 1], k);
          if (e <= tol && (!v || e < v.d)) v = { d: e, q: a[i] };
          if (x.d <= tol && (!b || x.d < b.d)) b = { d: x.d, q: [a[i][0] + x.t * (a[i + 1][0] - a[i][0]), a[i][1] + x.t * (a[i + 1][1] - a[i][1])] };
        }
      });
    });
    return deAnillo([(v || b || { q: p }).q])[0];
  }

  return { m2: m2, anillos: anillos, dentro: dentro, descuento: descuento, unir: unir, cortar: cortar, recinto: recinto, pegar: pegar };
});
