'use client';

import { useActionState, useState } from 'react';
import { iniciarSesion, type EstadoLogin } from './acciones';

export function FormularioLogin() {
  const [estado, accion, enviando] = useActionState<EstadoLogin, FormData>(iniciarSesion, {});
  const [verClave, setVerClave] = useState(false);
  return (
    <form action={accion}>
      {estado.error && <p className="mensaje error" role="alert">{estado.error}</p>}
      <label htmlFor="username">Usuario</label>
      <input id="username" name="username" autoComplete="username" autoCapitalize="none"
        autoCorrect="off" spellCheck={false} required autoFocus />
      <label htmlFor="password">Clave</label>
      <input id="password" name="password" type={verClave ? 'text' : 'password'} autoComplete="current-password"
        autoCapitalize="none" autoCorrect="off" spellCheck={false} required />
      <label className="ver-clave">
        <input type="checkbox" checked={verClave} onChange={(e) => setVerClave(e.target.checked)} /> Mostrar clave
      </label>
      <div className="acciones-form">
        <button type="submit" className="grande" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Ingresar'}
        </button>
      </div>
    </form>
  );
}
