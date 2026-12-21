/**
 * Prueba del hub en un navegador de verdad, con el servidor simulado (google.script.run de mentira). Necesita Playwright, así que no corre con
 * tests/correr.cjs: node tests/hub.navegador.cjs. Datos inventados. Con una carpeta como argumento, guarda ahí capturas de pantalla.
 */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { prueba, RAIZ } = require('./bot.cjs');
const p = prueba('hub');
const capturas = process.argv[2] || '';

const SERVIDOR = function () {
  window.__llamadas = []; window.__falla = {}; window.__demora = 150;
  const ahora = Date.now();
  window.__chats = [
    { wa_id: '5492915550101', nombre: 'Ana Prueba', estado: 'ficha', ultimo_ts: ahora - 60000, ultimo_in_ts: ahora - 60000, ultimo_texto: 'tengo un corsa 2010', no_leidos: 2, ventana_ms: 80000000, origen: '', zona: '', ficha: 'Corsa 2010', etiqueta: '', aviso: '', aviso_ts: 0, cola: [], fijado: 0 },
    { wa_id: '5492915550102', nombre: 'Beto Prueba', estado: 'humano', ultimo_ts: ahora - 3600000, ultimo_in_ts: ahora - 3600000, ultimo_texto: 'Vos: dale, mañana paso', no_leidos: 0, ventana_ms: 70000000, origen: '', zona: 'Centro', ficha: '', etiqueta: '', aviso: '', aviso_ts: 0, cola: [], fijado: 0 }
  ];
  window.__leerReintentar = 0;
  window.__srv = {
    hubChats: function () { return JSON.parse(JSON.stringify(window.__chats)); },
    hubMessages: function (wa) { const r = { msgs: [{ ts: ahora - 60000, dir: 'in', autor: 'cliente', tipo: 'text', texto: 'tengo un corsa 2010', id: 'wamid.A1', estado: '', media_id: '' }], desde: 2 }; if (window.__leerReintentar > 0) { window.__leerReintentar--; r.reintentar = true; } return r; },
    hubVersion: function () { return window.__ver || '1'; },
    hubVersiones: function () { return { hub: '3.30.0', guardada: '3.30.0', vieja: false }; },
    hubEtiquetas: function () { return ['Presupuestado', 'Agendado']; },
    hubQuick: function () { return [{ titulo: 'Saludo', texto: 'Hola!' }]; },
    hubSetEstado: function (wa, e) { window.__chats.forEach(function (c) { if (c.wa_id === wa) c.estado = e; }); return { ok: true }; },
    hubSetEtiqueta: function (wa, e) { window.__chats.forEach(function (c) { if (c.wa_id === wa) c.etiqueta = e; }); return { ok: true }; },
    hubFijar: function () { return { ok: true }; },
    hubSendArchivo: function () { return { ok: true, id: 'wamid.S1' }; },
    hubProgramados: function () { return []; }
  };
  const corredor = function (ok, mal) {
    return new Proxy({}, { get: function (_, k) {
      if (k === 'withSuccessHandler') return function (f) { return corredor(f, mal); };
      if (k === 'withFailureHandler') return function (f) { return corredor(ok, f); };
      return function () {
        const args = Array.prototype.slice.call(arguments);
        window.__llamadas.push([k, args.map(function (a) { return typeof a === 'string' && a.length > 200 ? '(' + a.length + ' letras)' : a; })]);
        setTimeout(function () {
          if (window.__falla[k]) { if (mal) mal(new Error('sin conexión')); return; }
          const r = window.__srv[k] ? window.__srv[k].apply(null, args) : null;
          if (ok) ok(r);
        }, window.__demora);
      };
    } });
  };
  window.google = { script: { run: corredor(null, null), url: { getLocation: function () {} } } };
};

(async function () {
  const html = fs.readFileSync(path.join(RAIZ, 'Hub.html'), 'utf8');
  const navegador = await chromium.launch();
  const pagina = await navegador.newPage({ viewport: { width: 1200, height: 800 } });
  const erroresJs = [];
  pagina.on('pageerror', function (e) { erroresJs.push(String(e)); });
  await pagina.setContent(html.replace(/<head>/i, '<head><script>(' + SERVIDOR.toString() + ')();</' + 'script>'), { waitUntil: 'load' }); // el servidor de mentira, antes que el código del hub
  const llamadas = function (n) { return pagina.evaluate(function (k) { return window.__llamadas.filter(function (x) { return x[0] === k; }); }, n); };
  const espera = function (ms) { return pagina.waitForTimeout(ms); };
  await pagina.waitForSelector('#chats .row');
  p.eq(await pagina.locator('#chats .row').count(), 2, 'carga la lista de chats');
  p.eq(await pagina.locator('#chats .row .badge').allTextContents(), ['2'], 'el chat sin leer muestra su punto');

  // 1) No leídos: al abrir se va al instante, una lista vieja no lo vuelve a poner, y si el servidor no pudo marcarlo se reintenta
  await pagina.evaluate(function () { window.__leerReintentar = 1; });
  await pagina.locator('#chats .row').first().click();
  p.eq(await pagina.locator('#chats .row .badge').count(), 0, 'al abrir el chat el punto se va al instante');
  await pagina.evaluate(function () { window.__ver = '2'; });           // el servidor todavía lo tiene sin leer y manda la lista de nuevo
  await espera(8000);
  p.eq(await pagina.locator('#chats .row .badge').count(), 0, 'una lista vieja que llega no lo vuelve a poner');
  p.si((await llamadas('hubMessages')).length >= 2, 'si el servidor no pudo marcarlo como leído, el hub vuelve a pedirlo');
  await pagina.evaluate(function () { window.__chats[0].ultimo_in_ts = Date.now(); window.__chats[0].no_leidos = 1; window.__chats[1].no_leidos = 1; window.__chats[1].ultimo_in_ts = Date.now(); window.__ver = '3'; });
  await espera(8000);
  p.si((await pagina.locator('#chats .row .badge').count()) >= 1, 'si el cliente escribe algo nuevo, el punto vuelve');
  if (capturas) await pagina.screenshot({ path: path.join(capturas, 'hub-1-chat.png') });

  // 2) Tomar el chat: cambia al instante, el botón queda trabado con el reloj y arriba dice "Guardando…"
  await pagina.evaluate(function () { window.__demora = 1200; });
  await pagina.locator('#toggle').click();
  p.eq([await pagina.locator('#toggle').textContent(), await pagina.locator('#toggle').isDisabled(), await pagina.locator('#guardando').isVisible()], ['Devolver al bot ⏳', true, true], 'tomar el chat: se ve al instante, trabado y con "Guardando…"');
  p.si(/humano|vos|nico/i.test(await pagina.locator('#chats .row.sel .pill').last().textContent()), 'la lista también muestra el estado nuevo');
  if (capturas) await pagina.screenshot({ path: path.join(capturas, 'hub-2-guardando.png') });
  await espera(1700);
  p.eq([await pagina.locator('#toggle').textContent(), await pagina.locator('#toggle').isDisabled(), await pagina.locator('#guardando').isVisible()], ['Devolver al bot', false, false], 'cuando el servidor contesta, se destraba');

  // 3) Sin conexión: reintenta una vez, y si sigue sin poder deshace y avisa
  await pagina.evaluate(function () { window.__demora = 150; window.__falla.hubSetEstado = true; window.__llamadas = []; });
  await pagina.locator('#toggle').click();
  await espera(2600);
  p.eq([(await llamadas('hubSetEstado')).length, await pagina.locator('#toggle').textContent(), await pagina.locator('#err').isVisible()], [2, 'Devolver al bot', true], 'sin conexión: dos intentos, vuelve atrás y muestra el error');
  p.si(/No se pudo devolver el chat al bot/.test(await pagina.locator('#err').textContent()), 'el error dice qué no se pudo hacer');
  await pagina.evaluate(function () { window.__falla = {}; });

  // 4) Etiqueta: de fondo y con reintento
  await pagina.evaluate(function () { window.__llamadas = []; });
  await pagina.locator('#etiq').selectOption('Agendado');
  await espera(600);
  p.eq((await llamadas('hubSetEtiqueta')).map(function (x) { return x[1]; }), [['5492915550101', 'Agendado']], 'la etiqueta se guarda de fondo');

  // 5) Fotos y archivos desde el 📎
  const archivo = async function (nombre, tipo, bytes) {
    await pagina.evaluate(function (a) {
      const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(a.bytes)], a.nombre, { type: a.tipo }));
      const inp = document.getElementById('archivoPdf'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
    }, { nombre: nombre, tipo: tipo, bytes: Array.from(bytes) });
  };
  const imagen = function (tipo) { return pagina.evaluate(function (t) { return new Promise(function (ok) { const c = document.createElement('canvas'); c.width = 60; c.height = 40; c.getContext('2d').fillRect(5, 5, 30, 20); c.toBlob(function (b) { b.arrayBuffer().then(function (a) { ok(Array.from(new Uint8Array(a))); }); }, t); }); }, tipo); };
  await pagina.evaluate(function () { window.__llamadas = []; });
  await archivo('pastillas.png', 'image/png', await imagen('image/png'));
  await pagina.waitForSelector('#docbox', { state: 'visible' });
  p.si(/📷 pastillas\.png/.test(await pagina.locator('#docT').textContent()) && await pagina.locator('#docPrev').isVisible(), 'una foto PNG: se ve el nombre y la vista previa');
  await pagina.locator('#txt').fill('Así estaban las pastillas');
  if (capturas) await pagina.screenshot({ path: path.join(capturas, 'hub-3-foto.png') });
  await pagina.locator('#docEnviar').click();
  await espera(700);
  let env = await llamadas('hubSendArchivo');
  p.eq([env.length, env[0][1][0], env[0][1][2], env[0][1][3], env[0][1][4]], [1, '5492915550101', 'pastillas.png', 'image/png', 'Así estaban las pastillas'], 'sale por hubSendArchivo con el texto de la caja como pie');
  p.eq([await pagina.locator('#docbox').isVisible(), await pagina.locator('#txt').inputValue()], [false, ''], 'al mandarla se cierra la caja y se limpia el texto');

  await pagina.evaluate(function () { window.__llamadas = []; });
  await archivo('disco.webp', 'image/webp', await imagen('image/webp'));
  await pagina.waitForSelector('#docbox', { state: 'visible' });
  await pagina.locator('#docEnviar').click();
  await espera(700);
  env = await llamadas('hubSendArchivo');
  p.eq([env[0][1][2], env[0][1][3]], ['disco.jpg', 'image/jpeg'], 'una foto webp se pasa a JPG en el navegador');

  await pagina.evaluate(function () { window.__llamadas = []; });
  await archivo('presupuesto.pdf', 'application/pdf', Buffer.from('%PDF-1.4 prueba'));
  await pagina.waitForSelector('#docbox', { state: 'visible' });
  p.si(/📄 presupuesto\.pdf/.test(await pagina.locator('#docT').textContent()) && !(await pagina.locator('#docPrev').isVisible()), 'un PDF: sin vista previa');
  await pagina.locator('#docEnviar').click();
  await espera(700);
  env = await llamadas('hubSendArchivo');
  p.eq([env[0][1][2], env[0][1][3]], ['presupuesto.pdf', 'application/pdf'], 'el PDF sale igual que antes');

  await archivo('planilla.xlsx', '', Buffer.from('PK prueba'));
  await pagina.waitForSelector('#docbox', { state: 'visible' });
  p.si(/planilla\.xlsx/.test(await pagina.locator('#docT').textContent()), 'un Excel también se puede elegir');
  await pagina.locator('#docX').click();
  await archivo('virus.exe', 'application/octet-stream', Buffer.from('MZ'));
  await espera(200);
  p.si(/Elegí una foto, un PDF/.test(await pagina.locator('#err').textContent()) && !(await pagina.locator('#docbox').isVisible()), 'otro tipo de archivo se rechaza con un aviso');

  // 6) En el celular no queda nada flotando ni cortado
  await pagina.setViewportSize({ width: 390, height: 760 });
  await espera(300);
  const ancho = await pagina.evaluate(function () { return document.documentElement.scrollWidth; });
  p.si(ancho <= 392, 'en el celular la página no se desborda de costado (ancho ' + ancho + ')');
  if (capturas) await pagina.screenshot({ path: path.join(capturas, 'hub-4-celular.png') });

  p.eq(erroresJs, [], 'sin errores de JavaScript en la página');
  await navegador.close();
  p.fin();
})().catch(function (e) { console.log('FALLA hub: la prueba se cortó: ' + (e && e.stack ? e.stack : e)); process.exit(1); });
