/**
 * "Hoy" depende de la zona horaria de la tienda, no de la del servidor
 * (los servidores de Vercel están en UTC: a las 8 p. m. en Colombia ya es "mañana" allá).
 */
export const ZONA = process.env.TIENDA_ZONA_HORARIA || 'America/Bogota';

/** Fecha de hoy en la tienda, como "2026-12-13". */
export function hoyTienda(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date());
}

/** ¿El texto es una fecha válida AAAA-MM-DD? */
export function esFechaValida(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

/** "2026-12-13" -> "13/12/2026" */
export function fechaCorta(iso: string): string {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
}

/** Fecha y hora en la zona de la tienda: "13/12/2026 5:30 p. m." */
export function fechaHora(fecha: Date | string): string {
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(new Date(fecha));
}

/** Solo la hora: "5:30 p. m." */
export function hora(fecha: Date | string): string {
  return new Intl.DateTimeFormat('es-CO', { timeZone: ZONA, timeStyle: 'short' }).format(new Date(fecha));
}

/** Suma días a una fecha AAAA-MM-DD. */
export function sumarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
