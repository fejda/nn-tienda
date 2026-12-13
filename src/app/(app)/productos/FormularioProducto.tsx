'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { guardarProducto, type EstadoProducto } from './acciones';
import { EscanerCodigo } from '@/components/EscanerCodigo';
import { SelectorImagen } from '@/components/SelectorImagen';

type Props = {
  inicial: Record<string, string>; // valores iniciales (vacío si es nuevo)
  categorias: { id: number; nombre: string }[];
};

export function FormularioProducto({ inicial, categorias }: Props) {
  const [estado, accion, guardando] = useActionState<EstadoProducto, FormData>(guardarProducto, {});
  // Si hubo errores, se muestra lo que la persona escribió; si no, los valores iniciales
  const v = (campo: string) => estado.valores?.[campo] ?? inicial[campo] ?? '';
  const marcado = (campo: string) => (estado.valores ? estado.valores[campo] === 'on' : inicial[campo] === 'on');
  const err = (campo: string) => estado.errores?.[campo];
  // Marca el campo con error (para lectores de pantalla y para llevar el cursor al primero)
  const marca = (campo: string) => (err(campo) ? { 'aria-invalid': true as const } : {});
  const formulario = useRef<HTMLFormElement>(null);

  // Si hubo errores, lleva la pantalla y el cursor al primer campo con problema
  useEffect(() => {
    if (!estado.errores) return;
    const primero = formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (primero) {
      primero.scrollIntoView({ block: 'center', behavior: 'smooth' });
      primero.focus({ preventScroll: true });
    }
  }, [estado.intento, estado.errores]);

  // Estos controlan qué secciones se ven
  const [unidad, setUnidad] = useState(v('unidadMedida') || 'UND');
  const [vendeSuelto, setVendeSuelto] = useState(marcado('vendePorUnidad'));
  const [tieneEmpaque, setTieneEmpaque] = useState(marcado('tieneEmpaque'));
  const [categoria, setCategoria] = useState(v('categoriaId'));
  const [empaque, setEmpaque] = useState(v('nombreEmpaque') || 'caja');
  const [escaneando, setEscaneando] = useState<null | 'codigoBarras' | 'codigoBarrasCaja'>(null);

  const porPieza = unidad === 'UND';
  const esLitros = unidad === 'L'; // solo productos viejos: los líquidos ahora se venden por botella
  const conEmpaque = tieneEmpaque && porPieza;

  function ponerCodigo(campo: string, valor: string) {
    const input = document.getElementById(campo) as HTMLInputElement | null;
    if (input) input.value = valor;
    setEscaneando(null);
  }

  return (
    <form ref={formulario} action={accion} key={estado.intento ?? 0} className="panel" noValidate>
      {estado.general && <p className="mensaje error" role="alert">{estado.general}</p>}
      <input type="hidden" name="id" value={v('id')} />

      <fieldset>
        <legend>Datos del producto</legend>
        <label htmlFor="nombre">Nombre</label>
        <input id="nombre" name="nombre" defaultValue={v('nombre')} maxLength={150} required {...marca('nombre')}
               placeholder="Ej.: Acetaminofén 500 mg, Aceite Premier 1 L, Arroz Diana" />
        {err('nombre') && <p className="error-campo">{err('nombre')}</p>}

        <div className="rejilla-2">
          <div>
            <label htmlFor="categoriaId">Categoría</label>
            <select id="categoriaId" name="categoriaId" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
              <option value="">Sin categoría</option>
              {categorias.map((c) => <option key={c.id} value={String(c.id)}>{c.nombre}</option>)}
              <option value="nueva">+ Nueva categoría…</option>
            </select>
            {categoria === 'nueva' && (
              <input name="categoriaNueva" defaultValue={v('categoriaNueva')} maxLength={60} {...marca('categoriaNueva')}
                     aria-label="Nombre de la nueva categoría"
                     placeholder="Ej.: Aseo, Comida, Droguería" style={{ marginTop: '.5rem' }} />
            )}
            {err('categoriaNueva') && <p className="error-campo">{err('categoriaNueva')}</p>}
          </div>
          <div>
            <label htmlFor="unidadMedida">Se mide en</label>
            <select id="unidadMedida" name="unidadMedida" value={unidad} onChange={(e) => setUnidad(e.target.value)}
                    {...marca('unidadMedida')}>
              <option value="UND">Unidades (piezas, botellas, frascos…)</option>
              <option value="KG">Kilos (a granel)</option>
              <option value="LB">Libras (a granel)</option>
              {inicial.unidadMedida === 'L' && <option value="L">Litros a granel (ya no se usa)</option>}
            </select>
            {esLitros
              ? <p className="ayuda">Los líquidos ahora se venden por botella: cámbialo a «Unidades» y pon el tamaño en el nombre.</p>
              : <p className="ayuda">Líquidos (aceite, gaseosa, jabón líquido): elige Unidades. Cada botella es una unidad.</p>}
            {err('unidadMedida') && <p className="error-campo">{err('unidadMedida')}</p>}
          </div>
        </div>

        <label htmlFor="codigoBarras">Código de barras {porPieza ? 'de la unidad' : ''} (opcional)</label>
        <div className="fila">
          <input id="codigoBarras" name="codigoBarras" defaultValue={v('codigoBarras')} maxLength={64} {...marca('codigoBarras')}
                 autoComplete="off" placeholder="Escanéalo o escríbelo" style={{ flex: 1 }} />
          <button type="button" className="secundario" onClick={() => setEscaneando('codigoBarras')}>Cámara</button>
        </div>
        {err('codigoBarras') && <p className="error-campo">{err('codigoBarras')}</p>}
        {escaneando === 'codigoBarras' && (
          <EscanerCodigo alLeer={(c) => ponerCodigo('codigoBarras', c)} alCerrar={() => setEscaneando(null)} />
        )}

        <label htmlFor="descripcion">Para qué sirve / notas (opcional)</label>
        <textarea id="descripcion" name="descripcion" defaultValue={v('descripcion')} rows={2} maxLength={2000} {...marca('descripcion')} />
        {err('descripcion') && <p className="error-campo">{err('descripcion')}</p>}

        <SelectorImagen actual={v('imagenUrl') || null} error={err('imagen')} perdida={v('imagenPerdida') === '1'} />
      </fieldset>

      <fieldset>
        <legend>¿Cómo se vende?</legend>

        <label className="check">
          <input type="checkbox" name="vendePorUnidad" checked={vendeSuelto} {...marca('vendePorUnidad')}
                 onChange={(e) => setVendeSuelto(e.target.checked)} />
          {porPieza ? 'Se vende por unidad (una pasta, una botella, un jabón…)' : `Se vende por ${esLitros ? 'litro' : unidad.toLowerCase()}`}
        </label>
        {err('vendePorUnidad') && <p className="error-campo">{err('vendePorUnidad')}</p>}
        {vendeSuelto && (
          <>
            <label htmlFor="precioUnidad">Precio por {porPieza ? 'unidad' : esLitros ? 'litro' : unidad.toLowerCase()}</label>
            <input id="precioUnidad" name="precioUnidad" inputMode="decimal" defaultValue={v('precioUnidad')} placeholder="Ej.: 1800"
                   {...marca('precioUnidad')} />
            {err('precioUnidad') && <p className="error-campo">{err('precioUnidad')}</p>}
          </>
        )}

        {porPieza && (
          <label className="check">
            <input type="checkbox" name="tieneEmpaque" checked={tieneEmpaque}
                   onChange={(e) => setTieneEmpaque(e.target.checked)} />
            También se vende el empaque completo (caja, sobre, paquete…)
          </label>
        )}
        {conEmpaque && (
          <div className="rejilla-2">
            <div>
              <label htmlFor="nombreEmpaque">Nombre del empaque</label>
              <input id="nombreEmpaque" name="nombreEmpaque" list="empaques" value={empaque} {...marca('nombreEmpaque')}
                     onChange={(e) => setEmpaque(e.target.value)} maxLength={30} />
              <datalist id="empaques">
                <option value="caja" /><option value="sobre" /><option value="paquete" />
                <option value="blíster" /><option value="bolsa" /><option value="paca" />
              </datalist>
            </div>
            <div>
              <label htmlFor="unidadesPorCaja">Unidades por {empaque || 'empaque'}</label>
              <input id="unidadesPorCaja" name="unidadesPorCaja" inputMode="numeric" defaultValue={v('unidadesPorCaja')} placeholder="Ej.: 10"
                     {...marca('unidadesPorCaja')} />
              {err('unidadesPorCaja') && <p className="error-campo">{err('unidadesPorCaja')}</p>}
            </div>
            <div>
              <label htmlFor="precioCaja">Precio del {empaque || 'empaque'} completo</label>
              <input id="precioCaja" name="precioCaja" inputMode="decimal" defaultValue={v('precioCaja')} placeholder="Ej.: 16000"
                     {...marca('precioCaja')} />
              {err('precioCaja') && <p className="error-campo">{err('precioCaja')}</p>}
            </div>
            <div>
              <label htmlFor="codigoBarrasCaja">Código de barras del {empaque || 'empaque'} (opcional)</label>
              <div className="fila">
                <input id="codigoBarrasCaja" name="codigoBarrasCaja" defaultValue={v('codigoBarrasCaja')} maxLength={64} {...marca('codigoBarrasCaja')}
                       autoComplete="off" style={{ flex: 1 }} />
                <button type="button" className="secundario" onClick={() => setEscaneando('codigoBarrasCaja')}>Cámara</button>
              </div>
              {err('codigoBarrasCaja') && <p className="error-campo">{err('codigoBarrasCaja')}</p>}
            </div>
            {escaneando === 'codigoBarrasCaja' && (
              <EscanerCodigo alLeer={(c) => ponerCodigo('codigoBarrasCaja', c)} alCerrar={() => setEscaneando(null)} />
            )}
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend>Costo e inventario</legend>
        <div className="rejilla-2">
          <div>
            <label htmlFor="costo">Lo que te cuesta (para calcular la ganancia)</label>
            <input id="costo" name="costo" inputMode="decimal" defaultValue={v('costo')} placeholder="0" {...marca('costo')} />
            {err('costo') && <p className="error-campo">{err('costo')}</p>}
          </div>
          <div>
            <label htmlFor="costoEs">Ese costo es por</label>
            <select id="costoEs" name="costoEs" defaultValue={conEmpaque ? v('costoEs') || 'unidad' : 'unidad'}>
              <option value="unidad">{porPieza ? 'Unidad' : esLitros ? 'Litro' : unidad === 'KG' ? 'Kilo' : 'Libra'}</option>
              {conEmpaque && <option value="empaque">{empaque || 'Empaque'} completo</option>}
            </select>
          </div>
        </div>

        {conEmpaque ? (
          <div className="rejilla-2">
            <div>
              <label htmlFor="stockCajas">{empaque ? `${empaque[0].toUpperCase()}${empaque.slice(1)}s` : 'Empaques'} cerrados en bodega</label>
              <input id="stockCajas" name="stockCajas" inputMode="numeric" defaultValue={v('stockCajas')} placeholder="0" {...marca('stockCajas')} />
              {err('stockCajas') && <p className="error-campo">{err('stockCajas')}</p>}
            </div>
            <div>
              <label htmlFor="stockSueltas">Unidades sueltas</label>
              <input id="stockSueltas" name="stockSueltas" inputMode="numeric" defaultValue={v('stockSueltas')} placeholder="0" {...marca('stockSueltas')} />
              {err('stockSueltas') && <p className="error-campo">{err('stockSueltas')}</p>}
            </div>
          </div>
        ) : (
          <>
            <label htmlFor="stock">Cantidad disponible {porPieza ? '(unidades)' : `(${unidad.toLowerCase()})`}</label>
            <input id="stock" name="stock" inputMode={porPieza ? 'numeric' : 'decimal'} defaultValue={v('stock')} placeholder="0"
                   {...marca('stock')} />
            {err('stock') && <p className="error-campo">{err('stock')}</p>}
          </>
        )}

        <label htmlFor="umbral">Avisarme cuando queden (en {porPieza ? 'unidades' : unidad.toLowerCase()})</label>
        <input id="umbral" name="umbral" inputMode={porPieza ? 'numeric' : 'decimal'} defaultValue={v('umbral')} placeholder="5"
               {...marca('umbral')} />
        <p className="ayuda">
          No puede ser mayor que lo que hay ahora{conEmpaque ? ' (cuenta las unidades, sumando las de los empaques)' : ''}.
          Si lo dejas vacío, se usa 5, o lo que haya si hay menos.
        </p>
        {err('umbral') && <p className="error-campo">{err('umbral')}</p>}
      </fieldset>

      <div className="acciones-form">
        <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar producto'}</button>
        <Link href="/productos" className="boton secundario">Cancelar</Link>
      </div>
    </form>
  );
}
