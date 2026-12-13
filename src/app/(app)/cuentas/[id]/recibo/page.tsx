import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirUsuario } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { fechaHora } from '@/lib/fechas';
import { cantidad, pesos } from '@/lib/numeros';
import { NOMBRE_METODO, ventaPorId } from '@/lib/ventas';
import { BotonImprimir } from '@/components/BotonImprimir';
import { ImprimirAlAbrir } from '@/components/ImprimirAlAbrir';

export const metadata: Metadata = { title: 'Recibo de compra' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

/**
 * Recibo de compra para el cliente, del ancho de una impresora de tiquetes (80 mm).
 * En una impresora normal también sale bien (queda angosto). Con ?imprimir=1 abre el diálogo de impresión solo.
 */
export default async function PaginaRecibo({ params, searchParams }: Props) {
  await requerirUsuario();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [venta, tienda, sp] = await Promise.all([ventaPorId(id), leerAjustes(), searchParams]);
  if (!venta) notFound();
  const unidades = venta.lineas.length;

  return (
    <>
      <style>{`@media print { @page { size: 80mm auto; margin: 3mm; } .contenido { padding: 0 !important; } }`}</style>
      {sp.imprimir === '1' && venta.estado === 'COMPLETADA' && <ImprimirAlAbrir />}
      <div className="fila no-imprimir" style={{ justifyContent: 'center', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <Link href="/vender" className="boton grande">Nueva venta</Link>
        <BotonImprimir texto="Imprimir recibo" />
        <a className="boton secundario" href={`/cuentas/${venta.id}/recibo/pdf`} target="_blank" rel="noopener">PDF</a>
        <Link href={`/cuentas/${venta.id}`} className="boton secundario">Ver cuenta</Link>
      </div>
      {sp.nueva === '1' && (
        <p className="mensaje ok no-imprimir" style={{ textAlign: 'center' }}>
          Venta registrada{venta.vueltas > 0 ? <>. Vueltas: <strong>{pesos(venta.vueltas)}</strong></> : '.'}
        </p>
      )}

      <article className="ticket">
        <header>
          <strong className="ticket-tienda">{tienda.nombre}</strong>
          {tienda.nit && <div>NIT {tienda.nit}</div>}
          {tienda.direccion && <div>{tienda.direccion}</div>}
          {tienda.telefono && <div>Tel. {tienda.telefono}</div>}
        </header>
        <div className="ticket-sep" />
        <div className="ticket-titulo">RECIBO DE COMPRA No. {venta.id}</div>
        {venta.estado === 'ANULADA' && <div className="ticket-titulo">*** ANULADA ***</div>}
        <div>Fecha: {fechaHora(venta.fechaHora)}</div>
        <div>Atendió: {venta.cajero}</div>
        {venta.cliente && <div>Cliente: {venta.cliente}</div>}
        {venta.clienteDocumento && <div>C.C./NIT: {venta.clienteDocumento}</div>}
        <div className="ticket-sep" />
        {venta.lineas.map((l, i) => (
          <div key={i} className="ticket-item">
            <div>{l.nombre}{l.presentacion === 'CAJA' ? ` (${l.detalle})` : ''}</div>
            <div className="ticket-fila">
              <span>{cantidad(l.cantidad)} x {pesos(l.precio)}</span>
              <span>{pesos(l.subtotal)}</span>
            </div>
          </div>
        ))}
        <div className="ticket-sep" />
        <div className="ticket-fila ticket-total"><span>TOTAL</span><span>{pesos(venta.total)}</span></div>
        <div className="ticket-fila"><span>{NOMBRE_METODO[venta.metodoPago]}{venta.metodoPago === 'EFECTIVO' ? ' recibido' : ''}</span><span>{pesos(venta.montoPagado)}</span></div>
        {venta.vueltas > 0 && <div className="ticket-fila"><span>Vueltas</span><span>{pesos(venta.vueltas)}</span></div>}
        <div className="ticket-fila"><span>Productos distintos</span><span>{unidades}</span></div>
        <div className="ticket-sep" />
        {tienda.pie_factura && <p className="ticket-centro">{tienda.pie_factura}</p>}
        <p className="ticket-centro ticket-pequeno">Comprobante de venta. No es factura electrónica.</p>
      </article>
    </>
  );
}
