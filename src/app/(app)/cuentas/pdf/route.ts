import { usuarioActual } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { fechaCorta, fechaHora } from '@/lib/fechas';
import { pesos } from '@/lib/numeros';
import { DocumentoPdf, respuestaPdf, type Columna } from '@/lib/pdf';
import { listarVentas, NOMBRE_METODO, resumenVentas } from '@/lib/ventas';
import { leerRango } from '../rango';

/** PDF del registro de cuentas: /cuentas/pdf?desde=2026-12-01&hasta=2026-12-13 */
export async function GET(req: Request) {
  const usuario = await usuarioActual();
  if (!usuario) return new Response('Inicia sesión', { status: 401 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const { desde, hasta } = leerRango(sp);
  const [ventas, resumen, tienda] = await Promise.all([listarVentas(desde, hasta), resumenVentas(desde, hasta), leerAjustes()]);
  const periodo = desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} al ${fechaCorta(hasta)}`;

  const pdf = await DocumentoPdf.crear(`Cuentas ${periodo}`);
  pdf.texto(tienda.nombre, { tam: 15, negrita: true });
  if (tienda.nit) pdf.texto(`NIT ${tienda.nit}`, { gris: true });
  pdf.texto(`Registro de cuentas · ${periodo}`, { tam: 12 });
  pdf.separacion();

  const resumenCols: Columna[] = [{ titulo: '', ancho: 0.5 }, { titulo: '', ancho: 0.5, derecha: true }];
  pdf.fila(resumenCols, ['Ventas', String(resumen.ventas)]);
  pdf.fila(resumenCols, ['Total vendido', pesos(resumen.total)], { negrita: true });
  pdf.fila(resumenCols, ['Efectivo', pesos(resumen.porMetodo.EFECTIVO)]);
  pdf.fila(resumenCols, ['Transferencia', pesos(resumen.porMetodo.TRANSFERENCIA)]);
  pdf.fila(resumenCols, ['Tarjeta', pesos(resumen.porMetodo.TARJETA)]);
  if (usuario.rol === 'ADMIN') pdf.fila(resumenCols, ['Ganancia (venta - costo)', pesos(resumen.ganancia)]);
  if (resumen.anuladas) pdf.fila(resumenCols, ['Ventas anuladas (no se suman)', String(resumen.anuladas)]);
  pdf.separacion(12);

  const cols: Columna[] = [
    { titulo: 'N.º', ancho: 0.1 }, { titulo: 'Fecha y hora', ancho: 0.24 }, { titulo: 'Cajero', ancho: 0.22 },
    { titulo: 'Pago', ancho: 0.16 }, { titulo: 'Estado', ancho: 0.12 }, { titulo: 'Total', ancho: 0.16, derecha: true },
  ];
  pdf.encabezadoTabla(cols);
  for (const v of ventas) {
    pdf.fila(cols, [`#${v.id}`, fechaHora(v.fechaHora), v.cajero, NOMBRE_METODO[v.metodoPago],
      v.estado === 'ANULADA' ? 'Anulada' : '', pesos(v.total)]);
  }
  if (ventas.length === 0) pdf.texto('No hay ventas en estas fechas.', { gris: true });
  pdf.linea();
  pdf.fila(cols, ['', '', '', '', 'Total', pesos(resumen.total)], { negrita: true });
  pdf.separacion(10);
  pdf.texto(`Generado el ${fechaHora(new Date())} por ${usuario.nombre}`, { tam: 8, gris: true });

  return respuestaPdf(await pdf.bytes(), `cuentas-${desde}-a-${hasta}.pdf`);
}
