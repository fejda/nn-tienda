'use server';

import { createHash, timingSafeEqual } from 'node:crypto';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { transaccion } from '@/lib/db';
import { cifrarClave, claveValida } from '@/lib/claves';

/**
 * Primer uso: crea el primer administrador cuando la tienda recién se publica
 * y todavía no tiene usuarios. Para que nadie más lo haga antes que el dueño,
 * pide el código CODIGO_PRIMER_USO, que solo se ve en el panel de Vercel.
 * En cuanto existe un usuario, esta página deja de funcionar para siempre.
 */

const esquema = z.object({
  codigo: z.string().trim().min(1).max(200),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,50}$/, 'Usuario: 3 a 50 letras, números, punto o guion, sin espacios'),
  nombre: z.string().trim().min(2, 'Escribe tu nombre').max(120),
  clave: z.string(),
  clave2: z.string(),
});

export type EstadoPrimerUso = { error?: string };

/** Compara dos textos sin revelar por el tiempo de respuesta cuántas letras coinciden. */
function codigoCorrecto(escrito: string): boolean {
  const esperado = process.env.CODIGO_PRIMER_USO ?? '';
  if (esperado.length < 16) return false; // sin código configurado, no se permite
  const a = createHash('sha256').update(escrito).digest();
  const b = createHash('sha256').update(esperado).digest();
  return timingSafeEqual(a, b);
}

export async function crearPrimerAdmin(_previo: EstadoPrimerUso, form: FormData): Promise<EstadoPrimerUso> {
  const r = esquema.safeParse(Object.fromEntries(form));
  if (!r.success) return { error: r.error.issues[0].message };
  const d = r.data;
  if ((process.env.CODIGO_PRIMER_USO ?? '').length < 16) {
    return { error: 'Falta poner CODIGO_PRIMER_USO en Vercel (Settings → Environment Variables), con 16 caracteres o más, y volver a publicar.' };
  }
  if (!codigoCorrecto(d.codigo)) return { error: 'El código de primer uso no es correcto.' };
  const malo = claveValida(d.clave);
  if (malo) return { error: malo };
  if (d.clave !== d.clave2) return { error: 'Las dos contraseñas no son iguales.' };

  const hash = await cifrarClave(d.clave);
  const creado = await transaccion(async (db) => {
    // Bloquea la tabla para que dos personas no puedan crear "el primer" admin a la vez.
    await db.query('LOCK TABLE usuarios IN EXCLUSIVE MODE');
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM usuarios');
    if (rows[0].n > 0) return false;
    await db.query(
      `INSERT INTO usuarios (username, nombre_completo, password_hash, rol) VALUES ($1, $2, $3, 'ADMIN')`,
      [d.username, d.nombre, hash],
    );
    return true;
  });
  if (!creado) redirect('/login');
  redirect('/login?listo=1');
}
