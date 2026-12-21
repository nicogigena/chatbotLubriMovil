// Lo que el hub le pide al servidor (3.30): fotos y archivos, y el aviso de "no pude marcar leído". Datos inventados.
const { crear, prueba } = require('./bot.cjs');
const p = prueba('hub servidor');
const W = '5492915550061';
const b64 = function (bytes) { return Buffer.from(bytes).toString('base64'); };
const JPG = b64([0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3]), PNG = b64([0x89, 0x50, 0x4E, 0x47, 1, 2, 3]), PDF = b64(Buffer.from('%PDF-1.4 x')), XLSX = b64(Buffer.from('PK\u0003\u0004 x'));

(function () {
  const b = crear({ props: { ESPERA_SEG: '0', ADJ_GUARDAR: 'no' } });
  b.ia.push({ respuesta: 'Dale. ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  b.entra(W, 'necesito cambiar las pastillas');
  b.salio();
  let r = b.F('hubSendArchivo', W, JPG, 'pastillas.jpg', 'image/jpeg', 'Así estaban');
  p.eq([r.ok, b.enviados[b.enviados.length - 1].type, b.enviados[b.enviados.length - 1].image], [true, 'image', { id: 'media-subida-1', caption: 'Así estaban' }], 'una foto JPG sale como imagen, con el texto de pie');
  const fila = b.hoja('Mensajes').pop();
  p.eq([fila.dir, fila.autor, fila.tipo, fila.media_id, /^📷 Foto\nAsí estaban$/.test(fila.texto)], ['out', 'nico', 'image', 'media-subida-1', true], 'queda en Mensajes como tuya, con su media_id para verla en el hub');
  p.eq(b.chat(W).estado, 'humano', 'al mandarle algo, el chat queda con vos');
  r = b.F('hubSendArchivo', W, PNG, 'foto.png', 'image/png', '');
  p.eq([r.ok, b.enviados[b.enviados.length - 1].image], [true, { id: 'media-subida-2' }], 'PNG sin texto: sin pie');
  r = b.F('hubSendArchivo', W, PDF, 'presupuesto.pdf', 'application/pdf', 'El presupuesto');
  p.eq([r.ok, b.enviados[b.enviados.length - 1].document], [true, { id: 'media-subida-3', filename: 'presupuesto.pdf', caption: 'El presupuesto' }], 'un PDF sale como documento');
  r = b.F('hubSendArchivo', W, XLSX, 'lista de precios.xlsx', '', '');
  p.eq([r.ok, b.enviados[b.enviados.length - 1].type], [true, 'document'], 'un Excel también, por la extensión');
  const antes = b.enviados.length;
  p.eq([b.F('hubSendArchivo', W, PNG, 'trucha.jpg', 'image/jpeg', '').ok, b.F('hubSendArchivo', W, JPG, 'programa.exe', 'application/octet-stream', '').ok, b.F('hubSendArchivo', W, JPG, 'falso.pdf', 'application/pdf', '').ok, b.F('hubSendArchivo', W, '', 'vacio.pdf', 'application/pdf', '').ok],
    [false, false, false, false], 'se rechaza lo que no es lo que dice ser, otros tipos y lo vacío');
  p.eq(b.enviados.length, antes, 'y no sale nada por WhatsApp');
  b.avanzar(25 * 3600000);
  r = b.F('hubSendArchivo', W, JPG, 'tarde.jpg', 'image/jpeg', '');
  p.si(!r.ok && /24 h/.test(r.error), 'con la ventana de 24 h cerrada no sale: ' + r.error);
  p.eq(b.F('hubSendPdf', W, PDF, 'viejo.pdf', '').ok, false, 'hubSendPdf sigue existiendo para un hub más viejo (acá no sale por la ventana)');
})();

(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  b.entra(W, 'hola');
  p.eq(b.chat(W).no_leidos, 1, 'el chat queda con un mensaje sin leer');
  b.candadoOcupado = true;
  p.eq([b.F('hubMessages', W).reintentar, b.chat(W).no_leidos], [true, 1], 'con el candado ocupado no se pudo marcar: el servidor le avisa al hub que reintente');
  b.candadoOcupado = false;
  p.eq([b.F('hubMessages', W).reintentar, b.chat(W).no_leidos], [false, 0], 'con el candado libre queda leído');
  p.eq(b.F('hubMessages', W).reintentar, false, 'y sin nada que marcar no pide reintentos');
})();

(function () { // el hub solo para el dueño
  const b = crear();
  b.usuario = 'otro@example.com';
  let tiro = false; try { b.F('hubSendArchivo', W, JPG, 'a.jpg', 'image/jpeg', ''); } catch (e) { tiro = true; }
  p.si(tiro, 'otra cuenta no puede mandar archivos');
})();

p.fin();
