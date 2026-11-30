/** Run with EASEVERSE_TEST_DATABASE_URL pointing to a disposable local database. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Pool } from "pg";
import comps from "../api/takes/comps";
import { createProject, addProjectMember } from "../api/_lib/projects-db";
import { createLiveSession } from "../api/_lib/sessions-db";
import { createComp, createTake, markTakeDone } from "../api/_lib/takes-db";

test("project and session comp sources remain scoped, and a missing take preserves the plan", async t => {
  const database = process.env.EASEVERSE_TEST_DATABASE_URL;
  assert.ok(database, "Set EASEVERSE_TEST_DATABASE_URL to a disposable local database");
  const address = new URL(database);
  const host = address.searchParams.get("host") || address.hostname;
  assert.ok(host.startsWith("/") || host === "127.0.0.1" || host === "localhost");
  process.env.DATABASE_URL = database;
  const pool = new Pool({ connectionString: database });
  t.after(() => pool.end());
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(new URL(url).pathname, "/api/auth/user");
    const id = new Headers(init.headers).get("authorization")!.replace(/^Bearer /, "");
    return Response.json({ authenticated: true, user: { id, email: `${id}@example.test` } });
  });
  async function request(actor: string, query: Record<string, string>, body?: object) {
    let code = 200;
    let json: any;
    const response = {
      status(value: number) { code = value; return this; }, setHeader() {},
      json(value: unknown) { json = value; return this; },
    };
    await comps({ method: body ? "PUT" : "GET", headers: { authorization: `Bearer ${actor}` }, query, body } as never, response as never);
    return { code, json };
  }

  const track = `duet-${randomUUID()}`;
  const project = await createProject({ name: track, ownerUserId: "producer" });
  const other = await createProject({ name: track, ownerUserId: "other" });
  assert.ok(project && other);
  await addProjectMember({ projectId: project.id, userId: "artist", role: "vocalist", invitedByUserId: "producer" });
  await addProjectMember({ projectId: project.id, userId: "observer", role: "observer", invitedByUserId: "producer" });
  const session = await createLiveSession({ projectId: project.id, externalTrackId: track, startedByUserId: "producer" });
  assert.ok(session);
  async function take(userId: string, projectId: string | null, liveSessionId?: string) {
    const id = randomUUID();
    await createTake({ id, userId, projectId, liveSessionId, externalTrackId: liveSessionId ? null : track, filename: id, storageUrl: `/api/takes/${id}/audio` });
    await markTakeDone(id, 4);
    return id;
  }
  const first = await take("producer", project.id);
  const second = await take("artist", null, session.id);
  const privateTake = await take("producer", null);
  const unrelated = await take("other", other.id);
  const shared = await createComp({ name: "Shared duet", projectId: project.id, externalTrackId: track, createdByUserId: "producer" });
  const personal = await createComp({ name: "Personal", externalTrackId: track, createdByUserId: "producer" });
  assert.ok(shared && personal);
  const segments = [{ takeId: first, startSec: 0, endSec: 1.25 }, { takeId: second, startSec: 1.5, endSec: 3.25 }];
  assert.equal((await request("artist", { id: shared.id }, { segments })).code, 200);
  for (const actor of ["producer", "artist", "observer"]) {
    const { code, json } = await request(actor, { id: shared.id });
    assert.equal(code, 200);
    assert.deepEqual(json.takes.map((source: { id: string }) => source.id).sort(), [first, second].sort());
  }
  assert.equal((await request("other", { id: shared.id })).code, 404);
  assert.equal((await request("artist", { id: personal.id })).code, 404);
  assert.equal((await request("observer", { id: shared.id }, { segments })).code, 403);
  assert.deepEqual((await request("artist", { trackId: track })).json.comps.map((comp: { id: string }) => comp.id), [shared.id]);
  assert.deepEqual((await request("other", { trackId: track })).json.comps, []);
  const privateSegments = [{ takeId: privateTake, startSec: 0, endSec: 1 }];
  assert.equal((await request("producer", { id: personal.id }, { segments: privateSegments })).code, 200);
  assert.equal((await request("producer", { id: personal.id }, { segments })).code, 400);
  for (const invalidTake of [privateTake, unrelated]) {
    assert.equal((await request("producer", { id: shared.id }, { segments: [...segments, { ...segments[0], takeId: invalidTake }] })).code, 400);
  }
  await pool.query("DELETE FROM takes WHERE id = $1", [second]);
  const afterDeletion = (await request("artist", { id: shared.id })).json;
  assert.deepEqual(afterDeletion.segments.map((segment: { takeId: string }) => segment.takeId), [first, second]);
  assert.deepEqual(afterDeletion.takes.map((source: { id: string }) => source.id), [first]);
});
