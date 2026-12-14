'use server';

import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { unaFila, consulta } from '@/lib/db';
import { crearSesion, borrarSesion } from '@/lib/sesion';

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;

// Hash de una clave cualquiera: se compara aunque el usuario no exista,
// para que la respuesta tarde lo mismo y no se pueda adivinar qué usuarios existen.
const HASH_FALSO = '$2b$12$e78Isp.fiq/b8C2tiKfvS.AIU9UHmWCFOsuZ20qF5eHtWEXVkJ3lK';

const esquema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(50),
  password: z.string().min(1).max(200),
});

export type EstadoLogin = { error?: string };

export async function iniciarSesion(_previo: EstadoLogin, form: FormData): Promise<EstadoLogin> {
  const datos = esquema.safeParse({ username: form.get('username'), password: form.get('password') });
  const mensajeGenerico = 'Usuario o clave incorrectos. Después de 5 intentos fallidos la cuenta se bloquea 15 minutos.';
  if (!datos.success) return { error: mensajeGenerico };

  const u = await unaFila<{
    id: number; password_hash: string; activo: boolean; sesion_version: number;
    intentos_fallidos: number; bloqueado: boolean; bloqueo_vencido: boolean;
  }>(
    `SELECT id, password_hash, activo, sesion_version, intentos_fallidos,
            (bloqueado_hasta IS NOT NULL AND bloqueado_hasta >  now()) AS bloqueado,
            (bloqueado_hasta IS NOT NULL AND bloqueado_hasta <= now()) AS bloqueo_vencido
       FROM usuarios WHERE username = $1`,
    [datos.data.username],
  );

  const claveCorrecta = await bcrypt.compare(datos.data.password, u?.password_hash ?? HASH_FALSO);

  if (!u || !u.activo || u.bloqueado) return { error: mensajeGenerico };

  if (!claveCorrecta) {
    // Suma un intento fallido; al llegar a 5 bloquea la cuenta 15 minutos.
    // Si había un bloqueo que ya venció, se empieza a contar de nuevo.
    const intentos = (u.bloqueo_vencido ? 0 : u.intentos_fallidos) + 1;
    const bloquear = intentos >= MAX_INTENTOS;
    await consulta(
      `UPDATE usuarios
          SET intentos_fallidos = $2,
              bloqueado_hasta = CASE WHEN $3 THEN now() + make_interval(mins => $4) ELSE NULL END
        WHERE id = $1`,
      [u.id, bloquear ? 0 : intentos, bloquear, MINUTOS_BLOQUEO],
    );
    return { error: mensajeGenerico };
  }

  await consulta('UPDATE usuarios SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = $1', [u.id]);
  await crearSesion({ uid: u.id, ver: u.sesion_version });
  redirect('/');
}

export async function cerrarSesion(): Promise<void> {
  await borrarSesion();
  redirect('/login');
}
