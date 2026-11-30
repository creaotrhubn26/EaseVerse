import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchCreatorHubProjectCover } from '../api/_lib/creatorhub-project-cover';

test('Sound Room cover reads use the linked owner and room and accept uploaded or inline artwork', async t => {
  const previousKey = process.env.EXTERNAL_API_KEY;
  const previousOrigin = process.env.CREATORHUB_API_URL;
  process.env.EXTERNAL_API_KEY = 'test-only';
  process.env.CREATORHUB_API_URL = 'https://workspace.example.test';
  t.after(() => {
    if (previousKey === undefined) delete process.env.EXTERNAL_API_KEY; else process.env.EXTERNAL_API_KEY = previousKey;
    if (previousOrigin === undefined) delete process.env.CREATORHUB_API_URL; else process.env.CREATORHUB_API_URL = previousOrigin;
  });
  let url = '/api/files/cover.jpg';
  let status = 200;
  t.mock.method(globalThis, 'fetch', async (target: URL, options: RequestInit) => {
    assert.equal(target.href, 'https://workspace.example.test/api/integrations/easeverse/project-cover');
    assert.deepEqual(JSON.parse(String(options.body)), { ownerUserId: 'producer', audioReviewProjectId: 'room' });
    assert.equal(new Headers(options.headers).get('x-api-key'), 'test-only');
    return Response.json({ coverUrl: url }, { status });
  });
  const read = () => fetchCreatorHubProjectCover('producer', 'room');
  assert.equal(await read(), 'https://workspace.example.test/api/files/cover.jpg');
  for (url of ['https://storage.example.test/project-cover.jpg', 'data:image/jpeg;base64,Y292ZXI=']) {
    assert.equal(await read(), url);
  }
  for (url of ['', 'data:text/html;base64,Y292ZXI=', 'file:///tmp/example', '//elsewhere.test/art']) {
    assert.equal(await read(), null);
  }
  status = 404;
  url = 'https://storage.example.test/project-cover.jpg';
  assert.equal(await read(), null);
});
