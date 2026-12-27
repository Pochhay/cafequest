import { createBrowserClient } from '@supabase/ssr';
import type {
  Database,
  Profile,
  Cafe,
  Quest,
  QuestType,
  UserQuest,
  Reward,
  RewardKind,
  UserReward,
  CheckIn,
  OwnerCafeStats,
  LeaderboardRow,
  CheckInMethod,
} from '@cafequest/types';

// Derived from the factory so the generics track the installed supabase-js version.
// createServerClient<Database> (used in apps/web) returns the same shape.
export type CafeQuestClient = ReturnType<typeof createBrowserClient<Database>>;

/** Browser (client component) Supabase client. Server client lives in apps/web/utils/supabase/server.ts. */
export function createBrowserSupabase(url: string, anonKey: string): CafeQuestClient {
  return createBrowserClient<Database>(url, anonKey);
}

/**
 * Call a Postgres RPC. Cast needed because the minimal Database type does not
 * declare Functions; replace with generated types (supabase gen types) later.
 * Normalizes PostgrestError (a plain object) into Error so callers can rely on
 * instanceof Error and .message (e.g. "already checked in here today").
 */
async function rpc<T>(sb: CafeQuestClient, fn: string, params: Record<string, unknown>): Promise<T> {
  const { data, error } = await (sb.rpc as unknown as (
    fn: string,
    params: Record<string, unknown>
  ) => Promise<{ data: unknown; error: unknown }>)(fn, params);
  if (error) {
    const message =
      typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : `${fn} failed`;
    throw new Error(message);
  }
  return data as T;
}

export async function getCafes(sb: CafeQuestClient, city: string): Promise<Cafe[]> {
  const { data, error } = await sb
    .from('cafe')
    .select('*')
    .eq('status', 'active')
    .eq('city', city);
  if (error) throw error;
  return data ?? [];
}

/** Active cafés in a city with no owner yet — the claimable set for the owner dashboard. */
export async function getUnclaimedCafes(sb: CafeQuestClient, city: string): Promise<Cafe[]> {
  const { data, error } = await sb
    .from('cafe')
    .select('*')
    .eq('status', 'active')
    .eq('city', city)
    .is('owner_id', null);
  if (error) throw error;
  return data ?? [];
}

export async function getCafe(sb: CafeQuestClient, cafeId: string): Promise<Cafe | null> {
  const { data, error } = await sb.from('cafe').select('*').eq('id', cafeId).maybeSingle();
  if (error) throw error;
  return data;
}

export async function getActiveQuests(sb: CafeQuestClient): Promise<Quest[]> {
  const { data, error } = await sb.from('quest').select('*').eq('active', true);
  if (error) throw error;
  return data ?? [];
}

export async function getProfile(sb: CafeQuestClient, userId: string): Promise<Profile | null> {
  const { data, error } = await sb.from('profile').select('*').eq('id', userId).maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Update the signed-in user's editable profile fields (display_name, city).
 * Only sends those columns to match migration 0008's column-level UPDATE grant.
 */
export async function updateProfile(
  sb: CafeQuestClient,
  userId: string,
  patch: { display_name?: string | null; city?: string | null }
): Promise<void> {
  const payload: { display_name?: string | null; city?: string | null } = {};
  if (patch.display_name !== undefined) payload.display_name = patch.display_name;
  if (patch.city !== undefined) payload.city = patch.city;
  if (Object.keys(payload).length === 0) return;

  const { error } = await sb.from('profile').update(payload).eq('id', userId);
  if (error) throw error;
}

/**
 * Cafés owned by the signed-in user, including the QR secret. Secrets live in
 * cafe_secret (owner-only RLS) — a café whose secret row is invisible to the
 * caller is skipped rather than returned without a usable QR.
 */
export type OwnedCafe = Cafe & { qr_secret: string };
export async function getMyCafes(sb: CafeQuestClient, ownerId: string): Promise<OwnedCafe[]> {
  const { data: cafes, error } = await sb.from('cafe').select('*').eq('owner_id', ownerId);
  if (error) throw error;
  if (!cafes || cafes.length === 0) return [];

  const { data: secrets, error: secretError } = await sb
    .from('cafe_secret')
    .select('*')
    .in('cafe_id', cafes.map((c) => c.id));
  if (secretError) throw secretError;

  const secretByCafe = new Map((secrets ?? []).map((s) => [s.cafe_id, s.qr_secret]));
  return cafes.flatMap((c) => {
    const qr_secret = secretByCafe.get(c.id);
    return qr_secret ? [{ ...c, qr_secret }] : [];
  });
}

/**
 * Claim an unclaimed café for the signed-in user (server-side via the
 * claim_cafe RPC; promotes the caller to the owner role).
 */
export async function claimCafe(
  sb: CafeQuestClient,
  cafeId: string
): Promise<{ cafeId: string; name: string }> {
  return rpc(sb, 'claim_cafe', { p_cafe_id: cafeId });
}

/** Create a quest for a café the signed-in user owns (RLS enforces ownership). */
export async function createQuest(
  sb: CafeQuestClient,
  args: {
    cafeId: string;
    title: string;
    description?: string;
    type: QuestType;
    target: number;
    xpReward: number;
    rewardId?: string | null;
  }
): Promise<void> {
  const { error } = await sb.from('quest').insert({
    cafe_id: args.cafeId,
    title: args.title,
    description: args.description ?? null,
    type: args.type,
    target: args.target,
    xp_reward: args.xpReward,
    reward_id: args.rewardId ?? null,
    active: true,
  });
  if (error) throw error;
}

/** Public active rewards (promo codes live in reward_secret and are never returned here). */
export async function getActiveRewards(sb: CafeQuestClient): Promise<Reward[]> {
  const { data, error } = await sb.from('reward').select('*').eq('active', true);
  if (error) throw error;
  return data ?? [];
}

/** All quests belonging to the given owned cafés (active and paused). */
export async function getCafeQuests(sb: CafeQuestClient, cafeIds: string[]): Promise<Quest[]> {
  if (cafeIds.length === 0) return [];
  const { data, error } = await sb.from('quest').select('*').in('cafe_id', cafeIds);
  if (error) throw error;
  return data ?? [];
}

/** Pause or resume an owned café quest (RLS enforces ownership). */
export async function toggleQuestActive(
  sb: CafeQuestClient,
  questId: string,
  active: boolean
): Promise<void> {
  const { error } = await sb.from('quest').update({ active }).eq('id', questId);
  if (error) throw error;
}

export type OwnedReward = Reward & { code: string | null };

/** All rewards (active + paused) for owned cafés, joined with their secret promo codes. */
export async function getCafeRewards(
  sb: CafeQuestClient,
  cafeIds: string[]
): Promise<OwnedReward[]> {
  if (cafeIds.length === 0) return [];
  const { data: rewards, error } = await sb.from('reward').select('*').in('cafe_id', cafeIds);
  if (error) throw error;
  if (!rewards || rewards.length === 0) return [];

  const { data: secrets, error: secretErr } = await sb
    .from('reward_secret')
    .select('*')
    .in(
      'reward_id',
      rewards.map((r) => r.id)
    );
  if (secretErr) throw secretErr;

  const codeByReward = new Map((secrets ?? []).map((s) => [s.reward_id, s.code]));
  return rewards.map((r) => ({ ...r, code: codeByReward.get(r.id) ?? null }));
}

/** Create a reward perk for an owned café; secret code is stored in reward_secret. */
export async function createReward(
  sb: CafeQuestClient,
  args: {
    cafeId: string;
    kind: RewardKind;
    label: string;
    value?: string;
    code?: string;
  }
): Promise<Reward> {
  const { data, error } = await sb
    .from('reward')
    .insert({
      cafe_id: args.cafeId,
      kind: args.kind,
      label: args.label,
      value: args.value?.trim() || null,
      active: true,
    })
    .select('*')
    .single();
  if (error) throw error;

  const cleanCode = args.code?.trim();
  if (cleanCode) {
    const { error: secretErr } = await sb
      .from('reward_secret')
      .insert({ reward_id: data.id, code: cleanCode });
    if (secretErr) throw secretErr;
  }
  return data;
}

/** Pause or resume an owned café reward (RLS enforces ownership). */
export async function toggleRewardActive(
  sb: CafeQuestClient,
  rewardId: string,
  active: boolean
): Promise<void> {
  const { error } = await sb.from('reward').update({ active }).eq('id', rewardId);
  if (error) throw error;
}

export type UnlockedReward = {
  userReward: UserReward;
  reward: Reward;
  cafeName: string;
  code: string | null;
};

/** Caller's unlocked rewards joined with café names and secret promo codes (RLS-gated). */
export async function getMyRewards(sb: CafeQuestClient): Promise<UnlockedReward[]> {
  const { data: userRewards, error } = await sb
    .from('user_reward')
    .select('*')
    .order('granted_at', { ascending: false });
  if (error) throw error;
  if (!userRewards || userRewards.length === 0) return [];

  const rewardIds = Array.from(new Set(userRewards.map((ur) => ur.reward_id)));
  const [rewardsRes, secretsRes] = await Promise.all([
    sb.from('reward').select('*').in('id', rewardIds),
    sb.from('reward_secret').select('*').in('reward_id', rewardIds),
  ]);
  if (rewardsRes.error) throw rewardsRes.error;
  if (secretsRes.error) throw secretsRes.error;

  const rewards = rewardsRes.data ?? [];
  const cafeIds = Array.from(new Set(rewards.map((r) => r.cafe_id)));
  const { data: cafes, error: cafeErr } =
    cafeIds.length > 0
      ? await sb.from('cafe').select('id, name').in('id', cafeIds)
      : { data: [] as Array<{ id: string; name: string }>, error: null };
  if (cafeErr) throw cafeErr;

  const rewardById = new Map(rewards.map((r) => [r.id, r]));
  const codeByReward = new Map((secretsRes.data ?? []).map((s) => [s.reward_id, s.code]));
  const cafeNameById = new Map((cafes ?? []).map((c) => [c.id, c.name]));

  return userRewards.flatMap((ur) => {
    const reward = rewardById.get(ur.reward_id);
    if (!reward) return [];
    return [
      {
        userReward: ur,
        reward,
        cafeName: cafeNameById.get(reward.cafe_id) ?? 'Partner café',
        code: codeByReward.get(reward.id) ?? null,
      },
    ];
  });
}

/** Mark an unlocked reward redeemed server-side (irreversible). */
export async function redeemUserReward(
  sb: CafeQuestClient,
  userRewardId: string
): Promise<{ userRewardId: string; redeemedAt: string }> {
  return rpc(sb, 'redeem_user_reward', { p_user_reward_id: userRewardId });
}

/** Per-café check-in analytics for cafés owned by the signed-in user. */
export async function getMyCafeStats(sb: CafeQuestClient): Promise<OwnerCafeStats[]> {
  return rpc(sb, 'get_my_cafe_stats', {});
}

export type CheckInHistoryItem = {
  checkIn: CheckIn;
  cafeName: string;
  cafeCategory: string | null;
};

/** Caller's recent verified check-ins joined with café names & categories (RLS-scoped). */
export async function getMyCheckIns(
  sb: CafeQuestClient,
  limit = 15
): Promise<CheckInHistoryItem[]> {
  const { data: rows, error } = await sb
    .from('check_in')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  if (!rows || rows.length === 0) return [];

  const cafeIds = Array.from(new Set(rows.map((r) => r.cafe_id)));
  const { data: cafes, error: cafeErr } = await sb
    .from('cafe')
    .select('id, name, category')
    .in('id', cafeIds);
  if (cafeErr) throw cafeErr;

  const cafeById = new Map((cafes ?? []).map((c) => [c.id, c]));
  return rows.map((checkIn) => {
    const cafe = cafeById.get(checkIn.cafe_id);
    return {
      checkIn,
      cafeName: cafe?.name ?? 'Partner café',
      cafeCategory: cafe?.category ?? null,
    };
  });
}

/** The caller's quest enrollments (all statuses). RLS scopes rows to the signed-in user. */
export async function getMyQuests(sb: CafeQuestClient): Promise<UserQuest[]> {
  const { data, error } = await sb.from('user_quest').select('*');
  if (error) throw error;
  return data ?? [];
}

/**
 * Enroll the signed-in user in a quest. Progress starts at 0; only the
 * record_check_in RPC advances it (user_quest RLS blocks client updates).
 */
export async function joinQuest(sb: CafeQuestClient, questId: string, userId: string): Promise<void> {
  const { error } = await sb
    .from('user_quest')
    .insert({ user_id: userId, quest_id: questId, progress: 0, status: 'active' });
  if (error) throw error;
}

export async function getLeaderboard(
  sb: CafeQuestClient,
  city: string,
  limit = 50
): Promise<LeaderboardRow[]> {
  const { data, error } = await sb
    .from('profile')
    .select('id, display_name, xp, level, rank')
    .eq('city', city)
    .order('xp', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as LeaderboardRow[];
}

export interface CheckInResult {
  checkInId: string;
  /** Base check-in XP plus XP from any quests completed by this check-in. */
  xpAwarded: number;
  questsCompleted: Array<{ questId: string; title: string; xpReward: number }>;
  rewardsGranted: Array<{
    rewardId: string;
    label: string;
    kind: RewardKind;
    value: string | null;
    cafeName: string;
  }>;
}

/**
 * Record a check-in. Server-verified via the `record_check_in` Postgres RPC
 * (security definer) — it validates the QR token / GPS geofence, awards XP,
 * advances the caller's active quests, and grants any attached rewards.
 */
export async function recordCheckIn(
  sb: CafeQuestClient,
  args: { cafeId: string; method: CheckInMethod; qrToken?: string; lat?: number; lng?: number }
): Promise<CheckInResult> {
  const result = await rpc<CheckInResult>(sb, 'record_check_in', {
    p_cafe_id: args.cafeId,
    p_method: args.method,
    p_qr_token: args.qrToken ?? null,
    p_lat: args.lat ?? null,
    p_lng: args.lng ?? null,
  });
  // Older RPC versions predate these arrays — default defensively.
  result.questsCompleted ??= [];
  result.rewardsGranted ??= [];
  return result;
}
