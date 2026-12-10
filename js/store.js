// Persistens i localStorage + backup (eksport/import som JSON).
import { emptyData, normalizeData, todayISO } from './logic.js';

const KEY = 'habit100km.v1';

export function load() {
  const today = todayISO();
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      return normalizeData(JSON.parse(raw), today);
    } catch (e) {
      // Overskriv aldrig ulæselige data uden at gemme en kopi.
      console.error('Kunne ikke læse data', e);
      localStorage.setItem(`${KEY}.corrupt-${Date.now()}`, raw);
    }
  }
  const data = emptyData(today);
  save(data);
  return data;
}

export function save(data) {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function exportJSON(data) {
  return JSON.stringify({ ...data, exportedAt: new Date().toISOString(), app: '100km-habit' }, null, 2);
}

export function importJSON(text) {
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error('Filen er ikke gyldig JSON.'); }
  const data = normalizeData(parsed, todayISO());
  save(data);
  return data;
}

export function reset() {
  localStorage.removeItem(KEY);
  return load();
}
