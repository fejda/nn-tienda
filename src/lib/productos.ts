import 'server-only';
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
  margen: string | null;
};

const SELECT_PRODUCTO = `
  SELECT p.id, p.nombre, p.categoria_id, c.nombre AS categoria, p.codigo_barras, p.unidad_medida,
         p.vende_por_unidad, p.precio_unidad, p.costo_unidad, p.nombre_empaque, p.unidades_por_caja,
         p.precio_caja, p.codigo_barras_caja, p.stock, p.umbral_stock_bajo, p.descripcion, p.activo,
         p.imagen_version, p.laboratorio, p.registro_sanitario, p.principio_activo,
         p.forma_farmaceutica, p.cum, p.requiere_formula, p.margen
    FROM productos p LEFT JOIN categorias c ON c.id = p.categoria_id`;

export function aProducto(f: FilaProducto): Producto {
  return {
    id: f.id,
    nombre: f.nombre,
    categoriaId: f.categoria_id,
    categoria: f.categoria,
    codigoBarras: f.codigo_barras,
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

/** Busca por nombre o por código (de unidad o de empaque). */
export async function buscarProductos(opciones: {
  texto?: string; categoriaId?: number | null; filtro?: FiltroStock; limite?: number;
}): Promise<Producto[]> {
  const texto = (opciones.texto ?? '').trim();
  const params: unknown[] = [];
  const condiciones = ['p.activo = TRUE'];

  if (texto) {
    params.push(`%${texto.toLowerCase()}%`, texto);
    condiciones.push(`(lower(p.nombre) LIKE $${params.length - 1}
                      OR lower(coalesce(p.principio_activo, '')) LIKE $${params.length - 1}
                      OR lower(coalesce(p.laboratorio, '')) LIKE $${params.length - 1}
                      OR p.codigo_barras = $${params.length} OR p.codigo_barras_caja = $${params.length})`);
  }
  if (opciones.categoriaId) {
    params.push(opciones.categoriaId);
    condiciones.push(`p.categoria_id = $${params.length}`);
  }
  if (opciones.filtro === 'bajos') condiciones.push('p.stock <= p.umbral_stock_bajo');
  if (opciones.filtro === 'agotados') {
    condiciones.push(`(p.stock <= 0 OR (NOT p.vende_por_unidad AND p.stock < p.unidades_por_caja))`);
  }
  params.push(Math.min(opciones.limite ?? 500, 1000));

  const filas = await consulta<FilaProducto>(
    `${SELECT_PRODUCTO} WHERE ${condiciones.join(' AND ')}
      ORDER BY lower(p.nombre) LIMIT $${params.length}`,
    params,
  );
  return filas.map(aProducto);
}

export async function productoPorId(id: number): Promise<Producto | null> {
  const f = await unaFila<FilaProducto>(`${SELECT_PRODUCTO} WHERE p.id = $1`, [id]);
  return f ? aProducto(f) : null;
}

export async function listarCategorias(): Promise<{ id: number; nombre: string }[]> {
  return consulta('SELECT id, nombre FROM categorias ORDER BY lower(nombre)');
}

export async function contarAlertas(): Promise<{ bajos: number; agotados: number }> {
  const f = await unaFila<{ bajos: number; agotados: number }>(
    `SELECT count(*) FILTER (WHERE stock <= umbral_stock_bajo)::int AS bajos,
            count(*) FILTER (WHERE stock <= 0 OR (NOT vende_por_unidad AND stock < unidades_por_caja))::int AS agotados
       FROM productos WHERE activo = TRUE`,
  );
  return f ?? { bajos: 0, agotados: 0 };
}
