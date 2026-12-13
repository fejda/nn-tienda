import type { Metadata } from 'next';
import { requerirAdmin } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { guardarAjustes } from './acciones';

export const metadata: Metadata = { title: 'Datos de la tienda' };

export default async function PaginaAjustes({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  await requerirAdmin();
  const [t, sp] = await Promise.all([leerAjustes(), searchParams]);
  return (
    <div className="contenido-angosto">
      <h1>Datos de la tienda</h1>
      {sp.ok && <p className="mensaje ok">Datos guardados.</p>}
      <form action={guardarAjustes} className="panel">
        <p className="ayuda">Estos datos salen en el encabezado de cada cuenta impresa y en los PDF.</p>
        <label htmlFor="nombre">Nombre de la tienda</label>
        <input id="nombre" name="nombre" defaultValue={t.nombre} required maxLength={120} />
        <div className="rejilla-2">
          <div><label htmlFor="nit">NIT (opcional)</label><input id="nit" name="nit" defaultValue={t.nit ?? ''} maxLength={40} /></div>
          <div><label htmlFor="telefono">Teléfono</label><input id="telefono" name="telefono" defaultValue={t.telefono ?? ''} maxLength={40} inputMode="tel" /></div>
        </div>
        <label htmlFor="direccion">Dirección</label>
        <input id="direccion" name="direccion" defaultValue={t.direccion ?? ''} maxLength={200} />
        <label htmlFor="pie_factura">Mensaje al final de la cuenta</label>
        <input id="pie_factura" name="pie_factura" defaultValue={t.pie_factura ?? ''} maxLength={300} />
        <div className="acciones-form"><button type="submit">Guardar</button></div>
      </form>
    </div>
  );
}
