import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aCentavos, aMilesimas, multiplicar, stockLegible, cajasYSueltas, centavosATexto, pesos,
} from '../src/lib/numeros.ts';

test('el dinero no pierde centavos', () => {
  assert.equal(aCentavos('0.1') + aCentavos('0.2'), 30);
  assert.equal(centavosATexto(180050), '1800.50');
});

test('precio por cantidad a granel se redondea al centavo', () => {
  // 1,5 kg de arroz a $3.200 el kg = $4.800
  assert.equal(multiplicar(aCentavos('3200'), aMilesimas('1.5')), 480000);
  // 3 pastas a $1.800 = $5.400
  assert.equal(multiplicar(180000, 3000), 540000);
});

test('stock en cajas y sueltas', () => {
  assert.deepEqual(cajasYSueltas(41000, 12), { cajas: 3, sueltas: 5 });
  assert.equal(stockLegible(41000, 'UND', 12), '3 cajas + 5 sueltas (41 und)');
  assert.equal(stockLegible(13000, 'UND', 12), '1 caja + 1 suelta (13 und)');
  assert.equal(stockLegible(7000, 'UND', null), '7 und');
  assert.equal(stockLegible(2500, 'KG', null), '2,5 kg');
  assert.equal(stockLegible(25000, 'UND', 10, 'sobre'), '2 sobres + 5 sueltas (25 und)');
});

test('formato de pesos colombianos', () => {
  assert.equal(pesos(180000), '$ 1.800');
});
