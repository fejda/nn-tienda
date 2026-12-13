import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirAdmin } from '@/lib/auth';
import { listarCompras, NOMBRE_ORIGEN } from '@/lib/compras';
import { fechaCorta, fechaHora } from '@/lib/fechas';
import { pesos } from '@/lib/numeros';

export const metadata: Metadata = { title: 'Compras' };

export default async function PaginaCompras({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requerirAdmin();
  const { q = '' } = await searchParams;
  const compras = await listarCompras(q);
  return (
    <>
      <div className="titulo-fila">
        <h1>Compras a proveedores</h1>
        <Link href="/compras/nueva" className="boton">Registrar compra</Link>
      </div>
      <form className="buscador">
        <input type="search" name="q" defaultValue={q} placeholder="Proveedor o número de factura" aria-label="Buscar compras" />
        <button type="submit">Buscar</button>
      </form>
      {compras.length === 0 ? (
        <div className="vacio panel">
          <p>{q ? 'No hay compras con esa búsqueda.' : 'Todavía no hay compras registradas.'}</p>
          {!q && <p>Cuando llegue un pedido, toma una foto de la factura o sube el PDF, Excel o XML y los productos se suman solos.</p>}
        </div>
      ) : (
        <div className="tabla-marco"><div className="tabla-scroll">
          <table className="tabla responsiva">
            <thead><tr><th>N.º</th><th>Proveedor</th><th>Factura</th><th>Registrada</th><th className="num">Productos</th><th className="num">Total</th></tr></thead>
            <tbody>
              {compras.map((c) => (
                <tr key={c.id}>
                  <td><Link href={`/compras/${c.id}`}><strong>#{c.id}</strong></Link></td>
                  <td data-titulo="Proveedor">{c.proveedor ?? <span className="suave">Sin proveedor</span>}</td>
                  <td data-titulo="Factura">
                    {c.numeroFactura ?? '—'}{c.fechaFactura && <div className="pequeno suave">{fechaCorta(c.fechaFactura)}</div>}
                  </td>
                  <td data-titulo="Registrada">{fechaHora(c.creadoEn)}<div className="pequeno suave">{NOMBRE_ORIGEN[c.origen]} · {c.usuario}</div></td>
                  <td data-titulo="Productos" className="num">{c.renglones}</td>
                  <td data-titulo="Total" className="num">{pesos(c.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div></div>
      )}
    </>
  );
}
