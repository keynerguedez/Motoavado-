'use strict';
// Pruebas de las facturas anteriores (server/notas.js): búsqueda y datos de la nota que se reenvía. Datos inventados.
const test = require('node:test');
const assert = require('node:assert/strict');
const { buscar, datosNota } = require('../server/notas.js');

const V = (num, extra) => Object.assign({ id: 'id' + num, num, dia: '2026-11-0' + num, fecha: '2026-11-0' + num + 'T14:30:00.000Z', placa: 'AB12' + num + 'CD', cliente: 'José Pérez', telefono: '0414000000' + num, servicios: [{ nombre: 'Lavado', precio: 5 }], total: 5, estado: 'pagada', tipo: 'normal', metodo: 'Efectivo $', moneda: '$', monto: 5, tasa: 1000 }, extra);
const VENTAS = [V(1), V(2, { cliente: 'Ana', estado: 'pendiente' }), V(3, { cliente: 'Luis', tipo: 'garantia', total: 0 }), V(4, { cliente: 'Ejemplo', ejemplo: true })];

test('facturas anteriores: se buscan por placa, teléfono, nombre o fecha, y no se listan todas', () => {
  assert.match(buscar(VENTAS, '', '').error, /al menos 3/);
  assert.match(buscar(VENTAS, 'ab', 'ayer').error, /al menos 3/);
  assert.deepEqual(buscar(VENTAS, 'ab121', '').items.map(v => v.num), [1]);
  assert.deepEqual(buscar(VENTAS, '0414-0000002', '').items.map(v => v.num), [2]);
  assert.deepEqual(buscar(VENTAS, 'jose perez', '').items.map(v => v.num), [1], 'sin importar tildes');
  assert.deepEqual(buscar(VENTAS, '', '2026-11-03').items.map(v => v.num), [3]);
  assert.deepEqual(buscar(VENTAS, 'AB12', '').items.map(v => v.num), [3, 2, 1], 'las más nuevas primero y sin los datos de ejemplo');
  assert.deepEqual(buscar(VENTAS, 'AB12', '').items.map(v => v.reenviable), [false, false, true]);
  const muchas = buscar(Array.from({ length: 45 }, () => V(1)), 'AB121', '');
  assert.deepEqual([muchas.items.length, muchas.mas], [40, 5]);
});

test('facturas anteriores: la nota lleva la fecha y la tasa de la factura, el descuento y el pago recibido', () => {
  const n = datosNota(V(1, { total: 4, descuento: '20%', metodo: 'Pago móvil', moneda: 'Bs', monto: 4000, ref: '1234' }));
  assert.equal(n.num, '001'); assert.match(n.fecha, /1\/11\/26|01\/11\/26/);
  assert.deepEqual(n.servicios, [{ nombre: 'Lavado', precio: 'Bs 5.000,00' }, { nombre: 'Descuento 20%', precio: '- Bs 1.000,00' }]);
  assert.deepEqual([n.total, n.pagado, n.metodo, n.ref], ['Bs 4.000,00', 'Bs 4.000,00', 'Pago móvil', '1234']);
  const mixto = datosNota(V(1, { metodo: 'Mixto', pagos: [{ metodo: 'Efectivo $', moneda: '$', monto: 2, usd: 2 }, { metodo: 'Binance', moneda: 'USDT', monto: 3, usd: 3 }] }));
  assert.deepEqual([mixto.pagado, mixto.metodo], ['Efectivo $ $2.00 + Binance 3,00 USDT', 'pago dividido']);
  assert.equal(datosNota(V(1, { tasa: null })).total, '$5.00', 'sin tasa guardada, en dólares');
});
