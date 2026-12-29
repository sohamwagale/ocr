import type { BlockType, DocumentBlock } from '../types/schema';

export interface RawLineDetection {
  text: string;
  bbox: [number, number, number, number]; // pixel [x0, y0, x1, y1]
  polygon?: [number, number][]; // pixel quad
  confidence: number; // 0..1
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function normalizeBox(
  bbox: [number, number, number, number],
  width: number,
  height: number
): [number, number, number, number] {
  const w = Math.max(width, 1);
  const h = Math.max(height, 1);
  return [
    Math.max(0, Math.min(1, bbox[0] / w)),
    Math.max(0, Math.min(1, bbox[1] / h)),
    Math.max(0, Math.min(1, bbox[2] / w)),
    Math.max(0, Math.min(1, bbox[3] / h)),
  ];
}

function rectToPoly(bbox: [number, number, number, number]): [number, number][] {
  const [x0, y0, x1, y1] = bbox;
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}

function isListItem(text: string): boolean {
  return /^(\u2022|[-*•]|\d+[.)]|[a-zA-Z][.)])\s+/.test(text.trim());
}

function looksLikeHeading(line: RawLineDetection, medianHeight: number, pageWidth: number): boolean {
  const h = line.bbox[3] - line.bbox[1];
  const w = line.bbox[2] - line.bbox[0];
  const centerX = (line.bbox[0] + line.bbox[2]) / 2;
  const isCentered = Math.abs(centerX - pageWidth / 2) < pageWidth * 0.14;
  const trimmed = line.text.trim();
  const isShort = trimmed.length > 0 && trimmed.length <= 72 && !trimmed.endsWith('.');
  const isAllCaps = trimmed.length >= 3 && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed);

  if (h > medianHeight * 1.28 && isShort) return true;
  if (isAllCaps && isShort && (isCentered || w < pageWidth * 0.65)) return true;
  if (isCentered && isShort && h >= medianHeight * 0.95 && trimmed.length <= 48 && !/\d{4,}/.test(trimmed)) {
    return true;
  }
  return false;
}

interface RowGroup {
  yCenter: number;
  y0: number;
  y1: number;
  items: RawLineDetection[];
}

function groupIntoRows(lines: RawLineDetection[], medianHeight: number): RowGroup[] {
  const sorted = [...lines].sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0]);
  const rows: RowGroup[] = [];
  const tol = Math.max(medianHeight * 0.55, 6);

  for (const line of sorted) {
    const yc = (line.bbox[1] + line.bbox[3]) / 2;
    const last = rows[rows.length - 1];
    if (last && Math.abs(yc - last.yCenter) <= tol) {
      last.items.push(line);
      last.y0 = Math.min(last.y0, line.bbox[1]);
      last.y1 = Math.max(last.y1, line.bbox[3]);
      last.yCenter = (last.y0 + last.y1) / 2;
    } else {
      rows.push({
        yCenter: yc,
        y0: line.bbox[1],
        y1: line.bbox[3],
        items: [line],
      });
    }
  }

  for (const row of rows) {
    row.items.sort((a, b) => a.bbox[0] - b.bbox[0]);
  }
  return rows;
}

function buildTableHtml(rows: RowGroup[]): string {
  const maxCols = Math.max(...rows.map((r) => r.items.length), 1);
  const trs = rows.map((row, rIdx) => {
    const tag = rIdx === 0 ? 'th' : 'td';
    const cells: string[] = [];
    for (let c = 0; c < maxCols; c++) {
      cells.push(`<${tag}>${escapeHtml(row.items[c]?.text ?? '')}</${tag}>`);
    }
    return `<tr>${cells.join('')}</tr>`;
  });
  const head = trs.slice(0, 1).join('');
  const body = trs.slice(1).join('');
  return `<table><thead>${head}</thead>${body ? `<tbody>${body}</tbody>` : ''}</table>`;
}

/**
 * Classifies flat OCR lines (from PaddleOCR JS or Tesseract) into
 * Datalab/Marker-compatible semantic DocumentBlock[] with normalized 0..1 coords.
 */
export function classifyLinesToBlocks(
  rawLines: RawLineDetection[],
  pageNumber: number,
  pageWidth: number,
  pageHeight: number
): DocumentBlock[] {
  const clean = rawLines.filter((l) => l.text.trim().length > 0);
  if (clean.length === 0) return [];

  const heights = clean.map((l) => Math.max(l.bbox[3] - l.bbox[1], 1));
  const medH = median(heights);
  const rows = groupIntoRows(clean, medH);

  const blocks: DocumentBlock[] = [];
  let pos = 0;

  const pushBlock = (
    blockType: BlockType,
    items: RawLineDetection[],
    text: string,
    html: string
  ) => {
    const pxBox: [number, number, number, number] = [
      Math.min(...items.map((i) => i.bbox[0])),
      Math.min(...items.map((i) => i.bbox[1])),
      Math.max(...items.map((i) => i.bbox[2])),
      Math.max(...items.map((i) => i.bbox[3])),
    ];
    const normBox = normalizeBox(pxBox, pageWidth, pageHeight);
    const avgConf = items.reduce((s, i) => s + i.confidence, 0) / items.length;
    blocks.push({
      id: `/page/${pageNumber}/${blockType}/${pos}`,
      page: pageNumber,
      block_type: blockType,
      bbox: normBox,
      polygon: rectToPoly(normBox),
      position: pos++,
      text,
      html,
      confidence: Math.max(0, Math.min(1, avgConf)),
    });
  };

  let i = 0;
  while (i < rows.length) {
    const row = rows[i];

    // Check for multi-row tabular region (>= 2 consecutive rows each with >= 3 items)
    if (row.items.length >= 3) {
      let end = i + 1;
      while (
        end < rows.length &&
        rows[end].items.length >= 3 &&
        rows[end].y0 - rows[end - 1].y1 < medH * 2.5
      ) {
        end++;
      }
      if (end - i >= 2) {
        const tableRows = rows.slice(i, end);
        const allItems = tableRows.flatMap((r) => r.items);
        const text = tableRows.map((r) => r.items.map((c) => c.text).join(' | ')).join('\n');
        pushBlock('Table', allItems, text, buildTableHtml(tableRows));
        i = end;
        continue;
      }
    }

    // Single-line header / footer margin heuristic
    const normY0 = row.y0 / Math.max(pageHeight, 1);
    const normY1 = row.y1 / Math.max(pageHeight, 1);
    const rowText = row.items.map((it) => it.text.trim()).join(' ');

    if (normY1 < 0.065 && rowText.length <= 60) {
      pushBlock('PageHeader', row.items, rowText, `<p>${escapeHtml(rowText)}</p>`);
      i++;
      continue;
    }
    if (normY0 > 0.935 && rowText.length <= 60) {
      pushBlock('PageFooter', row.items, rowText, `<p>${escapeHtml(rowText)}</p>`);
      i++;
      continue;
    }

    // Single-line heading check
    if (row.items.length === 1 && looksLikeHeading(row.items[0], medH, pageWidth)) {
      pushBlock('SectionHeader', row.items, rowText, `<h2>${escapeHtml(rowText)}</h2>`);
      i++;
      continue;
    }

    // ListGroup check
    if (row.items.length === 1 && isListItem(rowText)) {
      const listItems: RawLineDetection[] = [...row.items];
      const listTexts: string[] = [rowText];
      let end = i + 1;
      while (
        end < rows.length &&
        rows[end].items.length === 1 &&
        rows[end].y0 - rows[end - 1].y1 < medH * 1.8 &&
        isListItem(rows[end].items[0].text)
      ) {
        listItems.push(...rows[end].items);
        listTexts.push(rows[end].items[0].text.trim());
        end++;
      }
      const html = `<ul>${listTexts.map((t) => `<li>${escapeHtml(t.replace(/^(\u2022|[-*•]|\d+[.)]|[a-zA-Z][.)])\s+/, ''))}</li>`).join('')}</ul>`;
      pushBlock('ListGroup', listItems, listTexts.join('\n'), html);
      i = end;
      continue;
    }

    // Otherwise emit as Text block (combine closely spaced consecutive body rows with similar indent)
    const paraItems: RawLineDetection[] = [...row.items];
    const paraLines: string[] = [rowText];
    const startX = row.items[0].bbox[0];
    let end = i + 1;

    while (end < rows.length) {
      const next = rows[end];
      const gap = next.y0 - rows[end - 1].y1;
      const nextText = next.items.map((it) => it.text.trim()).join(' ');
      const nextIsHeading = next.items.length === 1 && looksLikeHeading(next.items[0], medH, pageWidth);
      const nextNormY0 = next.y0 / Math.max(pageHeight, 1);

      if (
        gap > medH * 0.9 ||
        next.items.length >= 3 ||
        nextIsHeading ||
        nextNormY0 > 0.935 ||
        isListItem(nextText) ||
        Math.abs(next.items[0].bbox[0] - startX) > pageWidth * 0.18
      ) {
        break;
      }
      paraItems.push(...next.items);
      paraLines.push(nextText);
      end++;
    }

    const combinedText = paraLines.join('\n');
    pushBlock('Text', paraItems, combinedText, `<p>${escapeHtml(paraLines.join(' '))}</p>`);
    i = end;
  }

  return blocks;
}

/**
 * Parses HTML/Markdown returned by Chandra OCR 2 (VLM) into structured DocumentBlocks.
 * Falls back gracefully to a single full-page block if tags are minimal.
 */
export function parseVlmOutputToBlocks(
  rawOutput: string,
  pageNumber: number
): DocumentBlock[] {
  const trimmed = rawOutput.trim();
  if (!trimmed) return [];

  // Try parsing as HTML first (Chandra OCR 2 emits HTML with data-bbox / semantic tags)
  const hasHtmlTags = /<(h[1-6]|p|table|ul|ol|div|section|header|footer|pre)\b/i.test(trimmed);
  const blocks: DocumentBlock[] = [];

  if (hasHtmlTags) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'text/html');
    const elements = Array.from(
      doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, table, ul, ol, pre, blockquote')
    );

    const total = Math.max(elements.length, 1);
    elements.forEach((el, idx) => {
      const tag = el.tagName.toLowerCase();
      let blockType: BlockType = 'Text';
      if (tag.startsWith('h')) blockType = 'SectionHeader';
      else if (tag === 'table') blockType = 'Table';
      else if (tag === 'ul' || tag === 'ol') blockType = 'ListGroup';

      // Use data-bbox if Chandra emits it (0..1000 or 0..1)
      let bbox: [number, number, number, number] = [
        0.05,
        Math.min(0.92, idx / total),
        0.95,
        Math.min(0.98, (idx + 0.9) / total),
      ];
      const attr = el.getAttribute('data-bbox');
      if (attr) {
        const nums = attr.split(/[,\s]+/).map(Number).filter((n) => !isNaN(n));
        if (nums.length === 4) {
          const maxVal = Math.max(...nums);
          const scale = maxVal > 1.5 ? 1000 : 1;
          bbox = [
            Math.max(0, Math.min(1, nums[0] / scale)),
            Math.max(0, Math.min(1, nums[1] / scale)),
            Math.max(0, Math.min(1, nums[2] / scale)),
            Math.max(0, Math.min(1, nums[3] / scale)),
          ];
        }
      }

      blocks.push({
        id: `/page/${pageNumber}/${blockType}/${idx}`,
        page: pageNumber,
        block_type: blockType,
        bbox,
        polygon: rectToPoly(bbox),
        position: idx,
        text: (el.textContent ?? '').trim(),
        html: el.outerHTML,
        confidence: 0.95,
      });
    });
  }

  if (blocks.length === 0) {
    const paragraphs = trimmed.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    const total = Math.max(paragraphs.length, 1);
    paragraphs.forEach((p, idx) => {
      const isHeading = /^#{1,6}\s+/.test(p.trim());
      const cleanText = p.trim().replace(/^#{1,6}\s+/, '');
      const blockType: BlockType = isHeading ? 'SectionHeader' : 'Text';
      const bbox: [number, number, number, number] = [
        0.05,
        idx / total,
        0.95,
        Math.min(1, (idx + 0.9) / total),
      ];
      blocks.push({
        id: `/page/${pageNumber}/${blockType}/${idx}`,
        page: pageNumber,
        block_type: blockType,
        bbox,
        polygon: rectToPoly(bbox),
        position: idx,
        text: cleanText,
        html: isHeading ? `<h2>${escapeHtml(cleanText)}</h2>` : `<p>${escapeHtml(cleanText)}</p>`,
        confidence: 0.92,
      });
    });
  }

  return blocks;
}
