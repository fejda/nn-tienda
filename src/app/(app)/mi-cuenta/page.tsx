import type { Metadata } from 'next';
import { requerirUsuario } from '@/lib/auth';
import { cambiarMiClave, cambiarMiUsuario } from './acciones';

export const metadata: Metadata = { title: 'Mi cuenta' };

const ERRORES: Record<string, string> = {
  demo: 'Esta es una cuenta de prueba: su usuario y su clave no se pueden cambiar.',
  actual: 'La contraseña actual no es correcta.',
  repetir: 'Las dos contraseñas nuevas no coinciden.',
  debil: 'La nueva contraseña debe tener al menos 8 caracteres, con letras y números.',
  'clave-usuario': 'Para cambiar el usuario, escribe bien tu contraseña actual.',
  'usuario-formato': 'El usuario debe tener de 3 a 50 letras o números, sin espacios ni tildes. También se permiten punto, guion y guion bajo.',
  'usuario-igual': 'Ese ya es tu usuario.',
  'usuario-ocupado': 'Ese usuario ya lo tiene otra persona. Elige otro.',
};

export default async function MiCuenta({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const yo = await requerirUsuario();
  const sp = await searchParams;
  return (
    <div className="contenido-angosto">
      <h1>Mi cuenta</h1>
      <p>{yo.nombre} · {yo.username} · {yo.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</p>
      {sp.ok === 'usuario' && <p className="mensaje ok">Usuario cambiado. Desde ahora entras con «{yo.username}».</p>}
      {sp.ok && sp.ok !== 'usuario' && <p className="mensaje ok">Contraseña cambiada. Se cerró la sesión en los demás equipos.</p>}
      {sp.error && ERRORES[sp.error] && <p className="mensaje error">{ERRORES[sp.error]}</p>}
      <form action={cambiarMiUsuario} className="panel">
        <h2>Cambiar usuario</h2>
        <label htmlFor="usuario">Nuevo usuario</label>
        <input id="usuario" name="usuario" defaultValue={yo.username} required minLength={3} maxLength={50}
          autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        <p className="ayuda">De 3 a 50 letras o números, sin espacios ni tildes. Las mayúsculas no cuentan.</p>
        <label htmlFor="claveUsuario">Tu contraseña actual</label>
        <input id="claveUsuario" name="claveUsuario" type="password" autoComplete="current-password" required />
        <div className="acciones-form"><button type="submit">Cambiar usuario</button></div>
      </form>
            <form action={cambiarMiClave} className="panel">
        <h2>Cambiar contraseña</h2>
        <label htmlFor="actual">Contraseña actual</label>
        <input id="actual" name="actual" type="password" autoComplete="current-password" required />
        <label htmlFor="nueva">Nueva contraseña</label>
        <input id="nueva" name="nueva" type="password" autoComplete="new-password" required minLength={8} />
        <label htmlFor="repetir">Repite la nueva contraseña</label>
        <input id="repetir" name="repetir" type="password" autoComplete="new-password" required minLength={8} />
        <div className="acciones-form"><button type="submit">Cambiar contraseña</button></div>
      </form>
    </div>
  );
}
