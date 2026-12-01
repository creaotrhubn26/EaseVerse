import type { VercelRequest, VercelResponse } from "@vercel/node";
import { fetchUserEmail, isAuthConfigured, requireAuth } from "../_lib/auth.js";
import { createProject, listProjectsForUser } from "../_lib/projects-db.js";
import { listArtistAuditionProjects } from "../_lib/creatorhub-project-links.js";
import { requireProducer } from "../_lib/studio-producer.js";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isAuthConfigured()) {
    return res.status(503).json({ error: "Auth is not configured." });
  }
  const userId = await requireAuth(req, res);
  if (!userId) return;

  if (req.method === "GET") {
    if (req.query?.for === 'auditions') {
      res.setHeader('Cache-Control', 'private, no-store');
      try {
        return res.status(200).json({ projects: await listArtistAuditionProjects(userId) });
      } catch {
        return res.status(503).json({ error: 'audition_projects_unavailable' });
      }
    }
    const projects = await listProjectsForUser(userId);
    return res.status(200).json({ projects });
  }

  if (req.method === "POST") {
    if (!await requireProducer(req, res, userId)) return;
    const body = (typeof req.body === "string" ? JSON.parse(req.body) : req.body) as {
      name?: string;
    };
    const name = (body.name || "").trim();
    if (!name) return res.status(400).json({ error: "name required" });
    const email = await fetchUserEmail(userId);
    const project = await createProject({ name, ownerUserId: userId, ownerEmail: email, producerVerified: true });
    if (!project) return res.status(503).json({ error: "Database not available" });
    return res.status(200).json({ project });
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed" });
}
