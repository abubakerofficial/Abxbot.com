# AB Bot Engineering Standards

All updates, fixes, and features in this project follow strict senior-engineering discipline:

1. **Non-Destructive Evolution**: Never remove, rename, or break existing working features, strategies, API routes, feeds, themes, Forex/Quotex OTC toggles, SL/TP calculations, or voice alerts unless explicitly requested.
2. **Smoothness & Zero Lag**: Keep indicator, consensus, and chart math lightweight (`< 1ms` per frame), pure, and deterministic. Never block rendering or create stale React closures inside polling intervals (always mirror live state in refs inside long-lived pollers).
3. **Market Isolation**: Keep **Quotex OTC** mode completely independent from real-market news pauses and Forex-only risk gates. Never interrupt an already-running `LOCKED` trade during sync or auto-update reloads.
4. **Honesty & Safety**: Clearly distinguish algorithmic/analytical intelligence from human operators or guaranteed profit claims. Keep risk vetoes active for high-impact news, abnormal spike candles, severe MTF conflicts, and extreme Premium/Discount traps.
5. **Global Auto-Update Discipline**: Whenever releasing an update for license-key holders, bump the app version consistently across `server.ts`, `src/App.tsx`, `src/components/TopBotBar.tsx`, and `src/components/LicenseGate.tsx` so `/api/version` and `/version.json` safely notify and auto-refresh every active client right after any open trade completes.
6. **Verification Gate**: Before shipping any change, run targeted `node:test` unit tests, `compile_applet` (production build), and `lint_applet` (`tsc --noEmit`) with zero errors.
