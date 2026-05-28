import { useState } from 'react';
import CardUploader from './components/CardUploader';
import CardList from './components/CardList';

export default function App() {
  const [reloadKey, setReloadKey] = useState(0);

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-6 py-8 sm:px-10 sm:py-12">
      <header className="mb-8 flex flex-col gap-4 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-lg font-extrabold text-white shadow-lg shadow-blue-500/30">
            VC
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-blue-700">
              Smart Business Contact Management
            </p>
            <h1 className="font-display mt-0.5 text-3xl leading-tight text-ink sm:text-4xl">
              Visiting Card <span className="italic">Scanner</span>
            </h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="mailto:support@company.com"
            className="hidden rounded-full border border-line bg-white px-4 py-1.5 text-sm text-ink-soft hover:border-blue-300 hover:text-blue-700 sm:inline-flex"
          >
            Support
          </a>
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Local OCR
          </span>
        </div>
      </header>

      <main className="space-y-10">
        <CardUploader onUploaded={() => setReloadKey((k) => k + 1)} />
        <CardList reloadKey={reloadKey} />
      </main>

      <footer className="mt-16 border-t border-line pt-8">
        <div className="grid gap-6 text-sm sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 text-xs font-extrabold text-white">
                VC
              </div>
              <div className="font-semibold text-ink">Visiting Card Scanner</div>
            </div>
            <p className="mt-2 text-ink-mute">
              Smart Business Contact Management. Scan, organize, and export business
              cards as Excel, PDF, Word, CSV, and more.
            </p>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">
              Contact
            </div>
            <a
              href="mailto:support@company.com"
              className="mt-2 block text-ink-soft hover:text-blue-700"
            >
              support@company.com
            </a>
            <a
              href="https://www.company.com"
              target="_blank"
              rel="noreferrer"
              className="mt-1 block text-ink-soft hover:text-blue-700"
            >
              www.company.com
            </a>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">
              Built with
            </div>
            <p className="mt-2 text-ink-mute">
              Vite · React · Tailwind v4 · Express · MongoDB · Tesseract.js OCR
            </p>
          </div>
        </div>
        <div className="mt-6 border-t border-line-soft pt-4 text-center text-xs text-ink-mute">
          © {new Date().getFullYear()} Visiting Card Scanner · Smart Business Contact Management
        </div>
      </footer>
    </div>
  );
}
