import 'server-only';
import { unaFila } from './db';
import { aCentavos } from './numeros';

/** Base de caja: el efectivo con el que se abre el cajón ese día (centavos), o null si no se ha puesto. */
export async function aperturaDe(fecha: string): Promise<{ base: number; usuario: string; cambiada: boolean } | null> {
  const f = await unaFila<{ base: string; usuario: string; cambiado_en: Date | null }>(
    `SELECT a.base, u.nombre_completo AS usuario, a.cambiado_en
       FROM aperturas_caja a JOIN usuarios u ON u.id = a.usuario_id WHERE a.fecha = $1`, [fecha]);
  return f ? { base: aCentavos(f.base), usuario: f.usuario, cambiada: !!f.cambiado_en } : null;
}
