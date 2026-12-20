import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirUsuario } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { fechaCorta, fechaHora } from '@/lib/fechas';
import { pesos } from '@/lib/numeros';
import { listarVentas, NOMBRE_METODO, resumenVentas } from '@/lib/ventas';
import { BotonImprimir } from '@/components/BotonImprimir';
import { atajos, leerRango } from './rango';

export const metadata: Metadata = { title: 'Cuentas' };

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function PaginaCuentas({ searchParams }: Props) {
  const usuario = await requerirUsuario();
  const { desde, hasta } = leerRango(await searchParams);
  const [ventas, resumen, tienda] = await Promise.all([listarVentas(desde, hasta), resumenVentas(desde, hasta), leerAjustes()]);
  const esAdmin = usuario.rol === 'ADMIN';
  const periodo = desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} al ${fechaCorta(hasta)}`;

  return (
    <>
      <div className="solo-imprimir">
        <h2 style={{ margin: 0 }}>{tienda.nombre}</h2>
        {tienda.nit && <p style={{ margin: 0 }}>NIT {tienda.nit}</p>}
      </div>
      <div className="titulo-fila">
        <h1>Cuentas · {periodo}</h1>
        <div className="fila no-imprimir">
          <BotonImprimir />
          <a className="boton secundario" href={`/cuentas/pdf?desde=${desde}&hasta=${hasta}`} target="_blank" rel="noopener">PDF</a>
        </div>
      </div>

      <form className="buscador">
        <label className="pequeno" style={{ flex: '1 1 140px' }}>Desde
          <input type="date" name="desde" defaultValue={desde} />
        </label>
        <label className="pequeno" style={{ flex: '1 1 140px' }}>Hasta
          <input type="date" name="hasta" defaultValue={hasta} />
        </label>
        <button type="submit" style={{ alignSelf: 'end' }}>Ver</button>
      </form>
      <div className="fila no-imprimir" style={{ marginBottom: '1rem' }}>
        {atajos().map((a) => (
          <Link key={a.nombre} className="boton secundario chico" href={`/cuentas?desde=${a.desde}&hasta=${a.hasta}`}
                aria-current={a.desde === desde && a.hasta === hasta ? 'true' : undefined}>
            {a.nombre}
          </Link>
        ))}
      </div>

      <div className="kpis">
        <div className="kpi"><span>Ventas</span><strong>{resumen.ventas}</strong></div>
        <div className="kpi"><span>Total vendido</span><strong>{pesos(resumen.total)}</strong></div>
        <div className="kpi"><span>Efectivo</span><strong>{pesos(resumen.porMetodo.EFECTIVO)}</strong></div>
        {esAdmin
          ? <div className="kpi"><span>Ganancia</span><strong>{pesos(resumen.ganancia)}</strong></div>
          : <div className="kpi"><span>Transferencia y tarjeta</span><strong>{pesos(resumen.porMetodo.TRANSFERENCIA + resumen.porMetodo.TARJETA)}</strong></div>}
      </div>

      {ventas.length === 0 ? (
        <p className="vacio panel">No hay ventas en estas fechas.</p>
      ) : (
        <div className="tabla-marco"><div className="tabla-scroll">
          <table className="tabla responsiva">
            <thead>
              <tr><th>N.º</th><th>Fecha</th><th>Cajero</th><th>Pago</th><th className="num">Total</th><th className="no-imprimir"></th></tr>
            </thead>
            <tbody>
              {ventas.map((v) => (
                <tr key={v.id}>
                  <td><strong>#{v.id}</strong>{v.comprobante === 'ELECTRONICA' && <> <span className="etiqueta bajo" title="Factura electrónica sin enviar a la DIAN">F. electrónica{v.feEstado === 'PENDIENTE' ? ' pendiente' : ''}</span></>}{v.cliente && <div className="pequeno suave">{v.cliente}</div>}</td>
                  <td data-titulo="Fecha">{fechaHora(v.fechaHora)}</td>
                  <td data-titulo="Cajero">{v.cajero}</td>
                  <td data-titulo="Pago">{NOMBRE_METODO[v.metodoPago]}</td>
                  <td data-titulo="Total" className="num">
                    {v.estado === 'ANULADA' ? <><s>{pesos(v.total)}</s> <span className="etiqueta agotado">Anulada</span></> : pesos(v.total)}
                  </td>
                  <td className="no-imprimir"><Link className="boton secundario chico" href={`/cuentas/${v.id}`}>Ver</Link></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td colSpan={4}>Total ({resumen.ventas} ventas{resumen.anuladas ? `, ${resumen.anuladas} anuladas no se suman` : ''})</td>
                <td className="num">{pesos(resumen.total)}</td><td className="no-imprimir"></td></tr>
            </tfoot>
          </table>
        </div></div>
      )}
    </>
  );
}
