import { PaddleOCR } from '@paddleocr/paddleocr-js';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import {
  PADDLE_MODELS,
  type OcrOptions,
  type OcrRunResult,
  type OcrWarning,
  type OcrWord,
  type PageOcrResult,
} from '../types/ocr';
import { loadPdfFromBytes, renderPageToCanvas } from './pdf-engine';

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

function sanitizeForWinAnsi(text: string): string {
  return text
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function polyToBBox(poly: Array<[number, number]>) {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return {
    x0: Math.min(...xs),
    y0: Math.min(...ys),
    x1: Math.max(...xs),
    y1: Math.max(...ys),
  };
}

function fitFontSize(
  text: string,
  targetWidth: number,
  boxHeight: number,
  widthFn: (txt: string, size: number) => number
): number {
  let fontSize = Math.max(boxHeight, 1);
  for (let i = 0; i < 8; i++) {
    const w = widthFn(text, fontSize);
    if (w <= 0) break;
    const next = fontSize * (targetWidth / w);
    if (Math.abs(next - fontSize) / fontSize < 0.01) {
      fontSize = next;
      break;
    }
    fontSize = next;
  }
  return Math.max(1, Math.min(fontSize, boxHeight * 2.2));
}

export async function runPaddlePdfOcr(
  sourceBytes: Uint8Array,
  options: OcrOptions
): Promise<OcrRunResult> {
  const { paddleModel, paddleBackend, resolution, binarize, pageRange, onProgress, signal } =
    options;
  const emit = onProgress ?? (() => {});
  const modelMeta = PADDLE_MODELS.find((m) => m.id === paddleModel) ?? PADDLE_MODELS[0];

  const warnings: OcrWarning[] = [];
  const pageResults: PageOcrResult[] = [];
  let fullText = '';

  emit({
    status: `Initializing PaddleOCR (${modelMeta.label}, backend: ${paddleBackend})...`,
    progress: 0.02,
  });

  const ocr = await PaddleOCR.create({
    textDetectionModelName: modelMeta.detModel,
    textRecognitionModelName: modelMeta.recModel,
    ortOptions: {
      backend: paddleBackend,
    },
  });

  try {
    if (signal?.aborted) {
      throw new DOMException('OCR cancelled', 'AbortError');
    }

    const initSummary = ocr.getInitializationSummary();
    if (initSummary) {
      emit({
        status: `PaddleOCR ready (det: ${initSummary.detProvider}, rec: ${initSummary.recProvider}, ${Math.round(initSummary.elapsedMs)}ms)`,
        progress: 0.1,
      });
    }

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
        status: `Scanning page ${i} of ${totalPages} with ${modelMeta.label}...`,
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

        const [result] = await ocr.predict(canvas);
        const items = result?.items ?? [];

        const words: OcrWord[] = [];
        const lines: string[] = [];
        let confSum = 0;

        const pdfWidth = copiedPage.getWidth();
        const pdfHeight = copiedPage.getHeight();
        const scaleX = width > 0 ? pdfWidth / width : 1;
        const scaleY = height > 0 ? pdfHeight / height : 1;
        let dropped = 0;

        for (const item of items) {
          const text = item.text.trim();
          if (!text) continue;
          const confidence = Math.round((item.score ?? 0) * 100);
          confSum += confidence;
          lines.push(text);

          const bbox = polyToBBox(item.poly);
          words.push({
            text,
            bbox,
            confidence,
          });

          const safeText = sanitizeForWinAnsi(text);
          if (!safeText.trim()) continue;

          const x0 = bbox.x0 * scaleX;
          const x1 = bbox.x1 * scaleX;
          const y0 = bbox.y0 * scaleY;
          const y1 = bbox.y1 * scaleY;
          const boxWidth = Math.max(x1 - x0, 1);
          const boxHeight = Math.max(y1 - y0, 1);

          const fontSize = fitFontSize(safeText, boxWidth, boxHeight, (txt, size) => {
            try {
              return font.widthOfTextAtSize(txt, size);
            } catch {
              return 0;
            }
          });

          // Estimate line angle from the top edge of the quad when available
          let angleDeg = 0;
          if (item.poly.length >= 2) {
            const dx = (item.poly[1][0] - item.poly[0][0]) * scaleX;
            const dy = (item.poly[1][1] - item.poly[0][1]) * scaleY;
            const rawAngle = Math.atan2(-dy, dx) * (180 / Math.PI);
            if (Math.abs(rawAngle) > 0.5 && Math.abs(rawAngle) < 45) {
              angleDeg = rawAngle;
            }
          }

          try {
            copiedPage.drawText(safeText, {
              x: x0,
              y: pdfHeight - y1,
              font,
              size: fontSize,
              color: rgb(0, 0, 0),
              opacity: 0,
              rotate: degrees(angleDeg),
            });
          } catch {
            dropped++;
          }
        }

        if (dropped > 0) {
          warnings.push({
            page: i,
            message: `${dropped} text line(s) skipped due to unsupported glyph encoding.`,
          });
        }

        const avgConfidence = words.length > 0 ? Math.round(confSum / words.length) : 0;
        const pageText = lines.join('\n');

        const pageResult: PageOcrResult = {
          pageNumber: i,
          text: pageText,
          confidence: avgConfidence,
          wordCount: words.length,
          hocr: '',
          words,
          width,
          height,
        };

        pageResults.push(pageResult);
        fullText += `--- Page ${i} ---\n${pageText}\n\n`;

        const ms = result?.metrics?.totalMs ? `, ${Math.round(result.metrics.totalMs)}ms` : '';
        emit({
          status: `Completed page ${i} (${words.length} lines, ${avgConfidence}% conf.${ms})`,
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
    await ocr.dispose();
  }
}
