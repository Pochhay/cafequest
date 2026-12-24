import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '../../../utils/supabase/server';
import { safeNextPath } from '../../../utils/redirect';

/**
 * PKCE callback. Magic links and email-confirmation links land here with
 * ?code=<pkce_code>; the code is exchanged for a session, which the cookie
 * client writes back as auth cookies. Without this handler the code is never
 * redeemed and the visitor stays signed out.
 *
 * Supabase sends errors back as query params (e.g. otp_expired) — surface those
 * on the login page instead of dropping the person on a silently signed-out home.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') ?? '/profile';
  const authError = searchParams.get('error_description') ?? searchParams.get('error');

  if (authError) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(authError)}`);
  }

  if (!code) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent('That sign-in link is missing its code. Request a new one.')}`
    );
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(error.message)}`);
  }

  // Open redirects: only same-origin relative paths are honoured.
  const target = safeNextPath(next, '/profile');
  return NextResponse.redirect(`${origin}${target}`);
}
