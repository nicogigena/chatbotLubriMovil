/**
 * Arnés de las pruebas: carga el código del bot en Node con los servicios de Google simulados (planilla en memoria, caché, propiedades,
 * candado, mails) y con WhatsApp y la IA de mentira. Así una prueba puede hacer entrar un mensaje por doPost y mirar qué salió.
 *
 *   const { crear } = require('./bot.cjs');
 *   const b = crear();                      // un bot nuevo, con la planilla vacía y las hojas creadas
 *   b.ia.push({ respuesta: '...' });        // lo que va a contestar la IA en la próxima llamada (en orden)
 *   b.entra('5492915550001', 'Hola');       // un mensaje de texto del cliente, por doPost
 *   b.salio()                               // textos que el bot mandó por WhatsApp desde la última vez que se preguntó
 *
 * Los archivos van con extensión .cjs para que clasp no los suba nunca a Apps Script (ver .claspignore).
 * Todos los datos de las pruebas son inventados: nunca un teléfono, un nombre ni una charla real.
 */
const fs = require('fs'), vm = require('vm'), path = require('path');
const RAIZ = path.join(__dirname, '..');
const TZ_AR = 'America/Argentina/Buenos_Aires';

function formatDate(d, tz, fmt) {
  const p = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: tz || TZ_AR, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', weekday: 'short' })
    .formatToParts(new Date(Number(d))).forEach(function (x) { p[x.type] = x.value; });
  const dia = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 }[p.weekday];
  return String(fmt).replace(/'([^']*)'|yyyy|MM|M|dd|d|HH|H|mm|ss|u/g, function (m, lit) {
    if (lit !== undefined) return lit;
    return { yyyy: p.year, MM: p.month, M: String(Number(p.month)), dd: p.day, d: String(Number(p.day)), HH: p.hour, H: String(Number(p.hour)), mm: p.minute, ss: p.second, u: String(dia) }[m];
  });
}

/** Un objeto que acepta cualquier llamada encadenada y no hace nada (validaciones de datos, disparadores, Drive). */
function nada() {
  const f = function () { return nada(); };
  return new Proxy(f, { get: function (t, k) { if (k === Symbol.toPrimitive) return function () { return ''; }; if (k === 'then') return undefined; return nada(); } });
}

function colNum(letras) { let n = 0; String(letras).toUpperCase().split('').forEach(function (ch) { n = n * 26 + ch.charCodeAt(0) - 64; }); return n; }

function hojaNueva(nombre) {
  const rows = [];
  const lastRow = function () { for (let i = rows.length - 1; i >= 0; i--) if ((rows[i] || []).some(function (v) { return v !== '' && v != null; })) return i + 1; return 0; };
  const lastCol = function () { let m = 0; rows.forEach(function (r) { for (let j = (r || []).length - 1; j >= 0; j--) if (r[j] !== '' && r[j] != null) { if (j + 1 > m) m = j + 1; break; } }); return m; };
  const rango = function (r0, c0, nr, nc) {
    const R = {
      getValues: function () { const o = []; for (let i = 0; i < nr; i++) { const f = []; for (let j = 0; j < nc; j++) { const v = (rows[r0 - 1 + i] || [])[c0 - 1 + j]; f.push(v == null ? '' : v); } o.push(f); } return o; },
      getDisplayValues: function () { return R.getValues().map(function (f) { return f.map(String); }); },
      getValue: function () { return R.getValues()[0][0]; },
      setValues: function (m) { for (let i = 0; i < m.length; i++) { while (rows.length < r0 + i) rows.push([]); for (let j = 0; j < m[i].length; j++) { const f = rows[r0 - 1 + i]; while (f.length < c0 + j) f.push(''); f[c0 - 1 + j] = m[i][j]; } } return R; },
      setValue: function (v) { const m = []; for (let i = 0; i < nr; i++) { const f = []; for (let j = 0; j < nc; j++) f.push(v); m.push(f); } return R.setValues(m); },
      getRow: function () { return r0; }, getColumn: function () { return c0; },
      createTextFinder: function (t) {
        let entera = false;
        const F = { matchEntireCell: function (v) { entera = !!v; return F; }, matchCase: function () { return F; },
          findNext: function () {
            for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) {
              const v = String((rows[r0 - 1 + i] || [])[c0 - 1 + j] == null ? '' : (rows[r0 - 1 + i] || [])[c0 - 1 + j]);
              if (entera ? v === String(t) : v.indexOf(String(t)) >= 0) return rango(r0 + i, c0 + j, 1, 1);
            }
            return null;
          } };
        return F;
      }
    };
    ['setNumberFormat', 'setFontWeight', 'setDataValidation', 'setWrap', 'setBackground', 'clearContent', 'sort'].forEach(function (k) { R[k] = function () { return R; }; });
    return R;
  };
  const H = {
    _rows: rows,
    getName: function () { return nombre; },
    getLastRow: lastRow, getLastColumn: lastCol,
    getMaxColumns: function () { return Math.max(26, lastCol()); }, getMaxRows: function () { return Math.max(1000, lastRow()); },
    getRange: function (a, b, c, d) {
      if (typeof a === 'string') { // 'B:B', 'C2:C500': solo se usan para dar formato
        const m = a.match(/^([A-Z]+)(\d*):([A-Z]+)(\d*)$/i);
        if (!m) return rango(1, 1, 1, 1);
        const f0 = Number(m[2]) || 1, f1 = Number(m[4]) || Math.max(lastRow(), f0);
        return rango(f0, colNum(m[1]), Math.max(1, f1 - f0 + 1), colNum(m[3]) - colNum(m[1]) + 1);
      }
      return rango(a, b, c || 1, d || 1);
    },
    appendRow: function (arr) { rows[lastRow()] = arr.slice(); return H; },
    deleteRows: function (desde, n) { rows.splice(desde - 1, n); }, deleteRow: function (f) { rows.splice(f - 1, 1); },
    setFrozenRows: function () { return H; }, insertColumnsAfter: function () { return H; }, setColumnWidth: function () { return H; }, sort: function () { return H; }
  };
  return H;
}

/**
 * Arma un bot. opts: { props: {CLAVE: valor}, archivos: ['Código.js', ...], textos: {clave: texto}, ahora: ms }.
 * Las claves de la hoja Textos que no vengan en opts.textos se cargan como «clave», para ver en la prueba qué texto fijo salió.
 */
function crear(opts) {
  opts = opts || {};
  const b = { enviados: [], mails: [], ia: [], iaPedidos: [], gemini: [], logs: [], disparadores: [], subidos: [], dormido: 0 };
  let desfase = (opts.ahora || Date.parse('2026-03-10T13:00:00Z')) - Date.now(); // por defecto, un martes a las 10 de la mañana en Bahía
  class Fecha extends Date {
    constructor() { if (arguments.length === 0) super(Date.now() + desfase); else super(...arguments); }
    static now() { return Date.now() + desfase; }
  }
  b.avanzar = function (ms) { desfase += ms; };
  b.ahora = function () { return Fecha.now(); };

  const props = Object.assign({ SHEET_ID: 'planilla-de-prueba', WA_TOKEN: 'token-de-prueba', PHONE_ID: '100000000000001', VERIFY_TOKEN: 'verificar', ANTHROPIC_KEY: 'clave-de-prueba' }, opts.props || {});
  b.props = props;
  const cache = new Map();
  b.cache = cache;
  const hojas = new Map();
  const ss = {
    getSheetByName: function (n) { return hojas.get(n) || null; },
    insertSheet: function (n) { const h = hojaNueva(n); hojas.set(n, h); return h; },
    getSheets: function () { return Array.from(hojas.values()); },
    deleteSheet: function (h) { hojas.delete(h.getName()); },
    getUrl: function () { return 'https://example.com/planilla'; }, getId: function () { return 'planilla-de-prueba'; }
  };
  /** Las filas de una hoja como objetos (según su encabezado). */
  b.hoja = function (n) {
    const h = hojas.get(n); if (!h) return [];
    const enc = h._rows[0] || [];
    return h._rows.slice(1).filter(function (r) { return r && r.length; }).map(function (r) { const o = {}; enc.forEach(function (k, j) { o[k] = r[j] == null ? '' : r[j]; }); return o; });
  };
  b.filas = function (n) { const h = hojas.get(n); return h ? h._rows : []; };

  let nOut = 0, nIn = 0;
  const responder = function (code, obj) { return { getResponseCode: function () { return code; }, getContentText: function () { return JSON.stringify(obj); }, getBlob: function () { return nada(); }, getHeaders: function () { return {}; } }; };
  const fetch = function (url, o) {
    o = o || {};
    let pl = {}; try { pl = JSON.parse(o.payload); } catch (e) {}
    if (/graph\.facebook\.com/.test(url) && /\/messages$/.test(url)) {
      if (b.falloWA) return responder(b.falloWA.code || 400, { error: { message: b.falloWA.msg || 'falló', code: b.falloWA.code || 400 } });
      b.enviados.push(pl);
      return responder(200, { messages: [{ id: 'wamid.SALE' + (++nOut) }] });
    }
    if (/graph\.facebook\.com/.test(url) && /\/media$/.test(url)) { b.subidos.push(o.payload || {}); return responder(200, { id: 'media-subida-' + b.subidos.length }); }
    if (/api\.anthropic\.com/.test(url)) {
      b.iaPedidos.push(pl);
      const r = b.ia.shift();
      if (!r) return responder(500, { error: { message: 'la prueba no cargó una respuesta de la IA' } });
      if (r.__http) return responder(r.__http, r.cuerpo || {});
      const nombre = (pl.tools && pl.tools[0] && pl.tools[0].name) || 'ficha';
      return responder(200, { model: pl.model, stop_reason: 'tool_use', usage: { input_tokens: 1000, output_tokens: 100 }, content: [{ type: 'tool_use', id: 'tu_1', name: nombre, input: r }] });
    }
    if (/generativelanguage\.googleapis\.com/.test(url)) { const g = b.gemini.shift(); return responder(g ? 200 : 500, g || {}); }
    return responder(200, {});
  };

  const ctx = {
    console: { log: function () { b.logs.push(Array.from(arguments).join(' ')); }, error: function () { b.logs.push('ERROR ' + Array.from(arguments).join(' ')); }, warn: function () {} },
    Date: Fecha, JSON: JSON, Math: Math, Intl: Intl,
    PropertiesService: { getScriptProperties: function () { return {
      getProperty: function (k) { b.lecturasProps = (b.lecturasProps || 0) + 1; return Object.prototype.hasOwnProperty.call(props, k) ? String(props[k]) : null; },
      setProperty: function (k, v) { props[k] = String(v); }, deleteProperty: function (k) { delete props[k]; },
      getProperties: function () { b.lecturasProps = (b.lecturasProps || 0) + 1; const o = {}; Object.keys(props).forEach(function (k) { o[k] = String(props[k]); }); return o; },
      getKeys: function () { return Object.keys(props); }
    }; } },
    CacheService: { getScriptCache: function () { return {
      get: function (k) { if (b.cacheRota && b.cacheRota.test(k)) return null; const x = cache.get(k); if (!x) return null; if (x.vence < Fecha.now()) { cache.delete(k); return null; } return x.v; },
      put: function (k, v, seg) { cache.set(k, { v: String(v), vence: Fecha.now() + (seg || 600) * 1000 }); },
      remove: function (k) { cache.delete(k); }
    }; } },
    LockService: { getScriptLock: function () { return { tryLock: function () { return !b.candadoOcupado; }, waitLock: function () { if (b.candadoOcupado) throw new Error('candado ocupado'); }, releaseLock: function () {}, hasLock: function () { return true; } }; } },
    SpreadsheetApp: { openById: function () { return ss; }, create: function () { return ss; }, getActiveSpreadsheet: function () { return ss; }, flush: function () {}, newDataValidation: function () { return nada(); } },
    UrlFetchApp: { fetch: fetch, fetchAll: function (l) { return l.map(function (x) { return fetch(x.url, x); }); } },
    Utilities: {
      formatDate: formatDate,
      sleep: function (ms) { b.dormido += ms; desfase += ms; },
      base64Encode: function (x) { return Buffer.from(x).toString('base64'); }, base64Decode: function (x) { return Array.from(Buffer.from(String(x), 'base64')); },
      newBlob: function () { return nada(); }, getUuid: function () { return 'uuid-' + (++nOut); }
    },
    MailApp: { sendEmail: function (a, asunto, cuerpo) { if (typeof a === 'object') b.mails.push({ para: a.to, asunto: a.subject, cuerpo: a.body || a.htmlBody || '' }); else b.mails.push({ para: a, asunto: asunto, cuerpo: cuerpo }); }, getRemainingDailyQuota: function () { return 100; } },
    Session: { getEffectiveUser: function () { return { getEmail: function () { return 'duenio@example.com'; } }; }, getActiveUser: function () { return { getEmail: function () { return b.usuario === undefined ? 'duenio@example.com' : b.usuario; } }; }, getScriptTimeZone: function () { return TZ_AR; } },
    ScriptApp: {
      getProjectTriggers: function () { return b.disparadores.slice(); },
      newTrigger: function (fn) { const d = { getHandlerFunction: function () { return fn; } }; ['timeBased', 'after', 'everyMinutes', 'everyHours', 'everyDays', 'atHour', 'at'].forEach(function (k) { d[k] = function () { return d; }; }); d.create = function () { b.disparadores.push(d); return d; }; return d; },
      deleteTrigger: function (d) { const i = b.disparadores.indexOf(d); if (i >= 0) b.disparadores.splice(i, 1); },
      getService: function () { return { getUrl: function () { return 'https://example.com/hub'; } }; }
    },
    ContentService: { createTextOutput: function (t) { const o = { setMimeType: function () { return o; }, getContent: function () { return t; } }; return o; }, MimeType: { JSON: 'json', TEXT: 'text' } },
    HtmlService: nada(), DriveApp: nada(), Logger: { log: function () {} }
  };
  vm.createContext(ctx);
  (opts.archivos || ['Código.js']).forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(RAIZ, f), 'utf8'), ctx, { filename: f }); });
  b.ctx = ctx;
  /** Corre código dentro del bot: b.R('soloCortesia_("ok")'). */
  b.R = function (codigo) { return vm.runInContext(codigo, ctx); };
  /** Empieza una ejecución nueva: en Apps Script las variables globales (la memoria de las propiedades) arrancan de cero cada vez. */
  b.ejecucion = function () { vm.runInContext('typeof propsOlvidar_ === "function" && propsOlvidar_()', ctx); };
  /** Llama a una función del bot con argumentos de la prueba: b.F('ahoraNo_', 'por ahora no', true). */
  b.F = function (nombre) { ctx.__a = Array.prototype.slice.call(arguments, 1); return vm.runInContext(nombre + '.apply(null, __a)', ctx); };

  // La planilla: las hojas del bot, una regla y un conocimiento (sin eso la IA no corre) y los textos fijos
  b.R('initSheets_(ss_())');
  hojas.get('Reglas').appendRow(['si', 'REGLA DE PRUEBA: sos el asistente de un taller a domicilio.']);
  hojas.get('Conocimiento').appendRow(['Focos', 'La visita para cambio de focos cuesta $25.000.', 'si']);
  const fuente = (opts.archivos || ['Código.js']).map(function (f) { return fs.readFileSync(path.join(RAIZ, f), 'utf8'); }).join('\n');
  const claves = {};
  (fuente.match(/txt_\('([a-z_0-9]+)'/g) || []).forEach(function (x) { claves[x.slice(6, -1)] = 1; });
  ['op_service', 'op_menores', 'op_precios', 'op_otra', 'op_service_desc', 'op_menores_desc', 'op_precios_desc', 'op_otra_desc', 'service', 'menores', 'precios', 'otra', 'agendar', 'vtv_precio', 'focos_precio'].forEach(function (k) { claves[k] = 1; });
  const ya = b.hoja('Textos').map(function (r) { return r.clave; });
  Object.keys(Object.assign(claves, opts.textos || {})).forEach(function (k) {
    const t = (opts.textos || {})[k];
    if (t !== undefined) { const i = ya.indexOf(k); if (i >= 0) hojas.get('Textos')._rows[i + 1][1] = t; else hojas.get('Textos').appendRow([k, t]); }
    else if (ya.indexOf(k) < 0) hojas.get('Textos').appendRow([k, '«' + k + '»']);
  });

  /** Entra un mensaje por el webhook. msg: un texto, o un objeto { tipo, texto, btn, titulo, media, referral, nombre, errors }. Devuelve los textos que salieron. */
  b.entra = function (wa, msg) {
    const o = typeof msg === 'string' ? { texto: msg } : (msg || {});
    const m = { from: String(wa), id: o.id || 'wamid.ENTRA' + (++nIn), timestamp: String(Math.floor(Fecha.now() / 1000)), type: o.tipo || (o.btn ? 'interactive' : 'text') };
    if (m.type === 'text') m.text = { body: o.texto || '' };
    else if (m.type === 'interactive') { m.interactive = { type: 'button_reply', button_reply: { id: o.btn, title: o.titulo || o.btn } }; if (o.contexto) m.context = { id: o.contexto }; }
    else if (['image', 'audio', 'video', 'document', 'sticker'].indexOf(m.type) >= 0) m[m.type] = { id: o.media || 'media-' + nIn, caption: o.texto || '' };
    else if (o.errors) m.errors = o.errors;
    if (o.referral) m.referral = o.referral;
    const body = { entry: [{ changes: [{ value: { metadata: { phone_number_id: props.PHONE_ID }, contacts: [{ wa_id: String(wa), profile: { name: o.nombre || 'Cliente de Prueba' } }], messages: [m] } }] }] };
    b.ultimoId = m.id;
    b.ejecucion();
    const antes = b.enviados.length;
    ctx.__e = { postData: { contents: JSON.stringify(body) }, parameter: { k: props.CLAVE_WEBHOOK || '' } };
    vm.runInContext('doPost(__e)', ctx);
    return b.enviados.slice(antes).map(b.texto);
  };
  /** El texto de un envío a WhatsApp, como lo ve el cliente (los botones, entre corchetes; una reacción, "(reacción 👍)"). */
  b.texto = function (pl) {
    if (pl.type === 'text') return pl.text.body;
    if (pl.type === 'reaction') return '(reacción ' + pl.reaction.emoji + ')';
    if (pl.type === 'interactive') {
      const i = pl.interactive, bs = i.type === 'button' ? i.action.buttons.map(function (x) { return x.reply.title; }) : (i.action.sections || []).reduce(function (a, s) { return a.concat(s.rows.map(function (r) { return r.title; })); }, []);
      return i.body.text + ' [' + bs.join(' | ') + ']';
    }
    return '(' + pl.type + ')';
  };
  let visto = 0;
  /** Lo que salió por WhatsApp desde la última vez que se llamó. */
  b.salio = function () { const o = b.enviados.slice(visto).map(b.texto); visto = b.enviados.length; return o; };
  /** La fila de Chats de un número, como objeto. */
  b.chat = function (wa) { return b.hoja('Chats').filter(function (c) { return String(c.wa_id) === String(wa); })[0] || null; };
  /** Registros de la hoja Redes (qué red saltó). */
  b.redes = function () { return b.hoja('Redes').map(function (r) { return r.red; }); };
  b.errores = function () { return b.hoja('Errores').map(function (r) { return r.origen; }); };
  return b;
}

/** Contador de una prueba: p.eq(obtenido, esperado, 'qué se prueba'); al final p.fin(). */
function prueba(nombre) {
  let ok = 0, mal = 0;
  return {
    eq: function (a, e, m) { if (JSON.stringify(a) === JSON.stringify(e)) ok++; else { mal++; console.log('FALLA ' + nombre + ': ' + m + '\n   salió:    ' + JSON.stringify(a) + '\n   esperaba: ' + JSON.stringify(e)); } },
    si: function (v, m) { if (v) ok++; else { mal++; console.log('FALLA ' + nombre + ': ' + m); } },
    fin: function () { console.log(nombre + ': ' + ok + ' ok, ' + mal + ' fallas'); process.exitCode = mal ? 1 : 0; }
  };
}

module.exports = { crear: crear, prueba: prueba, RAIZ: RAIZ };
