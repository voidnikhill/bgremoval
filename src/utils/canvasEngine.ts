import type {
  BackdropConfig,
  FrameConfig,
  RefineConfig,
  ShadowConfig,
} from '../types/studio';

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image into canvas.'));
    img.src = src;
  });
}

/**
 * Paint a soft radial stroke on the grayscale mask canvas.
 * mode === 'erase' paints black (0), 'restore' paints white (255).
 */
export function paintMaskStroke(
  maskCtx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  radius: number,
  hardness: number,
  mode: 'erase' | 'restore',
): void {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const step = Math.max(1, radius * 0.22);
  const steps = Math.max(1, Math.ceil(dist / step));
  const fillRgb = mode === 'erase' ? '0,0,0' : '255,255,255';
  const innerR = Math.max(0.01, radius * Math.max(0.05, Math.min(0.98, hardness)));

  maskCtx.save();
  maskCtx.globalCompositeOperation = 'source-over';

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;

    const grad = maskCtx.createRadialGradient(cx, cy, innerR, cx, cy, radius);
    grad.addColorStop(0, `rgba(${fillRgb}, 1)`);
    grad.addColorStop(1, `rgba(${fillRgb}, 0)`);

    maskCtx.fillStyle = grad;
    maskCtx.beginPath();
    maskCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    maskCtx.fill();
  }

  maskCtx.restore();
}

/**
 * Flood-fill Magic Wand on the original image's RGB data, updating the alpha mask canvas.
 */
export function applyMagicWand(
  origImageData: ImageData,
  maskCtx: CanvasRenderingContext2D,
  startX: number,
  startY: number,
  tolerance: number,
  mode: 'wand-erase' | 'wand-restore',
): void {
  const { width, height, data: orig } = origImageData;
  const sx = Math.max(0, Math.min(width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(height - 1, Math.round(startY)));

  const maskData = maskCtx.getImageData(0, 0, width, height);
  const mask = maskData.data;

  const seedIdx = (sy * width + sx) * 4;
  const seedR = orig[seedIdx];
  const seedG = orig[seedIdx + 1];
  const seedB = orig[seedIdx + 2];

  const tolSq = (tolerance * 2.55) * (tolerance * 2.55) * 3;
  const softTolSq = tolSq * 1.45;

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const startPos = sy * width + sx;
  visited[startPos] = 1;
  queue[tail++] = startPos;

  const targetVal = mode === 'wand-erase' ? 0 : 255;

  while (head < tail) {
    const pos = queue[head++];
    const p4 = pos * 4;
    const dr = orig[p4] - seedR;
    const dg = orig[p4 + 1] - seedG;
    const db = orig[p4 + 2] - seedB;
    const d2 = dr * dr + dg * dg + db * db;

    if (d2 <= tolSq) {
      mask[p4] = targetVal;
      mask[p4 + 1] = targetVal;
      mask[p4 + 2] = targetVal;
      mask[p4 + 3] = 255;
    } else if (d2 <= softTolSq) {
      const blend = 1 - (d2 - tolSq) / Math.max(1, softTolSq - tolSq);
      const nextVal = Math.round(mask[p4] * (1 - blend) + targetVal * blend);
      mask[p4] = nextVal;
      mask[p4 + 1] = nextVal;
      mask[p4 + 2] = nextVal;
      mask[p4 + 3] = 255;
      continue;
    } else {
      continue;
    }

    const cx = pos % width;
    const cy = (pos - cx) / width;

    if (cx > 0) {
      const nb = pos - 1;
      if (!visited[nb]) {
        visited[nb] = 1;
        queue[tail++] = nb;
      }
    }
    if (cx < width - 1) {
      const nb = pos + 1;
      if (!visited[nb]) {
        visited[nb] = 1;
        queue[tail++] = nb;
      }
    }
    if (cy > 0) {
      const nb = pos - width;
      if (!visited[nb]) {
        visited[nb] = 1;
        queue[tail++] = nb;
      }
    }
    if (cy < height - 1) {
      const nb = pos + width;
      if (!visited[nb]) {
        visited[nb] = 1;
        queue[tail++] = nb;
      }
    }
  }

  maskCtx.putImageData(maskData, 0, 0);
}

/**
 * Compute target output canvas dimensions given aspect preset
 */
export function computeFrameDimensions(
  srcW: number,
  srcH: number,
  frame: FrameConfig,
): { outW: number; outH: number; drawX: number; drawY: number; drawW: number; drawH: number } {
  let outW = srcW;
  let outH = srcH;

  if (frame.aspect !== 'original') {
    const ratioMap: Record<Exclude<FrameConfig['aspect'], 'original'>, number> = {
      '1:1': 1,
      '4:5': 4 / 5,
      '3:4': 3 / 4,
      '16:9': 16 / 9,
    };
    const targetRatio = ratioMap[frame.aspect];
    const maxEdge = Math.max(srcW, srcH);
    if (targetRatio >= 1) {
      outW = maxEdge;
      outH = Math.round(maxEdge / targetRatio);
    } else {
      outH = maxEdge;
      outW = Math.round(maxEdge * targetRatio);
    }
  }

  const padFrac = Math.max(0, Math.min(0.25, frame.paddingPct / 100));
  const availW = outW * (1 - padFrac * 2);
  const availH = outH * (1 - padFrac * 2);
  const scale = Math.min(availW / srcW, availH / srcH);
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const drawX = (outW - drawW) / 2;
  const drawY = (outH - drawH) / 2;

  return { outW, outH, drawX, drawY, drawW, drawH };
}

/**
 * Produce a cutout canvas from original RGB canvas + refined grayscale mask canvas.
 */
export function buildRefinedCutoutCanvas(
  origCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  refine: RefineConfig,
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const w = origCanvas.width;
  const h = origCanvas.height;
  const out = targetCanvas ?? document.createElement('canvas');
  if (out.width !== w || out.height !== h) {
    out.width = w;
    out.height = h;
  }

  // Process mask with optional feather blur
  const procMask = document.createElement('canvas');
  procMask.width = w;
  procMask.height = h;
  const pmCtx = procMask.getContext('2d', { willReadFrequently: true })!;
  const blurRadius = Math.max(0, refine.edgeFeather) + Math.abs(refine.edgeShift) * 0.65;
  if (blurRadius > 0.05) {
    pmCtx.filter = `blur(${blurRadius.toFixed(2)}px)`;
  }
  pmCtx.drawImage(maskCanvas, 0, 0);
  pmCtx.filter = 'none';

  const origCtx = origCanvas.getContext('2d', { willReadFrequently: true })!;
  const origImg = origCtx.getImageData(0, 0, w, h);
  const maskImg = pmCtx.getImageData(0, 0, w, h);

  const outCtx = out.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const od = origImg.data;
  const md = maskImg.data;
  const dst = outImg.data;

  // Edge shift shifts the 0.5 threshold up (choke) or down (expand)
  const shiftBias = -refine.edgeShift * 0.075;
  const contrastGain = 1 + (refine.alphaContrast / 100) * 2.2;

  for (let i = 0; i < od.length; i += 4) {
    let a = md[i] / 255;
    if (refine.edgeShift !== 0 || refine.alphaContrast > 0) {
      a = (a - 0.5 - shiftBias) * contrastGain + 0.5;
      if (a < 0) a = 0;
      else if (a > 1) a = 1;
    }

    dst[i] = od[i];
    dst[i + 1] = od[i + 1];
    dst[i + 2] = od[i + 2];
    dst[i + 3] = Math.round(a * 255);
  }

  outCtx.putImageData(outImg, 0, 0);
  return out;
}

/**
 * Composite the refined cutout onto the chosen backdrop, shadow, and frame aspect ratio.
 */
export function renderCompositeCanvas(
  cutoutCanvas: HTMLCanvasElement,
  backdrop: BackdropConfig,
  shadow: ShadowConfig,
  frame: FrameConfig,
  customBackdropImg: HTMLImageElement | null,
  targetCanvas?: HTMLCanvasElement,
): HTMLCanvasElement {
  const { outW, outH, drawX, drawY, drawW, drawH } = computeFrameDimensions(
    cutoutCanvas.width,
    cutoutCanvas.height,
    frame,
  );

  const canvas = targetCanvas ?? document.createElement('canvas');
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW;
    canvas.height = outH;
  }

  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, outW, outH);

  // 1. Backdrop fill
  if (backdrop.mode === 'solid') {
    ctx.fillStyle = backdrop.solidColor;
    ctx.fillRect(0, 0, outW, outH);
  } else if (backdrop.mode === 'gradient') {
    const rad = ((backdrop.gradientAngle - 90) * Math.PI) / 180;
    const cx = outW / 2;
    const cy = outH / 2;
    const halfDiag = Math.hypot(outW, outH) / 2;
    const x0 = cx - Math.cos(rad) * halfDiag;
    const y0 = cy - Math.sin(rad) * halfDiag;
    const x1 = cx + Math.cos(rad) * halfDiag;
    const y1 = cy + Math.sin(rad) * halfDiag;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, backdrop.gradientStops[0]);
    grad.addColorStop(1, backdrop.gradientStops[1]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
  } else if (backdrop.mode === 'image' && customBackdropImg) {
    const imgRatio = customBackdropImg.naturalWidth / Math.max(1, customBackdropImg.naturalHeight);
    const canvasRatio = outW / Math.max(1, outH);
    let sx = 0;
    let sy = 0;
    let sw = customBackdropImg.naturalWidth;
    let sh = customBackdropImg.naturalHeight;
    if (imgRatio > canvasRatio) {
      sw = customBackdropImg.naturalHeight * canvasRatio;
      sx = (customBackdropImg.naturalWidth - sw) / 2;
    } else {
      sh = customBackdropImg.naturalWidth / canvasRatio;
      sy = (customBackdropImg.naturalHeight - sh) / 2;
    }
    ctx.drawImage(customBackdropImg, sx, sy, sw, sh, 0, 0, outW, outH);
  }

  // 2. Subject + Optional Studio Drop Shadow
  ctx.save();
  if (shadow.enabled) {
    const scaleFactor = outW / 1000;
    ctx.shadowColor = `rgba(15, 23, 42, ${Math.max(0, Math.min(0.85, shadow.opacity / 100))})`;
    ctx.shadowBlur = Math.max(0, shadow.blur * scaleFactor);
    ctx.shadowOffsetX = shadow.offsetX * scaleFactor;
    ctx.shadowOffsetY = shadow.offsetY * scaleFactor;
  }
  ctx.drawImage(cutoutCanvas, drawX, drawY, drawW, drawH);
  ctx.restore();

  return canvas;
}
