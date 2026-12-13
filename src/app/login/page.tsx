import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { usuarioActual } from '@/lib/auth';
import { FormularioLogin } from './FormularioLogin';

export const metadata: Metadata = { title: 'Ingresar' };

export default async function PaginaLogin() {
  if (await usuarioActual()) redirect('/');
  return (
    <main className="pantalla-login">
      <div className="caja-login panel">
        <div className="marca">
          <img src="/icono.svg" alt="" />
          <span>nn-tienda</span>
        </div>
        <FormularioLogin />
      </div>
    </main>
  );
}
