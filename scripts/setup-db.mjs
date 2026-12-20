// Crea las tablas en la base de datos (se puede correr varias veces sin dañar nada).
// Uso: npm run db:setup   (lee DATABASE_URL de .env.local)
// En Vercel corre solo en cada despliegue, antes de construir la página (ver vercel.json).
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('Falta DATABASE_URL. En tu PC: cópiala de Neon en .env.local. En Vercel: conecta la base de Neon en la pestaña Storage del proyecto.');
  process.exit(1);
}
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/');
const cliente = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: true } });
await cliente.connect();
cliente.on('notice', (n) => { if (n.code === '00000') console.log(n.message); });
const sql = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
await cliente.query(sql);
await cliente.end();
console.log('Listo: tablas creadas o actualizadas.');
