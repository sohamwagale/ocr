import { useEffect, useRef, useState } from 'react';
import type { PageOcrResult } from '../types/ocr';
import type { PdfDocumentProxy } from '../lib/pdf-engine';
import { renderPageToCanvas } from '../lib/pdf-engine';

interface PageCanvasProps {
  pdf: PdfDocumentProxy;
  pageNumber: number;
  zoom: number;
  ocrResult?: PageOcrResult;
  showOverlay: boolean;
  searchQuery: string;
  registerRef: (pageNumber: number, el: HTMLDivElement | null) => void;
}

export function PageCanvas({
  pdf,
  pageNumber,
  zoom,
  ocrResult,
  showOverlay,
  searchQuery,
  registerRef,
}: PageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    setRendering(true);
    renderPageToCanvas(pdf, pageNumber, canvas, zoom)
      .then((size) => {
        if (!cancelled) {
          setDims(size);
          setRendering(false);
        }
      })
      .catch(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [pdf, pageNumber, zoom]);

  const query = searchQuery.trim().toLowerCase();

  return (
    <div
      ref={(el) => registerRef(pageNumber, el)}
      data-page-number={pageNumber}
      className="relative mx-auto flex flex-col items-center"
    >
      <div className="mb-1.5 flex w-full items-center justify-between px-1 text-[11px] text-ink-muted">
        <span>Page {pageNumber}</span>
        {ocrResult && (
          <span className="flex items-center gap-2">
            <span>{ocrResult.wordCount} words</span>
            <span
              className={`rounded px-1.5 py-0.5 font-medium ${
                ocrResult.confidence >= 80
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : ocrResult.confidence >= 50
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'bg-red-500/15 text-red-300'
              }`}
            >
              {ocrResult.confidence}% conf
            </span>
          </span>
        )}
      </div>

      <div
        className="pdf-page-shadow relative overflow-hidden rounded-[2px] bg-white"
        style={dims ? { width: dims.width, height: dims.height } : undefined}
      >
        <canvas ref={canvasRef} className="block" />

        {rendering && !dims && (
          <div className="flex h-[680px] w-[520px] items-center justify-center bg-[#2a2a2a] text-sm text-ink-muted">
            Rendering page {pageNumber}...
          </div>
        )}

        {/* Selectable/highlightable OCR word bounding-box overlay */}
        {ocrResult && dims && (showOverlay || query.length > 0) && ocrResult.width > 0 && (
          <div className="pointer-events-none absolute inset-0">
            {ocrResult.words.map((word, idx) => {
              const isMatch = query.length > 0 && word.text.toLowerCase().includes(query);
              if (!showOverlay && !isMatch) return null;

              const sx = dims.width / ocrResult.width;
              const sy = dims.height / ocrResult.height;
              const left = word.bbox.x0 * sx;
              const top = word.bbox.y0 * sy;
              const width = Math.max((word.bbox.x1 - word.bbox.x0) * sx, 2);
              const height = Math.max((word.bbox.y1 - word.bbox.y0) * sy, 2);

              const boxStyle = isMatch
                ? 'bg-indigo-500/35 ring-1 ring-indigo-300'
                : word.confidence >= 80
                ? 'bg-emerald-500/12 border border-emerald-400/40'
                : word.confidence >= 50
                ? 'bg-amber-500/15 border border-amber-400/50'
                : 'bg-red-500/18 border border-red-400/55';

              return (
                <div
                  key={`${pageNumber}-${idx}`}
                  title={`${word.text} (${word.confidence}%)`}
                  className={`pointer-events-auto absolute rounded-[1px] transition-colors ${boxStyle}`}
                  style={{ left, top, width, height }}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
