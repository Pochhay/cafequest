import { safeNextPath } from '../../utils/redirect';
import { LoginForm } from './login-form';

export const dynamic = 'force-dynamic';

/**
 * Server shell so ?error= and ?next= can be read without pulling
 * useSearchParams (and its Suspense requirement) into the form.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const { error, next } = await searchParams;
  return (
    <LoginForm
      initialError={error ?? null}
      nextPath={safeNextPath(next, '/profile')}
    />
  );
}
