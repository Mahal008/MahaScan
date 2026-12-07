export type ToolCategory =
  | 'scan-create'
  | 'convert-from-pdf'
  | 'convert-to-pdf'
  | 'edit-annotate'
  | 'organize'
  | 'optimize-security'
  | 'ocr-advanced';

export interface ToolDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
  category: ToolCategory;
  categoryLabel: string;
  route: string;
  iconName: string;
  popular?: boolean;
  badge?: string;
}

export type ScanFilterType =
  | 'original'
  | 'original-color'
  | 'auto-enhance'
  | 'magic-color'
  | 'bw'
  | 'grayscale'
  | 'high-contrast'
  | 'lighten'
  | 'darken'
  | 'sharpen'
  | 'remove-shadows'
  | 'background-cleanup';

export interface ImageAdjustments {
  brightness: number; // -100 to 100
  contrast: number;   // -100 to 100
  saturation: number; // -100 to 100
  sharpness: number;  // 0 to 100
}

export interface Point2D {
  x: number; // Normalized 0..1
  y: number; // Normalized 0..1
}

export interface CornerQuad {
  topLeft: Point2D;
  topRight: Point2D;
  bottomRight: Point2D;
  bottomLeft: Point2D;
}

export interface ScannedPage {
  id: string;
  name: string;
  originalDataUrl: string;
  croppedDataUrl: string;
  processedDataUrl: string;
  width: number;
  height: number;
  filter: ScanFilterType;
  adjustments: ImageAdjustments;
  rotation: number;     // 0, 90, 180, 270
  fineRotation: number; // -15 to 15 degrees
  corners: CornerQuad;
  isCropped: boolean;
  createdAt: number;
}

export type PaperSize = 'A4' | 'A5' | 'Letter' | 'Legal' | 'Fit';
export type PageOrientation = 'portrait' | 'landscape' | 'auto';
export type PageMargin = 'none' | 'small' | 'normal' | 'large';
export type ImageQualityPreset = 'low' | 'medium' | 'high' | 'maximum';

export interface PdfExportSettings {
  paperSize: PaperSize;
  orientation: PageOrientation;
  margin: PageMargin;
  quality: ImageQualityPreset;
  fitMode: 'contain' | 'cover' | 'stretch';
  fileName: string;
}

export type AnnotationType =
  | 'text'
  | 'highlight'
  | 'underline'
  | 'strikethrough'
  | 'draw'
  | 'rectangle'
  | 'circle'
  | 'arrow'
  | 'comment'
  | 'image'
  | 'signature';

export interface AnnotationItem {
  id: string;
  pageIndex: number;
  type: AnnotationType;
  x: number;      // Normalized 0..1 of page width
  y: number;      // Normalized 0..1 of page height
  width: number;  // Normalized 0..1
  height: number; // Normalized 0..1
  color: string;
  opacity: number;
  strokeWidth?: number;
  text?: string;
  fontSize?: number;
  points?: Point2D[]; // For freehand drawing or arrow
  imageDataUrl?: string;
  author?: string;
}

export interface WatermarkSettings {
  type: 'text' | 'image';
  text: string;
  imageDataUrl?: string;
  opacity: number; // 0.05 to 1.0
  fontSize: number;
  color: string;
  rotation: number; // -90 to 90
  position: 'center' | 'diagonal' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'tiled';
  pageSelection: 'all' | 'custom';
  customRange: string; // e.g. "1-3, 5"
  scale: number; // 0.2 to 2.0 for image watermarks
}

export interface OrganizedPageItem {
  id: string;
  sourceFileIndex: number;
  sourceFileName: string;
  originalPageIndex: number; // 0-based in source PDF
  thumbnailUrl: string;
  rotation: number; // 0, 90, 180, 270 additional rotation
  width: number;
  height: number;
  selected: boolean;
  cropMarginPercent: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
}
