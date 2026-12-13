import type { Metadata } from 'next';
import { requerirAdmin } from '@/lib/auth';
import { cierreDe, ultimosCierres } from '@/lib/cierres';
import { fechaCorta, hora, hoyTienda } from '@/lib/fechas';
import { cantidad, pesos } from '@/lib/numeros';
import { productosVendidos, resumenVentas } from '@/lib/ventas';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { cerrarCaja } from './acciones';

export const metadata: Metadata = { title: 'Cierre de caja' };

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function PaginaCierre({ searchParams }: Props) {
  await requerirAdmin();
  const sp = await searchParams;
  const hoy = hoyTienda();
  const [cierre, resumen, vendidos, historial] = await Promise.all([
    cierreDe(hoy), resumenVentas(hoy, hoy), productosVendidos(hoy, hoy), ultimosCierres(),
  ]);

  return (
    <>
      <h1>Cierre de caja · {fechaCorta(hoy)}</h1>
      {sp.cerrado && <p className="mensaje ok">Caja cerrada. Las ventas de mañana empiezan en cero.</p>}
      {sp.error === 'monto' && <p className="mensaje error">Escribe cuánto efectivo contaste.</p>}
      {sp.error === 'ya' && <p className="mensaje aviso">La caja de hoy ya estaba cerrada.</p>}

      <div className="kpis">
        <div className="kpi"><span>Ventas</span><strong>{resumen.ventas}</strong></div>
        <div className="kpi"><span>Total vendido</span><strong>{pesos(resumen.total)}</strong></div>
        <div className="kpi"><span>Efectivo esperado</span><strong>{pesos(resumen.porMetodo.EFECTIVO)}</strong></div>
        <div className="kpi"><span>Ganancia</span><strong>{pesos(resumen.ganancia)}</strong></div>
      </div>
      <p className="pequeno suave">
        Transferencias: {pesos(resumen.porMetodo.TRANSFERENCIA)} · Tarjeta: {pesos(resumen.porMetodo.TARJETA)}
        {resumen.anuladas ? ` · ${resumen.anuladas} venta(s) anulada(s)` : ''}
      </p>

      {cierre ? (
        <div className="panel">
          <h2>Caja cerrada a las {hora(cierre.cerradoEn)} por {cierre.cajero}</h2>
          <p>Efectivo contado: <strong>{pesos(cierre.efectivoContado)}</strong> · Diferencia:{' '}
            <strong className={cierre.diferencia === 0 ? '' : cierre.diferencia > 0 ? 'texto-ok' : 'texto-peligro'}>
              {cierre.diferencia > 0 ? '+' : ''}{pesos(cierre.diferencia)}
            </strong></p>
          <a className="boton secundario" href={`/cierre/${cierre.fecha}/pdf`} target="_blank" rel="noopener">PDF del cierre</a>
        </div>
      ) : (
        <form action={cerrarCaja} className="panel">
          <h2>Cerrar la caja de hoy</h2>
          <p className="ayuda">Cuenta los billetes y monedas del cajón y escribe el total. Se compara con lo que debería haber.</p>
          <label htmlFor="efectivoContado">Efectivo contado</label>
          <input id="efectivoContado" name="efectivoContado" inputMode="numeric" required placeholder="Ej.: 350000" />
          <label htmlFor="observaciones">Observaciones (opcional)</label>
          <textarea id="observaciones" name="observaciones" rows={2} maxLength={500} />
          <div className="acciones-form">
            <BotonConfirmar pregunta="Después del cierre no se pueden registrar más ventas hoy. ¿Cerrar la caja?">Cerrar caja</BotonConfirmar>
          </div>
        </form>
      )}

      {vendidos.length > 0 && (
        <div className="panel">
          <h2>Lo que se vendió hoy</h2>
          <table className="tabla">
            <thead><tr><th>Producto</th><th className="num">Unidades</th><th className="num">Total</th></tr></thead>
            <tbody>{vendidos.map((v) => (
              <tr key={v.nombre}><td>{v.nombre}</td><td className="num">{cantidad(v.unidades)}</td><td className="num">{pesos(v.total)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}

      {historial.length > 0 && (
        <div className="panel">
          <h2>Cierres anteriores</h2>
          <div className="tabla-scroll">
            <table className="tabla responsiva">
              <thead><tr><th>Fecha</th><th className="num">Vendido</th><th className="num">Diferencia</th><th></th></tr></thead>
              <tbody>{historial.map((c) => (
                <tr key={c.id}>
                  <td>{fechaCorta(c.fecha)}</td>
                  <td data-titulo="Vendido" className="num">{pesos(c.totalVentas)}</td>
                  <td data-titulo="Diferencia" className={`num ${c.diferencia < 0 ? 'texto-peligro' : ''}`}>{c.diferencia > 0 ? '+' : ''}{pesos(c.diferencia)}</td>
                  <td><a className="boton secundario chico" href={`/cierre/${c.fecha}/pdf`} target="_blank" rel="noopener">PDF</a></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
