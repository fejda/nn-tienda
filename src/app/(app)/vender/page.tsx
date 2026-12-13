import type { Metadata } from 'next';
import { requerirUsuario } from '@/lib/auth';
import { cajaCerradaHoy } from './acciones';
import { PantallaVenta } from './PantallaVenta';

export const metadata: Metadata = { title: 'Vender' };

export default async function PaginaVender() {
  await requerirUsuario();
  if (await cajaCerradaHoy()) {
    return (
      <>
        <h1>Vender</h1>
        <p className="mensaje aviso">La caja de hoy ya se cerró. Las ventas nuevas se podrán registrar mañana.</p>
      </>
    );
  }
  return <PantallaVenta />;
}
