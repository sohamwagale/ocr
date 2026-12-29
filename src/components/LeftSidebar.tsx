import { useMemo, useState } from 'react';
import {
  Check,
  Cpu,
  Eye,
  EyeOff,
  Languages,
  Play,
  ScanText,
  Search,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import { tesseractLanguages } from '../lib/tesseract-languages';
import {
  PADDLE_MODELS,
  WHITELIST_PRESETS,
  type OcrEngineType,
  type PaddleBackend,
  type PaddleModelVariant,
} from '../types/ocr';

interface LeftSidebarProps {
  hasFile: boolean;
  totalPages: number;
  engine: OcrEngineType;
  onEngineChange: (engine: OcrEngineType) => void;
  paddleModel: PaddleModelVariant;
  onPaddleModelChange: (model: PaddleModelVariant) => void;
  paddleBackend: PaddleBackend;
  onPaddleBackendChange: (backend: PaddleBackend) => void;
  selectedLangs: string[];
  onToggleLang: (code: string) => void;
  resolution: number;
  onResolutionChange: (val: number) => void;
  binarize: boolean;
  onBinarizeChange: (val: boolean) => void;
  whitelistPreset: string;
  onWhitelistPresetChange: (preset: string) => void;
  customWhitelist: string;
  onCustomWhitelistChange: (val: string) => void;
  pageRangeInput: string;
  onPageRangeChange: (val: string) => void;
  showOverlay: boolean;
  onToggleOverlay: () => void;
  isRunning: boolean;
  progress: number;
  statusText: string;
  onRunOcr: () => void;
  onCancelOcr: () => void;
  hasResults: boolean;
}

const ALL_LANGS = Object.entries(tesseractLanguages);

export function LeftSidebar({
  hasFile,
  totalPages,
  engine,
  onEngineChange,
  paddleModel,
  onPaddleModelChange,
  paddleBackend,
  onPaddleBackendChange,
  selectedLangs,
  onToggleLang,
  resolution,
  onResolutionChange,
  binarize,
  onBinarizeChange,
  whitelistPreset,
  onWhitelistPresetChange,
  customWhitelist,
  onCustomWhitelistChange,
  pageRangeInput,
  onPageRangeChange,
  showOverlay,
  onToggleOverlay,
  isRunning,
  progress,
  statusText,
  onRunOcr,
  onCancelOcr,
  hasResults,
}: LeftSidebarProps) {
  const [langSearch, setLangSearch] = useState('');

  const filteredLangs = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return ALL_LANGS;
    return ALL_LANGS.filter(
      ([code, name]) => name.toLowerCase().includes(q) || code.toLowerCase().includes(q)
    );
  }, [langSearch]);

  return (
    <aside className="flex w-72 flex-none flex-col border-r border-bento-border bg-bento-surface">
      {/* Sidebar header (Tintenfisch-style panel title) */}
      <div className="flex h-11 flex-none items-center gap-2 border-b border-bento-border px-4">
        <SlidersHorizontal className="h-4 w-4 text-indigo-400" />
        <span className="text-[13px] font-semibold text-ink-strong">OCR Settings</span>
      </div>

      {/* Scrollable controls */}
      <div className="scrollbar-on-hover flex-1 space-y-5 overflow-y-auto p-4">
        {/* OCR Engine / Model Selector */}
        <section>
          <label className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-strong uppercase">
            <Cpu className="h-3.5 w-3.5 text-indigo-400" />
            OCR Engine
          </label>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-bento-border-strong bg-bento-bg p-1">
            <button
              type="button"
              onClick={() => onEngineChange('tesseract')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                engine === 'tesseract'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'text-ink-muted hover:bg-bento-hover hover:text-ink-strong'
              }`}
            >
              Tesseract
            </button>
            <button
              type="button"
              onClick={() => onEngineChange('paddleocr')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                engine === 'paddleocr'
                  ? 'bg-indigo-500 text-white shadow-sm'
                  : 'text-ink-muted hover:bg-bento-hover hover:text-ink-strong'
              }`}
            >
              PaddleOCR
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-ink-subtle">
            {engine === 'tesseract'
              ? 'Classic word-level OCR with 100+ languages & whitelists.'
              : 'Deep-learning PP-OCR via ONNX Runtime Web (WASM / WebGPU).'}
          </p>
        </section>

        {engine === 'paddleocr' ? (
          <section className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-strong uppercase">
                PaddleOCR Model
              </label>
              <div className="space-y-1.5">
                {PADDLE_MODELS.map((model) => {
                  const active = paddleModel === model.id;
                  return (
                    <button
                      key={model.id}
                      type="button"
                      onClick={() => onPaddleModelChange(model.id)}
                      className={`flex w-full items-start justify-between rounded-md border px-2.5 py-2 text-left transition ${
                        active
                          ? 'border-indigo-500/70 bg-indigo-500/15 text-ink-strong'
                          : 'border-bento-border bg-bento-bg text-ink hover:border-bento-border-strong'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-semibold">{model.label}</div>
                        <div className="text-[11px] text-ink-subtle">{model.description}</div>
                      </div>
                      {active && <Check className="mt-0.5 h-3.5 w-3.5 flex-none text-indigo-400" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-strong uppercase">
                Compute Backend
              </label>
              <select
                value={paddleBackend}
                onChange={(e) => onPaddleBackendChange(e.target.value as PaddleBackend)}
                className="w-full rounded-md border border-bento-border-strong bg-bento-bg px-2.5 py-1.5 text-xs text-ink-strong focus:border-indigo-500 focus:outline-none"
              >
                <option value="auto">Auto (WebGPU if available, else WASM)</option>
                <option value="webgpu">WebGPU (Fastest on supported GPUs)</option>
                <option value="wasm">WebAssembly (Broadest compatibility)</option>
              </select>
            </div>
          </section>
        ) : (
        /* Languages */
        <section>
          <div className="mb-2 flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-strong uppercase">
              <Languages className="h-3.5 w-3.5 text-indigo-400" />
              Languages
            </label>
            <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[11px] font-medium text-indigo-300">
              {selectedLangs.length} selected
            </span>
          </div>

          {/* Selected pills */}
          {selectedLangs.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {selectedLangs.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onToggleLang(code)}
                  className="inline-flex items-center gap-1 rounded-md border border-indigo-500/40 bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-200 transition hover:bg-indigo-500/25"
                >
                  {code}
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}

          {/* Language search */}
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
            <input
              type="text"
              value={langSearch}
              onChange={(e) => setLangSearch(e.target.value)}
              placeholder="Search 100+ languages..."
              className="w-full rounded-md border border-bento-border-strong bg-bento-bg py-1.5 pr-2.5 pl-8 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="scrollbar-on-hover max-h-40 overflow-y-auto rounded-md border border-bento-border bg-bento-bg p-1">
            {filteredLangs.map(([code, name]) => {
              const checked = selectedLangs.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => onToggleLang(code)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs transition ${
                    checked
                      ? 'bg-indigo-500/20 text-indigo-200'
                      : 'text-ink hover:bg-bento-hover'
                  }`}
                >
                  <span className="truncate">
                    {name}{' '}
                    <span className="text-[10px] text-ink-subtle">({code})</span>
                  </span>
                  {checked && <Check className="h-3.5 w-3.5 flex-none text-indigo-400" />}
                </button>
              );
            })}
            {filteredLangs.length === 0 && (
              <div className="px-2 py-3 text-center text-xs text-ink-subtle">
                No languages match "{langSearch}"
              </div>
            )}
          </div>
        </section>
        )}

        {/* Render resolution / quality */}
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-xs font-semibold tracking-wide text-ink-strong uppercase">
              Scan Quality
            </label>
            <span className="text-xs font-medium text-indigo-300">
              {Math.round(resolution * 72)} DPI
            </span>
          </div>
          <select
            value={resolution}
            onChange={(e) => onResolutionChange(Number(e.target.value))}
            className="w-full rounded-md border border-bento-border-strong bg-bento-bg px-2.5 py-1.5 text-xs text-ink-strong focus:border-indigo-500 focus:outline-none"
          >
            <option value={1.5}>Fast (108 DPI)</option>
            <option value={2}>Balanced (144 DPI — Recommended)</option>
            <option value={2.5}>High (180 DPI)</option>
            <option value={3}>Maximum (216 DPI — Slower)</option>
          </select>
        </section>

        {/* Page range */}
        <section>
          <label className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-strong uppercase">
            Page Range
          </label>
          <input
            type="text"
            value={pageRangeInput}
            onChange={(e) => onPageRangeChange(e.target.value)}
            placeholder={totalPages > 0 ? `All pages (1-${totalPages})` : 'e.g. 1-3, 5'}
            className="w-full rounded-md border border-bento-border-strong bg-bento-bg px-2.5 py-1.5 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-indigo-500 focus:outline-none"
          />
          <p className="mt-1 text-[11px] text-ink-subtle">
            Leave blank to OCR every page in the PDF.
          </p>
        </section>

        {/* Character whitelist (Tesseract only) */}
        {engine === 'tesseract' && (
        <section>
          <label className="mb-1.5 block text-xs font-semibold tracking-wide text-ink-strong uppercase">
            Character Preset
          </label>
          <select
            value={whitelistPreset}
            onChange={(e) => {
              const preset = e.target.value;
              onWhitelistPresetChange(preset);
              if (preset !== 'custom') {
                onCustomWhitelistChange(WHITELIST_PRESETS[preset]?.value ?? '');
              }
            }}
            className="w-full rounded-md border border-bento-border-strong bg-bento-bg px-2.5 py-1.5 text-xs text-ink-strong focus:border-indigo-500 focus:outline-none"
          >
            {Object.entries(WHITELIST_PRESETS).map(([key, item]) => (
              <option key={key} value={key}>
                {item.label}
              </option>
            ))}
            <option value="custom">Custom characters</option>
          </select>

          {whitelistPreset === 'custom' && (
            <input
              type="text"
              value={customWhitelist}
              onChange={(e) => onCustomWhitelistChange(e.target.value)}
              placeholder="Allowed characters..."
              className="mt-2 w-full rounded-md border border-bento-border-strong bg-bento-bg px-2.5 py-1.5 text-xs text-ink-strong placeholder:text-ink-subtle focus:border-indigo-500 focus:outline-none"
            />
          )}
        </section>
        )}

        {/* Preprocessing & Overlay toggles */}
        <section className="space-y-2.5">
          <label className="flex cursor-pointer items-center justify-between rounded-md border border-bento-border bg-bento-bg px-3 py-2 transition hover:border-bento-border-strong">
            <div>
              <div className="text-xs font-medium text-ink-strong">Binarize pages</div>
              <div className="text-[11px] text-ink-subtle">High-contrast B&amp;W for faint scans</div>
            </div>
            <input
              type="checkbox"
              checked={binarize}
              onChange={(e) => onBinarizeChange(e.target.checked)}
              className="h-4 w-4 accent-indigo-500"
            />
          </label>

          {hasResults && (
            <button
              type="button"
              onClick={onToggleOverlay}
              className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-xs font-medium transition ${
                showOverlay
                  ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-200'
                  : 'border-bento-border bg-bento-bg text-ink hover:border-bento-border-strong'
              }`}
            >
              <span className="flex items-center gap-2">
                {showOverlay ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                OCR Box Overlay
              </span>
              <span className="text-[10px] uppercase">{showOverlay ? 'On' : 'Off'}</span>
            </button>
          )}
        </section>
      </div>

      {/* Bottom Action Area */}
      <div className="flex-none border-t border-bento-border bg-bento-bg/60 p-4">
        {(isRunning || progress > 0) && (
          <div className="mb-3">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="truncate pr-2 text-ink">{statusText}</span>
              <span className="font-semibold text-indigo-300">{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-bento-border">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all duration-200"
                style={{ width: `${Math.min(100, Math.round(progress * 100))}%` }}
              />
            </div>
          </div>
        )}

        {isRunning ? (
          <button
            type="button"
            onClick={onCancelOcr}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-500/15 px-4 py-2.5 text-sm font-semibold text-red-300 transition hover:bg-red-500/25"
          >
            <Square className="h-4 w-4 fill-current" />
            Cancel OCR
          </button>
        ) : (
          <button
            type="button"
            disabled={!hasFile || (engine === 'tesseract' && selectedLangs.length === 0)}
            onClick={onRunOcr}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {hasResults ? <ScanText className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
            {hasResults ? 'Re-run OCR' : `Run ${engine === 'paddleocr' ? 'PaddleOCR' : 'OCR'}`}
          </button>
        )}
      </div>
    </aside>
  );
}
