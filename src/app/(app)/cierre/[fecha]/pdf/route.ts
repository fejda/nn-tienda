import { usuarioActual } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { cierreDe } from '@/lib/cierres';
import { esFechaValida, fechaCorta, fechaHora } from '@/lib/fechas';
import { cantidad, pesos } from '@/lib/numeros';
import { DocumentoPdf, respuestaPdf, type Columna } from '@/lib/pdf';
import { productosVendidos } from '@/lib/ventas';

/** PDF de un cierre de caja: /cierre/2026-12-13/pdf (solo administrador) */
export async function GET(_req: Request, { params }: { params: Promise<{ fecha: string }> }) {
  const usuario = await usuarioActual();
  if (!usuario || usuario.rol !== 'ADMIN') return new Response('Sin permiso', { status: 403 });
  const { fecha } = await params;
  if (!esFechaValida(fecha)) return new Response('Fecha no válida', { status: 400 });
  const [cierre, tienda, vendidos] = await Promise.all([cierreDe(fecha), leerAjustes(), productosVendidos(fecha, fecha)]);
  if (!cierre) return new Response('No hay cierre ese día', { status: 404 });

  const pdf = await DocumentoPdf.crear(`Cierre ${fecha}`);
  pdf.texto(tienda.nombre, { tam: 15, negrita: true });
  pdf.texto(`Cierre de caja · ${fechaCorta(fecha)}`, { tam: 12 });
  pdf.texto(`Cerrado el ${fechaHora(cierre.cerradoEn)} por ${cierre.cajero}`, { gris: true });
  pdf.separacion();
  const c2: Columna[] = [{ titulo: '', ancho: 0.6 }, { titulo: '', ancho: 0.4, derecha: true }];
  pdf.fila(c2, ['Ventas', String(cierre.transacciones)]);
  pdf.fila(c2, ['Total vendido', pesos(cierre.totalVentas)], { negrita: true });
  pdf.fila(c2, ['Costo de lo vendido', pesos(cierre.totalCosto)]);
  pdf.fila(c2, ['Ganancia (utilidad bruta)', pesos(cierre.ganancia)]);
  pdf.fila(c2, ['Base de caja', pesos(cierre.baseInicial)]);
  if (cierre.ventasEfectivo !== null) pdf.fila(c2, ['Ventas en efectivo', pesos(cierre.ventasEfectivo)]);
  pdf.fila(c2, ['Efectivo esperado (base + efectivo)', pesos(cierre.efectivoEsperado)]);
  pdf.fila(c2, ['Efectivo contado', pesos(cierre.efectivoContado)]);
  pdf.fila(c2, ['Diferencia (sobra + / falta -)', `${cierre.diferencia > 0 ? '+' : ''}${pesos(cierre.diferencia)}`], { negrita: true });
  if (cierre.observaciones) { pdf.separacion(); pdf.texto(`Observaciones: ${cierre.observaciones}`); }
  pdf.separacion(12);
  const c3: Columna[] = [{ titulo: 'Producto', ancho: 0.6 }, { titulo: 'Unidades', ancho: 0.15, derecha: true }, { titulo: 'Total', ancho: 0.25, derecha: true }];
  pdf.encabezadoTabla(c3);
  for (const v of vendidos) pdf.fila(c3, [v.nombre, cantidad(v.unidades), pesos(v.total)]);
  return respuestaPdf(await pdf.bytes(), `cierre-${fecha}.pdf`);
}
