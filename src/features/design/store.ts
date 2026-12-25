/** The owner's designs, kept on this device only: photos make them too big for a link. */
import type { Design } from "./model";

export interface Kept {
  id: string;
  /** When it was last changed. */
  at: number;
  /** A small picture of it. */
  look: string;
  design: Design;
}

const NAME = "teetangart-designs";
const STORE = "designs";

async function run<T>(
  mode: IDBTransactionMode,
  ask: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(NAME, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE, { keyPath: "id" });
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error ?? new Error("no storage"));
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const work = db.transaction(STORE, mode);
      const request = ask(work.objectStore(STORE));
      work.oncomplete = () => resolve(request.result);
      // A full disk is found out only here.
      work.onabort = work.onerror = () => reject(work.error ?? new Error("not kept"));
    });
  } finally {
    db.close();
  }
}

export const keepDesign = (kept: Kept) => run("readwrite", (store) => store.put(kept));
export const removeDesign = (id: string) => run("readwrite", (store) => store.delete(id));
export const openDesign = (id: string) =>
  run<Kept | undefined>("readonly", (store) => store.get(id));
/** The latest first. */
export const allDesigns = async () =>
  (await run<Kept[]>("readonly", (store) => store.getAll())).sort((a, b) => b.at - a.at);
