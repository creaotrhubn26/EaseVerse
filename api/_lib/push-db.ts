import { Pool } from "pg";

let pool: Pool | null = null;
let schemaReady: Promise<void> | undefined;

function getPool(): Pool {
  if (!process.env.DATABASE_URL) throw new Error("Push storage unavailable");
  if (!pool) {
    pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 3 });
  }
  return pool;
}

async function ensureSchema(): Promise<void> {
  if (schemaReady) return schemaReady;
  schemaReady = getPool().query(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS push_subs_user_idx ON push_subscriptions (user_id);
  `).then(() => undefined).catch(error => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

export type PushSubscriptionRow = {
  endpoint: string;
  userId: string;
  p256dh: string;
  auth: string;
  createdAt: string;
};

export async function upsertSubscription(args: {
  endpoint: string;
  userId: string;
  p256dh: string;
  auth: string;
}): Promise<boolean> {
  const p = getPool();
  await ensureSchema();
  const result = await p.query(
    `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (endpoint) DO UPDATE SET
       p256dh = EXCLUDED.p256dh,
       auth = EXCLUDED.auth,
       last_seen_at = NOW()
     WHERE push_subscriptions.user_id=EXCLUDED.user_id`,
    [args.endpoint, args.userId, args.p256dh, args.auth],
  );
  return result.rowCount === 1;
}

export async function hasSubscription(endpoint: string, userId: string): Promise<boolean> {
  const p = getPool();
  await ensureSchema();
  const result = await p.query('SELECT 1 FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2', [endpoint, userId]);
  return result.rowCount === 1;
}

export async function deleteSubscription(endpoint: string, userId: string): Promise<void> {
  const p = getPool();
  await ensureSchema();
  await p.query(`DELETE FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2`, [endpoint, userId]);
}

export async function listSubscriptionsForUsers(
  userIds: string[],
): Promise<PushSubscriptionRow[]> {
  if (userIds.length === 0) return [];
  const p = getPool();
  await ensureSchema();
  const { rows } = await p.query<{
    endpoint: string;
    user_id: string;
    p256dh: string;
    auth: string;
    created_at: string;
  }>(`SELECT endpoint, user_id, p256dh, auth, created_at
      FROM push_subscriptions WHERE user_id = ANY($1::text[])`, [userIds]);
  return rows.map((r) => ({
    endpoint: r.endpoint,
    userId: r.user_id,
    p256dh: r.p256dh,
    auth: r.auth,
    createdAt: r.created_at,
  }));
}
