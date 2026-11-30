import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAuth } from "../_lib/auth.js";
import { deleteSubscription, hasSubscription, upsertSubscription } from "../_lib/push-db.js";
import { allowedPushEndpoint, validPushKeys } from "../_lib/push-endpoint.js";

export function createPushSubscriptionHandler(deps = { requireAuth, deleteSubscription, hasSubscription, upsertSubscription }) {
  return async (req: VercelRequest, res: VercelResponse) => {
    res.setHeader('Cache-Control', 'private, no-store');
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const configured = Boolean(publicKey && process.env.VAPID_PRIVATE_KEY);
    if (req.method === 'GET') return configured
      ? res.status(200).json({ vapidPublicKey: publicKey })
      : res.status(503).json({ error: 'Push is not configured' });
    if (req.method !== 'POST' && req.method !== 'DELETE') {
      res.setHeader('Allow', 'GET, POST, DELETE');
      return res.status(405).json({ error: 'Method not allowed' });
    }
    const userId = await deps.requireAuth(req, res);
    if (!userId) return;
    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; }
    catch { return res.status(400).json({ error: 'Invalid request' }); }
    if (body?.accountId !== undefined && body.accountId !== userId) {
      return res.status(412).json({ error: 'Account changed' });
    }
    const endpoint = body?.endpoint;
    if (!allowedPushEndpoint(endpoint)) return res.status(400).json({ error: 'Invalid push endpoint' });
    try {
      if (req.method === 'DELETE') {
        await deps.deleteSubscription(endpoint, userId);
        return res.status(200).json({ ok: true, subscribed: false });
      }
      if (body.action === 'status') {
        return res.status(200).json({ subscribed: await deps.hasSubscription(endpoint, userId) });
      }
      if (!validPushKeys(body.keys)) return res.status(400).json({ error: 'Invalid subscription keys' });
      if (!configured) return res.status(503).json({ error: 'Push is not configured' });
      const saved = await deps.upsertSubscription({ endpoint, userId, ...body.keys });
      return saved ? res.status(200).json({ ok: true, subscribed: true })
        : res.status(409).json({ error: 'Renew this browser subscription' });
    } catch {
      return res.status(503).json({ error: 'Push storage unavailable' });
    }
  };
}

export default createPushSubscriptionHandler();
