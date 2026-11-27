import { describe, it, expect, vi } from 'vitest';
import {
  mountApp,
  setViewport,
  clickElement,
  setRangeValue,
  pressKey,
  advanceFrames,
  advanceUntil,
  flushTimers,
  flushMicrotasks,
  queryButton,
  queryByText,
  getSvg,
  getUrlSearchParams,
  aimViaSvgHandle,
  findAimHandle,
  getShipSvgPos,
  findIntegerSolution,
  openConfigDrawer,
  switchDrawerTabIfPresent,
  findSliderByLabel,
  findCheckboxByLabel,
  isElementHiddenInDom,
} from '../helpers/appHarness.jsx';
import { generateRandomLevel } from '../../src/utils/physics.js';
import { simulateTrajectory } from '../../src/game/ai/trajectorySimulator.js';

function findEnemyDestroyShot(lvl) {
  if (!lvl || !lvl.enemyShip) return null;
  const directAngle = Math.round(
    ((Math.atan2(lvl.enemyShip.y - lvl.ship.y, lvl.enemyShip.x - lvl.ship.x) * 180) / Math.PI + 360) % 360
  );
  for (let offset = 0; offset <= 25; offset += 1) {
    for (const sign of offset === 0 ? [1] : [1, -1]) {
      const a = (directAngle + sign * offset + 360) % 360;
      for (const p of [55, 50, 45, 60, 40]) {
        const res = simulateTrajectory({
          startPos: lvl.ship,
          angleDeg: a,
          power: p,
          level: lvl,
          gravityG: 400,
          maxFrames: 450,
          shooter: 'player',
        });
        if (res.outcome === 'hit_enemy') return { angleDeg: a, power: p };
      }
    }
  }
  return null;
}

describe('Tier 4: Real-World Application Scenarios', () => {
  it('T4-01: New Player 1P Discovery -> Aim -> Miss -> Past Trails -> Win -> Dismiss -> Next Level', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const winSol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(winSol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242', viewport: { width: 1280, height: 800 } });
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();
      const angleSlider = findSliderByLabel(launchBar, /Angle/i);
      const powerSlider = findSliderByLabel(launchBar, /Power/i);
      expect(angleSlider).not.toBeNull();
      expect(powerSlider).not.toBeNull();

      // 1. Miss shot via sliders + keyboard fine-tuning
      setRangeValue(angleSlider, 180);
      setRangeValue(powerSlider, 55);
      pressKey('ArrowRight', { key: 'ArrowRight' });
      const launchBtn = queryButton(launchBar, /Launch/i);
      expect(launchBtn).not.toBeNull();
      clickElement(launchBtn);
      expect(advanceUntil(() => Boolean(findAimHandle(getSvg(mounted.container))), 450, 16)).toBe(true);
      expect(queryByText(mounted.container, /Shots:\s*1/i)).not.toBeNull();

      // 2. Winning shot via sliders
      setRangeValue(angleSlider, winSol.angleDeg);
      setRangeValue(powerSlider, winSol.power);
      pressKey('Space');

      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16)).toBe(true);
      expect(queryByText(mounted.container, /Score:\s*100/i)).not.toBeNull();

      // 3. Dismiss EndSummaryModal to inspect past trails
      const dismissBtn = queryButton(mounted.container, /Dismiss|Close|Inspect|✕|×/i);
      expect(dismissBtn).not.toBeNull();
      clickElement(dismissBtn);
      expect(queryByText(mounted.container, /Target Reached!/i)).toBeNull();
      expect(getSvg(mounted.container).querySelectorAll('polyline[stroke-dasharray="4 4"]').length).toBe(2);

      // 4. Advance to Next Level
      const newMapBtn = queryButton(launchBar, /New Orbit|New Map/i);
      expect(newMapBtn).not.toBeNull();
      clickElement(newMapBtn);
      await flushTimers(100);
      expect(getUrlSearchParams().get('seed')).not.toBe('4242');
    } finally {
      mounted.unmount();
    }
  });

  it('T4-02: Power User Customization -> Deep-Link Share -> Fresh Reload Hydration', async () => {
    vi.useFakeTimers();
    const mounted1 = mountApp({ url: '/?mode=random&seed=4242' });
    let sharedPath;
    try {
      const drawer = openConfigDrawer(mounted1.container);
      expect(drawer).not.toBeNull();
      expect(switchDrawerTabIfPresent(drawer, /Customize/i)).not.toBeNull();

      const bhCheckbox = findCheckboxByLabel(drawer, /Black Hole/i);
      expect(bhCheckbox).not.toBeNull();
      clickElement(bhCheckbox);
      await flushTimers(100);
      const wormCheckbox = findCheckboxByLabel(drawer, /Wormhole/i);
      expect(wormCheckbox).not.toBeNull();
      clickElement(wormCheckbox);
      await flushTimers(100);
      const boosterCheckbox = findCheckboxByLabel(drawer, /Speed Booster/i);
      expect(boosterCheckbox).not.toBeNull();
      clickElement(boosterCheckbox);
      await flushTimers(100);
      const vectorsCheckbox = findCheckboxByLabel(drawer, /Planet Gravity Pull Vectors/i);
      expect(vectorsCheckbox).not.toBeNull();
      clickElement(vectorsCheckbox);

      const gSlider = findSliderByLabel(drawer, /Gravity Constant/i);
      expect(gSlider).not.toBeNull();
      setRangeValue(gSlider, 650);

      const copyBtn = queryButton(drawer, /Deep Link|Copy.*Link/i);
      expect(copyBtn).not.toBeNull();
      clickElement(copyBtn);
      await flushMicrotasks();

      expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
      const copied = navigator.clipboard.writeText.mock.calls[0][0];
      const parsed = new URL(copied);
      sharedPath = `${parsed.pathname}${parsed.search}`;
    } finally {
      mounted1.unmount();
    }

    // Fresh remount from shared deep link
    const mounted2 = mountApp({ url: sharedPath });
    try {
      const svg = getSvg(mounted2.container);
      expect(queryByText(svg, /Event Horizon/i, 'text')).not.toBeNull();
      expect(getUrlSearchParams().get('g')).toBe('650');
      expect(getUrlSearchParams().get('bh')).toBe('1');
      expect(getUrlSearchParams().get('worm')).toBe('1');
      expect(getUrlSearchParams().get('booster')).toBe('1');
      expect(getUrlSearchParams().get('vectors')).toBe('1');
    } finally {
      mounted2.unmount();
    }
  });

  it('T4-03: Full 2P Local Duel Match with Black Hole Best-of-3 (including BH miss & [Space] rematch)', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=duel&seed=202&bh=1' });
    try {
      // Round 1: P1 wins
      const seed1 = Number(getUrlSearchParams().get('seed'));
      const lvl1 = generateRandomLevel(960, 600, { generationMode: 'duel', seed: seed1, enableBlackHoles: true });
      const sol1 = findIntegerSolution(lvl1, { gravityG: 400, shooter: 'player1', maxFrames: 750 });
      expect(sol1).not.toBeNull();

      aimViaSvgHandle(mounted.container, sol1.angleDeg, sol1.power, false);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 1 WINS THE ROUND!/i)), 260, 50)).toBe(true);
      expect(queryByText(mounted.container, /P1 Wins:\s*1/i)).not.toBeNull();

      // [Space] rematch Round 2
      pressKey('Space');
      await flushTimers(100);

      // Round 2: P1 misses left OOB, then P2 wins
      const seed2 = Number(getUrlSearchParams().get('seed'));
      const lvl2 = generateRandomLevel(960, 600, { generationMode: 'duel', seed: seed2, enableBlackHoles: true });
      const sol2 = findIntegerSolution(lvl2, { gravityG: 400, shooter: 'player2', maxFrames: 750 });
      expect(sol2).not.toBeNull();

      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2'S TURN/i)), 160, 50)).toBe(true);

      aimViaSvgHandle(mounted.container, sol2.angleDeg, sol2.power, true);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2 WINS THE ROUND!/i)), 260, 50)).toBe(true);
      expect(queryByText(mounted.container, /P1 Wins:\s*1/i)).not.toBeNull();
      expect(queryByText(mounted.container, /P2 Wins:\s*1/i)).not.toBeNull();

      // [Space] rematch Round 3: P1 wins 2-1
      pressKey('Space');
      await flushTimers(100);

      const seed3 = Number(getUrlSearchParams().get('seed'));
      const lvl3 = generateRandomLevel(960, 600, { generationMode: 'duel', seed: seed3, enableBlackHoles: true });
      const sol3 = findIntegerSolution(lvl3, { gravityG: 400, shooter: 'player1', maxFrames: 750 });
      expect(sol3).not.toBeNull();

      aimViaSvgHandle(mounted.container, sol3.angleDeg, sol3.power, false);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 1 WINS THE ROUND!/i)), 260, 50)).toBe(true);
      expect(queryByText(mounted.container, /P1 Wins:\s*2/i)).not.toBeNull();
      expect(queryByText(mounted.container, /P2 Wins:\s*1/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('T4-04: 1P Tactical Combat vs Hostile Enemy Interceptor (counter-fire -> disable +150 -> win +100 = 250)', async () => {
    vi.useFakeTimers();
    let chosen = null;
    for (let seed = 100; seed < 260; seed++) {
      const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed, enableEnemyShip: true });
      const destroyShot = findEnemyDestroyShot(lvl);
      const targetShot = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
      if (destroyShot && targetShot) {
        chosen = { seed, lvl, destroyShot, targetShot };
        break;
      }
    }
    expect(chosen).not.toBeNull();

    const mounted = mountApp({ url: `/?mode=random&seed=${chosen.seed}&enemy=1` });
    try {
      // 1. Miss safely -> trigger enemy threat arc & counter-fire -> stop safely
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      expect(
        advanceUntil(() => Boolean(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')), 500, 16)
      ).toBe(true);
      await flushTimers(900);
      advanceFrames(2);
      pressKey('Space');
      expect(findAimHandle(getSvg(mounted.container))).not.toBeNull();

      // 2. Disable Enemy Interceptor (+150)
      aimViaSvgHandle(mounted.container, chosen.destroyShot.angleDeg, chosen.destroyShot.power, false);
      pressKey('Space');
      expect(
        advanceUntil(() => Boolean(queryByText(getSvg(mounted.container), /^Disabled$/i, 'text')), 500, 16)
      ).toBe(true);
      expect(queryByText(mounted.container, /Score:\s*150/i)).not.toBeNull();

      // 3. Sink final shot into Target Station (+100 -> 250)
      aimViaSvgHandle(mounted.container, chosen.targetShot.angleDeg, chosen.targetShot.power, false);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16)).toBe(true);
      expect(queryByText(mounted.container, /Score:\s*250/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('T4-05: Mobile Touch/Responsive Session (375x667) — launch controls, pointer drag, Escape drawer, mobile summary', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const winSol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(winSol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242', viewport: { width: 375, height: 667 } });
    try {
      setViewport(375, 667);

      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      // Pointer drag aim on SVG handle
      const svg = getSvg(mounted.container);
      const shipPos = getShipSvgPos(svg, false);
      expect(shipPos).not.toBeNull();
      aimViaSvgHandle(mounted.container, winSol.angleDeg, winSol.power, false);

      // Open and Escape-close simplified drawer
      const drawer = openConfigDrawer(mounted.container);
      expect(drawer).not.toBeNull();
      pressKey('Escape', { key: 'Escape' });
      expect(mounted.container.querySelector('[role="dialog"]')).toBeNull();

      // Launch via on-stage mobile button
      const mobileLaunchBtn = queryButton(launchBar, /Launch/i);
      expect(mobileLaunchBtn).not.toBeNull();
      clickElement(mobileLaunchBtn);
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16)).toBe(true);
      expect(queryButton(mounted.container, /Retry/i)).not.toBeNull();
      expect(queryButton(mounted.container, /Next Level/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('T4-06: Golden Singularity Catalog Run & Mode Switch Recovery (Preset -> Audio/FS -> 2P Duel -> 1P Puzzle)', async () => {
    vi.useFakeTimers();
    const mounted = mountApp();
    try {
      const drawer = openConfigDrawer(mounted.container);
      expect(drawer).not.toBeNull();
      expect(switchDrawerTabIfPresent(drawer, /Customize/i)).not.toBeNull();

      const catalogBtn = queryButton(drawer, /Golden Catalog/i);
      expect(catalogBtn).not.toBeNull();
      clickElement(catalogBtn);
      const singularityBtn = queryButton(drawer, /Singularity/i);
      expect(singularityBtn).not.toBeNull();
      clickElement(singularityBtn);
      const cardBtn = queryButton(drawer, /Seed #\d+/i);
      expect(cardBtn).not.toBeNull();
      clickElement(cardBtn);
      await flushTimers(100);

      pressKey('Escape', { key: 'Escape' });
      expect(queryByText(mounted.container, /Singularity Tier/i)).not.toBeNull();

      // Toggle Audio & Fullscreen in Telemetry Bar
      const bar = mounted.container.querySelector('.slingshot-telemetry-bar');
      expect(bar).not.toBeNull();
      const muteBtn = queryButton(bar, /Mute Audio/i);
      expect(muteBtn).not.toBeNull();
      clickElement(muteBtn);
      const fsBtn = queryButton(bar, /Enter Fullscreen/i);
      expect(fsBtn).not.toBeNull();
      clickElement(fsBtn);
      expect(queryButton(bar, /Unmute Audio/i)).not.toBeNull();
      expect(queryButton(bar, /Exit Fullscreen/i)).not.toBeNull();

      // Switch to 2P Duel and check 1P-only options hidden/disabled in drawer
      const puzzleBtn = queryButton(bar, /1P Puzzle/i);
      expect(puzzleBtn).not.toBeNull();
      clickElement(puzzleBtn);
      expect(queryByText(mounted.container, /PLAYER 1'S TURN/i)).not.toBeNull();
      const drawerDuel = openConfigDrawer(mounted.container);
      expect(drawerDuel).not.toBeNull();
      switchDrawerTabIfPresent(drawerDuel, /Customize/i);
      const scoredInDuel = queryButton(drawerDuel, /Target Scored/i);
      if (scoredInDuel) expect(isElementHiddenInDom(scoredInDuel) || scoredInDuel.disabled).toBe(true);
      pressKey('Escape', { key: 'Escape' });

      // Switch back to 1P Puzzle cleanly
      const duelBtn = queryButton(bar, /2P Duel/i);
      expect(duelBtn).not.toBeNull();
      clickElement(duelBtn);
      expect(queryButton(bar, /1P Puzzle/i)).not.toBeNull();
      expect(queryByText(mounted.container, /PLAYER 1'S TURN|PLAYER 2'S TURN/i)).toBeNull();
      expect(queryByText(getSvg(mounted.container), '🎯', 'text')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });
});
