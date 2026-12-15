(() => {
  if (window.__ytTtsBridgeLoaded) return;
  window.__ytTtsBridgeLoaded = true;

  const MAX_INTERCEPTED = 10;
  const interceptedCache = new Map();

  function extractVideoIdFromUrl(rawUrl) {
    try {
      const parsed = new URL(rawUrl, window.location.origin);
      return parsed.searchParams.get("v") || "";
    } catch {
      return "";
    }
  }

  function storeIntercepted(url, body) {
    try {
      if (!url || !url.includes("/api/timedtext") || !body || !body.trim()) {
        return;
      }
      const videoId = extractVideoIdFromUrl(url) || getCurrentPageVideoId();
      if (!videoId) return;

      if (interceptedCache.has(videoId)) {
        interceptedCache.delete(videoId);
      }
      interceptedCache.set(videoId, {
        url,
        body,
        timestamp: Date.now()
      });

      if (interceptedCache.size > MAX_INTERCEPTED) {
        const oldestKey = interceptedCache.keys().next().value;
        if (oldestKey !== undefined) {
          interceptedCache.delete(oldestKey);
        }
      }

      window.postMessage(
        {
          source: "yt-tts-bridge",
          type: "TIMEDTEXT_INTERCEPTED",
          videoId,
          url,
          body
        },
        "*"
      );
    } catch {
      // Never break YouTube player
    }
  }

  function getCurrentPageVideoId() {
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

  // Passively wrap window.fetch
  const origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function (...args) {
      const promise = origFetch.apply(this, args);
      try {
        const req = args[0];
        const url =
          typeof req === "string"
            ? req
            : req && typeof req.url === "string"
              ? req.url
              : "";
        if (url && url.includes("/api/timedtext")) {
          promise
            .then((res) => {
              try {
                if (res && res.ok) {
                  res
                    .clone()
                    .text()
                    .then((body) => storeIntercepted(url, body))
                    .catch(() => {});
                }
              } catch {
                // Ignore
              }
            })
            .catch(() => {});
        }
      } catch {
        // Ignore
      }
      return promise;
    };
  }

  // Passively wrap XMLHttpRequest
  const origXhrOpen = XMLHttpRequest.prototype.open;
  const origXhrSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      this.__ytTtsUrl = typeof url === "string" ? url : String(url || "");
    } catch {
      this.__ytTtsUrl = "";
    }
    return origXhrOpen.call(this, method, url, ...rest);
  };

  function readXhrBody(xhr) {
    const rt = xhr.responseType || "";
    if (!rt || rt === "text") {
      return typeof xhr.responseText === "string" ? xhr.responseText : "";
    }
    if (rt === "json") {
      return xhr.response ? JSON.stringify(xhr.response) : "";
    }
    if (rt === "arraybuffer") {
      return xhr.response ? new TextDecoder("utf-8").decode(xhr.response) : "";
    }
    if (rt === "document") {
      return xhr.response ? new XMLSerializer().serializeToString(xhr.response) : "";
    }
    return "";
  }

  XMLHttpRequest.prototype.send = function (...args) {
    try {
      const targetUrl = this.__ytTtsUrl || "";
      if (targetUrl.includes("/api/timedtext")) {
        this.addEventListener("load", function () {
          try {
            if (this.status >= 200 && this.status < 300) {
              const body = readXhrBody(this);
              storeIntercepted(this.responseURL || targetUrl, body);
            }
          } catch {
            // Ignore
          }
        });
      }
    } catch {
      // Ignore
    }
    return origXhrSend.apply(this, args);
  };

  function getPlayerTracks(requestedVideoId) {
    try {
      let playerResponse = null;
      const moviePlayer = document.getElementById("movie_player");
      if (moviePlayer && typeof moviePlayer.getPlayerResponse === "function") {
        playerResponse = moviePlayer.getPlayerResponse();
      }

      const prVideoId = playerResponse?.videoDetails?.videoId || "";
      if (requestedVideoId && prVideoId && prVideoId !== requestedVideoId) {
        playerResponse = null;
      }

      if (!playerResponse && window.ytInitialPlayerResponse) {
        const initVid =
          window.ytInitialPlayerResponse?.videoDetails?.videoId || "";
        if (!requestedVideoId || initVid === requestedVideoId) {
          playerResponse = window.ytInitialPlayerResponse;
        }
      }

      const tracks =
        playerResponse?.captions?.playerCaptionsTracklistRenderer
          ?.captionTracks || [];

      return tracks.map((t) => ({
        baseUrl: t.baseUrl || "",
        languageCode: t.languageCode || "",
        vssId: t.vssId || "",
        kind: t.kind || "",
        isTranslatable: Boolean(t.isTranslatable),
        name:
          t.name?.simpleText ||
          (Array.isArray(t.name?.runs)
            ? t.name.runs.map((r) => r.text).join("")
            : "") ||
          t.languageCode ||
          ""
      }));
    } catch {
      return [];
    }
  }

  function triggerCaptionsLoad(requestedVideoId, targetLang, preferredTrack = null) {
    try {
      const mp = document.getElementById("movie_player");
      if (!mp) return { ok: true, triggered: "none", trackCount: 0 };

      const prVideoId = mp.getPlayerResponse?.()?.videoDetails?.videoId || "";
      if (requestedVideoId && prVideoId && prVideoId !== requestedVideoId) {
        return { ok: true, triggered: "none", trackCount: 0 };
      }

      if (typeof mp.loadModule === "function") {
        mp.loadModule("captions");
      }

      const tracklist =
        typeof mp.getOption === "function"
          ? mp.getOption("captions", "tracklist")
          : null;

      if (Array.isArray(tracklist) && tracklist.length > 0 && typeof mp.setOption === "function") {
        let chosenTrack = null;

        if (preferredTrack && typeof preferredTrack === "object") {
          const prefVss = preferredTrack.vssId || "";
          const prefLang = (preferredTrack.languageCode || "").toLowerCase();
          const prefBase = prefLang.split(/[-_]/)[0];
          const prefIsAsr = preferredTrack.kind === "asr";
          const prefName = (preferredTrack.name || "").trim().toLowerCase();

          chosenTrack =
            (prefVss && tracklist.find((t) => t.vssId === prefVss)) ||
            (prefLang &&
              prefName &&
              tracklist.find(
                (t) =>
                  (t.languageCode || "").toLowerCase() === prefLang &&
                  (t.kind === "asr") === prefIsAsr &&
                  ((t.displayName || t.name || "").trim().toLowerCase() === prefName)
              )) ||
            (prefLang &&
              tracklist.find(
                (t) =>
                  (t.languageCode || "").toLowerCase() === prefLang &&
                  (t.kind === "asr") === prefIsAsr
              )) ||
            (prefBase &&
              tracklist.find(
                (t) => (t.languageCode || "").toLowerCase().split(/[-_]/)[0] === prefBase
              )) ||
            null;
        }

        if (!chosenTrack) {
          const targetBase = (targetLang || "es").toLowerCase().split(/[-_]/)[0];
          chosenTrack =
            tracklist.find((t) => (t.languageCode || "").toLowerCase().split(/[-_]/)[0] === targetBase && t.kind !== "asr") ||
            tracklist.find((t) => (t.languageCode || "").toLowerCase().split(/[-_]/)[0] === targetBase) ||
            tracklist.find((t) => t.kind !== "asr") ||
            tracklist[0];
        }

        if (chosenTrack) {
          mp.setOption("captions", "track", chosenTrack);
          return {
            ok: true,
            triggered: "player-api",
            trackCount: tracklist.length,
            chosenLanguageCode: chosenTrack.languageCode || ""
          };
        }
      }
    } catch {
      // Ignore
    }
    return { ok: true, triggered: "none", trackCount: 0 };
  }

  window.addEventListener("message", async (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "yt-tts-content") return;

    const { requestId, type } = msg;
    const reply = (payload) => {
      window.postMessage(
        {
          source: "yt-tts-bridge",
          type: "RESPONSE",
          requestId,
          payload
        },
        "*"
      );
    };

    try {
      if (type === "GET_PLAYER_TRACKS") {
        const tracks = getPlayerTracks(msg.videoId || "");
        reply({ ok: true, tracks });
        return;
      }

      if (type === "GET_INTERCEPTED") {
        const entry = interceptedCache.get(msg.videoId || "") || null;
        reply({ ok: true, entry });
        return;
      }

      if (type === "TRIGGER_CAPTIONS_LOAD") {
        const result = triggerCaptionsLoad(
          msg.videoId || "",
          msg.targetLang || "es",
          msg.preferredTrack || null
        );
        reply(result);
        return;
      }

      if (type === "FETCH_TIMEDTEXT") {
        const url = msg.url;
        if (!url || typeof url !== "string") {
          reply({ ok: false, status: 0, body: "" });
          return;
        }
        const res = await origFetch.call(window, url, {
          credentials: "include"
        });
        const body = await res.text();
        reply({ ok: res.ok, status: res.status, body });
        return;
      }

      reply({ ok: false, error: "Unknown bridge request" });
    } catch (err) {
      reply({ ok: false, error: err?.message || "Bridge error" });
    }
  });
})();
