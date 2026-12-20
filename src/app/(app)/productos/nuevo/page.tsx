import type { Metadata } from 'next';
import { requerirAdmin } from '@/lib/auth';
import { listarCategorias } from '@/lib/productos';
import { leerAjustes } from '@/lib/ajustes';
import { textoMargen } from '@/lib/ganancia';
import { FormularioProducto } from '../FormularioProducto';
import { valoresFormulario } from '../valores';

export const metadata: Metadata = { title: 'Nuevo producto' };

export default async function NuevoProducto({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requerirAdmin();
  const [categorias, ajustes, q] = await Promise.all([listarCategorias(), leerAjustes(), searchParams]);
  const inicial = valoresFormulario(null);
  inicial.margen = textoMargen(ajustes.margen_sugerido);
  // Viene de la venta: el código escaneado que no estaba en el inventario
  const codigo = typeof q.codigo === 'string' ? q.codigo.trim().slice(0, 64) : '';
  if (/^[A-Za-z0-9._-]+$/.test(codigo)) inicial.codigoBarras = codigo;
  return (
    <div className="contenido-angosto">
      <h1>Nuevo producto</h1>
      <FormularioProducto inicial={inicial} categorias={categorias} />
    </div>
  );
}
