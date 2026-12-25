'use strict';
// 17-point calibration, followed by an adaptive horizontal detail check.
const $ = (id) => document.getElementById(id);
const W = 1920,
  H = 1080,
  N = 17,
  K = N ** 3,
  widths = [160, 32, 16, 8, 4, 2];
const clip = (x) => Math.max(0, Math.min(255, Math.round(x)));
const round4 = (x) => Math.round(x * 10000) / 10000;
const colors = Array.from({ length: 5184 }, (_, i) => {
  if (i < K)
    return [i % 17, Math.floor(i / 17) % 17, Math.floor(i / 289)].map((v) =>
      Math.round((v * 255) / 16),
    );
  i -= K;
  return [
    (73 * i + 5) % 256,
    (3 * i * i + 47 * i + 29) % 256,
    (53 * i + 91 + 113 * Math.floor(i / 256)) % 256,
  ];
});
function chart() {
  const img = new ImageData(W, H),
    d = img.data;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const c = colors[Math.floor(y / 20) * 96 + Math.floor(x / 20)],
        k = 4 * (y * W + x);
      d[k] = c[0];
      d[k + 1] = c[1];
      d[k + 2] = c[2];
      d[k + 3] = 255;
    }
  return img;
}
function predict(table, c) {
  const pos = c.map((v) => (v * 16) / 255),
    lo = pos.map((v) => Math.min(15, Math.floor(v)));
  const f = pos.map((v, i) => v - lo[i]),
    sum = [0, 0, 0];
  for (let k = 0; k < 8; k++) {
    let weight = 1,
      index = 0;
    for (let i = 0; i < 3; i++) {
      const bit = (k >> i) & 1;
      weight *= bit ? f[i] : 1 - f[i];
      index += (lo[i] + bit) * 17 ** i;
    }
    for (let j = 0; j < 3; j++) sum[j] += weight * table[index][j];
  }
  return sum;
}
function mean(data, x, y, n) {
  const c = [0, 0, 0];
  for (let i = y; i < y + n; i++)
    for (let j = x; j < x + n; j++)
      for (let ch = 0; ch < 3; ch++) c[ch] += data[(i * W + j) * 4 + ch];
  return c.map((v) => v / (n * n));
}
function learn(img) {
  const cells = colors.map((_, i) =>
    mean(img.data, (i % 96) * 20 + 8, Math.floor(i / 96) * 20 + 8, 4),
  );
  const table = cells.slice(0, K);
  const errs = cells
    .slice(K)
    .map(
      (obs, i) =>
        predict(table, colors[K + i]).reduce((s, v, j) => s + Math.abs(v - obs[j]), 0) / 3,
    );
  const rounded = errs.map((v) => Math.round(v * 1e6));
  const index = rounded.indexOf(Math.max(...rounded));
  return {
    table,
    report: {
      held_out: errs.length,
      color_mae: round4(errs.reduce((a, b) => a + b, 0) / errs.length),
      worst_rgb: colors[K + index],
      worst_mae: round4(errs[index]),
    },
  };
}
function probe(rgb, table) {
  const pairs = [
    [rgb, rgb.map((v) => (v < 128 ? 255 : 0))],
    [
      [64, 64, 64],
      [192, 192, 192],
    ],
    [
      [210, 100, 45],
      [45, 145, 210],
    ],
    [rgb.map((v) => clip(v - 32)), rgb.map((v) => clip(v + 32))],
  ];
  const palette = table ? pairs.map((row) => row.map((c) => predict(table, c).map(clip))) : pairs;
  const img = new ImageData(W, H),
    d = img.data;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const w = widths[Math.floor(x / 320)],
        c = palette[Math.floor(y / 270)][Math.floor((x % 320) / w) % 2];
      const k = (y * W + x) * 4;
      d[k] = c[0];
      d[k + 1] = c[1];
      d[k + 2] = c[2];
      d[k + 3] = 255;
    }
  return img;
}
function context(img) {
  const d = img.data,
    scores = {};
  for (let j = 1; j < 6; j++) {
    let total = 0;
    for (let row = 0; row < 4; row++) {
      const base = [70, 230].map((x) => mean(d, x, row * 270 + 125, 20));
      for (let y = 64; y < 206; y++)
        for (let x = 32; x < 288; x++) {
          const k = ((row * 270 + y) * W + j * 320 + x) * 4,
            c = base[Math.floor(x / widths[j]) % 2];
          total += Math.abs(d[k] - c[0]) + Math.abs(d[k + 1] - c[1]) + Math.abs(d[k + 2] - c[2]);
        }
    }
    scores[widths[j]] = round4(total / (4 * 142 * 256 * 3));
  }
  return { stripe_mae: scores, context_peak: Math.max(...Object.values(scores)) };
}
function example(img, blur) {
  const out = new ImageData(W, H),
    d = img.data,
    a = out.data;
  for (let i = 0; i < d.length; i += 4) {
    a[i] = clip(0.92 * d[i] + 0.04 * d[i + 1] + 9);
    a[i + 1] = clip(0.94 * d[i + 1] + 0.02 * d[i] + 4);
    a[i + 2] = clip(0.84 * d[i + 2] + 0.06 * d[i + 1] + 3);
    a[i + 3] = 255;
  }
  if (!blur) return out;
  const b = new ImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        let v = 0;
        for (let j = -2; j <= 2; j++) v += a[(y * W + Math.max(0, Math.min(W - 1, x + j))) * 4 + c];
        b.data[i + c] = clip(v / 5);
      }
      b.data[i + 3] = 255;
    }
  return b;
}

// Compare a small family of possible horizontal filters against real stripes.
// Controls come from the wide swatches in each row, independent of the LUT.
function kernel(kind, r) {
  if (kind === 'none') return [1];
  if (kind === 'sharpen') return [-r / 2, 1 + r, -r / 2];
  if (kind === 'box') return Array(2 * r + 1).fill(1 / (2 * r + 1));
  const n = Math.ceil(3 * r);
  const g = Array.from({ length: 2 * n + 1 }, (_, x) => Math.exp(-((x - n) ** 2) / (2 * r * r)));
  const sum = g.reduce((a, b) => a + b, 0);
  return g.map((v) => v / sum);
}
function fitDetail(img) {
  const d = img.data,
    samples = [];
  for (let row = 0; row < 4; row++) {
    const base = [70, 230].map((x) => mean(d, x, row * 270 + 125, 20));
    for (let j = 1; j < 6; j++)
      for (let x = 32; x < 32 + 2 * widths[j]; x++) {
        const obs = [0, 0, 0];
        for (let y = 88; y < 182; y += 4) {
          const k = 4 * ((row * 270 + y) * W + 320 * j + x);
          for (let ch = 0; ch < 3; ch++) obs[ch] += d[k + ch] / 24;
        }
        samples.push({ base, x, w: widths[j], obs });
      }
  }
  function error(weights) {
    const mid = weights.length >> 1;
    let total = 0;
    for (const { base, x, w, obs } of samples) {
      let mix = 0;
      for (let i = 0; i < weights.length; i++)
        if (Math.floor((x + i - mid) / w) % 2) mix += weights[i];
      for (let c = 0; c < 3; c++) {
        const pred = clip(base[0][c] * (1 - mix) + base[1][c] * mix);
        total += Math.abs(pred - obs[c]) / (w * 2);
      }
    }
    return round4(total / (4 * 5 * 3));
  }
  const baseline = error([1]);
  let best = { kind: 'none', amount: 0, baseline, mae: baseline };
  for (const [kind, options] of Object.entries(KINDS)) {
    for (const amount of options) {
      const mae = error(kernel(kind, amount));
      if (mae < best.mae) best = { kind, amount, mae, baseline };
    }
  }
  if (baseline < 1 || best.mae > baseline * 0.65)
    return { kind: 'none', amount: 0, baseline, mae: baseline };
  return best;
}
const KINDS = {
  none: [0],
  box: [1, 2, 3, 4, 5, 6, 7, 8],
  gaussian: [0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6],
  sharpen: [0.25, 0.5, 0.75, 1, 1.5, 2],
};
function detailLabel(spec) {
  if (!spec || spec.kind === 'none') return 'Colour only';
  if (spec.kind === 'box') return spec.amount * 2 + 1 + ' px horizontal box blur';
  if (spec.kind === 'gaussian') return 'Horizontal Gaussian blur · σ ' + spec.amount;
  return 'Horizontal sharpen · ' + spec.amount;
}
function sizeOf(table) {
  return Math.round(Math.cbrt(table.length));
}
function packed(table) {
  const data = new Float32Array(table.length * 3);
  table.forEach((rgb, i) => data.set(rgb, i * 3));
  return data;
}
// Linearly interpolate the selected table. The signed edge kernel, when used,
// operates after the colour operation. Mixing is against the original input.
function renderLook(src, table, detail) {
  const n = sizeOf(table),
    t = packed(table),
    stride = n * n * 3;
  const lo = new Int32Array(256),
    frac = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const f = (i * (n - 1)) / 255;
    lo[i] = Math.min(n - 2, Math.floor(f));
    frac[i] = f - lo[i];
  }
  const d = src.data,
    w = src.width,
    h = src.height,
    out = new ImageData(w, h),
    p = out.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2],
      rf = frac[r],
      gf = frac[g],
      bf = frac[b];
    const k = lo[b] * stride + lo[g] * 3 * n + lo[r] * 3;
    for (let ch = 0; ch < 3; ch++) {
      const a = k + ch,
        c = a + 3 * n,
        e = a + stride,
        f = c + stride;
      const low =
        (1 - gf) * (t[a] * (1 - rf) + t[a + 3] * rf) + gf * (t[c] * (1 - rf) + t[c + 3] * rf);
      const high =
        (1 - gf) * (t[e] * (1 - rf) + t[e + 3] * rf) + gf * (t[f] * (1 - rf) + t[f + 3] * rf);
      p[i + ch] = clip(low * (1 - bf) + high * bf);
    }
    p[i + 3] = d[i + 3];
  }
  if (detail && detail.kind !== 'none') {
    const k = kernel(detail.kind, detail.amount),
      mid = k.length >> 1;
    const line = new Uint8ClampedArray(w * 4);
    for (let y = 0; y < h; y++) {
      line.set(p.subarray(y * w * 4, (y + 1) * w * 4));
      for (let x = 0; x < w; x++)
        for (let ch = 0; ch < 3; ch++) {
          let sum = 0;
          for (let j = 0; j < k.length; j++)
            sum += k[j] * line[4 * Math.min(w - 1, Math.max(0, x + j - mid)) + ch];
          p[(y * w + x) * 4 + ch] = clip(sum);
        }
    }
  }
  return out;
}
function mixImages(src, full, percent) {
  if (percent === 100) return full;
  if (percent === 0) return src;
  const result = new ImageData(src.width, src.height),
    f = percent / 100;
  for (let i = 0; i < src.data.length; i++)
    result.data[i] = clip(src.data[i] * (1 - f) + full.data[i] * f);
  return result;
}
function comparePixels(ref, processed, heat = false) {
  if (ref.width !== processed.width || ref.height !== processed.height)
    throw Error('Reference dimensions must match the source.');
  let total = 0,
    peak = 0;
  const image = heat ? new ImageData(ref.width, ref.height) : null;
  for (let i = 0; i < ref.data.length; i += 4) {
    let v = 0;
    for (let k = i; k < i + 3; k++) v += Math.abs(ref.data[k] - processed.data[k]);
    total += v;
    peak = Math.max(peak, v);
    if (heat) {
      const x = Math.min(1, v / 96);
      image.data[i] = 15 + 240 * x;
      image.data[i + 1] = 26 + 155 * x * x;
      image.data[i + 2] = 40 + 20 * x;
      image.data[i + 3] = 255;
    }
  }
  return { mae: round4(total / (ref.width * ref.height * 3)), peak: round4(peak / 3), image };
}
function cubeText(table, strength = 100) {
  const n = sizeOf(table),
    mix = strength / 100;
  const lines = table.map((row, i) =>
    row
      .map((v, c) => {
        const orig = (Math.floor(i / n ** c) % n) / (n - 1);
        return ((v / 255) * mix + orig * (1 - mix)).toFixed(9);
      })
      .join(' '),
  );
  return 'LUT_3D_SIZE ' + n + '\n' + lines.join('\n') + '\n';
}
function parseCube(text) {
  let n = 0;
  const table = [];
  for (const raw of text.split(/\r?\n/)) {
    const s = raw.split('#')[0].trim();
    if (!s || s.startsWith('TITLE ')) continue;
    const fields = s.split(/\s+/);
    if (fields[0] === 'LUT_3D_SIZE' && !n && fields.length === 2) {
      n = Number(fields[1]);
      if (!Number.isInteger(n) || n < 2 || n > 65) throw Error('Choose a grid size from 2 to 65.');
      continue;
    }
    if (
      (fields[0] === 'DOMAIN_MIN' || fields[0] === 'DOMAIN_MAX') &&
      fields.length === 4 &&
      fields.slice(1).every((v) => Number(v) === (fields[0] === 'DOMAIN_MIN' ? 0 : 1))
    )
      continue;
    if (
      fields[0] === 'LUT_3D_INPUT_RANGE' &&
      fields.length === 3 &&
      +fields[1] === 0 &&
      +fields[2] === 1
    )
      continue;
    const rgb = fields.map(Number);
    if (
      !n ||
      table.length >= n ** 3 ||
      rgb.length !== 3 ||
      rgb.some((v) => !Number.isFinite(v) || v < 0 || v > 1)
    )
      throw Error(
        'Use an RGB 3D .cube with values and domain in 0–1. 1D and HDR tables are unsupported.',
      );
    table.push(rgb.map((v) => v * 255));
  }
  if (!n || table.length !== n ** 3) throw Error('The table has an unexpected number of colours.');
  return table;
}
function validateProject(obj) {
  const valid = (x) => Number.isFinite(x) && x >= 0 && x <= 255;
  if (
    obj?.format !== 'filter-detective/2' ||
    typeof obj.cube !== 'string' ||
    !Number.isInteger(obj.strength) ||
    obj.strength < 0 ||
    obj.strength > 100 ||
    typeof obj.useDetail !== 'boolean'
  )
    throw Error('Choose a Filter Detective 2 project JSON.');
  const table = parseCube(obj.cube),
    r = obj.report;
  const rgb = r?.worst_rgb;
  if (
    r !== null &&
    (!valid(r?.color_mae) ||
      !valid(r?.worst_mae) ||
      !Array.isArray(rgb) ||
      rgb.length !== 3 ||
      !rgb.every((v) => Number.isInteger(v) && valid(v)) ||
      sizeOf(table) !== 17)
  )
    throw Error('Invalid colour report.');
  const d = r?.detail;
  if (
    r &&
    ('context_peak' in r || 'detail' in r) &&
    (!valid(r.context_peak) ||
      !widths.slice(1).every((w) => valid(r.stripe_mae?.[w])) ||
      !d ||
      !Object.prototype.hasOwnProperty.call(KINDS, d.kind) ||
      !KINDS[d.kind].includes(d.amount) ||
      !valid(d.mae) ||
      !valid(d.baseline))
  )
    throw Error('Invalid stripe report.');
  return {
    table,
    report: r,
    strength: obj.strength,
    useDetail: Boolean(d && d.kind !== 'none' && obj.useDetail),
  };
}
