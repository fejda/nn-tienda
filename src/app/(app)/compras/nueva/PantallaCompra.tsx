'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { buscarProductoCompra, guardarCompra, leerFacturaSubida, prepararRevision } from '../acciones';
import type { ProductoCompra, RenglonCompra, RenglonRevision } from '../tipos';
import type { FacturaLeida, FilaFactura, OrigenFactura } from '@/lib/facturas/tipos';
import { filasDesdeTabla, NOMBRE_CAMPO, type CampoTabla, type Celda, type Mapeo } from '@/lib/facturas/tabla';
import { analizarTextoFactura } from '@/lib/facturas/texto';
import { leerNumeroFlexible } from '@/lib/facturas/numeros';
import { precioSugerido } from '@/lib/facturas/coincidencias';
import { nombreBonito } from '@/lib/nombres';
import { pesos, plural, stockLegible } from '@/lib/numeros';
import { leerTextoDeFotos } from './leerFoto';

type Props = { margen: number; categorias: { id: number; nombre: string }[] };

/** Un renglón tal como se edita en pantalla (los números se guardan como texto mientras se escriben). */
type Renglon = {
  clave: number;
  incluir: boolean;
  descripcion: string;
  accion: 'sumar' | 'crear';
  producto: ProductoCompra | null;
  opciones: ProductoCompra[];
  enEmpaques: boolean;
  cantidad: string;
  costo: string;
  actualizarCosto: boolean;
  lote: string;
  vencimiento: string;
  nuevo: {
    nombre: string; codigo: string; vendePorUnidad: boolean; precioUnidad: string;
    tieneEmpaque: boolean; unidades: string; nombreEmpaque: string; precioEmpaque: string; categoriaId: string;
  };
};

type Paso =
  | { tipo: 'elegir' }
  | { tipo: 'leyendo'; mensaje: string; porcentaje: number | null }
  | { tipo: 'mapeo'; tabla: Celda[][]; mapeo: Mapeo; hoja: string | null }
  | { tipo: 'revision' };

const numero = (t: string) => (t.trim() === '' ? NaN : leerNumeroFlexible(t) ?? NaN);
const aCentavosTxt = (t: string) => { const n = numero(t); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN; };
const aMilesimasTxt = (t: string) => { const n = numero(t); return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : NaN; };
const sinDecimales = (n: number | null) => (n === null || !Number.isFinite(n) ? '' : String(Math.round(n * 100) / 100).replace('.', ','));

let siguienteClave = 1;

export function PantallaCompra({ margen, categorias }: Props) {
  const router = useRouter();
  const [paso, setPaso] = useState<Paso>({ tipo: 'elegir' });
  const [error, setError] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [origen, setOrigen] = useState<OrigenFactura>('MANUAL');
  const [proveedor, setProveedor] = useState('');
  const [numeroFactura, setNumeroFactura] = useState('');
  const [fecha, setFecha] = useState('');
  const [totalFactura, setTotalFactura] = useState<number | null>(null);
  const [textoLeido, setTextoLeido] = useState<string | null>(null);
  const [renglones, setRenglones] = useState<Renglon[]>([]);
  const [errorRenglon, setErrorRenglon] = useState<number | null>(null);
  const [guardando, iniciar] = useTransition();
  const inputFoto = useRef<HTMLInputElement>(null);
  const inputArchivo = useRef<HTMLInputElement>(null);

  function nuevoRenglon(r: Partial<RenglonRevision> & { fila: FilaFactura }): Renglon {
    const f = r.fila;
    const producto = r.producto ?? null;
    const enEmpaques = !!(r.porEmpaque && producto?.unidadesPorCaja);
    const costoPesos = f.costoUnitario ?? (f.total !== null && f.cantidad ? f.total / f.cantidad : null);
    const sugerido = costoPesos ? precioSugerido(Math.round(costoPesos * 100), margen) / 100 : null;
    return {
      clave: siguienteClave++,
      incluir: true,
      descripcion: f.descripcion,
      accion: producto ? 'sumar' : 'crear',
      producto,
      opciones: r.opciones ?? [],
      enEmpaques,
      cantidad: f.cantidad ? sinDecimales(f.cantidad) : '',
      costo: sinDecimales(costoPesos),
      actualizarCosto: true,
      lote: f.lote ?? '',
      vencimiento: f.vencimiento ?? '',
      nuevo: {
        nombre: f.descripcion ? nombreBonito(f.descripcion).slice(0, 150) : '',
        codigo: f.codigo && /^[A-Za-z0-9._-]+$/.test(f.codigo) ? f.codigo : '',
        vendePorUnidad: true,
        precioUnidad: sinDecimales(sugerido),
        tieneEmpaque: false,
        unidades: '',
        nombreEmpaque: 'caja',
        precioEmpaque: '',
        categoriaId: '',
      },
    };
  }

  async function aRevision(factura: Pick<FacturaLeida, 'filas'> & Partial<FacturaLeida>, desde: OrigenFactura) {
    setOrigen(desde);
    if (factura.proveedor) setProveedor(factura.proveedor.slice(0, 150));
    if (factura.numero) setNumeroFactura(factura.numero.slice(0, 60));
    if (factura.fecha) setFecha(factura.fecha);
    setTotalFactura(factura.total ?? null);
    setAvisos(factura.avisos ?? []);
    setPaso({ tipo: 'leyendo', mensaje: 'Buscando los productos en tu inventario…', porcentaje: null });
    const revision = factura.filas.length ? await prepararRevision(factura.filas) : [];
    setRenglones(revision.map((r) => nuevoRenglon(r)));
    if (revision.length === 0) setRenglones([nuevoRenglon({ fila: filaVacia() })]);
    setPaso({ tipo: 'revision' });
  }

  async function alElegirFotos(archivos: FileList | null) {
    const fotos = [...(archivos ?? [])].filter((f) => f.type.startsWith('image/')).slice(0, 6);
    if (inputFoto.current) inputFoto.current.value = '';
    if (fotos.length === 0) return;
    setError(null);
    try {
      const texto = await leerTextoDeFotos(fotos, (mensaje, p) => setPaso({ tipo: 'leyendo', mensaje, porcentaje: p }));
      setTextoLeido(texto);
      const factura = analizarTextoFactura(texto);
      await aRevision(factura, 'FOTO');
    } catch (e) {
      console.error(e);
      setPaso({ tipo: 'elegir' });
      setError('No pude leer la foto en este celular o computador. Prueba con otra foto, sube el PDF o Excel de la factura, o escribe los productos a mano.');
    }
  }

  async function alElegirArchivo(archivos: FileList | null) {
    const archivo = archivos?.[0];
    if (inputArchivo.current) inputArchivo.current.value = '';
    if (!archivo) return;
    setError(null);
    if (archivo.size > 4 * 1024 * 1024) { setError(`"${archivo.name}" pesa más de 4 MB. Si es un PDF escaneado, tómale una foto a la factura.`); return; }
    if (archivo.type.startsWith('image/')) { await alElegirFotos(archivos); return; }
    setPaso({ tipo: 'leyendo', mensaje: `Leyendo "${archivo.name}"…`, porcentaje: null });
    const form = new FormData();
    form.set('archivo', archivo);
    try {
      const r = await leerFacturaSubida(form);
      if (!r.ok) { setPaso({ tipo: 'elegir' }); setError(r.error); return; }
      setTextoLeido(null);
      if (r.tipo === 'tabla') { setOrigen('EXCEL'); setPaso({ tipo: 'mapeo', tabla: r.tabla, mapeo: r.mapeo, hoja: r.hoja }); return; }
      await aRevision(r.factura, r.origen);
    } catch {
      setPaso({ tipo: 'elegir' });
      setError('No se pudo subir el archivo. Revisa la conexión a internet e inténtalo otra vez.');
    }
  }

  function cambiar(clave: number, cambio: Partial<Renglon> | ((r: Renglon) => Partial<Renglon>)) {
    setRenglones((rs) => rs.map((r) => (r.clave === clave ? { ...r, ...(typeof cambio === 'function' ? cambio(r) : cambio) } : r)));
  }

  const incluidos = renglones.filter((r) => r.incluir);
  const total = useMemo(() => incluidos.reduce((s, r) => {
    const c = aCentavosTxt(r.costo); const q = numero(r.cantidad);
    return s + (Number.isFinite(c) && Number.isFinite(q) ? Math.round(c * q) : 0);
  }, 0), [incluidos]);

  function guardar() {
    setError(null);
    setErrorRenglon(null);
    const lista: RenglonCompra[] = [];
    for (const [i, r] of renglones.entries()) {
      if (!r.incluir) continue;
      const fallo = (m: string) => { setError(`Renglón ${i + 1} (${r.descripcion || 'sin nombre'}): ${m}`); setErrorRenglon(r.clave); return null; };
      const cantidad = aMilesimasTxt(r.cantidad);
      if (!Number.isFinite(cantidad)) return fallo('escribe cuántos llegaron (un número mayor que 0).');
      const costo = r.costo.trim() === '' ? 0 : aCentavosTxt(r.costo);
      if (!Number.isFinite(costo)) return fallo(`"${r.costo}" no es un costo válido. Escribe solo cifras.`);
      let nuevo: RenglonCompra['nuevo'] = null;
      if (r.accion === 'crear') {
        const n = r.nuevo;
        const precioUnidad = n.vendePorUnidad ? aCentavosTxt(n.precioUnidad) : 0;
        if (n.vendePorUnidad && !(precioUnidad > 0)) return fallo('escribe el precio de venta por unidad del producto nuevo.');
        let unidadesPorEmpaque: number | null = null;
        let precioEmpaque = 0;
        if (n.tieneEmpaque || r.enEmpaques) {
          const u = numero(n.unidades);
          if (!Number.isInteger(u) || u < 2) return fallo(`escribe cuántas unidades trae cada ${n.nombreEmpaque || 'empaque'} (2 o más).`);
          unidadesPorEmpaque = u;
          precioEmpaque = aCentavosTxt(n.precioEmpaque);
          if (!(precioEmpaque > 0)) return fallo(`escribe el precio de venta del ${n.nombreEmpaque || 'empaque'} completo.`);
        }
        if (!n.nombre.trim()) return fallo('escribe el nombre del producto nuevo.');
        nuevo = {
          nombre: n.nombre.trim(), codigoBarras: n.codigo.trim(), precioUnidad, vendePorUnidad: n.vendePorUnidad,
          unidadesPorEmpaque, nombreEmpaque: n.nombreEmpaque.trim() || 'caja', precioEmpaque,
          categoriaId: n.categoriaId ? Number(n.categoriaId) : null,
        };
      } else if (!r.producto) {
        return fallo('elige a qué producto del inventario corresponde, o márcalo como producto nuevo.');
      }
      lista.push({
        descripcion: r.descripcion.slice(0, 200), accion: r.accion, productoId: r.producto?.id ?? null,
        enEmpaques: r.enEmpaques, cantidad, costo, actualizarCosto: r.actualizarCosto,
        lote: r.lote.trim().slice(0, 60), vencimiento: r.vencimiento, nuevo,
      });
    }
    if (lista.length === 0) { setError('No hay productos marcados para guardar.'); return; }
    iniciar(async () => {
      const res = await guardarCompra({ proveedor, numeroFactura, fechaFactura: fecha, origen, renglones: lista });
      if (res.ok) { router.push(`/compras/${res.compraId}?nueva=1`); return; }
      setError(res.error);
      if (res.renglon !== undefined) setErrorRenglon(renglones.filter((r) => r.incluir)[res.renglon]?.clave ?? null);
    });
  }

  // ---------- Pantallas ----------

  if (paso.tipo === 'leyendo') {
    return (
      <div className="panel contenido-angosto" role="status" aria-live="polite">
        <p><strong>{paso.mensaje}</strong></p>
        {paso.porcentaje !== null
          ? <progress max={1} value={paso.porcentaje} style={{ width: '100%' }} />
          : <progress style={{ width: '100%' }} />}
        <p className="ayuda">No cierres esta pantalla.</p>
      </div>
    );
  }

  if (paso.tipo === 'elegir') {
    return (
      <div className="contenido-angosto">
        {error && <p className="mensaje error" role="alert">{error}</p>}
        <div className="opciones-compra">
          <button type="button" className="opcion-compra" onClick={() => inputFoto.current?.click()}>
            <strong>Foto de la factura</strong>
            <span>Tómala con la cámara o elígela de la galería. Puedes elegir varias páginas.</span>
          </button>
          <button type="button" className="opcion-compra" onClick={() => inputArchivo.current?.click()}>
            <strong>Archivo de la factura</strong>
            <span>PDF, Excel (.xlsx), CSV, o el XML / ZIP de la factura electrónica que manda el proveedor.</span>
          </button>
          <button type="button" className="opcion-compra" onClick={() => { setOrigen('MANUAL'); setRenglones([nuevoRenglon({ fila: filaVacia() })]); setPaso({ tipo: 'revision' }); }}>
            <strong>Escribir a mano</strong>
            <span>Para pocas cosas, o si no tienes la factura.</span>
          </button>
        </div>
        <input ref={inputFoto} type="file" accept="image/*" capture="environment" multiple hidden
               onChange={(e) => alElegirFotos(e.target.files)} />
        <input ref={inputArchivo} type="file" hidden
               accept=".pdf,.xlsx,.csv,.txt,.xml,.zip,application/pdf,text/csv,text/xml,application/xml,application/zip,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/*"
               onChange={(e) => alElegirArchivo(e.target.files)} />
        <p className="ayuda">
          El XML de la factura electrónica es lo más exacto. Las fotos se leen en este mismo equipo: revisa siempre lo leído antes de guardar.
          Nada se suma al inventario hasta que tocas «Guardar compra».
        </p>
      </div>
    );
  }

  if (paso.tipo === 'mapeo') {
    return <MapeoColumnas paso={paso} error={error} alCancelar={() => setPaso({ tipo: 'elegir' })}
                          alContinuar={(filas) => aRevision({ filas, avisos: [] }, 'EXCEL')} />;
  }

  // Revisión
  return (
    <div>
      <div className="panel">
        <h2>Datos de la factura</h2>
        <div className="rejilla-3">
          <div><label htmlFor="proveedor">Proveedor</label>
            <input id="proveedor" value={proveedor} onChange={(e) => setProveedor(e.target.value)} maxLength={150} /></div>
          <div><label htmlFor="numeroFactura">Número de factura</label>
            <input id="numeroFactura" value={numeroFactura} onChange={(e) => setNumeroFactura(e.target.value)} maxLength={60} /></div>
          <div><label htmlFor="fecha">Fecha de la factura</label>
            <input id="fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></div>
        </div>
        {avisos.map((a) => <p key={a} className="mensaje aviso">{a}</p>)}
        {origen === 'FOTO' && (
          <p className="mensaje aviso">Leí la foto en este equipo: revisa nombres, cantidades y costos antes de guardar.</p>
        )}
        {textoLeido && (
          <details><summary>Ver el texto que se leyó de la foto</summary><pre className="texto-leido">{textoLeido}</pre></details>
        )}
      </div>

      {renglones.map((r, i) => (
        <RenglonEditable key={r.clave} n={i + 1} r={r} categorias={categorias} margen={margen} conError={errorRenglon === r.clave}
                         cambiar={(c) => cambiar(r.clave, c)}
                         quitar={() => setRenglones((rs) => rs.filter((x) => x.clave !== r.clave))} />
      ))}

      <div className="panel">
        <button type="button" className="secundario" onClick={() => setRenglones((rs) => [...rs, nuevoRenglon({ fila: filaVacia() })])}>
          + Agregar otro producto
        </button>
        <div className="total-grande"><span>Total de la compra</span><span>{pesos(total)}</span></div>
        {totalFactura !== null && Math.abs(totalFactura * 100 - total) > 100 && (
          <p className="ayuda">La factura dice {pesos(Math.round(totalFactura * 100))} (puede incluir IVA, descuentos o fletes).</p>
        )}
        <p className="ayuda">
          {incluidos.length} {incluidos.length === 1 ? 'producto' : 'productos'}: {incluidos.filter((r) => r.accion === 'crear').length} nuevos,
          {' '}{incluidos.filter((r) => r.accion === 'sumar').length} ya existentes.
        </p>
        {error && <p className="mensaje error" role="alert">{error}</p>}
        <div className="acciones-form">
          <button type="button" className="grande" disabled={guardando} onClick={guardar}>
            {guardando ? 'Guardando…' : 'Guardar compra y sumar al inventario'}
          </button>
          <button type="button" className="secundario" onClick={() => { setRenglones([]); setPaso({ tipo: 'elegir' }); setError(null); }}>
            Empezar de nuevo
          </button>
        </div>
      </div>
    </div>
  );
}

function filaVacia(): FilaFactura {
  return { descripcion: '', codigo: null, cantidad: 0, costoUnitario: null, total: null, lote: null, vencimiento: null };
}

// ---------- Un renglón de la compra ----------

function RenglonEditable({ n, r, cambiar, quitar, categorias, margen, conError }: {
  n: number; r: Renglon; cambiar: (c: Partial<Renglon> | ((r: Renglon) => Partial<Renglon>)) => void; quitar: () => void;
  categorias: { id: number; nombre: string }[]; margen: number; conError: boolean;
}) {
  const [buscar, setBuscar] = useState(false);
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<ProductoCompra[]>([]);
  const [buscando, iniciar] = useTransition();
  const p = r.producto;
  const empaque = r.accion === 'crear' ? (r.nuevo.tieneEmpaque || r.enEmpaques ? r.nuevo.nombreEmpaque || 'empaque' : null)
    : p?.unidadesPorCaja ? p.nombreEmpaque : null;
  const unidadesEmpaque = r.accion === 'crear' ? Number(r.nuevo.unidades) || null : p?.unidadesPorCaja ?? null;
  const cantidad = numero(r.cantidad);
  const costo = aCentavosTxt(r.costo);
  const subtotal = Number.isFinite(cantidad) && Number.isFinite(costo) ? Math.round(costo * cantidad) : null;
  const unidadesQueLlegan = Number.isFinite(cantidad) ? Math.round(cantidad * 1000) * (r.enEmpaques ? unidadesEmpaque ?? 0 : 1) : 0;
  const nombreUnidad = p && p.unidadMedida !== 'UND' ? p.unidadMedida.toLowerCase() : 'unidades';

  function elegir(valor: string) {
    if (valor === 'crear') { cambiar({ accion: 'crear', producto: null, enEmpaques: false }); return; }
    if (valor === 'buscar') { setBuscar(true); return; }
    const elegido = r.opciones.find((o) => String(o.id) === valor) ?? (p && String(p.id) === valor ? p : null);
    if (elegido) cambiar({ accion: 'sumar', producto: elegido, enEmpaques: r.enEmpaques && !!elegido.unidadesPorCaja });
  }

  function hacerBusqueda(t: string) {
    setTexto(t);
    if (t.trim().length < 2) { setResultados([]); return; }
    iniciar(async () => setResultados(await buscarProductoCompra(t)));
  }

  const opciones = [...(p ? [p] : []), ...r.opciones.filter((o) => o.id !== p?.id)];
  // Cambiar el costo actualiza el precio sugerido del producto nuevo
  function cambiarCosto(t: string) {
    cambiar((x) => {
      const c = aCentavosTxt(t);
      if (x.accion !== 'crear' || !Number.isFinite(c) || c <= 0) return { costo: t };
      const porUnidad = x.enEmpaques && Number(x.nuevo.unidades) > 1 ? c / Number(x.nuevo.unidades) : c;
      const nuevo = { ...x.nuevo, precioUnidad: sinDecimales(precioSugerido(Math.round(porUnidad), margen) / 100) };
      if (x.enEmpaques || x.nuevo.tieneEmpaque) {
        const porEmpaque = x.enEmpaques ? c : c * (Number(x.nuevo.unidades) || 1);
        nuevo.precioEmpaque = sinDecimales(precioSugerido(Math.round(porEmpaque), margen) / 100);
      }
      return { costo: t, nuevo };
    });
  }

  return (
    <div className={`panel renglon-compra${r.incluir ? '' : ' excluido'}${conError ? ' con-error' : ''}`}>
      <div className="titulo-fila">
        <label className="check" style={{ margin: 0 }}>
          <input type="checkbox" checked={r.incluir} onChange={(e) => cambiar({ incluir: e.target.checked })} />
          <strong>{n}.</strong>
        </label>
        <input aria-label={`Descripción del renglón ${n}`} value={r.descripcion} onChange={(e) => cambiar({ descripcion: e.target.value })}
               placeholder="Cómo viene en la factura" style={{ flex: 1 }} maxLength={200} />
        <strong className="num">{subtotal !== null ? pesos(subtotal) : '—'}</strong>
        <button type="button" className="secundario chico" onClick={quitar} aria-label={`Quitar renglón ${n}`}>Quitar</button>
      </div>

      {r.incluir && (
        <>
          <div className="rejilla-2">
            <div>
              <label htmlFor={`prod-${r.clave}`}>Producto del inventario</label>
              <select id={`prod-${r.clave}`} value={r.accion === 'crear' ? 'crear' : p ? String(p.id) : ''} onChange={(e) => elegir(e.target.value)}>
                {r.accion === 'sumar' && !p && <option value="">Elige…</option>}
                {opciones.map((o) => <option key={o.id} value={String(o.id)}>{o.nombre}</option>)}
                <option value="crear">➕ Es un producto nuevo: crearlo</option>
                <option value="buscar">🔍 Buscar otro producto…</option>
              </select>
              {r.accion === 'sumar' && p && (
                <p className="ayuda">
                  Hay {stockLegible(p.stock, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}
                  {unidadesQueLlegan > 0 && <> → quedará {stockLegible(p.stock + unidadesQueLlegan, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}</>}
                </p>
              )}
              {buscar && (
                <div className="buscar-producto">
                  <input autoFocus value={texto} onChange={(e) => hacerBusqueda(e.target.value)} placeholder="Nombre o código" aria-label="Buscar producto" />
                  {buscando && <p className="ayuda">Buscando…</p>}
                  {resultados.map((o) => (
                    <button type="button" key={o.id} className="secundario chico"
                            onClick={() => { cambiar({ accion: 'sumar', producto: o, opciones: [o, ...r.opciones.filter((x) => x.id !== o.id)], enEmpaques: false }); setBuscar(false); setTexto(''); setResultados([]); }}>
                      {o.nombre}
                    </button>
                  ))}
                  <button type="button" className="secundario chico" onClick={() => setBuscar(false)}>Cerrar</button>
                </div>
              )}
            </div>
            <div>
              <label htmlFor={`cant-${r.clave}`}>Cantidad que llegó</label>
              <div className="fila">
                <input id={`cant-${r.clave}`} inputMode="decimal" value={r.cantidad} onChange={(e) => cambiar({ cantidad: e.target.value })}
                       style={{ width: '6rem' }} aria-invalid={r.cantidad !== '' && !Number.isFinite(aMilesimasTxt(r.cantidad))} />
                {empaque ? (
                  <select aria-label="La cantidad está en" value={r.enEmpaques ? 'emp' : 'und'}
                          onChange={(e) => cambiar((x) => ({ enEmpaques: e.target.value === 'emp', nuevo: { ...x.nuevo, tieneEmpaque: x.nuevo.tieneEmpaque || e.target.value === 'emp' } }))}>
                    <option value="und">{nombreUnidad}</option>
                    <option value="emp">{plural(empaque)}{unidadesEmpaque ? ` de ${unidadesEmpaque}` : ''}</option>
                  </select>
                ) : <span className="suave">{nombreUnidad}</span>}
              </div>
            </div>
            <div>
              <label htmlFor={`costo-${r.clave}`}>Costo por {r.enEmpaques && empaque ? empaque : 'unidad'} (con IVA)</label>
              <input id={`costo-${r.clave}`} inputMode="decimal" value={r.costo} onChange={(e) => cambiarCosto(e.target.value)} placeholder="0" />
              {r.accion === 'sumar' && p && (
                <label className="check pequeno">
                  <input type="checkbox" checked={r.actualizarCosto} onChange={(e) => cambiar({ actualizarCosto: e.target.checked })} />
                  Actualizar el costo del producto (hoy {pesos(p.costoUnidad)} por unidad)
                </label>
              )}
            </div>
            <div className="rejilla-2" style={{ gap: '.5rem' }}>
              <div><label htmlFor={`lote-${r.clave}`}>Lote</label>
                <input id={`lote-${r.clave}`} value={r.lote} onChange={(e) => cambiar({ lote: e.target.value })} maxLength={60} /></div>
              <div><label htmlFor={`vence-${r.clave}`}>Vence</label>
                <input id={`vence-${r.clave}`} type="date" value={r.vencimiento} onChange={(e) => cambiar({ vencimiento: e.target.value })} /></div>
            </div>
          </div>

          {r.accion === 'crear' && (
            <fieldset className="nuevo-producto">
              <legend>Producto nuevo</legend>
              <div className="rejilla-2">
                <div><label htmlFor={`nom-${r.clave}`}>Nombre para vender</label>
                  <input id={`nom-${r.clave}`} value={r.nuevo.nombre} maxLength={150}
                         onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, nombre: e.target.value } }))} /></div>
                <div><label htmlFor={`cod-${r.clave}`}>Código de barras (opcional)</label>
                  <input id={`cod-${r.clave}`} value={r.nuevo.codigo} maxLength={64}
                         onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, codigo: e.target.value } }))} /></div>
                <div>
                  <label className="check">
                    <input type="checkbox" checked={r.nuevo.vendePorUnidad}
                           onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, vendePorUnidad: e.target.checked } }))} />
                    Se vende por unidad
                  </label>
                  {r.nuevo.vendePorUnidad && (
                    <><label htmlFor={`pu-${r.clave}`}>Precio de venta por unidad</label>
                      <input id={`pu-${r.clave}`} inputMode="decimal" value={r.nuevo.precioUnidad}
                             onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, precioUnidad: e.target.value } }))} />
                      <p className="ayuda">Sugerido con {margen}% de ganancia sobre el costo.</p></>
                  )}
                </div>
                <div>
                  <label className="check">
                    <input type="checkbox" checked={r.nuevo.tieneEmpaque || r.enEmpaques} disabled={r.enEmpaques}
                           onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, tieneEmpaque: e.target.checked } }))} />
                    Viene en empaque (caja, sobre, paquete…)
                  </label>
                  {(r.nuevo.tieneEmpaque || r.enEmpaques) && (
                    <div className="rejilla-2" style={{ gap: '.5rem' }}>
                      <div><label htmlFor={`ne-${r.clave}`}>Empaque</label>
                        <input id={`ne-${r.clave}`} value={r.nuevo.nombreEmpaque} maxLength={30} list="empaques-compra"
                               onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, nombreEmpaque: e.target.value } }))} /></div>
                      <div><label htmlFor={`ue-${r.clave}`}>Unidades por {r.nuevo.nombreEmpaque || 'empaque'}</label>
                        <input id={`ue-${r.clave}`} inputMode="numeric" value={r.nuevo.unidades}
                               onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, unidades: e.target.value } }))} /></div>
                      <div style={{ gridColumn: '1 / -1' }}><label htmlFor={`pe-${r.clave}`}>Precio de venta del {r.nuevo.nombreEmpaque || 'empaque'}</label>
                        <input id={`pe-${r.clave}`} inputMode="decimal" value={r.nuevo.precioEmpaque}
                               onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, precioEmpaque: e.target.value } }))} /></div>
                    </div>
                  )}
                </div>
                <div><label htmlFor={`cat-${r.clave}`}>Categoría</label>
                  <select id={`cat-${r.clave}`} value={r.nuevo.categoriaId}
                          onChange={(e) => cambiar((x) => ({ nuevo: { ...x.nuevo, categoriaId: e.target.value } }))}>
                    <option value="">Sin categoría</option>
                    {categorias.map((c) => <option key={c.id} value={String(c.id)}>{c.nombre}</option>)}
                  </select></div>
              </div>
              <p className="ayuda">Después puedes completar laboratorio, registro INVIMA y foto en Productos.</p>
            </fieldset>
          )}
        </>
      )}
      <datalist id="empaques-compra"><option value="caja" /><option value="sobre" /><option value="paquete" /><option value="blíster" /><option value="frasco" /></datalist>
    </div>
  );
}

// ---------- Excel / CSV: qué columna es qué ----------

const CAMPOS: CampoTabla[] = ['descripcion', 'cantidad', 'costoUnitario', 'total', 'codigo', 'lote', 'vencimiento'];

function MapeoColumnas({ paso, error, alCancelar, alContinuar }: {
  paso: { tabla: Celda[][]; mapeo: Mapeo; hoja: string | null }; error: string | null;
  alCancelar: () => void; alContinuar: (filas: FilaFactura[]) => void;
}) {
  const [mapeo, setMapeo] = useState<Mapeo>(paso.mapeo);
  const columnas = Math.min(40, Math.max(0, ...paso.tabla.slice(0, 50).map((f) => f.length)));
  const encabezado = mapeo.filaEncabezado >= 0 ? paso.tabla[mapeo.filaEncabezado] ?? [] : [];
  const letra = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`);
  const nombreCol = (i: number) => {
    const h = encabezado[i];
    return h !== null && h !== undefined && String(h).trim() ? `${letra(i)}: ${String(h).trim().slice(0, 30)}` : `Columna ${letra(i)}`;
  };
  const filas = useMemo(() => filasDesdeTabla(paso.tabla, mapeo), [paso.tabla, mapeo]);
  const listo = mapeo.columnas.descripcion !== null && mapeo.columnas.cantidad !== null;

  return (
    <div className="panel">
      <h2>¿Qué hay en cada columna?</h2>
      <p className="ayuda">
        {paso.hoja ? `${paso.hoja}. ` : ''}Revisa lo que adiviné. Basta con la descripción y la cantidad; el costo, el lote y el vencimiento ayudan.
      </p>
      <div className="rejilla-3">
        <div>
          <label htmlFor="filaEnc">Los títulos están en la fila</label>
          <select id="filaEnc" value={mapeo.filaEncabezado}
                  onChange={(e) => setMapeo({ ...mapeo, filaEncabezado: Number(e.target.value) })}>
            <option value={-1}>No tiene títulos</option>
            {paso.tabla.slice(0, 25).map((_, i) => <option key={i} value={i}>Fila {i + 1}</option>)}
          </select>
        </div>
        {CAMPOS.map((c) => (
          <div key={c}>
            <label htmlFor={`col-${c}`}>{NOMBRE_CAMPO[c]}</label>
            <select id={`col-${c}`} value={mapeo.columnas[c] ?? ''}
                    onChange={(e) => setMapeo({ ...mapeo, columnas: { ...mapeo.columnas, [c]: e.target.value === '' ? null : Number(e.target.value) } })}>
              <option value="">— No está —</option>
              {Array.from({ length: columnas }, (_, i) => <option key={i} value={i}>{nombreCol(i)}</option>)}
            </select>
          </div>
        ))}
      </div>
      <h3>Así quedan los primeros productos ({filas.length} en total)</h3>
      <div className="tabla-scroll">
        <table className="tabla">
          <thead><tr><th>Descripción</th><th className="num">Cant.</th><th className="num">Costo unit.</th><th>Lote</th><th>Vence</th></tr></thead>
          <tbody>
            {filas.slice(0, 6).map((f, i) => (
              <tr key={i}><td>{f.descripcion}</td><td className="num">{f.cantidad}</td>
                <td className="num">{f.costoUnitario !== null ? pesos(Math.round(f.costoUnitario * 100)) : '—'}</td>
                <td>{f.lote ?? ''}</td><td>{f.vencimiento ?? ''}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="mensaje error">{error}</p>}
      {!listo && <p className="mensaje aviso">Elige la columna de la descripción y la de la cantidad.</p>}
      <div className="acciones-form">
        <button type="button" disabled={!listo || filas.length === 0} onClick={() => alContinuar(filas)}>Continuar con {filas.length} productos</button>
        <button type="button" className="secundario" onClick={alCancelar}>Cancelar</button>
      </div>
    </div>
  );
}
