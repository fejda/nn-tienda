import type { Metadata } from 'next';
import Link from 'next/link';
import { requerirUsuario } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { fechaCorta } from '@/lib/fechas';
import { lotesPorVencer, type LoteConProducto } from '@/lib/lotes';
import { stockLegible, type UnidadMedida } from '@/lib/numeros';
import { BotonImprimir } from '@/components/BotonImprimir';

export const metadata: Metadata = { title: 'Vencimientos' };

const DIA = 86_400_000;
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / DIA);

function Tabla({ lotes, hoy, vencidos }: { lotes: LoteConProducto[]; hoy: string; vencidos: boolean }) {
  return (
    <div className="tabla-marco"><div className="tabla-scroll">
      <table className="tabla responsiva">
        <thead><tr><th>Producto</th><th>Lote</th><th>Vence</th><th className="num">Quedan</th></tr></thead>
        <tbody>
          {lotes.map((l) => {
            const dias = diasEntre(hoy, l.vencimiento!);
            return (
              <tr key={l.id}>
                <td><Link href={`/productos/${l.productoId}`}>{l.producto}</Link></td>
                <td data-titulo="Lote">{l.codigo ?? '—'}</td>
                <td data-titulo="Vence">
                  {fechaCorta(l.vencimiento!)}{' '}
                  <span className={`etiqueta ${vencidos ? 'agotado' : 'bajo'}`}>
                    {vencidos ? `Venció hace ${-dias} ${-dias === 1 ? 'día' : 'días'}` : dias === 0 ? 'Vence hoy' : `En ${dias} ${dias === 1 ? 'día' : 'días'}`}
                  </span>
                </td>
                <td data-titulo="Quedan" className="num">{stockLegible(l.cantidad, l.unidadMedida as UnidadMedida, l.unidadesPorCaja, l.nombreEmpaque)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div></div>
  );
}

export default async function Vencimientos() {
  await requerirUsuario();
  const ajustes = await leerAjustes();
  const dias = ajustes.dias_aviso_vencimiento;
  const { vencidos, porVencer, hoy } = await lotesPorVencer(dias);
  return (
    <>
      <div className="titulo-fila">
        <h1>Vencimientos</h1>
        <div className="fila no-imprimir"><BotonImprimir /></div>
      </div>
      <p className="suave">Lotes con existencias que ya vencieron o vencen en los próximos {dias} días. Al vender, sale primero lo que vence antes.</p>
      <h2>Vencidos ({vencidos.length})</h2>
      {vencidos.length === 0 ? <p className="vacio panel">No hay productos vencidos.</p> : (
        <>
          <p className="mensaje error">Retíralos de la venta. Para sacarlos del inventario, ajusta las existencias en cada producto.</p>
          <Tabla lotes={vencidos} hoy={hoy} vencidos />
        </>
      )}
      <h2>Por vencer ({porVencer.length})</h2>
      {porVencer.length === 0 ? <p className="vacio panel">Nada vence en los próximos {dias} días.</p> : <Tabla lotes={porVencer} hoy={hoy} vencidos={false} />}
      <p className="ayuda">Los días de aviso se cambian en Datos de la tienda.</p>
    </>
  );
}
