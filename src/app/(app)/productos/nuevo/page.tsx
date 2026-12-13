import type { Metadata } from 'next';
import { requerirAdmin } from '@/lib/auth';
import { listarCategorias } from '@/lib/productos';
import { FormularioProducto } from '../FormularioProducto';
import { valoresFormulario } from '../valores';

export const metadata: Metadata = { title: 'Nuevo producto' };

export default async function NuevoProducto() {
  await requerirAdmin();
  const categorias = await listarCategorias();
  return (
    <div className="contenido-angosto">
      <h1>Nuevo producto</h1>
      <FormularioProducto inicial={valoresFormulario(null)} categorias={categorias} />
    </div>
  );
}
