'use server';

import { redirect } from 'next/navigation';
import { requerirUsuario } from '@/lib/auth';
import { unaFila } from '@/lib/db';
import { cifrarClave, claveValida, compararClave } from '@/lib/claves';
import { crearSesion } from '@/lib/sesion';

/** Cambiar mi propia contraseña. Cierra las sesiones en otros equipos y deja abierta esta. */
export async function cambiarMiClave(form: FormData): Promise<void> {
  const yo = await requerirUsuario();
  const actual = String(form.get('actual') ?? '');
  const nueva = String(form.get('nueva') ?? '');
  const repetir = String(form.get('repetir') ?? '');
  const fila = await unaFila<{ password_hash: string }>('SELECT password_hash FROM usuarios WHERE id = $1', [yo.id]);
  if (!fila || !(await compararClave(actual, fila.password_hash))) redirect('/mi-cuenta?error=actual');
  if (nueva !== repetir) redirect('/mi-cuenta?error=repetir');
  if (claveValida(nueva)) redirect('/mi-cuenta?error=debil');
  const r = await unaFila<{ sesion_version: number }>(
    'UPDATE usuarios SET password_hash = $2, sesion_version = sesion_version + 1 WHERE id = $1 RETURNING sesion_version',
    [yo.id, await cifrarClave(nueva)],
  );
  await crearSesion({ uid: yo.id, ver: r!.sesion_version });
  redirect('/mi-cuenta?ok=1');
}
