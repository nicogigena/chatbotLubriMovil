# Bot de LubriMóvil Bahía

Bot de WhatsApp para el service mecánico a domicilio de LubriMóvil Bahía, con un hub de chats al estilo WhatsApp Web. Hecho en Google Apps Script.

- `Código.js`: webhook de Meta, lógica del bot, IA (Claude) para armar la ficha del auto, precio automático del service, transcripción de audios y lectura de fotos (Gemini), copia de adjuntos en Drive, mensajes programados, mails y funciones del hub.
- `Hub.html`: interfaz del hub (chats, ficha, aviso de 24 h con plantilla, resumen con IA, dictado, Pulir con IA, reacciones, mensajes programados, etiquetas, mensajes anteriores y números del mes).
- `Examencharla.js`: examen de la charla, escenario por escenario, con el mismo prompt que usa el bot.
- `Examen.js`: examen de autos (motores por modelo y año) contra la hoja `cars`.
- `Analisis.js`: análisis de chats con IA (errores del bot con hora y cita, en la hoja `Analisis_chats`).
- `tests/`: pruebas en Node con Google, WhatsApp y la IA simulados (`node tests/correr.cjs`).
- `config/`: copias de las hojas de configuración, sin datos de clientes.

Está vinculado con el proyecto de Apps Script por clasp (`.clasp.json`): `clasp pull` baja lo que está en el editor y `clasp push` sube lo del repo.
