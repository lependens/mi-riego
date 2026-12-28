# Datos que lee la app

La app no guarda ni copia datos semanales: lee los que Capitulo-2 publica cada día.

- Illes Balears: https://lependens.github.io/Capitulo-2/data/ultimo.json
- Andalucía y Extremadura: https://lependens.github.io/Capitulo-2/data/peninsula/ultimo.json

`tests/test_datos.py` comprueba estos campos en lo publicado, en cada PR y una vez al día. Si cambian, falla y dice cuál. Lo demás que traen los ficheros no se usa.

| Campo | Qué es |
|---|---|
| `dias_pasada`, `dias_semana` | 7 fechas (AAAA-MM-DD) de la semana pasada y de esta |
| `cultivos.<cultivo>` | `Kc_ini`, `Kc_mid`, `Kc_end`, `Kc_fuera_temporada`, `fases_dias`, `inicio` (MM-DD), `Zr_m`, `p`. Seis cultivos: `citricos`, `almendro`, `olivo`, `vina`, `tomate_verano`, `cesped` |
| `suelos.<suelo>.agua_disponible_mm_por_m` | `franco_arenoso` y `franco_arcilloso` |
| `estaciones.<id>` | `lat`, `lon` |
| `puntos[]`: `id`, `lat`, `lon`, `alt` | Punto de la rejilla o estación |
| `puntos[].dominio` | `dentro`, `sobre_800`, `alto_cerca` (con error medido); `fuera_alto`, `fuera_bajo` (sin él) |
| `puntos[].et0_pasada`, `lluvia_pasada` | mm de cada día de la semana pasada; `null` si falta |
| `puntos[].semana_hoy` | ET0 de cada día de esta semana, en mm |
| `puntos[].semana_hoy_tipo` | `est` (día pasado, estimado) o `prev` (previsión) |
| `puntos[].lluvia_semana` | mm caídos cada día; `null` en los que faltan |
| `puntos[].siar_pasada` (solo estaciones) | `completa`, `et0`, `lluvia` |
| `puntos[].lluvia_pasada_fuente`, `lluvia_semana_fuente` (opcionales) | Fuente de la lluvia de cada día; `S` u `O` quiere decir provisional |

`tests/muestra/` tiene un extracto pequeño con solo estos campos (más `kc`, para comparar el calendario de los cultivos).
