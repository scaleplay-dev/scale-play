# Scale Play — Local Edition (v0.4.0)

> **⚠️ 18+ Only Disclaimer:** This software and any stories, scenarios, or artwork created with it are **strictly for users aged 18 and older**. All characters depicted in stories, templates, or generated content must be **18+ adults only**. By downloading or using this project, you confirm that you are at least 18 years old and agree to follow this rule and your AI provider's Terms of Service.

Interactive visual-novel story engine with a **World & Scenario Template Builder**, **Character Cards**, **Scene Art Generation**, and optional **Click-to-Speak Voices** — running 100% locally on your own computer with zero npm dependencies.

**New in v0.2.0:** run the story on **free local models** (Ollama, LM Studio, koboldcpp) or **free-tier OpenAI-compatible cloud APIs** (OpenRouter, Groq), and optionally draw scene art with a **local Stable Diffusion WebUI / Forge**. See [CHANGELOG.md](./CHANGELOG.md).

## Quick Start (2 Steps)

1. **Install Node.js 18+ (LTS)** if you don't already have it: https://nodejs.org/
2. **Double-click the launcher for your OS:**
   - **Windows:** `Start Scale Play.bat`
   - **macOS:** `Start Scale Play.command` *(first time: right-click → Open if macOS asks)*
   - **Linux:** `./start-scale-play.sh` (or `node launcher.js`)

Your browser will open automatically to the **Local Launcher & API Key Vault** (`http://127.0.0.1:3460/launcher`), where you pick your engines, enter any keys, optionally lock them behind a personal password, and jump right into Scale Play.

## Free, Local & Paid API Setup (Switch Anytime)

Read **[FREE_AND_LOCAL_SETUP_GUIDE.md](./FREE_AND_LOCAL_SETUP_GUIDE.md)** for a plain-English walkthrough of:
- **Totally Free & Local mode** (Ollama / LM Studio / koboldcpp, zero accounts, zero API keys)
- **Free-Tier Cloud mode** (Groq & OpenRouter `:free` models, no GPU needed)
- **Optional Paid APIs** (Gemini story + art, ElevenLabs voices)
- **Switching modes on the fly** mid-story via **Engine & Keys** in the sidebar without restarting or losing saves

## Choosing a Story Engine

| Story Engine | Base URL | API Key | Cost |
|---|---|---|---|
| Google Gemini | *(built in)* | Gemini API key | Free tier available |
| Ollama (local) | `http://127.0.0.1:11434/v1` | none | Free |
| LM Studio (local) | `http://127.0.0.1:1234/v1` | none | Free |
| koboldcpp (local) | `http://127.0.0.1:5001/v1` | none | Free |
| OpenRouter | `https://openrouter.ai/api/v1` | OpenRouter key | Free models available (`:free`) |
| Groq | `https://api.groq.com/openai/v1` | Groq key | Free tier available |

1. Start your local model app first (e.g. `ollama serve`, or LM Studio's Local Server).
2. In the Launcher, choose **Local / OpenAI-Compatible**, click a preset, then **🔍 Test Connection & List Models** and click a model.
3. Pick an **Image Engine**: *Google Gemini*, *Local Stable Diffusion WebUI / Forge* (start it with `--api`), or *Off (Text-Only)*.
4. Save (Password-Locked Vault recommended) and click **Open Scale Play**.

Smaller local models sometimes reply in plain prose instead of the requested JSON format; Scale Play handles that automatically.

## Where Your Files Live (Preserved Across Updates!)

Starting in **v0.3.0**, all of your personal data is saved in a persistent per-user folder **outside** the unzipped app folder, so installing a new version automatically keeps every story, character card, custom template, generated image, and API key setting:

- **Windows:** `%APPDATA%\ScalePlay\`
- **macOS:** `~/Library/Application Support/ScalePlay/`
- **Linux:** `~/.local/share/scale-play/`

Inside that folder:
- **API Keys & Provider Settings:** `config/keys.json` (standard) or `config/keys.enc` (password-locked AES-256-GCM vault). Never served over HTTP.
- **Saves, Character Cards & Custom Templates:** `data/` (100% local to your computer).
- **Generated Scene Art & Audio:** `assets/pov/` and `assets/audio/`.

**Upgrading from v0.1.0 or v0.2.0?** Open the Launcher (`http://127.0.0.1:3460/launcher`), scroll to **Saves, Settings & Upgrading Versions**, paste your old folder path, and click **Import Saves, Templates & Settings**. *(Prefer portable USB-stick mode? Drop an empty `portable.flag` file inside the unzipped app folder or set `SCALEPLAY_DATA_DIR`.)*
- **Sharing Worlds:** Use **Templates & Builder → Export JSON** inside the app to share `.scaleplay-template.json` files. Exported templates contain zero API keys and zero private saves.

## Security & API Key Guide

See **[API_KEY_SECURITY_GUIDE.md](./API_KEY_SECURITY_GUIDE.md)** (also built right into the Launcher page) for minimum key permissions, spending limiters, auto-revocation advice, and a step-by-step password-locking manual.

## Bug Reports

Found a problem? Use **[BUG_REPORT_TEMPLATE.md](./BUG_REPORT_TEMPLATE.md)** and email it to **`scaleplay@agentmail.to`** with the subject `BUG REPORT: <short summary>`. Never include API keys or your vault password.

## Profiles, Inactivity Timeout & Autosave

- Click **Profiles** in the sidebar to create a profile with a username and an optional password. Each profile keeps its own worlds, stories, templates, and settings.
- In **Profile settings**, choose how many minutes of inactivity should sign the profile out. Use 0 to stay signed in.
- Story progress saves automatically, and the sidebar shows when it was last saved.
- To share a custom world, use **Export** on its template card. Someone else can load it with **Import JSON**.

