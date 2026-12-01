const EASEVERSE_INTERNAL_ORIGIN = "https://easeverse.invalid";

/** Resume only explicitly supported local screens after authentication. */
export function safeCreatorHubAuthNextPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  if (
    !candidate ||
    candidate.length > 2_000 ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//")
  ) {
    return null;
  }
  try {
    const parsed = new URL(candidate, EASEVERSE_INTERNAL_ORIGIN);
    if (parsed.origin !== EASEVERSE_INTERNAL_ORIGIN) {
      return null;
    }
    if (parsed.pathname === '/audition' || parsed.pathname === '/audition/') return '/audition';
    if (/^\/audition\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(parsed.pathname)) {
      const ids = parsed.searchParams.getAll('projectId');
      if (ids.length !== 1 || !/^[a-z0-9_-]{1,160}$/i.test(ids[0])) return null;
      const capture = parsed.searchParams.getAll('capture');
      const record = capture.length === 1 && capture[0] === '1';
      return parsed.pathname + '?projectId=' + encodeURIComponent(ids[0]) + (record ? '&capture=1' : '');
    }
    if (parsed.pathname === '/sing') return '/';
    if (['/', '/lyrics', '/sessions', '/profile', '/projects', '/warmup', '/easepocket', '/mindfulness', '/pro-tools', '/companion', '/admin'].includes(parsed.pathname)) return parsed.pathname;
    if (/^\/(?:session(?:\/live)?|session-review|practice|projects|comp)\/[A-Za-z0-9_-]{1,160}$/.test(parsed.pathname)) return parsed.pathname;
    if (/^\/booth\/[A-Za-z0-9_-]{1,160}$/.test(parsed.pathname)) {
      const query = new URLSearchParams();
      for (const key of ['projectId', 'takeId']) {
        const id = parsed.searchParams.get(key);
        if (id && /^[A-Za-z0-9_-]{1,160}$/.test(id)) query.set(key, id);
      }
      const search = query.toString();
      return parsed.pathname + (search ? '?' + search : '');
    }
    if (parsed.pathname === '/account-deletion') return '/account-deletion';
    if (parsed.pathname === "/integrations/creatorhub")
      return `${parsed.pathname}${parsed.search}`;
    if (/^\/sound-room\/invite\/inv_[A-Za-z0-9_-]{16,76}\/?$/.test(parsed.pathname))
      return parsed.pathname;
    if (parsed.pathname === "/warmup-session") {
      const projectId = parsed.searchParams.get("projectId");
      if (!projectId || !/^[A-Za-z0-9_-]{1,120}$/.test(projectId)) return null;
      return `/warmup-session?projectId=${encodeURIComponent(projectId)}`;
    }
    return null;
  } catch {
    return null;
  }
}
