import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirAdmin } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { listarCategorias } from '@/lib/productos';
import { PantallaCompra } from './PantallaCompra';

export const metadata: Metadata = { title: 'Registrar compra' };

export default async function NuevaCompra() {
  await requerirAdmin();
  const [ajustes, categorias] = await Promise.all([leerAjustes(), listarCategorias()]);
  return (
    <>
      <div className="titulo-fila">
        <h1>Registrar compra</h1>
        <Link href="/compras" className="boton secundario">Compras anteriores</Link>
      </div>
      <p className="suave">Sube la factura del proveedor y revisa lo leído. Al guardar, todo se suma al inventario con su lote y vencimiento.</p>
      <PantallaCompra margen={ajustes.margen_sugerido}
                      categorias={categorias.map((c: { id: number; nombre: string }) => ({ id: Number(c.id), nombre: c.nombre }))} />
    </>
  );
}
