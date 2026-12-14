'use client';

import { useActionState } from 'react';
import { iniciarSesion, type EstadoLogin } from './acciones';

export function FormularioLogin() {
  const [estado, accion, enviando] = useActionState<EstadoLogin, FormData>(iniciarSesion, {});
  return (
    <form action={accion}>
      {estado.error && <p className="mensaje error" role="alert">{estado.error}</p>}
      <label htmlFor="username">Usuario</label>
      <input id="username" name="username" autoComplete="username" autoCapitalize="none" required autoFocus />
      <label htmlFor="password">Clave</label>
      <input id="password" name="password" type="password" autoComplete="current-password" required />
      <div className="acciones-form">
        <button type="submit" className="grande" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Ingresar'}
        </button>
      </div>
    </form>
  );
}
