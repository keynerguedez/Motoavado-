'use strict';
// Facturas anteriores: buscarlas y armar su nota de entrega con los datos guardados, para reenviarla al cliente.
const MAX = 40;
const limpia = p => String(p || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const sinTildes = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = n => n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usd = n => '$' + n.toFixed(2);
// Solo se reenvía la nota de una factura cobrada y normal (las garantías y regalos no la mandan).
const reenviable = v => v.estado !== 'pendiente' && (v.tipo || 'normal') === 'normal' && !!v.telefono;

// Hace falta un texto (placa, teléfono o nombre) o un día: no se listan todas las facturas.
function buscar(ventas, q, dia) {
  q = String(q || '').trim().slice(0, 60);
  dia = /^\d{4}-\d{2}-\d{2}$/.test(dia || '') ? dia : '';
  if (!dia && q.length < 3) return { error: 'Escribe al menos 3 letras de la placa, el teléfono o el nombre, o elige una fecha.' };
  const placa = limpia(q), tel = /^[\d\s()+.-]+$/.test(q) ? q.replace(/\D/g, '') : '', nombre = sinTildes(q);
  const l = ventas.filter(v => !v.ejemplo && (!dia || v.dia === dia) && (!q
    || (placa.length >= 3 && limpia(v.placa).includes(placa)) || (tel.length >= 4 && String(v.telefono || '').includes(tel)) || (q.length >= 3 && sinTildes(v.cliente).includes(nombre))))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  return { mas: Math.max(0, l.length - MAX), items: l.slice(0, MAX).map(v => ({ id: v.id, dia: v.dia, fecha: v.fecha, num: v.num, placa: v.placa || '', cliente: v.cliente || '', telefono: v.telefono || '',
    servicios: (v.servicios || []).map(s => s.nombre), total: Number(v.total) || 0, estado: v.estado === 'pendiente' ? 'pendiente' : 'pagada', tipo: v.tipo || 'normal', reenviable: reenviable(v) })) };
}

// Los datos de la nota tal como se cobró: montos en bolívares con la tasa de ese día y la fecha de la factura.
function datosNota(v) {
  const total = Number(v.total) || 0, tasa = Number(v.tasa) > 0 ? Number(v.tasa) : 0;
  const enBs = n => tasa ? 'Bs ' + fmt(n * tasa) : usd(n);
  const recibido = (metodo, moneda, monto, dolares) => {
    const cur = moneda || (metodo === 'Pago móvil' || metodo === 'Efectivo Bs' ? 'Bs' : metodo === 'Binance' ? 'USDT' : '$');
    if (cur === 'Bs') return monto > 0 ? 'Bs ' + fmt(monto) : enBs(dolares);
    if (cur === 'USDT') return fmt(monto > 0 ? monto : dolares) + ' USDT';
    return usd(monto > 0 ? monto : dolares);
  };
  const partes = v.pagos && v.pagos.length ? v.pagos : null;
  const servicios = (v.servicios || []).map(s => ({ nombre: s.nombre, precio: enBs(Number(s.precio) || 0) }));
  const descuento = (v.servicios || []).reduce((a, s) => a + (Number(s.precio) || 0), 0) - total;
  if (descuento > 0.004) servicios.push({ nombre: 'Descuento' + (v.descuento ? ' ' + v.descuento : ''), precio: '- ' + enBs(descuento) });
  return { num: String(v.num).padStart(3, '0'), fecha: new Date(v.fecha).toLocaleString('es-VE', { timeZone: 'America/Caracas', dateStyle: 'short', timeStyle: 'short' }),
    cliente: v.cliente && v.cliente !== 'Sin nombre' ? v.cliente : '', placa: v.sinPlaca ? 'SIN PLACA' : v.placa, modelo: v.modelo || '', servicios, total: enBs(total),
    pagado: partes ? partes.map(p => p.metodo + ' ' + recibido(p.metodo, p.moneda, Number(p.monto), Number(p.usd) || 0)).join(' + ') : recibido(v.metodo, v.moneda, Number(v.monto), total),
    metodo: partes ? 'pago dividido' : v.metodo || '', ref: v.ref || '' };
}
module.exports = { buscar, datosNota, reenviable };
