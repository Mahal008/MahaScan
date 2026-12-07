import React, { useState, useRef, useEffect } from 'react';
import {
  ScanText,
  Upload,
  Copy,
  Download,
  FileText,
  RefreshCw,
  Check,
  Sparkles,
  Globe,
  AlertCircle,
} from 'lucide-react';
import {
  OCR_LANGUAGES,
  OcrPageOutput,
  buildSearchablePdfFromOcr,
  recognizeImageOcr,
  recognizePdfOcr,
} from '../services/ocrEngine';
import {
  downloadBlob,
  downloadUint8Array,
  readFileAsArrayBuffer,
  readFileAsDataUrl,
  sanitizeFileName,
} from '../utils/fileHelpers';
import { recordRecentTool } from '../data/toolsCatalog';

function createSampleOcrImage(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 960, 540);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 34px Arial, sans-serif';
  ctx.fillText('MAHAL SCAN OPTICAL CHARACTER RECOGNITION', 50, 80);

  ctx.font = '24px Arial, sans-serif';
  const lines = [
    'Document Reference: OCR-2026-7741',
    'This scanned image is processed locally using Tesseract.js.',
    'You can edit the recognized text, export as a plain TXT file,',
    'or generate a Searchable PDF with an embedded text layer.',
    'Your Documents. Your Control. One Platform.',
  ];
  lines.forEach((l, idx) => {
    ctx.fillText(l, 50, 155 + idx * 54);
  });

  return canvas.toDataURL('image/png');
}

export const OcrPage: React.FC = () => {
  const [selectedLang, setSelectedLang] = useState<string>('eng');
  const [sourceName, setSourceName] = useState<string>('Scanned_Document');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [sourceKind, setSourceKind] = useState<'image' | 'pdf' | null>(null);
  const [pdfBuffer, setPdfBuffer] = useState<Uint8Array | null>(null);

  const [isRecognizing, setIsRecognizing] = useState<boolean>(false);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressStatus, setProgressStatus] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [ocrPages, setOcrPages] = useState<OcrPageOutput[]>([]);
  const [editableText, setEditableText] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    recordRecentTool('ocr-extract');
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setOcrPages([]);
    setEditableText('');
    setSourceName(file.name.replace(/\.[^/.]+$/, ''));

    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const buf = await readFileAsArrayBuffer(file);
      setPdfBuffer(new Uint8Array(buf));
      setSourceKind('pdf');
      setPreviewUrl('');
    } else if (file.type.startsWith('image/')) {
      const dataUrl = await readFileAsDataUrl(file);
      setPreviewUrl(dataUrl);
      setPdfBuffer(null);
      setSourceKind('image');
    } else {
      setErrorMsg('Please select an image (JPG, PNG, WebP, BMP) or a scanned PDF file.');
    }
    e.target.value = '';
  };

  const handleLoadSample = () => {
    const url = createSampleOcrImage();
    setPreviewUrl(url);
    setPdfBuffer(null);
    setSourceKind('image');
    setSourceName('Mahal_Scan_OCR_Sample');
    setErrorMsg(null);
  };

  const handleRunOcr = async () => {
    if (!sourceKind) {
      setErrorMsg('Please upload an image or scanned PDF first.');
      return;
    }

    setIsRecognizing(true);
    setProgressPct(5);
    setProgressStatus('Initializing Tesseract.js OCR engine...');
    setErrorMsg(null);

    try {
      if (sourceKind === 'image' && previewUrl) {
        const res = await recognizeImageOcr(previewUrl, selectedLang, (pct, st) => {
          setProgressPct(pct);
          setProgressStatus(st);
        });
        setOcrPages([res]);
        setEditableText(res.text);
      } else if (sourceKind === 'pdf' && pdfBuffer) {
        const results = await recognizePdfOcr(pdfBuffer, selectedLang, 15, (pct, st) => {
          setProgressPct(pct);
          setProgressStatus(st);
        });
        setOcrPages(results);
        if (results[0]?.imageDataUrl) {
          setPreviewUrl(results[0].imageDataUrl);
        }
        setEditableText(
          results.map((r) => `--- Page ${r.pageNumber} ---\n${r.text}`).join('\n\n')
        );
      }
    } catch (err: any) {
      setErrorMsg(
        err?.message || 'OCR recognition encountered an error. Check your network connection for language model loading.'
      );
    } finally {
      setIsRecognizing(false);
    }
  };

  const handleCopyText = async () => {
    if (!editableText) return;
    await navigator.clipboard.writeText(editableText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadTxt = () => {
    if (!editableText) return;
    const blob = new Blob([editableText], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, `${sanitizeFileName(sourceName)}_ocr.txt`);
  };

  const handleDownloadSearchablePdf = async () => {
    if (ocrPages.length === 0) return;
    setIsRecognizing(true);
    setProgressStatus('Generating Searchable PDF with selectable text overlay...');
    try {
      const pdfBytes = await buildSearchablePdfFromOcr(ocrPages, editableText);
      downloadUint8Array(pdfBytes, `${sanitizeFileName(sourceName)}_searchable.pdf`);
    } finally {
      setIsRecognizing(false);
    }
  };

  const avgConfidence =
    ocrPages.length > 0
      ? Math.round(ocrPages.reduce((acc, p) => acc + p.confidence, 0) / ocrPages.length)
      : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brandCyan-600">
            <ScanText className="w-4 h-4" />
            <span>Module Seven • Optical Character Recognition (OCR)</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            OCR Text Extraction &amp; Searchable PDF Studio
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Extract editable text from scanned images or PDFs using multi-language Tesseract.js OCR and export TXT or searchable PDFs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2">
            <Globe className="w-4 h-4 text-royal-600" />
            <select
              value={selectedLang}
              onChange={(e) => setSelectedLang(e.target.value)}
              className="bg-transparent text-xs font-bold text-navy-900 focus:outline-none"
            >
              {OCR_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs font-bold shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Image or Scanned PDF</span>
          </button>

          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold"
          >
            <Sparkles className="w-3.5 h-3.5 text-brandGold-500" />
            <span>Try Sample Scan</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-center gap-2.5 text-xs text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left 6 Columns: Source Document Preview & OCR Trigger */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-navy-900">
                Source Scan ({sourceKind ? sourceName : 'No file selected'})
              </h2>
              {sourceKind && (
                <span className="px-2.5 py-0.5 rounded-full bg-royal-50 text-royal-700 text-xs font-bold uppercase">
                  {sourceKind}
                </span>
              )}
            </div>

            <div className="min-h-[320px] bg-slate-900 rounded-xl flex items-center justify-center p-4 overflow-hidden">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="OCR Input Preview"
                  className="max-h-[400px] w-auto object-contain rounded shadow"
                />
              ) : sourceKind === 'pdf' ? (
                <div className="text-center text-slate-300 space-y-2">
                  <FileText className="w-12 h-12 text-brandCyan-400 mx-auto" />
                  <div className="text-sm font-bold text-white">{sourceName}.pdf</div>
                  <p className="text-xs text-slate-400">
                    Click &ldquo;Start OCR Recognition&rdquo; below to render pages and extract text.
                  </p>
                </div>
              ) : (
                <div className="text-center text-slate-400 space-y-2">
                  <ScanText className="w-10 h-10 mx-auto text-slate-500" />
                  <p className="text-xs">Upload a scanned image or PDF, or click &ldquo;Try Sample Scan&rdquo;.</p>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isRecognizing || !sourceKind}
              onClick={handleRunOcr}
              className="w-full py-3.5 px-6 rounded-xl bg-royal-600 hover:bg-royal-700 disabled:opacity-50 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2 transition-colors"
            >
              {isRecognizing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>{progressStatus || `Recognizing (${progressPct}%)...`}</span>
                </>
              ) : (
                <>
                  <ScanText className="w-4 h-4" />
                  <span>Start OCR Text Recognition</span>
                </>
              )}
            </button>

            {isRecognizing && (
              <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                <div
                  className="bg-brandCyan-500 h-full transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Right 6 Columns: Editable OCR Result & Export Options */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm h-full flex flex-col justify-between">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-navy-900">
                  Extracted &amp; Editable Text Output
                </h2>
                {avgConfidence !== null && (
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                    Confidence: {avgConfidence}% • {editableText.trim().split(/\s+/).filter(Boolean).length} Words
                  </span>
                )}
              </div>

              <textarea
                rows={13}
                value={editableText}
                onChange={(e) => setEditableText(e.target.value)}
                placeholder="Recognized text will appear here in an editable workspace..."
                className="w-full p-4 rounded-xl border border-slate-300 text-sm font-mono leading-relaxed focus:border-royal-600 focus:outline-none"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                disabled={!editableText}
                onClick={handleCopyText}
                className="py-2.5 px-3 rounded-xl border border-slate-300 hover:bg-slate-50 disabled:opacity-40 text-slate-800 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copied ? 'Copied!' : 'Copy Text'}</span>
              </button>

              <button
                type="button"
                disabled={!editableText}
                onClick={handleDownloadTxt}
                className="py-2.5 px-3 rounded-xl bg-navy-900 hover:bg-navy-800 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4 text-brandCyan-400" />
                <span>Download .TXT</span>
              </button>

              <button
                type="button"
                disabled={ocrPages.length === 0 || isRecognizing}
                onClick={handleDownloadSearchablePdf}
                className="py-2.5 px-3 rounded-xl bg-royal-600 hover:bg-royal-700 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm"
              >
                <FileText className="w-4 h-4" />
                <span>Searchable PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
