// Client for the named-layout API (data/layouts/*.json on disk).
import { persistableSlice, useStore } from './useStore';

export async function listLayouts() {
  try {
    const res = await fetch('/api/layouts');
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

export async function saveLayout(name) {
  const plan = persistableSlice(useStore.getState());
  const res = await fetch(`/api/layouts/${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, plan }),
  });
  if (!res.ok) throw new Error('save failed');
  return res.json();
}

export async function loadLayout(slug) {
  const res = await fetch(`/api/layouts/${encodeURIComponent(slug)}`);
  if (!res.ok) throw new Error('load failed');
  const record = await res.json();
  if (record && record.plan) {
    useStore.getState().loadPlan(record.plan);
    return true;
  }
  return false;
}

export async function deleteLayout(slug) {
  await fetch(`/api/layouts/${encodeURIComponent(slug)}`, { method: 'DELETE' });
}
