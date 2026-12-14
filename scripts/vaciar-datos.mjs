// Vacía la tienda UNA sola vez (pedido del dueño el 14 de diciembre de 2026: "todo, ventas también").
// Borra productos, fotos, catálogo precargado, ventas, compras, lotes, cierres, bases de caja y auditoría.
// Deja como están: usuarios, datos de la tienda (ajustes) y categorías.
// Corre en el despliegue de producción (ver vercel.json). Queda anotado en la tabla "mantenimientos",
// así que en los despliegues siguientes no vuelve a borrar nada.
import pg from 'pg';

const NOMBRE = 'vaciado-2026-12-14';
const url = process.env.DATABASE_URL;
const permitido = process.env.VERCEL_ENV === 'production' || process.env.VACIAR_LOCAL === '1';
if (!url || !permitido) {
  console.log('Vaciado: no corre aquí (solo en producción).');
  process.exit(0);
}

// De las que dependen de otras a las que no dependen de nadie
const TABLAS = [
  'venta_lotes', 'detalle_venta', 'compra_detalle', 'lotes', 'auditoria', 'ventas', 'compras',
  'imagenes_producto', 'productos', 'cierres_caja', 'aperturas_caja', 'catalogo_productos', 'catalogo_cargas',
];

const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/');
const cliente = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: true } });
await cliente.connect();
try {
  await cliente.query(`CREATE TABLE IF NOT EXISTS mantenimientos (
    nombre    VARCHAR(60) PRIMARY KEY,
    hecho_en  TIMESTAMPTZ NOT NULL DEFAULT now(),
    detalle   JSONB
  )`);
  const hecho = (await cliente.query('SELECT hecho_en FROM mantenimientos WHERE nombre = $1', [NOMBRE])).rows[0];
  if (hecho) {
    console.log(`Vaciado: ya se hizo el ${hecho.hecho_en.toISOString()}; no se borra nada.`);
  } else {
    const contar = async () => {
      const c = {};
      for (const t of TABLAS) c[t] = Number((await cliente.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
      return c;
    };
    const antes = await contar();
    console.log('Vaciado: registros antes de borrar:', JSON.stringify(antes));
    await cliente.query('BEGIN');
    await cliente.query(`TRUNCATE ${TABLAS.join(', ')} RESTART IDENTITY`);
    await cliente.query('INSERT INTO mantenimientos (nombre, detalle) VALUES ($1, $2)', [NOMBRE, JSON.stringify({ antes })]);
    await cliente.query('COMMIT');
    const despues = await contar();
    console.log('Vaciado: registros después de borrar:', JSON.stringify(despues));
    const quedan = (await cliente.query(
      `SELECT (SELECT count(*) FROM usuarios) AS usuarios, (SELECT count(*) FROM categorias) AS categorias,
              (SELECT count(*) FROM ajustes) AS ajustes`)).rows[0];
    console.log('Vaciado: se conservan:', JSON.stringify(quedan));
  }
} catch (e) {
  await cliente.query('ROLLBACK').catch(() => {});
  throw e;
} finally {
  await cliente.end();
}
