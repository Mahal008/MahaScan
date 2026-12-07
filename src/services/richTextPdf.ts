import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { PaperSize, PdfExportSettings } from '../types';

export interface FontOption {
  label: string;
  cssFamily: string;
  category: 'Serif' | 'Sans-Serif' | 'Monospace' | 'Display';
}

export const RICH_TEXT_FONTS: FontOption[] = [
  { label: 'Times New Roman', cssFamily: '"Times New Roman", Times, serif', category: 'Serif' },
  { label: 'Arial', cssFamily: 'Arial, Helvetica, sans-serif', category: 'Sans-Serif' },
  { label: 'Calibri', cssFamily: 'Calibri, "Segoe UI", Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Georgia', cssFamily: 'Georgia, serif', category: 'Serif' },
  { label: 'Cambria', cssFamily: 'Cambria, Georgia, serif', category: 'Serif' },
  { label: 'Garamond', cssFamily: 'Garamond, "Crimson Pro", Georgia, serif', category: 'Serif' },
  { label: 'Verdana', cssFamily: 'Verdana, Geneva, sans-serif', category: 'Sans-Serif' },
  { label: 'Tahoma', cssFamily: 'Tahoma, Geneva, sans-serif', category: 'Sans-Serif' },
  { label: 'Trebuchet MS', cssFamily: '"Trebuchet MS", Helvetica, sans-serif', category: 'Sans-Serif' },
  { label: 'Helvetica', cssFamily: 'Helvetica, Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Palatino Linotype', cssFamily: '"Palatino Linotype", "Book Antiqua", Palatino, serif', category: 'Serif' },
  { label: 'Courier New', cssFamily: '"Courier New", Courier, monospace', category: 'Monospace' },
  { label: 'Inter', cssFamily: '"Inter", system-ui, sans-serif', category: 'Sans-Serif' },
  { label: 'Roboto', cssFamily: '"Roboto", Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Open Sans', cssFamily: '"Open Sans", Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Lato', cssFamily: '"Lato", Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Montserrat', cssFamily: '"Montserrat", Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Poppins', cssFamily: '"Poppins", Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Raleway', cssFamily: '"Raleway", Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Source Sans 3', cssFamily: '"Source Sans 3", Arial, sans-serif', category: 'Sans-Serif' },
  { label: 'Merriweather', cssFamily: '"Merriweather", Georgia, serif', category: 'Serif' },
  { label: 'Lora', cssFamily: '"Lora", Georgia, serif', category: 'Serif' },
  { label: 'PT Serif', cssFamily: '"PT Serif", Georgia, serif', category: 'Serif' },
  { label: 'Playfair Display', cssFamily: '"Playfair Display", Georgia, serif', category: 'Display' },
  { label: 'Libre Baskerville', cssFamily: '"Libre Baskerville", Georgia, serif', category: 'Serif' },
  { label: 'Crimson Pro', cssFamily: '"Crimson Pro", Garamond, serif', category: 'Serif' },
  { label: 'Oswald', cssFamily: '"Oswald", Impact, sans-serif', category: 'Display' },
];

export const RICH_TEXT_FONT_SIZES: number[] = [
  8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 26, 28, 32, 36, 42, 48, 60, 72,
];

const PAPER_DIMENSIONS_PT: Record<Exclude<PaperSize, 'Fit'>, [number, number]> = {
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612, 792],
  Legal: [612, 1008],
};

const MARGIN_VALUES_PT: Record<PdfExportSettings['margin'], number> = {
  none: 18,
  small: 28,
  normal: 44,
  large: 64,
};

export interface RichTextDefaultStyle {
  fontFamily: string;
  fontSizePt: number;
  color: string;
  titleFontFamily?: string;
  titleSizePt?: number;
  titleBold?: boolean;
  titleItalic?: boolean;
}

interface ParsedRichRun {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  fontFamily: string;
  fontSizePt: number;
  color: string;
}

interface ParsedRichParagraph {
  align: 'left' | 'center' | 'right' | 'justify';
  runs: ParsedRichRun[];
}

function parseFontSizeToPt(rawSize: string | undefined, fallbackPt: number): number {
  if (!rawSize) return fallbackPt;
  const trimmed = rawSize.trim().toLowerCase();
  if (trimmed.endsWith('pt')) {
    const v = parseFloat(trimmed);
    return isNaN(v) ? fallbackPt : Math.max(6, Math.min(96, v));
  }
  if (trimmed.endsWith('px')) {
    const v = parseFloat(trimmed) * 0.75;
    return isNaN(v) ? fallbackPt : Math.max(6, Math.min(96, v));
  }
  const num = parseFloat(trimmed);
  if (!isNaN(num)) {
    if (num >= 1 && num <= 7 && !trimmed.includes('.')) {
      const legacyMap: Record<number, number> = { 1: 8, 2: 10, 3: 12, 4: 14, 5: 18, 6: 24, 7: 36 };
      return legacyMap[num] || fallbackPt;
    }
    return Math.max(6, Math.min(96, num));
  }
  return fallbackPt;
}

function parseRichHtmlToParagraphs(
  html: string,
  defaults: RichTextDefaultStyle
): ParsedRichParagraph[] {
  const container = document.createElement('div');
  container.innerHTML = html || '';

  const paragraphs: ParsedRichParagraph[] = [];

  const createEmptyPara = (align: ParsedRichParagraph['align'] = 'left'): ParsedRichParagraph => ({
    align,
    runs: [],
  });

  let currentPara = createEmptyPara('left');

  const flushPara = () => {
    paragraphs.push(currentPara);
    currentPara = createEmptyPara('left');
  };

  interface StyleState {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    fontFamily: string;
    fontSizePt: number;
    color: string;
    align: ParsedRichParagraph['align'];
  }

  const walk = (node: Node, state: StyleState) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = (node.textContent || '').replace(/\u200B/g, '').replace(/\u00A0/g, ' ');
      if (raw.length > 0) {
        currentPara.align = state.align;
        currentPara.runs.push({
          text: raw,
          bold: state.bold,
          italic: state.italic,
          underline: state.underline,
          fontFamily: state.fontFamily,
          fontSizePt: state.fontSizePt,
          color: state.color,
        });
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toUpperCase();

    if (tag === 'BR') {
      flushPara();
      return;
    }

    const nextState: StyleState = { ...state };

    if (tag === 'B' || tag === 'STRONG') nextState.bold = true;
    if (tag === 'I' || tag === 'EM') nextState.italic = true;
    if (tag === 'U') nextState.underline = true;

    const st = el.style;
    if (st) {
      if (st.fontWeight) {
        if (st.fontWeight === 'bold' || st.fontWeight === 'bolder' || parseInt(st.fontWeight, 10) >= 600) {
          nextState.bold = true;
        } else if (st.fontWeight === 'normal' || parseInt(st.fontWeight, 10) <= 400) {
          nextState.bold = false;
        }
      }
      if (st.fontStyle) {
        if (st.fontStyle === 'italic' || st.fontStyle === 'oblique') nextState.italic = true;
        else if (st.fontStyle === 'normal') nextState.italic = false;
      }
      if (st.textDecoration && st.textDecoration.includes('underline')) {
        nextState.underline = true;
      }
      if (st.fontFamily) {
        nextState.fontFamily = st.fontFamily;
      }
      if (st.fontSize) {
        nextState.fontSizePt = parseFontSizeToPt(st.fontSize, nextState.fontSizePt);
      }
      if (st.color) {
        nextState.color = st.color;
      }
      if (st.textAlign && ['left', 'center', 'right', 'justify'].includes(st.textAlign)) {
        nextState.align = st.textAlign as ParsedRichParagraph['align'];
      }
    }

    if (tag === 'FONT') {
      const face = el.getAttribute('face');
      const sz = el.getAttribute('size');
      const clr = el.getAttribute('color');
      if (face) nextState.fontFamily = face;
      if (sz) nextState.fontSizePt = parseFontSizeToPt(sz, nextState.fontSizePt);
      if (clr) nextState.color = clr;
    }

    const dataSize = el.getAttribute('data-font-size-pt');
    if (dataSize) {
      const v = parseFloat(dataSize);
      if (!isNaN(v)) nextState.fontSizePt = Math.max(6, Math.min(96, v));
    }

    const isBlock = ['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'LI', 'BLOCKQUOTE'].includes(tag);
    if (isBlock && currentPara.runs.length > 0) {
      flushPara();
    }
    if (isBlock) {
      currentPara.align = nextState.align;
    }

    if (tag === 'LI') {
      currentPara.runs.push({
        text: '• ',
        bold: true,
        italic: false,
        underline: false,
        fontFamily: nextState.fontFamily,
        fontSizePt: nextState.fontSizePt,
        color: nextState.color,
      });
    }

    Array.from(el.childNodes).forEach((child) => walk(child, nextState));

    if (isBlock) {
      flushPara();
    }
  };

  walk(container, {
    bold: false,
    italic: false,
    underline: false,
    fontFamily: defaults.fontFamily,
    fontSizePt: defaults.fontSizePt,
    color: defaults.color,
    align: 'left',
  });

  if (currentPara.runs.length > 0) {
    paragraphs.push(currentPara);
  }

  return paragraphs;
}

/**
 * Generates a crisp, paginated multi-page PDF preserving all 27 rich fonts,
 * partial-selection Bold, Italic, Underline, exact font sizes (8pt-72pt),
 * colors, alignment, and an invisible searchable text layer.
 */
export async function createPdfFromRichText(
  title: string,
  richHtml: string,
  defaults: RichTextDefaultStyle,
  settings: PdfExportSettings
): Promise<Uint8Array> {
  if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
    try {
      await (document as any).fonts.ready;
    } catch {
      // continue cleanly
    }
  }

  const paperKey = settings.paperSize === 'Fit' ? 'A4' : settings.paperSize;
  const [stdW, stdH] = PAPER_DIMENSIONS_PT[paperKey];
  const isLandscape = settings.orientation === 'landscape';
  const pageW = isLandscape ? stdH : stdW;
  const pageH = isLandscape ? stdW : stdH;
  const margin = MARGIN_VALUES_PT[settings.margin];
  const maxContentW = pageW - margin * 2;

  const scale = 3.0; // Crisp 216 DPI typography

  const createPageCanvas = () => {
    const c = document.createElement('canvas');
    c.width = Math.round(pageW * scale);
    c.height = Math.round(pageH * scale);
    const ctx = c.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageW, pageH);
    ctx.textBaseline = 'alphabetic';
    return { canvas: c, ctx };
  };

  interface PageRecord {
    canvas: HTMLCanvasElement;
    searchableLines: { text: string; x: number; yTop: number; fontSize: number }[];
  }

  const pages: PageRecord[] = [];
  let active = createPageCanvas();
  let activeSearchLines: PageRecord['searchableLines'] = [];
  let cursorY = margin;

  const commitAndNewPage = () => {
    pages.push({ canvas: active.canvas, searchableLines: activeSearchLines });
    active = createPageCanvas();
    activeSearchLines = [];
    cursorY = margin;
  };

  const makeCtxFont = (run: Pick<ParsedRichRun, 'italic' | 'bold' | 'fontSizePt' | 'fontFamily'>) =>
    `${run.italic ? 'italic ' : ''}${run.bold ? 'bold ' : ''}${run.fontSizePt}px ${run.fontFamily}`;

  // Parse both Rich Title Heading and Rich Document Body with full styling support
  const titleDefaults: RichTextDefaultStyle = {
    fontFamily: defaults.titleFontFamily || defaults.fontFamily,
    fontSizePt: defaults.titleSizePt || 18,
    color: '#0a192f',
  };
  const titleParagraphs = title.trim()
    ? parseRichHtmlToParagraphs(title, titleDefaults).filter((p) => p.runs.length > 0)
    : [];
  const bodyParagraphs = parseRichHtmlToParagraphs(richHtml, defaults);

  const paragraphs: ParsedRichParagraph[] = [
    ...titleParagraphs,
    ...(titleParagraphs.length > 0 ? [{ align: 'left' as const, runs: [] }] : []),
    ...bodyParagraphs,
  ];

  // Extract plain document title for PDF metadata
  const tmpTitleDiv = document.createElement('div');
  tmpTitleDiv.innerHTML = title || '';
  const plainTitleMeta = (tmpTitleDiv.textContent || '').replace(/\u200B/g, '').trim();

  interface StyledToken {
    text: string;
    run: ParsedRichRun;
    width: number;
  }

  for (const para of paragraphs) {
    if (para.runs.length === 0) {
      cursorY += defaults.fontSizePt * 0.9;
      if (cursorY > pageH - margin) {
        commitAndNewPage();
      }
      continue;
    }

    const tokens: StyledToken[] = [];
    for (const run of para.runs) {
      active.ctx.font = makeCtxFont(run);
      const pieces = run.text.split(/(\s+)/).filter((p) => p.length > 0);
      for (const piece of pieces) {
        const w = active.ctx.measureText(piece).width;
        tokens.push({ text: piece, run, width: w });
      }
    }

    const wrappedLines: StyledToken[][] = [];
    let currentLine: StyledToken[] = [];
    let currentLineW = 0;

    for (const tok of tokens) {
      const isSpace = /^\s+$/.test(tok.text);
      if (currentLine.length === 0 && isSpace) continue;

      if (currentLineW + tok.width > maxContentW && currentLine.length > 0 && !isSpace) {
        while (currentLine.length > 0 && /^\s+$/.test(currentLine[currentLine.length - 1].text)) {
          currentLine.pop();
        }
        wrappedLines.push(currentLine);
        currentLine = [tok];
        currentLineW = tok.width;
      } else {
        currentLine.push(tok);
        currentLineW += tok.width;
      }
    }
    if (currentLine.length > 0) {
      wrappedLines.push(currentLine);
    }

    for (const lineTokens of wrappedLines) {
      const maxFontInLine = Math.max(
        defaults.fontSizePt,
        ...lineTokens.map((t) => t.run.fontSizePt)
      );
      const lineHeight = maxFontInLine * 1.44;

      if (cursorY + lineHeight > pageH - margin) {
        commitAndNewPage();
      }

      const totalLineW = lineTokens.reduce((acc, t) => acc + t.width, 0);
      let drawX = margin;
      if (para.align === 'center') {
        drawX = margin + Math.max(0, (maxContentW - totalLineW) / 2);
      } else if (para.align === 'right') {
        drawX = margin + Math.max(0, maxContentW - totalLineW);
      }

      const baselineY = cursorY + maxFontInLine;

      for (const tok of lineTokens) {
        active.ctx.font = makeCtxFont(tok.run);
        active.ctx.fillStyle = tok.run.color || '#1e293b';
        active.ctx.fillText(tok.text, drawX, baselineY);

        if (tok.run.underline && tok.text.trim().length > 0) {
          active.ctx.strokeStyle = tok.run.color || '#1e293b';
          active.ctx.lineWidth = Math.max(0.8, tok.run.fontSizePt / 14);
          active.ctx.beginPath();
          active.ctx.moveTo(drawX, baselineY + 2);
          active.ctx.lineTo(drawX + tok.width, baselineY + 2);
          active.ctx.stroke();
        }
        drawX += tok.width;
      }

      const plainLineStr = lineTokens.map((t) => t.text).join('').trim();
      if (plainLineStr) {
        activeSearchLines.push({
          text: plainLineStr,
          x: margin,
          yTop: cursorY,
          fontSize: maxFontInLine,
        });
      }

      cursorY += lineHeight;
    }

    cursorY += defaults.fontSizePt * 0.35;
  }

  pages.push({ canvas: active.canvas, searchableLines: activeSearchLines });

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(plainTitleMeta || 'Mahal Scan Document');
  pdfDoc.setCreator('Mahal Scan Rich PDF Studio');
  const searchFont = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const pRec of pages) {
    const jpgDataUrl = pRec.canvas.toDataURL('image/jpeg', 0.94);
    const base64 = jpgDataUrl.split(',')[1];
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const embedded = await pdfDoc.embedJpg(bytes);
    const pdfPage = pdfDoc.addPage([pageW, pageH]);
    pdfPage.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pageW,
      height: pageH,
    });

    for (const sl of pRec.searchableLines) {
      const safe = sl.text.replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
      if (!safe.trim()) continue;
      pdfPage.drawText(safe, {
        x: sl.x,
        y: Math.max(10, pageH - sl.yTop - sl.fontSize),
        size: Math.max(8, sl.fontSize),
        font: searchFont,
        color: rgb(0, 0, 0),
        opacity: 0.01,
      });
    }
  }

  return await pdfDoc.save();
}
