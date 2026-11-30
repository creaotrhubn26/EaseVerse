import { authedFetch } from './authed-fetch';
import { getApiUrl } from './query-client';

export function supportsWebPush() {
  return typeof window !== 'undefined' && window.isSecureContext &&
    'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Appen er ikke klar for varsler. Last siden på nytt og prøv igjen.')), 8000);
      }),
    ]);
  } finally { clearTimeout(timer); }
}

async function change(token: string | null, accountId: string, method: 'POST' | 'DELETE', body: object) {
  return authedFetch('/api/notifications/subscribe', token, { method, body: JSON.stringify({ ...body, accountId }) });
}

export async function hasPushSubscription(getToken: () => Promise<string | null>, accountId: string): Promise<boolean> {
  const sub = await (await registration()).pushManager.getSubscription();
  if (!sub || Notification.permission !== 'granted') return false;
  const res = await change(await getToken(), accountId, 'POST', { action: 'status', endpoint: sub.endpoint });
  const result = res.ok ? await res.json() : null;
  if (typeof result?.subscribed !== 'boolean') throw new Error('Kunne ikke sjekke nettvarslene. Prøv igjen.');
  return result.subscribed;
}

function applicationKey(value: string): Uint8Array<ArrayBuffer> {
  const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, char => char.charCodeAt(0));
}

export async function subscribeToPush(getToken: () => Promise<string | null>, accountId: string): Promise<void> {
  // Safari needs the permission prompt directly inside the activation gesture.
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission === 'denied') throw new Error('Nettvarsler er blokkert. Tillat varsler i nettleserinnstillingene og prøv igjen.');
  if (permission !== 'granted') throw new Error('Du kan aktivere nettvarsler når du er klar.');

  const res = await fetch(new URL('/api/notifications/subscribe', getApiUrl()), { cache: 'no-store' });
  const key = res.ok ? (await res.json()).vapidPublicKey : null;
  if (!key) throw new Error('Nettvarsler er ikke tilgjengelige akkurat nå. Prøv igjen.');
  const options = { userVisibleOnly: true, applicationServerKey: applicationKey(key) };
  const manager = (await registration()).pushManager;
  const token = await getToken();
  let sub = await manager.getSubscription();
  const previousKey = sub?.options.applicationServerKey;
  const storedKey = previousKey && new Uint8Array(previousKey);
  if (sub && storedKey && (storedKey.length !== options.applicationServerKey.length || !options.applicationServerKey.every((byte, i) => storedKey[i] === byte))) {
    if (!await sub.unsubscribe()) throw new Error('Kunne ikke fornye varslingsabonnementet. Prøv igjen.');
    sub = null;
  }
  sub ??= await manager.subscribe(options);
  let saved = await change(token, accountId, 'POST', sub.toJSON());
  if (saved.status === 409) {
    // The same browser was previously used by a different account. Issue a fresh endpoint.
    if (!await sub.unsubscribe()) throw new Error('Kunne ikke fornye varslingsabonnementet. Prøv igjen.');
    sub = await manager.subscribe(options);
    saved = await change(token, accountId, 'POST', sub.toJSON());
  }
  if (!saved.ok || (await saved.json()).subscribed !== true) {
    throw new Error('Nettvarslene ble ikke aktivert. Prøv igjen.');
  }
}

export async function unsubscribeFromPush(getToken: () => Promise<string | null>, accountId: string): Promise<void> {
  const sub = await (await registration()).pushManager.getSubscription();
  if (!sub) return;
  const response = await change(await getToken(), accountId, 'DELETE', { endpoint: sub.endpoint });
  if (!response.ok || (await response.json()).subscribed !== false) {
    throw new Error('Kunne ikke slå av nettvarsler. Prøv igjen.');
  }
  // Server delivery is now disabled even if the browser has already removed the endpoint.
  await sub.unsubscribe().catch(() => false);
}
