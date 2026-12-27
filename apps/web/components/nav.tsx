'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CupIcon, HomeIcon, MapPinIcon, SparkleIcon, TrophyIcon, UserIcon } from './icons';

const tabs = [
  { href: '/', label: 'Home', icon: HomeIcon },
  { href: '/cafes', label: 'Cafés', icon: MapPinIcon },
  { href: '/quests', label: 'Quests', icon: SparkleIcon },
  { href: '/leaderboard', label: 'Board', icon: TrophyIcon },
  { href: '/profile', label: 'Profile', icon: UserIcon },
];

function isCurrent(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link href="/" className="wordmark" aria-current={pathname === '/' ? 'page' : undefined}>
          <CupIcon size={24} />
          CaféQuest
        </Link>
        <nav className="top-nav" aria-label="Main">
          <Link href="/cafes" aria-current={isCurrent(pathname, '/cafes') ? 'page' : undefined}>
            Cafés
          </Link>
          <Link href="/quests" aria-current={isCurrent(pathname, '/quests') ? 'page' : undefined}>
            Quests
          </Link>
          <Link
            href="/leaderboard"
            aria-current={isCurrent(pathname, '/leaderboard') ? 'page' : undefined}
          >
            Leaderboard
          </Link>
          {signedIn ? (
            <Link
              href="/profile"
              className="nav-cta"
              aria-current={isCurrent(pathname, '/profile') ? 'page' : undefined}
            >
              Profile
            </Link>
          ) : (
            <Link
              href="/login"
              className="nav-cta"
              aria-current={isCurrent(pathname, '/login') ? 'page' : undefined}
            >
              Log in
            </Link>
          )}
        </nav>
      </div>
      <div className="awning-strip" aria-hidden="true" />
    </header>
  );
}

export function SiteFooter({ city }: { city: string }) {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="footer-brand">
          <Link href="/" className="footer-wordmark">
            <CupIcon size={20} />
            CaféQuest
          </Link>
          <p className="footer-tagline">
            {city ? `Independent café passport · ${city}` : 'Explore cafés. Stamp quests. Earn ranks.'}
          </p>
        </div>
        <nav className="footer-links" aria-label="Footer">
          <Link href="/cafes">Cafés</Link>
          <Link href="/quests">Quests</Link>
          <Link href="/checkin">Scan QR</Link>
          <Link href="/leaderboard">Leaderboard</Link>
          <Link href="/owner">Owner tools</Link>
        </nav>
      </div>
    </footer>
  );
}

export function TabBar() {
  const pathname = usePathname();
  return (
    <nav className="tab-bar" aria-label="Mobile">
      {tabs.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={isCurrent(pathname, href) ? 'page' : undefined}>
          <Icon size={22} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
