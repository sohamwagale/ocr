import Tesseract from 'tesseract.js';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import type { OcrOptions, OcrRunResult, OcrWarning, PageOcrResult } from '../types/ocr';
import {
  calculateWordTransform,
  parseHocrDocument,
  scaleOcrPageToPdfPoints,
} from './hocr-transform';
import { loadPdfFromBytes, renderPageToCanvas } from './pdf-engine';
import { runPaddlePdfOcr } from './paddle-ocr';

function binarizeCanvas(ctx: CanvasRenderingContext2D): void {
  const imageData = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const brightness = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const color = brightness > 140 ? 255 : 0;
    data[i] = data[i + 1] = data[i + 2] = color;
  }
  ctx.putImageData(imageData, 0, 0);
}

/**
 * Strips characters that WinAnsi (StandardFonts.Helvetica) cannot encode
 * so pdf-lib never throws when embedding the invisible text layer.
 */
function sanitizeForWinAnsi(text: string): string {
  // Replace common smart quotes/dashes and strip control chars
  return text
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

export async function runPdfOcr(
  sourceBytes: Uint8Array,
  options: OcrOptions
): Promise<OcrRunResult> {
  if (options.engine === 'paddleocr') {
    return runPaddlePdfOcr(sourceBytes, options);
  }
  const { languages, resolution, binarize, whitelist, pageRange, onProgress, signal } = options;
  const langString = languages.length > 0 ? languages.join('+') : 'eng';
  const emit = onProgress ?? (() => {});

  const warnings: OcrWarning[] = [];
  const pageResults: PageOcrResult[] = [];
  let fullText = '';

  emit({ status: `Initializing Tesseract (${langString})...`, progress: 0.02 });

  const worker = await Tesseract.createWorker(langString, 1, {
    logger: (m) => {
      if (m.status === 'loading language traineddata' || m.status === 'initializing api') {
        emit({ status: `${m.status}...`, progress: 0.02 + (m.progress || 0) * 0.08 });
      }
    },
  });

  try {
    if (signal?.aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }

    await worker.setParameters({
      tessedit_pageseg_mode: Tesseract.PSM.AUTO,
      ...(whitelist ? { tessedit_char_whitelist: whitelist } : {}),
    });

    const pdfJsDoc = await loadPdfFromBytes(sourceBytes);
    const sourcePdfDoc = await PDFDocument.load(sourceBytes.slice(), {
      ignoreEncryption: true,
    });
    const outputPdfDoc = await PDFDocument.create();
    const font = await outputPdfDoc.embedFont(StandardFonts.Helvetica);

    const totalPages = pdfJsDoc.numPages;
    const pagesToProcess =
      pageRange && pageRange.length > 0
        ? pageRange.filter((p) => p >= 1 && p <= totalPages)
        : Array.from({ length: totalPages }, (_, i) => i + 1);
    const processSet = new Set(pagesToProcess);

    let processedCount = 0;

    for (let i = 1; i <= totalPages; i++) {
      if (signal?.aborted) {
        throw new DOMException('OCR cancelled', 'AbortError');
      }

      const [copiedPage] = await outputPdfDoc.copyPages(sourcePdfDoc, [i - 1]);
      outputPdfDoc.addPage(copiedPage);

      if (!processSet.has(i)) {
        continue;
      }

      processedCount++;
      const baseProgress = 0.1 + ((processedCount - 1) / pagesToProcess.length) * 0.85;
      emit({
        status: `Scanning page ${i} of ${totalPages}...`,
        progress: baseProgress,
        currentPage: i,
        totalPages,
      });

      const canvas = document.createElement('canvas');
      try {
        const { width, height } = await renderPageToCanvas(pdfJsDoc, i, canvas, resolution);
        if (binarize) {
          const ctx = canvas.getContext('2d');
          if (ctx) binarizeCanvas(ctx);
        }

        const result = await worker.recognize(canvas, {}, { text: true, hocr: true });
        const pageText = result.data.text ?? '';
        const pageHocr = result.data.hocr ?? '';
        const confidence = Math.round(result.data.confidence ?? 0);

        const ocrPage = pageHocr ? parseHocrDocument(pageHocr) : null;
        const words = ocrPage ? ocrPage.lines.flatMap((l) => l.words) : [];

        // Keep a copy of pixel-space words for the live overlay preview
        const overlayWords = words.map((w) => ({
          ...w,
          bbox: { ...w.bbox },
        }));

        if (ocrPage) {
          const pdfWidth = copiedPage.getWidth();
          const pdfHeight = copiedPage.getHeight();
          scaleOcrPageToPdfPoints(ocrPage, pdfWidth, pdfHeight);

          let dropped = 0;
          for (const line of ocrPage.lines) {
            const lineRotation = degrees(
              -line.textangle + Math.atan(line.baseline.slope) * (180 / Math.PI)
            );
            const lineWords = line.direction === 'rtl' ? [...line.words].reverse() : line.words;

            for (const word of lineWords) {
              const safeText = sanitizeForWinAnsi(word.text);
              if (!safeText.trim()) continue;
              const transform = calculateWordTransform(word, line, pdfHeight, (txt, size) => {
                try {
                  return font.widthOfTextAtSize(txt, size);
                } catch {
                  return 0;
                }
              });

              try {
                copiedPage.drawText(safeText, {
                  x: transform.x,
                  y: transform.y,
                  font,
                  size: transform.fontSize,
                  color: rgb(0, 0, 0),
                  opacity: 0,
                  rotate: lineRotation,
                });
              } catch {
                dropped++;
              }
            }
          }

          if (dropped > 0) {
            warnings.push({
              page: i,
              message: `${dropped} word(s) skipped due to unsupported glyph encoding.`,
            });
          }
        }

        const pageResult: PageOcrResult = {
          pageNumber: i,
          text: pageText,
          confidence,
          wordCount: words.length,
          hocr: pageHocr,
          words: overlayWords,
          width,
          height,
        };

        pageResults.push(pageResult);
        fullText += `--- Page ${i} ---\n${pageText.trim()}\n\n`;

        emit({
          status: `Completed page ${i} (${words.length} words, ${confidence}% conf.)`,
          progress: 0.1 + (processedCount / pagesToProcess.length) * 0.85,
          currentPage: i,
          totalPages,
          pageResult,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        warnings.push({
          page: i,
          message: err instanceof Error ? err.message : String(err),
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    await pdfJsDoc.destroy();
    emit({ status: 'Building searchable PDF...', progress: 0.97 });
    const saved = await outputPdfDoc.save();

    emit({ status: 'Done! PDF is now searchable.', progress: 1 });
    return {
      pdfBytes: new Uint8Array(saved),
      pages: pageResults,
      fullText: fullText.trim(),
      warnings,
    };
  } finally {
    await worker.terminate();
  }
}
