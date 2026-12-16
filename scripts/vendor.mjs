// Copies the PDF reader and OCR engine into public/vendor so the site hosts them itself
// (loaded only when you import a PDF; nothing here is in the main bundle).
import { cpSync, mkdirSync } from 'fs';
const nm = 'node_modules/';
const out = 'public/vendor/';
mkdirSync(out + 'tesseract/lang', { recursive: true });
const files = [
  ['pdfjs-dist/build/pdf.min.mjs', 'pdf.min.mjs'],
  ['pdfjs-dist/build/pdf.worker.min.mjs', 'pdf.worker.min.mjs'],
  ['tesseract.js/dist/tesseract.min.js', 'tesseract/tesseract.min.js'],
  ['tesseract.js/dist/worker.min.js', 'tesseract/worker.min.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'tesseract/lang/eng.traineddata.gz'],
];
for (const [a, b] of files) {
  try { cpSync(nm + a, out + b); } catch (e) { if (!a.includes('relaxedsimd')) throw e; }
}
console.log('vendor files copied');
