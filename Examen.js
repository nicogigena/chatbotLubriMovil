/**
 * Examen de autos: Haiku, Sonnet y Opus, con tu hoja "cars" como respuesta correcta.
 *
 * Cómo usarlo:
 *   1. En el proyecto de Apps Script: Archivos, "+", Secuencia de comandos, llamala Examen y pegá este código.
 *   2. Elegí la función examenAutos y tocá Ejecutar. Tarda unos minutos. Si se corta por tiempo, ejecutala de nuevo: sigue donde quedó.
 *   3. Mirá la hoja "Examen" en la planilla del bot. Arriba está el resumen; abajo, auto por auto.
 *   Para empezar de cero, ejecutá examenReiniciar (la corrida anterior queda guardada con la fecha en el nombre de la hoja).
 *   Qué modelos corre: EXAMEN_MODELOS, acá abajo. Los tres juntos sirven para decidir si el turno del auto lo puede contestar Sonnet (propiedad IA_TECNICO).
 *
 * Qué mide: a cada modelo se le pregunta, SIN la lista de autos (como si fuera un auto que no tenés cargado),
 * qué motores tuvo ese modelo ese año en Argentina. Acierta si nombra el motor de tu hoja (cilindrada y combustible).
 * Lo que un modelo agrega y tu hoja no tiene se marca para que lo revises vos: puede ser un error o un dato que te falta.
 * Costo estimado: unos US$ 2,50 con los tres modelos (Opus unos 1,60, Sonnet unos 0,80, Haiku centavos). Se suma al gasto del mes del bot.
 */

const EXAMEN_MODELOS = ['haiku', 'sonnet', 'opus']; // cualquier combinación de haiku, sonnet y opus
const EXAMEN_TOOL = {
  name: 'motores',
  description: 'Motores que tuvo un auto en Argentina.',
  input_schema: {
    type: 'object',
    properties: {
      existe: { type: 'string', enum: ['si', 'no', 'dudoso'], description: 'si ese modelo se vendió en Argentina ese año' },
      generacion: { type: 'string', description: 'generación o fase, ej: Clio II fase 3' },
      motores: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            cilindrada: { type: 'string', description: 'ej: 1.6' },
            combustible: { type: 'string', enum: ['nafta', 'diésel', 'gnc', 'híbrido', 'eléctrico'] },
            codigo: { type: 'string', description: 'código de motor si lo sabés, si no vacío' }
          },
          required: ['cilindrada', 'combustible']
        }
      }
    },
    required: ['existe', 'motores']
  }
};
const EXAMEN_SYSTEM = 'Sos un especialista en el mercado automotor argentino. Te dicen un auto y un año. Respondé solo con la herramienta motores: ' +
  'todas las motorizaciones que tuvo ese modelo ese año en Argentina (no en Europa ni en otros mercados). Si no estás seguro de alguna, no la pongas. No inventes códigos.';

function examenReiniciar() {
  PropertiesService.getScriptProperties().deleteProperty('EXAMEN_POS');
  const sh = SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName('Examen');
  if (sh) sh.setName('Examen ' + Utilities.formatDate(new Date(), TZ, 'dd-MM HH.mm')); // no se borra: queda para comparar
}

/** Casos del examen: un caso por modelo y año (el del medio de su rango), con los motores de tu hoja como respuesta. */
function examenCasos_() {
  const sh = SpreadsheetApp.openById(prop_('CARS_SHEET_ID')).getSheetByName(CARS_HOJA);
  const v = sh.getDataRange().getValues();
  const ix = {};
  v[0].forEach(function (h, i) { ix[norm_(h)] = i; });
  const get = function (r, k) { return ix[k] === undefined ? '' : String(r[ix[k]] === undefined ? '' : r[ix[k]]).trim(); };
  const grupos = {};
  v.slice(1).forEach(function (r) {
    const marca = get(r, 'marca'), modelo = get(r, 'modelo');
    const d = parseInt(get(r, 'desde'), 10), hst = parseInt(get(r, 'hasta'), 10) || d;
    if (!modelo || !d) return;
    const clave = norm_(marca + ' ' + modelo);
    if (!grupos[clave]) grupos[clave] = { auto: (marca + ' ' + modelo).trim(), filas: [] };
    grupos[clave].filas.push({ desde: d, hasta: hst, motor: get(r, 'motor') + ' ' + get(r, 'version'), comb: examenComb_(get(r, 'combustible').split('|')[0]) });
  });
  const casos = [];
  Object.keys(grupos).forEach(function (k) {
    const g = grupos[k];
    const f0 = g.filas[0];
    const anio = Math.round((f0.desde + f0.hasta) / 2);
    const esperados = [];
    g.filas.forEach(function (f) {
      if (anio < f.desde - 1 || anio > f.hasta + 1) return;
      const e = examenCil_(f.motor) + ' ' + f.comb;
      if (esperados.indexOf(e) < 0) esperados.push(e);
    });
    casos.push({ auto: g.auto, anio: anio, esperados: esperados });
  });
  return casos;
}

/** "1.8 nafta" contra "1.8 nafta". Si tu hoja no dice la cilindrada ("? nafta"), alcanza con el combustible. */
function examenIgual_(esperado, dicho) {
  const a = esperado.split(' '), b = dicho.split(' ');
  return a[1] === b[1] && (a[0] === '?' || a[0] === b[0]);
}

function examenCil_(t) {
  t = String(t || '');
  let m = t.match(/(?:^|[^\d.,])(\d)[.,](\d)(?![\d])/); // "1.6" sí; "4.07" o "3.000" no (no son cilindradas de un decimal)
  if (m) return m[1] + '.' + m[2];
  m = t.match(/\b(\d{3,4})\s*(cc|cm3)/i);
  if (m) return (Math.round(Number(m[1]) / 100) / 10).toFixed(1);
  return '?';
}

function examenComb_(t) {
  t = norm_(t);
  if (/diesel|gasoil|hdi|tdi|jtd|dci|crdi|tdci/.test(t)) return 'diésel';
  if (/nafta/.test(t)) return 'nafta'; // "Nafta/GNC" es un nafta con equipo de gas
  if (/gnc/.test(t)) return 'gnc';
  if (/hibrid/.test(t)) return 'híbrido';
  if (/electr/.test(t)) return 'eléctrico';
  return 'nafta';
}

function examenAutos() {
  const inicio = Date.now();
  const props = PropertiesService.getScriptProperties();
  const casos = examenCasos_();
  let pos = Number(props.getProperty('EXAMEN_POS')) || 0;
  const ss = SpreadsheetApp.openById(prop_('SHEET_ID'));
  let sh = ss.getSheetByName('Examen');
  if (pos === 0 && sh && sh.getLastRow() > 0) { sh.setName('Examen ' + Utilities.formatDate(new Date(), TZ, 'dd-MM HH.mm')); sh = null; } // la corrida anterior queda guardada
  if (!sh) sh = ss.insertSheet('Examen');
  if (pos === 0) {
    sh.getRange(1, 1, 1, 6).setValues([['RESUMEN', 'casos', 'aciertos', '% aciertos', 'agregó algo', 'costo US$']]).setFontWeight('bold');
    const cab = ['auto', 'año', 'tu hoja'];
    ['', ' acierta', ' agregó'].forEach(function (suf) { EXAMEN_MODELOS.forEach(function (k) { cab.push(k + suf); }); });
    cab.push('difieren');
    [' generación', ' costo'].forEach(function (suf) { EXAMEN_MODELOS.forEach(function (k) { cab.push(k + suf); }); });
    sh.getRange(EX_FILA_CAB, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
    sh.setFrozenRows(EX_FILA_CAB);
  }
  const LOTE = 5; // autos por tanda (con tres modelos son 15 llamadas a la vez)
  while (pos < casos.length) {
    if (Date.now() - inicio > 4.5 * 60 * 1000) { // Apps Script corta a los 6 minutos: guardamos y seguimos en la próxima ejecución
      props.setProperty('EXAMEN_POS', String(pos));
      examenResumen_(sh);
      Logger.log('Pausa en el caso ' + pos + ' de ' + casos.length + '. Ejecutá examenAutos de nuevo para seguir.');
      return;
    }
    const lote = casos.slice(pos, pos + LOTE);
    const pedidos = [];
    lote.forEach(function (c) {
      EXAMEN_MODELOS.forEach(function (k) {
        const mod = IA_MODELOS[k];
        const pl = { model: mod.id, max_tokens: 3000, system: EXAMEN_SYSTEM, tools: [EXAMEN_TOOL], tool_choice: { type: 'auto' },
          messages: [{ role: 'user', content: c.auto + ' ' + c.anio }] };
        if (mod.effort) pl.output_config = { effort: mod.effort };
        pedidos.push({ url: 'https://api.anthropic.com/v1/messages', method: 'post', contentType: 'application/json', muteHttpExceptions: true,
          headers: { 'x-api-key': prop_('ANTHROPIC_KEY'), 'anthropic-version': '2023-06-01' }, payload: JSON.stringify(pl) });
      });
    });
    const res = UrlFetchApp.fetchAll(pedidos);
    const filas = [];
    let gasto = 0;
    lote.forEach(function (c, i) {
      const r = {};
      EXAMEN_MODELOS.forEach(function (k, j) {
        const mod = IA_MODELOS[k];
        let body = {};
        try { body = JSON.parse(res[i * EXAMEN_MODELOS.length + j].getContentText()); } catch (e) {}
        const u = body.usage || {};
        const usd = ((Number(u.input_tokens) || 0) * mod.usd_in + (Number(u.output_tokens) || 0) * mod.usd_out) / 1e6;
        gasto += usd;
        const tool = (body.content || []).filter(function (b) { return b.type === 'tool_use'; })[0];
        const inp = tool ? tool.input : null;
        const lista = inp && inp.motores ? inp.motores.map(function (m) { return examenCil_(m.cilindrada) + ' ' + examenComb_(m.combustible); }) : [];
        r[k] = {
          texto: inp ? (inp.existe === 'si' ? '' : '[' + inp.existe + '] ') + (inp.motores || []).map(function (m) { return m.cilindrada + ' ' + m.combustible + (m.codigo ? ' (' + m.codigo + ')' : ''); }).join(', ') : 'ERROR ' + short_(JSON.stringify(body.error || body).slice(0, 120), 120),
          acierta: inp ? c.esperados.every(function (e) { return lista.some(function (l) { return examenIgual_(e, l); }); }) : false,
          agrego: lista.filter(function (l) { return !c.esperados.some(function (e) { return examenIgual_(e, l); }); }).join(', '),
          gen: inp ? inp.generacion || '' : '',
          usd: usd
        };
      });
      const M = EXAMEN_MODELOS.map(function (k) { return r[k]; });
      const difieren = M.some(function (x) { return x.acierta !== M[0].acierta || x.agrego !== M[0].agrego; });
      filas.push([c.auto, c.anio, c.esperados.join(', ')]
        .concat(M.map(function (x) { return x.texto; }), M.map(function (x) { return x.acierta ? 'si' : 'NO'; }), M.map(function (x) { return x.agrego; }),
          [difieren ? 'REVISAR' : ''], M.map(function (x) { return x.gen; }), M.map(function (x) { return x.usd; })));
    });
    sh.getRange(sh.getLastRow() + 1, 1, filas.length, filas[0].length).setValues(filas);
    try { gastoSumar_(gasto, true); } catch (x) {} // los exámenes no cuentan para el tope del mes: ese es el gasto de los chats
    pos += lote.length;
    props.setProperty('EXAMEN_POS', String(pos));
  }
  props.deleteProperty('EXAMEN_POS');
  examenResumen_(sh);
  Logger.log('Examen terminado: ' + casos.length + ' autos. Mirá la hoja Examen.');
}

const EX_FILA_CAB = 6; // filas 2 a 4: resumen de hasta tres modelos

function examenResumen_(sh) {
  const n = sh.getLastRow() - EX_FILA_CAB;
  if (n < 1) return;
  const k = EXAMEN_MODELOS.length;
  const v = sh.getRange(EX_FILA_CAB + 1, 1, n, 4 + 5 * k).getValues();
  const fila = function (j) {
    const colAcierta = 3 + k + j, colAgrego = 3 + 2 * k + j, colUsd = 4 + 4 * k + j;
    const ok = v.filter(function (r) { return r[colAcierta] === 'si'; }).length;
    const ag = v.filter(function (r) { return String(r[colAgrego]).trim(); }).length;
    const usd = v.reduce(function (a, r) { return a + (Number(r[colUsd]) || 0); }, 0);
    const nom = EXAMEN_MODELOS[j];
    return [nom.charAt(0).toUpperCase() + nom.slice(1), n, ok, Math.round(ok * 1000 / n) / 10 + '%', ag, Math.round(usd * 10000) / 10000];
  };
  sh.getRange(2, 1, k, 6).setValues(EXAMEN_MODELOS.map(function (x, j) { return fila(j); }));
}