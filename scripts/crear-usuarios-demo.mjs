// Crea UNA sola vez las cuentas de prueba que se muestran en la pantalla de ingreso
// (pedido del dueño el 20 de diciembre de 2026). Deben coincidir con src/lib/demo.ts.
// No toca ninguna otra cuenta. Si un usuario con ese nombre ya existe, no lo cambia.
// Corre en el despliegue de producción (ver vercel.json) y queda anotado en "mantenimientos".
// En tu PC: CREAR_DEMO_LOCAL=1 node --env-file-if-exists=.env.local scripts/crear-usuarios-demo.mjs
import bcrypt from 'bcryptjs';
import pg from 'pg';

const NOMBRE = 'usuarios-demo-2026-12-20';
const USUARIOS = [
  { usuario: 'admin-demo', clave: 'Admin2026', nombre: 'Administrador de prueba', rol: 'ADMIN' },
  { usuario: 'cajero-demo', clave: 'Cajero2026', nombre: 'Cajero de prueba', rol: 'CAJERO' },
];

const url = process.env.DATABASE_URL;
const permitido = process.env.VERCEL_ENV === 'production' || process.env.CREAR_DEMO_LOCAL === '1';
if (!url || !permitido) {
  console.log('Usuarios de prueba: no corre aquí (solo en producción).');
  process.exit(0);
}
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/');
const cliente = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: true } });
await cliente.connect();
try {
  await cliente.query(`CREATE TABLE IF NOT EXISTS mantenimientos (
    nombre VARCHAR(60) PRIMARY KEY, hecho_en TIMESTAMPTZ NOT NULL DEFAULT now(), detalle JSONB)`);
  const hecho = (await cliente.query('SELECT hecho_en FROM mantenimientos WHERE nombre = $1', [NOMBRE])).rows[0];
  if (hecho) {
    console.log(`Usuarios de prueba: ya se crearon el ${hecho.hecho_en.toISOString()}; no se cambia nada.`);
  } else {
    await cliente.query('BEGIN');
    const creados = [];
    for (const u of USUARIOS) {
      const r = await cliente.query(
        `INSERT INTO usuarios (username, nombre_completo, password_hash, rol, es_demo)
         VALUES ($1, $2, $3, $4, TRUE) ON CONFLICT (username) DO NOTHING RETURNING id`,
        [u.usuario, u.nombre, await bcrypt.hash(u.clave, 12), u.rol]);
      if (r.rowCount) creados.push(u.usuario);
    }
    await cliente.query('INSERT INTO mantenimientos (nombre, detalle) VALUES ($1, $2)', [NOMBRE, JSON.stringify({ creados })]);
    await cliente.query('COMMIT');
    console.log(`Usuarios de prueba creados: ${creados.join(', ') || 'ninguno (ya existían)'}`);
  }
} catch (e) {
  await cliente.query('ROLLBACK').catch(() => {});
  throw e;
} finally {
  await cliente.end();
}
