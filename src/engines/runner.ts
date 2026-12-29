import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { EngineConfig, ParsedDocument, ProgressEvent } from '../types/schema';
import { runPaddleEngine } from './paddle-adapter';
import { runTesseractEngine } from './tesseract-adapter';

export async function runDocumentOcr(
  docId: string,
  fileName: string,
  fileHash: string,
  sourceBytes: Uint8Array,
  config: EngineConfig,
  onProgress: (ev: ProgressEvent) => void,
  signal?: AbortSignal
): Promise<ParsedDocument> {
  switch (config.engine) {
    case 'paddle-js':
      return runPaddleEngine(docId, fileName, fileHash, sourceBytes, config, onProgress, signal);
    case 'tesseract':
      return runTesseractEngine(docId, fileName, fileHash, sourceBytes, config, onProgress, signal);
  }
}

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

export async function exportSearchablePdf(
  sourceBytes: Uint8Array,
  parsed: ParsedDocument
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(sourceBytes.slice(), { ignoreEncryption: true });
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const pageData of parsed.pages) {
    const idx = pageData.pageNumber - 1;
    if (idx < 0 || idx >= pdfDoc.getPageCount()) continue;
    const page = pdfDoc.getPage(idx);
    const pw = page.getWidth();
    const ph = page.getHeight();

    for (const block of pageData.blocks) {
      const safe = sanitizeWinAnsi(block.text.replace(/\s+/g, ' ').trim());
      if (!safe) continue;
      const x0 = block.bbox[0] * pw;
      const y1 = block.bbox[3] * ph;
      const bh = Math.max((block.bbox[3] - block.bbox[1]) * ph, 6);
      const size = Math.max(5, Math.min(bh * 0.65, 16));

      try {
        page.drawText(safe, {
          x: x0,
          y: Math.max(2, ph - y1),
          font,
          size,
          color: rgb(0, 0, 0),
          opacity: 0,
        });
      } catch {
        // Skip unsupported glyph chunks
      }
    }
  }

  return new Uint8Array(await pdfDoc.save());
}
