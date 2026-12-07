import React, { useState, useRef, useEffect } from 'react';
import {
  FilePlus,
  Upload,
  Image as ImageIcon,
  FileText,
  RotateCw,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Check,
  RefreshCw,
  Crop,
  Plus,
  X,
  FileSpreadsheet,
  Presentation,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Minus,
} from 'lucide-react';
import { PdfExportSettings } from '../types';
import {
  createPdfFromImages,
  createPdfFromText,
  mergePdfBuffers,
  renderPdfPageToDataUrl,
} from '../services/pdfEngine';
import {
  RICH_TEXT_FONTS,
  RICH_TEXT_FONT_SIZES,
  createPdfFromRichText,
} from '../services/richTextPdf';
import {
  convertWordDocxToPdf,
  convertExcelToPdf,
  convertPowerPointToPdf,
} from '../services/conversionEngine';
import {
  downloadUint8Array,
  formatBytes,
  readFileAsArrayBuffer,
  readFileAsDataUrl,
  sanitizeFileName,
} from '../utils/fileHelpers';
import { loadImageElement } from '../services/imageProcessing';
import { recordRecentTool } from '../data/toolsCatalog';

interface CreatePdfPageItem {
  id: string;
  name: string;
  kind: 'image' | 'pdf-bytes';
  dataUrl?: string;
  pdfBytes?: Uint8Array;
  previewUrl: string;
  rotation: number;
  cropPercent: number; // 0, 5, 10, 15% uniform border trim for images
}

export const CreatePdfPage: React.FC = () => {
  const [mode, setMode] = useState<'files' | 'text'>('files');
  const [items, setItems] = useState<CreatePdfPageItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Rich Text to PDF mode state (supports independent per-selection & cursor-forward styling in both Title and Body)
  const BASE_FONT_FAMILY = RICH_TEXT_FONTS[0].cssFamily; // Times New Roman base default
  const [titleHtml, setTitleHtml] = useState('<b>Executive Document Summary</b>');
  const [richHtml, setRichHtml] = useState(
    '<p>Enter or paste your document text here to generate a formatted, multi-page PDF document.</p><p>Highlight any text or place your cursor where you want to type—then pick a font size (e.g., 10pt, 12pt, 14pt), choose from <b>27 professional fonts</b>, or toggle <b>Bold</b>, <i>Italic</i>, and <u>Underline</u>. Formatting works on both the <b>Document Title Heading</b> and the <b>Document Body</b>.</p>'
  );
  const [selectedFontFamily, setSelectedFontFamily] = useState<string>(BASE_FONT_FAMILY);
  const [selectedFontSizePt, setSelectedFontSizePt] = useState<number>(12);
  const [selectedTextColor, setSelectedTextColor] = useState<string>('#1e293b');
  const [activeBold, setActiveBold] = useState<boolean>(false);
  const [activeItalic, setActiveItalic] = useState<boolean>(false);
  const [activeUnderline, setActiveUnderline] = useState<boolean>(false);
  const [activeEditorLabel, setActiveEditorLabel] = useState<'title' | 'body'>('body');

  const titleEditorRef = useRef<HTMLDivElement | null>(null);
  const richEditorRef = useRef<HTMLDivElement | null>(null);
  const activeTargetRef = useRef<'title' | 'body'>('body');
  const savedRangeRef = useRef<Range | null>(null);
  const titleInitializedRef = useRef<boolean>(false);
  const editorInitializedRef = useRef<boolean>(false);

  // PDF Export Settings
  const [settings, setSettings] = useState<PdfExportSettings>({
    paperSize: 'A4',
    orientation: 'portrait',
    margin: 'small',
    quality: 'high',
    fitMode: 'contain',
    fileName: 'Mahal_Scan_Created_PDF',
  });

  // Processing & Live PDF Preview state
  const [isGenerating, setIsGenerating] = useState(false);
  const [generatedPdfBytes, setGeneratedPdfBytes] = useState<Uint8Array | null>(null);
  const [previewImages, setPreviewImages] = useState<string[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    recordRecentTool('create-pdf');
  }, []);

  useEffect(() => {
    if (mode === 'text') {
      if (titleEditorRef.current && (!titleInitializedRef.current || !titleEditorRef.current.innerHTML.trim())) {
        titleEditorRef.current.innerHTML = titleHtml;
        titleInitializedRef.current = true;
      }
      if (richEditorRef.current && (!editorInitializedRef.current || !richEditorRef.current.innerHTML.trim())) {
        richEditorRef.current.innerHTML = richHtml;
        editorInitializedRef.current = true;
      }
    }
  }, [mode]);

  const getActiveEditorElement = (): HTMLDivElement | null => {
    return activeTargetRef.current === 'title' ? titleEditorRef.current : richEditorRef.current;
  };

  const syncHtmlState = () => {
    if (titleEditorRef.current) setTitleHtml(titleEditorRef.current.innerHTML);
    if (richEditorRef.current) setRichHtml(richEditorRef.current.innerHTML);
  };

  const syncToolbarStateFromSelection = (targetHint?: 'title' | 'body') => {
    if (targetHint) {
      activeTargetRef.current = targetHint;
      setActiveEditorLabel(targetHint);
    }

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const anchorNode = sel.anchorNode;
      if (anchorNode && titleEditorRef.current?.contains(anchorNode)) {
        activeTargetRef.current = 'title';
        setActiveEditorLabel('title');
        savedRangeRef.current = sel.getRangeAt(0).cloneRange();
      } else if (anchorNode && richEditorRef.current?.contains(anchorNode)) {
        activeTargetRef.current = 'body';
        setActiveEditorLabel('body');
        savedRangeRef.current = sel.getRangeAt(0).cloneRange();
      }

      // Inspect computed typography at the cursor so the toolbar reflects current text size & font
      const anchorEl =
        anchorNode?.nodeType === Node.ELEMENT_NODE
          ? (anchorNode as HTMLElement)
          : anchorNode?.parentElement;

      if (
        anchorEl &&
        (titleEditorRef.current?.contains(anchorEl) || richEditorRef.current?.contains(anchorEl))
      ) {
        const computed = window.getComputedStyle(anchorEl);
        const dataPt = anchorEl.closest('[data-font-size-pt]')?.getAttribute('data-font-size-pt');
        if (dataPt && !isNaN(parseFloat(dataPt))) {
          setSelectedFontSizePt(Math.round(parseFloat(dataPt)));
        } else if (computed.fontSize) {
          const pxVal = parseFloat(computed.fontSize);
          if (!isNaN(pxVal) && pxVal > 0) {
            setSelectedFontSizePt(Math.max(8, Math.min(72, Math.round(pxVal * 0.75))));
          }
        }
        const matchedFont = RICH_TEXT_FONTS.find((f) =>
          computed.fontFamily.toLowerCase().includes(f.label.toLowerCase())
        );
        if (matchedFont) {
          setSelectedFontFamily(matchedFont.cssFamily);
        }
      }
    }

    try {
      setActiveBold(document.queryCommandState('bold'));
      setActiveItalic(document.queryCommandState('italic'));
      setActiveUnderline(document.queryCommandState('underline'));
    } catch {
      // ignore if unsupported
    }
  };

  const restoreEditorSelection = (): { sel: Selection | null; editor: HTMLDivElement | null } => {
    const editor = getActiveEditorElement();
    if (!editor) return { sel: null, editor: null };
    editor.focus();
    const sel = window.getSelection();
    if (!sel) return { sel: null, editor };

    if (savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
      return { sel, editor };
    }

    // If no saved caret exists inside this editor yet, place caret cleanly at the end
    const endRange = document.createRange();
    endRange.selectNodeContents(editor);
    endRange.collapse(false);
    sel.removeAllRanges();
    sel.addRange(endRange);
    savedRangeRef.current = endRange.cloneRange();
    return { sel, editor };
  };

  const applyRichCommand = (command: string, value?: string) => {
    restoreEditorSelection();
    document.execCommand(command, false, value);
    syncHtmlState();
    syncToolbarStateFromSelection();
    setGeneratedPdfBytes(null);
  };

  /**
   * Applies inline styles (Font Size, Font Family, Text Color) strictly to:
   * 1) Highlighted text if the user selected a range, OR
   * 2) A cursor-forward typing span at the caret so all text typed FROM THIS POINT ONWARD
   *    uses the new style without changing any previously written text!
   */
  const applySpanStyleAtSelectionOrCursor = (
    styles: Record<string, string>,
    dataAttrs?: Record<string, string>
  ) => {
    const { sel, editor } = restoreEditorSelection();
    if (!sel || !editor || sel.rangeCount === 0) return;

    const range = sel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;

    const span = document.createElement('span');
    Object.entries(styles).forEach(([k, v]) => {
      (span.style as any)[k] = v;
    });
    if (dataAttrs) {
      Object.entries(dataAttrs).forEach(([k, v]) => span.setAttribute(k, v));
    }

    if (!range.collapsed) {
      // Case 1: Style ONLY the highlighted text
      const fragment = range.extractContents();
      // Remove conflicting inline properties from nested spans so the new choice takes effect cleanly
      fragment.querySelectorAll('span').forEach((childSpan) => {
        Object.keys(styles).forEach((k) => {
          (childSpan.style as any)[k] = '';
        });
        if (dataAttrs) {
          Object.keys(dataAttrs).forEach((attr) => childSpan.removeAttribute(attr));
        }
      });
      span.appendChild(fragment);
      range.insertNode(span);

      const newRange = document.createRange();
      newRange.selectNodeContents(span);
      sel.removeAllRanges();
      sel.addRange(newRange);
      savedRangeRef.current = newRange.cloneRange();
    } else {
      // Case 2: Cursor-forward typing — insert a zero-width anchor inside the new styled span
      // so continuing to type uses this exact pt size / font / color without altering existing text!
      const zwsp = document.createTextNode('\u200B');
      span.appendChild(zwsp);
      range.insertNode(span);

      const caretRange = document.createRange();
      caretRange.setStart(zwsp, 1);
      caretRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(caretRange);
      savedRangeRef.current = caretRange.cloneRange();
    }

    syncHtmlState();
    setGeneratedPdfBytes(null);
  };

  const handleFontFamilyChange = (cssFamily: string) => {
    setSelectedFontFamily(cssFamily);
    applySpanStyleAtSelectionOrCursor({ fontFamily: cssFamily });
  };

  const handleFontSizeChange = (sizePt: number) => {
    const clamped = Math.max(8, Math.min(72, sizePt));
    setSelectedFontSizePt(clamped);
    applySpanStyleAtSelectionOrCursor(
      { fontSize: `${clamped}pt` },
      { 'data-font-size-pt': String(clamped) }
    );
  };

  const handleTextColorChange = (color: string) => {
    setSelectedTextColor(color);
    applySpanStyleAtSelectionOrCursor({ color });
  };

  const addUploadedFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsGenerating(true);
    setStatusMsg(`Loading ${files.length} file(s)...`);

    try {
      const added: CreatePdfPageItem[] = [];

      for (const file of files) {
        const lower = file.name.toLowerCase();
        if (file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|bmp)$/i.test(lower)) {
          const dataUrl = await readFileAsDataUrl(file);
          added.push({
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            kind: 'image',
            dataUrl,
            previewUrl: dataUrl,
            rotation: 0,
            cropPercent: 0,
          });
        } else if (lower.endsWith('.docx')) {
          const buf = await readFileAsArrayBuffer(file);
          const { pdfBytes } = await convertWordDocxToPdf(buf, file.name);
          const thumb = await renderPdfPageToDataUrl(pdfBytes, 1, 1.0);
          added.push({
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            kind: 'pdf-bytes',
            pdfBytes,
            previewUrl: thumb.dataUrl,
            rotation: 0,
            cropPercent: 0,
          });
        } else if (/\.(xlsx|xls|csv)$/i.test(lower)) {
          const buf = await readFileAsArrayBuffer(file);
          const { pdfBytes } = await convertExcelToPdf(buf, file.name);
          const thumb = await renderPdfPageToDataUrl(pdfBytes, 1, 1.0);
          added.push({
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            kind: 'pdf-bytes',
            pdfBytes,
            previewUrl: thumb.dataUrl,
            rotation: 0,
            cropPercent: 0,
          });
        } else if (lower.endsWith('.pptx')) {
          const buf = await readFileAsArrayBuffer(file);
          const { pdfBytes } = await convertPowerPointToPdf(buf, file.name);
          const thumb = await renderPdfPageToDataUrl(pdfBytes, 1, 1.0);
          added.push({
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            kind: 'pdf-bytes',
            pdfBytes,
            previewUrl: thumb.dataUrl,
            rotation: 0,
            cropPercent: 0,
          });
        } else if (lower.endsWith('.txt')) {
          const text = await file.text();
          const pdfBytes = await createPdfFromText(file.name.replace(/\.txt$/i, ''), text, settings);
          const thumb = await renderPdfPageToDataUrl(pdfBytes, 1, 1.0);
          added.push({
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            kind: 'pdf-bytes',
            pdfBytes,
            previewUrl: thumb.dataUrl,
            rotation: 0,
            cropPercent: 0,
          });
        }
      }

      setItems((prev) => [...prev, ...added]);
      setGeneratedPdfBytes(null);
      setPreviewImages([]);
      setStatusMsg(`Added ${added.length} item(s) to workspace.`);
    } catch (err: any) {
      setStatusMsg(`Error loading file: ${err?.message || 'Unsupported format'}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const applyCropToDataUrl = async (dataUrl: string, cropPercent: number): Promise<string> => {
    if (cropPercent <= 0) return dataUrl;
    const img = await loadImageElement(dataUrl);
    const trimX = Math.round((cropPercent / 100) * img.width);
    const trimY = Math.round((cropPercent / 100) * img.height);
    const outW = Math.max(40, img.width - trimX * 2);
    const outH = Math.max(40, img.height - trimY * 2);
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, trimX, trimY, outW, outH, 0, 0, outW, outH);
    return canvas.toDataURL('image/jpeg', 0.92);
  };

  const buildPdfBytesFromWorkspace = async (): Promise<Uint8Array> => {
    if (mode === 'text') {
      const currentTitleHtml = titleEditorRef.current ? titleEditorRef.current.innerHTML : titleHtml;
      const currentBodyHtml = richEditorRef.current ? richEditorRef.current.innerHTML : richHtml;
      return await createPdfFromRichText(
        currentTitleHtml,
        currentBodyHtml,
        {
          fontFamily: BASE_FONT_FAMILY,
          fontSizePt: 12,
          color: '#1e293b',
          titleFontFamily: BASE_FONT_FAMILY,
          titleSizePt: 18,
        },
        settings
      );
    }

    if (items.length === 0) {
      throw new Error('Please add at least one image or document file first.');
    }

    const segmentBuffers: Uint8Array[] = [];
    for (const item of items) {
      if (item.kind === 'image' && item.dataUrl) {
        const croppedUrl = await applyCropToDataUrl(item.dataUrl, item.cropPercent);
        const segBytes = await createPdfFromImages(
          [{ dataUrl: croppedUrl, rotation: item.rotation }],
          settings
        );
        segmentBuffers.push(segBytes);
      } else if (item.kind === 'pdf-bytes' && item.pdfBytes) {
        segmentBuffers.push(item.pdfBytes);
      }
    }

    return await mergePdfBuffers(segmentBuffers);
  };

  const handlePreviewPdf = async () => {
    setIsGenerating(true);
    setStatusMsg('Building PDF and rendering page previews...');
    try {
      const pdfBytes = await buildPdfBytesFromWorkspace();
      setGeneratedPdfBytes(pdfBytes);

      const firstPage = await renderPdfPageToDataUrl(pdfBytes, 1, 1.3);
      const thumbs: string[] = [firstPage.dataUrl];
      // Render up to 6 preview pages
      for (let p = 2; p <= 6; p++) {
        try {
          const r = await renderPdfPageToDataUrl(pdfBytes, p, 1.2);
          thumbs.push(r.dataUrl);
        } catch {
          break;
        }
      }
      setPreviewImages(thumbs);
      setStatusMsg(`PDF generated (${formatBytes(pdfBytes.byteLength)}). Previewing below.`);
    } catch (err: any) {
      setStatusMsg(`Error creating PDF: ${err?.message || 'Failed'}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadPdf = async () => {
    setIsGenerating(true);
    setStatusMsg('Building final PDF for download...');
    try {
      const pdfBytes = generatedPdfBytes || (await buildPdfBytesFromWorkspace());
      setGeneratedPdfBytes(pdfBytes);
      const fileName = sanitizeFileName(settings.fileName, 'pdf');
      downloadUint8Array(pdfBytes, fileName);
      setStatusMsg(`Downloaded "${fileName}" (${formatBytes(pdfBytes.byteLength)}).`);
    } catch (err: any) {
      setStatusMsg(`Error: ${err?.message || 'Could not create PDF'}`);
    } finally {
      setIsGenerating(false);
    }
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    setGeneratedPdfBytes(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-royal-600">
            <FilePlus className="w-4 h-4" />
            <span>Module Two • PDF Creation Studio</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            Create PDF from Images, Text &amp; Office Files
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Combine multiple JPG/PNG images, scanned pages, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), or plain text into one customized PDF.
          </p>
        </div>

        {/* Mode Toggle */}
        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 self-start">
          <button
            type="button"
            onClick={() => setMode('files')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              mode === 'files' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            Images &amp; Office Files ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setMode('text')}
            className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors ${
              mode === 'text' ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600 hover:text-navy-900'
            }`}
          >
            Plain Text to PDF
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="bg-royal-50 border border-royal-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm text-royal-900">
          <div className="flex items-center gap-2">
            {isGenerating ? (
              <RefreshCw className="w-4 h-4 text-royal-600 animate-spin" />
            ) : (
              <Check className="w-4 h-4 text-emerald-600" />
            )}
            <span>{statusMsg}</span>
          </div>
          <button type="button" onClick={() => setStatusMsg(null)}>
            <X className="w-4 h-4 text-slate-400" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 8 Columns: Upload / Items Grid or Text Editor */}
        <div className="lg:col-span-8 space-y-6">
          {mode === 'files' ? (
            <>
              {/* Drag and Drop Upload Box */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  if (e.dataTransfer.files) {
                    addUploadedFiles(e.dataTransfer.files);
                  }
                }}
                className={`rounded-2xl border-2 border-dashed p-8 text-center transition-all ${
                  isDragging
                    ? 'border-royal-600 bg-royal-50/60'
                    : 'border-slate-300 bg-white hover:border-royal-400'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.docx,.xlsx,.xls,.csv,.pptx,.txt"
                  onChange={(e) => e.target.files && addUploadedFiles(e.target.files)}
                  className="hidden"
                />
                <div className="w-12 h-12 rounded-2xl bg-royal-50 text-royal-600 flex items-center justify-center mx-auto mb-3">
                  <Upload className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-navy-900">
                  Drag &amp; Drop Images or Documents Here
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  Supports JPG, PNG, WebP, Word (.docx), Excel (.xlsx, .csv), PowerPoint (.pptx), and Text (.txt) files.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs font-bold shadow-sm transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Select Files from Device</span>
                  </button>
                </div>
              </div>

              {/* Pages / Items Arrangement Grid */}
              {items.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-navy-900">
                      Pages to Combine ({items.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setItems([]);
                        setGeneratedPdfBytes(null);
                        setPreviewImages([]);
                      }}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                    >
                      Clear All
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                    {items.map((item, idx) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col justify-between space-y-3"
                      >
                        <div className="relative aspect-[3/4] bg-white rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center">
                          <img
                            src={item.previewUrl}
                            alt={item.name}
                            style={{
                              transform: `rotate(${item.rotation}deg) scale(${
                                1 + item.cropPercent * 0.015
                              })`,
                            }}
                            className="max-w-full max-h-full object-contain transition-transform"
                          />
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-navy-900/80 text-white text-[10px] font-bold">
                            #{idx + 1}
                          </span>
                          {item.cropPercent > 0 && (
                            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-brandGold-500 text-navy-950 text-[10px] font-bold">
                              Trim {item.cropPercent}%
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="text-xs font-semibold text-navy-900 truncate" title={item.name}>
                            {item.name}
                          </div>
                          <div className="mt-2 flex items-center justify-between gap-1 pt-2 border-t border-slate-200">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveItem(idx, -1)}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
                                title="Move Earlier"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === items.length - 1}
                                onClick={() => moveItem(idx, 1)}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
                                title="Move Later"
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {item.kind === 'image' && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setItems((prev) =>
                                      prev.map((it, i) =>
                                        i === idx ? { ...it, rotation: (it.rotation + 90) % 360 } : it
                                      )
                                    )
                                  }
                                  className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700"
                                  title="Rotate 90°"
                                >
                                  <RotateCw className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setItems((prev) =>
                                      prev.map((it, i) =>
                                        i === idx
                                          ? { ...it, cropPercent: (it.cropPercent + 5) % 20 }
                                          : it
                                      )
                                    )
                                  }
                                  className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700"
                                  title="Cycle Border Crop (0%, 5%, 10%, 15%)"
                                >
                                  <Crop className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 hover:bg-rose-100"
                              title="Remove Item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Rich Text to PDF Editor — Unified Toolbar for Both Title Heading & Document Body */
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-sm">
              {/* Shared Rich Formatting Toolbar (applies to Title Heading OR Document Body based on cursor) */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Text Formatting Toolbar
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-royal-50 text-royal-700 text-[11px] font-bold">
                    Active Target:{' '}
                    {activeEditorLabel === 'title' ? 'Document Title Heading' : 'Document Body'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-slate-100 border border-slate-200 sticky top-16 z-10">
                  {/* Font Family Selector (27 Professional Fonts) */}
                  <select
                    aria-label="Font Family"
                    value={selectedFontFamily}
                    onChange={(e) => handleFontFamilyChange(e.target.value)}
                    style={{ fontFamily: selectedFontFamily }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-navy-900 focus:border-royal-600 focus:outline-none max-w-[190px]"
                  >
                    {RICH_TEXT_FONTS.map((f) => (
                      <option
                        key={f.label}
                        value={f.cssFamily}
                        style={{ fontFamily: f.cssFamily }}
                      >
                        {f.label}
                      </option>
                    ))}
                  </select>

                  {/* Font Size Stepper + Dropdown (8pt to 72pt) */}
                  <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white overflow-hidden">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleFontSizeChange(selectedFontSizePt - 1)}
                      className="px-2 py-1.5 hover:bg-slate-100 text-slate-700 border-r border-slate-200"
                      title="Decrease Font Size (-1pt)"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <select
                      aria-label="Font Size"
                      value={selectedFontSizePt}
                      onChange={(e) => handleFontSizeChange(Number(e.target.value))}
                      className="px-2 py-1.5 text-xs font-bold text-navy-900 bg-white focus:outline-none"
                    >
                      {!RICH_TEXT_FONT_SIZES.includes(selectedFontSizePt) && (
                        <option value={selectedFontSizePt}>{selectedFontSizePt} pt</option>
                      )}
                      {RICH_TEXT_FONT_SIZES.map((sz) => (
                        <option key={sz} value={sz}>
                          {sz} pt
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleFontSizeChange(selectedFontSizePt + 1)}
                      className="px-2 py-1.5 hover:bg-slate-100 text-slate-700 border-l border-slate-200"
                      title="Increase Font Size (+1pt)"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Divider */}
                  <div className="h-6 w-px bg-slate-300 hidden sm:block" />

                  {/* Bold / Italic / Underline */}
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyRichCommand('bold')}
                      className={`p-2 rounded-lg border text-xs font-bold transition-colors ${
                        activeBold
                          ? 'bg-royal-600 text-white border-royal-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                      title="Bold (Ctrl+B)"
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyRichCommand('italic')}
                      className={`p-2 rounded-lg border text-xs font-bold transition-colors ${
                        activeItalic
                          ? 'bg-royal-600 text-white border-royal-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                      title="Italic (Ctrl+I)"
                    >
                      <Italic className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyRichCommand('underline')}
                      className={`p-2 rounded-lg border text-xs font-bold transition-colors ${
                        activeUnderline
                          ? 'bg-royal-600 text-white border-royal-600'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                      title="Underline (Ctrl+U)"
                    >
                      <Underline className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Divider */}
                  <div className="h-6 w-px bg-slate-300 hidden sm:block" />

                  {/* Alignment Controls */}
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyRichCommand('justifyLeft')}
                      className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
                      title="Align Left"
                    >
                      <AlignLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyRichCommand('justifyCenter')}
                      className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
                      title="Align Center"
                    >
                      <AlignCenter className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyRichCommand('justifyRight')}
                      className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
                      title="Align Right"
                    >
                      <AlignRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Text Color Picker */}
                  <div className="inline-flex items-center gap-1.5 pl-1">
                    <input
                      type="color"
                      aria-label="Text Color"
                      value={selectedTextColor}
                      onChange={(e) => handleTextColorChange(e.target.value)}
                      className="w-7 h-7 rounded-lg border border-slate-300 cursor-pointer bg-white p-0.5"
                      title="Text Color"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  Tip: Highlight text to restyle it, or place your cursor and pick a new size (e.g., 14pt) to continue typing in that size without changing earlier text.
                </p>
              </div>

              {/* Rich Editable Document Title Heading */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Document Title Heading
                </label>
                <div
                  ref={titleEditorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onFocus={() => syncToolbarStateFromSelection('title')}
                  onInput={() => {
                    if (titleEditorRef.current) setTitleHtml(titleEditorRef.current.innerHTML);
                    setGeneratedPdfBytes(null);
                  }}
                  onMouseUp={() => syncToolbarStateFromSelection('title')}
                  onKeyUp={() => syncToolbarStateFromSelection('title')}
                  style={{
                    fontFamily: BASE_FONT_FAMILY,
                    fontSize: '18pt',
                    color: '#0a192f',
                  }}
                  className={`w-full min-h-[52px] px-4 py-2.5 rounded-xl border bg-white leading-snug focus:outline-none transition-colors ${
                    activeEditorLabel === 'title'
                      ? 'border-royal-600 ring-2 ring-royal-100'
                      : 'border-slate-300'
                  }`}
                />
              </div>

              {/* Rich Editable Document Body */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Document Body
                </label>
                <div
                  ref={richEditorRef}
                  contentEditable
                  suppressContentEditableWarning
                  onFocus={() => syncToolbarStateFromSelection('body')}
                  onInput={() => {
                    if (richEditorRef.current) setRichHtml(richEditorRef.current.innerHTML);
                    setGeneratedPdfBytes(null);
                  }}
                  onMouseUp={() => syncToolbarStateFromSelection('body')}
                  onKeyUp={() => syncToolbarStateFromSelection('body')}
                  style={{
                    fontFamily: BASE_FONT_FAMILY,
                    fontSize: '12pt',
                    color: '#1e293b',
                  }}
                  className={`w-full min-h-[340px] p-5 rounded-xl border bg-white leading-relaxed focus:outline-none shadow-inner space-y-2 overflow-y-auto transition-colors ${
                    activeEditorLabel === 'body'
                      ? 'border-royal-600 ring-2 ring-royal-100'
                      : 'border-slate-300'
                  }`}
                />
              </div>
            </div>
          )}

          {/* Live PDF Page Preview Section */}
          {previewImages.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-navy-900 flex items-center gap-2">
                  <Eye className="w-4 h-4 text-royal-600" />
                  <span>Generated PDF Page Preview</span>
                </h3>
                {generatedPdfBytes && (
                  <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full">
                    Size: {formatBytes(generatedPdfBytes.byteLength)}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-100 p-4 rounded-xl">
                {previewImages.map((src, i) => (
                  <div key={i} className="bg-white p-2 rounded-lg shadow-sm border border-slate-200">
                    <img src={src} alt={`PDF Page ${i + 1}`} className="w-full h-auto rounded" />
                    <div className="text-center text-xs font-semibold text-slate-500 mt-1.5">
                      Preview Page {i + 1}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right 4 Columns: PDF Page Size, Orientation, Margin, Quality & Download */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <h2 className="text-base font-extrabold text-navy-900 border-b border-slate-200 pb-3">
              PDF Output Configuration
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Output PDF File Name
              </label>
              <input
                type="text"
                value={settings.fileName}
                onChange={(e) => setSettings((s) => ({ ...s, fileName: e.target.value }))}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:border-royal-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Page Size
              </label>
              <select
                value={settings.paperSize}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    paperSize: e.target.value as PdfExportSettings['paperSize'],
                  }))
                }
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
              >
                <option value="A4">A4 (210 × 297 mm)</option>
                <option value="A5">A5 (148 × 210 mm)</option>
                <option value="Letter">US Letter (8.5 × 11 in)</option>
                <option value="Legal">US Legal (8.5 × 14 in)</option>
                <option value="Fit">Fit to Original Image Dimensions</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Orientation
                </label>
                <select
                  value={settings.orientation}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      orientation: e.target.value as PdfExportSettings['orientation'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                >
                  <option value="portrait">Portrait</option>
                  <option value="landscape">Landscape</option>
                  <option value="auto">Auto</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Page Margins
                </label>
                <select
                  value={settings.margin}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      margin: e.target.value as PdfExportSettings['margin'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                >
                  <option value="none">No Margin</option>
                  <option value="small">Small (18pt)</option>
                  <option value="normal">Normal (36pt)</option>
                  <option value="large">Large (56pt)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Image Fit Mode
                </label>
                <select
                  value={settings.fitMode}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      fitMode: e.target.value as PdfExportSettings['fitMode'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                >
                  <option value="contain">Fit Entire Image</option>
                  <option value="cover">Fill Page</option>
                  <option value="stretch">Stretch to Margins</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Image Quality
                </label>
                <select
                  value={settings.quality}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      quality: e.target.value as PdfExportSettings['quality'],
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                >
                  <option value="low">Low (Compact)</option>
                  <option value="medium">Medium</option>
                  <option value="high">High (Recommended)</option>
                  <option value="maximum">Maximum</option>
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <button
                type="button"
                disabled={isGenerating}
                onClick={handlePreviewPdf}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-royal-600 text-royal-700 hover:bg-royal-50 font-bold text-xs transition-colors"
              >
                <Eye className="w-4 h-4" />
                <span>Preview Generated PDF</span>
              </button>

              <button
                type="button"
                disabled={isGenerating}
                onClick={handleDownloadPdf}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Create &amp; Download PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
