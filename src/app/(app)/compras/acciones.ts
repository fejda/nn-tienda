'use server';

import { nombreComparable, nombreRepetido } from '@/lib/productos';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requerirAdmin } from '@/lib/auth';
import { consulta, transaccion } from '@/lib/db';
import { esFechaValida } from '@/lib/fechas';
import { aCentavos, aMilesimas, centavosATexto, milesimasATexto } from '@/lib/numeros';
import { leerArchivoFactura, MAX_BYTES_FACTURA, type ResultadoArchivo } from '@/lib/facturas/archivo';
import { buscarCoincidencia, type ProductoParaCoincidir } from '@/lib/facturas/coincidencias';
import { MARGEN_MAXIMO } from '@/lib/ganancia';
import type { FilaFactura } from '@/lib/facturas/tipos';
import type { ProductoCompra, RenglonRevision } from './tipos';

/** Lee el archivo subido (PDF, Excel, CSV, XML o ZIP de la factura electrónica). */
export async function leerFacturaSubida(form: FormData): Promise<ResultadoArchivo> {
  await requerirAdmin();
  const archivo = form.get('archivo');
  if (!(archivo instanceof File) || archivo.size === 0) return { ok: false, error: 'Elige el archivo de la factura.' };
  if (archivo.size > MAX_BYTES_FACTURA) {
    return { ok: false, error: `"${archivo.name}" pesa más de 4 MB. Si es un PDF escaneado, mejor tómale una foto a la factura.` };
  }
  return leerArchivoFactura(new Uint8Array(await archivo.arrayBuffer()), archivo.name.slice(0, 200));
}

type FilaProd = {
  id: number; nombre: string; unidad_medida: ProductoCompra['unidadMedida']; nombre_empaque: string; unidades_por_caja: number | null;
  stock: string; costo_unidad: string; precio_unidad: string | null; codigo_barras: string | null; codigo_barras_caja: string | null;
  principio_activo: string | null; vende_por_unidad: boolean; precio_caja: string | null; margen: string | null;
};
const aProductoCompra = (f: FilaProd): ProductoCompra => ({
  id: Number(f.id), nombre: f.nombre, codigoBarras: f.codigo_barras, unidadMedida: f.unidad_medida, nombreEmpaque: f.nombre_empaque,
  unidadesPorCaja: f.unidades_por_caja, stock: aMilesimas(f.stock), costoUnidad: aCentavos(f.costo_unidad),
  precioUnidad: f.precio_unidad === null ? null : aCentavos(f.precio_unidad),
  vendePorUnidad: f.vende_por_unidad, precioCaja: f.precio_caja === null ? null : aCentavos(f.precio_caja),
  margen: f.margen === null ? null : Number(f.margen),
});
const SELECT_PROD = `SELECT id, nombre, unidad_medida, nombre_empaque, unidades_por_caja, stock, costo_unidad, precio_unidad,
                            codigo_barras, codigo_barras_caja, principio_activo, vende_por_unidad, precio_caja, margen
                       FROM productos WHERE activo = TRUE`;

/** Busca a qué producto del inventario corresponde cada renglón de la factura. */
export async function prepararRevision(filas: FilaFactura[]): Promise<RenglonRevision[]> {
  await requerirAdmin();
  const lista = (Array.isArray(filas) ? filas : []).slice(0, 300);
  const productos = await consulta<FilaProd>(`${SELECT_PROD} ORDER BY id LIMIT 20000`);
  const porId = new Map(productos.map((p) => [Number(p.id), p]));
  const paraCoincidir: ProductoParaCoincidir[] = productos.map((p) => ({
    id: Number(p.id), nombre: p.nombre, codigoBarras: p.codigo_barras, codigoBarrasCaja: p.codigo_barras_caja, principioActivo: p.principio_activo,
  }));
  return lista.map((fila) => {
    const { mejor, opciones } = buscarCoincidencia({ descripcion: String(fila.descripcion ?? ''), codigo: fila.codigo }, paraCoincidir);
    return {
      fila,
      producto: mejor ? aProductoCompra(porId.get(mejor.id)!) : null,
      porEmpaque: mejor?.porEmpaque ?? false,
      exacto: !!mejor && mejor.puntaje === 1 && !!fila.codigo,
      opciones: opciones.map((o) => aProductoCompra(porId.get(o.id)!)),
    };
  });
}

/** Buscar otro producto a mano desde la revisión. */
export async function buscarProductoCompra(texto: string): Promise<ProductoCompra[]> {
  await requerirAdmin();
  const t = String(texto ?? '').trim().slice(0, 80);
  if (t.length < 2) return [];
  const filas = await consulta<FilaProd>(
    `${SELECT_PROD} AND (lower(nombre) LIKE $1 OR codigo_barras = $2 OR codigo_barras_caja = $2
                         OR lower(coalesce(principio_activo, '')) LIKE $1)
      ORDER BY lower(nombre) LIMIT 15`,
    [`%${t.toLowerCase()}%`, t],
  );
  return filas.map(aProductoCompra);
}

const DINERO_MAX = 99_999_999_999; // centavos
const esquema = z.object({
  proveedor: z.string().trim().max(150, 'El nombre del proveedor es muy largo (máximo 150 caracteres).'),
  numeroFactura: z.string().trim().max(60, 'El número de factura es muy largo (máximo 60 caracteres).'),
  fechaFactura: z.string().trim().refine((f) => f === '' || esFechaValida(f), 'La fecha de la factura no es válida.'),
  origen: z.enum(['MANUAL', 'FOTO', 'PDF', 'EXCEL', 'XML']),
  renglones: z.array(z.object({
    descripcion: z.string().trim().max(200),
    accion: z.enum(['sumar', 'crear']),
    productoId: z.number().int().positive().nullable(),
    enEmpaques: z.boolean(),
    cantidad: z.number().int().positive().max(9_999_999_000),
    costo: z.number().int().min(0).max(DINERO_MAX),
    actualizarCosto: z.boolean(),
    ganancia: z.number().min(0).max(MARGEN_MAXIMO).nullable(),
    actualizarPrecio: z.boolean(),
    precioUnidad: z.number().int().min(0).max(DINERO_MAX),
    precioEmpaque: z.number().int().min(0).max(DINERO_MAX),
    lote: z.string().trim().max(60),
    vencimiento: z.string().trim(),
    nombreNuevo: z.string().trim().max(150, 'el nombre es muy largo (máximo 150 caracteres)').default(''),
    nuevo: z.object({
      nombre: z.string().trim().max(150),
      codigoBarras: z.string().trim().max(64),
      precioUnidad: z.number().int().min(0).max(DINERO_MAX),
      vendePorUnidad: z.boolean(),
      unidadesPorEmpaque: z.number().int().min(2).max(100_000).nullable(),
      nombreEmpaque: z.string().trim().max(30),
      precioEmpaque: z.number().int().min(0).max(DINERO_MAX),
      categoriaId: z.number().int().positive().nullable(),
    }).nullable(),
  })).min(1, 'No hay productos para guardar: marca al menos uno.').max(300, 'La factura tiene más de 300 renglones: divídela en dos.'),
});

export type ResultadoCompra = { ok: true; compraId: number } | { ok: false; error: string; renglon?: number };

class ErrorCompra extends Error {
  constructor(mensaje: string, public renglon?: number) { super(mensaje); }
}

/**
 * Guarda la compra: suma al inventario los productos que ya existen, crea los nuevos,
 * registra lotes y vencimientos, y (si se pidió) actualiza el costo. Todo o nada.
 */
export async function guardarCompra(datos: unknown): Promise<ResultadoCompra> {
  const admin = await requerirAdmin();
  const r = esquema.safeParse(datos);
  if (!r.success) {
    const i = r.error.issues[0];
    const renglon = i?.path[0] === 'renglones' && typeof i.path[1] === 'number' ? i.path[1] : undefined;
    return { ok: false, error: renglon !== undefined ? `Renglón ${renglon + 1}: revisa los valores (${i.message}).` : i?.message ?? 'Datos no válidos', renglon };
  }
  const d = r.data;

  try {
    const compraId = await transaccion(async (db) => {
      const compra = await db.query<{ id: number }>(
        `INSERT INTO compras (proveedor, numero_factura, fecha_factura, total, origen, usuario_id)
         VALUES ($1, $2, $3, 0, $4, $5) RETURNING id`,
        [d.proveedor || null, d.numeroFactura || null, d.fechaFactura || null, d.origen, admin.id],
      );
      const compraId = Number(compra.rows[0].id);
      let total = 0;

      for (const [i, g] of d.renglones.entries()) {
        const n = i + 1;
        const fallar = (m: string): never => { throw new ErrorCompra(`Renglón ${n} (${g.descripcion || 'sin nombre'}): ${m}`, i); };
        if (g.vencimiento && (!esFechaValida(g.vencimiento) || g.vencimiento < '2000-01-01' || g.vencimiento > '2100-12-31')) {
          fallar('la fecha de vencimiento no es válida.');
        }

        let productoId: number;
        let unidadesPorCaja: number | null;
        let unidadMedida: string;
        if (g.accion === 'crear') {
          const nv = g.nuevo ?? fallar('faltan los datos del producto nuevo.');
          if (!nv.nombre) fallar('escribe el nombre del producto nuevo.');
          const conEmpaque = nv.unidadesPorEmpaque !== null;
          if (!nv.vendePorUnidad && !conEmpaque) fallar('marca que se vende suelto, o di cuántas unidades trae el empaque.');
          if (nv.vendePorUnidad && nv.precioUnidad <= 0) fallar('escribe el precio de venta por unidad.');
          if (conEmpaque && nv.precioEmpaque <= 0) fallar(`escribe el precio de venta del ${nv.nombreEmpaque || 'empaque'} completo.`);
          if (g.enEmpaques && !conEmpaque) fallar('la cantidad está en empaques, pero el producto no tiene empaque: di cuántas unidades trae.');
          const codigo = nv.codigoBarras || null;
          // El código de la factura suele ser el del distribuidor: el de barras se escanea o escribe a mano
          if (!codigo) fallar('falta el código de barras del producto nuevo. Escanéalo o escríbelo; es obligatorio.');
          if (codigo && !/^[A-Za-z0-9._-]+$/.test(codigo)) fallar('el código de barras solo puede tener letras sin tilde, números, punto y guiones.');
          if (codigo) {
            const otro = await db.query<{ nombre: string }>(
              'SELECT nombre FROM productos WHERE codigo_barras = $1 OR codigo_barras_caja = $1', [codigo]);
            if (otro.rowCount) fallar(`el código ${codigo} ya lo tiene "${otro.rows[0].nombre}". Elige ese producto en vez de crear uno nuevo.`);
          }
          const mismoNombre = await nombreRepetido(nv.nombre, null, db);
          if (mismoNombre) fallar(`ya hay un producto llamado "${mismoNombre}". Elige ese producto en vez de crear uno nuevo.`);
          const costoUnidad = g.enEmpaques && nv.unidadesPorEmpaque ? Math.round(g.costo / nv.unidadesPorEmpaque) : g.costo;
          const nuevo = await db.query<{ id: number }>(
            `INSERT INTO productos (nombre, codigo_barras, unidad_medida, vende_por_unidad, precio_unidad, costo_unidad,
                                    nombre_empaque, unidades_por_caja, precio_caja, stock, umbral_stock_bajo, categoria_id, margen)
             VALUES ($1, $2, 'UND', $3, $4, $5, $6, $7, $8, 0, 0, $9, $10) RETURNING id`,
            [nv.nombre, codigo, nv.vendePorUnidad, nv.vendePorUnidad ? centavosATexto(nv.precioUnidad) : null,
              centavosATexto(costoUnidad), (nv.nombreEmpaque || 'caja').toLowerCase(), nv.unidadesPorEmpaque,
              conEmpaque ? centavosATexto(nv.precioEmpaque) : null, nv.categoriaId, g.ganancia],
          );
          productoId = Number(nuevo.rows[0].id);
          unidadesPorCaja = nv.unidadesPorEmpaque;
          unidadMedida = 'UND';
        } else {
          if (!g.productoId) fallar('elige a qué producto del inventario corresponde, o márcalo como nuevo.');
          const p = await db.query<{ id: number; nombre: string; unidades_por_caja: number | null; unidad_medida: string; vende_por_unidad: boolean }>(
            'SELECT id, nombre, unidades_por_caja, unidad_medida, vende_por_unidad FROM productos WHERE id = $1 AND activo = TRUE FOR UPDATE', [g.productoId]);
          if (!p.rowCount) fallar('ese producto ya no existe en el inventario. Elige otro.');
          productoId = Number(p.rows[0].id);
          // Nombre como viene en la factura (el código de barras del producto no se toca)
          if (g.nombreNuevo && nombreComparable(g.nombreNuevo) !== nombreComparable(p.rows[0].nombre)) {
            const otro = await nombreRepetido(g.nombreNuevo, productoId, db);
            if (otro) fallar(`ya hay otro producto llamado "${otro}". Cambia el nombre nuevo o desmarca «Cambiarle el nombre».`);
            await db.query('UPDATE productos SET nombre = $2, actualizado_en = now() WHERE id = $1', [productoId, g.nombreNuevo]);
          }
          unidadesPorCaja = p.rows[0].unidades_por_caja;
          unidadMedida = p.rows[0].unidad_medida;
          if (g.enEmpaques && !unidadesPorCaja) fallar('ese producto no tiene empaque: escribe la cantidad en unidades.');
          // Nuevo precio de venta (a mano o calculado con el % de ganancia)
          if (g.actualizarPrecio) {
            const vendeSuelto = p.rows[0].vende_por_unidad;
            if (vendeSuelto && g.precioUnidad <= 0) fallar('escribe el precio de venta por unidad, o no marques «Cambiar el precio de venta».');
            if (unidadesPorCaja && g.precioEmpaque <= 0) fallar('escribe el precio de venta del empaque, o no marques «Cambiar el precio de venta».');
            await db.query(
              `UPDATE productos SET precio_unidad = CASE WHEN vende_por_unidad THEN $2::numeric ELSE precio_unidad END,
                                    precio_caja = CASE WHEN unidades_por_caja IS NOT NULL THEN $3::numeric ELSE precio_caja END,
                                    margen = COALESCE($4, margen)
                WHERE id = $1`,
              [productoId, vendeSuelto ? centavosATexto(g.precioUnidad) : null, unidadesPorCaja ? centavosATexto(g.precioEmpaque) : null, g.ganancia],
            );
          }
        }

        if ((g.enEmpaques || unidadMedida === 'UND') && g.cantidad % 1000 !== 0) fallar('la cantidad va en números enteros.');
        const unidades = g.enEmpaques ? g.cantidad * unidadesPorCaja! : g.cantidad;
        if (unidades > 9_999_999_000) fallar('la cantidad es demasiado grande.');
        const subtotal = Math.round((g.costo * g.cantidad) / 1000);
        total += subtotal;

        await db.query('UPDATE productos SET stock = stock + $2, actualizado_en = now() WHERE id = $1', [productoId, milesimasATexto(unidades)]);
        if (g.accion === 'sumar' && g.actualizarCosto && g.costo > 0) {
          const costoUnidad = g.enEmpaques ? Math.round(g.costo / unidadesPorCaja!) : g.costo;
          await db.query('UPDATE productos SET costo_unidad = $2 WHERE id = $1', [productoId, centavosATexto(costoUnidad)]);
        }
        let loteId: number | null = null;
        if (g.lote || g.vencimiento) {
          const l = await db.query<{ id: number }>(
            `INSERT INTO lotes (producto_id, codigo, vencimiento, cantidad_inicial, cantidad, compra_id)
             VALUES ($1, $2, $3, $4, $4, $5) RETURNING id`,
            [productoId, g.lote || null, g.vencimiento || null, milesimasATexto(unidades), compraId],
          );
          loteId = Number(l.rows[0].id);
        }
        await db.query(
          `INSERT INTO compra_detalle (compra_id, producto_id, descripcion, nuevo, unidades, costo_unidad, subtotal, lote_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [compraId, productoId, (g.descripcion || g.nuevo?.nombre || 'Sin descripción').slice(0, 200), g.accion === 'crear', milesimasATexto(unidades),
            centavosATexto(unidades > 0 ? Math.round((subtotal * 1000) / unidades) : 0), centavosATexto(subtotal), loteId],
        );
      }
      await db.query('UPDATE compras SET total = $2 WHERE id = $1', [compraId, centavosATexto(total)]);
      return compraId;
    }, { usuarioId: admin.id, motivo: 'COMPRA' });
    revalidatePath('/productos');
    revalidatePath('/compras');
    revalidatePath('/vencimientos');
    revalidatePath('/');
    return { ok: true, compraId };
  } catch (e) {
    if (e instanceof ErrorCompra) return { ok: false, error: e.message, renglon: e.renglon };
    if (typeof e === 'object' && e && 'code' in e && e.code === '23505') {
      return { ok: false, error: 'Un código de barras de un producto nuevo lo acaba de guardar otro producto. Revisa los códigos y vuelve a guardar.' };
    }
    throw e;
  }
}
