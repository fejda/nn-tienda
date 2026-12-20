// Copia a public/ocr los archivos para leer fotos de facturas EN EL NAVEGADOR (tesseract.js).
// Así no se usa ningún servicio externo ni CDN: todo sale de este mismo sitio.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const raiz = (paquete) => dirname(require.resolve(`${paquete}/package.json`));
const destino = join(process.cwd(), 'public', 'ocr');
mkdirSync(join(destino, 'lang'), { recursive: true });

const copiar = (origen, nombre) => copyFileSync(origen, join(destino, nombre));
copiar(join(raiz('tesseract.js'), 'dist', 'worker.min.js'), 'worker.min.js');
for (const f of ['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js']) {
  copiar(join(raiz('tesseract.js-core'), f), f);
}
// Modelo de español (versión rápida "best_int", unos 2 MB)
copyFileSync(join(raiz('@tesseract.js-data/spa'), '4.0.0_best_int', 'spa.traineddata.gz'), join(destino, 'lang', 'spa.traineddata.gz'));
console.log('Archivos de lectura de fotos copiados a public/ocr');
