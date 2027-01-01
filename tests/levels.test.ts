import { describe, expect, it } from 'vitest';
import { LEVELS, generateLevelLayout, validateLevelLayout } from '../src/game/levels';

describe('DropDash 100 Levels', () => {
  it('defines exactly 100 levels with 20 levels per world across 5 worlds', () => {
    expect(LEVELS).toHaveLength(100);
    for (let w = 1; w <= 5; w++) {
      const worldLevels = LEVELS.filter((l) => l.world === w);
      expect(worldLevels).toHaveLength(20);
      expect(worldLevels[0].id).toBe((w - 1) * 20 + 1);
      expect(worldLevels[19].id).toBe(w * 20);
      expect(worldLevels[19].milestone).toBe('boss');
    }
    const todSet = new Set(LEVELS.map((l) => l.defaultTimeOfDay));
    expect(todSet.has('day')).toBe(true);
    expect(todSet.has('sunset')).toBe(true);
    expect(todSet.has('night')).toBe(true);
  });

  it('scales difficulty progressively from level 1 to level 100', () => {
    expect(LEVELS[0].distance).toBeLessThan(LEVELS[99].distance);
    expect(LEVELS[0].baseSpeed).toBeLessThan(LEVELS[99].baseSpeed);
    expect(LEVELS[0].targetParcels).toBeLessThanOrEqual(LEVELS[99].targetParcels);
  });

  it('generates deterministic, solvable layouts for all 100 levels', () => {
    for (let id = 1; id <= 100; id++) {
      const layoutA = generateLevelLayout(id);
      const layoutB = generateLevelLayout(id);
      expect(layoutA).toEqual(layoutB);

      const check = validateLevelLayout(layoutA);
      expect(check.errors, `Level ${id} validation errors`).toEqual([]);
      expect(check.valid).toBe(true);

      const parcelCount = layoutA.pickups.filter((p) => p.type === 'parcel').length;
      expect(parcelCount, `Level ${id} parcel margin`).toBeGreaterThanOrEqual(
        layoutA.config.targetParcels + 2
      );
    }
  });
});
