import Link from 'next/link';
import type { LeaderboardRow } from '@cafequest/types';
import { getLeaderboard } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/server';
import { getSessionUser } from '../../utils/supabase/session';
import { safeDisplayName } from '../../utils/redirect';
import { AwardIcon, TrophyIcon } from '../../components/icons';

export const dynamic = 'force-dynamic';

export default async function LeaderboardPage() {
  const city = process.env.NEXT_PUBLIC_DEFAULT_CITY ?? '';
  let rows: LeaderboardRow[] = [];
  let currentUserId: string | null = null;
  let error: string | null = null;

  try {
    const supabase = await createClient();
    const [boardRows, user] = await Promise.all([
      getLeaderboard(supabase, city),
      getSessionUser(),
    ]);
    rows = boardRows;
    currentUserId = user?.id ?? null;
  } catch (e) {
    error = e instanceof Error ? e.message : 'Unable to load leaderboard right now.';
  }

  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);

  return (
    <main className="container">
      <div className="page-head">
        <h1>Leaderboard{city ? ` — ${city}` : ''}</h1>
        <p className="muted">Top café explorers ranked by server-verified XP.</p>
      </div>

      {error && <p className="error">{error}</p>}

      {!error && rows.length === 0 && (
        <div className="empty-card">
          <p className="muted" style={{ margin: '0 0 1rem' }}>
            Nobody on the {city || 'city'} board yet — the first check-in claims #1.
          </p>
          <Link className="btn btn--sm" href="/cafes">
            Browse cafés
          </Link>
        </div>
      )}

      {!error && podium.length > 0 && (
        <ol className="podium-grid" aria-label="Top 3 explorers">
          {podium.map((r, i) => {
            const isMe = currentUserId !== null && r.id === currentUserId;
            return (
              <li
                key={r.id}
                className={i === 0 ? 'podium-card podium-card--first' : 'podium-card'}
              >
                <div className="podium-card__rank">
                  <span>#{i + 1}</span>
                  {i === 0 ? <TrophyIcon size={20} /> : <AwardIcon size={18} />}
                </div>
                <div className="podium-card__name">
                  {safeDisplayName(r.display_name)}
                  {isMe && (
                    <span className="chip" style={{ marginLeft: '0.45rem', verticalAlign: 'middle' }}>
                      You
                    </span>
                  )}
                </div>
                <p className="muted" style={{ margin: 0 }}>
                  {r.rank} · level {r.level}
                </p>
                <div className="podium-card__xp">{r.xp.toLocaleString()} XP</div>
              </li>
            );
          })}
        </ol>
      )}

      {!error && rest.length > 0 && (
        <ol className="board" start={4} aria-label="Leaderboard rankings">
          {rest.map((r, i) => {
            const isMe = currentUserId !== null && r.id === currentUserId;
            return (
              <li key={r.id} className={isMe ? 'board__me' : undefined}>
                <span className="pos">#{i + 4}</span>
                <span className="who">
                  <strong>
                    {safeDisplayName(r.display_name)}
                    {isMe && <span className="chip">You</span>}
                  </strong>
                  <span className="muted" style={{ display: 'block', fontSize: '0.86rem' }}>
                    {r.rank} · level {r.level}
                  </span>
                </span>
                <span className="xp">{r.xp.toLocaleString()} XP</span>
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
