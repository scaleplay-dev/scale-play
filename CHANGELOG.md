# Scale Play — Changelog

## v0.4.0 (2026-12-20)
- **Local Profiles & Password Protection:** Create optional local profiles with a username and optional salted-scrypt password. Each profile keeps separate worlds, stories, templates, character cards, content settings, and generated images. The first profile inherits existing local data.
- **Inactivity Timeout & Autosave Indicator:** Optional automatic sign-out after inactivity (keeping saved progress intact), plus a live sidebar autosave timestamp.
- **Feedback & Bug Report (Zero-Backend):** Sidebar buttons and modal to email suggestions to `scaleplay@agentmail.to`, open a pre-filled GitHub Issue with optional non-sensitive system info, or copy to clipboard.
- **Plot Pace Slider & OOC Plot Direction:** 1–5 Plot Pace slider right next to Send (`Linger` → `Big beat`), optional Out-of-Character Plot Direction input, and inline `[bracketed]` OOC note parsing so you can steer pacing without breaking scene immersion.
- **1st-Person / 3rd-Person Image POV Toggle:** Quick toggle beside the composer to switch scene illustrations between true first-person tiny POV and third-person framing.
- **Natural Scene Endings:** Per-turn story instructions now prevent immersion-breaking `"now, do you want to do A or B?"` menu prompts so turns read like a natural story.
- **Floating `?` Quick Guide:** Context-aware `?` help button on every screen with click-to-expand explanations for toggles, sliders, and settings.
- **Light Theme Overhaul (`Paper` → `Light`) & Custom Background Image:** Renamed `Paper` to `Light` with full high-contrast styling across every button, input, pill, card, modal, and story bubble, plus a **Custom image** upload (up to 8 MB, stored locally) with frosted translucent panels and a one-click **Clear** button.
- **Local API Keys Manager (Content Settings):** Add or remove provider API keys in a masked password box with permission checkboxes (`Story text generation`, `Image generation`, `Voice / TTS narration`), saved only into a local owner-readable file (`data/api-keys.json`) on your own computer.
- **Export Custom Worlds:** Documented template export/import (`.scaleplay-template.json`) for sharing custom worlds with zero API keys or private saves.

## v0.3.0 (2026-12-19)
- **Persistent User Data Across Upgrades:** Stories, character cards, custom templates, generated scene artwork, and your API key vault now live in a standard per-user app data folder outside the unzipped app (`%APPDATA%\ScalePlay` on Windows, `~/Library/Application Support/ScalePlay` on macOS, `~/.local/share/scale-play` on Linux). Downloading and unzipping any future version automatically preserves everything.
- **One-Click Upgrade Import (v0.1 / v0.2 → v0.3+):** Added a **Saves, Settings & Upgrading Versions** card in the Launcher (`POST /api/storage/import`) to non-destructively copy saves, templates, artwork, and keys from any older Scale Play folder in one click.
- **Automatic Legacy Migration & Portable Mode:** If legacy `config/`, `data/`, or `assets/` folders exist inside the app directory, Scale Play migrates them automatically without overwriting newer files. Power users can still opt into portable mode via an empty `portable.flag` file or the `SCALEPLAY_DATA_DIR` environment variable.
- **Content Settings:** New **Content Settings** page in the sidebar. Content category toggles start on; turning one off hides its template options and excludes that content from stories and images. Optional theme modes for massively oversized body parts, furry characters, and dungeon-style isekai adventure start off and reveal their template options when enabled. A custom negative prompt lets users list anything else to exclude. Settings are saved in the persistent user data folder. A **Menu Customization** submenu lets users set each template option to Default, Always show, or Always hide.

## v0.2.0 (2026-12-19)
- Added an inspiration credit and direct link to `https://gtsplay.app` on the app home page.
- Added **[FREE_AND_LOCAL_SETUP_GUIDE.md](./FREE_AND_LOCAL_SETUP_GUIDE.md)** and a one-click **Engine & Keys** sidebar link so users can run 100% free locally or on free tiers and switch engines on the fly mid-story.
- **Local & Free-Tier Story Engines:** New **Story Engine** choice in the Launcher — *Google Gemini* or *Local / OpenAI-Compatible*. Works with free local apps (Ollama, LM Studio, koboldcpp) and free-tier cloud APIs (OpenRouter free models, Groq) through the standard OpenAI `/chat/completions` API. No Gemini key required for local engines.
- **One-Click Presets:** Ollama (`http://127.0.0.1:11434/v1`), LM Studio (`http://127.0.0.1:1234/v1`), koboldcpp (`http://127.0.0.1:5001/v1`), OpenRouter (`https://openrouter.ai/api/v1`), and Groq (`https://api.groq.com/openai/v1`) fill in the Base URL and a sensible model name.
- **Test Connection & List Models:** 🔍 Test Connection & List Models checks your endpoint (`/models`) and shows clickable model chips so you can pick a model without typing it.
- **Plain-Prose Fallback:** Smaller local models that answer with plain prose instead of JSON still play normally — the reply is cleaned up and shown as the story text.
- **Image Engine Selector:** Choose *Google Gemini*, *Local Stable Diffusion WebUI / Forge* (`http://127.0.0.1:7860`, start it with `--api`), or *Off (Text-Only)*. Local SD images are saved to `assets/pov/`.
- **Launcher Status:** The Status card now shows the active Story Engine (with model and Base URL) and Image Engine.
- **Vault Support:** Provider settings are saved in the same plain `config/keys.json` or password-locked `config/keys.enc` vault as before. API keys for hosted providers stay optional and are never shown in the UI or API responses.
- **Privacy Cleanup:** Removed leftover personal player-name references from built-in prompts and opening text so the shareable build is fully generic.
- **Docs:** 18+ users & 18+ characters disclaimer and bug report link (see `BUG_REPORT_TEMPLATE.md`).
- Still zero npm dependencies (Node.js 18+ built-in `fetch`).

## v0.1.0 (2026-12-19)
- **World & Scenario Template Builder:** Full custom world editor with Plot-vs-Romance balance, social/economic class, global Unpredictability (temperature) slider, Scale & Population rules, Race prevalence editor, Default Cast cards with role templates & spontaneous NPC spawning, Situation & Footwear toggles, and Image Prompt / Sensory defaults (`artPrefs` + `sensory`).
- **Pre-Built Starter Templates:** Includes *The Summoned Tiny (Guild Fantasy)* with Neri Ash, *Royal Court Giantess*, *Modern Shrunken Slice-of-Life*, and *Blank Custom World*, plus clean `.scaleplay-template.json` Export & Import.
- **Local Launcher & Installer Wizard:** One-click launchers for Windows (`Start Scale Play.bat`), macOS (`Start Scale Play.command`), and Linux (`start-scale-play.sh`) with automatic Node 18+ check and browser-based setup wizard.
- **API Key Security & Password-Locked Vault:** Supports standard local storage (`config/keys.json`) or AES-256-GCM + scrypt password-locked vault (`config/keys.enc`) decrypted into memory only, plus built-in minimum-permissions, quota-limiter, and security manual.
## [0.5.0] - 2026-12-26

### Added
- **Twemoji renderer & modern Emoji Keyboard (`emoji-kit.js`):** Categorized emoji picker with instant keyword search, saved Recently Used strip, and crisp vector Twemoji rendering across Windows and mobile (with automatic offline fallback).
- **WebGL 360° Equirectangular Panorama Viewer (`vn-pano.js`):** Zero-CDN interactive spherical panorama renderer (default 68° FOV, smooth drag/WASD/scroll-zoom controls, and Canvas 2D fallback).
- **Editable Avoid Words in Content Settings:** Customize comma-separated words/phrases to keep out of story prose directly from Content Settings.

### Improved
- **ETag / `304 Not Modified` + automatic WebP negotiation:** Static images and assets now validate with `ETag` (`304`) and automatically serve `.webp` siblings when the browser sends `Accept: image/webp` (with `Vary: Accept`), cutting image bandwidth by up to ~89%.

