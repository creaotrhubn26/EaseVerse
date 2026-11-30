import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getAuthenticatedUser } from './auth.js';
import { getUser, type UserRow } from './users-db.js';

/** Taken from the validated Workspace session and the server's local account record. */
export function canProduce(req: VercelRequest, account: UserRow | null): boolean {
  if (account?.status === 'banned') return false;
  const actor = getAuthenticatedUser(req);
  if (!actor || (account && account.userId !== actor.id)) return false;
  return account?.status === 'admin' || actor.isAdmin === true ||
    [actor.role, actor.profession, actor.userType].includes('music_producer');
}

export async function requireProducer(req: VercelRequest, res: VercelResponse, userId: string) {
  const account = await getUser(userId);
  if (canProduce(req, account)) return true;
  res.status(403).json({ error: 'Producer access is required.' });
  return false;
}
