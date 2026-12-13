import 'server-only';
import { cache } from 'react';
import { unaFila } from './db';

export type Ajustes = {
  nombre: string;
  nit: string | null;
  direccion: string | null;
  telefono: string | null;
  pie_factura: string | null;
  /** Avisar los lotes que vencen en estos días */
  dias_aviso_vencimiento: number;
  /** Ganancia que se sugiere sobre el costo al crear productos desde una factura (%) */
  margen_sugerido: number;
  /** Al cobrar, abrir el recibo para imprimir */
  recibo_automatico: boolean;
};

/** Datos de la tienda que salen en el encabezado y en las cuentas impresas. */
export const leerAjustes = cache(async (): Promise<Ajustes> => {
  const fila = await unaFila<Omit<Ajustes, 'margen_sugerido'> & { margen_sugerido: string | number }>(
    `SELECT nombre, nit, direccion, telefono, pie_factura, dias_aviso_vencimiento, margen_sugerido, recibo_automatico
       FROM ajustes WHERE id = 1`);
  if (!fila) {
    return { nombre: 'Mi tienda', nit: null, direccion: null, telefono: null, pie_factura: null,
      dias_aviso_vencimiento: 60, margen_sugerido: 30, recibo_automatico: false };
  }
  return { ...fila, margen_sugerido: Number(fila.margen_sugerido) };
});
