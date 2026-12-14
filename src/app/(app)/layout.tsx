import Link from 'next/link';
import { requerirUsuario } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { Menu } from '@/components/Menu';
import { cerrarSesion } from '../login/acciones';

/** Estructura de todas las páginas internas: barra superior + menú. */
export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const usuario = await requerirUsuario();
  const tienda = await leerAjustes();
  return (
    <div className="app">
      <header className="barra-superior no-imprimir">
        <Link href="/" className="marca">
          <img src="/icono.svg" alt="" />
          <span>{tienda.nombre}</span>
        </Link>
        <div className="fila">
          <div className="usuario-chip">
            {usuario.nombre}
            <br />
            <small>{usuario.rol === 'ADMIN' ? 'Administrador' : 'Cajero'}</small>
          </div>
          <form action={cerrarSesion}>
            <button type="submit" className="secundario chico">Salir</button>
          </form>
        </div>
      </header>
      <Menu esAdmin={usuario.rol === 'ADMIN'} />
      <main className="contenido">{children}</main>
    </div>
  );
}
