import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leerMargen, margenDe, pesosParaCampo, precioConGanancia, textoMargen } from '../src/lib/ganancia.ts';

test('precio con ganancia: costo + %, redondeado hacia arriba a $50', () => {
  assert.equal(precioConGanancia(100000, 30), 130000);   // $1.000 + 30 % = $1.300
  assert.equal(precioConGanancia(12000, 40), 20000);     // $120 + 40 % = $168 -> $200 (no hay monedas de menos de $50)
  assert.equal(precioConGanancia(1200000, 40), 1680000); // caja de $12.000 -> $16.800
});

test('el % que deja un precio', () => {
  assert.equal(margenDe(100000, 130000), 30);
  assert.equal(margenDe(45000, 65000), 44.4);
  assert.equal(margenDe(0, 65000), null);
});

test('leer y mostrar el %', () => {
  assert.equal(leerMargen('30'), 30);
  assert.equal(leerMargen('28,5 %'), 28.5);
  assert.equal(leerMargen(''), null);
  assert.ok(Number.isNaN(leerMargen('abc')));
  assert.ok(Number.isNaN(leerMargen('2000')));
  assert.equal(textoMargen(28.5), '28,5');
  assert.equal(pesosParaCampo(185000), '1850');
});
