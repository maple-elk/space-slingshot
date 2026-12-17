/**
 * 2D Gravitational Physics Engine & Level Generator for Space Slingshot
 */

export const DEFAULT_G = 400; // Default Gravitational Constant

/**
 * 32-bit Seedable Pseudo-Random Number Generator (Mulberry32)
 * @param {number} seed 
 * @returns {() => number} Random float between 0 and 1
 */
export function mulberry32(seed) {
  let s = seed | 0;
  return function () {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

import {
  analyzeLevelSolutions,
  evaluateMapDifficulty,
  verifyDuelLevelSolvability,
} from '../game/ai/levelSolver.js';
import { getGoldenPreset } from '../game/data/presetRegistry.js';

// Headless level solvability verification helper
export function verifyLevelSolvability(level, gravityG = DEFAULT_G) {
  const res = analyzeLevelSolutions(level, {
    gravityG,
    angleSteps: 72,
    powerSteps: 5,
    recordPoints: false,
    maxSolutions: 1,
  });
  return res.solutionCount > 0;
}

const DUEL_PLANET_COLORS = [
  { fill: '#3b82f6', glow: 'rgba(59, 130, 246, 0.35)', name: 'Oceanus' },
  { fill: '#ef4444', glow: 'rgba(239, 68, 68, 0.35)', name: 'Ares Prime' },
  { fill: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.35)', name: 'Nebula Alpha' },
  { fill: '#f59e0b', glow: 'rgba(245, 158, 11, 0.35)', name: 'Helios Jr' },
  { fill: '#10b981', glow: 'rgba(16, 185, 129, 0.35)', name: 'Verdant' },
];

// Deterministic symmetric duel fallback when random attempts exhaust
function buildSymmetricDuelFallback({ baseSeed, boardScale, gravityG, config, sW, sH }) {
  const marginX = 80 * boardScale;
  const marginYTop = 80 * boardScale;
  const marginYBottom = 110 * boardScale;
  const minX = marginX;
  const maxX = sW - marginX;
  const minY = marginYTop;
  const maxY = sH - marginYBottom;

  const ship = {
    x: Math.round(160 * boardScale),
    y: Math.round(300 * boardScale),
  };
  const target = {
    x: Math.round(800 * boardScale),
    y: Math.round(300 * boardScale),
    radius: 24,
  };
  const enemyShip = {
    id: 'enemy_1',
    x: target.x,
    y: target.y,
    radius: 20,
    status: 'active',
    name: 'Player 2 Ship',
  };

  const baseMassMult = config.massMult ? Number(config.massMult) : 1.0;
  const clampedMassMult = Math.min(baseMassMult, 1.5);
  const blackHoles = [];
  if (config.enableBlackHoles) {
    const bhY = Math.max(
      minY + 30 * boardScale,
      Math.min(maxY - 30 * boardScale, 175 * boardScale)
    );
    blackHoles.push({
      id: 'bh_1',
      x: Math.round(480 * boardScale),
      y: Math.round(bhY),
      radius: 18,
      eventRadius: 40,
      mass: 50 * clampedMassMult,
    });
  }

  const countSetting = config.planetCount || 'auto';
  const requestedPlanets =
    countSetting === 'auto' ? 2 : Math.max(1, Math.min(5, Number(countSetting)));
  const outerSlots = [
    { x: 330, y: 115 },
    { x: 630, y: 465 },
    { x: 330, y: 465 },
    { x: 630, y: 115 },
    { x: 480, y: 475 },
  ];
  const planets = outerSlots.slice(0, requestedPlanets).map((slot, idx) => {
    const theme = DUEL_PLANET_COLORS[idx % DUEL_PLANET_COLORS.length];
    return {
      id: idx + 1,
      x: Math.round(Math.max(minX, Math.min(maxX, slot.x * boardScale))),
      y: Math.round(Math.max(minY, Math.min(maxY, slot.y * boardScale))),
      radius: 28,
      mass: Math.round(36 * clampedMassMult),
      fill: theme.fill,
      glow: theme.glow,
      name: theme.name,
    };
  });

  const fallback = {
    seed: baseSeed,
    ship,
    target,
    planets,
    blackHoles,
    asteroids: [],
    wormholes: [],
    pulsars: [],
    boosters: [],
    shields: [],
    enemyShip,
    generationMode: 'duel',
  };

  const duelMaxFrames = Math.round(600 * Math.max(1, boardScale));
  const checkOpts = {
    angleSteps: 72,
    powerMin: 25,
    powerMax: 60,
    powerSteps: 5,
    maxFrames: duelMaxFrames,
    minSolutions: 1,
    earlyExit: true,
  };

  let check = verifyDuelLevelSolvability(fallback, gravityG, checkOpts);
  while (!check.viable && fallback.planets.length > 0) {
    fallback.planets.pop();
    check = verifyDuelLevelSolvability(fallback, gravityG, checkOpts);
  }
  if (!check.viable && fallback.blackHoles.length > 0) {
    fallback.blackHoles[0].y = Math.round(Math.max(minY + 25 * boardScale, 115 * boardScale));
    fallback.blackHoles[0].mass = 40;
    check = verifyDuelLevelSolvability(fallback, gravityG, checkOpts);
  }
  if (!check.viable && fallback.blackHoles.length > 0) {
    const calibratedMass = Math.max(
      3,
      Math.round(40 * Math.min(1, 400 / Math.max(400, gravityG)) * Math.min(1, boardScale * boardScale))
    );
    fallback.blackHoles[0].mass = calibratedMass;
    check = verifyDuelLevelSolvability(fallback, gravityG, checkOpts);
    while (!check.viable && fallback.blackHoles.length > 0 && fallback.blackHoles[0].mass > 1) {
      fallback.blackHoles[0].mass = Math.max(1, Math.floor(fallback.blackHoles[0].mass * 0.5));
      check = verifyDuelLevelSolvability(fallback, gravityG, checkOpts);
    }
  }

  fallback.duelViability = {
    p1Solutions: check.p1Analysis.solutionCount,
    p2Solutions: check.p2Analysis.solutionCount,
  };
  return fallback;
}

// Generate random level layout with 360° rotational variety, obstacle occlusion, and guaranteed solvability
export function generateRandomLevel(width = 960, height = 600, config = {}) {
  const baseSeed = config.seed !== undefined ? Number(config.seed) : Math.floor(Math.random() * 1000000);
  const boardScale = config.boardScale || 1.0;
  const sW = width * boardScale;
  const sH = height * boardScale;
  const gravityG = config.gravityG !== undefined ? Number(config.gravityG) : DEFAULT_G;
  const requestedTier = config.difficultyTier || 'auto';

  // Determine explicit pathway mode: 'random' | 'preset' | 'runtime_scored'
  let mode = config.generationMode;
  if (!mode) {
    if (config.presetSeed !== undefined || config.usePreset) {
      mode = 'preset';
    } else if (config.bypassPresets) {
      mode = requestedTier && requestedTier !== 'auto' ? 'runtime_scored' : 'random';
    } else if (requestedTier && requestedTier !== 'auto') {
      mode = 'preset';
    } else {
      mode = 'random';
    }
  }

  // Pathway 2: Pre-mined Golden Seed Presets
  if (mode === 'preset') {
    const preset = getGoldenPreset(requestedTier, baseSeed);
    if (preset) {
      const level = JSON.parse(JSON.stringify(preset));
      level.gravityG = gravityG;
      level.seed = baseSeed;
      level.generationMode = 'preset';

      if (config.enableEnemyShip === false) {
        level.enemyShip = null;
      } else if (config.enableEnemyShip && !level.enemyShip) {
        level.enemyShip = {
          id: 'enemy_1',
          x: 750,
          y: 150,
          radius: 20,
          status: 'active',
          name: 'Enemy Interceptor',
        };
      }

      if (config.enableBlackHoles === false) {
        level.blackHoles = [];
      } else if (config.enableBlackHoles && (!level.blackHoles || level.blackHoles.length === 0)) {
        level.blackHoles = [{
          id: 'bh_1',
          x: 480,
          y: 300,
          radius: 18,
          eventRadius: 46,
          mass: 220,
          fill: '#000000',
          glow: 'rgba(168, 85, 247, 0.6)',
        }];
      }
      return level;
    }
    // If no preset available for requested tier, fall back to runtime scoring
    mode = 'runtime_scored';
  }
  const budgetMap = {
    easy: 15,
    medium: 30,
    hard: 60,
    extreme: 150,
    nightmare: 300,
    singularity: 400,
    auto: 15,
  };
  const maxAttempts = mode === 'duel' ? 35 : (budgetMap[requestedTier] || 15);

  const TIER_RANKS = { easy: 1, medium: 2, hard: 3, extreme: 4, nightmare: 5, singularity: 6, unrated: 99 };
  const targetRank = TIER_RANKS[requestedTier] || 0;

  let bestLevel = null;
  let bestScoreDiff = Infinity;
  let bestMinSide = 0;
  let bestTotalBoth = 0;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const currentSeed = (baseSeed + attempt * 10007) & 0x7fffffff;
    const rng = mulberry32(currentSeed);

    const isExtremeOrNightmare = requestedTier === 'extreme' || requestedTier === 'nightmare' || requestedTier === 'singularity';
    const isWildMix = config.wildMix || config.bypassPresets;

    const countSetting = config.planetCount || 'auto';
    const numPlanets =
      countSetting === 'auto'
        ? (isWildMix ? 2 + Math.floor(rng() * 4) : (isExtremeOrNightmare ? 3 + Math.floor(rng() * 3) : 2 + Math.floor(rng() * 2)))
        : Math.max(1, Math.min(5, Number(countSetting)));

    const baseMassMult = config.massMult ? Number(config.massMult) : 1.0;
    const massMult = mode === 'duel'
      ? baseMassMult
      : (isWildMix ? baseMassMult * (0.8 + rng() * 1.4) : (isExtremeOrNightmare ? baseMassMult * 1.6 : baseMassMult));

    // Canvas Playable Boundaries (clear of edges & bottom HUD)
    const marginX = 80 * boardScale;
    const marginYTop = 80 * boardScale;
    const marginYBottom = 110 * boardScale;
    const minX = marginX;
    const maxX = sW - marginX;
    const minY = marginYTop;
    const maxY = sH - marginYBottom;

    const cX = (minX + maxX) / 2;
    const cY = (minY + maxY) / 2;
    const rX = (maxX - minX) * 0.42;
    const rY = (maxY - minY) * 0.42;

    // Rule 1: 360° Rotational Placement for Ship & Target
    let sx, sy, tx, ty;
    let validPair = false;
    let pairAttempts = 0;

    do {
      pairAttempts++;
      const theta1 = rng() * Math.PI * 2;
      const rFactor1 = 0.6 + rng() * 0.38;
      sx = cX + rX * rFactor1 * Math.cos(theta1);
      sy = cY + rY * rFactor1 * Math.sin(theta1);

      const deltaTheta = ((100 + rng() * 160) * Math.PI) / 180;
      const theta2 = theta1 + (rng() > 0.5 ? deltaTheta : -deltaTheta);
      const rFactor2 = 0.6 + rng() * 0.38;
      tx = cX + rX * rFactor2 * Math.cos(theta2);
      ty = cY + rY * rFactor2 * Math.sin(theta2);

      sx = Math.max(minX, Math.min(maxX, sx));
      sy = Math.max(minY, Math.min(maxY, sy));
      tx = Math.max(minX, Math.min(maxX, tx));
      ty = Math.max(minY, Math.min(maxY, ty));

      if (mode === 'duel') {
        sx = (140 + rng() * 60) * boardScale;
        sy = (220 + rng() * 160) * boardScale;
        tx = (760 + rng() * 60) * boardScale;
        ty = (220 + rng() * 160) * boardScale;
        validPair = true;
      } else {
        const dist = Math.hypot(tx - sx, ty - sy);
        if (dist >= 220 * Math.sqrt(boardScale)) {
          validPair = true;
        }
      }
    } while (!validPair && pairAttempts < 50);

    const ship = { x: Math.round(sx), y: Math.round(sy) };
    const target = {
      x: Math.round(tx),
      y: Math.round(ty),
      radius: 24,
    };

    // Space Objects lists
    const planets = [];
    const blackHoles = [];
    const asteroids = [];
    const wormholes = [];
    const pulsars = [];
    const boosters = [];
    const shields = [];
    const occupiedList = [];

    const planetColors = [
      { fill: '#3b82f6', glow: 'rgba(59, 130, 246, 0.35)', name: 'Oceanus' },
      { fill: '#ef4444', glow: 'rgba(239, 68, 68, 0.35)', name: 'Ares Prime' },
      { fill: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.35)', name: 'Nebula Alpha' },
      { fill: '#f59e0b', glow: 'rgba(245, 158, 11, 0.35)', name: 'Helios Jr' },
      { fill: '#10b981', glow: 'rgba(16, 185, 129, 0.35)', name: 'Verdant' },
    ];

    const isPositionOccupied = (x, y, minClearance = 80 * Math.sqrt(boardScale)) => {
      const shipClearance = mode === 'duel'
        ? Math.max(minClearance, 105 * Math.sqrt(boardScale))
        : minClearance;
      if (Math.hypot(x - target.x, y - target.y) < shipClearance) return true;
      if (Math.hypot(x - ship.x, y - ship.y) < shipClearance + 10) return true;
      for (const item of occupiedList) {
        if (Math.hypot(x - item.x, y - item.y) < minClearance + item.radius) return true;
      }
      return false;
    };

    const duelEnableBlackHoles = mode === 'duel' ? Boolean(config.enableBlackHoles) : false;

    // Place Duel Black Hole BEFORE planets on/near the perpendicular bisector with calibrated mass
    if (mode === 'duel' && duelEnableBlackHoles) {
      const mx = (ship.x + target.x) / 2;
      const my = (ship.y + target.y) / 2;
      const dx = target.x - ship.x;
      const dy = target.y - ship.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const px = -uy;
      const py = ux;
      const side = rng() > 0.5 ? 1 : -1;
      const perpOffset = side * (75 + rng() * 85) * boardScale;
      const alongOffset = (rng() - 0.5) * 35 * boardScale;
      const bx = Math.max(
        minX + 60 * boardScale,
        Math.min(maxX - 60 * boardScale, mx + px * perpOffset + ux * alongOffset)
      );
      const by = Math.max(
        minY + 30 * boardScale,
        Math.min(maxY - 30 * boardScale, my + py * perpOffset + uy * alongOffset)
      );
      const bh = {
        id: 'bh_1',
        x: Math.round(bx),
        y: Math.round(by),
        radius: 18,
        eventRadius: 40,
        mass: 55 * massMult,
      };
      blackHoles.push(bh);
      occupiedList.push(bh);
    }

    // Select Archetype Placement Pattern
    const archetypes = ['slalom_gate', 'saddle_funnel', 'anchor_block', 'random_scatter', 'cluster'];
    const selectedArchetype = mode === 'duel' && duelEnableBlackHoles
      ? 'random_scatter'
      : (isWildMix ? archetypes[Math.floor(rng() * archetypes.length)] : 'slalom_gate');

    for (let i = 0; i < numPlanets; i++) {
      let px, py, radius, mass;
      let attempts = 0;

      do {
        attempts++;
        if (selectedArchetype === 'slalom_gate' && i === 0 && attempts < 40) {
          const tLerp = 0.35 + rng() * 0.3;
          const mx = ship.x + (target.x - ship.x) * tLerp;
          const my = ship.y + (target.y - ship.y) * tLerp;
          const normX = -(target.y - ship.y);
          const normY = target.x - ship.x;
          const normLen = Math.hypot(normX, normY) || 1;
          const offsetDist = (rng() > 0.5 ? 1 : -1) * (15 + rng() * 55) * Math.sqrt(boardScale);
          px = mx + (normX / normLen) * offsetDist;
          py = my + (normY / normLen) * offsetDist;
        } else if (selectedArchetype === 'saddle_funnel' && i < 2 && attempts < 40) {
          const tLerp = i === 0 ? 0.3 : 0.7;
          const mx = ship.x + (target.x - ship.x) * tLerp;
          const my = ship.y + (target.y - ship.y) * tLerp;
          const normX = -(target.y - ship.y);
          const normY = target.x - ship.x;
          const normLen = Math.hypot(normX, normY) || 1;
          const side = i === 0 ? 1 : -1;
          px = mx + (normX / normLen) * side * (40 + rng() * 40);
          py = my + (normY / normLen) * side * (40 + rng() * 40);
        } else {
          px = minX + rng() * (maxX - minX);
          py = minY + rng() * (maxY - minY);
        }
        radius = 28 + Math.floor(rng() * 34);
        mass = Math.round(radius * (1.2 + rng() * 1.5) * massMult);
      } while (isPositionOccupied(px, py, radius + 40 * Math.sqrt(boardScale)) && attempts < 120);

      const theme = planetColors[i % planetColors.length];
      const planetObj = {
        id: i + 1,
        x: Math.round(px),
        y: Math.round(py),
        radius,
        mass,
        fill: theme.fill,
        glow: theme.glow,
        name: theme.name,
      };

      planets.push(planetObj);
      occupiedList.push(planetObj);
    }

    // Optional Phenomena Mix (1P black holes stay post-planet with 220*massMult, eventRadius 46)
    const shouldEnableBlackHoles = mode === 'duel'
      ? false
      : (config.enableBlackHoles ?? (isWildMix ? rng() < 0.35 : (isExtremeOrNightmare && rng() > 0.5)));
    if (shouldEnableBlackHoles) {
      let bx, by;
      let attempts = 0;
      do {
        bx = minX + rng() * (maxX - minX);
        by = minY + rng() * (maxY - minY);
        attempts++;
      } while (isPositionOccupied(bx, by, 100 * Math.sqrt(boardScale)) && attempts < 120);

      const bh = {
        id: 'bh_1',
        x: Math.round(bx),
        y: Math.round(by),
        radius: 18,
        eventRadius: 46,
        mass: 220 * massMult,
      };
      blackHoles.push(bh);
      occupiedList.push(bh);
    }

    const shouldEnableAsteroids = config.enableAsteroids ?? isExtremeOrNightmare;
    if (shouldEnableAsteroids) {
      let ax, ay;
      if (isExtremeOrNightmare) {
        // Place blocking asteroid near sightline
        const t = 0.4 + rng() * 0.2;
        ax = ship.x + (target.x - ship.x) * t + (rng() - 0.5) * 30;
        ay = ship.y + (target.y - ship.y) * t + (rng() - 0.5) * 30;
      } else {
        let attempts = 0;
        do {
          ax = minX + rng() * (maxX - minX);
          ay = minY + rng() * (maxY - minY);
          attempts++;
        } while (isPositionOccupied(ax, ay, 85 * Math.sqrt(boardScale)) && attempts < 120);
      }

      const ast = {
        id: 'ast_1',
        x: Math.round(ax),
        y: Math.round(ay),
        radius: 50,
        dragFactor: 0.95,
      };
      asteroids.push(ast);
      occupiedList.push(ast);
    }

    if (config.enableWormholes) {
      let w1x, w1y, w2x, w2y;
      let attempts = 0;
      do {
        w1x = minX + rng() * (maxX - minX) * 0.45;
        w1y = minY + rng() * (maxY - minY);
        w2x = minX + (maxX - minX) * 0.55 + rng() * (maxX - minX) * 0.45;
        w2y = minY + rng() * (maxY - minY);
        attempts++;
      } while (
        (isPositionOccupied(w1x, w1y, 65 * Math.sqrt(boardScale)) || isPositionOccupied(w2x, w2y, 65 * Math.sqrt(boardScale))) &&
        attempts < 150
      );

      const portalA = { id: 'portal_a', x: Math.round(w1x), y: Math.round(w1y), radius: 22, color: '#06b6d4', pairId: 'portal_b' };
      const portalB = { id: 'portal_b', x: Math.round(w2x), y: Math.round(w2y), radius: 22, color: '#a855f7', pairId: 'portal_a' };

      wormholes.push(portalA, portalB);
      occupiedList.push(portalA, portalB);
    }

    if (config.enablePulsars) {
      let rx, ry;
      let attempts = 0;
      do {
        rx = minX + rng() * (maxX - minX);
        ry = minY + rng() * (maxY - minY);
        attempts++;
      } while (isPositionOccupied(rx, ry, 90 * Math.sqrt(boardScale)) && attempts < 120);

      const pulsar = {
        id: 'pul_1',
        x: Math.round(rx),
        y: Math.round(ry),
        radius: 24,
        mass: -140 * massMult,
        color: '#38bdf8',
      };
      pulsars.push(pulsar);
      occupiedList.push(pulsar);
    }

    if (config.enableBoosters) {
      let gx, gy;
      let attempts = 0;
      do {
        gx = minX + rng() * (maxX - minX);
        gy = minY + rng() * (maxY - minY);
        attempts++;
      } while (isPositionOccupied(gx, gy, 75 * Math.sqrt(boardScale)) && attempts < 120);

      const booster = {
        id: 'boost_1',
        x: Math.round(gx),
        y: Math.round(gy),
        radius: 26,
        boostMult: 1.45,
      };
      boosters.push(booster);
      occupiedList.push(booster);
    }

    if (config.enableShields) {
      let mx, my;
      let attempts = 0;
      do {
        mx = minX + rng() * (maxX - minX);
        my = minY + rng() * (maxY - minY);
        attempts++;
      } while (isPositionOccupied(mx, my, 80 * Math.sqrt(boardScale)) && attempts < 120);

      const shieldObj = {
        id: 'shield_1',
        x: Math.round(mx),
        y: Math.round(my),
        radius: 20,
        shieldRadius: 40,
        mass: 40 * massMult,
      };
      shields.push(shieldObj);
      occupiedList.push(shieldObj);
    }

    let enemyShip = null;
    if (config.enableEnemyShip || mode === 'duel') {
      let ex = target.x;
      let ey = target.y;

      if (mode !== 'duel') {
        let attempts = 0;
        do {
          ex = minX + rng() * (maxX - minX);
          ey = minY + rng() * (maxY - minY);
          attempts++;
        } while (
          (isPositionOccupied(ex, ey, 80 * Math.sqrt(boardScale)) || Math.hypot(ex - ship.x, ey - ship.y) < 160 * Math.sqrt(boardScale)) &&
          attempts < 120
        );
      }

      const enemyObj = {
        id: 'enemy_1',
        x: Math.round(ex),
        y: Math.round(ey),
        radius: 20,
        status: 'active',
        name: mode === 'duel' ? 'Player 2 Ship' : 'Enemy Interceptor',
      };
      enemyShip = enemyObj;
      occupiedList.push(enemyObj);
    }

    const candidateLevel = {
      seed: baseSeed,
      ship,
      target,
      planets,
      blackHoles,
      asteroids,
      wormholes,
      pulsars,
      boosters,
      shields,
      enemyShip,
    };
    candidateLevel.generationMode = mode;

    if (mode === 'duel') {
      const duelMaxFrames = Math.round(600 * Math.max(1, boardScale));
      const minSolutions = attempt < 20 ? 2 : 1;
      const duelCheck = verifyDuelLevelSolvability(candidateLevel, gravityG, {
        angleSteps: 72,
        powerMin: 25,
        powerMax: 60,
        powerSteps: 5,
        maxFrames: duelMaxFrames,
        minSolutions,
        earlyExit: true,
      });
      if (duelCheck.viable) {
        candidateLevel.duelViability = {
          p1Solutions: duelCheck.p1Analysis.solutionCount,
          p2Solutions: duelCheck.p2Analysis.solutionCount,
        };
        return candidateLevel;
      }
      const minSide = Math.min(
        duelCheck.p1Analysis.solutionCount,
        duelCheck.p2Analysis.solutionCount
      );
      const totalBoth =
        duelCheck.p1Analysis.solutionCount + duelCheck.p2Analysis.solutionCount;
      if (
        minSide > 0 &&
        (minSide > bestMinSide || (minSide === bestMinSide && totalBoth > bestTotalBoth))
      ) {
        candidateLevel.duelViability = {
          p1Solutions: duelCheck.p1Analysis.solutionCount,
          p2Solutions: duelCheck.p2Analysis.solutionCount,
        };
        bestLevel = candidateLevel;
        bestMinSide = minSide;
        bestTotalBoth = totalBoth;
      }
      continue;
    }

    // Rule 5: Solvability & Difficulty Verification Pass
    const isSolvableCoarse = verifyLevelSolvability(candidateLevel, gravityG);
    if (isSolvableCoarse) {
      const difficultyRating = evaluateMapDifficulty(candidateLevel, { gravityG });
      candidateLevel.difficultyRating = difficultyRating;

      // Pathway 1: Pure Random (return first valid solvable map)
      if (mode === 'random' || requestedTier === 'auto') {
        return candidateLevel;
      }

      // Pathway 3: Runtime Scored (target tier match)
      if (difficultyRating.tier !== 'unrated') {
        if (!bestLevel) {
          bestLevel = candidateLevel;
          if (targetRank > 0) {
            bestScoreDiff = Math.abs(TIER_RANKS[difficultyRating.tier] - targetRank);
          }
        } else if (targetRank > 0) {
          const scoreDiff = Math.abs(TIER_RANKS[difficultyRating.tier] - targetRank);
          if (scoreDiff < bestScoreDiff) {
            bestScoreDiff = scoreDiff;
            bestLevel = candidateLevel;
          }
        }

        if (difficultyRating.tier === requestedTier) {
          return candidateLevel;
        }
      }
    }
  }

  if (bestLevel) {
    if (mode === 'duel') {
      bestLevel.generationMode = 'duel';
      return bestLevel;
    }
    if (!bestLevel.difficultyRating) {
      bestLevel.difficultyRating = evaluateMapDifficulty(bestLevel, { gravityG });
    }
    bestLevel.generationMode = mode;
    return bestLevel;
  }

  if (mode === 'duel') {
    return buildSymmetricDuelFallback({ baseSeed, boardScale, gravityG, config, sW, sH });
  }

  // Deterministic playable fallback so generateRandomLevel never returns null and crashes the UI
  const fallbackLevel = {
    seed: baseSeed,
    ship: { x: Math.round(160 * boardScale), y: Math.round(300 * boardScale) },
    target: { x: Math.round(800 * boardScale), y: Math.round(300 * boardScale), radius: 24 },
    planets: [
      {
        id: 1,
        x: Math.round(480 * boardScale),
        y: Math.round(180 * boardScale),
        radius: 36,
        mass: Math.round(50 * (config.massMult ? Number(config.massMult) : 1.0)),
        fill: '#3b82f6',
        glow: 'rgba(59, 130, 246, 0.35)',
        name: 'Oceanus',
      },
    ],
    blackHoles: [],
    asteroids: [],
    wormholes: [],
    pulsars: [],
    boosters: [],
    shields: [],
    enemyShip: config.enableEnemyShip
      ? {
          id: 'enemy_1',
          x: Math.round(750 * boardScale),
          y: Math.round(150 * boardScale),
          radius: 20,
          status: 'active',
          name: 'Enemy Interceptor',
        }
      : null,
    generationMode: mode,
  };
  fallbackLevel.difficultyRating = evaluateMapDifficulty(fallbackLevel, { gravityG });
  return fallbackLevel;
}

// 3-Archetype Enemy AI Aiming Trajectory Generator
export function calculateEnemyAim(enemyShip, playerShip, level, _gravityG = DEFAULT_G) {
  if (!enemyShip || enemyShip.status !== 'active') return null;

  const dx = playerShip.x - enemyShip.x;
  const dy = playerShip.y - enemyShip.y;
  const directAngle = Math.atan2(dy, dx);

  const randVal = Math.random();
  let chosenArchetype = 'direct';
  let archetypeName = '🎯 Direct Pressure';

  if (randVal < 0.40) {
    chosenArchetype = 'direct';
    archetypeName = '🎯 Direct Pressure';
  } else if (randVal < 0.75) {
    chosenArchetype = 'slingshot';
    archetypeName = '🪐 Slingshot Trick Shot';
  } else {
    chosenArchetype = 'lob';
    archetypeName = '🚀 Deep Space Lob';
  }

  let finalAngle = directAngle;
  let finalPower = 50;

  if (chosenArchetype === 'direct') {
    // Direct pressure with humanized ±12° scatter
    const errorDeg = (Math.random() * 24 - 12);
    finalAngle = directAngle + (errorDeg * Math.PI) / 180;
    finalPower = 35 + Math.random() * 15;
  } else if (chosenArchetype === 'slingshot') {
    // Slingshot around nearest planet's gravity well
    const { planets = [] } = level;
    if (planets.length > 0) {
      const nearestPlanet = planets.reduce((prev, curr) => {
        const dPrev = Math.hypot(prev.x - enemyShip.x, prev.y - enemyShip.y);
        const dCurr = Math.hypot(curr.x - enemyShip.x, curr.y - enemyShip.y);
        return dCurr < dPrev ? curr : prev;
      }, planets[0]);

      // Target tangent edge of nearest planet
      const pAngle = Math.atan2(nearestPlanet.y - enemyShip.y, nearestPlanet.x - enemyShip.x);
      const tangentOffset = (Math.random() > 0.5 ? 1 : -1) * 0.35;
      finalAngle = pAngle + tangentOffset;
      finalPower = 38 + Math.random() * 16;
    } else {
      finalAngle = directAngle + ((Math.random() * 30 - 15) * Math.PI) / 180;
      finalPower = 45;
    }
  } else if (chosenArchetype === 'lob') {
    // Deep Space Lob (high angle offset, moderate power)
    const lobOffsetDeg = Math.random() > 0.5 ? (40 + Math.random() * 30) : -(40 + Math.random() * 30);
    finalAngle = directAngle + (lobOffsetDeg * Math.PI) / 180;
    finalPower = 45 + Math.random() * 15;
  }

  const finalAngleDeg = Math.round(((finalAngle * 180) / Math.PI + 360) % 360);

  return {
    archetype: chosenArchetype,
    archetypeName,
    angleDeg: finalAngleDeg,
    power: Math.round(finalPower),
    initialVel: {
      x: (finalPower / 4.8) * Math.cos(finalAngle),
      y: (finalPower / 4.8) * Math.sin(finalAngle),
    },
  };
}

// Return level as-is in 2D mode
export function getEvaluatedLevelAtTime(level) {
  return level;
}

// Calculate individual gravitational acceleration vectors
export function calculateIndividualGravitationalAccels(x, y, level, gravityG = DEFAULT_G) {
  const { planets = [], blackHoles = [], pulsars = [] } = level;
  const sources = [
    ...planets,
    ...blackHoles.map((b) => ({ ...b, fill: '#f97316', name: 'Black Hole Singularity', mass: b.mass * 3.5 })),
    ...pulsars.map((p) => ({ ...p, fill: '#38bdf8', name: 'Repulsive Pulsar' })),
  ];

  return sources.map((p) => {
    const dx = p.x - x;
    const dy = p.y - y;
    const distSq = dx * dx + dy * dy;
    const dist = Math.sqrt(distSq);

    if (dist < (p.radius || 20) * 0.5) {
      return { planet: p, ax: 0, ay: 0, accelMag: 0, angle: 0, dist };
    }

    const rawAccel = (gravityG * p.mass) / Math.max(distSq, 400);
    const accelMag = Math.abs(rawAccel);
    const rawAngle = Math.atan2(dy, dx);
    const angle = rawAccel < 0 ? rawAngle + Math.PI : rawAngle;
    const ax = rawAccel * (dx / dist);
    const ay = rawAccel * (dy / dist);

    return {
      planet: p,
      ax,
      ay,
      accelMag,
      angle,
      dist,
    };
  });
}

// Calculate total net gravitational acceleration at position (x, y)
export function calculateGravitationalAccel(x, y, level, gravityG = DEFAULT_G) {
  let ax = 0;
  let ay = 0;

  const { planets = [], blackHoles = [], pulsars = [] } = level;
  const sources = [
    ...planets,
    ...blackHoles.map((b) => ({ ...b, mass: b.mass * 3.5 })),
    ...pulsars,
  ];

  for (const p of sources) {
    const dx = p.x - x;
    const dy = p.y - y;
    const distSq = dx * dx + dy * dy;
    const dist = Math.sqrt(distSq);

    if (dist < (p.radius || 20) * 0.5) continue;

    const accel = (gravityG * p.mass) / Math.max(distSq, 400);

    ax += accel * (dx / dist);
    ay += accel * (dy / dist);
  }

  return { ax, ay };
}

// Step physics forward by dt seconds with space phenomena interactions
export function updateProjectilePhysics(
  pos,
  vel,
  level,
  dt = 0.016,
  gravityG = DEFAULT_G,
  simSpeedScale = 1.0,
  warpCooldown = 0,
  boostedIds = null
) {
  const { ax, ay } = calculateGravitationalAccel(pos.x, pos.y, level, gravityG);
  const SPEED_FACTOR = 0.55 * simSpeedScale;

  let vx = vel.x + ax * dt * 35 * SPEED_FACTOR;
  let vy = vel.y + ay * dt * 35 * SPEED_FACTOR;

  // 1. Asteroid Cloud Drag / Friction
  const { asteroids = [], wormholes = [], boosters = [] } = level;
  for (const ast of asteroids) {
    if (Math.hypot(pos.x - ast.x, pos.y - ast.y) <= ast.radius) {
      vx *= ast.dragFactor;
      vy *= ast.dragFactor;
    }
  }

  // 2. Booster Speed Gate Pass-Through (pure via boostedIds Set, zero level mutation)
  let boosted = false;
  for (const b of boosters) {
    const boosterKey = b.id !== undefined ? b.id : b;
    if (
      Math.hypot(pos.x - b.x, pos.y - b.y) <= b.radius &&
      (!boostedIds || !boostedIds.has(boosterKey))
    ) {
      vx *= b.boostMult;
      vy *= b.boostMult;
      boosted = true;
      if (boostedIds) {
        boostedIds.add(boosterKey);
      }
    }
  }

  let nPos = {
    x: pos.x + vx * dt * 35 * SPEED_FACTOR,
    y: pos.y + vy * dt * 35 * SPEED_FACTOR,
  };

  let newWarpCooldown = Math.max(0, warpCooldown - 1);
  let warped = false;

  // 3. Wormhole Portal Teleportation (rim-exit placement + speed-adaptive cooldown)
  if (wormholes.length >= 2 && newWarpCooldown === 0) {
    for (const w of wormholes) {
      if (Math.hypot(nPos.x - w.x, nPos.y - w.y) <= w.radius) {
        const destPortal = wormholes.find((item) => item.id === w.pairId);
        if (destPortal) {
          const speed = Math.hypot(vx, vy);
          const exitOffset = (destPortal.radius || 22) + 2;
          if (speed > 1e-6) {
            nPos = {
              x: destPortal.x + (vx / speed) * exitOffset,
              y: destPortal.y + (vy / speed) * exitOffset,
            };
          } else {
            nPos = { x: destPortal.x, y: destPortal.y };
          }
          const stepPerFrame = speed * dt * 35 * SPEED_FACTOR;
          newWarpCooldown = Math.max(
            30,
            Math.min(90, Math.ceil(((destPortal.radius || 22) + 6) / Math.max(stepPerFrame, 0.2)))
          );
          warped = true;
          break;
        }
      }
    }
  }

  return {
    pos: nPos,
    vel: { x: vx, y: vy },
    accel: { ax, ay },
    warpCooldown: newWarpCooldown,
    warped,
    boosted,
  };
}

// Check collisions: 'target', 'hit_enemy', 'hit_player', 'hit_p1', 'hit_p2', 'planet', 'black_hole', 'shield_bounce', 'out_of_bounds', or 'none'
export function checkCollisions(pos, vel, level, shooter = 'player', _width = 960, _height = 600) {
  const { target, ship, enemyShip, planets = [], blackHoles = [], shields = [] } = level;

  const isDuelShot =
    level.generationMode === 'duel' || shooter === 'player1' || shooter === 'player2';
  const p2HitRadius = isDuelShot
    ? (enemyShip?.radius || 20) + 4
    : (enemyShip?.radius || 20) + 6;
  const p1HitRadius = isDuelShot ? (ship?.radius || 20) + 4 : 18;

  // Check target hit (only in single player puzzle mode)
  if (level.generationMode !== 'duel' && shooter === 'player' && target && Math.hypot(pos.x - target.x, pos.y - target.y) <= target.radius + 6) {
    return { type: 'target' };
  }

  // Check P1 / Player hit P2 / Enemy ship
  if (
    (shooter === 'player' || shooter === 'player1') &&
    enemyShip &&
    enemyShip.status === 'active' &&
    Math.hypot(pos.x - enemyShip.x, pos.y - enemyShip.y) <= p2HitRadius
  ) {
    return { type: shooter === 'player1' ? 'hit_p2' : 'hit_enemy', name: enemyShip.name || 'Enemy Interceptor' };
  }

  // Check P2 / Enemy hit P1 ship
  if (
    (shooter === 'enemy' || shooter === 'player2') &&
    ship &&
    Math.hypot(pos.x - ship.x, pos.y - ship.y) <= p1HitRadius
  ) {
    return { type: shooter === 'player2' ? 'hit_p1' : 'hit_player', name: 'Player 1 Ship' };
  }

  // Check Black Hole Event Horizon hit
  for (const bh of blackHoles) {
    if (Math.hypot(pos.x - bh.x, pos.y - bh.y) <= bh.eventRadius) {
      return { type: 'black_hole', name: 'Black Hole Event Horizon' };
    }
  }

  // Check Elastic Shield Moon Bounce
  for (const sh of shields) {
    const d = Math.hypot(pos.x - sh.x, pos.y - sh.y);
    if (d <= sh.shieldRadius && d >= sh.radius) {
      const nx = (pos.x - sh.x) / d;
      const ny = (pos.y - sh.y) / d;
      const dot = vel.x * nx + vel.y * ny;

      if (dot < 0) {
        const rVx = vel.x - 2 * dot * nx;
        const rVy = vel.y - 2 * dot * ny;
        return {
          type: 'shield_bounce',
          reflectedVel: { x: rVx * 1.05, y: rVy * 1.05 },
        };
      }
    }
  }

  // Check planet hits
  for (const p of planets) {
    if (Math.hypot(pos.x - p.x, pos.y - p.y) <= p.radius + 5) {
      return { type: 'planet', name: p.name };
    }
  }

  // Generous Deep Space Outer Arena Boundary (7.5x standard board)
  if (pos.x < -6000 || pos.x > 6960 || pos.y < -4000 || pos.y > 4600) {
    return { type: 'out_of_bounds' };
  }

  return { type: 'none' };
}

