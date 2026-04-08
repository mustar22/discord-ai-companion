# discord-ai-companion

> Persistent AI companion for Discord with custom personality, cross-session memory, and voice pipeline.

> ⚠️ **Voice currently non-functional** — Discord enforced DAVE E2EE protocol on March 2nd 2026, breaking all Python voice libraries. Text chat works fully. Voice will be restored when py-cord ships DAVE support. Tracking: [pycord#3135](https://github.com/Pycord-Development/pycord/issues/3135)

Built on [OpenClaw](https://github.com/openclaw/openclaw). Māomao is the default persona — a competent gremlin that actually helps when it matters.

---

## What it does

- **Text chat** — responds in Discord channels/DMs via OpenClaw gateway
- **Persistent memory** — remembers context across sessions via SOUL.md + OpenClaw memory system
- **Custom personality** — fully configurable via `SOUL.md` markdown file
- **Voice pipeline** — STT (Qwen3-ASR-0.6B) → LLM → TTS (ElevenLabs) ⚠️ blocked by DAVE
- **Multi-user** — per-user audio capture, named user mapping
- **Mode switching** — `!mode chill / combat / silent`

---

## Stack

| Layer | Technology |
|---|---|
| Framework | OpenClaw |
| LLM | GPT-5.3-Codex via OpenAI API |
| STT | Qwen3-ASR-0.6B (CUDA) — [qwen-asr-server](https://github.com/mustar22/qwen-asr-server) |
| TTS | ElevenLabs Flash v2.5 |
| Voice layer | discord.js + @discordjs/voice (DAVE-compatible) |
| Memory | OpenClaw session-memory hook + SOUL.md |

---

## Setup

### 1. Install OpenClaw
```bash
npm install -g openclaw@latest
openclaw onboard
```

Select Discord as channel, add your bot token.

### 2. Configure personality

Copy `SOUL.md` to your OpenClaw workspace:
```bash
cp SOUL.md ~/.openclaw/workspace/SOUL.md
```

Edit to customize personality, or replace entirely.

### 3. Install Python deps (for voice pipeline)
```bash
pip install -r requirements.txt
```

### 4. Configure `.env`
```bash
cp .env.example .env
```
Fill in your API keys.

### 5. Start
```bash
# Terminal 1 — OpenClaw gateway (text + memory)
openclaw gateway

# Terminal 2 — Voice bot (when DAVE fix ships)
node hollow_voice.js
```

---

## Commands

| Command | Description |
|---|---|
| `!vjoin` | Join your voice channel |
| `!vleave` | Leave voice channel |
| `!vsay <text>` | Make Māomao say something |
| `!who <id> <name>` | Register a user name |
| `!mode chill/combat/silent` | Switch behavior mode |

---

## Personality System

Personality lives in `SOUL.md` — a plain markdown file. Drop it in your OpenClaw workspace and the agent reads it on every session start.

The default persona (Māomao) is a competent gremlin: chaotic surface, reliable underneath. Clowns on people who deserve it, actually helps when asked.

Swap `SOUL.md` entirely to create a different companion with zero code changes.

---

## Architecture

```
Discord text → OpenClaw gateway → GPT-5.3-Codex → Discord reply
                     ↕
              SOUL.md + MEMORY.md (persistent across sessions)

Discord voice → hollow_voice.js (DAVE-compatible)
                     → Qwen3-ASR-0.6B (STT)
                     → OpenClaw HTTP API → GPT-5.3-Codex
                     → ElevenLabs TTS → voice playback
```

---

## Requirements

- Node.js 22+
- Python 3.10+
- OpenClaw account + Discord bot token
- OpenAI API key
- ElevenLabs API key
- CUDA GPU recommended for voice STT

---

## License

MIT
