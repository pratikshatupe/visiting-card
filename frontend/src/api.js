export const API_BASE = 'http://localhost:5000';

async function handle(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const parts = [];
    if (data.error) parts.push(data.error);
    if (data.code) parts.push(`code=${data.code}`);
    if (data.stage) parts.push(`stage=${data.stage}`);
    if (parts.length === 0) parts.push(`Request failed (${res.status})`);
    const err = new Error(parts.join(' · '));
    err.payload = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function testEmail(to) {
  const url = new URL(`${API_BASE}/api/cards/test-email`);
  if (to) url.searchParams.set('to', to);
  const res = await fetch(url, { method: 'POST' });
  return handle(res);
}

export async function uploadCards(files) {
  const fd = new FormData();
  for (const f of files) fd.append('cards', f);
  const res = await fetch(`${API_BASE}/api/cards/upload`, {
    method: 'POST',
    body: fd,
  });
  return handle(res);
}

export async function getCards() {
  const res = await fetch(`${API_BASE}/api/cards`);
  return handle(res);
}

export async function sendEmail(id) {
  const res = await fetch(`${API_BASE}/api/cards/${id}/send`, {
    method: 'POST',
  });
  return handle(res);
}

export async function deleteCard(id) {
  const res = await fetch(`${API_BASE}/api/cards/${id}`, {
    method: 'DELETE',
  });
  return handle(res);
}

export function imageUrl(filename) {
  return `${API_BASE}/uploads/cards/${filename}`;
}
