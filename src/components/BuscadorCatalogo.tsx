'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { buscarCatalogo } from '@/app/(app)/productos/catalogo-acciones';
import type { SugerenciaCatalogo } from '@/lib/catalogo';

type Props = {
  alElegir: (s: SugerenciaCatalogo) => void;
  /** Si llega un código (por ejemplo, recién escaneado), se busca solo */
  codigoInicial?: string;
};

/**
 * Buscador del catálogo: escribe el nombre del medicamento (o el principio activo, o el laboratorio)
 * o escanea el código de barras, y elige el producto para llenar el formulario.
 */
export function BuscadorCatalogo({ alElegir, codigoInicial }: Props) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<SugerenciaCatalogo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buscando, iniciar] = useTransition();
  const ultimo = useRef('');

  function buscar(t: string) {
    const limpio = t.trim();
    if (limpio.length < 3 || limpio === ultimo.current) return;
    ultimo.current = limpio;
    iniciar(async () => {
      const r = await buscarCatalogo(limpio);
      if (ultimo.current !== limpio) return; // llegó una búsqueda más nueva
      setResultados(r.resultados);
      setError(r.error);
    });
  }

  // Búsqueda mientras escribe (espera a que pare de escribir)
  useEffect(() => {
    const t = setTimeout(() => buscar(texto), 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  useEffect(() => {
    if (codigoInicial && /^\d{8,14}$/.test(codigoInicial)) {
      setTexto(codigoInicial);
      buscar(codigoInicial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codigoInicial]);

  return (
    <div className="catalogo">
      <label htmlFor="buscarCatalogo">Buscar en el catálogo (opcional, llena el formulario por ti)</label>
      <input id="buscarCatalogo" type="search" value={texto} onChange={(e) => setTexto(e.target.value)}
             onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ultimo.current = ''; buscar(texto); } }}
             placeholder="Ej.: acetaminofén 500, loratadina, Tecnoquímicas, o un código de barras" autoComplete="off" />
      <p className="ayuda">
        Medicamentos: registro vigente del INVIMA. Aseo, comida y cosméticos: por nombre o código de barras, con datos abiertos de Open Food Facts, Open Beauty Facts y Open Products Facts (licencia ODbL).
      </p>
      {buscando && <p className="ayuda" role="status">Buscando…</p>}
      {error && <p className="mensaje aviso" role="status">{error}</p>}
      {resultados && !buscando && !error && resultados.length === 0 && (
        <p className="ayuda" role="status">No encontré nada con “{ultimo.current}”. Prueba con menos palabras, o llénalo a mano.</p>
      )}
      {resultados && resultados.length > 0 && (
        <ul className="resultados-catalogo" aria-label="Resultados del catálogo">
          {resultados.map((s) => (
            <li key={s.id}>
              <button type="button" className="resultado-catalogo" onClick={() => { alElegir(s); setResultados(null); setTexto(''); ultimo.current = ''; }}>
                {s.imagenUrl && <img src={s.imagenUrl} alt="" width={44} height={44} loading="lazy" />}
                <span>
                  <strong>{s.nombre}</strong>
                  <small>
                    {[s.laboratorio, s.presentacion, s.registroSanitario].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <span className="fuente">{s.fuente}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
