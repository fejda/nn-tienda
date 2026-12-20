/**
 * Dinero y cantidades SIN errores de decimales.
 *
 * En JavaScript 0.1 + 0.2 = 0.30000000000000004. Para no perder plata,
 * se trabaja con ENTEROS:
 *   - dinero en centavos      ($1.800,50  -> 180050)
 *   - cantidades en milésimas (1,5 kg     -> 1500)
 * y solo al mostrar se convierten a texto.
 *
 * PostgreSQL devuelve los NUMERIC como texto ("1800.50"), por eso estas
 * funciones reciben texto o número.
 */

/** "1800.50" -> 180050 */
export function aCentavos(valor: string | number): number {
  return Math.round(Number(valor) * 100);
}

/** 180050 -> "1800.50" (para guardar en la base de datos) */
export function centavosATexto(centavos: number): string {
  return (centavos / 100).toFixed(2);
}

/** "1.5" -> 1500 */
export function aMilesimas(valor: string | number): number {
  return Math.round(Number(valor) * 1000);
}

/** 1500 -> "1.500" (para guardar en la base de datos) */
export function milesimasATexto(milesimas: number): string {
  return (milesimas / 1000).toFixed(3);
}

/** Precio (centavos) por cantidad (milésimas) = subtotal en centavos, redondeado. */
export function multiplicar(precioCentavos: number, cantidadMilesimas: number): number {
  return Math.round((precioCentavos * cantidadMilesimas) / 1000);
}

const formatoPesos = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** 180050 -> "$ 1.801" (pesos colombianos, sin centavos) */
export function pesos(centavos: number): string {
  return formatoPesos.format(Math.round(centavos / 100)).replace(/ /g, ' ');
}

/** Cantidad legible: 2000 -> "2", 1500 -> "1,5" */
export function cantidad(milesimas: number): string {
  return (milesimas / 1000).toLocaleString('es-CO', { maximumFractionDigits: 3 });
}

export type UnidadMedida = 'UND' | 'KG' | 'LB' | 'L';

export const NOMBRE_UNIDAD: Record<UnidadMedida, string> = {
  UND: 'unidad',
  KG: 'kg',
  LB: 'lb',
  L: 'litro',
};

/**
 * Muestra el stock como lo cuenta una persona en la tienda.
 *   41 pastas, cajas de 12  ->  "3 cajas + 5 sueltas (41 und)"
 *   2.5 kg de arroz         ->  "2,5 kg"
 */
export function stockLegible(
  stockMilesimas: number,
  unidad: UnidadMedida,
  unidadesPorCaja: number | null,
  nombreEmpaque = 'caja',
): string {
  if (unidad !== 'UND') return `${cantidad(stockMilesimas)} ${NOMBRE_UNIDAD[unidad]}`;
  const unidades = Math.floor(stockMilesimas / 1000);
  if (!unidadesPorCaja) return `${unidades} und`;
  const cajas = Math.floor(unidades / unidadesPorCaja);
  const sueltas = unidades % unidadesPorCaja;
  const textoCajas = `${cajas} ${cajas === 1 ? nombreEmpaque : plural(nombreEmpaque)}`;
  const textoSueltas = `${sueltas} ${sueltas === 1 ? 'suelta' : 'sueltas'}`;
  return `${textoCajas} + ${textoSueltas} (${unidades} und)`;
}

/** Separa el stock en cajas completas y unidades sueltas. */
export function cajasYSueltas(stockMilesimas: number, unidadesPorCaja: number): { cajas: number; sueltas: number } {
  const unidades = Math.floor(stockMilesimas / 1000);
  return { cajas: Math.floor(unidades / unidadesPorCaja), sueltas: unidades % unidadesPorCaja };
}

/** caja -> cajas, sobre -> sobres, blíster -> blísteres */
export function plural(palabra: string): string {
  return /[aeiouáéíóú]$/i.test(palabra) ? `${palabra}s` : `${palabra}es`;
}
