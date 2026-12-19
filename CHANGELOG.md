# Scale Play — Changelog

## v0.1.0 (2026-12-19)
- **World & Scenario Template Builder:** Full custom world editor with Plot-vs-Romance balance, social/economic class, global Unpredictability (temperature) slider, Scale & Population rules, Race prevalence editor, Default Cast cards with role templates & spontaneous NPC spawning, Situation & Footwear toggles, and Image Prompt / Sensory defaults (`artPrefs` + `sensory`).
- **Pre-Built Starter Templates:** Includes *The Summoned Tiny (Guild Fantasy)* with Neri Ash, *Royal Court Giantess*, *Modern Shrunken Slice-of-Life*, and *Blank Custom World*, plus clean `.scaleplay-template.json` Export & Import.
- **Local Launcher & Installer Wizard:** One-click launchers for Windows (`Start Scale Play.bat`), macOS (`Start Scale Play.command`), and Linux (`start-scale-play.sh`) with automatic Node 18+ check and browser-based setup wizard.
- **API Key Security & Password-Locked Vault:** Supports standard local storage (`config/keys.json`) or AES-256-GCM + scrypt password-locked vault (`config/keys.enc`) decrypted into memory only, plus built-in minimum-permissions, quota-limiter, and security manual.
