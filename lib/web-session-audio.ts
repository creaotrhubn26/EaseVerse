import type { Session } from './types';

type AudioReference = Pick<Session, 'recordingStorage'> & { recordingUri: string };

const DATABASE_NAME = 'easeverse-session-audio';
const STORE_NAME = 'recordings';

async function recordingRequest<T>(
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DATABASE_NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE_NAME);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      const result = request(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(result.result);
      transaction.onabort = () => reject(transaction.error ?? result.error);
    });
  } finally {
    db.close();
  }
}

/** Store only audio the artist chose to save as a session. Keep discarded takes transient. */
export async function persistSessionAudio(id: string, uri: string): Promise<AudioReference> {
  if (!uri.startsWith('blob:')) return { recordingUri: uri };
  const response = await fetch(uri);
  if (!response.ok) throw new Error('Could not read the recorded audio.');
  const audio = await response.blob();
  try {
    await recordingRequest('readwrite', store => store.put(audio, id));
    // Preserve the current document's usable URI for immediate playback and analysis.
    // On a later visit the session ID resolves a fresh URL for these same bytes.
    return { recordingUri: uri, recordingStorage: 'indexeddb' };
  } catch {
    // If IndexedDB is unavailable, small takes can still fit in session storage.
    return await new Promise<AudioReference>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => resolve({ recordingUri: String(reader.result) });
      reader.readAsDataURL(audio);
    });
  }
}

export async function openStoredSessionAudio(id: string): Promise<string | undefined> {
  const audio = await recordingRequest<Blob | undefined>('readonly', store => store.get(id));
  return audio ? URL.createObjectURL(audio) : undefined;
}

export async function deleteStoredSessionAudio(id: string): Promise<void> {
  await recordingRequest('readwrite', store => store.delete(id));
}
