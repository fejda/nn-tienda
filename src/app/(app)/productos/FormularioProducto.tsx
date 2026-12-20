'use client';

import { useCodigoRepetido } from '@/components/useCodigoRepetido';
import { useActionState, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { guardarProducto, type EstadoProducto } from './acciones';
import { EscanerCodigo } from '@/components/EscanerCodigo';
import { SelectorImagen } from '@/components/SelectorImagen';
import { BuscadorCatalogo } from '@/components/BuscadorCatalogo';
import type { SugerenciaCatalogo } from '@/lib/catalogo';
import { aNumero } from './campos';
import { leerMargen, margenDe, pesosParaCampo, precioConGanancia, textoMargen } from '@/lib/ganancia';

type Props = {
  inicial: Record<string, string>; // valores iniciales (vacío si es nuevo)
  categorias: { id: number; nombre: string; margen?: number | null }[];
};

export function FormularioProducto({ inicial, categorias }: Props) {
  const [estado, accion, guardando] = useActionState<EstadoProducto, FormData>(guardarProducto, {});
  // Lo que llenó el catálogo (vale solo mientras no se haya vuelto a enviar el formulario)
  const [relleno, setRelleno] = useState<{ intento: number; version: number; valores: Record<string, string> } | null>(null);
  const llenado = relleno && relleno.intento === (estado.intento ?? 0) ? relleno.valores : null;
  // Si hubo errores, se muestra lo que la persona escribió; si no, los valores iniciales
  const v = (campo: string) => llenado?.[campo] ?? estado.valores?.[campo] ?? inicial[campo] ?? '';
  const marcado = (campo: string) =>
    llenado ? llenado[campo] === 'on' : estado.valores ? estado.valores[campo] === 'on' : inicial[campo] === 'on';
  // Código de barras repetido: se avisa mientras se escribe o escanea, sin esperar a guardar
  const [codigos, setCodigos] = useState({ codigoBarras: v('codigoBarras'), codigoBarrasCaja: v('codigoBarrasCaja') });
  const idActual = inicial.id ? Number(inicial.id) : null;
  const repetidoUnidad = useCodigoRepetido(codigos.codigoBarras, idActual);
  const repetidoCaja = useCodigoRepetido(codigos.codigoBarrasCaja, idActual);
  const vivo: Record<string, string | null> = { codigoBarras: repetidoUnidad, codigoBarrasCaja: repetidoCaja };
  const err = (campo: string) => vivo[campo] ?? estado.errores?.[campo];
  // Marca el campo con error (para lectores de pantalla y para llevar el cursor al primero)
  const marca = (campo: string) => (err(campo) ? { 'aria-invalid': true as const } : {});
  const formulario = useRef<HTMLFormElement>(null);

  // Si hubo errores, lleva la pantalla y el cursor al primer campo con problema
  useEffect(() => {
    if (!estado.errores) return;
    const primero = formulario.current?.querySelector<HTMLElement>(
      '#codigoBarras[aria-invalid="true"], #codigoBarrasCaja[aria-invalid="true"]',
    ) ?? formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (primero) {
      primero.closest('details')?.setAttribute('open', '');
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
  // Producto nuevo que llega con un código (por ejemplo, escaneado en la venta): se busca en el catálogo
  const [codigoEscaneado, setCodigoEscaneado] = useState<string | undefined>(!inicial.id && inicial.codigoBarras ? inicial.codigoBarras : undefined);
  const [verDrogueria, setVerDrogueria] = useState(
    !!(v('laboratorio') || marcado('requiereFormula')),
  );
  const esNuevo = !inicial.id;

  /** Llena el formulario con lo elegido en el catálogo, sin borrar lo que ya se había escrito. */
  function usarCatalogo(s: SugerenciaCatalogo) {
    const form = formulario.current;
    if (!form) return;
    const actuales: Record<string, string> = {};
    for (const [k, valor] of new FormData(form).entries()) if (typeof valor === 'string') actuales[k] = valor;
    // Las casillas sin marcar no vienen en el FormData
    for (const k of ['vendePorUnidad', 'tieneEmpaque', 'requiereFormula']) actuales[k] = actuales[k] === 'on' ? 'on' : '';
    const n: Record<string, string> = { ...actuales, nombre: s.nombre };
    if (s.codigoBarras) n.codigoBarras = s.codigoBarras;
    if (s.laboratorio) n.laboratorio = s.laboratorio;
    if (s.registroSanitario) n.registroSanitario = s.registroSanitario;
    if (s.principioActivo) n.principioActivo = s.principioActivo;
    if (s.formaFarmaceutica) n.formaFarmaceutica = s.formaFarmaceutica;
    if (s.cum) n.cum = s.cum;
    if (s.presentacion && !actuales.descripcion) n.descripcion = s.presentacion.slice(0, 2000);
    if (s.imagenUrl && !inicial.imagenUrl) n.imagenCatalogo = s.imagenUrl;
    n.unidadMedida = 'UND';
    if (s.unidadesPorEmpaque && s.nombreEmpaque) {
      n.tieneEmpaque = 'on';
      n.nombreEmpaque = s.nombreEmpaque;
      n.unidadesPorCaja = String(s.unidadesPorEmpaque);
      setTieneEmpaque(true);
      setEmpaque(s.nombreEmpaque);
    }
    // Categoría: la que ya existe con ese nombre, o una nueva
    if (s.categoria && !actuales.categoriaId) {
      const existe = categorias.find((c) => c.nombre.toLowerCase() === s.categoria!.toLowerCase());
      n.categoriaId = existe ? String(existe.id) : 'nueva';
      if (!existe) n.categoriaNueva = s.categoria;
      setCategoria(n.categoriaId);
    }
    setUnidad('UND');
    if (s.fuente === 'INVIMA') setVerDrogueria(true);
    setCodigos({ codigoBarras: n.codigoBarras ?? '', codigoBarrasCaja: n.codigoBarrasCaja ?? '' });
    setRelleno((r) => ({ intento: estado.intento ?? 0, version: (r?.version ?? 0) + 1, valores: n }));
  }
  const porPieza = unidad === 'UND';
  const esLitros = unidad === 'L'; // solo productos viejos: los líquidos ahora se venden por botella
  const conEmpaque = tieneEmpaque && porPieza;

  // ---- Costo + % de ganancia <-> precio de venta (los campos no son controlados: se leen del formulario) ----
  const campo = (nombre: string) => formulario.current?.elements.namedItem(nombre) as HTMLInputElement | null;
  /** Costo de una unidad en centavos, o NaN si no se puede calcular. */
  function costoPorUnidad(): number {
    const costo = aNumero(campo('costo')?.value ?? '');
    if (!Number.isFinite(costo) || costo <= 0) return NaN;
    if (campo('costoEs')?.value === 'empaque') {
      const u = aNumero(campo('unidadesPorCaja')?.value ?? '');
      return Number.isInteger(u) && u >= 2 ? (costo * 100) / u : NaN;
    }
    return costo * 100;
  }
  const unidadesEmpaque = () => { const u = aNumero(campo('unidadesPorCaja')?.value ?? ''); return Number.isInteger(u) && u >= 2 ? u : NaN; };
  /**
   * Costo + % -> precio. Con 0 % (sin ganancia definida) cambiar el costo no reescribe el precio:
   * se recalcula el % según el precio escrito. Solo si se escribe el % a mano se cambia el precio.
   */
  function recalcularPrecios(desdeGanancia = false) {
    const m = leerMargen(campo('margen')?.value ?? '');
    const cu = costoPorUnidad();
    if (m === null || Number.isNaN(m) || !Number.isFinite(cu)) return;
    if (m === 0 && !desdeGanancia) {
      ajustarMargen(aNumero(campo('precioUnidad')?.value ?? '') > 0 ? 'unidad' : 'empaque');
      return;
    }
    const pu = campo('precioUnidad');
    if (pu) pu.value = pesosParaCampo(precioConGanancia(Math.round(cu), m));
    const pc = campo('precioCaja');
    const u = unidadesEmpaque();
    if (pc && Number.isFinite(u)) pc.value = pesosParaCampo(precioConGanancia(Math.round(cu * u), m));
  }
  function ajustarMargen(cual: 'unidad' | 'empaque') {
    const cu = costoPorUnidad();
    const precio = aNumero(campo(cual === 'unidad' ? 'precioUnidad' : 'precioCaja')?.value ?? '');
    const base = cual === 'unidad' ? cu : cu * unidadesEmpaque();
    const m = Number.isFinite(base) && Number.isFinite(precio) ? margenDe(base, precio * 100) : null;
    const campoMargen = campo('margen');
    if (campoMargen && m !== null) campoMargen.value = textoMargen(Math.max(0, m));
  }

  /** Al elegir categoría: si el producto no tiene % de ganancia propio, se usa el de la categoría. */
  function elegirCategoria(id: string) {
    setCategoria(id);
    const c = categorias.find((x) => String(x.id) === id);
    const campoMargen = campo('margen');
    if (c?.margen != null && campoMargen && campoMargen.value.trim() === '') {
      campoMargen.value = textoMargen(c.margen);
      recalcularPrecios();
    }
  }

  /** Precio de una unidad suelta sacado del precio del empaque (redondeado hacia arriba a $50). */
  function unidadDesdeEmpaque() {
    const pc = aNumero(campo('precioCaja')?.value ?? '');
    const u = unidadesEmpaque();
    const pu = campo('precioUnidad');
    if (!pu || !Number.isFinite(pc) || pc <= 0 || !Number.isFinite(u)) return;
    pu.value = pesosParaCampo(Math.ceil((pc * 100) / u / 5000) * 5000);
    ajustarMargen('unidad');
  }

  function ponerCodigo(campo: string, valor: string) {
    const input = document.getElementById(campo) as HTMLInputElement | null;
    if (input) input.value = valor;
    setCodigos((c) => ({ ...c, [campo]: valor }));
    setEscaneando(null);
    // Producto nuevo sin nombre: se busca ese código en el catálogo
    const nombre = document.getElementById('nombre') as HTMLInputElement | null;
    if (esNuevo && campo === 'codigoBarras' && nombre && !nombre.value.trim()) setCodigoEscaneado(valor);
  }

  /** Una sección plegada se abre sola si alguno de sus campos tiene error. */
  const conError = (...campos: string[]) => campos.some((c) => !!err(c));
  const nombreUnidad = porPieza ? 'unidad' : esLitros ? 'litro' : unidad === 'KG' ? 'kilo' : 'libra';
  const Empaque = empaque ? `${empaque[0].toUpperCase()}${empaque.slice(1)}` : 'Empaque';

  return (
    <form ref={formulario} action={accion} key={`${estado.intento ?? 0}-${llenado ? relleno!.version : 0}`} className="panel formulario-producto" noValidate>
      {estado.general && <p className="mensaje error" role="alert">{estado.general}</p>}
      {!estado.general && (repetidoUnidad || repetidoCaja) && (
        <p className="mensaje error" role="alert">{repetidoUnidad ?? repetidoCaja}</p>
      )}
      <input type="hidden" name="id" value={v('id')} />
      <input type="hidden" name="imagenCatalogo" value={v('imagenCatalogo')} />
      {/* Ya no se muestran (no hacen falta), pero se guardan como estaban para no perder datos */}
      {['sku', 'registroSanitario', 'principioActivo', 'formaFarmaceutica', 'cum'].map((c) => (
        <input key={c} type="hidden" name={c} value={v(c)} />
      ))}

      {esNuevo && <BuscadorCatalogo alElegir={usarCatalogo} codigoInicial={codigoEscaneado} />}
      {llenado && (
        <p className="mensaje ok" role="status">
          Llené los datos con el catálogo. Revisa el nombre y escribe el precio y la cantidad que tienes.
        </p>
      )}

      {/* ---------- Lo básico: siempre a la vista ---------- */}
      <div className="producto-basico">
        <label htmlFor="nombre">Nombre</label>
        <input id="nombre" name="nombre" defaultValue={v('nombre')} maxLength={150} required {...marca('nombre')}
               placeholder="Ej.: Acetaminofén 500 mg, Aceite Premier 1 L" />
        {err('nombre') && <p className="error-campo">{err('nombre')}</p>}

        <label htmlFor="codigoBarras">Código de barras {conEmpaque ? 'de la unidad ' : ''}(opcional)</label>
        <div className="fila">
          <input id="codigoBarras" name="codigoBarras" defaultValue={v('codigoBarras')} maxLength={64} {...marca('codigoBarras')}
                 onChange={(e) => setCodigos((c) => ({ ...c, codigoBarras: e.target.value }))}
                 autoComplete="off" placeholder="Escanéalo o escríbelo" style={{ flex: 1 }} />
          <button type="button" className="secundario" onClick={() => setEscaneando('codigoBarras')}>Cámara</button>
        </div>
        {err('codigoBarras') && <p className="error-campo">{err('codigoBarras')}</p>}
        {escaneando === 'codigoBarras' && (
          <EscanerCodigo alLeer={(c) => ponerCodigo('codigoBarras', c)} alCerrar={() => setEscaneando(null)} />
        )}

        <div className="rejilla-2">
          {vendeSuelto && (
            <div>
              <label htmlFor="precioUnidad">Precio de venta{conEmpaque || !porPieza ? ` por ${nombreUnidad}` : ''}</label>
              <input id="precioUnidad" name="precioUnidad" inputMode="decimal" defaultValue={v('precioUnidad')} placeholder="Ej.: 1800"
                     onChange={() => ajustarMargen('unidad')} {...marca('precioUnidad')} />
              {err('precioUnidad') && <p className="error-campo">{err('precioUnidad')}</p>}
              {conEmpaque && (
                <button type="button" className="enlace" style={{ marginTop: '.35rem' }} onClick={unidadDesdeEmpaque}>
                  Calcular desde el precio del {empaque || 'empaque'}
                </button>
              )}
            </div>
          )}
          {conEmpaque && (
            <div>
              <label htmlFor="precioCaja">Precio del {empaque || 'empaque'} completo</label>
              <input id="precioCaja" name="precioCaja" inputMode="decimal" defaultValue={v('precioCaja')} placeholder="Ej.: 16000"
                     onChange={() => ajustarMargen('empaque')} {...marca('precioCaja')} />
              {err('precioCaja') && <p className="error-campo">{err('precioCaja')}</p>}
            </div>
          )}
          {conEmpaque ? (
            <>
              <div>
                <label htmlFor="stockCajas">{Empaque}s cerrados</label>
                <input id="stockCajas" name="stockCajas" inputMode="numeric" defaultValue={v('stockCajas')} placeholder="0" {...marca('stockCajas')} />
                {err('stockCajas') && <p className="error-campo">{err('stockCajas')}</p>}
              </div>
              <div>
                <label htmlFor="stockSueltas">Unidades sueltas</label>
                <input id="stockSueltas" name="stockSueltas" inputMode="numeric" defaultValue={v('stockSueltas')} placeholder="0" {...marca('stockSueltas')} />
                {err('stockSueltas') && <p className="error-campo">{err('stockSueltas')}</p>}
              </div>
            </>
          ) : (
            <div>
              <label htmlFor="stock">Cantidad que tienes{porPieza ? '' : ` (${unidad.toLowerCase()})`}</label>
              <input id="stock" name="stock" inputMode={porPieza ? 'numeric' : 'decimal'} defaultValue={v('stock')} placeholder="0"
                     {...marca('stock')} />
              {err('stock') && <p className="error-campo">{err('stock')}</p>}
            </div>
          )}
        </div>

        {esNuevo && (
          <div>
            <label htmlFor="vencimiento">Fecha de vencimiento (opcional)</label>
            <input id="vencimiento" name="vencimiento" type="date" defaultValue={v('vencimiento')} min="2000-01-01" max="2100-12-31"
                   style={{ maxWidth: '14rem' }} {...marca('vencimiento')} />
            <p className="ayuda">Se guarda para la cantidad que tienes. Si después llega mercancía con otra fecha, la pones en «Entró mercancía».</p>
            {err('vencimiento') && <p className="error-campo">{err('vencimiento')}</p>}
          </div>
        )}

        <SelectorImagen actual={v('imagenUrl') || v('imagenCatalogo') || null} error={err('imagen')} perdida={v('imagenPerdida') === '1'} />
        {v('imagenCatalogo') && !v('imagenUrl') && <p className="ayuda">Se guardará la foto del catálogo, salvo que elijas otra.</p>}
      </div>

      {/* ---------- Lo demás: plegado, se abre si se necesita ---------- */}
      <p className="ayuda plegables-ayuda">Opcional. Ábrelo solo si lo necesitas.</p>

      <details className="plegable" open={tieneEmpaque || !vendeSuelto || conError('vendePorUnidad', 'nombreEmpaque', 'unidadesPorCaja', 'codigoBarrasCaja')}>
        <summary>
          <span>Caja, sobre o paquete</span>
          <small>{conEmpaque ? `Se vende por ${empaque || 'empaque'}${vendeSuelto ? ' y suelto' : ''}` : 'Solo por unidad'}</small>
        </summary>
        <label className="check">
          <input type="checkbox" name="vendePorUnidad" checked={vendeSuelto} {...marca('vendePorUnidad')}
                 onChange={(e) => setVendeSuelto(e.target.checked)} />
          {porPieza ? 'Se vende por unidad (una pasta, una botella, un jabón…)' : `Se vende por ${nombreUnidad}`}
        </label>
        {err('vendePorUnidad') && <p className="error-campo">{err('vendePorUnidad')}</p>}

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
              {err('nombreEmpaque') && <p className="error-campo">{err('nombreEmpaque')}</p>}
            </div>
            <div>
              <label htmlFor="unidadesPorCaja">Unidades por {empaque || 'empaque'}</label>
              <input id="unidadesPorCaja" name="unidadesPorCaja" inputMode="numeric" defaultValue={v('unidadesPorCaja')} placeholder="Ej.: 10"
                     onChange={() => recalcularPrecios()} {...marca('unidadesPorCaja')} />
              {err('unidadesPorCaja') && <p className="error-campo">{err('unidadesPorCaja')}</p>}
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="codigoBarrasCaja">Código de barras del {empaque || 'empaque'} (opcional)</label>
              <div className="fila">
                <input id="codigoBarrasCaja" name="codigoBarrasCaja" defaultValue={v('codigoBarrasCaja')} maxLength={64} {...marca('codigoBarrasCaja')}
                       onChange={(e) => setCodigos((c) => ({ ...c, codigoBarrasCaja: e.target.value }))}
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
      </details>

      <details className="plegable" open={(!esNuevo && !!v('costo')) || conError('costo', 'margen')}>
        <summary>
          <span>Costo y % de ganancia</span>
          <small>El precio se calcula solo</small>
        </summary>
        <div className="rejilla-3">
          <div>
            <label htmlFor="costo">Lo que te cuesta</label>
            <input id="costo" name="costo" inputMode="decimal" defaultValue={v('costo')} placeholder="0"
                   onChange={() => recalcularPrecios()} {...marca('costo')} />
            {err('costo') && <p className="error-campo">{err('costo')}</p>}
          </div>
          <div>
            <label htmlFor="costoEs">Ese costo es por</label>
            <select id="costoEs" name="costoEs" defaultValue={conEmpaque ? v('costoEs') || 'unidad' : 'unidad'} onChange={() => recalcularPrecios()}>
              <option value="unidad">{nombreUnidad[0].toUpperCase() + nombreUnidad.slice(1)}</option>
              {conEmpaque && <option value="empaque">{Empaque} completo</option>}
            </select>
          </div>
          <div>
            <label htmlFor="margen">Ganancia (%)</label>
            <input id="margen" name="margen" inputMode="decimal" defaultValue={v('margen')} placeholder="Ej.: 30"
                   onChange={() => recalcularPrecios(true)} {...marca('margen')} />
            {err('margen') && <p className="error-campo">{err('margen')}</p>}
          </div>
        </div>
        <p className="ayuda">
          Con el costo y el % se llena el precio de venta (redondeado a $50). Si cambias el precio a mano, el % se ajusta.
        </p>
      </details>

      <details className="plegable" open={conError('categoriaNueva', 'sku', 'unidadMedida', 'umbral', 'descripcion') || esLitros}>
        <summary>
          <span>Categoría y aviso de pocas unidades</span>
          <small>{categorias.find((c) => String(c.id) === categoria)?.nombre ?? (categoria === 'nueva' ? 'Categoría nueva' : 'Sin categoría')}</small>
        </summary>
        <div className="rejilla-2">
          <div>
            <label htmlFor="categoriaId">Categoría</label>
            <select id="categoriaId" name="categoriaId" value={categoria} onChange={(e) => elegirCategoria(e.target.value)}>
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
            <label htmlFor="unidadMedida">Se vende por</label>
            <select id="unidadMedida" name="unidadMedida" value={unidad} onChange={(e) => setUnidad(e.target.value)}
                    {...marca('unidadMedida')}>
              <option value="UND">Unidades (piezas, botellas, frascos…)</option>
              <option value="KG">Kilos (a granel)</option>
              <option value="LB">Libras (a granel)</option>
              {inicial.unidadMedida === 'L' && <option value="L">Litros a granel (ya no se usa)</option>}
            </select>
            {esLitros && <p className="ayuda">Los líquidos ahora se venden por botella: cámbialo a «Unidades».</p>}
            {err('unidadMedida') && <p className="error-campo">{err('unidadMedida')}</p>}
          </div>
          <div>
            <label htmlFor="umbral">Avisarme cuando queden</label>
            <input id="umbral" name="umbral" inputMode={porPieza ? 'numeric' : 'decimal'} defaultValue={v('umbral')} placeholder="5"
                   {...marca('umbral')} />
            {err('umbral') && <p className="error-campo">{err('umbral')}</p>}
          </div>
        </div>
        <p className="ayuda">El aviso debe ser menor que la cantidad que tienes. Si lo dejas vacío, se usa 5 (o uno menos de lo que hay, si tienes 5 o menos).</p>
        <label htmlFor="descripcion">Para qué sirve / notas</label>
        <textarea id="descripcion" name="descripcion" defaultValue={v('descripcion')} rows={2} maxLength={2000} {...marca('descripcion')} />
        {err('descripcion') && <p className="error-campo">{err('descripcion')}</p>}
      </details>

      <details className="plegable" open={verDrogueria || conError('laboratorio')}>
        <summary>
          <span>Laboratorio y fórmula médica</span>
          <small>Para droguería</small>
        </summary>
        <label htmlFor="laboratorio">Laboratorio o marca</label>
        <input id="laboratorio" name="laboratorio" defaultValue={v('laboratorio')} maxLength={150} {...marca('laboratorio')} />
        {err('laboratorio') && <p className="error-campo">{err('laboratorio')}</p>}
        <label className="check">
          <input type="checkbox" name="requiereFormula" defaultChecked={marcado('requiereFormula')} />
          Se vende solo con fórmula médica (aparece un aviso al venderlo)
        </label>
      </details>

      <div className="acciones-form">
        <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar producto'}</button>
        <Link href="/productos" className="boton secundario">Cancelar</Link>
      </div>
    </form>
  );
}
