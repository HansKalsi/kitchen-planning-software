// Wires the Zustand store to the on-disk plan file (via /api/plan).
//
// Load order on startup:
//   1. localStorage (handled by zustand persist) paints instantly.
//   2. The server file (durable, survives localStorage resets) reconciles
//      and becomes the source of truth if present.
//
// On every change we debounce-save the plan back to the server file.
import { useStore, persistableSlice } from './useStore';

const SAVE_DEBOUNCE_MS = 600;
let saveTimer = null;
let lastSaved = '';

// status: 'idle' | 'saving' | 'saved' | 'offline'
const listeners = new Set();
let status = 'idle';
let lastSavedAt = null;

export function getSyncStatus() {
  return { status, lastSavedAt };
}
export function subscribeSync(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function setStatus(s, at) {
  status = s;
  if (at) lastSavedAt = at;
  listeners.forEach((fn) => fn(getSyncStatus()));
}

async function saveNow() {
  const plan = persistableSlice(useStore.getState());
  const body = JSON.stringify(plan);
  if (body === lastSaved) return; // nothing changed
  try {
    setStatus('saving');
    const res = await fetch('/api/plan', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    if (!res.ok) throw new Error('save failed: ' + res.status);
    const json = await res.json().catch(() => ({}));
    lastSaved = body;
    setStatus('saved', json.savedAt || new Date().toISOString());
  } catch (err) {
    // Server unreachable — localStorage still holds the plan, so we degrade gracefully.
    setStatus('offline');
  }
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, SAVE_DEBOUNCE_MS);
}

export async function initPersistence() {
  // 1. Pull the durable server copy and make it authoritative if it exists.
  try {
    const res = await fetch('/api/plan');
    if (res.status === 200) {
      const plan = await res.json();
      if (plan && (plan.room || plan.objects)) {
        useStore.getState().loadPlan(plan);
        lastSaved = JSON.stringify(persistableSlice(useStore.getState()));
        setStatus('saved');
      }
    } else if (res.status === 204) {
      // No server file yet — push whatever we currently have (e.g. from localStorage).
      await saveNow();
    }
  } catch {
    setStatus('offline');
  }

  // 2. Autosave on any future change to persisted fields.
  let prev = JSON.stringify(persistableSlice(useStore.getState()));
  useStore.subscribe((state) => {
    const next = JSON.stringify(persistableSlice(state));
    if (next !== prev) {
      prev = next;
      scheduleSave();
    }
  });

  // 3. Flush on tab close so the last edit isn't lost.
  window.addEventListener('beforeunload', () => {
    const plan = persistableSlice(useStore.getState());
    const body = JSON.stringify(plan);
    if (body !== lastSaved && navigator.sendBeacon) {
      navigator.sendBeacon('/api/plan', new Blob([body], { type: 'application/json' }));
    }
  });
}
