# Scale Play — API Key Security & Password-Lock Manual

Scale Play runs strictly on your own machine (`127.0.0.1`). Your API keys are never sent to any third-party server—only directly from your computer to Google Gemini (and optionally ElevenLabs for TTS).

## 1. Where Your API Keys Are Stored

- **Password-Locked Mode (Recommended):** `./config/keys.enc`
  - Encrypted with **AES-256-GCM** using a key derived from your personal password via **scrypt** (`N=16384, r=8, p=1`) + a random 16-byte salt.
  - When you unlock Scale Play at launch, keys are decrypted **into RAM only** and never written back to disk in plaintext.
- **Standard Local Mode:** `./config/keys.json`
  - Stored locally with owner-only permissions (`chmod 600` on macOS/Linux).
- Both files are blocked from Scale Play's web server and excluded by `.gitignore`.

## 2. Recommended Minimum Permissions & Limiters

### Google Gemini API Key (Required)
- **Use a dedicated key** solely for Scale Play so you can revoke it instantly without affecting other projects.
- **Minimum permissions:** Restrict the key in Google Cloud / AI Studio to **Generative Language API (Gemini API)** only. Never attach Cloud Admin, Billing, Storage, or IAM roles.
- **Auto-shutoff on leak:** Google automatically scans public repositories and paste sites and revokes leaked Gemini keys. Never paste your key into Discord, screenshots, or GitHub.
- **Limiters:** Set a **monthly budget alert** and **daily quota cap** in Google Cloud Console (or stay within Google AI Studio's free tier limits where available).

### ElevenLabs API Key (Optional — TTS Only)
- **Minimum permissions:** Create a scoped API key with **only `Text-to-Speech: Access`** enabled. Leave Voices write, Billing, History delete, and Admin permissions turned **OFF**.
- **Limiter:** Set a hard **monthly character limit** directly on that scoped key in your ElevenLabs dashboard.

## 3. Step-by-Step: How to Password-Lock Your Key File

1. Open the Launcher at `http://127.0.0.1:3460/launcher`.
2. Enter your Gemini API key (and optional ElevenLabs key).
3. Select **Password-Locked Vault (Recommended)** and choose a personal password (6+ characters).
4. Click **Save Keys & Continue**. Scale Play writes `./config/keys.enc` and deletes any plaintext `./config/keys.json`.
5. **Already using plain mode?** Click **Upgrade to Password-Locked Vault** in the Status card to encrypt `keys.json` into `keys.enc` in one click.
6. **Locking when done:** Click **Lock Keys** in the Launcher or close the launcher terminal window to wipe decrypted keys from memory.

### Extra OS-Level File Lock (Optional)
- **Windows:** Right-click `config\keys.enc` → **Properties** → **Security** → **Advanced** → **Disable inheritance** → keep only your own Windows account with Full Control.
- **macOS / Linux:** Scale Play sets `chmod 600` automatically so other local user accounts cannot read the file.

## 4. What to Do If You Suspect a Leak

1. Immediately delete/revoke the key in Google AI Studio / Google Cloud Console (or ElevenLabs).
2. Generate a new restricted key with the minimum permissions and quota cap above.
3. Open `http://127.0.0.1:3460/launcher` and save the new key.
