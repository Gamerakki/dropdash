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

  it('supports male and female character selection with backward-compatible saves', () => {
    const storage = createMemoryStorage();
    const store = new SaveStore(storage);
    // Both Leo (male) and Maya (female) are unlocked free by default
    expect(store.state.ownedCharacters).toContain('leo');
    expect(store.state.ownedCharacters).toContain('maya');
    expect(store.state.equippedCharacter).toBe('leo');

    // Equip Maya (female) free
    expect(store.buyOrEquipCharacter('maya')).toBe('equipped');
    expect(store.state.equippedCharacter).toBe('maya');

    // Buy Zoe (female, 200 coins) from starter 250 coins
    expect(store.buyOrEquipCharacter('zoe')).toBe('bought');
    expect(store.state.equippedCharacter).toBe('zoe');
    expect(store.state.coins).toBe(50);

    // Insufficient coins for Kai (male, 550 coins)
    expect(store.buyOrEquipCharacter('kai')).toBe('insufficient');

    // Old save JSON missing ownedCharacters/equippedCharacter loads safely
    storage.setItem(
      'dropdash_save_v1',
      JSON.stringify({ highestUnlocked: 5, coins: 100, ownedSkins: ['classic'], equippedSkin: 'classic' })
    );
    const migrated = new SaveStore(storage);
    expect(migrated.state.ownedCharacters).toEqual(['leo', 'maya']);
    expect(migrated.state.equippedCharacter).toBe('leo');
  });

  it('supports unlocking and selecting Mumbai, Pune, Nashik, and Nagpur city maps', () => {
    const storage = createMemoryStorage();
    const store = new SaveStore(storage);
    // Mumbai unlocked by default; Pune, Nashik, Nagpur locked initially
    expect(store.state.equippedCity).toBe('mumbai');
    expect(store.isCityUnlocked('mumbai')).toBe(true);
    expect(store.isCityUnlocked('pune')).toBe(false);
    expect(store.isCityUnlocked('nashik')).toBe(false);
    expect(store.isCityUnlocked('nagpur')).toBe(false);

    // Unlock Pune with starter 250 coins
    expect(store.buyOrEquipCity('pune')).toBe('bought');
    expect(store.state.equippedCity).toBe('pune');
    expect(store.state.coins).toBe(0);

    // Insufficient coins for Nashik / Nagpur
    expect(store.buyOrEquipCity('nashik')).toBe('insufficient');
    expect(store.buyOrEquipCity('nagpur')).toBe('insufficient');

    // Progressing past level 10 auto-unlocks Nashik
    store.recordLevelComplete(9, 1000, 10, 2);
    expect(store.isCityUnlocked('nashik')).toBe(true);
    expect(store.buyOrEquipCity('nashik')).toBe('equipped');
    expect(store.state.equippedCity).toBe('nashik');

    // Sandbox unlock allows equipping Nagpur without permanently adding it to ownedCities
    store.updateSettings({ sandboxUnlockAll: true });
    expect(store.buyOrEquipCity('nagpur')).toBe('equipped');
    store.updateSettings({ sandboxUnlockAll: false });
    expect(store.state.ownedCities).not.toContain('nagpur');

    // Old save JSON missing ownedCities/equippedCity defaults safely to Mumbai
    storage.setItem('dropdash_save_v1', JSON.stringify({ highestUnlocked: 1, coins: 100 }));
    const migrated = new SaveStore(storage);
    expect(migrated.state.ownedCities).toEqual(['mumbai']);
    expect(migrated.state.equippedCity).toBe('mumbai');
  });
});
