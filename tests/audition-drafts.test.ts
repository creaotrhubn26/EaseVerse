import test from "node:test";
import assert from "node:assert/strict";
import {
  auditionDraftScope,
  auditionDeliveryFilename,
  auditionDurationLabel,
  numberAuditionDrafts,
  describeDraft,
  deliverAudition,
  mayReplaceAuditionAttempt,
  MAX_AUDITION_BYTES,
  validateAuditionSelection,
  type PendingAudition,
} from "../lib/audition-drafts";

test("drafts belong to one signed-in user, project and audition, even with separators in IDs", () => {
  const values = [
    ["a!b", "c", "d"],
    ["a", "b!c", "d"],
    ["a", "b", "c!d"],
    ["a", "b", "../d"],
    ["x", "b", "c!d"],
  ];
  assert.equal(
    new Set(values.map(([user, p, a]) => auditionDraftScope(user, p, a))).size,
    values.length
  );
  assert.doesNotMatch(auditionDraftScope("artist", "..", "a/b"), /[/.]/);
});
test("media types match server types and capture/import sizes are checked before storage", () => {
  assert.equal(
    describeDraft(
      "a",
      { filename: "x.webm", contentType: "audio/webm;codecs=opus" },
      32
    ).contentType,
    "audio/webm"
  );
  assert.equal(
    describeDraft(
      "a",
      { filename: "file:///my/folder/SONG.M4A", contentType: "" },
      32
    ).filename,
    "SONG.M4A"
  );
  assert.equal(
    describeDraft(
      "a",
      { filename: "x.MOV", contentType: "application/octet-stream" },
      MAX_AUDITION_BYTES
    ).contentType,
    "video/quicktime"
  );
  assert.throws(() =>
    describeDraft(
      "a",
      { filename: "x.mp4", contentType: "video/mp4" },
      MAX_AUDITION_BYTES + 1
    )
  );
  assert.throws(() =>
    describeDraft("a", { filename: "x.mp4", contentType: "video/mp4" }, 0)
  );
  assert.throws(() =>
    describeDraft("a", { filename: "x.mp4", contentType: "text/html" }, 32)
  );
});
test("only the requested number of distinct available drafts can reach confirmation", () => {
  const draft = describeDraft(
    "a",
    { filename: "a.mp4", contentType: "video/mp4" },
    32
  );
  assert.equal(validateAuditionSelection(["a"], [draft], 1), true);
  const audio = { ...draft, id: "music", contentType: "audio/wav" };
  assert.equal(validateAuditionSelection(["music"], [draft, audio], 1), false);
  assert.equal(
    validateAuditionSelection(["a", "music"], [draft, audio], 2),
    true
  );
  for (const ids of [[], ["b"], ["a", "a"]])
    assert.equal(validateAuditionSelection(ids, [draft], 1), false);
  assert.equal(validateAuditionSelection(["a", "a"], [draft], 2), false);
  assert.equal(validateAuditionSelection(["a"], [draft], 2), false);
});
const initial = (): PendingAudition => ({
  round: "first",
  clientRequestId: "stable-request",
  draftIds: ["b", "a"],
  uploaded: {},
});
test("retry after partial upload skips verified files, keeps the order and commits once", async () => {
  let checkpoint = initial();
  const uploads: string[] = [];
  await assert.rejects(
    deliverAudition(checkpoint, {
      persist: async (p) => {
        checkpoint = p;
      },
      upload: async (id) => {
        uploads.push(id);
        if (id === "a") throw new Error("offline");
        return "remote-" + id;
      },
      submit: async () =>
        assert.fail("No submission until every selected file has uploaded"),
    }),
    /offline/
  );
  const receipt = await deliverAudition(checkpoint, {
    persist: async (p) => {
      checkpoint = p;
    },
    upload: async (id) => {
      uploads.push(id);
      return "remote-" + id;
    },
    submit: async (id, ids) => {
      assert.equal(id, "stable-request");
      assert.deepEqual(ids, ["remote-b", "remote-a"]);
      return "receipt";
    },
  });
  assert.equal(receipt, "receipt");
  assert.deepEqual(uploads, ["b", "a", "a"]);
});
test("lost receipt retries the identical operation across restarting the app", async () => {
  let checkpoint = initial();
  const requests: unknown[] = [];
  await assert.rejects(
    deliverAudition(checkpoint, {
      persist: async (p) => {
        checkpoint = p;
      },
      upload: async (id) => "remote-" + id,
      submit: async (id, ids) => {
        requests.push([id, ids]);
        throw new Error("lost response");
      },
    }),
    /lost response/
  );
  await deliverAudition(JSON.parse(JSON.stringify(checkpoint)), {
    persist: async () => {},
    upload: async () => assert.fail("No new bytes required"),
    submit: async (id, ids) => {
      requests.push([id, ids]);
    },
  });
  assert.deepEqual(requests[0], requests[1]);
});
test("failure to store the retry key prevents any upload or submission", async () => {
  await assert.rejects(
    deliverAudition(initial(), {
      persist: async () => {
        throw new Error("storage full");
      },
      upload: async () => assert.fail(),
      submit: async () => assert.fail(),
    }),
    /storage full/
  );
});

test("only conclusively rejected submissions or unfinished uploads may release their key", () => {
  const attempted = {
    ...initial(),
    uploaded: { a: "one", b: "two" },
    submissionAttempted: true,
  };
  for (const status of [400, 409, 413, 415, 422])
    assert.equal(
      mayReplaceAuditionAttempt({ ...attempted, rejectedStatus: status }),
      true
    );
  for (const status of [401, 429, 500, 503])
    assert.equal(
      mayReplaceAuditionAttempt({ ...attempted, rejectedStatus: status }),
      false
    );
  assert.equal(mayReplaceAuditionAttempt(attempted), false);
  assert.equal(
    mayReplaceAuditionAttempt({ ...attempted, submissionAttempted: false }),
    true
  );
  assert.equal(
    mayReplaceAuditionAttempt({ ...attempted, submissionAttempted: undefined }),
    false
  );
  assert.equal(mayReplaceAuditionAttempt(initial()), true);
});

test("legacy takes receive stable chronological numbers, including after deletion", () => {
  const source = {
    filename: "Kamera.mp4",
    contentType: "video/mp4",
    durationSec: 38.3,
  };
  const second = { ...describeDraft("b", source, 20), createdAt: 11 };
  const first = { ...second, id: "a", createdAt: 10 };
  const { numbered, lastNumber } = numberAuditionDrafts([second, first], 0);
  assert.deepEqual(
    numbered.map((d) => [d.id, d.takeNumber]),
    [
      ["a", 1],
      ["b", 2],
    ]
  );
  assert.equal(
    numberAuditionDrafts([numbered[1]], lastNumber).numbered[0].takeNumber,
    2
  );
  const next = numberAuditionDrafts([first], lastNumber).numbered[0];
  assert.equal(next.takeNumber, 3);
  assert.equal(auditionDeliveryFilename(numbered[1]), "Opptak 2.mp4");
  assert.equal(
    auditionDeliveryFilename({ ...next, filename: "min-basslinje.mp4" }),
    "min-basslinje.mp4"
  );
  assert.equal(auditionDurationLabel(second.durationSec), "0:38");
  assert.equal(auditionDurationLabel(180), "3:00");
  assert.equal(auditionDurationLabel(0.35), "0:01");
  assert.equal(auditionDurationLabel(NaN), null);
});
