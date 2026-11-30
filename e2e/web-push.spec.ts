import { expect, test } from '@playwright/test';

test('Studio confirms the current account subscription, renews shared devices and retries failed opt-out', async ({ page }) => {
  await page.addInitScript(() => {
    const old = 'https://web.push.apple.com/test-old';
    const fresh = 'https://web.push.apple.com/test-new';
    const state = localStorage.getItem('qa-endpoint');
    if (state === null) localStorage.setItem('qa-endpoint', old);
    Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'granted' });
    const subscription = (endpoint: string) => ({
      endpoint, options: {}, toJSON: () => ({ endpoint, keys: { p256dh: 'isolated', auth: 'isolated' } }),
      unsubscribe: async () => { localStorage.setItem('qa-endpoint', ''); return true; },
    });
    const pushManager = {
      getSubscription: async () => { const ep = localStorage.getItem('qa-endpoint'); return ep ? subscription(ep) : null; },
      subscribe: async () => { localStorage.setItem('qa-endpoint', fresh); return subscription(fresh); },
    };
    Object.defineProperty(navigator.serviceWorker, 'ready', { configurable: true, value: Promise.resolve({ pushManager }) });
  });
  const account = 'artist-b';
  const rows = new Map([['https://web.push.apple.com/test-old', 'artist-a']]);
  let refuseRegistration = true, refuseDeletion = true;
  await page.route('**/api/**', route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === '/api/auth/session') return route.fulfill({ json: { authenticated: true, user: { id: account, email: 'artist@example.test', name: 'Artist' } } });
    if (path === '/api/users/me') return route.fulfill({ json: { userId: account, status: 'approved', studioAccess: { canProduce: false, projectIds: ['project'] } } });
    if (path === '/api/booth') return route.fulfill({ json: { trackId: 'track', projectId: 'project', project: { id: 'project', name: 'Room' }, lyrics: null, referenceTrack: null, takes: [] } });
    if (path !== '/api/notifications/subscribe') return route.fulfill({ status: 404, json: {} });
    if (req.method() === 'GET') return route.fulfill({ json: { vapidPublicKey: 'BA' } });
    const body = req.postDataJSON();
    expect(body.accountId).toBe(account);
    if (body.action === 'status') return route.fulfill({ json: { subscribed: rows.get(body.endpoint) === account } });
    if (req.method() === 'DELETE') {
      if (refuseDeletion) return route.fulfill({ status: 503, json: {} });
      rows.delete(body.endpoint);
      return route.fulfill({ json: { subscribed: false } });
    }
    if (rows.has(body.endpoint) && rows.get(body.endpoint) !== account) return route.fulfill({ status: 409, json: {} });
    if (refuseRegistration) return route.fulfill({ status: 503, json: {} });
    rows.set(body.endpoint, account);
    return route.fulfill({ json: { subscribed: true } });
  });
  const on = page.getByRole('button', { name: 'Aktiver nettvarsler' });
  const off = page.getByRole('button', { name: 'Slå av nettvarsler' });
  await page.goto('/booth/track?projectId=project');
  await on.click();
  await expect(page.getByRole('alert')).toContainText('Nettvarslene ble ikke aktivert');
  expect(rows.size).toBe(1);
  refuseRegistration = false;
  await on.click();
  await expect(off).toBeEnabled();
  await page.reload();
  await off.click();
  await expect(page.getByRole('alert')).toContainText('Kunne ikke slå av nettvarsler');
  expect(rows.get('https://web.push.apple.com/test-new')).toBe(account);
  refuseDeletion = false;
  await off.click();
  await expect(on).toBeEnabled();
  expect([...rows.values()]).toEqual(['artist-a']);
});
