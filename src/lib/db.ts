import 'server-only';
import { Pool, types, type PoolClient, type QueryResultRow } from 'pg';

// Las fechas (DATE) se dejan como texto "2026-12-13" para que la zona horaria
// del servidor no las corra un día. Los BIGINT (ids) se convierten a número.
types.setTypeParser(1082, (v) => v);
types.setTypeParser(20, (v) => Number(v));

/**
 * Conexión a PostgreSQL (Neon en producción).
 *
 * Se crea UN solo "pool" de conexiones y se reutiliza. En desarrollo Next.js
 * recarga los módulos a cada rato, por eso se guarda en globalThis.
 *
 * REGLA DE ORO: los datos del usuario SIEMPRE van como parámetros ($1, $2...),
 * nunca pegados dentro del texto SQL. Así no hay inyección SQL.
 */

const globalParaPool = globalThis as unknown as { nnPool?: Pool };

function crearPool(): Pool {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('Falta la variable de entorno DATABASE_URL (mira .env.example)');
  }
  const esLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/');
  return new Pool({
    connectionString: url,
    // Neon exige conexión cifrada; en tu PC (localhost) no hace falta
    ssl: esLocal ? undefined : { rejectUnauthorized: true },
    max: 5,
    idleTimeoutMillis: 10_000,
  });
}

export function pool(): Pool {
  if (!globalParaPool.nnPool) globalParaPool.nnPool = crearPool();
  return globalParaPool.nnPool;
}

/** Consulta simple que devuelve las filas. */
export async function consulta<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool().query<T>(sql, params);
  return r.rows;
}

/** Consulta que devuelve una sola fila (o null). */
export async function unaFila<T extends QueryResultRow>(sql: string, params: unknown[] = []): Promise<T | null> {
  const filas = await consulta<T>(sql, params);
  return filas[0] ?? null;
}

/** Quién hace el cambio y por qué: la base de datos lo anota en la auditoría (ver db/schema.sql). */
export type ContextoAuditoria = { usuarioId: number; motivo: string };

/**
 * Ejecuta varias consultas como una TRANSACCIÓN: o se guardan todas o ninguna.
 * Si algo lanza un error dentro de `trabajo`, se hace ROLLBACK automáticamente.
 * Con `contexto`, los cambios de precio o inventario quedan auditados a nombre de ese usuario.
 */
export async function transaccion<T>(trabajo: (cliente: PoolClient) => Promise<T>, contexto?: ContextoAuditoria): Promise<T> {
  const cliente = await pool().connect();
  try {
    await cliente.query('BEGIN');
    if (contexto) {
      await cliente.query("SELECT set_config('nn.usuario_id', $1, true), set_config('nn.motivo', $2, true)",
        [String(contexto.usuarioId), contexto.motivo]);
    }
    const resultado = await trabajo(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (e) {
    await cliente.query('ROLLBACK');
    throw e;
  } finally {
    cliente.release();
  }
}
