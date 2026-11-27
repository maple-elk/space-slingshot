import { describe, it, expect, vi } from 'vitest';
import {
  mountApp,
  setViewport,
  clickElement,
  setRangeValue,
  pressKey,
  advanceFrames,
  advanceUntil,
  queryButton,
  queryByText,
  getSvg,
  findAimHandle,
  dragPointerOnElement,
  getShipSvgPos,
  findSliderByLabel,
  getMatchingCssDeclarations,
} from '../helpers/appHarness.jsx';

describe('F6: On-Stage Launch, Aim & Telemetry HUD', () => {
  // Tier 1 (Happy Path)
  it('F6-T1-01: on-stage SlingshotLaunchControls renders Launch, Angle/Power sliders & readouts, New Map, and Past Trails', () => {
    const mounted = mountApp();
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      expect(queryButton(launchBar, /Launch|Fire/i)).not.toBeNull();
      expect(findSliderByLabel(launchBar, /Angle/i)).not.toBeNull();
      expect(findSliderByLabel(launchBar, /Power/i)).not.toBeNull();
      expect(queryByText(launchBar, /335°/)).not.toBeNull();
      expect(queryByText(launchBar, /\b55\b/)).not.toBeNull();
      expect(queryButton(launchBar, /New Orbit|New Map/i)).not.toBeNull();
      expect(queryButton(launchBar, /Past Trails|Show All/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F6-T1-02: adjusting Angle and Power sliders updates numeric readouts and SVG aim vector immediately', () => {
    const mounted = mountApp();
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      const angleSlider = findSliderByLabel(launchBar, /Angle/i);
      const powerSlider = findSliderByLabel(launchBar, /Power/i);
      expect(angleSlider).not.toBeNull();
      expect(powerSlider).not.toBeNull();

      setRangeValue(angleSlider, 45);
      setRangeValue(powerSlider, 30);

      expect(queryByText(launchBar, /45°/)).not.toBeNull();
      expect(queryByText(launchBar, /\b30\b/)).not.toBeNull();

      const svg = getSvg(mounted.container);
      const aimLine = svg.querySelector('line[stroke-dasharray="6 4"]');
      expect(aimLine).not.toBeNull();
      const dx = Number(aimLine.getAttribute('x2')) - Number(aimLine.getAttribute('x1'));
      const dy = Number(aimLine.getAttribute('y2')) - Number(aimLine.getAttribute('y1'));
      // 45° with power 30 -> length 30 * 1.7 = 51, dx ≈ dy > 0
      expect(Math.hypot(dx, dy)).toBeCloseTo(30 * 1.7, 1);
      expect(dx).toBeGreaterThan(0);
      expect(dy).toBeGreaterThan(0);
    } finally {
      mounted.unmount();
    }
  });

  it('F6-T1-03: clicking Launch starts flight (Stop visible) and clicking Stop records partial trail in Shots', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      const launchBtn = queryButton(launchBar, /Launch/i);
      expect(launchBtn).not.toBeNull();
      clickElement(launchBtn);

      advanceFrames(5);
      const stopBtn = queryButton(launchBar, /Stop/i);
      expect(stopBtn).not.toBeNull();
      clickElement(stopBtn);

      expect(queryByText(mounted.container, /Shots:\s*1/i)).not.toBeNull();
      expect(queryButton(launchBar, /Launch/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F6-T1-04: pointer drag on SVG aim handle updates Angle/Power readouts and SVG aim line', () => {
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      const svg = getSvg(mounted.container);
      const handle = findAimHandle(svg);
      const shipPos = getShipSvgPos(svg, false);
      expect(handle).not.toBeNull();
      expect(shipPos).not.toBeNull();

      // Drag straight down (90°) at distance 40 * 1.7 = 68px
      const startX = Number(handle.getAttribute('cx'));
      const startY = Number(handle.getAttribute('cy'));
      dragPointerOnElement(handle, { x: startX, y: startY }, { x: shipPos.x, y: shipPos.y + 68 }, 3);

      expect(queryByText(launchBar, /90°/)).not.toBeNull();
      expect(queryByText(launchBar, /\b40\b/)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F6-T1-05: keyboard arrows/WASD/Shift adjust aim and Space launches without hijacking <input>', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      pressKey('ArrowRight', { key: 'ArrowRight' });
      expect(queryByText(launchBar, /336°/)).not.toBeNull();

      pressKey('KeyD', { key: 'd', shiftKey: true });
      expect(queryByText(launchBar, /341°/)).not.toBeNull();

      pressKey('ArrowDown', { key: 'ArrowDown', shiftKey: true });
      expect(queryByText(launchBar, /\b50\b/)).not.toBeNull();

      // Space inside <input> should NOT launch
      const angleSlider = findSliderByLabel(launchBar, /Angle/i);
      expect(angleSlider).not.toBeNull();
      pressKey('Space', { key: ' ', target: angleSlider });
      expect(queryButton(launchBar, /Stop/i)).toBeNull();

      // Space on window SHOULD launch
      pressKey('Space', { key: ' ' });
      advanceFrames(2);
      expect(queryButton(launchBar, /Stop/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  // Tier 2 (Boundaries, Edge Cases & Error Handling)
  it('F6-T2-01: in 2P Duel mode, Launch controls stay enabled on BOTH P1 and P2 turns and indicate active player', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=duel&seed=101' });
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();

      const angleP1 = findSliderByLabel(launchBar, /Angle/i);
      const launchBtnP1 = queryButton(launchBar, /Launch/i);
      expect(angleP1).not.toBeNull();
      expect(launchBtnP1).not.toBeNull();
      expect(angleP1.disabled).toBe(false);
      expect(launchBtnP1.disabled).toBe(false);
      expect(queryByText(launchBar, /P1|Player 1/i)).not.toBeNull();

      // Fire P1 miss left OOB -> transition to P2 turn
      setRangeValue(angleP1, 180);
      clickElement(launchBtnP1);
      const p2Turn = advanceUntil(() => Boolean(queryByText(mounted.container, /PLAYER 2'S TURN/i)), 450, 16);
      expect(p2Turn).toBe(true);

      const angleP2 = findSliderByLabel(launchBar, /Angle/i);
      const launchBtnP2 = queryButton(launchBar, /Launch/i);
      expect(angleP2).not.toBeNull();
      expect(launchBtnP2).not.toBeNull();
      expect(angleP2.disabled).toBe(false);
      expect(launchBtnP2.disabled).toBe(false);
      expect(queryByText(launchBar, /P2|Player 2/i)).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F6-T2-02: Past Trails toggle switches between recent-only (<= 3) and all past trails (>= 4 shots)', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const launchBar = mounted.container.querySelector('.slingshot-launch-bar');
      expect(launchBar).not.toBeNull();
      const angleSlider = findSliderByLabel(launchBar, /Angle/i);
      expect(angleSlider).not.toBeNull();

      const svg = getSvg(mounted.container);
      // Capture baseline count at 0 shots so any short-range preview using dashed polyline never inflates trail counts
      const baselinePreviewDashCount = svg.querySelectorAll('polyline[stroke-dasharray="4 4"]').length;

      // Fire 4 quick shots that miss left OOB
      for (let i = 0; i < 4; i++) {
        setRangeValue(angleSlider, 175 + i);
        pressKey('Space');
        const idle = advanceUntil(() => Boolean(findAimHandle(getSvg(mounted.container))), 450, 16);
        expect(idle).toBe(true);
      }

      const recentTrailsCount =
        svg.querySelectorAll('polyline[stroke-dasharray="4 4"]').length - baselinePreviewDashCount;
      expect(recentTrailsCount).toBe(3);

      const trailsBtn = queryButton(launchBar, /Past Trails|Show All/i);
      expect(trailsBtn).not.toBeNull();
      clickElement(trailsBtn);

      const allTrailsCount =
        svg.querySelectorAll('polyline[stroke-dasharray="4 4"]').length - baselinePreviewDashCount;
      expect(allTrailsCount).toBe(4);
    } finally {
      mounted.unmount();
    }
  });

  it('F6-T2-03: pressing Space while a HUD button is focused blurs the button and executes a single Launch', () => {
    vi.useFakeTimers();
    const mounted = mountApp({ url: '/?mode=random&seed=4242' });
    try {
      const modeBtn = queryButton(mounted.container, /1P Puzzle/i);
      expect(modeBtn).not.toBeNull();
      modeBtn.focus();

      pressKey('Space', { key: ' ', target: modeBtn });
      advanceFrames(2);

      // Should stay in 1P Puzzle (button click did NOT fire), and projectile launched
      expect(queryButton(mounted.container, /1P Puzzle/i)).not.toBeNull();
      expect(document.activeElement).not.toBe(modeBtn);
      expect(getSvg(mounted.container)?.querySelector('circle[r="7"]')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F6-T2-04: Audio mute/unmute and Fullscreen toggle buttons in telemetry bar update state & titles', () => {
    const mounted = mountApp();
    try {
      const telemetryBar = mounted.container.querySelector('.slingshot-telemetry-bar');
      expect(telemetryBar).not.toBeNull();

      const muteBtn = queryButton(telemetryBar, /Mute Audio/i);
      expect(muteBtn).not.toBeNull();
      clickElement(muteBtn);
      expect(queryButton(telemetryBar, /Unmute Audio/i)).not.toBeNull();

      const fsBtn = queryButton(telemetryBar, /Enter Fullscreen/i);
      expect(fsBtn).not.toBeNull();
      clickElement(fsBtn);
      expect(queryButton(telemetryBar, /Exit Fullscreen/i)).not.toBeNull();
      expect(mounted.container.querySelector('.is-fullscreen')).not.toBeNull();
    } finally {
      mounted.unmount();
    }
  });

  it('F6-T2-05: mobile viewport (375x667) keeps telemetry stats/turn pills visible without display: none', () => {
    const mounted = mountApp({ viewport: { width: 375, height: 667 } });
    try {
      setViewport(375, 667);
      const hideOnMobileRules = getMatchingCssDeclarations('.hide-on-mobile', 375);
      const hideOnMobileActive =
        hideOnMobileRules.display === 'none' || hideOnMobileRules.visibility === 'hidden';

      const statsEl = mounted.container.querySelector('.telemetry-stats');
      expect(statsEl).not.toBeNull();
      if (hideOnMobileActive) {
        expect(statsEl.classList.contains('hide-on-mobile')).toBe(false);
        expect(statsEl.closest('.hide-on-mobile')).toBeNull();
      }

      const mobileRules = getMatchingCssDeclarations('.telemetry-stats', 375);
      expect(mobileRules.display).not.toBe('none');
      expect(mobileRules.visibility).not.toBe('hidden');

      // Also verify 2P Duel turn pill stays visible on mobile
      const modeBtn = queryButton(mounted.container, /1P Puzzle/i);
      expect(modeBtn).not.toBeNull();
      clickElement(modeBtn);
      const duelHud = mounted.container.querySelector('.duel-telemetry-hud');
      expect(duelHud).not.toBeNull();
      if (hideOnMobileActive) {
        expect(duelHud.classList.contains('hide-on-mobile')).toBe(false);
        expect(duelHud.closest('.hide-on-mobile')).toBeNull();
      }
      const duelRules = getMatchingCssDeclarations('.duel-telemetry-hud', 375);
      expect(duelRules.display).not.toBe('none');
      expect(duelRules.visibility).not.toBe('hidden');
    } finally {
      mounted.unmount();
    }
  });
});
