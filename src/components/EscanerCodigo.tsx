'use client';

import { useEffect, useId, useRef, useState } from 'react';

type Lector = {
  stop: () => Promise<void>;
  clear: () => void;
  isScanning: boolean;
  applyVideoConstraints: (c: MediaTrackConstraints) => Promise<void>;
  getRunningTrackCapabilities: () => MediaTrackCapabilities;
};

/** Explica en palabras simples por qué no abrió la cámara. */
function mensajeError(e: unknown): string {
  const nombre = (e as { name?: string })?.name ?? '';
  const texto = String((e as { message?: string })?.message ?? e ?? '');
  if (!window.isSecureContext) return 'La cámara solo funciona si la página se abre con https://. Escribe el código a mano.';
  if (nombre === 'NotAllowedError' || /permission|denied|not allowed/i.test(texto)) {
    return 'El navegador no dio permiso para usar la cámara. Toca el candado junto a la dirección, permite la cámara y vuelve a abrirla.';
  }
  if (nombre === 'NotFoundError' || /not ?found|no camera|requested device/i.test(texto)) {
    return 'No se encontró una cámara en este equipo. Escribe el código a mano.';
  }
  if (nombre === 'NotReadableError' || /in use|could not start|not readable/i.test(texto)) {
    return 'Otra aplicación está usando la cámara. Ciérrala y vuelve a abrir la cámara aquí.';
  }
  return 'No se pudo abrir la cámara. Ciérrala y vuelve a abrirla, o escribe el código.';
}

/**
 * Lee códigos de barras con la cámara del celular.
 * La librería (html5-qrcode) solo se descarga cuando se abre el lector,
 * para que el resto de la página cargue rápido.
 * - Pide la cámara trasera en buena resolución y con enfoque continuo: con la resolución
 *   baja que da el navegador por defecto, las barras finas de los productos no se leen.
 * - Usa el lector nativo del celular cuando existe (Chrome en Android), que es más rápido.
 * - Solo busca los formatos de productos (EAN, UPC, Code 128/39, ITF), no códigos QR ni otros.
 * Nota: un lector USB funciona sin esto, porque "escribe" el código como un teclado.
 */
export function EscanerCodigo({ alLeer, alCerrar }: { alLeer: (codigo: string) => void; alCerrar: () => void }) {
  const idDom = useId().replace(/:/g, '');
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [hayLinterna, setHayLinterna] = useState(false);
  const [linterna, setLinterna] = useState(false);
  const leido = useRef(false);
  const lectorRef = useRef<Lector | null>(null);
  // La función del padre cambia en cada render; se guarda aparte para no reiniciar la cámara.
  const alLeerRef = useRef(alLeer);
  alLeerRef.current = alLeer;

  useEffect(() => {
    let cancelado = false;
    let arranque: Promise<unknown> | null = null;
    (async () => {
      try {
        const { Html5Qrcode, Html5QrcodeSupportedFormats: F } = await import('html5-qrcode');
        if (cancelado) return;
        const l = new Html5Qrcode(`lector-${idDom}`, {
          verbose: false,
          formatsToSupport: [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF, F.CODABAR],
          experimentalFeatures: { useBarCodeDetectorIfSupported: true },
        });
        lectorRef.current = l as unknown as Lector;
        arranque = l.start(
          { facingMode: 'environment' },
          {
            fps: 15,
            // Recuadro ancho y bajo, a la medida de un código de barras, según el tamaño de la pantalla
            qrbox: (ancho: number, alto: number) => ({
              width: Math.max(120, Math.floor(ancho * 0.9)),
              height: Math.max(60, Math.floor(Math.min(alto * 0.5, ancho * 0.45))),
            }),
            videoConstraints: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
          },
          (texto: string) => {
            if (leido.current) return;
            leido.current = true;
            if ('vibrate' in navigator) navigator.vibrate(80);
            alLeerRef.current(texto.trim());
          },
          () => {},
        );
        await arranque;
        if (cancelado) return;
        setListo(true);
        // Enfoque continuo y linterna, si el celular los tiene
        try {
          const cap = l.getRunningTrackCapabilities() as MediaTrackCapabilities & { focusMode?: string[]; torch?: boolean };
          if (cap.focusMode?.includes('continuous')) {
            await l.applyVideoConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] });
          }
          if (cap.torch) setHayLinterna(true);
        } catch { /* no todos los celulares lo permiten */ }
      } catch (e) {
        if (!cancelado) setError(mensajeError(e));
      }
    })();
    return () => {
      cancelado = true;
      const l = lectorRef.current;
      lectorRef.current = null;
      // Esperar a que termine de arrancar antes de apagarla; si no, la cámara queda prendida
      Promise.resolve(arranque).catch(() => {}).then(() => {
        if (l?.isScanning) l.stop().then(() => l.clear()).catch(() => {});
      });
    };
  }, [idDom]);

  const cambiarLinterna = async () => {
    const l = lectorRef.current;
    if (!l) return;
    try {
      await l.applyVideoConstraints({ advanced: [{ torch: !linterna } as MediaTrackConstraintSet] });
      setLinterna(!linterna);
    } catch { setHayLinterna(false); }
  };

  return (
    <div className="lector">
      <div id={`lector-${idDom}`} />
      {!error && (
        <p className="ayuda">
          {listo ? 'Pon el código de barras acostado dentro del recuadro, a unos 15 cm, con buena luz.' : 'Abriendo la cámara…'}
        </p>
      )}
      {error && <p className="mensaje error" role="alert">{error}</p>}
      <div className="fila" style={{ marginTop: '.5rem' }}>
        {hayLinterna && (
          <button type="button" className="secundario chico" onClick={cambiarLinterna} aria-pressed={linterna}>
            {linterna ? 'Apagar linterna' : 'Linterna'}
          </button>
        )}
        <button type="button" className="secundario chico" onClick={alCerrar}>Cerrar cámara</button>
      </div>
    </div>
  );
}
