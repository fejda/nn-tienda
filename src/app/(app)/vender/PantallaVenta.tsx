'use client';

import { useActionState, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buscarParaVenta, registrarVenta } from './acciones';
import type { LineaCarrito, MetodoPago, ProductoVenta } from './tipos';
import { multiplicar, pesos, plural, stockLegible } from '@/lib/numeros';
import { EscanerCodigo } from '@/components/EscanerCodigo';
import { Miniatura } from '@/components/Miniatura';
import { SelectorImagen } from '@/components/SelectorImagen';
import { crearProductoRapido, type EstadoRapido } from '../productos/acciones';
import { buscarCatalogo, buscarFotosInternet } from '../productos/catalogo-acciones';
import { leerMargen, margenDe, pesosParaCampo, precioConGanancia, textoMargen } from '@/lib/ganancia';

type Linea = LineaCarrito & { clave: number; producto: ProductoVenta; texto: string; textoPrecio: string };

/** El producto escaneado o elegido: se ve con su foto y ahí se pone el precio y la cantidad. */
type Elegido = { producto: ProductoVenta; presentacion: 'UNIDAD' | 'CAJA'; textoPrecio: string; textoCantidad: string };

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
function precioNormal(p: ProductoVenta, presentacion: 'UNIDAD' | 'CAJA'): number | null {
  return presentacion === 'CAJA' ? p.precioCaja : p.precioUnidad;
}

/** Nombre corto de la presentación: "und", "kg", "caja x10" */
function nombrePresentacion(p: ProductoVenta, presentacion: 'UNIDAD' | 'CAJA'): string {
  if (presentacion === 'CAJA') return `${p.nombreEmpaque} x${p.unidadesPorCaja}`;
  return p.unidadMedida === 'UND' ? 'und' : p.unidadMedida.toLowerCase();
}

const CLAVE_RECIBO = 'nn-tienda:imprimir-recibo';

type PropsVenta = { reciboAutomatico?: boolean; esAdmin?: boolean; margenSugerido?: number };

export function PantallaVenta({ reciboAutomatico = false, esAdmin = false, margenSugerido = 30 }: PropsVenta) {
  const router = useRouter();
  const [texto, setTexto] = useState('');
  const [documento, setDocumento] = useState('');
  // Recordar en este equipo si se imprime el recibo al cobrar (empieza con lo de Datos de la tienda)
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
  const [buscando, setBuscando] = useState(false);
  const [carrito, setCarrito] = useState<Linea[]>([]);
  const [metodo, setMetodo] = useState<MetodoPago>('EFECTIVO');
  const [recibido, setRecibido] = useState('');
  const [cliente, setCliente] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [camara, setCamara] = useState(false);
  const [hecha, setHecha] = useState<{ ventaId: number; total: number; vueltas: number } | null>(null);
  const [guardando, iniciar] = useTransition();
  const [elegido, setElegido] = useState<Elegido | null>(null);
  const [creando, setCreando] = useState<string | null>(null); // texto buscado que no está en el inventario
  const buscador = useRef<HTMLInputElement>(null);
  const campoCantidad = useRef<HTMLInputElement>(null);
  const ultimaBusqueda = useRef(0);

  /** Muestra el producto con su foto para poner el precio y la cantidad antes de agregarlo. */
  const elegir = useCallback((p: ProductoVenta, presentacion: 'UNIDAD' | 'CAJA') => {
    setElegido({ producto: p, presentacion, textoPrecio: precioTexto(precioNormal(p, presentacion)), textoCantidad: '1' });
    setCreando(null);
    setTexto('');
    setResultados([]);
    setError(null);
    setTimeout(() => { campoCantidad.current?.focus(); campoCantidad.current?.select(); }, 0);
  }, []);

  function agregarElegido() {
    if (!elegido || problemaElegido) return;
    const { producto: p, presentacion } = elegido;
    const precio = leerPesos(elegido.textoPrecio);
    const cantidad = leerCantidad(elegido.textoCantidad);
    setCarrito((c) => {
      // El mismo producto, con la misma presentación y el mismo precio, se suma a la línea que ya está
      const i = c.findIndex((l) => l.productoId === p.id && l.presentacion === presentacion && l.precio === precio);
      if (i >= 0) {
        const copia = [...c];
        const total = (Number.isNaN(copia[i].cantidad) ? 0 : copia[i].cantidad) + cantidad;
        copia[i] = { ...copia[i], cantidad: total, texto: String(total / 1000).replace('.', ',') };
        return copia;
      }
      return [...c, { clave: siguienteClave++, productoId: p.id, presentacion, cantidad, texto: elegido.textoCantidad.trim(),
        precio, textoPrecio: elegido.textoPrecio.trim(), producto: p }];
    });
    setElegido(null);
    setTimeout(() => buscador.current?.focus(), 0);
  }

  const buscar = useCallback(async (t: string, alEnter = false) => {
    const n = ++ultimaBusqueda.current;
    if (!t.trim()) { setResultados([]); return; }
    setBuscando(true);
    try {
      const r = await buscarParaVenta(t);
      if (n !== ultimaBusqueda.current) return; // llegó una búsqueda más nueva
      // Lector de códigos (o Enter) con un único resultado: se agrega directo
      if (alEnter && r.length === 1 && !r[0].agotado) {
        const p = r[0];
        elegir(p, p.coincideCaja || !p.vendePorUnidad ? 'CAJA' : 'UNIDAD');
        return;
      }
      // Código de barras que no está en el inventario: el administrador pasa directo a guardarlo,
      // con el nombre y la foto que traiga el catálogo (o la imagen por defecto)
      if (alEnter && r.length === 0 && esAdmin && /^\d{8,14}$/.test(t.trim())) {
        setResultados([]);
        setCreando(t.trim());
        return;
      }
      setResultados(r);
    } finally {
      if (n === ultimaBusqueda.current) setBuscando(false);
    }
  }, [elegir, esAdmin]);

  // Busca mientras se escribe, con una pequeña pausa para no consultar en cada tecla
  useEffect(() => {
    const t = setTimeout(() => { if (texto.trim().length >= 2) buscar(texto); }, 250);
    return () => clearTimeout(t);
  }, [texto, buscar]);

  const total = useMemo(
    () => carrito.reduce((s, l) => s + (Number.isNaN(l.cantidad) || Number.isNaN(l.precio) ? 0 : multiplicar(l.precio, l.cantidad)), 0),
    [carrito],
  );
  const pagado = metodo === 'EFECTIVO' ? leerPesos(recibido) : total;
  const vueltas = Number.isNaN(pagado) ? NaN : pagado - total;
  // Problemas que se ven antes de cobrar, con el producto y el motivo exactos
  const problemas = useMemo(() => {
    const lista: string[] = [];
    const pedido = new Map<number, number>(); // unidades pedidas por producto
    for (const l of carrito) {
      const porPieza = l.producto.unidadMedida === 'UND' || l.presentacion === 'CAJA';
      if (l.textoPrecio.trim() === '') lista.push(`Escribe el precio de "${l.producto.nombre}".`);
      else if (Number.isNaN(l.precio) || l.precio <= 0) {
        lista.push(`El precio de "${l.producto.nombre}" no es válido: escribe solo cifras, mayor que 0 (escribiste ${l.textoPrecio}).`);
      }
      if (l.texto.trim() === '') lista.push(`Escribe la cantidad de "${l.producto.nombre}".`);
      else if (Number.isNaN(l.cantidad)) {
        lista.push(`La cantidad de "${l.producto.nombre}" no es válida: escribe un número mayor que 0 (escribiste ${l.texto}).`);
      } else if (porPieza && l.cantidad % 1000 !== 0) {
        lista.push(`"${l.producto.nombre}" va en números enteros (una botella, un paquete…); escribiste ${l.texto}.`);
      } else {
        const unidades = l.presentacion === 'CAJA' ? l.cantidad * (l.producto.unidadesPorCaja ?? 1) : l.cantidad;
        pedido.set(l.productoId, (pedido.get(l.productoId) ?? 0) + unidades);
      }
    }
    for (const [id, unidades] of pedido) {
      const p = carrito.find((l) => l.productoId === id)!.producto;
      if (unidades > p.stock) {
        const legible = (m: number) => stockLegible(m, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque);
        lista.push(`No alcanza "${p.nombre}": la cuenta pide ${legible(unidades)} y solo hay ${legible(p.stock)}.`);
      }
    }
    if (metodo === 'EFECTIVO' && recibido.trim() !== '' && Number.isNaN(pagado)) {
      lista.push(`"${recibido}" no es un valor válido en Recibido. Escribe solo cifras, por ejemplo 20000.`);
    }
    return lista;
  }, [carrito, metodo, recibido, pagado]);
  const listo = carrito.length > 0 && problemas.length === 0 && !Number.isNaN(vueltas) && vueltas >= 0;

  // Lo que está mal en el producto elegido, antes de agregarlo
  const problemaElegido = useMemo(() => {
    if (!elegido) return null;
    const p = elegido.producto;
    const precio = leerPesos(elegido.textoPrecio);
    const cantidad = leerCantidad(elegido.textoCantidad);
    const porPieza = p.unidadMedida === 'UND' || elegido.presentacion === 'CAJA';
    if (elegido.textoPrecio.trim() === '') return 'Escribe el precio.';
    if (Number.isNaN(precio) || precio <= 0) return `El precio no es válido: escribe solo cifras, mayor que 0 (escribiste ${elegido.textoPrecio}).`;
    if (elegido.textoCantidad.trim() === '') return 'Escribe la cantidad.';
    if (Number.isNaN(cantidad)) return `La cantidad no es válida: escribe un número mayor que 0 (escribiste ${elegido.textoCantidad}).`;
    if (porPieza && cantidad % 1000 !== 0) return 'La cantidad va en números enteros.';
    const unidades = elegido.presentacion === 'CAJA' ? cantidad * (p.unidadesPorCaja ?? 1) : cantidad;
    const yaEnCuenta = carrito.filter((l) => l.productoId === p.id && !Number.isNaN(l.cantidad))
      .reduce((s, l) => s + (l.presentacion === 'CAJA' ? l.cantidad * (p.unidadesPorCaja ?? 1) : l.cantidad), 0);
    if (unidades + yaEnCuenta > p.stock) {
      const legible = (m: number) => stockLegible(m, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque);
      return yaEnCuenta > 0
        ? `No alcanza: hay ${legible(p.stock)} y ya tienes ${legible(yaEnCuenta)} en la cuenta.`
        : `No alcanza: hay ${legible(p.stock)}.`;
    }
    return null;
  }, [elegido, carrito]);

  function cambiarPrecio(i: number, t: string) {
    setCarrito((c) => c.map((l, j) => (j === i ? { ...l, textoPrecio: t, precio: leerPesos(t) } : l)));
  }

  function cambiarCantidad(i: number, t: string) {
    setCarrito((c) => c.map((l, j) => (j === i ? { ...l, texto: t, cantidad: leerCantidad(t) } : l)));
  }
  function sumar(i: number, delta: number) {
    setCarrito((c) => c.map((l, j) => {
      if (j !== i) return l;
      const cantidad = Math.max(1000, (Number.isNaN(l.cantidad) ? 1000 : l.cantidad) + delta * 1000);
      return { ...l, cantidad, texto: String(cantidad / 1000).replace('.', ',') };
    }));
  }
  function quitar(i: number) { setCarrito((c) => c.filter((_, j) => j !== i)); }

  function cobrar() {
    setError(null);
    iniciar(async () => {
      const r = await registrarVenta({
        // El cajero no manda precio: el servidor cobra el guardado. Solo el administrador lo cambia.
        lineas: carrito.map(({ productoId, presentacion, cantidad, precio }) =>
          ({ productoId, presentacion, cantidad, ...(esAdmin ? { precio } : {}) })),
        metodoPago: metodo,
        montoPagado: metodo === 'EFECTIVO' ? pagado : total,
        cliente,
        clienteDocumento: documento,
      });
      if (r.ok) {
        setCarrito([]); setRecibido(''); setCliente(''); setDocumento(''); setMetodo('EFECTIVO');
        if (imprimirRecibo) {
          // El recibo se abre listo para imprimir y desde ahí se vuelve a vender
          router.push(`/cuentas/${r.ventaId}/recibo?imprimir=1&nueva=1`);
          return;
        }
        setHecha({ ventaId: r.ventaId, total: r.total, vueltas: r.vueltas });
      } else {
        setError(r.error);
      }
    });
  }

  if (hecha) {
    return (
      <div className="panel contenido-angosto" style={{ margin: '0 auto', textAlign: 'center' }}>
        <h1>Venta registrada</h1>
        <p className="total-grande" style={{ justifyContent: 'center', gap: '.5rem' }}>Total {pesos(hecha.total)}</p>
        {hecha.vueltas > 0 && <p className="vueltas" style={{ justifyContent: 'center' }}>Vueltas: <strong>{pesos(hecha.vueltas)}</strong></p>}
        <div className="acciones-form" style={{ justifyContent: 'center' }}>
          <button type="button" className="grande" onClick={() => { setHecha(null); setTimeout(() => buscador.current?.focus(), 0); }}>
            Nueva venta
          </button>
          <Link className="boton secundario" href={`/cuentas/${hecha.ventaId}/recibo?imprimir=1`}>Imprimir recibo</Link>
          <a className="boton secundario" href={`/cuentas/${hecha.ventaId}/recibo/pdf`} target="_blank" rel="noopener">Recibo en PDF</a>
          <Link className="boton secundario" href={`/cuentas/${hecha.ventaId}`}>Ver cuenta</Link>
        </div>
      </div>
    );
  }

  const opcionesPago = [5_000, 10_000, 20_000, 50_000, 100_000].map((v) => v * 100).filter((v) => v >= total);

  return (
    <div className="venta">
      <section className="panel">
        <h1>Vender</h1>
        <div className="fila">
          <input
            ref={buscador}
            autoFocus
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(texto, true); } }}
            placeholder="Nombre o código de barras"
            aria-label="Buscar producto"
            enterKeyHint="search"
            autoComplete="off"
            style={{ flex: 1 }}
          />
          <button type="button" className="secundario" onClick={() => setCamara((v) => !v)}>
            {camara ? 'Cerrar cámara' : 'Cámara'}
          </button>
        </div>
        {camara && (
          <EscanerCodigo
            alLeer={(c) => { setCamara(false); setTexto(c); buscar(c, true); }}
            alCerrar={() => setCamara(false)}
          />
        )}

        <div className="resultados" aria-live="polite">
          {buscando && resultados.length === 0 && <p className="suave">Buscando…</p>}
          {!buscando && texto.trim().length >= 2 && resultados.length === 0 && !creando && (
            <div className="no-encontrado">
              <p className="suave">«{texto}» no está en el inventario.</p>
              {esAdmin
                ? <button type="button" onClick={() => setCreando(texto.trim())}>Guardar como producto nuevo</button>
                : <p className="ayuda">Pídele al administrador que lo agregue en Productos.</p>}
            </div>
          )}
          {resultados.map((p) => (
            <div key={p.id} className="resultado">
              <div className="con-foto">
                <Miniatura producto={p} tamano={44} />
                <div>
                  <div className="nombre">{p.nombre}</div>
                  <div className="pequeno suave">
                    {p.agotado ? 'Ya está en el inventario, pero se agotó' : `Hay ${stockLegible(p.stock, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}`}
                  </div>
                  {p.agotado && <span className="etiqueta agotado">Agotado</span>}
                  <Avisos p={p} />
                </div>
              </div>
              {p.agotado ? (
                esAdmin && <Link className="boton secundario chico" href={`/productos/${p.id}`}>Sumar mercancía</Link>
              ) : (
              <div className="fila">
                {p.vendePorUnidad && p.precioUnidad !== null && (
                  <button type="button" className="chico" onClick={() => elegir(p, 'UNIDAD')}>
                    {p.unidadMedida === 'UND' ? 'Unidad' : p.unidadMedida.toLowerCase()} {pesos(p.precioUnidad)}
                  </button>
                )}
                {p.unidadesPorCaja && p.precioCaja !== null && p.stock >= p.unidadesPorCaja * 1000 && (
                  <button type="button" className="chico secundario" onClick={() => elegir(p, 'CAJA')}>
                    {p.nombreEmpaque} x{p.unidadesPorCaja} {pesos(p.precioCaja)}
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
                       alGuardar={(p) => { setCreando(null); elegir(p, 'UNIDAD'); }} />
        )}

        {elegido && (
          <div className="producto-elegido" aria-live="polite">
            <div className="con-foto">
              <Miniatura producto={elegido.producto} tamano={96} />
              <div>
                <div className="nombre-grande">{elegido.producto.nombre}</div>
                <div className="suave">
                  Hay {stockLegible(elegido.producto.stock, elegido.producto.unidadMedida, elegido.producto.unidadesPorCaja, elegido.producto.nombreEmpaque)}
                </div>
                <Avisos p={elegido.producto} />
              </div>
            </div>
            <form className="rejilla-3" onSubmit={(e) => { e.preventDefault(); agregarElegido(); }}>
              {elegido.producto.vendePorUnidad && elegido.producto.unidadesPorCaja && elegido.producto.precioCaja !== null && elegido.producto.precioUnidad !== null ? (
                <div>
                  <label htmlFor="presentacion">Se vende por</label>
                  <select id="presentacion" value={elegido.presentacion}
                          onChange={(e) => {
                            const pres = e.target.value as 'UNIDAD' | 'CAJA';
                            setElegido({ ...elegido, presentacion: pres, textoPrecio: precioTexto(precioNormal(elegido.producto, pres)) });
                          }}>
                    <option value="UNIDAD">Unidad</option>
                    <option value="CAJA">{elegido.producto.nombreEmpaque} x{elegido.producto.unidadesPorCaja}</option>
                  </select>
                </div>
              ) : null}
              <div>
                <label htmlFor="precio-elegido">Precio por {nombrePresentacion(elegido.producto, elegido.presentacion)}</label>
                {esAdmin ? (
                  <input id="precio-elegido" inputMode="decimal" value={elegido.textoPrecio}
                         onChange={(e) => setElegido({ ...elegido, textoPrecio: e.target.value })} />
                ) : (
                  <input id="precio-elegido" value={pesos(leerPesos(elegido.textoPrecio))} readOnly
                         title="Solo el administrador puede cambiar el precio" />
                )}
              </div>
              <div>
                <label htmlFor="cantidad-elegido">Cantidad</label>
                <input id="cantidad-elegido" ref={campoCantidad} inputMode={elegido.producto.unidadMedida === 'UND' || elegido.presentacion === 'CAJA' ? 'numeric' : 'decimal'}
                       value={elegido.textoCantidad} onChange={(e) => setElegido({ ...elegido, textoCantidad: e.target.value })} />
              </div>
              <div className="acciones-form" style={{ gridColumn: '1 / -1' }}>
                <button type="submit" disabled={!!problemaElegido}>
                  Agregar{!problemaElegido ? ` ${pesos(multiplicar(leerPesos(elegido.textoPrecio), leerCantidad(elegido.textoCantidad)))}` : ''}
                </button>
                <button type="button" className="secundario" onClick={() => { setElegido(null); buscador.current?.focus(); }}>Cancelar</button>
              </div>
              {problemaElegido && <p className="error-campo" style={{ gridColumn: '1 / -1' }}>{problemaElegido}</p>}
            </form>
          </div>
        )}
      </section>

      <section className="panel carrito" aria-label="Cuenta actual">
        <h2>Cuenta</h2>
        {carrito.length === 0 && <p className="vacio">Busca o escanea un producto para empezar.</p>}
        {carrito.map((l, i) => {
          const granel = l.producto.unidadMedida !== 'UND' && l.presentacion === 'UNIDAD';
          const nombrePres = nombrePresentacion(l.producto, l.presentacion);
          const normal = precioNormal(l.producto, l.presentacion);
          return (
            <div key={l.clave} className="linea">
              <div className="con-foto">
                <Miniatura producto={l.producto} tamano={36} />
                <div>
                  <strong>{l.producto.nombre}</strong>
                  <div className="precio-linea pequeno">
                    {esAdmin ? (
                      <>
                        <span className="suave">$</span>
                        <input value={l.textoPrecio} onChange={(e) => cambiarPrecio(i, e.target.value)} inputMode="decimal"
                               aria-label={`Precio de ${l.producto.nombre}`} aria-invalid={Number.isNaN(l.precio) || l.precio <= 0} />
                      </>
                    ) : (
                      <span>{pesos(l.precio)}</span>
                    )}
                    <span className="suave">/ {nombrePres}</span>
                  </div>
                  {normal !== null && !Number.isNaN(l.precio) && l.precio !== normal && (
                    <div className="pequeno suave">Precio normal {pesos(normal)}</div>
                  )}
                  <Avisos p={l.producto} />
                </div>
              </div>
              <div className="num">{Number.isNaN(l.cantidad) || Number.isNaN(l.precio) ? '—' : pesos(multiplicar(l.precio, l.cantidad))}</div>
              <div className="controles">
                {!granel && <button type="button" className="secundario chico" aria-label="Uno menos" onClick={() => sumar(i, -1)}>−</button>}
                <input
                  value={l.texto}
                  onChange={(e) => cambiarCantidad(i, e.target.value)}
                  inputMode={granel ? 'decimal' : 'numeric'}
                  aria-label={`Cantidad de ${l.producto.nombre}`}
                  aria-invalid={Number.isNaN(l.cantidad) || ((!granel) && l.cantidad % 1000 !== 0)}
                />
                {!granel && <button type="button" className="secundario chico" aria-label="Uno más" onClick={() => sumar(i, 1)}>+</button>}
                <span className="pequeno suave">{l.presentacion === 'CAJA' ? plural(l.producto.nombreEmpaque) : nombrePres}</span>
              </div>
              <div><button type="button" className="secundario chico" onClick={() => quitar(i)}>Quitar</button></div>
            </div>
          );
        })}

        <div className="total-grande"><span>Total</span><span>{pesos(total)}</span></div>

        {carrito.length > 0 && (
          <>
            <label htmlFor="metodo">Forma de pago</label>
            <select id="metodo" value={metodo} onChange={(e) => setMetodo(e.target.value as MetodoPago)}>
              <option value="EFECTIVO">Efectivo</option>
              <option value="TRANSFERENCIA">Transferencia (Nequi, Daviplata…)</option>
              <option value="TARJETA">Tarjeta</option>
            </select>

            {metodo === 'EFECTIVO' && (
              <>
                <label htmlFor="recibido">Recibido</label>
                <input id="recibido" inputMode="numeric" value={recibido} onChange={(e) => setRecibido(e.target.value)} placeholder="Ej.: 20000" />
                <div className="pagos-rapidos">
                  <button type="button" className="secundario chico" onClick={() => setRecibido(String(total / 100))}>Exacto</button>
                  {opcionesPago.slice(0, 4).map((v) => (
                    <button key={v} type="button" className="secundario chico" onClick={() => setRecibido(String(v / 100))}>{pesos(v)}</button>
                  ))}
                </div>
                {!Number.isNaN(vueltas) && recibido !== '' && (
                  <div className="vueltas">
                    <span>{vueltas >= 0 ? 'Vueltas' : 'Falta'}</span>
                    <strong>{pesos(Math.abs(vueltas))}</strong>
                  </div>
                )}
              </>
            )}

            <div className="rejilla-2">
              <div>
                <label htmlFor="cliente">Cliente (opcional, sale en el recibo)</label>
                <input id="cliente" value={cliente} onChange={(e) => setCliente(e.target.value)} maxLength={120} />
              </div>
              <div>
                <label htmlFor="documento">Cédula o NIT del cliente (opcional)</label>
                <input id="documento" value={documento} onChange={(e) => setDocumento(e.target.value)} maxLength={30} inputMode="numeric" />
              </div>
            </div>
            <label className="check">
              <input type="checkbox" checked={imprimirRecibo} onChange={(e) => cambiarRecibo(e.target.checked)} />
              Imprimir recibo de compra al cobrar
            </label>
            {carrito.some((l) => l.producto.requiereFormula) && (
              <p className="mensaje aviso">Esta cuenta tiene medicamentos que se venden con fórmula médica: pídela antes de cobrar.</p>
            )}

            {error && <p className="mensaje error" role="alert" style={{ marginTop: '1rem' }}>{error}</p>}
            {problemas.length > 0 && (
              <ul className="error-campo" role="alert" style={{ paddingLeft: '1.1rem' }}>
                {problemas.map((m) => <li key={m}>{m}</li>)}
              </ul>
            )}
            {problemas.length === 0 && metodo === 'EFECTIVO' && recibido.trim() === '' && (
              <p className="ayuda">Escribe cuánto te pagaron, o toca «Exacto».</p>
            )}
            <div className="acciones-form">
              <button type="button" className="grande" disabled={!listo || guardando} onClick={cobrar}>
                {guardando ? 'Guardando…' : `Cobrar ${pesos(total)}`}
              </button>
              <button type="button" className="secundario" onClick={() => { setCarrito([]); setError(null); }}>Cancelar venta</button>
            </div>
          </>
        )}
      </section>
    </div>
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
  const err = (c: string) => estado.errores?.[c];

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
  function conCosto(c: string, m: string) {
    const cu = leerPesos(c);
    const g = leerMargen(m);
    if (cu > 0 && g !== null && !Number.isNaN(g)) setPrecio(pesosParaCampo(precioConGanancia(cu, g)));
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
                 onChange={(e) => { setMargen(e.target.value); conCosto(costo, e.target.value); }} aria-invalid={!!err('margen')} />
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
