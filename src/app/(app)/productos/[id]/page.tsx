import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirUsuario } from '@/lib/auth';
import { listarCategorias, productoPorId } from '@/lib/productos';
import { pesos, plural, stockLegible } from '@/lib/numeros';
import { FormularioProducto } from '../FormularioProducto';
import { valoresFormulario } from '../valores';
import { desactivarProducto, entradaMercancia, type ErrorEntrada } from '../acciones';
import { urlImagen } from '@/lib/imagenes';
import { BotonConfirmar } from '@/components/BotonConfirmar';

export const metadata: Metadata = { title: 'Producto' };

/** Mensaje claro para cada problema al sumar mercancía. */
const ERRORES_ENTRADA: Record<ErrorEntrada, string> = {
  numero: 'No se sumó nada: escribe solo cifras en las cantidades que llegaron (por ejemplo 12).',
  negativo: 'No se sumó nada: las cantidades que llegaron no pueden ser negativas. Para corregir el inventario, edita la cantidad disponible abajo.',
  enteros: 'No se sumó nada: los empaques y las unidades van en números enteros (sin coma).',
  cero: 'No se sumó nada: escribe cuántos llegaron; las cantidades están en 0 o vacías.',
  grande: 'No se sumó nada: la cantidad es demasiado grande. Revisa que no sobren ceros.',
};

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> };

export default async function PaginaProducto({ params, searchParams }: Props) {
  const usuario = await requerirUsuario();
  const { id } = await params;
  const sp = await searchParams;
  const numero = Number(id);
  if (!Number.isInteger(numero) || numero <= 0) notFound();
  const p = await productoPorId(numero);
  if (!p || !p.activo) notFound();

  const existencias = stockLegible(p.stock, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque);
  const foto = urlImagen(p);
  const errorEntrada = sp.error && sp.error in ERRORES_ENTRADA ? ERRORES_ENTRADA[sp.error as ErrorEntrada] : null;

  // El cajero solo puede ver los datos
  if (usuario.rol !== 'ADMIN') {
    return (
      <div className="contenido-angosto">
        <h1>{p.nombre}</h1>
        <div className="panel">
          {foto && <img className="foto-producto" src={foto} alt={`Foto de ${p.nombre}`} />}
          {p.vendePorUnidad && p.precioUnidad !== null && <p>Precio por unidad: <strong>{pesos(p.precioUnidad)}</strong></p>}
          {p.unidadesPorCaja && p.precioCaja !== null && (
            <p>Precio por {p.nombreEmpaque} de {p.unidadesPorCaja}: <strong>{pesos(p.precioCaja)}</strong></p>
          )}
          <p>Existencias: <strong>{existencias}</strong></p>
          {p.descripcion && <p className="suave">{p.descripcion}</p>}
        </div>
        <p><Link href="/productos">Volver a productos</Link></p>
      </div>
    );
  }

  const categorias = await listarCategorias();
  const conEmpaque = !!p.unidadesPorCaja;

  return (
    <div className="contenido-angosto">
      <h1>{p.nombre}</h1>
      {sp.entrada === 'ok' && <p className="mensaje ok">Mercancía sumada. Ahora hay {existencias}.</p>}
      {errorEntrada && <p className="mensaje error" role="alert">{errorEntrada}</p>}

      <form action={entradaMercancia} className="panel">
        <h2>Llegó mercancía</h2>
        <p className="ayuda">Hay {existencias}. Lo que escribas aquí se suma a lo que ya hay.</p>
        <input type="hidden" name="id" value={p.id} />
        <div className="rejilla-2">
          {conEmpaque && (
            <div>
              <label htmlFor="cajas">Número de {plural(p.nombreEmpaque)}</label>
              <input id="cajas" name="cajas" inputMode="numeric" placeholder="0" />
            </div>
          )}
          <div>
            <label htmlFor="sueltas">{p.unidadMedida === 'UND' ? 'Unidades sueltas' : `Cantidad (${p.unidadMedida.toLowerCase()})`}</label>
            <input id="sueltas" name="sueltas" inputMode="decimal" placeholder="0" />
          </div>
        </div>
        <div className="acciones-form"><button type="submit">Sumar al inventario</button></div>
      </form>

      <h2 style={{ marginTop: '1.5rem' }}>Editar datos</h2>
      <FormularioProducto inicial={valoresFormulario(p)} categorias={categorias} />

      <form action={desactivarProducto} className="panel">
        <input type="hidden" name="id" value={p.id} />
        <p className="ayuda">Si ya no lo vendes, quítalo de la lista. Las ventas anteriores no se borran.</p>
        <BotonConfirmar className="peligro" pregunta="¿Quitar este producto de la lista?">Quitar producto</BotonConfirmar>
      </form>
    </div>
  );
}
