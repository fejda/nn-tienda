import 'server-only';
import { consulta, unaFila } from './db';
import { aCentavos, aMilesimas, type UnidadMedida } from './numeros';
import type { OrigenFactura } from './facturas/tipos';

/** Compras a proveedores (facturas que llegaron y se sumaron al inventario). */

export type CompraResumen = {
  id: number; proveedor: string | null; numeroFactura: string | null; fechaFactura: string | null;
  total: number; origen: OrigenFactura; creadoEn: Date; usuario: string; renglones: number;
};

export const NOMBRE_ORIGEN: Record<OrigenFactura, string> = {
  FOTO: 'Foto', PDF: 'PDF', EXCEL: 'Excel / CSV', XML: 'Factura electrónica', MANUAL: 'A mano',
};

type FilaResumen = {
  id: number; proveedor: string | null; numero_factura: string | null; fecha_factura: string | null; total: string;
  origen: OrigenFactura; creado_en: Date; usuario: string; renglones: number;
};
const aResumen = (f: FilaResumen): CompraResumen => ({
  id: f.id, proveedor: f.proveedor, numeroFactura: f.numero_factura, fechaFactura: f.fecha_factura,
  total: aCentavos(f.total), origen: f.origen, creadoEn: f.creado_en, usuario: f.usuario, renglones: f.renglones,
});
const SELECT = `SELECT c.id, c.proveedor, c.numero_factura, c.fecha_factura, c.total, c.origen, c.creado_en,
                       u.nombre_completo AS usuario, (SELECT count(*)::int FROM compra_detalle d WHERE d.compra_id = c.id) AS renglones
                  FROM compras c JOIN usuarios u ON u.id = c.usuario_id`;

export async function listarCompras(texto = '', limite = 100): Promise<CompraResumen[]> {
  const t = texto.trim().slice(0, 80).toLowerCase();
  const filas = t
    ? await consulta<FilaResumen>(`${SELECT} WHERE lower(coalesce(c.proveedor, '')) LIKE $1 OR lower(coalesce(c.numero_factura, '')) LIKE $1
                                    ORDER BY c.creado_en DESC LIMIT $2`, [`%${t}%`, limite])
    : await consulta<FilaResumen>(`${SELECT} ORDER BY c.creado_en DESC LIMIT $1`, [limite]);
  return filas.map(aResumen);
}

export type DetalleCompra = {
  productoId: number; producto: string; descripcion: string; nuevo: boolean; unidades: number; costoUnidad: number;
  subtotal: number; lote: string | null; vencimiento: string | null; unidadMedida: UnidadMedida;
  unidadesPorCaja: number | null; nombreEmpaque: string;
};

export async function compraCompleta(id: number): Promise<(CompraResumen & { detalle: DetalleCompra[] }) | null> {
  const c = await unaFila<FilaResumen>(`${SELECT} WHERE c.id = $1`, [id]);
  if (!c) return null;
  const detalle = await consulta<{
    producto_id: number; producto: string; descripcion: string; nuevo: boolean; unidades: string; costo_unidad: string;
    subtotal: string; codigo: string | null; vencimiento: string | null; unidad_medida: UnidadMedida;
    unidades_por_caja: number | null; nombre_empaque: string;
  }>(
    `SELECT d.producto_id, p.nombre AS producto, d.descripcion, d.nuevo, d.unidades, d.costo_unidad, d.subtotal,
            l.codigo, l.vencimiento, p.unidad_medida, p.unidades_por_caja, p.nombre_empaque
       FROM compra_detalle d JOIN productos p ON p.id = d.producto_id LEFT JOIN lotes l ON l.id = d.lote_id
      WHERE d.compra_id = $1 ORDER BY d.id`, [id],
  );
  return {
    ...aResumen(c),
    detalle: detalle.map((d) => ({
      productoId: d.producto_id, producto: d.producto, descripcion: d.descripcion, nuevo: d.nuevo,
      unidades: aMilesimas(d.unidades), costoUnidad: aCentavos(d.costo_unidad), subtotal: aCentavos(d.subtotal),
      lote: d.codigo, vencimiento: d.vencimiento, unidadMedida: d.unidad_medida, unidadesPorCaja: d.unidades_por_caja,
      nombreEmpaque: d.nombre_empaque,
    })),
  };
}
