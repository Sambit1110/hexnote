// Copies the PDF engine's data and the text reader (engine + English data) out of node_modules into
// public/vendor, so Hexnote loads them from inside the app and never from the internet.
import { copyFileSync, cpSync, mkdirSync, existsSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const nm = (p) => join(root, 'node_modules', p)
const out = (p) => join(root, 'public', 'vendor', p)
rmSync(join(root, 'public', 'vendor'), { recursive: true, force: true })

const files = [
  [nm('tesseract.js/dist/worker.min.js'), out('tesseract/worker.min.js')],
  ...['tesseract-core-lstm', 'tesseract-core-simd-lstm', 'tesseract-core-relaxedsimd-lstm'].map((n) => [
    nm(`tesseract.js-core/${n}.wasm.js`), out(`tesseract/core/${n}.wasm.js`),
  ]),
  [nm('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz'), out('tesseract/lang/eng.traineddata.gz')],
]
// pdf.js: character maps, the 14 standard fonts, colour profiles and image decoders for scanned PDFs
const dirs = ['cmaps', 'standard_fonts', 'iccs', 'wasm'].map((d) => [nm(`pdfjs-dist/${d}`), out(`pdfjs/${d}`)])

for (const [from, to] of files) {
  if (!existsSync(from)) throw new Error(`Missing ${from}. Run npm install.`)
  mkdirSync(dirname(to), { recursive: true })
  copyFileSync(from, to)
}
for (const [from, to] of dirs) {
  if (!existsSync(from)) throw new Error(`Missing ${from}. Run npm install.`)
  cpSync(from, to, { recursive: true })
}
console.log(`vendor: copied ${files.length} files and ${dirs.length} folders to public/vendor`)
