import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirUsuario } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { fechaHora } from '@/lib/fechas';
import { cantidad, pesos } from '@/lib/numeros';
import { NOMBRE_METODO, ventaPorId } from '@/lib/ventas';
import { BotonImprimir } from '@/components/BotonImprimir';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { anularVenta } from '../acciones';

export const metadata: Metadata = { title: 'Cuenta' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

const MENSAJES: Record<string, [string, string]> = {
  ok: ['ok', 'Venta anulada. Los productos volvieron al inventario.'],
  'ya-anulada': ['aviso', 'Esta venta ya estaba anulada.'],
  'dia-cerrado': ['error', 'No se puede anular: la caja de ese día ya se cerró.'],
};

export default async function PaginaCuenta({ params, searchParams }: Props) {
  const usuario = await requerirUsuario();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const [venta, tienda, sp] = await Promise.all([ventaPorId(id), leerAjustes(), searchParams]);
  if (!venta) notFound();
  const mensaje = sp.anulada ? MENSAJES[sp.anulada] : undefined;

  return (
    <>
      <div className="fila no-imprimir" style={{ justifyContent: 'space-between', marginBottom: '1rem' }}>
        <Link href="/cuentas">← Cuentas</Link>
        <div className="fila">
          <Link className="boton" href={`/cuentas/${venta.id}/recibo?imprimir=1`}>Recibo de compra</Link>
          <BotonImprimir texto="Imprimir hoja" />
          <a className="boton secundario" href={`/cuentas/${venta.id}/pdf`} target="_blank" rel="noopener">PDF</a>
        </div>
      </div>
      {mensaje && <p className={`mensaje ${mensaje[0]} no-imprimir`}>{mensaje[1]}</p>}

      <article className="panel recibo">
        <header className="encabezado">
          <h1>{tienda.nombre}</h1>
          {tienda.nit && <div>NIT {tienda.nit}</div>}
          {tienda.direccion && <div>{tienda.direccion}</div>}
          {tienda.telefono && <div>Tel. {tienda.telefono}</div>}
        </header>
        {venta.estado === 'ANULADA' && <p style={{ textAlign: 'center' }}><span className="sello-anulada">ANULADA</span></p>}
        {venta.comprobante === 'ELECTRONICA' && (
          <p className="mensaje aviso no-imprimir">El cliente pidió factura electrónica. Queda {venta.feEstado === 'ENVIADA' ? 'enviada' : 'pendiente de enviar a la DIAN'}{venta.feEstado !== 'ENVIADA' ? ': la tienda aún no tiene un proveedor de facturación conectado (ver Datos de la tienda).' : '.'}</p>
        )}
        <p>
          <strong>Cuenta #{venta.id}</strong><br />
          {fechaHora(venta.fechaHora)} · Atendió: {venta.cajero}
          {venta.cliente && <><br />Cliente: {venta.cliente}</>}
          {venta.clienteDocumento && <><br />C.C./NIT: {venta.clienteDocumento}</>}
        </p>

        <table className="tabla">
          <thead><tr><th>Producto</th><th className="num">Cant.</th><th className="num">Precio</th><th className="num">Subtotal</th></tr></thead>
          <tbody>
            {venta.lineas.map((l, i) => (
              <tr key={i}>
                <td>{l.nombre}<div className="pequeno suave">{l.detalle}</div></td>
                <td className="num">{cantidad(l.cantidad)}</td>
                <td className="num">{pesos(l.precio)}</td>
                <td className="num">{pesos(l.subtotal)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><td colSpan={3}>Total</td><td className="num">{pesos(venta.total)}</td></tr>
            <tr><td colSpan={3}>{NOMBRE_METODO[venta.metodoPago]}{venta.metodoPago === 'EFECTIVO' ? ' recibido' : ''}</td><td className="num">{pesos(venta.montoPagado)}</td></tr>
            {venta.vueltas > 0 && <tr><td colSpan={3}>Vueltas</td><td className="num">{pesos(venta.vueltas)}</td></tr>}
          </tfoot>
        </table>
        {tienda.pie_factura && <p style={{ textAlign: 'center', marginTop: '1rem' }}>{tienda.pie_factura}</p>}
        {venta.estado === 'ANULADA' && venta.anuladaEn && (
          <p className="pequeno suave">Anulada por {venta.anuladaPor} el {fechaHora(venta.anuladaEn)}.</p>
        )}
      </article>

      {usuario.rol === 'ADMIN' && venta.estado === 'COMPLETADA' && (
        <form action={anularVenta} className="panel no-imprimir recibo" style={{ marginTop: '1rem' }}>
          <input type="hidden" name="id" value={venta.id} />
          <p className="ayuda">¿Se registró mal? Al anularla, los productos vuelven al inventario y no se suma en las cuentas.</p>
          <BotonConfirmar className="peligro" pregunta={`¿Anular la cuenta #${venta.id}?`}>Anular venta</BotonConfirmar>
        </form>
      )}
    </>
  );
}
