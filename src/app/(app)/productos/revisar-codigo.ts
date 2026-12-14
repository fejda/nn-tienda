'use server';

import { requerirUsuario } from '@/lib/auth';
import { unaFila } from '@/lib/db';

/**
 * Revisa, mientras se escribe o escanea, si un código de barras ya es de otro producto.
 * Devuelve el aviso para mostrar debajo de la casilla, o null si el código está libre.
 * Al guardar se vuelve a revisar igual: esto solo adelanta el aviso.
 */
export async function revisarCodigoBarras(codigo: string, idActual: number | null): Promise<string | null> {
  await requerirUsuario();
  const c = String(codigo ?? '').trim();
  if (!c || c.length > 64 || !/^[A-Za-z0-9._-]+$/.test(c)) return null;
  const otro = await unaFila<{ nombre: string; activo: boolean }>(
    `SELECT nombre, activo FROM productos
      WHERE (codigo_barras = $1 OR codigo_barras_caja = $1) AND id <> COALESCE($2, 0)
      ORDER BY activo DESC LIMIT 1`,
    [c, Number.isInteger(idActual) ? idActual : null],
  );
  if (!otro) return null;
  return otro.activo
    ? `El código ${c} ya lo tiene "${otro.nombre}". Cada código debe ser de un solo producto.`
    : `El código ${c} lo tiene "${otro.nombre}", un producto que quitaste de la lista. Usa otro código.`;
}
