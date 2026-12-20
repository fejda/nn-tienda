import 'server-only';
import type { PoolClient } from 'pg';
import { consulta, unaFila } from './db';
import { aCentavos, aMilesimas, type UnidadMedida } from './numeros';

/**
 * Producto ya convertido a números enteros (centavos y milésimas).
 * Ver src/lib/numeros.ts para saber por qué.
 */
export type Producto = {
  id: number;
  nombre: string;
  categoriaId: number | null;
  categoria: string | null;
  codigoBarras: string | null;
  /** Código interno (opcional) */
  sku: string | null;
  unidadMedida: UnidadMedida;
  vendePorUnidad: boolean;
  precioUnidad: number | null;     // centavos
  costoUnidad: number;             // centavos
  nombreEmpaque: string;           // caja, sobre, paquete...
  unidadesPorCaja: number | null;
  precioCaja: number | null;       // centavos
  codigoBarrasCaja: string | null;
  stock: number;                   // milésimas de unidad
  umbral: number;                  // milésimas de unidad
  descripcion: string | null;
  activo: boolean;
  /** null si no tiene foto; cambia con cada foto nueva */
  imagenVersion: number | null;
  /** Datos de droguería (todos opcionales) */
  laboratorio: string | null;
  registroSanitario: string | null;
  principioActivo: string | null;
  formaFarmaceutica: string | null;
  cum: string | null;
  requiereFormula: boolean;
  /** % de ganancia sobre el costo (null si no se ha definido) */
  margen: number | null;
};

type FilaProducto = {
  id: number; nombre: string; categoria_id: number | null; categoria: string | null;
  codigo_barras: string | null; unidad_medida: UnidadMedida; vende_por_unidad: boolean;
  precio_unidad: string | null; costo_unidad: string; nombre_empaque: string;
  unidades_por_caja: number | null; precio_caja: string | null; codigo_barras_caja: string | null;
  stock: string; umbral_stock_bajo: string; descripcion: string | null; activo: boolean;
  imagen_version: number | null;
  laboratorio: string | null; registro_sanitario: string | null; principio_activo: string | null;
  forma_farmaceutica: string | null; cum: string | null; requiere_formula: boolean;
  margen: string | null; sku: string | null;
};

const SELECT_PRODUCTO = `
  SELECT p.id, p.nombre, p.categoria_id, c.nombre AS categoria, p.codigo_barras, p.unidad_medida,
         p.vende_por_unidad, p.precio_unidad, p.costo_unidad, p.nombre_empaque, p.unidades_por_caja,
         p.precio_caja, p.codigo_barras_caja, p.stock, p.umbral_stock_bajo, p.descripcion, p.activo,
         p.imagen_version, p.laboratorio, p.registro_sanitario, p.principio_activo,
         p.forma_farmaceutica, p.cum, p.requiere_formula, p.margen, p.sku
    FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id`;

export function aProducto(f: FilaProducto): Producto {
  return {
    id: f.id,
    nombre: f.nombre,
    categoriaId: f.categoria_id,
    categoria: f.categoria,
    codigoBarras: f.codigo_barras,
    sku: f.sku,
    unidadMedida: f.unidad_medida,
    vendePorUnidad: f.vende_por_unidad,
    precioUnidad: f.precio_unidad === null ? null : aCentavos(f.precio_unidad),
    costoUnidad: aCentavos(f.costo_unidad),
    nombreEmpaque: f.nombre_empaque,
    unidadesPorCaja: f.unidades_por_caja,
    precioCaja: f.precio_caja === null ? null : aCentavos(f.precio_caja),
    codigoBarrasCaja: f.codigo_barras_caja,
    stock: aMilesimas(f.stock),
    umbral: aMilesimas(f.umbral_stock_bajo),
    descripcion: f.descripcion,
    activo: f.activo,
    imagenVersion: f.imagen_version,
    laboratorio: f.laboratorio,
    registroSanitario: f.registro_sanitario,
    principioActivo: f.principio_activo,
    formaFarmaceutica: f.forma_farmaceutica,
    cum: f.cum,
    requiereFormula: f.requiere_formula,
    margen: f.margen === null ? null : Number(f.margen),
  };
}

/** Agotado: no se puede vender nada (ni una unidad, ni un empaque completo). */
export function estaAgotado(p: Producto): boolean {
  if (p.stock <= 0) return true;
  if (!p.vendePorUnidad && p.unidadesPorCaja) return p.stock < p.unidadesPorCaja * 1000;
  return false;
}

export function stockBajo(p: Producto): boolean {
  return p.stock <= p.umbral;
}

export type FiltroStock = 'todos' | 'bajos' | 'agotados';

const CON_TILDE = 'áàäâãÁÀÄÂÃéèëêÉÈËÊíìïîÍÌÏÎóòöôõÓÒÖÔÕúùüûÚÙÜÛñÑçÇ';
const SIN_TILDE = 'aaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuunncc';

/** Texto en minúsculas y sin tildes, para comparar como lo hace la base. */
export function normalizarBusqueda(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Palabras sueltas de la búsqueda, sin tildes ni mayúsculas (máximo 8). */
export function palabrasBusqueda(texto: string): string[] {
  return normalizarBusqueda(texto).split(/\s+/).filter(Boolean).slice(0, 8);
}

/** Nombre para comparar: sin tildes, sin mayúsculas y sin espacios de más. */
export function nombreComparable(nombre: string): string {
  return normalizarBusqueda(nombre).replace(/\s+/g, ' ').trim();
}

const NOMBRE_COMPARABLE_SQL =
  `btrim(regexp_replace(lower(translate(p.nombre, '${CON_TILDE}', '${SIN_TILDE}')), '[[:space:]]+', ' ', 'g'))`;

/**
 * Si otro producto activo ya se llama igual (sin contar tildes, mayúsculas ni espacios de más),
 * devuelve su nombre tal como está guardado.
 */
export async function nombreRepetido(nombre: string, excluirId: number | null, db?: PoolClient): Promise<string | null> {
  const sql = `SELECT p.nombre FROM productos p
                WHERE p.activo = TRUE AND ${NOMBRE_COMPARABLE_SQL} = $1 AND p.id <> COALESCE($2, 0)
                ORDER BY p.id LIMIT 1`;
  const params = [nombreComparable(nombre), excluirId];
  if (db) {
    const r = await db.query<{ nombre: string }>(sql, params);
    return r.rows[0]?.nombre ?? null;
  }
  return (await unaFila<{ nombre: string }>(sql, params))?.nombre ?? null;
}

/** Escapa % y _ para usarlos tal cual dentro de LIKE. */
function escaparLike(w: string): string {
  return w.replace(/[\\%_]/g, (c) => '\\' + c);
}

type OpcionesBusqueda = {
  texto?: string; categoriaId?: number | null; filtro?: FiltroStock; soloSinCategoria?: boolean;
};

/** Arma las condiciones de búsqueda (las usan la lista y el conteo, para que siempre coincidan). */
function armarBusqueda(opciones: OpcionesBusqueda): { condiciones: string[]; params: unknown[]; orden: string; paramsConteo: unknown[] } {
  const texto = (opciones.texto ?? '').trim();
  const params: unknown[] = [];
  const condiciones = ['p.activo = TRUE'];
  let ordenPrefijo: { campo: string; valor: string } | null = null;

  if (texto) {
    const palabras = palabrasBusqueda(texto);
    const campo = `lower(translate(p.nombre || ' ' || coalesce(p.principio_activo, '') || ' '
                     || coalesce(p.laboratorio, '') || ' ' || coalesce(p.sku, ''), '${CON_TILDE}', '${SIN_TILDE}'))`;
    const porPalabra = palabras.map((w) => {
      params.push(`%${escaparLike(w)}%`);
      return `${campo} LIKE $${params.length}`;
    });
    params.push(texto);
    const exacto = `$${params.length}`;
    condiciones.push(`((${porPalabra.join(' AND ') || 'FALSE'})
                      OR p.codigo_barras = ${exacto} OR p.codigo_barras_caja = ${exacto}
                      OR lower(p.sku) = lower(${exacto}))`);
    // Primero los que empiezan por la primera palabra escrita
    if (palabras.length) {
      ordenPrefijo = { campo, valor: `${escaparLike(palabras[0])}%` };
    }
  }
  if (opciones.categoriaId) {
    params.push(opciones.categoriaId);
    condiciones.push(`p.categoria_id = $${params.length}`);
  }
  if (opciones.soloSinCategoria) condiciones.push('p.categoria_id IS NULL');
  if (opciones.filtro === 'bajos') condiciones.push('p.stock <= p.umbral_stock_bajo');
  if (opciones.filtro === 'agotados') {
    condiciones.push(`(p.stock <= 0 OR (NOT p.vende_por_unidad AND p.stock < p.unidades_por_caja))`);
  }
  // El parámetro del orden va al final: el conteo no lo usa
  const paramsConteo = [...params];
  let orden = 'lower(p.nombre)';
  if (ordenPrefijo) {
    params.push(ordenPrefijo.valor);
    orden = `(${ordenPrefijo.campo} LIKE $${params.length}) DESC, lower(p.nombre)`;
  }
  return { condiciones, params, orden, paramsConteo };
}

/**
 * Busca por nombre o por código (de unidad o de empaque).
 * Cada palabra escrita tiene que aparecer en el nombre (o laboratorio, principio activo o SKU),
 * en cualquier orden y sin importar tildes ni mayúsculas: "500 acetaminofen" encuentra "Acetaminofén 500 mg".
 * Trae como máximo `limite` productos, saltando los primeros `desde` (para paginar).
 */
export async function buscarProductos(opciones: OpcionesBusqueda & { limite?: number; desde?: number }): Promise<Producto[]> {
  const { condiciones, params, orden } = armarBusqueda(opciones);
  params.push(Math.min(opciones.limite ?? 500, 1000));
  const lim = `$${params.length}`;
  params.push(Math.max(0, Math.floor(opciones.desde ?? 0)));
  const filas = await consulta<FilaProducto>(
    `${SELECT_PRODUCTO} WHERE ${condiciones.join(' AND ')}
      ORDER BY ${orden}, p.id LIMIT ${lim} OFFSET $${params.length}`,
    params,
  );
  return filas.map(aProducto);
}

/** Cuántos productos cumplen la búsqueda (el total real, sin tope). */
export async function contarProductos(opciones: OpcionesBusqueda): Promise<number> {
  const { condiciones, paramsConteo } = armarBusqueda(opciones);
  const f = await unaFila<{ n: number }>(
    `SELECT count(*)::int AS n FROM productos p WHERE ${condiciones.join(' AND ')}`, paramsConteo);
  return f?.n ?? 0;
}

export async function productoPorId(id: number): Promise<Producto | null> {
  const f = await unaFila<FilaProducto>(`${SELECT_PRODUCTO} WHERE p.id = $1`, [id]);
  return f ? aProducto(f) : null;
}

export type Categoria = { id: number; nombre: string; margen: number | null; descripcion: string | null; productos: number };

export async function listarCategorias(): Promise<Categoria[]> {
  const filas = await consulta<{ id: number; nombre: string; margen: string | null; descripcion: string | null; productos: number }>(
    `SELECT c.id, c.nombre, c.margen, c.descripcion,
            (SELECT count(*)::int FROM productos p WHERE p.categoria_id = c.id AND p.activo) AS productos
       FROM categorias c ORDER BY lower(c.nombre)`);
  return filas.map((f) => ({ ...f, id: Number(f.id), margen: f.margen === null ? null : Number(f.margen) }));
}

export async function contarAlertas(): Promise<{ bajos: number; agotados: number }> {
  const f = await unaFila<{ bajos: number; agotados: number }>(
    `SELECT count(*) FILTER (WHERE stock <= umbral_stock_bajo)::int AS bajos,
            count(*) FILTER (WHERE stock <= 0 OR (NOT vende_por_unidad AND stock < unidades_por_caja))::int AS agotados
       FROM productos WHERE activo = TRUE`,
  );
  return f ?? { bajos: 0, agotados: 0 };
}

/**
 * Productos activos que no tienen categoría (para asignarles una desde Categorías).
 * Con texto busca igual que en Productos (palabras en cualquier orden, sin tildes, o código exacto).
 * Trae pocos a la vez para que la página no se ponga lenta en el celular.
 */
export async function productosSinCategoria(texto = '', limite = 50): Promise<{
  total: number; hayMas: boolean; productos: { id: number; nombre: string; codigoBarras: string | null }[];
}> {
  const [lista, total] = await Promise.all([
    buscarProductos({ texto, soloSinCategoria: true, limite: limite + 1 }),
    consulta<{ n: number }>('SELECT count(*)::int AS n FROM productos WHERE activo AND categoria_id IS NULL'),
  ]);
  return {
    total: total[0]?.n ?? 0,
    hayMas: lista.length > limite,
    productos: lista.slice(0, limite).map((x) => ({ id: x.id, nombre: x.nombre, codigoBarras: x.codigoBarras ?? null })),
  };
}
