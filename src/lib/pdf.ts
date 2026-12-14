import 'server-only';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

/**
 * Pequeña ayuda para armar PDFs de tablas (cuentas, cierres).
 * Usa las fuentes que trae todo lector de PDF, así el archivo pesa poco.
 * Esas fuentes solo conocen letras "latinas" (sí tienen ñ y tildes); lo demás se cambia por "?".
 */
const PERMITIDOS = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
export function textoSeguro(t: string): string {
  return [...t.normalize('NFC')]
    .map((c) => {
      const code = c.codePointAt(0)!;
      if (c === '\n' || c === '\t') return ' ';
      if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || PERMITIDOS.has(c)) return c;
      if (c === '−') return '-';
      return '?';
    })
    .join('');
}

export type Columna = { titulo: string; ancho: number; derecha?: boolean };

export class DocumentoPdf {
  private constructor(
    private doc: PDFDocument,
    private normal: PDFFont,
    private negrita: PDFFont,
    private readonly ancho: number,
    private readonly alto: number,
    private readonly margen: number,
    private readonly numerarPaginas: boolean,
  ) {}
  private pagina!: PDFPage;
  private y = 0;

  /** Hoja A4 por defecto; para tiquete de impresora térmica: { ancho: 226.77 (80 mm), alto, margen: 10 } */
  static async crear(
    titulo: string,
    hoja: { ancho?: number; alto?: number; margen?: number; numerarPaginas?: boolean } = {},
  ): Promise<DocumentoPdf> {
    const doc = await PDFDocument.create();
    doc.setTitle(textoSeguro(titulo));
    doc.setProducer('nn-tienda');
    const d = new DocumentoPdf(
      doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold),
      hoja.ancho ?? 595.28, hoja.alto ?? 841.89, hoja.margen ?? 40, hoja.numerarPaginas ?? true,
    );
    d.nuevaPagina();
    return d;
  }

  private nuevaPagina() {
    this.pagina = this.doc.addPage([this.ancho, this.alto]);
    this.y = this.alto - this.margen;
  }

  private espacio(alto: number) {
    if (this.y - alto < this.margen) this.nuevaPagina();
  }

  /** Recorta un texto para que quepa en un ancho. */
  private recortar(t: string, fuente: PDFFont, tam: number, ancho: number): string {
    let s = textoSeguro(t);
    if (fuente.widthOfTextAtSize(s, tam) <= ancho) return s;
    while (s.length > 1 && fuente.widthOfTextAtSize(`${s}…`, tam) > ancho) s = s.slice(0, -1);
    return `${s}…`;
  }

  texto(t: string, opciones: { tam?: number; negrita?: boolean; centrado?: boolean; gris?: boolean } = {}) {
    const tam = opciones.tam ?? 10;
    const fuente = opciones.negrita ? this.negrita : this.normal;
    this.espacio(tam + 4);
    const s = this.recortar(t, fuente, tam, this.ancho - 2 * this.margen);
    const w = fuente.widthOfTextAtSize(s, tam);
    this.pagina.drawText(s, {
      x: opciones.centrado ? (this.ancho - w) / 2 : this.margen,
      y: this.y - tam,
      size: tam,
      font: fuente,
      color: opciones.gris ? rgb(0.4, 0.4, 0.4) : rgb(0, 0, 0),
    });
    this.y -= tam + 4;
  }

  separacion(alto = 8) { this.y -= alto; }

  linea() {
    this.espacio(6);
    this.pagina.drawLine({
      start: { x: this.margen, y: this.y - 2 }, end: { x: this.ancho - this.margen, y: this.y - 2 },
      thickness: 0.5, color: rgb(0.7, 0.7, 0.7),
    });
    this.y -= 6;
  }

  /** Una fila de tabla. Los anchos de las columnas son proporciones (suman 1). */
  fila(columnas: Columna[], valores: string[], opciones: { negrita?: boolean; tam?: number } = {}) {
    const tam = opciones.tam ?? 9;
    const fuente = opciones.negrita ? this.negrita : this.normal;
    this.espacio(tam + 6);
    const util = this.ancho - 2 * this.margen;
    let x = this.margen;
    columnas.forEach((c, i) => {
      const anchoCol = c.ancho * util;
      const s = this.recortar(valores[i] ?? '', fuente, tam, anchoCol - 4);
      const w = fuente.widthOfTextAtSize(s, tam);
      this.pagina.drawText(s, { x: c.derecha ? x + anchoCol - w - 2 : x + 2, y: this.y - tam, size: tam, font: fuente });
      x += anchoCol;
    });
    this.y -= tam + 6;
  }

  encabezadoTabla(columnas: Columna[]) {
    this.fila(columnas, columnas.map((c) => c.titulo), { negrita: true });
    this.linea();
  }

  async bytes(): Promise<Uint8Array> {
    // Número de página abajo
    const paginas = this.doc.getPages();
    if (!this.numerarPaginas) return this.doc.save();
    paginas.forEach((p, i) => {
      const t = `Página ${i + 1} de ${paginas.length}`;
      p.drawText(textoSeguro(t), {
        x: this.ancho - this.margen - this.normal.widthOfTextAtSize(textoSeguro(t), 8), y: 20, size: 8,
        font: this.normal, color: rgb(0.5, 0.5, 0.5),
      });
    });
    return this.doc.save();
  }
}

/** Respuesta HTTP con el PDF (se abre en el navegador o se descarga). */
export function respuestaPdf(bytes: Uint8Array, nombreArchivo: string, descargar = false): Response {
  const nombre = nombreArchivo.replace(/[^A-Za-z0-9._-]/g, '_');
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${descargar ? 'attachment' : 'inline'}; filename="${nombre}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
