# config/: copias de las hojas de configuración

Acá van las copias de las hojas **Reglas**, **Conocimiento** y **Textos** de la planilla del bot (`reglas.csv`, `conocimiento.csv`, `textos.csv`), para que quien toque el código pueda leer el prompt y los textos fijos. La planilla es la fuente de verdad: cuando cambia una hoja, se actualiza la copia.

- **Cómo se sacan:** corré `configExportar` desde el editor de Apps Script. Deja los tres archivos en la carpeta de Drive "Config del bot (copia para el repo)"; bajalos a esta carpeta.
- **Antes de subirlos, miralos:** el repo es público. `configExportar` tapa mails, teléfonos y números largos (un CBU), pero un alias de pago o un dato escrito de otra forma no lo puede detectar.
- **Nunca van acá** las hojas Chats, Mensajes, IA, Redes, Errores ni Analisis_chats: tienen datos de clientes.
- `reglas_propuestas.md`: reglas generales tomadas del bot de AdriAngel y adaptadas a LubriMóvil, para comparar con las de la hoja Reglas.
