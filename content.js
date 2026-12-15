(() => {
  if (window.__ytTtsContentLoaded) return;
  window.__ytTtsContentLoaded = true;

  const Engine = window.YTTtsEngine;
  const I18n = window.YTTtsI18n;
  if (!Engine) {
    console.error("[YT-TTS] YTTtsEngine not loaded.");
    return;
  }

  const DEFAULT_SETTINGS = {
    settingsVersion: 7,
    enabled: false,
    uiLang: "auto",
    targetLang: "es",
    voiceURI: "",
    speedMode: "auto",
    manualRate: 1.1,
    autoMinRate: 1.0,
    autoMaxRate: 2.5,
    subtitlePauseSec: 0.05,
    smartChainBoost: true,
    smartChainRate: 3.0,
    ttsVolume: 1.0,
    duckVideo: true,
    duckLevel: 0.18,
    showOverlay: true,
    showOriginalText: false,
    overlayBgOpacity: 0.78,
    overlayTextOpacity: 1.0,
    overlayFontSize: "md",
    pitch: 1.0
  };

  let settings = { ...DEFAULT_SETTINGS };

  function tr(key, vars) {
    if (I18n && typeof I18n.t === "function") {
      return I18n.t(settings.uiLang, key, vars);
    }
    return key;
  }

  function normalizeSettings(raw) {
    const merged = { ...DEFAULT_SETTINGS, ...(raw || {}) };
    if ((raw?.settingsVersion || 1) < 7) {
      if ((raw?.settingsVersion || 1) < 6) {
        if (raw?.autoMinRate !== undefined && raw.autoMinRate < 0.95) {
          merged.autoMinRate = 1.0;
        }
        if (
          raw?.autoMaxRate === undefined ||
          raw.autoMaxRate === 1.45 ||
          raw.autoMaxRate === 1.7 ||
          raw.autoMaxRate > 3.0
        ) {
          merged.autoMaxRate = 2.5;
        }
        if (
          raw?.subtitlePauseSec === undefined ||
          raw.subtitlePauseSec === 0.5 ||
          raw.subtitlePauseSec === 0.1
        ) {
          merged.subtitlePauseSec = 0.05;
        }
        if (raw?.smartChainBoost === undefined) {
          merged.smartChainBoost = true;
        }
      }
      if (raw?.smartChainRate === undefined) {
        merged.smartChainRate = 3.0;
      }
      merged.settingsVersion = 7;
    }
    merged.autoMinRate = Math.max(0.85, Math.min(3.0, Number(merged.autoMinRate) || 1.0));
    merged.autoMaxRate = Math.max(1.1, Math.min(3.0, Number(merged.autoMaxRate) || 2.5));
    if (merged.autoMinRate > merged.autoMaxRate) {
      merged.autoMaxRate = Math.min(3.0, Math.max(1.1, merged.autoMinRate));
    }
    merged.manualRate = Math.max(0.75, Math.min(3.0, Number(merged.manualRate) || 1.1));
    merged.subtitlePauseSec =
      Math.round(Math.max(0.05, Math.min(2.0, Number(merged.subtitlePauseSec ?? 0.05) || 0.05)) * 100) / 100;
    merged.smartChainBoost = merged.smartChainBoost !== false;
    merged.smartChainRate = Number(merged.smartChainRate) === 2.5 ? 2.5 : 3.0;
    merged.overlayBgOpacity = Math.max(0, Math.min(1, Number(merged.overlayBgOpacity ?? 0.78)));
    merged.overlayTextOpacity = Math.max(0.3, Math.min(1, Number(merged.overlayTextOpacity ?? 1.0)));
    if (!["sm", "md", "lg"].includes(merged.overlayFontSize)) {
      merged.overlayFontSize = "md";
    }
    return merged;
  }

  function getLangBase(code) {
    if (!code || typeof code !== "string") return "";
    return code.toLowerCase().split(/[-_]/)[0];
  }

  function getVideoId() {
    try {
      const url = new URL(window.location.href);
      const v = url.searchParams.get("v");
      if (v) return v;
      const shortsMatch = url.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{6,})/);
      if (shortsMatch) return shortsMatch[1];
    } catch {
      // Ignore
    }
    return "";
  }

  function appendUrlParams(baseUrl, params) {
    try {
      const url = new URL(baseUrl, window.location.origin);
      for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== null) {
          url.searchParams.set(k, v);
        }
      }
      return url.toString();
    } catch {
      return baseUrl;
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // --- Bridge RPC to page-bridge.js (MAIN world) ---
  let bridgeReqSeq = 0;
  const pendingBridgeRequests = new Map();

  function callBridge(type, payload = {}, timeoutMs = 4000) {
    return new Promise((resolve) => {
      const requestId = `yt_tts_${++bridgeReqSeq}_${Date.now()}`;
      const timer = setTimeout(() => {
        pendingBridgeRequests.delete(requestId);
        resolve({ ok: false, error: "Bridge timeout" });
      }, timeoutMs);

      pendingBridgeRequests.set(requestId, (responsePayload) => {
        clearTimeout(timer);
        resolve(responsePayload || { ok: false });
      });

      window.postMessage(
        {
          source: "yt-tts-content",
          requestId,
          type,
          ...payload
        },
        "*"
      );
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "yt-tts-bridge") return;

    if (msg.type === "RESPONSE" && msg.requestId) {
      const resolver = pendingBridgeRequests.get(msg.requestId);
      if (resolver) {
        pendingBridgeRequests.delete(msg.requestId);
        resolver(msg.payload);
      }
      return;
    }

    if (msg.type === "TIMEDTEXT_INTERCEPTED") {
      handleInterceptedTimedText(msg);
    }
  });

  // --- Speech Engine ---
  function splitLongText(text, maxLen = 180) {
    const clean = (text || "").trim();
    if (clean.length <= maxLen) return clean ? [clean] : [];

    const chunks = [];
    let remaining = clean;

    while (remaining.length > maxLen) {
      let splitIdx = -1;
      const slice = remaining.slice(0, maxLen + 1);

      // Prefer sentence boundary, then clause boundary, then whitespace
      const sentenceMatch = slice.match(/^([\s\S]*?[.!?。？！])(?:\s|$)/g);
      if (sentenceMatch && sentenceMatch.length > 0) {
        const candidate = sentenceMatch.join("").trim();
        if (candidate.length >= 25 && candidate.length <= maxLen) {
          splitIdx = candidate.length;
        }
      }

      if (splitIdx === -1) {
        const lastClause = Math.max(
          slice.lastIndexOf(", "),
          slice.lastIndexOf("; "),
          slice.lastIndexOf(": "),
          slice.lastIndexOf(" — ")
        );
        if (lastClause >= 35) {
          splitIdx = lastClause + 1;
        }
      }

      if (splitIdx === -1) {
        const lastSpace = slice.lastIndexOf(" ");
        splitIdx = lastSpace >= 30 ? lastSpace : maxLen;
      }

      const part = remaining.slice(0, splitIdx).trim();
      if (part) chunks.push(part);
      remaining = remaining.slice(splitIdx).trim();
    }

    if (remaining) chunks.push(remaining);
    return chunks;
  }

  class SpeechEngine {
    constructor(adaptiveController) {
      this.adaptiveController = adaptiveController;
      this.activeUtterance = null;
      this.voices = [];
      this.speaking = false;
      this.currentGeneration = 0;
      this.needsUserUnlock = false;
      this.watchdogTimer = null;
      this.tailTimer = null;
      this.lastSpeechAudioEndMs = 0;
      this.spokenCount = 0;
      this.completedCount = 0;
      this.interruptedCount = 0;
      this.lastSpokenText = "";
      this.lastVoiceName = "";
      this.lastError = "";

      this.refreshVoices();
      if (window.speechSynthesis && "onvoiceschanged" in window.speechSynthesis) {
        window.speechSynthesis.addEventListener("voiceschanged", () => {
          this.refreshVoices();
        });
      }
    }

    refreshVoices() {
      try {
        this.voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      } catch {
        this.voices = [];
      }
    }

    resolveVoice(targetLang, preferredVoiceURI, { preferLocalOnly = false } = {}) {
      if (this.voices.length === 0) {
        this.refreshVoices();
      }
      if (preferredVoiceURI && !preferLocalOnly) {
        const exact = this.voices.find((v) => v.voiceURI === preferredVoiceURI);
        if (exact) return exact;
      }

      const targetLower = (targetLang || "es").toLowerCase();
      const targetBase = getLangBase(targetLower);

      const exactLangVoices = this.voices.filter(
        (v) => v.lang && v.lang.toLowerCase() === targetLower
      );
      const baseLangVoices = this.voices.filter(
        (v) => v.lang && getLangBase(v.lang) === targetBase
      );
      let pool = exactLangVoices.length > 0 ? exactLangVoices : baseLangVoices;
      if (preferLocalOnly) {
        pool = pool.filter((v) => v.localService);
      }
      if (pool.length === 0) return null;

      const scoreVoice = (v) => {
        const name = (v.name || "").toLowerCase();
        let score = 0;
        if (v.lang.toLowerCase() === targetLower) score += 20;
        if (v.localService) score += 18;
        if (name.includes("natural") || name.includes("neural")) score += 15;
        if (name.includes("microsoft")) score += 10;
        if (name.includes("google")) score += 8;
        return score;
      };

      return [...pool].sort((a, b) => scoreVoice(b) - scoreVoice(a))[0];
    }

    unlock() {
      try {
        this.needsUserUnlock = false;
        if (window.speechSynthesis?.paused) {
          window.speechSynthesis.resume();
        }
      } catch {
        // Ignore
      }
    }

    cancel({ force = false } = {}) {
      this.currentGeneration++;
      const wasBusy =
        force ||
        this.speaking ||
        Boolean(window.speechSynthesis?.speaking || window.speechSynthesis?.pending);
      this.speaking = false;
      if (this.watchdogTimer) {
        clearTimeout(this.watchdogTimer);
        this.watchdogTimer = null;
      }
      if (this.tailTimer) {
        clearTimeout(this.tailTimer);
        this.tailTimer = null;
      }
      this.activeUtterance = null;
      if (wasBusy) {
        try {
          if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
          }
        } catch {
          // Ignore
        }
      }
      return wasBusy;
    }

    speak(text, { rate = 1.0, volume = 1.0, pitch = 1.0, pauseSec = 0.05, targetLang = "es", voiceURI = "", onStart, onEnd, onUnlockNeeded } = {}) {
      const didCancel = this.cancel();
      const gen = this.currentGeneration;
      const chunks = splitLongText(text, 180);
      if (chunks.length === 0) {
        if (onEnd) onEnd({ completed: true, interrupted: false });
        return Promise.resolve({ completed: true, interrupted: false });
      }

      let activeVoice = this.resolveVoice(targetLang, voiceURI);
      let usedFallbackRetry = false;
      const safeRate = Math.max(0.5, Math.min(3.0, rate));
      const safeVolume = Math.max(0, Math.min(1, volume));
      const safePitch = Math.max(0.5, Math.min(2.0, pitch));
      const clampedPauseSec = Math.max(0.05, Math.min(2.0, Number(pauseSec) || 0.05));

      return new Promise((resolve) => {
        let chunkIdx = 0;
        let startedNotified = false;
        let speechStartMs = 0;
        let lastWordEndEstMs = 0;
        const totalChars = chunks.reduce((sum, c) => sum + c.length, 0);
        const startTimeMs = performance.now();

        const getEffectiveRate = () => {
          if (activeVoice && !activeVoice.localService) {
            return Math.min(2.0, safeRate);
          }
          return safeRate;
        };

        const finish = (result) => {
          if (this.watchdogTimer) {
            clearTimeout(this.watchdogTimer);
            this.watchdogTimer = null;
          }
          if (this.tailTimer) {
            clearTimeout(this.tailTimer);
            this.tailTimer = null;
          }
          if (this.currentGeneration === gen) {
            this.speaking = false;
            this.activeUtterance = null;
          }
          if (result.completed && !result.interrupted) {
            this.completedCount++;
            const spokenEndMs =
              lastWordEndEstMs > 0
                ? Math.min(performance.now(), lastWordEndEstMs)
                : performance.now();
            const elapsedSec = (spokenEndMs - (speechStartMs || startTimeMs)) / 1000;
            this.adaptiveController.recordSample(totalChars, elapsedSec, getEffectiveRate());
          } else if (result.interrupted) {
            this.interruptedCount++;
          }
          if (onEnd) onEnd(result);
          resolve(result);
        };

        const tryLocalFallback = (failedIdx) => {
          if (usedFallbackRetry || !activeVoice || activeVoice.localService) {
            return false;
          }
          const localVoice = this.resolveVoice(targetLang, "", { preferLocalOnly: true });
          if (!localVoice) return false;
          usedFallbackRetry = true;
          activeVoice = localVoice;
          chunkIdx = failedIdx;
          if (this.tailTimer) {
            clearTimeout(this.tailTimer);
            this.tailTimer = null;
          }
          try {
            window.speechSynthesis?.cancel();
          } catch {
            // Ignore
          }
          setTimeout(speakNextChunk, 35);
          return true;
        };

        const speakNextChunk = () => {
          if (this.currentGeneration !== gen) {
            finish({ completed: false, interrupted: true });
            return;
          }
          if (chunkIdx >= chunks.length) {
            finish({ completed: true, interrupted: false });
            return;
          }

          const currentChunkIdx = chunkIdx;
          const isLastChunk = currentChunkIdx === chunks.length - 1;
          const chunkText = chunks[chunkIdx++];
          const effectiveRate = getEffectiveRate();
          const utter = new SpeechSynthesisUtterance(chunkText);
          let chunkDone = false;
          let trimmedTail = false;
          let chunkLastWordEndMs = 0;

          this.activeUtterance = utter;
          utter.rate = effectiveRate;
          utter.volume = safeVolume;
          utter.pitch = safePitch;
          utter.lang = activeVoice?.lang || targetLang;
          if (activeVoice) {
            utter.voice = activeVoice;
          }

          const expectedSec = Math.max(1.2, chunkText.length / (9 * effectiveRate));
          if (this.watchdogTimer) clearTimeout(this.watchdogTimer);
          if (this.tailTimer) {
            clearTimeout(this.tailTimer);
            this.tailTimer = null;
          }
          this.watchdogTimer = setTimeout(() => {
            if (chunkDone || this.currentGeneration !== gen) return;
            if (tryLocalFallback(currentChunkIdx)) return;
            chunkDone = true;
            try {
              window.speechSynthesis.cancel();
            } catch {
              // Ignore
            }
            this.lastError = "timeout";
            finish({ completed: false, interrupted: true, timedOut: true });
          }, expectedSec * 1000 + 6000);

          utter.onstart = () => {
            if (this.currentGeneration !== gen) return;
            if (!speechStartMs) {
              speechStartMs = performance.now();
            }
            this.speaking = true;
            this.needsUserUnlock = false;
            this.lastError = "";
            this.lastVoiceName = activeVoice?.name || utter.lang || "";
            if (!startedNotified) {
              startedNotified = true;
              this.spokenCount++;
              this.lastSpokenText = text;
              if (onStart) onStart();
            }
          };

          utter.onboundary = (ev) => {
            if (this.currentGeneration !== gen || chunkDone || ev?.name !== "word") return;
            const charIndex = Math.max(0, ev.charIndex || 0);
            const wordLen =
              ev.charLength > 0
                ? ev.charLength
                : chunkText.slice(charIndex).match(/^[\p{L}\p{N}]+/u)?.[0]?.length || 1;
            const rest = chunkText.slice(charIndex + wordLen);
            if (/[\p{L}\p{N}]/u.test(rest)) {
              return;
            }

            const wordSpeakMs = Math.max(110, Math.min(750, (wordLen * 80) / effectiveRate + 40));
            chunkLastWordEndMs = performance.now() + wordSpeakMs;
            if (isLastChunk) {
              lastWordEndEstMs = chunkLastWordEndMs;
            }
            const gapMs = isLastChunk
              ? Math.round(clampedPauseSec * 1000)
              : Math.min(120, Math.round(clampedPauseSec * 1000));
            const trimDelayMs = Math.max(40, Math.round(wordSpeakMs + gapMs - 35));

            if (this.tailTimer) {
              clearTimeout(this.tailTimer);
            }
            this.tailTimer = setTimeout(() => {
              this.tailTimer = null;
              if (chunkDone || this.currentGeneration !== gen) return;
              trimmedTail = true;
              chunkDone = true;
              if (this.watchdogTimer) {
                clearTimeout(this.watchdogTimer);
                this.watchdogTimer = null;
              }
              if (isLastChunk) {
                this.lastSpeechAudioEndMs = Math.min(
                  performance.now(),
                  chunkLastWordEndMs || performance.now()
                );
              }
              try {
                window.speechSynthesis?.cancel();
              } catch {
                // Ignore
              }
              setTimeout(() => {
                if (this.currentGeneration !== gen) {
                  finish({ completed: false, interrupted: true });
                  return;
                }
                speakNextChunk();
              }, 35);
            }, trimDelayMs);
          };

          utter.onend = () => {
            if (chunkDone) return;
            chunkDone = true;
            if (this.tailTimer) {
              clearTimeout(this.tailTimer);
              this.tailTimer = null;
            }
            if (this.watchdogTimer) {
              clearTimeout(this.watchdogTimer);
              this.watchdogTimer = null;
            }
            if (this.currentGeneration !== gen) {
              finish({ completed: false, interrupted: true });
              return;
            }
            if (isLastChunk) {
              this.lastSpeechAudioEndMs =
                chunkLastWordEndMs > 0
                  ? Math.min(performance.now(), chunkLastWordEndMs)
                  : performance.now();
            }
            speakNextChunk();
          };

          utter.onerror = (ev) => {
            const errCode = ev?.error || "";
            if (trimmedTail && (errCode === "interrupted" || errCode === "canceled")) {
              return;
            }
            if (chunkDone) return;
            chunkDone = true;
            if (this.tailTimer) {
              clearTimeout(this.tailTimer);
              this.tailTimer = null;
            }
            if (this.watchdogTimer) {
              clearTimeout(this.watchdogTimer);
              this.watchdogTimer = null;
            }
            if (errCode === "not-allowed") {
              this.needsUserUnlock = true;
              this.lastError = errCode;
              if (onUnlockNeeded) onUnlockNeeded();
              finish({ completed: false, interrupted: false, error: errCode });
              return;
            }
            if (errCode === "interrupted" || errCode === "canceled") {
              finish({ completed: false, interrupted: true });
              return;
            }
            if (tryLocalFallback(currentChunkIdx)) {
              return;
            }
            this.lastError = errCode || "tts-error";
            finish({ completed: false, interrupted: false, error: errCode });
          };

          try {
            if (window.speechSynthesis?.paused) {
              window.speechSynthesis.resume();
            }
            window.speechSynthesis.speak(utter);
          } catch {
            this.lastError = "speak-exception";
            finish({ completed: false, interrupted: false, error: "speak-exception" });
          }
        };

        if (didCancel) {
          setTimeout(speakNextChunk, 35);
        } else {
          speakNextChunk();
        }
      });
    }
  }

  // --- Audio Ducking Manager ---
  class AudioDuckingManager {
    constructor() {
      this.video = null;
      this.savedVolume = 1.0;
      this.isDucked = false;
      this.restoreTimer = null;
      this.fadeTimer = null;
    }

    attachVideo(videoEl) {
      if (this.video === videoEl) return;
      this.restoreImmediate();
      this.video = videoEl;
      if (videoEl) {
        this.savedVolume = videoEl.volume;
      }
    }

    onUserVolumeChange() {
      if (!this.video || this.isDucked) return;
      this.savedVolume = this.video.volume;
    }

    animateVolume(targetVol, durationMs = 140) {
      if (!this.video) return;
      if (this.fadeTimer) {
        clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
      const video = this.video;
      const startVol = video.volume;
      const clampedTarget = Math.max(0, Math.min(1, targetVol));
      if (Math.abs(startVol - clampedTarget) < 0.01) {
        video.volume = clampedTarget;
        return;
      }
      const startTime = performance.now();
      this.fadeTimer = setInterval(() => {
        if (this.video !== video) {
          clearInterval(this.fadeTimer);
          this.fadeTimer = null;
          return;
        }
        const progress = Math.min(1, (performance.now() - startTime) / durationMs);
        video.volume = startVol + (clampedTarget - startVol) * progress;
        if (progress >= 1) {
          clearInterval(this.fadeTimer);
          this.fadeTimer = null;
        }
      }, 20);
    }

    duck(duckLevel) {
      if (!this.video || !settings.duckVideo) return;
      if (this.restoreTimer) {
        clearTimeout(this.restoreTimer);
        this.restoreTimer = null;
      }
      if (!this.isDucked) {
        this.savedVolume = this.video.volume;
        this.isDucked = true;
      }
      const target = Math.max(0, Math.min(1, this.savedVolume * duckLevel));
      this.animateVolume(target, 120);
    }

    scheduleRestore(delayMs = 650) {
      if (!this.isDucked) return;
      if (this.restoreTimer) {
        clearTimeout(this.restoreTimer);
      }
      this.restoreTimer = setTimeout(() => {
        this.restoreTimer = null;
        if (!this.video || !this.isDucked) return;
        this.isDucked = false;
        this.animateVolume(this.savedVolume, 180);
      }, delayMs);
    }

    restoreImmediate() {
      if (this.restoreTimer) {
        clearTimeout(this.restoreTimer);
        this.restoreTimer = null;
      }
      if (this.fadeTimer) {
        clearInterval(this.fadeTimer);
        this.fadeTimer = null;
      }
      if (this.video && this.isDucked) {
        this.video.volume = Math.max(0, Math.min(1, this.savedVolume));
      }
      this.isDucked = false;
    }
  }

  // --- Main Controller State ---
  const adaptiveSpeed = new Engine.AdaptiveSpeedController();
  const speechEngine = new SpeechEngine(adaptiveSpeed);
  const duckingManager = new AudioDuckingManager();

  let currentVideoId = "";
  let attachedVideo = null;
  let captionMode = "none"; // "timed" | "dom" | "none"
  let cues = [];
  let needsTranslation = false;
  let sourceLang = "";
  let lastSpokenCueIndex = -1;
  let lastQueuedCueIndex = -1;
  let activeCueIndex = -1;
  let timedQueue = [];
  let timedQueueProcessing = false;
  let chainedCueIndices = new Set();
  let lastSmartBoosted = false;
  let currentRateDisplay = 1.0;
  let translatingIndices = new Set();
  let syncIntervalId = null;
  let loadGeneration = 0;
  let activeLoadVideoId = "";
  let lastInterceptedUrl = "";
  let noCaptionsDetected = false;
  let availableTracks = [];
  let selectedTrackKey = "auto";
  let activeTrackKey = "";
  let activeTrackName = "";

  // DOM fallback state
  let domObserver = null;
  let domDebounceTimer = null;
  let domLastSeenText = "";
  let domQueue = [];
  let domProcessing = false;
  let autoClickedCCForVideoId = "";

  // UI elements
  let playerButtonEl = null;
  let overlayEl = null;
  let overlayTextEl = null;
  let overlayOriginalEl = null;
  let overlayBadgeEl = null;
  let overlayUnlockBtn = null;
  let uiEnsureIntervalId = null;
  let lastDisplayedMainText = "";
  let lastDisplayedOriginalText = "";
  let lastDisplayedSmartBoosted = false;

  function sendBackgroundMessage(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(response || { ok: false });
        });
      } catch (err) {
        resolve({ ok: false, error: err?.message || "Runtime error" });
      }
    });
  }

  // --- Overlay & Player Button UI ---
  function ensurePlayerUI() {
    try {
      const moviePlayer = document.getElementById("movie_player");
      if (!moviePlayer) return;

      // 1. Overlay inside #movie_player
      if (!overlayEl || !moviePlayer.contains(overlayEl)) {
        overlayEl = document.createElement("div");
        overlayEl.className = "yt-tts-overlay";
        overlayEl.style.display = "none";

        const metaRow = document.createElement("div");
        metaRow.className = "yt-tts-overlay-meta";

        overlayBadgeEl = document.createElement("span");
        overlayBadgeEl.className = "yt-tts-overlay-badge";
        overlayBadgeEl.textContent = "AUTO 1.00x";

        overlayUnlockBtn = document.createElement("button");
        overlayUnlockBtn.type = "button";
        overlayUnlockBtn.className = "yt-tts-unlock-btn";
        overlayUnlockBtn.textContent = tr("unlockAudioBtn");
        overlayUnlockBtn.style.display = "none";
        overlayUnlockBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          speechEngine.unlock();
          overlayUnlockBtn.style.display = "none";
          if (timedQueue.length === 0) {
            lastQueuedCueIndex = -1;
            lastSpokenCueIndex = -1;
          }
          processTimedQueue();
        });

        metaRow.appendChild(overlayBadgeEl);
        metaRow.appendChild(overlayUnlockBtn);

        overlayTextEl = document.createElement("div");
        overlayTextEl.className = "yt-tts-overlay-text";
        overlayTextEl.setAttribute("dir", "auto");

        overlayOriginalEl = document.createElement("div");
        overlayOriginalEl.className = "yt-tts-overlay-original";
        overlayOriginalEl.setAttribute("dir", "auto");
        overlayOriginalEl.style.display = "none";

        overlayEl.appendChild(metaRow);
        overlayEl.appendChild(overlayTextEl);
        overlayEl.appendChild(overlayOriginalEl);
        moviePlayer.appendChild(overlayEl);
        applyOverlayStyles();
      }

      // 2. Native control button in .ytp-right-controls
      const rightControls = moviePlayer.querySelector(".ytp-right-controls");
      if (rightControls && (!playerButtonEl || !moviePlayer.contains(playerButtonEl))) {
        playerButtonEl = document.createElement("button");
        playerButtonEl.type = "button";
        playerButtonEl.className = "ytp-button yt-tts-player-btn";
        playerButtonEl.title = tr("appTitle");
        playerButtonEl.setAttribute("aria-label", tr("playerBtnAria"));

        const svgNS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "22");
        svg.setAttribute("height", "22");
        svg.setAttribute("fill", "currentColor");
        svg.setAttribute("aria-hidden", "true");
        const path = document.createElementNS(svgNS, "path");
        path.setAttribute(
          "d",
          "M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"
        );
        svg.appendChild(path);

        const dot = document.createElement("span");
        dot.className = "yt-tts-dot";

        playerButtonEl.appendChild(svg);
        playerButtonEl.appendChild(dot);

        playerButtonEl.addEventListener("click", (e) => {
          e.stopPropagation();
          speechEngine.unlock();
          toggleEnabled();
        });

        const subtitlesBtn = moviePlayer.querySelector(".ytp-subtitles-button");
        if (subtitlesBtn && subtitlesBtn.parentElement) {
          subtitlesBtn.parentElement.insertBefore(playerButtonEl, subtitlesBtn);
        } else {
          const leftGroup = rightControls.querySelector(".ytp-right-controls-left");
          (leftGroup || rightControls).prepend(playerButtonEl);
        }
      }

      updateButtonVisualState();
    } catch (err) {
      console.warn("[YT-TTS] UI error:", err);
    }
  }

  function applyOverlayStyles() {
    if (!overlayEl) return;
    const bgAlpha = Math.max(0, Math.min(1, Number(settings.overlayBgOpacity ?? 0.78)));
    const textAlpha = Math.max(0.3, Math.min(1, Number(settings.overlayTextOpacity ?? 1.0)));
    const borderAlpha = (bgAlpha * 0.18).toFixed(3);
    const blurPx = Math.round(bgAlpha * 10);

    overlayEl.style.setProperty("--yt-tts-bg-alpha", bgAlpha.toFixed(2));
    overlayEl.style.setProperty("--yt-tts-text-alpha", textAlpha.toFixed(2));
    overlayEl.style.setProperty("--yt-tts-border-alpha", borderAlpha);
    overlayEl.style.setProperty("--yt-tts-blur", `${blurPx}px`);

    overlayEl.classList.toggle("yt-tts-transparent-bg", bgAlpha <= 0.05);
    overlayEl.classList.remove("yt-tts-size-sm", "yt-tts-size-md", "yt-tts-size-lg");
    const size = ["sm", "md", "lg"].includes(settings.overlayFontSize)
      ? settings.overlayFontSize
      : "md";
    overlayEl.classList.add(`yt-tts-size-${size}`);
  }

  function updateButtonVisualState() {
    if (overlayUnlockBtn) {
      overlayUnlockBtn.textContent = tr("unlockAudioBtn");
    }
    if (!playerButtonEl) return;
    playerButtonEl.classList.toggle("yt-tts-active", Boolean(settings.enabled));
    playerButtonEl.setAttribute("aria-pressed", settings.enabled ? "true" : "false");
    playerButtonEl.setAttribute("aria-label", tr("playerBtnAria"));
    playerButtonEl.title = settings.enabled
      ? tr("playerBtnTitleOn")
      : tr("playerBtnTitleOff");
  }

  function updateOverlay(
    text,
    rateUsed = currentRateDisplay,
    originalText = "",
    { smartBoosted = false } = {}
  ) {
    if (!overlayEl || !overlayTextEl || !overlayBadgeEl) return;

    if (!settings.enabled || !settings.showOverlay) {
      if (!speechEngine.needsUserUnlock) {
        overlayEl.style.display = "none";
        return;
      }
    }

    const clean = (text || "").trim();
    if (!clean && !speechEngine.needsUserUnlock) {
      overlayEl.style.display = "none";
      return;
    }

    lastDisplayedMainText = clean;
    lastDisplayedOriginalText = (originalText || "").trim();
    lastDisplayedSmartBoosted = Boolean(smartBoosted);

    const modeTag = settings.speedMode === "auto" ? "AUTO" : "MANUAL";
    const rateText = `${Number(rateUsed || 1).toFixed(2)}x`;
    const smartTag = lastDisplayedSmartBoosted ? " ⚡" : "";
    const langPair =
      sourceLang && getLangBase(sourceLang) !== getLangBase(settings.targetLang)
        ? ` · ${getLangBase(sourceLang).toUpperCase()} → ${getLangBase(settings.targetLang).toUpperCase()}`
        : ` · ${getLangBase(settings.targetLang).toUpperCase()}`;

    overlayBadgeEl.textContent = `${modeTag} ${rateText}${smartTag}${langPair}`;
    overlayTextEl.textContent = clean;

    if (overlayOriginalEl) {
      const showOrig =
        Boolean(settings.showOriginalText) &&
        Boolean(lastDisplayedOriginalText) &&
        lastDisplayedOriginalText.toLowerCase() !== clean.toLowerCase();
      overlayOriginalEl.textContent = showOrig ? lastDisplayedOriginalText : "";
      overlayOriginalEl.style.display = showOrig ? "block" : "none";
    }

    if (overlayUnlockBtn) {
      overlayUnlockBtn.textContent = tr("unlockAudioBtn");
      overlayUnlockBtn.style.display = speechEngine.needsUserUnlock
        ? "inline-flex"
        : "none";
    }
    applyOverlayStyles();
    overlayEl.style.display = "flex";
  }

  function hideOverlay() {
    lastDisplayedMainText = "";
    lastDisplayedOriginalText = "";
    lastDisplayedSmartBoosted = false;
    if (overlayEl) {
      overlayEl.style.display = "none";
    }
  }

  async function toggleEnabled(forceState) {
    const nextEnabled =
      typeof forceState === "boolean" ? forceState : !settings.enabled;
    settings.enabled = nextEnabled;
    updateButtonVisualState();

    try {
      await chrome.storage.sync.set({ enabled: nextEnabled });
    } catch {
      // Ignore storage error
    }

    onEnabledStateChanged();
  }

  function onEnabledStateChanged() {
    updateButtonVisualState();
    if (!settings.enabled) {
      timedQueue = [];
      chainedCueIndices.clear();
      lastSmartBoosted = false;
      lastQueuedCueIndex = -1;
      speechEngine.lastSpeechAudioEndMs = 0;
      speechEngine.cancel();
      duckingManager.restoreImmediate();
      domQueue = [];
      hideOverlay();
      return;
    }

    speechEngine.unlock();
    const vid = getVideoId();
    if (vid) {
      if (captionMode === "none" || vid !== currentVideoId) {
        loadCaptionsForVideo(vid);
      } else if (captionMode === "dom") {
        startDomFallback();
      }
      timedQueue = [];
      lastQueuedCueIndex = -1;
      lastSpokenCueIndex = -1;
      startSyncLoop();
    }
  }

  // --- Caption Loading (3 Tiers) ---
  function getTrackKey(t) {
    if (!t) return "";
    if (t.vssId) return String(t.vssId);
    const kindTag = t.kind === "asr" ? "asr" : "man";
    const langTag = (t.languageCode || "").toLowerCase();
    const nameTag = (t.name || "").trim();
    return `${kindTag}:${langTag}:${nameTag}`;
  }

  function normalizeTracksList(rawTracks) {
    if (!Array.isArray(rawTracks)) return [];
    const seen = new Set();
    const list = [];
    for (const t of rawTracks) {
      if (!t) continue;
      const key = getTrackKey(t);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({
        key,
        vssId: t.vssId || "",
        languageCode: t.languageCode || "",
        kind: t.kind || "",
        name: t.name || t.languageCode || "",
        baseUrl: t.baseUrl || "",
        isTranslatable: Boolean(t.isTranslatable)
      });
    }
    return list;
  }

  function getPublicTracksSummary() {
    return availableTracks.map(({ key, languageCode, kind, name }) => ({
      key,
      languageCode,
      kind,
      name
    }));
  }

  async function refreshAvailableTracks(videoId) {
    if (!videoId) return [];
    try {
      const res = await callBridge("GET_PLAYER_TRACKS", { videoId });
      if (res?.ok && Array.isArray(res.tracks) && res.tracks.length > 0 && videoId === getVideoId()) {
        availableTracks = normalizeTracksList(res.tracks);
        if (selectedTrackKey !== "auto" && !availableTracks.some((t) => t.key === selectedTrackKey)) {
          selectedTrackKey = "auto";
        }
        return availableTracks;
      }
    } catch {
      // Ignore track fetch errors
    }
    return availableTracks;
  }

  function selectBestTrack(tracks, targetLang) {
    if (!Array.isArray(tracks) || tracks.length === 0) return null;
    const targetLower = (targetLang || "es").toLowerCase();
    const targetBase = getLangBase(targetLower);

    const exactManual = tracks.find(
      (t) => t.kind !== "asr" && t.languageCode?.toLowerCase() === targetLower
    );
    if (exactManual) return { track: exactManual, matchesTarget: true };

    const baseManual = tracks.find(
      (t) => t.kind !== "asr" && getLangBase(t.languageCode) === targetBase
    );
    if (baseManual) return { track: baseManual, matchesTarget: true };

    const exactAsr = tracks.find(
      (t) => t.kind === "asr" && t.languageCode?.toLowerCase() === targetLower
    );
    if (exactAsr) return { track: exactAsr, matchesTarget: true };

    const baseAsr = tracks.find(
      (t) => t.kind === "asr" && getLangBase(t.languageCode) === targetBase
    );
    if (baseAsr) return { track: baseAsr, matchesTarget: true };

    const anyManual = tracks.find((t) => t.kind !== "asr");
    if (anyManual) return { track: anyManual, matchesTarget: false };

    return { track: tracks[0], matchesTarget: false };
  }

  function applyTimedCues(parsedCues, langCode, requiresTranslation) {
    cues = Engine.mergeCues(parsedCues);
    sourceLang = langCode || "";
    needsTranslation = Boolean(requiresTranslation);
    captionMode = cues.length > 0 ? "timed" : "none";
    noCaptionsDetected = false;
    timedQueue = [];
    chainedCueIndices.clear();
    lastSmartBoosted = false;
    lastQueuedCueIndex = -1;
    lastSpokenCueIndex = -1;
    activeCueIndex = -1;
    translatingIndices.clear();
    stopDomFallback();

    if (cues.length > 0 && settings.enabled) {
      const time = attachedVideo ? attachedVideo.currentTime : 0;
      pretranslateAroundTime(time);
    }
  }

  async function tryFetchTrackCues(url) {
    const res = await callBridge("FETCH_TIMEDTEXT", { url });
    if (!res?.ok || !res.body) return [];
    const raw = Engine.parseTimedText(res.body);
    return Engine.mergeCues(raw);
  }

  function inspectUrlLanguage(rawUrl) {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      const tlang = parsed.searchParams.get("tlang") || "";
      const lang = parsed.searchParams.get("lang") || "";
      const kind = parsed.searchParams.get("kind") || "";
      return { tlang, lang, kind };
    } catch {
      return { tlang: "", lang: "", kind: "" };
    }
  }

  async function handleInterceptedTimedText(msg) {
    const vid = getVideoId();
    if (!vid || msg.videoId !== vid) return;
    if (msg.url && msg.url === lastInterceptedUrl && captionMode === "timed" && cues.length > 0) {
      return;
    }

    const { tlang, lang, kind } = inspectUrlLanguage(msg.url);
    const effectiveLang = tlang || lang;

    if (selectedTrackKey !== "auto" && availableTracks.length > 0) {
      const chosen = availableTracks.find((t) => t.key === selectedTrackKey);
      if (chosen) {
        const chosenBase = getLangBase(chosen.languageCode);
        const msgBase = getLangBase(lang || effectiveLang);
        const kindMismatch = chosen.kind === "asr" && kind && kind !== "asr";
        if (
          (msgBase && chosenBase && msgBase !== chosenBase) ||
          kindMismatch
        ) {
          if (captionMode === "timed" && cues.length > 0 && activeTrackKey === chosen.key) {
            return;
          }
        }
        activeTrackKey = chosen.key;
        activeTrackName = chosen.name;
      }
    } else if (availableTracks.length > 0) {
      const msgBase = getLangBase(lang || effectiveLang);
      const match =
        availableTracks.find(
          (t) => getLangBase(t.languageCode) === msgBase && (kind === "asr" ? t.kind === "asr" : t.kind !== "asr")
        ) || availableTracks.find((t) => getLangBase(t.languageCode) === msgBase);
      if (match) {
        activeTrackKey = match.key;
        activeTrackName = match.name;
      }
    } else {
      refreshAvailableTracks(vid);
    }

    const parsed = Engine.parseTimedText(msg.body);
    const merged = Engine.mergeCues(parsed);
    if (merged.length === 0) return;

    lastInterceptedUrl = msg.url || "";
    const targetBase = getLangBase(settings.targetLang);
    const effectiveBase = getLangBase(effectiveLang);
    const requiresTrans = effectiveBase ? effectiveBase !== targetBase : true;

    applyTimedCues(merged, effectiveLang || lang, requiresTrans);
  }

  async function loadCaptionsForVideo(videoId, { forceTrackFetch = false } = {}) {
    const gen = ++loadGeneration;
    if (!videoId) return;
    activeLoadVideoId = videoId;

    try {
      const tryApplyIntercepted = (entry) => {
        if (!entry?.body) return false;
        const parsed = Engine.parseTimedText(entry.body);
        if (parsed.length === 0) return false;
        lastInterceptedUrl = entry.url || "";
        const { tlang, lang } = inspectUrlLanguage(entry.url);
        const effectiveLang = tlang || lang;
        const targetBase = getLangBase(settings.targetLang);
        const effectiveBase = getLangBase(effectiveLang);
        applyTimedCues(
          parsed,
          effectiveLang,
          effectiveBase ? effectiveBase !== targetBase : true
        );
        return true;
      };

      // Step 1: Instant intercepted network cache (only in Auto mode when not switching tracks)
      if (selectedTrackKey === "auto" && !forceTrackFetch) {
        const intercepted = await callBridge("GET_INTERCEPTED", { videoId });
        if (gen !== loadGeneration || getVideoId() !== videoId) return;
        if (intercepted?.ok && tryApplyIntercepted(intercepted.entry)) {
          refreshAvailableTracks(videoId);
          return;
        }
      }

      // Step 2: Poll player tracks & intercepted cache (allows SPA navigation up to ~4.8s)
      let tracks = [];
      for (let attempt = 0; attempt < 12; attempt++) {
        if (gen !== loadGeneration || getVideoId() !== videoId) return;
        if (captionMode === "timed" && cues.length > 0 && !forceTrackFetch) return;

        if (selectedTrackKey === "auto" && !forceTrackFetch) {
          const lateIntercepted = await callBridge("GET_INTERCEPTED", { videoId });
          if (gen !== loadGeneration || getVideoId() !== videoId) return;
          if (lateIntercepted?.ok && tryApplyIntercepted(lateIntercepted.entry)) {
            refreshAvailableTracks(videoId);
            return;
          }
        }

        const res = await callBridge("GET_PLAYER_TRACKS", { videoId });
        if (res?.ok && Array.isArray(res.tracks) && res.tracks.length > 0) {
          tracks = normalizeTracksList(res.tracks);
          availableTracks = tracks;
          if (selectedTrackKey !== "auto" && !tracks.some((t) => t.key === selectedTrackKey)) {
            selectedTrackKey = "auto";
          }
          break;
        }
        await sleep(400);
      }

      if (gen !== loadGeneration || getVideoId() !== videoId) return;

      if (tracks.length > 0) {
        let picked = null;
        if (selectedTrackKey !== "auto") {
          const manualTrack = tracks.find((t) => t.key === selectedTrackKey);
          if (manualTrack) {
            picked = {
              track: manualTrack,
              matchesTarget: getLangBase(manualTrack.languageCode) === getLangBase(settings.targetLang),
              isManualChoice: true
            };
          }
        }
        if (!picked) {
          picked = selectBestTrack(tracks, settings.targetLang);
        }

        if (picked && picked.track?.baseUrl) {
          const { track, matchesTarget, isManualChoice } = picked;
          const targetBase = getLangBase(settings.targetLang);
          activeTrackKey = track.key;
          activeTrackName = track.name;

          // In Auto mode, try YouTube's built-in translation param if translatable & needed
          if (!isManualChoice && !matchesTarget && track.isTranslatable) {
            const translatedUrl = appendUrlParams(track.baseUrl, {
              tlang: settings.targetLang,
              fmt: "json3"
            });
            const ytTranslatedCues = await tryFetchTrackCues(translatedUrl);
            if (gen !== loadGeneration || getVideoId() !== videoId) return;
            if (ytTranslatedCues.length > 0) {
              applyTimedCues(ytTranslatedCues, track.languageCode, false);
              return;
            }
          }

          // Fetch chosen/original track & translate via background service worker if needed
          const origUrl = appendUrlParams(track.baseUrl, { fmt: "json3" });
          const origCues = await tryFetchTrackCues(origUrl);
          if (gen !== loadGeneration || getVideoId() !== videoId) return;
          if (origCues.length > 0) {
            const srcBase = getLangBase(track.languageCode);
            applyTimedCues(origCues, track.languageCode, srcBase !== targetBase);
            return;
          }

          if (isManualChoice && !matchesTarget && track.isTranslatable) {
            const translatedUrl = appendUrlParams(track.baseUrl, {
              tlang: settings.targetLang,
              fmt: "json3"
            });
            const ytTranslatedCues = await tryFetchTrackCues(translatedUrl);
            if (gen !== loadGeneration || getVideoId() !== videoId) return;
            if (ytTranslatedCues.length > 0) {
              applyTimedCues(ytTranslatedCues, track.languageCode, false);
              return;
            }
          }
        }
      }

      // Step 3: Prompt YouTube's own player to load timedtext (with live pot token), then DOM fallback
      if (settings.enabled || forceTrackFetch) {
        const chosenTrack =
          selectedTrackKey !== "auto"
            ? availableTracks.find((t) => t.key === selectedTrackKey) || null
            : null;
        await callBridge("TRIGGER_CAPTIONS_LOAD", {
          videoId,
          targetLang: settings.targetLang,
          preferredTrack: chosenTrack
            ? {
                vssId: chosenTrack.vssId,
                languageCode: chosenTrack.languageCode,
                kind: chosenTrack.kind,
                name: chosenTrack.name
              }
            : null
        });
        if (gen !== loadGeneration || getVideoId() !== videoId) return;

        tryEnableYouTubeCC(videoId);

        // Wait up to 1800ms for TIMEDTEXT_INTERCEPTED to arrive from YouTube's player
        for (let i = 0; i < 9; i++) {
          await sleep(200);
          if (gen !== loadGeneration || getVideoId() !== videoId) return;
          if (captionMode === "timed" && cues.length > 0) {
            return;
          }
        }

        if (tracks.length === 0) {
          noCaptionsDetected = true;
        }
        if (settings.enabled) {
          startDomFallback();
        }
      } else {
        captionMode = "none";
        noCaptionsDetected = tracks.length === 0;
      }
    } finally {
      if (gen === loadGeneration) {
        activeLoadVideoId = "";
      }
    }
  }

  // --- Tier 3: DOM Fallback ---
  function tryEnableYouTubeCC(videoId) {
    if (autoClickedCCForVideoId === videoId) return;
    const ccBtn = document.querySelector(".ytp-subtitles-button");
    if (ccBtn && ccBtn.getAttribute("aria-pressed") === "false") {
      autoClickedCCForVideoId = videoId;
      ccBtn.click();
    }
  }

  function readDomCaptionText() {
    const segments = document.querySelectorAll(
      "#movie_player .ytp-caption-segment"
    );
    if (!segments || segments.length === 0) return "";
    const parts = [];
    segments.forEach((seg) => {
      const t = Engine.cleanCaptionText(seg.textContent || "");
      if (t) parts.push(t);
    });
    return Engine.cleanCaptionText(parts.join(" "));
  }

  function startDomFallback() {
    if (captionMode === "timed" && cues.length > 0) return;
    captionMode = "dom";
    const vid = getVideoId();
    if (vid) {
      tryEnableYouTubeCC(vid);
    }

    if (domObserver) return;
    const targetRoot =
      document.getElementById("movie_player") ||
      document.body;

    if (!targetRoot) return;

    const handleMutation = () => {
      if (!settings.enabled || captionMode !== "dom") return;
      if (!attachedVideo || attachedVideo.paused) return;

      const currentText = readDomCaptionText();
      if (!currentText) return;

      const delta = Engine.extractDomDelta(domLastSeenText, currentText);
      if (!delta) return;

      const endsSentence = /[.?!。？！…]$/.test(delta);
      if (domDebounceTimer) clearTimeout(domDebounceTimer);

      const commitDelta = () => {
        const latestText = readDomCaptionText();
        const finalDelta = Engine.extractDomDelta(domLastSeenText, latestText);
        if (!finalDelta) return;
        domLastSeenText = latestText;
        enqueueDomPhrase(finalDelta);
      };

      if (endsSentence && delta.length >= 10) {
        commitDelta();
      } else {
        domDebounceTimer = setTimeout(commitDelta, 320);
      }
    };

    domObserver = new MutationObserver(handleMutation);
    domObserver.observe(targetRoot, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  function stopDomFallback() {
    if (domObserver) {
      domObserver.disconnect();
      domObserver = null;
    }
    if (domDebounceTimer) {
      clearTimeout(domDebounceTimer);
      domDebounceTimer = null;
    }
    domLastSeenText = "";
    domQueue = [];
    domProcessing = false;
  }

  async function enqueueDomPhrase(rawText) {
    if (!settings.enabled || captionMode !== "dom") return;

    let spokenText = rawText;
    const targetBase = getLangBase(settings.targetLang);
    const srcBase = getLangBase(sourceLang);
    if (!srcBase || srcBase !== targetBase) {
      const res = await sendBackgroundMessage({
        type: "TRANSLATE_TEXT",
        text: rawText,
        targetLang: settings.targetLang
      });
      if (res?.ok && res.translatedText) {
        spokenText = res.translatedText;
        if (res.detectedLang) {
          sourceLang = res.detectedLang;
        }
      }
    }

    if (!settings.enabled || captionMode !== "dom") return;
    domQueue.push({ text: spokenText, originalText: rawText });
    // Cap backlog to 3 items so live dubbing never drifts far behind
    while (domQueue.length > 3) {
      domQueue.shift();
    }
    processDomQueue();
  }

  async function processDomQueue() {
    if (domProcessing) return;
    domProcessing = true;

    try {
      while (
        domQueue.length > 0 &&
        settings.enabled &&
        captionMode === "dom" &&
        attachedVideo &&
        !attachedVideo.paused
      ) {
        const item = domQueue.shift();
        const nextText = typeof item === "string" ? item : item?.text || "";
        const origText = typeof item === "string" ? "" : item?.originalText || "";
        if (!nextText) continue;

        let rate =
          settings.speedMode === "auto"
            ? adaptiveSpeed.computeLiveRate({
                text: nextText,
                nowMs: Date.now(),
                queueLength: domQueue.length,
                playbackRate: attachedVideo.playbackRate || 1.0,
                minRate: settings.autoMinRate,
                maxRate: settings.autoMaxRate
              })
            : settings.manualRate;

        const isChained =
          domQueue.length > 0 ||
          (speechEngine.lastSpeechAudioEndMs > 0 &&
            performance.now() - speechEngine.lastSpeechAudioEndMs <= 450);
        const targetChainRate = settings.smartChainRate === 2.5 ? 2.5 : 3.0;
        let smartBoosted = false;
        if (settings.smartChainBoost && isChained && rate < targetChainRate) {
          rate = targetChainRate;
          smartBoosted = true;
        }
        lastSmartBoosted = smartBoosted;

        const vidAtStart = currentVideoId;
        const canProceed = await waitForSubtitlePause(vidAtStart);
        if (!canProceed) break;

        currentRateDisplay = rate;
        updateOverlay(nextText, rate, origText, { smartBoosted });

        await speechEngine.speak(nextText, {
          rate,
          volume: settings.ttsVolume,
          pitch: settings.pitch,
          pauseSec: settings.subtitlePauseSec,
          targetLang: settings.targetLang,
          voiceURI: settings.voiceURI,
          onStart: () => {
            duckingManager.duck(settings.duckLevel);
          },
          onEnd: () => {
            if (domQueue.length === 0) {
              duckingManager.scheduleRestore(
                Math.max(450, Math.round(settings.subtitlePauseSec * 1000) + 150)
              );
            }
          },
          onUnlockNeeded: () => {
            updateOverlay(nextText, rate, origText, { smartBoosted });
          }
        });
      }
    } finally {
      domProcessing = false;
      if (domQueue.length === 0 && !speechEngine.speaking) {
        duckingManager.scheduleRestore(
          Math.max(450, Math.round(settings.subtitlePauseSec * 1000) + 150)
        );
      }
    }
  }

  // --- Lookahead Translation (Timed Mode) ---
  function findCueIndexAtTime(timeSec) {
    if (cues.length === 0) return -1;
    // Binary search for last cue with start <= timeSec + 0.15
    let lo = 0;
    let hi = cues.length - 1;
    let candidate = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].start <= timeSec + 0.15) {
        candidate = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (candidate !== -1 && timeSec <= cues[candidate].end + 0.05) {
      return candidate;
    }
    return -1;
  }

  function findNextCueIndexFromTime(timeSec) {
    for (let i = 0; i < cues.length; i++) {
      if (cues[i].end >= timeSec) return i;
    }
    return cues.length;
  }

  async function pretranslateAroundTime(timeSec) {
    if (!needsTranslation || cues.length === 0) return;
    const startIdx = Math.max(0, findNextCueIndexFromTime(timeSec));
    await pretranslateFromIndex(startIdx);
  }

  async function pretranslateFromIndex(startIdx) {
    if (!needsTranslation || cues.length === 0) return;
    const batchSize = 10;
    const endIdx = Math.min(cues.length, startIdx + batchSize);
    const indicesToTranslate = [];

    for (let i = startIdx; i < endIdx; i++) {
      if (!cues[i].translatedText && !translatingIndices.has(i)) {
        indicesToTranslate.push(i);
        translatingIndices.add(i);
      }
    }

    if (indicesToTranslate.length === 0) return;

    const texts = indicesToTranslate.map((idx) => cues[idx].text);
    const targetAtRequest = settings.targetLang;
    const vidAtRequest = currentVideoId;

    const res = await sendBackgroundMessage({
      type: "TRANSLATE_BATCH",
      texts,
      targetLang: targetAtRequest
    });

    for (const idx of indicesToTranslate) {
      translatingIndices.delete(idx);
    }

    if (
      vidAtRequest !== currentVideoId ||
      targetAtRequest !== settings.targetLang
    ) {
      return;
    }

    if (res?.ok && Array.isArray(res.translations)) {
      for (let j = 0; j < indicesToTranslate.length; j++) {
        const idx = indicesToTranslate[j];
        if (cues[idx]) {
          cues[idx].translatedText = res.translations[j] || cues[idx].text;
        }
      }
      if (res.detectedLang && !sourceLang) {
        sourceLang = res.detectedLang;
      }
    }
  }

  async function ensureCueTranslated(index) {
    const cue = cues[index];
    if (!cue) return "";
    if (!needsTranslation) return cue.text;
    if (cue.translatedText) return cue.translatedText;

    if (!translatingIndices.has(index)) {
      translatingIndices.add(index);
      const targetAtRequest = settings.targetLang;
      const vidAtRequest = currentVideoId;

      const res = await sendBackgroundMessage({
        type: "TRANSLATE_TEXT",
        text: cue.text,
        targetLang: targetAtRequest
      });

      translatingIndices.delete(index);
      if (
        vidAtRequest === currentVideoId &&
        targetAtRequest === settings.targetLang &&
        cues[index]
      ) {
        cues[index].translatedText =
          res?.ok && res.translatedText ? res.translatedText : cue.text;
        if (res?.detectedLang && !sourceLang) {
          sourceLang = res.detectedLang;
        }
      }
      return cues[index]?.translatedText || cue.text;
    }

    // Wait briefly if already in flight via batch
    for (let i = 0; i < 15; i++) {
      await sleep(80);
      if (cue.translatedText) return cue.translatedText;
    }
    return cue.text;
  }

  async function waitForSubtitlePause(vidAtStart) {
    if (speechEngine.lastSpeechAudioEndMs <= 0) {
      return true;
    }
    const targetEndMs =
      speechEngine.lastSpeechAudioEndMs + Math.round(settings.subtitlePauseSec * 1000);
    while (performance.now() < targetEndMs - 20) {
      if (
        !settings.enabled ||
        vidAtStart !== currentVideoId ||
        !attachedVideo ||
        attachedVideo.paused ||
        attachedVideo.ended ||
        speechEngine.needsUserUnlock
      ) {
        return false;
      }
      await sleep(Math.min(40, Math.max(10, targetEndMs - performance.now())));
    }
    return true;
  }

  // --- Timed Sync Loop (Non-interrupting Sequential Queue) ---
  function syncTick() {
    if (!settings.enabled || !attachedVideo) return;
    if (attachedVideo.paused || attachedVideo.ended) return;
    if (captionMode !== "timed" || cues.length === 0) return;
    if (speechEngine.needsUserUnlock) return;

    const currentTime = attachedVideo.currentTime;
    const idx = findCueIndexAtTime(currentTime);
    if (idx === -1) {
      if (!speechEngine.speaking && !timedQueueProcessing && timedQueue.length === 0) {
        hideOverlay();
      }
      return;
    }

    const isBusy = speechEngine.speaking || timedQueueProcessing || timedQueue.length > 0;
    if (lastQueuedCueIndex === -1) {
      timedQueue.push(idx);
      if (isBusy) {
        chainedCueIndices.add(idx);
      }
      lastQueuedCueIndex = idx;
    } else if (idx > lastQueuedCueIndex) {
      if (idx - lastQueuedCueIndex > 3) {
        timedQueue = [idx];
        chainedCueIndices.clear();
        if (isBusy) {
          chainedCueIndices.add(idx);
        }
      } else {
        for (let q = lastQueuedCueIndex + 1; q <= idx; q++) {
          timedQueue.push(q);
          if (isBusy || timedQueue.length > 1) {
            chainedCueIndices.add(q);
          }
        }
      }
      lastQueuedCueIndex = idx;
      while (timedQueue.length > 3) {
        timedQueue.shift();
      }
    } else {
      return;
    }

    pretranslateFromIndex(idx + 1);
    processTimedQueue();
  }

  async function processTimedQueue() {
    if (timedQueueProcessing) return;
    timedQueueProcessing = true;

    try {
      while (
        timedQueue.length > 0 &&
        settings.enabled &&
        captionMode === "timed" &&
        attachedVideo &&
        !attachedVideo.paused &&
        !attachedVideo.ended &&
        !speechEngine.needsUserUnlock
      ) {
        const idx = timedQueue.shift();
        const cue = cues[idx];
        if (!cue) continue;

        // Drop only genuinely stale unspoken cues when a newer cue is already waiting
        if (timedQueue.length > 0 && attachedVideo.currentTime > cue.end + 5.5) {
          continue;
        }

        const prevIdx = lastSpokenCueIndex;
        activeCueIndex = idx;
        lastSpokenCueIndex = idx;
        const vidAtStart = currentVideoId;

        pretranslateFromIndex(idx + 1);

        const textToSpeak = await ensureCueTranslated(idx);
        if (
          vidAtStart !== currentVideoId ||
          activeCueIndex !== idx ||
          !settings.enabled ||
          !attachedVideo ||
          attachedVideo.paused ||
          captionMode !== "timed"
        ) {
          break;
        }

        const wasQueuedWhileBusy = chainedCueIndices.has(idx);
        chainedCueIndices.delete(idx);
        const hasBacklog = timedQueue.length > 0;
        const prevCueText =
          prevIdx >= 0 && cues[prevIdx]
            ? cues[prevIdx].translatedText || cues[prevIdx].text || ""
            : "";
        const rapidShortFollowUp =
          speechEngine.lastSpeechAudioEndMs > 0 &&
          performance.now() - speechEngine.lastSpeechAudioEndMs <= 450 &&
          prevIdx === idx - 1 &&
          prevCueText.length <= 28;
        const isChained = wasQueuedWhileBusy || hasBacklog || rapidShortFollowUp;

        const nextCue = cues[idx + 1];
        let rate =
          settings.speedMode === "auto"
            ? adaptiveSpeed.computeTimedRate({
                text: textToSpeak,
                cueStart: cue.start,
                cueEnd: cue.end,
                nextCueStart: nextCue ? nextCue.start : null,
                currentTime: attachedVideo.currentTime,
                playbackRate: attachedVideo.playbackRate || 1.0,
                minRate: settings.autoMinRate,
                maxRate: settings.autoMaxRate
              })
            : settings.manualRate;

        const targetChainRate = settings.smartChainRate === 2.5 ? 2.5 : 3.0;
        let smartBoosted = false;
        if (settings.smartChainBoost && isChained && rate < targetChainRate) {
          rate = targetChainRate;
          smartBoosted = true;
        }
        lastSmartBoosted = smartBoosted;

        const canProceed = await waitForSubtitlePause(vidAtStart);
        if (!canProceed || activeCueIndex !== idx) {
          break;
        }

        currentRateDisplay = rate;
        updateOverlay(textToSpeak, rate, cue.text, { smartBoosted });

        const speakRes = await speechEngine.speak(textToSpeak, {
          rate,
          volume: settings.ttsVolume,
          pitch: settings.pitch,
          pauseSec: settings.subtitlePauseSec,
          targetLang: settings.targetLang,
          voiceURI: settings.voiceURI,
          onStart: () => {
            duckingManager.duck(settings.duckLevel);
          },
          onEnd: () => {
            if (activeCueIndex === idx && timedQueue.length === 0) {
              duckingManager.scheduleRestore(
                Math.max(450, Math.round(settings.subtitlePauseSec * 1000) + 150)
              );
            }
          },
          onUnlockNeeded: () => {
            updateOverlay(textToSpeak, rate, cue.text, { smartBoosted });
          }
        });

        if (speakRes?.error === "not-allowed") {
          timedQueue.unshift(idx);
          break;
        }
        if (speakRes?.interrupted) {
          break;
        }
      }
    } finally {
      timedQueueProcessing = false;
      if (timedQueue.length === 0 && !speechEngine.speaking) {
        duckingManager.scheduleRestore(
          Math.max(450, Math.round(settings.subtitlePauseSec * 1000) + 150)
        );
      }
    }
  }

  function startSyncLoop() {
    if (syncIntervalId) return;
    syncIntervalId = setInterval(syncTick, 80);
  }

  function stopSyncLoop() {
    if (syncIntervalId) {
      clearInterval(syncIntervalId);
      syncIntervalId = null;
    }
  }

  // --- Video Element Attachment ---
  function attachToVideo(videoEl) {
    if (attachedVideo === videoEl) return;

    if (attachedVideo) {
      attachedVideo.removeEventListener("play", onVideoPlay);
      attachedVideo.removeEventListener("pause", onVideoPause);
      attachedVideo.removeEventListener("ended", onVideoPause);
      attachedVideo.removeEventListener("seeking", onVideoSeek);
      attachedVideo.removeEventListener("seeked", onVideoSeek);
      attachedVideo.removeEventListener("ratechange", onVideoRateChange);
      attachedVideo.removeEventListener("volumechange", onVideoVolumeChange);
    }

    attachedVideo = videoEl;
    duckingManager.attachVideo(videoEl);

    if (!videoEl) return;

    videoEl.addEventListener("play", onVideoPlay);
    videoEl.addEventListener("pause", onVideoPause);
    videoEl.addEventListener("ended", onVideoPause);
    videoEl.addEventListener("seeking", onVideoSeek);
    videoEl.addEventListener("seeked", onVideoSeek);
    videoEl.addEventListener("ratechange", onVideoRateChange);
    videoEl.addEventListener("volumechange", onVideoVolumeChange);
  }

  function onVideoPlay() {
    if (!settings.enabled) return;
    startSyncLoop();
    if (captionMode === "timed") {
      processTimedQueue();
    } else if (captionMode === "dom") {
      startDomFallback();
    }
  }

  function onVideoPause() {
    const wasActive = speechEngine.speaking || timedQueueProcessing;
    timedQueue = [];
    chainedCueIndices.clear();
    lastSmartBoosted = false;
    speechEngine.lastSpeechAudioEndMs = 0;
    speechEngine.cancel();
    duckingManager.restoreImmediate();
    domQueue = [];
    if (wasActive && activeCueIndex >= 0) {
      lastQueuedCueIndex = activeCueIndex - 1;
    }
    hideOverlay();
  }

  function onVideoSeek() {
    timedQueue = [];
    chainedCueIndices.clear();
    lastSmartBoosted = false;
    speechEngine.lastSpeechAudioEndMs = 0;
    speechEngine.cancel();
    duckingManager.restoreImmediate();
    domQueue = [];
    domLastSeenText = "";
    lastQueuedCueIndex = -1;
    lastSpokenCueIndex = -1;
    activeCueIndex = -1;
    adaptiveSpeed.reset();
    if (settings.enabled && attachedVideo && captionMode === "timed") {
      pretranslateAroundTime(attachedVideo.currentTime);
    }
  }

  function onVideoRateChange() {
    adaptiveSpeed.reset();
  }

  function onVideoVolumeChange() {
    duckingManager.onUserVolumeChange();
  }

  function ensureVideoElement() {
    const videoEl =
      document.querySelector("#movie_player video.html5-main-video") ||
      document.querySelector("video.html5-main-video") ||
      document.querySelector("video");
    if (videoEl) {
      attachToVideo(videoEl);
    }
  }

  // --- SPA Navigation Handling ---
  function handleNavigation() {
    ensurePlayerUI();
    ensureVideoElement();

    const vid = getVideoId();
    if (!vid) {
      currentVideoId = "";
      cues = [];
      captionMode = "none";
      availableTracks = [];
      selectedTrackKey = "auto";
      activeTrackKey = "";
      activeTrackName = "";
      lastInterceptedUrl = "";
      noCaptionsDetected = false;
      timedQueue = [];
      chainedCueIndices.clear();
      lastSmartBoosted = false;
      lastQueuedCueIndex = -1;
      lastSpokenCueIndex = -1;
      activeCueIndex = -1;
      speechEngine.lastSpeechAudioEndMs = 0;
      speechEngine.cancel();
      duckingManager.restoreImmediate();
      stopDomFallback();
      hideOverlay();
      return;
    }

    if (vid !== currentVideoId) {
      currentVideoId = vid;
      cues = [];
      captionMode = "none";
      sourceLang = "";
      needsTranslation = false;
      availableTracks = [];
      selectedTrackKey = "auto";
      activeTrackKey = "";
      activeTrackName = "";
      lastInterceptedUrl = "";
      noCaptionsDetected = false;
      timedQueue = [];
      chainedCueIndices.clear();
      lastSmartBoosted = false;
      lastQueuedCueIndex = -1;
      lastSpokenCueIndex = -1;
      activeCueIndex = -1;
      translatingIndices.clear();
      adaptiveSpeed.reset({ resetCalibration: false });
      speechEngine.lastSpeechAudioEndMs = 0;
      speechEngine.cancel();
      duckingManager.restoreImmediate();
      stopDomFallback();
      hideOverlay();

      loadCaptionsForVideo(vid);
      if (settings.enabled) {
        startSyncLoop();
      }
    } else if (captionMode !== "timed" && activeLoadVideoId !== vid) {
      loadCaptionsForVideo(vid);
    }
  }

  // --- Settings & Messaging ---
  async function loadSettings() {
    try {
      const stored = await chrome.storage.sync.get(null);
      settings = normalizeSettings(stored);
    } catch {
      settings = { ...DEFAULT_SETTINGS };
    }
    applyOverlayStyles();
    updateButtonVisualState();
    if (settings.enabled) {
      startSyncLoop();
    }
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "sync") return;
    const prevLang = settings.targetLang;
    const prevVoice = settings.voiceURI;
    const prevEnabled = settings.enabled;

    const updated = { ...settings };
    for (const [key, change] of Object.entries(changes)) {
      if (key in DEFAULT_SETTINGS) {
        updated[key] = change.newValue;
      }
    }
    settings = normalizeSettings(updated);

    if (changes.duckVideo && !settings.duckVideo) {
      duckingManager.restoreImmediate();
    }
    if (changes.showOverlay && !settings.showOverlay) {
      hideOverlay();
    }
    if (
      changes.overlayBgOpacity ||
      changes.overlayTextOpacity ||
      changes.overlayFontSize ||
      changes.showOriginalText ||
      changes.showOverlay
    ) {
      applyOverlayStyles();
      if (settings.showOverlay && lastDisplayedMainText && settings.enabled) {
        updateOverlay(lastDisplayedMainText, currentRateDisplay, lastDisplayedOriginalText, {
          smartBoosted: lastDisplayedSmartBoosted
        });
      }
    }
    if (settings.targetLang !== prevLang || settings.voiceURI !== prevVoice) {
      adaptiveSpeed.reset({ resetCalibration: true });
    }
    if (settings.targetLang !== prevLang && currentVideoId) {
      cues.forEach((c) => {
        delete c.translatedText;
      });
      translatingIndices.clear();
      timedQueue = [];
      chainedCueIndices.clear();
      lastSmartBoosted = false;
      lastQueuedCueIndex = -1;
      lastSpokenCueIndex = -1;
      loadCaptionsForVideo(currentVideoId);
    }
    if (settings.enabled !== prevEnabled) {
      onEnabledStateChanged();
    }
    updateButtonVisualState();
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== "string") return false;

    if (message.type === "GET_STATUS") {
      sendResponse({
        ok: true,
        videoId: currentVideoId || getVideoId(),
        enabled: settings.enabled,
        captionMode,
        cueCount: cues.length,
        sourceLang,
        targetLang: settings.targetLang,
        needsTranslation,
        availableTracks: getPublicTracksSummary(),
        selectedTrackKey,
        activeTrackKey,
        activeTrackName,
        speaking: speechEngine.speaking,
        currentRate: currentRateDisplay,
        speedMode: settings.speedMode,
        subtitlePauseSec: settings.subtitlePauseSec,
        autoMinRate: settings.autoMinRate,
        autoMaxRate: settings.autoMaxRate,
        manualRate: settings.manualRate,
        smartChainBoost: settings.smartChainBoost,
        smartChainRate: settings.smartChainRate,
        lastSmartBoosted,
        needsUserUnlock: speechEngine.needsUserUnlock,
        spokenCount: speechEngine.spokenCount,
        completedCount: speechEngine.completedCount,
        interruptedCount: speechEngine.interruptedCount,
        timedQueueLength: timedQueue.length,
        lastSpokenText: speechEngine.lastSpokenText,
        lastVoiceName: speechEngine.lastVoiceName,
        lastError: speechEngine.lastError,
        noCaptionsDetected
      });
      return false;
    }

    if (message.type === "SET_SOURCE_TRACK") {
      const nextKey =
        typeof message.trackKey === "string" && message.trackKey ? message.trackKey : "auto";
      selectedTrackKey = nextKey;
      activeTrackKey = "";
      activeTrackName = "";
      cues = [];
      captionMode = "none";
      lastInterceptedUrl = "";
      timedQueue = [];
      chainedCueIndices.clear();
      lastSmartBoosted = false;
      lastQueuedCueIndex = -1;
      lastSpokenCueIndex = -1;
      activeCueIndex = -1;
      translatingIndices.clear();
      speechEngine.lastSpeechAudioEndMs = 0;
      speechEngine.cancel();
      duckingManager.restoreImmediate();
      const vid = currentVideoId || getVideoId();
      if (vid) {
        currentVideoId = vid;
        loadCaptionsForVideo(vid, { forceTrackFetch: true }).then(() => {
          sendResponse({
            ok: true,
            selectedTrackKey,
            activeTrackKey,
            activeTrackName,
            sourceLang,
            cueCount: cues.length
          });
        });
        return true;
      }
      sendResponse({ ok: true, selectedTrackKey });
      return false;
    }

    if (message.type === "RELOAD_CAPTIONS") {
      const vid = getVideoId();
      if (vid) {
        currentVideoId = vid;
        loadCaptionsForVideo(vid);
      }
      sendResponse({ ok: true });
      return false;
    }

    if (message.type === "TOGGLE_ENABLED") {
      toggleEnabled(message.enabled).then(() => {
        sendResponse({ ok: true, enabled: settings.enabled });
      });
      return true;
    }

    return false;
  });

  // --- Bootstrap ---
  window.addEventListener("yt-navigate-finish", handleNavigation);
  window.addEventListener("yt-page-data-updated", handleNavigation);
  window.addEventListener("popstate", handleNavigation);
  window.addEventListener("beforeunload", () => {
    speechEngine.cancel();
    duckingManager.restoreImmediate();
    stopSyncLoop();
  });

  document.addEventListener(
    "pointerdown",
    () => {
      if (speechEngine.needsUserUnlock) {
        speechEngine.unlock();
        if (timedQueue.length === 0) {
          lastQueuedCueIndex = -1;
          lastSpokenCueIndex = -1;
        }
        processTimedQueue();
      }
    },
    { capture: true }
  );

  let lastObservedHref = window.location.href;
  uiEnsureIntervalId = setInterval(() => {
    if (window.location.href !== lastObservedHref) {
      lastObservedHref = window.location.href;
      handleNavigation();
    } else {
      ensurePlayerUI();
      ensureVideoElement();
    }
  }, 1000);

  loadSettings().then(() => {
    handleNavigation();
  });
})();
