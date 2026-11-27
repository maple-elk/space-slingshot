import { describe, it, expect } from 'vitest';
import {
  updateProjectilePhysics,
  generateRandomLevel,
  DEFAULT_G,
} from '../utils/physics';
import { analyzeLevelSolutions } from '../game/ai/levelSolver';
import { getAllGoldenPresets } from '../game/data/presetRegistry';

describe('Physics Determinism & Stability', () => {
  it('tracks boosters via boostedIds Set without mutating level.boosters', () => {
    const frozenBooster = Object.freeze({
      id: 'boost_1',
      x: 150,
      y: 300,
      radius: 30,
      boostMult: 1.5,
    });
    const level = {
      ship: { x: 100, y: 300 },
      target: { x: 600, y: 300, radius: 24 },
      planets: [],
      blackHoles: [],
      asteroids: [],
      wormholes: [],
      pulsars: [],
      boosters: [frozenBooster],
      shields: [],
    };

    const shot1Ids = new Set();
    const step1 = updateProjectilePhysics(
      { x: 150, y: 300 },
      { x: 10, y: 0 },
      level,
      0.016,
      DEFAULT_G,
      1.0,
      0,
      shot1Ids
    );
    expect(step1.boosted).toBe(true);
    expect(step1.vel.x).toBeCloseTo(15, 5);
    expect(shot1Ids.has('boost_1')).toBe(true);
    expect(frozenBooster.boostedThisShot).toBeUndefined();

    // Second frame inside same booster with same shot1Ids does NOT boost again
    const step2 = updateProjectilePhysics(
      { x: 152, y: 300 },
      step1.vel,
      level,
      0.016,
      DEFAULT_G,
      1.0,
      0,
      shot1Ids
    );
    expect(step2.boosted).toBe(false);
    expect(step2.vel.x).toBeCloseTo(15, 5);

    // Consecutive solver sweeps see identical booster behavior (no cross-shot mutation)
    const sweep1 = analyzeLevelSolutions(level, { angleSteps: 36, powerSteps: 3 });
    const sweep2 = analyzeLevelSolutions(level, { angleSteps: 36, powerSteps: 3 });
    expect(sweep1.solutionCount).toBe(sweep2.solutionCount);
  });

  it('exits wormholes cleanly at low power (10..12) without ping-ponging back', () => {
    const level = {
      ship: { x: 100, y: 300 },
      target: { x: 900, y: 300, radius: 24 },
      planets: [],
      blackHoles: [],
      asteroids: [],
      wormholes: [
        { id: 'portal_a', x: 120, y: 300, radius: 22, pairId: 'portal_b' },
        { id: 'portal_b', x: 600, y: 300, radius: 22, pairId: 'portal_a' },
      ],
      pulsars: [],
      boosters: [],
      shields: [],
    };

    for (const power of [10, 11, 12]) {
      let pos = { x: 100, y: 300 };
      let vel = { x: power / 4.8, y: 0 };
      let warpCooldown = 0;
      let warpCount = 0;

      for (let frame = 0; frame < 180; frame++) {
        const res = updateProjectilePhysics(
          pos,
          vel,
          level,
          0.016,
          DEFAULT_G,
          1.0,
          warpCooldown,
          new Set()
        );
        if (res.warped) {
          warpCount += 1;
        }
        pos = res.pos;
        vel = res.vel;
        warpCooldown = res.warpCooldown;
      }

      expect(warpCount).toBe(1);
      expect(pos.x).toBeGreaterThan(622);
    }
  });

  it('normalizes preset black hole override fallback with eventRadius 46 and mass 220', () => {
    const bhLessPreset = getAllGoldenPresets().level2.find(
      (p) => !p.blackHoles || p.blackHoles.length === 0
    );
    expect(bhLessPreset).toBeDefined();

    const level = generateRandomLevel(960, 600, {
      generationMode: 'preset',
      difficultyTier: 'easy',
      seed: bhLessPreset.seed,
      enableBlackHoles: true,
    });

    expect(level.blackHoles.length).toBeGreaterThan(0);
    const bh = level.blackHoles[0];
    expect(bh.id).toBe('bh_1');
    expect(bh.eventRadius).toBe(46);
    expect(bh.mass).toBe(220);
    expect(bh.radius).toBe(18);
  });
});
