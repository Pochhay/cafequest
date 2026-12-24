import { cache } from 'react';
import type { User } from '@supabase/supabase-js';
import { createClient } from './server';

/**
 * The signed-in user for the current request, or null.
 *
 * React `cache` dedupes this per render pass, so the root layout and the page
 * it renders share one auth round-trip instead of each calling getUser().
 * Returns null (rather than throwing) when auth is unreachable so the shell
 * still renders — pages that require a user redirect on null themselves.
 */
export const getSessionUser = cache(async (): Promise<User | null> => {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user;
  } catch {
    return null;
  }
});
