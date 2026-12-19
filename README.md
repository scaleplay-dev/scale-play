# Scale Play — Local Edition

> **⚠️ 18+ Only Disclaimer:** This software and any stories, scenarios, or artwork created with it are **strictly for users aged 18 and older**. All characters depicted in stories, templates, or generated content must be **18+ adults only**. By downloading or using this project, you confirm that you are at least 18 years old and agree to follow this rule and your AI provider's Terms of Service.

Interactive visual-novel story engine with a **World & Scenario Template Builder**, **Character Cards**, **Scene Art Generation**, and optional **Click-to-Speak Voices** — running 100% locally on your own computer with zero npm dependencies.

## ⬇️ Download Latest Release

👉 **[Download Scale Play (Latest Release)](https://github.com/scaleplay-dev/scale-play/releases/latest)**

No GitHub account required. Download `scale-play-local-v0.1.0.zip`, unzip it, and run the launcher for your OS:

1. **Install Node.js 18+ (LTS)** if you don't already have it: https://nodejs.org/
2. **Double-click the launcher inside the unzipped folder:**
   - **Windows:** `Start Scale Play.bat`
   - **macOS:** `Start Scale Play.command` *(first time: right-click → Open if macOS asks)*
   - **Linux:** `./start-scale-play.sh` (or `node launcher.js`)

Your browser will automatically open the **Local Launcher & API Key Vault** (`http://127.0.0.1:3460/launcher`), which walks you through adding your personal Gemini API key (and optional ElevenLabs TTS key) and optionally locking them behind a personal password (`AES-256-GCM` + `scrypt`).

## 📬 Release Updates & Feature Requests (Community Inbox)

Want to hear when new builds drop, or send feature ideas and bug reports?

- **Email:** `scaleplay@agentmail.to`
- **Opt in to new-build announcements:** Send an email to `scaleplay@agentmail.to` with the subject **`SUBSCRIBE`** (planned weekly cadence by default, never more than 1 email per day; send **`UNSUBSCRIBE`** anytime to opt out).
- **Feature requests, world ideas, or bug reports:** Email `scaleplay@agentmail.to` anytime—incoming feedback is triaged and summarized for the dev crew!
- **GitHub Watch (optional):** If you have a GitHub account, you can also click **Watch → Custom → Releases** at the top of this page for automatic release alerts.

## 🔐 Privacy & API Key Safety

- Runs strictly on `127.0.0.1` (your own machine only).
- Keys stay local in `./config/keys.json` (plain) or `./config/keys.enc` (password-locked vault, decrypted into RAM only).
- Exporting a Story Template (`.scaleplay-template.json`) never includes your API keys or private saves.
- See **[API_KEY_SECURITY_GUIDE.md](./API_KEY_SECURITY_GUIDE.md)** for minimum key permissions, spending/quota limiters, and the step-by-step password-locking manual.

## 📜 Version History

See **[CHANGELOG.md](./CHANGELOG.md)** and the **[Releases Archive](https://github.com/scaleplay-dev/scale-play/releases)** for current and previous builds.
