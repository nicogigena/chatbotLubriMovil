// Consultas a medias (3.28): un mail por día con los chats que quedaron en la ficha sin llegar a Nico. Datos inventados.
const { crear, prueba } = require('./bot.cjs');
const p = prueba('a medias');
const HORA = 3600000;

(function () {
  const b = crear({ props: { ESPERA_SEG: '0', HUB_URL: 'https://example.com/hub' } }); // martes 10:00
  const sig = { respuesta: 'Bárbaro. ¿De qué zona sos?', listo: false, derivar: false, modelo: 'Corsa', anio: '2010', servicio: 'service' };
  b.ia.push(sig, sig);
  b.entra('5492915550011', { texto: 'tengo un corsa 2010, cuanto sale el service', nombre: 'Ana Prueba' });   // queda en la ficha con datos
  b.ia.push({ respuesta: 'Hola! ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  b.entra('5492915550012', { texto: 'hola, hacen frenos?', nombre: 'Beto Prueba' });                           // queda en la ficha sin datos
  b.ia.push({ respuesta: 'Listo, ya tengo todo. Nico te escribe.', listo: false, derivar: false });
  b.entra('5492915550013', { texto: 'quiero que me llamen', nombre: 'Caro Prueba' });                          // pasa a Nico: no va en la lista
  b.entra('5492915550014', { texto: 'hola', nombre: 'Dani Prueba' });                                          // solo saludó: quedó en el menú
  b.mails.length = 0;
  const antes = b.enviados.length;
  b.avanzar(5 * HORA); b.ejecucion(); b.R('recordatorios()');
  p.eq(b.mails.filter(function (m) { return /a medias/.test(m.asunto); }).length, 0, 'a las 15 h todavía no sale');
  b.avanzar(5 * HORA + 60000); b.ejecucion(); b.R('recordatorios()');
  const m = b.mails.filter(function (x) { return /a medias/.test(x.asunto); });
  p.eq(m.length, 1, 'a las 20 h sale un mail');
  p.si(/2 consultas quedaron a medias hoy/.test(m[0].asunto), 'el asunto dice cuántas: ' + m[0].asunto);
  p.si(m[0].cuerpo.indexOf('Ana Prueba') < m[0].cuerpo.indexOf('Beto Prueba') && m[0].cuerpo.indexOf('Ana Prueba') > 0, 'primero la que pasó datos');
  p.si(/Corsa/.test(m[0].cuerpo) && /todavía no pasó datos/.test(m[0].cuerpo), 'dice qué pasó cada uno');
  p.si(!/Caro Prueba|Dani Prueba/.test(m[0].cuerpo), 'no figuran la que ya pasó a Nico ni el que solo saludó');
  p.si(/example\.com\/hub\?chat=5492915550011/.test(m[0].cuerpo), 'con el link al chat en el hub');
  p.eq(b.enviados.length, antes, 'no manda nada por WhatsApp');
  b.avanzar(HORA); b.ejecucion(); b.R('recordatorios()');
  p.eq(b.mails.filter(function (x) { return /a medias/.test(x.asunto); }).length, 1, 'a la hora siguiente no se repite');
  p.eq(b.R('consultasAMedias()').length, 2, 'a mano sale igual aunque ya haya salido');
})();

(function () {
  const b = crear({ props: { ESPERA_SEG: '0', A_MEDIAS: 'no' } });
  b.ia.push({ respuesta: 'Hola! ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  b.entra('5492915550015', 'hola, hacen frenos?');
  b.avanzar(10 * HORA + 60000); b.ejecucion(); b.R('recordatorios()');
  p.eq(b.mails.length, 0, 'con A_MEDIAS = no, nada');
  const c = crear({ props: { ESPERA_SEG: '0' } });
  c.avanzar(10 * HORA + 60000); c.ejecucion(); c.R('recordatorios()');
  p.eq(c.mails.length, 0, 'sin consultas a medias no sale ningún mail');
})();

p.fin();
