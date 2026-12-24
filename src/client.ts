export interface Card { _id: string; clientRequestId: string; caption: string; pending?: boolean }
export function mergeCards<T extends Card>(current: T[], incoming: T[]): T[] {
  const map = new Map(current.map(p => [p.clientRequestId, p]));
  for (const card of incoming) {
    const old = map.get(card.clientRequestId);
    if (!old || old.pending || !card.pending) map.set(card.clientRequestId, card);
  }
  return [...map.values()];
}
export function batchTokens(emit: (text: string) => void, frame = requestAnimationFrame, cancel = cancelAnimationFrame) {
  let pending = ''; let handle: number | undefined; let disposed = false;
  return {
    push(token: string) {
      if (disposed) return; pending += token;
      if (handle === undefined) handle = frame(() => { handle = undefined; const text = pending; pending = ''; if (!disposed) emit(text); });
    },
    dispose() { disposed = true; if (handle !== undefined) cancel(handle); pending = ''; handle = undefined; }
  };
}

export interface Intent { clientRequestId: string; authorUid: string; caption: string; error?: string }
export class OfflineQueue {
  private db: Promise<IDBDatabase>;
  private flushing?: Promise<void>;
  constructor() {
    this.db = new Promise((resolve, reject) => {
      const open = indexedDB.open('lab6-bonus-intents', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('intents', { keyPath: 'clientRequestId' });
      open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error);
    });
  }
  async put(intent: Intent) { await this.write(store => store.put(intent)); }
  async remove(id: string) { await this.write(store => store.delete(id)); }
  private async write(work: (s: IDBObjectStore) => void) {
    const db = await this.db;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('intents', 'readwrite'); work(tx.objectStore('intents'));
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error);
    });
  }
  async list(uid: string): Promise<Intent[]> {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const req = db.transaction('intents').objectStore('intents').getAll();
      req.onsuccess = () => resolve((req.result as Intent[]).filter(i => i.authorUid === uid)); req.onerror = () => reject(req.error);
    });
  }
  flush(uid: string, send: (i: Intent) => Promise<void>) {
    if (this.flushing) return this.flushing;
    this.flushing = (async () => { for (const intent of await this.list(uid)) {
      try { await send(intent); await this.remove(intent.clientRequestId); }
      catch (error) {
        await this.put({ ...intent, error: error instanceof Error && error.message === 'Conflict' ? 'Conflict: cancel this request and submit a new intent.' : 'Pending Sync: retry when connection and sign-in are available.' });
        break;
      }
    } })().finally(() => { this.flushing = undefined; }); return this.flushing;
  }
}
