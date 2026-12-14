import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirAdmin } from '@/lib/auth';
import { listarAuditoria, NOMBRE_MOTIVO } from '@/lib/auditoria';
import { esFechaValida, fechaHora, hoyTienda, sumarDias } from '@/lib/fechas';

export const metadata: Metadata = { title: 'Auditoría' };

type Props = { searchParams: Promise<{ desde?: string; hasta?: string; q?: string }> };

/** Quién cambió precios, costos, existencias o anuló ventas, y cuándo. Solo administrador. */
export default async function PaginaAuditoria({ searchParams }: Props) {
  await requerirAdmin();
  const sp = await searchParams;
  const hoy = hoyTienda();
  const desde = esFechaValida(sp.desde) ? sp.desde : sumarDias(hoy, -7);
  const hasta = esFechaValida(sp.hasta) ? sp.hasta : hoy;
  const texto = (sp.q ?? '').trim().slice(0, 80);
  const eventos = await listarAuditoria({ desde, hasta, texto, limite: 300 });

  return (
    <>
      <h1>Auditoría</h1>
      <p className="suave">Cada cambio de precio, costo o existencias, cada venta cobrada a otro precio, cada anulación y cada cierre queda aquí con quién lo hizo. No se puede borrar.</p>
      <form className="buscador panel" method="get">
        <input type="date" name="desde" defaultValue={desde} aria-label="Desde" />
        <input type="date" name="hasta" defaultValue={hasta} aria-label="Hasta" />
        <input name="q" defaultValue={texto} placeholder="Producto, usuario o palabra" aria-label="Buscar" />
        <button type="submit">Ver</button>
      </form>
      {eventos.length === 0 ? (
        <p className="vacio">No hay cambios registrados en esas fechas.</p>
      ) : (
        <div className="tabla-marco tabla-scroll">
          <table className="tabla responsiva">
            <thead><tr><th>Fecha</th><th>Usuario</th><th>Qué pasó</th><th>Detalle</th></tr></thead>
            <tbody>{eventos.map((e) => (
              <tr key={e.id}>
                <td data-titulo="Fecha" className="pequeno">{fechaHora(e.fechaHora)}</td>
                <td data-titulo="Usuario">{e.usuario ?? 'Sistema'}</td>
                <td data-titulo="Qué pasó">
                  <span className="etiqueta">{NOMBRE_MOTIVO[e.motivo] ?? e.motivo}</span>{' '}
                  {e.productoId ? <Link href={`/productos/${e.productoId}`}>{e.producto ?? `Producto #${e.productoId}`}</Link> : null}
                  {e.ventaId ? <> <Link href={`/cuentas/${e.ventaId}`}>Venta #{e.ventaId}</Link></> : null}
                  <div className="pequeno">{e.descripcion}</div>
                </td>
                <td data-titulo="Detalle" className="pequeno">
                  {e.cambios.length === 0 ? <span className="suave">—</span> : e.cambios.map((c) => <div key={c}>{c}</div>)}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {eventos.length >= 300 && <p className="ayuda">Se muestran los 300 más recientes. Acorta las fechas o busca un producto para ver los demás.</p>}
    </>
  );
}
