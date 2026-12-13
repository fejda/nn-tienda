'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requerirAdmin } from '@/lib/auth';
import { consulta } from '@/lib/db';

const texto = (form: FormData, campo: string, max: number) => {
  const v = String(form.get(campo) ?? '').trim().slice(0, max);
  return v === '' ? null : v;
};

/** Datos de la tienda que salen en las cuentas impresas y en el PDF. */
export async function guardarAjustes(form: FormData): Promise<void> {
  await requerirAdmin();
  const nombre = texto(form, 'nombre', 120) ?? 'Mi tienda';
  await consulta(
    'UPDATE ajustes SET nombre = $1, nit = $2, direccion = $3, telefono = $4, pie_factura = $5 WHERE id = 1',
    [nombre, texto(form, 'nit', 40), texto(form, 'direccion', 200), texto(form, 'telefono', 40), texto(form, 'pie_factura', 300)],
  );
  revalidatePath('/', 'layout');
  redirect('/ajustes?ok=1');
}
