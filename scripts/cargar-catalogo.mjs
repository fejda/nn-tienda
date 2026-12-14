// Llena el catálogo de productos (tabla catalogo_productos) con datos abiertos:
// Open Food Facts (comida y bebidas), Open Beauty Facts (aseo y cosméticos) y Open Products Facts (lo demás).
// Toma los productos vendidos en Colombia o con código colombiano (empieza por 770), con su nombre,
// marca, presentación y el enlace a su foto. No toca el inventario.
//
// Ya NO corre al publicar (el dueño vació la base el 14 de diciembre de 2026). Para volver a cargarlo:
// npm run catalogo:cargar (con DATABASE_URL de Neon en .env.local), o volver a ponerlo en vercel.json.
// Solo carga una fuente si su última carga tiene más de 30 días. Para forzarla: CATALOGO_FORZAR=1. Para saltarla: CATALOGO_SALTAR=1.
// Nunca hace fallar la publicación: si algo sale mal, lo dice y sigue.
// Datos: Open Food Facts y proyectos hermanos, licencia ODbL (https://opendatacommons.org/licenses/odbl/1-0/).
import pg from 'pg';
import zlib from 'node:zlib';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';

const UA = 'nn-tienda/1.0 (punto de venta)';
const DIAS_VIGENCIA = 30;
const LIMITE_MINUTOS = Number(process.env.CATALOGO_MINUTOS || 20);
const LOTE = 1000;

const FUENTES_POR_DEFECTO = [
  { fuente: 'Open Beauty Facts', url: 'https://static.openbeautyfacts.org/data/en.openbeautyfacts.org.products.csv.gz' },
  { fuente: 'Open Products Facts', url: 'https://static.openproductsfacts.org/data/en.openproductsfacts.org.products.csv.gz' },
  { fuente: 'Open Food Facts', url: 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz' },
];
export const HOSTS_FOTO = [
  'images.openfoodfacts.org', 'images.openbeautyfacts.org', 'images.openproductsfacts.org',
  'static.openfoodfacts.org', 'static.openbeautyfacts.org', 'static.openproductsfacts.org',
];

const limpiar = (t) => (t ?? '').replace(/\s+/g, ' ').trim();
/** Minúsculas y sin tildes: "Jabón Rey" -> "jabon rey" */
export const paraBuscar = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Convierte una línea del CSV (separado por tabuladores) en producto, o null si no sirve. */
export function filaAProducto(campos, col, fuente) {
  const codigo = limpiar(campos[col.code]);
  if (!/^\d{8,14}$/.test(codigo)) return null;
  const paises = campos[col.countries_tags] ?? '';
  if (!codigo.startsWith('770') && !paises.split(',').includes('en:colombia')) return null;
  const nombre = limpiar(campos[col.product_name]).slice(0, 160);
  if (nombre.length < 2) return null;
  const marca = limpiar((campos[col.brands] ?? '').split(',')[0]).slice(0, 80) || null;
  const presentacion = limpiar(campos[col.quantity]).slice(0, 40) || null;
  let imagen = limpiar(campos[col.image_url]) || limpiar(campos[col.image_small_url]);
  try {
    const u = new URL(imagen);
    if (u.protocol !== 'https:' || !HOSTS_FOTO.includes(u.hostname) || imagen.length > 300) imagen = '';
  } catch { imagen = ''; }
  const busqueda = paraBuscar(`${nombre} ${marca ?? ''}`).slice(0, 260);
  return { codigo, nombre, marca, presentacion, imagen: imagen || null, fuente, busqueda };
}

/** Lee el CSV comprimido y llama a `alProducto` con cada producto que sirve. */
export async function leerCsv(cuerpo, fuente, alProducto, debeParar = () => false) {
  const texto = Readable.fromWeb(cuerpo).pipe(zlib.createGunzip());
  texto.setEncoding('utf8');
  let resto = '';
  let col = null;
  let lineas = 0;
  for await (const trozo of texto) {
    const partes = (resto + trozo).split('\n');
    resto = partes.pop();
    for (const linea of partes) {
      lineas++;
      if (!col) {
        const nombres = linea.replace(/\r$/, '').split('\t');
        col = Object.fromEntries(nombres.map((n, i) => [n, i]));
        for (const c of ['code', 'product_name', 'countries_tags']) {
          if (col[c] === undefined) throw new Error(`el archivo no trae la columna ${c}`);
        }
        continue;
      }
      // Filtro rápido antes de partir la línea: casi ninguna es de Colombia
      if (!linea.startsWith('770') && !linea.includes('en:colombia')) continue;
      const p = filaAProducto(linea.replace(/\r$/, '').split('\t'), col, fuente);
      if (p) await alProducto(p);
    }
    if (debeParar()) throw new Error(`se acabó el tiempo (${LIMITE_MINUTOS} min)`);
  }
  return lineas;
}

async function guardarLote(cliente, lote) {
  if (lote.length === 0) return;
  // Un mismo código puede venir repetido: queda el último, sin perder la foto del anterior
  const porCodigo = new Map();
  for (const p of lote) {
    const antes = porCodigo.get(p.codigo);
    porCodigo.set(p.codigo, antes && !p.imagen ? { ...p, imagen: antes.imagen } : p);
  }
  const unicos = [...porCodigo.values()];
  await cliente.query(
    `INSERT INTO catalogo_productos (codigo, nombre, marca, presentacion, imagen_url, fuente, busqueda, actualizado)
     SELECT *, now() FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[])
     ON CONFLICT (codigo) DO UPDATE SET nombre = EXCLUDED.nombre, marca = EXCLUDED.marca,
       presentacion = EXCLUDED.presentacion, imagen_url = COALESCE(EXCLUDED.imagen_url, catalogo_productos.imagen_url),
       fuente = EXCLUDED.fuente, busqueda = EXCLUDED.busqueda, actualizado = now()`,
    [unicos.map((p) => p.codigo), unicos.map((p) => p.nombre), unicos.map((p) => p.marca),
     unicos.map((p) => p.presentacion), unicos.map((p) => p.imagen), unicos.map((p) => p.fuente),
     unicos.map((p) => p.busqueda)],
  );
}

async function cargarFuente(cliente, { fuente, url }, inicio) {
  const r = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!r.ok || !r.body) throw new Error(`respondió ${r.status}`);
  let lote = [];
  const lineas = await leerCsv(r.body, fuente, async (p) => {
    lote.push(p);
    if (lote.length >= LOTE) { await guardarLote(cliente, lote); lote = []; }
  }, () => Date.now() - inicio > LIMITE_MINUTOS * 60_000);
  await guardarLote(cliente, lote);
  const cuenta = (await cliente.query(
    'SELECT count(*)::int AS n, count(imagen_url)::int AS f FROM catalogo_productos WHERE fuente = $1', [fuente])).rows[0];
  const productos = cuenta.n;
  const conFoto = cuenta.f;
  await cliente.query(
    `INSERT INTO catalogo_cargas (fuente, cargado_en, productos, con_foto) VALUES ($1, now(), $2, $3)
     ON CONFLICT (fuente) DO UPDATE SET cargado_en = now(), productos = $2, con_foto = $3`,
    [fuente, productos, conFoto],
  );
  return { productos, conFoto, lineas };
}

export async function cargarCatalogo() {
  const url = process.env.DATABASE_URL;
  if (process.env.CATALOGO_SALTAR === '1') return console.log('Catálogo: no se carga (CATALOGO_SALTAR=1).');
  if (!url) return console.log('Catálogo: no se carga porque falta DATABASE_URL.');
  const fuentes = process.env.CATALOGO_URLS ? JSON.parse(process.env.CATALOGO_URLS) : FUENTES_POR_DEFECTO;
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/');
  const cliente = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: true } });
  await cliente.connect();
  const inicio = Date.now();
  try {
    for (const f of fuentes) {
      const previa = (await cliente.query('SELECT cargado_en FROM catalogo_cargas WHERE fuente = $1', [f.fuente])).rows[0];
      const dias = previa ? (Date.now() - new Date(previa.cargado_en).getTime()) / 86_400_000 : Infinity;
      if (dias < DIAS_VIGENCIA && process.env.CATALOGO_FORZAR !== '1') {
        console.log(`Catálogo ${f.fuente}: al día (cargado hace ${Math.floor(dias)} días).`);
        continue;
      }
      const t0 = Date.now();
      try {
        const r = await cargarFuente(cliente, f, inicio);
        console.log(`Catálogo ${f.fuente}: ${r.productos} productos, ${r.conFoto} con foto (de ${r.lineas} revisados, ${Math.round((Date.now() - t0) / 1000)} s).`);
      } catch (e) {
        console.log(`Catálogo ${f.fuente}: no se pudo cargar (${e.message}). Se intentará en la próxima publicación.`);
      }
    }
    const total = (await cliente.query(
      'SELECT count(*)::int AS n, count(imagen_url)::int AS f FROM catalogo_productos')).rows[0];
    console.log(`Catálogo listo: ${total.n} productos, ${total.f} con foto.`);
  } finally {
    await cliente.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await cargarCatalogo(); } catch (e) { console.log(`Catálogo: no se pudo cargar (${e.message}).`); }
}
