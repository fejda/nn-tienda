'use client';

import { useCodigoRepetido } from '@/components/useCodigoRepetido';
import { useActionState, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buscarParaVenta, registrarVenta } from './acciones';
import type { Comprobante, LineaCarrito, MetodoPago, ProductoVenta } from './tipos';
import { multiplicar, pesos, plural, stockLegible } from '@/lib/numeros';
import { EscanerCodigo } from '@/components/EscanerCodigo';
import { Miniatura } from '@/components/Miniatura';
import { SelectorImagen } from '@/components/SelectorImagen';
import { crearProductoRapido, type EstadoRapido } from '../productos/acciones';
import { buscarCatalogo, buscarFotosInternet } from '../productos/catalogo-acciones';
import { guardarBaseCaja } from '../cierre/caja-acciones';
import { leerMargen, margenDe, pesosParaCampo, precioConGanancia, textoMargen } from '@/lib/ganancia';

type Linea = LineaCarrito & { clave: number; producto: ProductoVenta; texto: string; textoPrecio: string };
type Presentacion = 'UNIDAD' | 'CAJA';

let siguienteClave = 1;
const precioTexto = (c: number | null) => (c === null ? '' : String(c / 100).replace('.', ','));

/** "2" -> 2000, "0,5" -> 500 (milésimas). NaN si no es válido. */
function leerCantidad(t: string): number {
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : NaN;
}

/** "20.000" o "20000" -> centavos */
function leerPesos(t: string): number {
  const limpio = t.replace(/[\s$.]/g, '').replace(',', '.');
  const n = Number(limpio);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

/** Precio guardado del producto para esa presentación (centavos). */
function precioNormal(p: ProductoVenta, presentacion: Presentacion): number | null {
  return presentacion === 'CAJA' ? p.precioCaja : p.precioUnidad;
}

/** Nombre corto de la presentación: "und", "kg", "caja x10" */
function nombrePresentacion(p: ProductoVenta, presentacion: Presentacion): string {
  if (presentacion === 'CAJA') return `${p.nombreEmpaque} x${p.unidadesPorCaja}`;
  return p.unidadMedida === 'UND' ? 'und' : p.unidadMedida.toLowerCase();
}

/** Se puede vender por caja: tiene caja, precio de caja y alcanza al menos una caja. */
const vendeCaja = (p: ProductoVenta) => !!p.unidadesPorCaja && p.precioCaja !== null && p.stock >= p.unidadesPorCaja * 1000;
const vendeUnidad = (p: ProductoVenta) => p.vendePorUnidad && p.precioUnidad !== null;
/** Lo que se agrega al tocar el producto: la caja si se escaneó su código o si no se vende suelto. */
function presentacionPorDefecto(p: ProductoVenta): Presentacion {
  if (p.coincideCaja && vendeCaja(p)) return 'CAJA';
  return vendeUnidad(p) ? 'UNIDAD' : 'CAJA';
}
const esGranel = (p: ProductoVenta, pres: Presentacion) => p.unidadMedida !== 'UND' && pres === 'UNIDAD';
/** Milésimas de la unidad mínima que se descuentan del inventario */
const unidadesDe = (p: ProductoVenta, pres: Presentacion, cantidad: number) =>
  pres === 'CAJA' ? cantidad * (p.unidadesPorCaja ?? 1) : cantidad;

/** Billetes para pagar: «Exacto» y los redondeos hacia arriba que se suelen recibir. */
function billetesSugeridos(total: number): number[] {
  if (total <= 0) return [];
  const billetes = [1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000].map((v) => v * 100);
  const opciones = new Set<number>();
  for (const b of billetes) {
    const v = Math.ceil(total / b) * b;
    if (v > total) opciones.add(v);
  }
  return [...opciones].sort((a, b) => a - b).slice(0, 4);
}

const CLAVE_RECIBO = 'nn-tienda:imprimir-recibo';
const CLAVE_SIN_BASE = 'nn-tienda:sin-base';
const NOMBRE_METODO: Record<MetodoPago, string> = { EFECTIVO: 'Efectivo', TRANSFERENCIA: 'Transferencia', TARJETA: 'Tarjeta' };

type PropsVenta = {
  reciboAutomatico?: boolean; esAdmin?: boolean; margenSugerido?: number;
  /** Base de caja de hoy en centavos, o null si todavía no se ha puesto */
  baseCaja?: number | null; hoy?: string;
};

export function PantallaVenta({ reciboAutomatico = false, esAdmin = false, margenSugerido = 30, baseCaja = null, hoy = '' }: PropsVenta) {
  const router = useRouter();
  const [texto, setTexto] = useState('');
  const [imprimirRecibo, setImprimirRecibo] = useState(reciboAutomatico);
  useEffect(() => {
    const guardado = localStorage.getItem(CLAVE_RECIBO);
    if (guardado !== null) setImprimirRecibo(guardado === '1');
  }, []);
  function cambiarRecibo(v: boolean) {
    setImprimirRecibo(v);
    try { localStorage.setItem(CLAVE_RECIBO, v ? '1' : '0'); } catch { /* modo privado */ }
  }
  const [resultados, setResultados] = useState<ProductoVenta[]>([]);
  const [resaltado, setResaltado] = useState(-1);
  const [buscando, setBuscando] = useState(false);
  const [carrito, setCarrito] = useState<Linea[]>([]);
  const [ultima, setUltima] = useState<number | null>(null);
  const [metodo, setMetodo] = useState<MetodoPago>('EFECTIVO');
  const [recibido, setRecibido] = useState('');
  const [comprobante, setComprobante] = useState<Comprobante>('TIRILLA');
  const [verCliente, setVerCliente] = useState(false);
  const [cliente, setCliente] = useState('');
  const [documento, setDocumento] = useState('');
  const [correo, setCorreo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [camara, setCamara] = useState(false);
  const [hecha, setHecha] = useState<{ ventaId: number; total: number; vueltas: number; metodo: MetodoPago } | null>(null);
  const [guardando, iniciar] = useTransition();
  const [creando, setCreando] = useState<string | null>(null); // texto buscado que no está en el inventario
  const buscador = useRef<HTMLInputElement>(null);
  const campoRecibido = useRef<HTMLInputElement>(null);
  const panelPago = useRef<HTMLElement>(null);
  const camposCantidad = useRef(new Map<number, HTMLInputElement>());
  const ultimaBusqueda = useRef(0);
  const carritoRef = useRef<Linea[]>([]);
  carritoRef.current = carrito;

  const enfocarBuscador = () => setTimeout(() => buscador.current?.focus(), 0);

  /** Agrega el producto a la cuenta de una vez: 1 unidad (o 1 caja); si ya está, suma uno. */
  const agregar = useCallback((p: ProductoVenta, presentacion: Presentacion) => {
    setCreando(null);
    setTexto('');
    setResultados([]);
    setResaltado(-1);
    setError(null);
    setHecha(null);
    if (p.agotado) { setAviso(`«${p.nombre}» está agotado.`); return; }
    const normal = precioNormal(p, presentacion);
    if (normal === null && !esAdmin) {
      setAviso(`«${p.nombre}» no tiene precio de ${presentacion === 'CAJA' ? p.nombreEmpaque : 'unidad'}. Pídele al administrador que lo ponga.`);
      return;
    }
    const granel = esGranel(p, presentacion);
    const c = carritoRef.current;
    const yaPedido = c.filter((l) => l.productoId === p.id && !Number.isNaN(l.cantidad))
      .reduce((s, l) => s + unidadesDe(l.producto, l.presentacion, l.cantidad), 0);
    const i = c.findIndex((l) => l.productoId === p.id && l.presentacion === presentacion && (normal === null || l.precio === normal));
    let enfocar: number | null = null;
    if (granel) {
      // A granel (kg, lb, litros) se escribe cuánto lleva: se enfoca la cantidad
      if (i >= 0) {
        enfocar = c[i].clave;
      } else {
        const nueva: Linea = { clave: siguienteClave++, productoId: p.id, presentacion, cantidad: NaN, texto: '',
          precio: normal ?? NaN, textoPrecio: precioTexto(normal), producto: p };
        enfocar = nueva.clave;
        setCarrito([nueva, ...c]);
      }
      setUltima(enfocar);
      setAviso(null);
    } else if (yaPedido + unidadesDe(p, presentacion, 1000) > p.stock) {
      setAviso(`No alcanza «${p.nombre}»: hay ${stockLegible(p.stock, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}.`);
    } else if (i >= 0) {
      const cantidad = (Number.isNaN(c[i].cantidad) ? 0 : c[i].cantidad) + 1000;
      setCarrito(c.map((l, j) => (j === i ? { ...l, cantidad, texto: String(cantidad / 1000) } : l)));
      setUltima(c[i].clave);
      setAviso(null);
    } else {
      const nueva: Linea = { clave: siguienteClave++, productoId: p.id, presentacion, cantidad: 1000, texto: '1',
        precio: normal ?? NaN, textoPrecio: precioTexto(normal), producto: p };
      setCarrito([nueva, ...c]);
      setUltima(nueva.clave);
      setAviso(null);
    }
    setTimeout(() => {
      const campo = enfocar !== null ? camposCantidad.current.get(enfocar) : null;
      if (campo) { campo.focus(); campo.select(); } else buscador.current?.focus();
    }, 0);
  }, [esAdmin]);

  const buscar = useCallback(async (t: string, alEnter = false) => {
    const n = ++ultimaBusqueda.current;
    if (!t.trim()) { setResultados([]); return; }
    setBuscando(true);
    try {
      const r = await buscarParaVenta(t);
      if (n !== ultimaBusqueda.current) return; // llegó una búsqueda más nueva
      // Lector de códigos (o Enter) con un único resultado: se agrega directo
      if (alEnter && r.length === 1 && !r[0].agotado) {
        agregar(r[0], presentacionPorDefecto(r[0]));
        return;
      }
      // Código de barras que no está en el inventario: el administrador pasa directo a guardarlo
      if (alEnter && r.length === 0 && esAdmin && /^\d{8,14}$/.test(t.trim())) {
        setResultados([]);
        setCreando(t.trim());
        return;
      }
      setResultados(r);
      setResaltado(-1);
    } finally {
      if (n === ultimaBusqueda.current) setBuscando(false);
    }
  }, [agregar, esAdmin]);

  // Busca mientras se escribe, con una pequeña pausa para no consultar en cada tecla
  useEffect(() => {
    const t = setTimeout(() => { if (texto.trim().length >= 1) buscar(texto); else setResultados([]); }, 200);
    return () => clearTimeout(t);
  }, [texto, buscar]);

  const total = useMemo(
    () => carrito.reduce((s, l) => s + (Number.isNaN(l.cantidad) || Number.isNaN(l.precio) ? 0 : multiplicar(l.precio, l.cantidad)), 0),
    [carrito],
  );
  const articulos = carrito.reduce((s, l) => s + (Number.isNaN(l.cantidad) ? 0 : (esGranel(l.producto, l.presentacion) ? 1 : l.cantidad / 1000)), 0);
  const pagado = metodo === 'EFECTIVO' ? (recibido.trim() === '' ? NaN : leerPesos(recibido)) : total;
  const vueltas = Number.isNaN(pagado) ? NaN : pagado - total;
  const electronica = comprobante === 'ELECTRONICA';

  // Problemas que se ven antes de cobrar, con el producto y el motivo exactos
  const problemas = useMemo(() => {
    const lista: string[] = [];
    const pedido = new Map<number, number>();
    for (const l of carrito) {
      const porPieza = !esGranel(l.producto, l.presentacion);
      if (l.textoPrecio.trim() === '') lista.push(`Escribe el precio de «${l.producto.nombre}».`);
      else if (Number.isNaN(l.precio) || l.precio <= 0) {
        lista.push(`El precio de «${l.producto.nombre}» no es válido: escribe solo cifras, mayor que 0 (escribiste ${l.textoPrecio}).`);
      }
      if (l.texto.trim() === '') lista.push(`Escribe cuánto lleva de «${l.producto.nombre}».`);
      else if (Number.isNaN(l.cantidad)) {
        lista.push(`La cantidad de «${l.producto.nombre}» no es válida: escribe un número mayor que 0 (escribiste ${l.texto}).`);
      } else if (porPieza && l.cantidad % 1000 !== 0) {
        lista.push(`«${l.producto.nombre}» va en números enteros; escribiste ${l.texto}.`);
      } else {
        pedido.set(l.productoId, (pedido.get(l.productoId) ?? 0) + unidadesDe(l.producto, l.presentacion, l.cantidad));
      }
    }
    for (const [id, unidades] of pedido) {
      const p = carrito.find((l) => l.productoId === id)!.producto;
      if (unidades > p.stock) {
        const legible = (m: number) => stockLegible(m, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque);
        lista.push(`No alcanza «${p.nombre}»: la cuenta pide ${legible(unidades)} y solo hay ${legible(p.stock)}.`);
      }
    }
    if (metodo === 'EFECTIVO' && recibido.trim() !== '' && Number.isNaN(pagado)) {
      lista.push(`«${recibido}» no es un valor válido en Recibido. Escribe solo cifras, por ejemplo 20000.`);
    }
    if (electronica) {
      if (!cliente.trim()) lista.push('Para factura electrónica escribe el nombre o razón social del cliente.');
      if (!documento.trim()) lista.push('Para factura electrónica escribe la cédula o NIT del cliente.');
    }
    if (correo.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())) lista.push('El correo del cliente no parece válido (ejemplo: nombre@correo.com).');
    return lista;
  }, [carrito, metodo, recibido, pagado, electronica, cliente, documento, correo]);
  const pagoCompleto = !Number.isNaN(vueltas) && vueltas >= 0;
  const listo = carrito.length > 0 && problemas.length === 0 && pagoCompleto;

  function cambiarPrecio(clave: number, t: string) {
    setCarrito((c) => c.map((l) => (l.clave === clave ? { ...l, textoPrecio: t, precio: leerPesos(t) } : l)));
  }
  function cambiarCantidad(clave: number, t: string) {
    setCarrito((c) => c.map((l) => (l.clave === clave ? { ...l, texto: t, cantidad: leerCantidad(t) } : l)));
  }
  function sumar(clave: number, delta: number) {
    setCarrito((c) => c.map((l) => {
      if (l.clave !== clave) return l;
      const cantidad = Math.max(1000, (Number.isNaN(l.cantidad) ? 1000 : l.cantidad) + delta * 1000);
      return { ...l, cantidad, texto: String(cantidad / 1000) };
    }));
  }
  function cambiarPresentacion(clave: number) {
    setCarrito((c) => c.map((l) => {
      if (l.clave !== clave) return l;
      const pres: Presentacion = l.presentacion === 'CAJA' ? 'UNIDAD' : 'CAJA';
      const normal = precioNormal(l.producto, pres);
      const cantidad = esGranel(l.producto, pres) ? NaN : 1000;
      return { ...l, presentacion: pres, precio: normal ?? NaN, textoPrecio: precioTexto(normal), cantidad, texto: Number.isNaN(cantidad) ? '' : '1' };
    }));
  }
  function quitar(clave: number) { setCarrito((c) => c.filter((l) => l.clave !== clave)); }
  function limpiar() {
    setCarrito([]); setRecibido(''); setCliente(''); setDocumento(''); setCorreo(''); setMetodo('EFECTIVO');
    setComprobante('TIRILLA'); setVerCliente(false); setError(null); setAviso(null); enfocarBuscador();
  }

  function cobrar() {
    if (!listo || guardando) return;
    setError(null);
    const metodoUsado = metodo;
    iniciar(async () => {
      const r = await registrarVenta({
        // El cajero no manda precio: el servidor cobra el guardado. Solo el administrador lo cambia.
        lineas: [...carrito].reverse().map(({ productoId, presentacion, cantidad, precio }) =>
          ({ productoId, presentacion, cantidad, ...(esAdmin ? { precio } : {}) })),
        metodoPago: metodo,
        montoPagado: metodo === 'EFECTIVO' ? pagado : total,
        cliente,
        clienteDocumento: documento,
        clienteCorreo: correo,
        comprobante,
      });
      if (r.ok) {
        limpiar();
        if (imprimirRecibo) {
          // El recibo se abre listo para imprimir y desde ahí se vuelve a vender
          router.push(`/cuentas/${r.ventaId}/recibo?imprimir=1&nueva=1`);
          return;
        }
        setHecha({ ventaId: r.ventaId, total: r.total, vueltas: r.vueltas, metodo: metodoUsado });
      } else {
        setError(r.error);
      }
    });
  }

  // Atajos de teclado en el computador: F2 buscar, F4 recibido, F9 o Ctrl+Enter cobrar
  const cobrarRef = useRef(cobrar);
  cobrarRef.current = cobrar;
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.key === 'F2') { e.preventDefault(); buscador.current?.focus(); buscador.current?.select(); }
      else if (e.key === 'F4') { e.preventDefault(); setMetodo('EFECTIVO'); setTimeout(() => campoRecibido.current?.focus(), 0); }
      else if (e.key === 'F9' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); cobrarRef.current(); }
    }
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);

  function teclaBuscador(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' && resultados.length > 0) {
      e.preventDefault(); setResaltado((r) => Math.min(resultados.length - 1, r + 1));
    } else if (e.key === 'ArrowUp' && resultados.length > 0) {
      e.preventDefault(); setResaltado((r) => Math.max(0, r - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const p = resaltado >= 0 ? resultados[resaltado] : undefined;
      if (p) agregar(p, presentacionPorDefecto(p)); else buscar(texto, true);
    } else if (e.key === 'Escape') {
      setTexto(''); setResultados([]); setResaltado(-1); setCreando(null);
    }
  }

  function irACobrar() {
    panelPago.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (metodo === 'EFECTIVO') setTimeout(() => campoRecibido.current?.focus({ preventScroll: true }), 350);
  }

  const billetes = billetesSugeridos(total);

  return (
    <div className="venta">
      <BaseCaja baseInicial={baseCaja} hoy={hoy} />

      {hecha && (
        <div className="venta-hecha" role="status">
          <div>
            <div className="pequeno">Venta #{hecha.ventaId} registrada · {NOMBRE_METODO[hecha.metodo]}</div>
            <div className="venta-hecha-total">{pesos(hecha.total)}</div>
          </div>
          {hecha.vueltas > 0 && (
            <div className="venta-hecha-vueltas"><span>Vueltas</span><strong>{pesos(hecha.vueltas)}</strong></div>
          )}
          <div className="fila">
            <Link className="boton secundario chico" href={`/cuentas/${hecha.ventaId}/recibo?imprimir=1`}>Imprimir recibo</Link>
            <a className="boton secundario chico" href={`/cuentas/${hecha.ventaId}/recibo/pdf`} target="_blank" rel="noopener">PDF</a>
            <Link className="boton secundario chico" href={`/cuentas/${hecha.ventaId}`}>Ver cuenta</Link>
            <button type="button" className="fantasma chico" aria-label="Cerrar aviso" onClick={() => setHecha(null)}>✕</button>
          </div>
        </div>
      )}

      <div className="venta-rejilla">
        <section className="panel venta-izquierda">
          <div className="buscador-venta">
            <span className="lupa" aria-hidden>⌕</span>
            <input
              ref={buscador}
              autoFocus
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={teclaBuscador}
              placeholder="Escanea o escribe nombre, código o SKU"
              aria-label="Buscar producto"
              enterKeyHint="search"
              autoComplete="off"
            />
            <button type="button" className={camara ? '' : 'secundario'} onClick={() => setCamara((v) => !v)} aria-pressed={camara}>
              {camara ? 'Cerrar cámara' : '📷 Cámara'}
            </button>
          </div>
          <p className="atajos solo-pc">F2 buscar · ↑↓ y Enter para elegir · F4 recibido · F9 cobrar</p>
          {camara && (
            <EscanerCodigo
              alLeer={(c) => { setCamara(false); setTexto(c); buscar(c, true); }}
              alCerrar={() => setCamara(false)}
            />
          )}
          {aviso && <p className="mensaje aviso" role="alert">{aviso}</p>}

          <div className="resultados-venta" aria-live="polite">
            {buscando && resultados.length === 0 && <p className="suave">Buscando…</p>}
            {!buscando && texto.trim().length >= 2 && resultados.length === 0 && !creando && (
              <div className="no-encontrado">
                <p className="suave">«{texto}» no está en el inventario.</p>
                {esAdmin
                  ? <button type="button" onClick={() => setCreando(texto.trim())}>Guardar como producto nuevo</button>
                  : <p className="ayuda">Pídele al administrador que lo agregue en Productos.</p>}
              </div>
            )}
            {resultados.map((p, i) => (
              <div key={p.id} className={`tarjeta-producto${i === resaltado ? ' resaltado' : ''}${p.agotado ? ' agotado' : ''}`}>
                <button type="button" className="tarjeta-principal" disabled={p.agotado}
                        onClick={() => agregar(p, presentacionPorDefecto(p))}
                        aria-label={`Agregar ${p.nombre}`}>
                  <Miniatura producto={p} tamano={52} />
                  <span className="tarjeta-texto">
                    <span className="nombre">{p.nombre}</span>
                    <span className="pequeno suave">
                      {p.agotado ? 'Agotado' : `Hay ${stockLegible(p.stock, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}`}
                    </span>
                  </span>
                </button>
                <Avisos p={p} />
                {p.agotado ? (
                  esAdmin && <Link className="boton secundario chico" href={`/productos/${p.id}`}>Sumar mercancía</Link>
                ) : (
                  <div className="tarjeta-botones">
                    {vendeUnidad(p) && (
                      <button type="button" className="chico" onClick={() => agregar(p, 'UNIDAD')}>
                        + {p.unidadMedida === 'UND' ? 'Unidad' : p.unidadMedida.toLowerCase()} {pesos(p.precioUnidad!)}
                      </button>
                    )}
                    {vendeCaja(p) && (
                      <button type="button" className={`chico${vendeUnidad(p) ? ' secundario' : ''}`} onClick={() => agregar(p, 'CAJA')}>
                        + {p.nombreEmpaque} x{p.unidadesPorCaja} {pesos(p.precioCaja!)}
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {creando !== null && (
            <NuevoRapido texto={creando} margenSugerido={margenSugerido}
                         alCancelar={() => { setCreando(null); buscador.current?.focus(); }}
                         alGuardar={(p) => { setCreando(null); agregar(p, 'UNIDAD'); }} />
          )}

          <div className="cuenta-cabecera">
            <h2>Cuenta</h2>
            {carrito.length > 0 && (
              <span className="suave pequeno">{carrito.length} {carrito.length === 1 ? 'producto' : 'productos'}</span>
            )}
          </div>
          {carrito.length === 0 && (
            <div className="vacio-venta">
              <div className="vacio-icono" aria-hidden>🛒</div>
              <p>Escanea un código o busca un producto. Se agrega a la cuenta con un toque.</p>
            </div>
          )}
          <ul className="lineas-venta">
            {carrito.map((l) => {
              const granel = esGranel(l.producto, l.presentacion);
              const nombrePres = nombrePresentacion(l.producto, l.presentacion);
              const normal = precioNormal(l.producto, l.presentacion);
              const otraPres: Presentacion = l.presentacion === 'CAJA' ? 'UNIDAD' : 'CAJA';
              const puedeCambiar = otraPres === 'CAJA' ? vendeCaja(l.producto) : vendeUnidad(l.producto);
              const subtotal = Number.isNaN(l.cantidad) || Number.isNaN(l.precio) ? null : multiplicar(l.precio, l.cantidad);
              return (
                <li key={l.clave} className={`linea-venta${ultima === l.clave ? ' recien' : ''}`}>
                  <Miniatura producto={l.producto} tamano={44} />
                  <div className="linea-info">
                    <div className="nombre">{l.producto.nombre}</div>
                    <div className="precio-linea pequeno">
                      {esAdmin ? (
                        <>
                          <span className="suave">$</span>
                          <input value={l.textoPrecio} onChange={(e) => cambiarPrecio(l.clave, e.target.value)} inputMode="decimal"
                                 aria-label={`Precio de ${l.producto.nombre}`} aria-invalid={Number.isNaN(l.precio) || l.precio <= 0} />
                        </>
                      ) : (
                        <span>{pesos(l.precio)}</span>
                      )}
                      <span className="suave">/ {nombrePres}</span>
                      {puedeCambiar && (
                        <button type="button" className="enlace pequeno" onClick={() => cambiarPresentacion(l.clave)}>
                          Pasar a {otraPres === 'CAJA' ? `${l.producto.nombreEmpaque} x${l.producto.unidadesPorCaja}` : 'unidad'}
                        </button>
                      )}
                    </div>
                    {normal !== null && !Number.isNaN(l.precio) && l.precio !== normal && (
                      <div className="pequeno suave">Precio normal {pesos(normal)}</div>
                    )}
                    <Avisos p={l.producto} />
                  </div>
                  <div className="linea-cantidad">
                    {!granel && (
                      <button type="button" className="paso" aria-label="Uno menos"
                              onClick={() => (l.cantidad <= 1000 ? quitar(l.clave) : sumar(l.clave, -1))}>
                        {l.cantidad <= 1000 ? '🗑' : '−'}
                      </button>
                    )}
                    <input
                      ref={(el) => { if (el) camposCantidad.current.set(l.clave, el); else camposCantidad.current.delete(l.clave); }}
                      value={l.texto}
                      onChange={(e) => cambiarCantidad(l.clave, e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscador.current?.focus(); } }}
                      inputMode={granel ? 'decimal' : 'numeric'}
                      placeholder={granel ? l.producto.unidadMedida.toLowerCase() : ''}
                      aria-label={`Cantidad de ${l.producto.nombre}`}
                      aria-invalid={Number.isNaN(l.cantidad) || (!granel && l.cantidad % 1000 !== 0)}
                    />
                    {!granel && <button type="button" className="paso" aria-label="Uno más" onClick={() => sumar(l.clave, 1)}>+</button>}
                    {granel && <span className="pequeno suave">{nombrePres}</span>}
                    {!granel && l.presentacion === 'CAJA' && <span className="pequeno suave">{plural(l.producto.nombreEmpaque)}</span>}
                  </div>
                  <div className="linea-subtotal">{subtotal === null ? '—' : pesos(subtotal)}</div>
                  <button type="button" className="quitar" aria-label={`Quitar ${l.producto.nombre}`} onClick={() => quitar(l.clave)}>✕</button>
                </li>
              );
            })}
          </ul>
        </section>

        <aside className="panel panel-pago" ref={panelPago} aria-label="Cobrar">
          <div className="total-caja">
            <span>Total</span>
            <strong>{pesos(total)}</strong>
            {carrito.length > 0 && <span className="pequeno">{articulos.toLocaleString('es-CO')} {articulos === 1 ? 'artículo' : 'artículos'}</span>}
          </div>

          <div className="segmentado" role="radiogroup" aria-label="Forma de pago">
            {(['EFECTIVO', 'TRANSFERENCIA', 'TARJETA'] as MetodoPago[]).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={metodo === m} className={metodo === m ? 'activo' : ''}
                      onClick={() => setMetodo(m)}>
                {m === 'EFECTIVO' ? '💵 ' : m === 'TRANSFERENCIA' ? '📱 ' : '💳 '}{NOMBRE_METODO[m]}
              </button>
            ))}
          </div>
          {metodo === 'TRANSFERENCIA' && <p className="ayuda">Nequi, Daviplata o banco: confirma que llegó antes de cobrar.</p>}

          {metodo === 'EFECTIVO' && (
            <>
              <label htmlFor="recibido">Recibido</label>
              <input id="recibido" ref={campoRecibido} className="campo-recibido" inputMode="numeric" value={recibido}
                     onChange={(e) => setRecibido(e.target.value)} placeholder="$ 0"
                     onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); cobrar(); } }} />
              <div className="pagos-rapidos">
                <button type="button" className="secundario" disabled={total <= 0} onClick={() => setRecibido(String(total / 100))}>Exacto</button>
                {billetes.map((v) => (
                  <button key={v} type="button" className="secundario" onClick={() => setRecibido(String(v / 100))}>{pesos(v)}</button>
                ))}
              </div>
              <div className={`vueltas-caja${Number.isNaN(vueltas) ? ' vacia' : vueltas >= 0 ? ' ok' : ' falta'}`} aria-live="polite">
                <span>{Number.isNaN(vueltas) || vueltas >= 0 ? 'Vueltas' : 'Falta'}</span>
                <strong>{Number.isNaN(vueltas) ? '—' : pesos(Math.abs(vueltas))}</strong>
              </div>
            </>
          )}

          <div className="segmentado pequeno-seg" role="radiogroup" aria-label="Comprobante">
            <button type="button" role="radio" aria-checked={!electronica} className={!electronica ? 'activo' : ''}
                    onClick={() => setComprobante('TIRILLA')}>Recibo (tirilla)</button>
            <button type="button" role="radio" aria-checked={electronica} className={electronica ? 'activo' : ''}
                    onClick={() => { setComprobante('ELECTRONICA'); setVerCliente(true); }}>Factura electrónica</button>
          </div>
          {electronica && (
            <p className="ayuda">La venta queda marcada «factura electrónica pendiente». Se envía a la DIAN cuando la tienda conecte un proveedor (ver Ajustes).</p>
          )}

          {!verCliente && !electronica ? (
            <button type="button" className="enlace" onClick={() => setVerCliente(true)}>+ Datos del cliente (opcional)</button>
          ) : (
            <div className="datos-cliente">
              <label htmlFor="cliente">{electronica ? 'Nombre o razón social *' : 'Cliente (sale en el recibo)'}</label>
              <input id="cliente" value={cliente} onChange={(e) => setCliente(e.target.value)} maxLength={120} />
              <div className="rejilla-2">
                <div>
                  <label htmlFor="documento">{electronica ? 'Cédula o NIT *' : 'Cédula o NIT'}</label>
                  <input id="documento" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={30} />
                </div>
                <div>
                  <label htmlFor="correo">Correo {electronica ? '(para enviarle la factura)' : ''}</label>
                  <input id="correo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} maxLength={120} />
                </div>
              </div>
            </div>
          )}

          <label className="check">
            <input type="checkbox" checked={imprimirRecibo} onChange={(e) => cambiarRecibo(e.target.checked)} />
            Imprimir recibo al cobrar
          </label>
          {carrito.some((l) => l.producto.requiereFormula) && (
            <p className="mensaje aviso">Hay medicamentos con fórmula médica en la cuenta: pídela antes de cobrar.</p>
          )}
          {error && <p className="mensaje error" role="alert">{error}</p>}
          {carrito.length > 0 && problemas.length > 0 && (
            <ul className="error-campo lista-problemas" role="alert">
              {problemas.map((m) => <li key={m}>{m}</li>)}
            </ul>
          )}
          {carrito.length > 0 && problemas.length === 0 && metodo === 'EFECTIVO' && !pagoCompleto && (
            <p className="ayuda">{recibido.trim() === '' ? 'Escribe cuánto te pagaron o toca «Exacto».' : 'Lo recibido no alcanza para el total.'}</p>
          )}
          <button type="button" className="boton-cobrar" disabled={!listo || guardando} onClick={cobrar}>
            {guardando ? 'Guardando…' : `Cobrar ${pesos(total)}`}
            <span className="solo-pc atajo">F9</span>
          </button>
          {carrito.length > 0 && (
            <button type="button" className="fantasma ancho" onClick={limpiar}>Cancelar venta</button>
          )}
        </aside>
      </div>

      {carrito.length > 0 && (
        <div className="barra-cobro solo-movil">
          <div>
            <div className="pequeno">{articulos.toLocaleString('es-CO')} {articulos === 1 ? 'artículo' : 'artículos'}</div>
            <strong>{pesos(total)}</strong>
          </div>
          <button type="button" onClick={irACobrar}>Ir a cobrar</button>
        </div>
      )}
    </div>
  );
}

/** Pide la base de caja (efectivo con que abre el cajón) la primera vez del día. */
function BaseCaja({ baseInicial, hoy }: { baseInicial: number | null; hoy: string }) {
  const [base, setBase] = useState<number | null>(baseInicial);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [omitida, setOmitida] = useState(false);
  const [guardando, iniciar] = useTransition();
  useEffect(() => {
    try { if (sessionStorage.getItem(CLAVE_SIN_BASE) === hoy) setOmitida(true); } catch { /* sin almacenamiento */ }
  }, [hoy]);

  if (base !== null) {
    return <p className="base-caja-linea pequeno suave">Base de caja hoy: <strong>{pesos(base)}</strong> · <Link href="/cierre">Cierre de caja</Link></p>;
  }
  if (omitida) return null;
  return (
    <form className="base-caja" onSubmit={(e) => {
      e.preventDefault();
      setError(null);
      iniciar(async () => {
        const r = await guardarBaseCaja(texto);
        if (r.ok) setBase(r.base); else setError(r.error);
      });
    }}>
      <div>
        <strong>¿Con cuánto efectivo abre la caja hoy?</strong>
        <p className="pequeno">Es la base: se suma al efectivo esperado en el cierre.</p>
      </div>
      <div className="fila">
        <input inputMode="numeric" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ej.: 100000" aria-label="Base de caja" />
        <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar base'}</button>
        <button type="button" className="fantasma" onClick={() => {
          setOmitida(true);
          try { sessionStorage.setItem(CLAVE_SIN_BASE, hoy); } catch { /* sin almacenamiento */ }
        }}>Ahora no</button>
      </div>
      {error && <p className="error-campo">{error}</p>}
    </form>
  );
}

/** Avisos de droguería al vender: fórmula médica y lotes vencidos. */
function Avisos({ p }: { p: ProductoVenta }) {
  if (!p.requiereFormula && !p.loteVencido) return null;
  return (
    <div className="fila" style={{ gap: '.3rem', marginTop: '.2rem' }}>
      {p.requiereFormula && <span className="etiqueta bajo">Con fórmula médica</span>}
      {p.loteVencido && <span className="etiqueta agotado">Hay un lote vencido: retíralo</span>}
    </div>
  );
}

/**
 * Guardar un producto que no está en el inventario sin salir de la venta (solo administrador).
 * Si lo que se escaneó es un código de barras, se busca en el catálogo para llenar el nombre y la foto.
 */
function NuevoRapido({ texto, margenSugerido, alCancelar, alGuardar }: {
  texto: string; margenSugerido: number; alCancelar: () => void; alGuardar: (p: ProductoVenta) => void;
}) {
  const [estado, accion, guardando] = useActionState<EstadoRapido, FormData>(crearProductoRapido, {});
  const esCodigo = /^[A-Za-z0-9._-]{4,64}$/.test(texto) && /\d{4,}/.test(texto);
  const [nombre, setNombre] = useState(esCodigo ? '' : texto.slice(0, 150));
  const [codigo, setCodigo] = useState(esCodigo ? texto : '');
  const [costo, setCosto] = useState('');
  const [margen, setMargen] = useState(textoMargen(margenSugerido));
  const [precio, setPrecio] = useState('');
  const [stock, setStock] = useState('');
  const [fotoCatalogo, setFotoCatalogo] = useState('');
  const [halladoEn, setHalladoEn] = useState<string | null>(null);
  const [fotosInternet, setFotosInternet] = useState<string[]>([]);
  const [buscandoFotos, setBuscandoFotos] = useState(false);
  const [buscandoCatalogo, setBuscandoCatalogo] = useState(esCodigo);
  const repetido = useCodigoRepetido(codigo);
  const err = (c: string) => (c === 'codigoBarras' && repetido) || estado.errores?.[c];

  // Producto recién guardado: pasa a la venta (una sola vez)
  const avisado = useRef<number | null>(null);
  useEffect(() => {
    if (estado.producto && avisado.current !== estado.producto.id) { avisado.current = estado.producto.id; alGuardar(estado.producto); }
  }, [estado.producto, alGuardar]);

  // Código escaneado: se busca en el catálogo (INVIMA / Open Food Facts) para no escribir el nombre
  useEffect(() => {
    if (!esCodigo) return;
    let vigente = true;
    buscarCatalogo(texto)
      .then((r) => {
        if (!vigente || r.error) return; // sin respuesta del catálogo: se escribe a mano
        const s = r.resultados.find((x) => x.codigoBarras === texto) ?? r.resultados[0];
        if (s) {
          setNombre((n) => n || s.nombre.slice(0, 150));
          if (s.imagenUrl) setFotoCatalogo(s.imagenUrl);
          setHalladoEn(s.fuente);
        } else {
          setHalladoEn('');
        }
      })
      .catch(() => { /* sin catálogo: se escribe a mano */ })
      .finally(() => { if (vigente) setBuscandoCatalogo(false); });
    return () => { vigente = false; };
  }, [esCodigo, texto]);

  // Sin foto en las bases abiertas: se buscan fotos en internet (Brave) y se pone la primera.
  // Si la tienda no tiene clave de Brave, queda la imagen por defecto.
  const fotosPedidas = useRef(false);
  useEffect(() => {
    if (!esCodigo || buscandoCatalogo || fotoCatalogo || fotosPedidas.current) return;
    fotosPedidas.current = true;
    setBuscandoFotos(true);
    buscarFotosInternet(nombre.trim().length >= 3 ? nombre : texto)
      .then((r) => {
        setFotosInternet(r.fotos);
        if (r.fotos[0]) setFotoCatalogo((f) => f || r.fotos[0]);
      })
      .catch(() => { /* sin fotos de internet */ })
      .finally(() => setBuscandoFotos(false));
  }, [esCodigo, buscandoCatalogo, fotoCatalogo, nombre, texto]);

  // Costo + % -> precio; precio a mano -> %
  function conCosto(c: string, m: string, desdeGanancia = false) {
    const cu = leerPesos(c);
    const g = leerMargen(m);
    if (!(cu > 0) || g === null || Number.isNaN(g)) return;
    // Con 0 % el costo no pone el precio: se recalcula el % con el precio que ya esté escrito
    if (g === 0 && !desdeGanancia) {
      const r = margenDe(cu, leerPesos(precio));
      if (r !== null && !Number.isNaN(r)) setMargen(textoMargen(Math.max(0, r)));
      return;
    }
    setPrecio(pesosParaCampo(precioConGanancia(cu, g)));
  }
  function conPrecio(t: string) {
    setPrecio(t);
    const m = margenDe(leerPesos(costo), leerPesos(t));
    if (m !== null && !Number.isNaN(m)) setMargen(textoMargen(Math.max(0, m)));
  }

  return (
    <form action={accion} className="nuevo-rapido" noValidate>
      <h2>Producto nuevo</h2>
      <p className="ayuda">
        Se guarda por unidad. Después puedes completar caja, categoría y datos de droguería en{' '}
        <Link href={`/productos/nuevo${esCodigo ? `?codigo=${encodeURIComponent(texto)}` : ''}`}>el formulario completo</Link>.
      </p>
      {estado.general && <p className="mensaje error" role="alert">{estado.general}</p>}
      {!estado.general && repetido && <p className="mensaje error" role="alert">{repetido}</p>}
      {buscandoCatalogo && <p className="ayuda">Buscando el nombre y la foto de este código…</p>}
      {!buscandoCatalogo && esCodigo && halladoEn && (
        <p className="ayuda">Nombre tomado de {halladoEn}{fotoCatalogo ? ', con su foto' : '; no trae foto, queda la imagen por defecto'}. Revisa que esté bien.</p>
      )}
      {!buscandoCatalogo && esCodigo && halladoEn === '' && (
        <p className="ayuda">No encontré este código en las bases públicas: escribe el nombre. Queda la imagen por defecto si no le tomas una foto.</p>
      )}
      <p className="ayuda">Escribe cuántas unidades hay y el precio.</p>
      <input type="hidden" name="imagenCatalogo" value={fotoCatalogo} />
      <div className="rejilla-2">
        <div style={{ gridColumn: '1 / -1' }}>
          <label htmlFor="rap-nombre">Nombre</label>
          <input id="rap-nombre" name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={150}
                 aria-invalid={!!err('nombre')} autoFocus={!esCodigo} placeholder="Ej.: Acetaminofén 500 mg tableta" />
          {err('nombre') && <p className="error-campo">{err('nombre')}</p>}
        </div>
        <div>
          <label htmlFor="rap-codigo">Código de barras</label>
          <input id="rap-codigo" name="codigoBarras" value={codigo} onChange={(e) => setCodigo(e.target.value)} maxLength={64}
                 aria-invalid={!!err('codigoBarras')} autoComplete="off" />
          {err('codigoBarras') && <p className="error-campo">{err('codigoBarras')}</p>}
        </div>
        <div>
          <label htmlFor="rap-stock">Unidades que hay ahora</label>
          <input id="rap-stock" name="stock" inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)}
                 aria-invalid={!!err('stock')} />
          {err('stock') && <p className="error-campo">{err('stock')}</p>}
        </div>
        <div>
          <label htmlFor="rap-costo">Costo por unidad</label>
          <input id="rap-costo" name="costo" inputMode="decimal" value={costo} placeholder="0"
                 onChange={(e) => { setCosto(e.target.value); conCosto(e.target.value, margen); }} aria-invalid={!!err('costo')} />
          {err('costo') && <p className="error-campo">{err('costo')}</p>}
        </div>
        <div>
          <label htmlFor="rap-margen">Ganancia (%)</label>
          <input id="rap-margen" name="margen" inputMode="decimal" value={margen}
                 onChange={(e) => { setMargen(e.target.value); conCosto(costo, e.target.value, true); }} aria-invalid={!!err('margen')} />
          {err('margen') && <p className="error-campo">{err('margen')}</p>}
        </div>
        <div style={{ gridColumn: '1 / -1' }}>
          <label htmlFor="rap-precio">Precio de venta por unidad</label>
          <input id="rap-precio" name="precioUnidad" inputMode="decimal" value={precio} onChange={(e) => conPrecio(e.target.value)}
                 aria-invalid={!!err('precioUnidad')} placeholder="Se calcula con el costo y el %, o escríbelo" />
          {err('precioUnidad') && <p className="error-campo">{err('precioUnidad')}</p>}
        </div>
      </div>
      {buscandoFotos && <p className="ayuda">Buscando fotos del producto en internet…</p>}
      {fotosInternet.length > 0 && (
        <div className="fotos-internet" role="group" aria-label="Fotos encontradas en internet">
          <p className="ayuda">Fotos de internet: toca la que corresponda, o «Ninguna» para dejar la imagen por defecto.</p>
          <div className="fila">
            {fotosInternet.map((f, i) => (
              <button key={f} type="button" className={`foto-opcion${fotoCatalogo === f ? ' elegida' : ''}`}
                      aria-pressed={fotoCatalogo === f} onClick={() => setFotoCatalogo(f)}>
                <img src={f} alt={`Opción ${i + 1}`} referrerPolicy="no-referrer" />
              </button>
            ))}
            <button type="button" className={`foto-opcion ninguna${fotoCatalogo === '' ? ' elegida' : ''}`}
                    aria-pressed={fotoCatalogo === ''} onClick={() => setFotoCatalogo('')}>Ninguna</button>
          </div>
        </div>
      )}
      <SelectorImagen key={fotoCatalogo} actual={fotoCatalogo || null} error={err('imagen')} />
      <div className="acciones-form">
        <button type="submit" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar y vender'}</button>
        <button type="button" className="secundario" onClick={alCancelar}>Cancelar</button>
      </div>
    </form>
  );
}
