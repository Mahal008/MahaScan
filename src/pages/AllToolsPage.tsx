import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  LayoutGrid,
  Search,
  Hash,
  LayoutTemplate,
  BookOpen,
  Columns,
  Images,
  FileCode,
  Layers,
  Upload,
  Download,
  Printer,
  Share2,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Check,
  RefreshCw,
  ArrowRight,
  Archive,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  TOOLS_CATALOG,
  recordRecentTool,
} from '../data/toolsCatalog';
import { ToolCategory, ToolDefinition, ScanFilterType } from '../types';
import { ToolIcon } from '../components/ToolIcon';
import {
  PdfMetadataInfo,
  addHeadersFootersToPdf,
  addPageNumbersToPdf,
  createPdfFromImages,
  extractPdfPageTextItems,
  getPdfDocumentInfo,
  loadPdfJsDocument,
  renderPdfPageToDataUrl,
  updatePdfMetadataAndBookmarks,
} from '../services/pdfEngine';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_CORNERS,
  SCAN_FILTER_LIST,
  renderScannedPage,
} from '../services/imageProcessing';
import {
  createAndDownloadZip,
  downloadDataUrl,
  downloadUint8Array,
  formatBytes,
  readFileAsArrayBuffer,
  readFileAsDataUrl,
  sanitizeFileName,
  shareOrDownloadBlob,
} from '../utils/fileHelpers';

type SpecialistToolId =
  | 'catalog'
  | 'page-numbers'
  | 'header-footer'
  | 'viewer'
  | 'compare'
  | 'extract-images'
  | 'metadata'
  | 'batch';

export const AllToolsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const paramTool = (searchParams.get('tool') as SpecialistToolId) || 'catalog';
  const [activeStudio, setActiveStudio] = useState<SpecialistToolId>(paramTool);

  // Catalog search & filter
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCat, setSelectedCat] = useState<ToolCategory | 'all'>('all');

  // Shared PDF state for specialist tools
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [fileName, setFileName] = useState<string>('Document.pdf');
  const [pdfInfo, setPdfInfo] = useState<PdfMetadataInfo | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // 1. Page Numbers state
  const [numPosition, setNumPosition] = useState<
    'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left'
  >('bottom-center');
  const [numFormat, setNumFormat] = useState<'page-x-of-y' | 'x-slash-y' | 'number-only'>('page-x-of-y');
  const [startNum, setStartNum] = useState<number>(1);

  // 2. Headers & Footers state
  const [headerLeft, setHeaderLeft] = useState<string>('Mahal Scan Official');
  const [headerCenter, setHeaderCenter] = useState<string>('');
  const [headerRight, setHeaderRight] = useState<string>('{date}');
  const [footerLeft, setFooterLeft] = useState<string>('Confidential');
  const [footerCenter, setFooterCenter] = useState<string>('Page {page} of {total}');
  const [footerRight, setFooterRight] = useState<string>('');

  // 3. PDF Viewer & Print state
  const [viewerPage, setViewerPage] = useState<number>(1);
  const [viewerZoom, setViewerZoom] = useState<number>(1.4);
  const [viewerImgUrl, setViewerImgUrl] = useState<string>('');

  // 4. Document Comparison state
  const [compFileA, setCompFileA] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [compFileB, setCompFileB] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [compResult, setCompResult] = useState<{
    imgA: string;
    imgB: string;
    diffImg: string;
    diffPercentage: number;
    linesDiff: { type: 'same' | 'added' | 'removed'; text: string }[];
  } | null>(null);

  // 5. Extract Images state
  const [extractedImgs, setExtractedImgs] = useState<
    { page: number; dataUrl: string; width: number; height: number }[]
  >([]);

  // 6. Metadata & Bookmarks state
  const [metaTitle, setMetaTitle] = useState<string>('');
  const [metaAuthor, setMetaAuthor] = useState<string>('');
  const [metaSubject, setMetaSubject] = useState<string>('');
  const [metaKeywords, setMetaKeywords] = useState<string>('');
  const [metaCreator, setMetaCreator] = useState<string>('Mahal Scan');
  const [bookmarks, setBookmarks] = useState<{ title: string; pageNumber1Based: number }[]>([
    { title: 'Introduction & Cover', pageNumber1Based: 1 },
  ]);

  // 7. Batch Processor state
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [batchFilter, setBatchFilter] = useState<ScanFilterType>('magic-color');

  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const t = (searchParams.get('tool') as SpecialistToolId) || 'catalog';
    setActiveStudio(t);
  }, [searchParams]);

  const switchStudio = (studio: SpecialistToolId) => {
    setActiveStudio(studio);
    if (studio === 'catalog') {
      setSearchParams({});
    } else {
      setSearchParams({ tool: studio });
    }
    setStatusMessage(null);
  };

  const handleLoadSharedPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsProcessing(true);
    setStatusMessage(`Loading "${file.name}"...`);
    try {
      const buf = await readFileAsArrayBuffer(file);
      const bytes = new Uint8Array(buf);
      setPdfBytes(bytes);
      setFileName(file.name);
      const info = await getPdfDocumentInfo(bytes);
      setPdfInfo(info);
      setMetaTitle(info.title || file.name.replace(/\.pdf$/i, ''));
      setMetaAuthor(info.author || '');
      setMetaSubject(info.subject || '');
      setMetaKeywords(info.keywords || '');
      setMetaCreator(info.creator || 'Mahal Scan');
      setViewerPage(1);

      const rendered = await renderPdfPageToDataUrl(bytes, 1, viewerZoom);
      setViewerImgUrl(rendered.dataUrl);
      setStatusMessage(`Loaded "${file.name}" (${info.pageCount} pages, ${formatBytes(info.fileSize)}).`);
    } catch (err: any) {
      setStatusMessage(`Error loading PDF: ${err?.message || 'Invalid file'}`);
    } finally {
      setIsProcessing(false);
    }
    e.target.value = '';
  };

  useEffect(() => {
    if (!pdfBytes || activeStudio !== 'viewer') return;
    let cancelled = false;
    renderPdfPageToDataUrl(pdfBytes, viewerPage, viewerZoom).then((res) => {
      if (!cancelled) setViewerImgUrl(res.dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, viewerPage, viewerZoom, activeStudio]);

  // Specialist Tool Actions
  const handleApplyPageNumbers = async () => {
    if (!pdfBytes) return;
    setIsProcessing(true);
    try {
      const out = await addPageNumbersToPdf(pdfBytes, {
        position: numPosition,
        format: numFormat,
        startNumber: startNum,
        fontSize: 10.5,
        marginPt: 28,
      });
      const outName = `numbered_${sanitizeFileName(fileName, 'pdf')}`;
      downloadUint8Array(out, outName);
      setStatusMessage(`Added page numbers and downloaded "${outName}".`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyHeadersFooters = async () => {
    if (!pdfBytes) return;
    setIsProcessing(true);
    try {
      const out = await addHeadersFootersToPdf(pdfBytes, {
        headerLeft,
        headerCenter,
        headerRight,
        footerLeft,
        footerCenter,
        footerRight,
        fontSize: 9.5,
        marginPt: 26,
      });
      const outName = `header_footer_${sanitizeFileName(fileName, 'pdf')}`;
      downloadUint8Array(out, outName);
      setStatusMessage(`Applied headers & footers and downloaded "${outName}".`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handlePrintPdf = () => {
    if (!pdfBytes) return;
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = url;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    };
  };

  const handleExtractImages = async () => {
    if (!pdfBytes) return;
    setIsProcessing(true);
    setStatusMessage('Extracting high-resolution page visuals and embedded graphics...');
    try {
      const pdf = await loadPdfJsDocument(pdfBytes);
      const count = pdf.numPages;
      await pdf.destroy();

      const imgs: { page: number; dataUrl: string; width: number; height: number }[] = [];
      for (let p = 1; p <= count; p++) {
        const rendered = await renderPdfPageToDataUrl(pdfBytes, p, 2.0, 'image/png');
        imgs.push({
          page: p,
          dataUrl: rendered.dataUrl,
          width: rendered.width,
          height: rendered.height,
        });
      }
      setExtractedImgs(imgs);
      setStatusMessage(`Extracted ${imgs.length} high-resolution page graphic(s).`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveMetadataAndBookmarks = async () => {
    if (!pdfBytes) return;
    setIsProcessing(true);
    try {
      const out = await updatePdfMetadataAndBookmarks(
        pdfBytes,
        {
          title: metaTitle,
          author: metaAuthor,
          subject: metaSubject,
          keywords: metaKeywords,
          creator: metaCreator,
        },
        bookmarks
      );
      const outName = `metadata_${sanitizeFileName(fileName, 'pdf')}`;
      downloadUint8Array(out, outName);
      setStatusMessage(`Updated metadata & ${bookmarks.length} bookmark(s) in "${outName}".`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRunComparison = async () => {
    if (!compFileA || !compFileB) return;
    setIsProcessing(true);
    setStatusMessage('Comparing Document A and Document B (visual & text diff)...');
    try {
      const renderA = await renderPdfPageToDataUrl(compFileA.bytes, 1, 1.3);
      const renderB = await renderPdfPageToDataUrl(compFileB.bytes, 1, 1.3);
      const textA = await extractPdfPageTextItems(compFileA.bytes, 1);
      const textB = await extractPdfPageTextItems(compFileB.bytes, 1);

      // Compute visual pixel difference highlight canvas
      const w = Math.min(renderA.width, renderB.width);
      const h = Math.min(renderA.height, renderB.height);
      const canvasA = document.createElement('canvas');
      const canvasB = document.createElement('canvas');
      const canvasDiff = document.createElement('canvas');
      canvasA.width = canvasB.width = canvasDiff.width = w;
      canvasA.height = canvasB.height = canvasDiff.height = h;

      const loadImg = (src: string) =>
        new Promise<HTMLImageElement>((res) => {
          const i = new Image();
          i.onload = () => res(i);
          i.src = src;
        });

      const [imgElA, imgElB] = await Promise.all([
        loadImg(renderA.dataUrl),
        loadImg(renderB.dataUrl),
      ]);

      const ctxA = canvasA.getContext('2d')!;
      const ctxB = canvasB.getContext('2d')!;
      const ctxDiff = canvasDiff.getContext('2d')!;
      ctxA.drawImage(imgElA, 0, 0, w, h);
      ctxB.drawImage(imgElB, 0, 0, w, h);

      const dataA = ctxA.getImageData(0, 0, w, h).data;
      const dataB = ctxB.getImageData(0, 0, w, h).data;
      const diffImgData = ctxDiff.createImageData(w, h);
      const diffData = diffImgData.data;

      let changedPixels = 0;
      const totalPixels = w * h;
      for (let i = 0; i < dataA.length; i += 4) {
        const delta =
          Math.abs(dataA[i] - dataB[i]) +
          Math.abs(dataA[i + 1] - dataB[i + 1]) +
          Math.abs(dataA[i + 2] - dataB[i + 2]);
        if (delta > 45) {
          changedPixels++;
          diffData[i] = 239;
          diffData[i + 1] = 68;
          diffData[i + 2] = 68;
          diffData[i + 3] = 255;
        } else {
          const gray = Math.round((dataA[i] + dataA[i + 1] + dataA[i + 2]) / 3);
          diffData[i] = gray;
          diffData[i + 1] = gray;
          diffData[i + 2] = gray;
          diffData[i + 3] = 110;
        }
      }
      ctxDiff.putImageData(diffImgData, 0, 0);

      // Compute line-by-line text diff
      const linesA = textA.plainText.split('\n').map((s) => s.trim()).filter(Boolean);
      const linesB = textB.plainText.split('\n').map((s) => s.trim()).filter(Boolean);
      const linesDiff: { type: 'same' | 'added' | 'removed'; text: string }[] = [];

      const setA = new Set(linesA);
      const setB = new Set(linesB);

      for (const l of linesA) {
        if (setB.has(l)) {
          linesDiff.push({ type: 'same', text: l });
        } else {
          linesDiff.push({ type: 'removed', text: l });
        }
      }
      for (const l of linesB) {
        if (!setA.has(l)) {
          linesDiff.push({ type: 'added', text: l });
        }
      }

      setCompResult({
        imgA: renderA.dataUrl,
        imgB: renderB.dataUrl,
        diffImg: canvasDiff.toDataURL('image/png'),
        diffPercentage: Number(((changedPixels / Math.max(1, totalPixels)) * 100).toFixed(2)),
        linesDiff,
      });
      setStatusMessage('Comparison complete.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRunBatchProcessor = async (exportMode: 'pdf' | 'zip') => {
    if (batchFiles.length === 0) return;
    setIsProcessing(true);
    setStatusMessage(`Batch processing ${batchFiles.length} file(s)...`);
    try {
      const processedImages: { name: string; dataUrl: string }[] = [];
      for (let i = 0; i < batchFiles.length; i++) {
        const f = batchFiles[i];
        if (!f.type.startsWith('image/')) continue;
        const rawUrl = await readFileAsDataUrl(f);
        const rendered = await renderScannedPage(
          rawUrl,
          DEFAULT_CORNERS,
          0,
          0,
          batchFilter,
          DEFAULT_ADJUSTMENTS
        );
        processedImages.push({
          name: `${sanitizeFileName(f.name)}_${batchFilter}.jpg`,
          dataUrl: rendered.processedDataUrl,
        });
      }

      if (processedImages.length === 0) {
        throw new Error('Please upload image files (JPG, PNG, WebP) for batch scan filtering.');
      }

      if (exportMode === 'pdf') {
        const pdfOut = await createPdfFromImages(
          processedImages.map((p) => ({ dataUrl: p.dataUrl })),
          {
            paperSize: 'A4',
            orientation: 'auto',
            margin: 'small',
            quality: 'high',
            fitMode: 'contain',
            fileName: 'Mahal_Scan_Batch_Output.pdf',
          }
        );
        downloadUint8Array(pdfOut, 'Mahal_Scan_Batch_Output.pdf');
        setStatusMessage(`Batch processed ${processedImages.length} image(s) into a single PDF.`);
      } else {
        await createAndDownloadZip(
          processedImages.map((p) => ({ name: p.name, data: p.dataUrl })),
          'Mahal_Scan_Batch_Images.zip'
        );
        setStatusMessage(`Batch processed ${processedImages.length} image(s) into a ZIP archive.`);
      }
    } catch (err: any) {
      setStatusMessage(`Batch error: ${err?.message || 'Failed'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredTools = TOOLS_CATALOG.filter((tool) => {
    const matchesCat = selectedCat === 'all' || tool.category === selectedCat;
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !q ||
      tool.name.toLowerCase().includes(q) ||
      tool.description.toLowerCase().includes(q) ||
      tool.categoryLabel.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const handleCatalogToolSelect = (tool: ToolDefinition) => {
    recordRecentTool(tool.id);
    navigate(tool.route);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Specialist Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-royal-600">
            <LayoutGrid className="w-4 h-4" />
            <span>Complete Platform Directory &amp; Advanced Document Studios</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            All Mahal Scan Document Tools
          </h1>
        </div>

        {/* Quick Switcher for Specialist Built-in Tools */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['catalog', 'All Tools Directory', LayoutGrid],
              ['viewer', 'PDF Reader & Print', BookOpen],
              ['page-numbers', 'Page Numbers', Hash],
              ['header-footer', 'Headers & Footers', LayoutTemplate],
              ['compare', 'Compare PDFs', Columns],
              ['extract-images', 'Extract Images', Images],
              ['metadata', 'Metadata & Bookmarks', FileCode],
              ['batch', 'Batch Processor', Layers],
            ] as [SpecialistToolId, string, any][]
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => switchStudio(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                activeStudio === id
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-brandCyan-400" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {statusMessage && (
        <div className="bg-royal-50 border border-royal-200 rounded-xl px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm text-royal-900">
          {isProcessing ? (
            <RefreshCw className="w-4 h-4 text-royal-600 animate-spin" />
          ) : (
            <Check className="w-4 h-4 text-emerald-600" />
          )}
          <span>{statusMessage}</span>
        </div>
      )}

      {/*Shared file input for single-PDF specialist studios */}
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf,application/pdf"
        onChange={handleLoadSharedPdf}
        className="hidden"
      />

      {/* VIEW 0: FULL SEARCHABLE TOOLS CATALOG */}
      {activeStudio === 'catalog' && (
        <div className="space-y-6">
          {/* Search & Category Filter */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 shadow-sm">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any tool (e.g., Scan, Merge, Word, OCR, Compress, Watermark, Redact)..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-royal-600 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedCat('all')}
                className={`px-3 py-2 rounded-xl text-xs font-bold ${
                  selectedCat === 'all'
                    ? 'bg-royal-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                All ({TOOLS_CATALOG.length})
              </button>
              {(Object.keys(CATEGORY_LABELS) as ToolCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCat(cat)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold ${
                    selectedCat === cat
                      ? 'bg-royal-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {CATEGORY_LABELS[cat]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
            {filteredTools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => handleCatalogToolSelect(tool)}
                className="flex flex-col justify-between p-3 sm:p-5 rounded-xl sm:rounded-2xl bg-white border border-slate-200 hover:border-royal-500 shadow-sm hover:shadow-md transition-all text-left group"
              >
                <div>
                  <div className="flex items-center justify-between gap-1.5 mb-2 sm:mb-3">
                    <div className="p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-royal-50 text-royal-600 group-hover:bg-royal-600 group-hover:text-white transition-colors shrink-0">
                      <ToolIcon name={tool.iconName} className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <span className="text-[10px] sm:text-[11px] font-semibold text-slate-400 truncate hidden sm:inline">
                      {tool.categoryLabel}
                    </span>
                  </div>
                  <h3 className="font-bold text-xs sm:text-base text-navy-900 group-hover:text-royal-600 leading-snug">
                    {tool.name}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-slate-600 mt-1 sm:mt-1.5 leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-none">
                    {tool.description}
                  </p>
                </div>
                <div className="mt-2.5 sm:mt-4 pt-2 sm:pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs font-bold text-royal-600">
                  <span>Open</span>
                  <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 1: PDF READER & PRINT STUDIO */}
      {activeStudio === 'viewer' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-navy-900">PDF Reader &amp; Print Studio</h2>
              <p className="text-xs text-slate-600">
                View multi-page PDF documents, zoom, inspect dimensions, share, or print directly from your browser.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-royal-600 text-white text-xs font-bold"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Open PDF</span>
              </button>
              {pdfBytes && (
                <>
                  <button
                    type="button"
                    onClick={handlePrintPdf}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold"
                  >
                    <Printer className="w-3.5 h-3.5 text-brandCyan-400" />
                    <span>Print PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      shareOrDownloadBlob(
                        new Blob([pdfBytes], { type: 'application/pdf' }),
                        fileName
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold"
                  >
                    <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Share / Download</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {!pdfBytes ? (
            <div className="text-center py-12">
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-royal-600 text-white text-sm font-bold"
              >
                <Upload className="w-4 h-4" />
                <span>Select PDF to View &amp; Print</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-slate-100 px-4 py-2.5 rounded-xl">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={viewerPage <= 1}
                    onClick={() => setViewerPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-bold text-navy-900">
                    Page {viewerPage} of {pdfInfo?.pageCount || 1}
                  </span>
                  <button
                    type="button"
                    disabled={viewerPage >= (pdfInfo?.pageCount || 1)}
                    onClick={() => setViewerPage((p) => p + 1)}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setViewerZoom((z) => Math.max(0.7, Number((z - 0.2).toFixed(1))))}
                    className="p-1.5 rounded-lg bg-white border border-slate-200"
                  >
                    <ZoomOut className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-mono font-bold">
                    {Math.round(viewerZoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewerZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(1))))}
                    className="p-1.5 rounded-lg bg-white border border-slate-200"
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="bg-slate-800 rounded-xl p-6 flex justify-center overflow-auto max-h-[680px]">
                {viewerImgUrl && (
                  <img src={viewerImgUrl} alt="PDF Page" className="shadow-2xl rounded" />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: PAGE NUMBERS STUDIO */}
      {activeStudio === 'page-numbers' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl mx-auto space-y-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-navy-900">Add Page Numbers to PDF</h2>
              <p className="text-xs text-slate-600">
                Insert formatted page numbers at any header or footer position.
              </p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="px-4 py-2 rounded-xl bg-royal-600 text-white text-xs font-bold"
            >
              {pdfBytes ? 'Change PDF' : 'Select PDF'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Position</label>
              <select
                value={numPosition}
                onChange={(e) => setNumPosition(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="bottom-center">Bottom Center</option>
                <option value="bottom-right">Bottom Right</option>
                <option value="bottom-left">Bottom Left</option>
                <option value="top-center">Top Center</option>
                <option value="top-right">Top Right</option>
                <option value="top-left">Top Left</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Number Format</label>
              <select
                value={numFormat}
                onChange={(e) => setNumFormat(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              >
                <option value="page-x-of-y">Page 1 of N</option>
                <option value="x-slash-y">1 / N</option>
                <option value="number-only">1, 2, 3...</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Start Number</label>
              <input
                type="number"
                min={1}
                value={startNum}
                onChange={(e) => setStartNum(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!pdfBytes || isProcessing}
            onClick={handleApplyPageNumbers}
            className="w-full py-3 rounded-xl bg-royal-600 hover:bg-royal-700 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Apply Page Numbers &amp; Download PDF</span>
          </button>
        </div>
      )}

      {/* VIEW 3: HEADERS & FOOTERS STUDIO */}
      {activeStudio === 'header-footer' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-3xl mx-auto space-y-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-navy-900">Add Headers &amp; Footers</h2>
              <p className="text-xs text-slate-600">
                Use tokens <code className="bg-slate-100 px-1 rounded">{'{page}'}</code>,{' '}
                <code className="bg-slate-100 px-1 rounded">{'{total}'}</code>, and{' '}
                <code className="bg-slate-100 px-1 rounded">{'{date}'}</code> for dynamic values.
              </p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="px-4 py-2 rounded-xl bg-royal-600 text-white text-xs font-bold"
            >
              {pdfBytes ? 'Change PDF' : 'Select PDF'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Header Left</label>
              <input
                type="text"
                value={headerLeft}
                onChange={(e) => setHeaderLeft(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Header Center</label>
              <input
                type="text"
                value={headerCenter}
                onChange={(e) => setHeaderCenter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Header Right</label>
              <input
                type="text"
                value={headerRight}
                onChange={(e) => setHeaderRight(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Footer Left</label>
              <input
                type="text"
                value={footerLeft}
                onChange={(e) => setFooterLeft(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Footer Center</label>
              <input
                type="text"
                value={footerCenter}
                onChange={(e) => setFooterCenter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Footer Right</label>
              <input
                type="text"
                value={footerRight}
                onChange={(e) => setFooterRight(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!pdfBytes || isProcessing}
            onClick={handleApplyHeadersFooters}
            className="w-full py-3 rounded-xl bg-royal-600 hover:bg-royal-700 disabled:opacity-40 text-white font-bold text-sm flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Apply Headers &amp; Footers &amp; Download PDF</span>
          </button>
        </div>
      )}

      {/* VIEW 4: COMPARE TWO PDFs */}
      {activeStudio === 'compare' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
          <div>
            <h2 className="text-lg font-extrabold text-navy-900">
              Visual &amp; Text Document Comparison
            </h2>
            <p className="text-xs text-slate-600">
              Select two PDF versions to inspect a pixel-level visual difference highlight map and a line-by-line text comparison.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="p-5 rounded-xl border-2 border-dashed border-slate-300 hover:border-royal-500 text-center cursor-pointer bg-slate-50">
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const buf = await readFileAsArrayBuffer(f);
                    setCompFileA({ name: f.name, bytes: new Uint8Array(buf) });
                  }
                }}
                className="hidden"
              />
              <div className="text-xs font-bold text-navy-900">
                {compFileA ? `Document A: ${compFileA.name}` : 'Select Document A (Original PDF)'}
              </div>
            </label>

            <label className="p-5 rounded-xl border-2 border-dashed border-slate-300 hover:border-royal-500 text-center cursor-pointer bg-slate-50">
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const buf = await readFileAsArrayBuffer(f);
                    setCompFileB({ name: f.name, bytes: new Uint8Array(buf) });
                  }
                }}
                className="hidden"
              />
              <div className="text-xs font-bold text-navy-900">
                {compFileB ? `Document B: ${compFileB.name}` : 'Select Document B (Revised PDF)'}
              </div>
            </label>
          </div>

          <button
            type="button"
            disabled={!compFileA || !compFileB || isProcessing}
            onClick={handleRunComparison}
            className="w-full py-3 rounded-xl bg-royal-600 hover:bg-royal-700 disabled:opacity-40 text-white font-bold text-sm"
          >
            Compare Documents Now
          </button>

          {compResult && (
            <div className="space-y-6 pt-4 border-t border-slate-200">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                  <div className="text-xs font-bold text-navy-900 mb-2">Document A</div>
                  <img src={compResult.imgA} alt="Doc A" className="mx-auto max-h-72 rounded" />
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-center">
                  <div className="text-xs font-bold text-navy-900 mb-2">Document B</div>
                  <img src={compResult.imgB} alt="Doc B" className="mx-auto max-h-72 rounded" />
                </div>
                <div className="p-3 bg-rose-50/40 rounded-xl border border-rose-200 text-center">
                  <div className="text-xs font-bold text-rose-800 mb-2">
                    Visual Diff Map ({compResult.diffPercentage}% Pixels Changed)
                  </div>
                  <img src={compResult.diffImg} alt="Diff" className="mx-auto max-h-72 rounded" />
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Line-by-Line Text Comparison
                </h3>
                <div className="p-4 rounded-xl bg-slate-900 text-xs font-mono space-y-1 max-h-60 overflow-y-auto">
                  {compResult.linesDiff.map((line, i) => (
                    <div
                      key={i}
                      className={
                        line.type === 'added'
                          ? 'text-emerald-400'
                          : line.type === 'removed'
                          ? 'text-rose-400 line-through'
                          : 'text-slate-300'
                      }
                    >
                      {line.type === 'added' ? '+ ' : line.type === 'removed' ? '- ' : '  '}
                      {line.text}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: EXTRACT IMAGES FROM PDF */}
      {activeStudio === 'extract-images' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-navy-900">Extract Images &amp; Visuals from PDF</h2>
              <p className="text-xs text-slate-600">
                Extract high-resolution PNG graphics from all pages of your PDF and save individually or as a ZIP.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="px-4 py-2 rounded-xl bg-royal-600 text-white text-xs font-bold"
              >
                {pdfBytes ? 'Change PDF' : 'Select PDF'}
              </button>
              {pdfBytes && (
                <button
                  type="button"
                  onClick={handleExtractImages}
                  className="px-4 py-2 rounded-xl bg-navy-900 text-white text-xs font-bold"
                >
                  Extract Now
                </button>
              )}
            </div>
          </div>

          {extractedImgs.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-navy-900">
                  Extracted Images ({extractedImgs.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    createAndDownloadZip(
                      extractedImgs.map((img) => ({
                        name: `extracted_page_${img.page}.png`,
                        data: img.dataUrl,
                      })),
                      'extracted_pdf_images.zip'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Download All as ZIP</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {extractedImgs.map((img) => (
                  <div
                    key={img.page}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2"
                  >
                    <img
                      src={img.dataUrl}
                      alt={`Page ${img.page}`}
                      className="w-full h-40 object-contain bg-white rounded border"
                    />
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold">Page {img.page}</span>
                      <button
                        type="button"
                        onClick={() =>
                          downloadDataUrl(img.dataUrl, `extracted_page_${img.page}.png`)
                        }
                        className="text-royal-600 font-bold"
                      >
                        Save PNG
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 6: METADATA & BOOKMARKS */}
      {activeStudio === 'metadata' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-3xl mx-auto space-y-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-lg font-extrabold text-navy-900">
                PDF Document Metadata &amp; Bookmarks
              </h2>
              <p className="text-xs text-slate-600">
                View and edit standard PDF properties (Title, Author, Subject, Keywords) and add navigable PDF Bookmarks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => pdfInputRef.current?.click()}
              className="px-4 py-2 rounded-xl bg-royal-600 text-white text-xs font-bold"
            >
              {pdfBytes ? 'Change PDF' : 'Select PDF'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Document Title</label>
              <input
                type="text"
                value={metaTitle}
                onChange={(e) => setMetaTitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Author</label>
              <input
                type="text"
                value={metaAuthor}
                onChange={(e) => setMetaAuthor(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Subject</label>
              <input
                type="text"
                value={metaSubject}
                onChange={(e) => setMetaSubject(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Keywords (comma separated)
              </label>
              <input
                type="text"
                value={metaKeywords}
                onChange={(e) => setMetaKeywords(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>

          {/* Bookmarks Editor */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                PDF Outlines / Bookmarks ({bookmarks.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setBookmarks((prev) => [
                    ...prev,
                    { title: `Section ${prev.length + 1}`, pageNumber1Based: 1 },
                  ])
                }
                className="inline-flex items-center gap-1 text-xs font-bold text-royal-600"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Bookmark</span>
              </button>
            </div>

            {bookmarks.map((bm, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={bm.title}
                  onChange={(e) =>
                    setBookmarks((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, title: e.target.value } : item))
                    )
                  }
                  placeholder="Bookmark title..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  max={pdfInfo?.pageCount || 999}
                  value={bm.pageNumber1Based}
                  onChange={(e) =>
                    setBookmarks((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, pageNumber1Based: Math.max(1, parseInt(e.target.value, 10) || 1) }
                          : item
                      )
                    )
                  }
                  className="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setBookmarks((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-rose-600 p-1"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={!pdfBytes || isProcessing}
            onClick={handleSaveMetadataAndBookmarks}
            className="w-full py-3 rounded-xl bg-royal-600 hover:bg-royal-700 disabled:opacity-40 text-white font-bold text-sm"
          >
            Save Metadata &amp; Bookmarks to PDF
          </button>
        </div>
      )}

      {/* VIEW 7: BATCH PROCESSOR */}
      {activeStudio === 'batch' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 max-w-3xl mx-auto space-y-5 shadow-sm">
          <div>
            <h2 className="text-lg font-extrabold text-navy-900">
              Batch Document Scan &amp; Export Processor
            </h2>
            <p className="text-xs text-slate-600">
              Upload multiple document images simultaneously, apply a unified scan enhancement filter across the entire batch, and export as a single PDF or ZIP archive.
            </p>
          </div>

          <label className="block p-8 rounded-2xl border-2 border-dashed border-slate-300 hover:border-royal-500 text-center cursor-pointer bg-slate-50">
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => e.target.files && setBatchFiles(Array.from(e.target.files))}
              className="hidden"
            />
            <Upload className="w-8 h-8 text-royal-600 mx-auto mb-2" />
            <div className="text-sm font-bold text-navy-900">
              {batchFiles.length > 0
                ? `${batchFiles.length} image(s) queued for batch processing`
                : 'Select Multiple Document Images (JPG, PNG, WebP)'}
            </div>
          </label>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Batch Enhancement Filter
            </label>
            <select
              value={batchFilter}
              onChange={(e) => setBatchFilter(e.target.value as ScanFilterType)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
            >
              {SCAN_FILTER_LIST.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label} — {f.description}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={batchFiles.length === 0 || isProcessing}
              onClick={() => handleRunBatchProcessor('pdf')}
              className="py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 disabled:opacity-40 text-white font-bold text-xs sm:text-sm"
            >
              Process Batch &amp; Export Merged PDF
            </button>
            <button
              type="button"
              disabled={batchFiles.length === 0 || isProcessing}
              onClick={() => handleRunBatchProcessor('zip')}
              className="py-3 px-4 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-40 text-white font-bold text-xs sm:text-sm"
            >
              Process Batch &amp; Export ZIP Images
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
