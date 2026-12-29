import { Check, FileText, Layers, Plus, Upload, X } from 'lucide-react';
import type { ParsedDocument } from '../types/schema';

export interface OpenDocTab {
  id: string;
  fileName: string;
  bytes: Uint8Array;
  pageCount: number;
  parsed?: ParsedDocument;
}

interface CompareModalProps {
  docA: ParsedDocument;
  docB: ParsedDocument;
  pageNumber: number;
  onClose: () => void;
}

export function CompareModal({ docA, docB, pageNumber, onClose }: CompareModalProps) {
  const blocksA = docA.pages.find((p) => p.pageNumber === pageNumber)?.blocks ?? [];
  const blocksB = docB.pages.find((p) => p.pageNumber === pageNumber)?.blocks ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-6 backdrop-blur-[2px]">
      <div className="flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-blue-700" />
            <h2 className="text-sm font-bold text-slate-900">
              Compare Runs — Page {pageNumber}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-2 divide-x divide-slate-200 overflow-hidden">
          {[docA, docB].map((doc, idx) => {
            const blocks = idx === 0 ? blocksA : blocksB;
            return (
              <div key={`${doc.engine}-${idx}`} className="flex min-h-0 flex-col">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs">
                  <span className="font-semibold text-slate-900">{doc.model}</span>
                  <span className="text-slate-500">
                    {blocks.length} blocks • {(doc.durationMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <div className="playground-scroll flex-1 space-y-2 overflow-y-auto p-4 text-xs text-slate-800">
                  {blocks.map((b) => (
                    <div key={b.id} className="rounded border border-slate-200 bg-white p-2.5">
                      <div className="mb-1 text-[10px] font-bold text-slate-500 uppercase">
                        {b.block_type}
                      </div>
                      <p className="whitespace-pre-wrap leading-relaxed">{b.text}</p>
                    </div>
                  ))}
                  {blocks.length === 0 && (
                    <p className="py-8 text-center text-slate-400">No blocks on this page.</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface FileTabsProps {
  tabs: OpenDocTab[];
  activeTabId: string | null;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onAdd: () => void;
}

export function FileTabs({ tabs, activeTabId, onSelect, onClose, onAdd }: FileTabsProps) {
  return (
    <div className="flex h-10 flex-none items-center justify-between border-b border-slate-200 bg-white px-2">
      <div className="playground-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              onClick={() => onSelect(tab.id)}
              className={`group flex max-w-[240px] cursor-pointer items-center gap-1.5 rounded-t-md border-b-2 px-2.5 py-1.5 text-xs transition ${
                active
                  ? 'border-slate-900 bg-slate-50 font-semibold text-slate-900'
                  : 'border-transparent text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.parsed ? (
                <Check className="h-3.5 w-3.5 flex-none text-emerald-600" />
              ) : (
                <FileText className="h-3.5 w-3.5 flex-none text-slate-400" />
              )}
              <span className="truncate">{tab.fileName}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose(tab.id);
                }}
                className="ml-1 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onAdd}
        title="Open PDF"
        className="ml-2 flex h-7 w-7 flex-none items-center justify-center rounded-md text-slate-600 hover:bg-slate-100"
      >
        {tabs.length === 0 ? <Upload className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}
      </button>
    </div>
  );
}
