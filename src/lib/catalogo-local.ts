import 'server-only';
import { consulta } from './db';
import { armarNombre, HOSTS_IMAGEN_CATALOGO, type SugerenciaCatalogo } from './catalogo';

type FilaCatalogo = {
  codigo: string; nombre: string; marca: string | null; presentacion: string | null; imagen_url: string | null; fuente: string;
};

const CATEGORIA: Record<string, string> = {
  'Open Food Facts': 'Alimentos', 'Open Beauty Facts': 'Cuidado personal', 'Open Products Facts': 'Varios',
};

function aSugerencia(f: FilaCatalogo): SugerenciaCatalogo {
  let imagenUrl: string | null = null;
  try {
    if (f.imagen_url && HOSTS_IMAGEN_CATALOGO.includes(new URL(f.imagen_url).hostname)) imagenUrl = f.imagen_url;
  } catch { /* enlace raro: sin foto */ }
  return {
    id: `local-${f.codigo}`,
    fuente: (f.fuente in CATEGORIA ? f.fuente : 'Open Food Facts') as SugerenciaCatalogo['fuente'],
    nombre: armarNombre(f.nombre, f.marca, f.presentacion),
    laboratorio: f.marca,
    registroSanitario: null, principioActivo: null, formaFarmaceutica: null, cum: null,
    presentacion: f.presentacion,
    nombreEmpaque: null, unidadesPorEmpaque: null,
    codigoBarras: f.codigo,
    imagenUrl,
    categoria: CATEGORIA[f.fuente] ?? null,
  };
}

const CAMPOS = 'codigo, nombre, marca, presentacion, imagen_url, fuente';

/** Busca un código de barras en el catálogo precargado. Devuelve null si no está (o si la tabla aún no existe). */
export async function codigoEnCatalogoLocal(codigo: string): Promise<SugerenciaCatalogo | null> {
  if (!/^\d{8,14}$/.test(codigo)) return null;
  // El mismo producto puede estar guardado como EAN-13 o como UPC-A (12 dígitos, sin el 0 inicial)
  const variantes = [codigo, codigo.replace(/^0+/, ''), codigo.length === 12 ? `0${codigo}` : codigo];
  try {
    const filas = await consulta<FilaCatalogo>(`SELECT ${CAMPOS} FROM catalogo_productos WHERE codigo = ANY($1) LIMIT 1`, [variantes]);
    return filas[0] ? aSugerencia(filas[0]) : null;
  } catch {
    return null;
  }
}

/** Busca por nombre o marca en el catálogo precargado: "leche alpina" encuentra "Leche entera Alpina 1 L". */
export async function nombreEnCatalogoLocal(texto: string, limite = 12): Promise<SugerenciaCatalogo[]> {
  const palabras = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter((p) => p.length >= 2).slice(0, 6) ?? [];
  if (palabras.length === 0) return [];
  const consultaTexto = palabras.map((p) => `${p}:*`).join(' & ');
  try {
    const filas = await consulta<FilaCatalogo>(
      `SELECT ${CAMPOS} FROM catalogo_productos
        WHERE to_tsvector('simple', busqueda) @@ to_tsquery('simple', $1)
        ORDER BY (imagen_url IS NULL), length(nombre) LIMIT $2`,
      [consultaTexto, limite],
    );
    return filas.map(aSugerencia);
  } catch {
    return [];
  }
}

/** Cuántos productos tiene el catálogo precargado y cuántos con foto. */
export async function resumenCatalogoLocal(): Promise<{ productos: number; conFoto: number }> {
  try {
    const filas = await consulta<{ n: number; f: number }>('SELECT count(*)::int AS n, count(imagen_url)::int AS f FROM catalogo_productos');
    return { productos: filas[0]?.n ?? 0, conFoto: filas[0]?.f ?? 0 };
  } catch {
    return { productos: 0, conFoto: 0 };
  }
}
