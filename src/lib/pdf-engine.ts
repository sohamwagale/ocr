import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export type PdfDocumentProxy = pdfjsLib.PDFDocumentProxy;

export async function loadPdfFromBytes(bytes: Uint8Array): Promise<PdfDocumentProxy> {
  // Pass a copy so PDF.js worker transfer doesn't detach caller's buffer.
  // Provide local WASM/CMap/font/ICC URLs so JBIG2/JPEG2000 scanned PDFs decode properly.
  const copy = bytes.slice();
  return pdfjsLib.getDocument({
    data: copy,
    wasmUrl: '/pdfjs/wasm/',
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    iccUrl: '/pdfjs/iccs/',
  }).promise;
}

export async function renderPageToCanvas(
  pdf: PdfDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale: number,
  onTask?: (task: pdfjsLib.RenderTask) => void,
  extraRotation = 0
): Promise<{ width: number; height: number }> {
  const page = await pdf.getPage(pageNumber);
  const rotation = ((page.rotate + extraRotation) % 360 + 360) % 360;
  const viewport = page.getViewport({ scale, rotation });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Could not initialize 2D canvas context');
  }

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  const task = page.render({ canvasContext: context, viewport, canvas });
  onTask?.(task);
  await task.promise;
  page.cleanup();
  return { width: canvas.width, height: canvas.height };
}

export async function renderThumbnailDataUrl(
  pdf: PdfDocumentProxy,
  pageNumber: number,
  targetWidth = 140,
  extraRotation = 0
): Promise<string> {
  const page = await pdf.getPage(pageNumber);
  const rotation = ((page.rotate + extraRotation) % 360 + 360) % 360;
  const baseViewport = page.getViewport({ scale: 1, rotation });
  const scale = targetWidth / baseViewport.width;
  const viewport = page.getViewport({ scale, rotation });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const context = canvas.getContext('2d');
  if (!context) {
    page.cleanup();
    return '';
  }

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport, canvas }).promise;
  page.cleanup();
  return canvas.toDataURL('image/jpeg', 0.72);
}

/**
 * Returns a new canvas rotated clockwise by 90, 180, or 270 degrees.
 */
export function rotateCanvas(source: HTMLCanvasElement, degreesCw: number): HTMLCanvasElement {
  const norm = ((degreesCw % 360) + 360) % 360;
  if (norm === 0) return source;

  const out = document.createElement('canvas');
  if (norm === 90 || norm === 270) {
    out.width = source.height;
    out.height = source.width;
  } else {
    out.width = source.width;
    out.height = source.height;
  }

  const ctx = out.getContext('2d');
  if (!ctx) return source;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((norm * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}
