/**
 * Encontrar a qué producto del inventario corresponde cada renglón de una factura.
 * 1) Código de barras exacto (de la unidad o del empaque).
 * 2) Parecido del nombre: palabras en común, y los números (500 mg, x 30) deben coincidir.
 */

export type ProductoParaCoincidir = {
  id: number;
  nombre: string;
  codigoBarras: string | null;
  codigoBarrasCaja: string | null;
  principioActivo: string | null;
};

export type Coincidencia = { id: number; porEmpaque: boolean; puntaje: number };

const PALABRAS_VACIAS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'x', 'por', 'con', 'y', 'en', 'para', 'und', 'un', 'unidad', 'unidades',
  'caja', 'cj', 'cja', 'sobre', 'sob', 'frasco', 'fco', 'tubo', 'blister', 'paquete', 'paq', 'pq',
  // unidades de medida: cuentan junto con su número, no como palabra
  'mg', 'ml', 'g', 'gr', 'grs', 'mcg', 'ug', 'ui', 'l', 'lt', 'kg', 'cc', 'oz',
]);

/** Sin tildes, en minúsculas, separa "500mg" -> "500 mg". */
export function normalizar(t: string): string {
  return t
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/(\d)[.,](\d)/g, '$1_$2')
    .replace(/[^a-z0-9_ ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fichas(t: string): { palabras: Set<string>; numeros: Set<string> } {
  const palabras = new Set<string>();
  const numeros = new Set<string>();
  for (const p of normalizar(t).split(' ')) {
    if (!p || PALABRAS_VACIAS.has(p)) continue;
    if (/^\d/.test(p)) numeros.add(p.replace(/^0+(?=\d)/, ''));
    else if (p.length >= 2) palabras.add(p.length > 5 ? p.slice(0, 6) : p); // "tabletas" = "tablet"
  }
  return { palabras, numeros };
}

/** Qué tanto se parecen dos nombres, de 0 a 1. */
export function parecido(a: string, b: string): number {
  const fa = fichas(a);
  const fb = fichas(b);
  if (fa.palabras.size === 0 || fb.palabras.size === 0) return 0;
  // Una palabra coincide si es igual o si una es abreviatura de la otra ("tab" = "tablet")
  const igual = (x: string, y: string) => x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
  let comunes = 0;
  for (const p of fa.palabras) if ([...fb.palabras].some((q) => igual(p, q))) comunes++;
  comunes = Math.min(comunes, fa.palabras.size, fb.palabras.size);
  const palabras = comunes / Math.min(fa.palabras.size, fb.palabras.size);
  const cobertura = comunes / Math.max(fa.palabras.size, fb.palabras.size);
  // Si los dos traen números (concentración, tamaño) y no comparten ninguno, son productos distintos
  if (fa.numeros.size && fb.numeros.size) {
    let numComunes = 0;
    for (const n of fa.numeros) if (fb.numeros.has(n)) numComunes++;
    if (numComunes === 0) return Math.min(0.35, palabras * 0.35);
    const num = numComunes / Math.min(fa.numeros.size, fb.numeros.size);
    return 0.55 * palabras + 0.25 * cobertura + 0.2 * num;
  }
  return 0.65 * palabras + 0.35 * cobertura;
}

/** El mejor producto para un renglón, y otras opciones parecidas. */
export function buscarCoincidencia(
  fila: { descripcion: string; codigo: string | null },
  productos: ProductoParaCoincidir[],
): { mejor: Coincidencia | null; opciones: Coincidencia[] } {
  const codigo = fila.codigo?.trim();
  if (codigo) {
    const u = productos.find((p) => p.codigoBarras === codigo);
    if (u) return { mejor: { id: u.id, porEmpaque: false, puntaje: 1 }, opciones: [] };
    const c = productos.find((p) => p.codigoBarrasCaja === codigo);
    if (c) return { mejor: { id: c.id, porEmpaque: true, puntaje: 1 }, opciones: [] };
  }
  const puntuados = productos
    .map((p) => ({
      id: p.id,
      porEmpaque: false,
      puntaje: Math.max(parecido(fila.descripcion, p.nombre), p.principioActivo ? parecido(fila.descripcion, p.principioActivo) * 0.9 : 0),
    }))
    .filter((c) => c.puntaje >= 0.4)
    .sort((a, b) => b.puntaje - a.puntaje)
    .slice(0, 5);
  const mejor = puntuados[0] && puntuados[0].puntaje >= 0.7 && (puntuados.length < 2 || puntuados[0].puntaje - puntuados[1].puntaje >= 0.05)
    ? puntuados[0] : null;
  return { mejor, opciones: puntuados };
}

/** Precio de venta sugerido: costo + margen, redondeado hacia arriba a múltiplos de 50 pesos. */
export function precioSugerido(costoCentavos: number, margenPorcentaje: number): number {
  const pesos = (costoCentavos / 100) * (1 + margenPorcentaje / 100);
  return Math.ceil(pesos / 50) * 50 * 100;
}
