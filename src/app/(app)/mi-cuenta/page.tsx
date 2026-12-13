import type { Metadata } from 'next';
import { requerirUsuario } from '@/lib/auth';
import { cambiarMiClave } from './acciones';

export const metadata: Metadata = { title: 'Mi cuenta' };

const ERRORES: Record<string, string> = {
  actual: 'La contraseña actual no es correcta.',
  repetir: 'Las dos contraseñas nuevas no coinciden.',
  debil: 'La nueva contraseña debe tener al menos 8 caracteres, con letras y números.',
};

export default async function MiCuenta({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const yo = await requerirUsuario();
  const sp = await searchParams;
  return (
    <div className="contenido-angosto">
      <h1>Mi cuenta</h1>
      <p>{yo.nombre} · {yo.username} · {yo.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</p>
      {sp.ok && <p className="mensaje ok">Contraseña cambiada. Se cerró la sesión en los demás equipos.</p>}
      {sp.error && ERRORES[sp.error] && <p className="mensaje error">{ERRORES[sp.error]}</p>}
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
