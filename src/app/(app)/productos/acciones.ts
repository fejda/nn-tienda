'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requerirAdmin } from '@/lib/auth';
import { consulta, transaccion, unaFila } from '@/lib/db';
import { centavosATexto, milesimasATexto } from '@/lib/numeros';

/** Lo que devuelve el formulario si algo está mal: errores por campo y lo que se escribió. */
export type EstadoProducto = {
  errores?: Record<string, string>;
  general?: string;
  valores?: Record<string, string>;
  intento?: number;
};

// ---------- Ayudas para leer números del formulario ----------
// Acepta "1800", "1.800" (punto de miles) o "1800,50" (coma decimal).
function aNumero(texto: string): number {
  let t = texto.trim().replace(/\s|\$/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');
  t = t.replace(',', '.');
  return t === '' ? NaN : Number(t);
}

const dinero = (campo: string) =>
  z.string().transform((t, ctx) => {
    const n = aNumero(t);
    if (!Number.isFinite(n) || n < 0 || n > 9_999_999_999) {
      ctx.addIssue({ code: 'custom', message: `Escribe un valor válido para ${campo}` });
      return z.NEVER;
    }
    return Math.round(n * 100); // centavos
  });

const cantidadNoNegativa = (campo: string) =>
  z.string().transform((t, ctx) => {
    const n = t.trim() === '' ? 0 : aNumero(t);
    if (!Number.isFinite(n) || n < 0 || n > 9_999_999) {
      ctx.addIssue({ code: 'custom', message: `Escribe una cantidad válida para ${campo}` });
      return z.NEVER;
    }
    return Math.round(n * 1000); // milésimas
  });

const codigo = z
  .string()
  .trim()
  .max(64)
  .refine((c) => c === '' || /^[A-Za-z0-9._-]+$/.test(c), 'Solo letras, números, punto y guiones')
  .transform((c) => (c === '' ? null : c));

const textoOpcional = (max: number) =>
  z.string().trim().max(max).transform((t) => (t === '' ? null : t));

const esquemaBase = z.object({
  id: z.string().transform((t) => (t ? Number(t) : null)),
  nombre: z.string().trim().min(1, 'Escribe el nombre').max(150),
  categoriaId: z.string().transform((t) => (t && t !== 'nueva' ? Number(t) : null)),
  categoriaNueva: textoOpcional(60),
  unidadMedida: z.enum(['UND', 'KG', 'LB', 'L']),
  codigoBarras: codigo,
  vendePorUnidad: z.boolean(),
  tieneEmpaque: z.boolean(),
  descripcion: textoOpcional(2000),
});

function leer(form: FormData, campo: string): string {
  const v = form.get(campo);
  return typeof v === 'string' ? v : '';
}

/** Crear o editar un producto. Solo el administrador. */
export async function guardarProducto(previo: EstadoProducto, form: FormData): Promise<EstadoProducto> {
  await requerirAdmin();

  const valores: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === 'string') valores[k] = v;
  const intento = (previo.intento ?? 0) + 1;
  const errores: Record<string, string> = {};
  const fallar = (general?: string) => ({ errores, general, valores, intento });

  const base = esquemaBase.safeParse({
    id: leer(form, 'id'),
    nombre: leer(form, 'nombre'),
    categoriaId: leer(form, 'categoriaId'),
    categoriaNueva: leer(form, 'categoriaNueva'),
    unidadMedida: leer(form, 'unidadMedida') || 'UND',
    codigoBarras: leer(form, 'codigoBarras'),
    vendePorUnidad: form.get('vendePorUnidad') === 'on',
    tieneEmpaque: form.get('tieneEmpaque') === 'on',
    descripcion: leer(form, 'descripcion'),
  });
  if (!base.success) {
    for (const issue of base.error.issues) errores[String(issue.path[0])] = issue.message;
    return fallar();
  }
  const d = base.data;
  const porPieza = d.unidadMedida === 'UND';
  const tieneEmpaque = d.tieneEmpaque && porPieza; // a granel no hay cajas

  if (!d.vendePorUnidad && !tieneEmpaque) {
    errores.vendePorUnidad = 'El producto debe venderse por unidad, por empaque, o de las dos formas';
  }

  // Precio por unidad (solo si se vende suelto)
  let precioUnidad: number | null = null;
  if (d.vendePorUnidad) {
    const r = dinero('el precio por unidad').safeParse(leer(form, 'precioUnidad'));
    if (r.success) precioUnidad = r.data; else errores.precioUnidad = r.error.issues[0].message;
  }

  // Empaque: caja, sobre, paquete...
  let unidadesPorCaja: number | null = null;
  let precioCaja: number | null = null;
  let codigoCaja: string | null = null;
  let nombreEmpaque = 'caja';
  if (tieneEmpaque) {
    nombreEmpaque = (leer(form, 'nombreEmpaque').trim().toLowerCase() || 'caja').slice(0, 30);
    const u = Number(leer(form, 'unidadesPorCaja'));
    if (!Number.isInteger(u) || u < 2 || u > 100_000) errores.unidadesPorCaja = 'Debe ser un número entero de 2 en adelante';
    else unidadesPorCaja = u;
    const r = dinero(`el precio del ${nombreEmpaque}`).safeParse(leer(form, 'precioCaja'));
    if (r.success) precioCaja = r.data; else errores.precioCaja = r.error.issues[0].message;
    const c = codigo.safeParse(leer(form, 'codigoBarrasCaja'));
    if (c.success) codigoCaja = c.data; else errores.codigoBarrasCaja = c.error.issues[0].message;
    if (codigoCaja && codigoCaja === d.codigoBarras) {
      errores.codigoBarrasCaja = 'El código del empaque debe ser distinto al de la unidad';
    }
  }

  // Costo: se puede escribir por unidad o por empaque completo (lo que diga la factura del proveedor)
  let costoUnidad = 0;
  const rCosto = dinero('el costo').safeParse(leer(form, 'costo') || '0');
  if (!rCosto.success) errores.costo = rCosto.error.issues[0].message;
  else {
    const costoDeEmpaque = leer(form, 'costoEs') === 'empaque' && unidadesPorCaja;
    costoUnidad = costoDeEmpaque ? Math.round(rCosto.data / unidadesPorCaja!) : rCosto.data;
  }

  // Stock: con empaque se escribe "cajas + sueltas"; si no, una sola cantidad
  let stock = 0;
  if (tieneEmpaque && unidadesPorCaja) {
    const cajas = cantidadNoNegativa('las cajas').safeParse(leer(form, 'stockCajas'));
    const sueltas = cantidadNoNegativa('las unidades sueltas').safeParse(leer(form, 'stockSueltas'));
    if (!cajas.success) errores.stockCajas = cajas.error.issues[0].message;
    if (!sueltas.success) errores.stockSueltas = sueltas.error.issues[0].message;
    if (cajas.success && sueltas.success) stock = cajas.data * unidadesPorCaja + sueltas.data;
  } else {
    const r = cantidadNoNegativa('el stock').safeParse(leer(form, 'stock'));
    if (r.success) stock = r.data; else errores.stock = r.error.issues[0].message;
  }
  const umbral = cantidadNoNegativa('el aviso de stock bajo').safeParse(leer(form, 'umbral') || '5');
  if (!umbral.success) errores.umbral = umbral.error.issues[0].message;

  if (porPieza && stock % 1000 !== 0) errores.stock = errores.stockSueltas = 'Las unidades deben ser números enteros';

  // Códigos repetidos en otros productos (sea como código de unidad o de empaque)
  for (const [campo, valor] of [['codigoBarras', d.codigoBarras], ['codigoBarrasCaja', codigoCaja]] as const) {
    if (!valor || errores[campo]) continue;
    const otro = await unaFila<{ nombre: string }>(
      `SELECT nombre FROM productos
        WHERE (codigo_barras = $1 OR codigo_barras_caja = $1) AND id <> COALESCE($2, 0)`,
      [valor, d.id],
    );
    if (otro) errores[campo] = `Ese código ya lo tiene "${otro.nombre}"`;
  }

  if (Object.keys(errores).length > 0) return fallar('Revisa los campos marcados.');

  const filaValores = [
    d.nombre, d.codigoBarras, d.unidadMedida, d.vendePorUnidad,
    precioUnidad === null ? null : centavosATexto(precioUnidad), centavosATexto(costoUnidad),
    nombreEmpaque, unidadesPorCaja, precioCaja === null ? null : centavosATexto(precioCaja), codigoCaja,
    milesimasATexto(stock), milesimasATexto(umbral.success ? umbral.data : 5000), d.descripcion,
  ];

  let id: number;
  try {
    id = await transaccion(async (db) => {
      // Categoría nueva escrita a mano (si ya existe, se reutiliza)
      let categoriaId = d.categoriaId;
      if (leer(form, 'categoriaId') === 'nueva' && d.categoriaNueva) {
        const r = await db.query<{ id: number }>(
          `INSERT INTO categorias (nombre) VALUES ($1)
           ON CONFLICT (nombre) DO UPDATE SET nombre = EXCLUDED.nombre RETURNING id`,
          [d.categoriaNueva],
        );
        categoriaId = r.rows[0].id;
      }

      if (d.id === null) {
        const r = await db.query<{ id: number }>(
          `INSERT INTO productos (nombre, codigo_barras, unidad_medida, vende_por_unidad, precio_unidad,
                                  costo_unidad, nombre_empaque, unidades_por_caja, precio_caja,
                                  codigo_barras_caja, stock, umbral_stock_bajo, descripcion, categoria_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
          [...filaValores, categoriaId],
        );
        return r.rows[0].id;
      }
      const r = await db.query<{ id: number }>(
        `UPDATE productos SET nombre=$1, codigo_barras=$2, unidad_medida=$3, vende_por_unidad=$4,
                precio_unidad=$5, costo_unidad=$6, nombre_empaque=$7, unidades_por_caja=$8, precio_caja=$9,
                codigo_barras_caja=$10, stock=$11, umbral_stock_bajo=$12, descripcion=$13, categoria_id=$14,
                actualizado_en=now()
          WHERE id=$15 AND activo = TRUE RETURNING id`,
        [...filaValores, categoriaId, d.id],
      );
      if (r.rowCount === 0) throw new Error('NO_EXISTE');
      return r.rows[0].id;
    });
  } catch (e) {
    if (e instanceof Error && e.message === 'NO_EXISTE') return fallar('Ese producto ya no existe.');
    // Dos personas guardando el mismo código al mismo tiempo
    if (typeof e === 'object' && e && 'code' in e && e.code === '23505') {
      return fallar('Ese código de barras ya está en uso.');
    }
    throw e;
  }

  revalidatePath('/productos');
  redirect(`/productos?guardado=${id}`);
}

/** Sumar mercancía que llegó (no reemplaza el stock, lo aumenta). */
export async function entradaMercancia(form: FormData): Promise<void> {
  await requerirAdmin();
  const id = Number(form.get('id'));
  const cajas = Number(String(form.get('cajas') ?? '0').replace(',', '.') || 0);
  const sueltas = Number(String(form.get('sueltas') ?? '0').replace(',', '.') || 0);
  if (!Number.isInteger(id) || !Number.isFinite(cajas) || !Number.isFinite(sueltas) || cajas < 0 || sueltas < 0) {
    redirect(`/productos/${id}?error=entrada`);
  }
  const p = await unaFila<{ unidades_por_caja: number | null; unidad_medida: string }>(
    'SELECT unidades_por_caja, unidad_medida FROM productos WHERE id = $1 AND activo = TRUE', [id],
  );
  if (!p) redirect('/productos');
  const porCaja = p.unidades_por_caja ?? 0;
  const total = Math.round((cajas * porCaja + sueltas) * 1000);
  if (total <= 0 || total > 9_999_999_000 || (p.unidad_medida === 'UND' && (!Number.isInteger(cajas) || !Number.isInteger(sueltas)))) {
    redirect(`/productos/${id}?error=entrada`);
  }
  await consulta('UPDATE productos SET stock = stock + $2, actualizado_en = now() WHERE id = $1',
    [id, milesimasATexto(total)]);
  revalidatePath('/productos');
  redirect(`/productos/${id}?entrada=ok`);
}

/** No se borra (las ventas viejas lo necesitan), solo se oculta. */
export async function desactivarProducto(form: FormData): Promise<void> {
  await requerirAdmin();
  const id = Number(form.get('id'));
  if (Number.isInteger(id)) {
    await consulta('UPDATE productos SET activo = FALSE, actualizado_en = now() WHERE id = $1', [id]);
  }
  revalidatePath('/productos');
  redirect('/productos?desactivado=1');
}
