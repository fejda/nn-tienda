import Link from 'next/link';
import { requerirUsuario } from '@/lib/auth';
import { cierreDe } from '@/lib/cierres';
import { hora, hoyTienda } from '@/lib/fechas';
import { pesos, stockLegible } from '@/lib/numeros';
import { buscarProductos, contarAlertas } from '@/lib/productos';
import { listarVentas, resumenVentas } from '@/lib/ventas';
import { leerAjustes } from '@/lib/ajustes';
import { contarVencimientos } from '@/lib/lotes';

export default async function Inicio({ searchParams }: { searchParams: Promise<{ 'sin-permiso'?: string }> }) {
  const yo = await requerirUsuario();
  const sp = await searchParams;
  const hoy = hoyTienda();
  const ajustes = await leerAjustes();
  const [resumen, alertas, pocos, ultimas, cierre, vencen] = await Promise.all([
    resumenVentas(hoy, hoy), contarAlertas(), buscarProductos({ filtro: 'bajos', limite: 8 }),
    listarVentas(hoy, hoy, 5), cierreDe(hoy), contarVencimientos(ajustes.dias_aviso_vencimiento),
  ]);
  const esAdmin = yo.rol === 'ADMIN';

  return (
    <>
      {sp['sin-permiso'] && <p className="mensaje aviso">Esa opción es solo para el administrador.</p>}
      <div className="titulo-fila">
        <h1>Hola, {yo.nombre.split(' ')[0]}</h1>
        <div className="fila">
          {esAdmin && <Link href="/compras/nueva" className="boton secundario">Registrar compra</Link>}
        </div>
      </div>
      {cierre && <p className="mensaje aviso">La caja de hoy ya se cerró.</p>}

      <nav className="accesos" aria-label="Accesos rápidos">
        {!cierre && <Link href="/vender" className="acceso principal"><strong>Vender</strong><span>Escanear y cobrar</span></Link>}
        <Link href="/productos" className="acceso"><strong>Productos</strong><span>Buscar, precios, existencias</span></Link>
        <Link href="/cuentas" className="acceso"><strong>Cuentas</strong><span>Ventas y recibos</span></Link>
        {esAdmin
          ? <Link href="/cierre" className="acceso"><strong>Cierre de caja</strong><span>{cierre ? 'Ver el cierre de hoy' : 'Cuadrar el efectivo'}</span></Link>
          : <Link href="/vencimientos" className="acceso"><strong>Vencimientos</strong><span>Lotes por vencer</span></Link>}
      </nav>

      <div className="kpis">
        <div className="kpi"><span>Ventas de hoy</span><strong>{resumen.ventas}</strong></div>
        <div className="kpi"><span>Vendido hoy</span><strong>{pesos(resumen.total)}</strong></div>
        {esAdmin && <div className="kpi"><span>Ganancia de hoy</span><strong>{pesos(resumen.ganancia)}</strong></div>}
        <Link href="/productos?filtro=bajos" className="kpi" style={{ textDecoration: 'none', color: 'inherit' }}>
          <span>Quedan pocos / agotados</span><strong>{alertas.bajos} / {alertas.agotados}</strong>
        </Link>
        {(vencen.vencidos > 0 || vencen.porVencer > 0) && (
          <Link href="/vencimientos" className="kpi" style={{ textDecoration: 'none', color: 'inherit' }}>
            <span>Vencidos / por vencer</span>
            <strong style={vencen.vencidos > 0 ? { color: 'var(--peligro)' } : undefined}>{vencen.vencidos} / {vencen.porVencer}</strong>
          </Link>
        )}
      </div>

      <div className="rejilla-2">
        <section className="panel">
          <h2>Últimas ventas</h2>
          {ultimas.length === 0 ? <p className="suave">Todavía no hay ventas hoy.</p> : (
            <table className="tabla">
              <tbody>{ultimas.map((v) => (
                <tr key={v.id}>
                  <td><Link href={`/cuentas/${v.id}`}>#{v.id}</Link> <span className="suave pequeno">{hora(v.fechaHora)}</span></td>
                  <td className="num">{v.estado === 'ANULADA' ? <s>{pesos(v.total)}</s> : pesos(v.total)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          <p><Link href="/cuentas">Ver todas las cuentas</Link></p>
        </section>
        <section className="panel">
          <h2>Por surtir</h2>
          {pocos.length === 0 ? <p className="suave">Todo tiene buenas existencias.</p> : (
            <table className="tabla">
              <tbody>{pocos.map((p) => (
                <tr key={p.id}>
                  <td><Link href={`/productos/${p.id}`}>{p.nombre}</Link></td>
                  <td className="num pequeno">{stockLegible(p.stock, p.unidadMedida, p.unidadesPorCaja, p.nombreEmpaque)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}
