'use client';
// Should the "Pre-venta / Proyectos nuevos" buttons show? Asks /api/devpack/visible once per page
// load (country switch: off → nobody, hidden → only the admin's allow list, on → everyone).
// Starts false, so nothing flashes for visitors who must not see it.
import { useEffect, useState } from 'react';

let pending = null;
export function devpackVisible() {
  if (!pending) {
    pending = fetch('/api/devpack/visible', { credentials: 'same-origin', cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { visible: false }))
      .then((j) => !!j.visible)
      .catch(() => false);
  }
  return pending;
}
export const resetDevpackVisible = () => { pending = null; };

export default function useDevpackVisible() {
  const [on, setOn] = useState(false);
  useEffect(() => { let alive = true; devpackVisible().then((v) => { if (alive) setOn(v); }); return () => { alive = false; }; }, []);
  return on;
}
