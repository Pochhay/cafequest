import { describe, expect, it } from 'vitest';
import {
  RANKS,
  XP_PER_CHECKIN,
  XP_FIRST_VISIT_BONUS,
  xpForLevel,
  levelFromXp,
  xpToNextLevel,
  rankForLevel,
  rankForXp,
  isQuestComplete,
  questPercent,
  distanceMeters,
  formatDistance,
  GPS_CHECKIN_RADIUS_METERS,
  isValidUuid,
  parseCheckInQrPayload,
} from './index';

describe('xpForLevel', () => {
  it('level 1 costs nothing', () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(0)).toBe(0);
    expect(xpForLevel(-5)).toBe(0);
  });

  it('follows the 100 * (level-1)^1.5 curve', () => {
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(3)).toBe(Math.floor(100 * Math.pow(2, 1.5))); // 282
    expect(xpForLevel(5)).toBe(800);
    expect(xpForLevel(10)).toBe(2700);
  });

  it('is strictly increasing', () => {
    for (let level = 1; level < 50; level++) {
      expect(xpForLevel(level + 1)).toBeGreaterThan(xpForLevel(level));
    }
  });
});

describe('levelFromXp', () => {
  it('starts at level 1 with zero XP', () => {
    expect(levelFromXp(0)).toBe(1);
  });

  it('is the inverse of xpForLevel at boundaries', () => {
    for (let level = 2; level <= 30; level++) {
      const threshold = xpForLevel(level);
      expect(levelFromXp(threshold)).toBe(level);
      expect(levelFromXp(threshold - 1)).toBe(level - 1);
    }
  });

  it('one check-in stays level 1, level 2 at exactly 100 XP', () => {
    expect(levelFromXp(XP_PER_CHECKIN + XP_FIRST_VISIT_BONUS)).toBe(1);
    expect(levelFromXp(100)).toBe(2);
  });
});

describe('xpToNextLevel', () => {
  it('reports remaining XP, never negative', () => {
    expect(xpToNextLevel(0)).toBe(100);
    expect(xpToNextLevel(60)).toBe(40);
    for (let xp = 0; xp <= 3000; xp += 37) {
      expect(xpToNextLevel(xp)).toBeGreaterThanOrEqual(0);
    }
  });

  it('crossing the reported gap always levels up', () => {
    for (let xp = 0; xp <= 3000; xp += 91) {
      const level = levelFromXp(xp);
      expect(levelFromXp(xp + xpToNextLevel(xp))).toBe(level + 1);
    }
  });
});

describe('ranks', () => {
  it('ladder matches the SQL rank_for_level in migration 0002', () => {
    expect(rankForLevel(1)).toBe('Bean Novice');
    expect(rankForLevel(4)).toBe('Bean Novice');
    expect(rankForLevel(5)).toBe('Café Regular');
    expect(rankForLevel(9)).toBe('Café Regular');
    expect(rankForLevel(10)).toBe('Brew Hunter');
    expect(rankForLevel(19)).toBe('Brew Hunter');
    expect(rankForLevel(20)).toBe('Café Connoisseur');
    expect(rankForLevel(99)).toBe('Café Connoisseur');
  });

  it('RANKS is sorted by minLevel ascending', () => {
    for (let i = 1; i < RANKS.length; i++) {
      expect(RANKS[i]!.minLevel).toBeGreaterThan(RANKS[i - 1]!.minLevel);
    }
  });

  it('rankForXp routes through levelFromXp', () => {
    expect(rankForXp(0)).toBe('Bean Novice');
    expect(rankForXp(xpForLevel(5))).toBe('Café Regular');
    expect(rankForXp(xpForLevel(20))).toBe('Café Connoisseur');
  });
});

describe('quest progress', () => {
  it('isQuestComplete at or past the target', () => {
    expect(isQuestComplete({ progress: 0, target: 3 })).toBe(false);
    expect(isQuestComplete({ progress: 2, target: 3 })).toBe(false);
    expect(isQuestComplete({ progress: 3, target: 3 })).toBe(true);
    expect(isQuestComplete({ progress: 4, target: 3 })).toBe(true);
  });

  it('questPercent clamps to 0-100 and handles a zero target', () => {
    expect(questPercent({ progress: 0, target: 3 })).toBe(0);
    expect(questPercent({ progress: 1, target: 3 })).toBe(33);
    expect(questPercent({ progress: 3, target: 3 })).toBe(100);
    expect(questPercent({ progress: 5, target: 3 })).toBe(100);
    expect(questPercent({ progress: 5, target: 0 })).toBe(0);
  });
});

describe('geo distance helpers', () => {
  it('uses the 100m GPS check-in geofence constant', () => {
    expect(GPS_CHECKIN_RADIUS_METERS).toBe(100);
  });

  it('returns 0 for identical coordinates', () => {
    const pt = { lat: 11.5528, lng: 104.9228 };
    expect(distanceMeters(pt, pt)).toBe(0);
  });

  it('computes accurate Phnom Penh distance symmetrically', () => {
    const bkk1 = { lat: 11.5528, lng: 104.9228 }; // Brown Roastery — BKK1
    const daunPenh = { lat: 11.5689, lng: 104.9296 }; // Feel Good Coffee Roasters
    const d1 = distanceMeters(bkk1, daunPenh);
    const d2 = distanceMeters(daunPenh, bkk1);
    expect(d1).toBe(d2);
    expect(d1).toBeGreaterThan(1800);
    expect(d1).toBeLessThan(2100);
  });

  it('formats meters and kilometers cleanly', () => {
    expect(formatDistance(85)).toBe('85 m');
    expect(formatDistance(999)).toBe('999 m');
    expect(formatDistance(1000)).toBe('1.0 km');
    expect(formatDistance(2430)).toBe('2.4 km');
    expect(formatDistance(-12)).toBe('0 m');
  });
});

describe('parseCheckInQrPayload', () => {
  const validId = 'f3073342-5a10-4fbb-90eb-c696f50d1fad';
  const validToken = '0123456789abcdef0123456789abcdef';

  it('parses full https, localhost http, and relative /checkin QR URLs', () => {
    expect(
      parseCheckInQrPayload(`https://cafequest.app/checkin?cafe=${validId}&token=${validToken}`)
    ).toEqual({ cafeId: validId, token: validToken });

    expect(
      parseCheckInQrPayload(`http://localhost:3000/checkin?cafe=${validId}&token=${validToken}`)
    ).toEqual({ cafeId: validId, token: validToken });

    expect(
      parseCheckInQrPayload(`  /checkin?cafe=${validId}&token=${validToken}  `)
    ).toEqual({ cafeId: validId, token: validToken });
  });

  it('rejects non-checkin paths, unsafe schemes, bad UUIDs, and short tokens', () => {
    expect(
      parseCheckInQrPayload(`https://evil.example/phish?cafe=${validId}&token=${validToken}`)
    ).toBeNull();
    expect(
      parseCheckInQrPayload(`javascript:alert(1)//checkin?cafe=${validId}&token=${validToken}`)
    ).toBeNull();
    expect(
      parseCheckInQrPayload(`data:text/plain,/checkin?cafe=${validId}&token=${validToken}`)
    ).toBeNull();
    expect(
      parseCheckInQrPayload(`https://cafequest.app/checkin?cafe=not-a-uuid&token=${validToken}`)
    ).toBeNull();
    expect(
      parseCheckInQrPayload(`https://cafequest.app/checkin?cafe=${validId}&token=short`)
    ).toBeNull();
    expect(parseCheckInQrPayload('just some random text')).toBeNull();
    expect(parseCheckInQrPayload('')).toBeNull();
  });
});

describe('isValidUuid', () => {
  it('accepts valid lowercase and uppercase UUIDs', () => {
    expect(isValidUuid('f3073342-5a10-4fbb-90eb-c696f50d1fad')).toBe(true);
    expect(isValidUuid('F3073342-5A10-4FBB-90EB-C696F50D1FAD')).toBe(true);
    expect(isValidUuid('  f3073342-5a10-4fbb-90eb-c696f50d1fad  ')).toBe(true);
  });

  it('rejects malformed or empty strings', () => {
    expect(isValidUuid('')).toBe(false);
    expect(isValidUuid('not-a-valid-uuid')).toBe(false);
    expect(isValidUuid('f3073342-5a10-4fbb-90eb-c696f50d1fa')).toBe(false);
    expect(isValidUuid("1' OR '1'='1")).toBe(false);
  });
});
