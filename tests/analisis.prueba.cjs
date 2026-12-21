// Análisis de chats con IA (3.29), con la IA simulada. Datos inventados.
const { crear, prueba } = require('./bot.cjs');
const p = prueba('análisis');
const HORA = 3600000;
const ARCH = ['Código.js', 'Analisis.js'];

(function () {
  const b = crear({ props: { ESPERA_SEG: '0' }, archivos: ARCH, textos: { focos_no: 'Genial, cualquier cosa estoy a disposición.' } }); // martes 10/03, 10:00
  // Chat 1: tiene un error (la IA del bot le manda un precio a quien dijo que lo iba a pensar... acá lo simulamos con una respuesta fuera de lugar)
  b.ia.push({ respuesta: 'La visita para cambio de focos cuesta $25.000.', listo: false, derivar: false });
  b.entra('5492915550021', { texto: 'hola, una consulta por los focos', nombre: 'Elsa Prueba' });
  b.entra('5492915550021', { texto: 'gracias', nombre: 'Elsa Prueba' });
  // Chat 2: sale bien y termina con un gracias que se contesta con reacción
  b.entra('5492915550022', { texto: 'hola', nombre: 'Fede Prueba' });
  b.entra('5492915550022', { btn: 'otra', titulo: 'Otra consulta' });
  // Chat 3: lo atiende Nico desde antes, el bot no escribe: no se analiza
  b.ctx.__f = [b.ahora(), '5492915550023', 'in', 'cliente', 'text', 'hola nico, soy Gabi', 'wamid.X1', '', '', '', ''];
  b.R('sheet_("Mensajes").appendRow(__f)');
  b.avanzar(24 * HORA); b.ejecucion();
  const pedidosAntes = b.iaPedidos.length;
  b.ia.push({ resumen: 'Consultó por focos y agradeció.', veredicto: 'con_observaciones', hallazgos: [
    { tipo: 'mensaje_de_mas', gravedad: 'media', hora: '10:00', cita: 'La visita para cambio de focos cuesta $25.000', que_paso: 'Le mandó el precio sin que lo pida \u2014 y preguntó dos cosas.', arreglo: 'Preguntar primero qué necesita.' }] });
  b.ia.push({ resumen: 'Saludó y eligió una opción del menú.', veredicto: 'sin_problemas', hallazgos: [] });
  const r = b.R('analisisChats()');
  p.si(/Listo: 2 chats/.test(r), 'analiza los dos chats donde escribió el bot: ' + r);
  const filas = b.hoja('Analisis_chats');
  p.eq(filas.map(function (f) { return [f['cliente'], f['veredicto'], f['tipo']]; }), [['Elsa Prueba', 'con_observaciones', 'mensaje_de_mas'], ['Fede Prueba', 'sin_problemas', '(sin problemas)']], 'una fila por hallazgo y una por chat sin problemas');
  p.si(filas[0]['qué pasó'].indexOf('\u2014') < 0, 'la raya larga que escriba la IA se saca');
  const enviado = JSON.stringify(b.iaPedidos.slice(pedidosAntes));
  p.si(enviado.indexOf('Elsa Prueba') < 0 && enviado.indexOf('5492915550021') < 0, 'a la IA no le van el nombre ni el teléfono');
  p.si(/10:00 CLIENTE: hola, una consulta por los focos/.test(b.iaPedidos[pedidosAntes].messages[0].content) && /10:00 BOT: La visita/.test(b.iaPedidos[pedidosAntes].messages[0].content), 'el chat le llega con hora y quién habla');
  p.si(/el bot reaccionó con 👍/.test(b.iaPedidos[pedidosAntes].messages[0].content), 'la reacción al "gracias" se ve en el chat, para que no lo marque como sin respuesta');
  p.eq(b.iaPedidos[pedidosAntes].model, 'claude-sonnet-5-5', 'por defecto, Sonnet');
  p.si(/red cortesia/.test(filas[0]['qué registró el bot']), 'cada hallazgo trae lo que el bot registró cerca de esa hora: ' + filas[0]['qué registró el bot']);
  const res = b.hoja('Analisis_resumen');
  p.eq([res.length, res[0]['chats analizados'], res[0]['sin problemas'], res[0]['con observaciones'], res[0]['hallazgos'], res[0]['por tipo']], [1, 2, 1, 1, 1, 'mensaje_de_mas: 1'], 'el resumen del día');
  p.eq([b.R('gastoMes_()') < 0.01, Number(b.props.IA_GASTO_EXTRA_202603) > 0], [true, true], 'el gasto del análisis va aparte y no suma al tope del mes');
  p.eq(b.mails.length, 0, 'sin ANALISIS_MAIL no manda mail');
  // Volver a correr el mismo día reemplaza sus filas
  b.ia.push({ resumen: 'x', veredicto: 'sin_problemas', hallazgos: [] }, { resumen: 'y', veredicto: 'sin_problemas', hallazgos: [] });
  b.R('analisisChats()');
  p.eq(b.hoja('Analisis_chats').length, 2, 'correrlo de nuevo reemplaza las filas de ese día');
})();

// Se queda sin tiempo: deja un disparador y sigue donde quedó
(function () {
  const b = crear({ props: { ESPERA_SEG: '0', ANALISIS_MAIL: 'si' }, archivos: ARCH });
  ['5492915550031', '5492915550032', '5492915550033'].forEach(function (w) { b.entra(w, 'hola'); });
  b.avanzar(24 * HORA); b.ejecucion();
  const sin = { resumen: 'Saludó.', veredicto: 'sin_problemas', hallazgos: [] };
  b.ia.push(sin, sin, { resumen: 'Saludó y el bot repitió el menú.', veredicto: 'grave', hallazgos: [{ tipo: 'bucle', gravedad: 'grave', hora: '10:00', cita: 'menu', que_paso: 'Repitió.', arreglo: 'No repetir.' }] });
  const fetch = b.ctx.UrlFetchApp.fetch;
  b.ctx.UrlFetchApp.fetch = function (u, o) { if (/anthropic/.test(u)) b.avanzar(150000); return fetch(u, o); }; // cada llamada "tarda" 2 minutos y medio
  const r1 = b.R('analisisChats()');
  p.si(/sigue solo/.test(r1) && b.disparadores.length === 1 && b.hoja('Analisis_chats').length === 2, 'a los 4 minutos corta, deja el disparador y guarda lo hecho: ' + r1);
  b.ejecucion();
  const r2 = b.R('analisisChatsLote()');
  p.si(/Listo/.test(r2) && b.disparadores.length === 0 && b.hoja('Analisis_chats').length === 3, 'el lote siguiente termina y saca el disparador: ' + r2);
  p.eq(b.props.AN_ESTADO, undefined, 'no queda estado pendiente');
  p.si(b.mails.length === 1 && /análisis de chats/.test(b.mails[0].asunto) && /GRAVE · bucle/.test(b.mails[0].cuerpo), 'con ANALISIS_MAIL = si manda el resumen con los hallazgos graves');
})();

// La IA no contesta: queda anotado, sin mail de "la IA falló"
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' }, archivos: ARCH });
  b.entra('5492915550041', 'hola');
  b.avanzar(24 * HORA); b.ejecucion();
  b.R('analisisChats()');
  p.eq([b.hoja('Analisis_chats')[0]['veredicto'], b.mails.length], ['sin respuesta de la IA', 0], 'sin respuesta de la IA: una fila que lo dice y ninguna alerta');
})();

// El análisis diario: solo con ANALISIS_DIARIO = si, una vez por día, y solo deja el disparador
(function () {
  const b = crear({ props: { ESPERA_SEG: '0', ANALISIS_DIARIO: 'si' }, archivos: ARCH });
  b.R('recordatorios()');
  p.eq([b.disparadores.length, JSON.parse(b.props.AN_ESTADO).fechas], [1, ['2026-03-09']], 'a la mañana deja el disparador con el día de ayer');
  b.ejecucion(); b.R('recordatorios()');
  p.eq(b.disparadores.length, 1, 'no lo vuelve a arrancar en el mismo día');
  const c = crear({ props: { ESPERA_SEG: '0' }, archivos: ARCH });
  c.R('recordatorios()');
  p.eq(c.disparadores.length, 0, 'apagado por defecto');
})();

p.fin();
