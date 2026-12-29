import type { DocumentBlock, EngineConfig, ParsedDocument } from '../types/schema';

export function blocksToHtml(blocks: DocumentBlock[]): string {
  return blocks
    .map((b) => `<section data-block-id="${b.id}" data-block-type="${b.block_type}">\n${b.html}\n</section>`)
    .join('\n\n');
}

function htmlTableToMarkdown(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const rows = Array.from(doc.querySelectorAll('tr'));
  if (rows.length === 0) return '';

  const matrix = rows.map((tr) =>
    Array.from(tr.querySelectorAll('th, td')).map((cell) =>
      (cell.textContent ?? '').trim().replace(/\|/g, '\\|').replace(/\n+/g, ' ')
    )
  );
  const cols = Math.max(...matrix.map((r) => r.length), 1);
  const padRow = (r: string[]) =>
    `| ${Array.from({ length: cols }, (_, i) => r[i] ?? '').join(' | ')} |`;

  const header = padRow(matrix[0]);
  const sep = `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`;
  const body = matrix.slice(1).map(padRow);
  return [header, sep, ...body].join('\n');
}

export function blocksToMarkdown(blocks: DocumentBlock[]): string {
  return blocks
    .map((b) => {
      switch (b.block_type) {
        case 'SectionHeader':
          return `## ${b.text.trim()}`;
        case 'Table':
          return htmlTableToMarkdown(b.html) || b.text.trim();
        case 'ListGroup':
          return b.text
            .split('\n')
            .map((line) => (line.trim().startsWith('-') ? line.trim() : `- ${line.trim()}`))
            .join('\n');
        case 'PageHeader':
        case 'PageFooter':
          return `*${b.text.trim()}*`;
        default:
          return b.text.trim();
      }
    })
    .filter(Boolean)
    .join('\n\n');
}

export function documentToJson(doc: ParsedDocument): string {
  return JSON.stringify(
    {
      fileName: doc.fileName,
      engine: doc.engine,
      model: doc.model,
      pageCount: doc.pageCount,
      durationMs: doc.durationMs,
      pages: doc.pages.map((p) => ({
        pageNumber: p.pageNumber,
        width: p.width,
        height: p.height,
        blocks: p.blocks.map((b) => ({
          id: b.id,
          block_type: b.block_type,
          bbox: b.bbox.map((v) => Number(v.toFixed(4))),
          position: b.position,
          confidence: Number(b.confidence.toFixed(3)),
          text: b.text,
          html: b.html,
        })),
      })),
    },
    null,
    2
  );
}

export function generateApiSnippet(config: EngineConfig): string {
  if (config.engine === 'paddle-js') {
    return `import { PaddleOCR } from '@paddleocr/paddleocr-js';

const ocr = await PaddleOCR.create({
  textDetectionModelName: '${config.paddleModel}_det',
  textRecognitionModelName: '${config.paddleModel}_rec',
  ortOptions: { backend: '${config.paddleBackend}' },
});

const [result] = await ocr.predict(pageCanvas);
console.log(result.items);`;
  }

  return `import Tesseract from 'tesseract.js';

const worker = await Tesseract.createWorker('${config.tesseractLangs.join('+') || 'eng'}');
const { data } = await worker.recognize(pageCanvas, {}, { text: true, hocr: true });
console.log(data.text);
await worker.terminate();`;
}
