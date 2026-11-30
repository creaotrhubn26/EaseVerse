import assert from 'node:assert/strict';
import test from 'node:test';
import { createECDH } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { allowedPushEndpoint, validPushKeys } from '../api/_lib/push-endpoint';
import { createPushSubscriptionHandler } from '../api/notifications/subscribe';

const endpoint = 'https://updates.push.services.mozilla.com/wpush/v2/test-only';
const keys = { p256dh: createECDH('prime256v1').generateKeys('base64url'), auth: Buffer.alloc(16, 7).toString('base64url') };

test('accepts Web Push providers and validates browser subscription keys', () => {
  for (const host of ['fcm.googleapis.com', 'web.push.apple.com', 'updates.push.services.mozilla.com', 'wns2-bl2p.notify.windows.com']) {
    assert.equal(allowedPushEndpoint('https://' + host + '/synthetic'), true);
  }
  for (const value of ['https://example.invalid/test', 'http://web.push.apple.com/test', 'https://web.push.apple.com:1234/test', 'https://fcm.googleapis.com.evil.invalid/test']) {
    assert.equal(allowedPushEndpoint(value), false);
  }
  assert.equal(validPushKeys(keys), true);
  assert.equal(validPushKeys({ ...keys, auth: 'invalid' }), false);
});

test('subscription state is private, idempotent and reports storage and account conflicts', async t => {
  const rows = new Map<string, string>();
  let user: string | null = 'a', offline = false;
  const previous = { public: process.env.VAPID_PUBLIC_KEY, private: process.env.VAPID_PRIVATE_KEY };
  process.env.VAPID_PUBLIC_KEY = keys.p256dh;
  process.env.VAPID_PRIVATE_KEY = 'fixture';
  t.after(() => {
    for (const [key, value] of [['VAPID_PRIVATE_KEY', previous.private], ['VAPID_PUBLIC_KEY', previous.public]] as const) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  });
  const handler = createPushSubscriptionHandler({
    requireAuth: async (_req, res) => { if (!user) res.status(401).json({}); return user; },
    hasSubscription: async (ep, owner) => rows.get(ep) === owner,
    upsertSubscription: async ({ endpoint: ep, userId }) => {
      if (offline) throw new Error('Test DB unavailable');
      if (rows.has(ep) && rows.get(ep) !== userId) return false;
      rows.set(ep, userId); return true;
    },
    deleteSubscription: async (ep, owner) => { if (rows.get(ep) === owner) rows.delete(ep); },
  });
  async function request(method: string, body: object) {
    const res = { code: 200, body: {} as { subscribed?: boolean }, setHeader() {},
      status(code: number) { this.code = code; return this; }, json(value: object) { this.body = value; return this; } };
    await handler({ method, body } as never, res as never);
    return res;
  }
  assert.equal((await request('POST', { endpoint, keys })).body.subscribed, true);
  assert.equal((await request('POST', { endpoint, keys })).body.subscribed, true);
  assert.equal((await request('POST', { endpoint, action: 'status' })).body.subscribed, true);
  user = 'b';
  assert.equal((await request('POST', { endpoint, action: 'status' })).body.subscribed, false);
  assert.equal((await request('POST', { endpoint, keys, accountId: 'a' })).code, 412);
  assert.equal((await request('POST', { endpoint, keys })).code, 409);
  await request('DELETE', { endpoint });
  assert.equal(rows.get(endpoint), 'a');
  user = 'a';
  assert.equal((await request('DELETE', { endpoint })).body.subscribed, false);
  offline = true;
  assert.equal((await request('POST', { endpoint, keys })).code, 503);
  user = null;
  assert.equal((await request('POST', { endpoint, action: 'status' })).code, 401);
});

test('the service worker only displays take details for the verified current artist', async () => {
  const script = await readFile('public/sw.js', 'utf8');
  let activeUser: string | null = 'artist-a';
  let receive!: (event: { data: { json: () => object }; waitUntil: (task: Promise<void>) => void }) => void;
  let shown = { title: '', body: '', url: '' };
  vm.runInNewContext(script, {
    URL, AbortSignal,
    self: {
      addEventListener: (kind: string, cb: typeof receive) => { if (kind === 'push') receive = cb; },
      location: { origin: 'https://easeverse.example.test' },
      registration: { showNotification: (title: string, options: { body: string; data: { url: string } }) => {
        shown = { title, body: options.body, url: options.data.url };
      }},
    },
    fetch: async () => Response.json({ authenticated: Boolean(activeUser), user: { id: activeUser } }),
  });
  const incoming = { recipientId: 'artist-a', details: { title: 'Keeper marked', body: 'Private take.wav', url: '/booth/test?projectId=p' } };
  async function deliver() {
    let finished!: Promise<void>;
    receive({ data: { json: () => incoming }, waitUntil: task => { finished = task; } });
    await finished;
  }
  await deliver();
  assert.equal(shown.body, incoming.details.body);
  assert.equal(shown.url, incoming.details.url);
  for (activeUser of ['artist-b', null]) {
    await deliver();
    assert.equal(shown.title, 'EaseVerse');
    assert.notEqual(shown.body, incoming.details.body);
    assert.equal(shown.url, '/');
  }
});
