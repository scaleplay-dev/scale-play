# Scale Play — Free, Local & Paid API Setup Guide

Scale Play lets you run completely **free** (either 100% offline on your own computer or on free cloud tiers), optionally plug in **paid APIs** for higher quality / built-in artwork / voice lines, and **switch modes on the fly** mid-story without restarting the app or losing your saves.

> **18+ Reminder:** Scale Play is strictly for users aged 18+ and stories featuring 18+ adult characters only.

---

## Which Mode Should I Pick?

| Mode | Cost | Account / API Key? | GPU Needed? | Scene Art |
|---|---|---|---|---|
| **1. Totally Free & Local** (Ollama / LM Studio / koboldcpp) | **$0** | None | Helpful (8 GB+ VRAM recommended) | Optional local Stable Diffusion, or **Off (Text-Only)** |
| **2. Free-Tier Cloud** (OpenRouter Free / Groq Free) | **$0** | Free account + free API key | No (runs on any laptop) | **Off (Text-Only)** or local SD / Gemini |
| **3. Paid / High-Quality Cloud** (Google Gemini + optional ElevenLabs) | Pay-as-you-go (Gemini also has a free tier) | Gemini key (+ optional ElevenLabs) | No | Built-in Gemini image generation |

You can mix and match! For example, you can write story turns with a **free local Ollama model** and only turn on **Gemini** (or **local Stable Diffusion**) when you want to draw a scene.

---

## Mode 1: Totally Free & Local (Zero API Keys, 100% Offline)

The easiest way to run completely free with no accounts is **Ollama**.

### Step 1 — Install Ollama & pull a model
1. Download and install Ollama from **https://ollama.com**.
2. Open a terminal (Command Prompt / PowerShell on Windows, Terminal on macOS/Linux) and download a model:
   ```bash
   ollama pull llama3.1:8b
   ```
   *(Other great options: `qwen2.5:7b` for fast laptops, or `mistral-nemo` / `llama3.1:70b` if you have lots of VRAM.)*
3. Make sure Ollama is running (`ollama serve`, or the Ollama tray app on Windows/macOS).

*(Prefer a visual desktop app instead of the terminal? Install **LM Studio** from https://lmstudio.ai, download any GGUF chat model, and click **Start Server** in the Developer tab — or run **koboldcpp** locally.)*

### Step 2 — Connect it in Scale Play
1. Launch Scale Play (`Start Scale Play.bat`, `Start Scale Play.command`, or `./start-scale-play.sh`).
2. On the **Local Launcher** page (`http://127.0.0.1:3460/launcher`):
   - Under **Story Engine**, select **Local / OpenAI-Compatible**.
   - Click the **Ollama (Local, Free)** preset button *(or **LM Studio** / **koboldcpp**)*.
   - Leave the API Key field **blank**.
   - Click **🔍 Test Connection & List Models**, then click the model chip you downloaded (e.g. `llama3.1:8b`).
3. Under **Image Engine**:
   - Pick **Off (Text-Only)** for a pure text setup with zero extra software, **OR**
   - Pick **Local Stable Diffusion WebUI / Forge**, start Automatic1111/Forge with `--api` (default `http://127.0.0.1:7860`), and click **Test SD Connection**.
4. Click **Save Keys & Settings** and then **Open Scale Play**. That's it — you're playing for $0!

---

## Mode 2: Free-Tier Cloud (No Gaming GPU Needed)

If your computer doesn't have a strong GPU, you can still play for free using hosted free-tier endpoints:

### Option A — Groq (Fast Free Tier)
1. Sign up at **https://console.groq.com** and create a free API key.
2. In Scale Play's Launcher (`/launcher`), pick **Local / OpenAI-Compatible** → click the **Groq (Free Tier)** preset.
3. Paste your Groq API key, click **🔍 Test Connection & List Models**, pick a model (e.g. `llama-3.3-70b-versatile`), set **Image Engine** to **Off (Text-Only)**, and click **Save**.

### Option B — OpenRouter (`:free` Models)
1. Sign up at **https://openrouter.ai** and create an API key.
2. In the Launcher, pick **Local / OpenAI-Compatible** → click the **OpenRouter (Free Tier)** preset.
3. Paste your key, click **🔍 Test Connection & List Models**, choose any `:free` model, and click **Save**.

---

## Mode 3: Paid / High-Quality APIs (Optional)

Want richer long-context prose, built-in scene artwork, or click-to-speak character voices?

1. **Google Gemini** (story + scene images): Get a key from **https://aistudio.google.com/apikey**, select **Google Gemini** for Story Engine (and Image Engine if you want artwork), paste your key, and save.
2. **ElevenLabs** (optional click-to-speak dialogue): Paste an ElevenLabs key in the optional field if you want voiced lines.
3. **Stay safe with spending caps:** Read **[API_KEY_SECURITY_GUIDE.md](./API_KEY_SECURITY_GUIDE.md)** for minimum key permissions, hard monthly budget caps, and how to lock your keys behind a personal password (`keys.enc`).

---

## Switching Modes On the Fly (No Restart Needed!)

You never have to choose just one mode forever, and you never lose your story progress when you switch:

1. From anywhere inside Scale Play, click **Engine & Keys** in the left sidebar (or open `http://127.0.0.1:3460/launcher`).
2. Flip **Story Engine** (e.g. from **Ollama** to **Google Gemini** or **Groq**) and/or **Image Engine** (e.g. from **Off** to **Gemini** or **Local SD**).
3. Click **Save Keys & Settings** — you do **not** need to re-type keys you already saved; leaving a key box blank keeps your existing saved key intact in your vault.
4. Click **Open Scale Play** and keep playing your exact same story thread. The very next turn immediately uses your newly selected engine.

---

## Quick Troubleshooting

- **"Connection failed" on Ollama / LM Studio:** Make sure the local app is actually running first (`ollama serve` or LM Studio's **Local Server → Start Server**).
- **Local model replies look plain or skip images:** Totally normal for smaller local models — Scale Play automatically falls back to clean story prose even if a model doesn't output strict JSON.
- **Stable Diffusion WebUI won't connect:** Launch Automatic1111 or Forge with the `--api` flag and verify it's listening on `http://127.0.0.1:7860`.
