import { randomUUID } from "expo-crypto";
import {
  describeDraft,
  numberAuditionDrafts,
  type AuditionTakeInfo,
  type AuditionDraft,
  type DraftSource,
} from "./audition-drafts";

type StoredDraft = { scope: string; draft: AuditionDraft; blob: Blob };
async function openDraftDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("easeverse-audition-drafts", 2);
    open.onupgradeneeded = () => {
      const db = open.result;
      if (!db.objectStoreNames.contains("takes"))
        db.createObjectStore("takes").createIndex("byScope", "scope");
      if (!db.objectStoreNames.contains("counters"))
        db.createObjectStore("counters");
    };
    open.onsuccess = () => {
      open.result.onversionchange = () => open.result.close();
      resolve(open.result);
    };
    open.onerror = () => reject(open.error);
  });
}
async function access<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDraftDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("takes", mode);
      const req = run(tx.objectStore("takes"));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () =>
        reject(tx.error ?? new Error("Kunne ikke lese lokal lagring."));
    });
  } finally {
    db.close();
  }
}

async function numberedTakes(scope: string, added?: StoredDraft) {
  const db = await openDraftDatabase();
  try {
    return await new Promise<AuditionDraft[]>((resolve, reject) => {
      const tx = db.transaction(["takes", "counters"], "readwrite");
      const takes = tx.objectStore("takes"),
        counters = tx.objectStore("counters");
      const rows = takes.index("byScope").getAll(scope);
      const counter = counters.get(scope);
      let result: AuditionDraft[] = [];
      counter.onsuccess = () => {
        // Requests in one transaction complete in insertion order; other tabs cannot allocate the same number.
        const stored = (rows.result as StoredDraft[]).concat(
          added ? [added] : []
        );
        const { numbered, lastNumber } = numberAuditionDrafts(
          stored.map((row) => row.draft),
          counter.result ?? 0
        );
        result = numbered;
        const byId = new Map(stored.map((row) => [row.draft.id, row]));
        for (const draft of numbered) {
          const row = byId.get(draft.id)!;
          if (row === added || !row.draft.takeNumber)
            takes.put({ ...row, draft }, [scope, draft.id]);
        }
        if (lastNumber > (counter.result ?? 0)) counters.put(lastNumber, scope);
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () =>
        reject(tx.error ?? new Error("Kunne ikke lagre opptakene."));
    });
  } finally {
    db.close();
  }
}

export function listAuditionDrafts(scope: string) {
  return numberedTakes(scope);
}
export async function saveAuditionDraft(scope: string, source: DraftSource) {
  const blob =
    source.blob ??
    (source.uri ? await (await fetch(source.uri)).blob() : undefined);
  if (!blob) throw new Error("Opptaket kunne ikke leses.");
  const draft = describeDraft(randomUUID(), source, blob.size);
  const rows = await numberedTakes(scope, { scope, draft, blob });
  return rows.find((row) => row.id === draft.id)!;
}
export async function cacheAuditionTakeInfo(
  scope: string,
  id: string,
  info: AuditionTakeInfo
) {
  await access("readwrite", (store) => {
    const key = [scope, id];
    const row = store.get(key);
    row.onsuccess = () => {
      if (row.result)
        store.put(
          { ...row.result, draft: { ...row.result.draft, ...info } },
          key
        );
    };
    return row;
  });
}
async function draftBlob(scope: string, id: string) {
  const row = await access<StoredDraft | undefined>("readonly", (store) =>
    store.get([scope, id])
  );
  if (!row) throw new Error("Opptaket finnes ikke lenger på denne enheten.");
  return row.blob;
}
export async function openAuditionDraft(scope: string, draft: AuditionDraft) {
  const url = URL.createObjectURL(await draftBlob(scope, draft.id));
  return { url, release: () => URL.revokeObjectURL(url) };
}
export async function uploadAuditionDraft(
  scope: string,
  draft: AuditionDraft,
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal
) {
  const body = await draftBlob(scope, draft.id);
  const res = await fetch(url, {
    method: "PUT",
    headers,
    body,
    signal,
    credentials: "omit",
  });
  if (!res.ok)
    throw new Error("Opplastingen ble avbrutt. Opptaket er lagret på enheten.");
}
export async function removeAuditionDraft(scope: string, draft: AuditionDraft) {
  await access("readwrite", (store) => store.delete([scope, draft.id]));
}
