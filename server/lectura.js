'use strict';
// Moto Lavado · integración externa de solo lectura (ej. Jarvis / tableros).
// Autentica únicamente por Bearer token (LECTURA_API_TOKEN en vault/.env, mín. 24 caracteres).
// Solo permite consultas GET en una lista explícita de rutas: nunca modifica datos,
// nunca accede a nómina, usuarios, WhatsApp, consumo de IA ni al asistente.
const crypto = require('crypto');

const RUTAS_LECTURA = new Set([
  '/api/lectura/resumen',
  '/api/dia',
  '/api/semana',
  '/api/mes',
  '/api/cierre',
  '/api/camara',
  '/api/camara/historial',
  '/api/camara/pendientes',
  '/api/clientes',
  '/api/tasa',
  '/api/ventas/buscar',
]);

function tokenValido(req, esperado) {
  const t = String(esperado != null ? esperado : (process.env.LECTURA_API_TOKEN || '')).trim();
  if (t.length < 24) return false;
  const m = /^Bearer\s+(.+)$/i.exec(String((req && req.headers && req.headers.authorization) || '').trim());
  if (!m) return false;
  const a = Buffer.from(m[1]), b = Buffer.from(t);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function rutaPermitida(ruta) {
  return RUTAS_LECTURA.has(ruta);
}

function usuarioLectura() {
  return {
    id: 'integracion-lectura',
    nombre: 'Integración (solo lectura)',
    rol: 'lectura',
    soloLectura: true,
    permisos: ['tablet', 'clientes', 'admin', 'vigilante'],
  };
}

function redondear(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function resumirVentas(ventas) {
  const reales = (ventas || []).filter(v => v && !v.ejemplo && !v.anulada);
  const porMetodo = {}, porLavador = {}, porServicio = {};
  let totalUsd = 0, pagadas = 0, pendientes = 0, garantias = 0, regalos = 0;
  for (const v of reales) {
    const t = Number(v.total) || 0;
    totalUsd += t;
    if (v.estado === 'pendiente') pendientes++; else pagadas++;
    if (v.tipo === 'garantia') garantias++;
    else if (v.tipo === 'autorizado') regalos++;

    if (Array.isArray(v.pagos) && v.pagos.length) {
      for (const p of v.pagos) {
        const k = p.metodo || 'Otro';
        porMetodo[k] = redondear((porMetodo[k] || 0) + (Number(p.usd) || 0));
      }
    } else {
      const k = v.metodo || 'Otro';
      porMetodo[k] = redondear((porMetodo[k] || 0) + t);
    }

    const lav = v.lavador || 'Sin asignar';
    if (!porLavador[lav]) porLavador[lav] = { motos: 0, totalUsd: 0 };
    porLavador[lav].motos++;
    porLavador[lav].totalUsd = redondear(porLavador[lav].totalUsd + t);

    for (const s of (v.servicios || [])) {
      const sn = s.nombre || 'Servicio';
      porServicio[sn] = (porServicio[sn] || 0) + 1;
    }
  }
  return {
    cantidad: reales.length,
    totalUsd: redondear(totalUsd),
    pagadas,
    pendientes,
    garantias,
    regalos,
    porMetodo,
    porLavador,
    porServicio,
  };
}

function construirResumen({ dia, ventasDia, ventasMes, mes, semana, tasa, camaraPublico, pendientes, cierreCamara }) {
  const vMes = (ventasMes || []).filter(v => v && !v.ejemplo && !v.anulada);
  return {
    sistema: 'motolavado',
    dia,
    generado: new Date().toISOString(),
    tasa: tasa ? { valor: tasa.valor, consultada: tasa.consultada } : null,
    ventasDia: resumirVentas(ventasDia),
    mes: {
      mes,
      cantidad: vMes.length,
      totalUsd: redondear(vMes.reduce((s, v) => s + (Number(v.total) || 0), 0)),
    },
    semana: semana || [],
    puentes: ((camaraPublico && camaraPublico.puentes) || []).map(p => ({
      puente: p.n,
      estado: p.estado,
      placa: p.placa || '',
      parcial: p.parcial || '',
      factura: p.num || null,
    })),
    camaraContacto: (camaraPublico && camaraPublico.contacto) || null,
    pendientesFacturar: pendientes || { n: 0, items: [] },
    cierreCamara: cierreCamara ? {
      motosReales: cierreCamara.reales,
      motosConFactura: cierreCamara.motosConFactura,
      motosSinFactura: cierreCamara.motosSinFactura,
      facturasSinMoto: (cierreCamara.facturasSinMoto || []).length,
      validadas: cierreCamara.validadas,
      pendientesValidar: (cierreCamara.pendientes || []).length,
    } : null,
  };
}

module.exports = { RUTAS_LECTURA, tokenValido, rutaPermitida, usuarioLectura, resumirVentas, construirResumen };
