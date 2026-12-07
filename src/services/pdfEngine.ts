import {
  PDFDocument,
  rgb,
  degrees,
  StandardFonts,
  PDFName,
  PDFArray,
  PDFDict,
  PDFString,
  PDFNumber,
} from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import { jsPDF } from 'jspdf';
import {
  AnnotationItem,
  OrganizedPageItem,
  PaperSize,
  PdfExportSettings,
  WatermarkSettings,
} from '../types';
import { loadImageElement } from './imageProcessing';
import { parsePageRange } from '../utils/fileHelpers';

// Configure PDF.js worker to use local public worker file
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js';

export interface PdfMetadataInfo {
  pageCount: number;
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  creationDate: string;
  modificationDate: string;
  fileSize: number;
  pageDimensions: { width: number; height: number }[];
}

export interface TextItemWithCoords {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
}

const PAPER_DIMENSIONS_PT: Record<Exclude<PaperSize, 'Fit'>, [number, number]> = {
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612, 792],
  Legal: [612, 1008],
};

const MARGIN_VALUES_PT: Record<PdfExportSettings['margin'], number> = {
  none: 0,
  small: 18,
  normal: 36,
  large: 56,
};

const QUALITY_VALUES: Record<PdfExportSettings['quality'], { jpegQuality: number; maxDim: number }> = {
  low: { jpegQuality: 0.55, maxDim: 1100 },
  medium: { jpegQuality: 0.75, maxDim: 1500 },
  high: { jpegQuality: 0.88, maxDim: 2000 },
  maximum: { jpegQuality: 0.96, maxDim: 2600 },
};

export function hexToRgbNormalized(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) / 255;
    const g = parseInt(clean[1] + clean[1], 16) / 255;
    const b = parseInt(clean[2] + clean[2], 16) / 255;
    return { r: isNaN(r) ? 0 : r, g: isNaN(g) ? 0 : g, b: isNaN(b) ? 0 : b };
  }
  const r = parseInt(clean.substring(0, 2), 16) / 255;
  const g = parseInt(clean.substring(2, 4), 16) / 255;
  const b = parseInt(clean.substring(4, 6), 16) / 255;
  return { r: isNaN(r) ? 0 : r, g: isNaN(g) ? 0 : g, b: isNaN(b) ? 0 : b };
}

export async function loadPdfJsDocument(
  data: ArrayBuffer | Uint8Array,
  password?: string
): Promise<pdfjsLib.PDFDocumentProxy> {
  const copy = new Uint8Array(data.byteLength);
  copy.set(new Uint8Array(data));
  const loadingTask = pdfjsLib.getDocument({
    data: copy,
    password: password || undefined,
  });
  return await loadingTask.promise;
}

export async function getPdfDocumentInfo(
  buffer: ArrayBuffer | Uint8Array
): Promise<PdfMetadataInfo> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  const pageDimensions = pages.map((p) => p.getSize());

  return {
    pageCount: pages.length,
    title: pdfDoc.getTitle() || '',
    author: pdfDoc.getAuthor() || '',
    subject: pdfDoc.getSubject() || '',
    keywords: pdfDoc.getKeywords() || '',
    creator: pdfDoc.getCreator() || '',
    producer: pdfDoc.getProducer() || '',
    creationDate: pdfDoc.getCreationDate()?.toISOString().split('T')[0] || '',
    modificationDate: pdfDoc.getModificationDate()?.toISOString().split('T')[0] || '',
    fileSize: bytes.byteLength,
    pageDimensions,
  };
}

export async function renderPdfPageToDataUrl(
  buffer: ArrayBuffer | Uint8Array,
  pageNumber1Based: number,
  scale = 1.5,
  format: 'image/jpeg' | 'image/png' = 'image/jpeg',
  quality = 0.88,
  password?: string
): Promise<{ dataUrl: string; width: number; height: number }> {
  const pdf = await loadPdfJsDocument(buffer, password);
  try {
    const page = await pdf.getPage(pageNumber1Based);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL(format, quality);
    return {
      dataUrl,
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    await pdf.destroy();
  }
}

export async function extractPdfPageTextItems(
  buffer: ArrayBuffer | Uint8Array,
  pageNumber1Based: number,
  password?: string
): Promise<{ items: TextItemWithCoords[]; pageWidth: number; pageHeight: number; plainText: string }> {
  const pdf = await loadPdfJsDocument(buffer, password);
  try {
    const page = await pdf.getPage(pageNumber1Based);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();
    const items: TextItemWithCoords[] = [];

    for (const raw of textContent.items as any[]) {
      if (typeof raw.str === 'string' && raw.str.trim().length > 0) {
        const tx = raw.transform || [1, 0, 0, 1, 0, 0];
        const fontSize = Math.max(8, Math.round(Math.hypot(tx[0], tx[1])));
        const x = tx[4];
        const y = viewport.height - tx[5]; // Convert bottom-left PDF origin to top-left
        items.push({
          str: raw.str,
          x,
          y,
          width: raw.width || raw.str.length * (fontSize * 0.5),
          height: raw.height || fontSize,
          fontSize,
        });
      }
    }

    // Sort top-to-bottom, then left-to-right to reconstruct natural reading lines
    items.sort((a, b) => {
      if (Math.abs(a.y - b.y) > 5) return a.y - b.y;
      return a.x - b.x;
    });

    const lines: string[] = [];
    let currentLine: TextItemWithCoords[] = [];
    let lastY: number | null = null;

    for (const item of items) {
      if (lastY === null || Math.abs(item.y - lastY) <= 6) {
        currentLine.push(item);
        lastY = item.y;
      } else {
        lines.push(currentLine.map((i) => i.str).join(' '));
        currentLine = [item];
        lastY = item.y;
      }
    }
    if (currentLine.length > 0) {
      lines.push(currentLine.map((i) => i.str).join(' '));
    }

    return {
      items,
      pageWidth: viewport.width,
      pageHeight: viewport.height,
      plainText: lines.join('\n'),
    };
  } finally {
    await pdf.destroy();
  }
}

/**
 * Re-encodes any image Data URL into a clean JPEG or PNG Uint8Array at target quality & max dimension
 */
async function prepareImageBytesForPdf(
  dataUrl: string,
  rotationDeg = 0,
  qualityPreset: PdfExportSettings['quality'] = 'high'
): Promise<{ bytes: Uint8Array; width: number; height: number; isPng: boolean }> {
  const img = await loadImageElement(dataUrl);
  const { jpegQuality, maxDim } = QUALITY_VALUES[qualityPreset];

  const normRot = ((rotationDeg % 360) + 360) % 360;
  const swap = normRot === 90 || normRot === 270;

  let baseW = img.width;
  let baseH = img.height;
  if (baseW > maxDim || baseH > maxDim) {
    const scale = maxDim / Math.max(baseW, baseH);
    baseW = Math.round(baseW * scale);
    baseH = Math.round(baseH * scale);
  }

  const outW = swap ? baseH : baseW;
  const outH = swap ? baseW : baseH;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((normRot * Math.PI) / 180);
  ctx.drawImage(img, -baseW / 2, -baseH / 2, baseW, baseH);
  ctx.restore();

  const jpegDataUrl = canvas.toDataURL('image/jpeg', jpegQuality);
  const base64 = jpegDataUrl.split(',')[1];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, width: outW, height: outH, isPng: false };
}

/**
 * Creates a multi-page PDF from an array of images or scanned pages
 */
export async function createPdfFromImages(
  items: { dataUrl: string; rotation?: number }[],
  settings: PdfExportSettings
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator('Mahal Scan (https://mahalscan.app)');
  pdfDoc.setProducer('Mahal Scan PDF Engine');
  pdfDoc.setCreationDate(new Date());

  const marginPt = MARGIN_VALUES_PT[settings.margin];

  for (const item of items) {
    const prepared = await prepareImageBytesForPdf(item.dataUrl, item.rotation || 0, settings.quality);
    const embeddedImg = await pdfDoc.embedJpg(prepared.bytes);

    let pageW: number;
    let pageH: number;

    if (settings.paperSize === 'Fit') {
      pageW = prepared.width * 0.75 + marginPt * 2;
      pageH = prepared.height * 0.75 + marginPt * 2;
    } else {
      const [stdW, stdH] = PAPER_DIMENSIONS_PT[settings.paperSize];
      const useLandscape =
        settings.orientation === 'landscape' ||
        (settings.orientation === 'auto' && prepared.width > prepared.height);
      pageW = useLandscape ? stdH : stdW;
      pageH = useLandscape ? stdW : stdH;
    }

    const page = pdfDoc.addPage([pageW, pageH]);
    const availW = Math.max(20, pageW - marginPt * 2);
    const availH = Math.max(20, pageH - marginPt * 2);

    let drawW = availW;
    let drawH = availH;

    if (settings.fitMode === 'contain') {
      const scale = Math.min(availW / prepared.width, availH / prepared.height);
      drawW = prepared.width * scale;
      drawH = prepared.height * scale;
    } else if (settings.fitMode === 'cover') {
      const scale = Math.max(availW / prepared.width, availH / prepared.height);
      drawW = prepared.width * scale;
      drawH = prepared.height * scale;
    }

    const drawX = marginPt + (availW - drawW) / 2;
    const drawY = marginPt + (availH - drawH) / 2;

    page.drawImage(embeddedImg, {
      x: drawX,
      y: drawY,
      width: drawW,
      height: drawH,
    });
  }

  return await pdfDoc.save();
}

/**
 * Creates a clean multi-page formatted PDF from plain text or structured paragraphs
 */
export async function createPdfFromText(
  title: string,
  textContent: string,
  settings: PdfExportSettings
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(title || 'Mahal Scan Document');
  pdfDoc.setCreator('Mahal Scan');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const paperKey = settings.paperSize === 'Fit' ? 'A4' : settings.paperSize;
  const [stdW, stdH] = PAPER_DIMENSIONS_PT[paperKey];
  const isLandscape = settings.orientation === 'landscape';
  const pageW = isLandscape ? stdH : stdW;
  const pageH = isLandscape ? stdW : stdH;
  const margin = Math.max(36, MARGIN_VALUES_PT[settings.margin]);
  const maxLineWidth = pageW - margin * 2;

  let page = pdfDoc.addPage([pageW, pageH]);
  let cursorY = pageH - margin;

  // Draw optional title
  if (title.trim()) {
    const titleSize = 18;
    page.drawText(title.trim(), {
      x: margin,
      y: cursorY - titleSize,
      size: titleSize,
      font: fontBold,
      color: rgb(0.04, 0.1, 0.18),
    });
    cursorY -= titleSize + 20;
  }

  const fontSize = 11;
  const lineHeight = 16;
  const paragraphs = textContent.replace(/\r\n/g, '\n').split('\n');

  for (const para of paragraphs) {
    if (!para.trim()) {
      cursorY -= lineHeight * 0.7;
      if (cursorY < margin + lineHeight) {
        page = pdfDoc.addPage([pageW, pageH]);
        cursorY = pageH - margin;
      }
      continue;
    }

    // Sanitize unsupported WinAnsi characters
    const safePara = para.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
    const words = safePara.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      const width = fontRegular.widthOfTextAtSize(testLine, fontSize);
      if (width > maxLineWidth && currentLine) {
        if (cursorY < margin + lineHeight) {
          page = pdfDoc.addPage([pageW, pageH]);
          cursorY = pageH - margin;
        }
        page.drawText(currentLine, {
          x: margin,
          y: cursorY - fontSize,
          size: fontSize,
          font: fontRegular,
          color: rgb(0.12, 0.16, 0.23),
        });
        cursorY -= lineHeight;
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }

    if (currentLine) {
      if (cursorY < margin + lineHeight) {
        page = pdfDoc.addPage([pageW, pageH]);
        cursorY = pageH - margin;
      }
      page.drawText(currentLine, {
        x: margin,
        y: cursorY - fontSize,
        size: fontSize,
        font: fontRegular,
        color: rgb(0.12, 0.16, 0.23),
      });
      cursorY -= lineHeight;
    }
  }

  return await pdfDoc.save();
}

/**
 * Merges multiple PDF byte buffers into a single PDF
 */
export async function mergePdfBuffers(buffers: (ArrayBuffer | Uint8Array)[]): Promise<Uint8Array> {
  const mergedPdf = await PDFDocument.create();
  mergedPdf.setCreator('Mahal Scan');

  for (const buf of buffers) {
    const srcDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
    const copiedPages = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
    for (const page of copiedPages) {
      mergedPdf.addPage(page);
    }
  }

  return await mergedPdf.save();
}

/**
 * Extracts specific 0-based page indices from a PDF into a new PDF
 */
export async function extractPdfPages(
  buffer: ArrayBuffer | Uint8Array,
  pageIndices0Based: number[]
): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();
  outDoc.setCreator('Mahal Scan');

  const validIndices = pageIndices0Based.filter((i) => i >= 0 && i < srcDoc.getPageCount());
  if (validIndices.length === 0) {
    throw new Error('No valid pages selected for extraction.');
  }

  const copied = await outDoc.copyPages(srcDoc, validIndices);
  for (const page of copied) {
    outDoc.addPage(page);
  }

  return await outDoc.save();
}

/**
 * Builds an organized PDF from multiple source PDFs and visual page arrangement items
 * Supports reordering, deletion, duplication, rotation, and page margin cropping
 */
export async function buildOrganizedPdf(
  sourceBuffers: (ArrayBuffer | Uint8Array)[],
  items: OrganizedPageItem[]
): Promise<Uint8Array> {
  if (items.length === 0) {
    throw new Error('Document must contain at least one page.');
  }

  const loadedSources = await Promise.all(
    sourceBuffers.map((buf) => PDFDocument.load(buf, { ignoreEncryption: true }))
  );

  const outDoc = await PDFDocument.create();
  outDoc.setCreator('Mahal Scan');

  for (const item of items) {
    const srcDoc = loadedSources[item.sourceFileIndex];
    if (!srcDoc) continue;
    const [copiedPage] = await outDoc.copyPages(srcDoc, [item.originalPageIndex]);

    // Apply additional rotation
    const currentRot = copiedPage.getRotation().angle;
    const newRot = ((currentRot + item.rotation) % 360 + 360) % 360;
    copiedPage.setRotation(degrees(newRot));

    // Apply margin cropping if specified
    const { top, right, bottom, left } = item.cropMarginPercent;
    if (top > 0 || right > 0 || bottom > 0 || left > 0) {
      const { width, height } = copiedPage.getSize();
      const cropX = (left / 100) * width;
      const cropY = (bottom / 100) * height;
      const cropW = Math.max(36, width * (1 - (left + right) / 100));
      const cropH = Math.max(36, height * (1 - (top + bottom) / 100));
      copiedPage.setCropBox(cropX, cropY, cropW, cropH);
      copiedPage.setMediaBox(cropX, cropY, cropW, cropH);
    }

    outDoc.addPage(copiedPage);
  }

  return await outDoc.save();
}

/**
 * Applies annotations (text, highlight, underline, strikethrough, freehand ink,
 * rectangle, circle, arrow, comment, image, signature) onto the PDF document
 */
export async function applyAnnotationsToPdf(
  buffer: ArrayBuffer | Uint8Array,
  annotations: AnnotationItem[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const pages = pdfDoc.getPages();

  for (const ann of annotations) {
    const page = pages[ann.pageIndex];
    if (!page) continue;

    const { width: pageW, height: pageH } = page.getSize();
    const x = ann.x * pageW;
    // Normalized y is top-down (0 at top, 1 at bottom); convert to PDF bottom-up
    const boxW = Math.max(10, ann.width * pageW);
    const boxH = Math.max(10, ann.height * pageH);
    const yTop = pageH - ann.y * pageH;
    const yBottom = yTop - boxH;
    const { r, g, b } = hexToRgbNormalized(ann.color || '#1d4ed8');
    const color = rgb(r, g, b);

    if (ann.type === 'text' && ann.text) {
      const fSize = ann.fontSize || 14;
      const safeText = ann.text.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
      page.drawText(safeText, {
        x,
        y: yTop - fSize,
        size: fSize,
        font: fontBold,
        color,
        opacity: ann.opacity ?? 1,
      });
    } else if (ann.type === 'highlight') {
      page.drawRectangle({
        x,
        y: yBottom,
        width: boxW,
        height: boxH,
        color,
        opacity: ann.opacity ?? 0.35,
      });
    } else if (ann.type === 'underline') {
      page.drawLine({
        start: { x, y: yBottom },
        end: { x: x + boxW, y: yBottom },
        thickness: ann.strokeWidth || 2.5,
        color,
        opacity: ann.opacity ?? 1,
      });
    } else if (ann.type === 'strikethrough') {
      const midY = yBottom + boxH / 2;
      page.drawLine({
        start: { x, y: midY },
        end: { x: x + boxW, y: midY },
        thickness: ann.strokeWidth || 2.5,
        color,
        opacity: ann.opacity ?? 1,
      });
    } else if (ann.type === 'rectangle') {
      page.drawRectangle({
        x,
        y: yBottom,
        width: boxW,
        height: boxH,
        borderColor: color,
        borderWidth: ann.strokeWidth || 2.5,
        opacity: ann.opacity ?? 1,
      });
    } else if (ann.type === 'circle') {
      page.drawEllipse({
        x: x + boxW / 2,
        y: yBottom + boxH / 2,
        xScale: boxW / 2,
        yScale: boxH / 2,
        borderColor: color,
        borderWidth: ann.strokeWidth || 2.5,
        opacity: ann.opacity ?? 1,
      });
    } else if (ann.type === 'arrow') {
      const startX = x;
      const startY = yTop;
      const endX = x + boxW;
      const endY = yBottom;
      page.drawLine({
        start: { x: startX, y: startY },
        end: { x: endX, y: endY },
        thickness: ann.strokeWidth || 2.5,
        color,
        opacity: ann.opacity ?? 1,
      });
      // Draw arrowhead wings
      const angle = Math.atan2(endY - startY, endX - startX);
      const headLen = 10;
      page.drawLine({
        start: { x: endX, y: endY },
        end: {
          x: endX - headLen * Math.cos(angle - Math.PI / 6),
          y: endY - headLen * Math.sin(angle - Math.PI / 6),
        },
        thickness: ann.strokeWidth || 2.5,
        color,
      });
      page.drawLine({
        start: { x: endX, y: endY },
        end: {
          x: endX - headLen * Math.cos(angle + Math.PI / 6),
          y: endY - headLen * Math.sin(angle + Math.PI / 6),
        },
        thickness: ann.strokeWidth || 2.5,
        color,
      });
    } else if (ann.type === 'draw' && ann.points && ann.points.length > 1) {
      for (let i = 0; i < ann.points.length - 1; i++) {
        const p1 = ann.points[i];
        const p2 = ann.points[i + 1];
        page.drawLine({
          start: { x: p1.x * pageW, y: pageH - p1.y * pageH },
          end: { x: p2.x * pageW, y: pageH - p2.y * pageH },
          thickness: ann.strokeWidth || 2.5,
          color,
          opacity: ann.opacity ?? 1,
        });
      }
    } else if (ann.type === 'comment') {
      // Draw sticky note badge + text box
      const noteW = Math.max(130, boxW);
      const noteH = Math.max(46, boxH);
      page.drawRectangle({
        x,
        y: yTop - noteH,
        width: noteW,
        height: noteH,
        color: rgb(1, 0.97, 0.82),
        borderColor: rgb(0.95, 0.62, 0.04),
        borderWidth: 1.5,
        opacity: 0.96,
      });
      const safeComment = (ann.text || 'Note').replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ').slice(0, 90);
      page.drawText('NOTE:', {
        x: x + 6,
        y: yTop - 13,
        size: 8,
        font: fontBold,
        color: rgb(0.7, 0.35, 0.0),
      });
      page.drawText(safeComment, {
        x: x + 6,
        y: yTop - 27,
        size: 9.5,
        font,
        color: rgb(0.15, 0.15, 0.15),
        maxWidth: noteW - 12,
        lineHeight: 11,
      });
    } else if ((ann.type === 'image' || ann.type === 'signature') && ann.imageDataUrl) {
      const base64 = ann.imageDataUrl.split(',')[1];
      if (base64) {
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const embedded = ann.imageDataUrl.startsWith('data:image/png')
          ? await pdfDoc.embedPng(bytes)
          : await pdfDoc.embedJpg(bytes);
        page.drawImage(embedded, {
          x,
          y: yBottom,
          width: boxW,
          height: boxH,
          opacity: ann.opacity ?? 1,
        });
      }
    }
  }

  return await pdfDoc.save();
}

/**
 * Applies a customizable text or image watermark to selected or all pages.
 * Stores an authorized editable snapshot when applicable so Mahal Scan can also cleanly strip it.
 */
export async function applyWatermarkToPdf(
  buffer: ArrayBuffer | Uint8Array,
  settings: WatermarkSettings
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;

  const targetIndices =
    settings.pageSelection === 'custom'
      ? parsePageRange(settings.customRange, totalPages)
      : Array.from({ length: totalPages }, (_, i) => i);

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const { r, g, b } = hexToRgbNormalized(settings.color || '#1e40af');

  let embeddedWatermarkImg: any = null;
  if (settings.type === 'image' && settings.imageDataUrl) {
    const base64 = settings.imageDataUrl.split(',')[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    embeddedWatermarkImg = settings.imageDataUrl.startsWith('data:image/png')
      ? await pdfDoc.embedPng(bytes)
      : await pdfDoc.embedJpg(bytes);
  }

  for (const pageIdx of targetIndices) {
    const page = pages[pageIdx];
    if (!page) continue;
    const { width: pageW, height: pageH } = page.getSize();

    if (settings.type === 'text' && settings.text.trim()) {
      const safeText = settings.text.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
      const fSize = settings.fontSize || 42;
      const textW = fontBold.widthOfTextAtSize(safeText, fSize);
      const rot = settings.position === 'diagonal' ? 45 : settings.rotation;

      if (settings.position === 'tiled') {
        const stepX = Math.max(180, textW + 90);
        const stepY = 160;
        for (let ty = 60; ty < pageH; ty += stepY) {
          for (let tx = 40; tx < pageW; tx += stepX) {
            page.drawText(safeText, {
              x: tx,
              y: ty,
              size: fSize * 0.65,
              font: fontBold,
              color: rgb(r, g, b),
              opacity: settings.opacity,
              rotate: degrees(rot),
            });
          }
        }
      } else {
        let x = (pageW - textW) / 2;
        let y = pageH / 2;
        if (settings.position === 'top-left') {
          x = 40;
          y = pageH - 60;
        } else if (settings.position === 'top-right') {
          x = Math.max(40, pageW - textW - 40);
          y = pageH - 60;
        } else if (settings.position === 'bottom-left') {
          x = 40;
          y = 50;
        } else if (settings.position === 'bottom-right') {
          x = Math.max(40, pageW - textW - 40);
          y = 50;
        } else if (settings.position === 'diagonal') {
          x = pageW * 0.22;
          y = pageH * 0.35;
        }

        page.drawText(safeText, {
          x,
          y,
          size: fSize,
          font: fontBold,
          color: rgb(r, g, b),
          opacity: settings.opacity,
          rotate: degrees(rot),
        });
      }
    } else if (settings.type === 'image' && embeddedWatermarkImg) {
      const scale = settings.scale || 0.5;
      const imgW = Math.min(pageW * 0.8, embeddedWatermarkImg.width * scale);
      const imgH = (embeddedWatermarkImg.height / embeddedWatermarkImg.width) * imgW;

      let x = (pageW - imgW) / 2;
      let y = (pageH - imgH) / 2;
      if (settings.position === 'top-left') {
        x = 36;
        y = pageH - imgH - 36;
      } else if (settings.position === 'top-right') {
        x = pageW - imgW - 36;
        y = pageH - imgH - 36;
      } else if (settings.position === 'bottom-left') {
        x = 36;
        y = 36;
      } else if (settings.position === 'bottom-right') {
        x = pageW - imgW - 36;
        y = 36;
      }

      page.drawImage(embeddedWatermarkImg, {
        x,
        y,
        width: imgW,
        height: imgH,
        opacity: settings.opacity,
        rotate: degrees(settings.rotation),
      });
    }
  }

  // Record watermark marker in keywords metadata for transparency
  const existingKw = pdfDoc.getKeywords() || '';
  if (!existingKw.includes('MahalScanWatermarked')) {
    pdfDoc.setKeywords([existingKw, 'MahalScanWatermarked'].filter(Boolean));
  }

  return await pdfDoc.save();
}

/**
 * Removes editable annotation-based watermarks / stamp overlays from a PDF document
 * when authorized, and explains clearly if a watermark is flattened into base page streams.
 */
export async function removeAuthorizedWatermarks(
  buffer: ArrayBuffer | Uint8Array
): Promise<{ pdfBytes: Uint8Array; removedCount: number; message: string }> {
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  let removedCount = 0;

  for (const page of pages) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
    if (annots) {
      const keep: any[] = [];
      for (let i = 0; i < annots.size(); i++) {
        const annotRef = annots.get(i);
        const annotDict = page.node.context.lookupMaybe(annotRef, PDFDict);
        if (annotDict) {
          const subtype = annotDict.get(PDFName.of('Subtype'))?.toString();
          if (
            subtype === '/Watermark' ||
            subtype === '/Stamp' ||
            subtype === '/FreeText'
          ) {
            removedCount++;
            continue;
          }
        }
        keep.push(annotRef);
      }
      if (keep.length !== annots.size()) {
        const newArr = page.node.context.obj(keep);
        page.node.set(PDFName.of('Annots'), newArr);
      }
    }

    // Also check if page has multiple content streams where the last stream was appended as an overlay
    const contents = page.node.get(PDFName.of('Contents'));
    if (contents instanceof PDFArray && contents.size() > 1) {
      const kw = pdfDoc.getKeywords() || '';
      if (kw.includes('MahalScanWatermarked')) {
        contents.remove(contents.size() - 1);
        removedCount++;
      }
    }
  }

  const kw = pdfDoc.getKeywords() || '';
  if (kw.includes('MahalScanWatermarked')) {
    pdfDoc.setKeywords(
      kw
        .split(' ')
        .filter((k) => k !== 'MahalScanWatermarked')
    );
  }

  const pdfBytes = await pdfDoc.save();
  const message =
    removedCount > 0
      ? `Successfully removed ${removedCount} editable watermark/overlay element(s) from the document.`
      : 'No separate editable watermark annotations or overlay layers were detected. This document’s watermark appears to be permanently flattened into the base page content stream.';

  return { pdfBytes, removedCount, message };
}

/**
 * Real PDF Compression Engine:
 * Optimizes PDF object streams and re-encodes heavy page visuals at target compression preset.
 * Always compares compressed byte size against original size and never invents fake savings.
 */
export async function compressPdfDocument(
  buffer: ArrayBuffer | Uint8Array,
  level: 'low' | 'medium' | 'high',
  onProgress?: (percent: number, status: string) => void
): Promise<{
  outputBytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercent: number;
  wasReduced: boolean;
  message: string;
}> {
  const origBytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const originalSize = origBytes.byteLength;

  onProgress?.(10, 'Analyzing PDF structure and embedded resources...');

  // Strategy A: Structural stream optimization via pdf-lib
  const structDoc = await PDFDocument.load(origBytes, { ignoreEncryption: true });
  const structBytes = await structDoc.save({ useObjectStreams: true });

  // Strategy B: Page image re-encoding optimization at selected level
  const presetConfig = {
    low: { scale: 1.5, quality: 0.82 },
    medium: { scale: 1.2, quality: 0.65 },
    high: { scale: 0.95, quality: 0.46 },
  }[level];

  const pdf = await loadPdfJsDocument(origBytes);
  const numPages = pdf.numPages;
  const reencodedDoc = await PDFDocument.create();
  reencodedDoc.setCreator('Mahal Scan Compressor');

  try {
    for (let i = 1; i <= numPages; i++) {
      onProgress?.(
        Math.round(15 + (i / numPages) * 75),
        `Optimizing page ${i} of ${numPages}...`
      );
      const page = await pdf.getPage(i);
      const origViewport = page.getViewport({ scale: 1.0 });
      const renderViewport = page.getViewport({ scale: presetConfig.scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(renderViewport.width);
      canvas.height = Math.round(renderViewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

      const jpgDataUrl = canvas.toDataURL('image/jpeg', presetConfig.quality);
      const base64 = jpgDataUrl.split(',')[1];
      const bin = atob(base64);
      const jpgBytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) jpgBytes[k] = bin.charCodeAt(k);

      const embeddedJpg = await reencodedDoc.embedJpg(jpgBytes);
      const outPage = reencodedDoc.addPage([origViewport.width, origViewport.height]);
      outPage.drawImage(embeddedJpg, {
        x: 0,
        y: 0,
        width: origViewport.width,
        height: origViewport.height,
      });
    }
  } finally {
    await pdf.destroy();
  }

  const reencodedBytes = await reencodedDoc.save({ useObjectStreams: true });
  onProgress?.(95, 'Comparing optimized output sizes...');

  // Pick the smaller candidate between structural optimization and image re-encoding
  const bestCandidate =
    reencodedBytes.byteLength < structBytes.byteLength ? reencodedBytes : structBytes;

  if (bestCandidate.byteLength < originalSize) {
    const compressedSize = bestCandidate.byteLength;
    const savedBytes = originalSize - compressedSize;
    const savedPercent = Number(((savedBytes / originalSize) * 100).toFixed(1));
    onProgress?.(100, 'Compression complete.');
    return {
      outputBytes: bestCandidate,
      originalSize,
      compressedSize,
      savedBytes,
      savedPercent,
      wasReduced: true,
      message: `Reduced file size by ${savedPercent}% using ${level.toUpperCase()} compression.`,
    };
  } else {
    onProgress?.(100, 'Optimization complete.');
    return {
      outputBytes: origBytes,
      originalSize,
      compressedSize: originalSize,
      savedBytes: 0,
      savedPercent: 0,
      wasReduced: false,
      message:
        'This PDF is already highly compact (e.g., pure vector text with minimal overhead). Re-encoding would not reduce its size further, so the original optimal file has been preserved.',
    };
  }
}

/**
 * Encrypts a PDF document with User and Owner Passwords and PDF Permissions using jsPDF encryption
 */
export async function protectPdfWithPassword(
  buffer: ArrayBuffer | Uint8Array,
  options: {
    userPassword: string;
    ownerPassword?: string;
    allowPrinting: boolean;
    allowCopying: boolean;
    allowModifying: boolean;
  },
  onProgress?: (percent: number, status: string) => void
): Promise<Uint8Array> {
  if (!options.userPassword) {
    throw new Error('A password is required to encrypt the PDF.');
  }

  const pdf = await loadPdfJsDocument(buffer);
  const numPages = pdf.numPages;

  const permissions: ('print' | 'modify' | 'copy' | 'annot-forms')[] = [];
  if (options.allowPrinting) permissions.push('print');
  if (options.allowModifying) permissions.push('modify', 'annot-forms');
  if (options.allowCopying) permissions.push('copy');

  let doc: jsPDF | null = null;

  try {
    for (let i = 1; i <= numPages; i++) {
      onProgress?.(
        Math.round((i / numPages) * 90),
        `Encrypting page ${i} of ${numPages}...`
      );
      const page = await pdf.getPage(i);
      const ptViewport = page.getViewport({ scale: 1.0 });
      const hiViewport = page.getViewport({ scale: 1.8 });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(hiViewport.width);
      canvas.height = Math.round(hiViewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: hiViewport }).promise;

      const imgData = canvas.toDataURL('image/jpeg', 0.9);
      const orientation = ptViewport.width > ptViewport.height ? 'l' : 'p';

      if (i === 1) {
        doc = new jsPDF({
          orientation,
          unit: 'pt',
          format: [ptViewport.width, ptViewport.height],
          encryption: {
            userPassword: options.userPassword,
            ownerPassword: options.ownerPassword || options.userPassword,
            userPermissions: permissions,
          },
        });
      } else {
        doc!.addPage([ptViewport.width, ptViewport.height], orientation);
      }

      doc!.addImage(imgData, 'JPEG', 0, 0, ptViewport.width, ptViewport.height);
    }
  } finally {
    await pdf.destroy();
  }

  if (!doc) {
    throw new Error('Could not process PDF pages for encryption.');
  }

  onProgress?.(100, 'Encrypted PDF ready.');
  const arrayBuf = doc.output('arraybuffer');
  return new Uint8Array(arrayBuf);
}

/**
 * Unlocks a password-protected PDF when the user supplies the valid password
 */
export async function unlockPdfWithPassword(
  buffer: ArrayBuffer | Uint8Array,
  password: string,
  onProgress?: (percent: number, status: string) => void
): Promise<Uint8Array> {
  if (!password) {
    throw new Error('Please enter the current document password to unlock this PDF.');
  }

  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    pdf = await loadPdfJsDocument(buffer, password);
  } catch (err: any) {
    if (err?.name === 'PasswordException') {
      throw new Error('Incorrect password. Please provide the valid password for this PDF.');
    }
    throw new Error('Unable to open password-protected PDF. Verify the password and file integrity.');
  }

  const numPages = pdf.numPages;
  const outDoc = await PDFDocument.create();
  outDoc.setCreator('Mahal Scan Security');

  try {
    for (let i = 1; i <= numPages; i++) {
      onProgress?.(
        Math.round((i / numPages) * 92),
        `Decrypting page ${i} of ${numPages}...`
      );
      const page = await pdf.getPage(i);
      const ptViewport = page.getViewport({ scale: 1.0 });
      const hiViewport = page.getViewport({ scale: 1.8 });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(hiViewport.width);
      canvas.height = Math.round(hiViewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: hiViewport }).promise;

      const jpgDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const base64 = jpgDataUrl.split(',')[1];
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);

      const embedded = await outDoc.embedJpg(bytes);
      const outPage = outDoc.addPage([ptViewport.width, ptViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: ptViewport.width,
        height: ptViewport.height,
      });
    }
  } finally {
    await pdf.destroy();
  }

  onProgress?.(100, 'PDF unlocked successfully.');
  return await outDoc.save();
}

/**
 * True Redaction: permanently burns redaction rectangles into the page bitmap
 * and flattens the page so underlying text/vectors in redacted areas are destroyed.
 */
export async function redactPdfRegions(
  buffer: ArrayBuffer | Uint8Array,
  redactions: { pageIndex: number; x: number; y: number; width: number; height: number; fillColor?: string }[],
  onProgress?: (percent: number, status: string) => void
): Promise<Uint8Array> {
  const pdf = await loadPdfJsDocument(buffer);
  const numPages = pdf.numPages;
  const outDoc = await PDFDocument.create();
  outDoc.setCreator('Mahal Scan Redaction Engine');

  try {
    for (let i = 1; i <= numPages; i++) {
      onProgress?.(Math.round((i / numPages) * 90), `Sanitizing and flattening page ${i} of ${numPages}...`);
      const page = await pdf.getPage(i);
      const ptViewport = page.getViewport({ scale: 1.0 });
      const hiViewport = page.getViewport({ scale: 2.0 });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(hiViewport.width);
      canvas.height = Math.round(hiViewport.height);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: hiViewport }).promise;

      // Burn redactions for this page (0-based index i - 1) onto the bitmap permanently
      const pageRedactions = redactions.filter((r) => r.pageIndex === i - 1);
      for (const box of pageRedactions) {
        ctx.fillStyle = box.fillColor || '#000000';
        ctx.fillRect(
          box.x * canvas.width,
          box.y * canvas.height,
          box.width * canvas.width,
          box.height * canvas.height
        );
      }

      const jpgDataUrl = canvas.toDataURL('image/jpeg', 0.92);
      const base64 = jpgDataUrl.split(',')[1];
      const bin = atob(base64);
      const bytes = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);

      const embedded = await outDoc.embedJpg(bytes);
      const outPage = outDoc.addPage([ptViewport.width, ptViewport.height]);
      outPage.drawImage(embedded, {
        x: 0,
        y: 0,
        width: ptViewport.width,
        height: ptViewport.height,
      });
    }
  } finally {
    await pdf.destroy();
  }

  onProgress?.(100, 'Redaction complete.');
  return await outDoc.save();
}

/**
 * Adds formatted page numbers to a PDF
 */
export async function addPageNumbersToPdf(
  buffer: ArrayBuffer | Uint8Array,
  options: {
    position: 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left';
    format: 'page-x-of-y' | 'x-slash-y' | 'number-only';
    startNumber: number;
    fontSize: number;
    marginPt: number;
  }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();
  const total = pages.length;

  pages.forEach((page, idx) => {
    const num = idx + options.startNumber;
    const totalNum = total + options.startNumber - 1;
    let label = `${num}`;
    if (options.format === 'page-x-of-y') label = `Page ${num} of ${totalNum}`;
    else if (options.format === 'x-slash-y') label = `${num} / ${totalNum}`;

    const { width, height } = page.getSize();
    const textW = font.widthOfTextAtSize(label, options.fontSize);

    let x = (width - textW) / 2;
    if (options.position.endsWith('left')) x = options.marginPt;
    else if (options.position.endsWith('right')) x = width - textW - options.marginPt;

    const y = options.position.startsWith('top')
      ? height - options.marginPt - options.fontSize
      : options.marginPt;

    page.drawText(label, {
      x,
      y,
      size: options.fontSize,
      font,
      color: rgb(0.2, 0.25, 0.33),
    });
  });

  return await pdfDoc.save();
}

/**
 * Adds customizable headers and footers across a PDF
 */
export async function addHeadersFootersToPdf(
  buffer: ArrayBuffer | Uint8Array,
  options: {
    headerLeft: string;
    headerCenter: string;
    headerRight: string;
    footerLeft: string;
    footerCenter: string;
    footerRight: string;
    fontSize: number;
    marginPt: number;
  }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();
  const total = pages.length;
  const dateStr = new Date().toLocaleDateString();

  const replaceTokens = (str: string, pageNum: number) =>
    str
      .replace(/\{page\}/gi, String(pageNum))
      .replace(/\{total\}/gi, String(total))
      .replace(/\{date\}/gi, dateStr)
      .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');

  pages.forEach((page, idx) => {
    const pNum = idx + 1;
    const { width, height } = page.getSize();
    const topY = height - options.marginPt - options.fontSize;
    const botY = options.marginPt;
    const fSize = options.fontSize;
    const color = rgb(0.25, 0.3, 0.38);

    // Header
    if (options.headerLeft.trim()) {
      page.drawText(replaceTokens(options.headerLeft, pNum), { x: options.marginPt, y: topY, size: fSize, font, color });
    }
    if (options.headerCenter.trim()) {
      const txt = replaceTokens(options.headerCenter, pNum);
      const w = font.widthOfTextAtSize(txt, fSize);
      page.drawText(txt, { x: (width - w) / 2, y: topY, size: fSize, font, color });
    }
    if (options.headerRight.trim()) {
      const txt = replaceTokens(options.headerRight, pNum);
      const w = font.widthOfTextAtSize(txt, fSize);
      page.drawText(txt, { x: width - w - options.marginPt, y: topY, size: fSize, font, color });
    }

    // Footer
    if (options.footerLeft.trim()) {
      page.drawText(replaceTokens(options.footerLeft, pNum), { x: options.marginPt, y: botY, size: fSize, font, color });
    }
    if (options.footerCenter.trim()) {
      const txt = replaceTokens(options.footerCenter, pNum);
      const w = font.widthOfTextAtSize(txt, fSize);
      page.drawText(txt, { x: (width - w) / 2, y: botY, size: fSize, font, color });
    }
    if (options.footerRight.trim()) {
      const txt = replaceTokens(options.footerRight, pNum);
      const w = font.widthOfTextAtSize(txt, fSize);
      page.drawText(txt, { x: width - w - options.marginPt, y: botY, size: fSize, font, color });
    }
  });

  return await pdfDoc.save();
}

/**
 * Updates PDF Metadata and adds PDF Document Outlines (Bookmarks)
 */
export async function updatePdfMetadataAndBookmarks(
  buffer: ArrayBuffer | Uint8Array,
  metadata: {
    title: string;
    author: string;
    subject: string;
    keywords: string;
    creator: string;
  },
  bookmarks: { title: string; pageNumber1Based: number }[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: true });
  pdfDoc.setTitle(metadata.title);
  pdfDoc.setAuthor(metadata.author);
  pdfDoc.setSubject(metadata.subject);
  pdfDoc.setKeywords(
    metadata.keywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
  pdfDoc.setCreator(metadata.creator || 'Mahal Scan');
  pdfDoc.setModificationDate(new Date());

  const pages = pdfDoc.getPages();
  const validBookmarks = bookmarks.filter(
    (b) => b.title.trim() && b.pageNumber1Based >= 1 && b.pageNumber1Based <= pages.length
  );

  if (validBookmarks.length > 0) {
    const context = pdfDoc.context;
    const outlinesDictRef = context.nextRef();
    const itemRefs = validBookmarks.map(() => context.nextRef());

    validBookmarks.forEach((bm, i) => {
      const targetPage = pages[bm.pageNumber1Based - 1];
      const destArray = context.obj([targetPage.ref, PDFName.of('Fit')]);
      const itemDict = new Map<PDFName, any>();
      itemDict.set(PDFName.of('Title'), PDFString.of(bm.title.trim()));
      itemDict.set(PDFName.of('Parent'), outlinesDictRef);
      itemDict.set(PDFName.of('Dest'), destArray);
      if (i > 0) itemDict.set(PDFName.of('Prev'), itemRefs[i - 1]);
      if (i < validBookmarks.length - 1) itemDict.set(PDFName.of('Next'), itemRefs[i + 1]);
      context.assign(itemRefs[i], PDFDict.fromMapWithContext(itemDict, context));
    });

    const outlinesMap = new Map<PDFName, any>();
    outlinesMap.set(PDFName.of('Type'), PDFName.of('Outlines'));
    outlinesMap.set(PDFName.of('First'), itemRefs[0]);
    outlinesMap.set(PDFName.of('Last'), itemRefs[itemRefs.length - 1]);
    outlinesMap.set(PDFName.of('Count'), PDFNumber.of(validBookmarks.length));
    context.assign(outlinesDictRef, PDFDict.fromMapWithContext(outlinesMap, context));

    pdfDoc.catalog.set(PDFName.of('Outlines'), outlinesDictRef);
  }

  return await pdfDoc.save();
}
