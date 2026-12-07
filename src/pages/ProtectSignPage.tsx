import React, { useState, useRef, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Lock,
  Unlock,
  PenTool,
  EyeOff,
  Upload,
  Download,
  Check,
  AlertCircle,
  RefreshCw,
  Info,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import {
  applyAnnotationsToPdf,
  createPdfFromText,
  loadPdfJsDocument,
  protectPdfWithPassword,
  redactPdfRegions,
  renderPdfPageToDataUrl,
  unlockPdfWithPassword,
} from '../services/pdfEngine';
import {
  downloadUint8Array,
  readFileAsArrayBuffer,
  readFileAsDataUrl,
  sanitizeFileName,
} from '../utils/fileHelpers';
import { recordRecentTool } from '../data/toolsCatalog';

type SecurityTab = 'protect' | 'unlock' | 'sign' | 'redact';

export const ProtectSignPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as SecurityTab) || 'protect';
  const [activeTab, setActiveTab] = useState<SecurityTab>(
    ['protect', 'unlock', 'sign', 'redact'].includes(initialTab) ? initialTab : 'protect'
  );

  // Loaded PDF state
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [fileName, setFileName] = useState<string>('Document.pdf');
  const [pageCount, setPageCount] = useState<number>(1);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pagePreviewUrl, setPagePreviewUrl] = useState<string>('');

  // Password Protection state
  const [userPassword, setUserPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [ownerPassword, setOwnerPassword] = useState<string>('');
  const [allowPrinting, setAllowPrinting] = useState<boolean>(true);
  const [allowCopying, setAllowCopying] = useState<boolean>(false);
  const [allowModifying, setAllowModifying] = useState<boolean>(false);

  // Unlock PDF state
  const [unlockPassword, setUnlockPassword] = useState<string>('');

  // Electronic Signature state
  const [sigMode, setSigMode] = useState<'draw' | 'type' | 'upload'>('draw');
  const [typedName, setTypedName] = useState<string>('A. Rahman');
  const [sigColor, setSigColor] = useState<string>('#0a192f');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string>('');
  const [placedSignatures, setPlacedSignatures] = useState<
    { id: string; pageIndex: number; x: number; y: number; width: number; height: number; dataUrl: string }[]
  >([]);
  const sigPadCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawingSig, setIsDrawingSig] = useState<boolean>(false);

  // Redaction state
  const [redactions, setRedactions] = useState<
    { id: string; pageIndex: number; x: number; y: number; width: number; height: number }[]
  >([]);

  // Status & Progress
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sigUploadInputRef = useRef<HTMLInputElement | null>(null);
  const pageContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const t = searchParams.get('tab') as SecurityTab;
    if (t && ['protect', 'unlock', 'sign', 'redact'].includes(t)) {
      setActiveTab(t);
      recordRecentTool(`${t}-pdf`);
    }
  }, [searchParams]);

  const loadPdfFile = async (bytes: Uint8Array, name: string, forUnlockTab = false) => {
    setPdfBytes(bytes);
    setFileName(name);
    setErrorMessage(null);
    setPlacedSignatures([]);
    setRedactions([]);

    if (forUnlockTab) {
      setStatusMessage(`Loaded "${name}". Enter its password below to decrypt and unlock.`);
      return;
    }

    try {
      const pdf = await loadPdfJsDocument(bytes);
      const count = pdf.numPages;
      await pdf.destroy();
      setPageCount(count);
      setCurrentPage(1);
      const rendered = await renderPdfPageToDataUrl(bytes, 1, 1.4);
      setPagePreviewUrl(rendered.dataUrl);
      setStatusMessage(`Loaded "${name}" (${count} page${count > 1 ? 's' : ''}).`);
    } catch (err: any) {
      if (err?.name === 'PasswordException') {
        setActiveTab('unlock');
        setStatusMessage(
          `"${name}" is password-protected. Switched to Unlock tab so you can enter the password.`
        );
      } else {
        setErrorMessage(`Unable to read PDF: ${err?.message || 'Invalid file'}`);
      }
    }
  };

  useEffect(() => {
    if (!pdfBytes || activeTab === 'unlock') return;
    let cancelled = false;
    renderPdfPageToDataUrl(pdfBytes, currentPage, 1.4)
      .then((res) => {
        if (!cancelled) setPagePreviewUrl(res.dataUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfBytes, currentPage, activeTab]);

  const handleLoadSamplePdf = async () => {
    const sample = await createPdfFromText(
      'CONFIDENTIAL EXECUTIVE AUTHORIZATION',
      [
        'Document Reference: MS-SEC-2026-991',
        'Authorized Signatory: Executive Director',
        'Account Number (Redact before external release): 4910-8821-0094-3312',
        '',
        'Terms of Execution:',
        '1. Use the Password Protect tab to encrypt this PDF with AES/Standard PDF password security.',
        '2. Use the Sign PDF tab to draw, type, or upload your electronic signature and click anywhere on this page to place it.',
        '3. Use the Redact tab to permanently black out and flatten sensitive account numbers.',
      ].join('\n'),
      {
        paperSize: 'A4',
        orientation: 'portrait',
        margin: 'normal',
        quality: 'high',
        fitMode: 'contain',
        fileName: 'Confidential_Authorization.pdf',
      }
    );
    await loadPdfFile(sample, 'Confidential_Authorization.pdf');
  };

  // Signature Pad Drawing Handlers — exact coordinate scaling for touch & mouse precision
  const getSigCanvasPoint = (
    e: React.PointerEvent<HTMLCanvasElement>,
    canvas: HTMLCanvasElement
  ): { x: number; y: number } => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const startDrawingSig = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigPadCanvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture is unavailable
    }
    const { x, y } = getSigCanvasPoint(e, canvas);
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = sigColor;
    ctx.fillStyle = sigColor;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    // Draw initial point so short taps/dots also appear exactly where touched
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    setIsDrawingSig(true);
  };

  const moveDrawingSig = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingSig || !sigPadCanvasRef.current) return;
    e.preventDefault();
    const canvas = sigPadCanvasRef.current;
    const { x, y } = getSigCanvasPoint(e, canvas);
    const ctx = canvas.getContext('2d')!;
    ctx.strokeStyle = sigColor;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const endDrawingSig = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingSig || !sigPadCanvasRef.current) return;
    if (e) {
      try {
        sigPadCanvasRef.current.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    setIsDrawingSig(false);
    setSignatureDataUrl(sigPadCanvasRef.current.toDataURL('image/png'));
  };

  const clearSignaturePad = () => {
    const canvas = sigPadCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d')!;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureDataUrl('');
  };

  const generateTypedSignatureUrl = (nameText: string, color: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 420;
    canvas.height = 130;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = color;
    ctx.font = 'italic bold 48px "Georgia", "Times New Roman", serif';
    ctx.fillText(nameText || 'Signature', 24, 78);
    // Decorative signature underline flourish
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(24, 94);
    ctx.quadraticCurveTo(180, 112, 340, 86);
    ctx.stroke();
    setSignatureDataUrl(canvas.toDataURL('image/png'));
  };

  useEffect(() => {
    if (sigMode === 'type') {
      generateTypedSignatureUrl(typedName, sigColor);
    }
  }, [sigMode, typedName, sigColor]);

  // Click on PDF page to place Signature or Redaction box
  const handlePageCanvasClick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pageContainerRef.current) return;
    const rect = pageContainerRef.current.getBoundingClientRect();
    const nx = Math.min(0.88, Math.max(0.02, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.min(0.92, Math.max(0.02, (e.clientY - rect.top) / Math.max(1, rect.height)));

    if (activeTab === 'sign') {
      if (!signatureDataUrl) {
        setErrorMessage('Please draw, type, or upload a signature on the right panel first.');
        return;
      }
      setPlacedSignatures((prev) => [
        ...prev,
        {
          id: `sig_${Date.now()}`,
          pageIndex: currentPage - 1,
          x: Number(nx.toFixed(3)),
          y: Number(ny.toFixed(3)),
          width: 0.26,
          height: 0.085,
          dataUrl: signatureDataUrl,
        },
      ]);
      setStatusMessage(`Placed electronic signature on page ${currentPage}.`);
    } else if (activeTab === 'redact') {
      setRedactions((prev) => [
        ...prev,
        {
          id: `red_${Date.now()}`,
          pageIndex: currentPage - 1,
          x: Number(nx.toFixed(3)),
          y: Number(ny.toFixed(3)),
          width: 0.34,
          height: 0.045,
        },
      ]);
      setStatusMessage(`Added redaction blackout region on page ${currentPage}.`);
    }
  };

  // Action Execution Handlers
  const handleEncryptPdf = async () => {
    if (!pdfBytes) return;
    setErrorMessage(null);
    if (!userPassword.trim()) {
      setErrorMessage('Please enter a password to protect the PDF.');
      return;
    }
    if (userPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please confirm your password accurately.');
      return;
    }

    setIsProcessing(true);
    setStatusMessage('Encrypting PDF document locally...');
    try {
      const encryptedBytes = await protectPdfWithPassword(
        pdfBytes,
        {
          userPassword,
          ownerPassword: ownerPassword || userPassword,
          allowPrinting,
          allowCopying,
          allowModifying,
        },
        (_, st) => setStatusMessage(st)
      );
      const outName = `protected_${sanitizeFileName(fileName, 'pdf')}`;
      downloadUint8Array(encryptedBytes, outName);
      setStatusMessage(`Encrypted and downloaded "${outName}". Standard PDF readers will prompt for your password.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Encryption failed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUnlockPdf = async () => {
    if (!pdfBytes) return;
    setErrorMessage(null);
    if (!unlockPassword.trim()) {
      setErrorMessage('Please enter the current document password.');
      return;
    }

    setIsProcessing(true);
    setStatusMessage('Verifying password and decrypting PDF...');
    try {
      const unlockedBytes = await unlockPdfWithPassword(pdfBytes, unlockPassword, (_, st) =>
        setStatusMessage(st)
      );
      const outName = `unlocked_${sanitizeFileName(fileName, 'pdf')}`;
      downloadUint8Array(unlockedBytes, outName);
      setStatusMessage(`Unlocked and downloaded "${outName}".`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Incorrect password or unsupported encryption.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveSignedPdf = async () => {
    if (!pdfBytes || placedSignatures.length === 0) {
      setErrorMessage('Please click on the PDF page preview to place at least one signature first.');
      return;
    }
    setIsProcessing(true);
    setStatusMessage('Embedding electronic signatures into PDF...');
    try {
      const signedBytes = await applyAnnotationsToPdf(
        pdfBytes,
        placedSignatures.map((s) => ({
          id: s.id,
          pageIndex: s.pageIndex,
          type: 'signature',
          x: s.x,
          y: s.y,
          width: s.width,
          height: s.height,
          color: '#000000',
          opacity: 1,
          imageDataUrl: s.dataUrl,
        }))
      );
      const outName = `signed_${sanitizeFileName(fileName, 'pdf')}`;
      downloadUint8Array(signedBytes, outName);
      setStatusMessage(`Saved and downloaded signed PDF "${outName}".`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to embed signature.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleApplyRedactions = async () => {
    if (!pdfBytes || redactions.length === 0) {
      setErrorMessage('Click on the PDF page preview to place at least one redaction box first.');
      return;
    }
    setIsProcessing(true);
    setStatusMessage('Burning redactions and flattening pages...');
    try {
      const redactedBytes = await redactPdfRegions(pdfBytes, redactions, (_, st) =>
        setStatusMessage(st)
      );
      const outName = `redacted_${sanitizeFileName(fileName, 'pdf')}`;
      downloadUint8Array(redactedBytes, outName);
      setStatusMessage(
        `Permanently redacted and flattened ${redactions.length} region(s). Downloaded "${outName}".`
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Redaction failed.');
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
            <ShieldCheck className="w-4 h-4" />
            <span>Module Six • PDF Security, Encryption, Signatures &amp; Redaction</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            Protect, Unlock, Sign &amp; Redact PDF
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Password-encrypt confidential files, unlock authorized PDFs, place electronic signatures, or permanently redact sensitive text locally.
          </p>
        </div>

        {/* Security Mode Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
            {(
              [
                ['protect', 'Protect', Lock],
                ['unlock', 'Unlock', Unlock],
                ['sign', 'Sign PDF', PenTool],
                ['redact', 'Redact', EyeOff],
              ] as [SecurityTab, string, any][]
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setActiveTab(id);
                  setSearchParams({ tab: id });
                  setErrorMessage(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                  activeTab === id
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
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                const buf = await readFileAsArrayBuffer(f);
                await loadPdfFile(new Uint8Array(buf), f.name, activeTab === 'unlock');
              }
              e.target.value = '';
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs font-bold shadow-sm"
          >
            <Upload className="w-4 h-4" />
            <span>Open PDF</span>
          </button>
        </div>
      </div>

      {/* Electronic Signature vs Certified Digital Signature Notice */}
      {activeTab === 'sign' && (
        <div className="bg-slate-100 border border-slate-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700">
          <Info className="w-4 h-4 text-royal-600 shrink-0 mt-0.5" />
          <div>
            <strong className="text-navy-900">Electronic Signature Notice:</strong> This tool embeds a visual Electronic Signature (drawn, typed, or uploaded image) directly onto your PDF pages. It is distinct from a hardware-token PKI cryptographic certificate signature issued by a third-party Certificate Authority.
          </div>
        </div>
      )}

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

      {errorMessage && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 flex items-center gap-2 text-xs sm:text-sm text-rose-800">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {!pdfBytes ? (
        <div className="bg-white rounded-3xl border-2 border-dashed border-slate-300 p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-royal-50 text-royal-600 flex items-center justify-center mx-auto">
            <Lock className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto">
            <h2 className="text-lg font-bold text-navy-900">
              Select a PDF Document for Security or Signing
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              Passwords and signatures are processed 100% locally in your browser memory and are never transmitted to any third party.
            </p>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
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
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left 7 Columns: Page Preview & Interactive Placement */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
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
                    className="p-1.5 rounded-lg bg-white border border-slate-200 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                <span className="text-xs text-slate-500">
                  {activeTab === 'sign'
                    ? 'Click on page to place your signature'
                    : activeTab === 'redact'
                    ? 'Click on page to place blackout redaction box'
                    : fileName}
                </span>
              </div>

              <div className="p-4 sm:p-6 bg-slate-800 flex items-center justify-center min-h-[420px]">
                {activeTab === 'unlock' ? (
                  <div className="text-center text-slate-300 space-y-2 p-8">
                    <Unlock className="w-12 h-12 text-brandGold-400 mx-auto" />
                    <div className="font-bold text-white">{fileName}</div>
                    <p className="text-xs text-slate-400 max-w-xs">
                      Enter the authorized document password on the right to decrypt and export an unlocked PDF.
                    </p>
                  </div>
                ) : (
                  <div
                    ref={pageContainerRef}
                    onPointerDown={handlePageCanvasClick}
                    className="relative inline-block shadow-2xl cursor-crosshair select-none"
                  >
                    {pagePreviewUrl && (
                      <img
                        src={pagePreviewUrl}
                        alt="PDF Page Preview"
                        className="max-h-[580px] w-auto block pointer-events-none"
                      />
                    )}

                    {/* Placed Signatures on Current Page */}
                    {placedSignatures
                      .filter((s) => s.pageIndex === currentPage - 1)
                      .map((sig) => (
                        <div
                          key={sig.id}
                          style={{
                            left: `${sig.x * 100}%`,
                            top: `${sig.y * 100}%`,
                            width: `${sig.width * 100}%`,
                            height: `${sig.height * 100}%`,
                          }}
                          className="absolute border border-dashed border-royal-500 bg-royal-50/20 pointer-events-none"
                        >
                          <img
                            src={sig.dataUrl}
                            alt="Signature"
                            className="w-full h-full object-contain"
                          />
                        </div>
                      ))}

                    {/* Placed Redaction Boxes on Current Page */}
                    {redactions
                      .filter((r) => r.pageIndex === currentPage - 1)
                      .map((red) => (
                        <div
                          key={red.id}
                          style={{
                            left: `${red.x * 100}%`,
                            top: `${red.y * 100}%`,
                            width: `${red.width * 100}%`,
                            height: `${red.height * 100}%`,
                          }}
                          className="absolute bg-black border border-rose-500 pointer-events-none flex items-center justify-center"
                        >
                          <span className="text-[9px] font-bold text-white uppercase tracking-widest">
                            REDACTED
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right 5 Columns: Active Tool Controls */}
          <div className="lg:col-span-5 space-y-4">
            {/* TAB 1: PASSWORD PROTECT */}
            {activeTab === 'protect' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                <h2 className="text-base font-extrabold text-navy-900">
                  Encrypt PDF with Password
                </h2>
                <p className="text-xs text-slate-600">
                  Set a required open password and permissions for printing and copying.
                </p>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Document Open Password (Required)
                  </label>
                  <input
                    type="password"
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                    placeholder="Enter strong password..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:border-royal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:border-royal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Owner / Permissions Password (Optional)
                  </label>
                  <input
                    type="password"
                    value={ownerPassword}
                    onChange={(e) => setOwnerPassword(e.target.value)}
                    placeholder="Defaults to open password if blank"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:border-royal-600 focus:outline-none"
                  />
                </div>

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                    Document Permissions
                  </span>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowPrinting}
                      onChange={(e) => setAllowPrinting(e.target.checked)}
                      className="rounded text-royal-600"
                    />
                    <span>Allow Printing Document</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowCopying}
                      onChange={(e) => setAllowCopying(e.target.checked)}
                      className="rounded text-royal-600"
                    />
                    <span>Allow Copying Text &amp; Graphics</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowModifying}
                      onChange={(e) => setAllowModifying(e.target.checked)}
                      className="rounded text-royal-600"
                    />
                    <span>Allow Modifying / Annotating</span>
                  </label>
                </div>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleEncryptPdf}
                  className="w-full py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  <span>Encrypt &amp; Download Protected PDF</span>
                </button>
              </div>
            )}

            {/* TAB 2: UNLOCK PDF */}
            {activeTab === 'unlock' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                <h2 className="text-base font-extrabold text-navy-900">
                  Remove PDF Password Protection
                </h2>
                <p className="text-xs text-slate-600">
                  Provide the valid password for a PDF you own or are authorized to unlock, and export an unencrypted copy.
                </p>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Current Document Password
                  </label>
                  <input
                    type="password"
                    value={unlockPassword}
                    onChange={(e) => setUnlockPassword(e.target.value)}
                    placeholder="Enter document password..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:border-royal-600 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleUnlockPdf}
                  className="w-full py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Unlock &amp; Download PDF</span>
                </button>
              </div>
            )}

            {/* TAB 3: ELECTRONIC SIGNATURE */}
            {activeTab === 'sign' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                <h2 className="text-base font-extrabold text-navy-900">
                  Create &amp; Place Electronic Signature
                </h2>

                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ['draw', 'Draw'],
                      ['type', 'Type'],
                      ['upload', 'Upload'],
                    ] as ['draw' | 'type' | 'upload', string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSigMode(id)}
                      className={`py-2 rounded-xl text-xs font-bold border ${
                        sigMode === id
                          ? 'border-royal-600 bg-royal-50 text-royal-700'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {/* Ink Color Selector */}
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Signature Ink Color</span>
                  <div className="flex items-center gap-2">
                    {['#0a192f', '#1d4ed8', '#0f172a', '#b91c1c'].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSigColor(c)}
                        style={{ backgroundColor: c }}
                        className={`w-6 h-6 rounded-full border-2 ${
                          sigColor === c ? 'border-brandGold-500 scale-110' : 'border-white'
                        }`}
                      />
                    ))}
                  </div>
                </div>

                {sigMode === 'draw' && (
                  <div className="space-y-2">
                    <div className="border-2 border-dashed border-slate-300 rounded-xl overflow-hidden bg-checkerboard">
                      <canvas
                        ref={sigPadCanvasRef}
                        width={760}
                        height={320}
                        onPointerDown={startDrawingSig}
                        onPointerMove={moveDrawingSig}
                        onPointerUp={endDrawingSig}
                        onPointerCancel={endDrawingSig}
                        onPointerLeave={endDrawingSig}
                        className="block w-full h-[180px] cursor-crosshair touch-none select-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={clearSignaturePad}
                      className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                    >
                      Clear Drawing Pad
                    </button>
                  </div>
                )}

                {sigMode === 'type' && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={typedName}
                      onChange={(e) => setTypedName(e.target.value)}
                      placeholder="Type your full name..."
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                    />
                    {signatureDataUrl && (
                      <div className="p-3 rounded-xl border border-slate-200 bg-checkerboard flex justify-center">
                        <img src={signatureDataUrl} alt="Typed Signature" className="h-16 object-contain" />
                      </div>
                    )}
                  </div>
                )}

                {sigMode === 'upload' && (
                  <div className="space-y-2">
                    <input
                      ref={sigUploadInputRef}
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const url = await readFileAsDataUrl(f);
                          setSignatureDataUrl(url);
                        }
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => sigUploadInputRef.current?.click()}
                      className="w-full py-3 rounded-xl border border-dashed border-slate-300 hover:border-royal-500 text-xs font-bold text-royal-700 bg-slate-50"
                    >
                      Upload Signature Image (PNG / JPG)
                    </button>
                    {signatureDataUrl && (
                      <div className="p-3 rounded-xl border border-slate-200 bg-checkerboard flex justify-center">
                        <img src={signatureDataUrl} alt="Uploaded Signature" className="h-16 object-contain" />
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-600">
                      Placed Signatures ({placedSignatures.length})
                    </span>
                    {placedSignatures.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPlacedSignatures([])}
                        className="text-rose-600 font-semibold"
                      >
                        Remove All
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Click anywhere on the PDF page preview on the left to stamp your signature.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleSaveSignedPdf}
                  className="w-full py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Save &amp; Download Signed PDF</span>
                </button>
              </div>
            )}

            {/* TAB 4: REDACT CONTENT */}
            {activeTab === 'redact' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
                <h2 className="text-base font-extrabold text-navy-900">
                  True Content Redaction &amp; Sanitization
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Click on the PDF preview on the left to place blackout redaction boxes over sensitive numbers, names, or addresses. When applied, Mahal Scan permanently burns the boxes and flattens the page into a sanitized bitmap so the hidden text cannot be copied or recovered.
                </p>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">
                      Redaction Boxes ({redactions.length})
                    </span>
                    {redactions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRedactions([])}
                        className="text-rose-600 font-semibold"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                  {redactions.map((r, i) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    >
                      <span>
                        Box #{i + 1} (Page {r.pageIndex + 1})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRedactions((prev) => prev.filter((item) => item.id !== r.id))
                        }
                        className="text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={handleApplyRedactions}
                  className="w-full py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow-sm flex items-center justify-center gap-2"
                >
                  <EyeOff className="w-4 h-4" />
                  <span>Permanently Redact &amp; Download PDF</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
