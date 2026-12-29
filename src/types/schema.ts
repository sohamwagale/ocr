export type BlockType =
  | 'SectionHeader'
  | 'Text'
  | 'Table'
  | 'ListGroup'
  | 'PageHeader'
  | 'PageFooter'
  | 'Caption'
  | 'Form'
  | 'Equation'
  | 'Figure';

export interface DocumentBlock {
  id: string; // e.g. "/page/1/SectionHeader/0"
  page: number; // 1-indexed
  block_type: BlockType;
  bbox: [number, number, number, number]; // normalized 0..1 [x0, y0, x1, y1]
  polygon: [number, number][]; // normalized 0..1 4-point quad
  position: number; // reading order index on page
  text: string;
  html: string;
  confidence: number; // 0..1
}

export interface ParsedPage {
  pageNumber: number;
  width: number; // rendered px width
  height: number; // rendered px height
  rotation?: number; // extra rotation applied (0 | 90 | 180 | 270)
  blocks: DocumentBlock[];
  rawText: string;
  durationMs: number;
  warning?: string;
}

export interface ParsedDocument {
  docId: string;
  fileName: string;
  fileHash: string;
  pageCount: number;
  engine: OcrEngineId;
  model: string;
  durationMs: number;
  pages: ParsedPage[];
  createdAt: number;
}

export type OcrEngineId = 'paddle-js' | 'tesseract';

export type PaddleModelVariant = 'PP-OCRv5_mobile' | 'PP-OCRv6_small' | 'PP-OCRv6_tiny';
export type PaddleBackend = 'auto' | 'wasm' | 'webgpu';

export interface EngineConfig {
  engine: OcrEngineId;
  paddleModel: PaddleModelVariant;
  paddleBackend: PaddleBackend;
  tesseractLangs: string[];
  tesseractWhitelist: string;
  resolution: number;
  binarize: boolean;
  autoRotate: boolean;
  pageRotations?: Record<number, number>; // manual extra rotation per page (0 | 90 | 180 | 270)
  pageRange?: number[];
  skipCache: boolean;
}

export interface ProgressEvent {
  status: string;
  progress: number; // 0..1
  currentPage?: number;
  totalPages?: number;
  parsedPage?: ParsedPage;
}

export const BLOCK_COLORS: Record<
  BlockType,
  { stroke: string; fill: string; border: string; badgeText: string; label: string }
> = {
  SectionHeader: {
    stroke: '#db2777',
    fill: 'rgba(219, 39, 119, 0.14)',
    border: '#db2777',
    badgeText: '#be185d',
    label: 'SECTIONHEADER',
  },
  Text: {
    stroke: '#2563eb',
    fill: 'rgba(37, 99, 235, 0.12)',
    border: '#2563eb',
    badgeText: '#1d4ed8',
    label: 'TEXT',
  },
  Table: {
    stroke: '#d97706',
    fill: 'rgba(217, 119, 6, 0.16)',
    border: '#d97706',
    badgeText: '#b45309',
    label: 'TABLE',
  },
  ListGroup: {
    stroke: '#4f46e5',
    fill: 'rgba(79, 70, 229, 0.12)',
    border: '#4f46e5',
    badgeText: '#4338ca',
    label: 'LISTGROUP',
  },
  PageHeader: {
    stroke: '#64748b',
    fill: 'rgba(100, 116, 139, 0.12)',
    border: '#64748b',
    badgeText: '#475569',
    label: 'PAGEHEADER',
  },
  PageFooter: {
    stroke: '#64748b',
    fill: 'rgba(100, 116, 139, 0.12)',
    border: '#64748b',
    badgeText: '#475569',
    label: 'PAGEFOOTER',
  },
  Caption: {
    stroke: '#0284c7',
    fill: 'rgba(2, 132, 199, 0.14)',
    border: '#0284c7',
    badgeText: '#0369a1',
    label: 'CAPTION',
  },
  Form: {
    stroke: '#0d9488',
    fill: 'rgba(13, 148, 136, 0.14)',
    border: '#0d9488',
    badgeText: '#0f766e',
    label: 'FORM',
  },
  Equation: {
    stroke: '#7c3aed',
    fill: 'rgba(124, 58, 237, 0.14)',
    border: '#7c3aed',
    badgeText: '#6d28d9',
    label: 'EQUATION',
  },
  Figure: {
    stroke: '#9333ea',
    fill: 'rgba(147, 51, 234, 0.14)',
    border: '#9333ea',
    badgeText: '#7e22ce',
    label: 'FIGURE',
  },
};

export const PADDLE_MODELS: Array<{
  id: PaddleModelVariant;
  label: string;
  description: string;
  detModel: string;
  recModel: string;
}> = [
  {
    id: 'PP-OCRv5_mobile',
    label: 'PP-OCRv5 Mobile',
    description: 'Balanced speed & accuracy',
    detModel: 'PP-OCRv5_mobile_det',
    recModel: 'PP-OCRv5_mobile_rec',
  },
  {
    id: 'PP-OCRv6_small',
    label: 'PP-OCRv6 Small',
    description: 'Higher accuracy, slightly heavier',
    detModel: 'PP-OCRv6_small_det',
    recModel: 'PP-OCRv6_small_rec',
  },
  {
    id: 'PP-OCRv6_tiny',
    label: 'PP-OCRv6 Tiny',
    description: 'Fastest & lightest model',
    detModel: 'PP-OCRv6_tiny_det',
    recModel: 'PP-OCRv6_tiny_rec',
  },
];

export const WHITELIST_PRESETS: Record<string, { label: string; value: string }> = {
  none: { label: 'All characters (default)', value: '' },
  alphanumeric: {
    label: 'Alphanumeric & punctuation',
    value: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?-\'"',
  },
  'numbers-currency': { label: 'Numbers & currency', value: '0123456789$€£¥.,- ' },
  'letters-only': { label: 'Letters only', value: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz ' },
  'numbers-only': { label: 'Numbers only', value: '0123456789' },
  invoice: { label: 'Invoice / Receipt', value: '0123456789$.,/-#: ' },
  forms: {
    label: 'Forms & IDs',
    value: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,()-_/@#:',
  },
};
