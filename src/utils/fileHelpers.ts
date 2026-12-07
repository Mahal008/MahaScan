import JSZip from 'jszip';
import {
  emitNativeToast,
  isNativeApp,
  saveBlobNatively,
} from '../services/nativeBridge';

export function formatBytes(bytes: number, decimals = 2): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(Math.abs(bytes)) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i] || 'B'}`;
}

export function sanitizeFileName(name: string, ext?: string): string {
  const base = name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_\-\s.]/g, '_').trim() || 'mahal_scan_document';
  if (!ext) return base;
  const cleanExt = ext.startsWith('.') ? ext : `.${ext}`;
  return `${base}${cleanExt}`;
}

export function downloadBlob(blob: Blob, fileName: string): void {
  if (isNativeApp()) {
    saveBlobNatively(blob, fileName, { shareImmediately: false }).catch((err: any) => {
      emitNativeToast({
        message: `Unable to save "${fileName}": ${err?.message || 'Storage error'}`,
        type: 'error',
      });
    });
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function downloadUint8Array(bytes: Uint8Array, fileName: string, mimeType = 'application/pdf'): void {
  const blob = new Blob([bytes], { type: mimeType });
  downloadBlob(blob, fileName);
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return await res.blob();
}

export async function downloadDataUrl(dataUrl: string, fileName: string): Promise<void> {
  const blob = await dataUrlToBlob(dataUrl);
  downloadBlob(blob, fileName);
}

export async function shareOrDownloadBlob(
  blob: Blob,
  fileName: string,
  title = 'Mahal Scan Document'
): Promise<{ shared: boolean }> {
  if (isNativeApp()) {
    try {
      await saveBlobNatively(blob, fileName, {
        shareImmediately: true,
        shareTitle: title,
      });
      return { shared: true };
    } catch (err: any) {
      emitNativeToast({
        message: `Unable to share "${fileName}": ${err?.message || 'Share error'}`,
        type: 'error',
      });
      return { shared: false };
    }
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
      const file = new File([blob], fileName, { type: blob.type || 'application/octet-stream' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title,
          text: `Processed with Mahal Scan: ${fileName}`,
          files: [file],
        });
        return { shared: true };
      }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { shared: false };
    }
  }
  downloadBlob(blob, fileName);
  return { shared: false };
}

export async function createAndDownloadZip(
  items: { name: string; data: Blob | Uint8Array | string }[],
  zipFileName: string
): Promise<Blob> {
  const zip = new JSZip();
  for (const item of items) {
    if (typeof item.data === 'string' && item.data.startsWith('data:')) {
      const base64Data = item.data.split(',')[1];
      zip.file(item.name, base64Data, { base64: true });
    } else {
      zip.file(item.name, item.data);
    }
  }
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  downloadBlob(zipBlob, zipFileName);
  return zipBlob;
}

export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  if (!rangeStr.trim()) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const indices = new Set<number>();
  const parts = rangeStr.split(',').map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (part.includes('-')) {
      const [startStr, endStr] = part.split('-');
      const start = Math.max(1, parseInt(startStr, 10));
      const end = Math.min(totalPages, parseInt(endStr, 10));
      if (!isNaN(start) && !isNaN(end) && start <= end) {
        for (let p = start; p <= end; p++) {
          indices.add(p - 1);
        }
      }
    } else {
      const p = parseInt(part, 10);
      if (!isNaN(p) && p >= 1 && p <= totalPages) {
        indices.add(p - 1);
      }
    }
  }
  return Array.from(indices).sort((a, b) => a - b);
}

export function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file as ArrayBuffer.'));
      }
    };
    reader.onerror = () => reject(new Error(`Unable to read file "${file.name}". It may be corrupted or inaccessible.`));
    reader.readAsArrayBuffer(file);
  });
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read file as Data URL.'));
      }
    };
    reader.onerror = () => reject(new Error(`Unable to read file "${file.name}".`));
    reader.readAsDataURL(file);
  });
}
