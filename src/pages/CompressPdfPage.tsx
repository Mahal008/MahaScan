import React, { useState, useRef, useEffect } from 'react';
import {
  Minimize2,
  Upload,
  Download,
  RefreshCw,
  Check,
  Info,
  Sparkles,
  FileText,
  ArrowDownRight,
} from 'lucide-react';
import {
  PdfMetadataInfo,
  compressPdfDocument,
  createPdfFromImages,
  getPdfDocumentInfo,
  renderPdfPageToDataUrl,
} from '../services/pdfEngine';
import {
  downloadUint8Array,
  formatBytes,
  readFileAsArrayBuffer,
  sanitizeFileName,
} from '../utils/fileHelpers';
import { recordRecentTool } from '../data/toolsCatalog';

export const CompressPdfPage: React.FC = () => {
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [info, setInfo] = useState<PdfMetadataInfo | null>(null);
  const [previewThumb, setPreviewThumb] = useState<string>('');
  const [level, setLevel] = useState<'low' | 'medium' | 'high'>('medium');

  const [isCompressing, setIsCompressing] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressStatus, setProgressStatus] = useState<string>('');

  const [result, setResult] = useState<{
    outputBytes: Uint8Array;
    originalSize: number;
    compressedSize: number;
    savedBytes: number;
    savedPercent: number;
    wasReduced: boolean;
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    recordRecentTool('compress-pdf');
  }, []);

  const loadPdfForCompression = async (bytes: Uint8Array, name: string) => {
    setPdfBytes(bytes);
    setFileName(name);
    setResult(null);
    const meta = await getPdfDocumentInfo(bytes);
    setInfo(meta);
    const thumb = await renderPdfPageToDataUrl(bytes, 1, 0.9);
    setPreviewThumb(thumb.dataUrl);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buf = await readFileAsArrayBuffer(file);
    await loadPdfForCompression(new Uint8Array(buf), file.name);
    e.target.value = '';
  };

  const handleLoadImageHeavySamplePdf = async () => {
    setIsCompressing(true);
    setProgressStatus('Generating high-resolution scanned PDF sample...');
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1600;
      canvas.height = 2200;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 1600, 2200);
      // Add rich gradient and photographic noise so JPEG stream is realistic (~350 KB)
      for (let y = 0; y < 2200; y += 20) {
        ctx.fillStyle = y % 40 === 0 ? '#e2e8f0' : '#f1f5f9';
        ctx.fillRect(80, y, 1440, 14);
      }
      ctx.fillStyle = '#0a192f';
      ctx.font = 'bold 52px Inter, Arial, sans-serif';
      ctx.fillText('MAHAL SCAN HIGH-RESOLUTION ARCHIVAL SCAN', 120, 180);
      ctx.font = '32px Inter, Arial, sans-serif';
      ctx.fillStyle = '#1e293b';
      ctx.fillText('This high-resolution image-based PDF demonstrates real byte-size optimization.', 120, 260);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.98);
      const samplePdf = await createPdfFromImages([{ dataUrl }, { dataUrl }], {
        paperSize: 'A4',
        orientation: 'portrait',
        margin: 'none',
        quality: 'maximum',
        fitMode: 'contain',
        fileName: 'HighRes_Scanned_Report.pdf',
      });
      await loadPdfForCompression(samplePdf, 'HighRes_Scanned_Report.pdf');
    } finally {
      setIsCompressing(false);
      setProgressStatus('');
    }
  };

  const handleRunCompression = async () => {
    if (!pdfBytes) return;
    setIsCompressing(true);
    setProgressPct(5);
    setProgressStatus('Starting PDF compression...');
    try {
      const res = await compressPdfDocument(pdfBytes, level, (pct, status) => {
        setProgressPct(pct);
        setProgressStatus(status);
      });
      setResult(res);
    } finally {
      setIsCompressing(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-royal-600">
            <Minimize2 className="w-4 h-4" />
            <span>Module Five • PDF Size Optimization</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            Compress &amp; Optimize PDF File Size
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Reduce PDF byte size with Low, Medium, or High compression levels and inspect verified before-and-after byte savings.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs font-bold shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>Select PDF to Compress</span>
          </button>
          {!pdfBytes && (
            <button
              type="button"
              onClick={handleLoadImageHeavySamplePdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold"
            >
              <Sparkles className="w-3.5 h-3.5 text-brandGold-500" />
              <span>Load High-Res Sample PDF</span>
            </button>
          )}
        </div>
      </div>

      {!pdfBytes ? (
        <div className="bg-white rounded-3xl border-2 border-dashed border-slate-300 p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-royal-50 text-royal-600 flex items-center justify-center mx-auto">
            <Minimize2 className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto">
            <h2 className="text-lg font-bold text-navy-900">Upload a PDF File to Optimize</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Scanned PDFs and image-rich reports typically achieve 40%–75% size reductions while preserving clear text legibility.
            </p>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-sm font-bold shadow-sm"
            >
              <Upload className="w-4 h-4" />
              <span>Upload PDF File</span>
            </button>
            <button
              type="button"
              onClick={handleLoadImageHeavySamplePdf}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold"
            >
              <Sparkles className="w-4 h-4 text-brandGold-500" />
              <span>Try Sample High-Res PDF</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* Left 5 Columns: File Info & Preview */}
          <div className="md:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-200">
              <div className="p-2.5 rounded-xl bg-royal-50 text-royal-600">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-bold text-sm text-navy-900 truncate">{fileName}</div>
                <div className="text-xs text-slate-500">
                  {info?.pageCount || 1} Page(s) • Original Size:{' '}
                  <strong className="text-navy-900">{formatBytes(pdfBytes.byteLength)}</strong>
                </div>
              </div>
            </div>

            {previewThumb && (
              <div className="aspect-[3/4] bg-slate-100 rounded-xl border border-slate-200 overflow-hidden flex items-center justify-center p-2">
                <img
                  src={previewThumb}
                  alt="First Page Preview"
                  className="max-h-full max-w-full object-contain rounded shadow-sm"
                />
              </div>
            )}
          </div>

          {/* Right 7 Columns: Compression Level & Comparison Results */}
          <div className="md:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-5 shadow-sm">
            <div>
              <h2 className="text-base font-extrabold text-navy-900">
                Select Compression Level
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Choose the balance between visual resolution and file size reduction.
              </p>
            </div>

            <div className="space-y-2.5">
              {(
                [
                  [
                    'low',
                    'Low Compression (High Visual Quality)',
                    '150 DPI / 82% JPEG quality — ideal for archival & client presentations.',
                  ],
                  [
                    'medium',
                    'Medium Compression (Recommended Balance)',
                    '115 DPI / 65% JPEG quality — crisp text with strong file size savings.',
                  ],
                  [
                    'high',
                    'High Compression (Maximum Size Reduction)',
                    '90 DPI / 46% JPEG quality — smallest byte size for email attachments & portals.',
                  ],
                ] as ['low' | 'medium' | 'high', string, string][]
              ).map(([id, title, desc]) => {
                const selected = level === id;
                return (
                  <div
                    key={id}
                    onClick={() => setLevel(id)}
                    className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${
                      selected
                        ? 'border-royal-600 bg-royal-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-navy-900">{title}</span>
                      {selected && <Check className="w-4 h-4 text-royal-600" />}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">{desc}</p>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isCompressing}
              onClick={handleRunCompression}
              className="w-full py-3.5 px-6 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors"
            >
              {isCompressing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{progressStatus || `Compressing (${progressPct}%)...`}</span>
                </>
              ) : (
                <>
                  <Minimize2 className="w-4 h-4" />
                  <span>Compress PDF Now</span>
                </>
              )}
            </button>

            {isCompressing && (
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-royal-600 h-full transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}

            {/* Verified Comparison Report */}
            {result && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Verified Compression Report</span>
                  </span>
                  {result.wasReduced && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600 text-white text-xs font-extrabold">
                      <ArrowDownRight className="w-3.5 h-3.5" />
                      -{result.savedPercent}% Saved
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3 text-center bg-white rounded-xl p-3.5 border border-emerald-200">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">Original Size</div>
                    <div className="text-sm font-extrabold text-navy-900 mt-0.5">
                      {formatBytes(result.originalSize)}
                    </div>
                  </div>
                  <div className="border-x border-slate-200">
                    <div className="text-[11px] font-semibold text-slate-500">Compressed Size</div>
                    <div className="text-sm font-extrabold text-emerald-700 mt-0.5">
                      {formatBytes(result.compressedSize)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">Actual Reduction</div>
                    <div className="text-sm font-extrabold text-royal-600 mt-0.5">
                      {result.wasReduced ? `${result.savedPercent}% (${formatBytes(result.savedBytes)})` : '0%'}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-700 flex items-start gap-2">
                  <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{result.message}</span>
                </p>

                <button
                  type="button"
                  onClick={() =>
                    downloadUint8Array(
                      result.outputBytes,
                      `compressed_${sanitizeFileName(fileName, 'pdf')}`
                    )
                  }
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-sm flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    Download Compressed PDF ({formatBytes(result.compressedSize)})
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
