import { describe, expect, it } from 'vitest';
import { SaveStore } from '../src/game/store';
import { getUpgradeCost, UPGRADES } from '../src/game/worlds';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

describe('SaveStore', () => {
  it('starts at level 1 with default starter coins and no login required', () => {
    const store = new SaveStore(createMemoryStorage());
    expect(store.state.highestUnlocked).toBe(1);
    expect(store.state.coins).toBe(250);
    expect(store.isLevelUnlocked(1)).toBe(true);
    expect(store.isLevelUnlocked(2)).toBe(false);
    expect(store.getTotalStars()).toBe(0);
  });

  it('unlocks next level up to 100 and never downgrades earned stars', () => {
    const store = new SaveStore(createMemoryStorage());
    const r1 = store.recordLevelComplete(1, 1500, 30, 3);
    expect(r1.unlockedLevel).toBe(2);
    expect(store.state.stars[1]).toBe(3);
    expect(store.isLevelUnlocked(2)).toBe(true);

    // Replaying with fewer stars keeps 3 stars
    store.recordLevelComplete(1, 900, 10, 1);
    expect(store.state.stars[1]).toBe(3);
    expect(store.state.bestScores[1]).toBe(1500);

    // Completing level 100 clamps unlock at 100
    const r100 = store.recordLevelComplete(100, 5000, 80, 2);
    expect(r100.unlockedLevel).toBe(100);
  });

  it('handles upgrade purchases and skin unlocking accurately', () => {
    const store = new SaveStore(createMemoryStorage());
    const magnetDef = UPGRADES.find((u) => u.key === 'magnet')!;
    const cost1 = getUpgradeCost(magnetDef, 1);
    expect(store.buyUpgrade('magnet')).toBe(true);
    expect(store.state.upgrades.magnet).toBe(2);
    expect(store.state.coins).toBe(250 - cost1);

    // Insufficient coins for expensive skin
    expect(store.buyOrEquipSkin('arctic')).toBe('insufficient');
    // Equip already owned classic skin
    expect(store.buyOrEquipSkin('classic')).toBe('equipped');

    // Sandbox unlock all toggle unlocks level 100 immediately
    store.updateSettings({ sandboxUnlockAll: true, timeOfDayMode: 'night' });
    expect(store.isLevelUnlocked(100)).toBe(true);
    expect(store.state.settings.timeOfDayMode).toBe('night');
  });
});
