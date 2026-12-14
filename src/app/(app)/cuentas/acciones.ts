'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirAdmin } from '@/lib/auth';
import { transaccion } from '@/lib/db';
import { devolverLotes } from '@/lib/lotes';
import { anotar } from '@/lib/auditoria';

/**
 * Anular una venta (por ejemplo, si se registró mal). No se borra: queda marcada como ANULADA
 * y los productos vuelven al inventario. Solo el administrador, y solo si ese día no se ha cerrado la caja.
 */
export async function anularVenta(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  const id = Number(form.get('id'));
  if (!Number.isInteger(id) || id <= 0) redirect('/cuentas');

  const resultado = await transaccion(async (db) => {
    await db.query('LOCK TABLE ventas IN ROW EXCLUSIVE MODE'); // espera si se está cerrando la caja
    const v = await db.query<{ estado: string; fecha: string }>(
      'SELECT estado, fecha FROM ventas WHERE id = $1 FOR UPDATE', [id],
    );
    if (!v.rowCount) return 'no-existe';
    if (v.rows[0].estado === 'ANULADA') return 'ya-anulada';
    const cierre = await db.query('SELECT 1 FROM cierres_caja WHERE fecha = $1', [v.rows[0].fecha]);
    if (cierre.rowCount) return 'dia-cerrado';

    await db.query(
      `UPDATE productos p SET stock = p.stock + d.unidades, actualizado_en = now()
         FROM (SELECT producto_id, sum(unidades_descontadas) AS unidades
                 FROM detalle_venta WHERE venta_id = $1 GROUP BY producto_id) d
        WHERE p.id = d.producto_id`,
      [id],
    );
    await devolverLotes(db, id);
    await db.query(
      `UPDATE ventas SET estado = 'ANULADA', anulada_por = $2, anulada_en = now() WHERE id = $1`,
      [id, admin.id],
    );
    await anotar(db, { usuarioId: admin.id, motivo: 'ANULACION', ventaId: id,
      descripcion: `Anuló la venta #${id}: los productos volvieron al inventario` });
    return 'ok';
  }, { usuarioId: admin.id, motivo: 'ANULACION' });

  revalidatePath('/cuentas');
  revalidatePath('/productos');
  redirect(`/cuentas/${id}?anulada=${resultado}`);
}
