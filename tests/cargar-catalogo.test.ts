import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
// @ts-expect-error: script de Node sin tipos
import { filaAProducto, leerCsv, paraBuscar } from '../scripts/cargar-catalogo.mjs';

const col = { code: 0, product_name: 1, brands: 2, quantity: 3, countries_tags: 4, image_url: 5, image_small_url: 6 };

test('toma productos de Colombia o con código 770, con foto solo de sitios permitidos', () => {
  const ok = filaAProducto(['7702001043209', 'Leche entera', 'Alpina,Otra', '1 L', 'en:colombia',
    'https://images.openfoodfacts.org/images/products/770/x.400.jpg', ''], col, 'Open Food Facts');
  assert.equal(ok.nombre, 'Leche entera');
  assert.equal(ok.marca, 'Alpina');
  assert.equal(ok.busqueda, 'leche entera alpina');
  assert.match(ok.imagen, /^https:\/\/images\.openfoodfacts\.org\//);
  const importado = filaAProducto(['3017620422003', 'Nutella', 'Ferrero', '', 'en:france,en:colombia', 'https://otro.com/a.jpg', ''], col, 'Open Food Facts');
  assert.equal(importado.imagen, null);
  assert.equal(filaAProducto(['3017620422999', 'Solo Francia', '', '', 'en:france', '', ''], col, 'Open Food Facts'), null);
  assert.equal(filaAProducto(['7709999999999', '', '', '', '', '', ''], col, 'Open Food Facts'), null);
  assert.equal(filaAProducto(['abc', 'Mal', '', '', 'en:colombia', '', ''], col, 'Open Food Facts'), null);
});

test('lee el CSV comprimido por partes', async () => {
  const csv = 'code\tproduct_name\tcountries_tags\tbrands\tquantity\timage_url\timage_small_url\n'
    + '7702310020434\tJabón Rey\ten:colombia\tRey\t300 g\t\t\n'
    + '1234567890123\tOtro\ten:spain\t\t\t\t\n';
  const cuerpo = new Response(gzipSync(Buffer.from(csv))).body;
  const vistos: { codigo: string }[] = [];
  const lineas = await leerCsv(cuerpo, 'Open Beauty Facts', async (p: { codigo: string }) => { vistos.push(p); });
  assert.equal(lineas, 3);
  assert.deepEqual(vistos.map((p) => p.codigo), ['7702310020434']);
  assert.equal(paraBuscar('Jabón Ñandú'), 'jabon nandu');
});
