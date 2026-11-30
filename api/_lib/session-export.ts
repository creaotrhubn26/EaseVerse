import type { VercelRequest, VercelResponse } from "@vercel/node";
import { isAuthConfigured, requireAuth } from "./auth.js";
import { isB2NativeConfigured, nativeDownloadUrl } from "./b2-native.js";
import { getProjectMembership } from "./projects-db.js";
import { getLiveSession, type LiveSessionRow } from "./sessions-db.js";

const dependencies = {
  isAuthConfigured,
  requireAuth,
  getLiveSession,
  getProjectMembership,
  isB2NativeConfigured,
  nativeDownloadUrl,
};
export type SessionExportDependencies = typeof dependencies;
type Kind = "mixdown" | "daw-export";

export function sessionExportKey(kind: Kind, sessionId: string): string {
  return `easeverse/sessions/${sessionId}/${kind === "mixdown" ? "mixdown.wav" : "daw.zip"}`;
}

export function sessionExportStatus(kind: Kind, session: LiveSessionRow) {
  const status = kind === "mixdown" ? session.mixdownStatus : session.dawBundleStatus;
  const url = kind === "mixdown" ? session.mixdownUrl : session.dawBundleUrl;
  // Previously completed exports can have a saved URL without a status.
  return status ?? (url ? "done" : null);
}

export function sessionExportHandler(
  kind: Kind,
  serve: (req: VercelRequest, res: VercelResponse, session: LiveSessionRow) => Promise<unknown>,
  deps: SessionExportDependencies = dependencies,
) {
  return async (req: VercelRequest, res: VercelResponse) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (req.method !== "GET" && req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed" });
    }
    if (!deps.isAuthConfigured()) return res.status(503).json({ error: "Auth is not configured." });
    const userId = await deps.requireAuth(req, res);
    if (!userId) return;

    const sessionId = req.query.id;
    if (typeof sessionId !== "string" || !sessionId) return res.status(400).json({ error: "id required" });
    const session = await deps.getLiveSession(sessionId);
    if (!session) return res.status(404).json({ error: "Session not found" });
    if (!await deps.getProjectMembership(session.projectId, userId)) {
      return res.status(403).json({ error: "Not a project member" });
    }
    if (req.method !== "GET" || !req.query.download) return serve(req, res, session);

    if (sessionExportStatus(kind, session) !== "done") {
      return res.status(409).json({ error: "Export is not ready" });
    }
    if (!deps.isB2NativeConfigured()) return res.status(503).json({ error: "B2 storage is not configured." });
    try {
      const url = await deps.nativeDownloadUrl(sessionExportKey(kind, session.id), 300);
      return req.query.format === "json" ? res.json({ url }) : res.redirect(302, url);
    } catch {
      return res.status(503).json({ error: "Could not open the export. Try again." });
    }
  };
}
