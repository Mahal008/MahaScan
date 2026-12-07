import { CornerQuad, ImageAdjustments, ScanFilterType } from '../types';

export const SCAN_FILTER_LIST: {
  id: ScanFilterType;
  label: string;
  description: string;
}[] = [
  { id: 'original', label: 'Original', description: 'Unmodified camera capture' },
  { id: 'original-color', label: 'Original Color', description: 'Balanced natural colors' },
  { id: 'auto-enhance', label: 'Auto Enhance', description: 'Automatic contrast & clarity' },
  { id: 'magic-color', label: 'Magic Color', description: 'Crisp ink on bright white paper' },
  { id: 'bw', label: 'Black & White', description: 'Adaptive binary document scan' },
  { id: 'grayscale', label: 'Grayscale', description: 'Clean monochrome document' },
  { id: 'high-contrast', label: 'High Contrast', description: 'Bold text and deep contrast' },
  { id: 'lighten', label: 'Lighten', description: 'Brighten dark captures' },
  { id: 'darken', label: 'Darken', description: 'Strengthen faint ink or pencil' },
  { id: 'sharpen', label: 'Sharpen', description: 'Enhance fine text edges' },
  { id: 'remove-shadows', label: 'Remove Shadows', description: 'Flatten uneven lighting' },
  { id: 'background-cleanup', label: 'Background Cleanup', description: 'Whiten paper background' },
];

export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  sharpness: 0,
};

export const DEFAULT_CORNERS: CornerQuad = {
  topLeft: { x: 0.0, y: 0.0 },
  topRight: { x: 1.0, y: 0.0 },
  bottomRight: { x: 1.0, y: 1.0 },
  bottomLeft: { x: 0.0, y: 1.0 },
};

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image data.'));
    img.src = src;
  });
}

/**
 * Computes an integral image for fast O(1) local window mean calculation
 * used in shadow removal, Magic Color, and adaptive Black & White thresholding.
 */
function buildLuminanceIntegral(data: Uint8ClampedArray, width: number, height: number): Float64Array {
  const integral = new Float64Array((width + 1) * (height + 1));
  const stride = width + 1;
  for (let y = 1; y <= height; y++) {
    let rowSum = 0;
    const srcRowOffset = (y - 1) * width * 4;
    const intRowOffset = y * stride;
    const prevIntRowOffset = (y - 1) * stride;
    for (let x = 1; x <= width; x++) {
      const idx = srcRowOffset + (x - 1) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      rowSum += lum;
      integral[intRowOffset + x] = integral[prevIntRowOffset + x] + rowSum;
    }
  }
  return integral;
}

function getBoxMean(
  integral: Float64Array,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number
): number {
  const stride = width + 1;
  const x0 = Math.max(0, x - radius);
  const y0 = Math.max(0, y - radius);
  const x1 = Math.min(width, x + radius + 1);
  const y1 = Math.min(height, y + radius + 1);
  const count = (x1 - x0) * (y1 - y0);
  const sum =
    integral[y1 * stride + x1] -
    integral[y0 * stride + x1] -
    integral[y1 * stride + x0] +
    integral[y0 * stride + x0];
  return sum / Math.max(1, count);
}

/**
 * Applies a 3x3 sharpening convolution with tunable strength (0..1)
 */
function applySharpenPass(data: Uint8ClampedArray, width: number, height: number, amount: number): void {
  if (amount <= 0.01) return;
  const copy = new Uint8ClampedArray(data);
  const w4 = width * 4;
  for (let y = 1; y < height - 1; y++) {
    const row = y * w4;
    for (let x = 1; x < width - 1; x++) {
      const idx = row + x * 4;
      for (let c = 0; c < 3; c++) {
        const center = copy[idx + c];
        const neighbors =
          copy[idx - w4 + c] +
          copy[idx + w4 + c] +
          copy[idx - 4 + c] +
          copy[idx + 4 + c];
        const edge = center * 5 - neighbors;
        const blended = center + (edge - center) * amount;
        data[idx + c] = blended < 0 ? 0 : blended > 255 ? 255 : blended;
      }
    }
  }
}

/**
 * Real pixel-level document filter and adjustment processor
 */
export function processCanvasImageData(
  imageData: ImageData,
  filter: ScanFilterType,
  adjustments: ImageAdjustments
): ImageData {
  const { width, height, data } = imageData;
  const totalPixels = width * height;

  // Step 1: Apply selected Document Scan Filter
  if (filter === 'original-color') {
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = (data[i + c] - 128) * 1.08 + 132;
        data[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  } else if (filter === 'auto-enhance') {
    // Compute 2% and 98% luminance percentiles
    const hist = new Uint32Array(256);
    for (let i = 0; i < data.length; i += 4) {
      const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
      hist[lum]++;
    }
    let low = 0;
    let high = 255;
    let count = 0;
    for (let v = 0; v < 256; v++) {
      count += hist[v];
      if (count >= totalPixels * 0.02) {
        low = v;
        break;
      }
    }
    count = 0;
    for (let v = 255; v >= 0; v--) {
      count += hist[v];
      if (count >= totalPixels * 0.03) {
        high = v;
        break;
      }
    }
    const span = Math.max(20, high - low);
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        let norm = ((data[i + c] - low) / span) * 255;
        // Mild S-curve
        norm = ((norm - 128) * 1.12) + 128;
        data[i + c] = norm < 0 ? 0 : norm > 255 ? 255 : norm;
      }
    }
  } else if (filter === 'magic-color') {
    // CamScanner-style Magic Color: adaptive local illumination normalization + contrast & saturation boost
    const integral = buildLuminanceIntegral(data, width, height);
    const radius = Math.max(12, Math.round(Math.min(width, height) / 22));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const localBg = Math.max(40, getBoxMean(integral, width, height, x, y, radius));
        const scale = 250 / localBg;

        let nr = r * scale;
        let ng = g * scale;
        let nb = b * scale;

        // Contrast curve to make text dark and paper bright white
        nr = (nr - 190) * 1.55 + 205;
        ng = (ng - 190) * 1.55 + 205;
        nb = (nb - 190) * 1.55 + 205;

        // Boost color saturation for stamps/signatures/ink
        const lum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
        nr = lum + (nr - lum) * 1.35;
        ng = lum + (ng - lum) * 1.35;
        nb = lum + (nb - lum) * 1.35;

        data[idx] = nr < 0 ? 0 : nr > 255 ? 255 : nr;
        data[idx + 1] = ng < 0 ? 0 : ng > 255 ? 255 : ng;
        data[idx + 2] = nb < 0 ? 0 : nb > 255 ? 255 : nb;
      }
    }
  } else if (filter === 'bw') {
    // Adaptive local thresholding for crisp Black & White text documents
    const integral = buildLuminanceIntegral(data, width, height);
    const radius = Math.max(10, Math.round(Math.min(width, height) / 28));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        const localMean = getBoxMean(integral, width, height, x, y, radius);
        const threshold = localMean * 0.91 - 4;
        const out = lum < threshold ? 0 : 255;
        data[idx] = out;
        data[idx + 1] = out;
        data[idx + 2] = out;
      }
    }
  } else if (filter === 'grayscale') {
    for (let i = 0; i < data.length; i += 4) {
      let lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      lum = (lum - 128) * 1.1 + 128;
      const v = lum < 0 ? 0 : lum > 255 ? 255 : lum;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
    }
  } else if (filter === 'high-contrast') {
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = (data[i + c] - 128) * 1.65 + 128;
        data[i + c] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
    }
  } else if (filter === 'lighten') {
    const gamma = 0.68;
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = Math.pow(data[i + c] / 255, gamma) * 255 + 12;
        data[i + c] = v > 255 ? 255 : v;
      }
    }
  } else if (filter === 'darken') {
    const gamma = 1.48;
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const v = Math.pow(data[i + c] / 255, gamma) * 255 - 8;
        data[i + c] = v < 0 ? 0 : v;
      }
    }
  } else if (filter === 'sharpen') {
    applySharpenPass(data, width, height, 0.75);
  } else if (filter === 'remove-shadows') {
    const integral = buildLuminanceIntegral(data, width, height);
    const radius = Math.max(16, Math.round(Math.min(width, height) / 16));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const localBg = Math.max(35, getBoxMean(integral, width, height, x, y, radius));
        const factor = 242 / localBg;
        for (let c = 0; c < 3; c++) {
          const v = data[idx + c] * factor;
          data[idx + c] = v > 255 ? 255 : v;
        }
      }
    }
  } else if (filter === 'background-cleanup') {
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 175) {
        const t = Math.min(1, (lum - 175) / 55);
        data[i] = r + (255 - r) * t;
        data[i + 1] = g + (255 - g) * t;
        data[i + 2] = b + (255 - b) * t;
      } else {
        for (let c = 0; c < 3; c++) {
          const v = data[i + c] * 0.9;
          data[i + c] = v;
        }
      }
    }
  }

  // Step 2: Apply manual Brightness, Contrast, Saturation adjustments
  const hasBcs =
    adjustments.brightness !== 0 ||
    adjustments.contrast !== 0 ||
    adjustments.saturation !== 0;

  if (hasBcs) {
    const brightOffset = (adjustments.brightness / 100) * 110;
    const contrastFactor =
      (259 * (adjustments.contrast * 1.8 + 255)) /
      (255 * (259 - adjustments.contrast * 1.8));
    const satFactor = 1 + adjustments.saturation / 100;

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i] + brightOffset;
      let g = data[i + 1] + brightOffset;
      let b = data[i + 2] + brightOffset;

      r = contrastFactor * (r - 128) + 128;
      g = contrastFactor * (g - 128) + 128;
      b = contrastFactor * (b - 128) + 128;

      if (adjustments.saturation !== 0) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = lum + (r - lum) * satFactor;
        g = lum + (g - lum) * satFactor;
        b = lum + (b - lum) * satFactor;
      }

      data[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
    }
  }

  // Step 3: Apply manual sharpness adjustment
  if (adjustments.sharpness > 0) {
    applySharpenPass(data, width, height, adjustments.sharpness / 100);
  }

  return imageData;
}

/**
 * Automatic document boundary detection using luminance contrast + gradient projection.
 * Returns detected corners if a distinct paper boundary is found; otherwise returns sensible inset corners.
 */
export async function detectDocumentCorners(
  imageDataUrl: string
): Promise<{ corners: CornerQuad; detected: boolean; message: string }> {
  const img = await loadImageElement(imageDataUrl);
  const sampleW = 240;
  const sampleH = Math.max(120, Math.round((img.height / img.width) * sampleW));

  const canvas = document.createElement('canvas');
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      corners: DEFAULT_CORNERS,
      detected: false,
      message: 'Canvas context unavailable; using manual crop frame.',
    };
  }

  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

  // Measure border luminance vs center luminance to detect a bright document on a darker desk/background
  const lum = new Float32Array(sampleW * sampleH);
  let borderSum = 0;
  let borderCount = 0;
  let centerSum = 0;
  let centerCount = 0;

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const l = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      lum[y * sampleW + x] = l;
      if (x < sampleW * 0.06 || x > sampleW * 0.94 || y < sampleH * 0.06 || y > sampleH * 0.94) {
        borderSum += l;
        borderCount++;
      } else if (x > sampleW * 0.25 && x < sampleW * 0.75 && y > sampleH * 0.25 && y < sampleH * 0.75) {
        centerSum += l;
        centerCount++;
      }
    }
  }

  const borderMean = borderSum / Math.max(1, borderCount);
  const centerMean = centerSum / Math.max(1, centerCount);
  const diff = Math.abs(centerMean - borderMean);

  // Compute Sobel gradient magnitude to locate strong outer edges
  const grad = new Float32Array(sampleW * sampleH);
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const gx =
        -lum[(y - 1) * sampleW + (x - 1)] +
        lum[(y - 1) * sampleW + (x + 1)] -
        2 * lum[y * sampleW + (x - 1)] +
        2 * lum[y * sampleW + (x + 1)] -
        lum[(y + 1) * sampleW + (x - 1)] +
        lum[(y + 1) * sampleW + (x + 1)];
      const gy =
        -lum[(y - 1) * sampleW + (x - 1)] -
        2 * lum[(y - 1) * sampleW + x] -
        lum[(y - 1) * sampleW + (x + 1)] +
        lum[(y + 1) * sampleW + (x - 1)] +
        2 * lum[(y + 1) * sampleW + x] +
        lum[(y + 1) * sampleW + (x + 1)];
      grad[y * sampleW + x] = Math.hypot(gx, gy);
    }
  }

  if (diff > 18) {
    // Threshold mask around midpoint between border and center luminance
    const threshold = (borderMean + centerMean) * 0.5;
    const isBrightDoc = centerMean > borderMean;

    // Find extreme corners in the 4 quadrants using score = distance toward corner + edge weight
    let bestTL = { x: 0.06, y: 0.06, score: -Infinity };
    let bestTR = { x: 0.94, y: 0.06, score: -Infinity };
    let bestBR = { x: 0.94, y: 0.94, score: -Infinity };
    let bestBL = { x: 0.06, y: 0.94, score: -Infinity };

    for (let y = 4; y < sampleH - 4; y++) {
      for (let x = 4; x < sampleW - 4; x++) {
        const l = lum[y * sampleW + x];
        const g = grad[y * sampleW + x];
        const inside = isBrightDoc ? l >= threshold : l <= threshold;
        if (!inside || g < 28) continue;

        const nx = x / sampleW;
        const ny = y / sampleH;

        const sTL = -nx - ny + (g / 1200);
        if (sTL > bestTL.score) bestTL = { x: nx, y: ny, score: sTL };

        const sTR = nx - ny + (g / 1200);
        if (sTR > bestTR.score) bestTR = { x: nx, y: ny, score: sTR };

        const sBR = nx + ny + (g / 1200);
        if (sBR > bestBR.score) bestBR = { x: nx, y: ny, score: sBR };

        const sBL = -nx + ny + (g / 1200);
        if (sBL > bestBL.score) bestBL = { x: nx, y: ny, score: sBL };
      }
    }

    const areaWidth = Math.min(bestTR.x - bestTL.x, bestBR.x - bestBL.x);
    const areaHeight = Math.min(bestBL.y - bestTL.y, bestBR.y - bestTR.y);

    if (areaWidth > 0.25 && areaHeight > 0.25) {
      return {
        corners: {
          topLeft: { x: Number(bestTL.x.toFixed(3)), y: Number(bestTL.y.toFixed(3)) },
          topRight: { x: Number(bestTR.x.toFixed(3)), y: Number(bestTR.y.toFixed(3)) },
          bottomRight: { x: Number(bestBR.x.toFixed(3)), y: Number(bestBR.y.toFixed(3)) },
          bottomLeft: { x: Number(bestBL.x.toFixed(3)), y: Number(bestBL.y.toFixed(3)) },
        },
        detected: true,
        message: 'Document edges detected automatically. Drag any corner handle to fine-tune.',
      };
    }
  }

  return {
    corners: {
      topLeft: { x: 0.05, y: 0.05 },
      topRight: { x: 0.95, y: 0.05 },
      bottomRight: { x: 0.95, y: 0.95 },
      bottomLeft: { x: 0.05, y: 0.95 },
    },
    detected: false,
    message: 'Low background contrast; placed adjustable crop frame at 90% margin. Drag corners to align.',
  };
}

/**
 * Performs 4-corner perspective rectification (bilinear inverse mapping),
 * 90-degree step rotation, fine-angle straightening, and filter/adjustment rendering.
 */
export async function renderScannedPage(
  originalDataUrl: string,
  corners: CornerQuad,
  rotation: number,
  fineRotation: number,
  filter: ScanFilterType,
  adjustments: ImageAdjustments,
  maxDimension = 1800
): Promise<{ croppedDataUrl: string; processedDataUrl: string; width: number; height: number }> {
  const img = await loadImageElement(originalDataUrl);
  const srcW = img.width;
  const srcH = img.height;

  const isFullFrame =
    Math.abs(corners.topLeft.x) < 0.005 &&
    Math.abs(corners.topLeft.y) < 0.005 &&
    Math.abs(corners.topRight.x - 1) < 0.005 &&
    Math.abs(corners.topRight.y) < 0.005 &&
    Math.abs(corners.bottomRight.x - 1) < 0.005 &&
    Math.abs(corners.bottomRight.y - 1) < 0.005 &&
    Math.abs(corners.bottomLeft.x) < 0.005 &&
    Math.abs(corners.bottomLeft.y - 1) < 0.005;

  // Estimate target width and height of the unwarped quad
  const tl = { x: corners.topLeft.x * srcW, y: corners.topLeft.y * srcH };
  const tr = { x: corners.topRight.x * srcW, y: corners.topRight.y * srcH };
  const br = { x: corners.bottomRight.x * srcW, y: corners.bottomRight.y * srcH };
  const bl = { x: corners.bottomLeft.x * srcW, y: corners.bottomLeft.y * srcH };

  const topWidth = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const bottomWidth = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftHeight = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightHeight = Math.hypot(br.x - tr.x, br.y - tr.y);

  let quadW = Math.max(80, Math.round(Math.max(topWidth, bottomWidth)));
  let quadH = Math.max(80, Math.round(Math.max(leftHeight, rightHeight)));

  if (quadW > maxDimension || quadH > maxDimension) {
    const scale = maxDimension / Math.max(quadW, quadH);
    quadW = Math.round(quadW * scale);
    quadH = Math.round(quadH * scale);
  }

  const warpCanvas = document.createElement('canvas');
  warpCanvas.width = quadW;
  warpCanvas.height = quadH;
  const warpCtx = warpCanvas.getContext('2d')!;

  if (isFullFrame) {
    warpCtx.drawImage(img, 0, 0, quadW, quadH);
  } else {
    // Draw source to temporary canvas to read pixels for bilinear perspective warp
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = srcW;
    srcCanvas.height = srcH;
    const srcCtx = srcCanvas.getContext('2d')!;
    srcCtx.drawImage(img, 0, 0);
    const srcData = srcCtx.getImageData(0, 0, srcW, srcH).data;

    const dstImageData = warpCtx.createImageData(quadW, quadH);
    const dstData = dstImageData.data;

    for (let y = 0; y < quadH; y++) {
      const v = y / Math.max(1, quadH - 1);
      // Interpolate left and right edge points at vertical fraction v
      const lx = tl.x + (bl.x - tl.x) * v;
      const ly = tl.y + (bl.y - tl.y) * v;
      const rx = tr.x + (br.x - tr.x) * v;
      const ry = tr.y + (br.y - tr.y) * v;

      for (let x = 0; x < quadW; x++) {
        const u = x / Math.max(1, quadW - 1);
        const sx = Math.min(srcW - 1, Math.max(0, Math.round(lx + (rx - lx) * u)));
        const sy = Math.min(srcH - 1, Math.max(0, Math.round(ly + (ry - ly) * u)));
        const sIdx = (sy * srcW + sx) * 4;
        const dIdx = (y * quadW + x) * 4;
        dstData[dIdx] = srcData[sIdx];
        dstData[dIdx + 1] = srcData[sIdx + 1];
        dstData[dIdx + 2] = srcData[sIdx + 2];
        dstData[dIdx + 3] = 255;
      }
    }
    warpCtx.putImageData(dstImageData, 0, 0);
  }

  // Apply 90-degree rotation + fine straightening angle
  const normRot = ((rotation % 360) + 360) % 360;
  const swapDims = normRot === 90 || normRot === 270;
  const outW = swapDims ? quadH : quadW;
  const outH = swapDims ? quadW : quadH;

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = outW;
  rotCanvas.height = outH;
  const rotCtx = rotCanvas.getContext('2d')!;
  rotCtx.fillStyle = '#ffffff';
  rotCtx.fillRect(0, 0, outW, outH);

  rotCtx.save();
  rotCtx.translate(outW / 2, outH / 2);
  const totalRadians = ((normRot + fineRotation) * Math.PI) / 180;
  rotCtx.rotate(totalRadians);
  // Slight zoom factor when fineRotation != 0 so corners stay clean
  const zoom = fineRotation !== 0 ? 1 + Math.abs(fineRotation) * 0.012 : 1;
  rotCtx.scale(zoom, zoom);
  rotCtx.drawImage(warpCanvas, -quadW / 2, -quadH / 2);
  rotCtx.restore();

  const croppedDataUrl = rotCanvas.toDataURL('image/jpeg', 0.92);

  // Now apply scan enhancement filter and manual adjustments
  const imgData = rotCtx.getImageData(0, 0, outW, outH);
  const processed = processCanvasImageData(imgData, filter, adjustments);
  rotCtx.putImageData(processed, 0, 0);

  const processedDataUrl = rotCanvas.toDataURL('image/jpeg', 0.92);

  return {
    croppedDataUrl,
    processedDataUrl,
    width: outW,
    height: outH,
  };
}
