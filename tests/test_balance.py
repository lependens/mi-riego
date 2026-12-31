"""balance.js, con casos hechos a mano. Copiados de Capitulo-2 el 28-12-2026 (Apache 2.0, ver NOTICE):
tests/test_prototipo_web.py (BalancePagina) y tests/test_prototipo_web_1c.py (SemanaEnCursoPagina)."""
import json
import shutil
import subprocess
import unittest
from pathlib import Path

BALANCE = Path(__file__).resolve().parents[1] / "site" / "balance.js"
NODE = shutil.which("node")


@unittest.skipUnless(NODE, "sin node")
class Balance(unittest.TestCase):
    def _run(self, expr):
        js = f"const B = require({json.dumps(str(BALANCE))}); console.log(JSON.stringify({expr}));"
        return json.loads(subprocess.run([NODE, "-e", js], check=True, capture_output=True, text=True).stdout)

    def test_caso_a_mano(self):
        # Olivo en fase media (Kc 0,5 para simplificar), ET0 2 mm/dia la semana pasada y 3 la proxima.
        # Lluvia: 0,3 mm (< 0,2 x 2 = 0,4, se evapora) y 10 mm (cuenta) -> efectiva 10 mm.
        # ETc pasada = 7 mm -> riego neto 0 y sobran 3 mm; ETc proxima = 10,5 -> neto 7,5; bruto 7,5 / 0,9 = 8,333;
        # marco 6 x 6 = 36 m2 -> 300 L por arbol.
        e = ("{et0Pasada:[2,2,2,2,2,2,2],kcPasada:[.5,.5,.5,.5,.5,.5,.5],lluviaPasada:[0,.3,10,0,0,0,0],"
             "et0Proxima:[3,3,3,3,3,3,3],kcProxima:[.5,.5,.5,.5,.5,.5,.5],raw:101.4,eficiencia:.9,superficieM2:36}")
        r = self._run(f"B.necesidad({e})")
        self.assertAlmostEqual(r["etcPasada"], 7.0)
        self.assertAlmostEqual(r["lluviaEfectiva"], 10.0)
        self.assertAlmostEqual(r["netaPasada"], 0.0)
        self.assertAlmostEqual(r["sobrante"], 3.0)
        self.assertAlmostEqual(r["etcProxima"], 10.5)
        self.assertAlmostEqual(r["netaProxima"], 7.5)
        self.assertAlmostEqual(r["brutaProxima"], 7.5 / 0.9)
        self.assertAlmostEqual(r["litrosProxima"], 300.0)

    def test_sin_lluvia_y_tope_raw(self):
        e = ("{et0Pasada:[4,4,4,4,4,4,4],kcPasada:[1,1,1,1,1,1,1],lluviaPasada:[0,0,0,40,0,0,0],"
             "et0Proxima:[4,4,4,4,4,4,4],kcProxima:[1,1,1,1,1,1,1],raw:5,eficiencia:1,superficieM2:0}")
        r = self._run(f"B.necesidad({e})")
        self.assertAlmostEqual(r["netaPasada"], 0.0)       # 40 mm > 28 mm de ETc
        # el jueves el suelo se queda en 5 (RAW), no en 40: el domingo ya no queda nada. Con el tope solo al final de la semana salian 5
        self.assertAlmostEqual(r["sobrante"], 0.0)
        self.assertAlmostEqual(r["netaProxima"], 28.0)
        r3 = self._run(f"B.necesidad({e.replace('0,0,0,40,0,0,0', '0,0,0,0,0,0,40')})")      # la misma lluvia, el domingo
        self.assertAlmostEqual(r3["sobrante"], 5.0)
        self.assertAlmostEqual(r3["netaProxima"], 23.0)
        self.assertIsNone(r["litrosProxima"])
        r2 = self._run("B.necesidad({et0Pasada:[4,4,4,4,4,4,4],kcPasada:[1,1,1,1,1,1,1],lluviaPasada:[0,0,0,0,0,0,0],"
                       "et0Proxima:[4,4,4,4,4,4,4],kcProxima:[1,1,1,1,1,1,1],raw:5,eficiencia:0.75,superficieM2:10})")
        self.assertAlmostEqual(r2["brutaPasada"], 28 / 0.75)
        self.assertAlmostEqual(r2["litrosPasada"], 280 / 0.75)

    def test_raw_kc_fase_y_dias_incompletos(self):
        olivo = "{Kc_ini:.65,Kc_mid:.7,Kc_end:.7,Kc_fuera_temporada:.5,Zr_m:1.2,p:.65}"
        self.assertAlmostEqual(self._run(f"B.raw({olivo},{{agua_disponible_mm_por_m:130}})"), 0.65 * 130 * 1.2)
        self.assertAlmostEqual(self._run(f"B.kcDeFase({olivo},'desarrollo')"), 0.675)
        self.assertAlmostEqual(self._run(f"B.kcDeFase({olivo},'fuera')"), 0.5)
        r = self._run("B.necesidad({et0Pasada:[4,null,4,4,4,4,4],kcPasada:[1,1,1,1,1,1,1],lluviaPasada:[0,0,0,0,0,0,0],"
                      "et0Proxima:[4,4,4,4,4,4,4],kcProxima:[1,1,1,1,1,1,1],raw:5,eficiencia:1,superficieM2:1})")
        self.assertIsNone(r["netaPasada"])
        self.assertIsNone(r["netaProxima"])
        # tomate fuera de ciclo: Kc null -> ETc 0
        self.assertAlmostEqual(self._run("B.etc([null,null,null,null,null,null,null],[3,3,3,3,3,3,3])"), 0.0)
        # auditoria 10 (R1): una serie que no tiene exactamente 7 numeros no da total
        self.assertIsNone(self._run("B.etc([1,1,1,1,1,1],[2,2,2,2,2,2])"))
        self.assertIsNone(self._run("B.suma([2,2,2,2,2,2])"))
        self.assertIsNone(self._run("B.suma(['2','3',1,1,1,1,1])"))
        self.assertIsNone(self._run("B.etc([1],[2,2,2,2,2,2,2])"))
        self.assertAlmostEqual(self._run("B.suma([2,2,2,2,2,2,2])"), 14.0)

    def test_riego_de_la_semana_a_mano(self):
        # Semana pasada: ET0 2/dia, Kc 0,5 -> ETc 7; lluvia 10 mm efectiva -> sobran 3 (tope RAW 101,4).
        # Esta semana (miercoles): ET0 3/dia, Kc 0,5 -> ETc 10,5; lluvia del lunes 1 mm (>= 0,2 x 3 = 0,6, cuenta)
        # y del martes 0,5 (< 0,6, no cuenta); la del resto no se conoce. Neto 10,5 - 3 - 1 = 6,5; bruto / 0,9.
        r = self._run("B.semanaEnCurso({et0Pasada:[2,2,2,2,2,2,2],"
              "kcPasada:[.5,.5,.5,.5,.5,.5,.5],lluviaPasada:[0,0,10,0,0,0,0],raw:101.4,"
              "et0Semana:[3,3,3,3,3,3,3],kcSemana:[.5,.5,.5,.5,.5,.5,.5],lluviaSemana:[1,0.5,null,null,null,null,null],"
              "pasados:[true,true,false,false,false,false,false],"
              "eficiencia:.9,superficieM2:36})")
        self.assertAlmostEqual(r["sobrante"], 3.0)
        self.assertAlmostEqual(r["etcSemana"], 10.5)
        self.assertAlmostEqual(r["lluviaEfectiva"], 1.0)
        self.assertAlmostEqual(r["neta"], 6.5)
        self.assertAlmostEqual(r["bruta"], 6.5 / 0.9)
        self.assertAlmostEqual(r["litros"], 6.5 / 0.9 * 36)

    def _sem(self, extra):
        return self._run("B.semanaEnCurso({et0Pasada:[2,2,2,2,2,2,2],kcPasada:[.5,.5,.5,.5,.5,.5,.5],raw:101.4,et0Semana:[3,3,3,3,3,3,3],"
                         "kcSemana:[.5,.5,.5,.5,.5,.5,.5],eficiencia:.9,superficieM2:36," + extra + "})")

    def test_lluvia_pasada_desconocida_no_es_cero(self):
        # auditoria 10 (C1/C2): un dia ya pasado sin lluvia deja la semana sin resultado, no como si no lloviera
        r = self._sem("lluviaPasada:[0,0,10,0,0,0,0],lluviaSemana:[null,0.5,null,null,null,null,null],"
                      "pasados:[true,true,false,false,false,false,false]")
        self.assertTrue(r["lluviaDesconocida"])
        self.assertIsNone(r["neta"])
        r = self._sem("lluviaPasada:[0,0,null,0,0,0,0],lluviaSemana:null")      # SiAR de la semana pasada con hueco
        self.assertTrue(r["lluviaDesconocida"])
        self.assertIsNone(r["neta"])
        # sin mascara (lunes, media historica): la lluvia no se cuenta y hay resultado
        r = self._sem("lluviaPasada:[0,0,10,0,0,0,0],lluviaSemana:null")
        self.assertFalse(r["lluviaDesconocida"])
        self.assertAlmostEqual(r["neta"], 7.5)

    def test_cuenta_diaria(self):
        # suelo de 10 mm, gasta 4 al dia. Lunes: llueven 20 -> quedan 10 y se pierden 6. Martes: riego de 5 -> quedan 10 y sobra 1
        x = "{kc:[1,1,1],et0:[4,4,4],lluvia:[20,0,.5],raw:10,riego:[0,5,0]%s}"
        r = self._run(f"B.cuenta(0,{x % ''})")
        self.assertEqual(r[0], {"gasta": 4, "lluvia": 20, "pierde": 6, "riego": 0, "fuera": 0, "queda": 10})
        self.assertEqual(r[1], {"gasta": 4, "lluvia": 0, "pierde": 0, "riego": 4, "fuera": 1, "queda": 10})
        self.assertEqual((r[2]["lluvia"], r[2]["queda"]), (0, 6))       # 0,5 mm se evaporan
        # sin tope para el riego (goteo) entra todo, y la lluvia sigue sin pasar de lo que cabe
        r = self._run("B.cuenta(0,{kc:[1,1],et0:[4,4],lluvia:[0,20],raw:10,riego:[30,0],cabe:Infinity})")
        self.assertEqual([(q["queda"], q["pierde"], q["fuera"]) for q in r], [(26, 0, 0), (22, 20, 0)])


if __name__ == "__main__":
    unittest.main()
