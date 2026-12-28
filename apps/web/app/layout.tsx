import './globals.css';
import type { ReactNode } from 'react';
import { Fraunces, Karla, IBM_Plex_Mono } from 'next/font/google';
import { AnalyticsProvider } from '../components/analytics-provider';
import { SiteFooter, SiteHeader, TabBar } from '../components/nav';
import { getSessionUser } from '../utils/supabase/session';

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  axes: ['SOFT', 'WONK', 'opsz'],
});
const karla = Karla({ subsets: ['latin'], variable: '--font-karla' });
const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  variable: '--font-plex-mono',
});

export const metadata = {
  title: 'CaféQuest',
  description: 'Explore cafés. Complete quests. Earn rewards.',
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  const city = process.env.NEXT_PUBLIC_DEFAULT_CITY ?? '';

  return (
    <html lang="en" className={`${fraunces.variable} ${karla.variable} ${plexMono.variable}`}>
      <body>
        <AnalyticsProvider userId={user?.id ?? null} />
        <SiteHeader signedIn={user !== null} />
        <div className="page-shell">{children}</div>
        <SiteFooter city={city} />
        <TabBar />
      </body>
    </html>
  );
}
