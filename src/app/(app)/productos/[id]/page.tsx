import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requerirUsuario } from '@/lib/auth';
import { listarCategorias, productoPorId } from '@/lib/productos';
import { pesos, plural, stockLegible } from '@/lib/numeros';
import { FormularioProducto } from '../FormularioProducto';
import { valoresFormulario } from '../valores';
import { desactivarProducto, editarLote, entradaMercancia, fechaSinLote, type ErrorEntrada, type ErrorLote } from '../acciones';
import { urlImagen } from '@/lib/imagenes';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { lotesDeProducto } from '@/lib/lotes';
import { fechaCorta, hoyTienda, sumarDias } from '@/lib/fechas';
import { leerAjustes } from '@/lib/ajustes';

export const metadata: Metadata = { title: 'Producto' };

/** Mensaje claro para cada problema al sumar mercancía. */
const ERRORES_ENTRADA: Record<ErrorEntrada, string> = {
  numero: 'No se sumó nada: escribe solo cifras en las cantidades que llegaron (por ejemplo 12).',
  negativo: 'No se sumó nada: las cantidades que llegaron no pueden ser negativas. Para corregir el inventario, edita la cantidad disponible abajo.',
  enteros: 'No se sumó nada: los empaques y las unidades van en números enteros (sin coma).',
  cero: 'No se sumó nada: escribe cuántos llegaron; las cantidades están en 0 o vacías.',
  grande: 'No se sumó nada: la cantidad es demasiado grande. Revisa que no sobren ceros.',
  lote: 'No se sumó nada: el lote es muy largo (máximo 60 caracteres).',
  fecha: 'No se sumó nada: la fecha de vencimiento no es válida. Elígela en el calendario.',
};

const ERRORES_LOTE: Record<ErrorLote, string> = {
  'lote-fecha': 'No se guardó: la fecha de vencimiento no es válida. Elígela en el calendario.',
  'lote-codigo': 'No se guardó: el lote es muy largo (máximo 60 caracteres).',
  'lote-vacio': 'No se guardó: deja al menos la fecha de vencimiento o el número de lote.',
  'lote-nada': 'No se guardó: ya no hay unidades sin fecha de vencimiento.',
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
  const [lotes, ajustes] = await Promise.all([lotesDeProducto(p.id), leerAjustes()]);
  const hoy = hoyTienda();
  const limiteAviso = sumarDias(hoy, ajustes.dias_aviso_vencimiento);
  const sinFecha = p.stock - lotes.reduce((t, l) => t + l.cantidad, 0);
  const errorLote = sp.errorLote && sp.errorLote in ERRORES_LOTE ? ERRORES_LOTE[sp.errorLote as ErrorLote] : null;
  const datosDrogueria = [
    p.principioActivo && ['Principio activo', p.principioActivo],
    p.formaFarmaceutica && ['Forma farmacéutica', p.formaFarmaceutica],
    p.laboratorio && ['Laboratorio', p.laboratorio],
    p.registroSanitario && ['Registro sanitario', p.registroSanitario],
    p.cum && ['CUM', p.cum],
  ].filter(Boolean) as [string, string][];
  const tablaLotes = lotes.length > 0 && (
    <div className="panel">
      <h2>Lotes y vencimientos</h2>
      <div className="tabla-scroll">
        <table className="tabla">
          <thead><tr><th>Lote</th><th>Vence</th><th>Quedan</th></tr></thead>
          <tbody>
            {lotes.map((l) => {
              const estado = !l.vencimiento ? null : l.vencimiento < hoy ? 'agotado' : l.vencimiento <= limiteAviso ? 'bajo' : null;
              return (
                <tr key={l.id}>
                  <td>{l.codigo ?? 'Sin lote'}</td>
                  <td>
                    {l.vencimiento ? fechaCorta(l.vencimiento) : '—'}{' '}
                    {estado && <span className={`etiqueta ${estado}`}>{estado === 'agotado' ? 'Vencido' : 'Por vencer'}</span>}
                  </td>
                  <td>{stockLegible(l.cantidad, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="ayuda">Al vender se descuenta primero el lote que vence antes.</p>
    </div>
  );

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
          {p.requiereFormula && <p><span className="etiqueta bajo">Se vende con fórmula médica</span></p>}
          {datosDrogueria.map(([k, val]) => <p key={k}>{k}: <strong>{val}</strong></p>)}
          {p.descripcion && <p className="suave">{p.descripcion}</p>}
        </div>
        {tablaLotes}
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
          <div>
            <label htmlFor="lote">Lote (opcional)</label>
            <input id="lote" name="lote" maxLength={60} autoComplete="off" />
          </div>
          <div>
            <label htmlFor="vencimiento">Fecha de vencimiento (opcional)</label>
            <input id="vencimiento" name="vencimiento" type="date" min="2000-01-01" max="2100-12-31" />
          </div>
        </div>
        <div className="acciones-form">
          <button type="submit">Sumar al inventario</button>
          <Link href="/compras/nueva" className="boton secundario">Subir una factura completa</Link>
        </div>
      </form>

      <div className="panel" id="lotes">
        <h2>Lotes y vencimientos</h2>
        {sp.lote === 'ok' && <p className="mensaje ok">Fecha de vencimiento guardada.</p>}
        {errorLote && <p className="mensaje error" role="alert">{errorLote}</p>}
        {lotes.length === 0 && sinFecha <= 0 && <p className="suave">No hay existencias, así que no hay fechas que poner.</p>}
        {lotes.map((l) => {
          const estado = !l.vencimiento ? null : l.vencimiento < hoy ? 'agotado' : l.vencimiento <= limiteAviso ? 'bajo' : null;
          return (
            <form key={l.id} action={editarLote} className="fila categoria-fila">
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="lote_id" value={l.id} />
              <span style={{ flex: '1 1 140px' }}>
                {stockLegible(l.cantidad, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}{' '}
                {estado && <span className={`etiqueta ${estado}`}>{estado === 'agotado' ? 'Vencido' : 'Por vencer'}</span>}
              </span>
              <input name="vencimiento" type="date" defaultValue={l.vencimiento ?? ''} min="2000-01-01" max="2100-12-31"
                     aria-label="Fecha de vencimiento" style={{ flex: '0 1 11rem' }} />
              <input name="codigo" defaultValue={l.codigo ?? ''} maxLength={60} placeholder="Lote" aria-label="Número de lote"
                     autoComplete="off" style={{ flex: '0 1 8rem' }} />
              <button type="submit" className="secundario chico">Guardar</button>
            </form>
          );
        })}
        {sinFecha > 0 && (
          <form action={fechaSinLote} className="fila categoria-fila">
            <input type="hidden" name="id" value={p.id} />
            <span style={{ flex: '1 1 140px' }}>
              {stockLegible(sinFecha, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)} <span className="suave">sin fecha</span>
            </span>
            <input name="vencimiento" type="date" min="2000-01-01" max="2100-12-31" required
                   aria-label="Fecha de vencimiento" style={{ flex: '0 1 11rem' }} />
            <input name="codigo" maxLength={60} placeholder="Lote" aria-label="Número de lote" autoComplete="off" style={{ flex: '0 1 8rem' }} />
            <button type="submit" className="secundario chico">Guardar</button>
          </form>
        )}
        <p className="ayuda">Cambia la fecha y pulsa «Guardar» en esa línea. Al vender se descuenta primero lo que vence antes.</p>
      </div>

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
