'use client';

import { useActionState } from 'react';
import { crearPrimerAdmin, type EstadoPrimerUso } from './acciones';

export function FormularioPrimerUso() {
  const [estado, accion, enviando] = useActionState<EstadoPrimerUso, FormData>(crearPrimerAdmin, {});
  return (
    <form action={accion}>
      {estado.error && <p className="mensaje error" role="alert">{estado.error}</p>}
      <label htmlFor="codigo">Código de primer uso</label>
      <input id="codigo" name="codigo" autoComplete="off" autoCapitalize="none" required />
      <label htmlFor="nombre">Tu nombre</label>
      <input id="nombre" name="nombre" autoComplete="name" required />
      <label htmlFor="username">Usuario para entrar</label>
      <input id="username" name="username" autoComplete="username" autoCapitalize="none" required />
      <label htmlFor="clave">Contraseña (8 o más, con letras y un número)</label>
      <input id="clave" name="clave" type="password" autoComplete="new-password" required />
      <label htmlFor="clave2">Repite la contraseña</label>
      <input id="clave2" name="clave2" type="password" autoComplete="new-password" required />
      <div className="acciones-form">
        <button type="submit" className="grande" disabled={enviando}>
          {enviando ? 'Creando…' : 'Crear administrador'}
        </button>
      </div>
    </form>
  );
}
