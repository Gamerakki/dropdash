import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { StatusBar } from '@capacitor/status-bar';
import { AssetLibrary } from './game/assets';
import { AudioEngine } from './game/audio';
import { GameEngine } from './game/engine';
import { SaveStore } from './game/store';
import './style.css';
import { UIManager } from './ui/uiManager';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLElement;

const store = new SaveStore();
const audio = new AudioEngine();
audio.setSettings(store.state.settings.sfx, store.state.settings.music);

function triggerHaptic(type: 'light' | 'medium' | 'heavy' | 'success'): void {
  if (!store.state.settings.haptics) return;
  if (!Capacitor.isNativePlatform()) {
    if (navigator.vibrate) {
      navigator.vibrate(type === 'heavy' ? 40 : type === 'medium' ? 20 : 10);
    }
    return;
  }
  if (type === 'success') {
    void Haptics.notification({ type: NotificationType.Success });
  } else {
    const style =
      type === 'heavy'
        ? ImpactStyle.Heavy
        : type === 'medium'
          ? ImpactStyle.Medium
          : ImpactStyle.Light;
    void Haptics.impact({ style });
  }
}

let ui: UIManager;
let engine: GameEngine;

ui = new UIManager(uiRoot, store, {
  onPlayLevel: (levelId) => engine.startLevel(levelId),
  onOpenMap: () => engine.setPhase('map'),
  onOpenCities: () => engine.setPhase('cities'),
  onOpenShop: () => engine.setPhase('shop'),
  onBackTitle: () => engine.setPhase('title'),
  onTogglePause: () => engine.togglePause(),
  onRetry: () => engine.retryLevel(),
  onNextLevel: () => engine.nextLevel(),
  onActivateBoard: () => engine.activateHoverboardManual(),
  onEquipSkin: (skinId) => engine.setSkin(skinId),
  onEquipCharacter: (charId) => engine.setCharacter(charId),
  onEquipCity: (cityId) => engine.setCity(cityId),
  onPreviewCity: (cityId) => engine.previewCity(cityId),
  onPreviewWorld: (worldId) => engine.previewWorld(worldId),
  onChangeTimeOfDay: (mode) => engine.setTimeOfDayMode(mode),
  onSettingsChanged: () => {
    audio.setSettings(store.state.settings.sfx, store.state.settings.music);
  },
  onResetProgress: () => {
    engine.setCharacter(store.state.equippedCharacter);
    engine.setSkin(store.state.equippedSkin);
    engine.setCity(store.state.equippedCity);
    audio.setSettings(store.state.settings.sfx, store.state.settings.music);
    engine.setPhase('title');
  },
  onClickSound: () => {
    audio.unlock();
    audio.click();
  },
});

engine = new GameEngine(canvas, store, audio, {
  onHudUpdate: (hud) => ui.updateHud(hud),
  onPhaseChange: (phase, hud) => ui.setPhase(phase, hud),
  onHaptic: triggerHaptic,
  onPopup: (text, color) => ui.showPopup(text, color),
});

// Native Android polish: fullscreen immersive status bar + hardware back + pause on background
if (Capacitor.isNativePlatform()) {
  void StatusBar.hide().catch(() => {});
  void App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) {
      engine.pauseIfPlaying();
      audio.suspend();
    }
  });
  void App.addListener('backButton', () => {
    if (!ui.handleBackButton()) {
      void App.minimizeApp().catch(() => {});
    }
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    engine.pauseIfPlaying();
    audio.suspend();
  }
});

// Sleek loading overlay while bundled offline CC0 3D models load (~0.5s local)
const loaderEl = document.createElement('div');
loaderEl.className = 'loading-overlay';
loaderEl.innerHTML = `
  <div class="loading-card">
    <h1 class="brand-logo" style="font-size:48px;margin-bottom:8px">DropDash</h1>
    <div class="loading-bar"><div id="load-fill" class="loading-bar-fill"></div></div>
    <p id="load-pct" class="loading-label">Loading 3D City… 0%</p>
  </div>
`;
document.body.appendChild(loaderEl);

const assets = new AssetLibrary();
const loadFill = loaderEl.querySelector('#load-fill') as HTMLElement;
const loadPct = loaderEl.querySelector('#load-pct') as HTMLElement;
void assets
  .loadAll((p) => {
    const pct = Math.round(p * 100);
    loadFill.style.width = `${pct}%`;
    loadPct.textContent = `Loading 3D City… ${pct}%`;
  })
  .then(() => {
    engine.attachAssets(assets);
    loaderEl.classList.add('done');
    window.setTimeout(() => loaderEl.remove(), 350);
  });

// Expose harmless handle for debugging/QA inspection in browser
(window as unknown as { __dropdash?: unknown }).__dropdash = {
  startLevel: (n: number) => engine.startLevel(n),
  openMap: () => engine.setPhase('map'),
  openShop: () => engine.setPhase('shop'),
  setTimeOfDay: (mode: 'auto' | 'day' | 'sunset' | 'night') => engine.setTimeOfDayMode(mode),
};
