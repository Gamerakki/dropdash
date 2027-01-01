import {
  type CharacterId,
  type CityId,
  type LevelCompleteResult,
  type SaveData,
  type SettingsData,
  type SkinId,
  type UpgradeKey,
} from './types';
import {
  CHARACTERS,
  CITIES,
  getCharacterById,
  getCityById,
  getSkinById,
  getUpgradeCost,
  MAX_UPGRADE_LEVEL,
  UPGRADES,
} from './worlds';

export const SAVE_STORAGE_KEY = 'dropdash_save_v1';

export function createDefaultSave(): SaveData {
  return {
    highestUnlocked: 1,
    stars: {},
    bestScores: {},
    coins: 250,
    upgrades: {
      magnet: 1,
      hoverboard: 1,
      jetpack: 1,
      multiplier: 1,
    },
    ownedSkins: ['classic'],
    equippedSkin: 'classic',
    ownedCharacters: ['leo', 'maya'],
    equippedCharacter: 'leo',
    ownedCities: ['mumbai'],
    equippedCity: 'mumbai',
    settings: {
      sfx: true,
      music: true,
      haptics: true,
      sandboxUnlockAll: false,
      timeOfDayMode: 'auto',
    },
    tutorialSeen: false,
  };
}

export class SaveStore {
  private data: SaveData;

  constructor(private readonly storage: Storage | null = typeof localStorage !== 'undefined' ? localStorage : null) {
    this.data = this.load();
  }

  get state(): SaveData {
    return this.data;
  }

  private load(): SaveData {
    if (!this.storage) return createDefaultSave();
    try {
      const raw = this.storage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return createDefaultSave();
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const def = createDefaultSave();
      return {
        highestUnlocked: Math.max(1, Math.min(100, Number(parsed.highestUnlocked) || 1)),
        stars: parsed.stars && typeof parsed.stars === 'object' ? { ...parsed.stars } : {},
        bestScores:
          parsed.bestScores && typeof parsed.bestScores === 'object' ? { ...parsed.bestScores } : {},
        coins: Math.max(0, Math.floor(Number(parsed.coins) || 0)),
        upgrades: {
          magnet: Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Number(parsed.upgrades?.magnet) || 1)),
          hoverboard: Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Number(parsed.upgrades?.hoverboard) || 1)),
          jetpack: Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Number(parsed.upgrades?.jetpack) || 1)),
          multiplier: Math.max(1, Math.min(MAX_UPGRADE_LEVEL, Number(parsed.upgrades?.multiplier) || 1)),
        },
        ownedSkins:
          Array.isArray(parsed.ownedSkins) && parsed.ownedSkins.length > 0
            ? (Array.from(new Set(['classic', ...parsed.ownedSkins])) as SkinId[])
            : ['classic'],
        equippedSkin: (parsed.equippedSkin as SkinId) || 'classic',
        ownedCharacters:
          Array.isArray(parsed.ownedCharacters) && parsed.ownedCharacters.length > 0
            ? (Array.from(
                new Set(['leo', 'maya', ...parsed.ownedCharacters.filter((id) => CHARACTERS.some((c) => c.id === id))])
              ) as CharacterId[])
            : ['leo', 'maya'],
        equippedCharacter: CHARACTERS.some((c) => c.id === parsed.equippedCharacter)
          ? (parsed.equippedCharacter as CharacterId)
          : 'leo',
        ownedCities:
          Array.isArray(parsed.ownedCities) && parsed.ownedCities.length > 0
            ? (Array.from(
                new Set(['mumbai', ...parsed.ownedCities.filter((id) => CITIES.some((c) => c.id === id))])
              ) as CityId[])
            : ['mumbai'],
        equippedCity: CITIES.some((c) => c.id === parsed.equippedCity)
          ? (parsed.equippedCity as CityId)
          : 'mumbai',
        settings: {
          sfx: parsed.settings?.sfx ?? def.settings.sfx,
          music: parsed.settings?.music ?? def.settings.music,
          haptics: parsed.settings?.haptics ?? def.settings.haptics,
          sandboxUnlockAll: parsed.settings?.sandboxUnlockAll ?? def.settings.sandboxUnlockAll,
          timeOfDayMode: parsed.settings?.timeOfDayMode ?? def.settings.timeOfDayMode,
        },
        tutorialSeen: Boolean(parsed.tutorialSeen),
      };
    } catch {
      return createDefaultSave();
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  isLevelUnlocked(levelId: number): boolean {
    if (this.data.settings.sandboxUnlockAll) return true;
    return levelId <= this.data.highestUnlocked;
  }

  getTotalStars(): number {
    let total = 0;
    for (const k of Object.keys(this.data.stars)) {
      total += this.data.stars[Number(k)] || 0;
    }
    return total;
  }

  getCompletedLevelsCount(): number {
    return Object.keys(this.data.stars).filter((k) => (this.data.stars[Number(k)] || 0) > 0).length;
  }

  recordLevelComplete(
    levelId: number,
    score: number,
    coinsCollected: number,
    starsEarned: number
  ): LevelCompleteResult {
    const clampedStars = Math.max(1, Math.min(3, Math.round(starsEarned)));
    const prevStars = this.data.stars[levelId] || 0;
    const prevBest = this.data.bestScores[levelId] || 0;
    const starBonus = Math.max(0, clampedStars - prevStars) * 35;
    const firstClearBonus = prevStars === 0 ? 40 + levelId * 2 : 15;
    const rewardCoins = Math.floor(coinsCollected) + starBonus + firstClearBonus;

    this.data.coins += rewardCoins;
    if (clampedStars > prevStars) {
      this.data.stars[levelId] = clampedStars;
    }
    const newBest = score > prevBest;
    if (newBest) {
      this.data.bestScores[levelId] = Math.floor(score);
    }
    const unlockedLevel = Math.min(100, Math.max(this.data.highestUnlocked, levelId + 1));
    this.data.highestUnlocked = unlockedLevel;
    this.persist();

    return {
      stars: clampedStars,
      previousStars: prevStars,
      rewardCoins,
      score: Math.floor(score),
      newBest,
      unlockedLevel,
    };
  }

  awardRunCoins(amount: number): void {
    if (amount <= 0) return;
    this.data.coins += Math.floor(amount);
    this.persist();
  }

  buyUpgrade(key: UpgradeKey): boolean {
    const def = UPGRADES.find((u) => u.key === key);
    if (!def) return false;
    const current = this.data.upgrades[key];
    if (current >= MAX_UPGRADE_LEVEL) return false;
    const cost = getUpgradeCost(def, current);
    if (this.data.coins < cost) return false;
    this.data.coins -= cost;
    this.data.upgrades[key] = current + 1;
    this.persist();
    return true;
  }

  buyOrEquipSkin(skinId: SkinId): 'equipped' | 'bought' | 'insufficient' {
    if (this.data.ownedSkins.includes(skinId)) {
      this.data.equippedSkin = skinId;
      this.persist();
      return 'equipped';
    }
    const skin = getSkinById(skinId);
    if (this.data.coins < skin.cost) return 'insufficient';
    this.data.coins -= skin.cost;
    this.data.ownedSkins.push(skinId);
    this.data.equippedSkin = skinId;
    this.persist();
    return 'bought';
  }

  buyOrEquipCharacter(charId: CharacterId): 'equipped' | 'bought' | 'insufficient' {
    if (this.data.ownedCharacters.includes(charId)) {
      this.data.equippedCharacter = charId;
      this.persist();
      return 'equipped';
    }
    const ch = getCharacterById(charId);
    if (this.data.coins < ch.cost) return 'insufficient';
    this.data.coins -= ch.cost;
    this.data.ownedCharacters.push(charId);
    this.data.equippedCharacter = charId;
    this.persist();
    return 'bought';
  }

  isCityUnlocked(cityId: CityId): boolean {
    if (this.data.settings.sandboxUnlockAll) return true;
    if (this.data.ownedCities.includes(cityId)) return true;
    const city = getCityById(cityId);
    return this.data.highestUnlocked >= city.unlockLevel;
  }

  buyOrEquipCity(cityId: CityId): 'equipped' | 'bought' | 'insufficient' {
    if (this.isCityUnlocked(cityId)) {
      if (!this.data.settings.sandboxUnlockAll && !this.data.ownedCities.includes(cityId)) {
        this.data.ownedCities.push(cityId);
      }
      this.data.equippedCity = cityId;
      this.persist();
      return 'equipped';
    }
    const city = getCityById(cityId);
    if (this.data.coins < city.cost) return 'insufficient';
    this.data.coins -= city.cost;
    this.data.ownedCities.push(cityId);
    this.data.equippedCity = cityId;
    this.persist();
    return 'bought';
  }

  updateSettings(patch: Partial<SettingsData>): void {
    this.data.settings = { ...this.data.settings, ...patch };
    this.persist();
  }

  markTutorialSeen(): void {
    if (this.data.tutorialSeen) return;
    this.data.tutorialSeen = true;
    this.persist();
  }

  resetProgress(): void {
    const prevSettings = { ...this.data.settings };
    this.data = createDefaultSave();
    this.data.settings = { ...prevSettings, sandboxUnlockAll: false };
    this.persist();
  }
}
