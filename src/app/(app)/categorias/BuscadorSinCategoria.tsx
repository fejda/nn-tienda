'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { EscanerCodigo } from '@/components/EscanerCodigo';

/** Buscador de productos sin categoría: muestra resultados mientras se escribe. */
export function BuscadorSinCategoria({ texto }: { texto: string }) {
  const router = useRouter();
  const ruta = usePathname();
  const [q, setQ] = useState(texto);
  const [cargando, iniciar] = useTransition();
  const [camara, setCamara] = useState(false);
  const primera = useRef(true);

  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (q.trim()) p.set('sc', q.trim());
      const destino = (p.size ? `${ruta}?${p}` : ruta) + '#sin-categoria';
      iniciar(() => router.replace(destino, { scroll: false }));
    }, 250);
    return () => clearTimeout(t);
  }, [q, ruta, router]);

  return (
    <form className="buscador" role="search" onSubmit={(e) => e.preventDefault()} aria-busy={cargando}>
      <div className="buscador-con-camara">
        <input name="sc" type="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Buscar sin categoría por nombre o código" aria-label="Buscar productos sin categoría"
          autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="search" />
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
      {cargando && <span className="buscando" aria-live="polite">Buscando…</span>}
    </form>
  );
}
