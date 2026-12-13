import { urlImagen } from '@/lib/imagenes';

type Props = {
  producto: { id: number; nombre: string; imagenVersion: number | null };
  tamano?: number; // en píxeles
};

/** Foto pequeña del producto. Si no tiene, muestra la inicial del nombre. */
export function Miniatura({ producto, tamano = 48 }: Props) {
  const url = urlImagen(producto);
  const estilo = { width: tamano, height: tamano };
  if (!url) {
    return (
      <span className="miniatura sin-foto" style={{ ...estilo, fontSize: tamano * 0.42 }} aria-hidden="true">
        {producto.nombre.trim().charAt(0).toUpperCase() || '?'}
      </span>
    );
  }
  return <img className="miniatura" src={url} alt={`Foto de ${producto.nombre}`} style={estilo} loading="lazy" />;
}
