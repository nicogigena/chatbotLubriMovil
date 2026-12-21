// Las redes del código (3.25 y 3.26). Cada caso sale de una charla real, con datos inventados.
const { crear, prueba } = require('./bot.cjs');
const p = prueba('redes');
const W = '5492915550001';
const HORA = 3600000;

// 1) El caso que originó la 3.25: "por ahora no pero agendé" recibía el precio de los focos, después dos recordatorios y una despedida repetida
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' }, textos: { focos_no: 'Genial, cualquier cosa estoy a disposición.' } });
  b.ia.push({ respuesta: 'Dale. ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  b.entra(W, 'quiero cambiar los focos');
  p.eq(b.entra(W, 'Por ahora no pero agende'), ['Genial, cualquier cosa estoy a disposición.'], '"por ahora no": la despedida fija, sin precio');
  p.eq([b.chat(W).estado, b.iaPedidos.length], ['bot', 1], 'el chat vuelve al bot y no se llamó a la IA de nuevo');
  p.eq(b.entra(W, 'Si si'), ['(reacción 👍)'], '"si si" después de la despedida: una reacción');
  b.avanzar(23 * HORA); b.salio(); b.R('recordatorios()');
  p.eq(b.salio(), [], 'al otro día no hay recordatorio: el chat no quedó en la ficha');
  p.eq(b.redes(), ['ahora_no', 'cortesia'], 'las dos redes quedaron anotadas');
})();

// 2) Un "por ahora no" solo puede ser la respuesta a una pregunta por el auto: ahí sigue la IA
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  b.ia.push({ respuesta: 'Dale. ¿Pierde aceite el motor?', listo: false, derivar: false });
  b.entra(W, 'tengo un gol 2015 que hace ruido');
  b.ia.push({ respuesta: 'Bien. ¿De qué zona sos?', listo: false, derivar: false });
  p.eq(b.entra(W, 'Por ahora no'), ['Bien. ¿De qué zona sos?'], 'con una pregunta del bot pendiente, "por ahora no" va a la IA');
})();

// 3) El recordatorio: una sola vez por charla, y solo si el bot dejó una pregunta pendiente
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  b.ia.push({ respuesta: 'Dale. ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  b.entra(W, 'necesito un service');
  b.avanzar(23 * HORA); b.salio(); b.R('recordatorios()');
  p.eq(b.salio().length, 1, 'al otro día a las 9, con una pregunta pendiente, sale el recordatorio');
  b.ia.push({ respuesta: 'Bárbaro. ¿De qué zona sos?', listo: false, derivar: false });
  b.entra(W, 'es un corsa 2010');
  b.avanzar(23 * HORA); b.salio(); b.R('recordatorios()');
  p.eq(b.salio(), [], 'contestó y volvió a quedar a medias: no se le repite');
  const b2 = crear({ props: { ESPERA_SEG: '0' } });
  b2.ia.push({ respuesta: 'Dale, cuando quieras seguimos por acá.', listo: false, derivar: false });
  b2.entra(W, 'despues veo que hago con el auto, es un corsa');
  b2.avanzar(23 * HORA); b2.salio(); b2.R('recordatorios()');
  p.eq(b2.salio(), [], 'el bot se había despedido sin preguntar: no hay nada que recordar');
})();

// 4) La IA repite la despedida: reacción en vez de otro mensaje
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  b.ia.push({ respuesta: 'Genial, cualquier cosa estoy a disposición.', listo: false, derivar: false });
  b.entra(W, 'solo queria saber si atienden los sabados, ya vi que si');
  b.ia.push({ respuesta: 'Dale, cualquier cosa estoy a disposición.', listo: false, derivar: false });
  p.eq(b.entra(W, 'ya esta entonces'), ['(reacción 👍)'], 'la segunda despedida casi igual sale como reacción');
  p.eq([b.chat(W).estado, b.redes().indexOf('repite_ultimo') >= 0], ['bot', true], 'el chat vuelve al bot y queda anotado');
})();

// 5) Promesa sin aviso: la IA dice que Nico le escribe y no marca listo ni derivar
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  const prom = { respuesta: 'Perfecto, le paso tus datos a Nico y te escribe a la brevedad.', listo: false, derivar: false, modelo: 'Corsa', anio: '2010' };
  b.ia.push(prom, prom); // la segunda es el turno del auto (Opus), que contesta la primera vez que aparece el auto
  p.eq(b.entra(W, 'tengo un corsa 2010, necesito que alguien lo vea'), ['Perfecto, le paso tus datos a Nico y te escribe a la brevedad.'], 'sale lo que dijo la IA, un solo mensaje');
  p.eq([b.chat(W).estado, b.mails.map(function (m) { return /le escribís/.test(m.asunto); })], ['humano', [true]], 'el chat pasa a Nico y le llega el mail');
  p.eq(b.redes(), ['promesa_sin_aviso'], 'queda anotada');
  const c = crear({ props: { ESPERA_SEG: '0' } });
  c.ia.push({ respuesta: 'Pasame el modelo y el año y Nico te arma el presupuesto.', listo: false, derivar: false });
  c.entra(W, 'cuanto sale un service');
  p.eq([c.chat(W).estado, c.mails.length], ['ficha', 0], 'si todavía pide datos no es una promesa: sigue el bot');
  c.ia.push({ respuesta: 'Eso te lo confirma Nico. ¿De qué zona sos?', listo: false, derivar: false });
  c.entra(W, 'trabajan los domingos? es un gol 2012');
  p.eq([c.chat(W).estado, c.redes()], ['ficha', []], 'con una pregunta en la respuesta tampoco');
  p.eq([b.F('promesaSinCierre_', 'Genial, cualquier cosa estoy a disposición.'), b.F('promesaSinCierre_', 'Listo, ya tengo todo. Nico te va a escribir.'), b.F('promesaSinCierre_', 'Eso te lo confirma Nico.'), b.F('promesaSinCierre_', 'Nico trabaja de lunes a sábado.')],
    [false, true, true, false], 'qué frases cuentan como promesa');
  p.eq(['Nico te pasa el presupuesto cuando me digas el año.', 'Dale, en cuanto me pases la zona Nico te escribe.', 'Bárbaro, falta el motor y Nico te cotiza.', 'Mmm, no me queda claro el modelo, eso te lo confirma Nico. Contame qué trabajo necesitás hacerle.', 'No hace falta nada más, Nico te escribe en un rato.', 'Listo, le aviso a Nico.'].map(function (t) { return b.F('promesaSinCierre_', t); }),
    [false, false, false, false, true, true], 'si todavía está pidiendo un dato no es una promesa, aunque nombre a Nico');
})();

// 6) La caché del último mensaje vuelve vacía: antes la respuesta se descartaba en silencio
(function () {
  const b = crear();
  b.cacheRota = /^ult_/;
  b.ia.push({ respuesta: 'Dale. ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  p.eq(b.entra(W, 'necesito un service'), ['Dale. ¿Qué auto tenés y de qué año?'], 'con la caché vacía el cliente recibe la respuesta igual');
  p.si(b.errores().indexOf('ult_cache_vacia') >= 0, 'y queda ult_cache_vacia en Errores');
  const c = crear();
  c.ia.push({ respuesta: 'Dale. ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  c.entra(W, 'necesito un service');
  p.eq(c.errores(), [], 'con la caché sana no queda ningún registro');
})();

// 7) Stickers y mensajes que WhatsApp no le pasa al bot
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  p.si(/«menu»/.test(b.entra(W, { tipo: 'sticker' })[0] || ''), 'un sticker como primer mensaje: el menú, como siempre');
  const c = crear({ props: { ESPERA_SEG: '0' }, textos: { focos_no: 'Genial, cualquier cosa estoy a disposición.' } });
  c.ia.push({ respuesta: 'Dale. ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  c.entra(W, 'necesito un service');
  p.eq([c.entra(W, { tipo: 'sticker' }), c.iaPedidos.length], [[], 1], 'un sticker en la ficha, con una pregunta pendiente: nada, y no se llama a la IA');
  c.entra(W, { btn: 'info_no', titulo: 'Solo buscaba info' });
  p.eq(c.entra(W, { tipo: 'sticker' }), ['(reacción 👍)'], 'un sticker después de la despedida: reacción, no el menú');
  p.eq(c.entra(W, { tipo: 'unsupported', errors: [{ code: 131051, title: 'Message type unknown' }] }), [c.R('TXT.no_soportado')], 'un mensaje no soportado: se le pide que lo escriba');
  p.eq(c.entra(W, { tipo: 'unsupported' }), [], 'el segundo, dentro de las 6 h, no se contesta');
  p.eq([c.entra(W, { tipo: 'system' }), c.entra(W, { tipo: 'reaction' })], [[], []], 'los avisos de sistema de WhatsApp y las reacciones del cliente no se contestan');
  p.eq(c.redes().filter(function (x) { return x === 'sticker' || x === 'no_soportado'; }), ['sticker', 'sticker', 'no_soportado', 'no_soportado'], 'quedan anotados');
})();

// 8) "¿Estoy hablando con una máquina?"
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  b.ia.push({ respuesta: 'Dale. ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  b.entra(W, 'necesito un service');
  p.eq(b.entra(W, 'estoy hablando con una maquina?'), [b.R('TXT.soy_asistente')], 'se le dice la verdad en un solo mensaje');
  p.eq([b.chat(W).estado, b.mails.length, b.iaPedidos.length], ['humano', 1, 1], 'pasa a Nico con mail y sin llamar a la IA');
  p.eq(['sos un bot?', 'me esta contestando un robot', 'Sos una persona?', 'mi auto es una maquina', 'hablé con una persona de ustedes ayer', 'es un gol 2015'].map(function (t) { return b.R('MAQUINA_RE').test(t); }),
    [true, true, true, false, false, false], 'qué frases cuentan');
})();

// 9) podaRedes: cuenta lo que saltó y marca lo que no saltó nunca
(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  b.entra(W, 'hola');
  b.entra(W, { tipo: 'sticker' });
  const filas = b.R('podaRedes()');
  const st = filas.filter(function (f) { return f[0] === 'sticker'; })[0];
  p.eq([st[2], st[5], filas[0][2], filas[0][5]], [1, '', 0, 'No saltó en 30 días'], 'las que no saltaron van arriba; el sticker figura con 1');
  p.si(b.filas('Poda_redes').length === filas.length + 1, 'se escribe la hoja Poda_redes');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'Código.js'), 'utf8');
  const usadas = {}; (src.match(/red_\([^,]+, '([a-z_]+)'/g) || []).forEach(function (x) { usadas[x.match(/'([a-z_]+)'/)[1]] = 1; });
  p.eq(Object.keys(usadas).sort(), Object.keys(b.R('REDES')).sort(), 'cada red que el código anota está en la lista REDES, y al revés');
})();

p.fin();
