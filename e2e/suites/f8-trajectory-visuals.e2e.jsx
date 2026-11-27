import { describe, it, expect, vi } from 'vitest';
import {
  mountApp,
  clickElement,
  setRangeValue,
  pressKey,
  advanceFrames,
  advanceUntil,
  queryButton,
  queryByText,
  getSvg,
  getAudioEvents,
  aimViaSvgHandle,
  findAimHandle,
  getShipSvgPos,
  findIntegerSolution,
  switchDrawerTabIfPresent,
  findCheckboxByLabel,
  findSliderByLabel,
} from '../helpers/appHarness.jsx';
import { generateRandomLevel } from '../../src/utils/physics.js';
import { simulateTrajectory } from '../../src/game/ai/trajectorySimulator.js';

function parsePointsFromElement(el) {
  if (!el) return [];
  const tag = el.tagName.toLowerCase();
  if (tag === 'polyline') {
    return (el.getAttribute('points') || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((pair) => {
        const [x, y] = pair.split(',').map(Number);
        return { x, y };
      });
  }
  if (tag === 'path') {
    const d = el.getAttribute('d') || '';
    const nums = d.match(/-?\d+(\.\d+)?/g)?.map(Number) || [];
    const pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      pts.push({ x: nums[i], y: nums[i + 1] });
    }
    return pts;
  }
  return [];
}

function findTrajectoryPreview(svg, shipPos) {
  if (!svg || !shipPos) return null;
  const aimLine = svg.querySelector('line[stroke-dasharray="6 4"]');
  if (!aimLine) return null;
  const aimDx = Number(aimLine.getAttribute('x2')) - Number(aimLine.getAttribute('x1'));
  const aimDy = Number(aimLine.getAttribute('y2')) - Number(aimLine.getAttribute('y1'));

  const candidates = Array.from(svg.querySelectorAll('polyline, path'));
  for (const el of candidates) {
    // Exclude enemy threat arc sector (filled), solid active flight trail, and legacy past trails
    const fill = el.getAttribute('fill');
    if (fill && fill !== 'none') continue;
    if (!el.getAttribute('stroke-dasharray')) continue;
    if (el.getAttribute('stroke-dasharray') === '4 4' && el.getAttribute('opacity') === '0.55') continue;

    const pts = parsePointsFromElement(el);
    if (pts.length >= 5 && pts.length <= 45) {
      const distFromShip = Math.hypot(pts[0].x - shipPos.x, pts[0].y - shipPos.y);
      if (distFromShip <= 20) {
        if (pts.length >= 2) {
          const segDx = pts[1].x - pts[0].x;
          const segDy = pts[1].y - pts[0].y;
          if (segDx * aimDx + segDy * aimDy <= 0) continue;
        }
        return { el, pts };
      }
    }
  }
  return null;
}

function getNormalizedRotateDeg(el) {
  const transform = el?.getAttribute('transform') || '';
  const match = transform.match(/rotate\(\s*([-\d.]+)\s*\)/);
  if (!match) return null;
  const deg = Number(match[1]);
  return ((deg % 360) + 360) % 360;
}

describe('F8: Short-Range Trajectory Preview & Visuals', () => {
  // Tier 1 (Happy Path)
  it('F8-T1-01: while aiming, SpaceCanvas renders a short dotted gravity-curved preview path from active ship', () => {
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const svg = getSvg(mounted.container);
      const shipPos = getShipSvgPos(svg, false);
      expect(svg).not.toBeNull();
      expect(shipPos).not.toBeNull();

      const preview = findTrajectoryPreview(svg, shipPos);
      expect(preview).not.toBeNull();
      expect(preview.pts.length).toBeGreaterThanOrEqual(10);
      expect(preview.pts.length).toBeLessThanOrEqual(35);
      expect(preview.el.getAttribute('stroke-dasharray')).toBeTruthy();
    } finally {
      mounted.unmount();
    }
  });

  it('F8-T1-02: trajectory preview hides during active flight and reappears when returning to idle', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const svg = getSvg(mounted.container);
      const shipPos = getShipSvgPos(svg, false);
      expect(findTrajectoryPreview(svg, shipPos)).not.toBeNull();

      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      advanceFrames(3);

      expect(findTrajectoryPreview(svg, shipPos)).toBeNull();

      const backToIdle = advanceUntil(() => Boolean(findAimHandle(svg)), 450, 16);
      expect(backToIdle).toBe(true);
      // Aim opposite the 180° past trail so only active preview aligns with aim vector
      aimViaSvgHandle(mounted.container, 0, 50, false);
      expect(findTrajectoryPreview(svg, shipPos)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F8-T1-03: 1P and 2P ship sprites rotate dynamically with active aim and preserve idle angles across turns', () => {
    vi.useFakeTimers();
    // 1P dynamic rotation
    const m1 = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const svg = getSvg(m1.container);
      aimViaSvgHandle(m1.container, 90, 50, false);
      const p1Poly = svg.querySelector('polygon[fill="#3b82f6"]');
      expect(p1Poly).not.toBeNull();
      expect(p1Poly.getAttribute('transform')).toBe('rotate(180)');
    } finally {
      m1.unmount();
    }

    // 2P Duel mirrored default (335° / 205°) and preserved rotation across turn handoff
    const m2 = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      const svg = getSvg(m2.container);
      expect(svg.querySelector('polygon[fill="#ef4444"]')?.getAttribute('transform')).toBe('rotate(295)');

      aimViaSvgHandle(m2.container, 180, 60, false);
      expect(svg.querySelector('polygon[fill="#3b82f6"]')?.getAttribute('transform')).toBe('rotate(270)');
      pressKey('Space');

      const p2Turn = advanceUntil(() => Boolean(queryByText(m2.container, /PLAYER 2'S TURN/i)), 450, 16);
      expect(p2Turn).toBe(true);

      // P1 keeps 270 rotation while P2 takes turn
      expect(svg.querySelector('polygon[fill="#3b82f6"]')?.getAttribute('transform')).toBe('rotate(270)');
      expect(svg.querySelector('polygon[fill="#ef4444"]')?.getAttribute('transform')).toBe('rotate(295)');
    } finally {
      m2.unmount();
    }
  });

  it('F8-T1-04: enabling Black Holes with showGravityGradients=true renders a BH gravity gradient ring in SVG', () => {
    const mounted = mountApp({ url: '/?mode=random&seed=4242&bh=1&gradients=1' });
    try {
      const svg = getSvg(mounted.container);
      expect(svg).not.toBeNull();
      expect(queryByText(svg, /Event Horizon/i, 'text')).not.toBeNull();

      // Expect a black-hole radialGradient definition and corresponding gradient circle
      const bhGrad = svg.querySelector('radialGradient[id*="bh"], radialGradient[id*="blackHole"], radialGradient[id*="bhGrad"]');
      const allGradCircles = Array.from(svg.querySelectorAll('circle[fill^="url(#"]'));
      const planetCount = Array.from(svg.querySelectorAll('text')).filter((t) => /M = \d+/.test(t.textContent || '')).length;
      expect(bhGrad !== null || allGradCircles.length > planetCount).toBe(true);
    } finally {
      mounted.unmount();
    }
  });

  it('F8-T1-05: audio cues distinguish victory fanfare from crash/impact and UI snap', () => {
    vi.useFakeTimers();
    const lvl = generateRandomLevel(960, 600, { generationMode: 'random', seed: 4242 });
    const sol = findIntegerSolution(lvl, { gravityG: 400, shooter: 'player' });
    expect(sol).not.toBeNull();
    expect(lvl.planets.length).toBeGreaterThan(0);

    // 1. Victory cue
    const mWin = mountApp({ url: '/?mode=random&seed=4242' });
    let winOscs;
    try {
      getAudioEvents().oscillators.length = 0;
      aimViaSvgHandle(mWin.container, sol.angleDeg, sol.power, false);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mWin.container, /Target Reached!/i)), 650, 16)).toBe(true);
      winOscs = [...getAudioEvents().oscillators];
    } finally {
      mWin.unmount();
    }

    const winFreqs = winOscs.flatMap((o) => o.frequencyEvents.map((e) => e.value));
    expect(winFreqs).toContain(523.25);
    expect(winFreqs).toContain(1046.5);
    // Victory should NOT emit the 600Hz snap noise alongside fanfare
    expect(winFreqs).not.toContain(600);

    // 2. Crash cue (planet impact)
    const p0 = lvl.planets[0];
    const directPlanetAngle = Math.round(((Math.atan2(p0.y - lvl.ship.y, p0.x - lvl.ship.x) * 180) / Math.PI + 360) % 360);
    let planetAngle = directPlanetAngle;
    for (let off = 0; off <= 30; off++) {
      const candidate = (directPlanetAngle + off + 360) % 360;
      const sim = simulateTrajectory({
        startPos: lvl.ship,
        angleDeg: candidate,
        power: 55,
        level: lvl,
        gravityG: 400,
        maxFrames: 450,
        shooter: 'player',
      });
      if (sim.outcome === 'hit_planet') {
        planetAngle = candidate;
        break;
      }
    }

    const mCrash = mountApp({ url: '/?mode=random&seed=4242' });
    let crashOscs;
    try {
      aimViaSvgHandle(mCrash.container, planetAngle, 55, false);
      pressKey('Space');
      // Clear oscillators AFTER launch POP fires (while in flight BEFORE collision)
      advanceFrames(1);
      expect(findAimHandle(getSvg(mCrash.container))).toBeNull();
      getAudioEvents().oscillators.length = 0;

      expect(advanceUntil(() => Boolean(findAimHandle(getSvg(mCrash.container))), 450, 16)).toBe(true);
      crashOscs = [...getAudioEvents().oscillators];
    } finally {
      mCrash.unmount();
    }

    const crashFreqs = crashOscs.flatMap((o) => o.frequencyEvents.map((e) => e.value));
    expect(crashOscs.length).toBeGreaterThan(0);
    expect(crashFreqs).not.toContain(440);
    expect(crashFreqs).not.toContain(880);
    expect(crashFreqs).not.toContain(1046.5);
    // Crash should have a distinct audio signature (not identical to 600Hz UI snap or launch POP)
    expect(crashFreqs).not.toContain(600);
  });

  // Tier 2 (Boundaries, Edge Cases & Error Handling)
  it('F8-T2-01: in 2P Duel on P2 turn, gravity force vectors and preview originate from P2 activeShip', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=duel&seed=101&vectors=1&net=1' });
    try {
      const svg = getSvg(mounted.container);
      const p1Pos = getShipSvgPos(svg, false);
      const p2Pos = getShipSvgPos(svg, true);
      expect(p1Pos).not.toBeNull();
      expect(p2Pos).not.toBeNull();

      // P1 misses left OOB -> P2 turn
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      expect(advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2'S TURN/i)), 450, 16)).toBe(true);

      // F_net vector line must originate at P2's ship coordinates
      const netLine = svg.querySelector('.net-force-vector line');
      expect(netLine).not.toBeNull();
      expect(Number(netLine.getAttribute('x1'))).toBeCloseTo(p2Pos.x, 1);
      expect(Number(netLine.getAttribute('y1'))).toBeCloseTo(p2Pos.y, 1);

      // Short-range trajectory preview must also originate at P2's ship
      expect(findTrajectoryPreview(svg, p2Pos)).not.toBeNull();
      expect(findTrajectoryPreview(svg, p1Pos)).toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F8-T2-02: toggling showGravityGradients OFF removes both planet and black hole gradient rings from SVG', () => {
    const mounted = mountApp({ url: '/?mode=random&seed=4242&bh=1&gradients=1&menu=open' });
    try {
      const svg = getSvg(mounted.container);
      expect(svg.querySelectorAll('circle[fill^="url(#"]').length).toBeGreaterThan(0);

      const drawer = mounted.container.querySelector('[role="dialog"]') || mounted.container.querySelector('.slingshot-config-drawer');
      expect(drawer).not.toBeNull();
      switchDrawerTabIfPresent(drawer, /Customize/i);

      const gradCheckbox = findCheckboxByLabel(drawer, /Gravity Field Gradients/i);
      expect(gradCheckbox).not.toBeNull();
      clickElement(gradCheckbox);

      expect(svg.querySelectorAll('circle[fill^="url(#"]').length).toBe(0);
    } finally {
      mounted.unmount();
    }
  });

  it('F8-T2-03: changing gravityG updates curvature/points of the short-range trajectory preview', () => {
    const mounted = mountApp({ url: '/?mode=random&seed=4242&menu=open' });
    try {
      const svg = getSvg(mounted.container);
      const shipPos = getShipSvgPos(svg, false);
      const previewBefore = findTrajectoryPreview(svg, shipPos);
      expect(previewBefore).not.toBeNull();
      const endBefore = previewBefore.pts[previewBefore.pts.length - 1];

      const drawer = mounted.container.querySelector('[role="dialog"]') || mounted.container.querySelector('.slingshot-config-drawer');
      switchDrawerTabIfPresent(drawer, /Customize/i);
      const gSlider = findSliderByLabel(drawer, /Gravity Constant/i);
      expect(gSlider).not.toBeNull();
      setRangeValue(gSlider, 1800);

      const previewAfter = findTrajectoryPreview(svg, shipPos);
      expect(previewAfter).not.toBeNull();
      const endAfter = previewAfter.pts[previewAfter.pts.length - 1];
      const delta = Math.hypot(endAfter.x - endBefore.x, endAfter.y - endBefore.y);
      expect(delta).toBeGreaterThan(0.5);
    } finally {
      mounted.unmount();
    }
  });

  it('F8-T2-04: muting audio suppresses all AudioContext oscillator creation during launch and collision', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const muteBtn = queryButton(mounted.container, /Mute Audio/i);
      expect(muteBtn).not.toBeNull();
      clickElement(muteBtn);

      getAudioEvents().oscillators.length = 0;
      aimViaSvgHandle(mounted.container, 180, 60, false);
      pressKey('Space');
      advanceUntil(() => Boolean(findAimHandle(getSvg(mounted.container))), 450, 16);

      expect(getAudioEvents().oscillators.length).toBe(0);
    } finally {
      mounted.unmount();
    }
  });

  it('F8-T2-05: ship sprite rotation stays bounded/valid when angle wraps across 0° / 360° boundary', () => {
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const svg = getSvg(mounted.container);
      aimViaSvgHandle(mounted.container, 0, 50, false);
      const p1Poly = svg.querySelector('polygon[fill="#3b82f6"]');
      expect(p1Poly).not.toBeNull();
      expect(getNormalizedRotateDeg(p1Poly)).toBe(90);

      pressKey('ArrowLeft', { key: 'ArrowLeft' });
      expect(getNormalizedRotateDeg(p1Poly)).toBe(89);

      pressKey('ArrowRight', { key: 'ArrowRight' });
      expect(getNormalizedRotateDeg(p1Poly)).toBe(90);
    } finally {
      mounted.unmount();
    }
  });
});
