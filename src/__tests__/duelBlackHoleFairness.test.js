import { describe, it, expect } from 'vitest';
import { generateRandomLevel, DEFAULT_G } from '../utils/physics';
import { verifyDuelLevelSolvability } from '../game/ai/levelSolver';
import { simulateTrajectory } from '../game/ai/trajectorySimulator';

function buildFairnessScenarios() {
  const scenarios = [];
  const boardScales = [0.7, 1.0, 1.0, 1.25, 1.5];
  const planetCounts = ['auto', 1, 2, 3, 4];
  const gravityValues = [300, 400, 400, 500, 600];

  for (let i = 0; i < 55; i++) {
    const seed = 1001 + i * 7919;
    const boardScale = boardScales[i % boardScales.length];
    const planetCount = planetCounts[i % planetCounts.length];
    const gravityG = gravityValues[i % gravityValues.length];
    const withPhenomena = i % 7 === 0;

    scenarios.push({
      seed,
      boardScale,
      planetCount,
      gravityG,
      config: {
        generationMode: 'duel',
        seed,
        boardScale,
        planetCount,
        gravityG,
        enableBlackHoles: true,
        enableAsteroids: withPhenomena,
        enableWormholes: withPhenomena,
        enablePulsars: withPhenomena,
        enableBoosters: withPhenomena,
        enableShields: withPhenomena,
      },
    });
  }
  return scenarios;
}

function runFairnessBatch(scenarios) {
  for (const scenario of scenarios) {
    const level = generateRandomLevel(960, 600, scenario.config);
    expect(level).not.toBeNull();
    expect(level.generationMode).toBe('duel');
    expect(level.blackHoles.length).toBeGreaterThan(0);
    expect(level.enemyShip).toBeTruthy();

    const bh = level.blackHoles[0];
    expect(bh.mass).toBeGreaterThan(0);
    const p1DistToBh = Math.hypot(level.ship.x - bh.x, level.ship.y - bh.y);
    const p2DistToBh = Math.hypot(level.enemyShip.x - bh.x, level.enemyShip.y - bh.y);

    // Neither ship starts trapped inside or on the rim of the event horizon
    expect(p1DistToBh).toBeGreaterThan(bh.eventRadius + 40);
    expect(p2DistToBh).toBeGreaterThan(bh.eventRadius + 40);

    // Verify neither player is occluded by a planet on top of their ship
    for (const p of level.planets) {
      expect(Math.hypot(level.ship.x - p.x, level.ship.y - p.y)).toBeGreaterThan(p.radius + 10);
      expect(Math.hypot(level.enemyShip.x - p.x, level.enemyShip.y - p.y)).toBeGreaterThan(p.radius + 10);
    }

    const maxFrames = Math.round(600 * Math.max(1, scenario.boardScale));
    const check = verifyDuelLevelSolvability(level, scenario.gravityG, {
      angleSteps: 72,
      powerMin: 25,
      powerMax: 60,
      powerSteps: 5,
      maxFrames,
      minSolutions: 1,
    });

    expect(check.viable).toBe(true);
    expect(check.p1Analysis.solutionCount).toBeGreaterThan(0);
    expect(check.p2Analysis.solutionCount).toBeGreaterThan(0);

    // Spot-check trajectory simulator confirms winning shot for both players
    const p1Best = check.p1Analysis.solutions[0];
    const p1Sim = simulateTrajectory({
      startPos: level.ship,
      angleDeg: p1Best.angleDeg,
      power: p1Best.power,
      level,
      gravityG: scenario.gravityG,
      maxFrames,
      shooter: 'player1',
      recordPoints: false,
    });
    expect(p1Sim.outcome).toBe('hit_p2');

    const p2Best = check.p2Analysis.solutions[0];
    const p2Sim = simulateTrajectory({
      startPos: level.enemyShip,
      angleDeg: p2Best.angleDeg,
      power: p2Best.power,
      level,
      gravityG: scenario.gravityG,
      maxFrames,
      shooter: 'player2',
      recordPoints: false,
    });
    expect(p2Sim.outcome).toBe('hit_p1');
  }
}

describe('2-Player Duel Black Hole Fairness (>= 50 Matches)', () => {
  const allScenarios = buildFairnessScenarios();

  it('ensures mutual viability & non-trapped spawns for BH matches 1-11', () => {
    runFairnessBatch(allScenarios.slice(0, 11));
  }, 60000);

  it('ensures mutual viability & non-trapped spawns for BH matches 12-22', () => {
    runFairnessBatch(allScenarios.slice(11, 22));
  }, 60000);

  it('ensures mutual viability & non-trapped spawns for BH matches 23-33', () => {
    runFairnessBatch(allScenarios.slice(22, 33));
  }, 60000);

  it('ensures mutual viability & non-trapped spawns for BH matches 34-44', () => {
    runFairnessBatch(allScenarios.slice(33, 44));
  }, 60000);

  it('ensures mutual viability & non-trapped spawns for BH matches 45-55', () => {
    runFairnessBatch(allScenarios.slice(44, 55));
  }, 60000);

  it('returns viable symmetric fallback when extreme parameters exhaust random duel attempts', () => {
    const extremeLevel = generateRandomLevel(960, 600, {
      generationMode: 'duel',
      seed: 424242,
      planetCount: 5,
      massMult: 3.0,
      gravityG: DEFAULT_G,
      enableBlackHoles: true,
    });

    expect(extremeLevel).not.toBeNull();
    expect(extremeLevel.blackHoles.length).toBeGreaterThan(0);
    expect(extremeLevel.blackHoles[0].mass).toBeGreaterThan(0);
    const check = verifyDuelLevelSolvability(extremeLevel, DEFAULT_G);
    expect(check.viable).toBe(true);
    expect(check.p1Analysis.solutionCount).toBeGreaterThan(0);
    expect(check.p2Analysis.solutionCount).toBeGreaterThan(0);
  });

  it('calibrates fallback black hole mass for extreme gravityG=2000 and boardScale=0.6 with positive BH mass', () => {
    const highGravitySmallScale = generateRandomLevel(960, 600, {
      generationMode: 'duel',
      seed: 424242,
      planetCount: 5,
      massMult: 1,
      boardScale: 0.6,
      gravityG: 2000,
      enableBlackHoles: true,
    });

    expect(highGravitySmallScale).not.toBeNull();
    expect(highGravitySmallScale.blackHoles.length).toBeGreaterThan(0);
    expect(highGravitySmallScale.blackHoles[0].mass).toBeGreaterThan(0);

    const check = verifyDuelLevelSolvability(highGravitySmallScale, 2000, {
      maxFrames: Math.round(600 * Math.max(1, 0.6)),
    });
    expect(check.viable).toBe(true);
    expect(check.p1Analysis.solutionCount).toBeGreaterThan(0);
    expect(check.p2Analysis.solutionCount).toBeGreaterThan(0);
  });
});
