import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { leerNumeroFlexible, leerFecha } from '../src/lib/facturas/numeros.ts';
import { analizarTextoFactura, leerLineaProducto } from '../src/lib/facturas/texto.ts';
import { adivinarMapeo, filasDesdeTabla, leerCsv } from '../src/lib/facturas/tabla.ts';
import { leerFacturaXml } from '../src/lib/facturas/xml.ts';
import { leerArchivoFactura } from '../src/lib/facturas/archivo.ts';

const fixture = (n: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${n}`, import.meta.url)));

test('números y fechas como vienen en las facturas', () => {
  assert.equal(leerNumeroFlexible('12.500'), 12500);
  assert.equal(leerNumeroFlexible('$ 1.234.567'), 1234567);
  assert.equal(leerNumeroFlexible('12,500.00'), 12500);
  assert.equal(leerNumeroFlexible('12.500,50'), 12500.5);
  assert.equal(leerNumeroFlexible('1,5'), 1.5);
  assert.equal(leerFecha('03/2027'), '2027-03-31');
  assert.equal(leerFecha('15/03/2027'), '2027-03-15');
  assert.equal(leerFecha('MAR-2027'), '2027-03-31');
  assert.equal(leerFecha('2027-02'), '2027-02-28');
});

test('renglón de producto en texto', () => {
  const a = leerLineaProducto('2 Loratadina 10 mg x 10 4.500 9.000');
  assert.equal(a?.descripcion, 'Loratadina 10 mg x 10');
  assert.equal(a?.cantidad, 2);
  assert.equal(a?.costoUnitario, 4500);
  const b = leerLineaProducto('7702057071234 ACETAMINOFEN 500MG X 100 TAB MK 10 12.500 125.000');
  assert.equal(b?.codigo, '7702057071234');
  assert.equal(b?.cantidad, 10);
  assert.equal(b?.total, 125000);
  const c = leerLineaProducto('3 CJ Amoxicilina 500 mg cap x 50 LOTE 2304A VTO 11/2027 35.000 105.000');
  assert.equal(c?.lote, '2304A');
  assert.equal(c?.vencimiento, '2027-11-30');
  assert.equal(c?.cantidad, 3);
  assert.equal(leerLineaProducto('SUBTOTAL 276.500'), null);
});

test('encabezado y renglones de una factura en texto', () => {
  const f = analizarTextoFactura(
    'DISTRIBUIDORA FARMACEUTICA DEL SUR S.A.S.\nNIT 900.123.456-7\nFACTURA ELECTRONICA DE VENTA No. FE-10234\nFecha: 10/12/2026\nCANT DESCRIPCION VR UNIT VR TOTAL\n2 Loratadina 10 mg x 10 4.500 9.000\n1 Suero oral 500 ml 3.200 3.200\nTOTAL A PAGAR 12.200',
  );
  assert.equal(f.proveedor, 'DISTRIBUIDORA FARMACEUTICA DEL SUR S.A.S.');
  assert.equal(f.numero, 'FE-10234');
  assert.equal(f.fecha, '2026-12-10');
  assert.equal(f.total, 12200);
  assert.equal(f.filas.length, 2);
});

test('CSV con encabezados', () => {
  const tabla = leerCsv('Producto;Cantidad;Costo;Lote;Vence\n"Jabón Rey 300 g";12;2.300;;\nGasa estéril x 10;5;1.800;G1;12/2028\nTotal;;;;\n');
  const mapeo = adivinarMapeo(tabla);
  const filas = filasDesdeTabla(tabla, mapeo);
  assert.equal(filas.length, 2);
  assert.equal(filas[0].descripcion, 'Jabón Rey 300 g');
  assert.equal(filas[0].costoUnitario, 2300);
  assert.equal(filas[1].lote, 'G1');
  assert.equal(filas[1].vencimiento, '2028-12-31');
});

test('factura electrónica DIAN (XML)', () => {
  const f = leerFacturaXml(new TextDecoder().decode(fixture('factura-dian.xml')));
  assert.equal(f.proveedor, 'COOPERATIVA DE DROGUISTAS EJEMPLO');
  assert.equal(f.numero, 'SETP990000123');
  assert.equal(f.fecha, '2026-12-09');
  assert.equal(f.filas.length, 2);
  assert.equal(f.filas[0].codigo, '7702045123456');
  assert.equal(f.filas[0].costoUnitario, 11900); // con IVA
  assert.equal(f.filas[1].lote, 'AX12');
  assert.equal(f.filas[1].vencimiento, '2027-06-30');
});

test('archivos: Excel, PDF y XML', async () => {
  const x = await leerArchivoFactura(fixture('compra.xlsx'), 'compra.xlsx');
  assert.ok(x.ok && x.tipo === 'tabla');
  if (x.ok && x.tipo === 'tabla') {
    const filas = filasDesdeTabla(x.tabla, x.mapeo);
    assert.equal(filas.length, 3);
    assert.equal(filas[0].codigo, '7702057071234');
    assert.equal(filas[0].vencimiento, '2027-08-31');
    assert.equal(filas[2].costoUnitario, 3200);
  }
  const p = await leerArchivoFactura(fixture('compra.pdf'), 'compra.pdf');
  assert.ok(p.ok && p.tipo === 'factura');
  if (p.ok && p.tipo === 'factura') {
    assert.equal(p.factura.numero, 'LE-5521');
    assert.equal(p.factura.filas.length, 2);
    assert.equal(p.factura.filas[1].lote, 'IB77');
  }
  const m = await leerArchivoFactura(fixture('factura-dian.xml'), 'f.xml');
  assert.ok(m.ok && m.tipo === 'factura' && m.factura.filas.length === 2);
  const foto = await leerArchivoFactura(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'a.jpg');
  assert.equal(foto.ok, false);
});

import { buscarCoincidencia, parecido, precioSugerido } from '../src/lib/facturas/coincidencias.ts';

test('coincidencias con el inventario', () => {
  const inv = [
    { id: 1, nombre: 'Acetaminofén 500 mg tabletas', codigoBarras: '7702057071234', codigoBarrasCaja: '17702057071231', principioActivo: null },
    { id: 2, nombre: 'Acetaminofén 1 g tabletas', codigoBarras: null, codigoBarrasCaja: null, principioActivo: null },
    { id: 3, nombre: 'Jabón Rey 300 g', codigoBarras: null, codigoBarrasCaja: null, principioActivo: null },
    { id: 4, nombre: 'Dolex forte', codigoBarras: null, codigoBarrasCaja: null, principioActivo: 'Acetaminofén 500 mg + Cafeína 65 mg' },
  ];
  assert.equal(buscarCoincidencia({ descripcion: 'x', codigo: '7702057071234' }, inv).mejor?.id, 1);
  assert.equal(buscarCoincidencia({ descripcion: 'x', codigo: '17702057071231' }, inv).mejor?.porEmpaque, true);
  assert.equal(buscarCoincidencia({ descripcion: 'ACETAMINOFEN 500MG X 100 TAB', codigo: null }, inv).mejor?.id, 1);
  assert.equal(buscarCoincidencia({ descripcion: 'JABON REY 300G', codigo: null }, inv).mejor?.id, 3);
  assert.equal(buscarCoincidencia({ descripcion: 'Shampoo anticaspa 400 ml', codigo: null }, inv).mejor, null);
  assert.ok(parecido('Acetaminofen 500 mg', 'Acetaminofén 1 g') < 0.5);
  assert.equal(precioSugerido(1_000_000, 30), 1_300_000);
  assert.equal(precioSugerido(123_400, 30), 165_000);
});
