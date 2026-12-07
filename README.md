# MAHAL SCAN

**Your Documents. Your Control. One Platform.**

Mahal Scan is a comprehensive, privacy-first document scanning, PDF creation, file conversion, PDF editing, organization, compression, security, and Optical Character Recognition (OCR) web platform engineered with React, TypeScript, Vite, and Tailwind CSS.

All core document and image processing runs locally inside the user's browser—requiring **$0 in paid APIs or cloud databases** and **zero mandatory user registration**.

---

## 1. Brand Identity & Official Emblem

- **Product Name:** MAHAL SCAN
- **Brand Symbol:** Official standalone **MS** emblem (`public/assets/mahal-scan-logo.png`), processed with a transparent alpha background while preserving the original deep navy, royal blue, cyan, and gold artwork.
- **Visual Palette:** Deep Navy (`#0A192F`), Royal Blue (`#1D4ED8`), Cyan (`#06B6D4`), and Gold Accent (`#F59E0B`) on clean neutral backgrounds (`#F8FAFC` / `#FFFFFF`).

---

## 2. Implemented Features (Phase 1 + Phase 2 Release)

### Module 1: Smart Document Scanner (`/scan`)
- **Live Camera Capture:** Uses `navigator.mediaDevices.getUserMedia` with front/rear camera switching, multi-lens device selection, alignment grid overlay, retake flow, and mobile device camera input fallback.
- **Automatic & Manual Boundary Detection:** Sobel gradient + luminance contrast edge detection with an interactive 4-corner (`TL`, `TR`, `BR`, `BL`) draggable polygon and bilinear perspective rectification.
- **12 Real Pixel-Level Document Filters:**
  1. `Original`
  2. `Original Color`
  3. `Auto Enhance` (percentile histogram stretch)
  4. `Magic Color` (adaptive local illumination whitening + ink saturation & contrast boost)
  5. `Black & White` (adaptive integral-image local thresholding)
  6. `Grayscale`
  7. `High Contrast`
  8. `Lighten`
  9. `Darken`
  10. `Sharpen` (3×3 unsharp convolution)
  11. `Remove Shadows` (local illumination division map)
  12. `Background Cleanup`
- **Fine Adjustments:** Brightness, Contrast, Saturation, and Sharpness sliders + 90° step rotation + fine straightening angle (`-15°` to `+15°`).
- **Multi-Page Management & Export:** Reorder, delete, apply filter to all pages, and export as **PDF** (A4, A5, Letter, Legal, Fit to Page; Portrait/Landscape; Margins; Quality), **JPG**, **PNG**, **ZIP archive**, or via the mobile **Web Share API**.

### Module 2: Create PDF Workspace (`/create-pdf`)
- Combine multiple JPG, PNG, WebP images, Word (`.docx`), Excel (`.xlsx`, `.csv`), PowerPoint (`.pptx`), or plain text into a unified PDF.
- Reorder pages, rotate 90°, apply border trim cropping, configure paper size, orientation, margins, and quality, and preview rendered PDF pages before downloading.

### Module 3: Document Conversion Center (`/convert`)
- **Convert from PDF:**
  - `PDF to JPG` & `PDF to PNG` (selectable 72 / 150 / 300 DPI, custom page ranges, individual & ZIP download)
  - `PDF to Word (.docx)` (generates real OpenXML `.docx` files via `docx`)
  - `PDF to Excel (.xlsx)` (clusters text `(X, Y)` coordinates into rows and columns across worksheets via SheetJS `xlsx`)
  - `PDF to PowerPoint (.pptx)` (generates 16:9 widescreen OpenXML `.pptx` slide decks)
  - `PDF to Text (.txt)`
- **Convert to PDF:**
  - `JPG to PDF` & `PNG to PDF`
  - `Word (.docx) to PDF` (via `mammoth` + `pdf-lib`)
  - `Excel (.xlsx / .csv) to PDF` (landscape bordered table grid rendering)
  - `PowerPoint (.pptx) to PDF` (slide XML text parser + landscape slide rendering)

### Module 4: Edit, Annotate & Organize PDF (`/edit-pdf`, `/organize-pdf`)
- **PDF Editing & Annotations:** Add text overlays, highlights, underlines, strikethroughs, freehand ink drawings, rectangles, circles, arrows, sticky comment notes, images, and signatures.
- **Watermark Management:** Add customizable text or image watermarks (opacity, position, diagonal/tiled, font size, rotation, page range) and inspect/remove authorized editable watermark layers.
- **PDF Organization:** Merge multiple PDFs, split by custom page ranges, extract selected pages, burst all pages into a ZIP of individual PDFs, drag-and-drop reorder thumbnails, rotate, duplicate, delete, crop page margins, and reverse page order.

### Module 5: PDF Compression (`/compress-pdf`)
- Compresses PDFs using structural object-stream optimization and selectable `Low`, `Medium`, or `High` image re-encoding presets.
- Reports verified original size, compressed size, and exact percentage saved without ever inventing fake compression numbers.

### Module 6: Protect, Unlock, Sign & Redact (`/protect-sign`)
- **Password Protection:** Encrypts PDFs with open and owner passwords plus printing/copying/modification permissions using `jsPDF` standard PDF encryption.
- **Unlock PDF:** Decrypts password-protected PDFs when the user provides the valid password.
- **Electronic Signatures:** Draw on an interactive signature pad, type stylized signatures, or upload signature images and stamp them on any PDF page.
- **True Redaction:** Places blackout boxes over sensitive regions and permanently burns & flattens the page bitmap so underlying text cannot be recovered.

### Module 7: OCR & Searchable PDF (`/ocr`)
- Powered by `tesseract.js` with 11 selectable languages (`eng`, `fra`, `spa`, `deu`, `ita`, `por`, `ara`, `hin`, `chi_sim`, `jpn`, `rus`).
- Accepts images or multi-page scanned PDFs, displays real-time recognition progress, outputs editable text, exports `.txt`, and generates **Searchable PDFs** with an embedded invisible text layer aligned to word bounding boxes.

### Module 8: Additional Specialist Document Tools (`/tools`)
- **PDF Reader & Print Studio** (`?tool=viewer`)
- **Add Page Numbers** (`?tool=page-numbers`)
- **Add Headers & Footers** (`?tool=header-footer`)
- **Visual & Text Document Comparison** (`?tool=compare`)
- **Extract Images from PDF** (`?tool=extract-images`)
- **PDF Metadata & Bookmarks Editor** (`?tool=metadata`)
- **Batch Document Processor** (`?tool=batch`)

---

## 3. Installation & Local Development

### Prerequisites
- **Node.js** v18+ (tested on Node v20.18.0)
- **npm** v9+

### Install Dependencies
```bash
npm install
```

### Start Local Development Server
```bash
npm run dev
```
Open the local URL displayed in the terminal (typically `http://localhost:5173`).

### Build for Production
```bash
npm run build
```
The production-ready static bundle is output to the `dist/` directory.

### Preview Production Build Locally
```bash
npm run preview
```

---

## 4. Netlify Deployment Instructions

Mahal Scan is pre-configured for zero-cost static deployment on **Netlify**:

1. **`netlify.toml`** and **`public/_redirects`** are included in the repository root to configure:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - SPA routing redirect: `/* -> /index.html (200)` so all React Router deep links (`/scan`, `/convert`, `/edit-pdf`, etc.) load properly on refresh.
2. **Deploy via Netlify UI or CLI:**
   - **Git Integration:** Push the repository to GitHub/GitLab/Bitbucket and import it in Netlify. Netlify automatically detects `netlify.toml`.
   - **Drag-and-Drop / CLI:** Run `npm run build` locally and drag the `dist/` folder into Netlify Drop, or run `npx netlify-cli deploy --prod --dir=dist`.

---

## 5. Known Technical Limitations (Transparent Disclosure)

1. **Client-Side Office Conversions (`PDF <-> Word / Excel / PowerPoint`):**
   - Because all processing runs 100% locally in the browser without paid commercial cloud servers, `PDF to Word` reconstructs paragraphs and headings from PDF text streams, and `PDF to Excel` clusters text coordinates `(X, Y)` into spreadsheet rows and columns. Highly complex magazine layouts, custom non-standard fonts, or scanned PDFs without an OCR text layer may not preserve exact desktop-publishing formatting.
   - Similarly, `Word/Excel/PowerPoint to PDF` extracts document text, tables, and slide text locally rather than invoking a server-side Microsoft Office rendering engine.
2. **Watermark Removal:**
   - Authorized watermark removal can strip separate PDF watermark annotations, stamp objects, or appended overlay streams. If a third-party tool permanently flattened or rasterized a watermark into the base page image/content stream, it cannot be cleanly separated without redaction.
3. **Electronic vs. Hardware PKI Digital Signatures:**
   - The Sign PDF module creates visual electronic signatures embedded into the PDF page. It does not issue hardware-token X.509 cryptographic certificates from a third-party Certificate Authority.
4. **OCR Language Model Fetching:**
   - `Tesseract.js` downloads compressed `.traineddata` language models on demand when a language is first used and caches them in browser storage.
5. **Mobile Gallery Saving:**
   - Mobile browsers sandbox direct filesystem writes for security. Mahal Scan uses standard browser downloads and the native `navigator.share` sheet on Android and iOS so users can save directly to Files or Photos with explicit permission.


---

## 6. Android Mobile Application (Capacitor)

Mahal Scan is packaged as a native Android application (`com.mahal.scan`) using **Capacitor 6** while keeping the Netlify web deployment 100% independent and intact.

### Installed Capacitor Packages
- `@capacitor/core`, `@capacitor/cli`, `@capacitor/android`
- `@capacitor/camera` (high-clarity native sensor capture & OS camera permissions)
- `@capacitor/filesystem` (local saving to `Documents/MahalScan/` with overwrite protection)
- `@capacitor/share` (native Android Share Sheet integration)
- `@capacitor/app` (intelligent Android hardware back-button handling)
- `@capacitor/splash-screen` & `@capacitor/status-bar` (branded deep-navy shell & splash screen)

### Rebuilding the Android Debug APK
```powershell
powershell -ExecutionPolicy Bypass -File scripts/build_android_apk.ps1
```
Output APK location:
- `android/app/build/outputs/apk/debug/app-debug.apk`
- Root convenience copy: `Mahal-Scan-debug.apk`

### Signed Release APK / Play Store AAB Configuration
Set these environment variables securely (never commit keystores or secrets) before running `.\gradlew.bat assembleRelease` or `.\gradlew.bat bundleRelease` inside `android/`:
- `MAHAL_KEYSTORE_PATH`
- `MAHAL_KEYSTORE_PASSWORD`
- `MAHAL_KEY_ALIAS`
- `MAHAL_KEY_PASSWORD`

---

## 7. Future iOS Build Readiness

All native capabilities are isolated cleanly inside `src/services/nativeBridge.ts` using cross-platform Capacitor APIs (`@capacitor/camera`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/app`, `@capacitor/splash-screen`, `@capacitor/status-bar`), and `capacitor.config.ts` already includes the `ios` configuration (`iosScheme: 'capacitor'`, `contentInset: 'automatic'`).

To compile for iOS on macOS with Xcode:
1. Install `@capacitor/ios@6` and run `npx cap add ios` + `npx cap sync ios`.
2. Add `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, and `NSPhotoLibraryAddUsageDescription` to `ios/App/App/Info.plist`.
3. Open `ios/App/App.xcworkspace` in Xcode, configure your Apple Developer signing team, and build/archive.
