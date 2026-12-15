(() => {
  const I18n = window.YTTtsI18n;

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

  const els = {
    enabledToggle: document.getElementById("enabledToggle"),
    masterSwitchLabel: document.getElementById("masterSwitchLabel"),
    statusDot: document.getElementById("statusDot"),
    statusText: document.getElementById("statusText"),
    refreshBtn: document.getElementById("refreshBtn"),
    uiLangSelect: document.getElementById("uiLangSelect"),
    sourceTrackSelect: document.getElementById("sourceTrackSelect"),
    targetLangSelect: document.getElementById("targetLangSelect"),
    voiceSelect: document.getElementById("voiceSelect"),
    testVoiceBtn: document.getElementById("testVoiceBtn"),
    modeAutoBtn: document.getElementById("modeAutoBtn"),
    modeManualBtn: document.getElementById("modeManualBtn"),
    autoSpeedPanel: document.getElementById("autoSpeedPanel"),
    manualSpeedPanel: document.getElementById("manualSpeedPanel"),
    autoMinRange: document.getElementById("autoMinRange"),
    autoMinValue: document.getElementById("autoMinValue"),
    autoMaxRange: document.getElementById("autoMaxRange"),
    autoMaxValue: document.getElementById("autoMaxValue"),
    manualRateRange: document.getElementById("manualRateRange"),
    manualRateValue: document.getElementById("manualRateValue"),
    subtitlePauseRange: document.getElementById("subtitlePauseRange"),
    subtitlePauseValue: document.getElementById("subtitlePauseValue"),
    smartChainToggle: document.getElementById("smartChainToggle"),
    smartChainRateField: document.getElementById("smartChainRateField"),
    smartRate25Btn: document.getElementById("smartRate25Btn"),
    smartRate30Btn: document.getElementById("smartRate30Btn"),
    ttsVolumeRange: document.getElementById("ttsVolumeRange"),
    ttsVolumeValue: document.getElementById("ttsVolumeValue"),
    duckVideoToggle: document.getElementById("duckVideoToggle"),
    duckLevelField: document.getElementById("duckLevelField"),
    duckLevelRange: document.getElementById("duckLevelRange"),
    duckLevelValue: document.getElementById("duckLevelValue"),
    showOverlayToggle: document.getElementById("showOverlayToggle"),
    overlayControlsGroup: document.getElementById("overlayControlsGroup"),
    showOriginalTextToggle: document.getElementById("showOriginalTextToggle"),
    overlayBgOpacityRange: document.getElementById("overlayBgOpacityRange"),
    overlayBgOpacityValue: document.getElementById("overlayBgOpacityValue"),
    overlayTextOpacityRange: document.getElementById("overlayTextOpacityRange"),
    overlayTextOpacityValue: document.getElementById("overlayTextOpacityValue"),
    fontSmBtn: document.getElementById("fontSmBtn"),
    fontMdBtn: document.getElementById("fontMdBtn"),
    fontLgBtn: document.getElementById("fontLgBtn")
  };

  const presetBtns = Array.from(document.querySelectorAll(".preset-btn[data-bg-opacity]"));
  const pausePresetBtns = Array.from(document.querySelectorAll(".preset-btn[data-pause-sec]"));

  let currentSettings = { ...DEFAULT_SETTINGS };
  let allVoices = [];
  let activeYouTubeTabId = null;
  let lastTrackListSignature = "";
  let lastTrackKeysSignature = "";

  function tr(key, vars) {
    if (I18n && typeof I18n.t === "function") {
      return I18n.t(currentSettings.uiLang, key, vars);
    }
    return key;
  }

  function getLangBase(code) {
    return (code || "").toLowerCase().split(/[-_]/)[0];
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

  async function savePatch(patch) {
    currentSettings = normalizeSettings({ ...currentSettings, ...patch });
    try {
      await chrome.storage.sync.set(patch);
    } catch {
      // Ignore storage errors
    }
  }

  function populateLanguageSelectors() {
    if (!I18n) return;

    els.uiLangSelect.innerHTML = "";
    for (const item of I18n.UI_LANGUAGES) {
      const opt = document.createElement("option");
      opt.value = item.code;
      opt.textContent = item.label;
      els.uiLangSelect.appendChild(opt);
    }

    els.targetLangSelect.innerHTML = "";
    for (const item of I18n.TARGET_LANGUAGES) {
      const opt = document.createElement("option");
      opt.value = item.code;
      opt.textContent = item.name;
      els.targetLangSelect.appendChild(opt);
    }
  }

  function applyUiTranslations() {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key) {
        el.textContent = tr(key);
      }
    });
    document.title = tr("appTitle");
    if (els.masterSwitchLabel) {
      els.masterSwitchLabel.title = tr("masterToggleTitle");
    }
    if (els.refreshBtn) {
      els.refreshBtn.title = tr("refreshTitle");
    }
    if (els.uiLangSelect) {
      const lbl = tr("uiLangLabel");
      els.uiLangSelect.title = lbl;
      els.uiLangSelect.setAttribute("aria-label", lbl);
    }
    if (I18n) {
      document.documentElement.lang = I18n.resolveUiLang(currentSettings.uiLang);
    }
  }

  function renderSettingsToUI() {
    els.enabledToggle.checked = Boolean(currentSettings.enabled);
    els.uiLangSelect.value = currentSettings.uiLang || "auto";
    els.targetLangSelect.value = currentSettings.targetLang || "es";

    const isAuto = currentSettings.speedMode === "auto";
    els.modeAutoBtn.classList.toggle("active", isAuto);
    els.modeManualBtn.classList.toggle("active", !isAuto);
    els.autoSpeedPanel.classList.toggle("hidden", !isAuto);
    els.manualSpeedPanel.classList.toggle("hidden", isAuto);

    els.autoMinRange.value = String(currentSettings.autoMinRate);
    els.autoMinValue.textContent = `${Number(currentSettings.autoMinRate).toFixed(2)}x`;

    els.autoMaxRange.value = String(currentSettings.autoMaxRate);
    els.autoMaxValue.textContent = `${Number(currentSettings.autoMaxRate).toFixed(2)}x`;

    els.manualRateRange.value = String(currentSettings.manualRate);
    els.manualRateValue.textContent = `${Number(currentSettings.manualRate).toFixed(2)}x`;

    els.subtitlePauseRange.value = String(currentSettings.subtitlePauseSec);
    els.subtitlePauseValue.textContent = `${Number(currentSettings.subtitlePauseSec).toFixed(2)}s`;
    pausePresetBtns.forEach((btn) => {
      const val = Number.parseFloat(btn.getAttribute("data-pause-sec") || "-1");
      btn.classList.toggle("active", Math.abs(val - currentSettings.subtitlePauseSec) < 0.005);
    });
    els.smartChainToggle.checked = Boolean(currentSettings.smartChainBoost);
    els.smartChainRateField.classList.toggle("disabled", !currentSettings.smartChainBoost);
    els.smartRate25Btn.classList.toggle("active", currentSettings.smartChainRate === 2.5);
    els.smartRate30Btn.classList.toggle("active", currentSettings.smartChainRate !== 2.5);

    const volPct = Math.round(currentSettings.ttsVolume * 100);
    els.ttsVolumeRange.value = String(volPct);
    els.ttsVolumeValue.textContent = `${volPct}%`;

    els.duckVideoToggle.checked = Boolean(currentSettings.duckVideo);
    els.duckLevelField.classList.toggle("disabled", !currentSettings.duckVideo);

    const duckPct = Math.round(currentSettings.duckLevel * 100);
    els.duckLevelRange.value = String(duckPct);
    els.duckLevelValue.textContent = `${duckPct}%`;

    els.showOverlayToggle.checked = Boolean(currentSettings.showOverlay);
    els.overlayControlsGroup.classList.toggle("disabled", !currentSettings.showOverlay);
    els.showOriginalTextToggle.checked = Boolean(currentSettings.showOriginalText);

    const bgPct = Math.round(currentSettings.overlayBgOpacity * 100);
    els.overlayBgOpacityRange.value = String(bgPct);
    els.overlayBgOpacityValue.textContent = `${bgPct}%`;
    presetBtns.forEach((btn) => {
      const val = Number.parseInt(btn.getAttribute("data-bg-opacity") || "-1", 10);
      btn.classList.toggle("active", val === bgPct);
    });

    const txtPct = Math.round(currentSettings.overlayTextOpacity * 100);
    els.overlayTextOpacityRange.value = String(txtPct);
    els.overlayTextOpacityValue.textContent = `${txtPct}%`;

    const size = currentSettings.overlayFontSize || "md";
    els.fontSmBtn.classList.toggle("active", size === "sm");
    els.fontMdBtn.classList.toggle("active", size === "md");
    els.fontLgBtn.classList.toggle("active", size === "lg");
  }

  function populateVoices() {
    if (!window.speechSynthesis) return;
    allVoices = window.speechSynthesis.getVoices() || [];
    const targetBase = getLangBase(currentSettings.targetLang);

    const matching = [];
    const others = [];
    for (const v of allVoices) {
      if (getLangBase(v.lang) === targetBase) {
        matching.push(v);
      } else {
        others.push(v);
      }
    }

    const previousValue = currentSettings.voiceURI || "";
    els.voiceSelect.innerHTML = "";

    const autoOpt = document.createElement("option");
    autoOpt.value = "";
    autoOpt.textContent = tr("voiceAuto");
    els.voiceSelect.appendChild(autoOpt);

    for (const v of matching) {
      const opt = document.createElement("option");
      opt.value = v.voiceURI;
      opt.textContent = `${v.name} (${v.lang})`;
      els.voiceSelect.appendChild(opt);
    }

    if (others.length > 0) {
      const group = document.createElement("optgroup");
      group.label = tr("otherVoicesGroup");
      for (const v of others) {
        const opt = document.createElement("option");
        opt.value = v.voiceURI;
        opt.textContent = `${v.name} (${v.lang})`;
        group.appendChild(opt);
      }
      els.voiceSelect.appendChild(group);
    }

    const hasPrev = allVoices.some((v) => v.voiceURI === previousValue);
    els.voiceSelect.value = hasPrev ? previousValue : "";
  }

  function renderSourceTrackOptions(tracks, selectedKey, activeName) {
    if (!els.sourceTrackSelect) return;
    const safeTracks = Array.isArray(tracks) ? tracks : [];
    const safeSelected = selectedKey || "auto";
    const safeActiveName = activeName || "";
    const keysSig = safeTracks.map((t) => `${t.key}:${t.name}`).join("|");
    const fullSig = `${currentSettings.uiLang}::${Boolean(activeYouTubeTabId)}::${safeSelected}::${safeActiveName}::${keysSig}`;

    if (fullSig === lastTrackListSignature) {
      return;
    }
    if (document.activeElement === els.sourceTrackSelect && keysSig === lastTrackKeysSignature) {
      return;
    }

    lastTrackListSignature = fullSig;
    lastTrackKeysSignature = keysSig;

    els.sourceTrackSelect.innerHTML = "";

    const autoOpt = document.createElement("option");
    autoOpt.value = "auto";
    autoOpt.textContent =
      safeActiveName && safeSelected === "auto"
        ? `${tr("sourceTrackAuto")} · ${safeActiveName}`
        : tr("sourceTrackAuto");
    els.sourceTrackSelect.appendChild(autoOpt);

    for (const t of safeTracks) {
      const opt = document.createElement("option");
      opt.value = t.key;
      const baseName = t.name || t.languageCode || t.key;
      const isAsr = t.kind === "asr" && !/(auto|generad|自動|자동|自动|авто)/i.test(baseName);
      const langSuffix = t.languageCode ? ` [${t.languageCode}]` : "";
      opt.textContent = `${baseName}${isAsr ? " (auto)" : ""}${langSuffix}`;
      els.sourceTrackSelect.appendChild(opt);
    }

    const validSelected = safeTracks.some((t) => t.key === safeSelected) ? safeSelected : "auto";
    els.sourceTrackSelect.value = validSelected;
    els.sourceTrackSelect.disabled = !activeYouTubeTabId || safeTracks.length === 0;
  }

  async function queryActiveTabStatus() {
    els.statusDot.className = "status-dot";
    try {
      const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true
      });
      if (!tab || !tab.id || !tab.url || !tab.url.includes("youtube.com")) {
        activeYouTubeTabId = null;
        renderSourceTrackOptions([], "auto", "");
        els.statusText.textContent = tr("statusOpenYouTube");
        return;
      }

      const res = await new Promise((resolve) => {
        chrome.tabs.sendMessage(tab.id, { type: "GET_STATUS" }, (response) => {
          if (chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(response);
        });
      });

      if (!res || !res.ok) {
        activeYouTubeTabId = null;
        renderSourceTrackOptions([], "auto", "");
        els.statusText.textContent = tr("statusReloadTab");
        els.statusDot.classList.add("warn");
        return;
      }

      activeYouTubeTabId = tab.id;
      renderSourceTrackOptions(
        res.availableTracks || [],
        res.selectedTrackKey || "auto",
        res.activeTrackName || ""
      );

      if (!res.videoId) {
        els.statusText.textContent = tr("statusOpenVideo");
        return;
      }

      if (res.noCaptionsDetected && res.cueCount === 0 && res.captionMode !== "timed") {
        els.statusText.textContent = tr("statusNoCaptionsVideo");
        els.statusDot.classList.add("warn");
        return;
      }

      if (res.captionMode === "none" && res.cueCount === 0) {
        els.statusText.textContent = res.enabled
          ? tr("statusNoCaptionsEnabling")
          : tr("statusNoCaptionsYet");
        els.statusDot.classList.add("warn");
        return;
      }

      const modeLabel =
        res.captionMode === "timed" ? tr("modeSynced") : tr("modeLive");
      const src = res.sourceLang ? getLangBase(res.sourceLang) : "auto";
      const tgt = getLangBase(res.targetLang || currentSettings.targetLang);
      const rate = Number(res.currentRate || 1).toFixed(2);

      if (res.enabled) {
        els.statusDot.classList.add("active");
        const prefix = res.speaking ? tr("stateReading") : tr("stateReady");
        els.statusText.textContent = `${prefix} (${modeLabel}) · ${src} → ${tgt} · ${rate}x`;
      } else {
        els.statusText.textContent = `${tr("statePaused")} (${modeLabel}) · ${src} → ${tgt}`;
      }
    } catch {
      els.statusText.textContent = tr("statusOpenYouTube");
    }
  }

  function testSelectedVoice() {
    if (!window.speechSynthesis) return;
    const wasBusy =
      window.speechSynthesis.speaking || window.speechSynthesis.pending;
    if (wasBusy) {
      window.speechSynthesis.cancel();
    }

    const lang = currentSettings.targetLang || "es";
    const phrase = I18n
      ? I18n.getSamplePhrase(lang)
      : "Hola, estoy leyendo los subtítulos de YouTube en tu idioma.";
    const utter = new SpeechSynthesisUtterance(phrase);
    utter.lang = lang;
    utter.volume = currentSettings.ttsVolume;
    utter.rate =
      currentSettings.speedMode === "manual"
        ? currentSettings.manualRate
        : Math.max(currentSettings.autoMinRate, Math.min(currentSettings.autoMaxRate, 1.1));

    if (currentSettings.voiceURI) {
      const found = allVoices.find((v) => v.voiceURI === currentSettings.voiceURI);
      if (found) utter.voice = found;
    } else {
      const base = getLangBase(lang);
      const matching = allVoices.filter((v) => getLangBase(v.lang) === base);
      const best =
        matching.find((v) => v.localService) || matching[0] || null;
      if (best) utter.voice = best;
    }

    if (utter.voice && !utter.voice.localService) {
      utter.rate = Math.min(2.0, utter.rate);
    }

    const doSpeak = () => {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      window.speechSynthesis.speak(utter);
    };

    if (wasBusy) {
      setTimeout(doSpeak, 35);
    } else {
      doSpeak();
    }
  }

  function bindEvents() {
    els.enabledToggle.addEventListener("change", async () => {
      const enabled = els.enabledToggle.checked;
      await savePatch({ enabled });
      setTimeout(queryActiveTabStatus, 180);
    });

    els.refreshBtn.addEventListener("click", async () => {
      try {
        const [tab] = await chrome.tabs.query({
          active: true,
          currentWindow: true
        });
        if (tab?.id) {
          chrome.tabs.sendMessage(tab.id, { type: "RELOAD_CAPTIONS" }, () => {
            void chrome.runtime.lastError;
          });
        }
      } catch {
        // Ignore
      }
      setTimeout(queryActiveTabStatus, 500);
    });

    els.uiLangSelect.addEventListener("change", async () => {
      const uiLang = els.uiLangSelect.value;
      currentSettings.uiLang = uiLang;
      lastTrackListSignature = "";
      applyUiTranslations();
      renderSourceTrackOptions([], "auto", "");
      populateVoices();
      queryActiveTabStatus();
      await savePatch({ uiLang });
    });

    els.sourceTrackSelect.addEventListener("change", async () => {
      if (!activeYouTubeTabId) return;
      const trackKey = els.sourceTrackSelect.value || "auto";
      lastTrackListSignature = "";
      await new Promise((resolve) => {
        chrome.tabs.sendMessage(
          activeYouTubeTabId,
          { type: "SET_SOURCE_TRACK", trackKey },
          () => {
            void chrome.runtime.lastError;
            resolve();
          }
        );
      });
      setTimeout(queryActiveTabStatus, 180);
    });

    els.targetLangSelect.addEventListener("change", async () => {
      const targetLang = els.targetLangSelect.value;
      currentSettings.targetLang = targetLang;
      currentSettings.voiceURI = "";
      populateVoices();
      await savePatch({ targetLang, voiceURI: "" });
      setTimeout(queryActiveTabStatus, 300);
    });

    els.voiceSelect.addEventListener("change", async () => {
      await savePatch({ voiceURI: els.voiceSelect.value });
    });

    els.testVoiceBtn.addEventListener("click", testSelectedVoice);

    const setSpeedMode = async (speedMode) => {
      currentSettings.speedMode = speedMode;
      renderSettingsToUI();
      await savePatch({ speedMode });
      setTimeout(queryActiveTabStatus, 150);
    };

    els.modeAutoBtn.addEventListener("click", () => setSpeedMode("auto"));
    els.modeManualBtn.addEventListener("click", () => setSpeedMode("manual"));

    els.autoMinRange.addEventListener("input", () => {
      let minVal = Number.parseFloat(els.autoMinRange.value);
      let maxVal = currentSettings.autoMaxRate;
      if (minVal > maxVal) {
        maxVal = Math.min(3.0, Math.max(1.1, minVal));
        els.autoMaxRange.value = String(maxVal);
        els.autoMaxValue.textContent = `${maxVal.toFixed(2)}x`;
      }
      els.autoMinValue.textContent = `${minVal.toFixed(2)}x`;
      savePatch({ autoMinRate: minVal, autoMaxRate: maxVal });
    });

    els.autoMaxRange.addEventListener("input", () => {
      let maxVal = Number.parseFloat(els.autoMaxRange.value);
      let minVal = currentSettings.autoMinRate;
      if (maxVal < minVal) {
        minVal = Math.max(0.85, Math.min(3.0, maxVal));
        els.autoMinRange.value = String(minVal);
        els.autoMinValue.textContent = `${minVal.toFixed(2)}x`;
      }
      els.autoMaxValue.textContent = `${maxVal.toFixed(2)}x`;
      savePatch({ autoMinRate: minVal, autoMaxRate: maxVal });
    });

    els.manualRateRange.addEventListener("input", () => {
      const manualRate = Number.parseFloat(els.manualRateRange.value);
      els.manualRateValue.textContent = `${manualRate.toFixed(2)}x`;
      savePatch({ manualRate });
    });

    const applySubtitlePauseSec = (sec) => {
      const clamped = Math.round(Math.max(0.05, Math.min(2.0, sec)) * 100) / 100;
      currentSettings.subtitlePauseSec = clamped;
      els.subtitlePauseRange.value = String(clamped);
      els.subtitlePauseValue.textContent = `${clamped.toFixed(2)}s`;
      pausePresetBtns.forEach((btn) => {
        const val = Number.parseFloat(btn.getAttribute("data-pause-sec") || "-1");
        btn.classList.toggle("active", Math.abs(val - clamped) < 0.005);
      });
      savePatch({ subtitlePauseSec: clamped });
    };

    els.subtitlePauseRange.addEventListener("input", () => {
      applySubtitlePauseSec(Number.parseFloat(els.subtitlePauseRange.value));
    });

    pausePresetBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = Number.parseFloat(btn.getAttribute("data-pause-sec") || "0.05");
        applySubtitlePauseSec(val);
      });
    });

    els.smartChainToggle.addEventListener("change", () => {
      const smartChainBoost = els.smartChainToggle.checked;
      els.smartChainRateField.classList.toggle("disabled", !smartChainBoost);
      savePatch({ smartChainBoost });
    });

    const setSmartChainRate = (smartChainRate) => {
      currentSettings.smartChainRate = smartChainRate;
      renderSettingsToUI();
      savePatch({ smartChainRate });
    };

    els.smartRate25Btn.addEventListener("click", () => setSmartChainRate(2.5));
    els.smartRate30Btn.addEventListener("click", () => setSmartChainRate(3.0));

    els.ttsVolumeRange.addEventListener("input", () => {
      const pct = Number.parseInt(els.ttsVolumeRange.value, 10);
      els.ttsVolumeValue.textContent = `${pct}%`;
      savePatch({ ttsVolume: pct / 100 });
    });

    els.duckVideoToggle.addEventListener("change", () => {
      const duckVideo = els.duckVideoToggle.checked;
      els.duckLevelField.classList.toggle("disabled", !duckVideo);
      savePatch({ duckVideo });
    });

    els.duckLevelRange.addEventListener("input", () => {
      const pct = Number.parseInt(els.duckLevelRange.value, 10);
      els.duckLevelValue.textContent = `${pct}%`;
      savePatch({ duckLevel: pct / 100 });
    });

    els.showOverlayToggle.addEventListener("change", () => {
      const showOverlay = els.showOverlayToggle.checked;
      els.overlayControlsGroup.classList.toggle("disabled", !showOverlay);
      savePatch({ showOverlay });
    });

    els.showOriginalTextToggle.addEventListener("change", () => {
      savePatch({ showOriginalText: els.showOriginalTextToggle.checked });
    });

    const applyBgOpacityPct = (pct) => {
      const clamped = Math.max(0, Math.min(100, pct));
      currentSettings.overlayBgOpacity = clamped / 100;
      els.overlayBgOpacityRange.value = String(clamped);
      els.overlayBgOpacityValue.textContent = `${clamped}%`;
      presetBtns.forEach((btn) => {
        const val = Number.parseInt(btn.getAttribute("data-bg-opacity") || "-1", 10);
        btn.classList.toggle("active", val === clamped);
      });
      savePatch({ overlayBgOpacity: clamped / 100 });
    };

    els.overlayBgOpacityRange.addEventListener("input", () => {
      applyBgOpacityPct(Number.parseInt(els.overlayBgOpacityRange.value, 10));
    });

    presetBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const pct = Number.parseInt(btn.getAttribute("data-bg-opacity") || "75", 10);
        applyBgOpacityPct(pct);
      });
    });

    els.overlayTextOpacityRange.addEventListener("input", () => {
      const pct = Number.parseInt(els.overlayTextOpacityRange.value, 10);
      els.overlayTextOpacityValue.textContent = `${pct}%`;
      savePatch({ overlayTextOpacity: pct / 100 });
    });

    const setFontSize = (overlayFontSize) => {
      currentSettings.overlayFontSize = overlayFontSize;
      renderSettingsToUI();
      savePatch({ overlayFontSize });
    };

    els.fontSmBtn.addEventListener("click", () => setFontSize("sm"));
    els.fontMdBtn.addEventListener("click", () => setFontSize("md"));
    els.fontLgBtn.addEventListener("click", () => setFontSize("lg"));
  }

  async function init() {
    populateLanguageSelectors();
    try {
      const stored = await chrome.storage.sync.get(null);
      currentSettings = normalizeSettings(stored);
    } catch {
      currentSettings = { ...DEFAULT_SETTINGS };
    }

    applyUiTranslations();
    renderSettingsToUI();
    renderSourceTrackOptions([], "auto", "");
    populateVoices();
    bindEvents();
    queryActiveTabStatus();
    setInterval(queryActiveTabStatus, 1000);

    if (window.speechSynthesis) {
      window.speechSynthesis.addEventListener("voiceschanged", populateVoices);
      let attempts = 0;
      const timer = setInterval(() => {
        attempts++;
        if (allVoices.length > 0 || attempts > 8) {
          clearInterval(timer);
          return;
        }
        populateVoices();
      }, 200);
    }
  }

  init();
})();
