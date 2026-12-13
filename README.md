# nn-tienda

Sistema de ventas e inventario para tiendas pequeñas (droguería, minimercado, aseo, comida).
Funciona en PC y en celular, y se publica gratis en **Vercel** con la base de datos en **Neon** (PostgreSQL).

## Qué hace

- **Productos de cualquier tipo**
  - Por unidad (una pasta, un jabón), por empaque completo (caja, sobre, paquete…) o de las dos formas.
  - Opción para decidir si un producto **se vende suelto o no** (por ejemplo, un sobre que solo se vende completo).
  - A granel por kilo, libra o litro (arroz, aceite…), con cantidades como 1,5 kg.
  - Precio por unidad y precio por empaque, cada uno con su código de barras.
- **Inventario en cajas y sueltas**: muestra “3 cajas + 5 sueltas (41 und)” y se descuenta solo al vender por unidad o por caja.
- **Ventas** rápidas: búsqueda por nombre, lector de códigos USB o cámara del celular, efectivo con vueltas, transferencia (Nequi, Daviplata) o tarjeta.
- **Registro de cuentas** por fechas, con cada cuenta lista para **imprimir** o descargar en **PDF**.
- **Cierre de caja** diario: compara el efectivo contado con el esperado y guarda el historial (también en PDF).
- **Usuarios** con dos roles: administrador (todo) y cajero (vende y ve cuentas, sin costos ni ganancias).

## Cómo está hecho (y por qué)

| Parte | Tecnología | Por qué |
|---|---|---|
| Página y servidor | Next.js 16 (React, TypeScript) | Vercel lo corre de forma nativa, sin servidores que “se duermen”. |
| Base de datos | PostgreSQL en Neon | Plan gratis, funciona muy bien con Vercel. |
| Sesiones | Cookie firmada (JWT) `httpOnly` | El navegador no la puede leer con JavaScript; dura 12 horas. |
| Contraseñas | bcrypt (costo 12) | Nunca se guarda la contraseña, solo su “huella”. |
| PDF | pdf-lib | Se arma en el servidor, el archivo pesa muy poco. |

Decisiones importantes:

- **El dinero se maneja en centavos y las cantidades en milésimas (números enteros).** Así no aparecen errores como 0,1 + 0,2 = 0,30000000000000004. Ver `src/lib/numeros.ts`.
- **El inventario se guarda solo en unidades**; las cajas se calculan. Así nunca se descuadra “cajas” contra “sueltas”.
- **Cada venta es una transacción**: si algo falla (por ejemplo, no alcanza el inventario), no se guarda nada. Los precios los calcula el servidor, no el navegador.
- **Seguridad**
  - Las páginas revisan la sesión y el rol en el servidor.
  - Tras 5 claves malas, la cuenta se bloquea 15 minutos.
  - Al cambiar la clave o desactivar a alguien, se cierran sus sesiones.
  - Los encabezados de seguridad (CSP, HSTS, anti-iframe) están en `next.config.ts`.
  - Los formularios están protegidos contra CSRF por Next.js.
- El proyecto Java anterior quedó en `java-original/` como referencia.

## Estructura

```
db/schema.sql            Tablas de la base de datos
scripts/                 Crear tablas y el primer administrador
proxy.ts                 Filtro rápido: sin sesión, al login
src/lib/                 Lógica: base de datos, sesión, números, fechas, PDF
src/app/login/           Inicio de sesión
src/app/(app)/           Páginas internas: inicio, vender, productos, cuentas, cierre, usuarios…
src/components/          Menú, lector de códigos, botones
tests/                   Pruebas de los cálculos
```

## Probar en tu PC

Necesitas Node.js 20 o más nuevo.

1. `npm install`
2. Copia `.env.example` como `.env.local` y llena `DATABASE_URL` (de Neon o de un PostgreSQL local) y `SESSION_SECRET` (el comando para generarlo está en el archivo).
3. `npm run db:setup` crea las tablas.
4. `npm run crear-admin -- tuusuario "Tu Nombre"` te pide la contraseña.
5. `npm run dev` y abre http://localhost:3000

Antes de subir cambios: `npm test` y `npm run typecheck`.

## Publicar en Vercel

1. En [Vercel](https://vercel.com) importa el repositorio de GitHub.
2. En el proyecto, pestaña **Storage**, crea una base **Neon** en plan gratis y conéctala al proyecto. Vercel agrega `DATABASE_URL` solo.
3. En **Settings → Environment Variables** agrega `SESSION_SECRET` (uno nuevo, distinto al de tu PC), `TIENDA_ZONA_HORARIA=America/Bogota` y `CODIGO_PRIMER_USO` (un texto largo y aleatorio).
4. Despliega. En cada despliegue se crean o actualizan las tablas solas (`vercel.json` corre `scripts/setup-db.mjs` antes de construir).
5. Abre la dirección de la tienda: como aún no hay usuarios, te lleva a **Primer uso**, donde escribes el `CODIGO_PRIMER_USO` y creas tu administrador. Después esa página deja de funcionar.

Nunca subas `.env.local` a GitHub: ya está en `.gitignore`.
