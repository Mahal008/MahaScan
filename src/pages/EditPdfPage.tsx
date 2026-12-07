import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Edit3,
  Stamp,
  Type,
  Highlighter,
  Underline,
  Strikethrough,
  PenTool,
  Square,
  Circle,
  ArrowUpRight,
  MessageSquare,
  Image as ImageIcon,
  FileSignature,
  Upload,
  Download,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Check,
  Info,
  Sparkles,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { AnnotationItem, AnnotationType, Point2D, WatermarkSettings } from '../types';
import {
  applyAnnotationsToPdf,
  applyWatermarkToPdf,
  createPdfFromText,
  loadPdfJsDocument,
  removeAuthorizedWatermarks,
  renderPdfPageToDataUrl,
} from '../services/pdfEngine';
import {
  downloadUint8Array,
  readFileAsArrayBuffer,
  readFileAsDataUrl,
  sanitizeFileName,
} from '../utils/fileHelpers';
import { recordRecentTool } from '../data/toolsCatalog';

export const EditPdfPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'watermark' ? 'watermark' : 'annotate';
  const [activeTab, setActiveTab] = useState<'annotate' | 'watermark'>(initialTab);

  // Loaded PDF state
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [fileName, setFileName] = useState<string>('Mahal_Scan_Edited.pdf');
  const [pageCount, setPageCount] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(1); // 1-based
  const [pageImageUrl, setPageImageUrl] = useState<string>('');

  // Annotation state
  const [selectedTool, setSelectedTool] = useState<AnnotationType>('text');
  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);
  const [activeColor, setActiveColor] = useState<string>('#1d4ed8');
  const [textInput, setTextInput] = useState<string>('Approved by Mahal Scan');
  const [fontSize, setFontSize] = useState<number>(16);
  const [strokeWidth, setStrokeWidth] = useState<number>(3);

  // Freehand drawing state
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [currentStroke, setCurrentStroke] = useState<Point2D[]>([]);
  const canvasOverlayRef = useRef<HTMLDivElement | null>(null);
  const imageAnnotInputRef = useRef<HTMLInputElement | null>(null);

  // Watermark state
  const [watermark, setWatermark] = useState<WatermarkSettings>({
    type: 'text',
    text: 'CONFIDENTIAL • MAHAL SCAN',
    opacity: 0.28,
    fontSize: 42,
    color: '#1d4ed8',
    rotation: 45,
    position: 'diagonal',
    pageSelection: 'all',
    customRange: '1',
    scale: 0.5,
  });
  const watermarkImageInputRef = useRef<HTMLInputElement | null>(null);

  // Processing & Status
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'watermark') {
      setActiveTab('watermark');
      recordRecentTool('watermark-pdf');
    } else {
      setActiveTab('annotate');
      recordRecentTool('edit-pdf');
    }
  }, [searchParams]);

  const loadPdfBuffer = async (bytes: Uint8Array, name: string) => {
    setIsProcessing(true);
    setStatusMessage('Loading PDF document...');
    try {
      const pdf = await loadPdfJsDocument(bytes);
      const count = pdf.numPages;
      await pdf.destroy();

      setPdfBytes(bytes);
      setFileName(name);
      setPageCount(count);
      setCurrentPage(1);
      setAnnotations([]);

      const rendered = await renderPdfPageToDataUrl(bytes, 1, 1.5);
      setPageImageUrl(rendered.dataUrl);
      setStatusMessage(`Loaded "${name}" (${count} page${count > 1 ? 's' : ''}).`);
    } catch (err: any) {
      setStatusMessage(`Error loading PDF: ${err?.message || 'Corrupted or encrypted PDF'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  useEffect(() => {
    if (!pdfBytes || currentPage < 1 || currentPage > pageCount) return;
    let cancelled = false;
    renderPdfPageToDataUrl(pdfBytes, currentPage, 1.5).then((res) => {
      if (!cancelled) setPageImageUrl(res.dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, currentPage, pageCount]);

  const handleUploadPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await readFileAsArrayBuffer(file);
    await loadPdfBuffer(new Uint8Array(buf), file.name);
    e.target.value = '';
  };

  const handleLoadSamplePdf = async () => {
    const sampleBytes = await createPdfFromText(
      'Mahal Scan Service Agreement & Review Copy',
      [
        '1. PURPOSE OF DOCUMENT',
        'This sample PDF document is generated locally in your browser so you can test PDF annotations, text overlays, freehand ink, highlights, shapes, stamps, and watermarks.',
        '',
        '2. ANNOTATION & EDITING CAPABILITIES',
        'Use the toolbar on the right to click anywhere on the document page to place text, highlights, underlines, strikethroughs, rectangles, circles, arrows, sticky comments, or uploaded images.',
        '',
        '3. WATERMARK MANAGEMENT',
        'Switch to the Watermark Management tab to apply diagonal or tiled text/logo watermarks with custom opacity and rotation, or remove authorized editable watermarks.',
      ].join('\n'),
      {
        paperSize: 'A4',
        orientation: 'portrait',
        margin: 'normal',
        quality: 'high',
        fitMode: 'contain',
        fileName: 'Sample_Agreement.pdf',
      }
    );
    await loadPdfBuffer(sampleBytes, 'Sample_Agreement.pdf');
  };

  // Interactive page click / draw handler for placing annotations
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeTab !== 'annotate' || !canvasOverlayRef.current) return;
    const rect = canvasOverlayRef.current.getBoundingClientRect();
    const nx = Math.min(0.95, Math.max(0.02, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.min(0.95, Math.max(0.02, (e.clientY - rect.top) / Math.max(1, rect.height)));

    if (selectedTool === 'draw') {
      setIsDrawing(true);
      setCurrentStroke([{ x: nx, y: ny }]);
      return;
    }

    if (selectedTool === 'image' || selectedTool === 'signature') {
      imageAnnotInputRef.current?.click();
      return;
    }

    const defaultW =
      selectedTool === 'highlight' || selectedTool === 'underline' || selectedTool === 'strikethrough'
        ? 0.32
        : selectedTool === 'comment'
        ? 0.28
        : 0.2;
    const defaultH =
      selectedTool === 'highlight'
        ? 0.045
        : selectedTool === 'underline' || selectedTool === 'strikethrough'
        ? 0.025
        : selectedTool === 'comment'
        ? 0.09
        : 0.1;

    const newItem: AnnotationItem = {
      id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      pageIndex: currentPage - 1,
      type: selectedTool,
      x: Number(nx.toFixed(3)),
      y: Number(ny.toFixed(3)),
      width: defaultW,
      height: defaultH,
      color: selectedTool === 'highlight' ? '#facc15' : activeColor,
      opacity: selectedTool === 'highlight' ? 0.4 : 1,
      strokeWidth,
      text: selectedTool === 'text' || selectedTool === 'comment' ? textInput : undefined,
      fontSize,
    };

    setAnnotations((prev) => [...prev, newItem]);
    setStatusMessage(`Added ${selectedTool} annotation at page ${currentPage}.`);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawing || selectedTool !== 'draw' || !canvasOverlayRef.current) return;
    const rect = canvasOverlayRef.current.getBoundingClientRect();
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
    setCurrentStroke((prev) => [...prev, { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) }]);
  };

  const handleCanvasPointerUp = () => {
    if (isDrawing && currentStroke.length > 1) {
      const xs = currentStroke.map((p) => p.x);
      const ys = currentStroke.map((p) => p.y);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      const maxX = Math.max(...xs);
      const maxY = Math.max(...ys);

      const newDraw: AnnotationItem = {
        id: `draw_${Date.now()}`,
        pageIndex: currentPage - 1,
        type: 'draw',
        x: minX,
        y: minY,
        width: Math.max(0.02, maxX - minX),
        height: Math.max(0.02, maxY - minY),
        color: activeColor,
        opacity: 1,
        strokeWidth,
        points: currentStroke,
      };
      setAnnotations((prev) => [...prev, newDraw]);
    }
    setIsDrawing(false);
    setCurrentStroke([]);
  };

  const handleUploadImageAnnotation = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    const newItem: AnnotationItem = {
      id: `img_${Date.now()}`,
      pageIndex: currentPage - 1,
      type: selectedTool === 'signature' ? 'signature' : 'image',
      x: 0.35,
      y: 0.4,
      width: 0.25,
      height: 0.12,
      color: activeColor,
      opacity: 1,
      imageDataUrl: dataUrl,
    };
    setAnnotations((prev) => [...prev, newItem]);
    setStatusMessage(`Inserted ${newItem.type} on page ${currentPage}.`);
    e.target.value = '';
  };

  const handleSaveAnnotatedPdf = async () => {
    if (!pdfBytes) return;
    setIsProcessing(true);
    setStatusMessage('Embedding annotations into PDF document...');
    try {
      const modifiedBytes = await applyAnnotationsToPdf(pdfBytes, annotations);
      setPdfBytes(modifiedBytes);
      setAnnotations([]);
      const rendered = await renderPdfPageToDataUrl(modifiedBytes, currentPage, 1.5);
      setPageImageUrl(rendered.dataUrl);

      const outName = sanitizeFileName(fileName, 'pdf');
      downloadUint8Array(modifiedBytes, `annotated_${outName}`);
      setStatusMessage(`Saved and downloaded "annotated_${outName}".`);
    } catch (err: any) {
      setStatusMessage(`Failed to save annotations: ${err?.message || 'Error'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyWatermark = async () => {
    if (!pdfBytes) return;
    setIsProcessing(true);
    setStatusMessage('Applying watermark to PDF...');
    try {
      const watermarkedBytes = await applyWatermarkToPdf(pdfBytes, watermark);
      setPdfBytes(watermarkedBytes);
      const rendered = await renderPdfPageToDataUrl(watermarkedBytes, currentPage, 1.5);
      setPageImageUrl(rendered.dataUrl);

      const outName = sanitizeFileName(fileName, 'pdf');
      downloadUint8Array(watermarkedBytes, `watermarked_${outName}`);
      setStatusMessage(`Applied watermark and downloaded "watermarked_${outName}".`);
    } catch (err: any) {
      setStatusMessage(`Error applying watermark: ${err?.message || 'Failed'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleRemoveWatermarks = async () => {
    if (!pdfBytes) return;
    setIsProcessing(true);
    setStatusMessage('Inspecting PDF for authorized editable watermark layers...');
    try {
      const { pdfBytes: cleaned, removedCount, message } = await removeAuthorizedWatermarks(pdfBytes);
      setPdfBytes(cleaned);
      const rendered = await renderPdfPageToDataUrl(cleaned, currentPage, 1.5);
      setPageImageUrl(rendered.dataUrl);
      setStatusMessage(message);

      if (removedCount > 0) {
        const outName = sanitizeFileName(fileName, 'pdf');
        downloadUint8Array(cleaned, `cleaned_${outName}`);
      }
    } catch (err: any) {
      setStatusMessage(`Error inspecting watermarks: ${err?.message || 'Failed'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const pageAnnotations = annotations.filter((a) => a.pageIndex === currentPage - 1);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-royal-600">
            <Edit3 className="w-4 h-4" />
            <span>Module Four • PDF Editing, Annotation &amp; Watermark Studio</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            Edit, Annotate &amp; Watermark PDF
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Add text overlays, highlights, underlines, strikethroughs, freehand ink, shapes, arrows, comments, signatures, and customizable watermarks.
          </p>
        </div>

        {/* Tab Switcher + Upload */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setActiveTab('annotate');
                setSearchParams({ tab: 'annotate' });
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'annotate'
                  ? 'bg-white text-navy-900 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5 text-royal-600" />
              <span>Annotate &amp; Overlay</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('watermark');
                setSearchParams({ tab: 'watermark' });
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                activeTab === 'watermark'
                  ? 'bg-white text-navy-900 shadow-sm'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              <Stamp className="w-3.5 h-3.5 text-brandCyan-600" />
              <span>Watermarks</span>
            </button>
          </div>

          <input
            ref={pdfFileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleUploadPdf}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => pdfFileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs font-bold shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>Open PDF</span>
          </button>

          {!pdfBytes && (
            <button
              type="button"
              onClick={handleLoadSamplePdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold"
            >
              <Sparkles className="w-3.5 h-3.5 text-brandGold-500" />
              <span>Load Sample PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Clear Distinction Info Banner */}
      <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700">
        <Info className="w-4 h-4 text-royal-600 shrink-0 mt-0.5" />
        <div>
          <strong className="text-navy-900">Overlay &amp; Annotation Mode:</strong> Annotations, text boxes, shapes, ink drawings, and signatures are added as standard PDF vector/image overlays on top of the page. Existing underlying PDF text streams remain intact unless converted via PDF-to-Word.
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

      {/* Empty State */}
      {!pdfBytes && (
        <div className="bg-white rounded-3xl border-2 border-dashed border-slate-300 p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-royal-50 text-royal-600 flex items-center justify-center mx-auto">
            <Edit3 className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto">
            <h2 className="text-lg font-bold text-navy-900">Upload a PDF Document to Begin</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Select a PDF file from your computer or phone to add annotations, drawings, comments, signatures, or watermarks.
            </p>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => pdfFileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-sm font-bold shadow-sm"
            >
              <Upload className="w-4 h-4" />
              <span>Select PDF File</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSamplePdf}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold"
            >
              <Sparkles className="w-4 h-4 text-brandGold-500" />
              <span>Try Sample PDF</span>
            </button>
          </div>
        </div>
      )}

      {/* Active PDF Workspace */}
      {pdfBytes && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 7 Columns: Interactive Page Canvas */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Page Navigation Bar */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-bold text-navy-900">
                    Page {currentPage} of {pageCount}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= pageCount}
                    onClick={() => setCurrentPage((p) => Math.min(pageCount, p + 1))}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <span className="text-xs text-slate-500">
                  {activeTab === 'annotate'
                    ? selectedTool === 'draw'
                      ? 'Drag on page to draw freehand ink'
                      : `Click anywhere on page to place ${selectedTool}`
                    : 'Previewing page for watermark'}
                </span>
              </div>

              {/* Interactive Page Viewport */}
              <div className="p-4 sm:p-6 bg-slate-800 flex items-center justify-center overflow-auto">
                <div
                  ref={canvasOverlayRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  className="relative inline-block shadow-2xl cursor-crosshair select-none touch-none"
                >
                  {pageImageUrl && (
                    <img
                      src={pageImageUrl}
                      alt={`PDF Page ${currentPage}`}
                      className="max-h-[620px] w-auto block pointer-events-none"
                    />
                  )}

                  {/* Live Annotation Overlays for Current Page */}
                  {pageAnnotations.map((ann) => (
                    <div
                      key={ann.id}
                      style={{
                        left: `${ann.x * 100}%`,
                        top: `${ann.y * 100}%`,
                        width: `${ann.width * 100}%`,
                        height: `${ann.height * 100}%`,
                      }}
                      className="absolute pointer-events-none"
                    >
                      {ann.type === 'text' && (
                        <span
                          style={{
                            color: ann.color,
                            fontSize: `${ann.fontSize || 14}px`,
                          }}
                          className="font-bold whitespace-nowrap drop-shadow-sm"
                        >
                          {ann.text}
                        </span>
                      )}
                      {ann.type === 'highlight' && (
                        <div
                          style={{ backgroundColor: ann.color, opacity: 0.4 }}
                          className="w-full h-full rounded-sm"
                        />
                      )}
                      {ann.type === 'underline' && (
                        <div
                          style={{ borderBottom: `3px solid ${ann.color}` }}
                          className="w-full h-full"
                        />
                      )}
                      {ann.type === 'strikethrough' && (
                        <div className="w-full h-full flex items-center">
                          <div
                            style={{ backgroundColor: ann.color, height: '3px' }}
                            className="w-full"
                          />
                        </div>
                      )}
                      {ann.type === 'rectangle' && (
                        <div
                          style={{ border: `2.5px solid ${ann.color}` }}
                          className="w-full h-full"
                        />
                      )}
                      {ann.type === 'circle' && (
                        <div
                          style={{ border: `2.5px solid ${ann.color}` }}
                          className="w-full h-full rounded-full"
                        />
                      )}
                      {ann.type === 'comment' && (
                        <div className="bg-amber-100 border border-amber-500 p-1.5 rounded shadow text-[10px] text-navy-950 font-medium">
                          <strong className="block text-[9px] text-amber-800">NOTE:</strong>
                          {ann.text}
                        </div>
                      )}
                      {(ann.type === 'image' || ann.type === 'signature') && ann.imageDataUrl && (
                        <img
                          src={ann.imageDataUrl}
                          alt="Overlay"
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                  ))}

                  {/* SVG overlay for Freehand Drawings & Arrows */}
                  <svg
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                  >
                    {pageAnnotations
                      .filter((a) => a.type === 'draw' && a.points)
                      .map((a) => (
                        <polyline
                          key={a.id}
                          fill="none"
                          stroke={a.color}
                          strokeWidth="0.6"
                          points={a.points!.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                        />
                      ))}
                    {pageAnnotations
                      .filter((a) => a.type === 'arrow')
                      .map((a) => (
                        <line
                          key={a.id}
                          x1={a.x * 100}
                          y1={a.y * 100}
                          x2={(a.x + a.width) * 100}
                          y2={(a.y + a.height) * 100}
                          stroke={a.color}
                          strokeWidth="0.7"
                        />
                      ))}
                    {isDrawing && currentStroke.length > 1 && (
                      <polyline
                        fill="none"
                        stroke={activeColor}
                        strokeWidth="0.6"
                        points={currentStroke.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')}
                      />
                    )}
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* Right 5 Columns: Annotation Tools or Watermark Controls */}
          <div className="lg:col-span-5 space-y-4">
            {activeTab === 'annotate' ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-sm">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                    Select Annotation Tool
                  </label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {(
                      [
                        ['text', 'Add Text', Type],
                        ['highlight', 'Highlight', Highlighter],
                        ['underline', 'Underline', Underline],
                        ['strikethrough', 'Strike', Strikethrough],
                        ['draw', 'Freehand', PenTool],
                        ['rectangle', 'Rectangle', Square],
                        ['circle', 'Circle', Circle],
                        ['arrow', 'Arrow', ArrowUpRight],
                        ['comment', 'Comment', MessageSquare],
                        ['image', 'Add Image', ImageIcon],
                        ['signature', 'Signature', FileSignature],
                      ] as [AnnotationType, string, any][]
                    ).map(([id, label, Icon]) => {
                      const active = selectedTool === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setSelectedTool(id)}
                          className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-semibold transition-all ${
                            active
                              ? 'border-royal-600 bg-royal-50 text-royal-700 shadow-sm'
                              : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <Icon className="w-4 h-4 mb-1" />
                          <span className="text-[11px]">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <input
                    ref={imageAnnotInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadImageAnnotation}
                    className="hidden"
                  />
                </div>

                {/* Tool Properties */}
                <div className="pt-3 border-t border-slate-200 space-y-3">
                  {(selectedTool === 'text' || selectedTool === 'comment') && (
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {selectedTool === 'comment' ? 'Comment Note Text' : 'Text Content'}
                      </label>
                      <input
                        type="text"
                        value={textInput}
                        onChange={(e) => setTextInput(e.target.value)}
                        className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:border-royal-600 focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Annotation Color
                      </label>
                      <input
                        type="color"
                        value={activeColor}
                        onChange={(e) => setActiveColor(e.target.value)}
                        className="w-full h-9 rounded-lg border border-slate-300 cursor-pointer"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Font / Stroke Size ({fontSize}pt)
                      </label>
                      <input
                        type="range"
                        min={10}
                        max={36}
                        value={fontSize}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setFontSize(v);
                          setStrokeWidth(Math.max(1.5, Math.round(v / 6)));
                        }}
                        className="w-full accent-royal-600 mt-2"
                      />
                    </div>
                  </div>
                </div>

                {/* Placed Annotations List */}
                <div className="pt-3 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Pending Annotations ({annotations.length})
                    </span>
                    {annotations.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAnnotations([])}
                        className="text-xs font-semibold text-rose-600"
                      >
                        Clear All
                      </button>
                    )}
                  </div>

                  {annotations.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      Click or drag directly on the PDF page preview on the left to place annotations.
                    </p>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                      {annotations.map((a, idx) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                        >
                          <span className="font-medium text-slate-700 truncate">
                            #{idx + 1} • Page {a.pageIndex + 1} •{' '}
                            <strong className="uppercase">{a.type}</strong>{' '}
                            {a.text ? `("${a.text}")` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setAnnotations((prev) => prev.filter((item) => item.id !== a.id))
                            }
                            className="text-rose-600 hover:text-rose-800 p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleSaveAnnotatedPdf}
                  className="w-full py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Save &amp; Download Modified PDF</span>
                </button>
              </div>
            ) : (
              /* Watermark Management Panel */
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                <h2 className="text-base font-extrabold text-navy-900">Watermark Configuration</h2>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setWatermark((w) => ({ ...w, type: 'text' }))}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      watermark.type === 'text'
                        ? 'border-royal-600 bg-royal-50 text-royal-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Text Watermark
                  </button>
                  <button
                    type="button"
                    onClick={() => setWatermark((w) => ({ ...w, type: 'image' }))}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      watermark.type === 'image'
                        ? 'border-royal-600 bg-royal-50 text-royal-700'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    Image / Logo Watermark
                  </button>
                </div>

                {watermark.type === 'text' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Watermark Text
                    </label>
                    <input
                      type="text"
                      value={watermark.text}
                      onChange={(e) => setWatermark((w) => ({ ...w, text: e.target.value }))}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                    />
                  </div>
                ) : (
                  <div>
                    <input
                      ref={watermarkImageInputRef}
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const url = await readFileAsDataUrl(f);
                          setWatermark((w) => ({ ...w, imageDataUrl: url }));
                        }
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => watermarkImageInputRef.current?.click()}
                      className="w-full py-2.5 px-4 rounded-xl border border-dashed border-slate-300 hover:border-royal-500 text-xs font-bold text-royal-700 bg-slate-50"
                    >
                      {watermark.imageDataUrl
                        ? 'Change Watermark Logo Image'
                        : 'Upload Watermark Image (PNG/JPG)'}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Position</label>
                    <select
                      value={watermark.position}
                      onChange={(e) =>
                        setWatermark((w) => ({
                          ...w,
                          position: e.target.value as WatermarkSettings['position'],
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                    >
                      <option value="diagonal">Center Diagonal</option>
                      <option value="center">Center Horizontal</option>
                      <option value="tiled">Tiled Repeated Grid</option>
                      <option value="top-left">Top Left</option>
                      <option value="top-right">Top Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="bottom-right">Bottom Right</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Color
                    </label>
                    <input
                      type="color"
                      value={watermark.color}
                      onChange={(e) => setWatermark((w) => ({ ...w, color: e.target.value }))}
                      className="w-full h-9 rounded-lg border border-slate-300 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">Opacity</span>
                      <span className="font-mono text-royal-600">
                        {Math.round(watermark.opacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={1}
                      step={0.05}
                      value={watermark.opacity}
                      onChange={(e) =>
                        setWatermark((w) => ({ ...w, opacity: parseFloat(e.target.value) }))
                      }
                      className="w-full accent-royal-600"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">Font Size / Scale</span>
                      <span className="font-mono text-royal-600">{watermark.fontSize}pt</span>
                    </div>
                    <input
                      type="range"
                      min={18}
                      max={84}
                      value={watermark.fontSize}
                      onChange={(e) =>
                        setWatermark((w) => ({
                          ...w,
                          fontSize: Number(e.target.value),
                          scale: Number(e.target.value) / 80,
                        }))
                      }
                      className="w-full accent-royal-600"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">Rotation Angle</span>
                      <span className="font-mono text-royal-600">{watermark.rotation}°</span>
                    </div>
                    <input
                      type="range"
                      min={-90}
                      max={90}
                      value={watermark.rotation}
                      onChange={(e) =>
                        setWatermark((w) => ({ ...w, rotation: Number(e.target.value) }))
                      }
                      className="w-full accent-royal-600"
                    />
                  </div>
                </div>

                {/* Page Range */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <select
                    value={watermark.pageSelection}
                    onChange={(e) =>
                      setWatermark((w) => ({
                        ...w,
                        pageSelection: e.target.value as 'all' | 'custom',
                      }))
                    }
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="all">Apply to All Pages</option>
                    <option value="custom">Custom Page Range</option>
                  </select>
                  {watermark.pageSelection === 'custom' && (
                    <input
                      type="text"
                      value={watermark.customRange}
                      onChange={(e) =>
                        setWatermark((w) => ({ ...w, customRange: e.target.value }))
                      }
                      placeholder="e.g. 1-3, 5"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                    />
                  )}
                </div>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleApplyWatermark}
                  className="w-full py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
                >
                  <Stamp className="w-4 h-4" />
                  <span>Apply Watermark &amp; Download PDF</span>
                </button>

                {/* Authorized Editable Watermark Removal Section */}
                <div className="pt-4 border-t border-slate-200 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-slate-600">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Authorized Watermark Removal:</strong> Strips editable watermark annotations or overlay streams from documents you own. Watermarks permanently flattened into base page graphics cannot be separated without redaction.
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={handleRemoveWatermarks}
                    className="w-full py-2.5 px-4 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-bold text-xs"
                  >
                    Inspect &amp; Remove Editable Watermark Layers
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
