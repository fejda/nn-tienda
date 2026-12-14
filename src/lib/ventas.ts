import 'server-only';
import { consulta, unaFila } from './db';
import { aCentavos, aMilesimas } from './numeros';

export type MetodoPago = 'EFECTIVO' | 'TRANSFERENCIA' | 'TARJETA';
export const NOMBRE_METODO: Record<MetodoPago, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  TARJETA: 'Tarjeta',
};

export type VentaResumen = {
  id: number;
  fechaHora: Date;
  fecha: string;
  cajero: string;
  cliente: string | null;
  estado: 'COMPLETADA' | 'ANULADA';
  metodoPago: MetodoPago;
  total: number;       // centavos
  articulos: number;   // cuántas líneas tiene
  /** TIRILLA (recibo interno) o ELECTRONICA (factura electrónica) */
  comprobante: 'TIRILLA' | 'ELECTRONICA';
  /** Estado del envío de la factura electrónica (null si es tirilla) */
  feEstado: string | null;
};

export type LineaVenta = {
  nombre: string;
  presentacion: 'UNIDAD' | 'CAJA';
  detalle: string;     // "und", "kg", "caja x12"
  cantidad: number;    // milésimas
  precio: number;      // centavos
  subtotal: number;    // centavos
};

export type VentaCompleta = VentaResumen & {
  clienteDocumento: string | null;
  montoPagado: number;
  vueltas: number;
  lineas: LineaVenta[];
  anuladaPor: string | null;
  anuladaEn: Date | null;
};

type FilaVenta = {
  id: number; fecha_hora: Date; fecha: string; cajero: string; cliente: string | null; estado: 'COMPLETADA' | 'ANULADA';
  metodo_pago: MetodoPago; total: string; articulos: number;
  tipo_comprobante: 'TIRILLA' | 'ELECTRONICA' | null; fe_estado: string | null;
};

const aResumen = (f: FilaVenta): VentaResumen => ({
  id: f.id, fechaHora: f.fecha_hora, fecha: f.fecha, cajero: f.cajero, cliente: f.cliente, estado: f.estado,
  metodoPago: f.metodo_pago, total: aCentavos(f.total), articulos: f.articulos,
  comprobante: f.tipo_comprobante ?? 'TIRILLA', feEstado: f.fe_estado,
});

/** Ventas entre dos fechas (incluidas), las más nuevas primero. */
export async function listarVentas(desde: string, hasta: string, limite = 2000): Promise<VentaResumen[]> {
  const filas = await consulta<FilaVenta>(
    `SELECT v.id, v.fecha_hora, v.fecha, u.nombre_completo AS cajero, v.cliente, v.estado, v.metodo_pago, v.total, v.tipo_comprobante, v.fe_estado,
            (SELECT count(*)::int FROM detalle_venta d WHERE d.venta_id = v.id) AS articulos
       FROM ventas v JOIN usuarios u ON u.id = v.usuario_id
      WHERE v.fecha BETWEEN $1 AND $2
      ORDER BY v.fecha_hora DESC LIMIT $3`,
    [desde, hasta, limite],
  );
  return filas.map(aResumen);
}

export async function ventaPorId(id: number): Promise<VentaCompleta | null> {
  const f = await unaFila<FilaVenta & { monto_pagado: string; vueltas: string; anulada_por: string | null; anulada_en: Date | null; cliente_documento: string | null }>(
    `SELECT v.id, v.fecha_hora, v.fecha, u.nombre_completo AS cajero, v.cliente, v.cliente_documento, v.estado, v.metodo_pago, v.total, v.tipo_comprobante, v.fe_estado,
            v.monto_pagado, v.vueltas, a.nombre_completo AS anulada_por, v.anulada_en,
            (SELECT count(*)::int FROM detalle_venta d WHERE d.venta_id = v.id) AS articulos
       FROM ventas v JOIN usuarios u ON u.id = v.usuario_id LEFT JOIN usuarios a ON a.id = v.anulada_por
      WHERE v.id = $1`,
    [id],
  );
  if (!f) return null;
  const lineas = await consulta<{
    nombre_producto: string; presentacion: 'UNIDAD' | 'CAJA'; detalle_presentacion: string;
    cantidad: string; precio_aplicado: string; subtotal: string;
  }>(
    `SELECT nombre_producto, presentacion, detalle_presentacion, cantidad, precio_aplicado, subtotal
       FROM detalle_venta WHERE venta_id = $1 ORDER BY id`,
    [id],
  );
  return {
    ...aResumen(f),
    clienteDocumento: f.cliente_documento,
    montoPagado: aCentavos(f.monto_pagado),
    vueltas: aCentavos(f.vueltas),
    anuladaPor: f.anulada_por,
    anuladaEn: f.anulada_en,
    lineas: lineas.map((l) => ({
      nombre: l.nombre_producto, presentacion: l.presentacion, detalle: l.detalle_presentacion,
      cantidad: aMilesimas(l.cantidad), precio: aCentavos(l.precio_aplicado), subtotal: aCentavos(l.subtotal),
    })),
  };
}

export type Resumen = {
  ventas: number;
  total: number;
  costo: number;
  ganancia: number;
  porMetodo: Record<MetodoPago, number>;
  anuladas: number;
};

/** Totales de un rango de fechas (solo ventas completadas). */
export async function resumenVentas(desde: string, hasta: string): Promise<Resumen> {
  const f = await unaFila<{ ventas: number; total: string; costo: string; anuladas: number; efectivo: string; transferencia: string; tarjeta: string }>(
    `SELECT count(*) FILTER (WHERE estado = 'COMPLETADA')::int AS ventas,
            count(*) FILTER (WHERE estado = 'ANULADA')::int AS anuladas,
            COALESCE(sum(total) FILTER (WHERE estado = 'COMPLETADA'), 0) AS total,
            COALESCE(sum(total) FILTER (WHERE estado = 'COMPLETADA' AND metodo_pago = 'EFECTIVO'), 0) AS efectivo,
            COALESCE(sum(total) FILTER (WHERE estado = 'COMPLETADA' AND metodo_pago = 'TRANSFERENCIA'), 0) AS transferencia,
            COALESCE(sum(total) FILTER (WHERE estado = 'COMPLETADA' AND metodo_pago = 'TARJETA'), 0) AS tarjeta,
            COALESCE((SELECT sum(d.costo_total) FROM detalle_venta d JOIN ventas v2 ON v2.id = d.venta_id
                       WHERE v2.fecha BETWEEN $1 AND $2 AND v2.estado = 'COMPLETADA'), 0) AS costo
       FROM ventas WHERE fecha BETWEEN $1 AND $2`,
    [desde, hasta],
  );
  const total = aCentavos(f?.total ?? 0);
  const costo = aCentavos(f?.costo ?? 0);
  return {
    ventas: f?.ventas ?? 0,
    anuladas: f?.anuladas ?? 0,
    total,
    costo,
    ganancia: total - costo,
    porMetodo: {
      EFECTIVO: aCentavos(f?.efectivo ?? 0),
      TRANSFERENCIA: aCentavos(f?.transferencia ?? 0),
      TARJETA: aCentavos(f?.tarjeta ?? 0),
    },
  };
}

/** Lo que se vendió de cada producto en el rango (para el cierre de caja). */
export async function productosVendidos(desde: string, hasta: string) {
  const filas = await consulta<{ nombre: string; unidades: string; total: string }>(
    `SELECT d.nombre_producto AS nombre, sum(d.unidades_descontadas) AS unidades, sum(d.subtotal) AS total
       FROM detalle_venta d JOIN ventas v ON v.id = d.venta_id
      WHERE v.fecha BETWEEN $1 AND $2 AND v.estado = 'COMPLETADA'
      GROUP BY d.nombre_producto ORDER BY sum(d.subtotal) DESC LIMIT 200`,
    [desde, hasta],
  );
  return filas.map((f) => ({ nombre: f.nombre, unidades: aMilesimas(f.unidades), total: aCentavos(f.total) }));
}
