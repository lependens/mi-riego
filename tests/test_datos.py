"""Lo que la app espera de Capitulo-2: el contrato de datos v1 (prototipo_web/CONTRATO_DATOS.md de ese repo).

Las pruebas con lo publicado necesitan red: sin ella se saltan, salvo en GitHub Actions, donde fallan.
"""
import copy
import json
import os
import shutil
import subprocess
import unittest
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
WEB = "https://lependens.github.io/Capitulo-2/data/v1/"
REGIONES = ("baleares", "peninsula")      # las de la muestra; las publicadas salen del indice
NODE = shutil.which("node")


def numero(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def comprobar_indice(ix):
    """Problemas del indice, en frases; lista vacia si la app lo puede leer."""
    mal = []

    def mira(ok, donde, espera):
        if not ok:
            mal.append(f"{donde}: {espera}")

    def texto(v, donde):
        mira(isinstance(v, dict) and v.get("es") and v.get("ca"), donde, "se esperaba el texto en es y ca")

    mira(ix.get("contrato") == 1, "contrato", "se esperaba 1")
    mira(bool(ix.get("regiones")), "regiones", "la lista falta o está vacía")
    texto(ix.get("atribucion"), "atribucion")
    for a in ix.get("avisos", [{}]):
        texto(a.get("texto"), f"avisos[{a.get('id')}]")
    for r in ix.get("regiones") or []:
        q = f"regiones[{r.get('id')}]"
        texto(r.get("nombre"), q + ".nombre")
        mira(all(numero(r.get("bbox", {}).get(k)) for k in ("oeste", "sur", "este", "norte")), q + ".bbox", "se esperaban 4 números")
        mira(numero(r.get("max_km")), q + ".max_km", "se esperaba un número")
        mira(isinstance(r.get("fichero"), str), q + ".fichero", "se esperaba un nombre")
        mira(isinstance(r.get("estado"), str), q + ".estado", "se esperaba un texto")
        mira(isinstance(r.get("disponible"), bool), q + ".disponible", "se esperaba true o false")
        mira(isinstance(r.get("dominios_con_error"), list), q + ".dominios_con_error", "se esperaba una lista")
        mira(bool(r.get("errores")), q + ".errores", "la lista falta o está vacía")
        for e in r.get("errores") or []:
            mira(isinstance(e.get("magnitud"), str), f"{q}.errores[{e.get('id')}].magnitud", "se esperaba un texto")
            texto(e.get("texto"), f"{q}.errores[{e.get('id')}]")
    return mal


def comprobar(d):
    """Problemas del fichero de una region, en frases; lista vacia si la app lo puede leer."""
    mal = []

    def mira(ok, donde, espera):
        if not ok:
            mal.append(f"{donde}: {espera}")

    def serie(v, donde, nulos=True):
        mira(isinstance(v, list) and len(v) == 7 and all(numero(x) or (nulos and x is None) for x in v),
             donde, "se esperaban 7 números" + (" (null si falta el día)" if nulos else ""))

    mira(d.get("contrato") == 1, "contrato", "se esperaba 1")
    for k in ("dias_pasada", "dias_semana"):
        v = d.get(k)
        mira(isinstance(v, list) and len(v) == 7 and all(isinstance(x, str) and len(x) == 10 for x in v), k, "se esperaban 7 fechas AAAA-MM-DD")
    for s in ("franco_arenoso", "franco_arcilloso"):
        mira(numero(d.get("suelos", {}).get(s, {}).get("agua_disponible_mm_por_m")), f"suelos.{s}.agua_disponible_mm_por_m", "se esperaba un número")
    est = d.get("estaciones")
    mira(isinstance(est, dict), "estaciones", "se esperaba un objeto por código de estación")
    for k, e in (est or {}).items():
        mira(numero(e.get("lat")) and numero(e.get("lon")), f"estaciones.{k}", "se esperaban lat y lon")
    mira(bool(d.get("puntos")), "puntos", "la lista falta o está vacía")
    for p in d.get("puntos") or []:
        q = f"puntos[{p.get('id')}]"
        mira(isinstance(p.get("id"), str) and all(numero(p.get(k)) for k in ("lat", "lon", "alt")), q, "se esperaban id, lat, lon y alt")
        mira(isinstance(p.get("dominio"), str), q + ".dominio", "se esperaba un texto")
        for k in ("et0_pasada", "lluvia_pasada", "semana_hoy", "lluvia_semana"):
            serie(p.get(k), f"{q}.{k}")
        t = p.get("semana_hoy_tipo")
        mira(isinstance(t, list) and len(t) == 7, q + ".semana_hoy_tipo", "se esperaban 7 valores")
        if p.get("siar_pasada") is not None:
            s = p["siar_pasada"]
            mira(isinstance(s.get("completa"), bool), q + ".siar_pasada.completa", "se esperaba true o false")
            if s.get("completa"):
                serie(s.get("et0"), q + ".siar_pasada.et0", nulos=False)
                serie(s.get("lluvia"), q + ".siar_pasada.lluvia", nulos=False)
        for k in ("lluvia_pasada_fuente", "lluvia_semana_fuente"):
            if p.get(k) is not None:
                mira(isinstance(p[k], list) and len(p[k]) == 7, f"{q}.{k}", "se esperaban 7 valores")
    return mal


def aviso(origen, mal):
    return (f"\n\nHan cambiado los datos de Capitulo-2 que lee la app ({origen}). {len(mal)} problemas; los primeros:\n  - "
            + "\n  - ".join(mal[:10]) + "\nLa v1 no debería cambiar: avisa en Capitulo-2.")


def muestra(r):
    return json.loads((RAIZ / "tests" / "muestra" / f"{r}.json").read_text(encoding="utf-8"))


def publicado(ruta):
    try:
        with urllib.request.urlopen(WEB + ruta, timeout=60) as x:
            return x.read().decode("utf-8")
    except OSError as e:
        if os.environ.get("GITHUB_ACTIONS"):
            raise AssertionError(f"No se puede leer {WEB + ruta}: la app se quedaría sin esos datos ({e})") from None
        raise unittest.SkipTest(f"sin acceso a {WEB + ruta}: {e}")


class Muestra(unittest.TestCase):
    def test_la_muestra_cumple(self):
        for r in REGIONES:
            self.assertEqual(comprobar(muestra(r)), [], r)
        self.assertEqual(comprobar_indice(muestra("indice")), [])

    def test_avisa_si_cambia_el_indice(self):
        for texto, cambio in {
            "contrato": lambda x: x.update(contrato=2),
            "atribucion": lambda x: x["atribucion"].pop("ca"),
            "regiones[baleares].bbox": lambda x: x["regiones"][0]["bbox"].pop("sur"),
            "regiones[peninsula].errores[lluvia]": lambda x: x["regiones"][1]["errores"][-1].pop("texto"),
        }.items():
            x = copy.deepcopy(muestra("indice"))
            cambio(x)
            self.assertTrue(any(m.startswith(texto) for m in comprobar_indice(x)), texto)

    def test_avisa_si_cambia_un_campo(self):
        cambios = {
            "suelos.franco_arenoso": lambda d: d["suelos"].pop("franco_arenoso"),
            "dias_semana": lambda d: d.pop("dias_semana"),
            ".lluvia_semana": lambda d: d["puntos"][0].pop("lluvia_semana"),
            ".semana_hoy:": lambda d: d["puntos"][0]["semana_hoy"].pop(),
            ".dominio": lambda d: d["puntos"][0].update(dominio=None),
            ".siar_pasada.et0": lambda d: [p["siar_pasada"].pop("et0") for p in d["puntos"] if p["siar_pasada"]],
            "estaciones.IB01": lambda d: d["estaciones"]["IB01"].pop("lat"),
        }
        for texto, cambio in cambios.items():
            d = copy.deepcopy(muestra("baleares"))
            cambio(d)
            self.assertTrue(any(texto in m + ":" for m in comprobar(d)), texto)

    @unittest.skipUnless(NODE, "sin node")
    def test_la_app_calcula_solo_con_esos_campos(self):
        # la muestra no trae los cultivos: son de la app
        codigo = """const S=require('./sectores.js'),fs=require('fs');const o=[],lee=f=>JSON.parse(fs.readFileSync('../tests/muestra/'+f,'utf8'));
        for(const R of S.indice(lee('indice.json')).regiones){const r=R.id,d=lee(R.fichero);if(!S.datosOk(d,R))throw r;
          for(const p of d.puntos)for(const c of Object.keys(S.PARTIDA)){const x=S.plan(d,R,p,Object.assign(S.sectorNuevo(c),{inicio:d.dias_semana[0]}));
            o.push([r,p.id,c,x.estado,x.punto&&x.punto.id,x.estado==='sin_cultivo'||x.estado==='secano'||Number.isFinite(x.bruta)])}}console.log(JSON.stringify(o))"""
        for r, pid, c, estado, punto, ok in json.loads(subprocess.run([NODE, "-e", codigo], cwd=RAIZ / "site", capture_output=True, text=True, check=True).stdout):
            self.assertIn(estado, ("secano",) if c == "algarrobo" else ("riega", "nada", "sin_cultivo"), (r, pid, c))
            self.assertEqual(punto, pid)
            self.assertTrue(ok, (r, pid, c))


class Publicado(unittest.TestCase):
    def test_contrato_v1_publicado(self):
        ix = json.loads(publicado("indice.json"))
        mal = comprobar_indice(ix)
        if mal:
            self.fail(aviso(WEB + "indice.json", mal))
        for r in ix["regiones"]:
            if not r["disponible"]:          # permitido por el contrato: la app dice que no hay datos
                continue
            with self.subTest(r["id"]):
                mal = comprobar(json.loads(publicado(r["fichero"])))
                if mal:
                    self.fail(aviso(WEB + r["fichero"], mal))


if __name__ == "__main__":
    unittest.main()
