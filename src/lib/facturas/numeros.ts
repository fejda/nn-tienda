/**
 * Números y fechas tal como vienen escritos en las facturas colombianas:
 * "12.500", "12,500.00", "12.500,00", "$ 1.234.567", "1,5"; "15/03/2027", "03/2027", "2027-03-15", "MAR-2027".
 */

/** Texto -> número, o NaN si no es un número. */
export function leerNumeroFlexible(texto: string): number {
  let t = String(texto).trim().replace(/\$|COP|\s/gi, '');
  if (t.startsWith('(') && t.endsWith(')')) t = `-${t.slice(1, -1)}`;
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return NaN;
  const negativo = t.startsWith('-');
  t = t.replace(/^-/, '');
  let n: number;
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) n = Number(t.replace(/\./g, '').replace(',', '.'));
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) n = Number(t.replace(/,/g, ''));
  else if (/^\d+,\d{1,2}$/.test(t)) n = Number(t.replace(',', '.'));
  else if (/^\d+\.\d{1,2}$/.test(t)) n = Number(t);
  else if (/^\d+$/.test(t)) n = Number(t);
  else if (/^\d+[.,]\d+$/.test(t)) n = Number(t.replace(',', '.'));
  else return NaN;
  return negativo ? -n : n;
}

const MESES: Record<string, number> = {
  ENE: 1, FEB: 2, MAR: 3, ABR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, SEP: 9, SET: 9, OCT: 10, NOV: 11, DIC: 12,
  JAN: 1, APR: 4, AUG: 8, DEC: 12,
};

const dos = (n: number) => String(n).padStart(2, '0');

function ultimoDia(anio: number, mes: number): number {
  return new Date(Date.UTC(anio, mes, 0)).getUTCDate();
}

function armar(anio: number, mes: number, dia: number | null): string | null {
  if (anio < 100) anio += 2000;
  if (anio < 1990 || anio > 2100 || mes < 1 || mes > 12) return null;
  const d = dia ?? ultimoDia(anio, mes); // "03/2027" = vence al final de marzo
  if (d < 1 || d > ultimoDia(anio, mes)) return null;
  return `${anio}-${dos(mes)}-${dos(d)}`;
}

/** Busca una fecha dentro de un texto y la devuelve como AAAA-MM-DD (o null). */
export function leerFecha(texto: string): string | null {
  const t = String(texto).trim().toUpperCase();
  let m = t.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (m) return armar(+m[1], +m[2], +m[3]);
  m = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/);
  if (m) return armar(+m[3], +m[2], +m[1]); // en Colombia: día/mes/año
  m = t.match(/\b(\d{1,2})[-/.](\d{4})\b/);
  if (m) return armar(+m[2], +m[1], null);
  m = t.match(/\b(\d{4})[-/.](\d{1,2})\b/);
  if (m) return armar(+m[1], +m[2], null);
  m = t.match(/\b([A-Z]{3})[A-Z]*[-/. ]+(\d{2,4})\b/);
  if (m && MESES[m[1]]) return armar(+m[2], MESES[m[1]], null);
  return null;
}

/** Fecha de Excel (objeto Date) -> AAAA-MM-DD */
export function fechaDeObjeto(d: Date): string | null {
  if (Number.isNaN(d.getTime())) return null;
  return armar(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
