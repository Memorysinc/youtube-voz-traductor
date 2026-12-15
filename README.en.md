<div align="center">

<p><a href="README.md">🇪🇸 Español</a> · <b>🇺🇸 English</b></p>

<img src="docs/banner.jpg" alt="YouTube Voice Translator Banner" width="100%" />

<br /><br />

<img src="icons/icon128.png" alt="YouTube Voice Translator Icon" width="88" />

# YouTube Voice Translator

**Watch any YouTube video in any language as if it were dubbed into yours.**  
Translates subtitles on the fly and reads them aloud with **smart synced reading speed**, **automatic audio ducking**, **bilingual subtitles**, **live transparency levels**, and a **10-language UI**.

<br />

![Chrome MV3](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)
![Version](https://img.shields.io/badge/Version-1.1.2-FF4E5B?style=for-the-badge)
![Target Languages](https://img.shields.io/badge/36%20Languages-Dubbing%20%26%20Translation-A855F7?style=for-the-badge)
![UI Languages](https://img.shields.io/badge/10%20Languages-Interface%20%2B%20Auto-38BDF8?style=for-the-badge)
![No API Key](https://img.shields.io/badge/No%20API%20Keys-100%25%20Free-22C55E?style=for-the-badge)
![License](https://img.shields.io/badge/License-MIT-F59E0B?style=for-the-badge)

<br />

<a href="https://github.com/Memorysinc/youtube-voz-traductor/releases/latest/download/youtube-voz-traductor-v1.1.2.zip">
  <img src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20Download%20Ready%20Chrome%20ZIP-v1.1.2-FF2E4D?style=for-the-badge" alt="Download ZIP v1.1.2" />
</a>

</div>

---

## Live Preview

<table>
  <tr>
    <td width="68%" valign="top">
      <img src="docs/youtube-live-preview.png" alt="Bilingual subtitles and native YouTube player button" width="100%" />
      <p align="center"><sub><b>YouTube Player:</b> glowing native speaker button next to <code>CC</code>, live adaptive speed badge (<code>AUTO 1.04x · DE → ES</code>), and bilingual subtitles.</sub></p>
    </td>
    <td width="32%" valign="top">
      <img src="docs/popup-preview.png" alt="YouTube Voice Translator popup controls" width="100%" />
      <p align="center"><sub><b>Control Panel:</b> top <code>🌐</code> UI language switcher, voice picker, speed bounds, and live transparency sliders.</sub></p>
    </td>
  </tr>
</table>

### Live Transparency Levels

Adjust background opacity from `0%` to `100%` (with quick **`0%`**, **`35%`**, **`75%`**, **`100%`** presets) and text opacity without reloading the video:

<p align="center">
  <img src="docs/transparency-modes.png" alt="Transparency comparison: 0%, 35%, and 85%" width="100%" />
</p>

---

## Quick ZIP Installation (Chrome Developer Mode, 30 seconds)

1. Click **[Download Ready Chrome ZIP (v1.1.2)](https://github.com/Memorysinc/youtube-voz-traductor/releases/latest/download/youtube-voz-traductor-v1.1.2.zip)** (or visit **[Releases](https://github.com/Memorysinc/youtube-voz-traductor/releases)**).
2. **Unzip** the downloaded `.zip` archive (right-click → *Extract All...*).
3. Open Google Chrome and go to **`chrome://extensions`**.
4. Turn on **Developer mode** (top-right toggle).
5. Click **Load unpacked** and select the extracted **`youtube-voz-traductor`** folder (the one containing `manifest.json`).
6. Open any YouTube video, click the **speaker** button next to `CC` in the player (or click the extension icon). You can switch the entire extension UI language anytime using the **`🌐`** selector in the top-right header.

---

## Why It Stands Out

- **Natural Speed Bounds (`1.00x` – `1.70x` default)**  
  No more extensions turning into chipmunk speed during rapid dialogue or dragging in slow motion when a caption stays on screen for 8 seconds. Set your own minimum (`0.85x–1.25x`) and maximum (`1.10x–2.50x`) limits, or switch to **Manual Speed** (`0.75x–2.50x`).
- **Configurable Pause Between Subtitles (`0.1s` – `2.0s`, default `0.5s`)**  
  Trims trailing synthesizer dead air so short chained captions never accumulate extra delays, letting you dial in the exact gap you prefer.
- **Sequential Queue Without Mid-Sentence Cuts**  
  When a long subtitle is still being read aloud as the next caption arrives, it finishes the entire sentence before advancing instead of cutting off halfway through.
- **36 Output Languages + 10 Interface Languages (`+ Auto`)**  
  Auto-detects the video's spoken language and translates into English, Español, Português, Français, Deutsch, Italiano, 日本語, 한국어, 中文, Русский, العربية, हिन्दी, and 24 more. Switch the extension interface language on the fly via the **`🌐`** header pill.
- **Bilingual & Customizable On-Screen Subtitles**  
  Enable **Show original text** to learn languages while watching, pick font size (`Small`, `Medium`, `Large`), and tune background & text transparency live.
- **Smart Audio Ducking**  
  Smoothly lowers the original video volume while the voice speaks and restores it cleanly once finished.
- **Zero Accounts, Zero API Keys**  
  Runs directly in Chrome using YouTube's caption tracks and Chrome/OS `speechSynthesis`, automatically picking the best natural voice available with a built-in **Test voice** button.

---

## Under the Hood

```mermaid
flowchart LR
    A["YouTube Player & Network (/api/timedtext)"] --> B["page-bridge.js (MAIN)"]
    B --> C["subtitle-engine.js\nJSON3/XML Parser + Cue Merging"]
    C --> D["background.js\nBatch Translation + LRU Cache"]
    D --> E["AdaptiveSpeedController\nSynced Pacing + Min/Max Bounds"]
    E --> F["SpeechEngine + AudioDuckingManager\nReal-time TTS + Transparent Overlay"]
```

1. **3-Tier Caption Capture**: Fetches official/auto-generated tracks, intercepts live `/api/timedtext` payloads, and falls back to a live DOM caption observer when needed.
2. **Lookahead Batch Translation**: Pre-translates upcoming subtitle batches with an in-memory LRU cache to prevent pauses.
3. **Continuous Synchronization**: Calibrates real-world speaking rate for the active voice and adapts smoothly to video `playbackRate` (`1x`, `1.5x`, `2x`) within your bounds.

---

## Supported Languages

<details>
<summary><b>View all 36 output languages and 10 interface languages</b></summary>

<br />

- **Extension UI (10 + `Auto`)**: Español, English, Português, Français, Deutsch, Italiano, 日本語, 한국어, 中文, Русский.
- **Output / Dubbing Languages (36)**: Español, Español (Latinoamérica), English, Português, Português (Brasil), Français, Deutsch, Italiano, 日本語, 한국어, 中文 (简体), 中文 (繁體), Русский, العربية, हिन्दी, Nederlands, Polski, Türkçe, Svenska, Українська, Tiếng Việt, ไทย, Bahasa Indonesia, Bahasa Melayu, Čeština, Ελληνικά, עברית, Română, Magyar, Dansk, Suomi, Norsk, Català, Filipino, বাংলা, اردو.

</details>

---

## Project Structure

```text
youtube-voz-traductor/
├── manifest.json              # Chrome Manifest V3 config (v1.1.2)
├── background.js              # Service worker: batch translation, LRU cache & migration
├── page-bridge.js             # MAIN-world bridge for caption tracks & timedtext capture
├── content.js                 # Sync engine, SpeechSynthesis, audio ducking & overlay UI
├── content.css                # Native player button & transparent/bilingual overlay styles
├── popup.html / .css / .js    # Multi-language popup UI & voice tester
├── lib/
│   ├── i18n.js                # 36 target languages + 10-language UI dictionaries
│   └── subtitle-engine.js     # JSON3/XML/SRV3 parser & AdaptiveSpeedController
├── icons/                     # Transparent app icons (16px, 48px, 128px)
└── docs/                      # Hero banner and real Chrome screenshots
```

---

<div align="center">
  Made by <a href="https://github.com/Memorysinc">Memorysinc</a> · <a href="LICENSE">MIT License</a>
</div>
