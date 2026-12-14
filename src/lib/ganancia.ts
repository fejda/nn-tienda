/**
 * Porcentaje de ganancia: el precio de venta es el costo más un % del costo.
 * Ej.: costo $1.000 con 30 % -> precio $1.300 (redondeado hacia arriba a múltiplos de $50).
 * Sirve en el navegador y en el servidor.
 */
import { precioSugerido } from './facturas/coincidencias.ts';

export const MARGEN_MAXIMO = 1000;

/** Precio de venta (centavos) a partir del costo (centavos) y el % de ganancia. */
export function precioConGanancia(costoCentavos: number, margen: number): number {
  return precioSugerido(costoCentavos, margen);
}

/** % de ganancia que deja un precio, con un decimal. null si no hay costo para calcularlo. */
export function margenDe(costoCentavos: number, precioCentavos: number): number | null {
  if (!(costoCentavos > 0) || !(precioCentavos >= 0)) return null;
  return Math.round(((precioCentavos / costoCentavos) - 1) * 1000) / 10;
}

/** 30 -> "30", 28.5 -> "28,5" */
export function textoMargen(m: number | null): string {
  return m === null || !Number.isFinite(m) ? '' : String(Math.round(m * 10) / 10).replace('.', ',');
}

/** "30", "30 %", "28,5" -> número; null si está vacío; NaN si no es un % válido (0 a 1000). */
export function leerMargen(texto: string): number | null {
  const t = texto.trim().replace(/\s|%/g, '').replace(',', '.');
  if (t === '') return null;
  const n = /^\d*\.?\d+$/.test(t) ? Number(t) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= MARGEN_MAXIMO ? Math.round(n * 100) / 100 : NaN;
}

/** Centavos -> texto en pesos para un campo: 185000 -> "1850", 185050 -> "1850,5" */
export function pesosParaCampo(centavos: number | null): string {
  if (centavos === null || !Number.isFinite(centavos)) return '';
  return String(Math.round(centavos) / 100).replace('.', ',');
}
