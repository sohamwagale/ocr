import { useEffect, useRef, useState } from 'react';
import { BLOCK_COLORS, type DocumentBlock } from '../types/schema';
import type { PdfDocumentProxy } from '../lib/pdf-engine';
import { renderPageToCanvas } from '../lib/pdf-engine';

interface PdfBboxCanvasProps {
  pdf: PdfDocumentProxy;
  pageNumber: number;
  zoom: number;
  rotation?: number;
  blocks: DocumentBlock[];
  showBboxes: boolean;
  activeBlockId: string | null;
  hoveredBlockId: string | null;
  onHoverBlock: (id: string | null) => void;
  onSelectBlock: (block: DocumentBlock) => void;
}

export function PdfBboxCanvas({
  pdf,
  pageNumber,
  zoom,
  rotation = 0,
  blocks,
  showBboxes,
  activeBlockId,
  hoveredBlockId,
  onHoverBlock,
  onSelectBlock,
}: PdfBboxCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    let activeTask: { cancel: () => void } | null = null;
    const canvas = canvasRef.current;
    if (!canvas) return;

    renderPageToCanvas(
      pdf,
      pageNumber,
      canvas,
      zoom,
      (task) => {
        activeTask = task;
      },
      rotation
    )
      .then((size) => {
        if (!cancelled) setDims(size);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      activeTask?.cancel();
    };
  }, [pdf, pageNumber, zoom, rotation]);

  return (
    <div
      className="relative mx-auto bg-white shadow-[0_2px_12px_rgba(15,23,42,0.10)] ring-1 ring-slate-200"
      style={dims ? { width: dims.width, height: dims.height } : undefined}
    >
      <canvas ref={canvasRef} className="block" />

      {showBboxes && dims && blocks.length > 0 && (
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox={`0 0 ${dims.width} ${dims.height}`}
          preserveAspectRatio="none"
        >
          {blocks.map((block) => {
            const palette = BLOCK_COLORS[block.block_type] ?? BLOCK_COLORS.Text;
            const isSelected = block.id === activeBlockId;
            const isHovered = block.id === hoveredBlockId;
            const x = block.bbox[0] * dims.width;
            const y = block.bbox[1] * dims.height;
            const w = Math.max((block.bbox[2] - block.bbox[0]) * dims.width, 4);
            const h = Math.max((block.bbox[3] - block.bbox[1]) * dims.height, 4);

            return (
              <g
                key={block.id}
                className="cursor-pointer"
                onMouseEnter={() => onHoverBlock(block.id)}
                onMouseLeave={() => onHoverBlock(null)}
                onClick={() => onSelectBlock(block)}
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={2}
                  fill={isSelected || isHovered ? palette.stroke : palette.fill}
                  fillOpacity={isSelected ? 0.24 : isHovered ? 0.2 : 1}
                  stroke={palette.stroke}
                  strokeWidth={isSelected ? 2.5 : isHovered ? 2 : 1.2}
                />
                {(isSelected || isHovered) && (
                  <g>
                    <rect
                      x={x}
                      y={Math.max(0, y - 18)}
                      width={Math.max(block.block_type.length * 7 + 12, 46)}
                      height={17}
                      rx={3}
                      fill={palette.stroke}
                    />
                    <text
                      x={x + 6}
                      y={Math.max(12, y - 6)}
                      fill="#ffffff"
                      fontSize="10"
                      fontWeight="600"
                      fontFamily="DM Sans, sans-serif"
                    >
                      {palette.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
