/**
 * Cuentas de prueba de la página de muestra. Se muestran debajo del formulario de ingreso
 * para que cualquiera pueda entrar a mirar. Las crea scripts/crear-usuarios-demo.mjs
 * (si cambias algo aquí, cámbialo también allá).
 * Estas cuentas no pueden cambiar su usuario ni su clave, ni crear usuarios o cambiar cuentas.
 * La cuenta de administrador del dueño NO se muestra nunca.
 */
export const USUARIOS_DEMO = [
  { usuario: 'admin-demo', clave: 'Admin2026', titulo: 'Administrador', rol: 'ADMIN' },
  { usuario: 'cajero-demo', clave: 'Cajero2026', titulo: 'Usuario nuevo (cajero)', rol: 'CAJERO' },
] as const;
