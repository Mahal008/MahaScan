import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export interface NativeToastDetail {
  message: string;
  type: 'success' | 'info' | 'error';
  shareUri?: string;
  fileName?: string;
}

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getNativePlatform(): 'android' | 'ios' | 'web' {
  try {
    const p = Capacitor.getPlatform();
    if (p === 'android' || p === 'ios') return p;
    return 'web';
  } catch {
    return 'web';
  }
}

export function emitNativeToast(detail: NativeToastDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<NativeToastDetail>('mahal-native-toast', { detail }));
}

/**
 * Configures native StatusBar and SplashScreen on Android and iOS.
 * Safe no-op when running on the web (Netlify / desktop browser).
 */
export async function initializeNativeShell(): Promise<void> {
  if (!isNativeApp()) return;

  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: Style.Dark });
    if (getNativePlatform() === 'android') {
      await StatusBar.setBackgroundColor({ color: '#0a192f' });
    }
  } catch {
    // Ignore on platforms/devices that restrict status bar customization
  }

  try {
    await SplashScreen.hide();
  } catch {
    // Ignore if splash screen already auto-hid
  }
}

/**
 * Safe memory-efficient Blob -> Base64 string conversion (without spreading large Uint8Arrays)
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = reader.result;
      if (typeof res === 'string') {
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
      } else {
        reject(new Error('Failed to encode file for native storage.'));
      }
    };
    reader.onerror = () => reject(new Error('Error reading binary data for native storage.'));
    reader.readAsDataURL(blob);
  });
}

function makeCollisionSafeFileName(fileName: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  const base = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
  const ext = dotIdx > 0 ? fileName.slice(dotIdx) : '';
  const now = new Date();
  const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(
    now.getDate()
  ).padStart(2, '0')}_${String(now.getHours()).padStart(2, '0')}${String(
    now.getMinutes()
  ).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`;
  return `${base}_${stamp}${ext}`;
}

/**
 * Saves a Blob natively to device-accessible storage (Documents/MahalScan/) on Android & iOS,
 * preventing accidental overwrites and returning a shareable native URI.
 */
export async function saveBlobNatively(
  blob: Blob,
  fileName: string,
  options?: { shareImmediately?: boolean; shareTitle?: string }
): Promise<{ savedPath: string; shareUri: string }> {
  const base64Data = await blobToBase64(blob);
  let targetFileName = fileName;

  // Check if file already exists in Documents/MahalScan to avoid accidental overwrites
  try {
    await Filesystem.stat({
      path: `MahalScan/${targetFileName}`,
      directory: Directory.Documents,
    });
    // File exists -> append timestamp so previous document is never overwritten
    targetFileName = makeCollisionSafeFileName(fileName);
  } catch {
    // File does not exist yet — safe to use original filename
  }

  let savedPath = `Documents/MahalScan/${targetFileName}`;
  let shareUri = '';

  // 1. Write permanent user-accessible copy to Documents/MahalScan
  try {
    const docWrite = await Filesystem.writeFile({
      path: `MahalScan/${targetFileName}`,
      data: base64Data,
      directory: Directory.Documents,
      recursive: true,
    });
    shareUri = docWrite.uri;
  } catch {
    // Fallback to app External / Data directory if Documents directory is restricted
    const fallbackWrite = await Filesystem.writeFile({
      path: `MahalScan/${targetFileName}`,
      data: base64Data,
      directory: Directory.Data,
      recursive: true,
    });
    savedPath = `MahalScan/${targetFileName}`;
    shareUri = fallbackWrite.uri;
  }

  // 2. Also write a clean FileProvider-compatible copy to Cache for reliable Android Share Sheet access
  try {
    const cacheWrite = await Filesystem.writeFile({
      path: targetFileName,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    shareUri = cacheWrite.uri;
  } catch {
    // Keep docWrite.uri if cache write fails
  }

  if (options?.shareImmediately && shareUri) {
    try {
      await Share.share({
        title: options.shareTitle || targetFileName,
        text: `Processed with Mahal Scan: ${targetFileName}`,
        url: shareUri,
        dialogTitle: `Share or Open ${targetFileName}`,
      });
    } catch (err: any) {
      // User dismissed share sheet — file is still safely saved
      if (!String(err?.message || '').toLowerCase().includes('cancel')) {
        emitNativeToast({
          message: `Saved to ${savedPath}`,
          type: 'success',
          shareUri,
          fileName: targetFileName,
        });
      }
    }
  } else {
    emitNativeToast({
      message: `Saved "${targetFileName}" to ${savedPath}`,
      type: 'success',
      shareUri,
      fileName: targetFileName,
    });
  }

  return { savedPath, shareUri };
}

/**
 * Shares an existing native file URI using Android/iOS native Share Sheet
 */
export async function shareNativeFileUri(uri: string, fileName: string): Promise<void> {
  if (!isNativeApp() || !uri) return;
  try {
    await Share.share({
      title: fileName,
      text: `Mahal Scan Document: ${fileName}`,
      url: uri,
      dialogTitle: `Share or Open ${fileName}`,
    });
  } catch {
    // Ignore user cancellation
  }
}

/**
 * Explicitly requests native camera permissions on Android/iOS before opening live WebView camera
 */
export async function ensureNativeCameraPermission(): Promise<{ granted: boolean; message?: string }> {
  if (!isNativeApp()) return { granted: true };
  try {
    const status = await Camera.checkPermissions();
    if (status.camera === 'granted') {
      return { granted: true };
    }
    const requested = await Camera.requestPermissions({ permissions: ['camera'] });
    if (requested.camera === 'granted') {
      return { granted: true };
    }
    return {
      granted: false,
      message:
        'Camera permission was denied. Please enable Camera permission for Mahal Scan in your Android App Settings.',
    };
  } catch {
    // Allow fallback to WebView permission prompt
    return { granted: true };
  }
}

/**
 * Captures a high-clarity photo using the device's native Android/iOS Camera sensor or Photo Gallery
 */
export async function captureNativeHighResPhoto(
  source: 'camera' | 'photos'
): Promise<{ dataUrl: string | null; cancelled?: boolean; error?: string }> {
  if (!isNativeApp()) {
    return { dataUrl: null, error: 'Native camera is only available in the mobile app.' };
  }

  try {
    const photo = await Camera.getPhoto({
      quality: 96,
      allowEditing: false,
      correctOrientation: true,
      resultType: CameraResultType.DataUrl,
      source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
      saveToGallery: false,
    });

    if (photo.dataUrl) {
      return { dataUrl: photo.dataUrl };
    }
    return { dataUrl: null, error: 'No image data returned from camera.' };
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.toLowerCase().includes('cancel')) {
      return { dataUrl: null, cancelled: true };
    }
    return {
      dataUrl: null,
      error: msg || 'Unable to capture image from device camera.',
    };
  }
}

/**
 * Registers Android hardware back-button handling via @capacitor/app
 */
export function setupAndroidBackButton(
  onNavigateBack: () => void,
  isAtHome: () => boolean
): () => void {
  if (!isNativeApp()) return () => {};

  let lastBackPress = 0;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    // 1. Give any open overlay (mobile menu, fullscreen camera, dialogs) first chance to close
    const closeEvent = new CustomEvent('mahal-close-overlay', { cancelable: true });
    const notHandledByOverlay = window.dispatchEvent(closeEvent);
    if (!notHandledByOverlay) {
      return;
    }

    // 2. Navigate back inside the app if not on the Home screen
    if (!isAtHome() || canGoBack) {
      if (!isAtHome()) {
        onNavigateBack();
        return;
      }
    }

    // 3. On Home screen: require double-press within 2 seconds so user never loses work accidentally
    const now = Date.now();
    if (now - lastBackPress < 2000) {
      CapacitorApp.exitApp();
    } else {
      lastBackPress = now;
      emitNativeToast({
        message: 'Press back again to exit Mahal Scan',
        type: 'info',
      });
    }
  }).then((handle) => {
    listenerHandle = handle;
  });

  return () => {
    if (listenerHandle) {
      listenerHandle.remove().catch(() => {});
    }
  };
}
