import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aNumero, leerCantidad, leerDinero, resumenErrores } from '../src/app/(app)/productos/campos.ts';
import { detectarTipoImagen, tamanoLegible } from '../src/lib/imagenes.ts';

test('lee pesos con punto de miles y coma decimal', () => {
  assert.equal(aNumero('1.800'), 1800);
  assert.equal(aNumero('$ 1800,50'), 1800.5);
  assert.ok(Number.isNaN(aNumero('12abc')));
});

test('los errores de dinero dicen qué campo y por qué', () => {
  assert.deepEqual(leerDinero('', 'el precio por unidad'), { ok: false, error: 'Escribe el precio por unidad.' });
  const letras = leerDinero('mil', 'el precio por unidad');
  assert.ok(!letras.ok && letras.error.startsWith('"mil" no es un valor válido para el precio por unidad'));
  const cero = leerDinero('0', 'el precio por unidad', { mayorQueCero: true });
  assert.ok(!cero.ok && cero.error === 'El precio por unidad no puede ser 0.');
  assert.deepEqual(leerDinero('', 'el costo', { siVacio: 0 }), { ok: true, valor: 0 });
});

test('las unidades no aceptan decimales y lo dicen', () => {
  const r = leerCantidad('2,5', 'las unidades sueltas', { entero: true });
  assert.ok(!r.ok && r.error === 'Escribe las unidades sueltas en números enteros, sin coma; escribiste 2,5.');
  assert.deepEqual(leerCantidad('2,5', 'la cantidad disponible', { entero: false }), { ok: true, valor: 2500 });
});

test('el resumen nombra los campos con error', () => {
  assert.equal(resumenErrores({ precioUnidad: 'x', umbral: 'y' }), 'No se guardó. Revisa: Precio por unidad y Avisarme cuando queden.');
});

test('reconoce fotos por su contenido, no por el nombre', () => {
  assert.equal(detectarTipoImagen(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(detectarTipoImagen(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ')), 'image/webp');
  assert.equal(detectarTipoImagen(new TextEncoder().encode('<svg onload=alert(1)>')), null);
  assert.equal(tamanoLegible(2_411_724), '2,3 MB');
});
