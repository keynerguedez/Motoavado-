'use strict';
// Cortesías: una solicitud sin cobro (regalo o descuento del 100 %) queda facturada al aprobarla. Arranca el servidor con datos temporales; sin internet.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { spawn } = require('child_process');

const CLAVE = 'prueba-local-123';
const usuario = (id, correo, rol) => { const sal = crypto.randomBytes(16).toString('hex'); return { id, nombre: id, correo, rol, sal, hash: crypto.scryptSync(CLAVE, sal, 64).toString('hex'), creado: new Date().toISOString() }; };

async function montar(t) {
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
  return { dueno, enc, pedir, moto };
}

test('una cortesía pedida como descuento del 100 % queda registrada sin cobro al aprobarse; un descuento menor sigue igual', async t => {
  const { dueno, enc, pedir, moto } = await montar(t);
  const gratis = await pedir(enc, '/api/autorizaciones', moto('AK8B96P', 100)), parcial = await pedir(enc, '/api/autorizaciones', moto('AB123CD', 20));
  assert.equal((await pedir(enc, '/api/dia')).ventas.length, 0, 'sin aprobar no hay factura');
  await pedir(dueno, '/api/autorizaciones/decidir', { id: gratis.id, aprobar: true });
  await pedir(dueno, '/api/autorizaciones/decidir', { id: parcial.id, aprobar: true });
  const ventas = (await pedir(enc, '/api/dia')).ventas;
  assert.deepEqual(ventas.map(v => [v.placa, v.total, v.tipo, v.estado]), [['AK8B96P', 0, 'autorizado', 'pagada']], 'el 100 % se factura sin cobro; el 20 % se cobra después, como siempre');
});

test('solicitudes en espera: no se repiten, se cobran una sola vez y las ya facturadas se marcan', async t => {
  const { dueno, enc, pedir, moto } = await montar(t);
  const una = await pedir(enc, '/api/autorizaciones', moto('AB123CD', 20));
  assert.match((await pedir(enc, '/api/autorizaciones', moto('AB123CD', 100))).error, /en espera/, 'tocar varias veces no crea otra');
  await pedir(dueno, '/api/autorizaciones/decidir', { id: una.id, aprobar: true });
  assert.match((await pedir(enc, '/api/autorizaciones', moto('AB123CD', 20))).error, /sin cobrar/);
  assert.equal((await pedir(enc, '/api/autorizaciones'))[0].facturada, false);
  const factura = cid => ({ telefono: '04140000000', cliente: 'Prueba', placa: 'AB123CD', servicios: [{ id: 'lp', nombre: 'Lavado moto pequeña', precio: 5 }], total: 4, descuento: '20%', metodo: 'Efectivo $', moneda: '$', monto: 4, autId: una.id, cid });
  const v = await pedir(enc, '/api/ventas', factura('envio-uno'));
  assert.ok(v.ok);
  assert.equal((await pedir(enc, '/api/ventas', factura('envio-uno'))).num, v.num, 'el reintento de la misma factura no se duplica');
  assert.match((await pedir(enc, '/api/ventas', factura('envio-dos'))).error, /ya fue cobrada/);
  const a = (await pedir(enc, '/api/autorizaciones'))[0];
  assert.deepEqual([a.num, a.facturada], [v.num, true]);
  assert.equal((await pedir(enc, '/api/dia')).ventas.length, 1);
  // Una factura de la misma moto hecha por fuera de la solicitud (como las anteriores a este cambio) también la da por facturada.
  const otra = await pedir(enc, '/api/autorizaciones', moto('XY987ZT', 50));
  await pedir(dueno, '/api/autorizaciones/decidir', { id: otra.id, aprobar: true });
  await pedir(enc, '/api/ventas', Object.assign(factura('envio-tres'), { placa: 'XY987ZT', autId: undefined }));
  assert.equal((await pedir(enc, '/api/autorizaciones')).find(x => x.id === otra.id).facturada, true);
});
