/**
 * Allow only same-origin relative paths for post-auth redirects (prevents open
 * redirects like //evil.example or https://evil.example).
 */
export function safeNextPath(raw?: string | null, fallback = '/profile'): string {
  if (!raw) return fallback;
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : fallback;
}

/**
 * Defensive display-name sanitizer so raw email addresses never render on
 * public surfaces (leaderboard, shared cards).
 */
export function safeDisplayName(raw?: string | null, fallback = 'Anonymous explorer'): string {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  const atIdx = trimmed.indexOf('@');
  if (atIdx > 0) return trimmed.slice(0, atIdx);
  return trimmed;
}
