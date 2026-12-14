import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buscarPorCodigo, fotosEnInternet, nombreDeTitulo } from '../src/lib/catalogo.ts';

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

test('si nadie lo tiene y hay clave de Brave, toma el nombre de internet', async () => {
  process.env.BRAVE_SEARCH_API_KEY = 'clave-de-prueba';
  const s = simular({
    'openfoodfacts.org/api': {}, 'upcitemdb.com': { code: 'OK', items: [] },
    'api.search.brave.com/res/v1/web': { web: { results: [
      { title: '7702059201027 - Código de barras' },
      { title: 'Azúcar Morena Incauca 500 g - Tiendas D1 | Domicilios' },
    ] } },
  });
  try {
    const r = await buscarPorCodigo('7702059201027');
    assert.equal(r?.[0].fuente, 'Internet (Brave)');
    assert.equal(r?.[0].nombre, 'Azúcar Morena Incauca 500 g');
  } finally { s.restaurar(); delete process.env.BRAVE_SEARCH_API_KEY; }
});

test('fotos de internet: solo miniaturas servidas por Brave, y nada sin clave', async () => {
  assert.equal(await fotosEnInternet('Azúcar morena Incauca'), null);
  process.env.BRAVE_SEARCH_API_KEY = 'clave-de-prueba';
  const s = simular({
    'api.search.brave.com/res/v1/images': { results: [
      { thumbnail: { src: 'https://imgs.search.brave.com/abc/rs:fit:500:0/foto1.jpg' } },
      { thumbnail: { src: 'https://otro-sitio.example/foto.jpg' } },
      { thumbnail: { src: 'https://imgs.search.brave.com/def/rs:fit:500:0/foto2.jpg' } },
    ] },
  });
  try {
    const f = await fotosEnInternet('Azúcar morena Incauca');
    assert.deepEqual(f, ['https://imgs.search.brave.com/abc/rs:fit:500:0/foto1.jpg', 'https://imgs.search.brave.com/def/rs:fit:500:0/foto2.jpg']);
    assert.ok(s.pedidos[0].includes('country=CO'));
  } finally { s.restaurar(); delete process.env.BRAVE_SEARCH_API_KEY; }
});

test('limpia títulos de páginas para sacar el nombre', () => {
  assert.equal(nombreDeTitulo('Leche Alpina Entera 200 ml - Éxito', '7702001045204'), 'Leche Alpina Entera 200 ml');
  assert.equal(nombreDeTitulo('EAN 7702001045204 | Barcode lookup', '7702001045204'), null);
});
