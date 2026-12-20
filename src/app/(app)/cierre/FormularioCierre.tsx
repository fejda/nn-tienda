'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { pesos } from '@/lib/numeros';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { cerrarCaja } from './acciones';
import { guardarBaseCaja } from './caja-acciones';

/** "350.000" -> centavos; NaN si está vacío o no es un valor. */
function leerPesos(t: string): number {
  const limpio = t.replace(/[\s$.]/g, '').replace(',', '.');
  if (limpio === '') return NaN;
  const n = Number(limpio);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

/** Cuadre del día: base + ventas en efectivo = lo que debe haber; se compara con lo contado mientras se escribe. */
export function FormularioCierre({ base, efectivo }: { base: number | null; efectivo: number }) {
  const router = useRouter();
  const [contado, setContado] = useState('');
  const [editando, setEditando] = useState(base === null);
  const [textoBase, setTextoBase] = useState(base === null ? '' : String(base / 100));
  const [errorBase, setErrorBase] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const esperado = (base ?? 0) + efectivo;
  const valor = leerPesos(contado);
  const diferencia = Number.isNaN(valor) ? null : valor - esperado;

  return (
    <div className="rejilla-2">
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Cuadre del efectivo</h2>
        <div className="cuadre">
          <div className="cuadre-fila">
            <span>Base de caja (con lo que abrió)</span>
            {editando ? null : <strong>{base === null ? 'Sin poner' : pesos(base)}</strong>}
          </div>
          {editando ? (
            <div className="fila">
              <input inputMode="numeric" value={textoBase} onChange={(e) => setTextoBase(e.target.value)} placeholder="Ej.: 100000"
                     aria-label="Base de caja" style={{ flex: 1 }} />
              <button type="button" disabled={guardando} onClick={() => iniciar(async () => {
                setErrorBase(null);
                const r = await guardarBaseCaja(textoBase);
                if (r.ok) { setEditando(false); router.refresh(); } else setErrorBase(r.error);
              })}>{guardando ? 'Guardando…' : 'Guardar base'}</button>
              {base !== null && <button type="button" className="fantasma" onClick={() => setEditando(false)}>Cancelar</button>}
            </div>
          ) : (
            <button type="button" className="enlace pequeno" style={{ justifySelf: 'start' }} onClick={() => setEditando(true)}>Cambiar la base</button>
          )}
          {errorBase && <p className="error-campo">{errorBase}</p>}
          <div className="cuadre-fila"><span>+ Ventas en efectivo</span><strong>{pesos(efectivo)}</strong></div>
          <div className="cuadre-fila fuerte"><span>= Debe haber en el cajón</span><span>{pesos(esperado)}</span></div>
        </div>
      </section>

      <form action={cerrarCaja} className="panel">
        <h2 style={{ marginTop: 0 }}>Cerrar la caja de hoy</h2>
        <p className="ayuda">Cuenta los billetes y monedas del cajón y escribe el total.</p>
        <label htmlFor="efectivoContado">Efectivo contado</label>
        <input id="efectivoContado" name="efectivoContado" inputMode="numeric" required placeholder="Ej.: 350000"
               className="campo-recibido" value={contado} onChange={(e) => setContado(e.target.value)} />
        {diferencia !== null && (
          <div className={`diferencia ${diferencia === 0 ? 'cuadra' : diferencia > 0 ? 'sobra' : 'falta'}`} style={{ marginTop: '.75rem' }}>
            <span>{diferencia === 0 ? 'Cuadra exacto' : diferencia > 0 ? 'Sobra' : 'Falta'}</span>
            <strong>{pesos(Math.abs(diferencia))}</strong>
          </div>
        )}
        <label htmlFor="observaciones">Observaciones (opcional)</label>
        <textarea id="observaciones" name="observaciones" rows={2} maxLength={500}
                  placeholder={diferencia !== null && diferencia !== 0 ? 'Explica la diferencia, si sabes por qué' : ''} />
        <div className="acciones-form">
          <BotonConfirmar pregunta="Después del cierre no se pueden registrar más ventas hoy. ¿Cerrar la caja?">Cerrar caja</BotonConfirmar>
        </div>
      </form>
    </div>
  );
}
