import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { unaFila } from '@/lib/db';
import { FormularioPrimerUso } from './FormularioPrimerUso';

export const metadata: Metadata = { title: 'Primer uso' };
export const dynamic = 'force-dynamic';

export default async function PaginaPrimerUso() {
  const fila = await unaFila<{ n: number }>('SELECT count(*)::int AS n FROM usuarios');
  // Si ya hay usuarios, la tienda ya está configurada: esta página no se usa más.
  if (!fila || fila.n > 0) redirect('/login');
  return (
    <main className="pantalla-login">
      <div className="caja-login panel">
        <div className="marca">
          <img src="/icono.svg" alt="" />
          <span>nn-tienda</span>
        </div>
        <p>Bienvenido. Crea el usuario administrador de la tienda. El código de primer uso está en Vercel, en Settings → Environment Variables → CODIGO_PRIMER_USO.</p>
        <FormularioPrimerUso />
      </div>
    </main>
  );
}
