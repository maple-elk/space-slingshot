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
  queryButton,
  queryByText,
  getSvg,
  getAudioEvents,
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
import { generateRandomLevel, updateProjectilePhysics, DEFAULT_G } from '../../src/utils/physics.js';

describe('Tier 3: Cross-Feature Pairwise Combinations', () => {
  it('T3-01 (F1 + F5): selecting Golden Catalog -> Singularity in Customize loads preset & updates HUD + URL', async () => {
    vi.useFakeTimers();
    const mounted = mountApp();
    try {
      const drawer = openConfigDrawer(mounted.container);
      expect(drawer).not.toBeNull();
      const customizeTab = switchDrawerTabIfPresent(drawer, /Customize/i);
      expect(customizeTab).not.toBeNull();

      const catalogBtn = queryButton(drawer, /Golden Catalog/i);
      expect(catalogBtn).not.toBeNull();
      clickElement(catalogBtn);

      const singularityBtn = queryButton(drawer, /Singularity/i);
      expect(singularityBtn).not.toBeNull();
      clickElement(singularityBtn);

      const presetBtn = queryButton(drawer, /Seed #\d+/i);
      expect(presetBtn).not.toBeNull();
      const seedNum = (presetBtn.textContent || '').match(/Seed #(\d+)/)[1];
      clickElement(presetBtn);
      await flushTimers(100);

      expect(getUrlSearchParams().get('mode')).toBe('preset');
      expect(getUrlSearchParams().get('seed')).toBe(seedNum);
      expect(queryByText(mounted.container, /Singularity Tier/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('T3-02 (F2 + F4): 1P vs AI with Wormholes + Boosters runs deterministic counter-fire with zero booster mutation', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, {
      generationMode: 'random',
      seed: 4242,
      enableEnemyShip: true,
      enableWormholes: true,
      enableBoosters: true,
    });
    expect(lvl).not.toBeNull();
    expect(lvl.boosters.length).toBeGreaterThan(0);

    // Verify physics booster non-mutation alongside wormholes
    const boostedIds = new Set();
    updateProjectilePhysics(
      { x: lvl.boosters[0].x, y: lvl.boosters[0].y },
      { x: 6, y: 0 },
      lvl,
      0.016,
      DEFAULT_G,
      1.0,
      0,
      boostedIds
    );
    expect('boostedThisShot' in lvl.boosters[0]).toBe(false);

    const mounted = mountApp({ url: '/?mode=random&seed=4242&enemy=1&worm=1&booster=1' });
    try {
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');

      const enemyAiming = advanceUntil(
        () => Boolean(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')),
        500,
        16
      );
      expect(enemyAiming).toBe(true);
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

  it('T3-03 (F3 + F5): switching to 2P Duel while drawer is open disables/hides 1P pathways & Enemy Interceptor', () => {
    const mounted = mountApp({ url: '/?menu=open' });
    try {
      const duelBtn = queryButton(mounted.container, /1P Puzzle/i);
      expect(duelBtn).not.toBeNull();
      clickElement(duelBtn);

      const dialog = mounted.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      switchDrawerTabIfPresent(dialog, /Customize/i);

      const targetScored = queryButton(dialog, /Target Scored/i);
      const goldenCatalog = queryButton(dialog, /Golden Catalog/i);
      const enemyToggle = findCheckboxByLabel(dialog, /Hostile Enemy Interceptor/i);
      if (targetScored) expect(isElementHiddenInDom(targetScored) || targetScored.disabled).toBe(true);
      if (goldenCatalog) expect(isElementHiddenInDom(goldenCatalog) || goldenCatalog.disabled).toBe(true);
      if (enemyToggle) expect(isElementHiddenInDom(enemyToggle) || enemyToggle.disabled).toBe(true);

      // Black Holes remains available in Duel
      const bhToggle = findCheckboxByLabel(dialog, /Black Hole/i);
      expect(bhToggle).not.toBeNull();
      expect(bhToggle.disabled).toBe(false);
    } finally {
      mounted.unmount();
    }
  });

  it('T3-04 (F3 + F6): 2P Duel turn cycle via SlingshotLaunchControls sliders preserves independent P1/P2 aims', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      // P1 sets 180°, power 58
      const p1Angle = findSliderByLabel(launchBar, /Angle/i);
      const p1Power = findSliderByLabel(launchBar, /Power/i);
      const p1Launch = queryButton(launchBar, /Launch/i);
      expect(p1Angle).not.toBeNull();
      expect(p1Power).not.toBeNull();
      expect(p1Launch).not.toBeNull();
      setRangeValue(p1Angle, 180);
      setRangeValue(p1Power, 58);
      clickElement(p1Launch);

      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2'S TURN/i)), 450, 16)).toBe(true);

      // P2 starts at mirrored 205°, sets 10° power 52 and misses right OOB
      expect(queryByText(launchBar, /205°/)).not.toBeNull();
      const p2Angle = findSliderByLabel(launchBar, /Angle/i);
      const p2Power = findSliderByLabel(launchBar, /Power/i);
      const p2Launch = queryButton(launchBar, /Launch/i);
      expect(p2Angle).not.toBeNull();
      expect(p2Power).not.toBeNull();
      expect(p2Launch).not.toBeNull();
      setRangeValue(p2Angle, 10);
      setRangeValue(p2Power, 52);
      clickElement(p2Launch);

      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 1'S TURN/i)), 450, 16)).toBe(true);

      // P1 aim (180°, 58) is restored
      expect(queryByText(launchBar, /180°/)).not.toBeNull();
      expect(queryByText(launchBar, /\b58\b/)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('T3-05 (F3 + F8): 2P Duel with BH + gradients + F_net moves preview & F_net to P2 on turn handoff', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=duel&seed=202&bh=1&gradients=1&net=1' });
    try {
      const svg = getSvg(mounted.container);
      const p2Pos = getShipSvgPos(svg, true);
      expect(p2Pos).not.toBeNull();

      // BH gradient ring present
      expect(svg.querySelectorAll('circle[fill^="url(#"]').length).toBeGreaterThan(0);

      // P1 misses left OOB
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2'S TURN/i)), 450, 16)).toBe(true);

      const netLine = svg.querySelector('.net-force-vector line');
      expect(netLine).not.toBeNull();
      expect(Number(netLine.getAttribute('x1'))).toBeCloseTo(p2Pos.x, 1);
      expect(Number(netLine.getAttribute('y1'))).toBeCloseTo(p2Pos.y, 1);
    } finally {
      mounted.unmount();
    }
  });

  it('T3-06 (F4 + F6): Stop button cancels flight mid-air, records partial trail, and avoids URL history churn', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    const replaceSpy = vi.spyOn(window.history, 'replaceState');
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      replaceSpy.mockClear();
      const launchBtn = queryButton(launchBar, /Launch/i);
      expect(launchBtn).not.toBeNull();
      clickElement(launchBtn);
      advanceFrames(15);
      expect(replaceSpy.mock.calls.length).toBeLessThanOrEqual(2);

      const stopBtn = queryButton(launchBar, /Stop/i);
      expect(stopBtn).not.toBeNull();
      clickElement(stopBtn);

      expect(queryByText(mounted.container, /Shots:\s*1/i)).not.toBeNull();
      const trailsBtn = queryButton(launchBar, /Past Trails|Show All/i);
      expect(trailsBtn).not.toBeNull();
      expect(trailsBtn.disabled).toBe(false);
    } finally {
      replaceSpy.mockRestore();
      mounted.unmount();
    }
  });

  it('T3-07 (F5 + F7): mobile drawer Target Scored -> Hard shows LevelGenerationModal and closes cleanly', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ viewport: { width: 375, height: 667 } });
    try {
      setViewport(375, 667);
      const drawer = openConfigDrawer(mounted.container);
      expect(drawer).not.toBeNull();
      expect(switchDrawerTabIfPresent(drawer, /Customize/i)).not.toBeNull();

      const scoredBtn = queryButton(drawer, /Target Scored/i);
      expect(scoredBtn).not.toBeNull();
      clickElement(scoredBtn);

      const hardBtn = queryButton(drawer, /Hard/i);
      expect(hardBtn).not.toBeNull();
      clickElement(hardBtn);

      const mineBtn = queryButton(drawer, /Mine & Score/i);
      expect(mineBtn).not.toBeNull();
      clickElement(mineBtn);

      const genModal = mounted.container.querySelector('.level-generation-modal');
      expect(genModal).not.toBeNull();

      await flushTimers(100);
      expect(mounted.container.querySelector('.level-generation-modal')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('T3-08 (F1 + F7 + F8): 1P win plays victory fanfare, Dismiss keeps winning trail, New Map generates fresh seed', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      getAudioEvents().oscillators.length = 0;
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16)).toBe(true);
      const winFreqs = getAudioEvents().oscillators.flatMap((o) => o.frequencyEvents.map((e) => e.value));
      expect(winFreqs).toContain(1046.5);

      const dismissBtn = queryButton(mounted.container, /Dismiss|Close|Inspect|✕|×/i);
      expect(dismissBtn).not.toBeNull();
      clickElement(dismissBtn);
      expect(queryByText(mounted.container, /Target Reached!/i)).toBeNull();
      expect(getSvg(mounted.container).querySelectorAll('polyline[stroke-dasharray="4 4"]').length).toBe(1);

      // Next Map / Retry via launch bar or modal
      const newBtn = queryButton(mounted.container, /New Orbit|New Map|New System/i);
      expect(newBtn).not.toBeNull();
      clickElement(newBtn);
      await flushTimers(100);
      expect(getUrlSearchParams().get('seed')).not.toBe('4242');
    } finally {
      mounted.unmount();
    }
  });

  it('T3-09 (F2 + F6 + F8): Stop during enemy counter-shot restores player aiming preview and launch controls', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242&enemy=1&vectors=1' });
    try {
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');

      expect(
        advanceUntil(() => Boolean(getSvg(mounted.container)?.querySelector('path[stroke="#ef4444"]')), 500, 16)
      ).toBe(true);

      await flushTimers(900);
      advanceFrames(3);

      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();
      const stopBtn = queryButton(launchBar, /Stop/i);
      expect(stopBtn).not.toBeNull();
      clickElement(stopBtn);

      expect(findAimHandle(getSvg(mounted.container))).not.toBeNull();
      expect(queryButton(launchBar, /Launch/i)?.disabled).toBe(false);
    } finally {
      mounted.unmount();
    }
  });

  it('T3-10 (F3 + F4 + F7): deep-linked duel (?mode=duel&bh=1&g=600&scale=1.2) victory + [Space] rematch preserves config & score', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, {
      generationMode: 'duel',
      seed: 101,
      enableBlackHoles: true,
      gravityG: 600,
      boardScale: 1.2,
    });
    const sol = findIntegerSolution(lvl, { gravityG: 600, shooter: 'player1', maxFrames: 750 });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=duel&seed=101&bh=1&g=600&scale=1.2' });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 1 WINS THE ROUND!/i)), 750, 16)).toBe(true);
      expect(queryByText(mounted.container, /P1 Wins:\s*1/i)).not.toBeNull();

      pressKey('Space');
      await flushTimers(100);

      expect(getUrlSearchParams().get('g')).toBe('600');
      expect(getUrlSearchParams().get('scale')).toBe('1.2');
      expect(getUrlSearchParams().get('bh')).toBe('1');
      expect(queryByText(mounted.container, /P1 Wins:\s*1/i)).not.toBeNull();
      expect(queryByText(mounted.container, /PLAYER 1'S TURN/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });
});
