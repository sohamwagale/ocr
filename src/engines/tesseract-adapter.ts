import Tesseract from 'tesseract.js';
import type { EngineConfig, ParsedDocument, ParsedPage, ProgressEvent } from '../types/schema';
import { classifyLinesToBlocks, type RawLineDetection } from '../lib/layout-classifier';
import { parseHocrDocument } from '../lib/hocr-transform';
import { loadPdfFromBytes, renderPageToCanvas, rotateCanvas } from '../lib/pdf-engine';

function binarizeCanvas(ctx: CanvasRenderingContext2D): void {
  const imageData = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  const d = imageData.data;
  for (let i = 0; i < d.length; i += 4) {
    const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = gray > 140 ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(imageData, 0, 0);
}

function hocrToLines(hocr: string | null | undefined): RawLineDetection[] {
  const ocrPage = hocr ? parseHocrDocument(hocr) : null;
  return (ocrPage?.lines ?? [])
    .map((line) => {
      const text = line.words.map((w) => w.text).join(' ').trim();
      const avgConf =
        line.words.length > 0
          ? line.words.reduce((s, w) => s + w.confidence, 0) / line.words.length / 100
          : 0;
      return {
        text,
        bbox: [line.bbox.x0, line.bbox.y0, line.bbox.x1, line.bbox.y1] as [
          number,
          number,
          number,
          number,
        ],
        confidence: avgConf,
      };
    })
    .filter((l) => l.text.length > 0);
}

function scoreTesseractOrientation(lines: RawLineDetection[]): { score: number; verticalRatio: number } {
  if (lines.length === 0) return { score: 0, verticalRatio: 0 };
  let verticalCount = 0;
  let score = 0;
  for (const l of lines) {
    const w = Math.max(l.bbox[2] - l.bbox[0], 1);
    const h = Math.max(l.bbox[3] - l.bbox[1], 1);
    if (h > w * 1.15) {
      verticalCount++;
    } else {
      score += l.text.length * Math.max(l.confidence, 0.1);
    }
  }
  return { score, verticalRatio: verticalCount / lines.length };
}

export async function runTesseractEngine(
  docId: string,
  fileName: string,
  fileHash: string,
  sourceBytes: Uint8Array,
  config: EngineConfig,
  onProgress: (ev: ProgressEvent) => void,
  signal?: AbortSignal
): Promise<ParsedDocument> {
  const started = performance.now();
  const langStr = config.tesseractLangs.length > 0 ? config.tesseractLangs.join('+') : 'eng';

  onProgress({ status: `Initializing Tesseract (${langStr})...`, progress: 0.03 });

  const worker = await Tesseract.createWorker(langStr, 1, {
    logger: (m) => {
      if (m.status === 'loading language traineddata' || m.status === 'initializing api') {
        onProgress({ status: `${m.status}...`, progress: 0.03 + (m.progress || 0) * 0.07 });
      }
    },
  });

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: Tesseract.PSM.AUTO,
      ...(config.tesseractWhitelist ? { tessedit_char_whitelist: config.tesseractWhitelist } : {}),
    });

    const pdf = await loadPdfFromBytes(sourceBytes);
    const totalPages = pdf.numPages;
    const pagesToRun =
      config.pageRange && config.pageRange.length > 0
        ? config.pageRange.filter((p) => p >= 1 && p <= totalPages)
        : Array.from({ length: totalPages }, (_, i) => i + 1);
    const runSet = new Set(pagesToRun);

    const parsedPages: ParsedPage[] = [];
    let doneCount = 0;

    for (let p = 1; p <= totalPages; p++) {
      if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (!runSet.has(p)) {
        parsedPages.push({
          pageNumber: p,
          width: 0,
          height: 0,
          blocks: [],
          rawText: '',
          durationMs: 0,
        });
        continue;
      }

      doneCount++;
      const pStart = performance.now();
      const baseRotation = config.pageRotations?.[p] ?? 0;

      onProgress({
        status: `Tesseract scanning page ${p} of ${totalPages}...`,
        progress: 0.1 + ((doneCount - 1) / pagesToRun.length) * 0.85,
        currentPage: p,
        totalPages,
      });

      const canvas = document.createElement('canvas');
      try {
        let { width, height } = await renderPageToCanvas(
          pdf,
          p,
          canvas,
          config.resolution,
          undefined,
          baseRotation
        );
        if (config.binarize) {
          const ctx = canvas.getContext('2d');
          if (ctx) binarizeCanvas(ctx);
        }

        const initial = await worker.recognize(canvas, {}, { text: true, hocr: true });
        let bestLines = hocrToLines(initial.data.hocr);
        let bestText = (initial.data.text ?? '').trim();
        let appliedRotation = baseRotation;

        if (config.autoRotate) {
          const initialStats = scoreTesseractOrientation(bestLines);
          if (bestLines.length < 4 || initialStats.verticalRatio >= 0.35 || initialStats.score < 30) {
            onProgress({
              status: `Page ${p} looks sideways — auto-rotating with Tesseract...`,
              progress: 0.1 + ((doneCount - 0.6) / pagesToRun.length) * 0.85,
              currentPage: p,
              totalPages,
            });

            let bestScore = initialStats.score;
            for (const delta of [90, 270]) {
              if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
              const rotCanvas = rotateCanvas(canvas, delta);
              const rotRes = await worker.recognize(rotCanvas, {}, { text: true, hocr: true });
              const rotLines = hocrToLines(rotRes.data.hocr);
              const rotStats = scoreTesseractOrientation(rotLines);
              if (rotStats.score > bestScore * 1.15) {
                bestScore = rotStats.score;
                bestLines = rotLines;
                bestText = (rotRes.data.text ?? '').trim();
                width = rotCanvas.width;
                height = rotCanvas.height;
                appliedRotation = (baseRotation + delta) % 360;
              }
              rotCanvas.width = 0;
              rotCanvas.height = 0;
            }
          }
        }

        const blocks = classifyLinesToBlocks(bestLines, p, width, height);
        const parsedPage: ParsedPage = {
          pageNumber: p,
          width,
          height,
          rotation: appliedRotation,
          blocks,
          rawText: bestText,
          durationMs: Math.round(performance.now() - pStart),
        };
        parsedPages.push(parsedPage);

        const rotNote = appliedRotation !== baseRotation ? ` • auto-rotated ${appliedRotation}°` : '';
        onProgress({
          status: `Page ${p} done — ${blocks.length} blocks${rotNote} (${parsedPage.durationMs}ms)`,
          progress: 0.1 + (doneCount / pagesToRun.length) * 0.85,
          currentPage: p,
          totalPages,
          parsedPage,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        parsedPages.push({
          pageNumber: p,
          width: 0,
          height: 0,
          blocks: [],
          rawText: '',
          durationMs: Math.round(performance.now() - pStart),
          warning: err instanceof Error ? err.message : String(err),
        });
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }

    await pdf.destroy();
    const totalMs = Math.round(performance.now() - started);
    onProgress({ status: `Completed in ${(totalMs / 1000).toFixed(1)}s`, progress: 1 });

    return {
      docId,
      fileName,
      fileHash,
      pageCount: totalPages,
      engine: 'tesseract',
      model: `Tesseract (${langStr})`,
      durationMs: totalMs,
      pages: parsedPages,
      createdAt: Date.now(),
    };
  } finally {
    await worker.terminate();
  }
}
