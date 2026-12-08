# bgremove — background removal for "Фото на документы"

- `bgremove.mjs` — `@imgly/background-removal` **1.7.0** (npm), bundled with its dependencies
  (onnxruntime-web, lodash-es, ndarray, zod) by esbuild 0.25.0:
  `echo 'export { removeBackground, segmentForeground } from "@imgly/background-removal";' > entry.mjs`
  `npx esbuild@0.25.0 entry.mjs --bundle --format=esm --minify --outfile=bgremove.mjs`
- `data/` — model files for 1.7.0, downloaded once from
  `https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/` (not on npm: the npm package
  `@imgly/background-removal-data` stops at 1.4.5 and does NOT work with 1.7.0 — other names and format).
  Only what the library fetches with `model: 'medium', device: 'cpu'` is kept:
  `/models/isnet_fp16` (22 chunks, ~88 MB) and `/onnxruntime-web/ort-wasm-simd-threaded.{wasm,mjs}` (~12 MB).
  Each chunk file is named by its SHA-256; all were checked on 08.12.2026:
  `cd data && for f in $(ls | grep -v json); do [ "$(shasum -a 256 $f | cut -d' ' -f1)" = "$f" ] || echo BAD $f; done`
- Licence: AGPL-3.0 (`LICENSE.md`). Fine for personal/family use; not for code sold to clients.
- Why `medium`, not `small`: tested on 4 real selfies on 08.12.2026. `small` (isnet_quint8) left heavy
  speckle noise on busy backgrounds (foliage, street lights); `medium` was clean on all of them. ~6 s per
  12 MP photo on a MacBook Air M5, single thread (no cross-origin isolation, so no wasm threads).
