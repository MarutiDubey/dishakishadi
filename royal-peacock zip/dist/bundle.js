(() => {
  // src/peacockLayers.ts
  var SRC_W = 312;
  var SRC_H = 235;
  var BRANCH_LEFT_PIVOT = { x: 24, y: 198 };
  var BRANCH_PERCH_PIVOT = { x: 138, y: 142 };
  var CLAW_ANCHOR = { x: 186, y: 140 };
  var HIP_PIVOT = { x: 184, y: 116 };
  var CHEST_CENTER = { x: 206, y: 86 };
  var WING_PIVOT = { x: 204, y: 74 };
  var NECK_PIVOT = { x: 227, y: 64 };
  var HEAD_PIVOT = { x: 232, y: 32 };
  var EYE_CENTER = { x: 242.5, y: 28 };
  var KALGI_PIVOT = { x: 232, y: 22 };
  var TAIL_PIVOT = { x: 160, y: 106 };
  var TAIL_TIP = { x: 38, y: 228 };
  var TAIL_ANGLE = Math.atan2(TAIL_TIP.y - TAIL_PIVOT.y, TAIL_TIP.x - TAIL_PIVOT.x);
  var TAIL_LENGTH = Math.hypot(TAIL_TIP.x - TAIL_PIVOT.x, TAIL_TIP.y - TAIL_PIVOT.y);
  var TAIL_ALIGNED_W = 208;
  var TAIL_ALIGNED_H = 104;
  var TAIL_LOCAL_ORIGIN = { x: 16, y: 52 };
  var LAYER_FILES = {
    branchLeft: "assets/layers/branch_left.webp",
    branchPerch: "assets/layers/branch_perch.webp",
    tail: "assets/layers/tail.webp",
    legs: "assets/layers/legs.webp",
    body: "assets/layers/body.webp",
    wing: "assets/layers/wing.webp",
    neck: "assets/layers/neck.webp",
    head: "assets/layers/head.webp",
    kalgi: "assets/layers/kalgi.webp"
  };
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load layer: ${src}`));
      img.src = src;
    });
  }
  function createCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    return [c, ctx];
  }
  async function loadPeacockRig() {
    const keys = Object.keys(LAYER_FILES);
    const loaded = await Promise.all(keys.map((k) => loadImage(LAYER_FILES[k])));
    const imgs = {};
    keys.forEach((k, idx) => {
      imgs[k] = loaded[idx];
    });
    const [tailAlignedCanvas, tailCtx] = createCanvas(TAIL_ALIGNED_W, TAIL_ALIGNED_H);
    tailCtx.save();
    tailCtx.translate(TAIL_LOCAL_ORIGIN.x, TAIL_LOCAL_ORIGIN.y);
    tailCtx.rotate(-TAIL_ANGLE);
    tailCtx.translate(-TAIL_PIVOT.x, -TAIL_PIVOT.y);
    tailCtx.drawImage(imgs.tail, 0, 0, SRC_W, SRC_H);
    tailCtx.restore();
    tailCtx.save();
    tailCtx.globalCompositeOperation = "destination-in";
    const rumpFade = tailCtx.createLinearGradient(4, 0, 20, 0);
    rumpFade.addColorStop(0, "rgba(0,0,0,0)");
    rumpFade.addColorStop(1, "rgba(0,0,0,1)");
    tailCtx.fillStyle = rumpFade;
    tailCtx.fillRect(0, 0, TAIL_ALIGNED_W, TAIL_ALIGNED_H);
    tailCtx.restore();
    const [backWingCanvas, bwCtx] = createCanvas(SRC_W, SRC_H);
    bwCtx.drawImage(imgs.wing, 0, 0, SRC_W, SRC_H);
    bwCtx.globalCompositeOperation = "source-atop";
    bwCtx.fillStyle = "rgba(28, 46, 68, 0.38)";
    bwCtx.fillRect(0, 0, SRC_W, SRC_H);
    bwCtx.globalCompositeOperation = "source-over";
    return {
      sourceWidth: SRC_W,
      sourceHeight: SRC_H,
      branchLeft: imgs.branchLeft,
      branchPerch: imgs.branchPerch,
      legs: imgs.legs,
      body: imgs.body,
      wing: imgs.wing,
      backWingCanvas,
      neck: imgs.neck,
      head: imgs.head,
      kalgi: imgs.kalgi,
      tailAlignedCanvas,
      branchLeftPivot: BRANCH_LEFT_PIVOT,
      branchPerchPivot: BRANCH_PERCH_PIVOT,
      clawAnchor: CLAW_ANCHOR,
      hipPivot: HIP_PIVOT,
      chestCenter: CHEST_CENTER,
      wingPivot: WING_PIVOT,
      neckPivot: NECK_PIVOT,
      headPivot: HEAD_PIVOT,
      eyeCenter: EYE_CENTER,
      kalgiPivot: KALGI_PIVOT,
      tailPivot: TAIL_PIVOT,
      tailAngle: TAIL_ANGLE,
      tailLocalOrigin: TAIL_LOCAL_ORIGIN,
      tailLength: TAIL_LENGTH
    };
  }

  // src/petals.ts
  var FLOWER_ANCHORS = [
    // branch_left.webp blossoms
    { branch: "left", x: 100, y: 38 },
    { branch: "left", x: 132, y: 54 },
    { branch: "left", x: 102, y: 90 },
    { branch: "left", x: 42, y: 114 },
    // branch_perch.webp blossoms
    { branch: "perch", x: 240, y: 136 },
    { branch: "perch", x: 190, y: 174 },
    { branch: "perch", x: 294, y: 196 }
  ];
  var PETAL_PALETTES = [
    {
      base: "#f6d2ca",
      mid: "#e4837d",
      tip: "#cc5d59",
      edge: "rgba(182, 74, 72, 0.36)"
    },
    {
      base: "#f9ded7",
      mid: "#ec9b95",
      tip: "#d6716d",
      edge: "rgba(196, 92, 88, 0.32)"
    },
    {
      base: "#f2c3ba",
      mid: "#d96e6a",
      tip: "#bd504e",
      edge: "rgba(166, 62, 60, 0.36)"
    }
  ];
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  function rotatePoint(p, pivot, angle) {
    const dx = p.x - pivot.x;
    const dy = p.y - pivot.y;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return {
      x: pivot.x + dx * c - dy * s,
      y: pivot.y + dx * s + dy * c
    };
  }
  function createFallingPetals() {
    const rand = mulberry32(20261228);
    const petals = [];
    const createForSide = (side) => {
      const anchorOrder = side === -1 ? [0, 3, 4, 5, 1, 6] : [0, 4, 3, 6, 2, 5];
      for (let i = 0; i < anchorOrder.length; i++) {
        const anchor = FLOWER_ANCHORS[anchorOrder[i]];
        const duration = 5.4 + rand() * 2.4;
        const restGap = 2 + rand() * 3;
        const period = duration + restGap;
        const phaseOffset = i / anchorOrder.length * period + (side === 1 ? 1.35 : 0.25) + rand() * 0.9;
        const maxSafeFall = Math.max(46, Math.min(96, 252 - anchor.y));
        petals.push({
          side,
          anchor,
          offsetX: (rand() - 0.5) * 9,
          offsetY: (rand() - 0.5) * 6 + 2,
          period,
          duration,
          phaseOffset,
          fallDist: maxSafeFall * (0.68 + rand() * 0.28),
          windDriftX: (rand() - 0.32) * 26,
          flutterAmp: 5.5 + rand() * 5.5,
          flutterFreq: 1.55 + rand() * 0.95,
          baseAngle: rand() * Math.PI * 2,
          spinSpeed: (rand() < 0.5 ? -1 : 1) * (0.35 + rand() * 0.45),
          tumbleFreq: 1.3 + rand() * 0.9,
          length: 8.8 + rand() * 3.2,
          width: 5 + rand() * 1.9,
          maxAlpha: 0.86 + rand() * 0.12,
          paletteIdx: Math.floor(rand() * PETAL_PALETTES.length)
        });
      }
    };
    createForSide(-1);
    createForSide(1);
    return petals;
  }
  function drawWatercolorPetalShape(ctx, length, width, palette, alpha) {
    const hl = length * 0.5;
    const hw = width * 0.5;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.beginPath();
    ctx.moveTo(-hl, 0);
    ctx.bezierCurveTo(-hl * 0.55, -hw * 1.15, hl * 0.35, -hw * 1.2, hl * 0.92, -hw * 0.25);
    ctx.quadraticCurveTo(hl * 1.06, 0, hl * 0.92, hw * 0.25);
    ctx.bezierCurveTo(hl * 0.35, hw * 1.2, -hl * 0.55, hw * 1.15, -hl, 0);
    ctx.closePath();
    const grad = ctx.createLinearGradient(-hl, 0, hl, 0);
    grad.addColorStop(0, palette.base);
    grad.addColorStop(0.45, palette.mid);
    grad.addColorStop(1, palette.tip);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = palette.edge;
    ctx.lineWidth = 0.65;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-hl * 0.65, 0);
    ctx.quadraticCurveTo(0, -hw * 0.12, hl * 0.55, 0);
    ctx.strokeStyle = "rgba(255, 240, 236, 0.45)";
    ctx.lineWidth = 0.55;
    ctx.stroke();
    ctx.restore();
  }
  function drawFallingPetals(ctx, petals, t, pairHalfWidth, pairHeight, branchLeftPivot, branchPerchPivot, getBranchSwayAt) {
    ctx.save();
    for (const p of petals) {
      const cycleTime = t + p.phaseOffset;
      const cycleIndex = Math.floor(cycleTime / p.period);
      const localAge = cycleTime - cycleIndex * p.period;
      if (localAge < 0 || localAge > p.duration) continue;
      const u = localAge / p.duration;
      const spawnTime = Math.max(0, t - localAge);
      const cycleJitter = Math.sin(cycleIndex * 2.39996 + p.phaseOffset);
      const cycleJitter2 = Math.cos(cycleIndex * 1.61803 + p.phaseOffset * 0.7);
      const swayAtSpawn = getBranchSwayAt(p.side, spawnTime);
      const pivot = p.anchor.branch === "left" ? branchLeftPivot : branchPerchPivot;
      const branchAngle = p.anchor.branch === "left" ? swayAtSpawn.branchLeftAngle : swayAtSpawn.branchPerchAngle;
      const rawOrigin = {
        x: p.anchor.x + p.offsetX + cycleJitter * 3.2,
        y: p.anchor.y + p.offsetY + cycleJitter2 * 2.2
      };
      const origin = rotatePoint(rawOrigin, pivot, branchAngle);
      const fallCurve = Math.pow(u, 1.12);
      const flutterPhase = localAge * p.flutterFreq + p.phaseOffset + cycleJitter * 1.4;
      const flutterEnvelope = clamp01(u / 0.18);
      const flutterX = Math.sin(flutterPhase) * p.flutterAmp * flutterEnvelope;
      const flutterLiftY = -Math.abs(Math.cos(flutterPhase)) * 1.6 * flutterEnvelope;
      const srcX = origin.x + p.windDriftX * u + flutterX + cycleJitter2 * 5 * u;
      const srcY = origin.y + p.fallDist * fallCurve + flutterLiftY;
      const fadeIn = clamp01(u / 0.12);
      const fadeOut = clamp01((1 - u) / 0.3);
      const alpha = p.maxAlpha * fadeIn * fadeOut * fadeOut;
      if (alpha <= 0.015) continue;
      const bx = p.side === -1 ? srcX - pairHalfWidth : pairHalfWidth - srcX;
      const by = srcY - pairHeight * 0.5;
      const tiltFromFlutter = Math.cos(flutterPhase) * 0.42;
      const angle = (p.baseAngle + localAge * p.spinSpeed + tiltFromFlutter + cycleJitter * 0.8) * (p.side === 1 ? -1 : 1);
      const tumbleScaleY = 0.64 + 0.36 * Math.cos(localAge * p.tumbleFreq + p.phaseOffset);
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(angle);
      ctx.scale(1, tumbleScaleY);
      drawWatercolorPetalShape(ctx, p.length, p.width, PETAL_PALETTES[p.paletteIdx], alpha);
      ctx.restore();
    }
    ctx.restore();
  }

  // src/shimmer.ts
  var ANTIQUE_GOLD_RGB = "212, 175, 55";
  var WARM_GOLD_HIGHLIGHT_RGB = "246, 224, 152";
  var OCELLUS_GLINTS = [
    { x: 132, y: 122, radius: 5.5, phase: 0.1 },
    { x: 112, y: 142, radius: 6.2, phase: 0.9 },
    { x: 138, y: 141, radius: 5.2, phase: 1.5 },
    { x: 92, y: 162, radius: 6.6, phase: 2.2 },
    { x: 118, y: 164, radius: 5.8, phase: 2.9 },
    { x: 71, y: 184, radius: 7, phase: 3.6 },
    { x: 96, y: 188, radius: 6.4, phase: 4.4 },
    { x: 64, y: 206, radius: 6, phase: 5.1 }
  ];
  function mulberry322(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function createShimmerMotes() {
    const rand = mulberry322(20261225);
    const motes = [];
    const createForSide = (side) => {
      for (let i = 0; i < 9; i++) {
        const t = i / 8;
        const spineX = 144 - t * 98;
        const spineY = 114 + t * 106;
        const spreadX = (rand() - 0.5) * 42;
        const spreadY = (rand() - 0.5) * 30;
        motes.push({
          side,
          baseX: spineX + spreadX,
          baseY: spineY + spreadY,
          driftX: 3 + rand() * 5,
          driftY: 4.5 + rand() * 7,
          speed: 0.45 + rand() * 0.45,
          phase: rand() * Math.PI * 2,
          radius: 1 + rand() * 1.15,
          maxAlpha: 0.46 + rand() * 0.34,
          isStar: i % 2 === 0
        });
      }
    };
    createForSide(-1);
    createForSide(1);
    return motes;
  }
  function drawShimmerMote(ctx, x, y, radius, alpha, isStar) {
    if (alpha <= 0.015) return;
    const haloR = radius * 2.8;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, haloR);
    grad.addColorStop(0, `rgba(${ANTIQUE_GOLD_RGB}, ${(alpha * 0.92).toFixed(3)})`);
    grad.addColorStop(0.4, `rgba(${ANTIQUE_GOLD_RGB}, ${(alpha * 0.42).toFixed(3)})`);
    grad.addColorStop(1, `rgba(${ANTIQUE_GOLD_RGB}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, haloR, 0, Math.PI * 2);
    ctx.fill();
    if (isStar) {
      const arm = radius * 2.3;
      const core = radius * 0.3;
      ctx.fillStyle = `rgba(${ANTIQUE_GOLD_RGB}, ${(alpha * 0.9).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(x, y - arm);
      ctx.quadraticCurveTo(x + core, y - core, x + arm, y);
      ctx.quadraticCurveTo(x + core, y + core, x, y + arm);
      ctx.quadraticCurveTo(x - core, y + core, x - arm, y);
      ctx.quadraticCurveTo(x - core, y - core, x, y - arm);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = `rgba(${WARM_GOLD_HIGHLIGHT_RGB}, ${(alpha * 0.82).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // src/renderer.ts
  var PAIR_HALF_WIDTH = 324;
  var PAIR_WIDTH = PAIR_HALF_WIDTH * 2;
  var PAIR_HEIGHT = 235;
  var PAD_X = 22;
  var PAD_TOP = 36;
  var PAD_BOTTOM = 26;
  var TAIL_STRIPS = 32;
  var LEFT_FLY_START = 0;
  var RIGHT_FLY_START = 0.7;
  var FLY_DURATION = 1.65;
  var LEFT_FLARE_START = 2.5;
  var RIGHT_FLARE_START = 2.7;
  var FLARE_DURATION = 1.85;
  function clamp012(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }
  function easeOutCubic(t) {
    const u = 1 - clamp012(t);
    return 1 - u * u * u;
  }
  function easeInOutSine(t) {
    return 0.5 - 0.5 * Math.cos(Math.PI * clamp012(t));
  }
  function smoothPulse(t, start, duration) {
    if (t <= start || t >= start + duration) return 0;
    const u = (t - start) / duration;
    return Math.sin(Math.PI * u);
  }
  var PeacockBannerRenderer = class {
    rig;
    motes;
    petals;
    tailScratchCanvas;
    tailScratchCtx;
    leftSpring = {
      kalgiAngle: 0,
      kalgiVel: 0,
      prevHeadTotal: 0,
      initialized: false
    };
    rightSpring = {
      kalgiAngle: 0,
      kalgiVel: 0,
      prevHeadTotal: 0,
      initialized: false
    };
    constructor(rig, motes) {
      this.rig = rig;
      this.motes = motes;
      this.petals = createFallingPetals();
      this.tailScratchCanvas = document.createElement("canvas");
      this.tailScratchCanvas.width = rig.tailAlignedCanvas.width + 32;
      this.tailScratchCanvas.height = rig.tailAlignedCanvas.height + 52;
      this.tailScratchCtx = this.tailScratchCanvas.getContext("2d");
      this.tailScratchCtx.imageSmoothingEnabled = true;
      this.tailScratchCtx.imageSmoothingQuality = "high";
    }
    resetSprings() {
      this.leftSpring = { kalgiAngle: 0, kalgiVel: 0, prevHeadTotal: 0, initialized: false };
      this.rightSpring = { kalgiAngle: 0, kalgiVel: 0, prevHeadTotal: 0, initialized: false };
    }
    getPhase(timeSec) {
      if (timeSec < 2.5) return "fly-in";
      if (timeSec < 4.55) return "flare";
      return "idle";
    }
    isLeftLanded(timeSec) {
      return timeSec >= LEFT_FLY_START + FLY_DURATION;
    }
    isRightLanded(timeSec) {
      return timeSec >= RIGHT_FLY_START + FLY_DURATION;
    }
    /**
     * Advances kalgi damped spring physics in fixed small steps so behavior is
     * identical during real-time playback and deterministic sim()/seek().
     */
    stepPhysics(timeSec, dt) {
      const safeDt = Math.min(Math.max(dt, 0), 0.1);
      const subSteps = Math.max(1, Math.ceil(safeDt / (1 / 60)));
      const h = safeDt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        const t = timeSec - safeDt + (s + 1) * h;
        this.stepKalgiSpring(this.leftSpring, -1, t, h);
        this.stepKalgiSpring(this.rightSpring, 1, t, h);
      }
    }
    stepKalgiSpring(spring, side, t, dt) {
      const pose = this.computePose(side, t);
      const headTotal = pose.flightPitch + pose.poiseAngle + pose.neckAngle + pose.headAngle;
      if (!spring.initialized) {
        spring.prevHeadTotal = headTotal;
        spring.kalgiAngle = 0;
        spring.kalgiVel = 0;
        spring.initialized = true;
        return;
      }
      const headVel = dt > 1e-5 ? (headTotal - spring.prevHeadTotal) / dt : 0;
      spring.prevHeadTotal = headTotal;
      const phaseOffset = side === 1 ? 1.95 : 0;
      const breezeGust = 0.8 + 0.25 * Math.sin(t * 0.52 + phaseOffset * 0.6);
      const breezeTarget = (Math.sin(t * 1.82 + phaseOffset) * 0.082 + Math.sin(t * 3.12 + phaseOffset * 1.35) * 0.032) * breezeGust + pose.flareAmount * 0.055;
      const stiffness = 32;
      const damping = 4.8;
      const inertiaCoupling = -headVel * 0.34;
      const accel = stiffness * (breezeTarget - spring.kalgiAngle) - damping * spring.kalgiVel + inertiaCoupling * stiffness * 0.045;
      spring.kalgiVel += accel * dt;
      spring.kalgiAngle += spring.kalgiVel * dt;
      spring.kalgiAngle = Math.max(-0.3, Math.min(0.3, spring.kalgiAngle));
    }
    render(ctx, cssWidth, cssHeight, timeSec) {
      ctx.clearRect(0, 0, cssWidth, cssHeight);
      const contentW = PAIR_WIDTH + PAD_X * 2;
      const contentH = PAIR_HEIGHT + PAD_TOP + PAD_BOTTOM;
      const scale = Math.min(cssWidth / contentW, cssHeight / contentH);
      const centerX = cssWidth * 0.5;
      const centerY = cssHeight * 0.5 + (PAD_TOP - PAD_BOTTOM) * 0.5 * scale;
      ctx.save();
      ctx.translate(centerX, centerY);
      ctx.scale(scale, scale);
      const leftPose = this.computePose(-1, timeSec);
      this.drawPeacock(ctx, -1, timeSec, leftPose, this.leftSpring.kalgiAngle);
      const rightPose = this.computePose(1, timeSec);
      this.drawPeacock(ctx, 1, timeSec, rightPose, this.rightSpring.kalgiAngle);
      drawFallingPetals(
        ctx,
        this.petals,
        timeSec,
        PAIR_HALF_WIDTH,
        PAIR_HEIGHT,
        this.rig.branchLeftPivot,
        this.rig.branchPerchPivot,
        (side, atTime) => this.computeBranchSway(side, atTime)
      );
      this.drawMotes(ctx, timeSec, leftPose, rightPose);
      ctx.restore();
    }
    computeBranchSway(side, t) {
      const flyStart = side === -1 ? LEFT_FLY_START : RIGHT_FLY_START;
      const rawFly = (t - flyStart) / FLY_DURATION;
      const landed = rawFly >= 1;
      const sinceLand = Math.max(0, t - (flyStart + FLY_DURATION));
      const windPhase = side === 1 ? 1.65 : 0;
      const windGust = 0.82 + 0.18 * Math.sin(t * 0.46 + windPhase * 0.55);
      const branchLeftAngle = (Math.sin(t * 0.92 + windPhase) * 0.036 + Math.sin(t * 1.68 + windPhase * 0.75 + 0.8) * 0.013) * windGust;
      let branchDip = 0;
      if (landed && sinceLand < 2.2) {
        branchDip = Math.exp(-5.4 * sinceLand) * Math.sin(sinceLand * 12.5) * 0.048;
        branchDip += Math.exp(-8.5 * sinceLand) * Math.sin(Math.min(1, sinceLand / 0.14) * Math.PI * 0.5) * 0.022;
      }
      const branchPerchAngle = (Math.sin(t * 0.84 + windPhase + 0.55) * 0.026 + Math.sin(t * 1.52 + windPhase * 0.8 + 1.2) * 9e-3) * windGust + branchDip;
      return { branchLeftAngle, branchPerchAngle };
    }
    computePose(side, t) {
      const flyStart = side === -1 ? LEFT_FLY_START : RIGHT_FLY_START;
      const flareStart = side === -1 ? LEFT_FLARE_START : RIGHT_FLARE_START;
      const phaseOff = side === 1 ? 1.92 : 0;
      const rawFly = (t - flyStart) / FLY_DURATION;
      const flyProgress = clamp012(rawFly);
      const landed = rawFly >= 1;
      const sinceLand = Math.max(0, t - (flyStart + FLY_DURATION));
      const alpha = rawFly <= 0 ? 0 : clamp012(rawFly / 0.18);
      let flightX = 0;
      let flightY = 0;
      let flightPitch = 0;
      if (!landed) {
        const e = easeOutCubic(flyProgress);
        const rem = 1 - e;
        flightX = -150 * rem;
        flightY = -115 * rem - Math.sin(flyProgress * Math.PI) * 16;
        const brakeFlare = Math.sin(Math.pow(flyProgress, 2.2) * Math.PI) * 0.14;
        flightPitch = -0.11 * rem + brakeFlare;
      }
      const { branchLeftAngle, branchPerchAngle } = this.computeBranchSway(side, t);
      let hipCrouchY = 0;
      if (landed && sinceLand < 1.2) {
        hipCrouchY = Math.exp(-6.2 * sinceLand) * Math.sin(sinceLand * 11) * 2.8;
      }
      const breathFreq = side === -1 ? 1.36 : 1.23;
      const breath = 0.5 - 0.5 * Math.cos(t * breathFreq + phaseOff);
      const poiseAngle = landed ? Math.sin(t * 0.62 + phaseOff) * 9e-3 + Math.sin(t * 1.15 + phaseOff) * 4e-3 : 0;
      let legTuckAngle = 0;
      if (!landed) {
        const extend = clamp012((flyProgress - 0.62) / 0.36);
        legTuckAngle = (1 - easeInOutSine(extend)) * 0.42;
      }
      let wingAngle = 0;
      let wingScaleY = 1;
      let wingSpreadX = 1;
      let backWingAlpha = 0;
      let backWingAngle = 0;
      if (!landed) {
        const flapEnv = Math.sin(clamp012(flyProgress / 0.92) * Math.PI);
        const flapWave = Math.sin(flyProgress * Math.PI * 6.5 - 0.4);
        wingAngle = (-0.28 + flapWave * 0.54) * (0.45 + 0.55 * flapEnv);
        wingScaleY = 1 + Math.max(0, -flapWave) * 0.34 * flapEnv;
        wingSpreadX = 1 + 0.14 * flapEnv;
        backWingAlpha = 0.78 * clamp012(1 - Math.max(0, flyProgress - 0.82) / 0.18);
        backWingAngle = (-0.36 + Math.sin(flyProgress * Math.PI * 6.5 - 1) * 0.48) * (0.45 + 0.55 * flapEnv);
      } else if (sinceLand < 0.45) {
        const tuck = 1 - easeOutCubic(sinceLand / 0.45);
        wingAngle = -0.18 * tuck;
        wingScaleY = 1 + 0.08 * tuck;
        backWingAlpha = 0.25 * tuck;
        backWingAngle = -0.22 * tuck;
      } else {
        const settlePeriod = side === -1 ? 7.4 : 8.3;
        const settleLocal = (t + phaseOff * 1.3) % settlePeriod;
        const settle = smoothPulse(settleLocal, 1.2, 0.95);
        wingAngle = -settle * 0.032;
        wingScaleY = 1 + settle * 0.02;
      }
      const flareRaw = smoothPulse(t, flareStart, FLARE_DURATION);
      const flareAmount = Math.pow(flareRaw, 0.85);
      const shimmerBoost = flareAmount;
      let tailLiftAngle = 0;
      if (!landed) {
        tailLiftAngle = -0.22 * (1 - easeOutCubic(flyProgress) * 0.4);
      } else if (sinceLand < 0.7) {
        tailLiftAngle = -0.13 * (1 - easeOutCubic(sinceLand / 0.7));
      }
      const tailWindGust = 0.8 + 0.2 * Math.sin(t * 0.52 + phaseOff * 0.6);
      const tailRootSway = landed ? (Math.sin(t * 0.88 + phaseOff - 0.5) * 0.024 + Math.sin(t * 1.55 + phaseOff) * 9e-3) * tailWindGust : 0;
      tailLiftAngle += tailRootSway - flareAmount * 0.11;
      let neckAngle = 0;
      let headAngle = 0;
      if (!landed) {
        neckAngle = 0.08 * (1 - flyProgress * 0.5);
        headAngle = -0.05;
      } else {
        const flarePoise = -flareAmount * 0.065;
        neckAngle = flarePoise + Math.sin(t * 0.72 + phaseOff) * 0.032 + Math.sin(t * 1.48 + phaseOff + 1.1) * 0.011;
        const headCycle = side === -1 ? 9.2 : 10.6;
        const hc = (t + phaseOff * 2.1) % headCycle;
        const curiousTilt = smoothPulse(hc, 1.4, 2.2) * 0.085;
        const gentleLook = -smoothPulse(hc, 5.2, 2.4) * 0.072;
        const microBreathTilt = Math.sin(t * breathFreq + phaseOff - 0.5) * 0.014;
        headAngle = curiousTilt + gentleLook + microBreathTilt + flareAmount * 0.045;
      }
      const blinkPeriod = side === -1 ? 4.8 : 5.5;
      const blinkPhase = (t + (side === -1 ? 1.1 : 3.2)) % blinkPeriod;
      let blinkAmount = 0;
      if (blinkPhase < 0.21) {
        if (blinkPhase < 0.07) {
          blinkAmount = easeInOutSine(blinkPhase / 0.07);
        } else if (blinkPhase < 0.1) {
          blinkAmount = 1;
        } else {
          blinkAmount = 1 - easeInOutSine((blinkPhase - 0.1) / 0.11);
        }
      }
      return {
        flyProgress,
        landed,
        sinceLand,
        alpha,
        flightX,
        flightY,
        flightPitch,
        branchLeftAngle,
        branchPerchAngle,
        hipCrouchY,
        breath,
        poiseAngle,
        legTuckAngle,
        wingAngle,
        wingScaleY,
        wingSpreadX,
        backWingAlpha,
        backWingAngle,
        neckAngle,
        headAngle,
        blinkAmount,
        tailLiftAngle,
        flareAmount,
        shimmerBoost
      };
    }
    drawPeacock(ctx, side, t, pose, kalgiAngle) {
      const R = this.rig;
      const phaseOff = side === 1 ? 2.1 : 0;
      ctx.save();
      if (side === 1) {
        ctx.scale(-1, 1);
      }
      ctx.translate(-PAIR_HALF_WIDTH, -PAIR_HEIGHT * 0.5);
      ctx.save();
      ctx.translate(R.branchLeftPivot.x, R.branchLeftPivot.y);
      ctx.rotate(pose.branchLeftAngle);
      ctx.translate(-R.branchLeftPivot.x, -R.branchLeftPivot.y);
      ctx.drawImage(R.branchLeft, 0, 0, R.sourceWidth, R.sourceHeight);
      ctx.restore();
      ctx.save();
      ctx.translate(R.branchPerchPivot.x, R.branchPerchPivot.y);
      ctx.rotate(pose.branchPerchAngle);
      ctx.translate(-R.branchPerchPivot.x, -R.branchPerchPivot.y);
      ctx.drawImage(R.branchPerch, 0, 0, R.sourceWidth, R.sourceHeight);
      ctx.restore();
      if (pose.alpha <= 5e-3) {
        ctx.restore();
        return;
      }
      const dxClaw = R.clawAnchor.x - R.branchPerchPivot.x;
      const dyClaw = R.clawAnchor.y - R.branchPerchPivot.y;
      const cosB = Math.cos(pose.branchPerchAngle);
      const sinB = Math.sin(pose.branchPerchAngle);
      const perchX = R.branchPerchPivot.x + dxClaw * cosB - dyClaw * sinB;
      const perchY = R.branchPerchPivot.y + dxClaw * sinB + dyClaw * cosB;
      const clawDeltaX = perchX - R.clawAnchor.x;
      const clawDeltaY = perchY - R.clawAnchor.y;
      ctx.save();
      ctx.globalAlpha = pose.alpha;
      if (!pose.landed) {
        const approach = easeOutCubic(pose.flyProgress);
        ctx.translate(pose.flightX + clawDeltaX * approach, pose.flightY + clawDeltaY * approach);
        ctx.translate(R.chestCenter.x, R.chestCenter.y);
        ctx.rotate(pose.flightPitch);
        ctx.translate(-R.chestCenter.x, -R.chestCenter.y);
      } else {
        ctx.translate(clawDeltaX, clawDeltaY);
      }
      ctx.save();
      if (!pose.landed) {
        ctx.translate(R.hipPivot.x, R.hipPivot.y);
        ctx.rotate(pose.legTuckAngle);
        ctx.translate(-R.hipPivot.x, -R.hipPivot.y);
      } else {
        ctx.translate(R.clawAnchor.x, R.clawAnchor.y);
        ctx.rotate(pose.branchPerchAngle);
        ctx.translate(-R.clawAnchor.x, -R.clawAnchor.y);
      }
      ctx.drawImage(R.legs, 0, 0, R.sourceWidth, R.sourceHeight);
      ctx.restore();
      ctx.save();
      const breathLiftY = -pose.breath * 1.15 + pose.hipCrouchY;
      ctx.translate(R.hipPivot.x, R.hipPivot.y + breathLiftY);
      ctx.rotate(pose.poiseAngle);
      ctx.translate(-R.hipPivot.x, -R.hipPivot.y);
      if (pose.backWingAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = pose.alpha * pose.backWingAlpha;
        ctx.translate(R.wingPivot.x + 4, R.wingPivot.y - 3);
        ctx.rotate(pose.backWingAngle);
        ctx.scale(1.06, 1.18);
        ctx.translate(-R.wingPivot.x, -R.wingPivot.y);
        ctx.drawImage(R.backWingCanvas, 0, 0, R.sourceWidth, R.sourceHeight);
        ctx.restore();
      }
      this.drawAnimatedTail(ctx, t, phaseOff, pose);
      ctx.save();
      ctx.translate(R.chestCenter.x, R.chestCenter.y);
      ctx.scale(1 + pose.breath * 0.022, 1 + pose.breath * 0.016);
      ctx.translate(-R.chestCenter.x, -R.chestCenter.y);
      ctx.drawImage(R.body, 0, 0, R.sourceWidth, R.sourceHeight);
      ctx.restore();
      ctx.save();
      ctx.translate(R.wingPivot.x, R.wingPivot.y);
      ctx.rotate(pose.wingAngle);
      ctx.scale(pose.wingSpreadX, pose.wingScaleY);
      ctx.translate(-R.wingPivot.x, -R.wingPivot.y);
      ctx.drawImage(R.wing, 0, 0, R.sourceWidth, R.sourceHeight);
      ctx.restore();
      ctx.save();
      ctx.translate(R.neckPivot.x, R.neckPivot.y - pose.breath * 0.55);
      ctx.rotate(pose.neckAngle);
      ctx.translate(-R.neckPivot.x, -R.neckPivot.y);
      ctx.drawImage(R.neck, 0, 0, R.sourceWidth, R.sourceHeight);
      ctx.save();
      ctx.translate(R.headPivot.x, R.headPivot.y);
      ctx.rotate(pose.headAngle);
      ctx.translate(-R.headPivot.x, -R.headPivot.y);
      ctx.drawImage(R.head, 0, 0, R.sourceWidth, R.sourceHeight);
      if (pose.blinkAmount > 0.02) {
        this.drawEyelidBlink(ctx, pose.blinkAmount);
      }
      ctx.save();
      ctx.translate(R.kalgiPivot.x, R.kalgiPivot.y);
      ctx.rotate(kalgiAngle);
      ctx.translate(-R.kalgiPivot.x, -R.kalgiPivot.y);
      ctx.drawImage(R.kalgi, 0, 0, R.sourceWidth, R.sourceHeight);
      ctx.restore();
      ctx.restore();
      ctx.restore();
      ctx.restore();
      ctx.restore();
      ctx.restore();
    }
    drawEyelidBlink(ctx, blink) {
      const { x, y } = this.rig.eyeCenter;
      const rx = 3.6;
      const ry = 2.05;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(0.12);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();
      const lidY = -ry + blink * (ry * 2.05);
      ctx.fillStyle = `rgba(224, 215, 200, ${(0.88 * blink).toFixed(3)})`;
      ctx.fillRect(-rx - 1, -ry - 1, (rx + 1) * 2, lidY + ry + 1);
      ctx.strokeStyle = `rgba(42, 36, 32, ${(0.72 * blink).toFixed(3)})`;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-rx, lidY);
      ctx.quadraticCurveTo(0, lidY + 0.7 * blink, rx, lidY);
      ctx.stroke();
      ctx.restore();
    }
    computeTailWaveY(t, phaseOff, uTail, mainWaveAmp) {
      const ease = Math.pow(Math.min(1.14, uTail), 1.45);
      const tipEase = Math.pow(Math.min(1.12, uTail), 2.35);
      const gust = 0.78 + 0.22 * Math.sin(t * 0.52 + phaseOff * 0.6);
      const primary = Math.sin(t * 1.55 + phaseOff - uTail * 3.15) * (ease * mainWaveAmp);
      const secondary = Math.sin(t * 0.92 + phaseOff * 0.65 - uTail * 1.85 + 0.8) * (ease * mainWaveAmp * 0.46);
      const tipFlutter = Math.sin(t * 2.75 + phaseOff * 1.2 - uTail * 4.8) * (tipEase * 1.15);
      return (primary + secondary + tipFlutter) * gust;
    }
    drawAnimatedTail(ctx, t, phaseOff, pose) {
      const R = this.rig;
      const tc = R.tailAlignedCanvas;
      const tw = tc.width;
      const th = tc.height;
      const stripW = tw / TAIL_STRIPS;
      const overlap = 1.8;
      const scratch = this.tailScratchCanvas;
      const sctx = this.tailScratchCtx;
      const padX = 16;
      const padY = 26;
      const mainWaveAmp = pose.landed ? 4.8 + pose.flareAmount * 1.6 : 5.4;
      const gust = 0.78 + 0.22 * Math.sin(t * 0.52 + phaseOff * 0.6);
      sctx.clearRect(0, 0, scratch.width, scratch.height);
      for (let i = 0; i < TAIL_STRIPS; i++) {
        const sx = i * stripW;
        const uTail = Math.max(0, (sx + stripW * 0.5 - R.tailLocalOrigin.x) / R.tailLength);
        const ease = Math.pow(Math.min(1.14, uTail), 1.45);
        const waveY = this.computeTailWaveY(t, phaseOff, uTail, mainWaveAmp);
        const waveX = Math.cos(t * 1.55 + phaseOff - uTail * 2.6) * (ease * 1.1) * gust;
        const srcX = Math.max(0, sx - overlap * 0.5);
        const srcW = Math.min(tw - srcX, stripW + overlap);
        sctx.drawImage(tc, srcX, 0, srcW, th, padX + srcX + waveX, padY + waveY, srcW, th);
      }
      const drawTailFanLayer = (extraAngle, scaleY, alpha) => {
        if (alpha <= 0.01) return;
        ctx.save();
        ctx.globalAlpha *= alpha;
        ctx.translate(R.tailPivot.x, R.tailPivot.y);
        ctx.rotate(R.tailAngle + pose.tailLiftAngle + extraAngle);
        ctx.scale(1, scaleY);
        ctx.drawImage(
          scratch,
          -R.tailLocalOrigin.x - padX,
          -R.tailLocalOrigin.y - padY
        );
        ctx.restore();
      };
      const flare = pose.flareAmount;
      if (flare > 0.015) {
        drawTailFanLayer(-0.21 * flare, 1 + 0.08 * flare, 0.72 * flare);
        drawTailFanLayer(0.18 * flare, 1 + 0.06 * flare, 0.68 * flare);
      }
      drawTailFanLayer(0, 1 + flare * 0.22, 1);
      const baseShimmer = pose.landed ? 0.16 : 0.06;
      const flareShimmer = pose.shimmerBoost * 0.46;
      const shimmerStrength = baseShimmer + flareShimmer;
      if (shimmerStrength > 0.02) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.translate(R.tailPivot.x, R.tailPivot.y);
        ctx.rotate(pose.tailLiftAngle);
        ctx.translate(-R.tailPivot.x, -R.tailPivot.y);
        for (const o of OCELLUS_GLINTS) {
          const wave = Math.sin(t * 2.1 + phaseOff - o.phase);
          const glint = Math.pow(Math.max(0, wave), 3) * (1 - flare * 0.4) + flare * (0.55 + 0.45 * Math.max(0, wave));
          if (glint <= 0.03) continue;
          const dxRump = o.x - R.tailPivot.x;
          const dyRump = o.y - R.tailPivot.y;
          const dist = Math.hypot(dxRump, dyRump);
          const uTail = Math.min(1, dist / R.tailLength);
          const waveOffset = this.computeTailWaveY(t, phaseOff, uTail, mainWaveAmp);
          const gx = o.x - Math.sin(R.tailAngle) * waveOffset;
          const gy = o.y + Math.cos(R.tailAngle) * waveOffset;
          const alpha = Math.min(0.65, glint * shimmerStrength);
          const r = o.radius * (1.65 + flare * 0.45);
          const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
          grad.addColorStop(0, `rgba(255, 234, 162, ${alpha.toFixed(3)})`);
          grad.addColorStop(0.5, `rgba(212, 175, 55, ${(alpha * 0.5).toFixed(3)})`);
          grad.addColorStop(1, "rgba(212, 175, 55, 0)");
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(gx, gy, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
    drawMotes(ctx, t, leftPose, rightPose) {
      ctx.save();
      for (const m of this.motes) {
        const pose = m.side === -1 ? leftPose : rightPose;
        const presence = clamp012((pose.flyProgress - 0.55) / 0.45);
        if (presence <= 0.01) continue;
        const sideOff = m.side === 1 ? 1.85 : 0;
        const p = t * m.speed + m.phase + sideOff;
        const ox = m.baseX + Math.sin(p) * m.driftX;
        const oy = m.baseY + Math.cos(p * 0.85 + 0.7) * m.driftY - Math.sin(t * 0.55 + m.phase) * 2.6;
        const bx = m.side === -1 ? ox - PAIR_HALF_WIDTH : PAIR_HALF_WIDTH - ox;
        const by = oy - PAIR_HEIGHT * 0.5;
        const twinkle = 0.5 + 0.5 * Math.sin(t * 1.85 + m.phase * 1.9 + sideOff);
        const flareLift = 1 + pose.flareAmount * 0.35;
        const alpha = Math.min(0.82, m.maxAlpha * flareLift * presence * (0.14 + 0.86 * Math.pow(twinkle, 2)));
        const r = m.radius * (0.8 + 0.3 * twinkle);
        drawShimmerMote(ctx, bx, by, r, alpha, m.isStar);
      }
      ctx.restore();
    }
  };

  // src/main.ts
  function init() {
    const canvas = document.getElementById("peacock-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;
    const state = {
      screen: "playing",
      score: 0,
      time: 0,
      phase: "fly-in",
      leftLanded: false,
      rightLanded: false,
      paused: false,
      ready: false,
      width: 0,
      height: 0,
      dpr: 1
    };
    let renderer = null;
    let rafId = 0;
    let lastTimestamp = 0;
    const syncStateMeta = () => {
      if (!renderer) return;
      state.phase = renderer.getPhase(state.time);
      state.leftLanded = renderer.isLeftLanded(state.time);
      state.rightLanded = renderer.isRightLanded(state.time);
    };
    const renderFrame = () => {
      if (!renderer) return;
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      renderer.render(ctx, state.width, state.height, state.time);
    };
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width || window.innerWidth || 420));
      const cssH = Math.max(1, Math.round(rect.height || window.innerHeight || 200));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      state.width = cssW;
      state.height = cssH;
      state.dpr = dpr;
      const pixelW = Math.round(cssW * dpr);
      const pixelH = Math.round(cssH * dpr);
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      renderFrame();
    };
    const tick = (now) => {
      rafId = window.requestAnimationFrame(tick);
      if (lastTimestamp === 0) {
        lastTimestamp = now;
      }
      const rawDt = (now - lastTimestamp) / 1e3;
      lastTimestamp = now;
      if (!state.paused && renderer) {
        const dt = Math.min(Math.max(rawDt, 0), 0.1);
        state.time += dt;
        renderer.stepPhysics(state.time, dt);
        syncStateMeta();
      }
      renderFrame();
    };
    window.game = {
      state,
      sim(seconds) {
        if (!renderer) return;
        const steps = Math.max(1, Math.ceil(Math.abs(seconds) * 60));
        const dt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          state.time = Math.max(0, state.time + dt);
          renderer.stepPhysics(state.time, Math.abs(dt));
        }
        syncStateMeta();
        renderFrame();
      },
      seek(timeSec) {
        state.time = Math.max(0, timeSec);
        if (renderer) {
          renderer.resetSprings();
          renderer.stepPhysics(state.time, 1 / 60);
          syncStateMeta();
        }
        renderFrame();
      },
      pause() {
        state.paused = true;
      },
      resume() {
        state.paused = false;
        lastTimestamp = 0;
      }
    };
    resize();
    window.addEventListener("resize", resize, { passive: true });
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => resize());
      ro.observe(canvas);
    }
    loadPeacockRig().then((rig) => {
      const motes = createShimmerMotes();
      renderer = new PeacockBannerRenderer(rig, motes);
      renderer.stepPhysics(0, 1 / 60);
      syncStateMeta();
      state.ready = true;
      renderFrame();
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    }).catch((err) => {
      console.error("Failed to initialize peacock rig:", err);
    });
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vc3JjL3BlYWNvY2tMYXllcnMudHMiLCAiLi4vc3JjL3BldGFscy50cyIsICIuLi9zcmMvc2hpbW1lci50cyIsICIuLi9zcmMvcmVuZGVyZXIudHMiLCAiLi4vc3JjL21haW4udHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbImltcG9ydCB7IFBlYWNvY2tMYXllckltYWdlcywgUGVhY29ja1JpZywgUG9pbnQgfSBmcm9tICcuL3R5cGVzJztcblxuZXhwb3J0IGNvbnN0IFNSQ19XID0gMzEyO1xuZXhwb3J0IGNvbnN0IFNSQ19IID0gMjM1O1xuXG4vKiogQW5hdG9taWNhbCBwaXZvdHMgaW4gb3JpZ2luYWwgMzEyeDIzNSBzb3VyY2UgY29vcmRpbmF0ZXMgKi9cbmNvbnN0IEJSQU5DSF9MRUZUX1BJVk9UOiBQb2ludCA9IHsgeDogMjQsIHk6IDE5OCB9O1xuY29uc3QgQlJBTkNIX1BFUkNIX1BJVk9UOiBQb2ludCA9IHsgeDogMTM4LCB5OiAxNDIgfTtcbmNvbnN0IENMQVdfQU5DSE9SOiBQb2ludCA9IHsgeDogMTg2LCB5OiAxNDAgfTtcbmNvbnN0IEhJUF9QSVZPVDogUG9pbnQgPSB7IHg6IDE4NCwgeTogMTE2IH07XG5jb25zdCBDSEVTVF9DRU5URVI6IFBvaW50ID0geyB4OiAyMDYsIHk6IDg2IH07XG5jb25zdCBXSU5HX1BJVk9UOiBQb2ludCA9IHsgeDogMjA0LCB5OiA3NCB9O1xuY29uc3QgTkVDS19QSVZPVDogUG9pbnQgPSB7IHg6IDIyNywgeTogNjQgfTtcbmNvbnN0IEhFQURfUElWT1Q6IFBvaW50ID0geyB4OiAyMzIsIHk6IDMyIH07XG5jb25zdCBFWUVfQ0VOVEVSOiBQb2ludCA9IHsgeDogMjQyLjUsIHk6IDI4LjAgfTtcbmNvbnN0IEtBTEdJX1BJVk9UOiBQb2ludCA9IHsgeDogMjMyLCB5OiAyMiB9O1xuXG5jb25zdCBUQUlMX1BJVk9UOiBQb2ludCA9IHsgeDogMTYwLCB5OiAxMDYgfTtcbmNvbnN0IFRBSUxfVElQOiBQb2ludCA9IHsgeDogMzgsIHk6IDIyOCB9O1xuY29uc3QgVEFJTF9BTkdMRSA9IE1hdGguYXRhbjIoVEFJTF9USVAueSAtIFRBSUxfUElWT1QueSwgVEFJTF9USVAueCAtIFRBSUxfUElWT1QueCk7XG5jb25zdCBUQUlMX0xFTkdUSCA9IE1hdGguaHlwb3QoVEFJTF9USVAueCAtIFRBSUxfUElWT1QueCwgVEFJTF9USVAueSAtIFRBSUxfUElWT1QueSk7XG5cbmNvbnN0IFRBSUxfQUxJR05FRF9XID0gMjA4O1xuY29uc3QgVEFJTF9BTElHTkVEX0ggPSAxMDQ7XG5jb25zdCBUQUlMX0xPQ0FMX09SSUdJTjogUG9pbnQgPSB7IHg6IDE2LCB5OiA1MiB9O1xuXG5jb25zdCBMQVlFUl9GSUxFUzogUmVjb3JkPGtleW9mIFBlYWNvY2tMYXllckltYWdlcywgc3RyaW5nPiA9IHtcbiAgYnJhbmNoTGVmdDogJ2Fzc2V0cy9sYXllcnMvYnJhbmNoX2xlZnQud2VicCcsXG4gIGJyYW5jaFBlcmNoOiAnYXNzZXRzL2xheWVycy9icmFuY2hfcGVyY2gud2VicCcsXG4gIHRhaWw6ICdhc3NldHMvbGF5ZXJzL3RhaWwud2VicCcsXG4gIGxlZ3M6ICdhc3NldHMvbGF5ZXJzL2xlZ3Mud2VicCcsXG4gIGJvZHk6ICdhc3NldHMvbGF5ZXJzL2JvZHkud2VicCcsXG4gIHdpbmc6ICdhc3NldHMvbGF5ZXJzL3dpbmcud2VicCcsXG4gIG5lY2s6ICdhc3NldHMvbGF5ZXJzL25lY2sud2VicCcsXG4gIGhlYWQ6ICdhc3NldHMvbGF5ZXJzL2hlYWQud2VicCcsXG4gIGthbGdpOiAnYXNzZXRzL2xheWVycy9rYWxnaS53ZWJwJyxcbn07XG5cbmZ1bmN0aW9uIGxvYWRJbWFnZShzcmM6IHN0cmluZyk6IFByb21pc2U8SFRNTEltYWdlRWxlbWVudD4ge1xuICByZXR1cm4gbmV3IFByb21pc2UoKHJlc29sdmUsIHJlamVjdCkgPT4ge1xuICAgIGNvbnN0IGltZyA9IG5ldyBJbWFnZSgpO1xuICAgIGltZy5kZWNvZGluZyA9ICdhc3luYyc7XG4gICAgaW1nLm9ubG9hZCA9ICgpID0+IHJlc29sdmUoaW1nKTtcbiAgICBpbWcub25lcnJvciA9ICgpID0+IHJlamVjdChuZXcgRXJyb3IoYEZhaWxlZCB0byBsb2FkIGxheWVyOiAke3NyY31gKSk7XG4gICAgaW1nLnNyYyA9IHNyYztcbiAgfSk7XG59XG5cbmZ1bmN0aW9uIGNyZWF0ZUNhbnZhcyh3OiBudW1iZXIsIGg6IG51bWJlcik6IFtIVE1MQ2FudmFzRWxlbWVudCwgQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJEXSB7XG4gIGNvbnN0IGMgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdjYW52YXMnKTtcbiAgYy53aWR0aCA9IHc7XG4gIGMuaGVpZ2h0ID0gaDtcbiAgY29uc3QgY3R4ID0gYy5nZXRDb250ZXh0KCcyZCcpITtcbiAgY3R4LmltYWdlU21vb3RoaW5nRW5hYmxlZCA9IHRydWU7XG4gIGN0eC5pbWFnZVNtb290aGluZ1F1YWxpdHkgPSAnaGlnaCc7XG4gIHJldHVybiBbYywgY3R4XTtcbn1cblxuLyoqXG4gKiBMb2FkcyBhbGwgcHJlLXNlZ21lbnRlZCB0cmFuc3BhcmVudCBhbmF0b21pY2FsIGxheWVyIFdlYlBzIHdpdGhvdXQgdXNpbmdcbiAqIGN0eC5nZXRJbWFnZURhdGEoKSAod29ya3MgaWRlbnRpY2FsbHkgb24gYm90aCBmaWxlOi8vIGFuZCBodHRwczovLykuXG4gKi9cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBsb2FkUGVhY29ja1JpZygpOiBQcm9taXNlPFBlYWNvY2tSaWc+IHtcbiAgY29uc3Qga2V5cyA9IE9iamVjdC5rZXlzKExBWUVSX0ZJTEVTKSBhcyBBcnJheTxrZXlvZiBQZWFjb2NrTGF5ZXJJbWFnZXM+O1xuICBjb25zdCBsb2FkZWQgPSBhd2FpdCBQcm9taXNlLmFsbChrZXlzLm1hcCgoaykgPT4gbG9hZEltYWdlKExBWUVSX0ZJTEVTW2tdKSkpO1xuXG4gIGNvbnN0IGltZ3MgPSB7fSBhcyBQZWFjb2NrTGF5ZXJJbWFnZXM7XG4gIGtleXMuZm9yRWFjaCgoaywgaWR4KSA9PiB7XG4gICAgaW1nc1trXSA9IGxvYWRlZFtpZHhdO1xuICB9KTtcblxuICAvLyBQcmUtcm90YXRlIHRhaWwgcGx1bWUgaW50byBob3Jpem9udGFsIHN0cmlwIHNwYWNlIGZvciBzbW9vdGggdHJhdmVsaW5nIHdhdmUgc2xpY2luZ1xuICBjb25zdCBbdGFpbEFsaWduZWRDYW52YXMsIHRhaWxDdHhdID0gY3JlYXRlQ2FudmFzKFRBSUxfQUxJR05FRF9XLCBUQUlMX0FMSUdORURfSCk7XG4gIHRhaWxDdHguc2F2ZSgpO1xuICB0YWlsQ3R4LnRyYW5zbGF0ZShUQUlMX0xPQ0FMX09SSUdJTi54LCBUQUlMX0xPQ0FMX09SSUdJTi55KTtcbiAgdGFpbEN0eC5yb3RhdGUoLVRBSUxfQU5HTEUpO1xuICB0YWlsQ3R4LnRyYW5zbGF0ZSgtVEFJTF9QSVZPVC54LCAtVEFJTF9QSVZPVC55KTtcbiAgdGFpbEN0eC5kcmF3SW1hZ2UoaW1ncy50YWlsLCAwLCAwLCBTUkNfVywgU1JDX0gpO1xuICB0YWlsQ3R4LnJlc3RvcmUoKTtcblxuICAvLyBHZW50bHkgZmVhdGhlciB0aGUgdmVyeSByb290IG9mIHRoZSB0YWlsIHNvIGl0IGJsZW5kcyBzZWFtbGVzc2x5IHVuZGVyIHRoZSBib2R5ICYgd2luZ1xuICB0YWlsQ3R4LnNhdmUoKTtcbiAgdGFpbEN0eC5nbG9iYWxDb21wb3NpdGVPcGVyYXRpb24gPSAnZGVzdGluYXRpb24taW4nO1xuICBjb25zdCBydW1wRmFkZSA9IHRhaWxDdHguY3JlYXRlTGluZWFyR3JhZGllbnQoNCwgMCwgMjAsIDApO1xuICBydW1wRmFkZS5hZGRDb2xvclN0b3AoMCwgJ3JnYmEoMCwwLDAsMCknKTtcbiAgcnVtcEZhZGUuYWRkQ29sb3JTdG9wKDEsICdyZ2JhKDAsMCwwLDEpJyk7XG4gIHRhaWxDdHguZmlsbFN0eWxlID0gcnVtcEZhZGU7XG4gIHRhaWxDdHguZmlsbFJlY3QoMCwgMCwgVEFJTF9BTElHTkVEX1csIFRBSUxfQUxJR05FRF9IKTtcbiAgdGFpbEN0eC5yZXN0b3JlKCk7XG5cbiAgLy8gQ3JlYXRlIHNvZnRseSBzaGFkZWQgYmFjay13aW5nIGNhbnZhcyBmb3IgM0QgZGVwdGggZHVyaW5nIGZseS1pbiB3aW5nYmVhdHNcbiAgY29uc3QgW2JhY2tXaW5nQ2FudmFzLCBid0N0eF0gPSBjcmVhdGVDYW52YXMoU1JDX1csIFNSQ19IKTtcbiAgYndDdHguZHJhd0ltYWdlKGltZ3Mud2luZywgMCwgMCwgU1JDX1csIFNSQ19IKTtcbiAgYndDdHguZ2xvYmFsQ29tcG9zaXRlT3BlcmF0aW9uID0gJ3NvdXJjZS1hdG9wJztcbiAgYndDdHguZmlsbFN0eWxlID0gJ3JnYmEoMjgsIDQ2LCA2OCwgMC4zOCknO1xuICBid0N0eC5maWxsUmVjdCgwLCAwLCBTUkNfVywgU1JDX0gpO1xuICBid0N0eC5nbG9iYWxDb21wb3NpdGVPcGVyYXRpb24gPSAnc291cmNlLW92ZXInO1xuXG4gIHJldHVybiB7XG4gICAgc291cmNlV2lkdGg6IFNSQ19XLFxuICAgIHNvdXJjZUhlaWdodDogU1JDX0gsXG4gICAgYnJhbmNoTGVmdDogaW1ncy5icmFuY2hMZWZ0LFxuICAgIGJyYW5jaFBlcmNoOiBpbWdzLmJyYW5jaFBlcmNoLFxuICAgIGxlZ3M6IGltZ3MubGVncyxcbiAgICBib2R5OiBpbWdzLmJvZHksXG4gICAgd2luZzogaW1ncy53aW5nLFxuICAgIGJhY2tXaW5nQ2FudmFzLFxuICAgIG5lY2s6IGltZ3MubmVjayxcbiAgICBoZWFkOiBpbWdzLmhlYWQsXG4gICAga2FsZ2k6IGltZ3Mua2FsZ2ksXG4gICAgdGFpbEFsaWduZWRDYW52YXMsXG4gICAgYnJhbmNoTGVmdFBpdm90OiBCUkFOQ0hfTEVGVF9QSVZPVCxcbiAgICBicmFuY2hQZXJjaFBpdm90OiBCUkFOQ0hfUEVSQ0hfUElWT1QsXG4gICAgY2xhd0FuY2hvcjogQ0xBV19BTkNIT1IsXG4gICAgaGlwUGl2b3Q6IEhJUF9QSVZPVCxcbiAgICBjaGVzdENlbnRlcjogQ0hFU1RfQ0VOVEVSLFxuICAgIHdpbmdQaXZvdDogV0lOR19QSVZPVCxcbiAgICBuZWNrUGl2b3Q6IE5FQ0tfUElWT1QsXG4gICAgaGVhZFBpdm90OiBIRUFEX1BJVk9ULFxuICAgIGV5ZUNlbnRlcjogRVlFX0NFTlRFUixcbiAgICBrYWxnaVBpdm90OiBLQUxHSV9QSVZPVCxcbiAgICB0YWlsUGl2b3Q6IFRBSUxfUElWT1QsXG4gICAgdGFpbEFuZ2xlOiBUQUlMX0FOR0xFLFxuICAgIHRhaWxMb2NhbE9yaWdpbjogVEFJTF9MT0NBTF9PUklHSU4sXG4gICAgdGFpbExlbmd0aDogVEFJTF9MRU5HVEgsXG4gIH07XG59XG4iLCAiaW1wb3J0IHsgUG9pbnQgfSBmcm9tICcuL3R5cGVzJztcblxuZXhwb3J0IGludGVyZmFjZSBGbG93ZXJBbmNob3Ige1xuICBicmFuY2g6ICdsZWZ0JyB8ICdwZXJjaCc7XG4gIHg6IG51bWJlcjtcbiAgeTogbnVtYmVyO1xufVxuXG4vKipcbiAqIEV4YWN0IHBpbmsgYmxvc3NvbSBjb29yZGluYXRlcyBpbiAzMTJ4MjM1IHNvdXJjZSBzcGFjZSBmcm9tXG4gKiBhc3NldHMvbGF5ZXJzL2JyYW5jaF9sZWZ0LndlYnAgYW5kIGFzc2V0cy9sYXllcnMvYnJhbmNoX3BlcmNoLndlYnAuXG4gKi9cbmNvbnN0IEZMT1dFUl9BTkNIT1JTOiBGbG93ZXJBbmNob3JbXSA9IFtcbiAgLy8gYnJhbmNoX2xlZnQud2VicCBibG9zc29tc1xuICB7IGJyYW5jaDogJ2xlZnQnLCB4OiAxMDAsIHk6IDM4IH0sXG4gIHsgYnJhbmNoOiAnbGVmdCcsIHg6IDEzMiwgeTogNTQgfSxcbiAgeyBicmFuY2g6ICdsZWZ0JywgeDogMTAyLCB5OiA5MCB9LFxuICB7IGJyYW5jaDogJ2xlZnQnLCB4OiA0MiwgeTogMTE0IH0sXG4gIC8vIGJyYW5jaF9wZXJjaC53ZWJwIGJsb3Nzb21zXG4gIHsgYnJhbmNoOiAncGVyY2gnLCB4OiAyNDAsIHk6IDEzNiB9LFxuICB7IGJyYW5jaDogJ3BlcmNoJywgeDogMTkwLCB5OiAxNzQgfSxcbiAgeyBicmFuY2g6ICdwZXJjaCcsIHg6IDI5NCwgeTogMTk2IH0sXG5dO1xuXG5pbnRlcmZhY2UgUGV0YWxQYWxldHRlIHtcbiAgYmFzZTogc3RyaW5nO1xuICBtaWQ6IHN0cmluZztcbiAgdGlwOiBzdHJpbmc7XG4gIGVkZ2U6IHN0cmluZztcbn1cblxuLyoqIEhhbmQtcGFpbnRlZCB3YXRlcmNvbG9yIHJvc2UvcGluayBwYWxldHRlIHNhbXBsZWQgZnJvbSB0aGUgYnJhbmNoIGZsb3dlcnMgKi9cbmNvbnN0IFBFVEFMX1BBTEVUVEVTOiBQZXRhbFBhbGV0dGVbXSA9IFtcbiAge1xuICAgIGJhc2U6ICcjZjZkMmNhJyxcbiAgICBtaWQ6ICcjZTQ4MzdkJyxcbiAgICB0aXA6ICcjY2M1ZDU5JyxcbiAgICBlZGdlOiAncmdiYSgxODIsIDc0LCA3MiwgMC4zNiknLFxuICB9LFxuICB7XG4gICAgYmFzZTogJyNmOWRlZDcnLFxuICAgIG1pZDogJyNlYzliOTUnLFxuICAgIHRpcDogJyNkNjcxNmQnLFxuICAgIGVkZ2U6ICdyZ2JhKDE5NiwgOTIsIDg4LCAwLjMyKScsXG4gIH0sXG4gIHtcbiAgICBiYXNlOiAnI2YyYzNiYScsXG4gICAgbWlkOiAnI2Q5NmU2YScsXG4gICAgdGlwOiAnI2JkNTA0ZScsXG4gICAgZWRnZTogJ3JnYmEoMTY2LCA2MiwgNjAsIDAuMzYpJyxcbiAgfSxcbl07XG5cbmV4cG9ydCBpbnRlcmZhY2UgRmFsbGluZ1BldGFsIHtcbiAgLyoqIC0xIGZvciBsZWZ0IHBlYWNvY2sgYnJhbmNoLCAxIGZvciByaWdodCBtaXJyb3JlZCBicmFuY2ggKi9cbiAgc2lkZTogLTEgfCAxO1xuICBhbmNob3I6IEZsb3dlckFuY2hvcjtcbiAgLyoqIE9mZnNldCBhcm91bmQgdGhlIGJsb3Nzb20gY2VudGVyIHdoZXJlIHBldGFsIGRldGFjaGVzICovXG4gIG9mZnNldFg6IG51bWJlcjtcbiAgb2Zmc2V0WTogbnVtYmVyO1xuICAvKiogRnVsbCByZXBlYXQgY3ljbGUgZHVyYXRpb24gaW4gc2Vjb25kcyAqL1xuICBwZXJpb2Q6IG51bWJlcjtcbiAgLyoqIEFjdGl2ZSBmYWxsaW5nIGxpZmV0aW1lIHdpdGhpbiBlYWNoIGN5Y2xlIChzZWNvbmRzKSAqL1xuICBkdXJhdGlvbjogbnVtYmVyO1xuICAvKiogSW5pdGlhbCB0aW1lIG9mZnNldCBpbiBzZWNvbmRzIHNvIHBldGFscyBzdGFnZ2VyIG5hdHVyYWxseSAqL1xuICBwaGFzZU9mZnNldDogbnVtYmVyO1xuICAvKiogRG93bndhcmQgZmFsbCBkaXN0YW5jZSBpbiBzb3VyY2UgcGl4ZWxzIG92ZXIgZnVsbCBsaWZldGltZSAqL1xuICBmYWxsRGlzdDogbnVtYmVyO1xuICAvKiogR2VudGxlIHdpbmQgZHJpZnQgaW4gc291cmNlIHBpeGVscyAocG9zaXRpdmUgZHJpZnRzIHRvd2FyZCBjZW50ZXIpICovXG4gIHdpbmREcmlmdFg6IG51bWJlcjtcbiAgLyoqIEhvcml6b250YWwgcGVuZHVsdW0gZmx1dHRlciBhbXBsaXR1ZGUgaW4gc291cmNlIHBpeGVscyAqL1xuICBmbHV0dGVyQW1wOiBudW1iZXI7XG4gIC8qKiBIb3Jpem9udGFsIHBlbmR1bHVtIGZsdXR0ZXIgZnJlcXVlbmN5IChyYWQvcykgKi9cbiAgZmx1dHRlckZyZXE6IG51bWJlcjtcbiAgLyoqIEluaXRpYWwgc3BpbiBhbmdsZSAocmFkKSAqL1xuICBiYXNlQW5nbGU6IG51bWJlcjtcbiAgLyoqIEdlbnRsZSByb3RhdGlvbiBzcGVlZCAocmFkL3MpICovXG4gIHNwaW5TcGVlZDogbnVtYmVyO1xuICAvKiogM0QtbGlrZSB0dW1ibGUgZnJlcXVlbmN5IChyYWQvcykgKi9cbiAgdHVtYmxlRnJlcTogbnVtYmVyO1xuICAvKiogUGV0YWwgbGVuZ3RoIGluIHNvdXJjZSBwaXhlbHMgKi9cbiAgbGVuZ3RoOiBudW1iZXI7XG4gIC8qKiBQZXRhbCB3aWR0aCBpbiBzb3VyY2UgcGl4ZWxzICovXG4gIHdpZHRoOiBudW1iZXI7XG4gIC8qKiBQZWFrIG9wYWNpdHkgKi9cbiAgbWF4QWxwaGE6IG51bWJlcjtcbiAgLyoqIFdhdGVyY29sb3IgdGludCBpbmRleCAqL1xuICBwYWxldHRlSWR4OiBudW1iZXI7XG59XG5cbmZ1bmN0aW9uIG11bGJlcnJ5MzIoc2VlZDogbnVtYmVyKTogKCkgPT4gbnVtYmVyIHtcbiAgbGV0IGEgPSBzZWVkID4+PiAwO1xuICByZXR1cm4gKCkgPT4ge1xuICAgIGEgfD0gMDtcbiAgICBhID0gKGEgKyAweDZkMmI3OWY1KSB8IDA7XG4gICAgbGV0IHQgPSBNYXRoLmltdWwoYSBeIChhID4+PiAxNSksIDEgfCBhKTtcbiAgICB0ID0gKHQgKyBNYXRoLmltdWwodCBeICh0ID4+PiA3KSwgNjEgfCB0KSkgXiB0O1xuICAgIHJldHVybiAoKHQgXiAodCA+Pj4gMTQpKSA+Pj4gMCkgLyA0Mjk0OTY3Mjk2O1xuICB9O1xufVxuXG5mdW5jdGlvbiBjbGFtcDAxKHY6IG51bWJlcik6IG51bWJlciB7XG4gIHJldHVybiB2IDwgMCA/IDAgOiB2ID4gMSA/IDEgOiB2O1xufVxuXG5mdW5jdGlvbiByb3RhdGVQb2ludChwOiBQb2ludCwgcGl2b3Q6IFBvaW50LCBhbmdsZTogbnVtYmVyKTogUG9pbnQge1xuICBjb25zdCBkeCA9IHAueCAtIHBpdm90Lng7XG4gIGNvbnN0IGR5ID0gcC55IC0gcGl2b3QueTtcbiAgY29uc3QgYyA9IE1hdGguY29zKGFuZ2xlKTtcbiAgY29uc3QgcyA9IE1hdGguc2luKGFuZ2xlKTtcbiAgcmV0dXJuIHtcbiAgICB4OiBwaXZvdC54ICsgZHggKiBjIC0gZHkgKiBzLFxuICAgIHk6IHBpdm90LnkgKyBkeCAqIHMgKyBkeSAqIGMsXG4gIH07XG59XG5cbi8qKlxuICogQ3JlYXRlcyBhIGN1cmF0ZWQsIHNwYXJzZSBzZXQgb2YgZGVsaWNhdGUgcGluayBmbG93ZXIgcGV0YWxzIHRoYXQgZGV0YWNoXG4gKiBnZW50bHkgZnJvbSB0aGUgd2F0ZXJjb2xvciBmbG93ZXIgY2x1c3RlcnMgb24gYm90aCBicmFuY2hlcy5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNyZWF0ZUZhbGxpbmdQZXRhbHMoKTogRmFsbGluZ1BldGFsW10ge1xuICBjb25zdCByYW5kID0gbXVsYmVycnkzMigyMDI2MTIyOCk7XG4gIGNvbnN0IHBldGFsczogRmFsbGluZ1BldGFsW10gPSBbXTtcblxuICBjb25zdCBjcmVhdGVGb3JTaWRlID0gKHNpZGU6IC0xIHwgMSk6IHZvaWQgPT4ge1xuICAgIC8vIDYgcGV0YWxzIHBlciBzaWRlIGFjcm9zcyB0aGUgYnJhbmNoIGZsb3dlciBjbHVzdGVycywgc3RhZ2dlcmVkIHNvIDMtNCBkcmlmdCBhdCBvbmNlXG4gICAgY29uc3QgYW5jaG9yT3JkZXIgPSBzaWRlID09PSAtMSA/IFswLCAzLCA0LCA1LCAxLCA2XSA6IFswLCA0LCAzLCA2LCAyLCA1XTtcblxuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgYW5jaG9yT3JkZXIubGVuZ3RoOyBpKyspIHtcbiAgICAgIGNvbnN0IGFuY2hvciA9IEZMT1dFUl9BTkNIT1JTW2FuY2hvck9yZGVyW2ldXTtcbiAgICAgIGNvbnN0IGR1cmF0aW9uID0gNS40ICsgcmFuZCgpICogMi40O1xuICAgICAgY29uc3QgcmVzdEdhcCA9IDIuMCArIHJhbmQoKSAqIDMuMDtcbiAgICAgIGNvbnN0IHBlcmlvZCA9IGR1cmF0aW9uICsgcmVzdEdhcDtcbiAgICAgIC8vIFN0YWdnZXIgcGhhc2VzIGNsZWFubHkgc28gcGV0YWxzIGFyZSBhbHJlYWR5IGdlbnRseSBmYWxsaW5nIHdoZW4gc2NlbmUgc2V0dGxlc1xuICAgICAgY29uc3QgcGhhc2VPZmZzZXQgPSAoaSAvIGFuY2hvck9yZGVyLmxlbmd0aCkgKiBwZXJpb2QgKyAoc2lkZSA9PT0gMSA/IDEuMzUgOiAwLjI1KSArIHJhbmQoKSAqIDAuOTtcblxuICAgICAgLy8gRW5zdXJlIGxvd2VyIGZsb3dlcnMgaGF2ZSBhIHNsaWdodGx5IHNob3J0ZXIgZmFsbCBkaXN0YW5jZSBzbyB0aGV5IGZhZGUgYmVmb3JlIGNhbnZhcyBib3R0b21cbiAgICAgIGNvbnN0IG1heFNhZmVGYWxsID0gTWF0aC5tYXgoNDYsIE1hdGgubWluKDk2LCAyNTIgLSBhbmNob3IueSkpO1xuXG4gICAgICBwZXRhbHMucHVzaCh7XG4gICAgICAgIHNpZGUsXG4gICAgICAgIGFuY2hvcixcbiAgICAgICAgb2Zmc2V0WDogKHJhbmQoKSAtIDAuNSkgKiA5LFxuICAgICAgICBvZmZzZXRZOiAocmFuZCgpIC0gMC41KSAqIDYgKyAyLFxuICAgICAgICBwZXJpb2QsXG4gICAgICAgIGR1cmF0aW9uLFxuICAgICAgICBwaGFzZU9mZnNldCxcbiAgICAgICAgZmFsbERpc3Q6IG1heFNhZmVGYWxsICogKDAuNjggKyByYW5kKCkgKiAwLjI4KSxcbiAgICAgICAgd2luZERyaWZ0WDogKHJhbmQoKSAtIDAuMzIpICogMjYsXG4gICAgICAgIGZsdXR0ZXJBbXA6IDUuNSArIHJhbmQoKSAqIDUuNSxcbiAgICAgICAgZmx1dHRlckZyZXE6IDEuNTUgKyByYW5kKCkgKiAwLjk1LFxuICAgICAgICBiYXNlQW5nbGU6IHJhbmQoKSAqIE1hdGguUEkgKiAyLFxuICAgICAgICBzcGluU3BlZWQ6IChyYW5kKCkgPCAwLjUgPyAtMSA6IDEpICogKDAuMzUgKyByYW5kKCkgKiAwLjQ1KSxcbiAgICAgICAgdHVtYmxlRnJlcTogMS4zICsgcmFuZCgpICogMC45LFxuICAgICAgICBsZW5ndGg6IDguOCArIHJhbmQoKSAqIDMuMixcbiAgICAgICAgd2lkdGg6IDUuMCArIHJhbmQoKSAqIDEuOSxcbiAgICAgICAgbWF4QWxwaGE6IDAuODYgKyByYW5kKCkgKiAwLjEyLFxuICAgICAgICBwYWxldHRlSWR4OiBNYXRoLmZsb29yKHJhbmQoKSAqIFBFVEFMX1BBTEVUVEVTLmxlbmd0aCksXG4gICAgICB9KTtcbiAgICB9XG4gIH07XG5cbiAgY3JlYXRlRm9yU2lkZSgtMSk7XG4gIGNyZWF0ZUZvclNpZGUoMSk7XG4gIHJldHVybiBwZXRhbHM7XG59XG5cbi8qKlxuICogRHJhd3MgYSBzaW5nbGUgaGFuZC1wYWludGVkIHdhdGVyY29sb3IgcGluayBmbG93ZXIgcGV0YWwgY2VudGVyZWQgYXQgKDAsIDApLlxuICovXG5mdW5jdGlvbiBkcmF3V2F0ZXJjb2xvclBldGFsU2hhcGUoXG4gIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICBsZW5ndGg6IG51bWJlcixcbiAgd2lkdGg6IG51bWJlcixcbiAgcGFsZXR0ZTogUGV0YWxQYWxldHRlLFxuICBhbHBoYTogbnVtYmVyLFxuKTogdm9pZCB7XG4gIGNvbnN0IGhsID0gbGVuZ3RoICogMC41O1xuICBjb25zdCBodyA9IHdpZHRoICogMC41O1xuXG4gIGN0eC5zYXZlKCk7XG4gIGN0eC5nbG9iYWxBbHBoYSAqPSBhbHBoYTtcblxuICAvLyBEZWxpY2F0ZSBvcmdhbmljIHJvc2UtcGV0YWwgc2lsaG91ZXR0ZSAodGFwZXJlZCBiYXNlLCBzb2Z0bHkgbm90Y2hlZC9yb3VuZGVkIHRpcClcbiAgY3R4LmJlZ2luUGF0aCgpO1xuICBjdHgubW92ZVRvKC1obCwgMCk7XG4gIGN0eC5iZXppZXJDdXJ2ZVRvKC1obCAqIDAuNTUsIC1odyAqIDEuMTUsIGhsICogMC4zNSwgLWh3ICogMS4yLCBobCAqIDAuOTIsIC1odyAqIDAuMjUpO1xuICBjdHgucXVhZHJhdGljQ3VydmVUbyhobCAqIDEuMDYsIDAsIGhsICogMC45MiwgaHcgKiAwLjI1KTtcbiAgY3R4LmJlemllckN1cnZlVG8oaGwgKiAwLjM1LCBodyAqIDEuMiwgLWhsICogMC41NSwgaHcgKiAxLjE1LCAtaGwsIDApO1xuICBjdHguY2xvc2VQYXRoKCk7XG5cbiAgY29uc3QgZ3JhZCA9IGN0eC5jcmVhdGVMaW5lYXJHcmFkaWVudCgtaGwsIDAsIGhsLCAwKTtcbiAgZ3JhZC5hZGRDb2xvclN0b3AoMCwgcGFsZXR0ZS5iYXNlKTtcbiAgZ3JhZC5hZGRDb2xvclN0b3AoMC40NSwgcGFsZXR0ZS5taWQpO1xuICBncmFkLmFkZENvbG9yU3RvcCgxLCBwYWxldHRlLnRpcCk7XG4gIGN0eC5maWxsU3R5bGUgPSBncmFkO1xuICBjdHguZmlsbCgpO1xuXG4gIC8vIFdoaXNwZXItc29mdCB3YXRlcmNvbG9yIHBpZ21lbnQgcmltXG4gIGN0eC5zdHJva2VTdHlsZSA9IHBhbGV0dGUuZWRnZTtcbiAgY3R4LmxpbmVXaWR0aCA9IDAuNjU7XG4gIGN0eC5zdHJva2UoKTtcblxuICAvLyBTdWJ0bGUgcGFsZSB3YXRlcmNvbG9yIGNlbnRyYWwgdmVpbiBoaWdobGlnaHRcbiAgY3R4LmJlZ2luUGF0aCgpO1xuICBjdHgubW92ZVRvKC1obCAqIDAuNjUsIDApO1xuICBjdHgucXVhZHJhdGljQ3VydmVUbygwLCAtaHcgKiAwLjEyLCBobCAqIDAuNTUsIDApO1xuICBjdHguc3Ryb2tlU3R5bGUgPSAncmdiYSgyNTUsIDI0MCwgMjM2LCAwLjQ1KSc7XG4gIGN0eC5saW5lV2lkdGggPSAwLjU1O1xuICBjdHguc3Ryb2tlKCk7XG5cbiAgY3R4LnJlc3RvcmUoKTtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBCcmFuY2hTd2F5U25hcHNob3Qge1xuICBicmFuY2hMZWZ0QW5nbGU6IG51bWJlcjtcbiAgYnJhbmNoUGVyY2hBbmdsZTogbnVtYmVyO1xufVxuXG4vKipcbiAqIFJlbmRlcnMgYWxsIGFjdGl2ZSBmYWxsaW5nIHBpbmsgZmxvd2VyIHBldGFscyBpbiBzeW1tZXRyaWNhbCBiYW5uZXIgc3BhY2UuXG4gKiBQdXJlbHkgZGV0ZXJtaW5pc3RpYyBmcm9tIHRpbWVTZWMgc28gc2VlaygpL3NpbSgpIHN0YXkgZXhhY3QuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBkcmF3RmFsbGluZ1BldGFscyhcbiAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gIHBldGFsczogRmFsbGluZ1BldGFsW10sXG4gIHQ6IG51bWJlcixcbiAgcGFpckhhbGZXaWR0aDogbnVtYmVyLFxuICBwYWlySGVpZ2h0OiBudW1iZXIsXG4gIGJyYW5jaExlZnRQaXZvdDogUG9pbnQsXG4gIGJyYW5jaFBlcmNoUGl2b3Q6IFBvaW50LFxuICBnZXRCcmFuY2hTd2F5QXQ6IChzaWRlOiAtMSB8IDEsIHRpbWVTZWM6IG51bWJlcikgPT4gQnJhbmNoU3dheVNuYXBzaG90LFxuKTogdm9pZCB7XG4gIGN0eC5zYXZlKCk7XG5cbiAgZm9yIChjb25zdCBwIG9mIHBldGFscykge1xuICAgIGNvbnN0IGN5Y2xlVGltZSA9IHQgKyBwLnBoYXNlT2Zmc2V0O1xuICAgIGNvbnN0IGN5Y2xlSW5kZXggPSBNYXRoLmZsb29yKGN5Y2xlVGltZSAvIHAucGVyaW9kKTtcbiAgICBjb25zdCBsb2NhbEFnZSA9IGN5Y2xlVGltZSAtIGN5Y2xlSW5kZXggKiBwLnBlcmlvZDtcbiAgICBpZiAobG9jYWxBZ2UgPCAwIHx8IGxvY2FsQWdlID4gcC5kdXJhdGlvbikgY29udGludWU7XG5cbiAgICBjb25zdCB1ID0gbG9jYWxBZ2UgLyBwLmR1cmF0aW9uOyAvLyAwLi4xIG5vcm1hbGl6ZWQgbGlmZVxuICAgIGNvbnN0IHNwYXduVGltZSA9IE1hdGgubWF4KDAsIHQgLSBsb2NhbEFnZSk7XG5cbiAgICAvLyBTdWJ0bGUgcGVyLWN5Y2xlIHZhcmlhdGlvbiBzbyBjb25zZWN1dGl2ZSBwZXRhbHMgZnJvbSB0aGUgc2FtZSBmbG93ZXIgZmVlbCB1bmlxdWVcbiAgICBjb25zdCBjeWNsZUppdHRlciA9IE1hdGguc2luKGN5Y2xlSW5kZXggKiAyLjM5OTk2ICsgcC5waGFzZU9mZnNldCk7XG4gICAgY29uc3QgY3ljbGVKaXR0ZXIyID0gTWF0aC5jb3MoY3ljbGVJbmRleCAqIDEuNjE4MDMgKyBwLnBoYXNlT2Zmc2V0ICogMC43KTtcblxuICAgIC8vIEV2YWx1YXRlIHRoZSBleGFjdCBzd2F5ZWQgZmxvd2VyIHBvc2l0aW9uIGF0IHRoZSBtb21lbnQgdGhpcyBwZXRhbCBkZXRhY2hlZFxuICAgIGNvbnN0IHN3YXlBdFNwYXduID0gZ2V0QnJhbmNoU3dheUF0KHAuc2lkZSwgc3Bhd25UaW1lKTtcbiAgICBjb25zdCBwaXZvdCA9IHAuYW5jaG9yLmJyYW5jaCA9PT0gJ2xlZnQnID8gYnJhbmNoTGVmdFBpdm90IDogYnJhbmNoUGVyY2hQaXZvdDtcbiAgICBjb25zdCBicmFuY2hBbmdsZSA9XG4gICAgICBwLmFuY2hvci5icmFuY2ggPT09ICdsZWZ0JyA/IHN3YXlBdFNwYXduLmJyYW5jaExlZnRBbmdsZSA6IHN3YXlBdFNwYXduLmJyYW5jaFBlcmNoQW5nbGU7XG5cbiAgICBjb25zdCByYXdPcmlnaW46IFBvaW50ID0ge1xuICAgICAgeDogcC5hbmNob3IueCArIHAub2Zmc2V0WCArIGN5Y2xlSml0dGVyICogMy4yLFxuICAgICAgeTogcC5hbmNob3IueSArIHAub2Zmc2V0WSArIGN5Y2xlSml0dGVyMiAqIDIuMixcbiAgICB9O1xuICAgIGNvbnN0IG9yaWdpbiA9IHJvdGF0ZVBvaW50KHJhd09yaWdpbiwgcGl2b3QsIGJyYW5jaEFuZ2xlKTtcblxuICAgIC8vIFNvZnQgZWFzZS1pbiBkb3dud2FyZCBkcmlmdCArIGdlbnRsZSBwZW5kdWx1bSBmbHV0dGVyIFMtY3VydmVcbiAgICBjb25zdCBmYWxsQ3VydmUgPSBNYXRoLnBvdyh1LCAxLjEyKTtcbiAgICBjb25zdCBmbHV0dGVyUGhhc2UgPSBsb2NhbEFnZSAqIHAuZmx1dHRlckZyZXEgKyBwLnBoYXNlT2Zmc2V0ICsgY3ljbGVKaXR0ZXIgKiAxLjQ7XG4gICAgY29uc3QgZmx1dHRlckVudmVsb3BlID0gY2xhbXAwMSh1IC8gMC4xOCk7XG4gICAgY29uc3QgZmx1dHRlclggPSBNYXRoLnNpbihmbHV0dGVyUGhhc2UpICogcC5mbHV0dGVyQW1wICogZmx1dHRlckVudmVsb3BlO1xuICAgIC8vIFNsaWdodCB1cHdhcmQgYnVveWFuY3kgbGlmdCBhdCB0aGUgYXBleCBvZiBlYWNoIGhvcml6b250YWwgZmx1dHRlciBzd2luZ1xuICAgIGNvbnN0IGZsdXR0ZXJMaWZ0WSA9IC1NYXRoLmFicyhNYXRoLmNvcyhmbHV0dGVyUGhhc2UpKSAqIDEuNiAqIGZsdXR0ZXJFbnZlbG9wZTtcblxuICAgIGNvbnN0IHNyY1ggPSBvcmlnaW4ueCArIHAud2luZERyaWZ0WCAqIHUgKyBmbHV0dGVyWCArIGN5Y2xlSml0dGVyMiAqIDUgKiB1O1xuICAgIGNvbnN0IHNyY1kgPSBvcmlnaW4ueSArIHAuZmFsbERpc3QgKiBmYWxsQ3VydmUgKyBmbHV0dGVyTGlmdFk7XG5cbiAgICAvLyBTbW9vdGggZmFkZS1pbiBhcyBwZXRhbCBkZXRhY2hlcyBmcm9tIGZsb3dlciwgZ3JhY2VmdWwgZmFkZS1vdXQgbmVhciBlbmQgb2YgZmFsbFxuICAgIGNvbnN0IGZhZGVJbiA9IGNsYW1wMDEodSAvIDAuMTIpO1xuICAgIGNvbnN0IGZhZGVPdXQgPSBjbGFtcDAxKCgxIC0gdSkgLyAwLjMwKTtcbiAgICBjb25zdCBhbHBoYSA9IHAubWF4QWxwaGEgKiBmYWRlSW4gKiBmYWRlT3V0ICogZmFkZU91dDtcbiAgICBpZiAoYWxwaGEgPD0gMC4wMTUpIGNvbnRpbnVlO1xuXG4gICAgLy8gQ29udmVydCBmcm9tIHBlYWNvY2sgc291cmNlIHNwYWNlIHRvIHN5bW1ldHJpY2FsIGJhbm5lciBzcGFjZVxuICAgIGNvbnN0IGJ4ID0gcC5zaWRlID09PSAtMSA/IHNyY1ggLSBwYWlySGFsZldpZHRoIDogcGFpckhhbGZXaWR0aCAtIHNyY1g7XG4gICAgY29uc3QgYnkgPSBzcmNZIC0gcGFpckhlaWdodCAqIDAuNTtcblxuICAgIC8vIEdlbnRsZSBmbHV0dGVyIHRpbHQgKyBzbG93IHNwaW4gKyBzdWJ0bGUgM0QgZm9yZXNob3J0ZW5pbmcgdHVtYmxlXG4gICAgY29uc3QgdGlsdEZyb21GbHV0dGVyID0gTWF0aC5jb3MoZmx1dHRlclBoYXNlKSAqIDAuNDI7XG4gICAgY29uc3QgYW5nbGUgPVxuICAgICAgKHAuYmFzZUFuZ2xlICsgbG9jYWxBZ2UgKiBwLnNwaW5TcGVlZCArIHRpbHRGcm9tRmx1dHRlciArIGN5Y2xlSml0dGVyICogMC44KSAqXG4gICAgICAocC5zaWRlID09PSAxID8gLTEgOiAxKTtcbiAgICBjb25zdCB0dW1ibGVTY2FsZVkgPSAwLjY0ICsgMC4zNiAqIE1hdGguY29zKGxvY2FsQWdlICogcC50dW1ibGVGcmVxICsgcC5waGFzZU9mZnNldCk7XG5cbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC50cmFuc2xhdGUoYngsIGJ5KTtcbiAgICBjdHgucm90YXRlKGFuZ2xlKTtcbiAgICBjdHguc2NhbGUoMSwgdHVtYmxlU2NhbGVZKTtcbiAgICBkcmF3V2F0ZXJjb2xvclBldGFsU2hhcGUoY3R4LCBwLmxlbmd0aCwgcC53aWR0aCwgUEVUQUxfUEFMRVRURVNbcC5wYWxldHRlSWR4XSwgYWxwaGEpO1xuICAgIGN0eC5yZXN0b3JlKCk7XG4gIH1cblxuICBjdHgucmVzdG9yZSgpO1xufVxuIiwgImltcG9ydCB7IE9jZWxsdXNHbGludCwgU2hpbW1lck1vdGUgfSBmcm9tICcuL3R5cGVzJztcblxuLyoqIEFudGlxdWUtZ29sZCBSR0IgKCNENEFGMzcgPSAyMTIsIDE3NSwgNTUpICovXG5jb25zdCBBTlRJUVVFX0dPTERfUkdCID0gJzIxMiwgMTc1LCA1NSc7XG5jb25zdCBXQVJNX0dPTERfSElHSExJR0hUX1JHQiA9ICcyNDYsIDIyNCwgMTUyJztcblxuLyoqIEtleSB0YWlsIGZlYXRoZXIgZXllLXNwb3QgKG9jZWxsdXMpIGxvY2F0aW9ucyBpbiAzMTJ4MjM1IHNvdXJjZSBjb29yZGluYXRlcyAqL1xuZXhwb3J0IGNvbnN0IE9DRUxMVVNfR0xJTlRTOiBPY2VsbHVzR2xpbnRbXSA9IFtcbiAgeyB4OiAxMzIsIHk6IDEyMiwgcmFkaXVzOiA1LjUsIHBoYXNlOiAwLjEgfSxcbiAgeyB4OiAxMTIsIHk6IDE0MiwgcmFkaXVzOiA2LjIsIHBoYXNlOiAwLjkgfSxcbiAgeyB4OiAxMzgsIHk6IDE0MSwgcmFkaXVzOiA1LjIsIHBoYXNlOiAxLjUgfSxcbiAgeyB4OiA5MiwgeTogMTYyLCByYWRpdXM6IDYuNiwgcGhhc2U6IDIuMiB9LFxuICB7IHg6IDExOCwgeTogMTY0LCByYWRpdXM6IDUuOCwgcGhhc2U6IDIuOSB9LFxuICB7IHg6IDcxLCB5OiAxODQsIHJhZGl1czogNy4wLCBwaGFzZTogMy42IH0sXG4gIHsgeDogOTYsIHk6IDE4OCwgcmFkaXVzOiA2LjQsIHBoYXNlOiA0LjQgfSxcbiAgeyB4OiA2NCwgeTogMjA2LCByYWRpdXM6IDYuMCwgcGhhc2U6IDUuMSB9LFxuXTtcblxuLyoqIERldGVybWluaXN0aWMgUFJORyBmb3IgYXJ0ZnVsbHkgYmFsYW5jZWQgZHVzdCBtb3RlIHBsYWNlbWVudCBuZWFyIHRhaWwgZmVhdGhlcnMgKi9cbmZ1bmN0aW9uIG11bGJlcnJ5MzIoc2VlZDogbnVtYmVyKTogKCkgPT4gbnVtYmVyIHtcbiAgbGV0IGEgPSBzZWVkID4+PiAwO1xuICByZXR1cm4gKCkgPT4ge1xuICAgIGEgfD0gMDtcbiAgICBhID0gKGEgKyAweDZkMmI3OWY1KSB8IDA7XG4gICAgbGV0IHQgPSBNYXRoLmltdWwoYSBeIChhID4+PiAxNSksIDEgfCBhKTtcbiAgICB0ID0gKHQgKyBNYXRoLmltdWwodCBeICh0ID4+PiA3KSwgNjEgfCB0KSkgXiB0O1xuICAgIHJldHVybiAoKHQgXiAodCA+Pj4gMTQpKSA+Pj4gMCkgLyA0Mjk0OTY3Mjk2O1xuICB9O1xufVxuXG4vKipcbiAqIEdlbmVyYXRlcyBhIG1pbmltYWwsIHN1YnRsZSBzY2F0dGVyaW5nIG9mIHRpbnkgdHdpbmtsaW5nIGFudGlxdWUtZ29sZCAoI0Q0QUYzNylcbiAqIGR1c3QgbW90ZXMgbmVzdGxlZCBleGNsdXNpdmVseSBuZWFyIHRoZSB0YWlsIGZlYXRoZXJzIG9mIGVhY2ggcGVhY29jay5cbiAqL1xuZXhwb3J0IGZ1bmN0aW9uIGNyZWF0ZVNoaW1tZXJNb3RlcygpOiBTaGltbWVyTW90ZVtdIHtcbiAgY29uc3QgcmFuZCA9IG11bGJlcnJ5MzIoMjAyNjEyMjUpO1xuICBjb25zdCBtb3RlczogU2hpbW1lck1vdGVbXSA9IFtdO1xuXG4gIGNvbnN0IGNyZWF0ZUZvclNpZGUgPSAoc2lkZTogLTEgfCAxKTogdm9pZCA9PiB7XG4gICAgLy8gOSB0aW55LCBzdWJ0bGUgYW50aXF1ZS1nb2xkIGR1c3QgbW90ZXMgZmxvYXRpbmcgbmVhciB0aGUgdGFpbCBwbHVtZVxuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgOTsgaSsrKSB7XG4gICAgICBjb25zdCB0ID0gaSAvIDg7XG4gICAgICBjb25zdCBzcGluZVggPSAxNDQgLSB0ICogOTg7XG4gICAgICBjb25zdCBzcGluZVkgPSAxMTQgKyB0ICogMTA2O1xuICAgICAgY29uc3Qgc3ByZWFkWCA9IChyYW5kKCkgLSAwLjUpICogNDI7XG4gICAgICBjb25zdCBzcHJlYWRZID0gKHJhbmQoKSAtIDAuNSkgKiAzMDtcbiAgICAgIG1vdGVzLnB1c2goe1xuICAgICAgICBzaWRlLFxuICAgICAgICBiYXNlWDogc3BpbmVYICsgc3ByZWFkWCxcbiAgICAgICAgYmFzZVk6IHNwaW5lWSArIHNwcmVhZFksXG4gICAgICAgIGRyaWZ0WDogMy4wICsgcmFuZCgpICogNS4wLFxuICAgICAgICBkcmlmdFk6IDQuNSArIHJhbmQoKSAqIDcuMCxcbiAgICAgICAgc3BlZWQ6IDAuNDUgKyByYW5kKCkgKiAwLjQ1LFxuICAgICAgICBwaGFzZTogcmFuZCgpICogTWF0aC5QSSAqIDIsXG4gICAgICAgIHJhZGl1czogMS4wICsgcmFuZCgpICogMS4xNSxcbiAgICAgICAgbWF4QWxwaGE6IDAuNDYgKyByYW5kKCkgKiAwLjM0LFxuICAgICAgICBpc1N0YXI6IGkgJSAyID09PSAwLFxuICAgICAgfSk7XG4gICAgfVxuICB9O1xuXG4gIGNyZWF0ZUZvclNpZGUoLTEpO1xuICBjcmVhdGVGb3JTaWRlKDEpO1xuICByZXR1cm4gbW90ZXM7XG59XG5cbi8qKlxuICogRHJhd3MgYSB0aW55LCBkZWxpY2F0ZSBhbnRpcXVlLWdvbGQgKCNENEFGMzcpIHR3aW5rbGluZyBkdXN0IG1vdGUuXG4gKi9cbmV4cG9ydCBmdW5jdGlvbiBkcmF3U2hpbW1lck1vdGUoXG4gIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICB4OiBudW1iZXIsXG4gIHk6IG51bWJlcixcbiAgcmFkaXVzOiBudW1iZXIsXG4gIGFscGhhOiBudW1iZXIsXG4gIGlzU3RhcjogYm9vbGVhbixcbik6IHZvaWQge1xuICBpZiAoYWxwaGEgPD0gMC4wMTUpIHJldHVybjtcblxuICAvLyBTb2Z0IHdhcm0gYW50aXF1ZS1nb2xkIGhhbG9cbiAgY29uc3QgaGFsb1IgPSByYWRpdXMgKiAyLjg7XG4gIGNvbnN0IGdyYWQgPSBjdHguY3JlYXRlUmFkaWFsR3JhZGllbnQoeCwgeSwgMCwgeCwgeSwgaGFsb1IpO1xuICBncmFkLmFkZENvbG9yU3RvcCgwLCBgcmdiYSgke0FOVElRVUVfR09MRF9SR0J9LCAkeyhhbHBoYSAqIDAuOTIpLnRvRml4ZWQoMyl9KWApO1xuICBncmFkLmFkZENvbG9yU3RvcCgwLjQsIGByZ2JhKCR7QU5USVFVRV9HT0xEX1JHQn0sICR7KGFscGhhICogMC40MikudG9GaXhlZCgzKX0pYCk7XG4gIGdyYWQuYWRkQ29sb3JTdG9wKDEsIGByZ2JhKCR7QU5USVFVRV9HT0xEX1JHQn0sIDApYCk7XG4gIGN0eC5maWxsU3R5bGUgPSBncmFkO1xuICBjdHguYmVnaW5QYXRoKCk7XG4gIGN0eC5hcmMoeCwgeSwgaGFsb1IsIDAsIE1hdGguUEkgKiAyKTtcbiAgY3R4LmZpbGwoKTtcblxuICBpZiAoaXNTdGFyKSB7XG4gICAgLy8gVGlueSA0LXBvaW50IGFudGlxdWUgZ29sZCBzcGFya2xlXG4gICAgY29uc3QgYXJtID0gcmFkaXVzICogMi4zO1xuICAgIGNvbnN0IGNvcmUgPSByYWRpdXMgKiAwLjM7XG4gICAgY3R4LmZpbGxTdHlsZSA9IGByZ2JhKCR7QU5USVFVRV9HT0xEX1JHQn0sICR7KGFscGhhICogMC45KS50b0ZpeGVkKDMpfSlgO1xuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHgubW92ZVRvKHgsIHkgLSBhcm0pO1xuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKHggKyBjb3JlLCB5IC0gY29yZSwgeCArIGFybSwgeSk7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oeCArIGNvcmUsIHkgKyBjb3JlLCB4LCB5ICsgYXJtKTtcbiAgICBjdHgucXVhZHJhdGljQ3VydmVUbyh4IC0gY29yZSwgeSArIGNvcmUsIHggLSBhcm0sIHkpO1xuICAgIGN0eC5xdWFkcmF0aWNDdXJ2ZVRvKHggLSBjb3JlLCB5IC0gY29yZSwgeCwgeSAtIGFybSk7XG4gICAgY3R4LmNsb3NlUGF0aCgpO1xuICAgIGN0eC5maWxsKCk7XG5cbiAgICBjdHguZmlsbFN0eWxlID0gYHJnYmEoJHtXQVJNX0dPTERfSElHSExJR0hUX1JHQn0sICR7KGFscGhhICogMC44MikudG9GaXhlZCgzKX0pYDtcbiAgICBjdHguYmVnaW5QYXRoKCk7XG4gICAgY3R4LmFyYyh4LCB5LCByYWRpdXMgKiAwLjM4LCAwLCBNYXRoLlBJICogMik7XG4gICAgY3R4LmZpbGwoKTtcbiAgfVxufVxuIiwgImltcG9ydCB7IEZhbGxpbmdQZXRhbCwgQnJhbmNoU3dheVNuYXBzaG90LCBjcmVhdGVGYWxsaW5nUGV0YWxzLCBkcmF3RmFsbGluZ1BldGFscyB9IGZyb20gJy4vcGV0YWxzJztcbmltcG9ydCB7IE9DRUxMVVNfR0xJTlRTLCBkcmF3U2hpbW1lck1vdGUgfSBmcm9tICcuL3NoaW1tZXInO1xuaW1wb3J0IHsgQW5pbWF0aW9uUGhhc2UsIFBlYWNvY2tSaWcsIFNoaW1tZXJNb3RlIH0gZnJvbSAnLi90eXBlcyc7XG5cbi8qKlxuICogU3ltbWV0cmljYWwgd2lkZSBjb21wb3NpdGlvbjpcbiAqIC0gRWFjaCBwZWFjb2NrIHNvdXJjZSBpcyAzMTIgeCAyMzUgKGJlYWsgdGlwIGF0IHg9MjU4LCByaWdodG1vc3QgZmxvd2VyIGF0IHg9MzA5KS5cbiAqIC0gUEFJUl9IQUxGX1dJRFRIID0gMzI0IGxlYXZlcyBhIGdlbmVyb3VzLCBjbGVhbiB+MTMycHggYmVhay10by1iZWFrICh+MTc2cHggY2hlc3QtdG8tY2hlc3QpXG4gKiAgIG9wZW4gY2VudGVyIGJyZWF0aGluZyBzcGFjZSBzbyBhIHJveWFsIHBhbGFjZSBtZWRhbGxpb24gc2l0cyBzZWFtbGVzc2x5IGJldHdlZW4gdGhlbSxcbiAqICAgd2hpbGUga2VlcGluZyBsb3dlciBmbG9yYWwgdGlwcyBjbGVhbmx5IHNlcGFyYXRlZCAofjMwcHggZ2FwKS5cbiAqIC0gVG90YWwgbG9naWNhbCBib3g6IDY5MiB4IDI5OCAofjIuMzI6MSwgaWRlYWwgZm9yIDQyMHgyMDAgd2lkZSBob3Jpem9udGFsIGJhbm5lcnMpLlxuICovXG5jb25zdCBQQUlSX0hBTEZfV0lEVEggPSAzMjQ7XG5jb25zdCBQQUlSX1dJRFRIID0gUEFJUl9IQUxGX1dJRFRIICogMjtcbmNvbnN0IFBBSVJfSEVJR0hUID0gMjM1O1xuY29uc3QgUEFEX1ggPSAyMjtcbmNvbnN0IFBBRF9UT1AgPSAzNjtcbmNvbnN0IFBBRF9CT1RUT00gPSAyNjtcblxuY29uc3QgVEFJTF9TVFJJUFMgPSAzMjtcblxuLyoqIFRpbWluZyBjb25zdGFudHMgKHNlY29uZHMpICovXG5jb25zdCBMRUZUX0ZMWV9TVEFSVCA9IDAuMDtcbmNvbnN0IFJJR0hUX0ZMWV9TVEFSVCA9IDAuNztcbmNvbnN0IEZMWV9EVVJBVElPTiA9IDEuNjU7IC8vIExlZnQgbGFuZHMgYXQgMS42NXMsIFJpZ2h0IGxhbmRzIGF0IDIuMzVzIChib3RoIHdpdGhpbiAwcy0yLjVzKVxuY29uc3QgTEVGVF9GTEFSRV9TVEFSVCA9IDIuNTtcbmNvbnN0IFJJR0hUX0ZMQVJFX1NUQVJUID0gMi43O1xuY29uc3QgRkxBUkVfRFVSQVRJT04gPSAxLjg1OyAvLyAyLjVzLTQuNTVzXG5cbmZ1bmN0aW9uIGNsYW1wMDEodjogbnVtYmVyKTogbnVtYmVyIHtcbiAgcmV0dXJuIHYgPCAwID8gMCA6IHYgPiAxID8gMSA6IHY7XG59XG5cbmZ1bmN0aW9uIGVhc2VPdXRDdWJpYyh0OiBudW1iZXIpOiBudW1iZXIge1xuICBjb25zdCB1ID0gMSAtIGNsYW1wMDEodCk7XG4gIHJldHVybiAxIC0gdSAqIHUgKiB1O1xufVxuXG5mdW5jdGlvbiBlYXNlSW5PdXRTaW5lKHQ6IG51bWJlcik6IG51bWJlciB7XG4gIHJldHVybiAwLjUgLSAwLjUgKiBNYXRoLmNvcyhNYXRoLlBJICogY2xhbXAwMSh0KSk7XG59XG5cbmZ1bmN0aW9uIHNtb290aFB1bHNlKHQ6IG51bWJlciwgc3RhcnQ6IG51bWJlciwgZHVyYXRpb246IG51bWJlcik6IG51bWJlciB7XG4gIGlmICh0IDw9IHN0YXJ0IHx8IHQgPj0gc3RhcnQgKyBkdXJhdGlvbikgcmV0dXJuIDA7XG4gIGNvbnN0IHUgPSAodCAtIHN0YXJ0KSAvIGR1cmF0aW9uO1xuICByZXR1cm4gTWF0aC5zaW4oTWF0aC5QSSAqIHUpO1xufVxuXG5pbnRlcmZhY2UgQmlyZFNwcmluZ1N0YXRlIHtcbiAga2FsZ2lBbmdsZTogbnVtYmVyO1xuICBrYWxnaVZlbDogbnVtYmVyO1xuICBwcmV2SGVhZFRvdGFsOiBudW1iZXI7XG4gIGluaXRpYWxpemVkOiBib29sZWFuO1xufVxuXG5pbnRlcmZhY2UgQmlyZFBvc2Uge1xuICBmbHlQcm9ncmVzczogbnVtYmVyOyAvLyAwLi4xXG4gIGxhbmRlZDogYm9vbGVhbjtcbiAgc2luY2VMYW5kOiBudW1iZXI7XG4gIGFscGhhOiBudW1iZXI7XG4gIGZsaWdodFg6IG51bWJlcjtcbiAgZmxpZ2h0WTogbnVtYmVyO1xuICBmbGlnaHRQaXRjaDogbnVtYmVyO1xuICBicmFuY2hMZWZ0QW5nbGU6IG51bWJlcjtcbiAgYnJhbmNoUGVyY2hBbmdsZTogbnVtYmVyO1xuICBoaXBDcm91Y2hZOiBudW1iZXI7XG4gIGJyZWF0aDogbnVtYmVyO1xuICBwb2lzZUFuZ2xlOiBudW1iZXI7XG4gIGxlZ1R1Y2tBbmdsZTogbnVtYmVyO1xuICB3aW5nQW5nbGU6IG51bWJlcjtcbiAgd2luZ1NjYWxlWTogbnVtYmVyO1xuICB3aW5nU3ByZWFkWDogbnVtYmVyO1xuICBiYWNrV2luZ0FscGhhOiBudW1iZXI7XG4gIGJhY2tXaW5nQW5nbGU6IG51bWJlcjtcbiAgbmVja0FuZ2xlOiBudW1iZXI7XG4gIGhlYWRBbmdsZTogbnVtYmVyO1xuICBibGlua0Ftb3VudDogbnVtYmVyO1xuICB0YWlsTGlmdEFuZ2xlOiBudW1iZXI7XG4gIGZsYXJlQW1vdW50OiBudW1iZXI7XG4gIHNoaW1tZXJCb29zdDogbnVtYmVyO1xufVxuXG5leHBvcnQgY2xhc3MgUGVhY29ja0Jhbm5lclJlbmRlcmVyIHtcbiAgcHJpdmF0ZSByaWc6IFBlYWNvY2tSaWc7XG4gIHByaXZhdGUgbW90ZXM6IFNoaW1tZXJNb3RlW107XG4gIHByaXZhdGUgcGV0YWxzOiBGYWxsaW5nUGV0YWxbXTtcbiAgcHJpdmF0ZSB0YWlsU2NyYXRjaENhbnZhczogSFRNTENhbnZhc0VsZW1lbnQ7XG4gIHByaXZhdGUgdGFpbFNjcmF0Y2hDdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRDtcbiAgcHJpdmF0ZSBsZWZ0U3ByaW5nOiBCaXJkU3ByaW5nU3RhdGUgPSB7XG4gICAga2FsZ2lBbmdsZTogMCxcbiAgICBrYWxnaVZlbDogMCxcbiAgICBwcmV2SGVhZFRvdGFsOiAwLFxuICAgIGluaXRpYWxpemVkOiBmYWxzZSxcbiAgfTtcbiAgcHJpdmF0ZSByaWdodFNwcmluZzogQmlyZFNwcmluZ1N0YXRlID0ge1xuICAgIGthbGdpQW5nbGU6IDAsXG4gICAga2FsZ2lWZWw6IDAsXG4gICAgcHJldkhlYWRUb3RhbDogMCxcbiAgICBpbml0aWFsaXplZDogZmFsc2UsXG4gIH07XG5cbiAgY29uc3RydWN0b3IocmlnOiBQZWFjb2NrUmlnLCBtb3RlczogU2hpbW1lck1vdGVbXSkge1xuICAgIHRoaXMucmlnID0gcmlnO1xuICAgIHRoaXMubW90ZXMgPSBtb3RlcztcbiAgICB0aGlzLnBldGFscyA9IGNyZWF0ZUZhbGxpbmdQZXRhbHMoKTtcbiAgICB0aGlzLnRhaWxTY3JhdGNoQ2FudmFzID0gZG9jdW1lbnQuY3JlYXRlRWxlbWVudCgnY2FudmFzJyk7XG4gICAgdGhpcy50YWlsU2NyYXRjaENhbnZhcy53aWR0aCA9IHJpZy50YWlsQWxpZ25lZENhbnZhcy53aWR0aCArIDMyO1xuICAgIHRoaXMudGFpbFNjcmF0Y2hDYW52YXMuaGVpZ2h0ID0gcmlnLnRhaWxBbGlnbmVkQ2FudmFzLmhlaWdodCArIDUyO1xuICAgIHRoaXMudGFpbFNjcmF0Y2hDdHggPSB0aGlzLnRhaWxTY3JhdGNoQ2FudmFzLmdldENvbnRleHQoJzJkJykhO1xuICAgIHRoaXMudGFpbFNjcmF0Y2hDdHguaW1hZ2VTbW9vdGhpbmdFbmFibGVkID0gdHJ1ZTtcbiAgICB0aGlzLnRhaWxTY3JhdGNoQ3R4LmltYWdlU21vb3RoaW5nUXVhbGl0eSA9ICdoaWdoJztcbiAgfVxuXG4gIHB1YmxpYyByZXNldFNwcmluZ3MoKTogdm9pZCB7XG4gICAgdGhpcy5sZWZ0U3ByaW5nID0geyBrYWxnaUFuZ2xlOiAwLCBrYWxnaVZlbDogMCwgcHJldkhlYWRUb3RhbDogMCwgaW5pdGlhbGl6ZWQ6IGZhbHNlIH07XG4gICAgdGhpcy5yaWdodFNwcmluZyA9IHsga2FsZ2lBbmdsZTogMCwga2FsZ2lWZWw6IDAsIHByZXZIZWFkVG90YWw6IDAsIGluaXRpYWxpemVkOiBmYWxzZSB9O1xuICB9XG5cbiAgcHVibGljIGdldFBoYXNlKHRpbWVTZWM6IG51bWJlcik6IEFuaW1hdGlvblBoYXNlIHtcbiAgICBpZiAodGltZVNlYyA8IDIuNSkgcmV0dXJuICdmbHktaW4nO1xuICAgIGlmICh0aW1lU2VjIDwgNC41NSkgcmV0dXJuICdmbGFyZSc7XG4gICAgcmV0dXJuICdpZGxlJztcbiAgfVxuXG4gIHB1YmxpYyBpc0xlZnRMYW5kZWQodGltZVNlYzogbnVtYmVyKTogYm9vbGVhbiB7XG4gICAgcmV0dXJuIHRpbWVTZWMgPj0gTEVGVF9GTFlfU1RBUlQgKyBGTFlfRFVSQVRJT047XG4gIH1cblxuICBwdWJsaWMgaXNSaWdodExhbmRlZCh0aW1lU2VjOiBudW1iZXIpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdGltZVNlYyA+PSBSSUdIVF9GTFlfU1RBUlQgKyBGTFlfRFVSQVRJT047XG4gIH1cblxuICAvKipcbiAgICogQWR2YW5jZXMga2FsZ2kgZGFtcGVkIHNwcmluZyBwaHlzaWNzIGluIGZpeGVkIHNtYWxsIHN0ZXBzIHNvIGJlaGF2aW9yIGlzXG4gICAqIGlkZW50aWNhbCBkdXJpbmcgcmVhbC10aW1lIHBsYXliYWNrIGFuZCBkZXRlcm1pbmlzdGljIHNpbSgpL3NlZWsoKS5cbiAgICovXG4gIHB1YmxpYyBzdGVwUGh5c2ljcyh0aW1lU2VjOiBudW1iZXIsIGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCBzYWZlRHQgPSBNYXRoLm1pbihNYXRoLm1heChkdCwgMCksIDAuMSk7XG4gICAgY29uc3Qgc3ViU3RlcHMgPSBNYXRoLm1heCgxLCBNYXRoLmNlaWwoc2FmZUR0IC8gKDEgLyA2MCkpKTtcbiAgICBjb25zdCBoID0gc2FmZUR0IC8gc3ViU3RlcHM7XG5cbiAgICBmb3IgKGxldCBzID0gMDsgcyA8IHN1YlN0ZXBzOyBzKyspIHtcbiAgICAgIGNvbnN0IHQgPSB0aW1lU2VjIC0gc2FmZUR0ICsgKHMgKyAxKSAqIGg7XG4gICAgICB0aGlzLnN0ZXBLYWxnaVNwcmluZyh0aGlzLmxlZnRTcHJpbmcsIC0xLCB0LCBoKTtcbiAgICAgIHRoaXMuc3RlcEthbGdpU3ByaW5nKHRoaXMucmlnaHRTcHJpbmcsIDEsIHQsIGgpO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgc3RlcEthbGdpU3ByaW5nKHNwcmluZzogQmlyZFNwcmluZ1N0YXRlLCBzaWRlOiAtMSB8IDEsIHQ6IG51bWJlciwgZHQ6IG51bWJlcik6IHZvaWQge1xuICAgIGNvbnN0IHBvc2UgPSB0aGlzLmNvbXB1dGVQb3NlKHNpZGUsIHQpO1xuICAgIGNvbnN0IGhlYWRUb3RhbCA9IHBvc2UuZmxpZ2h0UGl0Y2ggKyBwb3NlLnBvaXNlQW5nbGUgKyBwb3NlLm5lY2tBbmdsZSArIHBvc2UuaGVhZEFuZ2xlO1xuXG4gICAgaWYgKCFzcHJpbmcuaW5pdGlhbGl6ZWQpIHtcbiAgICAgIHNwcmluZy5wcmV2SGVhZFRvdGFsID0gaGVhZFRvdGFsO1xuICAgICAgc3ByaW5nLmthbGdpQW5nbGUgPSAwO1xuICAgICAgc3ByaW5nLmthbGdpVmVsID0gMDtcbiAgICAgIHNwcmluZy5pbml0aWFsaXplZCA9IHRydWU7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgY29uc3QgaGVhZFZlbCA9IGR0ID4gMWUtNSA/IChoZWFkVG90YWwgLSBzcHJpbmcucHJldkhlYWRUb3RhbCkgLyBkdCA6IDA7XG4gICAgc3ByaW5nLnByZXZIZWFkVG90YWwgPSBoZWFkVG90YWw7XG5cbiAgICBjb25zdCBwaGFzZU9mZnNldCA9IHNpZGUgPT09IDEgPyAxLjk1IDogMDtcbiAgICBjb25zdCBicmVlemVHdXN0ID0gMC44ICsgMC4yNSAqIE1hdGguc2luKHQgKiAwLjUyICsgcGhhc2VPZmZzZXQgKiAwLjYpO1xuICAgIGNvbnN0IGJyZWV6ZVRhcmdldCA9XG4gICAgICAoTWF0aC5zaW4odCAqIDEuODIgKyBwaGFzZU9mZnNldCkgKiAwLjA4MiArXG4gICAgICAgIE1hdGguc2luKHQgKiAzLjEyICsgcGhhc2VPZmZzZXQgKiAxLjM1KSAqIDAuMDMyKSAqXG4gICAgICAgIGJyZWV6ZUd1c3QgK1xuICAgICAgcG9zZS5mbGFyZUFtb3VudCAqIDAuMDU1O1xuXG4gICAgLy8gU2lsa3kgc3ByaW5nLWRhbXBlciB3aXRoIGdyYWNlZnVsIGluZXJ0aWFsIGxhZyBvcHBvc2l0ZSB0byBoZWFkIG1vdGlvblxuICAgIGNvbnN0IHN0aWZmbmVzcyA9IDMyLjA7XG4gICAgY29uc3QgZGFtcGluZyA9IDQuODtcbiAgICBjb25zdCBpbmVydGlhQ291cGxpbmcgPSAtaGVhZFZlbCAqIDAuMzQ7XG4gICAgY29uc3QgYWNjZWwgPVxuICAgICAgc3RpZmZuZXNzICogKGJyZWV6ZVRhcmdldCAtIHNwcmluZy5rYWxnaUFuZ2xlKSAtXG4gICAgICBkYW1waW5nICogc3ByaW5nLmthbGdpVmVsICtcbiAgICAgIGluZXJ0aWFDb3VwbGluZyAqIHN0aWZmbmVzcyAqIDAuMDQ1O1xuXG4gICAgc3ByaW5nLmthbGdpVmVsICs9IGFjY2VsICogZHQ7XG4gICAgc3ByaW5nLmthbGdpQW5nbGUgKz0gc3ByaW5nLmthbGdpVmVsICogZHQ7XG4gICAgLy8gQ2xhbXAgdG8gZ3JhY2VmdWwgZmVhdGhlcnkgcmFuZ2VcbiAgICBzcHJpbmcua2FsZ2lBbmdsZSA9IE1hdGgubWF4KC0wLjMwLCBNYXRoLm1pbigwLjMwLCBzcHJpbmcua2FsZ2lBbmdsZSkpO1xuICB9XG5cbiAgcHVibGljIHJlbmRlcihcbiAgICBjdHg6IENhbnZhc1JlbmRlcmluZ0NvbnRleHQyRCxcbiAgICBjc3NXaWR0aDogbnVtYmVyLFxuICAgIGNzc0hlaWdodDogbnVtYmVyLFxuICAgIHRpbWVTZWM6IG51bWJlcixcbiAgKTogdm9pZCB7XG4gICAgLy8gMTAwJSB0cmFuc3BhcmVudCBiYWNrZ3JvdW5kIFx1MjAxNCBjbGVhciBldmVyeSBmcmFtZSwgbmV2ZXIgZmlsbCBhIGJhY2tkcm9wXG4gICAgY3R4LmNsZWFyUmVjdCgwLCAwLCBjc3NXaWR0aCwgY3NzSGVpZ2h0KTtcblxuICAgIGNvbnN0IGNvbnRlbnRXID0gUEFJUl9XSURUSCArIFBBRF9YICogMjtcbiAgICBjb25zdCBjb250ZW50SCA9IFBBSVJfSEVJR0hUICsgUEFEX1RPUCArIFBBRF9CT1RUT007XG4gICAgY29uc3Qgc2NhbGUgPSBNYXRoLm1pbihjc3NXaWR0aCAvIGNvbnRlbnRXLCBjc3NIZWlnaHQgLyBjb250ZW50SCk7XG5cbiAgICBjb25zdCBjZW50ZXJYID0gY3NzV2lkdGggKiAwLjU7XG4gICAgY29uc3QgY2VudGVyWSA9IGNzc0hlaWdodCAqIDAuNSArICgoUEFEX1RPUCAtIFBBRF9CT1RUT00pICogMC41KSAqIHNjYWxlO1xuXG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHgudHJhbnNsYXRlKGNlbnRlclgsIGNlbnRlclkpO1xuICAgIGN0eC5zY2FsZShzY2FsZSwgc2NhbGUpO1xuXG4gICAgLy8gRHJhdyBsZWZ0IHBlYWNvY2sgKG9yaWdpbmFsIG9yaWVudGF0aW9uLCBmYWNpbmcgcmlnaHQgdG93YXJkIGNlbnRlcilcbiAgICBjb25zdCBsZWZ0UG9zZSA9IHRoaXMuY29tcHV0ZVBvc2UoLTEsIHRpbWVTZWMpO1xuICAgIHRoaXMuZHJhd1BlYWNvY2soY3R4LCAtMSwgdGltZVNlYywgbGVmdFBvc2UsIHRoaXMubGVmdFNwcmluZy5rYWxnaUFuZ2xlKTtcblxuICAgIC8vIERyYXcgcmlnaHQgcGVhY29jayAoaG9yaXpvbnRhbGx5IG1pcnJvcmVkLCBmYWNpbmcgbGVmdCB0b3dhcmQgY2VudGVyKVxuICAgIGNvbnN0IHJpZ2h0UG9zZSA9IHRoaXMuY29tcHV0ZVBvc2UoMSwgdGltZVNlYyk7XG4gICAgdGhpcy5kcmF3UGVhY29jayhjdHgsIDEsIHRpbWVTZWMsIHJpZ2h0UG9zZSwgdGhpcy5yaWdodFNwcmluZy5rYWxnaUFuZ2xlKTtcblxuICAgIC8vIERlbGljYXRlIGhhbmQtcGFpbnRlZCBwaW5rIGZsb3dlciBwZXRhbHMgZHJpZnRpbmcgc29mdGx5IGRvd24gZnJvbSBzd2F5aW5nIGJsb3Nzb21zXG4gICAgZHJhd0ZhbGxpbmdQZXRhbHMoXG4gICAgICBjdHgsXG4gICAgICB0aGlzLnBldGFscyxcbiAgICAgIHRpbWVTZWMsXG4gICAgICBQQUlSX0hBTEZfV0lEVEgsXG4gICAgICBQQUlSX0hFSUdIVCxcbiAgICAgIHRoaXMucmlnLmJyYW5jaExlZnRQaXZvdCxcbiAgICAgIHRoaXMucmlnLmJyYW5jaFBlcmNoUGl2b3QsXG4gICAgICAoc2lkZSwgYXRUaW1lKSA9PiB0aGlzLmNvbXB1dGVCcmFuY2hTd2F5KHNpZGUsIGF0VGltZSksXG4gICAgKTtcblxuICAgIC8vIFN1YnRsZSB0d2lua2xpbmcgYW50aXF1ZS1nb2xkIGR1c3QgbW90ZXMgbmVhciB0aGUgdGFpbCBmZWF0aGVyc1xuICAgIHRoaXMuZHJhd01vdGVzKGN0eCwgdGltZVNlYywgbGVmdFBvc2UsIHJpZ2h0UG9zZSk7XG5cbiAgICBjdHgucmVzdG9yZSgpO1xuICB9XG5cbiAgcHJpdmF0ZSBjb21wdXRlQnJhbmNoU3dheShzaWRlOiAtMSB8IDEsIHQ6IG51bWJlcik6IEJyYW5jaFN3YXlTbmFwc2hvdCB7XG4gICAgY29uc3QgZmx5U3RhcnQgPSBzaWRlID09PSAtMSA/IExFRlRfRkxZX1NUQVJUIDogUklHSFRfRkxZX1NUQVJUO1xuICAgIGNvbnN0IHJhd0ZseSA9ICh0IC0gZmx5U3RhcnQpIC8gRkxZX0RVUkFUSU9OO1xuICAgIGNvbnN0IGxhbmRlZCA9IHJhd0ZseSA+PSAxLjA7XG4gICAgY29uc3Qgc2luY2VMYW5kID0gTWF0aC5tYXgoMCwgdCAtIChmbHlTdGFydCArIEZMWV9EVVJBVElPTikpO1xuXG4gICAgY29uc3Qgd2luZFBoYXNlID0gc2lkZSA9PT0gMSA/IDEuNjUgOiAwLjA7XG4gICAgY29uc3Qgd2luZEd1c3QgPSAwLjgyICsgMC4xOCAqIE1hdGguc2luKHQgKiAwLjQ2ICsgd2luZFBoYXNlICogMC41NSk7XG5cbiAgICAvLyBHZW50bGUgc2xvdyBzaW5lLXdhdmUgd2luZCBzd2F5IG9uIG91dGVyIGZsb3JhbCBicmFuY2ggJiBibG9zc29tc1xuICAgIGNvbnN0IGJyYW5jaExlZnRBbmdsZSA9XG4gICAgICAoTWF0aC5zaW4odCAqIDAuOTIgKyB3aW5kUGhhc2UpICogMC4wMzYgK1xuICAgICAgICBNYXRoLnNpbih0ICogMS42OCArIHdpbmRQaGFzZSAqIDAuNzUgKyAwLjgpICogMC4wMTMpICpcbiAgICAgIHdpbmRHdXN0O1xuXG4gICAgbGV0IGJyYW5jaERpcCA9IDA7XG4gICAgaWYgKGxhbmRlZCAmJiBzaW5jZUxhbmQgPCAyLjIpIHtcbiAgICAgIC8vIE5hdHVyYWwgZG93bndhcmQgZmxleCBvbiB0b3VjaGRvd24gKCtyYWQgcm90YXRlcyByaWdodC1zaWRlIHBlcmNoIGRvd24pICYgZGFtcGVkIHJlYm91bmRcbiAgICAgIGJyYW5jaERpcCA9IE1hdGguZXhwKC01LjQgKiBzaW5jZUxhbmQpICogTWF0aC5zaW4oc2luY2VMYW5kICogMTIuNSkgKiAwLjA0ODtcbiAgICAgIC8vIEFkZCBpbml0aWFsIGRvd253YXJkIHdlaWdodCBpbXB1bHNlIHJpZ2h0IGF0IHRvdWNoZG93blxuICAgICAgYnJhbmNoRGlwICs9XG4gICAgICAgIE1hdGguZXhwKC04LjUgKiBzaW5jZUxhbmQpICpcbiAgICAgICAgTWF0aC5zaW4oTWF0aC5taW4oMSwgc2luY2VMYW5kIC8gMC4xNCkgKiBNYXRoLlBJICogMC41KSAqXG4gICAgICAgIDAuMDIyO1xuICAgIH1cblxuICAgIC8vIEdlbnRsZSBzbG93IHNpbmUtd2F2ZSB3aW5kIHN3YXkgb24gcGVyY2ggYnJhbmNoICYgYmxvc3NvbXMgKHNsaWdodGx5IHNsb3dlci9oZWF2aWVyIHRoYW4gb3V0ZXIgdmluZSlcbiAgICBjb25zdCBicmFuY2hQZXJjaEFuZ2xlID1cbiAgICAgIChNYXRoLnNpbih0ICogMC44NCArIHdpbmRQaGFzZSArIDAuNTUpICogMC4wMjYgK1xuICAgICAgICBNYXRoLnNpbih0ICogMS41MiArIHdpbmRQaGFzZSAqIDAuOCArIDEuMikgKiAwLjAwOSkgKlxuICAgICAgICB3aW5kR3VzdCArXG4gICAgICBicmFuY2hEaXA7XG5cbiAgICByZXR1cm4geyBicmFuY2hMZWZ0QW5nbGUsIGJyYW5jaFBlcmNoQW5nbGUgfTtcbiAgfVxuXG4gIHByaXZhdGUgY29tcHV0ZVBvc2Uoc2lkZTogLTEgfCAxLCB0OiBudW1iZXIpOiBCaXJkUG9zZSB7XG4gICAgY29uc3QgZmx5U3RhcnQgPSBzaWRlID09PSAtMSA/IExFRlRfRkxZX1NUQVJUIDogUklHSFRfRkxZX1NUQVJUO1xuICAgIGNvbnN0IGZsYXJlU3RhcnQgPSBzaWRlID09PSAtMSA/IExFRlRfRkxBUkVfU1RBUlQgOiBSSUdIVF9GTEFSRV9TVEFSVDtcbiAgICBjb25zdCBwaGFzZU9mZiA9IHNpZGUgPT09IDEgPyAxLjkyIDogMC4wOyAvLyBEaXN0aW5jdCBvcmdhbmljIHRpbWluZyBwZXIgYmlyZFxuXG4gICAgY29uc3QgcmF3Rmx5ID0gKHQgLSBmbHlTdGFydCkgLyBGTFlfRFVSQVRJT047XG4gICAgY29uc3QgZmx5UHJvZ3Jlc3MgPSBjbGFtcDAxKHJhd0ZseSk7XG4gICAgY29uc3QgbGFuZGVkID0gcmF3Rmx5ID49IDEuMDtcbiAgICBjb25zdCBzaW5jZUxhbmQgPSBNYXRoLm1heCgwLCB0IC0gKGZseVN0YXJ0ICsgRkxZX0RVUkFUSU9OKSk7XG5cbiAgICAvLyBHcmFjZWZ1bCBmYWRlLWluIGFzIHRoZSBiaXJkIGVudGVycyBmcm9tIHVwcGVyLW91dGVyIGVkZ2VcbiAgICBjb25zdCBhbHBoYSA9IHJhd0ZseSA8PSAwID8gMCA6IGNsYW1wMDEocmF3Rmx5IC8gMC4xOCk7XG5cbiAgICAvLyAxLiBGbHktaW4gZ2xpZGUgYXJjIGZyb20gdXBwZXItbGVmdCAobWlycm9yZWQgdG8gdXBwZXItcmlnaHQgZm9yIHJpZ2h0IGJpcmQpXG4gICAgbGV0IGZsaWdodFggPSAwO1xuICAgIGxldCBmbGlnaHRZID0gMDtcbiAgICBsZXQgZmxpZ2h0UGl0Y2ggPSAwO1xuICAgIGlmICghbGFuZGVkKSB7XG4gICAgICBjb25zdCBlID0gZWFzZU91dEN1YmljKGZseVByb2dyZXNzKTtcbiAgICAgIGNvbnN0IHJlbSA9IDEgLSBlO1xuICAgICAgZmxpZ2h0WCA9IC0xNTAgKiByZW07XG4gICAgICAvLyBHcmFjZWZ1bCBzd29vcGluZyBhcmMgZGlwcGluZyBnZW50bHkgaW50byB0aGUgYnJhbmNoXG4gICAgICBmbGlnaHRZID0gLTExNSAqIHJlbSAtIE1hdGguc2luKGZseVByb2dyZXNzICogTWF0aC5QSSkgKiAxNjtcbiAgICAgIC8vIFNsaWdodCBmb3J3YXJkIGdsaWRlIHBpdGNoIGVhcmx5LCB0aGVuIGJyYWtpbmcgZmxhcmUgdXAganVzdCBiZWZvcmUgbGFuZGluZ1xuICAgICAgY29uc3QgYnJha2VGbGFyZSA9IE1hdGguc2luKE1hdGgucG93KGZseVByb2dyZXNzLCAyLjIpICogTWF0aC5QSSkgKiAwLjE0O1xuICAgICAgZmxpZ2h0UGl0Y2ggPSAtMC4xMSAqIHJlbSArIGJyYWtlRmxhcmU7XG4gICAgfVxuXG4gICAgLy8gMi4gQnJhbmNoIGFtYmllbnQgYnJlZXplICsgbGFuZGluZyBkaXAvcmVib3VuZCBzcHJpbmdcbiAgICBjb25zdCB7IGJyYW5jaExlZnRBbmdsZSwgYnJhbmNoUGVyY2hBbmdsZSB9ID0gdGhpcy5jb21wdXRlQnJhbmNoU3dheShzaWRlLCB0KTtcblxuICAgIC8vIDMuIFNvZnQgaGlwIGNyb3VjaCAmIHNldHRsZSByaWdodCBhZnRlciB0b3VjaGRvd24gKHdoaWxlIGNsYXdzIHN0YXkgMTAwJSBsb2NrZWQhKVxuICAgIGxldCBoaXBDcm91Y2hZID0gMDtcbiAgICBpZiAobGFuZGVkICYmIHNpbmNlTGFuZCA8IDEuMikge1xuICAgICAgaGlwQ3JvdWNoWSA9IE1hdGguZXhwKC02LjIgKiBzaW5jZUxhbmQpICogTWF0aC5zaW4oc2luY2VMYW5kICogMTEuMCkgKiAyLjg7XG4gICAgfVxuXG4gICAgLy8gNC4gR2VudGxlIGJyZWF0aGluZyAoZGlzdGluY3QgY2FsbSBjYWRlbmNlIHBlciBiaXJkOiB+NC42cyBsZWZ0LCB+NS4xcyByaWdodClcbiAgICBjb25zdCBicmVhdGhGcmVxID0gc2lkZSA9PT0gLTEgPyAxLjM2IDogMS4yMztcbiAgICBjb25zdCBicmVhdGggPSAwLjUgLSAwLjUgKiBNYXRoLmNvcyh0ICogYnJlYXRoRnJlcSArIHBoYXNlT2ZmKTtcblxuICAgIC8vIDUuIFN1YnRsZSBsaXZpbmcgYm9keSBwb2lzZSBzd2F5IChhcm91bmQgaGlwIHNvIGNsYXdzIG5ldmVyIG1vdmUpXG4gICAgY29uc3QgcG9pc2VBbmdsZSA9IGxhbmRlZFxuICAgICAgPyBNYXRoLnNpbih0ICogMC42MiArIHBoYXNlT2ZmKSAqIDAuMDA5ICsgTWF0aC5zaW4odCAqIDEuMTUgKyBwaGFzZU9mZikgKiAwLjAwNFxuICAgICAgOiAwO1xuXG4gICAgLy8gNi4gTGVncyB0dWNrZWQgZHVyaW5nIGZsaWdodCwgZXh0ZW5kaW5nIHNtb290aGx5IHRvIGdyaXAgYnJhbmNoIHJpZ2h0IGJlZm9yZSBsYW5kaW5nXG4gICAgbGV0IGxlZ1R1Y2tBbmdsZSA9IDA7XG4gICAgaWYgKCFsYW5kZWQpIHtcbiAgICAgIGNvbnN0IGV4dGVuZCA9IGNsYW1wMDEoKGZseVByb2dyZXNzIC0gMC42MikgLyAwLjM2KTtcbiAgICAgIGxlZ1R1Y2tBbmdsZSA9ICgxIC0gZWFzZUluT3V0U2luZShleHRlbmQpKSAqIDAuNDI7XG4gICAgfVxuXG4gICAgLy8gNy4gV2luZyBmbGFwcGluZyBkdXJpbmcgZmx5LWluLCBzbW9vdGggdHVjayBvbiBsYW5kaW5nLCBzdWJ0bGUgaWRsZSB3aW5nIHNldHRsZVxuICAgIGxldCB3aW5nQW5nbGUgPSAwO1xuICAgIGxldCB3aW5nU2NhbGVZID0gMTtcbiAgICBsZXQgd2luZ1NwcmVhZFggPSAxO1xuICAgIGxldCBiYWNrV2luZ0FscGhhID0gMDtcbiAgICBsZXQgYmFja1dpbmdBbmdsZSA9IDA7XG5cbiAgICBpZiAoIWxhbmRlZCkge1xuICAgICAgLy8gMy00IGdyYWNlZnVsIHdpbmdiZWF0cyBkdXJpbmcgZ2xpZGUsIHRhcGVyaW5nIHNtb290aGx5IGludG8gYSBsYW5kaW5nIGZsYXJlXG4gICAgICBjb25zdCBmbGFwRW52ID0gTWF0aC5zaW4oY2xhbXAwMShmbHlQcm9ncmVzcyAvIDAuOTIpICogTWF0aC5QSSk7XG4gICAgICBjb25zdCBmbGFwV2F2ZSA9IE1hdGguc2luKGZseVByb2dyZXNzICogTWF0aC5QSSAqIDYuNSAtIDAuNCk7XG4gICAgICAvLyBVcHN0cm9rZSBsaWZ0cyB3aW5nIGhpZ2ggKC0wLjgyIHJhZCksIGRvd25zdHJva2Ugc3dlZXBzIGdlbnRseSAoKzAuMjAgcmFkKVxuICAgICAgd2luZ0FuZ2xlID0gKC0wLjI4ICsgZmxhcFdhdmUgKiAwLjU0KSAqICgwLjQ1ICsgMC41NSAqIGZsYXBFbnYpO1xuICAgICAgd2luZ1NjYWxlWSA9IDEgKyBNYXRoLm1heCgwLCAtZmxhcFdhdmUpICogMC4zNCAqIGZsYXBFbnY7XG4gICAgICB3aW5nU3ByZWFkWCA9IDEgKyAwLjE0ICogZmxhcEVudjtcbiAgICAgIGJhY2tXaW5nQWxwaGEgPSAwLjc4ICogY2xhbXAwMSgxIC0gTWF0aC5tYXgoMCwgZmx5UHJvZ3Jlc3MgLSAwLjgyKSAvIDAuMTgpO1xuICAgICAgYmFja1dpbmdBbmdsZSA9ICgtMC4zNiArIE1hdGguc2luKGZseVByb2dyZXNzICogTWF0aC5QSSAqIDYuNSAtIDEuMCkgKiAwLjQ4KSAqICgwLjQ1ICsgMC41NSAqIGZsYXBFbnYpO1xuICAgIH0gZWxzZSBpZiAoc2luY2VMYW5kIDwgMC40NSkge1xuICAgICAgLy8gU21vb3RoIHdpbmcgdHVjayBvbnRvIHRoZSBiYWNrIGltbWVkaWF0ZWx5IGFmdGVyIGxhbmRpbmdcbiAgICAgIGNvbnN0IHR1Y2sgPSAxIC0gZWFzZU91dEN1YmljKHNpbmNlTGFuZCAvIDAuNDUpO1xuICAgICAgd2luZ0FuZ2xlID0gLTAuMTggKiB0dWNrO1xuICAgICAgd2luZ1NjYWxlWSA9IDEgKyAwLjA4ICogdHVjaztcbiAgICAgIGJhY2tXaW5nQWxwaGEgPSAwLjI1ICogdHVjaztcbiAgICAgIGJhY2tXaW5nQW5nbGUgPSAtMC4yMiAqIHR1Y2s7XG4gICAgfSBlbHNlIHtcbiAgICAgIC8vIE9jY2FzaW9uYWwgc3VidGxlIGxpdmluZyB3aW5nIHNldHRsZS9zaHJ1ZyBldmVyeSB+Ny41c1xuICAgICAgY29uc3Qgc2V0dGxlUGVyaW9kID0gc2lkZSA9PT0gLTEgPyA3LjQgOiA4LjM7XG4gICAgICBjb25zdCBzZXR0bGVMb2NhbCA9ICh0ICsgcGhhc2VPZmYgKiAxLjMpICUgc2V0dGxlUGVyaW9kO1xuICAgICAgY29uc3Qgc2V0dGxlID0gc21vb3RoUHVsc2Uoc2V0dGxlTG9jYWwsIDEuMiwgMC45NSk7XG4gICAgICB3aW5nQW5nbGUgPSAtc2V0dGxlICogMC4wMzI7XG4gICAgICB3aW5nU2NhbGVZID0gMSArIHNldHRsZSAqIDAuMDI7XG4gICAgfVxuXG4gICAgLy8gOC4gRmVhdGhlciBEaXNwbGF5IC8gUGFua2ggRmxhcmUgKDIuNXMgLSA0LjVzKVxuICAgIGNvbnN0IGZsYXJlUmF3ID0gc21vb3RoUHVsc2UodCwgZmxhcmVTdGFydCwgRkxBUkVfRFVSQVRJT04pO1xuICAgIGNvbnN0IGZsYXJlQW1vdW50ID0gTWF0aC5wb3coZmxhcmVSYXcsIDAuODUpO1xuICAgIGNvbnN0IHNoaW1tZXJCb29zdCA9IGZsYXJlQW1vdW50O1xuXG4gICAgLy8gVGFpbCBzdHJlYW1zIGhpZ2hlciBkdXJpbmcgZmxpZ2h0LCBsaWZ0cyBwcm91ZGx5IGR1cmluZyBmbGFyZSwgZHJhcGVzIGdyYWNlZnVsbHkgd2l0aCBhIGxhbmd1aWQgYnJlZXplIGRyaWZ0IGF0IHJlc3RcbiAgICBsZXQgdGFpbExpZnRBbmdsZSA9IDA7XG4gICAgaWYgKCFsYW5kZWQpIHtcbiAgICAgIHRhaWxMaWZ0QW5nbGUgPSAtMC4yMiAqICgxIC0gZWFzZU91dEN1YmljKGZseVByb2dyZXNzKSAqIDAuNCk7XG4gICAgfSBlbHNlIGlmIChzaW5jZUxhbmQgPCAwLjcpIHtcbiAgICAgIHRhaWxMaWZ0QW5nbGUgPSAtMC4xMyAqICgxIC0gZWFzZU91dEN1YmljKHNpbmNlTGFuZCAvIDAuNykpO1xuICAgIH1cbiAgICBjb25zdCB0YWlsV2luZEd1c3QgPSAwLjggKyAwLjIgKiBNYXRoLnNpbih0ICogMC41MiArIHBoYXNlT2ZmICogMC42KTtcbiAgICBjb25zdCB0YWlsUm9vdFN3YXkgPSBsYW5kZWRcbiAgICAgID8gKE1hdGguc2luKHQgKiAwLjg4ICsgcGhhc2VPZmYgLSAwLjUpICogMC4wMjQgKyBNYXRoLnNpbih0ICogMS41NSArIHBoYXNlT2ZmKSAqIDAuMDA5KSAqXG4gICAgICAgIHRhaWxXaW5kR3VzdFxuICAgICAgOiAwO1xuICAgIHRhaWxMaWZ0QW5nbGUgKz0gdGFpbFJvb3RTd2F5IC0gZmxhcmVBbW91bnQgKiAwLjExO1xuXG4gICAgLy8gOS4gQXJ0aWN1bGF0ZWQgUy1jdXJ2ZSBuZWNrICYgaW5kZXBlbmRlbnQgaGVhZCB0dXJucy90aWx0cyB3aXRoIGRlbGljYXRlIHBhdXNlc1xuICAgIGxldCBuZWNrQW5nbGUgPSAwO1xuICAgIGxldCBoZWFkQW5nbGUgPSAwO1xuICAgIGlmICghbGFuZGVkKSB7XG4gICAgICAvLyBOZWNrIGxlYW5zIHNsaWdodGx5IGZvcndhcmQgaW50byBmbGlnaHQgcGF0aFxuICAgICAgbmVja0FuZ2xlID0gMC4wOCAqICgxIC0gZmx5UHJvZ3Jlc3MgKiAwLjUpO1xuICAgICAgaGVhZEFuZ2xlID0gLTAuMDU7XG4gICAgfSBlbHNlIHtcbiAgICAgIC8vIFByb3VkIHNsaWdodCBuZWNrIHJpc2UgZHVyaW5nIGZlYXRoZXIgZGlzcGxheVxuICAgICAgY29uc3QgZmxhcmVQb2lzZSA9IC1mbGFyZUFtb3VudCAqIDAuMDY1O1xuICAgICAgLy8gT3JnYW5pYyBsaXZpbmcgbmVjayBwb2lzZSB3aXRoIHNsb3cgYnJlYXRoaW5nIGFjY29tcGFuaW1lbnRcbiAgICAgIG5lY2tBbmdsZSA9XG4gICAgICAgIGZsYXJlUG9pc2UgK1xuICAgICAgICBNYXRoLnNpbih0ICogMC43MiArIHBoYXNlT2ZmKSAqIDAuMDMyICtcbiAgICAgICAgTWF0aC5zaW4odCAqIDEuNDggKyBwaGFzZU9mZiArIDEuMSkgKiAwLjAxMTtcblxuICAgICAgLy8gQXJ0aWN1bGF0ZWQgaGVhZCB0dXJucy90aWx0cyB3aXRoIGRlbGljYXRlIHBhdXNlcyAocGllY2V3aXNlIHNtb290aCBsaXZpbmcgY3ljbGUpXG4gICAgICBjb25zdCBoZWFkQ3ljbGUgPSBzaWRlID09PSAtMSA/IDkuMiA6IDEwLjY7XG4gICAgICBjb25zdCBoYyA9ICh0ICsgcGhhc2VPZmYgKiAyLjEpICUgaGVhZEN5Y2xlO1xuICAgICAgY29uc3QgY3VyaW91c1RpbHQgPSBzbW9vdGhQdWxzZShoYywgMS40LCAyLjIpICogMC4wODU7XG4gICAgICBjb25zdCBnZW50bGVMb29rID0gLXNtb290aFB1bHNlKGhjLCA1LjIsIDIuNCkgKiAwLjA3MjtcbiAgICAgIGNvbnN0IG1pY3JvQnJlYXRoVGlsdCA9IE1hdGguc2luKHQgKiBicmVhdGhGcmVxICsgcGhhc2VPZmYgLSAwLjUpICogMC4wMTQ7XG4gICAgICBoZWFkQW5nbGUgPSBjdXJpb3VzVGlsdCArIGdlbnRsZUxvb2sgKyBtaWNyb0JyZWF0aFRpbHQgKyBmbGFyZUFtb3VudCAqIDAuMDQ1O1xuICAgIH1cblxuICAgIC8vIDEwLiBOYXR1cmFsIHNvZnQgZXllIGJsaW5rIGV2ZXJ5IDQtNiBzZWNvbmRzIChhc3ltbWV0cmljIGJldHdlZW4gbGVmdCAmIHJpZ2h0KVxuICAgIGNvbnN0IGJsaW5rUGVyaW9kID0gc2lkZSA9PT0gLTEgPyA0LjggOiA1LjU7XG4gICAgY29uc3QgYmxpbmtQaGFzZSA9ICh0ICsgKHNpZGUgPT09IC0xID8gMS4xIDogMy4yKSkgJSBibGlua1BlcmlvZDtcbiAgICBsZXQgYmxpbmtBbW91bnQgPSAwO1xuICAgIGlmIChibGlua1BoYXNlIDwgMC4yMSkge1xuICAgICAgLy8gRmFzdCBuYXR1cmFsIGNsb3NlICgwLi4wLjA3cyksIHRpbnkgaG9sZCAoMC4wNy4uMC4xMHMpLCBzb2Z0IG9wZW4gKDAuMTAuLjAuMjFzKVxuICAgICAgaWYgKGJsaW5rUGhhc2UgPCAwLjA3KSB7XG4gICAgICAgIGJsaW5rQW1vdW50ID0gZWFzZUluT3V0U2luZShibGlua1BoYXNlIC8gMC4wNyk7XG4gICAgICB9IGVsc2UgaWYgKGJsaW5rUGhhc2UgPCAwLjEwKSB7XG4gICAgICAgIGJsaW5rQW1vdW50ID0gMS4wO1xuICAgICAgfSBlbHNlIHtcbiAgICAgICAgYmxpbmtBbW91bnQgPSAxLjAgLSBlYXNlSW5PdXRTaW5lKChibGlua1BoYXNlIC0gMC4xMCkgLyAwLjExKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICByZXR1cm4ge1xuICAgICAgZmx5UHJvZ3Jlc3MsXG4gICAgICBsYW5kZWQsXG4gICAgICBzaW5jZUxhbmQsXG4gICAgICBhbHBoYSxcbiAgICAgIGZsaWdodFgsXG4gICAgICBmbGlnaHRZLFxuICAgICAgZmxpZ2h0UGl0Y2gsXG4gICAgICBicmFuY2hMZWZ0QW5nbGUsXG4gICAgICBicmFuY2hQZXJjaEFuZ2xlLFxuICAgICAgaGlwQ3JvdWNoWSxcbiAgICAgIGJyZWF0aCxcbiAgICAgIHBvaXNlQW5nbGUsXG4gICAgICBsZWdUdWNrQW5nbGUsXG4gICAgICB3aW5nQW5nbGUsXG4gICAgICB3aW5nU2NhbGVZLFxuICAgICAgd2luZ1NwcmVhZFgsXG4gICAgICBiYWNrV2luZ0FscGhhLFxuICAgICAgYmFja1dpbmdBbmdsZSxcbiAgICAgIG5lY2tBbmdsZSxcbiAgICAgIGhlYWRBbmdsZSxcbiAgICAgIGJsaW5rQW1vdW50LFxuICAgICAgdGFpbExpZnRBbmdsZSxcbiAgICAgIGZsYXJlQW1vdW50LFxuICAgICAgc2hpbW1lckJvb3N0LFxuICAgIH07XG4gIH1cblxuICBwcml2YXRlIGRyYXdQZWFjb2NrKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIHNpZGU6IC0xIHwgMSxcbiAgICB0OiBudW1iZXIsXG4gICAgcG9zZTogQmlyZFBvc2UsXG4gICAga2FsZ2lBbmdsZTogbnVtYmVyLFxuICApOiB2b2lkIHtcbiAgICBjb25zdCBSID0gdGhpcy5yaWc7XG4gICAgY29uc3QgcGhhc2VPZmYgPSBzaWRlID09PSAxID8gMi4xIDogMC4wO1xuXG4gICAgY3R4LnNhdmUoKTtcbiAgICBpZiAoc2lkZSA9PT0gMSkge1xuICAgICAgY3R4LnNjYWxlKC0xLCAxKTtcbiAgICB9XG4gICAgY3R4LnRyYW5zbGF0ZSgtUEFJUl9IQUxGX1dJRFRILCAtUEFJUl9IRUlHSFQgKiAwLjUpO1xuXG4gICAgLy8gLS0tIExBWUVSIDE6IExlZnQgZmxvcmFsIHZpbmUgYnJhbmNoIChhbHdheXMgdmlzaWJsZSwgZ2VudGxlIGJyZWV6ZSBzd2F5KSAtLS1cbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC50cmFuc2xhdGUoUi5icmFuY2hMZWZ0UGl2b3QueCwgUi5icmFuY2hMZWZ0UGl2b3QueSk7XG4gICAgY3R4LnJvdGF0ZShwb3NlLmJyYW5jaExlZnRBbmdsZSk7XG4gICAgY3R4LnRyYW5zbGF0ZSgtUi5icmFuY2hMZWZ0UGl2b3QueCwgLVIuYnJhbmNoTGVmdFBpdm90LnkpO1xuICAgIGN0eC5kcmF3SW1hZ2UoUi5icmFuY2hMZWZ0LCAwLCAwLCBSLnNvdXJjZVdpZHRoLCBSLnNvdXJjZUhlaWdodCk7XG4gICAgY3R4LnJlc3RvcmUoKTtcblxuICAgIC8vIC0tLSBMQVlFUiAyOiBQZXJjaCBicmFuY2ggJiBmbG93ZXJzIChhbHdheXMgdmlzaWJsZSwgZGlwcyAmIHJlYm91bmRzIG9uIGxhbmRpbmcpIC0tLVxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LnRyYW5zbGF0ZShSLmJyYW5jaFBlcmNoUGl2b3QueCwgUi5icmFuY2hQZXJjaFBpdm90LnkpO1xuICAgIGN0eC5yb3RhdGUocG9zZS5icmFuY2hQZXJjaEFuZ2xlKTtcbiAgICBjdHgudHJhbnNsYXRlKC1SLmJyYW5jaFBlcmNoUGl2b3QueCwgLVIuYnJhbmNoUGVyY2hQaXZvdC55KTtcbiAgICBjdHguZHJhd0ltYWdlKFIuYnJhbmNoUGVyY2gsIDAsIDAsIFIuc291cmNlV2lkdGgsIFIuc291cmNlSGVpZ2h0KTtcbiAgICBjdHgucmVzdG9yZSgpO1xuXG4gICAgaWYgKHBvc2UuYWxwaGEgPD0gMC4wMDUpIHtcbiAgICAgIGN0eC5yZXN0b3JlKCk7XG4gICAgICByZXR1cm47XG4gICAgfVxuXG4gICAgLy8gQ29tcHV0ZSBleGFjdCBwZXJjaCBhbmNob3Igb24gdGhlIGZsZXhpbmcgYnJhbmNoIHNvIGNsYXdzIHN0YXkgRklSTUxZIFBMQU5URUQgKHplcm8gc2xpZGluZyEpXG4gICAgY29uc3QgZHhDbGF3ID0gUi5jbGF3QW5jaG9yLnggLSBSLmJyYW5jaFBlcmNoUGl2b3QueDtcbiAgICBjb25zdCBkeUNsYXcgPSBSLmNsYXdBbmNob3IueSAtIFIuYnJhbmNoUGVyY2hQaXZvdC55O1xuICAgIGNvbnN0IGNvc0IgPSBNYXRoLmNvcyhwb3NlLmJyYW5jaFBlcmNoQW5nbGUpO1xuICAgIGNvbnN0IHNpbkIgPSBNYXRoLnNpbihwb3NlLmJyYW5jaFBlcmNoQW5nbGUpO1xuICAgIGNvbnN0IHBlcmNoWCA9IFIuYnJhbmNoUGVyY2hQaXZvdC54ICsgZHhDbGF3ICogY29zQiAtIGR5Q2xhdyAqIHNpbkI7XG4gICAgY29uc3QgcGVyY2hZID0gUi5icmFuY2hQZXJjaFBpdm90LnkgKyBkeENsYXcgKiBzaW5CICsgZHlDbGF3ICogY29zQjtcbiAgICBjb25zdCBjbGF3RGVsdGFYID0gcGVyY2hYIC0gUi5jbGF3QW5jaG9yLng7XG4gICAgY29uc3QgY2xhd0RlbHRhWSA9IHBlcmNoWSAtIFIuY2xhd0FuY2hvci55O1xuXG4gICAgY3R4LnNhdmUoKTtcbiAgICBjdHguZ2xvYmFsQWxwaGEgPSBwb3NlLmFscGhhO1xuXG4gICAgaWYgKCFwb3NlLmxhbmRlZCkge1xuICAgICAgLy8gRmx5aW5nIHJvb3QgdHJhbnNmb3JtIFx1MjAxNCBzbW9vdGhseSB0cmFja3MgdGhlIHN3YXlpbmcgcGVyY2ggYW5jaG9yIGR1cmluZyBhcHByb2FjaCBmb3Igc2VhbWxlc3MgdG91Y2hkb3duXG4gICAgICBjb25zdCBhcHByb2FjaCA9IGVhc2VPdXRDdWJpYyhwb3NlLmZseVByb2dyZXNzKTtcbiAgICAgIGN0eC50cmFuc2xhdGUocG9zZS5mbGlnaHRYICsgY2xhd0RlbHRhWCAqIGFwcHJvYWNoLCBwb3NlLmZsaWdodFkgKyBjbGF3RGVsdGFZICogYXBwcm9hY2gpO1xuICAgICAgY3R4LnRyYW5zbGF0ZShSLmNoZXN0Q2VudGVyLngsIFIuY2hlc3RDZW50ZXIueSk7XG4gICAgICBjdHgucm90YXRlKHBvc2UuZmxpZ2h0UGl0Y2gpO1xuICAgICAgY3R4LnRyYW5zbGF0ZSgtUi5jaGVzdENlbnRlci54LCAtUi5jaGVzdENlbnRlci55KTtcbiAgICB9IGVsc2Uge1xuICAgICAgLy8gUGVyY2hlZCByb290OiBsb2NrZWQgZGlyZWN0bHkgdG8gdGhlIGZsZXhpbmcgYnJhbmNoJ3MgY2xhdyBhbmNob3JcbiAgICAgIGN0eC50cmFuc2xhdGUoY2xhd0RlbHRhWCwgY2xhd0RlbHRhWSk7XG4gICAgfVxuXG4gICAgLy8gLS0tIExBWUVSIDM6IExlZ3MgJiBGZWV0IChsb2NrZWQgdG8gYnJhbmNoIHdoZW4gcGVyY2hlZCwgdHVja2VkIGluIGZsaWdodCkgLS0tXG4gICAgY3R4LnNhdmUoKTtcbiAgICBpZiAoIXBvc2UubGFuZGVkKSB7XG4gICAgICBjdHgudHJhbnNsYXRlKFIuaGlwUGl2b3QueCwgUi5oaXBQaXZvdC55KTtcbiAgICAgIGN0eC5yb3RhdGUocG9zZS5sZWdUdWNrQW5nbGUpO1xuICAgICAgY3R4LnRyYW5zbGF0ZSgtUi5oaXBQaXZvdC54LCAtUi5oaXBQaXZvdC55KTtcbiAgICB9IGVsc2Uge1xuICAgICAgLy8gS2VlcCBjbGF3cyBhbGlnbmVkIHdpdGggZXhhY3QgYnJhbmNoIHRhbmdlbnQgYXQgdGhlIHBlcmNoIHBvaW50XG4gICAgICBjdHgudHJhbnNsYXRlKFIuY2xhd0FuY2hvci54LCBSLmNsYXdBbmNob3IueSk7XG4gICAgICBjdHgucm90YXRlKHBvc2UuYnJhbmNoUGVyY2hBbmdsZSk7XG4gICAgICBjdHgudHJhbnNsYXRlKC1SLmNsYXdBbmNob3IueCwgLVIuY2xhd0FuY2hvci55KTtcbiAgICB9XG4gICAgY3R4LmRyYXdJbWFnZShSLmxlZ3MsIDAsIDAsIFIuc291cmNlV2lkdGgsIFIuc291cmNlSGVpZ2h0KTtcbiAgICBjdHgucmVzdG9yZSgpO1xuXG4gICAgLy8gLS0tIFVQUEVSIEJPRFkgSElFUkFSQ0hZIChicmVhdGhlcyAmIHN3YXlzIGZyb20gaGlwIHdoaWxlIGNsYXdzIHN0YXkgcGxhbnRlZCEpIC0tLVxuICAgIGN0eC5zYXZlKCk7XG4gICAgY29uc3QgYnJlYXRoTGlmdFkgPSAtcG9zZS5icmVhdGggKiAxLjE1ICsgcG9zZS5oaXBDcm91Y2hZO1xuICAgIGN0eC50cmFuc2xhdGUoUi5oaXBQaXZvdC54LCBSLmhpcFBpdm90LnkgKyBicmVhdGhMaWZ0WSk7XG4gICAgY3R4LnJvdGF0ZShwb3NlLnBvaXNlQW5nbGUpO1xuICAgIGN0eC50cmFuc2xhdGUoLVIuaGlwUGl2b3QueCwgLVIuaGlwUGl2b3QueSk7XG5cbiAgICAvLyAtLS0gTEFZRVIgNDogQmFjayB3aW5nICh2aXNpYmxlIG9ubHkgZHVyaW5nIGZseS1pbiB3aW5nYmVhdHMgZm9yIDNEIGRlcHRoKSAtLS1cbiAgICBpZiAocG9zZS5iYWNrV2luZ0FscGhhID4gMC4wMSkge1xuICAgICAgY3R4LnNhdmUoKTtcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSA9IHBvc2UuYWxwaGEgKiBwb3NlLmJhY2tXaW5nQWxwaGE7XG4gICAgICBjdHgudHJhbnNsYXRlKFIud2luZ1Bpdm90LnggKyA0LCBSLndpbmdQaXZvdC55IC0gMyk7XG4gICAgICBjdHgucm90YXRlKHBvc2UuYmFja1dpbmdBbmdsZSk7XG4gICAgICBjdHguc2NhbGUoMS4wNiwgMS4xOCk7XG4gICAgICBjdHgudHJhbnNsYXRlKC1SLndpbmdQaXZvdC54LCAtUi53aW5nUGl2b3QueSk7XG4gICAgICBjdHguZHJhd0ltYWdlKFIuYmFja1dpbmdDYW52YXMsIDAsIDAsIFIuc291cmNlV2lkdGgsIFIuc291cmNlSGVpZ2h0KTtcbiAgICAgIGN0eC5yZXN0b3JlKCk7XG4gICAgfVxuXG4gICAgLy8gLS0tIExBWUVSIDU6IE11bHRpLXN0cmlwIHRhaWwgcGx1bWUgLyBwYW5raCAodHJhdmVsaW5nIGJyZWV6ZSB3YXZlICsgZmxhcmUgZGlzcGxheSkgLS0tXG4gICAgdGhpcy5kcmF3QW5pbWF0ZWRUYWlsKGN0eCwgdCwgcGhhc2VPZmYsIHBvc2UpO1xuXG4gICAgLy8gLS0tIExBWUVSIDY6IEJvZHkgJiBjaGVzdCAoZ2VudGxlIGJyZWF0aGluZyBleHBhbnNpb24pIC0tLVxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LnRyYW5zbGF0ZShSLmNoZXN0Q2VudGVyLngsIFIuY2hlc3RDZW50ZXIueSk7XG4gICAgY3R4LnNjYWxlKDEgKyBwb3NlLmJyZWF0aCAqIDAuMDIyLCAxICsgcG9zZS5icmVhdGggKiAwLjAxNik7XG4gICAgY3R4LnRyYW5zbGF0ZSgtUi5jaGVzdENlbnRlci54LCAtUi5jaGVzdENlbnRlci55KTtcbiAgICBjdHguZHJhd0ltYWdlKFIuYm9keSwgMCwgMCwgUi5zb3VyY2VXaWR0aCwgUi5zb3VyY2VIZWlnaHQpO1xuICAgIGN0eC5yZXN0b3JlKCk7XG5cbiAgICAvLyAtLS0gTEFZRVIgNzogRnJvbnQgd2luZyAoZmxhcHMgZHVyaW5nIGZseS1pbiwgdHVja3Mgb24gbGFuZGluZywgc3VidGxlIGlkbGUgc2V0dGxlKSAtLS1cbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC50cmFuc2xhdGUoUi53aW5nUGl2b3QueCwgUi53aW5nUGl2b3QueSk7XG4gICAgY3R4LnJvdGF0ZShwb3NlLndpbmdBbmdsZSk7XG4gICAgY3R4LnNjYWxlKHBvc2Uud2luZ1NwcmVhZFgsIHBvc2Uud2luZ1NjYWxlWSk7XG4gICAgY3R4LnRyYW5zbGF0ZSgtUi53aW5nUGl2b3QueCwgLVIud2luZ1Bpdm90LnkpO1xuICAgIGN0eC5kcmF3SW1hZ2UoUi53aW5nLCAwLCAwLCBSLnNvdXJjZVdpZHRoLCBSLnNvdXJjZUhlaWdodCk7XG4gICAgY3R4LnJlc3RvcmUoKTtcblxuICAgIC8vIC0tLSBMQVlFUiA4OiBBcnRpY3VsYXRlZCBTLWN1cnZlIG5lY2sgLT4gSGVhZCArIEJlYWsgKyBFeWVsaWQgLT4gU3ByaW5nIEthbGdpIC0tLVxuICAgIGN0eC5zYXZlKCk7XG4gICAgY3R4LnRyYW5zbGF0ZShSLm5lY2tQaXZvdC54LCBSLm5lY2tQaXZvdC55IC0gcG9zZS5icmVhdGggKiAwLjU1KTtcbiAgICBjdHgucm90YXRlKHBvc2UubmVja0FuZ2xlKTtcbiAgICBjdHgudHJhbnNsYXRlKC1SLm5lY2tQaXZvdC54LCAtUi5uZWNrUGl2b3QueSk7XG4gICAgY3R4LmRyYXdJbWFnZShSLm5lY2ssIDAsIDAsIFIuc291cmNlV2lkdGgsIFIuc291cmNlSGVpZ2h0KTtcblxuICAgIC8vIEhlYWQgKyBCZWFrIChoaWVyYXJjaGljYWxseSBhdHRhY2hlZCB0byB0b3Agb2YgbmVjaylcbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC50cmFuc2xhdGUoUi5oZWFkUGl2b3QueCwgUi5oZWFkUGl2b3QueSk7XG4gICAgY3R4LnJvdGF0ZShwb3NlLmhlYWRBbmdsZSk7XG4gICAgY3R4LnRyYW5zbGF0ZSgtUi5oZWFkUGl2b3QueCwgLVIuaGVhZFBpdm90LnkpO1xuICAgIGN0eC5kcmF3SW1hZ2UoUi5oZWFkLCAwLCAwLCBSLnNvdXJjZVdpZHRoLCBSLnNvdXJjZUhlaWdodCk7XG5cbiAgICAvLyBTb2Z0IG5hdHVyYWwgZXllbGlkIGJsaW5rIG92ZXIgdGhlIGV5ZVxuICAgIGlmIChwb3NlLmJsaW5rQW1vdW50ID4gMC4wMikge1xuICAgICAgdGhpcy5kcmF3RXllbGlkQmxpbmsoY3R4LCBwb3NlLmJsaW5rQW1vdW50KTtcbiAgICB9XG5cbiAgICAvLyBDcm93biBjcmVzdCAvIGthbGdpIChkYW1wZWQgc3ByaW5nLXBoeXNpY3MgdHVmdCBhdHRhY2hlZCB0byB0b3Agb2YgaGVhZClcbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC50cmFuc2xhdGUoUi5rYWxnaVBpdm90LngsIFIua2FsZ2lQaXZvdC55KTtcbiAgICBjdHgucm90YXRlKGthbGdpQW5nbGUpO1xuICAgIGN0eC50cmFuc2xhdGUoLVIua2FsZ2lQaXZvdC54LCAtUi5rYWxnaVBpdm90LnkpO1xuICAgIGN0eC5kcmF3SW1hZ2UoUi5rYWxnaSwgMCwgMCwgUi5zb3VyY2VXaWR0aCwgUi5zb3VyY2VIZWlnaHQpO1xuICAgIGN0eC5yZXN0b3JlKCk7XG5cbiAgICBjdHgucmVzdG9yZSgpOyAvLyBlbmQgaGVhZCArIGJsaW5rICsga2FsZ2lcbiAgICBjdHgucmVzdG9yZSgpOyAvLyBlbmQgbmVja1xuICAgIGN0eC5yZXN0b3JlKCk7IC8vIGVuZCB1cHBlciBib2R5XG4gICAgY3R4LnJlc3RvcmUoKTsgLy8gZW5kIGJpcmQgYWxwaGEvcm9vdFxuICAgIGN0eC5yZXN0b3JlKCk7IC8vIGVuZCBzaWRlIG1pcnJvclxuICB9XG5cbiAgcHJpdmF0ZSBkcmF3RXllbGlkQmxpbmsoY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsIGJsaW5rOiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCB7IHgsIHkgfSA9IHRoaXMucmlnLmV5ZUNlbnRlcjtcbiAgICBjb25zdCByeCA9IDMuNjtcbiAgICBjb25zdCByeSA9IDIuMDU7XG5cbiAgICBjdHguc2F2ZSgpO1xuICAgIGN0eC50cmFuc2xhdGUoeCwgeSk7XG4gICAgY3R4LnJvdGF0ZSgwLjEyKTtcblxuICAgIC8vIENsaXAgdG8gdGhlIG5hdHVyYWwgYWxtb25kIGV5ZSBjb250b3VyXG4gICAgY3R4LmJlZ2luUGF0aCgpO1xuICAgIGN0eC5lbGxpcHNlKDAsIDAsIHJ4LCByeSwgMCwgMCwgTWF0aC5QSSAqIDIpO1xuICAgIGN0eC5jbGlwKCk7XG5cbiAgICAvLyBVcHBlciB3YXRlcmNvbG9yIGV5ZWxpZCBzd2VlcGluZyBzb2Z0bHkgZG93blxuICAgIGNvbnN0IGxpZFkgPSAtcnkgKyBibGluayAqIChyeSAqIDIuMDUpO1xuICAgIGN0eC5maWxsU3R5bGUgPSBgcmdiYSgyMjQsIDIxNSwgMjAwLCAkeygwLjg4ICogYmxpbmspLnRvRml4ZWQoMyl9KWA7XG4gICAgY3R4LmZpbGxSZWN0KC1yeCAtIDEsIC1yeSAtIDEsIChyeCArIDEpICogMiwgbGlkWSArIHJ5ICsgMSk7XG5cbiAgICAvLyBEZWxpY2F0ZSBkYXJrIGxhc2ggY3JlYXNlIGFsb25nIHRoZSBjbG9zaW5nIGxpZCBlZGdlXG4gICAgY3R4LnN0cm9rZVN0eWxlID0gYHJnYmEoNDIsIDM2LCAzMiwgJHsoMC43MiAqIGJsaW5rKS50b0ZpeGVkKDMpfSlgO1xuICAgIGN0eC5saW5lV2lkdGggPSAwLjg1O1xuICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICBjdHgubW92ZVRvKC1yeCwgbGlkWSk7XG4gICAgY3R4LnF1YWRyYXRpY0N1cnZlVG8oMCwgbGlkWSArIDAuNyAqIGJsaW5rLCByeCwgbGlkWSk7XG4gICAgY3R4LnN0cm9rZSgpO1xuXG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxuXG4gIHByaXZhdGUgY29tcHV0ZVRhaWxXYXZlWSh0OiBudW1iZXIsIHBoYXNlT2ZmOiBudW1iZXIsIHVUYWlsOiBudW1iZXIsIG1haW5XYXZlQW1wOiBudW1iZXIpOiBudW1iZXIge1xuICAgIGNvbnN0IGVhc2UgPSBNYXRoLnBvdyhNYXRoLm1pbigxLjE0LCB1VGFpbCksIDEuNDUpO1xuICAgIGNvbnN0IHRpcEVhc2UgPSBNYXRoLnBvdyhNYXRoLm1pbigxLjEyLCB1VGFpbCksIDIuMzUpO1xuICAgIGNvbnN0IGd1c3QgPSAwLjc4ICsgMC4yMiAqIE1hdGguc2luKHQgKiAwLjUyICsgcGhhc2VPZmYgKiAwLjYpO1xuXG4gICAgY29uc3QgcHJpbWFyeSA9IE1hdGguc2luKHQgKiAxLjU1ICsgcGhhc2VPZmYgLSB1VGFpbCAqIDMuMTUpICogKGVhc2UgKiBtYWluV2F2ZUFtcCk7XG4gICAgY29uc3Qgc2Vjb25kYXJ5ID1cbiAgICAgIE1hdGguc2luKHQgKiAwLjkyICsgcGhhc2VPZmYgKiAwLjY1IC0gdVRhaWwgKiAxLjg1ICsgMC44KSAqIChlYXNlICogbWFpbldhdmVBbXAgKiAwLjQ2KTtcbiAgICBjb25zdCB0aXBGbHV0dGVyID1cbiAgICAgIE1hdGguc2luKHQgKiAyLjc1ICsgcGhhc2VPZmYgKiAxLjIgLSB1VGFpbCAqIDQuOCkgKiAodGlwRWFzZSAqIDEuMTUpO1xuXG4gICAgcmV0dXJuIChwcmltYXJ5ICsgc2Vjb25kYXJ5ICsgdGlwRmx1dHRlcikgKiBndXN0O1xuICB9XG5cbiAgcHJpdmF0ZSBkcmF3QW5pbWF0ZWRUYWlsKFxuICAgIGN0eDogQ2FudmFzUmVuZGVyaW5nQ29udGV4dDJELFxuICAgIHQ6IG51bWJlcixcbiAgICBwaGFzZU9mZjogbnVtYmVyLFxuICAgIHBvc2U6IEJpcmRQb3NlLFxuICApOiB2b2lkIHtcbiAgICBjb25zdCBSID0gdGhpcy5yaWc7XG4gICAgY29uc3QgdGMgPSBSLnRhaWxBbGlnbmVkQ2FudmFzO1xuICAgIGNvbnN0IHR3ID0gdGMud2lkdGg7XG4gICAgY29uc3QgdGggPSB0Yy5oZWlnaHQ7XG4gICAgY29uc3Qgc3RyaXBXID0gdHcgLyBUQUlMX1NUUklQUztcbiAgICBjb25zdCBvdmVybGFwID0gMS44O1xuXG4gICAgY29uc3Qgc2NyYXRjaCA9IHRoaXMudGFpbFNjcmF0Y2hDYW52YXM7XG4gICAgY29uc3Qgc2N0eCA9IHRoaXMudGFpbFNjcmF0Y2hDdHg7XG4gICAgY29uc3QgcGFkWCA9IDE2O1xuICAgIGNvbnN0IHBhZFkgPSAyNjtcbiAgICBjb25zdCBtYWluV2F2ZUFtcCA9IHBvc2UubGFuZGVkID8gNC44ICsgcG9zZS5mbGFyZUFtb3VudCAqIDEuNiA6IDUuNDtcbiAgICBjb25zdCBndXN0ID0gMC43OCArIDAuMjIgKiBNYXRoLnNpbih0ICogMC41MiArIHBoYXNlT2ZmICogMC42KTtcblxuICAgIC8vIFJlbmRlciB0aGUgc2lsa3kgbXVsdGktc3RyaXAgdGFpbCBwbHVtZSBvbmNlIGF0IGZ1bGwgYWxwaGEgb250byBzY3JhdGNoIGNhbnZhc1xuICAgIC8vIHNvIHRyYW5zbHVjZW50IGZsYXJlZCBzaWRlLXBsdW1lcyBoYXZlIFpFUk8gc3RyaXAtb3ZlcmxhcCBiYW5kaW5nLlxuICAgIHNjdHguY2xlYXJSZWN0KDAsIDAsIHNjcmF0Y2gud2lkdGgsIHNjcmF0Y2guaGVpZ2h0KTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IFRBSUxfU1RSSVBTOyBpKyspIHtcbiAgICAgIGNvbnN0IHN4ID0gaSAqIHN0cmlwVztcbiAgICAgIGNvbnN0IHVUYWlsID0gTWF0aC5tYXgoMCwgKHN4ICsgc3RyaXBXICogMC41IC0gUi50YWlsTG9jYWxPcmlnaW4ueCkgLyBSLnRhaWxMZW5ndGgpO1xuICAgICAgY29uc3QgZWFzZSA9IE1hdGgucG93KE1hdGgubWluKDEuMTQsIHVUYWlsKSwgMS40NSk7XG5cbiAgICAgIGNvbnN0IHdhdmVZID0gdGhpcy5jb21wdXRlVGFpbFdhdmVZKHQsIHBoYXNlT2ZmLCB1VGFpbCwgbWFpbldhdmVBbXApO1xuICAgICAgY29uc3Qgd2F2ZVggPSBNYXRoLmNvcyh0ICogMS41NSArIHBoYXNlT2ZmIC0gdVRhaWwgKiAyLjYpICogKGVhc2UgKiAxLjEpICogZ3VzdDtcblxuICAgICAgY29uc3Qgc3JjWCA9IE1hdGgubWF4KDAsIHN4IC0gb3ZlcmxhcCAqIDAuNSk7XG4gICAgICBjb25zdCBzcmNXID0gTWF0aC5taW4odHcgLSBzcmNYLCBzdHJpcFcgKyBvdmVybGFwKTtcbiAgICAgIHNjdHguZHJhd0ltYWdlKHRjLCBzcmNYLCAwLCBzcmNXLCB0aCwgcGFkWCArIHNyY1ggKyB3YXZlWCwgcGFkWSArIHdhdmVZLCBzcmNXLCB0aCk7XG4gICAgfVxuXG4gICAgY29uc3QgZHJhd1RhaWxGYW5MYXllciA9IChleHRyYUFuZ2xlOiBudW1iZXIsIHNjYWxlWTogbnVtYmVyLCBhbHBoYTogbnVtYmVyKTogdm9pZCA9PiB7XG4gICAgICBpZiAoYWxwaGEgPD0gMC4wMSkgcmV0dXJuO1xuICAgICAgY3R4LnNhdmUoKTtcbiAgICAgIGN0eC5nbG9iYWxBbHBoYSAqPSBhbHBoYTtcbiAgICAgIGN0eC50cmFuc2xhdGUoUi50YWlsUGl2b3QueCwgUi50YWlsUGl2b3QueSk7XG4gICAgICBjdHgucm90YXRlKFIudGFpbEFuZ2xlICsgcG9zZS50YWlsTGlmdEFuZ2xlICsgZXh0cmFBbmdsZSk7XG4gICAgICBjdHguc2NhbGUoMSwgc2NhbGVZKTtcbiAgICAgIGN0eC5kcmF3SW1hZ2UoXG4gICAgICAgIHNjcmF0Y2gsXG4gICAgICAgIC1SLnRhaWxMb2NhbE9yaWdpbi54IC0gcGFkWCxcbiAgICAgICAgLVIudGFpbExvY2FsT3JpZ2luLnkgLSBwYWRZLFxuICAgICAgKTtcbiAgICAgIGN0eC5yZXN0b3JlKCk7XG4gICAgfTtcblxuICAgIGNvbnN0IGZsYXJlID0gcG9zZS5mbGFyZUFtb3VudDtcblxuICAgIC8vIER1cmluZyAyLjVzLTQuNXMgRmVhdGhlciBEaXNwbGF5LCBmYW4gc21vb3RoIG92ZXJsYXBwaW5nIHdhdGVyY29sb3IgcGx1bWUgbGF5ZXJzIHdpZGVyXG4gICAgaWYgKGZsYXJlID4gMC4wMTUpIHtcbiAgICAgIGRyYXdUYWlsRmFuTGF5ZXIoLTAuMjEgKiBmbGFyZSwgMSArIDAuMDggKiBmbGFyZSwgMC43MiAqIGZsYXJlKTtcbiAgICAgIGRyYXdUYWlsRmFuTGF5ZXIoMC4xOCAqIGZsYXJlLCAxICsgMC4wNiAqIGZsYXJlLCAwLjY4ICogZmxhcmUpO1xuICAgIH1cblxuICAgIC8vIE1haW4gbXVsdGktc3RyaXAgdGFpbCBwbHVtZSAod2lkZW5zIGdyYWNlZnVsbHkgZHVyaW5nIGZsYXJlLCByaXBwbGVzIHNtb290aGx5IGluIGlkbGUpXG4gICAgZHJhd1RhaWxGYW5MYXllcigwLCAxICsgZmxhcmUgKiAwLjIyLCAxLjApO1xuXG4gICAgLy8gU29mdCB3YXJtIGFudGlxdWUtZ29sZCBzaGltbWVyIHN3ZWVwaW5nIGFsb25nIHRoZSBleWUtc3BvdHMgKGhlaWdodGVuZWQgZHVyaW5nIHBhbmtoIGZsYXJlKVxuICAgIGNvbnN0IGJhc2VTaGltbWVyID0gcG9zZS5sYW5kZWQgPyAwLjE2IDogMC4wNjtcbiAgICBjb25zdCBmbGFyZVNoaW1tZXIgPSBwb3NlLnNoaW1tZXJCb29zdCAqIDAuNDY7XG4gICAgY29uc3Qgc2hpbW1lclN0cmVuZ3RoID0gYmFzZVNoaW1tZXIgKyBmbGFyZVNoaW1tZXI7XG5cbiAgICBpZiAoc2hpbW1lclN0cmVuZ3RoID4gMC4wMikge1xuICAgICAgY3R4LnNhdmUoKTtcbiAgICAgIGN0eC5nbG9iYWxDb21wb3NpdGVPcGVyYXRpb24gPSAnbGlnaHRlcic7XG4gICAgICBjdHgudHJhbnNsYXRlKFIudGFpbFBpdm90LngsIFIudGFpbFBpdm90LnkpO1xuICAgICAgY3R4LnJvdGF0ZShwb3NlLnRhaWxMaWZ0QW5nbGUpO1xuICAgICAgY3R4LnRyYW5zbGF0ZSgtUi50YWlsUGl2b3QueCwgLVIudGFpbFBpdm90LnkpO1xuXG4gICAgICBmb3IgKGNvbnN0IG8gb2YgT0NFTExVU19HTElOVFMpIHtcbiAgICAgICAgY29uc3Qgd2F2ZSA9IE1hdGguc2luKHQgKiAyLjEgKyBwaGFzZU9mZiAtIG8ucGhhc2UpO1xuICAgICAgICBjb25zdCBnbGludCA9IE1hdGgucG93KE1hdGgubWF4KDAsIHdhdmUpLCAzKSAqICgxIC0gZmxhcmUgKiAwLjQpICsgZmxhcmUgKiAoMC41NSArIDAuNDUgKiBNYXRoLm1heCgwLCB3YXZlKSk7XG4gICAgICAgIGlmIChnbGludCA8PSAwLjAzKSBjb250aW51ZTtcblxuICAgICAgICBjb25zdCBkeFJ1bXAgPSBvLnggLSBSLnRhaWxQaXZvdC54O1xuICAgICAgICBjb25zdCBkeVJ1bXAgPSBvLnkgLSBSLnRhaWxQaXZvdC55O1xuICAgICAgICBjb25zdCBkaXN0ID0gTWF0aC5oeXBvdChkeFJ1bXAsIGR5UnVtcCk7XG4gICAgICAgIGNvbnN0IHVUYWlsID0gTWF0aC5taW4oMSwgZGlzdCAvIFIudGFpbExlbmd0aCk7XG4gICAgICAgIGNvbnN0IHdhdmVPZmZzZXQgPSB0aGlzLmNvbXB1dGVUYWlsV2F2ZVkodCwgcGhhc2VPZmYsIHVUYWlsLCBtYWluV2F2ZUFtcCk7XG5cbiAgICAgICAgY29uc3QgZ3ggPSBvLnggLSBNYXRoLnNpbihSLnRhaWxBbmdsZSkgKiB3YXZlT2Zmc2V0O1xuICAgICAgICBjb25zdCBneSA9IG8ueSArIE1hdGguY29zKFIudGFpbEFuZ2xlKSAqIHdhdmVPZmZzZXQ7XG4gICAgICAgIGNvbnN0IGFscGhhID0gTWF0aC5taW4oMC42NSwgZ2xpbnQgKiBzaGltbWVyU3RyZW5ndGgpO1xuICAgICAgICBjb25zdCByID0gby5yYWRpdXMgKiAoMS42NSArIGZsYXJlICogMC40NSk7XG5cbiAgICAgICAgY29uc3QgZ3JhZCA9IGN0eC5jcmVhdGVSYWRpYWxHcmFkaWVudChneCwgZ3ksIDAsIGd4LCBneSwgcik7XG4gICAgICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAsIGByZ2JhKDI1NSwgMjM0LCAxNjIsICR7YWxwaGEudG9GaXhlZCgzKX0pYCk7XG4gICAgICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAuNSwgYHJnYmEoMjEyLCAxNzUsIDU1LCAkeyhhbHBoYSAqIDAuNSkudG9GaXhlZCgzKX0pYCk7XG4gICAgICAgIGdyYWQuYWRkQ29sb3JTdG9wKDEsICdyZ2JhKDIxMiwgMTc1LCA1NSwgMCknKTtcbiAgICAgICAgY3R4LmZpbGxTdHlsZSA9IGdyYWQ7XG4gICAgICAgIGN0eC5iZWdpblBhdGgoKTtcbiAgICAgICAgY3R4LmFyYyhneCwgZ3ksIHIsIDAsIE1hdGguUEkgKiAyKTtcbiAgICAgICAgY3R4LmZpbGwoKTtcbiAgICAgIH1cbiAgICAgIGN0eC5yZXN0b3JlKCk7XG4gICAgfVxuICB9XG5cbiAgcHJpdmF0ZSBkcmF3TW90ZXMoXG4gICAgY3R4OiBDYW52YXNSZW5kZXJpbmdDb250ZXh0MkQsXG4gICAgdDogbnVtYmVyLFxuICAgIGxlZnRQb3NlOiBCaXJkUG9zZSxcbiAgICByaWdodFBvc2U6IEJpcmRQb3NlLFxuICApOiB2b2lkIHtcbiAgICBjdHguc2F2ZSgpO1xuXG4gICAgZm9yIChjb25zdCBtIG9mIHRoaXMubW90ZXMpIHtcbiAgICAgIGNvbnN0IHBvc2UgPSBtLnNpZGUgPT09IC0xID8gbGVmdFBvc2UgOiByaWdodFBvc2U7XG4gICAgICAvLyBHZW50bHkgZmFkZSBtb3RlcyBpbiBvbmNlIHRoYXQgcGVhY29jayBpcyBhcnJpdmluZy9wZXJjaGVkXG4gICAgICBjb25zdCBwcmVzZW5jZSA9IGNsYW1wMDEoKHBvc2UuZmx5UHJvZ3Jlc3MgLSAwLjU1KSAvIDAuNDUpO1xuICAgICAgaWYgKHByZXNlbmNlIDw9IDAuMDEpIGNvbnRpbnVlO1xuXG4gICAgICBjb25zdCBzaWRlT2ZmID0gbS5zaWRlID09PSAxID8gMS44NSA6IDA7XG4gICAgICBjb25zdCBwID0gdCAqIG0uc3BlZWQgKyBtLnBoYXNlICsgc2lkZU9mZjtcblxuICAgICAgY29uc3Qgb3ggPSBtLmJhc2VYICsgTWF0aC5zaW4ocCkgKiBtLmRyaWZ0WDtcbiAgICAgIGNvbnN0IG95ID0gbS5iYXNlWSArIE1hdGguY29zKHAgKiAwLjg1ICsgMC43KSAqIG0uZHJpZnRZIC0gTWF0aC5zaW4odCAqIDAuNTUgKyBtLnBoYXNlKSAqIDIuNjtcblxuICAgICAgLy8gQ29udmVydCBmcm9tIHBlYWNvY2sgc291cmNlIHNwYWNlIHRvIHN5bW1ldHJpY2FsIGJhbm5lciBzcGFjZVxuICAgICAgY29uc3QgYnggPSBtLnNpZGUgPT09IC0xID8gb3ggLSBQQUlSX0hBTEZfV0lEVEggOiBQQUlSX0hBTEZfV0lEVEggLSBveDtcbiAgICAgIGNvbnN0IGJ5ID0gb3kgLSBQQUlSX0hFSUdIVCAqIDAuNTtcblxuICAgICAgLy8gU3VidGxlIHR3aW5rbGluZyBlbnZlbG9wZSAoc2xpZ2h0bHkgYnJpZ2h0ZXIgZHVyaW5nIHRoZSBwYW5raCBmbGFyZSlcbiAgICAgIGNvbnN0IHR3aW5rbGUgPSAwLjUgKyAwLjUgKiBNYXRoLnNpbih0ICogMS44NSArIG0ucGhhc2UgKiAxLjkgKyBzaWRlT2ZmKTtcbiAgICAgIGNvbnN0IGZsYXJlTGlmdCA9IDEgKyBwb3NlLmZsYXJlQW1vdW50ICogMC4zNTtcbiAgICAgIGNvbnN0IGFscGhhID0gTWF0aC5taW4oMC44MiwgbS5tYXhBbHBoYSAqIGZsYXJlTGlmdCAqIHByZXNlbmNlICogKDAuMTQgKyAwLjg2ICogTWF0aC5wb3codHdpbmtsZSwgMi4wKSkpO1xuICAgICAgY29uc3QgciA9IG0ucmFkaXVzICogKDAuOCArIDAuMyAqIHR3aW5rbGUpO1xuXG4gICAgICBkcmF3U2hpbW1lck1vdGUoY3R4LCBieCwgYnksIHIsIGFscGhhLCBtLmlzU3Rhcik7XG4gICAgfVxuXG4gICAgY3R4LnJlc3RvcmUoKTtcbiAgfVxufVxuIiwgImltcG9ydCB7IGxvYWRQZWFjb2NrUmlnIH0gZnJvbSAnLi9wZWFjb2NrTGF5ZXJzJztcbmltcG9ydCB7IFBlYWNvY2tCYW5uZXJSZW5kZXJlciB9IGZyb20gJy4vcmVuZGVyZXInO1xuaW1wb3J0IHsgY3JlYXRlU2hpbW1lck1vdGVzIH0gZnJvbSAnLi9zaGltbWVyJztcbmltcG9ydCB7IEFuaW1hdGlvblN0YXRlIH0gZnJvbSAnLi90eXBlcyc7XG5cbmZ1bmN0aW9uIGluaXQoKTogdm9pZCB7XG4gIGNvbnN0IGNhbnZhcyA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdwZWFjb2NrLWNhbnZhcycpIGFzIEhUTUxDYW52YXNFbGVtZW50IHwgbnVsbDtcbiAgaWYgKCFjYW52YXMpIHJldHVybjtcblxuICBjb25zdCBjdHggPSBjYW52YXMuZ2V0Q29udGV4dCgnMmQnLCB7IGFscGhhOiB0cnVlIH0pO1xuICBpZiAoIWN0eCkgcmV0dXJuO1xuXG4gIGNvbnN0IHN0YXRlOiBBbmltYXRpb25TdGF0ZSA9IHtcbiAgICBzY3JlZW46ICdwbGF5aW5nJyxcbiAgICBzY29yZTogMCxcbiAgICB0aW1lOiAwLFxuICAgIHBoYXNlOiAnZmx5LWluJyxcbiAgICBsZWZ0TGFuZGVkOiBmYWxzZSxcbiAgICByaWdodExhbmRlZDogZmFsc2UsXG4gICAgcGF1c2VkOiBmYWxzZSxcbiAgICByZWFkeTogZmFsc2UsXG4gICAgd2lkdGg6IDAsXG4gICAgaGVpZ2h0OiAwLFxuICAgIGRwcjogMSxcbiAgfTtcblxuICBsZXQgcmVuZGVyZXI6IFBlYWNvY2tCYW5uZXJSZW5kZXJlciB8IG51bGwgPSBudWxsO1xuICBsZXQgcmFmSWQgPSAwO1xuICBsZXQgbGFzdFRpbWVzdGFtcCA9IDA7XG5cbiAgY29uc3Qgc3luY1N0YXRlTWV0YSA9ICgpOiB2b2lkID0+IHtcbiAgICBpZiAoIXJlbmRlcmVyKSByZXR1cm47XG4gICAgc3RhdGUucGhhc2UgPSByZW5kZXJlci5nZXRQaGFzZShzdGF0ZS50aW1lKTtcbiAgICBzdGF0ZS5sZWZ0TGFuZGVkID0gcmVuZGVyZXIuaXNMZWZ0TGFuZGVkKHN0YXRlLnRpbWUpO1xuICAgIHN0YXRlLnJpZ2h0TGFuZGVkID0gcmVuZGVyZXIuaXNSaWdodExhbmRlZChzdGF0ZS50aW1lKTtcbiAgfTtcblxuICBjb25zdCByZW5kZXJGcmFtZSA9ICgpOiB2b2lkID0+IHtcbiAgICBpZiAoIXJlbmRlcmVyKSByZXR1cm47XG4gICAgY3R4LnNldFRyYW5zZm9ybShzdGF0ZS5kcHIsIDAsIDAsIHN0YXRlLmRwciwgMCwgMCk7XG4gICAgcmVuZGVyZXIucmVuZGVyKGN0eCwgc3RhdGUud2lkdGgsIHN0YXRlLmhlaWdodCwgc3RhdGUudGltZSk7XG4gIH07XG5cbiAgY29uc3QgcmVzaXplID0gKCk6IHZvaWQgPT4ge1xuICAgIGNvbnN0IHJlY3QgPSBjYW52YXMuZ2V0Qm91bmRpbmdDbGllbnRSZWN0KCk7XG4gICAgY29uc3QgY3NzVyA9IE1hdGgubWF4KDEsIE1hdGgucm91bmQocmVjdC53aWR0aCB8fCB3aW5kb3cuaW5uZXJXaWR0aCB8fCA0MjApKTtcbiAgICBjb25zdCBjc3NIID0gTWF0aC5tYXgoMSwgTWF0aC5yb3VuZChyZWN0LmhlaWdodCB8fCB3aW5kb3cuaW5uZXJIZWlnaHQgfHwgMjAwKSk7XG4gICAgY29uc3QgZHByID0gTWF0aC5taW4od2luZG93LmRldmljZVBpeGVsUmF0aW8gfHwgMSwgMik7XG5cbiAgICBzdGF0ZS53aWR0aCA9IGNzc1c7XG4gICAgc3RhdGUuaGVpZ2h0ID0gY3NzSDtcbiAgICBzdGF0ZS5kcHIgPSBkcHI7XG5cbiAgICBjb25zdCBwaXhlbFcgPSBNYXRoLnJvdW5kKGNzc1cgKiBkcHIpO1xuICAgIGNvbnN0IHBpeGVsSCA9IE1hdGgucm91bmQoY3NzSCAqIGRwcik7XG4gICAgaWYgKGNhbnZhcy53aWR0aCAhPT0gcGl4ZWxXIHx8IGNhbnZhcy5oZWlnaHQgIT09IHBpeGVsSCkge1xuICAgICAgY2FudmFzLndpZHRoID0gcGl4ZWxXO1xuICAgICAgY2FudmFzLmhlaWdodCA9IHBpeGVsSDtcbiAgICB9XG5cbiAgICBjdHguc2V0VHJhbnNmb3JtKGRwciwgMCwgMCwgZHByLCAwLCAwKTtcbiAgICBjdHguaW1hZ2VTbW9vdGhpbmdFbmFibGVkID0gdHJ1ZTtcbiAgICBjdHguaW1hZ2VTbW9vdGhpbmdRdWFsaXR5ID0gJ2hpZ2gnO1xuXG4gICAgcmVuZGVyRnJhbWUoKTtcbiAgfTtcblxuICBjb25zdCB0aWNrID0gKG5vdzogbnVtYmVyKTogdm9pZCA9PiB7XG4gICAgcmFmSWQgPSB3aW5kb3cucmVxdWVzdEFuaW1hdGlvbkZyYW1lKHRpY2spO1xuICAgIGlmIChsYXN0VGltZXN0YW1wID09PSAwKSB7XG4gICAgICBsYXN0VGltZXN0YW1wID0gbm93O1xuICAgIH1cbiAgICBjb25zdCByYXdEdCA9IChub3cgLSBsYXN0VGltZXN0YW1wKSAvIDEwMDA7XG4gICAgbGFzdFRpbWVzdGFtcCA9IG5vdztcblxuICAgIGlmICghc3RhdGUucGF1c2VkICYmIHJlbmRlcmVyKSB7XG4gICAgICBjb25zdCBkdCA9IE1hdGgubWluKE1hdGgubWF4KHJhd0R0LCAwKSwgMC4xKTtcbiAgICAgIHN0YXRlLnRpbWUgKz0gZHQ7XG4gICAgICByZW5kZXJlci5zdGVwUGh5c2ljcyhzdGF0ZS50aW1lLCBkdCk7XG4gICAgICBzeW5jU3RhdGVNZXRhKCk7XG4gICAgfVxuXG4gICAgcmVuZGVyRnJhbWUoKTtcbiAgfTtcblxuICAvLyBFeHBvc2UgbGlnaHR3ZWlnaHQgZGV0ZXJtaW5pc3RpYyBoYW5kbGUgZm9yIHZlcmlmaWNhdGlvblxuICB3aW5kb3cuZ2FtZSA9IHtcbiAgICBzdGF0ZSxcbiAgICBzaW0oc2Vjb25kczogbnVtYmVyKTogdm9pZCB7XG4gICAgICBpZiAoIXJlbmRlcmVyKSByZXR1cm47XG4gICAgICBjb25zdCBzdGVwcyA9IE1hdGgubWF4KDEsIE1hdGguY2VpbChNYXRoLmFicyhzZWNvbmRzKSAqIDYwKSk7XG4gICAgICBjb25zdCBkdCA9IHNlY29uZHMgLyBzdGVwcztcbiAgICAgIGZvciAobGV0IGkgPSAwOyBpIDwgc3RlcHM7IGkrKykge1xuICAgICAgICBzdGF0ZS50aW1lID0gTWF0aC5tYXgoMCwgc3RhdGUudGltZSArIGR0KTtcbiAgICAgICAgcmVuZGVyZXIuc3RlcFBoeXNpY3Moc3RhdGUudGltZSwgTWF0aC5hYnMoZHQpKTtcbiAgICAgIH1cbiAgICAgIHN5bmNTdGF0ZU1ldGEoKTtcbiAgICAgIHJlbmRlckZyYW1lKCk7XG4gICAgfSxcbiAgICBzZWVrKHRpbWVTZWM6IG51bWJlcik6IHZvaWQge1xuICAgICAgc3RhdGUudGltZSA9IE1hdGgubWF4KDAsIHRpbWVTZWMpO1xuICAgICAgaWYgKHJlbmRlcmVyKSB7XG4gICAgICAgIHJlbmRlcmVyLnJlc2V0U3ByaW5ncygpO1xuICAgICAgICByZW5kZXJlci5zdGVwUGh5c2ljcyhzdGF0ZS50aW1lLCAxIC8gNjApO1xuICAgICAgICBzeW5jU3RhdGVNZXRhKCk7XG4gICAgICB9XG4gICAgICByZW5kZXJGcmFtZSgpO1xuICAgIH0sXG4gICAgcGF1c2UoKTogdm9pZCB7XG4gICAgICBzdGF0ZS5wYXVzZWQgPSB0cnVlO1xuICAgIH0sXG4gICAgcmVzdW1lKCk6IHZvaWQge1xuICAgICAgc3RhdGUucGF1c2VkID0gZmFsc2U7XG4gICAgICBsYXN0VGltZXN0YW1wID0gMDtcbiAgICB9LFxuICB9O1xuXG4gIHJlc2l6ZSgpO1xuICB3aW5kb3cuYWRkRXZlbnRMaXN0ZW5lcigncmVzaXplJywgcmVzaXplLCB7IHBhc3NpdmU6IHRydWUgfSk7XG4gIGlmICh0eXBlb2YgUmVzaXplT2JzZXJ2ZXIgIT09ICd1bmRlZmluZWQnKSB7XG4gICAgY29uc3Qgcm8gPSBuZXcgUmVzaXplT2JzZXJ2ZXIoKCkgPT4gcmVzaXplKCkpO1xuICAgIHJvLm9ic2VydmUoY2FudmFzKTtcbiAgfVxuXG4gIGxvYWRQZWFjb2NrUmlnKClcbiAgICAudGhlbigocmlnKSA9PiB7XG4gICAgICBjb25zdCBtb3RlcyA9IGNyZWF0ZVNoaW1tZXJNb3RlcygpO1xuICAgICAgcmVuZGVyZXIgPSBuZXcgUGVhY29ja0Jhbm5lclJlbmRlcmVyKHJpZywgbW90ZXMpO1xuICAgICAgcmVuZGVyZXIuc3RlcFBoeXNpY3MoMCwgMSAvIDYwKTtcbiAgICAgIHN5bmNTdGF0ZU1ldGEoKTtcbiAgICAgIHN0YXRlLnJlYWR5ID0gdHJ1ZTtcbiAgICAgIHJlbmRlckZyYW1lKCk7XG4gICAgICBpZiAoIXJhZklkKSB7XG4gICAgICAgIHJhZklkID0gd2luZG93LnJlcXVlc3RBbmltYXRpb25GcmFtZSh0aWNrKTtcbiAgICAgIH1cbiAgICB9KVxuICAgIC5jYXRjaCgoZXJyKSA9PiB7XG4gICAgICBjb25zb2xlLmVycm9yKCdGYWlsZWQgdG8gaW5pdGlhbGl6ZSBwZWFjb2NrIHJpZzonLCBlcnIpO1xuICAgIH0pO1xufVxuXG5pZiAoZG9jdW1lbnQucmVhZHlTdGF0ZSA9PT0gJ2xvYWRpbmcnKSB7XG4gIGRvY3VtZW50LmFkZEV2ZW50TGlzdGVuZXIoJ0RPTUNvbnRlbnRMb2FkZWQnLCBpbml0LCB7IG9uY2U6IHRydWUgfSk7XG59IGVsc2Uge1xuICBpbml0KCk7XG59XG4iXSwKICAibWFwcGluZ3MiOiAiOztBQUVPLE1BQU0sUUFBUTtBQUNkLE1BQU0sUUFBUTtBQUdyQixNQUFNLG9CQUEyQixFQUFFLEdBQUcsSUFBSSxHQUFHLElBQUk7QUFDakQsTUFBTSxxQkFBNEIsRUFBRSxHQUFHLEtBQUssR0FBRyxJQUFJO0FBQ25ELE1BQU0sY0FBcUIsRUFBRSxHQUFHLEtBQUssR0FBRyxJQUFJO0FBQzVDLE1BQU0sWUFBbUIsRUFBRSxHQUFHLEtBQUssR0FBRyxJQUFJO0FBQzFDLE1BQU0sZUFBc0IsRUFBRSxHQUFHLEtBQUssR0FBRyxHQUFHO0FBQzVDLE1BQU0sYUFBb0IsRUFBRSxHQUFHLEtBQUssR0FBRyxHQUFHO0FBQzFDLE1BQU0sYUFBb0IsRUFBRSxHQUFHLEtBQUssR0FBRyxHQUFHO0FBQzFDLE1BQU0sYUFBb0IsRUFBRSxHQUFHLEtBQUssR0FBRyxHQUFHO0FBQzFDLE1BQU0sYUFBb0IsRUFBRSxHQUFHLE9BQU8sR0FBRyxHQUFLO0FBQzlDLE1BQU0sY0FBcUIsRUFBRSxHQUFHLEtBQUssR0FBRyxHQUFHO0FBRTNDLE1BQU0sYUFBb0IsRUFBRSxHQUFHLEtBQUssR0FBRyxJQUFJO0FBQzNDLE1BQU0sV0FBa0IsRUFBRSxHQUFHLElBQUksR0FBRyxJQUFJO0FBQ3hDLE1BQU0sYUFBYSxLQUFLLE1BQU0sU0FBUyxJQUFJLFdBQVcsR0FBRyxTQUFTLElBQUksV0FBVyxDQUFDO0FBQ2xGLE1BQU0sY0FBYyxLQUFLLE1BQU0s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
