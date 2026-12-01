import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { fetch as expoFetch } from "expo/fetch";
import {
  describeDraft,
  numberAuditionDrafts,
  type AuditionTakeInfo,
  type AuditionDraft,
  type DraftSource,
} from "./audition-drafts";

// Store relative names; iOS may change the app container's absolute path after updates.
function folder(scope: string) {
  return new Directory(Paths.document, "audition-takes", scope);
}
function takeFile(scope: string, draft: AuditionDraft) {
  const extension = draft.filename.match(/\.([a-z0-9]{1,8})$/i)?.[1] || "bin";
  return new File(folder(scope), draft.id + "." + extension);
}
// Native file operations here are synchronous so two saves cannot allocate the same number.
function numberedTakes(scope: string, added?: AuditionDraft) {
  const dir = folder(scope);
  if (!dir.exists) return [];
  const drafts: AuditionDraft[] = [];
  for (const file of dir.list()) {
    if (file instanceof File && file.name.endsWith(".json")) {
      const draft: AuditionDraft = JSON.parse(file.textSync());
      if (takeFile(scope, draft).exists) drafts.push(draft);
    }
  }
  if (added) drafts.push(added);
  const counter = new File(dir, "take-counter");
  const last = counter.exists ? Number(counter.textSync()) : 0;
  const { numbered, lastNumber } = numberAuditionDrafts(drafts, last);
  if (lastNumber > last) counter.write(String(lastNumber));
  const pending = new Set(drafts.filter((d) => !d.takeNumber).map((d) => d.id));
  for (const draft of numbered) {
    if (pending.has(draft.id))
      new File(dir, draft.id + ".json").write(JSON.stringify(draft));
  }
  return numbered;
}
export async function listAuditionDrafts(scope: string) {
  return numberedTakes(scope);
}
export async function saveAuditionDraft(scope: string, source: DraftSource) {
  if (!source.uri) throw new Error("Finner ikke opptaket på enheten.");
  const original = new File(source.uri);
  const dir = folder(scope);
  dir.create({ intermediates: true, idempotent: true });
  const draft = describeDraft(randomUUID(), source, original.size);
  const target = takeFile(scope, draft);
  const index = new File(dir, draft.id + ".json");
  try {
    original.copy(target);
    return numberedTakes(scope, draft).find((row) => row.id === draft.id)!;
  } catch (error) {
    if (target.exists) target.delete();
    if (index.exists) index.delete();
    throw error;
  }
}
export async function cacheAuditionTakeInfo(
  scope: string,
  id: string,
  info: AuditionTakeInfo
) {
  const index = new File(folder(scope), id + ".json");
  if (index.exists)
    index.write(JSON.stringify({ ...JSON.parse(index.textSync()), ...info }));
}
export async function openAuditionDraft(scope: string, draft: AuditionDraft) {
  const file = takeFile(scope, draft);
  if (!file.exists)
    throw new Error("Opptaket finnes ikke lenger på denne enheten.");
  return { url: file.uri, release: () => {} };
}
export async function uploadAuditionDraft(
  scope: string,
  draft: AuditionDraft,
  url: string,
  headers: Record<string, string>,
  signal: AbortSignal
) {
  const response = await expoFetch(url, {
    method: "PUT",
    headers,
    body: takeFile(scope, draft),
    signal,
    credentials: "omit",
  });
  if (!response.ok)
    throw new Error("Opplastingen ble avbrutt. Opptaket er lagret på enheten.");
}
export async function removeAuditionDraft(scope: string, draft: AuditionDraft) {
  const file = takeFile(scope, draft);
  const index = new File(folder(scope), draft.id + ".json");
  if (file.exists) file.delete();
  if (index.exists) index.delete();
}
