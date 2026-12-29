import { NextRequest, NextResponse } from 'next/server';
import { validateLeaderboardSubmission } from '@/lib/leaderboard';
import {
  getSiteCounts,
  insertLeaderboardEntry,
  listLeaderboardEntries,
} from '@/lib/leaderboardDb';
import { DEFAULT_SITE_ID, isSiteId } from '@/lib/sites';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BODY_BYTES = 1_500_000; // 1.5 MB cap for score + replay frames

export async function GET(req: NextRequest) {
  try {
    const siteParam = req.nextUrl.searchParams.get('siteId');
    const siteId = siteParam && isSiteId(siteParam) ? siteParam : DEFAULT_SITE_ID;
    if (siteParam && !isSiteId(siteParam)) {
      return NextResponse.json({ error: 'Invalid landing site ID.' }, { status: 400 });
    }

    const limitParam = req.nextUrl.searchParams.get('limit');
    const parsedLimit = limitParam ? Number(limitParam) : 50;
    const limit = Number.isFinite(parsedLimit) ? Math.max(1, Math.min(200, Math.floor(parsedLimit))) : 50;

    const entries = listLeaderboardEntries(siteId, limit);
    const siteCounts = getSiteCounts();

    return NextResponse.json({
      siteId,
      entries,
      siteCounts,
    });
  } catch (err) {
    console.error('GET /api/leaderboard failed:', err);
    return NextResponse.json(
      { error: 'Unable to load leaderboard from local database.' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const contentLengthHeader = req.headers.get('content-length');
    if (contentLengthHeader) {
      const len = Number(contentLengthHeader);
      if (Number.isFinite(len) && len > MAX_BODY_BYTES) {
        return NextResponse.json(
          { error: 'Replay payload is too large to store.' },
          { status: 413 }
        );
      }
    }

    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return NextResponse.json(
        { error: 'Replay payload is too large to store.' },
        { status: 413 }
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }

    const validation = validateLeaderboardSubmission(body);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const result = insertLeaderboardEntry(validation.value);
    const siteCounts = getSiteCounts();

    return NextResponse.json(
      {
        entry: result.entry,
        rank: result.rank,
        totalForSite: result.totalForSite,
        siteCounts,
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('POST /api/leaderboard failed:', err);
    return NextResponse.json(
      { error: 'Unable to save landing attempt to local database.' },
      { status: 500 }
    );
  }
}
