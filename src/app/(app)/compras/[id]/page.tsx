import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirAdmin } from '@/lib/auth';
import { compraCompleta, NOMBRE_ORIGEN } from '@/lib/compras';
import { fechaCorta, fechaHora } from '@/lib/fechas';
import { pesos, stockLegible } from '@/lib/numeros';
import { BotonImprimir } from '@/components/BotonImprimir';

export const metadata: Metadata = { title: 'Compra' };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ nueva?: string }> };

export default async function DetalleCompra({ params, searchParams }: Props) {
  await requerirAdmin();
  const { id } = await params;
  const { nueva } = await searchParams;
  if (!/^\d{1,12}$/.test(id)) notFound();
  const c = await compraCompleta(Number(id));
  if (!c) notFound();
  const nuevos = c.detalle.filter((d) => d.nuevo).length;

  return (
    <>
      {nueva && (
        <p className="mensaje ok" role="status">
          Compra guardada: {c.detalle.length} {c.detalle.length === 1 ? 'producto sumado' : 'productos sumados'} al inventario
          {nuevos > 0 && `, ${nuevos} ${nuevos === 1 ? 'nuevo' : 'nuevos'}`}.
        </p>
      )}
      <div className="titulo-fila">
        <h1>Compra #{c.id}</h1>
        <div className="fila no-imprimir">
          <BotonImprimir />
          <Link href="/compras/nueva" className="boton secundario">Registrar otra</Link>
        </div>
      </div>
      <div className="kpis">
        <div className="kpi"><span>Proveedor</span><strong style={{ fontSize: '1.05rem' }}>{c.proveedor ?? '—'}</strong></div>
        <div className="kpi"><span>Factura</span><strong style={{ fontSize: '1.05rem' }}>{c.numeroFactura ?? '—'}{c.fechaFactura && ` · ${fechaCorta(c.fechaFactura)}`}</strong></div>
        <div className="kpi"><span>Total</span><strong>{pesos(c.total)}</strong></div>
      </div>
      <p className="suave pequeno">Registrada el {fechaHora(c.creadoEn)} por {c.usuario} · {NOMBRE_ORIGEN[c.origen]}</p>
      <div className="tabla-marco"><div className="tabla-scroll">
        <table className="tabla responsiva">
          <thead><tr><th>Producto</th><th className="num">Llegaron</th><th className="num">Costo unid.</th><th>Lote / vence</th><th className="num">Subtotal</th></tr></thead>
          <tbody>
            {c.detalle.map((d, i) => (
              <tr key={i}>
                <td>
                  <Link href={`/productos/${d.productoId}`}>{d.producto}</Link>
                  {d.nuevo && <> <span className="etiqueta ok">Nuevo</span></>}
                  {d.descripcion && d.descripcion !== d.producto && <div className="pequeno suave">Factura: {d.descripcion}</div>}
                </td>
                <td data-titulo="Llegaron" className="num">{stockLegible(d.unidades, d.unidadMedida, d.unidadesPorCaja, d.nombreEmpaque)}</td>
                <td data-titulo="Costo unid." className="num">{pesos(d.costoUnidad)}</td>
                <td data-titulo="Lote / vence">{d.lote ?? ''}{d.lote && d.vencimiento ? ' · ' : ''}{d.vencimiento ? fechaCorta(d.vencimiento) : ''}{!d.lote && !d.vencimiento && '—'}</td>
                <td data-titulo="Subtotal" className="num">{pesos(d.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div></div>
      <p className="no-imprimir"><Link href="/compras">Ver todas las compras</Link></p>
    </>
  );
}
