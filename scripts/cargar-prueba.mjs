// Carga productos de PRUEBA UNA sola vez (pedido del dueño el 20 de diciembre de 2026).
// Todos empiezan por "Prueba" (también sus categorías), para reconocerlos y quitarlos después.
// Los códigos de barras empiezan por 299: ese rango es de uso interno y no choca con productos reales.
// No borra ni cambia nada que ya exista: si un código o un nombre ya está, ese producto se salta.
// Corre en el despliegue de producción (ver vercel.json) y queda anotado en la tabla "mantenimientos",
// así que en los despliegues siguientes no vuelve a cargar nada.
// En tu PC: CARGAR_PRUEBA_LOCAL=1 node --env-file-if-exists=.env.local scripts/cargar-prueba.mjs
import pg from 'pg';

const NOMBRE = 'productos-prueba-2026-12-20';
const url = process.env.DATABASE_URL;
const permitido = process.env.VERCEL_ENV === 'production' || process.env.CARGAR_PRUEBA_LOCAL === '1';
if (!url || !permitido) {
  console.log('Productos de prueba: no corre aquí (solo en producción).');
  process.exit(0);
}

/** Código EAN-13 con su dígito de control, para que la cámara y el lector USB lo lean. */
function ean13(base12) {
  const d = base12.split('').map(Number);
  const suma = d.reduce((s, n, i) => s + n * (i % 2 === 0 ? 1 : 3), 0);
  return base12 + String((10 - (suma % 10)) % 10);
}
const codigo = (n) => ean13(`2990000${String(n).padStart(5, '0')}`);
const codigoCaja = (n) => ean13(`2991000${String(n).padStart(5, '0')}`);

/** Fecha AAAA-MM-DD a tantos días de hoy (negativo = ya pasó). */
function enDias(dias) {
  const f = new Date();
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

const CATEGORIAS = ['Prueba Medicamentos', 'Prueba Aseo personal', 'Prueba Bebidas', 'Prueba Mecato', 'Prueba Abarrotes', 'Prueba Bebés'];

// precio y costo en pesos; stock y aviso en unidades (kg o litros si es granel)
// empaque: [nombre, unidades, precio]; sueltos: false = solo se vende el empaque completo
// vence: días desde hoy de un lote con "loteCant" unidades
const P = [
  { n: 'Prueba Acetaminofén 500 mg tableta', c: 0, precio: 300, costo: 180, empaque: ['caja', 100, 25000], stock: 300, aviso: 50, vence: 400, loteCant: 300, formula: false },
  { n: 'Prueba Ibuprofeno 400 mg tableta', c: 0, precio: 500, costo: 300, empaque: ['sobre', 10, 4500], stock: 120, aviso: 20, vence: 45, loteCant: 60 },
  { n: 'Prueba Loratadina 10 mg tableta', c: 0, precio: 700, costo: 400, empaque: ['caja', 10, 6500], stock: 40, aviso: 10, vence: 250, loteCant: 40 },
  { n: 'Prueba Amoxicilina 500 mg cápsula', c: 0, precio: 900, costo: 550, empaque: ['caja', 50, 40000], stock: 100, aviso: 20, vence: 180, loteCant: 100, formula: true },
  { n: 'Prueba Sales de rehidratación sobre', c: 0, precio: 1500, costo: 900, stock: 30, aviso: 5, vence: -10, loteCant: 4 },
  { n: 'Prueba Jarabe para la tos 120 ml', c: 0, precio: 12000, costo: 7800, stock: 12, aviso: 3, vence: 300, loteCant: 12 },
  { n: 'Prueba Curitas x 10', c: 0, sueltos: false, empaque: ['sobre', 10, 2500], costo: 150, stock: 50, aviso: 10 },
  { n: 'Prueba Alcohol antiséptico 350 ml', c: 0, precio: 6500, costo: 4200, stock: 18, aviso: 4 },
  { n: 'Prueba Vitamina C 500 mg tableta', c: 0, precio: 400, costo: 220, empaque: ['frasco', 100, 32000], stock: 200, aviso: 30, vence: 30, loteCant: 100 },
  { n: 'Prueba Crema dental 100 ml', c: 1, precio: 5500, costo: 3600, stock: 24, aviso: 6 },
  { n: 'Prueba Jabón de baño 110 g', c: 1, precio: 3200, costo: 2000, empaque: ['paquete', 3, 8900], stock: 36, aviso: 6 },
  { n: 'Prueba Champú 400 ml', c: 1, precio: 14500, costo: 9800, stock: 10, aviso: 2 },
  { n: 'Prueba Desodorante en barra', c: 1, precio: 11000, costo: 7200, stock: 8, aviso: 2 },
  { n: 'Prueba Toallas higiénicas x 10', c: 1, precio: 6800, costo: 4500, stock: 15, aviso: 4 },
  { n: 'Prueba Gaseosa cola 400 ml', c: 2, precio: 2500, costo: 1600, empaque: ['paca', 12, 27000], stock: 48, aviso: 12, vence: 120, loteCant: 48 },
  { n: 'Prueba Agua sin gas 600 ml', c: 2, precio: 2000, costo: 1100, empaque: ['paca', 24, 42000], stock: 72, aviso: 24 },
  { n: 'Prueba Jugo de naranja 1 litro', c: 2, precio: 5500, costo: 3700, stock: 12, aviso: 3, vence: 20, loteCant: 12 },
  { n: 'Prueba Bebida hidratante 500 ml', c: 2, precio: 4000, costo: 2600, stock: 20, aviso: 5 },
  { n: 'Prueba Papas fritas 45 g', c: 3, precio: 2800, costo: 1800, empaque: ['caja', 12, 30000], stock: 24, aviso: 6, vence: 90, loteCant: 24 },
  { n: 'Prueba Chocolatina 30 g', c: 3, precio: 2000, costo: 1200, empaque: ['caja', 24, 42000], stock: 30, aviso: 8 },
  { n: 'Prueba Galletas de soda x 6', c: 3, precio: 3500, costo: 2300, stock: 14, aviso: 4 },
  { n: 'Prueba Chicle de menta', c: 3, precio: 200, costo: 100, empaque: ['caja', 100, 17000], stock: 100, aviso: 20 },
  { n: 'Prueba Arroz a granel', c: 4, medida: 'KG', precio: 4200, costo: 3300, stock: 25, aviso: 5 },
  { n: 'Prueba Azúcar a granel', c: 4, medida: 'KG', precio: 4000, costo: 3100, stock: 20, aviso: 4 },
  { n: 'Prueba Aceite vegetal a granel', c: 4, medida: 'L', precio: 9000, costo: 7000, stock: 10, aviso: 2 },
  { n: 'Prueba Huevos AA', c: 4, precio: 600, costo: 450, empaque: ['cubeta', 30, 16500], stock: 60, aviso: 15, vence: 15, loteCant: 30 },
  { n: 'Prueba Leche entera 1 litro', c: 4, precio: 4800, costo: 3900, stock: 18, aviso: 6, vence: 8, loteCant: 18 },
  { n: 'Prueba Pañales etapa 3 x 30', c: 5, sueltos: false, empaque: ['paquete', 30, 52000], costo: 1300, stock: 60, aviso: 30 },
  { n: 'Prueba Pañitos húmedos x 50', c: 5, precio: 7500, costo: 5000, stock: 12, aviso: 3 },
  { n: 'Prueba Crema antipañalitis 60 g', c: 5, precio: 13000, costo: 8500, stock: 6, aviso: 2, vence: 365, loteCant: 6 },
  { n: 'Prueba Producto sin categoría', c: null, precio: 1000, costo: 600, stock: 10, aviso: 2 },
  { n: 'Prueba Producto agotado', c: 0, precio: 3000, costo: 2000, stock: 0, aviso: 0 },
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
    console.log(`Productos de prueba: ya se cargaron el ${hecho.hecho_en.toISOString()}; no se carga nada.`);
  } else {
    await cliente.query('BEGIN');
    await cliente.query("SELECT set_config('nn.motivo', 'EDICION', true)");
    const idCategoria = [];
    for (const nombre of CATEGORIAS) {
      await cliente.query('INSERT INTO categorias (nombre) VALUES ($1) ON CONFLICT (nombre) DO NOTHING', [nombre]);
      idCategoria.push((await cliente.query('SELECT id FROM categorias WHERE nombre = $1', [nombre])).rows[0].id);
    }
    let creados = 0, saltados = 0, lotes = 0;
    for (const [i, p] of P.entries()) {
      const n = i + 1;
      const cod = codigo(n);
      const conEmpaque = !!p.empaque;
      const codCaja = conEmpaque ? codigoCaja(n) : null;
      const ya = (await cliente.query(
        `SELECT 1 FROM productos WHERE codigo_barras = ANY($1) OR codigo_barras_caja = ANY($1)
            OR (activo AND lower(nombre) = lower($2)) LIMIT 1`,
        [[cod, codCaja].filter(Boolean), p.n])).rows[0];
      if (ya) { saltados++; continue; }
      const sueltos = p.sueltos !== false;
      const precioUnidad = sueltos ? p.precio : null;
      const base = sueltos ? p.precio : p.empaque[2] / p.empaque[1];
      const margen = Math.round((base / p.costo - 1) * 1000) / 10;
      const r = await cliente.query(
        `INSERT INTO productos (nombre, categoria_id, codigo_barras, unidad_medida, vende_por_unidad, precio_unidad, costo_unidad,
                                nombre_empaque, unidades_por_caja, precio_caja, codigo_barras_caja, stock, umbral_stock_bajo,
                                margen, requiere_formula, sku, descripcion)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17) RETURNING id`,
        [p.n, p.c === null ? null : idCategoria[p.c], cod, p.medida ?? 'UND', sueltos, precioUnidad, p.costo,
         conEmpaque ? p.empaque[0] : 'caja', conEmpaque ? p.empaque[1] : null, conEmpaque ? p.empaque[2] : null, codCaja,
         p.stock, p.aviso, margen, !!p.formula, `PRUEBA-${String(n).padStart(3, '0')}`, 'Producto de prueba: se puede borrar.']);
      creados++;
      if (p.vence !== undefined && p.loteCant > 0) {
        await cliente.query(
          'INSERT INTO lotes (producto_id, codigo, vencimiento, cantidad_inicial, cantidad) VALUES ($1, $2, $3, $4, $4)',
          [r.rows[0].id, `PRUEBA-L${n}`, enDias(p.vence), p.loteCant]);
        lotes++;
      }
    }
    await cliente.query('INSERT INTO mantenimientos (nombre, detalle) VALUES ($1, $2)',
      [NOMBRE, JSON.stringify({ creados, saltados, lotes })]);
    await cliente.query('COMMIT');
    console.log(`Productos de prueba: ${creados} creados, ${saltados} saltados (ya existían), ${lotes} lotes con vencimiento.`);
  }
} catch (e) {
  await cliente.query('ROLLBACK').catch(() => {});
  throw e;
} finally {
  await cliente.end();
}
