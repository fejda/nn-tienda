import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirUsuario } from '@/lib/auth';
import { cerrarSesion } from '@/app/login/acciones';

export const metadata: Metadata = { title: 'Más' };

/** En el celular el menú de abajo tiene pocos botones; el resto está aquí. */
export default async function Mas() {
  const yo = await requerirUsuario();
  const admin = yo.rol === 'ADMIN';
  return (
    <div className="contenido-angosto">
      <h1>Más opciones</h1>
      {admin && (
        <>
          <h2 className="titulo-seccion">Inventario</h2>
          <nav className="lista-enlaces">
            <Link href="/productos/nuevo">Nuevo producto</Link>
            <Link href="/compras/nueva">Registrar compra (subir factura)</Link>
            <Link href="/compras">Compras anteriores</Link>
            <Link href="/vencimientos">Vencimientos</Link>
            <Link href="/categorias">Categorías y % de ganancia</Link>
          </nav>
          <h2 className="titulo-seccion">Reportes</h2>
          <nav className="lista-enlaces">
            <Link href="/cierre">Cierre de caja</Link>
            <Link href="/auditoria">Auditoría de cambios</Link>
          </nav>
        </>
      )}
      {!admin && (
        <nav className="lista-enlaces">
          <Link href="/vencimientos">Vencimientos</Link>
        </nav>
      )}
      <h2 className="titulo-seccion">Administración</h2>
      <nav className="lista-enlaces">
        {admin && <Link href="/usuarios">Usuarios</Link>}
        {admin && <Link href="/ajustes">Datos de la tienda</Link>}
        <Link href="/mi-cuenta">Mi cuenta y contraseña</Link>
      </nav>
      <form action={cerrarSesion} style={{ marginTop: '1.5rem' }}>
        <button type="submit" className="secundario grande">Cerrar sesión</button>
      </form>
    </div>
  );
}
