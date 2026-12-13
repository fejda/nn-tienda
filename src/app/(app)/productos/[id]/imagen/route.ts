import { usuarioActual } from '@/lib/auth';
import { unaFila } from '@/lib/db';

/**
 * Entrega la foto de un producto. Solo para quien inició sesión.
 * La dirección lleva ?v=N (la versión), así que el navegador la puede guardar mucho tiempo:
 * cuando cambia la foto, cambia la dirección.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await usuarioActual())) return new Response('Inicia sesión', { status: 401 });
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) return new Response('No existe', { status: 404 });

  const fila = await unaFila<{ tipo: string; datos: Buffer }>(
    'SELECT tipo, datos FROM imagenes_producto WHERE producto_id = $1', [id],
  );
  if (!fila) return new Response('Sin foto', { status: 404 });

  return new Response(new Uint8Array(fila.datos), {
    headers: {
      'Content-Type': fila.tipo,
      'Content-Length': String(fila.datos.length),
      // "private": solo el navegador de esta persona la guarda, ningún intermediario
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Disposition': 'inline',
    },
  });
}
