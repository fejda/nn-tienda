import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { unaFila } from './db';
import { leerSesion } from './sesion';

export type Rol = 'ADMIN' | 'CAJERO';

export type Usuario = {
  id: number;
  username: string;
  nombre: string;
  rol: Rol;
};

/**
 * Usuario que hizo la petición, o null.
 * Se revisa en la BASE DE DATOS en cada petición (no solo la cookie), así:
 *   - un usuario desactivado pierde el acceso de inmediato,
 *   - al cambiar la clave se cierran las sesiones viejas (sesion_version).
 * `cache` hace que en una misma petición solo se consulte una vez.
 */
export const usuarioActual = cache(async (): Promise<Usuario | null> => {
  const sesion = await leerSesion();
  if (!sesion) return null;
  const fila = await unaFila<{ id: string; username: string; nombre_completo: string; rol: Rol }>(
    `SELECT id, username, nombre_completo, rol FROM usuarios
      WHERE id = $1 AND activo = TRUE AND sesion_version = $2`,
    [sesion.uid, sesion.ver],
  );
  if (!fila) return null;
  return { id: Number(fila.id), username: fila.username, nombre: fila.nombre_completo, rol: fila.rol };
});

/** Para páginas y acciones que exigen haber iniciado sesión. */
export async function requerirUsuario(): Promise<Usuario> {
  const u = await usuarioActual();
  if (!u) redirect('/login');
  return u;
}

/** Para lo que solo puede hacer el administrador (precios, cierres, usuarios...). */
export async function requerirAdmin(): Promise<Usuario> {
  const u = await requerirUsuario();
  if (u.rol !== 'ADMIN') redirect('/?sin-permiso=1');
  return u;
}
