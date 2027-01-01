# DropDash

A 100-level offline 3D delivery runner for Android and Web, built with TypeScript, Three.js, Vite, and Capacitor.

## Highlights
- **100 deterministic, validated levels** across 5 worlds (Sunny Suburbs, Downtown Rush, Neon Night Market, Sunset Rooftops, Storm Highway).
- **Zero login, fully offline** — all 3D models, animations, textures, and procedural WebAudio SFX are bundled locally.
- **Dynamic Day / Sunset / Night lighting** with directional `PCFSoftShadowMap` shadows, selective HDR bloom, wet reflections, rain, and lightning.
- **Rigged CC0 human courier & mocap animations** (`Sprint`, `Jump`, `Slide`, `Hit`, `Knockback`, `Dance`, `Hoverboard`, `Jetpack`) plus chasing officer and husky.
- **Parcel delivery rule** — collect all target packages to clear each level and unlock the next.

## Privacy Policy (Google Play Console)
https://gamerakki.github.io/dropdash/privacy-policy.html

## Development
```bash
npm install
npm run dev
npm run typecheck
npm test
npm run build
```

## Android Build
```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```
For signed Google Play releases (`bundleRelease`), provide `android/keystore.properties` (gitignored).

## Asset Credits
3D characters, animations, vehicles, buildings, and props use free CC0 assets from **Quaternius** and **Kenney**.
