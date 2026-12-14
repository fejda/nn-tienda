import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirUsuario } from '@/lib/auth';
import { buscarProductos, estaAgotado, listarCategorias, stockBajo, type FiltroStock } from '@/lib/productos';
import { pesos, stockLegible } from '@/lib/numeros';
import { BotonImprimir } from '@/components/BotonImprimir';
import { Miniatura } from '@/components/Miniatura';

export const metadata: Metadata = { title: 'Productos' };

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function PaginaProductos({ searchParams }: Props) {
  const usuario = await requerirUsuario();
  const sp = await searchParams;
  const texto = (sp.q ?? '').slice(0, 100);
  const categoriaId = Number(sp.categoria) || null;
  const filtro: FiltroStock = sp.filtro === 'bajos' || sp.filtro === 'agotados' ? sp.filtro : 'todos';
  const [productos, categorias] = await Promise.all([
    buscarProductos({ texto, categoriaId, filtro }),
    listarCategorias(),
  ]);
  const esAdmin = usuario.rol === 'ADMIN';

  return (
    <>
      <div className="titulo-fila">
        <h1>Productos</h1>
        <div className="fila no-imprimir">
          <BotonImprimir texto="Imprimir lista" />
          {esAdmin && <Link href="/compras/nueva" className="boton secundario">Subir factura de compra</Link>}
          {esAdmin && <Link href="/productos/nuevo" className="boton">+ Nuevo producto</Link>}
        </div>
      </div>

      {sp.guardado && <p className="mensaje ok">Producto guardado.</p>}
      {sp.desactivado && <p className="mensaje ok">Producto quitado de la lista. Sus ventas anteriores se conservan.</p>}

      <form className="buscador" role="search">
        <input name="q" defaultValue={texto} placeholder="Buscar por nombre o código" aria-label="Buscar" />
        <select name="categoria" defaultValue={categoriaId ?? ''} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
        <select name="filtro" defaultValue={filtro} aria-label="Existencias">
          <option value="todos">Todos</option>
          <option value="bajos">Quedan pocos</option>
          <option value="agotados">Agotados</option>
        </select>
        <button type="submit">Buscar</button>
      </form>

      {productos.length === 0 ? (
        <p className="vacio panel">
          {texto || categoriaId || filtro !== 'todos' ? 'No hay productos con esa búsqueda.' : 'Todavía no hay productos.'}
        </p>
      ) : (
        <div className="tabla-marco"><div className="tabla-scroll">
          <table className="tabla responsiva">
            <thead>
              <tr><th>Producto</th><th>Precio</th><th>Existencias</th><th className="no-imprimir"></th></tr>
            </thead>
            <tbody>
              {productos.map((p) => {
                const agotado = estaAgotado(p);
                return (
                  <tr key={p.id}>
                    <td>
                      <div className="con-foto">
                        <Miniatura producto={p} />
                        <div>
                          <strong>{p.nombre}</strong>
                          <div className="pequeno suave">
                            {p.categoria ?? 'Sin categoría'}
                            {p.codigoBarras ? ` · ${p.codigoBarras}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td data-titulo="Precio">
                      {p.vendePorUnidad && p.precioUnidad !== null && (
                        <div>{pesos(p.precioUnidad)} <span className="suave pequeno">/ {p.unidadMedida === 'UND' ? 'und' : p.unidadMedida.toLowerCase()}</span></div>
                      )}
                      {p.unidadesPorCaja && p.precioCaja !== null && (
                        <div>{pesos(p.precioCaja)} <span className="suave pequeno">/ {p.nombreEmpaque} x{p.unidadesPorCaja}</span></div>
                      )}
                    </td>
                    <td data-titulo="Existencias">
                      {stockLegible(p.stock, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}{' '}
                      {agotado ? <span className="etiqueta agotado">Agotado</span>
                        : stockBajo(p) ? <span className="etiqueta bajo">Quedan pocos</span> : null}
                      {!p.vendePorUnidad && <div className="pequeno suave">Solo {p.nombreEmpaque} completo</div>}
                    </td>
                    <td className="no-imprimir">
                      <Link href={`/productos/${p.id}`} className="boton secundario chico">{esAdmin ? 'Editar' : 'Ver'}</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div></div>
      )}
      <p className="pequeno suave">{productos.length} producto(s)</p>
    </>
  );
}
