"""App de riego: horas por sector, copa, riego hecho, cuaderno, SIGPAC y textos ES/CA."""
import json
import random
import re
import shutil
import subprocess
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
SITE = RAIZ / "site"
MUESTRA = RAIZ / "tests" / "muestra"
NODE = shutil.which("node")

DATOS = """
const S=require('./sectores.js'), B=require('./balance.js'), C=require('./cultivos.js'), ORIG=JSON.parse(JSON.stringify(C.ESTUDIADOS)), Q=require('./cuaderno.js'), AR=require('./arboles.js'), Z=require('./zonas.js'), M=require('./tiempo.js'), F=require('./fotos.js'), SU=require('./suelos.js'), IN=require('./informe.js'), H=require('./historia.js'), r=(v)=>Array(7).fill(v);
const dias=(a)=>[0,1,2,3,4,5,6].map(i=>new Date(Date.parse(a)+i*864e5).toISOString().slice(0,10));
const d={estaciones:{},dias_pasada:dias('2027-06-07'),dias_semana:dias('2027-06-14'),
 suelos:{franco_arenoso:{agua_disponible_mm_por_m:130}},
 puntos:[{id:'P',lat:39.6,lon:2.9,alt:50,dominio:'dentro',et0_pasada:r(6),lluvia_pasada:r(0),semana_hoy:r(6),
          semana_hoy_tipo:['est','est','prev','prev','prev','prev','prev'],lluvia_semana:[3,0,null,null,null,null,null]}]};
Object.assign(C.ESTUDIADOS.citricos,{Kc_ini:.5,Kc_mid:.5,Kc_end:.5});     // numeros redondos para hacer las cuentas a mano
const I=S.indice(require('../tests/muestra/indice.json')), R=I.regiones[0];
const p={lat:39.61,lon:2.91}, s={cultivo:'citricos',sistema:'goteo',a:5,b:4,g:8,q:4,sup:0,dias:[true,true,false,true,true,false,true]};
"""


@unittest.skipUnless(NODE, "sin node")
class Calculo(unittest.TestCase):
    def js(self, expr):
        o = subprocess.run([NODE, "-e", DATOS + f"console.log(JSON.stringify({expr}))"], cwd=SITE, capture_output=True, text=True)
        self.assertEqual(o.returncode, 0, o.stderr)
        return json.loads(o.stdout)

    def test_meses_de_siembra_y_cosecha(self):
        def e(x):
            return self.js(f"(E=>{x})(require('./epocas.js'))")
        self.assertEqual(e("[E.provincia('7:1:0:0:1:2:3'),E.provincia(''),E.provincia('99:1'),E.provincia(null)]"), [7, 0, 0, 0])
        # la alcachofa: en Espana de agosto a septiembre; en Baleares el dato no cuadra y se ensena el de Espana, diciendolo
        esp = e("E.de('alcachofa','a',0)")
        self.assertEqual(esp, {"m": 1 << 7 | 1 << 8, "de": "sin"})
        self.assertEqual(e("E.de('alcachofa','a',7)"), {"m": esp["m"], "de": "dudoso"})
        self.assertEqual(e("E.de('melon','a',7)"), {"m": 1 << 3 | 1 << 4, "de": "prov"})
        self.assertEqual(e("E.de('aguacate','b',7).de"), "falta")
        self.assertEqual(e("E.de('alcachofa','a',7,{a:4})"), {"m": 4, "de": "mio"})
        self.assertEqual(e("[E.de('cesped','a',7),E.de('pistacho','b',7)]"), [None, None])
        self.assertEqual(e("[E.tramos(1<<11|1|2),E.tramos(4095),E.tramos(8|32)]"), [[[11, 1]], [[0, 11]], [[3, 3], [5, 5]]])
        # todos los cultivos de la lista son de la app, y solo faltan los que no estan en la fuente
        self.assertEqual(sorted(e("Object.keys(S.PARTIDA).filter(c=>!E.de(c,'b',0))")), ["cesped", "cesped_frio", "j_arbustos", "j_aromaticas", "j_flores", "j_mixto", "j_rastreras", "maiz_dulce", "pistacho", "pradera"])
        self.assertEqual(e("E.CULTIVOS.filter(c=>!S.PARTIDA[c])"), [])
        g = "S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{mes:%s})]}]})[0].sectores[0].mes||null"
        self.assertEqual(self.js(g % "{a:4,b:9999}"), {"a": 4})
        self.assertIsNone(self.js(g % "'x'"))

    def test_consulta_rapida(self):
        def co(hoy, regado="null", sector="s"):
            return self.js(f"(x=>[x.estado,x.n,x.falta,x.minutos||0,x.bruta])(S.consulta(d,R,p,{sector},{hoy},{regado}))")
        lunes = co(0)
        self.assertEqual(lunes[:2], ["riega", 5])
        self.assertEqual(lunes[2], lunes[4])
        self.assertEqual(co(5)[1], 2)                               # sabado: solo caben dos riegos, con la misma agua
        self.assertEqual(co(5)[4], lunes[4])
        self.assertEqual(co(6)[1], 1)
        sin = co(2, sector="Object.assign({},s,{q:0})")              # sin caudal hay litros, pero nunca horas
        self.assertEqual((sin[0], sin[2], sin[3]), ("sin_caudal", lunes[4], 0))
        self.assertAlmostEqual(co(2, "{mm:3}", "Object.assign({},s,{q:0})")[2], lunes[4] - 3)
        self.assertAlmostEqual(co(2, "{horas:1}")[2], lunes[4] - 8 * 4 / 20)
        self.assertLess(co(2, "{mm:%f}" % (lunes[4] / 2))[1], 5)
        for q in ("4", "0"):
            self.assertEqual(co(2, "{mm:99}", "Object.assign({},s,{q:%s})" % q)[0], "hecho")
        self.assertEqual(co(6, "{mm:3}")[1], 1)                      # con riego apuntado y en domingo sigue saliendo uno

    def test_horas_por_riego(self):
        r = self.js("S.plan(d,R,p,s)")
        # ETc 21 mm - lluvia 3 mm = 18 netos; /0,9 = 20 mm; x 20 m2 = 400 L; / 32 L/h = 12,5 h; / 5 riegos = 2 h 30
        self.assertEqual(r["estado"], "riega")
        self.assertAlmostEqual(r["neta"], 18)
        self.assertAlmostEqual(r["lluvia"], 3)
        self.assertAlmostEqual(r["litros"], 400)
        self.assertEqual((r["n"], r["minutos"]), (5, 150))

    # ---------------------------------------------------- arboles sueltos con manguera
    ARBOL = "const cl=S.climaDias(d,R,p), su=d.suelos.franco_arenoso, ar=(k,c,o,x)=>AR.dosis({k,c,p:3,o},cl,su,x||1);"

    def ar(self, expr):
        return self.js("(()=>{" + self.ARBOL + "return " + expr + "})()")

    def test_arbol_suelto_litros(self):
        # citricos Kc 0,5 -> cosecha 2 x 0,5 = 1: 42 mm - 3 mm de lluvia = 39 mm a la semana; copa de 2 m = 3,1416 m2
        r = self.ar("ar('limonero',2,'cosecha')")
        self.assertEqual(r["estado"], "riega")
        self.assertAlmostEqual(r["dia"], 39 / 7 * 3.14159265, 5)
        # mantener 0,5: 21 - 3 = 18 mm
        self.assertAlmostEqual(self.ar("ar('limonero',2,'mantener').dia"), 18 / 7 * 3.14159265, 5)
        # el doble de copa, cuatro veces mas agua: el arbol vecino no cuenta
        self.assertAlmostEqual(self.ar("ar('limonero',4,'cosecha').dia/ar('limonero',2,'cosecha').dia"), 4)

    def test_arbol_suelto_mismo_balance_que_un_sector(self):
        # con el mismo coeficiente, los mm netos son los del sector
        a, b = self.ar("[ar('limonero',2,'mantener').dia*7/AR.m2(2), S.plan(d,R,p,s).neta]")
        self.assertAlmostEqual(a, b)

    def test_arbol_suelto_coeficiente(self):
        self.assertEqual(self.js("[AR.coef(.9,'cosecha'),AR.coef(.6,'cosecha'),AR.coef(.9,'mantener'),AR.coef(.1,'mantener'),AR.coef(null,'cosecha'),AR.coef(0,'mantener')]"), [1.45, 1.2, .5, .2, 0, 0])

    def test_arbol_suelto_lo_que_cabe(self):
        # citricos: agua facil = p x 130 x raiz, en una poceta de 3 m
        r = self.ar("[ar('limonero',6,'cosecha',7), C.ESTUDIADOS.citricos.p*130*C.ESTUDIADOS.citricos.Zr_m*AR.m2(3)]")
        self.assertTrue(r[0]["corto"])
        self.assertAlmostEqual(r[0]["cabe"], r[1])
        self.assertLessEqual(r[0]["litros"], r[1] + 2.5)
        self.assertLessEqual(r[0]["dia"] * r[0]["dias"], r[1] * 1.02)
        self.assertFalse(self.ar("ar('limonero',2,'cosecha',2)")["corto"])

    def test_arbol_suelto_sin_dosis(self):
        self.assertEqual(self.ar("[ar('algarrobo',5,'no').estado,ar('olivo',3,'no').estado]"), ["no", "no"])
        self.assertEqual(self.js("(d.puntos[0].lluvia_semana=[3,null,null,null,null,null,null],AR.dosis({k:'olivo',c:3,p:2,o:'cosecha'},S.climaDias(d,R,p),d.suelos.franco_arenoso,7).estado)"), "sin_lluvia")
        self.assertEqual(self.js("(d.puntos[0].lluvia_semana=[60,0,null,null,null,null,null],AR.dosis({k:'olivo',c:3,p:2,o:'cosecha'},S.climaDias(d,R,p),d.suelos.franco_arenoso,7).estado)"), "nada")

    def test_manguera(self):
        self.assertEqual(self.js("[AR.caudal(10,40),AR.caudal(10,4),AR.caudal(0,40),AR.media([15,16,14.5]),AR.media([])]"), [15, 0, 0, 15.2, 0])

    def test_manguera_pesando_el_cubo(self):
        # 13,2 kg con agua y 1,2 vacio = 12 L; en 48 s, 15 L/min
        self.assertEqual(self.js("[AR.pesado(13.2,1.2),AR.caudal(AR.pesado(13.2,1.2),48),AR.pesado(12,0)]"), [12, 15, 12])
        # sin algun peso, al reves o con poca agua no hay litros
        self.assertEqual(self.js("[AR.pesado(12,NaN),AR.pesado(NaN,1),AR.pesado(1,12),AR.pesado(1.9,1),AR.pesado(12,-1)]"), [None] * 5)

    def test_arboles_a_quien_le_toca(self):
        self.assertEqual(self.js("['','2027-06-10','2027-06-09','2027-06-16','2027-06-20'].map(u=>AR.toca({u},7,'2027-06-16'))"), [True, False, True, False, True])

    def test_ruta_por_cercania(self):
        l = "[[1,0],[2,.003],[3,.001],[4,.002]].map(x=>({n:x[0],lat:39,lon:2+x[1]}))"
        self.assertEqual(self.js(f"[AR.orden({l},null),AR.orden({l},[39,2.0031])].map(o=>o.map(a=>a.n))"), [[1, 3, 4, 2], [2, 4, 3, 1]])

    def test_ruta_cronometro(self):
        # 60 s, parada, 30 s mas: 1,5 min a 12 L/min = 18 L; el segundo se salta
        r = self.js("""(()=>{const r=AR.empezar([[7,20],[8,30]]), T=1e12;AR.reloj(r,T);AR.reloj(r,T+60e3);const quieto=AR.segundos(r,T+500e3);AR.reloj(r,T+600e3);
          const a=AR.cerrar(r,T+630e3,12), b=AR.cerrar(r,T+700e3,12,true);return [quieto,a,b,AR.actual(r),r.h,AR.cerrar(r,T,12)]})()""")
        self.assertEqual(r, [60, {"n": 7, "litros": 18}, {"n": 8, "litros": 0}, -1, {"7": 18, "8": 0}, None])
        # un reloj olvidado no suma dias: tres horas como mucho
        self.assertEqual(self.js("AR.segundos({s:0,t:1},9e8)"), 10800)

    def test_arboles_guardado(self):
        x = self.js("""(()=>{const v=AR.vacio();AR.nuevo(v,'olivo',39.1234567,2.9);v.l[0].c=5;v.l[0].o='no';const b=AR.nuevo(v,'olivo',39.2,2.9);v.r=AR.empezar([[1,50],[2,60]]);v.r.h[1]=48;
          const ida=AR.limpiar(JSON.parse(JSON.stringify({sueltos:{abc:v}}))).abc;
          const mala=AR.limpiar({sueltos:{abc:{l:[{n:1,k:'toString',lat:1,lon:1},{n:2,k:'olivo',lat:'<b>',lon:1},{n:3,k:'olivo',lat:39,lon:2,c:900,p:-1,o:'x',u:'ayer'}],d:99,q:-3,med:['a',15],g:[1],r:{l:[[9,1]],h:{}}},'<x>':{l:[]}}});
          return [b.c,b.o,JSON.stringify(ida)===JSON.stringify(v),mala]})()""")
        self.assertEqual(x[:3], [5, "no", True])
        self.assertEqual(x[3], {"abc": {"l": [{"n": 3, "k": "olivo", "lat": 39, "lon": 2, "c": 3.5, "p": 2, "o": "mantener", "u": ""}], "d": 7, "q": 0, "cubo": 10, "med": [15], "peso": False, "tara": None, "seg": 0, "g": None, "r": None}})
        self.assertEqual(self.js("[AR.limpiar(null),AR.limpiar({sueltos:[]}),AR.limpiar({sueltos:{a:1}})]"), [{}, {}, {}])

    def test_arboles_suelo_elegido(self):
        self.assertEqual(self.js("['franco_arcilloso','franco_arenoso','otro',undefined].map(s=>AR.limpiar({sueltos:{a:Object.assign(AR.vacio(),{s})}}).a.s||'')"), ["franco_arcilloso", "franco_arenoso", "", ""])

    def test_mismo_balance_que_la_pagina_de_detalle(self):
        a, b = self.js("""[S.plan(d,R,p,s).bruta, B.semanaEnCurso({et0Pasada:r(6),kcPasada:r(.5),lluviaPasada:r(0),
          raw:B.raw(C.ESTUDIADOS.citricos,d.suelos.franco_arenoso),et0Semana:r(6),kcSemana:r(.5),lluviaSemana:d.puntos[0].lluvia_semana,
          pasados:[true,true,false,false,false,false,false],eficiencia:.9,superficieM2:20}).bruta]""")
        self.assertEqual(a, b)

    def test_aspersion_y_manta(self):
        i = self.js("[S.instalacion({sistema:'aspersion',a:12,b:12,g:9,q:1500}), S.instalacion({sistema:'superficie',sup:1000,q:20})]")
        self.assertEqual(i, [{"m2": 144, "lh": 1500}, {"m2": 1000, "lh": 20000}])

    def test_lluvia_que_falta_no_es_cero(self):
        self.assertEqual(self.js("(d.puntos[0].lluvia_semana=[3,null,null,null,null,null,null],S.plan(d,R,p,s).estado)"), "sin_lluvia")

    def test_poca_agua_y_sin_caudal(self):
        self.assertEqual(self.js("(d.puntos[0].semana_hoy=r(1),S.plan(d,R,p,s).estado)"), "nada")
        self.assertEqual(self.js("S.plan(d,R,p,Object.assign({},s,{q:0})).estado"), "sin_caudal")
        self.assertEqual(self.js("S.plan(d,R,{lat:39.0,lon:1.2},s).estado"), "fuera")

    def test_regiones(self):
        self.assertEqual(self.js("[[39.6,2.9],[37.4,-6],[41.4,2.1]].map(q=>(S.regionDe(I.regiones,...q)||{id:null}).id)"), ["baleares", "peninsula", None])

    def test_region_nueva_o_retirada(self):
        # una region que se anade al indice funciona sin tocar la app
        nueva = "Object.assign({},R,{id:'nueva',bbox:{oeste:1,sur:38,este:5,norte:42},max_km:20,dominios_con_error:['otro']})"
        self.assertEqual(self.js(f"S.regionDe([R,{nueva}],41.4,2.1).id"), "nueva")
        self.assertEqual(self.js(f"(x=>[x.estado,x.conError])(S.plan(d,{nueva},p,s))"), ["riega", False])
        # y si se retira, las parcelas guardadas no se pierden
        self.assertEqual(self.js("S.limpiar({parcelas:[{id:'a',lat:41.4,lon:2.1,sectores:[s]}]}).length"), 1)

    def test_cajas_que_se_pisan(self):
        # A y B comparten caja. A: punto en lon 2,0 (max 4,5 km). B: en lon 2,1 (max 8 km). A 39 grados, 0,01 de longitud son 0,86 km
        def reg(lon, datos="{A:a,B:b}", regiones="[A,B]", x=""):
            return self.js(f"""(()=>{{const caja={{oeste:1,sur:38,este:3,norte:40}}, A=Object.assign({{}},R,{{id:'A',bbox:caja,max_km:4.5}}), B=Object.assign({{}},R,{{id:'B',bbox:caja,max_km:8}});
              const f=(lon)=>({{dias_semana:d.dias_semana,estaciones:{{}},puntos:[Object.assign({{}},d.puntos[0],{{lat:39,lon}})]}}), a=f(2), b=f(2.1); {x}
              const datos={datos}, r=S.regionDe({regiones},39,{lon},datos); return [r.id, S.sinDatos(r,datos[r.id],'2027-06-16'), datos[r.id]&&datos[r.id].puntos?!!S.puntoDe(datos[r.id],r,39,{lon}):null]}})()""")
        self.assertEqual(reg(2.02), ["A", None, True])
        self.assertEqual(reg(2.08), ["B", None, True])                              # antes, la primera: A, y fuera de zona
        self.assertEqual(reg(2.08, regiones="[B,A]"), ["B", None, True])            # el orden del indice da igual
        self.assertEqual(reg(2.02, regiones="[B,A]"), ["A", None, True])
        self.assertEqual(reg(2.18), ["B", None, True])                              # 6,9 km: vale el limite de B, no el de A
        self.assertEqual(reg(2.3), ["B", None, False])                              # 17 km: fuera de zona
        self.assertEqual(reg(1.94), ["A", None, False])                             # 5,2 km del de A, el mas cercano: fuera
        # sin todos los ficheros no se elige; una region caida solo cuenta si no hay otra que sirva
        self.assertEqual(reg(2.08, datos="{B:b}")[:2], ["A", "cargando"])
        self.assertEqual(reg(2.08, datos="{A:'error',B:b}"), ["B", None, True])
        self.assertEqual(reg(2.02, datos="{A:'error',B:b}"), ["B", None, True])
        self.assertEqual(reg(1.95, datos="{A:'error',B:b}")[:2], ["A", "error"])
        self.assertEqual(reg(1.95, x="A.disponible=false;")[:2], ["A", "sin_region"])
        # una estacion a menos de 1 km tambien es un punto
        self.assertEqual(reg(2.02, x="b.estaciones.E={lat:39,lon:2.025};b.puntos.push(Object.assign({},b.puntos[0],{id:'E',lon:2.025}));"), ["B", None, True])

        # si el punto mas cercano queda fuera del limite de su region y otra si llega, sirve la otra (en cualquier orden del indice)
        for orden in ("[A,B]", "[B,A]"):
            self.assertEqual(reg(2.045, regiones=orden, x="A.max_km=3;"), ["B", None, True])

    def test_la_estacion_mas_cercana(self):
        # dos estaciones a menos de 1 km: la mas cercana, en cualquier orden
        x = """(l=>S.puntoDe({estaciones:{E:{lat:39,lon:2.008},F:{lat:39,lon:2.002}},puntos:l.map(id=>Object.assign({},d.puntos[0],{id,lat:39,lon:2}))},R,39,2).id)"""
        self.assertEqual(self.js(f"[{x}(['E','F']),{x}(['F','E'])]"), ["F", "F"])

    def test_datos_atrasados(self):
        # semana del 14 al 20 de junio. Con mas de 3 dias puede haber llovido sin que lo digan los datos
        e = lambda calc, hoy, mia="null": self.js(f"S.sinDatos(R,Object.assign({{}},d,{{fecha_calculo:{calc}}}),'{hoy}',{mia})")   # noqa: E731
        self.assertIsNone(e("'2027-06-14'", "2027-06-17"))
        self.assertEqual(e("'2027-06-14'", "2027-06-18"), "atrasado")
        # con la lluvia de todos los dias que faltan (0 vale), si hay cantidad; con uno sin apuntar, no
        mia = "{'2027-06-14':0,'2027-06-15':12,'2027-06-16':0%s}"
        self.assertIsNone(e("'2027-06-14'", "2027-06-18", mia % ",'2027-06-17':0"))
        self.assertEqual(e("'2027-06-14'", "2027-06-18", mia % ""), "atrasado")
        # con la lluvia apuntada, el aviso de los 2 dias tampoco tiene que salir
        falta = lambda m: self.js(f"S.faltaLluvia(Object.assign({{}},d,{{fecha_calculo:'2027-06-14'}}),'2027-06-16',{m})")       # noqa: E731
        self.assertEqual([falta("null"), falta("{'2027-06-14':0}"), falta("{'2027-06-14':0,'2027-06-15':3}")], [True, True, False])
        # sin fecha, con una que no vale o del futuro no se inventa el atraso
        for c in ("undefined", "'ayer'", "'2027-06-19'"):
            self.assertIsNone(e(c, "2027-06-18"), c)
        self.assertEqual(self.js("['2027-06-16','2027-06-14','2027-06-20'].map(f=>S.atraso({fecha_calculo:f},'2027-06-16'))"), [0, 2, 0])

    def test_la_web_dice_cuantos_cultivos_hay(self):
        n, web = self.js("Object.keys(S.PARTIDA).length"), (SITE / "info.html").read_text(encoding="utf-8")
        self.assertEqual(set(re.findall(r"(\d+) cultivos y zonas|(\d+) cultius i zones", web)), {(str(n), ""), ("", str(n))})

    def test_indice_que_no_vale(self):
        self.assertEqual(self.js("[null,{},{contrato:2,regiones:I.regiones},{contrato:1,regiones:[]},{contrato:1,regiones:[{id:'x',fichero:'x.json'}]},"
                                 "{contrato:1,regiones:[Object.assign({},R,{fichero:'../../x.json'})]}].map(S.indice)"), [None] * 6)

    def test_cuando_no_se_dan_cantidades(self):
        # semana del 14 al 20 de junio
        e = lambda region, datos, hoy: self.js(f"S.sinDatos({region},{datos},'{hoy}')")          # noqa: E731
        self.assertIsNone(e("R", "d", "2027-06-14"))
        self.assertIsNone(e("R", "d", "2027-06-20"))
        self.assertEqual(e("R", "d", "2027-06-21"), "espera")          # lunes, antes de que salgan los nuevos
        self.assertEqual(e("R", "d", "2027-06-28"), "caducado")
        self.assertEqual(e("Object.assign({},R,{disponible:false})", "d", "2027-06-16"), "sin_region")
        self.assertEqual(e("null", "null", "2027-06-16"), "fuera")
        self.assertEqual(e("R", "undefined", "2027-06-16"), "cargando")
        self.assertEqual(e("R", "'error'", "2027-06-16"), "error")

    def test_lluvia_provisional(self):
        # S y O solo son provisionales donde llega AEMET; en una region que siempre usa Open-Meteo, no
        x = "(d.puntos[0].lluvia_pasada_fuente=%s,S.plan(d,R,p,s).provisional)"
        self.assertTrue(self.js(x % "['A','A','A','A','A','S','O']"))
        self.assertFalse(self.js(x % "r('A')"))
        self.assertFalse(self.js(x % "null"))
        self.assertFalse(self.js("(R.lluvia_pasada=I.regiones[1].lluvia_pasada,%s)" % (x % "r('O')")))
        # en Baleares, si AEMET falta en todos los puntos, el indice dice que la usa: es provisional
        self.assertTrue(self.js(x % "r('O')"))

    def test_estacion_sin_la_lluvia_de_un_dia(self):
        # ese dia vale la lluvia de la red; antes, la parcela se quedaba sin cantidad
        x = self.js("""(()=>{const e={lat:p.lat,lon:p.lon}, siar={completa:true,et0:r(5),lluvia:[0,0,null,0,0,0,0]};
          const q=Object.assign({},d.puntos[0],{id:'E',lat:p.lat,lon:p.lon,siar_pasada:siar,lluvia_pasada:[9,9,7,9,9,9,9],lluvia_pasada_fuente:['A','A','O','A','A','A','A']});
          const D=Object.assign({},d,{estaciones:{E:e},puntos:[q]}), m=S.lluviaDatos(D,R,p);return [S.plan(D,R,p,s).estado,D.dias_pasada.map(f=>m[f]),S.plan(D,R,p,s).provisional]})()""")
        self.assertNotEqual(x[0], "sin_lluvia")
        self.assertEqual(x[1], [0, 0, 7, 0, 0, 0, 0])
        self.assertTrue(x[2])

    def test_wkt_sigpac(self):
        w = self.js("S.wkt('POLYGON((2 39,2.02 39,2.02 39.01,2 39.01,2 39),(2.001 39.001,2.002 39.001,2.002 39.002,2.001 39.001))')")
        self.assertAlmostEqual(w["lat"], 39.005)
        self.assertAlmostEqual(w["lon"], 2.01)
        self.assertEqual(w["contorno"][0], [39, 2])
        self.assertIsNone(self.js("S.wkt('nada')"))

    def test_lo_guardado_se_limpia(self):
        n = self.js("""S.limpiar({parcelas:[{id:'a1',nombre:'X',lat:39.6,lon:2.9,sectores:[s,{cultivo:'__proto__',sistema:'goteo',dias:s.dias}]},
          {id:'<b>',lat:39.6,lon:2.9,sectores:[]},{id:'b',lat:0,lon:0,sectores:[]},null]})""")
        self.assertEqual([(q["id"], len(q["sectores"])) for q in n], [("a1", 1)])
        self.assertEqual(self.js("S.limpiar(null)"), [])

    def test_contorno_guardado(self):
        base = "id:'a',nombre:'X',lat:39.6,lon:2.9,sectores:[s]"
        c = "[[39.6,2.9],[39.6,2.9012345678],[39.601,2.901],[39.601,2.9],[39.6,2.9]]"
        def sig(extra):
            return self.js(f"S.limpiar({{parcelas:[{{{base},sigpac:{{ref:'7:1:0:0:1:2:3',ha:1.2,uso:'CI'{extra}}}}}]}})[0].sigpac")
        self.assertEqual(sig(f",contorno:{c}")["contorno"][1], [39.6, 2.901235])
        # parcelas y copias anteriores: sin contorno, y con lo demas intacto
        self.assertEqual(sig(""), {"ref": "7:1:0:0:1:2:3", "ha": 1.2, "uso": "CI", "contorno": None})
        for malo in ("'x'", "[[39.6,2.9]]", "[[39.6,2.9],[0,0],[39.6,2.9],[39.6,2.9]]", "[['<b>',2.9],[39.6,2.9],[39.6,2.9],[39.6,2.9]]", "Array(5000).fill([39.6,2.9])"):
            self.assertIsNone(sig(f",contorno:{malo}")["contorno"], malo)
        # guardar y volver a leer no lo cambia
        self.assertTrue(self.js(f"(x=>JSON.stringify(S.contorno(x))===JSON.stringify(x))(S.contorno({c}))"))

    # 100 m al norte por 50 m al este, y una parcela en U: dos brazos de 30 m unidos por abajo
    GEO = ("const K=.0009/Math.cos(39.6*Math.PI/180), pt=(x,y)=>[39.6+y*.000009,2.9+x*K/100], R=[pt(0,0),pt(50,0),pt(50,100),pt(0,100),pt(0,0)],"
           "U=[pt(0,0),pt(90,0),pt(90,100),pt(60,100),pt(60,30),pt(30,30),pt(30,100),pt(0,100),pt(0,0)], n=z=>Math.round(S.area(z)/50)*50;")

    def geo(self, expr):
        return self.js(f"(()=>{{{self.GEO}return {expr}}})()")

    def test_dibujo_sin_deformar(self):
        # el doble de alta que de ancha, con el norte arriba y centrada
        p = self.geo("S.encaja(R,100,100)(R).map(q=>q.map(v=>Math.round(v)))")
        self.assertEqual(p, [[25, 100], [75, 100], [75, 0], [25, 0], [25, 100]])
        self.assertEqual(self.geo("n(R)"), 5000)

    def test_cortar_una_zona(self):
        self.assertEqual(self.geo("S.cortar(R,pt(-5,40),pt(55,40)).partes.map(n).sort()"), [2000, 3000])
        # la raya puede quedarse algo corta, pero no a medias, ni fuera, ni en un punto
        self.assertEqual(self.geo("S.cortar(R,pt(5,40),pt(45,40)).partes.map(n).sort()"), [2000, 3000])
        for a, b in (("pt(5,40)", "pt(20,40)"), ("pt(60,0)", "pt(60,100)"), ("pt(9,9)", "pt(9,9)"), ("pt(-5,.05)", "pt(55,.05)")):
            self.assertIsNone(self.geo(f"S.cortar(R,{a},{b})"), (a, b))

    def test_cortar_con_entrantes(self):
        # U de 6900 m2: solo se parte el brazo por el que pasa el dedo, y no se pierde superficie
        self.assertEqual(self.geo("S.cortar(U,pt(-5,60),pt(35,60)).partes.map(n).sort((a,b)=>a-b)"), [1200, 5700])
        self.assertEqual(self.geo("S.cortar(U,pt(55,60),pt(95,60)).partes.map(n).sort((a,b)=>a-b)"), [1200, 5700])
        # el nombre cae dentro de la zona, no en el hueco
        self.assertTrue(self.geo("(q=>{const x=(q[1]-2.9)/K*100,y=(q[0]-39.6)/.000009;return y<30||x<30||x>60})(S.interior(U))"))

    def test_unir_dos_zonas(self):
        # el caso real: se corta, y una parte se vuelve a cortar; la esquina de ese corte cae en medio del borde de la primera zona
        d = "const t=S.cortar(R,pt(-5,30),pt(55,45)).partes.map(c=>({c:S.contorno(c)})), g=t[0].c.some(q=>q[0]>39.6008)?t[0]:t[1], a=t.find(z=>z!==g), [x,y]=Z.cortar(g,pt(-5,70),pt(25,20)).partes.map(z=>({c:S.contorno(z.c)}));"
        z = lambda e: self.js(f"(()=>{{{self.GEO}{d}return {e}}})()")
        self.assertEqual(z("[n(Z.unir(x,y).c)===n(g.c), 'h' in Z.unir(x,y), n(Z.unir(Z.unir(x,y),a).c)]"), [True, False, 5000])
        # valen las que ya estan guardadas con unos centimetros de diferencia; no, las separadas ni las que solo se tocan en una esquina
        c = "(x0,y0,x1,y1)=>({c:[pt(x0,y0),pt(x1,y0),pt(x1,y1),pt(x0,y1),pt(x0,y0)]})"
        self.assertEqual(self.geo(f"(c=>[n(Z.unir(c(0,0,50,40),c(0,40.3,50,100)).c), Z.unir(c(0,0,50,40),c(0,45,50,100)), Z.unir(c(0,0,20,40),c(20,40,50,100))])({c})"), [5000, None, None])

    def test_recinto_con_puntos(self):
        pr = "const q=(x0,y0,x1,y1)=>[pt(x0,y0),pt(x1,y0),pt(x1,y1),pt(x0,y1)], m=z=>Math.round(Z.m2(z)/50)*50;"
        x = lambda e: self.js(f"(()=>{{{self.GEO}{pr}return {e}}})()")
        # dentro, sin tocar el linde: la zona de alrededor queda con un hueco y entre las dos suman lo de antes
        r = "Z.recinto(R,[{c:R,v:'s:a'}],q(10,20,30,60))"
        self.assertEqual(x(f"(r=>[m(r.nueva),r.zonas.map(z=>[m(z),z.v,z.h.length])])({r})"), [800, [[4200, "s:a", 1]]])
        # el hueco se guarda, y al unirlas desaparece. El nombre no cae dentro del hueco
        self.assertEqual(x(f"(r=>[S.limpiar({{parcelas:[{{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({{id:'a'}},s)],sigpac:{{ref:'7:1',contorno:R}},zonas:[{{c:r.nueva.c,s:''}},{{c:r.zonas[0].c,h:r.zonas[0].h,s:'a'}}]}}]}})[0].zonas.map(z=>[z.s,'h' in z,m(z)]), m(Z.unir(r.nueva,r.zonas[0])), 'h' in Z.unir(r.nueva,r.zonas[0])])({r})"),
                         [[["", False, 800], ["a", True, 4200]], 5000, False])
        self.assertTrue(x(f"(r=>{{const [a,b]=S.interior(r.zonas[0].c,r.zonas[0].h),X=(b-2.9)/K*100,Y=(a-39.6)/.000009;return X<10||X>30||Y<20||Y>60}})({r})"))
        # a caballo de dos zonas y saliendose de la parcela: solo cuenta lo de dentro, y se quita de las dos
        self.assertEqual(x("(r=>[m(r.nueva),r.zonas.map(z=>[m(z),z.v])])(Z.recinto(R,[{c:q(0,0,50,50),v:'a'},{c:q(0,50,50,100),v:'b'}],q(-10,40,20,60)))"), [400, [[2300, "a"], [2300, "b"]]])
        # cruzado, fuera, minimo o en dos trozos: no vale
        for malo in ("[pt(10,10),pt(40,40),pt(40,10),pt(10,40)]", "q(60,0,80,20)", "q(10,10,12,12)", "[pt(1,1),pt(9,9)]"):
            self.assertIsNone(x(f"Z.recinto(R,[{{c:R}}],{malo})"), malo)
        self.assertIsNone(x("Z.recinto(U,[{c:U}],q(-5,60,95,80))"))

    def test_cortar_alrededor_de_un_recinto(self):
        x = lambda a, b: self.geo(f"(r=>[r.nueva,r.zonas[0]].map(z=>(y=>y&&y.partes.map(z=>Math.round(Z.m2(z)/10)*10).sort((a,b)=>a-b))(Z.cortar(z,{a},{b}))))(Z.recinto(R,[{{c:R}}],[pt(5,20),pt(45,20),pt(45,60),pt(5,60)]))")
        self.assertEqual(x("pt(3,40)", "pt(47,40)"), [[800, 800], None])                 # solo por el recinto: se parte el recinto
        self.assertEqual(x("pt(-5,80)", "pt(55,80)"), [None, [1000, 2400]])              # por fuera: el recinto queda entero
        self.assertEqual(x("pt(-5,40)", "pt(55,40)")[1], [1200, 2200])

    def test_punto_pegado_al_linde(self):
        x = lambda p, m: self.geo(f"(q=>[Math.round((q[1]-2.9)/K*100),Math.round((q[0]-39.6)/.000009)])(Z.pegar([{{c:R}}],{p},{m}))")
        self.assertEqual([x("pt(48,30)", 3), x("pt(49,98)", 3), x("pt(40,30)", 3)], [[50, 30], [50, 100], [40, 30]])

    def test_sectores_sobrantes(self):
        # el caso real: olivo y almendro ya estaban y, al dividir, se crearon otra vez
        P = ("const p={id:'p1',zonas:[{c:[],s:'n1'},{c:[],s:'n2'}],sectores:[{id:'v1',cultivo:'olivo',q:4},{id:'v2',cultivo:'almendro',q:6},"
             "{id:'n1',cultivo:'almendro',q:0},{id:'n2',cultivo:'olivo',q:2}].map(x=>Object.assign({},s,x))},"
             "ap=[{id:'a',p:'p1',s:'v1',mm:4},{id:'b',p:'p1',s:'n2',mm:5},{id:'c',p:'otra',s:'v1',mm:6}];")
        x = lambda e: self.js(f"(()=>{{{P}return {e}}})()")
        self.assertEqual(x("S.sobrantes(p).map(x=>[x.s.id,x.con.id])"), [["v1", "n2"], ["v2", "n1"]])
        # queda la instalacion del dibujado; si le falta el caudal, la que ya habia
        self.assertEqual(x("S.unirSectores(p,p.sectores[0],p.sectores[3],ap).sectores.map(z=>[z.id,z.cultivo,z.q])"), [["v2", "almendro", 6], ["n1", "almendro", 0], ["n2", "olivo", 2]])
        self.assertEqual(x("S.unirSectores(p,p.sectores[1],p.sectores[2],ap).sectores.map(z=>[z.id,z.q])"), [["v1", 4], ["n1", 6], ["n2", 2]])
        # ningun apunte se pierde, y los de otra parcela no se tocan
        self.assertEqual(x("S.unirSectores(p,p.sectores[0],p.sectores[3],ap).apuntes"),
                         [{"id": "a", "p": "p1", "s": "n2", "mm": 4}, {"id": "b", "p": "p1", "s": "n2", "mm": 5}, {"id": "c", "p": "otra", "s": "v1", "mm": 6}])
        # con dos zonas del mismo cultivo no se adivina con cual; sin dividir, no sobra ninguno
        self.assertEqual(x("(p.sectores[2].cultivo='olivo',S.sobrantes(p).map(x=>x.con))"), [None, None])
        self.assertEqual(x("(p.zonas=[],S.sobrantes(p))"), [])

    def test_situacion_de_hoy(self):
        # s riega L, M, J, V y D. hoy: lunes = 0
        def sit(hoy, mm="[0,0,0,0,0,0,0]", sector="s", datos=""):
            return self.js(f"((h,z)=>({datos}S.situacion(S.plan(d,R,p,z,h),z,h)))({{hoy:{hoy},mm:{mm}}},{sector})")
        self.assertEqual(sit(0), {"k": "toca"})
        self.assertEqual(sit(0, "[4,0,0,0,0,0,0]"), {"k": "dia", "prox": 1})        # ya regado hoy
        self.assertEqual(sit(2), {"k": "dia", "prox": 3})                           # miercoles no toca
        self.assertEqual(sit(6, "[4,0,0,0,0,0,4]"), {"k": "toca"})                  # falta agua y no quedan dias
        self.assertEqual(sit(3, "[10,10,0,0,0,0,0]"), {"k": "dia"})                 # semana hecha
        self.assertEqual(sit(0, datos="d.puntos[0].semana_hoy=r(1),"), {"k": "dia"})    # no hace falta
        self.assertEqual(sit(0, sector="Object.assign({},s,{q:0})"), {"k": "falta"})
        self.assertEqual(sit(0, sector="Object.assign(S.sectorNuevo('maiz'),{inicio:''})"), {"k": "falta"})
        # sin datos nunca sale «al dia»
        for e in ("cargando", "error", "caducado", "atrasado", "espera", "sin_region", "fuera", "incompleto", "sin_lluvia"):
            self.assertEqual(self.js(f"S.situacion({{estado:'{e}'}},s,null)"), {"k": "sin"}, e)

    def test_inicio(self):
        def ini(hoy, *zonas, datos=""):                                             # zonas: (sector, mm ya apuntados)
            l = ",".join(f"['{i}',{z},{m}]" for i, (z, m) in enumerate(zonas))
            return self.js(f"(()=>{{{datos}return S.inicio([{l}].map(([id,z,mm])=>{{const h={{hoy:{hoy},mm}};return {{id,s:z,hecho:h,r:S.plan(d,R,p,z,h)}}}}))}})()")
        nada, sin_q, mx = "r(0)", "Object.assign({},s,{q:0})", "Object.assign(S.sectorNuevo('maiz'),{inicio:''})"
        x = ini(0, ("s", nada), ("s", "[4,0,0,0,0,0,0]"), (mx, nada), (sin_q, nada))
        self.assertEqual(x["estado"], "toca")
        self.assertEqual([(y["id"], y["hecho"]) for y in x["hoy"]], [("0", False), ("1", True)])
        self.assertEqual((x["prox"]["dia"], [y["id"] for y in x["prox"]["l"]]), (1, ["1"]))
        self.assertEqual(x["avisos"], [{"id": "2", "k": "sin_fecha"}, {"id": "3", "k": "sin_caudal"}])
        self.assertEqual(ini(0, ("s", "[4,0,0,0,0,0,0]"))["estado"], "hecho")
        x = ini(2, ("s", nada), ("s", nada))                                        # miercoles no toca; el jueves, las dos
        self.assertEqual((x["estado"], x["hoy"], x["prox"]["dia"], len(x["prox"]["l"])), ("no", [], 3, 2))
        # ultimo dia y falta agua: no cuenta como zona de hoy, se avisa
        x = ini(5, ("Object.assign({},s,{dias:[true,true,false,true,true,false,false]})", "[4,0,0,0,0,0,0]"))
        self.assertEqual((x["estado"], x["hoy"], x["avisos"]), ("sin_dias", [], [{"id": "0", "k": "sin_dias"}]))
        # con un caudal imposible no se manda regar
        x = ini(0, ("Object.assign({},s,{q:.1})", nada))
        self.assertEqual((x["estado"], x["hoy"], x["avisos"][0]["k"]), ("falta", [], "imposible"))
        self.assertEqual(ini(0, ("s", nada), datos="d.puntos[0].semana_hoy=r(1);")["estado"], "nada")
        self.assertEqual(ini(3, ("s", "[10,10,0,0,0,0,0]"))["estado"], "semana")
        self.assertEqual(ini(0, (mx, nada))["estado"], "falta")
        # sin datos no se dice nunca que no hace falta regar
        self.assertEqual(self.js("S.inicio([{id:'a',s,hecho:null,r:{estado:'espera'}}])"), {"hoy": [], "prox": None, "avisos": [], "sin": 1, "estado": "sin"})
        x = self.js("(()=>{d.puntos[0].semana_hoy=r(1);const h={hoy:0,mm:r(0)};return S.inicio([{id:'a',s,hecho:h,r:S.plan(d,R,p,s,h)},{id:'b',s,hecho:null,r:{estado:'error'}}])})()")
        self.assertEqual((x["estado"], x["sin"]), ("ya", 1))

    def test_zonas_guardadas(self):
        def zonas(z, contorno="R"):
            return self.geo(f"S.limpiar({{parcelas:[{{id:'a',lat:39.6,lon:2.9,sigpac:{{ref:'7:1',ha:.5,contorno:{contorno}}},sectores:[Object.assign({{id:'s7'}},s)],zonas:{z}}}]}})[0].zonas.map(x=>[x.s,n(x.c)])")
        dos = "S.cortar(R,pt(-5,40),pt(55,40)).partes.map((c,i)=>({c,s:['s7','borrado'][i]}))"
        self.assertEqual({k for k, _ in zonas(dos)}, {"s7", ""})          # el sector borrado deja su zona sin cultivo
        self.assertEqual(sorted(v for _, v in zonas(dos)), [2000, 3000])
        # parcelas anteriores, zonas rotas o sin contorno: sin dividir
        for z, c in (("undefined", "R"), ("[{c:R,s:'s7'}]", "R"), ("[{c:'x',s:'s7'},null]", "R"), (dos, "null")):
            self.assertEqual(zonas(z, c), [], z)
        # un cultivo nuevo se guarda sin caudal: la app no da horas hasta saber como se riega
        self.assertEqual(self.js("S.plan(d,R,p,Object.assign(S.sectorNuevo('citricos'),{q:0})).estado"), "sin_caudal")

    def test_kc_igual_que_los_datos_semanales(self):
        # el calendario de la app reproduce el Kc que Capitulo-2 publica con los datos de la semana
        n = 0
        for f in (MUESTRA / "baleares.json", MUESTRA / "peninsula.json"):
            u = json.loads(f.read_text(encoding="utf-8"))
            for c, k in u["kc"].items():
                for lado, ds in (("pasada", "dias_pasada"), ("proxima", "dias_semana")):
                    self.casi_iguales(self.js(f"C.kcSerie(ORIG['{c}'],{json.dumps(u[ds])},'')"), k[lado], 3, c)
                    n += 1
        self.assertEqual(n, 24)

    def test_kc_todo_el_anio_igual_que_el_05(self):
        # muestra de balance.kc_series (estudio 05 de Capitulo-2): dos anios, uno bisiesto
        m = json.loads((MUESTRA / "kc_estudio05.json").read_text(encoding="utf-8"))
        self.assertEqual(sorted(m["kc"]), self.js("Object.keys(C.ESTUDIADOS).sort()"))
        for c, kc in m["kc"].items():
            self.casi_iguales(self.js(f"C.kcSerie(ORIG['{c}'],{json.dumps(m['dias'])},'')"), kc, 8, c)

    def casi_iguales(self, a, b, places, msg):
        self.assertEqual(len(a), len(b), msg)
        for x, y in zip(a, b):
            self.assertIsNone(x, msg) if y is None else self.assertAlmostEqual(x, y, places=places, msg=msg)

    def test_copa(self):
        cit = self.js("[0,20,35,50,70].map(x=>C.conCopa('citricos',{Kc_ini:.7,Kc_mid:.65,Kc_end:.7},x).Kc_mid)")
        for a, b in zip(cit, (.65, .45, .525, .60, .65)):       # T12: 20, 50 y 70 % de copa
            self.assertAlmostEqual(a, b)
        self.assertEqual(self.js("[0,20,50,70].map(x=>C.conCopa('citricos',{Zr_m:1.2},x).Zr_m)"), [1.2, .8, 1.1, 1.2])   # T22
        alm = self.js("[0,20,35,50,70].map(x=>C.conCopa('almendro',{Kc_ini:.4,Kc_mid:.9,Kc_end:.65,Kc_fuera_temporada:.2},x).Kc_mid)")
        self.assertAlmostEqual(alm[0], .9)
        self.assertAlmostEqual(alm[4], .9)
        self.assertEqual(alm[1:], sorted(alm[1:]))
        self.assertAlmostEqual(alm[1], .15 + .75 * .4 / .7 ** (1 / 6))   # ec. 98: 2 x 0,2 frente a 0,7^(1/6)
        self.assertEqual(self.js("C.conCopa('maiz',{Kc_mid:1.2},20).Kc_mid"), 1.2)
        self.assertEqual(self.js("[S.plan(d,R,p,s).adulto,S.plan(d,R,p,Object.assign({},s,{copa:50})).adulto]"), [True, False])

    def test_riego_hecho(self):
        # 20 mm brutos en la semana, 5 riegos (L, M, J, V, D); el miercoles, con 8 mm regados, faltan 12 en 3 dias
        r = self.js("S.plan(d,R,p,s,{hoy:2,mm:[4,4,0,0,0,0,0]})")
        self.assertAlmostEqual(r["falta"], 12)
        self.assertEqual((r["estado"], r["n"], r["minutos"]), ("riega", 3, 150))
        # si hoy ya se ha regado, hoy no cuenta
        self.assertEqual(self.js("S.plan(d,R,p,s,{hoy:3,mm:[4,4,0,4,0,0,0]}).n"), 2)
        self.assertEqual(self.js("S.plan(d,R,p,s,{hoy:3,mm:[10,10,0,0,0,0,0]}).estado"), "hecho")
        self.assertTrue(self.js("S.plan(d,R,p,s,{hoy:6,mm:[4,0,0,0,0,0,4]}).sinDias"))
        # sin apuntes, o con datos de otra semana, el plan no cambia
        self.assertEqual(self.js("(({proximos,...o})=>o)(S.plan(d,R,p,s,{hoy:3,mm:[0,0,0,0,0,0,0]}))"), self.js("S.plan(d,R,p,s)"))       # los proximos 7 dias informan: lo demas es igual
        self.assertEqual(self.js("S.plan(d,R,p,s,{hoy:-1,mm:[4,4,0,0,0,0,0]}).n"), 5)
        self.assertAlmostEqual(self.js("Q.mm(S.instalacion(s),150)"), 4)

    def test_tandas(self):
        def plan(mas="", hecho="null"):
            r = self.js(f"S.plan(d,R,p,Object.assign({{}},s,{{{mas}}}),{hecho})")
            return r["n"], r["minutos"], r["tanda"], r.get("masDias")
        # 750 min a la semana en 5 riegos de 150. Con 1 h seguida como mucho: 3 tandas de 50, y el agua no cambia
        self.assertEqual(plan(), (5, 150, {"n": 1, "min": 150}, None))
        self.assertEqual(plan("max:1"), (5, 150, {"n": 3, "min": 50}, None))
        self.assertEqual(plan("max:3")[2]["n"], 1)
        self.assertEqual(self.js("S.plan(d,R,p,s).litros"), self.js("S.plan(d,R,p,Object.assign({},s,{max:1})).litros"))
        self.assertEqual(self.js("[S.tandas(540,240),S.tandas(480,240),S.tandas(540,0)]"), [{"n": 3, "min": 180}, {"n": 2, "min": 240}, {"n": 1, "min": 540}])
        # al minuto, sin pasarse: 65 min en dos tandas eran 2 x 35 = 70
        self.assertEqual(self.js("[S.tandas(65,40),S.tandas(100,40)]"), [{"n": 2, "min": 33}, {"n": 3, "min": 33}])
        self.assertTrue(self.js("(()=>{for(let m=5;m<900;m+=5)for(const t of [30,45,60,120]){const q=S.tandas(m,t);if(q.min>t||Math.abs(q.n*q.min-m)>q.n/2)return false}return true})()"))
        # las tandas suman lo que se apunta, y al apuntarlas juntas no queda nada que regar hoy
        for m in (1, 2, 5):
            _, total, q, _ = plan(f"max:{m},q:1.3")
            self.assertEqual(total, q["n"] * q["min"])
            self.assertLessEqual(q["min"], m * 60)

    def test_lo_que_cabe_en_las_raices(self):
        # ejemplo del IFAPA (2021): 10 goteros de 4 L/h, bulbo de 1,14 m; con 13,5 mm, 13,8 L por gotero = 3 h 27
        ag = "{cultivo:'aguacate',sistema:'goteo',a:7,b:4,g:10,q:4,suelo:'franco_arenoso'}"
        self.assertEqual(self.js(f"S.topeSuelo({ag},45.5)"), 205)
        # goteros juntos: el suelo mojado no pasa del marco. 0,15 m2 x 11,7 mm = 1,755 L a 2 L/h = 52 min
        self.assertEqual(self.js("S.topeSuelo({cultivo:'lechuga',sistema:'goteo',a:.5,b:.3,g:1,q:2},11.7)"), 50)
        self.assertEqual(self.js("[S.topeSuelo({cultivo:'cesped',sistema:'aspersion',a:5,b:5,g:1,q:300},30),S.topeSuelo({cultivo:'lechuga',sistema:'goteo',a:.5,b:.3,g:0,q:2},11.7)]"), [0, 0])
        def plan(dias, mas=""):
            r = self.js(f"S.plan(d,R,p,Object.assign({ag},{{dias:S.dias({dias}){mas}}}))")
            return r["minutos"], r["cabe"], r.get("masDias"), r["tanda"]["n"]
        m, cabe, mas, n = plan(3)                                                    # primero se proponen mas dias, sin partir
        self.assertGreater(m, cabe)
        self.assertEqual((mas, n), (7, 1))
        self.assertEqual(plan(3, ",max:3")[3], -(-m // 180))                          # el maximo del usuario parte siempre
        m, cabe, mas, n = plan(7, ",q:2,g:6")                                        # con los siete dias puestos, si no cabe, se parte
        self.assertGreater(m, cabe)
        self.assertEqual((mas, n), (None, -(-m // cabe)))

    def test_suelo_con_la_prueba_del_rollo(self):
        t = self.js("S.TACTO")
        self.assertEqual(t, {"bola": "franco_arenoso", "corto": "franco_arenoso", "curva": "franco_arcilloso", "anillo": "franco_arcilloso"})
        self.assertEqual(self.js("S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:Object.values(S.TACTO).map(k=>Object.assign({},s,{suelo:k}))}]})[0].sectores.map(x=>x.suelo)"), list(t.values()))
        # lo que dice la guia: en una semana seca el suelo no cambia el agua; tras una lluvia fuerte, si
        def netas(lluvia):
            return self.js(f"(d.suelos.franco_arcilloso={{agua_disponible_mm_por_m:155}},d.puntos[0].lluvia_pasada=[0,0,0,0,0,0,{lluvia}],d.puntos[0].semana_hoy=r(40),['franco_arenoso','franco_arcilloso'].map(k=>S.plan(d,R,p,Object.assign({{}},s,{{suelo:k}})).neta))")
        a, b = netas(0)
        self.assertEqual(a, b)
        a, b = netas(200)
        self.assertAlmostEqual(a - b, 25 * self.js("C.ESTUDIADOS.citricos.p*C.ESTUDIADOS.citricos.Zr_m"))

    def test_suelo_cerca(self):
        def c(lat, lon):
            x = self.js(f"SU.cerca({lat},{lon})")
            return x["n"], x["a"], (x["isla"] or {}).get("k"), x["s"]
        self.assertEqual(c(39.555, 2.74), (9, 1, "mallorca", "franco_arcilloso"))        # Pla de Sant Jordi: 10 puntos en 9 casillas
        self.assertEqual(c(39.70, 3.10), (0, 0, "mallorca", "franco_arcilloso"))         # sin analisis: solo el pliego
        self.assertEqual([c(39.95, 4.05)[2:], c(38.98, 1.43)[2:], c(38.70, 1.45)[2:]], [("menorca", ""), ("eivissa", "franco_arcilloso"), ("formentera", "")])
        self.assertEqual(c(36.0, -10.0), (0, 0, None, ""))
        # nunca se propone con menos de 3 sitios ni sin una mayoria clara
        for x in self.js("[36.5,37,37.5,38,38.5,39].flatMap(a=>[-7,-6.5,-6,-5.5,-5,-4.5,-4,-3.5,-3].map(o=>SU.cerca(a,o)))"):
            f = x["a"] / x["n"] if x["n"] else .5
            self.assertTrue(x["n"] == 0 or x["n"] >= 3)
            self.assertEqual(x["s"], "franco_arenoso" if f >= .8 else "franco_arcilloso" if 1 - f >= .8 else "")

    def test_maximo_de_horas_guardado(self):
        self.assertEqual(self.js("[4,'4',7,-1,'x'].map(m=>S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{max:m})]}]})[0].sectores[0].max||0)"), [4, 4, 0, 0, 0])

    def test_cultivos_nuevos(self):
        self.assertEqual(self.js("S.plan(d,R,p,Object.assign(S.sectorNuevo('maiz'),{inicio:''})).estado"), "sin_fecha")
        r = self.js("S.plan(d,R,p,Object.assign(S.sectorNuevo('maiz'),{inicio:'2027-04-01'}))")   # dia 75: Kc medio 1,2
        self.assertAlmostEqual(r["etc"], 1.2 * 42)
        self.assertEqual(self.js("S.plan(d,R,p,Object.assign(S.sectorNuevo('maiz'),{inicio:'2027-07-01'})).estado"), "sin_cultivo")
        self.assertEqual(self.js("Object.keys(C.EXTRA).concat(Object.keys(C.ESTUDIADOS)).sort()"), self.js("Object.keys(S.PARTIDA).sort()"))
        self.assertEqual(self.js("C.GRUPOS.flatMap(g=>g[1]).sort()"), self.js("Object.keys(S.PARTIDA).sort()"))      # todos salen una vez en las listas

    def test_todos_los_cultivos_dan_riego_y_texto(self):
        # cada cultivo de la lista, sembrado hace 60 dias o por su calendario, da una necesidad con sentido
        x = self.js("Object.keys(S.PARTIDA).map(c=>[c,S.plan(d,R,p,Object.assign(S.sectorNuevo(c),{secano:false,inicio:C.ANUALES[c]?'2027-04-15':''})).etc])")
        for c, etc in x:
            with self.subTest(c):
                self.assertTrue(etc == etc and .1 * 42 < etc < 1.25 * 42, etc)
        malas = self.js("Object.keys(C.ANUALES).filter(c=>!C.de(c).fases_dias||C.de(c).fases_dias.length!==4)")
        self.assertEqual(malas, [])

    def test_jardin(self):
        kc = lambda c, j="null": round(self.js(f"C.conJardin('{c}',C.de('{c}'),{j}).Kc_mid"), 4)
        # sin tocar nada, el valor publicado; y el que lleva la tabla de cultivos es el mismo
        self.assertEqual([kc(c) for c in ("j_flores", "j_rastreras", "j_aromaticas", "j_arbustos", "j_mixto")], [.8, .5, .3, .5, .55])
        self.assertEqual(self.js("Object.keys(C.JARDIN).filter(c=>Math.abs(C.conJardin(c,{}).Kc_mid-C.de(c).Kc_mid)>1e-9)"), [])
        self.assertEqual([kc("j_flores", "{a:0}"), kc("j_rastreras", "{a:2,d:0,m:0}"), kc("j_arbustos", "{a:0,m:2}"), kc("j_mixto", "{a:2,d:2,m:2}")], [.5, .175, .26, 1.386])
        self.assertEqual(kc("j_flores", "{a:2,d:9,m:'x'}"), .8)                                  # lo que no vale, de partida
        self.assertEqual(self.js("C.conJardin('olivo',C.de('olivo'),{a:0}).Kc_mid"), .55)       # en lo demas no hace nada
        e = lambda x: self.js(f"S.plan(d,R,p,Object.assign(S.sectorNuevo('j_rastreras'),{x})).etc")
        self.assertAlmostEqual(e("{}"), .5 * 42)
        self.assertAlmostEqual(e("{j:{a:2,d:2,m:2}}"), .84 * 42)
        self.assertAlmostEqual(e("{j:{a:2},kc:Array(12).fill(.4)}"), .4 * 42)                    # manda el Kc del tecnico
        g = "S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign(S.sectorNuevo('%s'),{j:%s})]}]})[0].sectores[0].j||null"
        self.assertEqual(self.js(g % ("j_mixto", "{a:0,d:'x'}")), {"a": 0, "d": 2, "m": 1})
        self.assertIsNone(self.js(g % ("olivo", "{a:0}")))

    def test_esparrago(self):       # perenne: cosecha de febrero a abril, mata de junio a diciembre
        self.assertEqual(self.js("C.kcSerie(C.de('esparrago'),['2027-01-15','2027-03-15','2027-07-15'],'')"), [.3, .5, .95])

    def test_kc_por_meses(self):
        kc = lambda c, *f: self.js(f"C.kcSerie(C.EXTRA.{c},{json.dumps(f)})")
        self.assertEqual(kc("granado", "2027-06-30", "2027-07-01", "2027-01-15"), [.58, .63, 0])       # tabla del IVIA; sin hojas no gasta
        self.assertEqual(kc("caqui", "2027-09-10"), [.95])
        self.assertEqual(kc("pistacho", "2027-07-10", "2027-12-31"), [1.19, 0])
        # la copa baja tambien los meses: granado con el 20 % de copa (ref 56 %), factor 0,4 / 0,56^(1/4); un mes a 0 sigue a 0
        f = min(1, .4) / min(1, .56 ** .25)
        x = self.js("C.conCopa('granado',C.EXTRA.granado,20).mes")
        self.assertAlmostEqual(x[8], .15 + .55 * f)
        self.assertEqual(x[0], 0)
        # junio: 42 mm de ET0 x 0,58
        r = self.js("S.plan(d,R,p,S.sectorNuevo('granado'))")
        self.assertAlmostEqual(r["etc"], .58 * 42)
        self.assertEqual(self.js("['inicial','media','final','fuera'].map(f=>B.kcDeFase(C.EXTRA.granado,f))"), [.29, .70, (.70 + .39) / 2, 0])

    def test_haba_de_otono(self):       # la fila de noviembre no tiene fase final
        x = self.js("S.linea({cultivo:'haba',fase:'calendario',inicio:'2026-11-01'},'2027-04-24')")
        self.assertEqual((x["total"], x["dia"], x["fase"]), (175, 175, 2))
        self.assertEqual(self.js("S.linea({cultivo:'haba',fase:'calendario',inicio:'2026-11-01'},'2027-04-25').fase"), 4)

    def test_riego_deficitario(self):
        f = lambda c, rdc, d, x="": self.js(f"C.parte({{cultivo:'{c}',rdc:'{rdc}',tope:80{x}}},'2027-{d}')")
        self.assertEqual([f("vina", "producir", d) for d in ("03-31", "04-01", "07-31", "08-01", "10-31", "11-01")], [1, .7, .7, .4, .4, 1])
        self.assertAlmostEqual(f("vina", "calidad", "07-01"), .2)
        self.assertEqual([f("almendro", "si", d) for d in ("05-15", "05-16", "08-31", "09-01")], [1, .5, .5, 1])
        self.assertEqual([f("olivo", "si", d) for d in ("06-30", "07-01", "09-15", "09-16")], [1, .5, .5, 1])
        self.assertAlmostEqual(f("vina", "calidad", "07-01", ",tope:30"), .7)                 # manda el maximo del usuario
        self.assertEqual([f("olivo", "si", "07-01", ",copa:20"), f("olivo", "si", "07-01", ",copa:50"), f("citricos", "si", "07-01")], [1, .5, 1])      # joven, adulto y sin ensayo
        # olivo, semana del 12 de julio: Kc 0,55 x 0,91 (copa del 50 %), ET0 6, sin lluvia: 21,021 mm netos; la mitad con recorte y 0,8 con un maximo del 20 %
        x = lambda o: self.js(f"(()=>{{const e=JSON.parse(JSON.stringify(d));e.dias_pasada=dias('2027-07-05');e.dias_semana=dias('2027-07-12');e.puntos[0].lluvia_semana=[0,0,null,null,null,null,null];const q=S.plan(e,R,p,Object.assign(S.sectorNuevo('olivo'),{o}));return [q.neta,q.recorte||0]}})()")
        self.assertAlmostEqual(x("{}")[0], 21.021); self.assertEqual(x("{}")[1], 0)
        n, r = x("{rdc:'si',tope:50}")
        self.assertAlmostEqual(n, 10.5105); self.assertEqual(r["pct"], 50); self.assertAlmostEqual(r["bruta"], 21.021 / .9)
        self.assertAlmostEqual(x("{rdc:'si',tope:20}")[0], 21.021 * .8)
        g = lambda c, o: self.js(f"(q=>[q.rdc||0,q.tope||0])(S.limpiar({{parcelas:[{{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign(S.sectorNuevo('{c}'),{o})]}}]}})[0].sectores[0])")
        self.assertEqual([g("vina", "{rdc:'calidad',tope:30}"), g("vina", "{rdc:'x'}"), g("olivo", "{rdc:'si',tope:99}"), g("citricos", "{rdc:'si'}")], [["calidad", 30], [0, 0], ["si", 50], [0, 0]])

    def julio(self, c, o):       # mm netos de la semana del 12 de julio, con ET0 6 y sin lluvia, y el recorte
        return self.js(f"(()=>{{const e=JSON.parse(JSON.stringify(d));e.dias_pasada=dias('2027-07-05');e.dias_semana=dias('2027-07-12');e.puntos[0].lluvia_semana=[0,0,null,null,null,null,null];const q=S.plan(e,R,p,Object.assign(S.sectorNuevo('{c}'),{o}));return [q.neta/42,q.recorte?q.recorte.pct:null,!!q.adulto]}})()")

    def test_olivo_cicytex_y_ancho_de_copa(self):
        k = lambda x: self.js(f"C.kcSerie(C.conCopa('olivo',C.de('olivo'),{x}),['2027-07-15','2027-01-15'])")
        for copa, kr in ((5, .15), (20, .48), (22.5, .525), (35, .73), (50, .91), (60, .99), (70, 1), (100, 1), (0, .91)):
            a, b = k(copa)
            self.assertAlmostEqual(a, .55 * kr); self.assertAlmostEqual(b, .75 * kr)
        # olivo de 3,5 m a 8 x 8: circulo de 9,62 m2 en 64 = 15,03 %; antes no se podia bajar del 20 %
        cub = 3.14159265 * 3.5 ** 2 / 4 / 64 * 100
        self.assertAlmostEqual(self.js("S.cubre({cultivo:'olivo',sistema:'goteo',a:8,b:8,c:3.5,copa:70})"), cub, 5)
        neta, _, adulto = self.julio("olivo", "{a:8,b:8,c:3.5}")
        self.assertAlmostEqual(neta, .55 * (.38 + (cub - 15) / 5 * .10), 5); self.assertFalse(adulto)
        # en seto, como mucho la franja; en vina siempre la franja; sin marco de arboles (aspersion, a manta), a ojo
        x = lambda o: self.js(f"S.cubre({{sistema:'goteo',{o}}})")
        self.assertAlmostEqual(x("cultivo:'olivo',a:3.75,b:1.35,c:2"), 2 / 3.75 * 100)
        self.assertAlmostEqual(x("cultivo:'vina',a:2.5,b:1.2,c:.5"), 20)
        self.assertEqual([x("cultivo:'olivo',a:2,b:2,c:9"), x("cultivo:'olivo',a:6,b:0,c:3"), x("cultivo:'olivo',a:12,b:12,c:3,copa:35,sistema:'aspersion'")], [100, 0, 35])
        # el suelto usa el doble del Kc del mes
        self.assertAlmostEqual(self.js("AR.coef(C.kcSerie(AR.cultivo('olivo'),['2027-07-15'])[0],'cosecha')"), 1.1)

    def test_vina_sin_copa_y_otras_fuentes(self):
        # julio: FAO-56, CICYTEX y Cajamar. La copa, el deficitario y el Kc del tecnico mandan sobre la fuente elegida
        k = lambda x: self.js(f"S.kcMeses({{cultivo:'vina',sistema:'aspersion'{x}}},'2027')[6]")
        for x, v in (("", .70), (",fk:'cicytex'", .85), (",fk:'cajamar'", .60), (",fk:'cajamar',copa:50", .875), (",fk:'cajamar',rdc:'producir'", .85), (",fk:'cicytex',kc:Array(12).fill(.33)", .33)):
            self.assertAlmostEqual(k(x), v, 6, x)
        l = "S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{cultivo:'%s',fk:'%s'})]}]})[0].sectores[0].fk||null"
        self.assertEqual([self.js(l % x) for x in (("vina", "cajamar"), ("vina", "constructor"), ("olivo", "cajamar"))], ["cajamar", None, None])

    def test_reserva_del_invierno(self):
        V = "require('./reserva.js')"
        f = lambda res, h="null": self.js(f"(x=>[x.neta,x.reserva||null,x.sobrante/x.raw,x.raw])(S.plan(d,R,p,Object.assign({{}},s,{{res:{res}}}),{h}))")
        base = f("null")
        raw = base[3]
        self.assertAlmostEqual(base[0], 6 * .5 * 7 - 3)                       # 21 mm de gasto y 3 de lluvia
        self.assertIsNone(base[1])
        # dicha esta semana: se resta entera. Dicha para el lunes pasado: antes paga los 21 mm de esa semana
        x = f("{m:'dicho',p:50,niv:50,l:'2027-06-14',x:.1}")
        self.assertAlmostEqual(x[0], 18 - .1 * raw)
        self.assertAlmostEqual(x[1]["mm"], .1 * raw)
        self.assertAlmostEqual(f("{m:'dicho',p:50,niv:100,l:'2027-06-07',x:.4}")[0], max(0, 18 - (.4 * raw - 21)))
        self.assertAlmostEqual(f("{m:'dicho',p:50,niv:100,l:'2027-05-31',x:.5,n:.4}")[2], (.4 * raw - 21) / raw)
        # tres semanas sin abrir la app: no se cuenta y se avisa; si ya estaba a cero no hay nada que avisar
        self.assertEqual([f("{m:'dicho',p:50,niv:100,l:'2027-05-24',x:.5,n:%s}" % n)[1] for n in (".2", "0")], [{"k": "caduca", "mm": 0}, {"k": "", "mm": 0}])
        # paso de semana: la cuenta sigue desde lo guardado, sin pasar de la parte elegida, y repetirla no la mueve
        z = self.js(f"(V=>{{const r={{m:'dicho',p:50,niv:100,l:'2027-06-07',x:.5}},a=V.avanza(r,'2027-06-14',.3),b=V.avanza(a,'2027-06-14',.3),c=V.avanza(a,'2027-06-21',.9),e=V.avanza(r,'2027-06-07',.3);return [a,a===b,c,e===r,V.conParte(a,25)]}})({V})")
        self.assertEqual(z, [{"m": "dicho", "p": 50, "niv": 100, "l": "2027-06-07", "x": .5, "n": .3}, True, {"m": "dicho", "p": 50, "niv": 100, "l": "2027-06-14", "x": .3, "n": .5}, True,
                             {"m": "dicho", "p": 25, "niv": 100, "l": "2027-06-07", "x": .25, "n": .15}])
        # dicho un miercoles: desde el lunes han entrado 3 mm y se han gastado 6, asi que el lunes habia 3 mas
        y = self.js("S.declara(S.plan(d,R,p,s),s,100,50,'2027-06-14',2)")
        self.assertAlmostEqual(y["x"], .5 + 3 / raw, 3)
        self.assertEqual(self.js("S.declara(null,s,50,50,'2027-06-14',2)"), {"m": "dicho", "p": 50, "niv": 50, "l": "2027-06-14", "x": .25})
        # con la lluvia pasada: del 1 de octubre al 6 de junio son 249 dias; llueven 100 mm el ultimo. Tope, la mitad del RAW
        h = "(l=>({hoy:-1,mm:r(0),lluvia:{},hist:{de:'2026-10-01',l:l,e:Array(249).fill(2)}}))(Array(249).fill(0).map((_,i)=>i===248?%s:0))"
        self.assertAlmostEqual(f("{m:'lluvia',p:50}", h % 100)[2], max(0, min(.5 * raw, 99) - 21) / raw)
        self.assertAlmostEqual(f("{m:'lluvia',p:50}", h % 30)[2], (29 - 21) / raw)
        self.assertEqual(f("{m:'lluvia',p:50}")[:2], [base[0], {"k": "pidiendo", "mm": 0}])
        self.assertEqual(f("{m:'lluvia',p:50}", "{hoy:-1,mm:r(0),lluvia:{},hist:{de:'2026-10-01',l:[9],e:[1]}}")[1]["k"], "pidiendo")      # se queda corta
        # los anuales no la usan, y lo que no tiene forma se descarta
        g = "S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{cultivo:'%s',res:%s})]}]})[0].sectores[0].res||null"
        self.assertEqual(self.js(g % ("olivo", "{m:'lluvia',p:50,z:1}")), {"m": "lluvia", "p": 50})
        for c, res in (("melon", "{m:'lluvia',p:50}"), ("olivo", "{m:'lluvia',p:33}"), ("olivo", "{m:'dicho',p:50,niv:50,l:'x',x:1}"), ("olivo", "{m:'dicho',p:50,niv:50,l:'2027-06-14',x:7}"), ("olivo", "'x'")):
            self.assertIsNone(self.js(g % (c, res)), res)

    def test_lluvia_pasada_de_open_meteo(self):
        v = lambda x: self.js(f"(V=>{x})(require('./reserva.js'))")
        self.assertEqual(v("[V.tramo('2026-12-21'),V.tramo('2027-06-07').n,V.tramo('2026-10-01'),V.tramo('2026-09-28').de]"),
                         [{"de": "2026-10-01", "hasta": "2026-12-20", "n": 81}, 249, None, "2025-10-01"])
        u = v("V.url(M.clave({lat:39.61234,lon:2.98765}),V.tramo('2026-12-21'))")
        self.assertIn("latitude=39.61&longitude=2.99&start_date=2026-10-01&end_date=2026-12-20", u)
        lee = "V.leer({daily:{time:['2026-10-01','2026-10-02'],precipitation_sum:[%s],et0_fao_evapotranspiration:[2.123,2]}},{de:'2026-10-01',hasta:'2026-10-02',n:2})"
        self.assertEqual(v(lee % "0,5.26"), {"de": "2026-10-01", "l": [0, 5.3], "e": [2.12, 2]})
        for mal in ("0,null", "0", "0,-1", "0,'<b>'"):                          # un dia sin dato no es un dia sin lluvia
            self.assertIsNone(v(lee % mal), mal)
        self.assertEqual(v("Object.keys(V.guardadas({'39.61,2.99':{de:'2026-10-01',l:[1],e:[1]},'x':{de:'2026-10-01',l:[1],e:[1]},'1.00,1.00':5}))"), ["39.61,2.99"])

    def test_vina_por_copa_y_con_el_manual(self):
        mid = lambda x: self.js(f"C.conCopa('vina',C.de('vina'),{x}).Kc_mid")
        for a, b in ((0, .7), (5, .35), (25, .6), (42.5, .8), (50, .875), (57.5, .95), (90, 1.05)):
            self.assertAlmostEqual(mid(a), b)
        # deficitario: 70 % de 0,85 en julio; sin copa, la del manual; el recorte se mide contra ese Kc
        n, pct, _ = self.julio("vina", "{rdc:'producir',tope:80}")
        self.assertAlmostEqual(n, .85 * .7); self.assertEqual(pct, 30)
        self.assertAlmostEqual(self.julio("vina", "{rdc:'producir',tope:80,copa:20}")[0], .85 * .7 * (.35 + .25 * 12.5 / 17.5) / .95)
        self.assertAlmostEqual(self.julio("vina", "{}")[0], .7)

    def test_envero(self):
        f = lambda e, d: self.js(f"C.parte({{cultivo:'vina',rdc:'producir',tope:80,envero:'{e}'}},'2027-{d}')")
        self.assertEqual([f("07-17", d) for d in ("07-16", "07-17")] + [f("", d) for d in ("07-31", "08-01")] + [f("12-01", "08-01")], [.7, .4, .7, .4, .4])
        # Badajoz y Lleida, su fecha; Mallorca, la general
        self.assertEqual(self.js("[[38.9,-6.8],[41.6,.9],[39.6,2.9]].map(q=>{const e=C.envero(...q);return [e.f,e.k]})"), [["07-17", "badajoz"], ["08-01", "lleida"], ["08-01", ""]])
        self.assertEqual(self.js("['07-17','05-30','x','09-31','06-02'].map(C.enveroOk)"), ["07-17", "", "", "", "06-02"])

    def test_kc_del_tecnico(self):
        kc = "[1,1,1,1,1,1,.4,1,1,1,1,1]"
        self.assertAlmostEqual(self.julio("olivo", f"{{kc:{kc},c:1,fase:'media'}}")[0], .4)            # ni copa ni fase
        self.assertAlmostEqual(self.julio("olivo", f"{{kc:{kc},rdc:'si',tope:50}}")[0], .2)
        g = lambda c, o: self.js(f"(q=>[q.kc||0,q.c||0,q.suelo,q.envero||0])(S.limpiar({{parcelas:[{{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign(S.sectorNuevo('{c}'),{o})]}}]}})[0].sectores[0])")
        self.assertEqual(g("olivo", f"{{kc:{kc},c:'3.5'}}"), [[1] * 6 + [.4] + [1] * 5, 3.5, "", 0])
        self.assertEqual(g("olivo", "{kc:[1,2],c:-1,suelo:'nose',envero:'07-17'}"), [0, 0, "nose", 0])
        self.assertEqual(g("olivo", "{kc:Array(12).fill(9),c:99,suelo:'<b>'}"), [0, 15, "franco_arenoso", 0])
        self.assertEqual(g("lechuga", f"{{kc:{kc},c:3}}")[:2], [0, 0])
        self.assertEqual(g("vina", "{rdc:'calidad',envero:'07-17'}")[3], "07-17")
        self.assertEqual(self.js("S.kcMeses(S.sectorNuevo('aguacate'),'2027').length"), 12)

    def test_recorte_libre_en_cualquier_cultivo(self):
        f = lambda c, e, d, x="": self.js(f"C.parte({{cultivo:'{c}',rdc:'libre',epocas:{e}{x}}},'2027-{d}')")
        e = "[['07-01','07-31',30],['11-15','02-10',100]]"                                   # la segunda pasa de anio
        for c in ("citricos", "lechuga", "vina", "olivo"):
            self.assertEqual([round(f(c, e, d), 6) for d in ("06-30", "07-01", "07-31", "08-01", "11-14", "11-15", "12-31", "01-01", "02-10", "02-11")], [1, .7, .7, 1, 1, 0, 0, 0, 0, 1], c)
        self.assertAlmostEqual(f("olivo", e, "07-01", ",copa:20"), .7)                          # decide el usuario, tambien en un arbol joven
        self.assertEqual(self.js("[[['11-15','02-10'],['01-01','01-31']],[['11-15','02-10'],['12-20','01-05']],[['11-15','02-10'],['02-11','03-01']],[['05-01','05-31'],['05-31','06-02']]].map(q=>C.pisan(...q))"), [True, True, False, True])
        # sobre el Kc de siempre: en vina, el de la FAO-56 y no el del manual del CICYTEX
        for c, kc in (("vina", .7), ("citricos", self.julio("citricos", "{}")[0])):
            n, pct, _ = self.julio(c, "{rdc:'libre',epocas:[['07-01','07-31',30]]}")
            self.assertAlmostEqual(n, kc * .7); self.assertEqual(pct, 30)
        g = lambda c, o: self.js(f"(q=>[q.rdc||0,q.epocas||0,q.tope||0])(S.limpiar({{parcelas:[{{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign(S.sectorNuevo('{c}'),{o})]}}]}})[0].sectores[0])")
        self.assertEqual(g("lechuga", "{rdc:'libre',epocas:[['11-15','02-10',30]],tope:50}"), ["libre", [["11-15", "02-10", 30]], 0])
        self.assertEqual([g("lechuga", "{rdc:'libre'}"), g("lechuga", "{rdc:'libre',epocas:[]}")], [[0, 0, 0]] * 2)

    def test_serie_del_kc(self):
        x = self.js("S.serieKc({cultivo:'olivo',sistema:'aspersion',copa:50,rdc:'si',tope:50},'2028-07-15')")
        self.assertEqual((len(x["dias"]), x["dias"][0], x["dias"][-1], x["desde"]), (366, "2028-01-01", "2028-12-31", None))
        self.assertAlmostEqual(x["hoy"]["k"], .55 * .91); self.assertEqual(x["hoy"]["p"], .5)
        self.assertEqual(len(self.js("S.serieKc({cultivo:'olivo',sistema:'aspersion',copa:50,fase:'media'},'2027-07-15').k")), 365)
        # anual: el ciclo entero desde la siembra, y al marcar que ya cubre el suelo se adelanta el pleno
        a, b = self.js("['','2027-06-10'].map(q=>S.serieKc({cultivo:'melon',fase:'calendario',inicio:'2027-05-01',pleno:q},'2027-06-15'))")
        self.assertEqual(len(a["dias"]), self.js("C.de('melon').fases_dias.reduce((t,v)=>t+v)"))
        self.assertEqual((a["dias"][0], b["desde"][2]), ("2027-05-01", "2027-06-10")); self.assertGreater(b["hoy"]["k"], a["hoy"]["k"])
        self.assertEqual(max(a["k"]), self.js("C.de('melon').Kc_mid"))
        self.assertIsNone(self.js("S.serieKc({cultivo:'lechuga',fase:'calendario',inicio:'2027-08-01'},'2027-06-15').hoy.k"))

    def test_suelo_sin_elegir(self):
        # se cuenta el arenoso, y lo guardado antes no cambia
        self.assertEqual(self.js("['','nose','franco_arenoso'].map(k=>S.plan(d,R,p,Object.assign({},s,{suelo:k})).neta)"), [18, 18, 18])
        self.assertEqual(self.js("['','nose','franco_arcilloso'].map(S.sueloDe)"), ["franco_arenoso", "franco_arenoso", "franco_arcilloso"])
        self.assertEqual(self.js("S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[s]}]})[0].sectores[0].suelo"), "franco_arenoso")

    def test_agua_de_arboles_sueltos(self):
        x = self.js("(()=>{const a=Q.limpiar({apuntes:[{id:'n1',tipo:'nota',fecha:'2027-06-01',p:'x',texto:'r',litros:850},{id:'n2',tipo:'nota',fecha:'2026-06-01',p:'x',texto:'r',litros:100},{id:'n3',tipo:'nota',fecha:'2027-06-02',p:'y',texto:'r',litros:7},{id:'n4',tipo:'abono',fecha:'2027-06-02',p:'x',producto:'z',litros:9},{id:'n5',tipo:'nota',fecha:'2027-06-02',p:'x',texto:'r',litros:'-3'}]});return [Q.deArboles(a,'x','2027'),Q.anual(a,'x','2027',()=>1),a[3].litros||0,a[4].litros||0]})()")
        self.assertEqual(x, [.85, [], 0, 0])

    def test_riego_deficitario_del_tecnico(self):
        f = lambda e, d, x="cultivo:'vina',rdc:'calidad',tope:10,copa:20": self.js(f"C.parte({{{x},epocas:{e}}},'2027-{d}')")
        e = "[['05-01','07-20',30],['07-21','09-15',100]]"          # manda lo suyo, sin maximo y tambien con poca copa
        self.assertEqual([f(e, d) for d in ("04-30", "05-01", "07-20", "07-21", "09-15", "09-16")], [1, .7, .7, 0, 0, 1])
        self.assertEqual([f("[['07-01','06-01',50]]", "07-01"), f("[['06-01','07-01',20],['06-15','08-01',50]]", "06-20")], [.5, .8])      # al reves pasa de un anio al siguiente; si se pisan, la primera
        self.assertEqual(f(e, "06-01", "cultivo:'vina',rdc:''"), 1)          # apagado, nada
        self.assertEqual(self.js("[C.epocasDe({cultivo:'vina',rdc:'calidad',tope:50}),C.epocasDe({cultivo:'olivo',rdc:'si',tope:50,copa:20})]"), [[["04-01", "07-31", 50], ["08-01", "10-31", 50]], [["07-01", "09-15", 0]]])
        self.assertEqual(self.js("[C.mmdd(6,31),C.mmdd(2,30),C.mmdd(12,5)]"), ["06-30", "02-28", "12-05"])
        g = lambda o: self.js(f"S.limpiar({{parcelas:[{{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign(S.sectorNuevo('vina'),{o})]}}]}})[0].sectores[0].epocas||0")
        self.assertEqual(g("{rdc:'calidad',epocas:[['05-01','07-20',130],['x','07-20',5]]}"), [["05-01", "07-20", 100]])
        self.assertEqual([g("{epocas:[['05-01','07-20',30]]}"), g("{rdc:'calidad',epocas:'x'}")], [0, 0])

    def test_algarrobo_con_et0_y_kc(self):
        k = lambda c: self.js(f"C.kcSerie(C.conCopa('algarrobo',C.de('algarrobo'),{c}),['2027-03-15','2027-04-15','2027-05-15','2027-06-15','2027-07-15','2027-08-15']).map(x=>Math.round(x*1e4)/1e4)")
        self.assertEqual(k(0), [0, .245, .315, .35, .385, 0])
        self.assertEqual([k(50), k(70)], [k(0)] * 2)
        self.assertEqual(k(20), [0, .098, .126, .14, .154, 0])          # Kr = 2 x suelo cubierto
        # la ET0 manda: con el doble, el doble de consumo
        e = lambda ini, n: self.js("(e=>{e.dias_semana=e.dias_semana.map((_,i)=>new Date(Date.parse('%s')+i*864e5).toISOString().slice(0,10));e.puntos[0].semana_hoy=e.puntos[0].semana_hoy.map(()=>%s);const r=S.plan(e,R,p,Object.assign(S.sectorNuevo('algarrobo'),{secano:false}));return [r.estado,r.etc,!!r.fuera]})(JSON.parse(JSON.stringify(d)))" % (ini, n))
        self.assertAlmostEqual(e("2027-07-05", 5)[1], .385 * 35)
        self.assertAlmostEqual(e("2027-07-05", 10)[1], .385 * 70)
        self.assertEqual(e("2027-08-09", 5), ["nada", 0, True])

    def test_secano(self):
        plan = lambda x: self.js(f"(r=>[r.estado,r.minutos||0])(S.plan(d,R,p,{x}))")
        self.assertEqual(plan("Object.assign({},s,{secano:true})"), ["secano", 0])
        self.assertEqual(plan("S.sectorNuevo('algarrobo')"), ["secano", 0])                      # de partida, secano
        self.assertEqual(plan("Object.assign(S.sectorNuevo('maiz'),{secano:true})"), ["secano", 0])      # sin pedir la siembra
        l = lambda *x: self.js("(H=>S.inicio([" + ",".join(x) + "]).estado)({hoy:2,mm:r(0),lluvia:{}})")
        sec, kc, riega = ("{id:'%s',s:s,hecho:H,r:%s}" % y for y in (("a", "{estado:'secano'}"), ("b", "{estado:'sin_lluvia'}"), ("c", "S.plan(d,R,p,s)")))
        self.assertEqual([l(sec), l(kc), l(sec, "{id:'n',s:s,hecho:H,r:{estado:'nada'}}"), l(sec, riega)], ["secano", "sin", "nada", l(riega)])
        g = lambda x: self.js("S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{secano:%s})]}]})[0].sectores[0].secano||0" % x)
        self.assertEqual([g("true"), g("false"), g("'x'")], [True, 0, 0])

    def test_varios_y_copas_que_se_restan(self):
        self.assertEqual(self.js("S.plan(d,R,p,Object.assign({},s,{varios:true})).estado"), "varios")
        # se guarda, y con el cultivo y la instalacion que habia
        o = self.js("S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{id:'x',varios:true,secano:true}),Object.assign({},s,{varios:1})]}]})[0].sectores")
        self.assertEqual([o[0]["varios"], o[0]["secano"], o[0]["cultivo"], "varios" in o[1]], [True, True, self.js("s.cultivo"), False])
        z = "const c=[[39.6,2.9],[39.6,2.901],[39.601,2.901],[39.601,2.9]], z={c}, a=(lat,lon,c)=>({lat,lon,c});"
        x = lambda e: self.js("(()=>{" + z + "return " + e + "})()")
        self.assertAlmostEqual(x("Z.descuento([a(39.6005,2.9005,4),a(39.602,2.9005,4)],[z])"), 12.566, 2)      # solo el de dentro
        self.assertEqual(x("Z.descuento([a(39.6005,2.9005,4)],[])"), 0)
        self.assertTrue(x("Z.descuento([a(39.6005,2.9005,900)],[z])===Z.m2(z)"))                                # nunca mas que la zona
        self.assertIsNone(self.js("S.sobrantes({sectores:[Object.assign({},s,{id:'a'}),Object.assign({},s,{id:'b',varios:true})],zonas:[{s:'b'}]})[0].con"))

    def test_duracion_segun_la_epoca(self):
        # FAO-56, tabla 11: lechuga, 75 dias en abril, 105 de noviembre a enero y 140 en febrero; cebolla, 150 y 210
        dura = lambda c, f: self.js(f"C.conEpoca('{c}',C.EXTRA['{c}']||C.ESTUDIADOS['{c}'],'{f}').fases_dias.reduce((a,b)=>a+b)")     # noqa: E731
        self.assertEqual([dura("lechuga", f"2027-{m}-01") for m in ("01", "02", "04", "10", "11")], [105, 140, 75, 100, 105])
        self.assertEqual([dura("cebolla", f) for f in ("2027-04-01", "2026-11-01")], [150, 210])
        self.assertEqual([dura("tomate_verano", f) for f in ("2027-04-15", "")], [145, 145])
        # lechuga de febrero, 14 de junio: dia 134, todavia con riego (antes, 75 dias y nada)
        self.assertEqual(self.js("S.plan(d,R,p,Object.assign(S.sectorNuevo('lechuga'),{inicio:'2027-02-01'})).estado"), "riega")

    def test_fin_de_ciclo(self):
        # lechuga de abril: 75 dias. Semana del 14 al 20 de junio
        def plan(inicio, mas="{}"):
            return self.js(f"S.plan(d,R,p,Object.assign(S.sectorNuevo('lechuga'),{{inicio:'{inicio}'}},{mas}))")
        r = plan("2027-04-03")                                     # se acaba el miercoles 16: esa semana, entera con el Kc final
        self.assertEqual(r["estado"], "riega")
        self.assertGreater(r["etc"], .95 * 42 - .01)
        self.assertEqual(plan("2027-03-31")["estado"], "acabado")  # se acabo el domingo 13: pregunta
        self.assertEqual(self.js("S.situacion({estado:'acabado'},s,null)"), {"k": "falta"})
        self.assertAlmostEqual(plan("2027-03-31", "{sigue:'2027-06-14'}")["etc"], .95 * 42)
        self.assertEqual(plan("2027-03-31", "{sigue:'2027-05-15'}")["estado"], "riega")       # 30 dias
        self.assertEqual(plan("2027-03-31", "{sigue:'2027-05-14'}")["estado"], "acabado")     # 31: vuelve a preguntar
        self.assertEqual(plan("2027-05-20", "{fin:'2027-06-14'}")["estado"], "sin_cultivo")   # recogida antes de tiempo
        self.assertEqual(plan("2027-05-20", "{fin:'2027-05-01'}")["estado"], "riega")         # aquello era el cultivo anterior
        # tomate sin fecha (15 de abril): lo recogido el anio pasado no cuenta este
        self.assertEqual(self.js("S.plan(d,R,p,Object.assign(S.sectorNuevo('tomate_verano'),{fin:'2026-09-20'})).estado"), "riega")
        # con la fase puesta a mano no se pregunta
        self.assertEqual(plan("2027-01-01", "{fase:'final'}")["estado"], "riega")
        l = self.js("S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{sigue:'2027-06-01',fin:'x'})]}]})[0].sectores[0]")
        self.assertEqual((l["sigue"], "fin" in l), ("2027-06-01", False))

    def test_linea_del_cultivo(self):
        # tomate del 20 de abril: fases 30 + 40 + 45 + 30
        def linea(hoy, mas="{}"):
            return self.js(f"S.linea(Object.assign(S.sectorNuevo('tomate_verano'),{{inicio:'2027-04-20'}},{mas}),'{hoy}')")
        l = linea("2027-06-23")
        self.assertEqual((l["dia"], l["fase"], l["total"]), (65, 1, 145))
        self.assertEqual(l["desde"], ["2027-04-20", "2027-05-20", "2027-06-29", "2027-08-13", "2027-09-12"])
        self.assertEqual([linea(f)["fase"] for f in ("2027-04-20", "2027-05-19", "2027-05-20", "2027-06-29", "2027-08-13", "2027-09-11", "2027-09-12")], [0, 0, 1, 2, 3, 3, 4])
        # cubre el suelo el 14 de junio, 15 dias antes: el final se adelanta lo mismo, y ese dia el Kc ya es el de pleno desarrollo
        l = linea("2027-06-23", "{pleno:'2027-06-14'}")
        self.assertEqual((l["fase"], l["desde"][2], l["desde"][4], sum(l["fases"][:2])), (2, "2027-06-14", "2027-08-28", 55))
        etc = lambda mas: self.js(f"S.plan(d,R,p,Object.assign(S.sectorNuevo('tomate_verano'),{{inicio:'2027-04-20'}},{mas})).etc")     # noqa: E731
        self.assertAlmostEqual(etc("{pleno:'2027-06-14'}"), 1.15 * 42)
        self.assertLess(etc("{}"), 1.15 * 42)
        # la cosecha solo se apunta, y lo marcado en otra siembra no cuenta
        self.assertEqual(etc("{cosecha:'2027-06-14'}"), etc("{}"))
        self.assertEqual(linea("2027-06-23", "{pleno:'2026-06-14',cosecha:'2026-07-01'}"), linea("2027-06-23"))
        # sin fecha: el tomate, desde el 15 de abril; los demas, ninguna
        self.assertEqual(self.js("S.linea(S.sectorNuevo('tomate_verano'),'2027-04-16').dia"), 2)
        self.assertEqual(self.js("[S.linea(S.sectorNuevo('tomate_verano'),'2027-01-16'),S.linea(S.sectorNuevo('lechuga'),'2027-04-16'),S.linea(S.sectorNuevo('olivo'),'2027-04-16')]"), [None] * 3)
        self.assertIsNone(linea("2027-06-23", "{fase:'media'}"))

    def test_nueva_siembra(self):
        v = "{cultivo:'lechuga',inicio:'2027-02-01',fin:'2027-06-10',cosecha:'2027-06-01',q:2}"
        n = self.js(f"S.resembrar({v},{{cultivo:'melon',inicio:'2027-06-14',cosecha:'2027-06-01',q:2}})")
        self.assertEqual(n, {"cultivo": "melon", "inicio": "2027-06-14", "q": 2, "antes": [{"cultivo": "lechuga", "inicio": "2027-02-01", "fin": "2027-06-10"}]})
        self.assertIn("antes", self.js(f"S.resembrar({v},{{cultivo:'lechuga',inicio:'2027-06-10'}})"))
        self.assertIn("antes", self.js(f"S.resembrar({v},{{cultivo:'lechuga',inicio:''}},true)"))
        # corregir la fecha o cambiar el caudal no es otra siembra, y sin terminar no hay nada que guardar
        for x in (f"S.resembrar({v},Object.assign({v},{{q:4}}))", f"S.resembrar({v},{{cultivo:'lechuga',inicio:'2027-02-10'}})", "S.resembrar({cultivo:'lechuga',inicio:''},{cultivo:'melon',inicio:''})", "S.resembrar(undefined,{cultivo:'melon'})"):
            self.assertNotIn("antes", self.js(x), x)
        l = self.js("S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{antes:[{cultivo:'melon',inicio:'',fin:'2027-01-01'},{cultivo:'x',fin:'2027-01-01'},null]})]}]})[0].sectores[0].antes")
        self.assertEqual(l, [{"cultivo": "melon", "inicio": "", "fin": "2027-01-01"}])

    def test_raices_de_los_anuales(self):
        # patata: fases 25 + 30; raiz de 0,15 m el dia 25, a medio camino el 40 y adulta (0,4 m) desde el 55
        r = self.js("C.raices(C.EXTRA.patata,['2027-03-01','2027-03-25','2027-04-09','2027-04-24','2027-06-01'],'2027-03-01','calendario')")
        for a, b in zip(r, (.15, .15, .275, .4, .4)):
            self.assertAlmostEqual(a, b)
        r = self.js("['inicial','desarrollo','media'].map(f=>C.raices(C.EXTRA.patata,['2027-03-01'],'',f)[0])")   # fase elegida a mano
        for a, b in zip(r, (.15, .275, .4)):
            self.assertAlmostEqual(a, b)

    def test_lluvia_que_alcanza_la_raiz(self):
        # ET0 de 4 mm/dia, sembrado hace 10 dias, 40 mm el domingo pasado o este lunes y el resto seco
        def neta(cultivo, inicio, pasada="[0,0,0,0,0,0,40]", semana="[0,0,null,null,null,null,null]"):
            return self.js(f"(Object.assign(d.puntos[0],{{et0_pasada:r(4),semana_hoy:r(4),lluvia_pasada:{pasada},lluvia_semana:{semana}}}),"
                           f"S.plan(d,R,p,Object.assign(S.sectorNuevo('{cultivo}'),{{inicio:'{inicio}'}})).neta)")
        lunes = ("[0,0,0,0,0,0,0]", "[40,0,null,null,null,null,null]")
        # lechuga: ETc 0,7 x 28 = 19,6; reserva con 15 cm = 0,3 x 130 x 0,15 = 5,85 mm (antes, 11,7)
        self.assertAlmostEqual(neta("lechuga", "2027-06-05"), 19.6 - 5.85)
        self.assertAlmostEqual(neta("lechuga", "2027-06-05", *lunes), 19.6 * 6 / 7 - 5.85)      # el lunes lo cubre la lluvia
        # pimiento: 0,6 x 28 = 16,8, y la misma reserva; antes salia 0
        self.assertAlmostEqual(neta("pimiento", "2027-06-05"), 16.8 - 5.85)
        self.assertAlmostEqual(neta("pimiento", "2027-06-05", *lunes), 16.8 * 6 / 7 - 5.85)
        # maiz: gasta 8,4 mm y guarda 10,7: no hace falta regar
        self.assertAlmostEqual(neta("maiz", "2027-06-05"), 0)
        # ya desarrollada (dia 55), la reserva es la adulta: 11,7 mm
        self.assertAlmostEqual(neta("lechuga", "2027-04-21"), 28 - 11.7)
        # una lluvia que no llena la raiz cuenta entera, tambien si llega despues de dias secos
        self.assertAlmostEqual(neta("lechuga", "2027-06-05", "[0,0,0,0,0,0,0]", "[0,5,null,null,null,null,null]"), 19.6 - 5)

    def test_sin_tope_en_los_permanentes(self):
        self.assertAlmostEqual(self.js("(d.puntos[0].lluvia_semana=[20,0,null,null,null,null,null],S.plan(d,R,p,s).neta)"), 1)

    def test_eficiencia_propia(self):
        self.assertAlmostEqual(self.js("S.plan(d,R,p,Object.assign({},s,{ef:80})).bruta"), 22.5)
        # «0,9» en vez de 90 pedia cien veces mas agua: fuera de 30-100 se usa la habitual (90 %)
        self.assertEqual(self.js("[.9,9,120].map(x=>S.plan(d,R,p,Object.assign({},s,{ef:x})).minutos)"), [150] * 3)
        self.assertEqual(self.js("S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{ef:.9})]}]})[0].sectores[0].ef"), 0)

    def test_riegos_cortos_al_minuto(self):
        # 20 mm en 0,15 m2 = 3 L; con un gotero de 10 L/h son 18 min en 5 riegos: 4 min cada uno, no 5
        self.assertEqual(self.js("S.plan(d,R,p,Object.assign({},s,{a:.5,b:.3,g:1,q:10})).minutos"), 4)

    def test_ultimo_riego(self):
        A = ("const a=[{id:'a',tipo:'riego',p:'x',s:'s0',fecha:'2027-06-01',min:60},{id:'b',tipo:'riego',p:'x',s:'s0',fecha:'2027-06-03',min:90},"
             "{id:'c',tipo:'nota',p:'x',s:'s0',fecha:'2027-06-04',min:0},{id:'d',tipo:'riego',p:'x',s:'s1',fecha:'2027-06-05',min:30},{id:'e',tipo:'riego',p:'y',s:'s0',fecha:'2027-06-06',min:10}];")
        x = lambda e: self.js(f"(()=>{{{A}return {e}}})()")
        self.assertEqual(x("Q.ultimo(a,'x','s0').id"), "b")        # ni notas, ni otro sector, ni otra parcela
        self.assertIsNone(x("Q.ultimo(a,'x','s9')"))

    def test_lluvia_medida(self):
        def plan(lluvia, campos="r.estado,r.neta,r.lluviaPropia", datos="", sector="s"):
            return self.js(f"(()=>{{{datos}const r=S.plan(d,R,p,{sector},{{hoy:2,mm:[0,0,0,0,0,0,0],lluvia:{lluvia}}});return [{campos}]}})()")
        self.assertEqual(plan("{}"), ["riega", 18, False])                        # sin medir, igual que siempre: 21 - 3
        self.assertEqual(plan("{'2027-06-14':10}"), ["riega", 11, True])          # el lunes cayeron 10 y no 3
        self.assertEqual(plan("{'2027-06-14':0}"), ["riega", 21, True])           # alli no llovio
        self.assertEqual(plan("{'2027-06-16':8}"), ["riega", 10, True])           # la de hoy cuenta aunque el dato aun no este
        self.assertEqual(plan("{'2027-06-13':31}"), ["riega", 8, True])           # la semana pasada: 31 - 21 = 10 quedan en el suelo
        self.assertEqual(plan("{'2027-05-01':50}"), ["riega", 18, False])         # otra fecha no cuenta
        self.assertEqual(plan("{'2027-06-14':1}")[1], 21)                         # menos del 20 % de la ET0: se evapora, como en los datos
        # un dia sin dato no da cantidad, salvo que se haya medido
        self.assertEqual(plan("{}", "r.estado", "d.puntos[0].lluvia_semana=[3,null,null,null,null,null,null];"), ["sin_lluvia"])
        self.assertEqual(plan("{'2027-06-15':0}", "r.estado,r.neta", "d.puntos[0].lluvia_semana=[3,null,null,null,null,null,null];"), ["riega", 18])
        # en un cultivo recien sembrado sigue el limite de lo que alcanza la raiz
        self.assertGreater(plan("{'2027-06-14':200}", "r.neta", sector="Object.assign(S.sectorNuevo('lechuga'),{inicio:'2027-06-10'})")[0], 10)
        # los datos no se tocan
        self.assertEqual(self.js("(S.plan(d,R,p,s,{hoy:2,mm:r(0),lluvia:{'2027-06-14':10}}),S.lluviaDatos(d,R,p))")["2027-06-14"], 3)
        self.assertEqual(self.js("(()=>{const x=S.lluviaDatos(d,R,p);return [Object.keys(x).length,x['2027-06-13'],x['2027-06-16']]})()"), [14, 0, None])

    def test_juntar_parcelas_en_una_finca(self):
        def q(ids, nombre, antes="''"):
            return self.js(f"S.enFinca([{{id:'a',finca:'Son Pi'}},{{id:'b'}},{{id:'c',finca:'Alta'}}],{ids},{nombre!r},{antes}).map(p=>p.finca||'')")
        self.assertEqual(q("['a','b']", "Son Pi", "'Son Pi'"), ["Son Pi", "Son Pi", "Alta"])      # ampliar la que hay
        self.assertEqual(q("['b']", " son pi "), ["Son Pi", "Son Pi", "Alta"])                    # la misma, aunque se escriba distinto
        self.assertEqual(q("['a','c']", "Nueva", "'Son Pi'"), ["Nueva", "", "Nueva"])             # cambiar el nombre y traer una de otra
        self.assertEqual(q("['a']", "SON PI", "'Son Pi'"), ["SON PI", "", "Alta"])
        self.assertEqual(q("[]", "Son Pi", "'Son Pi'"), ["", "", "Alta"])                         # sin marcar ninguna, se deshace
        self.assertEqual(q("['c']", ""), ["Son Pi", "", ""])

    def test_fincas(self):
        self.assertEqual(self.js("S.fincas([{id:1},{id:2,finca:'B'},{id:3,finca:'A'},{id:4,finca:'B'}]).map(g=>[g.nombre,g.parcelas.map(p=>p.id)])"), [["B", [2, 4]], ["A", [3]], ["", [1]]])
        P = "S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[],finca:%s}]})[0].finca||0"
        self.assertEqual([self.js(P % v) for v in ("' Son X '", "'  '", "7", "undefined")], ["Son X", 0, 0, 0])

    def test_tiempo_punto_aproximado_y_apagado(self):
        u = self.js("M.url({lat:39.56789,lon:2.94321})")
        self.assertIn("latitude=39.57&longitude=2.94&", u)
        self.assertNotIn("39.567", u)
        self.assertEqual(self.js("[null,{},{si:1},{si:'true'},{si:true}].map(x=>M.limpiar(x).si)"), [False, False, False, False, True])

    # 7 dias de prevision inventada: 10 grados, sin lluvia y viento de 5 km/h
    PREV = """const pj=()=>{const ds=dias('2027-06-14'),hs=ds.flatMap(f=>[...Array(24).keys()].map(h=>f+'T'+String(h).padStart(2,'0')+':00')),n=(k,v)=>Array(k).fill(v);
      return {hourly:{time:hs,temperature_2m:n(168,10),relative_humidity_2m:n(168,80),precipitation_probability:n(168,0),precipitation:n(168,0),weather_code:n(168,0),wind_speed_10m:n(168,5),wind_gusts_10m:n(168,9),wind_direction_10m:n(168,270),is_day:n(168,1)},
      daily:{time:ds,weather_code:n(7,3),temperature_2m_max:n(7,17),temperature_2m_min:n(7,6),precipitation_sum:n(7,0),precipitation_probability_max:n(7,0),wind_speed_10m_max:n(7,5),wind_gusts_10m_max:n(7,9),wind_direction_10m_dominant:n(7,0),sunrise:ds.map(f=>f+'T08:07'),sunset:ds.map(f=>f+'T17:31')}}};"""

    def tiempo(self, cambios, expr):
        return self.js(f"(()=>{{{self.PREV}const j=pj();{cambios};const x=M.leer(j),v=M.vista(x,'2027-06-14T22');return {expr}}})()")

    def test_tiempo_vista(self):
        self.assertEqual(self.tiempo("", "[v.ya.f,v.horas.length,v.dias.length,v.dias[0].sale,v.dias[0].pone]"), ["2027-06-14T22:00", 24, 7, "08:07", "17:31"])
        self.assertEqual(self.tiempo("", "[M.vista(x,'2027-06-16T05').dias.length,M.vista(x,'2027-06-21T00'),M.vista(x,'2027-06-13T23')]"), [5, None, None])   # caducada: nada
        self.assertIsNone(self.tiempo("j.hourly.precipitation[22]=null", "v.ya.mm"))                                        # lo que falta no es cero
        self.assertEqual(self.js("[null,{},{hourly:{},daily:{}},{error:true}].map(M.leer)"), [None] * 4)
        # lo guardado vuelve igual, y si alguien lo cambia por otra cosa no se ensena
        self.assertEqual(self.tiempo("", "Object.keys(M.limpiar(JSON.parse(JSON.stringify(M.guardar({si:true,l:{}},'39.57,2.94',x,5)))).l)"), ["39.57,2.94"])
        self.assertEqual(self.tiempo("", "(x.horas[0].f='<b>',Object.keys(M.limpiar(M.guardar({si:true,l:{}},'39.57,2.94',x,5)).l))"), [])

    def test_tiempo_avisos(self):
        self.assertEqual(self.tiempo("", "M.avisos(v,true)"), [])
        a = self.tiempo("j.hourly.temperature_2m[30]=1", "M.avisos(v,false)")                                               # manana a las 6
        self.assertEqual(a, [{"k": "helada", "t": 1, "f": "2027-06-15T06:00"}])
        self.assertEqual(self.tiempo("j.hourly.temperature_2m[5]=-3", "M.avisos(v,false)"), [])                              # ya ha pasado
        self.assertEqual(self.tiempo("j.hourly.precipitation[40]=8;j.hourly.precipitation_probability[40]=70", "M.avisos(v,false)"), [{"k": "lluvia", "mm": 8, "p": 70}])
        self.assertEqual(self.tiempo("j.hourly.precipitation[40]=8;j.hourly.precipitation_probability[40]=20", "M.avisos(v,false)"), [])
        v = "j.hourly.wind_speed_10m[36]=22;j.hourly.wind_speed_10m[31]=2"
        self.assertEqual(self.tiempo(v, "M.avisos(v,true)"), [{"k": "viento", "v": 22, "f": "2027-06-15T07:00", "min": 2}])
        self.assertEqual(self.tiempo(v, "M.avisos(v,false)"), [])                                                           # solo con aspersion

    def test_tiempo_cielo_rumbo_y_luna(self):
        self.assertEqual(self.js("[0,2,3,45,53,63,81,73,86,95,null].map(M.cielo)"), ["sol", "claros", "nubes", "niebla", "llovizna", "lluvia", "lluvia", "nieve", "nieve", "tormenta", ""])
        self.assertEqual(self.js("[0,44,225,270,350,null].map(M.rumbo)"), [0, 1, 5, 6, 0, -1])
        # eclipse de sol del 12-8-2026 (nueva), eclipse de luna del 28-8-2026 (llena)
        self.assertEqual(self.js("[Date.UTC(2026,7,12,18),Date.UTC(2026,7,28,4),Date.UTC(2026,11,28,21)].map(M.luna)"), [0, 4, 5])

    def test_sitios_con_tiempo_propio(self):
        l = "[{id:1,lat:39.6,lon:2.9},{id:2,lat:39.61,lon:2.9},{id:3,lat:39.9,lon:3},{id:4,lat:39.5,lon:2.8,finca:'A'},{id:5,lat:39.7,lon:3,finca:'A'}]"
        self.assertEqual(self.js(f"S.fincas({l}).map(g=>M.sitios(g).map(x=>[x.finca,x.parcelas.map(p=>p.id)]))"), [[["A", [4, 5]]], [["", [1, 2]], ["", [3]]]])

    def test_clima_del_resumen(self):
        self.assertEqual(self.js("S.clima(d,R,p,{'2027-06-14':7,'2027-06-10':2})"),
                         {"et0Pasada": [6] * 7, "et0Semana": [6] * 7, "lluviaPasada": [0, 0, 0, 2, 0, 0, 0], "lluviaSemana": [7, 0, None, None, None, None, None]})
        self.assertIsNone(self.js("S.clima(d,R,{lat:39,lon:1.2},{})"))

    def test_hoja_de_riego(self):
        def h(hoy, mm="r(0)", datos=""):
            return self.js(f"(()=>{{{datos}const e={{hoy:{hoy},mm:{mm}}};return S.hoja([{{id:'x',s,hecho:e,r:S.plan(d,R,p,s,e)}}])}})()")
        x = h(3)                                                                    # s riega L, M, J, V y D; es jueves y no hay nada apuntado
        self.assertEqual([len(q) for q in x["dias"]], [0, 0, 0, 1, 1, 0, 1])
        self.assertEqual((x["dias"][3][0]["min"], x["pasados"], x["sinDia"], x["no"]), (150, [{"id": "x", "dias": [0, 1]}], [], []))
        x = h(3, "[4,4,0,4,0,0,0]")                                                 # hoy ya se ha regado: quedan viernes y domingo
        self.assertEqual(([len(q) for q in x["dias"]], x["pasados"]), ([0, 0, 0, 0, 1, 0, 1], []))
        self.assertEqual(h(6, "[4,0,0,0,0,0,4]")["sinDia"][0]["id"], "x")           # falta agua y no quedan dias
        self.assertEqual(h(0, datos="d.puntos[0].semana_hoy=r(1);")["no"], [{"id": "x"}])

    def test_limite_de_litros_al_dia(self):
        g = "[{id:'a',finca:'F',ldia:9},{id:'b',finca:'F'},{id:'c',ldia:5},{id:'d'}]"
        self.assertEqual(self.js(f"(l=>l.map(p=>S.limiteDia(l,p)))({g})"), [9, 9, 5, 0])       # lo comparten las parcelas de la finca
        self.assertEqual(self.js("(l=>S.limiteDia(l,l[1]))([{finca:'F',ldia:9},{finca:'F',ldia:4}])"), 4)
        def rep(zonas, lim, hoy=0, ya=0):       # zonas: litros y dias marcados; se puede regar de hoy al domingo
            l = [{"id": str(i), "litros": q, "on": [j in on for j in range(7)], "puede": [j >= hoy for j in range(7)]} for i, (q, on) in enumerate(zonas)]
            return self.js(f"S.reparto({json.dumps(l)},{lim},{hoy},{ya})")
        x = rep([(300, [0, 2, 4])], 100)
        self.assertEqual((x["dias"], x["pasa"], x["falta"]), ([100, 0, 100, 0, 100, 0, 0], [], 0))
        x = rep([(200, [0, 2]), (100, [0])], 100)                       # el lunes se junta todo
        self.assertEqual((x["dias"][:3], x["pasa"], x["falta"]), ([200, 0, 100], [0], 0))
        nuevos = {m["id"]: m["dias"] for m in x["mas"]}
        arreglado = rep([(200, sorted([0, 2] + nuevos.get("0", []))), (100, sorted([0] + nuevos.get("1", [])))], 100)
        self.assertEqual(arreglado["pasa"], [])                         # con lo que se propone, cabe
        x = rep([(900, [0, 2])], 100)                                   # ni los siete dias bastan: 700 de 900
        self.assertEqual((x["mas"], x["falta"]), (None, 200))
        x = rep([(250, [4, 6])], 100, hoy=4, ya=60)                     # lo ya regado hoy tambien gasta: quedan 40 + 100 + 100
        self.assertEqual((x["dias"][4], x["pasa"], x["mas"], x["falta"]), (185, [4, 6], None, 10))
        self.assertEqual(rep([(50, [6])], 100, hoy=4, ya=150)["pasa"], [4])
        g = "S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,ldia:%s,sectores:[]}]})[0].ldia||0"
        self.assertEqual([self.js(g % v) for v in ("50000", "-3", "'x'")], [50000, 0, 0])

    def test_dias_guardados(self):
        k = "'39.61,2.91'"
        self.assertEqual(self.js(f"(h=>[h,H.anotar(h,{k},[['2027-06-01',5,1]])===h,H.anotar(h,{k},[['2027-06-01',6,null]])])(H.anotar({{}},{k},[['2027-06-01',5,1]]))"),
                         [{"39.61,2.91": {"2027-06-01": [5, 1]}}, True, {"39.61,2.91": {"2027-06-01": [6, 1]}}])      # lo nuevo corrige, un hueco no borra
        self.assertEqual(self.js("H.limpiar({'39.61,2.91':{'2027-06-01':[5,1],'x':[5,1],'2027-06-02':['5',1]},'mal':{'2027-06-01':[5,1]}})"), {"39.61,2.91": {"2027-06-01": [5, 1]}})
        m = "{'2027-06-01':[5,0],'2027-06-03':[5,0],'2027-06-04':[5,null],'2027-06-05':[5,2],'2027-06-06':[5,null]}"
        self.assertEqual(self.js(f"H.serie({m},null,{{}})")["dias"], ["2027-06-05"])       # sin lluvia conocida se corta: no es un cero
        x = self.js(f"H.serie({m},{{de:'2027-06-02',l:[7],e:[3]}},{{'2027-06-04':0}})")      # medida por el usuario, y un hueco con Open-Meteo
        self.assertEqual((x["dias"][0], x["lluvia"], x["et0"], x["om"]), ("2027-06-01", [0, 7, 0, 0, 2], [5, 3, 5, 5, 5], 1))
        self.assertIsNone(self.js("H.serie(undefined,null,{})"))

    def test_balance_de_varias_semanas(self):
        def b(n, lluvia="0", riego="{}", lleno="true", s="s", et0=6):
            return self.js(f"(n=>{{const D=[...Array(n)].map((_,i)=>new Date(Date.UTC(2027,4,3+i)).toISOString().slice(0,10));return S.balanceLargo(d,{s},{{dias:D,et0:D.map(()=>{et0}),lluvia:D.map((f,i)=>{lluvia})}},{riego},{lleno})}})({n})")
        x = b(3)                                                        # Kc 0,5 x 6 mm = 3 mm al dia, desde el suelo lleno
        self.assertEqual([q["falta"] for q in x], [3, 6, 9])
        self.assertEqual([q["falta"] for q in b(3, "i==1?4:1")], [3, 2, 5])       # 1 mm se evapora (menos de 0,2 x ET0); 4 mm cuentan
        self.assertEqual([round(q["falta"], 6) for q in b(3, riego="{'2027-05-05':5}")], [3, 6, 4.5])       # 5 mm brutos en goteo, 4,5 netos
        self.assertEqual(b(2, "i==1?99:0")[1]["falta"], 0)              # lo que no cabe se pierde
        self.assertAlmostEqual(b(1, lleno="false")[0]["falta"], x[0]["limite"] + 3)
        y = b(200)                                                      # sin agua, gasta cada vez menos y no pasa de lo que el suelo guarda
        self.assertTrue(y[-1]["gasta"] < 1 and all(q["falta"] <= q["limite"] / .3 for q in y))
        self.assertIsNone(b(3, s="Object.assign({},s,{secano:true})"))
        t = b(40, s="{cultivo:'tomate_verano',sistema:'goteo',a:1,b:1,g:1,q:2,inicio:'2027-05-10',dias:s.dias}")
        self.assertEqual((len(t), t[0]["f"]), (33, "2027-05-10"))       # antes de sembrar no hay cuenta
        self.assertLess(t[0]["limite"], t[-1]["limite"])                # y las raices crecen

    # n semanas de datos que acaban el domingo antes de esta: ET0 de 6 (citricos, 3 mm al dia), y los riegos de cada una en mm brutos por dia marcado
    ANTES = ("const L=(n,llu,rie)=>{const D=[...Array(7*n)].map((_,i)=>new Date(Date.parse('2027-06-14')+(i-7*n)*864e5).toISOString().slice(0,10)),x={dias:D,et0:D.map(()=>6),lluvia:D.map((f,i)=>llu(i,D.length-i)),om:0},r={};"
             "D.forEach((f,i)=>{const v=rie(Math.floor(i/7),i%7);if(v)r[f]=v});return {x,r}};"
             "const H7=(o,m)=>Object.assign({hoy:0,mm:r(0),antes:r(0),lluvia:{},resp:'',suele:false,debe:0,mas:false},o,m);d.puntos[0].lluvia_semana=r(0);")

    def antes(self, e):
        return self.js(f"(()=>{{{self.ANTES}{e}}})()")

    def test_regaste_la_semana_pasada(self):
        # 30 mm el domingo. Sin saber si rego, la lluvia tapa lo que faltaba (30 - 21 = 9); si rego lo que tocaba, queda casi toda
        x = self.antes("d.puntos[0].lluvia_pasada=[0,0,0,0,0,0,30];const f=m=>{const q=S.plan(d,R,p,s,H7(m));return [q.neta,q.pregunta||'',q.sobraRiego||0]};return [f({}),f({resp:'si'}),f({resp:'no'}),f({resp:'nose'}),S.plan(d,R,p,s).neta]")
        self.assertEqual(x[0], [21 - 9, "llovio", 0])                       # mientras no contesta, la cantidad de siempre
        self.assertEqual([x[2], x[3], x[4]], [[12, "", 0], [12, "", 0], 12])
        self.assertLess(x[1][0], 1)
        self.assertEqual(x[1][1], "")
        # el mismo riego da la misma dosis, apuntado o contestado; tambien en aspersion, en anuales y con lluvia repartida
        for z in ("s", "Object.assign({},s,{sistema:'aspersion',q:50})", "Object.assign(S.sectorNuevo('lechuga'),{inicio:'2027-05-10',q:4})", "Object.assign(S.sectorNuevo('cesped'),{q:50})"):
            for llu in ("[0,0,0,0,0,0,30]", "[0,12,0,0,25,0,8]", "[60,0,0,0,0,0,40]"):
                y = self.antes(f"d.puntos[0].lluvia_pasada={llu};const z={z},x={{dias:d.dias_pasada,et0:r(6),lluvia:{llu},om:0}},q=S.riegoDicho(d,z,x,{{}},{{}},'2027-06-14').sup,a=d.dias_pasada.map(f=>q[f]||0);"
                               "const g=m=>{const w=S.plan(d,R,p,z,H7(m));return [w.neta,w.sobrante]};return [g({resp:'si'}),g({antes:a}),a]")
                for u, v in zip(y[0], y[1]):
                    self.assertAlmostEqual(u, v, msg=z + llu)
                self.assertGreater(sum(y[2]), 0)
        # sin lluvia da igual, y no se pregunta salvo a quien suele apuntar; con el riego apuntado, tampoco
        y = self.antes("const f=m=>S.plan(d,R,p,s,H7(m)).pregunta||'';return [f({}),f({suele:true}),f({suele:true,resp:'si'}),(d.puntos[0].lluvia_pasada=[0,0,0,0,0,0,30],f({antes:[5,0,0,0,0,0,0]})),S.plan(d,R,p,s,{hoy:0,mm:r(0),antes:r(0)}).pregunta||'']")
        self.assertEqual(y, ["", "apunte", "", "", ""])

    def test_lo_que_falta_de_semanas_anteriores(self):
        # citricos: gastan 21 a la semana. Diez semanas con un riego de 10 netos: el suelo baja del agua facil
        pre = "const a=L(10,()=>0,(w,j)=>j===2?10/.9:0),D=(z,q,re)=>S.debe(d,z,q.x,S.riegoDicho(d,z,q.x,q.r,re||{},'2027-06-14'),true),n=D(s,a),l=S.balanceLargo(d,s,a.x,a.r,true).pop(),f=m=>S.plan(d,R,p,s,H7(m));"
        x = self.antes(pre + "return [n,l.falta-l.limite,f({debe:n}).neta,f({debe:n}).debe,f({debe:n,mas:true}).neta,f({debe:n,mas:true}).diario[6].queda,f({debe:n,mas:true}).lluvia,(l.limite/.5-l.limite)]")
        self.assertGreater(x[0], 5)
        self.assertAlmostEqual(x[0], x[1])                                  # lo que ensena el grafico
        self.assertEqual(x[2], 21)                                          # solo, no se suma
        self.assertAlmostEqual(x[3], x[0])
        self.assertAlmostEqual(x[4], 21 + x[0])                             # si lo pide, justo eso
        self.assertAlmostEqual(x[5], -21 - x[0])
        self.assertAlmostEqual(x[6], 0)
        self.assertLessEqual(x[0], x[7])                                    # nunca mas de lo que cabe
        # regado lo que falta, deja de faltar
        self.assertAlmostEqual(self.antes(pre + "const b=L(11,()=>0,(w,j)=>j===2?(w<10?10:21+n)/.9:0);return D(s,b)"), 0, delta=1)
        # un recorte elegido no se devuelve: cubrir la mitad y regar la mitad no deja falta
        y = self.antes("const z=Object.assign({},s,{rdc:'libre',epocas:[['01-01','12-31',50]]}),q=L(12,()=>0,(w,j)=>j===2?10.5/.9:0),de=z=>S.debe(d,z,q.x,{sabe:true,r:q.r},true);return [de(z),de(s),S.plan(d,R,p,z).recorte&&S.plan(d,R,p,z).neta]")
        self.assertEqual(y[2], 10.5, "el recorte del ejemplo no se aplica")
        self.assertLess(y[0], 5)
        self.assertGreater(y[1], 5)

    def test_semanas_sin_apuntar(self):
        # sin nada apuntado se da por hecho que se rego lo que tocaba: nunca sale una falta. Si dice que no, esa semana cuenta como seca
        x = self.antes("let k=7;const z01=()=>(k=k*16807%2147483647)/2147483647,o=[];for(const c of ['citricos','olivo','lechuga','cesped','maiz','vina'])for(const sis of ['goteo','aspersion'])for(let v=0;v<12;v++){"
                       "const z=Object.assign(S.sectorNuevo(c),{sistema:sis,q:sis==='goteo'?4:50,inicio:C.ANUALES[c]?'2027-04-20':''}),a=L(8,()=>z01()<.2?z01()*50:0,()=>0);"
                       "o.push(S.debe(d,z,a.x,S.riegoDicho(d,z,a.x,{},{},'2027-06-14'),true))}return o")
        self.assertEqual(len(x), 144)
        self.assertEqual(max(x), 0)
        y = self.antes("const a=L(6,()=>0,()=>0),re={'2027-05-17':'no','2027-05-24':'no','2027-05-31':'no','2027-06-07':'no'},g=re=>S.riegoDicho(d,s,a.x,{'2027-05-05':9},re,'2027-06-14');"
                       "return [Object.keys(g({}).sup).length,Object.keys(g(re).sup),S.debe(d,s,a.x,g(re),true)>5,g({}).r['2027-05-05'],S.riegoDicho(d,Object.assign({},s,{secano:true}),a.x,{},{},'2027-06-14').sup]")
        self.assertEqual(y[0], 25)                                          # cinco dias marcados por semana, menos la apuntada
        self.assertEqual(set(f[:7] for f in y[1]), {"2027-05"})
        self.assertEqual(y[2:], [True, 9, {}])
        # se guarda lo contestado y lo que no vale se quita
        g = self.js("(q=>[q.reg,q.mas||null])(S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{reg:{'2027-06-07':'no','x':'si','2027-05-31':'quiza'},mas:'2027-06-14'})]}]})[0].sectores[0])")
        self.assertEqual(g, [{"2027-06-07": "no"}, "2027-06-14"])

    def test_zonas_declaradas(self):
        G = ("const q=(k,x,t)=>({properties:{parc_producto:k},geometry:{type:t||'Polygon',coordinates:t?[[[[x,39.6],[x+.001,39.6],[x+.001,39.601],[x,39.6]]]]:[[[x,39.6],[x+.001,39.6],[x+.001,39.601],[x,39.6]]]}});"
             "const g={features:[q(101,2.9),q(null,2.9),q(50,2.91),q(206,2.92,'MultiPolygon'),q(104,20)]};")
        x = lambda e: self.js(f"(()=>{{{G}return {e}}})()")
        # olivo, garbanzo (la app no lo tiene) y naranjo; fuera, la entrada sin producto y la que cae fuera de Espana
        self.assertEqual(x("S.declaradas(g).map(z=>z.cultivo)"), ["olivo", "", "citricos"])
        self.assertEqual(x("S.declaradas(g)[0].c[1]"), [39.6, 2.901])
        self.assertEqual(x("[S.declaradas(null),S.declaradas({}),S.declaradas({features:[null,{}]})]"), [[], [], []])
        self.assertEqual(x("[['S'],['R'],[undefined]].map(([e])=>{const f=q(122,2.9);f.properties.parc_sistexp=e;const z=S.declaradas({features:[f]})[0];return [z.cultivo,z.secano]})"), [["algarrobo", True], ["algarrobo", False], ["algarrobo", False]])
        self.assertEqual(x("Object.values(C.DECLARADO).filter(c=>!S.PARTIDA[c])"), [])

    def test_riego_grande(self):
        # a manta: 1 ha; citricos, 3 mm al dia, eficiencia 0,6. Sin lluvia
        pre = "(d.puntos[0].lluvia_semana=r(0),m=Object.assign({},s,{sistema:'superficie',sup:1e4,q:50}),f=(z,h)=>S.plan(d,R,p,Object.assign({},m,z),Object.assign({hoy:0,mm:r(0),lluvia:{}},h)),"
        raw = self.js(pre + "f({}).raw)")
        # 100 mm el lunes pasado: llegan 60, se gastan 21 y quedan 39, mas que los 21 de esta semana
        x = self.js(pre + "(x=>[x.estado,x.sobraRiego,x.neta])(f({},{antes:[100,0,0,0,0,0,0]})))")
        self.assertEqual(x[0], "nada")
        self.assertAlmostEqual(x[1], 39)
        self.assertEqual(x[2], 0)
        # el domingo, con los 200 mm no caben los 120: se queda en el RAW. Con el riego justo o un pico de menos de 5 mm no cambia nada
        self.assertAlmostEqual(self.js(pre + "f({},{antes:[0,0,0,0,0,0,200]}).sobraRiego)"), min(raw, 120 - 21))
        self.assertEqual(self.js(pre + "[35,40].map(v=>(x=>[x.sobraRiego===undefined,x.neta])(f({},{antes:[v,0,0,0,0,0,0]}))))"), [[True, 21], [True, 21]])
        # si esta semana ha dicho que el suelo esta seco, manda eso
        self.assertEqual(self.js(pre + "f({res:{m:'dicho',p:50,niv:0,l:'2027-06-14',x:0}},{antes:[100,0,0,0,0,0,0]}).neta)"), 21)
        # esta semana: de 200 mm llegan 120, caben RAW + los 3 que gasta el lunes. Lo demas se pierde y no se cuenta
        y = self.js(pre + "(x=>[x.perdido,x.diario[0].queda,x.diario[6].queda])(f({},{mm:[200,0,0,0,0,0,0]})))")
        self.assertAlmostEqual(y[0]["mm"], 120 - raw - 3)
        self.assertTrue(y[0]["seguro"])
        self.assertAlmostEqual(y[1], raw)
        self.assertAlmostEqual(y[2], raw - 18)
        # con poca raiz, de una vez no cabe la semana: se avisa antes (mas dias), y si se riega igual, lo perdido vuelve a faltar
        z = self.js(pre + "(c=>[f(c).masDias>1,f(c).raw,(x=>[x.perdido.mm,x.falta*x.eficiencia])(f(c,{mm:[f(c).bruta,0,0,0,0,0,0]}))])(Object.assign({cultivo:'lechuga',inicio:'2027-05-01',dias:[true,false,false,false,false,false,false]})))")
        self.assertTrue(z[0])
        self.assertGreater(z[2][0], 1)
        self.assertAlmostEqual(z[2][0], z[2][1])
        # goteo: 4 goteros de 4 L/h en 5 x 4 m. Se avisa sin descontar, y para la semana siguiente solo queda lo del bulbo
        g = pre + "k={sistema:'goteo',g:4,q:4},c=Object.assign({},s,k),b=S.topeSuelo(c,f({}).raw)/60*16/20,"
        w = self.js(g + "(x=>[b,x.perdido,x.estado,x.diario[6].queda])(f(k,{mm:[30,0,0,0,0,0,0]})))")
        self.assertAlmostEqual(w[1]["mm"], 30 - w[0])
        self.assertFalse(w[1]["seguro"])
        self.assertEqual(w[2], "hecho")
        self.assertAlmostEqual(w[3], 27 - 21)
        self.assertAlmostEqual(self.js(g + "f(k,{antes:[0,0,0,0,0,0,90]}).sobraRiego)"), w[0])
        # con tandas (los siete dias, o un maximo de horas) el riego del dia no va seguido: no se avisa
        self.assertEqual(self.js(g + "[{max:3},{dias:Array(7).fill(true)}].map(q=>f(Object.assign({},k,q),{mm:[30,0,0,0,0,0,0]}).perdido===undefined))"), [True, True])
        # el suelo dicho hoy ya lleva dentro lo regado estos dias
        self.assertAlmostEqual(self.js(pre + "S.declara(f({},{mm:[50,0,0,0,0,0,0]}),m,100,50,'2027-06-14',1).x)"), .5 - 27 / raw, 3)

    @staticmethod
    def cuenta_aparte(c):
        """La misma cuenta escrita aparte con el agotamiento Dr de la FAO-56 (cap. 8, ec. 85 y 88), sin mirar el codigo de la app. Dr = 0: suelo lleno. c: caso; devuelve lo que falta el domingo"""
        def semana(dr, et0, kc, lluvia, riego, raw, gota):
            for e, k, l, r in zip(et0, kc, lluvia, riego):
                dr += k * e                                             # ETc
                dr -= 0 if l is None or l < .2 * e else min(l, max(0, dr))      # lo que no cabe es percolacion
                dr -= r if gota else min(r, max(0, dr))                 # en goteo no se descuenta nada
            return dr
        raw, n = c["raw"], [0] * 7
        antes = semana(raw, c["et0a"], c["kca"], c["llua"], n, raw, False)      # la semana pasada empieza a cero: RAW gastado
        dr = semana(min(raw, antes), c["et0"], c["kc"], c["llu"], c["riego"], raw, c["gota"])
        return max(0, dr - raw)

    def test_una_sola_cuenta_al_azar(self):
        azar, casos = random.Random(2027), []
        for i in range(600):
            llueve = lambda: azar.choice([0, 0, 0, .5, 4, 15, 40, 90])                    # noqa: E731
            hoy, sis = azar.randint(0, 6), azar.choice(["goteo", "aspersion", "superficie"])
            casos.append({"cultivo": azar.choice(["citricos", "olivo", "cesped", "cesped_frio", "pradera", "j_flores", "j_mixto", "vina", "lechuga", "tomate_verano", "patata", "maiz"]), "sistema": sis,
                          "et0a": [round(azar.uniform(.5, 9), 2) for _ in range(7)], "et0": [round(azar.uniform(.5, 9), 2) for _ in range(7)], "llua": [llueve() for _ in range(7)],
                          "llu": [llueve() if j < hoy else None for j in range(7)], "mm": [azar.choice([0, 0, 5, 20, 60]) if j <= hoy else 0 for j in range(7)], "hoy": hoy})
        out = sum((self.js("%s.map(c=>{const D=Object.assign({},d,{puntos:[Object.assign({},d.puntos[0],{et0_pasada:c.et0a,lluvia_pasada:c.llua,semana_hoy:c.et0,lluvia_semana:c.llu,semana_hoy_tipo:c.llu.map(v=>v===null?'prev':'est')})]}),"
                      "z=Object.assign(S.sectorNuevo(c.cultivo),{sistema:c.sistema,secano:false,copa:0,q:c.sistema==='goteo'?4:50,sup:1000,fase:C.ANUALES[c.cultivo]?'media':'calendario',inicio:C.ANUALES[c.cultivo]?'2027-04-20':''}),"
                      "x=S.plan(D,R,p,z,{hoy:c.hoy,mm:c.mm,lluvia:{}}), y=S.plan(D,R,p,z);"
                      "return {estado:x.estado,sin:y.neta,queda:x.diario[6].queda,falta:x.falta,ef:x.eficiencia,raw:x.raw,antes:x.sobrante,diario:x.diario,et0:c.et0}})" % json.dumps(casos[n:n + 150])) for n in range(0, 600, 150)), [])
        vistos = {}
        for c, x in zip(casos, out):
            vistos[x["estado"]] = vistos.get(x["estado"], 0) + 1
            kc = [q["gasta"] / e for q, e in zip(x["diario"], c["et0"])]
            c.update(raw=x["raw"], kc=kc, kca=[kc[0]] * 7, gota=c["sistema"] == "goteo", riego=[v * x["ef"] for v in c["mm"]])
            q = x["antes"]
            for i, y in enumerate(x["diario"]):                         # lo que entra es lo que sale mas lo que queda, cada dia
                self.assertAlmostEqual(q + y["lluvia"] + c["riego"][i], y["gasta"] + y["pierde"] + y["fuera"] + y["queda"], msg=c)
                q = y["queda"]
                if not c["gota"]:
                    self.assertLessEqual(q, x["raw"] + 1e-9)
            seco = dict(c, riego=[0] * 7)
            if len(set(round(k, 6) for k in kc)) == 1:                  # Kc igual las dos semanas: se puede rehacer entera desde fuera
                vistos["entera"] = vistos.get("entera", 0) + 1
                self.assertAlmostEqual(x["sin"], self.cuenta_aparte(seco), msg=c)
                self.assertAlmostEqual(max(0, -x["queda"]), self.cuenta_aparte(c), msg=c)
            if "falta" in x:
                self.assertAlmostEqual(x["falta"] * x["ef"], max(0, -x["queda"]), msg=c)
        self.assertGreater(vistos["entera"], 300, vistos)
        self.assertGreater(vistos["riega"], 100, vistos)

    def test_lluvia_que_no_cabe(self):
        # cesped de jardin con poca raiz: 90 mm el lunes no cubren toda la semana. Antes, el tope solo se aplicaba a los anuales
        x = self.js("(d.puntos[0].semana_hoy=r(8),d.puntos[0].lluvia_semana=[90,0,null,null,null,null,null],(x=>[x.neta,x.raw,x.etc,x.diario[0].pierde])(S.plan(d,R,p,Object.assign(S.sectorNuevo('j_flores'),{q:4}))))")
        self.assertAlmostEqual(x[0], x[2] * 6 / 7 - x[1])
        self.assertAlmostEqual(x[3], 90 - x[2] / 7 - x[1])
        # y si se riega antes de la lluvia, lo que ya no cabe de la lluvia vuelve a faltar
        y = self.js("(d.puntos[0].semana_hoy=r(6),d.puntos[0].lluvia_semana=[0,30,null,null,null,null,null],(x=>[x.falta*x.eficiencia,x.raw,x.etc])(S.plan(d,R,p,Object.assign(S.sectorNuevo('lechuga'),{sistema:'aspersion',q:50,inicio:'2027-04-21'}),{hoy:2,mm:[10,0,0,0,0,0,0],lluvia:{}})))")
        self.assertAlmostEqual(y[0], y[2] * 5 / 7 - y[1])

    def test_roca_o_capa_dura(self):
        raw = lambda cultivo, mas="": self.js(f"S.plan(d,R,p,Object.assign(S.sectorNuevo('{cultivo}'),{{secano:false,q:4,inicio:C.ANUALES['{cultivo}']?'2027-04-15':''}},{{{mas}}})).raw")      # noqa: E731
        # olivo: p x 130 x la menor entre su raiz (1,2 m) y la roca. Vacio, 0 o un valor que no vale: como siempre
        self.assertAlmostEqual(raw("olivo"), .65 * 130 * 1.2)
        self.assertAlmostEqual(raw("olivo", "prof:40"), .65 * 130 * .4)
        for v in ("0", "200", "5", "'x'", "9999"):
            self.assertAlmostEqual(raw("olivo", f"prof:{v}"), .65 * 130 * 1.2, msg=v)
        # en un anual manda la roca solo cuando la raiz llega a ella
        self.assertAlmostEqual(raw("lechuga", "prof:20,fase:'inicial'"), .3 * 130 * .15)
        self.assertAlmostEqual(raw("lechuga", "prof:20,fase:'media'"), .3 * 130 * .2)
        # en semana seca pide lo mismo; tras una lluvia que ya no cabe, mas
        neta = lambda llu, mas: self.js(f"(Object.assign(d.puntos[0],{{semana_hoy:r(8),lluvia_semana:[{llu},0,null,null,null,null,null]}}),S.plan(d,R,p,Object.assign(S.sectorNuevo('cesped'),{{q:50}},{{{mas}}})).neta)")      # noqa: E731
        self.assertAlmostEqual(neta(0, ""), neta(0, "prof:20"))
        self.assertAlmostEqual(neta(90, "prof:20"), 8 * .6 * 6 - .5 * 130 * .2)
        self.assertLess(neta(90, ""), neta(90, "prof:20"))
        # aguacate en goteo: el dato de su guia es de 30 cm de suelo
        ag = lambda h: self.js(f"S.topeSuelo({{cultivo:'aguacate',sistema:'goteo',a:7,b:4,g:10,q:4,suelo:'franco_arenoso',prof:{h}}},45.5)")      # noqa: E731
        self.assertEqual([ag(0), ag(50)], [205, 205])
        self.assertAlmostEqual(ag(15), 205 / 2, delta=5)
        # se guarda y se recupera, y lo que no vale se quita
        g = lambda h: self.js(f"S.limpiar({{parcelas:[{{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({{}},s,{{prof:{h}}})]}}]}})[0].sectores[0].prof||null")      # noqa: E731
        self.assertEqual([g("40"), g("'40'"), g("4"), g("null")], [40, 40, None, None])
        self.assertEqual(self.js("[40,0,5,'x',undefined].map(h=>{const x=AR.limpiar({sueltos:{a:{l:[],h}}}).a.h;return x===undefined?null:x})"), [40, 0, None, None, None])

    def test_agua_del_suelo_dia_a_dia(self):
        def x(e, mm="r(0)", sector="s", datos=""):
            return self.js(f"(()=>{{{datos}const r=S.plan(d,R,p,{sector},{{hoy:2,mm:{mm},lluvia:{{}}}});return {e}}})()".replace("const r=S", "const z=S").replace("return r.", "return z."))
        # gasta 3 al dia; el lunes llueven 3; sin riego, el domingo faltan los 18 que pide la app
        self.assertEqual(x("r.diario.map(q=>[q.gasta,q.lluvia,q.riego,q.queda])")[:3], [[3, 3, 0, 0], [3, 0, 0, -3], [3, 0, 0, -6]])
        self.assertEqual(x("r.diario[6].queda"), -18)
        # 10 mm regados al 90 % son 9 netos: faltan 9, que son los 10 brutos que da la app
        self.assertAlmostEqual(x("r.diario[6].queda", "[0,10,0,0,0,0,0]"), -9)
        self.assertAlmostEqual(x("r.falta", "[0,10,0,0,0,0,0]"), 10)
        # siempre cuadra con la dosis, tambien con lluvia de sobra, en anuales y con otra eficiencia
        for sector in ("s", "Object.assign(S.sectorNuevo('lechuga'),{inicio:'2027-06-10'})", "Object.assign({},S.sectorNuevo('olivo'),{ef:70})"):
            for datos in ("", "d.puntos[0].lluvia_semana=[40,0,null,null,null,null,null];", "d.puntos[0].lluvia_pasada=r(20);"):
                neta, queda = x("r.neta", sector=sector, datos=datos), x("r.diario[6].queda", sector=sector, datos=datos)
                self.assertAlmostEqual(neta, max(0, -queda), msg=sector + datos)

    def test_lluvia_en_el_cuaderno(self):
        A = "const a=Q.limpiar({apuntes:[{id:'a1',tipo:'lluvia',fecha:'2027-06-14',p:'x',parcela:'X',mm:12.5},{id:'a2',tipo:'lluvia',fecha:'2027-06-15',p:'x',mm:0},{id:'a3',tipo:'lluvia',fecha:'2027-06-15',p:'y',mm:9}]});"
        x = lambda e: self.js(f"(()=>{{{A}return {e}}})()")
        self.assertEqual(x("Q.lluvias(a,'x')"), {"2027-06-14": 12.5, "2027-06-15": 0})
        self.assertEqual(x("[Q.semana(a,'x','',d.dias_semana),Q.anual(a,'x','2027',()=>1)]"), [[0] * 7, []])       # no cuenta como riego
        self.assertIn("2027-06-14;Lluvia;X;;;;12,5;;", x("Q.csv(a,['c'],{tipos:{lluvia:'Lluvia'},cultivos:{}})"))

    def test_agua_del_anio(self):
        A = ("const a=[['s0','2027-01-01',10],['s0','2027-12-31',5],['s0','2026-12-31',99],['s1','2027-06-01',20]].map((v,i)=>({id:'a'+i,tipo:'riego',p:'x',s:v[0],fecha:v[1],mm:v[2]}))"
             ".concat([{id:'n',tipo:'nota',p:'x',s:'s0',fecha:'2027-06-01',mm:0},{id:'o',tipo:'riego',p:'y',s:'s0',fecha:'2027-06-01',mm:7}]);")
        # 15 mm en 2.000 m2 = 30 m3; sin superficie no se inventan los m3
        self.assertEqual(self.js(f"(()=>{{{A}return Q.anual(a,'x','2027',s=>s==='s0'?2000:0)}})()"), [{"s": "s0", "mm": 15, "m3": 30}, {"s": "s1", "mm": 20, "m3": None}])
        P = "S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[],limite:%s}]})[0].limite||0"
        self.assertEqual([self.js(P % v) for v in ("5000", "'x'", "-3", "undefined")], [5000, 0, 0, 0])

    def test_cada_riego_guarda_sus_m2(self):
        A = "const a=Q.limpiar({apuntes:[['s0',10,2000],['s0',5,0],['s1',10,500],['s1',10,0],['s2',10,300]].map((v,i)=>({id:'a'+i,tipo:'riego',p:'x',s:v[0],fecha:'2027-06-01',min:60,mm:v[1],m2:v[2]}))});"
        x = self.js(f"(()=>{{{A}return [a.map(q=>q.m2||0),Q.anual(a,'x','2027',s=>s==='s0'?1000:s==='s2'?300:0)]}})()")
        self.assertEqual(x[0], [2000, 0, 500, 0, 300])
        # el dibujo de s0 es ahora la mitad: lo regado antes no cambia; un riego viejo, sin m2, cuenta con la de ahora; una zona ya quitada conserva lo que se sabe
        self.assertEqual(x[1], [{"s": "s0", "mm": 15, "m3": 25, "otra": True}, {"s": "s1", "mm": 20, "m3": 5, "sin": True}, {"s": "s2", "mm": 10, "m3": 3}])
        y = self.js(f"(()=>{{{A}const I2=require('./informe.js');return I2.calcular({{apuntes:a,semanas:[],hitos:[],de:'2027-01-01',a:'2027-12-31',lunes:'2027-06-14',m2:(p,s)=>s==='s0'?1000:0}})[0].cultivos.map(q=>q.m3)}})()")
        self.assertEqual(y, [25, None, 3])
        self.assertNotIn("m2", self.js("Q.limpiar({apuntes:[{id:'a',tipo:'nota',fecha:'2027-06-01',m2:5}]})[0]"))

    def test_arboles_en_el_limite_diario(self):
        W = "['2027-06-14','2027-06-15','2027-06-16','2027-06-17','2027-06-18','2027-06-19','2027-06-20']"
        f = lambda l, d, hoy="2027-06-15": self.js(f"require('./arboles.js').previstos({json.dumps(l)},{{1:{{estado:'riega',litros:100}},2:{{estado:'riega',litros:40}},3:{{estado:'nada'}}}},{d},{W},'{hoy}')")
        self.assertEqual(f([{"n": 1, "u": ""}, {"n": 2, "u": "2027-06-14"}, {"n": 3, "u": ""}], 3), [0, 100, 0, 40, 100, 0, 40])
        self.assertEqual(f([{"n": 1, "u": "2027-06-15"}], 7), [0] * 7)
        self.assertEqual(f([{"n": 1, "u": ""}], 3, "2027-06-30"), [0] * 7)
        rep = lambda on, fijo, ya=0: self.js("S.reparto([{id:'z',litros:100,on:%s,puede:Array(7).fill(true)}],100,0,%d,%s)" % (json.dumps([j in on for j in range(7)]), ya, json.dumps(fijo)))
        x = rep([0], [60, 0, 0, 0, 0, 0, 0])                            # 100 de la zona y 60 de los arboles: hay que anadir dias
        self.assertEqual((x["dias"][0], x["pasa"], x["falta"]), (160, [0], 0))
        self.assertTrue(x["mas"][0]["dias"])
        self.assertEqual(rep([1], [60, 0, 0, 0, 0, 0, 0])["pasa"], [])
        x = rep([1], [150, 0, 0, 0, 0, 0, 0])                           # solo con los arboles ya se pasa: anadir dias a la zona no lo arregla
        self.assertEqual((x["pasa"], x["mas"], x["falta"]), ([0], [], 0))

    def test_proximos_siete_dias(self):
        # citricos: 3 mm al dia, riego lunes a viernes segun s.dias; H: hoy y lo apuntado
        P = "d.puntos[0].lluvia_semana=r(0);d.puntos[0].lluvia_pasada=r(0);const H7=(h,mm,o)=>Object.assign({hoy:h,mm:mm||r(0),antes:r(0),lluvia:{}},o),f=(h,mm,z,o)=>S.plan(d,R,p,Object.assign({},s,z),H7(h,mm,o));"
        js = lambda e: self.js(f"(()=>{{{P}{e}}})()")
        x = js("return [0,3,6].map(h=>{const w=f(h,0,{dias:[1,0,1,0,1,1,0].map(Boolean)});return [w.proximos,w.neta]})")
        for h, (q, neta) in zip((0, 3, 6), x):
            self.assertEqual(len(q["dias"]), 7)
            self.assertEqual(q["dias"][0]["f"], "2027-06-%d" % (14 + h))
            self.assertEqual([z["aprox"] for z in q["dias"]], [j + h > 6 for j in range(7)])       # hasta el domingo, dato publicado
            self.assertAlmostEqual(q["gasta"], 21)
            self.assertEqual(neta, 21)                                  # la cantidad no cambia segun lo que venga
        lunes, jueves, domingo = [q for q, _ in x]
        self.assertAlmostEqual(lunes["dias"][6]["queda"], 0)            # regando lo que toca, el domingo queda en cero
        self.assertEqual((lunes["riega"], lunes["acaba"]), (True, None))
        self.assertEqual((jueves["acaba"], round(jueves["falta"] * .9, 6)), ("2027-06-21", 9))
        # el domingo ya sin dias marcados: falta desde hoy
        self.assertEqual((domingo["riega"], domingo["acaba"]), (False, "2027-06-20"))
        # el domingo y el lunes dicen lo mismo de cada dia si la ET0 es igual
        y = js("const w=r(0);w[0]=21/.9;const a=f(6,w).proximos,b=f(0).proximos;return [a,b]")
        self.assertEqual([z["gasta"] for z in y[0]["dias"][1:]], [z["gasta"] for z in y[1]["dias"][:6]])
        self.assertEqual(y[0]["acaba"], "2027-06-21")
        for j in range(1, 7):
            self.assertAlmostEqual(y[0]["dias"][j]["queda"], -3 * j)
        # con ET0 distinta cada dia, despues del domingo va la media de los siete
        z = js("d.puntos[0].semana_hoy=[2,4,6,8,10,4,8];return f(5).proximos.dias.map(q=>q.gasta)")
        self.assertEqual([round(v, 6) for v in z], [2, 4, 3, 3, 3, 3, 3])
        # la lluvia de un dia que no ha llegado no cuenta
        self.assertEqual(js("d.puntos[0].lluvia_semana=[0,0,0,0,0,0,0];const a=f(3).proximos;d.puntos[0].lluvia_semana=[0,0,0,null,null,null,null];const b=f(3).proximos;return [a.gasta===b.gasta,b.dias.length]"), [True, 7])

    def test_prevision_despues_del_domingo(self):
        P = "d.puntos[0].lluvia_semana=r(0);d.puntos[0].lluvia_pasada=r(0);const g=(h,f,v)=>{if(f)d.dias_despues=f;if(v)d.puntos[0].et0_despues=v;const w=S.plan(d,R,p,s,{hoy:h,mm:r(0),antes:r(0),lluvia:{}});return [w.proximos.dias.map(q=>[q.gasta,q.aprox]),w.neta]},D=['2027-06-21','2027-06-22','2027-06-23'];"
        js = lambda e: self.js(f"(()=>{{{P}return {e}}})()")
        m = [3, True]                                                   # la media: ET0 de 6, Kc de 0,5
        pub = [[3, False]] * 4
        x = js("g(3,D,[2,4,8])")
        self.assertEqual(x, [pub + [[1, False], [2, False], [4, False]], 21])      # la publicada, y la cantidad no cambia
        self.assertEqual(js("g(4,D,[2,4,8])")[0][3:], [[1, False], [2, False], [4, False], m])       # datos de ayer: el ultimo dia, con la media
        self.assertEqual(js("g(3,D,[2,null,'x'])")[0][4:], [[1, False], m, m])
        for e in ("g(3)", "g(3,[],[])", "g(3,D,null)", "g(3,['2027-07-01'],[9])", "g(3,'x',[9])"):     # sin el campo, vacio o mal
            self.assertEqual(js(e), [pub + [m] * 3, 21], e)

    def test_proximos_avisa_si_no_hay_riego_apuntado(self):
        P = "d.puntos[0].lluvia_semana=r(0);d.puntos[0].lluvia_pasada=r(0);const f=(h,mm,on)=>{const w=S.plan(d,R,p,Object.assign({},s,{dias:on.map(Boolean)}),{hoy:h,mm:mm,antes:r(0),lluvia:{}});return [w.proximos.nada,w.neta]},ON=[1,0,0,1,0,0,0],w=r(0);w[0]=2;"
        js = lambda e: self.js(f"(()=>{{{P}return {e}}})()")
        self.assertEqual(js("[0,1,3,6].map(h=>f(h,r(0),ON))"), [[False, 21], [True, 21], [True, 21], [True, 21]])       # el lunes aun no ha pasado ninguno; la cantidad no cambia
        self.assertFalse(js("f(4,w,ON)")[0])                            # con algo apuntado, no
        self.assertFalse(js("f(2,r(0),[0,0,0,1,0,0,0])")[0])            # el primer riego aun no toca
        self.assertFalse(js("(d.puntos[0].lluvia_semana=r(9),d.puntos[0].semana_hoy_tipo=Array(7).fill('est'),f(6,r(0),ON))")[0])       # si la lluvia caida lo cubre, no

    def test_adelantar_riego_en_fin_de_semana(self):
        P = "d.puntos[0].lluvia_semana=r(0);d.puntos[0].lluvia_pasada=r(0);const H7=(h,mm,o)=>Object.assign({hoy:h,mm:mm||r(0),antes:r(0),lluvia:{}},o),w=r(0);w[0]=21/.8;const z=Object.assign({},s,{sistema:'aspersion',q:50,a:10,b:10,ef:80}),f=(h,mm)=>S.plan(d,R,p,z,H7(h,mm));"
        x = self.js(f"(()=>{{{P}const a=f(6,w),v=w.slice();v[6]=a.proximos.cabe?a.proximos.cabe.mm:0;return [a.raw,a.proximos,f(6,v).proximos,f(4,w).proximos.cabe||null,f(6,v).perdido||null]}})()")
        raw, q, con = x[0], x[1], x[2]
        self.assertGreater(q["cabe"]["mm"], 0)
        self.assertLessEqual(q["cabe"]["mm"] * .8, raw + 1e-9)          # nunca mas de lo que cabe
        self.assertEqual(con["acaba"], q["cabe"]["acaba"])              # y si lo riega, dura lo que se le dijo
        self.assertIsNone(x[3])                                         # entre semana no se propone
        self.assertIsNone(x[4])

    def test_lluvia_que_se_espera(self):
        v = "{dias:[['2027-06-14',4,80],['2027-06-15',3,50],['2027-06-16',30,20],['2027-06-17',9,null],['2027-06-22',50,90]].map(q=>({f:q[0],mm:q[1],p:q[2]}))}"
        self.assertEqual(self.js(f"[require('./tiempo.js').espera({v},'2027-06-20'),require('./tiempo.js').espera({v},'2027-06-14')]"), [7, 0])       # solo dias probables, y nada si es poca

    def test_goteros(self):
        G = "const G=require('./goteros.js');"
        def js(x):
            return json.loads(subprocess.run([NODE, "-e", DATOS + G + f"console.log(JSON.stringify({x}))"], cwd=SITE, capture_output=True, text=True, check=True).stdout)
        # 12 goteros a 200 ml y 4 a 100 ml en 3 min: 4 y 2 L/h; media 3,5; uniformidad 2/3,5 = 57 %
        c = js("G.calcular({min:3,ml:[200,200,200,100,200,200,200,100,200,200,200,100,200,200,200,100]})")
        self.assertAlmostEqual(c["media"], 3.5)
        self.assertEqual((c["uniformidad"], c["clase"], c["peores"]), (57, "inaceptable", [3, 7, 11, 15]))
        self.assertEqual(js("G.calcular({min:1,ml:Array(16).fill(50)})")["uniformidad"], 100)
        self.assertEqual(js("[100,95,94,86,85,80,79,70,69,0].map(G.clase)"),
                         ["excelente"] * 2 + ["buena"] * 2 + ["aceptable"] * 2 + ["pobre"] * 2 + ["inaceptable"] * 2)
        # un gotero seco cuenta; sin agua en ninguno, o si falta alguno, no hay resultado
        self.assertEqual(js("G.calcular({min:1,ml:[0].concat(Array(15).fill(60))})")["secos"], 1)
        self.assertEqual(js("[G.calcular({min:1,ml:Array(16).fill(0)}),G.calcular({min:1,ml:Array(15).fill(60)}),G.calcular({min:1,ml:[null].concat(Array(15).fill(60))})]"), [None] * 3)
        self.assertEqual(js("['', 'x', '-3', '66,5', '0', '1e3', 1e9].map(G.ml)"), [None, None, None, 66.5, 0, None, None])
        # se guarda con el sector, tambien a medias, y no cambia la dosis
        rev = "{f:'2027-06-10',min:3,ml:Array(16).fill(100),q:4}"
        q = js("S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},s,{goteros:[%s,{f:'mal'}],mide:{min:7,ml:[5].concat(Array(15).fill(null))}})]}]})[0].sectores[0]" % rev)
        self.assertEqual((len(q["goteros"]), q["goteros"][0]["q"], q["mide"]["min"], q["mide"]["ml"][:2]), (1, 4, 3, [5, None]))
        self.assertTrue(js("JSON.stringify(S.plan(d,R,p,s))===JSON.stringify(S.plan(d,R,p,Object.assign({},s,{goteros:[%s]})))" % rev))
        # al unir dos sectores no se pierde ninguna revision
        self.assertEqual(js("S.unirSectores({id:'p',sectores:[]},Object.assign({},s,{id:'a',goteros:[%s]}),Object.assign({},s,{id:'b'}),[]).sectores.length" % rev), 0)
        self.assertEqual(js("(a=>S.unirSectores({id:'p',sectores:[a,Object.assign({},s,{id:'b'})]},a,Object.assign({},s,{id:'b'}),[]).sectores[0].goteros.length)(Object.assign({},s,{id:'a',goteros:[%s]}))" % rev), 1)

    def test_usar_el_caudal_medido(self):
        def js(x):
            return json.loads(subprocess.run([NODE, "-e", DATOS + f"const G=require('./goteros.js');console.log(JSON.stringify({x}))"], cwd=SITE, capture_output=True, text=True, check=True).stdout)
        self.assertEqual(js("[3.456,0.567,2,0.001].map(G.caudal)"), [3.5, .57, 2, .01])
        # 3,2 en vez de 4 L/h: 20 % menos de agua y 25 % mas de horas
        self.assertEqual(js("G.comparar(3.2,4)"), {"v": 3.2, "igual": False, "dif": -20, "horas": 25, "raro": False})
        self.assertTrue(js("G.comparar(4.04,4)")["igual"])
        self.assertEqual(js("[1.9,2,8,8.1].map(m=>G.comparar(m,4).raro)"), [True, False, False, True])
        # y es lo que hace plan(): 12,5 h con 4 L/h pasan a 15,6 h, con los mismos litros
        a, b = js("[4,3.2].map(q=>S.plan(d,R,p,Object.assign({},s,{q})))")
        self.assertAlmostEqual(b["minutosSemana"] / a["minutosSemana"], 1.25)
        self.assertAlmostEqual(a["litros"], b["litros"])

    def test_cuaderno(self):
        a = "{id:'a',tipo:'riego',fecha:'2027-06-14',p:'p1',s:'s0',parcela:'=X;1',cultivo:'citricos',sigpac:'7:1',min:150,mm:4}"
        self.assertEqual(self.js(f"Q.semana([{a}],'p1','s0',d.dias_semana)"), [4, 0, 0, 0, 0, 0, 0])
        self.assertEqual(self.js(f"Q.semana([{a}],'p1','s1',d.dias_semana)"), [0] * 7)
        malos = "{id:'b',tipo:'riego',fecha:'2027-02-30',min:1,mm:1},{id:'<i>',tipo:'nota',fecha:'2027-06-14'},{id:'c',tipo:'__proto__',fecha:'2027-06-14'},null"
        self.assertEqual([x["id"] for x in self.js(f"Q.limpiar({{apuntes:[{a},{malos}]}})")], ["a"])
        csv = self.js(f"Q.csv([{a}],['Fecha'],{{tipos:{{riego:'Riego'}},cultivos:{{citricos:'Cítricos'}}}})")
        self.assertIn("2027-06-14;Riego;\"'=X;1\";7:1;Cítricos;150;4;40;", csv)     # 4 mm = 40 m3/ha

    def test_tareas_y_cosechas(self):
        t = "{id:'t',tipo:'tarea',fecha:'2027-06-20',texto:'Podar',hecha:true}"
        c = "{id:'c',tipo:'cosecha',fecha:'2027-06-14',p:'p1',s:'s0',parcela:'X',cultivo:'patata',kg:12.5}"
        r = "{id:'r',tipo:'riego',fecha:'2027-06-14',p:'p1',s:'s0',min:60,mm:2}"
        l = self.js(f"Q.limpiar({{apuntes:[{t},{c},{r},{{id:'v',tipo:'tarea',fecha:'2027-06-20',texto:' '}}]}})")
        self.assertEqual([x["id"] for x in l], ["t", "c", "r"])      # una tarea sin texto no vale
        self.assertEqual((l[0]["hecha"], l[1]["kg"]), (True, 12.5))
        # lo de siempre sigue en su clave; lo nuevo, en otra: una version antigua en cache no lo borra
        self.assertEqual(self.js(f"Q.repartir([{t},{c},{r}]).map(x=>x.map(a=>a.id))"), [["r"], ["t", "c"]])
        # no cuentan como agua
        self.assertEqual(self.js(f"[Q.semana([{t},{c}],'p1','s0',d.dias_semana),Q.anual([{t},{c}],'p1','2027',()=>1)]"), [[0] * 7, []])
        csv = self.js(f"Q.csv(Q.limpiar({{apuntes:[{t},{c}]}}),['Fecha'],{{tipos:{{hecha:'Tarea hecha',cosecha:'Cosecha'}},cultivos:{{}}}})").split("\r\n")
        self.assertTrue(csv[1].startswith("2027-06-14;Cosecha;X;") and csv[1].endswith(";12,5"))
        self.assertTrue(csv[2].startswith("2027-06-20;Tarea hecha;") and csv[2].endswith(";Podar;"))

    def test_nota_y_foto_de_una_tarea(self):
        t = "{id:'t',tipo:'tarea',fecha:'2027-06-20',texto:'Podar',hecha:true,nota:'Fila 3',cierre:'Hecho',foto:'f1',fotoc:'<x>'}"
        a = self.js(f"Q.limpiar({{apuntes:[{t}]}})")
        self.assertEqual((a[0]["nota"], a[0]["cierre"], a[0]["foto"]), ("Fila 3", "Hecho", "f1"))
        self.assertNotIn("fotoc", a[0])      # un identificador raro no pasa: acaba en el HTML
        self.assertEqual(self.js("Q.limpiar({apuntes:[{id:'n',tipo:'nota',fecha:'2027-06-20',texto:'x',foto:'f1'}]})[0].foto||''"), "")
        self.assertIn(";Podar · Fila 3 · Hecho;", self.js(f"Q.csv(Q.limpiar({{apuntes:[{t}]}}),['F'],{{tipos:{{}},cultivos:{{}}}})"))
        self.assertEqual(self.js("F.de([{foto:'a'},{fotoc:'b'},{},{foto:'c',fotoc:'d'}])"), ["a", "b", "c", "d"])

    def test_fotos_de_una_copia(self):
        b = "'data:image/jpeg;base64,/9j/AA=='"
        self.assertEqual(self.js(f"Object.keys(F.limpiar({{a1:{b},'A-':{b},b:'data:image/svg+xml;base64,AA==',c:'https://x.es/a.jpg',d:{b}+'\"onerror=',e:5}}))"), ["a1"])
        self.assertEqual(self.js("[F.limpiar(null),F.limpiar(undefined)]"), [{}, {}])
        self.assertEqual(self.js("[F.medidas(4000,3000),F.medidas(3000,4000),F.medidas(800,600)]"), [[1280, 960], [960, 1280], [800, 600]])

    def test_tareas_pendientes(self):
        l = "[{id:'a',tipo:'tarea',fecha:'2027-06-20'},{id:'b',tipo:'tarea',fecha:'2027-06-10'},{id:'c',tipo:'tarea',fecha:'2027-06-01',hecha:true},{id:'n',tipo:'nota',fecha:'2027-06-02'}]"
        self.assertEqual(self.js(f"[Q.pendientes({l}),Q.pendientes({l},{{c:1}})].map(x=>x.map(a=>a.id))"), [["b", "a"], ["c", "b", "a"]])

    def test_mes_y_numeros(self):
        a, b, c = self.js("['2026-06','2026-02','2028-02'].map(x=>{const m=Q.mes(x);return [m.hueco,m.dias.length,m.dias[0]]})")
        self.assertEqual((a, b, c), ([0, 30, "2026-06-01"], [6, 28, "2026-02-01"], [1, 29, "2028-02-01"]))      # lunes, domingo, martes
        self.assertEqual(self.js("[Q.otroMes('2026-12',1),Q.otroMes('2026-01',-1)]"), ["2027-01", "2025-12"])
        self.assertEqual(self.js("['12,5','12.5','1.200','1.200,5','40',' 7 ','x','-3','3 kg'].map(Q.numero)"), [12.5, 12.5, 1200, 1200.5, 40, 7, None, None, None])

    def test_tarea_al_calendario(self):
        x = self.js("Q.ics({id:'t1',fecha:'2026-12-31',texto:'Podar; mirar, bien\\n'+'ñ'.repeat(80)},'Camp · Patata',new Date('2026-12-28T10:00:00Z'))")
        self.assertIn("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n", x)
        self.assertIn("DTSTAMP:20261228T100000Z", x)
        self.assertTrue(all(len(l.encode()) <= 75 for l in x.split("\r\n")))
        self.assertIn("SUMMARY:Podar\\; mirar\\, bien\\n" + "ñ" * 80, x.replace("\r\n ", ""))

    def test_fechas_de_la_zona_en_el_cuaderno(self):
        s = "{id:'s0',cultivo:'patata',inicio:'2026-02-17',fase:'calendario',antes:[{cultivo:'lechuga',inicio:'2025-10-01',fin:'2026-01-10'}]}"
        h = lambda x, hoy="2026-06-17": [(a["tipo"], a["fecha"], a["cultivo"]) for a in self.js(f"S.hitos({{id:'p',nombre:'X',sectores:[Object.assign({s},{x})]}},'{hoy}')")]
        antes = [("siembra", "2025-10-01", "lechuga"), ("acaba", "2026-01-10", "lechuga"), ("siembra", "2026-02-17", "patata")]
        self.assertEqual(h("{}"), antes + [("fin", "2026-06-27", "patata")])
        self.assertEqual(h("{}", "2026-07-20"), antes)      # pasada la fecha de tabla ya no se ensena
        self.assertEqual(h("{cosecha:'2026-06-10',fin:'2026-06-15'}"), antes + [("empieza", "2026-06-10", "patata"), ("acaba", "2026-06-15", "patata")])
        self.assertEqual(h("{cultivo:'olivo',antes:[]}"), [])


    # ---------------------------------------------------- informe de campania
    INF = ("const ap=(o)=>({p:'a',s:'x',parcela:'Pla',sigpac:'7:1',cultivo:'olivo',min:60,mm:5,texto:'',...o}), w=(l,mm,o)=>({p:'a',s:'x',l,c:'olivo',mm,...o});"
           "const f=(apuntes,semanas,o)=>IN.calcular({apuntes,semanas,hitos:[],de:'2026-01-01',a:'2026-12-31',lunes:'2026-06-15',m2:()=>2000,...o});")

    def inf(self, expr):
        return self.js("(()=>{" + self.INF + "return " + expr + "})()")

    def test_informe_compara_semanas_acabadas(self):
        # riegos del 1 al 7 y del 8 al 14 de junio; el del 15 es de esta semana: suma en el agua, no en la comparacion
        r = self.inf("f([ap({tipo:'riego',fecha:'2026-06-01'}),ap({tipo:'riego',fecha:'2026-06-07'}),ap({tipo:'riego',fecha:'2026-06-08'}),ap({tipo:'riego',fecha:'2026-06-15'})],"
                     "[w('2026-06-01',12),w('2026-06-08',8),w('2026-06-15',9)])")
        c = r[0]["cultivos"][0]
        self.assertEqual((c["n"], c["min"], c["mm"], c["m3"]), (4, 240, 20, 40))
        self.assertEqual([(x["l"], x["rec"], x["reg"]) for x in c["semanas"]], [("2026-06-01", 12, 10), ("2026-06-08", 8, 5)])
        self.assertEqual((c["rec"], c["reg"]), (20, 15))

    def test_informe_periodo_y_otro_cultivo(self):
        # una semana a medias en el periodo no se compara; el cultivo anterior de la misma zona va aparte
        r = self.inf("f([ap({tipo:'riego',fecha:'2026-06-03'}),ap({tipo:'riego',fecha:'2026-05-01',cultivo:'patata'}),ap({tipo:'riego',fecha:'2025-12-31'})],"
                     "[w('2026-06-01',12),w('2026-05-25',7)],{de:'2026-04-01',a:'2026-06-05',m2:()=>0})")
        self.assertEqual([(c["cultivo"], c["n"], c["m3"], len(c["semanas"])) for c in r[0]["cultivos"]], [("patata", 1, None, 0), ("olivo", 1, None, 1)])

    def test_informe_lo_demas(self):
        r = self.inf("f([ap({tipo:'cosecha',fecha:'2026-02-01',kg:800}),ap({tipo:'cosecha',fecha:'2026-02-09',kg:200}),ap({tipo:'lluvia',fecha:'2026-02-02',mm:4,s:''}),ap({tipo:'abono',fecha:'2026-02-03'}),"
                     "ap({tipo:'tarea',fecha:'2026-02-03',hecha:true}),ap({tipo:'tarea',fecha:'2026-02-04',hecha:false}),ap({tipo:'nota',fecha:'2026-02-05',litros:500})],[],{hitos:[ap({tipo:'siembra',fecha:'2026-01-10'})]})")[0]
        self.assertEqual((r["cultivos"][0]["kg"], r["cultivos"][0]["cosechas"], r["cultivos"][0]["siembra"]), (1000, 2, "2026-01-10"))
        self.assertEqual((r["lluvia"], len(r["abonos"]), len(r["tareas"]), len(r["notas"])), ({"mm": 4, "n": 1}, 1, 1, 1))
        self.assertEqual(r["manguera"], 500)
        self.assertEqual(self.inf("f([],[])"), [])

    def test_recomendacion_guardada(self):
        r = self.inf("(()=>{const a=IN.anotar([],[w('2026-06-08',8)],'2026-06-08T08:00Z','60'),b=IN.anotar(a,[w('2026-06-08',8)],'2026-06-09T08:00Z','61'),c=IN.anotar(a,[w('2026-06-08',6),w('2026-06-01',3)],'2026-06-09T08:00Z','61');return [a===b,c]})()")
        self.assertTrue(r[0])                                             # si no cambia, no se vuelve a escribir
        self.assertEqual([(x["l"], x["mm"]) for x in r[1]], [("2026-06-01", 3), ("2026-06-08", 6)])
        self.assertEqual(self.inf("IN.limpiar({semanas:[w('2026-06-08',8),w('2026-13-08',8),w('2026-06-08',-1),w('2026-06-08',2,{p:'<b>'}),null]})"),
                         [{"p": "a", "s": "x", "l": "2026-06-08", "c": "olivo", "mm": 8}])
        self.assertEqual(self.inf("IN.limpiar(null)"), [])
        # al unir la zona v en x, sus semanas pasan a x salvo las que x ya tiene
        self.assertEqual(self.inf("IN.unir([w('2026-06-01',3,{s:'v'}),w('2026-06-08',4,{s:'v'}),w('2026-06-08',8)],'a','v','x').map(q=>q.s+q.l+q.mm)"), ["x2026-06-013", "x2026-06-088"])

    def test_cada_recomendacion_con_su_hora_y_version(self):
        # una version nueva o un dato cambiado aniaden; lo ya recomendado no se toca
        pasos = ("[[w('2026-06-08',12),'08T07:00Z','60'],[w('2026-06-08',12),'09T07:00Z','61'],[w('2026-06-08',8),'10T07:00Z','61'],[w('2026-06-08',9),'10T07:04Z','61'],[w('2026-06-08',7),'10T07:05Z','62'],[w('2026-06-15',5),'15T07:00Z','62']]")
        r = self.inf(f"{pasos}.reduce((l,x)=>IN.anotar(l,[x[0]],'2026-06-'+x[1],x[2]),[])")
        self.assertEqual(r[0]["h"], [["2026-06-08T07:00Z", "60", 12], ["2026-06-10T07:04Z", "61", 9], ["2026-06-10T07:05Z", "62", 7]])
        self.assertEqual((r[0]["mm"], r[1]["h"]), (7, [["2026-06-15T07:00Z", "62", 5]]))
        self.assertEqual(self.inf(f"IN.limpiar({{semanas:{json.dumps(r)}}})"), r)      # se guarda y se lee igual
        # lo guardado por versiones anteriores no llevaba hora: no se inventa
        self.assertEqual(self.inf("[8,6].map(n=>IN.anotar([w('2026-06-08',8)],[w('2026-06-08',n)],'2026-06-09T07:00Z','62')[0].h)"),
                         [[["2026-06-09T07:00Z", "62", 8]], [["", "", 8], ["2026-06-09T07:00Z", "62", 6]]])
        # si se cambia el cultivo, lo anterior se queda con el suyo y el informe no lo mezcla
        otro = "IN.anotar(IN.anotar([],[w('2026-06-08',8)],'2026-06-08T07:00Z','62'),[w('2026-06-08',3,{c:'patata'})],'2026-06-08T07:02Z','62')"
        self.assertEqual(self.inf(otro)[0]["h"], [["2026-06-08T07:00Z", "62", 8, "olivo"], ["2026-06-08T07:02Z", "62", 3]])
        self.assertEqual(self.inf(f"f([],{otro})")[0]["cultivos"][0]["semanas"], [{"l": "2026-06-08", "rec": 3, "reg": 0, "h": [["2026-06-08T07:02Z", "62", 3]]}])
        # con muchos cambios quedan la primera y las ultimas
        r = self.inf("Array.from({length:40},(_,i)=>i).reduce((l,i)=>IN.anotar(l,[w('2026-06-08',i)],new Date(Date.UTC(2026,5,8,i)).toISOString().slice(0,16)+'Z','62'),[])[0].h.map(x=>x[2])")
        self.assertEqual((len(r), r[0], r[1], r[-1]), (24, 0, 17, 39))
        # entradas rotas de una copia: fuera, sin perder la semana
        self.assertEqual(self.inf("IN.limpiar({semanas:[w('2026-06-08',8,{h:[['x','62',1],['2026-06-08T07:00Z','<b>',1],['2026-06-08T07:00Z','62',-1],null]})]})"), [{"p": "a", "s": "x", "l": "2026-06-08", "c": "olivo", "mm": 8}])

    def test_recuperar_copia_junta_las_recomendaciones(self):
        a = "w('2026-06-08',6,{h:[['2026-06-08T07:00Z','61',12],['2026-06-10T07:00Z','62',6]]})"
        b = "w('2026-06-08',9,{h:[['2026-06-08T07:00Z','61',12],['2026-06-09T07:00Z','61',9]]})"
        junto = [["2026-06-08T07:00Z", "61", 12], ["2026-06-09T07:00Z", "61", 9], ["2026-06-10T07:00Z", "62", 6]]
        for x, y in ((a, b), (b, a)):                                    # una copia vieja no pisa lo mas nuevo
            r = self.inf(f"IN.juntar([{x}],[{y}])[0]")
            self.assertEqual((r["mm"], r["h"]), (6, junto))
        self.assertEqual(self.inf(f"IN.juntar([{a}],[w('2026-06-08',12),w('2026-06-01',3)]).map(x=>x.mm)"), [3, 6])
        self.assertEqual(self.inf("IN.juntar([w('2026-06-08',8)],[w('2026-06-08',5)]).map(x=>x.mm)"), [5])


@unittest.skipUnless(NODE, "sin node")
class ModoTecnico(unittest.TestCase):      # fichas.js solo ensena: los numeros son los de cultivos.js y S.plan()
    js = Calculo.js

    def fi(self, expr):
        return self.js("((FI,T)=>" + expr + ")(require('./fichas.js'),require('./textos.js'))")

    def test_los_58_cultivos_tienen_ficha(self):
        fichas = self.fi("Object.keys(S.PARTIDA).map(FI.ficha)")
        self.assertEqual(len(fichas), 58)
        self.assertIsNone(self.fi("FI.ficha('constructor')"))
        fuentes = self.fi("FI.FUENTES")
        for f in fichas:
            k = f["clave"]
            self.assertEqual(sum(x in f for x in ("mes", "fases", "todo")), 1, k)
            self.assertTrue(f["fuentes"], k)
            self.assertEqual([x for x in f["fuentes"] if not fuentes[x].startswith("https://")], [], k)
            self.assertEqual(len(set(f["fuentes"])), len(f["fuentes"]), k)
            etiquetas = [f["kc"]["et"], f["raiz"]["et"], f["p"]["et"]] + [f[x]["et"] for x in ("fila", "copa") if x in f]
            self.assertLessEqual(set(etiquetas), set("rges"), k)
            # una raiz con fuente da su tramo; una prestada dice de quien es y va como supuesta
            self.assertEqual(f["raiz"]["et"] == "s", bool(f["raiz"]["de"]), k)
            self.assertTrue(f["raiz"]["de"] or f["raiz"]["max"] > f["raiz"]["v"], k)

    def test_las_prestadas_son_las_que_dicen(self):
        self.assertTrue(self.fi("['granado','caqui','higuera'].every(k=>C.de(k).Zr_m===C.de('frutal_hueso').Zr_m&&C.de(k).p===C.de('frutal_hueso').p)"))
        self.assertTrue(self.fi("C.de('algarrobo').Zr_m===C.de('olivo').Zr_m&&C.de('algarrobo').p===C.de('olivo').p"))
        # todo lo que cultivos.js dice que no es de la FAO-56 lleva otra fuente, y al reves. El ajo solo tiene prestadas las fases
        self.assertEqual(self.fi("Object.keys(S.PARTIDA).filter(k=>(FI.ficha(k).fuentes[0]!=='fao')!==(!!C.FUENTE[k]&&k!=='ajo'))"), [])
        self.assertEqual(self.fi("[FI.ficha('ajo').kc.et,FI.ficha('ajo').fila.et]"), ["g", "s"])

    def test_textos_de_las_fichas(self):
        for lang in ("es", "ca"):
            self.assertEqual(self.fi("Object.keys(FI.FUENTES).filter(k=>!T.%s.fi_fuente[k])" % lang), [])
            self.assertEqual(self.fi("Object.keys(S.PARTIDA).map(FI.ficha).reduce((l,f)=>l.concat(f.ojo.map(x=>'oj_'+x),f.raiz.de?'fi_de_'+f.raiz.de:[],f.copa?'fi_c_'+f.copa.m:[],FI.kcDe({cultivo:f.clave}).x),FI.ETIQUETAS.flatMap(k=>['et_'+k,'et_ay_'+k])).filter(k=>!T.%s[k])" % lang), [])
            self.assertEqual(self.fi("Object.keys(S.PARTIDA).map(FI.ficha).filter(f=>f.fila&&f.fila.z&&!T.%s.fi_clima[f.fila.z]).length" % lang), 0)

    def test_la_cuenta_que_se_ensena_cuadra(self):
        # con lluvia que no cabe, riego apuntado, recorte, suelo limitado y cada sistema: lo que se ve suma lo que pide la app
        r = self.fi("""(()=>{const mal=[];let n=0;
          const d2=JSON.parse(JSON.stringify(d));d2.puntos[0].lluvia_semana=[60,0.5,null,null,null,null,null];
          Object.keys(S.PARTIDA).forEach(k=>[d,d2].forEach(D=>[{},{prof:30,ef:80},{rdc:'libre',epocas:[['06-01','06-30',40]]}].forEach(e=>[[0,0,0,0,0,0,0],[6,0,0,0,0,0,0]].forEach(mm=>{
            const z=Object.assign({},S.PARTIDA[k],{cultivo:k,secano:false,suelo:'franco_arenoso',inicio:C.ANUALES[k]?'2027-05-01':'',dias:[true,false,true,false,true,false,false]},e);
            const h={hoy:2,mm,lluvia:{}},antes=JSON.stringify(S.plan(D,R,p,z,h)),x=JSON.parse(antes);if(x.etc===undefined)return;n++;
            const l=FI.dias(x,D,S.lluviaDatos(D,R,p)),q=FI.pasos(x,z),v=Object.fromEntries(q.filas.map(f=>[f[0],f[1]])),ok=(a,b,t)=>{if(Math.abs(a-b)>1e-6)mal.push([k,t,a,b])};
            FI.parametros(x,z,'2027-06-16',D.suelos).forEach(f=>{if(typeof f.v!=='number'&&f.k!=='copa')mal.push([k,f.k,f.v])});
            let u=x.sobrante;l.forEach(y=>{u+=y.cuenta-y.pierde+y.riego-y.gasta;ok(u,y.queda,'queda')});
            ok(l.reduce((t,y)=>t+y.et0*y.kc,0),v.etc,'etc');ok(v.etc-v.aprovecha,v.neto,'neto');ok(v.neto/x.eficiencia,v.bruto,'bruto');
            if(q.n)ok(Math.abs((v.falta===undefined?v.bruto:v.falta)/q.n/q.mmh*60-q.minutos)<=(q.minutos<30?1:2.6)||x.tanda.n>1?0:1,0,'horas');
            if(JSON.stringify(S.plan(D,R,p,z,h))!==antes)mal.push([k,'cambia el plan']);
          }))));return [mal.slice(0,5),n]})()""")
        self.assertEqual(r[0], [])
        self.assertGreater(r[1], 500)

    def test_etiquetas_de_la_zona(self):
        def et(extra, k):
            return self.fi("(z=>FI.parametros(S.plan(d,R,p,z),z,'2027-06-16',d.suelos).filter(f=>f.k==='%s').map(f=>[f.et,f.v])[0]||null)(Object.assign({},s,%s))" % (k, extra))
        self.assertEqual(et("{suelo:''}", "suelo"), ["s", 130])                         # sin elegir: supuesto
        self.assertEqual(et("{suelo:'franco_arenoso'}", "suelo"), ["g", 130])
        self.assertEqual(et("{ef:80}", "ef"), ["t", 80])
        self.assertEqual(et("{}", "ef")[0], "g")
        self.assertEqual(et("{prof:40}", "raiz"), ["t", 0.4])
        self.assertEqual(et("{prof:200}", "raiz")[0], "g")                              # la roca queda por debajo: manda la raiz
        self.assertEqual(et("{kc:%s}" % ([0.6] * 12), "kc"), ["t", 0.6])
        self.assertIsNone(et("{kc:%s}" % ([0.6] * 12), "copa"))                          # con Kc propio la copa no cuenta
        self.assertEqual(et("{cultivo:'olivo'}", "kc")[0], "r")
        self.assertEqual(et("{cultivo:'vina'}", "copa"), ["g", None])

    def test_marco_y_caudal_de_partida_no_son_del_usuario(self):
        # recien elegido el cultivo o el sistema, nadie ha puesto el marco ni el caudal: van como supuesto
        self.assertEqual(self.fi("""Object.keys(S.PARTIDA).filter(k=>{const z=Object.assign(S.sectorNuevo(k),{inicio:C.ANUALES[k]?'2027-05-01':''}),x=S.plan(d,R,p,z);
          if(x.etc===undefined)return false;const f=FI.parametros(x,z,'2027-06-16',d.suelos).find(q=>q.k==='mmh');return f.et!=='s'||f.f!=='fi_inst_no'})"""), [])
        def et(extra):
            return self.fi("(z=>FI.parametros(S.plan(d,R,p,z),z,'2027-06-16',d.suelos).find(q=>q.k==='mmh').et)(Object.assign(S.sectorNuevo('olivo'),%s))" % extra)
        self.assertEqual([et("{q:3}"), et("{a:6.5}"), et("{sistema:'superficie',sup:1000,q:20}"), et("{sistema:'superficie',sup:800,q:20}")], ["t", "t", "s", "t"])

    def test_recorte_dia_a_dia_y_raices_del_lunes(self):
        # el recorte que acaba antes de hoy o empieza despues tambien se ve, en su dia
        def dias(epocas, hoy):
            return self.fi("(z=>{const x=S.plan(d,R,p,z,{hoy:%d,mm:[0,0,0,0,0,0,0],lluvia:{}});return [FI.dias(x,d,{},z).map(q=>Math.round(q.parte*100)),FI.parametros(x,z,d.dias_semana[%d],d.suelos).some(q=>q.k==='parte')]})(Object.assign({},s,{rdc:'libre',epocas:%s}))" % (hoy, hoy, epocas))
        self.assertEqual(dias("[['06-14','06-16',40]]", 3), [[60, 60, 60, 100, 100, 100, 100], False])
        self.assertEqual(dias("[['06-18','06-30',40]]", 3), [[100, 100, 100, 100, 60, 60, 60], False])
        self.assertEqual(dias("[['06-01','06-30',0]]", 3)[0], [100] * 7)
        nombres = "(z=>FI.parametros(S.plan(d,R,p,z),z,'2027-06-16',d.suelos).map(q=>q.n).filter(n=>/^(raiz|facil)/.test(n)))"
        self.assertEqual(self.fi(nombres + "(Object.assign(S.sectorNuevo('tomate_verano'),{inicio:'2027-05-01'}))"), ["raiz_l", "facil_l"])
        self.assertEqual(self.fi(nombres + "(s)"), ["raiz", "facil"])

    def test_lo_regado_se_ve_aunque_ya_no_toque(self):
        # la lluvia deja la dosis en cero: S.plan() no da lo regado, pero los pasos si. En mm brutos, como se apunta
        r = self.fi("""(()=>{const D=JSON.parse(JSON.stringify(d));D.puntos[0].lluvia_semana=[0,0,90,90,90,90,90];D.puntos[0].semana_hoy_tipo=Array(7).fill('est');
          const x=S.plan(D,R,p,s,{hoy:6,mm:[10,0,0,0,0,0,0],lluvia:{}});return [x.estado,FI.pasos(x,s).filas.filter(f=>f[0]==='regado'||f[0]==='falta').map(f=>[f[0],Math.round(f[1]*1e6)/1e6])]})()""")
        self.assertEqual(r, ["nada", [["regado", 10], ["falta", 0]]])

    def test_csv_para_excel(self):
        self.assertEqual(self.fi("FI.csv([['=1+1','a;b',1.23456,null],[],['x\"y']])"), "\ufeff'=1+1;\"a;b\";1,235;\r\n\r\n\"x\"\"y\"\r\n")

    def test_apagado_de_partida_y_sin_tocar_el_calculo(self):
        ui = (SITE / "app.js").read_text(encoding="utf-8")
        self.assertIn('tecnico = leer(CLAVE_TECNICO) === "1"', ui)
        self.assertIn('if (tecnico) l.push(celda("tecnico"', ui)
        for f in ("balance.js", "sectores.js", "cultivos.js"):      # el calculo no sabe que existe
            self.assertNotIn("Fichas", (SITE / f).read_text(encoding="utf-8"))


class RepolloYCesped(unittest.TestCase):      # decisiones de Josep, 2-1-2027
    js = Calculo.js

    def test_repollo_aparte(self):
        self.assertEqual(self.js("[C.de('repollo').Zr_m,C.de('repollo').p,C.de('repollo').fases_dias,C.de('col').Zr_m]"), [0.5, 0.45, [40, 60, 50, 15], 0.4])
        dias = "C.conEpoca('repollo',C.de('repollo'),'2027-%s-10').fases_dias.reduce((a,b)=>a+b)"
        self.assertEqual(self.js("[" + ",".join(dias % m for m in ("02", "04", "09", "10", "11")) + "]"), [165, 165, 165, 195, 195])
        self.assertEqual(self.js("[154,160,172,173,174].map(k=>C.DECLARADO[k])"), ["col", "col", "repollo", "repollo", "repollo"])

    def test_cesped_con_la_norma_s623(self):
        self.assertEqual(self.js("['cesped','cesped_frio'].map(k=>S.plan(d,R,p,S.sectorNuevo(k)).etc).map(v=>Math.round(v/42*1e6)/1e6)"), [0.6, 0.8])
        self.assertEqual(self.js("C.ESTUDIADOS.cesped.Kc_mid"), 0.85)      # el del estudio 05 no se toca


class Criterio(unittest.TestCase):      # «Mi criterio tecnico» (s.cri): lo unico del modo tecnico que cambia la dosis
    js = Calculo.js
    TOM = "Object.assign(S.sectorNuevo('tomate_verano'),{inicio:'2027-04-20',suelo:'franco_arenoso'})"
    H = "{hoy:2,mm:[0,0,0,0,0,0,0],lluvia:{}}"

    def test_sin_valores_no_cambia_nada(self):
        # una lista vacia, una entrada que no vale o una vuelta a los de la app dan la misma cuenta que no tenerlo, en todos los cultivos
        r = self.js("""Object.keys(S.PARTIDA).filter(k=>{const z=Object.assign(S.sectorNuevo(k),{inicio:C.ANUALES[k]?'2027-05-01':'',suelo:'franco_arenoso'}),a=JSON.stringify(S.plan(d,R,p,z,%s));
          return [[],[{f:'2027-06-01',m:'x'}],[{f:'2027-05-01',m:'x',taw:60},{f:'2027-06-01',m:''}]].some(cri=>JSON.stringify(S.plan(d,R,p,Object.assign({},z,{cri}),%s))!==a)})""" % (self.H, self.H))
        self.assertEqual(r, [])

    def test_kc_desde_el_dia_que_se_pone(self):
        # puesto el miercoles 16: lunes y martes siguen con el de la app
        def kc(cri, extra="{}"):
            return self.js("(z=>S.plan(d,R,p,z,%s).diario.map(q=>Math.round(q.gasta/6*100)/100))(Object.assign(%s,{cri:%s},%s))" % (self.H, self.TOM, cri, extra))
        app = kc("[]", "{fase:'media'}")
        self.assertEqual(len(set(app)), 1)
        self.assertEqual(kc("[{f:'2027-06-16',m:'x',kc:[null,0.8,null]}]", "{fase:'media'}"), app[:2] + [0.8] * 5)
        # solo el final: en pleno desarrollo no cambia
        self.assertEqual(kc("[{f:'2027-06-16',m:'x',kc:[null,null,0.3]}]", "{fase:'media'}"), app)
        # con el calendario, el desarrollo va del inicial al de pleno; y quitado el viernes, vuelve el de la app
        a, b = kc("[]"), kc("[{f:'2027-06-16',m:'x',kc:[null,0.5,null]},{f:'2027-06-18',m:''}]")
        self.assertEqual([x == y for x, y in zip(a, b)], [True, True, False, False, True, True, True])

    def test_suelo_raiz_y_p(self):
        def plan(cri, lluvia="[60,0]", z="s"):
            return self.js("(z=>{const D=JSON.parse(JSON.stringify(d));D.puntos[0].lluvia_pasada=[0,0,0,0,0].concat(%s);const x=S.plan(D,R,p,z,%s);return [x.raw,x.bruta]})(Object.assign({},%s,{cri:%s}))" % (lluvia, self.H, z, cri))
        base, c = plan("[]"), "[{f:'2027-06-16',m:'x',%s}]"
        zr, pe = self.js("[C.de('citricos').Zr_m,C.de('citricos').p]")
        self.assertAlmostEqual(plan(c % "taw:60")[0], zr * pe * 60)
        self.assertAlmostEqual(plan(c % "zr:0.5")[0], 0.5 * pe * 130)
        self.assertAlmostEqual(plan(c % "p:0.3")[0], zr * 0.3 * 130)
        # puesto hoy, cuenta tambien para la lluvia de la semana pasada: si cabe menos, toca mas
        self.assertGreater(plan(c % "taw:25")[1], base[1] + 1)
        # sin lluvia no cambia la cantidad
        self.assertAlmostEqual(plan(c % "taw:60", "[0,0]")[1], plan("[]", "[0,0]")[1])
        # la roca manda si esta mas arriba
        self.assertAlmostEqual(plan(c % "zr:1.5", z="Object.assign({},s,{prof:40})")[0], 0.4 * pe * 130)
        # en los anuales la raiz crece hasta la que se pone
        self.assertGreater(plan("[]", z=self.TOM)[0], plan(c % "zr:0.3", z=self.TOM)[0])

    def test_guardar_y_leer(self):
        g = "S.limpiar({parcelas:[{id:'a',lat:39.6,lon:2.9,sectores:[Object.assign({},%s,{cri:%s})]}]})[0].sectores[0].cri||null"
        self.assertEqual(self.js(g % (self.TOM, "[{f:'2027-06-16',m:' sonda ',kc:[0.5,9,null],taw:80,zr:99,p:0.4,otro:1},{f:'mal',taw:60}]")), [{"f": "2027-06-16", "m": "sonda", "kc": [0.5, None, None], "taw": 80, "p": 0.4}])
        self.assertEqual(self.js(g % ("s", "[{f:'2027-06-16',m:'x',kc:[0.5,0.6,0.7],zr:0.8}]")), [{"f": "2027-06-16", "m": "x", "zr": 0.8}])      # el Kc de tres fases, solo en anuales
        for malo in ("'x'", "[null]", "[{f:'2027-06-16',m:'x'}]", "{}"):
            self.assertIsNone(self.js(g % ("s", malo)))
        # dos cambios el mismo dia son uno; lo anterior se queda, y cada valor sabe desde cuando va
        h = "(z=>{z.cri=S.conCri(z,{f:'2027-06-01',m:'analisis',taw:80});z.cri=S.conCri(z,{f:'2027-06-16',m:'mal',taw:80,p:0.9});z.cri=S.conCri(z,{f:'2027-06-16',m:'hoja',taw:80,p:0.4});return %s})(Object.assign({},s))"
        self.assertEqual(self.js(h % "[z.cri.length,S.criDesde(z,'taw').m,S.criDesde(z,'p').m,S.criDesde(z,'zr')]"), [2, "analisis", "hoja", None])
        # al cambiar de cultivo solo queda el agua del suelo
        self.assertEqual(self.js(h % "S.criSuelo(z,'olivo')"), [{"f": "2027-06-01", "m": "analisis", "taw": 80}, {"f": "2027-06-16", "m": "hoja", "taw": 80}])
        self.assertEqual(self.js(h % "S.criSuelo({cri:[{f:'2027-06-01',m:'x',zr:1}]},'olivo')"), [])

    def test_lo_ya_recomendado_no_cambia(self):
        r = self.js("(()=>{const a=IN.anotar([],[{p:'a',s:'b',l:'2027-06-14',c:'citricos',mm:20}],'2027-06-14T08:00Z','67'),b=IN.anotar(a,[{p:'a',s:'b',l:'2027-06-14',c:'citricos',mm:26}],'2027-06-16T08:00Z','67');return b[0].h})()")
        self.assertEqual(r, [["2027-06-14T08:00Z", "67", 20], ["2027-06-16T08:00Z", "67", 26]])

    def test_datos_tecnicos_lo_dicen(self):
        def pa(cri, z="s"):
            return {q["k"]: q for q in self.js("(z=>require('./fichas.js').parametros(S.plan(d,R,p,z),z,'2027-06-16',d.suelos))(Object.assign({},%s,{cri:%s}))" % (z, cri))}
        q = pa("[{f:'2027-06-10',m:'calicata',taw:60,p:0.4}]")
        self.assertEqual([q["suelo"][k] for k in ("v", "et", "f", "app")], [60, "t", "fi_cri", 130])
        self.assertEqual(q["suelo"]["desde"]["m"], "calicata")
        self.assertEqual([q["p"]["v"], q["p"]["et"], q["raiz"]["et"]], [0.4, "t", "g"])
        self.assertAlmostEqual(q["raiz"]["v"], self.js("C.de('citricos').Zr_m"))
        # un Kc propio de otra fase no es el de hoy
        z = self.TOM[:-2] + ",fase:'media'})"
        self.assertEqual(pa("[{f:'2027-06-10',m:'x',kc:[null,null,0.3]}]", z)["kc"]["et"], "g")
        self.assertEqual([pa("[{f:'2027-06-10',m:'x',kc:[null,0.8,null]}]", z)["kc"][k] for k in ("v", "et")], [0.8, "t"])


class Pagina(unittest.TestCase):
    def setUp(self):
        self.ui = (SITE / "app.js").read_text(encoding="utf-8")
        self.tx = (SITE / "textos.js").read_text(encoding="utf-8")
        self.idx = (SITE / "index.html").read_text(encoding="utf-8")

    @unittest.skipUnless(NODE, "sin node")
    def test_claves_es_ca_iguales(self):
        codigo = ("const T=require('./textos.js');const c=(o,p='')=>Object.keys(o).flatMap(k=>o[k]&&typeof o[k]==='object'?"
                  "[p+k,...c(o[k],p+k+'.')]:[p+k+':'+(String(o[k]).match(/\\{\\w+\\}/g)||[]).sort()]);console.log(JSON.stringify([c(T.es),c(T.ca)]))")
        es, ca = json.loads(subprocess.run([NODE, "-e", codigo], cwd=SITE, capture_output=True, text=True, check=True).stdout)
        self.assertEqual(sorted(es), sorted(ca))

    def test_textos_usados_existen(self):
        claves = set(re.findall(r"\b(\w+):", self.tx))
        self.assertEqual({k for k in re.findall(r'\bt\("(\w+)"[,)]', self.ui) if k not in claves}, set())

    @unittest.skipUnless(NODE, "sin node")
    def test_celdas_de_la_parcela(self):      # cada celda tiene su nombre en los dos idiomas, y su dibujo
        celdas = set(re.findall(r'\.push\(celda\("(\w+)"', self.ui))
        self.assertEqual(celdas, {"cultivo", "inst", "kc", "recorte", "suelo", "epoca", "lluvia", "agua", "arboles", "otro", "tecnico", "criterio"})
        dibujos = self.ui.split("var DIBUJO = {")[1].split("};")[0]
        self.assertEqual(set(re.findall(r'(\w+): "M', dibujos)), celdas)
        codigo = "const T=require('./textos.js');console.log(JSON.stringify([Object.keys(T.es),Object.keys(T.ca)]))"
        for claves in json.loads(subprocess.run([NODE, "-e", codigo], cwd=SITE, capture_output=True, text=True, check=True).stdout):
            self.assertLessEqual({"ce_" + k for k in celdas}, set(claves))

    def test_se_ensenan_todos_los_errores(self):      # tambien los de una magnitud que la app no conoce
        self.assertIn('errores(reg, "lluvia")].concat(otrosErrores(reg))', self.ui)

    def test_errores_publicados(self):
        # las cifras, las regiones y la atribucion salen del indice de Capitulo-2: en el codigo no hay ninguna copia
        codigo = self.tx + "".join((SITE / f).read_text(encoding="utf-8") for f in ("app.js", "sectores.js"))
        ix = json.loads((MUESTRA / "indice.json").read_text(encoding="utf-8"))
        for r in ix["regiones"]:
            self.assertNotIn(f'"{r["id"]}"', codigo)
            for e in r["errores"]:
                for l in ("es", "ca"):
                    self.assertNotIn(e["texto"][l], codigo)
                if e["valor"] is not None:
                    v = str(e["valor"]).replace(".", ",") + (" %" if e["unidad"] == "%" else " mm")
                    self.assertNotIn(v, codigo)
        self.assertNotIn("AEMET y Open-Meteo", codigo)
        self.assertNotIn("ultimo.json", codigo)

    def test_pagina_informativa(self):
        h = (SITE / "info.html").read_text(encoding="utf-8")
        # todo en los dos idiomas, por parejas: cada texto en castellano lleva detras el catalan
        self.assertEqual(re.findall(r'data-l="(\w\w)"', h), ["es", "ca"] * h.count('data-l="es"'))
        for f in re.findall(r'(?:src|href)="([^":#]+)"', h):
            self.assertTrue((SITE / f).exists(), f)
        for x in ("document.cookie", "localStorage", "<form", "googletagmanager", "fonts.googleapis"):
            self.assertNotIn(x, h)
        # cada zona dibujada en el mapa tiene su ficha, y al reves
        self.assertEqual(sorted(re.findall(r'data-z="(\w+)" d=', h)), sorted(re.findall(r"(\w{3}): \{ n: \[", h)))
        # textos que cambian con el indice: cada uno con sus dos versiones ("con-mc suma" solo anade una frase)
        self.assertEqual(h.count('class="sin-mc"'), h.count('class="con-mc"'))
        self.assertEqual(h.count('class="sin-lp"'), h.count('class="con-lp"'))
        for k in re.findall(r'"(\w+:(?:et0_2020_2025|lluvia))"', h):
            self.assertIn(k, [f'{x["id"]}:{e["id"]}' for x in json.loads((MUESTRA / "indice.json").read_text(encoding="utf-8"))["regiones"] for e in x["errores"]])
        # las demas cifras, una sola vez: la tabla y el mapa las leen de ZONAS
        zonas = dict(re.findall(r'(\w{3}): \{ n: \[.*? v: "([\d,]+)"', h))
        self.assertEqual(zonas, {"and": "8,9", "ext": "7,7", "mur": "8,2", "clm": "9,0", "gal": "22"})
        tabla = h.split("<table>")[1].split("</table>")[0]
        self.assertEqual(sorted(re.findall(r'data-v="(\w+)"', tabla)), sorted(zonas))
        self.assertNotRegex(tabla, r"\d\s%")
        for v in ("7,7", "8,2", "9,0", "13,7"):
            self.assertNotRegex(h, r"(?<![\d,])" + v + r"\s%")
        # las cifras de las regiones servidas salen del indice, y las que pide la pagina existen
        errores = {f'{r["id"]}:{e["id"]}': e for r in json.loads((MUESTRA / "indice.json").read_text(encoding="utf-8"))["regiones"] for e in r["errores"]}
        for k in re.findall(r'data-[eb]="([^"]+)"', h):
            self.assertIn(k, errores)
        for e in errores.values():
            if e["valor"] is not None:
                self.assertNotRegex(h, r"(?<![\d,])" + str(e["valor"]).replace(".", ",") + (r"\s%" if e["unidad"] == "%" else " mm"))

    def test_sin_cookies_ni_envios(self):
        txt = self.ui + self.idx + self.tx
        for x in ("document.cookie", "XMLHttpRequest", "sendBeacon", "googletagmanager", "fonts.googleapis", "<form", "POST"):
            self.assertNotIn(x, txt)
        self.assertEqual(sorted(re.findall(r"fetch\((\S+)", self.ui)), ["M.url(s),", "RV.url(k,", "S.DATOS", "SIG", "SIG", "SIG"])
        self.assertIn("indice.atribucion", self.ui)
        # el tiempo solo se pide si el usuario lo ha activado
        self.assertLess(self.ui.index("if (!tiempo.si || pidiendo"), self.ui.index("fetch(M.url(s)"))

    def test_opinion_sin_datos_de_la_finca(self):
        f = self.ui.split("function opinar() {")[1].split("\n  }\n")[0]
        for x in ("parcelas", "apuntes", "sueltos", "localStorage", "lat", "lon"):
            self.assertNotIn(x, f)
        priv = (SITE / "privacidad.html").read_text(encoding="utf-8")
        correo = re.search(r'var CORREO = "([^"]+)"', self.ui).group(1)
        for a in priv.split('<article data-l="')[1:]:            # el mismo correo, en los dos idiomas
            self.assertIn(correo, a)

    def test_app_sin_cobertura(self):
        sw = (SITE / "sw.js").read_text(encoding="utf-8")
        base = re.findall(r'"([^"]+)"', sw.split("var BASE = [")[1].split("]")[0])
        for u in base:
            self.assertTrue((SITE / u.split("?")[0]).exists(), u)
        for u in re.findall(r'(?:src|href)="([^"]+)"', self.idx):       # mismas versiones en la pagina y en la copia
            if "icono" not in u:
                self.assertIn(u, base)

    def test_sin_cobertura_no_toca_la_app_antigua(self):
        # mismo dominio: la app antigua borra las copias que empiezan por "riego-"; esta solo borra y lee las suyas
        sw = (SITE / "sw.js").read_text(encoding="utf-8")
        cache, propias = (re.search(rf'var {v} = "([^"]+)"', sw).group(1) for v in ("CACHE", "PROPIAS"))
        self.assertTrue(cache.startswith(propias))
        self.assertFalse(cache.startswith("riego-") or "riego-v2".startswith(propias))
        self.assertNotIn("caches.match(", sw)

    def test_datos_guardados_desde_la_primera_apertura(self):
        escucha = self.ui.index('addEventListener("controllerchange", cargarDatos)')
        self.assertLess(escucha, self.ui.index('serviceWorker.register("sw.js")'))
        self.assertIn('datos[r.id] = datos[r.id] || "error"', self.ui)      # si la segunda peticion falla, valen los de la primera

    def test_aviso_de_version_nueva(self):
        sw = (SITE / "sw.js").read_text(encoding="utf-8")
        self.assertIn("postMessage({ ficheros: BASE })", sw)
        self.assertLess(self.ui.index('postMessage("version")'), self.ui.index('serviceWorker.register("sw.js")'))
        # solo donde no hay nada a medio escribir, y nunca se recarga sin pulsar el boton
        vistas = re.search(r'hayNueva && (\[[^\]]+\])\.indexOf', self.ui).group(1)
        self.assertEqual(json.loads(vistas), ["casa", "ver", "resumen", "cuaderno", "mas"])
        self.assertEqual(self.ui.count("location.reload"), 1)
        self.assertIn("actualizar: function () { location.reload(); }", self.ui)

    def test_copia_en_la_nube(self):
        # Chrome no comparte .json: va como .txt, y al recuperar se admiten los dos
        self.assertIn('nombreCopia() + ".txt", { type: "text/plain" }', self.ui)
        self.assertIn('accept=".json,.txt,application/json,text/plain"', self.ui)
        # sale solo por el menu del movil: la app no entra en ninguna cuenta
        for x in ("googleapis.com", "accounts.google", "apple-cloudkit", "icloud.com"):
            self.assertNotIn(x, self.ui + self.idx)

    def test_mismas_claves_que_la_app_antigua(self):
        # si cambian, quien ya tenia parcelas en este navegador deja de verlas
        for k in ("et0_parcelas_v1", "et0_cuaderno_v1", "mi_riego_tareas_v1", "mi_riego_semanas_v1", "mi_riego_dias_v1", "et0_idioma"):
            self.assertIn(f'"{k}"', self.ui)

    def test_no_quedan_rutas_a_la_carpeta_de_arriba(self):
        for f in SITE.rglob("*"):
            if f.suffix in (".js", ".css", ".html", ".webmanifest"):
                self.assertNotIn("../", f.read_text(encoding="utf-8"), f.name)

    def test_identidad_propia_al_instalar(self):
        # «id» se resuelve desde el dominio, no desde la carpeta: con "./" esta app y la antigua eran la misma para Chrome
        m = json.loads((SITE / "app.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual(m["id"], "/mi-riego/")

    def test_licencias(self):
        for f in ("LICENSE", "NOTICE", "LICENCIAS/Apache-2.0.txt", "site/fuentes/ARCHIVO-OFL.txt"):
            self.assertTrue((RAIZ / f).exists(), f)


if __name__ == "__main__":
    unittest.main()
