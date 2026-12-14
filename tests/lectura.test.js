'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lectura = require('../server/lectura.js');

test('tokenValido exige token >= 24 caracteres y coincidencia exacta por Bearer', () => {
  const tk = 'a'.repeat(32);
  assert.equal(lectura.tokenValido({ headers: { authorization: 'Bearer ' + tk } }, tk), true);
  assert.equal(lectura.tokenValido({ headers: { authorization: 'Bearer ' + 'b'.repeat(32) } }, tk), false);
  assert.equal(lectura.tokenValido({ headers: { authorization: 'Bearer corto' } }, 'corto'), false);
  assert.equal(lectura.tokenValido({ headers: {} }, tk), false);
  assert.equal(lectura.tokenValido({ headers: { authorization: 'Bearer ' + tk } }, ''), false);
});

test('rutaPermitida solo habilita GET de datos operativos y bloquea nómina, usuarios, WhatsApp y consumo de IA', () => {
  assert.equal(lectura.rutaPermitida('/api/lectura/resumen'), true);
  assert.equal(lectura.rutaPermitida('/api/dia'), true);
  assert.equal(lectura.rutaPermitida('/api/mes'), true);
  assert.equal(lectura.rutaPermitida('/api/camara'), true);
  assert.equal(lectura.rutaPermitida('/api/consumo'), false);
  assert.equal(lectura.rutaPermitida('/api/nomina'), false);
  assert.equal(lectura.rutaPermitida('/api/usuarios'), false);
  assert.equal(lectura.rutaPermitida('/api/waqr'), false);
  assert.equal(lectura.rutaPermitida('/api/asistente'), false);
  assert.equal(lectura.rutaPermitida('/api/ventas'), false);
});

test('construirResumen agrupa totales, métodos mixtos, lavadores y métricas de cámara', () => {
  const ventasDia = [
    { num: 1, total: 5, estado: 'pagada', tipo: 'normal', metodo: 'Pago móvil', lavador: 'Darwin', servicios: [{ nombre: 'Lavado' }] },
    { num: 2, total: 10, estado: 'pagada', tipo: 'normal', metodo: 'Mixto', pagos: [{ metodo: 'Efectivo $', usd: 4 }, { metodo: 'Pago móvil', usd: 6 }], lavador: 'Darwin', servicios: [{ nombre: 'Lavado' }, { nombre: 'Encerado' }] },
    { num: 3, total: 0, estado: 'pagada', tipo: 'garantia', metodo: 'Garantía', lavador: 'Keive', servicios: [{ nombre: 'Lavado' }] },
    { num: 4, total: 8, estado: 'pagada', ejemplo: true, metodo: 'Efectivo $', lavador: 'Fake', servicios: [] },
  ];
  const r = lectura.construirResumen({
    dia: '2026-12-14',
    ventasDia,
    ventasMes: ventasDia,
    mes: '2026-12',
    semana: [{ dia: '2026-12-14', etiqueta: 'Lun', n: 3 }],
    tasa: { valor: 1014.04, consultada: '2026-12-14T12:00:00Z' },
    camaraPublico: { contacto: '2026-12-14T12:01:00Z', puentes: [{ n: 1, estado: 'ok', placa: 'AB1C23D', num: 1 }] },
    pendientes: { n: 0, items: [] },
    cierreCamara: { reales: 3, motosConFactura: 3, motosSinFactura: 0, facturasSinMoto: [], validadas: 3, pendientes: [] },
  });
  assert.equal(r.ventasDia.cantidad, 3);
  assert.equal(r.ventasDia.totalUsd, 15);
  assert.equal(r.ventasDia.garantias, 1);
  assert.deepEqual(r.ventasDia.porMetodo, { 'Pago móvil': 11, 'Efectivo $': 4, 'Garantía': 0 });
  assert.deepEqual(r.ventasDia.porLavador.Darwin, { motos: 2, totalUsd: 15 });
  assert.equal(r.mes.cantidad, 3);
  assert.equal(r.mes.totalUsd, 15);
  assert.equal(r.puentes[0].placa, 'AB1C23D');
});
