'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirAdmin } from '@/lib/auth';
import { transaccion } from '@/lib/db';
import { hoyTienda } from '@/lib/fechas';
import { centavosATexto } from '@/lib/numeros';
import { resumenVentas } from '@/lib/ventas';

/**
 * Cierra la caja de HOY: guarda los totales del día y lo que se contó en efectivo.
 * Después del cierre ya no se pueden registrar ni anular ventas de ese día.
 */
export async function cerrarCaja(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  const fecha = hoyTienda();
  const texto = String(form.get('efectivoContado') ?? '').replace(/[\s$.]/g, '').replace(',', '.');
  const contado = Number(texto);
  if (texto === '' || !Number.isFinite(contado) || contado < 0 || contado > 9_999_999_999) {
    redirect('/cierre?error=monto');
  }
  const observaciones = String(form.get('observaciones') ?? '').trim().slice(0, 500) || null;

  const estado = await transaccion(async (db) => {
    // Bloquea la tabla de ventas un instante para que no entre una venta mientras se calcula el cierre
    await db.query('LOCK TABLE ventas IN SHARE ROW EXCLUSIVE MODE');
    const ya = await db.query('SELECT 1 FROM cierres_caja WHERE fecha = $1', [fecha]);
    if (ya.rowCount) return 'ya';
    const r = await resumenVentas(fecha, fecha);
    const contadoCent = Math.round(contado * 100);
    await db.query(
      `INSERT INTO cierres_caja (fecha, usuario_id, num_transacciones, total_ventas, total_costo, ganancia,
                                 efectivo_esperado, efectivo_contado, diferencia, observaciones)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [fecha, admin.id, r.ventas, centavosATexto(r.total), centavosATexto(r.costo), centavosATexto(r.ganancia),
        centavosATexto(r.porMetodo.EFECTIVO), centavosATexto(contadoCent),
        centavosATexto(contadoCent - r.porMetodo.EFECTIVO), observaciones],
    );
    return 'ok';
  });

  revalidatePath('/cierre');
  revalidatePath('/vender');
  redirect(`/cierre?${estado === 'ok' ? 'cerrado=1' : 'error=ya'}`);
}
