import { NextRequest, NextResponse } from 'next/server';
import { getLeaderboardEntryWithReplay } from '@/lib/leaderboardDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await context.params;
    if (!/^\d+$/.test(rawId)) {
      return NextResponse.json({ error: 'Invalid leaderboard entry ID.' }, { status: 400 });
    }
    const id = Number(rawId);
    if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
      return NextResponse.json({ error: 'Invalid leaderboard entry ID.' }, { status: 400 });
    }

    const entry = getLeaderboardEntryWithReplay(id);
    if (!entry) {
      return NextResponse.json({ error: 'Leaderboard entry not found.' }, { status: 404 });
    }

    return NextResponse.json({ entry });
  } catch (err) {
    console.error('GET /api/leaderboard/[id] failed:', err);
    return NextResponse.json(
      { error: 'Unable to load replay from local database.' },
      { status: 500 }
    );
  }
}
