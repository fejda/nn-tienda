import { usuarioActual } from '@/lib/auth';
import { leerAjustes } from '@/lib/ajustes';
import { fechaHora } from '@/lib/fechas';
import { cantidad, pesos } from '@/lib/numeros';
import { DocumentoPdf, respuestaPdf, type Columna } from '@/lib/pdf';
import { NOMBRE_METODO, ventaPorId } from '@/lib/ventas';

/** PDF de una cuenta: /cuentas/123/pdf */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await usuarioActual())) return new Response('Inicia sesión', { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('No existe', { status: 404 });
  const [venta, tienda] = await Promise.all([ventaPorId(id), leerAjustes()]);
  if (!venta) return new Response('No existe', { status: 404 });

  const pdf = await DocumentoPdf.crear(`Cuenta ${venta.id}`);
  pdf.texto(tienda.nombre, { tam: 16, negrita: true, centrado: true });
  if (tienda.nit) pdf.texto(`NIT ${tienda.nit}`, { centrado: true });
  if (tienda.direccion) pdf.texto(tienda.direccion, { centrado: true });
  if (tienda.telefono) pdf.texto(`Tel. ${tienda.telefono}`, { centrado: true });
  pdf.separacion(10);
  if (venta.estado === 'ANULADA') pdf.texto('*** VENTA ANULADA ***', { tam: 14, negrita: true, centrado: true });
  pdf.texto(`Cuenta #${venta.id}`, { tam: 12, negrita: true });
  pdf.texto(`${fechaHora(venta.fechaHora)} · Atendió: ${venta.cajero}`);
  if (venta.cliente) pdf.texto(`Cliente: ${venta.cliente}`);
  if (venta.clienteDocumento) pdf.texto(`C.C./NIT: ${venta.clienteDocumento}`);
  pdf.separacion();

  const cols: Columna[] = [
    { titulo: 'Producto', ancho: 0.46 }, { titulo: 'Cant.', ancho: 0.14, derecha: true },
    { titulo: 'Precio', ancho: 0.2, derecha: true }, { titulo: 'Subtotal', ancho: 0.2, derecha: true },
  ];
  pdf.encabezadoTabla(cols);
  for (const l of venta.lineas) {
    pdf.fila(cols, [`${l.nombre} (${l.detalle})`, cantidad(l.cantidad), pesos(l.precio), pesos(l.subtotal)]);
  }
  pdf.linea();
  pdf.fila(cols, ['Total', '', '', pesos(venta.total)], { negrita: true, tam: 11 });
  pdf.fila(cols, [NOMBRE_METODO[venta.metodoPago], '', '', pesos(venta.montoPagado)]);
  if (venta.vueltas > 0) pdf.fila(cols, ['Vueltas', '', '', pesos(venta.vueltas)]);
  if (tienda.pie_factura) { pdf.separacion(12); pdf.texto(tienda.pie_factura, { centrado: true, gris: true }); }

  return respuestaPdf(await pdf.bytes(), `cuenta-${venta.id}.pdf`);
}
