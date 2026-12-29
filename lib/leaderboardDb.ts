import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import type {
  LeaderboardEntry,
  LeaderboardEntryWithReplay,
  ValidatedLeaderboardInput,
} from './leaderboard';
import { buildSeedLeaderboardEntries } from './seedReplays';
import { LANDING_SITE_LIST } from './sites';
import type { LandingScore, ReplayFrame, ScoreMetric, SiteId, StartPointId, TimeOfDayId, WeatherConfig } from './types';

interface StatementLike {
  run: (...params: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
}

interface DatabaseLike {
  exec: (sql: string) => void;
  prepare: (sql: string) => StatementLike;
  close: () => void;
}

interface SqliteModule {
  DatabaseSync: new (filename: string) => DatabaseLike;
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'leaderboard.sqlite');

function loadSqliteModule(): SqliteModule {
  const req = createRequire(import.meta.url);
  return req('node:sqlite') as SqliteModule;
}

let cachedDb: DatabaseLike | null = null;
let cachedDbPath: string | null = null;

function initSchema(db: DatabaseLike): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS leaderboard_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      site_id TEXT NOT NULL CHECK (site_id IN ('ksc15', 'ksc33', 'edw22', 'edw17', 'wssh23')),
      pilot_name TEXT NOT NULL,
      total_score INTEGER NOT NULL CHECK (total_score >= 0 AND total_score <= 100),
      grade TEXT NOT NULL CHECK (grade IN ('S', 'A', 'B', 'C', 'D', 'F')),
      rating_title TEXT NOT NULL,
      summary TEXT NOT NULL,
      crashed INTEGER NOT NULL DEFAULT 0,
      overrun INTEGER NOT NULL DEFAULT 0,
      rollout_distance_ft REAL NOT NULL DEFAULT 0,
      elapsed_time_s REAL NOT NULL DEFAULT 0,
      start_point TEXT NOT NULL CHECK (start_point IN ('hac', 'final')),
      time_of_day TEXT NOT NULL CHECK (time_of_day IN ('day', 'dusk', 'night', 'dawn')),
      weather_json TEXT NOT NULL,
      touchdown_time REAL,
      metrics_json TEXT NOT NULL,
      frame_count INTEGER NOT NULL DEFAULT 0,
      is_seed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS leaderboard_replays (
      entry_id INTEGER PRIMARY KEY REFERENCES leaderboard_entries(id) ON DELETE CASCADE,
      replay_frames_json TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_leaderboard_site_rank
      ON leaderboard_entries (site_id, total_score DESC, crashed ASC, elapsed_time_s ASC, created_at ASC);
  `);
}

function seedIfEmpty(db: DatabaseLike): void {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM leaderboard_entries').get();
  const count = Number(row?.cnt ?? 0);
  if (count > 0) return;

  const seeds = buildSeedLeaderboardEntries();
  const insertEntry = db.prepare(`
    INSERT INTO leaderboard_entries (
      site_id, pilot_name, total_score, grade, rating_title, summary,
      crashed, overrun, rollout_distance_ft, elapsed_time_s,
      start_point, time_of_day, weather_json, touchdown_time,
      metrics_json, frame_count, is_seed, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  const insertReplay = db.prepare(`
    INSERT INTO leaderboard_replays (entry_id, replay_frames_json)
    VALUES (?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const s of seeds) {
      const result = insertEntry.run(
        s.siteId,
        s.pilotName,
        s.totalScore,
        s.grade,
        s.ratingTitle,
        s.summary,
        s.crashed ? 1 : 0,
        s.overrun ? 1 : 0,
        s.rolloutDistanceFt,
        s.elapsedTimeS,
        s.startPoint,
        s.timeOfDay,
        JSON.stringify(s.weather),
        s.touchdownTime,
        JSON.stringify(s.metrics),
        s.replayFrames.length,
        s.createdAt
      );
      insertReplay.run(Number(result.lastInsertRowid), JSON.stringify(s.replayFrames));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function openLeaderboardDb(dbPath = DEFAULT_DB_PATH, shouldSeed = true): DatabaseLike {
  if (dbPath === DEFAULT_DB_PATH && cachedDb && cachedDbPath === dbPath) {
    return cachedDb;
  }
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const { DatabaseSync } = loadSqliteModule();
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  if (shouldSeed) {
    seedIfEmpty(db);
  }
  if (dbPath === DEFAULT_DB_PATH) {
    cachedDb = db;
    cachedDbPath = dbPath;
  }
  return db;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapRowToEntry(row: Record<string, unknown>, rank: number): LeaderboardEntry {
  const frameCount = Number(row.frame_count ?? 0);
  return {
    id: Number(row.id),
    rank,
    siteId: row.site_id as SiteId,
    pilotName: String(row.pilot_name ?? ''),
    totalScore: Number(row.total_score ?? 0),
    grade: (row.grade as LandingScore['grade']) ?? 'F',
    ratingTitle: String(row.rating_title ?? ''),
    summary: String(row.summary ?? ''),
    crashed: Number(row.crashed) === 1,
    overrun: Number(row.overrun) === 1,
    rolloutDistanceFt: Number(row.rollout_distance_ft ?? 0),
    elapsedTimeS: Number(row.elapsed_time_s ?? 0),
    startPoint: (row.start_point as StartPointId) ?? 'final',
    timeOfDay: (row.time_of_day as TimeOfDayId) ?? 'day',
    weather: safeJsonParse<WeatherConfig>(row.weather_json, {
      preset: 'fair',
      cloudCover: 18,
      windSpeedKt: 6,
      windDirectionDeg: 135,
      gustIntensityKt: 2,
      visibilityNm: 14,
      precipitation: 0,
      runwayCondition: 'dry',
    }),
    touchdownTime:
      row.touchdown_time === null || row.touchdown_time === undefined
        ? null
        : Number(row.touchdown_time),
    metrics: safeJsonParse<ScoreMetric[]>(row.metrics_json, []),
    hasReplay: frameCount > 1,
    frameCount,
    isSeed: Number(row.is_seed) === 1,
    createdAt: String(row.created_at ?? ''),
  };
}

export function getSiteCounts(db = openLeaderboardDb()): Record<SiteId, number> {
  const counts: Record<SiteId, number> = {
    ksc15: 0,
    ksc33: 0,
    edw22: 0,
    edw17: 0,
    wssh23: 0,
  };
  const rows = db
    .prepare('SELECT site_id, COUNT(*) AS cnt FROM leaderboard_entries GROUP BY site_id')
    .all();
  for (const r of rows) {
    const id = String(r.site_id);
    if (LANDING_SITE_LIST.some((s) => s.id === id)) {
      counts[id as SiteId] = Number(r.cnt ?? 0);
    }
  }
  return counts;
}

export function listLeaderboardEntries(
  siteId: SiteId,
  limit = 50,
  db = openLeaderboardDb()
): LeaderboardEntry[] {
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = db
    .prepare(
      `
      SELECT
        id, site_id, pilot_name, total_score, grade, rating_title, summary,
        crashed, overrun, rollout_distance_ft, elapsed_time_s,
        start_point, time_of_day, weather_json, touchdown_time,
        metrics_json, frame_count, is_seed, created_at
      FROM leaderboard_entries
      WHERE site_id = ?
      ORDER BY total_score DESC, crashed ASC, elapsed_time_s ASC, created_at ASC, id ASC
      LIMIT ?
      `
    )
    .all(siteId, safeLimit);

  return rows.map((row, idx) => mapRowToEntry(row, idx + 1));
}

export function getLeaderboardEntryWithReplay(
  id: number,
  db = openLeaderboardDb()
): LeaderboardEntryWithReplay | null {
  const row = db
    .prepare(
      `
      SELECT
        e.id, e.site_id, e.pilot_name, e.total_score, e.grade, e.rating_title, e.summary,
        e.crashed, e.overrun, e.rollout_distance_ft, e.elapsed_time_s,
        e.start_point, e.time_of_day, e.weather_json, e.touchdown_time,
        e.metrics_json, e.frame_count, e.is_seed, e.created_at,
        r.replay_frames_json
      FROM leaderboard_entries e
      LEFT JOIN leaderboard_replays r ON r.entry_id = e.id
      WHERE e.id = ?
      `
    )
    .get(id);

  if (!row) return null;

  const rankRow = db
    .prepare(
      `
      SELECT COUNT(*) AS ahead
      FROM leaderboard_entries
      WHERE site_id = ?
        AND (
          total_score > ?
          OR (total_score = ? AND crashed < ?)
          OR (total_score = ? AND crashed = ? AND elapsed_time_s < ?)
          OR (total_score = ? AND crashed = ? AND elapsed_time_s = ? AND created_at < ?)
          OR (total_score = ? AND crashed = ? AND elapsed_time_s = ? AND created_at = ? AND id < ?)
        )
      `
    )
    .get(
      row.site_id,
      row.total_score,
      row.total_score,
      row.crashed,
      row.total_score,
      row.crashed,
      row.elapsed_time_s,
      row.total_score,
      row.crashed,
      row.elapsed_time_s,
      row.created_at,
      row.total_score,
      row.crashed,
      row.elapsed_time_s,
      row.created_at,
      row.id
    );

  const entry = mapRowToEntry(row, Number(rankRow?.ahead ?? 0) + 1);
  const replayFrames = safeJsonParse<ReplayFrame[]>(row.replay_frames_json, []);

  return {
    ...entry,
    replayFrames,
  };
}

export function insertLeaderboardEntry(
  input: ValidatedLeaderboardInput,
  db = openLeaderboardDb()
): { entry: LeaderboardEntry; rank: number; totalForSite: number } {
  const createdAt = new Date().toISOString();

  let newId = 0;
  db.exec('BEGIN');
  try {
    const result = db
      .prepare(
        `
        INSERT INTO leaderboard_entries (
          site_id, pilot_name, total_score, grade, rating_title, summary,
          crashed, overrun, rollout_distance_ft, elapsed_time_s,
          start_point, time_of_day, weather_json, touchdown_time,
          metrics_json, frame_count, is_seed, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        `
      )
      .run(
        input.siteId,
        input.pilotName,
        input.totalScore,
        input.grade,
        input.ratingTitle,
        input.summary,
        input.crashed ? 1 : 0,
        input.overrun ? 1 : 0,
        input.rolloutDistanceFt,
        input.elapsedTimeS,
        input.startPoint,
        input.timeOfDay,
        JSON.stringify(input.weather),
        input.touchdownTime,
        JSON.stringify(input.metrics),
        input.replayFrames.length,
        createdAt
      );
    newId = Number(result.lastInsertRowid);

    if (input.replayFrames.length > 0) {
      db.prepare(
        'INSERT INTO leaderboard_replays (entry_id, replay_frames_json) VALUES (?, ?)'
      ).run(newId, JSON.stringify(input.replayFrames));
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const saved = getLeaderboardEntryWithReplay(newId, db);
  if (!saved) {
    throw new Error('Failed to read newly inserted leaderboard entry.');
  }
  const counts = getSiteCounts(db);
  const { replayFrames: _omit, ...entry } = saved;
  void _omit;

  return {
    entry,
    rank: entry.rank,
    totalForSite: counts[entry.siteId],
  };
}
