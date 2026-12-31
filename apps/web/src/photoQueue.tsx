import { createContext, use, useCallback, useEffect, useRef, useState } from 'react';
import { Outlet } from 'react-router-dom';
import type { PhotoCategory, PhotoJob, PhotoSetup } from '@tradegrid/shared';
import { useBusiness } from './business';
import { useApi, useSession, type ApiError } from './session';

/**
 * Photos are saved on this device first and uploaded from here, so a lost connection never loses one.
 * They are locked with a key the server gives only to the signed-in member. Someone else using this device
 * neither sees them listed nor can open them, even by reading the browser's storage.
 */
export type Shot = { photo: Blob; thumb: Blob; takenAt: string };
type Details = { jobId: string; jobTitle: string; category: PhotoCategory; caption: string; takenAt: string };
export type DevicePhoto = Details & { id: string; thumb: string; small: Blob; state: 'waiting' | 'uploading' | 'failed'; progress: number; error?: string; tries: number; tryAt: number };

type Sealed = { iv: Uint8Array<ArrayBuffer>; data: ArrayBuffer };
type Row = { id: string; owner: string; details: Sealed; thumb: Sealed };
const database = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('tradegrid-photos', 1);
  request.onupgradeneeded = () => { request.result.createObjectStore('photos', { keyPath: 'id' }).createIndex('owner', 'owner'); request.result.createObjectStore('files'); };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function stored<T>(mode: IDBTransactionMode, work: (photos: IDBObjectStore, files: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['photos', 'files'], mode);
      const request = work(tx.objectStore('photos'), tx.objectStore('files'));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
const label = (owner: string, id: string, part: string) => new TextEncoder().encode(`${owner}/${id}/${part}`);
async function seal(key: CryptoKey, name: Uint8Array<ArrayBuffer>, bytes: BufferSource): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: name }, key, bytes) };
}
const unseal = (key: CryptoKey, name: Uint8Array<ArrayBuffer>, { iv, data }: Sealed) => crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: name }, key, data);

/** fetch() cannot report upload progress, XMLHttpRequest can. Status 0 means the connection failed. */
const send = (url: string, form: FormData, onProgress: (share: number) => void) => new Promise<{ status: number; error?: string }>(resolve => {
  const request = new XMLHttpRequest();
  request.open('PUT', url);
  request.timeout = 120_000;
  request.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
  request.onload = () => { let error: string | undefined; try { error = (JSON.parse(request.responseText) as { error?: string }).error; } catch { /* a proxy's own error page */ } resolve({ status: request.status, error }); };
  request.onerror = request.ontimeout = () => resolve({ status: 0 });
  request.send(form);
});

type Photos = {
  setup?: PhotoSetup; setupError?: ApiError; retrySetup: () => void;
  /** Jobs loaded when the app opened, so one can still be chosen after the signal is gone. */
  jobs?: PhotoJob[];
  items: DevicePhoto[]; online: boolean;
  /** Goes up by one after every finished upload, so lists know to reload. */
  uploaded: number;
  add: (shot: Shot, details: Omit<Details, 'takenAt'>) => Promise<string>;
  retry: (id: string, job?: PhotoJob) => Promise<void>;
  remove: (id: string) => Promise<void>;
  open: (id: string) => Promise<Blob>;
};
const PhotosContext = createContext<Photos | null>(null);
export const usePhotos = () => use(PhotosContext)!;

export function PhotosProvider() {
  const { path } = useBusiness();
  const { session, refresh } = useSession();
  const owner = `${session!.user!.id}${path('')}`;
  const { data: setup, error: setupError, reload: retrySetup } = useApi<PhotoSetup>(path('/photos/setup'));
  const { data: jobs, reload: retryJobs } = useApi<PhotoJob[]>(path('/photos/jobs'));
  const [key, setKey] = useState<CryptoKey>();
  const [items, setItems] = useState<DevicePhoto[]>([]);
  const [uploaded, setUploaded] = useState(0);
  const [online, setOnline] = useState(navigator.onLine);
  const latest = useRef(items);
  const alive = useRef(false);
  const running = useRef(false);
  const update = useCallback((change: (old: DevicePhoto[]) => DevicePhoto[]) => { latest.current = change(latest.current); if (alive.current) setItems(latest.current); }, []);
  const patch = useCallback((id: string, change: Partial<DevicePhoto>) => update(old => old.map(i => (i.id === id ? { ...i, ...change } : i))), [update]);
  const forget = useCallback((id: string) => { const item = latest.current.find(i => i.id === id); if (item) URL.revokeObjectURL(item.thumb); update(old => old.filter(i => i.id !== id)); }, [update]);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const change = () => { setOnline(navigator.onLine); if (navigator.onLine) { retrySetup(); retryJobs(); update(old => old.map(i => ({ ...i, tryAt: 0 }))); } };
    window.addEventListener('online', change);
    window.addEventListener('offline', change);
    return () => { window.removeEventListener('online', change); window.removeEventListener('offline', change); };
  }, [retrySetup, retryJobs, update]);

  const deviceKey = setup?.deviceKey;
  useEffect(() => {
    if (!deviceKey) return;
    let active = true;
    void (async () => {
      const opened = await crypto.subtle.importKey('raw', Uint8Array.from(atob(deviceKey), c => c.charCodeAt(0)), 'AES-GCM', false, ['encrypt', 'decrypt']);
      const rows = await stored<Row[]>('readonly', photos => photos.index('owner').getAll(owner)).catch(() => []); // some private windows have no storage: saving then says so
      const found: DevicePhoto[] = [];
      for (const row of rows) {
        try {
          const details = JSON.parse(new TextDecoder().decode(await unseal(opened, label(owner, row.id, 'details'), row.details))) as Details;
          const small = new Blob([await unseal(opened, label(owner, row.id, 'thumb'), row.thumb)], { type: 'image/jpeg' });
          found.push({ ...details, id: row.id, small, thumb: URL.createObjectURL(small), state: 'waiting', progress: 0, tries: 0, tryAt: 0 });
        } catch { /* damaged or locked with another key: left alone */ }
      }
      if (!active) { for (const i of found) URL.revokeObjectURL(i.thumb); return; }
      found.sort((a, b) => a.takenAt.localeCompare(b.takenAt));
      update(old => [...found.filter(f => !old.some(o => o.id === f.id)), ...old]);
      setKey(opened);
    })();
    return () => { active = false; };
  }, [deviceKey, owner, update]);

  const open = useCallback(async (id: string) => {
    const file = await stored<Sealed | undefined>('readonly', (_, files) => files.get(id));
    if (!file || !key) throw new Error('This photo is no longer on this device.');
    return new Blob([await unseal(key, label(owner, id, 'photo'), file)], { type: 'image/jpeg' });
  }, [key, owner]);

  const canUpload = !!key && !!setup && setup.storage !== 'none';
  const upload = useCallback(async () => {
    if (running.current || !canUpload) return;
    running.current = true;
    const work = async () => {
      while (alive.current && navigator.onLine) {
        const item = latest.current.find(i => i.state === 'waiting' && i.tryAt <= Date.now());
        if (!item) return;
        const photo = await open(item.id).catch(() => null);
        if (!photo) { forget(item.id); setUploaded(n => n + 1); continue; } // another tab already sent it
        patch(item.id, { state: 'uploading', progress: 0, error: undefined });
        const form = new FormData();
        for (const name of ['jobId', 'category', 'caption', 'takenAt'] as const) form.set(name, item[name]);
        form.set('photo', photo, 'photo.jpg');
        form.set('thumb', item.small, 'thumb.jpg');
        const { status, error } = await send(`/api/v1${path(`/photos/${item.id}`)}`, form, progress => patch(item.id, { progress }));
        if (status === 200 || status === 201) {
          await stored('readwrite', (photos, files) => { photos.delete(item.id); return files.delete(item.id); }).catch(() => undefined); // if this fails, sending it again is harmless
          forget(item.id);
          setUploaded(n => n + 1);
        } else if ([0, 401, 408, 429].includes(status) || status >= 500) {
          // Worth trying again by itself, less often each time.
          const tries = item.tries + 1;
          patch(item.id, { state: 'waiting', progress: 0, tries, tryAt: Date.now() + Math.min(5000 * 2 ** (tries - 1), 300_000), error: status === 0 ? 'No connection. It will try again.' : error ?? 'TradeGrid did not answer. It will try again.' });
          if (status === 401) await refresh();
        } else patch(item.id, { state: 'failed', error: error ?? 'This photo was refused.' });
      }
    };
    // One tab at a time. Browsers without locks may send a photo twice, and the server keeps one copy.
    try { await (navigator.locks ? navigator.locks.request(`tradegrid-photos ${owner}`, { ifAvailable: true }, lock => (lock ? work() : undefined)) : work()); }
    finally { running.current = false; }
  }, [canUpload, open, forget, patch, path, owner, refresh]);

  const waiting = items.some(i => i.state === 'waiting');
  useEffect(() => {
    if (!waiting || !online) return;
    void upload();
    const timer = setInterval(() => void upload(), 3000);
    return () => clearInterval(timer);
  }, [waiting, online, upload]);

  const saveDetails = async (id: string, { jobId, jobTitle, category, caption, takenAt }: Details) => seal(key!, label(owner, id, 'details'), new TextEncoder().encode(JSON.stringify({ jobId, jobTitle, category, caption, takenAt })));
  const add: Photos['add'] = async (shot, rest) => {
    if (!key) throw new Error(setupError?.message ?? 'The camera is still getting ready. Try again in a moment.');
    const id = crypto.randomUUID();
    const details = { ...rest, takenAt: shot.takenAt };
    const row: Row = { id, owner, details: await saveDetails(id, details), thumb: await seal(key, label(owner, id, 'thumb'), await shot.thumb.arrayBuffer()) };
    const file = await seal(key, label(owner, id, 'photo'), await shot.photo.arrayBuffer());
    try { await stored('readwrite', (photos, files) => { photos.add(row); return files.add(file, id); }); }
    catch { throw new Error('This photo could not be saved on this device. It may be out of space, or in a private window.'); }
    void navigator.storage?.persist?.().catch(() => undefined); // asks the browser not to clear waiting photos when space runs low
    update(old => [...old, { ...details, id, small: shot.thumb, thumb: URL.createObjectURL(shot.thumb), state: 'waiting', progress: 0, tries: 0, tryAt: 0 }]);
    return id;
  };
  const retry: Photos['retry'] = async (id, job) => {
    const item = latest.current.find(i => i.id === id);
    if (!item) return;
    const next = job ? { ...item, jobId: job.id, jobTitle: job.title } : item;
    if (job) {
      const row = await stored<Row>('readonly', photos => photos.get(id));
      const details = await saveDetails(id, next);
      await stored('readwrite', photos => photos.put({ ...row, details }));
    }
    patch(id, { jobId: next.jobId, jobTitle: next.jobTitle, state: 'waiting', error: undefined, tries: 0, tryAt: 0 });
  };
  const remove: Photos['remove'] = async id => { await stored('readwrite', (photos, files) => { photos.delete(id); return files.delete(id); }); forget(id); };
  return <PhotosContext value={{ setup, setupError, retrySetup, jobs, items, online, uploaded, add, retry, remove, open }}><Outlet /></PhotosContext>;
}
