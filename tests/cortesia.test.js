'use strict';
// Cortesías: una solicitud sin cobro (regalo o descuento del 100 %) queda facturada al aprobarla. Arranca el servidor con datos temporales; sin internet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');

const CLAVE = 'prueba-local-123';
const usuario = (id, correo, rol) => { const sal = crypto.randomBytes(16).toString('hex'); return { id, nombre: id, correo, rol, sal, hash: crypto.scryptSync(CLAVE, sal, 64).toString('hex'), creado: new Date().toISOString() }; };

test('una cortesía pedida como descuento del 100 % queda registrada sin cobro al aprobarse; un descuento menor sigue igual', async t => {
  const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cortesia-')), PORT = 3900 + Math.floor(Math.random() * 90);
  fs.writeFileSync(path.join(DATA, 'usuarios.json'), JSON.stringify([usuario('dueno', 'd@prueba.test', 'dueno'), usuario('encargado', 'e@prueba.test', 'encargado')]));
  const srv = spawn(process.execPath, [path.join(__dirname, '../server/index.js')], { env: Object.assign({}, process.env, { MOTOLAVADO_DATA: DATA, PORT: String(PORT), TASA_URL: 'http://127.0.0.1:1/', CAMARA_FTP_CLAVE: '', ANTHROPIC_API_KEY: '' }), stdio: 'ignore' });
  t.after(() => srv.kill());
  const base = 'http://127.0.0.1:' + PORT;
  for (let i = 0; ; i++) { try { await fetch(base + '/health'); break; } catch (e) { if (i > 100) throw e; await new Promise(r => setTimeout(r, 100)); } }
  const entrar = async correo => (await fetch(base + '/api/entrar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ correo, clave: CLAVE }) })).headers.get('set-cookie').split(';')[0];
  const [dueno, enc] = [await entrar('d@prueba.test'), await entrar('e@prueba.test')];
  const pedir = async (cookie, ruta, cuerpo) => { const r = await fetch(base + ruta, { method: cuerpo ? 'POST' : 'GET', headers: { cookie, 'content-type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) }); return r.json(); };
  const moto = (placa, pct) => ({ tipo: 'descuento', pct, motivo: 'cortesía de la casa', telefono: '04140000000', cliente: 'Prueba', placa, lavador: 'Keive', servicios: [{ id: 'lp', nombre: 'Lavado moto pequeña', precio: 5 }] });

  const gratis = await pedir(enc, '/api/autorizaciones', moto('AK8B96P', 100)), parcial = await pedir(enc, '/api/autorizaciones', moto('AB123CD', 20));
  assert.equal((await pedir(enc, '/api/dia')).ventas.length, 0, 'sin aprobar no hay factura');
  await pedir(dueno, '/api/autorizaciones/decidir', { id: gratis.id, aprobar: true });
  await pedir(dueno, '/api/autorizaciones/decidir', { id: parcial.id, aprobar: true });
  const ventas = (await pedir(enc, '/api/dia')).ventas;
  assert.deepEqual(ventas.map(v => [v.placa, v.total, v.tipo, v.estado]), [['AK8B96P', 0, 'autorizado', 'pagada']], 'el 100 % se factura sin cobro; el 20 % se cobra después, como siempre');
});
