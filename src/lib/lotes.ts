import 'server-only';
import type { PoolClient } from 'pg';
import { consulta, unaFila } from './db';
import { aMilesimas, milesimasATexto } from './numeros';
import { hoyTienda, sumarDias } from './fechas';

/**
 * Lotes y fechas de vencimiento.
 * El inventario de cada producto sigue siendo `productos.stock`; los lotes dicen de qué
 * lote y con qué vencimiento es cada parte. Al vender se descuenta primero el lote que
 * vence antes (así lo pide la norma de droguerías: lo primero que vence es lo primero que sale).
 */

export type Lote = {
  id: number;
  productoId: number;
  codigo: string | null;
  vencimiento: string | null; // AAAA-MM-DD
  cantidad: number;            // milésimas
  cantidadInicial: number;     // milésimas
};

type FilaLote = { id: number; producto_id: number; codigo: string | null; vencimiento: string | null; cantidad: string; cantidad_inicial: string };
const aLote = (f: FilaLote): Lote => ({
  id: f.id, productoId: f.producto_id, codigo: f.codigo, vencimiento: f.vencimiento,
  cantidad: aMilesimas(f.cantidad), cantidadInicial: aMilesimas(f.cantidad_inicial),
});

/** Lotes con existencias de un producto, el que vence primero arriba. */
export async function lotesDeProducto(productoId: number): Promise<Lote[]> {
  const filas = await consulta<FilaLote>(
    `SELECT id, producto_id, codigo, vencimiento, cantidad, cantidad_inicial FROM lotes
      WHERE producto_id = $1 AND cantidad > 0 ORDER BY vencimiento NULLS LAST, id`, [productoId],
  );
  return filas.map(aLote);
}

/**
 * Descuenta una venta de los lotes (primero el que vence antes) y guarda de cuál salió,
 * para poder devolverlo exacto si se anula la venta. Si los lotes no alcanzan,
 * el resto es mercancía sin lote registrado.
 */
export async function descontarLotes(db: PoolClient, ventaId: number, productoId: number, milesimas: number): Promise<void> {
  let falta = milesimas;
  const r = await db.query<{ id: number; cantidad: string }>(
    `SELECT id, cantidad FROM lotes WHERE producto_id = $1 AND cantidad > 0
      ORDER BY vencimiento NULLS LAST, id FOR UPDATE`, [productoId],
  );
  for (const l of r.rows) {
    if (falta <= 0) break;
    const sale = Math.min(falta, aMilesimas(l.cantidad));
    await db.query('UPDATE lotes SET cantidad = cantidad - $2 WHERE id = $1', [l.id, milesimasATexto(sale)]);
    await db.query(
      `INSERT INTO venta_lotes (venta_id, lote_id, cantidad) VALUES ($1, $2, $3)
       ON CONFLICT (venta_id, lote_id) DO UPDATE SET cantidad = venta_lotes.cantidad + EXCLUDED.cantidad`,
      [ventaId, l.id, milesimasATexto(sale)],
    );
    falta -= sale;
  }
}

/** Al anular una venta, cada lote recupera lo que salió de él. */
export async function devolverLotes(db: PoolClient, ventaId: number): Promise<void> {
  await db.query(
    `UPDATE lotes l SET cantidad = LEAST(l.cantidad + vl.cantidad, l.cantidad_inicial)
       FROM venta_lotes vl WHERE vl.lote_id = l.id AND vl.venta_id = $1`, [ventaId],
  );
  await db.query('DELETE FROM venta_lotes WHERE venta_id = $1', [ventaId]);
}

/**
 * Si se corrigió el inventario a mano y quedó menos de lo que suman los lotes,
 * se descuenta la diferencia empezando por el lote que vence primero.
 */
export async function ajustarLotesAlStock(db: PoolClient, productoId: number): Promise<void> {
  const r = await db.query<{ stock: string; en_lotes: string }>(
    `SELECT p.stock, COALESCE((SELECT sum(cantidad) FROM lotes WHERE producto_id = p.id AND cantidad > 0), 0) AS en_lotes
       FROM productos p WHERE p.id = $1`, [productoId],
  );
  if (!r.rows[0]) return;
  let sobra = aMilesimas(r.rows[0].en_lotes) - Math.max(0, aMilesimas(r.rows[0].stock));
  if (sobra <= 0) return;
  const lotes = await db.query<{ id: number; cantidad: string }>(
    `SELECT id, cantidad FROM lotes WHERE producto_id = $1 AND cantidad > 0
      ORDER BY vencimiento NULLS LAST, id FOR UPDATE`, [productoId],
  );
  for (const l of lotes.rows) {
    if (sobra <= 0) break;
    const quita = Math.min(sobra, aMilesimas(l.cantidad));
    await db.query('UPDATE lotes SET cantidad = cantidad - $2 WHERE id = $1', [l.id, milesimasATexto(quita)]);
    sobra -= quita;
  }
}

export type LoteConProducto = Lote & {
  producto: string; unidadMedida: string; unidadesPorCaja: number | null; nombreEmpaque: string;
};

/** Lotes con existencias vencidos o que vencen en los próximos `dias` días. */
export async function lotesPorVencer(dias: number): Promise<{ vencidos: LoteConProducto[]; porVencer: LoteConProducto[]; hoy: string }> {
  const hoy = hoyTienda();
  const limite = sumarDias(hoy, dias);
  const filas = await consulta<FilaLote & { producto: string; unidad_medida: string; unidades_por_caja: number | null; nombre_empaque: string }>(
    `SELECT l.id, l.producto_id, l.codigo, l.vencimiento, l.cantidad, l.cantidad_inicial,
            p.nombre AS producto, p.unidad_medida, p.unidades_por_caja, p.nombre_empaque
       FROM lotes l JOIN productos p ON p.id = l.producto_id
      WHERE l.cantidad > 0 AND p.activo = TRUE AND l.vencimiento IS NOT NULL AND l.vencimiento <= $1
      ORDER BY l.vencimiento, p.nombre LIMIT 500`, [limite],
  );
  const lotes = filas.map((f) => ({
    ...aLote(f), producto: f.producto, unidadMedida: f.unidad_medida, unidadesPorCaja: f.unidades_por_caja, nombreEmpaque: f.nombre_empaque,
  }));
  return { vencidos: lotes.filter((l) => l.vencimiento! < hoy), porVencer: lotes.filter((l) => l.vencimiento! >= hoy), hoy };
}

/** Para el aviso de la pantalla de inicio. */
export async function contarVencimientos(dias: number): Promise<{ vencidos: number; porVencer: number }> {
  const hoy = hoyTienda();
  const f = await unaFila<{ vencidos: number; por_vencer: number }>(
    `SELECT count(*) FILTER (WHERE l.vencimiento < $1)::int AS vencidos,
            count(*) FILTER (WHERE l.vencimiento >= $1 AND l.vencimiento <= $2)::int AS por_vencer
       FROM lotes l JOIN productos p ON p.id = l.producto_id
      WHERE l.cantidad > 0 AND p.activo = TRUE AND l.vencimiento IS NOT NULL`, [hoy, sumarDias(hoy, dias)],
  );
  return { vencidos: f?.vencidos ?? 0, porVencer: f?.por_vencer ?? 0 };
}

/** Vencimiento más próximo de cada producto (para avisar al vender). */
export async function proximoVencimiento(productoIds: number[]): Promise<Map<number, string>> {
  if (productoIds.length === 0) return new Map();
  const filas = await consulta<{ producto_id: number; vence: string }>(
    `SELECT producto_id, min(vencimiento) AS vence FROM lotes
      WHERE producto_id = ANY($1::bigint[]) AND cantidad > 0 AND vencimiento IS NOT NULL GROUP BY producto_id`, [productoIds],
  );
  return new Map(filas.map((f) => [f.producto_id, f.vence]));
}
