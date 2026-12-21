# CLAUDE.md: bot de WhatsApp de LubriMóvil Bahía

Leé esto antes de tocar código.

## 1. Qué es

- **Qué es:** un bot de WhatsApp para LubriMóvil Bahía, el service mecánico a domicilio de Nico en Bahía Blanca. Más un **Hub**: una web app al estilo WhatsApp Web donde Nico ve los chats y contesta.
- **Stack:** Meta WhatsApp Cloud API, Google Apps Script (V8) y Google Sheets como base de datos. IA: Claude (Haiku conversa; Opus contesta el "turno del auto"; Sonnet es el respaldo). Gemini transcribe audios. Avisos por MailApp.
- **Qué hace el bot:** arma la ficha del cliente (modelo, año, motor, trabajo, zona), pone un semáforo (verde, amarillo, rojo), manda el precio del service si el auto está en la hoja `cars` con presupuesto, y le pasa el chat a Nico.
- El bot del consultorio de la Dra. Adriana Angel (`nicogigena/chatBotAdriAngelCardio`) nació de este y comparte la infraestructura: webhook, cola, hub, topes de gasto y avisos por mail.

## 2. Cómo trabajar con Nico

- Respondé siempre en español rioplatense.
- **Sin rayas largas** (el carácter U+2014), ni en respuestas, ni en comentarios, ni en textos para clientes.
- En respuestas largas o de análisis, abrí con **TLDR** y cerrá con **"Recomendación:"**.
- **Git: todo directo en `main`.** Commit y push siempre a `main`, sin ramas aparte, para que `git pull` en la compu de Nico no tenga sorpresas.
- No expliques cómo publicar (pegar archivos, nueva versión, disparadores) salvo que lo pida.
- Cuando cambie una regla de la hoja Reglas, pasale la regla completa, no solo la parte modificada.
- **Cada mensaje del bot se cobra:** al diseñar cualquier cosa nueva, contá cuántos mensajes salientes agrega. Una reacción no se cobra.
- **Antes de sumar una red, fijate si otra se puede ampliar.** Las redes están en la lista `REDES` y cada una deja su fila en la hoja Redes; `podaRedes` muestra las que no saltan.
- **Cada arreglo lleva su prueba,** con el caso real que falló y datos inventados. Antes de subir: `node tests/correr.cjs` (ver la sección 7).
- Si Nico pregunta qué pensás de una idea, opiná primero: no salgas a implementar.
- Los textos para clientes: con voseo, cortos y sin sonar a robot. El bot es el asistente y el trabajo lo hace Nico: nunca "hacemos", "lo hago" ni "tomo el trabajo".

## 3. Seguridad

- **Nunca al repo:** datos de clientes (nombres, teléfonos, patentes) ni filas de las hojas Chats, Mensajes o IA. En ejemplos y pruebas usá datos inventados.
- **Secretos solo en Propiedades del script:** `WA_TOKEN`, `VERIFY_TOKEN`, `ANTHROPIC_KEY`, `GEMINI_KEY`, `CLAVE_*`. Nunca en el código ni en una hoja.
- **Acceso al hub:** `isOwner_()` usa la lista blanca `HUB_USERS` si está cargada. Si no, compara el usuario activo con el efectivo, y eso solo protege con una implementación "ejecutar como yo". Si el hub pasa a "usuario que accede", `HUB_USERS` es obligatoria (en AdriAngel, sin ella entraba cualquier cuenta de Google).
- **Webhook:** `doPost` no puede verificar la firma de Meta. Con la propiedad `CLAVE_WEBHOOK`, el POST tiene que traer `?k=<clave>` en la URL (`webhookClaveOk_`); lo que llega sin ella se descarta y queda en Errores.

## 4. Archivos

Los archivos son los que baja `clasp pull` (por eso `.js` en vez de `.gs`). No agregues copias con otro nombre (por ejemplo `Code.gs` al lado de `Código.js`): `clasp push` subiría las dos y Apps Script falla por funciones repetidas. `.claspignore` sube solo `*.js`, `*.html` y `appsscript.json`.

| Archivo | Qué es |
|---|---|
| `Código.js` | Todo el bot: webhook (`doPost`, `doGet`), cola con candado, flujo de botones, IA (`iaFicha_`, `systemIA_`), cotización, recordatorios, audios y las funciones `hub*`. |
| `Hub.html` | El hub (HTML, CSS y JS en un solo archivo). Lo sirve `doGet`. |
| `Examencharla.js` | Examen de la charla: unos 60 escenarios contra la IA real con el mismo prompt del bot. Entradas: `charlaExamen`, `charlaOpusDondeFalla`, `charlaRepaso` (propiedad `CH_SOLO`). Resultado en las hojas `Charla_examen` y `Charla_resumen`. |
| `Analisis.js` | Análisis de chats con IA: `analisisChats` manda cada chat del día a Sonnet y deja los errores del bot, con hora y cita, en la hoja `Analisis_chats` (resumen por día en `Analisis_resumen`). Ver la sección 5. |
| `Examen.js` | Examen de autos: le pregunta a cada modelo los motores de cada auto de la hoja `cars` y los compara. Entrada: `examenAutos`. |
| `appsscript.json` | Manifiesto: zona horaria de Buenos Aires, V8, web app pública (es la del webhook). |
| `tests/` | Pruebas en Node, fuera de Apps Script (sección 7). Los archivos son `.cjs` para que clasp no los suba nunca. |
| `config/` | Copias de las hojas Reglas, Conocimiento y Textos (`configExportar`) y `reglas_propuestas.md`. Nunca datos de clientes. Ver `config/LEEME.md`. |

## 5. Cómo está armado

- **Estados del chat:** `bot` (menú), `ficha` (la IA pide datos), `zona` (anuncios en modo zona), `humano` (atiende Nico, el bot calla). Un chat `humano` vuelve al bot a las 48 h sin actividad.
- **Candado y cola:** todo lo que toca la planilla corre con `LockService`. Si el candado está ocupado, el webhook va a la hoja `Cola` y lo procesa el disparador `colaWebhook` (cada minuto). Nunca se pierde un mensaje.
- **Espera:** el bot espera `ESPERA_SEG` (5 s) antes de contestar un texto, por si el cliente manda varios mensajes seguidos (`iaDiferida_`).
- **Textos fijos:** viven en la hoja `Textos`. En el código, `TXT` solo trae los nuevos de cada versión: `setup` los agrega a la hoja si faltan.
- **La IA no decide sola:** el código no le cree el `listo` si faltan datos, frena montos que no estén en la hoja Conocimiento, y decide cuándo contesta Opus (la primera vez que aparece el auto).
- **Gasto:** cada llamada queda en la hoja `IA`. Hay tope mensual (`IA_TOPE_USD`) y tope por cliente por día; al llegar, el bot sigue con el flujo fijo.
- **Fotos y audios (Gemini):** `doPost` corre `prepararMedia_` ANTES de tomar el candado: transcribe audios (`transcribirAudio_`), lee fotos y PDF (`analizarFoto_`: tipo de foto y datos del auto, nunca datos personales) y copia el archivo a Drive (`guardarAdjunto_`). Todo queda en caché y `onInbound_` solo lo lee. La foto leída le llega a la IA como texto ("📷 [foto leída automáticamente: ...]"); las de tipo `otra` o `documento` pasan a Nico como antes.
- **Ahorro de mensajes:** `botText_` parte en "||" y junta lo corto (`juntarPartes_`, `PARTIR_MAX`); el precio se pega al mensaje con botones (`PARTIR_BOTONES`). Un "gracias" u "ok" después de un mensaje del bot sin pregunta se contesta con una reacción 👍, que no se cobra (`soloCortesia_`, `REACCION_CORTESIA`).
- **Hub:** dictado (`hubTranscribir`), Pulir con IA (`hubPulirMensaje`, Sonnet), reacciones (`hubReaccionar`), audios de Nico (🎙️, `hubSendAudio`: sube el archivo con `subirMediaWA_` y lo manda; WhatsApp solo entrega audios ogg/opus de forma confiable (el mp4 de Chrome sube bien pero falla al entregar): el hub graba webm y lo pasa a ogg sin recodificar (`webmAOgg`), y así llega como nota de voz. El marco de Apps Script no tiene permiso de micrófono: se graba en una ventanita que abre el hub con `window.open`, que sí lo tiene), PDF de Nico (📎, `hubSendPdf`; el texto de la caja va como pie del PDF; audios y PDF comparten `enviarMediaNico_`), mensajes programados (hoja `Programados`, los manda `colaWebhook` con `enviarProgramados_`) y un cartel si la implementación quedó atrás del código guardado (`hubVersiones`).
- **No perder clientes:** mail si un chat tuyo tiene un mensaje sin leer hace `SIN_RESPUESTA_HS` (`sinRespuesta_`, en la vuelta de cada hora); espera larga si el cliente avisa que sigue escribiendo (`seVieneMas_`, `ESPERA_LARGA_SEG`); "ya te dije" busca los datos en charlas anteriores antes de llamar a la IA (`recuperarDicho_`); si se traba o se enoja se le ofrece pasar con Nico, y si pide hablar con Nico pasa directo (`frustracion*`, `PIDE_NICO_RE`). La detección de frustración no incluye "no funciona" ni "no sirve" sueltos: en un taller describen la falla del auto.
- **Planilla:** `writeChat_` pasa todo por `sinFormula_` (un texto que empieza con = + - @ va con apóstrofo) y no escribe la última columna, `etiqueta`, que solo cambia `hubSetEtiqueta`. Las columnas nuevas de Chats van siempre antes de `etiqueta`. Los errores que no se pudieron anotar quedan en la caja negra (`cajaGuardar_`) y `colaWebhook` los pasa a Errores.
- **Mensajes armados (`plantilla`):** cuando la IA marca `focos` o `vtv` (inspección pre-VTV), la primera vez sale el texto fijo de la hoja Textos (`focos_precio`, `vtv_precio`) en lugar de su respuesta. Esos trabajos no piden el motor (`sinMotor_`) ni pasan por la cotización de `cars`. Pre-VTV sigue con `vtv_zona` o `vtv_auto` según lo que falte.
- **Zonas (3.19):** la hoja `Zonas` se llena sola con las zonas que dicen los clientes (`anotarZona_`): suma una consulta y la fecha, o agrega la fila si no está ni como alias. Un chat cuenta una vez por zona cada 12 h. Como la hoja nunca queda vacía, el modo zona de los anuncios acepta cualquier zona y deriva a Nico solo las marcadas `atiende = no`.
- **No repetir (3.25):** el recordatorio sale una sola vez por charla (`recordatorio_ts` contra `sesion_ts`) y solo si el último mensaje del bot dejó una pregunta o botones (`ultimoBotPregunta_`). Un "por ahora no" o "más adelante te aviso" en la ficha se despide con `focos_no` y el chat vuelve a `bot`, sin IA (`ahoraNo_`; el "por ahora no" solo vale únicamente si el bot no había preguntado, porque puede ser la respuesta a "¿pierde aceite?"). Si la IA repite lo último que salió y no pregunta nada, va 👍 en vez del texto y el chat vuelve a `bot` (`repiteUltimo_`). Un "si si" o "bueno" después de un mensaje sin pregunta ni botones también es cortesía (`CORTESIA_SI`).
- **Redes (3.26):** cada red deja una fila en la hoja `Redes` (`red_`; lista y descripción en `REDES`): `promesa_sin_aviso` (la IA dice que Nico le escribe sin marcar `listo` ni `derivar`: el chat pasa a Nico igual, `promesaSinCierre_`), `sticker` (no recibe el menú ni llama a la IA), `no_soportado` (lo que WhatsApp no le pasa al bot se contesta una vez cada 6 h), `maquina` ("¿hablo con una máquina?" en la ficha: texto `soy_asistente` y pasa a Nico) y las que ya había (`listo_sin_datos`, `monto_no_listado`, `duda_auto`, `cortesia`, `ahora_no`, `repite_ultimo`, `boton_viejo`, `ya_dijo`, `frustracion`, `pide_nico`). `podaRedes` arma `Poda_redes` con cuántas veces saltó cada una. Los errores técnicos siguen en Errores: `ult_cache_vacia` es la caché sin el último mensaje del cliente (`ultimoMid_` toma `ultimo_in_id` del chat; antes la respuesta se descartaba en silencio).
- **Propiedades y hoja Config (3.27):** `prop_` lee todas las propiedades juntas una vez por ejecución (`PROPS_MEMO`) y `ss_` abre la planilla una sola vez (`SS_MEMO`). Si la clave no está en Propiedades, sale de la hoja `Config` (clave, valor), con copia de respaldo en la propiedad `CONFIG_COPIA` por si la planilla no responde. Solo de Propiedades: secretos, `HUB_USERS`, `NOTIFY_EMAIL`, `PHONE_ID` (`PROP_QUEDA_RE`). Lo que escribe el código se lee siempre en el momento (`PROP_FRESCA_RE`): si sumás una propiedad que el código escribe, agregala ahí. `propiedadesAConfig` pasa a la hoja las que pueden vivir ahí (el editor deja cargar hasta 50).
- **Gasto de IA (3.27):** `gastoSumar_`. Los exámenes y el análisis de chats suman en `IA_GASTO_EXTRA_<mes>` y no cuentan para el tope del mes, que es el gasto de los chats.
- **Consultas a medias (3.28):** a las 20 h (`A_MEDIAS_HORA`) sale un mail con los chats del día que quedaron en `ficha` o `zona` sin llegar a Nico (`consultasAMedias_`, desde `recordatorios`). No manda nada por WhatsApp. `A_MEDIAS` = no lo apaga.
- **Análisis de chats (3.29, `Analisis.js`):** `analisisChats` analiza los días de `ANALISIS_FECHAS` (vacío = ayer) en lotes de 4 minutos que se relanzan solos. A la IA no le van el nombre ni el teléfono. Cada hallazgo trae lo que el bot registró en Redes y Errores a 3 minutos de esa hora. `MODELO_ANALISIS` (sonnet por defecto), `ANALISIS_DIARIO` = si (corre cada mañana) y `ANALISIS_MAIL` = si (manda el resumen), los dos apagados por defecto.
- **Hub (3.30):** el 📎 manda fotos (JPG o PNG; webp y las pesadas se pasan a JPG en el navegador), PDF, Word y Excel (`hubSendArchivo`; `hubSendPdf` queda para un hub más viejo). Acciones de fondo (`deFondo` en `Hub.html`): tomar el chat, etiqueta y fijar cambian al instante, dicen "Guardando…", reintentan una vez y vuelven atrás si fallan. Lo que manda mensajes no se reintenta nunca. **Toda acción nueva del hub que no mande mensajes va con `deFondo`.** Al abrir un chat el punto verde se va y una lista vieja no lo repone (`LEIDO_PEND`); si el servidor no pudo marcarlo leído, `hubMessages` devuelve `reintentar`.
- **Esquema de la IA:** `iaTool_`. Con `IA_REQUERIDOS` = si los datos de la ficha son obligatorios en la herramienta (apagado: probar antes con `charlaExamen`, que usa la misma función).
- **Chats fijados (3.24):** 📌 en el encabezado (`hubFijar`). Se guardan en la propiedad `FIJADOS` (lista de números, hasta 30), no en la hoja Chats, para que `writeChat_` no los pise. `hubChats` manda `fijado` con el lugar (1 = arriba, 0 = no).
- **Hub (3.18):** etiquetas por chat (`ETIQUETAS`), "Que responda el bot" (`hubDevolverResponder`), cargar mensajes anteriores (`hubMessagesAntes`) y los números del mes (botón 📊, `hubMetricas`).
- **Drive:** la copia de adjuntos usa `DriveApp`. Al sumar un servicio de Google nuevo, hay que autorizarlo una vez desde el editor antes de publicar: si no, el webhook falla entero.
- **Versión:** `BOT_VERSION` en `Código.js`. Subila en cada cambio.

## 6. Publicar

- clasp tiene varias cuentas en la compu de Nico: la de este bot es `lubrimovilbahia@gmail.com` (`--user lubri`); la de por defecto es la de AdriAngel. Todo comando de clasp de este repo lleva `--user lubri` (los `.bat` lo usan con `CU`).
- `guardar.bat`: `git pull` de `main` y `clasp push` (sube el código al editor, sin deploy).
- `publicar.bat`: lo mismo y además crea una versión y deploya. Lee los IDs de `ids.bat` (`set WH=...`, `set APP=...`), que **no va al repo**: el repo es público y con el ID del webhook cualquiera le puede mandar mensajes falsos al bot (`doPost` no verifica firma).
- Si `WH` y `APP` son iguales (webhook y hub en la misma implementación), publica una sola. Si son distintos, el hub sale con el manifiesto cambiado a `MYSELF` (Solo yo). Nunca `USER_ACCESSING` con el `isOwner_()` actual.

## 7. Pruebas

```bash
node tests/correr.cjs          # todas las pruebas (no hace falta instalar nada)
node tests/hub.navegador.cjs   # el hub en un navegador de verdad (necesita Playwright)
```

- `tests/bot.cjs` es el arnés: carga `Código.js` en Node con Google simulado (planilla en memoria, caché, propiedades, candado, mails) y con WhatsApp y la IA de mentira. Una prueba hace entrar un mensaje por `doPost` (`b.entra`), carga lo que va a contestar la IA (`b.ia.push`) y mira qué salió (`b.salio`, `b.chat`, `b.redes`, `b.mails`).
- Cada archivo `*.prueba.cjs` cubre un tema: `redes`, `config`, `amedias`, `analisis`, `hubservidor`.
- El reloj de las pruebas arranca un martes a las 10 de la mañana y se mueve con `b.avanzar(ms)`. `b.ejecucion()` simula una ejecución nueva (en Apps Script las variables globales arrancan de cero cada vez).
- Lo que no se puede probar en Node (la IA real, WhatsApp, la planilla real) se prueba con `charlaExamen` y con un número de prueba (`MODO_PRUEBA`, `CLAVE_REINICIAR`).
- Datos siempre inventados: nunca un teléfono, un nombre ni una charla real.

