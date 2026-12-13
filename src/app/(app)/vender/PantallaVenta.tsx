'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buscarParaVenta, registrarVenta } from './acciones';
import type { LineaCarrito, MetodoPago, ProductoVenta } from './tipos';
import { multiplicar, pesos, plural, stockLegible } from '@/lib/numeros';
import { EscanerCodigo } from '@/components/EscanerCodigo';
import { Miniatura } from '@/components/Miniatura';

type Linea = LineaCarrito & { producto: ProductoVenta; texto: string };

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

function precioDe(l: { producto: ProductoVenta; presentacion: 'UNIDAD' | 'CAJA' }): number {
  return (l.presentacion === 'CAJA' ? l.producto.precioCaja : l.producto.precioUnidad) ?? 0;
}

const CLAVE_RECIBO = 'nn-tienda:imprimir-recibo';

export function PantallaVenta({ reciboAutomatico = false }: { reciboAutomatico?: boolean }) {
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
  const buscador = useRef<HTMLInputElement>(null);
  const ultimaBusqueda = useRef(0);

  const agregar = useCallback((p: ProductoVenta, presentacion: 'UNIDAD' | 'CAJA') => {
    setCarrito((c) => {
      const i = c.findIndex((l) => l.productoId === p.id && l.presentacion === presentacion);
      if (i >= 0) {
        const copia = [...c];
        const cantidad = copia[i].cantidad + 1000;
        copia[i] = { ...copia[i], cantidad, texto: String(cantidad / 1000) };
        return copia;
      }
      return [...c, { productoId: p.id, presentacion, cantidad: 1000, texto: '1', producto: p }];
    });
    setTexto('');
    setResultados([]);
    setError(null);
    buscador.current?.focus();
  }, []);

  const buscar = useCallback(async (t: string, alEnter = false) => {
    const n = ++ultimaBusqueda.current;
    if (!t.trim()) { setResultados([]); return; }
    setBuscando(true);
    try {
      const r = await buscarParaVenta(t);
      if (n !== ultimaBusqueda.current) return; // llegó una búsqueda más nueva
      // Lector de códigos (o Enter) con un único resultado: se agrega directo
      if (alEnter && r.length === 1) {
        const p = r[0];
        agregar(p, p.coincideCaja || !p.vendePorUnidad ? 'CAJA' : 'UNIDAD');
        return;
      }
      setResultados(r);
    } finally {
      if (n === ultimaBusqueda.current) setBuscando(false);
    }
  }, [agregar]);

  // Busca mientras se escribe, con una pequeña pausa para no consultar en cada tecla
  useEffect(() => {
    const t = setTimeout(() => { if (texto.trim().length >= 2) buscar(texto); }, 250);
    return () => clearTimeout(t);
  }, [texto, buscar]);

  const total = useMemo(
    () => carrito.reduce((s, l) => s + (Number.isNaN(l.cantidad) ? 0 : multiplicar(precioDe(l), l.cantidad)), 0),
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
        lineas: carrito.map(({ productoId, presentacion, cantidad }) => ({ productoId, presentacion, cantidad })),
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
          {!buscando && texto.trim().length >= 2 && resultados.length === 0 && (
            <p className="suave">No se encontró ningún producto disponible con «{texto}».</p>
          )}
          {resultados.map((p) => (
            <div key={p.id} className="resultado">
              <div className="con-foto">
                <Miniatura producto={p} tamano={44} />
                <div>
                  <div className="nombre">{p.nombre}</div>
                  <div className="pequeno suave">Hay {stockLegible(p.stock, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}</div>
                  <Avisos p={p} />
                </div>
              </div>
              <div className="fila">
                {p.vendePorUnidad && p.precioUnidad !== null && (
                  <button type="button" className="chico" onClick={() => agregar(p, 'UNIDAD')}>
                    {p.unidadMedida === 'UND' ? 'Unidad' : p.unidadMedida.toLowerCase()} {pesos(p.precioUnidad)}
                  </button>
                )}
                {p.unidadesPorCaja && p.precioCaja !== null && p.stock >= p.unidadesPorCaja * 1000 && (
                  <button type="button" className="chico secundario" onClick={() => agregar(p, 'CAJA')}>
                    {p.nombreEmpaque} x{p.unidadesPorCaja} {pesos(p.precioCaja)}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="panel carrito" aria-label="Cuenta actual">
        <h2>Cuenta</h2>
        {carrito.length === 0 && <p className="vacio">Busca o escanea un producto para empezar.</p>}
        {carrito.map((l, i) => {
          const granel = l.producto.unidadMedida !== 'UND' && l.presentacion === 'UNIDAD';
          const nombrePres = l.presentacion === 'CAJA'
            ? `${l.producto.nombreEmpaque} x${l.producto.unidadesPorCaja}`
            : granel ? l.producto.unidadMedida.toLowerCase() : 'und';
          return (
            <div key={`${l.productoId}-${l.presentacion}`} className="linea">
              <div className="con-foto">
                <Miniatura producto={l.producto} tamano={36} />
                <div>
                  <strong>{l.producto.nombre}</strong>
                  <div className="pequeno suave">{pesos(precioDe(l))} / {nombrePres}</div>
                  <Avisos p={l.producto} />
                </div>
              </div>
              <div className="num">{Number.isNaN(l.cantidad) ? '—' : pesos(multiplicar(precioDe(l), l.cantidad))}</div>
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
