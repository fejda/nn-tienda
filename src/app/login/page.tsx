import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { usuarioActual } from '@/lib/auth';
import { unaFila } from '@/lib/db';
import { FormularioLogin } from './FormularioLogin';
import { USUARIOS_DEMO } from '@/lib/demo';
import { consulta } from '@/lib/db';

export const metadata: Metadata = { title: 'Ingresar' };

export const dynamic = 'force-dynamic';

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ listo?: string }> }) {
  if (await usuarioActual()) redirect('/');
  // Tienda recién publicada y sin usuarios: se va a crear el primer administrador.
  const fila = await unaFila<{ n: number }>('SELECT count(*)::int AS n FROM usuarios');
  if (fila && fila.n === 0) redirect('/primer-uso');
  const { listo } = await searchParams;
  // Cuentas de prueba que existen y están activas (la del dueño nunca se muestra)
  const activos = new Set((await consulta<{ username: string }>(
    'SELECT username FROM usuarios WHERE es_demo AND activo AND username = ANY($1)',
    [USUARIOS_DEMO.map((u) => u.usuario)],
  )).map((f) => f.username));
  const demo = USUARIOS_DEMO.filter((u) => activos.has(u.usuario));
  return (
    <main className="pantalla-login">
      <div className="caja-login panel">
        <div className="marca">
          <img src="/icono.svg" alt="" />
          <span>nn-tienda</span>
        </div>
        {listo && <p className="mensaje ok">Administrador creado. Ya puedes ingresar.</p>}
        <FormularioLogin />
        {demo.length > 0 && (
          <section className="usuarios-demo" aria-label="Usuarios de prueba">
            <h2>Usuarios de prueba</h2>
            {demo.map((u) => (
              <p key={u.usuario}>
                <strong>{u.titulo}:</strong> usuario <code>{u.usuario}</code> · clave <code>{u.clave}</code>
              </p>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
