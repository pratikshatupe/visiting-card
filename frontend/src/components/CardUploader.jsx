import { useRef, useState } from 'react';
import { uploadCards } from '../api';

const ACCEPT = 'image/jpeg,image/png,image/webp';

export default function CardUploader({ onUploaded }) {
  const inputRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function addFiles(incoming) {
    const list = Array.from(incoming)
      .filter((f) => ACCEPT.split(',').includes(f.type))
      .slice(0, 10);
    if (list.length === 0) return;

    setFiles(list);
    setPreviews(list.map((f) => ({ name: f.name, url: URL.createObjectURL(f) })));
    setError(null);
  }

  function reset() {
    setFiles([]);
    previews.forEach((p) => URL.revokeObjectURL(p.url));
    setPreviews([]);
    if (inputRef.current) inputRef.current.value = '';
  }

  async function handleUpload() {
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await uploadCards(files);
      reset();
      onUploaded?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function onDrop(e) {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  }

  return (
    <section className="space-y-5">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
        className={`dashed-frame cursor-pointer rounded-2xl bg-paper-2/40 px-8 py-14 text-center transition
          ${dragOver ? 'bg-accent-tint/60' : 'hover:bg-paper-2/70'}`}
      >
        <p className="font-display text-3xl text-ink">Drop visiting cards here</p>
        <p className="mt-2 text-ink-mute">
          or <span className="text-accent underline underline-offset-4">browse files</span> — JPG, PNG, WEBP · up to 10 at a time
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          onChange={(e) => addFiles(e.target.files)}
        />
      </div>

      {previews.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3">
            {previews.map((p) => (
              <figure
                key={p.url}
                className="card-shadow w-28 overflow-hidden rounded-lg border border-line bg-white"
              >
                <img src={p.url} alt={p.name} className="h-20 w-full object-cover" />
                <figcaption className="truncate px-2 py-1 text-xs text-ink-mute">
                  {p.name}
                </figcaption>
              </figure>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleUpload}
              disabled={busy}
              className="rounded-full bg-ink px-6 py-2.5 text-paper transition hover:bg-accent disabled:opacity-50"
            >
              {busy ? 'Reading cards…' : `Upload ${files.length} card${files.length > 1 ? 's' : ''}`}
            </button>
            <button
              type="button"
              onClick={reset}
              disabled={busy}
              className="rounded-full border border-line px-5 py-2.5 text-ink-soft hover:bg-paper-2 disabled:opacity-50"
            >
              Clear
            </button>
            {busy && (
              <span className="text-sm text-ink-mute">
                Running Tesseract.js OCR — extracting names, phones, emails…
              </span>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
