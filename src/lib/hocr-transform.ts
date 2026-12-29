import type { Baseline, BBox, OcrLine, OcrPageData, OcrWord, WordTransform } from '../types/ocr';

const BBOX_PATTERN = /bbox\s+(\d+\.?\d*)\s+(\d+\.?\d*)\s+(\d+\.?\d*)\s+(\d+\.?\d*)/;
const BASELINE_PATTERN = /baseline\s+([-+]?\d*\.?\d*)\s+([-+]?\d*\.?\d*)/;
const TEXTANGLE_PATTERN = /textangle\s+([-+]?\d*\.?\d*)/;

export function parseBBox(title: string): BBox | null {
  const match = title.match(BBOX_PATTERN);
  if (!match) return null;
  return {
    x0: parseFloat(match[1]),
    y0: parseFloat(match[2]),
    x1: parseFloat(match[3]),
    y1: parseFloat(match[4]),
  };
}

export function parseBaseline(title: string): Baseline {
  const match = title.match(BASELINE_PATTERN);
  if (!match) return { slope: 0, intercept: 0 };
  return {
    slope: parseFloat(match[1]) || 0,
    intercept: parseFloat(match[2]) || 0,
  };
}

export function parseTextangle(title: string): number {
  const match = title.match(TEXTANGLE_PATTERN);
  if (!match) return 0;
  return parseFloat(match[1]) || 0;
}

function getTextDirection(element: Element): 'ltr' | 'rtl' {
  return element.getAttribute('dir') === 'rtl' ? 'rtl' : 'ltr';
}

function shouldInjectWordBreaks(element: Element): boolean {
  const lang = element.getAttribute('lang') || '';
  const cjkLangs = ['chi_sim', 'chi_tra', 'jpn', 'kor', 'zh', 'ja', 'ko'];
  return !cjkLangs.includes(lang);
}

function parseWordsFromElements(wordElements: Element[]): OcrWord[] {
  const words: OcrWord[] = [];
  for (const wordEl of wordElements) {
    const title = wordEl.getAttribute('title') || '';
    const text = (wordEl.textContent || '').normalize('NFKC').trim();
    if (!text) continue;
    const bbox = parseBBox(title);
    if (!bbox) continue;
    const confMatch = title.match(/x_wconf\s+(\d+)/);
    const confidence = confMatch ? parseInt(confMatch[1], 10) : 0;
    words.push({ text, bbox, confidence });
  }
  return words;
}

function parseHocrLine(lineElement: Element): OcrLine | null {
  const title = lineElement.getAttribute('title') || '';
  const bbox = parseBBox(title);
  if (!bbox) return null;

  const parent = lineElement.closest('.ocr_par') || lineElement.parentElement;
  const wordElements = Array.from(lineElement.querySelectorAll('.ocrx_word'));
  const words = parseWordsFromElements(wordElements);

  return {
    bbox,
    baseline: parseBaseline(title),
    textangle: parseTextangle(title),
    words,
    direction: parent ? getTextDirection(parent) : 'ltr',
    injectWordBreaks: parent ? shouldInjectWordBreaks(parent) : true,
  };
}

export function parseHocrDocument(hocrText: string): OcrPageData {
  const parser = new DOMParser();
  const doc = parser.parseFromString(hocrText, 'text/html');

  let width = 0;
  let height = 0;
  const pageDiv = doc.querySelector('.ocr_page');
  if (pageDiv) {
    const bbox = parseBBox(pageDiv.getAttribute('title') || '');
    if (bbox) {
      width = bbox.x1 - bbox.x0;
      height = bbox.y1 - bbox.y0;
    }
  }

  const lines: OcrLine[] = [];
  const lineElements = doc.querySelectorAll('.ocr_line, .ocr_textfloat, .ocr_header, .ocr_caption');

  if (lineElements.length > 0) {
    lineElements.forEach((lineEl) => {
      const line = parseHocrLine(lineEl);
      if (line && line.words.length > 0) {
        lines.push(line);
      }
    });
  } else {
    const words = parseWordsFromElements(Array.from(doc.querySelectorAll('.ocrx_word')));
    if (words.length > 0) {
      lines.push({
        bbox: {
          x0: Math.min(...words.map((w) => w.bbox.x0)),
          y0: Math.min(...words.map((w) => w.bbox.y0)),
          x1: Math.max(...words.map((w) => w.bbox.x1)),
          y1: Math.max(...words.map((w) => w.bbox.y1)),
        },
        baseline: { slope: 0, intercept: 0 },
        textangle: 0,
        words,
        direction: 'ltr',
        injectWordBreaks: true,
      });
    }
  }

  return { width, height, dpi: 72, lines };
}

function scaleBBox(bbox: BBox, sx: number, sy: number): BBox {
  return {
    x0: bbox.x0 * sx,
    y0: bbox.y0 * sy,
    x1: bbox.x1 * sx,
    y1: bbox.y1 * sy,
  };
}

export function scaleOcrPageToPdfPoints(
  ocrPage: OcrPageData,
  pdfWidth: number,
  pdfHeight: number
): void {
  if (ocrPage.width <= 0 || ocrPage.height <= 0) return;
  const scaleX = pdfWidth / ocrPage.width;
  const scaleY = pdfHeight / ocrPage.height;
  if (scaleX === 1 && scaleY === 1) return;

  for (const line of ocrPage.lines) {
    line.bbox = scaleBBox(line.bbox, scaleX, scaleY);
    line.baseline = {
      slope: line.baseline.slope,
      intercept: line.baseline.intercept * scaleY,
    };
    for (const word of line.words) {
      word.bbox = scaleBBox(word.bbox, scaleX, scaleY);
    }
  }
  ocrPage.width = pdfWidth;
  ocrPage.height = pdfHeight;
}

export function calculateWordTransform(
  word: OcrWord,
  line: OcrLine,
  pageHeight: number,
  fontWidthFn: (text: string, fontSize: number) => number
): WordTransform {
  const wordWidth = Math.max(word.bbox.x1 - word.bbox.x0, 1);
  const wordHeight = Math.max(word.bbox.y1 - word.bbox.y0, 1);

  let fontSize = wordHeight;
  for (let i = 0; i < 10; i++) {
    const currentWidth = fontWidthFn(word.text, fontSize);
    if (currentWidth <= 0) break;
    const newFontSize = fontSize * (wordWidth / currentWidth);
    if (Math.abs(newFontSize - fontSize) / fontSize < 0.01) {
      fontSize = newFontSize;
      break;
    }
    fontSize = newFontSize;
  }

  // Clamp font size to reasonable range relative to box height
  fontSize = Math.max(1, Math.min(fontSize, wordHeight * 2.2));

  const x = word.bbox.x0;
  const baselineOffset = line.baseline.intercept || 0;
  const y = pageHeight - (word.bbox.y1 + baselineOffset);

  return { x, y, fontSize };
}
