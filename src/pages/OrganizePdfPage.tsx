import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Grid,
  GitMerge,
  Scissors,
  Upload,
  Plus,
  RotateCw,
  Copy,
  Trash2,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Check,
  RefreshCw,
  Crop,
  Sparkles,
  Archive,
} from 'lucide-react';
import { OrganizedPageItem } from '../types';
import {
  buildOrganizedPdf,
  createPdfFromText,
  extractPdfPages,
  loadPdfJsDocument,
  renderPdfPageToDataUrl,
} from '../services/pdfEngine';
import {
  createAndDownloadZip,
  downloadUint8Array,
  formatBytes,
  parsePageRange,
  readFileAsArrayBuffer,
  sanitizeFileName,
} from '../utils/fileHelpers';
import { recordRecentTool } from '../data/toolsCatalog';

export const OrganizePdfPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode = (searchParams.get('mode') as 'organize' | 'merge' | 'split') || 'organize';
  const [mode, setMode] = useState<'organize' | 'merge' | 'split'>(initialMode);

  // Source PDF buffers and visual page items
  const [sourceBuffers, setSourceBuffers] = useState<Uint8Array[]>([]);
  const [pages, setPages] = useState<OrganizedPageItem[]>([]);
  const [outputName, setOutputName] = useState<string>('Mahal_Scan_Organized');

  // Drag-and-drop index tracking
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);

  // Split & Extract controls
  const [splitRangeStr, setSplitRangeStr] = useState<string>('1-2');

  // Crop Margin control applied to selected or all pages
  const [cropMarginPct, setCropMarginPct] = useState<number>(0);

  // Status & Loading
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const m = searchParams.get('mode');
    if (m === 'merge' || m === 'split' || m === 'organize') {
      setMode(m);
      recordRecentTool(m === 'merge' ? 'merge-pdf' : m === 'split' ? 'split-pdf' : 'organize-pages');
    }
  }, [searchParams]);

  const appendPdfFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsProcessing(true);
    setStatusMessage(`Loading and generating thumbnails for ${files.length} PDF file(s)...`);

    try {
      const nextBuffers = [...sourceBuffers];
      const addedPages: OrganizedPageItem[] = [];

      for (const file of files) {
        const buf = await readFileAsArrayBuffer(file);
        const bytes = new Uint8Array(buf);
        const srcIdx = nextBuffers.length;
        nextBuffers.push(bytes);

        const pdf = await loadPdfJsDocument(bytes);
        const numPages = pdf.numPages;
        await pdf.destroy();

        for (let p = 1; p <= numPages; p++) {
          const thumb = await renderPdfPageToDataUrl(bytes, p, 0.75);
          addedPages.push({
            id: `org_${Date.now()}_${srcIdx}_${p}_${Math.random().toString(36).slice(2, 6)}`,
            sourceFileIndex: srcIdx,
            sourceFileName: file.name,
            originalPageIndex: p - 1,
            thumbnailUrl: thumb.dataUrl,
            rotation: 0,
            width: thumb.width,
            height: thumb.height,
            selected: false,
            cropMarginPercent: { top: 0, right: 0, bottom: 0, left: 0 },
          });
        }
      }

      setSourceBuffers(nextBuffers);
      setPages((prev) => [...prev, ...addedPages]);
      setStatusMessage(`Loaded ${addedPages.length} page(s) into visual organizer.`);
    } catch (err: any) {
      setStatusMessage(`Failed to load PDF: ${err?.message || 'Invalid or corrupted PDF file'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleLoadSampleMultiPagePdf = async () => {
    setIsProcessing(true);
    setStatusMessage('Creating 4-page sample PDF for organization testing...');
    try {
      const docA = await createPdfFromText(
        'Document A — Cover & Executive Overview',
        'Page 1: Executive Overview.\n\nUse Mahal Scan to drag-and-drop reorder pages, rotate, duplicate, split, extract, merge, or reverse page order.',
        { paperSize: 'A4', orientation: 'portrait', margin: 'normal', quality: 'high', fitMode: 'contain', fileName: 'DocA.pdf' }
      );
      const docB = await createPdfFromText(
        'Document B — Financial Appendix & Schedules',
        'Page 2: Financial Appendix.\n\nThis second PDF file is merged into the thumbnail workspace so you can test multi-file merging and splitting.',
        { paperSize: 'A4', orientation: 'portrait', margin: 'normal', quality: 'high', fitMode: 'contain', fileName: 'DocB.pdf' }
      );
      const docC = await createPdfFromText(
        'Document C — Technical Architecture Notes',
        'Page 3: Technical Architecture Notes.\n\nTry rotating this page, duplicating it, or extracting selected pages into a new PDF.',
        { paperSize: 'A4', orientation: 'portrait', margin: 'normal', quality: 'high', fitMode: 'contain', fileName: 'DocC.pdf' }
      );

      const f1 = new File([docA], 'Part1_Overview.pdf', { type: 'application/pdf' });
      const f2 = new File([docB], 'Part2_Financials.pdf', { type: 'application/pdf' });
      const f3 = new File([docC], 'Part3_Technical.pdf', { type: 'application/pdf' });
      await appendPdfFiles([f1, f2, f3]);
    } finally {
      setIsProcessing(false);
    }
  };

  // Page Operations
  const rotatePage = (idx: number) => {
    setPages((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, rotation: (p.rotation + 90) % 360 } : p))
    );
  };

  const duplicatePage = (idx: number) => {
    setPages((prev) => {
      const target = prev[idx];
      if (!target) return prev;
      const clone: OrganizedPageItem = {
        ...target,
        id: `dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      };
      const copy = [...prev];
      copy.splice(idx + 1, 0, clone);
      return copy;
    });
    setStatusMessage(`Duplicated page #${idx + 1}.`);
  };

  const deletePage = (idx: number) => {
    setPages((prev) => prev.filter((_, i) => i !== idx));
  };

  const movePage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const reverseAllPages = () => {
    setPages((prev) => [...prev].reverse());
    setStatusMessage('Reversed entire page order.');
  };

  const rotateAllPages = () => {
    setPages((prev) => prev.map((p) => ({ ...p, rotation: (p.rotation + 90) % 360 })));
    setStatusMessage('Rotated all pages 90° clockwise.');
  };

  const applyMarginCropToAll = (pct: number) => {
    setCropMarginPct(pct);
    setPages((prev) =>
      prev.map((p) => ({
        ...p,
        cropMarginPercent: { top: pct, right: pct, bottom: pct, left: pct },
      }))
    );
    setStatusMessage(pct > 0 ? `Set ${pct}% margin crop on pages.` : 'Reset page margin crop.');
  };

  // Save full organized/merged PDF
  const handleDownloadOrganizedPdf = async () => {
    if (pages.length === 0) return;
    setIsProcessing(true);
    setStatusMessage('Building organized PDF document...');
    try {
      const outBytes = await buildOrganizedPdf(sourceBuffers, pages);
      const cleanName = sanitizeFileName(outputName, 'pdf');
      downloadUint8Array(outBytes, cleanName);
      setStatusMessage(
        `Downloaded "${cleanName}" (${pages.length} pages, ${formatBytes(outBytes.byteLength)}).`
      );
    } catch (err: any) {
      setStatusMessage(`Error: ${err?.message || 'Failed to build PDF'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Extract checked/selected pages or custom page range
  const handleExtractPagesRange = async () => {
    if (pages.length === 0) return;
    setIsProcessing(true);
    setStatusMessage('Extracting selected pages into new PDF...');
    try {
      const checkedPages = pages.filter((p) => p.selected);
      let itemsToExtract: OrganizedPageItem[] = [];

      if (checkedPages.length > 0) {
        itemsToExtract = checkedPages;
      } else {
        const indices = parsePageRange(splitRangeStr, pages.length);
        itemsToExtract = indices.map((i) => pages[i]).filter(Boolean);
      }

      if (itemsToExtract.length === 0) {
        throw new Error('No valid pages matched your selection or range.');
      }

      const outBytes = await buildOrganizedPdf(sourceBuffers, itemsToExtract);
      const cleanName = sanitizeFileName(`${outputName}_extracted`, 'pdf');
      downloadUint8Array(outBytes, cleanName);
      setStatusMessage(`Extracted ${itemsToExtract.length} page(s) to "${cleanName}".`);
    } catch (err: any) {
      setStatusMessage(`Extraction error: ${err?.message || 'Invalid range'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Burst every page into separate PDF files packaged in a ZIP
  const handleBurstAllPagesToZip = async () => {
    if (pages.length === 0) return;
    setIsProcessing(true);
    setStatusMessage('Splitting every page into individual PDFs and packaging ZIP...');
    try {
      const zipItems: { name: string; data: Uint8Array }[] = [];
      for (let i = 0; i < pages.length; i++) {
        const singlePdf = await buildOrganizedPdf(sourceBuffers, [pages[i]]);
        zipItems.push({
          name: `${sanitizeFileName(outputName)}_page_${i + 1}.pdf`,
          data: singlePdf,
        });
      }
      const zipName = sanitizeFileName(`${outputName}_split_pages`, 'zip');
      await createAndDownloadZip(zipItems, zipName);
      setStatusMessage(`Split ${pages.length} pages into "${zipName}".`);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-royal-600">
            <Grid className="w-4 h-4" />
            <span>Module Four • PDF Organization &amp; Page Management</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            Merge, Split, Rearrange &amp; Rotate PDF Pages
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Upload one or multiple PDFs to merge, split by ranges, extract pages, drag-and-drop reorder, rotate, duplicate, crop, or reverse page order.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            {(
              [
                ['organize', 'Organize Pages', Grid],
                ['merge', 'Merge PDFs', GitMerge],
                ['split', 'Split & Extract', Scissors],
              ] as ['organize' | 'merge' | 'split', string, any][]
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setSearchParams({ mode: id });
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                  mode === id
                    ? 'bg-white text-navy-900 shadow-sm'
                    : 'text-slate-600 hover:text-navy-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5 text-royal-600" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            onChange={(e) => e.target.files && appendPdfFiles(e.target.files)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs font-bold shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>Add / Insert PDF File(s)</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="bg-royal-50 border border-royal-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm text-royal-900">
          <div className="flex items-center gap-2">
            {isProcessing ? (
              <RefreshCw className="w-4 h-4 text-royal-600 animate-spin" />
            ) : (
              <Check className="w-4 h-4 text-emerald-600" />
            )}
            <span>{statusMessage}</span>
          </div>
        </div>
      )}

      {pages.length === 0 ? (
        <div className="bg-white rounded-3xl border-2 border-dashed border-slate-300 p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-royal-50 text-royal-600 flex items-center justify-center mx-auto">
            <GitMerge className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto">
            <h2 className="text-lg font-bold text-navy-900">
              Select One or Multiple PDF Files to Organize
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Upload multiple PDFs to merge them together, or upload a single PDF to split, extract, rotate, delete, or reorder pages visually.
            </p>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-sm font-bold shadow-sm"
            >
              <Upload className="w-4 h-4" />
              <span>Select PDF File(s)</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSampleMultiPagePdf}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold"
            >
              <Sparkles className="w-4 h-4 text-brandGold-500" />
              <span>Load 3 Sample PDFs</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 8 Columns: Visual Thumbnail Grid */}
          <div className="lg:col-span-8 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
              {/* Bulk Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Visual Page Organizer ({pages.length} Pages • Drag &amp; Drop to Reorder)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={rotateAllPages}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Rotate All</span>
                  </button>
                  <button
                    type="button"
                    onClick={reverseAllPages}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>Reverse Order</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyMarginCropToAll((cropMarginPct + 5) % 20)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    <span>Crop Margin ({cropMarginPct}%)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPages([]);
                      setSourceBuffers([]);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-600"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear</span>
                  </button>
                </div>
              </div>

              {/* Page Thumbnails Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {pages.map((p, idx) => (
                  <div
                    key={p.id}
                    draggable
                    onDragStart={() => setDraggedIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (draggedIdx === null || draggedIdx === idx) return;
                      setPages((prev) => {
                        const copy = [...prev];
                        const [moved] = copy.splice(draggedIdx, 1);
                        copy.splice(idx, 0, moved);
                        return copy;
                      });
                      setDraggedIdx(null);
                    }}
                    className={`rounded-xl border-2 p-2.5 flex flex-col justify-between transition-all cursor-grab active:cursor-grabbing ${
                      p.selected
                        ? 'border-royal-600 bg-royal-50/40'
                        : 'border-slate-200 bg-slate-50 hover:border-royal-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={p.selected}
                            onChange={(e) =>
                              setPages((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, selected: e.target.checked } : it
                                )
                              )
                            }
                            className="rounded text-royal-600"
                          />
                          <span>Page {idx + 1}</span>
                        </label>
                        <span
                          className="text-[10px] text-slate-500 truncate max-w-[85px]"
                          title={p.sourceFileName}
                        >
                          {p.sourceFileName}
                        </span>
                      </div>

                      <div className="aspect-[3/4] bg-white rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center relative">
                        <img
                          src={p.thumbnailUrl}
                          alt={`Page ${idx + 1}`}
                          style={{ transform: `rotate(${p.rotation}deg)` }}
                          className="max-w-full max-h-full object-contain transition-transform"
                        />
                        {p.cropMarginPercent.top > 0 && (
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-brandGold-500 text-navy-950 text-[9px] font-bold">
                            Crop {p.cropMarginPercent.top}%
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Per-Page Action Buttons */}
                    <div className="mt-2 pt-2 border-t border-slate-200 flex items-center justify-between">
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => movePage(idx, -1)}
                          className="p-1 rounded hover:bg-slate-200 disabled:opacity-30"
                          title="Move Left"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === pages.length - 1}
                          onClick={() => movePage(idx, 1)}
                          className="p-1 rounded hover:bg-slate-200 disabled:opacity-30"
                          title="Move Right"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => rotatePage(idx)}
                          className="p-1 rounded hover:bg-slate-200 text-slate-700"
                          title="Rotate 90°"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicatePage(idx)}
                          className="p-1 rounded hover:bg-slate-200 text-slate-700"
                          title="Duplicate Page"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deletePage(idx)}
                          className="p-1 rounded hover:bg-rose-100 text-rose-600"
                          title="Delete Page"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right 4 Columns: Export Merged / Organized or Split PDF */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
              <h2 className="text-base font-extrabold text-navy-900 border-b border-slate-200 pb-3">
                Save &amp; Split Options
              </h2>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Output File Name
                </label>
                <input
                  type="text"
                  value={outputName}
                  onChange={(e) => setOutputName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                />
              </div>

              <button
                type="button"
                disabled={isProcessing}
                onClick={handleDownloadOrganizedPdf}
                className="w-full py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Save Merged / Organized PDF ({pages.length}p)</span>
              </button>

              {/* Split & Extract Section */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Split or Extract Specific Pages
                </h3>
                <p className="text-xs text-slate-600">
                  Either check specific page thumbnails on the left OR enter a page range below:
                </p>
                <input
                  type="text"
                  value={splitRangeStr}
                  onChange={(e) => setSplitRangeStr(e.target.value)}
                  placeholder="e.g. 1-2, 4"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
                />

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleExtractPagesRange}
                  className="w-full py-2.5 px-4 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Scissors className="w-3.5 h-3.5 text-brandCyan-400" />
                  <span>Extract Selected / Range to New PDF</span>
                </button>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleBurstAllPagesToZip}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-xs flex items-center justify-center gap-2"
                >
                  <Archive className="w-3.5 h-3.5 text-royal-600" />
                  <span>Split Every Page into Separate PDFs (ZIP)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
