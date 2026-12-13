import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

/**
 * Primer filtro (rápido) antes de cada página: si no hay una sesión con firma
 * válida, se manda al login. La verificación completa (usuario activo, rol)
 * se hace después en cada página y acción con requerirUsuario/requerirAdmin.
 */

const RUTAS_PUBLICAS = ['/login', '/primer-uso'];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (RUTAS_PUBLICAS.includes(pathname)) return NextResponse.next();

  const token = req.cookies.get('nn_sesion')?.value;
  const secreto = process.env.SESSION_SECRET;
  let valido = false;
  if (token && secreto && secreto.length >= 32) {
    try {
      await jwtVerify(token, new TextEncoder().encode(secreto), { algorithms: ['HS256'] });
      valido = true;
    } catch {
      valido = false;
    }
  }
  if (valido) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = '/login';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  // Todo menos archivos estáticos de Next.js y el ícono
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icono.svg|ocr/).*)'],
};
