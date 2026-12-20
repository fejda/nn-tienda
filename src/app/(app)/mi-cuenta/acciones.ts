'use server';

import { redirect } from 'next/navigation';
import { requerirUsuario } from '@/lib/auth';
import { transaccion, unaFila } from '@/lib/db';
import { anotar } from '@/lib/auditoria';
import { cifrarClave, claveValida, compararClave } from '@/lib/claves';
import { crearSesion } from '@/lib/sesion';

/** Cambiar mi propia contraseña. Cierra las sesiones en otros equipos y deja abierta esta. */
export async function cambiarMiClave(form: FormData): Promise<void> {
  const yo = await requerirUsuario();
  if (yo.esDemo) redirect('/mi-cuenta?error=demo');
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

/** Mismo formato que al crear usuarios: 3 a 50 letras, números, punto o guion, sin espacios. */
const FORMATO_USUARIO = /^[a-z0-9._-]{3,50}$/;

/** Cambiar mi propio nombre de usuario. Pide la contraseña actual y queda en la auditoría. */
export async function cambiarMiUsuario(form: FormData): Promise<void> {
  const yo = await requerirUsuario();
  if (yo.esDemo) redirect('/mi-cuenta?error=demo');
  const nuevo = String(form.get('usuario') ?? '').trim().toLowerCase();
  const clave = String(form.get('claveUsuario') ?? '');
  const fila = await unaFila<{ password_hash: string; username: string }>(
    'SELECT password_hash, username FROM usuarios WHERE id = $1', [yo.id]);
  if (!fila || !(await compararClave(clave, fila.password_hash))) redirect('/mi-cuenta?error=clave-usuario');
  if (!FORMATO_USUARIO.test(nuevo)) redirect('/mi-cuenta?error=usuario-formato');
  if (nuevo === fila.username) redirect('/mi-cuenta?error=usuario-igual');

  let cambiado = false;
  try {
    cambiado = await transaccion(async (db) => {
      const ocupado = await db.query('SELECT 1 FROM usuarios WHERE username = $1 AND id <> $2', [nuevo, yo.id]);
      if (ocupado.rowCount) return false;
      await db.query('UPDATE usuarios SET username = $2 WHERE id = $1', [yo.id, nuevo]);
      await anotar(db, {
        usuarioId: yo.id, motivo: 'USUARIO',
        descripcion: `Cambió su nombre de usuario de "${fila.username}" a "${nuevo}"`,
        antes: { usuario: fila.username }, despues: { usuario: nuevo },
      });
      return true;
    });
  } catch (e) {
    if (typeof e === 'object' && e && 'code' in e && e.code === '23505') cambiado = false;
    else throw e;
  }
  if (!cambiado) redirect('/mi-cuenta?error=usuario-ocupado');
  redirect('/mi-cuenta?ok=usuario');
}
