import { describe, it, expect, vi } from 'vitest';
import {
  mountApp,
  clickElement,
  advanceUntil,
  flushTimers,
  queryButton,
  queryByText,
  getSvg,
  getUrlSearchParams,
  aimViaSvgHandle,
  findIntegerSolution,
  pressKey,
} from '../helpers/appHarness.jsx';
import { generateRandomLevel, checkCollisions } from '../../src/utils/physics.js';
import * as levelSolver from '../../src/game/ai/levelSolver.js';
import { simulateTrajectory } from '../../src/game/ai/trajectorySimulator.js';

function findDuelDirectHit(level, shooter) {
  const sol = findIntegerSolution(level, { gravityG: 400, shooter, maxFrames: 750 });
  return sol;
}

function runDuelBlackHoleFairnessBatch(startIndex, batchSize) {
  expect(typeof levelSolver.verifyDuelLevelSolvability).toBe('function');

  const configs = [
    { planetCount: 1, boardScale: 0.8, gravityG: 400 },
    { planetCount: 2, boardScale: 1.0, gravityG: 400 },
    { planetCount: 3, boardScale: 1.0, gravityG: 500 },
    { planetCount: 4, boardScale: 1.2, gravityG: 400 },
    { planetCount: 5, boardScale: 1.5, gravityG: 450 },
    { planetCount: 2, boardScale: 1.8, gravityG: 400 },
  ];

  let viableCount = 0;

  for (let offset = 0; offset < batchSize; offset++) {
    const i = startIndex + offset;
    const cfg = configs[i % configs.length];
    const seed = 1000 + i * 17;
    const lvl = generateRandomLevel(960, 600, {
      generationMode: 'duel',
      seed,
      enableBlackHoles: true,
      planetCount: cfg.planetCount,
      boardScale: cfg.boardScale,
      gravityG: cfg.gravityG,
    });

    expect(lvl).not.toBeNull();
    expect(lvl.blackHoles.length).toBeGreaterThan(0);

    const bh = lvl.blackHoles[0];
    const dP1 = Math.hypot(bh.x - lvl.ship.x, bh.y - lvl.ship.y);
    const dP2 = Math.hypot(bh.x - lvl.enemyShip.x, bh.y - lvl.enemyShip.y);
    expect(dP1).toBeGreaterThan((bh.eventRadius || 46) + 25);
    expect(dP2).toBeGreaterThan((bh.eventRadius || 46) + 25);

    const minShipX = Math.min(lvl.ship.x, lvl.enemyShip.x);
    const maxShipX = Math.max(lvl.ship.x, lvl.enemyShip.x);
    expect(bh.x).toBeGreaterThan(minShipX);
    expect(bh.x).toBeLessThan(maxShipX);

    for (const p of lvl.planets) {
      expect(Math.hypot(p.x - lvl.ship.x, p.y - lvl.ship.y)).toBeGreaterThan(p.radius + 20);
      expect(Math.hypot(p.x - lvl.enemyShip.x, p.y - lvl.enemyShip.y)).toBeGreaterThan(p.radius + 20);
    }

    const solvability = levelSolver.verifyDuelLevelSolvability(lvl, cfg.gravityG, {
      angleSteps: 72,
      powerMin: 25,
      powerMax: 60,
      powerSteps: 5,
      maxFrames: Math.round(650 * Math.max(1, cfg.boardScale)),
    });
    expect(solvability).not.toBeNull();
    expect(solvability.viable).toBe(true);
    expect(solvability.p1Analysis.solutionCount).toBeGreaterThan(0);
    expect(solvability.p2Analysis.solutionCount).toBeGreaterThan(0);
    if (solvability.viable) viableCount += 1;
  }

  expect(viableCount).toBe(batchSize);
}

describe('F3: 2P Local Duel Mode & Fair Black Holes', () => {
  // Tier 1 (Happy Path)
  it('F3-T1-01: toggling 1P Puzzle -> 2P Duel switches HUD to P1/P2 scores, hides Target Station, and renders both ships', () => {
    const mounted = mountApp();
    try {
      const modeBtn = queryButton(mounted.container, /1P Puzzle/i);
      expect(modeBtn).not.toBeNull();
      clickElement(modeBtn);

      expect(queryButton(mounted.container, /2P Duel/i)).not.toBeNull();
      expect(queryByText(mounted.container, /P1 Wins:/i)).not.toBeNull();
      expect(queryByText(mounted.container, /P2 Wins:/i)).not.toBeNull();
      expect(queryByText(mounted.container, /PLAYER 1'S TURN/i)).not.toBeNull();

      const svg = getSvg(mounted.container);
      expect(svg).not.toBeNull();
      expect(queryByText(svg, '🎯', 'text')).toBeNull();
      expect(queryByText(svg, 'Player 1', 'text')).not.toBeNull();
      expect(queryByText(svg, 'Player 2', 'text')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F3-T1-02: deep-link ?mode=duel initializes with P1 (335°) and mirrored P2 (205°) default aims', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      const svg = getSvg(mounted.container);
      expect(svg).not.toBeNull();

      const p1Poly = svg.querySelector('polygon[fill="#3b82f6"]');
      const p2Poly = svg.querySelector('polygon[fill="#ef4444"]');
      expect(p1Poly).not.toBeNull();
      expect(p2Poly).not.toBeNull();

      // P1 default 335° -> rotate(425) (335 + 90), P2 mirrored default 205° -> rotate(295) (205 + 90)
      expect(p1Poly.getAttribute('transform')).toBe('rotate(425)');
      expect(p2Poly.getAttribute('transform')).toBe('rotate(295)');
    } finally {
      mounted.unmount();
    }
  });

  it('F3-T1-03: P1 miss hands turn to P2 and preserves independent P1 and P2 aims across turns', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      // P1 aims at 180° power 60 (misses left OOB)
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');

      const p2Turn = advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2'S TURN/i)), 450, 16);
      expect(p2Turn).toBe(true);

      // P2 aims at 0° power 50 (misses right OOB)
      aimViaSvgHandle(mounted.container, 0, 50, true);
      pressKey('Space');

      const backToP1 = advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 1'S TURN/i)), 450, 16);
      expect(backToP1).toBe(true);

      // P1's preserved aim 180° -> polygon rotate(270)
      const p1Poly = getSvg(mounted.container)?.querySelector('polygon[fill="#3b82f6"]');
      expect(p1Poly).not.toBeNull();
      expect(p1Poly.getAttribute('transform')).toBe('rotate(270)');
    } finally {
      mounted.unmount();
    }
  });

  it('F3-T1-04: P1 hitting P2 triggers p1_win, increments P1 Wins, and shows PLAYER 1 WINS THE ROUND!', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'duel', seed: 101 });
    expect(lvl).not.toBeNull();
    const sol = findDuelDirectHit(lvl, 'player1');
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      const p1Won = advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 1 WINS THE ROUND!/i)), 750, 16);
      expect(p1Won).toBe(true);
      expect(queryByText(mounted.container, /P1 Wins:\s*1/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F3-T1-05: P2 hitting P1 triggers p2_win, increments P2 Wins, and shows PLAYER 2 WINS THE ROUND!', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'duel', seed: 101 });
    expect(lvl).not.toBeNull();
    const solP2 = findDuelDirectHit(lvl, 'player2');
    expect(solP2).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      // P1 misses cleanly left OOB
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      const p2Turn = advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2'S TURN/i)), 450, 16);
      expect(p2Turn).toBe(true);

      // P2 fires winning shot
      aimViaSvgHandle(mounted.container, solP2.angleDeg, solP2.power, true);
      pressKey('Space');

      const p2Won = advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2 WINS THE ROUND!/i)), 750, 16);
      expect(p2Won).toBe(true);
      expect(queryByText(mounted.container, /P2 Wins:\s*1/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F3-T1-06a: 2P Black Hole Fairness Batch 1/3 (20 of 60 seeded matches) has 100% mutual viability', () => {
    runDuelBlackHoleFairnessBatch(0, 20);
  });

  it('F3-T1-06b: 2P Black Hole Fairness Batch 2/3 (20 of 60 seeded matches) has 100% mutual viability', () => {
    runDuelBlackHoleFairnessBatch(20, 20);
  });

  it('F3-T1-06c: 2P Black Hole Fairness Batch 3/3 (20 of 60 seeded matches) has 100% mutual viability', () => {
    runDuelBlackHoleFairnessBatch(40, 20);
  });

  // Tier 2 (Boundaries, Edge Cases & Error Handling)
  it('F3-T2-01: checkCollisions enforces equalized symmetric hit radii (24px) for P1 and P2 in duel mode', () => {
    const duelLevel = {
      generationMode: 'duel',
      ship: { x: 160, y: 300, radius: 20 },
      enemyShip: { x: 800, y: 300, radius: 20, status: 'active', name: 'Player 2 Ship' },
      planets: [],
      blackHoles: [],
      shields: [],
    };

    // Inside 24px radius (e.g. 22px offset) -> BOTH must hit
    const p1HitP2 = checkCollisions({ x: 800 + 22, y: 300 }, { x: 1, y: 0 }, duelLevel, 'player1');
    const p2HitP1 = checkCollisions({ x: 160 + 22, y: 300 }, { x: -1, y: 0 }, duelLevel, 'player2');
    expect(p1HitP2.type).toBe('hit_p2');
    expect(p2HitP1.type).toBe('hit_p1');

    // Outside 24px radius (e.g. 25px offset) -> BOTH must miss
    const p1MissP2 = checkCollisions({ x: 800 + 25, y: 300 }, { x: 1, y: 0 }, duelLevel, 'player1');
    const p2MissP1 = checkCollisions({ x: 160 + 25, y: 300 }, { x: -1, y: 0 }, duelLevel, 'player2');
    expect(p1MissP2.type).toBe('none');
    expect(p2MissP1.type).toBe('none');
  });

  it('F3-T2-02: boardScale=0.6 and boardScale=1.8 scale duel symmetric spawns cleanly and pass verifyDuelLevelSolvability', () => {
    expect(typeof levelSolver.verifyDuelLevelSolvability).toBe('function');

    const compact = generateRandomLevel(960, 600, { generationMode: 'duel', seed: 303, boardScale: 0.6, enableBlackHoles: true });
    const expansive = generateRandomLevel(960, 600, { generationMode: 'duel', seed: 303, boardScale: 1.8, enableBlackHoles: true });

    expect(compact).not.toBeNull();
    expect(expansive).not.toBeNull();

    const compactSpan = Math.hypot(compact.enemyShip.x - compact.ship.x, compact.enemyShip.y - compact.ship.y);
    const expansiveSpan = Math.hypot(expansive.enemyShip.x - expansive.ship.x, expansive.enemyShip.y - expansive.ship.y);
    expect(expansiveSpan).toBeGreaterThan(compactSpan * 1.5);

    const s1 = levelSolver.verifyDuelLevelSolvability(compact, 400, {
      angleSteps: 72,
      powerMin: 25,
      powerMax: 60,
      powerSteps: 5,
      maxFrames: 650,
    });
    const s2 = levelSolver.verifyDuelLevelSolvability(expansive, 400, {
      angleSteps: 72,
      powerMin: 25,
      powerMax: 60,
      powerSteps: 5,
      maxFrames: 1100,
    });
    expect(s1.viable).toBe(true);
    expect(s2.viable).toBe(true);
  });

  it('F3-T2-03: rematch via Next Round / [Space] preserves P1/P2 scores and resets turn to P1 with 335°/205° aims', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'duel', seed: 101 });
    const sol = findDuelDirectHit(lvl, 'player1');
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      const won = advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 1 WINS THE ROUND!/i)), 750, 16);
      expect(won).toBe(true);
      expect(queryByText(mounted.container, /P1 Wins:\s*1/i)).not.toBeNull();

      pressKey('Space');
      await flushTimers(100);

      expect(queryByText(mounted.container, /PLAYER 1 WINS THE ROUND!/i)).toBeNull();
      expect(queryByText(mounted.container, /P1 Wins:\s*1/i)).not.toBeNull();
      expect(queryByText(mounted.container, /PLAYER 1'S TURN/i)).not.toBeNull();
      expect(getUrlSearchParams().get('seed')).not.toBe('101');

      const svg = getSvg(mounted.container);
      expect(svg.querySelector('polygon[fill="#3b82f6"]')?.getAttribute('transform')).toBe('rotate(425)');
      expect(svg.querySelector('polygon[fill="#ef4444"]')?.getAttribute('transform')).toBe('rotate(295)');
    } finally {
      mounted.unmount();
    }
  });

  it('F3-T2-04: switching 2P Duel -> 1P Puzzle restores Target Station and single-player turn/scoring', () => {
    const mounted = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      const modeBtn = queryButton(mounted.container, /2P Duel/i);
      expect(modeBtn).not.toBeNull();
      clickElement(modeBtn);

      expect(queryButton(mounted.container, /1P Puzzle/i)).not.toBeNull();
      expect(queryByText(mounted.container, /PLAYER 1'S TURN|PLAYER 2'S TURN/i)).toBeNull();
      expect(queryByText(getSvg(mounted.container), '🎯', 'text')).not.toBeNull();
      expect(queryByText(mounted.container, /Score:\s*0/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F3-T2-05: extreme duel config (enableBlackHoles=true, planetCount=5, gravityG=1200) maintains mutual viability', () => {
    expect(typeof levelSolver.verifyDuelLevelSolvability).toBe('function');

    const lvl = generateRandomLevel(960, 600, {
      generationMode: 'duel',
      seed: 999,
      enableBlackHoles: true,
      planetCount: 5,
      gravityG: 1200,
    });
    expect(lvl).not.toBeNull();
    expect(lvl.blackHoles.length).toBeGreaterThan(0);

    const res = levelSolver.verifyDuelLevelSolvability(lvl, 1200, {
      angleSteps: 72,
      powerMin: 25,
      powerMax: 60,
      powerSteps: 5,
      maxFrames: 750,
    });
    expect(res.viable).toBe(true);
    expect(res.p1Analysis.solutionCount).toBeGreaterThan(0);
    expect(res.p2Analysis.solutionCount).toBeGreaterThan(0);
  });

  it('F3-T2-06: hitting a black hole in 2P Duel awards 0 points and hands turn cleanly to opponent', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'duel', seed: 202, enableBlackHoles: true });
    expect(lvl).not.toBeNull();
    expect(lvl.blackHoles.length).toBeGreaterThan(0);

    // Find an integer shot from P1 that hits the black hole
    const bh = lvl.blackHoles[0];
    const approxAngle = Math.round(((Math.atan2(bh.y - lvl.ship.y, bh.x - lvl.ship.x) * 180) / Math.PI + 360) % 360);
    let bhShot = null;
    for (let offset = -20; offset <= 20 && !bhShot; offset += 1) {
      const a = (approxAngle + offset + 360) % 360;
      for (const p of [55, 45, 35, 60, 30]) {
        // Use simulateTrajectory via direct check
        const sim = findBlackHoleHit(lvl, a, p);
        if (sim) {
          bhShot = { angleDeg: a, power: p };
          break;
        }
      }
    }
    expect(bhShot).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=duel&seed=202&bh=1' });
    try {
      aimViaSvgHandle(mounted.container, bhShot.angleDeg, bhShot.power, false);
      pressKey('Space');

      const handedToP2 = advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2'S TURN/i)), 600, 16);
      expect(handedToP2).toBe(true);
      expect(queryByText(mounted.container, /P1 Wins:\s*0/i)).not.toBeNull();
      expect(queryByText(mounted.container, /P2 Wins:\s*0/i)).not.toBeNull();
      expect(queryByText(mounted.container, /WINS THE ROUND/i)).toBeNull();
    } finally {
      mounted.unmount();
    }
  });
});

function findBlackHoleHit(lvl, angleDeg, power) {
  const res = simulateTrajectory({
    startPos: lvl.ship,
    angleDeg,
    power,
    level: lvl,
    gravityG: 400,
    maxFrames: 450,
    shooter: 'player1',
  });
  return res.outcome === 'black_hole';
}
