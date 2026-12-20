'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirAdmin } from '@/lib/auth';
import { unaFila, consulta, transaccion } from '@/lib/db';
import { leerMargen, MARGEN_MAXIMO } from '@/lib/ganancia';

const texto = (f: FormData, c: string) => String(f.get(c) ?? '').trim();
const volver = (q: string): never => redirect(`/categorias?${q}`);

/** Crea o cambia una categoría: nombre, % de ganancia sugerido y descripción. Solo administrador. */
export async function guardarCategoria(form: FormData) {
  await requerirAdmin();
  const id = Number(texto(form, 'id')) || null;
  const nombre = texto(form, 'nombre');
  const descripcion = texto(form, 'descripcion');
  const textoMargen = texto(form, 'margen');
  if (!nombre) volver('error=' + encodeURIComponent('Escribe el nombre de la categoría.'));
  if (nombre.length > 80) volver('error=' + encodeURIComponent('El nombre es muy largo (máximo 80 caracteres).'));
  if (descripcion.length > 200) volver('error=' + encodeURIComponent('La descripción es muy larga (máximo 200 caracteres).'));
  const margen = textoMargen === '' ? null : leerMargen(textoMargen);
  if (margen !== null && (Number.isNaN(margen) || margen < 0 || margen > MARGEN_MAXIMO)) {
    volver('error=' + encodeURIComponent(`El % de ganancia de «${nombre}» debe ser un número entre 0 y ${MARGEN_MAXIMO}.`));
  }
  const repetida = await unaFila<{ id: number }>(
    'SELECT id FROM categorias WHERE lower(nombre) = lower($1) AND ($2::bigint IS NULL OR id <> $2)', [nombre, id]);
  if (repetida) volver('error=' + encodeURIComponent(`Ya existe una categoría llamada «${nombre}».`));
  if (id) {
    await consulta('UPDATE categorias SET nombre = $1, margen = $2, descripcion = $3 WHERE id = $4',
      [nombre, margen, descripcion || null, id]);
  } else {
    await consulta('INSERT INTO categorias (nombre, margen, descripcion) VALUES ($1, $2, $3)', [nombre, margen, descripcion || null]);
  }
  revalidatePath('/categorias');
  revalidatePath('/productos');
  volver('ok=' + encodeURIComponent(id ? `Se guardó «${nombre}».` : `Se creó la categoría «${nombre}».`));
}

/** Pone categoría a productos que no tenían. Llega una o varias parejas producto → categoría. Solo administrador. */
export async function asignarCategorias(form: FormData) {
  const admin = await requerirAdmin();
  const cambios: [number, number][] = [];
  for (const [k, v] of form.entries()) {
    const m = /^cat-(\d+)$/.exec(k);
    const cat = Number(v);
    if (m && Number.isInteger(cat) && cat > 0) cambios.push([Number(m[1]), cat]);
  }
  const sc = String(form.get('sc') ?? '').trim().slice(0, 100);
  const conBusqueda = sc ? '&sc=' + encodeURIComponent(sc) : '';
  if (cambios.length === 0) volver('error=' + encodeURIComponent('Elige la categoría de al menos un producto.') + conBusqueda + '#sin-categoria');
  let hechos = 0;
  await transaccion(async (db) => {
    for (const [prod, cat] of cambios) {
      const r = await db.query(
        `UPDATE productos SET categoria_id = $2, actualizado_en = now()
          WHERE id = $1 AND activo AND categoria_id IS NULL AND EXISTS (SELECT 1 FROM categorias WHERE id = $2)`,
        [prod, cat]);
      hechos += r.rowCount ?? 0;
    }
  }, { usuarioId: admin.id, motivo: 'EDICION' });
  revalidatePath('/categorias');
  revalidatePath('/productos');
  volver('ok=' + encodeURIComponent(hechos === 1 ? 'Se le puso categoría a 1 producto.' : `Se le puso categoría a ${hechos} productos.`) + conBusqueda + '#sin-categoria');
}
