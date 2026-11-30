import assert from "node:assert/strict";
import test from "node:test";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createMixdownHandler } from "../api/sessions/mixdown";
import { createDawExportHandler } from "../api/sessions/daw-export";
import type { SessionExportDependencies } from "../api/_lib/session-export";
import type { LiveSessionRow } from "../api/_lib/sessions-db";

const sessionId = "qa-session";
const projectId = "qa-project";

function response() {
  return {
    statusCode: 200, body: undefined as unknown, location: "", headers: new Map<string, string>(),
    setHeader(name: string, value: string) { this.headers.set(name, value); return this; },
    status(code: number) { this.statusCode = code; return this; },
    json(data: unknown) { this.body = data; return this; },
    redirect(code: number, url: string) { this.statusCode = code; this.location = url; return this; },
  };
}

for (const { create, filename, name } of [
  { name: "mixdown", create: createMixdownHandler, filename: "mixdown.wav" },
  { name: "DAW bundle", create: createDawExportHandler, filename: "daw.zip" },
]) {
  async function run(opts: {
    signedIn?: boolean; member?: boolean; missing?: boolean; format?: string;
    download?: boolean; status?: "done" | "processing" | null;
  } = {}) {
    const events: string[] = [];
    const res = response();
    const status = opts.status === undefined ? "done" : opts.status;
    const session = {
      id: sessionId, projectId, mixdownStatus: status, dawBundleStatus: status,
      mixdownUrl: "/previously-saved-mix", dawBundleUrl: "/previously-saved-zip",
    } as LiveSessionRow;
    const deps: SessionExportDependencies = {
      isAuthConfigured: () => true,
      requireAuth: async (_req, reply) => {
        events.push("auth");
        if (opts.signedIn !== false) return "test-member";
        reply.status(401).json({ error: "Sign in" });
        return null;
      },
      getLiveSession: async id => { events.push("session"); assert.equal(id, sessionId); return opts.missing ? null : session; },
      getProjectMembership: async (id, actor) => {
        events.push("membership"); assert.equal(id, projectId); assert.equal(actor, "test-member");
        return opts.member === false ? null : { projectId, userId: actor, role: "vocalist", email: null, invitedByUserId: null, joinedAt: "2026-01-01" };
      },
      isB2NativeConfigured: () => true,
      nativeDownloadUrl: async (key, seconds) => {
        events.push("sign"); assert.equal(key, `easeverse/sessions/${sessionId}/${filename}`); assert.equal(seconds, 300);
        return `https://fixture.invalid/${filename}`;
      },
    };
    const query: Record<string, string> = { id: sessionId };
    if (opts.download !== false) query.download = "1";
    if (opts.format) query.format = opts.format;
    await create(deps)({ method: "GET", query } as VercelRequest, res as unknown as VercelResponse);
    assert.equal(res.headers.get("Cache-Control"), "private, no-store");
    return { res, events };
  }

  test(`${name} requires the app session and membership before signing`, async () => {
    const absent = await run({ signedIn: false });
    assert.equal(absent.res.statusCode, 401); assert.deepEqual(absent.events, ["auth"]);
    const unknown = await run({ missing: true });
    assert.equal(unknown.res.statusCode, 404); assert.deepEqual(unknown.events, ["auth", "session"]);
    const nonmember = await run({ member: false });
    assert.equal(nonmember.res.statusCode, 403); assert.deepEqual(nonmember.events, ["auth", "session", "membership"]);
  });

  test(`${name} signs a completed file for a member, including legacy completed exports`, async () => {
    const web = await run();
    assert.equal(web.res.statusCode, 302);
    assert.equal(web.res.location, `https://fixture.invalid/${filename}`);
    assert.deepEqual(web.events, ["auth", "session", "membership", "sign"]);
    const mobile = await run({ format: "json", status: null });
    assert.deepEqual(mobile.res.body, { url: `https://fixture.invalid/${filename}` });
    assert.deepEqual(mobile.events, web.events);
    const legacyStatus = await run({ download: false, status: null });
    assert.equal((legacyStatus.res.body as {status: string}).status, "done");
  });

  test(`${name} status polling and unfinished downloads never sign a file`, async () => {
    const waiting = await run({ status: "processing" });
    assert.equal(waiting.res.statusCode, 409);
    const poll = await run({ download: false, status: "processing" });
    assert.equal(poll.res.statusCode, 200); assert.equal((poll.res.body as {status: string}).status, "processing");
    assert.deepEqual(poll.events, ["auth", "session", "membership"]);
    assert.deepEqual(waiting.events, poll.events);
  });
}
