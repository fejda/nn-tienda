'use client';

/**
 * Lee el texto de fotos de facturas EN EL NAVEGADOR con tesseract.js (gratis, sin servicios externos).
 * Los archivos del lector se sirven desde este mismo sitio (/ocr, ver scripts/copiar-ocr.mjs).
 * La primera vez descarga unos 6 MB; después quedan guardados en el navegador.
 */
export async function leerTextoDeFotos(
  fotos: File[],
  progreso: (mensaje: string, porcentaje: number) => void,
): Promise<string> {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  progreso('Preparando el lector de facturas…', 0);
  const worker = await createWorker('spa', OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    langPath: '/ocr/lang',
    workerBlobURL: false,
    gzip: true,
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'loading language traineddata') progreso('Descargando el lector (solo la primera vez)…', m.progress);
    },
  });
  try {
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_BLOCK, // las facturas son tablas: un bloque con renglones
      preserve_interword_spaces: '1',
    });
    const textos: string[] = [];
    for (const [i, foto] of fotos.entries()) {
      progreso(fotos.length > 1 ? `Leyendo la foto ${i + 1} de ${fotos.length}…` : 'Leyendo la factura…', i / fotos.length);
      const imagen = await prepararImagen(foto);
      const { data } = await worker.recognize(imagen);
      textos.push(data.text);
    }
    progreso('Listo', 1);
    return textos.join('\n');
  } finally {
    await worker.terminate();
  }
}

/** Ajusta el tamaño (ni muy chica ni enorme) y la pasa a escala de grises con más contraste. */
async function prepararImagen(foto: File): Promise<HTMLCanvasElement> {
  const bitmap = await createImageBitmap(foto, { imageOrientation: 'from-image' });
  const lado = Math.max(bitmap.width, bitmap.height);
  const escala = lado > 2600 ? 2600 / lado : lado < 1400 ? 1400 / lado : 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * escala);
  canvas.height = Math.round(bitmap.height * escala);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.filter = 'grayscale(1) contrast(1.35)';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}
