import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirUsuario } from '@/lib/auth';
import { buscarProductos, contarProductos, estaAgotado, listarCategorias, stockBajo, type FiltroStock } from '@/lib/productos';
import { pesos, stockLegible } from '@/lib/numeros';
import { BotonImprimir } from '@/components/BotonImprimir';
import { Miniatura } from '@/components/Miniatura';
import { BuscadorProductos } from './BuscadorProductos';

export const metadata: Metadata = { title: 'Productos' };

const POR_PAGINA = 100;

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function PaginaProductos({ searchParams }: Props) {
  const usuario = await requerirUsuario();
  const sp = await searchParams;
  const texto = (sp.q ?? '').slice(0, 100);
  const categoriaId = Number(sp.categoria) || null;
  const filtro: FiltroStock = sp.filtro === 'bajos' || sp.filtro === 'agotados' ? sp.filtro : 'todos';
  const total = await contarProductos({ texto, categoriaId, filtro });
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(Math.max(1, Math.floor(Number(sp.pagina) || 1)), paginas);
  const [productos, categorias] = await Promise.all([
    buscarProductos({ texto, categoriaId, filtro, limite: POR_PAGINA, desde: (pagina - 1) * POR_PAGINA }),
    listarCategorias(),
  ]);
  const enlacePagina = (n: number) => {
    const q = new URLSearchParams();
    if (texto) q.set('q', texto);
    if (categoriaId) q.set('categoria', String(categoriaId));
    if (filtro !== 'todos') q.set('filtro', filtro);
    if (n > 1) q.set('pagina', String(n));
    return q.size ? `/productos?${q}` : '/productos';
  };
  const primero = (pagina - 1) * POR_PAGINA + 1;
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

      <BuscadorProductos texto={texto} categoriaId={categoriaId} filtro={filtro}
        categorias={categorias.map((c) => ({ id: c.id, nombre: c.nombre }))} />

      {productos.length === 0 ? (
        <div className="vacio panel">
          <p>{texto || categoriaId || filtro !== 'todos' ? 'No hay productos con esa búsqueda.' : 'Todavía no hay productos.'}</p>
          {esAdmin && /^[0-9]{6,14}$/.test(texto) && (
            <Link href={`/productos/nuevo?codigo=${encodeURIComponent(texto)}`} className="boton">Crear producto con el código {texto}</Link>
          )}
        </div>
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
      <p className="pequeno suave">
        {total === 1 ? '1 producto' : `${total} productos`}
        {paginas > 1 && ` · se muestran del ${primero} al ${primero + productos.length - 1}`}
      </p>
      {paginas > 1 && (
        <nav className="fila no-imprimir" aria-label="Páginas">
          {pagina > 1 && <Link href={enlacePagina(pagina - 1)} className="boton secundario chico">Anteriores</Link>}
          <span className="pequeno">Página {pagina} de {paginas}</span>
          {pagina < paginas && <Link href={enlacePagina(pagina + 1)} className="boton secundario chico">Siguientes</Link>}
        </nav>
      )}
    </>
  );
}
