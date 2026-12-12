(() => {
  const ENTITY_MAP = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&apos;": "'",
    "&nbsp;": " "
  };

  function decodeHtmlEntities(str) {
    if (!str || typeof str !== "string") return "";
    return str
      .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/gi, (m) => {
        const lower = m.toLowerCase();
        return ENTITY_MAP[lower] || m;
      })
      .replace(/&#(\d+);/g, (_, num) => {
        const code = Number.parseInt(num, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : "";
      })
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
        const code = Number.parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : "";
      });
  }

  function cleanCaptionText(str) {
    if (!str || typeof str !== "string") return "";
    return decodeHtmlEntities(str)
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/\r?\n+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseJson3(rawBody) {
    const data = JSON.parse(rawBody);
    const events = Array.isArray(data?.events) ? data.events : [];
    const cues = [];

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!Array.isArray(ev?.segs) || typeof ev.tStartMs !== "number") {
        continue;
      }
      const rawText = ev.segs
        .map((seg) => (typeof seg?.utf8 === "string" ? seg.utf8 : ""))
        .join("");
      const text = cleanCaptionText(rawText);
      if (!text) continue;

      const start = Math.max(0, ev.tStartMs / 1000);
      let durSec =
        typeof ev.dDurationMs === "number" && ev.dDurationMs > 0
          ? ev.dDurationMs / 1000
          : 0;

      if (durSec <= 0) {
        const nextEv = events[i + 1];
        if (nextEv && typeof nextEv.tStartMs === "number") {
          durSec = Math.max(0.8, Math.min(5.0, nextEv.tStartMs / 1000 - start));
        } else {
          durSec = 2.5;
        }
      }

      cues.push({
        start,
        end: start + durSec,
        text
      });
    }

    cues.sort((a, b) => a.start - b.start);
    return cues;
  }

  function parseXmlTimedText(rawBody) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawBody, "text/xml");
    if (doc.querySelector("parsererror")) {
      return [];
    }

    const cues = [];
    const textNodes = doc.querySelectorAll("text");
    if (textNodes.length > 0) {
      textNodes.forEach((node) => {
        const start = Number.parseFloat(node.getAttribute("start") || "0");
        const dur = Number.parseFloat(node.getAttribute("dur") || "2.5");
        const text = cleanCaptionText(node.textContent || "");
        if (!text || !Number.isFinite(start)) return;
        const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 2.5;
        cues.push({
          start: Math.max(0, start),
          end: Math.max(0, start) + safeDur,
          text
        });
      });
    } else {
      // SRV3 <p t="" d=""> format
      const pNodes = doc.querySelectorAll("p");
      pNodes.forEach((node) => {
        const tMs = Number.parseFloat(node.getAttribute("t") || "0");
        const dMs = Number.parseFloat(node.getAttribute("d") || "2500");
        const text = cleanCaptionText(node.textContent || "");
        if (!text || !Number.isFinite(tMs)) return;
        const start = Math.max(0, tMs / 1000);
        const dur = Number.isFinite(dMs) && dMs > 0 ? dMs / 1000 : 2.5;
        cues.push({
          start,
          end: start + dur,
          text
        });
      });
    }

    cues.sort((a, b) => a.start - b.start);
    return cues;
  }

  function parseTimedText(rawBody) {
    if (!rawBody || typeof rawBody !== "string") return [];
    const trimmed = rawBody.trim();
    if (!trimmed) return [];

    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        return parseJson3(trimmed);
      } catch {
        // Try XML fallback
      }
    }

    if (trimmed.startsWith("<")) {
      try {
        return parseXmlTimedText(trimmed);
      } catch {
        return [];
      }
    }

    return [];
  }

  function stripWordOverlap(prevText, currText) {
    const prevWords = prevText.split(/\s+/).filter(Boolean);
    const currWords = currText.split(/\s+/).filter(Boolean);
    const maxOverlap = Math.min(prevWords.length, currWords.length);

    for (let len = maxOverlap; len >= 2; len--) {
      let matches = true;
      for (let i = 0; i < len; i++) {
        if (
          prevWords[prevWords.length - len + i].toLowerCase() !==
          currWords[i].toLowerCase()
        ) {
          matches = false;
          break;
        }
      }
      if (matches) {
        return currWords.slice(len).join(" ").trim();
      }
    }
    return currText;
  }

  function mergeCues(rawCues) {
    if (!Array.isArray(rawCues) || rawCues.length === 0) return [];

    const deduped = [];
    for (const raw of rawCues) {
      const text = cleanCaptionText(raw.text);
      if (!text) continue;
      const start = Math.max(0, raw.start);
      const end = Math.max(start + 0.3, raw.end);

      if (deduped.length === 0) {
        deduped.push({ start, end, text });
        continue;
      }

      const prev = deduped[deduped.length - 1];
      const prevNorm = prev.text.toLowerCase();
      const currNorm = text.toLowerCase();

      if (currNorm === prevNorm) {
        prev.end = Math.max(prev.end, end);
        continue;
      }

      // Rolling ASR cue contains previous text completely
      if (currNorm.startsWith(prevNorm) && start - prev.start < 3.5) {
        const remainder = text.slice(prev.text.length).trim();
        if (!remainder) {
          prev.end = Math.max(prev.end, end);
          continue;
        }
        deduped.push({ start, end, text: remainder });
        continue;
      }

      if (prevNorm.includes(currNorm) && end <= prev.end + 0.4) {
        continue;
      }

      const stripped = stripWordOverlap(prev.text, text);
      if (!stripped) {
        prev.end = Math.max(prev.end, end);
        continue;
      }

      deduped.push({ start, end, text: stripped });
    }

    // Merge short fragments into natural phrases
    const merged = [];
    const sentenceEndRe = /[.?!。？！…]$/;

    for (const cue of deduped) {
      if (merged.length === 0) {
        merged.push({ ...cue });
        continue;
      }

      const prev = merged[merged.length - 1];
      const gap = cue.start - prev.end;
      const combinedDuration = cue.end - prev.start;
      const combinedText = `${prev.text} ${cue.text}`.trim();

      const shouldMerge =
        gap <= 0.65 &&
        !sentenceEndRe.test(prev.text) &&
        combinedDuration <= 5.5 &&
        combinedText.length <= 135;

      if (shouldMerge) {
        prev.text = combinedText;
        prev.end = Math.max(prev.end, cue.end);
      } else {
        merged.push({ ...cue });
      }
    }

    // Ensure minimum duration & non-overlapping boundaries
    for (let i = 0; i < merged.length; i++) {
      const cue = merged[i];
      cue.end = Math.max(cue.end, cue.start + 0.6);
      if (i + 1 < merged.length) {
        const next = merged[i + 1];
        if (cue.end > next.start) {
          cue.end = Math.max(cue.start + 0.4, next.start);
        }
      }
    }

    return merged;
  }

  function extractDomDelta(prevText, currentText) {
    const prev = cleanCaptionText(prevText || "");
    const curr = cleanCaptionText(currentText || "");
    if (!curr) return "";
    if (!prev) return curr;
    if (curr === prev) return "";

    if (curr.startsWith(prev)) {
      return curr.slice(prev.length).trim();
    }

    const prevLower = prev.toLowerCase();
    const currLower = curr.toLowerCase();
    if (prevLower.includes(currLower)) {
      return "";
    }

    const prevWords = prev.split(/\s+/).filter(Boolean);
    const currWords = curr.split(/\s+/).filter(Boolean);
    const maxOverlap = Math.min(prevWords.length, currWords.length);

    for (let len = maxOverlap; len >= 1; len--) {
      let matches = true;
      for (let i = 0; i < len; i++) {
        if (
          prevWords[prevWords.length - len + i].toLowerCase() !==
          currWords[i].toLowerCase()
        ) {
          matches = false;
          break;
        }
      }
      if (matches) {
        return currWords.slice(len).join(" ").trim();
      }
    }

    return curr;
  }

  class AdaptiveSpeedController {
    constructor(options = {}) {
      this.baseCharsPerSec = options.baseCharsPerSec || 14.5;
      this.calibratedCharsPerSec = this.baseCharsPerSec;
      this.lastRate = null;
      this.recentDomEvents = [];
    }

    recordSample(charCount, elapsedSec, usedRate) {
      if (
        !Number.isFinite(charCount) ||
        !Number.isFinite(elapsedSec) ||
        !Number.isFinite(usedRate) ||
        charCount < 12 ||
        elapsedSec < 0.4 ||
        usedRate <= 0.1
      ) {
        return;
      }
      // Estimate base (1.0x) chars/sec from actual spoken duration
      const observedBaseCps = charCount / (elapsedSec * usedRate);
      if (observedBaseCps < 5 || observedBaseCps > 32) {
        return;
      }
      this.calibratedCharsPerSec =
        0.75 * this.calibratedCharsPerSec + 0.25 * observedBaseCps;
    }

    computeTimedRate({
      text,
      cueStart,
      cueEnd,
      nextCueStart,
      currentTime,
      playbackRate = 1.0,
      minRate = 1.0,
      maxRate = 1.45
    }) {
      const len = typeof text === "string" ? text.trim().length : 0;
      const estimatedBaseSec = Math.max(
        0.55,
        len / this.calibratedCharsPerSec + 0.16
      );

      const rawWindowVideoSec =
        nextCueStart != null
          ? Math.min(nextCueStart - cueStart, cueEnd - cueStart + 1.8)
          : cueEnd - cueStart;

      const lagVideoSec = Math.max(0, currentTime - cueStart);
      const safePlayback = Math.max(0.25, playbackRate || 1.0);
      const availableRealSec = Math.max(
        0.45,
        (rawWindowVideoSec - lagVideoSec) / safePlayback
      );

      const idealRaw = estimatedBaseSec / (availableRealSec * 0.92);
      const lo = Math.max(0.8, Math.min(minRate, maxRate));
      const hi = Math.min(2.0, Math.max(minRate, maxRate));
      const clampedIdeal = Math.max(lo, Math.min(hi, idealRaw));

      const smoothed =
        this.lastRate != null
          ? 0.5 * clampedIdeal + 0.5 * this.lastRate
          : clampedIdeal;

      const finalRate = Math.round(Math.max(lo, Math.min(hi, smoothed)) * 100) / 100;
      this.lastRate = finalRate;
      return finalRate;
    }

    computeLiveRate({
      text,
      nowMs = Date.now(),
      queueLength = 0,
      playbackRate = 1.0,
      minRate = 1.0,
      maxRate = 1.45
    }) {
      const len = typeof text === "string" ? text.trim().length : 0;
      this.recentDomEvents.push({ timeMs: nowMs, chars: len });

      const cutoff = nowMs - 8000;
      this.recentDomEvents = this.recentDomEvents.filter(
        (ev) => ev.timeMs >= cutoff
      );

      const totalChars = this.recentDomEvents.reduce(
        (sum, ev) => sum + ev.chars,
        0
      );
      const oldestTime =
        this.recentDomEvents.length > 0 ? this.recentDomEvents[0].timeMs : nowMs;
      const spanSec = Math.max(2.5, (nowMs - oldestTime) / 1000);
      const charsPerSec = totalChars / spanSec;

      const pacingRate = Math.max(
        charsPerSec / this.calibratedCharsPerSec,
        Math.max(0.25, playbackRate || 1.0)
      );
      const backlogBoost = 1 + Math.min(queueLength, 3) * 0.14;
      const rawRate = pacingRate * backlogBoost;

      const lo = Math.max(0.8, Math.min(minRate, maxRate));
      const hi = Math.min(2.0, Math.max(minRate, maxRate));
      const clampedIdeal = Math.max(lo, Math.min(hi, rawRate));

      const smoothed =
        this.lastRate != null
          ? 0.5 * clampedIdeal + 0.5 * this.lastRate
          : clampedIdeal;

      const finalRate = Math.round(Math.max(lo, Math.min(hi, smoothed)) * 100) / 100;
      this.lastRate = finalRate;
      return finalRate;
    }

    reset({ resetCalibration = false } = {}) {
      this.lastRate = null;
      this.recentDomEvents = [];
      if (resetCalibration) {
        this.calibratedCharsPerSec = this.baseCharsPerSec;
      }
    }
  }

  window.YTTtsEngine = {
    decodeHtmlEntities,
    cleanCaptionText,
    parseTimedText,
    mergeCues,
    extractDomDelta,
    AdaptiveSpeedController
  };
})();
