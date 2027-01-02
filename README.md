# Mi riego

App web gratuita que te dice **cuántos riegos dar esta semana y de cuántas horas** en cada sector de tu finca, con el error medido a la vista. Sin cuentas, sin anuncios. En castellano y catalán.

**Abrir la app:** https://lependens.github.io/mi-riego/ · [Cómo funciona y cuánto se equivoca](https://lependens.github.io/mi-riego/info.html) · [Versió en català](#en-català)

Funciona en las Illes Balears y, en pruebas, en Andalucía, Extremadura, Murcia y Castilla-La Mancha (estas dos, desde que Capitulo-2 publica sus datos; previsto el 4 de enero de 2027). En Andalucía y Extremadura la lluvia pasada sale de pluviómetros, con su error medido; en Murcia y Castilla-La Mancha, de Open-Meteo y no se sabe cuánto se equivoca. Es una orientación: sigue el consejo técnico de tu finca.

## Qué hace

- El inicio dice de un vistazo qué zonas riegas hoy y cuántas horas; si hoy no toca, cuándo es el próximo riego.
- Sitúas la parcela en el mapa o por SIGPAC, que da su contorno y superficie, eliges el cultivo y dices cómo riegas (goteo, aspersión o a manta).
- Si hay varios cultivos, divides la parcela en zonas sobre la foto aérea: cortas con el dedo, marcas un recinto con puntos o partes de lo declarado en SIGPAC. Las zonas vecinas se pueden volver a unir. El dibujo dice con color y texto dónde toca regar hoy.
- Si no sabes qué suelo tienes, una guía con dibujos te lo dice: mojas un puñado de tierra, haces un rollo y tocas hasta dónde has llegado. Encima, la app dice qué suelos se han analizado cerca de tu parcela y, si casi todos coinciden, te propone ese. La ubicación no sale del móvil.
- Si tienes frutales sueltos que riegas con manguera, los marcas en el mapa con su símbolo, mides el caudal de la manguera con un cubo (de litros conocidos o pesándolo) y te dice cuántos minutos necesita cada uno. Un cronómetro te lleva de árbol en árbol, sin alarmas, y lo apunta en el cuaderno.
- Marcas si es regadío o secano. En secano no se calcula riego, pero puedes apuntar tareas y cosechas.
- La pantalla de cada parcela enseña primero el riego, el dibujo con la zona elegida resaltada, las necesidades, el agua del suelo y los días de riego. El resto se abre desde celdas con nombre corto: «Mi cultivo», «Instalación», «Suelo», «Agua del año»…
- Los días de riego, de lunes a domingo, están siempre a la vista con las horas de cada uno. Si la finca tiene un límite de litros al día, la app avisa cuando no cabe y propone qué días añadir. Las necesidades salen en litros por m², y los litros totales, en un desplegable.
- «Ver las últimas semanas» enseña hasta seis semanas seguidas: el agua que falta en el suelo, la lluvia y los riegos apuntados. Los datos semanales solo traen dos semanas, así que la app va guardando las demás en el móvil. No cambia la dosis.
- «Consumo (Kc)» enseña cómo cambia el Kc con las fechas y dónde estás hoy, y cuánto cambia al marcar la fase o la copa.
- Modo técnico, apagado de partida (se enciende en «Más»): la cuenta de la semana día a día, de dónde sale cada parámetro, y una ficha de cada cultivo con sus fuentes. Se envía, se imprime o se descarga. En «Mi criterio técnico» se pueden cambiar, zona a zona y con motivo y fecha, el Kc de los anuales, el agua que guarda el suelo, las raíces y p; sin valores propios, el riego no cambia.
- «Recortes del riego»: en cualquier cultivo de regadío, de qué fecha a qué fecha quieres dar menos agua y qué parte de la necesidad (ETc) cubres. En viña, almendro y olivo hay además recortes de ensayos publicados, con un mínimo que pones tú.
- También sirve para jardines: césped, flores, rastreras, aromáticas, arbustos o variado. Dices cuánta agua piden las plantas, cuánto suelo tapan y cómo es el sitio.
- Calcula lo que consume el cultivo, descuenta la lluvia caída y lo convierte en horas.
- En los cultivos anuales, enseña en qué día y fase están. Si ya cubren el suelo o has terminado, lo marcas y la dosis cambia.
- Si un riego es largo, propone repartirlo en más días. También puedes poner cuántas horas seguidas riegas como mucho, y lo parte en tandas. El agua de la semana no cambia.
- Si tienes pluviómetro, corriges la lluvia de cada día y la dosis cambia con ella.
- Apuntas lo que riegas, con un toque desde el inicio, corriges las horas si han sido otras, y te dice lo que falta. También suma el agua del año y, si tienes un límite, la que te queda. El cuaderno se descarga para Excel; no es el cuaderno oficial.
- El cuaderno se ve por meses: riegos, siembras, cosechas y las tareas que te pongas, con las atrasadas a la vista. Una tarea se puede pasar al calendario del móvil, que es quien avisa. Cada tarea admite nota y foto al crearla, y comentario y foto al cerrarla; las fotos no salen del móvil y van en la copia de seguridad.
- Agrupas las parcelas por finca y sacas una hoja con lo que toca cada día, para enviarla a quien riega o imprimirla.
- Cada finca tiene un resumen con el riego de hoy, la ET0 y la lluvia caída. Si activas el tiempo, añade la previsión por horas y a 7 días, con avisos de helada, lluvia y viento. Es solo informativa: no cambia el riego.
- Se instala en el móvil y abre sin cobertura con los últimos datos. Si no son de esta semana, no da ninguna cantidad. Cuando hay una versión nueva, avisa con un botón para actualizar. Todo se guarda en tu dispositivo ([privacidad](https://lependens.github.io/mi-riego/privacidad.html)).

## Errores medidos

Se mide el error de una semana de ET0 (el agua que pierden el suelo y las plantas) y de lluvia.

- **Dónde se ven:** en la app, en «¿Cómo lo calculamos?», con la zona de cada parcela.
- **De dónde salen:** de estudios publicados en [Capitulo-2](https://github.com/lependens/Capitulo-2). La app los lee de su [índice de datos](https://lependens.github.io/Capitulo-2/data/v1/indice.json), con el estudio de cada cifra. Aquí no se copian, para que no queden viejos.

Son errores de la ET0 y de la lluvia, **no de las horas de riego**: ese error no se ha medido.

## Qué no está validado

- Nada se ha comprobado todavía en campo, en una finca regada con la app.
- Duración de los cultivos anuales: la general de la FAO-56 según el mes de siembra. Al acabar, la app pregunta si el cultivo sigue en el campo.
- Raíz de los cultivos anuales, que crece desde los 15 cm, y límite a la lluvia que aprovechan (FAO-56, anexo 8). Por eso los resultados pueden no coincidir con los de la página de Capitulo-2, que lleva su propio cálculo.
- Árboles sueltos: los litros salen del ancho de la copa, no del marco. El coeficiente de «buena cosecha» (el doble del Kc, máximo 1,45) y el de «mantener» (0,5) vienen de fuentes que no coinciden entre sí, citadas en `arboles.js`; el 1,45 se apoya en un solo melocotonero. Llevar a la manguera lo que cabe en la poceta es decisión nuestra. La superficie de copa se resta a la zona donde están: cambia sus m² y los m³ del año, no las horas por riego, que salen del marco y los goteros.
- Horas seguidas de goteo que caben en las raíces: método del IFAPA para aguacate ([Martínez-Ferri y otros, 2021](https://www.juntadeandalucia.es/agriculturaypesca/ifapa/servifapa/registro-servifapa/32ee03ab-2ea6-489b-926f-0bb126945700/download)). En los demás cultivos usamos las raíces de la FAO-56: es una decisión nuestra, y en árboles de raíz profunda puede dar demasiadas horas.
- Agua guardada del invierno (apagada de partida): lo que dice el usuario o la lluvia y la ET0 de Open-Meteo sin corregir, desde el 1 de octubre. Cuenta la mitad y se puede cambiar. No está probada en campo ni se ha medido su error.
- Riego que sobra: lo que queda del riego apuntado la semana pasada (5 mm o más, un límite nuestro) se cuenta esta semana, hasta lo que cabe en el suelo. En aspersión y a manta se descuenta lo que pasa de las raíces (FAO-56, cap. 8); en goteo solo se avisa, porque lo que cabe en el bulbo es una estimación. Solo mira una semana atrás. No está probado en campo.
- Previsión del tiempo del resumen: viene de Open-Meteo y no hemos medido cuánto acierta. Los umbrales de los avisos (2 °C, 15 km/h, 5 mm) son orientativos.
- Ajuste por la copa del árbol, los 44 cultivos añadidos (FAO-56, IVIA y otras fuentes, citadas en `cultivos.js` y en la app) y el descuento del riego ya hecho.
- Algarrobo: Kc estimado, no medido. Parte de los valores de la [Dirección de Agricultura del Algarve](https://www.drapalgarve.gov.pt/images/destaques/Livro_WEB_Rega_Culturas.pdf) (Rosa, 2019), con su ahorro por goteo, y solo de abril a julio. El ajuste por copa es un supuesto nuestro. Níspero: no está, por no haber podido leer sus valores.
- Jardín (flores, rastreras, aromáticas, arbustos y variado): coeficientes estimados, no medidos, para mantener el aspecto. Salen del [método del coeficiente de jardín](https://www.mapa.gob.es/ministerio/pags/biblioteca/revistas/pdf_Hort/Hort_1995_108_117_127.pdf) (Horticultura 108, 1995) y de los [valores de la Universidad de California](https://ucanr.edu/site/center-landscape-urban-horticulture/using-ansi/asabe-s623-slide-estimate-landscape-water). La profundidad de sus raíces es un supuesto nuestro.
- Ajo: la FAO-56 no da la duración de sus fases; se usa la de la cebolla de otoño.
- Higuera: valores leídos en un estudio que cita el original, no en el original.
- Riego deficitario: recortes de ensayos de Extremadura, Andalucía y Cataluña, que pueden no valer igual en otras zonas. El envero parte del 1 de agosto, o de la fecha publicada si hay una a menos de 100 km, y se puede cambiar. Los recortes de «Mis fechas» no llevan ensayo detrás: los decide cada uno.
- Tipo de suelo: solo hay dos (franco arenoso y franco arcillo-limoso, de la FAO-56). La guía usa la [prueba del anillo de la FAO](https://www.fao.org/fileadmin/user_upload/GSP/GSDP/Field_exercises/New_Format_ES/P01a-Texture-Ring-ES.pdf); juntar en dos sus resultados es una decisión nuestra. En suelos muy arenosos o con muchas piedras, la app cuenta más agua guardada de la que hay.
- Suelo habitual de cada sitio: sale de análisis publicados a menos de 10 km ([CARBOSOL](https://doi.org/10.1594/PANGAEA.884517), muchos de monte) y, en Baleares, de los pliegos oficiales de sus vinos y de unos pocos análisis. El suelo cambia mucho en poca distancia: es una pista, no un dato de tu parcela.
- Marcos, goteros y caudales de partida: son ejemplos para rellenar el formulario.
- Limitaciones conocidas del cálculo: [PENDIENTE.md](PENDIENTE.md).

## Cómo colaborar

- **Regantes y técnicos:** contad qué falla o qué falta desde la app, en «Más» > «Dar mi opinión», o escribiendo a miriegoapp@gmail.com. También en [Issues](https://github.com/lependens/mi-riego/issues), que es público: no pongáis nombres ni la ubicación de una finca.
- **Código:** HTML, CSS y JavaScript sin dependencias ni compilación.

```
python -m http.server -d site 8000    # abre http://localhost:8000
python -m unittest discover -s tests  # necesita Python 3 y Node
```

Todo cambio va en un PR, con los textos en castellano y catalán y probado a 320 px de ancho. Al cambiar un fichero, sube su `?v=` en `index.html` y en `sw.js`: es lo que hace saltar el aviso de versión nueva. Las cifras de error salen siempre de un estudio de Capitulo-2.

| Fichero de `site/` | Qué hace |
|---|---|
| `balance.js` | Necesidad semanal de agua |
| `sectores.js` | De la necesidad a las horas de cada sector |
| `cultivos.js` | Consumo y raíz de cada cultivo, y ajuste por copa (FAO-56) |
| `goteros.js` | Revisión de goteros: caudal real y uniformidad |
| `arboles.js` | Árboles sueltos: litros, manguera y ruta |
| `cuaderno.js` | Riegos, abonados, cosechas, tareas y notas |
| `informe.js` | Informe de campaña y lo recomendado cada semana, con su hora y la versión de la app |
| `historia.js` | ET0 y lluvia de cada día, guardadas en el móvil para el balance de varias semanas |
| `epocas.js` | Meses habituales de siembra y cosecha por provincia (Ministerio de Agricultura) |
| `fotos.js` | Fotos de las tareas: se reducen y se guardan en el navegador |
| `tiempo.js` | Previsión del tiempo y avisos del resumen |
| `app.js`, `textos.js`, `app.css` | Pantallas y textos |
| `sw.js` | Apertura sin cobertura |
| `info.html`, `web/` | Página informativa y sus capturas, con datos de ejemplo |

El cálculo es de este repo y es independiente de Capitulo-2. De allí solo se leen los datos semanales, y son los únicos que entran en el cálculo, según su [contrato v1](https://github.com/lependens/Capitulo-2/blob/main/prototipo_web/CONTRATO_DATOS.md): las regiones, sus límites, los errores, los avisos y la atribución salen de `indice.json`, no del código. Una región nueva aparece sola. Un test comprueba cada día lo publicado.

El tiempo del resumen y la lluvia pasada se piden a [Open-Meteo](https://open-meteo.com/en/terms) desde el móvil, solo si se activan y con el punto redondeado a 1 km. Su API gratuita no admite cobros, suscripciones ni anuncios.

## Licencia

[AGPLv3](LICENSE). Lo que viene de Capitulo-2 conserva su aviso Apache 2.0 ([NOTICE](NOTICE)). Datos: «Información elaborada utilizando, entre otras, la obtenida del Sistema de Información Agroclimática para el Regadío. Ministerio de Agricultura, Pesca y Alimentación», © AEMET y Open-Meteo.com (CC BY 4.0). Mapas: © OpenStreetMap contributors y PNOA (© Instituto Geográfico Nacional, CC BY 4.0). Parcelas: SIGPAC (FEGA).

---

## En català

App web gratuïta que et diu **quants regs has de fer aquesta setmana i de quantes hores** a cada sector de la teva finca, amb l'error mesurat a la vista. Sense comptes ni anuncis. Funciona a les Illes Balears i, en proves, a Andalusia, Extremadura, Múrcia i Castella-la Manxa (aquestes dues, des que Capitulo-2 publica les seves dades; previst el 4 de gener de 2027). A les zones en proves no se sap quant s'equivoca la pluja. [Com funciona i quant s'equivoca](https://lependens.github.io/mi-riego/info.html?lang=ca).

**Errors mesurats:** es veuen a l'app, a «Com ho calculam?». Surten d'estudis publicats a [Capitulo-2](https://github.com/lependens/Capitulo-2) i es llegeixen del seu [índex de dades](https://lependens.github.io/Capitulo-2/data/v1/indice.json). Són errors de l'ET0 i de la pluja, no de les hores de reg.

**Què no està validat:** encara no s'ha comprovat res al camp. Tampoc el creixement de les arrels dels cultius anuals, l'ajust per la capçada, els 44 cultius afegits, els coeficients de jardí (estimats, no mesurats) ni el descompte del reg fet. És una orientació: segueix el consell tècnic de la teva finca.

**Com col·laborar:** explica què falla o què hi falta des de l'app, a «Més» > «Donar la meva opinió», o escrivint a miriegoapp@gmail.com. També a [Issues](https://github.com/lependens/mi-riego/issues), que és públic: no hi posis noms ni la ubicació d'una finca.
