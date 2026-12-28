# Mi riego

App web gratuita que te dice **cuántos riegos dar esta semana y de cuántas horas** en cada sector de tu finca, con el error medido a la vista. Sin cuentas, sin anuncios. En castellano y catalán.

**Abrir la app:** https://lependens.github.io/mi-riego/ · [Versió en català](#en-català)

Funciona en las Illes Balears y, en pruebas, en Andalucía y Extremadura. Es una orientación: sigue el consejo técnico de tu finca.

## Qué hace

- Sitúas la parcela en el mapa o por SIGPAC, que da su contorno y superficie, eliges el cultivo y dices cómo riegas (goteo, aspersión o a manta).
- Calcula lo que consume el cultivo, descuenta la lluvia caída y lo convierte en horas.
- Apuntas lo que riegas y te dice lo que falta. El cuaderno se descarga para Excel; no es el cuaderno oficial.
- Se instala en el móvil y abre sin cobertura con los últimos datos. Todo se guarda en tu dispositivo ([privacidad](https://lependens.github.io/mi-riego/privacidad.html)).

## Errores medidos

Error absoluto medio de una semana, en estudios publicados en [Capitulo-2](https://github.com/lependens/Capitulo-2). ET0 es el agua que pierden el suelo y las plantas.

| Qué | Illes Balears | Andalucía y Extremadura |
|---|---|---|
| ET0 | 7,4 % (2020–2025) y 6,1 % (2026) · [05.1](https://github.com/lependens/Capitulo-2/tree/main/studies/05_1_lluvia_kc_dual) | aproximadamente 9 % · [06.1](https://github.com/lependens/Capitulo-2/tree/main/studies/06_1_limpieza_hgb) |
| Previsión del lunes | 8,6 %, experimental · [04, fase A](https://github.com/lependens/Capitulo-2/tree/main/studies/04_prevision_et0) | sin error conocido |
| Lluvia | 3,6 mm con SiAR y AEMET; 4,5 mm solo con SiAR · [05.2](https://github.com/lependens/Capitulo-2/tree/main/studies/05_2_lluvia_sin_estacion) | Open-Meteo sin corregir |

Son errores de la ET0 y de la lluvia, **no de las horas de riego**: ese error no se ha medido.

## Qué no está validado

- Nada se ha comprobado todavía en campo, en una finca regada con la app.
- Raíz de los cultivos anuales, que crece desde los 15 cm, y límite a la lluvia que aprovechan (FAO-56, anexo 8). Por eso el tomate puede dar aquí algo más de riego que en la página de Capitulo-2.
- Ajuste por la copa del árbol, los doce cultivos añadidos con valores de la FAO-56 y el descuento del riego ya hecho.
- Marcos, goteros y caudales de partida: son ejemplos para rellenar el formulario.
- Limitaciones conocidas del cálculo: [PENDIENTE.md](PENDIENTE.md).

## Cómo colaborar

- **Regantes y técnicos:** contad qué falla o qué falta en [Issues](https://github.com/lependens/mi-riego/issues). Es público: no pongáis nombres ni la ubicación de una finca.
- **Código:** HTML, CSS y JavaScript sin dependencias ni compilación.

```
python -m http.server -d site 8000    # abre http://localhost:8000
python -m unittest discover -s tests  # necesita Python 3 y Node
```

Todo cambio va en un PR, con los textos en castellano y catalán y probado a 320 px de ancho. Al cambiar un `?v=` de `index.html`, cámbialo también en `sw.js`. Las cifras de error salen siempre de un estudio de Capitulo-2.

| Fichero de `site/` | Qué hace |
|---|---|
| `balance.js` | Necesidad semanal de agua. Copia exacta de Capitulo-2; un test avisa si dejan de ser iguales |
| `sectores.js` | De la necesidad a las horas de cada sector |
| `cultivos.js` | Consumo de cada cultivo y ajuste por copa (FAO-56) |
| `cuaderno.js` | Riegos, abonados y notas |
| `app.js`, `textos.js`, `app.css` | Pantallas y textos |
| `sw.js` | Apertura sin cobertura |

Los datos semanales se leen ya publicados de Capitulo-2; los campos están en [DATOS.md](DATOS.md).

## Licencia

[AGPLv3](LICENSE). Lo que viene de Capitulo-2 conserva su aviso Apache 2.0 ([NOTICE](NOTICE)). Datos: SiAR (MAPA), © AEMET y Open-Meteo.com (CC BY 4.0). Mapas: © OpenStreetMap contributors y PNOA (© Instituto Geográfico Nacional, CC BY 4.0). Parcelas: SIGPAC (FEGA).

---

## En català

App web gratuïta que et diu **quants regs has de fer aquesta setmana i de quantes hores** a cada sector de la teva finca, amb l'error mesurat a la vista. Sense comptes ni anuncis. Funciona a les Illes Balears i, en proves, a Andalusia i Extremadura.

**Errors mesurats** (error absolut mitjà d'una setmana, estudis de [Capitulo-2](https://github.com/lependens/Capitulo-2)):

- Illes Balears: ET0, 7,4 % (2020–2025) i 6,1 % (2026); previsió del dilluns, 8,6 %, experimental; pluja, 3,6 mm amb SiAR i AEMET.
- Andalusia i Extremadura: ET0, aproximadament 9 %; previsió, sense error conegut; pluja d'Open-Meteo sense corregir.

Són errors de l'ET0 i de la pluja, no de les hores de reg.

**Què no està validat:** encara no s'ha comprovat res al camp. Tampoc el creixement de les arrels dels cultius anuals, l'ajust per la capçada, els dotze cultius afegits ni el descompte del reg fet. És una orientació: segueix el consell tècnic de la teva finca.

**Com col·laborar:** explica què falla o què hi falta a [Issues](https://github.com/lependens/mi-riego/issues). És públic: no hi posis noms ni la ubicació d'una finca.
