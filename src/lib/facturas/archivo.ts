import 'server-only';
import { unzipSync, strFromU8 } from 'fflate';
import { readSheet } from 'read-excel-file/node';
import { getDocumentProxy } from 'unpdf';
import { adivinarMapeo, leerCsv, type Celda, type Mapeo } from './tabla.ts';
import { analizarTextoFactura } from './texto.ts';
import { esFacturaXml, leerFacturaXml } from './xml.ts';
import type { FacturaLeida, OrigenFactura } from './tipos.ts';

/**
 * Lee el archivo de una factura de compra en el SERVIDOR (sin servicios externos):
 *   - XML de factura electrónica DIAN (solo o dentro del .zip que manda el proveedor)
 *   - Excel (.xlsx) y CSV
 *   - PDF con texto (el que genera el programa del proveedor)
 * Las FOTOS se leen en el navegador (ver LectorFoto), así no se sube nada pesado.
 */

export type ResultadoArchivo =
  | { ok: true; tipo: 'factura'; origen: OrigenFactura; factura: FacturaLeida }
  | { ok: true; tipo: 'tabla'; origen: 'EXCEL'; tabla: Celda[][]; mapeo: Mapeo; hoja: string | null }
  | { ok: false; error: string };

export const MAX_BYTES_FACTURA = 4 * 1024 * 1024;

const empieza = (b: Uint8Array, ...bytes: number[]) => bytes.every((x, i) => b[i] === x);

export async function leerArchivoFactura(datos: Uint8Array, nombre: string): Promise<ResultadoArchivo> {
  const ext = (nombre.split('.').pop() ?? '').toLowerCase();

  // ZIP: puede ser un Excel (.xlsx) o el paquete de factura electrónica (XML + PDF)
  if (empieza(datos, 0x50, 0x4b, 0x03, 0x04)) {
    let archivos: Record<string, Uint8Array>;
    try {
      archivos = unzipSync(datos, { filter: (f) => f.originalSize < 20 * 1024 * 1024 });
    } catch {
      return { ok: false, error: `No pude abrir "${nombre}": el archivo comprimido está dañado.` };
    }
    if (archivos['xl/workbook.xml']) return leerExcel(datos);
    const xml = Object.keys(archivos).find((n) => n.toLowerCase().endsWith('.xml') && esFacturaXml(strFromU8(archivos[n])));
    if (xml) return deXml(strFromU8(archivos[xml]));
    const pdf = Object.keys(archivos).find((n) => n.toLowerCase().endsWith('.pdf'));
    if (pdf) return leerPdf(archivos[pdf], pdf);
    return { ok: false, error: `El .zip "${nombre}" no trae una factura (ni XML ni PDF).` };
  }
  if (empieza(datos, 0x25, 0x50, 0x44, 0x46)) return leerPdf(datos, nombre); // %PDF
  if (empieza(datos, 0xd0, 0xcf, 0x11, 0xe0)) {
    return { ok: false, error: 'Ese es un Excel antiguo (.xls). Ábrelo y guárdalo como "Libro de Excel (.xlsx)" o como CSV, y súbelo otra vez.' };
  }
  if (empieza(datos, 0xff, 0xd8, 0xff) || empieza(datos, 0x89, 0x50, 0x4e, 0x47)) {
    return { ok: false, error: 'Eso es una foto: usa el botón «Foto de la factura».' };
  }

  const texto = new TextDecoder('utf-8').decode(datos);
  if (/\u0000/.test(texto.slice(0, 2000))) {
    return { ok: false, error: `No reconozco el archivo "${nombre}". Sube una foto, un PDF, un Excel (.xlsx), un CSV o el XML de la factura electrónica.` };
  }
  if (esFacturaXml(texto)) return deXml(texto);
  if (ext === 'csv' || ext === 'txt' || /[;,\t]/.test(texto.split('\n')[0] ?? '')) {
    const tabla = leerCsv(texto).slice(0, 2000);
    const mapeo = adivinarMapeo(tabla);
    if (ext === 'txt' && mapeo.filaEncabezado < 0) return deTexto(texto, 'PDF');
    return { ok: true, tipo: 'tabla', origen: 'EXCEL', tabla, mapeo, hoja: null };
  }
  return deTexto(texto, 'PDF');
}

function deXml(texto: string): ResultadoArchivo {
  try {
    return { ok: true, tipo: 'factura', origen: 'XML', factura: leerFacturaXml(texto) };
  } catch (e) {
    return { ok: false, error: `No pude leer la factura electrónica: ${e instanceof Error ? e.message : 'XML dañado'}` };
  }
}

function deTexto(texto: string, origen: OrigenFactura): ResultadoArchivo {
  return { ok: true, tipo: 'factura', origen, factura: analizarTextoFactura(texto) };
}

async function leerExcel(datos: Uint8Array): Promise<ResultadoArchivo> {
  try {
    // Se revisan las primeras hojas y se usa la que tenga encabezados de producto y cantidad
    let mejor: { tabla: Celda[][]; mapeo: Mapeo; hoja: number } | null = null;
    for (let hoja = 1; hoja <= 5; hoja++) {
      let tabla: Celda[][];
      try {
        tabla = (await readSheet(Buffer.from(datos), hoja)) as Celda[][];
      } catch {
        break; // no hay más hojas
      }
      const mapeo = adivinarMapeo(tabla);
      const buena = mapeo.columnas.descripcion !== null && mapeo.columnas.cantidad !== null;
      if (!mejor || (buena && (mejor.mapeo.columnas.descripcion === null || mejor.mapeo.columnas.cantidad === null))) {
        mejor = { tabla: tabla.slice(0, 2000), mapeo, hoja };
      }
      if (buena) break;
    }
    if (!mejor || mejor.tabla.length === 0) return { ok: false, error: 'El Excel está vacío.' };
    return { ok: true, tipo: 'tabla', origen: 'EXCEL', tabla: mejor.tabla, mapeo: mejor.mapeo, hoja: `Hoja ${mejor.hoja}` };
  } catch {
    return { ok: false, error: 'No pude abrir el Excel. Revisa que no tenga contraseña, o guárdalo como CSV y súbelo otra vez.' };
  }
}

/** PDF con texto: se arman los renglones según la posición de cada palabra en la hoja. */
async function leerPdf(datos: Uint8Array, nombre: string): Promise<ResultadoArchivo> {
  let lineas: string[] = [];
  try {
    const pdf = await getDocumentProxy(new Uint8Array(datos));
    for (let p = 1; p <= Math.min(pdf.numPages, 15); p++) {
      const pagina = await pdf.getPage(p);
      const contenido = await pagina.getTextContent();
      const piezas: { x: number; y: number; t: string; w: number }[] = [];
      for (const it of contenido.items as { str?: string; transform?: number[]; width?: number }[]) {
        if (!it.str || !it.transform || !it.str.trim()) continue;
        piezas.push({ x: it.transform[4], y: it.transform[5], t: it.str, w: it.width ?? 0 });
      }
      piezas.sort((a, b) => b.y - a.y || a.x - b.x);
      const renglones: { y: number; piezas: typeof piezas }[] = [];
      for (const pz of piezas) {
        const r = renglones.find((x) => Math.abs(x.y - pz.y) <= 3);
        if (r) r.piezas.push(pz); else renglones.push({ y: pz.y, piezas: [pz] });
      }
      for (const r of renglones) {
        r.piezas.sort((a, b) => a.x - b.x);
        let linea = '';
        let fin = -Infinity;
        for (const pz of r.piezas) {
          linea += (linea && pz.x - fin > 1 ? '  ' : linea ? '' : '') + pz.t;
          fin = pz.x + pz.w;
        }
        lineas.push(linea.trim());
      }
    }
  } catch {
    return { ok: false, error: `No pude abrir el PDF "${nombre}". Revisa que no tenga contraseña.` };
  }
  lineas = lineas.filter(Boolean);
  if (lineas.join('').replace(/\s/g, '').length < 30) {
    return {
      ok: false,
      error: `El PDF "${nombre}" es una imagen escaneada (no tiene texto). Tómale una foto con «Foto de la factura», o pide al proveedor el XML de la factura electrónica.`,
    };
  }
  return { ok: true, tipo: 'factura', origen: 'PDF', factura: analizarTextoFactura(lineas.join('\n')) };
}
