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

const MAX_CACHE_SIZE = 1500;
const BATCH_SEPARATOR = "⟪YT_SEP_7391⟫";
const BATCH_JOINER = `\n${BATCH_SEPARATOR}\n`;
const BATCH_SPLIT_REGEX = /\s*⟪YT_SEP_7391⟫\s*/;

const translationCache = new Map();

function getCacheKey(targetLang, text) {
  return `${targetLang}::${text}`;
}

function getCachedTranslation(targetLang, text) {
  const key = getCacheKey(targetLang, text);
  if (!translationCache.has(key)) return null;
  const entry = translationCache.get(key);
  // Refresh LRU order
  translationCache.delete(key);
  translationCache.set(key, entry);
  return entry;
}

function setCachedTranslation(targetLang, text, value) {
  const key = getCacheKey(targetLang, text);
  if (translationCache.has(key)) {
    translationCache.delete(key);
  }
  translationCache.set(key, value);
  if (translationCache.size > MAX_CACHE_SIZE) {
    const oldestKey = translationCache.keys().next().value;
    if (oldestKey !== undefined) {
      translationCache.delete(oldestKey);
    }
  }
}

async function fetchGoogleTranslate(text, targetLang) {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto` +
    `&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Translation HTTP ${response.status}`);
  }
  const data = await response.json();
  const segments = Array.isArray(data?.[0]) ? data[0] : [];
  const translatedText = segments
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
    .join("")
    .trim();
  const detectedLang = typeof data?.[2] === "string" ? data[2] : "";
  return { translatedText, detectedLang };
}

async function translateSingle(text, targetLang) {
  const clean = typeof text === "string" ? text.trim() : "";
  if (!clean) {
    return { translatedText: "", detectedLang: "" };
  }

  const cached = getCachedTranslation(targetLang, clean);
  if (cached) {
    return cached;
  }

  const result = await fetchGoogleTranslate(clean, targetLang);
  if (result.translatedText) {
    setCachedTranslation(targetLang, clean, result);
  }
  return result;
}

async function translateChunk(chunkItems, targetLang) {
  if (chunkItems.length === 1) {
    const single = await translateSingle(chunkItems[0], targetLang);
    return {
      translations: [single.translatedText || chunkItems[0]],
      detectedLang: single.detectedLang
    };
  }

  const joined = chunkItems.join(BATCH_JOINER);
  try {
    const batchResult = await fetchGoogleTranslate(joined, targetLang);
    const parts = batchResult.translatedText.split(BATCH_SPLIT_REGEX);
    if (parts.length === chunkItems.length) {
      const cleaned = parts.map((p, idx) => {
        const t = p.trim();
        const resultText = t || chunkItems[idx];
        setCachedTranslation(targetLang, chunkItems[idx], {
          translatedText: resultText,
          detectedLang: batchResult.detectedLang
        });
        return resultText;
      });
      return {
        translations: cleaned,
        detectedLang: batchResult.detectedLang
      };
    }
  } catch {
    // Fall back to parallel single calls below
  }

  const singleResults = await Promise.all(
    chunkItems.map((item) =>
      translateSingle(item, targetLang).catch(() => ({
        translatedText: item,
        detectedLang: ""
      }))
    )
  );
  const detectedLang =
    singleResults.find((r) => r.detectedLang)?.detectedLang || "";
  return {
    translations: singleResults.map((r, idx) => r.translatedText || chunkItems[idx]),
    detectedLang
  };
}

async function translateBatch(texts, targetLang) {
  const list = Array.isArray(texts) ? texts : [];
  const results = new Array(list.length).fill("");
  const uncachedIndices = [];
  let detectedLang = "";

  for (let i = 0; i < list.length; i++) {
    const raw = typeof list[i] === "string" ? list[i].trim() : "";
    if (!raw) {
      results[i] = "";
      continue;
    }
    const cached = getCachedTranslation(targetLang, raw);
    if (cached) {
      results[i] = cached.translatedText;
      if (!detectedLang && cached.detectedLang) {
        detectedLang = cached.detectedLang;
      }
    } else {
      uncachedIndices.push({ index: i, text: raw });
    }
  }

  if (uncachedIndices.length === 0) {
    return { translations: results, detectedLang };
  }

  // Group uncached items into chunks bounded by ~1800 encoded chars
  const chunks = [];
  let currentChunk = [];
  let currentEncodedLen = 0;

  for (const item of uncachedIndices) {
    const itemLen = encodeURIComponent(item.text + BATCH_JOINER).length;
    if (currentChunk.length > 0 && currentEncodedLen + itemLen > 1800) {
      chunks.push(currentChunk);
      currentChunk = [];
      currentEncodedLen = 0;
    }
    currentChunk.push(item);
    currentEncodedLen += itemLen;
  }
  if (currentChunk.length > 0) {
    chunks.push(currentChunk);
  }

  for (const chunk of chunks) {
    const chunkTexts = chunk.map((c) => c.text);
    const translated = await translateChunk(chunkTexts, targetLang);
    if (!detectedLang && translated.detectedLang) {
      detectedLang = translated.detectedLang;
    }
    for (let j = 0; j < chunk.length; j++) {
      results[chunk[j].index] = translated.translations[j];
    }
  }

  return { translations: results, detectedLang };
}

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const existing = await chrome.storage.sync.get(null);
    const merged = { ...DEFAULT_SETTINGS, ...existing };

    if ((existing.settingsVersion || 1) < 7) {
      if ((existing.settingsVersion || 1) < 6) {
        if (existing.autoMinRate !== undefined && existing.autoMinRate < 0.95) {
          merged.autoMinRate = 1.0;
        }
        if (
          existing.autoMaxRate === undefined ||
          existing.autoMaxRate === 1.45 ||
          existing.autoMaxRate === 1.7 ||
          existing.autoMaxRate > 3.0
        ) {
          merged.autoMaxRate = 2.5;
        }
        if (
          existing.subtitlePauseSec === undefined ||
          existing.subtitlePauseSec === 0.5 ||
          existing.subtitlePauseSec === 0.1
        ) {
          merged.subtitlePauseSec = 0.05;
        }
        if (existing.smartChainBoost === undefined) {
          merged.smartChainBoost = true;
        }
      }
      if (existing.smartChainRate === undefined) {
        merged.smartChainRate = 3.0;
      }
      merged.autoMinRate = Math.max(0.85, Math.min(3.0, Number(merged.autoMinRate) || 1.0));
      merged.autoMaxRate = Math.max(1.1, Math.min(3.0, Number(merged.autoMaxRate) || 2.5));
      if (merged.autoMinRate > merged.autoMaxRate) {
        merged.autoMaxRate = Math.min(3.0, Math.max(1.1, merged.autoMinRate));
      }
      merged.manualRate = Math.max(0.75, Math.min(3.0, Number(merged.manualRate) || 1.1));
      merged.subtitlePauseSec =
        Math.round(Math.max(0.05, Math.min(2.0, Number(merged.subtitlePauseSec ?? 0.05) || 0.05)) * 100) / 100;
      merged.smartChainRate = Number(merged.smartChainRate) === 2.5 ? 2.5 : 3.0;
      merged.settingsVersion = 7;
    }

    await chrome.storage.sync.set(merged);
  } catch (err) {
    console.warn("[YT-TTS] Failed to initialize default settings:", err);
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") {
    return false;
  }

  if (message.type === "TRANSLATE_TEXT") {
    const targetLang = message.targetLang || DEFAULT_SETTINGS.targetLang;
    translateSingle(message.text, targetLang)
      .then((res) => {
        sendResponse({
          ok: true,
          translatedText: res.translatedText,
          detectedLang: res.detectedLang
        });
      })
      .catch((err) => {
        sendResponse({
          ok: false,
          error: err?.message || "Translation failed"
        });
      });
    return true;
  }

  if (message.type === "TRANSLATE_BATCH") {
    const targetLang = message.targetLang || DEFAULT_SETTINGS.targetLang;
    translateBatch(message.texts, targetLang)
      .then((res) => {
        sendResponse({
          ok: true,
          translations: res.translations,
          detectedLang: res.detectedLang
        });
      })
      .catch((err) => {
        sendResponse({
          ok: false,
          error: err?.message || "Batch translation failed"
        });
      });
    return true;
  }

  return false;
});
