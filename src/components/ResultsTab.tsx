import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Info, Settings } from 'lucide-react';
import {
  BLOCK_COLORS,
  type DocumentBlock,
  type EngineConfig,
  type ParsedDocument,
} from '../types/schema';
import {
  blocksToHtml,
  blocksToMarkdown,
  documentToJson,
  generateApiSnippet,
} from '../lib/serializers';

export type ResultsSubTab = 'blocks' | 'json' | 'html' | 'markdown' | 'api';

interface ResultsTabProps {
  parsedDoc: ParsedDocument | null;
  currentPage: number;
  config: EngineConfig;
  activeBlockId: string | null;
  hoveredBlockId: string | null;
  onHoverBlock: (id: string | null) => void;
  onSelectBlock: (block: DocumentBlock) => void;
  onOpenConfig: () => void;
}

export function ResultsTab({
  parsedDoc,
  currentPage,
  config,
  activeBlockId,
  hoveredBlockId,
  onHoverBlock,
  onSelectBlock,
  onOpenConfig,
}: ResultsTabProps) {
  const [subTab, setSubTab] = useState<ResultsSubTab>('blocks');
  const [renderHtml, setRenderHtml] = useState(true);
  const [copied, setCopied] = useState(false);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Scroll matching block card into view when user clicks a bbox on the PDF
  useEffect(() => {
    if (!activeBlockId || subTab !== 'blocks') return;
    const el = cardRefs.current[activeBlockId];
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeBlockId, subTab]);

  const pageData = parsedDoc?.pages.find((p) => p.pageNumber === currentPage);
  const pageBlocks = pageData?.blocks ?? [];

  const getSerializedText = (): string => {
    if (subTab === 'api') return generateApiSnippet(config);
    if (!parsedDoc) return '';
    if (subTab === 'json') return documentToJson(parsedDoc);
    if (subTab === 'html') return blocksToHtml(pageBlocks);
    if (subTab === 'markdown') return blocksToMarkdown(pageBlocks);
    return pageBlocks.map((b) => b.text).join('\n\n');
  };

  const handleCopy = async () => {
    const text = getSerializedText();
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleDownload = () => {
    const text = getSerializedText();
    if (!text) return;
    const ext =
      subTab === 'json' ? 'json' : subTab === 'html' ? 'html' : subTab === 'markdown' ? 'md' : 'txt';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const base = (parsedDoc?.fileName ?? 'document').replace(/\.pdf$/i, '');
    a.download = `${base}-page-${currentPage}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const serialized = getSerializedText();

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Sub-tab bar (exact Datalab Playground feel) */}
      <div className="flex flex-none items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex items-center gap-1">
          <Info className="mr-1 h-3.5 w-3.5 text-slate-400" />
          {(
            [
              { id: 'blocks', label: 'Blocks' },
              { id: 'json', label: 'JSON' },
              { id: 'html', label: 'HTML' },
              { id: 'markdown', label: 'Markdown' },
              { id: 'api', label: 'API' },
            ] as Array<{ id: ResultsSubTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`border-b-2 px-2.5 py-2.5 text-xs font-medium transition ${
                subTab === t.id
                  ? 'border-slate-900 text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          {subTab === 'blocks' && (
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={renderHtml}
                onChange={(e) => setRenderHtml(e.target.checked)}
                className="h-3.5 w-3.5 accent-blue-700"
              />
              <span>Render HTML</span>
            </label>
          )}
          {subTab !== 'blocks' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCopy}
                title="Copy output"
                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                title="Download"
                className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenConfig}
            title="Configuration"
            className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 hover:text-slate-800"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="playground-scroll flex-1 overflow-y-auto bg-slate-50/70 p-4">
        {subTab === 'api' ? (
          <pre className="playground-scroll overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-4 font-mono text-xs leading-relaxed text-slate-100">
            {serialized}
          </pre>
        ) : !parsedDoc ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="text-sm font-medium text-slate-700">No OCR results yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Click <strong>Run</strong> below to parse this PDF into linked blocks.
            </p>
          </div>
        ) : subTab === 'blocks' ? (
          pageBlocks.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No blocks detected on page {currentPage}.
              {pageData?.warning && (
                <div className="mx-auto mt-2 max-w-sm rounded border border-amber-200 bg-amber-50 p-2 text-amber-800">
                  {pageData.warning}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {pageBlocks.map((block) => {
                const palette = BLOCK_COLORS[block.block_type] ?? BLOCK_COLORS.Text;
                const isSelected = block.id === activeBlockId;
                const isHovered = block.id === hoveredBlockId;

                return (
                  <div
                    key={block.id}
                    ref={(el) => {
                      cardRefs.current[block.id] = el;
                    }}
                    onMouseEnter={() => onHoverBlock(block.id)}
                    onMouseLeave={() => onHoverBlock(null)}
                    onClick={() => onSelectBlock(block)}
                    className={`cursor-pointer overflow-hidden rounded-md border bg-white transition ${
                      isSelected
                        ? 'border-slate-400 shadow-md ring-1 ring-slate-300'
                        : isHovered
                        ? 'border-slate-300 shadow-sm'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                    style={{ borderLeftWidth: 4, borderLeftColor: palette.border }}
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2">
                      <span
                        className="text-[11px] font-bold tracking-wider uppercase"
                        style={{ color: palette.badgeText }}
                      >
                        {palette.label}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {Math.round(block.confidence * 100)}%
                      </span>
                    </div>
                    <div className="px-3.5 py-3 text-[13px] text-slate-800">
                      {renderHtml ? (
                        <div
                          className="rendered-block overflow-x-auto"
                          dangerouslySetInnerHTML={{ __html: block.html }}
                        />
                      ) : (
                        <pre className="whitespace-pre-wrap break-words font-sans text-[13px] leading-relaxed text-slate-800">
                          {block.text}
                        </pre>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <pre className="playground-scroll overflow-x-auto rounded-lg border border-slate-200 bg-white p-4 font-mono text-xs leading-relaxed text-slate-800">
            {serialized}
          </pre>
        )}
      </div>
    </div>
  );
}
