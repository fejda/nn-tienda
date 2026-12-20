import { leerFecha, leerNumeroFlexible } from './numeros.ts';
import type { EncabezadoFactura, FacturaLeida, FilaFactura } from './tipos.ts';

/**
 * Convierte el TEXTO de una factura (sacado de un PDF o de una foto) en líneas de productos.
 *
 * Las facturas no tienen un formato único, así que se buscan pistas:
 *   - en cada renglón, tres números donde cantidad × valor unitario ≈ valor total
 *     (también si el total trae IVA del 5 % o 19 %);
 *   - si no, "cantidad al inicio ... total al final";
 *   - un código de barras (8 a 14 dígitos), el lote y la fecha de vencimiento si aparecen.
 * Todo lo que salga de aquí lo revisa la persona antes de guardar.
 */

const NO_ES_PRODUCTO = new RegExp(
  [
    'sub\\s*-?\\s*total', '\\btotal', '\\biva\\b', 'impuesto', 'retenci', 'rete\\s*(fuente|ica|iva)', '\\bnit\\b',
    'factura', '\\bfecha', 'tel[eé]fono', '\\btel\\b', 'direcci', 'ciudad', 'resoluci', '\\bcufe', 'vendedor',
    'cliente', 'forma de pago', 'p[aá]gina', 'son:', 'en letras', 'cambio', 'efectivo', 'autoriza', 'r[eé]gimen',
    'correo', 'e-?mail', 'www\\.', 'http', 'gracias', 'firma', 'recibido', 'descuento\\s+total', 'saldo',
  ].join('|'),
  'i',
);

const FECHA = String.raw`(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}|\d{4}[\/.-]\d{1,2}(?:[\/.-]\d{1,2})?|\d{1,2}[\/.-]\d{4}|[A-Za-z]{3,10}[-\/. ]\d{2,4})`;
const RE_VENCE = new RegExp(String.raw`\b(?:f\.?\s*)?(?:venc(?:e|imiento|\.)?|vto\.?|exp(?:ira(?:ci[oó]n)?)?\.?|f\.\s*v\.?)\s*:?\s*` + FECHA, 'i');
const RE_LOTE = /\b(?:lote|lot|lt)\.?\s*(?:no\.?|n[°º])?\s*[:#]?\s*([A-Za-z0-9][A-Za-z0-9\-/]{1,30})/i;
const RE_FECHA_SUELTA = new RegExp(String.raw`(?:^|\s)` + FECHA + String.raw`(?=\s|$)`);

const esNumero = (tok: string) => /^\$?\(?[\d.,]+\)?$/.test(tok) && /\d/.test(tok);
const esPorcentaje = (tok: string) => /^[\d.,]+%$/.test(tok);
const esCodigo = (tok: string) => /^\d{8,14}$/.test(tok);
const esReferenciaInicial = (tok: string) => /^\d{5,7}$/.test(tok) || /^[A-Za-z]{1,3}-?\d{3,}$/.test(tok);

const cerca = (a: number, b: number) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.015);

/** Lee una línea. Devuelve null si no parece un producto. */
export function leerLineaProducto(linea: string): FilaFactura | null {
  let t = linea.replace(/[|¦]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length < 4 || NO_ES_PRODUCTO.test(t)) return null;

  let lote: string | null = null;
  let vencimiento: string | null = null;
  const mLote = t.match(RE_LOTE);
  if (mLote) { lote = mLote[1].toUpperCase(); t = t.replace(mLote[0], ' '); }
  const mVence = t.match(RE_VENCE);
  if (mVence) { vencimiento = leerFecha(mVence[1]); t = t.replace(mVence[0], ' '); }
  if (!vencimiento) {
    const suelta = t.match(RE_FECHA_SUELTA);
    if (suelta && /[\/-]/.test(suelta[1])) {
      const f = leerFecha(suelta[1]);
      // Una fecha suelta en el renglón de un producto casi siempre es el vencimiento
      if (f && f >= `${new Date().getFullYear() - 1}-01-01`) { vencimiento = f; t = t.replace(suelta[1], ' '); }
    }
  }

  const tokens = t.split(' ').filter(Boolean);
  let codigo: string | null = null;
  let indiceCodigo = -1;
  const numeros: Numero[] = [];
  tokens.forEach((tok, i) => {
    const limpio = tok.replace(/[;:]$/, '');
    if (indiceCodigo < 0 && (esCodigo(limpio) || (i === 0 && esReferenciaInicial(limpio) && tokens.length > 2))) {
      codigo = limpio;
      indiceCodigo = i;
      return;
    }
    if (esNumero(limpio)) {
      const v = leerNumeroFlexible(limpio);
      if (Number.isFinite(v)) {
        // "500 mg", "x 30", "por 100": esos números son parte del nombre, no la cantidad ni el precio
        const sig = (tokens[i + 1] ?? '').toLowerCase();
        const ant = (tokens[i - 1] ?? '').toLowerCase();
        const descriptivo = UNIDADES.test(sig) || /^(x|por|de)$/.test(ant);
        numeros.push({ i, v, entero: Number.isInteger(v), descriptivo });
      }
    }
  });

  const elegido = buscarTrio(numeros.filter((n) => !n.descriptivo)) ?? buscarTrio(numeros);
  let usados: number[];
  let q: number, u: number | null, total: number;
  if (elegido) {
    ({ q, u, t: total } = elegido);
    usados = [elegido.iq, elegido.iu, elegido.it];
  } else {
    // "cantidad ... total": cantidad como primer dato del renglón, total al final
    const primero = numeros[0];
    const ultimo = numeros[numeros.length - 1];
    const alInicio = primero && primero.i === (indiceCodigo === 0 ? 1 : 0);
    if (!primero || numeros.length < 2 || !alInicio || !primero.entero || primero.v <= 0 || primero.v > 9999
        || ultimo.v <= primero.v) return null;
    q = primero.v;
    total = ultimo.v;
    u = Math.round((ultimo.v / primero.v) * 100) / 100;
    usados = [primero.i, ultimo.i];
  }

  // La descripción: lo que va antes del precio, sin la cantidad ni el código
  const corte = Math.min(...usados.slice(1));
  const desc = tokens
    .filter((tok, i) => i < corte && i !== indiceCodigo && i !== usados[0] && !esPorcentaje(tok))
    .join(' ')
    .replace(/^[\s\-–.,:;*]+|[\s\-–,:;*]+$/g, '')
    .replace(/\s+(x|por)$/i, '')
    .trim();
  if ((desc.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) ?? []).length < 3) return null;
  return { descripcion: desc.slice(0, 200), codigo, cantidad: q, costoUnitario: u, total, lote, vencimiento };
}

type Numero = { i: number; v: number; entero: boolean; descriptivo: boolean };

const UNIDADES = /^(mg|mcg|µg|ug|g|gr|grs|gramos|kg|ml|cc|l|lt|lts|litros?|oz|cm|mm|m|und|unds?|un|tab|tabs|tabletas?|caps|c[aá]psulas?|sobres?|ampollas?|amp|%|ui|meq)\.?$/i;

/**
 * Busca cantidad × valor unitario ≈ total (también con IVA del 19 % o del 5 %).
 * Se miran los últimos 6 números del renglón y se prefiere el trío que termina en el último.
 */
function buscarTrio(lista: Numero[]): { q: number; u: number; t: number; iq: number; iu: number; it: number } | null {
  const ult = lista.slice(-6);
  let mejor: { q: number; u: number; t: number; iq: number; iu: number; it: number; puntaje: number } | null = null;
  for (let a = 0; a < ult.length; a++) {
    for (let b = a + 1; b < ult.length; b++) {
      for (let c = b + 1; c < ult.length; c++) {
        const [x, y, z] = [ult[a], ult[b], ult[c]];
        if (x.v <= 0 || y.v <= 0 || z.v <= 0) continue;
        const iva = [1, 1.19, 1.05].findIndex((f) => cerca(x.v * y.v * f, z.v));
        if (iva < 0) continue;
        // ¿Cuál es la cantidad? La entera y más pequeña
        let [nq, nu] = [x, y];
        if ((!x.entero && y.entero) || (x.entero && y.entero && y.v < x.v)) [nq, nu] = [y, x];
        if (nq.v > 100_000) continue;
        const puntaje = (c === ult.length - 1 ? 4 : 0) + (nq.entero ? 2 : 0) + (iva === 0 ? 1 : 0) - (c - b - 1) * 0.5;
        if (!mejor || puntaje > mejor.puntaje) {
          mejor = { q: nq.v, u: nu.v, t: z.v, iq: nq.i, iu: nu.i, it: z.i, puntaje };
        }
      }
    }
  }
  return mejor;
}

/** Datos de arriba de la factura: proveedor, NIT, número, fecha y total. */
export function leerEncabezado(lineas: string[]): EncabezadoFactura {
  const enc: EncabezadoFactura = { proveedor: null, nit: null, numero: null, fecha: null, total: null };
  const texto = lineas.join('\n');

  const nit = texto.match(/\bNIT\.?\s*[:#.]?\s*((?:\d[\d.\s]{5,14}\d)(?:\s?-\s?\d)?)/i);
  if (nit) enc.nit = nit[1].replace(/\s/g, '');

  const numero = texto.match(
    /factura(?:\s+electr[oó]nica)?(?:\s+de\s+venta)?\s*(?:no\.?|n[°ºo]\.?|#|n[uú]mero)?\s*:?\s*([A-Z]{0,6}[-\s]?\d{2,12})/i,
  );
  if (numero) enc.numero = numero[1].replace(/\s/g, '').toUpperCase();

  for (const l of lineas) {
    if (/fecha/i.test(l) && !/venc|vto|exp/i.test(l)) {
      const f = leerFecha(l);
      if (f) { enc.fecha = f; break; }
    }
  }

  const empresa = /\b(S\.?\s?A\.?\s?S\.?|LTDA\.?|S\.A\.|E\.U\.|DROGUER[IÍ]A|DISTRIBUI|DROGUISTA|LABORATORIO|COMERCIALIZADORA|FARMA)/i;
  const candidatas = lineas.slice(0, 12).map((l) => l.trim()).filter((l) => (l.match(/[A-Za-zÁÉÍÓÚÑ]/g) ?? []).length >= 4);
  enc.proveedor = (candidatas.find((l) => empresa.test(l) && !/cliente|señor/i.test(l))
    ?? candidatas.find((l) => !NO_ES_PRODUCTO.test(l)) ?? null)?.slice(0, 150) ?? null;

  for (let i = lineas.length - 1; i >= 0; i--) {
    const l = lineas[i];
    if (/\b(total\s+a\s+pagar|total\s+factura|neto\s+a\s+pagar|valor\s+total|^\s*total)\b/i.test(l) && !/sub\s*-?\s*total/i.test(l)) {
      const nums = l.split(/\s+/).filter(esNumero).map(leerNumeroFlexible).filter(Number.isFinite);
      if (nums.length) { enc.total = nums[nums.length - 1]; break; }
    }
  }
  return enc;
}

/** Texto completo -> factura leída. */
export function analizarTextoFactura(texto: string): FacturaLeida {
  const lineas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const filas: FilaFactura[] = [];
  for (const l of lineas) {
    const f = leerLineaProducto(l);
    if (f) filas.push(f);
  }
  const avisos: string[] = [];
  if (filas.length === 0) {
    avisos.push('No encontré renglones de productos con cantidad y precio. Revisa que la factura se vea completa y derecha, o agrégalos a mano.');
  }
  return { ...leerEncabezado(lineas), filas, avisos };
}
