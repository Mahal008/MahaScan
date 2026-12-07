import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  RefreshCw,
  Upload,
  Download,
  Archive,
  FileText,
  Image as ImageIcon,
  Table,
  Presentation,
  Check,
  AlertCircle,
  ScanText,
  Info,
  Copy,
} from 'lucide-react';
import {
  ConvertedPageImage,
  convertPdfToImages,
  convertPdfToText,
  convertPdfToWordDocx,
  convertPdfToExcelXlsx,
  convertPdfToPowerPointPptx,
  convertWordDocxToPdf,
  convertExcelToPdf,
  convertPowerPointToPdf,
} from '../services/conversionEngine';
import { createPdfFromImages } from '../services/pdfEngine';
import {
  createAndDownloadZip,
  downloadBlob,
  downloadDataUrl,
  downloadUint8Array,
  formatBytes,
  readFileAsArrayBuffer,
  readFileAsDataUrl,
  sanitizeFileName,
} from '../utils/fileHelpers';
import { recordRecentTool } from '../data/toolsCatalog';

type ConversionMode =
  | 'pdf-to-jpg'
  | 'pdf-to-png'
  | 'pdf-to-text'
  | 'pdf-to-word'
  | 'pdf-to-excel'
  | 'pdf-to-ppt'
  | 'jpg-to-pdf'
  | 'png-to-pdf'
  | 'word-to-pdf'
  | 'excel-to-pdf'
  | 'ppt-to-pdf';

const CONVERSION_MODES: {
  id: ConversionMode;
  label: string;
  group: 'from-pdf' | 'to-pdf';
  accept: string;
  multiple?: boolean;
  description: string;
  limitationNote?: string;
}[] = [
  {
    id: 'pdf-to-jpg',
    label: 'PDF to JPG',
    group: 'from-pdf',
    accept: '.pdf,application/pdf',
    description: 'Render all or selected PDF pages into high-resolution JPG images with ZIP export.',
  },
  {
    id: 'pdf-to-png',
    label: 'PDF to PNG',
    group: 'from-pdf',
    accept: '.pdf,application/pdf',
    description: 'Convert PDF pages into lossless PNG images at 72, 150, or 300 DPI.',
  },
  {
    id: 'pdf-to-word',
    label: 'PDF to Word (.docx)',
    group: 'from-pdf',
    accept: '.pdf,application/pdf',
    description: 'Preserves your PDF visual design, layout, colors, columns, and graphics while converting all text into clickable, editable Word (.docx) text frames.',
    limitationNote:
      'Preserves full visual appearance (sidebars, photos, colors, and design) with clickable editable text at exact positions. For scanned image-only PDFs with no selectable text, run OCR first.',
  },
  {
    id: 'pdf-to-excel',
    label: 'PDF to Excel (.xlsx)',
    group: 'from-pdf',
    accept: '.pdf,application/pdf',
    description: 'Cluster PDF text coordinates into rows and columns across a multi-sheet Excel (.xlsx) workbook.',
    limitationNote:
      'Table reconstruction maps text coordinates (X, Y) into spreadsheet cells. Merged cells or graphical borders without underlying selectable text require OCR first.',
  },
  {
    id: 'pdf-to-ppt',
    label: 'PDF to PowerPoint (.pptx)',
    group: 'from-pdf',
    accept: '.pdf,application/pdf',
    description: 'Convert each PDF page into a 16:9 widescreen PowerPoint (.pptx) presentation slide.',
  },
  {
    id: 'pdf-to-text',
    label: 'PDF to Text (.txt)',
    group: 'from-pdf',
    accept: '.pdf,application/pdf',
    description: 'Extract clean plain text from all or custom page ranges of a PDF.',
  },
  {
    id: 'jpg-to-pdf',
    label: 'JPG to PDF',
    group: 'to-pdf',
    accept: '.jpg,.jpeg,image/jpeg',
    multiple: true,
    description: 'Combine one or multiple JPG photos into a formatted PDF document.',
  },
  {
    id: 'png-to-pdf',
    label: 'PNG to PDF',
    group: 'to-pdf',
    accept: '.png,image/png',
    multiple: true,
    description: 'Combine one or multiple PNG graphics into a single PDF document.',
  },
  {
    id: 'word-to-pdf',
    label: 'Word (.docx) to PDF',
    group: 'to-pdf',
    accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    description: 'Extract text and paragraphs from Microsoft Word (.docx) and generate a clean PDF.',
    limitationNote:
      'Uses Mammoth.js to extract structured text and paragraphs locally in the browser without sending files to external servers.',
  },
  {
    id: 'excel-to-pdf',
    label: 'Excel (.xlsx / .csv) to PDF',
    group: 'to-pdf',
    accept: '.xlsx,.xls,.csv',
    description: 'Parse spreadsheet sheets and rows using SheetJS and render a formatted landscape table PDF.',
  },
  {
    id: 'ppt-to-pdf',
    label: 'PowerPoint (.pptx) to PDF',
    group: 'to-pdf',
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    description: 'Extract slide text from OpenXML PowerPoint (.pptx) decks into a landscape presentation PDF.',
  },
];

export const ConvertPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode = (searchParams.get('mode') as ConversionMode) || 'pdf-to-jpg';
  const [mode, setMode] = useState<ConversionMode>(
    CONVERSION_MODES.some((m) => m.id === initialMode) ? initialMode : 'pdf-to-jpg'
  );

  // Selected files
  const [files, setFiles] = useState<File[]>([]);

  // PDF-to-Image options
  const [dpi, setDpi] = useState<72 | 150 | 300>(150);
  const [pageRangeStr, setPageRangeStr] = useState<string>('');

  // Processing & Output state
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressText, setProgressText] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Results
  const [imageResults, setImageResults] = useState<ConvertedPageImage[]>([]);
  const [textResult, setTextResult] = useState<string>('');
  const [blobResult, setBlobResult] = useState<{ blob: Blob; fileName: string; summary: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeConfig = CONVERSION_MODES.find((m) => m.id === mode) || CONVERSION_MODES[0];

  useEffect(() => {
    const paramMode = searchParams.get('mode') as ConversionMode;
    if (paramMode && CONVERSION_MODES.some((m) => m.id === paramMode)) {
      setMode(paramMode);
    }
  }, [searchParams]);

  const handleSelectMode = (newMode: ConversionMode) => {
    setMode(newMode);
    setSearchParams({ mode: newMode });
    setFiles([]);
    setImageResults([]);
    setTextResult('');
    setBlobResult(null);
    setErrorMsg(null);
    recordRecentTool(newMode);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    setFiles(Array.from(e.target.files));
    setImageResults([]);
    setTextResult('');
    setBlobResult(null);
    setErrorMsg(null);
    e.target.value = '';
  };

  const runConversion = async () => {
    if (files.length === 0) {
      setErrorMsg('Please select at least one file to convert.');
      return;
    }

    setIsProcessing(true);
    setProgressPct(5);
    setProgressText('Initializing conversion engine...');
    setErrorMsg(null);
    setImageResults([]);
    setTextResult('');
    setBlobResult(null);

    try {
      const primaryFile = files[0];
      const baseName = sanitizeFileName(primaryFile.name);

      if (mode === 'pdf-to-jpg' || mode === 'pdf-to-png') {
        const buf = await readFileAsArrayBuffer(primaryFile);
        const fmt = mode === 'pdf-to-png' ? 'png' : 'jpg';
        const imgs = await convertPdfToImages(
          buf,
          baseName,
          { format: fmt, dpi, pageRangeStr },
          (pct, status) => {
            setProgressPct(pct);
            setProgressText(status);
          }
        );
        setImageResults(imgs);
      } else if (mode === 'pdf-to-text') {
        const buf = await readFileAsArrayBuffer(primaryFile);
        const { text, pageCount } = await convertPdfToText(buf, pageRangeStr, (pct, status) => {
          setProgressPct(pct);
          setProgressText(status);
        });
        setTextResult(text);
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        setBlobResult({
          blob,
          fileName: `${baseName}.txt`,
          summary: `Extracted text from ${pageCount} page(s) (${formatBytes(blob.size)}).`,
        });
      } else if (mode === 'pdf-to-word') {
        const buf = await readFileAsArrayBuffer(primaryFile);
        const { blob, extractedTextPreview, hasText } = await convertPdfToWordDocx(
          buf,
          baseName,
          (pct, status) => {
            setProgressPct(pct);
            setProgressText(status);
          }
        );
        setTextResult(extractedTextPreview);
        setBlobResult({
          blob,
          fileName: `${baseName}.docx`,
          summary: hasText
            ? `Created editable Word (.docx) document (${formatBytes(blob.size)}).`
            : `Created Word (.docx) document (${formatBytes(blob.size)}). Note: Source PDF had no selectable text layer—use OCR for scanned pages.`,
        });
      } else if (mode === 'pdf-to-excel') {
        const buf = await readFileAsArrayBuffer(primaryFile);
        const { blob, rowCount, sheetCount } = await convertPdfToExcelXlsx(buf, (pct, status) => {
          setProgressPct(pct);
          setProgressText(status);
        });
        setBlobResult({
          blob,
          fileName: `${baseName}.xlsx`,
          summary: `Generated Excel (.xlsx) workbook with ${sheetCount} sheet(s) and ${rowCount} extracted row(s) (${formatBytes(blob.size)}).`,
        });
      } else if (mode === 'pdf-to-ppt') {
        const buf = await readFileAsArrayBuffer(primaryFile);
        const { blob, slideCount } = await convertPdfToPowerPointPptx(
          buf,
          baseName,
          (pct, status) => {
            setProgressPct(pct);
            setProgressText(status);
          }
        );
        setBlobResult({
          blob,
          fileName: `${baseName}.pptx`,
          summary: `Generated PowerPoint (.pptx) deck with ${slideCount} widescreen slide(s) (${formatBytes(blob.size)}).`,
        });
      } else if (mode === 'jpg-to-pdf' || mode === 'png-to-pdf') {
        const imgItems: { dataUrl: string }[] = [];
        for (let i = 0; i < files.length; i++) {
          setProgressPct(Math.round(((i + 1) / files.length) * 80));
          setProgressText(`Loading image ${i + 1} of ${files.length}...`);
          const dataUrl = await readFileAsDataUrl(files[i]);
          imgItems.push({ dataUrl });
        }
        setProgressPct(90);
        setProgressText('Compiling PDF pages...');
        const pdfBytes = await createPdfFromImages(imgItems, {
          paperSize: 'A4',
          orientation: 'auto',
          margin: 'small',
          quality: 'high',
          fitMode: 'contain',
          fileName: `${baseName}.pdf`,
        });
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        setBlobResult({
          blob,
          fileName: `${baseName}.pdf`,
          summary: `Combined ${files.length} image(s) into "${baseName}.pdf" (${formatBytes(blob.size)}).`,
        });
      } else if (mode === 'word-to-pdf') {
        setProgressPct(40);
        setProgressText('Extracting Word (.docx) content and formatting PDF...');
        const buf = await readFileAsArrayBuffer(primaryFile);
        const { pdfBytes, extractedText } = await convertWordDocxToPdf(buf, primaryFile.name);
        setTextResult(extractedText.slice(0, 1200));
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        setBlobResult({
          blob,
          fileName: `${baseName}.pdf`,
          summary: `Converted Word document to "${baseName}.pdf" (${formatBytes(blob.size)}).`,
        });
      } else if (mode === 'excel-to-pdf') {
        setProgressPct(45);
        setProgressText('Parsing spreadsheet tables and generating PDF...');
        const buf = await readFileAsArrayBuffer(primaryFile);
        const { pdfBytes, sheetNames, totalRows } = await convertExcelToPdf(buf, primaryFile.name);
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        setBlobResult({
          blob,
          fileName: `${baseName}.pdf`,
          summary: `Converted ${sheetNames.length} sheet(s) (${totalRows} rows) into "${baseName}.pdf" (${formatBytes(blob.size)}).`,
        });
      } else if (mode === 'ppt-to-pdf') {
        setProgressPct(45);
        setProgressText('Parsing PowerPoint (.pptx) slides and generating PDF...');
        const buf = await readFileAsArrayBuffer(primaryFile);
        const { pdfBytes, slideCount } = await convertPowerPointToPdf(buf, primaryFile.name);
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        setBlobResult({
          blob,
          fileName: `${baseName}.pdf`,
          summary: `Converted ${slideCount} PowerPoint slide(s) into "${baseName}.pdf" (${formatBytes(blob.size)}).`,
        });
      }

      setProgressPct(100);
      setProgressText('Conversion complete.');
    } catch (err: any) {
      setErrorMsg(
        err?.message ||
          'Unable to convert this file. Please verify the file is not corrupted or password-locked.'
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadZipImages = async () => {
    if (imageResults.length === 0) return;
    const baseName = sanitizeFileName(files[0]?.name || 'mahal_scan_images');
    await createAndDownloadZip(
      imageResults.map((img) => ({ name: img.fileName, data: img.dataUrl })),
      `${baseName}_images.zip`
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-royal-600">
            <RefreshCw className="w-4 h-4" />
            <span>Module Three • Document Conversion Center</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            Convert PDFs, Images &amp; Office Documents
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Convert between PDF, JPG, PNG, Word (.docx), Excel (.xlsx), PowerPoint (.pptx), and plain text locally in your browser.
          </p>
        </div>

        <Link
          to="/ocr"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brandCyan-50 border border-brandCyan-200 text-brandCyan-800 hover:bg-brandCyan-100 text-xs font-bold self-start"
        >
          <ScanText className="w-4 h-4 text-brandCyan-600" />
          <span>Need Image to Text (OCR)? Open OCR Studio →</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 4 Columns: Conversion Tool Selector */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 shadow-sm">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-2 mb-2">
                Convert From PDF
              </h2>
              <div className="space-y-1">
                {CONVERSION_MODES.filter((m) => m.group === 'from-pdf').map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMode(m.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors ${
                      mode === m.id
                        ? 'bg-royal-600 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{m.label}</span>
                    {mode === m.id && <Check className="w-4 h-4" />}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-2 mb-2">
                Convert To PDF
              </h2>
              <div className="space-y-1">
                {CONVERSION_MODES.filter((m) => m.group === 'to-pdf').map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectMode(m.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors ${
                      mode === m.id
                        ? 'bg-navy-900 text-white shadow-sm'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{m.label}</span>
                    {mode === m.id && <Check className="w-4 h-4 text-brandCyan-400" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Right 8 Columns: Active Conversion Workspace */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
            <div>
              <span className="px-2.5 py-1 rounded-full bg-royal-50 text-royal-700 text-xs font-bold">
                Active Converter
              </span>
              <h2 className="text-xl font-extrabold text-navy-900 mt-2">{activeConfig.label}</h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">{activeConfig.description}</p>
            </div>

            {activeConfig.limitationNote && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-slate-700">
                <Info className="w-4 h-4 text-royal-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-navy-900">Conversion Transparency Note: </span>
                  {activeConfig.limitationNote}
                </div>
              </div>
            )}

            {/* File Upload Box */}
            <div className="border-2 border-dashed border-slate-300 rounded-2xl p-6 text-center bg-slate-50/60">
              <input
                ref={fileInputRef}
                type="file"
                accept={activeConfig.accept}
                multiple={Boolean(activeConfig.multiple)}
                onChange={handleFileChange}
                className="hidden"
              />
              <Upload className="w-8 h-8 text-royal-600 mx-auto mb-2" />
              <div className="text-sm font-bold text-navy-900">
                {files.length > 0
                  ? `${files.length} file(s) selected: ${files.map((f) => f.name).join(', ')}`
                  : `Select ${activeConfig.label.split(' ')[0]} file(s) to convert`}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Accepted formats: {activeConfig.accept}
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs font-bold transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-brandCyan-400" />
                <span>{files.length > 0 ? 'Change Selected File(s)' : 'Choose File(s)'}</span>
              </button>
            </div>

            {/* Options for PDF-to-JPG / PDF-to-PNG / PDF-to-Text */}
            {(mode === 'pdf-to-jpg' || mode === 'pdf-to-png' || mode === 'pdf-to-text') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Page Selection (leave blank for all pages)
                  </label>
                  <input
                    type="text"
                    value={pageRangeStr}
                    onChange={(e) => setPageRangeStr(e.target.value)}
                    placeholder="e.g. 1-3, 5 (or blank for All Pages)"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs focus:border-royal-600 focus:outline-none"
                  />
                </div>

                {(mode === 'pdf-to-jpg' || mode === 'pdf-to-png') && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Output Image Resolution (DPI)
                    </label>
                    <select
                      value={dpi}
                      onChange={(e) => setDpi(Number(e.target.value) as 72 | 150 | 300)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                    >
                      <option value={72}>72 DPI (Screen / Fast)</option>
                      <option value={150}>150 DPI (Standard High Quality)</option>
                      <option value={300}>300 DPI (Print / Archival Resolution)</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Convert Trigger Button */}
            <button
              type="button"
              disabled={isProcessing || files.length === 0}
              onClick={runConversion}
              className="w-full py-3.5 px-6 rounded-xl bg-royal-600 hover:bg-royal-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors"
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{progressText || `Converting (${progressPct}%)...`}</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-4 h-4" />
                  <span>Convert Now ({activeConfig.label})</span>
                </>
              )}
            </button>

            {/* Progress Bar */}
            {isProcessing && (
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-royal-600 h-full transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}

            {/* Error Alert */}
            {errorMsg && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-2.5 text-xs text-rose-800">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Single File Blob Result (Word, Excel, PowerPoint, Text, PDF) */}
            {blobResult && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>Conversion Complete</span>
                    </div>
                    <p className="text-xs text-emerald-900 mt-1">{blobResult.summary}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => downloadBlob(blobResult.blob, blobResult.fileName)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm shrink-0"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download {blobResult.fileName}</span>
                  </button>
                </div>

                {textResult && (
                  <div className="space-y-1.5 pt-2 border-t border-emerald-200/70">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                        Extracted Content Preview
                      </span>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(textResult)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Text</span>
                      </button>
                    </div>
                    <textarea
                      readOnly
                      rows={7}
                      value={textResult}
                      className="w-full p-3 rounded-xl bg-white border border-emerald-200 text-xs font-mono text-slate-800"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Multi-Image Output Results (PDF to JPG / PNG) */}
            {imageResults.length > 0 && (
              <div className="space-y-4 pt-3 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-navy-900">
                    Rendered Page Images ({imageResults.length})
                  </h3>
                  <button
                    type="button"
                    onClick={handleDownloadZipImages}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs font-bold shadow-sm"
                  >
                    <Archive className="w-4 h-4" />
                    <span>Download All ({imageResults.length}) as ZIP</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {imageResults.map((img) => (
                    <div
                      key={img.pageNumber}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col justify-between space-y-2.5"
                    >
                      <div className="aspect-[3/4] bg-white rounded-lg border border-slate-200 overflow-hidden flex items-center justify-center">
                        <img
                          src={img.dataUrl}
                          alt={`Page ${img.pageNumber}`}
                          className="max-w-full max-h-full object-contain"
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-navy-900">
                          Page {img.pageNumber} ({img.width}×{img.height})
                        </span>
                        <button
                          type="button"
                          onClick={() => downloadDataUrl(img.dataUrl, img.fileName)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-navy-900 hover:bg-navy-800 text-white font-semibold"
                        >
                          <Download className="w-3 h-3" />
                          <span>Save</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
