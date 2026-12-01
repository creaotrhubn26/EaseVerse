import assert from "node:assert/strict";
import test from "node:test";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createAuditionsHandler } from "../api/sound-room/auditions";
import { createAuditionNoticeHandler } from "../api/v1/collab/audition-notice";
import { soundRoomAuditions } from "../api/_lib/creatorhub-storage";

const id = "11111111-1111-4111-8111-111111111111";
const scope = {
  actorUserId: "artist",
  ownerUserId: "producer",
  audioReviewProjectId: "studio",
  externalTrackId: "track",
};

function response() {
  const result = { status: 200, body: undefined as unknown };
  const res = {
    setHeader() {},
    status(code: number) {
      result.status = code;
      return res;
    },
    json(value: unknown) {
      result.body = value;
      return res;
    },
  };
  return { res: res as unknown as VercelResponse, result };
}
function post(body: unknown) {
  return { method: "POST", body, headers: {} } as VercelRequest;
}

test("artist bridge accepts existing requests only and takes its actor and project scope from the session", async () => {
  let calls = 0;
  const handler = createAuditionsHandler({
    auth: async () => scope.actorUserId,
    context: async (project, user) => {
      assert.equal(user, scope.actorUserId);
      return project === "linked" ? scope : null;
    },
    upstream: async (operation, context, body) => {
      calls++;
      assert.equal(operation, id + "/uploads");
      assert.deepEqual(context, scope);
      assert.deepEqual(body, {
        filename: "test.mp4",
        contentType: "video/mp4",
        sizeBytes: 32,
      });
      return { takeId: id };
    },
  });
  const body = {
    action: "upload",
    projectId: "linked",
    auditionId: id,
    filename: "test.mp4",
    sizeBytes: 32,
    contentType: "video/mp4",
    actorUserId: "someone-else",
    ownerUserId: "someone-else",
  };
  for (const [input, status] of [
    [{ ...body, action: "start" }, 400],
    [{ ...body, projectId: "unlinked" }, 404],
    [
      { ...body, action: "submit", clientRequestId: id, takeIds: [id, id] },
      400,
    ],
    [body, 200],
  ] as const) {
    const { res, result } = response();
    await handler(post(input), res);
    assert.equal(result.status, status);
  }
  assert.equal(calls, 1);
});

test("audition storage bridge sends requests only to an allowed operation with server-verified scope", async () => {
  const options = {
    apiUrl: "https://studio.example.test",
    apiKey: "local-test-service-key",
    fetchImpl: async (url: URL | RequestInfo, init?: RequestInit) => {
      assert.equal(
        String(url),
        "https://studio.example.test/api/integrations/easeverse/auditions/" +
          id +
          "/submit"
      );
      assert.equal(
        new Headers(init?.headers).get("x-api-key"),
        "local-test-service-key"
      );
      assert.equal(init?.redirect, "error");
      assert.deepEqual(JSON.parse(String(init?.body)), {
        ...scope,
        takeIds: [id],
      });
      return Response.json({ received: true });
    },
  };
  assert.throws(
    () => soundRoomAuditions("start", scope, {}, options),
    /invalid_audition_operation/
  );
  await soundRoomAuditions(
    id + "/submit",
    scope,
    { actorUserId: "untrusted", takeIds: [id] },
    options
  );
});

test("a producer notice goes only to the linked artist and deep-links to that artist’s EaseVerse project", async () => {
  const body = {
    ...scope,
    recipientUserId: "artist",
    auditionId: id,
    kind: "requested",
  };
  let pushes = 0;
  const handler = createAuditionNoticeHandler({
    auth: () => true,
    project: async (input) =>
      input.recipientUserId === "artist" ? "local-project" : null,
    push: async ({ userIds, payload }) => {
      pushes++;
      assert.deepEqual(userIds, ["artist"]);
      assert.equal(payload.url, "/audition/" + id + "?projectId=local-project");
      assert.equal(payload.title, "EaseVerse Audition");
      return { sent: 1, pruned: 0 };
    },
  });
  for (const kind of ["requested", "declined"]) {
    for (const recipientUserId of ["artist", "unlinked"]) {
      const { res, result } = response();
      await handler(post({ ...body, kind, recipientUserId }), res);
      assert.equal(result.status, 200);
    }
  }
  assert.equal(pushes, 2);
});
