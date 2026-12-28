"""Lo que la app espera de Capitulo-2: los campos de los datos semanales (DATOS.md) y el mismo balance.js.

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
WEB = "https://lependens.github.io/Capitulo-2/"
REGIONES = {"baleares": "data/ultimo.json", "peninsula": "data/peninsula/ultimo.json"}
CULTIVOS = ("citricos", "almendro", "olivo", "vina", "tomate_verano", "cesped")
DOMINIOS = {"dentro", "sobre_800", "alto_cerca", "fuera_alto", "fuera_bajo"}
NODE = shutil.which("node")


def numero(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def comprobar(d):
    """Problemas de un ultimo.json, en frases; lista vacia si la app lo puede leer."""
    mal = []

    def mira(ok, donde, espera):
        if not ok:
            mal.append(f"{donde}: {espera}")

    def serie(v, donde, nulos=True):
        mira(isinstance(v, list) and len(v) == 7 and all(numero(x) or (nulos and x is None) for x in v),
             donde, "se esperaban 7 números" + (" (null si falta el día)" if nulos else ""))

    for k in ("dias_pasada", "dias_semana"):
        v = d.get(k)
        mira(isinstance(v, list) and len(v) == 7 and all(isinstance(x, str) and len(x) == 10 for x in v), k, "se esperaban 7 fechas AAAA-MM-DD")
    for s in ("franco_arenoso", "franco_arcilloso"):
        mira(numero(d.get("suelos", {}).get(s, {}).get("agua_disponible_mm_por_m")), f"suelos.{s}.agua_disponible_mm_por_m", "se esperaba un número")
    for c in CULTIVOS:
        cu = d.get("cultivos", {}).get(c)
        if cu is None:
            mal.append(f"cultivos.{c}: falta el cultivo")
            continue
        for k in ("Kc_ini", "Kc_mid", "Kc_end", "Zr_m", "p"):
            mira(numero(cu.get(k)), f"cultivos.{c}.{k}", "se esperaba un número")
        mira("Kc_fuera_temporada" in cu and (cu["Kc_fuera_temporada"] is None or numero(cu["Kc_fuera_temporada"])), f"cultivos.{c}.Kc_fuera_temporada", "se esperaba un número o null")
        f = cu.get("fases_dias", "falta")
        mira(f is None or (isinstance(f, list) and len(f) == 4 and all(numero(x) for x in f)), f"cultivos.{c}.fases_dias", "se esperaban 4 números o null")
        if isinstance(f, list):
            mira(isinstance(cu.get("inicio"), str) and len(cu["inicio"]) == 5, f"cultivos.{c}.inicio", "se esperaba una fecha MM-DD")
    est = d.get("estaciones")
    mira(isinstance(est, dict), "estaciones", "se esperaba un objeto por código de estación")
    for k, e in (est or {}).items():
        mira(numero(e.get("lat")) and numero(e.get("lon")), f"estaciones.{k}", "se esperaban lat y lon")
    mira(bool(d.get("puntos")), "puntos", "la lista falta o está vacía")
    for p in d.get("puntos") or []:
        q = f"puntos[{p.get('id')}]"
        mira(isinstance(p.get("id"), str) and all(numero(p.get(k)) for k in ("lat", "lon", "alt")), q, "se esperaban id, lat, lon y alt")
        mira(p.get("dominio") in DOMINIOS, q + ".dominio", f"valor desconocido: {p.get('dominio')!r}")
        for k in ("et0_pasada", "lluvia_pasada", "semana_hoy", "lluvia_semana"):
            serie(p.get(k), f"{q}.{k}")
        t = p.get("semana_hoy_tipo")
        mira(isinstance(t, list) and len(t) == 7 and set(t) <= {"est", "prev", None}, q + ".semana_hoy_tipo", "se esperaban 7 valores «est» o «prev»")
        if "siar_pasada" in p:
            s = p["siar_pasada"] or {}
            mira(isinstance(s.get("completa"), bool), q + ".siar_pasada.completa", "se esperaba true o false")
            if s.get("completa"):
                serie(s.get("et0"), q + ".siar_pasada.et0", nulos=False)
                serie(s.get("lluvia"), q + ".siar_pasada.lluvia", nulos=False)
        for k in ("lluvia_pasada_fuente", "lluvia_semana_fuente"):
            if k in p:
                mira(isinstance(p[k], list) and len(p[k]) == 7, f"{q}.{k}", "se esperaban 7 valores")
    return mal


def aviso(origen, mal):
    return (f"\n\nHan cambiado los datos de Capitulo-2 que lee la app ({origen}). {len(mal)} problemas; los primeros:\n  - "
            + "\n  - ".join(mal[:10]) + "\nAdapta site/sectores.js, DATOS.md y este test, o corrige Capitulo-2.")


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

    def test_avisa_si_cambia_un_campo(self):
        cambios = {
            "suelos.franco_arenoso": lambda d: d["suelos"].pop("franco_arenoso"),
            "cultivos.olivo.Kc_mid": lambda d: d["cultivos"]["olivo"].update(Kc_mid="0,7"),
            "dias_semana": lambda d: d.pop("dias_semana"),
            ".lluvia_semana": lambda d: d["puntos"][0].pop("lluvia_semana"),
            ".semana_hoy:": lambda d: d["puntos"][0]["semana_hoy"].pop(),
            ".dominio": lambda d: d["puntos"][0].update(dominio="otro"),
            ".siar_pasada.et0": lambda d: [p["siar_pasada"].pop("et0") for p in d["puntos"] if "siar_pasada" in p],
            "estaciones.IB01": lambda d: d["estaciones"]["IB01"].pop("lat"),
        }
        for texto, cambio in cambios.items():
            d = copy.deepcopy(muestra("baleares"))
            cambio(d)
            self.assertTrue(any(texto in m + ":" for m in comprobar(d)), texto)

    @unittest.skipUnless(NODE, "sin node")
    def test_la_app_calcula_solo_con_esos_campos(self):
        # la muestra solo tiene los campos de DATOS.md: si la app usara otro, aqui faltaria
        codigo = """const S=require('./sectores.js'),fs=require('fs');const o=[];
        for(const r of ['baleares','peninsula']){const d=JSON.parse(fs.readFileSync('../tests/muestra/'+r+'.json','utf8'));
          for(const p of d.puntos)for(const c of Object.keys(S.PARTIDA)){const x=S.plan(d,r,p,Object.assign(S.sectorNuevo(c),{inicio:d.dias_semana[0]}));
            o.push([r,p.id,c,x.estado,x.punto&&x.punto.id,x.estado==='sin_cultivo'||Number.isFinite(x.bruta)])}}console.log(JSON.stringify(o))"""
        for r, pid, c, estado, punto, ok in json.loads(subprocess.run([NODE, "-e", codigo], cwd=RAIZ / "site", capture_output=True, text=True, check=True).stdout):
            self.assertIn(estado, ("riega", "nada", "sin_cultivo"), (r, pid, c))
            self.assertEqual(punto, pid)
            self.assertTrue(ok, (r, pid, c))


class Publicado(unittest.TestCase):
    def test_campos_de_los_datos_publicados(self):
        for r, ruta in REGIONES.items():
            with self.subTest(r):
                mal = comprobar(json.loads(publicado(ruta)))
                if mal:
                    self.fail(aviso(WEB + ruta, mal))

    def test_balance_js_igual_que_en_capitulo_2(self):
        if publicado("balance.js").splitlines() != (RAIZ / "site" / "balance.js").read_text(encoding="utf-8").splitlines():
            self.fail("\n\nsite/balance.js ya no es igual que el de Capitulo-2 (" + WEB + "balance.js).\n"
                      "Copia aquí el de Capitulo-2, sube su ?v= en index.html y sw.js, y cambia CACHE en sw.js.")


if __name__ == "__main__":
    unittest.main()
