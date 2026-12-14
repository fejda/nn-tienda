'use server';

import { requerirAdmin } from '@/lib/auth';
import { buscarEnCatalogo, fotosEnInternet, type SugerenciaCatalogo } from '@/lib/catalogo';

/** Busca en el catálogo público (INVIMA y bases de códigos de barras). Solo el administrador. */
export async function buscarCatalogo(texto: string): Promise<{ resultados: SugerenciaCatalogo[]; error: string | null }> {
  await requerirAdmin();
  if (typeof texto !== 'string') return { resultados: [], error: 'Búsqueda vacía.' };
  return buscarEnCatalogo(texto);
}

/** Fotos de internet para el producto (Brave Search). `activa` es false si la tienda no tiene clave. Solo el administrador. */
export async function buscarFotosInternet(texto: string): Promise<{ activa: boolean; fotos: string[] }> {
  await requerirAdmin();
  if (typeof texto !== 'string') return { activa: false, fotos: [] };
  const fotos = await fotosEnInternet(texto);
  return fotos === null ? { activa: !!process.env.BRAVE_SEARCH_API_KEY?.trim(), fotos: [] } : { activa: true, fotos };
}
