'use client';
// Saved development projects on the website (owner 2026-12-08: "add save button on the website too").
// Kept in this browser (localStorage), like the app keeps them on the phone — projects are not
// properties, so they don't go into the favorites tables. Shown on the Saved page (components/SavedList.js).
import { useCallback, useSyncExternalStore } from 'react';
import { track } from '@/lib/analytics';

const KEY = 'cl_saved_projects';
const EVT = 'cl-saved-projects';
const EMPTY = '[]';

const read = () => { try { return localStorage.getItem(KEY) || EMPTY; } catch { return EMPTY; } };
const parse = (raw) => { try { const a = JSON.parse(raw); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };
function subscribe(fn) {
  const onStorage = (e) => { if (!e.key || e.key === KEY) fn(); };
  window.addEventListener('storage', onStorage);
  window.addEventListener(EVT, fn);
  return () => { window.removeEventListener('storage', onStorage); window.removeEventListener(EVT, fn); };
}

export function savedProjectIds() { return typeof window === 'undefined' ? [] : parse(read()); }

export function toggleSavedProject(id, from = null) {
  const pid = String(id);
  const ids = savedProjectIds();
  const was = ids.includes(pid);
  const next = was ? ids.filter((x) => x !== pid) : [pid, ...ids];   // newest first
  try { localStorage.setItem(KEY, JSON.stringify(next.slice(0, 200))); } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVT));
  track(was ? 'project_unsaved' : 'project_saved', { project_id: pid, from, platform: 'web' });
  return !was;
}

// { ids, isSaved(id), toggle(id, from) } — re-renders on any change, in every tab
export function useSavedProjects() {
  const raw = useSyncExternalStore(subscribe, read, () => EMPTY);
  const ids = parse(raw);
  const isSaved = useCallback((id) => parse(raw).includes(String(id)), [raw]);
  return { ids, isSaved, toggle: toggleSavedProject };
}
