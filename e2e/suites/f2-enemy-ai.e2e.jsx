import { describe, it, expect, vi } from 'vitest';
import {
  mountApp,
  clickElement,
  advanceFrames,
  advanceUntil,
  flushTimers,
  queryButton,
  queryByText,
  getSvg,
  aimViaSvgHandle,
  findAimHandle,
  findIntegerSolution,
  openConfigDrawer,
  switchDrawerTabIfPresent,
  findCheckboxByLabel,
  pressKey,
} from '../helpers/appHarness.jsx';
import { generateRandomLevel } from '../../src/utils/physics.js';
import { calculateSmartEnemyAim } from '../../src/game/ai/enemyAISolver.js';
import { simulateTrajectory } from '../../src/game/ai/trajectorySimulator.js';

function findSeedWithEnemyHitPlayer() {
  for (let seed = 100; seed < 260; seed++) {
    const lvl = generateRandomLevel(960, 600, {
      generationMode: 'random',
      seed,
      enableEnemyShip: true,
    });
    if (!lvl || !lvl.enemyShip) continue;
    const aim = calculateSmartEnemyAim(lvl.enemyShip, lvl.ship, lvl, 400);
    if (aim && aim.simOutcome === 'hit_player') {
      return { seed, lvl, aim };
    }
  }
  return null;
}

function findSeedWithPlayerHitEnemy() {
  for (let seed = 100; seed < 260; seed++) {
    const lvl = generateRandomLevel(960, 600, {
      generationMode: 'random',
      seed,
      enableEnemyShip: true,
    });
    if (!lvl || !lvl.enemyShip) continue;
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player', maxFrames: 500 });
    // Check if there's an angle/power hitting enemy_1 directly
    const { ship, enemyShip } = lvl;
    const directAngle = Math.round(((Math.atan2(enemyShip.y - ship.y, enemyShip.x - ship.x) * 180) / Math.PI + 360) % 360);
    if (sol || Math.hypot(enemyShip.x - ship.x, enemyShip.y - ship.y) > 150) {
      // Search specifically for hit_enemy
      for (const aOff of [0, 3, -3, 6, -6, 10, -10, 15, -15, 20, -20]) {
        const angleDeg = (directAngle + aOff + 360) % 360;
        for (const power of [55, 50, 45, 60, 40]) {
          const hitTest = findIntegerSolutionForEnemy(lvl, angleDeg, power);
          if (hitTest) return { seed, lvl, angleDeg, power };
        }
      }
    }
  }
  return null;
}

function findIntegerSolutionForEnemy(lvl, angleDeg, power) {
  const res = simulateTrajectory({
    startPos: lvl.ship,
    angleDeg,
    power,
    level: lvl,
    gravityG: 400,
    maxFrames: 450,
    shooter: 'player',
  });
  return res.outcome === 'hit_enemy';
}

describe('F2: 1P vs AI Enemy Interceptor', () => {
  // Tier 1 (Happy Path)
  it('F2-T1-01: enabling Hostile Enemy Interceptor renders Enemy Interceptor entity in SVG stage', () => {
    const mounted = mountApp({ url: '/?mode=random&seed=4242&enemy=1' });
    try {
      const svg = getSvg(mounted.container);
      expect(svg).not.toBeNull();
      const enemyLabel = queryByText(svg, /Enemy Interceptor/i, 'text');
      expect(enemyLabel).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F2-T1-02: missing target triggers enemy_aiming threat arc and enemy_flying counter-shot', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242, enableEnemyShip: true });
    expect(lvl?.enemyShip).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242&enemy=1' });
    try {
      // Aim deliberately away (180° left at power 60 -> out of bounds quickly)
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');

      // Advance until player shot terminates and enemy enters enemy_aiming (threat arc path)
      const enteredAiming = advanceUntil(
        () => Boolean(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')),
        500,
        16
      );
      expect(enteredAiming).toBe(true);

      // Advance past 850ms enemy aim delay -> enemy projectile actually flies away from enemyShip
      await flushTimers(900);
      advanceFrames(5);
      const svg = getSvg(mounted.container);
      const enemyProjectile = svg?.querySelector('circle[stroke="#ef4444"][r="7"]');
      expect(enemyProjectile).not.toBeNull();
      const cx = Number(enemyProjectile.getAttribute('cx'));
      const cy = Number(enemyProjectile.getAttribute('cy'));
      expect(Math.hypot(cx - lvl.enemyShip.x, cy - lvl.enemyShip.y)).toBeGreaterThan(2);
      expect(svg?.querySelector('polyline[stroke="#ef4444"]')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F2-T1-03: after enemy counter-shot misses, turn returns to player and aiming handle re-enables', async () => {
    vi.useFakeTimers();
    // Pick a seed where enemy does NOT hit player
    let safeSeed = 4242;
    for (let s = 4240; s < 4260; s++) {
      const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: s, enableEnemyShip: true });
      const aim = lvl?.enemyShip ? calculateSmartEnemyAim(lvl.enemyShip, lvl.ship, lvl, 400) : null;
      if (aim && aim.simOutcome !== 'hit_player') {
        safeSeed = s;
        break;
      }
    }

    const mounted = mountApp({ url: `/?mode=random&seed=${safeSeed}&enemy=1` });
    try {
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');

      // Wait for enemy aiming threat arc
      const sawEnemyAiming = advanceUntil(
        () => Boolean(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')),
        500,
        16
      );
      expect(sawEnemyAiming).toBe(true);

      await flushTimers(900);

      // Wait for enemy shot to finish and aim handle to return
      const backToPlayer = advanceUntil(
        () => Boolean(findAimHandle(getSvg(mounted.container))),
        600,
        16
      );
      expect(backToPlayer).toBe(true);
      expect(queryByText(mounted.container, /Probe Intercepted!/i)).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F2-T1-04: player hitting Enemy Interceptor disables it, awards +150 score, and skips enemy turn', async () => {
    vi.useFakeTimers();
    const setup = findSeedWithPlayerHitEnemy();
    expect(setup).not.toBeNull();

    const mounted = mountApp({ url: `/?mode=random&seed=${setup.seed}&enemy=1` });
    try {
      aimViaSvgHandle(mounted.container, setup.angleDeg, setup.power, false);
      pressKey('Space');

      const disabledRendered = advanceUntil(
        () => Boolean(queryByText(getSvg(mounted.container), /^Disabled$/i, 'text')),
        500,
        16
      );
      expect(disabledRendered).toBe(true);
      expect(queryByText(mounted.container, /Score:\s*150/i)).not.toBeNull();

      // Advance >1000ms to confirm no enemy counter-shot triggers
      await flushTimers(1000);
      expect(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')).toBeNull();
      expect(findAimHandle(getSvg(mounted.container))).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F2-T1-05: enemy counter-shot hitting player probe shows Probe Intercepted! round-end summary', async () => {
    vi.useFakeTimers();
    const setup = findSeedWithEnemyHitPlayer();
    expect(setup).not.toBeNull();

    const mounted = mountApp({ url: `/?mode=random&seed=${setup.seed}&enemy=1` });
    try {
      // Miss away from target/enemy so enemy takes turn
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');

      const sawEnemyAiming = advanceUntil(
        () => Boolean(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')),
        500,
        16
      );
      expect(sawEnemyAiming).toBe(true);

      await flushTimers(900);

      const intercepted = advanceUntil(
        () => Boolean(queryByText(mounted.container, /Probe Intercepted!/i)),
        600,
        16
      );
      expect(intercepted).toBe(true);
    } finally {
      mounted.unmount();
    }
  });

  // Tier 2 (Boundaries, Edge Cases & Error Handling)
  it('F2-T2-01: missing a subsequent shot when Enemy Interceptor is disabled does NOT trigger an enemy turn', async () => {
    vi.useFakeTimers();
    const setup = findSeedWithPlayerHitEnemy();
    expect(setup).not.toBeNull();

    const mounted = mountApp({ url: `/?mode=random&seed=${setup.seed}&enemy=1` });
    try {
      // First shot disables enemy
      aimViaSvgHandle(mounted.container, setup.angleDeg, setup.power, false);
      pressKey('Space');
      const disabled = advanceUntil(
        () => Boolean(queryByText(getSvg(mounted.container), /^Disabled$/i, 'text')),
        500,
        16
      );
      expect(disabled).toBe(true);

      // Second shot misses deliberately
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      const backToIdle = advanceUntil(
        () => Boolean(findAimHandle(getSvg(mounted.container))),
        500,
        16
      );
      expect(backToIdle).toBe(true);

      await flushTimers(1000);
      expect(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F2-T2-02: stopping flight during enemy_flying cancels enemy flight loop and restores player turn', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242, enableEnemyShip: true });
    expect(lvl?.enemyShip).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242&enemy=1' });
    try {
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');

      const sawEnemyAiming = advanceUntil(
        () => Boolean(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')),
        500,
        16
      );
      expect(sawEnemyAiming).toBe(true);

      await flushTimers(900);
      advanceFrames(5);
      const svg = getSvg(mounted.container);
      const enemyProjectile = svg?.querySelector('circle[stroke="#ef4444"][r="7"]');
      expect(enemyProjectile).not.toBeNull();
      const cx = Number(enemyProjectile.getAttribute('cx'));
      const cy = Number(enemyProjectile.getAttribute('cy'));
      expect(Math.hypot(cx - lvl.enemyShip.x, cy - lvl.enemyShip.y)).toBeGreaterThan(2);
      expect(svg?.querySelector('polyline[stroke="#ef4444"]')).not.toBeNull();

      // Stop via Stop button or [Space]
      const stopBtn = queryButton(mounted.container, /Stop/i);
      if (stopBtn) {
        clickElement(stopBtn);
      } else {
        pressKey('Space');
      }

      expect(getSvg(mounted.container)?.querySelector('circle[stroke="#ef4444"][r="7"]')).toBeNull();
      expect(findAimHandle(getSvg(mounted.container))).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F2-T2-03: toggling Hostile Enemy Interceptor OFF removes enemy ship from the regenerated level', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242&enemy=1' });
    try {
      expect(queryByText(getSvg(mounted.container), /Enemy Interceptor/i, 'text')).not.toBeNull();

      const drawer = openConfigDrawer(mounted.container);
      expect(drawer).not.toBeNull();
      switchDrawerTabIfPresent(drawer, /Customize/i);

      const enemyCheckbox = findCheckboxByLabel(drawer, /Hostile Enemy Interceptor/i);
      expect(enemyCheckbox).not.toBeNull();
      clickElement(enemyCheckbox);
      await flushTimers(100);

      expect(queryByText(getSvg(mounted.container), /Enemy Interceptor/i, 'text')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F2-T2-04: calculateSmartEnemyAim returns null when disabled/missing and returns finite aim with black holes', () => {
    expect(calculateSmartEnemyAim(null, { x: 100, y: 300 }, { planets: [] })).toBeNull();
    expect(
      calculateSmartEnemyAim({ x: 700, y: 300, status: 'disabled', radius: 20 }, { x: 100, y: 300 }, { planets: [] })
    ).toBeNull();

    const lvl = generateRandomLevel(960, 600, {
      generationMode: 'random',
      seed: 777,
      enableEnemyShip: true,
      enableBlackHoles: true,
    });
    expect(lvl).not.toBeNull();
    expect(lvl.enemyShip).not.toBeNull();
    const aim = calculateSmartEnemyAim(lvl.enemyShip, lvl.ship, lvl, 400);
    expect(aim).not.toBeNull();
    expect(Number.isFinite(aim.angleDeg)).toBe(true);
    expect(Number.isFinite(aim.power)).toBe(true);
    expect(Number.isFinite(aim.initialVel.x)).toBe(true);
    expect(Number.isFinite(aim.initialVel.y)).toBe(true);
  });

  it('F2-T2-05: enemy flight exceeding MAX_ENEMY_FRAMES (500) terminates cleanly and restores player turn', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242&enemy=1' });
    try {
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');

      const sawEnemyAiming = advanceUntil(
        () => Boolean(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')),
        500,
        16
      );
      expect(sawEnemyAiming).toBe(true);

      await flushTimers(900);

      // Even in worst case of 500 frames, enemy turn must conclude by 520 frames
      const finished = advanceUntil(
        () => Boolean(findAimHandle(getSvg(mounted.container))) || Boolean(queryByText(mounted.container, /Probe Intercepted!/i)),
        520,
        16
      );
      expect(finished).toBe(true);
    } finally {
      mounted.unmount();
    }
  });
});
