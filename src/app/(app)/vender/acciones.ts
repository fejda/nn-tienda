'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirUsuario } from '@/lib/auth';
import { transaccion, unaFila } from '@/lib/db';
import { hoyTienda } from '@/lib/fechas';
import {
  aCentavos, aMilesimas, cantidad, centavosATexto, milesimasATexto, multiplicar, pesos, plural, stockLegible,
  type UnidadMedida,
} from '@/lib/numeros';
import { buscarProductos, estaAgotado } from '@/lib/productos';
import { descontarLotes, proximoVencimiento } from '@/lib/lotes';
import { anotar } from '@/lib/auditoria';
import type { ProductoVenta, ResultadoVenta } from './tipos';

/** Busca para la pantalla de venta. Si el texto es un código exacto, devuelve solo ese. */
export async function buscarParaVenta(texto: string): Promise<ProductoVenta[]> {
  await requerirUsuario();
  const t = String(texto ?? '').trim().slice(0, 100);
  if (!t) return [];
  // Los agotados también salen (marcados): así se sabe que el producto ya existe y no se crea dos veces
  const productos = (await buscarProductos({ texto: t, limite: 20 }))
    .sort((a, b) => Number(estaAgotado(a)) - Number(estaAgotado(b)));
  const vence = await proximoVencimiento(productos.map((p) => p.id));
  const hoy = hoyTienda();
  return productos
    .map((p) => ({
      requiereFormula: p.requiereFormula,
      venceProximo: vence.get(p.id) ?? null,
      loteVencido: (vence.get(p.id) ?? '9999') < hoy,
      id: p.id,
      nombre: p.nombre,
      unidadMedida: p.unidadMedida,
      vendePorUnidad: p.vendePorUnidad,
      precioUnidad: p.precioUnidad,
      nombreEmpaque: p.nombreEmpaque,
      unidadesPorCaja: p.unidadesPorCaja,
      precioCaja: p.precioCaja,
      stock: p.stock,
      imagenVersion: p.imagenVersion,
      coincideCaja: !!p.codigoBarrasCaja && p.codigoBarrasCaja === t,
      agotado: estaAgotado(p),
    }));
}

const esquemaVenta = z.object({
  lineas: z
    .array(z.object({
      productoId: z.number().int().positive(),
      presentacion: z.enum(['UNIDAD', 'CAJA']),
      cantidad: z.number('Hay una cantidad vacía en la cuenta.').int().positive('Hay una cantidad en 0 en la cuenta: corrígela o quita ese producto.')
        .max(9_999_999_000, 'Hay una cantidad demasiado grande en la cuenta. Revisa que no sobren ceros.'),
      // Precio escrito a mano al vender (centavos). Si no viene, se usa el del producto.
      precio: z.number('Hay un precio vacío en la cuenta.').int().positive('Hay un precio en 0 en la cuenta: escríbelo o quita ese producto.')
        .max(99_999_999_999, 'Hay un precio demasiado alto en la cuenta. Revisa que no sobren ceros.').optional(),
    }))
    .min(1, 'La cuenta está vacía: agrega al menos un producto.')
    .max(200, 'La cuenta tiene más de 200 productos distintos. Divídela en dos ventas.'),
  metodoPago: z.enum(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'], 'Elige la forma de pago.'),
  montoPagado: z.number('Escribe cuánto te pagaron.').int().min(0, 'El dinero recibido no puede ser negativo.')
    .max(99_999_999_999, 'El dinero recibido es demasiado alto. Revisa que no sobren ceros.'), // centavos
  cliente: z.string().trim().max(120, 'El nombre del cliente es muy largo (máximo 120 caracteres).'),
  clienteDocumento: z.string().trim().max(30, 'El documento del cliente es muy largo (máximo 30 caracteres).')
    .regex(/^[0-9A-Za-z .-]*$/, 'El documento del cliente solo puede tener números, letras, puntos y guiones.').default(''),
  // Tirilla POS (comprobante interno) o factura electrónica (pide nombre y documento del cliente)
  comprobante: z.enum(['TIRILLA', 'ELECTRONICA']).default('TIRILLA'),
  clienteCorreo: z.string().trim().max(120, 'El correo del cliente es muy largo (máximo 120 caracteres).')
    .refine((c) => c === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c), 'El correo del cliente no parece válido (ejemplo: nombre@correo.com).')
    .default(''),
}).superRefine((d, ctx) => {
  if (d.comprobante !== 'ELECTRONICA') return;
  if (!d.cliente) ctx.addIssue({ code: 'custom', message: 'Para factura electrónica escribe el nombre o razón social del cliente.' });
  else if (!d.clienteDocumento) ctx.addIssue({ code: 'custom', message: 'Para factura electrónica escribe la cédula o NIT del cliente.' });
});

type FilaBloqueada = {
  id: number; nombre: string; unidad_medida: string; vende_por_unidad: boolean; precio_unidad: string | null;
  costo_unidad: string; nombre_empaque: string; unidades_por_caja: number | null; precio_caja: string | null;
  stock: string; activo: boolean;
};

class ErrorVenta extends Error {}

/** El precio que se cobra en una línea: el escrito a mano solo si quien vende es administrador. */
function precioDeLinea(escrito: number | undefined, guardado: number, esAdmin: boolean, nombre: string): number {
  if (escrito === undefined || escrito === guardado) return guardado;
  if (!esAdmin) {
    throw new ErrorVenta(`Solo el administrador puede cambiar el precio. "${nombre}" va a su precio normal: quítalo y vuelve a agregarlo.`);
  }
  return escrito;
}

/**
 * Registra una venta. Todo pasa en UNA transacción:
 * si algo falla (por ejemplo, no alcanza el stock), no se guarda nada.
 * Los totales se calculan AQUÍ en el servidor. El precio de cada producto es el guardado, salvo que
 * el administrador lo haya cambiado a mano en la pantalla (queda registrado en el detalle de la venta).
 * Un cajero no puede cambiar el precio: si lo intenta, la venta no se guarda.
 */
export async function registrarVenta(datos: unknown): Promise<ResultadoVenta> {
  const usuario = await requerirUsuario();
  const esAdmin = usuario.rol === 'ADMIN';
  const r = esquemaVenta.safeParse(datos);
  if (!r.success) return { ok: false, error: r.error.issues[0]?.message ?? 'Datos de la venta no válidos' };
  const { lineas, metodoPago, montoPagado, cliente, clienteDocumento, comprobante, clienteCorreo } = r.data;
  const fecha = hoyTienda();

  try {
    const resultado = await transaccion(async (db) => {
      // Se toma este candado primero: si justo se está cerrando la caja, la venta espera
      // a que termine el cierre y luego lo ve (así ninguna venta queda por fuera del cierre).
      await db.query('LOCK TABLE ventas IN ROW EXCLUSIVE MODE');
      const cierre = await db.query('SELECT 1 FROM cierres_caja WHERE fecha = $1', [fecha]);
      if (cierre.rowCount) throw new ErrorVenta('La caja de hoy ya se cerró. No se pueden registrar más ventas hoy.');

      // Se "bloquean" los productos (FOR UPDATE) para que dos cajas no vendan la última unidad a la vez.
      // Se ordenan por id para evitar bloqueos cruzados.
      const ids = [...new Set(lineas.map((l) => l.productoId))].sort((a, b) => a - b);
      const filas = await db.query<FilaBloqueada>(
        `SELECT id, nombre, unidad_medida, vende_por_unidad, precio_unidad, costo_unidad, nombre_empaque,
                unidades_por_caja, precio_caja, stock, activo
           FROM productos WHERE id = ANY($1::bigint[]) ORDER BY id FOR UPDATE`,
        [ids],
      );
      const porId = new Map(filas.rows.map((f) => [Number(f.id), f]));

      // Cuánto se descuenta de cada producto en total (puede venir por unidad y por caja a la vez)
      const descuento = new Map<number, number>();
      const detalles: {
        productoId: number; nombre: string; presentacion: 'UNIDAD' | 'CAJA'; detalle: string;
        cantidad: number; unidades: number; precio: number; costo: number; costoUnidad: number; subtotal: number;
        precioNormal: number;
      }[] = [];

      for (const l of lineas) {
        const p = porId.get(l.productoId);
        if (!p) throw new ErrorVenta('Un producto de la cuenta ya no existe. Quítalo y vuelve a buscarlo.');
        if (!p.activo) throw new ErrorVenta(`"${p.nombre}" ya no está a la venta: lo quitaron de la lista. Quítalo de la cuenta.`);
        const porPieza = p.unidad_medida === 'UND';
        let precio: number;
        let unidades: number;
        let detalle: string;
        let normal: number;

        if (l.presentacion === 'CAJA') {
          if (!p.unidades_por_caja || p.precio_caja === null) throw new ErrorVenta(`"${p.nombre}" no se vende por ${p.nombre_empaque}.`);
          if (l.cantidad % 1000 !== 0) {
            throw new ErrorVenta(`Los ${plural(p.nombre_empaque)} de "${p.nombre}" van en números enteros; escribiste ${cantidad(l.cantidad)}.`);
          }
          normal = aCentavos(p.precio_caja);
          precio = precioDeLinea(l.precio, normal, esAdmin, p.nombre);
          unidades = l.cantidad * p.unidades_por_caja;
          detalle = `${p.nombre_empaque} x${p.unidades_por_caja}`;
        } else {
          if (!p.vende_por_unidad || p.precio_unidad === null) {
            throw new ErrorVenta(`"${p.nombre}" solo se vende por ${p.nombre_empaque} completo.`);
          }
          if (porPieza && l.cantidad % 1000 !== 0) {
            throw new ErrorVenta(`"${p.nombre}" se vende por unidades enteras (una botella, un paquete…); escribiste ${cantidad(l.cantidad)}.`);
          }
          normal = aCentavos(p.precio_unidad);
          precio = precioDeLinea(l.precio, normal, esAdmin, p.nombre);
          unidades = l.cantidad;
          detalle = porPieza ? 'und' : p.unidad_medida.toLowerCase();
        }

        const subtotal = multiplicar(precio, l.cantidad);
        const costo = multiplicar(aCentavos(p.costo_unidad), unidades);
        descuento.set(Number(p.id), (descuento.get(Number(p.id)) ?? 0) + unidades);
        detalles.push({ productoId: Number(p.id), nombre: p.nombre, presentacion: l.presentacion, detalle,
          cantidad: l.cantidad, unidades, precio, costo, costoUnidad: aCentavos(p.costo_unidad), subtotal, precioNormal: normal });
      }

      for (const [id, unidades] of descuento) {
        const p = porId.get(id)!;
        const hay = aMilesimas(p.stock);
        if (hay < unidades) {
          const unidad = p.unidad_medida as UnidadMedida;
          const legible = (m: number) => stockLegible(m, unidad, p.unidades_por_caja, p.nombre_empaque);
          throw new ErrorVenta(
            hay <= 0
              ? `"${p.nombre}" se agotó: no queda nada en el inventario. Quítalo de la cuenta.`
              : `No alcanza "${p.nombre}": la cuenta pide ${legible(unidades)} y solo hay ${legible(hay)}.`,
          );
        }
      }

      const total = detalles.reduce((s, d) => s + d.subtotal, 0);
      // Con transferencia o tarjeta se paga exacto
      const pagado = metodoPago === 'EFECTIVO' ? montoPagado : total;
      if (pagado < total) {
        throw new ErrorVenta(`Faltan ${pesos(total - pagado)}: el total es ${pesos(total)} y recibiste ${pesos(pagado)}.`);
      }
      const vueltas = pagado - total;

      const venta = await db.query<{ id: number }>(
        `INSERT INTO ventas (fecha, usuario_id, total, metodo_pago, monto_pagado, vueltas, cliente, cliente_documento,
                             tipo_comprobante, fe_estado, cliente_correo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [fecha, usuario.id, centavosATexto(total), metodoPago, centavosATexto(pagado), centavosATexto(vueltas),
          cliente || null, clienteDocumento || null, comprobante, comprobante === 'ELECTRONICA' ? 'PENDIENTE' : null,
          clienteCorreo || null],
      );
      const ventaId = Number(venta.rows[0].id);

      for (const d of detalles) {
        await db.query(
          `INSERT INTO detalle_venta (venta_id, producto_id, nombre_producto, presentacion, detalle_presentacion,
                                      cantidad, unidades_descontadas, precio_aplicado, costo_total, subtotal, costo_unitario)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
          [ventaId, d.productoId, d.nombre, d.presentacion, d.detalle, milesimasATexto(d.cantidad),
            milesimasATexto(d.unidades), centavosATexto(d.precio), centavosATexto(d.costo), centavosATexto(d.subtotal),
            centavosATexto(d.costoUnidad)],
        );
        // Precio cambiado a mano por el administrador al cobrar: queda en la auditoría
        if (d.precio !== d.precioNormal) {
          await anotar(db, {
            usuarioId: usuario.id, motivo: 'VENTA', productoId: d.productoId, ventaId,
            descripcion: `Cobró a otro precio en la venta #${ventaId}`,
            antes: { precio: centavosATexto(d.precioNormal) }, despues: { precio: centavosATexto(d.precio) },
          });
        }
      }
      for (const [id, unidades] of descuento) {
        await db.query('UPDATE productos SET stock = stock - $2, actualizado_en = now() WHERE id = $1',
          [id, milesimasATexto(unidades)]);
        // Sale primero el lote que vence antes
        await descontarLotes(db, ventaId, id, unidades);
      }
      return { ventaId, total, vueltas };
    }, { usuarioId: usuario.id, motivo: 'VENTA' });

    revalidatePath('/productos');
    revalidatePath('/cuentas');
    revalidatePath('/vencimientos');
    revalidatePath('/');
    return { ok: true, ...resultado };
  } catch (e) {
    if (e instanceof ErrorVenta) return { ok: false, error: e.message };
    throw e;
  }
}

/** Para la pantalla de venta: avisa si la caja de hoy ya se cerró. */
export async function cajaCerradaHoy(): Promise<boolean> {
  await requerirUsuario();
  return !!(await unaFila('SELECT 1 AS x FROM cierres_caja WHERE fecha = $1', [hoyTienda()]));
}
