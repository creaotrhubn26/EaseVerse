import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { requireAuth } from "../_lib/auth.js";
import {
  soundRoomAuditions,
  SoundRoomStorageError,
} from "../_lib/creatorhub-storage.js";

import { auditionArtistContext } from "../_lib/creatorhub-project-links.js";

const project = z.string().regex(/^[a-zA-Z0-9_-]{1,160}$/);
const uuid = z.string().uuid();
const requestBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list"), projectId: project }),
  z.object({
    action: z.literal("upload"),
    projectId: project,
    auditionId: uuid,
    filename: z.string().trim().min(1).max(200),
    contentType: z.string().min(1).max(128),
    sizeBytes: z
      .number()
      .int()
      .positive()
      .max(128 * 1024 * 1024),
  }),
  z.object({
    action: z.literal("submit"),
    projectId: project,
    auditionId: uuid,
    clientRequestId: uuid,
    takeIds: z
      .array(uuid)
      .min(1)
      .max(5)
      .refine((ids) => new Set(ids).size === ids.length),
  }),
  z.object({
    action: z.literal("playback"),
    projectId: project,
    auditionId: uuid,
    takeId: uuid,
  }),
]);

export function createAuditionsHandler(
  deps = {
    auth: requireAuth,
    context: auditionArtistContext,
    upstream: soundRoomAuditions,
  }
) {
  return async (req: VercelRequest, res: VercelResponse) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "method_not_allowed" });
    }
    const actor = await deps.auth(req, res);
    if (!actor) return;
    const parsed = requestBody.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "invalid_audition_request" });
    const body = parsed.data;
    try {
      const context = await deps.context(body.projectId, actor);
      if (!context)
        return res.status(404).json({ error: "audition_not_available" });
      switch (body.action) {
        case "list":
          return res.json(await deps.upstream("list", context));
        case "upload":
          return res.json(
            await deps.upstream(body.auditionId + "/uploads", context, {
              filename: body.filename,
              contentType: body.contentType,
              sizeBytes: body.sizeBytes,
            })
          );
        case "submit":
          return res.json(
            await deps.upstream(body.auditionId + "/submit", context, {
              clientRequestId: body.clientRequestId,
              takeIds: body.takeIds,
            })
          );
        case "playback":
          return res.json(
            await deps.upstream(
              body.auditionId + "/takes/" + body.takeId + "/playback",
              context
            )
          );
      }
    } catch (e) {
      const status = e instanceof SoundRoomStorageError ? e.status : 503;
      return res
        .status(status === 403 ? 404 : status)
        .json({ error: "audition_request_failed" });
    }
  };
}
export default createAuditionsHandler();
