import { creatorHubApiUrl } from "./auth-upstream.js";

export async function fetchCreatorHubProjectCover(ownerUserId: string, audioReviewProjectId: string): Promise<string | null> {
  const origin = creatorHubApiUrl();
  const apiKey = process.env.EXTERNAL_API_KEY?.trim();
  if (!origin || !apiKey) return null;
  try {
    const response = await fetch(new URL("/api/integrations/easeverse/project-cover", origin), {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": apiKey },
      body: JSON.stringify({ ownerUserId, audioReviewProjectId }),
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return null;
    const { coverUrl } = await response.json();
    if (typeof coverUrl !== "string" || coverUrl.length > 3_000_000) return null;
    if (/^data:image\/(png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/]+=*$/i.test(coverUrl)) return coverUrl;
    if (!/^https:\/\//i.test(coverUrl) && !/^\/(?!\/)/.test(coverUrl)) return null;
    const url = new URL(coverUrl, origin);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
