/**
 * Análisis de chats con IA (3.29, traído del bot de AdriAngel).
 *
 * Le manda a Sonnet cada chat entero de un día (lo que dijo el cliente, el bot y Nico, en orden y con la hora) y anota los errores del BOT que encuentra,
 * cada uno con la hora y la cita textual, para poder verificarlo en 10 segundos. Es lo único que ve lo que los contadores no ven: una respuesta
 * que no venía al caso, un mensaje de más, un cliente interesado que quedó sin seguimiento.
 *
 *   analisisChats         arranca de cero con los días de ANALISIS_FECHAS (yyyy-MM-dd separados por coma; vacío = ayer) y sigue sola en lotes de 4 minutos
 *   analisisChatsLote     continúa lo pendiente (la relanza un disparador; no hace falta tocarla)
 *   analisisChatsFrenar   corta el análisis y saca el disparador
 *   analisisChatsResumen  rearma la hoja Analisis_resumen con lo que haya
 *
 * Resultado: hoja Analisis_chats (una fila por hallazgo, o una sola con "(sin problemas)") y Analisis_resumen (una fila por día).
 * Al cliente no se le manda nada y no se escribe en Chats ni en Mensajes. A la IA no le van el nombre ni el teléfono (sí lo que se diga en la charla).
 * Cada hallazgo trae "qué registró el bot": las filas de las hojas Redes y Errores de ese chat a 3 minutos de la hora.
 * Modelo: MODELO_ANALISIS (haiku | sonnet | opus; por defecto sonnet). El gasto queda en la hoja IA con wa_id "analisis" y no cuenta para el tope del mes.
 * Con ANALISIS_DIARIO = si corre sola cada mañana con los chats de ayer; con ANALISIS_MAIL = si te manda el resumen por mail al terminar.
 */
const AN_HOJA = 'Analisis_chats', AN_RESUMEN = 'Analisis_resumen';
const AN_HEADERS = ['fecha', 'hora del chat', 'cliente', 'teléfono', 'veredicto', 'tipo', 'gravedad', 'hora', 'cita', 'qué pasó', 'cómo arreglarlo', 'de qué trataba el chat', 'mensajes del bot', 'modelo', 'US$', 'qué registró el bot'];
const AN_RES_HEADERS = ['fecha', 'chats analizados', 'sin problemas', 'con observaciones', 'graves', 'sin respuesta de la IA', 'hallazgos', 'por tipo', 'mensajes del bot', 'US$ del análisis'];
const AN_MIN_POR_LOTE = 4;   // minutos de trabajo por ejecución (el tope de Apps Script es 6)
const AN_MAX_MSGS = 80;      // mensajes por chat que le llegan a la IA (los últimos del día)
const AN_MAX_TEXTO = 450;    // letras por mensaje
const AN_MAX_SALIDA = 5000;  // tope de salida de cada llamada: con menos, un informe de 6 hallazgos largos puede llegar cortado
const AN_VENTANA_MIN = 3;    // minutos antes y después de la hora del hallazgo en que se buscan registros de Redes y Errores
const AN_TIPOS = ['repregunta', 'ignora_respuesta', 'contradiccion', 'pedido_sin_atender', 'cliente_sin_seguimiento', 'derivacion_omitida', 'mensaje_de_mas', 'mensaje_confuso', 'tono', 'dato_inventado', 'bucle', 'otro'];

const AN_SISTEMA =
  'Sos un auditor de calidad del bot de WhatsApp de LubriMóvil Bahía, el service mecánico a domicilio de Nico en Bahía Blanca. Los clientes escriben como pueden: audios (se ven como 🎤), fotos (📷), mensajes cortados en varias partes. ' +
  'El bot es el asistente: junta los datos del auto (modelo, año, motor, qué trabajo necesita y la zona), manda el precio del service cuando el auto está en su tabla, tiene mensajes armados para cambio de focos y para la inspección pre-VTV, y le pasa el chat a Nico, que es quien presupuesta y hace el trabajo. ' +
  'Cada mensaje que manda el bot se cobra, así que un mensaje que no aporta nada también es un error.\n\n' +
  'Vas a leer UN chat de UN día, en orden, con la hora de cada mensaje. Tu trabajo es encontrar errores del BOT (no del cliente ni de Nico) que Nico querría corregir. Buscá solo estos tipos:\n' +
  '- repregunta: el bot pregunta algo que el cliente ya contestó en este chat.\n' +
  '- ignora_respuesta: el cliente contestó o pidió algo y el bot siguió como si no lo hubiera dicho, o lo entendió mal (por ejemplo, dijo "por ahora no" y el bot le mandó un precio).\n' +
  '- contradiccion: el bot se contradice o da dos datos distintos.\n' +
  '- pedido_sin_atender: el cliente pidió algo concreto y el chat termina sin que el bot lo atienda ni se lo pase a Nico.\n' +
  '- cliente_sin_seguimiento: un cliente con interés claro (pasó datos del auto, pidió precio o turno) quedó colgado: el bot se despidió, dejó de preguntar o le prometió que Nico le escribía y en el chat no se ve que haya pasado a Nico.\n' +
  '- derivacion_omitida: el cliente pide hablar con Nico o con una persona, se queja, o hay un tema que el bot no puede resolver, y el bot no lo pasa.\n' +
  '- mensaje_de_mas: un mensaje del bot que no hacía falta: repite lo que ya dijo, se despide dos veces, contesta con texto un "gracias" u "ok", manda un recordatorio a quien ya había dicho que no, o manda el menú cuando no venía al caso.\n' +
  '- mensaje_confuso: un mensaje del bot difícil de entender: dos preguntas mezcladas, frases cortadas, una respuesta que no tiene que ver con lo que se preguntó.\n' +
  '- tono: respuesta fría o que suena a robot, que trata de usted, o donde el bot habla como si hiciera el trabajo él ("hacemos", "lo hago", "tomo el trabajo"): el trabajo lo hace Nico.\n' +
  '- dato_inventado: el bot afirma algo que nadie dijo (un precio, una fecha, un horario, un dato del auto).\n' +
  '- bucle: el bot repite la misma pregunta tres veces o más.\n' +
  '- otro: un error claro que no entra en los anteriores.\n\n' +
  'REGLAS:\n' +
  '1. Solo contá lo que está en el chat. Si no tenés la evidencia en estos mensajes, no lo marques.\n' +
  '2. Cada hallazgo lleva la HORA y la CITA TEXTUAL (copiada tal cual, hasta unas 200 letras) del mensaje del bot que falló. Si es una repregunta, citá también lo que el cliente había dicho antes.\n' +
  '3. No son errores: que el bot pida el modelo, el año, el motor, el trabajo y la zona (es su tarea); que no dé precios de trabajos que no están en su tabla y diga que el presupuesto lo pasa Nico; los botones "Solo buscaba info" y "Hablar con Nico"; que conteste un "gracias" con una reacción (se ve como "el bot reaccionó"), que es lo correcto; que el bot no conteste cuando el chat lo atiende Nico (las líneas NICO); los errores de tipeo o las confusiones del propio cliente.\n' +
  '4. Gravedad: grave = se perdió o se pudo perder un cliente, se le dio un dato falso o se enojó; media = lo hizo repetir o dudar, o un mensaje de más que confunde; leve = molestia chica.\n' +
  '5. Si el chat salió bien, devolvé la lista de hallazgos vacía y veredicto "sin_problemas". No inventes errores para llenar. Es normal que muchos chats no tengan ninguno.\n' +
  '6. "cómo arreglarlo" es una frase corta y concreta sobre qué debería hacer el bot.\n' +
  '7. Escribí en español rioplatense y no uses la raya larga; usá comas o puntos.\n' +
  '8. El chat puede venir cortado al principio (se ve solo el día pedido). No marques como error algo que se explique por lo que no ves.\n' +
  '9. dato_inventado es solo cuando el bot afirma algo que el chat contradice o que nadie pudo haber dicho. Un precio del service o el texto de un mensaje armado salen del sistema, que vos no ves: no los marques.\n' +
  '10. pedido_sin_atender y cliente_sin_seguimiento: si el último mensaje del cliente quedó sin respuesta, marcalo, pero escribí en que_paso que puede haber estado en manos de Nico y que conviene revisar si le contestó.\n' +
  '11. Tu resumen y tus hallazgos tienen que coincidir: si el resumen cuenta una falla del bot, tiene que estar en hallazgos.\n' +
  '12. Máximo 6 hallazgos, los más importantes. que_paso y arreglo, de una frase cada uno.\n\n' +
  'Contestá siempre llamando a la herramienta informe_chat.';

const AN_HERRAMIENTA = {
  name: 'informe_chat',
  description: 'Informe de errores del bot en un chat.',
  input_schema: {
    type: 'object',
    properties: {
      resumen: { type: 'string', description: 'Una frase: qué quería el cliente y cómo terminó el chat.' },
      veredicto: { type: 'string', enum: ['sin_problemas', 'con_observaciones', 'grave'], description: 'grave = algún hallazgo grave; sin_problemas = ningún hallazgo.' },
      hallazgos: {
        type: 'array', maxItems: 6,
        items: {
          type: 'object',
          properties: {
            tipo: { type: 'string', enum: AN_TIPOS },
            gravedad: { type: 'string', enum: ['leve', 'media', 'grave'] },
            hora: { type: 'string', description: 'HH:mm del mensaje del bot que falló.' },
            cita: { type: 'string', description: 'Texto copiado tal cual del mensaje del bot (hasta 200 letras).' },
            que_paso: { type: 'string', description: 'Qué estuvo mal, en una o dos frases.' },
            arreglo: { type: 'string', description: 'Qué debería hacer el bot, en una frase.' }
          },
          required: ['tipo', 'gravedad', 'hora', 'cita', 'que_paso', 'arreglo']
        }
      }
    },
    required: ['resumen', 'veredicto', 'hallazgos']
  }
};

function anHora_(ts) { return Utilities.formatDate(new Date(Number(ts)), TZ, 'HH:mm'); }
function anDia_(fecha) { const d = new Date(fecha + 'T00:00:00-03:00').getTime(); return { desde: d, hasta: d + 86400000 }; }
function anModelo_() { return IA_MODELOS[String(prop_('MODELO_ANALISIS') || 'sonnet').toLowerCase().trim()] || IA_MODELOS.sonnet; }

/** Los días a analizar: ANALISIS_FECHAS (yyyy-MM-dd separados por coma) o, si está vacía, ayer. */
function anFechas_() {
  const l = String(prop_('ANALISIS_FECHAS') || '').split(/[,;\s]+/).filter(function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x); });
  return l.length ? l : [Utilities.formatDate(new Date(Date.now() - 86400000), TZ, 'yyyy-MM-dd')];
}

/** Filas de una hoja (ts o fecha en la primera columna) entre dos horas, leídas de atrás para adelante en bloques: no hace falta leer la hoja entera. */
function anLeer_(hoja, columnas, desde, hasta) {
  const ss = ss_(), sh = ss.getSheetByName(hoja), out = [];
  if (!sh) return out;
  const ms = function (v) { return v instanceof Date ? v.getTime() : (Number(v) || 0); };
  for (let h = sh.getLastRow(); h >= 2;) {
    const from = Math.max(2, h - 1999);
    const v = sh.getRange(from, 1, h - from + 1, columnas).getValues();
    let viejo = false;
    for (let i = v.length - 1; i >= 0; i--) { const ts = ms(v[i][0]); if (!ts) continue; if (ts < desde) { viejo = true; continue; } if (ts < hasta) out.push(v[i]); }
    if (viejo) break; // lo de antes de este bloque es todavía más viejo
    h = from - 1;
  }
  return out.reverse().sort(function (a, b) { return ms(a[0]) - ms(b[0]); }); // se leyó de atrás para adelante: se da vuelta, y a igual hora queda el orden de la hoja
}

/** Los chats de un día donde el bot escribió algo: [{ wa, filas }], en el orden en que empezaron. Los que atendió solo Nico no se analizan. */
function anChatsDelDia_(fecha) {
  const d = anDia_(fecha), por = {}, orden = [];
  anLeer_('Mensajes', 9, d.desde, d.hasta).forEach(function (r) {
    if (String(r[4]) === 'cola') return; // mensajes tuyos guardados para después del aviso: el cliente todavía no los vio
    const wa = String(r[1]);
    if (!por[wa]) { por[wa] = []; orden.push(wa); }
    por[wa].push(r);
  });
  return orden.map(function (wa) { return { wa: wa, filas: por[wa] }; })
    .filter(function (c) { return c.filas.some(function (r) { return r[2] === 'out' && r[3] === 'bot'; }); });
}

/** Una línea del chat como la lee la IA: "10:32 CLIENTE: ...". Las reacciones del bot se ven en el mensaje al que reaccionó. */
function anLinea_(r) {
  const quien = r[2] === 'in' ? 'CLIENTE' : (r[3] === 'bot' ? 'BOT' : 'NICO');
  let t = short_(textoCelda_(r[5]) || '[' + r[4] + ']', AN_MAX_TEXTO);
  const est = String(r[7] || '');
  if (r[2] === 'in' && ['interactive', 'button'].indexOf(String(r[4])) >= 0) t = '(tocó el botón) ' + t;
  if (r[2] === 'in' && /^reac:/.test(est) && est.length > 5) t += ' (el bot reaccionó con ' + est.slice(5) + ', sin mandar texto)';
  if (r[2] === 'out' && est === 'failed') t += ' (WhatsApp no lo entregó)';
  return anHora_(r[0]) + ' ' + quien + ': ' + t;
}

/** Registros de Redes y Errores de un chat cerca de una hora ("10:32 red ahora_no · 10:33 error lock: en cola"). */
function anRegistros_(regs, wa, tsRef) {
  const v = AN_VENTANA_MIN * 60000;
  return regs.filter(function (x) { return x.wa === wa && Math.abs(x.ts - tsRef) <= v; })
    .map(function (x) { return anHora_(x.ts) + ' ' + x.txt; }).slice(0, 8).join(' · ');
}
function anRegistrosDelDia_(fecha) {
  const d = anDia_(fecha), out = [];
  const ms = function (v) { return v instanceof Date ? v.getTime() : (Number(v) || 0); };
  anLeer_('Redes', 4, d.desde, d.hasta).forEach(function (r) { out.push({ ts: ms(r[0]), wa: String(r[1]), txt: 'red ' + r[2] + (r[3] ? ' (' + short_(r[3], 80) + ')' : '') }); });
  anLeer_('Errores', 5, d.desde, d.hasta).forEach(function (r) { out.push({ ts: ms(r[0]), wa: String(r[1]), txt: 'error ' + r[2] + (r[3] ? ': ' + r[3] : '') }); });
  return out;
}
/** "10:32" de un día a milisegundos; si la IA no dio una hora válida, la de arranque del chat. */
function anTsHora_(fecha, hora, defecto) {
  const m = String(hora || '').match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return defecto;
  return new Date(fecha + 'T' + ('0' + m[1]).slice(-2) + ':' + m[2] + ':00-03:00').getTime();
}

function anHoja_(nombre, headers) {
  const ss = ss_();
  let sh = ss.getSheetByName(nombre);
  if (!sh) { sh = ss.insertSheet(nombre); sh.setFrozenRows(1); if (nombre === AN_HOJA) sh.getRange('D:D').setNumberFormat('@'); } // el teléfono, como texto
  sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
  return sh;
}
function anValido_(inf) { return !!(inf && typeof inf === 'object' && String(inf.resumen || '').trim() && Array.isArray(inf.hallazgos)); }
function anGastoExtra_() { return Number(PropertiesService.getScriptProperties().getProperty('IA_GASTO_EXTRA_' + Utilities.formatDate(new Date(), TZ, 'yyyyMM'))) || 0; }

/** Analiza un chat y devuelve las filas para la hoja. nombres: { wa: nombre } (solo para la hoja, a la IA no le va). */
function anAnalizar_(fecha, chat, nombres, regs) {
  const filas = chat.filas.slice(-AN_MAX_MSGS);
  const texto = (chat.filas.length > filas.length ? '(el chat de ese día es más largo: van los últimos ' + filas.length + ' mensajes)\n' : '') +
    'Chat del ' + fecha + ':\n' + filas.map(anLinea_).join('\n');
  const mod = anModelo_(), g0 = anGastoExtra_();
  let inf = null;
  for (let i = 0; i < 2 && !anValido_(inf); i++) inf = iaLlamar_('analisis', mod, [{ type: 'text', text: AN_SISTEMA }], [AN_HERRAMIENTA], [{ role: 'user', content: texto }], AN_MAX_SALIDA, 'analisis de chats'); // una respuesta sin resumen o sin lista no vale: se reintenta una vez
  const usd = Math.round((anGastoExtra_() - g0) * 10000) / 10000;
  const delBot = chat.filas.filter(function (r) { return r[2] === 'out' && r[3] === 'bot' && String(r[7]) !== 'failed'; }).length;
  const ini = Number(chat.filas[0][0]), base = [fecha, anHora_(ini), nombres[chat.wa] || '', chat.wa];
  const cola = function (resumen) { return [short_(resumen, 300), delBot, mod.id, usd]; };
  if (!anValido_(inf)) return [base.concat(['sin respuesta de la IA', '', '', '', '', 'La IA no devolvió el informe (mirá la hoja IA, wa_id analisis).', '']).concat(cola('')).concat([''])];
  const hs = inf.hallazgos.filter(function (h) { return h && h.tipo; }).slice(0, 6);
  const sinRaya = function (t) { return String(t || '').replace(/\u2014/g, ','); };
  if (!hs.length) return [base.concat(['sin_problemas', '(sin problemas)', '', '', '', '', '']).concat(cola(sinRaya(inf.resumen))).concat([''])];
  const grave = hs.some(function (h) { return h.gravedad === 'grave'; });
  return hs.map(function (h, i) {
    return base.concat([grave ? 'grave' : 'con_observaciones', h.tipo, h.gravedad || '', String(h.hora || ''), short_(sinRaya(h.cita), 300), short_(sinRaya(h.que_paso), 400), short_(sinRaya(h.arreglo), 300)])
      .concat(i === 0 ? cola(sinRaya(inf.resumen)) : ['', '', '', '']) // el resumen, los mensajes y el costo van una sola vez por chat, para que las sumas den bien
      .concat([anRegistros_(regs, chat.wa, anTsHora_(fecha, h.hora, ini))]);
  });
}

function analisisChatsFrenar() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'analisisChatsLote') ScriptApp.deleteTrigger(t); });
  PropertiesService.getScriptProperties().deleteProperty('AN_ESTADO');
}

/** Arranca de cero: borra de la hoja lo que hubiera de esos días y empieza el primer lote. */
function analisisChats() {
  if (!prop_('ANTHROPIC_KEY')) { Logger.log('Falta la propiedad ANTHROPIC_KEY.'); return 'Falta ANTHROPIC_KEY'; }
  anArrancar_(anFechas_());
  return analisisChatsLote();
}
function anArrancar_(fechas) {
  analisisChatsFrenar();
  const sh = anHoja_(AN_HOJA, AN_HEADERS), n = sh.getLastRow();
  if (n >= 2) { // lo que ya había de esos días se reemplaza
    const dia = function (v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v); };
    const todo = sh.getRange(2, 1, n - 1, AN_HEADERS.length).getValues();
    const quedan = todo.filter(function (r) { return fechas.indexOf(dia(r[0])) < 0; });
    if (quedan.length !== todo.length) {
      sh.getRange(2, 1, n - 1, AN_HEADERS.length).setValues(todo.map(function () { return AN_HEADERS.map(function () { return ''; }); }));
      if (quedan.length) sh.getRange(2, 1, quedan.length, AN_HEADERS.length).setValues(quedan);
    }
  }
  PropertiesService.getScriptProperties().setProperty('AN_ESTADO', JSON.stringify({ fechas: fechas, f: 0, pos: 0 }));
}

/** Un lote de 4 minutos. Si queda trabajo, deja un disparador para seguir en un minuto; si terminó, arma el resumen. */
function analisisChatsLote() {
  const sp = PropertiesService.getScriptProperties();
  let est = null;
  try { est = JSON.parse(sp.getProperty('AN_ESTADO') || 'null'); } catch (e) {}
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'analisisChatsLote') ScriptApp.deleteTrigger(t); });
  if (!est || !est.fechas) return 'No hay un análisis en curso (corré analisisChats).';
  const t0 = Date.now(), sh = anHoja_(AN_HOJA, AN_HEADERS);
  const nombres = {};
  const shC = sheet_('Chats'), nC = shC.getLastRow();
  if (nC >= 2) shC.getRange(2, 1, nC - 1, 2).getValues().forEach(function (r) { nombres[String(r[0])] = String(r[1] || ''); });
  let hechos = 0;
  while (est.f < est.fechas.length) {
    const fecha = est.fechas[est.f], chats = anChatsDelDia_(fecha), regs = anRegistrosDelDia_(fecha);
    while (est.pos < chats.length) {
      if (Date.now() - t0 > AN_MIN_POR_LOTE * 60000) { // se acabó el tiempo de este lote: sigue otro en un minuto
        sp.setProperty('AN_ESTADO', JSON.stringify(est));
        ScriptApp.newTrigger('analisisChatsLote').timeBased().after(60000).create();
        return 'Van ' + hechos + ' chats en este lote; sigue solo en un minuto.';
      }
      const filas = anAnalizar_(fecha, chats[est.pos], nombres, regs).map(function (f) { return f.map(sinFormula_); });
      sh.getRange(sh.getLastRow() + 1, 1, filas.length, AN_HEADERS.length).setValues(filas);
      est.pos++; hechos++;
      sp.setProperty('AN_ESTADO', JSON.stringify(est)); // por si la ejecución se corta: no se repite un chat ya analizado
    }
    est.f++; est.pos = 0;
  }
  sp.deleteProperty('AN_ESTADO');
  const res = analisisChatsResumen(est.fechas);
  if (/^si$/i.test(prop_('ANALISIS_MAIL')) && res.length) {
    try { MailApp.sendEmail(notifyTo_(), 'Bot LubriMóvil: análisis de chats del ' + est.fechas.join(', '), anMail_(est.fechas)); } catch (e) { console.error('mail del análisis: ' + e); }
  }
  return 'Listo: ' + hechos + ' chats en este lote. Mirá las hojas ' + AN_HOJA + ' y ' + AN_RESUMEN + '.';
}

/** Rearma Analisis_resumen para los días dados (o para todos los que haya en Analisis_chats). Una fila por día. */
function analisisChatsResumen(fechas) {
  const sh = anHoja_(AN_HOJA, AN_HEADERS), n = sh.getLastRow(), por = {};
  const dia = function (v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v); };
  if (n >= 2) sh.getRange(2, 1, n - 1, AN_HEADERS.length).getValues().forEach(function (r) {
    const f = dia(r[0]); if (!f) return;
    const d = por[f] || (por[f] = { chats: {}, tipos: {}, hallazgos: 0, msgs: 0, usd: 0 });
    const wa = String(r[3]) + ' ' + String(r[1]);
    const v = String(r[4]);
    if (!d.chats[wa] || v === 'grave') d.chats[wa] = v;
    if (r[5] && r[5] !== '(sin problemas)') { d.hallazgos++; d.tipos[r[5]] = (d.tipos[r[5]] || 0) + 1; }
    d.msgs += Number(r[12]) || 0; d.usd += Number(r[14]) || 0;
  });
  const out = Object.keys(por).sort().map(function (f) {
    const d = por[f], vs = Object.keys(d.chats).map(function (k) { return d.chats[k]; });
    const cuenta = function (x) { return vs.filter(function (v) { return v === x; }).length; };
    const tipos = Object.keys(d.tipos).sort(function (a, b) { return d.tipos[b] - d.tipos[a]; }).map(function (t) { return t + ': ' + d.tipos[t]; }).join(', ');
    return [f, vs.length, cuenta('sin_problemas'), cuenta('con_observaciones'), cuenta('grave'), cuenta('sin respuesta de la IA'), d.hallazgos, tipos, d.msgs, Math.round(d.usd * 1000) / 1000];
  });
  const rs = anHoja_(AN_RESUMEN, AN_RES_HEADERS), nr = rs.getLastRow();
  if (nr >= 2) rs.getRange(2, 1, nr - 1, AN_RES_HEADERS.length).setValues(Array.from({ length: nr - 1 }, function () { return AN_RES_HEADERS.map(function () { return ''; }); }));
  if (out.length) rs.getRange(2, 1, out.length, AN_RES_HEADERS.length).setValues(out);
  return Array.isArray(fechas) ? out.filter(function (r) { return fechas.indexOf(r[0]) >= 0; }) : out;
}

/** El mail del resumen: los números del día y los hallazgos graves y medios con su cita. Va a tu propio mail, como los demás avisos. */
function anMail_(fechas) {
  const sh = anHoja_(AN_HOJA, AN_HEADERS), n = sh.getLastRow(), lineas = [];
  const dia = function (v) { return v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v); };
  const filas = n >= 2 ? sh.getRange(2, 1, n - 1, AN_HEADERS.length).getValues().filter(function (r) { return fechas.indexOf(dia(r[0])) >= 0; }) : [];
  const chats = {}; filas.forEach(function (r) { chats[r[3] + ' ' + r[1]] = 1; });
  const hall = filas.filter(function (r) { return r[5] && r[5] !== '(sin problemas)'; });
  lineas.push(Object.keys(chats).length + ' chats analizados, ' + hall.length + ' hallazgos (' + hall.filter(function (r) { return r[6] === 'grave'; }).length + ' graves).', '');
  hall.filter(function (r) { return r[6] !== 'leve'; }).slice(0, 15).forEach(function (r) {
    lineas.push('• ' + String(r[6]).toUpperCase() + ' · ' + r[5] + ' · ' + (r[2] || '') + ' +' + r[3] + ' · ' + r[7]);
    lineas.push('  "' + r[8] + '"');
    lineas.push('  ' + r[9]);
    lineas.push('  Arreglo: ' + r[10]);
    if (r[15]) lineas.push('  El bot registró: ' + r[15]);
    lineas.push('');
  });
  lineas.push('El detalle completo está en la hoja ' + AN_HOJA + '.');
  return lineas.join('\n');
}

/** Con ANALISIS_DIARIO = si, la vuelta de cada hora (recordatorios) arranca a la mañana el análisis de ayer, una vez por día. Solo deja el disparador: el trabajo lo hace el lote. */
function anDiario_() {
  if (!/^si$/i.test(prop_('ANALISIS_DIARIO')) || !prop_('ANTHROPIC_KEY')) return false;
  const hoy = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), sp = PropertiesService.getScriptProperties();
  if (Number(Utilities.formatDate(new Date(), TZ, 'H')) < 8 || sp.getProperty('AN_DIA') === hoy) return false;
  sp.setProperty('AN_DIA', hoy);
  anArrancar_([Utilities.formatDate(new Date(Date.now() - 86400000), TZ, 'yyyy-MM-dd')]);
  ScriptApp.newTrigger('analisisChatsLote').timeBased().after(60000).create();
  return true;
}
