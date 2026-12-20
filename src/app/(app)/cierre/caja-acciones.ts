'use server';

import { revalidatePath } from 'next/cache';
import { requerirUsuario } from '@/lib/auth';
import { anotar } from '@/lib/auditoria';
import { transaccion } from '@/lib/db';
import { hoyTienda } from '@/lib/fechas';
import { aCentavos, centavosATexto, pesos } from '@/lib/numeros';

export type ResultadoBase = { ok: true; base: number } | { ok: false; error: string };

/** "150.000", "150000", "$ 150.000" -> centavos; NaN si no es un valor. */
function leerPesos(t: string): number {
  const limpio = t.replace(/[\s$.]/g, '').replace(',', '.');
  if (limpio === '') return NaN;
  const n = Number(limpio);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

/**
 * Pone la base de caja de hoy (con cuánto efectivo abre el cajón).
 * Cualquiera la pone la primera vez al empezar a vender; después solo el administrador la cambia
 * (y queda en la auditoría). No se puede cambiar si la caja de hoy ya se cerró.
 */
export async function guardarBaseCaja(texto: string): Promise<ResultadoBase> {
  const usuario = await requerirUsuario();
  const base = leerPesos(String(texto ?? ''));
  if (Number.isNaN(base)) return { ok: false, error: 'Escribe la base solo con cifras, por ejemplo 100000. Si no hay efectivo, escribe 0.' };
  if (base > 99_999_999_900) return { ok: false, error: 'La base es demasiado alta. Revisa que no sobren ceros.' };
  const fecha = hoyTienda();

  const r = await transaccion(async (db) => {
    const cierre = await db.query('SELECT 1 FROM cierres_caja WHERE fecha = $1', [fecha]);
    if (cierre.rowCount) return { ok: false as const, error: 'La caja de hoy ya se cerró: la base no se puede cambiar.' };
    const actual = await db.query<{ base: string }>('SELECT base FROM aperturas_caja WHERE fecha = $1 FOR UPDATE', [fecha]);
    if (!actual.rowCount) {
      await db.query('INSERT INTO aperturas_caja (fecha, base, usuario_id) VALUES ($1, $2, $3)', [fecha, centavosATexto(base), usuario.id]);
      await anotar(db, { usuarioId: usuario.id, motivo: 'CAJA', descripcion: `Abrió la caja con base de ${pesos(base)}`, despues: { base: centavosATexto(base) } });
      return { ok: true as const, base };
    }
    if (usuario.rol !== 'ADMIN') return { ok: false as const, error: 'La base de hoy ya está puesta. Solo el administrador la puede cambiar.' };
    const antes = aCentavos(actual.rows[0].base);
    if (antes === base) return { ok: true as const, base };
    await db.query('UPDATE aperturas_caja SET base = $2, cambiado_por = $3, cambiado_en = now() WHERE fecha = $1',
      [fecha, centavosATexto(base), usuario.id]);
    await anotar(db, { usuarioId: usuario.id, motivo: 'CAJA', descripcion: `Cambió la base de caja de hoy`,
      antes: { base: centavosATexto(antes) }, despues: { base: centavosATexto(base) } });
    return { ok: true as const, base };
  });
  revalidatePath('/vender');
  revalidatePath('/cierre');
  return r;
}
