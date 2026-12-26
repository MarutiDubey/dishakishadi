(() => {
  // ../opt/pillowfort/web-kit/platform.ts
  var HOST_STORAGE_TIMEOUT_MS = 2e3;
  var timedOutStorages = /* @__PURE__ */ new WeakSet();
  function getPillowfort() {
    return globalThis.pillowfort;
  }
  function callHostStorage(storage, fn) {
    if (timedOutStorages.has(storage)) {
      return Promise.reject(new Error("Host storage timed out"));
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        timedOutStorages.add(storage);
        console.warn(
          "[web-kit] host storage timed out; falling back to localStorage for this session."
        );
        reject(new Error("Host storage timed out"));
      }, HOST_STORAGE_TIMEOUT_MS);
      Promise.resolve().then(fn).then(
        (value) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            resolve(value);
          }
        },
        (err) => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          }
        }
      );
    });
  }
  function readLocalStorage(key, defaultValue) {
    try {
      const raw = globalThis.localStorage?.getItem(key);
      if (raw === null || raw === void 0) return defaultValue;
      return JSON.parse(raw);
    } catch {
      return defaultValue;
    }
  }
  function writeLocalStorage(key, value) {
    try {
      if (value === void 0) {
        globalThis.localStorage?.removeItem(key);
        return;
      }
      const serialized = JSON.stringify(value);
      if (serialized !== void 0) {
        globalThis.localStorage?.setItem(key, serialized);
      }
    } catch {
    }
  }
  async function loadState(key, defaultValue) {
    const storage = getPillowfort()?.storage;
    if (storage?.get) {
      try {
        const value = await callHostStorage(
          storage,
          () => storage.get(key, defaultValue)
        );
        return value === null || value === void 0 ? defaultValue : value;
      } catch {
      }
    }
    return readLocalStorage(key, defaultValue);
  }
  async function saveState(key, value) {
    const storage = getPillowfort()?.storage;
    if (storage?.set) {
      try {
        return await callHostStorage(storage, () => storage.set(key, value));
      } catch {
      }
    }
    writeLocalStorage(key, value);
    return value;
  }

  // ../opt/pillowfort/web-kit/audio.ts
  function clamp01(v) {
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
  }
  async function readSavedMute(key) {
    const val = await loadState(key, null);
    return typeof val === "boolean" ? val : null;
  }
  function writeSavedMute(key, muted) {
    void saveState(key, muted);
  }
  function createAudio(options = {}) {
    let bgmVolume = clamp01(options.bgmVolume ?? 0.5);
    let sfxVolume = clamp01(options.sfxVolume ?? 0.8);
    let muted = Boolean(options.muted ?? false);
    const muteStorageKey = options.muteStorageKey;
    const defaultSfxMinGapMs = Math.max(0, options.defaultSfxMinGapMs ?? 40);
    const now = options.now ?? (() => performance.now());
    let ctx = null;
    let masterGain = null;
    let bgmGain = null;
    let sfxGain = null;
    let disposed = false;
    let muteExplicitlySet = false;
    const rawBytes = /* @__PURE__ */ new Map();
    const decoded = /* @__PURE__ */ new Map();
    const pendingLoads = /* @__PURE__ */ new Map();
    const registeredKeys = /* @__PURE__ */ new Set();
    const pendingDecodes = /* @__PURE__ */ new Map();
    const lastSfxAt = /* @__PURE__ */ new Map();
    let currentBgm = null;
    let pendingBgm = null;
    let loadingBgmKey = null;
    let bgmGeneration = 0;
    if (muteStorageKey) {
      void readSavedMute(muteStorageKey).then((saved) => {
        if (!disposed && !muteExplicitlySet && saved !== null) {
          muted = saved;
          syncGains();
        }
      });
    }
    function syncGains() {
      if (masterGain) masterGain.gain.value = muted ? 0 : 1;
      if (bgmGain) bgmGain.gain.value = bgmVolume;
      if (sfxGain) sfxGain.gain.value = sfxVolume;
    }
    function ensureContext() {
      if (disposed) return null;
      if (ctx) return ctx;
      const ctor = options.createContext ?? (() => {
        const AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!AudioCtx) throw new Error("AudioContext unavailable");
        return new AudioCtx();
      });
      try {
        ctx = ctor();
        masterGain = ctx.createGain();
        bgmGain = ctx.createGain();
        sfxGain = ctx.createGain();
        bgmGain.connect(masterGain);
        sfxGain.connect(masterGain);
        masterGain.connect(ctx.destination);
        syncGains();
        return ctx;
      } catch {
        ctx = null;
        return null;
      }
    }
    async function fetchBytes(url) {
      try {
        const res = await fetch(String(url));
        if (!res.ok) return null;
        return await res.arrayBuffer();
      } catch {
        return null;
      }
    }
    async function resolveBuffer(keyOrUrl) {
      if (disposed) return null;
      const cached = decoded.get(keyOrUrl);
      if (cached) return cached;
      const inflight = pendingDecodes.get(keyOrUrl);
      if (inflight) return inflight;
      const task = (async () => {
        try {
          const pendingLoad = pendingLoads.get(keyOrUrl);
          if (pendingLoad) {
            await pendingLoad;
            if (disposed) return null;
            const afterLoad = decoded.get(keyOrUrl);
            if (afterLoad) return afterLoad;
          }
          const audioCtx = ensureContext();
          if (!audioCtx) return null;
          let bytes = rawBytes.get(keyOrUrl);
          if (!bytes) {
            if (registeredKeys.has(keyOrUrl)) return null;
            const fetched = await fetchBytes(keyOrUrl);
            if (!fetched || disposed) return null;
            bytes = fetched;
          }
          const buf = await audioCtx.decodeAudioData(bytes.slice(0));
          if (disposed) return null;
          rawBytes.delete(keyOrUrl);
          decoded.set(keyOrUrl, buf);
          return buf;
        } catch {
          rawBytes.delete(keyOrUrl);
          return null;
        } finally {
          pendingDecodes.delete(keyOrUrl);
        }
      })();
      pendingDecodes.set(keyOrUrl, task);
      return task;
    }
    function stopBgm(fadeMs = 0) {
      bgmGeneration++;
      pendingBgm = null;
      loadingBgmKey = null;
      if (!currentBgm) return;
      const active = currentBgm;
      currentBgm = null;
      try {
        if (fadeMs > 0 && ctx && active.gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          active.gain.gain.cancelScheduledValues?.(t);
          active.gain.gain.setValueAtTime?.(active.gain.gain.value, t);
          active.gain.gain.linearRampToValueAtTime(0, t + fadeMs / 1e3);
          active.source.stop(t + fadeMs / 1e3);
        } else {
          active.source.stop();
        }
      } catch {
      }
    }
    function startBgmNow(key, opts, gen) {
      loadingBgmKey = key;
      void resolveBuffer(key).then((buffer) => {
        if (gen === bgmGeneration && loadingBgmKey === key) {
          loadingBgmKey = null;
        }
        if (disposed || gen !== bgmGeneration || !buffer || !ctx || !bgmGain) {
          return;
        }
        if (ctx.state === "suspended") {
          pendingBgm = { key, opts };
          return;
        }
        const source = ctx.createBufferSource();
        const gain = ctx.createGain();
        const targetVol = clamp01(opts.volume ?? 1);
        source.buffer = buffer;
        source.loop = opts.loop ?? true;
        source.connect(gain);
        gain.connect(bgmGain);
        const fadeMs = Math.max(0, opts.fadeMs ?? 0);
        if (fadeMs > 0 && gain.gain.linearRampToValueAtTime) {
          const t = ctx.currentTime;
          gain.gain.setValueAtTime?.(0, t);
          gain.gain.linearRampToValueAtTime(targetVol, t + fadeMs / 1e3);
        } else {
          gain.gain.value = targetVol;
        }
        source.onended = () => {
          if (currentBgm?.source === source) {
            currentBgm = null;
          }
        };
        source.start();
        currentBgm = { key, source, gain };
      });
    }
    function playBgm(keyOrUrl, opts = {}) {
      if (disposed) return;
      if (currentBgm?.key === keyOrUrl || loadingBgmKey === keyOrUrl) return;
      stopBgm(opts.fadeMs ?? 0);
      const gen = ++bgmGeneration;
      const audioCtx = ensureContext();
      if (!audioCtx || audioCtx.state === "suspended") {
        pendingBgm = { key: keyOrUrl, opts };
        return;
      }
      startBgmNow(keyOrUrl, opts, gen);
    }
    async function unlock() {
      if (disposed) return;
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      if (audioCtx.state === "suspended") {
        try {
          await audioCtx.resume();
        } catch {
          return;
        }
      }
      if (audioCtx.state === "running") {
        abort.abort();
        if (pendingBgm && !disposed) {
          const { key, opts } = pendingBgm;
          pendingBgm = null;
          startBgmNow(key, opts, bgmGeneration);
        }
      }
    }
    const abort = new AbortController();
    const win = globalThis.window;
    if (win?.addEventListener) {
      const onGesture = () => {
        void unlock();
      };
      win.addEventListener("pointerdown", onGesture, { signal: abort.signal });
      win.addEventListener("keydown", onGesture, { signal: abort.signal });
    }
    return {
      get context() {
        return ctx;
      },
      get bgmGain() {
        return bgmGain;
      },
      get sfxGain() {
        return sfxGain;
      },
      unlock,
      async load(tracks) {
        if (disposed) return { loaded: [], failed: Object.keys(tracks) };
        const loaded = [];
        const failed = [];
        await Promise.all(
          Object.entries(tracks).map(([key, url]) => {
            registeredKeys.add(key);
            const task = (async () => {
              const bytes = await fetchBytes(url);
              if (!bytes || disposed) {
                failed.push(key);
                return;
              }
              if (ctx) {
                try {
                  const buf = await ctx.decodeAudioData(bytes.slice(0));
                  if (disposed) {
                    failed.push(key);
                    return;
                  }
                  decoded.set(key, buf);
                  loaded.push(key);
                  return;
                } catch {
                  failed.push(key);
                  return;
                }
              }
              rawBytes.set(key, bytes);
              loaded.push(key);
            })();
            const tracked = task.finally(() => {
              if (pendingLoads.get(key) === tracked) {
                pendingLoads.delete(key);
              }
            });
            pendingLoads.set(key, tracked);
            return tracked;
          })
        );
        return { loaded, failed };
      },
      playBgm,
      stopBgm,
      playSfx(keyOrUrl, opts = {}) {
        if (disposed || muted) return;
        const audioCtx = ensureContext();
        if (!audioCtx || audioCtx.state === "suspended" || !sfxGain) return;
        const minGap = opts.minGapMs ?? defaultSfxMinGapMs;
        const t = now();
        const prev = lastSfxAt.get(keyOrUrl);
        if (minGap > 0 && prev !== void 0 && t - prev < minGap) return;
        lastSfxAt.set(keyOrUrl, t);
        void resolveBuffer(keyOrUrl).then((buffer) => {
          if (disposed || muted || !buffer || !ctx || !sfxGain) return;
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          source.buffer = buffer;
          const baseRate = opts.rate ?? 1;
          const jitter = opts.jitter ?? 0;
          if (source.playbackRate) {
            source.playbackRate.value = jitter > 0 ? Math.max(0.25, baseRate + (Math.random() * 2 - 1) * jitter) : baseRate;
          }
          gain.gain.value = clamp01(opts.volume ?? 1);
          source.connect(gain);
          gain.connect(sfxGain);
          source.start();
        });
      },
      setMuted(next) {
        muteExplicitlySet = true;
        muted = Boolean(next);
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
      },
      toggleMute() {
        muteExplicitlySet = true;
        muted = !muted;
        syncGains();
        if (muteStorageKey) writeSavedMute(muteStorageKey, muted);
        return muted;
      },
      isMuted: () => muted,
      setBgmVolume(volume) {
        bgmVolume = clamp01(volume);
        syncGains();
      },
      setSfxVolume(volume) {
        sfxVolume = clamp01(volume);
        syncGains();
      },
      dispose() {
        disposed = true;
        stopBgm();
        abort.abort();
        const toClose = ctx;
        ctx = null;
        masterGain = null;
        bgmGain = null;
        sfxGain = null;
        void toClose?.close?.().catch(() => {
        });
      }
    };
  }

  // src/audio.ts
  var RoyalAudio = class {
    audio;
    loaded = false;
    bgmStarted = false;
    unlocked = false;
    constructor() {
      this.audio = createAudio({
        bgmVolume: 0.34,
        sfxVolume: 0.52,
        muteStorageKey: "royal_rajasthani_muted",
        defaultSfxMinGapMs: 70
      });
    }
    async init() {
      try {
        await this.audio.load({
          royal_bgm: "assets/audio/royal_ambient.mp3"
        });
        this.loaded = true;
      } catch {
        this.loaded = false;
      }
    }
    unlockAndStartBgm() {
      this.audio.unlock();
      this.unlocked = true;
      if (this.loaded && !this.bgmStarted && !this.audio.isMuted()) {
        this.bgmStarted = true;
        this.audio.playBgm("royal_bgm", { loop: true, volume: 0.34, fadeMs: 1400 });
      }
    }
    isMuted() {
      return this.audio.isMuted();
    }
    toggleMute() {
      this.audio.unlock();
      this.unlocked = true;
      const muted = this.audio.toggleMute();
      if (!muted && this.loaded && !this.bgmStarted) {
        this.bgmStarted = true;
        this.audio.playBgm("royal_bgm", { loop: true, volume: 0.34, fadeMs: 900 });
      }
      return muted;
    }
    getBus() {
      if (!this.unlocked || this.audio.isMuted()) return null;
      const ctx = this.audio.context;
      const out = this.audio.sfxGain;
      if (!ctx || !out || ctx.state !== "running") return null;
      return { ctx, out };
    }
    /** Soft santoor/harp upward shimmer as the bottom floral vine unfurls */
    playVineUnfurl() {
      const bus = this.getBus();
      if (!bus) return;
      const { ctx, out } = bus;
      const now = ctx.currentTime;
      const notes = [587.33, 659.25, 739.99, 880, 987.77, 1174.66];
      notes.forEach((freq, i) => {
        const t = now + i * 0.14;
        const osc = ctx.createOscillator();
        const harm = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        harm.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        harm.frequency.setValueAtTime(freq * 2, t);
        const hGain = ctx.createGain();
        hGain.gain.setValueAtTime(0.16, t);
        gain.gain.setValueAtTime(1e-4, t);
        gain.gain.linearRampToValueAtTime(0.055, t + 0.025);
        gain.gain.exponentialRampToValueAtTime(1e-4, t + 0.85);
        osc.connect(gain);
        harm.connect(hGain);
        hGain.connect(gain);
        gain.connect(out);
        osc.start(t);
        harm.start(t);
        osc.stop(t + 0.9);
        harm.stop(t + 0.9);
      });
    }
    /** Warm resonant temple bowl & golden shimmer as the kalash rises and lotus blooms */
    playLotusBloom() {
      const bus = this.getBus();
      if (!bus) return;
      const { ctx, out } = bus;
      const now = ctx.currentTime;
      const freqs = [293.66, 440, 587.33, 880];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.exponentialRampToValueAtTime(f * 1.003, now + 1.4);
        const peak = idx === 0 ? 0.07 : 0.038 / (idx * 0.65);
        gain.gain.setValueAtTime(1e-4, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.32);
        gain.gain.exponentialRampToValueAtTime(1e-4, now + 1.85);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 1.9);
      });
    }
    /** Delicate metallic ankle bell (payal / ghungroo) micro-chime on elephant footfalls */
    playPayalChime(pan = 0) {
      const bus = this.getBus();
      if (!bus) return;
      const { ctx, out } = bus;
      const now = ctx.currentTime;
      const panner = typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
      const dest = panner ?? out;
      if (panner) {
        panner.pan.setValueAtTime(Math.max(-0.7, Math.min(0.7, pan)), now);
        panner.connect(out);
      }
      const partials = [
        { f: 3520 + Math.random() * 180, d: 0, a: 0.032, dur: 0.24 },
        { f: 5280 + Math.random() * 240, d: 0.018, a: 0.022, dur: 0.19 },
        { f: 6840 + Math.random() * 260, d: 0.034, a: 0.014, dur: 0.16 }
      ];
      for (const p of partials) {
        const t = now + p.d;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(p.f, t);
        g.gain.setValueAtTime(1e-4, t);
        g.gain.linearRampToValueAtTime(p.a, t + 8e-3);
        g.gain.exponentialRampToValueAtTime(1e-4, t + p.dur);
        osc.connect(g);
        g.connect(dest);
        osc.start(t);
        osc.stop(t + p.dur + 0.02);
      }
    }
    /** Graceful 3-note regal flourish when elephants complete their trunk salute */
    playSaluteFlourish() {
      const bus = this.getBus();
      if (!bus) return;
      const { ctx, out } = bus;
      const now = ctx.currentTime;
      const notes = [880, 987.77, 1174.66];
      notes.forEach((freq, i) => {
        const t = now + i * 0.16;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(1e-4, t);
        g.gain.linearRampToValueAtTime(0.045, t + 0.03);
        g.gain.exponentialRampToValueAtTime(1e-4, t + 0.95);
        osc.connect(g);
        g.connect(out);
        osc.start(t);
        osc.stop(t + 1);
      });
    }
    dispose() {
      this.audio.dispose();
    }
  };

  // src/particles.ts
  var SacredParticles = class {
    pollen = [];
    ripples = [];
    petals = [];
    motes = [];
    petalTimer = 0;
    moteTimer = 0;
    rngState = 133791;
    /** Deterministic PRNG for reproducible simulation & smooth organic variety */
    rand() {
      this.rngState = this.rngState * 1664525 + 1013904223 >>> 0;
      return this.rngState / 4294967296;
    }
    reset() {
      this.pollen.length = 0;
      this.ripples.length = 0;
      this.petals.length = 0;
      this.motes.length = 0;
      this.petalTimer = 0;
      this.moteTimer = 0;
      this.rngState = 133791;
    }
    /** Ground impact micro-physics: faint golden pollen specks & soft golden ripple near payal anklets */
    spawnPayalPollen(x, y, count = 11) {
      this.ripples.push({
        x,
        y: y + 4,
        age: 0,
        life: 0.72,
        maxRadius: 17 + this.rand() * 5
      });
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * (0.06 + 0.88 * this.rand());
        const speed = 8 + this.rand() * 17;
        this.pollen.push({
          x: x + (this.rand() - 0.5) * 16,
          y: y + (this.rand() - 0.5) * 5,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed * 0.52 - 3,
          radius: 0.95 + this.rand() * 1.35,
          age: 0,
          life: 0.88 + this.rand() * 0.55,
          phase: this.rand() * Math.PI * 2
        });
      }
    }
    /** Spawn a drifting pink rose petal from above a raised trunk (or user tap blessing) */
    spawnRosePetal(originX, originY, dirBias) {
      if (this.petals.length > 48) return;
      this.petals.push({
        x: originX + (this.rand() - 0.5) * 18,
        y: originY + (this.rand() - 0.5) * 10,
        vx: dirBias * (7 + this.rand() * 11) + (this.rand() - 0.5) * 6,
        vy: 14 + this.rand() * 10,
        size: 2.8 + this.rand() * 2.4,
        rot: this.rand() * Math.PI * 2,
        vRot: (this.rand() - 0.5) * 1.5,
        swayPhase: this.rand() * Math.PI * 2,
        swayFreq: 1.3 + this.rand() * 0.9,
        swayAmp: 10 + this.rand() * 12,
        tumblePhase: this.rand() * Math.PI * 2,
        tumbleSpeed: 1.8 + this.rand() * 1.4,
        age: 0,
        life: 5.2 + this.rand() * 2.4,
        tint: this.rand()
      });
    }
    /** Spawn a tiny shimmering gold dust mote rising slowly around the lotus & kalash */
    spawnGoldMote(centerX, baseY) {
      if (this.motes.length > 56) return;
      this.motes.push({
        x: centerX + (this.rand() - 0.5) * 110,
        y: baseY - this.rand() * 95,
        vx: (this.rand() - 0.5) * 4.5,
        vy: -(5.5 + this.rand() * 7.5),
        radius: 0.7 + this.rand() * 1.25,
        age: 0,
        life: 3.4 + this.rand() * 2.4,
        twinklePhase: this.rand() * Math.PI * 2,
        twinkleSpeed: 2.4 + this.rand() * 2.2
      });
    }
    /** Gentle interactive blessing burst when the user clicks/taps the illustration */
    spawnBlessingBurst(x, y) {
      for (let i = 0; i < 4; i++) {
        this.spawnRosePetal(x, y, i % 2 === 0 ? 0.5 : -0.5);
      }
      this.spawnPayalPollen(x, y, 10);
    }
    update(dt, elapsed, leftTrunkTip, rightTrunkTip, centerX, kalashBaseY) {
      if (elapsed >= 0.7) {
        const rate = elapsed >= 3.2 ? 0.16 : 0.24;
        this.moteTimer += dt;
        while (this.moteTimer >= rate) {
          this.moteTimer -= rate;
          this.spawnGoldMote(centerX, kalashBaseY - 12);
        }
      }
      if (elapsed >= 3.05) {
        this.petalTimer += dt;
        const interval = 0.4;
        while (this.petalTimer >= interval) {
          this.petalTimer -= interval;
          const fromLeft = this.rand() < 0.5;
          if (fromLeft) {
            this.spawnRosePetal(leftTrunkTip.x + 4, leftTrunkTip.y - 6, 1);
          } else {
            this.spawnRosePetal(rightTrunkTip.x - 4, rightTrunkTip.y - 6, -1);
          }
        }
      }
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const r = this.ripples[i];
        r.age += dt;
        if (r.age >= r.life) {
          this.ripples.splice(i, 1);
        }
      }
      for (let i = this.pollen.length - 1; i >= 0; i--) {
        const p = this.pollen[i];
        p.age += dt;
        if (p.age >= p.life) {
          this.pollen.splice(i, 1);
          continue;
        }
        p.vx *= Math.pow(0.24, dt);
        p.vy += 11 * dt;
        p.vy *= Math.pow(0.36, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      for (let i = this.petals.length - 1; i >= 0; i--) {
        const p = this.petals[i];
        p.age += dt;
        if (p.age >= p.life || p.y > 246) {
          this.petals.splice(i, 1);
          continue;
        }
        p.vx *= Math.pow(0.55, dt);
        const swayVx = Math.cos(p.age * p.swayFreq + p.swayPhase) * p.swayAmp;
        p.x += (p.vx + swayVx) * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;
      }
      for (let i = this.motes.length - 1; i >= 0; i--) {
        const m = this.motes[i];
        m.age += dt;
        if (m.age >= m.life) {
          this.motes.splice(i, 1);
          continue;
        }
        m.x += (m.vx + Math.sin(m.age * 1.4 + m.twinklePhase) * 3.5) * dt;
        m.y += m.vy * dt;
      }
    }
    renderGoldMotes(ctx) {
      ctx.save();
      for (const m of this.motes) {
        const t = m.age / m.life;
        const env = Math.sin(t * Math.PI);
        const twinkle = 0.55 + 0.45 * Math.sin(m.age * m.twinkleSpeed + m.twinklePhase);
        const alpha = env * twinkle * 0.78;
        if (alpha <= 0.01) continue;
        const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.radius * 3.2);
        grad.addColorStop(0, `rgba(255, 240, 185, ${alpha.toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(218, 170, 74, ${(alpha * 0.65).toFixed(3)})`);
        grad.addColorStop(1, "rgba(218, 170, 74, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.radius * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    renderPollen(ctx) {
      ctx.save();
      for (const r of this.ripples) {
        const u = r.age / r.life;
        const ease = 1 - Math.pow(1 - u, 2.4);
        const radius = 3 + ease * r.maxRadius;
        const alpha = Math.sin(u * Math.PI) * 0.42;
        if (alpha <= 0.01) continue;
        ctx.save();
        ctx.translate(r.x, r.y);
        ctx.scale(1, 0.34);
        ctx.strokeStyle = `rgba(224, 176, 74, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4 * (1 - u * 0.45);
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255, 242, 194, ${(alpha * 0.65).toFixed(3)})`;
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      for (const p of this.pollen) {
        const t = p.age / p.life;
        const alpha = Math.sin(t * Math.PI) * 0.88;
        if (alpha <= 0.01) continue;
        const shimmer = 0.7 + 0.3 * Math.sin(p.age * 11 + p.phase);
        const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.radius * 2.4);
        halo.addColorStop(0, `rgba(255, 244, 198, ${(alpha * shimmer * 0.9).toFixed(3)})`);
        halo.addColorStop(0.5, `rgba(224, 175, 70, ${(alpha * shimmer * 0.68).toFixed(3)})`);
        halo.addColorStop(1, "rgba(224, 175, 70, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    renderRosePetals(ctx) {
      ctx.save();
      for (const p of this.petals) {
        const t = p.age / p.life;
        const fadeIn = Math.min(1, p.age / 0.45);
        const fadeOut = p.y > 205 ? Math.max(0, (244 - p.y) / 39) : Math.max(0, (1 - t) / 0.25);
        const alpha = fadeIn * Math.min(1, fadeOut) * 0.88;
        if (alpha <= 0.01) continue;
        const tumbleY = 0.38 + 0.62 * Math.abs(Math.cos(p.age * p.tumbleSpeed + p.tumblePhase));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, tumbleY);
        ctx.globalAlpha = alpha;
        const r1 = Math.round(212 + p.tint * 24);
        const g1 = Math.round(118 + p.tint * 32);
        const b1 = Math.round(122 + p.tint * 30);
        const grad = ctx.createRadialGradient(-p.size * 0.25, -p.size * 0.1, 0, 0, 0, p.size * 1.4);
        grad.addColorStop(0, `rgb(${Math.min(255, r1 + 26)}, ${Math.min(255, g1 + 42)}, ${Math.min(255, b1 + 40)})`);
        grad.addColorStop(0.75, `rgb(${r1}, ${g1}, ${b1})`);
        grad.addColorStop(1, `rgba(${r1 - 24}, ${g1 - 22}, ${b1 - 18}, 0.85)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(-p.size * 1.1, 0);
        ctx.bezierCurveTo(-p.size * 0.4, -p.size * 0.95, p.size * 0.7, -p.size * 0.85, p.size * 1.15, 0);
        ctx.bezierCurveTo(p.size * 0.65, p.size * 0.85, -p.size * 0.4, p.size * 0.85, -p.size * 1.1, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  };

  // src/scene.ts
  function clamp012(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  function easeInOutCubic(t) {
    const x = clamp012(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  function easeInOutSine(t) {
    const x = clamp012(t);
    return -(Math.cos(Math.PI * x) - 1) / 2;
  }
  function easeOutCubic(t) {
    const x = clamp012(t);
    return 1 - Math.pow(1 - x, 3);
  }
  function easeOutBackSoft(t) {
    const x = clamp012(t);
    const c1 = 1.15;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }
  var RoyalProcessionScene = class {
    manifest;
    images;
    audio;
    particles = new SacredParticles();
    // Cached vine reveal buffers
    vineStemSource = null;
    vineGrowthBytes = null;
    vineWorkCanvas;
    vineWorkCtx;
    vineWorkImageData = null;
    lastVineProgress = -1;
    // Reusable sheen offscreen canvas for gold border & kalash glints
    sheenCanvas;
    sheenCtx;
    // Reusable offscreen buffer for seamless 2-stage trunk tip-curl + salute lift
    trunkCanvas;
    trunkCtx;
    // Timeline & one-shot event flags
    elapsed = 0;
    vineSfxPlayed = false;
    lotusSfxPlayed = false;
    saluteSfxPlayed = false;
    elephantState = {
      left: this.createElephantRuntime(),
      right: this.createElephantRuntime()
    };
    // Last computed stage layout for pointer interaction mapping
    stageScale = 1;
    stageOffsetX = 0;
    stageOffsetY = 0;
    constructor(manifest, images, audio) {
      this.manifest = manifest;
      this.images = images;
      this.audio = audio;
      this.vineWorkCanvas = document.createElement("canvas");
      this.vineWorkCanvas.width = manifest.vine.stem.w;
      this.vineWorkCanvas.height = manifest.vine.stem.h;
      this.vineWorkCtx = this.vineWorkCanvas.getContext("2d");
      this.sheenCanvas = document.createElement("canvas");
      this.sheenCanvas.width = 360;
      this.sheenCanvas.height = 240;
      this.sheenCtx = this.sheenCanvas.getContext("2d");
      this.trunkCanvas = document.createElement("canvas");
      this.trunkCanvas.width = 120;
      this.trunkCanvas.height = 240;
      this.trunkCtx = this.trunkCanvas.getContext("2d");
      this.prepareVineBuffers();
    }
    createElephantRuntime() {
      return {
        prevX: 0,
        prevVelX: 0,
        tassels: {
          ear: { angle: 0, vel: 0 },
          neck: { angle: 0, vel: 0 },
          cloth: { angle: 0, vel: 0 }
        },
        legPrevCycle: [0, 0, 0, 0]
      };
    }
    prepareVineBuffers() {
      const stemImg = this.images.get(this.manifest.vine.stem.file);
      const growthImg = this.images.get(this.manifest.vine.growthMap);
      if (!stemImg || !growthImg) return;
      const { w, h } = this.manifest.vine.stem;
      const tmp = document.createElement("canvas");
      tmp.width = w;
      tmp.height = h;
      const tctx = tmp.getContext("2d");
      tctx.drawImage(stemImg, 0, 0);
      this.vineStemSource = tctx.getImageData(0, 0, w, h);
      tctx.clearRect(0, 0, w, h);
      tctx.drawImage(growthImg, 0, 0);
      const gData = tctx.getImageData(0, 0, w, h).data;
      const bytes = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) {
        bytes[i] = gData[i * 4];
      }
      this.vineGrowthBytes = bytes;
      this.vineWorkImageData = this.vineWorkCtx.createImageData(w, h);
    }
    reset() {
      this.elapsed = 0;
      this.lastVineProgress = -1;
      this.vineSfxPlayed = false;
      this.lotusSfxPlayed = false;
      this.saluteSfxPlayed = false;
      this.particles.reset();
      this.elephantState.left = this.createElephantRuntime();
      this.elephantState.right = this.createElephantRuntime();
    }
    getPhase() {
      if (this.elapsed < 1.8) return "phase1_foundation";
      if (this.elapsed < 3.2) return "phase2_procession";
      return "phase3_ambient";
    }
    screenToStage(clientX, clientY) {
      return {
        x: (clientX - this.stageOffsetX) / this.stageScale,
        y: (clientY - this.stageOffsetY) / this.stageScale
      };
    }
    triggerBlessingAt(clientX, clientY) {
      const pt = this.screenToStage(clientX, clientY);
      this.particles.spawnBlessingBurst(pt.x, pt.y);
      this.audio.playPayalChime((pt.x / this.manifest.width - 0.5) * 1.1);
    }
    /** Compute elephant horizontal offset, weighted royal gait, trunk salute, tip curl, and breathing sway */
    getElephantMotion(side, t) {
      const dir = side === "left" ? 1 : -1;
      const startT = 1.2;
      const arriveT = 3.2;
      const walkDur = arriveT - startT;
      const u = clamp012((t - startT) / walkDur);
      const eased = easeInOutCubic(u);
      const startDist = 195;
      const offsetX = -dir * startDist * (1 - eased);
      const alpha = clamp012((t - startT) / 0.42);
      const walkEnv = Math.sin(u * Math.PI);
      const walkAmp = u > 0 && u < 1 ? Math.pow(walkEnv, 0.7) : 0;
      const walkCycle = eased * 2.5;
      const sideOffset = side === "left" ? 0 : 0.08;
      const saluteStart = 2.8 + sideOffset;
      const saluteDur = 2.3;
      const saluteU = clamp012((t - saluteStart) / saluteDur);
      const saluteWave = saluteU > 0 && saluteU < 1 ? Math.pow(Math.sin(easeInOutSine(saluteU) * Math.PI), 0.85) : 0;
      const breathRamp = easeInOutSine((t - 2.8) / 1.1);
      const breathPhase = side === "left" ? 0 : 0.45;
      const breathWave = Math.sin((t - 2.8) * (Math.PI * 2 / 4.4) + breathPhase);
      const trunkLift = saluteWave * 0.24 + breathRamp * (0.04 + breathWave * 0.085);
      const tipCurl = saluteWave * 0.34 + breathRamp * (0.08 + Math.sin((t - 2.8) * (Math.PI * 2 / 4.4) + breathPhase - 0.35) * 0.14);
      return { offsetX, walkAmp, walkCycle, alpha, trunkLift, tipCurl };
    }
    update(dt) {
      const clampedDt = Math.min(Math.max(dt, 0), 0.05);
      this.elapsed += clampedDt;
      const t = this.elapsed;
      if (!this.vineSfxPlayed && t >= 0.08) {
        this.vineSfxPlayed = true;
        this.audio.playVineUnfurl();
      }
      if (!this.lotusSfxPlayed && t >= 0.55) {
        this.lotusSfxPlayed = true;
        this.audio.playLotusBloom();
      }
      if (!this.saluteSfxPlayed && t >= 2.88) {
        this.saluteSfxPlayed = true;
        this.audio.playSaluteFlourish();
      }
      for (const side of ["left", "right"]) {
        const el = this.manifest.elephants[side];
        const rt = this.elephantState[side];
        const motion = this.getElephantMotion(side, t);
        const velX = clampedDt > 1e-4 ? (motion.offsetX - rt.prevX) / clampedDt : 0;
        const accelX = clampedDt > 1e-4 ? (velX - rt.prevVelX) / clampedDt : 0;
        rt.prevX = motion.offsetX;
        rt.prevVelX = velX;
        const phaseShift = side === "left" ? 0 : 1.7;
        const breeze = Math.sin(t * 1.45 + phaseShift) * 0.055 + Math.sin(t * 2.35 + phaseShift * 1.4) * 0.025;
        const drive = Math.max(-0.35, Math.min(0.35, -accelX * 55e-5)) + breeze;
        this.stepPendulum(rt.tassels.ear, drive * 1.15, 22, 3.6, clampedDt);
        this.stepPendulum(rt.tassels.neck, drive * 1, 18, 3.2, clampedDt);
        this.stepPendulum(rt.tassels.cloth, drive * 1.25 + Math.sin(t * 1.9 + phaseShift) * 0.03, 16, 2.9, clampedDt);
        if (motion.walkAmp > 0.1) {
          const legOffsets = [0, 0.5, 0.25, 0.75];
          const legs = [el.legs.backOuter, el.legs.backInner, el.legs.frontInner, el.legs.frontOuter];
          for (let i = 0; i < 4; i++) {
            const cyc = (motion.walkCycle + legOffsets[i]) % 1;
            if (rt.legPrevCycle[i] < 0.46 && cyc >= 0.46) {
              const wx = legs[i].payalX + motion.offsetX;
              const wy = legs[i].payalY;
              this.particles.spawnPayalPollen(wx, wy, 11);
              this.audio.playPayalChime(side === "left" ? -0.45 : 0.45);
            }
            rt.legPrevCycle[i] = cyc;
          }
        }
      }
      const leftM = this.getElephantMotion("left", t);
      const rightM = this.getElephantMotion("right", t);
      const leftTip = {
        x: this.manifest.elephants.left.trunkTipX + leftM.offsetX - leftM.trunkLift * 6,
        y: this.manifest.elephants.left.trunkTipY - leftM.trunkLift * 24
      };
      const rightTip = {
        x: this.manifest.elephants.right.trunkTipX + rightM.offsetX + rightM.trunkLift * 6,
        y: this.manifest.elephants.right.trunkTipY - rightM.trunkLift * 24
      };
      this.particles.update(
        clampedDt,
        t,
        leftTip,
        rightTip,
        this.manifest.center.centerX,
        this.manifest.center.kalashBaseY
      );
    }
    stepPendulum(p, drive, stiffness, damping, dt) {
      const accel = -stiffness * (p.angle - drive) - damping * p.vel;
      p.vel += accel * dt;
      p.angle += p.vel * dt;
      p.angle = Math.max(-0.34, Math.min(0.34, p.angle));
    }
    /** Update the offscreen organic vine reveal canvas using the precomputed geodesic distance map */
    updateVineCanvas(progress) {
      if (!this.vineStemSource || !this.vineGrowthBytes || !this.vineWorkImageData) return;
      const quantized = Math.round(progress * 260) / 260;
      if (quantized === this.lastVineProgress) return;
      this.lastVineProgress = quantized;
      const src = this.vineStemSource.data;
      const dst = this.vineWorkImageData.data;
      const growth = this.vineGrowthBytes;
      const len = growth.length;
      const softBand = 0.055;
      const pScaled = progress * (1 + softBand);
      for (let i = 0; i < len; i++) {
        const idx = i * 4;
        const a0 = src[idx + 3];
        if (a0 === 0) {
          dst[idx + 3] = 0;
          continue;
        }
        const d = growth[i] / 255;
        if (d >= pScaled) {
          dst[idx + 3] = 0;
        } else {
          dst[idx] = src[idx];
          dst[idx + 1] = src[idx + 1];
          dst[idx + 2] = src[idx + 2];
          const edge = clamp012((pScaled - d) / softBand);
          const s = edge * edge * (3 - 2 * edge);
          dst[idx + 3] = Math.round(a0 * s);
        }
      }
      this.vineWorkCtx.putImageData(this.vineWorkImageData, 0, 0);
    }
    render(ctx, viewW, viewH) {
      const t = this.elapsed;
      ctx.fillStyle = "#fdfbf7";
      ctx.fillRect(0, 0, viewW, viewH);
      const bgGrad = ctx.createRadialGradient(
        viewW * 0.5,
        viewH * 0.5,
        Math.min(viewW, viewH) * 0.1,
        viewW * 0.5,
        viewH * 0.5,
        Math.max(viewW, viewH) * 0.72
      );
      bgGrad.addColorStop(0, "rgba(255, 253, 248, 0.5)");
      bgGrad.addColorStop(1, "rgba(246, 240, 228, 0.28)");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, viewW, viewH);
      const padX = Math.max(16, viewW * 0.045);
      const padY = Math.max(24, viewH * 0.08);
      const availW = Math.max(100, viewW - padX * 2);
      const availH = Math.max(80, viewH - padY * 2);
      const scale = Math.min(availW / this.manifest.width, availH / this.manifest.height, 1.85);
      const offsetX = (viewW - this.manifest.width * scale) * 0.5;
      const offsetY = (viewH - this.manifest.height * scale) * 0.5;
      this.stageScale = scale;
      this.stageOffsetX = offsetX;
      this.stageOffsetY = offsetY;
      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.scale(scale, scale);
      this.renderLotusAura(ctx, t);
      this.renderCenterpiece(ctx, t);
      this.renderVine(ctx, t);
      this.renderElephant(ctx, "left", t);
      this.renderElephant(ctx, "right", t);
      this.particles.renderGoldMotes(ctx);
      this.particles.renderPollen(ctx);
      this.particles.renderRosePetals(ctx);
      ctx.restore();
    }
    renderLotusAura(ctx, t) {
      const auraU = easeInOutSine((t - 0.62) / 1.15);
      if (auraU <= 5e-3) return;
      const breathe = t > 1.8 ? 1 + 0.06 * Math.sin((t - 1.8) * 1.4) : 1;
      const cx = this.manifest.center.centerX;
      const cy = this.manifest.center.lotusY;
      const r = (58 + 18 * auraU) * breathe;
      ctx.save();
      const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      grad.addColorStop(0, `rgba(255, 224, 146, ${(0.42 * auraU).toFixed(3)})`);
      grad.addColorStop(0.45, `rgba(244, 198, 108, ${(0.22 * auraU).toFixed(3)})`);
      grad.addColorStop(1, "rgba(244, 198, 108, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    renderVine(ctx, t) {
      const vineProgress = easeInOutCubic(t / 1.62);
      if (vineProgress <= 1e-3) return;
      this.updateVineCanvas(vineProgress);
      const stem = this.manifest.vine.stem;
      ctx.drawImage(this.vineWorkCanvas, stem.x, stem.y);
      for (let i = 0; i < this.manifest.vine.flowers.length; i++) {
        const fl = this.manifest.vine.flowers[i];
        const img = this.images.get(fl.file);
        if (!img) continue;
        const localU = clamp012((vineProgress - fl.triggerT * 0.9) / 0.16);
        if (localU <= 1e-3) continue;
        const scale = 0.08 + 0.92 * easeOutBackSoft(localU);
        const ambientSway = t > 1.8 ? Math.sin(t * 1.35 + i * 0.85) * 0.025 : 0;
        const popRot = (1 - easeOutCubic(localU)) * (fl.pivotX < 426.5 ? -0.22 : 0.22);
        ctx.save();
        ctx.translate(fl.pivotX, fl.pivotY);
        ctx.rotate(popRot + ambientSway);
        ctx.scale(scale, scale);
        ctx.globalAlpha = clamp012(localU * 1.6);
        ctx.drawImage(img, fl.x - fl.pivotX, fl.y - fl.pivotY);
        ctx.restore();
      }
    }
    renderCenterpiece(ctx, t) {
      const c = this.manifest.center;
      const kalashRaw = clamp012((t - 0.28) / 1.27);
      if (kalashRaw > 1e-3) {
        const kalashEased = easeInOutCubic(kalashRaw);
        const settleOvershoot = Math.sin(Math.pow(kalashRaw, 1.35) * Math.PI) * 2.4 * (1 - kalashRaw * 0.2);
        const riseY = (1 - kalashEased) * 34 - settleOvershoot;
        const kalashImg = this.images.get(c.kalash.file);
        ctx.save();
        ctx.beginPath();
        ctx.rect(c.kalash.x - 16, 40, c.kalash.w + 32, c.kalashBaseY - 40 + 4);
        ctx.clip();
        const leafU = easeOutCubic((t - 0.58) / 1);
        if (leafU > 1e-3) {
          const leafBreath = t > 1.8 ? Math.sin(t * 1.15) * 0.018 : 0;
          this.drawPivotedLayer(
            ctx,
            c.leafLeft,
            (1 - leafU) * 0.42 + leafBreath,
            0.15 + 0.85 * leafU,
            0.15 + 0.85 * leafU,
            0,
            riseY,
            clamp012(leafU * 1.4)
          );
          this.drawPivotedLayer(
            ctx,
            c.leafRight,
            -(1 - leafU) * 0.42 - leafBreath,
            0.15 + 0.85 * leafU,
            0.15 + 0.85 * leafU,
            0,
            riseY,
            clamp012(leafU * 1.4)
          );
        }
        if (kalashImg) {
          ctx.save();
          ctx.globalAlpha = clamp012(kalashEased * 1.45);
          ctx.drawImage(kalashImg, c.kalash.x, c.kalash.y + riseY);
          ctx.restore();
        }
        const phase1Sheen = clamp012((t - 0.8) / 1);
        if (phase1Sheen > 0 && phase1Sheen < 1) {
          this.renderGoldSheen(ctx, c.kalashGold, 0, riseY, phase1Sheen, 0.65);
        } else if (t > 3.9) {
          const loopPos = (t - 3.9) % 5 / 1.2;
          if (loopPos < 1) {
            this.renderGoldSheen(ctx, c.kalashGold, 0, riseY, loopPos, 0.54);
          }
        }
        ctx.restore();
      }
      const stemU = easeInOutCubic((t - 0.5) / 0.68);
      if (stemU > 1e-3) {
        const lotusRise = (1 - stemU) * 14;
        const breath = t > 1.8 ? Math.sin((t - 1.8) * 1.4) * 0.015 : 0;
        for (const petal of c.petals) {
          const startDelay = 0.56 + petal.order * 0.21;
          const pU = easeInOutSine((t - startDelay) / 0.8);
          if (pU <= 1e-3) continue;
          const angle = petal.closedAngle * (1 - pU) + (petal.closedAngle !== 0 ? Math.sign(petal.closedAngle) * breath : 0);
          const scaleX = 0.34 + 0.66 * pU;
          const scaleY = 0.4 + 0.6 * pU;
          this.drawPivotedLayer(ctx, petal, angle, scaleX, scaleY, 0, lotusRise, clamp012(pU * 1.6));
        }
        const calyxImg = this.images.get(c.calyx.file);
        if (calyxImg) {
          ctx.save();
          ctx.globalAlpha = clamp012(stemU * 1.5);
          ctx.drawImage(calyxImg, c.calyx.x, c.calyx.y + lotusRise);
          ctx.restore();
        }
      }
    }
    renderElephant(ctx, side, t) {
      const el = this.manifest.elephants[side];
      const rt = this.elephantState[side];
      const motion = this.getElephantMotion(side, t);
      if (motion.alpha <= 1e-3) return;
      const dir = el.facing;
      const phaseShift = side === "left" ? 0 : 1.35;
      const walkBobY = motion.walkAmp * Math.sin(motion.walkCycle * Math.PI * 4) * 2.6;
      const shoulderShiftX = motion.walkAmp * Math.cos(motion.walkCycle * Math.PI * 2) * 1.5 * dir;
      const walkPitch = motion.walkAmp * Math.sin(motion.walkCycle * Math.PI * 2) * 0.021 * dir;
      const breathRamp = easeInOutSine((t - 2.9) / 0.9);
      const breathY = breathRamp * Math.sin((t - 2.9) * (Math.PI * 2 / 4.4) + (side === "left" ? 0 : 0.45)) * 0.7;
      const bodyDx = motion.offsetX + shoulderShiftX;
      const bodyDy = walkBobY + breathY;
      ctx.save();
      ctx.globalAlpha = motion.alpha;
      const swishPeriod = side === "left" ? 5.4 : 6.3;
      const swishLocal = (t + (side === "left" ? 0.6 : 3.2)) % swishPeriod;
      const swishDur = 1.65;
      let tailSwish = Math.sin(t * 1.05 + phaseShift) * 0.022 * dir;
      if (swishLocal < swishDur) {
        const su = swishLocal / swishDur;
        const env = Math.sin(su * Math.PI);
        tailSwish += Math.sin(su * Math.PI * 2) * env * 0.19 * dir;
      }
      this.drawPivotedLayer(ctx, el.tail, tailSwish + walkPitch * 0.9, 1, 1, bodyDx, bodyDy, 1);
      this.drawArticulatedLeg(ctx, el.legs.backInner, motion.walkCycle + 0.5, motion.walkAmp, dir, motion.offsetX, bodyDy * 0.32);
      this.drawArticulatedLeg(ctx, el.legs.frontInner, motion.walkCycle + 0.25, motion.walkAmp, dir, motion.offsetX, bodyDy * 0.32);
      this.drawArticulatedLeg(ctx, el.legs.backOuter, motion.walkCycle + 0, motion.walkAmp, dir, motion.offsetX, bodyDy * 0.32);
      this.drawArticulatedLeg(ctx, el.legs.frontOuter, motion.walkCycle + 0.75, motion.walkAmp, dir, motion.offsetX, bodyDy * 0.32);
      const pivotCenterX = el.body.x + el.body.w * 0.5 + bodyDx;
      const pivotCenterY = el.body.y + el.body.h * 0.62 + bodyDy;
      ctx.save();
      ctx.translate(pivotCenterX, pivotCenterY);
      ctx.rotate(walkPitch);
      ctx.translate(-pivotCenterX, -pivotCenterY);
      this.drawBodyWithCurvedTrunk(ctx, el, bodyDx, bodyDy, motion.trunkLift, motion.tipCurl);
      if (t > 3.3) {
        const offset = side === "left" ? 0 : 0.45;
        const loopPos = (t - 3.3 + offset) % 5.2 / 1.4;
        if (loopPos < 1) {
          this.renderGoldSheen(ctx, el.goldMask, bodyDx, bodyDy, loopPos, 0.44);
        }
      }
      this.drawPivotedLayer(ctx, el.tassels.cloth, rt.tassels.cloth.angle, 1, 1, bodyDx, bodyDy, 1);
      this.drawPivotedLayer(ctx, el.tassels.neck, rt.tassels.neck.angle, 1, 1, bodyDx, bodyDy, 1);
      const earPeriod = side === "left" ? 3.85 : 4.65;
      const earOffset = side === "left" ? 0.3 : 2.45;
      const earPrimary = Math.sin((t + earOffset) * (Math.PI * 2 / earPeriod));
      const earSecondary = Math.sin((t + earOffset * 1.3) * (Math.PI * 2 / (earPeriod * 0.57)));
      const earWave = earPrimary * 0.68 + earSecondary * 0.32;
      const earFanRot = earWave * 0.105 * dir;
      const earScaleX = 1 - Math.max(0, earWave) * 0.15 + Math.min(0, earWave) * 0.04;
      this.drawPivotedLayer(ctx, el.ear, earFanRot, earScaleX, 1, bodyDx, bodyDy, 1);
      const earTasselShiftX = -Math.max(0, earWave) * 1.4 * dir;
      this.drawPivotedLayer(ctx, el.tassels.ear, rt.tassels.ear.angle + earFanRot * 0.45, 1, 1, bodyDx + earTasselShiftX, bodyDy, 1);
      ctx.restore();
      ctx.restore();
    }
    /** Renders body + head crisply, with 2-stage seamless trunk salute lift, breathing sway, and delicate tip curl */
    drawBodyWithCurvedTrunk(ctx, el, dx, dy, trunkLift, tipCurl) {
      const img = this.images.get(el.body.file);
      if (!img) return;
      if (Math.abs(trunkLift) < 1e-3 && Math.abs(tipCurl) < 1e-3) {
        ctx.drawImage(img, el.body.x + dx, el.body.y + dy);
        return;
      }
      const bx = el.body.x;
      const by = el.body.y;
      const bw = el.body.w;
      const bh = el.body.h;
      const dir = el.facing;
      const hingeLocalX = Math.max(0, Math.min(bw, el.trunkBaseX - bx));
      const hingeY = el.trunkCenterY;
      const padL = 22;
      const padT = 20;
      const tipSplitY = 56;
      const tctx = this.trunkCtx;
      if (dir === 1) {
        if (hingeLocalX > 0) {
          const staticW = Math.min(bw, hingeLocalX + 1);
          ctx.drawImage(img, 0, 0, staticW, bh, bx + dx, by + dy, staticW, bh);
        }
        const span = Math.max(1, bw - hingeLocalX);
        const colStart = Math.min(27, span - 1);
        const colW = span - colStart;
        const bufW = span + padL * 2;
        const bufH = bh + padT;
        if (this.trunkCanvas.width < bufW || this.trunkCanvas.height < bufH) {
          this.trunkCanvas.width = Math.max(this.trunkCanvas.width, bufW);
          this.trunkCanvas.height = Math.max(this.trunkCanvas.height, bufH);
        }
        tctx.clearRect(0, 0, bufW, bufH);
        tctx.drawImage(img, hingeLocalX, tipSplitY, span, bh - tipSplitY, padL, padT + tipSplitY, span, bh - tipSplitY);
        tctx.drawImage(img, hingeLocalX, 0, colStart, tipSplitY, padL, padT, colStart, tipSplitY);
        const colCenterX = colStart + colW * 0.52;
        const hStep = 2;
        for (let sy = 0; sy < tipSplitY; sy += hStep) {
          const sh = Math.min(hStep + 0.9, tipSplitY - sy);
          const uTip = clamp012((tipSplitY - sy) / 48);
          const curlRot = -tipCurl * Math.pow(uTip, 1.5);
          const curlShiftX = -tipCurl * 7.5 * Math.pow(uTip, 1.55);
          const curlShiftY = -tipCurl * 3 * Math.pow(uTip, 1.7);
          tctx.save();
          tctx.translate(padL + colCenterX + curlShiftX, padT + sy + curlShiftY);
          tctx.rotate(curlRot);
          tctx.drawImage(img, hingeLocalX + colStart, sy, colW, sh, -(colCenterX - colStart), 0, colW, sh);
          tctx.restore();
        }
        const vStep = 2;
        for (let lx = 0; lx < span; lx += vStep) {
          const sw = Math.min(vStep + 0.9, span - lx);
          const u = clamp012(lx / span);
          const rot = -trunkLift * Math.pow(u, 1.45);
          const liftY = -trunkLift * 25 * Math.pow(u, 1.55);
          const shiftX = -trunkLift * 4.5 * Math.pow(u, 1.8);
          ctx.save();
          ctx.translate(bx + dx + hingeLocalX + lx + shiftX, by + dy + hingeY + liftY);
          ctx.rotate(rot);
          ctx.drawImage(this.trunkCanvas, padL + lx, 0, sw, bufH, 0, -hingeY - padT, sw, bufH);
          ctx.restore();
        }
      } else {
        const rightStart = Math.floor(hingeLocalX);
        if (rightStart < bw) {
          const staticX = Math.max(0, rightStart - 1);
          ctx.drawImage(img, staticX, 0, bw - staticX, bh, bx + dx + staticX, by + dy, bw - staticX, bh);
        }
        const span = Math.max(1, rightStart);
        const foreheadW = Math.min(27, span - 1);
        const colW = span - foreheadW;
        const bufW = span + padL * 2;
        const bufH = bh + padT;
        if (this.trunkCanvas.width < bufW || this.trunkCanvas.height < bufH) {
          this.trunkCanvas.width = Math.max(this.trunkCanvas.width, bufW);
          this.trunkCanvas.height = Math.max(this.trunkCanvas.height, bufH);
        }
        tctx.clearRect(0, 0, bufW, bufH);
        tctx.drawImage(img, 0, tipSplitY, span, bh - tipSplitY, padL, padT + tipSplitY, span, bh - tipSplitY);
        tctx.drawImage(img, colW, 0, foreheadW, tipSplitY, padL + colW, padT, foreheadW, tipSplitY);
        const colCenterX = colW * 0.48;
        const hStep = 2;
        for (let sy = 0; sy < tipSplitY; sy += hStep) {
          const sh = Math.min(hStep + 0.9, tipSplitY - sy);
          const uTip = clamp012((tipSplitY - sy) / 48);
          const curlRot = tipCurl * Math.pow(uTip, 1.5);
          const curlShiftX = tipCurl * 7.5 * Math.pow(uTip, 1.55);
          const curlShiftY = -tipCurl * 3 * Math.pow(uTip, 1.7);
          tctx.save();
          tctx.translate(padL + colCenterX + curlShiftX, padT + sy + curlShiftY);
          tctx.rotate(curlRot);
          tctx.drawImage(img, 0, sy, colW, sh, -colCenterX, 0, colW, sh);
          tctx.restore();
        }
        const vStep = 2;
        for (let lx = 0; lx < span; lx += vStep) {
          const sw = Math.min(vStep + 0.9, span - lx);
          const u = clamp012((span - lx) / span);
          const rot = trunkLift * Math.pow(u, 1.45);
          const liftY = -trunkLift * 25 * Math.pow(u, 1.55);
          const shiftX = trunkLift * 4.5 * Math.pow(u, 1.8);
          ctx.save();
          ctx.translate(bx + dx + lx + shiftX, by + dy + hingeY + liftY);
          ctx.rotate(rot);
          ctx.drawImage(this.trunkCanvas, padL + lx, 0, sw, bufH, 0, -hingeY - padT, sw, bufH);
          ctx.restore();
        }
      }
    }
    /** Weighted elephant gait: graceful forward lift-and-swing (0..0.46) followed by grounded vine stance (0.46..1) */
    drawArticulatedLeg(ctx, leg, cycle, walkAmp, dir, dx, dy) {
      const cyc = (cycle % 1 + 1) % 1;
      const maxSwing = 0.165;
      let swingNorm;
      let lift;
      if (cyc < 0.46) {
        const su = cyc / 0.46;
        const eased = easeInOutSine(su);
        swingNorm = -1 + 2 * eased;
        lift = Math.pow(Math.sin(su * Math.PI), 0.85) * 7.5 * walkAmp;
      } else {
        const st = (cyc - 0.46) / 0.54;
        swingNorm = 1 - 2 * st;
        lift = 0;
      }
      const swingAngle = swingNorm * maxSwing * walkAmp * dir;
      this.drawPivotedLayer(ctx, leg, swingAngle, 1, 1, dx, dy - lift, 1);
    }
    drawPivotedLayer(ctx, layer, angle, scaleX, scaleY, dx, dy, alpha) {
      const img = this.images.get(layer.file);
      if (!img || alpha <= 1e-3) return;
      ctx.save();
      if (alpha < 0.999) ctx.globalAlpha *= alpha;
      ctx.translate(layer.pivotX + dx, layer.pivotY + dy);
      ctx.rotate(angle);
      ctx.scale(scaleX, scaleY);
      ctx.drawImage(img, layer.x - layer.pivotX, layer.y - layer.pivotY);
      ctx.restore();
    }
    /** Renders a soft diagonal golden specular sheen strictly masked to gold borders / brass kalash */
    renderGoldSheen(ctx, maskLayer, dx, dy, progress, intensity) {
      const maskImg = this.images.get(maskLayer.file);
      if (!maskImg) return;
      const w = maskLayer.w;
      const h = maskLayer.h;
      if (this.sheenCanvas.width < w || this.sheenCanvas.height < h) {
        this.sheenCanvas.width = Math.max(this.sheenCanvas.width, w);
        this.sheenCanvas.height = Math.max(this.sheenCanvas.height, h);
      }
      const sctx = this.sheenCtx;
      sctx.clearRect(0, 0, w, h);
      const sweepPos = -0.35 + progress * 1.7;
      const cx = w * sweepPos;
      const cy = h * sweepPos * 0.7;
      const bandWidth = Math.max(24, w * 0.24);
      const grad = sctx.createLinearGradient(cx - bandWidth, cy - bandWidth * 0.6, cx + bandWidth, cy + bandWidth * 0.6);
      grad.addColorStop(0, "rgba(255, 248, 210, 0)");
      grad.addColorStop(0.45, `rgba(255, 245, 198, ${(intensity * 0.85).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(255, 253, 234, ${intensity.toFixed(3)})`);
      grad.addColorStop(0.55, `rgba(255, 245, 198, ${(intensity * 0.85).toFixed(3)})`);
      grad.addColorStop(1, "rgba(255, 248, 210, 0)");
      sctx.globalCompositeOperation = "source-over";
      sctx.fillStyle = grad;
      sctx.fillRect(0, 0, w, h);
      sctx.globalCompositeOperation = "destination-in";
      sctx.drawImage(maskImg, 0, 0);
      sctx.globalCompositeOperation = "source-over";
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(this.sheenCanvas, 0, 0, w, h, maskLayer.x + dx, maskLayer.y + dy, w, h);
      ctx.restore();
    }
  };

  // src/main.ts
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
      img.src = src;
    });
  }
  function collectManifestFiles(manifest) {
    const files = /* @__PURE__ */ new Set();
    files.add(manifest.vine.stem.file);
    files.add(manifest.vine.growthMap);
    for (const fl of manifest.vine.flowers) files.add(fl.file);
    files.add(manifest.center.kalash.file);
    files.add(manifest.center.kalashGold.file);
    files.add(manifest.center.leafLeft.file);
    files.add(manifest.center.leafRight.file);
    files.add(manifest.center.calyx.file);
    for (const p of manifest.center.petals) files.add(p.file);
    for (const side of ["left", "right"]) {
      const el = manifest.elephants[side];
      files.add(el.body.file);
      files.add(el.goldMask.file);
      files.add(el.ear.file);
      files.add(el.tail.file);
      files.add(el.tassels.ear.file);
      files.add(el.tassels.neck.file);
      files.add(el.tassels.cloth.file);
      files.add(el.legs.backOuter.file);
      files.add(el.legs.backInner.file);
      files.add(el.legs.frontInner.file);
      files.add(el.legs.frontOuter.file);
    }
    return Array.from(files);
  }
  async function bootstrap() {
    const canvas = document.getElementById("stage-canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const btnReplay = document.getElementById("btn-replay");
    const btnAudio = document.getElementById("btn-audio");
    const iconOn = document.getElementById("icon-sound-on");
    const iconOff = document.getElementById("icon-sound-off");
    const audioLabel = document.getElementById("audio-label");
    const audio = new RoyalAudio();
    const audioInitPromise = audio.init();
    const state = {
      screen: "playing",
      phase: "phase1_foundation",
      elapsed: 0,
      score: 0,
      lives: 1,
      muted: audio.isMuted(),
      ready: false,
      player: { x: 426.5, y: 125.5 }
    };
    let viewW = window.innerWidth;
    let viewH = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    function resize() {
      viewW = window.innerWidth;
      viewH = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(viewW * dpr));
      canvas.height = Math.max(1, Math.round(viewH * dpr));
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
    }
    resize();
    window.addEventListener("resize", resize);
    function syncAudioUI() {
      const muted = audio.isMuted();
      state.muted = muted;
      if (iconOn) iconOn.style.display = muted ? "none" : "block";
      if (iconOff) iconOff.style.display = muted ? "block" : "none";
      if (audioLabel) audioLabel.textContent = muted ? "Muted" : "Sound";
      if (btnAudio) btnAudio.setAttribute("aria-pressed", String(muted));
    }
    syncAudioUI();
    const resp = await fetch("assets/layers/manifest.json");
    const manifest = await resp.json();
    const filePaths = collectManifestFiles(manifest);
    const loadedImages = await Promise.all(filePaths.map(async (f) => [f, await loadImage(f)]));
    const imageMap = new Map(loadedImages);
    await audioInitPromise;
    const scene = new RoyalProcessionScene(manifest, imageMap, audio);
    state.ready = true;
    let paused = false;
    let lastTs = performance.now();
    function renderFrame() {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      scene.render(ctx, viewW, viewH);
      ctx.restore();
    }
    function stepSim(seconds) {
      const step = 1 / 60;
      let remaining = Math.max(0, seconds);
      while (remaining > 1e-4) {
        const dt = Math.min(step, remaining);
        scene.update(dt);
        remaining -= dt;
      }
      state.elapsed = Number(scene.elapsed.toFixed(3));
      state.phase = scene.getPhase();
      renderFrame();
    }
    function replay() {
      audio.unlockAndStartBgm();
      scene.reset();
      state.elapsed = 0;
      state.phase = "phase1_foundation";
      renderFrame();
    }
    const onFirstGesture = () => {
      audio.unlockAndStartBgm();
      syncAudioUI();
    };
    window.addEventListener("pointerdown", onFirstGesture, { once: true });
    window.addEventListener("keydown", onFirstGesture, { once: true });
    canvas.addEventListener("pointerdown", (ev) => {
      audio.unlockAndStartBgm();
      syncAudioUI();
      scene.triggerBlessingAt(ev.clientX, ev.clientY);
      state.score += 1;
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "r" || ev.key === "R") {
        replay();
      } else if (ev.key === "m" || ev.key === "M") {
        audio.toggleMute();
        syncAudioUI();
      }
    });
    btnReplay?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      replay();
    });
    btnAudio?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      audio.toggleMute();
      syncAudioUI();
    });
    window.game = {
      state,
      sim(seconds) {
        stepSim(seconds);
      },
      seek(seconds) {
        scene.reset();
        stepSim(seconds);
      },
      replay,
      pause() {
        paused = true;
      },
      resume() {
        paused = false;
        lastTs = performance.now();
      },
      toggleMute() {
        const m = audio.toggleMute();
        syncAudioUI();
        return m;
      }
    };
    function tick(ts) {
      const dt = Math.min(0.05, Math.max(0, (ts - lastTs) / 1e3));
      lastTs = ts;
      if (!paused) {
        scene.update(dt);
        state.elapsed = Number(scene.elapsed.toFixed(3));
        state.phase = scene.getPhase();
        renderFrame();
      }
      requestAnimationFrame(tick);
    }
    renderFrame();
    requestAnimationFrame(tick);
  }
  bootstrap().catch((err) => {
    console.error("Failed to bootstrap Royal Rajasthani Procession:", err);
  });
})();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vLi4vb3B0L3BpbGxvd2ZvcnQvd2ViLWtpdC9wbGF0Zm9ybS50cyIsICIuLi8uLi9vcHQvcGlsbG93Zm9ydC93ZWIta2l0L2F1ZGlvLnRzIiwgIi4uL3NyYy9hdWRpby50cyIsICIuLi9zcmMvcGFydGljbGVzLnRzIiwgIi4uL3NyYy9zY2VuZS50cyIsICIuLi9zcmMvbWFpbi50cyJdLAogICJzb3VyY2VzQ29udGVudCI6IFsiLyoqXG4gKiBAZmlsZW92ZXJ2aWV3IFBsYXRmb3JtIHN0b3JhZ2UsIGF1dG8tc2F2ZSwgYW5kIHRvdWNoLWdhbWVwYWQgaGVscGVycyBmb3JcbiAqIFBpbGxvd2ZvcnQgV2ViIGdhbWVzLlxuICpcbiAqIFdyYXBzIGB3aW5kb3cucGlsbG93Zm9ydD8uc3RvcmFnZWAgKHdpdGggYSBzYWZlIGBsb2NhbFN0b3JhZ2VgIGZhbGxiYWNrIGZvclxuICogbG9jYWwgcGxheXRlc3RzIGFuZCBzdGFuZGFsb25lIHByZXZpZXdzKSBhbmQgYHdpbmRvdy5waWxsb3dmb3J0Py5nYW1lcGFkYFxuICogc28gZ2FtZXMgZG8gbm90IG5lZWQgdG8gcmUtaW1wbGVtZW50IHBlcnNpc3RlbmNlIHBsdW1iaW5nIG9yIHJlYWQgU0RLIGAuZC50c2BcbiAqIGZpbGVzIG9uIGV2ZXJ5IGJ1aWxkLlxuICovXG5cbi8qKiBBIHRvdWNoLWdhbWVwYWQgYnV0dG9uIHNwZWMgbWF0Y2hpbmcgYHBpbGxvd2ZvcnQvZ2FtZXBhZC5kLnRzYC4gKi9cbmV4cG9ydCB0eXBlIEdhbWVwYWRCdXR0b24gPSB0cnVlIHwgc3RyaW5nIHwge2xhYmVsOiBzdHJpbmc7IGtleTogc3RyaW5nfTtcblxuLyoqIFRvdWNoLWdhbWVwYWQgY29udHJvbCBsYXlvdXQgbWF0Y2hpbmcgYHBpbGxvd2ZvcnQvZ2FtZXBhZC5kLnRzYC4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgR2FtZXBhZENvbnRyb2xzIHtcbiAgZHBhZD86IHRydWUgfCAnYXJyb3dzJyB8ICd3YXNkJztcbiAgYT86IEdhbWVwYWRCdXR0b247XG4gIGI/OiBHYW1lcGFkQnV0dG9uO1xuICB4PzogR2FtZXBhZEJ1dHRvbjtcbiAgeT86IEdhbWVwYWRCdXR0b247XG4gIGxvb2s/OiAoZHg6IG51bWJlciwgZHk6IG51bWJlcikgPT4gdm9pZDtcbiAgem9vbT86IHRydWU7XG59XG5cbi8qKiBPcHRpb25zIGZvciByZWdpc3RlckF1dG9TYXZlKCksIG1hdGNoaW5nIGBwaWxsb3dmb3J0L3N0b3JhZ2UuZC50c2AuICovXG5leHBvcnQgaW50ZXJmYWNlIEF1dG9TYXZlT3B0aW9ucyB7XG4gIC8qKiBQZXJpb2RpYyBzYXZlIGludGVydmFsIGluIG1zIChkZWZhdWx0IDEwMDAwLCBtaW4gMTAwMDsgMCBkaXNhYmxlcykuICovXG4gIGludGVydmFsTXM/OiBudW1iZXI7XG4gIC8qKiBXaGVuIHNldCwgcGVyc2lzdHMgdGhlIGNhbGxiYWNrJ3MgcmV0dXJuIHZhbHVlIHVuZGVyIHRoaXMgc2luZ2xlIGtleS4gKi9cbiAga2V5Pzogc3RyaW5nO1xufVxuXG4vKiogQ2FsbGJhY2sgcGFzc2VkIHRvIHJlZ2lzdGVyQXV0b1NhdmUoKS4gKi9cbmV4cG9ydCB0eXBlIEF1dG9TYXZlQ2FsbGJhY2sgPSAoXG4gIHJlYXNvbjogc3RyaW5nLFxuKSA9PlxuICB8IFJlY29yZDxzdHJpbmcsIHVua25vd24+XG4gIHwgdW5rbm93blxuICB8IHZvaWRcbiAgfCBQcm9taXNlPFJlY29yZDxzdHJpbmcsIHVua25vd24+IHwgdW5rbm93biB8IHZvaWQ+O1xuXG5pbnRlcmZhY2UgUGlsbG93Zm9ydFN0b3JhZ2Uge1xuICBnZXQ8VCA9IHVua25vd24+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU/OiBUKTogUHJvbWlzZTxUIHwgbnVsbD47XG4gIHNldDxUPihrZXk6IHN0cmluZywgdmFsdWU6IFQpOiBQcm9taXNlPFQ+O1xuICBkZWxldGUoa2V5OiBzdHJpbmcpOiBQcm9taXNlPHZvaWQ+O1xuICBvbkF1dG9TYXZlKGNhbGxiYWNrOiBBdXRvU2F2ZUNhbGxiYWNrLCBvcHRpb25zPzogQXV0b1NhdmVPcHRpb25zKTogKCkgPT4gdm9pZDtcbn1cblxuaW50ZXJmYWNlIFBpbGxvd2ZvcnRHbG9iYWwge1xuICBzdG9yYWdlPzogUGlsbG93Zm9ydFN0b3JhZ2U7XG4gIGdhbWVwYWQ/OiB7XG4gICAgc2V0Q29udHJvbHMoY29udHJvbHM6IEdhbWVwYWRDb250cm9scyB8IG51bGwpOiB2b2lkO1xuICB9O1xufVxuXG4vKipcbiAqIE1heCB0aW1lIChtcykgdG8gd2FpdCBmb3IgdGhlIHBhcmVudC1mcmFtZSBzdG9yYWdlIGJyaWRnZSBiZWZvcmUgZmFsbGluZyBiYWNrXG4gKiB0byBgbG9jYWxTdG9yYWdlYC4gUHJldmVudHMgMTVzIGZyZWV6ZXMgd2hlbiBhIGdhbWUgaXMgZW1iZWRkZWQgaW4gYW4gaWZyYW1lXG4gKiB3aXRob3V0IFBpbGxvd2ZvcnQncyBzdG9yYWdlIGhvc3QgKGUuZy4gWmlwbGluZSBTeFMgb3IgQ3Jvd2RQaXgpLlxuICovXG5jb25zdCBIT1NUX1NUT1JBR0VfVElNRU9VVF9NUyA9IDIwMDA7XG5cbi8qKiBTdG9yYWdlIGluc3RhbmNlcyB0aGF0IHRpbWVkIG91dCB3aXRoIG5vIGhvc3QgcmVzcG9uZGVyIChjaXJjdWl0IGJyZWFrZXIpLiAqL1xuY29uc3QgdGltZWRPdXRTdG9yYWdlcyA9IG5ldyBXZWFrU2V0PFBpbGxvd2ZvcnRTdG9yYWdlPigpO1xuXG5mdW5jdGlvbiBnZXRQaWxsb3dmb3J0KCk6IFBpbGxvd2ZvcnRHbG9iYWwgfCB1bmRlZmluZWQge1xuICByZXR1cm4gKGdsb2JhbFRoaXMgYXMge3BpbGxvd2ZvcnQ/OiBQaWxsb3dmb3J0R2xvYmFsfSkucGlsbG93Zm9ydDtcbn1cblxuZnVuY3Rpb24gY2FsbEhvc3RTdG9yYWdlPFQ+KFxuICBzdG9yYWdlOiBQaWxsb3dmb3J0U3RvcmFnZSxcbiAgZm46ICgpID0+IFByb21pc2U8VD4sXG4pOiBQcm9taXNlPFQ+IHtcbiAgaWYgKHRpbWVkT3V0U3RvcmFnZXMuaGFzKHN0b3JhZ2UpKSB7XG4gICAgcmV0dXJuIFByb21pc2UucmVqZWN0KG5ldyBFcnJvcignSG9zdCBzdG9yYWdlIHRpbWVkIG91dCcpKTtcbiAgfVxuICByZXR1cm4gbmV3IFByb21pc2U8VD4oKHJlc29sdmUsIHJlamVjdCkgPT4ge1xuICAgIGxldCBzZXR0bGVkID0gZmFsc2U7XG4gICAgY29uc3QgdGltZXIgPSBzZXRUaW1lb3V0KCgpID0+IHtcbiAgICAgIGlmIChzZXR0bGVkKSByZXR1cm47XG4gICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgIHRpbWVkT3V0U3RvcmFnZXMuYWRkKHN0b3JhZ2UpO1xuICAgICAgY29uc29sZS53YXJuKFxuICAgICAgICAnW3dlYi1raXRdIGhvc3Qgc3RvcmFnZSB0aW1lZCBvdXQ7IGZhbGxpbmcgYmFjayB0byBsb2NhbFN0b3JhZ2UgZm9yIHRoaXMgc2Vzc2lvbi4nLFxuICAgICAgKTtcbiAgICAgIHJlamVjdChuZXcgRXJyb3IoJ0hvc3Qgc3RvcmFnZSB0aW1lZCBvdXQnKSk7XG4gICAgfSwgSE9TVF9TVE9SQUdFX1RJTUVPVVRfTVMpO1xuXG4gICAgUHJvbWlzZS5yZXNvbHZlKClcbiAgICAgIC50aGVuKGZuKVxuICAgICAgLnRoZW4oXG4gICAgICAgICh2YWx1ZSkgPT4ge1xuICAgICAgICAgIGNsZWFyVGltZW91dCh0aW1lcik7XG4gICAgICAgICAgaWYgKCFzZXR0bGVkKSB7XG4gICAgICAgICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgICAgICAgIHJlc29sdmUodmFsdWUpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICAgKGVycikgPT4ge1xuICAgICAgICAgIGNsZWFyVGltZW91dCh0aW1lcik7XG4gICAgICAgICAgaWYgKCFzZXR0bGVkKSB7XG4gICAgICAgICAgICBzZXR0bGVkID0gdHJ1ZTtcbiAgICAgICAgICAgIHJlamVjdChlcnIpO1xuICAgICAgICAgIH1cbiAgICAgICAgfSxcbiAgICAgICk7XG4gIH0pO1xufVxuXG5mdW5jdGlvbiByZWFkTG9jYWxTdG9yYWdlPFQ+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU6IFQpOiBUIHtcbiAgdHJ5IHtcbiAgICBjb25zdCByYXcgPSBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8uZ2V0SXRlbShrZXkpO1xuICAgIGlmIChyYXcgPT09IG51bGwgfHwgcmF3ID09PSB1bmRlZmluZWQpIHJldHVybiBkZWZhdWx0VmFsdWU7XG4gICAgcmV0dXJuIEpTT04ucGFyc2UocmF3KSBhcyBUO1xuICB9IGNhdGNoIHtcbiAgICByZXR1cm4gZGVmYXVsdFZhbHVlO1xuICB9XG59XG5cbmZ1bmN0aW9uIHdyaXRlTG9jYWxTdG9yYWdlKGtleTogc3RyaW5nLCB2YWx1ZTogdW5rbm93bik6IHZvaWQge1xuICB0cnkge1xuICAgIGlmICh2YWx1ZSA9PT0gdW5kZWZpbmVkKSB7XG4gICAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8ucmVtb3ZlSXRlbShrZXkpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBjb25zdCBzZXJpYWxpemVkID0gSlNPTi5zdHJpbmdpZnkodmFsdWUpO1xuICAgIGlmIChzZXJpYWxpemVkICE9PSB1bmRlZmluZWQpIHtcbiAgICAgIGdsb2JhbFRoaXMubG9jYWxTdG9yYWdlPy5zZXRJdGVtKGtleSwgc2VyaWFsaXplZCk7XG4gICAgfVxuICB9IGNhdGNoIHtcbiAgICAvLyBPcGFxdWUgYmxvYjogaWZyYW1lcyBhbmQgcXVvdGEgZXJyb3JzIHRocm93OyBpZ25vcmUgc2FmZWx5LlxuICB9XG59XG5cbi8qKlxuICogUmVhZHMgcGVyc2lzdGVkIEpTT04gZm9yIGBrZXlgLCBmYWxsaW5nIGJhY2sgdG8gYGxvY2FsU3RvcmFnZWAgYW5kIHRoZW5cbiAqIGBkZWZhdWx0VmFsdWVgIHdoZW4gbWlzc2luZyBvciB1bnJlYWRhYmxlLlxuICovXG5leHBvcnQgYXN5bmMgZnVuY3Rpb24gbG9hZFN0YXRlPFQ+KGtleTogc3RyaW5nLCBkZWZhdWx0VmFsdWU6IFQpOiBQcm9taXNlPFQ+IHtcbiAgY29uc3Qgc3RvcmFnZSA9IGdldFBpbGxvd2ZvcnQoKT8uc3RvcmFnZTtcbiAgaWYgKHN0b3JhZ2U/LmdldCkge1xuICAgIHRyeSB7XG4gICAgICBjb25zdCB2YWx1ZSA9IGF3YWl0IGNhbGxIb3N0U3RvcmFnZShzdG9yYWdlLCAoKSA9PlxuICAgICAgICBzdG9yYWdlLmdldDxUPihrZXksIGRlZmF1bHRWYWx1ZSksXG4gICAgICApO1xuICAgICAgcmV0dXJuIHZhbHVlID09PSBudWxsIHx8IHZhbHVlID09PSB1bmRlZmluZWQgPyBkZWZhdWx0VmFsdWUgOiB2YWx1ZTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHJldHVybiByZWFkTG9jYWxTdG9yYWdlKGtleSwgZGVmYXVsdFZhbHVlKTtcbn1cblxuLyoqXG4gKiBQZXJzaXN0cyBKU09OLXNlcmlhbGl6YWJsZSBgdmFsdWVgIHVuZGVyIGBrZXlgIHZpYSBwbGF0Zm9ybSBzdG9yYWdlLCBmYWxsaW5nXG4gKiBiYWNrIHRvIGBsb2NhbFN0b3JhZ2VgLiBOZXZlciB0aHJvd3Mgb24gc3RvcmFnZSB1bmF2YWlsYWJpbGl0eS5cbiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIHNhdmVTdGF0ZTxUPihrZXk6IHN0cmluZywgdmFsdWU6IFQpOiBQcm9taXNlPFQ+IHtcbiAgY29uc3Qgc3RvcmFnZSA9IGdldFBpbGxvd2ZvcnQoKT8uc3RvcmFnZTtcbiAgaWYgKHN0b3JhZ2U/LnNldCkge1xuICAgIHRyeSB7XG4gICAgICByZXR1cm4gYXdhaXQgY2FsbEhvc3RTdG9yYWdlKHN0b3JhZ2UsICgpID0+IHN0b3JhZ2Uuc2V0KGtleSwgdmFsdWUpKTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIEZhbGwgdGhyb3VnaCB0byBsb2NhbFN0b3JhZ2UgZmFsbGJhY2suXG4gICAgfVxuICB9XG4gIHdyaXRlTG9jYWxTdG9yYWdlKGtleSwgdmFsdWUpO1xuICByZXR1cm4gdmFsdWU7XG59XG5cbi8qKiBEZWxldGVzIGBrZXlgIGZyb20gcGxhdGZvcm0gc3RvcmFnZSAob3IgYGxvY2FsU3RvcmFnZWAgZmFsbGJhY2spLiAqL1xuZXhwb3J0IGFzeW5jIGZ1bmN0aW9uIGRlbGV0ZVN0YXRlKGtleTogc3RyaW5nKTogUHJvbWlzZTx2b2lkPiB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5kZWxldGUpIHtcbiAgICB0cnkge1xuICAgICAgYXdhaXQgY2FsbEhvc3RTdG9yYWdlKHN0b3JhZ2UsICgpID0+IHN0b3JhZ2UuZGVsZXRlKGtleSkpO1xuICAgICAgcmV0dXJuO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gRmFsbCB0aHJvdWdoIHRvIGxvY2FsU3RvcmFnZSBmYWxsYmFjay5cbiAgICB9XG4gIH1cbiAgdHJ5IHtcbiAgICBnbG9iYWxUaGlzLmxvY2FsU3RvcmFnZT8ucmVtb3ZlSXRlbShrZXkpO1xuICB9IGNhdGNoIHtcbiAgICAvLyBJZ25vcmUgaW4gb3BhcXVlIGlmcmFtZXMuXG4gIH1cbn1cblxuZnVuY3Rpb24gbWlycm9yQXV0b1NhdmVUb0xvY2FsU3RvcmFnZShcbiAgZGF0YTogdW5rbm93bixcbiAgb3B0aW9uczogQXV0b1NhdmVPcHRpb25zLFxuKTogdm9pZCB7XG4gIGlmIChkYXRhID09PSB1bmRlZmluZWQgfHwgZGF0YSA9PT0gbnVsbCkgcmV0dXJuO1xuICBpZiAob3B0aW9ucy5rZXkpIHtcbiAgICB3cml0ZUxvY2FsU3RvcmFnZShvcHRpb25zLmtleSwgZGF0YSk7XG4gIH0gZWxzZSBpZiAodHlwZW9mIGRhdGEgPT09ICdvYmplY3QnICYmICFBcnJheS5pc0FycmF5KGRhdGEpKSB7XG4gICAgZm9yIChjb25zdCBbaywgdl0gb2YgT2JqZWN0LmVudHJpZXMoZGF0YSBhcyBSZWNvcmQ8c3RyaW5nLCB1bmtub3duPikpIHtcbiAgICAgIGlmICh2ICE9PSB1bmRlZmluZWQpIHdyaXRlTG9jYWxTdG9yYWdlKGssIHYpO1xuICAgIH1cbiAgfVxufVxuXG5hc3luYyBmdW5jdGlvbiBwZXJzaXN0QXV0b1NhdmVSZXN1bHQoXG4gIGRhdGE6IHVua25vd24sXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyxcbik6IFByb21pc2U8dm9pZD4ge1xuICBpZiAoZGF0YSA9PT0gdW5kZWZpbmVkIHx8IGRhdGEgPT09IG51bGwpIHJldHVybjtcbiAgaWYgKG9wdGlvbnMua2V5KSB7XG4gICAgYXdhaXQgc2F2ZVN0YXRlKG9wdGlvbnMua2V5LCBkYXRhKTtcbiAgfSBlbHNlIGlmICh0eXBlb2YgZGF0YSA9PT0gJ29iamVjdCcgJiYgIUFycmF5LmlzQXJyYXkoZGF0YSkpIHtcbiAgICBhd2FpdCBQcm9taXNlLmFsbChcbiAgICAgIE9iamVjdC5lbnRyaWVzKGRhdGEgYXMgUmVjb3JkPHN0cmluZywgdW5rbm93bj4pXG4gICAgICAgIC5maWx0ZXIoKFssIHZdKSA9PiB2ICE9PSB1bmRlZmluZWQpXG4gICAgICAgIC5tYXAoKFtrLCB2XSkgPT4gc2F2ZVN0YXRlKGssIHYpKSxcbiAgICApO1xuICB9XG59XG5cbi8qKlxuICogUmVnaXN0ZXJzIGFuIGF1dG8tc2F2ZSBjYWxsYmFjayB1c2luZyBgcGlsbG93Zm9ydC5zdG9yYWdlLm9uQXV0b1NhdmVgIHdoZW5cbiAqIGF2YWlsYWJsZSwgb3IgZmFsbHMgYmFjayB0byBgdmlzaWJpbGl0eWNoYW5nZWAsIGBwYWdlaGlkZWAsIGFuZCBhIHBlcmlvZGljXG4gKiB0aW1lciB3cml0aW5nIHRocm91Z2ggYHNhdmVTdGF0ZWAuIFJldHVybnMgYHVuc3Vic2NyaWJlKClgLlxuICovXG5leHBvcnQgZnVuY3Rpb24gcmVnaXN0ZXJBdXRvU2F2ZShcbiAgY2FsbGJhY2s6IEF1dG9TYXZlQ2FsbGJhY2ssXG4gIG9wdGlvbnM6IEF1dG9TYXZlT3B0aW9ucyA9IHt9LFxuKTogKCkgPT4gdm9pZCB7XG4gIGNvbnN0IHN0b3JhZ2UgPSBnZXRQaWxsb3dmb3J0KCk/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlPy5vbkF1dG9TYXZlICYmICF0aW1lZE91dFN0b3JhZ2VzLmhhcyhzdG9yYWdlKSkge1xuICAgIHJldHVybiBzdG9yYWdlLm9uQXV0b1NhdmUoYXN5bmMgKHJlYXNvbikgPT4ge1xuICAgICAgY29uc3QgZGF0YSA9IGF3YWl0IGNhbGxiYWNrKHJlYXNvbik7XG4gICAgICBpZiAodGltZWRPdXRTdG9yYWdlcy5oYXMoc3RvcmFnZSkpIHtcbiAgICAgICAgYXdhaXQgcGVyc2lzdEF1dG9TYXZlUmVzdWx0KGRhdGEsIG9wdGlvbnMpO1xuICAgICAgICByZXR1cm4gdW5kZWZpbmVkO1xuICAgICAgfVxuICAgICAgLy8gTWlycm9yIHRvIGxvY2FsU3RvcmFnZSAoY2F1Z2h0IG5vLW9wIGluIHJlYWwgUGlsbG93Zm9ydCBnYW1lIGlmcmFtZXMpXG4gICAgICAvLyBzbyBob3N0bGVzcyBpZnJhbWVzIHN0aWxsIHBlcnNpc3QgaWYgbm8gZWFybGllciByZWFkIHRpbWVkIG91dCwgd2hpbGVcbiAgICAgIC8vIHJldHVybmluZyBgZGF0YWAgcHJlc2VydmVzIHN0b3JhZ2UuanMncyBzZXRCYXRjaCArIGZsdXNoSW1tZWRpYXRlLlxuICAgICAgbWlycm9yQXV0b1NhdmVUb0xvY2FsU3RvcmFnZShkYXRhLCBvcHRpb25zKTtcbiAgICAgIHJldHVybiBkYXRhO1xuICAgIH0sIG9wdGlvbnMpO1xuICB9XG5cbiAgbGV0IGRpc3Bvc2VkID0gZmFsc2U7XG4gIGNvbnN0IHJ1biA9IGFzeW5jIChyZWFzb246IHN0cmluZykgPT4ge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIHRyeSB7XG4gICAgICBjb25zdCBkYXRhID0gYXdhaXQgY2FsbGJhY2socmVhc29uKTtcbiAgICAgIGF3YWl0IHBlcnNpc3RBdXRvU2F2ZVJlc3VsdChkYXRhLCBvcHRpb25zKTtcbiAgICB9IGNhdGNoIChlcnJvcikge1xuICAgICAgY29uc29sZS5lcnJvcignW3dlYi1raXRdIGF1dG8tc2F2ZTonLCBlcnJvcik7XG4gICAgfVxuICB9O1xuXG4gIGNvbnN0IGFib3J0ID0gbmV3IEFib3J0Q29udHJvbGxlcigpO1xuICBjb25zdCBsaXN0ZW5lck9wdHMgPSB7c2lnbmFsOiBhYm9ydC5zaWduYWx9O1xuICBjb25zdCBkb2MgPSAoZ2xvYmFsVGhpcyBhcyB7ZG9jdW1lbnQ/OiBEb2N1bWVudH0pLmRvY3VtZW50O1xuICBjb25zdCB3aW4gPSAoZ2xvYmFsVGhpcyBhcyB7d2luZG93PzogV2luZG93fSkud2luZG93O1xuICBkb2M/LmFkZEV2ZW50TGlzdGVuZXIoXG4gICAgJ3Zpc2liaWxpdHljaGFuZ2UnLFxuICAgICgpID0+IHtcbiAgICAgIGlmIChkb2M/LnZpc2liaWxpdHlTdGF0ZSA9PT0gJ2hpZGRlbicpIHZvaWQgcnVuKCd2aXNpYmlsaXR5Y2hhbmdlJyk7XG4gICAgfSxcbiAgICBsaXN0ZW5lck9wdHMsXG4gICk7XG4gIHdpbj8uYWRkRXZlbnRMaXN0ZW5lcigncGFnZWhpZGUnLCAoKSA9PiB2b2lkIHJ1bigncGFnZWhpZGUnKSwgbGlzdGVuZXJPcHRzKTtcblxuICBjb25zdCByYXdJbnRlcnZhbCA9IG9wdGlvbnMuaW50ZXJ2YWxNcyA/PyAxMDAwMDtcbiAgbGV0IHRpbWVyOiBSZXR1cm5UeXBlPHR5cGVvZiBzZXRJbnRlcnZhbD4gfCBudWxsID0gbnVsbDtcbiAgaWYgKE51bWJlci5pc0Zpbml0ZShyYXdJbnRlcnZhbCkgJiYgcmF3SW50ZXJ2YWwgPiAwKSB7XG4gICAgY29uc3QgY2xhbXBlZE1zID0gTWF0aC5tYXgoMTAwMCwgcmF3SW50ZXJ2YWwpO1xuICAgIHRpbWVyID0gc2V0SW50ZXJ2YWwoKCkgPT4gdm9pZCBydW4oJ2ludGVydmFsJyksIGNsYW1wZWRNcyk7XG4gIH1cblxuICByZXR1cm4gKCkgPT4ge1xuICAgIGRpc3Bvc2VkID0gdHJ1ZTtcbiAgICBhYm9ydC5hYm9ydCgpO1xuICAgIGlmICh0aW1lciAhPT0gbnVsbCkgY2xlYXJJbnRlcnZhbCh0aW1lcik7XG4gIH07XG59XG5cbi8qKlxuICogU2hvd3Mgb3IgdXBkYXRlcyB0b3VjaCBjb250cm9scyBvbiBwaG9uZXMsIG9yIGhpZGVzIHRoZW0gd2hlbiBgbnVsbGAuXG4gKiBTYWZlIG5vLW9wIHdoZW4gdGhlIHRvdWNoLWdhbWVwYWQgc2NyaXB0IGlzIG5vdCBsb2FkZWQuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBzZXRUb3VjaENvbnRyb2xzKGNvbnRyb2xzOiBHYW1lcGFkQ29udHJvbHMgfCBudWxsKTogdm9pZCB7XG4gIHRyeSB7XG4gICAgKFxuICAgICAgZ2xvYmFsVGhpcyBhcyB7cGlsbG93Zm9ydD86IFBpbGxvd2ZvcnRHbG9iYWx9XG4gICAgKS5waWxsb3dmb3J0Py5nYW1lcGFkPy5zZXRDb250cm9scyhjb250cm9scyk7XG4gIH0gY2F0Y2gge1xuICAgIC8vIElnbm9yZSBpZiB0b3VjaC1nYW1lcGFkIGhvc3Qgc2NyaXB0IGlzIHVuYXZhaWxhYmxlLlxuICB9XG59XG4iLCAiLyoqXG4gKiBAZmlsZW92ZXJ2aWV3IEVuZ2luZS1hZ25vc3RpYyBXZWIgQXVkaW8gcGx1bWJpbmcgZm9yIFBpbGxvd2ZvcnQgV2ViIGdhbWVzLlxuICpcbiAqIEhhbmRsZXMgZmlyc3QtZ2VzdHVyZSBBdWRpb0NvbnRleHQgdW5sb2NrLCBpZnJhbWUtc2FmZSBgZmV0Y2goc3RyaW5nKWAgYXVkaW9cbiAqIGxvYWRpbmcsIGxvb3BpbmcgQkdNIHdpdGggY3Jvc3NmYWRlL3N0b3AsIHJhdGUtbGltaXRlZCBvbmUtc2hvdCBTRlgsIHZvbHVtZVxuICogYnVzZXMsIGFuZCBvcHRpb25hbCBtdXRlIHBlcnNpc3RlbmNlLiBDb250YWlucyBubyBwcmVzZXQgc291bmRzOyBleHBvc2VzXG4gKiBgY29udGV4dGAgYW5kIGBzZnhHYWluYC9gYmdtR2FpbmAgc28gZ2FtZXMgd2l0aCBjdXN0b20gV2ViIEF1ZGlvIHN5bnRocyBjYW5cbiAqIGNvbm5lY3QgaW50byB0aGUgc2FtZSB1bmxvY2tlZCwgbXV0ZS1hd2FyZSBidXMuXG4gKi9cblxuaW1wb3J0IHtsb2FkU3RhdGUsIHNhdmVTdGF0ZX0gZnJvbSAnQHBpbGxvd2ZvcnQvd2ViLWtpdC9wbGF0Zm9ybSc7XG5cbi8qKiBPcHRpb25zIGZvciBjcmVhdGVBdWRpbygpLiAqL1xuZXhwb3J0IGludGVyZmFjZSBBdWRpb09wdGlvbnMge1xuICAvKiogSW5pdGlhbCBCR00gYnVzIGdhaW4gaW4gWzAsIDFdLiBEZWZhdWx0IDAuNS4gKi9cbiAgYmdtVm9sdW1lPzogbnVtYmVyO1xuICAvKiogSW5pdGlhbCBTRlggYnVzIGdhaW4gaW4gWzAsIDFdLiBEZWZhdWx0IDAuOC4gKi9cbiAgc2Z4Vm9sdW1lPzogbnVtYmVyO1xuICAvKiogSW5pdGlhbCBtdXRlIHN0YXRlIChvdmVycmlkZGVuIGlmIGBtdXRlU3RvcmFnZUtleWAgaGFzIGEgc2F2ZWQgdmFsdWUpLiAqL1xuICBtdXRlZD86IGJvb2xlYW47XG4gIC8qKiBXaGVuIHNldCwgbG9hZHMgYW5kIHBlcnNpc3RzIHRoZSBtdXRlIGJvb2xlYW4gdW5kZXIgdGhpcyBzdG9yYWdlIGtleS4gKi9cbiAgbXV0ZVN0b3JhZ2VLZXk/OiBzdHJpbmc7XG4gIC8qKiBEZWZhdWx0IG1pbmltdW0gbXMgYmV0d2VlbiBpZGVudGljYWwgU0ZYIHBsYXlzLiBEZWZhdWx0IDQwLiAqL1xuICBkZWZhdWx0U2Z4TWluR2FwTXM/OiBudW1iZXI7XG4gIC8qKiBUZXN0IGhvb2sgZm9yIHN1cHBseWluZyBhIGZha2UgQXVkaW9Db250ZXh0LiAqL1xuICBjcmVhdGVDb250ZXh0PzogKCkgPT4gQXVkaW9Db250ZXh0O1xuICAvKiogVGVzdCBob29rIGZvciB0aGUgbW9ub3RvbmljIGNsb2NrIChtcykuIERlZmF1bHRzIHRvIGBwZXJmb3JtYW5jZS5ub3dgLiAqL1xuICBub3c/OiAoKSA9PiBudW1iZXI7XG59XG5cbi8qKiBPcHRpb25zIGZvciBwbGF5QmdtKCkuICovXG5leHBvcnQgaW50ZXJmYWNlIEJnbVBsYXlPcHRpb25zIHtcbiAgbG9vcD86IGJvb2xlYW47XG4gIC8qKiBQZXItdHJhY2sgZ2FpbiBtdWx0aXBsaWVyIGluIFswLCAxXS4gRGVmYXVsdCAxLiAqL1xuICB2b2x1bWU/OiBudW1iZXI7XG4gIC8qKiBPcHRpb25hbCBmYWRlLWluL291dCBkdXJhdGlvbiBpbiBtcy4gRGVmYXVsdCAwLiAqL1xuICBmYWRlTXM/OiBudW1iZXI7XG59XG5cbi8qKiBPcHRpb25zIGZvciBwbGF5U2Z4KCkuICovXG5leHBvcnQgaW50ZXJmYWNlIFNmeFBsYXlPcHRpb25zIHtcbiAgLyoqIFBlci1wbGF5IGdhaW4gbXVsdGlwbGllciBpbiBbMCwgMV0uIERlZmF1bHQgMS4gKi9cbiAgdm9sdW1lPzogbnVtYmVyO1xuICAvKiogQmFzZSBwbGF5YmFjayByYXRlLiBEZWZhdWx0IDEuICovXG4gIHJhdGU/OiBudW1iZXI7XG4gIC8qKiBSYW5kb20gXHUwMEIxIHBsYXliYWNrIHJhdGUgc3ByZWFkIChlLmcuIDAuMDggXHUyMTkyIFtyYXRlLTAuMDgsIHJhdGUrMC4wOF0pLiAqL1xuICBqaXR0ZXI/OiBudW1iZXI7XG4gIC8qKiBNaW5pbXVtIG1zIGJldHdlZW4gcGxheXMgb2YgdGhlIHNhbWUga2V5LiBEZWZhdWx0cyB0byBgZGVmYXVsdFNmeE1pbkdhcE1zYC4gKi9cbiAgbWluR2FwTXM/OiBudW1iZXI7XG59XG5cbi8qKiBIYW5kbGUgcmV0dXJuZWQgYnkgY3JlYXRlQXVkaW8oKS4gKi9cbmV4cG9ydCBpbnRlcmZhY2UgQXVkaW9NYW5hZ2VyIHtcbiAgLyoqIFVubG9ja2VkIEF1ZGlvQ29udGV4dCAobnVsbCBiZWZvcmUgZmlyc3QgdW5sb2NrIG9yIHdoZW4gdW5zdXBwb3J0ZWQpLiAqL1xuICByZWFkb25seSBjb250ZXh0OiBBdWRpb0NvbnRleHQgfCBudWxsO1xuICAvKiogQkdNIGdhaW4gYnVzIGZvciBjdXN0b20gcm91dGluZy4gKi9cbiAgcmVhZG9ubHkgYmdtR2FpbjogR2Fpbk5vZGUgfCBudWxsO1xuICAvKiogU0ZYIGdhaW4gYnVzIGZvciBjdXN0b20gV2ViIEF1ZGlvIHN5bnRocy4gKi9cbiAgcmVhZG9ubHkgc2Z4R2FpbjogR2Fpbk5vZGUgfCBudWxsO1xuICAvKiogTGF6aWx5IGNyZWF0ZXMgYW5kIHJlc3VtZXMgdGhlIEF1ZGlvQ29udGV4dDsgc2FmZSB0byBjYWxsIHJlcGVhdGVkbHkuICovXG4gIHVubG9jaygpOiBQcm9taXNlPHZvaWQ+O1xuICAvKiogUHJlbG9hZHMgbmFtZWQgYXVkaW8gVVJMcyBpbiBwYXJhbGxlbDsgbmV2ZXIgcmVqZWN0cyBvbiBtaXNzaW5nIGZpbGVzLiAqL1xuICBsb2FkKFxuICAgIHRyYWNrczogUmVjb3JkPHN0cmluZywgc3RyaW5nIHwgVVJMPixcbiAgKTogUHJvbWlzZTx7bG9hZGVkOiBzdHJpbmdbXTsgZmFpbGVkOiBzdHJpbmdbXX0+O1xuICAvKiogUGxheXMgYSBwcmVsb2FkZWQga2V5IG9yIFVSTCBhcyBsb29waW5nIEJHTS4gKi9cbiAgcGxheUJnbShrZXlPclVybDogc3RyaW5nLCBvcHRpb25zPzogQmdtUGxheU9wdGlvbnMpOiB2b2lkO1xuICAvKiogU3RvcHMgYWN0aXZlIEJHTSAod2l0aCBvcHRpb25hbCBmYWRlLW91dCBpbiBtcykuICovXG4gIHN0b3BCZ20oZmFkZU1zPzogbnVtYmVyKTogdm9pZDtcbiAgLyoqIFBsYXlzIGEgcHJlbG9hZGVkIGtleSBvciBVUkwgYXMgYSBvbmUtc2hvdCBTRlguICovXG4gIHBsYXlTZngoa2V5T3JVcmw6IHN0cmluZywgb3B0aW9ucz86IFNmeFBsYXlPcHRpb25zKTogdm9pZDtcbiAgc2V0TXV0ZWQobXV0ZWQ6IGJvb2xlYW4pOiB2b2lkO1xuICB0b2dnbGVNdXRlKCk6IGJvb2xlYW47XG4gIGlzTXV0ZWQoKTogYm9vbGVhbjtcbiAgc2V0QmdtVm9sdW1lKHZvbHVtZTogbnVtYmVyKTogdm9pZDtcbiAgc2V0U2Z4Vm9sdW1lKHZvbHVtZTogbnVtYmVyKTogdm9pZDtcbiAgLyoqIFN0b3BzIGF1ZGlvLCByZW1vdmVzIGdlc3R1cmUgbGlzdGVuZXJzLCBhbmQgY2xvc2VzIHRoZSBBdWRpb0NvbnRleHQuICovXG4gIGRpc3Bvc2UoKTogdm9pZDtcbn1cblxuZnVuY3Rpb24gY2xhbXAwMSh2OiBudW1iZXIpOiBudW1iZXIge1xuICByZXR1cm4gTnVtYmVyLmlzRmluaXRlKHYpID8gTWF0aC5taW4oMSwgTWF0aC5tYXgoMCwgdikpIDogMDtcbn1cblxuYXN5bmMgZnVuY3Rpb24gcmVhZFNhdmVkTXV0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8Ym9vbGVhbiB8IG51bGw+IHtcbiAgY29uc3QgdmFsID0gYXdhaXQgbG9hZFN0YXRlPGJvb2xlYW4gfCBudWxsPihrZXksIG51bGwpO1xuICByZXR1cm4gdHlwZW9mIHZhbCA9PT0gJ2Jvb2xlYW4nID8gdmFsIDogbnVsbDtcbn1cblxuZnVuY3Rpb24gd3JpdGVTYXZlZE11dGUoa2V5OiBzdHJpbmcsIG11dGVkOiBib29sZWFuKTogdm9pZCB7XG4gIHZvaWQgc2F2ZVN0YXRlKGtleSwgbXV0ZWQpO1xufVxuXG4vKiogQ3JlYXRlcyBhbiBlbmdpbmUtYWdub3N0aWMgV2ViIEF1ZGlvIG1hbmFnZXIgd2l0aCBhdXRvbWF0aWMgZ2VzdHVyZSB1bmxvY2suICovXG5leHBvcnQgZnVuY3Rpb24gY3JlYXRlQXVkaW8ob3B0aW9uczogQXVkaW9PcHRpb25zID0ge30pOiBBdWRpb01hbmFnZXIge1xuICBsZXQgYmdtVm9sdW1lID0gY2xhbXAwMShvcHRpb25zLmJnbVZvbHVtZSA/PyAwLjUpO1xuICBsZXQgc2Z4Vm9sdW1lID0gY2xhbXAwMShvcHRpb25zLnNmeFZvbHVtZSA/PyAwLjgpO1xuICBsZXQgbXV0ZWQgPSBCb29sZWFuKG9wdGlvbnMubXV0ZWQgPz8gZmFsc2UpO1xuICBjb25zdCBtdXRlU3RvcmFnZUtleSA9IG9wdGlvbnMubXV0ZVN0b3JhZ2VLZXk7XG4gIGNvbnN0IGRlZmF1bHRTZnhNaW5HYXBNcyA9IE1hdGgubWF4KDAsIG9wdGlvbnMuZGVmYXVsdFNmeE1pbkdhcE1zID8/IDQwKTtcbiAgY29uc3Qgbm93ID0gb3B0aW9ucy5ub3cgPz8gKCgpID0+IHBlcmZvcm1hbmNlLm5vdygpKTtcblxuICBsZXQgY3R4OiBBdWRpb0NvbnRleHQgfCBudWxsID0gbnVsbDtcbiAgbGV0IG1hc3RlckdhaW46IEdhaW5Ob2RlIHwgbnVsbCA9IG51bGw7XG4gIGxldCBiZ21HYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBsZXQgc2Z4R2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgbGV0IGRpc3Bvc2VkID0gZmFsc2U7XG4gIGxldCBtdXRlRXhwbGljaXRseVNldCA9IGZhbHNlO1xuXG4gIGNvbnN0IHJhd0J5dGVzID0gbmV3IE1hcDxzdHJpbmcsIEFycmF5QnVmZmVyPigpO1xuICBjb25zdCBkZWNvZGVkID0gbmV3IE1hcDxzdHJpbmcsIEF1ZGlvQnVmZmVyPigpO1xuICBjb25zdCBwZW5kaW5nTG9hZHMgPSBuZXcgTWFwPHN0cmluZywgUHJvbWlzZTx2b2lkPj4oKTtcbiAgY29uc3QgcmVnaXN0ZXJlZEtleXMgPSBuZXcgU2V0PHN0cmluZz4oKTtcbiAgY29uc3QgcGVuZGluZ0RlY29kZXMgPSBuZXcgTWFwPHN0cmluZywgUHJvbWlzZTxBdWRpb0J1ZmZlciB8IG51bGw+PigpO1xuICBjb25zdCBsYXN0U2Z4QXQgPSBuZXcgTWFwPHN0cmluZywgbnVtYmVyPigpO1xuXG4gIGxldCBjdXJyZW50QmdtOiB7XG4gICAga2V5OiBzdHJpbmc7XG4gICAgc291cmNlOiBBdWRpb0J1ZmZlclNvdXJjZU5vZGU7XG4gICAgZ2FpbjogR2Fpbk5vZGU7XG4gIH0gfCBudWxsID0gbnVsbDtcbiAgbGV0IHBlbmRpbmdCZ206IHtrZXk6IHN0cmluZzsgb3B0czogQmdtUGxheU9wdGlvbnN9IHwgbnVsbCA9IG51bGw7XG4gIGxldCBsb2FkaW5nQmdtS2V5OiBzdHJpbmcgfCBudWxsID0gbnVsbDtcbiAgbGV0IGJnbUdlbmVyYXRpb24gPSAwO1xuXG4gIGlmIChtdXRlU3RvcmFnZUtleSkge1xuICAgIHZvaWQgcmVhZFNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSkudGhlbigoc2F2ZWQpID0+IHtcbiAgICAgIGlmICghZGlzcG9zZWQgJiYgIW11dGVFeHBsaWNpdGx5U2V0ICYmIHNhdmVkICE9PSBudWxsKSB7XG4gICAgICAgIG11dGVkID0gc2F2ZWQ7XG4gICAgICAgIHN5bmNHYWlucygpO1xuICAgICAgfVxuICAgIH0pO1xuICB9XG5cbiAgZnVuY3Rpb24gc3luY0dhaW5zKCk6IHZvaWQge1xuICAgIGlmIChtYXN0ZXJHYWluKSBtYXN0ZXJHYWluLmdhaW4udmFsdWUgPSBtdXRlZCA/IDAgOiAxO1xuICAgIGlmIChiZ21HYWluKSBiZ21HYWluLmdhaW4udmFsdWUgPSBiZ21Wb2x1bWU7XG4gICAgaWYgKHNmeEdhaW4pIHNmeEdhaW4uZ2Fpbi52YWx1ZSA9IHNmeFZvbHVtZTtcbiAgfVxuXG4gIGZ1bmN0aW9uIGVuc3VyZUNvbnRleHQoKTogQXVkaW9Db250ZXh0IHwgbnVsbCB7XG4gICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICBpZiAoY3R4KSByZXR1cm4gY3R4O1xuICAgIGNvbnN0IGN0b3IgPVxuICAgICAgb3B0aW9ucy5jcmVhdGVDb250ZXh0ID8/XG4gICAgICAoKCkgPT4ge1xuICAgICAgICBjb25zdCBBdWRpb0N0eCA9XG4gICAgICAgICAgZ2xvYmFsVGhpcy5BdWRpb0NvbnRleHQgPz9cbiAgICAgICAgICAoZ2xvYmFsVGhpcyBhcyB7d2Via2l0QXVkaW9Db250ZXh0PzogdHlwZW9mIEF1ZGlvQ29udGV4dH0pXG4gICAgICAgICAgICAud2Via2l0QXVkaW9Db250ZXh0O1xuICAgICAgICBpZiAoIUF1ZGlvQ3R4KSB0aHJvdyBuZXcgRXJyb3IoJ0F1ZGlvQ29udGV4dCB1bmF2YWlsYWJsZScpO1xuICAgICAgICByZXR1cm4gbmV3IEF1ZGlvQ3R4KCk7XG4gICAgICB9KTtcbiAgICB0cnkge1xuICAgICAgY3R4ID0gY3RvcigpO1xuICAgICAgbWFzdGVyR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBiZ21HYWluID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIHNmeEdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgYmdtR2Fpbi5jb25uZWN0KG1hc3RlckdhaW4pO1xuICAgICAgc2Z4R2Fpbi5jb25uZWN0KG1hc3RlckdhaW4pO1xuICAgICAgbWFzdGVyR2Fpbi5jb25uZWN0KGN0eC5kZXN0aW5hdGlvbik7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICAgIHJldHVybiBjdHg7XG4gICAgfSBjYXRjaCB7XG4gICAgICBjdHggPSBudWxsO1xuICAgICAgcmV0dXJuIG51bGw7XG4gICAgfVxuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gZmV0Y2hCeXRlcyh1cmw6IHN0cmluZyB8IFVSTCk6IFByb21pc2U8QXJyYXlCdWZmZXIgfCBudWxsPiB7XG4gICAgdHJ5IHtcbiAgICAgIC8vIFBsYWluIHN0cmluZyBmZXRjaCgpIHdvcmtzIGluc2lkZSB0aGUgYmxvYjogcHJldmlldyBpZnJhbWUgYnJpZGdlLlxuICAgICAgY29uc3QgcmVzID0gYXdhaXQgZmV0Y2goU3RyaW5nKHVybCkpO1xuICAgICAgaWYgKCFyZXMub2spIHJldHVybiBudWxsO1xuICAgICAgcmV0dXJuIGF3YWl0IHJlcy5hcnJheUJ1ZmZlcigpO1xuICAgIH0gY2F0Y2gge1xuICAgICAgcmV0dXJuIG51bGw7XG4gICAgfVxuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gcmVzb2x2ZUJ1ZmZlcihrZXlPclVybDogc3RyaW5nKTogUHJvbWlzZTxBdWRpb0J1ZmZlciB8IG51bGw+IHtcbiAgICBpZiAoZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgIGNvbnN0IGNhY2hlZCA9IGRlY29kZWQuZ2V0KGtleU9yVXJsKTtcbiAgICBpZiAoY2FjaGVkKSByZXR1cm4gY2FjaGVkO1xuICAgIGNvbnN0IGluZmxpZ2h0ID0gcGVuZGluZ0RlY29kZXMuZ2V0KGtleU9yVXJsKTtcbiAgICBpZiAoaW5mbGlnaHQpIHJldHVybiBpbmZsaWdodDtcblxuICAgIGNvbnN0IHRhc2sgPSAoYXN5bmMgKCkgPT4ge1xuICAgICAgdHJ5IHtcbiAgICAgICAgY29uc3QgcGVuZGluZ0xvYWQgPSBwZW5kaW5nTG9hZHMuZ2V0KGtleU9yVXJsKTtcbiAgICAgICAgaWYgKHBlbmRpbmdMb2FkKSB7XG4gICAgICAgICAgYXdhaXQgcGVuZGluZ0xvYWQ7XG4gICAgICAgICAgaWYgKGRpc3Bvc2VkKSByZXR1cm4gbnVsbDtcbiAgICAgICAgICBjb25zdCBhZnRlckxvYWQgPSBkZWNvZGVkLmdldChrZXlPclVybCk7XG4gICAgICAgICAgaWYgKGFmdGVyTG9hZCkgcmV0dXJuIGFmdGVyTG9hZDtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCBhdWRpb0N0eCA9IGVuc3VyZUNvbnRleHQoKTtcbiAgICAgICAgaWYgKCFhdWRpb0N0eCkgcmV0dXJuIG51bGw7XG4gICAgICAgIGxldCBieXRlcyA9IHJhd0J5dGVzLmdldChrZXlPclVybCk7XG4gICAgICAgIGlmICghYnl0ZXMpIHtcbiAgICAgICAgICBpZiAocmVnaXN0ZXJlZEtleXMuaGFzKGtleU9yVXJsKSkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgY29uc3QgZmV0Y2hlZCA9IGF3YWl0IGZldGNoQnl0ZXMoa2V5T3JVcmwpO1xuICAgICAgICAgIGlmICghZmV0Y2hlZCB8fCBkaXNwb3NlZCkgcmV0dXJuIG51bGw7XG4gICAgICAgICAgYnl0ZXMgPSBmZXRjaGVkO1xuICAgICAgICB9XG4gICAgICAgIC8vIFNsaWNlIHNvIGRlY29kZUF1ZGlvRGF0YSBkZXRhY2hpbmcgdGhlIGJ1ZmZlciBkb2VzIG5vdCBjb3JydXB0IGNhY2hlLlxuICAgICAgICBjb25zdCBidWYgPSBhd2FpdCBhdWRpb0N0eC5kZWNvZGVBdWRpb0RhdGEoYnl0ZXMuc2xpY2UoMCkpO1xuICAgICAgICBpZiAoZGlzcG9zZWQpIHJldHVybiBudWxsO1xuICAgICAgICByYXdCeXRlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgICBkZWNvZGVkLnNldChrZXlPclVybCwgYnVmKTtcbiAgICAgICAgcmV0dXJuIGJ1ZjtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICByYXdCeXRlcy5kZWxldGUoa2V5T3JVcmwpO1xuICAgICAgICByZXR1cm4gbnVsbDtcbiAgICAgIH0gZmluYWxseSB7XG4gICAgICAgIHBlbmRpbmdEZWNvZGVzLmRlbGV0ZShrZXlPclVybCk7XG4gICAgICB9XG4gICAgfSkoKTtcbiAgICBwZW5kaW5nRGVjb2Rlcy5zZXQoa2V5T3JVcmwsIHRhc2spO1xuICAgIHJldHVybiB0YXNrO1xuICB9XG5cbiAgZnVuY3Rpb24gc3RvcEJnbShmYWRlTXMgPSAwKTogdm9pZCB7XG4gICAgYmdtR2VuZXJhdGlvbisrO1xuICAgIHBlbmRpbmdCZ20gPSBudWxsO1xuICAgIGxvYWRpbmdCZ21LZXkgPSBudWxsO1xuICAgIGlmICghY3VycmVudEJnbSkgcmV0dXJuO1xuICAgIGNvbnN0IGFjdGl2ZSA9IGN1cnJlbnRCZ207XG4gICAgY3VycmVudEJnbSA9IG51bGw7XG4gICAgdHJ5IHtcbiAgICAgIGlmIChmYWRlTXMgPiAwICYmIGN0eCAmJiBhY3RpdmUuZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKSB7XG4gICAgICAgIGNvbnN0IHQgPSBjdHguY3VycmVudFRpbWU7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4uY2FuY2VsU2NoZWR1bGVkVmFsdWVzPy4odCk7XG4gICAgICAgIGFjdGl2ZS5nYWluLmdhaW4uc2V0VmFsdWVBdFRpbWU/LihhY3RpdmUuZ2Fpbi5nYWluLnZhbHVlLCB0KTtcbiAgICAgICAgYWN0aXZlLmdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSgwLCB0ICsgZmFkZU1zIC8gMTAwMCk7XG4gICAgICAgIGFjdGl2ZS5zb3VyY2Uuc3RvcCh0ICsgZmFkZU1zIC8gMTAwMCk7XG4gICAgICB9IGVsc2Uge1xuICAgICAgICBhY3RpdmUuc291cmNlLnN0b3AoKTtcbiAgICAgIH1cbiAgICB9IGNhdGNoIHtcbiAgICAgIC8vIFNvdXJjZSBtYXkgYWxyZWFkeSBoYXZlIGVuZGVkLlxuICAgIH1cbiAgfVxuXG4gIGZ1bmN0aW9uIHN0YXJ0QmdtTm93KGtleTogc3RyaW5nLCBvcHRzOiBCZ21QbGF5T3B0aW9ucywgZ2VuOiBudW1iZXIpOiB2b2lkIHtcbiAgICBsb2FkaW5nQmdtS2V5ID0ga2V5O1xuICAgIHZvaWQgcmVzb2x2ZUJ1ZmZlcihrZXkpLnRoZW4oKGJ1ZmZlcikgPT4ge1xuICAgICAgaWYgKGdlbiA9PT0gYmdtR2VuZXJhdGlvbiAmJiBsb2FkaW5nQmdtS2V5ID09PSBrZXkpIHtcbiAgICAgICAgbG9hZGluZ0JnbUtleSA9IG51bGw7XG4gICAgICB9XG4gICAgICBpZiAoZGlzcG9zZWQgfHwgZ2VuICE9PSBiZ21HZW5lcmF0aW9uIHx8ICFidWZmZXIgfHwgIWN0eCB8fCAhYmdtR2Fpbikge1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgICBpZiAoY3R4LnN0YXRlID09PSAnc3VzcGVuZGVkJykge1xuICAgICAgICBwZW5kaW5nQmdtID0ge2tleSwgb3B0c307XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cbiAgICAgIGNvbnN0IHNvdXJjZSA9IGN0eC5jcmVhdGVCdWZmZXJTb3VyY2UoKTtcbiAgICAgIGNvbnN0IGdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgY29uc3QgdGFyZ2V0Vm9sID0gY2xhbXAwMShvcHRzLnZvbHVtZSA/PyAxKTtcbiAgICAgIHNvdXJjZS5idWZmZXIgPSBidWZmZXI7XG4gICAgICBzb3VyY2UubG9vcCA9IG9wdHMubG9vcCA/PyB0cnVlO1xuICAgICAgc291cmNlLmNvbm5lY3QoZ2Fpbik7XG4gICAgICBnYWluLmNvbm5lY3QoYmdtR2Fpbik7XG4gICAgICBjb25zdCBmYWRlTXMgPSBNYXRoLm1heCgwLCBvcHRzLmZhZGVNcyA/PyAwKTtcbiAgICAgIGlmIChmYWRlTXMgPiAwICYmIGdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSkge1xuICAgICAgICBjb25zdCB0ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgICAgICBnYWluLmdhaW4uc2V0VmFsdWVBdFRpbWU/LigwLCB0KTtcbiAgICAgICAgZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKHRhcmdldFZvbCwgdCArIGZhZGVNcyAvIDEwMDApO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgZ2Fpbi5nYWluLnZhbHVlID0gdGFyZ2V0Vm9sO1xuICAgICAgfVxuICAgICAgc291cmNlLm9uZW5kZWQgPSAoKSA9PiB7XG4gICAgICAgIGlmIChjdXJyZW50QmdtPy5zb3VyY2UgPT09IHNvdXJjZSkge1xuICAgICAgICAgIGN1cnJlbnRCZ20gPSBudWxsO1xuICAgICAgICB9XG4gICAgICB9O1xuICAgICAgc291cmNlLnN0YXJ0KCk7XG4gICAgICBjdXJyZW50QmdtID0ge2tleSwgc291cmNlLCBnYWlufTtcbiAgICB9KTtcbiAgfVxuXG4gIGZ1bmN0aW9uIHBsYXlCZ20oa2V5T3JVcmw6IHN0cmluZywgb3B0czogQmdtUGxheU9wdGlvbnMgPSB7fSk6IHZvaWQge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIGlmIChjdXJyZW50QmdtPy5rZXkgPT09IGtleU9yVXJsIHx8IGxvYWRpbmdCZ21LZXkgPT09IGtleU9yVXJsKSByZXR1cm47XG4gICAgc3RvcEJnbShvcHRzLmZhZGVNcyA/PyAwKTtcbiAgICBjb25zdCBnZW4gPSArK2JnbUdlbmVyYXRpb247XG4gICAgY29uc3QgYXVkaW9DdHggPSBlbnN1cmVDb250ZXh0KCk7XG4gICAgaWYgKCFhdWRpb0N0eCB8fCBhdWRpb0N0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgIHBlbmRpbmdCZ20gPSB7a2V5OiBrZXlPclVybCwgb3B0c307XG4gICAgICByZXR1cm47XG4gICAgfVxuICAgIHN0YXJ0QmdtTm93KGtleU9yVXJsLCBvcHRzLCBnZW4pO1xuICB9XG5cbiAgYXN5bmMgZnVuY3Rpb24gdW5sb2NrKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmIChkaXNwb3NlZCkgcmV0dXJuO1xuICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgIGlmICghYXVkaW9DdHgpIHJldHVybjtcbiAgICBpZiAoYXVkaW9DdHguc3RhdGUgPT09ICdzdXNwZW5kZWQnKSB7XG4gICAgICB0cnkge1xuICAgICAgICBhd2FpdCBhdWRpb0N0eC5yZXN1bWUoKTtcbiAgICAgIH0gY2F0Y2gge1xuICAgICAgICByZXR1cm47XG4gICAgICB9XG4gICAgfVxuICAgIGlmIChhdWRpb0N0eC5zdGF0ZSA9PT0gJ3J1bm5pbmcnKSB7XG4gICAgICBhYm9ydC5hYm9ydCgpO1xuICAgICAgaWYgKHBlbmRpbmdCZ20gJiYgIWRpc3Bvc2VkKSB7XG4gICAgICAgIGNvbnN0IHtrZXksIG9wdHN9ID0gcGVuZGluZ0JnbTtcbiAgICAgICAgcGVuZGluZ0JnbSA9IG51bGw7XG4gICAgICAgIHN0YXJ0QmdtTm93KGtleSwgb3B0cywgYmdtR2VuZXJhdGlvbik7XG4gICAgICB9XG4gICAgfVxuICB9XG5cbiAgY29uc3QgYWJvcnQgPSBuZXcgQWJvcnRDb250cm9sbGVyKCk7XG4gIGNvbnN0IHdpbiA9IChnbG9iYWxUaGlzIGFzIHt3aW5kb3c/OiBXaW5kb3d9KS53aW5kb3c7XG4gIGlmICh3aW4/LmFkZEV2ZW50TGlzdGVuZXIpIHtcbiAgICBjb25zdCBvbkdlc3R1cmUgPSAoKSA9PiB7XG4gICAgICB2b2lkIHVubG9jaygpO1xuICAgIH07XG4gICAgd2luLmFkZEV2ZW50TGlzdGVuZXIoJ3BvaW50ZXJkb3duJywgb25HZXN0dXJlLCB7c2lnbmFsOiBhYm9ydC5zaWduYWx9KTtcbiAgICB3aW4uYWRkRXZlbnRMaXN0ZW5lcigna2V5ZG93bicsIG9uR2VzdHVyZSwge3NpZ25hbDogYWJvcnQuc2lnbmFsfSk7XG4gIH1cblxuICByZXR1cm4ge1xuICAgIGdldCBjb250ZXh0KCkge1xuICAgICAgcmV0dXJuIGN0eDtcbiAgICB9LFxuICAgIGdldCBiZ21HYWluKCkge1xuICAgICAgcmV0dXJuIGJnbUdhaW47XG4gICAgfSxcbiAgICBnZXQgc2Z4R2FpbigpIHtcbiAgICAgIHJldHVybiBzZnhHYWluO1xuICAgIH0sXG4gICAgdW5sb2NrLFxuICAgIGFzeW5jIGxvYWQodHJhY2tzKSB7XG4gICAgICBpZiAoZGlzcG9zZWQpIHJldHVybiB7bG9hZGVkOiBbXSwgZmFpbGVkOiBPYmplY3Qua2V5cyh0cmFja3MpfTtcbiAgICAgIGNvbnN0IGxvYWRlZDogc3RyaW5nW10gPSBbXTtcbiAgICAgIGNvbnN0IGZhaWxlZDogc3RyaW5nW10gPSBbXTtcbiAgICAgIGF3YWl0IFByb21pc2UuYWxsKFxuICAgICAgICBPYmplY3QuZW50cmllcyh0cmFja3MpLm1hcCgoW2tleSwgdXJsXSkgPT4ge1xuICAgICAgICAgIHJlZ2lzdGVyZWRLZXlzLmFkZChrZXkpO1xuICAgICAgICAgIGNvbnN0IHRhc2sgPSAoYXN5bmMgKCkgPT4ge1xuICAgICAgICAgICAgY29uc3QgYnl0ZXMgPSBhd2FpdCBmZXRjaEJ5dGVzKHVybCk7XG4gICAgICAgICAgICBpZiAoIWJ5dGVzIHx8IGRpc3Bvc2VkKSB7XG4gICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIGlmIChjdHgpIHtcbiAgICAgICAgICAgICAgdHJ5IHtcbiAgICAgICAgICAgICAgICBjb25zdCBidWYgPSBhd2FpdCBjdHguZGVjb2RlQXVkaW9EYXRhKGJ5dGVzLnNsaWNlKDApKTtcbiAgICAgICAgICAgICAgICBpZiAoZGlzcG9zZWQpIHtcbiAgICAgICAgICAgICAgICAgIGZhaWxlZC5wdXNoKGtleSk7XG4gICAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgICAgfVxuICAgICAgICAgICAgICAgIGRlY29kZWQuc2V0KGtleSwgYnVmKTtcbiAgICAgICAgICAgICAgICBsb2FkZWQucHVzaChrZXkpO1xuICAgICAgICAgICAgICAgIHJldHVybjtcbiAgICAgICAgICAgICAgfSBjYXRjaCB7XG4gICAgICAgICAgICAgICAgZmFpbGVkLnB1c2goa2V5KTtcbiAgICAgICAgICAgICAgICByZXR1cm47XG4gICAgICAgICAgICAgIH1cbiAgICAgICAgICAgIH1cbiAgICAgICAgICAgIHJhd0J5dGVzLnNldChrZXksIGJ5dGVzKTtcbiAgICAgICAgICAgIGxvYWRlZC5wdXNoKGtleSk7XG4gICAgICAgICAgfSkoKTtcbiAgICAgICAgICBjb25zdCB0cmFja2VkID0gdGFzay5maW5hbGx5KCgpID0+IHtcbiAgICAgICAgICAgIGlmIChwZW5kaW5nTG9hZHMuZ2V0KGtleSkgPT09IHRyYWNrZWQpIHtcbiAgICAgICAgICAgICAgcGVuZGluZ0xvYWRzLmRlbGV0ZShrZXkpO1xuICAgICAgICAgICAgfVxuICAgICAgICAgIH0pO1xuICAgICAgICAgIHBlbmRpbmdMb2Fkcy5zZXQoa2V5LCB0cmFja2VkKTtcbiAgICAgICAgICByZXR1cm4gdHJhY2tlZDtcbiAgICAgICAgfSksXG4gICAgICApO1xuICAgICAgcmV0dXJuIHtsb2FkZWQsIGZhaWxlZH07XG4gICAgfSxcbiAgICBwbGF5QmdtLFxuICAgIHN0b3BCZ20sXG4gICAgcGxheVNmeChrZXlPclVybCwgb3B0cyA9IHt9KSB7XG4gICAgICBpZiAoZGlzcG9zZWQgfHwgbXV0ZWQpIHJldHVybjtcbiAgICAgIGNvbnN0IGF1ZGlvQ3R4ID0gZW5zdXJlQ29udGV4dCgpO1xuICAgICAgaWYgKCFhdWRpb0N0eCB8fCBhdWRpb0N0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcgfHwgIXNmeEdhaW4pIHJldHVybjtcbiAgICAgIGNvbnN0IG1pbkdhcCA9IG9wdHMubWluR2FwTXMgPz8gZGVmYXVsdFNmeE1pbkdhcE1zO1xuICAgICAgY29uc3QgdCA9IG5vdygpO1xuICAgICAgY29uc3QgcHJldiA9IGxhc3RTZnhBdC5nZXQoa2V5T3JVcmwpO1xuICAgICAgaWYgKG1pbkdhcCA+IDAgJiYgcHJldiAhPT0gdW5kZWZpbmVkICYmIHQgLSBwcmV2IDwgbWluR2FwKSByZXR1cm47XG4gICAgICBsYXN0U2Z4QXQuc2V0KGtleU9yVXJsLCB0KTtcblxuICAgICAgdm9pZCByZXNvbHZlQnVmZmVyKGtleU9yVXJsKS50aGVuKChidWZmZXIpID0+IHtcbiAgICAgICAgaWYgKGRpc3Bvc2VkIHx8IG11dGVkIHx8ICFidWZmZXIgfHwgIWN0eCB8fCAhc2Z4R2FpbikgcmV0dXJuO1xuICAgICAgICBjb25zdCBzb3VyY2UgPSBjdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgICAgIGNvbnN0IGdhaW4gPSBjdHguY3JlYXRlR2FpbigpO1xuICAgICAgICBzb3VyY2UuYnVmZmVyID0gYnVmZmVyO1xuICAgICAgICBjb25zdCBiYXNlUmF0ZSA9IG9wdHMucmF0ZSA/PyAxO1xuICAgICAgICBjb25zdCBqaXR0ZXIgPSBvcHRzLmppdHRlciA/PyAwO1xuICAgICAgICBpZiAoc291cmNlLnBsYXliYWNrUmF0ZSkge1xuICAgICAgICAgIHNvdXJjZS5wbGF5YmFja1JhdGUudmFsdWUgPVxuICAgICAgICAgICAgaml0dGVyID4gMFxuICAgICAgICAgICAgICA/IE1hdGgubWF4KDAuMjUsIGJhc2VSYXRlICsgKE1hdGgucmFuZG9tKCkgKiAyIC0gMSkgKiBqaXR0ZXIpXG4gICAgICAgICAgICAgIDogYmFzZVJhdGU7XG4gICAgICAgIH1cbiAgICAgICAgZ2Fpbi5nYWluLnZhbHVlID0gY2xhbXAwMShvcHRzLnZvbHVtZSA/PyAxKTtcbiAgICAgICAgc291cmNlLmNvbm5lY3QoZ2Fpbik7XG4gICAgICAgIGdhaW4uY29ubmVjdChzZnhHYWluKTtcbiAgICAgICAgc291cmNlLnN0YXJ0KCk7XG4gICAgICB9KTtcbiAgICB9LFxuICAgIHNldE11dGVkKG5leHQpIHtcbiAgICAgIG11dGVFeHBsaWNpdGx5U2V0ID0gdHJ1ZTtcbiAgICAgIG11dGVkID0gQm9vbGVhbihuZXh0KTtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgICAgaWYgKG11dGVTdG9yYWdlS2V5KSB3cml0ZVNhdmVkTXV0ZShtdXRlU3RvcmFnZUtleSwgbXV0ZWQpO1xuICAgIH0sXG4gICAgdG9nZ2xlTXV0ZSgpIHtcbiAgICAgIG11dGVFeHBsaWNpdGx5U2V0ID0gdHJ1ZTtcbiAgICAgIG11dGVkID0gIW11dGVkO1xuICAgICAgc3luY0dhaW5zKCk7XG4gICAgICBpZiAobXV0ZVN0b3JhZ2VLZXkpIHdyaXRlU2F2ZWRNdXRlKG11dGVTdG9yYWdlS2V5LCBtdXRlZCk7XG4gICAgICByZXR1cm4gbXV0ZWQ7XG4gICAgfSxcbiAgICBpc011dGVkOiAoKSA9PiBtdXRlZCxcbiAgICBzZXRCZ21Wb2x1bWUodm9sdW1lKSB7XG4gICAgICBiZ21Wb2x1bWUgPSBjbGFtcDAxKHZvbHVtZSk7XG4gICAgICBzeW5jR2FpbnMoKTtcbiAgICB9LFxuICAgIHNldFNmeFZvbHVtZSh2b2x1bWUpIHtcbiAgICAgIHNmeFZvbHVtZSA9IGNsYW1wMDEodm9sdW1lKTtcbiAgICAgIHN5bmNHYWlucygpO1xuICAgIH0sXG4gICAgZGlzcG9zZSgpIHtcbiAgICAgIGRpc3Bvc2VkID0gdHJ1ZTtcbiAgICAgIHN0b3BCZ20oKTtcbiAgICAgIGFib3J0LmFib3J0KCk7XG4gICAgICBjb25zdCB0b0Nsb3NlID0gY3R4O1xuICAgICAgY3R4ID0gbnVsbDtcbiAgICAgIG1hc3RlckdhaW4gPSBudWxsO1xuICAgICAgYmdtR2FpbiA9IG51bGw7XG4gICAgICBzZnhHYWluID0gbnVsbDtcbiAgICAgIHZvaWQgdG9DbG9zZT8uY2xvc2U/LigpLmNhdGNoKCgpID0+IHt9KTtcbiAgICB9LFxuICB9O1xufVxuIiwgImltcG9ydCB7IGNyZWF0ZUF1ZGlvLCB0eXBlIEF1ZGlvTWFuYWdlciB9IGZyb20gJ0BwaWxsb3dmb3J0L3dlYi1raXQvYXVkaW8nO1xuXG5leHBvcnQgY2xhc3MgUm95YWxBdWRpbyB7XG4gIHByaXZhdGUgYXVkaW86IEF1ZGlvTWFuYWdlcjtcbiAgcHJpdmF0ZSBsb2FkZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBiZ21TdGFydGVkID0gZmFsc2U7XG4gIHByaXZhdGUgdW5sb2NrZWQgPSBmYWxzZTtcblxuICBjb25zdHJ1Y3RvcigpIHtcbiAgICB0aGlzLmF1ZGlvID0gY3JlYXRlQXVkaW8oe1xuICAgICAgYmdtVm9sdW1lOiAwLjM0LFxuICAgICAgc2Z4Vm9sdW1lOiAwLjUyLFxuICAgICAgbXV0ZVN0b3JhZ2VLZXk6ICdyb3lhbF9yYWphc3RoYW5pX211dGVkJyxcbiAgICAgIGRlZmF1bHRTZnhNaW5HYXBNczogNzAsXG4gICAgfSk7XG4gIH1cblxuICBhc3luYyBpbml0KCk6IFByb21pc2U8dm9pZD4ge1xuICAgIHRyeSB7XG4gICAgICBhd2FpdCB0aGlzLmF1ZGlvLmxvYWQoe1xuICAgICAgICByb3lhbF9iZ206ICdhc3NldHMvYXVkaW8vcm95YWxfYW1iaWVudC5tcDMnLFxuICAgICAgfSk7XG4gICAgICB0aGlzLmxvYWRlZCA9IHRydWU7XG4gICAgfSBjYXRjaCB7XG4gICAgICB0aGlzLmxvYWRlZCA9IGZhbHNlO1xuICAgIH1cbiAgfVxuXG4gIHVubG9ja0FuZFN0YXJ0QmdtKCk6IHZvaWQge1xuICAgIHRoaXMuYXVkaW8udW5sb2NrKCk7XG4gICAgdGhpcy51bmxvY2tlZCA9IHRydWU7XG4gICAgaWYgKHRoaXMubG9hZGVkICYmICF0aGlzLmJnbVN0YXJ0ZWQgJiYgIXRoaXMuYXVkaW8uaXNNdXRlZCgpKSB7XG4gICAgICB0aGlzLmJnbVN0YXJ0ZWQgPSB0cnVlO1xuICAgICAgdGhpcy5hdWRpby5wbGF5QmdtKCdyb3lhbF9iZ20nLCB7IGxvb3A6IHRydWUsIHZvbHVtZTogMC4zNCwgZmFkZU1zOiAxNDAwIH0pO1xuICAgIH1cbiAgfVxuXG4gIGlzTXV0ZWQoKTogYm9vbGVhbiB7XG4gICAgcmV0dXJuIHRoaXMuYXVkaW8uaXNNdXRlZCgpO1xuICB9XG5cbiAgdG9nZ2xlTXV0ZSgpOiBib29sZWFuIHtcbiAgICB0aGlzLmF1ZGlvLnVubG9jaygpO1xuICAgIHRoaXMudW5sb2NrZWQgPSB0cnVlO1xuICAgIGNvbnN0IG11dGVkID0gdGhpcy5hdWRpby50b2dnbGVNdXRlKCk7XG4gICAgaWYgKCFtdXRlZCAmJiB0aGlzLmxvYWRlZCAmJiAhdGhpcy5iZ21TdGFydGVkKSB7XG4gICAgICB0aGlzLmJnbVN0YXJ0ZWQgPSB0cnVlO1xuICAgICAgdGhpcy5hdWRpby5wbGF5QmdtKCdyb3lhbF9iZ20nLCB7IGxvb3A6IHRydWUsIHZvbHVtZTogMC4zNCwgZmFkZU1zOiA5MDAgfSk7XG4gICAgfVxuICAgIHJldHVybiBtdXRlZDtcbiAgfVxuXG4gIHByaXZhdGUgZ2V0QnVzKCk6IHsgY3R4OiBBdWRpb0NvbnRleHQ7IG91dDogR2Fpbk5vZGUgfSB8IG51bGwge1xuICAgIGlmICghdGhpcy51bmxvY2tlZCB8fCB0aGlzLmF1ZGlvLmlzTXV0ZWQoKSkgcmV0dXJuIG51bGw7XG4gICAgY29uc3QgY3R4ID0gdGhpcy5hdWRpby5jb250ZXh0O1xuICAgIGNvbnN0IG91dCA9IHRoaXMuYXVkaW8uc2Z4R2FpbjtcbiAgICBpZiAoIWN0eCB8fCAhb3V0IHx8IGN0eC5zdGF0ZSAhPT0gJ3J1bm5pbmcnKSByZXR1cm4gbnVsbDtcbiAgICByZXR1cm4geyBjdHgsIG91dCB9O1xuICB9XG5cbiAgLyoqIFNvZnQgc2FudG9vci9oYXJwIHVwd2FyZCBzaGltbWVyIGFzIHRoZSBib3R0b20gZmxvcmFsIHZpbmUgdW5mdXJscyAqL1xuICBwbGF5VmluZVVuZnVybCgpOiB2b2lkIHtcbiAgICBjb25zdCBidXMgPSB0aGlzLmdldEJ1cygpO1xuICAgIGlmICghYnVzKSByZXR1cm47XG4gICAgY29uc3QgeyBjdHgsIG91dCB9ID0gYnVzO1xuICAgIGNvbnN0IG5vdyA9IGN0eC5jdXJyZW50VGltZTtcbiAgICAvLyBHZW50bGUgRCBtYWpvciBwZW50YXRvbmljIHNoaW1tZXI6IEQ1LCBFNSwgRiM1LCBBNSwgQjUsIEQ2XG4gICAgY29uc3Qgbm90ZXMgPSBbNTg3LjMzLCA2NTkuMjUsIDczOS45OSwgODgwLjAsIDk4Ny43NywgMTE3NC42Nl07XG4gICAgbm90ZXMuZm9yRWFjaCgoZnJlcSwgaSkgPT4ge1xuICAgICAgY29uc3QgdCA9IG5vdyArIGkgKiAwLjE0O1xuICAgICAgY29uc3Qgb3NjID0gY3R4LmNyZWF0ZU9zY2lsbGF0b3IoKTtcbiAgICAgIGNvbnN0IGhhcm0gPSBjdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgICAgY29uc3QgZ2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBvc2MudHlwZSA9ICdzaW5lJztcbiAgICAgIGhhcm0udHlwZSA9ICd0cmlhbmdsZSc7XG4gICAgICBvc2MuZnJlcXVlbmN5LnNldFZhbHVlQXRUaW1lKGZyZXEsIHQpO1xuICAgICAgaGFybS5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoZnJlcSAqIDIsIHQpO1xuXG4gICAgICBjb25zdCBoR2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBoR2Fpbi5nYWluLnNldFZhbHVlQXRUaW1lKDAuMTYsIHQpO1xuXG4gICAgICBnYWluLmdhaW4uc2V0VmFsdWVBdFRpbWUoMC4wMDAxLCB0KTtcbiAgICAgIGdhaW4uZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSgwLjA1NSwgdCArIDAuMDI1KTtcbiAgICAgIGdhaW4uZ2Fpbi5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDAuMDAwMSwgdCArIDAuODUpO1xuXG4gICAgICBvc2MuY29ubmVjdChnYWluKTtcbiAgICAgIGhhcm0uY29ubmVjdChoR2Fpbik7XG4gICAgICBoR2Fpbi5jb25uZWN0KGdhaW4pO1xuICAgICAgZ2Fpbi5jb25uZWN0KG91dCk7XG4gICAgICBvc2Muc3RhcnQodCk7XG4gICAgICBoYXJtLnN0YXJ0KHQpO1xuICAgICAgb3NjLnN0b3AodCArIDAuOSk7XG4gICAgICBoYXJtLnN0b3AodCArIDAuOSk7XG4gICAgfSk7XG4gIH1cblxuICAvKiogV2FybSByZXNvbmFudCB0ZW1wbGUgYm93bCAmIGdvbGRlbiBzaGltbWVyIGFzIHRoZSBrYWxhc2ggcmlzZXMgYW5kIGxvdHVzIGJsb29tcyAqL1xuICBwbGF5TG90dXNCbG9vbSgpOiB2b2lkIHtcbiAgICBjb25zdCBidXMgPSB0aGlzLmdldEJ1cygpO1xuICAgIGlmICghYnVzKSByZXR1cm47XG4gICAgY29uc3QgeyBjdHgsIG91dCB9ID0gYnVzO1xuICAgIGNvbnN0IG5vdyA9IGN0eC5jdXJyZW50VGltZTtcbiAgICBjb25zdCBmcmVxcyA9IFsyOTMuNjYsIDQ0MC4wLCA1ODcuMzMsIDg4MC4wXTsgLy8gRDQsIEE0LCBENSwgQTUgd2FybSBmaWZ0aCBoYXJtb255XG4gICAgZnJlcXMuZm9yRWFjaCgoZiwgaWR4KSA9PiB7XG4gICAgICBjb25zdCBvc2MgPSBjdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgICAgY29uc3QgZ2FpbiA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBvc2MudHlwZSA9ICdzaW5lJztcbiAgICAgIG9zYy5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoZiwgbm93KTtcbiAgICAgIG9zYy5mcmVxdWVuY3kuZXhwb25lbnRpYWxSYW1wVG9WYWx1ZUF0VGltZShmICogMS4wMDMsIG5vdyArIDEuNCk7XG5cbiAgICAgIGNvbnN0IHBlYWsgPSBpZHggPT09IDAgPyAwLjA3IDogMC4wMzggLyAoaWR4ICogMC42NSk7XG4gICAgICBnYWluLmdhaW4uc2V0VmFsdWVBdFRpbWUoMC4wMDAxLCBub3cpO1xuICAgICAgZ2Fpbi5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKHBlYWssIG5vdyArIDAuMzIpO1xuICAgICAgZ2Fpbi5nYWluLmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoMC4wMDAxLCBub3cgKyAxLjg1KTtcblxuICAgICAgb3NjLmNvbm5lY3QoZ2Fpbik7XG4gICAgICBnYWluLmNvbm5lY3Qob3V0KTtcbiAgICAgIG9zYy5zdGFydChub3cpO1xuICAgICAgb3NjLnN0b3Aobm93ICsgMS45KTtcbiAgICB9KTtcbiAgfVxuXG4gIC8qKiBEZWxpY2F0ZSBtZXRhbGxpYyBhbmtsZSBiZWxsIChwYXlhbCAvIGdodW5ncm9vKSBtaWNyby1jaGltZSBvbiBlbGVwaGFudCBmb290ZmFsbHMgKi9cbiAgcGxheVBheWFsQ2hpbWUocGFuID0gMCk6IHZvaWQge1xuICAgIGNvbnN0IGJ1cyA9IHRoaXMuZ2V0QnVzKCk7XG4gICAgaWYgKCFidXMpIHJldHVybjtcbiAgICBjb25zdCB7IGN0eCwgb3V0IH0gPSBidXM7XG4gICAgY29uc3Qgbm93ID0gY3R4LmN1cnJlbnRUaW1lO1xuXG4gICAgY29uc3QgcGFubmVyID0gdHlwZW9mIGN0eC5jcmVhdGVTdGVyZW9QYW5uZXIgPT09ICdmdW5jdGlvbicgPyBjdHguY3JlYXRlU3RlcmVvUGFubmVyKCkgOiBudWxsO1xuICAgIGNvbnN0IGRlc3Q6IEF1ZGlvTm9kZSA9IHBhbm5lciA/PyBvdXQ7XG4gICAgaWYgKHBhbm5lcikge1xuICAgICAgcGFubmVyLnBhbi5zZXRWYWx1ZUF0VGltZShNYXRoLm1heCgtMC43LCBNYXRoLm1pbigwLjcsIHBhbikpLCBub3cpO1xuICAgICAgcGFubmVyLmNvbm5lY3Qob3V0KTtcbiAgICB9XG5cbiAgICAvLyAzIHRpbnkgbWV0YWxsaWMgYmVsbCBwYXJ0aWFscyBzbGlnaHRseSBzdGFnZ2VyZWQgbGlrZSBzaWx2ZXIgYW5rbGUgYmVsbHNcbiAgICBjb25zdCBwYXJ0aWFscyA9IFtcbiAgICAgIHsgZjogMzUyMCArIE1hdGgucmFuZG9tKCkgKiAxODAsIGQ6IDAuMCwgYTogMC4wMzIsIGR1cjogMC4yNCB9LFxuICAgICAgeyBmOiA1MjgwICsgTWF0aC5yYW5kb20oKSAqIDI0MCwgZDogMC4wMTgsIGE6IDAuMDIyLCBkdXI6IDAuMTkgfSxcbiAgICAgIHsgZjogNjg0MCArIE1hdGgucmFuZG9tKCkgKiAyNjAsIGQ6IDAuMDM0LCBhOiAwLjAxNCwgZHVyOiAwLjE2IH0sXG4gICAgXTtcbiAgICBmb3IgKGNvbnN0IHAgb2YgcGFydGlhbHMpIHtcbiAgICAgIGNvbnN0IHQgPSBub3cgKyBwLmQ7XG4gICAgICBjb25zdCBvc2MgPSBjdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgICAgY29uc3QgZyA9IGN0eC5jcmVhdGVHYWluKCk7XG4gICAgICBvc2MudHlwZSA9ICdzaW5lJztcbiAgICAgIG9zYy5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUocC5mLCB0KTtcbiAgICAgIGcuZ2Fpbi5zZXRWYWx1ZUF0VGltZSgwLjAwMDEsIHQpO1xuICAgICAgZy5nYWluLmxpbmVhclJhbXBUb1ZhbHVlQXRUaW1lKHAuYSwgdCArIDAuMDA4KTtcbiAgICAgIGcuZ2Fpbi5leHBvbmVudGlhbFJhbXBUb1ZhbHVlQXRUaW1lKDAuMDAwMSwgdCArIHAuZHVyKTtcbiAgICAgIG9zYy5jb25uZWN0KGcpO1xuICAgICAgZy5jb25uZWN0KGRlc3QpO1xuICAgICAgb3NjLnN0YXJ0KHQpO1xuICAgICAgb3NjLnN0b3AodCArIHAuZHVyICsgMC4wMik7XG4gICAgfVxuICB9XG5cbiAgLyoqIEdyYWNlZnVsIDMtbm90ZSByZWdhbCBmbG91cmlzaCB3aGVuIGVsZXBoYW50cyBjb21wbGV0ZSB0aGVpciB0cnVuayBzYWx1dGUgKi9cbiAgcGxheVNhbHV0ZUZsb3VyaXNoKCk6IHZvaWQge1xuICAgIGNvbnN0IGJ1cyA9IHRoaXMuZ2V0QnVzKCk7XG4gICAgaWYgKCFidXMpIHJldHVybjtcbiAgICBjb25zdCB7IGN0eCwgb3V0IH0gPSBidXM7XG4gICAgY29uc3Qgbm93ID0gY3R4LmN1cnJlbnRUaW1lO1xuICAgIGNvbnN0IG5vdGVzID0gWzg4MC4wLCA5ODcuNzcsIDExNzQuNjZdOyAvLyBBNSAtPiBCNSAtPiBENlxuICAgIG5vdGVzLmZvckVhY2goKGZyZXEsIGkpID0+IHtcbiAgICAgIGNvbnN0IHQgPSBub3cgKyBpICogMC4xNjtcbiAgICAgIGNvbnN0IG9zYyA9IGN0eC5jcmVhdGVPc2NpbGxhdG9yKCk7XG4gICAgICBjb25zdCBnID0gY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICAgIG9zYy50eXBlID0gJ3RyaWFuZ2xlJztcbiAgICAgIG9zYy5mcmVxdWVuY3kuc2V0VmFsdWVBdFRpbWUoZnJlcSwgdCk7XG4gICAgICBnLmdhaW4uc2V0VmFsdWVBdFRpbWUoMC4wMDAxLCB0KTtcbiAgICAgIGcuZ2Fpbi5saW5lYXJSYW1wVG9WYWx1ZUF0VGltZSgwLjA0NSwgdCArIDAuMDMpO1xuICAgICAgZy5nYWluLmV4cG9uZW50aWFsUmFtcFRvVmFsdWVBdFRpbWUoMC4wMDAxLCB0ICsgMC45NSk7XG4gICAgICBvc2MuY29ubmVjdChnKTtcbiAgICAgIGcuY29ubmVjdChvdXQpO1xuICAgICAgb3NjLnN0YXJ0KHQpO1xuICAgICAgb3NjLnN0b3AodCArIDEuMCk7XG4gICAgfSk7XG4gIH1cblxuICBkaXNwb3NlKCk6IHZvaWQge1xuICAgIHRoaXMuYXVkaW8uZGlzcG9zZSgpO1xuICB9XG59XG4iLCAiZXhwb3J0IGludGVyZmFjZSBQb2xsZW5TcGVjayB7XG4gIHg6IG51bWJlcjtcbiAgeTogbnVtYmVyO1xuICB2eDogbnVtYmVyO1xuICB2eTogbnVtYmVyO1xuICByYWRpdXM6IG51bWJlcjtcbiAgYWdlOiBudW1iZXI7XG4gIGxpZmU6IG51bWJlcjtcbiAgcGhhc2U6IG51bWJlcjtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBSb3NlUGV0YWwge1xuICB4OiBudW1iZXI7XG4gIHk6IG51bWJlcjtcbiAgdng6IG51bWJlcjtcbiAgdnk6IG51bWJlcjtcbiAgc2l6ZTogbnVtYmVyO1xuICByb3Q6IG51bWJlcjtcbiAgdlJvdDogbnVtYmVyO1xuICBzd2F5UGhhc2U6IG51bWJlcjtcbiAgc3dheUZyZXE6IG51bWJlcjtcbiAgc3dheUFtcDogbnVtYmVyO1xuICB0dW1ibGVQaGFzZTogbnVtYmVyO1xuICB0dW1ibGVTcGVlZDogbnVtYmVyO1xuICBhZ2U6IG51bWJlcjtcbiAgbGlmZTogbnVtYmVyO1xuICB0aW50OiBudW1iZXI7IC8vIDAuLjEgc2hhZGUgYmV0d2VlbiBzb2Z0IGJsdXNoIGFuZCB3YXJtIHJvc2Vcbn1cblxuZXhwb3J0IGludGVyZmFjZSBHb2xkTW90ZSB7XG4gIHg6IG51bWJlcjtcbiAgeTogbnVtYmVyO1xuICB2eDogbnVtYmVyO1xuICB2eTogbnVtYmVyO1xuICByYWRpdXM6IG51bWJlcjtcbiAgYWdlOiBudW1iZXI7XG4gIGxpZmU6IG51bWJlcjtcbiAgdHdpbmtsZVBoYXNlOiBudW1iZXI7XG4gIHR3aW5rbGVTcGVlZDogbnVtYmVyO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIFBvbGxlblJpcHBsZSB7XG4gIHg6IG51bWJlcjtcbiAgeTogbnVtYmVyO1xuICBhZ2U6IG51bWJlcjtcbiAgbGlmZTogbnVtYmVyO1xuICBtYXhSYWRpdXM6IG51bWJlcjtcbn1cblxuZXhwb3J0IGNsYXNzIFNhY3JlZFBhcnRpY2xlcyB7XG4gIHBvbGxlbjogUG9sbGVuU3BlY2tbXSA9IFtdO1xuICByaXBwbGVzOiBQb2xsZW5SaXBwbGVbXSA9IFtdO1xuICBwZXRhbHM6IFJvc2VQZXRhbFtdID0gW107XG4gIG1vdGVzOiBHb2xkTW90ZVtdID0gW107XG5cbiAgcHJpdmF0ZSBwZXRhbFRpbWVyID0gMDtcbiAgcHJpdmF0ZSBtb3RlVGltZXIgPSAwO1xuICBwcml2YXRlIHJuZ1N0YXRlID0gMTMzNzkxO1xuXG4gIC8qKiBEZXRlcm1pbmlzdGljIFBSTkcgZm9yIHJlcHJvZHVjaWJsZSBzaW11bGF0aW9uICYgc21vb3RoIG9yZ2FuaWMgdmFyaWV0eSAqL1xuICBwcml2YXRlIHJhbmQoKTogbnVtYmVyIHtcbiAgICB0aGlzLnJuZ1N0YXRlID0gKHRoaXMucm5nU3RhdGUgKiAxNjY0NTI1ICsgMTAxMzkwNDIyMykgPj4+IDA7XG4gICAgcmV0dXJuIHRoaXMucm5nU3RhdGUgLyAweDEwMDAwMDAwMDtcbiAgfVxuXG4gIHJlc2V0KCk6IHZvaWQge1xuICAgIHRoaXMucG9sbGVuLmxlbmd0aCA9IDA7XG4gICAgdGhpcy5yaXBwbGVzLmxlbmd0aCA9IDA7XG4gICAgdGhpcy5wZXRhbHMubGVuZ3RoID0gMDtcbiAgICB0aGlzLm1vdGVzLmxlbmd0aCA9IDA7XG4gICAgdGhpcy5wZXRhbFRpbWVyID0gMDtcbiAgICB0aGlzLm1vdGVUaW1lciA9IDA7XG4gICAgdGhpcy5ybmdTdGF0ZSA9IDEzMzc5MTtcbiAgfVxuXG4gIC8qKiBHcm91bmQgaW1wYWN0IG1pY3JvLXBoeXNpY3M6IGZhaW50IGdvbGRlbiBwb2xsZW4gc3BlY2tzICYgc29mdCBnb2xkZW4gcmlwcGxlIG5lYXIgcGF5YWwgYW5rbGV0cyAqL1xuICBzcGF3blBheWFsUG9sbGVuKHg6IG51bWJlciwgeTogbnVtYmVyLCBjb3VudCA9IDExKTogdm9pZCB7XG4gICAgdGhpcy5yaXBwbGVzLnB1c2goe1xuICAgICAgeCxcbiAgICAgIHk6IHkgKyA0LFxuICAgICAgYWdlOiAwLFxuICAgICAgbGlmZTogMC43MixcbiAgICAgIG1heFJhZGl1czogMTcgKyB0aGlzLnJhbmQoKSAqIDUsXG4gICAgfSk7XG5cbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IGFuZ2xlID0gLU1hdGguUEkgKiAoMC4wNiArIDAuODggKiB0aGlzLnJhbmQoKSk7XG4gICAgICBjb25zdCBzcGVlZCA9IDggKyB0aGlzLnJhbmQoKSAqIDE3O1xuICAgICAgdGhpcy5wb2xsZW4ucHVzaCh7XG4gICAgICAgIHg6IHggKyAodGhpcy5yYW5kKCkgLSAwLjUpICogMTYsXG4gICAgICAgIHk6IHkgKyAodGhpcy5yYW5kKCkgLSAwLjUpICogNSxcbiAgICAgICAgdng6IE1hdGguY29zKGFuZ2xlKSAqIHNwZWVkLFxuICAgICAgICB2eTogTWF0aC5zaW4oYW5nbGUpICogc3BlZWQgKiAwLjUyIC0gMyxcbiAgICAgICAgcmFkaXVzOiAwLjk1ICsgdGhpcy5yYW5kKCkgKiAxLjM1LFxuICAgICAgICBhZ2U6IDAsXG4gICAgICAgIGxpZmU6IDAuODggKyB0aGlzLnJhbmQoKSAqIDAuNTUsXG4gICAgICAgIHBoYXNlOiB0aGlzLnJhbmQoKSAqIE1hdGguUEkgKiAyLFxuICAgICAgfSk7XG4gICAgfVxuICB9XG5cbiAgLyoqIFNwYXduIGEgZHJpZnRpbmcgcGluayByb3NlIHBldGFsIGZyb20gYWJvdmUgYSByYWlzZWQgdHJ1bmsgKG9yIHVzZXIgdGFwIGJsZXNzaW5nKSAqL1xuICBzcGF3blJvc2VQZXRhbChvcmlnaW5YOiBudW1iZXIsIG9yaWdpblk6IG51bWJlciwgZGlyQmlhczogbnVtYmVyKTogdm9pZCB7XG4gICAgaWYgKHRoaXMucGV0YWxzLmxlbmd0aCA+IDQ4KSByZXR1cm47XG4gICAgdGhpcy5wZXRhbHMucHVzaCh7XG4gICAgICB4OiBvcmlnaW5YICsgKHRoaXMucmFuZCgpIC0gMC41KSAqIDE4LFxuICAgICAgeTogb3JpZ2luWSArICh0aGlzLnJhbmQoKSAtIDAuNSkgKiAxMCxcbiAgICAgIHZ4OiBkaXJCaWFzICogKDcgKyB0aGlzLnJhbmQoKSAqIDExKSArICh0aGlzLnJhbmQoKSAtIDAuNSkgKiA2LFxuICAgICAgdnk6IDE0ICsgdGhpcy5yYW5kKCkgKiAxMCxcbiAgICAgIHNpemU6IDIuOCArIHRoaXMucmFuZCgpICogMi40LFxuICAgICAgcm90OiB0aGlzLnJhbmQoKSAqIE1hdGguUEkgKiAyLFxuICAgICAgdlJvdDogKHRoaXMucmFuZCgpIC0gMC41KSAqIDEuNSxcbiAgICAgIHN3YXlQaGFzZTogdGhpcy5yYW5kKCkgKiBNYXRoLlBJICogMixcbiAgICAgIHN3YXlGcmVxOiAxLjMgKyB0aGlzLnJhbmQoKSAqIDAuOSxcbiAgICAgIHN3YXlBbXA6IDEwICsgdGhpcy5yYW5kKCkgKiAxMixcbiAgICAgIHR1bWJsZVBoYXNlOiB0aGlzLnJhbmQoKSAqIE1hdGguUEkgKiAyLFxuICAgICAgdHVtYmxlU3BlZWQ6IDEuOCArIHRoaXMucmFuZCgpICogMS40LFxuICAgICAgYWdlOiAwLFxuICAgICAgbGlmZTogNS4yICsgdGhpcy5yYW5kKCkgKiAyLjQsXG4gICAgICB0aW50OiB0aGlzLnJhbmQoKSxcbiAgICB9KTtcbiAgfVxuXG4gIC8qKiBTcGF3biBhIHRpbnkgc2hpbW1lcmluZyBnb2xkIGR1c3QgbW90ZSByaXNpbmcgc2xvd2x5IGFyb3VuZCB0aGUgbG90dXMgJiBrYWxhc2ggKi9cbiAgc3Bhd25Hb2xkTW90ZShjZW50ZXJYOiBudW1iZXIsIGJhc2VZOiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAodGhpcy5tb3Rlcy5sZW5ndGggPiA1NikgcmV0dXJuO1xuICAgIHRoaXMubW90ZXMucHVzaCh7XG4gICAgICB4OiBjZW50ZXJYICsgKHRoaXMucmFuZCgpIC0gMC41KSAqIDExMCxcbiAgICAgIHk6IGJhc2VZIC0gdGhpcy5yYW5kKCkgKiA5NSxcbiAgICAgIHZ4OiAodGhpcy5yYW5kKCkgLSAwLjUpICogNC41LFxuICAgICAgdnk6IC0oNS41ICsgdGhpcy5yYW5kKCkgKiA3LjUpLFxuICAgICAgcmFkaXVzOiAwLjcgKyB0aGlzLnJhbmQoKSAqIDEuMjUsXG4gICAgICBhZ2U6IDAsXG4gICAgICBsaWZlOiAzLjQgKyB0aGlzLnJhbmQoKSAqIDIuNCxcbiAgICAgIHR3aW5rbGVQaGFzZTogdGhpcy5yYW5kKCkgKiBNYXRoLlBJICogMixcbiAgICAgIHR3aW5rbGVTcGVlZDogMi40ICsgdGhpcy5yYW5kKCkgKiAyLjIsXG4gICAgfSk7XG4gIH1cblxuICAvKiogR2VudGxlIGludGVyYWN0aXZlIGJsZXNzaW5nIGJ1cnN0IHdoZW4gdGhlIHVzZXIgY2xpY2tzL3RhcHMgdGhlIGlsbHVzdHJhdGlvbiAqL1xuICBzcGF3bkJsZXNzaW5nQnVyc3QoeDogbnVtYmVyLCB5OiBudW1iZXIpOiB2b2lkIHtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IDQ7IGkrKykge1xuICAgICAgdGhpcy5zcGF3blJvc2VQZXRhbCh4LCB5LCBpICUgMiA9PT0gMCA/IDAuNSA6IC0wLjUpO1xuICAgIH1cbiAgICB0aGlzLnNwYXduUGF5YWxQb2xsZW4oeCwgeSwgMTApO1xuICB9XG5cbiAgdXBkYXRlKFxuICAgIGR0OiBudW1iZXIsXG4gICAgZWxhcHNlZDogbnVtYmVyLFxuICAgIGxlZnRUcnVua1RpcDogeyB4OiBudW1iZXI7IHk6IG51bWJlciB9LFxuICAgIHJpZ2h0VHJ1bmtUaXA6IHsgeDogbnVtYmVyOyB5OiBudW1iZXIgfSxcbiAgICBjZW50ZXJYOiBudW1iZXIsXG4gICAga2FsYXNoQmFzZVk6IG51bWJlcixcbiAgKTogdm9pZCB7XG4gICAgLy8gUGhhc2UgMSsgZ29sZCBtb3RlcyBnZW50bHkgYmVnaW4gcmlzaW5nIG9uY2UgbG90dXMgc3RhcnRzIGJsb29taW5nICh0ID49IDAuNzBzKVxuICAgIGlmIChlbGFwc2VkID49IDAuNzApIHtcbiAgICAgIGNvbnN0IHJhdGUgPSBlbGFwc2VkID49IDMuMiA/IDAuMTYgOiAwLjI0O1xuICAgICAgdGhpcy5tb3RlVGltZXIgKz0gZHQ7XG4gICAgICB3aGlsZSAodGhpcy5tb3RlVGltZXIgPj0gcmF0ZSkge1xuICAgICAgICB0aGlzLm1vdGVUaW1lciAtPSByYXRlO1xuICAgICAgICB0aGlzLnNwYXduR29sZE1vdGUoY2VudGVyWCwga2FsYXNoQmFzZVkgLSAxMik7XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gUGhhc2UgMyByb3NlIHBldGFscyBnZW50bHkgZHJpZnQgb3V0IGZyb20gYWJvdmUgYm90aCByYWlzZWQgdHJ1bmtzICh0ID49IDMuMDVzKVxuICAgIGlmIChlbGFwc2VkID49IDMuMDUpIHtcbiAgICAgIHRoaXMucGV0YWxUaW1lciArPSBkdDtcbiAgICAgIGNvbnN0IGludGVydmFsID0gMC40MDtcbiAgICAgIHdoaWxlICh0aGlzLnBldGFsVGltZXIgPj0gaW50ZXJ2YWwpIHtcbiAgICAgICAgdGhpcy5wZXRhbFRpbWVyIC09IGludGVydmFsO1xuICAgICAgICBjb25zdCBmcm9tTGVmdCA9IHRoaXMucmFuZCgpIDwgMC41O1xuICAgICAgICBpZiAoZnJvbUxlZnQpIHtcbiAgICAgICAgICB0aGlzLnNwYXduUm9zZVBldGFsKGxlZnRUcnVua1RpcC54ICsgNCwgbGVmdFRydW5rVGlwLnkgLSA2LCAxKTtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICB0aGlzLnNwYXduUm9zZVBldGFsKHJpZ2h0VHJ1bmtUaXAueCAtIDQsIHJpZ2h0VHJ1bmtUaXAueSAtIDYsIC0xKTtcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFVwZGF0ZSBwYXlhbCBnb2xkZW4gcmlwcGxlIHJpbmdzXG4gICAgZm9yIChsZXQgaSA9IHRoaXMucmlwcGxlcy5sZW5ndGggLSAxOyBpID49IDA7IGktLSkge1xuICAgICAgY29uc3QgciA9IHRoaXMucmlwcGxlc1tpXTtcbiAgICAgIHIuYWdlICs9IGR0O1xuICAgICAgaWYgKHIuYWdlID49IHIubGlmZSkge1xuICAgICAgICB0aGlzLnJpcHBsZXMuc3BsaWNlKGksIDEpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFVwZGF0ZSBwb2xsZW4gc3BlY2tzXG4gICAgZm9yIChsZXQgaSA9IHRoaXMucG9sbGVuLmxlbmd0aCAtIDE7IGkgPj0gMDsgaS0tKSB7XG4gICAgICBjb25zdCBwID0gdGhpcy5wb2xsZW5baV07XG4gICAgICBwLmFnZSArPSBkdDtcbiAgICAgIGlmIChwLmFnZSA+PSBwLmxpZmUpIHtcbiAgICAgICAgdGhpcy5wb2xsZW4uc3BsaWNlKGksIDEpO1xuICAgICAgICBjb250aW51ZTtcbiAgICAgIH1cbiAgICAgIHAudnggKj0gTWF0aC5wb3coMC4yNCwgZHQpO1xuICAgICAgcC52eSArPSAxMSAqIGR0OyAvLyBzb2Z0IG1pY3JvLWdyYXZpdHkgc2V0dGxlXG4gICAgICBwLnZ5ICo9IE1hdGgucG93KDAuMzYsIGR0KTtcbiAgICAgIHAueCArPSBwLnZ4ICogZHQ7XG4gICAgICBwLnkgKz0gcC52eSAqIGR0O1xuICAgIH1cblxuICAgIC8vIFVwZGF0ZSBkcmlmdGluZyByb3NlIHBldGFsc1xuICAgIGZvciAobGV0IGkgPSB0aGlzLnBldGFscy5sZW5ndGggLSAxOyBpID49IDA7IGktLSkge1xuICAgICAgY29uc3QgcCA9IHRoaXMucGV0YWxzW2ldO1xuICAgICAgcC5hZ2UgKz0gZHQ7XG4gICAgICBpZiAocC5hZ2UgPj0gcC5saWZlIHx8IHAueSA+IDI0Nikge1xuICAgICAgICB0aGlzLnBldGFscy5zcGxpY2UoaSwgMSk7XG4gICAgICAgIGNvbnRpbnVlO1xuICAgICAgfVxuICAgICAgcC52eCAqPSBNYXRoLnBvdygwLjU1LCBkdCk7XG4gICAgICBjb25zdCBzd2F5VnggPSBNYXRoLmNvcyhwLmFnZSAqIHAuc3dheUZyZXEgKyBwLnN3YXlQaGFzZSkgKiBwLnN3YXlBbXA7XG4gICAgICBwLnggKz0gKHAudnggKyBzd2F5VngpICogZHQ7XG4gICAgICBwLnkgKz0gcC52eSAqIGR0O1xuICAgICAgcC5yb3QgKz0gcC52Um90ICogZHQ7XG4gICAgfVxuXG4gICAgLy8gVXBkYXRlIHNoaW1tZXJpbmcgZ29sZCBkdXN0IG1vdGVzXG4gICAgZm9yIChsZXQgaSA9IHRoaXMubW90ZXMubGVuZ3RoIC0gMTsgaSA+PSAwOyBpLS0pIHtcbiAgICAgIGNvbnN0IG0gPSB0aGlzLm1vdGVzW2ldO1xuICAgICAgbS5hZ2UgKz0gZHQ7XG4gICAgICBpZiAobS5hZ2UgPj0gbS5saWZlKSB7XG4gICAgICAgIHRoaXMubW90ZXMuc3BsaWNlKGksIDEpO1xuICAgICAgICBjb250aW51ZTtcbiAgICAgIH1cbiAgICAgIG0ueCArPSAobS52eCArIE1hdGguc2luKG0uYWdlICogMS40ICsgbS50d2lua2xlUGhhc2UpICogMy41KSAqIGR0O1xuICAgICAgbS55ICs9IG0udnkgKiBkdDtcbiAgICB9XG4gIH1cblxuICByZW5kZXJHb2xkTW90ZXMoY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQpOiB2b2lkIHtcbiAgICBjdHguc2F2ZSgpO1xuICAgIGZvciAoY29uc3QgbSBvZiB0aGlzLm1vdGVzKSB7XG4gICAgICBjb25zdCB0ID0gbS5hZ2UgLyBtLmxpZmU7XG4gICAgICBjb25zdCBlbnYgPSBNYXRoLnNpbih0ICogTWF0aC5QSSk7XG4gICAgICBjb25zdCB0d2lua2xlID0gMC41NSArIDAuNDUgKiBNYXRoLnNpbihtLmFnZSAqIG0udHdpbmtsZVNwZWVkICsgbS50d2lua2xlUGhhc2UpO1xuICAgICAgY29uc3QgYWxwaGEgPSBlbnYgKiB0d2lua2xlICogMC43ODtcbiAgICAgIGlmIChhbHBoYSA8PSAwLjAxKSBjb250aW51ZTtcblxuICAgICAgY29uc3QgZ3JhZCA9IGN0eC5jcmVhdGVSYWRpYWxHcmFkaWVudChtLngsIG0ueSwgMCwgbS54LCBtLnksIG0ucmFkaXVzICogMy4yKTtcbiAgICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAsIGByZ2JhKDI1NSwgMjQwLCAxODUsICR7YWxwaGEudG9GaXhlZCgzKX0pYCk7XG4gICAgICBncmFkLmFkZENvbG9yU3RvcCgwLjQ1LCBgcmdiYSgyMTgsIDE3MCwgNzQsICR7KGFscGhhICogMC42NSkudG9GaXhlZCgzKX0pYCk7XG4gICAgICBncmFkLmFkZENvbG9yU3RvcCgxLCAncmdiYSgyMTgsIDE3MCwgNzQsIDApJyk7XG4gICAgICBjdHguZmlsbFN0eWxlID0gZ3JhZDtcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5hcmMobS54LCBtLnksIG0ucmFkaXVzICogMy4yLCAwLCBNYXRoLlBJICogMik7XG4gICAgICBjdHguZmlsbCgpO1xuICAgIH1cbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG5cbiAgcmVuZGVyUG9sbGVuKGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJEKTogdm9pZCB7XG4gICAgY3R4LnNhdmUoKTtcblxuICAgIC8vIFNvZnQgZXhwYW5kaW5nIGdvbGRlbiBhbmtsZS1iZWxsIHJpcHBsZXMgYWxvbmcgdGhlIGZsb3JhbCB2aW5lXG4gICAgZm9yIChjb25zdCByIG9mIHRoaXMucmlwcGxlcykge1xuICAgICAgY29uc3QgdSA9IHIuYWdlIC8gci5saWZlO1xuICAgICAgY29uc3QgZWFzZSA9IDEgLSBNYXRoLnBvdygxIC0gdSwgMi40KTtcbiAgICAgIGNvbnN0IHJhZGl1cyA9IDMgKyBlYXNlICogci5tYXhSYWRpdXM7XG4gICAgICBjb25zdCBhbHBoYSA9IE1hdGguc2luKHUgKiBNYXRoLlBJKSAqIDAuNDI7XG4gICAgICBpZiAoYWxwaGEgPD0gMC4wMSkgY29udGludWU7XG5cbiAgICAgIGN0eC5zYXZlKCk7XG4gICAgICBjdHgudHJhbnNsYXRlKHIueCwgci55KTtcbiAgICAgIGN0eC5zY2FsZSgxLCAwLjM0KTsgLy8gUGVyc3BlY3RpdmUgZ3JvdW5kLXBsYW5lIGVsbGlwc2UgYmVuZWF0aCB0aGUgcGF5YWxcbiAgICAgIGN0eC5zdHJva2VTdHlsZSA9IGByZ2JhKDIyNCwgMTc2LCA3NCwgJHthbHBoYS50b0ZpeGVkKDMpfSlgO1xuICAgICAgY3R4LmxpbmVXaWR0aCA9IDEuNCAqICgxIC0gdSAqIDAuNDUpO1xuICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgY3R4LmFyYygwLCAwLCByYWRpdXMsIDAsIE1hdGguUEkgKiAyKTtcbiAgICAgIGN0eC5zdHJva2UoKTtcblxuICAgICAgY3R4LnN0cm9rZVN0eWxlID0gYHJnYmEoMjU1LCAyNDIsIDE5NCwgJHsoYWxwaGEgKiAwLjY1KS50b0ZpeGVkKDMpfSlgO1xuICAgICAgY3R4LmxpbmVXaWR0aCA9IDAuNztcbiAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgIGN0eC5hcmMoMCwgMCwgcmFkaXVzICogMC43MiwgMCwgTWF0aC5QSSAqIDIpO1xuICAgICAgY3R4LnN0cm9rZSgpO1xuICAgICAgY3R4LnJlc3RvcmUoKTtcbiAgICB9XG5cbiAgICAvLyBTaGltbWVyaW5nIGdvbGRlbiBwb2xsZW4gc3BlY2tzXG4gICAgZm9yIChjb25zdCBwIG9mIHRoaXMucG9sbGVuKSB7XG4gICAgICBjb25zdCB0ID0gcC5hZ2UgLyBwLmxpZmU7XG4gICAgICBjb25zdCBhbHBoYSA9IE1hdGguc2luKHQgKiBNYXRoLlBJKSAqIDAuODg7XG4gICAgICBpZiAoYWxwaGEgPD0gMC4wMSkgY29udGludWU7XG4gICAgICBjb25zdCBzaGltbWVyID0gMC43ICsgMC4zICogTWF0aC5zaW4ocC5hZ2UgKiAxMSArIHAucGhhc2UpO1xuXG4gICAgICBjb25zdCBoYWxvID0gY3R4LmNyZWF0ZVJhZGlhbEdyYWRpZW50KHAueCwgcC55LCAwLCBwLngsIHAueSwgcC5yYWRpdXMgKiAyLjQpO1xuICAgICAgaGFsby5hZGRDb2xvclN0b3AoMCwgYHJnYmEoMjU1LCAyNDQsIDE5OCwgJHsoYWxwaGEgKiBzaGltbWVyICogMC45KS50b0ZpeGVkKDMpfSlgKTtcbiAgICAgIGhhbG8uYWRkQ29sb3JTdG9wKDAuNSwgYHJnYmEoMjI0LCAxNzUsIDcwLCAkeyhhbHBoYSAqIHNoaW1tZXIgKiAwLjY4KS50b0ZpeGVkKDMpfSlgKTtcbiAgICAgIGhhbG8uYWRkQ29sb3JTdG9wKDEsICdyZ2JhKDIyNCwgMTc1LCA3MCwgMCknKTtcbiAgICAgIGN0eC5maWxsU3R5bGUgPSBoYWxvO1xuICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgY3R4LmFyYyhwLngsIHAueSwgcC5yYWRpdXMgKiAyLjQsIDAsIE1hdGguUEkgKiAyKTtcbiAgICAgIGN0eC5maWxsKCk7XG4gICAgfVxuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH1cblxuICByZW5kZXJSb3NlUGV0YWxzKGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJEKTogdm9pZCB7XG4gICAgY3R4LnNhdmUoKTtcbiAgICBmb3IgKGNvbnN0IHAgb2YgdGhpcy5wZXRhbHMpIHtcbiAgICAgIGNvbnN0IHQgPSBwLmFnZSAvIHAubGlmZTtcbiAgICAgIGNvbnN0IGZhZGVJbiA9IE1hdGgubWluKDEsIHAuYWdlIC8gMC40NSk7XG4gICAgICBjb25zdCBmYWRlT3V0ID0gcC55ID4gMjA1ID8gTWF0aC5tYXgoMCwgKDI0NCAtIHAueSkgLyAzOSkgOiBNYXRoLm1heCgwLCAoMSAtIHQpIC8gMC4yNSk7XG4gICAgICBjb25zdCBhbHBoYSA9IGZhZGVJbiAqIE1hdGgubWluKDEsIGZhZGVPdXQpICogMC44ODtcbiAgICAgIGlmIChhbHBoYSA8PSAwLjAxKSBjb250aW51ZTtcblxuICAgICAgY29uc3QgdHVtYmxlWSA9IDAuMzggKyAwLjYyICogTWF0aC5hYnMoTWF0aC5jb3MocC5hZ2UgKiBwLnR1bWJsZVNwZWVkICsgcC50dW1ibGVQaGFzZSkpO1xuXG4gICAgICBjdHguc2F2ZSgpO1xuICAgICAgY3R4LnRyYW5zbGF0ZShwLngsIHAueSk7XG4gICAgICBjdHgucm90YXRlKHAucm90KTtcbiAgICAgIGN0eC5zY2FsZSgxLCB0dW1ibGVZKTtcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IGFscGhhO1xuXG4gICAgICAvLyBXYXRlcmNvbG9yIHJvc2UtcGluayBwZXRhbCBtYXRjaGluZyB0aGUgbG90dXMgJiBmbG9yYWwgdmluZSBwYWxldHRlXG4gICAgICBjb25zdCByMSA9IE1hdGgucm91bmQoMjEyICsgcC50aW50ICogMjQpO1xuICAgICAgY29uc3QgZzEgPSBNYXRoLnJvdW5kKDExOCArIHAudGludCAqIDMyKTtcbiAgICAgIGNvbnN0IGIxID0gTWF0aC5yb3VuZCgxMjIgKyBwLnRpbnQgKiAzMCk7XG4gICAgICBjb25zdCBncmFkID0gY3R4LmNyZWF0ZVJhZGlhbEdyYWRpZW50KC1wLnNpemUgKiAwLjI1LCAtcC5zaXplICogMC4xLCAwLCAwLCAwLCBwLnNpemUgKiAxLjQpO1xuICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMCwgYHJnYigke01hdGgubWluKDI1NSwgcjEgKyAyNil9LCAke01hdGgubWluKDI1NSwgZzEgKyA0Mil9LCAke01hdGgubWluKDI1NSwgYjEgKyA0MCl9KWApO1xuICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMC43NSwgYHJnYigke3IxfSwgJHtnMX0sICR7YjF9KWApO1xuICAgICAgZ3JhZC5hZGRDb2xvclN0b3AoMSwgYHJnYmEoJHtyMSAtIDI0fSwgJHtnMSAtIDIyfSwgJHtiMSAtIDE4fSwgMC44NSlgKTtcblxuICAgICAgY3R4LmZpbGxTdHlsZSA9IGdyYWQ7XG4gICAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgICBjdHgubW92ZVRvKC1wLnNpemUgKiAxLjEsIDApO1xuICAgICAgY3R4LmJlemllckN1cnZlVG8oLXAuc2l6ZSAqIDAuNCwgLXAuc2l6ZSAqIDAuOTUsIHAuc2l6ZSAqIDAuNywgLXAuc2l6ZSAqIDAuODUsIHAuc2l6ZSAqIDEuMTUsIDApO1xuICAgICAgY3R4LmJlemllckN1cnZlVG8ocC5zaXplICogMC42NSwgcC5zaXplICogMC44NSwgLXAuc2l6ZSAqIDAuNCwgcC5zaXplICogMC44NSwgLXAuc2l6ZSAqIDEuMSwgMCk7XG4gICAgICBjdHguY2xvc2VQYXRoKCk7XG4gICAgICBjdHguZmlsbCgpO1xuXG4gICAgICBjdHgucmVzdG9yZSgpO1xuICAgIH1cbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG59XG4iLCAiaW1wb3J0IHsgUm95YWxBdWRpbyB9IGZyb20gJy4vYXVkaW8nO1xuaW1wb3J0IHsgU2FjcmVkUGFydGljbGVzIH0gZnJvbSAnLi9wYXJ0aWNsZXMnO1xuaW1wb3J0IHR5cGUgeyBBbmltYXRpb25QaGFzZSwgRWxlcGhhbnRNYW5pZmVzdCwgTGF5ZXJSZWN0LCBQaXZvdGVkTGF5ZXIsIFNjZW5lTWFuaWZlc3QgfSBmcm9tICcuL3R5cGVzJztcblxuZnVuY3Rpb24gY2xhbXAwMSh2OiBudW1iZXIpOiBudW1iZXIge1xuICByZXR1cm4gdiA8IDAgPyAwIDogdiA+IDEgPyAxIDogdjtcbn1cblxuZnVuY3Rpb24gZWFzZUluT3V0Q3ViaWModDogbnVtYmVyKTogbnVtYmVyIHtcbiAgY29uc3QgeCA9IGNsYW1wMDEodCk7XG4gIHJldHVybiB4IDwgMC41ID8gNCAqIHggKiB4ICogeCA6IDEgLSBNYXRoLnBvdygtMiAqIHggKyAyLCAzKSAvIDI7XG59XG5cbmZ1bmN0aW9uIGVhc2VJbk91dFNpbmUodDogbnVtYmVyKTogbnVtYmVyIHtcbiAgY29uc3QgeCA9IGNsYW1wMDEodCk7XG4gIHJldHVybiAtKE1hdGguY29zKE1hdGguUEkgKiB4KSAtIDEpIC8gMjtcbn1cblxuZnVuY3Rpb24gZWFzZU91dEN1YmljKHQ6IG51bWJlcik6IG51bWJlciB7XG4gIGNvbnN0IHggPSBjbGFtcDAxKHQpO1xuICByZXR1cm4gMSAtIE1hdGgucG93KDEgLSB4LCAzKTtcbn1cblxuZnVuY3Rpb24gZWFzZU91dEJhY2tTb2Z0KHQ6IG51bWJlcik6IG51bWJlciB7XG4gIGNvbnN0IHggPSBjbGFtcDAxKHQpO1xuICBjb25zdCBjMSA9IDEuMTU7XG4gIGNvbnN0IGMzID0gYzEgKyAxO1xuICByZXR1cm4gMSArIGMzICogTWF0aC5wb3coeCAtIDEsIDMpICsgYzEgKiBNYXRoLnBvdyh4IC0gMSwgMik7XG59XG5cbmludGVyZmFjZSBQZW5kdWx1bVN0YXRlIHtcbiAgYW5nbGU6IG51bWJlcjtcbiAgdmVsOiBudW1iZXI7XG59XG5cbmludGVyZmFjZSBFbGVwaGFudFJ1bnRpbWUge1xuICBwcmV2WDogbnVtYmVyO1xuICBwcmV2VmVsWDogbnVtYmVyO1xuICB0YXNzZWxzOiB7XG4gICAgZWFyOiBQZW5kdWx1bVN0YXRlO1xuICAgIG5lY2s6IFBlbmR1bHVtU3RhdGU7XG4gICAgY2xvdGg6IFBlbmR1bHVtU3RhdGU7XG4gIH07XG4gIGxlZ1ByZXZDeWNsZTogW251bWJlciwgbnVtYmVyLCBudW1iZXIsIG51bWJlcl07XG59XG5cbmV4cG9ydCBjbGFzcyBSb3lhbFByb2Nlc3Npb25TY2VuZSB7XG4gIHByaXZhdGUgbWFuaWZlc3Q6IFNjZW5lTWFuaWZlc3Q7XG4gIHByaXZhdGUgaW1hZ2VzOiBNYXA8c3RyaW5nLCBIVE1MSW1hZ2VFbGVtZW50PjtcbiAgcHJpdmF0ZSBhdWRpbzogUm95YWxBdWRpbztcbiAgcHJpdmF0ZSBwYXJ0aWNsZXMgPSBuZXcgU2FjcmVkUGFydGljbGVzKCk7XG5cbiAgLy8gQ2FjaGVkIHZpbmUgcmV2ZWFsIGJ1ZmZlcnNcbiAgcHJpdmF0ZSB2aW5lU3RlbVNvdXJjZTogSW1hZ2VEYXRhIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgdmluZUdyb3d0aEJ5dGVzOiBVaW50OEFycmF5IHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgdmluZVdvcmtDYW52YXM6IEhUTUxDYW52YXNFbGVtZW50O1xuICBwcml2YXRlIHZpbmVXb3JrQ3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQ7XG4gIHByaXZhdGUgdmluZVdvcmtJbWFnZURhdGE6IEltYWdlRGF0YSB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIGxhc3RWaW5lUHJvZ3Jlc3MgPSAtMTtcblxuICAvLyBSZXVzYWJsZSBzaGVlbiBvZmZzY3JlZW4gY2FudmFzIGZvciBnb2xkIGJvcmRlciAmIGthbGFzaCBnbGludHNcbiAgcHJpdmF0ZSBzaGVlbkNhbnZhczogSFRNTENhbnZhc0VsZW1lbnQ7XG4gIHByaXZhdGUgc2hlZW5DdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRDtcblxuICAvLyBSZXVzYWJsZSBvZmZzY3JlZW4gYnVmZmVyIGZvciBzZWFtbGVzcyAyLXN0YWdlIHRydW5rIHRpcC1jdXJsICsgc2FsdXRlIGxpZnRcbiAgcHJpdmF0ZSB0cnVua0NhbnZhczogSFRNTENhbnZhc0VsZW1lbnQ7XG4gIHByaXZhdGUgdHJ1bmtDdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRDtcblxuICAvLyBUaW1lbGluZSAmIG9uZS1zaG90IGV2ZW50IGZsYWdzXG4gIGVsYXBzZWQgPSAwO1xuICBwcml2YXRlIHZpbmVTZnhQbGF5ZWQgPSBmYWxzZTtcbiAgcHJpdmF0ZSBsb3R1c1NmeFBsYXllZCA9IGZhbHNlO1xuICBwcml2YXRlIHNhbHV0ZVNmeFBsYXllZCA9IGZhbHNlO1xuXG4gIHByaXZhdGUgZWxlcGhhbnRTdGF0ZTogUmVjb3JkPCdsZWZ0JyB8ICdyaWdodCcsIEVsZXBoYW50UnVudGltZT4gPSB7XG4gICAgbGVmdDogdGhpcy5jcmVhdGVFbGVwaGFudFJ1bnRpbWUoKSxcbiAgICByaWdodDogdGhpcy5jcmVhdGVFbGVwaGFudFJ1bnRpbWUoKSxcbiAgfTtcblxuICAvLyBMYXN0IGNvbXB1dGVkIHN0YWdlIGxheW91dCBmb3IgcG9pbnRlciBpbnRlcmFjdGlvbiBtYXBwaW5nXG4gIHByaXZhdGUgc3RhZ2VTY2FsZSA9IDE7XG4gIHByaXZhdGUgc3RhZ2VPZmZzZXRYID0gMDtcbiAgcHJpdmF0ZSBzdGFnZU9mZnNldFkgPSAwO1xuXG4gIGNvbnN0cnVjdG9yKG1hbmlmZXN0OiBTY2VuZU1hbmlmZXN0LCBpbWFnZXM6IE1hcDxzdHJpbmcsIEhUTUxJbWFnZUVsZW1lbnQ+LCBhdWRpbzogUm95YWxBdWRpbykge1xuICAgIHRoaXMubWFuaWZlc3QgPSBtYW5pZmVzdDtcbiAgICB0aGlzLmltYWdlcyA9IGltYWdlcztcbiAgICB0aGlzLmF1ZGlvID0gYXVkaW87XG5cbiAgICB0aGlzLnZpbmVXb3JrQ2FudmFzID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnY2FudmFzJyk7XG4gICAgdGhpcy52aW5lV29ya0NhbnZhcy53aWR0aCA9IG1hbmlmZXN0LnZpbmUuc3RlbS53O1xuICAgIHRoaXMudmluZVdvcmtDYW52YXMuaGVpZ2h0ID0gbWFuaWZlc3QudmluZS5zdGVtLmg7XG4gICAgdGhpcy52aW5lV29ya0N0eCA9IHRoaXMudmluZVdvcmtDYW52YXMuZ2V0Q29udGV4dCgnMmQnKSE7XG5cbiAgICB0aGlzLnNoZWVuQ2FudmFzID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnY2FudmFzJyk7XG4gICAgdGhpcy5zaGVlbkNhbnZhcy53aWR0aCA9IDM2MDtcbiAgICB0aGlzLnNoZWVuQ2FudmFzLmhlaWdodCA9IDI0MDtcbiAgICB0aGlzLnNoZWVuQ3R4ID0gdGhpcy5zaGVlbkNhbnZhcy5nZXRDb250ZXh0KCcyZCcpITtcblxuICAgIHRoaXMudHJ1bmtDYW52YXMgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdjYW52YXMnKTtcbiAgICB0aGlzLnRydW5rQ2FudmFzLndpZHRoID0gMTIwO1xuICAgIHRoaXMudHJ1bmtDYW52YXMuaGVpZ2h0ID0gMjQwO1xuICAgIHRoaXMudHJ1bmtDdHggPSB0aGlzLnRydW5rQ2FudmFzLmdldENvbnRleHQoJzJkJykhO1xuXG4gICAgdGhpcy5wcmVwYXJlVmluZUJ1ZmZlcnMoKTtcbiAgfVxuXG4gIHByaXZhdGUgY3JlYXRlRWxlcGhhbnRSdW50aW1lKCk6IEVsZXBoYW50UnVudGltZSB7XG4gICAgcmV0dXJuIHtcbiAgICAgIHByZXZYOiAwLFxuICAgICAgcHJldlZlbFg6IDAsXG4gICAgICB0YXNzZWxzOiB7XG4gICAgICAgIGVhcjogeyBhbmdsZTogMCwgdmVsOiAwIH0sXG4gICAgICAgIG5lY2s6IHsgYW5nbGU6IDAsIHZlbDogMCB9LFxuICAgICAgICBjbG90aDogeyBhbmdsZTogMCwgdmVsOiAwIH0sXG4gICAgICB9LFxuICAgICAgbGVnUHJldkN5Y2xlOiBbMCwgMCwgMCwgMF0sXG4gICAgfTtcbiAgfVxuXG4gIHByaXZhdGUgcHJlcGFyZVZpbmVCdWZmZXJzKCk6IHZvaWQge1xuICAgIGNvbnN0IHN0ZW1JbWcgPSB0aGlzLmltYWdlcy5nZXQodGhpcy5tYW5pZmVzdC52aW5lLnN0ZW0uZmlsZSk7XG4gICAgY29uc3QgZ3Jvd3RoSW1nID0gdGhpcy5pbWFnZXMuZ2V0KHRoaXMubWFuaWZlc3QudmluZS5ncm93dGhNYXApO1xuICAgIGlmICghc3RlbUltZyB8fCAhZ3Jvd3RoSW1nKSByZXR1cm47XG5cbiAgICBjb25zdCB7IHcsIGggfSA9IHRoaXMubWFuaWZlc3QudmluZS5zdGVtO1xuXG4gICAgY29uc3QgdG1wID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnY2FudmFzJyk7XG4gICAgdG1wLndpZHRoID0gdztcbiAgICB0bXAuaGVpZ2h0ID0gaDtcbiAgICBjb25zdCB0Y3R4ID0gdG1wLmdldENvbnRleHQoJzJkJykhO1xuICAgIHRjdHguZHJhd0ltYWdlKHN0ZW1JbWcsIDAsIDApO1xuICAgIHRoaXMudmluZVN0ZW1Tb3VyY2UgPSB0Y3R4LmdldEltYWdlRGF0YSgwLCAwLCB3LCBoKTtcblxuICAgIHRjdHguY2xlYXJSZWN0KDAsIDAsIHcsIGgpO1xuICAgIHRjdHguZHJhd0ltYWdlKGdyb3d0aEltZywgMCwgMCk7XG4gICAgY29uc3QgZ0RhdGEgPSB0Y3R4LmdldEltYWdlRGF0YSgwLCAwLCB3LCBoKS5kYXRhO1xuICAgIGNvbnN0IGJ5dGVzID0gbmV3IFVpbnQ4QXJyYXkodyAqIGgpO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdyAqIGg7IGkrKykge1xuICAgICAgYnl0ZXNbaV0gPSBnRGF0YVtpICogNF07XG4gICAgfVxuICAgIHRoaXMudmluZUdyb3d0aEJ5dGVzID0gYnl0ZXM7XG4gICAgdGhpcy52aW5lV29ya0ltYWdlRGF0YSA9IHRoaXMudmluZVdvcmtDdHguY3JlYXRlSW1hZ2VEYXRhKHcsIGgpO1xuICB9XG5cbiAgcmVzZXQoKTogdm9pZCB7XG4gICAgdGhpcy5lbGFwc2VkID0gMDtcbiAgICB0aGlzLmxhc3RWaW5lUHJvZ3Jlc3MgPSAtMTtcbiAgICB0aGlzLnZpbmVTZnhQbGF5ZWQgPSBmYWxzZTtcbiAgICB0aGlzLmxvdHVzU2Z4UGxheWVkID0gZmFsc2U7XG4gICAgdGhpcy5zYWx1dGVTZnhQbGF5ZWQgPSBmYWxzZTtcbiAgICB0aGlzLnBhcnRpY2xlcy5yZXNldCgpO1xuICAgIHRoaXMuZWxlcGhhbnRTdGF0ZS5sZWZ0ID0gdGhpcy5jcmVhdGVFbGVwaGFudFJ1bnRpbWUoKTtcbiAgICB0aGlzLmVsZXBoYW50U3RhdGUucmlnaHQgPSB0aGlzLmNyZWF0ZUVsZXBoYW50UnVudGltZSgpO1xuICB9XG5cbiAgZ2V0UGhhc2UoKTogQW5pbWF0aW9uUGhhc2Uge1xuICAgIGlmICh0aGlzLmVsYXBzZWQgPCAxLjgpIHJldHVybiAncGhhc2UxX2ZvdW5kYXRpb24nO1xuICAgIGlmICh0aGlzLmVsYXBzZWQgPCAzLjIpIHJldHVybiAncGhhc2UyX3Byb2Nlc3Npb24nO1xuICAgIHJldHVybiAncGhhc2UzX2FtYmllbnQnO1xuICB9XG5cbiAgc2NyZWVuVG9TdGFnZShjbGllbnRYOiBudW1iZXIsIGNsaWVudFk6IG51bWJlcik6IHsgeDogbnVtYmVyOyB5OiBudW1iZXIgfSB7XG4gICAgcmV0dXJuIHtcbiAgICAgIHg6IChjbGllbnRYIC0gdGhpcy5zdGFnZU9mZnNldFgpIC8gdGhpcy5zdGFnZVNjYWxlLFxuICAgICAgeTogKGNsaWVudFkgLSB0aGlzLnN0YWdlT2Zmc2V0WSkgLyB0aGlzLnN0YWdlU2NhbGUsXG4gICAgfTtcbiAgfVxuXG4gIHRyaWdnZXJCbGVzc2luZ0F0KGNsaWVudFg6IG51bWJlciwgY2xpZW50WTogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgcHQgPSB0aGlzLnNjcmVlblRvU3RhZ2UoY2xpZW50WCwgY2xpZW50WSk7XG4gICAgdGhpcy5wYXJ0aWNsZXMuc3Bhd25CbGVzc2luZ0J1cnN0KHB0LngsIHB0LnkpO1xuICAgIHRoaXMuYXVkaW8ucGxheVBheWFsQ2hpbWUoKChwdC54IC8gdGhpcy5tYW5pZmVzdC53aWR0aCkgLSAwLjUpICogMS4xKTtcbiAgfVxuXG4gIC8qKiBDb21wdXRlIGVsZXBoYW50IGhvcml6b250YWwgb2Zmc2V0LCB3ZWlnaHRlZCByb3lhbCBnYWl0LCB0cnVuayBzYWx1dGUsIHRpcCBjdXJsLCBhbmQgYnJlYXRoaW5nIHN3YXkgKi9cbiAgcHJpdmF0ZSBnZXRFbGVwaGFudE1vdGlvbihzaWRlOiAnbGVmdCcgfCAncmlnaHQnLCB0OiBudW1iZXIpOiB7XG4gICAgb2Zmc2V0WDogbnVtYmVyO1xuICAgIHdhbGtBbXA6IG51bWJlcjtcbiAgICB3YWxrQ3ljbGU6IG51bWJlcjtcbiAgICBhbHBoYTogbnVtYmVyO1xuICAgIHRydW5rTGlmdDogbnVtYmVyO1xuICAgIHRpcEN1cmw6IG51bWJlcjtcbiAgfSB7XG4gICAgY29uc3QgZGlyID0gc2lkZSA9PT0gJ2xlZnQnID8gMSA6IC0xO1xuICAgIC8vIFBoYXNlIDI6IFJveWFsIEVsZXBoYW50IFdhbGstSW4gKDEuMnMgXHUyMDEzIDMuMnMpXG4gICAgY29uc3Qgc3RhcnRUID0gMS4yO1xuICAgIGNvbnN0IGFycml2ZVQgPSAzLjI7XG4gICAgY29uc3Qgd2Fsa0R1ciA9IGFycml2ZVQgLSBzdGFydFQ7XG4gICAgY29uc3QgdSA9IGNsYW1wMDEoKHQgLSBzdGFydFQpIC8gd2Fsa0R1cik7XG4gICAgY29uc3QgZWFzZWQgPSBlYXNlSW5PdXRDdWJpYyh1KTtcbiAgICBjb25zdCBzdGFydERpc3QgPSAxOTU7XG4gICAgY29uc3Qgb2Zmc2V0WCA9IC1kaXIgKiBzdGFydERpc3QgKiAoMSAtIGVhc2VkKTtcblxuICAgIC8vIFNtb290aGx5IGZhZGUgaW4gYXMgdGhleSBlbnRlciBmcm9tIG9wcG9zaXRlIGVkZ2VzXG4gICAgY29uc3QgYWxwaGEgPSBjbGFtcDAxKCh0IC0gc3RhcnRUKSAvIDAuNDIpO1xuXG4gICAgLy8gV2VpZ2h0ZWQgcm95YWwgd2FsayBjeWNsZTogMi41IHVuaHVycmllZCwgcmVnYWwgc3RyaWRlcyB0YXBlcmluZyBzbW9vdGhseSB0byByZXN0IGF0IDMuMnNcbiAgICBjb25zdCB3YWxrRW52ID0gTWF0aC5zaW4odSAqIE1hdGguUEkpO1xuICAgIGNvbnN0IHdhbGtBbXAgPSB1ID4gMCAmJiB1IDwgMSA/IE1hdGgucG93KHdhbGtFbnYsIDAuNykgOiAwO1xuICAgIGNvbnN0IHdhbGtDeWNsZSA9IGVhc2VkICogMi41O1xuXG4gICAgLy8gUGhhc2UgMzogRXhwcmVzc2l2ZSBUcnVuayBTYWx1dGUsIFRpcCBDdXJsICYgU2xvdyBCcmVhdGhpbmcgUmh5dGhtICgyLjhzIG9ud2FyZCwgc2VhbWxlc3MgbG9vcClcbiAgICBjb25zdCBzaWRlT2Zmc2V0ID0gc2lkZSA9PT0gJ2xlZnQnID8gMCA6IDAuMDg7XG4gICAgY29uc3Qgc2FsdXRlU3RhcnQgPSAyLjggKyBzaWRlT2Zmc2V0O1xuICAgIGNvbnN0IHNhbHV0ZUR1ciA9IDIuMzsgLy8gR3JhY2VmdWwgcm95YWwgc2FsdXRlIHJpc2UgJiBzZXR0bGUgZnJvbSAyLjhzIHRvIH41LjFzXG4gICAgY29uc3Qgc2FsdXRlVSA9IGNsYW1wMDEoKHQgLSBzYWx1dGVTdGFydCkgLyBzYWx1dGVEdXIpO1xuICAgIC8vIFNtb290aCByaXNlIHRvIHJlZ2FsIHBlYWsgYXJvdW5kIHU9MC40NSwgdGhlbiB1bmh1cnJpZWQgc2V0dGxlIGludG8gcG9pc2VkIGxpdmluZyBicmVhdGhcbiAgICBjb25zdCBzYWx1dGVXYXZlID0gc2FsdXRlVSA+IDAgJiYgc2FsdXRlVSA8IDFcbiAgICAgID8gTWF0aC5wb3coTWF0aC5zaW4oZWFzZUluT3V0U2luZShzYWx1dGVVKSAqIE1hdGguUEkpLCAwLjg1KVxuICAgICAgOiAwO1xuXG4gICAgLy8gU2xvdyBicmVhdGhpbmcgdXAtYW5kLWRvd24gdHJ1bmsgc3dheSByYW1waW5nIHNtb290aGx5IGluIGZyb20gMi44cyBvbndhcmQgKHNlYW1sZXNzIGluZmluaXRlIGxvb3ApXG4gICAgY29uc3QgYnJlYXRoUmFtcCA9IGVhc2VJbk91dFNpbmUoKHQgLSAyLjgpIC8gMS4xKTtcbiAgICBjb25zdCBicmVhdGhQaGFzZSA9IHNpZGUgPT09ICdsZWZ0JyA/IDAgOiAwLjQ1O1xuICAgIGNvbnN0IGJyZWF0aFdhdmUgPSBNYXRoLnNpbigodCAtIDIuOCkgKiAoKE1hdGguUEkgKiAyKSAvIDQuNCkgKyBicmVhdGhQaGFzZSk7XG5cbiAgICAvLyBTdWJ0bGUgcG9pc2VkIGVsZXZhdGlvbiBkdXJpbmcgc2FsdXRlICsgZXhwcmVzc2l2ZSBzbG93IGJyZWF0aGluZyByaHl0aG1cbiAgICBjb25zdCB0cnVua0xpZnQgPSBzYWx1dGVXYXZlICogMC4yNCArIGJyZWF0aFJhbXAgKiAoMC4wNCArIGJyZWF0aFdhdmUgKiAwLjA4NSk7XG5cbiAgICAvLyBEZWxpY2F0ZSB0aXAgY3VybDogY3VybHMgZ3JhY2VmdWxseSB0aWdodGVyIGR1cmluZyByb3lhbCBzYWx1dGUgYW5kIGdlbnRseSBmbGV4ZXMgd2l0aCBlYWNoIGJyZWF0aFxuICAgIGNvbnN0IHRpcEN1cmwgPSBzYWx1dGVXYXZlICogMC4zNCArIGJyZWF0aFJhbXAgKiAoMC4wOCArIE1hdGguc2luKCh0IC0gMi44KSAqICgoTWF0aC5QSSAqIDIpIC8gNC40KSArIGJyZWF0aFBoYXNlIC0gMC4zNSkgKiAwLjE0KTtcblxuICAgIHJldHVybiB7IG9mZnNldFgsIHdhbGtBbXAsIHdhbGtDeWNsZSwgYWxwaGEsIHRydW5rTGlmdCwgdGlwQ3VybCB9O1xuICB9XG5cbiAgdXBkYXRlKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCBjbGFtcGVkRHQgPSBNYXRoLm1pbihNYXRoLm1heChkdCwgMCksIDAuMDUpO1xuICAgIHRoaXMuZWxhcHNlZCArPSBjbGFtcGVkRHQ7XG4gICAgY29uc3QgdCA9IHRoaXMuZWxhcHNlZDtcblxuICAgIC8vIFRyaWdnZXIgY2hvcmVvZ3JhcGhlZCBTRlggY3VlcyBvbmNlIHBlciBydW5cbiAgICBpZiAoIXRoaXMudmluZVNmeFBsYXllZCAmJiB0ID49IDAuMDgpIHtcbiAgICAgIHRoaXMudmluZVNmeFBsYXllZCA9IHRydWU7XG4gICAgICB0aGlzLmF1ZGlvLnBsYXlWaW5lVW5mdXJsKCk7XG4gICAgfVxuICAgIGlmICghdGhpcy5sb3R1c1NmeFBsYXllZCAmJiB0ID49IDAuNTUpIHtcbiAgICAgIHRoaXMubG90dXNTZnhQbGF5ZWQgPSB0cnVlO1xuICAgICAgdGhpcy5hdWRpby5wbGF5TG90dXNCbG9vbSgpO1xuICAgIH1cbiAgICBpZiAoIXRoaXMuc2FsdXRlU2Z4UGxheWVkICYmIHQgPj0gMi44OCkge1xuICAgICAgdGhpcy5zYWx1dGVTZnhQbGF5ZWQgPSB0cnVlO1xuICAgICAgdGhpcy5hdWRpby5wbGF5U2FsdXRlRmxvdXJpc2goKTtcbiAgICB9XG5cbiAgICAvLyBVcGRhdGUgZWxlcGhhbnQgc2Vjb25kYXJ5IHBlbmR1bHVtIHBoeXNpY3MgJiBmb290ZmFsbCBwb2xsZW4gdHJpZ2dlcnNcbiAgICBmb3IgKGNvbnN0IHNpZGUgb2YgWydsZWZ0JywgJ3JpZ2h0J10gYXMgY29uc3QpIHtcbiAgICAgIGNvbnN0IGVsID0gdGhpcy5tYW5pZmVzdC5lbGVwaGFudHNbc2lkZV07XG4gICAgICBjb25zdCBydCA9IHRoaXMuZWxlcGhhbnRTdGF0ZVtzaWRlXTtcbiAgICAgIGNvbnN0IG1vdGlvbiA9IHRoaXMuZ2V0RWxlcGhhbnRNb3Rpb24oc2lkZSwgdCk7XG5cbiAgICAgIGNvbnN0IHZlbFggPSBjbGFtcGVkRHQgPiAxZS00ID8gKG1vdGlvbi5vZmZzZXRYIC0gcnQucHJldlgpIC8gY2xhbXBlZER0IDogMDtcbiAgICAgIGNvbnN0IGFjY2VsWCA9IGNsYW1wZWREdCA+IDFlLTQgPyAodmVsWCAtIHJ0LnByZXZWZWxYKSAvIGNsYW1wZWREdCA6IDA7XG4gICAgICBydC5wcmV2WCA9IG1vdGlvbi5vZmZzZXRYO1xuICAgICAgcnQucHJldlZlbFggPSB2ZWxYO1xuXG4gICAgICAvLyBTdWJ0bGUgYnJlZXplICsgd2FsayBpbmVydGlhIGRyaXZpbmcgdGhlIDMgaGFuZ2luZyBnb2xkIHRhc3NlbHMgKGxhdGthbilcbiAgICAgIGNvbnN0IHBoYXNlU2hpZnQgPSBzaWRlID09PSAnbGVmdCcgPyAwIDogMS43O1xuICAgICAgY29uc3QgYnJlZXplID0gTWF0aC5zaW4odCAqIDEuNDUgKyBwaGFzZVNoaWZ0KSAqIDAuMDU1ICsgTWF0aC5zaW4odCAqIDIuMzUgKyBwaGFzZVNoaWZ0ICogMS40KSAqIDAuMDI1O1xuICAgICAgY29uc3QgZHJpdmUgPSBNYXRoLm1heCgtMC4zNSwgTWF0aC5taW4oMC4zNSwgLWFjY2VsWCAqIDAuMDAwNTUpKSArIGJyZWV6ZTtcblxuICAgICAgdGhpcy5zdGVwUGVuZHVsdW0ocnQudGFzc2Vscy5lYXIsIGRyaXZlICogMS4xNSwgMjIsIDMuNiwgY2xhbXBlZER0KTtcbiAgICAgIHRoaXMuc3RlcFBlbmR1bHVtKHJ0LnRhc3NlbHMubmVjaywgZHJpdmUgKiAxLjAsIDE4LCAzLjIsIGNsYW1wZWREdCk7XG4gICAgICB0aGlzLnN0ZXBQZW5kdWx1bShydC50YXNzZWxzLmNsb3RoLCBkcml2ZSAqIDEuMjUgKyBNYXRoLnNpbih0ICogMS45ICsgcGhhc2VTaGlmdCkgKiAwLjAzLCAxNiwgMi45LCBjbGFtcGVkRHQpO1xuXG4gICAgICAvLyBEZXRlY3QgZm9vdGZhbGwgbGFuZGluZ3MgZHVyaW5nIFBoYXNlIDIgd2Fsay1pbiBmb3IgZ29sZGVuIHBvbGxlbiByaXBwbGVzICsgcGF5YWwgY2hpbWVcbiAgICAgIGlmIChtb3Rpb24ud2Fsa0FtcCA+IDAuMSkge1xuICAgICAgICBjb25zdCBsZWdPZmZzZXRzID0gWzAuMCwgMC41LCAwLjI1LCAwLjc1XTtcbiAgICAgICAgY29uc3QgbGVncyA9IFtlbC5sZWdzLmJhY2tPdXRlciwgZWwubGVncy5iYWNrSW5uZXIsIGVsLmxlZ3MuZnJvbnRJbm5lciwgZWwubGVncy5mcm9udE91dGVyXTtcbiAgICAgICAgZm9yIChsZXQgaSA9IDA7IGkgPCA0OyBpKyspIHtcbiAgICAgICAgICBjb25zdCBjeWMgPSAobW90aW9uLndhbGtDeWNsZSArIGxlZ09mZnNldHNbaV0pICUgMTtcbiAgICAgICAgICAvLyBGb290IHNldHRsZXMgZ2VudGx5IG9udG8gdGhlIGZsb3JhbCB2aW5lIGF0IGN5YyA9IDAuNDYgKGVuZCBvZiBzd2luZyBwaGFzZSlcbiAgICAgICAgICBpZiAocnQubGVnUHJldkN5Y2xlW2ldIDwgMC40NiAmJiBjeWMgPj0gMC40Nikge1xuICAgICAgICAgICAgY29uc3Qgd3ggPSBsZWdzW2ldLnBheWFsWCArIG1vdGlvbi5vZmZzZXRYO1xuICAgICAgICAgICAgY29uc3Qgd3kgPSBsZWdzW2ldLnBheWFsWTtcbiAgICAgICAgICAgIHRoaXMucGFydGljbGVzLnNwYXduUGF5YWxQb2xsZW4od3gsIHd5LCAxMSk7XG4gICAgICAgICAgICB0aGlzLmF1ZGlvLnBsYXlQYXlhbENoaW1lKHNpZGUgPT09ICdsZWZ0JyA/IC0wLjQ1IDogMC40NSk7XG4gICAgICAgICAgfVxuICAgICAgICAgIHJ0LmxlZ1ByZXZDeWNsZVtpXSA9IGN5YztcbiAgICAgICAgfVxuICAgICAgfVxuICAgIH1cblxuICAgIC8vIFVwZGF0ZSBhbWJpZW50IHBhcnRpY2xlcyAocm9zZSBwZXRhbHMgZnJvbSBhYm92ZSByYWlzZWQgdHJ1bmtzLCBnb2xkZW4gZHVzdCBtb3RlcyBhcm91bmQgbG90dXMpXG4gICAgY29uc3QgbGVmdE0gPSB0aGlzLmdldEVsZXBoYW50TW90aW9uKCdsZWZ0JywgdCk7XG4gICAgY29uc3QgcmlnaHRNID0gdGhpcy5nZXRFbGVwaGFudE1vdGlvbigncmlnaHQnLCB0KTtcbiAgICBjb25zdCBsZWZ0VGlwID0ge1xuICAgICAgeDogdGhpcy5tYW5pZmVzdC5lbGVwaGFudHMubGVmdC50cnVua1RpcFggKyBsZWZ0TS5vZmZzZXRYIC0gbGVmdE0udHJ1bmtMaWZ0ICogNixcbiAgICAgIHk6IHRoaXMubWFuaWZlc3QuZWxlcGhhbnRzLmxlZnQudHJ1bmtUaXBZIC0gbGVmdE0udHJ1bmtMaWZ0ICogMjQsXG4gICAgfTtcbiAgICBjb25zdCByaWdodFRpcCA9IHtcbiAgICAgIHg6IHRoaXMubWFuaWZlc3QuZWxlcGhhbnRzLnJpZ2h0LnRydW5rVGlwWCArIHJpZ2h0TS5vZmZzZXRYICsgcmlnaHRNLnRydW5rTGlmdCAqIDYsXG4gICAgICB5OiB0aGlzLm1hbmlmZXN0LmVsZXBoYW50cy5yaWdodC50cnVua1RpcFkgLSByaWdodE0udHJ1bmtMaWZ0ICogMjQsXG4gICAgfTtcbiAgICB0aGlzLnBhcnRpY2xlcy51cGRhdGUoXG4gICAgICBjbGFtcGVkRHQsXG4gICAgICB0LFxuICAgICAgbGVmdFRpcCxcbiAgICAgIHJpZ2h0VGlwLFxuICAgICAgdGhpcy5tYW5pZmVzdC5jZW50ZXIuY2VudGVyWCxcbiAgICAgIHRoaXMubWFuaWZlc3QuY2VudGVyLmthbGFzaEJhc2VZLFxuICAgICk7XG4gIH1cblxuICBwcml2YXRlIHN0ZXBQZW5kdWx1bShwOiBQZW5kdWx1bVN0YXRlLCBkcml2ZTogbnVtYmVyLCBzdGlmZm5lc3M6IG51bWJlciwgZGFtcGluZzogbnVtYmVyLCBkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgYWNjZWwgPSAtc3RpZmZuZXNzICogKHAuYW5nbGUgLSBkcml2ZSkgLSBkYW1waW5nICogcC52ZWw7XG4gICAgcC52ZWwgKz0gYWNjZWwgKiBkdDtcbiAgICBwLmFuZ2xlICs9IHAudmVsICogZHQ7XG4gICAgcC5hbmdsZSA9IE1hdGgubWF4KC0wLjM0LCBNYXRoLm1pbigwLjM0LCBwLmFuZ2xlKSk7XG4gIH1cblxuICAvKiogVXBkYXRlIHRoZSBvZmZzY3JlZW4gb3JnYW5pYyB2aW5lIHJldmVhbCBjYW52YXMgdXNpbmcgdGhlIHByZWNvbXB1dGVkIGdlb2Rlc2ljIGRpc3RhbmNlIG1hcCAqL1xuICBwcml2YXRlIHVwZGF0ZVZpbmVDYW52YXMocHJvZ3Jlc3M6IG51bWJlcik6IHZvaWQge1xuICAgIGlmICghdGhpcy52aW5lU3RlbVNvdXJjZSB8fCAhdGhpcy52aW5lR3Jvd3RoQnl0ZXMgfHwgIXRoaXMudmluZVdvcmtJbWFnZURhdGEpIHJldHVybjtcbiAgICBjb25zdCBxdWFudGl6ZWQgPSBNYXRoLnJvdW5kKHByb2dyZXNzICogMjYwKSAvIDI2MDtcbiAgICBpZiAocXVhbnRpemVkID09PSB0aGlzLmxhc3RWaW5lUHJvZ3Jlc3MpIHJldHVybjtcbiAgICB0aGlzLmxhc3RWaW5lUHJvZ3Jlc3MgPSBxdWFudGl6ZWQ7XG5cbiAgICBjb25zdCBzcmMgPSB0aGlzLnZpbmVTdGVtU291cmNlLmRhdGE7XG4gICAgY29uc3QgZHN0ID0gdGhpcy52aW5lV29ya0ltYWdlRGF0YS5kYXRhO1xuICAgIGNvbnN0IGdyb3d0aCA9IHRoaXMudmluZUdyb3d0aEJ5dGVzO1xuICAgIGNvbnN0IGxlbiA9IGdyb3d0aC5sZW5ndGg7XG4gICAgY29uc3Qgc29mdEJhbmQgPSAwLjA1NTsgLy8gc21vb3RoIG9yZ2FuaWMgZmVhdGhlciBhdCB0aGUgZ3Jvd2luZyB2aW5lIHRpcHNcbiAgICBjb25zdCBwU2NhbGVkID0gcHJvZ3Jlc3MgKiAoMSArIHNvZnRCYW5kKTtcblxuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgbGVuOyBpKyspIHtcbiAgICAgIGNvbnN0IGlkeCA9IGkgKiA0O1xuICAgICAgY29uc3QgYTAgPSBzcmNbaWR4ICsgM107XG4gICAgICBpZiAoYTAgPT09IDApIHtcbiAgICAgICAgZHN0W2lkeCArIDNdID0gMDtcbiAgICAgICAgY29udGludWU7XG4gICAgICB9XG4gICAgICBjb25zdCBkID0gZ3Jvd3RoW2ldIC8gMjU1O1xuICAgICAgaWYgKGQgPj0gcFNjYWxlZCkge1xuICAgICAgICBkc3RbaWR4ICsgM10gPSAwO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgZHN0W2lkeF0gPSBzcmNbaWR4XTtcbiAgICAgICAgZHN0W2lkeCArIDFdID0gc3JjW2lkeCArIDFdO1xuICAgICAgICBkc3RbaWR4ICsgMl0gPSBzcmNbaWR4ICsgMl07XG4gICAgICAgIGNvbnN0IGVkZ2UgPSBjbGFtcDAxKChwU2NhbGVkIC0gZCkgLyBzb2Z0QmFuZCk7XG4gICAgICAgIC8vIFNtb290aHN0ZXBcbiAgICAgICAgY29uc3QgcyA9IGVkZ2UgKiBlZGdlICogKDMgLSAyICogZWRnZSk7XG4gICAgICAgIGRzdFtpZHggKyAzXSA9IE1hdGgucm91bmQoYTAgKiBzKTtcbiAgICAgIH1cbiAgICB9XG4gICAgdGhpcy52aW5lV29ya0N0eC5wdXRJbWFnZURhdGEodGhpcy52aW5lV29ya0ltYWdlRGF0YSwgMCwgMCk7XG4gIH1cblxuICByZW5kZXIoY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsIHZpZXdXOiBudW1iZXIsIHZpZXdIOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCB0ID0gdGhpcy5lbGFwc2VkO1xuXG4gICAgLy8gMS4gQ2xlYW4gY3JlYW0vaXZvcnkgd2F0ZXJjb2xvciBiYWNrZHJvcCBtYXRjaGluZyB0aGUgd2VkZGluZyBpbnZpdGF0aW9uIHNpdGVcbiAgICBjdHguZmlsbFN0eWxlID0gJyNmZGZiZjcnO1xuICAgIGN0eC5maWxsUmVjdCgwLCAwLCB2aWV3Vywgdmlld0gpO1xuXG4gICAgLy8gU3VidGxlIHdhcm0gcmFkaWFsIHBhcGVyIHZpZ25ldHRlIChpbXBlcmNlcHRpYmx5IGRlbGljYXRlLCBwcmVzZXJ2ZXMgY2xlYW4gaXZvcnkgZWRnZXMpXG4gICAgY29uc3QgYmdHcmFkID0gY3R4LmNyZWF0ZVJhZGlhbEdyYWRpZW50KFxuICAgICAgdmlld1cgKiAwLjUsIHZpZXdIICogMC41LCBNYXRoLm1pbih2aWV3Vywgdmlld0gpICogMC4xLFxuICAgICAgdmlld1cgKiAwLjUsIHZpZXdIICogMC41LCBNYXRoLm1heCh2aWV3Vywgdmlld0gpICogMC43MixcbiAgICApO1xuICAgIGJnR3JhZC5hZGRDb2xvclN0b3AoMCwgJ3JnYmEoMjU1LCAyNTMsIDI0OCwgMC41KScpO1xuICAgIGJnR3JhZC5hZGRDb2xvclN0b3AoMSwgJ3JnYmEoMjQ2LCAyNDAsIDIyOCwgMC4yOCknKTtcbiAgICBjdHguZmlsbFN0eWxlID0gYmdHcmFkO1xuICAgIGN0eC5maWxsUmVjdCgwLCAwLCB2aWV3Vywgdmlld0gpO1xuXG4gICAgLy8gMi4gTG9ja2VkLW9mZiwgcGVyZmVjdGx5IGNlbnRlcmVkIHN0YWdlIHRyYW5zZm9ybSAoemVybyB6b29tL3NoYWtlISlcbiAgICBjb25zdCBwYWRYID0gTWF0aC5tYXgoMTYsIHZpZXdXICogMC4wNDUpO1xuICAgIGNvbnN0IHBhZFkgPSBNYXRoLm1heCgyNCwgdmlld0ggKiAwLjA4KTtcbiAgICBjb25zdCBhdmFpbFcgPSBNYXRoLm1heCgxMDAsIHZpZXdXIC0gcGFkWCAqIDIpO1xuICAgIGNvbnN0IGF2YWlsSCA9IE1hdGgubWF4KDgwLCB2aWV3SCAtIHBhZFkgKiAyKTtcbiAgICBjb25zdCBzY2FsZSA9IE1hdGgubWluKGF2YWlsVyAvIHRoaXMubWFuaWZlc3Qud2lkdGgsIGF2YWlsSCAvIHRoaXMubWFuaWZlc3QuaGVpZ2h0LCAxLjg1KTtcbiAgICBjb25zdCBvZmZzZXRYID0gKHZpZXdXIC0gdGhpcy5tYW5pZmVzdC53aWR0aCAqIHNjYWxlKSAqIDAuNTtcbiAgICBjb25zdCBvZmZzZXRZID0gKHZpZXdIIC0gdGhpcy5tYW5pZmVzdC5oZWlnaHQgKiBzY2FsZSkgKiAwLjU7XG5cbiAgICB0aGlzLnN0YWdlU2NhbGUgPSBzY2FsZTtcbiAgICB0aGlzLnN0YWdlT2Zmc2V0WCA9IG9mZnNldFg7XG4gICAgdGhpcy5zdGFnZU9mZnNldFkgPSBvZmZzZXRZO1xuXG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHgudHJhbnNsYXRlKG9mZnNldFgsIG9mZnNldFkpO1xuICAgIGN0eC5zY2FsZShzY2FsZSwgc2NhbGUpO1xuXG4gICAgLy8gMy4gU29mdCB3YXJtIGdvbGRlbiBhdXJhIGhhbG8gYmVoaW5kIHRoZSBjZW50cmFsIHBpbmsgbG90dXNcbiAgICB0aGlzLnJlbmRlckxvdHVzQXVyYShjdHgsIHQpO1xuXG4gICAgLy8gNC4gUGhhc2UgMTogQ2VudGVycGllY2UgKEJyYXNzIEthbGFzaCArIFNpZGUgTGVhdmVzICsgQmxvb21pbmcgUGluayBMb3R1cylcbiAgICB0aGlzLnJlbmRlckNlbnRlcnBpZWNlKGN0eCwgdCk7XG5cbiAgICAvLyA1LiBQaGFzZSAxOiBCb3R0b20gRmxvcmFsIFZpbmUgKG9yZ2FuaWMgb3V0d2FyZCB1bmZvbGQgKyBwb3BwaW5nIHBpbmsgYnVkcylcbiAgICB0aGlzLnJlbmRlclZpbmUoY3R4LCB0KTtcblxuICAgIC8vIDYuIFBoYXNlIDIgJiAzOiBCb3RoIFJveWFsIEVsZXBoYW50cyAoc3ltbWV0cmljYWwgc3RhdGVseSBwcm9jZXNzaW9uICsgbGl2aW5nIGRldGFpbHMpXG4gICAgdGhpcy5yZW5kZXJFbGVwaGFudChjdHgsICdsZWZ0JywgdCk7XG4gICAgdGhpcy5yZW5kZXJFbGVwaGFudChjdHgsICdyaWdodCcsIHQpO1xuXG4gICAgLy8gNy4gU2FjcmVkIEF0bW9zcGhlcmUgUGFydGljbGVzIChnb2xkIGR1c3QgbW90ZXMsIHBheWFsIHBvbGxlbiByaXBwbGVzLCBkcmlmdGluZyByb3NlIHBldGFscylcbiAgICB0aGlzLnBhcnRpY2xlcy5yZW5kZXJHb2xkTW90ZXMoY3R4KTtcbiAgICB0aGlzLnBhcnRpY2xlcy5yZW5kZXJQb2xsZW4oY3R4KTtcbiAgICB0aGlzLnBhcnRpY2xlcy5yZW5kZXJSb3NlUGV0YWxzKGN0eCk7XG5cbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSByZW5kZXJMb3R1c0F1cmEoY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsIHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGF1cmFVID0gZWFzZUluT3V0U2luZSgodCAtIDAuNjIpIC8gMS4xNSk7XG4gICAgaWYgKGF1cmFVIDw9IDAuMDA1KSByZXR1cm47XG5cbiAgICBjb25zdCBicmVhdGhlID0gdCA+IDEuOCA/IDEgKyAwLjA2ICogTWF0aC5zaW4oKHQgLSAxLjgpICogMS40KSA6IDE7XG4gICAgY29uc3QgY3ggPSB0aGlzLm1hbmlmZXN0LmNlbnRlci5jZW50ZXJYO1xuICAgIGNvbnN0IGN5ID0gdGhpcy5tYW5pZmVzdC5jZW50ZXIubG90dXNZO1xuICAgIGNvbnN0IHIgPSAoNTggKyAxOCAqIGF1cmFVKSAqIGJyZWF0aGU7XG5cbiAgICBjdHguc2F2ZSgpO1xuICAgIGNvbnN0IGdyYWQgPSBjdHguY3JlYXRlUmFkaWFsR3JhZGllbnQoY3gsIGN5LCA0LCBjeCwgY3ksIHIpO1xuICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAsIGByZ2JhKDI1NSwgMjI0LCAxNDYsICR7KDAuNDIgKiBhdXJhVSkudG9GaXhlZCgzKX0pYCk7XG4gICAgZ3JhZC5hZGRDb2xvclN0b3AoMC40NSwgYHJnYmEoMjQ0LCAxOTgsIDEwOCwgJHsoMC4yMiAqIGF1cmFVKS50b0ZpeGVkKDMpfSlgKTtcbiAgICBncmFkLmFkZENvbG9yU3RvcCgxLCAncmdiYSgyNDQsIDE5OCwgMTA4LCAwKScpO1xuICAgIGN0eC5maWxsU3R5bGUgPSBncmFkO1xuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHguYXJjKGN4LCBjeSwgciwgMCwgTWF0aC5QSSAqIDIpO1xuICAgIGN0eC5maWxsKCk7XG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIHByaXZhdGUgcmVuZGVyVmluZShjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCwgdDogbnVtYmVyKTogdm9pZCB7XG4gICAgLy8gUGhhc2UgMSAoMHMgXHUyMDEzIDEuOHMpOiBvcmdhbmljIG91dHdhcmQgZ3Jvd3RoIGZyb20gYm90dG9tLWNlbnRlciB0byBib3RoIGVkZ2VzXG4gICAgY29uc3QgdmluZVByb2dyZXNzID0gZWFzZUluT3V0Q3ViaWModCAvIDEuNjIpO1xuICAgIGlmICh2aW5lUHJvZ3Jlc3MgPD0gMC4wMDEpIHJldHVybjtcblxuICAgIHRoaXMudXBkYXRlVmluZUNhbnZhcyh2aW5lUHJvZ3Jlc3MpO1xuICAgIGNvbnN0IHN0ZW0gPSB0aGlzLm1hbmlmZXN0LnZpbmUuc3RlbTtcbiAgICBjdHguZHJhd0ltYWdlKHRoaXMudmluZVdvcmtDYW52YXMsIHN0ZW0ueCwgc3RlbS55KTtcblxuICAgIC8vIFBvcCBvcGVuIGVhY2ggcGluayBmbG93ZXIgYnVkIG9yZ2FuaWNhbGx5IGFzIHRoZSB2aW5lIHJlYWNoZXMgaXRcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMubWFuaWZlc3QudmluZS5mbG93ZXJzLmxlbmd0aDsgaSsrKSB7XG4gICAgICBjb25zdCBmbCA9IHRoaXMubWFuaWZlc3QudmluZS5mbG93ZXJzW2ldO1xuICAgICAgY29uc3QgaW1nID0gdGhpcy5pbWFnZXMuZ2V0KGZsLmZpbGUpO1xuICAgICAgaWYgKCFpbWcpIGNvbnRpbnVlO1xuXG4gICAgICBjb25zdCBsb2NhbFUgPSBjbGFtcDAxKCh2aW5lUHJvZ3Jlc3MgLSBmbC50cmlnZ2VyVCAqIDAuOTApIC8gMC4xNik7XG4gICAgICBpZiAobG9jYWxVIDw9IDAuMDAxKSBjb250aW51ZTtcblxuICAgICAgY29uc3Qgc2NhbGUgPSAwLjA4ICsgMC45MiAqIGVhc2VPdXRCYWNrU29mdChsb2NhbFUpO1xuICAgICAgY29uc3QgYW1iaWVudFN3YXkgPSB0ID4gMS44ID8gTWF0aC5zaW4odCAqIDEuMzUgKyBpICogMC44NSkgKiAwLjAyNSA6IDA7XG4gICAgICBjb25zdCBwb3BSb3QgPSAoMSAtIGVhc2VPdXRDdWJpYyhsb2NhbFUpKSAqIChmbC5waXZvdFggPCA0MjYuNSA/IC0wLjIyIDogMC4yMik7XG5cbiAgICAgIGN0eC5zYXZlKCk7XG4gICAgICBjdHgudHJhbnNsYXRlKGZsLnBpdm90WCwgZmwucGl2b3RZKTtcbiAgICAgIGN0eC5yb3RhdGUocG9wUm90ICsgYW1iaWVudFN3YXkpO1xuICAgICAgY3R4LnNjYWxlKHNjYWxlLCBzY2FsZSk7XG4gICAgICBjdHguZ2xvYmFsQWxwaGEgPSBjbGFtcDAxKGxvY2FsVSAqIDEuNik7XG4gICAgICBjdHguZHJhd0ltYWdlKGltZywgZmwueCAtIGZsLnBpdm90WCwgZmwueSAtIGZsLnBpdm90WSk7XG4gICAgICBjdHgucmVzdG9yZSgpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgcmVuZGVyQ2VudGVycGllY2UoY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsIHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IGMgPSB0aGlzLm1hbmlmZXN0LmNlbnRlcjtcblxuICAgIC8vIDEuIEJyYXNzIEthbGFzaCByaXNlcyBnZW50bHkgZnJvbSBiZW5lYXRoICgwLjI4cyBcdTIwMTMgMS41NXMpIHdpdGggYSBzb2Z0IHZlcnRpY2FsIHNldHRsZVxuICAgIGNvbnN0IGthbGFzaFJhdyA9IGNsYW1wMDEoKHQgLSAwLjI4KSAvIDEuMjcpO1xuICAgIGlmIChrYWxhc2hSYXcgPiAwLjAwMSkge1xuICAgICAgY29uc3Qga2FsYXNoRWFzZWQgPSBlYXNlSW5PdXRDdWJpYyhrYWxhc2hSYXcpO1xuICAgICAgLy8gU29mdCB3ZWlnaHRlZCB2ZXJ0aWNhbCBzZXR0bGU6IHJpc2VzIGdlbnRseSB+Mi40cHggcGFzdCByZXN0IGFuZCBzZXR0bGVzIGN1c2hpb25lZCBkb3duXG4gICAgICBjb25zdCBzZXR0bGVPdmVyc2hvb3QgPSBNYXRoLnNpbihNYXRoLnBvdyhrYWxhc2hSYXcsIDEuMzUpICogTWF0aC5QSSkgKiAyLjQgKiAoMSAtIGthbGFzaFJhdyAqIDAuMik7XG4gICAgICBjb25zdCByaXNlWSA9ICgxIC0ga2FsYXNoRWFzZWQpICogMzQgLSBzZXR0bGVPdmVyc2hvb3Q7XG4gICAgICBjb25zdCBrYWxhc2hJbWcgPSB0aGlzLmltYWdlcy5nZXQoYy5rYWxhc2guZmlsZSk7XG5cbiAgICAgIC8vIENsaXAgYXQgdGhlIHZpbmUgYmFzZWxpbmUgc28gdGhlIGthbGFzaCBlbWVyZ2VzIGNsZWFubHkgZnJvbSBiZW5lYXRoXG4gICAgICBjdHguc2F2ZSgpO1xuICAgICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgICAgY3R4LnJlY3QoYy5rYWxhc2gueCAtIDE2LCA0MCwgYy5rYWxhc2gudyArIDMyLCBjLmthbGFzaEJhc2VZIC0gNDAgKyA0KTtcbiAgICAgIGN0eC5jbGlwKCk7XG5cbiAgICAgIC8vIFNpZGUgbGVhZnkgc3RlbXMgdW5mdXJsaW5nIGZyb20gdGhlIGthbGFzaCBuZWNrICgwLjU4cyBcdTIwMTMgMS41OHMpXG4gICAgICBjb25zdCBsZWFmVSA9IGVhc2VPdXRDdWJpYygodCAtIDAuNTgpIC8gMS4wKTtcbiAgICAgIGlmIChsZWFmVSA+IDAuMDAxKSB7XG4gICAgICAgIGNvbnN0IGxlYWZCcmVhdGggPSB0ID4gMS44ID8gTWF0aC5zaW4odCAqIDEuMTUpICogMC4wMTggOiAwO1xuICAgICAgICB0aGlzLmRyYXdQaXZvdGVkTGF5ZXIoXG4gICAgICAgICAgY3R4LFxuICAgICAgICAgIGMubGVhZkxlZnQsXG4gICAgICAgICAgKDEgLSBsZWFmVSkgKiAwLjQyICsgbGVhZkJyZWF0aCxcbiAgICAgICAgICAwLjE1ICsgMC44NSAqIGxlYWZVLFxuICAgICAgICAgIDAuMTUgKyAwLjg1ICogbGVhZlUsXG4gICAgICAgICAgMCxcbiAgICAgICAgICByaXNlWSxcbiAgICAgICAgICBjbGFtcDAxKGxlYWZVICogMS40KSxcbiAgICAgICAgKTtcbiAgICAgICAgdGhpcy5kcmF3UGl2b3RlZExheWVyKFxuICAgICAgICAgIGN0eCxcbiAgICAgICAgICBjLmxlYWZSaWdodCxcbiAgICAgICAgICAtKDEgLSBsZWFmVSkgKiAwLjQyIC0gbGVhZkJyZWF0aCxcbiAgICAgICAgICAwLjE1ICsgMC44NSAqIGxlYWZVLFxuICAgICAgICAgIDAuMTUgKyAwLjg1ICogbGVhZlUsXG4gICAgICAgICAgMCxcbiAgICAgICAgICByaXNlWSxcbiAgICAgICAgICBjbGFtcDAxKGxlYWZVICogMS40KSxcbiAgICAgICAgKTtcbiAgICAgIH1cblxuICAgICAgLy8gRHJhdyBhbnRpcXVlIGJyYXNzIGthbGFzaFxuICAgICAgaWYgKGthbGFzaEltZykge1xuICAgICAgICBjdHguc2F2ZSgpO1xuICAgICAgICBjdHguZ2xvYmFsQWxwaGEgPSBjbGFtcDAxKGthbGFzaEVhc2VkICogMS40NSk7XG4gICAgICAgIGN0eC5kcmF3SW1hZ2Uoa2FsYXNoSW1nLCBjLmthbGFzaC54LCBjLmthbGFzaC55ICsgcmlzZVkpO1xuICAgICAgICBjdHgucmVzdG9yZSgpO1xuICAgICAgfVxuXG4gICAgICAvLyBXYXJtIG1ldGFsbGljIHNoZWVuIHN3ZWVwIGFjcm9zcyB0aGUgZW1ib3NzZWQga2FsYXNoIHN1cmZhY2U6XG4gICAgICAvLyBvbmNlIGR1cmluZyBQaGFzZSAxIHNldHRsZSAoMC44MHMgXHUyMDEzIDEuODBzKSwgdGhlbiByZXBlYXRpbmcgZ2VudGx5IGV2ZXJ5IDUuMHMgaW4gUGhhc2UgM1xuICAgICAgY29uc3QgcGhhc2UxU2hlZW4gPSBjbGFtcDAxKCh0IC0gMC44MCkgLyAxLjApO1xuICAgICAgaWYgKHBoYXNlMVNoZWVuID4gMCAmJiBwaGFzZTFTaGVlbiA8IDEpIHtcbiAgICAgICAgdGhpcy5yZW5kZXJHb2xkU2hlZW4oY3R4LCBjLmthbGFzaEdvbGQsIDAsIHJpc2VZLCBwaGFzZTFTaGVlbiwgMC42NSk7XG4gICAgICB9IGVsc2UgaWYgKHQgPiAzLjkpIHtcbiAgICAgICAgY29uc3QgbG9vcFBvcyA9ICgodCAtIDMuOSkgJSA1LjApIC8gMS4yO1xuICAgICAgICBpZiAobG9vcFBvcyA8IDEpIHtcbiAgICAgICAgICB0aGlzLnJlbmRlckdvbGRTaGVlbihjdHgsIGMua2FsYXNoR29sZCwgMCwgcmlzZVksIGxvb3BQb3MsIDAuNTQpO1xuICAgICAgICB9XG4gICAgICB9XG5cbiAgICAgIGN0eC5yZXN0b3JlKCk7XG4gICAgfVxuXG4gICAgLy8gMi4gQ2VudHJhbCBQaW5rIExvdHVzIHVuZm9sZGluZyBwZXRhbCBieSBwZXRhbCBmcm9tIHRpZ2h0IGJ1ZCBpbnRvIGZ1bGwgYmxvb20gKDAuNTBzIFx1MjAxMyAxLjgwcylcbiAgICBjb25zdCBzdGVtVSA9IGVhc2VJbk91dEN1YmljKCh0IC0gMC41MCkgLyAwLjY4KTtcbiAgICBpZiAoc3RlbVUgPiAwLjAwMSkge1xuICAgICAgY29uc3QgbG90dXNSaXNlID0gKDEgLSBzdGVtVSkgKiAxNDtcbiAgICAgIGNvbnN0IGJyZWF0aCA9IHQgPiAxLjggPyBNYXRoLnNpbigodCAtIDEuOCkgKiAxLjQpICogMC4wMTUgOiAwO1xuXG4gICAgICAvLyBEcmF3IHBldGFscyBpbiBiYWNrLXRvLWZyb250IG9yZGVyIChvdXRlciAtPiBtaWQgLT4gY2VudGVyKVxuICAgICAgZm9yIChjb25zdCBwZXRhbCBvZiBjLnBldGFscykge1xuICAgICAgICBjb25zdCBzdGFydERlbGF5ID0gMC41NiArIHBldGFsLm9yZGVyICogMC4yMTtcbiAgICAgICAgY29uc3QgcFUgPSBlYXNlSW5PdXRTaW5lKCh0IC0gc3RhcnREZWxheSkgLyAwLjgwKTtcbiAgICAgICAgaWYgKHBVIDw9IDAuMDAxKSBjb250aW51ZTtcblxuICAgICAgICBjb25zdCBhbmdsZSA9IHBldGFsLmNsb3NlZEFuZ2xlICogKDEgLSBwVSkgKyAocGV0YWwuY2xvc2VkQW5nbGUgIT09IDAgPyBNYXRoLnNpZ24ocGV0YWwuY2xvc2VkQW5nbGUpICogYnJlYXRoIDogMCk7XG4gICAgICAgIGNvbnN0IHNjYWxlWCA9IDAuMzQgKyAwLjY2ICogcFU7XG4gICAgICAgIGNvbnN0IHNjYWxlWSA9IDAuNDAgKyAwLjYwICogcFU7XG4gICAgICAgIHRoaXMuZHJhd1Bpdm90ZWRMYXllcihjdHgsIHBldGFsLCBhbmdsZSwgc2NhbGVYLCBzY2FsZVksIDAsIGxvdHVzUmlzZSwgY2xhbXAwMShwVSAqIDEuNikpO1xuICAgICAgfVxuXG4gICAgICAvLyBHcmVlbiBjYWx5eCBvbiB0b3Agb2YgcGV0YWwgYmFzZXNcbiAgICAgIGNvbnN0IGNhbHl4SW1nID0gdGhpcy5pbWFnZXMuZ2V0KGMuY2FseXguZmlsZSk7XG4gICAgICBpZiAoY2FseXhJbWcpIHtcbiAgICAgICAgY3R4LnNhdmUoKTtcbiAgICAgICAgY3R4Lmdsb2JhbEFscGhhID0gY2xhbXAwMShzdGVtVSAqIDEuNSk7XG4gICAgICAgIGN0eC5kcmF3SW1hZ2UoY2FseXhJbWcsIGMuY2FseXgueCwgYy5jYWx5eC55ICsgbG90dXNSaXNlKTtcbiAgICAgICAgY3R4LnJlc3RvcmUoKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHJlbmRlckVsZXBoYW50KGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELCBzaWRlOiAnbGVmdCcgfCAncmlnaHQnLCB0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCBlbCA9IHRoaXMubWFuaWZlc3QuZWxlcGhhbnRzW3NpZGVdO1xuICAgIGNvbnN0IHJ0ID0gdGhpcy5lbGVwaGFudFN0YXRlW3NpZGVdO1xuICAgIGNvbnN0IG1vdGlvbiA9IHRoaXMuZ2V0RWxlcGhhbnRNb3Rpb24oc2lkZSwgdCk7XG4gICAgaWYgKG1vdGlvbi5hbHBoYSA8PSAwLjAwMSkgcmV0dXJuO1xuXG4gICAgY29uc3QgZGlyID0gZWwuZmFjaW5nO1xuICAgIGNvbnN0IHBoYXNlU2hpZnQgPSBzaWRlID09PSAnbGVmdCcgPyAwIDogMS4zNTtcblxuICAgIC8vIFJlYWxpc3RpYyB3ZWlnaHRlZCByb3lhbCBnYWl0OiBzdWJ0bGUgc2hvdWxkZXIgc2hpZnQsIHNvZnQgdmVydGljYWwgaGVhZC1ib2IsIGFuZCBjYWxtIGxpdmluZyBicmVhdGhcbiAgICBjb25zdCB3YWxrQm9iWSA9IG1vdGlvbi53YWxrQW1wICogTWF0aC5zaW4obW90aW9uLndhbGtDeWNsZSAqIE1hdGguUEkgKiA0KSAqIDIuNjtcbiAgICBjb25zdCBzaG91bGRlclNoaWZ0WCA9IG1vdGlvbi53YWxrQW1wICogTWF0aC5jb3MobW90aW9uLndhbGtDeWNsZSAqIE1hdGguUEkgKiAyKSAqIDEuNSAqIGRpcjtcbiAgICBjb25zdCB3YWxrUGl0Y2ggPSBtb3Rpb24ud2Fsa0FtcCAqIE1hdGguc2luKG1vdGlvbi53YWxrQ3ljbGUgKiBNYXRoLlBJICogMikgKiAwLjAyMSAqIGRpcjtcbiAgICBjb25zdCBicmVhdGhSYW1wID0gZWFzZUluT3V0U2luZSgodCAtIDIuOSkgLyAwLjkpO1xuICAgIGNvbnN0IGJyZWF0aFkgPSBicmVhdGhSYW1wICogTWF0aC5zaW4oKHQgLSAyLjkpICogKChNYXRoLlBJICogMikgLyA0LjQpICsgKHNpZGUgPT09ICdsZWZ0JyA/IDAgOiAwLjQ1KSkgKiAwLjc7XG5cbiAgICBjb25zdCBib2R5RHggPSBtb3Rpb24ub2Zmc2V0WCArIHNob3VsZGVyU2hpZnRYO1xuICAgIGNvbnN0IGJvZHlEeSA9IHdhbGtCb2JZICsgYnJlYXRoWTtcblxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4Lmdsb2JhbEFscGhhID0gbW90aW9uLmFscGhhO1xuXG4gICAgLy8gMS4gVGFpbCAoZ2VudGxlLCBvY2Nhc2lvbmFsIHNvZnQgc3dpc2ggc3RhZ2dlcmVkIGJldHdlZW4gbGVmdCBhbmQgcmlnaHQgZWxlcGhhbnRzKVxuICAgIGNvbnN0IHN3aXNoUGVyaW9kID0gc2lkZSA9PT0gJ2xlZnQnID8gNS40IDogNi4zO1xuICAgIGNvbnN0IHN3aXNoTG9jYWwgPSAodCArIChzaWRlID09PSAnbGVmdCcgPyAwLjYgOiAzLjIpKSAlIHN3aXNoUGVyaW9kO1xuICAgIGNvbnN0IHN3aXNoRHVyID0gMS42NTtcbiAgICBsZXQgdGFpbFN3aXNoID0gTWF0aC5zaW4odCAqIDEuMDUgKyBwaGFzZVNoaWZ0KSAqIDAuMDIyICogZGlyO1xuICAgIGlmIChzd2lzaExvY2FsIDwgc3dpc2hEdXIpIHtcbiAgICAgIGNvbnN0IHN1ID0gc3dpc2hMb2NhbCAvIHN3aXNoRHVyO1xuICAgICAgY29uc3QgZW52ID0gTWF0aC5zaW4oc3UgKiBNYXRoLlBJKTtcbiAgICAgIHRhaWxTd2lzaCArPSBNYXRoLnNpbihzdSAqIE1hdGguUEkgKiAyKSAqIGVudiAqIDAuMTkgKiBkaXI7XG4gICAgfVxuICAgIHRoaXMuZHJhd1Bpdm90ZWRMYXllcihjdHgsIGVsLnRhaWwsIHRhaWxTd2lzaCArIHdhbGtQaXRjaCAqIDAuOSwgMSwgMSwgYm9keUR4LCBib2R5RHksIDEpO1xuXG4gICAgLy8gMi4gRm91ciBhcnRpY3VsYXRlZCBsZWdzIChpbm5lciBsZWdzIGZpcnN0LCB0aGVuIG91dGVyIGxlZ3MpIHdpdGggZ3JvdW5kZWQgc3RhbmNlICYgZ2VudGxlIGZvb3QgcGxhY2VtZW50XG4gICAgdGhpcy5kcmF3QXJ0aWN1bGF0ZWRMZWcoY3R4LCBlbC5sZWdzLmJhY2tJbm5lciwgbW90aW9uLndhbGtDeWNsZSArIDAuNSwgbW90aW9uLndhbGtBbXAsIGRpciwgbW90aW9uLm9mZnNldFgsIGJvZHlEeSAqIDAuMzIpO1xuICAgIHRoaXMuZHJhd0FydGljdWxhdGVkTGVnKGN0eCwgZWwubGVncy5mcm9udElubmVyLCBtb3Rpb24ud2Fsa0N5Y2xlICsgMC4yNSwgbW90aW9uLndhbGtBbXAsIGRpciwgbW90aW9uLm9mZnNldFgsIGJvZHlEeSAqIDAuMzIpO1xuICAgIHRoaXMuZHJhd0FydGljdWxhdGVkTGVnKGN0eCwgZWwubGVncy5iYWNrT3V0ZXIsIG1vdGlvbi53YWxrQ3ljbGUgKyAwLjAsIG1vdGlvbi53YWxrQW1wLCBkaXIsIG1vdGlvbi5vZmZzZXRYLCBib2R5RHkgKiAwLjMyKTtcbiAgICB0aGlzLmRyYXdBcnRpY3VsYXRlZExlZyhjdHgsIGVsLmxlZ3MuZnJvbnRPdXRlciwgbW90aW9uLndhbGtDeWNsZSArIDAuNzUsIG1vdGlvbi53YWxrQW1wLCBkaXIsIG1vdGlvbi5vZmZzZXRYLCBib2R5RHkgKiAwLjMyKTtcblxuICAgIC8vIDMuIENvcmUgYm9keSArIG1hcm9vbiBqaHVsIGNsb3RoICsgaGVhZCArIHNlYW1sZXNzbHkgY3VydmVkIHRydW5rIHNhbHV0ZSAmIHRpcCBjdXJsXG4gICAgY29uc3QgcGl2b3RDZW50ZXJYID0gZWwuYm9keS54ICsgZWwuYm9keS53ICogMC41ICsgYm9keUR4O1xuICAgIGNvbnN0IHBpdm90Q2VudGVyWSA9IGVsLmJvZHkueSArIGVsLmJvZHkuaCAqIDAuNjIgKyBib2R5RHk7XG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHgudHJhbnNsYXRlKHBpdm90Q2VudGVyWCwgcGl2b3RDZW50ZXJZKTtcbiAgICBjdHgucm90YXRlKHdhbGtQaXRjaCk7XG4gICAgY3R4LnRyYW5zbGF0ZSgtcGl2b3RDZW50ZXJYLCAtcGl2b3RDZW50ZXJZKTtcblxuICAgIHRoaXMuZHJhd0JvZHlXaXRoQ3VydmVkVHJ1bmsoY3R4LCBlbCwgYm9keUR4LCBib2R5RHksIG1vdGlvbi50cnVua0xpZnQsIG1vdGlvbi50aXBDdXJsKTtcblxuICAgIC8vIFN1YnRsZSB0cmF2ZWxpbmcgbGlnaHQgZ2xpbnQgYWNyb3NzIGdvbGQgYm9yZGVycyBvZiB0aGUgbWFyb29uIGpodWwgYmxhbmtldCwgY3Jvd24sIGFuZCBjb2xsYXJcbiAgICBpZiAodCA+IDMuMykge1xuICAgICAgY29uc3Qgb2Zmc2V0ID0gc2lkZSA9PT0gJ2xlZnQnID8gMCA6IDAuNDU7XG4gICAgICBjb25zdCBsb29wUG9zID0gKCh0IC0gMy4zICsgb2Zmc2V0KSAlIDUuMikgLyAxLjQ7XG4gICAgICBpZiAobG9vcFBvcyA8IDEpIHtcbiAgICAgICAgdGhpcy5yZW5kZXJHb2xkU2hlZW4oY3R4LCBlbC5nb2xkTWFzaywgYm9keUR4LCBib2R5RHksIGxvb3BQb3MsIDAuNDQpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIDQuIEhhbmdpbmcgZ29sZCB0YXNzZWxzIChsYXRrYW4pIHN3YXlpbmcgbGlrZSBkYW1wZWQgcGVuZHVsdW1zXG4gICAgdGhpcy5kcmF3UGl2b3RlZExheWVyKGN0eCwgZWwudGFzc2Vscy5jbG90aCwgcnQudGFzc2Vscy5jbG90aC5hbmdsZSwgMSwgMSwgYm9keUR4LCBib2R5RHksIDEpO1xuICAgIHRoaXMuZHJhd1Bpdm90ZWRMYXllcihjdHgsIGVsLnRhc3NlbHMubmVjaywgcnQudGFzc2Vscy5uZWNrLmFuZ2xlLCAxLCAxLCBib2R5RHgsIGJvZHlEeSwgMSk7XG5cbiAgICAvLyA1LiBMYXJnZSBvcm5hdGUgZWFyIHNvZnRseSBmYW5uaW5nIGZvcndhcmQgYW5kIGJhY2t3YXJkIGluIGFuIG9mZnNldCwgbmF0dXJhbCByaHl0aG1cbiAgICBjb25zdCBlYXJQZXJpb2QgPSBzaWRlID09PSAnbGVmdCcgPyAzLjg1IDogNC42NTtcbiAgICBjb25zdCBlYXJPZmZzZXQgPSBzaWRlID09PSAnbGVmdCcgPyAwLjMgOiAyLjQ1O1xuICAgIGNvbnN0IGVhclByaW1hcnkgPSBNYXRoLnNpbigodCArIGVhck9mZnNldCkgKiAoKE1hdGguUEkgKiAyKSAvIGVhclBlcmlvZCkpO1xuICAgIGNvbnN0IGVhclNlY29uZGFyeSA9IE1hdGguc2luKCh0ICsgZWFyT2Zmc2V0ICogMS4zKSAqICgoTWF0aC5QSSAqIDIpIC8gKGVhclBlcmlvZCAqIDAuNTcpKSk7XG4gICAgLy8gU29mdCBub25saW5lYXIgc2hhcGluZyBnaXZlcyBhIGdlbnRsZSBmb3J3YXJkIGZhbiB3aXRoIGEgbmF0dXJhbCBicmllZiByZXN0IGJldHdlZW4gZmFuc1xuICAgIGNvbnN0IGVhcldhdmUgPSBlYXJQcmltYXJ5ICogMC42OCArIGVhclNlY29uZGFyeSAqIDAuMzI7XG4gICAgY29uc3QgZWFyRmFuUm90ID0gZWFyV2F2ZSAqIDAuMTA1ICogZGlyO1xuICAgIGNvbnN0IGVhclNjYWxlWCA9IDEgLSBNYXRoLm1heCgwLCBlYXJXYXZlKSAqIDAuMTUgKyBNYXRoLm1pbigwLCBlYXJXYXZlKSAqIDAuMDQ7XG4gICAgdGhpcy5kcmF3UGl2b3RlZExheWVyKGN0eCwgZWwuZWFyLCBlYXJGYW5Sb3QsIGVhclNjYWxlWCwgMSwgYm9keUR4LCBib2R5RHksIDEpO1xuXG4gICAgLy8gNi4gRWFyIG9ybmFtZW50IGdvbGQgdGFzc2VsIG1vdmluZyBzdWJ0bHkgd2l0aCB0aGUgZWFyIGhpbmdlXG4gICAgY29uc3QgZWFyVGFzc2VsU2hpZnRYID0gLU1hdGgubWF4KDAsIGVhcldhdmUpICogMS40ICogZGlyO1xuICAgIHRoaXMuZHJhd1Bpdm90ZWRMYXllcihjdHgsIGVsLnRhc3NlbHMuZWFyLCBydC50YXNzZWxzLmVhci5hbmdsZSArIGVhckZhblJvdCAqIDAuNDUsIDEsIDEsIGJvZHlEeCArIGVhclRhc3NlbFNoaWZ0WCwgYm9keUR5LCAxKTtcblxuICAgIGN0eC5yZXN0b3JlKCk7XG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIC8qKiBSZW5kZXJzIGJvZHkgKyBoZWFkIGNyaXNwbHksIHdpdGggMi1zdGFnZSBzZWFtbGVzcyB0cnVuayBzYWx1dGUgbGlmdCwgYnJlYXRoaW5nIHN3YXksIGFuZCBkZWxpY2F0ZSB0aXAgY3VybCAqL1xuICBwcml2YXRlIGRyYXdCb2R5V2l0aEN1cnZlZFRydW5rKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIGVsOiBFbGVwaGFudE1hbmlmZXN0LFxuICAgIGR4OiBudW1iZXIsXG4gICAgZHk6IG51bWJlcixcbiAgICB0cnVua0xpZnQ6IG51bWJlcixcbiAgICB0aXBDdXJsOiBudW1iZXIsXG4gICk6IHZvaWQge1xuICAgIGNvbnN0IGltZyA9IHRoaXMuaW1hZ2VzLmdldChlbC5ib2R5LmZpbGUpO1xuICAgIGlmICghaW1nKSByZXR1cm47XG5cbiAgICBpZiAoTWF0aC5hYnModHJ1bmtMaWZ0KSA8IDAuMDAxICYmIE1hdGguYWJzKHRpcEN1cmwpIDwgMC4wMDEpIHtcbiAgICAgIGN0eC5kcmF3SW1hZ2UoaW1nLCBlbC5ib2R5LnggKyBkeCwgZWwuYm9keS55ICsgZHkpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cblxuICAgIGNvbnN0IGJ4ID0gZWwuYm9keS54O1xuICAgIGNvbnN0IGJ5ID0gZWwuYm9keS55O1xuICAgIGNvbnN0IGJ3ID0gZWwuYm9keS53O1xuICAgIGNvbnN0IGJoID0gZWwuYm9keS5oO1xuICAgIGNvbnN0IGRpciA9IGVsLmZhY2luZztcblxuICAgIGNvbnN0IGhpbmdlTG9jYWxYID0gTWF0aC5tYXgoMCwgTWF0aC5taW4oYncsIGVsLnRydW5rQmFzZVggLSBieCkpO1xuICAgIGNvbnN0IGhpbmdlWSA9IGVsLnRydW5rQ2VudGVyWTtcbiAgICBjb25zdCBwYWRMID0gMjI7XG4gICAgY29uc3QgcGFkVCA9IDIwO1xuICAgIGNvbnN0IHRpcFNwbGl0WSA9IDU2OyAvLyBBYm92ZSB5PTU2IGlzIHRoZSByaXNpbmcgdXBwZXIgdHJ1bmsgJiBjdXJsZWQgdGlwXG5cbiAgICBjb25zdCB0Y3R4ID0gdGhpcy50cnVua0N0eDtcblxuICAgIGlmIChkaXIgPT09IDEpIHtcbiAgICAgIC8vIExlZnQgZWxlcGhhbnQ6IHN0YXRpYyBib2R5ICsgaGVhZCBpcyAwIC4uIGhpbmdlTG9jYWxYICh3aXRoIDFweCBvdmVybGFwIHRvIGVsaW1pbmF0ZSBzdWJwaXhlbCBzZWFtKVxuICAgICAgaWYgKGhpbmdlTG9jYWxYID4gMCkge1xuICAgICAgICBjb25zdCBzdGF0aWNXID0gTWF0aC5taW4oYncsIGhpbmdlTG9jYWxYICsgMSk7XG4gICAgICAgIGN0eC5kcmF3SW1hZ2UoaW1nLCAwLCAwLCBzdGF0aWNXLCBiaCwgYnggKyBkeCwgYnkgKyBkeSwgc3RhdGljVywgYmgpO1xuICAgICAgfVxuXG4gICAgICBjb25zdCBzcGFuID0gTWF0aC5tYXgoMSwgYncgLSBoaW5nZUxvY2FsWCk7XG4gICAgICBjb25zdCBjb2xTdGFydCA9IE1hdGgubWluKDI3LCBzcGFuIC0gMSk7IC8vIEtlZXBzIGZvcmVoZWFkICgwLi4yNykgbG9ja2VkIHdoaWxlIGN1cmxpbmcgdXBwZXIgdHJ1bmsgKDI3Li5zcGFuKVxuICAgICAgY29uc3QgY29sVyA9IHNwYW4gLSBjb2xTdGFydDtcbiAgICAgIGNvbnN0IGJ1ZlcgPSBzcGFuICsgcGFkTCAqIDI7XG4gICAgICBjb25zdCBidWZIID0gYmggKyBwYWRUO1xuICAgICAgaWYgKHRoaXMudHJ1bmtDYW52YXMud2lkdGggPCBidWZXIHx8IHRoaXMudHJ1bmtDYW52YXMuaGVpZ2h0IDwgYnVmSCkge1xuICAgICAgICB0aGlzLnRydW5rQ2FudmFzLndpZHRoID0gTWF0aC5tYXgodGhpcy50cnVua0NhbnZhcy53aWR0aCwgYnVmVyk7XG4gICAgICAgIHRoaXMudHJ1bmtDYW52YXMuaGVpZ2h0ID0gTWF0aC5tYXgodGhpcy50cnVua0NhbnZhcy5oZWlnaHQsIGJ1ZkgpO1xuICAgICAgfVxuICAgICAgdGN0eC5jbGVhclJlY3QoMCwgMCwgYnVmVywgYnVmSCk7XG5cbiAgICAgIC8vIFN0YWdlIDE6IENvcHkgbG93ZXIgdHJ1bmsgKyBmb3JlaGVhZCBvdmVybGFwIHVudG91Y2hlZFxuICAgICAgdGN0eC5kcmF3SW1hZ2UoaW1nLCBoaW5nZUxvY2FsWCwgdGlwU3BsaXRZLCBzcGFuLCBiaCAtIHRpcFNwbGl0WSwgcGFkTCwgcGFkVCArIHRpcFNwbGl0WSwgc3BhbiwgYmggLSB0aXBTcGxpdFkpO1xuICAgICAgdGN0eC5kcmF3SW1hZ2UoaW1nLCBoaW5nZUxvY2FsWCwgMCwgY29sU3RhcnQsIHRpcFNwbGl0WSwgcGFkTCwgcGFkVCwgY29sU3RhcnQsIHRpcFNwbGl0WSk7XG5cbiAgICAgIC8vIFN0YWdlIDFiOiBEZWxpY2F0ZSBob3Jpem9udGFsLXNsaWNlIHRpcCBjdXJsIG9uIHRoZSByaXNpbmcgdXBwZXIgdHJ1bmsgY29sdW1uXG4gICAgICBjb25zdCBjb2xDZW50ZXJYID0gY29sU3RhcnQgKyBjb2xXICogMC41MjtcbiAgICAgIGNvbnN0IGhTdGVwID0gMjtcbiAgICAgIGZvciAobGV0IHN5ID0gMDsgc3kgPCB0aXBTcGxpdFk7IHN5ICs9IGhTdGVwKSB7XG4gICAgICAgIGNvbnN0IHNoID0gTWF0aC5taW4oaFN0ZXAgKyAwLjksIHRpcFNwbGl0WSAtIHN5KTtcbiAgICAgICAgY29uc3QgdVRpcCA9IGNsYW1wMDEoKHRpcFNwbGl0WSAtIHN5KSAvIDQ4KTtcbiAgICAgICAgY29uc3QgY3VybFJvdCA9IC10aXBDdXJsICogTWF0aC5wb3codVRpcCwgMS41KTtcbiAgICAgICAgY29uc3QgY3VybFNoaWZ0WCA9IC10aXBDdXJsICogNy41ICogTWF0aC5wb3codVRpcCwgMS41NSk7XG4gICAgICAgIGNvbnN0IGN1cmxTaGlmdFkgPSAtdGlwQ3VybCAqIDMuMCAqIE1hdGgucG93KHVUaXAsIDEuNyk7XG4gICAgICAgIHRjdHguc2F2ZSgpO1xuICAgICAgICB0Y3R4LnRyYW5zbGF0ZShwYWRMICsgY29sQ2VudGVyWCArIGN1cmxTaGlmdFgsIHBhZFQgKyBzeSArIGN1cmxTaGlmdFkpO1xuICAgICAgICB0Y3R4LnJvdGF0ZShjdXJsUm90KTtcbiAgICAgICAgdGN0eC5kcmF3SW1hZ2UoaW1nLCBoaW5nZUxvY2FsWCArIGNvbFN0YXJ0LCBzeSwgY29sVywgc2gsIC0oY29sQ2VudGVyWCAtIGNvbFN0YXJ0KSwgMCwgY29sVywgc2gpO1xuICAgICAgICB0Y3R4LnJlc3RvcmUoKTtcbiAgICAgIH1cblxuICAgICAgLy8gU3RhZ2UgMjogU21vb3RoIHZlcnRpY2FsLXNsaWNlIHNhbHV0ZSBsaWZ0ICYgYnJlYXRoaW5nIHN3YXkgb250byBtYWluIGNhbnZhc1xuICAgICAgY29uc3QgdlN0ZXAgPSAyO1xuICAgICAgZm9yIChsZXQgbHggPSAwOyBseCA8IHNwYW47IGx4ICs9IHZTdGVwKSB7XG4gICAgICAgIGNvbnN0IHN3ID0gTWF0aC5taW4odlN0ZXAgKyAwLjksIHNwYW4gLSBseCk7XG4gICAgICAgIGNvbnN0IHUgPSBjbGFtcDAxKGx4IC8gc3Bhbik7XG4gICAgICAgIGNvbnN0IHJvdCA9IC10cnVua0xpZnQgKiBNYXRoLnBvdyh1LCAxLjQ1KTtcbiAgICAgICAgY29uc3QgbGlmdFkgPSAtdHJ1bmtMaWZ0ICogMjUgKiBNYXRoLnBvdyh1LCAxLjU1KTtcbiAgICAgICAgY29uc3Qgc2hpZnRYID0gLXRydW5rTGlmdCAqIDQuNSAqIE1hdGgucG93KHUsIDEuOCk7XG4gICAgICAgIGN0eC5zYXZlKCk7XG4gICAgICAgIGN0eC50cmFuc2xhdGUoYnggKyBkeCArIGhpbmdlTG9jYWxYICsgbHggKyBzaGlmdFgsIGJ5ICsgZHkgKyBoaW5nZVkgKyBsaWZ0WSk7XG4gICAgICAgIGN0eC5yb3RhdGUocm90KTtcbiAgICAgICAgY3R4LmRyYXdJbWFnZSh0aGlzLnRydW5rQ2FudmFzLCBwYWRMICsgbHgsIDAsIHN3LCBidWZILCAwLCAtaGluZ2VZIC0gcGFkVCwgc3csIGJ1ZkgpO1xuICAgICAgICBjdHgucmVzdG9yZSgpO1xuICAgICAgfVxuICAgIH0gZWxzZSB7XG4gICAgICAvLyBSaWdodCBlbGVwaGFudDogc3RhdGljIGJvZHkgKyBoZWFkIGlzIHJpZ2h0U3RhcnQgLi4gYncgKHdpdGggMXB4IG92ZXJsYXAgdG8gZWxpbWluYXRlIHN1YnBpeGVsIHNlYW0pXG4gICAgICBjb25zdCByaWdodFN0YXJ0ID0gTWF0aC5mbG9vcihoaW5nZUxvY2FsWCk7XG4gICAgICBpZiAocmlnaHRTdGFydCA8IGJ3KSB7XG4gICAgICAgIGNvbnN0IHN0YXRpY1ggPSBNYXRoLm1heCgwLCByaWdodFN0YXJ0IC0gMSk7XG4gICAgICAgIGN0eC5kcmF3SW1hZ2UoaW1nLCBzdGF0aWNYLCAwLCBidyAtIHN0YXRpY1gsIGJoLCBieCArIGR4ICsgc3RhdGljWCwgYnkgKyBkeSwgYncgLSBzdGF0aWNYLCBiaCk7XG4gICAgICB9XG5cbiAgICAgIGNvbnN0IHNwYW4gPSBNYXRoLm1heCgxLCByaWdodFN0YXJ0KTtcbiAgICAgIGNvbnN0IGZvcmVoZWFkVyA9IE1hdGgubWluKDI3LCBzcGFuIC0gMSk7XG4gICAgICBjb25zdCBjb2xXID0gc3BhbiAtIGZvcmVoZWFkVzsgLy8gVXBwZXIgdHJ1bmsgY29sdW1uIGlzIDAgLi4gY29sV1xuICAgICAgY29uc3QgYnVmVyA9IHNwYW4gKyBwYWRMICogMjtcbiAgICAgIGNvbnN0IGJ1ZkggPSBiaCArIHBhZFQ7XG4gICAgICBpZiAodGhpcy50cnVua0NhbnZhcy53aWR0aCA8IGJ1ZlcgfHwgdGhpcy50cnVua0NhbnZhcy5oZWlnaHQgPCBidWZIKSB7XG4gICAgICAgIHRoaXMudHJ1bmtDYW52YXMud2lkdGggPSBNYXRoLm1heCh0aGlzLnRydW5rQ2FudmFzLndpZHRoLCBidWZXKTtcbiAgICAgICAgdGhpcy50cnVua0NhbnZhcy5oZWlnaHQgPSBNYXRoLm1heCh0aGlzLnRydW5rQ2FudmFzLmhlaWdodCwgYnVmSCk7XG4gICAgICB9XG4gICAgICB0Y3R4LmNsZWFyUmVjdCgwLCAwLCBidWZXLCBidWZIKTtcblxuICAgICAgLy8gU3RhZ2UgMTogQ29weSBsb3dlciB0cnVuayArIGZvcmVoZWFkIG92ZXJsYXAgdW50b3VjaGVkXG4gICAgICB0Y3R4LmRyYXdJbWFnZShpbWcsIDAsIHRpcFNwbGl0WSwgc3BhbiwgYmggLSB0aXBTcGxpdFksIHBhZEwsIHBhZFQgKyB0aXBTcGxpdFksIHNwYW4sIGJoIC0gdGlwU3BsaXRZKTtcbiAgICAgIHRjdHguZHJhd0ltYWdlKGltZywgY29sVywgMCwgZm9yZWhlYWRXLCB0aXBTcGxpdFksIHBhZEwgKyBjb2xXLCBwYWRULCBmb3JlaGVhZFcsIHRpcFNwbGl0WSk7XG5cbiAgICAgIC8vIFN0YWdlIDFiOiBEZWxpY2F0ZSBob3Jpem9udGFsLXNsaWNlIHRpcCBjdXJsIG9uIHRoZSByaXNpbmcgdXBwZXIgdHJ1bmsgY29sdW1uXG4gICAgICBjb25zdCBjb2xDZW50ZXJYID0gY29sVyAqIDAuNDg7XG4gICAgICBjb25zdCBoU3RlcCA9IDI7XG4gICAgICBmb3IgKGxldCBzeSA9IDA7IHN5IDwgdGlwU3BsaXRZOyBzeSArPSBoU3RlcCkge1xuICAgICAgICBjb25zdCBzaCA9IE1hdGgubWluKGhTdGVwICsgMC45LCB0aXBTcGxpdFkgLSBzeSk7XG4gICAgICAgIGNvbnN0IHVUaXAgPSBjbGFtcDAxKCh0aXBTcGxpdFkgLSBzeSkgLyA0OCk7XG4gICAgICAgIGNvbnN0IGN1cmxSb3QgPSB0aXBDdXJsICogTWF0aC5wb3codVRpcCwgMS41KTtcbiAgICAgICAgY29uc3QgY3VybFNoaWZ0WCA9IHRpcEN1cmwgKiA3LjUgKiBNYXRoLnBvdyh1VGlwLCAxLjU1KTtcbiAgICAgICAgY29uc3QgY3VybFNoaWZ0WSA9IC10aXBDdXJsICogMy4wICogTWF0aC5wb3codVRpcCwgMS43KTtcbiAgICAgICAgdGN0eC5zYXZlKCk7XG4gICAgICAgIHRjdHgudHJhbnNsYXRlKHBhZEwgKyBjb2xDZW50ZXJYICsgY3VybFNoaWZ0WCwgcGFkVCArIHN5ICsgY3VybFNoaWZ0WSk7XG4gICAgICAgIHRjdHgucm90YXRlKGN1cmxSb3QpO1xuICAgICAgICB0Y3R4LmRyYXdJbWFnZShpbWcsIDAsIHN5LCBjb2xXLCBzaCwgLWNvbENlbnRlclgsIDAsIGNvbFcsIHNoKTtcbiAgICAgICAgdGN0eC5yZXN0b3JlKCk7XG4gICAgICB9XG5cbiAgICAgIC8vIFN0YWdlIDI6IFNtb290aCB2ZXJ0aWNhbC1zbGljZSBzYWx1dGUgbGlmdCAmIGJyZWF0aGluZyBzd2F5IG9udG8gbWFpbiBjYW52YXNcbiAgICAgIGNvbnN0IHZTdGVwID0gMjtcbiAgICAgIGZvciAobGV0IGx4ID0gMDsgbHggPCBzcGFuOyBseCArPSB2U3RlcCkge1xuICAgICAgICBjb25zdCBzdyA9IE1hdGgubWluKHZTdGVwICsgMC45LCBzcGFuIC0gbHgpO1xuICAgICAgICBjb25zdCB1ID0gY2xhbXAwMSgoc3BhbiAtIGx4KSAvIHNwYW4pO1xuICAgICAgICBjb25zdCByb3QgPSB0cnVua0xpZnQgKiBNYXRoLnBvdyh1LCAxLjQ1KTtcbiAgICAgICAgY29uc3QgbGlmdFkgPSAtdHJ1bmtMaWZ0ICogMjUgKiBNYXRoLnBvdyh1LCAxLjU1KTtcbiAgICAgICAgY29uc3Qgc2hpZnRYID0gdHJ1bmtMaWZ0ICogNC41ICogTWF0aC5wb3codSwgMS44KTtcbiAgICAgICAgY3R4LnNhdmUoKTtcbiAgICAgICAgY3R4LnRyYW5zbGF0ZShieCArIGR4ICsgbHggKyBzaGlmdFgsIGJ5ICsgZHkgKyBoaW5nZVkgKyBsaWZ0WSk7XG4gICAgICAgIGN0eC5yb3RhdGUocm90KTtcbiAgICAgICAgY3R4LmRyYXdJbWFnZSh0aGlzLnRydW5rQ2FudmFzLCBwYWRMICsgbHgsIDAsIHN3LCBidWZILCAwLCAtaGluZ2VZIC0gcGFkVCwgc3csIGJ1ZkgpO1xuICAgICAgICBjdHgucmVzdG9yZSgpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIC8qKiBXZWlnaHRlZCBlbGVwaGFudCBnYWl0OiBncmFjZWZ1bCBmb3J3YXJkIGxpZnQtYW5kLXN3aW5nICgwLi4wLjQ2KSBmb2xsb3dlZCBieSBncm91bmRlZCB2aW5lIHN0YW5jZSAoMC40Ni4uMSkgKi9cbiAgcHJpdmF0ZSBkcmF3QXJ0aWN1bGF0ZWRMZWcoXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgbGVnOiBQaXZvdGVkTGF5ZXIsXG4gICAgY3ljbGU6IG51bWJlcixcbiAgICB3YWxrQW1wOiBudW1iZXIsXG4gICAgZGlyOiAxIHwgLTEsXG4gICAgZHg6IG51bWJlcixcbiAgICBkeTogbnVtYmVyLFxuICApOiB2b2lkIHtcbiAgICBjb25zdCBjeWMgPSAoKGN5Y2xlICUgMSkgKyAxKSAlIDE7XG4gICAgY29uc3QgbWF4U3dpbmcgPSAwLjE2NTtcbiAgICBsZXQgc3dpbmdOb3JtOiBudW1iZXI7XG4gICAgbGV0IGxpZnQ6IG51bWJlcjtcblxuICAgIGlmIChjeWMgPCAwLjQ2KSB7XG4gICAgICAvLyBTd2luZyBwaGFzZTogbGlmdCBmb290IGdlbnRseSwgc3dpbmcgc21vb3RobHkgZm9yd2FyZCwgYW5kIGxvd2VyIHNvZnRseSBvbnRvIHRoZSBmbG9yYWwgdmluZVxuICAgICAgY29uc3Qgc3UgPSBjeWMgLyAwLjQ2O1xuICAgICAgY29uc3QgZWFzZWQgPSBlYXNlSW5PdXRTaW5lKHN1KTtcbiAgICAgIHN3aW5nTm9ybSA9IC0xICsgMiAqIGVhc2VkO1xuICAgICAgbGlmdCA9IE1hdGgucG93KE1hdGguc2luKHN1ICogTWF0aC5QSSksIDAuODUpICogNy41ICogd2Fsa0FtcDtcbiAgICB9IGVsc2Uge1xuICAgICAgLy8gR3JvdW5kZWQgc3RhbmNlIHBoYXNlOiBmb290IHN0YXlzIHBsYW50ZWQgb24gdGhlIHZpbmUgYXMgYm9keSBnbGlkZXMgZm9yd2FyZCBvdmVyIGl0XG4gICAgICBjb25zdCBzdCA9IChjeWMgLSAwLjQ2KSAvIDAuNTQ7XG4gICAgICBzd2luZ05vcm0gPSAxIC0gMiAqIHN0O1xuICAgICAgbGlmdCA9IDA7XG4gICAgfVxuXG4gICAgY29uc3Qgc3dpbmdBbmdsZSA9IHN3aW5nTm9ybSAqIG1heFN3aW5nICogd2Fsa0FtcCAqIGRpcjtcbiAgICB0aGlzLmRyYXdQaXZvdGVkTGF5ZXIoY3R4LCBsZWcsIHN3aW5nQW5nbGUsIDEsIDEsIGR4LCBkeSAtIGxpZnQsIDEpO1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3UGl2b3RlZExheWVyKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIGxheWVyOiBQaXZvdGVkTGF5ZXIsXG4gICAgYW5nbGU6IG51bWJlcixcbiAgICBzY2FsZVg6IG51bWJlcixcbiAgICBzY2FsZVk6IG51bWJlcixcbiAgICBkeDogbnVtYmVyLFxuICAgIGR5OiBudW1iZXIsXG4gICAgYWxwaGE6IG51bWJlcixcbiAgKTogdm9pZCB7XG4gICAgY29uc3QgaW1nID0gdGhpcy5pbWFnZXMuZ2V0KGxheWVyLmZpbGUpO1xuICAgIGlmICghaW1nIHx8IGFscGhhIDw9IDAuMDAxKSByZXR1cm47XG4gICAgY3R4LnNhdmUoKTtcbiAgICBpZiAoYWxwaGEgPCAwLjk5OSkgY3R4Lmdsb2JhbEFscGhhICo9IGFscGhhO1xuICAgIGN0eC50cmFuc2xhdGUobGF5ZXIucGl2b3RYICsgZHgsIGxheWVyLnBpdm90WSArIGR5KTtcbiAgICBjdHgucm90YXRlKGFuZ2xlKTtcbiAgICBjdHguc2NhbGUoc2NhbGVYLCBzY2FsZVkpO1xuICAgIGN0eC5kcmF3SW1hZ2UoaW1nLCBsYXllci54IC0gbGF5ZXIucGl2b3RYLCBsYXllci55IC0gbGF5ZXIucGl2b3RZKTtcbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG5cbiAgLyoqIFJlbmRlcnMgYSBzb2Z0IGRpYWdvbmFsIGdvbGRlbiBzcGVjdWxhciBzaGVlbiBzdHJpY3RseSBtYXNrZWQgdG8gZ29sZCBib3JkZXJzIC8gYnJhc3Mga2FsYXNoICovXG4gIHByaXZhdGUgcmVuZGVyR29sZFNoZWVuKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIG1hc2tMYXllcjogTGF5ZXJSZWN0LFxuICAgIGR4OiBudW1iZXIsXG4gICAgZHk6IG51bWJlcixcbiAgICBwcm9ncmVzczogbnVtYmVyLFxuICAgIGludGVuc2l0eTogbnVtYmVyLFxuICApOiB2b2lkIHtcbiAgICBjb25zdCBtYXNrSW1nID0gdGhpcy5pbWFnZXMuZ2V0KG1hc2tMYXllci5maWxlKTtcbiAgICBpZiAoIW1hc2tJbWcpIHJldHVybjtcblxuICAgIGNvbnN0IHcgPSBtYXNrTGF5ZXIudztcbiAgICBjb25zdCBoID0gbWFza0xheWVyLmg7XG4gICAgaWYgKHRoaXMuc2hlZW5DYW52YXMud2lkdGggPCB3IHx8IHRoaXMuc2hlZW5DYW52YXMuaGVpZ2h0IDwgaCkge1xuICAgICAgdGhpcy5zaGVlbkNhbnZhcy53aWR0aCA9IE1hdGgubWF4KHRoaXMuc2hlZW5DYW52YXMud2lkdGgsIHcpO1xuICAgICAgdGhpcy5zaGVlbkNhbnZhcy5oZWlnaHQgPSBNYXRoLm1heCh0aGlzLnNoZWVuQ2FudmFzLmhlaWdodCwgaCk7XG4gICAgfVxuXG4gICAgY29uc3Qgc2N0eCA9IHRoaXMuc2hlZW5DdHg7XG4gICAgc2N0eC5jbGVhclJlY3QoMCwgMCwgdywgaCk7XG5cbiAgICAvLyBEcmF3IGRpYWdvbmFsIGJyaWdodCB3YXJtLWdvbGQgYmFuZCBzd2VlcGluZyBmcm9tIHRvcC1sZWZ0IHRvIGJvdHRvbS1yaWdodFxuICAgIGNvbnN0IHN3ZWVwUG9zID0gLTAuMzUgKyBwcm9ncmVzcyAqIDEuNztcbiAgICBjb25zdCBjeCA9IHcgKiBzd2VlcFBvcztcbiAgICBjb25zdCBjeSA9IGggKiBzd2VlcFBvcyAqIDAuNztcbiAgICBjb25zdCBiYW5kV2lkdGggPSBNYXRoLm1heCgyNCwgdyAqIDAuMjQpO1xuXG4gICAgY29uc3QgZ3JhZCA9IHNjdHguY3JlYXRlTGluZWFyR3JhZGllbnQoY3ggLSBiYW5kV2lkdGgsIGN5IC0gYmFuZFdpZHRoICogMC42LCBjeCArIGJhbmRXaWR0aCwgY3kgKyBiYW5kV2lkdGggKiAwLjYpO1xuICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAsICdyZ2JhKDI1NSwgMjQ4LCAyMTAsIDApJyk7XG4gICAgZ3JhZC5hZGRDb2xvclN0b3AoMC40NSwgYHJnYmEoMjU1LCAyNDUsIDE5OCwgJHsoaW50ZW5zaXR5ICogMC44NSkudG9GaXhlZCgzKX0pYCk7XG4gICAgZ3JhZC5hZGRDb2xvclN0b3AoMC41LCBgcmdiYSgyNTUsIDI1MywgMjM0LCAke2ludGVuc2l0eS50b0ZpeGVkKDMpfSlgKTtcbiAgICBncmFkLmFkZENvbG9yU3RvcCgwLjU1LCBgcmdiYSgyNTUsIDI0NSwgMTk4LCAkeyhpbnRlbnNpdHkgKiAwLjg1KS50b0ZpeGVkKDMpfSlgKTtcbiAgICBncmFkLmFkZENvbG9yU3RvcCgxLCAncmdiYSgyNTUsIDI0OCwgMjEwLCAwKScpO1xuXG4gICAgc2N0eC5nbG9iYWxDb21wb3NpdGVPcGVyYXRpb24gPSAnc291cmNlLW92ZXInO1xuICAgIHNjdHguZmlsbFN0eWxlID0gZ3JhZDtcbiAgICBzY3R4LmZpbGxSZWN0KDAsIDAsIHcsIGgpO1xuXG4gICAgLy8gTWFzayBzdHJpY3RseSB0byB0aGUgZ29sZC9icmFzcyBhbHBoYSBzaWxob3VldHRlXG4gICAgc2N0eC5nbG9iYWxDb21wb3NpdGVPcGVyYXRpb24gPSAnZGVzdGluYXRpb24taW4nO1xuICAgIHNjdHguZHJhd0ltYWdlKG1hc2tJbWcsIDAsIDApO1xuICAgIHNjdHguZ2xvYmFsQ29tcG9zaXRlT3BlcmF0aW9uID0gJ3NvdXJjZS1vdmVyJztcblxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4Lmdsb2JhbENvbXBvc2l0ZU9wZXJhdGlvbiA9ICdsaWdodGVyJztcbiAgICBjdHguZHJhd0ltYWdlKHRoaXMuc2hlZW5DYW52YXMsIDAsIDAsIHcsIGgsIG1hc2tMYXllci54ICsgZHgsIG1hc2tMYXllci55ICsgZHksIHcsIGgpO1xuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH1cbn1cbiIsICJpbXBvcnQgeyBSb3lhbEF1ZGlvIH0gZnJvbSAnLi9hdWRpbyc7XG5pbXBvcnQgeyBSb3lhbFByb2Nlc3Npb25TY2VuZSB9IGZyb20gJy4vc2NlbmUnO1xuaW1wb3J0IHR5cGUgeyBHYW1lU3RhdGUsIFNjZW5lTWFuaWZlc3QgfSBmcm9tICcuL3R5cGVzJztcblxuZnVuY3Rpb24gbG9hZEltYWdlKHNyYzogc3RyaW5nKTogUHJvbWlzZTxIVE1MSW1hZ2VFbGVtZW50PiB7XG4gIHJldHVybiBuZXcgUHJvbWlzZSgocmVzb2x2ZSwgcmVqZWN0KSA9PiB7XG4gICAgY29uc3QgaW1nID0gbmV3IEltYWdlKCk7XG4gICAgaW1nLm9ubG9hZCA9ICgpID0+IHJlc29sdmUoaW1nKTtcbiAgICBpbWcub25lcnJvciA9ICgpID0+IHJlamVjdChuZXcgRXJyb3IoYEZhaWxlZCB0byBsb2FkIGltYWdlOiAke3NyY31gKSk7XG4gICAgaW1nLnNyYyA9IHNyYztcbiAgfSk7XG59XG5cbmZ1bmN0aW9uIGNvbGxlY3RNYW5pZmVzdEZpbGVzKG1hbmlmZXN0OiBTY2VuZU1hbmlmZXN0KTogc3RyaW5nW10ge1xuICBjb25zdCBmaWxlcyA9IG5ldyBTZXQ8c3RyaW5nPigpO1xuICBmaWxlcy5hZGQobWFuaWZlc3QudmluZS5zdGVtLmZpbGUpO1xuICBmaWxlcy5hZGQobWFuaWZlc3QudmluZS5ncm93dGhNYXApO1xuICBmb3IgKGNvbnN0IGZsIG9mIG1hbmlmZXN0LnZpbmUuZmxvd2VycykgZmlsZXMuYWRkKGZsLmZpbGUpO1xuXG4gIGZpbGVzLmFkZChtYW5pZmVzdC5jZW50ZXIua2FsYXNoLmZpbGUpO1xuICBmaWxlcy5hZGQobWFuaWZlc3QuY2VudGVyLmthbGFzaEdvbGQuZmlsZSk7XG4gIGZpbGVzLmFkZChtYW5pZmVzdC5jZW50ZXIubGVhZkxlZnQuZmlsZSk7XG4gIGZpbGVzLmFkZChtYW5pZmVzdC5jZW50ZXIubGVhZlJpZ2h0LmZpbGUpO1xuICBmaWxlcy5hZGQobWFuaWZlc3QuY2VudGVyLmNhbHl4LmZpbGUpO1xuICBmb3IgKGNvbnN0IHAgb2YgbWFuaWZlc3QuY2VudGVyLnBldGFscykgZmlsZXMuYWRkKHAuZmlsZSk7XG5cbiAgZm9yIChjb25zdCBzaWRlIG9mIFsnbGVmdCcsICdyaWdodCddIGFzIGNvbnN0KSB7XG4gICAgY29uc3QgZWwgPSBtYW5pZmVzdC5lbGVwaGFudHNbc2lkZV07XG4gICAgZmlsZXMuYWRkKGVsLmJvZHkuZmlsZSk7XG4gICAgZmlsZXMuYWRkKGVsLmdvbGRNYXNrLmZpbGUpO1xuICAgIGZpbGVzLmFkZChlbC5lYXIuZmlsZSk7XG4gICAgZmlsZXMuYWRkKGVsLnRhaWwuZmlsZSk7XG4gICAgZmlsZXMuYWRkKGVsLnRhc3NlbHMuZWFyLmZpbGUpO1xuICAgIGZpbGVzLmFkZChlbC50YXNzZWxzLm5lY2suZmlsZSk7XG4gICAgZmlsZXMuYWRkKGVsLnRhc3NlbHMuY2xvdGguZmlsZSk7XG4gICAgZmlsZXMuYWRkKGVsLmxlZ3MuYmFja091dGVyLmZpbGUpO1xuICAgIGZpbGVzLmFkZChlbC5sZWdzLmJhY2tJbm5lci5maWxlKTtcbiAgICBmaWxlcy5hZGQoZWwubGVncy5mcm9udElubmVyLmZpbGUpO1xuICAgIGZpbGVzLmFkZChlbC5sZWdzLmZyb250T3V0ZXIuZmlsZSk7XG4gIH1cbiAgcmV0dXJuIEFycmF5LmZyb20oZmlsZXMpO1xufVxuXG5hc3luYyBmdW5jdGlvbiBib290c3RyYXAoKTogUHJvbWlzZTx2b2lkPiB7XG4gIGNvbnN0IGNhbnZhcyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdzdGFnZS1jYW52YXMnKSBhcyBIVE1MQ2FudmFzRWxlbWVudDtcbiAgY29uc3QgY3R4ID0gY2FudmFzLmdldENvbnRleHQoJzJkJyk7XG4gIGlmICghY3R4KSByZXR1cm47XG5cbiAgY29uc3QgYnRuUmVwbGF5ID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1yZXBsYXknKSBhcyBIVE1MQnV0dG9uRWxlbWVudCB8IG51bGw7XG4gIGNvbnN0IGJ0bkF1ZGlvID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2J0bi1hdWRpbycpIGFzIEhUTUxCdXR0b25FbGVtZW50IHwgbnVsbDtcbiAgY29uc3QgaWNvbk9uID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2ljb24tc291bmQtb24nKSBhcyBTVkdFbGVtZW50IHwgbnVsbDtcbiAgY29uc3QgaWNvbk9mZiA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdpY29uLXNvdW5kLW9mZicpIGFzIFNWR0VsZW1lbnQgfCBudWxsO1xuICBjb25zdCBhdWRpb0xhYmVsID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2F1ZGlvLWxhYmVsJykgYXMgSFRNTFNwYW5FbGVtZW50IHwgbnVsbDtcblxuICBjb25zdCBhdWRpbyA9IG5ldyBSb3lhbEF1ZGlvKCk7XG4gIGNvbnN0IGF1ZGlvSW5pdFByb21pc2UgPSBhdWRpby5pbml0KCk7XG5cbiAgY29uc3Qgc3RhdGU6IEdhbWVTdGF0ZSA9IHtcbiAgICBzY3JlZW46ICdwbGF5aW5nJyxcbiAgICBwaGFzZTogJ3BoYXNlMV9mb3VuZGF0aW9uJyxcbiAgICBlbGFwc2VkOiAwLFxuICAgIHNjb3JlOiAwLFxuICAgIGxpdmVzOiAxLFxuICAgIG11dGVkOiBhdWRpby5pc011dGVkKCksXG4gICAgcmVhZHk6IGZhbHNlLFxuICAgIHBsYXllcjogeyB4OiA0MjYuNSwgeTogMTI1LjUgfSxcbiAgfTtcblxuICBsZXQgdmlld1cgPSB3aW5kb3cuaW5uZXJXaWR0aDtcbiAgbGV0IHZpZXdIID0gd2luZG93LmlubmVySGVpZ2h0O1xuICBsZXQgZHByID0gTWF0aC5taW4od2luZG93LmRldmljZVBpeGVsUmF0aW8gfHwgMSwgMik7XG5cbiAgZnVuY3Rpb24gcmVzaXplKCk6IHZvaWQge1xuICAgIHZpZXdXID0gd2luZG93LmlubmVyV2lkdGg7XG4gICAgdmlld0ggPSB3aW5kb3cuaW5uZXJIZWlnaHQ7XG4gICAgZHByID0gTWF0aC5taW4od2luZG93LmRldmljZVBpeGVsUmF0aW8gfHwgMSwgMik7XG4gICAgY2FudmFzLndpZHRoID0gTWF0aC5tYXgoMSwgTWF0aC5yb3VuZCh2aWV3VyAqIGRwcikpO1xuICAgIGNhbnZhcy5oZWlnaHQgPSBNYXRoLm1heCgxLCBNYXRoLnJvdW5kKHZpZXdIICogZHByKSk7XG4gICAgY2FudmFzLnN0eWxlLndpZHRoID0gYCR7dmlld1d9cHhgO1xuICAgIGNhbnZhcy5zdHlsZS5oZWlnaHQgPSBgJHt2aWV3SH1weGA7XG4gIH1cbiAgcmVzaXplKCk7XG4gIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdyZXNpemUnLCByZXNpemUpO1xuXG4gIGZ1bmN0aW9uIHN5bmNBdWRpb1VJKCk6IHZvaWQge1xuICAgIGNvbnN0IG11dGVkID0gYXVkaW8uaXNNdXRlZCgpO1xuICAgIHN0YXRlLm11dGVkID0gbXV0ZWQ7XG4gICAgaWYgKGljb25PbikgaWNvbk9uLnN0eWxlLmRpc3BsYXkgPSBtdXRlZCA/ICdub25lJyA6ICdibG9jayc7XG4gICAgaWYgKGljb25PZmYpIGljb25PZmYuc3R5bGUuZGlzcGxheSA9IG11dGVkID8gJ2Jsb2NrJyA6ICdub25lJztcbiAgICBpZiAoYXVkaW9MYWJlbCkgYXVkaW9MYWJlbC50ZXh0Q29udGVudCA9IG11dGVkID8gJ011dGVkJyA6ICdTb3VuZCc7XG4gICAgaWYgKGJ0bkF1ZGlvKSBidG5BdWRpby5zZXRBdHRyaWJ1dGUoJ2FyaWEtcHJlc3NlZCcsIFN0cmluZyhtdXRlZCkpO1xuICB9XG4gIHN5bmNBdWRpb1VJKCk7XG5cbiAgLy8gTG9hZCBtYW5pZmVzdCArIGFsbCBleHRyYWN0ZWQgd2F0ZXJjb2xvciBsYXllciBQTkdzIGluIHBhcmFsbGVsXG4gIGNvbnN0IHJlc3AgPSBhd2FpdCBmZXRjaCgnYXNzZXRzL2xheWVycy9tYW5pZmVzdC5qc29uJyk7XG4gIGNvbnN0IG1hbmlmZXN0ID0gKGF3YWl0IHJlc3AuanNvbigpKSBhcyBTY2VuZU1hbmlmZXN0O1xuICBjb25zdCBmaWxlUGF0aHMgPSBjb2xsZWN0TWFuaWZlc3RGaWxlcyhtYW5pZmVzdCk7XG4gIGNvbnN0IGxvYWRlZEltYWdlcyA9IGF3YWl0IFByb21pc2UuYWxsKGZpbGVQYXRocy5tYXAoYXN5bmMgKGYpID0+IFtmLCBhd2FpdCBsb2FkSW1hZ2UoZildIGFzIGNvbnN0KSk7XG4gIGNvbnN0IGltYWdlTWFwID0gbmV3IE1hcDxzdHJpbmcsIEhUTUxJbWFnZUVsZW1lbnQ+KGxvYWRlZEltYWdlcyk7XG5cbiAgYXdhaXQgYXVkaW9Jbml0UHJvbWlzZTtcblxuICBjb25zdCBzY2VuZSA9IG5ldyBSb3lhbFByb2Nlc3Npb25TY2VuZShtYW5pZmVzdCwgaW1hZ2VNYXAsIGF1ZGlvKTtcbiAgc3RhdGUucmVhZHkgPSB0cnVlO1xuXG4gIGxldCBwYXVzZWQgPSBmYWxzZTtcbiAgbGV0IGxhc3RUcyA9IHBlcmZvcm1hbmNlLm5vdygpO1xuXG4gIGZ1bmN0aW9uIHJlbmRlckZyYW1lKCk6IHZvaWQge1xuICAgIGN0eCEuc2F2ZSgpO1xuICAgIGN0eCEuc2V0VHJhbnNmb3JtKGRwciwgMCwgMCwgZHByLCAwLCAwKTtcbiAgICBzY2VuZS5yZW5kZXIoY3R4ISwgdmlld1csIHZpZXdIKTtcbiAgICBjdHghLnJlc3RvcmUoKTtcbiAgfVxuXG4gIGZ1bmN0aW9uIHN0ZXBTaW0oc2Vjb25kczogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3Qgc3RlcCA9IDEgLyA2MDtcbiAgICBsZXQgcmVtYWluaW5nID0gTWF0aC5tYXgoMCwgc2Vjb25kcyk7XG4gICAgd2hpbGUgKHJlbWFpbmluZyA+IDAuMDAwMSkge1xuICAgICAgY29uc3QgZHQgPSBNYXRoLm1pbihzdGVwLCByZW1haW5pbmcpO1xuICAgICAgc2NlbmUudXBkYXRlKGR0KTtcbiAgICAgIHJlbWFpbmluZyAtPSBkdDtcbiAgICB9XG4gICAgc3RhdGUuZWxhcHNlZCA9IE51bWJlcihzY2VuZS5lbGFwc2VkLnRvRml4ZWQoMykpO1xuICAgIHN0YXRlLnBoYXNlID0gc2NlbmUuZ2V0UGhhc2UoKTtcbiAgICByZW5kZXJGcmFtZSgpO1xuICB9XG5cbiAgZnVuY3Rpb24gcmVwbGF5KCk6IHZvaWQge1xuICAgIGF1ZGlvLnVubG9ja0FuZFN0YXJ0QmdtKCk7XG4gICAgc2NlbmUucmVzZXQoKTtcbiAgICBzdGF0ZS5lbGFwc2VkID0gMDtcbiAgICBzdGF0ZS5waGFzZSA9ICdwaGFzZTFfZm91bmRhdGlvbic7XG4gICAgcmVuZGVyRnJhbWUoKTtcbiAgfVxuXG4gIC8vIEZpcnN0IHVzZXIgZ2VzdHVyZSB1bmxvY2tzIFdlYkF1ZGlvICsgc3RhcnRzIGdlbnRsZSBjbGFzc2ljYWwgYW1iaWVudCBtdXNpY1xuICBjb25zdCBvbkZpcnN0R2VzdHVyZSA9ICgpID0+IHtcbiAgICBhdWRpby51bmxvY2tBbmRTdGFydEJnbSgpO1xuICAgIHN5bmNBdWRpb1VJKCk7XG4gIH07XG4gIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdwb2ludGVyZG93bicsIG9uRmlyc3RHZXN0dXJlLCB7IG9uY2U6IHRydWUgfSk7XG4gIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdrZXlkb3duJywgb25GaXJzdEdlc3R1cmUsIHsgb25jZTogdHJ1ZSB9KTtcblxuICAvLyBJbnRlcmFjdGl2ZSB0YXAvY2xpY2sgb24gY2FudmFzIHNwYXducyBhIGdlbnRsZSByb3NlIHBldGFsICYgZ29sZCBzaGltbWVyIGJsZXNzaW5nXG4gIGNhbnZhcy5hZGRFdmVudExpc3RlbmVyKCdwb2ludGVyZG93bicsIChldikgPT4ge1xuICAgIGF1ZGlvLnVubG9ja0FuZFN0YXJ0QmdtKCk7XG4gICAgc3luY0F1ZGlvVUkoKTtcbiAgICBzY2VuZS50cmlnZ2VyQmxlc3NpbmdBdChldi5jbGllbnRYLCBldi5jbGllbnRZKTtcbiAgICBzdGF0ZS5zY29yZSArPSAxO1xuICB9KTtcblxuICAvLyBLZXlib2FyZCBzaG9ydGN1dHM6IFIgdG8gcmVwbGF5LCBNIHRvIHRvZ2dsZSBtdXRlXG4gIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdrZXlkb3duJywgKGV2KSA9PiB7XG4gICAgaWYgKGV2LmtleSA9PT0gJ3InIHx8IGV2LmtleSA9PT0gJ1InKSB7XG4gICAgICByZXBsYXkoKTtcbiAgICB9IGVsc2UgaWYgKGV2LmtleSA9PT0gJ20nIHx8IGV2LmtleSA9PT0gJ00nKSB7XG4gICAgICBhdWRpby50b2dnbGVNdXRlKCk7XG4gICAgICBzeW5jQXVkaW9VSSgpO1xuICAgIH1cbiAgfSk7XG5cbiAgYnRuUmVwbGF5Py5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsIChldikgPT4ge1xuICAgIGV2LnN0b3BQcm9wYWdhdGlvbigpO1xuICAgIHJlcGxheSgpO1xuICB9KTtcblxuICBidG5BdWRpbz8uYWRkRXZlbnRMaXN0ZW5lcignY2xpY2snLCAoZXYpID0+IHtcbiAgICBldi5zdG9wUHJvcGFnYXRpb24oKTtcbiAgICBhdWRpby50b2dnbGVNdXRlKCk7XG4gICAgc3luY0F1ZGlvVUkoKTtcbiAgfSk7XG5cbiAgLy8gRXhwb3NlIGRldGVybWluaXN0aWMgaGFuZGxlIG9uIHdpbmRvdy5nYW1lXG4gIHdpbmRvdy5nYW1lID0ge1xuICAgIHN0YXRlLFxuICAgIHNpbShzZWNvbmRzOiBudW1iZXIpIHtcbiAgICAgIHN0ZXBTaW0oc2Vjb25kcyk7XG4gICAgfSxcbiAgICBzZWVrKHNlY29uZHM6IG51bWJlcikge1xuICAgICAgc2NlbmUucmVzZXQoKTtcbiAgICAgIHN0ZXBTaW0oc2Vjb25kcyk7XG4gICAgfSxcbiAgICByZXBsYXksXG4gICAgcGF1c2UoKSB7XG4gICAgICBwYXVzZWQgPSB0cnVlO1xuICAgIH0sXG4gICAgcmVzdW1lKCkge1xuICAgICAgcGF1c2VkID0gZmFsc2U7XG4gICAgICBsYXN0VHMgPSBwZXJmb3JtYW5jZS5ub3coKTtcbiAgICB9LFxuICAgIHRvZ2dsZU11dGUoKSB7XG4gICAgICBjb25zdCBtID0gYXVkaW8udG9nZ2xlTXV0ZSgpO1xuICAgICAgc3luY0F1ZGlvVUkoKTtcbiAgICAgIHJldHVybiBtO1xuICAgIH0sXG4gIH07XG5cbiAgZnVuY3Rpb24gdGljayh0czogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgZHQgPSBNYXRoLm1pbigwLjA1LCBNYXRoLm1heCgwLCAodHMgLSBsYXN0VHMpIC8gMTAwMCkpO1xuICAgIGxhc3RUcyA9IHRzO1xuICAgIGlmICghcGF1c2VkKSB7XG4gICAgICBzY2VuZS51cGRhdGUoZHQpO1xuICAgICAgc3RhdGUuZWxhcHNlZCA9IE51bWJlcihzY2VuZS5lbGFwc2VkLnRvRml4ZWQoMykpO1xuICAgICAgc3RhdGUucGhhc2UgPSBzY2VuZS5nZXRQaGFzZSgpO1xuICAgICAgcmVuZGVyRnJhbWUoKTtcbiAgICB9XG4gICAgcmVxdWVzdEFuaW1hdGlvbkZyYW1lKHRpY2spO1xuICB9XG5cbiAgcmVuZGVyRnJhbWUoKTtcbiAgcmVxdWVzdEFuaW1hdGlvbkZyYW1lKHRpY2spO1xufVxuXG5ib290c3RyYXAoKS5jYXRjaCgoZXJyKSA9PiB7XG4gIGNvbnNvbGUuZXJyb3IoJ0ZhaWxlZCB0byBib290c3RyYXAgUm95YWwgUmFqYXN0aGFuaSBQcm9jZXNzaW9uOicsIGVycik7XG59KTtcbiJdLAogICJtYXBwaW5ncyI6ICI7O0FBNERBLE1BQU0sMEJBQTBCO0FBR2hDLE1BQU0sbUJBQW1CLG9CQUFJLFFBQTJCO0FBRXhELFdBQVMsZ0JBQThDO0FBQ3JELFdBQVEsV0FBK0M7QUFBQSxFQUN6RDtBQUVBLFdBQVMsZ0JBQ1AsU0FDQSxJQUNZO0FBQ1osUUFBSSxpQkFBaUIsSUFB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
