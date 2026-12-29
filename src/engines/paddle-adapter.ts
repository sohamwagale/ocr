import { PaddleOCR } from '@paddleocr/paddleocr-js';
import {
  PADDLE_MODELS,
  type EngineConfig,
  type ParsedDocument,
  type ParsedPage,
  type ProgressEvent,
} from '../types/schema';
import { classifyLinesToBlocks, type RawLineDetection } from '../lib/layout-classifier';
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

function toRawLines(items: Array<{ text: string; poly: [number, number][]; score?: number }>): RawLineDetection[] {
  return items
    .filter((it) => it.text.trim().length > 0)
    .map((it) => {
      const xs = it.poly.map((pt) => pt[0]);
      const ys = it.poly.map((pt) => pt[1]);
      return {
        text: it.text.trim(),
        bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        polygon: it.poly.map((pt) => [pt[0], pt[1]]),
        confidence: it.score ?? 0,
      };
    });
}

function scoreOrientation(lines: RawLineDetection[]): { score: number; verticalRatio: number } {
  if (lines.length === 0) return { score: 0, verticalRatio: 0 };
  let verticalCount = 0;
  let horizontalWeight = 0;
  for (const l of lines) {
    const w = Math.max(l.bbox[2] - l.bbox[0], 1);
    const h = Math.max(l.bbox[3] - l.bbox[1], 1);
    if (h > w * 1.15) {
      verticalCount++;
    } else {
      horizontalWeight += l.text.length * Math.max(l.confidence, 0.1);
    }
  }
  return {
    score: horizontalWeight,
    verticalRatio: verticalCount / lines.length,
  };
}

export async function runPaddleEngine(
  docId: string,
  fileName: string,
  fileHash: string,
  sourceBytes: Uint8Array,
  config: EngineConfig,
  onProgress: (ev: ProgressEvent) => void,
  signal?: AbortSignal
): Promise<ParsedDocument> {
  const started = performance.now();
  const modelMeta = PADDLE_MODELS.find((m) => m.id === config.paddleModel) ?? PADDLE_MODELS[0];

  onProgress({
    status: `Initializing PaddleOCR (${modelMeta.label}, ${config.paddleBackend})...`,
    progress: 0.03,
  });

  const ocr = await PaddleOCR.create({
    textDetectionModelName: modelMeta.detModel,
    textRecognitionModelName: modelMeta.recModel,
    ortOptions: { backend: config.paddleBackend },
  });

  try {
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
        status: `PaddleOCR scanning page ${p} of ${totalPages}...`,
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

        const [initialResult] = await ocr.predict(canvas);
        let bestLines = toRawLines(initialResult?.items ?? []);
        let appliedRotation = baseRotation;

        // Auto-orientation: if boxes look mostly vertical/sideways, test 90° and 270° clockwise
        if (config.autoRotate && bestLines.length >= 4) {
          const initialStats = scoreOrientation(bestLines);
          if (initialStats.verticalRatio >= 0.35 || initialStats.score < 20) {
            onProgress({
              status: `Page ${p} looks sideways — auto-rotating to find upright orientation...`,
              progress: 0.1 + ((doneCount - 0.6) / pagesToRun.length) * 0.85,
              currentPage: p,
              totalPages,
            });

            let bestScore = initialStats.score;
            for (const delta of [90, 270]) {
              if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
              const rotCanvas = rotateCanvas(canvas, delta);
              const [rotResult] = await ocr.predict(rotCanvas);
              const rotLines = toRawLines(rotResult?.items ?? []);
              const rotStats = scoreOrientation(rotLines);
              if (rotStats.score > bestScore * 1.15) {
                bestScore = rotStats.score;
                bestLines = rotLines;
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
          rawText: blocks.map((b) => b.text).join('\n\n'),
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
      engine: 'paddle-js',
      model: modelMeta.label,
      durationMs: totalMs,
      pages: parsedPages,
      createdAt: Date.now(),
    };
  } finally {
    await ocr.dispose();
  }
}
