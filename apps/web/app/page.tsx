import Link from 'next/link';
import type { Cafe, Quest } from '@cafequest/types';
import { getActiveQuests, getCafes } from '@cafequest/api-client';
import { createClient } from '../utils/supabase/server';
import {
  ArrowRightIcon,
  CupIcon,
  MapPinIcon,
  QrIcon,
  SparkleIcon,
  TrophyIcon,
} from '../components/icons';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const city = process.env.NEXT_PUBLIC_DEFAULT_CITY ?? '';

  let cafes: Cafe[] = [];
  let quests: Quest[] = [];
  try {
    const supabase = await createClient();
    const [cafeRows, questRows] = await Promise.all([
      getCafes(supabase, city),
      getActiveQuests(supabase),
    ]);
    cafes = cafeRows;
    quests = questRows;
  } catch {
    // hero still renders cleanly while backend warms up or is unreachable
  }

  const featuredCafes = cafes.slice(0, 6);
  const featuredQuests = quests.slice(0, 3);

  return (
    <main>
      <section className="hero-band">
        <div className="hero-grid reveal">
          <div className="hero-copy">
            <span className="eyebrow">
              <MapPinIcon size={13} />
              {city ? `${city} · Café Discovery` : 'Café Discovery'}
            </span>
            <h1>Your city, one café at a time.</h1>
            <p>
              Pick a quest, check in at real neighborhood cafés, and collect passport stamps
              toward ranks and rewards.
            </p>
            <div className="hero-actions">
              <Link className="btn" href="/cafes">
                Browse cafés
                <ArrowRightIcon size={16} />
              </Link>
              <Link className="btn btn--ghost" href="/quests">
                See quests
              </Link>
            </div>
          </div>

          <aside className="passport-card" aria-label="Café Passport preview">
            <div className="passport-card__top">
              <div>
                <p className="passport-card__kicker">Explorer Passport</p>
                <p className="passport-card__title">{city || 'Launch City'}</p>
              </div>
              <span className="passport-emblem" aria-hidden="true">
                <CupIcon size={20} />
              </span>
            </div>

            <hr className="passport-perforation" />

            <div className="passport-stamps" aria-hidden="true">
              <span className="passport-stamp passport-stamp--filled">
                <CupIcon size={18} />
              </span>
              <span className="passport-stamp passport-stamp--filled">
                <CupIcon size={18} />
              </span>
              <span className="passport-stamp" />
              <span className="passport-stamp" />
              <span className="passport-stamp" />
            </div>

            <ul className="passport-receipt">
              <li>
                <span>Live cafés</span>
                <span className="dots" />
                <strong>{cafes.length > 0 ? cafes.length : '—'}</strong>
              </li>
              <li>
                <span>Active quests</span>
                <span className="dots" />
                <strong>{quests.length > 0 ? quests.length : '—'}</strong>
              </li>
              <li>
                <span>First-visit bonus</span>
                <span className="dots" />
                <strong className="gold">+25 XP</strong>
              </li>
            </ul>
          </aside>
        </div>
      </section>

      <section className="band--house">
        <div className="band__inner">
          <div className="section-head">
            <h2>How the hunt works</h2>
            <Link href="/login" className="btn btn--inverted btn--sm">
              Start your passport
            </Link>
          </div>
          <ol className="steps-grid">
            <li className="step-card">
              <div className="step-card__head">
                <span className="step-num">01</span>
                <MapPinIcon size={22} />
              </div>
              <h3>Find a café</h3>
              <p>
                Browse spots {city ? `across ${city}` : 'near you'}, filter by roastery or slow
                bar, and pick your next stop.
              </p>
            </li>
            <li className="step-card">
              <div className="step-card__head">
                <span className="step-num">02</span>
                <QrIcon size={22} />
              </div>
              <h3>Verify your visit</h3>
              <p>
                Scan the QR at the counter or check in with GPS within 100 meters — every check-in
                is server-verified.
              </p>
            </li>
            <li className="step-card">
              <div className="step-card__head">
                <span className="step-num">03</span>
                <TrophyIcon size={22} />
              </div>
              <h3>Stamp &amp; climb</h3>
              <p>
                Fill loyalty stamp cards, earn gold XP bonuses, unlock ranks, and climb the city
                leaderboard.
              </p>
            </li>
          </ol>
        </div>
      </section>

      {featuredCafes.length > 0 && (
        <section className="section-band">
          <div className="band__inner">
            <div className="section-head">
              <h2>Fresh in {city || 'your city'}</h2>
              <Link href="/cafes" className="section-link">
                All {cafes.length} cafés
                <ArrowRightIcon size={15} />
              </Link>
            </div>
            <div className="cafe-grid">
              {featuredCafes.map((c) => (
                <Link key={c.id} href={`/cafes/${c.id}`} className="cafe-card">
                  <div>
                    <div className="row-split">
                      <h3>{c.name}</h3>
                      {c.category && <span className="chip">{c.category}</span>}
                    </div>
                    {c.address && <p className="addr">{c.address}</p>}
                  </div>
                  <div className="cafe-card__foot">
                    <span className="mono">
                      {c.lat !== null && c.lng !== null
                        ? `${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}`
                        : 'QR check-in'}
                    </span>
                    <span className="cafe-card__cta">
                      Visit
                      <ArrowRightIcon size={14} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {featuredQuests.length > 0 && (
        <section className="section-band band--linen">
          <div className="band__inner">
            <div className="section-head">
              <h2>Active quests</h2>
              <Link href="/quests" className="section-link">
                View all quests
                <ArrowRightIcon size={15} />
              </Link>
            </div>
            <div className="cafe-grid">
              {featuredQuests.map((q) => (
                <Link key={q.id} href="/quests" className="cafe-card">
                  <div>
                    <div className="row-split">
                      <span className="chip chip--linen">
                        <SparkleIcon size={12} />
                        {q.type.replace('_', ' ')}
                      </span>
                      <span className="chip chip--gold mono">+{q.xp_reward} XP</span>
                    </div>
                    <h3 style={{ marginTop: '0.75rem' }}>{q.title}</h3>
                    {q.description && <p className="addr">{q.description}</p>}
                  </div>
                  <div className="cafe-card__foot">
                    <span className="mono">{q.target} {q.target === 1 ? 'stamp' : 'stamps'}</span>
                    <span className="cafe-card__cta">
                      Join
                      <ArrowRightIcon size={14} />
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
