'use client';

import { useEffect, useRef, useState } from 'react';
import { IMAGEN_POR_DEFECTO, LADO_MAXIMO_IMAGEN, MAX_BYTES_IMAGEN, tamanoLegible } from '@/lib/imagenes';

type Props = {
  actual: string | null;   // foto que ya tiene el producto (si tiene)
  error?: string;          // error que mandó el servidor
  perdida?: boolean;       // había elegido una foto pero el formulario tenía otros errores
};

/**
 * Elegir o tomar la foto del producto.
 * Antes de enviarla, el navegador la achica (máximo 640 px de lado) para que suba rápido
 * aunque la tome un celular de 12 megapíxeles, y la guarda en el mismo campo del formulario.
 */
export function SelectorImagen({ actual, error, perdida }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [quitar, setQuitar] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [procesando, setProcesando] = useState(false);

  // Libera la vista previa cuando ya no se usa
  useEffect(() => () => { if (vista) URL.revokeObjectURL(vista); }, [vista]);

  async function alElegir() {
    const el = input.current;
    const archivo = el?.files?.[0];
    setAviso(null);
    if (!el || !archivo) { setVista(null); return; }
    if (!archivo.type.startsWith('image/')) {
      el.value = '';
      setVista(null);
      setAviso(`"${archivo.name}" no es una foto. Elige un archivo JPG, PNG o WEBP.`);
      return;
    }
    setProcesando(true);
    try {
      const chica = await achicar(archivo);
      const dt = new DataTransfer();
      dt.items.add(chica);
      el.files = dt.files;
      setVista(URL.createObjectURL(chica));
      setQuitar(false);
    } catch {
      // No se pudo achicar (por ejemplo, una foto HEIC en un navegador que no la abre)
      if (archivo.size > MAX_BYTES_IMAGEN || !/^image\/(jpeg|png|webp)$/.test(archivo.type)) {
        el.value = '';
        setVista(null);
        setAviso(`No pude abrir "${archivo.name}". Prueba con una foto JPG o PNG, o tómala con la cámara.`);
      } else {
        setVista(URL.createObjectURL(archivo));
      }
    } finally {
      setProcesando(false);
    }
  }

  function limpiar() {
    if (input.current) input.current.value = '';
    setVista(null);
    setAviso(null);
  }

  const mostrar = vista ?? (quitar ? null : actual);

  return (
    <div className="selector-imagen">
      <div className="vista-imagen">
        {mostrar
          ? <img src={mostrar} alt="Foto del producto" />
          : <img src={IMAGEN_POR_DEFECTO} alt="Imagen por defecto: el producto no tiene foto" title="Imagen por defecto" />}
      </div>
      <div className="selector-imagen-controles">
        <label htmlFor="imagen">Foto del producto (opcional)</label>
        <input ref={input} id="imagen" name="imagen" type="file" accept="image/*" onChange={alElegir}
               aria-invalid={!!(error || aviso)} />
        <p className="ayuda">Puedes tomarla con la cámara del celular. Se achica sola antes de guardarla.</p>
        {procesando && <p className="ayuda">Preparando la foto…</p>}
        {vista && <button type="button" className="secundario chico" onClick={limpiar}>No usar esta foto</button>}
        {actual && !vista && (
          <label className="check">
            <input type="checkbox" name="quitarImagen" checked={quitar} onChange={(e) => setQuitar(e.target.checked)} />
            Quitar la foto actual
          </label>
        )}
        {perdida && !vista && (
          <p className="error-campo">Vuelve a elegir la foto: se borra cuando hay errores en otros campos.</p>
        )}
        {(aviso || error) && <p className="error-campo" role="alert">{aviso ?? error}</p>}
      </div>
    </div>
  );
}

/** Achica la foto y la convierte a WEBP (o JPG si el navegador no sabe hacer WEBP). */
async function achicar(archivo: File): Promise<File> {
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, LADO_MAXIMO_IMAGEN / Math.max(imagen.width, imagen.height));
  const ancho = Math.max(1, Math.round(imagen.width * escala));
  const alto = Math.max(1, Math.round(imagen.height * escala));
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  const ctx = lienzo.getContext('2d');
  if (!ctx) throw new Error('sin canvas');
  ctx.fillStyle = '#fff'; // fondo blanco para PNG con transparencia
  ctx.fillRect(0, 0, ancho, alto);
  ctx.drawImage(imagen, 0, 0, ancho, alto);
  imagen.close();

  const aBlob = (tipo: string, calidad: number) =>
    new Promise<Blob | null>((ok) => lienzo.toBlob(ok, tipo, calidad));
  let blob = await aBlob('image/webp', 0.82);
  let tipo = 'image/webp';
  if (!blob || blob.type !== 'image/webp') { blob = await aBlob('image/jpeg', 0.85); tipo = 'image/jpeg'; }
  if (!blob) throw new Error('no se pudo convertir');
  if (blob.size > MAX_BYTES_IMAGEN) throw new Error(`muy grande: ${tamanoLegible(blob.size)}`);
  const nombre = `${archivo.name.replace(/\.[^.]+$/, '') || 'foto'}.${tipo === 'image/webp' ? 'webp' : 'jpg'}`;
  return new File([blob], nombre, { type: tipo });
}
