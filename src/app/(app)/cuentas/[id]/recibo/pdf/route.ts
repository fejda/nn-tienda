import { usuarioActual } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { fechaHora } from '@/lib/fechas';
import { cantidad, pesos } from '@/lib/numeros';
import { DocumentoPdf, respuestaPdf, type Columna } from '@/lib/pdf';
import { NOMBRE_METODO, ventaPorId } from '@/lib/ventas';

/** Recibo de compra en PDF, tamaño tiquete (80 mm de ancho): /cuentas/123/recibo/pdf */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await usuarioActual())) return new Response('Inicia sesión', { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('No existe', { status: 404 });
  const [venta, tienda] = await Promise.all([ventaPorId(id), leerAjustes()]);
  if (!venta) return new Response('No existe', { status: 404 });

  // Alto según el número de productos, para que salga en una sola tira
  const alto = 260 + venta.lineas.length * 26 + (tienda.pie_factura ? 24 : 0);
  const pdf = await DocumentoPdf.crear(`Recibo ${venta.id}`, { ancho: 226.77, alto: Math.min(alto, 14000), margen: 10, numerarPaginas: false });
  pdf.texto(tienda.nombre, { tam: 11, negrita: true, centrado: true });
  if (tienda.nit) pdf.texto(`NIT ${tienda.nit}`, { tam: 8, centrado: true });
  if (tienda.direccion) pdf.texto(tienda.direccion, { tam: 8, centrado: true });
  if (tienda.telefono) pdf.texto(`Tel. ${tienda.telefono}`, { tam: 8, centrado: true });
  pdf.linea();
  pdf.texto(`RECIBO DE COMPRA No. ${venta.id}`, { tam: 9, negrita: true, centrado: true });
  if (venta.estado === 'ANULADA') pdf.texto('*** ANULADA ***', { tam: 9, negrita: true, centrado: true });
  pdf.texto(`Fecha: ${fechaHora(venta.fechaHora)}`, { tam: 8 });
  pdf.texto(`Atendió: ${venta.cajero}`, { tam: 8 });
  if (venta.cliente) pdf.texto(`Cliente: ${venta.cliente}`, { tam: 8 });
  if (venta.clienteDocumento) pdf.texto(`C.C./NIT: ${venta.clienteDocumento}`, { tam: 8 });
  pdf.linea();

  const cols: Columna[] = [{ titulo: '', ancho: 0.62 }, { titulo: '', ancho: 0.38, derecha: true }];
  for (const l of venta.lineas) {
    pdf.texto(`${l.nombre}${l.presentacion === 'CAJA' ? ` (${l.detalle})` : ''}`, { tam: 8 });
    pdf.fila(cols, [`${cantidad(l.cantidad)} x ${pesos(l.precio)}`, pesos(l.subtotal)], { tam: 8 });
  }
  pdf.linea();
  pdf.fila(cols, ['TOTAL', pesos(venta.total)], { negrita: true, tam: 10 });
  pdf.fila(cols, [NOMBRE_METODO[venta.metodoPago], pesos(venta.montoPagado)], { tam: 8 });
  if (venta.vueltas > 0) pdf.fila(cols, ['Vueltas', pesos(venta.vueltas)], { tam: 8 });
  pdf.linea();
  if (tienda.pie_factura) pdf.texto(tienda.pie_factura, { tam: 8, centrado: true });
  pdf.texto('Comprobante de venta. No es factura electrónica.', { tam: 7, centrado: true, gris: true });

  return respuestaPdf(await pdf.bytes(), `recibo-${venta.id}.pdf`);
}
