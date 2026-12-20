'use server';

import { requerirAdmin } from '@/lib/auth';
import { buscarEnCatalogo, fotosEnInternet, type SugerenciaCatalogo } from '@/lib/catalogo';
import { codigoEnCatalogoLocal, nombreEnCatalogoLocal } from '@/lib/catalogo-local';

/** Busca en el catálogo público (INVIMA y bases de códigos de barras). Solo el administrador. */
export async function buscarCatalogo(texto: string): Promise<{ resultados: SugerenciaCatalogo[]; error: string | null }> {
  await requerirAdmin();
  if (typeof texto !== 'string') return { resultados: [], error: 'Búsqueda vacía.' };
  const t = texto.trim().slice(0, 80);
  // Primero el catálogo precargado (rápido y sin depender de internet)
  if (/^\d{8,14}$/.test(t)) {
    const local = await codigoEnCatalogoLocal(t);
    if (local) return { resultados: [local], error: null };
    return buscarEnCatalogo(t);
  }
  const [locales, externos] = await Promise.all([t.length >= 3 ? nombreEnCatalogoLocal(t) : Promise.resolve([]), buscarEnCatalogo(t)]);
  if (locales.length === 0) return externos;
  return { resultados: [...locales, ...externos.resultados], error: null };
}

/** Fotos de internet para el producto (Brave Search). `activa` es false si la tienda no tiene clave. Solo el administrador. */
export async function buscarFotosInternet(texto: string): Promise<{ activa: boolean; fotos: string[] }> {
  await requerirAdmin();
  if (typeof texto !== 'string') return { activa: false, fotos: [] };
  const fotos = await fotosEnInternet(texto);
  return fotos === null ? { activa: !!process.env.BRAVE_SEARCH_API_KEY?.trim(), fotos: [] } : { activa: true, fotos };
}
