import 'server-only';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

/**
 * Sesión del usuario guardada en una cookie FIRMADA (JWT).
 *
 * - httpOnly: el JavaScript de la página no la puede leer (protege de robo por XSS).
 * - secure: solo viaja por HTTPS (en producción).
 * - sameSite=lax: otro sitio no puede enviar formularios usando tu sesión (CSRF).
 * - Firmada con SESSION_SECRET: si alguien la modifica, la firma deja de ser válida.
 */

export const NOMBRE_COOKIE = 'nn_sesion';
const DURACION_HORAS = 12;

export type DatosSesion = { uid: number; ver: number };

function clave(): Uint8Array {
  const secreto = process.env.SESSION_SECRET;
  if (!secreto || secreto.length < 32) {
    throw new Error('SESSION_SECRET falta o es muy corta (mínimo 32 caracteres). Mira .env.example');
  }
  return new TextEncoder().encode(secreto);
}

export async function crearSesion(datos: DatosSesion): Promise<void> {
  const token = await new SignJWT({ ver: datos.ver })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(datos.uid))
    .setIssuedAt()
    .setExpirationTime(`${DURACION_HORAS}h`)
    .sign(clave());

  (await cookies()).set(NOMBRE_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: DURACION_HORAS * 60 * 60,
  });
}

/** Verifica la firma y la fecha de vencimiento. Devuelve null si no es válida. */
export async function verificarToken(token: string | undefined): Promise<DatosSesion | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, clave(), { algorithms: ['HS256'] });
    const uid = Number(payload.sub);
    const ver = Number(payload.ver);
    if (!Number.isInteger(uid) || !Number.isInteger(ver)) return null;
    return { uid, ver };
  } catch {
    return null;
  }
}

export async function leerSesion(): Promise<DatosSesion | null> {
  return verificarToken((await cookies()).get(NOMBRE_COOKIE)?.value);
}

export async function borrarSesion(): Promise<void> {
  (await cookies()).delete(NOMBRE_COOKIE);
}
