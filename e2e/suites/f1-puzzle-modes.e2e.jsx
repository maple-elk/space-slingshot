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
  openConfigDrawer,
  switchDrawerTabIfPresent,
  pressKey,
} from '../helpers/appHarness.jsx';
import { generateRandomLevel } from '../../src/utils/physics.js';

describe('F1: 1P Puzzle Mode & Map Pathways', () => {
  // Tier 1 (Happy Path)
  it('F1-T1-01: defaults to 1P Puzzle mode with Target Station and P1 ship rendered in SVG', () => {
    const mounted = mountApp();
    try {
      const modeBtn = queryButton(mounted.container, /1P Puzzle/i);
      expect(modeBtn).not.toBeNull();

      const svg = getSvg(mounted.container);
      expect(svg).not.toBeNull();

      // Target Station renders target emoji/circle in 1P Puzzle
      const targetText = queryByText(svg, '🎯', 'text');
      expect(targetText).not.toBeNull();

      // Player ship polygon renders
      const p1Poly = svg.querySelector('polygon[fill="#3b82f6"]');
      expect(p1Poly).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F1-T1-02: deep-link ?mode=random&seed=4242 hydrates deterministic 1P Puzzle coordinates across mounts', () => {
    const m1 = mountApp({ url: '/?mode=random&seed=4242' });
    let snapshot1;
    try {
      const svg1 = getSvg(m1.container);
      expect(svg1).not.toBeNull();
      const shipG1 = svg1.querySelector('polygon[fill="#3b82f6"]')?.closest('g');
      const targetG1 = queryByText(svg1, '🎯', 'text')?.closest('g');
      const planets1 = Array.from(svg1.querySelectorAll('text'))
        .filter((t) => /M = \d+/.test(t.textContent || ''))
        .map((t) => `${t.getAttribute('x')},${t.getAttribute('y')},${t.textContent}`);

      snapshot1 = {
        shipTransform: shipG1?.getAttribute('transform'),
        targetTransform: targetG1?.getAttribute('transform'),
        planets: planets1,
      };
      expect(snapshot1.shipTransform).toBeTruthy();
      expect(snapshot1.targetTransform).toBeTruthy();
      expect(snapshot1.planets.length).toBeGreaterThan(0);
    } finally {
      m1.unmount();
    }

    const m2 = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const svg2 = getSvg(m2.container);
      expect(svg2).not.toBeNull();
      const shipG2 = svg2.querySelector('polygon[fill="#3b82f6"]')?.closest('g');
      const targetG2 = queryByText(svg2, '🎯', 'text')?.closest('g');
      const planets2 = Array.from(svg2.querySelectorAll('text'))
        .filter((t) => /M = \d+/.test(t.textContent || ''))
        .map((t) => `${t.getAttribute('x')},${t.getAttribute('y')},${t.textContent}`);

      expect(shipG2?.getAttribute('transform')).toBe(snapshot1.shipTransform);
      expect(targetG2?.getAttribute('transform')).toBe(snapshot1.targetTransform);
      expect(planets2).toEqual(snapshot1.planets);
    } finally {
      m2.unmount();
    }
  });

  it('F1-T1-03: selecting Target Scored (runtime_scored) pathway generates a solvable level with mined seed indicator', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const drawer = openConfigDrawer(mounted.container);
      expect(drawer).not.toBeNull();
      switchDrawerTabIfPresent(drawer, /Customize/i);

      const scoredBtn = queryButton(drawer, /Target Scored/i);
      expect(scoredBtn).not.toBeNull();
      clickElement(scoredBtn);

      const easyTierBtn = queryButton(drawer, /Easy/i);
      expect(easyTierBtn).not.toBeNull();
      clickElement(easyTierBtn);

      const generateBtn = queryButton(drawer, /Mine & Score/i);
      expect(generateBtn).not.toBeNull();
      clickElement(generateBtn);

      await flushTimers(100);

      expect(getUrlSearchParams().get('mode')).toBe('runtime_scored');
      const minedBadge = queryByText(mounted.container, /Mined Seed #|runtime_scored/i);
      expect(minedBadge).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F1-T1-04: selecting Golden Catalog pathway shows tier tabs and loads clicked preset seed', async () => {
    vi.useFakeTimers();
    const mounted = mountApp();
    try {
      const drawer = openConfigDrawer(mounted.container);
      expect(drawer).not.toBeNull();
      switchDrawerTabIfPresent(drawer, /Customize/i);

      const catalogBtn = queryButton(drawer, /Golden Catalog/i);
      expect(catalogBtn).not.toBeNull();
      clickElement(catalogBtn);

      const standardTab = queryButton(drawer, /Standard/i);
      const hardTab = queryButton(drawer, /Hard/i);
      const nightmareTab = queryButton(drawer, /Nightmare/i);
      const singularityTab = queryButton(drawer, /Singularity/i);
      expect(standardTab).not.toBeNull();
      expect(hardTab).not.toBeNull();
      expect(nightmareTab).not.toBeNull();
      expect(singularityTab).not.toBeNull();

      clickElement(singularityTab);
      const seedNodes = Array.from(drawer.querySelectorAll('button, div')).filter((el) =>
        /^Seed #\d+/.test((el.textContent || '').trim())
      );
      const seedCard = seedNodes.find((el) => el.tagName === 'BUTTON') || seedNodes[seedNodes.length - 1] || null;
      expect(seedCard).not.toBeNull();
      const seedMatch = (seedCard.textContent || '').match(/Seed #(\d+)/);
      expect(seedMatch).not.toBeNull();
      const chosenSeed = seedMatch[1];

      clickElement(seedCard.closest('button') || seedCard);
      await flushTimers(100);

      expect(getUrlSearchParams().get('seed')).toBe(chosenSeed);
      expect(getUrlSearchParams().get('mode')).toBe('preset');
    } finally {
      mounted.unmount();
    }
  });

  it('F1-T1-05: generating a New System updates seed in URL/HUD and preserves 1P Puzzle mode', async () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      expect(getUrlSearchParams().get('seed')).toBe('4242');

      let newMapBtn = queryButton(mounted.container, /New Orbit|New Map|New System/i);
      if (!newMapBtn) {
        const drawer = openConfigDrawer(mounted.container);
        expect(drawer).not.toBeNull();
        newMapBtn = queryButton(drawer, /New System|New Map|New Orbit/i);
      }
      expect(newMapBtn).not.toBeNull();
      clickElement(newMapBtn);
      await flushTimers(100);

      expect(queryButton(mounted.container, /1P Puzzle/i)).not.toBeNull();
      const newSeed = getUrlSearchParams().get('seed');
      expect(newSeed).toBeTruthy();
      expect(newSeed).not.toBe('4242');
    } finally {
      mounted.unmount();
    }
  });

  it('F1-T1-06: launching a winning trajectory hits Target Station, increments Score by +100, and displays Target Reached!', () => {
    vi.useFakeTimers();
    const level = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    expect(level).not.toBeNull();
    const sol = findIntegerSolution(level, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();

    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const aimed = aimViaSvgHandle(mounted.container, sol.angleDeg, sol.power, false);
      expect(aimed).toBe(true);

      // Launch via [Space] or Launch button
      const launchBtn = queryButton(mounted.container, /Launch/i);
      if (launchBtn) {
        clickElement(launchBtn);
      } else {
        pressKey('Space');
      }

      const completed = advanceUntil(() => Boolean(queryByText(mounted.container, /Target Reached!/i)), 650, 16);
      expect(completed).toBe(true);

      const scoreBadge = queryByText(mounted.container, /Score:\s*100/i);
      expect(scoreBadge).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  // Tier 2 (Boundaries, Edge Cases & Error Handling)
  it('F1-T2-01: invalid/corrupted deep-link parameters clamp and fallback safely without NaN', () => {
    const mounted = mountApp({ url: '/?mode=unknown&tier=bogus&seed=-42&planets=99' });
    try {
      const svg = getSvg(mounted.container);
      expect(svg).not.toBeNull();
      expect(svg.getAttribute('viewBox')).not.toContain('NaN');
      expect(mounted.container.textContent).not.toContain('NaN');

      // Planet count clamped to max 5
      const planetLabels = Array.from(svg.querySelectorAll('text')).filter((t) => /M = \d+/.test(t.textContent || ''));
      expect(planetLabels.length).toBeGreaterThanOrEqual(1);
      expect(planetLabels.length).toBeLessThanOrEqual(5);

      // Seed sanitized to positive 42
      expect(getUrlSearchParams().get('seed')).toBe('42');
    } finally {
      mounted.unmount();
    }
  });

  it('F1-T2-02: Golden Catalog tier aliases (easy, singularity, level5) normalize and load presets with planets', () => {
    for (const alias of ['easy', 'singularity', 'level5']) {
      const mounted = mountApp({ url: `/?mode=preset&tier=${alias}&seed=1` });
      try {
        const svg = getSvg(mounted.container);
        expect(svg).not.toBeNull();
        const planetLabels = Array.from(svg.querySelectorAll('text')).filter((t) => /M = \d+/.test(t.textContent || ''));
        expect(planetLabels.length).toBeGreaterThan(0);
      } finally {
        mounted.unmount();
      }
    }
  });

  it('F1-T2-03: planetCount=1 vs planetCount=5 strictly renders 1 vs 5 planets in SVG stage', () => {
    const m1 = mountApp({ url: '/?mode=random&seed=101&planets=1' });
    try {
      const svg1 = getSvg(m1.container);
      const count1 = Array.from(svg1.querySelectorAll('text')).filter((t) => /M = \d+/.test(t.textContent || '')).length;
      expect(count1).toBe(1);
    } finally {
      m1.unmount();
    }

    const m5 = mountApp({ url: '/?mode=random&seed=101&planets=5' });
    try {
      const svg5 = getSvg(m5.container);
      const count5 = Array.from(svg5.querySelectorAll('text')).filter((t) => /M = \d+/.test(t.textContent || '')).length;
      expect(count5).toBe(5);
    } finally {
      m5.unmount();
    }
  });

  it('F1-T2-04: hash fragments in deep-link URL (?seed=12345#section) are stripped cleanly', () => {
    const mounted = mountApp({ url: '/?seed=12345#section' });
    try {
      expect(getUrlSearchParams().get('seed')).toBe('12345');
      expect(mounted.container.textContent).not.toContain('NaN');
      const seedText = queryByText(mounted.container, /#12345/);
      expect(seedText).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F1-T2-05: gravityG boundaries (100 min and 2000 max) clamp properly and complete shots without NaN', () => {
    for (const g of [50, 100, 2000, 5000]) {
      vi.useFakeTimers();
      const mounted = mountApp({ url: `/?mode=random&seed=4242&g=${g}` });
      try {
        const expectedG = Math.max(100, Math.min(2000, g));
        expect(getUrlSearchParams().get('g')).toBe(String(expectedG));

        aimViaSvgHandle(mounted.container, 355, 55, false);
        pressKey('Space');
        advanceUntil(() => !getSvg(mounted.container)?.querySelector('circle[r="7"]'), 400, 17);

        expect(mounted.container.textContent).not.toContain('NaN');
      } finally {
        mounted.unmount();
        vi.useRealTimers();
      }
    }
  });

  it('F1-T2-06: boardScale boundaries (0.6 compact vs 1.8 expansive) scale SVG viewBox cleanly', () => {
    const mCompact = mountApp({ url: '/?mode=random&seed=4242&scale=0.6' });
    let wCompact;
    try {
      const vb = (getSvg(mCompact.container)?.getAttribute('viewBox') || '').split(/\s+/).map(Number);
      expect(vb.length).toBe(4);
      wCompact = vb[2];
      expect(Number.isFinite(wCompact)).toBe(true);
    } finally {
      mCompact.unmount();
    }

    const mExpansive = mountApp({ url: '/?mode=random&seed=4242&scale=1.8' });
    try {
      const vb = (getSvg(mExpansive.container)?.getAttribute('viewBox') || '').split(/\s+/).map(Number);
      expect(vb.length).toBe(4);
      const wExpansive = vb[2];
      expect(Number.isFinite(wExpansive)).toBe(true);
      expect(wExpansive).toBeGreaterThan(wCompact);
    } finally {
      mExpansive.unmount();
    }
  });
});
