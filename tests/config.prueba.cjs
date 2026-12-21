// Propiedades y hoja Config (3.27): una lectura por ejecución, la hoja como segunda fuente y los secretos solo en Propiedades.
const { crear, prueba } = require('./bot.cjs');
const p = prueba('config');
const W = '5492915550002';
const cfg = function (b, k, v) { b.ctx.__kv = [k, v, '']; b.R('sheet_("Config").appendRow(__kv)'); b.cache.delete('config_hoja'); b.ejecucion(); };

(function () {
  const b = crear({ props: { ESPERA_SEG: '0', IA_MODELO: 'sonnet' } });
  b.lecturasProps = 0;
  b.ia.push({ respuesta: 'Dale. ¿Qué auto tenés y de qué año?', listo: false, derivar: false });
  b.entra(W, 'necesito un service');
  p.si(b.lecturasProps <= 12, 'un mensaje entero lee las propiedades pocas veces (fueron ' + b.lecturasProps + '; antes, una por cada prop_)');
  p.eq(b.iaPedidos[0].model, 'claude-sonnet-5-5', 'lo que está en Propiedades vale');
})();

(function () {
  const b = crear({ props: { ESPERA_SEG: '0' } });
  p.eq(b.F('prop_', 'IA_MODELO'), '', 'sin nada cargado, vacío');
  cfg(b, 'IA_MODELO', 'opus');
  p.eq(b.F('prop_', 'IA_MODELO'), 'opus', 'si no está en Propiedades, sale de la hoja Config');
  b.props.IA_MODELO = 'haiku'; b.ejecucion();
  p.eq(b.F('prop_', 'IA_MODELO'), 'haiku', 'si está en los dos lados, manda Propiedades');
  cfg(b, 'ANTHROPIC_KEY', 'clave-puesta-en-la-hoja'); cfg(b, 'HUB_USERS', 'intruso@example.com'); cfg(b, 'CLAVE_WEBHOOK', 'x'); cfg(b, 'NOTIFY_EMAIL', 'otro@example.com');
  delete b.props.ANTHROPIC_KEY; b.ejecucion();
  p.eq([b.F('prop_', 'ANTHROPIC_KEY'), b.F('prop_', 'HUB_USERS'), b.F('prop_', 'CLAVE_WEBHOOK'), b.F('prop_', 'NOTIFY_EMAIL')], ['', '', '', ''], 'los secretos, HUB_USERS y NOTIFY_EMAIL nunca salen de la hoja');
  cfg(b, 'IA_GASTO_202603', '999');
  p.eq(b.R('gastoMes_()'), 0, 'lo que escribe el código tampoco');
})();

(function () {
  const b = crear();
  cfg(b, 'COTIZAR', 'sombra');
  p.eq(b.R('cotizarModo_()'), 'sombra', 'la hoja Config se lee');
  p.eq(JSON.parse(b.props.CONFIG_COPIA).COTIZAR, 'sombra', 'y queda la copia en la propiedad CONFIG_COPIA');
  b.cache.delete('config_hoja'); b.ejecucion();
  b.R('var __ss = ss_; ss_ = function () { throw new Error("Service Spreadsheets timed out"); }');
  p.eq(b.R('cotizarModo_()'), 'sombra', 'si la planilla no responde, vale la última copia buena y no el valor por defecto');
  b.R('ss_ = __ss');
})();

(function () {
  const b = crear({ props: { IA_MODELO: 'sonnet', ESPERA_SEG: '3', WA_TOKEN: 'secreto', HUB_USERS: 'a@example.com', IA_GASTO_202603: '1.5', CLAVE_REINICIAR: 'zzz' } });
  const pasadas = b.R('propiedadesAConfig()');
  p.eq(pasadas.slice().sort(), ['ESPERA_SEG', 'IA_MODELO'], 'propiedadesAConfig pasa solo las que pueden vivir en la hoja');
  p.eq([b.props.IA_MODELO, b.props.WA_TOKEN, b.props.HUB_USERS, b.props.IA_GASTO_202603, b.props.CLAVE_REINICIAR], [undefined, 'secreto', 'a@example.com', '1.5', 'zzz'], 'las saca de Propiedades y deja las demás');
  b.ejecucion();
  p.eq([b.F('prop_', 'IA_MODELO'), b.F('prop_', 'ESPERA_SEG')], ['sonnet', '3'], 'y siguen valiendo igual, ahora desde la hoja');
})();

// El gasto de exámenes y análisis no cuenta para el tope del mes
(function () {
  const b = crear();
  b.R('gastoSumar_(2, true); gastoSumar_(0.5)');
  p.eq([b.R('gastoMes_()'), Number(b.props.IA_GASTO_EXTRA_202603)], [0.5, 2], 'el tope mira solo el gasto de los chats');
})();

// configExportar: las hojas de configuración como CSV, con mails y teléfonos tapados
(function () {
  const b = crear();
  b.ctx.__kv = ['Seña', 'La seña se manda al 291 555-0123 o a cobros@example.com. El service sale $ 279.000 y los focos $25.000, modelos 2010 a 2015. CBU 0000003100012345678901.', 'si'];
  b.R('sheet_("Conocimiento").appendRow(__kv)');
  b.ctx.DriveApp = { getFoldersByName: function () { throw new Error('sin Drive en la prueba'); } };
  const o = b.R('configExportar()');
  p.eq(Object.keys(o).sort(), ['conocimiento.csv', 'reglas.csv', 'textos.csv'], 'arma los tres archivos');
  p.si(/"tema","detalle","activa"/.test(o['conocimiento.csv']) && /REGLA DE PRUEBA/.test(o['reglas.csv']) && /"clave","texto"/.test(o['textos.csv']), 'con el encabezado y las filas de cada hoja');
  p.si(o['conocimiento.csv'].indexOf('555-0123') < 0 && o['conocimiento.csv'].indexOf('cobros@') < 0 && o['conocimiento.csv'].indexOf('0000003100012345678901') < 0, 'el teléfono, el mail y el CBU salen tapados');
  p.si(/\$ 279\.000/.test(o['conocimiento.csv']) && /\$25\.000/.test(o['conocimiento.csv']) && /2010 a 2015/.test(o['conocimiento.csv']), 'los precios y los años quedan');
})();

p.fin();
