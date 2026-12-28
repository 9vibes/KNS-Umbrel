# KUNAS Umbrel Store

Community Umbrel app store for KUNAS apps.

## Add this store to Umbrel

Use this URL in umbrelOS:

```text
https://github.com/9vibes/KNS-Umbrel
```

## Apps

- **[TrailSpotr](kunas-fieldbook/README.md)** (`kunas-fieldbook`)
  Draw routes on street and topo maps, record GPS and save private drive logs with
  photos and offline retries. Available for AMD64 Umbrel hosts.

- **YuE2 GPU** (`kunas-yue`)
  Generate songs from lyrics and a style prompt using YuE2, with a browser
  studio, audio playback, and persistent scores/models/outputs. Requires an
  AMD64 NVIDIA host; 24 GB VRAM recommended.
  App source: [`multimodal-art-projection/YuE`](https://github.com/multimodal-art-projection/YuE).
  [Setup and validation notes](kunas-yue/README.md).

- **LINE MTC** (`kunas-line-mtc`)
  Shared aircraft running log with real-time phone and Even G2 glasses updates.
  App source: [`9vibes/LINE-MTC`](https://github.com/9vibes/LINE-MTC)

- **Qobuz Sync** (`kunas-qobuz-sync`)  
  Sync purchased Qobuz music to `Downloads/QobuzSync`.  
  App source: [`9vibes/QobuzSync`](https://github.com/9vibes/QobuzSync)

- **Kokoro GPU** (`kunas-kokoro-fastapi`)  
  GPU-enabled Kokoro FastAPI text-to-speech server for Umbrel/Open WebUI.

- **Whisper STT** (`kunas-whisper`)
  Private OpenAI-compatible speech-to-text server powered by faster-whisper. The
  package persists downloaded models, uses Umbrel's generated app password as
  its Bearer API key, and exposes interactive API documentation at `/docs`.

- **ComfyUI GPU** (`kunas-comfyui`)
  Node-based AI image, video, and audio workflows with NVIDIA GPU acceleration.

- **InvokeAI GPU** (`kunas-invokeai`)
  Professional creative AI image generation with NVIDIA GPU acceleration and persistent models/outputs.

- **OpenCode Git** (`kunas-opencode-git`)
  OpenCode AI coding agent with Git and GitHub CLI installed inside the container, plus first-run local Ollama config for `qwen3.6:35b`.

- **KUNAS/Labs 1.2.2** (`kunas-steamlab`)
  Monitor up to four concurrent OBS feeds with independent keys, recording, bitrate,
  and face catalogs. Requires an x86-64 NVIDIA host with CUDA 12.4 support; no CPU fallback.
  Signal Directory is an inline tab beside Faces in each stream's tool panel; the sidebar is removed.
  Version 1.2.0 adds Multi-view and default-on automatic video recording, preserving
  the 1.1.0 four-stream schema, credentials, history, storage, proxy, ports, and app ID.
  Multi-view shows only connected, non-archived feeds in two desktop columns
  (2x2 with four feeds) or one mobile column, with independent tabs
  below each video; offline/history access stays in Single view. View changes do
  not affect server feeds. **Upgrade warning: `AUTO_RECORD` defaults to `true`,
  including already-live feeds after an update/restart, even if previously stopped
  manually.** For manual-only operation, stop encoders before updating, configure
  and apply the operator setting `AUTO_RECORD=false`, then reconnect encoders.
  Stop survives a temporary media API outage, not a backend process restart. A
  genuine publisher reconnect starts a new file unless `AUTO_RECORD=false`.
  Low-disk recovery requires reserve plus headroom for five continuous seconds,
  even across reconnects; recorder errors latch until manual Start or a genuine reconnect.
  Face analysis remains opt-in. Four recordings share storage and the low-disk
  reserve, not separate quotas; monitor capacity and manage storage deliberately.
  Recordings are never automatically deleted.
  App source: [`9vibes/SteamLab`](https://github.com/9vibes/SteamLab). [Setup and safety notes](kunas-steamlab/README.md).

- **EVENCOMMS 0.4.6** (`kunas-evencomms`)
  Local Even glasses/operator conversations, CPU speech transcription and optional
  human-approved Ollama replies. Research uses ChatGPT code login and streams
  replies live. The operator reply preview matches the companion glasses display.
  Includes authenticated HLS monitoring and reviewed still-frame capture.
  No continuous video analysis, paid API fallback or automatic replies to glasses.
  Update in place; app data, password and private bridge token are preserved.
  Linux AMD64 only. RTMP port 21936 is for trusted LAN/VPN use.
  App and bridge images are pinned to the verified 0.4.6 release digests.
  App source: [`9vibes/EVENCOMMS`](https://github.com/9vibes/EVENCOMMS).
  [Setup and release details](kunas-evencomms/README.md).

## Repository purpose

This repo contains Umbrel store metadata and installable app packages.
TrailSpotr includes its source changes and build workflow here.
