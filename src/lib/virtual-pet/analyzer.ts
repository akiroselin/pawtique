import type { CutoutMode, PetPalette, ProcessedPetTwin } from './types';

const WORK_MAX_DIM = 560;
const DEPTH_SIZE = 48;

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法读取图片，请换一张清晰的照片'));
    img.src = src;
  });
}

export async function fileToResizedDataUrl(file: File, maxDim = 900): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(1, Math.round((img.naturalWidth || 512) * scale));
    const h = Math.max(1, Math.round((img.naturalHeight || 512) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function sampleBorderColors(data: Uint8ClampedArray, w: number, h: number): [number, number, number][] {
  const samples: [number, number, number][] = [];
  const stepX = Math.max(1, Math.floor(w / 28));
  const stepY = Math.max(1, Math.floor(h / 28));

  const pushPixel = (x: number, y: number) => {
    const idx = (y * w + x) * 4;
    if (data[idx + 3] > 200) {
      samples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  };

  for (let x = 0; x < w; x += stepX) {
    pushPixel(x, 0);
    pushPixel(x, h - 1);
  }
  for (let y = 0; y < h; y += stepY) {
    pushPixel(0, y);
    pushPixel(w - 1, y);
  }

  if (!samples.length) return [[245, 244, 239]];

  const clusters: { r: number; g: number; b: number; count: number }[] = [];
  for (const [r, g, b] of samples) {
    let matched = false;
    for (const c of clusters) {
      const dr = r - c.r / c.count;
      const dg = g - c.g / c.count;
      const db = b - c.b / c.count;
      if (dr * dr + dg * dg + db * db < 30 * 30) {
        c.r += r;
        c.g += g;
        c.b += b;
        c.count++;
        matched = true;
        break;
      }
    }
    if (!matched && clusters.length < 6) {
      clusters.push({ r, g, b, count: 1 });
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  return clusters.slice(0, 3).map((c) => [c.r / c.count, c.g / c.count, c.b / c.count]);
}

function colorDist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
}

function minColorDist(r: number, g: number, b: number, refs: [number, number, number][]): number {
  let best = Infinity;
  for (const [rr, rg, rb] of refs) {
    const d = colorDist(r, g, b, rr, rg, rb);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Keeps only exterior background connected to the outer border, filling any
 * interior holes inside the pet's silhouette (e.g. white chest/belly fur).
 */
function sealInteriorHoles(bgMask: Uint8Array, w: number, h: number): Uint8Array {
  const total = w * h;
  const fg = new Uint8Array(total);
  for (let i = 0; i < total; i++) fg[i] = bgMask[i] ? 0 : 1;

  // Morphological closing on foreground (dilate radius 2, erode radius 2) to seal thin leaks
  const dilate = (src: Uint8Array): Uint8Array => {
    const out = new Uint8Array(total);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        if (
          src[p] ||
          (x > 0 && src[p - 1]) ||
          (x + 1 < w && src[p + 1]) ||
          (y > 0 && src[p - w]) ||
          (y + 1 < h && src[p + w])
        ) {
          out[p] = 1;
        }
      }
    }
    return out;
  };

  const erode = (src: Uint8Array): Uint8Array => {
    const out = new Uint8Array(total);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (src[p] && src[p - 1] && src[p + 1] && src[p - w] && src[p + w]) {
          out[p] = 1;
        }
      }
    }
    return out;
  };

  const closedFg = erode(erode(dilate(dilate(fg))));

  // Flood-fill exterior background from the image perimeter on closedFg
  const exteriorBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const seed = (x: number, y: number) => {
    const p = y * w + x;
    if (!closedFg[p] && !exteriorBg[p]) {
      exteriorBg[p] = 1;
      queue[tail++] = p;
    }
  };
  for (let x = 0; x < w; x++) {
    seed(x, 0);
    seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    const neighbors = [
      x > 0 ? p - 1 : -1,
      x + 1 < w ? p + 1 : -1,
      y > 0 ? p - w : -1,
      y + 1 < h ? p + w : -1,
    ];
    for (const np of neighbors) {
      if (np >= 0 && !closedFg[np] && !exteriorBg[np]) {
        exteriorBg[np] = 1;
        queue[tail++] = np;
      }
    }
  }

  return exteriorBg;
}

/**
 * Edge-barrier border flood-fill with morphological hole sealing and soft alpha feathering.
 */
function applySmartCutout(imageData: ImageData, tolerance: number): void {
  const { width: w, height: h, data } = imageData;
  const total = w * h;

  // Respect images that already have a clean transparent background (e.g. PNG cutouts or remove.bg)
  let transparentCount = 0;
  for (let i = 3; i < data.length; i += 16) {
    if (data[i] < 40) transparentCount++;
  }
  if (transparentCount > (total / 4) * 0.12) {
    return;
  }

  const refs = sampleBorderColors(data, w, h);
  const visited = new Uint8Array(total);
  const rawBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const hardThreshold = Math.max(8, tolerance);
  const stepBarrier = Math.max(9, hardThreshold * 0.52);
  const softSpan = 16;

  const trySeed = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    const d = minColorDist(data[idx], data[idx + 1], data[idx + 2], refs);
    if (d <= hardThreshold + 6) {
      visited[p] = 1;
      rawBg[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  const cx = w * 0.5;
  const cy = h * 0.5;
  const maxR = Math.hypot(cx, cy);

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p - x) / w;
    const pIdx = p * 4;
    const pr = data[pIdx];
    const pg = data[pIdx + 1];
    const pb = data[pIdx + 2];

    const neighbors = [
      x > 0 ? p - 1 : -1,
      x + 1 < w ? p + 1 : -1,
      y > 0 ? p - w : -1,
      y + 1 < h ? p + w : -1,
    ];
    for (const np of neighbors) {
      if (np < 0 || visited[np]) continue;
      const nx = np % w;
      const ny = (np - nx) / w;
      const nIdx = np * 4;
      const nr = data[nIdx];
      const ng = data[nIdx + 1];
      const nb = data[nIdx + 2];

      // Protect the inner subject core with a tighter threshold so light fur isn't eaten
      const distFromCenter = Math.hypot(nx - cx, ny - cy) / maxR;
      const localThresh = hardThreshold * (0.48 + 0.58 * distFromCenter);
      const refDist = minColorDist(nr, ng, nb, refs);
      const stepDist = colorDist(pr, pg, pb, nr, ng, nb);

      if (refDist <= localThresh && stepDist <= stepBarrier) {
        visited[np] = 1;
        rawBg[np] = 1;
        queue[tail++] = np;
      }
    }
  }

  const bgMask = sealInteriorHoles(rawBg, w, h);

  // Guard: if subject is nearly invisible or nearly untouched, fall back to clean soft portrait oval
  let bgPixels = 0;
  for (let i = 0; i < total; i++) bgPixels += bgMask[i];
  if (bgPixels > total * 0.86 || bgPixels < total * 0.04) {
    applySoftCircleMask(imageData);
    return;
  }

  const alpha = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    if (bgMask[i]) {
      alpha[i] = 0;
    } else {
      const idx = i * 4;
      const d = minColorDist(data[idx], data[idx + 1], data[idx + 2], refs);
      const isNearBg =
        (i % w > 0 && bgMask[i - 1]) ||
        (i % w < w - 1 && bgMask[i + 1]) ||
        (i >= w && bgMask[i - w]) ||
        (i + w < total && bgMask[i + w]);
      if (isNearBg && d < hardThreshold + softSpan) {
        alpha[i] = Math.max(0.25, Math.min(1, (d - hardThreshold * 0.5) / softSpan));
      } else {
        alpha[i] = 1;
      }
    }
  }

  // Two-pass edge-only alpha feathering (preserves solid interior alpha = 1)
  const temp = new Float32Array(total);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? alpha : temp;
    const dst = pass === 0 ? temp : alpha;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        const avg =
          (src[p - w - 1] +
            src[p - w] +
            src[p - w + 1] +
            src[p - 1] +
            src[p] * 2 +
            src[p + 1] +
            src[p + w - 1] +
            src[p + w] +
            src[p + w + 1]) /
          10;
        dst[p] = avg;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    data[i * 4 + 3] = Math.round(Math.max(0, Math.min(1, alpha[i])) * 255);
  }
}

function applySoftCircleMask(imageData: ImageData): void {
  const { width: w, height: h, data } = imageData;
  const cx = w * 0.5;
  const cy = h * 0.5;
  const rx = w * 0.45;
  const ry = h * 0.46;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const r = Math.hypot(dx, dy);
      let a = 1;
      if (r > 0.84) {
        a = Math.max(0, 1 - (r - 0.84) / 0.16);
        a = a * a * (3 - 2 * a);
      }
      data[(y * w + x) * 4 + 3] = Math.round(a * 255);
    }
  }
}

function applyRoundedOriginalMask(imageData: ImageData): void {
  const { width: w, height: h, data } = imageData;
  const radius = Math.min(w, h) * 0.12;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.max(radius - x, 0, x - (w - 1 - radius));
      const dy = Math.max(radius - y, 0, y - (h - 1 - radius));
      const dist = Math.hypot(dx, dy);
      if (dist > radius) {
        const a = Math.max(0, 1 - (dist - radius) / 3);
        data[(y * w + x) * 4 + 3] = Math.round(a * 255);
      }
    }
  }
}

function cropToAlphaBounds(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true })!;
  const { data } = ctx.getImageData(0, 0, w, h);

  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let found = false;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 28) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }

  if (!found || maxX - minX < 24 || maxY - minY < 24) {
    return sourceCanvas;
  }

  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const pad = Math.round(Math.max(bw, bh) * 0.08);
  const outW = bw + pad * 2;
  const outH = bh + pad * 2;

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const octx = out.getContext('2d', { willReadFrequently: true })!;
  octx.drawImage(sourceCanvas, minX, minY, bw, bh, pad, pad, bw, bh);
  return out;
}

function extractPalette(canvas: HTMLCanvasElement): PetPalette {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const { width: w, height: h } = canvas;
  const { data } = ctx.getImageData(0, 0, w, h);

  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  let satBestR = 232;
  let satBestG = 166;
  let satBestB = 96;
  let satScore = -1;

  for (let i = 0; i < data.length; i += 16) {
    const a = data[i + 3];
    if (a < 180) continue;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    rSum += r;
    gSum += g;
    bSum += b;
    count++;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lum = (r + g + b) / 3;
    const sat = max > 0 ? (max - min) / max : 0;
    const score = sat * (1 - Math.abs(lum - 148) / 160);
    if (score > satScore) {
      satScore = score;
      satBestR = r;
      satBestG = g;
      satBestB = b;
    }
  }

  if (!count) {
    return { primary: '#e8a256', secondary: '#7a876c', glow: '#f8d899' };
  }

  const avgR = rSum / count;
  const avgG = gSum / count;
  const avgB = bSum / count;
  const glowR = Math.min(255, satBestR * 0.45 + 255 * 0.55);
  const glowG = Math.min(255, satBestG * 0.45 + 240 * 0.55);
  const glowB = Math.min(255, satBestB * 0.45 + 205 * 0.55);

  return {
    primary: rgbToHex(satBestR, satBestG, satBestB),
    secondary: rgbToHex(avgR, avgG, avgB),
    glow: rgbToHex(glowR, glowG, glowB),
  };
}

function buildDepthMap(canvas: HTMLCanvasElement, size = DEPTH_SIZE): Float32Array {
  const small = document.createElement('canvas');
  small.width = size;
  small.height = size;
  const ctx = small.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const dist = new Float32Array(size * size);
  const lum = new Float32Array(size * size);
  const INF = 1e6;

  for (let i = 0; i < size * size; i++) {
    const a = data[i * 4 + 3] / 255;
    dist[i] = a > 0.25 ? INF : 0;
    lum[i] = (0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]) / 255;
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const p = y * size + x;
      if (dist[p] === 0) continue;
      let d = dist[p];
      if (x > 0) d = Math.min(d, dist[p - 1] + 1);
      if (y > 0) d = Math.min(d, dist[p - size] + 1);
      if (x > 0 && y > 0) d = Math.min(d, dist[p - size - 1] + 1.414);
      if (x + 1 < size && y > 0) d = Math.min(d, dist[p - size + 1] + 1.414);
      dist[p] = d;
    }
  }

  for (let y = size - 1; y >= 0; y--) {
    for (let x = size - 1; x >= 0; x--) {
      const p = y * size + x;
      if (dist[p] === 0) continue;
      let d = dist[p];
      if (x + 1 < size) d = Math.min(d, dist[p + 1] + 1);
      if (y + 1 < size) d = Math.min(d, dist[p + size] + 1);
      if (x + 1 < size && y + 1 < size) d = Math.min(d, dist[p + size + 1] + 1.414);
      if (x > 0 && y + 1 < size) d = Math.min(d, dist[p + size - 1] + 1.414);
      dist[p] = d;
    }
  }

  let maxD = 1;
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] < INF && dist[i] > maxD) maxD = dist[i];
  }

  const depth = new Float32Array(size * size);
  for (let i = 0; i < depth.length; i++) {
    const normD = dist[i] >= INF ? 0 : Math.min(1, dist[i] / maxD);
    const pillow = Math.sqrt(Math.max(0, 1 - (1 - normD) * (1 - normD)));
    depth[i] = normD > 0 ? pillow * 0.84 + lum[i] * 0.16 * pillow : 0;
  }

  const tmp = new Float32Array(size * size);
  for (let pass = 0; pass < 2; pass++) {
    const s = pass === 0 ? depth : tmp;
    const t = pass === 0 ? tmp : depth;
    for (let y = 1; y < size - 1; y++) {
      for (let x = 1; x < size - 1; x++) {
        const p = y * size + x;
        t[p] = (s[p - size] + s[p + size] + s[p - 1] + s[p + 1] + s[p] * 2) / 6;
      }
    }
  }

  return depth;
}

function makeThumbnail(canvas: HTMLCanvasElement): string {
  const thumb = document.createElement('canvas');
  thumb.width = 160;
  thumb.height = 160;
  const ctx = thumb.getContext('2d')!;
  const scale = Math.min(144 / canvas.width, 144 / canvas.height);
  const w = canvas.width * scale;
  const h = canvas.height * scale;
  ctx.drawImage(canvas, (160 - w) / 2, (160 - h) / 2, w, h);
  return thumb.toDataURL('image/png');
}

export async function processPetPhoto(
  sourceDataUrl: string,
  options: {
    mode: CutoutMode;
    tolerance: number;
    tryServerCutout?: boolean;
  },
): Promise<ProcessedPetTwin> {
  let activeSrc = sourceDataUrl;
  let usedServerCutout = false;

  if (options.mode === 'smart' && options.tryServerCutout) {
    try {
      const res = await fetch('/api/virtual-pet/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: sourceDataUrl }),
      });
      if (res.ok) {
        const payload = (await res.json()) as { enhanced?: boolean; cutoutDataUrl?: string };
        if (payload.enhanced && payload.cutoutDataUrl) {
          activeSrc = payload.cutoutDataUrl;
          usedServerCutout = true;
        }
      }
    } catch {
      // Fall back silently to built-in client smart cutout
    }
  }

  const img = await loadImage(activeSrc);
  const scale = Math.min(1, WORK_MAX_DIM / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(64, Math.round((img.naturalWidth || 512) * scale));
  const h = Math.max(64, Math.round((img.naturalHeight || 512) * scale));

  const work = document.createElement('canvas');
  work.width = w;
  work.height = h;
  const ctx = work.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  if (options.mode === 'smart' && !usedServerCutout) {
    applySmartCutout(imageData, options.tolerance);
  } else if (options.mode === 'soft-circle') {
    applySoftCircleMask(imageData);
  } else if (options.mode === 'original') {
    applyRoundedOriginalMask(imageData);
  }
  ctx.putImageData(imageData, 0, 0);

  const cropped = options.mode === 'smart' ? cropToAlphaBounds(work) : work;
  const palette = extractPalette(cropped);
  const depthMap = buildDepthMap(cropped, DEPTH_SIZE);
  const cutoutDataUrl = cropped.toDataURL('image/png');
  const thumbnailDataUrl = makeThumbnail(cropped);

  return {
    cutoutDataUrl,
    thumbnailDataUrl,
    depthMap,
    depthSize: DEPTH_SIZE,
    aspect: cropped.width / Math.max(1, cropped.height),
    palette,
    usedServerCutout,
  };
}
