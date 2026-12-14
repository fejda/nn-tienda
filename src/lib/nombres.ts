/** Nombres de producto legibles (sirve en el servidor y en el navegador). */

const bonito = (t: string | undefined) => (t ?? '').replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();

const UNIDADES_MINUSCULA = /^(mg|ml|g|gr|mcg|ug|ui|kg|l|cm|mm|x|por|de|en|con|y|para|%)$/i;
const SIGLAS = new Set(['MK', 'GSK', 'NF', 'SA', 'S.A.', 'SAS', 'S.A.S.', 'LTDA', 'UI', 'USP', 'AG', 'II', 'III', 'IV', 'XR', 'SR', 'OD', 'ODT']);

/** "ACETAMINOFEN500 MG TABLETA CUBIERTA" -> "Acetaminofen 500 mg tableta cubierta" */
export function nombreBonito(t: string): string {
  const palabras = bonito(t)
    .replace(/([A-Za-zÁÉÍÓÚÑáéíóúñ]{3,})(\d)/g, '$1 $2')
    .replace(/(\d)(MG|ML|G|MCG|UI)\b/gi, '$1 $2')
    .split(' ');
  return palabras
    .map((p, i) => {
      if (SIGLAS.has(p.toUpperCase())) return p.toUpperCase();
      if (UNIDADES_MINUSCULA.test(p)) return p.toLowerCase();
      const m = p.toLowerCase();
      return i === 0 ? m.charAt(0).toUpperCase() + m.slice(1) : m;
    })
    .join(' ');
}

