/**
 * LubriMóvil Bahía: bot de WhatsApp + Hub de chats (estilo WhatsApp Web)
 *
 * Propiedades del script (Configuración del proyecto > Propiedades del script):
 *   WA_TOKEN      token de acceso de WhatsApp (el permanente)
 *   PHONE_ID      Identificador del número de teléfono
 *   VERIFY_TOKEN  el mismo texto que pusiste en el webhook de Meta
 * Opcionales:
 *   NOTIFY_EMAIL  mail donde recibís los avisos (por defecto, tu cuenta de Google)
 *   HUB_URL       link de la implementación "Solo yo" (para ponerlo en los mails)
 *   SHEET_ID      se completa solo la primera vez
 *   CARS_SHEET_ID ID de la planilla donde está la hoja "cars" (la lista de autos que se le pasa a la IA). Sin esto el bot funciona igual
 *   GEMINI_KEY    clave de Google AI Studio (plan pago) para transcribir audios. Sin esto, los audios te llegan a vos como siempre
 *   ESPERA_SEG    segundos que espera el bot antes de contestar un texto, por si el cliente manda varios mensajes seguidos (por defecto 5, 0 = enseguida)
 *   IA_TECNICO    modelo que contesta el turno en que aparece el auto (una vez por charla): opus (por defecto), sonnet u off. Con IA_MODELO=opus no hace falta: ya conversa Opus
 *   IA_RESPALDO   modelo que reintenta si el principal falla (caída o saturación de Anthropic): sonnet (por defecto), opus u off
 *   PLANTILLA_CONTINUAR  nombre de la plantilla aprobada en Meta para escribir pasadas las 24 h (por defecto aviso_continuar)
 *   PLANTILLA_IDIOMA     idioma con que la aprobaste: es_AR (por defecto) o es
 *   CLAVE_REINICIAR  palabra que, mandada sola por WhatsApp, reinicia ese chat de cero (como el botón Reiniciar de prueba). Vacía = apagada
 *   CLAVE_OTRODIA    palabra que vuelve el chat al bot manteniendo ficha y zona (como Reiniciar sin borrar). Vacía = apagada
 *   COTIZAR       precio automático del service desde la hoja cars (columnas carID y presupuesto): on (por defecto), sombra (solo te lo muestra a vos) u off
 *   CLAVE_WEBHOOK clave que tiene que traer la URL del webhook en Meta (...exec?k=CLAVE). Sin ella, cualquiera con la URL le podía mandar mensajes falsos al bot. Vacía = no se pide
 *   AUDIO_MAX_KB  tope para transcribir un audio (por defecto 1500 KB, unos 15 minutos). Más largo te llega sin transcribir
 *   FOTOS         lectura de fotos con Gemini (cédula, tablero, etiqueta de service): on (por defecto) u off. Necesita GEMINI_KEY
 *   GEMINI_VISION_MODELO  modelo que lee las fotos (por defecto gemini-3.8-flash)
 *   REACCION_CORTESIA     emoji con que el bot reacciona a un "gracias" u "ok" en vez de contestar (por defecto 👍, no = apagado)
 *   PARTIR_MAX    los mensajes seguidos del bot se juntan en uno si entran en esta cantidad de letras (por defecto 400; 1 = no se juntan)
 *   PARTIR_BOTONES  idem para pegar un mensaje al que lleva botones (por defecto 1000; 1 = no se pega)
 *   PULIR_MODELO  modelo del botón Pulir del hub: sonnet (por defecto), haiku u opus
 *   ADJ_GUARDAR   copia en Drive de fotos, audios y archivos de los clientes: si (por defecto) o no. La carpeta queda en ADJ_FOLDER_ID (se crea sola)
 *   SIN_RESPUESTA_HS  si un chat tuyo tiene un mensaje sin leer hace estas horas, te llega un mail de recordatorio (por defecto 3; 0 = apagado)
 *   ESPERA_LARGA_SEG  espera cuando el cliente avisa que sigue ("un momento", "ya te paso") o deja la frase cortada (por defecto 20, entre 10 y 30)
 *   FRUSTRACION   si el cliente se traba o se enoja con el bot, se le ofrece pasar con vos: on (por defecto) u off
 *   ETIQUETAS     etiquetas de los chats en el hub, separadas por coma (por defecto: Presupuesto enviado, Agendado, Hecho, Perdido)
 *   MSG_COSTO_USD y MSG_GRATIS  para los números del hub: costo de cada mensaje que sale (por defecto 0.026) y gratis por mes (por defecto 1000)
 *   HUB_USERS     mails que pueden abrir el hub, separados por coma. Vacía = solo la cuenta dueña (implementación "Solo yo"). Si el hub pasa a "usuario que accede", cargala sí o sí
 *
 * Disparadores: corré instalarDisparadores() una vez a mano (recordatorio a quien dejó la ficha a medias; cola de mensajes y mensajes programados, cada minuto).
 *
 * Estados de cada chat:
 *   bot     atiende el bot (menú de botones)
 *   ficha   el bot pidió los datos del auto y espera la respuesta
 *   humano  atendés vos desde el hub, el bot no contesta
 */

const BOT_VERSION = '3.31.0'; // se ve abriendo la URL pública del bot en una ventana de incógnito
const API_VERSION = 'v27.0'; // usá la misma versión que ya te funciona
const TZ = 'America/Argentina/Buenos_Aires';
const VENTANA_MS = 24 * 3600 * 1000;      // ventana de atención de WhatsApp
const VOLVER_A_BOT_MS = 48 * 3600 * 1000;
const SEGUIR_CHARLA_MS = 2 * 3600 * 1000;  // si el cliente vuelve a escribir antes de esto (por ejemplo después de "Solo buscaba info"), sigue la misma charla con su ficha // un chat "humano" vuelve al bot tras 48 h sin actividad
const NOTIF_MIN_MS = 10 * 60 * 1000;      // mínimo entre avisos por mail de un mismo chat
const MAX_FILAS_LECTURA = 4000;           // cuántas filas recientes se leen de la hoja Mensajes
const TARDE_MS = 3000;                    // un mensaje mandado antes o hasta 3 s después de un mensaje del bot se escribió sin leerlo

const H_MSG = ['ts', 'wa_id', 'dir', 'autor', 'tipo', 'texto', 'msg_id', 'estado', 'media_id', 'fecha', 'adjunto']; // estado de un mensaje del cliente: reac:👍 si se le reaccionó. adjunto: id del archivo en Drive
const H_CHAT = ['wa_id', 'nombre', 'estado', 'ultimo_ts', 'ultimo_texto', 'no_leidos', 'ultimo_in_ts', 'ultima_notif_ts', 'ultimo_in_id', 'origen', 'zona', 'ficha', 'ia_turnos', 'sesion_ts', 'plantilla', 'auto_ia', 'datos', 'recordatorio_ts', 'cola', 'aviso', 'aviso_ts', 'historial', 'cotiz', 'sinresp_ts', 'etiqueta'];
// sinresp_ts: cuándo te llegó el recordatorio de "sin respuesta". etiqueta: la pone el hub y va SIEMPRE última (writeChat_ no la pisa)
// cola: mensajes tuyos guardados hasta que el cliente responda al aviso. aviso: enviado | perdido. historial: consultas anteriores que ya te llegaron
const LOCK_ESPERA_MS = 25000;             // cuánto espera un mensaje el candado antes de pasar a la hoja Cola (no se pierde: lo procesa el disparador)
const COLA_HOJA = 'Cola';
const COLA_VALIDA_MS = 7 * 24 * 3600 * 1000; // si el cliente responde el aviso después de esto, tu mensaje guardado ya no sale (te avisa)

// Los textos fijos del bot viven en la hoja "Textos" (clave, texto). Acá solo van los textos NUEVOS que traiga una versión:
// setup los agrega a tu hoja si no están, y después se editan ahí.
const TXT = {
  escuchando: 'Escuchando tu audio... 🎧',
  domicilio: 'Te comento por si acaso. El servicio es a domicilio, así no tenés que preocuparte por traslados ni esperas, podés ver todo el proceso y conocer los insumos.',
  recordatorio: 'Hola! Quedó a mitad de camino la consulta por tu auto. Cuando puedas, pasame lo que falta y te armo el presupuesto 🙂',
  aviso_plantilla: 'Hola, te escribe Nico de LubriMóvil Bahía por la consulta que me hiciste por WhatsApp. Tengo una respuesta para vos, ¿seguimos por acá? [Sí, dale | Ya no, gracias]', // lo que dice la plantilla aprobada, para verlo en el hub
  // Inspección pre-VTV: sale tal cual la primera vez que la IA detecta el pedido (plantilla vtv), seguido de vtv_zona o vtv_auto según lo que falte
  vtv_precio: 'La inspección pre-VTV a domicilio incluye revisión completa e informe del estado general 🚗\n\nSe revisan 21 puntos clave del vehículo* 💡\n\n💵 Costo: $30.000\n*No incluye diferencia de frenado en ruedas traseras',
  vtv_zona: '📍 ¿De qué zona sos?',
  vtv_auto: '¿Qué auto es y de qué año?',
  // Anuncio con el mensaje armado de focos o pre-VTV en mensaje_inicial: lo que se pide después (sin el motor, que esos trabajos no necesitan)
  pedir_auto_corto: 'Pasame qué auto es, de qué año y de qué zona sos.',
  pedir_auto_anio: '¿Qué auto es y de qué año?',
  aviso_no: 'Dale, gracias por avisar. Si más adelante lo necesitás, escribí por acá.',
  audio_vacio: 'No se escuchó nada en el audio 🙂 ¿Me lo mandás de nuevo o me lo escribís?',
  frustracion: 'Perdón si me enredé 🙏 ¿Querés que te pase con Nico?',
  no_soportado: 'No pude abrir lo que me mandaste 🙂 ¿Me lo escribís o me lo mandás como foto?', // un tipo de mensaje que WhatsApp no le pasa al bot: sale una vez cada 6 h
  soy_asistente: 'Soy el asistente virtual de LubriMóvil 🙂 Te paso con Nico, que te escribe en cuanto pueda.', // preguntó si habla con una máquina
  // {auto}, {monto} e {incluye} los completa el bot con la hoja cars. || separa mensajes (el último lleva los botones)
  cotizacion: 'Bien, te comento por si acaso. El servicio es a domicilio, así no tenés que preocuparte por traslados ni esperas, podés ver todo el proceso y conocer los insumos.||Se trabaja solo con insumos homologados y de primera línea, y se entrega un informe al finalizar.\n\n💵 Service 10k - {auto}: {monto}\nIncluye: {incluye}\n\n💳 Se aceptan todos los medios de pago. Efectivo 10% menos.'
};
// Si falta una clave en la hoja, el bot manda esto y te avisa por mail cuál falta.
const TXT_RESPALDO = 'Gracias por escribir. Nico te responde en cuanto pueda.';

// Si el primer mensaje trae alguna de estas palabras, el bot se salta el menú y pide los datos del auto.
// (Los leads que vienen de un anuncio de Click to WhatsApp se detectan solos, sin palabra clave.)
const MODO_ANUNCIO_NUEVO = 'silencio'; // modo que se asigna a un anuncio nunca visto (silencio | ficha | menu)
const H_ANUNCIOS = ['source_id', 'titulo', 'modo', 'consultas', 'ultima_vez', 'mensaje_inicial'];
// --- IA (se activa sola cuando cargás la propiedad ANTHROPIC_KEY; sin clave el bot usa el flujo fijo) ---
// Para cambiar de modelo, cambiá solo esta palabra: 'haiku', 'sonnet' u 'opus'. El código usa el nombre técnico y los precios que corresponden.
// (También se puede cambiar sin tocar el código con la propiedad IA_MODELO. Los precios solo sirven para estimar el gasto de la hoja IA y el tope mensual.)
const IA_ELEGIDO = 'haiku';
const IA_MODELOS = {
  // tope_mes: gasto mensual (USD) en que la IA se apaga, pensado para unos 100 chats por mes con ese modelo (propiedad IA_TOPE_USD lo cambia).
  // usd_cliente_dia: gasto máximo (USD) por número en 24 h, unas 10 a 15 llamadas (propiedad LIMITE_USD_CLIENTE_DIA lo cambia).
  // Con Haiku los topes son más altos porque incluyen el turno del auto que contesta Opus (IA_TECNICO), unos US$0,05 por charla.
  haiku:  { id: 'claude-haiku-5-5',  usd_in: 0.10, usd_cw: 0.125, usd_cr: 0.01, usd_out: 0.50, tope_mes: 8,  usd_cliente_dia: 0.20 },  // prompts de hasta 100.000 tokens
  sonnet: { id: 'claude-sonnet-5-5', usd_in: 2,    usd_cw: 2.50,  usd_cr: 0.10, usd_out: 10,   tope_mes: 10, usd_cliente_dia: 0.25 },
  opus:   { id: 'claude-opus-5-5',   effort: 'medium', usd_in: 4,    usd_cw: 5,     usd_cr: 0.20, usd_out: 20,   tope_mes: 25, usd_cliente_dia: 0.40 }
};
function topeMes_() { return Number(prop_('IA_TOPE_USD')) || iaModelo_().tope_mes; }
/** Modelo que reintenta cuando el principal falla. Nunca el mismo que el principal. */
function iaRespaldo_() {
  const k = String(prop_('IA_RESPALDO') || 'sonnet').toLowerCase().trim();
  if (k === 'off' || k === 'no') return null;
  const m = IA_MODELOS[k] || IA_MODELOS.sonnet;
  return m.id === iaModelo_().id ? null : m;
}
function iaModelo_() {
  const k = String(prop_('IA_MODELO') || IA_ELEGIDO).toLowerCase().trim();
  return IA_MODELOS[k] || IA_MODELOS.haiku;
}
const IA_MAX_TURNOS = 6;                  // preguntas máximas de la IA por conversación
const IA_MAX_TOKENS = 3000;               // el modelo piensa antes de contestar y eso también consume tokens de salida
const IA_HISTORIAL = 12;                  // últimos mensajes que ve la IA
// modelo_enviado: el que pidió el script. modelo_respuesta: el que la API dice que respondió (es la prueba). cache_leido/cache_escrito: tokens del prompt que salieron del caché. rol: conversación o turno del auto.
const H_IA = ['ts', 'wa_id', 'tokens_in', 'tokens_out', 'usd', 'ok', 'detalle', 'modelo_enviado', 'modelo_respuesta', 'cache_leido', 'cache_escrito', 'rol', 'fecha', 'mensaje'];
// Límites por cliente. Solo rigen con el modo prueba apagado (propiedad MODO_PRUEBA distinta de "si"). Se cambian con las propiedades LIMITE_MSG_HORA y LIMITE_IA_DIA.
const LIMITE_MSG_HORA = 30;   // mensajes de un mismo número por hora; pasado eso el bot deja de contestarle y te avisa
const LIMITE_IA_DIA = 15;     // llamadas a la IA por número en 24 h; pasado eso sigue el flujo fijo y te deriva
const H_ERRORES = ['fecha', 'wa_id', 'origen', 'codigo', 'detalle'];
const H_REDES = ['fecha', 'wa_id', 'red', 'detalle'];
/**
 * Las redes del código: los casos en que el código corrige, frena o reemplaza lo que harían la IA o el flujo. Cada vez que una salta queda una fila
 * en la hoja Redes (red_), para saber cuáles sirven y cuáles no saltan nunca (podaRedes). No son errores: los errores van a la hoja Errores.
 * Antes de sumar una red, fijate si otra se puede ampliar. Si sumás una, sumala acá: una que no esté en la lista queda igual anotada y podaRedes la marca.
 */
const REDES = {
  ahora_no: 'Dijo "por ahora no" o "más adelante te aviso": despedida fija y el chat vuelve al bot, sin IA',
  boton_viejo: 'Tocó un botón de un mensaje anterior o dos veces el mismo: se ignora',
  cortesia: 'Un "gracias", "ok" o "si si" después de un mensaje sin pregunta: reacción en vez de texto',
  duda_auto: 'La IA quiso derivar por un auto que no le cierra: primero se le pregunta al cliente',
  frustracion: 'Se trabó o se enojó: se le ofrece pasar con Nico',
  listo_sin_datos: 'La IA dio la ficha por lista y faltaban datos: se piden',
  maquina: 'Preguntó si habla con una máquina o con una persona: se le dice la verdad y pasa con Nico',
  monto_no_listado: 'La IA nombró un monto que no está en la hoja Conocimiento: no se manda y pasa a Nico',
  no_soportado: 'Mandó algo que WhatsApp no le pasa al bot: se le pide que lo escriba (una vez cada 6 h)',
  pide_nico: 'Pidió hablar con Nico en medio de la ficha: pasa directo',
  promesa_sin_aviso: 'La IA le dijo que Nico le escribe (o que ya tiene todo) sin cerrar la ficha: el chat pasa a Nico igual',
  repite_ultimo: 'La IA repitió lo último que salió sin preguntar nada: reacción en vez de texto',
  sticker: 'Mandó un sticker: no se manda el menú ni se llama a la IA',
  ya_dijo: 'Dijo "ya te dije": se buscan los datos en las charlas anteriores antes de llamar a la IA'
};
function red_(wa, red, detalle) {
  try { sheet_('Redes').appendRow([new Date(), String(wa || ''), red, short_(detalle, 200)].map(sinFormula_)); }
  catch (e) { console.error('red ' + red + ': ' + e); }
}
/**
 * Correla a mano desde el editor: arma la hoja Poda_redes con cuántas veces saltó cada red en los últimos días (30 por defecto, podaRedes(60) para otro plazo).
 * Arriba las que no saltaron nunca (candidatas a sacar), después las demás de más a menos.
 */
function podaRedes(dias) {
  dias = Number(dias) > 0 ? Number(dias) : 30;
  const desde = Date.now() - dias * 86400000, cuenta = {};
  Object.keys(REDES).forEach(function (k) { cuenta[k] = { n: 0, ult: 0, chats: {} }; });
  const sh = sheet_('Redes'), last = sh.getLastRow();
  if (last >= 2) sh.getRange(2, 1, last - 1, 3).getValues().forEach(function (r) {
    const ts = r[0] instanceof Date ? r[0].getTime() : new Date(r[0]).getTime();
    if (!(ts >= desde)) return;
    const k = String(r[2] || '').trim(); if (!k) return;
    const c = cuenta[k] || (cuenta[k] = { n: 0, ult: 0, chats: {} });
    c.n++; if (ts > c.ult) c.ult = ts; c.chats[String(r[1])] = 1;
  });
  const filas = Object.keys(cuenta).map(function (k) {
    const c = cuenta[k];
    return [k, REDES[k] || '(no está en la lista REDES del código)', c.n, Object.keys(c.chats).length, c.ult ? Utilities.formatDate(new Date(c.ult), TZ, 'dd/MM/yyyy HH:mm') : '', c.n ? '' : 'No saltó en ' + dias + ' días'];
  }).sort(function (a, b) { return (a[2] ? 1 : 0) - (b[2] ? 1 : 0) || b[2] - a[2] || (a[0] < b[0] ? -1 : 1); });
  const ss = ss_();
  let out = ss.getSheetByName('Poda_redes');
  if (!out) out = ss.insertSheet('Poda_redes');
  const n0 = out.getLastRow();
  if (n0 >= 1) out.getRange(1, 1, n0, 6).setValues(Array.from({ length: n0 }, function () { return ['', '', '', '', '', '']; }));
  out.getRange(1, 1, 1, 6).setValues([['red', 'qué hace', 'veces', 'chats distintos', 'última vez', 'nota']]).setFontWeight('bold');
  out.getRange(2, 1, filas.length, 6).setValues(filas);
  return filas;
}
const H_ZONAS = ['zona', 'alias', 'aviso', 'atiende', 'consultas', 'ultima_vez']; // se llena sola con las zonas que dicen los clientes (anotarZona_). atiende = no: el modo zona de los anuncios deriva a Nico
const SOLO_SALUDO = /^\s*[¡!]*\s*(hola|holis?|buenas|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches|hey|ola)[\s!.,¡?]*$/i;
const PALABRAS_SERVICE = /service|servicio|cotiz|presupuesto|precio|cu[aá]nto|sale|cuesta|aceite|filtro|freno|cambio de|correa|bater[ií]a|amortiguador|embrague/i;

const DEFAULT_QUICK = [
  ['Saludo', 'Hola! Soy Nico de LubriMóvil Bahía. Ya vi tus datos, en un rato te paso el presupuesto.'],
  ['Pedir datos', 'Pasame marca, modelo, año, motor (nafta o diésel) y kilometraje así te cotizo.'],
  ['Agendar', '¿Qué día y horario te queda cómodo? Atiendo de lunes a sábados de 8 a 18 hs.'],
  ['Dirección', '¿Me pasás la dirección donde estaría el auto?'],
  ['Gracias', 'Gracias a vos! Cualquier cosa me escribís por acá.']
];

/* ===================== Configuración inicial ===================== */

/** Ejecutala una vez a mano desde el editor para autorizar permisos y crear la planilla. */
function setup() {
  const ss = ss_();
  initSheets_(ss);
  const faltan = ['WA_TOKEN', 'PHONE_ID', 'VERIFY_TOKEN'].filter(function (k) { return !prop_(k); });
  Logger.log('Planilla: ' + ss.getUrl());
  Logger.log(faltan.length ? 'Faltan propiedades del script: ' + faltan.join(', ') : 'Propiedades del script completas.');
}

/**
 * Lee una configuración. Primero las Propiedades del script, que se leen todas juntas una sola vez por ejecución (antes era una lectura por cada prop_).
 * Si ahí no está, la hoja Config (clave, valor): se cambia sin entrar al editor y no tiene el tope de 50 propiedades. Lo que está en Propiedades manda.
 * Nunca salen de la hoja: los secretos, HUB_USERS, NOTIFY_EMAIL (PROP_QUEDA_RE) ni lo que escribe el código (PROP_FRESCA_RE, que además se lee siempre en el momento).
 */
const PROP_FRESCA_RE = /^(IA_GASTO_|IA_ALERTA_|CH_|EXAMEN_|AN_)|^(VERSION_GUARDADA|FIJADOS|FMT_TEXTO|WA_VENTANA_PRUEBA|ADJ_FOLDER_ID|SHEET_ID|A_MEDIAS_DIA)$/;
const PROP_QUEDA_RE = /^(WA_TOKEN|VERIFY_TOKEN|ANTHROPIC_KEY|GEMINI_KEY|PHONE_ID|HUB_USERS|NOTIFY_EMAIL|CONFIG_COPIA)$|^CLAVE_/;
let PROPS_MEMO = null, CONFIG_MEMO = null, CONFIG_LEYENDO = false;
function propsOlvidar_() { PROPS_MEMO = null; CONFIG_MEMO = null; SS_MEMO = null; }
function prop_(k, def) { // trim: un espacio pegado de más rompe tokens y claves sin avisar
  let v = null;
  if (PROP_FRESCA_RE.test(k)) {
    try { v = PropertiesService.getScriptProperties().getProperty(k); } catch (e) {}
    return String(v || def || '').trim();
  }
  if (!PROPS_MEMO) { try { PROPS_MEMO = PropertiesService.getScriptProperties().getProperties() || null; } catch (e) { PROPS_MEMO = null; } }
  if (PROPS_MEMO) v = PROPS_MEMO[k];
  else { try { v = PropertiesService.getScriptProperties().getProperty(k); } catch (e) {} }
  if ((v === null || v === undefined || String(v).trim() === '') && !PROP_QUEDA_RE.test(k)) v = configHoja_()[k];
  return String(v || def || '').trim();
}

/**
 * La hoja Config como { clave: valor }. Se guarda 5 minutos en la caché (un cambio en la hoja tarda hasta 5 minutos en valer).
 * Si la planilla no responde se usa la última copia buena, que queda en la propiedad CONFIG_COPIA: sin eso, una lectura fallida
 * dejaba todo en los valores por defecto del código por esa ejecución (por ejemplo COTIZAR en "on" con la hoja diciendo "sombra").
 */
function configHoja_() {
  if (CONFIG_MEMO) return CONFIG_MEMO;
  if (CONFIG_LEYENDO) return {}; // ss_() y la caché no pueden volver a entrar acá
  CONFIG_LEYENDO = true;
  let m = null;
  try {
    const cache = CacheService.getScriptCache();
    try { m = JSON.parse(cache.get('config_hoja') || 'null'); } catch (e) { m = null; }
    if (!m) {
      const copia = (PROPS_MEMO && PROPS_MEMO.CONFIG_COPIA) || '';
      try {
        const leida = {};
        const sh = ss_().getSheetByName('Config');
        const n = sh ? sh.getLastRow() : 0;
        if (n >= 2) sh.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) {
          const k = String(r[0] || '').trim();
          if (k && !PROP_QUEDA_RE.test(k) && !PROP_FRESCA_RE.test(k) && String(r[1]).trim() !== '') leida[k] = String(r[1]).trim();
        });
        m = leida;
        const txt = JSON.stringify(m);
        if (txt !== (copia || '{}')) { try { PropertiesService.getScriptProperties().setProperty('CONFIG_COPIA', txt); } catch (e) {} }
      } catch (e) {
        console.error('Config: ' + e);
        try { m = JSON.parse(copia || '{}'); } catch (x) { m = {}; }
      }
      try { cache.put('config_hoja', JSON.stringify(m), 300); } catch (e) {}
    }
  } catch (e) { m = m || {}; }
  CONFIG_LEYENDO = false;
  CONFIG_MEMO = m;
  return m;
}

/**
 * Copia de las hojas de configuración para el repo (carpeta config/): arma reglas.csv, conocimiento.csv y textos.csv en la carpeta de Drive
 * "Config del bot (copia para el repo)" y deja el link en el registro. Así quien toque el código puede leer las reglas y los textos.
 * No lleva datos de clientes. Los mails y los teléfonos o números largos (un CBU) salen tapados, pero el repo es público: mirá los archivos
 * antes de subirlos (un alias de pago, por ejemplo, no se puede detectar). La planilla sigue siendo la fuente de verdad.
 */
function configTapar_(t) {
  return String(t == null ? '' : t)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '(mail)')
    .replace(/\+?\d{10,}/g, '(número)')
    .replace(/\+\s?54[\s\d()-]{8,}\d/g, '(número)')
    .replace(/\b\(?\d{2,4}\)?[ -]\d{3,4}[ -]\d{4}\b/g, '(número)');
}
function configExportar() {
  const ss = ss_(), out = {};
  const csv = function (filas) { return filas.map(function (f) { return f.map(function (v) { return '"' + configTapar_(v).replace(/"/g, '""') + '"'; }).join(','); }).join('\n') + '\n'; };
  [['Reglas', 2, 'reglas.csv'], ['Conocimiento', 3, 'conocimiento.csv'], ['Textos', 2, 'textos.csv']].forEach(function (d) {
    const sh = ss.getSheetByName(d[0]), n = sh ? sh.getLastRow() : 0;
    out[d[2]] = csv(n ? sh.getRange(1, 1, n, d[1]).getValues().filter(function (r) { return r.some(function (v) { return String(v).trim() !== ''; }); }) : []);
  });
  try {
    const nombre = 'Config del bot (copia para el repo)', it = DriveApp.getFoldersByName(nombre);
    const carpeta = it.hasNext() ? it.next() : DriveApp.createFolder(nombre);
    Object.keys(out).forEach(function (k) {
      const ya = carpeta.getFilesByName(k);
      if (ya.hasNext()) ya.next().setContent(out[k]); else carpeta.createFile(k, out[k], 'text/csv');
    });
    Logger.log('Listo: ' + carpeta.getUrl() + '. Bajá los tres archivos a la carpeta config/ del repo, miralos y subilos.');
  } catch (e) { Logger.log('No se pudieron guardar en Drive: ' + e); }
  return out;
}

/**
 * Correla a mano si te acercás al tope de 50 propiedades: pasa a la hoja Config las que pueden vivir ahí y las saca de Propiedades.
 * Se quedan en Propiedades los secretos, HUB_USERS, NOTIFY_EMAIL, PHONE_ID y lo que escribe el código. El valor que valía (el de Propiedades) es el que queda en la hoja.
 */
function propiedadesAConfig() {
  const sp = PropertiesService.getScriptProperties(), todas = sp.getProperties();
  const sh = sheet_('Config'), n = sh.getLastRow(), fila = {};
  if (n >= 2) sh.getRange(2, 1, n - 1, 1).getValues().forEach(function (r, i) { const k = String(r[0] || '').trim(); if (k) fila[k] = i + 2; });
  const pasadas = [];
  Object.keys(todas).sort().forEach(function (k) {
    if (PROP_QUEDA_RE.test(k) || PROP_FRESCA_RE.test(k) || String(todas[k]).trim() === '') return;
    if (fila[k]) sh.getRange(fila[k], 2).setNumberFormat('@').setValue(sinFormula_(String(todas[k])));
    else sh.appendRow([k, sinFormula_(String(todas[k])), '']);
    sp.deleteProperty(k);
    pasadas.push(k);
  });
  try { CacheService.getScriptCache().remove('config_hoja'); } catch (e) {}
  propsOlvidar_();
  Logger.log(pasadas.length ? 'Pasaron a la hoja Config: ' + pasadas.join(', ') : 'No había nada para pasar.');
  return pasadas;
}

/** Instala el disparador del recordatorio (cada hora). Ejecutala una vez a mano. */
function instalarDisparadores() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['recordatorios', 'colaWebhook'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('recordatorios').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('colaWebhook').timeBased().everyMinutes(1).create();
  Logger.log('Disparadores instalados: recordatorios (cada hora) y colaWebhook (cada minuto).');
}

let SS_MEMO = null; // la planilla se abre una sola vez por ejecución (antes, una propiedad leída y un openById por cada sheet_)
function ss_() {
  if (SS_MEMO) return SS_MEMO;
  const sp = PropertiesService.getScriptProperties();
  const id = sp.getProperty('SHEET_ID');
  if (id) return (SS_MEMO = SpreadsheetApp.openById(id));
  const ss = SpreadsheetApp.create('Hub LubriMóvil (mensajes)');
  sp.setProperty('SHEET_ID', ss.getId());
  initSheets_(ss);
  return ss;
}

function initSheets_(ss) {
  [['Mensajes', H_MSG, 'B:B'], ['Chats', H_CHAT, 'A:A']].forEach(function (d) {
    let sh = ss.getSheetByName(d[0]);
    if (!sh) {
      sh = ss.insertSheet(d[0]);
      sh.getRange(d[2]).setNumberFormat('@'); // el número de WhatsApp se guarda como texto
      sh.setFrozenRows(1);
    }
    sh.getRange(1, 1, 1, d[1].length).setValues([d[1]]).setFontWeight('bold'); // también agrega columnas nuevas en hojas viejas
  });
  let r = ss.getSheetByName('Respuestas');
  if (!r) {
    r = ss.insertSheet('Respuestas');
    r.getRange(1, 1, 1, 2).setValues([['titulo', 'texto']]).setFontWeight('bold');
    r.getRange(2, 1, DEFAULT_QUICK.length, 2).setValues(DEFAULT_QUICK);
    r.setFrozenRows(1);
  }
  let a = ss.getSheetByName('Anuncios');
  if (!a) {
    a = ss.insertSheet('Anuncios');
    a.getRange('A:A').setNumberFormat('@');
    a.setFrozenRows(1);
  }
  a.getRange(1, 1, 1, H_ANUNCIOS.length).setValues([H_ANUNCIOS]).setFontWeight('bold');
  a.getRange('C2:C500').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['silencio', 'ficha', 'menu', 'zona'], true).build());
  let z = ss.getSheetByName('Zonas');
  if (!z) {
    z = ss.insertSheet('Zonas');
    z.setFrozenRows(1);
  }
  z.getRange(1, 1, 1, H_ZONAS.length).setValues([H_ZONAS]).setFontWeight('bold');
  z.getRange('D2:D1000').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['si', 'no'], true).build());
  let tx = ss.getSheetByName('Textos');
  if (!tx) {
    tx = ss.insertSheet('Textos');
    tx.getRange(1, 1, 1, 2).setValues([['clave', 'texto']]).setFontWeight('bold');
    if (Object.keys(TXT).length) tx.getRange(2, 1, Object.keys(TXT).length, 2).setValues(Object.keys(TXT).map(function (k) { return [k, TXT[k]]; }));
    tx.setFrozenRows(1);
  } else {
    const nTx = tx.getLastRow();
    const ya = nTx >= 2 ? tx.getRange(2, 1, nTx - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
    Object.keys(TXT).forEach(function (k) { if (ya.indexOf(k) < 0) tx.appendRow([k, TXT[k]]); });
  }
  let co = ss.getSheetByName('Conocimiento');
  if (!co) {
    co = ss.insertSheet('Conocimiento');
    co.setFrozenRows(1);
  }
  co.getRange(1, 1, 1, 3).setValues([['tema', 'detalle', 'activa']]).setFontWeight('bold'); // activa vacía cuenta como si
  co.getRange('C2:C200').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['si', 'no'], true).build());
  let rg = ss.getSheetByName('Reglas');
  if (!rg) { // la hoja es tuya: se puede editar, reordenar, apagar (activa = no) o borrar filas
    rg = ss.insertSheet('Reglas');
    rg.getRange(1, 1, 1, 2).setValues([['activa', 'regla']]).setFontWeight('bold');
    rg.getRange('A2:A200').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['si', 'no'], true).build());
    rg.setFrozenRows(1);
  }
  let ia = ss.getSheetByName('IA');
  if (!ia) {
    ia = ss.insertSheet('IA');
    ia.setFrozenRows(1);
  }
  ia.getRange(1, 1, 1, H_IA.length).setValues([H_IA]).setFontWeight('bold');
  let er = ss.getSheetByName('Errores');
  if (!er) {
    er = ss.insertSheet('Errores');
    er.setFrozenRows(1);
  }
  er.getRange(1, 1, 1, H_ERRORES.length).setValues([H_ERRORES]).setFontWeight('bold');
  let rd = ss.getSheetByName('Redes');
  if (!rd) {
    rd = ss.insertSheet('Redes');
    rd.getRange('B:B').setNumberFormat('@');
    rd.setFrozenRows(1);
  }
  rd.getRange(1, 1, 1, H_REDES.length).setValues([H_REDES]).setFontWeight('bold');
  let cf = ss.getSheetByName('Config'); // configuración que no es secreta: la lee prop_ cuando la clave no está en Propiedades
  if (!cf) {
    cf = ss.insertSheet('Config');
    cf.getRange('A:B').setNumberFormat('@');
    cf.getRange(1, 1, 1, 3).setValues([['clave', 'valor', 'qué hace']]).setFontWeight('bold');
    cf.setFrozenRows(1);
  }
  const extra = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
  if (extra && ss.getSheets().length > 1) ss.deleteSheet(extra);
  return ss;
}

/** Mail de aviso con freno: la misma clave no se repite antes de `segundos` (máximo 6 h por el caché). */
function alerta_(clave, asunto, cuerpo, segundos) {
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get('alerta_' + clave)) return;
    cache.put('alerta_' + clave, '1', Math.min(segundos || 3600, 21600));
    MailApp.sendEmail(notifyTo_(), 'Bot LubriMóvil: ' + asunto, cuerpo + '\n\nMás detalle en las hojas IA y Errores del Sheet.');
  } catch (e) { console.error(e); }
}

/** Avisa una sola vez por mes cuando el gasto de la IA llega al 80% y cuando llega al tope. */
function chequearTope_() {
  try {
    const tope = topeMes_();
    const g = gastoMes_();
    const mes = Utilities.formatDate(new Date(), TZ, 'yyyyMM');
    const pp = PropertiesService.getScriptProperties();
    [[1, 'IA_ALERTA_TOPE_', 'La IA llegó al tope de gasto del mes y se apagó',
      'Gasto estimado: US$' + g.toFixed(2) + ' de US$' + tope + '. Hasta el mes que viene el bot sigue con el flujo fijo. Para seguir, subí la propiedad IA_TOPE_USD.'],
     [0.8, 'IA_ALERTA_80_', 'La IA va por el 80% del tope de gasto del mes',
      'Gasto estimado: US$' + g.toFixed(2) + ' de US$' + tope + '.']].forEach(function (a) {
      if (g >= tope * a[0] && !pp.getProperty(a[1] + mes)) {
        pp.setProperty(a[1] + mes, '1');
        MailApp.sendEmail(notifyTo_(), 'Bot LubriMóvil: ' + a[2], a[3]);
      }
    });
  } catch (e) { console.error(e); }
}

/** Deja constancia de un fallo de WhatsApp en la hoja Errores (para verlo sin abrir los registros de Apps Script). */
function logError_(wa, origen, codigo, detalle) {
  try {
    sheet_('Errores').appendRow([new Date(), String(wa || ''), origen, String(codigo || ''), String(detalle || '').slice(0, 500)].map(sinFormula_));
  } catch (e) { console.error(e); cajaGuardar_([Date.now(), wa, origen, codigo, detalle]); } // la planilla no respondió: queda en la caja negra
}

function sheet_(name) {
  const ss = ss_();
  return ss.getSheetByName(name) || initSheets_(ss).getSheetByName(name);
}

/* ===================== Webhook de Meta ===================== */

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p['hub.mode'] === 'subscribe') {
    if (p['hub.verify_token'] === prop_('VERIFY_TOKEN')) {
      return ContentService.createTextOutput(p['hub.challenge']);
    }
    return ContentService.createTextOutput('forbidden');
  }
  // Sin parámetros de Meta: solo el dueño ve el hub (implementación "Solo yo")
  if (!isOwner_()) {
    let quien = '';
    try { quien = Session.getActiveUser().getEmail(); } catch (x) {}
    return ContentService.createTextOutput('LubriMóvil Bahía v' + BOT_VERSION + '\n' +
      (quien ? 'Te veo como ' + quien + ', que no es la cuenta dueña del hub.' : 'Sesión anónima: esta es la implementación pública (webhook). El hub se abre desde la implementación "Solo yo".'));
  }
  return HtmlService.createHtmlOutputFromFile('Hub')
    .setTitle('Hub LubriMóvil')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Marca qué está haciendo la ejecución que tiene el candado: si se cuelga, el aviso dice dónde. */
function paso_(t) { try { CacheService.getScriptCache().put('paso', new Date().toISOString().slice(11, 19) + ' ' + t, 900); } catch (x) {} }

function mensajesDe_(body) {
  const out = [];
  try { (body.entry || []).forEach(function (en) { (en.changes || []).forEach(function (ch) { ((ch.value || {}).messages || []).forEach(function (m) { out.push(m); }); }); }); } catch (x) {}
  return out;
}

/** Entregado, leído o fallido: solo toca una celda, no hace fila detrás de los mensajes (antes esperaba el candado como uno más). */
function procesarEstados_(body) {
  (body.entry || []).forEach(function (en) {
    (en.changes || []).forEach(function (ch) {
      const v = ch.value || {};
      if (v.metadata && v.metadata.phone_number_id && String(v.metadata.phone_number_id) !== String(prop_('PHONE_ID'))) return;
      (v.statuses || []).forEach(function (s) {
        try { actualizarEstado_(s); } catch (err) { console.error(err); }
        if (s.status === 'failed') {
          const e0 = (s.errors && s.errors[0]) || {};
          const det = [e0.title, e0.message, e0.error_data && e0.error_data.details].filter(Boolean).join(' | ');
          logError_(s.recipient_id, 'estado de entrega', e0.code, det);
          alerta_('entrega', 'WhatsApp no pudo entregar un mensaje', 'Cliente +' + s.recipient_id + '\nError ' + (e0.code || '') + ': ' + short_(det, 300), 3600);
        }
      });
    });
  });
}

/** Un error que se escape de doPost queda en la caja negra (Meta lo llama sin sesión y Apps Script no muestra esas ejecuciones) y se vuelve a tirar. */
function doPost(e) {
  try { return doPostAdentro_(e); }
  catch (err) { cajaGuardar_([Date.now(), '', 'doPost', 'falló', String(err && err.stack ? err.stack : err)]); throw err; }
}

function doPostAdentro_(e) {
  if (!webhookClaveOk_(e)) return ok_();
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return ok_();
  }
  try { procesarEstados_(body); } catch (err) { console.error(err); }
  const cache = CacheService.getScriptCache();
  const nuevos = mensajesDe_(body).filter(function (m) { return m && m.id && !cache.get('m' + m.id) && !cache.get('q' + m.id); });
  if (!nuevos.length && !cache.get('cola')) return ok_(); // solo avisos de entrega, o un reintento de Meta de algo ya procesado
  nuevos.forEach(function (m) { try { cache.put('q' + m.id, '1', 420); } catch (x) {} }); // "en proceso" lo que dura una ejecución: si Meta reintenta mientras se lee una foto, no entra dos veces
  nuevos.forEach(function (m) { try { if (m.from && ['text', 'image', 'audio', 'document', 'video', 'location'].indexOf(m.type) >= 0) cache.put('ult_' + m.from, m.id, 3600); } catch (x) {} }); // cancela ya la espera de un mensaje anterior (la foto tarda en leerse)
  nuevos.forEach(prepararMedia_); // fotos, audios y copia en Drive ANTES del candado: Gemini tarda y no puede frenar a los demás clientes
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_ESPERA_MS)) { // candado ocupado: el mensaje va a la hoja Cola y lo procesa el disparador de cada minuto
    if (nuevos.length) {
      const m0 = nuevos[0], txt0 = m0.text ? m0.text.body : m0.type;
      const enc = encolar_('wh', body);
      logError_(m0.from, 'lock', enc ? 'en cola' : 'sin procesar', enc ? 'Candado ocupado: el mensaje quedó en la hoja Cola y se procesa solo. Último paso: ' + (cache.get('paso') || '?') : 'Mensaje no procesado: candado ocupado y no se pudo encolar: ' + txt0);
      if (!enc) alerta_('lock_' + m0.from, 'Un mensaje no se pudo procesar', 'Cliente +' + m0.from + ' escribió "' + short_(txt0, 200) + '" y el bot no llegó a procesarlo. Respondele desde el hub.', 600);
    }
    return ok_();
  }
  cache.put('lockini', String(Date.now()), 600);
  let pendientes = [];
  try {
    paso_('doPost');
    if (nuevos.length) pendientes = procesar_(body) || [];
    if (cache.get('cola')) pendientes = pendientes.concat(drenarCola_());
  } catch (err) {
    console.error(err && err.stack ? err.stack : err);
    const w = nuevos[0] ? nuevos[0].from : '';
    logError_(w, 'doPost', 'error', short_(String(err), 300));
    alerta_('dopost_error', 'El bot tuvo un error al procesar un mensaje', short_(String(err), 300) + (w ? '\nCliente +' + w + ': fijate en el hub si le contestó.' : ''), 600);
  } finally {
    try { SpreadsheetApp.flush(); } catch (x) {} // que el próximo mensaje vea este ya guardado
    try { cache.remove('lockini'); } catch (x) {}
    try { lock.releaseLock(); } catch (x) { /* nada */ }
  }
  pendientes.forEach(function (pd) { iaDiferida_(pd, lock); });
  return ok_();
}

function colaHoja_() {
  const ss = ss_();
  let sh = ss.getSheetByName(COLA_HOJA);
  if (!sh) { sh = ss.insertSheet(COLA_HOJA); sh.getRange(1, 1, 1, 3).setValues([['ts', 'tipo', 'json']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}

/** Guarda un webhook o una respuesta de la IA para procesarla cuando el candado esté libre. */
function encolar_(tipo, obj) {
  try {
    colaHoja_().appendRow([Date.now(), tipo, JSON.stringify(obj)]);
    CacheService.getScriptCache().put('cola', '1', 21600);
    return true;
  } catch (err) { console.error('Cola: ' + err); return false; }
}

/** Con el candado tomado: procesa lo que quedó en la hoja Cola (hasta 60 s). Devuelve las respuestas de IA que quedan para después. */
function drenarCola_() {
  const pend = [];
  let sh;
  try { sh = colaHoja_(); } catch (e) { return pend; }
  const n = sh.getLastRow();
  if (n < 2) { try { CacheService.getScriptCache().remove('cola'); } catch (x) {} return pend; }
  const t0 = Date.now();
  const filas = sh.getRange(2, 1, Math.min(n - 1, 20), 3).getValues();
  let hechas = 0;
  for (let k = 0; k < filas.length; k++) {
    if (Date.now() - t0 > 60000) break;
    try {
      const o = JSON.parse(filas[k][2]);
      paso_('cola ' + filas[k][1]);
      if (filas[k][1] === 'wh') (procesar_(o) || []).forEach(function (pd) { pend.push(pd); });
      else if (filas[k][1] === 'ia') iaTurno_(o);
    } catch (err) {
      console.error('Cola: ' + (err && err.stack ? err.stack : err));
      logError_('', 'cola', 'error', short_(String(err), 300));
    }
    hechas++;
  }
  if (hechas) sh.deleteRows(2, hechas);
  try { const cc = CacheService.getScriptCache(); if (sh.getLastRow() < 2) cc.remove('cola'); else cc.put('cola', '1', 21600); } catch (x) {}
  return pend;
}

/**
 * Disparador de cada minuto: procesa la hoja Cola y te avisa si una ejecución lleva más de 2 minutos con el candado.
 * Casi siempre no hay nada y termina enseguida sin abrir la planilla (cada 10 minutos la mira igual, por si se borró la marca).
 */
function colaWebhook() {
  const cache = CacheService.getScriptCache();
  try { marcarVersion_(); } catch (x) {}
  try { cajaVaciar_(); } catch (x) {}
  try { enviarProgramados_(); } catch (x) { console.error('Programados: ' + x); logError_('', 'programado', 'error', short_(String(x), 300)); }
  try {
    const li = Number(cache.get('lockini')) || 0;
    if (li && Date.now() - li > 120000 && !cache.get('cuelgue_avisado')) {
      cache.put('cuelgue_avisado', '1', 900);
      const paso = cache.get('paso') || '?';
      logError_('', 'lock', 'colgado', 'Una ejecución lleva ' + Math.round((Date.now() - li) / 1000) + ' s con el candado. Último paso: ' + paso);
      alerta_('lock_colgado', 'El bot está trabado', 'Una ejecución tiene el candado hace más de 2 minutos. Último paso: ' + paso + '. Si sigue, revisá la hoja Errores.', 900);
    }
  } catch (x) {}
  if (!cache.get('cola') && new Date().getMinutes() % 10 !== 0) return;
  let hay = false;
  try { hay = colaHoja_().getLastRow() >= 2; } catch (x) {}
  if (!hay) { try { cache.remove('cola'); } catch (x) {} return; }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  let pendientes = [];
  try { cache.put('lockini', String(Date.now()), 600); pendientes = drenarCola_(); }
  finally {
    try { SpreadsheetApp.flush(); } catch (x) {}
    try { cache.remove('lockini'); } catch (x) {}
    try { lock.releaseLock(); } catch (x) {}
  }
  pendientes.forEach(function (pd) { iaDiferida_(pd, lock); });
}

/** Segundos que espera el bot antes de contestar un texto, por si el cliente manda más mensajes seguidos (propiedad ESPERA_SEG, 0 = contesta enseguida). */
function esperaMs_() {
  const v = prop_('ESPERA_SEG');
  const n = v === null || v === undefined || v === '' ? 5 : Number(v);
  return isNaN(n) || n < 0 ? 5000 : Math.min(n, 20) * 1000;
}

/**
 * El id del último mensaje del cliente, para saber si mientras se esperaba llegó otro más nuevo. Sale de la caché (ult_<número>).
 * Apps Script no garantiza la caché: si vuelve vacía se toma ultimo_in_id del chat y queda ult_cache_vacia en Errores (si aparece seguido, la caché está fallando).
 * Antes, con la caché vacía, la respuesta se descartaba en silencio y el cliente quedaba sin contestar y sin ningún registro.
 */
function ultimoMid_(wa, c) {
  let v = null;
  try { v = CacheService.getScriptCache().get('ult_' + wa); } catch (x) {}
  if (v) return v;
  let id = '';
  try { if (!c) { const f = chatRow_(wa); if (f) c = readChat_(f.sh, f.row); } id = String((c && c.ultimo_in_id) || ''); } catch (x) {}
  logError_(wa, 'ult_cache_vacia', id ? 'del chat' : 'sin dato', 'La caché no tenía el último mensaje del cliente: se tomó el de la hoja Chats.');
  return id;
}

/** El turno de la IA con el candado tomado. Si mientras tanto llegó otro mensaje del cliente, lo contesta ese. */
function iaTurno_(pd) {
  const ctx = upsertChat_(pd.wa, '');
  if (ultimoMid_(pd.wa, ctx.c) !== pd.mid) return;
  if (ctx.c.estado !== 'ficha') return; // mientras tanto tomaste el chat o cambió el flujo
  paso_('IA ' + pd.wa);
  fichaStep_(ctx, pd.p);
  saveChat_(ctx);
  bump_();
}

/** Después de la espera: si no llegó otro mensaje del mismo cliente, la IA contesta todo junto. Si llegó otro, contesta ese (este se descarta). */
function iaDiferida_(pd, lock) {
  try {
    Utilities.sleep(pd.larga ? Math.max(esperaMs_(), esperaLargaMs_()) : esperaMs_());
    const cache = CacheService.getScriptCache();
    if (ultimoMid_(pd.wa) !== pd.mid) return; // llegó un mensaje más nuevo: lo contesta él, con todo el historial
    if (!lock.tryLock(LOCK_ESPERA_MS)) { // no se pierde: queda en la hoja Cola y lo contesta el disparador de cada minuto
      const enc = encolar_('ia', pd);
      logError_(pd.wa, 'lock', enc ? 'en cola' : 'sin procesar', enc ? 'La respuesta de la IA quedó en cola por candado ocupado.' : 'La IA no llegó a contestar: ' + short_(pd.p.texto, 200));
      if (!enc) alerta_('lock_' + pd.wa, 'Un mensaje no se pudo procesar', 'Cliente +' + pd.wa + ' escribió "' + short_(pd.p.texto, 200) + '" y el bot no llegó a contestar. Respondele desde el hub.', 600);
      return;
    }
    cache.put('lockini', String(Date.now()), 600);
    let pendCola = [];
    try {
      iaTurno_(pd);
      if (cache.get('cola')) pendCola = drenarCola_(); // lo que entró en cola mientras la IA pensaba sale ahora, no un minuto después
    } finally {
      try { SpreadsheetApp.flush(); } catch (x) {}
      try { cache.remove('lockini'); } catch (x) {}
      try { lock.releaseLock(); } catch (x) {}
    }
    pendCola.forEach(function (x) { iaDiferida_(x, lock); });
  } catch (err) {
    console.error('IA diferida: ' + (err && err.stack ? err.stack : err));
    logError_(pd && pd.wa, 'IA diferida', 'error', short_(String(err), 300));
    alerta_('ia_diferida', 'El bot tuvo un error al contestar', short_(String(err), 300) + (pd && pd.wa ? '\nCliente +' + pd.wa + ': fijate en el hub si le contestó.' : ''), 600);
  }
}

/** Texto libre que va a la IA: si hay espera configurada, se contesta después (ver iaDiferida_). Lo demás, enseguida. */
function pedirIA_(ctx, p) {
  if (p.tipo === 'text' && ctx.pendientes && ctx.mid && esperaMs_() > 0) {
    ctx.pendientes.push({ wa: String(ctx.c.wa_id), mid: ctx.mid, p: p, larga: seVieneMas_(p) });
    return;
  }
  fichaStep_(ctx, p);
}

function ok_() {
  return ContentService.createTextOutput('ok');
}

function procesar_(body) {
  const cache = CacheService.getScriptCache();
  const pendientes = [];
  (body.entry || []).forEach(function (en) {
    (en.changes || []).forEach(function (ch) {
      const v = ch.value || {};
      const pid = v.metadata && v.metadata.phone_number_id;
      if (pid && String(pid) !== String(prop_('PHONE_ID'))) return;

      const nombres = {};
      (v.contacts || []).forEach(function (k) { nombres[k.wa_id] = (k.profile && k.profile.name) || ''; });

      (v.messages || []).forEach(function (m) {
        try {
          if (cache.get('m' + m.id)) return; // Meta reintenta: no procesar dos veces
          cache.put('m' + m.id, '1', 21600);
          const p = parseMsg_(m);
          if (!p) return;
          if (botonViejo_(m, p)) { red_(m.from, 'boton_viejo', p.btn); return; }
          try { cache.put('ult_' + m.from, m.id, 3600); } catch (x) {} // el último mensaje de este cliente (cancela esperas anteriores)
          const ctx = upsertChat_(m.from, nombres[m.from]);
          ctx.mid = m.id; ctx.pendientes = pendientes;
          onInbound_(ctx, m, p);
          saveChat_(ctx);
        } catch (err) { // antes solo quedaba en el registro de Apps Script: ahora en la hoja Errores y con mail
          console.error('Error con mensaje ' + (m && m.id) + ': ' + (err && err.stack ? err.stack : err));
          logError_(m && m.from, 'mensaje', 'error', short_(String(err), 300));
          alerta_('msg_' + (m && m.from), 'Un mensaje no se pudo procesar', 'Cliente +' + (m && m.from) + ': el bot tuvo un error con su mensaje y puede no haberle contestado. Respondele desde el hub.\nError: ' + short_(String(err), 200), 600);
        }
      });
      // los avisos de entrega (statuses) se procesan antes, en doPost, sin esperar el candado
    });
  });
  bump_();
  return pendientes;
}

const TIPOS_CONOCIDOS = ['text', 'interactive', 'button', 'image', 'audio', 'video', 'document', 'sticker', 'location', 'request_welcome'];
function parseMsg_(m) {
  const t = m.type;
  let texto = '', media = '', btn = '';
  if (t === 'text') {
    texto = m.text.body;
  } else if (t === 'interactive') {
    const i = m.interactive || {};
    const r = i.button_reply || i.list_reply || {};
    btn = r.id || '';
    texto = r.title || '';
  } else if (t === 'button') {
    btn = m.button.payload || '';
    texto = m.button.text || '';
  } else if (t === 'image') {
    media = m.image.id; texto = m.image.caption || '';
  } else if (t === 'audio') {
    media = m.audio.id;
  } else if (t === 'video') {
    media = m.video.id; texto = m.video.caption || '';
  } else if (t === 'document') {
    media = m.document.id; texto = m.document.filename || m.document.caption || '';
  } else if (t === 'sticker') {
    media = m.sticker.id;
  } else if (t === 'location') {
    const l = m.location;
    texto = [l.name, l.address].filter(Boolean).join(' | ') + ' https://maps.google.com/?q=' + l.latitude + ',' + l.longitude;
  } else if (t === 'reaction' || t === 'system') { // system: avisos de WhatsApp (por ejemplo, que el cliente cambió de número), no hay nada que contestar
    return null;
  }
  // Lo que WhatsApp no le pasa al bot (una encuesta, un contacto, un mensaje de un tipo nuevo) llega como "unsupported" o con un tipo que no se conoce
  const noSop = TIPOS_CONOCIDOS.indexOf(t) < 0;
  const e0 = (m.errors && m.errors[0]) || {};
  return { tipo: t, texto: String(texto || '').trim(), media_id: media, btn: btn, referral: m.referral || null, noSop: noSop, error: noSop ? [e0.code, e0.title].filter(Boolean).join(' ') : '' };
}

/* ===================== Lógica del bot ===================== */

function onInbound_(ctx, m, p) {
  const c = ctx.c;
  const now = Date.now();
  const previo = Number(c.ultimo_ts) || 0; // último movimiento antes de este mensaje
  const limite = c.estado === 'humano' ? VOLVER_A_BOT_MS : VENTANA_MS;
  const avisoPend = c.aviso === 'enviado'; // contesta el aviso de las 24 h: la charla sigue con su ficha aunque haya pasado tiempo
  if (!avisoPend && c.ultimo_ts && now - Number(c.ultimo_ts) > limite) { c.estado = 'bot'; c.ia_turnos = 0; c.ficha = ''; c.auto_ia = ''; c.datos = ''; c.cotiz = ''; } // conversación nueva

  const tsIn = (Number(m.timestamp) * 1000) || now;
  // El mensaje se guarda primero: así un audio nunca se pierde del hub aunque la transcripción falle o el script se corte
  let adj = '';
  try { if (p.media_id) adj = CacheService.getScriptCache().get('adj_' + p.media_id) || ''; } catch (x) {}
  logMsg_({
    ts: tsIn, wa_id: c.wa_id, dir: 'in', autor: 'cliente',
    tipo: p.tipo, texto: p.texto, msg_id: m.id, media_id: p.media_id, adjunto: adj
  });
  if (p.tipo === 'audio') { // con GEMINI_KEY el audio se transcribe: vos lo leés en el hub y el bot lo trata como un texto
    let ya = false; try { ya = !!CacheService.getScriptCache().get('aud_' + p.media_id); } catch (x) {}
    if (prop_('GEMINI_KEY') && c.estado !== 'humano' && !ya) botText_(ctx, txt_('escuchando')); // casi siempre ya se transcribió antes del candado y la respuesta sale enseguida
    const tr = transcribirAudio_(c.wa_id, p.media_id);
    if (tr.ok) { p.texto = '🎤 ' + tr.texto; p.transcripto = true; actualizarTextoMsg_(m.id, p.texto); }
    else if (tr.vacio) p.vacio = true;
  }
  if (p.media_id && (p.tipo === 'image' || p.tipo === 'document')) { // la foto ya se leyó antes del candado: acá sale de la caché
    const f = analizarFoto_(c.wa_id, p.media_id);
    if (f.tipo) {
      p.texto = (p.texto ? p.texto + '\n' : '') + fotoTexto_(f);
      p.leida = FOTO_A_IA.indexOf(f.tipo) >= 0;
      actualizarTextoMsg_(m.id, p.texto);
    }
  }
  c.ultimo_ts = now;
  c.ultimo_texto = (p.tipo === 'text' || p.tipo === 'interactive' || p.transcripto ? '' : '[' + p.tipo + '] ') + short_(p.texto);
  if (p.transcripto) p.tipo = 'text'; // de acá en adelante el audio sigue el camino de un texto (IA, espera, ficha)
  if (p.leida && (c.estado === 'bot' || c.estado === 'ficha') && iaActiva_()) p.tipo = 'text'; // foto del auto leída: la IA la toma como un mensaje (con "leída automáticamente")
  c.ultimo_in_ts = now;
  c.ultimo_in_id = m.id;
  c.no_leidos = (Number(c.no_leidos) || 0) + 1;
  if (c.estado !== 'humano' && excedeMensajes_(ctx)) { c.estado = 'humano'; return; } // spam o bucle: el bot calla y te avisa
  if (p.referral) {
    c.origen = 'anuncio: ' + short_((p.referral.headline || p.referral.body || p.referral.source_type || 'sin título'), 60) +
      (p.referral.source_id ? ' (id ' + p.referral.source_id + ')' : '');
  }

  // Palabras clave para probar sin MODO_PRUEBA (propiedades CLAVE_REINICIAR y CLAVE_OTRODIA): el mensaje tiene que ser solo la palabra
  const clave = p.tipo === 'text' ? String(p.texto || '').trim().toLowerCase() : '';
  if (clave && clave === String(prop_('CLAVE_REINICIAR') || '').trim().toLowerCase()) p.btn = 'prueba_reiniciar';
  else if (clave && clave === String(prop_('CLAVE_OTRODIA') || '').trim().toLowerCase()) p.btn = 'prueba_sin_borrar';
  const porClave = !!clave && (p.btn === 'prueba_reiniciar' || p.btn === 'prueba_sin_borrar');

  if (avisoPend && !porClave) { respuestaAviso_(ctx, p, now); return; }
  if (c.aviso === 'perdido') { c.aviso = ''; c.aviso_ts = ''; } // volvió a escribir: ya no está perdido

  if (p.btn === 'prueba_reiniciar' && (pruebaActiva_() || porClave)) { // modo prueba: vuelve todo a cero sin pasar por el hub
    c.estado = 'bot'; c.ia_turnos = 0; c.zona = ''; c.ficha = ''; c.plantilla = ''; c.auto_ia = ''; c.datos = ''; c.cotiz = ''; c.recordatorio_ts = ''; c.sesion_ts = now;
    c.cola = ''; c.aviso = ''; c.aviso_ts = ''; c.historial = '';
    botMenu_(ctx);
    return;
  }
  if (p.btn === 'prueba_sin_borrar' && (pruebaActiva_() || porClave)) { // modo prueba: como un cliente que vuelve antes de 2 h, con su ficha
    c.estado = 'bot'; c.ia_turnos = 0;
    botText_(ctx, 'Prueba: el chat volvió al bot y se mantienen la ficha y la zona. Escribí como si volvieras más tarde (antes de 2 h).');
    return;
  }
  if (p.btn === 'prueba_esperar' && pruebaActiva_()) {
    botText_(ctx, 'Ok, queda esperando a Nico.');
    return;
  }
  // "Gracias", "ok", "dale": si lo último fue un mensaje del bot sin pregunta, no se contesta con texto (cada mensaje se cobra): se reacciona con 👍
  // Un "si", "si si" o "bueno" también, pero solo si ese mensaje tampoco traía botones (ahí un "sí" puede ser una respuesta)
  if (p.tipo === 'text') {
    const uo = ultimoOut_(c.wa_id);
    const sinPregunta = !!uo && uo.a === 'bot' && String(uo.t).indexOf('?') < 0;
    if (sinPregunta && soloCortesia_(p.texto, !CON_BOTONES_RE.test(String(uo.t))) && reaccionCortesia_(c.wa_id, m.id)) { red_(c.wa_id, 'cortesia', short_(p.texto, 60)); return; }
  }
  if (c.estado === 'humano') {
    if (now - (Number(c.ultima_notif_ts) || 0) > NOTIF_MIN_MS) notify_(ctx, 'Mensaje nuevo', p);
    return;
  }
  // Un sticker no pide nada: antes, con el chat en el bot recibía el menú entero y en la ficha llamaba a la IA (los dos, mensajes cobrados).
  // Si lo último del bot no preguntaba nada, 👍. Solo sigue de largo si es lo primero que manda (no hay nada reciente del bot): ahí va el menú.
  if (p.tipo === 'sticker') {
    const us = ultimoOut_(c.wa_id);
    if (us || c.estado !== 'bot') {
      if (us && us.a === 'bot' && String(us.t).indexOf('?') < 0 && !CON_BOTONES_RE.test(String(us.t))) reaccionCortesia_(c.wa_id, m.id);
      red_(c.wa_id, 'sticker', c.estado);
      return;
    }
  }
  if (p.noSop) { // no se puede leer: se le pide que lo escriba, una vez cada 6 h (no un menú ni una llamada a la IA por cada uno)
    red_(c.wa_id, 'no_soportado', p.tipo + (p.error ? ' ' + p.error : ''));
    const cs = CacheService.getScriptCache();
    if (!cs.get('nosop_' + c.wa_id)) { cs.put('nosop_' + c.wa_id, '1', 21600); botText_(ctx, txt_('no_soportado')); }
    return;
  }
  if (frustracionRespuesta_(ctx, p)) return;
  if (p.vacio) { // audio sin palabras (se tocó el micrófono sin querer): se le pide de nuevo, no se deriva
    botText_(ctx, txt_('audio_vacio'));
    return;
  }
  if (['audio', 'image', 'video', 'document'].indexOf(p.tipo) >= 0) { // la IA no puede escuchar ni ver: te lo pasa a vos con lo que haya juntado
    c.estado = 'humano';
    botText_(ctx, txt_('media_ok'));
    notify_(ctx, p.tipo === 'audio' ? 'Audio recibido' : 'Foto o archivo recibido', p);
    pruebaAviso_(ctx);
    return;
  }
  if (p.btn === 'nico') {
    c.estado = 'humano';
    botText_(ctx, txt_('nico'));
    notify_(ctx, 'Hablar con Nico', p);
    pruebaAviso_(ctx);
    return;
  }
  if (p.btn === 'foco_si') {
    notify_(ctx, 'Interesado en cambio de focos', p); // el lead te llega ya, aunque después no conteste
    if (!c.zona && iaActiva_()) { // falta la zona: se la pide y la IA cierra con el resumen cuando conteste
      c.estado = 'ficha';
      botText_(ctx, txt_('focos_zona'));
      return;
    }
    c.estado = 'humano';
    historialPush_(c, datosIA_(c));
    botText_(ctx, txt_('focos_si'));
    pruebaAviso_(ctx);
    return;
  }
  if (p.btn === 'datos_si') { // "Te paso los datos": la IA pide lo que falte; sin IA, el texto fijo
    c.estado = 'ficha';
    if (iaActiva_() && (Number(c.ia_turnos) || 0) < IA_MAX_TURNOS) { fichaStep_(ctx, p); return; }
    botText_(ctx, txt_('datos_ok'));
    return;
  }
  if (p.btn === 'foco_no' || p.btn === 'info_no') {
    c.estado = 'bot';
    botText_(ctx, txt_('focos_no'));
    return;
  }
  if (['agendar', 'service', 'precios', 'menores', 'otra'].indexOf(p.btn) >= 0) {
    c.estado = 'ficha';
    if (p.btn === 'service' || p.btn === 'menores') botSalida_(ctx, txt_(p.btn === 'service' ? 'agendar' : p.btn));
    else botText_(ctx, txt_(p.btn));
    return;
  }
  if (c.estado === 'zona') {
    const z = buscarZona_(p.texto);
    c.zona = z.nombre || short_(p.texto, 60);
    anotarZona_(c.wa_id, z.nombre || p.texto);
    if (!z.ok) {
      c.estado = 'humano';
      botText_(ctx, txt_('zonaNo'));
      notify_(ctx, 'Zona que no atendés (hoja Zonas)', p);
      pruebaAviso_(ctx);
      return;
    }
    if (/\b(19[89]\d|20[0-3]\d)\b/.test(p.texto)) { // en el mismo mensaje ya pasó el auto
      c.estado = 'ficha';
      fichaStep_(ctx, p);
      return;
    }
    c.estado = 'ficha';
    botText_(ctx, (sinMotor_(c.plantilla) ? txt_('pedir_auto_anio') : txt_('zonaOk')) + (z.aviso ? '\n\n' + z.aviso : ''));
    return;
  }
  if (c.estado === 'ficha') {
    if (frustracionOfrecer_(ctx, p)) return;
    if (p.tipo === 'text') { // "por ahora no", "más adelante te aviso": se lo despide y el chat vuelve al bot (sin IA, sin precio y sin recordatorio)
      const ub = ultimoOut_(c.wa_id);
      if (ahoraNo_(p.texto, !!ub && ub.a === 'bot' && String(ub.t).indexOf('?') < 0)) {
        c.estado = 'bot';
        red_(c.wa_id, 'ahora_no', short_(p.texto, 80));
        botText_(ctx, txt_('focos_no'));
        return;
      }
    }
    pedirIA_(ctx, p);
    return;
  }
  c.ia_turnos = 0;
  const sigue = !p.referral && Number(c.sesion_ts) > 0 && previo && now - previo < SEGUIR_CHARLA_MS && !SOLO_SALUDO.test(p.texto || '');
  if (!sigue) { // charla nueva: datos de una conversación anterior no se arrastran y la IA solo ve los mensajes desde acá
    c.zona = ''; c.ficha = ''; c.plantilla = ''; c.auto_ia = ''; c.datos = ''; c.cotiz = '';
    c.sesion_ts = tsIn - 1;
  }
  // Viene de un anuncio o habla de un service: no tiene sentido el menú, pedimos el auto directo
  if (p.referral) {
    const info = infoAnuncio_(p.referral);
    const modo = info.modo;
    const pa = plantillaAnuncio_(info.mensaje);
    info.mensaje = pa.texto;
    if (pa.plantilla) { // el anuncio ya le mandó el precio armado: no se repite después ni se pide el motor
      c.plantilla = pa.plantilla;
      c.datos = JSON.stringify({ servicio: pa.plantilla === 'vtv' ? 'inspección pre-VTV' : 'cambio de focos' });
    }
    if (modo === 'zona') {
      c.estado = 'zona';
      botText_(ctx, (info.mensaje ? info.mensaje + '\n\n' : '') + txt_('zona'));
      return;
    }
    if (modo === 'silencio') {
      c.estado = 'humano'; // el anuncio ya respondió solo: el bot no se mete, te avisa
      notify_(ctx, 'Lead de anuncio', p);
      return;
    }
    if (modo === 'menu') { botMenu_(ctx); return; }
    c.estado = 'ficha';
    // Desde un anuncio el primer mensaje va sin botones: con "Hablar con Nico" a mano, el lead lo toca antes de dar el auto.
    // Si la fila del anuncio tiene mensaje_inicial (columna F), va primero: contesta el "quiero más información" antes de pedir datos.
    // con mensaje_inicial, el saludo lo trae ese texto: al pedido de datos se le saca el "Hola! Gracias por escribir..." para no saludar dos veces
    const pedir = pa.plantilla ? txt_('pedir_auto_corto') : info.mensaje ? txt_('pedir_auto').replace(/^\s*hola[^.!?]*[.!?]+\s*(gracias por escribir[^.!?]*[.!?]+\s*)?/i, '') : txt_('pedir_auto');
    botText_(ctx, (info.mensaje ? info.mensaje.trim() + '\n\n' : '') + pedir);
    return;
  }
  // Escribió algo concreto (una pregunta, un trabajo) en vez de elegir del menú: con la IA activa lo atiende ella, que responde primero lo que preguntó
  if (iaActiva_() && p.tipo === 'text' && p.texto && !SOLO_SALUDO.test(p.texto)) {
    c.estado = 'ficha';
    pedirIA_(ctx, p);
    return;
  }
  if (PALABRAS_SERVICE.test(p.texto)) {
    c.estado = 'ficha';
    botSalida_(ctx, txt_('pedir_auto'));
    return;
  }
  botMenu_(ctx);
}

/**
 * Busca el anuncio en la hoja "Anuncios" y devuelve su modo. Si es la primera vez que aparece,
 * lo agrega con MODO_ANUNCIO_NUEVO. Cambiás el modo directo en la hoja (desplegable en la columna C):
 *  - silencio: el bot no dice nada (el anuncio ya contestó solo), pasa a "Con vos" y te avisa por mail
 *  - ficha: pide marca, modelo, año y motor, sin botones (si hay mensaje_inicial, lo manda antes)
 *  - menu: muestra el menú de botones
 *  - zona: manda el "mensaje_inicial" de la hoja (ej. el precio) y pregunta la zona; si está en la hoja "Zonas" pide el auto, si no, te deriva
 */
function modoAnuncio_(ref) {
  const info = infoAnuncio_(ref);
  return info.modo;
}

/**
 * mensaje_inicial de un anuncio que es el mensaje armado de focos o pre-VTV: en la columna F se puede poner la clave (focos_precio, vtv_precio)
 * o el texto mismo. Así el bot sabe que ya mandó el precio: no lo repite cuando la IA reconoce el trabajo y no pide el motor.
 */
function plantillaAnuncio_(mensaje) {
  const t = String(mensaje || '').trim();
  const ps = ['focos', 'vtv'];
  for (let i = 0; i < ps.length; i++) {
    const k = ps[i] + '_precio';
    if (t === k) return { plantilla: ps[i], texto: txt_(k) };
    if (t && norm_(t) === norm_(txt_(k))) return { plantilla: ps[i], texto: t };
  }
  return { plantilla: '', texto: t };
}

function infoAnuncio_(ref) {
  const id = String(ref.source_id || '');
  if (!id) return { modo: 'ficha', mensaje: '' };
  const sh = sheet_('Anuncios');
  const n = sh.getLastRow();
  const titulo = short_(ref.headline || ref.body || ref.source_type || '', 80);
  if (n >= 2) {
    const vals = sh.getRange(2, 1, n - 1, 6).getValues();
    for (let i = 0; i < vals.length; i++) {
      if (String(vals[i][0]) === id) {
        const modo = String(vals[i][2] || '').trim().toLowerCase();
        sh.getRange(i + 2, 4, 1, 2).setValues([[(Number(vals[i][3]) || 0) + 1, new Date()]]);
        if (!vals[i][1] && titulo) sh.getRange(i + 2, 2).setValue(titulo);
        return { modo: ['silencio', 'ficha', 'menu', 'zona'].indexOf(modo) >= 0 ? modo : MODO_ANUNCIO_NUEVO, mensaje: String(vals[i][5] || '') };
      }
    }
  }
  sh.appendRow([id, titulo, MODO_ANUNCIO_NUEVO, 1, new Date()]);
  sh.getRange(sh.getLastRow(), 1).setNumberFormat('@').setValue(id);
  return { modo: MODO_ANUNCIO_NUEVO, mensaje: '' };
}

/* ===================== IA: arma la ficha del cliente ===================== */

function gastoKey_() { return 'IA_GASTO_' + Utilities.formatDate(new Date(), TZ, 'yyyyMM'); }
function gastoMes_() { return Number(prop_(gastoKey_(), '0')) || 0; }
/**
 * Suma un gasto de IA. aparte = true: exámenes y análisis, que quedan en IA_GASTO_EXTRA_<mes> y no cuentan para el tope del mes.
 * El tope es el gasto de los chats: en el bot de AdriAngel un examen llevó el contador al tope y la IA se apagó para los pacientes.
 */
function gastoSumar_(usd, aparte) {
  const sp = PropertiesService.getScriptProperties();
  const k = aparte ? 'IA_GASTO_EXTRA_' + Utilities.formatDate(new Date(), TZ, 'yyyyMM') : gastoKey_();
  sp.setProperty(k, String((Number(sp.getProperty(k)) || 0) + (Number(usd) || 0)));
}
function gastoAparte_(wa) { return /^(analisis|examen|metricas)/.test(String(wa || '')); }
function iaActiva_() {
  if (!prop_('ANTHROPIC_KEY')) return false;
  const tope = topeMes_();
  return gastoMes_() < tope;
}





/** Reglas de la hoja "Reglas" (activa, regla), en el orden de la hoja. Las filas con activa = no se saltean. Vacía: la IA no se usa. */
function reglas_() {
  const cache = CacheService.getScriptCache();
  let t = cache.get('reglas');
  if (t) return t;
  let filas = [];
  try {
    const sh = sheet_('Reglas');
    const n = sh.getLastRow();
    if (n >= 2) filas = sh.getRange(2, 1, n - 1, 2).getValues()
      .filter(function (r) { return String(r[1]).trim() && String(r[0]).trim().toLowerCase() !== 'no'; })
      .map(function (r) { return String(r[1]).trim(); });
  } catch (e) {}
  t = filas.join('\n');
  if (t) { try { cache.put('reglas', t, 300); } catch (e) {} }
  return t;
}

/** Texto de la hoja "Conocimiento" (tema, detalle, activa) que se le pasa a la IA en cada consulta. Con activa = no la fila no se usa (vacía cuenta como si). */
function conocimiento_() {
  const cache = CacheService.getScriptCache();
  let t = cache.get('conocimiento');
  if (t) return t;
  let filas = [];
  try {
    const sh = sheet_('Conocimiento');
    const n = sh.getLastRow();
    if (n >= 2) filas = sh.getRange(2, 1, n - 1, 3).getValues().filter(function (r) { return String(r[1]).trim() && String(r[2]).trim().toLowerCase() !== 'no'; });
  } catch (e) {}
  t = filas.map(function (r) { return '- ' + String(r[0]).trim() + ': ' + String(r[1]).trim(); }).join('\n');
  if (t) { try { cache.put('conocimiento', t, 300); } catch (e) {} }
  return t;
}

// --- Autos conocidos (hoja "cars" de tu planilla de fichas) y especialista técnico ---
// CARS_SHEET_ID (propiedad): ID de la planilla donde está la hoja "cars". Sin esa propiedad el bot funciona igual, sin lista de autos.
// IA_TECNICO (propiedad): modelo que contesta el turno en que aparece el auto: opus (por defecto), sonnet, haiku u off.
const CARS_HOJA = 'cars';
const IA_TECNICO_DEFAULT = 'opus';
function iaTecnicoModelo_() {
  const k = String(prop_('IA_TECNICO') || IA_TECNICO_DEFAULT).toLowerCase().trim();
  if (k === 'off' || k === 'no' || k === 'apagado') return null;
  return IA_MODELOS[k] || IA_MODELOS.opus;
}

/** Lista compacta de la hoja "cars": una línea por auto (modelo | años | motor | combustible). Se lee en vivo y se guarda 6 horas en memoria. */
function autosIndice_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('autos_indice');
  if (hit !== null && hit !== undefined) return hit === '-' ? '' : hit;
  let t = '';
  const id = prop_('CARS_SHEET_ID');
  if (id) {
    try {
      const sh = SpreadsheetApp.openById(id).getSheetByName(CARS_HOJA);
      const n = sh ? sh.getLastRow() : 0;
      if (n >= 2) {
        const v = sh.getRange(1, 1, n, Math.max(sh.getLastColumn(), 1)).getValues();
        const ix = {};
        v[0].forEach(function (h, i) { ix[norm_(h)] = i; });
        const get = function (r, k) { return ix[k] === undefined ? '' : String(r[ix[k]] === undefined ? '' : r[ix[k]]).trim(); };
        const vistos = {};
        const lineas = [];
        v.slice(1).forEach(function (r) {
          const modelo = get(r, 'modelo');
          if (!modelo) return;
          const anios = get(r, 'desde') || get(r, 'hasta') ? get(r, 'desde') + '-' + get(r, 'hasta') : '';
          const cid = get(r, 'carid'), pres = aNumero_(get(r, 'presupuesto'));
          const linea = [(get(r, 'marca') + ' ' + modelo).trim(), anios, short_(get(r, 'motor'), 70), get(r, 'combustible').split('|')[0].trim()].filter(Boolean).join(' | ') +
            (cid ? ' | #' + cid + (pres > 0 ? ' [con precio]' : '') : '');
          if (!vistos[linea]) { vistos[linea] = 1; lineas.push(linea); }
        });
        t = lineas.join('\n').slice(0, 40000);
      }
    } catch (e) {
      console.error('Hoja cars: ' + e);
      alerta_('cars_error', 'No pude leer la hoja cars', 'Error: ' + short_(String(e), 300) + '\nRevisá la propiedad CARS_SHEET_ID y que la hoja se llame "cars". Mientras tanto el bot funciona sin la lista de autos.', 86400);
    }
  }
  try { cache.put('autos_indice', t || '-', 21600); } catch (e) {}
  return t;
}

/** Fecha y hora legible para la hoja IA (zona horaria del script). */
function fechaIA_() {
  let tz = 'America/Argentina/Buenos_Aires';
  try { tz = Session.getScriptTimeZone() || tz; } catch (e) {}
  return Utilities.formatDate(new Date(), tz, 'dd/MM/yyyy HH:mm:ss');
}

/** Último mensaje del cliente en el historial que se le mandó a la IA (para saber qué generó cada llamada). */
function ultimoCliente_(msgs) {
  for (let i = (msgs || []).length - 1; i >= 0; i--) if (msgs[i].role === 'user') return short_(String(msgs[i].content).split('\n').pop(), 120);
  return '';
}

/** Una llamada a la API de Anthropic con registro de gasto en la hoja IA. Devuelve el input de la herramienta o null si falló. */
function iaLlamar_(wa, mod, system, tools, msgs, maxTokens, rol) {
  let res, body, detalle = '';
  const asunto = 'La IA falló y el bot usó el flujo fijo';
  paso_('Anthropic ' + mod.id + ' ' + (rol || ''));
  const pl = { model: mod.id, max_tokens: maxTokens, system: system, tools: tools, tool_choice: { type: 'auto' }, messages: msgs }; // Opus 5.5 y Sonnet 5.5 rechazan forzar la herramienta: siempre auto
  if (mod.effort) pl.output_config = { effort: mod.effort };
  try {
    res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-api-key': prop_('ANTHROPIC_KEY'), 'anthropic-version': '2023-06-01' },
      payload: JSON.stringify(pl)
    });
    body = JSON.parse(res.getContentText());
  } catch (err) {
    console.error('IA: ' + err);
    try { sheet_('IA').appendRow([Date.now(), String(wa), 0, 0, 0, 'error', short_('HTTP ' + (res ? res.getResponseCode() : '?') + ' ' + (res ? res.getContentText() : String(err)), 300), mod.id, '', '', '', rol || '', fechaIA_(), ultimoCliente_(msgs)].map(sinFormula_)); } catch (e) {}
    if (!gastoAparte_(wa)) alerta_('ia_error', asunto, 'Error: ' + short_(res ? 'HTTP ' + res.getResponseCode() + ' ' + res.getContentText() : String(err), 300) + '\nSi dice "credit balance", te quedaste sin crédito en la Console de Anthropic.', 3600);
    return null;
  }
  const u = (body && body.usage) || {};
  const tin = Number(u.input_tokens) || 0, tout = Number(u.output_tokens) || 0;
  const tcr = Number(u.cache_read_input_tokens) || 0, tcw = Number(u.cache_creation_input_tokens) || 0;
  const usd = (tin * mod.usd_in + tcw * (mod.usd_cw || mod.usd_in) + tcr * (mod.usd_cr || mod.usd_in) + tout * mod.usd_out) / 1e6;
  const tool = body && body.content ? body.content.filter(function (b) { return b.type === 'tool_use'; })[0] : null;
  try {
    gastoSumar_(usd, gastoAparte_(wa));
    chequearTope_();
    if (!tool) detalle = short_('HTTP ' + res.getResponseCode() + ' stop=' + (body && body.stop_reason) + ' tipos=' + (body && body.content ? body.content.map(function (b) { return b.type; }).join(',') : '?') + ' ' + (body && body.error ? JSON.stringify(body.error) : ''), 300);
    sheet_('IA').appendRow([Date.now(), String(wa), tin, tout, usd, tool ? 'ok' : 'error', detalle, mod.id, (body && body.model) || '', tcr, tcw, rol || '', fechaIA_(), ultimoCliente_(msgs)].map(sinFormula_));
  } catch (e) {}
  if (!tool || !tool.input) {
    console.error('IA sin resultado: ' + (res ? res.getContentText().slice(0, 300) : ''));
    if (!gastoAparte_(wa)) alerta_('ia_error', asunto, 'Respuesta: ' + short_(res ? 'HTTP ' + res.getResponseCode() + ' ' + res.getContentText() : '?', 300) + '\nSi dice "credit balance", te quedaste sin crédito en la Console de Anthropic.', 3600);
    return null;
  }
  return tool.input;
}


const IA_TOOL = {
  name: 'ficha',
  description: 'Datos del vehículo detectados hasta ahora y el próximo mensaje para el cliente.',
  input_schema: {
    type: 'object',
    properties: {
      marca: { type: 'string' }, modelo: { type: 'string' }, anio: { type: 'string' },
      motor: { type: 'string', description: 'cilindrada y combustible, ej: 1.6 nafta' },
      servicio: { type: 'string', description: 'qué necesita el cliente' },
      zona: { type: 'string', description: 'zona o barrio del cliente' },
      km: { type: 'string' }, horario: { type: 'string', description: 'días y horarios que le quedan bien' },
      semaforo: { type: 'string', enum: ['verde', 'amarillo', 'rojo'] },
      motivo: { type: 'string', description: 'por qué es amarillo o rojo, en pocas palabras' },
      plantilla: { type: 'string', enum: ['', 'focos', 'vtv'], description: 'focos si el pedido es cambiar focos o lámparas. vtv si pide la inspección o revisión pre-VTV, o que le revisen el auto antes de llevarlo a la VTV' },
      auto_id: { type: 'string', description: 'el #id (solo el número) de la línea de AUTOS CONOCIDOS que coincide con el auto del cliente por modelo, año y motor. Vacío si no está en la lista, si falta el año o si dudás entre dos líneas' },
      generacion: { type: 'string', description: 'generación o fase del modelo según el año en Argentina, ej: Clio II fase 3. Vacío si no estás seguro' },
      nota_tecnica: { type: 'string', description: 'solo para Nico, el cliente no la ve: código de motor probable, si es correa o cadena, y qué convendría confirmar. Máximo 200 caracteres' },
      ofrecer_datos: { type: 'boolean', description: 'true solo cuando tu mensaje le da a elegir entre hablar con Nico antes o seguir pasando los datos (por ejemplo ante un síntoma que hay que diagnosticar). No lo uses cuando le pedís los datos. El sistema agrega los botones Te paso los datos, Solo buscaba info y Hablar con Nico' },
      ofrecer_info: { type: 'boolean', description: 'true cuando tu respuesta contesta una pregunta suelta del cliente, o es el primer mensaje donde le pedís los datos del auto. El sistema agrega el botón Solo buscaba info' },
      listo: { type: 'boolean', description: 'true si ya están modelo, año, motor, servicio y zona' },
      insumos: { type: 'boolean', description: 'true si el trabajo que pide usa insumos o repuestos que pone Nico (aceite, filtros, pastillas, discos, líquidos, refrigerante, etc.). false si es solo diagnóstico, focos o algo que no lleva insumos' },
      duda_auto: { type: 'boolean', description: 'true si la combinación modelo, año o motor del cliente no existe o no te queda clara. No confirmes un auto que no existe: decí qué no te cierra y ofrecé las opciones que sí existen para ese año, en una sola pregunta (ej: "Mmm, no me figura el Palio 2010 con 1.6. ¿No será 1.4 o 1.8?"). La primera vez no derives, preguntá; si después de eso sigue sin cerrar, derivá. Mientras duda_auto sea true y todavía no sepas qué trabajo necesita, tampoco derives: preguntá el trabajo' },
      derivar: { type: 'boolean', description: 'true si hay que pasarlo a Nico ya' },
      respuesta: { type: 'string', description: 'mensaje corto para el cliente, con voseo. Sos el asistente y el trabajo lo hace Nico: al hablar del trabajo nombralo o usá forma impersonal ("Nico te hace el cambio de aceite", "se hace a domicilio"), nunca "hacemos el cambio", "lo hacemos a domicilio" ni "tomo el trabajo". El plural solo vale en un acuerdo corto con el cliente ("Dale, lo coordinamos", "¿Lo agendamos?"). Nunca hables como si fueras Nico ("lo hago", "puedo tomar")' }
    },
    required: ['listo', 'derivar', 'respuesta']
  }
};

function iaHistorial_(wa, desde) {
  const sh = sheet_('Mensajes');
  const last = sh.getLastRow();
  const out = [];
  if (last >= 2) {
    const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
    const escuchando = txt_('escuchando').trim();
    let tsBot = 0; // hora del último mensaje nuestro (bot o vos), para ver si el cliente escribió sin haberlo leído
    sh.getRange(from, 1, last - from + 1, 9).getValues().forEach(function (r) {
      if (String(r[1]) !== String(wa)) return;
      if (desde && Number(r[0]) < desde) return; // solo la conversación actual
      if (String(r[4]) === 'cola') return; // tus mensajes guardados para después del aviso: el cliente todavía no los vio
      const rol = r[2] === 'in' ? 'user' : 'assistant';
      let t = textoCelda_(r[5]).trim();
      if (rol === 'assistant' && t === escuchando) return; // el "Escuchando..." no es parte de la charla (ni cuenta como mensaje leído)
      if (!t) t = '[' + r[4] + ']';
      if (rol === 'user') {
        // Mensajes cruzados: la hora de un mensaje entrante es la de WhatsApp (cuando lo mandó). Si es anterior o casi igual a la
        // de nuestro último mensaje, lo escribió sin haberlo leído: probablemente sigue contestando lo anterior. Los botones no cuentan.
        if (tsBot && Number(r[0]) < tsBot + TARDE_MS && ['interactive', 'button'].indexOf(String(r[4])) < 0) {
          t = '[escrito antes de leer tu último mensaje: probablemente sigue respondiendo lo que preguntaste antes] ' + t;
        }
      } else tsBot = Number(r[0]) || tsBot;
      out.push({ role: rol, content: t });
    });
  }
  let h = out.slice(-IA_HISTORIAL);
  const m = [];
  h.forEach(function (x) { // la API pide roles alternados
    if (m.length && m[m.length - 1].role === x.role) m[m.length - 1].content += '\n' + x.content;
    else m.push({ role: x.role, content: x.content });
  });
  while (m.length && m[0].role !== 'user') m.shift();
  return m;
}

/**
 * La herramienta que se le pasa a la IA. Con IA_REQUERIDOS = si, los datos que el código necesita son obligatorios (pueden ir vacíos).
 * Lección del bot de AdriAngel: Haiku omite los campos opcionales y parece que "no entendió". Acá el código ya arrastra lo dicho en turnos
 * anteriores, así que va apagado: antes de prenderlo, corré charlaExamen con la llave en si y en no y compará (el examen usa esta misma función).
 */
const IA_REQUERIDOS = ['modelo', 'anio', 'motor', 'servicio', 'zona', 'semaforo', 'plantilla', 'listo', 'derivar', 'respuesta'];
function iaTool_() {
  if (!/^si$/i.test(prop_('IA_REQUERIDOS'))) return IA_TOOL;
  const t = JSON.parse(JSON.stringify(IA_TOOL));
  t.input_schema.required = IA_REQUERIDOS;
  t.description += ' Completá siempre modelo, anio, motor, servicio, zona, semaforo y plantilla: lo que el cliente no dijo va vacío, sin adivinar.';
  return t;
}

/** Llama a la IA con el historial. Devuelve {datos, listo, derivar, respuesta} o null si algo falla. modeloForzado: para el turno del auto. */
function iaFicha_(ctx, modeloForzado) {
  const c = ctx.c;
  const msgs = iaHistorial_(c.wa_id, Number(c.sesion_ts) || 0);
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return null;
  const system = systemIA_(c, !modeloForzado); // el turno de Opus es uno por charla: cachearlo costaría más
  if (!system) return null;
  let d = iaLlamar_(c.wa_id, modeloForzado || iaModelo_(), system, [iaTool_()], msgs, IA_MAX_TOKENS, modeloForzado ? 'turno del auto' : 'conversación');
  if (!d && !modeloForzado && iaRespaldo_()) d = iaLlamar_(c.wa_id, iaRespaldo_(), system, [iaTool_()], msgs, IA_MAX_TOKENS, 'respaldo'); // Anthropic saturado o caído: otro modelo antes de pasártelo
  if (!d) return null;
  // Un motor propuesto por la IA y no confirmado ("1.6 nafta (a confirmar)") no cuenta como dicho: si no, no lo vuelve a pedir y cierra sin él.
  // "sin confirmar" sí cuenta: es el cliente diciendo que no lo sabe, y no hay que insistir.
  if (/\ba confirmar\b|probable|dudos|\?/i.test(String(d.motor || ''))) d.motor = ''; // antes de limpiar: un motor propuesto no se da por dicho
  ['servicio', 'zona', 'motor'].forEach(function (k) { if (d[k] != null) d[k] = limpiarCampo_(d[k]); }); // "Patagonia (falta el barrio)" queda "Patagonia": lo que dijo el cliente
  if (/confirmar|falta|pendiente|sin barrio|no es (un )?barrio|\?/i.test(String(d.zona || ''))) d.zona = ''; // si no queda nada que haya dicho el cliente, se vuelve a pedir
  // Lo que el cliente ya dijo en turnos anteriores no se pierde si la IA no lo repite en este
  const prev = datosIA_(c);
  CAMPOS_FICHA.forEach(function (k) { if (!String(d[k] || '').trim() && String(prev[k] || '').trim()) d[k] = prev[k]; });
  const guardar = {};
  CAMPOS_FICHA.forEach(function (k) { if (String(d[k] || '').trim()) guardar[k] = short_(d[k], 80); });
  d.auto_id = String(d.auto_id || '').replace(/\D/g, '') || String(prev.auto_id || '');
  if (d.auto_id) guardar.auto_id = d.auto_id; // no va en "Ya dijo": es para cotizar
  const dudaAntes = !!prev.duda;
  if (dudaAntes || (d.duda_auto && String(d.servicio || '').trim())) guardar.duda = 1; // ya se le preguntó una vez por el auto que no cierra (con el trabajo ya dicho)
  c.datos = JSON.stringify(guardar);
  if (guardar.zona && norm_(guardar.zona) !== norm_(prev.zona)) anotarZona_(c.wa_id, guardar.zona);
  // Turno del auto: la primera vez que aparece el auto (modelo y año o motor), ese turno lo contesta el modelo fuerte. Lo decide el código, no la IA.
  const clave = String(d.modelo || '').trim() && (String(d.anio || '').trim() || String(d.motor || '').trim()) ? norm_([d.modelo, d.anio].join(' ')) : '';
  const fuerte = iaTecnicoModelo_();
  if (!modeloForzado && clave && clave !== String(c.auto_ia || '') && fuerte && fuerte.id !== iaModelo_().id && iaActiva_() && !iaLimiteDia_(c.wa_id)) {
    c.auto_ia = clave; // una sola vez por auto, aunque falle
    const r2 = iaFicha_(ctx, fuerte);
    if (r2) return r2;
  }
  let resp = String(d.respuesta || '').trim();
  // No le creemos el "listo" a ciegas: tienen que estar los cinco datos, si no se pregunta el que falta
  const NOMBRE = { modelo: 'el modelo', anio: 'el año', motor: 'el motor (cilindrada y si es nafta o diésel)', servicio: 'qué trabajo necesitás', zona: 'de qué zona sos' };
  if (c.zona && !String(d.zona || '').trim()) d.zona = c.zona; // la zona ya validada cuenta como dicha
  const falta = ['modelo', 'anio', 'motor', 'servicio', 'zona'].filter(function (k) { return !(k === 'motor' && sinMotor_(d.plantilla || c.plantilla)); }).filter(function (k) { return !String(d[k] || '').trim(); });
  if (d.listo && falta.length && !d.derivar) { // no le creemos el "listo" a ciegas: se pide todo lo que falta en un solo mensaje
    d.listo = false;
    red_(c.wa_id, 'listo_sin_datos', falta.join(', '));
    const partes = falta.map(function (k) { return NOMBRE[k]; });
    resp = 'Me falta ' + (partes.length > 1 ? partes.slice(0, -1).join(', ') + ' y ' + partes[partes.length - 1] : partes[0]) + '.';
  }
  // Con duda sobre el auto, no se deriva sin saber qué trabajo necesita: se lo pregunta antes (el chat le llega a Nico con motivo)
  if (d.derivar && d.duda_auto && !String(d.servicio || '').trim() && String(d.semaforo || '').toLowerCase() !== 'rojo') {
    d.derivar = false;
    red_(c.wa_id, 'duda_auto', 'sin el trabajo');
    resp = 'Mmm, no me queda claro el modelo, eso te lo confirma Nico. Contame qué trabajo necesitás hacerle.';
  }
  // Auto que no existe (Palio 2010 1.6): la primera vez se le pregunta con opciones, no se deriva. Si ya se le preguntó, recién ahí va a Nico.
  if (d.duda_auto && d.derivar && !dudaAntes && String(d.semaforo || '').toLowerCase() !== 'rojo') {
    d.derivar = false; d.listo = false;
    red_(c.wa_id, 'duda_auto', 'primera vez');
    if (!/\?/.test(resp)) resp = 'Mmm, no me figura esa combinación de modelo, año y motor. ¿Lo podés chequear en la cédula verde o en el manual?';
  } else if (d.duda_auto && d.derivar && dudaAntes && (!resp || /no me (termina de )?cierra|no me (queda|qued[oó]) claro|no me figura|no existe/i.test(resp))) {
    resp = 'Dale, lo ve Nico directamente y te escribe.'; // ya se le preguntó: no se le repite que no cierra
  }
  // Freno de seguridad: la IA solo puede nombrar montos que estén escritos en la hoja Conocimiento. Cualquier otro, no se envía y se deriva.
  const base = (conocimiento_() + ' ' + (cotizDe_(c).texto || '') + ' ' + (sinMotor_(c.plantilla) ? txt_(c.plantilla + '_precio') : '')).replace(/\s/g, ''); // el precio que ya le mandó el bot también vale
  const montos = resp.match(/\$\s?[\d.,]+/g) || [];
  const montoRaro = montos.some(function (m) { return base.indexOf(m.replace(/\s/g, '').replace(/[.,]$/, '')) < 0; });
  if (montoRaro || (!montos.length && /\bpesos\b|\busd\b|d[oó]lares|\blucas\b/i.test(resp))) { red_(c.wa_id, 'monto_no_listado', short_(montos.join(' ') || resp, 100)); return { datos: d, listo: false, derivar: true, respuesta: '' }; }
  return { datos: d, listo: !!d.listo, derivar: !!d.derivar, respuesta: resp };
}

/**
 * El prompt de la IA, igual para el bot y para el examen de charla. null si falta la hoja Reglas o Conocimiento.
 * Lo fijo va primero y se guarda en caché (5 minutos): reglas, conocimiento y lista de autos. Lo que cambia va después, para no romper el caché.
 */
function systemIA_(c, cachear) {
  const reglas = reglas_(), conoc = conocimiento_();
  if (!reglas || !conoc) { // sin reglas o sin conocimiento la IA contestaría sin criterio: se usa el flujo fijo y te avisa
    alerta_('sin_reglas', 'La IA está apagada: falta la hoja Reglas o Conocimiento', 'La hoja ' + (!reglas ? 'Reglas' : 'Conocimiento') + ' está vacía o no se pudo leer. Mientras tanto el bot agradece y te pasa cada chat.', 21600);
    return null;
  }
  const idx = autosIndice_();
  const fijo = reglas + '\n\nCONOCIMIENTO DEL NEGOCIO:\n' + conoc + (idx ? '\n\nAUTOS CONOCIDOS (modelo | años | motor | combustible | #id):\n' + idx +
    (/\[con precio\]/.test(idx) && cotizarModo_() === 'on' ? '\n\nPRECIO DEL SERVICE: si el auto del cliente es uno marcado [con precio] y pide service o cambio de aceite, el sistema le manda el precio solo, con lo del servicio a domicilio, los insumos y el informe. En ese caso tu respuesta es corta: confirmá el auto en pocas palabras y hacé la pregunta que falte, sin hablar de domicilio, insumos, informe ni precio (no digas que Nico le pasa el precio ni escribas montos).' : '') : '');
  const system = [{ type: 'text', text: fijo }];
  if (cachear) system[0].cache_control = { type: 'ephemeral' };
  system.push({ type: 'text', text: contexto_(c) });
  return system;
}

/* ---------- Precio automático del service (hoja cars: carID y presupuesto) ---------- */

function cotizarModo_() {
  const v = String(prop_('COTIZAR') || 'on').toLowerCase().trim();
  return v === 'off' || v === 'sombra' ? v : 'on';
}

/** "$ 279.000", "279000", "16.848,98" -> número. */
function aNumero_(v) {
  if (typeof v === 'number') return v;
  const t = String(v || '').replace(/[^\d,.-]/g, '');
  if (!t) return 0;
  return Number(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/[.,]/g, '')) || 0;
}

/** Autos de la hoja cars con su carID y presupuesto, leídos en vivo y guardados 10 minutos (si cambiás un precio, a los 10 minutos ya vale). */
function tablaPrecios_() {
  const cache = CacheService.getScriptCache();
  try { const hit = cache.get('precios_cars'); if (hit) return JSON.parse(hit); } catch (e) {}
  const out = {};
  const id = prop_('CARS_SHEET_ID');
  if (!id) return out;
  try {
    const sh = SpreadsheetApp.openById(id).getSheetByName(CARS_HOJA);
    const n = sh ? sh.getLastRow() : 0;
    if (n >= 2) {
      const v = sh.getRange(1, 1, n, Math.max(sh.getLastColumn(), 1)).getValues();
      const ix = {}; v[0].forEach(function (h, i) { ix[norm_(h)] = i; });
      if (ix.carid === undefined || ix.presupuesto === undefined) return out;
      const g = function (r, k) { return ix[k] === undefined ? '' : String(r[ix[k]] === undefined ? '' : r[ix[k]]).trim(); };
      v.slice(1).forEach(function (r) {
        const cid = g(r, 'carid').replace(/\D/g, '');
        if (!cid) return;
        out[cid] = { marca: g(r, 'marca'), modelo: g(r, 'modelo'), version: g(r, 'version'), incluye: g(r, 'incluye'), desde: Number(g(r, 'desde')) || 0, hasta: Number(g(r, 'hasta')) || 0, motor: g(r, 'motor'), p: aNumero_(g(r, 'presupuesto')) };
      });
    }
  } catch (e) { console.error('Precios cars: ' + e); }
  try { cache.put('precios_cars', JSON.stringify(out), 600); } catch (e) {}
  return out;
}

/**
 * Nombre corto del auto, igual que el título del mensaje de WhatsApp de Autos:
 * modelo y motor se cortan en el primer paréntesis; si el motor trae cilindrada queda "1.5" más la familia si hay (Sigma, Fire, Dragon),
 * sin siglas (VVT, TSI, DOHC) ni códigos con números (L15A7); si no trae cilindrada, va el motor tal cual (sin el paréntesis).
 */
function autoEtiqueta_(marca, modelo, motor) {
  const corta = function (t) { return String(t || '').split('(')[0].trim(); };
  const mot = corta(motor);
  const cil = (mot.match(/\b(\d\.\d)\s*L?\b/i) || [])[1];
  let m = mot;
  if (cil) {
    const NO = /^(dual|twin|turbo|cam|valve|valvulas|válvulas|cdi|hdi)$/i;
    const fam = mot.split(/\s+/).filter(function (w) { return /^[A-ZÁÉÍÓÚ][a-záéíóúñ]+$/.test(w) && !NO.test(w); })[0];
    m = cil + (fam ? ' ' + fam : '');
  }
  return [String(marca || '').trim(), corta(modelo), m].filter(Boolean).join(' ');
}

function cotizDe_(c) { try { return c.cotiz ? JSON.parse(c.cotiz) : {}; } catch (e) { return {}; } }

function formatoPesos_(n) { return '$ ' + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }

/**
 * ¿Le mandamos el precio del service en este turno? Solo si: la IA eligió un auto de la lista (auto_id), ese auto tiene presupuesto > 0,
 * el modelo que dijo el cliente coincide con el de la hoja, el año está dentro del rango, pide service o aceite, y todavía no se lo mandamos en esta charla.
 * Si hay otra línea del mismo modelo y años con otro precio, además tiene que haber dicho el motor. Cualquier duda: no cotiza (lo hacés vos).
 */
function cotizacion_(c, r) {
  const modo = cotizarModo_();
  if (modo === 'off' || !r || !r.datos) return null;
  const d = r.datos;
  const sem = String(d.semaforo || '').toLowerCase();
  if (sem === 'rojo' || d.plantilla === 'focos' || d.plantilla === 'vtv' || c.plantilla === 'vtv' || d.duda_auto) return null;
  if (!/service|aceite|filtro|mantenimiento|lubric/i.test(String(d.servicio || ''))) return null;
  const ya = cotizDe_(c);
  if (ya.monto && Number(ya.ts) >= (Number(c.sesion_ts) || 0)) return null; // una vez por charla
  const id = String(d.auto_id || '').replace(/\D/g, '');
  if (!id) return null;
  const tabla = tablaPrecios_(), a = tabla[id];
  if (!a || !(a.p > 0)) return null;
  const dicho = ' ' + norm_([d.marca, d.modelo, d.generacion].join(' ')) + ' ';
  const pal = norm_(a.modelo).split(' ').filter(Boolean);
  if (!pal.length || pal.some(function (w) { return dicho.indexOf(' ' + w + ' ') < 0; })) return null; // "Gol" no alcanza para "Gol Power"
  const anio = Number((String(d.anio || '').match(/(19|20)\d{2}/) || [])[0]) || 0;
  if (!anio || (a.desde && anio < a.desde) || (a.hasta && anio > a.hasta)) return null;
  const otro = Object.keys(tabla).some(function (k) {
    const b = tabla[k];
    return k !== id && norm_(b.modelo) === norm_(a.modelo) && norm_(b.marca) === norm_(a.marca) && (!b.desde || anio >= b.desde) && (!b.hasta || anio <= b.hasta) && b.p !== a.p;
  });
  if (otro && !String(d.motor || '').trim()) return null;
  const auto = autoEtiqueta_(a.marca, a.modelo, a.motor);
  const incluye = a.incluye || 'Mano de obra, filtros y aceite';
  return { id: id, monto: a.p, auto: auto, texto: txt_('cotizacion').replace(/\{auto\}/g, auto).replace(/\{monto\}/g, formatoPesos_(a.p)).replace(/\{incluye\}/g, incluye) };
}

/** Deja registrado el precio en la charla (en modo sombra solo lo anota en la ficha para vos) y devuelve los mensajes a mandar ([] en sombra). */
function partesCotizacion_(ctx, cot) {
  const c = ctx.c;
  const sombra = cotizarModo_() === 'sombra';
  c.cotiz = JSON.stringify({ id: cot.id, monto: cot.monto, texto: sombra ? '' : formatoPesos_(cot.monto), ts: Date.now(), sombra: sombra });
  c.ficha = short_((c.ficha ? c.ficha + ' | ' : '') + (sombra ? 'Precio de tabla (no se le mandó): ' : 'Le mandé el precio de tabla: ') + formatoPesos_(cot.monto) + ' (auto #' + cot.id + ')', 600);
  if (sombra) return [];
  return cot.texto.split('||').map(function (x) { return x.trim(); }).filter(Boolean);
}

/** Manda el precio. El último mensaje lleva los botones de siempre ("Solo buscaba info" y "Hablar con Nico"); los anteriores se le pegan si entran. */
function enviarCotizacion_(ctx, cot) {
  const partes = partesCotizacion_(ctx, cot);
  if (!partes.length) return;
  if (ctx.c.estado === 'humano') { botText_(ctx, partes.join('||')); return; }
  enviarConBotones_(ctx, partes);
}

/** Varios mensajes donde el último lleva botones: si el anterior entra (PARTIR_BOTONES letras), va pegado arriba del de los botones. */
function enviarConBotones_(ctx, partes) {
  const ult = partes[partes.length - 1];
  const antes = juntarPartes_(partes.slice(0, -1));
  const maxB = Number(prop_('PARTIR_BOTONES')) || 1000;
  let cuerpo = ult;
  if (antes.length && (antes[antes.length - 1] + '\n\n' + ult).length <= Math.min(maxB, 1024)) cuerpo = antes.pop() + '\n\n' + ult;
  antes.forEach(function (x) { botText_(ctx, x); });
  botSalida_(ctx, cuerpo);
}

/** ¿Ya salió el precio en esta charla? (el mensaje del precio ya trae lo del domicilio: no se repite al cerrar) */
/**
 * Cierre sin precio automático: si la IA dice solo "Nico te escribe para coordinar", el cliente cree que falta algo y pregunta el precio.
 * Se le aclara que Nico le pasa el presupuesto. Si ya habla de presupuesto o precio, queda como está.
 */
function cierreConPresupuesto_(t) {
  t = String(t || '');
  if (!t || /presupuesto|precio|cotiz/i.test(t)) return t;
  const n = t.replace(/\bpara coordinar\b/i, 'para pasarte el presupuesto y coordinar');
  if (n !== t) return n;
  return t.replace(/\bNico te (escribe|contacta|va a escribir)\b/i, function (m) { return m + ' con el presupuesto'; });
}

/** ¿En esta charla ya se le dijo que es a domicilio (el bot, vos o la respuesta que sale ahora)? Para no repetir el texto domicilio. */
function yaHabloDomicilio_(c, textoAhora) {
  if (/domicilio/i.test(String(textoAhora || ''))) return true;
  try { return CacheService.getScriptCache().get('dom_' + c.wa_id) === String(Number(c.sesion_ts) || 0); } catch (x) { return false; }
}

function cotizoEnCharla_(c) { const z = cotizDe_(c); return !!(z.monto && !z.sombra && Number(z.ts) >= (Number(c.sesion_ts) || 0)); }

const CAMPOS_FICHA = ['marca', 'modelo', 'anio', 'motor', 'servicio', 'zona', 'km', 'horario'];
const FALTA_FICHA = ['modelo', 'anio', 'motor', 'servicio', 'zona'];

/**
 * Haiku a veces escribe comentarios adentro de los campos: "Embrague que patina (el cliente también había pedido service)",
 * "Embrague. Además consultó por service". Se borran los paréntesis y las oraciones extra que hablan del cliente o de la charla.
 */
function limpiarCampo_(v) {
  const META = /cliente|pidi[oó]|consulta|consult[oó]|mencion[oó]|tambi[eé]n|inicial|antes|confirma|falta|pendiente|anot|sin barrio/i;
  let t = String(v || '').replace(/\s*\(([^)]*)\)/g, function (m, adentro) { return META.test(adentro) ? '' : m; });
  const partes = t.split(/\s*[.;]\s+/);
  t = [partes[0]].concat(partes.slice(1).filter(function (p) { return p && !META.test(p); })).join('. ');
  return t.replace(/[\s.;,]+$/, '').trim();
}

/** Trabajos que no necesitan el motor para cerrar la ficha (focos, inspección pre-VTV). */
function sinMotor_(plantilla) { return plantilla === 'focos' || plantilla === 'vtv'; }

function datosIA_(c) { try { return c.datos ? JSON.parse(c.datos) : {}; } catch (e) { return {}; } }

/** Bloque chico que cambia en cada mensaje (va después de la parte cacheada): hora, datos ya dados, qué falta y cuánto ir al grano. */
function contexto_(c) {
  const ahora = new Date();
  const dias = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const d = datosIA_(c);
  if (c.zona && !d.zona) d.zona = c.zona;
  const out = ['CONTEXTO ACTUAL',
    '- Ahora: ' + dias[Number(Utilities.formatDate(ahora, TZ, 'u'))] + ' ' + Utilities.formatDate(ahora, TZ, 'dd/MM/yyyy HH:mm') + '.'];
  if (c.zona) out.push('- Zona del cliente (ya validada): ' + c.zona + '.');
  const ya = CAMPOS_FICHA.filter(function (k) { return String(d[k] || '').trim(); });
  if (ya.length) out.push('- Ya dijo (no lo vuelvas a pedir, salvo que se contradiga): ' + ya.map(function (k) { return k + ': ' + d[k]; }).join(', ') + '.');
  const falta = FALTA_FICHA.filter(function (k) { return !(k === 'motor' && sinMotor_(c.plantilla)) && !String(d[k] || '').trim(); });
  out.push(falta.length ? '- Falta para cotizar: ' + falta.join(', ') + '.' : '- Ya están todos los datos para cotizar: cerrá con listo=true salvo que haya algo que aclarar. Si el auto no está marcado [con precio] o el trabajo no es el service de aceite, al cerrar decí que Nico le pasa el presupuesto (no solo "para coordinar"), sin repetir lo del domicilio si ya se lo dijiste.');
  const ant = historialDe_(c).filter(function (x) { return Number(x.ts) < (Number(c.sesion_ts) || 0); }); // solo las de charlas anteriores
  if (ant.length) out.push('- Consultas anteriores de este número que ya le llegaron a Nico: ' + ant.map(function (x) { return Utilities.formatDate(new Date(Number(x.ts)), TZ, 'dd/MM') + ' ' + x.r; }).join(' | ') +
    '. Si pregunta por una de esas o dice que no le contestaron, no le pidas los datos de nuevo: decile que Nico ya la tiene y derivá (derivar=true). Si pide algo nuevo, seguí normal y no las menciones.');
  (c._ctxExtra || []).forEach(function (l) { out.push(l); });
  const t = Number(c.ia_turnos) || 0;
  if (t >= 2) out.push('- Ya van ' + t + ' mensajes tuyos (máximo ' + IA_MAX_TURNOS + '): andá al grano. Solo lo que hace falta, sin introducciones ni repetir lo que ya dijiste.');
  return out.join('\n');
}

function resumenFicha_(d) {
  const auto = [d.marca, d.generacion || d.modelo, d.motor, d.anio].filter(Boolean).join(' ');
  const sem = d.semaforo ? String(d.semaforo).toUpperCase() + (d.motivo && d.semaforo !== 'verde' ? ' (' + d.motivo + ')' : '') : '';
  return short_([sem, auto, d.servicio ? 'trabajo: ' + d.servicio : '', d.horario ? 'horario: ' + d.horario : '', d.km ? d.km + ' km' : '',
    d.nota_tecnica ? 'Sugerido por la IA, verificar: ' + d.nota_tecnica : ''].filter(Boolean).join(' | '), 480);
}

/** Paso de ficha: con IA arma la ficha preguntando lo que falta; sin IA (o si falla) agradece y pasa a Nico. */
function fichaStep_(ctx, p) {
  const c = ctx.c;
  const turnos = Number(c.ia_turnos) || 0;
  const limiteDia = iaLimiteDia_(c.wa_id);
  const activa = iaActiva_() && !limiteDia;
  if (activa && turnos < IA_MAX_TURNOS && yaDijo_(p.texto)) { red_(c.wa_id, 'ya_dijo', short_(p.texto, 80)); try { recuperarDicho_(c); } catch (e) { console.error('ya dijo: ' + e); } }
  const r = (activa && turnos < IA_MAX_TURNOS) ? iaFicha_(ctx) : null;
  if (!r) {
    if (!activa || turnos >= IA_MAX_TURNOS) { // dejamos constancia de por qué no se usó la IA
      try { sheet_('IA').appendRow([Date.now(), String(c.wa_id), 0, 0, 0, 'omitida', !prop_('ANTHROPIC_KEY') ? 'falta ANTHROPIC_KEY' : (limiteDia ? 'límite diario del cliente' : !activa ? 'tope de gasto del mes' : 'máximo de preguntas (' + turnos + ')'), '', '', '', '', '', fechaIA_(), short_(p.texto, 120)].map(sinFormula_)); } catch (e) {}
    }
    c.ficha = short_(((c.ficha ? c.ficha + ' | ' : '') + p.texto), 200);
    c.estado = 'humano';
    historialPush_(c, datosIA_(c));
    botText_(ctx, txt_('gracias'));
    notify_(ctx, 'Ficha recibida', p);
    pruebaAviso_(ctx);
    return;
  }
  c.ia_turnos = turnos + 1;
  if (!c.zona && r.datos.zona) c.zona = short_(r.datos.zona, 60);
  const resumen = resumenFicha_(r.datos);
  const cz = cotizDe_(c);
  if (resumen) c.ficha = resumen + (cz.monto && Number(cz.ts) >= (Number(c.sesion_ts) || 0) ? ' | ' + (cz.sombra ? 'Precio de tabla (no se le mandó): ' : 'Le mandé el precio de tabla: ') + formatoPesos_(cz.monto) + ' (auto #' + cz.id + ')' : '');
  if (r.datos.plantilla === 'focos' && c.plantilla !== 'focos' && !r.derivar) { // mensaje armado de Nico, una sola vez
    c.plantilla = 'focos';
    const duda = String(r.datos.semaforo || '').toLowerCase() === 'amarillo' ? '\n\n' + txt_('focos_duda') : ''; // si no está claro que sea el foco, el precio se aclara
    botButtons_(ctx, txt_('focos_precio') + duda, [{ id: 'foco_si', title: txt_('focos_btn_si') }, { id: 'foco_no', title: txt_('focos_btn_no') }]);
    return;
  }
  if (r.datos.plantilla === 'vtv' && c.plantilla !== 'vtv' && !r.derivar) { // inspección pre-VTV: el mensaje armado de Nico, una sola vez
    c.plantilla = 'vtv';
    const dv = r.datos;
    const pregunta = !String(dv.zona || c.zona || '').trim() ? txt_('vtv_zona') : !(String(dv.modelo || '').trim() && String(dv.anio || '').trim()) ? txt_('vtv_auto') : '';
    if (pregunta) { r.listo = false; botText_(ctx, txt_('vtv_precio') + '\n\n' + pregunta); return; }
    botText_(ctx, txt_('vtv_precio')); // ya dijo todo en el primer mensaje: el precio y después el cierre de siempre
  }
  // La IA le dijo que Nico le escribe (o que ya tiene todo) sin marcar listo ni derivar: el chat quedaba en la ficha, a Nico no le llegaba
  // ningún aviso y el cliente se quedaba esperando. Lo que el bot promete se cumple: el chat pasa a Nico con lo que haya, sin otro mensaje.
  let prometio = false;
  if (!r.listo && !r.derivar && promesaSinCierre_(r.respuesta)) { r.derivar = true; prometio = true; red_(c.wa_id, 'promesa_sin_aviso', short_(r.respuesta, 150)); }
  const cierra = r.derivar || r.listo || c.ia_turnos >= IA_MAX_TURNOS;
  if (!cierra) {
    if (r.respuesta) r.respuesta = separarPedido_(r.respuesta);
    const cot = cotizacion_(c, r);
    if (cot) { // primero el precio (con los botones) y al final la pregunta de la IA, para que no quede tapada
      enviarCotizacion_(ctx, cot);
      if (r.respuesta) botText_(ctx, r.respuesta);
      return;
    }
    // La IA repite lo último que salió y no pregunta nada (otra despedida): 👍 en vez de otro mensaje cobrado, y el chat vuelve al bot
    if (!r.datos.ofrecer_datos && repiteUltimo_(c.wa_id, r.respuesta) && reaccionCortesia_(c.wa_id, c.ultimo_in_id)) {
      c.estado = 'bot';
      red_(c.wa_id, 'repite_ultimo', short_(r.respuesta, 100));
      return;
    }
    if (r.datos.ofrecer_datos && r.respuesta) botSalida_(ctx, r.respuesta, true);
    else if (r.datos.ofrecer_info && r.respuesta) botSalida_(ctx, r.respuesta);
    else if (r.respuesta) botText_(ctx, r.respuesta);
    return;
  }
  c.estado = 'humano';
  historialPush_(c, r.datos);
  const cotF = cotizacion_(c, r);
  const salen = [(r.listo || r.derivar) && r.respuesta ? r.respuesta : txt_('gracias')];
  if (cotF) partesCotizacion_(ctx, cotF).forEach(function (x) { salen.push(x); });
  const sem = String(r.datos.semaforo || '').toLowerCase();
  if (!cotF && !cotizoEnCharla_(c) && !r.derivar && sem !== 'rojo') salen[0] = cierreConPresupuesto_(salen[0]);
  if (r.datos.insumos && sem !== 'rojo' && !cotizoEnCharla_(c) && !yaHabloDomicilio_(c, salen[0])) salen.push(txt_('domicilio')); // al cerrar un trabajo con insumos: el plus del domicilio (si ya salió el precio, ya lo dijo)
  botText_(ctx, salen.join('||')); // los cortos salen juntos en un solo mensaje
  notify_(ctx, prometio ? 'El bot le dijo que le escribís (la ficha no estaba cerrada)' : r.derivar ? 'La IA te deriva este chat' : 'Ficha recibida' + (sem === 'rojo' ? ' (ROJO)' : sem === 'amarillo' ? ' (amarillo)' : ''), p);
  pruebaAviso_(ctx);
}

/**
 * La respuesta de la IA promete que Nico se ocupa ("Nico te escribe", "le paso tus datos a Nico", "ya tengo todo") y no pide nada más:
 * sin pregunta y sin pedido de datos ("pasame", "me falta"). "Pasame el modelo y Nico te arma el presupuesto" no cuenta: sigue juntando datos.
 */
const PROMESA_RE = /\bnico (te|le|les|los|las) (va a |va a estar |estar[aá] )?(escrib|contact|respond|contest|llam|habl|confirm|avis|cotiz|pas[aá] |pasa(r|r[aá])? |arm[aá] |arma(r|r[aá])? |mand[aá] |manda(r|r[aá])? )|\b(paso|pasamos|derivo|aviso|avisamos|comento|consulto|pregunto|mando|dejo|hago llegar)( \S+){0,4} (a|con|para) nico\b|\b(te|se) lo (confirma|pasa|dice|cotiza|arma|responde|contesta|resuelve) nico\b|\bya (le )?(avis[eé]|pas[eé])( \S+){0,3} a nico\b|\bya tengo (todo|todos los datos|lo que (necesito|hace falta|hacía falta))\b|\bqued[aá]s? (anotad|agendad)[oa]\b/i;
const PIDE_DATO_RE = /\b(pas[aá]me|cont[aá]me|dec[ií]me|mand[aá]me|confirm[aá]me|indic[aá]me|necesito|(me|nos) falta|falta(r[ií]a)?n? (el|la|los|las|saber|un|una|tu)\b|cuando (me |tengas|puedas)|en cuanto (me |tenga)|apenas (me |tenga)|si me (pas|dec|mand|cont|confirm))/i;
function promesaSinCierre_(respuesta) {
  const t = String(respuesta || '');
  return !!t.trim() && !/[?¿]/.test(t) && !PIDE_DATO_RE.test(t) && PROMESA_RE.test(t);
}

/** Texto del bot: si existe en la hoja "Textos" (clave, texto) usa ese, si no el que viene por defecto. */
function txt_(k) {
  const cache = CacheService.getScriptCache();
  let m = null;
  try { m = JSON.parse(cache.get('textos') || 'null'); } catch (e) { m = null; }
  if (!m) {
    m = {};
    const sh = sheet_('Textos');
    const n = sh.getLastRow();
    if (n >= 2) sh.getRange(2, 1, n - 1, 2).getValues().forEach(function (r) { if (r[0] && String(r[1]).trim()) m[String(r[0]).trim()] = String(r[1]); });
    try { cache.put('textos', JSON.stringify(m), 300); } catch (e) {}
  }
  if (m[k]) return m[k];
  if (TXT[k]) return TXT[k];
  alerta_('txt_' + k, 'Falta un texto en la hoja Textos', 'El bot necesitó el texto "' + k + '" y no está en la hoja Textos (o está vacío). Mientras tanto mandó un mensaje genérico. Agregá una fila con la clave ' + k + '.', 21600);
  return TXT_RESPALDO;
}

function norm_(t) {
  return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Compara el texto del cliente con la hoja "Zonas" (A: zona, B: alias separados por coma, C: aviso opcional, ej. "Esa zona lleva $5.000 de traslado",
 * D: atiende si/no). Sin acentos ni mayúsculas. La hoja se llena sola (anotarZona_), así que una zona que no está se acepta igual:
 * solo deriva a Nico una zona marcada atiende = no.
 */
function buscarZona_(texto) {
  const sh = sheet_('Zonas');
  const n = sh.getLastRow();
  if (n < 2) return { ok: true, nombre: '', aviso: '' };
  const vals = sh.getRange(2, 1, n - 1, 4).getValues();
  const i = zonaFila_(vals, texto);
  if (i < 0) return { ok: true, nombre: '', aviso: '' };
  return { ok: norm_(vals[i][3]) !== 'no', nombre: String(vals[i][0]), aviso: String(vals[i][2] || '') };
}

/** Índice de la fila de Zonas cuyo nombre o alguno de sus alias aparece en el texto, o -1. */
function zonaFila_(vals, texto) {
  const t = ' ' + norm_(texto) + ' ';
  for (let i = 0; i < vals.length; i++) {
    const nombres = [vals[i][0]].concat(String(vals[i][1] || '').split(','));
    for (let j = 0; j < nombres.length; j++) {
      const k = norm_(nombres[j]);
      if (k && t.indexOf(' ' + k + ' ') >= 0) return i;
    }
  }
  return -1;
}

/**
 * Base de zonas: cada zona que dice un cliente suma una consulta en la hoja Zonas; si no está (ni como alias), se agrega una fila.
 * Un mismo chat cuenta una sola vez por zona cada 12 h. Para juntar dos nombres del mismo barrio, poné uno como alias del otro y borrá la fila repetida.
 * Corre con el candado tomado. Nunca frena al bot: si falla, queda en Errores.
 */
function anotarZona_(wa, zona) {
  try {
    zona = String(zona || '').replace(/\s+/g, ' ').trim();
    const k = norm_(zona);
    if (!k || k.length > 50 || /\b(19[89]\d|20[0-3]\d)\b/.test(k)) return; // un mensaje entero con el auto no es una zona
    if (/\b\d{3,5}\b/.test(k)) return; // "Zapiola 3100" es una dirección, no un barrio: no va a la base de zonas
    const cache = CacheService.getScriptCache(), ck = 'zn_' + wa + '_' + k.replace(/ /g, '_').slice(0, 60);
    if (cache.get(ck)) return;
    cache.put(ck, '1', 43200);
    const sh = sheet_('Zonas');
    const n = sh.getLastRow();
    const vals = n >= 2 ? sh.getRange(2, 1, n - 1, H_ZONAS.length).getValues() : [];
    const i = zonaFila_(vals, zona);
    if (i >= 0) {
      sh.getRange(i + 2, 5, 1, 2).setValues([[(Number(vals[i][4]) || 0) + 1, new Date()]]);
      return;
    }
    const nombre = zona.charAt(0).toUpperCase() + zona.slice(1);
    sh.appendRow([sinFormula_(nombre), '', '', '', 1, new Date()]);
  } catch (e) { logError_(wa, 'zonas', 'error', short_(String(e), 300)); }
}

/** Texto del bot. Si trae "||" son varios mensajes; los cortos se juntan en uno (ver juntarPartes_): cada mensaje se cobra. */
function botText_(ctx, texto) {
  const partes = juntarPartes_(String(texto || '').split('||').map(function (x) { return x.trim(); }).filter(Boolean));
  if (partes.length > 1) { partes.forEach(function (x) { botText_(ctx, x); }); return; }
  if (partes.length === 1) texto = partes[0];
  const r = api_({ messaging_product: 'whatsapp', to: ctx.c.wa_id, type: 'text', text: { body: texto, preview_url: false } });
  out_(ctx, 'text', texto, r, 'bot');
}

/** Corta a quien manda demasiados mensajes por hora. Devuelve true si hay que ignorar este mensaje. */
function excedeMensajes_(ctx) {
  if (pruebaActiva_()) return false;
  const cache = CacheService.getScriptCache();
  const k = 'tasa_' + ctx.c.wa_id;
  const now = Date.now();
  let st = null;
  try { st = JSON.parse(cache.get(k) || 'null'); } catch (e) { st = null; }
  if (!st || now - st.t > 3600 * 1000) st = { n: 0, t: now };
  st.n++;
  cache.put(k, JSON.stringify(st), 3600);
  const tope = Number(prop_('LIMITE_MSG_HORA')) || LIMITE_MSG_HORA;
  if (st.n <= tope) return false;
  alerta_('spam_' + ctx.c.wa_id, 'Un número está mandando demasiados mensajes', 'Cliente +' + ctx.c.wa_id + ' superó ' + tope + ' mensajes en una hora. El bot dejó de contestarle. Si es un cliente real, escribile vos desde el hub.', 3600);
  return true;
}

/** Cuántas llamadas a la IA gastó este número en las últimas 24 h. */
function iaDelDia_(wa) {
  const sh = sheet_('IA');
  const last = sh.getLastRow();
  if (last < 2) return { n: 0, usd: 0 };
  const desde = Date.now() - 24 * 3600 * 1000;
  const from = Math.max(2, last - 500 + 1);
  let n = 0, usd = 0;
  sh.getRange(from, 1, last - from + 1, 6).getValues().forEach(function (r) {
    if (String(r[1]) === String(wa) && Number(r[0]) >= desde && (r[5] === 'ok' || r[5] === 'error')) { n++; usd += Number(r[4]) || 0; }
  });
  return { n: n, usd: usd };
}
function iaLimiteDia_(wa) {
  if (pruebaActiva_()) return false;
  const d = iaDelDia_(wa); // se corta por cantidad de llamadas o por plata, lo que llegue primero (la plata hace que Opus tenga menos llamadas que Haiku)
  return d.n >= (Number(prop_('LIMITE_IA_DIA')) || LIMITE_IA_DIA) || d.usd >= (Number(prop_('LIMITE_USD_CLIENTE_DIA')) || iaModelo_().usd_cliente_dia);
}

/** Modo prueba: con la propiedad MODO_PRUEBA = si, después de cada derivación el bot ofrece Reiniciar. Para producción, borrá la propiedad. */
function pruebaActiva_() { return String(prop_('MODO_PRUEBA') || '').toLowerCase() === 'si'; }
function pruebaAviso_(ctx) {
  if (!pruebaActiva_()) return;
  botButtons_(ctx, 'Esto es una versión de prueba:', [{ id: 'prueba_reiniciar', title: 'Reiniciar' }, { id: 'prueba_sin_borrar', title: 'Reiniciar sin borrar' }, { id: 'prueba_esperar', title: 'Esperar a Nico' }]);
}

/** Mensaje que pide datos del auto con dos salidas para no apretar al cliente: solo info o hablar con Nico. */
/** Deja una línea en blanco antes de la pregunta o el pedido final, para que el cliente lo encuentre rápido aunque no lea el resto. */
function separarPedido_(texto) {
  const t = String(texto || '');
  if (/\n\s*\n/.test(t)) return t; // ya viene separado
  let corte = -1;
  const q = t.lastIndexOf('¿');
  if (q > 0) { // la oración que contiene la pregunta arranca después del último punto anterior
    const antes = t.slice(0, q);
    const fin = Math.max(antes.lastIndexOf('. '), antes.lastIndexOf('! '), antes.lastIndexOf('? '));
    corte = fin >= 0 ? fin + 2 : (q > 0 && /^\S/.test(t) ? -1 : q);
  }
  const re = /[.!?]\s+(?=(Pasame|Contame|Decime|Mandame|Confirmame|Pasá|Contá|Decí|Mandá|Para cotizarte|Me falta|Me faltaría|Necesito)\b)/g;
  let m;
  while ((m = re.exec(t)) !== null) { const i = m.index + m[0].length; if (i > corte) corte = i; }
  if (corte < 40 || corte >= t.length - 3) return t; // si lo de antes es muy corto ("Genial. Pasame..."), no hace falta
  return t.slice(0, corte).trim() + '\n\n' + t.slice(corte).trim();
}

function botSalida_(ctx, texto, conDatos) {
  // si el texto (de la hoja o de la IA) termina con "o elegí una opción:", se lo saco: los botones ya lo dicen solos
  let t = String(texto || '').replace(/[\s,.]*(o\s+)?(tambi[eé]n\s+)?(pod[eé]s\s+)?eleg[ií]r?\s+una\s+opci[oó]n:?\s*$/i, '').trim();
  if (t && !/[.?!:]$/.test(t)) t += '.';
  t = separarPedido_(t);
  const bs = [{ id: 'info_no', title: txt_('focos_btn_no') }, { id: 'nico', title: txt_('btn_nico') }];
  if (conDatos) bs.unshift({ id: 'datos_si', title: txt_('btn_datos') }); // solo cuando el mensaje da a elegir (no cuando ya pide los datos)
  botButtons_(ctx, t || texto, bs);
}

/** Botones de respuesta rápida (máx. 3, título de hasta 20 caracteres). */
function botButtons_(ctx, texto, botones) {
  const r = api_({
    messaging_product: 'whatsapp', to: ctx.c.wa_id, type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: texto },
      action: { buttons: botones.map(function (b) { return { type: 'reply', reply: { id: b.id, title: short_(b.title, 20) } }; }) }
    }
  });
  out_(ctx, 'interactive', texto + ' [' + botones.map(function (b) { return b.title; }).join(' | ') + ']', r, 'bot');
  if (r.ok) registrarBotones_(ctx.c.wa_id, r.id);
  if (!r.ok) botText_(ctx, texto); // si Meta rechaza los botones, el cliente igual recibe el mensaje sin ellos
}

function botMenu_(ctx) {
  // Lista de WhatsApp: permite más de 3 opciones (los botones comunes tienen tope de 3). Títulos de hasta 24 caracteres.
  const ops = ['service', 'menores', 'precios', 'otra'].map(function (id) {
    return { id: id, title: short_(txt_('op_' + id), 24), description: short_(txt_('op_' + id + '_desc'), 72) };
  });
  const r = api_({
    messaging_product: 'whatsapp', to: ctx.c.wa_id, type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: txt_('menu') },
      action: { button: short_(txt_('menu_boton'), 20), sections: [{ title: 'Opciones', rows: ops }] }
    }
  });
  out_(ctx, 'interactive', txt_('menu') + ' [' + ops.map(function (o) { return o.title; }).join(' | ') + ']', r, 'bot');
  if (r.ok) registrarBotones_(ctx.c.wa_id, r.id);
}

/** Anota cada mensaje con botones que mandó el bot (para reconocer después un toque de un mensaje viejo). */
function registrarBotones_(wa, id) {
  if (!id) return;
  try {
    const cache = CacheService.getScriptCache(), k = 'btn_' + wa;
    let g = null;
    try { g = JSON.parse(cache.get(k) || 'null'); } catch (e) {}
    g = g || { ids: [], usados: {} };
    g.ids.push({ id: id, ts: Date.now() });
    g.ids = g.ids.slice(-6);
    const vivos = {}; g.ids.forEach(function (x) { if (g.usados && g.usados[x.id]) vivos[x.id] = 1; }); g.usados = vivos;
    cache.put(k, JSON.stringify(g), 21600);
  } catch (e) {}
}

/**
 * true si el toque es de un botón que ya no vale: un mensaje con botones que ya se contestó (doble toque, o tocar la otra opción después),
 * o uno anterior al último que mandó el bot (por ejemplo el menú de hace un rato). WhatsApp dice de qué mensaje es el botón (context.id).
 * "Hablar con Nico" y los botones de prueba valen siempre. Sin registro (venció la caché o el mensaje es de antes de esta versión), se atiende como siempre.
 */
function botonViejo_(m, p) {
  if (p.tipo !== 'interactive' || !p.btn || p.btn === 'nico' || /^prueba_/.test(p.btn)) return false;
  const ctxId = m.context && m.context.id;
  if (!ctxId) return false;
  try {
    const cache = CacheService.getScriptCache(), k = 'btn_' + m.from;
    let g = null;
    try { g = JSON.parse(cache.get(k) || 'null'); } catch (e) {}
    if (!g || !g.ids || !g.ids.length) return false;
    if (g.usados && g.usados[ctxId]) return true;
    const ult = g.ids[g.ids.length - 1], este = g.ids.filter(function (x) { return x.id === ctxId; })[0];
    if (!este || este.ts < ult.ts - 60000) return true; // los botones que salieron juntos (por ejemplo el aviso de prueba) valen todos
    g.usados = g.usados || {}; g.usados[ctxId] = 1;
    cache.put(k, JSON.stringify(g), 21600);
  } catch (e) {}
  return false;
}

function out_(ctx, tipo, texto, resp, autor, mediaId, adjunto) {
  const ts = Date.now();
  try { if (resp.ok) CacheService.getScriptCache().put('ultout_' + ctx.c.wa_id, JSON.stringify({ a: autor, t: String(texto || '').slice(-300) }), 21600); } catch (x) {}
  try { if (resp.ok && /domicilio/i.test(String(texto || ''))) CacheService.getScriptCache().put('dom_' + ctx.c.wa_id, String(Number(ctx.c.sesion_ts) || 0), 21600); } catch (x) {}
  logMsg_({ ts: ts, wa_id: ctx.c.wa_id, dir: 'out', autor: autor, tipo: tipo, texto: texto, msg_id: resp.id, estado: resp.ok ? 'sent' : 'failed', media_id: mediaId || '', adjunto: adjunto || '' });
  if (!resp.ok) {
    logError_(ctx.c.wa_id, 'envío (' + tipo + ')', resp.code, resp.error);
    if (resp.code !== 401) alerta_('envio', 'No se pudo enviar un mensaje de WhatsApp', 'Cliente +' + ctx.c.wa_id + '\nError ' + (resp.code || '') + ': ' + short_(resp.error, 300), 3600);
  }
  ctx.c.ultimo_ts = ts;
  ctx.c.ultimo_texto = (autor === 'bot' ? 'Bot: ' : 'Vos: ') + short_(texto);
}

function notifyTo_() {
  return prop_('NOTIFY_EMAIL') || Session.getEffectiveUser().getEmail();
}

/** Link al hub que abre directo ese chat. */
function linkHub_(hub, wa) { return hub + (hub.indexOf('?') >= 0 ? '&' : '?') + 'chat=' + wa; }

function notify_(ctx, asunto, p) {
  const c = ctx.c;
  const hub = prop_('HUB_URL');
  const cuerpo = [
    'Cliente: ' + (c.nombre || '(sin nombre)') + ' +' + c.wa_id,
    'Mensaje: ' + (p.texto || '[' + p.tipo + ']'),
    c.zona ? 'Zona: ' + c.zona : '',
    c.ficha ? 'Ficha: ' + c.ficha : '',
    c.origen ? 'Origen: ' + c.origen : '',
    '',
    hub ? 'Abrir el chat en el hub: ' + linkHub_(hub, c.wa_id) : '',
    'Responder por WhatsApp: https://wa.me/' + c.wa_id
  ].join('\n');
  try {
    MailApp.sendEmail(notifyTo_(), 'Bot LubriMóvil: ' + asunto, cuerpo);
  } catch (err) {
    console.error('No se pudo mandar el mail: ' + err);
  }
  c.ultima_notif_ts = Date.now();
}

/* ===================== API de WhatsApp ===================== */

function api_(payload) {
  const url = 'https://graph.facebook.com/' + API_VERSION + '/' + prop_('PHONE_ID') + '/messages';
  const res = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + prop_('WA_TOKEN') },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  const txt = res.getContentText();
  let j = {};
  try { j = JSON.parse(txt); } catch (e) { /* nada */ }
  if (code >= 300) {
    console.error('WhatsApp API ' + code + ': ' + txt);
    if (code === 401 || (j.error && j.error.code === 190)) alertToken_();
    return { ok: false, error: (j.error && j.error.message) || txt, code: code };
  }
  return { ok: true, id: j.messages && j.messages[0] && j.messages[0].id };
}

function alertToken_() {
  const cache = CacheService.getScriptCache();
  if (cache.get('tokalert')) return;
  cache.put('tokalert', '1', 3600);
  try {
    MailApp.sendEmail(notifyTo_(), 'Bot LubriMóvil: el token de WhatsApp venció o es inválido',
      'Generá un token permanente y actualizá WA_TOKEN en las Propiedades del script.');
  } catch (e) { /* nada */ }
}

/* ===================== Hoja: chats y mensajes ===================== */

function short_(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  n = n || 90;
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function bump_() {
  CacheService.getScriptCache().put('v', String(Date.now()), 21600);
}

function chatRow_(wa) {
  const sh = sheet_('Chats');
  const last = sh.getLastRow();
  if (last < 2) return null;
  const ids = sh.getRange(2, 1, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(wa)) return { row: i + 2, sh: sh };
  }
  return null;
}

function readChat_(sh, row) {
  const v = sh.getRange(row, 1, 1, H_CHAT.length).getValues()[0];
  const o = {};
  H_CHAT.forEach(function (k, i) { o[k] = v[i]; });
  o.wa_id = String(o.wa_id);
  return o;
}

/** Escribe la fila del chat, menos la etiqueta (última columna): la cambia solo hubSetEtiqueta, en su celda, para que una escritura con datos leídos antes no la pise. */
function writeChat_(sh, row, o) {
  const n = H_CHAT.length - 1;
  sh.getRange(row, 1, 1, n).setValues([H_CHAT.slice(0, n).map(function (k) { return sinFormula_(o[k] === undefined ? '' : o[k]); })]);
}

/** Un texto que empieza con = + - o @ Sheets lo toma como fórmula: el nombre de perfil o un mensaje del cliente podía meter una fórmula en la planilla
 *  (=IMAGE(...) saca datos de otras celdas), y un "+54 291..." quedaba como número o #ERROR! en el hub. Con el apóstrofo adelante queda como texto. */
function sinFormula_(x) { return typeof x === 'string' && /^[=+\-@]/.test(x) ? "'" + x : x; }

function upsertChat_(wa, nombre) {
  const f = chatRow_(wa);
  if (f) {
    const c = readChat_(f.sh, f.row);
    if (nombre && !c.nombre) c.nombre = nombre;
    return { c: c, row: f.row, sh: f.sh };
  }
  const sh = sheet_('Chats');
  const c = { wa_id: String(wa), nombre: nombre || '', estado: 'bot', ultimo_ts: 0, ultimo_texto: '', no_leidos: 0, ultimo_in_ts: 0, ultima_notif_ts: 0, ultimo_in_id: '', origen: '', zona: '', ficha: '', ia_turnos: 0, sesion_ts: 0, plantilla: '' };
  const row = sh.getLastRow() + 1;
  writeChat_(sh, row, c);
  return { c: c, row: row, sh: sh };
}

function saveChat_(ctx) {
  writeChat_(ctx.sh, ctx.row, ctx.c);
}

/**
 * La planilla está en formato de EE. UU.: si un cliente escribe solo "16/11" o "9:30", Sheets lo convierte en fecha u hora.
 * Por eso la columna de textos de Mensajes va como texto plano. Se aplica una sola vez.
 */
function formatoTexto_() {
  if (prop_('FMT_TEXTO') === '1') return;
  try {
    sheet_('Mensajes').getRange('F:F').setNumberFormat('@');
    PropertiesService.getScriptProperties().setProperty('FMT_TEXTO', '1');
  } catch (e) { console.error('formatoTexto_: ' + e); }
}

/**
 * Para guardar un mensaje en la planilla tal cual: si arranca con número o signo ("1.4", "04/01", "9:30", "-", "="), va con un apóstrofo adelante
 * y Sheets lo deja como texto (el apóstrofo no se ve ni se lee). El formato de texto de la columna no alcanza: las filas nuevas que agrega appendRow no siempre lo heredan.
 */
function celdaTexto_(t) {
  t = String(t == null ? '' : t);
  return /^[\s\d=+\-@'.,\/:]/.test(t) ? "'" + t : t;
}

/** Texto de una celda de mensaje. Si Sheets ya la había convertido en fecha u hora (mensajes viejos), devuelve lo que escribió la persona. */
function textoCelda_(v) {
  if (v instanceof Date && !isNaN(v)) {
    if (v.getFullYear() < 1901) return Utilities.formatDate(v, TZ, 'H:mm'); // una hora suelta, como "9:30"
    return Utilities.formatDate(v, TZ, 'MM/dd/yyyy'); // la planilla lo leyó como mes/día: así queda igual a lo que escribió
  }
  return String(v == null ? '' : v);
}

/** Reemplaza el texto de un mensaje ya guardado (el audio, cuando llega la transcripción). */
function actualizarTextoMsg_(msgId, texto) {
  try {
    const sh = sheet_('Mensajes');
    const last = sh.getLastRow();
    if (last < 2 || !msgId) return;
    const from = Math.max(2, last - 200 + 1);
    const f = sh.getRange(from, 7, last - from + 1, 1).createTextFinder(String(msgId)).matchEntireCell(true).findNext();
    if (f) sh.getRange(f.getRow(), 6).setNumberFormat('@').setValue(celdaTexto_(texto));
  } catch (e) { console.error('actualizarTextoMsg_: ' + e); }
}

/**
 * Cada hora (disparador): a quien dejó la ficha a medias, un recordatorio a las ~20 h de su último mensaje.
 * Va dentro de la ventana de 24 h, así que es gratis. De 9 a 20 h, y solo si la última palabra la tiene el bot y dejó algo pendiente
 * (una pregunta o botones). Una sola vez por charla: aunque el cliente conteste y vuelva a quedar a medias, no se le repite.
 */
function recordatorios() {
  try { if (Number(Utilities.formatDate(new Date(), TZ, 'H')) >= aMediasHora_()) consultasAMedias_(false); }
  catch (e) { console.error('a medias: ' + e); logError_('', 'a_medias', 'error', short_(String(e), 300)); }
  try { if (typeof anDiario_ === 'function') anDiario_(); } // el análisis de chats de ayer, si ANALISIS_DIARIO = si (Analisis.js)
  catch (e) { console.error('análisis diario: ' + e); logError_('', 'analisis', 'error', short_(String(e), 300)); }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    const hora = Number(Utilities.formatDate(new Date(), TZ, 'H'));
    if (hora < 9 || hora >= 20) return;
    const sh = sheet_('Chats');
    const n = sh.getLastRow();
    if (n < 2) return;
    const now = Date.now();
    let mandados = 0;
    sh.getRange(2, 1, n - 1, H_CHAT.length).getValues().forEach(function (v, i) {
      const c = {};
      H_CHAT.forEach(function (k, j) { c[k] = v[j]; });
      c.wa_id = String(c.wa_id);
      if (sinRespuesta_(c, i + 2, sh, now)) return;
      if (c.estado !== 'ficha') return; // solo quien está pasando los datos (no "Solo buscaba info", no los chats tuyos)
      if (!String(c.ultimo_texto || '').startsWith('Bot: ')) return; // la última palabra la tiene el cliente: no hay nada que recordar
      const inTs = Number(c.ultimo_in_ts) || 0, recTs = Number(c.recordatorio_ts) || 0;
      const gap = now - inTs;
      if (!inTs || recTs >= inTs || gap < 20 * 3600 * 1000 || gap >= 23.5 * 3600 * 1000) return;
      if (recTs && recTs >= (Number(c.sesion_ts) || 0)) return; // ya se le recordó en esta charla
      if (!ultimoBotPregunta_(c.wa_id)) return; // el bot se había despedido: no hay nada que recordar
      const ctx = { c: c, row: i + 2, sh: sh };
      botText_(ctx, txt_('recordatorio'));
      c.recordatorio_ts = now;
      writeChat_(sh, i + 2, c);
      mandados++;
    });
    if (mandados) bump_();
  } finally { lock.releaseLock(); }
}

/**
 * Consultas a medias: un mail por día (a las 20 h, A_MEDIAS_HORA) con los chats de hoy que quedaron en la ficha o en la zona sin llegar a vos:
 * qué dijeron, qué fue lo último y hasta cuándo se les puede escribir sin plantilla. No manda nada por WhatsApp. A_MEDIAS = no lo apaga.
 * Sale de la vuelta de cada hora (recordatorios), sin disparador propio. consultasAMedias() lo manda a mano desde el editor, aunque ya haya salido.
 */
function aMediasHora_() { const v = prop_('A_MEDIAS_HORA'), n = Number(v); return v !== '' && n >= 0 && n <= 23 ? n : 20; }
function consultasAMedias() { return consultasAMedias_(true); }
function consultasAMedias_(forzar) {
  if (/^no$/i.test(prop_('A_MEDIAS'))) return [];
  const hoy = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (!forzar && prop_('A_MEDIAS_DIA') === hoy) return [];
  if (!forzar) PropertiesService.getScriptProperties().setProperty('A_MEDIAS_DIA', hoy); // se anota antes de mandar: si el mail falla, no se reintenta cada hora
  const desde = new Date(hoy + 'T00:00:00-03:00').getTime(), now = Date.now();
  const sh = sheet_('Chats'), n = sh.getLastRow(), lista = [];
  if (n >= 2) sh.getRange(2, 1, n - 1, H_CHAT.length).getValues().forEach(function (v) {
    const c = {};
    H_CHAT.forEach(function (k, j) { c[k] = v[j]; });
    const inTs = Number(c.ultimo_in_ts) || 0;
    if (inTs < desde || (c.estado !== 'ficha' && c.estado !== 'zona')) return; // los que ya te llegaron están en "humano"; los que dijeron que no, en "bot"
    const dijo = resumenFicha_(datosIA_(c)) || String(c.ficha || '').trim() || (c.zona ? 'Zona: ' + c.zona : '');
    lista.push({ c: c, dijo: dijo, inTs: inTs });
  });
  if (!lista.length) return [];
  lista.sort(function (a, b) { return (b.dijo ? 1 : 0) - (a.dijo ? 1 : 0) || b.inTs - a.inTs; }); // primero los que pasaron algún dato
  const hub = prop_('HUB_URL');
  const cuerpo = ['Chats de hoy que quedaron a medias con el bot (no te llegaron como ficha). Si les escribís antes de que cierre la ventana de 24 h, no hace falta plantilla.', ''];
  lista.forEach(function (x) {
    const c = x.c, hs = Math.floor((now - x.inTs) / 3600000);
    cuerpo.push('• ' + (c.nombre || '(sin nombre)') + ' +' + c.wa_id + (c.origen ? ' · ' + c.origen : ''));
    cuerpo.push('  Dijo: ' + (x.dijo || '(todavía no pasó datos del auto)'));
    cuerpo.push('  Lo último: ' + short_(c.ultimo_texto, 160));
    cuerpo.push('  Escribió hace ' + (hs < 1 ? 'menos de 1 h' : hs + ' h') + '. La ventana cierra el ' + Utilities.formatDate(new Date(x.inTs + VENTANA_MS), TZ, 'dd/MM') + ' a las ' + Utilities.formatDate(new Date(x.inTs + VENTANA_MS), TZ, 'HH:mm') + '.');
    if (hub) cuerpo.push('  ' + linkHub_(hub, c.wa_id));
    cuerpo.push('');
  });
  MailApp.sendEmail(notifyTo_(), 'Bot LubriMóvil: ' + (lista.length === 1 ? '1 consulta quedó a medias hoy' : lista.length + ' consultas quedaron a medias hoy'), cuerpo.join('\n'));
  return lista.map(function (x) { return x.c.wa_id; });
}

function logMsg_(o) {
  formatoTexto_();
  const sh = sheet_('Mensajes');
  sh.appendRow([
    o.ts, String(o.wa_id), o.dir, o.autor || '', o.tipo || 'text', celdaTexto_(o.texto || ''),
    o.msg_id || '', o.estado || '', o.media_id || '',
    Utilities.formatDate(new Date(o.ts), TZ, 'yyyy-MM-dd HH:mm:ss'), o.adjunto || ''
  ]);
}

function actualizarEstado_(s) {
  const sh = sheet_('Mensajes');
  const last = sh.getLastRow();
  if (last < 2 || !s.id) return;
  const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
  const f = sh.getRange(from, 7, last - from + 1, 1).createTextFinder(String(s.id)).matchEntireCell(true).findNext();
  if (!f) return;
  const row = f.getRow();
  const cur = String(sh.getRange(row, 8).getValue());
  const rank = { sent: 1, delivered: 2, read: 3, failed: 4 };
  if ((rank[s.status] || 0) >= (rank[cur] || 0)) sh.getRange(row, 8).setValue(s.status);
}

/* ===================== API del hub (solo el dueño) ===================== */

/**
 * Quién puede abrir el hub. Con HUB_USERS cargada, solo esos mails (incluí el tuyo). Sin ella, solo la cuenta dueña: compara el usuario activo con el
 * efectivo, y eso solo protege con la implementación "Solo yo" / "ejecutar como yo". Con "usuario que accede" los dos son siempre el mismo y entraría
 * cualquier cuenta de Google con la URL (pasó en el bot de AdriAngel): en ese caso HUB_USERS es obligatoria.
 */
function isOwner_() {
  try {
    const a = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
    if (!a) return false;
    const lista = String(prop_('HUB_USERS')).toLowerCase().split(/[,;\s]+/).filter(Boolean);
    if (lista.length) return lista.indexOf(a) >= 0;
    return a === String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
  } catch (e) {
    return false;
  }
}

function assertOwner_() {
  if (!isOwner_()) throw new Error('No autorizado');
}

function hubVersion() {
  assertOwner_();
  return CacheService.getScriptCache().get('v') || '0';
}

function hubChats() {
  assertOwner_();
  const sh = sheet_('Chats');
  const last = sh.getLastRow();
  if (last < 2) return [];
  const now = Date.now();
  const fij = fijados_();
  return sh.getRange(2, 1, last - 1, H_CHAT.length).getValues().map(function (r) {
    const o = {};
    H_CHAT.forEach(function (k, i) { o[k] = r[i]; });
    o.wa_id = String(o.wa_id);
    o.nombre = String(o.nombre || '');
    o.origen = String(o.origen || '');
    o.zona = String(o.zona || '');
    o.ficha = String(o.ficha || '');
    o.ultimo_ts = Number(o.ultimo_ts) || 0;
    o.ultimo_in_ts = Number(o.ultimo_in_ts) || 0;
    o.no_leidos = Number(o.no_leidos) || 0;
    o.ventana_ms = Math.max(0, o.ultimo_in_ts + VENTANA_MS - now);
    o.cola = colaDe_(o).txts;
    o.aviso = String(o.aviso || ''); o.aviso_ts = Number(o.aviso_ts) || 0;
    delete o.historial; delete o.datos;
    o.fijado = fij.indexOf(o.wa_id) + 1; // 0 = no; 1 = el primero de arriba
    return o;
  }).sort(function (a, b) { return b.ultimo_ts - a.ultimo_ts; });
}

function hubMessages(wa) {
  assertOwner_();
  wa = String(wa);
  const sh = sheet_('Mensajes');
  const last = sh.getLastRow();
  const msgs = [];
  if (last >= 2) {
    const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
    sh.getRange(from, 1, last - from + 1, 9).getValues().forEach(function (r) {
      if (String(r[1]) === wa) {
        msgs.push({ ts: Number(r[0]), dir: r[2], autor: r[3], tipo: r[4], texto: textoCelda_(r[5]), id: String(r[6]), estado: String(r[7]), media_id: String(r[8]) });
      }
    });
  }
  // Si el bot está contestando a otro (tiene el candado), no se pudo marcar como leído: el hub vuelve a probar en unos segundos.
  // Antes se rendía en silencio y el chat seguía "sin leer" en la planilla (y podía salir el mail de "sin respuesta" por algo ya leído).
  const leido = marcarLeido_(wa);
  return { msgs: msgs, desde: last >= 2 ? Math.max(2, last - MAX_FILAS_LECTURA + 1) : 2, reintentar: leido === false };
}

function marcarLeido_(wa) {
  // Primero se mira sin lock: casi siempre no hay nada que marcar, y así el hub no hace fila detrás de los envíos y los webhooks
  const f0 = chatRow_(wa);
  if (!f0 || !(Number(readChat_(f0.sh, f0.row).no_leidos) > 0)) return true;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return false; // ocupado: devuelve false y el hub reintenta
  try {
    const f = chatRow_(wa);
    if (!f) return;
    const c = readChat_(f.sh, f.row);
    if (!(Number(c.no_leidos) > 0)) return;
    c.no_leidos = 0;
    writeChat_(f.sh, f.row, c);
    if (c.ultimo_in_id) {
      try { api_({ messaging_product: 'whatsapp', status: 'read', message_id: c.ultimo_in_id }); } catch (e) { /* tilde azul opcional */ }
    }
  } finally {
    lock.releaseLock();
  }
}

function hubSend(wa, texto) {
  assertOwner_();
  texto = String(texto || '').trim();
  if (!texto) return { ok: false, error: 'El mensaje está vacío.' };
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const f = chatRow_(wa);
    if (!f) return { ok: false, error: 'No encontré ese chat.' };
    const c = readChat_(f.sh, f.row);
    if (Date.now() - (Number(c.ultimo_in_ts) || 0) > VENTANA_MS) {
      return { ok: false, error: 'Pasaron más de 24 h desde el último mensaje del cliente. WhatsApp solo deja escribir con la plantilla: mandale el aviso desde el hub.' };
    }
    const ctx = { c: c, row: f.row, sh: f.sh };
    const r = enviarComoNico_(ctx, texto);
    saveChat_(ctx);
    bump_();
    return { ok: r.ok, error: r.error };
  } finally {
    lock.releaseLock();
  }
}

/** Hub: varios mensajes seguidos en un solo viaje (un lock, en orden). Devuelve un resultado por mensaje. */
function hubSendLote(wa, textos) {
  assertOwner_();
  textos = (textos || []).map(function (t) { return String(t || '').trim(); });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = chatRow_(wa);
    if (!f) return { error: 'No encontré ese chat.', res: textos.map(function () { return { ok: false, error: 'No encontré ese chat.' }; }) };
    const c = readChat_(f.sh, f.row);
    if (Date.now() - (Number(c.ultimo_in_ts) || 0) > VENTANA_MS) {
      const e = 'Pasaron más de 24 h desde el último mensaje del cliente. WhatsApp solo deja escribir con la plantilla: mandale el aviso desde el hub.';
      return { error: e, res: textos.map(function () { return { ok: false, error: e }; }) };
    }
    const ctx = { c: c, row: f.row, sh: f.sh };
    let algunoOk = false;
    const res = textos.map(function (texto) {
      if (!texto) return { ok: false, error: 'El mensaje está vacío.' };
      const r = api_({ messaging_product: 'whatsapp', to: c.wa_id, type: 'text', text: { body: texto, preview_url: true } });
      out_(ctx, 'text', texto, r, 'nico');
      if (r.ok) algunoOk = true;
      return { ok: r.ok, id: r.id || '', error: r.ok ? '' : ('WhatsApp rechazó el mensaje: ' + r.error) };
    });
    if (algunoOk && c.estado !== 'humano') c.estado = 'humano';
    saveChat_(ctx);
    bump_();
    return { res: res };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Pasadas las 24 h: aviso con plantilla y mensaje en cola ---------- */

function colaDe_(c) {
  try { const o = c.cola ? JSON.parse(c.cola) : null; return o && Array.isArray(o.txts) ? o : { txts: [], ts: 0 }; } catch (e) { return { txts: [], ts: 0 }; }
}

/**
 * El cliente contestó el aviso (tocó un botón o escribió cualquier cosa). "Ya no, gracias": tu mensaje no sale y el chat queda como perdido.
 * Cualquier otra respuesta abre la ventana de 24 h: sale tu mensaje guardado y te avisa. El chat queda con vos; la IA no ve esta respuesta.
 */
function respuestaAviso_(ctx, p, now) {
  const c = ctx.c;
  const cola = colaDe_(c);
  c.cola = ''; c.aviso = ''; c.aviso_ts = '';
  c.estado = 'humano';
  if ((p.tipo === 'button' || p.tipo === 'interactive') && /^\s*(ya no|no)\b/i.test(p.texto || p.btn || '')) {
    c.aviso = 'perdido'; c.aviso_ts = now;
    botText_(ctx, txt_('aviso_no'));
    notify_(ctx, 'No quiere seguir (tocó "Ya no" en el aviso)' + (cola.txts.length ? ': tu mensaje no salió' : ''), p);
    return;
  }
  if (cola.txts.length && now - (Number(cola.ts) || 0) <= COLA_VALIDA_MS) {
    cola.txts.forEach(function (t) {
      const r = api_({ messaging_product: 'whatsapp', to: c.wa_id, type: 'text', text: { body: t, preview_url: true } });
      out_(ctx, 'text', t, r, 'nico');
    });
    notify_(ctx, 'Respondió al aviso: ya le salió tu mensaje', p);
  } else if (cola.txts.length) {
    notify_(ctx, 'Respondió al aviso, pero tu mensaje tenía más de 7 días y no salió: escribile', p);
  } else {
    notify_(ctx, 'Respondió al aviso: escribile', p);
  }
}

/** Hub, ventana cerrada: manda la plantilla (una sola vez hasta que responda) y guarda tu mensaje para cuando conteste. Sin texto, solo el aviso. */
function hubSendAviso(wa, texto) {
  assertOwner_();
  texto = String(texto || '').trim().slice(0, 4000);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = chatRow_(wa);
    if (!f) return { ok: false, error: 'No encontré ese chat.' };
    const c = readChat_(f.sh, f.row);
    if (Date.now() - (Number(c.ultimo_in_ts) || 0) <= VENTANA_MS) return { ok: false, error: 'La ventana de 24 h está abierta: escribile normal.' };
    const ctx = { c: c, row: f.row, sh: f.sh };
    const r = avisoConCola_(ctx, texto);
    saveChat_(ctx);
    bump_();
    return r;
  } finally {
    lock.releaseLock();
  }
}

/** Un mensaje tuyo con la ventana abierta (sin candado: lo toma quien llama). El chat queda con vos. */
function enviarComoNico_(ctx, texto) {
  const c = ctx.c;
  const r = api_({ messaging_product: 'whatsapp', to: c.wa_id, type: 'text', text: { body: texto, preview_url: true } });
  out_(ctx, 'text', texto, r, 'nico');
  if (r.ok && c.estado !== 'humano') c.estado = 'humano';
  return { ok: r.ok, id: r.id || '', error: r.ok ? '' : ('WhatsApp rechazó el mensaje: ' + r.error) };
}

/** Ventana cerrada: la plantilla (una sola vez hasta que responda) y tu mensaje en cola para cuando conteste. Sin candado: lo toma quien llama. */
function avisoConCola_(ctx, texto) {
  const c = ctx.c;
  const yaMandado = c.aviso === 'enviado';
  const cola = colaDe_(c);
  if (!yaMandado) {
    const r = api_({ messaging_product: 'whatsapp', to: c.wa_id, type: 'template',
      template: { name: prop_('PLANTILLA_CONTINUAR') || 'aviso_continuar', language: { code: prop_('PLANTILLA_IDIOMA') || 'es_AR' } } });
    out_(ctx, 'template', txt_('aviso_plantilla'), r, 'nico');
    if (!r.ok) return { ok: false, error: 'WhatsApp rechazó el aviso: ' + r.error + (/132001|does not exist|translation|template/i.test(String(r.error)) ? ' ¿La plantilla ya está aprobada y el idioma coincide con PLANTILLA_IDIOMA (es_AR o es)?' : '') };
    c.aviso = 'enviado'; c.aviso_ts = Date.now();
    cola.txts = [];
  } else if (!texto) return { ok: false, error: 'El aviso ya salió y todavía no respondió. Escribí el mensaje que querés que le llegue cuando conteste.' };
  if (texto) {
    cola.txts.push(texto); cola.ts = Date.now();
    c.cola = JSON.stringify(cola);
    logMsg_({ ts: Date.now(), wa_id: c.wa_id, dir: 'out', autor: 'nico', tipo: 'cola', texto: texto, estado: 'cola' }); // en el hub se ve como "guardado"; la IA no lo lee
    c.ultimo_ts = Date.now(); c.ultimo_texto = 'En cola: ' + short_(texto);
  }
  c.estado = 'humano';
  return { ok: true };
}

/** Hub: borra lo que dejaste en cola (el aviso ya salió y no se puede retirar). */
function hubBorrarCola(wa) {
  assertOwner_();
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = chatRow_(wa);
    if (!f) return { ok: false, error: 'No encontré ese chat.' };
    const c = readChat_(f.sh, f.row);
    if (!colaDe_(c).txts.length) return { ok: true };
    c.cola = '';
    logMsg_({ ts: Date.now(), wa_id: c.wa_id, dir: 'out', autor: 'nico', tipo: 'cola', texto: '(borraste lo que estaba en cola)', estado: 'borrado' });
    writeChat_(f.sh, f.row, c);
    bump_();
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Para probar el aviso sin esperar un día: corré probarVentanaCerrada() desde el editor y el chat figura con la ventana cerrada
 * (último mensaje del cliente hace 25 h). Usa el chat de la propiedad WA_PRUEBA o, si no está, el del mensaje de cliente más reciente.
 * Recargá el hub, mandá el aviso y contestalo desde tu celular. probarVentanaAbierta() la deja como estaba.
 */
function probarVentanaCerrada() { ventanaPrueba_(25 * 3600 * 1000); }
function probarVentanaAbierta() { ventanaPrueba_(0); }
function ventanaPrueba_(haceMs) {
  const sh = sheet_('Chats');
  const last = sh.getLastRow();
  if (last < 2) { console.log('No hay chats.'); return; }
  let f = prop_('WA_PRUEBA') ? chatRow_(prop_('WA_PRUEBA')) : null;
  if (!f && !haceMs && prop_('WA_VENTANA_PRUEBA')) f = chatRow_(prop_('WA_VENTANA_PRUEBA')); // abrir la misma que se cerró
  if (!f) {
    const iIn = H_CHAT.indexOf('ultimo_in_ts');
    let mejor = -1, t = -1;
    sh.getRange(2, 1, last - 1, H_CHAT.length).getValues().forEach(function (r, i) { if ((Number(r[iIn]) || 0) > t) { t = Number(r[iIn]) || 0; mejor = i; } });
    f = { row: mejor + 2, sh: sh };
  }
  const c = readChat_(f.sh, f.row);
  c.ultimo_in_ts = Date.now() - haceMs;
  writeChat_(f.sh, f.row, c);
  if (haceMs) PropertiesService.getScriptProperties().setProperty('WA_VENTANA_PRUEBA', c.wa_id);
  bump_();
  console.log('Chat +' + c.wa_id + (c.nombre ? ' (' + c.nombre + ')' : '') + ': ventana ' + (haceMs ? 'CERRADA' : 'abierta') + '. Recargá el hub.');
}

/* ---------- Consultas anteriores de cada número ---------- */

function historialDe_(c) {
  try { const l = c.historial ? JSON.parse(c.historial) : []; return Array.isArray(l) ? l : []; } catch (e) { return []; }
}

/** Al pasarte una ficha queda una línea corta (auto y trabajo) por 60 días: si otro día pregunta "¿y lo mío?", el bot sabe que ya consultó. */
function historialPush_(c, d) {
  try {
    d = d || {};
    const auto = [d.marca, d.modelo, d.motor, d.anio].filter(function (x) { return String(x || '').trim(); }).join(' ');
    const r = short_([d.servicio, auto].filter(function (x) { return String(x || '').trim(); }).join(', '), 90);
    if (!r) return;
    const lim = Date.now() - 60 * 86400000;
    const l = historialDe_(c).filter(function (x) { return Number(x.ts) > lim && !(x.r === r && Number(x.ts) >= (Number(c.sesion_ts) || 0)); });
    l.push({ ts: Date.now(), r: r });
    c.historial = JSON.stringify(l.slice(-5));
  } catch (e) { console.error('historial: ' + e); }
}

/* ---------- Resumir chat ---------- */

/** Botón "Resumir" del hub: 2 a 4 líneas sobre el chat. No se guarda; el gasto queda en la hoja IA como "hub:<número>" (no cuenta para el límite del cliente). */
function hubResumirChat(wa) {
  assertOwner_();
  if (!prop_('ANTHROPIC_KEY')) return { ok: false, error: 'Falta ANTHROPIC_KEY.' };
  wa = String(wa);
  const f = chatRow_(wa);
  const c = f ? readChat_(f.sh, f.row) : { wa_id: wa };
  const sh = sheet_('Mensajes');
  const last = sh.getLastRow();
  const lineas = [];
  if (last >= 2) {
    const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
    sh.getRange(from, 1, last - from + 1, 6).getValues().forEach(function (r) {
      if (String(r[1]) !== wa || String(r[4]) === 'cola') return;
      const t = textoCelda_(r[5]).trim(); if (!t) return;
      lineas.push((r[2] === 'in' ? 'Cliente: ' : r[3] === 'bot' ? 'Bot: ' : 'Nico: ') + short_(t, 500));
    });
  }
  if (!lineas.length) return { ok: false, error: 'No hay mensajes para resumir.' };
  const datos = ['Ficha del bot: ' + (c.ficha || 'sin ficha'), 'Zona: ' + (c.zona || 'sin zona'), 'Estado: ' + (c.estado === 'humano' ? 'lo atiende Nico' : 'lo atiende el bot')].join('\n');
  const system = 'Resumís chats de WhatsApp de LubriMóvil Bahía (service mecánico a domicilio de Nico, en Bahía Blanca) para el propio Nico. ' +
    'Escribí de 2 a 4 líneas, en tercera persona y en castellano rioplatense, en este orden: qué pide el cliente y con qué auto; zona y horario si los dijo; ' +
    'en qué quedó la charla (si espera una respuesta de Nico, un precio, un turno, o si ya se cerró); y cualquier alerta (apurado, enojado, ya tuvo un problema, dudas con el auto). ' +
    'Solo lo que se dijo, sin inventar. Sin guiones largos. Contestá con la herramienta resumen.';
  const tool = { name: 'resumen', description: 'Resumen para Nico.', input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] } };
  const r = iaLlamar_('hub:' + wa, iaModelo_(), [{ type: 'text', text: system }], [tool], [{ role: 'user', content: datos + '\n\nCHARLA:\n' + lineas.slice(-60).join('\n') }], 800, 'resumen');
  if (!r || !r.texto) return { ok: false, error: 'La IA no respondió. Probá de nuevo.' };
  return { ok: true, ts: Date.now(), texto: String(r.texto).replace(/\s*[—–]\s*/g, ', ').trim() };
}

function hubSetEstado(wa, estado) {
  assertOwner_();
  if (estado !== 'bot' && estado !== 'humano') return { ok: false };
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const f = chatRow_(wa);
    if (!f) return { ok: false };
    const c = readChat_(f.sh, f.row);
    c.estado = estado;
    if (estado === 'bot') c.ia_turnos = 0;
    writeChat_(f.sh, f.row, c);
    bump_();
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function hubQuick() {
  assertOwner_();
  const sh = sheet_('Respuestas');
  const last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, 2).getValues()
    .filter(function (r) { return r[0] && r[1]; })
    .map(function (r) { return { titulo: String(r[0]), texto: String(r[1]) }; });
}

function hubMedia(mediaId) {
  assertOwner_();
  let d = bajarMedia_(mediaId);
  if (!d.ok) { // Meta borra los archivos a los 30 días: queda la copia de Drive
    const fid = adjuntoDe_(mediaId);
    if (fid) { try { const b = DriveApp.getFileById(fid).getBlob(); d = { ok: true, mime: b.getContentType(), bytes: b.getBytes() }; } catch (e) {} }
  }
  if (!d.ok) return d;
  if (d.bytes.length > 5 * 1024 * 1024) return { ok: false, error: 'El archivo es muy pesado para verlo acá.' };
  return { ok: true, mime: d.mime, data: Utilities.base64Encode(d.bytes) };
}

/** Baja un archivo que mandó un cliente por WhatsApp. Dentro de una misma ejecución se baja una sola vez (para Gemini y para Drive). */
var MEDIA_MEMO_ = {};
function bajarMedia_(mediaId) {
  if (MEDIA_MEMO_[mediaId]) return MEDIA_MEMO_[mediaId];
  const d = bajarMediaMeta_(mediaId);
  if (d.ok && d.bytes.length <= 10 * 1024 * 1024) MEDIA_MEMO_[mediaId] = d;
  return d;
}
function bajarMediaMeta_(mediaId) {
  const h = { Authorization: 'Bearer ' + prop_('WA_TOKEN') };
  const meta = UrlFetchApp.fetch('https://graph.facebook.com/' + API_VERSION + '/' + encodeURIComponent(mediaId), { headers: h, muteHttpExceptions: true });
  if (meta.getResponseCode() >= 300) return { ok: false, error: 'No pude obtener el archivo (puede haber vencido).' };
  const j = JSON.parse(meta.getContentText());
  const f = UrlFetchApp.fetch(j.url, { headers: h, muteHttpExceptions: true });
  if (f.getResponseCode() >= 300) return { ok: false, error: 'No pude descargar el archivo.' };
  return { ok: true, mime: j.mime_type || 'application/octet-stream', bytes: f.getBlob().getBytes() };
}

/* ===================== Webhook: clave en la URL ===================== */

/**
 * Meta no deja verificar su firma desde Apps Script (no se leen los headers), y el repo es público: sin esto, cualquiera con la URL del webhook
 * le podía mandar mensajes falsos al bot (con respuestas y llamadas a la IA que se pagan). Con CLAVE_WEBHOOK cargada, el POST tiene que traer
 * ?k=<clave> en la URL que está en Meta. Solo se lee de Propiedades. Lo descartado queda en Errores, una vez cada 10 minutos.
 */
function webhookClaveOk_(e) {
  let k = '';
  try { k = String(PropertiesService.getScriptProperties().getProperty('CLAVE_WEBHOOK') || '').trim(); } catch (x) { return true; }
  if (!k) return true;
  const dada = String(((e && e.parameter) || {}).k || '');
  if (dada === k) return true;
  try {
    const ca = CacheService.getScriptCache();
    if (!ca.get('webhook_sin_clave')) {
      ca.put('webhook_sin_clave', '1', 600);
      logError_('', 'webhook', 'sin clave', (dada ? 'Llegó un POST con una clave equivocada' : 'Llegó un POST sin la clave en la URL') + ' y se descartó. Si son mensajes de clientes, la URL del webhook en Meta tiene que terminar en ?k= y la clave de CLAVE_WEBHOOK.');
    }
  } catch (x) {}
  return false;
}

/* ===================== Antes del candado: audios, fotos y copia en Drive ===================== */

/** Lo lento de cada mensaje (Gemini, Drive) corre antes de tomar el candado. Todo queda en caché y después onInbound_ solo lo lee. */
function prepararMedia_(m) {
  if (!m || !m.type) return;
  const obj = m[m.type] || {};
  const id = obj.id;
  if (!id || m.type === 'sticker') return;
  try { if (m.type === 'audio' && prop_('GEMINI_KEY')) transcribirAudio_(m.from, id); } catch (x) { console.error('Audio: ' + x); }
  try { if ((m.type === 'image' || m.type === 'document') && fotosActivas_()) analizarFoto_(m.from, id); } catch (x) { console.error('Foto: ' + x); }
  try { guardarAdjunto_(m.from, id, m.type, obj.filename); } catch (x) { console.error('Adjunto: ' + x); }
}

/* ===================== Gemini: audios y fotos ===================== */

const AUDIO_MODELO = 'gemini-3.5-transcribe';
/** Tope para transcribir un audio (propiedad AUDIO_MAX_KB, 1500 KB si no está: un audio de WhatsApp pesa 1 o 2 KB por segundo, unos 15 minutos). */
function audioMaxBytes_() { const n = Number(prop_('AUDIO_MAX_KB') || 1500); return (isNaN(n) || n < 100 ? 1500 : Math.min(n, 8000)) * 1024; }
const AUDIO_USD_IN = 2, AUDIO_USD_OUT = 12;  // US$ por millón de tokens (lo que entra, texto que sale). Para las fotos se usa el mismo precio: estima de más, a propósito
const VISION_MODELO_DEFAULT = 'gemini-3.8-flash'; // propiedad GEMINI_VISION_MODELO para cambiarlo

/** Palabras que conviene que reconozca bien: tu negocio, zonas y los modelos de tu hoja cars. */
function audioVocabulario_() {
  const base = ['LubriMóvil', 'Bahía Blanca', 'Grünbein', 'Ingeniero White', 'Bordeu', 'service', 'pastillas', 'discos', 'distribución', 'nafta', 'diésel', 'GNC'];
  const modelos = [];
  try {
    autosIndice_().split('\n').forEach(function (l) {
      const m = l.split('|')[0].replace(/\(.*?\)/g, '').trim();
      if (m && modelos.indexOf(m) < 0) modelos.push(m);
    });
  } catch (e) {}
  return base.concat(modelos).slice(0, 100);
}

/** Cada llamada a Gemini queda en la hoja IA y suma al gasto del mes. */
function registrarGemini_(wa, modelo, body, ok, rol, texto, res) {
  const u = (body && body.usageMetadata) || {};
  const tin = Number(u.promptTokenCount) || 0, tout = (Number(u.candidatesTokenCount) || 0) + (Number(u.thoughtsTokenCount) || 0);
  const usd = (tin * AUDIO_USD_IN + tout * AUDIO_USD_OUT) / 1e6;
  try {
    gastoSumar_(usd);
    sheet_('IA').appendRow([Date.now(), String(wa), tin, tout, usd, ok ? 'ok' : 'error',
      ok ? '' : short_('HTTP ' + (res ? res.getResponseCode() + ' ' + res.getContentText() : '?'), 300), modelo, modelo, '', '', rol, fechaIA_(), short_(texto, 120)].map(sinFormula_));
  } catch (e) {}
}

/**
 * Transcribe un audio de WhatsApp. Se llama antes del candado (doPost) y de nuevo al procesar el mensaje: la segunda vez sale de la caché.
 * Devuelve {ok, texto}, {ok:false, vacio} (audio sin palabras), {ok:false, largo} o {ok:false}. Sin GEMINI_KEY no hace nada.
 */
function transcribirAudio_(wa, mediaId) {
  if (!prop_('GEMINI_KEY') || !mediaId) return { ok: false };
  const cache = CacheService.getScriptCache();
  try { const hit = cache.get('aud_' + mediaId); if (hit) return JSON.parse(hit); } catch (e) {}
  let r = { ok: false };
  try {
    paso_('audio: descargar');
    const d = bajarMedia_(mediaId);
    if (!d.ok) return { ok: false };
    if (d.bytes.length > audioMaxBytes_()) {
      r = { ok: false, largo: true };
      logError_(wa, 'audio', 'largo', Math.round(d.bytes.length / 1024) + ' KB: más que el tope (AUDIO_MAX_KB). Te llega sin transcribir: escuchalo desde el hub.');
    } else {
      paso_('audio: Gemini');
      r = transcribirBytes_(wa, d.bytes, d.mime, 'audio');
    }
  } catch (err) { console.error('Transcripción: ' + err); return { ok: false }; }
  if (r.ok || r.vacio || r.largo) { try { cache.put('aud_' + mediaId, JSON.stringify(r).slice(0, 90000), 3600); } catch (e) {} }
  return r;
}

/** Transcribe audio ya descargado (de WhatsApp o dictado desde el hub). */
function transcribirBytes_(wa, bytes, mimeOrig, rol) {
  const key = prop_('GEMINI_KEY');
  if (!key) return { ok: false, error: 'Falta la propiedad GEMINI_KEY.' };
  try {
    const mime = String(mimeOrig || '').split(';')[0].trim() || 'audio/ogg';
    const cfg = { audioTranscriptionConfig: { mode: 'SMART', customVocabulary: audioVocabulario_() } };
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + AUDIO_MODELO + ':generateContent';
    const pedir = function (parte) {
      return UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { 'x-goog-api-key': key }, payload: JSON.stringify({ contents: [{ parts: [parte] }], generationConfig: cfg }) });
    };
    let res = pedir({ inlineData: { mimeType: mime, data: Utilities.base64Encode(bytes) } });
    if (res.getResponseCode() === 400) { // si no acepta el audio adentro del pedido, se sube primero como archivo
      const uri = subirAGemini_(key, bytes, mime, 'audio-whatsapp');
      if (uri) res = pedir({ fileData: { fileUri: uri, mimeType: mime } });
    }
    let body = {};
    try { body = JSON.parse(res.getContentText()); } catch (e) {}
    const cand = (body.candidates || [])[0] || {};
    const texto = ((cand.content || {}).parts || []).map(function (pt) {
      if (pt.text) return pt.text;
      if (pt.audioTranscription && pt.audioTranscription.text) return pt.audioTranscription.text; // así responde gemini-3.5-transcribe
      const w = pt.audioTranscription && pt.audioTranscription.words;
      return w ? w.map(function (x) { return x.word; }).join(' ') : '';
    }).join(' ').replace(/\s+/g, ' ').trim();
    const vacio = !texto && res.getResponseCode() === 200 && cand.finishReason === 'STOP'; // se tocó el micrófono sin querer: no es una falla
    registrarGemini_(wa, AUDIO_MODELO, body, !!texto || vacio, rol || 'audio', texto || (vacio ? '(audio sin palabras)' : ''), res);
    if (vacio) return { ok: false, vacio: true, error: 'No se escuchó nada en el audio.' };
    if (!texto) {
      alerta_('gemini_error', 'No se pudo transcribir un audio', 'Gemini respondió: ' + short_('HTTP ' + res.getResponseCode() + ' ' + res.getContentText(), 300) +
        '\nSi dice algo de crédito o billing, cargá saldo en Google AI Studio. Mientras tanto los audios te llegan a vos sin transcribir.', 3600);
      return { ok: false, error: 'Gemini no devolvió texto (HTTP ' + res.getResponseCode() + ').' };
    }
    return { ok: true, texto: texto };
  } catch (err) {
    console.error('Transcripción: ' + err);
    return { ok: false, error: String(err) };
  }
}

/* ---------- Audios de Nico desde el hub ---------- */

// Formatos de audio que acepta WhatsApp. El ogg (opus) llega como nota de voz; el resto, como archivo de audio que se reproduce igual.
const AUDIO_WA = { 'audio/ogg': 'ogg', 'audio/opus': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/m4a': 'm4a', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/aac': 'aac', 'audio/amr': 'amr' };

/** Sube un archivo a WhatsApp y devuelve su id (sirve 30 días, y el hub lo reproduce con hubMedia). */
function subirMediaWA_(bytes, mime, nombre) {
  const res = UrlFetchApp.fetch('https://graph.facebook.com/' + API_VERSION + '/' + prop_('PHONE_ID') + '/media', {
    method: 'post', headers: { Authorization: 'Bearer ' + prop_('WA_TOKEN') }, muteHttpExceptions: true,
    payload: { messaging_product: 'whatsapp', type: mime, file: Utilities.newBlob(bytes, mime, nombre) }
  });
  let j = {};
  try { j = JSON.parse(res.getContentText()); } catch (e) {}
  if (res.getResponseCode() >= 300 || !j.id) return { ok: false, error: (j.error && j.error.message) || ('HTTP ' + res.getResponseCode()) };
  return { ok: true, id: String(j.id) };
}

/**
 * Hub: manda un audio tuyo (grabado en el hub o subido). Solo con la ventana de 24 h abierta, igual que un texto.
 * Queda en Mensajes con su media_id para escucharlo en el hub, y una copia en Drive.
 */
function hubSendAudio(wa, b64, mime) {
  assertOwner_();
  mime = String(mime || '').split(';')[0].trim().toLowerCase();
  if (!AUDIO_WA[mime]) return { ok: false, error: 'WhatsApp no acepta audios en ese formato (' + (mime || 'desconocido') + '). Grabá desde Chrome o Edge actualizados, o subí un mp3 o m4a.' };
  let bytes;
  try { bytes = Utilities.base64Decode(String(b64 || '')); } catch (e) { return { ok: false, error: 'El audio llegó dañado.' }; }
  if (!bytes.length) return { ok: false, error: 'El audio está vacío.' };
  if (bytes.length > 15 * 1024 * 1024) return { ok: false, error: 'El audio es muy pesado (WhatsApp acepta hasta 16 MB).' };
  if (mime === 'audio/opus') mime = 'audio/ogg';
  return enviarMediaNico_(wa, bytes, mime, 'audio.' + AUDIO_WA[mime], 'audio_nico.' + AUDIO_WA[mime], '🎤 Audio de Nico', 'el audio',
    function (id) { return { type: 'audio', audio: { id: id } }; });
}

/**
 * Hub: manda un PDF tuyo (presupuesto, informe). Con texto opcional, que va como pie del archivo.
 * WhatsApp acepta documentos de hasta 100 MB; acá el tope es 15 MB porque el archivo viaja del navegador a Apps Script.
 */
function hubSendPdf(wa, b64, nombre, texto) {
  assertOwner_();
  nombre = String(nombre || 'documento.pdf').replace(/[\\/:*?"<>|\r\n]/g, '').trim().slice(0, 120) || 'documento.pdf';
  if (!/\.pdf$/i.test(nombre)) nombre += '.pdf';
  texto = String(texto || '').trim().slice(0, 1000);
  let bytes;
  try { bytes = Utilities.base64Decode(String(b64 || '')); } catch (e) { return { ok: false, error: 'El archivo llegó dañado.' }; }
  if (!bytes.length) return { ok: false, error: 'El archivo está vacío.' };
  if (bytes.length > 15 * 1024 * 1024) return { ok: false, error: 'El PDF es muy pesado (máximo 15 MB desde el hub).' };
  if (String.fromCharCode(bytes[0] & 255, bytes[1] & 255, bytes[2] & 255, bytes[3] & 255) !== '%PDF') return { ok: false, error: 'Ese archivo no es un PDF.' };
  return enviarMediaNico_(wa, bytes, 'application/pdf', nombre, 'pdf_' + nombre, '📄 ' + nombre + (texto ? '\n' + texto : ''), 'el PDF',
    function (id) { const d = { id: id, filename: nombre }; if (texto) d.caption = texto; return { type: 'document', document: d }; });
}

/**
 * Hub: manda una foto (JPG o PNG) o un archivo (PDF, Word, Excel), con texto opcional como pie. El 📎 del hub usa esta; hubSendPdf queda
 * por si la implementación del hub es más vieja que el código. Las fotos de otro formato (heic, webp) o muy pesadas el hub las pasa a JPG antes.
 * Topes: 5 MB las fotos (el de WhatsApp) y 15 MB los archivos (viajan del navegador a Apps Script). Cada adjunto es un mensaje cobrado, como un texto.
 */
const FOTO_WA = { 'image/jpeg': 'jpg', 'image/png': 'png' };
const DOC_WA = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
function hubSendArchivo(wa, b64, nombre, mime, texto) {
  assertOwner_();
  mime = String(mime || '').split(';')[0].trim().toLowerCase();
  nombre = String(nombre || '').replace(/[\\/:*?"<>|\r\n]/g, '').trim().slice(0, 120);
  texto = String(texto || '').trim().slice(0, 1000);
  let bytes;
  try { bytes = Utilities.base64Decode(String(b64 || '')); } catch (e) { return { ok: false, error: 'El archivo llegó dañado.' }; }
  if (!bytes.length) return { ok: false, error: 'El archivo está vacío.' };
  const firma = [0, 1, 2, 3].map(function (i) { return bytes[i] & 255; });
  if (FOTO_WA[mime]) {
    if (bytes.length > 5 * 1024 * 1024) return { ok: false, error: 'La foto es muy pesada (WhatsApp acepta hasta 5 MB).' };
    const esJpg = firma[0] === 0xFF && firma[1] === 0xD8, esPng = firma[0] === 0x89 && firma[1] === 0x50 && firma[2] === 0x4E && firma[3] === 0x47;
    if (!(mime === 'image/jpeg' ? esJpg : esPng)) return { ok: false, error: 'Ese archivo no es una foto JPG o PNG.' };
    return enviarMediaNico_(wa, bytes, mime, 'foto.' + FOTO_WA[mime], 'foto_' + (nombre || 'foto.' + FOTO_WA[mime]), '📷 Foto' + (texto ? '\n' + texto : ''), 'la foto',
      function (id) { const d = { id: id }; if (texto) d.caption = texto; return { type: 'image', image: d }; });
  }
  const ext = ((nombre.match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase();
  if (!DOC_WA[ext]) return { ok: false, error: 'Desde el hub se pueden mandar fotos (JPG o PNG), PDF y archivos de Word o Excel.' };
  if (bytes.length > 15 * 1024 * 1024) return { ok: false, error: 'El archivo es muy pesado (máximo 15 MB desde el hub).' };
  const cab = String.fromCharCode(firma[0], firma[1], firma[2], firma[3]);
  const bien = ext === 'pdf' ? cab === '%PDF' : (ext === 'docx' || ext === 'xlsx') ? cab.slice(0, 2) === 'PK' : (firma[0] === 0xD0 && firma[1] === 0xCF);
  if (!bien) return { ok: false, error: 'El archivo no parece un ' + ext.toUpperCase() + ' (puede estar dañado o tener mal la extensión).' };
  return enviarMediaNico_(wa, bytes, DOC_WA[ext], nombre, 'doc_' + nombre, '📄 ' + nombre + (texto ? '\n' + texto : ''), 'el archivo',
    function (id) { const d = { id: id, filename: nombre }; if (texto) d.caption = texto; return { type: 'document', document: d }; });
}

/**
 * Lo común de mandar un archivo desde el hub: lo sube a WhatsApp (antes del candado, porque tarda), guarda una copia en Drive
 * y, con el candado, lo manda si la ventana de 24 h está abierta y lo anota en Mensajes con su media_id (el hub lo abre desde ahí).
 */
function enviarMediaNico_(wa, bytes, mime, nombreWA, nombreDrive, textoHub, que, cuerpo) {
  const subida = subirMediaWA_(bytes, mime, nombreWA);
  if (!subida.ok) return { ok: false, error: 'WhatsApp no aceptó ' + que + ': ' + subida.error };
  let adj = ''; // copia en Drive, para abrirlo en el hub cuando Meta ya lo borró (30 días)
  if (String(prop_('ADJ_GUARDAR') || 'si').toLowerCase() !== 'no') {
    try { adj = carpetaAdjuntos_().createFile(Utilities.newBlob(bytes, mime, Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd_HHmm') + '_' + wa + '_' + nombreDrive)).getId(); }
    catch (e) { logError_(wa, 'adjunto', 'error', 'No se pudo copiar a Drive: ' + short_(String(e), 250)); }
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const f = chatRow_(wa);
    if (!f) return { ok: false, error: 'No encontré ese chat.' };
    const c = readChat_(f.sh, f.row);
    if (Date.now() - (Number(c.ultimo_in_ts) || 0) > VENTANA_MS) {
      return { ok: false, error: 'Pasaron más de 24 h desde el último mensaje del cliente. WhatsApp solo deja escribir con la plantilla: mandale el aviso desde el hub.' };
    }
    const ctx = { c: c, row: f.row, sh: f.sh };
    const pl = cuerpo(subida.id);
    pl.messaging_product = 'whatsapp'; pl.to = c.wa_id;
    const r = api_(pl);
    out_(ctx, pl.type, textoHub, r, 'nico', subida.id, adj);
    if (r.ok && c.estado !== 'humano') c.estado = 'humano';
    saveChat_(ctx);
    bump_();
    return { ok: r.ok, id: r.id || '', error: r.ok ? '' : 'WhatsApp rechazó ' + que + ': ' + r.error };
  } finally {
    lock.releaseLock();
  }
}

/** Hub: transcribe un audio que grabaste o subiste (para dictar un mensaje). No manda nada. */
function hubTranscribir(b64, mime) {
  assertOwner_();
  if (!prop_('GEMINI_KEY')) return { ok: false, error: 'Falta la propiedad GEMINI_KEY.' };
  let bytes;
  try { bytes = Utilities.base64Decode(String(b64 || '')); } catch (e) { return { ok: false, error: 'El audio llegó dañado.' }; }
  if (!bytes.length) return { ok: false, error: 'El audio está vacío.' };
  if (bytes.length > 4 * 1024 * 1024) return { ok: false, error: 'El audio es muy largo. Probá con uno de menos de 2 minutos.' };
  return transcribirBytes_('hub', bytes, mime, 'dictado');
}

/* ---------- Fotos ---------- */

// Qué tipo de foto es, como lo ve la IA y vos en el hub. Las de FOTO_A_IA siguen la charla con la IA; las demás te llegan a vos como siempre.
const FOTO_ETIQ = {
  cedula: 'cédula o título del auto', tablero: 'tablero', etiqueta: 'etiqueta o comprobante de service', auto: 'el auto',
  motor: 'el motor', pieza: 'un repuesto o insumo', captura: 'captura de pantalla', documento: 'un documento', otra: 'una foto'
};
const FOTO_A_IA = ['cedula', 'tablero', 'etiqueta', 'auto', 'motor', 'pieza', 'captura'];

function fotosActivas_() {
  if (!prop_('GEMINI_KEY') || String(prop_('FOTOS') || 'on').toLowerCase() === 'off') return false;
  return gastoMes_() < topeMes_(); // pasado el tope del mes, las fotos te llegan sin leer, como antes
}

/**
 * Una sola descarga y una sola llamada a Gemini por foto (o PDF): qué es y los datos del auto que se leen claro. Nunca datos personales
 * (nombre, DNI, domicilio, patente, chasis ni número de motor). La foto no se manda a ninguna otra IA. El resultado queda en caché una hora
 * (foto_<id>): doPost la lee ANTES de tomar el candado y el resto del flujo solo la consulta. Si falló, no se reintenta con el candado tomado.
 * Devuelve { tipo: clave de FOTO_ETIQ o '', marca, modelo, anio, motor, km, detalle }.
 */
function analizarFoto_(wa, mediaId) {
  const vacio = { tipo: '' };
  const key = prop_('GEMINI_KEY');
  if (!key || !mediaId) return vacio;
  const cache = CacheService.getScriptCache();
  try { const hit = cache.get('foto_' + mediaId); if (hit) return JSON.parse(hit); } catch (e) {}
  try { if (cache.get('fotofallo_' + mediaId)) return vacio; } catch (e) {}
  if (!fotosActivas_()) return vacio;
  let out = vacio;
  try {
    paso_('foto: descargar');
    const d = bajarMedia_(mediaId);
    if (!d.ok) return vacio;
    const mime = String(d.mime).split(';')[0].trim();
    if (!/^image\//.test(mime) && mime !== 'application/pdf') { cache.put('fotofallo_' + mediaId, '1', 900); return vacio; } // un Word o un Excel no se lee
    const parte = geminiParte_(key, d);
    if (!parte) { cache.put('fotofallo_' + mediaId, '1', 900); return vacio; }
    const modelo = prop_('GEMINI_VISION_MODELO') || VISION_MODELO_DEFAULT;
    const prompt = 'Sos el asistente de LubriMóvil Bahía, un service mecánico a domicilio en Bahía Blanca, Argentina. Un cliente mandó esta imagen por WhatsApp. ' +
      'Clasificala y sacá solo los datos del auto que se lean claro. ' +
      'tipo: cedula (cédula verde o azul, título del auto o póliza del seguro), tablero (tablero o instrumental: testigos prendidos, mensajes, kilometraje), ' +
      'etiqueta (etiqueta o sticker de service, factura o comprobante de un service, ticket de repuestos), auto (el auto por fuera), ' +
      'motor (el vano del motor o una pieza montada en el auto), pieza (repuesto o envase suelto: filtro, aceite, batería, pastillas), ' +
      'captura (captura de pantalla de un celular o una computadora, por ejemplo un presupuesto o una publicación), documento (otro papel o documento), otra (nada de lo anterior). ' +
      'marca, modelo y anio: solo si están escritos en la imagen (en la cédula, el título, la etiqueta o el nombre del auto a la vista). ' +
      'motor: cilindrada y combustible, por ejemplo "1.6 nafta", solo si figura; la cédula no trae la cilindrada (trae la marca y el número del motor): no la deduzcas. ' +
      'km: los kilómetros del odómetro o de la etiqueta del último service, solo números. ' +
      'detalle: una línea corta con lo que le sirve al mecánico (qué testigo está prendido, qué dice la etiqueta, qué aceite o repuesto es, qué se ve roto, qué dice la captura). ' +
      'NUNCA escribas nombres de personas, DNI, domicilios, patentes, números de chasis ni números de motor. Si un dato no se ve, dejalo vacío.';
    const cfg = { temperature: 0, maxOutputTokens: 2048, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: {
      tipo: { type: 'STRING', enum: Object.keys(FOTO_ETIQ) }, marca: { type: 'STRING' }, modelo: { type: 'STRING' }, anio: { type: 'STRING' },
      motor: { type: 'STRING' }, km: { type: 'STRING' }, detalle: { type: 'STRING' } }, required: ['tipo'] } };
    paso_('foto: Gemini');
    const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': key },
      payload: JSON.stringify({ contents: [{ parts: [{ text: prompt }, parte] }], generationConfig: cfg })
    });
    let body = {};
    try { body = JSON.parse(res.getContentText()); } catch (e) {}
    const txt = ((((body.candidates || [])[0] || {}).content || {}).parts || []).map(function (p) { return p.text || ''; }).join('');
    let j = {};
    try { j = JSON.parse(String(txt).replace(/^```(json)?|```$/g, '').trim()); } catch (e) {}
    const tipo = FOTO_ETIQ[String(j.tipo || '').toLowerCase()] ? String(j.tipo).toLowerCase() : '';
    const limpio = function (v, n) { return short_(String(v == null ? '' : v).replace(/[\r\n]+/g, ' '), n || 60); };
    out = { tipo: tipo, marca: limpio(j.marca), modelo: limpio(j.modelo), anio: (String(j.anio || '').match(/(19|20)\d{2}/) || [''])[0],
      motor: limpio(j.motor, 40), km: String(j.km || '').replace(/\D/g, '').slice(0, 7), detalle: limpio(j.detalle, 200) };
    registrarGemini_(wa, modelo, body, !!tipo, 'foto', tipo ? fotoTexto_(out) : '', res);
    if (res.getResponseCode() === 200 && tipo) { try { cache.put('foto_' + mediaId, JSON.stringify(out), 3600); } catch (e) {} }
    else {
      try { cache.put('fotofallo_' + mediaId, '1', 900); } catch (e) {}
      if (res.getResponseCode() !== 200) alerta_('gemini_foto', 'No se pudo leer una foto', 'Gemini respondió: ' + short_('HTTP ' + res.getResponseCode() + ' ' + res.getContentText(), 300) + '\nMientras tanto las fotos te llegan a vos sin leer.', 3600);
    }
  } catch (e) { console.error('Analizar foto: ' + e); try { cache.put('fotofallo_' + mediaId, '1', 900); } catch (x) {} }
  return out;
}

/** La foto leída como texto: así la ve la IA (como un mensaje del cliente) y vos en el hub, debajo de la foto. */
function fotoTexto_(f) {
  const auto = [f.marca, f.modelo, f.anio, f.motor].filter(Boolean).join(' ');
  const datos = [auto, f.km ? String(Number(f.km)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' km' : '', f.detalle].filter(Boolean).join('. ');
  return '📷 [foto leída automáticamente: ' + (FOTO_ETIQ[f.tipo] || 'una foto') + ']' + (datos ? ' ' + datos : '');
}

/** La parte del archivo para Gemini: hasta 4 MB va adentro del pedido; más grande se sube primero (hasta 40 MB). null si no se puede. */
function geminiParte_(key, d) {
  const mime = String(d.mime).split(';')[0];
  if (d.bytes.length <= 4 * 1024 * 1024) return { inlineData: { mimeType: mime, data: Utilities.base64Encode(d.bytes) } };
  if (d.bytes.length > 40 * 1024 * 1024) return null;
  const uri = subirAGemini_(key, d.bytes, mime, 'archivo-whatsapp');
  return uri ? { fileData: { mimeType: mime, fileUri: uri } } : null;
}

/** Sube un archivo a Gemini (Files API, subida en dos pasos) y devuelve su URI. */
function subirAGemini_(key, bytes, mime, nombre) {
  try {
    const ini = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/upload/v1beta/files', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key, 'X-Goog-Upload-Protocol': 'resumable', 'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(bytes.length), 'X-Goog-Upload-Header-Content-Type': mime },
      payload: JSON.stringify({ file: { display_name: nombre || 'archivo-whatsapp' } })
    });
    const hs = ini.getHeaders() || {};
    let up = '';
    Object.keys(hs).forEach(function (k) { if (k.toLowerCase() === 'x-goog-upload-url') up = hs[k]; });
    if (!up) return '';
    const fin = UrlFetchApp.fetch(up, { method: 'post', muteHttpExceptions: true, contentType: mime,
      headers: { 'X-Goog-Upload-Offset': '0', 'X-Goog-Upload-Command': 'upload, finalize' }, payload: bytes });
    const j = JSON.parse(fin.getContentText());
    return (j.file && j.file.uri) || '';
  } catch (e) {
    console.error('Subida a Gemini: ' + e);
    return '';
  }
}

/* ===================== Copia de los adjuntos en Drive ===================== */

function carpetaAdjuntos_() {
  const id = prop_('ADJ_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('Adjuntos de clientes (bot LubriMóvil)');
  PropertiesService.getScriptProperties().setProperty('ADJ_FOLDER_ID', f.getId());
  return f;
}

/** Copia en Drive lo que manda un cliente (fotos, audios, videos, archivos): Meta los borra a los 30 días y el hub los sigue mostrando desde acá. */
function guardarAdjunto_(wa, mediaId, tipo, nombreOrig) {
  if (!mediaId || String(prop_('ADJ_GUARDAR') || 'si').toLowerCase() === 'no') return '';
  const cache = CacheService.getScriptCache();
  try { const hit = cache.get('adj_' + mediaId); if (hit) return hit; } catch (e) {}
  try {
    paso_('adjunto: Drive');
    const d = bajarMedia_(mediaId);
    if (!d.ok || d.bytes.length > 25 * 1024 * 1024) return '';
    const mime = String(d.mime).split(';')[0].trim();
    const ext = (mime.split('/')[1] || 'bin').replace(/[^a-z0-9]/gi, '').slice(0, 6) || 'bin';
    const nombre = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd_HHmm') + '_' + wa + '_' + tipo + (nombreOrig ? '_' + String(nombreOrig).replace(/[\\/:*?"<>|]/g, '').slice(0, 60) : '.' + ext);
    const file = carpetaAdjuntos_().createFile(Utilities.newBlob(d.bytes, mime, nombre));
    try { cache.put('adj_' + mediaId, file.getId(), 21600); } catch (e) {}
    return file.getId();
  } catch (e) {
    logError_(wa, 'adjunto', 'error', 'No se pudo copiar a Drive: ' + short_(String(e), 250));
    return '';
  }
}

/** El id en Drive de un archivo que mandó un cliente (columna adjunto de Mensajes), o ''. */
function adjuntoDe_(mediaId) {
  try {
    const sh = sheet_('Mensajes'), last = sh.getLastRow();
    if (last < 2 || !mediaId) return '';
    const f = sh.getRange(2, 9, last - 1, 1).createTextFinder(String(mediaId)).matchEntireCell(true).findNext();
    return f ? String(sh.getRange(f.getRow(), 11).getValue() || '') : '';
  } catch (e) { return ''; }
}

/* ===================== Reacciones y "gracias" ===================== */

const CORTESIA_CLAVE = /^(gracias+|grax|graciass+|ok+|oki|okey|okay|oka|dale+|genial|perfecto|listo|joya|barbaro|buenisimo|excelente|igualmente|saludos|abrazo|slds)$/;
const CORTESIA_PAL = ['muchas', 'muchisimas', 'mil', 'de', 'nada', 'a', 'vos', 'te', 'nico', 'che', 'bien', 'muy', 'sos', 'un', 'una', 'genio', 'crack', 'capo',
  'buen', 'buena', 'dia', 'dias', 'tarde', 'tardes', 'noche', 'noches', 'todo', 'ahi', 'entonces', 'si', 'bueno', 'espero', 'quedo', 'atento', 'aviso', 'hablamos', 'jaja', 'jajaja', 'y', 'por'];
const CORTESIA_EMOJI = /👍|🙏|🙌|👌|😊|🙂|❤|💪|🤝|😁|😀/;

const CORTESIA_SI = /^(si+|sisi|sip|see+|bueno|bien|buenisimo|claro|entendido|entendi|acuerdo)$/;
const CON_BOTONES_RE = /\[[^\]]*\|[^\]]*\]\s*$/; // así queda anotado un mensaje con botones: "texto [Uno | Dos]"

/** "Gracias", "ok", "dale, mil gracias", "👍": un mensaje que no pide nada. Con una pregunta o un número ya no lo es.
 *  Con sinPregunta (lo último del bot no preguntaba ni ofrecía botones), también "si", "si si", "bueno", "de acuerdo". */
function soloCortesia_(t, sinPregunta) {
  const s = String(t || '').trim();
  if (!s || s.length > 80 || /[?¿\d]/.test(s)) return false;
  const pal = norm_(s).split(' ').filter(Boolean);
  if (!pal.length) return CORTESIA_EMOJI.test(s);
  const clave = function (p) { return CORTESIA_CLAVE.test(p) || (!!sinPregunta && CORTESIA_SI.test(p)); };
  return pal.length <= 10 && pal.some(clave) && pal.every(function (p) { return clave(p) || CORTESIA_PAL.indexOf(p) >= 0; });
}

/**
 * "Por ahora no pero agendé", "más adelante te aviso", "lo voy a pensar": el cliente frena la consulta. Se lo despide sin llamar a la IA
 * (que le contestaba con el precio) y el chat vuelve al bot, así no le llega el recordatorio del día siguiente.
 * Un "por ahora no" solo puede ser la respuesta a una pregunta por el auto ("¿pierde aceite?"): vale únicamente si el bot no había preguntado nada.
 */
const AHORA_NO_COLA = '(ya )?(te |lo |los |la |me )?(agende|agendo|agendado|agende el numero|agendo el numero|guardo el numero|guarde el numero|guardo el contacto|aviso|escribo|llamo|gracias|muchas gracias|igual gracias|cualquier cosa (te |le |les )?(aviso|escribo|llamo))';
const AHORA_NO_SOLO = /^(no )?(por ahora|por el momento|de momento) no( gracias| muchas gracias)?$/;
const AHORA_NO_RE = new RegExp('^(no )?(por ahora|por el momento|de momento) no( gracias| muchas gracias)?( pero| igual| y)* ' + AHORA_NO_COLA + '$');
const MAS_ADELANTE_RE = new RegExp('^(no )?(bueno |dale |ok |gracias )?(mas adelante|en otro momento|otro dia|((despues|luego|cualquier cosa) (te |le |les )?(aviso|escribo|llamo|confirmo))|lo voy a pensar|lo tengo que pensar|lo pienso|lo pienso y (te |le |les )?aviso)( (te |le |les )?(aviso|escribo|llamo|confirmo))?( gracias| muchas gracias)?$');
function ahoraNo_(t, sinPregunta) {
  const s = norm_(t);
  if (!s || s.length > 70 || /[?¿\d]/.test(String(t))) return false;
  return AHORA_NO_RE.test(s) || MAS_ADELANTE_RE.test(s) || (!!sinPregunta && AHORA_NO_SOLO.test(s));
}

/** La respuesta de la IA no pregunta nada y dice casi lo mismo que lo último que mandó el bot ("Genial, cualquier cosa estoy a disposición" otra vez). */
function repiteUltimo_(wa, respuesta) {
  const r = String(respuesta || '');
  if (!r.trim() || /[?¿]/.test(r) || r.length > 300) return false;
  const uo = ultimoOut_(wa);
  if (!uo || uo.a !== 'bot') return false;
  const a = norm_(r).split(' ').filter(Boolean), b = norm_(String(uo.t).replace(CON_BOTONES_RE, '')).split(' ').filter(Boolean);
  if (a.length < 3 || b.length < 3) return false;
  const sa = {}, sb = {};
  a.forEach(function (x) { sa[x] = 1; }); b.forEach(function (x) { sb[x] = 1; });
  const ka = Object.keys(sa), kb = Object.keys(sb);
  const comunes = ka.filter(function (x) { return sb[x]; }).length;
  return comunes / (ka.length + kb.length - comunes) >= 0.7;
}

/** ¿El último mensaje del bot en este chat dejó algo pendiente (una pregunta o botones)? Lee la hoja Mensajes: ultimo_texto viene cortado. Ante la duda, true. */
function ultimoBotPregunta_(wa) {
  try {
    const sh = sheet_('Mensajes'), last = sh.getLastRow();
    if (last < 2) return true;
    const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
    const v = sh.getRange(from, 1, last - from + 1, 6).getValues();
    for (let i = v.length - 1; i >= 0; i--) {
      if (String(v[i][1]) !== String(wa) || v[i][2] !== 'out' || v[i][3] !== 'bot' || String(v[i][4]) === 'cola') continue;
      const t = textoCelda_(v[i][5]);
      return /\?/.test(t) || CON_BOTONES_RE.test(t);
    }
    return true;
  } catch (e) { return true; }
}

/** Lo último que salió para este cliente: { a: autor (bot o nico), t: texto }, o null. */
function ultimoOut_(wa) { try { return JSON.parse(CacheService.getScriptCache().get('ultout_' + wa) || 'null'); } catch (e) { return null; } }

/** Reacciona al "gracias" con REACCION_CORTESIA (👍 por defecto; no = apagado). La reacción no se cobra como un mensaje. true si salió. */
function reaccionCortesia_(wa, msgId) {
  const e = String(prop_('REACCION_CORTESIA') || '👍').trim();
  if (!e || /^no$/i.test(e)) return false;
  try { return reaccionar_(wa, msgId, e.slice(0, 8)).ok; } catch (er) { console.error('reacción: ' + er); return false; }
}

/** Reacción con un emoji a un mensaje del cliente (emoji vacío = la saca). Queda anotada en la fila del mensaje, columna estado, como "reac:👍". */
function reaccionar_(wa, msgId, emoji) {
  if (!msgId) return { ok: false, error: 'Falta el mensaje.' };
  emoji = String(emoji || '');
  const r = api_({ messaging_product: 'whatsapp', recipient_type: 'individual', to: String(wa), type: 'reaction', reaction: { message_id: String(msgId), emoji: emoji } });
  if (r.ok) anotarReaccion_(msgId, emoji);
  else logError_(String(wa), 'reacción', r.code, r.error);
  return r;
}
function anotarReaccion_(msgId, emoji) {
  try {
    const sh = sheet_('Mensajes'), last = sh.getLastRow();
    if (last < 2) return;
    const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
    const f = sh.getRange(from, 7, last - from + 1, 1).createTextFinder(String(msgId)).matchEntireCell(true).findNext();
    if (!f || String(sh.getRange(f.getRow(), 3).getValue()) !== 'in') return;
    sh.getRange(f.getRow(), 8).setValue(emoji ? 'reac:' + emoji : '');
  } catch (e) { console.error('anotarReaccion_: ' + e); }
}

const REACCIONES_HUB = ['👍', '❤️', '😂', '🙏', '👌'];
/** Hub: reaccionás a un mensaje del cliente. */
function hubReaccionar(wa, msgId, emoji) {
  assertOwner_();
  emoji = String(emoji || '');
  if (emoji && REACCIONES_HUB.indexOf(emoji) < 0) emoji = '👍';
  const r = reaccionar_(String(wa), String(msgId || ''), emoji);
  bump_();
  return { ok: r.ok, error: r.ok ? '' : 'WhatsApp no aceptó la reacción: ' + r.error };
}

/* ===================== Mensajes juntos ===================== */

/**
 * Partes de una respuesta: las cortas se juntan en un solo mensaje (con un renglón en blanco). Si juntas quedarían largas (más de PARTIR_MAX letras,
 * 400 si no está) van separadas, para que no sea un choclo. Cada mensaje de servicio se cobra.
 */
function juntarPartes_(partes) {
  const max = Number(prop_('PARTIR_MAX')) || 400, out = [];
  partes.forEach(function (x) {
    const u = out.length - 1;
    if (u >= 0 && (out[u] + '\n\n' + x).length <= max) out[u] = out[u] + '\n\n' + x;
    else out.push(x);
  });
  return out;
}

/* ===================== Hub: pulir un mensaje ===================== */

/** Hub: escribís o dictás algo rápido y la IA propone el texto prolijo para el cliente. No manda nada: lo revisás y lo mandás vos. */
function hubPulirMensaje(wa, borrador) {
  assertOwner_();
  borrador = String(borrador || '').trim();
  if (!borrador) return { ok: false, error: 'Escribí o dictá el mensaje primero.' };
  if (!prop_('ANTHROPIC_KEY')) return { ok: false, error: 'Falta ANTHROPIC_KEY.' };
  wa = String(wa);
  const sh = sheet_('Mensajes'), last = sh.getLastRow(), lineas = [];
  let yaEscribio = false;
  if (last >= 2) {
    const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
    sh.getRange(from, 1, last - from + 1, 6).getValues().forEach(function (r) {
      if (String(r[1]) !== wa || String(r[4]) === 'cola') return;
      const t = textoCelda_(r[5]).trim(); if (!t) return;
      if (r[2] === 'out' && r[3] === 'nico') yaEscribio = true;
      lineas.push((r[2] === 'in' ? 'Cliente: ' : r[3] === 'bot' ? 'Asistente automático: ' : 'Nico: ') + short_(t, 400));
    });
  }
  const system = 'Ayudás a Nico, de LubriMóvil Bahía (service mecánico a domicilio en Bahía Blanca), a escribir mensajes de WhatsApp para sus clientes. ' +
    'Reescribí el borrador de Nico para mandarlo tal cual. Habla Nico en primera persona singular: el trabajo lo hace él solo, así que nunca "hacemos" ni "nosotros". ' +
    'Castellano rioplatense con voseo (vos, tenés, podés), cálido y directo, corto, como escribe una persona por WhatsApp. ' +
    'Sin frases armadas ("no dudes en", "quedo a disposición", "espero que te encuentres bien"), sin guiones largos y como mucho un emoji. ' +
    'Mantené TODOS los datos del borrador (precios, días, horarios, direcciones, repuestos, modelos) sin cambiarlos. No agregues información, precios, plazos ni promesas que no estén en el borrador. ' +
    'Si el borrador es una pregunta, que siga siendo una pregunta clara. ' +
    (yaEscribio ? 'Nico ya le escribió antes en esta charla: no saludes de nuevo ni te presentes. ' : 'Es el primer mensaje de Nico en esta charla: podés arrancar con un saludo corto y "soy Nico de LubriMóvil". ') +
    'Contestá con la herramienta propuesta.';
  const tool = { name: 'propuesta', description: 'Mensaje listo para enviar.', input_schema: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] } };
  const mod = IA_MODELOS[String(prop_('PULIR_MODELO') || 'sonnet').toLowerCase().trim()] || IA_MODELOS.sonnet; // redactar bien vale más que el costo: se usa pocas veces
  const r = iaLlamar_('hub:' + wa, mod, [{ type: 'text', text: system }], [tool],
    [{ role: 'user', content: (lineas.length ? 'CONVERSACIÓN RECIENTE:\n' + lineas.slice(-12).join('\n') + '\n\n' : '') + 'BORRADOR DE NICO:\n' + borrador.slice(0, 3000) }], 1500, 'pulir');
  if (!r || !r.texto) return { ok: false, error: 'La IA no respondió. Probá de nuevo.' };
  return { ok: true, texto: String(r.texto).replace(/\s*[—–]\s*/g, ', ').trim() };
}

/* ===================== Hub: aviso de versión vieja ===================== */

/** Los disparadores corren el código guardado (clasp push); el hub y el webhook, el de su implementación. colaWebhook anota la versión guardada. */
function marcarVersion_() { const p = PropertiesService.getScriptProperties(); if (p.getProperty('VERSION_GUARDADA') !== BOT_VERSION) p.setProperty('VERSION_GUARDADA', BOT_VERSION); }
function versionNum_(v) { return String(v || '').split('.').reduce(function (a, x) { return a * 1000 + (Number(x) || 0); }, 0); }
/** Hub: avisa si la implementación quedó atrás del código guardado (se guardó con guardar.bat y no se publicó). */
function hubVersiones() {
  assertOwner_();
  const g = String(prop_('VERSION_GUARDADA') || '');
  return { hub: BOT_VERSION, guardada: g, vieja: !!g && versionNum_(g) > versionNum_(BOT_VERSION) };
}

/* ===================== Mensajes programados ===================== */

const H_PROG = ['id', 'wa_id', 'cuando_ts', 'cuando', 'texto', 'estado', 'detalle', 'creado_ts']; // estado: pendiente | enviando | enviado | error | cancelado

function progHoja_() {
  const ss = ss_();
  let sh = ss.getSheetByName('Programados');
  if (!sh) {
    sh = ss.insertSheet('Programados');
    sh.getRange('B:B').setNumberFormat('@');
    sh.getRange('E:E').setNumberFormat('@');
    sh.getRange(1, 1, 1, H_PROG.length).setValues([H_PROG]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Hub: deja un mensaje para que salga solo a una hora (hasta 60 días para adelante). */
function hubProgramar(wa, texto, cuandoTs) {
  assertOwner_();
  texto = String(texto || '').trim().slice(0, 4000);
  const ts = Number(cuandoTs) || 0;
  if (!texto) return { ok: false, error: 'Escribí el mensaje primero.' };
  if (ts < Date.now() + 60000) return { ok: false, error: 'Elegí un día y hora a partir de dentro de un minuto.' };
  if (ts > Date.now() + 60 * 86400000) return { ok: false, error: 'Se puede programar hasta 60 días para adelante.' };
  if (!chatRow_(wa)) return { ok: false, error: 'No encontré ese chat.' };
  const id = 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  progHoja_().appendRow([id, String(wa), ts, Utilities.formatDate(new Date(ts), TZ, 'dd/MM/yyyy HH:mm'), celdaTexto_(texto), 'pendiente', '', Date.now()]);
  try { const ca = CacheService.getScriptCache(), prox = Number(ca.get('prog_prox')) || 0; if (!prox || ts < prox) ca.put('prog_prox', String(ts), 21600); } catch (e) {}
  return { ok: true, id: id };
}

/** Hub: los programados de un chat (pendientes y los de la última semana). */
function hubProgramados(wa) {
  assertOwner_();
  const sh = progHoja_();
  if (sh.getLastRow() < 2) return { ok: true, items: [] };
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, H_PROG.length).getValues();
  return { ok: true, items: v.filter(function (r) { return String(r[1]) === String(wa) && (r[5] === 'pendiente' || (r[5] !== 'cancelado' && Date.now() - Number(r[2]) < 7 * 86400000)); })
    .map(function (r) { return { id: String(r[0]), ts: Number(r[2]), texto: textoCelda_(r[4]), estado: String(r[5]), detalle: String(r[6]) }; })
    .sort(function (a, b) { return a.ts - b.ts; }) };
}

function hubCancelarProgramado(id) {
  assertOwner_();
  const sh = progHoja_();
  if (sh.getLastRow() < 2) return { ok: false, error: 'No lo encontré.' };
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) {
    const est = sh.getRange(i + 2, 6).getValue();
    if (est !== 'pendiente') return { ok: false, error: 'Ya no está pendiente (' + est + ').' };
    sh.getRange(i + 2, 6).setValue('cancelado');
    return { ok: true };
  }
  return { ok: false, error: 'No lo encontré.' };
}

/**
 * Corre en colaWebhook (cada minuto): manda los programados que ya llegaron a su hora. Con la ventana de 24 h abierta sale como mensaje tuyo;
 * cerrada, sale el aviso (plantilla) y tu mensaje queda en cola hasta que responda, igual que desde el hub. Casi siempre termina sin abrir la planilla.
 */
function enviarProgramados_() {
  const ca = CacheService.getScriptCache(), prox = Number(ca.get('prog_prox')) || 0;
  if (prox && Date.now() < prox) return; // el próximo todavía no llegó (la hoja se mira como mucho cada 15 minutos)
  const ahora = Date.now();
  const sh = ss_().getSheetByName('Programados');
  let sig = ahora + 15 * 60000, hay = false;
  const v = sh && sh.getLastRow() >= 2 ? sh.getRange(2, 1, sh.getLastRow() - 1, H_PROG.length).getValues() : [];
  v.forEach(function (r) { if (r[5] === 'pendiente') { if (Number(r[2]) <= ahora) hay = true; else sig = Math.min(sig, Number(r[2])); } });
  try { ca.put('prog_prox', String(sig), 21600); } catch (e) {}
  if (!hay) return;
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { try { ca.remove('prog_prox'); } catch (e) {} return; } // ocupado: se prueba en el próximo minuto
  try {
    v.forEach(function (r, i) {
      if (r[5] !== 'pendiente' || Number(r[2]) > ahora) return;
      if (sh.getRange(i + 2, 6).getValue() !== 'pendiente') return; // lo cancelaste recién
      sh.getRange(i + 2, 6).setValue('enviando'); // que otra ejecución no lo mande dos veces
      let res;
      try {
        const f = chatRow_(String(r[1]));
        if (!f) res = { ok: false, error: 'No encontré el chat.' };
        else {
          const c = readChat_(f.sh, f.row), ctx = { c: c, row: f.row, sh: f.sh };
          const abierta = Date.now() - (Number(c.ultimo_in_ts) || 0) < VENTANA_MS - 5 * 60000; // con margen: si está por cerrarse, va con aviso
          res = abierta ? enviarComoNico_(ctx, textoCelda_(r[4])) : avisoConCola_(ctx, textoCelda_(r[4]));
          if (res.ok) res.detalle = abierta ? 'salió' : 'ventana cerrada: salió el aviso y tu mensaje sale cuando responda';
          saveChat_(ctx);
        }
      } catch (e) { res = { ok: false, error: String(e) }; }
      sh.getRange(i + 2, 6, 1, 2).setValues([[res.ok ? 'enviado' : 'error', res.ok ? res.detalle : String(res.error || '').slice(0, 200)]]);
      if (!res.ok) {
        logError_(String(r[1]), 'programado', String(r[0]), String(res.error || '').slice(0, 200));
        alerta_('prog_' + r[0], 'No salió un mensaje programado', 'Cliente +' + r[1] + ': "' + short_(textoCelda_(r[4]), 150) + '"\nError: ' + short_(res.error, 200), 3600);
      }
    });
    bump_();
  } finally {
    try { SpreadsheetApp.flush(); } catch (x) {}
    try { lock.releaseLock(); } catch (x) {}
  }
}

/* ===================== Caja negra de errores ===================== */

/** Un error que no se pudo anotar en Errores (la planilla colgada, que suele ser justo la causa) queda en la caché y colaWebhook lo pasa al minuto siguiente. */
function cajaGuardar_(fila) {
  try {
    const ca = CacheService.getScriptCache(), l = JSON.parse(ca.get('caja') || '[]');
    l.push([Number(fila[0]) || Date.now()].concat(fila.slice(1).map(function (x) { return String(x == null ? '' : x).slice(0, 900); })));
    ca.put('caja', JSON.stringify(l.slice(-30)), 21600);
  } catch (x) { try { console.error('caja negra: ' + x); } catch (y) {} }
}
/** colaWebhook: pasa a Errores lo que quedó en la caja negra y te avisa si una ejecución murió con un error. */
function cajaVaciar_() {
  const ca = CacheService.getScriptCache(), v = ca.get('caja');
  if (!v) return;
  let l = [];
  try { l = JSON.parse(v) || []; } catch (x) {}
  ca.remove('caja');
  if (!l.length) return;
  try {
    const sh = sheet_('Errores');
    sh.getRange(sh.getLastRow() + 1, 1, l.length, 5).setValues(l.map(function (r) { return [new Date(r[0]), r[1], r[2], r[3], ('(anotado después: la planilla no respondía) ' + r[4]).slice(0, 500)].map(sinFormula_); }));
  } catch (e) { // sigue colgada: vuelve a la caja para la próxima vuelta
    try { const a = JSON.parse(ca.get('caja') || '[]'); ca.put('caja', JSON.stringify(l.concat(a).slice(-30)), 21600); } catch (x) {}
    return;
  }
  const murio = l.filter(function (r) { return r[3] === 'falló'; })[0];
  if (murio) alerta_('caja_fallo', 'El bot tuvo un error y no pudo anotarlo', 'Una ejecución falló' + (murio[1] ? ' con el cliente +' + murio[1] : '') + '. Fijate en el hub si contestó.\n\n' + String(murio[4]).slice(0, 600), 900);
}

/* ===================== No perder clientes ===================== */

/** Chat tuyo con un mensaje sin leer hace más de SIN_RESPUESTA_HS horas (3 por defecto): un mail de recordatorio, una vez por mensaje. Corre cada hora. */
function sinRespuesta_(c, row, sh, now) {
  const hs = Number(prop_('SIN_RESPUESTA_HS') || 3);
  if (!(hs > 0) || c.estado !== 'humano' || !(Number(c.no_leidos) > 0)) return false;
  const inTs = Number(c.ultimo_in_ts) || 0;
  if (!inTs || now - inTs < hs * 3600000 || now - inTs > 48 * 3600000 || (Number(c.sinresp_ts) || 0) >= inTs) return false;
  const ctx = { c: c, row: row, sh: sh };
  notify_(ctx, 'Sin respuesta hace ' + Math.floor((now - inTs) / 3600000) + ' h', { tipo: '', texto: String(c.ultimo_texto || '') });
  c.sinresp_ts = now;
  writeChat_(sh, row, c);
  return true;
}

/** ¿Avisa que sigue escribiendo? "Un momento", "ya te paso", "me fijo", o la frase quedó cortada ("tengo un Gol y"). Entonces se espera más antes de contestar. */
function seVieneMas_(p) {
  if (!p || p.tipo !== 'text' || p.transcripto || p.leida) return false;
  const t = String(p.texto || '').trim();
  if (!t) return false;
  if (/^\s*(un (momento|segundo|minuto|toque|ratito)|esper[aá]|esperame|aguard[aá]|ya (te )?(digo|paso|mando|escribo|busco|fijo)|ahora (te )?(digo|paso|mando|busco|escribo|fijo)|dej[aá]me (ver|buscar|fijarme)|(lo )?busco|voy a (buscar|fijarme|ver)|me fijo|te (paso|mando) (la )?(foto|cédula|cedula|datos))\b/i.test(t)) return true;
  return /([,;:\-]|\.\.\.)\s*$|\b(y|e|o|con|de|del|que|pero|porque|m[aá]s|tambi[eé]n|el|la|los|las|un|una|al|para|por|como|es|tiene)\s*$/i.test(t);
}
function esperaLargaMs_() { const n = Number(prop_('ESPERA_LARGA_SEG') || 20); return (isNaN(n) ? 20 : Math.max(10, Math.min(n, 30))) * 1000; }

/** "Ya te dije", "ya te lo pasé", "te lo mandé arriba": el cliente dice que el dato que se le pide ya lo dio. */
function yaDijo_(t) {
  return /\bya\s+(?:se\s+)?(?:te|lo|la|los|las)?\s*(?:lo\s+|la\s+)?(?:dije|contest[eé]|respond[ií]|puse|escrib[ií]|mand[eé]|pas[eé]|aclar[eé]|expliqu[eé]|cont[eé])(?![a-záéíóúñ])|\bte\s+lo\s+(dije|pas[eé]|mand[eé])\b|\bya\s+est[aá]\s+dicho\b|\b(lo|la) (puse|mand[eé]|pas[eé]) (arriba|antes)\b/i.test(String(t || ''));
}

/**
 * El cliente dice "ya te dije": se busca en toda la charla con este número (también la de días anteriores, que la IA no ve) qué datos del auto
 * ya dio. Lo que encuentra y falta se suma a la ficha antes de llamar a la IA, y la IA recibe la indicación de no volver a pedirlo.
 */
function recuperarDicho_(c) {
  const sh = sheet_('Mensajes'), last = sh.getLastRow(), lineas = [];
  if (last < 2) return;
  const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
  sh.getRange(from, 1, last - from + 1, 6).getValues().forEach(function (r) {
    if (String(r[1]) !== String(c.wa_id) || String(r[4]) === 'cola') return;
    const t = textoCelda_(r[5]).trim(); if (!t) return;
    lineas.push((r[2] === 'in' ? 'Cliente: ' : 'Asistente: ') + short_(t, 300));
  });
  if (!lineas.length) return;
  const props = {};
  CAMPOS_FICHA.forEach(function (k) { props[k] = { type: 'string' }; });
  const herr = { name: 'datos', description: 'Datos del auto y del trabajo que el cliente dijo claramente en algún mensaje.', input_schema: { type: 'object', properties: props } };
  const sistema = 'Leé la charla de WhatsApp de un service mecánico a domicilio (puede incluir charlas de días anteriores). Devolvé con la herramienta datos solo lo que el CLIENTE dijo claramente: ' +
    'marca, modelo, anio, motor (cilindrada y combustible), servicio (qué trabajo necesita), zona (barrio), km y horario. No deduzcas ni adivines nada; lo que no dijo, vacío.';
  const r = iaLlamar_(c.wa_id, iaModelo_(), [{ type: 'text', text: sistema }], [herr], [{ role: 'user', content: lineas.slice(-80).join('\n') }], 800, 'ya dijo');
  const d = datosIA_(c), suma = [];
  if (r) CAMPOS_FICHA.forEach(function (k) {
    const v = limpiarCampo_(r[k] || '');
    if (v && !String(d[k] || '').trim()) { d[k] = short_(v, 80); suma.push(k + ': ' + d[k]); }
  });
  if (suma.length) c.datos = JSON.stringify(d);
  if (r && d.zona && suma.some(function (x) { return x.indexOf('zona: ') === 0; })) anotarZona_(c.wa_id, d.zona);
  c._ctxExtra = (c._ctxExtra || []).concat(suma.length
    ? ['- El cliente dice que ya te dio un dato, y tiene razón: estaba en la charla (' + suma.join(', ') + '). Disculpate corto ("Tenés razón, perdón") y seguí con lo que falte, sin volver a pedirlo.']
    : ['- El cliente dice que ya te dio un dato. Revisá la charla antes de pedir algo: si está, usalo y disculpate corto; si de verdad no está, decile que no te quedó registrado y pedilo una sola vez.']);
}

const FRUSTRA_RE = /no (me )?(entend[eé]s|entiende(s|n)?|entendiste|entendi[oó])|no entiendo nada|no te entiendo|otra vez (lo mismo|me pregunt|me ped)|cu[aá]ntas veces|me (estoy|est[aá]s) (volviendo loc|cansando|enojando)|me cans[eé]|estoy (cansad|harta|harto|podrid)|qu[eé] (complicado|l[ií]o) (es|sos|que)|esto es un desastre|no puedo m[aá]s|\bbasta\b|\bufa+\b|\buff+\b|por favor (ya|basta)|me tiene(s)? (cansad|harta|harto|podrid)|no sirve (este|el) (bot|chat)|(este|el) (bot|chat) no (sirve|funciona|entiende)/i; // nada de "no funciona" o "no sirve" sueltos: en un taller describen la falla del auto
const MAQUINA_RE = /\b(hablando|hablo|habla|chateando|chateo) con (una |un )?(m[aá]quina|robot|bot|chat ?bot|ia|inteligencia artificial|persona|humano)\b|\b(sos|eres|usted es|vos sos) (una |un )?(m[aá]quina|robot|bot|chat ?bot|ia|inteligencia artificial|persona|humano|contestador)\b|\bme (contesta|responde|atiende|est[aá] (contestando|respondiendo|atendiendo)) (una |un )?(m[aá]quina|robot|bot|chat ?bot|persona|humano)\b|\b(esto )?es (una |un )(robot|bot|chat ?bot|contestador)\b/i;
const PIDE_NICO_RE = /(quiero|quisiera|puedo|necesito|prefiero|me gustar[ií]a) (hablar|comunicarme|charlar) con (nico|una persona|alguien|un humano|el mec[aá]nico|el due[nñ]o)|p[aá]same con (nico|una persona|alguien)|hablar con (nico|una persona|un humano|alguien de verdad)|una persona (real|de verdad)/i;
function frustracionActiva_() { return String(prop_('FRUSTRACION') || 'on').toLowerCase() !== 'off'; }

/** En la ficha: si pide hablar con Nico, pasa directo; si se nota trabado o enojado, se le ofrece (una vez cada 6 h). true si se encargó. */
function frustracionOfrecer_(ctx, p) {
  if (!frustracionActiva_() || !p || p.tipo !== 'text' || !p.texto) return false;
  const t = String(p.texto);
  if (PIDE_NICO_RE.test(t)) { red_(ctx.c.wa_id, 'pide_nico', short_(t, 100)); pasarANico_(ctx, p, 'Pidió hablar con vos'); return true; }
  // "¿Estoy hablando con una máquina?": no se le ofrece nada ni se sigue con la ficha. Se le dice la verdad y pasa con Nico, en un solo mensaje.
  if (t.length <= 200 && MAQUINA_RE.test(t)) { red_(ctx.c.wa_id, 'maquina', short_(t, 100)); pasarANico_(ctx, p, 'Preguntó si habla con una máquina', 'soy_asistente'); return true; }
  if (!FRUSTRA_RE.test(t)) return false;
  if (t.length > 300 && (t.match(new RegExp(FRUSTRA_RE.source, 'gi')) || []).length < 2) return false; // un audio largo que cuenta cosas no es frustración por una palabra suelta
  const cache = CacheService.getScriptCache(), wa = ctx.c.wa_id;
  if (cache.get('frus_' + wa)) return false; // ya se le ofreció hace poco: sigue el bot
  cache.put('frus_' + wa, '1', 21600); cache.put('frusp_' + wa, '1', 900);
  logError_(wa, 'frustracion', 'ofrecido', short_(t, 200));
  red_(wa, 'frustracion', short_(t, 100));
  botButtons_(ctx, txt_('frustracion'), [{ id: 'frus_si', title: 'Sí, con Nico' }, { id: 'frus_no', title: 'No, sigamos' }]);
  return true;
}

/** La respuesta al ofrecimiento: el botón, o "sí" / "no" escrito justo después. true si era eso. "No, sigamos" vuelve a la IA, sin un mensaje de más. */
function frustracionRespuesta_(ctx, p) {
  const cache = CacheService.getScriptCache(), wa = ctx.c.wa_id;
  let si = null;
  if (p.btn === 'frus_si') si = true;
  else if (p.btn === 'frus_no') si = false;
  else if (p.tipo === 'text' && cache.get('frusp_' + wa)) {
    const t = norm_(p.texto);
    if (t.length <= 30 && /^(si|sii+|dale|por favor|bueno|ok|quiero|si por favor|si dale)\b/.test(t)) si = true;
    else if (t.length <= 30 && /^(no|no gracias|sigamos|seguimos|sigo)\b/.test(t)) si = false;
    if (si === null) { try { cache.remove('frusp_' + wa); } catch (x) {} return false; } // escribió otra cosa: sigue el bot
  }
  if (si === null) return false;
  try { cache.remove('frusp_' + wa); } catch (x) {}
  if (si) { pasarANico_(ctx, p, 'Se trabó con el bot y pidió hablar con vos'); return true; }
  ctx.c.estado = 'ficha';
  fichaStep_(ctx, p);
  return true;
}

/** Le pasa el chat a Nico (como el botón "Hablar con Nico"). */
function pasarANico_(ctx, p, asunto, clave) {
  const c = ctx.c;
  c.estado = 'humano';
  historialPush_(c, datosIA_(c));
  botText_(ctx, txt_(clave || 'nico'));
  notify_(ctx, asunto, p);
  pruebaAviso_(ctx);
}

/**
 * Hub, "Que responda el bot": el chat vuelve al bot y el bot contesta ya lo último que escribió el cliente (con "Devolver al bot" a secas,
 * recién contesta el próximo mensaje). Solo con la ventana de 24 h abierta, la IA activa y si lo último del chat es del cliente.
 */
function hubDevolverResponder(wa) {
  assertOwner_();
  wa = String(wa);
  if (!iaActiva_()) return { ok: false, error: 'La IA está apagada (falta ANTHROPIC_KEY o se llegó al tope del mes). Usá "Devolver al bot".' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const f = chatRow_(wa);
    if (!f) return { ok: false, error: 'No encontré ese chat.' };
    const c = readChat_(f.sh, f.row), ctx = { c: c, row: f.row, sh: f.sh };
    if (Date.now() - (Number(c.ultimo_in_ts) || 0) > VENTANA_MS) return { ok: false, error: 'Pasaron más de 24 h desde el último mensaje del cliente: el bot ya no le puede escribir.' };
    let ultOut = 0, ultIn = 0, txtIn = '';
    const sh = sheet_('Mensajes'), last = sh.getLastRow();
    if (last >= 2) {
      const from = Math.max(2, last - MAX_FILAS_LECTURA + 1);
      sh.getRange(from, 1, last - from + 1, 6).getValues().forEach(function (r) {
        if (String(r[1]) !== wa || String(r[4]) === 'cola') return;
        if (r[2] === 'out') ultOut = Number(r[0]) || ultOut; else { ultIn = Number(r[0]) || ultIn; txtIn = textoCelda_(r[5]); }
      });
    }
    if (!ultIn || ultIn < ultOut) return { ok: false, error: 'Lo último del chat no es del cliente: no hay nada para contestar. Usá "Devolver al bot".' };
    c.estado = 'ficha'; c.ia_turnos = 0;
    paso_('hub: que responda el bot ' + wa);
    fichaStep_(ctx, { tipo: 'text', texto: txtIn || '...' });
    saveChat_(ctx);
    bump_();
    return { ok: true };
  } finally {
    try { SpreadsheetApp.flush(); } catch (x) {}
    lock.releaseLock();
  }
}

/* ===================== Hub: etiquetas ===================== */

const ETIQUETAS_DEF = ['Presupuesto enviado', 'Agendado', 'Hecho', 'Perdido'];
function etiquetas_() {
  const l = String(prop_('ETIQUETAS') || '').split(',').map(function (x) { return x.trim(); }).filter(String);
  return l.length ? l : ETIQUETAS_DEF;
}
function hubEtiquetas() { assertOwner_(); return etiquetas_(); }
/** Pone (o saca, con '') la etiqueta del chat. Una sola celda y sin el candado general: no espera al bot. */
function hubSetEtiqueta(wa, etiqueta) {
  assertOwner_();
  etiqueta = String(etiqueta || '').trim();
  if (etiqueta && etiquetas_().indexOf(etiqueta) < 0) return { ok: false, error: 'Etiqueta desconocida: ' + etiqueta };
  const f = chatRow_(wa);
  if (!f) return { ok: false, error: 'No encontré el chat.' };
  const col = H_CHAT.length;
  if (f.sh.getMaxColumns() < col) f.sh.insertColumnsAfter(f.sh.getMaxColumns(), col - f.sh.getMaxColumns());
  if (!String(f.sh.getRange(1, col).getValue() || '')) f.sh.getRange(1, col).setValue('etiqueta').setFontWeight('bold');
  f.sh.getRange(f.row, col).setValue(etiqueta);
  bump_();
  return { ok: true, etiqueta: etiqueta };
}

/* ===================== Hub: chats fijados ===================== */
// Los fijados van arriba de la lista del hub. Se guardan en la propiedad FIJADOS (no en la hoja Chats: así el bot, que reescribe
// la fila del chat con cada mensaje, nunca pisa un fijado que pusiste mientras tanto).
const MAX_FIJADOS = 30;
function fijados_() {
  try { const l = JSON.parse(prop_('FIJADOS') || '[]'); return Array.isArray(l) ? l.map(String) : []; } catch (e) { return []; }
}

/** Hub: fija o desfija un chat. Devuelve la lista nueva. */
function hubFijar(wa, fijar) {
  assertOwner_();
  wa = String(wa || '').replace(/\D/g, '');
  if (!wa) return { ok: false, error: 'Chat inválido.' };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, error: 'El bot está ocupado: probá de nuevo en unos segundos.' };
  try {
    let l = fijados_().filter(function (x) { return x !== wa; });
    if (fijar) {
      if (l.length >= MAX_FIJADOS) return { ok: false, error: 'Ya tenés ' + MAX_FIJADOS + ' chats fijados: desfijá alguno primero.' };
      l.unshift(wa); // el último que fijaste queda primero
    }
    PropertiesService.getScriptProperties().setProperty('FIJADOS', JSON.stringify(l));
    bump_();
    return { ok: true, fijados: l };
  } finally { lock.releaseLock(); }
}

/* ===================== Hub: mensajes anteriores ===================== */

/** "Cargar mensajes anteriores": los de este chat antes de la fila antesDe. Busca hacia atrás de a bloques (hasta 5) hasta encontrar alguno.
 *  Devuelve { msgs, desde }: desde = la primera fila leída (2 = no hay más). */
function hubMessagesAntes(wa, antesDe) {
  assertOwner_();
  wa = String(wa);
  const sh = sheet_('Mensajes');
  let hasta = Math.min(Number(antesDe) || 2, sh.getLastRow() + 1) - 1, vueltas = 0;
  const msgs = [];
  while (hasta >= 2 && !msgs.length && vueltas < 5) {
    const from = Math.max(2, hasta - MAX_FILAS_LECTURA + 1);
    sh.getRange(from, 1, hasta - from + 1, 9).getValues().forEach(function (r) {
      if (String(r[1]) === wa) msgs.push({ ts: Number(r[0]), dir: r[2], autor: r[3], tipo: r[4], texto: textoCelda_(r[5]), id: String(r[6]), estado: String(r[7]), media_id: String(r[8]) });
    });
    hasta = from - 1; vueltas++;
  }
  return { msgs: msgs, desde: hasta + 1 };
}

/* ===================== Hub: números del mes ===================== */

/**
 * Botón 📊 del hub: mensajes que salieron (hoy y en el mes) contra los gratis, proyección en dólares, gasto de la IA, y cómo vienen las consultas.
 * Lee solo las filas del mes (desde abajo) y la hoja Chats. No guarda nada.
 */
function hubMetricas() {
  assertOwner_();
  const ahora = new Date();
  const ini = new Date(Utilities.formatDate(ahora, TZ, "yyyy-MM-01'T'00:00:00") + '-03:00').getTime();
  const hoy0 = new Date(Utilities.formatDate(ahora, TZ, "yyyy-MM-dd'T'00:00:00") + '-03:00').getTime();
  const sh = sheet_('Mensajes'), last = sh.getLastRow();
  let outMes = 0, outHoy = 0, outBot = 0, inMes = 0;
  const clientes = {}, nuevos = {};
  for (let hasta = last; hasta >= 2;) {
    const from = Math.max(2, hasta - 1999);
    const v = sh.getRange(from, 1, hasta - from + 1, 8).getValues();
    let viejo = false;
    for (let i = v.length - 1; i >= 0; i--) {
      const r = v[i], ts = Number(r[0]) || 0;
      if (ts < ini) { viejo = true; continue; }
      if (r[2] === 'out') {
        if (String(r[4]) === 'cola' || String(r[7]) === 'failed') continue;
        outMes++; if (ts >= hoy0) outHoy++; if (r[3] === 'bot') outBot++;
      } else { inMes++; clientes[String(r[1])] = 1; }
    }
    if (viejo) break; // lo de antes de este bloque ya es del mes pasado
    hasta = from - 1;
  }
  const dia = Number(Utilities.formatDate(ahora, TZ, 'd'));
  const diasMes = new Date(Number(Utilities.formatDate(ahora, TZ, 'yyyy')), Number(Utilities.formatDate(ahora, TZ, 'M')), 0).getDate();
  const gratis = Number(prop_('MSG_GRATIS') || 1000), costo = Number(prop_('MSG_COSTO_USD') || 0.026);
  const proy = Math.round(outMes / Math.max(1, dia) * diasMes);
  // Consultas: fichas que te llegaron (historial), chats con precio enviado, y etiquetas
  const shC = sheet_('Chats'), n = shC.getLastRow();
  let fichas = 0, precios = 0, charlasNuevas = 0;
  const etiq = {};
  if (n >= 2) shC.getRange(2, 1, n - 1, H_CHAT.length).getValues().forEach(function (v) {
    const c = {}; H_CHAT.forEach(function (k, j) { c[k] = v[j]; });
    historialDe_(c).forEach(function (x) { if (Number(x.ts) >= ini) fichas++; });
    const z = cotizDe_(c); if (z.monto && !z.sombra && Number(z.ts) >= ini) precios++;
    if (Number(c.sesion_ts) >= ini) charlasNuevas++;
    const e = String(c.etiqueta || '').trim(); if (e && Number(c.ultimo_ts) >= ini) etiq[e] = (etiq[e] || 0) + 1;
  });
  return {
    ok: true, mes: Utilities.formatDate(ahora, TZ, 'MM/yyyy'), dia: dia, diasMes: diasMes,
    outHoy: outHoy, outMes: outMes, outBot: outBot, gratis: gratis, proy: proy,
    usdMes: Math.max(0, outMes - gratis) * costo, usdProy: Math.max(0, proy - gratis) * costo,
    clientes: Object.keys(clientes).length, inMes: inMes, charlasNuevas: charlasNuevas, fichas: fichas, precios: precios,
    iaUsd: gastoMes_(), iaTope: topeMes_(), etiquetas: etiquetas_().map(function (e) { return { e: e, n: etiq[e] || 0 }; })
  };
}
