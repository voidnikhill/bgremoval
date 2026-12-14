import sharp from 'sharp';
import type { Point2D, SubjectAnalysis } from './types.ts';

interface LabColor {
  L: number;
  a: number;
  b: number;
}

interface LabCluster {
  L: number;
  a: number;
  b: number;
  weight: number;
}

/** Fast sRGB [0..255] -> CIE Lab conversion for perceptual color distance */
function rgbToLab(r: number, g: number, b: number): LabColor {
  let sr = r / 255;
  let sg = g / 255;
  let sb = b / 255;

  sr = sr > 0.04045 ? Math.pow((sr + 0.055) / 1.055, 2.4) : sr / 12.92;
  sg = sg > 0.04045 ? Math.pow((sg + 0.055) / 1.055, 2.4) : sg / 12.92;
  sb = sb > 0.04045 ? Math.pow((sb + 0.055) / 1.055, 2.4) : sb / 12.92;

  const x = (sr * 0.4124564 + sg * 0.3575761 + sb * 0.1804375) / 0.95047;
  const y = sr * 0.2126729 + sg * 0.7151522 + sb * 0.072175;
  const z = (sr * 0.0193339 + sg * 0.119192 + sb * 0.9503041) / 1.08883;

  const fx = x > 0.008856 ? Math.cbrt(x) : 7.787 * x + 16 / 116;
  const fy = y > 0.008856 ? Math.cbrt(y) : 7.787 * y + 16 / 116;
  const fz = z > 0.008856 ? Math.cbrt(z) : 7.787 * z + 16 / 116;

  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

/** Closed Catmull-Rom spline subdivision for smooth curved contours */
function smoothClosedPolygon(points: Point2D[], subdivisions = 4): Point2D[] {
  const n = points.length;
  if (n < 3) return points;
  const out: Point2D[] = [];

  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];

    for (let s = 0; s < subdivisions; s++) {
      const t = s / subdivisions;
      const t2 = t * t;
      const t3 = t2 * t;

      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      out.push({ x, y });
    }
  }
  return out;
}

/** Fast scanline polygon rasterization into a binary Uint8Array (0 or 1) */
function rasterizePolygon(
  points: Point2D[],
  width: number,
  height: number,
): Uint8Array {
  const mask = new Uint8Array(width * height);
  if (points.length < 3) return mask;

  const smooth = smoothClosedPolygon(points, 3);
  const px = smooth.map((p) => (p.x / 1000) * (width - 1));
  const py = smooth.map((p) => (p.y / 1000) * (height - 1));
  const n = smooth.length;

  let minY = height - 1;
  let maxY = 0;
  for (let i = 0; i < n; i++) {
    if (py[i] < minY) minY = py[i];
    if (py[i] > maxY) maxY = py[i];
  }
  const yStart = Math.max(0, Math.floor(minY));
  const yEnd = Math.min(height - 1, Math.ceil(maxY));

  const nodes: number[] = [];
  for (let y = yStart; y <= yEnd; y++) {
    nodes.length = 0;
    const scanY = y + 0.5;
    let j = n - 1;
    for (let i = 0; i < n; i++) {
      if ((py[i] < scanY && py[j] >= scanY) || (py[j] < scanY && py[i] >= scanY)) {
        const x = px[i] + ((scanY - py[i]) / (py[j] - py[i])) * (px[j] - px[i]);
        nodes.push(x);
      }
      j = i;
    }
    nodes.sort((a, b) => a - b);
    const rowOffset = y * width;
    for (let i = 0; i < nodes.length - 1; i += 2) {
      const x0 = Math.max(0, Math.ceil(nodes[i]));
      const x1 = Math.min(width - 1, Math.floor(nodes[i + 1]));
      for (let x = x0; x <= x1; x++) {
        mask[rowOffset + x] = 1;
      }
    }
  }
  return mask;
}

/** 2-pass Chamfer unsigned distance transform from zero pixels */
function distanceTransform(binary: Uint8Array, width: number, height: number, targetVal: number): Float32Array {
  const INF = 1e6;
  const dist = new Float32Array(width * height);
  for (let i = 0; i < binary.length; i++) {
    dist[i] = binary[i] === targetVal ? 0 : INF;
  }

  // Forward pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      let d = dist[idx];
      if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[idx - 1] + 1);
      if (y > 0) {
        const up = idx - width;
        d = Math.min(d, dist[up] + 1);
        if (x > 0) d = Math.min(d, dist[up - 1] + 1.4142);
        if (x < width - 1) d = Math.min(d, dist[up + 1] + 1.4142);
      }
      dist[idx] = d;
    }
  }

  // Backward pass
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = width - 1; x >= 0; x--) {
      const idx = row + x;
      let d = dist[idx];
      if (x < width - 1) d = Math.min(d, dist[idx + 1] + 1);
      if (y < height - 1) {
        const dn = idx + width;
        d = Math.min(d, dist[dn] + 1);
        if (x > 0) d = Math.min(d, dist[dn - 1] + 1.4142);
        if (x < width - 1) d = Math.min(d, dist[dn + 1] + 1.4142);
      }
      dist[idx] = d;
    }
  }
  return dist;
}

/** Signed distance field: positive inside subject mask, negative outside */
function computeSignedDistance(mask: Uint8Array, width: number, height: number): Float32Array {
  const distToBg = distanceTransform(mask, width, height, 0);
  const distToFg = distanceTransform(mask, width, height, 1);
  const sdf = new Float32Array(width * height);
  for (let i = 0; i < sdf.length; i++) {
    sdf[i] = mask[i] === 1 ? distToBg[i] : -distToFg[i];
  }
  return sdf;
}

/** Deterministic K-means clustering in CIE Lab space */
function clusterLabSamples(samples: LabColor[], k: number): LabCluster[] {
  if (samples.length === 0) return [];
  const actualK = Math.min(k, samples.length);
  const centroids: LabColor[] = [];

  // Evenly spread initial centroids
  const step = Math.max(1, Math.floor(samples.length / actualK));
  for (let i = 0; i < actualK; i++) {
    const s = samples[Math.min(samples.length - 1, i * step)];
    centroids.push({ L: s.L, a: s.a, b: s.b });
  }

  const assignments = new Int32Array(samples.length);
  const sumL = new Float64Array(actualK);
  const sumA = new Float64Array(actualK);
  const sumB = new Float64Array(actualK);
  const counts = new Int32Array(actualK);

  for (let iter = 0; iter < 8; iter++) {
    sumL.fill(0);
    sumA.fill(0);
    sumB.fill(0);
    counts.fill(0);

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      let bestC = 0;
      let bestDist = Infinity;
      for (let c = 0; c < actualK; c++) {
        const dL = s.L - centroids[c].L;
        const da = s.a - centroids[c].a;
        const db = s.b - centroids[c].b;
        const dist = dL * dL + da * da + db * db;
        if (dist < bestDist) {
          bestDist = dist;
          bestC = c;
        }
      }
      assignments[i] = bestC;
      sumL[bestC] += s.L;
      sumA[bestC] += s.a;
      sumB[bestC] += s.b;
      counts[bestC]++;
    }

    for (let c = 0; c < actualK; c++) {
      if (counts[c] > 0) {
        centroids[c].L = sumL[c] / counts[c];
        centroids[c].a = sumA[c] / counts[c];
        centroids[c].b = sumB[c] / counts[c];
      }
    }
  }

  const clusters: LabCluster[] = [];
  for (let c = 0; c < actualK; c++) {
    if (counts[c] > 0) {
      clusters.push({
        L: centroids[c].L,
        a: centroids[c].a,
        b: centroids[c].b,
        weight: counts[c] / samples.length,
      });
    }
  }
  return clusters;
}

function minLabDistSq(L: number, a: number, b: number, clusters: LabCluster[]): number {
  let best = Infinity;
  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    const dL = L - c.L;
    const da = a - c.a;
    const db = b - c.b;
    const d2 = dL * dL + da * da + db * db;
    if (d2 < best) best = d2;
  }
  return best;
}

/** O(N) Box filter using 2D integral image */
function boxFilter(src: Float32Array, width: number, height: number, r: number): Float32Array {
  const out = new Float32Array(width * height);
  const stride = width + 1;
  const integral = new Float64Array((width + 1) * (height + 1));

  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const srcRow = y * width;
    const intRow = (y + 1) * stride;
    const prevRow = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += src[srcRow + x];
      integral[intRow + x + 1] = integral[prevRow + x + 1] + rowSum;
    }
  }

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(height - 1, y + r);
    const r0 = y0 * stride;
    const r1 = (y1 + 1) * stride;
    const outRow = y * width;

    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[r1 + x1 + 1] -
        integral[r0 + x1 + 1] -
        integral[r1 + x0] +
        integral[r0 + x0];
      out[outRow + x] = sum / area;
    }
  }
  return out;
}

/**
 * He et al. Guided Image Filter (O(N)) using grayscale luminance guidance
 * Snaps soft upsampled alpha probabilities onto exact full-resolution RGB edges.
 */
function guidedFilter(
  guide: Float32Array,
  input: Float32Array,
  width: number,
  height: number,
  radius: number,
  eps: number,
): Float32Array {
  const n = width * height;
  const meanI = boxFilter(guide, width, height, radius);
  const meanP = boxFilter(input, width, height, radius);

  const II = new Float32Array(n);
  const IP = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    II[i] = guide[i] * guide[i];
    IP[i] = guide[i] * input[i];
  }

  const corrI = boxFilter(II, width, height, radius);
  const corrIP = boxFilter(IP, width, height, radius);

  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varI = corrI[i] - meanI[i] * meanI[i];
    const covIP = corrIP[i] - meanI[i] * meanP[i];
    const ai = covIP / (varI + eps);
    a[i] = ai;
    b[i] = meanP[i] - ai * meanI[i];
  }

  const meanA = boxFilter(a, width, height, radius);
  const meanB = boxFilter(b, width, height, radius);

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = meanA[i] * guide[i] + meanB[i];
    out[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return out;
}

/** Joint bilateral relaxation pass on the working grid guided by CIE Lab colors */
function jointBilateralPass(
  prob: Float32Array,
  labL: Float32Array,
  labA: Float32Array,
  labB: Float32Array,
  width: number,
  height: number,
  radius: number,
  sigmaColorSq: number,
): Float32Array {
  const out = new Float32Array(width * height);
  const invTwoSigmaC = -1 / (2 * sigmaColorSq);
  const invTwoSigmaS = -1 / (2 * radius * radius);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      const cL = labL[idx];
      const cA = labA[idx];
      const cB = labB[idx];
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);

      let wSum = 0;
      let pSum = 0;
      for (let ny = y0; ny <= y1; ny++) {
        const dy = ny - y;
        const nRow = ny * width;
        for (let nx = x0; nx <= x1; nx++) {
          const dx = nx - x;
          const nIdx = nRow + nx;
          const dL = labL[nIdx] - cL;
          const dA = labA[nIdx] - cA;
          const dB = labB[nIdx] - cB;
          const colorDistSq = dL * dL + dA * dA + dB * dB;
          const w = Math.exp(colorDistSq * invTwoSigmaC + (dx * dx + dy * dy) * invTwoSigmaS);
          wSum += w;
          pSum += w * prob[nIdx];
        }
      }
      out[idx] = wSum > 0 ? pSum / wSum : prob[idx];
    }
  }
  return out;
}

/** Bilinear upsample Float32Array matte from (srcW, srcH) to (dstW, dstH) */
function upsampleBilinear(
  src: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Float32Array {
  if (srcW === dstW && srcH === dstH) return new Float32Array(src);
  const dst = new Float32Array(dstW * dstH);
  const scaleX = (srcW - 1) / Math.max(1, dstW - 1);
  const scaleY = (srcH - 1) / Math.max(1, dstH - 1);

  for (let y = 0; y < dstH; y++) {
    const sy = y * scaleY;
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcH - 1, y0 + 1);
    const fy = sy - y0;
    const row0 = y0 * srcW;
    const row1 = y1 * srcW;
    const dstRow = y * dstW;

    for (let x = 0; x < dstW; x++) {
      const sx = x * scaleX;
      const x0 = Math.floor(sx);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const fx = sx - x0;

      const v00 = src[row0 + x0];
      const v10 = src[row0 + x1];
      const v01 = src[row1 + x0];
      const v11 = src[row1 + x1];

      const top = v00 + (v10 - v00) * fx;
      const bot = v01 + (v11 - v01) * fx;
      dst[dstRow + x] = top + (bot - top) * fy;
    }
  }
  return dst;
}

/** Remove tiny disconnected foreground islands outside the core subject */
function removeTinyComponents(
  prob: Float32Array,
  coreMask: Uint8Array,
  width: number,
  height: number,
): void {
  const n = width * height;
  const visited = new Uint8Array(n);
  const queue = new Int32Array(n);
  const minKeepSize = Math.max(24, Math.floor(n * 0.0025));

  for (let i = 0; i < n; i++) {
    if (visited[i] || prob[i] < 0.45) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = i;
    visited[i] = 1;
    let overlapsCore = coreMask[i] === 1;

    while (head < tail) {
      const curr = queue[head++];
      const cx = curr % width;
      const cy = (curr - cx) / width;

      const neighbors = [
        cx > 0 ? curr - 1 : -1,
        cx < width - 1 ? curr + 1 : -1,
        cy > 0 ? curr - width : -1,
        cy < height - 1 ? curr + width : -1,
      ];

      for (let k = 0; k < 4; k++) {
        const nb = neighbors[k];
        if (nb >= 0 && !visited[nb] && prob[nb] >= 0.45) {
          visited[nb] = 1;
          if (coreMask[nb] === 1) overlapsCore = true;
          queue[tail++] = nb;
        }
      }
    }

    if (!overlapsCore && tail < minKeepSize) {
      for (let k = 0; k < tail; k++) {
        prob[queue[k]] = 0;
      }
    }
  }
}

export interface CutoutResult {
  cutoutPngBuffer: Buffer;
  maskPngBuffer: Buffer;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
}

export async function runGuidedAlphaMatting(
  imageBuffer: Buffer,
  analysis: SubjectAnalysis,
): Promise<CutoutResult> {
  // Normalize orientation & get original dimensions
  const baseSharp = sharp(imageBuffer).rotate();
  const meta = await baseSharp.metadata();
  const originalWidth = meta.width ?? 1024;
  const originalHeight = meta.height ?? 1024;

  // Full output resolution capped at 1600px max edge for crisp studio quality + fast transport
  const maxOutDim = 1600;
  const outScale = Math.min(1, maxOutDim / Math.max(originalWidth, originalHeight));
  const outW = Math.max(32, Math.round(originalWidth * outScale));
  const outH = Math.max(32, Math.round(originalHeight * outScale));

  // Working segmentation grid capped at 440px max edge for fast iterative color/bilateral refinement
  const maxWorkDim = 440;
  const workScale = Math.min(1, maxWorkDim / Math.max(outW, outH));
  const workW = Math.max(32, Math.round(outW * workScale));
  const workH = Math.max(32, Math.round(outH * workScale));

  const [fullRaw, workRaw] = await Promise.all([
    baseSharp
      .clone()
      .resize(outW, outH, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer(),
    baseSharp
      .clone()
      .resize(workW, workH, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer(),
  ]);

  // 1. Build initial geometric prior mask from Gemini's outerContour & innerHoles
  let contourPts = analysis.outerContour;
  if (contourPts.length < 4) {
    const [ymin, xmin, ymax, xmax] = analysis.boundingBox;
    contourPts = [
      { x: xmin, y: ymin },
      { x: xmax, y: ymin },
      { x: xmax, y: ymax },
      { x: xmin, y: ymax },
    ];
  }

  const polyMask = rasterizePolygon(contourPts, workW, workH);
  const holeMask = new Uint8Array(workW * workH);

  for (const hole of analysis.innerHoles) {
    const hMask = rasterizePolygon(hole, workW, workH);
    for (let i = 0; i < hMask.length; i++) {
      if (hMask[i] === 1) {
        polyMask[i] = 0;
        holeMask[i] = 1;
      }
    }
  }

  const sdf = computeSignedDistance(polyMask, workW, workH);
  const diag = Math.hypot(workW, workH);

  // Band width adapts to edge complexity
  let bandOuter = diag * 0.055;
  let bandInner = diag * 0.042;
  let colorWeight = 0.64;
  let guidedRadius = 5;

  if (analysis.edgeComplexity === 'fine-detail') {
    bandOuter = diag * 0.09;
    bandInner = diag * 0.075;
    colorWeight = 0.74;
    guidedRadius = 8;
  } else if (analysis.edgeComplexity === 'soft') {
    bandOuter = diag * 0.07;
    bandInner = diag * 0.055;
    colorWeight = 0.68;
    guidedRadius = 7;
  }

  // 2. Convert working image to CIE Lab
  const workN = workW * workH;
  const labL = new Float32Array(workN);
  const labA = new Float32Array(workN);
  const labB = new Float32Array(workN);

  for (let i = 0; i < workN; i++) {
    const p3 = i * 3;
    const lab = rgbToLab(workRaw[p3], workRaw[p3 + 1], workRaw[p3 + 2]);
    labL[i] = lab.L;
    labA[i] = lab.a;
    labB[i] = lab.b;
  }

  // 3. Collect Foreground & Background Lab color samples from Gemini seeds + interior/exterior regions
  const fgSamples: LabColor[] = [];
  const bgSamples: LabColor[] = [];

  const samplePatch = (pt: Point2D, target: LabColor[], radius = 3) => {
    const cx = Math.max(0, Math.min(workW - 1, Math.round((pt.x / 1000) * (workW - 1))));
    const cy = Math.max(0, Math.min(workH - 1, Math.round((pt.y / 1000) * (workH - 1))));
    for (let dy = -radius; dy <= radius; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= workH) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= workW) continue;
        const idx = y * workW + x;
        target.push({ L: labL[idx], a: labA[idx], b: labB[idx] });
      }
    }
  };

  for (const seed of analysis.foregroundSeeds) {
    samplePatch(seed, fgSamples, 3);
  }
  for (const seed of analysis.backgroundSeeds) {
    samplePatch(seed, bgSamples, 4);
  }

  // Add interior & exterior grid samples (stride 3)
  for (let y = 0; y < workH; y += 3) {
    const row = y * workW;
    for (let x = 0; x < workW; x += 3) {
      const idx = row + x;
      const d = sdf[idx];
      if (d > bandInner * 0.65 && holeMask[idx] === 0) {
        fgSamples.push({ L: labL[idx], a: labA[idx], b: labB[idx] });
      } else if (d < -bandOuter * 0.45 || holeMask[idx] === 1) {
        bgSamples.push({ L: labL[idx], a: labA[idx], b: labB[idx] });
      }
    }
  }

  // Always include image border pixels that are outside the subject polygon
  for (let x = 0; x < workW; x += 4) {
    const topIdx = x;
    const botIdx = (workH - 1) * workW + x;
    if (sdf[topIdx] < -4) bgSamples.push({ L: labL[topIdx], a: labA[topIdx], b: labB[topIdx] });
    if (sdf[botIdx] < -4) bgSamples.push({ L: labL[botIdx], a: labA[botIdx], b: labB[botIdx] });
  }
  for (let y = 0; y < workH; y += 4) {
    const leftIdx = y * workW;
    const rightIdx = y * workW + (workW - 1);
    if (sdf[leftIdx] < -4) bgSamples.push({ L: labL[leftIdx], a: labA[leftIdx], b: labB[leftIdx] });
    if (sdf[rightIdx] < -4) bgSamples.push({ L: labL[rightIdx], a: labA[rightIdx], b: labB[rightIdx] });
  }

  const fgClusters = clusterLabSamples(fgSamples, 9);
  const bgClusters = clusterLabSamples(bgSamples, 11);

  // 4. Build local spatial color reference grid (16x16 cells) for local BG/FG contrast
  const gridCols = 16;
  const gridRows = 16;
  const cellFgL = new Float32Array(gridCols * gridRows);
  const cellFgA = new Float32Array(gridCols * gridRows);
  const cellFgB = new Float32Array(gridCols * gridRows);
  const cellFgCount = new Int32Array(gridCols * gridRows);

  const cellBgL = new Float32Array(gridCols * gridRows);
  const cellBgA = new Float32Array(gridCols * gridRows);
  const cellBgB = new Float32Array(gridCols * gridRows);
  const cellBgCount = new Int32Array(gridCols * gridRows);

  for (let y = 0; y < workH; y++) {
    const gy = Math.min(gridRows - 1, Math.floor((y / workH) * gridRows));
    const row = y * workW;
    for (let x = 0; x < workW; x++) {
      const gx = Math.min(gridCols - 1, Math.floor((x / workW) * gridCols));
      const cIdx = gy * gridCols + gx;
      const idx = row + x;
      const d = sdf[idx];
      if (d > bandInner * 0.55 && holeMask[idx] === 0) {
        cellFgL[cIdx] += labL[idx];
        cellFgA[cIdx] += labA[idx];
        cellFgB[cIdx] += labB[idx];
        cellFgCount[cIdx]++;
      } else if (d < -bandOuter * 0.4 || holeMask[idx] === 1) {
        cellBgL[cIdx] += labL[idx];
        cellBgA[cIdx] += labA[idx];
        cellBgB[cIdx] += labB[idx];
        cellBgCount[cIdx]++;
      }
    }
  }

  for (let i = 0; i < gridCols * gridRows; i++) {
    if (cellFgCount[i] > 0) {
      cellFgL[i] /= cellFgCount[i];
      cellFgA[i] /= cellFgCount[i];
      cellFgB[i] /= cellFgCount[i];
    }
    if (cellBgCount[i] > 0) {
      cellBgL[i] /= cellBgCount[i];
      cellBgA[i] /= cellBgCount[i];
      cellBgB[i] /= cellBgCount[i];
    }
  }

  // 5. Compute initial foreground probability matte on the working grid
  let prob: Float32Array = new Float32Array(workN);
  const sigmaSdf = Math.max(4, (bandInner + bandOuter) * 0.28);

  for (let y = 0; y < workH; y++) {
    const gy = Math.min(gridRows - 1, Math.floor((y / workH) * gridRows));
    const row = y * workW;
    for (let x = 0; x < workW; x++) {
      const idx = row + x;
      const d = sdf[idx];

      if (holeMask[idx] === 1 && d < -bandOuter * 0.3) {
        prob[idx] = 0;
        continue;
      }

      if (d > bandInner && holeMask[idx] === 0) {
        prob[idx] = 1.0;
        continue;
      }

      if (d < -bandOuter) {
        prob[idx] = 0.0;
        continue;
      }

      // Trimap transition band: blend global + local CIE Lab color likelihood with smooth SDF prior
      const L = labL[idx];
      const a = labA[idx];
      const b = labB[idx];

      let dFgSq = minLabDistSq(L, a, b, fgClusters);
      let dBgSq = minLabDistSq(L, a, b, bgClusters);

      // Incorporate local 3x3 neighborhood cell color reference if available
      const gx = Math.min(gridCols - 1, Math.floor((x / workW) * gridCols));
      let bestLocalFg = Infinity;
      let bestLocalBg = Infinity;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= gridRows) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = gx + dx;
          if (nx < 0 || nx >= gridCols) continue;
          const cIdx = ny * gridCols + nx;
          if (cellFgCount[cIdx] >= 6) {
            const dl = L - cellFgL[cIdx];
            const da = a - cellFgA[cIdx];
            const db = b - cellFgB[cIdx];
            const dist = dl * dl + da * da + db * db;
            if (dist < bestLocalFg) bestLocalFg = dist;
          }
          if (cellBgCount[cIdx] >= 6) {
            const dl = L - cellBgL[cIdx];
            const da = a - cellBgA[cIdx];
            const db = b - cellBgB[cIdx];
            const dist = dl * dl + da * da + db * db;
            if (dist < bestLocalBg) bestLocalBg = dist;
          }
        }
      }

      if (bestLocalFg < Infinity) {
        dFgSq = Math.min(dFgSq, bestLocalFg * 0.85 + dFgSq * 0.15);
      }
      if (bestLocalBg < Infinity) {
        dBgSq = Math.min(dBgSq, bestLocalBg * 0.85 + dBgSq * 0.15);
      }

      const dFg = Math.sqrt(dFgSq);
      const dBg = Math.sqrt(dBgSq);
      const pColor = dBg / (dFg + dBg + 1e-4);
      const pSpatial = 1 / (1 + Math.exp(-d / sigmaSdf));

      // Emphasize color discrimination near the contour, spatial prior near outer/inner clamp
      const bandT = Math.max(0, Math.min(1, 1 - Math.abs(d) / Math.max(bandInner, bandOuter)));
      const wColor = colorWeight * (0.45 + 0.55 * bandT);
      let p = wColor * pColor + (1 - wColor) * pSpatial;

      // Sharpen clear color separation
      if (dBg < dFg * 0.42 && d < bandInner * 0.45) {
        p *= 0.25;
      } else if (dFg < dBg * 0.42 && d > -bandOuter * 0.45) {
        p = 1 - (1 - p) * 0.25;
      }

      prob[idx] = p < 0 ? 0 : p > 1 ? 1 : p;
    }
  }

  // 6. Iterative edge-aware bilateral relaxation (3 passes) to snap probabilities cleanly to RGB edges
  for (let pass = 0; pass < 3; pass++) {
    prob = jointBilateralPass(prob, labL, labA, labB, workW, workH, 3, pass === 0 ? 180 : 120);
    // Re-anchor definite interior & exterior
    for (let i = 0; i < workN; i++) {
      if (sdf[i] > bandInner * 1.15 && holeMask[i] === 0) prob[i] = 1;
      else if (sdf[i] < -bandOuter * 1.15) prob[i] = 0;
    }
  }

  // Clean tiny isolated dust specks
  removeTinyComponents(prob, polyMask, workW, workH);

  // 7. Upsample matte to full output resolution and run Full-Res Guided Filter
  const upProb = upsampleBilinear(prob, workW, workH, outW, outH);
  const outN = outW * outH;
  const guideLuma = new Float32Array(outN);
  for (let i = 0; i < outN; i++) {
    const p3 = i * 3;
    guideLuma[i] = (0.299 * fullRaw[p3] + 0.587 * fullRaw[p3 + 1] + 0.114 * fullRaw[p3 + 2]) / 255;
  }

  const refinedAlpha = guidedFilter(guideLuma, upProb, outW, outH, guidedRadius, 0.0018);

  // 8. Smoothstep alpha contrast + Foreground Color Decontamination (Edge Defringing)
  const alphaBytes = new Uint8Array(outN);
  for (let i = 0; i < outN; i++) {
    let a = refinedAlpha[i];
    // Clean near-zero background haze and near-one foreground opacity
    if (a <= 0.08) {
      a = 0;
    } else if (a >= 0.92) {
      a = 1;
    } else {
      const t = (a - 0.08) / 0.84;
      a = t * t * (3 - 2 * t);
    }
    alphaBytes[i] = Math.round(a * 255);
  }

  // Assemble RGBA buffer with edge color decontamination
  const rgba = Buffer.allocUnsafe(outN * 4);
  for (let y = 0; y < outH; y++) {
    const row = y * outW;
    for (let x = 0; x < outW; x++) {
      const idx = row + x;
      const p3 = idx * 3;
      const p4 = idx * 4;
      const aByte = alphaBytes[idx];

      let r = fullRaw[p3];
      let g = fullRaw[p3 + 1];
      let b = fullRaw[p3 + 2];

      // Defringe semi-transparent boundary pixels toward nearby opaque foreground pixels
      if (aByte > 8 && aByte < 245) {
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let count = 0;
        const y0 = Math.max(0, y - 3);
        const y1 = Math.min(outH - 1, y + 3);
        const x0 = Math.max(0, x - 3);
        const x1 = Math.min(outW - 1, x + 3);

        for (let ny = y0; ny <= y1; ny++) {
          const nRow = ny * outW;
          for (let nx = x0; nx <= x1; nx++) {
            const nIdx = nRow + nx;
            if (alphaBytes[nIdx] >= 242) {
              const np3 = nIdx * 3;
              sumR += fullRaw[np3];
              sumG += fullRaw[np3 + 1];
              sumB += fullRaw[np3 + 2];
              count++;
            }
          }
        }

        if (count > 0) {
          const blend = (1 - aByte / 255) * 0.72;
          r = Math.round(r * (1 - blend) + (sumR / count) * blend);
          g = Math.round(g * (1 - blend) + (sumG / count) * blend);
          b = Math.round(b * (1 - blend) + (sumB / count) * blend);
        }
      }

      rgba[p4] = r;
      rgba[p4 + 1] = g;
      rgba[p4 + 2] = b;
      rgba[p4 + 3] = aByte;
    }
  }

  // Encode true transparent RGBA PNG + grayscale alpha mask PNG in parallel
  const [cutoutPngBuffer, maskPngBuffer] = await Promise.all([
    sharp(rgba, { raw: { width: outW, height: outH, channels: 4 } })
      .png({ compressionLevel: 6 })
      .toBuffer(),
    sharp(Buffer.from(alphaBytes), { raw: { width: outW, height: outH, channels: 1 } })
      .png({ compressionLevel: 6 })
      .toBuffer(),
  ]);

  return {
    cutoutPngBuffer,
    maskPngBuffer,
    originalWidth,
    originalHeight,
    outputWidth: outW,
    outputHeight: outH,
  };
}
