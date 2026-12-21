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
| `Examen.js` | Examen de autos: le pregunta a cada modelo los motores de cada auto de la hoja `cars` y los compara. Entrada: `examenAutos`. |
| `appsscript.json` | Manifiesto: zona horaria de Buenos Aires, V8, web app pública (es la del webhook). |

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
- **Chats fijados (3.24):** 📌 en el encabezado (`hubFijar`). Se guardan en la propiedad `FIJADOS` (lista de números, hasta 30), no en la hoja Chats, para que `writeChat_` no los pise. `hubChats` manda `fijado` con el lugar (1 = arriba, 0 = no).
- **Hub (3.18):** etiquetas por chat (`ETIQUETAS`), "Que responda el bot" (`hubDevolverResponder`), cargar mensajes anteriores (`hubMessagesAntes`) y los números del mes (botón 📊, `hubMetricas`).
- **Drive:** la copia de adjuntos usa `DriveApp`. Al sumar un servicio de Google nuevo, hay que autorizarlo una vez desde el editor antes de publicar: si no, el webhook falla entero.
- **Versión:** `BOT_VERSION` en `Código.js`. Subila en cada cambio.

## 6. Publicar

- clasp tiene varias cuentas en la compu de Nico: la de este bot es `lubrimovilbahia@gmail.com` (`--user lubri`); la de por defecto es la de AdriAngel. Todo comando de clasp de este repo lleva `--user lubri` (los `.bat` lo usan con `CU`).
- `guardar.bat`: `git pull` de `main` y `clasp push` (sube el código al editor, sin deploy).
- `publicar.bat`: lo mismo y además crea una versión y deploya. Lee los IDs de `ids.bat` (`set WH=...`, `set APP=...`), que **no va al repo**: el repo es público y con el ID del webhook cualquiera le puede mandar mensajes falsos al bot (`doPost` no verifica firma).
- Si `WH` y `APP` son iguales (webhook y hub en la misma implementación), publica una sola. Si son distintos, el hub sale con el manifiesto cambiado a `MYSELF` (Solo yo). Nunca `USER_ACCESSING` con el `isOwner_()` actual.
