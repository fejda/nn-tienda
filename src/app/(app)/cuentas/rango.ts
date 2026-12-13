import { esFechaValida, hoyTienda, sumarDias } from '@/lib/fechas';

/** Lee ?desde=&hasta= de la dirección. Por defecto: hoy. Máximo un año para no cargar de más. */
export function leerRango(sp: Record<string, string | undefined>): { desde: string; hasta: string } {
  const hoy = hoyTienda();
  let hasta = esFechaValida(sp.hasta) ? sp.hasta : hoy;
  let desde = esFechaValida(sp.desde) ? sp.desde : hasta;
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  if (desde < sumarDias(hasta, -366)) desde = sumarDias(hasta, -366);
  return { desde, hasta };
}

/** Atajos: hoy, ayer, últimos 7 días, este mes. */
export function atajos(): { nombre: string; desde: string; hasta: string }[] {
  const hoy = hoyTienda();
  return [
    { nombre: 'Hoy', desde: hoy, hasta: hoy },
    { nombre: 'Ayer', desde: sumarDias(hoy, -1), hasta: sumarDias(hoy, -1) },
    { nombre: 'Últimos 7 días', desde: sumarDias(hoy, -6), hasta: hoy },
    { nombre: 'Este mes', desde: `${hoy.slice(0, 8)}01`, hasta: hoy },
  ];
}
