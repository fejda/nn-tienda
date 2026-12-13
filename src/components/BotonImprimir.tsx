'use client';

/** Abre el diálogo de impresión del navegador (ahí también se puede "Guardar como PDF"). */
export function BotonImprimir({ texto = 'Imprimir' }: { texto?: string }) {
  return (
    <button type="button" className="secundario no-imprimir" onClick={() => window.print()}>
      {texto}
    </button>
  );
}
