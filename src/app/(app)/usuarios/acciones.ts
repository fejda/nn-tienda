'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requerirAdmin } from '@/lib/auth';
import { consulta, transaccion } from '@/lib/db';
import { cifrarClave, claveValida } from '@/lib/claves';

const nuevo = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,50}$/, 'Usuario: 3 a 50 letras, números, punto o guion, sin espacios'),
  nombre: z.string().trim().min(2, 'Escribe el nombre').max(120),
  rol: z.enum(['ADMIN', 'CAJERO']),
  clave: z.string(),
});

const volver = (msg: string) => redirect(`/usuarios?msg=${encodeURIComponent(msg)}`);

/** Una cuenta de prueba no puede crear usuarios ni cambiar claves ni activar o desactivar cuentas. */
const MENSAJE_DEMO = 'Con una cuenta de prueba no se pueden crear usuarios, cambiar claves ni activar o desactivar cuentas.';

export async function crearUsuario(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  if (admin.esDemo) volver(MENSAJE_DEMO);
  const r = nuevo.safeParse(Object.fromEntries(form));
  if (!r.success) volver(r.error!.issues[0].message);
  const d = r.data!;
  const malo = claveValida(d.clave);
  if (malo) volver(malo);
  try {
    await consulta(
      'INSERT INTO usuarios (username, nombre_completo, password_hash, rol) VALUES ($1, $2, $3, $4)',
      [d.username, d.nombre, await cifrarClave(d.clave), d.rol],
    );
  } catch (e) {
    if (typeof e === 'object' && e && 'code' in e && e.code === '23505') volver('Ese nombre de usuario ya existe');
    throw e;
  }
  revalidatePath('/usuarios');
  volver(`Usuario ${d.username} creado`);
}

/** Cambia la contraseña de otro usuario y cierra sus sesiones abiertas. */
export async function restablecerClave(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  const id = Number(form.get('id'));
  if (admin.esDemo) volver(MENSAJE_DEMO);
  const clave = String(form.get('clave') ?? '');
  const malo = claveValida(clave);
  if (malo) volver(malo);
  await consulta(
    `UPDATE usuarios SET password_hash = $2, sesion_version = sesion_version + 1,
            intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = $1`,
    [id, await cifrarClave(clave)],
  );
  volver('Contraseña cambiada. Esa persona debe volver a iniciar sesión.');
}

/** Activar o desactivar. Un usuario desactivado pierde el acceso al instante. */
export async function cambiarActivo(form: FormData): Promise<void> {
  const admin = await requerirAdmin();
  const id = Number(form.get('id'));
  const activar = form.get('activar') === '1';
  if (admin.esDemo) volver(MENSAJE_DEMO);
  if (id === admin.id && !activar) volver('No puedes desactivarte a ti mismo');
  const resultado = await transaccion(async (db) => {
    await db.query('LOCK TABLE usuarios IN SHARE ROW EXCLUSIVE MODE');
    await db.query('UPDATE usuarios SET activo = $2, sesion_version = sesion_version + 1 WHERE id = $1', [id, activar]);
    const admins = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM usuarios WHERE rol = 'ADMIN' AND activo");
    if (admins.rows[0].n === 0) throw new Error('SIN_ADMIN');
    return 'ok';
  }).catch((e) => (e instanceof Error && e.message === 'SIN_ADMIN' ? 'sin-admin' : Promise.reject(e)));
  revalidatePath('/usuarios');
  volver(resultado === 'ok' ? (activar ? 'Usuario activado' : 'Usuario desactivado') : 'Debe quedar al menos un administrador activo');
}
