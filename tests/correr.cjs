/** Corre todas las pruebas: node tests/correr.cjs. Sale con error si alguna falla. */
const fs = require('fs'), path = require('path'), cp = require('child_process');
let mal = 0;
fs.readdirSync(__dirname).filter(function (f) { return /\.prueba\.cjs$/.test(f); }).sort().forEach(function (f) {
  const r = cp.spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8', timeout: 120000 });
  const salida = (r.stdout || '') + (r.stderr || '');
  process.stdout.write(salida);
  if (r.status !== 0 || /FALLA/.test(salida)) { mal++; if (!/FALLA/.test(salida)) console.log('FALLA ' + f + ': la prueba se cortó'); }
});
console.log(mal ? '\n' + mal + ' archivo(s) con fallas' : '\nTodas las pruebas pasaron');
process.exit(mal ? 1 : 0);
