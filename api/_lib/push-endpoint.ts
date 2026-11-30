// Browser-issued HTTPS endpoints on the push providers supported by EaseVerse.
export function allowedPushEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 4096 || value.trim() !== value) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || url.pathname === '/') return false;
    const host = url.hostname;
    return host === 'fcm.googleapis.com' || host === 'updates.push.services.mozilla.com' ||
      host.endsWith('.push.apple.com') || host.endsWith('.notify.windows.com');
  } catch { return false; }
}

export function validPushKeys(keys: unknown): keys is { p256dh: string; auth: string } {
  if (!keys || typeof keys !== 'object') return false;
  const { p256dh, auth } = keys as Record<string, unknown>;
  return typeof p256dh === 'string' && /^[A-Za-z0-9_-]{87}=?$/.test(p256dh) &&
    Buffer.from(p256dh, 'base64url')[0] === 4 && typeof auth === 'string' && /^[A-Za-z0-9_-]{22}(==)?$/.test(auth);
}
