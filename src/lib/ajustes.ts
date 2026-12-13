import 'server-only';
import { cache } from 'react';
import { unaFila } from './db';

export type Ajustes = {
  nombre: string;
  nit: string | null;
  direccion: string | null;
  telefono: string | null;
  pie_factura: string | null;
};

/** Datos de la tienda que salen en el encabezado y en las cuentas impresas. */
export const leerAjustes = cache(async (): Promise<Ajustes> => {
  const fila = await unaFila<Ajustes>('SELECT nombre, nit, direccion, telefono, pie_factura FROM ajustes WHERE id = 1');
  return fila ?? { nombre: 'Mi tienda', nit: null, direccion: null, telefono: null, pie_factura: null };
});
