'use server';

import { requerirAdmin } from '@/lib/auth';
import { buscarEnCatalogo, type SugerenciaCatalogo } from '@/lib/catalogo';

/** Busca en el catálogo público (INVIMA y bases de códigos de barras). Solo el administrador. */
export async function buscarCatalogo(texto: string): Promise<{ resultados: SugerenciaCatalogo[]; error: string | null }> {
  await requerirAdmin();
  if (typeof texto !== 'string') return { resultados: [], error: 'Búsqueda vacía.' };
  return buscarEnCatalogo(texto);
}
