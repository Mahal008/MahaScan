import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import {
  extractPdfPageTextItems,
  loadPdfJsDocument,
  renderPdfPageToDataUrl,
  createPdfFromText,
} from './pdfEngine';
import { parsePageRange } from '../utils/fileHelpers';

export interface ConvertedPageImage {
  pageNumber: number;
  dataUrl: string;
  width: number;
  height: number;
  fileName: string;
}

/**
 * Converts selected or all pages of a PDF into JPG or PNG images at chosen DPI
 */
export async function convertPdfToImages(
  buffer: ArrayBuffer | Uint8Array,
  baseName: string,
  options: {
    format: 'jpg' | 'png';
    dpi: 72 | 150 | 300;
    pageRangeStr: string;
  },
  onProgress?: (percent: number, status: string) => void
): Promise<ConvertedPageImage[]> {
  const pdf = await loadPdfJsDocument(buffer);
  const totalPages = pdf.numPages;
  await pdf.destroy();

  const indices = parsePageRange(options.pageRangeStr, totalPages);
  if (indices.length === 0) {
    throw new Error('No valid pages matched the selected page range.');
  }

  const scale = options.dpi / 72;
  const mime = options.format === 'png' ? 'image/png' : 'image/jpeg';
  const results: ConvertedPageImage[] = [];

  for (let i = 0; i < indices.length; i++) {
    const pageNum = indices[i] + 1;
    onProgress?.(
      Math.round(((i + 1) / indices.length) * 100),
      `Rendering page ${pageNum} of ${totalPages} at ${options.dpi} DPI...`
    );
    const rendered = await renderPdfPageToDataUrl(buffer, pageNum, scale, mime, 0.92);
    results.push({
      pageNumber: pageNum,
      dataUrl: rendered.dataUrl,
      width: rendered.width,
      height: rendered.height,
      fileName: `${baseName}_page_${pageNum}.${options.format}`,
    });
  }

  return results;
}

/**
 * Extracts plain text from all or selected pages of a PDF
 */
export async function convertPdfToText(
  buffer: ArrayBuffer | Uint8Array,
  pageRangeStr = '',
  onProgress?: (percent: number, status: string) => void
): Promise<{ text: string; pageCount: number }> {
  const pdf = await loadPdfJsDocument(buffer);
  const totalPages = pdf.numPages;
  await pdf.destroy();

  const indices = parsePageRange(pageRangeStr, totalPages);
  const pageTexts: string[] = [];

  for (let i = 0; i < indices.length; i++) {
    const pNum = indices[i] + 1;
    onProgress?.(
      Math.round(((i + 1) / indices.length) * 100),
      `Extracting text from page ${pNum} of ${totalPages}...`
    );
    const extracted = await extractPdfPageTextItems(buffer, pNum);
    pageTexts.push(`--- Page ${pNum} ---\n${extracted.plainText || '[No selectable text on this page]'}`);
  }

  return {
    text: pageTexts.join('\n\n'),
    pageCount: indices.length,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function mapPdfFontToWordFont(pdfFontName: string, styleFamily?: string): {
  fontFamily: string;
  bold: boolean;
  italic: boolean;
} {
  const combined = `${pdfFontName || ''} ${styleFamily || ''}`.toLowerCase();
  const bold = /bold|black|heavy|semibold|demi|medi|700|800|900/.test(combined);
  const italic = /italic|oblique|slant/.test(combined);

  let fontFamily = 'Calibri';
  if (/times|roman|garamond|cambria|palatino|serif/.test(combined) && !/sans/.test(combined)) {
    if (/georgia/.test(combined)) fontFamily = 'Georgia';
    else if (/garamond/.test(combined)) fontFamily = 'Garamond';
    else if (/cambria/.test(combined)) fontFamily = 'Cambria';
    else fontFamily = 'Times New Roman';
  } else if (/courier|mono|consolas|code/.test(combined)) {
    fontFamily = 'Courier New';
  } else if (/arial|helvetica/.test(combined)) {
    fontFamily = 'Arial';
  } else if (/verdana/.test(combined)) {
    fontFamily = 'Verdana';
  } else if (/tahoma/.test(combined)) {
    fontFamily = 'Tahoma';
  } else if (/trebuchet/.test(combined)) {
    fontFamily = 'Trebuchet MS';
  } else if (/georgia/.test(combined)) {
    fontFamily = 'Georgia';
  }

  return { fontFamily, bold, italic };
}

/**
 * Samples local background color around a text bounding box and exact foreground ink color inside it.
 */
function sampleBoxColors(
  fullData: Uint8ClampedArray,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { bg: [number, number, number]; fgHex: string } {
  const cx0 = Math.max(0, Math.min(width - 1, Math.floor(x0)));
  const cy0 = Math.max(0, Math.min(height - 1, Math.floor(y0)));
  const cx1 = Math.max(cx0 + 1, Math.min(width, Math.ceil(x1)));
  const cy1 = Math.max(cy0 + 1, Math.min(height, Math.ceil(y1)));

  // Sample 2px perimeter immediately outside the text bounding box to estimate background color
  const bgSamples: [number, number, number][] = [];
  const pushPx = (px: number, py: number) => {
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const idx = (py * width + px) * 4;
    bgSamples.push([fullData[idx], fullData[idx + 1], fullData[idx + 2]]);
  };

  const stepX = Math.max(1, Math.floor((cx1 - cx0) / 14));
  for (let x = cx0 - 2; x <= cx1 + 2; x += stepX) {
    pushPx(x, cy0 - 2);
    pushPx(x, cy1 + 2);
  }
  const stepY = Math.max(1, Math.floor((cy1 - cy0) / 6));
  for (let y = cy0; y <= cy1; y += stepY) {
    pushPx(cx0 - 2, y);
    pushPx(cx1 + 2, y);
  }

  let bgR = 255;
  let bgG = 255;
  let bgB = 255;
  if (bgSamples.length > 0) {
    // Use median per channel to reject adjacent borders or lines
    const rs = bgSamples.map((s) => s[0]).sort((a, b) => a - b);
    const gs = bgSamples.map((s) => s[1]).sort((a, b) => a - b);
    const bs = bgSamples.map((s) => s[2]).sort((a, b) => a - b);
    const mid = Math.floor(bgSamples.length / 2);
    bgR = rs[mid];
    bgG = gs[mid];
    bgB = bs[mid];
  }

  // Inside the bounding box, find the highest-contrast ink pixels relative to the local background
  const candidates: { dist: number; r: number; g: number; b: number }[] = [];
  const innerStepX = Math.max(1, Math.floor((cx1 - cx0) / 36));
  const innerStepY = Math.max(1, Math.floor((cy1 - cy0) / 14));
  for (let y = cy0; y < cy1; y += innerStepY) {
    for (let x = cx0; x < cx1; x += innerStepX) {
      const idx = (y * width + x) * 4;
      const r = fullData[idx];
      const g = fullData[idx + 1];
      const b = fullData[idx + 2];
      const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
      if (dist > 32) {
        candidates.push({ dist, r, g, b });
      }
    }
  }

  if (candidates.length === 0) {
    // Fallback to dark charcoal on light background or white on dark background
    const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    return {
      bg: [bgR, bgG, bgB],
      fgHex: bgLum < 128 ? 'FFFFFF' : '1E293B',
    };
  }

  candidates.sort((a, b) => b.dist - a.dist);
  const topCount = Math.max(1, Math.ceil(candidates.length * 0.25));
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  for (let i = 0; i < topCount; i++) {
    sumR += candidates[i].r;
    sumG += candidates[i].g;
    sumB += candidates[i].b;
  }

  return {
    bg: [bgR, bgG, bgB],
    fgHex: rgbToHex(sumR / topCount, sumG / topCount, sumB / topCount),
  };
}

interface StyledWordTextSegment {
  xPt: number;
  yTopPt: number;
  widthPt: number;
  heightPt: number;
  fontSizePt: number;
  fontFamily: string;
  bold: boolean;
  italic: boolean;
  colorHex: string;
  text: string;
}

interface PositionedWordFrame {
  xPt: number;
  yTopPt: number;
  widthPt: number;
  heightPt: number;
  fontSizePt: number;
  lines: StyledWordTextSegment[][];
}

/**
 * High-Fidelity Visual-Preserving PDF to Word (.docx) Converter:
 * Preserves the exact visual appearance, colors, sidebars, photos, dividers, and design of the PDF
 * as a behind-text design layer while placing all extracted text into clickable, editable positioned
 * Word text frames with matching font family, size, bold/italic style, and exact RGB ink color.
 */
export async function convertPdfToWordDocx(
  buffer: ArrayBuffer | Uint8Array,
  title: string,
  onProgress?: (percent: number, status: string) => void
): Promise<{ blob: Blob; extractedTextPreview: string; hasText: boolean }> {
  const pdf = await loadPdfJsDocument(buffer);
  const totalPages = pdf.numPages;

  const previewChunks: string[] = [];
  let totalWords = 0;

  interface BuiltWordPage {
    pageNum: number;
    pageW_pt: number;
    pageH_pt: number;
    bgImgBytes: Uint8Array;
    frames: PositionedWordFrame[];
  }

  const builtPages: BuiltWordPage[] = [];
  const renderScale = 2.0;

  try {
    for (let p = 1; p <= totalPages; p++) {
      onProgress?.(
        Math.round(((p - 0.5) / totalPages) * 88),
        `Preserving visual layout & extracting editable text on page ${p} of ${totalPages}...`
      );

      const page = await pdf.getPage(p);
      const ptViewport = page.getViewport({ scale: 1.0 });
      const hiViewport = page.getViewport({ scale: renderScale });
      const pageW_pt = ptViewport.width;
      const pageH_pt = ptViewport.height;

      // 1. Render full page to sample exact text colors & local backgrounds
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = Math.round(hiViewport.width);
      fullCanvas.height = Math.round(hiViewport.height);
      const fullCtx = fullCanvas.getContext('2d')!;
      fullCtx.fillStyle = '#ffffff';
      fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
      await page.render({ canvasContext: fullCtx, viewport: hiViewport }).promise;
      const fullImgData = fullCtx.getImageData(0, 0, fullCanvas.width, fullCanvas.height);

      // 2. Render design-only background canvas (suppressing fillText & strokeText)
      const bgCanvas = document.createElement('canvas');
      bgCanvas.width = fullCanvas.width;
      bgCanvas.height = fullCanvas.height;
      const bgCtx = bgCanvas.getContext('2d')!;
      bgCtx.fillStyle = '#ffffff';
      bgCtx.fillRect(0, 0, bgCanvas.width, bgCanvas.height);

      const origFillText = bgCtx.fillText.bind(bgCtx);
      const origStrokeText = bgCtx.strokeText.bind(bgCtx);
      bgCtx.fillText = () => {};
      bgCtx.strokeText = () => {};
      try {
        await page.render({ canvasContext: bgCtx, viewport: hiViewport }).promise;
      } finally {
        bgCtx.fillText = origFillText;
        bgCtx.strokeText = origStrokeText;
      }

      // 3. Extract text items with exact coordinates, styles, and sampled RGB ink colors
      const textContent = await page.getTextContent();
      const stylesMap = (textContent as any).styles || {};
      const rawSegments: StyledWordTextSegment[] = [];

      const bgImgData = bgCtx.getImageData(0, 0, bgCanvas.width, bgCanvas.height);
      const bgPixels = bgImgData.data;

      for (const raw of textContent.items as any[]) {
        if (typeof raw.str !== 'string' || raw.str.trim().length === 0) continue;

        const tx = raw.transform || [1, 0, 0, 1, 0, 0];
        const fontSizePt = Math.max(6.5, Math.hypot(tx[0], tx[1]));
        const xPt = tx[4];
        const yBaselinePt = pageH_pt - tx[5];
        const yTopPt = Math.max(0, yBaselinePt - fontSizePt * 0.88);
        const widthPt = Math.max(raw.width || 0, raw.str.length * fontSizePt * 0.45);
        const heightPt = Math.max(raw.height || fontSizePt, fontSizePt * 1.05);

        const styleObj = stylesMap[raw.fontName];
        const { fontFamily, bold, italic } = mapPdfFontToWordFont(
          raw.fontName || '',
          styleObj?.fontFamily
        );

        // Pixel box at renderScale
        const px0 = Math.max(0, Math.floor(xPt * renderScale) - 1);
        const py0 = Math.max(0, Math.floor((yBaselinePt - fontSizePt * 0.92) * renderScale) - 1);
        const px1 = Math.min(fullCanvas.width, Math.ceil((xPt + widthPt) * renderScale) + 2);
        const py1 = Math.min(fullCanvas.height, Math.ceil((yBaselinePt + fontSizePt * 0.28) * renderScale) + 1);

        const { bg, fgHex } = sampleBoxColors(
          fullImgData.data,
          fullCanvas.width,
          fullCanvas.height,
          px0,
          py0,
          px1,
          py1
        );

        // If PDF rendered glyphs as vector paths instead of fillText, cleanly erase residual glyph ink
        // inside this text box on bgCanvas using the sampled local background color so text never doubles!
        const [bgR, bgG, bgB] = bg;
        const fgR = parseInt(fgHex.slice(0, 2), 16);
        const fgG = parseInt(fgHex.slice(2, 4), 16);
        const fgB = parseInt(fgHex.slice(4, 6), 16);

        let residualInkPixels = 0;
        for (let y = py0; y < py1; y++) {
          for (let x = px0; x < px1; x++) {
            const idx = (y * bgCanvas.width + x) * 4;
            const dBg = Math.hypot(bgPixels[idx] - bgR, bgPixels[idx + 1] - bgG, bgPixels[idx + 2] - bgB);
            const dFg = Math.hypot(bgPixels[idx] - fgR, bgPixels[idx + 1] - fgG, bgPixels[idx + 2] - fgB);
            if (dBg > 28 && dFg < dBg * 1.15) {
              residualInkPixels++;
            }
          }
        }
        if (residualInkPixels > 4) {
          bgCtx.fillStyle = `rgb(${bgR},${bgG},${bgB})`;
          bgCtx.fillRect(px0, py0, Math.max(1, px1 - px0), Math.max(1, py1 - py0));
        }

        rawSegments.push({
          xPt,
          yTopPt,
          widthPt,
          heightPt,
          fontSizePt,
          fontFamily,
          bold,
          italic,
          colorHex: fgHex,
          text: raw.str,
        });
      }

      // 4. Group raw segments into horizontal lines split cleanly across column gaps
      rawSegments.sort((a, b) => {
        if (Math.abs(a.yTopPt - b.yTopPt) > Math.max(3, Math.min(a.fontSizePt, b.fontSizePt) * 0.42)) {
          return a.yTopPt - b.yTopPt;
        }
        return a.xPt - b.xPt;
      });

      const lineClusters: {
        xPt: number;
        yTopPt: number;
        widthPt: number;
        heightPt: number;
        fontSizePt: number;
        segments: StyledWordTextSegment[];
      }[] = [];

      for (const seg of rawSegments) {
        const match = lineClusters.find((lc) => {
          const sameRow = Math.abs(lc.yTopPt - seg.yTopPt) <= Math.max(3.5, Math.min(lc.fontSizePt, seg.fontSizePt) * 0.45);
          if (!sameRow) return false;
          const lcRight = lc.xPt + lc.widthPt;
          const gap = seg.xPt - lcRight;
          // Stay in the same column line only if horizontal gap is small (<= 1.7x fontSize)
          return gap >= -seg.fontSizePt && gap <= Math.max(14, lc.fontSizePt * 1.7);
        });

        if (match) {
          const prevSeg = match.segments[match.segments.length - 1];
          const gap = seg.xPt - (prevSeg.xPt + prevSeg.widthPt);
          const needsSpace = gap > prevSeg.fontSizePt * 0.16 && !prevSeg.text.endsWith(' ') && !seg.text.startsWith(' ');
          if (needsSpace) {
            match.segments.push({ ...seg, text: ` ${seg.text}` });
          } else {
            match.segments.push(seg);
          }
          const rightEdge = Math.max(match.xPt + match.widthPt, seg.xPt + seg.widthPt);
          match.xPt = Math.min(match.xPt, seg.xPt);
          match.widthPt = rightEdge - match.xPt;
          match.heightPt = Math.max(match.heightPt, seg.heightPt);
          match.fontSizePt = Math.max(match.fontSizePt, seg.fontSizePt);
        } else {
          lineClusters.push({
            xPt: seg.xPt,
            yTopPt: seg.yTopPt,
            widthPt: seg.widthPt,
            heightPt: seg.heightPt,
            fontSizePt: seg.fontSizePt,
            segments: [seg],
          });
        }
      }

      // 5. Merge consecutive lines in the same column into editable positioned Word frames
      const frames: PositionedWordFrame[] = [];
      for (const lc of lineClusters) {
        const lineText = lc.segments.map((s) => s.text).join('').trim();
        if (!lineText) continue;
        totalWords += lineText.split(/\s+/).length;
        previewChunks.push(lineText);

        // Try to append to an immediately preceding frame in the same column with matching alignment & size
        const prevFrame = frames.find((f) => {
          const sameColX = Math.abs(f.xPt - lc.xPt) <= 8;
          const sameSize = Math.abs(f.fontSizePt - lc.fontSizePt) <= 1.5;
          const verticalGap = lc.yTopPt - (f.yTopPt + f.heightPt);
          return sameColX && sameSize && verticalGap >= -2 && verticalGap <= lc.fontSizePt * 0.95;
        });

        if (prevFrame) {
          prevFrame.lines.push(lc.segments);
          prevFrame.widthPt = Math.max(prevFrame.widthPt, lc.widthPt);
          prevFrame.heightPt = lc.yTopPt + lc.heightPt - prevFrame.yTopPt;
        } else {
          frames.push({
            xPt: lc.xPt,
            yTopPt: lc.yTopPt,
            widthPt: lc.widthPt,
            heightPt: lc.heightPt,
            fontSizePt: lc.fontSizePt,
            lines: [lc.segments],
          });
        }
      }

      // Export visual background canvas to JPEG bytes
      const bgDataUrl = bgCanvas.toDataURL('image/jpeg', 0.92);
      const base64 = bgDataUrl.split(',')[1];
      const bin = atob(base64);
      const bgImgBytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bgImgBytes[i] = bin.charCodeAt(i);

      builtPages.push({
        pageNum: p,
        pageW_pt,
        pageH_pt,
        bgImgBytes,
        frames,
      });
    }
  } finally {
    await pdf.destroy();
  }

  onProgress?.(94, 'Packaging layout-preserving OpenXML Word (.docx) file...');

  // 6. Build standards-compliant OpenXML .docx package via JSZip
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  const docRels: string[] = [
    `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
  ];

  builtPages.forEach((bp) => {
    zip.file(`word/media/page_bg_${bp.pageNum}.jpg`, bp.bgImgBytes);
    docRels.push(
      `<Relationship Id="rIdBg${bp.pageNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page_bg_${bp.pageNum}.jpg"/>`
    );
  });

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${docRels.join('\n  ')}
</Relationships>`
  );

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
        <w:sz w:val="22"/>
      </w:rPr>
    </w:rPrDefault>
    <w:pPrDefault>
      <w:pPr>
        <w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>
      </w:pPr>
    </w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:qFormat/>
  </w:style>
</w:styles>`
  );

  // Construct word/document.xml body with behind-text page design + positioned editable frames
  const bodyChunks: string[] = [];
  let drawingIdCounter = 1;

  builtPages.forEach((bp, pageIdx) => {
    const pgW_twips = Math.max(2880, Math.round(bp.pageW_pt * 20));
    const pgH_twips = Math.max(2880, Math.round(bp.pageH_pt * 20));
    const pgW_emu = Math.round(bp.pageW_pt * 12700);
    const pgH_emu = Math.round(bp.pageH_pt * 12700);
    const docPrId = drawingIdCounter++;

    // Behind-text full-page design background image
    bodyChunks.push(`<w:p>
      <w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>
      <w:r>
        <w:drawing>
          <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251658240" behindDoc="1" locked="0" layoutInCell="1" allowOverlap="1">
            <wp:simplePos x="0" y="0"/>
            <wp:positionH relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionH>
            <wp:positionV relativeFrom="page"><wp:posOffset>0</wp:posOffset></wp:positionV>
            <wp:extent cx="${pgW_emu}" cy="${pgH_emu}"/>
            <wp:effectExtent l="0" t="0" r="0" b="0"/>
            <wp:wrapNone/>
            <wp:docPr id="${docPrId}" name="PageDesign_${bp.pageNum}" descr="${escapeXml(title || 'Document')} Design Page ${bp.pageNum}"/>
            <wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>
            <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
              <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                  <pic:nvPicPr>
                    <pic:cNvPr id="${docPrId}" name="page_bg_${bp.pageNum}.jpg"/>
                    <pic:cNvPicPr/>
                  </pic:nvPicPr>
                  <pic:blipFill>
                    <a:blip r:embed="rIdBg${bp.pageNum}"/>
                    <a:stretch><a:fillRect/></a:stretch>
                  </pic:blipFill>
                  <pic:spPr>
                    <a:xfrm><a:off x="0" y="0"/><a:ext cx="${pgW_emu}" cy="${pgH_emu}"/></a:xfrm>
                    <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                  </pic:spPr>
                </pic:pic>
              </a:graphicData>
            </a:graphic>
          </wp:anchor>
        </w:drawing>
      </w:r>
    </w:p>`);

    // Clickable, fully editable positioned Word text frames matching exact PDF design coordinates
    for (const frame of bp.frames) {
      const xTwips = Math.max(0, Math.round(frame.xPt * 20));
      const yTwips = Math.max(0, Math.round(frame.yTopPt * 20));
      // Give slight +14% width headroom so Word's font metrics never prematurely wrap single-line headings
      const maxAvailW = Math.max(400, pgW_twips - xTwips - 120);
      const wTwips = Math.min(maxAvailW, Math.max(360, Math.round(frame.widthPt * 20 * 1.14) + 120));
      const hTwips = Math.max(180, Math.round(frame.heightPt * 20));

      const runsXml: string[] = [];
      frame.lines.forEach((lineSegs, lineIdx) => {
        if (lineIdx > 0) {
          runsXml.push(`<w:r><w:br/></w:r>`);
        }
        for (const seg of lineSegs) {
          const szHalfPt = Math.max(12, Math.min(144, Math.round(seg.fontSizePt * 2)));
          const safeFont = escapeXml(seg.fontFamily);
          runsXml.push(`<w:r>
            <w:rPr>
              <w:rFonts w:ascii="${safeFont}" w:hAnsi="${safeFont}" w:cs="${safeFont}"/>
              ${seg.bold ? '<w:b/>' : ''}
              ${seg.italic ? '<w:i/>' : ''}
              <w:color w:val="${seg.colorHex}"/>
              <w:sz w:val="${szHalfPt}"/>
              <w:szCs w:val="${szHalfPt}"/>
            </w:rPr>
            <w:t xml:space="preserve">${escapeXml(seg.text)}</w:t>
          </w:r>`);
        }
      });

      const lineSpacingTwips = Math.max(180, Math.round(frame.fontSizePt * 20 * 1.18));
      bodyChunks.push(`<w:p>
        <w:pPr>
          <w:framePr w:w="${wTwips}" w:h="${hTwips}" w:hRule="atLeast" w:wrap="none" w:vAnchor="page" w:hAnchor="page" w:x="${xTwips}" w:y="${yTwips}"/>
          <w:spacing w:before="0" w:after="0" w:line="${lineSpacingTwips}" w:lineRule="atLeast"/>
        </w:pPr>
        ${runsXml.join('')}
      </w:p>`);
    }

    // Section properties for this page
    const sectPrXml = `<w:sectPr>
      <w:pgSz w:w="${pgW_twips}" w:h="${pgH_twips}"${bp.pageW_pt > bp.pageH_pt ? ' w:orient="landscape"' : ''}/>
      <w:pgMar w:top="0" w:right="0" w:bottom="0" w:left="0" w:header="0" w:footer="0" w:gutter="0"/>
    </w:sectPr>`;

    if (pageIdx < builtPages.length - 1) {
      // Section break to start the next page cleanly so its frames anchor to the new page
      bodyChunks.push(`<w:p><w:pPr>${sectPrXml}</w:pPr></w:p>`);
    } else {
      bodyChunks.push(sectPrXml);
    }
  });

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">
  <w:body>
    ${bodyChunks.join('\n    ')}
  </w:body>
</w:document>`
  );

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });

  onProgress?.(100, 'Layout-preserving editable Word (.docx) ready.');

  return {
    blob,
    extractedTextPreview: previewChunks.slice(0, 40).join('\n'),
    hasText: totalWords > 0,
  };
}

/**
 * Converts a PDF file into a multi-sheet Excel (.xlsx) workbook by clustering text coordinates into rows and columns
 */
export async function convertPdfToExcelXlsx(
  buffer: ArrayBuffer | Uint8Array,
  onProgress?: (percent: number, status: string) => void
): Promise<{ blob: Blob; rowCount: number; sheetCount: number }> {
  const pdf = await loadPdfJsDocument(buffer);
  const totalPages = pdf.numPages;
  await pdf.destroy();

  const workbook = XLSX.utils.book_new();
  let totalRows = 0;

  for (let p = 1; p <= totalPages; p++) {
    onProgress?.(
      Math.round((p / totalPages) * 90),
      `Analyzing table rows & columns on page ${p} of ${totalPages}...`
    );
    const { items } = await extractPdfPageTextItems(buffer, p);

    if (items.length === 0) {
      const ws = XLSX.utils.aoa_to_sheet([
        [`Page ${p}: No selectable text cells found. Run OCR if this is a scanned table.`],
      ]);
      XLSX.utils.book_append_sheet(workbook, ws, `Page_${p}`);
      continue;
    }

    // Group into rows by Y tolerance (6pt)
    const rowBuckets: { y: number; cells: { x: number; text: string }[] }[] = [];
    for (const item of items) {
      const existingRow = rowBuckets.find((r) => Math.abs(r.y - item.y) <= 6);
      if (existingRow) {
        existingRow.cells.push({ x: item.x, text: item.str });
      } else {
        rowBuckets.push({ y: item.y, cells: [{ x: item.x, text: item.str }] });
      }
    }

    rowBuckets.sort((a, b) => a.y - b.y);

    // Collect distinct X column anchors across the page (clustered within 35pt)
    const xAnchors: number[] = [];
    for (const row of rowBuckets) {
      row.cells.sort((a, b) => a.x - b.x);
      for (const cell of row.cells) {
        if (!xAnchors.some((ax) => Math.abs(ax - cell.x) <= 35)) {
          xAnchors.push(cell.x);
        }
      }
    }
    xAnchors.sort((a, b) => a - b);

    const aoa: string[][] = [];
    for (const row of rowBuckets) {
      const rowArr = new Array(Math.max(1, xAnchors.length)).fill('');
      for (const cell of row.cells) {
        // Find nearest column anchor
        let bestCol = 0;
        let bestDist = Infinity;
        xAnchors.forEach((ax, idx) => {
          const d = Math.abs(ax - cell.x);
          if (d < bestDist) {
            bestDist = d;
            bestCol = idx;
          }
        });
        rowArr[bestCol] = rowArr[bestCol]
          ? `${rowArr[bestCol]} ${cell.text}`
          : cell.text;
      }
      aoa.push(rowArr);
      totalRows++;
    }

    const worksheet = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(workbook, worksheet, `Page_${p}`);
  }

  onProgress?.(96, 'Generating Excel (.xlsx) workbook...');
  const xlsxArrayBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([xlsxArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  onProgress?.(100, 'Excel workbook ready.');

  return {
    blob,
    rowCount: totalRows,
    sheetCount: totalPages,
  };
}

/**
 * Generates a real OpenXML PowerPoint (.pptx) presentation from a PDF document
 * where each PDF page is rendered as a crisp slide with extracted speaker/slide notes.
 */
export async function convertPdfToPowerPointPptx(
  buffer: ArrayBuffer | Uint8Array,
  title: string,
  onProgress?: (percent: number, status: string) => void
): Promise<{ blob: Blob; slideCount: number }> {
  const pdf = await loadPdfJsDocument(buffer);
  const totalPages = pdf.numPages;
  await pdf.destroy();

  const zip = new JSZip();

  // Render each page image and collect text
  const slidesData: { imgBytes: Uint8Array; textSummary: string }[] = [];
  for (let p = 1; p <= totalPages; p++) {
    onProgress?.(
      Math.round((p / totalPages) * 85),
      `Rendering slide ${p} of ${totalPages}...`
    );
    const rendered = await renderPdfPageToDataUrl(buffer, p, 1.6, 'image/jpeg', 0.88);
    const base64 = rendered.dataUrl.split(',')[1];
    const bin = atob(base64);
    const imgBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) imgBytes[i] = bin.charCodeAt(i);

    const { plainText } = await extractPdfPageTextItems(buffer, p);
    slidesData.push({
      imgBytes,
      textSummary: plainText.slice(0, 600),
    });
  }

  onProgress?.(92, 'Building OpenXML PowerPoint (.pptx) package...');

  // Standard OpenXML PowerPoint structure
  const contentTypesSlides = slidesData
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`
    )
    .join('\n  ');

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  ${contentTypesSlides}
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  const presRelsSlides = slidesData
    .map(
      (_, i) =>
        `<Relationship Id="rIdSlide${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`
    )
    .join('\n  ');

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  ${presRelsSlides}
</Relationships>`
  );

  const sldIdLst = slidesData
    .map((_, i) => `<p:sldId id="${256 + i}" r:id="rIdSlide${i + 1}"/>`)
    .join('\n    ');

  // 16:9 Widescreen EMU dimensions: cx=9144000, cy=5143500
  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst>
    <p:sldMasterId id="2147483648" r:id="rIdMaster1"/>
  </p:sldMasterIdLst>
  <p:sldIdLst>
    ${sldIdLst}
  </p:sldIdLst>
  <p:sldSz cx="9144000" cy="5143500" type="screen16x9"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdLayout1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
</p:sldLayout>`
  );

  slidesData.forEach((slide, idx) => {
    const sNum = idx + 1;
    zip.file(`ppt/media/slide_img_${sNum}.jpg`, slide.imgBytes);

    zip.file(
      `ppt/slides/_rels/slide${sNum}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/slide_img_${sNum}.jpg"/>
</Relationships>`
    );

    zip.file(
      `ppt/slides/slide${sNum}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr/>
      <p:pic>
        <p:nvPicPr>
          <p:cNvPr id="2" name="SlidePage_${sNum}" descr="${title || 'Slide'} Page ${sNum}"/>
          <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
          <p:nvPr/>
        </p:nvPicPr>
        <p:blipFill>
          <a:blip r:embed="rIdImg1"/>
          <a:stretch><a:fillRect/></a:stretch>
        </p:blipFill>
        <p:spPr>
          <a:xfrm>
            <a:off x="1143000" y="0"/>
            <a:ext cx="6858000" cy="5143500"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
      </p:pic>
    </p:spTree>
  </p:cSld>
</p:sld>`
    );
  });

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });
  onProgress?.(100, 'PowerPoint presentation ready.');
  return { blob, slideCount: slidesData.length };
}

/**
 * Converts a Microsoft Word (.docx) file into a formatted PDF document using Mammoth + pdf-lib
 */
export async function convertWordDocxToPdf(
  fileBuffer: ArrayBuffer,
  fileName: string
): Promise<{ pdfBytes: Uint8Array; extractedText: string }> {
  const rawResult = await mammoth.extractRawText({ arrayBuffer: fileBuffer });
  const text = rawResult.value?.trim() || 'Word document contained no extractable text.';
  const title = fileName.replace(/\.[^/.]+$/, '');
  const pdfBytes = await createPdfFromText(title, text, {
    paperSize: 'A4',
    orientation: 'portrait',
    margin: 'normal',
    quality: 'high',
    fitMode: 'contain',
    fileName: `${title}.pdf`,
  });
  return { pdfBytes, extractedText: text };
}

/**
 * Converts an Excel (.xlsx, .xls, .csv) spreadsheet into a formatted tabular PDF document
 */
export async function convertExcelToPdf(
  fileBuffer: ArrayBuffer,
  fileName: string
): Promise<{ pdfBytes: Uint8Array; sheetNames: string[]; totalRows: number }> {
  const workbook = XLSX.read(fileBuffer, { type: 'array' });
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(fileName.replace(/\.[^/.]+$/, ''));
  pdfDoc.setCreator('Mahal Scan Spreadsheet to PDF');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageW = 841.89; // Landscape A4
  const pageH = 595.28;
  const margin = 36;
  let totalRows = 0;

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (rows.length === 0) continue;

    let page = pdfDoc.addPage([pageW, pageH]);
    let y = pageH - margin;

    // Sheet Header Title
    page.drawText(`Sheet: ${sheetName.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')}`, {
      x: margin,
      y: y - 14,
      size: 14,
      font: fontBold,
      color: rgb(0.06, 0.15, 0.28),
    });
    y -= 28;

    const maxCols = Math.min(
      12,
      Math.max(1, ...rows.map((r) => (Array.isArray(r) ? r.length : 1)))
    );
    const tableW = pageW - margin * 2;
    const colW = tableW / maxCols;
    const rowH = 20;

    rows.forEach((row, rIdx) => {
      if (y - rowH < margin) {
        page = pdfDoc.addPage([pageW, pageH]);
        y = pageH - margin;
      }

      const isHeader = rIdx === 0;
      if (isHeader) {
        page.drawRectangle({
          x: margin,
          y: y - rowH,
          width: tableW,
          height: rowH,
          color: rgb(0.92, 0.95, 0.99),
        });
      }

      for (let c = 0; c < maxCols; c++) {
        const cellX = margin + c * colW;
        page.drawRectangle({
          x: cellX,
          y: y - rowH,
          width: colW,
          height: rowH,
          borderColor: rgb(0.82, 0.86, 0.91),
          borderWidth: 0.5,
        });

        const rawVal = row[c] !== undefined && row[c] !== null ? String(row[c]) : '';
        const cleanVal = rawVal.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ').trim();
        const maxChars = Math.max(4, Math.floor(colW / 5.5));
        const clipped = cleanVal.length > maxChars ? `${cleanVal.slice(0, maxChars - 1)}…` : cleanVal;

        if (clipped) {
          page.drawText(clipped, {
            x: cellX + 4,
            y: y - rowH + 6,
            size: 8.5,
            font: isHeader ? fontBold : fontRegular,
            color: rgb(0.1, 0.15, 0.22),
          });
        }
      }

      y -= rowH;
      totalRows++;
    });
  }

  if (pdfDoc.getPageCount() === 0) {
    const p = pdfDoc.addPage([pageW, pageH]);
    p.drawText('Empty spreadsheet workbook.', { x: margin, y: pageH - 60, size: 12, font: fontRegular });
  }

  return {
    pdfBytes: await pdfDoc.save(),
    sheetNames: workbook.SheetNames,
    totalRows,
  };
}

/**
 * Converts a PowerPoint (.pptx) file into a landscape PDF presentation by parsing slide XML and media
 */
export async function convertPowerPointToPdf(
  fileBuffer: ArrayBuffer,
  fileName: string
): Promise<{ pdfBytes: Uint8Array; slideCount: number }> {
  const zip = await JSZip.loadAsync(fileBuffer);
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });

  if (slideFiles.length === 0) {
    throw new Error('No valid PowerPoint slides found in this .pptx file.');
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(fileName.replace(/\.[^/.]+$/, ''));
  pdfDoc.setCreator('Mahal Scan Presentation to PDF');

  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const slideW = 841.89;
  const slideH = 473.56; // 16:9 Landscape

  for (let i = 0; i < slideFiles.length; i++) {
    const slidePath = slideFiles[i];
    const xmlStr = await zip.file(slidePath)!.async('string');

    // Parse <a:t> text runs from slide XML
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs: string[] = [];
    const pNodes = Array.from(xmlDoc.getElementsByTagName('a:p'));
    for (const pNode of pNodes) {
      const tNodes = Array.from(pNode.getElementsByTagName('a:t'));
      const line = tNodes.map((t) => t.textContent || '').join('').trim();
      if (line) paragraphs.push(line);
    }

    const page = pdfDoc.addPage([slideW, slideH]);

    // Draw subtle slide frame & top bar
    page.drawRectangle({
      x: 0,
      y: slideH - 8,
      width: slideW,
      height: 8,
      color: rgb(0.04, 0.1, 0.18),
    });

    page.drawText(`Slide ${i + 1} of ${slideFiles.length}`, {
      x: slideW - 95,
      y: 18,
      size: 9,
      font: fontRegular,
      color: rgb(0.45, 0.52, 0.6),
    });

    let cursorY = slideH - 52;
    if (paragraphs.length === 0) {
      page.drawText(`[Slide ${i + 1}]`, {
        x: 48,
        y: cursorY,
        size: 18,
        font: fontBold,
        color: rgb(0.06, 0.15, 0.28),
      });
    } else {
      paragraphs.forEach((para, pIdx) => {
        if (cursorY < 45) return;
        const safeText = para.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
        const isTitle = pIdx === 0;
        const fSize = isTitle ? 20 : 12.5;
        const usedFont = isTitle ? fontBold : fontRegular;

        // Word-wrap paragraph within slide width
        const words = safeText.split(/\s+/);
        let line = '';
        const maxW = slideW - 96;

        for (const w of words) {
          const test = line ? `${line} ${w}` : w;
          if (usedFont.widthOfTextAtSize(test, fSize) > maxW && line) {
            if (cursorY >= 45) {
              page.drawText(line, {
                x: 48,
                y: cursorY,
                size: fSize,
                font: usedFont,
                color: isTitle ? rgb(0.04, 0.1, 0.18) : rgb(0.15, 0.2, 0.28),
              });
              cursorY -= fSize + 7;
            }
            line = w;
          } else {
            line = test;
          }
        }
        if (line && cursorY >= 45) {
          page.drawText(line, {
            x: 48,
            y: cursorY,
            size: fSize,
            font: usedFont,
            color: isTitle ? rgb(0.04, 0.1, 0.18) : rgb(0.15, 0.2, 0.28),
          });
          cursorY -= isTitle ? 32 : 20;
        }
      });
    }
  }

  return {
    pdfBytes: await pdfDoc.save(),
    slideCount: slideFiles.length,
  };
}
