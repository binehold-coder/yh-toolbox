// Background removal, fully on-device: @imgly/background-removal 1.7.0 (AGPL-3.0, see vendor/bgremove/README.md)
// with the "medium" model (isnet_fp16, ~88 MB) + onnxruntime-web wasm (~12 MB). Loaded only on first use.
const BASE = new URL('../vendor/bgremove/', import.meta.url);
export const MODEL_MB = 100;
let lib = null;

/**
 * Cut the person out of a bitmap.
 * Returns ImageData of the same size as the bitmap: original colours, alpha = 0 where background.
 * onProgress(text) gets human-readable status lines.
 */
export async function cutout(bitmap, onProgress = () => {}) {
  if (!lib) lib = import(new URL('bgremove.mjs', BASE)).catch((e) => { lib = null; throw e; });
  const { removeBackground } = await lib;
  const w = bitmap.width, h = bitmap.height, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bitmap, 0, 0);
  // raw RGBA pixels, so the mask matches the bitmap exactly (EXIF rotation already applied by createImageBitmap)
  const input = new Blob([g.getImageData(0, 0, w, h).data], { type: `image/x-rgba8;width=${w};height=${h}` });
  const got = {};
  const blob = await removeBackground(input, {
    model: 'medium', device: 'cpu', publicPath: new URL('data/', BASE).href, output: { format: 'image/x-rgba8' },
    progress: (key, cur, total) => {
      if (key.startsWith('fetch:')) { got[key] = cur; const mb = Object.values(got).reduce((a, b) => a + b, 0) / 1048576; onProgress(`Загружаю модель: ${Math.round(mb)} из ~${MODEL_MB} МБ`); }
      else if (key.startsWith('compute:')) onProgress('Убираю фон…');
    },
  });
  return new ImageData(new Uint8ClampedArray(await blob.arrayBuffer()), w, h);
}

/** Put a cut-out on a solid colour; returns an ImageBitmap of the same size. */
export async function onColor(cut, color) {
  const c = document.createElement('canvas'); c.width = cut.width; c.height = cut.height;
  const t = document.createElement('canvas'); t.width = cut.width; t.height = cut.height; t.getContext('2d').putImageData(cut, 0, 0);
  const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); g.drawImage(t, 0, 0);
  return createImageBitmap(c);
}
