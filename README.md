# Scale Play — Local Edition

> **⚠️ 18+ Only Disclaimer:** This software and any stories, scenarios, or artwork created with it are **strictly for users aged 18 and older**. All characters depicted in stories, templates, or generated content must be **18+ adults only**. By downloading or using this project, you confirm that you are at least 18 years old and agree to follow this rule and your AI provider's Terms of Service.

Interactive visual-novel story engine with a **World & Scenario Template Builder**, **Character Cards**, **Scene Art Generation**, and optional **Click-to-Speak Voices** — running 100% locally on your own computer with zero npm dependencies.

## ⬇️ Download Latest Release

👉 **[Download Scale Play (Latest Release)](https://github.com/scaleplay-dev/scale-play/releases/latest)**

No GitHub account required. Download `scale-play-local-v0.3.0.zip`, unzip it, and run the launcher for your OS:

1. **Install Node.js 18+ (LTS)** if you don't already have it: https://nodejs.org/
2. **Double-click the launcher inside the unzipped folder:**
   - **Windows:** `Start Scale Play.bat`
   - **macOS:** `Start Scale Play.command` *(first time: right-click → Open if macOS asks)*
   - **Linux:** `./start-scale-play.sh` (or `node launcher.js`)

Your browser will automatically open the **Local Launcher & API Key Vault** (`http://127.0.0.1:3460/launcher`), where you can run **100% free & local** (Ollama, LM Studio, koboldcpp — zero API keys), use **free-tier cloud models** (Groq, OpenRouter `:free`), or plug in **Google Gemini** (+ optional ElevenLabs voices) and switch modes on the fly via **Engine & Keys** in the sidebar. Keys can also be locked behind a personal password (`AES-256-GCM` + `scrypt`).

👉 **New to local/free setups?** Read **[FREE_AND_LOCAL_SETUP_GUIDE.md](./FREE_AND_LOCAL_SETUP_GUIDE.md)** for a quick step-by-step walkthrough.

## 📬 Release Updates, Feature Ideas & Bug Reports

Want to hear when new builds drop, suggest features, or report a bug?

- **Community Email:** `scaleplay@agentmail.to`
- **Opt in to new-build announcements:** Email `scaleplay@agentmail.to` with the subject **`SUBSCRIBE`** (planned weekly cadence by default, never more than 1 email per day; send **`UNSUBSCRIBE`** anytime to opt out).
- **Report a Bug:** Use the **[Bug Report Form](./BUG_REPORT_TEMPLATE.md)** or click **[Open Pre-filled Bug Report Email](mailto:scaleplay@agentmail.to?subject=BUG%20REPORT%3A%20&body=Scale%20Play%20Version%3A%20v0.1.0%0AOperating%20System%3A%20%0ANode.js%20Version%3A%20%0ABrowser%3A%20%0ASeverity%3A%20%0A%0AWhat%20happened%3A%0A%0ASteps%20to%20reproduce%3A%0A1.%20%0A2.%20%0A3.%20%0A%0AExpected%20behavior%3A%0A%0AActual%20behavior%20%2F%20error%20message%20%28never%20include%20API%20keys%29%3A%0A)** so our bot crew has everything needed to reproduce and investigate it quickly.
- **Feature requests or world ideas:** Email `scaleplay@agentmail.to` anytime—incoming feedback is triaged and summarized for the dev crew!
- **GitHub Watch (optional):** If you have a GitHub account, you can also click **Watch → Custom → Releases** at the top of this page for automatic release alerts.

## 🔐 Privacy & API Key Safety

- Runs strictly on `127.0.0.1` (your own machine only).
- Keys stay local in `./config/keys.json` (plain) or `./config/keys.enc` (password-locked vault, decrypted into RAM only).
- Exporting a Story Template (`.scaleplay-template.json`) never includes your API keys or private saves.
- See **[API_KEY_SECURITY_GUIDE.md](./API_KEY_SECURITY_GUIDE.md)** for minimum key permissions, spending/quota limiters, and the step-by-step password-locking manual.

## 📜 Version History

See **[CHANGELOG.md](./CHANGELOG.md)** and the **[Releases Archive](https://github.com/scaleplay-dev/scale-play/releases)** for current and previous builds.

## v0.3.0: Upgrades and Content Settings

- **Your saves and settings carry over between versions.** Stories, character cards, custom templates, generated artwork, and API key settings are stored in a persistent user data folder. If you are upgrading from v0.1.0 or v0.2.0, use **Saves, Settings & Upgrading Versions** in the Launcher to import your older folder.
- **Content Settings** is in the app sidebar. Content category toggles start on. Turning one off hides its template options and keeps that content out of stories and images.
- **Optional theme modes** for massively oversized body parts, furry characters, and dungeon-style isekai adventure start off. Turn one on to show its template options.
- **Menu Customization** lets you set each template option to Default, Always show, or Always hide.
- **Custom Negative Prompt** lets you list anything else to exclude from stories and images.

