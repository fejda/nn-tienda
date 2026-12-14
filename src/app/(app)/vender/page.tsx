import type { Metadata } from 'next';
import { requerirUsuario } from '@/lib/auth';
import { cajaCerradaHoy } from './acciones';
import { PantallaVenta } from './PantallaVenta';
import { leerAjustes } from '@/lib/ajustes';
import { aperturaDe } from '@/lib/caja';
import { hoyTienda } from '@/lib/fechas';

export const metadata: Metadata = { title: 'Vender' };

export default async function PaginaVender() {
  const usuario = await requerirUsuario();
  if (await cajaCerradaHoy()) {
    return (
      <>
        <h1>Vender</h1>
        <p className="mensaje aviso">La caja de hoy ya se cerró. Las ventas nuevas se podrán registrar mañana.</p>
      </>
    );
  }
  const hoy = hoyTienda();
  const [ajustes, apertura] = await Promise.all([leerAjustes(), aperturaDe(hoy)]);
  return <PantallaVenta reciboAutomatico={ajustes.recibo_automatico} esAdmin={usuario.rol === 'ADMIN'}
                       margenSugerido={ajustes.margen_sugerido}
                       baseCaja={apertura?.base ?? null} hoy={hoy} />;
}
