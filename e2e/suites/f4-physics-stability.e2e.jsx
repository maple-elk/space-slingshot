import { describe, it, expect, vi } from 'vitest';
import {
  mountApp,
  clickElement,
  advanceFrames,
  advanceUntil,
  flushTimers,
  queryButton,
  getSvg,
  getUrlSearchParams,
  aimViaSvgHandle,
  findAimHandle,
  getShipSvgPos,
  openConfigDrawer,
  switchDrawerTabIfPresent,
  findSliderByLabel,
  pressKey,
} from '../helpers/appHarness.jsx';
import {
  generateRandomLevel,
  updateProjectilePhysics,
  DEFAULT_G,
} from '../../src/utils/physics.js';
import { simulateTrajectory } from '../../src/game/ai/trajectorySimulator.js';
import { buildDeepLinkUrl } from '../../src/utils/deepLink.js';
import { getAllGoldenPresets } from '../../src/game/data/presetRegistry.js';

describe('F4: Physics Determinism & Stability', () => {
  // Tier 1 (Happy Path)
  it('F4-T1-01: booster gate accelerates projectile via boostedIds Set without mutating level.boosters', () => {
    const level = {
      ship: { x: 100, y: 300 },
      target: { x: 800, y: 300, radius: 24 },
      planets: [],
      blackHoles: [],
      asteroids: [],
      wormholes: [],
      pulsars: [],
      boosters: [{ id: 'boost_1', x: 130, y: 300, radius: 30, boostMult: 1.5 }],
      shields: [],
    };

    const boostedIds = new Set();
    const step1 = updateProjectilePhysics({ x: 120, y: 300 }, { x: 10, y: 0 }, level, 0.016, DEFAULT_G, 1.0, 0, boostedIds);
    expect(step1.vel.x).toBeCloseTo(15, 5);
    expect(boostedIds.has('boost_1')).toBe(true);
    // Must NEVER mutate level.boosters[0]
    expect(level.boosters[0].boostedThisShot).toBeUndefined();
    expect('boostedThisShot' in level.boosters[0]).toBe(false);

    // A fresh second shot with a new Set must boost identically
    const boostedIds2 = new Set();
    const step2 = updateProjectilePhysics({ x: 120, y: 300 }, { x: 10, y: 0 }, level, 0.016, DEFAULT_G, 1.0, 0, boostedIds2);
    expect(step2.vel.x).toBeCloseTo(15, 5);
  });

  it('F4-T1-02: low-power wormhole entry teleports cleanly without infinite portal ping-pong', () => {
    const level = {
      ship: { x: 100, y: 300 },
      target: { x: 850, y: 300, radius: 24 },
      planets: [],
      blackHoles: [],
      asteroids: [],
      wormholes: [
        { id: 'portal_a', x: 140, y: 300, radius: 22, pairId: 'portal_b' },
        { id: 'portal_b', x: 500, y: 300, radius: 22, pairId: 'portal_a' },
      ],
      pulsars: [],
      boosters: [],
      shields: [],
    };

    // Low power = 10 -> very slow projectile that previously ping-ponged inside portal_b after 30-frame cooldown
    const sim = simulateTrajectory({
      startPos: level.ship,
      angleDeg: 0,
      power: 10,
      level,
      gravityG: DEFAULT_G,
      maxFrames: 450,
      shooter: 'player',
    });

    // Count how many times trajectory jumps > 100px in one frame (teleport count)
    let teleports = 0;
    for (let i = 1; i < sim.points.length; i++) {
      const jump = Math.hypot(sim.points[i].x - sim.points[i - 1].x, sim.points[i].y - sim.points[i - 1].y);
      if (jump > 100) teleports += 1;
    }

    expect(teleports).toBe(1);
    expect(sim.finalPos.x).toBeGreaterThan(530);
  });

  it('F4-T1-03: preset black hole fallback normalizes { mass: 220, eventRadius: 46 } when preset lacks BH', () => {
    const allPresets = getAllGoldenPresets();
    const bhLessPreset = allPresets.level2.find((p) => !p.blackHoles || p.blackHoles.length === 0);
    expect(bhLessPreset).toBeDefined();

    const lvl = generateRandomLevel(960, 600, {
      generationMode: 'preset',
      difficultyTier: 'level2',
      seed: bhLessPreset.seed,
      enableBlackHoles: true,
    });

    expect(lvl).not.toBeNull();
    expect(lvl.blackHoles.length).toBeGreaterThan(0);
    const bh = lvl.blackHoles[0];
    expect(bh.mass).toBe(220);
    expect(bh.eventRadius).toBe(46);
  });

  it('F4-T1-04: trapped/slow projectile hits MAX_PLAYER_FRAMES timeout and returns control to idle', () => {
    vi.useFakeTimers();
    // Very slow speed & high scale so projectile cannot leave [-6000, 6960] quickly
    const mounted = mountApp({ url: '/?mode=random&seed=4242&scale=1.8&speed=0.2' });
    try {
      aimViaSvgHandle(mounted.container, 180, 10, false);
      pressKey('Space');

      // Advance a few frames to verify flight started
      advanceFrames(5);
      expect(findAimHandle(getSvg(mounted.container))).toBeNull();

      // Must terminate cleanly via MAX_PLAYER_FRAMES within <= 2400 frames
      const timedOutCleanly = advanceUntil(
        () => Boolean(findAimHandle(getSvg(mounted.container))),
        2400,
        16
      );
      expect(timedOutCleanly).toBe(true);
    } finally {
      mounted.unmount();
    }
  });

  it('F4-T1-05: custom gravityG=900 is preserved across New Map regeneration and passed to level generator', async () => {
    vi.useFakeTimers();
    // Pick a deterministic seed where G=900 produces a distinct map from G=400 fallback
    let diffSeed = null;
    let lvl900 = null;
    for (let s = 1000; s < 1200; s++) {
      const l900 = generateRandomLevel(960, 600, { generationMode: 'random', seed: s, gravityG: 900 });
      const l400 = generateRandomLevel(960, 600, { generationMode: 'random', seed: s, gravityG: 400 });
      if (l900 && l400 && (l900.ship.x !== l400.ship.x || l900.ship.y !== l400.ship.y)) {
        diffSeed = s;
        lvl900 = l900;
        break;
      }
    }
    expect(diffSeed).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242&g=900' });
    try {
      expect(getUrlSearchParams().get('g')).toBe('900');

      let newMapBtn = queryButton(mounted.container, /New Orbit|New Map|New System/i);
      if (!newMapBtn) {
        const drawer = openConfigDrawer(mounted.container);
        expect(drawer).not.toBeNull();
        newMapBtn = queryButton(drawer, /New System|New Map|New Orbit/i);
      }
      expect(newMapBtn).not.toBeNull();

      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue((diffSeed + 0.5) / 1000000);
      try {
        clickElement(newMapBtn);
        await flushTimers(100);
      } finally {
        randomSpy.mockRestore();
      }

      expect(getUrlSearchParams().get('seed')).toBe(String(diffSeed));
      expect(getUrlSearchParams().get('g')).toBe('900');

      const renderedShip = getShipSvgPos(getSvg(mounted.container), false);
      expect(renderedShip).not.toBeNull();
      expect(renderedShip.x).toBe(lvl900.ship.x);
      expect(renderedShip.y).toBe(lvl900.ship.y);

      const drawer = openConfigDrawer(mounted.container);
      expect(drawer).not.toBeNull();
      switchDrawerTabIfPresent(drawer, /Customize/i);
      const gSlider = findSliderByLabel(drawer, /Gravity Constant/i);
      expect(gSlider).not.toBeNull();
      expect(gSlider.value).toBe('900');
    } finally {
      mounted.unmount();
    }
  });

  // Tier 2 (Boundaries, Edge Cases & Error Handling)
  it('F4-T2-01: syncUrlWithState does NOT call history.replaceState on every flight frame', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    try {
      aimViaSvgHandle(mounted.container, 180, 30, false);
      replaceSpy.mockClear();

      pressKey('Space');
      advanceFrames(40);

      // Should NOT fire once per frame (<= 3 state transitions allowed, never 40+)
      expect(replaceSpy.mock.calls.length).toBeLessThanOrEqual(3);
    } finally {
      replaceSpy.mockRestore();
      mounted.unmount();
    }
  });

  it('F4-T2-02: buildDeepLinkUrl omits default/false flags (worm=0, pulsar=0, booster=0, shield=0, g=400)', () => {
    const url = buildDeepLinkUrl(
      {
        gameMode: 'puzzle',
        mapGenerationMode: 'random',
        difficultyTier: 'auto',
        gravityG: 400,
        planetCount: 'auto',
        boardScale: 1.0,
        simSpeedScale: 1.0,
        massMult: 1.0,
        enableBlackHoles: false,
        enableAsteroids: false,
        enableWormholes: false,
        enablePulsars: false,
        enableBoosters: false,
        enableShields: false,
        enableEnemyShip: false,
        showGravityGradients: true,
        showGravityVectors: false,
        showNetVector: false,
      },
      4242,
      false,
      'http://localhost/'
    );

    const params = new URL(url).searchParams;
    expect(params.get('seed')).toBe('4242');
    expect(params.has('worm')).toBe(false);
    expect(params.has('pulsar')).toBe(false);
    expect(params.has('booster')).toBe(false);
    expect(params.has('shield')).toBe(false);
    expect(params.has('g')).toBe(false);
    expect(params.has('bh')).toBe(false);
    expect(params.has('ast')).toBe(false);
    expect(params.has('enemy')).toBe(false);
  });

  it('F4-T2-03: unmounting App mid-flight and during enemy/generation timers causes zero post-unmount errors', async () => {
    vi.useFakeTimers();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const mounted = mountApp({ url: '/?mode=random&seed=4242&enemy=1' });
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      advanceFrames(10);

      // Unmount mid-flight
      mounted.unmount();

      // Advance timers well past enemy turn & generation delays
      await flushTimers(1500);
      advanceFrames(30);

      expect(errorSpy).not.toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('F4-T2-04: same seed + same aim + same gravityG produces bit-identical simulateTrajectory output', () => {
    const lvl1 = generateRandomLevel(960, 600, { generationMode: 'random', seed: 5150, gravityG: 550 });
    const lvl2 = generateRandomLevel(960, 600, { generationMode: 'random', seed: 5150, gravityG: 550 });

    const run1 = simulateTrajectory({ startPos: lvl1.ship, angleDeg: 320, power: 48, level: lvl1, gravityG: 550, shooter: 'player' });
    const run2 = simulateTrajectory({ startPos: lvl2.ship, angleDeg: 320, power: 48, level: lvl2, gravityG: 550, shooter: 'player' });

    expect(run1.outcome).toBe(run2.outcome);
    expect(run1.frames).toBe(run2.frames);
    expect(run1.finalPos).toEqual(run2.finalPos);
    expect(run1.totalTurnDeg).toBe(run2.totalTurnDeg);
  });

  it('F4-T2-05: asteroid drag, pulsar repulsion, and shield bounce remain finite near centers (no NaN)', () => {
    const level = {
      ship: { x: 100, y: 300 },
      target: { x: 900, y: 300, radius: 24 },
      planets: [],
      blackHoles: [],
      asteroids: [{ id: 'ast_1', x: 160, y: 300, radius: 50, dragFactor: 0.92 }],
      wormholes: [],
      pulsars: [{ id: 'pul_1', x: 260, y: 300, radius: 24, mass: -180 }],
      boosters: [],
      shields: [{ id: 'sh_1', x: 400, y: 300, radius: 20, shieldRadius: 42, mass: 40 }],
    };

    const sim = simulateTrajectory({
      startPos: level.ship,
      angleDeg: 0,
      power: 55,
      level,
      gravityG: 400,
      maxFrames: 400,
      shooter: 'player',
    });

    expect(Number.isFinite(sim.finalPos.x)).toBe(true);
    expect(Number.isFinite(sim.finalPos.y)).toBe(true);
    for (const pt of sim.points) {
      expect(Number.isNaN(pt.x)).toBe(false);
      expect(Number.isNaN(pt.y)).toBe(false);
    }

    // Center coincidence test (dist === 0) must not produce NaN
    const zeroDist = updateProjectilePhysics({ x: 260, y: 300 }, { x: 5, y: 0 }, level, 0.016, 400, 1.0, 0, new Set());
    expect(Number.isFinite(zeroDist.pos.x)).toBe(true);
    expect(Number.isFinite(zeroDist.vel.x)).toBe(true);
  });
});
