import { LEVELS } from '../game/levels';
import type { SaveStore } from '../game/store';
import type { CharacterId, CityId, GamePhase, RunHudState, SkinId, TimeOfDayMode, WorldId } from '../game/types';
import {
  CHARACTERS,
  CITIES,
  MAX_UPGRADE_LEVEL,
  SKINS,
  UPGRADES,
  WORLD_LIST,
  WORLD_THEMES,
  getCityById,
  getUpgradeCost,
} from '../game/worlds';

export interface UIActions {
  onPlayLevel: (levelId: number) => void;
  onOpenMap: () => void;
  onOpenCities: () => void;
  onOpenShop: () => void;
  onBackTitle: () => void;
  onTogglePause: () => void;
  onRetry: () => void;
  onNextLevel: () => void;
  onActivateBoard: () => void;
  onEquipSkin: (skinId: SkinId) => void;
  onEquipCharacter: (charId: CharacterId) => void;
  onEquipCity: (cityId: CityId) => void;
  onPreviewCity: (cityId: CityId) => void;
  onPreviewWorld: (worldId: WorldId) => void;
  onChangeTimeOfDay: (mode: TimeOfDayMode) => void;
  onSettingsChanged: () => void;
  onResetProgress: () => void;
  onClickSound: () => void;
}

export class UIManager {
  private currentPhase: GamePhase = 'title';
  private selectedWorld: WorldId = 1;
  private shopGenderFilter: 'all' | 'male' | 'female' = 'all';
  private settingsOpen = false;
  private lastHud: RunHudState | null = null;
  private popupContainer: HTMLDivElement;

  // Cached HUD element references for 20Hz zero-flicker updates
  private hudProgressFill: HTMLElement | null = null;
  private hudProgressPct: HTMLElement | null = null;
  private hudCoins: HTMLElement | null = null;
  private hudParcels: HTMLElement | null = null;
  private hudParcelsChip: HTMLElement | null = null;
  private hudTime: HTMLElement | null = null;
  private hudMult: HTMLElement | null = null;
  private hudAlert: HTMLElement | null = null;
  private hudPowerups: HTMLElement | null = null;
  private hudBoardBtn: HTMLButtonElement | null = null;
  private hudBoardLabel: HTMLElement | null = null;
  private hudSpeedLines: HTMLElement | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly store: SaveStore,
    private readonly actions: UIActions
  ) {
    this.popupContainer = document.createElement('div');
    this.popupContainer.className = 'popup-layer';
    const initialLevel = Math.min(100, this.store.state.highestUnlocked);
    this.selectedWorld = LEVELS[initialLevel - 1].world;
    this.render();
  }

  handleBackButton(): boolean {
    if (this.settingsOpen) {
      this.settingsOpen = false;
      this.render();
      return true;
    }
    if (this.currentPhase === 'playing' || this.currentPhase === 'paused') {
      this.actions.onTogglePause();
      return true;
    }
    if (
      this.currentPhase === 'map' ||
      this.currentPhase === 'cities' ||
      this.currentPhase === 'shop' ||
      this.currentPhase === 'victory' ||
      this.currentPhase === 'gameover'
    ) {
      this.actions.onBackTitle();
      return true;
    }
    return false;
  }

  setPhase(phase: GamePhase, hud: RunHudState): void {
    this.currentPhase = phase;
    this.lastHud = hud;
    this.settingsOpen = false;
    if (phase === 'map') {
      const targetLvl = Math.min(100, this.store.state.highestUnlocked);
      this.selectedWorld = LEVELS[targetLvl - 1].world;
    }
    this.render();
  }

  updateHud(hud: RunHudState): void {
    this.lastHud = hud;
    if (this.currentPhase !== 'playing') return;
    if (this.hudProgressFill) {
      this.hudProgressFill.style.width = `${Math.round(hud.progress * 100)}%`;
    }
    if (this.hudProgressPct) {
      this.hudProgressPct.textContent = `${Math.round(hud.progress * 100)}%`;
    }
    if (this.hudCoins) this.hudCoins.textContent = String(hud.coins);
    if (this.hudParcels) {
      const done = hud.parcels >= hud.targetParcels;
      this.hudParcels.textContent = `${hud.parcels}/${hud.targetParcels}${done ? ' ✓' : ''}`;
      if (this.hudParcelsChip) {
        this.hudParcelsChip.classList.toggle('done', done);
        this.hudParcelsChip.classList.toggle('warn', hud.progress >= 0.75 && !done);
      }
    }
    if (this.hudTime) this.hudTime.textContent = `${Math.floor(hud.elapsedSec)}s`;
    if (this.hudMult) this.hudMult.style.display = hud.multiplier > 1 ? 'inline-flex' : 'none';
    if (this.hudAlert) this.hudAlert.style.display = hud.chaserClose ? 'inline-flex' : 'none';

    if (this.hudPowerups) {
      const items: { icon: string; color: string; left: number; max: number }[] = [];
      if (hud.powerups.magnet > 0) {
        items.push({ icon: '🧲', color: '#ef4444', left: hud.powerups.magnet, max: hud.powerups.magnetMax });
      }
      if (hud.powerups.hoverboard > 0) {
        items.push({ icon: '🛹', color: '#22d3ee', left: hud.powerups.hoverboard, max: hud.powerups.hoverboardMax });
      }
      if (hud.powerups.jetpack > 0) {
        items.push({ icon: '🚀', color: '#f97316', left: hud.powerups.jetpack, max: hud.powerups.jetpackMax });
      }
      if (hud.powerups.multiplier > 0) {
        items.push({ icon: '✨', color: '#facc15', left: hud.powerups.multiplier, max: hud.powerups.multiplierMax });
      }
      this.hudPowerups.innerHTML = items
        .map(
          (p) => `
          <div class="powerup-pill">
            <span>${p.icon}</span>
            <div class="powerup-bar">
              <div class="powerup-bar-fill" style="width:${Math.max(4, Math.round((p.left / Math.max(1, p.max)) * 100))}%;background:${p.color}"></div>
            </div>
            <span>${p.left.toFixed(0)}s</span>
          </div>`
        )
        .join('');
    }

    if (this.hudBoardBtn && this.hudBoardLabel) {
      const ready = hud.boardCharge >= 100 && !hud.boardActive;
      this.hudBoardBtn.classList.toggle('ready', ready);
      this.hudBoardLabel.textContent = hud.boardActive ? 'ON' : ready ? 'TAP' : `${hud.boardCharge}%`;
    }

    if (this.hudSpeedLines) {
      const intensity = Math.max(
        hud.boardActive || hud.powerups.jetpack > 0 ? 0.65 : 0,
        Math.min(0.42, Math.max(0, (hud.speed - 23) / 18) * 0.42)
      );
      this.hudSpeedLines.style.opacity = intensity.toFixed(2);
    }
  }

  showPopup(text: string, color: string): void {
    const el = document.createElement('div');
    el.className = 'popup-text';
    el.textContent = text;
    el.style.color = color;
    this.popupContainer.appendChild(el);
    window.setTimeout(() => el.remove(), 900);
  }

  private render(): void {
    this.root.innerHTML = '';
    if (this.currentPhase === 'title') {
      this.renderTitle();
    } else if (this.currentPhase === 'map') {
      this.renderMap();
    } else if (this.currentPhase === 'cities') {
      this.renderCities();
    } else if (this.currentPhase === 'shop') {
      this.renderShop();
    } else if (this.currentPhase === 'playing') {
      this.renderHud();
    } else if (this.currentPhase === 'paused') {
      this.renderHud();
      this.renderPauseModal();
    } else if (this.currentPhase === 'victory') {
      this.renderVictoryModal();
    } else if (this.currentPhase === 'gameover') {
      this.renderGameOverModal();
    }

    if (this.settingsOpen) {
      this.renderSettingsModal();
    }
    this.root.appendChild(this.popupContainer);
  }

  private renderTitle(): void {
    const s = this.store.state;
    const nextLvl = Math.min(100, s.highestUnlocked);
    const city = getCityById(s.equippedCity);
    const totalStars = this.store.getTotalStars();

    const tod = s.settings.timeOfDayMode;
    const todLabel = tod === 'day' ? '☀️ Day' : tod === 'sunset' ? '🌅 Sunset' : tod === 'night' ? '🌙 Night' : '🔄 Auto';

    const wrap = document.createElement('div');
    wrap.className = 'title-screen';
    wrap.innerHTML = `
      <div>
        <div class="top-bar">
          <div class="stats-row">
            <span class="pill"><span class="coin-dot"></span> <span>${s.coins}</span></span>
            <span class="pill">⭐ <span>${totalStars}/300</span></span>
          </div>
          <div style="display:flex;align-items:center;gap:6px">
            <button id="btn-tod" class="btn btn-ghost tod-pill" aria-label="Switch lighting">${todLabel}</button>
            <button id="btn-settings" class="btn btn-ghost icon-btn" aria-label="Settings">⚙️</button>
          </div>
        </div>
        <div class="brand-wrap">
          <div class="brand-badge">${city.badgeIcon} ${city.name.toUpperCase()} · LV ${nextLvl}</div>
          <h1 class="brand-logo">DropDash</h1>
          <p class="brand-sub">100 Express Delivery Levels · No Login</p>
        </div>
      </div>

      <div class="title-actions">
        <button id="btn-play" class="btn btn-primary play-cta">
          ▶ PLAY LEVEL ${nextLvl}
        </button>
        <div class="sub-cta-row">
          <button id="btn-map" class="btn btn-secondary sub-cta">🗺 LEVELS</button>
          <button id="btn-cities" class="btn btn-secondary sub-cta" style="background:linear-gradient(135deg,#0284c7,#0ea5e9)">🏙 CITIES</button>
          <button id="btn-shop" class="btn btn-gold sub-cta">🎒 GARAGE</button>
        </div>
      </div>
    `;
    this.root.appendChild(wrap);

    wrap.querySelector('#btn-play')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onPlayLevel(nextLvl);
    });
    wrap.querySelector('#btn-map')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onOpenMap();
    });
    wrap.querySelector('#btn-cities')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onOpenCities();
    });
    wrap.querySelector('#btn-shop')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onOpenShop();
    });
    wrap.querySelector('#btn-tod')?.addEventListener('click', () => {
      const order: TimeOfDayMode[] = ['auto', 'day', 'sunset', 'night'];
      const cur = this.store.state.settings.timeOfDayMode;
      const next = order[(order.indexOf(cur) + 1) % order.length];
      this.actions.onClickSound();
      this.actions.onChangeTimeOfDay(next);
      this.render();
    });
    wrap.querySelector('#btn-settings')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.settingsOpen = true;
      this.render();
    });
  }

  private renderMap(): void {
    const s = this.store.state;
    const theme = WORLD_THEMES[this.selectedWorld];
    const worldLevels = LEVELS.filter((l) => l.world === this.selectedWorld);
    const worldStars = worldLevels.reduce((acc, l) => acc + (s.stars[l.id] || 0), 0);

    const el = document.createElement('div');
    el.className = 'sheet-overlay';
    el.innerHTML = `
      <div class="sheet-header">
        <button id="map-back" class="btn btn-ghost icon-btn" aria-label="Back">←</button>
        <h2 class="sheet-title">100 Levels</h2>
        <span class="pill">⭐ ${this.store.getTotalStars()}/300</span>
      </div>

      <div class="world-tabs">
        ${WORLD_LIST.map(
          (w) => `
          <button class="world-tab ${w.id === this.selectedWorld ? 'active' : ''}"
                  data-world="${w.id}"
                  style="${w.id === this.selectedWorld ? `background:${w.badgeBg}` : ''}">
            W${w.id} ${w.id === 3 ? 'Market' : w.shortName}
          </button>`
        ).join('')}
      </div>

      <div class="world-banner" style="background:${theme.badgeBg}">
        <div>
          <h3>${theme.name}</h3>
          <p>${theme.subtitle}</p>
        </div>
        <span class="pill" style="background:rgba(0,0,0,0.28);border-color:rgba(255,255,255,0.4)">
          ⭐ ${worldStars}/60
        </span>
      </div>

      <div class="level-grid-scroll">
        <div class="level-grid">
          ${worldLevels
            .map((lvl) => {
              const unlocked = this.store.isLevelUnlocked(lvl.id);
              const stars = s.stars[lvl.id] || 0;
              const isCurrent = lvl.id === s.highestUnlocked;
              const cls = [
                'level-tile',
                !unlocked ? 'locked' : '',
                isCurrent ? 'current' : '',
                lvl.milestone === 'boss' ? 'boss' : '',
              ]
                .filter(Boolean)
                .join(' ');
              const starText = unlocked
                ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`
                : '🔒';
              return `
                <button class="${cls}" data-level="${lvl.id}" ${unlocked ? '' : 'disabled'}>
                  ${lvl.milestone === 'boss' ? '<span class="level-crown">👑</span>' : lvl.milestone === 'checkpoint' ? '<span class="level-crown">🏁</span>' : ''}
                  <span class="level-num">${lvl.id}</span>
                  <span class="level-stars">${starText}</span>
                </button>`;
            })
            .join('')}
        </div>
      </div>
    `;
    this.root.appendChild(el);

    el.querySelector('#map-back')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onBackTitle();
    });
    el.querySelectorAll<HTMLButtonElement>('.world-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = Number(btn.dataset.world) as WorldId;
        this.selectedWorld = w;
        this.actions.onClickSound();
        this.actions.onPreviewWorld(w);
        this.render();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('.level-tile:not(.locked)').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lvlId = Number(btn.dataset.level);
        this.actions.onClickSound();
        this.actions.onPlayLevel(lvlId);
      });
    });
  }

  private renderCities(): void {
    const s = this.store.state;
    const el = document.createElement('div');
    el.className = 'sheet-overlay transparent-top';
    el.innerHTML = `
      <div class="sheet-header">
        <button id="cities-back" class="btn btn-ghost icon-btn" aria-label="Back">←</button>
        <h2 class="sheet-title">City Maps</h2>
        <span class="pill"><span class="coin-dot"></span> ${s.coins}</span>
      </div>

      <div class="shop-panel">
        <div class="shop-section-title">Select City Route (Maharashtra)</div>
        <div class="city-grid">
          ${CITIES.map((c) => {
            const unlocked = this.store.isCityUnlocked(c.id);
            const equipped = s.equippedCity === c.id;
            const status = equipped
              ? 'ACTIVE'
              : unlocked
                ? 'SELECT'
                : `🔒 ${c.cost} · LV ${c.unlockLevel}`;
            return `
              <button class="city-card ${equipped ? 'equipped' : ''} ${!unlocked ? 'locked' : ''}" data-city="${c.id}">
                <div class="city-banner" style="background:${c.swatchCss}">
                  <span class="city-icon">${c.badgeIcon}</span>
                </div>
                <div class="city-meta">
                  <div class="city-name">${c.name}</div>
                  <div class="city-sub">${c.subtitle}</div>
                  <div class="city-status ${equipped ? 'active' : unlocked ? 'ready' : ''}">${status}</div>
                </div>
              </button>`;
          }).join('')}
        </div>
      </div>
    `;
    this.root.appendChild(el);

    el.querySelector('#cities-back')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onBackTitle();
    });
    el.querySelectorAll<HTMLButtonElement>('[data-city]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cityId = btn.dataset.city as CityId;
        const c = getCityById(cityId);
        const result = this.store.buyOrEquipCity(cityId);
        if (result === 'insufficient') {
          this.actions.onPreviewCity(cityId);
          this.showPopup(`NEED ${c.cost} COINS OR LV ${c.unlockLevel}`, '#fb923c');
          return;
        }
        this.actions.onClickSound();
        this.actions.onEquipCity(cityId);
        if (result === 'bought') this.showPopup(`${c.name.toUpperCase()} UNLOCKED!`, '#fde047');
        this.render();
      });
    });
  }

  private renderShop(): void {
    const s = this.store.state;
    const visibleChars = CHARACTERS.filter(
      (c) => this.shopGenderFilter === 'all' || c.gender === this.shopGenderFilter
    );
    const el = document.createElement('div');
    el.className = 'sheet-overlay transparent-top';
    el.innerHTML = `
      <div class="sheet-header">
        <button id="shop-back" class="btn btn-ghost icon-btn" aria-label="Back">←</button>
        <h2 class="sheet-title">Garage & Gear</h2>
        <span class="pill"><span class="coin-dot"></span> ${s.coins}</span>
      </div>

      <div class="shop-panel">
        <div class="shop-section-head">
          <div class="shop-section-title">Courier Runner</div>
          <div class="gender-tabs" role="tablist" aria-label="Filter character type">
            ${([
              ['all', 'All'],
              ['male', '♂ Male'],
              ['female', '♀ Female'],
            ] as const)
              .map(
                ([key, label]) =>
                  `<button class="gender-tab ${this.shopGenderFilter === key ? 'active' : ''}" data-gender="${key}">${label}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="skin-row">
          ${visibleChars
            .map((ch) => {
              const owned = s.ownedCharacters.includes(ch.id);
              const equipped = s.equippedCharacter === ch.id;
              const status = equipped
                ? 'EQUIPPED'
                : owned
                  ? 'PLAY'
                  : `<span class="coin-dot sm"></span> ${ch.cost}`;
              const icon = ch.gender === 'female' ? '♀' : '♂';
              return `
                <button class="skin-card char-card ${equipped ? 'equipped' : ''}" data-character="${ch.id}">
                  <div class="skin-swatch char-swatch" style="background:${ch.swatchCss}">
                    <span class="gender-badge">${icon}</span>
                  </div>
                  <div class="skin-name">${ch.name}</div>
                  <div class="char-role">${ch.role}</div>
                  <div class="skin-status">${status}</div>
                </button>`;
            })
            .join('')}
        </div>

        <div class="shop-section-title">Courier Suits</div>
        <div class="skin-row">
          ${SKINS.map((sk) => {
            const owned = s.ownedSkins.includes(sk.id);
            const equipped = s.equippedSkin === sk.id;
            const status = equipped ? 'EQUIPPED' : owned ? 'WEAR' : `<span class="coin-dot sm"></span> ${sk.cost}`;
            return `
              <button class="skin-card ${equipped ? 'equipped' : ''}" data-skin="${sk.id}">
                <div class="skin-swatch" style="background:${sk.swatchCss}"></div>
                <div class="skin-name">${sk.name}</div>
                <div class="skin-status">${status}</div>
              </button>`;
          }).join('')}
        </div>

        <div class="shop-section-title" style="margin-top:4px">Powerup Upgrades</div>
        <div class="upgrade-list">
          ${UPGRADES.map((u) => {
            const lvl = s.upgrades[u.key];
            const maxed = lvl >= MAX_UPGRADE_LEVEL;
            const cost = getUpgradeCost(u, lvl);
            const canAfford = !maxed && s.coins >= cost;
            return `
              <div class="upgrade-row">
                <div class="upgrade-info">
                  <span class="upgrade-icon">${u.icon}</span>
                  <div>
                    <div class="upgrade-name">${u.name}</div>
                    <div class="upgrade-pips">
                      ${Array.from({ length: MAX_UPGRADE_LEVEL }, (_, i) => `<span class="pip ${i < lvl ? 'filled' : ''}"></span>`).join('')}
                    </div>
                  </div>
                </div>
                <button class="btn ${maxed ? 'btn-ghost' : canAfford ? 'btn-gold' : 'btn-ghost'}"
                        data-upgrade="${u.key}"
                        style="padding:8px 12px;font-size:12px;border-radius:12px;min-width:74px"
                        ${maxed ? 'disabled' : ''}>
                  ${maxed ? 'MAX' : `<span class="coin-dot sm"></span> ${cost}`}
                </button>
              </div>`;
          }).join('')}
        </div>
      </div>
    `;
    this.root.appendChild(el);

    el.querySelector('#shop-back')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onBackTitle();
    });
    el.querySelectorAll<HTMLButtonElement>('[data-gender]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.shopGenderFilter = btn.dataset.gender as 'all' | 'male' | 'female';
        this.actions.onClickSound();
        this.render();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-character]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const charId = btn.dataset.character as CharacterId;
        const result = this.store.buyOrEquipCharacter(charId);
        if (result === 'insufficient') {
          this.showPopup('NEED MORE COINS', '#ef4444');
          return;
        }
        this.actions.onClickSound();
        this.actions.onEquipCharacter(charId);
        if (result === 'bought') this.showPopup('UNLOCKED!', '#fde047');
        this.render();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-skin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const skinId = btn.dataset.skin as SkinId;
        const result = this.store.buyOrEquipSkin(skinId);
        if (result === 'insufficient') {
          this.showPopup('NEED MORE COINS', '#ef4444');
          return;
        }
        this.actions.onClickSound();
        this.actions.onEquipSkin(skinId);
        if (result === 'bought') this.showPopup('UNLOCKED!', '#fde047');
        this.render();
      });
    });
    el.querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.upgrade as keyof typeof s.upgrades;
        if (!this.store.buyUpgrade(key)) {
          this.showPopup('NEED MORE COINS', '#ef4444');
          return;
        }
        this.actions.onClickSound();
        this.showPopup('UPGRADED!', '#22c55e');
        this.render();
      });
    });
  }

  private renderHud(): void {
    const hud = this.lastHud;
    const lvl = hud?.levelId ?? 1;
    const showTutorial = !this.store.state.tutorialSeen && lvl === 1;
    if (showTutorial) {
      this.store.markTutorialSeen();
    }

    const el = document.createElement('div');
    el.className = 'hud';
    el.innerHTML = `
      <div id="speed-lines" class="speed-lines"></div>
      <div class="hud-top">
        <div class="hud-row-1">
          <div class="progress-card">
            <div class="progress-meta">
              <span>LV ${lvl} · ${hud?.levelName ?? ''}</span>
              <span id="hud-pct">${Math.round((hud?.progress ?? 0) * 100)}% 🏁</span>
            </div>
            <div class="progress-track">
              <div id="hud-fill" class="progress-fill" style="width:${Math.round((hud?.progress ?? 0) * 100)}%"></div>
            </div>
          </div>
          <button id="hud-pause" class="btn btn-ghost icon-btn" aria-label="Pause">⏸</button>
        </div>
        <div class="hud-chips">
          <span class="hud-chip"><span class="coin-dot sm"></span> <span id="hud-coins">${hud?.coins ?? 0}</span></span>
          <span id="hud-parcels-chip" class="hud-chip">📦 <span id="hud-parcels">${hud?.parcels ?? 0}/${hud?.targetParcels ?? 3}</span></span>
          <span class="hud-chip">⏱ <span id="hud-time">${Math.floor(hud?.elapsedSec ?? 0)}s</span></span>
          <span id="hud-mult" class="hud-chip" style="display:none;background:#facc15;color:#451a03">2X</span>
          <span id="hud-alert" class="hud-chip alert" style="display:none">🐕 CLOSE!</span>
        </div>
      </div>

      ${showTutorial ? '<div class="tutorial-hint">← → Lane · ↑ Jump · ↓ Slide · Double-Tap Board</div>' : ''}

      <div class="hud-bottom">
        <div id="hud-powerups" class="powerup-stack"></div>
        <button id="hud-board" class="board-btn ${hud && hud.boardCharge >= 100 ? 'ready' : ''}" aria-label="Activate Turbo Board">
          <span>🛹</span>
          <span id="hud-board-lbl" class="board-btn-label">${hud && hud.boardCharge >= 100 ? 'TAP' : `${hud?.boardCharge ?? 0}%`}</span>
        </button>
      </div>
    `;
    this.root.appendChild(el);

    this.hudProgressFill = el.querySelector('#hud-fill');
    this.hudProgressPct = el.querySelector('#hud-pct');
    this.hudCoins = el.querySelector('#hud-coins');
    this.hudParcels = el.querySelector('#hud-parcels');
    this.hudParcelsChip = el.querySelector('#hud-parcels-chip');
    this.hudTime = el.querySelector('#hud-time');
    this.hudMult = el.querySelector('#hud-mult');
    this.hudAlert = el.querySelector('#hud-alert');
    this.hudPowerups = el.querySelector('#hud-powerups');
    this.hudBoardBtn = el.querySelector('#hud-board');
    this.hudBoardLabel = el.querySelector('#hud-board-lbl');
    this.hudSpeedLines = el.querySelector('#speed-lines');

    el.querySelector('#hud-pause')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onTogglePause();
    });
    el.querySelector('#hud-board')?.addEventListener('click', () => {
      this.actions.onActivateBoard();
    });
    if (this.lastHud) {
      this.updateHud(this.lastHud);
    }
  }

  private renderPauseModal(): void {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title">Paused</h2>
        <p class="modal-sub">Level ${this.lastHud?.levelId ?? 1} · ${this.lastHud?.levelName ?? ''}</p>
        <div class="modal-actions">
          <button id="p-resume" class="btn btn-primary" style="padding:14px">▶ RESUME</button>
          <button id="p-retry" class="btn btn-secondary" style="padding:13px">↻ RESTART</button>
          <button id="p-map" class="btn btn-ghost" style="padding:12px">🗺 100 LEVELS</button>
          <button id="p-home" class="btn btn-ghost" style="padding:12px">🏠 HOME</button>
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);

    backdrop.querySelector('#p-resume')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onTogglePause();
    });
    backdrop.querySelector('#p-retry')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onRetry();
    });
    backdrop.querySelector('#p-map')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onOpenMap();
    });
    backdrop.querySelector('#p-home')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onBackTitle();
    });
  }

  private renderVictoryModal(): void {
    const hud = this.lastHud!;
    const isFinal = hud.levelId >= 100;
    const starsHtml = [1, 2, 3]
      .map((i) => `<span class="${i <= hud.starsEarned ? '' : 'star-dim'}">★</span>`)
      .join('');

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title" style="color:#fde047">${isFinal ? 'Champion!' : 'Delivered!'}</h2>
        <p class="modal-sub">Level ${hud.levelId} · ${hud.levelName}${hud.newBest ? ' · NEW BEST!' : ''}</p>
        <div class="stars-showcase">${starsHtml}</div>
        <div class="summary-grid">
          <div class="summary-box">
            <div class="summary-val">📦 ${hud.parcels}/${hud.targetParcels}</div>
            <div class="summary-lbl">Parcels</div>
          </div>
          <div class="summary-box">
            <div class="summary-val">⏱ ${Math.floor(hud.elapsedSec)}s</div>
            <div class="summary-lbl">Par ${hud.parTimeSec}s</div>
          </div>
          <div class="summary-box">
            <div class="summary-val" style="color:#fde047">+${hud.rewardCoins}</div>
            <div class="summary-lbl">Coins</div>
          </div>
        </div>
        <div class="modal-actions">
          ${isFinal ? '' : `<button id="v-next" class="btn btn-primary" style="padding:15px;font-size:17px">▶ LEVEL ${hud.levelId + 1}</button>`}
          <button id="v-retry" class="btn btn-secondary" style="padding:12px">↻ REPLAY</button>
          <button id="v-map" class="btn btn-ghost" style="padding:12px">🗺 100 LEVELS</button>
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);

    backdrop.querySelector('#v-next')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onNextLevel();
    });
    backdrop.querySelector('#v-retry')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onRetry();
    });
    backdrop.querySelector('#v-map')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onOpenMap();
    });
  }

  private renderGameOverModal(): void {
    const hud = this.lastHud!;
    const pct = Math.round(hud.progress * 100);
    const missingParcels = hud.failReason === 'parcels';
    const title = missingParcels ? 'Missing Parcels!' : hud.failReason === 'caught' ? 'Busted!' : 'Wipeout!';
    const titleColor = missingParcels ? '#fb923c' : '#fb7185';
    const sub = missingParcels
      ? `Level ${hud.levelId} · Collect all ${hud.targetParcels} packages to advance`
      : `Level ${hud.levelId} · ${pct}% delivered`;
    const barPct = missingParcels
      ? Math.min(100, Math.round((hud.parcels / Math.max(1, hud.targetParcels)) * 100))
      : pct;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title" style="color:${titleColor}">${title}</h2>
        <p class="modal-sub">${sub}</p>
        <div class="progress-track" style="height:10px">
          <div class="progress-fill" style="width:${barPct}%"></div>
        </div>
        <div class="summary-grid">
          <div class="summary-box">
            <div class="summary-val"><span class="coin-dot sm"></span> ${hud.coins}</div>
            <div class="summary-lbl">Kept</div>
          </div>
          <div class="summary-box">
            <div class="summary-val">📦 ${hud.parcels}/${hud.targetParcels}</div>
            <div class="summary-lbl">Parcels</div>
          </div>
          <div class="summary-box">
            <div class="summary-val">${hud.score}</div>
            <div class="summary-lbl">Score</div>
          </div>
        </div>
        <div class="modal-actions">
          <button id="g-retry" class="btn btn-primary" style="padding:15px;font-size:17px">↻ TRY AGAIN</button>
          <button id="g-map" class="btn btn-secondary" style="padding:12px">🗺 100 LEVELS</button>
          <button id="g-home" class="btn btn-ghost" style="padding:12px">🏠 HOME</button>
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);

    backdrop.querySelector('#g-retry')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onRetry();
    });
    backdrop.querySelector('#g-map')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onOpenMap();
    });
    backdrop.querySelector('#g-home')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.actions.onBackTitle();
    });
  }

  private renderSettingsModal(): void {
    const st = this.store.state.settings;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal-card">
        <h2 class="modal-title" style="font-size:23px">Settings</h2>
        <div class="setting-row">
          <span>Sound Effects</span>
          <button class="toggle ${st.sfx ? 'on' : ''}" data-key="sfx" aria-label="Toggle SFX"></button>
        </div>
        <div class="setting-row">
          <span>Music Beat</span>
          <button class="toggle ${st.music ? 'on' : ''}" data-key="music" aria-label="Toggle Music"></button>
        </div>
        <div class="setting-row">
          <span>Haptic Vibration</span>
          <button class="toggle ${st.haptics ? 'on' : ''}" data-key="haptics" aria-label="Toggle Haptics"></button>
        </div>
        <div class="setting-row">
          <span>Unlock All 100 Levels</span>
          <button class="toggle ${st.sandboxUnlockAll ? 'on' : ''}" data-key="sandboxUnlockAll" aria-label="Toggle Unlock All"></button>
        </div>
        <div class="setting-row" style="flex-direction:column;align-items:stretch;gap:8px">
          <span>Lighting Scenario</span>
          <div class="tod-seg">
            ${(['auto', 'day', 'sunset', 'night'] as TimeOfDayMode[])
              .map((m) => {
                const label = m === 'auto' ? 'Auto' : m === 'day' ? '☀️ Day' : m === 'sunset' ? '🌅 Sunset' : '🌙 Night';
                return `<button class="tod-seg-btn ${st.timeOfDayMode === m ? 'active' : ''}" data-tod="${m}">${label}</button>`;
              })
              .join('')}
          </div>
        </div>
        <div class="modal-actions">
          <button id="s-reset" class="btn btn-ghost" style="padding:11px;color:#fda4af">Reset Progress</button>
          <button id="s-close" class="btn btn-primary" style="padding:13px">Done</button>
        </div>
      </div>
    `;
    this.root.appendChild(backdrop);

    backdrop.querySelectorAll<HTMLButtonElement>('.toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key as 'sfx' | 'music' | 'haptics' | 'sandboxUnlockAll';
        this.store.updateSettings({ [key]: !this.store.state.settings[key] });
        this.actions.onSettingsChanged();
        this.actions.onClickSound();
        this.render();
      });
    });

    backdrop.querySelectorAll<HTMLButtonElement>('[data-tod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.tod as TimeOfDayMode;
        this.actions.onClickSound();
        this.actions.onChangeTimeOfDay(mode);
        this.render();
      });
    });

    backdrop.querySelector('#s-reset')?.addEventListener('click', () => {
      this.store.resetProgress();
      this.actions.onResetProgress();
      this.showPopup('PROGRESS RESET', '#fb7185');
    });
    backdrop.querySelector('#s-close')?.addEventListener('click', () => {
      this.actions.onClickSound();
      this.settingsOpen = false;
      this.render();
    });
  }
}
