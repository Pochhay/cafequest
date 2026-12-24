import type { Cafe } from '@cafequest/types';
import { getCafes } from '@cafequest/api-client';
import { createClient } from '../../utils/supabase/server';
import { CafeDirectory } from './cafe-directory';

export const dynamic = 'force-dynamic';

export default async function CafesPage() {
  const city = process.env.NEXT_PUBLIC_DEFAULT_CITY ?? '';
  let cafes: Cafe[] = [];
  let error: string | null = null;

  try {
    const supabase = await createClient();
    cafes = await getCafes(supabase, city);
  } catch (e) {
    error = e instanceof Error ? e.message : 'Unable to load cafés right now. Please try again shortly.';
  }

  return (
    <main className="container">
      <div className="page-head">
        <h1>Cafés{city ? ` in ${city}` : ''}</h1>
        <p className="muted">Every verified visit stamps your active quests and awards XP.</p>
      </div>
      {error && <p className="error">{error}</p>}
      {!error && cafes.length === 0 && (
        <div className="empty-card">
          <p className="muted" style={{ margin: 0 }}>
            No cafés on the map yet — check back soon.
          </p>
        </div>
      )}
      {!error && cafes.length > 0 && <CafeDirectory cafes={cafes} />}
    </main>
  );
}
