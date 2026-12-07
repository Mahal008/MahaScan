import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mahal.scan',
  appName: 'Mahal Scan',
  webDir: 'dist',
  server: {
    // Package and serve local dist/ assets securely over https://localhost
    // Required for getUserMedia live camera, clipboard, and secure WebView APIs offline
    androidScheme: 'https',
    iosScheme: 'capacitor',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1600,
      launchAutoHide: true,
      backgroundColor: '#0a192f',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
      splashFullScreen: false,
      splashImmersive: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0a192f',
      overlaysWebView: false,
    },
  },
  android: {
    backgroundColor: '#0a192f',
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: 'automatic',
    backgroundColor: '#0a192f',
  },
};

export default config;
