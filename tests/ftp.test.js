'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const ftp = require('../server/ftp.js');

test('jpegCompleto: acepta JPEG con SOI (FF D8) y EOI (FF D9) y rechaza archivos truncados', () => {
  assert.equal(ftp.jpegCompleto(Buffer.from([0xff, 0xd8]), Buffer.from([0x00, 0xff, 0xd9])), true);
  assert.equal(ftp.jpegCompleto(Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xd9, 0x00, 0x00])), true);
  assert.equal(ftp.jpegCompleto(Buffer.from([0xff, 0xd8]), Buffer.from([0x12, 0x34, 0x56, 0x78])), false);
  assert.equal(ftp.jpegCompleto(Buffer.from([0x00, 0x00]), Buffer.from([0xff, 0xd9])), false);
});

async function subirFtp(puerto, nombre, datos) {
  return new Promise((ok, mal) => {
    const s = net.connect(puerto, '127.0.0.1');
    let paso = 0, buf = '', respFinal = '';
    const enviar = l => s.write(l + '\r\n');
    s.on('error', mal);
    s.on('data', d => {
      buf += d.toString('latin1');
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const linea = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (paso === 0 && linea.startsWith('220')) { paso = 1; enviar('USER anonymous'); }
        else if (paso === 1 && linea.startsWith('331')) { paso = 2; enviar('PASS x'); }
        else if (paso === 2 && linea.startsWith('230')) { paso = 3; enviar('EPSV'); }
        else if (paso === 3 && linea.startsWith('229')) {
          paso = 4;
          const pDatos = Number(/\|\|\|(\d+)\|/.exec(linea)[1]);
          const dc = net.connect(pDatos, '127.0.0.1', () => {
            enviar('STOR ' + nombre);
          });
          dc.on('error', () => {});
          s._dc = dc;
        } else if (paso === 4 && linea.startsWith('150')) {
          paso = 5;
          s._dc.end(datos);
        } else if (paso === 5 && /^(226|451|552)/.test(linea)) {
          respFinal = linea;
          enviar('QUIT');
          s.end();
          ok(respFinal);
        }
      }
    });
  });
}

test('FTP descarta fotos JPEG cortadas a medias y acepta fotos JPEG completas', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motolavado-ftp-'));
  const recibidas = [];
  const srv = ftp.crear({
    dir, anonimo: true, puerto: 0, rango: [31000, 31050],
    alRecibir: (nombre, ruta, n) => recibidas.push({ nombre, ruta, n }),
  });
  await new Promise(ok => srv.once('listening', ok));
  const puerto = srv.address().port;
  try {
    const cortada = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(2000, 0xaa)]);
    const r1 = await subirFtp(puerto, 'cortada.jpg', cortada);
    assert.match(r1, /^451/);
    assert.equal(recibidas.length, 0);
    assert.equal(fs.existsSync(path.join(dir, 'cortada.jpg')), false);

    const completa = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(2000, 0xbb), Buffer.from([0xff, 0xd9])]);
    const r2 = await subirFtp(puerto, 'completa.jpg', completa);
    assert.match(r2, /^226/);
    assert.equal(recibidas.length, 1);
    assert.equal(recibidas[0].nombre, 'completa.jpg');
    assert.equal(fs.existsSync(path.join(dir, 'completa.jpg')), true);
  } finally {
    srv.close();
  }
});
