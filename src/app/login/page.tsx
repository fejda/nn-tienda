import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { usuarioActual } from '@/lib/auth';
import { unaFila } from '@/lib/db';
import { FormularioLogin } from './FormularioLogin';

export const metadata: Metadata = { title: 'Ingresar' };

export const dynamic = 'force-dynamic';

export default async function PaginaLogin({ searchParams }: { searchParams: Promise<{ listo?: string }> }) {
  if (await usuarioActual()) redirect('/');
  // Tienda recién publicada y sin usuarios: se va a crear el primer administrador.
  const fila = await unaFila<{ n: number }>('SELECT count(*)::int AS n FROM usuarios');
  if (fila && fila.n === 0) redirect('/primer-uso');
  const { listo } = await searchParams;
  return (
    <main className="pantalla-login">
      <div className="caja-login panel">
        <div className="marca">
          <img src="/icono.svg" alt="" />
          <span>nn-tienda</span>
        </div>
        {listo && <p className="mensaje ok">Administrador creado. Ya puedes ingresar.</p>}
        <FormularioLogin />
      </div>
    </main>
  );
}
