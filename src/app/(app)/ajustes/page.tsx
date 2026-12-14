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

        <h2>Ventas e inventario</h2>
        <label className="check">
          <input type="checkbox" name="recibo_automatico" defaultChecked={t.recibo_automatico} />
          Al cobrar, abrir el recibo de compra para imprimirlo (en cada venta se puede cambiar)
        </label>
        <div className="rejilla-2">
          <div>
            <label htmlFor="dias_aviso_vencimiento">Avisar vencimientos con cuántos días de anticipación</label>
            <input id="dias_aviso_vencimiento" name="dias_aviso_vencimiento" inputMode="numeric" defaultValue={t.dias_aviso_vencimiento} />
          </div>
          <div>
            <label htmlFor="margen_sugerido">Ganancia sugerida al crear productos desde una factura (%)</label>
            <input id="margen_sugerido" name="margen_sugerido" inputMode="numeric" defaultValue={t.margen_sugerido} />
          </div>
        </div>
        <div className="acciones-form"><button type="submit">Guardar</button></div>
      </form>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Factura electrónica (DIAN): sin conectar</h2>
        <p>Al cobrar se puede elegir «Factura electrónica». La venta se guarda con los datos del cliente y queda marcada
          como <strong>pendiente</strong> en Cuentas, para enviarla cuando la tienda tenga el servicio activo.</p>
        <p className="pequeno">Para que se envíe a la DIAN de verdad, la tienda necesita:</p>
        <ul className="pequeno">
          <li>Estar habilitada como facturador electrónico en el portal de la DIAN (con su RUT actualizado).</li>
          <li>Un proveedor tecnológico autorizado por la DIAN (es lo más común), o hacer la habilitación propia con su propio software.</li>
          <li>La resolución de numeración de facturación electrónica (prefijo y rango) que da la DIAN.</li>
          <li>Un certificado de firma digital (normalmente lo da el proveedor).</li>
        </ul>
        <p className="ayuda">Con el proveedor elegido, sus datos de acceso se guardan como variables de entorno en Vercel, nunca aquí ni en el chat.</p>
      </section>
    </div>
  );
}
