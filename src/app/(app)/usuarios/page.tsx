import type { Metadata } from 'next';
import { requerirAdmin } from '@/lib/auth';
import { consulta } from '@/lib/db';
import { BotonConfirmar } from '@/components/BotonConfirmar';
import { cambiarActivo, crearUsuario, restablecerClave } from './acciones';

export const metadata: Metadata = { title: 'Usuarios' };

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function PaginaUsuarios({ searchParams }: Props) {
  const yo = await requerirAdmin();
  const { msg } = await searchParams;
  const usuarios = await consulta<{ id: number; username: string; nombre_completo: string; rol: string; activo: boolean }>(
    'SELECT id, username, nombre_completo, rol, activo FROM usuarios ORDER BY activo DESC, nombre_completo',
  );

  return (
    <div className="contenido-angosto">
      <h1>Usuarios</h1>
      {msg && <p className="mensaje aviso">{msg.slice(0, 200)}</p>}
      <p className="ayuda">El administrador maneja productos, precios, cierres y usuarios. El cajero solo vende y ve cuentas.</p>

      <div className="tabla-marco" style={{ margin: '1rem 0' }}>
        <table className="tabla responsiva">
          <thead><tr><th>Nombre</th><th>Rol</th><th>Estado</th><th></th></tr></thead>
          <tbody>{usuarios.map((u) => (
            <tr key={u.id}>
              <td><strong>{u.nombre_completo}</strong><div className="pequeno suave">{u.username}</div></td>
              <td data-titulo="Rol">{u.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</td>
              <td data-titulo="Estado">{u.activo ? <span className="etiqueta ok">Activo</span> : <span className="etiqueta agotado">Inactivo</span>}</td>
              <td>
                <details>
                  <summary className="boton secundario chico">Opciones</summary>
                  <form action={restablecerClave} className="fila" style={{ marginTop: '.5rem' }}>
                    <input type="hidden" name="id" value={u.id} />
                    <input name="clave" type="password" autoComplete="new-password" placeholder="Nueva contraseña" aria-label="Nueva contraseña" style={{ flex: 1 }} />
                    <button type="submit" className="chico">Cambiar</button>
                  </form>
                  {u.id !== yo.id && (
                    <form action={cambiarActivo} style={{ marginTop: '.5rem' }}>
                      <input type="hidden" name="id" value={u.id} />
                      <input type="hidden" name="activar" value={u.activo ? '0' : '1'} />
                      <BotonConfirmar className={`chico ${u.activo ? 'peligro' : ''}`} pregunta={u.activo ? `¿Desactivar a ${u.nombre_completo}?` : `¿Activar a ${u.nombre_completo}?`}>
                        {u.activo ? 'Desactivar' : 'Activar'}
                      </BotonConfirmar>
                    </form>
                  )}
                </details>
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      <form action={crearUsuario} className="panel">
        <h2>Nuevo usuario</h2>
        <div className="rejilla-2">
          <div><label htmlFor="nombre">Nombre</label><input id="nombre" name="nombre" required maxLength={120} /></div>
          <div><label htmlFor="username">Usuario (para entrar)</label><input id="username" name="username" required autoCapitalize="none" autoComplete="off" maxLength={50} /></div>
          <div><label htmlFor="clave">Contraseña</label><input id="clave" name="clave" type="password" required autoComplete="new-password" minLength={8} /><p className="ayuda">Mínimo 8 caracteres, con letras y números.</p></div>
          <div><label htmlFor="rol">Rol</label><select id="rol" name="rol" defaultValue="CAJERO"><option value="CAJERO">Cajero</option><option value="ADMIN">Administrador</option></select></div>
        </div>
        <div className="acciones-form"><button type="submit">Crear usuario</button></div>
      </form>
    </div>
  );
}
