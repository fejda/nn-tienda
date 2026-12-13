import { fechaDeObjeto, leerFecha, leerNumeroFlexible } from './numeros.ts';
import type { FilaFactura } from './tipos.ts';

/**
 * Facturas en Excel o CSV: una tabla con encabezados (Cantidad, Descripción, Valor unitario...).
 * Se adivina qué columna es cada cosa por el nombre del encabezado, y la persona puede corregirlo.
 */

export type Celda = string | number | boolean | Date | null;
export type CampoTabla = 'descripcion' | 'codigo' | 'cantidad' | 'costoUnitario' | 'total' | 'lote' | 'vencimiento';
export type Mapeo = { filaEncabezado: number; columnas: Record<CampoTabla, number | null> };

export const NOMBRE_CAMPO: Record<CampoTabla, string> = {
  descripcion: 'Producto / descripción',
  codigo: 'Código de barras o referencia',
  cantidad: 'Cantidad',
  costoUnitario: 'Valor unitario (costo)',
  total: 'Valor total de la línea',
  lote: 'Lote',
  vencimiento: 'Fecha de vencimiento',
};

const PISTAS: Record<CampoTabla, RegExp> = {
  descripcion: /descrip|producto|nombre|art[ií]culo|detalle|item|concepto|mercanc/i,
  codigo: /c[oó]d|ean|barra|referen|\bref\b|plu|sku|gtin/i,
  cantidad: /cant|unidades|\bund\b|qty|\bcnt\b/i,
  costoUnitario: /unit|v\/?r\.?\s*u|precio|costo|valor\s*u|vlr\.?\s*u|p\.?\s*u/i,
  total: /total|importe|subtotal|valor\s*neto|neto/i,
  lote: /lote|\blot\b/i,
  vencimiento: /venc|vto|expira|caduc|f\.?\s*v/i,
};

const texto = (c: Celda) => (c instanceof Date ? (fechaDeObjeto(c) ?? '') : c === null || c === undefined ? '' : String(c).trim());

/** Busca la fila de encabezados (en las primeras 25) y adivina las columnas. */
export function adivinarMapeo(tabla: Celda[][]): Mapeo {
  let mejor: Mapeo = { filaEncabezado: -1, columnas: vacias() };
  let mejorPuntaje = 0;
  for (let f = 0; f < Math.min(tabla.length, 25); f++) {
    const fila = tabla[f] ?? [];
    const columnas = vacias();
    let puntaje = 0;
    // Orden: primero los campos más específicos, para que "Valor total" no se tome como unitario
    for (const campo of ['lote', 'vencimiento', 'codigo', 'cantidad', 'total', 'costoUnitario', 'descripcion'] as CampoTabla[]) {
      const i = fila.findIndex((c, idx) => {
        const t = texto(c);
        if (!t || t.length > 40 || Object.values(columnas).includes(idx)) return false;
        if (campo === 'costoUnitario' && /total/i.test(t) && !/unit/i.test(t)) return false;
        if (campo === 'total' && /unit/i.test(t)) return false;
        if (campo === 'codigo' && /descrip/i.test(t)) return false;
        return PISTAS[campo].test(t);
      });
      if (i >= 0) { columnas[campo] = i; puntaje++; }
    }
    if (columnas.descripcion !== null && columnas.cantidad !== null) puntaje += 2;
    if (puntaje > mejorPuntaje) { mejorPuntaje = puntaje; mejor = { filaEncabezado: f, columnas }; }
  }
  return mejor;
}

function vacias(): Record<CampoTabla, number | null> {
  return { descripcion: null, codigo: null, cantidad: null, costoUnitario: null, total: null, lote: null, vencimiento: null };
}

function numero(c: Celda): number {
  if (typeof c === 'number') return c;
  return leerNumeroFlexible(texto(c));
}

/** Con el mapeo, convierte la tabla en filas de productos. Se saltan las filas vacías o de totales. */
export function filasDesdeTabla(tabla: Celda[][], mapeo: Mapeo): FilaFactura[] {
  const { columnas: col } = mapeo;
  if (col.descripcion === null || col.cantidad === null) return [];
  const filas: FilaFactura[] = [];
  for (let f = mapeo.filaEncabezado + 1; f < tabla.length; f++) {
    const fila = tabla[f] ?? [];
    const descripcion = texto(fila[col.descripcion]).replace(/\s+/g, ' ').slice(0, 200);
    if ((descripcion.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) ?? []).length < 2) continue;
    if (/^(sub\s*-?\s*)?total|^iva\b|^descuento/i.test(descripcion)) continue;
    const cantidad = numero(fila[col.cantidad]);
    if (!Number.isFinite(cantidad) || cantidad <= 0) continue;
    const unit = col.costoUnitario === null ? NaN : numero(fila[col.costoUnitario]);
    const total = col.total === null ? NaN : numero(fila[col.total]);
    const venc = col.vencimiento === null ? null : fila[col.vencimiento];
    let codigo = col.codigo === null ? '' : texto(fila[col.codigo]);
    if (/^\d+\.0+$/.test(codigo)) codigo = codigo.replace(/\.0+$/, '');
    filas.push({
      descripcion,
      codigo: codigo ? codigo.slice(0, 64) : null,
      cantidad,
      costoUnitario: Number.isFinite(unit) && unit >= 0 ? unit
        : Number.isFinite(total) && total >= 0 ? Math.round((total / cantidad) * 100) / 100 : null,
      total: Number.isFinite(total) && total >= 0 ? total : Number.isFinite(unit) ? unit * cantidad : null,
      lote: col.lote === null ? null : texto(fila[col.lote]).slice(0, 60) || null,
      vencimiento: venc instanceof Date ? fechaDeObjeto(venc) : venc === null ? null : leerFecha(texto(venc)),
    });
  }
  return filas;
}

/** CSV (comas, punto y coma o tabuladores) -> tabla. Respeta comillas. */
export function leerCsv(contenido: string): Celda[][] {
  const lineas = contenido.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  const muestra = lineas.slice(0, 5).join('\n');
  const sep = [';', '\t', ','].sort((a, b) => muestra.split(b).length - muestra.split(a).length)[0];
  return lineas.map((l) => {
    const celdas: string[] = [];
    let actual = '';
    let comillas = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') {
        if (comillas && l[i + 1] === '"') { actual += '"'; i++; } else comillas = !comillas;
      } else if (c === sep && !comillas) { celdas.push(actual); actual = ''; } else actual += c;
    }
    celdas.push(actual);
    return celdas.map((c) => c.trim());
  });
}
