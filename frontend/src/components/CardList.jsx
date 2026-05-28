import { useEffect, useMemo, useState } from 'react';
import { getCards, sendEmail, deleteCard, imageUrl } from '../api';
import ExportCenter from './ExportCenter';

const VIEWS = [
  { id: 'card', label: 'Card' },
  { id: 'grid', label: 'Grid' },
  { id: 'table', label: 'Table' },
];

const STATUS_STYLES = {
  sent: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  failed: 'bg-red-100 text-red-700 border-red-200',
  skipped: 'bg-paper-2 text-ink-mute border-line',
  pending: 'bg-paper-2 text-ink-mute border-line',
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_DIGIT_RE = /\d/g;

function isValidEmail(s) {
  return typeof s === 'string' && EMAIL_RE.test(s.trim());
}

function isValidPhone(s) {
  if (typeof s !== 'string') return false;
  const digits = (s.match(PHONE_DIGIT_RE) || []).length;
  return digits >= 7 && digits <= 15;
}

function validEmails(card) {
  return (card.emails || []).filter(isValidEmail);
}

function validPhones(card) {
  return (card.phones || []).filter(isValidPhone);
}

function StatusBadge({ status }) {
  const cls = STATUS_STYLES[status] || STATUS_STYLES.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${cls}`}
    >
      {status}
    </span>
  );
}

function matchesQuery(card, q) {
  if (!q) return true;
  const needle = q.toLowerCase();
  const hay = [
    card.fullName,
    card.designation,
    card.company,
    card.website,
    card.city,
    card.address,
    ...(card.emails || []),
    ...(card.phones || []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return hay.includes(needle);
}

export default function CardList({ reloadKey }) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState('card');
  const [error, setError] = useState(null);
  const [actingId, setActingId] = useState(null);
  const [toast, setToast] = useState(null);
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());

  function showToast(kind, text) {
    setToast({ kind, text });
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(null), 5000);
  }

  async function refresh() {
    setLoading(true);
    try {
      const { cards } = await getCards();
      setCards(cards);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [reloadKey]);

  const filteredCards = useMemo(
    () => cards.filter((c) => matchesQuery(c, query)),
    [cards, query],
  );

  // Drop selections that no longer exist
  useEffect(() => {
    setSelectedIds((prev) => {
      const ids = new Set(cards.map((c) => c._id));
      const next = new Set();
      prev.forEach((id) => {
        if (ids.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [cards]);

  function toggleSelected(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function selectAllFiltered() {
    setSelectedIds(new Set(filteredCards.map((c) => c._id)));
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  const allFilteredSelected =
    filteredCards.length > 0 && filteredCards.every((c) => selectedIds.has(c._id));

  async function handleSend(id) {
    const card = cards.find((c) => c._id === id);
    const emails = card ? validEmails(card) : [];
    if (emails.length === 0) {
      const msg = card?.extractionError
        ? `Cannot send — extraction failed: ${card.extractionError}`
        : 'No valid email was extracted from this card — cannot send.';
      showToast('error', msg);
      return;
    }
    setActingId(id);
    try {
      await sendEmail(id);
      showToast('success', `Email sent to ${emails[0]}`);
      await refresh();
    } catch (err) {
      showToast('error', err.message || 'Email send failed');
      await refresh();
    } finally {
      setActingId(null);
    }
  }

  async function handleDelete(id) {
    if (!confirm('Delete this card permanently?')) return;
    setActingId(id);
    try {
      await deleteCard(id);
      await refresh();
    } catch (err) {
      alert(err.message);
    } finally {
      setActingId(null);
    }
  }

  return (
    <section className="space-y-5">
      <ExportCenter
        allCards={cards}
        filteredCards={filteredCards}
        selectedIds={selectedIds}
        onClearSelection={clearSelection}
      />

      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-3xl text-ink">Collected cards</h2>
          <p className="text-sm text-ink-mute">
            {loading
              ? 'Loading…'
              : `${filteredCards.length} of ${cards.length} card${cards.length === 1 ? '' : 's'}${
                  selectedIds.size > 0 ? ` · ${selectedIds.size} selected` : ''
                }`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-mute"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6" />
              <path d="M20 20l-4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, company, email…"
              className="w-64 rounded-full border border-line bg-white py-1.5 pl-9 pr-3 text-sm text-ink placeholder:text-ink-mute focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
          </div>

          <div className="inline-flex rounded-full border border-line bg-paper-2/60 p-1">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => setView(v.id)}
                className={`rounded-full px-4 py-1.5 text-sm transition ${
                  view === v.id
                    ? 'bg-ink text-paper'
                    : 'text-ink-soft hover:text-ink'
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2 text-sm text-blue-900">
          <div>
            <strong>{selectedIds.size}</strong> selected
            {filteredCards.length > selectedIds.size && (
              <button
                type="button"
                onClick={selectAllFiltered}
                className="ml-3 text-blue-700 underline-offset-4 hover:underline"
              >
                Select all {filteredCards.length} filtered
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={clearSelection}
            className="text-blue-700 underline-offset-4 hover:underline"
          >
            Clear selection
          </button>
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 max-w-md rounded-lg border px-4 py-3 text-sm shadow-lg ${
            toast.kind === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-red-300 bg-red-50 text-red-700'
          }`}
          role="status"
        >
          <strong className="mr-1">{toast.kind === 'success' ? '✓' : '⚠'}</strong>
          {toast.text}
        </div>
      )}

      {!loading && filteredCards.length === 0 && (
        <div className="rounded-2xl border border-dashed border-line bg-paper-2/40 py-16 text-center text-ink-mute">
          {cards.length === 0
            ? 'No cards yet — upload one above to get started.'
            : 'No cards match your search.'}
        </div>
      )}

      {view === 'card' && (
        <CardView
          cards={filteredCards}
          actingId={actingId}
          onSend={handleSend}
          onDelete={handleDelete}
          selectedIds={selectedIds}
          onToggle={toggleSelected}
        />
      )}
      {view === 'grid' && (
        <GridView
          cards={filteredCards}
          actingId={actingId}
          onSend={handleSend}
          onDelete={handleDelete}
          selectedIds={selectedIds}
          onToggle={toggleSelected}
        />
      )}
      {view === 'table' && (
        <TableView
          cards={filteredCards}
          actingId={actingId}
          onSend={handleSend}
          onDelete={handleDelete}
          selectedIds={selectedIds}
          onToggle={toggleSelected}
          onSelectAll={() => (allFilteredSelected ? clearSelection() : selectAllFiltered())}
          allSelected={allFilteredSelected}
        />
      )}
    </section>
  );
}

function Field({ label, children }) {
  if (!children || (Array.isArray(children) && children.length === 0)) return null;
  return (
    <div className="text-sm">
      <div className="text-[11px] uppercase tracking-wider text-ink-mute">{label}</div>
      <div className="text-ink-soft break-words">{children}</div>
    </div>
  );
}

function joinNonEmpty(arr) {
  return (arr || []).filter(Boolean).join(', ');
}

function ExtractionStatusNote({ card }) {
  const hasEmail = validEmails(card).length > 0;
  if (card.extractionError) {
    return (
      <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">
        <strong>Extraction issue:</strong> {card.extractionError}
      </p>
    );
  }
  if (!hasEmail) {
    return (
      <p className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">
        No email found on this card — Send Email is disabled.
      </p>
    );
  }
  return null;
}

function sendButtonReason(card, busy) {
  if (busy) return 'Sending…';
  const emails = validEmails(card);
  if (emails.length > 0) {
    return card.emailStatus === 'sent'
      ? `Resend email to ${emails[0]}`
      : `Send email to ${emails[0]}`;
  }
  if (card.extractionError) {
    return `Disabled — extraction failed: ${card.extractionError}`;
  }
  return 'Disabled — no email address was extracted from this card';
}

function SelectBox({ checked, onChange, label = 'Select card', stop = true }) {
  return (
    <label
      className="inline-flex cursor-pointer items-center"
      onClick={(e) => stop && e.stopPropagation()}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        aria-label={label}
        className="h-4 w-4 rounded border-line text-blue-600 focus:ring-blue-500"
      />
    </label>
  );
}

function Actions({ card, actingId, onSend, onDelete, compact = false }) {
  const busy = actingId === card._id;
  const emails = validEmails(card);
  const canSendEmail = emails.length > 0;
  const baseBtn = compact
    ? 'rounded-full px-3 py-1 text-xs transition'
    : 'rounded-full px-4 py-1.5 text-sm transition';
  const label = busy
    ? 'Sending…'
    : !canSendEmail
      ? 'No email found'
      : card.emailStatus === 'sent'
        ? 'Resend email'
        : 'Send email';
  return (
    <div className={`flex flex-wrap gap-2 ${compact ? '' : 'pt-1'}`}>
      <button
        type="button"
        onClick={() => onSend(card._id)}
        disabled={busy || !canSendEmail}
        title={sendButtonReason(card, busy)}
        className={`${baseBtn} border border-accent text-accent hover:bg-accent hover:text-paper disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-accent`}
      >
        {label}
      </button>
      <button
        type="button"
        onClick={() => onDelete(card._id)}
        disabled={busy}
        className={`${baseBtn} border border-line text-ink-mute hover:border-red-300 hover:text-red-600 disabled:opacity-40`}
      >
        Delete
      </button>
    </div>
  );
}

/* ---------- Card view ---------- */
function CardView({ cards, actingId, onSend, onDelete, selectedIds, onToggle }) {
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {cards.map((c) => {
        const emails = validEmails(c);
        const phones = validPhones(c);
        const selected = selectedIds.has(c._id);
        return (
          <article
            key={c._id}
            className={`card-shadow flex gap-5 rounded-2xl border bg-white p-5 transition ${
              selected ? 'border-blue-400 ring-2 ring-blue-200' : 'border-line'
            }`}
          >
            <div className="flex flex-col items-start gap-2">
              <SelectBox checked={selected} onChange={() => onToggle(c._id)} />
              <img
                src={imageUrl(c.filename)}
                alt={c.fullName || c.filename}
                className="h-32 w-48 flex-none rounded-lg border border-line-soft object-cover"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display truncate text-xl text-ink">
                    {c.fullName || <span className="text-ink-mute">Unnamed card</span>}
                  </h3>
                  <p className="truncate text-sm text-ink-soft">
                    {[c.designation, c.company].filter(Boolean).join(' · ') || ' '}
                  </p>
                </div>
                <StatusBadge status={c.emailStatus} />
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <Field label="Phone">{joinNonEmpty(phones)}</Field>
                <Field label="Email">{joinNonEmpty(emails)}</Field>
                <Field label="Website">{c.website}</Field>
                <Field label="City">{c.city}</Field>
                <Field label="Address">{c.address}</Field>
              </div>

              <ExtractionStatusNote card={c} />

              <Actions card={c} actingId={actingId} onSend={onSend} onDelete={onDelete} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

/* ---------- Grid view ---------- */
function GridView({ cards, actingId, onSend, onDelete, selectedIds, onToggle }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
      {cards.map((c) => {
        const emails = validEmails(c);
        const phones = validPhones(c);
        const selected = selectedIds.has(c._id);
        return (
          <article
            key={c._id}
            className={`card-shadow flex flex-col overflow-hidden rounded-xl border bg-white transition ${
              selected ? 'border-blue-400 ring-2 ring-blue-200' : 'border-line'
            }`}
          >
            <div className="relative">
              <img
                src={imageUrl(c.filename)}
                alt={c.fullName || c.filename}
                className="h-36 w-full object-cover"
              />
              <div className="absolute left-2 top-2 rounded-md bg-white/90 p-1 shadow">
                <SelectBox checked={selected} onChange={() => onToggle(c._id)} />
              </div>
            </div>
            <div className="flex-1 space-y-1 p-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display truncate text-base text-ink">
                  {c.fullName || <span className="text-ink-mute">Unnamed</span>}
                </h3>
                <StatusBadge status={c.emailStatus} />
              </div>
              <p className="truncate text-xs text-ink-mute">
                {[c.designation, c.company].filter(Boolean).join(' · ') || ' '}
              </p>
              <p className="truncate text-xs text-ink-soft">{phones[0] || ''}</p>
              <p className="truncate text-xs text-ink-soft">{emails[0] || ''}</p>
              <p className="truncate text-xs text-ink-soft">{c.website || ''}</p>
              <p className="truncate text-xs text-ink-soft">{c.city || ''}</p>
              <ExtractionStatusNote card={c} />
            </div>
            <div className="border-t border-line-soft bg-paper-2/40 px-3 py-2">
              <Actions card={c} actingId={actingId} onSend={onSend} onDelete={onDelete} compact />
            </div>
          </article>
        );
      })}
    </div>
  );
}

/* ---------- Table view ---------- */
function TableView({
  cards,
  actingId,
  onSend,
  onDelete,
  selectedIds,
  onToggle,
  onSelectAll,
  allSelected,
}) {
  return (
    <div className="card-shadow overflow-x-auto rounded-2xl border border-line bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-paper-2/60 text-[11px] uppercase tracking-wider text-ink-mute">
          <tr>
            <th className="px-3 py-3">
              <SelectBox checked={allSelected} onChange={onSelectAll} label="Select all" stop={false} />
            </th>
            <th className="px-3 py-3">Card</th>
            <th className="px-3 py-3">Name</th>
            <th className="px-3 py-3">Designation</th>
            <th className="px-3 py-3">Company</th>
            <th className="px-3 py-3">Phone</th>
            <th className="px-3 py-3">Email</th>
            <th className="px-3 py-3">Website</th>
            <th className="px-3 py-3">City</th>
            <th className="px-3 py-3">Address</th>
            <th className="px-3 py-3">Email status</th>
            <th className="px-3 py-3 text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {cards.map((c) => {
            const emails = validEmails(c);
            const phones = validPhones(c);
            const selected = selectedIds.has(c._id);
            return (
              <tr
                key={c._id}
                className={`border-t border-line-soft align-top ${
                  selected ? 'bg-blue-50/50' : ''
                }`}
              >
                <td className="px-3 py-3">
                  <SelectBox
                    checked={selected}
                    onChange={() => onToggle(c._id)}
                    stop={false}
                  />
                </td>
                <td className="px-3 py-3">
                  <img
                    src={imageUrl(c.filename)}
                    alt={c.filename}
                    className="h-12 w-20 rounded border border-line-soft object-cover"
                  />
                </td>
                <td className="px-3 py-3 font-medium text-ink">{c.fullName || '—'}</td>
                <td className="px-3 py-3 text-ink-soft">{c.designation || '—'}</td>
                <td className="px-3 py-3 text-ink-soft">{c.company || '—'}</td>
                <td className="px-3 py-3 text-ink-soft">{joinNonEmpty(phones) || '—'}</td>
                <td className="px-3 py-3 text-ink-soft">{joinNonEmpty(emails) || '—'}</td>
                <td className="px-3 py-3 text-ink-soft">{c.website || '—'}</td>
                <td className="px-3 py-3 text-ink-soft">{c.city || '—'}</td>
                <td className="px-3 py-3 text-ink-soft">{c.address || '—'}</td>
                <td className="px-3 py-3">
                  <StatusBadge status={c.emailStatus} />
                </td>
                <td className="px-3 py-3">
                  <div className="flex justify-end">
                    <Actions
                      card={c}
                      actingId={actingId}
                      onSend={onSend}
                      onDelete={onDelete}
                      compact
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
