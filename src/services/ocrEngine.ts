import Tesseract from 'tesseract.js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { loadPdfJsDocument, renderPdfPageToDataUrl } from './pdfEngine';
import { loadImageElement } from './imageProcessing';

export interface OcrLanguageOption {
  code: string;
  label: string;
}

export const OCR_LANGUAGES: OcrLanguageOption[] = [
  { code: 'eng', label: 'English (eng)' },
  { code: 'fra', label: 'French — Français (fra)' },
  { code: 'spa', label: 'Spanish — Español (spa)' },
  { code: 'deu', label: 'German — Deutsch (deu)' },
  { code: 'ita', label: 'Italian — Italiano (ita)' },
  { code: 'por', label: 'Portuguese — Português (por)' },
  { code: 'ara', label: 'Arabic — العربية (ara)' },
  { code: 'hin', label: 'Hindi — हिन्दी (hin)' },
  { code: 'chi_sim', label: 'Chinese Simplified — 简体中文 (chi_sim)' },
  { code: 'jpn', label: 'Japanese — 日本語 (jpn)' },
  { code: 'rus', label: 'Russian — Русский (rus)' },
];

export interface OcrWordBox {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface OcrPageOutput {
  pageNumber: number;
  imageDataUrl: string;
  imageWidth: number;
  imageHeight: number;
  text: string;
  confidence: number;
  words: OcrWordBox[];
}

export async function recognizeImageOcr(
  imageDataUrl: string,
  language = 'eng',
  onProgress?: (percent: number, statusText: string) => void
): Promise<OcrPageOutput> {
  const img = await loadImageElement(imageDataUrl);
  const worker = await Tesseract.createWorker(language, 1, {
    logger: (m) => {
      if (m.status) {
        const pct = typeof m.progress === 'number' ? Math.round(m.progress * 100) : 0;
        onProgress?.(pct, `${m.status} (${pct}%)`);
      }
    },
  });

  try {
    const { data } = await worker.recognize(imageDataUrl);
    const words: OcrWordBox[] = ((data as any).words || []).map((w: any) => ({
      text: w.text || '',
      confidence: w.confidence || 0,
      bbox: w.bbox || { x0: 0, y0: 0, x1: 0, y1: 0 },
    }));

    return {
      pageNumber: 1,
      imageDataUrl,
      imageWidth: img.width,
      imageHeight: img.height,
      text: data.text || '',
      confidence: Math.round(data.confidence || 0),
      words,
    };
  } finally {
    await worker.terminate();
  }
}

export async function recognizePdfOcr(
  pdfBuffer: ArrayBuffer | Uint8Array,
  language = 'eng',
  maxPages = 15,
  onProgress?: (percent: number, statusText: string) => void
): Promise<OcrPageOutput[]> {
  const pdf = await loadPdfJsDocument(pdfBuffer);
  const totalPages = Math.min(pdf.numPages, maxPages);
  await pdf.destroy();

  const outputs: OcrPageOutput[] = [];
  for (let p = 1; p <= totalPages; p++) {
    onProgress?.(
      Math.round(((p - 1) / totalPages) * 100),
      `Rendering PDF page ${p} of ${totalPages} for OCR...`
    );
    const rendered = await renderPdfPageToDataUrl(pdfBuffer, p, 2.0, 'image/jpeg', 0.92);
    const pageResult = await recognizeImageOcr(rendered.dataUrl, language, (subPct, subStatus) => {
      const overall = Math.round(((p - 1 + subPct / 100) / totalPages) * 100);
      onProgress?.(overall, `Page ${p}/${totalPages}: ${subStatus}`);
    });
    pageResult.pageNumber = p;
    outputs.push(pageResult);
  }

  onProgress?.(100, 'OCR recognition complete.');
  return outputs;
}

/**
 * Generates a Searchable PDF by embedding the original scanned page image
 * together with an invisible (or selectable) text layer aligned to recognized word coordinates.
 */
export async function buildSearchablePdfFromOcr(
  pages: OcrPageOutput[],
  editedFullText?: string
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator('Mahal Scan OCR Engine');
  pdfDoc.setProducer('Mahal Scan Searchable PDF');
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const p of pages) {
    const base64 = p.imageDataUrl.split(',')[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const embeddedImg = p.imageDataUrl.startsWith('data:image/png')
      ? await pdfDoc.embedPng(bytes)
      : await pdfDoc.embedJpg(bytes);

    // Scale pixels to standard PDF points (72 pt = 96 px -> 0.75)
    const pageW = Math.max(200, p.imageWidth * 0.75);
    const pageH = Math.max(200, p.imageHeight * 0.75);
    const page = pdfDoc.addPage([pageW, pageH]);

    // Draw background scan image
    page.drawImage(embeddedImg, {
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
    });

    // Overlay selectable text words at exact bounding box positions with near-zero opacity
    const scaleX = pageW / Math.max(1, p.imageWidth);
    const scaleY = pageH / Math.max(1, p.imageHeight);

    for (const w of p.words) {
      const safeWord = w.text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '').trim();
      if (!safeWord) continue;
      const boxH = Math.max(8, (w.bbox.y1 - w.bbox.y0) * scaleY);
      const x = w.bbox.x0 * scaleX;
      const y = pageH - w.bbox.y1 * scaleY;

      page.drawText(safeWord, {
        x,
        y,
        size: Math.min(36, Math.max(7, boxH * 0.85)),
        font,
        color: rgb(0, 0, 0),
        opacity: 0.01, // Invisible visually, selectable & searchable in PDF readers
      });
    }
  }

  // If user edited the extracted text manually, append a clean summary text page or metadata
  if (editedFullText && editedFullText.trim()) {
    pdfDoc.setSubject(editedFullText.trim().slice(0, 500));
  }

  return await pdfDoc.save();
}
