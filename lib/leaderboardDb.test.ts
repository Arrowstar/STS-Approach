import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  getLeaderboardEntryWithReplay,
  getSiteCounts,
  insertLeaderboardEntry,
  listLeaderboardEntries,
  openLeaderboardDb,
} from './leaderboardDb';
import { buildSeedLeaderboardEntries } from './seedReplays';

test('leaderboardDb seeds once, ranks per site, stores replays, and resists SQL injection', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sts-lb-test-'));
  const dbPath = path.join(tmpDir, 'leaderboard.sqlite');

  try {
    const db = openLeaderboardDb(dbPath, true);

    const counts = getSiteCounts(db);
    assert.equal(counts.ksc15, 3);
    assert.equal(counts.ksc33, 3);
    assert.equal(counts.edw22, 3);
    assert.equal(counts.edw17, 3);
    assert.equal(counts.wssh23, 3);

    // Re-opening must NOT duplicate seed rows
    db.close();
    const dbReopened = openLeaderboardDb(dbPath, true);
    assert.equal(getSiteCounts(dbReopened).ksc15, 3);

    // Insert a top-scoring entry with SQL-special characters in pilotName
    const sample = buildSeedLeaderboardEntries()[0];
    const maliciousName = "O'Brien; DROP TABLE leaderboard_entries;--";
    const inserted = insertLeaderboardEntry(
      {
        ...sample,
        pilotName: maliciousName,
        siteId: 'ksc15',
        totalScore: 100,
        grade: 'S',
        elapsedTimeS: 12.5,
      },
      dbReopened
    );

    assert.equal(inserted.rank, 1);
    assert.equal(inserted.totalForSite, 4);
    assert.equal(inserted.entry.pilotName, maliciousName);
    assert.equal(inserted.entry.hasReplay, true);

    const kscList = listLeaderboardEntries('ksc15', 20, dbReopened);
    assert.equal(kscList.length, 4);
    assert.equal(kscList[0].id, inserted.entry.id);
    assert.equal(kscList[0].rank, 1);
    assert.ok(kscList[0].totalScore >= kscList[1].totalScore);

    // Other site unaffected
    assert.equal(listLeaderboardEntries('edw22', 20, dbReopened).length, 3);

    // Full replay loads on demand
    const withReplay = getLeaderboardEntryWithReplay(inserted.entry.id, dbReopened);
    assert.ok(withReplay);
    assert.equal(withReplay.replayFrames.length, sample.replayFrames.length);
    assert.equal(withReplay.pilotName, maliciousName);

    // Non-existent id returns null
    assert.equal(getLeaderboardEntryWithReplay(999999, dbReopened), null);

    dbReopened.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
