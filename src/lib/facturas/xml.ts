import { XMLParser } from 'fast-xml-parser';
import { leerFecha, leerNumeroFlexible } from './numeros.ts';
import type { FacturaLeida, FilaFactura } from './tipos.ts';

/**
 * Factura electrónica de la DIAN (formato UBL 2.1). Es la forma MÁS confiable de cargar una compra:
 * el XML trae cada producto con su cantidad, precio y código exactos.
 * Los proveedores la mandan al correo en un .zip con el PDF y un .xml (AttachedDocument).
 */

type Nodo = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  removeNSPrefix: true,
  parseTagValue: false,
  trimValues: true,
  attributeNamePrefix: '@',
  cdataPropName: false,
  processEntities: true,
  htmlEntities: true,
});

const lista = <T>(v: T | T[] | undefined | null): T[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);

/** Texto de un nodo: "12" o { "#text": "12", "@unitCode": "94" } */
function valor(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v).trim();
  if (typeof v === 'object' && '#text' in (v as Nodo)) return String((v as Nodo)['#text']).trim();
  return '';
}

function ir(n: unknown, ...ruta: string[]): unknown {
  let actual: unknown = n;
  for (const paso of ruta) {
    if (!actual || typeof actual !== 'object') return undefined;
    actual = Array.isArray(actual) ? (actual[0] as Nodo)?.[paso] : (actual as Nodo)[paso];
  }
  return Array.isArray(actual) ? actual[0] : actual;
}

/** Los números del XML vienen con punto decimal: "12500.00" */
function num(t: string): number {
  if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
  return leerNumeroFlexible(t);
}

/** ¿Este texto es una factura electrónica (o el contenedor que la trae)? */
export function esFacturaXml(texto: string): boolean {
  return /<(\w+:)?(Invoice|AttachedDocument)[\s>]/.test(texto.slice(0, 5000));
}

export function leerFacturaXml(texto: string): FacturaLeida {
  let doc = parser.parse(texto) as Nodo;
  // AttachedDocument: la factura de verdad viene adentro, como texto
  if (doc.AttachedDocument) {
    const adentro = valor(ir(doc.AttachedDocument, 'Attachment', 'ExternalReference', 'Description'));
    if (!adentro || !esFacturaXml(adentro)) throw new Error('El XML no trae la factura adentro.');
    doc = parser.parse(adentro) as Nodo;
  }
  const inv = (doc.Invoice ?? doc.CreditNote) as Nodo | undefined;
  if (!inv) throw new Error('El XML no es una factura electrónica.');
  if (doc.CreditNote) throw new Error('Este XML es una nota crédito, no una factura de compra.');

  const party = ir(inv, 'AccountingSupplierParty', 'Party');
  const proveedor = valor(ir(party, 'PartyTaxScheme', 'RegistrationName'))
    || valor(ir(party, 'PartyLegalEntity', 'RegistrationName'))
    || valor(ir(party, 'PartyName', 'Name'));
  const nit = valor(ir(party, 'PartyTaxScheme', 'CompanyID'));

  const filas: FilaFactura[] = [];
  for (const linea of lista(inv.InvoiceLine as Nodo | Nodo[])) {
    const item = ir(linea, 'Item') as Nodo | undefined;
    const descripcion = (valor(ir(item, 'Description')) || valor(ir(item, 'Name'))).replace(/\s+/g, ' ').slice(0, 200);
    const cantidad = num(valor(ir(linea, 'InvoicedQuantity')));
    const totalLinea = num(valor(ir(linea, 'LineExtensionAmount')));
    let unitario = num(valor(ir(linea, 'Price', 'PriceAmount')));
    const base = num(valor(ir(linea, 'Price', 'BaseQuantity')));
    if (Number.isFinite(base) && base > 1 && Number.isFinite(unitario)) unitario /= base;
    // Impuestos de la línea (IVA): el costo real para la tienda los incluye
    const impuesto = lista(ir(linea, 'TaxTotal') as Nodo | Nodo[])
      .reduce((s, t) => s + (num(valor((t as Nodo).TaxAmount)) || 0), 0);
    const codigo = valor(ir(item, 'StandardItemIdentification', 'ID'))
      || valor(ir(item, 'SellersItemIdentification', 'ID'))
      || valor(ir(item, 'BuyersItemIdentification', 'ID'));

    let lote: string | null = null;
    let vencimiento: string | null = null;
    for (const prop of lista(item?.AdditionalItemProperty as Nodo | Nodo[])) {
      const nombre = valor(prop.Name).toLowerCase();
      const v = valor(prop.Value);
      if (/lote/.test(nombre) && v) lote = v.slice(0, 60);
      if (/venc|expir|caduc/.test(nombre) && v) vencimiento = leerFecha(v);
    }
    if (!descripcion || !Number.isFinite(cantidad) || cantidad <= 0) continue;
    const total = Number.isFinite(totalLinea) ? totalLinea + impuesto : null;
    filas.push({
      descripcion,
      codigo: codigo ? codigo.slice(0, 64) : null,
      cantidad,
      costoUnitario: total !== null ? Math.round((total / cantidad) * 100) / 100 : Number.isFinite(unitario) ? unitario : null,
      total,
      lote,
      vencimiento,
    });
  }
  const pagar = num(valor(ir(inv, 'LegalMonetaryTotal', 'PayableAmount')));
  return {
    proveedor: proveedor ? proveedor.slice(0, 150) : null,
    nit: nit || null,
    numero: valor(inv.ID) || null,
    fecha: leerFecha(valor(inv.IssueDate)),
    total: Number.isFinite(pagar) ? pagar : null,
    filas,
    avisos: filas.length ? [] : ['La factura electrónica no trae productos.'],
  };
}
