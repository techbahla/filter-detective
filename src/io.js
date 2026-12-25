// Shared local file I/O for a browser, WebView2 and WKWebView.
const macBridge = window.webkit?.messageHandlers?.exportFile;
const winBridge = window.chrome?.webview;
let pending = false,
  pendingName = '',
  saveTimer;
const pause = () => new Promise((r) => setTimeout(r, 18));
function readData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(Error('Could not prepare the file.'));
    reader.readAsDataURL(blob);
  });
}
window.saveDone = (status) => {
  clearTimeout(saveTimer);
  if (status === 'saved' && pendingName === 'look.fd.json') dirty = false;
  pending = false;
  pendingName = '';
  toast(
    status === 'saved'
      ? 'File saved.'
      : status === 'cancelled'
        ? 'Save cancelled.'
        : 'Could not save this file.',
    status === 'failed',
  );
};
async function save(blob, name) {
  if (pending) throw Error('Finish the open Save dialog first.');
  if (!blob || !blob.size || blob.size > 180 * 1024 * 1024)
    throw Error('File too large or empty. Choose fewer photos.');
  if (macBridge || winBridge) {
    pending = true;
    pendingName = name;
    saveTimer = setTimeout(() => {
      if (pending) window.saveDone('failed');
    }, 180000);
    try {
      const msg = name + '|' + (await readData(blob));
      (macBridge || winBridge).postMessage(msg);
    } catch (e) {
      clearTimeout(saveTimer);
      pending = false;
      pendingName = '';
      throw e;
    }
  } else {
    const link = document.createElement('a'),
      url = URL.createObjectURL(blob);
    link.href = url;
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast('Download requested · ' + name);
  }
}
const asText = (s, type = 'text/plain') => new Blob([s], { type });
const asJSON = (o) => asText(JSON.stringify(o, null, 2), 'application/json');
function toPNG(img) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    canvas.getContext('2d').putImageData(img, 0, 0);
    canvas.toBlob((blob) => {
      canvas.width = canvas.height = 1;
      blob ? resolve(blob) : reject(Error('Could not encode PNG.'));
    }, 'image/png');
  });
}
async function readImage(file, calibration = false) {
  if (file.size > 64 * 1024 * 1024) throw Error('Choose a file smaller than 64 MiB.');
  const h = new Uint8Array(await file.slice(0, 33).arrayBuffer());
  const v = new DataView(h.buffer),
    png = h.length >= 33 && v.getUint32(0) === 0x89504e47;
  if (!png && (calibration || h[0] !== 255 || h[1] !== 216))
    throw Error(calibration ? 'Choose an 8-bit RGB PNG chart.' : 'Choose a PNG or JPEG photo.');
  if (png && (h[24] !== 8 || ![2, 6].includes(h[25])) && calibration)
    throw Error('Choose an 8-bit RGB or opaque RGBA PNG.');
  if (png && calibration && (v.getUint32(16) !== W || v.getUint32(20) !== H))
    throw Error('Charts must be 1920 × 1080. No scaling, rotation or cropping.');
  const valid = (w, h) => w > 0 && h > 0 && w * h <= 16000000 && w <= 16384 && h <= 16384;
  if (png && !valid(v.getUint32(16), v.getUint32(20)))
    throw Error('Use a photo up to 16 megapixels, max 16,384 px per side.');
  let bitmap, link;
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        bitmap = calibration
          ? await createImageBitmap(file, { colorSpaceConversion: 'none' })
          : await createImageBitmap(file);
      } catch {}
    }
    if (!bitmap) {
      link = URL.createObjectURL(file);
      bitmap = new Image();
      bitmap.src = link;
      await bitmap.decode();
    }
    const w = bitmap.width,
      h = bitmap.height;
    if (!valid(w, h)) throw Error('Use a photo up to 16 megapixels, max 16,384 px per side.');
    if (calibration && (w !== W || h !== H)) throw Error('Use an unrotated chart at 1920 × 1080.');
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const img = ctx.getImageData(0, 0, w, h);
    canvas.width = canvas.height = 1;
    for (let i = 3; i < img.data.length; i += 4)
      if (img.data[i] !== 255) throw Error('Flatten transparency before loading.');
    return img;
  } finally {
    bitmap?.close?.();
    if (link) URL.revokeObjectURL(link);
  }
}

// Store already-compressed PNGs in a standard, single-disk ZIP archive.
const crcLookup = Array.from({ length: 256 }, (_, i) => {
  let v = i;
  for (let k = 0; k < 8; k++) v = v & 1 ? (v >>> 1) ^ 0xedb88320 : v >>> 1;
  return v >>> 0;
});
function crc32(data) {
  let v = 0xffffffff;
  for (let i = 0; i < data.length; i++) v = (v >>> 8) ^ crcLookup[(v ^ data[i]) & 255];
  return (v ^ 0xffffffff) >>> 0;
}
function zipFiles(entries) {
  const chunks = [],
    central = [],
    enc = new TextEncoder();
  let offset = 0,
    endSize = 0;
  const u16 = (v) => [v & 255, (v >>> 8) & 255],
    u32 = (v) => [...u16(v), ...u16(v >>> 16)];
  for (const { name, data } of entries) {
    const n = enc.encode(name),
      bytes = data.length;
    const meta = [
      ...u16(20),
      ...u16(0x800),
      0,
      0,
      0,
      0,
      33,
      0,
      ...u32(crc32(data)),
      ...u32(bytes),
      ...u32(bytes),
      ...u16(n.length),
      0,
      0,
    ];
    const start = new Uint8Array([80, 75, 3, 4, ...meta, ...n]);
    const end = new Uint8Array([
      80,
      75,
      1,
      2,
      20,
      0,
      ...meta,
      ...Array(10).fill(0),
      ...u32(offset),
      ...n,
    ]);
    chunks.push(start, data);
    central.push(end);
    offset += start.length + bytes;
    endSize += end.length;
  }
  const size = u16(entries.length);
  const trailer = new Uint8Array([
    80,
    75,
    5,
    6,
    0,
    0,
    0,
    0,
    ...size,
    ...size,
    ...u32(endSize),
    ...u32(offset),
    0,
    0,
  ]);
  return new Blob([...chunks, ...central, trailer], { type: 'application/zip' });
}
async function pythonFilter(table, detail, strength) {
  const data = await readData(new Blob([packed(table).buffer]));
  const weights = detail ? kernel(detail.kind, detail.amount) : [1];
  return `"""Filter Detective 2 · exported RGB filter.
Install: python -m pip install numpy Pillow
Run: python filter.py input.png output.png
Use opaque SDR images. The LUT uses trilinear interpolation.
"""
import argparse
import base64
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps

STRENGTH = ${strength} / 100
KERNEL = ${JSON.stringify(weights)}
SIZE = ${sizeOf(table)}
DATA = (
${data
  .match(/.{1,96}/g)
  .map((s) => '    "' + s + '"')
  .join('\n')}
)
TABLE = np.frombuffer(base64.b64decode(DATA), '<f4').astype(float).reshape(SIZE,SIZE,SIZE,3)

def clip(a):
    return np.clip(np.floor(a + 0.5), 0, 255).astype(np.uint8)

def transform(strip):
    pos = strip.astype(float) * ((SIZE - 1) / 255)
    low = np.minimum(pos.astype(int), SIZE - 2)
    frac = pos - low
    out = np.zeros_like(pos)
    for corner in np.ndindex(2, 2, 2):
        weight = np.prod(np.where(corner, frac, 1 - frac), axis=-1)
        r, g, b = np.moveaxis(low + corner, -1, 0)
        out += weight[..., None] * TABLE[b, g, r]
    color = clip(out)
    if len(KERNEL) > 1:
        radius = len(KERNEL) // 2
        pad = np.pad(color, ((0, 0), (radius, radius), (0, 0)), mode='edge')
        color = clip(sum(w * pad[:, j:j+strip.shape[1]].astype(float) for j, w in enumerate(KERNEL)))
    return clip((1-STRENGTH)*strip + STRENGTH*color)

def apply(image):
    source = np.asarray(image.convert('RGB'))
    out = np.empty_like(source)
    for y in range(0, len(source), 32):
        out[y:y+32] = transform(source[y:y+32])
    return Image.fromarray(out)

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.output.exists() or args.output.suffix.lower() != '.png':
        parser.error('Choose a new PNG output path.')
    with Image.open(args.source) as image:
        apply(ImageOps.exif_transpose(image)).save(args.output)
`;
}
