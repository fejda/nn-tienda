import { IMAGEN_POR_DEFECTO, urlImagen } from '@/lib/imagenes';

type Props = {
  producto: { id: number; nombre: string; imagenVersion: number | null };
  tamano?: number; // en píxeles
};

/** Foto pequeña del producto. Si no tiene, muestra la imagen por defecto. */
export function Miniatura({ producto, tamano = 48 }: Props) {
  const url = urlImagen(producto);
  const estilo = { width: tamano, height: tamano };
  if (!url) {
    return <img className="miniatura" src={IMAGEN_POR_DEFECTO} alt="" style={estilo} aria-hidden="true" />;
  }
  return <img className="miniatura" src={url} alt={`Foto de ${producto.nombre}`} style={estilo} loading="lazy" />;
}
