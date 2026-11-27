import { describe, it, expect, vi } from 'vitest';
import {
  mountApp,
  setViewport,
  clickElement,
  pressKey,
  advanceFrames,
  advanceUntil,
  flushTimers,
  queryButton,
  queryByText,
  getSvg,
  getUrlSearchParams,
  aimViaSvgHandle,
  findAimHandle,
  findIntegerSolution,
  getMatchingCssDeclarations,
} from '../helpers/appHarness.jsx';
import { generateRandomLevel } from '../../src/utils/physics.js';

function findPlanetHitShot(level) {
  if (!level || !level.planets || level.planets.length === 0) return null;
  const p = level.planets[0];
  const angleDeg = Math.round(((Math.atan2(p.y - level.ship.y, p.x - level.ship.x) * 180) / Math.PI + 360) % 360);
  return { angleDeg, power: 55 };
}

describe('F7: Responsive Viewport & Modals', () => {
  // Tier 1 (Happy Path)
  it('F7-T1-01: desktop (1280x800) and mobile (375x667) viewports use flex-responsive SVG stage without fixed 540px height', () => {
    const svgCssDesktop = getMatchingCssDeclarations('.svg-viewport.space-viewport', 1280);
    expect(svgCssDesktop.height).not.toBe('540px');
    const stageCssDesktop = getMatchingCssDeclarations('.space-stage-container', 1280);
    expect(stageCssDesktop.display).toBe('flex');

    const mounted = mountApp({ viewport: { width: 1280, height: 800 } });
    try {
      const stage = mounted.container.querySelector('.space-stage-container');
      const svg = getSvg(mounted.container);
      expect(stage).not.toBeNull();
      expect(svg).not.toBeNull();
      expect(getComputedStyle(stage).display).toBe('flex');
      expect(svg.getAttribute('viewBox')).not.toContain('NaN');

      setViewport(375, 667);
      const svgCssMobile = getMatchingCssDeclarations('.svg-viewport.space-viewport', 375);
      expect(svgCssMobile.height).not.toBe('540px');
      expect(svg.getAttribute('viewBox')).not.toContain('NaN');
    } finally {
      mounted.unmount();
    }
  });

  it('F7-T1-02: triggering level generation displays LevelGenerationModal while generating and hides upon completion', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const newMapBtn = queryButton(mounted.container, /New Orbit|New Map|New System/i);
      expect(newMapBtn).not.toBeNull();
      clickElement(newMapBtn);

      // Should open immediately before 50ms generation timeout resolves
      const modal = mounted.container.querySelector('.level-generation-modal');
      expect(modal).not.toBeNull();
      expect(queryByText(modal, /Synthesis|Generation|Assembly|Optimization/i)).not.toBeNull();

      await flushTimers(100);
      expect(mounted.container.querySelector('.level-generation-modal')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F7-T1-03: round completion opens EndSummaryModal displaying outcome title, Shots, Score, and Planets count', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      const won = advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16);
      expect(won).toBe(true);

      const summaryTitle = queryByText(mounted.container, /Target Reached!/i);
      expect(summaryTitle).not.toBeNull();
      expect(queryByText(mounted.container, /Shots:/i)).not.toBeNull();
      expect(queryByText(mounted.container, /Score:/i)).not.toBeNull();
      expect(queryByText(mounted.container, /Planets:/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F7-T1-04: clicking EndSummaryModal Dismiss/Close button hides modal while preserving stage trails', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      const won = advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16);
      expect(won).toBe(true);

      const summaryTitle = queryByText(mounted.container, /Target Reached!/i);
      expect(summaryTitle).not.toBeNull();
      let summaryModal = summaryTitle.parentElement;
      while (summaryModal && summaryModal !== mounted.container && !queryButton(summaryModal, /Next Level|Next Round/i)) {
        summaryModal = summaryModal.parentElement;
      }
      expect(summaryModal).not.toBeNull();
      expect(summaryModal).not.toBe(mounted.container);

      const dismissBtn = queryButton(summaryModal, /Dismiss|Close|Inspect|✕|×/i);
      expect(dismissBtn).not.toBeNull();
      clickElement(dismissBtn);

      expect(queryByText(mounted.container, /Target Reached!/i)).toBeNull();
      // Winning trajectory remains visible as a past trail in SVG
      const trails = getSvg(mounted.container).querySelectorAll('polyline[stroke-dasharray="4 4"]');
      expect(trails.length).toBeGreaterThan(0);
    } finally {
      mounted.unmount();
    }
  });

  it('F7-T1-05: EndSummaryModal provides distinct Retry (same seed) vs Next Level (new seed) actions in 1P Puzzle', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      const won = advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16);
      expect(won).toBe(true);

      const retryBtn = queryButton(mounted.container, /Retry/i);
      const nextBtn = queryButton(mounted.container, /Next Level/i);
      expect(retryBtn).not.toBeNull();
      expect(nextBtn).not.toBeNull();
      expect(retryBtn).not.toBe(nextBtn);

      // Retry replays exact same seed 4242
      clickElement(retryBtn);
      await flushTimers(100);
      expect(queryByText(mounted.container, /Target Reached!/i)).toBeNull();
      expect(getUrlSearchParams().get('seed')).toBe('4242');

      // Win again and click Next Level -> generates a NEW seed
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16)).toBe(true);

      const nextBtn2 = queryButton(mounted.container, /Next Level/i);
      expect(nextBtn2).not.toBeNull();
      clickElement(nextBtn2);
      await flushTimers(100);
      expect(getUrlSearchParams().get('seed')).not.toBe('4242');
    } finally {
      mounted.unmount();
    }
  });

  // Tier 2 (Boundaries, Edge Cases & Error Handling)
  it('F7-T2-01: in 2P Duel mode, pressing Space while EndSummaryModal is open triggers REMATCH_DUEL preserving scores', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'duel', seed: 101 });
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player1', maxFrames: 750 });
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
      expect(queryButton(mounted.container, /2P Duel/i)).not.toBeNull();
      expect(queryByText(mounted.container, /P1 Wins:\s*1/i)).not.toBeNull();
      expect(queryByText(mounted.container, /PLAYER 1'S TURN/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F7-T2-02: in 1P Puzzle mode, pressing Space while EndSummaryModal is open advances to Next Level', async () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      const won = advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16);
      expect(won).toBe(true);

      pressKey('Space');
      await flushTimers(100);

      expect(queryByText(mounted.container, /Target Reached!/i)).toBeNull();
      expect(queryButton(mounted.container, /1P Puzzle/i)).not.toBeNull();
      expect(getUrlSearchParams().get('seed')).not.toBe('4242');
    } finally {
      mounted.unmount();
    }
  });

  it('F7-T2-03: EndSummaryModal renders cleanly on mobile viewport (375x667) with accessible buttons & responsive CSS', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242', viewport: { width: 375, height: 667 } });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      const won = advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16);
      expect(won).toBe(true);

      const summaryTitle = queryByText(mounted.container, /Target Reached!/i);
      expect(summaryTitle).not.toBeNull();
      let summaryModal = summaryTitle.parentElement;
      while (summaryModal && summaryModal !== mounted.container && !queryButton(summaryModal, /Next Level|Next Round/i)) {
        summaryModal = summaryModal.parentElement;
      }
      expect(summaryModal).not.toBeNull();
      expect(summaryModal).not.toBe(mounted.container);

      expect(queryButton(summaryModal, /Next Level/i)).not.toBeNull();
      expect(queryButton(summaryModal, /Retry/i)).not.toBeNull();
      expect(queryButton(summaryModal, /Dismiss|Close|Inspect|✕|×/i)).not.toBeNull();

      // Verify responsive CSS rules on EndSummaryModal at mobile (375px) vs desktop (1280px)
      const banner375 = getMatchingCssDeclarations('.slingshot-end-summary-banner', 375);
      const banner1280 = getMatchingCssDeclarations('.slingshot-end-summary-banner', 1280);
      const modalClasses = Array.from(summaryModal.classList || []);
      const matchingClassMobile = modalClasses.some((cls) => {
        const mob = getMatchingCssDeclarations(`.${cls}`, 375);
        const desk = getMatchingCssDeclarations(`.${cls}`, 1280);
        return (
          mob['flex-wrap'] === 'wrap' ||
          mob['flex-direction'] === 'column' ||
          mob.padding !== desk.padding ||
          mob.gap !== desk.gap
        );
      });
      const hasBannerMobileRule =
        banner375['flex-wrap'] === 'wrap' ||
        banner375['flex-direction'] === 'column' ||
        banner375.padding !== banner1280.padding ||
        banner375.gap !== banner1280.gap;
      const hasInlineMobileWrap =
        summaryModal.style.flexWrap === 'wrap' || summaryModal.style.flexDirection === 'column';

      expect(matchingClassMobile || hasBannerMobileRule || hasInlineMobileWrap).toBe(true);
    } finally {
      mounted.unmount();
    }
  });

  it('F7-T2-04: LevelGenerationModal renders fallback auto synthesis message when tier is auto', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&tier=auto&seed=4242' });
    try {
      const newMapBtn = queryButton(mounted.container, /New Orbit|New Map|New System/i);
      expect(newMapBtn).not.toBeNull();
      clickElement(newMapBtn);

      const modal = mounted.container.querySelector('.level-generation-modal');
      expect(modal).not.toBeNull();
      expect(queryByText(modal, /Random Procedural Synthesis/i)).not.toBeNull();

      await flushTimers(100);
    } finally {
      mounted.unmount();
    }
  });

  it('F7-T2-05: dismissing EndSummaryModal keeps roundCompleted intact and blocks launching on finished map', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const hitPlanet = findPlanetHitShot(lvl);
    expect(hitPlanet).not.toBeNull();

    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      pressKey('Space');

      const won = advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16);
      expect(won).toBe(true);

      const dismissBtn = queryButton(mounted.container, /Dismiss|Close|Inspect|✕|×/i);
      expect(dismissBtn).not.toBeNull();
      clickElement(dismissBtn);

      // Aim handle must stay disabled/hidden because roundCompleted is true
      expect(findAimHandle(getSvg(mounted.container))).toBeNull();
      const launchBtn = queryButton(mounted.container, /Launch/i);
      if (launchBtn) expect(launchBtn.disabled).toBe(true);
      advanceFrames(5);
      expect(getSvg(mounted.container).querySelector('circle[r="7"]')).toBeNull();
    } finally {
      mounted.unmount();
    }
  });
});
