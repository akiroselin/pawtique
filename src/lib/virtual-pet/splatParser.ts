/**
 * Lightweight, zero-dependency 3D Gaussian Splatting parser for `.splat` and `.ply` files
 * (fully compatible with VAST-AI-Research/TripoSplat exports).
 */

export interface ParsedGaussianSplat {
  count: number;
  /** Centered & normalized xyz positions (length = count * 3) */
  positions: Float32Array;
  /** Linear RGB [0..1] (length = count * 3) */
  colors: Float32Array;
  /** Opacity [0..1] (length = count) */
  opacities: Float32Array;
  /** Normalized scalar splat radius for fast WebGL2 point-ellipsoid rendering (length = count) */
  sizes: Float32Array;
}

const SH_C0 = 0.28209479177387814;

function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Center the Gaussian cloud at origin and normalize its 92nd-percentile radius to ~1.05 units
 * so any TripoSplat / TRELLIS export frames nicely inside the petting stage.
 */
function normalizeCloud(
  positions: Float32Array,
  sizes: Float32Array,
  count: number,
  flipY: boolean,
) {
  if (count === 0) return;

  // Compute robust centroid (mean of inner points)
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (let i = 0; i < count; i++) {
    cx += positions[i * 3];
    cy += positions[i * 3 + 1];
    cz += positions[i * 3 + 2];
  }
  cx /= count;
  cy /= count;
  cz /= count;

  // Sample up to 4096 points to estimate 94th-percentile radius (resistant to outlier floaters)
  const sampleStep = Math.max(1, Math.floor(count / 4096));
  const dists: number[] = [];
  for (let i = 0; i < count; i += sampleStep) {
    const dx = positions[i * 3] - cx;
    const dy = positions[i * 3 + 1] - cy;
    const dz = positions[i * 3 + 2] - cz;
    dists.push(Math.hypot(dx, dy, dz));
  }
  dists.sort((a, b) => a - b);
  const p94 = dists[Math.min(dists.length - 1, Math.floor(dists.length * 0.94))] || 1;
  const invScale = 1.08 / Math.max(0.001, p94);

  const ySign = flipY ? -1 : 1;
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (positions[i * 3] - cx) * invScale;
    positions[i * 3 + 1] = (positions[i * 3 + 1] - cy) * invScale * ySign;
    positions[i * 3 + 2] = (positions[i * 3 + 2] - cz) * invScale * ySign;
    sizes[i] = Math.max(0.003, Math.min(0.16, sizes[i] * invScale));
  }
}

/**
 * Parse antimatter15 `.splat` binary format:
 * 32 bytes per Gaussian:
 *   0..11  : float32[3] position (x, y, z)
 *   12..23 : float32[3] scale (sx, sy, sz)
 *   24..27 : uint8[4]   RGBA color
 *   28..31 : uint8[4]   rotation quaternion
 */
export function parseSplatBuffer(buffer: ArrayBuffer, flipY = true): ParsedGaussianSplat {
  const rowBytes = 32;
  const count = Math.floor(buffer.byteLength / rowBytes);
  if (count <= 0) {
    throw new Error('无效的 .splat 文件（数据为空）');
  }

  const f32 = new Float32Array(buffer);
  const u8 = new Uint8Array(buffer);

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const opacities = new Float32Array(count);
  const sizes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const fBase = i * 8;
    const bBase = i * 32;

    positions[i * 3] = f32[fBase];
    positions[i * 3 + 1] = f32[fBase + 1];
    positions[i * 3 + 2] = f32[fBase + 2];

    const sx = Math.abs(f32[fBase + 3]);
    const sy = Math.abs(f32[fBase + 4]);
    const sz = Math.abs(f32[fBase + 5]);
    sizes[i] = Math.cbrt(Math.max(1e-9, sx * sy * sz)) * 2.4;

    colors[i * 3] = u8[bBase + 24] / 255;
    colors[i * 3 + 1] = u8[bBase + 25] / 255;
    colors[i * 3 + 2] = u8[bBase + 26] / 255;
    opacities[i] = u8[bBase + 27] / 255;
  }

  normalizeCloud(positions, sizes, count, flipY);
  return { count, positions, colors, opacities, sizes };
}

interface PlyProp {
  name: string;
  type: string;
  offset: number;
  size: number;
}

function plyTypeSize(t: string): number {
  switch (t) {
    case 'char':
    case 'uchar':
    case 'int8':
    case 'uint8':
      return 1;
    case 'short':
    case 'ushort':
    case 'int16':
    case 'uint16':
      return 2;
    case 'int':
    case 'uint':
    case 'int32':
    case 'uint32':
    case 'float':
    case 'float32':
      return 4;
    case 'double':
    case 'float64':
      return 8;
    default:
      return 4;
  }
}

function readPlyProp(view: DataView, byteOffset: number, type: string): number {
  switch (type) {
    case 'float':
    case 'float32':
      return view.getFloat32(byteOffset, true);
    case 'double':
    case 'float64':
      return view.getFloat64(byteOffset, true);
    case 'uchar':
    case 'uint8':
      return view.getUint8(byteOffset);
    case 'char':
    case 'int8':
      return view.getInt8(byteOffset);
    case 'ushort':
    case 'uint16':
      return view.getUint16(byteOffset, true);
    case 'short':
    case 'int16':
      return view.getInt16(byteOffset, true);
    case 'int':
    case 'int32':
      return view.getInt32(byteOffset, true);
    case 'uint':
    case 'uint32':
      return view.getUint32(byteOffset, true);
    default:
      return view.getFloat32(byteOffset, true);
  }
}

/**
 * Parse standard 3DGS binary_little_endian `.ply` exported by VAST-AI-Research/TripoSplat.
 */
export function parsePlyBuffer(buffer: ArrayBuffer, flipY = true): ParsedGaussianSplat {
  const bytes = new Uint8Array(buffer);
  // Find "end_header\n" within first 16 KB
  const headerSlice = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(bytes.length, 16384)));
  const endMarker = 'end_header';
  const markerIdx = headerSlice.indexOf(endMarker);
  if (markerIdx === -1) {
    throw new Error('无效的 .ply 文件（缺少 end_header）');
  }

  let bodyStart = markerIdx + endMarker.length;
  if (bytes[bodyStart] === 13) bodyStart += 1; // \r
  if (bytes[bodyStart] === 10) bodyStart += 1; // \n

  const headerLines = headerSlice.slice(0, markerIdx).split(/\r?\n/);
  let isBinaryLE = false;
  let vertexCount = 0;
  let inVertexElement = false;
  const props: PlyProp[] = [];
  let rowStride = 0;

  for (const rawLine of headerLines) {
    const line = rawLine.trim();
    if (line.startsWith('format ')) {
      if (line.includes('binary_little_endian')) isBinaryLE = true;
    } else if (line.startsWith('element ')) {
      const parts = line.split(/\s+/);
      if (parts[1] === 'vertex') {
        vertexCount = parseInt(parts[2] || '0', 10);
        inVertexElement = true;
      } else {
        inVertexElement = false;
      }
    } else if (line.startsWith('property ') && inVertexElement) {
      const parts = line.split(/\s+/);
      if (parts[1] === 'list') continue;
      const type = parts[1];
      const name = parts[2];
      const size = plyTypeSize(type);
      props.push({ name, type, offset: rowStride, size });
      rowStride += size;
    }
  }

  if (!isBinaryLE) {
    throw new Error('当前仅支持标准 binary_little_endian 格式的 3DGS .ply 文件（TripoSplat 默认输出格式）');
  }
  if (vertexCount <= 0 || rowStride <= 0) {
    throw new Error('无效的 .ply 顶点数据');
  }

  const propMap = new Map<string, PlyProp>();
  for (const p of props) propMap.set(p.name, p);

  const px = propMap.get('x');
  const py = propMap.get('y');
  const pz = propMap.get('z');
  if (!px || !py || !pz) {
    throw new Error('.ply 文件缺少 x/y/z 坐标属性');
  }

  const fdc0 = propMap.get('f_dc_0');
  const fdc1 = propMap.get('f_dc_1');
  const fdc2 = propMap.get('f_dc_2');
  const pRed = propMap.get('red');
  const pGreen = propMap.get('green');
  const pBlue = propMap.get('blue');
  const pOpacity = propMap.get('opacity');
  const pS0 = propMap.get('scale_0');
  const pS1 = propMap.get('scale_1');
  const pS2 = propMap.get('scale_2');

  const maxRows = Math.min(vertexCount, Math.floor((buffer.byteLength - bodyStart) / rowStride));
  const view = new DataView(buffer, bodyStart, maxRows * rowStride);

  const positions = new Float32Array(maxRows * 3);
  const colors = new Float32Array(maxRows * 3);
  const opacities = new Float32Array(maxRows);
  const sizes = new Float32Array(maxRows);

  for (let i = 0; i < maxRows; i++) {
    const base = i * rowStride;
    positions[i * 3] = readPlyProp(view, base + px.offset, px.type);
    positions[i * 3 + 1] = readPlyProp(view, base + py.offset, py.type);
    positions[i * 3 + 2] = readPlyProp(view, base + pz.offset, pz.type);

    if (fdc0 && fdc1 && fdc2) {
      colors[i * 3] = clamp01(0.5 + SH_C0 * readPlyProp(view, base + fdc0.offset, fdc0.type));
      colors[i * 3 + 1] = clamp01(0.5 + SH_C0 * readPlyProp(view, base + fdc1.offset, fdc1.type));
      colors[i * 3 + 2] = clamp01(0.5 + SH_C0 * readPlyProp(view, base + fdc2.offset, fdc2.type));
    } else if (pRed && pGreen && pBlue) {
      const r = readPlyProp(view, base + pRed.offset, pRed.type);
      const g = readPlyProp(view, base + pGreen.offset, pGreen.type);
      const b = readPlyProp(view, base + pBlue.offset, pBlue.type);
      const denom = r > 1 || g > 1 || b > 1 ? 255 : 1;
      colors[i * 3] = clamp01(r / denom);
      colors[i * 3 + 1] = clamp01(g / denom);
      colors[i * 3 + 2] = clamp01(b / denom);
    } else {
      colors[i * 3] = 0.85;
      colors[i * 3 + 1] = 0.78;
      colors[i * 3 + 2] = 0.7;
    }

    if (pOpacity) {
      const rawOp = readPlyProp(view, base + pOpacity.offset, pOpacity.type);
      opacities[i] = clamp01(sigmoid(rawOp));
    } else {
      opacities[i] = 0.92;
    }

    if (pS0 && pS1 && pS2) {
      const s0 = Math.exp(Math.max(-10, Math.min(3, readPlyProp(view, base + pS0.offset, pS0.type))));
      const s1 = Math.exp(Math.max(-10, Math.min(3, readPlyProp(view, base + pS1.offset, pS1.type))));
      const s2 = Math.exp(Math.max(-10, Math.min(3, readPlyProp(view, base + pS2.offset, pS2.type))));
      sizes[i] = Math.cbrt(Math.max(1e-9, s0 * s1 * s2)) * 2.5;
    } else {
      sizes[i] = 0.016;
    }
  }

  normalizeCloud(positions, sizes, maxRows, flipY);
  return { count: maxRows, positions, colors, opacities, sizes };
}

export function parseGaussianFile(
  buffer: ArrayBuffer,
  fileName: string,
  flipY = true,
): ParsedGaussianSplat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.ply')) {
    return parsePlyBuffer(buffer, flipY);
  }
  if (lower.endsWith('.splat')) {
    return parseSplatBuffer(buffer, flipY);
  }
  // Auto-detect by magic header "ply"
  const head = new TextDecoder('ascii').decode(new Uint8Array(buffer, 0, Math.min(8, buffer.byteLength)));
  if (head.startsWith('ply')) {
    return parsePlyBuffer(buffer, flipY);
  }
  return parseSplatBuffer(buffer, flipY);
}
