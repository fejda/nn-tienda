import 'server-only';
import type { PoolClient } from 'pg';
import { consulta } from './db';
import { aCentavos, aMilesimas, cantidad, pesos } from './numeros';
import { ZONA } from './fechas';

/**
 * Auditoría: cada cambio de precio, costo, % de ganancia o inventario queda anotado con quién y cuándo.
 * Los cambios de productos los anota la base de datos sola (trigger en db/schema.sql).
 * Aquí se anotan además los eventos que no son de un producto: anular una venta, la base de caja, el cierre…
 */
export async function anotar(db: PoolClient, d: {
  usuarioId: number; motivo: string; descripcion: string; productoId?: number | null; ventaId?: number | null;
  antes?: Record<string, unknown> | null; despues?: Record<string, unknown> | null;
}): Promise<void> {
  await db.query(
    `INSERT INTO auditoria (usuario_id, motivo, producto_id, venta_id, descripcion, antes, despues)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [d.usuarioId, d.motivo, d.productoId ?? null, d.ventaId ?? null, d.descripcion.slice(0, 300),
      d.antes ? JSON.stringify(d.antes) : null, d.despues ? JSON.stringify(d.despues) : null],
  );
}

export const NOMBRE_MOTIVO: Record<string, string> = {
  EDICION: 'Edición de producto',
  CREACION: 'Producto nuevo',
  ENTRADA: 'Llegó mercancía',
  COMPRA: 'Factura de compra',
  VENTA: 'Venta',
  ANULACION: 'Venta anulada',
  CAJA: 'Caja',
  SISTEMA: 'Sistema',
  USUARIO: 'Cuenta de usuario',
};

const CAMPOS: Record<string, { nombre: string; tipo: 'pesos' | 'cantidad' | 'pct' | 'texto' }> = {
  precio_unidad: { nombre: 'Precio por unidad', tipo: 'pesos' },
  precio_caja: { nombre: 'Precio del empaque', tipo: 'pesos' },
  costo_unidad: { nombre: 'Costo por unidad', tipo: 'pesos' },
  margen: { nombre: '% de ganancia', tipo: 'pct' },
  stock: { nombre: 'Inventario (unidades)', tipo: 'cantidad' },
  unidades_por_caja: { nombre: 'Unidades por empaque', tipo: 'texto' },
  activo: { nombre: 'En la lista', tipo: 'texto' },
  base: { nombre: 'Base de caja', tipo: 'pesos' },
  precio: { nombre: 'Precio', tipo: 'pesos' },
  efectivo_contado: { nombre: 'Efectivo contado', tipo: 'pesos' },
  diferencia: { nombre: 'Diferencia', tipo: 'pesos' },
  usuario: { nombre: 'Usuario', tipo: 'texto' },
};

function valor(tipo: string, v: unknown): string {
  if (v === null || v === undefined || v === '') return 'vacío';
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  if (tipo === 'pesos') return pesos(aCentavos(String(v)));
  if (tipo === 'cantidad') return cantidad(aMilesimas(String(v)));
  if (tipo === 'pct') return `${Number(v)} %`;
  return String(v);
}

/** "Precio por unidad: $300 → $350" para cada dato que cambió. */
export function cambiosLegibles(antes: Record<string, unknown> | null, despues: Record<string, unknown> | null): string[] {
  const claves = new Set([...Object.keys(antes ?? {}), ...Object.keys(despues ?? {})]);
  const lineas: string[] = [];
  for (const k of claves) {
    const c = CAMPOS[k] ?? { nombre: k, tipo: 'texto' as const };
    const a = antes && k in antes ? valor(c.tipo, antes[k]) : null;
    const b = despues && k in despues ? valor(c.tipo, despues[k]) : null;
    lineas.push(a === null ? `${c.nombre}: ${b}` : b === null ? `${c.nombre}: ${a}` : `${c.nombre}: ${a} → ${b}`);
  }
  return lineas;
}

export type EventoAuditoria = {
  id: number; fechaHora: Date; usuario: string | null; motivo: string; productoId: number | null; producto: string | null;
  ventaId: number | null; descripcion: string; cambios: string[];
};

export async function listarAuditoria(f: { desde: string; hasta: string; texto?: string; limite?: number }): Promise<EventoAuditoria[]> {
  const texto = (f.texto ?? '').trim();
  const filas = await consulta<{
    id: number; fecha_hora: Date; usuario: string | null; motivo: string; producto_id: number | null; producto: string | null;
    venta_id: number | null; descripcion: string; antes: Record<string, unknown> | null; despues: Record<string, unknown> | null;
  }>(
    `SELECT a.id, a.fecha_hora, u.nombre_completo AS usuario, a.motivo, a.producto_id, p.nombre AS producto,
            a.venta_id, a.descripcion, a.antes, a.despues
       FROM auditoria a LEFT JOIN usuarios u ON u.id = a.usuario_id LEFT JOIN productos p ON p.id = a.producto_id
      WHERE (a.fecha_hora AT TIME ZONE $4)::date BETWEEN $1 AND $2
        AND ($3 = '' OR p.nombre ILIKE '%' || $3 || '%' OR a.descripcion ILIKE '%' || $3 || '%' OR u.nombre_completo ILIKE '%' || $3 || '%')
      ORDER BY a.fecha_hora DESC, a.id DESC LIMIT $5`,
    [f.desde, f.hasta, texto, ZONA, f.limite ?? 300],
  );
  return filas.map((r) => ({
    id: Number(r.id), fechaHora: r.fecha_hora, usuario: r.usuario, motivo: r.motivo, productoId: r.producto_id,
    producto: r.producto, ventaId: r.venta_id, descripcion: r.descripcion, cambios: cambiosLegibles(r.antes, r.despues),
  }));
}
