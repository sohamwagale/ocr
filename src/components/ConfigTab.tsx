import { useMemo, useState } from 'react';
import { Check, Cpu, Search, X } from 'lucide-react';
import {
  PADDLE_MODELS,
  WHITELIST_PRESETS,
  type EngineConfig,
  type OcrEngineId,
  type PaddleBackend,
  type PaddleModelVariant,
} from '../types/schema';
import { tesseractLanguages } from '../lib/tesseract-languages';

interface ConfigTabProps {
  config: EngineConfig;
  onChange: (next: EngineConfig) => void;
  totalPages: number;
  pageRangeInput: string;
  onPageRangeChange: (val: string) => void;
}

const ALL_LANGS = Object.entries(tesseractLanguages);

export function ConfigTab({
  config,
  onChange,
  totalPages,
  pageRangeInput,
  onPageRangeChange,
}: ConfigTabProps) {
  const [langSearch, setLangSearch] = useState('');
  const [whitelistPreset, setWhitelistPreset] = useState('none');

  const filteredLangs = useMemo(() => {
    const q = langSearch.trim().toLowerCase();
    if (!q) return ALL_LANGS;
    return ALL_LANGS.filter(
      ([code, name]) => name.toLowerCase().includes(q) || code.toLowerCase().includes(q)
    );
  }, [langSearch]);

  const setEngine = (engine: OcrEngineId) => onChange({ ...config, engine });

  const toggleLang = (code: string) => {
    const exists = config.tesseractLangs.includes(code);
    const next = exists
      ? config.tesseractLangs.filter((l) => l !== code)
      : [...config.tesseractLangs, code];
    onChange({ ...config, tesseractLangs: next });
  };

  return (
    <div className="playground-scroll flex-1 space-y-6 overflow-y-auto p-5">
      {/* Engine selector cards */}
      <section>
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
            <Cpu className="h-3.5 w-3.5" />
            OCR Engine (100% Browser)
          </h3>
        </div>

        <div className="space-y-2">
          {(
            [
              {
                id: 'paddle-js',
                title: 'PaddleOCR (PP-OCRv5 / v6)',
                desc: 'Fast, lightweight ONNX Runtime Web. Runs on any laptop with smart block/table grouping.',
                badge: 'Recommended',
              },
              {
                id: 'tesseract',
                title: 'Tesseract.js',
                desc: 'Classic WASM OCR with 100+ languages and custom character whitelists.',
                badge: '100+ Langs',
              },
            ] as Array<{ id: OcrEngineId; title: string; desc: string; badge: string }>
          ).map((item) => {
            const active = config.engine === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setEngine(item.id)}
                className={`flex w-full items-start justify-between rounded-lg border p-3 text-left transition ${
                  active
                    ? 'border-blue-600 bg-blue-50/50 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="pr-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{item.title}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                      {item.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.desc}</p>
                </div>
                <span
                  className={`mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-full border ${
                    active ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'
                  }`}
                >
                  {active && <Check className="h-3 w-3" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* PaddleOCR options */}
      {config.engine === 'paddle-js' && (
        <section className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Model Variant
            </label>
            <div className="grid grid-cols-1 gap-1.5">
              {PADDLE_MODELS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChange({ ...config, paddleModel: m.id as PaddleModelVariant })}
                  className={`flex items-center justify-between rounded-md border px-3 py-2 text-left text-xs transition ${
                    config.paddleModel === m.id
                      ? 'border-blue-600 bg-white font-semibold text-blue-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  <span>{m.label}</span>
                  <span className="text-[11px] font-normal text-slate-500">{m.description}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Compute Backend
            </label>
            <select
              value={config.paddleBackend}
              onChange={(e) =>
                onChange({ ...config, paddleBackend: e.target.value as PaddleBackend })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-600 focus:outline-none"
            >
              <option value="auto">Auto (WebGPU if supported, else WASM)</option>
              <option value="webgpu">WebGPU (Fastest on supported GPUs)</option>
              <option value="wasm">WebAssembly (Broadest compatibility)</option>
            </select>
          </div>
        </section>
      )}

      {/* Tesseract options */}
      {config.engine === 'tesseract' && (
        <section className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700">Languages</label>
            <span className="text-[11px] text-slate-500">
              {config.tesseractLangs.length} selected
            </span>
          </div>
          {config.tesseractLangs.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {config.tesseractLangs.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleLang(code)}
                  className="inline-flex items-center gap-1 rounded bg-blue-100 px-2 py-0.5 text-[11px] font-medium text-blue-800 hover:bg-blue-200"
                >
                  {code}
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={langSearch}
              onChange={(e) => setLangSearch(e.target.value)}
              placeholder="Search languages..."
              className="w-full rounded-md border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>
          <div className="playground-scroll max-h-36 overflow-y-auto rounded-md border border-slate-200 bg-white p-1">
            {filteredLangs.map(([code, name]) => {
              const checked = config.tesseractLangs.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => toggleLang(code)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs ${
                    checked ? 'bg-blue-50 font-medium text-blue-700' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="truncate">
                    {name} <span className="text-[10px] text-slate-400">({code})</span>
                  </span>
                  {checked && <Check className="h-3.5 w-3.5 text-blue-600" />}
                </button>
              );
            })}
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Character Whitelist Preset
            </label>
            <select
              value={whitelistPreset}
              onChange={(e) => {
                const k = e.target.value;
                setWhitelistPreset(k);
                onChange({ ...config, tesseractWhitelist: WHITELIST_PRESETS[k]?.value ?? '' });
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
            >
              {Object.entries(WHITELIST_PRESETS).map(([k, item]) => (
                <option key={k} value={k}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </section>
      )}

      {/* Common PDF rendering options */}
      <section className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Scan Quality</label>
          <select
            value={config.resolution}
            onChange={(e) => onChange({ ...config, resolution: Number(e.target.value) })}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
          >
            <option value={1.5}>Fast (108 DPI)</option>
            <option value={2}>Balanced (144 DPI)</option>
            <option value={2.5}>High (180 DPI)</option>
            <option value={3}>Max (216 DPI)</option>
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-700">Page Range</label>
          <input
            type="text"
            value={pageRangeInput}
            onChange={(e) => onPageRangeChange(e.target.value)}
            placeholder={totalPages > 0 ? `All (1-${totalPages})` : 'e.g. 1-3, 5'}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
          />
        </div>
      </section>

      <div className="space-y-2">
        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-xs font-semibold text-slate-800">Auto-rotate sideways pages</div>
            <div className="text-[11px] text-slate-500">
              Detects 90°/270° rotated ledger scans and turns them upright before OCR
            </div>
          </div>
          <input
            type="checkbox"
            checked={config.autoRotate}
            onChange={(e) => onChange({ ...config, autoRotate: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
          <div>
            <div className="text-xs font-semibold text-slate-800">Binarize pages (high contrast)</div>
            <div className="text-[11px] text-slate-500">Helpful for faded or noisy scanned documents</div>
          </div>
          <input
            type="checkbox"
            checked={config.binarize}
            onChange={(e) => onChange({ ...config, binarize: e.target.checked })}
            className="h-4 w-4 accent-blue-600"
          />
        </label>
      </div>
    </div>
  );
}
