/** Exercise the artist inbox query against a disposable PostgreSQL database. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { auditionArtistContext, auditionNoticeProject, ensureCreatorHubProjectLinksSchema, listArtistAuditionProjects } from '../api/_lib/creatorhub-project-links';
import { ensureTakesSchema } from '../api/_lib/takes-db';

async function main() {
  const connection = process.env.EASEVERSE_TEST_DATABASE_URL;
  if (!connection || new URL(connection).hostname !== '127.0.0.1') throw new Error('Set EASEVERSE_TEST_DATABASE_URL to a disposable local database.');
  process.env.DATABASE_URL = connection;
  const pool = new Pool({ connectionString: connection });
  const id = randomUUID(), owner = 'owner-' + id, artist = 'artist-' + id;
  try {
    await ensureTakesSchema();
    await ensureCreatorHubProjectLinksSchema();
    const rooms = [
      ['direct', 'vocalist', owner, 'yes'], ['band', 'band_member', owner, 'yes'],
      ['other-inviter', 'vocalist', 'other', 'yes'], ['observer', 'observer', owner, 'yes'],
      ['engineer', 'mix_engineer', owner, 'yes'], ['no-track', 'band_member', owner, 'no'],
      ['unlinked', 'band_member', owner, 'none'], ['foreign-owner', 'vocalist', owner, 'foreign'],
    ];
    for (const [name,role,inviter,link] of rooms) {
      const project = name + id;
      await pool.query('INSERT INTO projects(id,name,owner_user_id) VALUES($1,$2,$3)',[project,name,owner]);
      await pool.query('INSERT INTO project_members(project_id,user_id,role,invited_by_user_id) VALUES($1,$2,$3,$4)',[project,artist,role,inviter]);
      if (link !== 'none') await pool.query(
        'INSERT INTO creatorhub_project_links(id,easeverse_project_id,owner_user_id,creatorhub_project_id,audio_review_project_id,external_track_id) VALUES($1::text,$1::text,$2,$1::text,$1::text,$3)',
        [project, link === 'foreign' ? 'other' : owner, link === 'no' ? null : 'track-' + project],
      );
    }
    assert.deepEqual((await listArtistAuditionProjects(artist)).map(p=>p.name), ['band','direct']);
    assert.deepEqual(await listArtistAuditionProjects(owner), []);
    assert.deepEqual(await listArtistAuditionProjects('stranger-' + id), []);
    for (const [name] of rooms) {
      const project = name + id, externalTrackId = 'track-' + project;
      const allowed = name === 'direct' || name === 'band';
      const context = await auditionArtistContext(project, artist);
      assert.deepEqual(context, allowed ? { actorUserId: artist, ownerUserId: owner, audioReviewProjectId: project, externalTrackId } : null);
      const notice = await auditionNoticeProject({ ownerUserId: name === 'foreign-owner' ? 'other' : owner,
        externalTrackId, audioReviewProjectId: project, recipientUserId: artist });
      assert.equal(notice, allowed ? project : null);
    }
    console.log('Verified producer invitations, artist/band roles, matching project owner, room and track.');
  } finally {
    await pool.query('DELETE FROM projects WHERE owner_user_id=$1', [owner]);
    await pool.end();
  }
}
main().catch(e=>{console.error(e); process.exitCode=1;});
