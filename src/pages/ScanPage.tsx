import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  Upload,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Crop,
  Sliders,
  Trash2,
  Download,
  FileText,
  Image as ImageIcon,
  Archive,
  Share2,
  Check,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  SwitchCamera,
  X,
  Plus,
  Maximize2,
  Wand2,
  CreditCard,
  BookOpen,
} from 'lucide-react';
import {
  CornerQuad,
  ImageAdjustments,
  PdfExportSettings,
  Point2D,
  ScanFilterType,
  ScannedPage,
} from '../types';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_CORNERS,
  SCAN_FILTER_LIST,
  detectDocumentCorners,
  renderScannedPage,
  loadImageElement,
} from '../services/imageProcessing';
import { createPdfFromImages } from '../services/pdfEngine';
import {
  createAndDownloadZip,
  dataUrlToBlob,
  downloadBlob,
  downloadUint8Array,
  readFileAsDataUrl,
  sanitizeFileName,
  shareOrDownloadBlob,
} from '../utils/fileHelpers';
import { recordRecentTool } from '../data/toolsCatalog';
import {
  captureNativeHighResPhoto,
  ensureNativeCameraPermission,
  isNativeApp,
} from '../services/nativeBridge';

/**
 * Generates a realistic synthetic photographed document on a textured desk
 * so users without a physical webcam can also test perspective crop, shadow removal, and all 12 filters.
 */
function generateSamplePhotographedDocument(): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 1300;
  const ctx = canvas.getContext('2d')!;

  // Dark wooden/slate desk background
  const deskGrad = ctx.createLinearGradient(0, 0, 1000, 1300);
  deskGrad.addColorStop(0, '#334155');
  deskGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = deskGrad;
  ctx.fillRect(0, 0, 1000, 1300);

  // Draw slightly angled document sheet with uneven lighting
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(110, 95);
  ctx.lineTo(895, 120);
  ctx.lineTo(915, 1185);
  ctx.lineTo(85, 1165);
  ctx.closePath();

  const paperGrad = ctx.createLinearGradient(100, 100, 900, 1180);
  paperGrad.addColorStop(0, '#f8fafc');
  paperGrad.addColorStop(0.6, '#e2e8f0');
  paperGrad.addColorStop(1, '#cbd5e1'); // Simulated shadow at bottom right
  ctx.fillStyle = paperGrad;
  ctx.fill();
  ctx.restore();

  // Document Header & Content
  ctx.save();
  ctx.translate(155, 165);
  ctx.rotate(0.025);

  ctx.fillStyle = '#0a192f';
  ctx.font = 'bold 34px Inter, Arial, sans-serif';
  ctx.fillText('MAHAL SCAN OFFICIAL INVOICE', 0, 40);

  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 18px Inter, Arial, sans-serif';
  ctx.fillText('Document Reference: MS-2026-08491   |   Date: Nov 15, 2026', 0, 78);

  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 100);
  ctx.lineTo(680, 100);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.font = '20px Inter, Arial, sans-serif';
  const lines = [
    'Client Organization: Global Enterprise Solutions Ltd.',
    'Service Tier: Enterprise Document Scanning & Archival',
    '',
    '1. Physical Document Digitization & Perspective Correction .... $0.00',
    '2. Multi-Page PDF Compilation & ISO Standard Output .......... $0.00',
    '3. Adaptive Shadow Removal & Magic Color Enhancement ......... $0.00',
    '4. Local Browser OCR & Searchable PDF Generation ............. $0.00',
    '',
    'Notes & Terms:',
    'All document operations are executed locally inside your web browser.',
    'Zero confidential files are transmitted to external servers.',
  ];
  lines.forEach((line, idx) => {
    ctx.fillText(line, 0, 150 + idx * 44);
  });

  // Official Blue Stamp & Gold Seal
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 4;
  ctx.strokeRect(420, 690, 230, 95);
  ctx.fillStyle = '#0284c7';
  ctx.font = 'bold 24px Inter, Arial, sans-serif';
  ctx.fillText('VERIFIED SCAN', 445, 735);
  ctx.font = '15px Inter, Arial, sans-serif';
  ctx.fillText('MAHAL SCAN PLATFORM', 448, 765);

  ctx.restore();
  return canvas.toDataURL('image/jpeg', 0.92);
}

export const ScanPage: React.FC = () => {
  // Pages state
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(0);

  // Camera state
  const [cameraOpen, setCameraOpen] = useState<boolean>(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [cameraFullscreen, setCameraFullscreen] = useState<boolean>(false);
  const [scanMode, setScanMode] = useState<'document' | 'id-card' | 'passport'>('document');
  const [idCardFrontUrl, setIdCardFrontUrl] = useState<string | null>(null);
  const guideBoxRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Active editor mode: 'enhance' | 'crop' | 'export'
  const [editorTab, setEditorTab] = useState<'enhance' | 'crop' | 'export'>('enhance');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Interactive 4-corner crop dragging state
  const cropContainerRef = useRef<HTMLDivElement | null>(null);
  const [draggingCorner, setDraggingCorner] = useState<keyof CornerQuad | null>(null);

  // PDF Export Settings
  const [pdfSettings, setPdfSettings] = useState<PdfExportSettings>({
    paperSize: 'A4',
    orientation: 'portrait',
    margin: 'small',
    quality: 'high',
    fitMode: 'contain',
    fileName: 'Mahal_Scan_Document',
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);

  const activePage = pages[activeIndex] || null;

  useEffect(() => {
    recordRecentTool('scan-document');
    return () => {
      stopCameraStream();
    };
  }, []);

  // Close fullscreen camera or live viewfinder cleanly on Android hardware back button
  useEffect(() => {
    const onCloseOverlay = (e: Event) => {
      if (cameraFullscreen) {
        e.preventDefault();
        setCameraFullscreen(false);
      } else if (cameraOpen) {
        e.preventDefault();
        stopCameraStream();
      }
    };
    window.addEventListener('mahal-close-overlay', onCloseOverlay);
    return () => window.removeEventListener('mahal-close-overlay', onCloseOverlay);
  }, [cameraFullscreen, cameraOpen]);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const handleNativeCameraCapture = async () => {
    setCameraError(null);
    const result = await captureNativeHighResPhoto('camera');
    if (result.cancelled) return;
    if (result.error || !result.dataUrl) {
      setCameraError(result.error || 'Unable to capture photo from native camera.');
      return;
    }
    if (scanMode === 'id-card') {
      if (!idCardFrontUrl) {
        setIdCardFrontUrl(result.dataUrl);
        setStatusMessage('Front of ID Card captured with HD Camera! Capture Back side next.');
      } else {
        await finalizeIdCardSheet(idCardFrontUrl, result.dataUrl);
      }
      return;
    }
    if (scanMode === 'passport') {
      const a4PassportUrl = await composePassportA4Sheet(result.dataUrl);
      await addCapturedOrUploadedImage(a4PassportUrl, 'Passport Booklet Spread', {
        skipAutoDetect: true,
        initialFilter: 'original-color',
      });
      return;
    }
    await addCapturedOrUploadedImage(result.dataUrl, `HD Camera Scan ${pages.length + 1}`);
  };

  const startCamera = async (preferredFacing: 'environment' | 'user' = facingMode, deviceId?: string) => {
    setCameraError(null);
    stopCameraStream();

    // Ensure Android/iOS OS-level camera permission is granted before opening live WebView camera
    const nativePerm = await ensureNativeCameraPermission();
    if (!nativePerm.granted) {
      setCameraError(nativePerm.message || 'Camera permission denied.');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (isNativeApp()) {
        await handleNativeCameraCapture();
        return;
      }
      setCameraError(
        'Direct camera streaming is not supported by this browser or connection. Use the "Upload / Device Camera" button below to capture or select photos.'
      );
      return;
    }

    try {
      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? {
              deviceId: { exact: deviceId },
              width: { ideal: 2560, min: 1280 },
              height: { ideal: 1440, min: 720 },
            }
          : {
              facingMode: { ideal: preferredFacing },
              width: { ideal: 2560, min: 1280 },
              height: { ideal: 1440, min: 720 },
            },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      // Enable continuous autofocus where supported by the Android camera lens
      try {
        const videoTrack = stream.getVideoTracks()[0];
        const caps = videoTrack?.getCapabilities?.() as any;
        if (caps?.focusMode && Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) {
          await videoTrack.applyConstraints({ advanced: [{ focusMode: 'continuous' } as any] });
        }
      } catch {
        // Ignore if device lens does not expose focusMode constraints
      }

      setCameraOpen(true);

      // Enumerate video cameras
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      setVideoDevices(cams);

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 80);
    } catch (err: any) {
      const msg =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
          ? 'Camera permission was denied. Please allow camera access in your device settings, or use "HD Native Camera" / upload photos below.'
          : err?.name === 'NotFoundError'
          ? 'No camera hardware was detected on this device. You can upload document photos or load a sample scan below.'
          : `Unable to start live camera (${err?.message || 'Unknown error'}). Try "HD Native Camera" or upload photos instead.`;
      setCameraError(msg);
    }
  };

  const toggleFacingMode = () => {
    const next = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(next);
    startCamera(next);
  };

  /**
   * Crops the exact region framed inside the on-screen ID Card or Passport guide box,
   * accurately accounting for <video className="object-cover"> scaling and offset.
   */
  const captureGuideRegionFromVideo = (
    video: HTMLVideoElement,
    targetAspectW: number,
    targetAspectH: number
  ): string => {
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const videoRect = video.getBoundingClientRect();
    const guideRect = guideBoxRef.current?.getBoundingClientRect();

    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (guideRect && videoRect.width > 0 && videoRect.height > 0) {
      // Compute object-cover projection of video stream inside videoRect
      const coverScale = Math.max(videoRect.width / vw, videoRect.height / vh);
      const renderedW = vw * coverScale;
      const renderedH = vh * coverScale;
      const offsetX = (videoRect.width - renderedW) / 2;
      const offsetY = (videoRect.height - renderedH) / 2;

      const relLeft = guideRect.left - videoRect.left;
      const relTop = guideRect.top - videoRect.top;

      sx = Math.max(0, (relLeft - offsetX) / coverScale);
      sy = Math.max(0, (relTop - offsetY) / coverScale);
      sw = Math.min(vw - sx, guideRect.width / coverScale);
      sh = Math.min(vh - sy, guideRect.height / coverScale);
    }

    // Output high-resolution canvas matching exact physical ISO / ICAO aspect ratio
    const outW = targetAspectW >= targetAspectH ? 1200 : Math.round((1400 * targetAspectW) / targetAspectH);
    const outH = targetAspectW >= targetAspectH ? Math.round((1200 * targetAspectH) / targetAspectW) : 1400;

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(video, sx, sy, Math.max(10, sw), Math.max(10, sh), 0, 0, outW, outH);
    return canvas.toDataURL('image/jpeg', 0.95);
  };

  /**
   * Composes Front (and optional Back) ISO/IEC 7810 ID-1 (85.6mm x 53.98mm) scans
   * cleanly onto a print-ready A4 portrait sheet (210mm x 297mm @ 150 DPI = 1240 x 1754px).
   */
  const composeIdCardA4Sheet = async (frontUrl: string, backUrl?: string | null): Promise<string> => {
    const a4W = 1240;
    const a4H = 1754;
    // True-to-life ISO ID-1 (85.6 x 53.98 mm) at clean legible A4 print scale (exact 1.5858:1 aspect ratio)
    const cardW = 680;
    const cardH = Math.round(cardW * (53.98 / 85.6)); // 429px
    const cardX = Math.round((a4W - cardW) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = a4W;
    canvas.height = a4H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, a4W, a4H);

    const drawRoundedCard = (img: HTMLImageElement, x: number, y: number, w: number, h: number) => {
      const r = 18;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();

      // Subtle print border guide
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2;
      ctx.stroke();
    };

    const frontImg = await loadImageElement(frontUrl);
    const frontY = backUrl ? 310 : Math.round((a4H - cardH) / 2);
    drawRoundedCard(frontImg, cardX, frontY, cardW, cardH);

    if (backUrl) {
      const backImg = await loadImageElement(backUrl);
      const backY = frontY + cardH + 170;
      drawRoundedCard(backImg, cardX, backY, cardW, cardH);
    }

    return canvas.toDataURL('image/jpeg', 0.95);
  };

  /**
   * Composes an ICAO Doc 9303 open passport booklet spread (125mm x 176mm)
   * at true 1:1 physical print scale centered on a crisp A4 portrait sheet (210mm x 297mm @ 150 DPI).
   */
  const composePassportA4Sheet = async (passportUrl: string): Promise<string> => {
    const a4W = 1240;
    const a4H = 1754;
    // Exact 1:1 physical scale of 125mm x 176mm at 150 DPI (~5.9055 px/mm): 738 x 1040 px
    const passW = Math.round(125 * (a4W / 210)); // 738px
    const passH = Math.round(176 * (a4H / 297)); // 1040px
    const passX = Math.round((a4W - passW) / 2);
    const passY = Math.round((a4H - passH) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = a4W;
    canvas.height = a4H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, a4W, a4H);

    const img = await loadImageElement(passportUrl);
    ctx.drawImage(img, passX, passY, passW, passH);

    // Subtle crisp boundary border
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(passX, passY, passW, passH);

    return canvas.toDataURL('image/jpeg', 0.95);
  };

  const addCapturedOrUploadedImage = async (
    rawDataUrl: string,
    labelName?: string,
    options?: { skipAutoDetect?: boolean; initialFilter?: ScanFilterType }
  ) => {
    setIsProcessing(true);
    setStatusMessage(
      options?.skipAutoDetect
        ? 'Preparing formatted scan page...'
        : 'Detecting document boundaries and enhancing scan...'
    );
    try {
      const detection = options?.skipAutoDetect
        ? {
            corners: DEFAULT_CORNERS,
            detected: false,
            message: `${labelName || 'Scan'} captured in exact layout proportions. Choose a filter or save as PDF/Image.`,
          }
        : await detectDocumentCorners(rawDataUrl);

      const defaultFilter: ScanFilterType = options?.initialFilter || 'magic-color';
      const rendered = await renderScannedPage(
        rawDataUrl,
        detection.corners,
        0,
        0,
        defaultFilter,
        { ...DEFAULT_ADJUSTMENTS }
      );

      const newPage: ScannedPage = {
        id: `scan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: labelName || `Page ${pages.length + 1}`,
        originalDataUrl: rawDataUrl,
        croppedDataUrl: rendered.croppedDataUrl,
        processedDataUrl: rendered.processedDataUrl,
        width: rendered.width,
        height: rendered.height,
        filter: defaultFilter,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
        rotation: 0,
        fineRotation: 0,
        corners: detection.corners,
        isCropped: detection.detected,
        createdAt: Date.now(),
      };

      setPages((prev) => {
        const updated = [...prev, newPage];
        setActiveIndex(updated.length - 1);
        return updated;
      });
      setStatusMessage(detection.message);
    } catch (err: any) {
      setStatusMessage(`Error processing image: ${err?.message || 'Failed'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const finalizeIdCardSheet = async (frontUrl: string, backUrl?: string | null) => {
    setIsProcessing(true);
    setStatusMessage('Composing print-ready A4 ID Card layout...');
    try {
      const a4DataUrl = await composeIdCardA4Sheet(frontUrl, backUrl);
      setIdCardFrontUrl(null);
      setCameraFullscreen(false);
      stopCameraStream();
      await addCapturedOrUploadedImage(
        a4DataUrl,
        backUrl ? 'ID Card (Front & Back)' : 'ID Card (Front)',
        { skipAutoDetect: true, initialFilter: 'original-color' }
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCaptureFromVideo = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;

    if (scanMode === 'id-card') {
      // Exact ISO/IEC 7810 ID-1 proportions: 85.6mm x 53.98mm
      const croppedCardUrl = captureGuideRegionFromVideo(video, 85.6, 53.98);
      if (!idCardFrontUrl) {
        setIdCardFrontUrl(croppedCardUrl);
        setStatusMessage('Front of ID Card captured! Flip card over and scan the Back.');
      } else {
        await finalizeIdCardSheet(idCardFrontUrl, croppedCardUrl);
      }
      return;
    }

    if (scanMode === 'passport') {
      // Exact ICAO Doc 9303 open passport booklet spread: 125mm x 176mm
      const croppedPassportUrl = captureGuideRegionFromVideo(video, 125, 176);
      setIsProcessing(true);
      try {
        const a4PassportUrl = await composePassportA4Sheet(croppedPassportUrl);
        setCameraFullscreen(false);
        stopCameraStream();
        await addCapturedOrUploadedImage(a4PassportUrl, 'Passport Booklet Spread', {
          skipAutoDetect: true,
          initialFilter: 'original-color',
        });
      } finally {
        setIsProcessing(false);
      }
      return;
    }

    // Standard Document capture mode
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    await addCapturedOrUploadedImage(dataUrl, `Camera Capture ${pages.length + 1}`);
  };

  const handleRetakeActivePage = () => {
    if (!activePage) return;
    setPages((prev) => prev.filter((_, i) => i !== activeIndex));
    setActiveIndex((prev) => Math.max(0, prev - 1));
    if (!cameraOpen) {
      startCamera();
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;
      const dataUrl = await readFileAsDataUrl(file);
      await addCapturedOrUploadedImage(dataUrl, file.name.replace(/\.[^/.]+$/, ''));
    }
    e.target.value = '';
  };

  const handleLoadSampleScan = async () => {
    const sampleUrl = generateSamplePhotographedDocument();
    await addCapturedOrUploadedImage(sampleUrl, 'Sample Invoice Scan');
  };

  // Re-render active page whenever its filter, adjustments, rotation, or corners are updated
  const updateActivePageProcessing = useCallback(
    async (
      overrides: Partial<
        Pick<ScannedPage, 'filter' | 'adjustments' | 'rotation' | 'fineRotation' | 'corners'>
      >
    ) => {
      if (!activePage) return;
      const nextFilter = overrides.filter ?? activePage.filter;
      const nextAdjustments = overrides.adjustments ?? activePage.adjustments;
      const nextRotation = overrides.rotation ?? activePage.rotation;
      const nextFineRot = overrides.fineRotation ?? activePage.fineRotation;
      const nextCorners = overrides.corners ?? activePage.corners;

      setIsProcessing(true);
      try {
        const rendered = await renderScannedPage(
          activePage.originalDataUrl,
          nextCorners,
          nextRotation,
          nextFineRot,
          nextFilter,
          nextAdjustments
        );

        setPages((prev) =>
          prev.map((p, idx) =>
            idx === activeIndex
              ? {
                  ...p,
                  filter: nextFilter,
                  adjustments: nextAdjustments,
                  rotation: nextRotation,
                  fineRotation: nextFineRot,
                  corners: nextCorners,
                  croppedDataUrl: rendered.croppedDataUrl,
                  processedDataUrl: rendered.processedDataUrl,
                  width: rendered.width,
                  height: rendered.height,
                }
              : p
          )
        );
      } finally {
        setIsProcessing(false);
      }
    },
    [activePage, activeIndex]
  );

  const handleApplyFilterToAllPages = async () => {
    if (!activePage || pages.length <= 1) return;
    setIsProcessing(true);
    setStatusMessage(`Applying "${activePage.filter}" filter and adjustments to all ${pages.length} pages...`);
    try {
      const updatedPages: ScannedPage[] = [];
      for (const p of pages) {
        const rendered = await renderScannedPage(
          p.originalDataUrl,
          p.corners,
          p.rotation,
          p.fineRotation,
          activePage.filter,
          activePage.adjustments
        );
        updatedPages.push({
          ...p,
          filter: activePage.filter,
          adjustments: { ...activePage.adjustments },
          croppedDataUrl: rendered.croppedDataUrl,
          processedDataUrl: rendered.processedDataUrl,
          width: rendered.width,
          height: rendered.height,
        });
      }
      setPages(updatedPages);
      setStatusMessage(`Applied filter to all ${pages.length} scanned pages.`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Interactive 4-corner dragging on crop canvas
  const handlePointerMoveCorner = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingCorner || !cropContainerRef.current || !activePage) return;
    const rect = cropContainerRef.current.getBoundingClientRect();
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));

    const updatedCorners: CornerQuad = {
      ...activePage.corners,
      [draggingCorner]: { x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) },
    };

    setPages((prev) =>
      prev.map((p, i) => (i === activeIndex ? { ...p, corners: updatedCorners } : p))
    );
  };

  const handlePointerUpCorner = () => {
    if (draggingCorner && activePage) {
      setDraggingCorner(null);
      updateActivePageProcessing({ corners: activePage.corners });
    }
  };

  const movePageOrder = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
    setActiveIndex(target);
  };

  const deletePage = (index: number) => {
    setPages((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (activeIndex >= next.length) {
        setActiveIndex(Math.max(0, next.length - 1));
      }
      return next;
    });
  };

  // Export handlers
  const handleSaveAsPdf = async (useMobileShare = false) => {
    if (pages.length === 0) return;
    setIsProcessing(true);
    setStatusMessage('Generating multi-page PDF document...');
    try {
      const pdfBytes = await createPdfFromImages(
        pages.map((p) => ({ dataUrl: p.processedDataUrl, rotation: 0 })),
        pdfSettings
      );
      const fileName = sanitizeFileName(pdfSettings.fileName, 'pdf');
      if (useMobileShare) {
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        await shareOrDownloadBlob(blob, fileName, 'Mahal Scan PDF');
      } else {
        downloadUint8Array(pdfBytes, fileName);
      }
      setStatusMessage(`Saved "${fileName}" (${pages.length} page${pages.length > 1 ? 's' : ''}).`);
    } catch (err: any) {
      setStatusMessage(`Failed to generate PDF: ${err?.message || 'Error'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveCurrentImage = async (format: 'jpg' | 'png', useMobileShare = false) => {
    if (!activePage) return;
    setIsProcessing(true);
    try {
      const img = await loadImageElement(activePage.processedDataUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);

      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      const outDataUrl = canvas.toDataURL(mime, 0.94);
      const blob = await dataUrlToBlob(outDataUrl);
      const fileName = sanitizeFileName(`${pdfSettings.fileName}_page_${activeIndex + 1}`, format);

      if (useMobileShare) {
        await shareOrDownloadBlob(blob, fileName, 'Mahal Scan Page');
      } else {
        downloadBlob(blob, fileName);
      }
      setStatusMessage(`Downloaded page ${activeIndex + 1} as ${format.toUpperCase()}.`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadAllAsZip = async () => {
    if (pages.length === 0) return;
    setIsProcessing(true);
    setStatusMessage('Packaging all scanned pages into ZIP archive...');
    try {
      const items = pages.map((p, i) => ({
        name: `${sanitizeFileName(pdfSettings.fileName)}_page_${i + 1}.jpg`,
        data: p.processedDataUrl,
      }));
      const zipName = sanitizeFileName(`${pdfSettings.fileName}_scans`, 'zip');
      await createAndDownloadZip(items, zipName);
      setStatusMessage(`Downloaded ${pages.length} page(s) in "${zipName}".`);
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-royal-600">
            <Camera className="w-4 h-4" />
            <span>Module One • Document Scanner Studio</span>
          </div>
          <h1 className="text-2xl font-extrabold text-navy-900 mt-0.5">
            Smart Document Scanner &amp; Enhancer
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Capture with your camera or upload photos. Detect corners, correct perspective, apply 12 real document filters, and export to PDF, JPG, PNG, or ZIP.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {!cameraOpen ? (
            <button
              type="button"
              onClick={() => startCamera()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>Open Live Camera</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCameraStream}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors"
            >
              <X className="w-4 h-4" />
              <span>Close Camera</span>
            </button>
          )}

          {/* Mobile native camera capture input fallback */}
          <input
            ref={mobileCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() =>
              isNativeApp()
                ? handleNativeCameraCapture()
                : mobileCameraInputRef.current?.click()
            }
            className="sm:hidden inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-brandCyan-600 text-white text-xs font-semibold"
          >
            <Camera className="w-4 h-4" />
            <span>{isNativeApp() ? 'HD Camera' : 'Device Camera'}</span>
          </button>

          {/* Multi-image upload */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-xs sm:text-sm font-semibold transition-colors"
          >
            <Upload className="w-4 h-4 text-brandCyan-400" />
            <span>Upload Photos</span>
          </button>

          <button
            type="button"
            onClick={handleLoadSampleScan}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-brandGold-500" />
            <span>Try Sample Document</span>
          </button>
        </div>
      </div>

      {/* Camera Permission / Hardware Error Alert */}
      {cameraError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start justify-between gap-3 text-amber-900 text-sm">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Camera Notice</p>
              <p className="text-xs text-amber-800 mt-0.5">{cameraError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCameraError(null)}
            className="text-amber-600 hover:text-amber-800 p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Status Toast Bar */}
      {statusMessage && (
        <div className="bg-royal-50 border border-royal-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm text-royal-900">
          <div className="flex items-center gap-2">
            {isProcessing ? (
              <RefreshCw className="w-4 h-4 text-royal-600 animate-spin shrink-0" />
            ) : (
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-slate-400 hover:text-slate-600 ml-3"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Live Camera Viewfinder — Full-Space Immersive Scanner with Document, ID Card & Passport Layouts */}
      {cameraOpen && (
        <div
          className={
            cameraFullscreen
              ? 'fixed inset-0 z-[60] bg-navy-950 text-white flex flex-col p-3 sm:p-5 space-y-3'
              : 'bg-navy-950 rounded-2xl border border-navy-800 p-3 sm:p-5 text-white space-y-3 shadow-2xl'
          }
        >
          {/* Top Bar: Scan Layout Selector (Document | ID Card | Passport) + Camera Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
            {/* Scan Mode Switcher — Inline, Non-Intrusive */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-1 rounded-xl bg-navy-900 border border-navy-700">
                <button
                  type="button"
                  onClick={() => {
                    setScanMode('document');
                    setIdCardFrontUrl(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    scanMode === 'document'
                      ? 'bg-royal-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Document</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScanMode('id-card');
                    setIdCardFrontUrl(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    scanMode === 'id-card'
                      ? 'bg-brandCyan-500 text-navy-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>ID Card</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScanMode('passport');
                    setIdCardFrontUrl(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    scanMode === 'passport'
                      ? 'bg-brandGold-400 text-navy-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Passport</span>
                </button>
              </div>

              <span className="text-xs text-slate-400 hidden sm:inline">
                ({pages.length} page{pages.length === 1 ? '' : 's'} scanned)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {videoDevices.length > 1 && (
                <select
                  value={selectedDeviceId}
                  onChange={(e) => {
                    setSelectedDeviceId(e.target.value);
                    startCamera(facingMode, e.target.value);
                  }}
                  className="bg-navy-800 border border-navy-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="">Select Camera Lens...</option>
                  {videoDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Camera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                onClick={toggleFacingMode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-xs font-semibold"
              >
                <SwitchCamera className="w-3.5 h-3.5 text-brandCyan-400" />
                <span>Switch Camera</span>
              </button>

              {scanMode === 'document' && (
                <button
                  type="button"
                  onClick={() => setShowGrid((g) => !g)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    showGrid ? 'bg-royal-600 text-white' : 'bg-navy-800 text-slate-300'
                  }`}
                >
                  Frame Guide
                </button>
              )}

              <button
                type="button"
                onClick={() => setCameraFullscreen((fs) => !fs)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-800 hover:bg-navy-700 text-xs font-semibold"
              >
                <Maximize2 className="w-3.5 h-3.5 text-brandGold-400" />
                <span>{cameraFullscreen ? 'Exit Full Screen' : 'Full Screen'}</span>
              </button>

              {cameraFullscreen && (
                <button
                  type="button"
                  onClick={() => {
                    setCameraFullscreen(false);
                    stopCameraStream();
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-semibold"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close</span>
                </button>
              )}
            </div>
          </div>

          {/* Large Camera Stage */}
          <div
            className={`relative w-full bg-black rounded-xl overflow-hidden border border-navy-700 ${
              cameraFullscreen
                ? 'flex-1 min-h-0'
                : 'h-[68vh] sm:h-[76vh] min-h-[500px] max-h-[860px]'
            }`}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />

            {/* MODE 1: Standard Document Frame Guide */}
            {scanMode === 'document' && showGrid && (
              <div className="absolute inset-4 sm:inset-8 border-2 border-dashed border-brandCyan-400/75 rounded-xl pointer-events-none flex items-start justify-center pt-3">
                <span className="px-3.5 py-1 rounded-full bg-navy-950/80 text-xs text-brandCyan-300 font-semibold shadow">
                  Align full document page inside frame
                </span>
              </div>
            )}

            {/* MODE 2: Official ISO/IEC 7810 ID-1 Card Layout (85.6mm × 53.98mm) — Front & Back */}
            {scanMode === 'id-card' && (
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center pb-16 px-4">
                {/* Step Instruction Pill */}
                <div className="mb-3 px-4 py-1.5 rounded-full bg-navy-950/85 border border-brandCyan-400/60 text-xs sm:text-sm font-bold text-white shadow-lg flex items-center gap-2 z-10">
                  <span className="px-2 py-0.5 rounded-full bg-brandCyan-500 text-navy-950 text-[11px] font-extrabold">
                    {idCardFrontUrl ? 'STEP 2 OF 2' : 'STEP 1 OF 2'}
                  </span>
                  <span>
                    {idCardFrontUrl
                      ? 'Flip Card & Scan BACK of ID Card'
                      : 'Align FRONT of ID Card inside box'}
                  </span>
                </div>

                {/* Exact ISO ID-1 (85.6 × 53.98 mm) Framing Aperture */}
                <div
                  ref={guideBoxRef}
                  style={{
                    aspectRatio: '85.6 / 53.98',
                    boxShadow: '0 0 0 9999px rgba(6, 16, 32, 0.62)',
                  }}
                  className="relative w-[88%] max-w-[520px] rounded-2xl border-2 border-brandCyan-400"
                >
                  {/* Precision Corner Brackets */}
                  <span className="absolute -top-0.5 -left-0.5 w-7 h-7 border-t-4 border-l-4 border-brandCyan-300 rounded-tl-xl" />
                  <span className="absolute -top-0.5 -right-0.5 w-7 h-7 border-t-4 border-r-4 border-brandCyan-300 rounded-tr-xl" />
                  <span className="absolute -bottom-0.5 -left-0.5 w-7 h-7 border-b-4 border-l-4 border-brandCyan-300 rounded-bl-xl" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 border-b-4 border-r-4 border-brandCyan-300 rounded-br-xl" />

                  {/* Subtle ID Card Interior Silhouette Guide */}
                  {!idCardFrontUrl ? (
                    <div className="absolute inset-4 flex items-center gap-4 opacity-45">
                      <div className="w-[26%] aspect-[3/4] rounded-lg border-2 border-dashed border-white/80 flex items-center justify-center text-[10px] font-bold text-white">
                        PHOTO
                      </div>
                      <div className="flex-1 space-y-2.5">
                        <div className="h-2.5 w-3/4 rounded bg-white/50" />
                        <div className="h-2 w-full rounded bg-white/35" />
                        <div className="h-2 w-5/6 rounded bg-white/35" />
                        <div className="h-2 w-2/3 rounded bg-white/35" />
                      </div>
                    </div>
                  ) : (
                    <div className="absolute inset-4 flex flex-col justify-between opacity-45">
                      <div className="h-6 w-full rounded bg-white/30 border border-dashed border-white/60 flex items-center justify-center text-[10px] font-bold text-white">
                        BACK SIDE / BARCODE / SIGNATURE STRIP
                      </div>
                      <div className="space-y-2">
                        <div className="h-2 w-4/5 rounded bg-white/35" />
                        <div className="h-2 w-3/5 rounded bg-white/35" />
                      </div>
                    </div>
                  )}

                  {/* Official Dimension Tag */}
                  <span className="absolute bottom-2 right-3 text-[10px] font-mono font-semibold text-brandCyan-200/90 bg-navy-950/60 px-1.5 py-0.5 rounded">
                    ISO ID-1 • 85.6 × 54 mm
                  </span>
                </div>

                {/* Captured Front Preview Chip during Step 2 */}
                {idCardFrontUrl && (
                  <div className="mt-3 pointer-events-auto flex flex-wrap items-center justify-center gap-3 px-3.5 py-2 rounded-xl bg-navy-950/90 border border-emerald-500/50 shadow-lg z-10">
                    <img
                      src={idCardFrontUrl}
                      alt="Captured ID Front"
                      className="h-9 w-14 object-cover rounded border border-white/30"
                    />
                    <span className="text-xs font-bold text-emerald-400">
                      ✓ Front Captured
                    </span>
                    <button
                      type="button"
                      onClick={() => setIdCardFrontUrl(null)}
                      className="px-2.5 py-1 rounded-lg bg-navy-800 hover:bg-navy-700 text-[11px] font-semibold text-slate-200"
                    >
                      Retake Front
                    </button>
                    <button
                      type="button"
                      onClick={() => finalizeIdCardSheet(idCardFrontUrl, null)}
                      className="px-2.5 py-1 rounded-lg bg-royal-600 hover:bg-royal-500 text-[11px] font-bold text-white"
                    >
                      Finish (Front Only)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* MODE 3: Official ICAO Doc 9303 Open Passport Booklet Layout (125mm × 176mm: Top Page + Center Spine + Bottom Bio-Data Page) */}
            {scanMode === 'passport' && (
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center pb-16 px-4">
                <div className="mb-2.5 px-4 py-1.5 rounded-full bg-navy-950/85 border border-brandGold-400/70 text-xs sm:text-sm font-bold text-white shadow-lg flex items-center gap-2 z-10">
                  <BookOpen className="w-4 h-4 text-brandGold-400" />
                  <span>Open Passport Flat — Align Top &amp; Bottom Pages on Center Line</span>
                </div>

                {/* Exact ICAO Doc 9303 Open Spread (125 × 176 mm) Booklet Box */}
                <div
                  ref={guideBoxRef}
                  style={{
                    aspectRatio: '125 / 176',
                    boxShadow: '0 0 0 9999px rgba(6, 16, 32, 0.62)',
                  }}
                  className="relative h-[74%] max-h-[540px] max-w-[88%] rounded-xl border-2 border-brandGold-400 flex flex-col"
                >
                  {/* Precision Corner Brackets */}
                  <span className="absolute -top-0.5 -left-0.5 w-7 h-7 border-t-4 border-l-4 border-brandGold-300 rounded-tl-xl" />
                  <span className="absolute -top-0.5 -right-0.5 w-7 h-7 border-t-4 border-r-4 border-brandGold-300 rounded-tr-xl" />
                  <span className="absolute -bottom-0.5 -left-0.5 w-7 h-7 border-b-4 border-l-4 border-brandGold-300 rounded-bl-xl" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 border-b-4 border-r-4 border-brandGold-300 rounded-br-xl" />

                  {/* TOP HALF: Passport Upper Page (Endorsements / Signature / Visa Page) */}
                  <div className="flex-1 relative flex items-center justify-center p-3">
                    <span className="px-2.5 py-0.5 rounded bg-navy-950/60 text-[10px] font-bold uppercase tracking-wider text-brandGold-200">
                      Top Page (Observations / Signature)
                    </span>
                  </div>

                  {/* EXACT CENTER HORIZONTAL BOOKLET SPINE / FOLD DIVIDER LINE */}
                  <div className="relative w-full border-t-2 border-dashed border-brandGold-400 flex items-center justify-center">
                    <span className="absolute -top-2.5 px-2.5 py-0.5 rounded-full bg-brandGold-400 text-navy-950 text-[9px] font-extrabold uppercase tracking-wider shadow">
                      Center Spine / Fold Line
                    </span>
                  </div>

                  {/* BOTTOM HALF: Passport Bio-Data Page (Photo + Info + MRZ Zone) */}
                  <div className="flex-1 relative p-3 flex flex-col justify-between">
                    <div className="flex items-center gap-3 pt-2 opacity-55">
                      <div className="w-[28%] aspect-[35/45] rounded border-2 border-dashed border-white/85 flex items-center justify-center text-[9px] font-bold text-white">
                        PHOTO
                      </div>
                      <div className="flex-1 space-y-2">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-brandGold-200">
                          Bottom Bio-Data Page
                        </div>
                        <div className="h-2 w-4/5 rounded bg-white/45" />
                        <div className="h-2 w-full rounded bg-white/35" />
                        <div className="h-2 w-2/3 rounded bg-white/35" />
                      </div>
                    </div>

                    {/* MRZ Bottom Code Alignment Strip */}
                    <div className="w-full py-1 px-2 rounded border border-dashed border-white/60 bg-navy-950/45 text-center font-mono text-[9px] tracking-widest text-white/80 truncate">
                      P&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Floating Shutter Bar */}
            <div className="absolute bottom-4 inset-x-0 flex items-center justify-center px-4 z-20">
              <button
                type="button"
                onClick={handleCaptureFromVideo}
                className={`inline-flex items-center gap-2.5 px-9 py-4 rounded-full font-extrabold text-sm sm:text-base shadow-2xl ring-4 ring-white/25 transition-transform active:scale-95 ${
                  scanMode === 'passport'
                    ? 'bg-brandGold-400 hover:bg-brandGold-300 text-navy-950'
                    : 'bg-brandCyan-500 hover:bg-brandCyan-400 text-navy-950'
                }`}
              >
                <Camera className="w-5 h-5" />
                <span>
                  {scanMode === 'id-card'
                    ? idCardFrontUrl
                      ? 'Capture Back of ID Card'
                      : 'Capture Front of ID Card'
                    : scanMode === 'passport'
                    ? 'Capture Passport Spread'
                    : 'Capture Document Page'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Empty State when no pages scanned yet */}
      {pages.length === 0 && !cameraOpen && (
        <div className="bg-white rounded-3xl border-2 border-dashed border-slate-300 p-10 sm:p-14 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-royal-50 text-royal-600 flex items-center justify-center mx-auto">
            <Camera className="w-8 h-8" />
          </div>
          <div className="max-w-lg mx-auto space-y-2">
            <h2 className="text-xl font-bold text-navy-900">
              Start Scanning Your First Document Page
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Use your device’s camera to capture physical documents, two-sided ID cards (front &amp; back), or open passport spreads—or upload existing photos from your device.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setScanMode('document');
                setIdCardFrontUrl(null);
                startCamera();
              }}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-sm font-semibold shadow-sm transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Document</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setScanMode('id-card');
                setIdCardFrontUrl(null);
                startCamera();
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-brandCyan-600 hover:bg-brandCyan-700 text-white text-sm font-semibold shadow-sm transition-colors"
            >
              <CreditCard className="w-4 h-4" />
              <span>ID Card Layout (Front &amp; Back)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setScanMode('passport');
                setIdCardFrontUrl(null);
                startCamera();
              }}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-navy-900 hover:bg-navy-800 text-white text-sm font-semibold shadow-sm transition-colors"
            >
              <BookOpen className="w-4 h-4 text-brandGold-400" />
              <span>Passport Layout</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors"
            >
              <Upload className="w-4 h-4 text-royal-600" />
              <span>Select Photos</span>
            </button>
            <button
              type="button"
              onClick={handleLoadSampleScan}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors"
            >
              <Sparkles className="w-4 h-4 text-brandGold-500" />
              <span>Load Sample Document</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Scanning Workspace (when 1 or more pages exist) */}
      {activePage && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Main Interactive Preview / Perspective Crop Canvas + Multi-Page Strip */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Preview Header Toolbar */}
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-navy-900 text-white text-xs font-bold">
                    Page {activeIndex + 1} of {pages.length}
                  </span>
                  <span className="text-xs font-medium text-slate-600 truncate max-w-[180px]">
                    {activePage.name} ({activePage.width}×{activePage.height}px)
                  </span>
                </div>

                {/* Quick Rotate & Retake Controls */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateActivePageProcessing({ rotation: (activePage.rotation - 90 + 360) % 360 })
                    }
                    className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium"
                    title="Rotate Left 90°"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateActivePageProcessing({ rotation: (activePage.rotation + 90) % 360 })
                    }
                    className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium"
                    title="Rotate Right 90°"
                  >
                    <RotateCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleRetakeActivePage}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-medium"
                  >
                    <Camera className="w-3.5 h-3.5 text-royal-600" />
                    <span>Retake</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePage(activeIndex)}
                    className="p-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600"
                    title="Delete Page"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Viewport Area: Either Perspective Corner Crop Mode or Processed Scan Preview */}
              <div className="p-4 sm:p-6 bg-slate-900 flex items-center justify-center min-h-[420px] max-h-[600px] overflow-hidden">
                {editorTab === 'crop' ? (
                  <div
                    ref={cropContainerRef}
                    onPointerMove={handlePointerMoveCorner}
                    onPointerUp={handlePointerUpCorner}
                    onPointerLeave={handlePointerUpCorner}
                    className="relative inline-block max-w-full max-h-[520px] select-none touch-none"
                  >
                    <img
                      src={activePage.originalDataUrl}
                      alt="Original for Corner Crop"
                      className="max-h-[500px] w-auto object-contain rounded pointer-events-none"
                    />

                    {/* SVG Quadrilateral Overlay connecting the 4 corners */}
                    <svg
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                    >
                      <polygon
                        points={`${activePage.corners.topLeft.x * 100},${activePage.corners.topLeft.y * 100} ${
                          activePage.corners.topRight.x * 100
                        },${activePage.corners.topRight.y * 100} ${
                          activePage.corners.bottomRight.x * 100
                        },${activePage.corners.bottomRight.y * 100} ${
                          activePage.corners.bottomLeft.x * 100
                        },${activePage.corners.bottomLeft.y * 100}`}
                        fill="rgba(6, 182, 212, 0.18)"
                        stroke="#06b6d4"
                        strokeWidth="0.8"
                      />
                    </svg>

                    {/* 4 Draggable Corner Handles */}
                    {(
                      [
                        ['topLeft', activePage.corners.topLeft, 'TL'],
                        ['topRight', activePage.corners.topRight, 'TR'],
                        ['bottomRight', activePage.corners.bottomRight, 'BR'],
                        ['bottomLeft', activePage.corners.bottomLeft, 'BL'],
                      ] as [keyof CornerQuad, Point2D, string][]
                    ).map(([key, pt, label]) => (
                      <div
                        key={key}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setDraggingCorner(key);
                        }}
                        style={{
                          left: `${pt.x * 100}%`,
                          top: `${pt.y * 100}%`,
                        }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-brandGold-500 border-2 border-white shadow-lg flex items-center justify-center text-[10px] font-extrabold text-navy-950 cursor-grab active:cursor-grabbing"
                      >
                        {label}
                      </div>
                    ))}
                  </div>
                ) : (
                  <img
                    src={activePage.processedDataUrl}
                    alt={activePage.name}
                    className="max-h-[520px] w-auto object-contain rounded shadow-lg"
                  />
                )}
              </div>
            </div>

            {/* Multi-Page Thumbnail Strip & Reorder Bar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Scanned Pages ({pages.length})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-royal-50 hover:bg-royal-100 text-royal-700 text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Page</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3 overflow-x-auto pb-2">
                {pages.map((p, idx) => {
                  const selected = idx === activeIndex;
                  return (
                    <div
                      key={p.id}
                      onClick={() => setActiveIndex(idx)}
                      className={`relative shrink-0 w-24 rounded-xl border-2 p-1.5 cursor-pointer transition-all ${
                        selected
                          ? 'border-royal-600 bg-royal-50/40 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="aspect-[3/4] bg-slate-100 rounded-lg overflow-hidden">
                        <img
                          src={p.processedDataUrl}
                          alt={p.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] font-semibold text-slate-700 px-0.5">
                        <span>#{idx + 1}</span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              movePageOrder(idx, -1);
                            }}
                            className="p-0.5 hover:text-royal-600 disabled:opacity-30"
                            title="Move Left"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === pages.length - 1}
                            onClick={(e) => {
                              e.stopPropagation();
                              movePageOrder(idx, 1);
                            }}
                            className="p-0.5 hover:text-royal-600 disabled:opacity-30"
                            title="Move Right"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Filter Studio, Perspective Crop & Adjustments, and Save/Export */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Mode Switch Tabs */}
              <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setEditorTab('enhance')}
                  className={`py-3.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                    editorTab === 'enhance'
                      ? 'border-royal-600 text-royal-700 bg-white'
                      : 'border-transparent text-slate-600 hover:text-navy-900'
                  }`}
                >
                  <Sliders className="w-4 h-4" />
                  <span>1. Filters &amp; Tone</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTab('crop')}
                  className={`py-3.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                    editorTab === 'crop'
                      ? 'border-royal-600 text-royal-700 bg-white'
                      : 'border-transparent text-slate-600 hover:text-navy-900'
                  }`}
                >
                  <Crop className="w-4 h-4" />
                  <span>2. Crop &amp; Perspective</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditorTab('export')}
                  className={`py-3.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
                    editorTab === 'export'
                      ? 'border-royal-600 text-royal-700 bg-white'
                      : 'border-transparent text-slate-600 hover:text-navy-900'
                  }`}
                >
                  <Download className="w-4 h-4" />
                  <span>3. Save &amp; Export</span>
                </button>
              </div>

              {/* TAB 1: 12 Document Filters + 4 Sliders */}
              {editorTab === 'enhance' && (
                <div className="p-5 space-y-5">
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Document Enhancement Filters (12)
                      </label>
                      {pages.length > 1 && (
                        <button
                          type="button"
                          onClick={handleApplyFilterToAllPages}
                          className="text-xs font-semibold text-royal-600 hover:text-royal-700"
                        >
                          Apply to All {pages.length} Pages
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SCAN_FILTER_LIST.map((f) => {
                        const active = activePage.filter === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => updateActivePageProcessing({ filter: f.id })}
                            className={`p-2.5 rounded-xl border text-left transition-all ${
                              active
                                ? 'border-royal-600 bg-royal-50/70 text-royal-900 shadow-sm'
                                : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
                            }`}
                          >
                            <div className="font-bold text-xs flex items-center justify-between">
                              <span>{f.label}</span>
                              {active && <Check className="w-3.5 h-3.5 text-royal-600 shrink-0" />}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                              {f.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fine Adjustment Sliders */}
                  <div className="pt-4 border-t border-slate-200 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Fine Image Adjustments
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateActivePageProcessing({ adjustments: { ...DEFAULT_ADJUSTMENTS } })
                        }
                        className="text-xs font-semibold text-slate-500 hover:text-royal-600"
                      >
                        Reset Sliders
                      </button>
                    </div>

                    {(
                      [
                        ['brightness', 'Brightness', -100, 100],
                        ['contrast', 'Contrast', -100, 100],
                        ['saturation', 'Saturation', -100, 100],
                        ['sharpness', 'Sharpness', 0, 100],
                      ] as [keyof ImageAdjustments, string, number, number][]
                    ).map(([key, label, min, max]) => (
                      <div key={key} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">{label}</span>
                          <span className="font-mono font-semibold text-royal-600">
                            {activePage.adjustments[key]}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          value={activePage.adjustments[key]}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            updateActivePageProcessing({
                              adjustments: {
                                ...activePage.adjustments,
                                [key]: val,
                              },
                            });
                          }}
                          className="w-full accent-royal-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 2: 4-Corner Perspective Crop, Rotation & Straightening */}
              {editorTab === 'crop' && (
                <div className="p-5 space-y-5">
                  <div className="bg-brandCyan-50 border border-brandCyan-200 rounded-xl p-3.5 text-xs text-brandCyan-900">
                    <p className="font-bold">Interactive 4-Corner Perspective Rectification</p>
                    <p className="mt-1 text-brandCyan-800">
                      Drag the gold <strong>TL, TR, BR, BL</strong> handles directly on the image preview to align with the four corners of your physical page. Mahal Scan automatically warps and flattens the perspective.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const det = await detectDocumentCorners(activePage.originalDataUrl);
                        setStatusMessage(det.message);
                        updateActivePageProcessing({ corners: det.corners });
                      }}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-royal-600 hover:bg-royal-700 text-white text-xs font-semibold"
                    >
                      <Wand2 className="w-4 h-4" />
                      <span>Auto-Detect Corners</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateActivePageProcessing({ corners: DEFAULT_CORNERS })}
                      className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold"
                    >
                      <Maximize2 className="w-4 h-4" />
                      <span>Full Image Frame</span>
                    </button>
                  </div>

                  {/* 90-degree Rotation & Fine Straightening */}
                  <div className="pt-4 border-t border-slate-200 space-y-4">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block mb-2">
                        90° Orientation Rotation
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateActivePageProcessing({
                              rotation: (activePage.rotation - 90 + 360) % 360,
                            })
                          }
                          className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Rotate Left 90°</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateActivePageProcessing({
                              rotation: (activePage.rotation + 90) % 360,
                            })
                          }
                          className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                          <RotateCw className="w-4 h-4" />
                          <span>Rotate Right 90°</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          Fine Straightening Angle (-15° to +15°)
                        </span>
                        <span className="font-mono font-semibold text-royal-600">
                          {activePage.fineRotation}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-15}
                        max={15}
                        step={0.5}
                        value={activePage.fineRotation}
                        onChange={(e) =>
                          updateActivePageProcessing({
                            fineRotation: parseFloat(e.target.value),
                          })
                        }
                        className="w-full accent-royal-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: Save & Export (PDF, JPG, PNG, ZIP, Mobile Share) */}
              {editorTab === 'export' && (
                <div className="p-5 space-y-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Document File Name
                    </label>
                    <input
                      type="text"
                      value={pdfSettings.fileName}
                      onChange={(e) =>
                        setPdfSettings((s) => ({ ...s, fileName: e.target.value }))
                      }
                      placeholder="Mahal_Scan_Document"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm focus:border-royal-600 focus:outline-none"
                    />
                  </div>

                  {/* PDF Settings Grid */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Paper Size
                      </label>
                      <select
                        value={pdfSettings.paperSize}
                        onChange={(e) =>
                          setPdfSettings((s) => ({
                            ...s,
                            paperSize: e.target.value as PdfExportSettings['paperSize'],
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                      >
                        <option value="A4">A4 (210 × 297 mm)</option>
                        <option value="A5">A5 (148 × 210 mm)</option>
                        <option value="Letter">US Letter (8.5 × 11 in)</option>
                        <option value="Legal">US Legal (8.5 × 14 in)</option>
                        <option value="Fit">Fit to Scanned Page</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Orientation
                      </label>
                      <select
                        value={pdfSettings.orientation}
                        onChange={(e) =>
                          setPdfSettings((s) => ({
                            ...s,
                            orientation: e.target.value as PdfExportSettings['orientation'],
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                      >
                        <option value="portrait">Portrait</option>
                        <option value="landscape">Landscape</option>
                        <option value="auto">Auto-Detect</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Page Margins
                      </label>
                      <select
                        value={pdfSettings.margin}
                        onChange={(e) =>
                          setPdfSettings((s) => ({
                            ...s,
                            margin: e.target.value as PdfExportSettings['margin'],
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                      >
                        <option value="none">No Margin (Full Bleed)</option>
                        <option value="small">Small Margin</option>
                        <option value="normal">Normal Margin</option>
                        <option value="large">Wide Margin</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Output Quality
                      </label>
                      <select
                        value={pdfSettings.quality}
                        onChange={(e) =>
                          setPdfSettings((s) => ({
                            ...s,
                            quality: e.target.value as PdfExportSettings['quality'],
                          }))
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white"
                      >
                        <option value="low">Compact (Smaller Size)</option>
                        <option value="medium">Balanced</option>
                        <option value="high">High Print Quality</option>
                        <option value="maximum">Maximum Archival</option>
                      </select>
                    </div>
                  </div>

                  {/* Primary Export Buttons */}
                  <div className="pt-3 border-t border-slate-200 space-y-2.5">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => handleSaveAsPdf(false)}
                      className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-royal-600 hover:bg-royal-700 text-white font-bold text-sm shadow-sm transition-colors"
                    >
                      <FileText className="w-4 h-4" />
                      <span>Save All Pages as PDF ({pages.length})</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => handleSaveCurrentImage('jpg', false)}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-xs transition-colors"
                      >
                        <ImageIcon className="w-4 h-4 text-brandCyan-400" />
                        <span>Save Page as JPG</span>
                      </button>

                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => handleSaveCurrentImage('png', false)}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-navy-900 hover:bg-navy-800 text-white font-semibold text-xs transition-colors"
                      >
                        <ImageIcon className="w-4 h-4 text-brandGold-400" />
                        <span>Save Page as PNG</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={handleDownloadAllAsZip}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-xs transition-colors"
                      >
                        <Archive className="w-4 h-4 text-royal-600" />
                        <span>Download All as ZIP</span>
                      </button>

                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => handleSaveAsPdf(true)}
                        className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-xs transition-colors"
                      >
                        <Share2 className="w-4 h-4 text-emerald-600" />
                        <span>Share / Save to Device</span>
                      </button>
                    </div>

                    <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                      <strong>Mobile Saving Note:</strong> Files download via your browser’s standard downloads folder or native Share sheet on Android &amp; iOS so you can save directly to Files or Photos with full browser security.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
