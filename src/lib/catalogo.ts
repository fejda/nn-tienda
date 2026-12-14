import 'server-only';

/**
 * Catálogo de productos para no llenar todo a mano.
 *
 * Fuentes (gratis, públicas, sin claves):
 *   1. INVIMA – "Código Único de Medicamentos (CUM) vigentes", en datos.gov.co (datos abiertos de Colombia).
 *      Todos los medicamentos con registro sanitario vigente en Colombia: nombre, laboratorio,
 *      registro INVIMA, principio activo, forma farmacéutica y presentación.
 *      https://www.datos.gov.co/resource/i7cb-raxc.json  (API Socrata)
 *   2. Open Food Facts, Open Beauty Facts y Open Products Facts: millones de productos con código de
 *      barras (comida, aseo, cosméticos, artículos varios), incluidos muchos de Colombia.
 *
 * Si hay muchas consultas, datos.gov.co pide un "app token" gratis: se pone en la variable
 * de entorno SOCRATA_APP_TOKEN (opcional).
 */

export type FuenteCatalogo = 'INVIMA' | 'Open Food Facts' | 'Open Beauty Facts' | 'Open Products Facts' | 'UPCitemdb' | 'Internet (Brave)';

export type SugerenciaCatalogo = {
  id: string;
  fuente: FuenteCatalogo;
  nombre: string;
  laboratorio: string | null;
  registroSanitario: string | null;
  principioActivo: string | null;
  formaFarmaceutica: string | null;
  cum: string | null;
  presentacion: string | null;
  nombreEmpaque: string | null;
  unidadesPorEmpaque: number | null;
  codigoBarras: string | null;
  imagenUrl: string | null;
  categoria: string | null;
};

const CUM_URL = 'https://www.datos.gov.co/resource/i7cb-raxc.json';
const UA = 'nn-tienda/1.0 (punto de venta)';
export { nombreBonito } from './nombres.ts';
import { nombreBonito } from './nombres.ts';

type FilaCum = {
  expediente?: string; producto?: string; titular?: string; registrosanitario?: string; estadoregistro?: string;
  consecutivocum?: string; cantidadcum?: string; descripcioncomercial?: string; estadocum?: string; unidad?: string;
  formafarmaceutica?: string; principioactivo?: string; cantidad?: string; unidadmedida?: string;
  viaadministracion?: string; atc?: string;
};

/** Quita tildes y deja solo letras, números y espacios (para armar la consulta sin riesgos). */
function limpiarPalabras(texto: string): string[] {
  return texto
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((p) => p.length >= 2)
    .slice(0, 4);
}

/** "Leche entera" + "Alpina" + "1 L" -> "Leche entera Alpina 1 L" (sin repetir lo que ya dice el nombre). */
export function armarNombre(base: string, marca: string | null, tam: string | null): string {
  const b = bonito(base);
  const m = bonito(marca ?? '');
  const t = bonito(tam ?? '');
  return [b, m && !b.toLowerCase().includes(m.toLowerCase()) ? m : '', t && !b.toLowerCase().includes(t.toLowerCase()) ? t : '']
    .filter(Boolean).join(' ').slice(0, 150);
}

const bonito = (t: string | undefined) => (t ?? '').replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();

/** Primera palabra de la presentación: "CAJA PLEGADIZA POR 20 TABLETAS" -> "caja" */
function empaqueDe(desc: string): string | null {
  const m = desc.toLowerCase().match(/\b(caja|frasco|sobre|blister|blíster|tubo|ampolla|bolsa|vial|jeringa|tarro|envase|estuche|pote)\b/);
  if (!m) return null;
  return m[1] === 'blister' ? 'blíster' : m[1];
}

async function pedirJson<T>(url: string, ms = 7000, encabezados: Record<string, string> = {}, vacioSi404 = false): Promise<T | null> {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json', ...encabezados },
      signal: AbortSignal.timeout(ms),
      next: { revalidate: 86_400 }, // un día: los registros no cambian a cada rato
    });
    if (vacioSi404 && r.status === 404) return {} as T; // la base respondió: no tiene ese código
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

/** Medicamentos vigentes del INVIMA que coinciden con el texto (nombre, principio activo o laboratorio). */
export async function buscarMedicamentos(texto: string): Promise<SugerenciaCatalogo[] | null> {
  const palabras = limpiarPalabras(texto);
  if (palabras.length === 0) return [];
  // Cada palabra debe aparecer en el nombre, el principio activo o el laboratorio.
  // Las palabras solo tienen A-Z, 0-9 y espacios (ver limpiarPalabras), así que no hay inyección.
  const condiciones = palabras.map(
    (p) => `(upper(producto) like '%${p}%' OR upper(principioactivo) like '%${p}%' OR upper(titular) like '%${p}%')`,
  );
  const where = [...condiciones, "estadocum='Activo'", "estadoregistro='Vigente'"].join(' AND ');
  const params = new URLSearchParams({ $where: where, $limit: '120', $order: 'producto' });
  const token = process.env.SOCRATA_APP_TOKEN;
  const filas = await pedirJson<FilaCum[]>(`${CUM_URL}?${params}`, 8000, token ? { 'X-App-Token': token } : {});
  if (!filas) return null;

  // Cada medicamento viene repetido una vez por principio activo: se agrupan
  const grupos = new Map<string, FilaCum[]>();
  for (const f of filas) {
    const clave = `${f.expediente}-${f.consecutivocum}`;
    grupos.set(clave, [...(grupos.get(clave) ?? []), f]);
  }
  const resultado: SugerenciaCatalogo[] = [];
  for (const [clave, grupo] of grupos) {
    const f = grupo[0];
    const activos = [...new Set(grupo.map((g) =>
      [bonito(g.principioactivo), g.cantidad && g.unidadmedida ? `${g.cantidad} ${g.unidadmedida}` : ''].filter(Boolean).join(' ')))]
      .filter(Boolean).join(' + ');
    const presentacion = bonito(f.descripcioncomercial);
    const cantidad = Number(f.cantidadcum);
    const porUnidades = (f.unidad ?? '').toUpperCase() === 'U' && Number.isInteger(cantidad) && cantidad >= 2;
    resultado.push({
      id: `cum-${clave}`,
      fuente: 'INVIMA',
      nombre: nombreBonito(f.producto ?? '').slice(0, 150),
      laboratorio: bonito(f.titular) || null,
      registroSanitario: bonito(f.registrosanitario) || null,
      principioActivo: activos.slice(0, 300) || null,
      formaFarmaceutica: bonito(f.formafarmaceutica) || null,
      cum: clave.slice(0, 30),
      presentacion: presentacion || null,
      nombreEmpaque: porUnidades ? empaqueDe(presentacion) ?? 'caja' : null,
      unidadesPorEmpaque: porUnidades && cantidad <= 100_000 ? cantidad : null,
      codigoBarras: null,
      imagenUrl: null,
      categoria: 'Medicamentos',
    });
    if (resultado.length >= 30) break;
  }
  return resultado;
}

type RespuestaOff = {
  status?: number;
  product?: {
    product_name?: string; product_name_es?: string; generic_name_es?: string; brands?: string; quantity?: string;
    image_front_small_url?: string; image_small_url?: string; categories?: string;
  };
};

const FUENTES_CODIGO: { fuente: FuenteCatalogo; base: string; categoria: string }[] = [
  { fuente: 'Open Food Facts', base: 'https://world.openfoodfacts.org', categoria: 'Alimentos' },
  { fuente: 'Open Beauty Facts', base: 'https://world.openbeautyfacts.org', categoria: 'Cuidado personal' },
  { fuente: 'Open Products Facts', base: 'https://world.openproductsfacts.org', categoria: 'Varios' },
];

/** Sitios de donde se acepta copiar la foto de un producto del catálogo. */
export const HOSTS_IMAGEN_CATALOGO = [
  'images.openfoodfacts.org', 'images.openbeautyfacts.org', 'images.openproductsfacts.org',
  'static.openfoodfacts.org', 'static.openbeautyfacts.org', 'static.openproductsfacts.org',
  'imgs.search.brave.com', // miniaturas de la búsqueda de imágenes de Brave (siempre pasan por su servidor)
];

/** Busca un código de barras en las bases abiertas. */
export async function buscarPorCodigo(codigo: string): Promise<SugerenciaCatalogo[] | null> {
  if (!/^\d{8,14}$/.test(codigo)) return [];
  const campos = 'product_name,product_name_es,generic_name_es,brands,quantity,image_front_small_url,image_small_url,categories';
  const respuestas = await Promise.all(
    FUENTES_CODIGO.map((f) => pedirJson<RespuestaOff>(`${f.base}/api/v2/product/${codigo}.json?fields=${campos}`, 6000, {}, true)),
  );
  if (respuestas.every((r) => r === null)) return null;
  const resultado: SugerenciaCatalogo[] = [];
  respuestas.forEach((r, i) => {
    const p = r?.status === 1 ? r.product : undefined;
    if (!p) return;
    const base = bonito(p.product_name_es || p.product_name || p.generic_name_es);
    if (!base) return;
    const marca = bonito((p.brands ?? '').split(',')[0]);
    const tam = bonito(p.quantity);
    const nombre = armarNombre(base, marca, tam);
    const imagen = p.image_front_small_url || p.image_small_url || null;
    let imagenUrl: string | null = null;
    try {
      if (imagen && HOSTS_IMAGEN_CATALOGO.includes(new URL(imagen).hostname)) imagenUrl = imagen;
    } catch { /* dirección rara: sin foto */ }
    resultado.push({
      id: `${FUENTES_CODIGO[i].fuente}-${codigo}`,
      fuente: FUENTES_CODIGO[i].fuente,
      nombre,
      laboratorio: marca || null,
      registroSanitario: null, principioActivo: null, formaFarmaceutica: null, cum: null,
      presentacion: tam || null,
      nombreEmpaque: null, unidadesPorEmpaque: null,
      codigoBarras: codigo,
      imagenUrl,
      categoria: FUENTES_CODIGO[i].categoria,
    });
  });
  // Si las bases abiertas no lo tienen, se prueba UPCitemdb (gratis, sin clave, pocas consultas al día).
  // De ahí solo se toma el nombre: sus fotos vienen de sitios de todo tipo y no se copian.
  if (resultado.length === 0) {
    const otro = await buscarEnUpcItemDb(codigo);
    if (otro) resultado.push(otro);
  }
  // Último intento, si la tienda tiene clave de Brave Search: el nombre que sale en internet para ese código.
  if (resultado.length === 0) {
    const nombre = await nombreEnInternet(codigo);
    if (nombre) {
      resultado.push({
        id: `Brave-${codigo}`, fuente: 'Internet (Brave)', nombre,
        laboratorio: null, registroSanitario: null, principioActivo: null, formaFarmaceutica: null, cum: null,
        presentacion: null, nombreEmpaque: null, unidadesPorEmpaque: null,
        codigoBarras: codigo, imagenUrl: null, categoria: null,
      });
    }
  }
  return resultado;
}

type RespuestaUpc = { code?: string; items?: { ean?: string; upc?: string; title?: string; brand?: string; size?: string }[] };

/** Nombre del producto según UPCitemdb (base mundial de códigos). Devuelve null si no lo tiene o no responde. */
async function buscarEnUpcItemDb(codigo: string): Promise<SugerenciaCatalogo | null> {
  const r = await pedirJson<RespuestaUpc>(`https://api.upcitemdb.com/prod/trial/lookup?upc=${codigo}`, 6000);
  const item = r?.code === 'OK' ? r.items?.find((x) => x.ean === codigo || x.upc === codigo || x.ean === codigo.padStart(13, '0')) : undefined;
  const titulo = bonito(item?.title);
  if (!item || !titulo) return null;
  const marca = bonito(item.brand);
  const nombre = [titulo, marca && !titulo.toLowerCase().includes(marca.toLowerCase()) ? marca : ''].filter(Boolean).join(' ').slice(0, 150);
  return {
    id: `UPCitemdb-${codigo}`,
    fuente: 'UPCitemdb',
    nombre,
    laboratorio: marca || null,
    registroSanitario: null, principioActivo: null, formaFarmaceutica: null, cum: null,
    presentacion: bonito(item.size) || null,
    nombreEmpaque: null, unidadesPorEmpaque: null,
    codigoBarras: codigo,
    imagenUrl: null,
    categoria: null,
  };
}

// ---------- Brave Search (opcional) ----------
// Solo funciona si en Vercel está la variable BRAVE_SEARCH_API_KEY (cuenta del dueño de la tienda).
// Se usa poco: solo cuando las bases abiertas no traen el nombre o la foto.

const BRAVE = 'https://api.search.brave.com/res/v1';
const claveBrave = () => process.env.BRAVE_SEARCH_API_KEY?.trim() || '';
export const busquedaInternetActiva = () => claveBrave() !== '';

type RespuestaBraveWeb = { web?: { results?: { title?: string }[] } };
type RespuestaBraveImagenes = { results?: { thumbnail?: { src?: string } }[] };

/** "Leche Alpina Entera 200 ml - Éxito | Tienda" -> "Leche Alpina Entera 200 ml". Descarta títulos que no son un producto. */
export function nombreDeTitulo(titulo: string, codigo: string): string | null {
  const parte = titulo.split(/\s[|–—-]\s|\s\|/)[0];
  const limpio = bonito(parte.replace(codigo, '').replace(/\b(EAN|UPC|GTIN|c[oó]digo de barras|barcode)\b[:\s]*/gi, ''));
  if (limpio.length < 4 || !/[a-záéíóúñ]{3,}/i.test(limpio)) return null;
  if (/^(search|buscar|resultados|results|productos?|products?)\b/i.test(limpio)) return null;
  return limpio.slice(0, 150);
}

/** Nombre del producto según los resultados de internet para ese código (o null). */
export async function nombreEnInternet(codigo: string): Promise<string | null> {
  const clave = claveBrave();
  if (!clave || !/^\d{8,14}$/.test(codigo)) return null;
  const r = await pedirJson<RespuestaBraveWeb>(
    `${BRAVE}/web/search?q=${codigo}&country=CO&search_lang=es&count=5`, 6000,
    { 'X-Subscription-Token': clave });
  for (const res of r?.web?.results ?? []) {
    const n = res.title ? nombreDeTitulo(res.title, codigo) : null;
    if (n) return n;
  }
  return null;
}

/** Hasta `cuantas` fotos de internet para un producto (miniaturas servidas por Brave). Null si no hay clave o falló. */
export async function fotosEnInternet(texto: string, cuantas = 4): Promise<string[] | null> {
  const clave = claveBrave();
  const q = texto.trim().slice(0, 120);
  if (!clave || q.length < 3) return null;
  const r = await pedirJson<RespuestaBraveImagenes>(
    `${BRAVE}/images/search?q=${encodeURIComponent(q)}&country=CO&search_lang=es&safesearch=strict&count=${cuantas * 2}`, 7000,
    { 'X-Subscription-Token': clave });
  if (!r) return null;
  const fotos: string[] = [];
  for (const res of r.results ?? []) {
    const src = res.thumbnail?.src;
    try {
      if (src && new URL(src).protocol === 'https:' && HOSTS_IMAGEN_CATALOGO.includes(new URL(src).hostname) && !fotos.includes(src)) {
        fotos.push(src);
      }
    } catch { /* dirección rara */ }
    if (fotos.length >= cuantas) break;
  }
  return fotos;
}

/** Busca en todo: si es un código de barras, en las bases por código; si es texto, en el INVIMA. */
export async function buscarEnCatalogo(texto: string): Promise<{ resultados: SugerenciaCatalogo[]; error: string | null }> {
  const t = texto.trim().slice(0, 80);
  if (t.length < 3) return { resultados: [], error: 'Escribe al menos 3 letras, o escanea el código de barras.' };
  if (/^\d{8,14}$/.test(t)) {
    const [porCodigo, medicamentos] = await Promise.all([buscarPorCodigo(t), Promise.resolve([] as SugerenciaCatalogo[])]);
    if (porCodigo === null) return { resultados: [], error: 'No pude consultar el catálogo de códigos de barras en este momento. Inténtalo en un rato.' };
    return { resultados: [...porCodigo, ...medicamentos], error: null };
  }
  const meds = await buscarMedicamentos(t);
  if (meds === null) return { resultados: [], error: 'No pude consultar el catálogo del INVIMA en este momento. Inténtalo en un rato.' };
  return { resultados: meds, error: null };
}

/** Descarga la foto de un producto del catálogo (solo de los sitios permitidos, máximo 500 KB). */
export async function descargarImagenCatalogo(url: string): Promise<{ tipo: string; datos: Buffer } | null> {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || !HOSTS_IMAGEN_CATALOGO.includes(u.hostname)) return null;
  try {
    const r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'image/webp,image/jpeg,image/png' }, signal: AbortSignal.timeout(8000), redirect: 'error' });
    if (!r.ok) return null;
    const datos = Buffer.from(await r.arrayBuffer());
    if (datos.length > 500 * 1024) return null;
    const { detectarTipoImagen } = await import('./imagenes.ts');
    const tipo = detectarTipoImagen(datos);
    return tipo ? { tipo, datos } : null;
  } catch {
    return null;
  }
}
