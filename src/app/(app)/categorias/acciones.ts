'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirAdmin } from '@/lib/auth';
import { unaFila, consulta } from '@/lib/db';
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
