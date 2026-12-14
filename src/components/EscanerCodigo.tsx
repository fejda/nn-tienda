'use client';

import { useEffect, useId, useRef, useState } from 'react';

/**
 * Lee códigos de barras con la cámara del celular.
 * La librería (html5-qrcode) solo se descarga cuando se abre el lector,
 * para que el resto de la página cargue rápido.
 * Nota: un lector USB funciona sin esto, porque "escribe" el código como un teclado.
 */
export function EscanerCodigo({ alLeer, alCerrar }: { alLeer: (codigo: string) => void; alCerrar: () => void }) {
  const idDom = useId().replace(/:/g, '');
  const [error, setError] = useState<string | null>(null);
  const leido = useRef(false);

  useEffect(() => {
    let lector: { stop: () => Promise<void>; clear: () => void; isScanning: boolean } | null = null;
    let cancelado = false;
    (async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelado) return;
        const l = new Html5Qrcode(`lector-${idDom}`);
        lector = l;
        await l.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 260, height: 140 } },
          (texto) => {
            if (leido.current) return;
            leido.current = true;
            if ('vibrate' in navigator) navigator.vibrate(80);
            alLeer(texto.trim());
          },
          () => {},
        );
      } catch {
        if (!cancelado) setError('No se pudo abrir la cámara. Revisa el permiso del navegador o escribe el código.');
      }
    })();
    return () => {
      cancelado = true;
      if (lector?.isScanning) lector.stop().then(() => lector?.clear()).catch(() => {});
    };
  }, [idDom, alLeer]);

  return (
    <div className="lector">
      <div id={`lector-${idDom}`} />
      {error && <p className="mensaje error">{error}</p>}
      <button type="button" className="secundario chico" onClick={alCerrar} style={{ marginTop: '.5rem' }}>
        Cerrar cámara
      </button>
    </div>
  );
}
