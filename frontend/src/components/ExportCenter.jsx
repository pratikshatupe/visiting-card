import { useEffect, useMemo, useState } from 'react';
import { EXPORT_FORMATS } from '../services/exporters';

const SCOPES = [
  { id: 'all', label: 'All Cards', help: 'Every card in your library' },
  { id: 'selected', label: 'Selected', help: 'Only the cards you checked' },
  { id: 'filtered', label: 'Filtered', help: 'Matches your current filters' },
  { id: 'today', label: 'Today', help: 'Saved today' },
  { id: 'week', label: 'This Week', help: 'Saved in the last 7 days' },
  { id: 'month', label: 'This Month', help: 'Saved in the current month' },
];

const HISTORY_KEY = 'vcs.exportHistory.v1';
const HISTORY_LIMIT = 8;

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveHistory(items) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_LIMIT)));
  } catch {
    /* localStorage may be unavailable */
  }
}

function inToday(d) {
  const date = new Date(d);
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}
function inThisWeek(d) {
  const date = new Date(d);
  const now = new Date();
  return now.getTime() - date.getTime() <= 7 * 24 * 60 * 60 * 1000 && date.getTime() <= now.getTime();
}
function inThisMonth(d) {
  const date = new Date(d);
  const now = new Date();
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
}

export function scopeCards({ scope, allCards, filteredCards, selectedIds }) {
  switch (scope) {
    case 'selected':
      return allCards.filter((c) => selectedIds.has(c._id));
    case 'filtered':
      return filteredCards;
    case 'today':
      return allCards.filter((c) => inToday(c.createdAt));
    case 'week':
      return allCards.filter((c) => inThisWeek(c.createdAt));
    case 'month':
      return allCards.filter((c) => inThisMonth(c.createdAt));
    case 'all':
    default:
      return allCards;
  }
}

function FormatIcon({ kind }) {
  const cls = 'h-5 w-5';
  switch (kind) {
    case 'sheet':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <path d="M4 4h16v16H4z" stroke="currentColor" strokeWidth="1.6" />
          <path d="M4 9h16M4 14h16M9 4v16M15 4v16" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'pdf':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <path d="M6 3h8l4 4v14H6z" stroke="currentColor" strokeWidth="1.6" />
          <path d="M14 3v4h4" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 14h2a1.5 1.5 0 100-3H8v6M14 17v-6h1.5a2 2 0 010 4H14" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'doc':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <path d="M6 3h8l4 4v14H6z" stroke="currentColor" strokeWidth="1.6" />
          <path d="M14 3v4h4" stroke="currentColor" strokeWidth="1.6" />
          <path d="M9 13l1.4 5L12 14l1.6 4 1.4-5" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      );
    case 'csv':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <path d="M4 5h16v14H4z" stroke="currentColor" strokeWidth="1.6" />
          <path d="M4 10h16M10 5v14M15 5v14" stroke="currentColor" strokeWidth="1.3" />
        </svg>
      );
    case 'code':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <path d="M9 7l-5 5 5 5M15 7l5 5-5 5M13 5l-2 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'zip':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <path d="M6 3h12v18H6z" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 3v3M12 8v2M12 12v2M12 16v3" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );
    case 'contact':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <path d="M4 4h16v16H4z" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="12" cy="11" r="3" stroke="currentColor" strokeWidth="1.4" />
          <path d="M7 18c1-2 3-3 5-3s4 1 5 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'txt':
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" className={cls} aria-hidden="true">
          <path d="M6 3h8l4 4v14H6z" stroke="currentColor" strokeWidth="1.6" />
          <path d="M14 3v4h4" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 13h8M8 16h8M8 10h4" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
  }
}

function DownloadIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 4v12m0 0l-4-4m4 4l4-4M5 20h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ExportIcon({ className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M12 16V4m0 0L8 8m4-4l4 4M5 16v3a1 1 0 001 1h12a1 1 0 001-1v-3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M5 12l4 4 10-10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CloseIcon({ className = 'h-4 w-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function relativeTime(ts) {
  const diff = (Date.now() - ts) / 1000;
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export default function ExportCenter({
  allCards,
  filteredCards,
  selectedIds,
  onClearSelection,
}) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState('all');
  const [history, setHistory] = useState(() => loadHistory());
  const [progress, setProgress] = useState(null); // { format, percent, message, status }
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (selectedIds.size > 0 && scope === 'all') setScope('selected');
  }, [selectedIds.size]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const scopedCards = useMemo(
    () => scopeCards({ scope, allCards, filteredCards, selectedIds }),
    [scope, allCards, filteredCards, selectedIds],
  );

  function showToast(kind, text) {
    setToast({ kind, text, id: Date.now() });
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(null), 5000);
  }

  function pushHistory(entry) {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, HISTORY_LIMIT);
      saveHistory(next);
      return next;
    });
  }

  async function handleExport(format) {
    if (scopedCards.length === 0) {
      showToast('error', 'No cards match the selected scope. Pick another scope or upload some cards first.');
      return;
    }
    setProgress({ format: format.id, percent: 0, message: 'Starting…', status: 'running', label: format.label });
    try {
      const result = await format.run(scopedCards, {}, (percent, message) => {
        setProgress((p) => (p ? { ...p, percent, message } : p));
      });
      setProgress((p) => p && { ...p, percent: 100, message: 'Completed', status: 'success' });
      showToast(
        'success',
        `Exported ${scopedCards.length} card${scopedCards.length === 1 ? '' : 's'} as ${format.label} · ${result.size}`,
      );
      pushHistory({
        id: `${format.id}-${Date.now()}`,
        format: format.id,
        label: format.label,
        filename: result.filename,
        size: result.size,
        count: scopedCards.length,
        scope,
        ts: Date.now(),
      });
      window.setTimeout(() => setProgress(null), 1400);
    } catch (err) {
      console.error('[export] failed', err);
      setProgress((p) => p && { ...p, message: err.message || 'Export failed', status: 'error' });
      showToast('error', `Export failed: ${err.message || 'unknown error'}`);
      window.setTimeout(() => setProgress(null), 4000);
    }
  }

  function clearHistory() {
    setHistory([]);
    saveHistory([]);
  }

  return (
    <>
      {/* Export Center summary bar */}
      <section className="card-shadow rounded-2xl border border-line bg-white">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow-md shadow-blue-500/25">
              <ExportIcon className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-display text-2xl text-ink leading-tight">Export Center</h2>
              <p className="text-sm text-ink-mute">
                Download your contacts in any format — Excel, PDF, Word, CSV, vCard, and more.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3 rounded-xl border border-line bg-paper-2/40 px-4 py-2">
              <div className="text-xs uppercase tracking-wider text-ink-mute">Library</div>
              <div className="text-lg font-semibold text-ink leading-none">{allCards.length}</div>
              <div className="h-6 w-px bg-line" />
              <div className="text-xs uppercase tracking-wider text-ink-mute">Selected</div>
              <div className="text-lg font-semibold text-ink leading-none">{selectedIds.size}</div>
            </div>

            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-700 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/30 transition hover:from-blue-700 hover:to-indigo-800 active:scale-[0.98]"
            >
              <DownloadIcon className="h-4 w-4" />
              Export Data
            </button>
          </div>
        </div>

        {history.length > 0 && (
          <div className="border-t border-line-soft px-5 py-3 sm:px-6">
            <div className="flex items-center justify-between gap-3 pb-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">
                Recent exports
              </div>
              <button
                type="button"
                onClick={clearHistory}
                className="text-xs text-ink-mute underline-offset-4 hover:text-ink hover:underline"
              >
                Clear history
              </button>
            </div>
            <ul className="flex flex-wrap gap-2">
              {history.map((h) => (
                <li
                  key={h.id}
                  className="inline-flex items-center gap-2 rounded-full border border-line bg-paper-2/40 px-3 py-1 text-xs text-ink-soft"
                  title={`${h.filename} · ${h.size}`}
                >
                  <span className="font-semibold text-ink">{h.label}</span>
                  <span className="text-ink-mute">{h.count} cards</span>
                  <span className="text-ink-mute">·</span>
                  <span className="text-ink-mute">{h.size}</span>
                  <span className="text-ink-mute">·</span>
                  <span className="text-ink-mute">{relativeTime(h.ts)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Modal */}
      {open && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !progress) setOpen(false);
          }}
        >
          <div className="relative max-h-[92vh] w-full max-w-4xl overflow-hidden rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl">
            <header className="flex items-center justify-between gap-4 border-b border-line bg-gradient-to-r from-blue-600 to-indigo-700 px-6 py-5 text-white">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15">
                  <ExportIcon />
                </div>
                <div>
                  <h3 className="text-lg font-semibold">Export Data</h3>
                  <p className="text-xs text-blue-100">
                    Choose a scope and a format — your file will download automatically.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !progress && setOpen(false)}
                className="rounded-full p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
                disabled={!!progress && progress.status === 'running'}
                aria-label="Close"
              >
                <CloseIcon className="h-5 w-5" />
              </button>
            </header>

            <div className="max-h-[78vh] overflow-y-auto px-6 py-5">
              {/* Scope */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h4 className="text-sm font-semibold uppercase tracking-wider text-ink-mute">
                    Scope
                  </h4>
                  <span className="text-xs text-ink-mute">
                    {scopedCards.length} card{scopedCards.length === 1 ? '' : 's'} will be exported
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  {SCOPES.map((s) => {
                    const count = scopeCards({
                      scope: s.id,
                      allCards,
                      filteredCards,
                      selectedIds,
                    }).length;
                    const active = scope === s.id;
                    const disabled = s.id === 'selected' && selectedIds.size === 0;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setScope(s.id)}
                        className={`group flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-left transition ${
                          active
                            ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-200'
                            : 'border-line bg-white hover:border-blue-300 hover:bg-blue-50/40'
                        } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-ink">{s.label}</div>
                          <div className="text-xs text-ink-mute">{s.help}</div>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            active ? 'bg-blue-600 text-white' : 'bg-paper-2 text-ink-mute'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {scope === 'selected' && selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={onClearSelection}
                    className="mt-2 text-xs text-blue-700 underline-offset-4 hover:underline"
                  >
                    Clear selection ({selectedIds.size})
                  </button>
                )}
              </div>

              {/* Formats */}
              <div className="mt-6">
                <h4 className="mb-3 text-sm font-semibold uppercase tracking-wider text-ink-mute">
                  Format
                </h4>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {EXPORT_FORMATS.map((f) => {
                    const busy = progress?.format === f.id && progress?.status === 'running';
                    return (
                      <button
                        key={f.id}
                        type="button"
                        disabled={!!progress}
                        onClick={() => handleExport(f)}
                        className="group flex items-center gap-3 rounded-xl border border-line bg-white p-4 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
                            busy
                              ? 'bg-blue-600 text-white'
                              : 'bg-blue-50 text-blue-700 group-hover:bg-blue-600 group-hover:text-white'
                          } transition`}
                        >
                          <FormatIcon kind={f.icon} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <div className="text-sm font-semibold text-ink">{f.label}</div>
                            <span className="rounded bg-paper-2 px-1.5 py-0.5 text-[10px] font-mono text-ink-mute">
                              {f.ext}
                            </span>
                          </div>
                          <div className="truncate text-xs text-ink-mute">{f.desc}</div>
                        </div>
                        <DownloadIcon className="h-4 w-4 text-ink-mute group-hover:text-blue-700" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Progress */}
              {progress && (
                <div
                  className={`mt-6 rounded-xl border p-4 ${
                    progress.status === 'success'
                      ? 'border-emerald-200 bg-emerald-50'
                      : progress.status === 'error'
                        ? 'border-red-200 bg-red-50'
                        : 'border-blue-200 bg-blue-50'
                  }`}
                  role="status"
                  aria-live="polite"
                >
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      {progress.status === 'success' ? (
                        <CheckIcon className="h-4 w-4 text-emerald-600" />
                      ) : progress.status === 'error' ? (
                        <span className="text-red-600 font-bold">!</span>
                      ) : (
                        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                      )}
                      <span className="font-semibold text-ink">{progress.label}</span>
                      <span className="text-ink-mute">— {progress.message}</span>
                    </div>
                    <span className="font-mono text-xs text-ink-mute">{progress.percent}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-white/70">
                    <div
                      className={`h-full transition-all duration-300 ${
                        progress.status === 'error'
                          ? 'bg-red-500'
                          : progress.status === 'success'
                            ? 'bg-emerald-500'
                            : 'bg-gradient-to-r from-blue-500 to-indigo-600'
                      }`}
                      style={{ width: `${progress.percent}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <footer className="flex items-center justify-between border-t border-line bg-paper-2/40 px-6 py-3 text-xs text-ink-mute">
              <span>Tip: hold Shift while clicking the row checkbox to select a range.</span>
              <button
                type="button"
                disabled={!!progress && progress.status === 'running'}
                onClick={() => setOpen(false)}
                className="rounded-full border border-line bg-white px-4 py-1.5 text-sm text-ink-soft hover:bg-paper-2 disabled:opacity-40"
              >
                Done
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex max-w-md items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl backdrop-blur ${
            toast.kind === 'success'
              ? 'border-emerald-300 bg-emerald-50/95 text-emerald-900'
              : 'border-red-300 bg-red-50/95 text-red-800'
          }`}
          role="status"
        >
          <div
            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${
              toast.kind === 'success' ? 'bg-emerald-600' : 'bg-red-600'
            }`}
          >
            {toast.kind === 'success' ? (
              <CheckIcon className="h-3 w-3" />
            ) : (
              <CloseIcon className="h-3 w-3" />
            )}
          </div>
          <div className="min-w-0">
            <div className="font-semibold">
              {toast.kind === 'success' ? 'Export complete' : 'Export failed'}
            </div>
            <div className="text-sm">{toast.text}</div>
          </div>
        </div>
      )}
    </>
  );
}
