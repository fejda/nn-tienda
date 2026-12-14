import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarPorCodigo } from '../src/lib/catalogo.ts';

// Respuestas simuladas de las bases de códigos (no se sale a internet en las pruebas)
function simular(respuestas: Record<string, unknown>) {
  const original = globalThis.fetch;
  const pedidos: string[] = [];
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    pedidos.push(u);
    const clave = Object.keys(respuestas).find((k) => u.includes(k));
    const cuerpo = clave ? respuestas[clave] : { status: 0 };
    return new Response(JSON.stringify(cuerpo), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { pedidos, restaurar: () => { globalThis.fetch = original; } };
}

test('código en Open Food Facts: trae nombre, marca, tamaño y foto', async () => {
  const s = simular({
    'openfoodfacts.org/api': { status: 1, product: { product_name: 'Leche entera', brands: 'Alpina', quantity: '200 ml',
      image_front_small_url: 'https://images.openfoodfacts.org/images/products/770/200/104/5204/front_es.3.200.jpg' } },
  });
  try {
    const r = await buscarPorCodigo('7702001045204');
    assert.equal(r?.[0].nombre, 'Leche entera Alpina 200 ml');
    assert.ok(r?.[0].imagenUrl?.startsWith('https://images.openfoodfacts.org/'));
    assert.ok(!s.pedidos.some((u) => u.includes('upcitemdb')), 'si lo encuentra no consulta UPCitemdb');
  } finally { s.restaurar(); }
});

test('si las bases abiertas no lo tienen, toma solo el nombre de UPCitemdb', async () => {
  const s = simular({
    'upcitemdb.com': { code: 'OK', items: [{ ean: '7702010921513', title: 'Jabón Protex Macadamia 3 x 120 g', brand: 'Protex',
      images: ['https://otro-sitio.example/foto.jpg'] }] },
  });
  try {
    const r = await buscarPorCodigo('7702010921513');
    assert.equal(r?.[0].fuente, 'UPCitemdb');
    assert.equal(r?.[0].nombre, 'Jabón Protex Macadamia 3 x 120 g');
    assert.equal(r?.[0].imagenUrl, null, 'no copia fotos de sitios no permitidos');
  } finally { s.restaurar(); }
});

test('código que nadie tiene: lista vacía (se escribe a mano con la imagen por defecto)', async () => {
  const s = simular({ 'upcitemdb.com': { code: 'OK', items: [] } });
  try {
    assert.deepEqual(await buscarPorCodigo('7700552000314'), []);
  } finally { s.restaurar(); }
});
