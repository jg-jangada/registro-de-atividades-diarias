const RECORDS_KEY = 'registro-atividades-v1';
const TIMER_KEY = 'registro-atividades-timer-v1';
const DB_NAME = 'registro-atividades-db';
const DB_VERSION = 1;
const STORE = 'dados';
const CATEGORY_IDS = new Set(['rh', 'endomarketing', 'administrativo', 'uniformes', 'notas', 'reunioes', 'desenvolvimento', 'outros']);
let backend = 'localStorage';

export function getStorageBackend() { return backend; }

function validDate(value) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value); }
function validTime(value) { return typeof value === 'string' && /^\d{2}:\d{2}$/.test(value); }
function calculateMinutes(start, end) {
  if (!validTime(start) || !validTime(end)) return 0;
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const difference = eh * 60 + em - (sh * 60 + sm);
  return difference > 0 ? difference : 0;
}

export function normalizeRecords(value) {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => item && typeof item.id === 'string' && validDate(item.date) && validTime(item.time) && typeof item.description === 'string')
    .map((item) => ({
      id: item.id,
      date: item.date,
      time: item.time,
      endTime: validTime(item.endTime) ? item.endTime : '',
      description: item.description.slice(0, 300),
      category: typeof item.category === 'string' && CATEGORY_IDS.has(item.category) ? item.category : 'outros',
      status: item.status === 'pending' ? 'pending' : 'completed',
      createdAt: Number(item.createdAt) || Date.now(),
      durationMinutes: Number.isFinite(Number(item.durationMinutes)) && Number(item.durationMinutes) >= 0
        ? Math.round(Number(item.durationMinutes))
        : calculateMinutes(item.time, validTime(item.endTime) ? item.endTime : '')
    }));
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB indisponível'));
    let request;
    try { request = window.indexedDB.open(DB_NAME, DB_VERSION); }
    catch (error) { reject(error); return; }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Falha ao abrir banco local'));
    request.onblocked = () => reject(new Error('Banco local bloqueado por outra aba'));
  });
}

async function readDatabase(key) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readonly');
      const request = transaction.objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Falha ao ler banco local'));
      transaction.onabort = () => reject(transaction.error || new Error('Leitura cancelada'));
    });
  } finally { db.close(); }
}

async function writeDatabase(key, value) {
  const db = await openDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).put(value, key);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Falha ao gravar banco local'));
      transaction.onabort = () => reject(transaction.error || new Error('Gravação cancelada'));
    });
  } finally { db.close(); }
}

export async function loadRecords() {
  try {
    const stored = localStorage.getItem(RECORDS_KEY);
    if (stored !== null) {
      backend = 'localStorage';
      return normalizeRecords(JSON.parse(stored));
    }
  } catch (_) { /* A alternativa local será tentada abaixo. */ }
  try {
    const stored = await readDatabase('registros');
    backend = 'indexedDB';
    return normalizeRecords(stored);
  } catch (_) {
    backend = 'memory';
    return [];
  }
}

export async function saveRecords(records) {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
    backend = 'localStorage';
    return true;
  } catch (_) {
    try {
      await writeDatabase('registros', records);
      backend = 'indexedDB';
      return true;
    } catch (_) {
      backend = 'memory';
      return false;
    }
  }
}

export function loadTimer() {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (!raw) return null;
    const timer = JSON.parse(raw);
    if (!timer || typeof timer.description !== 'string' || !Number.isFinite(timer.startedAtMs) || !Number.isFinite(timer.elapsedMs)) return null;
    return timer;
  } catch (_) { return null; }
}

export function saveTimer(timer) {
  try {
    if (timer) localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
    else localStorage.removeItem(TIMER_KEY);
    return true;
  } catch (_) { return false; }
}

export async function importBackup(payload) {
  if (!payload || !Array.isArray(payload.records)) throw new Error('O arquivo não contém uma lista válida de atividades.');
  const imported = normalizeRecords(payload.records);
  const ok = await saveRecords(imported);
  if (!ok) throw new Error('Não foi possível salvar os dados importados neste navegador.');
  return imported;
}
