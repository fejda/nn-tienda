'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requerirAdmin } from '@/lib/auth';
import { consulta, transaccion, unaFila } from '@/lib/db';
import {
  cantidad, centavosATexto, milesimasATexto, NOMBRE_UNIDAD, plural, stockLegible, type UnidadMedida,
} from '@/lib/numeros';
import { detectarTipoImagen, MAX_BYTES_IMAGEN, tamanoLegible } from '@/lib/imagenes';
import { nombreComparable, nombreRepetido, productoPorId } from '@/lib/productos';
import { esFechaValida } from '@/lib/fechas';
import { ajustarLotesAlStock } from '@/lib/lotes';
import { descargarImagenCatalogo } from '@/lib/catalogo';
import { leerMargen, MARGEN_MAXIMO } from '@/lib/ganancia';
import { aNumero, citar, leerCantidad, leerDinero, mayuscula, resumenErrores } from './campos';
import type { ProductoVenta } from '../vender/tipos';

/** Lo que devuelve el formulario si algo está mal: errores por campo y lo que se escribió. */
export type EstadoProducto = {
  errores?: Record<string, string>;
  general?: string;
  valores?: Record<string, string>;
  intento?: number;
};

const codigo = (campo: string) =>
  z
    .string()
    .trim()
    .max(64, `${mayuscula(campo)} es muy largo (máximo 64 caracteres).`)
    .superRefine((c, ctx) => {
      const raros = [...new Set(c.replace(/[A-Za-z0-9._-]/g, ''))].join(' ');
      if (raros) {
        ctx.addIssue({
          code: 'custom',
          message: `${mayuscula(campo)} solo puede tener letras sin tilde, números, punto y guiones. Sobra: ${raros === ' ' ? 'un espacio' : raros}`,
        });
      }
    })
    .transform((c) => (c === '' ? null : c));

const textoOpcional = (max: number, campo: string) =>
  z.string().trim()
    .max(max, `${mayuscula(campo)} es muy largo (máximo ${max} caracteres).`)
    .transform((t) => (t === '' ? null : t));

const esquemaBase = z.object({
  id: z.string().transform((t) => (t ? Number(t) : null)),
  nombre: z.string().trim()
    .min(1, 'Escribe el nombre del producto.')
    .max(150, 'El nombre es muy largo (máximo 150 caracteres).'),
  categoriaId: z.string().transform((t) => (t && t !== 'nueva' ? Number(t) : null)),
  categoriaNueva: textoOpcional(60, 'el nombre de la categoría'),
  unidadMedida: z.enum(['UND', 'KG', 'LB', 'L'], 'Elige cómo se mide el producto.'),
  codigoBarras: codigo('el código de barras'),
  sku: codigo('el código interno').refine((c) => c === null || c.length <= 40, 'El código interno es muy largo (máximo 40 caracteres).'),
  vendePorUnidad: z.boolean(),
  tieneEmpaque: z.boolean(),
  descripcion: textoOpcional(2000, 'las notas'),
  laboratorio: textoOpcional(150, 'el laboratorio o marca'),
  registroSanitario: textoOpcional(60, 'el registro sanitario'),
  principioActivo: textoOpcional(300, 'el principio activo'),
  formaFarmaceutica: textoOpcional(100, 'la forma farmacéutica'),
  cum: textoOpcional(30, 'el CUM'),
  requiereFormula: z.boolean(),
});

function leer(form: FormData, campo: string): string {
  const v = form.get(campo);
  return typeof v === 'string' ? v : '';
}

/** "3 und", "2,5 kg" */
function enUnidades(milesimas: number, unidad: UnidadMedida): string {
  return unidad === 'UND' ? `${cantidad(milesimas)} und` : `${cantidad(milesimas)} ${NOMBRE_UNIDAD[unidad]}`;
}

/** Aviso por defecto: 5, pero siempre menor que lo que hay (uno menos si hay 5 o menos; 0 si no hay nada). */
function umbralPorDefecto(stock: number): number {
  return Math.max(0, Math.min(5000, stock - 1000));
}

/** Crear o editar un producto. Solo el administrador. */
export async function guardarProducto(previo: EstadoProducto, form: FormData): Promise<EstadoProducto> {
  const admin = await requerirAdmin();

  const valores: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === 'string') valores[k] = v;
  const intento = (previo.intento ?? 0) + 1;
  const errores: Record<string, string> = {};

  // Foto: el navegador ya la achicó; aquí se revisa de nuevo (nunca se confía en el navegador)
  const archivo = form.get('imagen');
  const eligioFoto = archivo instanceof File && archivo.size > 0;
  let imagen: { tipo: string; datos: Buffer } | null = null;
  if (eligioFoto) {
    if (archivo.size > MAX_BYTES_IMAGEN) {
      errores.imagen = `La foto pesa ${tamanoLegible(archivo.size)} y el máximo es ${tamanoLegible(MAX_BYTES_IMAGEN)}. Elige otra o tómala de nuevo con la cámara.`;
    } else {
      const datos = Buffer.from(await archivo.arrayBuffer());
      const tipo = detectarTipoImagen(datos);
      if (tipo) imagen = { tipo, datos };
      else errores.imagen = `"${citar(archivo.name)}" no es una foto JPG, PNG o WEBP.`;
    }
  }
  const quitarImagen = form.get('quitarImagen') === 'on';
  // Foto elegida del catálogo (Open Food/Beauty Facts): se descarga aquí, solo de esos sitios
  const imagenCatalogo = leer(form, 'imagenCatalogo');
  if (!imagen && !eligioFoto && !quitarImagen && imagenCatalogo) {
    imagen = await descargarImagenCatalogo(imagenCatalogo);
  }

  const fallar = (general?: string): EstadoProducto => ({
    errores,
    general: general ?? resumenErrores(errores),
    // La foto elegida se pierde al volver a mostrar el formulario: se avisa para elegirla otra vez
    valores: eligioFoto && !errores.imagen ? { ...valores, imagenPerdida: '1' } : valores,
    intento,
  });

  const base = esquemaBase.safeParse({
    id: leer(form, 'id'),
    nombre: leer(form, 'nombre'),
    categoriaId: leer(form, 'categoriaId'),
    categoriaNueva: leer(form, 'categoriaNueva'),
    unidadMedida: leer(form, 'unidadMedida') || 'UND',
    codigoBarras: leer(form, 'codigoBarras'),
    sku: leer(form, 'sku'),
    vendePorUnidad: form.get('vendePorUnidad') === 'on',
    tieneEmpaque: form.get('tieneEmpaque') === 'on',
    descripcion: leer(form, 'descripcion'),
    laboratorio: leer(form, 'laboratorio'),
    registroSanitario: leer(form, 'registroSanitario'),
    principioActivo: leer(form, 'principioActivo'),
    formaFarmaceutica: leer(form, 'formaFarmaceutica'),
    cum: leer(form, 'cum'),
    requiereFormula: form.get('requiereFormula') === 'on',
  });
  if (!base.success) {
    for (const issue of base.error.issues) errores[String(issue.path[0])] ??= issue.message;
    return fallar();
  }
  const d = base.data;

  // Al editar se necesita cómo estaba antes (para los líquidos y para el aviso de pocas unidades)
  const actual = d.id === null ? null : await productoPorId(d.id);
  if (d.id !== null && (!actual || !actual.activo)) {
    return fallar('Este producto ya no existe: alguien lo quitó de la lista. Vuelve a Productos.');
  }

  if (leer(form, 'categoriaId') === 'nueva' && !d.categoriaNueva) {
    errores.categoriaNueva = 'Escribe el nombre de la nueva categoría, o elige una de la lista.';
  }

  // Los líquidos se venden por botella (unidad). "Litros a granel" solo queda para productos viejos.
  if (d.unidadMedida === 'L' && actual?.unidadMedida !== 'L') {
    errores.unidadMedida = 'Los líquidos se venden por botella completa: elige "Unidades" y pon el tamaño en el nombre (ej.: Aceite 1 L).';
  }

  const porPieza = d.unidadMedida === 'UND';
  const tieneEmpaque = d.tieneEmpaque && porPieza; // a granel no hay cajas
  const unidadTexto = porPieza ? 'unidad' : NOMBRE_UNIDAD[d.unidadMedida];

  if (!d.vendePorUnidad && !tieneEmpaque) {
    errores.vendePorUnidad = porPieza
      ? 'Marca al menos una forma de venderlo: por unidad, por empaque completo, o las dos.'
      : `Marca "Se vende por ${unidadTexto}": es la única forma de vender un producto a granel.`;
  }

  // Precio por unidad (solo si se vende suelto)
  let precioUnidad: number | null = null;
  if (d.vendePorUnidad) {
    const r = leerDinero(leer(form, 'precioUnidad'), `el precio por ${unidadTexto}`, { mayorQueCero: true });
    if (r.ok) precioUnidad = r.valor; else errores.precioUnidad = r.error;
  }

  // Empaque: caja, sobre, paquete...
  let unidadesPorCaja: number | null = null;
  let precioCaja: number | null = null;
  let codigoCaja: string | null = null;
  let nombreEmpaque = 'caja';
  if (tieneEmpaque) {
    nombreEmpaque = (leer(form, 'nombreEmpaque').trim().toLowerCase() || 'caja').slice(0, 30);
    const texto = leer(form, 'unidadesPorCaja').trim();
    const u = aNumero(texto);
    if (texto === '') errores.unidadesPorCaja = `Escribe cuántas unidades trae cada ${nombreEmpaque}.`;
    else if (!Number.isFinite(u)) errores.unidadesPorCaja = `"${citar(texto)}" no es un número. Escribe cuántas unidades trae cada ${nombreEmpaque}, por ejemplo 12.`;
    else if (!Number.isInteger(u)) errores.unidadesPorCaja = `Las unidades por ${nombreEmpaque} van en número entero; escribiste ${citar(texto)}.`;
    else if (u < 2) errores.unidadesPorCaja = `Cada ${nombreEmpaque} debe traer al menos 2 unidades. Si trae 1, quita la opción de empaque y véndelo por unidad.`;
    else if (u > 100_000) errores.unidadesPorCaja = `Son demasiadas unidades por ${nombreEmpaque} (máximo 100.000).`;
    else unidadesPorCaja = u;

    const r = leerDinero(leer(form, 'precioCaja'), `el precio del ${nombreEmpaque}`, { mayorQueCero: true });
    if (r.ok) precioCaja = r.valor; else errores.precioCaja = r.error;
    const c = codigo(`el código del ${nombreEmpaque}`).safeParse(leer(form, 'codigoBarrasCaja'));
    if (c.success) codigoCaja = c.data; else errores.codigoBarrasCaja = c.error.issues[0].message;
    if (codigoCaja && codigoCaja === d.codigoBarras) {
      errores.codigoBarrasCaja = `El código del ${nombreEmpaque} es igual al de la unidad; deben ser distintos. Si no tiene otro, déjalo vacío.`;
    }
  }

  // Costo: se puede escribir por unidad o por empaque completo (lo que diga la factura del proveedor)
  let costoUnidad = 0;
  const costoDeEmpaque = leer(form, 'costoEs') === 'empaque' && tieneEmpaque;
  const rCosto = leerDinero(leer(form, 'costo'), costoDeEmpaque ? `el costo del ${nombreEmpaque}` : 'el costo', { siVacio: 0 });
  if (!rCosto.ok) errores.costo = rCosto.error;
  else if (costoDeEmpaque && unidadesPorCaja) costoUnidad = Math.round(rCosto.valor / unidadesPorCaja);
  else if (!costoDeEmpaque) costoUnidad = rCosto.valor;

  // % de ganancia: queda guardado en el producto y se usa al llegar las facturas
  const textoMargen = leer(form, 'margen');
  const margen = leerMargen(textoMargen);
  if (Number.isNaN(margen)) {
    errores.margen = `"${citar(textoMargen)}" no es un porcentaje válido. Escribe un número de 0 a ${MARGEN_MAXIMO}, por ejemplo 30.`;
  }

  // Stock: con empaque se escribe "cajas + sueltas"; si no, una sola cantidad
  let stock: number | null = null;
  if (tieneEmpaque) {
    const cajas = leerCantidad(leer(form, 'stockCajas'), `los ${plural(nombreEmpaque)} cerrados`, { entero: true, siVacio: 0 });
    const sueltas = leerCantidad(leer(form, 'stockSueltas'), 'las unidades sueltas', { entero: true, siVacio: 0 });
    if (!cajas.ok) errores.stockCajas = cajas.error;
    if (!sueltas.ok) errores.stockSueltas = sueltas.error;
    if (cajas.ok && sueltas.ok && unidadesPorCaja) stock = cajas.valor * unidadesPorCaja + sueltas.valor;
  } else {
    const r = leerCantidad(leer(form, 'stock'), 'la cantidad disponible', { entero: porPieza, siVacio: 0 });
    if (r.ok) stock = r.valor; else errores.stock = r.error;
  }

  // Aviso de pocas unidades: tiene que ser MENOR que lo que hay ahora (si es igual o mayor, ya estaría avisando).
  // Vacío = 5, o uno menos de lo que hay si hay 5 o menos (0 si no hay nada).
  let umbral: number | null = null;
  const textoUmbral = leer(form, 'umbral');
  const rUmbral = leerCantidad(textoUmbral, 'el aviso de pocas unidades', { entero: porPieza });
  if (textoUmbral.trim() === '') umbral = stock === null ? null : umbralPorDefecto(stock);
  else if (!rUmbral.ok) errores.umbral = rUmbral.error;
  else umbral = rUmbral.valor;

  if (umbral !== null && stock !== null) {
    // Al editar solo se revisa si cambió el aviso o el inventario: es normal que, con las ventas,
    // queden menos unidades que el aviso (justo para eso es el aviso).
    const cambio = !actual || actual.umbral !== umbral || actual.stock !== stock;
    const problema = stock > 0 ? umbral >= stock : umbral > 0;
    if (cambio && problema) {
      const hay = tieneEmpaque && unidadesPorCaja
        ? stockLegible(stock, 'UND', unidadesPorCaja, nombreEmpaque)
        : enUnidades(stock, d.unidadMedida);
      errores.umbral = stock <= 0
        ? `No hay unidades disponibles, así que el aviso debe ser 0 (o déjalo vacío).`
        : `El aviso debe ser menor que lo que hay: hay ${hay} y escribiste ${enUnidades(umbral, d.unidadMedida)}. ` +
          (porPieza ? `Escribe ${cantidad(Math.max(0, stock - 1000))} o menos.` : `Escribe menos de ${cantidad(stock)}.`);
    }
  }

  // Códigos repetidos en otros productos (sea como código de unidad o de empaque)
  for (const [campo, valor] of [['codigoBarras', d.codigoBarras], ['codigoBarrasCaja', codigoCaja]] as const) {
    if (!valor || errores[campo]) continue;
    const otro = await unaFila<{ nombre: string; activo: boolean }>(
      `SELECT nombre, activo FROM productos
        WHERE (codigo_barras = $1 OR codigo_barras_caja = $1) AND id <> COALESCE($2, 0)`,
      [valor, d.id],
    );
    if (otro) {
      errores[campo] = otro.activo
        ? `El código ${valor} ya lo tiene "${otro.nombre}". Cada código debe ser de un solo producto.`
        : `El código ${valor} lo tiene "${otro.nombre}", un producto que quitaste de la lista. Usa otro código.`;
    }
  }

  // Nombre repetido: al crear, o al editar si se le cambió el nombre
  // (un repetido que ya existía se puede seguir editando sin cambiarle el nombre).
  if (d.nombre && !errores.nombre) {
    const anterior = d.id === null ? null
      : (await unaFila<{ nombre: string }>('SELECT nombre FROM productos WHERE id = $1', [d.id]))?.nombre ?? null;
    if (anterior === null || nombreComparable(anterior) !== nombreComparable(d.nombre)) {
      const otro = await nombreRepetido(d.nombre, d.id);
      if (otro) errores.nombre = `Ya hay un producto llamado "${otro}". Búscalo y edítalo, o usa otro nombre (por ejemplo con la presentación o el laboratorio).`;
    }
  }

  if (d.sku && !errores.sku) {
    const otro = await unaFila<{ nombre: string }>(
      'SELECT nombre FROM productos WHERE lower(sku) = lower($1) AND id <> COALESCE($2, 0)', [d.sku, d.id]);
    if (otro) errores.sku = `El código interno ${d.sku} ya lo tiene "${otro.nombre}". Cada producto lleva uno distinto.`;
  }

  // Fecha de vencimiento (opcional, solo al crear): se guarda como el primer lote con la cantidad inicial
  const vence = d.id === null ? leer(form, 'vencimiento').trim() : '';
  if (vence) {
    if (!esFechaValida(vence) || vence < '2000-01-01' || vence > '2100-12-31') {
      errores.vencimiento = 'La fecha de vencimiento no es válida. Elígela en el calendario o déjala vacía.';
    } else if (stock !== null && stock <= 0) {
      errores.vencimiento = 'Para guardar la fecha de vencimiento escribe cuántas unidades tienes, o deja la fecha vacía.';
    }
  }

  if (Object.keys(errores).length > 0 || stock === null || umbral === null) return fallar();

  const filaValores = [
    d.nombre, d.codigoBarras, d.unidadMedida, d.vendePorUnidad,
    precioUnidad === null ? null : centavosATexto(precioUnidad), centavosATexto(costoUnidad),
    nombreEmpaque, unidadesPorCaja, precioCaja === null ? null : centavosATexto(precioCaja), codigoCaja,
    milesimasATexto(stock), milesimasATexto(umbral), d.descripcion,
  ];
  const datosDrogueria = [d.laboratorio, d.registroSanitario, d.principioActivo, d.formaFarmaceutica, d.cum, d.requiereFormula, margen, d.sku];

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

      let productoId: number;
      if (d.id === null) {
        const r = await db.query<{ id: number }>(
          `INSERT INTO productos (nombre, codigo_barras, unidad_medida, vende_por_unidad, precio_unidad,
                                  costo_unidad, nombre_empaque, unidades_por_caja, precio_caja,
                                  codigo_barras_caja, stock, umbral_stock_bajo, descripcion, categoria_id,
                                  laboratorio, registro_sanitario, principio_activo, forma_farmaceutica, cum,
                                  requiere_formula, margen, sku)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22) RETURNING id`,
          [...filaValores, categoriaId, ...datosDrogueria],
        );
        productoId = Number(r.rows[0].id);
      } else {
        const r = await db.query<{ id: number }>(
          `UPDATE productos SET nombre=$1, codigo_barras=$2, unidad_medida=$3, vende_por_unidad=$4,
                  precio_unidad=$5, costo_unidad=$6, nombre_empaque=$7, unidades_por_caja=$8, precio_caja=$9,
                  codigo_barras_caja=$10, stock=$11, umbral_stock_bajo=$12, descripcion=$13, categoria_id=$14,
                  laboratorio=$15, registro_sanitario=$16, principio_activo=$17, forma_farmaceutica=$18, cum=$19,
                  requiere_formula=$20, margen=$21, sku=$22, actualizado_en=now()
            WHERE id=$23 AND activo = TRUE RETURNING id`,
          [...filaValores, categoriaId, ...datosDrogueria, d.id],
        );
        if (r.rowCount === 0) throw new Error('NO_EXISTE');
        productoId = Number(r.rows[0].id);
      }

      // Producto nuevo con fecha de vencimiento: la cantidad inicial queda como su primer lote
      if (d.id === null && vence && stock > 0) {
        await db.query(
          `INSERT INTO lotes (producto_id, codigo, vencimiento, cantidad_inicial, cantidad)
           VALUES ($1, NULL, $2, $3, $3)`,
          [productoId, vence, milesimasATexto(stock)],
        );
      }

      // Si se corrigió el inventario a la baja, los lotes no pueden sumar más de lo que hay
      if (d.id !== null) await ajustarLotesAlStock(db, productoId);

      if (imagen) {
        await db.query(
          `INSERT INTO imagenes_producto (producto_id, tipo, datos) VALUES ($1, $2, $3)
           ON CONFLICT (producto_id) DO UPDATE SET tipo = EXCLUDED.tipo, datos = EXCLUDED.datos, actualizado_en = now()`,
          [productoId, imagen.tipo, imagen.datos],
        );
        // La versión es la hora en segundos: nunca se repite, así el navegador no muestra una foto vieja
        await db.query(
          `UPDATE productos SET imagen_version = GREATEST(COALESCE(imagen_version, 0) + 1, extract(epoch FROM now())::int)
            WHERE id = $1`, [productoId],
        );
      } else if (quitarImagen) {
        await db.query('DELETE FROM imagenes_producto WHERE producto_id = $1', [productoId]);
        await db.query('UPDATE productos SET imagen_version = NULL WHERE id = $1', [productoId]);
      }
      return productoId;
    }, { usuarioId: admin.id, motivo: d.id === null ? 'CREACION' : 'EDICION' });
  } catch (e) {
    if (e instanceof Error && e.message === 'NO_EXISTE') {
      return fallar('Este producto ya no existe: alguien lo quitó de la lista. Vuelve a Productos.');
    }
    // Dos personas guardando el mismo código al mismo tiempo
    if (typeof e === 'object' && e && 'code' in e && e.code === '23505') {
      return fallar('Ese código de barras o código interno lo acaba de guardar otro producto. Revísalo y vuelve a guardar.');
    }
    throw e;
  }

  revalidatePath('/productos');
  redirect(`/productos?guardado=${id}`);
}

/** Por qué no se pudo sumar mercancía (la página muestra el mensaje). */
export type ErrorEntrada = 'numero' | 'negativo' | 'enteros' | 'cero' | 'grande' | 'lote' | 'fecha';

/** Sumar mercancía que llegó (no reemplaza el stock, lo aumenta). Puede traer lote y vencimiento. */
export async function entradaMercancia(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  const id = Number(form.get('id'));
  if (!Number.isInteger(id) || id <= 0) redirect('/productos');
  const p = await unaFila<{ unidades_por_caja: number | null; unidad_medida: string }>(
    'SELECT unidades_por_caja, unidad_medida FROM productos WHERE id = $1 AND activo = TRUE', [id],
  );
  if (!p) redirect('/productos');

  const fallar = (motivo: ErrorEntrada): never => redirect(`/productos/${id}?error=${motivo}`);
  const leerNumero = (campo: string) => {
    const t = String(form.get(campo) ?? '').trim();
    return t === '' ? 0 : aNumero(t);
  };
  const cajas = p.unidades_por_caja ? leerNumero('cajas') : 0;
  const sueltas = leerNumero('sueltas');
  if (!Number.isFinite(cajas) || !Number.isFinite(sueltas)) fallar('numero');
  if (cajas < 0 || sueltas < 0) fallar('negativo');
  if (!Number.isInteger(cajas) || (p.unidad_medida === 'UND' && !Number.isInteger(sueltas))) fallar('enteros');
  const total = Math.round((cajas * (p.unidades_por_caja ?? 0) + sueltas) * 1000);
  if (total <= 0) fallar('cero');
  if (total > 9_999_999_000) fallar('grande');

  const lote = String(form.get('lote') ?? '').trim();
  const vence = String(form.get('vencimiento') ?? '').trim();
  if (lote.length > 60) fallar('lote');
  if (vence && (!esFechaValida(vence) || vence < '2000-01-01' || vence > '2100-12-31')) fallar('fecha');

  await transaccion(async (db) => {
    await db.query('UPDATE productos SET stock = stock + $2, actualizado_en = now() WHERE id = $1',
      [id, milesimasATexto(total)]);
    if (lote || vence) {
      await db.query(
        `INSERT INTO lotes (producto_id, codigo, vencimiento, cantidad_inicial, cantidad)
         VALUES ($1, $2, $3, $4, $4)`,
        [id, lote || null, vence || null, milesimasATexto(total)],
      );
    }
  }, { usuarioId: admin.id, motivo: 'ENTRADA' });
  revalidatePath('/productos');
  revalidatePath('/vencimientos');
  redirect(`/productos/${id}?entrada=ok`);
}

export type ErrorLote = 'lote-fecha' | 'lote-codigo' | 'lote-vacio' | 'lote-nada';

const fechaMala = (v: string) => !esFechaValida(v) || v < '2000-01-01' || v > '2100-12-31';

/** Cambiar la fecha de vencimiento (o el número) de un lote que ya existe. */
export async function editarLote(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  const id = Number(form.get('id'));
  const loteId = Number(form.get('lote_id'));
  if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(loteId) || loteId <= 0) redirect('/productos');
  const fallar = (motivo: ErrorLote): never => redirect(`/productos/${id}?errorLote=${motivo}#lotes`);
  const codigo = String(form.get('codigo') ?? '').trim();
  const vence = String(form.get('vencimiento') ?? '').trim();
  if (codigo.length > 60) fallar('lote-codigo');
  if (vence && fechaMala(vence)) fallar('lote-fecha');
  if (!codigo && !vence) fallar('lote-vacio');
  let cambio = 0;
  await transaccion(async (db) => {
    const r = await db.query(
      'UPDATE lotes SET codigo = $3, vencimiento = $4 WHERE id = $1 AND producto_id = $2',
      [loteId, id, codigo || null, vence || null]);
    cambio = r.rowCount ?? 0;
  }, { usuarioId: admin.id, motivo: 'EDICION' });
  revalidatePath(`/productos/${id}`);
  revalidatePath('/vencimientos');
  redirect(`/productos/${id}?lote=${cambio ? 'ok' : 'nada'}#lotes`);
}

/** Poner fecha de vencimiento a las existencias que no tienen ninguna (se guardan como un lote). */
export async function fechaSinLote(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  const id = Number(form.get('id'));
  if (!Number.isInteger(id) || id <= 0) redirect('/productos');
  const fallar = (motivo: ErrorLote): never => redirect(`/productos/${id}?errorLote=${motivo}#lotes`);
  const codigo = String(form.get('codigo') ?? '').trim();
  const vence = String(form.get('vencimiento') ?? '').trim();
  if (codigo.length > 60) fallar('lote-codigo');
  if (!vence || fechaMala(vence)) fallar('lote-fecha');
  let hecho = false;
  await transaccion(async (db) => {
    const r = await db.query<{ libre: string }>(
      `SELECT p.stock - COALESCE((SELECT sum(cantidad) FROM lotes WHERE producto_id = p.id AND cantidad > 0), 0) AS libre
         FROM productos p WHERE p.id = $1 AND p.activo FOR UPDATE`, [id]);
    const libre = r.rows[0] ? Number(r.rows[0].libre) : 0;
    if (libre > 0) {
      await db.query(
        `INSERT INTO lotes (producto_id, codigo, vencimiento, cantidad_inicial, cantidad) VALUES ($1, $2, $3, $4, $4)`,
        [id, codigo || null, vence, r.rows[0].libre]);
      hecho = true;
    }
  }, { usuarioId: admin.id, motivo: 'EDICION' });
  if (!hecho) fallar('lote-nada');
  revalidatePath(`/productos/${id}`);
  revalidatePath('/vencimientos');
  redirect(`/productos/${id}?lote=ok#lotes`);
}

/** No se borra (las ventas viejas lo necesitan), solo se oculta. */
export async function desactivarProducto(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  const id = Number(form.get('id'));
  if (Number.isInteger(id)) {
    await transaccion(async (db) => {
      await db.query('UPDATE productos SET activo = FALSE, actualizado_en = now() WHERE id = $1', [id]);
    }, { usuarioId: admin.id, motivo: 'EDICION' });
  }
  revalidatePath('/productos');
  redirect('/productos?desactivado=1');
}

/** Lo que devuelve el formulario rápido de la venta. */
export type EstadoRapido = {
  errores?: Record<string, string>;
  general?: string;
  producto?: ProductoVenta;
  intento?: number;
};

/**
 * Guardar desde la pantalla de venta un producto que no estaba en el inventario
 * (por ejemplo, se escaneó un código que no existe). Solo el administrador.
 * Se crea por unidad; luego se puede completar en Productos (caja, categoría, datos de droguería…).
 */
export async function crearProductoRapido(previo: EstadoRapido, form: FormData): Promise<EstadoRapido> {
  const admin = await requerirAdmin();
  const intento = (previo.intento ?? 0) + 1;
  const errores: Record<string, string> = {};

  const nombre = leer(form, 'nombre').trim();
  if (!nombre) errores.nombre = 'Escribe el nombre del producto.';
  else if (nombre.length > 150) errores.nombre = 'El nombre es muy largo (máximo 150 caracteres).';

  const c = codigo('el código de barras').safeParse(leer(form, 'codigoBarras'));
  const codigoBarras = c.success ? c.data : null;
  if (!c.success) errores.codigoBarras = c.error.issues[0].message;

  const rCosto = leerDinero(leer(form, 'costo'), 'el costo', { siVacio: 0 });
  if (!rCosto.ok) errores.costo = rCosto.error;
  const textoMargen = leer(form, 'margen');
  const margen = leerMargen(textoMargen);
  if (Number.isNaN(margen)) errores.margen = `"${citar(textoMargen)}" no es un porcentaje válido. Escribe un número de 0 a ${MARGEN_MAXIMO}, por ejemplo 30.`;
  const rPrecio = leerDinero(leer(form, 'precioUnidad'), 'el precio de venta', { mayorQueCero: true });
  if (!rPrecio.ok) errores.precioUnidad = rPrecio.error;
  const rStock = leerCantidad(leer(form, 'stock'), 'la cantidad que hay', { entero: true });
  if (!rStock.ok) errores.stock = rStock.error;
  else if (rStock.valor <= 0) errores.stock = 'Escribe cuántas unidades hay ahora (contando la que vas a vender); debe ser 1 o más.';

  // Foto: la elegida o tomada con la cámara, o la del catálogo
  let imagen: { tipo: string; datos: Buffer } | null = null;
  const archivo = form.get('imagen');
  if (archivo instanceof File && archivo.size > 0) {
    if (archivo.size > MAX_BYTES_IMAGEN) {
      errores.imagen = `La foto pesa ${tamanoLegible(archivo.size)} y el máximo es ${tamanoLegible(MAX_BYTES_IMAGEN)}. Elige otra o tómala de nuevo con la cámara.`;
    } else {
      const datos = Buffer.from(await archivo.arrayBuffer());
      const tipo = detectarTipoImagen(datos);
      if (tipo) imagen = { tipo, datos };
      else errores.imagen = `"${citar(archivo.name)}" no es una foto JPG, PNG o WEBP.`;
    }
  } else if (leer(form, 'imagenCatalogo')) {
    imagen = await descargarImagenCatalogo(leer(form, 'imagenCatalogo'));
  }

  if (nombre && !errores.nombre) {
    const otro = await nombreRepetido(nombre, null);
    if (otro) errores.nombre = `Ya hay un producto llamado "${otro}": búscalo en la venta en vez de crearlo.`;
  }

  if (codigoBarras && !errores.codigoBarras) {
    const otro = await unaFila<{ nombre: string; activo: boolean }>(
      'SELECT nombre, activo FROM productos WHERE codigo_barras = $1 OR codigo_barras_caja = $1', [codigoBarras]);
    if (otro) {
      errores.codigoBarras = otro.activo
        ? `El código ${codigoBarras} ya lo tiene "${otro.nombre}": búscalo en la venta en vez de crearlo.`
        : `El código ${codigoBarras} lo tiene "${otro.nombre}", un producto que quitaste de la lista. Usa otro código.`;
    }
  }
  if (Object.keys(errores).length > 0 || !rCosto.ok || !rPrecio.ok || !rStock.ok) {
    return { errores, general: resumenErrores(errores), intento };
  }
  const stock = rStock.valor;
  const umbral = umbralPorDefecto(stock);

  let id: number;
  try {
    id = await transaccion(async (db) => {
      const r = await db.query<{ id: number }>(
        `INSERT INTO productos (nombre, codigo_barras, unidad_medida, vende_por_unidad, precio_unidad, costo_unidad,
                                nombre_empaque, stock, umbral_stock_bajo, margen)
         VALUES ($1, $2, 'UND', TRUE, $3, $4, 'caja', $5, $6, $7) RETURNING id`,
        [nombre, codigoBarras, centavosATexto(rPrecio.valor), centavosATexto(rCosto.valor),
          milesimasATexto(stock), milesimasATexto(umbral), margen],
      );
      const productoId = Number(r.rows[0].id);
      if (imagen) {
        await db.query('INSERT INTO imagenes_producto (producto_id, tipo, datos) VALUES ($1, $2, $3)', [productoId, imagen.tipo, imagen.datos]);
        await db.query('UPDATE productos SET imagen_version = extract(epoch FROM now())::int WHERE id = $1', [productoId]);
      }
      return productoId;
    }, { usuarioId: admin.id, motivo: 'CREACION' });
  } catch (e) {
    if (typeof e === 'object' && e && 'code' in e && e.code === '23505') {
      return { errores: { codigoBarras: 'Ese código de barras lo acaba de guardar otro producto.' }, general: 'Ese código de barras lo acaba de guardar otro producto. Búscalo en la venta.', intento };
    }
    throw e;
  }

  revalidatePath('/productos');
  const p = await productoPorId(id);
  if (!p) return { general: 'No se pudo leer el producto recién guardado. Búscalo en la venta.', intento };
  return {
    intento,
    producto: {
      id: p.id, nombre: p.nombre, unidadMedida: p.unidadMedida, vendePorUnidad: p.vendePorUnidad, precioUnidad: p.precioUnidad,
      nombreEmpaque: p.nombreEmpaque, unidadesPorCaja: p.unidadesPorCaja, precioCaja: p.precioCaja, stock: p.stock,
      imagenVersion: p.imagenVersion, requiereFormula: p.requiereFormula, venceProximo: null, loteVencido: false, agotado: false,
    },
  };
}
