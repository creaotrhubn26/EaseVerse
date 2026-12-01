import { authedFetch } from './authed-fetch';

export type AuditionTake = {
  id: string; filename: string; contentType: string;
  comments?: { id: string; body: string; positionMs: number; createdAt: string }[];
};
export type AuditionSubmission = {
  id: string; submittedAt: string; takes: AuditionTake[];
  reviewStatus: 'pending' | 'revision_requested' | 'approved' | 'declined'; revisionNote: string | null; declineMessage?: string | null; reviewedAt: string | null;
};
export type Audition = {
  id: string; projectId: string; recipientMemberId: string; recipientName: string;
  title: string; instructions: string; lyrics: string; deadlineAt: string | null; requestedTakes: number;
  status: 'open' | 'submitted' | 'revision_requested' | 'approved' | 'declined'; submissions: AuditionSubmission[];
};
export type AuditionUpload = { takeId: string; uploadUrl: string; headers: Record<string,string>; expiresInSeconds: number };

export class AuditionRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function request<T>(token: string | null, projectId: string, body: Record<string, unknown>): Promise<T> {
  const res = await authedFetch('/api/sound-room/auditions', token, { method: 'POST', body: JSON.stringify({ ...body, projectId }) });
  if (!res.ok) {
    const messages: Record<number,string> = {
      400: 'Kontroller opptakene og prøv igjen.', 401: 'Logg inn for å åpne auditionen.',
      403: 'Du har ikke tilgang til denne auditionen.', 404: 'Auditionen er ikke tilgjengelig for denne kontoen.',
      409: 'Auditionen eller opptakene er endret. Oppdater og kontroller leveringen.',
      410: 'Auditionen er stengt.', 413: 'Opptaket er for stort.', 415: 'Dette filformatet støttes ikke.',
      422: 'Kontroller at de valgte opptakene er ferdig lastet opp.',
    };
    throw new AuditionRequestError(res.status, messages[res.status] || 'Kunne ikke kontakte Sound Room. Prøv igjen.');
  }
  return res.json() as Promise<T>;
}

export async function listAuditions(token: string | null, projectId: string): Promise<Audition[]> {
  return (await request<{auditions: Audition[]}>(token, projectId, {action: 'list'})).auditions;
}
export async function getAudition(token: string | null, projectId: string, id: string): Promise<Audition> {
  const item = (await listAuditions(token, projectId)).find(a => a.id === id);
  if (!item) throw new Error('Auditionen er ikke tilgjengelig for denne kontoen.');
  return item;
}
export function createAuditionUpload(token: string | null, projectId: string, auditionId: string,
  file: { filename: string; contentType: string; sizeBytes: number }) {
  return request<AuditionUpload>(token, projectId, {action: 'upload', auditionId, ...file});
}
export function submitAudition(token: string | null, projectId: string, auditionId: string, clientRequestId: string, takeIds: string[]) {
  return request<{audition: Audition; receipt: Pick<AuditionSubmission,'id'|'submittedAt'|'takes'>}>(token, projectId, {action: 'submit', auditionId, clientRequestId, takeIds});
}
export async function getAuditionPlayback(token: string | null, projectId: string, auditionId: string, takeId: string): Promise<string> {
  const {url} = await request<{url: string}>(token, projectId, {action:'playback', auditionId, takeId});
  if (!url || new URL(url).protocol !== 'https:') throw new Error('Opptaket kan ikke spilles av.');
  return url;
}

export async function listAuditionProjects(token: string | null): Promise<{ id: string; name: string }[]> {
  const res = await authedFetch('/api/projects?for=auditions', token, { method: 'GET' });
  if (!res.ok) throw new Error('Kunne ikke hente auditionforespørslene fra Sound Room.');
  const { projects } = await res.json();
  return projects;
}
