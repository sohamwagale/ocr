export interface BBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Baseline {
  slope: number;
  intercept: number;
}

export interface OcrWord {
  text: string;
  bbox: BBox;
  confidence: number;
}

export interface OcrLine {
  bbox: BBox;
  baseline: Baseline;
  textangle: number;
  words: OcrWord[];
  direction: 'ltr' | 'rtl';
  injectWordBreaks: boolean;
}

export interface OcrPageData {
  width: number;
  height: number;
  dpi: number;
  lines: OcrLine[];
}

export interface WordTransform {
  x: number;
  y: number;
  fontSize: number;
}

export interface PageOcrResult {
  pageNumber: number;
  text: string;
  confidence: number;
  wordCount: number;
  hocr: string;
  words: OcrWord[];
  width: number;
  height: number;
}

export type OcrEngineType = 'tesseract' | 'paddleocr';

export type PaddleModelVariant = 'PP-OCRv5_mobile' | 'PP-OCRv6_small' | 'PP-OCRv6_tiny';
export type PaddleBackend = 'auto' | 'wasm' | 'webgpu';

export interface PaddleModelOption {
  id: PaddleModelVariant;
  label: string;
  description: string;
  detModel: string;
  recModel: string;
}

export const PADDLE_MODELS: PaddleModelOption[] = [
  {
    id: 'PP-OCRv5_mobile',
    label: 'PP-OCRv5 Mobile',
    description: 'Balanced speed & accuracy (default)',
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

export interface OcrOptions {
  engine: OcrEngineType;
  languages: string[];
  paddleModel: PaddleModelVariant;
  paddleBackend: PaddleBackend;
  resolution: number; // PDF.js scale factor (e.g., 1.5, 2.0, 3.0)
  binarize: boolean;
  whitelist: string;
  pageRange?: number[]; // 1-indexed pages to process (default: all)
  onProgress?: (event: OcrProgressEvent) => void;
  signal?: AbortSignal;
}

export interface OcrProgressEvent {
  status: string;
  progress: number; // 0..1 overall
  currentPage?: number;
  totalPages?: number;
  pageResult?: PageOcrResult;
}

export interface OcrRunResult {
  pdfBytes: Uint8Array;
  pages: PageOcrResult[];
  fullText: string;
  warnings: OcrWarning[];
}

export interface OcrWarning {
  page: number;
  message: string;
}

export const WHITELIST_PRESETS: Record<string, { label: string; value: string }> = {
  none: { label: 'All characters (default)', value: '' },
  alphanumeric: {
    label: 'Alphanumeric & punctuation',
    value: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?-\'"',
  },
  'numbers-currency': {
    label: 'Numbers & currency',
    value: '0123456789$€£¥.,- ',
  },
  'letters-only': {
    label: 'Letters only',
    value: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz ',
  },
  'numbers-only': {
    label: 'Numbers only',
    value: '0123456789',
  },
  invoice: {
    label: 'Invoice / Receipt',
    value: '0123456789$.,/-#: ',
  },
  forms: {
    label: 'Forms & IDs',
    value: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,()-_/@#:',
  },
};
