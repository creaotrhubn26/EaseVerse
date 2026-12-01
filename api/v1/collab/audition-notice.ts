import type { VercelRequest, VercelResponse } from "@vercel/node";
import { z } from "zod";
import { requireExternalKey } from "../../_lib/collab-store.js";
import { auditionNoticeProject } from "../../_lib/creatorhub-project-links.js";
import { pushToUsers } from "../../_lib/push-send.js";

const id = z.string().min(1).max(180);
const notice = z.object({
  ownerUserId: id,
  externalTrackId: id,
  audioReviewProjectId: id,
  recipientUserId: id,
  auditionId: z.string().uuid(),
  kind: z.enum(["requested", "revision_requested", "approved", "declined"]),
});
const messages = {
  requested: "Produsenten har invitert deg til en audition.",
  revision_requested: "Produsenten har bedt om et nytt opptak.",
  approved: "Produsenten har godkjent auditionen din.",
  declined: "Du har fått svar fra produsenten. Åpne auditionen for å lese beskjeden.",
};
export function createAuditionNoticeHandler(
  deps = {
    auth: requireExternalKey,
    project: auditionNoticeProject,
    push: pushToUsers,
  }
) {
  return async (req: VercelRequest, res: VercelResponse) => {
    res.setHeader("Cache-Control", "private, no-store");
    if (!deps.auth(req, res)) return;
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "method_not_allowed" });
    }
    const input = notice.safeParse(req.body);
    if (!input.success)
      return res.status(400).json({ error: "invalid_notice" });
    try {
      const item = input.data;
      const projectId = await deps.project(item);
      if (projectId) {
        await deps.push({
          userIds: [item.recipientUserId],
          payload: {
            title: "EaseVerse Audition",
            body: messages[item.kind],
            tag: "audition-" + item.auditionId,
            url:
              "/audition/" +
              item.auditionId +
              "?projectId=" +
              encodeURIComponent(projectId),
          },
        });
      }
      return res.status(200).json({ received: true });
    } catch {
      return res.status(503).json({ error: "notice_unavailable" });
    }
  };
}
export default createAuditionNoticeHandler();
