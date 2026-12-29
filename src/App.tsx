import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Download,
  FileUp,
  Layers,
  Play,
  RotateCcw,
  RotateCw,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PdfBboxCanvas } from './components/PdfBboxCanvas';
import { ConfigTab } from './components/ConfigTab';
import { ResultsTab } from './components/ResultsTab';
import { CompareModal, FileTabs, type OpenDocTab } from './components/PlaygroundChrome';
import { runDocumentOcr, exportSearchablePdf } from './engines/runner';
import {
  buildCacheKey,
  getCachedDocument,
  setCachedDocument,
  sha256Hex,
} from './lib/cache';
import {
  loadPdfFromBytes,
  renderThumbnailDataUrl,
  type PdfDocumentProxy,
} from './lib/pdf-engine';
import {
  type DocumentBlock,
  type EngineConfig,
  type ParsedDocument,
} from './types/schema';

type RightPrimaryTab = 'configuration' | 'results' | 'details';

function parsePageRange(input: string, maxPages: number): number[] {
  const trimmed = input.trim();
  if (!trimmed) return [];
  const pages = new Set<number>();
  for (const part of trimmed.split(',')) {
    const seg = part.trim();
    if (!seg) continue;
    if (seg.includes('-')) {
      const [s, e] = seg.split('-');
      const start = Math.max(1, parseInt(s, 10));
      const end = Math.min(maxPages, parseInt(e, 10));
      if (!isNaN(start) && !isNaN(end)) {
        for (let p = Math.min(start, end); p <= Math.max(start, end); p++) pages.add(p);
      }
    } else {
      const p = parseInt(seg, 10);
      if (!isNaN(p) && p >= 1 && p <= maxPages) pages.add(p);
    }
  }
  return Array.from(pages).sort((a, b) => a - b);
}

export function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [tabs, setTabs] = useState<OpenDocTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1.1);
  const [showBboxes, setShowBboxes] = useState(true);
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [isDragging, setIsDragging] = useState(false);

  const [rightTab, setRightTab] = useState<RightPrimaryTab>('results');
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);

  const [config, setConfig] = useState<EngineConfig>({
    engine: 'paddle-js',
    paddleModel: 'PP-OCRv5_mobile',
    paddleBackend: 'auto',
    tesseractLangs: ['eng'],
    tesseractWhitelist: '',
    resolution: 2,
    binarize: false,
    autoRotate: true,
    skipCache: false,
  });
  const [pageRangeInput, setPageRangeInput] = useState('');
  const [pageRotations, setPageRotations] = useState<Record<string, Record<number, number>>>({});

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('Ready — click Run to parse');
  const [cacheHit, setCacheHit] = useState(false);
  const [runHistory, setRunHistory] = useState<Record<string, ParsedDocument[]>>({});
  const [compareOpen, setCompareOpen] = useState(false);

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;
  const activeParsed = activeTab?.parsed ?? null;
  const activePageBlocks =
    activeParsed?.pages.find((p) => p.pageNumber === currentPage)?.blocks ?? [];
  const activeRotations = activeTab ? pageRotations[activeTab.id] ?? {} : {};
  const currentRotation = activeRotations[currentPage] ?? 0;

  const rotateCurrentPage = useCallback(
    (delta: number) => {
      if (!activeTab) return;
      const nextRot = ((currentRotation + delta) % 360 + 360) % 360;
      setPageRotations((prev) => ({
        ...prev,
        [activeTab.id]: { ...(prev[activeTab.id] ?? {}), [currentPage]: nextRot },
      }));
      if (pdfDoc) {
        renderThumbnailDataUrl(pdfDoc, currentPage, 120, nextRot)
          .then((url) => setThumbnails((prev) => ({ ...prev, [currentPage]: url })))
          .catch(() => {});
      }
    },
    [activeTab, currentPage, currentRotation, pdfDoc]
  );

  // Load PDF proxy & thumbnails when switching active tab
  useEffect(() => {
    let cancelled = false;
    if (!activeTab) {
      setPdfDoc(null);
      setThumbnails({});
      setCurrentPage(1);
      return;
    }

    setActiveBlockId(null);
    setHoveredBlockId(null);
    setCurrentPage(1);
    setThumbnails({});

    loadPdfFromBytes(activeTab.bytes)
      .then((doc) => {
        if (cancelled) {
          void doc.destroy();
          return;
        }
        setPdfDoc(doc);
        for (let i = 1; i <= doc.numPages; i++) {
          renderThumbnailDataUrl(doc, i, 120)
            .then((url) => {
              if (!cancelled) setThumbnails((prev) => ({ ...prev, [i]: url }));
            })
            .catch(() => {});
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeTab?.id]);

  const handleOpenFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') return;
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const pdf = await loadPdfFromBytes(bytes);
    const pageCount = pdf.numPages;
    await pdf.destroy();

    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const newTab: OpenDocTab = { id, fileName: file.name, bytes, pageCount };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(id);
    setRightTab('results');
    setStatusText('Loaded — click Run to parse');
    setProgress(0);
    setCacheHit(false);
  }, []);

  const handleCloseTab = useCallback(
    (id: string) => {
      setTabs((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (activeTabId === id) {
          setActiveTabId(next[next.length - 1]?.id ?? null);
        }
        return next;
      });
    },
    [activeTabId]
  );

  const handleRun = useCallback(async () => {
    if (!activeTab) return;
    const controller = new AbortController();
    abortRef.current = controller;

    setIsRunning(true);
    setProgress(0.02);
    setCacheHit(false);
    setRightTab('results');

    const pageRange = parsePageRange(pageRangeInput, activeTab.pageCount);
    const runConfig: EngineConfig = {
      ...config,
      pageRotations: pageRotations[activeTab.id] ?? {},
      pageRange: pageRange.length > 0 ? pageRange : undefined,
    };

    try {
      const fileHash = await sha256Hex(activeTab.bytes);
      const cacheKey = buildCacheKey(fileHash, runConfig);

      if (!runConfig.skipCache) {
        const cached = await getCachedDocument(cacheKey);
        if (cached) {
          setTabs((prev) =>
            prev.map((t) => (t.id === activeTab.id ? { ...t, parsed: cached } : t))
          );
          setRunHistory((prev) => ({
            ...prev,
            [activeTab.id]: [...(prev[activeTab.id] ?? []).slice(-1), cached],
          }));
          setCacheHit(true);
          setProgress(1);
          setStatusText(`Loaded from cache (${cached.model})`);
          setIsRunning(false);
          return;
        }
      }

      const result = await runDocumentOcr(
        activeTab.id,
        activeTab.fileName,
        fileHash,
        activeTab.bytes,
        runConfig,
        (ev) => {
          setProgress(ev.progress);
          setStatusText(ev.status);
          if (ev.parsedPage) {
            if (typeof ev.parsedPage.rotation === 'number') {
              const rot = ev.parsedPage.rotation;
              const pNum = ev.parsedPage.pageNumber;
              setPageRotations((prev) => ({
                ...prev,
                [activeTab.id]: { ...(prev[activeTab.id] ?? {}), [pNum]: rot },
              }));
              if (pdfDoc && rot !== (pageRotations[activeTab.id]?.[pNum] ?? 0)) {
                renderThumbnailDataUrl(pdfDoc, pNum, 120, rot)
                  .then((url) => setThumbnails((prev) => ({ ...prev, [pNum]: url })))
                  .catch(() => {});
              }
            }
            setTabs((prev) =>
              prev.map((t) => {
                if (t.id !== activeTab.id) return t;
                const existing = t.parsed?.pages ?? [];
                const merged = [
                  ...existing.filter((p) => p.pageNumber !== ev.parsedPage!.pageNumber),
                  ev.parsedPage!,
                ].sort((a, b) => a.pageNumber - b.pageNumber);
                return {
                  ...t,
                  parsed: {
                    docId: activeTab.id,
                    fileName: activeTab.fileName,
                    fileHash,
                    pageCount: activeTab.pageCount,
                    engine: runConfig.engine,
                    model: runConfig.engine,
                    durationMs: 0,
                    pages: merged,
                    createdAt: Date.now(),
                  },
                };
              })
            );
          }
        },
        controller.signal
      );

      await setCachedDocument(cacheKey, result);
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTab.id ? { ...t, parsed: result } : t))
      );
      setRunHistory((prev) => ({
        ...prev,
        [activeTab.id]: [...(prev[activeTab.id] ?? []).slice(-1), result],
      }));
      setProgress(1);
      setStatusText(`Done in ${(result.durationMs / 1000).toFixed(1)}s • ${result.model}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusText('Cancelled');
      } else {
        setStatusText(`Error: ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      setIsRunning(false);
    }
  }, [activeTab, config, pageRangeInput]);

  const handleSelectBlock = useCallback((block: DocumentBlock) => {
    setActiveBlockId(block.id);
    setCurrentPage(block.page);
    setRightTab('results');
  }, []);

  const handleExportPdf = useCallback(async () => {
    if (!activeTab || !activeTab.parsed) return;
    const bytes = await exportSearchablePdf(activeTab.bytes, activeTab.parsed);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTab.fileName.replace(/\.pdf$/i, '')}-searchable.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }, [activeTab]);

  const history = activeTab ? runHistory[activeTab.id] ?? [] : [];
  const canCompare = history.length >= 2;

  return (
    <div
      className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleOpenFile(file);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleOpenFile(f);
          e.target.value = '';
        }}
      />

      {/* Top Bar (Datalab Playground layout) */}
      <header className="relative z-20 flex h-13 flex-none items-center justify-between border-b border-slate-200 bg-white px-4">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            title="Open PDF"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="truncate text-sm font-semibold text-slate-900">
            {activeTab?.fileName ?? 'BentoOCR Playground'}
          </span>
        </div>

        {/* Center pill */}
        <div className="flex items-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white shadow-sm">
            <Check className="h-3.5 w-3.5" />
            Convert
          </span>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Open PDF
          </button>
          <button
            type="button"
            disabled={!activeParsed}
            onClick={() => void handleExportPdf()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Save PDF
          </button>
        </div>
      </header>

      {/* Main Split-Screen Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* LEFT PANE: Multi-PDF Tabs + Viewer Toolbar + PDF Canvas with Linked BBoxes */}
        <section className="flex min-w-0 flex-1 flex-col border-r border-slate-200 bg-slate-100/70">
          <FileTabs
            tabs={tabs}
            activeTabId={activeTabId}
            onSelect={setActiveTabId}
            onClose={handleCloseTab}
            onAdd={() => fileInputRef.current?.click()}
          />

          {/* Viewer Toolbar */}
          <div className="flex h-12 flex-none items-center justify-between border-b border-slate-200 bg-white px-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!activeTab || currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Prev
              </button>
              <span className="min-w-[74px] text-center text-xs text-slate-700">
                Page {activeTab ? currentPage : 0} / {activeTab?.pageCount ?? 0}
              </span>
              <button
                type="button"
                disabled={!activeTab || currentPage >= (activeTab?.pageCount ?? 1)}
                onClick={() =>
                  setCurrentPage((p) => Math.min(activeTab?.pageCount ?? 1, p + 1))
                }
                className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>

              <div className="ml-1 flex items-center rounded-md border border-slate-200">
                <button
                  type="button"
                  disabled={!activeTab}
                  onClick={() => rotateCurrentPage(-90)}
                  className="p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  title="Rotate 90° counter-clockwise"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!activeTab}
                  onClick={() => rotateCurrentPage(90)}
                  className="p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  title="Rotate 90° clockwise"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="ml-1 flex items-center rounded-md border border-slate-200">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                  className="p-1 text-slate-600 hover:bg-slate-50"
                  title="Zoom out"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="px-1.5 text-[11px] font-medium text-slate-700">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
                  className="p-1 text-slate-600 hover:bg-slate-50"
                  title="Zoom in"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBboxes((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  showBboxes
                    ? 'border-slate-300 bg-slate-100 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-500 hover:text-slate-800'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                Bboxes
              </button>
              <button
                type="button"
                onClick={() => setShowThumbnails((v) => !v)}
                className={`rounded-md border px-3 py-1 text-xs font-medium transition ${
                  showThumbnails
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Show Thumbnails
              </button>
            </div>
          </div>

          {/* Canvas + Optional Thumbnail Strip */}
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {showThumbnails && activeTab && (
              <div className="playground-scroll w-28 flex-none space-y-2 overflow-y-auto border-r border-slate-200 bg-white p-2">
                {Array.from({ length: activeTab.pageCount }, (_, i) => i + 1).map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setCurrentPage(num)}
                    className={`w-full rounded border p-1 transition ${
                      num === currentPage
                        ? 'border-blue-600 bg-blue-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {thumbnails[num] ? (
                      <img src={thumbnails[num]} alt={`Page ${num}`} className="w-full rounded-[1px]" />
                    ) : (
                      <div className="aspect-[3/4] w-full bg-slate-100" />
                    )}
                    <div className="mt-1 text-[10px] font-medium text-slate-600">{num}</div>
                  </button>
                ))}
              </div>
            )}

            <div className="playground-scroll flex-1 overflow-auto p-6">
              {isDragging && (
                <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-[1px]">
                  <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-blue-600 bg-white px-10 py-8 shadow-xl">
                    <FileUp className="h-8 w-8 text-blue-600" />
                    <span className="text-sm font-semibold text-slate-900">Drop PDF to open</span>
                  </div>
                </div>
              )}

              {!pdfDoc ? (
                <div className="flex h-full items-center justify-center">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex max-w-sm flex-col items-center rounded-xl border-2 border-dashed border-slate-300 bg-white px-10 py-12 text-center transition hover:border-blue-500 hover:bg-blue-50/30"
                  >
                    <FileUp className="mb-3 h-9 w-9 text-blue-600" />
                    <h1 className="text-base font-bold text-slate-900">Open a PDF to parse</h1>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                      Run 100% in your browser with PaddleOCR (PP-OCRv5 / v6) or Tesseract.js, with
                      auto-rotation and linked block inspection.
                    </p>
                  </button>
                </div>
              ) : (
                <PdfBboxCanvas
                  pdf={pdfDoc}
                  pageNumber={currentPage}
                  zoom={zoom}
                  rotation={currentRotation}
                  blocks={activePageBlocks}
                  showBboxes={showBboxes}
                  activeBlockId={activeBlockId}
                  hoveredBlockId={hoveredBlockId}
                  onHoverBlock={setHoveredBlockId}
                  onSelectBlock={handleSelectBlock}
                />
              )}
            </div>
          </div>
        </section>

        {/* RIGHT PANE: Configuration | Results | Details + Sticky Footer */}
        <section className="flex w-[48%] max-w-[680px] min-w-[380px] flex-none flex-col bg-white">
          {/* Primary Tabs */}
          <div className="grid h-10 flex-none grid-cols-3 border-b border-slate-200 bg-white text-xs font-semibold">
            {(
              [
                { id: 'configuration', label: 'Configuration' },
                { id: 'results', label: 'Results' },
                { id: 'details', label: 'Details' },
              ] as Array<{ id: RightPrimaryTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRightTab(t.id)}
                className={`border-b-2 transition ${
                  rightTab === t.id
                    ? 'border-slate-900 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Primary Tab Body */}
          {rightTab === 'configuration' && (
            <ConfigTab
              config={config}
              onChange={setConfig}
              totalPages={activeTab?.pageCount ?? 0}
              pageRangeInput={pageRangeInput}
              onPageRangeChange={setPageRangeInput}
            />
          )}

          {rightTab === 'results' && (
            <ResultsTab
              parsedDoc={activeParsed}
              currentPage={currentPage}
              config={config}
              activeBlockId={activeBlockId}
              hoveredBlockId={hoveredBlockId}
              onHoverBlock={setHoveredBlockId}
              onSelectBlock={handleSelectBlock}
              onOpenConfig={() => setRightTab('configuration')}
            />
          )}

          {rightTab === 'details' && (
            <div className="playground-scroll flex-1 overflow-y-auto p-5 text-xs text-slate-700">
              {!activeParsed ? (
                <p className="py-12 text-center text-slate-400">
                  Run OCR to inspect per-page performance and block diagnostics.
                </p>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">Engine / Model</div>
                      <div className="mt-0.5 font-semibold text-slate-900">{activeParsed.model}</div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">Total Time</div>
                      <div className="mt-0.5 font-semibold text-slate-900">
                        {(activeParsed.durationMs / 1000).toFixed(2)}s
                      </div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="text-[11px] text-slate-500">Total Blocks</div>
                      <div className="mt-0.5 font-semibold text-slate-900">
                        {activeParsed.pages.reduce((s, p) => s + p.blocks.length, 0)}
                      </div>
                    </div>
                  </div>

                  <table className="w-full border-collapse rounded-lg border border-slate-200 text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                        <th className="px-3 py-2 font-semibold">Page</th>
                        <th className="px-3 py-2 font-semibold">Blocks</th>
                        <th className="px-3 py-2 font-semibold">Time</th>
                        <th className="px-3 py-2 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeParsed.pages.map((p) => (
                        <tr key={p.pageNumber} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-medium">Page {p.pageNumber}</td>
                          <td className="px-3 py-2">{p.blocks.length}</td>
                          <td className="px-3 py-2">{p.durationMs}ms</td>
                          <td className="px-3 py-2">
                            {p.warning ? (
                              <span className="text-amber-700">{p.warning}</span>
                            ) : p.blocks.length > 0 ? (
                              <span className="text-emerald-700">OK</span>
                            ) : (
                              <span className="text-slate-400">Skipped</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Sticky Bottom Footer (Datalab Playground style) */}
          <footer className="flex-none border-t border-slate-200 bg-white px-4 py-3">
            <div className="mb-2 flex items-center justify-between text-xs text-slate-600">
              <span className="truncate pr-2">
                {statusText}
                {cacheHit && (
                  <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    cached
                  </span>
                )}
              </span>
              <span className="flex-none font-mono text-[11px] text-slate-500">
                {isRunning || progress > 0 ? `${Math.round(progress * 100)}%` : '100% Local'}
              </span>
            </div>

            {(isRunning || (progress > 0 && progress < 1)) && (
              <div className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-blue-700 transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.round(progress * 100))}%` }}
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={config.skipCache}
                  onChange={(e) => setConfig({ ...config, skipCache: e.target.checked })}
                  className="h-3.5 w-3.5 accent-blue-700"
                />
                <span>Skip cache</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canCompare}
                  onClick={() => setCompareOpen(true)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Compare
                </button>

                {isRunning ? (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-5 py-2 text-xs font-semibold text-white hover:bg-red-700"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!activeTab}
                    onClick={() => void handleRun()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Run
                  </button>
                )}
              </div>
            </div>
          </footer>
        </section>
      </div>

      {compareOpen && canCompare && (
        <CompareModal
          docA={history[0]}
          docB={history[1]}
          pageNumber={currentPage}
          onClose={() => setCompareOpen(false)}
        />
      )}
    </div>
  );
}

export default App;
