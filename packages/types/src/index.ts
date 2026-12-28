// CaféQuest shared types — hand-written to mirror wiki/architecture/Data Model.
// Regenerate from the live DB later: `supabase gen types typescript`.

export type Role = 'explorer' | 'owner' | 'admin';
export type CafeStatus = 'pending' | 'active';
export type QuestType = 'count' | 'category' | 'streak' | 'owner_offer';
export type UserQuestStatus = 'active' | 'completed' | 'expired';
export type CheckInMethod = 'qr' | 'gps';
export type RewardKind = 'badge' | 'discount' | 'free_item' | 'secret_menu';

export type AnalyticsEventName =
  | 'user_signed_up'
  | 'user_signed_in'
  | 'quest_joined'
  | 'quest_completed'
  | 'check_in_completed'
  | 'reward_unlocked'
  | 'reward_redeemed'
  | 'cafe_claimed'
  | 'owner_quest_created'
  | 'owner_reward_created';

export type Profile = {
  id: string;
  role: Role;
  display_name: string | null;
  xp: number;
  level: number;
  rank: string;
  city: string | null;
  created_at: string;
}

export type Cafe = {
  id: string;
  owner_id: string | null;
  name: string;
  address: string | null;
  /** Generated from geo (migration 0005); null when the café has no location. */
  lng: number | null;
  lat: number | null;
  status: CafeStatus;
  city: string | null;
  /** Free-form tag ('roastery', 'specialty', ...) — matched by category quests. */
  category: string | null;
  created_at: string;
}

export type Quest = {
  id: string;
  cafe_id: string | null;
  title: string;
  description: string | null;
  type: QuestType;
  target: number;
  xp_reward: number;
  reward_id: string | null;
  active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  /** For type='category': which cafe.category counts toward this quest. */
  category: string | null;
}

export type UserQuest = {
  id: string;
  user_id: string;
  quest_id: string;
  progress: number;
  status: UserQuestStatus;
  completed_at: string | null;
}

export type CheckIn = {
  id: string;
  user_id: string;
  cafe_id: string;
  method: CheckInMethod;
  lat: number | null;
  lng: number | null;
  verified: boolean;
  created_at: string;
}

/** Owner-only via RLS; explorers never see other cafés' secrets. */
export type CafeSecret = {
  cafe_id: string;
  qr_secret: string;
}

export type Reward = {
  id: string;
  cafe_id: string;
  kind: RewardKind;
  label: string;
  value: string | null;
  active: boolean;
}

/** Owner + earned-explorer only via RLS; promo codes never live on public `reward`. */
export type RewardSecret = {
  reward_id: string;
  code: string;
}

export type UserReward = {
  id: string;
  user_id: string;
  reward_id: string;
  redeemed: boolean;
  redeemed_at: string | null;
  granted_at: string;
}

export type RecentCheckIn = {
  id: string;
  displayName: string;
  method: CheckInMethod;
  createdAt: string;
}

export type OwnerCafeStats = {
  cafeId: string;
  totalCheckIns: number;
  checkIns7d: number;
  uniqueVisitors: number;
  qrCheckIns: number;
  gpsCheckIns: number;
  recentCheckIns: RecentCheckIn[];
}

export type LeaderboardRow = {
  id: string;
  display_name: string | null;
  xp: number;
  level: number;
  rank: string;
}

// Minimal Database shape for supabase-js generics.
// Replace with generated types once the schema is live.
// Relationships is required by supabase-js's GenericTable — without it the
// Insert/Update generics collapse to never.
type TableRow<R> = { Row: R; Insert: Partial<R>; Update: Partial<R>; Relationships: [] };

export interface Database {
  public: {
    Tables: {
      profile: TableRow<Profile>;
      cafe: TableRow<Cafe>;
      quest: TableRow<Quest>;
      user_quest: TableRow<UserQuest>;
      check_in: TableRow<CheckIn>;
      reward: TableRow<Reward>;
      reward_secret: TableRow<RewardSecret>;
      user_reward: TableRow<UserReward>;
      cafe_secret: TableRow<CafeSecret>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: {
      role: Role;
      cafe_status: CafeStatus;
      quest_type: QuestType;
      user_quest_status: UserQuestStatus;
      check_in_method: CheckInMethod;
      reward_kind: RewardKind;
    };
  };
}
