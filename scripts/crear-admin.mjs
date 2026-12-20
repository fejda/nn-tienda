// Crea el primer administrador (o cambia su contraseña si ya existe).
// Uso: npm run crear-admin -- usuario "Nombre Completo"
// La contraseña se pide aparte y no se muestra en pantalla.
import readline from 'node:readline';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const [username, ...resto] = process.argv.slice(2);
const nombre = resto.join(' ').trim();
if (!username || !nombre || !/^[a-z0-9._-]{3,50}$/.test(username)) {
  console.error('Uso: npm run crear-admin -- usuario "Nombre Completo"   (usuario en minúsculas, sin espacios)');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) { console.error('Falta DATABASE_URL en .env.local'); process.exit(1); }

function preguntarOculto(pregunta) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(pregunta)) rl.output.write(s); };
    rl.question(pregunta, (r) => { rl.close(); process.stdout.write('\n'); resolve(r); });
  });
}

const clave = process.env.CLAVE_ADMIN ?? await preguntarOculto('Contraseña (mínimo 8, con letras y números): ');
if (clave.length < 8 || clave.length > 72 || !/[A-Za-z]/.test(clave) || !/\d/.test(clave)) {
  console.error('La contraseña debe tener 8 a 72 caracteres, con letras y al menos un número.');
  process.exit(1);
}
const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url) || url.includes('host=/');
const cliente = new pg.Client({ connectionString: url, ssl: local ? false : { rejectUnauthorized: true } });
await cliente.connect();
const hash = await bcrypt.hash(clave, 12);
await cliente.query(
  `INSERT INTO usuarios (username, nombre_completo, password_hash, rol) VALUES ($1, $2, $3, 'ADMIN')
   ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, rol = 'ADMIN', activo = TRUE,
          intentos_fallidos = 0, bloqueado_hasta = NULL, sesion_version = usuarios.sesion_version + 1`,
  [username, nombre, hash],
);
await cliente.end();
console.log(`Administrador "${username}" listo. Ya puedes entrar.`);
