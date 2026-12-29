import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Layers,
  ScrollText,
  Terminal,
} from 'lucide-react';
import type { PageOcrResult } from '../types/ocr';

export type RightTab = 'pages' | 'text' | 'logs';

interface RightSidebarProps {
  activeTab: RightTab;
  onTabChange: (tab: RightTab) => void;
  totalPages: number;
  currentPage: number;
  thumbnails: Record<number, string>;
  ocrPages: Record<number, PageOcrResult>;
  fullText: string;
  logs: string[];
  onJumpToPage: (pageNumber: number) => void;
  fileName: string;
}

export function RightSidebar({
  activeTab,
  onTabChange,
  totalPages,
  currentPage,
  thumbnails,
  ocrPages,
  fullText,
  logs,
  onJumpToPage,
  fileName,
}: RightSidebarProps) {
  const [textScope, setTextScope] = useState<'page' | 'all'>('page');
  const [copied, setCopied] = useState(false);

  const displayedText =
    textScope === 'page'
      ? ocrPages[currentPage]?.text?.trim() || ''
      : fullText;

  const handleCopy = async () => {
    if (!displayedText) return;
    await navigator.clipboard.writeText(displayedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadTxt = () => {
    if (!displayedText) return;
    const blob = new Blob([displayedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const base = fileName.replace(/\.pdf$/i, '') || 'document';
    a.download =
      textScope === 'page' ? `${base}-page-${currentPage}.txt` : `${base}-ocr.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-none">
      {/* Right Dock Panel (Tintenfisch-style) */}
      <aside className="flex w-72 flex-col border-l border-bento-border bg-bento-surface">
        <div className="flex h-11 flex-none items-center justify-between border-b border-bento-border px-4">
          <span className="text-[13px] font-semibold text-ink-strong">
            {activeTab === 'pages' && 'Pages'}
            {activeTab === 'text' && 'Extracted Text'}
            {activeTab === 'logs' && 'Activity Log'}
          </span>
          {activeTab === 'pages' && totalPages > 0 && (
            <span className="text-xs text-ink-muted">
              {currentPage} / {totalPages}
            </span>
          )}
        </div>

        {/* Pages Tab */}
        {activeTab === 'pages' && (
          <div className="scrollbar-on-hover flex-1 space-y-3 overflow-y-auto p-3">
            {totalPages === 0 ? (
              <div className="py-12 text-center text-xs text-ink-subtle">
                Open a PDF to browse pages.
              </div>
            ) : (
              Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                const isActive = pageNum === currentPage;
                const ocr = ocrPages[pageNum];
                const thumb = thumbnails[pageNum];
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => onJumpToPage(pageNum)}
                    className={`group flex w-full flex-col items-center rounded-lg border p-2 transition ${
                      isActive
                        ? 'border-indigo-500 bg-indigo-500/12'
                        : 'border-transparent hover:border-bento-border-strong hover:bg-bento-hover/50'
                    }`}
                  >
                    <div className="relative w-full overflow-hidden rounded-[2px] bg-white shadow-md">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={`Page ${pageNum}`}
                          className="block w-full object-contain"
                        />
                      ) : (
                        <div className="flex aspect-[3/4] w-full items-center justify-center bg-bento-bg text-[11px] text-ink-subtle">
                          Page {pageNum}
                        </div>
                      )}
                      {ocr && (
                        <span
                          title={`${ocr.wordCount} words (${ocr.confidence}% confidence)`}
                          className="absolute top-1.5 right-1.5 rounded bg-indigo-600/95 px-1.5 py-0.5 text-[10px] font-semibold text-white shadow"
                        >
                          OCR
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex w-full items-center justify-between px-0.5 text-[11px]">
                      <span className={isActive ? 'font-semibold text-indigo-300' : 'text-ink-muted'}>
                        Page {pageNum}
                      </span>
                      {ocr && <span className="text-ink-subtle">{ocr.wordCount} w</span>}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* Extracted Text Tab */}
        {activeTab === 'text' && (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-none items-center justify-between gap-2 border-b border-bento-border px-3 py-2">
              <div className="flex rounded-md border border-bento-border-strong bg-bento-bg p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTextScope('page')}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    textScope === 'page'
                      ? 'bg-indigo-500 text-white'
                      : 'text-ink-muted hover:text-ink-strong'
                  }`}
                >
                  Page {currentPage}
                </button>
                <button
                  type="button"
                  onClick={() => setTextScope('all')}
                  className={`rounded px-2 py-0.5 font-medium transition ${
                    textScope === 'all'
                      ? 'bg-indigo-500 text-white'
                      : 'text-ink-muted hover:text-ink-strong'
                  }`}
                >
                  All Pages
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!displayedText}
                  onClick={handleCopy}
                  title="Copy text"
                  className="rounded p-1.5 text-ink-muted transition hover:bg-bento-hover hover:text-ink-strong disabled:opacity-30"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  disabled={!displayedText}
                  onClick={handleDownloadTxt}
                  title="Download .txt"
                  className="rounded p-1.5 text-ink-muted transition hover:bg-bento-hover hover:text-ink-strong disabled:opacity-30"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="scrollbar-on-hover flex-1 overflow-y-auto p-3">
              {displayedText ? (
                <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-ink">
                  {displayedText}
                </pre>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-xs text-ink-subtle">
                  <FileText className="h-6 w-6 opacity-40" />
                  <span>Run OCR to extract searchable text from this PDF.</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Activity Logs Tab */}
        {activeTab === 'logs' && (
          <div className="scrollbar-on-hover flex-1 overflow-y-auto bg-bento-bg/50 p-3 font-mono text-[11px] leading-relaxed text-ink-muted">
            {logs.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-center font-sans text-xs text-ink-subtle">
                <Terminal className="h-6 w-6 opacity-40" />
                <span>OCR progress logs will appear here.</span>
              </div>
            ) : (
              logs.map((entry, idx) => (
                <div key={idx} className="border-b border-bento-border/50 py-1">
                  {entry}
                </div>
              ))
            )}
          </div>
        )}
      </aside>

      {/* Slim Right Icon Rail (Tintenfisch-style) */}
      <nav className="flex w-12 flex-none flex-col items-center gap-2 border-l border-bento-border bg-bento-bg py-3">
        <button
          type="button"
          title="Pages"
          onClick={() => onTabChange('pages')}
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
            activeTab === 'pages'
              ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
              : 'text-ink-muted hover:bg-bento-surface hover:text-ink-strong'
          }`}
        >
          <Layers className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Extracted Text"
          onClick={() => onTabChange('text')}
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
            activeTab === 'text'
              ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
              : 'text-ink-muted hover:bg-bento-surface hover:text-ink-strong'
          }`}
        >
          <ScrollText className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Activity Log"
          onClick={() => onTabChange('logs')}
          className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
            activeTab === 'logs'
              ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
              : 'text-ink-muted hover:bg-bento-surface hover:text-ink-strong'
          }`}
        >
          <Terminal className="h-4 w-4" />
        </button>
      </nav>
    </div>
  );
}
