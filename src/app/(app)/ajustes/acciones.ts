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
  const entero = (campo: string, min: number, max: number, defecto: number) => {
    const n = Number(String(form.get(campo) ?? '').replace(',', '.').trim());
    return Number.isFinite(n) && String(form.get(campo) ?? '').trim() !== '' ? Math.min(max, Math.max(min, Math.round(n))) : defecto;
  };
  await consulta(
    `UPDATE ajustes SET nombre = $1, nit = $2, direccion = $3, telefono = $4, pie_factura = $5,
            dias_aviso_vencimiento = $6, margen_sugerido = $7, recibo_automatico = $8 WHERE id = 1`,
    [nombre, texto(form, 'nit', 40), texto(form, 'direccion', 200), texto(form, 'telefono', 40), texto(form, 'pie_factura', 300),
     entero('dias_aviso_vencimiento', 1, 730, 60), entero('margen_sugerido', 0, 500, 30), form.get('recibo_automatico') === 'on'],
  );
  revalidatePath('/', 'layout');
  redirect('/ajustes?ok=1');
}
