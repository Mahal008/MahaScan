import { ToolDefinition, ToolCategory } from '../types';

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  'scan-create': 'Scan & Create PDF',
  'convert-from-pdf': 'Convert from PDF',
  'convert-to-pdf': 'Convert to PDF',
  'edit-annotate': 'Edit & Annotate PDF',
  'organize': 'Organize & Manage PDF',
  'optimize-security': 'Compress, Protect & Sign',
  'ocr-advanced': 'OCR & Advanced Document Tools',
};

export const TOOLS_CATALOG: ToolDefinition[] = [
  // Scan & Create
  {
    id: 'scan-document',
    name: 'Document Scanner',
    shortName: 'Scan Document',
    description: 'Capture physical documents with camera or upload, detect borders, apply 12 enhancement filters, perspective crop, and export multi-page PDFs or images.',
    category: 'scan-create',
    categoryLabel: CATEGORY_LABELS['scan-create'],
    route: '/scan',
    iconName: 'Camera',
    popular: true,
    badge: 'Core',
  },
  {
    id: 'create-pdf',
    name: 'Create PDF Workspace',
    shortName: 'Create PDF',
    description: 'Build custom PDFs from multiple images (JPG, PNG), scanned pages, plain text, or Office documents with page layout, margin, and quality controls.',
    category: 'scan-create',
    categoryLabel: CATEGORY_LABELS['scan-create'],
    route: '/create-pdf',
    iconName: 'FilePlus',
    popular: true,
  },
  {
    id: 'batch-process',
    name: 'Batch Image & Document Processor',
    shortName: 'Batch Process',
    description: 'Process multiple images or PDFs simultaneously—convert, apply scan filters, or bundle into archives.',
    category: 'scan-create',
    categoryLabel: CATEGORY_LABELS['scan-create'],
    route: '/tools?tool=batch',
    iconName: 'Layers',
  },

  // Convert from PDF
  {
    id: 'pdf-to-jpg',
    name: 'PDF to JPG',
    shortName: 'PDF to JPG',
    description: 'Render PDF pages into high-resolution JPG images. Choose specific pages, DPI quality, and download individually or as a ZIP archive.',
    category: 'convert-from-pdf',
    categoryLabel: CATEGORY_LABELS['convert-from-pdf'],
    route: '/convert?mode=pdf-to-jpg',
    iconName: 'Image',
    popular: true,
  },
  {
    id: 'pdf-to-png',
    name: 'PDF to PNG',
    shortName: 'PDF to PNG',
    description: 'Convert PDF pages into lossless PNG images with selectable resolution and batch ZIP export.',
    category: 'convert-from-pdf',
    categoryLabel: CATEGORY_LABELS['convert-from-pdf'],
    route: '/convert?mode=pdf-to-png',
    iconName: 'FileImage',
  },
  {
    id: 'pdf-to-word',
    name: 'PDF to Word (.docx)',
    shortName: 'PDF to Word',
    description: 'Extract text, headings, and paragraphs from PDF files into an editable Microsoft Word (.docx) document.',
    category: 'convert-from-pdf',
    categoryLabel: CATEGORY_LABELS['convert-from-pdf'],
    route: '/convert?mode=pdf-to-word',
    iconName: 'FileText',
    popular: true,
  },
  {
    id: 'pdf-to-excel',
    name: 'PDF to Excel (.xlsx)',
    shortName: 'PDF to Excel',
    description: 'Detect tabular rows and column coordinates in PDF pages and export structured spreadsheets (.xlsx).',
    category: 'convert-from-pdf',
    categoryLabel: CATEGORY_LABELS['convert-from-pdf'],
    route: '/convert?mode=pdf-to-excel',
    iconName: 'Table',
  },
  {
    id: 'pdf-to-ppt',
    name: 'PDF to PowerPoint (.pptx)',
    shortName: 'PDF to PowerPoint',
    description: 'Convert PDF pages into presentation slides (.pptx) with high-resolution slide visuals and extracted text.',
    category: 'convert-from-pdf',
    categoryLabel: CATEGORY_LABELS['convert-from-pdf'],
    route: '/convert?mode=pdf-to-ppt',
    iconName: 'Presentation',
  },
  {
    id: 'pdf-to-text',
    name: 'PDF to Text (.txt)',
    shortName: 'PDF to Text',
    description: 'Extract clean, readable plain text from all or selected pages of a PDF document immediately.',
    category: 'convert-from-pdf',
    categoryLabel: CATEGORY_LABELS['convert-from-pdf'],
    route: '/convert?mode=pdf-to-text',
    iconName: 'AlignLeft',
  },

  // Convert to PDF
  {
    id: 'jpg-to-pdf',
    name: 'JPG to PDF',
    shortName: 'JPG to PDF',
    description: 'Combine one or multiple JPG photographs into a formatted, print-ready PDF document.',
    category: 'convert-to-pdf',
    categoryLabel: CATEGORY_LABELS['convert-to-pdf'],
    route: '/convert?mode=jpg-to-pdf',
    iconName: 'FileOutput',
    popular: true,
  },
  {
    id: 'png-to-pdf',
    name: 'PNG to PDF',
    shortName: 'PNG to PDF',
    description: 'Convert PNG graphics and screenshots into a single or multi-page PDF file.',
    category: 'convert-to-pdf',
    categoryLabel: CATEGORY_LABELS['convert-to-pdf'],
    route: '/convert?mode=png-to-pdf',
    iconName: 'FileUp',
  },
  {
    id: 'word-to-pdf',
    name: 'Word to PDF',
    shortName: 'Word to PDF',
    description: 'Convert Microsoft Word (.docx) documents into clean, paginated PDF files directly in your browser.',
    category: 'convert-to-pdf',
    categoryLabel: CATEGORY_LABELS['convert-to-pdf'],
    route: '/convert?mode=word-to-pdf',
    iconName: 'FileCheck',
    popular: true,
  },
  {
    id: 'excel-to-pdf',
    name: 'Excel to PDF',
    shortName: 'Excel to PDF',
    description: 'Convert Excel spreadsheets (.xlsx, .xls, .csv) into formatted tabular PDF documents.',
    category: 'convert-to-pdf',
    categoryLabel: CATEGORY_LABELS['convert-to-pdf'],
    route: '/convert?mode=excel-to-pdf',
    iconName: 'Sheet',
  },
  {
    id: 'ppt-to-pdf',
    name: 'PowerPoint to PDF',
    shortName: 'PowerPoint to PDF',
    description: 'Extract slide content and visuals from PowerPoint (.pptx) decks and generate a landscape PDF handout.',
    category: 'convert-to-pdf',
    categoryLabel: CATEGORY_LABELS['convert-to-pdf'],
    route: '/convert?mode=ppt-to-pdf',
    iconName: 'MonitorPlay',
  },

  // Edit & Annotate
  {
    id: 'edit-pdf',
    name: 'Edit & Annotate PDF',
    shortName: 'Edit PDF',
    description: 'Add text, images, highlights, underlines, strikethroughs, freehand ink, shapes, arrows, comments, and signatures to PDF pages.',
    category: 'edit-annotate',
    categoryLabel: CATEGORY_LABELS['edit-annotate'],
    route: '/edit-pdf',
    iconName: 'Edit3',
    popular: true,
  },
  {
    id: 'watermark-pdf',
    name: 'Watermark Management',
    shortName: 'Watermark PDF',
    description: 'Add customizable text or logo watermarks with opacity, rotation, and positioning, or remove authorized editable watermarks.',
    category: 'edit-annotate',
    categoryLabel: CATEGORY_LABELS['edit-annotate'],
    route: '/edit-pdf?tab=watermark',
    iconName: 'Stamp',
  },
  {
    id: 'page-numbers',
    name: 'Add Page Numbers',
    shortName: 'Page Numbers',
    description: 'Insert formatted page numbering (e.g., Page 1 of 10) at any header or footer position across your PDF.',
    category: 'edit-annotate',
    categoryLabel: CATEGORY_LABELS['edit-annotate'],
    route: '/tools?tool=page-numbers',
    iconName: 'Hash',
  },
  {
    id: 'header-footer',
    name: 'Add Headers & Footers',
    shortName: 'Headers & Footers',
    description: 'Apply custom document titles, dates, and reference footers across all or selected pages.',
    category: 'edit-annotate',
    categoryLabel: CATEGORY_LABELS['edit-annotate'],
    route: '/tools?tool=header-footer',
    iconName: 'LayoutTemplate',
  },

  // Organize PDF
  {
    id: 'merge-pdf',
    name: 'Merge PDF Files',
    shortName: 'Merge PDF',
    description: 'Combine multiple PDF documents into a single unified file in any order you choose.',
    category: 'organize',
    categoryLabel: CATEGORY_LABELS['organize'],
    route: '/organize-pdf?mode=merge',
    iconName: 'GitMerge',
    popular: true,
  },
  {
    id: 'split-pdf',
    name: 'Split & Extract PDF',
    shortName: 'Split PDF',
    description: 'Split a PDF by custom page ranges, extract selected pages, or burst every page into separate PDF files.',
    category: 'organize',
    categoryLabel: CATEGORY_LABELS['organize'],
    route: '/organize-pdf?mode=split',
    iconName: 'Scissors',
    popular: true,
  },
  {
    id: 'organize-pages',
    name: 'Rearrange, Rotate & Delete Pages',
    shortName: 'Organize Pages',
    description: 'Visual thumbnail workspace to drag-and-drop reorder, rotate, duplicate, insert, crop, reverse, or delete PDF pages.',
    category: 'organize',
    categoryLabel: CATEGORY_LABELS['organize'],
    route: '/organize-pdf?mode=organize',
    iconName: 'Grid',
  },

  // Compress, Protect & Sign
  {
    id: 'compress-pdf',
    name: 'Compress PDF',
    shortName: 'Compress PDF',
    description: 'Reduce PDF file size with Low, Medium, or High compression levels while preserving readability and comparing actual byte savings.',
    category: 'optimize-security',
    categoryLabel: CATEGORY_LABELS['optimize-security'],
    route: '/compress-pdf',
    iconName: 'Minimize2',
    popular: true,
  },
  {
    id: 'protect-pdf',
    name: 'Protect & Encrypt PDF',
    shortName: 'Protect PDF',
    description: 'Encrypt your PDF with user and owner passwords and configure printing and copying permissions.',
    category: 'optimize-security',
    categoryLabel: CATEGORY_LABELS['optimize-security'],
    route: '/protect-sign?tab=protect',
    iconName: 'Lock',
    popular: true,
  },
  {
    id: 'unlock-pdf',
    name: 'Unlock Password PDF',
    shortName: 'Unlock PDF',
    description: 'Remove password protection from a PDF document when you provide the authorized password.',
    category: 'optimize-security',
    categoryLabel: CATEGORY_LABELS['optimize-security'],
    route: '/protect-sign?tab=unlock',
    iconName: 'Unlock',
  },
  {
    id: 'sign-pdf',
    name: 'Sign PDF Electronically',
    shortName: 'Sign PDF',
    description: 'Draw, type, or upload your electronic signature and place it accurately on any page of your PDF.',
    category: 'optimize-security',
    categoryLabel: CATEGORY_LABELS['optimize-security'],
    route: '/protect-sign?tab=sign',
    iconName: 'PenTool',
    popular: true,
  },
  {
    id: 'redact-pdf',
    name: 'Redact Sensitive Content',
    shortName: 'Redact PDF',
    description: 'Permanently black out and flatten confidential text or areas so they cannot be recovered from the output PDF.',
    category: 'optimize-security',
    categoryLabel: CATEGORY_LABELS['optimize-security'],
    route: '/protect-sign?tab=redact',
    iconName: 'EyeOff',
  },

  // OCR & Advanced Tools
  {
    id: 'ocr-extract',
    name: 'OCR Text Recognition',
    shortName: 'OCR Scanner',
    description: 'Extract editable text from scanned images or PDFs using multi-language OCR and export TXT or searchable PDFs.',
    category: 'ocr-advanced',
    categoryLabel: CATEGORY_LABELS['ocr-advanced'],
    route: '/ocr',
    iconName: 'ScanText',
    popular: true,
    badge: 'OCR',
  },
  {
    id: 'view-pdf',
    name: 'PDF Reader & Print Studio',
    shortName: 'View & Print PDF',
    description: 'View multi-page PDFs with zoom, page navigation, text inspection, and direct browser printing.',
    category: 'ocr-advanced',
    categoryLabel: CATEGORY_LABELS['ocr-advanced'],
    route: '/tools?tool=viewer',
    iconName: 'BookOpen',
  },
  {
    id: 'compare-pdf',
    name: 'Compare Two PDFs',
    shortName: 'Compare PDFs',
    description: 'Side-by-side visual difference map and line-by-line text comparison between two versions of a PDF.',
    category: 'ocr-advanced',
    categoryLabel: CATEGORY_LABELS['ocr-advanced'],
    route: '/tools?tool=compare',
    iconName: 'Columns',
  },
  {
    id: 'extract-images',
    name: 'Extract Images from PDF',
    shortName: 'Extract Images',
    description: 'Scan PDF pages to extract embedded raster graphics and high-resolution page visuals as PNG/JPG or ZIP.',
    category: 'ocr-advanced',
    categoryLabel: CATEGORY_LABELS['ocr-advanced'],
    route: '/tools?tool=extract-images',
    iconName: 'Images',
  },
  {
    id: 'metadata-bookmarks',
    name: 'PDF Metadata & Bookmarks',
    shortName: 'Metadata & Bookmarks',
    description: 'Inspect and edit PDF Title, Author, Subject, Keywords, and add navigable document bookmarks/outlines.',
    category: 'ocr-advanced',
    categoryLabel: CATEGORY_LABELS['ocr-advanced'],
    route: '/tools?tool=metadata',
    iconName: 'FileCode',
  },
];

const RECENT_TOOLS_KEY = 'mahal_scan_recent_tools_v1';

export function recordRecentTool(toolId: string): void {
  try {
    const raw = localStorage.getItem(RECENT_TOOLS_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((id) => id !== toolId);
    filtered.unshift(toolId);
    localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(filtered.slice(0, 6)));
  } catch {
    // ignore storage errors
  }
}

export function getRecentTools(): ToolDefinition[] {
  try {
    const raw = localStorage.getItem(RECENT_TOOLS_KEY);
    if (!raw) return [];
    const ids: string[] = JSON.parse(raw);
    return ids
      .map((id) => TOOLS_CATALOG.find((t) => t.id === id))
      .filter((t): t is ToolDefinition => Boolean(t));
  } catch {
    return [];
  }
}
