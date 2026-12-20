import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirAdmin } from '@/lib/auth';
import { listarCategorias, productosSinCategoria } from '@/lib/productos';
import { textoMargen } from '@/lib/ganancia';
import { asignarCategorias, guardarCategoria } from './acciones';
import { BuscadorSinCategoria } from './BuscadorSinCategoria';

export const metadata: Metadata = { title: 'Categorías' };

type Props = { searchParams: Promise<{ ok?: string; error?: string; sc?: string }> };

export default async function PaginaCategorias({ searchParams }: Props) {
  await requerirAdmin();
  const sp = await searchParams;
  const busqueda = (sp.sc ?? '').slice(0, 100);
  const [categorias, sin] = await Promise.all([listarCategorias(), productosSinCategoria(busqueda)]);
  return (
    <div className="contenido-angosto">
      <h1>Categorías</h1>
      <p className="suave">El % de ganancia de una categoría se pone solo al crear un producto de esa categoría (puedes cambiarlo en cada producto).</p>
      <p><a href="#sin-categoria" className="boton secundario chico">Ver productos sin categoría ({sin.total})</a></p>
      {sp.ok && <p className="mensaje ok">{sp.ok}</p>}
      {sp.error && <p className="mensaje error" role="alert">{sp.error}</p>}

      <form action={guardarCategoria} className="panel">
        <h2 style={{ marginTop: 0 }}>Nueva categoría</h2>
        <div className="rejilla-2">
          <div><label htmlFor="nueva-nombre">Nombre</label><input id="nueva-nombre" name="nombre" maxLength={80} required placeholder="Ej.: Cuidado personal" /></div>
          <div><label htmlFor="nueva-margen">% de ganancia sugerido</label><input id="nueva-margen" name="margen" inputMode="decimal" placeholder="Ej.: 30" /></div>
        </div>
        <label htmlFor="nueva-desc">Descripción (opcional)</label>
        <input id="nueva-desc" name="descripcion" maxLength={200} />
        <div className="acciones-form"><button type="submit">Crear categoría</button></div>
      </form>

      <div className="panel">
        <h2 style={{ marginTop: 0 }}>Categorías guardadas</h2>
        {categorias.length === 0 && <p className="suave">Todavía no hay categorías.</p>}
        {categorias.map((c) => (
          <form key={c.id} action={guardarCategoria} className="fila categoria-fila">
            <input type="hidden" name="id" value={c.id} />
            <input name="nombre" defaultValue={c.nombre} maxLength={80} aria-label="Nombre" style={{ flex: '2 1 180px' }} />
            <input name="margen" defaultValue={c.margen === null ? '' : textoMargen(c.margen)} inputMode="decimal"
                   aria-label={`% de ganancia de ${c.nombre}`} placeholder="% ganancia" style={{ flex: '0 1 110px' }} />
            <input name="descripcion" defaultValue={c.descripcion ?? ''} maxLength={200} aria-label="Descripción"
                   placeholder="Descripción" style={{ flex: '3 1 200px' }} />
            <Link className="pequeno" href={`/productos?categoria=${c.id}`}>{c.productos} {c.productos === 1 ? 'producto' : 'productos'}</Link>
            <button type="submit" className="secundario chico">Guardar</button>
          </form>
        ))}
      </div>

      <div className="panel" id="sin-categoria">
        <h2 style={{ marginTop: 0 }}>Sin categoría ({sin.total})</h2>
        {sin.total === 0 ? (
          <p className="suave">Todos los productos tienen categoría.</p>
        ) : categorias.length === 0 ? (
          <p className="suave">Crea primero una categoría arriba para poder ponérsela a estos productos.</p>
        ) : (
          <>
          <BuscadorSinCategoria texto={busqueda} />
          {sin.productos.length === 0 ? (
            <p className="suave">Ningún producto sin categoría coincide con «{busqueda}».</p>
          ) : (
          <form action={asignarCategorias}>
            <input type="hidden" name="sc" value={busqueda} />
            <p className="suave">Elige la categoría de los que quieras y pulsa «Guardar categorías». Los que dejes en blanco siguen aquí.</p>
            {sin.productos.map((p) => (
              <div key={p.id} className="fila categoria-fila">
                <Link href={`/productos/${p.id}`} style={{ flex: '2 1 200px' }}>
                  {p.nombre}{p.codigoBarras && <span className="pequeno suave"> · {p.codigoBarras}</span>}
                </Link>
                <select name={`cat-${p.id}`} defaultValue="" aria-label={`Categoría de ${p.nombre}`} style={{ flex: '1 1 160px', width: 'auto' }}>
                  <option value="">Elegir…</option>
                  {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </div>
            ))}
            {sin.hayMas && (
              <p className="ayuda">Se muestran los primeros {sin.productos.length}. Busca por nombre o código para encontrar otros; al guardar aparecen los siguientes.</p>
            )}
            <div className="acciones-form"><button type="submit">Guardar categorías</button></div>
          </form>
          )}
          </>
        )}
      </div>
    </div>
  );
}
