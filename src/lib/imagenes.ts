/**
 * Fotos de productos. Este archivo lo usan el servidor y el navegador.
 *
 * Por qué se guardan en la base de datos y no en otro servicio:
 * el navegador las achica antes de subirlas (unos 30 a 80 KB cada una), así que caben
 * de sobra en la base gratis de Neon y no hay que abrir ni pagar nada más.
 */

/** Tamaño máximo que acepta el servidor (la base también lo revisa). */
export const MAX_BYTES_IMAGEN = 500 * 1024;

/** Lado más largo de la foto después de achicarla en el navegador. */
export const LADO_MAXIMO_IMAGEN = 640;

export type TipoImagen = 'image/jpeg' | 'image/png' | 'image/webp';

/** Dirección de la foto, con la versión para que una foto nueva se vea enseguida. */
export function urlImagen(p: { id: number; imagenVersion: number | null }): string | null {
  return p.imagenVersion ? `/productos/${p.id}/imagen?v=${p.imagenVersion}` : null;
}

/**
 * Mira los primeros bytes del archivo para saber qué es de verdad.
 * No se confía en el nombre ni en el tipo que dice el navegador.
 */
export function detectarTipoImagen(b: Uint8Array): TipoImagen | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
      && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF'
      && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

/** 2411724 -> "2,3 MB", 51200 -> "50 KB" */
export function tamanoLegible(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toLocaleString('es-CO', { maximumFractionDigits: 1 })} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Imagen que se muestra cuando un producto no tiene foto (no se guarda en la base). */
export const IMAGEN_POR_DEFECTO = '/producto-sin-foto.svg';
