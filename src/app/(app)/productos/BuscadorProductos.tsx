'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { EscanerCodigo } from '@/components/EscanerCodigo';

type Props = {
  texto: string;
  categoriaId: number | null;
  filtro: string;
  categorias: { id: number; nombre: string }[];
};

/** Buscador de la lista de productos: muestra resultados mientras se escribe. */
export function BuscadorProductos({ texto, categoriaId, filtro, categorias }: Props) {
  const router = useRouter();
  const ruta = usePathname();
  const [q, setQ] = useState(texto);
  const [categoria, setCategoria] = useState(categoriaId ? String(categoriaId) : '');
  const [existencias, setExistencias] = useState(filtro);
  const [cargando, iniciar] = useTransition();
  const [camara, setCamara] = useState(false);
  const primera = useRef(true);

  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (q.trim()) p.set('q', q.trim());
      if (categoria) p.set('categoria', categoria);
      if (existencias !== 'todos') p.set('filtro', existencias);
      const destino = p.size ? `${ruta}?${p}` : ruta;
      iniciar(() => router.replace(destino, { scroll: false }));
    }, 250);
    return () => clearTimeout(t);
  }, [q, categoria, existencias, ruta, router]);

  return (
    <form className="buscador" role="search" onSubmit={(e) => e.preventDefault()} aria-busy={cargando}>
      <div className="buscador-con-camara">
        <input name="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o código"
          aria-label="Buscar" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
        <button type="button" className={camara ? 'secundario' : 'boton-escanear'} onClick={() => setCamara((v) => !v)} aria-pressed={camara}
                aria-label={camara ? 'Cerrar cámara' : 'Escanear código de barras con la cámara'}>
          {camara ? 'Cerrar cámara' : '📷 Escanear código'}
        </button>
      </div>
      {camara && (
        <div className="buscador-escaner">
          <EscanerCodigo alLeer={(c) => { setCamara(false); setQ(c); }} alCerrar={() => setCamara(false)} />
        </div>
      )}
      <select name="categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)} aria-label="Categoría">
        <option value="">Todas las categorías</option>
        {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
      <select name="filtro" value={existencias} onChange={(e) => setExistencias(e.target.value)} aria-label="Existencias">
        <option value="todos">Todos</option>
        <option value="bajos">Quedan pocos</option>
        <option value="agotados">Agotados</option>
      </select>
      {cargando && <span className="buscando" aria-live="polite">Buscando…</span>}
    </form>
  );
}
